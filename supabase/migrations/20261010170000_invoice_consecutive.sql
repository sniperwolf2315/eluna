-- Consecutivo EL-00001 y datos de envío para consultar facturas.

insert into public.document_sequences (doc_type, prefix, next_number)
values ('factura', 'EL-', 1)
on conflict (doc_type) do nothing;

alter table public.retail_sales
  add column if not exists invoice_number text,
  add column if not exists sent_email boolean not null default false,
  add column if not exists sent_whatsapp boolean not null default false,
  add column if not exists sent_at timestamptz;

create unique index if not exists retail_sales_invoice_number_key
  on public.retail_sales (invoice_number)
  where invoice_number is not null;

create or replace function public.assign_retail_invoice_number()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prefix text;
  v_number integer;
begin
  if new.invoice_number is not null and length(trim(new.invoice_number)) > 0 then
    return new;
  end if;

  update public.document_sequences
  set next_number = next_number + 1
  where doc_type = 'factura'
  returning prefix, next_number - 1 into v_prefix, v_number;

  if not found then
    raise exception 'invoice_sequence_missing';
  end if;

  new.invoice_number := v_prefix || lpad(v_number::text, 5, '0');
  return new;
end;
$$;

drop trigger if exists retail_sales_invoice_number on public.retail_sales;
create trigger retail_sales_invoice_number
  before insert on public.retail_sales
  for each row
  execute function public.assign_retail_invoice_number();

-- Facturas ya guardadas, en el orden en que se crearon.
do $$
declare
  r record;
  v_prefix text;
  v_number integer;
begin
  for r in
    select id
    from public.retail_sales
    where invoice_number is null
    order by created_at, id
  loop
    update public.document_sequences
    set next_number = next_number + 1
    where doc_type = 'factura'
    returning prefix, next_number - 1 into v_prefix, v_number;

    update public.retail_sales
    set invoice_number = v_prefix || lpad(v_number::text, 5, '0')
    where id = r.id;
  end loop;
end $$;

create or replace function public.record_invoice_delivery(
  p_sale_id uuid,
  p_sent_email boolean,
  p_sent_whatsapp boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then
    raise exception 'forbidden';
  end if;

  update public.retail_sales
  set sent_email = sent_email or coalesce(p_sent_email, false),
      sent_whatsapp = sent_whatsapp or coalesce(p_sent_whatsapp, false),
      sent_at = now()
  where id = p_sale_id;

  if not found then
    raise exception 'invoice_not_found';
  end if;

  insert into public.audit_log (actor_id, action, entity, entity_id, new_value)
  values (
    auth.uid(),
    'envio_factura',
    'retail_sales',
    p_sale_id,
    jsonb_build_object(
      'email', coalesce(p_sent_email, false),
      'whatsapp', coalesce(p_sent_whatsapp, false)
    )
  );
end;
$$;

grant execute on function public.record_invoice_delivery(uuid, boolean, boolean) to authenticated;
