import { describe, expect, it } from "vitest"
import { makeSupabaseStub, queriesOn, type QueryContext } from "@/test/supabase-stub"
import {
  attachBoutique, boutiqueCounts, boutiqueItemsText, boutiqueModeLabel, loadBoutiqueSales, netComptoirSales,
  toBoutiqueSale, type BoutiqueSale, type ComptoirSaleRow,
} from "./service-boutique"
import { headerCounts, type SvcOrder } from "./service-du-jour"

function row(p: Partial<ComptoirSaleRow> & { id: string }): ComptoirSaleRow {
  return {
    sale_number: `CPT-${p.id}`, prenom: "Léa", profil_id: "pf-lea", account_id: "acc-1",
    payment_mode: "wallet", jeton_qty: null, total_cents: 250,
    items: [{ name: "Gaufre", qty: 1 }], reverses_sale_id: null, is_test: false,
    created_at: "2026-12-14T15:00:00Z", ...p,
  }
}
const sale = (p: Partial<ComptoirSaleRow> & { id: string }, remis: string | null = null): BoutiqueSale => toBoutiqueSale(row(p), remis)

function order(p: Partial<SvcOrder> = {}): SvcOrder {
  return {
    id: "o1", order_number: "PS-1", status: "paid", payment_method: "wallet", paid_at: "2026-12-14T10:00:00Z",
    payment_mode: null, prepared_at: null, total_cents: 800, special_request: null, created_at: "2026-12-13T10:00:00Z",
    account_id: "acc-1", is_test: false, child_prenom: "Léa", child_profil_id: "pf-lea", child_classe: "CM1",
    notes_allergies: null, parent_nom: "Martin", parent_telephone: null, items: [], ...p,
  }
}

// Base simulée : la requête comptoir_sales ne renvoie QUE les lignes dont service_date
// correspond au filtre .eq("service_date") — comme Postgres.
function adminWith(rows: Array<ComptoirSaleRow & { service_date: string }>, remises: Array<{ sale_id: string; remis_at: string }> | "missing" = []) {
  return makeSupabaseStub({
    user: null,
    resolve: (ctx: QueryContext) => {
      if (ctx.table === "comptoir_sales") {
        return { data: rows.filter((r) => r.service_date === ctx.eq.service_date && (ctx.eq.is_test === undefined || !!r.is_test === ctx.eq.is_test)) }
      }
      if (ctx.table === "comptoir_remises") {
        if (remises === "missing") return { error: { message: 'relation "comptoir_remises" does not exist' } }
        const ids = ctx.in.sale_id || []
        return { data: remises.filter((r) => ids.includes(r.sale_id)) }
      }
      return { data: null }
    },
  })
}

describe("netComptoirSales (PS-34)", () => {
  it("vente annulée exclue : l'original ET sa contre-écriture disparaissent", () => {
    const kept = netComptoirSales([
      row({ id: "a" }), row({ id: "b" }),
      row({ id: "rev-b", reverses_sale_id: "b", total_cents: -250, items: [{ name: "Gaufre", qty: -1 }] }),
    ])
    expect(kept.map((r) => r.id)).toEqual(["a"])
  })
  it("comptes test exclus", () => {
    expect(netComptoirSales([row({ id: "a", is_test: true }), row({ id: "b" })]).map((r) => r.id)).toEqual(["b"])
  })
})

describe("loadBoutiqueSales (PS-34)", () => {
  const DAY = "2026-12-14"
  it("vente du jour visible, filtrée sur service_date (pas sur la date d'encaissement)", async () => {
    const admin = adminWith([
      { ...row({ id: "today" }), service_date: DAY },
      { ...row({ id: "other" }), service_date: "2026-12-15" },
    ])
    const { sales, error } = await loadBoutiqueSales(admin, DAY)
    expect(error).toBeNull()
    expect(sales.map((s) => s.id)).toEqual(["today"])
    const q = queriesOn(admin, "comptoir_sales")[0]
    expect(q.eq.service_date).toBe(DAY)
    expect(q.eq.is_test).toBe(false)
  })

  it("précommande comptoir faite un autre jour : visible au jour de service, pas au jour de la vente", async () => {
    const pre = { ...row({ id: "pre", created_at: "2026-12-10T16:00:00Z" }), service_date: DAY }
    const admin = adminWith([pre])
    expect((await loadBoutiqueSales(admin, DAY)).sales.map((s) => s.id)).toEqual(["pre"])
    expect((await loadBoutiqueSales(admin, "2026-12-10")).sales).toEqual([])
  })

  it("vente annulée exclue (même si l'annulation date d'un autre jour, elle porte le service_date d'origine)", async () => {
    const admin = adminWith([
      { ...row({ id: "x" }), service_date: DAY },
      { ...row({ id: "rev-x", reverses_sale_id: "x", total_cents: -250, created_at: "2026-12-16T09:00:00Z" }), service_date: DAY },
      { ...row({ id: "y" }), service_date: DAY },
    ])
    expect((await loadBoutiqueSales(admin, DAY)).sales.map((s) => s.id)).toEqual(["y"])
  })

  it("withRemis : joint remis_at ; table absente → ventes quand même, sans Remis", async () => {
    const rows = [{ ...row({ id: "a" }), service_date: DAY }, { ...row({ id: "b" }), service_date: DAY }]
    const ok = await loadBoutiqueSales(adminWith(rows, [{ sale_id: "a", remis_at: "2026-12-14T15:05:00Z" }]), DAY, { withRemis: true })
    expect(ok.sales.map((s) => [s.id, s.remis_at])).toEqual([["a", "2026-12-14T15:05:00Z"], ["b", null]])
    const ko = await loadBoutiqueSales(adminWith(rows, "missing"), DAY, { withRemis: true })
    expect(ko.sales.map((s) => s.id)).toEqual(["a", "b"])
    expect(ko.error).toMatch(/remis/)
  })
})

