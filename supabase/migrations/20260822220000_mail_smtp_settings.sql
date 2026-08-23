-- =============================================================================
-- SMTP de la empresa (facturas y avisos). Solo admin.
-- La contraseña no se expone al cliente: get_mail_settings omite smtp_password.
-- NO toca usuarios, catálogo, colores ni tallas.
-- =============================================================================

create table if not exists public.mail_settings (
  id uuid primary key default gen_random_uuid(),
  is_singleton boolean not null default true unique check (is_singleton),
  from_name text not null default 'ELUNA',
  from_email text,
  smtp_host text,
  smtp_port integer not null default 587 check (smtp_port > 0 and smtp_port < 65536),
  smtp_user text,
  smtp_password text,
  smtp_secure text not null default 'starttls'
    check (smtp_secure in ('starttls', 'ssl', 'none')),
  smtp_enabled boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

insert into public.mail_settings (from_name, smtp_port, smtp_secure, smtp_enabled)
values ('ELUNA', 587, 'starttls', false)
on conflict (is_singleton) do nothing;

drop trigger if exists mail_settings_updated_at on public.mail_settings;
create trigger mail_settings_updated_at
  before update on public.mail_settings
  for each row execute function public.set_updated_at();

alter table public.mail_settings enable row level security;

drop policy if exists "mail_settings_admin_all" on public.mail_settings;
-- Sin SELECT para authenticated: la contraseña solo la lee el service role
-- o las funciones security definer. El admin usa get_mail_settings / save_mail_settings.

create or replace function public.get_mail_settings()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.mail_settings;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  select * into v_row from public.mail_settings where is_singleton limit 1;
  if not found then
    insert into public.mail_settings (from_name) values ('ELUNA')
    returning * into v_row;
  end if;

  return json_build_object(
    'from_name', v_row.from_name,
    'from_email', v_row.from_email,
    'smtp_host', v_row.smtp_host,
    'smtp_port', v_row.smtp_port,
    'smtp_user', v_row.smtp_user,
    'smtp_secure', v_row.smtp_secure,
    'smtp_enabled', v_row.smtp_enabled,
    'password_set', coalesce(length(trim(v_row.smtp_password)) > 0, false)
  );
end;
$$;

create or replace function public.save_mail_settings(
  p_from_name text,
  p_from_email text,
  p_smtp_host text,
  p_smtp_port integer,
  p_smtp_user text,
  p_smtp_password text,
  p_smtp_secure text,
  p_smtp_enabled boolean
)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_from_name text;
  v_from_email text;
  v_host text;
  v_user text;
  v_secure text;
  v_port integer;
  v_password text;
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  v_from_name := nullif(trim(coalesce(p_from_name, '')), '');
  v_from_email := nullif(lower(trim(coalesce(p_from_email, ''))), '');
  v_host := nullif(trim(coalesce(p_smtp_host, '')), '');
  v_user := nullif(trim(coalesce(p_smtp_user, '')), '');
  v_secure := coalesce(nullif(trim(coalesce(p_smtp_secure, '')), ''), 'starttls');
  v_port := coalesce(p_smtp_port, 587);
  v_password := nullif(regexp_replace(trim(coalesce(p_smtp_password, '')), '[[:space:]]+', '', 'g'), '');

  if v_from_name is null then
    v_from_name := 'ELUNA';
  end if;
  if v_from_email is not null and v_from_email not like '%@%' then
    raise exception 'invalid_from_email';
  end if;
  if v_port < 1 or v_port > 65535 then
    raise exception 'invalid_smtp_port';
  end if;
  if v_secure not in ('starttls', 'ssl', 'none') then
    raise exception 'invalid_smtp_secure';
  end if;
  if p_smtp_enabled then
    if v_host is null or v_user is null or v_from_email is null then
      raise exception 'smtp_incomplete';
    end if;
  end if;

  insert into public.mail_settings as ms (
    is_singleton, from_name, from_email, smtp_host, smtp_port, smtp_user,
    smtp_password, smtp_secure, smtp_enabled, updated_by
  ) values (
    true, v_from_name, v_from_email, v_host, v_port, v_user,
    v_password, v_secure, coalesce(p_smtp_enabled, false), auth.uid()
  )
  on conflict (is_singleton) do update set
    from_name = excluded.from_name,
    from_email = excluded.from_email,
    smtp_host = excluded.smtp_host,
    smtp_port = excluded.smtp_port,
    smtp_user = excluded.smtp_user,
    smtp_password = case
      when v_password is null then ms.smtp_password
      else excluded.smtp_password
    end,
    smtp_secure = excluded.smtp_secure,
    smtp_enabled = excluded.smtp_enabled,
    updated_by = excluded.updated_by;

  if p_smtp_enabled then
    if not exists (
      select 1 from public.mail_settings
      where is_singleton and coalesce(length(trim(smtp_password)), 0) > 0
    ) then
      raise exception 'smtp_password_required';
    end if;
  end if;

  return public.get_mail_settings();
end;
$$;

revoke all on function public.get_mail_settings() from public, anon;
revoke all on function public.save_mail_settings(text, text, text, integer, text, text, text, boolean) from public, anon;
grant execute on function public.get_mail_settings() to authenticated;
grant execute on function public.save_mail_settings(text, text, text, integer, text, text, text, boolean) to authenticated;
