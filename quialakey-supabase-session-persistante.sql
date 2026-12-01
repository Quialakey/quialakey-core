-- A executer une fois dans le projet Supabase Agence existant.
-- La session Supabase et la ligne agency_sessions restent necessaires.
-- La deconnexion et le changement de mot de passe continuent de supprimer cette ligne.
begin;

create or replace function public.current_agency_id()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select agency_id
  from public.agency_sessions
  where auth_user_id = (select auth.uid())
  limit 1;
$$;

create or replace function public.change_agency_password(p_current_password text, p_new_password text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare account public.agency_accounts%rowtype;
begin
  if p_new_password !~ '^[0-9]{6}$' then return false; end if;
  select a.* into account from public.agency_accounts a
  join public.agency_sessions s on s.agency_id = a.agency_id
  where s.auth_user_id = auth.uid() for update of a;
  if not found or account.password_hash <> extensions.crypt(p_current_password, account.password_hash) then
    return false;
  end if;
  update public.agency_accounts set password_hash = extensions.crypt(p_new_password, extensions.gen_salt('bf'))
  where agency_id = account.agency_id;
  delete from public.agency_sessions where agency_id = account.agency_id;
  return true;
end;
$$;

commit;
