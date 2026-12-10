-- Cancelamento pedido pelo cliente em Minha conta (pedido do dono em 10/12/2026).
--
-- Regras (as mesmas de src/utils/orderCancellation.js, que só decide o que a tela mostra):
--   pedido pago, ainda "Pago" (a farmácia não marcou "Em preparação"), com pagamento há até 7 dias
--     -> automático: a order-cancel estorna no Mercado Pago na hora e o pedido fica cancelado;
--   pedido pago em preparação ou enviado, ou "Pago" há mais de 7 dias, ou entregue há até 7 dias
--     -> vai para análise da farmácia (Admin › Pedidos), que estorna ou recusa com resposta;
--   entregue há mais de 7 dias -> deadline_passed (atendimento pelo WhatsApp);
--   sem pagamento confirmado -> not_paid (não há o que devolver).
-- Enquanto o estorno automático está em andamento, o pedido não pode passar para preparação, envio ou
-- entrega (gatilho; a trava do pedido decide quem chegou primeiro, o cliente ou a farmácia).
-- Quando o pedido fica estornado, o pedido de cancelamento vira "refunded" e, se o pedido ainda estava
-- "Pago" ou "Em preparação", ele fica "Cancelado".

create table if not exists public.order_cancellations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  customer_id uuid not null references auth.users(id) on delete restrict,
  reason text check (reason is null or char_length(reason) <= 500),
  mode text not null check (mode in ('auto', 'review')),
  status text not null check (status in ('refunding', 'review', 'refunded', 'declined')),
  order_status_at_request text not null,
  refund_error text check (refund_error is null or refund_error ~ '^[a-z_]{1,60}$'),
  answer text check (answer is null or char_length(answer) <= 500),
  decided_by text,
  requested_at timestamptz not null default now(),
  decided_at timestamptz,
  updated_at timestamptz not null default now()
);
create index if not exists order_cancellations_open_idx on public.order_cancellations(requested_at desc)
  where status in ('refunding', 'review');
create index if not exists order_cancellations_customer_idx on public.order_cancellations(customer_id);

alter table public.order_cancellations enable row level security;
revoke all on public.order_cancellations from public, anon, authenticated;
grant select, insert, update, delete on public.order_cancellations to service_role;
-- O cliente lê só os próprios pedidos de cancelamento, sem refund_error e sem quem decidiu.
grant select (id, order_id, customer_id, reason, mode, status, answer, requested_at, decided_at) on public.order_cancellations to authenticated;
drop policy if exists order_cancellations_own_read on public.order_cancellations;
create policy order_cancellations_own_read on public.order_cancellations
  for select to authenticated using (customer_id = (select auth.uid()));

-- Pedido de cancelamento com o pedido travado. Mesma chamada de novo devolve o pedido já registrado
-- (result = 'existing'), para a order-cancel retomar um estorno automático interrompido.
create or replace function public.request_order_cancellation(p_order_id uuid, p_customer_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  o public.orders%rowtype;
  c public.order_cancellations%rowtype;
  v_mode text;
  v_reason text := nullif(left(btrim(coalesce(p_reason, '')), 500), '');
begin
  if p_order_id is null or p_customer_id is null then raise exception 'invalid_request'; end if;
  select * into o from public.orders where id = p_order_id for update;
  if not found or o.customer_id is distinct from p_customer_id then raise exception 'order_not_found'; end if;

  select * into c from public.order_cancellations where order_id = o.id;
  if c.id is not null then
    return jsonb_build_object('result', 'existing', 'mode', c.mode, 'status', c.status, 'order_id', o.id,
      'payment_status', o.payment_status, 'order_status', o.status, 'total', o.total,
      'paid_payment_id', coalesce(o.paid_payment_id, o.payment_details ->> 'payment_id'), 'payment_provider', o.payment_provider);
  end if;

  if o.payment_status = 'refunded' or o.status = 'cancelled' then raise exception 'already_cancelled'; end if;
  if o.payment_status <> 'paid' then raise exception 'not_paid'; end if;

  if o.status = 'paid' and coalesce(o.paid_at, o.created_at) >= now() - interval '7 days' then
    v_mode := 'auto';
  elsif o.status in ('paid', 'processing', 'shipped') then
    v_mode := 'review';
  elsif o.status = 'delivered' and coalesce(o.delivered_at, o.updated_at) >= now() - interval '7 days' then
    v_mode := 'review';
  else
    raise exception 'deadline_passed';
  end if;

  insert into public.order_cancellations (order_id, customer_id, reason, mode, status, order_status_at_request)
  values (o.id, o.customer_id, v_reason, v_mode, case when v_mode = 'auto' then 'refunding' else 'review' end, o.status)
  returning * into c;

  return jsonb_build_object('result', 'created', 'mode', c.mode, 'status', c.status, 'order_id', o.id,
    'payment_status', o.payment_status, 'order_status', o.status, 'total', o.total,
    'paid_payment_id', coalesce(o.paid_payment_id, o.payment_details ->> 'payment_id'), 'payment_provider', o.payment_provider);
end;
$$;
revoke all on function public.request_order_cancellation(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.request_order_cancellation(uuid, uuid, text) to service_role;

-- Gatilho no pedido: trava o preparo durante o estorno automático e fecha o cancelamento quando estorna.
create or replace function public.order_cancellation_guard()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and new.status in ('processing', 'shipped', 'delivered')
    and exists (select 1 from public.order_cancellations c where c.order_id = new.id and c.status = 'refunding') then
    raise exception 'cancellation_in_progress';
  end if;
  if new.payment_status = 'refunded' and old.payment_status is distinct from 'refunded'
    and new.status in ('paid', 'processing')
    and exists (select 1 from public.order_cancellations c where c.order_id = new.id and c.status in ('refunding', 'review')) then
    new.status := 'cancelled';
  end if;
  return new;
end;
$$;
drop trigger if exists orders_cancellation_guard on public.orders;
create trigger orders_cancellation_guard before update on public.orders
  for each row execute function public.order_cancellation_guard();

create or replace function public.order_cancellation_refunded()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.payment_status = 'refunded' and old.payment_status is distinct from 'refunded' then
    update public.order_cancellations
      set status = 'refunded', refund_error = null, decided_at = coalesce(decided_at, now()), updated_at = now()
    where order_id = new.id and status in ('refunding', 'review');
  end if;
  return null;
end;
$$;
drop trigger if exists orders_cancellation_refunded on public.orders;
create trigger orders_cancellation_refunded after update of payment_status on public.orders
  for each row execute function public.order_cancellation_refunded();

revoke all on function public.order_cancellation_guard() from public, anon, authenticated;
revoke all on function public.order_cancellation_refunded() from public, anon, authenticated;
