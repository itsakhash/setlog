-- Run once in the Supabase SQL Editor to let body weight entries sync.
alter table public.items drop constraint if exists items_kind_check;
alter table public.items add constraint items_kind_check
  check (kind in ('workout', 'routine', 'exercise', 'bodyweight'));
