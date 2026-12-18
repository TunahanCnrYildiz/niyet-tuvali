-- Run once in Supabase > SQL Editor.
create table if not exists public.widgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  spec jsonb not null,
  x int not null check (x >= 0),
  y int not null check (y >= 0),
  w int not null check (w between 1 and 12),
  h int not null check (h between 1 and 20),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists widgets_user_idx on public.widgets (user_id);

-- Expose only this table, only to signed-in users, through the Data API
-- (needed when "Grant API access to new tables automatically" is off). Anonymous visitors get nothing.
revoke all on public.widgets from anon;
grant select, insert, update, delete on public.widgets to authenticated;

-- Every user sees and changes only their own canvas (Z1).
alter table public.widgets enable row level security;

drop policy if exists "own widgets: select" on public.widgets;
drop policy if exists "own widgets: insert" on public.widgets;
drop policy if exists "own widgets: update" on public.widgets;
drop policy if exists "own widgets: delete" on public.widgets;

create policy "own widgets: select" on public.widgets for select to authenticated using (auth.uid() = user_id);
create policy "own widgets: insert" on public.widgets for insert to authenticated with check (auth.uid() = user_id);
create policy "own widgets: update" on public.widgets for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "own widgets: delete" on public.widgets for delete to authenticated using (auth.uid() = user_id);
