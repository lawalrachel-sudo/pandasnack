import { beforeEach, describe, expect, it, vi } from "vitest"
import { makeSupabaseStub, queriesOn, type StubClient } from "@/test/supabase-stub"

// PS-33 — webhook Stripe qui arrive APRÈS un encaissement comptoir : il ne doit ni re-payer,
// ni recréditer quoi que ce soit (et il signale le double paiement dans les logs).
const mocks = vi.hoisted(() => ({ admin: null as StubClient | null, event: null as unknown, notify: vi.fn() }))
vi.mock("@supabase/supabase-js", () => ({ createClient: () => mocks.admin }))
vi.mock("@/lib/notify", () => ({ notifyNewOrder: mocks.notify }))
vi.mock("@/lib/stripe", () => ({ getStripe: () => ({ webhooks: { constructEvent: () => mocks.event } }) }))
vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co")
vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "svc")

import { POST } from "./route"

const COUNTER_PAID = { id: "o1", status: "paid", payment_method: "on_site" }

function setup(orderRow: Record<string, unknown>) {
  mocks.notify.mockReset()
  mocks.admin = makeSupabaseStub({
    user: null,
    resolve: (ctx) => {
      if (ctx.table === "stripe_webhook_events") return { data: null }
      if (ctx.table === "orders") return ctx.op === "update" ? { data: [] } : { data: orderRow }
      return { data: null }
    },
  })
}
const send = () => POST(new Request("http://x/api/stripe/webhook", { method: "POST", headers: { "stripe-signature": "sig" }, body: "{}" }))

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); vi.spyOn(console, "log").mockImplementation(() => {}) })

describe("Stripe webhook après encaissement comptoir (PS-33)", () => {
  it("order_payment : commande déjà encaissée → aucune écriture, aucun wallet, alerte double paiement", async () => {
    setup(COUNTER_PAID)
    mocks.event = { id: "evt1", type: "checkout.session.completed", data: { object: { id: "cs_1", payment_intent: "pi_1", metadata: { product_line: "panda_snack", type: "order_payment", order_id: "o1" } } } }
    const res = await send()
    expect((await res.json()).duplicate).toBe(true)
    expect(queriesOn(mocks.admin!, "orders").some((q) => q.op === "update")).toBe(false)
    expect(queriesOn(mocks.admin!, "wallets")).toHaveLength(0)
    expect(queriesOn(mocks.admin!, "wallet_transactions")).toHaveLength(0)
    expect(mocks.notify).not.toHaveBeenCalled()
    expect(vi.mocked(console.error).mock.calls.some((c) => /DOUBLE PAIEMENT/.test(String(c[0])))).toBe(true)
  })

  it("multi_order_payment : commande déjà encaissée → skip, aucune écriture", async () => {
    setup(COUNTER_PAID)
    mocks.event = { id: "evt2", type: "checkout.session.completed", data: { object: { id: "cs_2", payment_intent: "pi_2", metadata: { product_line: "panda_snack", type: "multi_order_payment", order_ids: "o1" } } } }
    await send()
    expect(queriesOn(mocks.admin!, "orders").some((q) => q.op === "update")).toBe(false)
    expect(queriesOn(mocks.admin!, "wallets")).toHaveLength(0)
    expect(mocks.notify).not.toHaveBeenCalled()
    expect(vi.mocked(console.error).mock.calls.some((c) => /DOUBLE PAIEMENT/.test(String(c[0])))).toBe(true)
  })
})
