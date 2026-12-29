-- Invite codes for new accounts. Run in the Supabase SQL Editor, then:
--   1. insert into public.invite_codes values ('pick-your-own-code');
--   2. Authentication > Hooks > Add hook > Before User Created > Postgres > public.check_invite
--   3. Only then turn on "Allow new users to sign up".
-- Keep your real code out of this file: the repository is public.
create table if not exists public.invite_codes (code text primary key check (length(code) >= 8));

-- Nobody using the app can read the codes. Only the sign-up service can.
alter table public.invite_codes enable row level security;
revoke all on public.invite_codes from anon, authenticated;
grant select on public.invite_codes to supabase_auth_admin;
drop policy if exists "sign-up service reads codes" on public.invite_codes;
create policy "sign-up service reads codes" on public.invite_codes for select to supabase_auth_admin using (true);

create or replace function public.check_invite(event jsonb) returns jsonb
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from public.invite_codes c where c.code = event -> 'user' -> 'user_metadata' ->> 'invite_code') then
    return '{}'::jsonb;
  end if;
  return jsonb_build_object('error', jsonb_build_object('message', 'That invite code is not valid.', 'http_code', 403));
end $$;

grant usage on schema public to supabase_auth_admin;
grant execute on function public.check_invite(jsonb) to supabase_auth_admin;
revoke execute on function public.check_invite(jsonb) from public, anon, authenticated;