describe("attachBoutique (PS-34)", () => {
  it("enfant avec précommande → ligne sur sa carte ; sans → carte à son prénom ; passage → carte passage", () => {
    const orders = [order({ id: "o-lea", child_profil_id: "pf-lea" })]
    const sales = [
      sale({ id: "s1", profil_id: "pf-lea", prenom: "Léa" }),
      sale({ id: "s2", profil_id: "pf-tom", prenom: "Tom" }),
      sale({ id: "s3", profil_id: "pf-tom", prenom: "Tom" }),
      sale({ id: "s4", profil_id: null, account_id: null, prenom: null, payment_mode: "especes" }),
    ]
    const { byOrderId, cards } = attachBoutique(orders, sales)
    expect(byOrderId["o-lea"].map((s) => s.id)).toEqual(["s1"])
    expect(cards).toHaveLength(2)
    expect(cards[0]).toMatchObject({ prenom: "Tom", passage: false })
    expect(cards[0].sales.map((s) => s.id)).toEqual(["s2", "s3"])
    expect(cards[1]).toMatchObject({ passage: true })
    expect(cards[1].sales.map((s) => s.id)).toEqual(["s4"])
  })

  it("jamais rattachée à une commande annulée ou de compte test, ni par prénom", () => {
    const orders = [
      order({ id: "o-c", status: "cancelled", child_profil_id: "pf-lea" }),
      order({ id: "o-t", is_test: true, child_profil_id: "pf-lea" }),
      order({ id: "o-homonyme", child_prenom: "Léa", child_profil_id: "pf-autre-lea" }),
    ]
    const { byOrderId, cards } = attachBoutique(orders, [sale({ id: "s1", profil_id: "pf-lea" })])
    expect(Object.keys(byOrderId)).toEqual([])
    expect(cards.map((c) => c.sales[0].id)).toEqual(["s1"])
  })
})

describe("compteurs (PS-34)", () => {
  it("ventes Boutique dans le total du jour (nombre + montant), « À encaisser » inchangé", () => {
    const orders = [
      order({ id: "o1", total_cents: 800 }),
      order({ id: "o2", status: "pending_payment", payment_method: "on_site", paid_at: null, total_cents: 700 }),
    ]
    const before = headerCounts(orders)
    const sales = [
      sale({ id: "s1", total_cents: 250, payment_mode: "especes" }, "2026-12-14T15:00:00Z"),
      sale({ id: "s2", total_cents: 0, payment_mode: "jeton", jeton_qty: 10 }),
      sale({ id: "s3", total_cents: 300, payment_mode: "wallet", profil_id: null }),
    ]
    const after = headerCounts(orders)   // headerCounts ne lit que les commandes
    expect(after.aEncaisser).toBe(before.aEncaisser)
    expect(after.aEncaisser).toBe(1)
    expect(boutiqueCounts(sales)).toEqual({ nb: 3, cents: 550, aRemettre: 2 })
  })

  it("libellés mode + articles", () => {
    expect(["wallet", "especes", "cb_sumup", "jeton"].map(boutiqueModeLabel)).toEqual(["wallet ✅", "espèces 💶", "SumUp 💳", "jeton 🪙"])
    expect(boutiqueItemsText(sale({ id: "a", items: [{ name: "Gaufre", qty: 2 }, { name: "Jus · Goyave", qty: 1 }] }))).toBe("2× Gaufre, Jus · Goyave")
  })
})
