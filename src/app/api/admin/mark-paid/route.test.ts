import { beforeEach, describe, expect, it, vi } from "vitest"
import { jsonRequest, makeSupabaseStub, queriesOn, type QueryContext, type StubClient } from "@/test/supabase-stub"

// mark-paid construit son client service_role via @supabase/supabase-js.
const mocks = vi.hoisted(() => ({
  user: null as StubClient | null,
  admin: null as StubClient | null,
  stripe: null as null | { checkout: { sessions: { retrieve: ReturnType<typeof vi.fn>; expire: ReturnType<typeof vi.fn> } } },
}))
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: async () => mocks.user }))
vi.mock("@supabase/supabase-js", () => ({ createClient: () => mocks.admin }))
vi.mock("@/lib/auth/admin", () => ({ requireAdmin: async () => ({ user: { id: "admin" } }) }))
vi.mock("@/lib/stripe", () => ({ getStripe: () => mocks.stripe }))
vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co")
vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc")

import { POST } from "./route"

const ORDER = "ord-1"
type Row = Record<string, unknown>

// Base simulée : UNE ligne orders. L'UPDATE n'applique le patch que si TOUS ses filtres
// (.eq / .is) correspondent à l'état courant — comme Postgres. Ça rend le double clic réel.
let row: Row | null
let effectiveUpdates = 0

function matches(ctx: QueryContext, r: Row): boolean {
  return ctx.calls.every((c) => {
    if (c.method === "eq") return r[String(c.args[0])] === c.args[1]
    if (c.method === "is") return (r[String(c.args[0])] ?? null) === c.args[1]
    return true
  })
}

function setup(initial: Row | null) {
  row = initial ? { id: ORDER, paid_at: null, payment_mode: null, wallet_transaction_id: null, stripe_payment_intent_id: null, stripe_checkout_session_id: null, ...initial } : null
  effectiveUpdates = 0
  mocks.user = makeSupabaseStub({ user: { id: "admin" }, resolve: () => ({ data: null }) })
  mocks.admin = makeSupabaseStub({
    user: null,
    resolve: (ctx) => {
      if (ctx.table !== "orders") return { data: null }
      if (ctx.op === "update") {
        if (!row || !matches(ctx, row)) return { data: [] }
        row = { ...row, ...(ctx.payload as Row) }
        effectiveUpdates++
        return { data: [row] }
      }
      return { data: row ? { ...row } : null }
    },
  })
}
const call = async (body: unknown) => {
  const res = await POST(jsonRequest(body) as never)
  return { status: res.status, body: await res.json() }
}

beforeEach(() => { mocks.user = null; mocks.admin = null; mocks.stripe = null })

