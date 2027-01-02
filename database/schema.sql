-- ============================================================================
-- Simple Gym Management - Supabase PostgreSQL Schema
-- Run this entire file in Supabase Dashboard -> SQL Editor -> New Query
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- Helper: auto-update updated_at column
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. profiles (extends auth.users; single gym, supports multiple owners & admins)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null check (char_length(trim(full_name)) between 1 and 120),
  phone text not null default '' check (char_length(phone) <= 30),
  role text not null default 'member' check (role in ('owner', 'admin', 'member')),
  member_code text unique,
  gender text not null default '' check (char_length(gender) <= 20),
  date_of_birth date,
  address text not null default '' check (char_length(address) <= 300),
  emergency_contact text not null default '' check (char_length(emergency_contact) <= 120),
  avatar_url text not null default '',
  notes text not null default '',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Multiple owners are supported (e.g., co-owners).
-- Owner provisioning is restricted to existing owners via POST /api/owner/owners
-- (and one-time bootstrap via POST /api/auth/setup-owner when zero owners exist).

create index if not exists idx_profiles_role_active on public.profiles(role, is_active);
create index if not exists idx_profiles_member_code on public.profiles(member_code);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

-- Helper: generate sequential-looking unique member code (e.g., GYM-2026-AB12CD)
create or replace function public.generate_member_code()
returns text
language plpgsql
as $$
declare
  code text;
begin
  loop
    code := 'GYM-' || to_char(now(), 'YYYY') || '-' || upper(substring(replace(gen_random_uuid()::text, '-', '') from 1 for 6));
    exit when not exists (select 1 from public.profiles where member_code = code);
  end loop;
  return code;
end;
$$;

-- Automatically create a MEMBER profile when a user signs up via Supabase Auth
-- SECURITY: NEVER trusts role from user_metadata. Every signup starts as 'member'.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name, phone, role, member_code, is_active)
  values (
    new.id,
    lower(new.email),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), split_part(new.email, '@', 1)),
    coalesce(trim(new.raw_user_meta_data ->> 'phone'), ''),
    'member',
    public.generate_member_code(),
    true
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Check if the currently authenticated user is the active gym owner
create or replace function public.is_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role = 'owner'
      and is_active = true
  );
$$;

-- Check if the currently authenticated user is an active gym owner OR admin
create or replace function public.is_admin_or_owner()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = auth.uid()
      and role in ('owner', 'admin')
      and is_active = true
  );
$$;

-- Prevent non-owners (or direct client updates) from escalating role, changing is_active, member_code, or modifying owner/admin rows
create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  -- Allow service_role / SQL editor (auth.uid() is null) or verified owner
  if auth.uid() is not null and not public.is_owner() then
    if old.role in ('owner', 'admin') and old.id <> auth.uid() then
      raise exception 'Only the gym owner can modify owner or admin accounts';
    end if;
    if new.role is distinct from old.role then
      raise exception 'You are not allowed to change account role';
    end if;
    if new.is_active is distinct from old.is_active then
      raise exception 'You are not allowed to change account status';
    end if;
    if new.member_code is distinct from old.member_code then
      raise exception 'You are not allowed to change member code';
    end if;
    if new.notes is distinct from old.notes and not public.is_admin_or_owner() then
      raise exception 'You are not allowed to change internal notes';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_profiles_prevent_escalation on public.profiles;
create trigger trg_profiles_prevent_escalation
  before update on public.profiles
  for each row execute function public.prevent_profile_privilege_escalation();

