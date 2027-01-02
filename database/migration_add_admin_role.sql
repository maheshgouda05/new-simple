-- ============================================================================
-- Safe Migration: Add multi-admin support ('owner', 'admin', 'member')
-- Non-destructive & idempotent: preserves ALL existing records and accounts.
-- Run this in Supabase Dashboard -> SQL Editor -> New Query.
-- ============================================================================

-- 1. Expand role check constraint on public.profiles to allow 'admin'
--    Existing unique partial index idx_profiles_single_owner remains intact,
--    guaranteeing strictly ONE main Owner account in the database.
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('owner', 'admin', 'member'));

-- 2. Helper: check if authenticated user is an active Owner OR Admin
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

-- 3. Strengthen privilege-escalation trigger:
--    - Only service_role (auth.uid() is null) or the active Owner can change roles,
--      activate/deactivate accounts, or modify owner/admin rows.
--    - Admins and Members can NEVER promote themselves or others.
create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_owner() then
    -- Admins cannot modify owner or other admin accounts (only their own permitted profile fields)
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

-- 4. Update Row Level Security (RLS) policies cleanly
-- PROFILES:
--   - Select: own profile, or active Owner/Admin
--   - Update own: permitted fields only (role/is_active blocked by trigger & with check)
--   - Owner: full control over all profiles
--   - Admin: manage member profiles only (cannot touch owner/admin accounts)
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

-- GYM SETTINGS: public read, strictly OWNER ONLY write
drop policy if exists "gym_settings_owner_write" on public.gym_settings;
create policy "gym_settings_owner_write" on public.gym_settings
  for all using (public.is_owner())
  with check (public.is_owner());

-- MEMBERSHIP PLANS: public read active, Owner or Admin write
drop policy if exists "plans_public_read_active" on public.membership_plans;
create policy "plans_public_read_active" on public.membership_plans
  for select using (is_active = true or public.is_admin_or_owner());

drop policy if exists "plans_owner_write" on public.membership_plans;
create policy "plans_owner_write" on public.membership_plans
  for all using (public.is_admin_or_owner())
  with check (public.is_admin_or_owner());

-- MEMBERSHIPS: member reads own, Owner or Admin full
drop policy if exists "memberships_member_read_own" on public.memberships;
create policy "memberships_member_read_own" on public.memberships
  for select using (member_id = auth.uid() or public.is_admin_or_owner());

drop policy if exists "memberships_owner_write" on public.memberships;
create policy "memberships_owner_write" on public.memberships
  for all using (public.is_admin_or_owner())
  with check (public.is_admin_or_owner());

-- ATTENDANCE: member reads own, Owner or Admin full
drop policy if exists "attendance_member_read_own" on public.attendance;
create policy "attendance_member_read_own" on public.attendance
  for select using (member_id = auth.uid() or public.is_admin_or_owner());

drop policy if exists "attendance_owner_write" on public.attendance;
create policy "attendance_owner_write" on public.attendance
  for all using (public.is_admin_or_owner())
  with check (public.is_admin_or_owner());

-- PAYMENTS: member reads own, Owner or Admin full
drop policy if exists "payments_member_read_own" on public.payments;
create policy "payments_member_read_own" on public.payments
  for select using (member_id = auth.uid() or public.is_admin_or_owner());

drop policy if exists "payments_owner_write" on public.payments;
create policy "payments_owner_write" on public.payments
  for all using (public.is_admin_or_owner())
  with check (public.is_admin_or_owner());

-- FINGERPRINT DEVICES & ENROLLMENTS: Owner or Admin
drop policy if exists "devices_owner_only" on public.fingerprint_devices;
create policy "devices_owner_only" on public.fingerprint_devices
  for all using (public.is_admin_or_owner())
  with check (public.is_admin_or_owner());

drop policy if exists "enrollments_owner_only" on public.fingerprint_enrollments;
create policy "enrollments_owner_only" on public.fingerprint_enrollments
  for all using (public.is_admin_or_owner())
  with check (public.is_admin_or_owner());

-- ANNOUNCEMENTS: published public, Owner or Admin full
drop policy if exists "announcements_public_read" on public.announcements;
create policy "announcements_public_read" on public.announcements
  for select using (is_published = true or public.is_admin_or_owner());

drop policy if exists "announcements_owner_write" on public.announcements;
create policy "announcements_owner_write" on public.announcements
  for all using (public.is_admin_or_owner())
  with check (public.is_admin_or_owner());

-- ACTIVITY LOGS: Owner or Admin read/insert
drop policy if exists "activity_logs_owner_read" on public.activity_logs;
create policy "activity_logs_owner_read" on public.activity_logs
  for select using (public.is_admin_or_owner());

drop policy if exists "activity_logs_owner_insert" on public.activity_logs;
create policy "activity_logs_owner_insert" on public.activity_logs
  for insert with check (public.is_admin_or_owner());
