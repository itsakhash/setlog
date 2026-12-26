-- Run once: Supabase dashboard > SQL Editor > paste all of this > Run.
create table if not exists public.items (
  user_id    uuid        not null default auth.uid() references auth.users (id) on delete cascade,
  kind       text        not null check (kind in ('workout', 'routine', 'exercise', 'bodyweight')),
  id         text        not null,
  data       jsonb,
  deleted    boolean     not null default false,
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, id)
);

-- Row level security: a signed-in person reaches only their own rows.
alter table public.items enable row level security;

drop policy if exists "own rows: read" on public.items;
drop policy if exists "own rows: add" on public.items;
drop policy if exists "own rows: change" on public.items;
create policy "own rows: read" on public.items for select to authenticated
  using ((select auth.uid()) = user_id);
create policy "own rows: add" on public.items for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy "own rows: change" on public.items for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Let signed-in users reach the table. Signed-out visitors get nothing.
revoke all on public.items from anon, authenticated;
grant select, insert, update on public.items to authenticated;
