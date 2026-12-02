import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { jsonRequest, makeSupabaseStub, type QueryContext, type StubClient } from "@/test/supabase-stub"

// PS-31 — POST /api/order-item : clôture 10 h le jour J (lue sur orders_cutoff_at) + goûters.
const mocks = vi.hoisted(() => ({ user: null as StubClient | null }))
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: async () => mocks.user }))
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: () => null }))

import { POST } from "./route"

// Créneau du samedi 05/12/2026 : clôture 10 h Martinique = 14:00 UTC.
const CUTOFF = "2026-12-05T14:00:00.000Z"
const SAND = { id: "sand", sku: "SAND-NOEL", name: "Sandwich Jambon de Noël", price_alone_cents: 550, sellable_alone: true, sellable_in_menu: true, sellable_comptoir: false, active: true, coming_soon: false, parent_id: null, stock_qty: null, sort_order: 0 }
const GOUT = { sellable_alone: false, sellable_in_menu: false, sellable_comptoir: true, active: true, coming_soon: false, stock_qty: null, sort_order: 0 }
const PACK = { ...GOUT, id: "pack", sku: "GOUT-PANDA-GOUTER-CLASSIQUE", name: "PANDA GOÛTER Classique", price_alone_cents: 300, parent_id: null, stock_qty: 1 }
const GAUFRE = { ...GOUT, id: "gauf", sku: "GOUT-GAUFRES", name: "Gaufres (pré-emballées)", price_alone_cents: 50, parent_id: null }
const CHOCO = { ...GOUT, id: "choco", sku: "GOUT-GAUFRES-CHOCO", name: "Chocolat", price_alone_cents: 1, parent_id: "gauf" }
const CATALOG: Record<string, Record<string, unknown>> = { sand: SAND, pack: PACK, gauf: GAUFRE, choco: CHOCO }

interface S { dayType?: string; already?: number; existingOrder?: boolean }
let inserted: Record<string, unknown> | null = null

function setup(s: S = {}) {
  inserted = null
  mocks.user = makeSupabaseStub({
    user: { id: "u1" },
    resolve: (ctx: QueryContext) => {
      if (ctx.table === "accounts") return { data: { id: "acc" } }
      if (ctx.table === "catalog_items") {
        if (ctx.eq.parent_id) return { data: ctx.eq.parent_id === "gauf" ? [CHOCO] : [] }
        return { data: CATALOG[String(ctx.eq.id)] ?? null }
      }
      if (ctx.table === "service_slots") return { data: { day_type: s.dayType ?? "samedi", orders_cutoff_at: CUTOFF } }
      if (ctx.table === "orders") {
        if (ctx.op === "insert") return { data: { id: "ord", account_id: "acc", status: "pending_payment", vat_rate: 0, service_slot_id: "slot" } }
        if (ctx.op === "update") return { data: null }
        return { data: s.existingOrder ? { id: "ord", account_id: "acc", status: "pending_payment", vat_rate: 0, service_slot_id: "slot" } : null }
      }
      if (ctx.table === "order_items") {
        if (ctx.op === "insert") { inserted = ctx.payload as Record<string, unknown>; return { data: null } }
        if (ctx.eq.catalog_item_id) return { data: Array.from({ length: s.already ?? 0 }, () => ({ quantity: 1 })) }
        return { data: [{ line_total_cents: 300 }] }
      }
      return { data: null }
    },
  })
}

const add = async (catalogItemId: string) => {
  const res = await POST(jsonRequest({ slotId: "slot", catalogItemId, notes: "libellé client", profilId: null }) as never)
  return { status: res.status, body: await res.json() }
}

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

describe("PS-31 — clôture 10 h le jour J (serveur)", () => {
  it("commande acceptée à 9 h 59 le jour J", async () => {
    vi.setSystemTime(new Date("2026-12-05T09:59:00-04:00"))
    setup()
    const r = await add("sand")
    expect(r.status).toBe(200)
    expect(r.body.success).toBe(true)
  })
  it("commande refusée à 10 h 01 le jour J", async () => {
    vi.setSystemTime(new Date("2026-12-05T10:01:00-04:00"))
    setup()
    const r = await add("sand")
    expect(r.status).toBe(400)
    expect(r.body.error).toMatch(/heure limite/i)
    expect(inserted).toBeNull()
  })
})

describe("PS-31 — goûter précommandé (serveur)", () => {
  beforeEach(() => { vi.setSystemTime(new Date("2026-12-05T08:00:00-04:00")) })

  it("variante : prix du parent (jamais celui envoyé ou recopié), libellé « Parent · Variante »", async () => {
    setup()
    const r = await add("choco")
    expect(r.status).toBe(200)
    expect(inserted?.unit_price_cents).toBe(50)
    expect(inserted?.notes).toBe("Gaufres (pré-emballées) · Chocolat")
  })
  it("parent à variantes refusé (variante obligatoire)", async () => {
    setup()
    const r = await add("gauf")
    expect(r.status).toBe(400)
    expect(r.body.code).toBe("VARIANTE_REQUISE")
  })
  it("limite de stock : stock 1 déjà pris dans la commande → refus", async () => {
    setup({ existingOrder: true, already: 1 })
    const r = await add("pack")
    expect(r.status).toBe(400)
    expect(r.body.code).toBe("STOCK")
  })
  it("stock 1, rien dans la commande → accepté", async () => {
    setup({ existingOrder: true, already: 0 })
    expect((await add("pack")).status).toBe(200)
  })
  it("refusé sur un créneau Devoirs ou stage", async () => {
    setup({ dayType: "stage" })
    const r = await add("pack")
    expect(r.status).toBe(400)
    expect(r.body.code).toBe("CRENEAU")
  })
})
