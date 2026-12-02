-- DEVELOPER: Johnathan Fullman, IS117-011, Fall 2026
-- MyStacks: community stats for a title (like Letterboxd's "watched by / liked by / average rating")
-- Paste this whole file into Supabase -> SQL Editor -> New query, then click Run.
--
-- Row Level Security keeps every user's rows private, so a page can't count other
-- people's likes directly. This function runs with elevated rights but only ever
-- returns totals and an average, never who liked or rated what.

create or replace function public.title_stats(p_type text, p_id text)
returns table (
    members      integer,   -- how many users have this title in their stack
    likes        integer,   -- how many users liked it
    ratings      integer,   -- how many users rated it
    avg_rating   numeric    -- average star rating (1-5), null if no ratings
)
language sql
stable
security definer
set search_path = ''
as $$
    select
        count(*)::integer,
        count(*) filter (where liked)::integer,
        count(rating)::integer,
        round(avg(rating), 1)
    from public.user_items
    where media_type = p_type
      and external_id = p_id;
$$;

-- Anyone visiting the site (logged in or not) can see the totals
revoke all on function public.title_stats(text, text) from public;
grant execute on function public.title_stats(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
