-- PS-33 — Encaissement comptoir de toute commande non réglée (Service du jour).
-- /api/admin/mark-paid passe la commande en payment_method='on_site', status='paid',
-- payment_mode in ('especes','cb_sumup','jeton'). Espèces et CB SumUp étaient déjà comptées
-- par caisse_z (branches on_site). Seul ajout : 'jeton' (jetons Bambou, sans valeur
-- monétaire, CGV §10) → precommandes.par_mode.jeton (valeur faciale, pour info) +
-- precommandes.jetons_nb ; EXCLU du TTC et des espèces attendues (avant : tombait en
-- « non encaissé »). Additif : aucun autre total modifié. orders.payment_mode est un text
-- sans contrainte CHECK → 'jeton' accepté sans DDL. Base = définition prod (PS-14b).

CREATE OR REPLACE FUNCTION public.caisse_z(p_start date, p_end date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  pre_stripe int := 0; pre_wallet int := 0; pre_especes int := 0; pre_cbsumup int := 0; pre_non int := 0; pre_nb int := 0;
  skn_total int := 0; skn_nb int := 0;  -- PS-14b : dont Sa ki ni
  pre_jeton int := 0; pre_jetons_nb int := 0;  -- PS-33 : précommandes réglées en jetons Bambou (0 € encaissé)
  cpt_wallet int := 0; cpt_especes int := 0; cpt_cbsumup int := 0; cpt_jeton int := 0; cpt_jetons_qty int := 0; cpt_nb int := 0; cpt_annul int := 0;
  w_consomme int := 0; w_stripe int := 0; w_especes int := 0; w_cbsumup int := 0; w_dette int := 0;
  articles jsonb := '[]'::jsonb;
  o record; s record; pit record; it jsonb;
  amap jsonb := '{}'::jsonb; akey text; a jsonb;
begin
  for o in
    select ord.total_cents, ord.payment_method, ord.payment_mode, ord.status, ord.sa_ki_ni
    from public.orders ord
    join public.service_slots ss on ss.id = ord.service_slot_id
    join public.accounts ac on ac.id = ord.account_id
    where ss.service_date between p_start and p_end
      and coalesce(ac.is_test,false) = false
      and (ord.status = 'paid' or (ord.status = 'pending_payment' and ord.payment_method = 'on_site'))
  loop
    pre_nb := pre_nb + 1;
    if o.sa_ki_ni then skn_total := skn_total + o.total_cents; skn_nb := skn_nb + 1; end if;
    if o.payment_method = 'card' then pre_stripe := pre_stripe + o.total_cents;
    elsif o.payment_method in ('wallet','wallet_card') then pre_wallet := pre_wallet + o.total_cents;
    elsif o.payment_method = 'on_site' and o.payment_mode = 'especes' then pre_especes := pre_especes + o.total_cents;
    elsif o.payment_method = 'on_site' and o.payment_mode = 'cb_sumup' then pre_cbsumup := pre_cbsumup + o.total_cents;
    elsif o.payment_method = 'on_site' and o.payment_mode = 'jeton' and o.status = 'paid' then pre_jeton := pre_jeton + o.total_cents; pre_jetons_nb := pre_jetons_nb + 1;
    else pre_non := pre_non + o.total_cents;
    end if;
  end loop;

  for pit in
    select coalesce(ci.sku, mf.code, 'AUTRE') as sku,
           coalesce(mf.name, ci.name, 'Article') as name,
           oi.quantity as qty, oi.line_total_cents as total
    from public.order_items oi
    join public.orders ord on ord.id = oi.order_id
    join public.service_slots ss on ss.id = ord.service_slot_id
    join public.accounts ac on ac.id = ord.account_id
    left join public.catalog_items ci on ci.id = oi.catalog_item_id
    left join public.menu_formulas mf on mf.id = oi.menu_formula_id
    where ss.service_date between p_start and p_end
      and coalesce(ac.is_test,false) = false
      and (ord.status = 'paid' or (ord.status = 'pending_payment' and ord.payment_method = 'on_site'))
  loop
    akey := 'P:' || pit.sku;
    a := coalesce(amap->akey, jsonb_build_object('sku', pit.sku, 'name', pit.name, 'qty', 0, 'total_cents', 0, 'source', 'precommande'));
    a := jsonb_set(a, '{qty}', to_jsonb((a->>'qty')::int + coalesce(pit.qty,1)));
    a := jsonb_set(a, '{total_cents}', to_jsonb((a->>'total_cents')::int + coalesce(pit.total,0)));
    amap := jsonb_set(amap, array[akey], a);
  end loop;

  for s in
    select payment_mode, total_cents, jeton_qty, reverses_sale_id, items
    from public.comptoir_sales
    where (created_at at time zone 'America/Martinique')::date between p_start and p_end
      and is_test = false
  loop
    if s.reverses_sale_id is null then cpt_nb := cpt_nb + 1; else cpt_annul := cpt_annul + 1; end if;
    if s.payment_mode = 'wallet' then cpt_wallet := cpt_wallet + s.total_cents;
    elsif s.payment_mode = 'especes' then cpt_especes := cpt_especes + s.total_cents;
    elsif s.payment_mode = 'cb_sumup' then cpt_cbsumup := cpt_cbsumup + s.total_cents;
    elsif s.payment_mode = 'jeton' then cpt_jetons_qty := cpt_jetons_qty + coalesce(s.jeton_qty,0);
    end if;
    for it in select value from jsonb_array_elements(coalesce(s.items,'[]'::jsonb)) loop
      akey := 'C:' || (it->>'sku');
      a := coalesce(amap->akey, jsonb_build_object('sku', it->>'sku', 'name', it->>'name', 'qty', 0, 'total_cents', 0, 'source', 'comptoir'));
      a := jsonb_set(a, '{qty}', to_jsonb((a->>'qty')::int + coalesce((it->>'qty')::int,0)));
      a := jsonb_set(a, '{total_cents}', to_jsonb((a->>'total_cents')::int + coalesce((it->>'line_total_cents')::int,0)));
      amap := jsonb_set(amap, array[akey], a);
    end loop;
  end loop;

  select coalesce(jsonb_agg(v), '[]'::jsonb) into articles from (select value v from jsonb_each(amap)) t;

  select
    coalesce(-sum(amount_cents) filter (where wt.type in ('debit_order','debit_boutique')),0)
      - coalesce(sum(amount_cents) filter (where wt.type in ('refund','refund_boutique')),0),
    coalesce(sum(amount_cents) filter (where wt.type in ('credit_purchase','credit_stripe')),0),
    coalesce(sum(amount_cents) filter (where wt.type='adjustment' and coalesce(wt.description,'') not ilike '%SumUp%'),0),
    coalesce(sum(amount_cents) filter (where wt.type='adjustment' and coalesce(wt.description,'') ilike '%SumUp%'),0)
  into w_consomme, w_stripe, w_especes, w_cbsumup
  from public.wallet_transactions wt
  join public.wallets w on w.id = wt.wallet_id
  join public.accounts ac on ac.id = w.account_id
  where coalesce(ac.is_test,false)=false
    and (wt.created_at at time zone 'America/Martinique')::date between p_start and p_end;

  select coalesce(sum(w.balance_cents),0) into w_dette
  from public.wallets w join public.accounts ac on ac.id=w.account_id where coalesce(ac.is_test,false)=false;

  return jsonb_build_object(
    'periode', jsonb_build_object('type', case when p_start=p_end then 'jour' else 'periode' end, 'start', p_start, 'end', p_end),
    'precommandes', jsonb_build_object('par_mode', jsonb_build_object('stripe',pre_stripe,'wallet',pre_wallet,'especes',pre_especes,'cb_sumup',pre_cbsumup,'non_encaisse',pre_non,'jeton',pre_jeton), 'nb', pre_nb, 'jetons_nb', pre_jetons_nb, 'dont_sa_ki_ni', jsonb_build_object('total', skn_total, 'nb', skn_nb)),
    'comptoir', jsonb_build_object('par_mode', jsonb_build_object('wallet',cpt_wallet,'especes',cpt_especes,'cb_sumup',cpt_cbsumup,'jeton',cpt_jeton), 'jetons_qty', cpt_jetons_qty, 'nb', cpt_nb, 'nb_annulations', cpt_annul),
    'articles', articles,
    'wallet', jsonb_build_object('consomme', w_consomme, 'recharge', jsonb_build_object('stripe',w_stripe,'especes',w_especes,'cb_sumup',w_cbsumup), 'dette_totale', w_dette),
    'totaux', jsonb_build_object(
      'ttc_par_mode', jsonb_build_object('stripe', pre_stripe, 'wallet', pre_wallet + cpt_wallet, 'especes', pre_especes + cpt_especes, 'cb_sumup', pre_cbsumup + cpt_cbsumup, 'non_encaisse', pre_non, 'jeton', cpt_jeton),
      'ttc', pre_stripe + pre_wallet + pre_especes + pre_cbsumup + pre_non + cpt_wallet + cpt_especes + cpt_cbsumup,
      'especes_attendues', pre_especes + cpt_especes + w_especes)
  );
end $function$;

revoke execute on function public.caisse_z(date, date) from public, anon, authenticated;
