-- DEVELOPER: Johnathan Fullman, IS117-011, Fall 2026
-- MyStacks: profiles table for Supabase
-- Paste this whole file into Supabase -> SQL Editor -> New query, then click Run.
-- Supabase stores emails and hashed passwords itself (Authentication -> Users).
-- This table adds a username for each account.

-- 1. The table: one row per user, linked to Supabase's users list
create table if not exists public.profiles (
    id          uuid primary key references auth.users (id) on delete cascade,
    username    text not null unique
                check (username ~ '^[A-Za-z0-9_]{3,30}$'),
    created_at  timestamptz not null default now()
);

-- 2. Row Level Security: each user can only see and edit their own row
alter table public.profiles enable row level security;

drop policy if exists "Users can view their own profile" on public.profiles;
create policy "Users can view their own profile"
    on public.profiles for select
    to authenticated
    using ((select auth.uid()) = id);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
    on public.profiles for update
    to authenticated
    using ((select auth.uid()) = id)
    with check ((select auth.uid()) = id);

grant select, update on public.profiles to authenticated;

-- 3. Automatically create the profile row when someone registers.
--    The username comes from the Register form (sent as sign-up metadata).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
    insert into public.profiles (id, username)
    values (new.id, new.raw_user_meta_data ->> 'username');
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
    after insert on auth.users
    for each row execute function public.handle_new_user();
