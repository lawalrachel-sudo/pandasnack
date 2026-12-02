// PS-31 — Contrôle de stock des goûters au moment du paiement (ceinture + bretelles : l'ajout
// au panier contrôle déjà la commande, mais une autre famille a pu prendre les dernières unités
// entre-temps). La décrémentation, elle, est faite une seule fois par la base (gouter_sync_order).

import { isComptoirOnly } from "./comptoir"

interface Line { order_id: string; catalog_item_id: string | null; menu_formula_id: string | null; quantity: number | null }
interface Cat { id: string; name: string; stock_qty: number | null; sellable_comptoir: boolean | null; sellable_alone: boolean | null; sellable_in_menu: boolean | null }

/** Renvoie le nom du premier goûter dont le stock ne couvre plus les commandes, sinon null. */
export function gouterShortfall(lines: Line[], cats: Cat[]): string | null {
  const byId = new Map(cats.map((c) => [c.id, c]))
  const need = new Map<string, number>()
  for (const l of lines) {
    if (!l.catalog_item_id || l.menu_formula_id) continue
    const c = byId.get(l.catalog_item_id)
    if (!c || !isComptoirOnly(c) || c.stock_qty == null) continue
    need.set(c.id, (need.get(c.id) || 0) + (l.quantity || 1))
  }
  for (const [id, n] of need) {
    const c = byId.get(id)!
    if ((c.stock_qty ?? 0) < n) return c.name
  }
  return null
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function checkGouterStock(supabase: any, orderIds: string[]): Promise<string | null> {
  if (orderIds.length === 0) return null
  const { data: lines } = await supabase.from("order_items")
    .select("order_id, catalog_item_id, menu_formula_id, quantity").in("order_id", orderIds)
  const ids = Array.from(new Set(((lines || []) as Line[]).map((l) => l.catalog_item_id).filter(Boolean))) as string[]
  if (ids.length === 0) return null
  const { data: cats } = await supabase.from("catalog_items")
    .select("id, name, stock_qty, sellable_comptoir, sellable_alone, sellable_in_menu").in("id", ids)
  return gouterShortfall((lines || []) as Line[], (cats || []) as Cat[])
}
