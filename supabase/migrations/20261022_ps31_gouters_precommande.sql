-- PS-31 — Goûters / snacks en précommande : le stock des articles comptoir (catalog_items.stock_qty,
-- null = non suivi) est décrémenté UNE SEULE FOIS quand une précommande passe en production
-- (paid, ou pending_payment + on_site), et restitué une seule fois à l'annulation (ou à la
-- suppression d'une ligne déjà décomptée). Même mécanique que bubble_sync_order (PS-23) :
-- journal en ajout seul + clé unique (source, order_item_id) → idempotent quel que soit le
-- nombre de transitions (on_site → paid, renvoi webhook, re-confirmation…).

-- 1. Journal ------------------------------------------------------------------------------------
create table if not exists public.precommande_stock_mouvements (
  id uuid primary key default gen_random_uuid(),
  order_item_id uuid not null,            -- pas de FK : la ligne peut être supprimée après coup
  order_id uuid,
  catalog_item_id uuid not null references public.catalog_items(id),
  qty int not null,                       -- négatif = sortie (vente), positif = retour (annulation)
  source text not null check (source in ('vente_precommande', 'annulation')),
  is_test boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists precommande_stock_mvt_uniq
  on public.precommande_stock_mouvements (source, order_item_id);
create index if not exists precommande_stock_mvt_item_idx
  on public.precommande_stock_mouvements (catalog_item_id);

alter table public.precommande_stock_mouvements enable row level security;
-- aucune policy → service_role seul.
comment on table public.precommande_stock_mouvements is
  'PS-31 — journal (ajout seul) des sorties/retours de stock des goûters précommandés. service_role seul.';

-- 2. Synchronisation par commande -----------------------------------------------------------------
create or replace function public.gouter_sync_order(p_order_id uuid)
returns void language plpgsql security definer set search_path to 'public','pg_temp' as $fn$
declare
  v_status text; v_pm text; v_is_test boolean; v_production boolean;
  r record; v_ins uuid;
begin
  select o.status::text, o.payment_method, coalesce(a.is_test, false)
    into v_status, v_pm, v_is_test
    from public.orders o left join public.accounts a on a.id = o.account_id
   where o.id = p_order_id;
  if not found then return; end if;
  v_production := v_status = 'paid' or (v_status = 'pending_payment' and v_pm = 'on_site');

  if v_production then
    for r in
      select oi.id as oi_id, oi.catalog_item_id, coalesce(oi.quantity, 1) as qty
        from public.order_items oi
        join public.catalog_items ci on ci.id = oi.catalog_item_id
       where oi.order_id = p_order_id
         and oi.menu_formula_id is null
         and ci.sellable_comptoir = true
         and ci.stock_qty is not null
    loop
      v_ins := null;
      insert into public.precommande_stock_mouvements (order_item_id, order_id, catalog_item_id, qty, source, is_test)
        values (r.oi_id, p_order_id, r.catalog_item_id, -r.qty, 'vente_precommande', v_is_test)
        on conflict (source, order_item_id) do nothing
        returning id into v_ins;
      if v_ins is not null then
        update public.catalog_items set stock_qty = stock_qty - r.qty
         where id = r.catalog_item_id and stock_qty is not null;
      end if;
    end loop;

  elsif v_status = 'cancelled' then
    for r in
      select m.order_item_id, m.catalog_item_id, m.qty, m.is_test
        from public.precommande_stock_mouvements m
       where m.order_id = p_order_id and m.source = 'vente_precommande'
    loop
      v_ins := null;
      insert into public.precommande_stock_mouvements (order_item_id, order_id, catalog_item_id, qty, source, is_test)
        values (r.order_item_id, p_order_id, r.catalog_item_id, -r.qty, 'annulation', r.is_test)
        on conflict (source, order_item_id) do nothing
        returning id into v_ins;
      if v_ins is not null then
        update public.catalog_items set stock_qty = stock_qty - r.qty   -- r.qty < 0 → restock
         where id = r.catalog_item_id and stock_qty is not null;
      end if;
    end loop;
  end if;
end $fn$;

revoke execute on function public.gouter_sync_order(uuid) from public, anon, authenticated;

create or replace function public.gouter_orders_trg()
returns trigger language plpgsql security definer set search_path to 'public','pg_temp' as $fn$
begin
  perform public.gouter_sync_order(new.id);
  return new;
end $fn$;
revoke execute on function public.gouter_orders_trg() from public, anon, authenticated;

drop trigger if exists trg_gouter_orders on public.orders;
create trigger trg_gouter_orders after update on public.orders
  for each row
  when (new.status is distinct from old.status or new.payment_method is distinct from old.payment_method)
  execute function public.gouter_orders_trg();

-- 3. Ligne supprimée après décompte (modification d'une commande payée avant la clôture) → retour.
create or replace function public.gouter_order_items_del_trg()
returns trigger language plpgsql security definer set search_path to 'public','pg_temp' as $fn$
declare r record; v_ins uuid;
begin
  select m.catalog_item_id, m.qty, m.is_test into r
    from public.precommande_stock_mouvements m
   where m.order_item_id = old.id and m.source = 'vente_precommande';
  if found then
    insert into public.precommande_stock_mouvements (order_item_id, order_id, catalog_item_id, qty, source, is_test)
      values (old.id, old.order_id, r.catalog_item_id, -r.qty, 'annulation', r.is_test)
      on conflict (source, order_item_id) do nothing
      returning id into v_ins;
    if v_ins is not null then
      update public.catalog_items set stock_qty = stock_qty - r.qty
       where id = r.catalog_item_id and stock_qty is not null;
    end if;
  end if;
  return old;
end $fn$;
revoke execute on function public.gouter_order_items_del_trg() from public, anon, authenticated;

drop trigger if exists trg_gouter_order_items_del on public.order_items;
create trigger trg_gouter_order_items_del after delete on public.order_items
  for each row execute function public.gouter_order_items_del_trg();
