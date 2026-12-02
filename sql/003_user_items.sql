-- DEVELOPER: Johnathan Fullman, IS117-011, Fall 2026
-- MyStacks: each user's saved movies, games, and anime
-- Paste this whole file into Supabase -> SQL Editor -> New query, then click Run.
--
-- One row = one title a user has interacted with (liked, rated, or given a status).
-- external_id is the ID from the API the title came from (TMDB, RAWG, Jikan/AniList),
-- so the same title always maps to the same row for that user.

create table if not exists public.user_items (
    id           bigint generated always as identity primary key,
    user_id      uuid not null default auth.uid()
                 references auth.users (id) on delete cascade,
    media_type   text not null check (media_type in ('movie', 'game', 'anime')),
    external_id  text not null,
    title        text not null,
    image_url    text,
    status       text check (status in ('planned', 'in_progress', 'completed', 'dropped')),
    rating       smallint check (rating between 1 and 5),
    liked        boolean not null default false,
    created_at   timestamptz not null default now(),
    updated_at   timestamptz not null default now(),
    unique (user_id, media_type, external_id)
);

create index if not exists user_items_user_idx on public.user_items (user_id, media_type);

-- Row Level Security: users can only see and change their own items
alter table public.user_items enable row level security;

drop policy if exists "Users can view their own items" on public.user_items;
create policy "Users can view their own items"
    on public.user_items for select
    to authenticated
    using ((select auth.uid()) = user_id);

drop policy if exists "Users can add their own items" on public.user_items;
create policy "Users can add their own items"
    on public.user_items for insert
    to authenticated
    with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update their own items" on public.user_items;
create policy "Users can update their own items"
    on public.user_items for update
    to authenticated
    using ((select auth.uid()) = user_id)
    with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete their own items" on public.user_items;
create policy "Users can delete their own items"
    on public.user_items for delete
    to authenticated
    using ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.user_items to authenticated;

-- Keep updated_at current whenever a row changes
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists user_items_touch on public.user_items;
create trigger user_items_touch
    before update on public.user_items
    for each row execute function public.touch_updated_at();

-- Make the API see the new table right away
notify pgrst, 'reload schema';
