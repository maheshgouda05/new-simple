-- ============================================================================
-- Safe Migration: Allow MULTIPLE Owner accounts (+ multi-admin support)
-- Non-destructive & idempotent: keeps ALL existing owners, admins, members,
-- and gym records completely intact.
-- Run this in Supabase Dashboard -> SQL Editor -> New Query.
-- ============================================================================

-- 1. Remove the single-owner partial unique index so multiple users can hold role = 'owner'
drop index if exists public.idx_profiles_single_owner;

-- 2. Ensure role constraint permits 'owner', 'admin', and 'member'
alter table public.profiles
  drop constraint if exists profiles_role_check;

alter table public.profiles
  add constraint profiles_role_check
  check (role in ('owner', 'admin', 'member'));

-- 3. Helpful index for fast owner/admin role lookups
create index if not exists idx_profiles_role_active
  on public.profiles(role, is_active);

-- 4. Verify helper functions (both support multiple owners)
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

-- 5. Keep privilege escalation trigger strict:
--    Admins and Members can NEVER promote themselves or others to 'owner',
--    and cannot modify any Owner/Admin account.
create or replace function public.prevent_profile_privilege_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.is_owner() then
    if old.role in ('owner', 'admin') and old.id <> auth.uid() then
      raise exception 'Only a gym owner can modify owner or admin accounts';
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

-- 6. Verify existing Owner accounts are untouched and confirm how many owners exist
select id, email, full_name, role, is_active, created_at
from public.profiles
where role = 'owner'
order by created_at asc;