describe("POST /api/admin/mark-paid (PS-33)", () => {
  it("400 sans orderId, 400 sans mode ou mode invalide", async () => {
    setup({ status: "pending_payment", payment_method: "on_site" })
    expect((await call({})).status).toBe(400)
    expect((await call({ orderId: ORDER })).status).toBe(400)
    const r = await call({ orderId: ORDER, mode: "bitcoin" })
    expect(r.status).toBe(400)
    expect(r.body.error).toMatch(/mode invalide/)
    expect(effectiveUpdates).toBe(0)
  })

  it("commande 'draft' en attente → encaissée en espèces = paid + on_site + especes", async () => {
    setup({ status: "pending_payment", payment_method: "draft" })
    const r = await call({ orderId: ORDER, mode: "especes" })
    expect(r.status).toBe(200)
    expect(row).toMatchObject({ status: "paid", payment_method: "on_site", payment_mode: "especes" })
    expect(row!.paid_at).toBeTruthy()
    const upd = queriesOn(mocks.admin!, "orders").find((q) => q.op === "update")!
    expect(upd.eq.status).toBe("pending_payment")
    expect(upd.calls.some((c) => c.method === "is" && c.args[0] === "paid_at" && c.args[1] === null)).toBe(true)
  })

  it("commande sur place → CB SumUp ; commande CB non aboutie → jeton", async () => {
    setup({ status: "pending_payment", payment_method: "on_site" })
    expect((await call({ orderId: ORDER, mode: "cb_sumup" })).status).toBe(200)
    expect(row).toMatchObject({ status: "paid", payment_mode: "cb_sumup" })
    setup({ status: "pending_payment", payment_method: "card" })
    expect((await call({ orderId: ORDER, mode: "jeton" })).status).toBe(200)
    expect(row).toMatchObject({ status: "paid", payment_method: "on_site", payment_mode: "jeton" })
  })

  it("commande déjà payée par wallet → refus, rien modifié", async () => {
    setup({ status: "paid", payment_method: "wallet", paid_at: "2026-12-05T12:00:00Z" })
    const r = await call({ orderId: ORDER, mode: "especes" })
    expect(r.status).toBe(409)
    expect(r.body.code).toBe("DEJA_PAYEE")
    expect(row).toMatchObject({ payment_method: "wallet", payment_mode: null })
    expect(queriesOn(mocks.admin!, "orders").some((q) => q.op === "update")).toBe(false)
  })

  it("commande annulée → refus", async () => {
    setup({ status: "cancelled", payment_method: "draft" })
    const r = await call({ orderId: ORDER, mode: "especes" })
    expect(r.status).toBe(409)
    expect(r.body.code).toBe("ANNULEE")
    expect(effectiveUpdates).toBe(0)
  })

  it("part wallet déjà débitée (wallet_card en attente) → refus", async () => {
    setup({ status: "pending_payment", payment_method: "wallet_card", wallet_transaction_id: "wt-1" })
    const r = await call({ orderId: ORDER, mode: "especes" })
    expect(r.status).toBe(409)
    expect(r.body.code).toBe("WALLET_PARTIEL")
    expect(effectiveUpdates).toBe(0)
  })

  it("double clic → une seule mise à jour, le 2ᵉ répond already", async () => {
    setup({ status: "pending_payment", payment_method: "draft" })
    const [a, b] = await Promise.all([call({ orderId: ORDER, mode: "especes" }), call({ orderId: ORDER, mode: "especes" })])
    expect([a.status, b.status]).toEqual([200, 200])
    expect(effectiveUpdates).toBe(1)
    expect([a.body.already, b.body.already].filter(Boolean)).toHaveLength(1)
    // 3ᵉ clic plus tard : toujours rien de plus
    const c = await call({ orderId: ORDER, mode: "cb_sumup" })
    expect(c.body.already).toBe(true)
    expect(effectiveUpdates).toBe(1)
    expect(row!.payment_mode).toBe("especes")
  })

  it("404 commande introuvable", async () => {
    setup(null)
    expect((await call({ orderId: ORDER, mode: "especes" })).status).toBe(404)
  })

  describe("session Stripe en cours", () => {
    const sessions = () => mocks.stripe!.checkout.sessions
    const withStripe = (status: string, payment_status = "unpaid") => {
      mocks.stripe = { checkout: { sessions: { retrieve: vi.fn(async () => ({ status, payment_status })), expire: vi.fn(async () => ({})) } } }
    }

    it("session ouverte → expirée AVANT l'encaissement", async () => {
      setup({ status: "pending_payment", payment_method: "card", stripe_checkout_session_id: "cs_live_1" })
      withStripe("open")
      const r = await call({ orderId: ORDER, mode: "especes" })
      expect(r.status).toBe(200)
      expect(sessions().expire).toHaveBeenCalledWith("cs_live_1")
      expect(row).toMatchObject({ status: "paid", payment_method: "on_site" })
    })

    it("session déjà payée → refus (le webhook va marquer la commande payée)", async () => {
      setup({ status: "pending_payment", payment_method: "card", stripe_checkout_session_id: "cs_live_1" })
      withStripe("complete", "paid")
      const r = await call({ orderId: ORDER, mode: "especes" })
      expect(r.status).toBe(409)
      expect(r.body.code).toBe("STRIPE_PAYE")
      expect(effectiveUpdates).toBe(0)
      expect(sessions().expire).not.toHaveBeenCalled()
    })

    it("Stripe injoignable → refus prudent, rien modifié", async () => {
      setup({ status: "pending_payment", payment_method: "card", stripe_checkout_session_id: "cs_live_1" })
      mocks.stripe = { checkout: { sessions: { retrieve: vi.fn(async () => { throw new Error("down") }), expire: vi.fn() } } }
      const r = await call({ orderId: ORDER, mode: "especes" })
      expect(r.status).toBe(502)
      expect(effectiveUpdates).toBe(0)
    })

    it("session déjà expirée → encaissement sans appel à expire", async () => {
      setup({ status: "pending_payment", payment_method: "on_site", stripe_checkout_session_id: "cs_live_1" })
      withStripe("expired")
      expect((await call({ orderId: ORDER, mode: "cb_sumup" })).status).toBe(200)
      expect(sessions().expire).not.toHaveBeenCalled()
    })
  })
})
