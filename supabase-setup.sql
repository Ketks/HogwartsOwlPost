-- ============================================================================
-- Supabase Postgres Schema, RLS Policies & Realtime Setup
-- Project: The Hogwarts Owl Post
-- Run this once in: Supabase Dashboard -> SQL Editor -> New Query -> Run
-- ============================================================================

-- 1. User progress table (stores state + boards snapshot keyed by auth.uid())
create table if not exists public.owl_post_progress (
  user_id uuid primary key references auth.users (id) on delete cascade,
  snapshot jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default timezone('utc', now())
);

-- 2. Keep updated_at automatically fresh on writes
create or replace function public.set_owl_post_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = timezone('utc', now());
  return new;
end;
$$;

drop trigger if exists trg_owl_post_updated_at on public.owl_post_progress;
create trigger trg_owl_post_updated_at
  before update on public.owl_post_progress
  for each row
  execute function public.set_owl_post_updated_at();

-- 3. Enable Row Level Security (RLS)
alter table public.owl_post_progress enable row level security;

-- 4. Strict per-user RLS policies (users can only access their own row)
drop policy if exists "Users can read own owl_post_progress" on public.owl_post_progress;
create policy "Users can read own owl_post_progress"
  on public.owl_post_progress
  for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own owl_post_progress" on public.owl_post_progress;
create policy "Users can insert own owl_post_progress"
  on public.owl_post_progress
  for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own owl_post_progress" on public.owl_post_progress;
create policy "Users can update own owl_post_progress"
  on public.owl_post_progress
  for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own owl_post_progress" on public.owl_post_progress;
create policy "Users can delete own owl_post_progress"
  on public.owl_post_progress
  for delete
  using (auth.uid() = user_id);

-- 5. Enable Supabase Realtime on this table so cross-device updates stream live
do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'owl_post_progress'
  ) then
    alter publication supabase_realtime add table public.owl_post_progress;
  end if;
end
$$;
