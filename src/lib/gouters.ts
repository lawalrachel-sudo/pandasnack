// PS-31 — Goûters / snacks en précommande. Les articles vendus au comptoir (sellable_comptoir,
// « comptoir-only » = ni sellable_alone ni sellable_in_menu) deviennent commandables dans
// /commander, variantes comprises, avec le stock existant (catalog_items.stock_qty, null = non
// suivi). Paiement : même circuit que la commande (Panda Wallet / Stripe / sur place). Le stock
// est décrémenté une seule fois par la base (gouter_sync_order, migration 20261022). Pur, testé.

import { isComptoirOnly } from "./comptoir"

export const GOUTER_PHRASE = "Réservez et réglez le goûter à l'avance, pour avant le cours ou l'inter-cours du samedi."
export const GOUTER_SECTION = { title: "Le goûter", emoji: "🍪" } as const

export interface GouterItem {
  id: string
  sku?: string | null
  name: string
  active: boolean
  coming_soon?: boolean | null
  sellable_comptoir?: boolean | null
  sellable_alone?: boolean | null
  sellable_in_menu?: boolean | null
  parent_id?: string | null
  price_alone_cents: number | null
  stock_qty?: number | null
  sort_order?: number | null
}

/** Créneaux où le goûter est proposé : les jours de cours (pas Devoirs du soir, pas stage). */
export function gouterSlotOk(dayType: string | null | undefined): boolean {
  return !!dayType && dayType !== "devoirs" && dayType !== "stage"
}

function baseOk(i: GouterItem | null | undefined): boolean {
  return !!i && i.active === true && !i.coming_soon && isComptoirOnly(i)
}

/** L'article (ou la variante, avec son parent) est-il précommandable ? */
export function isGouterPrecommandable(item: GouterItem | null | undefined, parent?: GouterItem | null): boolean {
  if (!baseOk(item)) return false
  if (item!.parent_id) return baseOk(parent) && parent!.id === item!.parent_id
  return true
}

/** Prix d'une ligne : celui du parent pour une variante (règle PS-08a-d). */
export function gouterPriceCents(item: GouterItem, parent?: GouterItem | null): number | null {
  return item.parent_id ? (parent?.price_alone_cents ?? null) : item.price_alone_cents
}

/** Unités encore commandables dans CETTE commande (null = stock non suivi). */
export function gouterStockLeft(stockQty: number | null | undefined, alreadyInOrder: number): number | null {
  if (stockQty == null) return null
  return Math.max(0, stockQty - alreadyInOrder)
}

export type GouterRefus = "INDISPONIBLE" | "VARIANTE_REQUISE" | "STOCK" | "CRENEAU" | "PRIX"

/** Contrôle serveur d'un ajout de goûter (1 unité). */
export function gouterAddCheck(a: {
  item: GouterItem | null
  parent?: GouterItem | null
  hasVariants: boolean
  dayType: string | null | undefined
  alreadyInOrder: number
}): { ok: true; priceCents: number } | { ok: false; code: GouterRefus } {
  if (!gouterSlotOk(a.dayType)) return { ok: false, code: "CRENEAU" }
  if (!isGouterPrecommandable(a.item, a.parent)) return { ok: false, code: "INDISPONIBLE" }
  if (!a.item!.parent_id && a.hasVariants) return { ok: false, code: "VARIANTE_REQUISE" }
  const left = gouterStockLeft(a.item!.stock_qty, a.alreadyInOrder)
  if (left !== null && left < 1) return { ok: false, code: "STOCK" }
  const price = gouterPriceCents(a.item!, a.parent)
  if (price == null || price < 0) return { ok: false, code: "PRIX" }
  return { ok: true, priceCents: price }
}

export function gouterRefusMessage(code: GouterRefus): string {
  switch (code) {
    case "STOCK": return "Plus de stock pour ce goûter."
    case "VARIANTE_REQUISE": return "Choisis d'abord le parfum ou la variante."
    case "CRENEAU": return "Le goûter se réserve pour les jours de cours."
    default: return "Ce goûter n'est pas disponible."
  }
}

/** Libellé de ligne : « Parent · Variante » (même forme qu'au comptoir). */
export function gouterLineLabel(item: GouterItem, parent?: GouterItem | null): string {
  return item.parent_id && parent ? `${parent.name} · ${item.name}` : item.name
}

export interface GouterCard<T extends GouterItem = GouterItem> { item: T; variants: T[] }

/** Cartes de la section goûter : articles comptoir-only précommandables, variantes regroupées.
 *  Un article à variantes dont aucune n'est disponible disparaît ; épuisé (stock 0) = gardé
 *  (affiché « Épuisé » côté écran). */
export function buildGouterCards<T extends GouterItem>(all: T[]): GouterCard<T>[] {
  const byParent = new Map<string, T[]>()
  for (const i of all) if (i.parent_id) byParent.set(i.parent_id, [...(byParent.get(i.parent_id) || []), i])
  const sort = (a: T, b: T) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || a.name.localeCompare(b.name, "fr")
  const cards: GouterCard<T>[] = []
  for (const i of all) {
    if (i.parent_id || !isGouterPrecommandable(i)) continue
    const children = byParent.get(i.id) || []
    if (children.length > 0) {
      const vs = children.filter((v) => isGouterPrecommandable(v, i)).sort(sort)
      if (vs.length === 0) continue
      cards.push({ item: i, variants: vs })
    } else {
      cards.push({ item: i, variants: [] })
    }
  }
  return cards.sort((a, b) => sort(a.item, b.item))
}