-- ----------------------------------------------------------------------------
-- 2. gym_settings (singleton row representing the single gym)
-- ----------------------------------------------------------------------------
create table if not exists public.gym_settings (
  id uuid primary key default gen_random_uuid(),
  singleton_key smallint not null default 1 unique check (singleton_key = 1),
  gym_name text not null default 'IronPeak Fitness' check (char_length(trim(gym_name)) between 1 and 120),
  tagline text not null default 'Stronger Every Day',
  about_text text not null default 'A modern neighborhood gym equipped for strength training, conditioning, and personal coaching.',
  logo_url text not null default 'assets/logo.svg',
  hero_image_url text not null default 'https://images.unsplash.com/photo-1534438327276-14e5300c3a48?auto=format&fit=crop&w=1600&q=80',
  phone text not null default '+91 98765 43210',
  email text not null default 'contact@yourgym.com',
  address text not null default 'Main Road, Near City Center',
  maps_url text not null default 'https://maps.google.com',
  opening_hours text not null default '05:30',
  closing_hours text not null default '22:00',
  timings_note text not null default 'Monday – Saturday (Sunday 07:00 – 12:00)',
  facilities jsonb not null default '["Free Weights & Barbells","Cardio Zone","Functional Training Area","Strength Machines","Locker Rooms & Showers","Certified Personal Trainers"]'::jsonb,
  trainers jsonb not null default '[]'::jsonb,
  membership_info text not null default 'All plans include full access to gym equipment and locker rooms. Renew anytime from your dashboard or at the front desk.',
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_gym_settings_updated_at on public.gym_settings;
create trigger trg_gym_settings_updated_at
  before update on public.gym_settings
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 3. membership_plans
-- ----------------------------------------------------------------------------
create table if not exists public.membership_plans (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(trim(name)) between 1 and 100),
  duration_months integer not null check (duration_months between 1 and 36),
  price numeric(12, 2) not null check (price >= 0),
  description text not null default '',
  features jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_plans_active on public.membership_plans(is_active);

drop trigger if exists trg_plans_updated_at on public.membership_plans;
create trigger trg_plans_updated_at
  before update on public.membership_plans
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 4. memberships (tracks each member's assigned/renewed plan periods)
-- ----------------------------------------------------------------------------
create table if not exists public.memberships (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid not null references public.membership_plans(id) on delete restrict,
  start_date date not null,
  expiry_date date not null check (expiry_date >= start_date),
  status text not null default 'active' check (status in ('active', 'expired', 'cancelled')),
  amount_paid numeric(12, 2) not null default 0 check (amount_paid >= 0),
  notes text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_memberships_member_expiry on public.memberships(member_id, expiry_date desc);
create index if not exists idx_memberships_status on public.memberships(status);
create index if not exists idx_memberships_plan on public.memberships(plan_id);

drop trigger if exists trg_memberships_updated_at on public.memberships;
create trigger trg_memberships_updated_at
  before update on public.memberships
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 5. fingerprint_devices (must precede attendance for FK)
-- ----------------------------------------------------------------------------
create table if not exists public.fingerprint_devices (
  id uuid primary key default gen_random_uuid(),
  device_name text not null check (char_length(trim(device_name)) between 1 and 120),
  device_code text not null unique check (char_length(trim(device_code)) between 2 and 80),
  manufacturer text not null default '',
  model text not null default '',
  location text not null default 'Front Desk',
  api_key_hash text not null,
  status text not null default 'not_configured' check (status in ('active', 'inactive', 'not_configured')),
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_devices_updated_at on public.fingerprint_devices;
create trigger trg_devices_updated_at
  before update on public.fingerprint_devices
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 6. fingerprint_enrollments (maps member <-> scanner user ID)
-- ----------------------------------------------------------------------------
create table if not exists public.fingerprint_enrollments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles(id) on delete cascade,
  device_id uuid not null references public.fingerprint_devices(id) on delete cascade,
  device_user_id text not null check (char_length(trim(device_user_id)) between 1 and 80),
  status text not null default 'pending' check (status in ('enrolled', 'pending', 'revoked')),
  enrolled_at timestamptz,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (device_id, device_user_id),
  unique (member_id, device_id)
);

create index if not exists idx_enrollments_member on public.fingerprint_enrollments(member_id);
create index if not exists idx_enrollments_device on public.fingerprint_enrollments(device_id);

drop trigger if exists trg_enrollments_updated_at on public.fingerprint_enrollments;
create trigger trg_enrollments_updated_at
  before update on public.fingerprint_enrollments
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 7. attendance (unique check-in per member per day prevents duplicates)
-- ----------------------------------------------------------------------------
create table if not exists public.attendance (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles(id) on delete cascade,
  attendance_date date not null default current_date,
  check_in_at timestamptz not null default now(),
  check_out_at timestamptz check (check_out_at is null or check_out_at >= check_in_at),
  source text not null default 'manual' check (source in ('manual', 'device')),
  device_id uuid references public.fingerprint_devices(id) on delete set null,
  recorded_by uuid references public.profiles(id) on delete set null,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (member_id, attendance_date)
);

create index if not exists idx_attendance_date on public.attendance(attendance_date desc);
create index if not exists idx_attendance_member_date on public.attendance(member_id, attendance_date desc);

drop trigger if exists trg_attendance_updated_at on public.attendance;
create trigger trg_attendance_updated_at
  before update on public.attendance
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 8. payments (cash + Razorpay online payments + receipts)
-- ----------------------------------------------------------------------------
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles(id) on delete cascade,
  plan_id uuid not null references public.membership_plans(id) on delete restrict,
  membership_id uuid references public.memberships(id) on delete set null,
  amount numeric(12, 2) not null check (amount >= 0),
  currency text not null default 'INR' check (char_length(currency) = 3),
  method text not null check (method in ('cash', 'online')),
  status text not null default 'pending' check (status in ('pending', 'completed', 'failed')),
  payment_date date not null default current_date,
  receipt_number text unique,
  razorpay_order_id text unique,
  razorpay_payment_id text unique,
  razorpay_signature text,
  notes text not null default '',
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_payments_member on public.payments(member_id, payment_date desc);
create index if not exists idx_payments_date_status on public.payments(payment_date desc, status);
create index if not exists idx_payments_status on public.payments(status);

drop trigger if exists trg_payments_updated_at on public.payments;
create trigger trg_payments_updated_at
  before update on public.payments
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 9. announcements
-- ----------------------------------------------------------------------------
create table if not exists public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(trim(title)) between 1 and 150),
  body text not null check (char_length(trim(body)) between 1 and 2000),
  is_published boolean not null default true,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_announcements_published on public.announcements(is_published, created_at desc);

drop trigger if exists trg_announcements_updated_at on public.announcements;
create trigger trg_announcements_updated_at
  before update on public.announcements
  for each row execute function public.set_updated_at();

-- ----------------------------------------------------------------------------
-- 10. activity_logs (owner audit trail)
-- ----------------------------------------------------------------------------
create table if not exists public.activity_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_activity_logs_created on public.activity_logs(created_at desc);

-- ============================================================================
-- Row Level Security (RLS)
-- ============================================================================
alter table public.profiles enable row level security;
alter table public.gym_settings enable row level security;
alter table public.membership_plans enable row level security;
alter table public.memberships enable row level security;
alter table public.attendance enable row level security;
alter table public.payments enable row level security;
alter table public.fingerprint_devices enable row level security;
alter table public.fingerprint_enrollments enable row level security;
alter table public.announcements enable row level security;
alter table public.activity_logs enable row level security;

-- PROFILES
drop policy if exists "profiles_select_own_or_owner" on public.profiles;
create policy "profiles_select_own_or_owner" on public.profiles
  for select using (id = auth.uid() or public.is_admin_or_owner());

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (id = auth.uid())
  with check (id = auth.uid() and role in ('member', 'admin', 'owner'));

drop policy if exists "profiles_owner_all" on public.profiles;
create policy "profiles_owner_all" on public.profiles
  for all using (public.is_owner())
  with check (public.is_owner());

drop policy if exists "profiles_admin_members_all" on public.profiles;
create policy "profiles_admin_members_all" on public.profiles
  for update using (public.is_admin_or_owner() and role = 'member')
  with check (public.is_admin_or_owner() and role = 'member');

-- GYM SETTINGS (public read, strictly owner write)
drop policy if exists "gym_settings_public_read" on public.gym_settings;
create policy "gym_settings_public_read" on public.gym_settings
  for select using (true);

drop policy if exists "gym_settings_owner_write" on public.gym_settings;
create policy "gym_settings_owner_write" on public.gym_settings
  for all using (public.is_owner())
  with check (public.is_owner());

-- MEMBERSHIP PLANS (public read active plans, owner or admin write)
drop policy if exists "plans_public_read_active" on public.membership_plans;
create policy "plans_public_read_active" on public.membership_plans
  for select using (is_active = true or public.is_admin_or_owner());

drop policy if exists "plans_owner_write" on public.membership_plans;
create policy "plans_owner_write" on public.membership_plans
  for all using (public.is_admin_or_owner())
  with check (public.is_admin_or_owner());

-- MEMBERSHIPS (members read own, owner or admin full)
drop policy if exists "memberships_member_read_own" on public.memberships;
create policy "memberships_member_read_own" on public.memberships
  for select using (member_id = auth.uid() or public.is_admin_or_owner());

drop policy if exists "memberships_owner_write" on public.memberships;
create policy "memberships_owner_write" on public.memberships
  for all using (public.is_admin_or_owner())
  with check (public.is_admin_or_owner());

-- ATTENDANCE (members read own, owner or admin full)
drop policy if exists "attendance_member_read_own" on public.attendance;
create policy "attendance_member_read_own" on public.attendance
  for select using (member_id = auth.uid() or public.is_admin_or_owner());

drop policy if exists "attendance_owner_write" on public.attendance;
create policy "attendance_owner_write" on public.attendance
  for all using (public.is_admin_or_owner())
  with check (public.is_admin_or_owner());

-- PAYMENTS (members read own, owner or admin full)
drop policy if exists "payments_member_read_own" on public.payments;
create policy "payments_member_read_own" on public.payments
  for select using (member_id = auth.uid() or public.is_admin_or_owner());

drop policy if exists "payments_owner_write" on public.payments;
create policy "payments_owner_write" on public.payments
  for all using (public.is_admin_or_owner())
  with check (public.is_admin_or_owner());

-- FINGERPRINT DEVICES (owner or admin)
drop policy if exists "devices_owner_only" on public.fingerprint_devices;
create policy "devices_owner_only" on public.fingerprint_devices
  for all using (public.is_admin_or_owner())
  with check (public.is_admin_or_owner());

-- FINGERPRINT ENROLLMENTS (owner or admin; members cannot see device IDs)
drop policy if exists "enrollments_owner_only" on public.fingerprint_enrollments;
create policy "enrollments_owner_only" on public.fingerprint_enrollments
  for all using (public.is_admin_or_owner())
  with check (public.is_admin_or_owner());

-- ANNOUNCEMENTS (published visible to all signed-in/public, owner or admin full)
drop policy if exists "announcements_public_read" on public.announcements;
create policy "announcements_public_read" on public.announcements
  for select using (is_published = true or public.is_admin_or_owner());

drop policy if exists "announcements_owner_write" on public.announcements;
create policy "announcements_owner_write" on public.announcements
  for all using (public.is_admin_or_owner())
  with check (public.is_admin_or_owner());

-- ACTIVITY LOGS (owner or admin)
drop policy if exists "activity_logs_owner_read" on public.activity_logs;
create policy "activity_logs_owner_read" on public.activity_logs
  for select using (public.is_admin_or_owner());

drop policy if exists "activity_logs_owner_insert" on public.activity_logs;
create policy "activity_logs_owner_insert" on public.activity_logs
  for insert with check (public.is_admin_or_owner());

-- ============================================================================
-- Table Grants (required on newer Supabase projects with strict defaults)
-- RLS policies above still govern row-level access for anon/authenticated.
-- ============================================================================
grant usage on schema public to anon, authenticated, service_role;

-- Backend service_role needs full access to all tables
grant select, insert, update, delete on
  public.profiles,
  public.gym_settings,
  public.membership_plans,
  public.memberships,
  public.fingerprint_devices,
  public.fingerprint_enrollments,
  public.attendance,
  public.payments,
  public.announcements,
  public.activity_logs
to service_role;

-- Public (unauthenticated) read-only access (filtered by RLS)
grant select on
  public.gym_settings,
  public.membership_plans,
  public.announcements
to anon;

-- Authenticated users (strictly filtered by RLS policies above)
grant select on
  public.profiles,
  public.gym_settings,
  public.membership_plans,
  public.memberships,
  public.attendance,
  public.payments,
  public.announcements
to authenticated;

grant update on public.profiles to authenticated;

-- ============================================================================
-- Ensure the singleton gym_settings row exists (safe to re-run)
-- ============================================================================
insert into public.gym_settings (singleton_key)
values (1)
on conflict (singleton_key) do nothing;

-- ============================================================================
-- FIRST OWNER SETUP (manual SQL alternative to POST /api/auth/setup-owner):
-- 1. Create the owner account in Supabase Dashboard -> Authentication -> Users
-- 2. Run this SQL ONCE with that user's exact email:
--
--    update public.profiles
--    set role = 'owner'
--    where lower(email) = 'owner@yourgym.com';
--
-- Multiple owners are supported. To add another owner after initial setup,
-- log in as an existing owner and use Owner Dashboard -> Admins -> Add Owner
-- (POST /api/owner/owners).
-- ============================================================================
