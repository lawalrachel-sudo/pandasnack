import { beforeEach, describe, expect, it, vi } from "vitest"
import { jsonRequest, makeSupabaseStub, type QueryContext } from "@/test/supabase-stub"

const m = vi.hoisted(() => ({ user: null as unknown, admin: null as unknown, rpc: vi.fn(), fetch: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: async () => m.user }))
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: () => m.admin }))
vi.mock("@/lib/stripe", () => ({ getStripe: () => ({ paymentIntents: { retrieve: async () => ({ amount_received: 5000 }) } }) }))

import { POST } from "./route"

const TX = { id: "tx-1", created_at: new Date().toISOString(), description: "Recharge", stripe_payment_intent_id: "pi_1" }
function setup(connecte = true, deja = false, tx = TX) {
  m.user = makeSupabaseStub({ user: connecte ? { id: "u1", email: "p@x.fr" } : null, resolve: () => ({ data: { id: "acc-1" } }) })
  m.admin = Object.assign(makeSupabaseStub({
    resolve: (c: QueryContext) => c.table === "wallets" ? { data: { id: "w1" } }
      : c.table === "wallet_transactions" ? { data: [tx] }
      : c.table === "wallet_retractations" && c.op === "select" ? { data: deja ? [{ recharge_tx_id: "tx-1" }] : [] } : { data: null },
  }), { rpc: m.rpc })
}
const call = async (b: object) => { const r = await POST(jsonRequest(b) as never); return { status: r.status, body: await r.json() } }

beforeEach(() => {
  m.rpc.mockReset().mockResolvedValue({ data: { id: "r1", rembourse_cents: 5000, bonus_annule_cents: 500, solde_cents: 0 }, error: null })
  m.fetch.mockReset().mockResolvedValue({ ok: true })
  vi.stubGlobal("fetch", m.fetch); vi.stubEnv("RESEND_API_KEY", "k")
})

describe("POST /api/mon-espace/retractation (PS-37)", () => {
  it("401 sans connexion", async () => { setup(false); expect((await call({ txId: "tx-1" })).status).toBe(401) })
  it("aperçu : aucun e-mail, montant payé lu chez Stripe", async () => {
    setup()
    const r = await call({ txId: "tx-1", confirmer: false, p_paye_cents: 999999 })
    expect(r.body.apercu.rembourse_cents).toBe(5000)
    expect(m.rpc.mock.calls[0][1]).toMatchObject({ p_account_id: "acc-1", p_paye_cents: 5000, p_confirmer: false })
    expect(m.fetch).not.toHaveBeenCalled()
  })
  it("confirmation : accusé au parent + alerte à l'équipe", async () => {
    setup()
    const r = await call({ txId: "tx-1", confirmer: true, nom: "Test", email: "p@x.fr" })
    expect(r.body).toMatchObject({ ok: true, accuse: true })
    expect(m.fetch).toHaveBeenCalledTimes(2)
  })
  it("refuse hors délai, déjà faite, ou recharge d'un autre compte", async () => {
    setup(true, false, { ...TX, created_at: "2026-01-01T00:00:00Z" }); expect((await call({ txId: "tx-1" })).status).toBe(404)
    setup(true, true); expect((await call({ txId: "tx-1" })).status).toBe(404)
    setup(); expect((await call({ txId: "autre" })).status).toBe(404)
    expect(m.rpc).not.toHaveBeenCalled()
  })
})
