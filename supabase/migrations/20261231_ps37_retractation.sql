-- PS-37 — Rétractation d'une recharge en ligne du Panda Wallet (CGV v2, art. 7).
-- Une ligne par recharge à laquelle le parent a renoncé (recharge_tx_id unique = une seule fois).
-- Le wallet est débité tout de suite ; le remboursement CB est fait dans Stripe par Rachel (14 jours max).
alter type public.wallet_transaction_type add value if not exists 'retractation';

create table if not exists public.wallet_retractations (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.accounts(id),
  recharge_tx_id uuid not null unique references public.wallet_transactions(id),
  stripe_payment_intent_id text not null,
  rembourse_cents int not null check (rembourse_cents > 0),
  bonus_annule_cents int not null default 0 check (bonus_annule_cents >= 0),
  nom text not null,
  email text not null,
  statut text not null default 'a_rembourser' check (statut in ('a_rembourser','rembourse')),
  accuse_envoye_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.wallet_retractations enable row level security;
revoke all on table public.wallet_retractations from public, anon, authenticated;
grant select, insert, update on table public.wallet_retractations to service_role;

-- Calcul : les dépenses faites depuis la recharge consomment d'abord le bonus de cette recharge,
-- puis le solde d'avant, puis l'argent de la recharge. On rembourse ce qui reste de cet argent.
-- p_confirmer = false → aperçu, aucune écriture.
create or replace function public.wallet_retracter(
  p_account_id uuid, p_tx_id uuid, p_paye_cents int, p_nom text, p_email text, p_confirmer boolean
) returns jsonb language plpgsql security definer set search_path to 'public','pg_temp' as $$
declare
  w public.wallets; t public.wallet_transactions;
  v_bonus int; v_avant int; v_depense int; v_bonus_reste int; v_remb int; v_solde int; v_id uuid := null;
begin
  select * into w from public.wallets where account_id = p_account_id for update;
  if not found then raise exception 'RECHARGE_INTROUVABLE'; end if;
  select * into t from public.wallet_transactions
    where id = p_tx_id and wallet_id = w.id and type::text = 'credit_purchase' and stripe_payment_intent_id is not null;
  if not found or p_paye_cents is null or p_paye_cents <= 0 or p_paye_cents > t.amount_cents then
    raise exception 'RECHARGE_INTROUVABLE';
  end if;
  if exists (select 1 from public.wallet_retractations where recharge_tx_id = p_tx_id) then raise exception 'DEJA_RETRACTEE'; end if;

  v_bonus := t.amount_cents - p_paye_cents;
  v_avant := greatest(0, t.balance_after_cents - t.amount_cents);
  select greatest(0, coalesce(-sum(amount_cents), 0)) into v_depense
    from public.wallet_transactions
    where wallet_id = w.id and created_at > t.created_at
      and type::text in ('debit_order','debit_boutique','refund','refund_boutique');
  v_bonus_reste := least(greatest(0, v_bonus - v_depense), w.balance_cents);
  v_remb := least(greatest(0, p_paye_cents - greatest(0, v_depense - v_bonus - v_avant)), w.balance_cents - v_bonus_reste);
  if v_remb <= 0 then raise exception 'RIEN_A_REMBOURSER'; end if;
  v_solde := w.balance_cents - v_remb - v_bonus_reste;

  if p_confirmer then
    insert into public.wallet_retractations (account_id, recharge_tx_id, stripe_payment_intent_id, rembourse_cents, bonus_annule_cents, nom, email)
      values (p_account_id, p_tx_id, t.stripe_payment_intent_id, v_remb, v_bonus_reste, p_nom, p_email) returning id into v_id;
    insert into public.wallet_transactions (wallet_id, type, amount_cents, balance_after_cents, description)
      values (w.id, 'retractation', -(v_remb + v_bonus_reste), v_solde,
        'Rétractation recharge' || case when v_bonus_reste > 0 then ' (bonus annulé)' else '' end);
    update public.wallets set balance_cents = v_solde,
      total_debited_cents = coalesce(total_debited_cents,0) + v_remb + v_bonus_reste, updated_at = now() where id = w.id;
  end if;
  return jsonb_build_object('id', v_id, 'rembourse_cents', v_remb, 'bonus_annule_cents', v_bonus_reste, 'solde_cents', v_solde);
end $$;
revoke execute on function public.wallet_retracter(uuid,uuid,int,text,text,boolean) from public, anon, authenticated;
grant execute on function public.wallet_retracter(uuid,uuid,int,text,text,boolean) to service_role;
