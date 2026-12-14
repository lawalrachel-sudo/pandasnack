-- PS-34 — Service du jour : case « Remis » par vente Boutique.
--
-- comptoir_sales est en AJOUT SEUL (trigger trg_comptoir_sales_append_only) : on n'y
-- touche pas. L'état « remis à l'enfant » vit dans cette petite table à part, une ligne
-- par vente remise (sale_id = clé primaire → un double clic ne crée jamais 2 lignes).
-- Décocher = supprimer la ligne. Aucun effet sur la caisse (caisse_z, clôtures) ni sur
-- le journal comptoir. Accès uniquement via les routes admin (service_role).

create table if not exists public.comptoir_remises (
  sale_id uuid primary key references public.comptoir_sales(id),
  remis_at timestamptz not null default now()
);

comment on table public.comptoir_remises is
  'PS-34 — ventes Boutique remises (case « Remis » du Service du jour). Hors caisse.';

alter table public.comptoir_remises enable row level security;
-- Aucune policy : ni anon ni authenticated ne lisent/écrivent. service_role contourne la RLS.
revoke all on table public.comptoir_remises from public, anon, authenticated;
grant select, insert, delete on table public.comptoir_remises to service_role;
