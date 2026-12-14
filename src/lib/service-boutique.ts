// PS-34 — Ventes Boutique (comptoir_sales) dans le « Service du jour ».
//
// Une seule source pour la Feuille de route (/api/admin/boutique/route-lines) et le
// Service du jour (/api/admin/service) : ventes d'un jour de SERVICE (service_date, donc
// y compris les précommandes comptoir faites un autre jour), comptes test exclus,
// nettes des contre-écritures (la vente annulée ET son annulation disparaissent).
//
// Lecture seule sur comptoir_sales (journal en ajout seul). L'état « Remis » vit dans
// la table à part comptoir_remises (PS-34). Rien ici ne touche la caisse.

import type { SvcOrder } from "@/lib/service-du-jour"

export interface ComptoirSaleRow {
  id: string
  sale_number?: string | null
  prenom: string | null
  profil_id: string | null
  account_id?: string | null
  payment_mode: string
  jeton_qty: number | null
  total_cents?: number | null
  items: unknown
  reverses_sale_id: string | null
  is_test?: boolean | null
  created_at?: string | null
}

export interface BoutiqueItem { name: string; qty: number }

export interface BoutiqueSale {
  id: string
  sale_number: string | null
  prenom: string | null
  profil_id: string | null
  account_id: string | null
  payment_mode: string
  jeton_qty: number | null
  total_cents: number
  items: BoutiqueItem[]
  created_at: string | null
  remis_at: string | null
}

/** Ventes nettes : hors comptes test, sans les contre-écritures ni les originaux annulés. */
export function netComptoirSales<T extends ComptoirSaleRow>(rows: T[]): T[] {
  const real = rows.filter((r) => !r.is_test)
  const reversedIds = new Set(real.filter((r) => r.reverses_sale_id).map((r) => r.reverses_sale_id as string))
  return real.filter((r) => !r.reverses_sale_id && !reversedIds.has(r.id))
}

export function toBoutiqueSale(r: ComptoirSaleRow, remisAt: string | null = null): BoutiqueSale {
  return {
    id: r.id,
    sale_number: r.sale_number ?? null,
    prenom: r.prenom ?? null,
    profil_id: r.profil_id ?? null,
    account_id: r.account_id ?? null,
    payment_mode: r.payment_mode,
    jeton_qty: r.jeton_qty ?? null,
    total_cents: Number(r.total_cents) || 0,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    items: (Array.isArray(r.items) ? r.items : []).map((it: any) => ({ name: String(it?.name ?? "Article"), qty: Number(it?.qty) || 0 })),
    created_at: r.created_at ?? null,
    remis_at: remisAt,
  }
}

const SALE_COLUMNS =
  "id, sale_number, prenom, profil_id, account_id, payment_mode, jeton_qty, total_cents, items, reverses_sale_id, is_test, created_at"

/**
 * Charge les ventes Boutique nettes d'un jour de service (client service_role).
 * withRemis : joint l'état « Remis » (comptoir_remises) — Service du jour uniquement.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function loadBoutiqueSales(admin: any, date: string, opts: { withRemis?: boolean } = {}): Promise<{ sales: BoutiqueSale[]; error: string | null }> {
  const { data: rows, error } = await admin
    .from("comptoir_sales")
    .select(SALE_COLUMNS)
    .eq("service_date", date).eq("is_test", false).order("created_at", { ascending: true })
  if (error) return { sales: [], error: error.message || String(error) }

  const kept = netComptoirSales((rows || []) as ComptoirSaleRow[])
  const remis = new Map<string, string>()
  if (opts.withRemis && kept.length > 0) {
    const { data: rem, error: remErr } = await admin
      .from("comptoir_remises").select("sale_id, remis_at").in("sale_id", kept.map((r) => r.id))
    // Table absente (migration PS-34 pas encore jouée) : on montre les ventes, sans « Remis ».
    if (remErr) return { sales: kept.map((r) => toBoutiqueSale(r)), error: `remis: ${remErr.message || String(remErr)}` }
    for (const r of (rem || []) as Array<{ sale_id: string; remis_at: string }>) remis.set(r.sale_id, r.remis_at)
  }
  return { sales: kept.map((r) => toBoutiqueSale(r, remis.get(r.id) ?? null)), error: null }
}

// ── Affichage : rattachement aux cartes enfant ──────────────────────────────

export const BOUTIQUE_MODE_LABEL: Record<string, string> = {
  wallet: "wallet ✅", especes: "espèces 💶", cb_sumup: "SumUp 💳", jeton: "jeton 🪙",
}
export function boutiqueModeLabel(mode: string): string {
  return BOUTIQUE_MODE_LABEL[mode] ?? mode
}
export function boutiqueItemsText(s: BoutiqueSale): string {
  return s.items.filter((it) => it.qty > 0).map((it) => `${it.qty > 1 ? `${it.qty}× ` : ""}${it.name}`).join(", ") || "—"
}

export interface BoutiqueCardGroup {
  key: string
  prenom: string | null
  passage: boolean        // client de passage (aucun enfant rattaché)
  sales: BoutiqueSale[]
}

export interface BoutiqueAttach {
  byOrderId: Record<string, BoutiqueSale[]>   // ventes affichées sur la carte de commande de l'enfant
  cards: BoutiqueCardGroup[]                  // cartes « 🛍️ Boutique » autonomes
}

/**
 * Rattache chaque vente à la carte de l'enfant s'il a aussi une commande du jour
 * (non annulée, hors compte test) — par profil_id, jamais par prénom (homonymes).
 * Sinon : une carte « 🛍️ Boutique » par enfant ; client de passage = une carte par vente.
 */
export function attachBoutique(orders: SvcOrder[], sales: BoutiqueSale[]): BoutiqueAttach {
  const orderByProfil = new Map<string, string>()
  for (const o of orders) {
    if (o.is_test || o.status === "cancelled" || !o.child_profil_id) continue
    if (!orderByProfil.has(o.child_profil_id)) orderByProfil.set(o.child_profil_id, o.id)
  }
  const byOrderId: Record<string, BoutiqueSale[]> = {}
  const childCards = new Map<string, BoutiqueCardGroup>()
  const passage: BoutiqueCardGroup[] = []
  for (const s of sales) {
    const oid = s.profil_id ? orderByProfil.get(s.profil_id) : undefined
    if (oid) { (byOrderId[oid] ||= []).push(s); continue }
    if (s.profil_id) {
      const g = childCards.get(s.profil_id)
      if (g) g.sales.push(s)
      else childCards.set(s.profil_id, { key: `p:${s.profil_id}`, prenom: s.prenom, passage: false, sales: [s] })
      continue
    }
    passage.push({ key: `s:${s.id}`, prenom: s.prenom, passage: true, sales: [s] })
  }
  const cards = [...childCards.values()]
    .sort((a, b) => (a.prenom || "").localeCompare(b.prenom || "", "fr"))
    .concat(passage)
  return { byOrderId, cards }
}

// ── Compteurs d'en-tête ─────────────────────────────────────────────────────

export interface BoutiqueCounts { nb: number; cents: number; aRemettre: number }

/** Ventes Boutique du jour : nombre, montant (déjà encaissé à la vente), restant à remettre.
 *  N'entre JAMAIS dans « À encaisser » (headerCounts ne lit que les commandes). */
export function boutiqueCounts(sales: BoutiqueSale[]): BoutiqueCounts {
  return {
    nb: sales.length,
    cents: sales.reduce((s, v) => s + (v.total_cents || 0), 0),
    aRemettre: sales.filter((v) => !v.remis_at).length,
  }
}
