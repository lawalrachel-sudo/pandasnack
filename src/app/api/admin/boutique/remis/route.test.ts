import { beforeEach, describe, expect, it, vi } from "vitest"
import { jsonRequest, makeSupabaseStub, queriesOn, type StubClient } from "@/test/supabase-stub"

const mocks = vi.hoisted(() => ({ user: null as StubClient | null, admin: null as StubClient | null }))
vi.mock("@/lib/supabase/server", () => ({ createServerSupabase: async () => mocks.user }))
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: () => mocks.admin }))
vi.mock("@/lib/auth/admin", () => ({ requireAdmin: async () => ({ user: { id: "admin" } }) }))

import { POST } from "./route"

type Sale = { id: string; reverses_sale_id: string | null }
// Base simulée : comptoir_remises a sale_id en CLÉ PRIMAIRE → upsert ignoreDuplicates
// n'ajoute jamais de 2ᵉ ligne. comptoir_sales : lecture seule (toute écriture = échec du test).
let sales: Sale[]
let remises: Array<{ sale_id: string; remis_at: string }>

function setup(initial: Sale[]) {
  sales = initial
  remises = []
  mocks.user = makeSupabaseStub({ user: { id: "admin" }, resolve: () => ({ data: null }) })
  mocks.admin = makeSupabaseStub({
    user: null,
    resolve: (ctx) => {
      if (ctx.table === "comptoir_sales") {
        if (ctx.op !== "select") throw new Error("comptoir_sales est en ajout seul")
        if (ctx.eq.id) return { data: sales.find((s) => s.id === ctx.eq.id) ?? null }
        if (ctx.eq.reverses_sale_id) return { data: sales.filter((s) => s.reverses_sale_id === ctx.eq.reverses_sale_id) }
        return { data: [] }
      }
      if (ctx.table === "comptoir_remises") {
        if (ctx.op === "upsert") {
          const p = ctx.payload as { sale_id: string; remis_at: string }
          if (!remises.some((r) => r.sale_id === p.sale_id)) remises.push(p)
          return { data: null }
        }
        if (ctx.op === "delete") { remises = remises.filter((r) => r.sale_id !== ctx.eq.sale_id); return { data: null } }
        return { data: remises.find((r) => r.sale_id === ctx.eq.sale_id) ?? null }
      }
      return { data: null }
    },
  })
}
const call = async (body: unknown) => {
  const res = await POST(jsonRequest(body) as never)
  return { status: res.status, body: await res.json() }
}

beforeEach(() => { mocks.user = null; mocks.admin = null })

describe("POST /api/admin/boutique/remis (PS-34)", () => {
  it("400 sans saleId ou sans remis booléen", async () => {
    setup([{ id: "s1", reverses_sale_id: null }])
    expect((await call({})).status).toBe(400)
    expect((await call({ saleId: "s1" })).status).toBe(400)
    expect((await call({ saleId: "s1", remis: "oui" })).status).toBe(400)
  })

  it("« Remis » idempotent : double clic = 1 seule ligne, 1ʳᵉ heure conservée", async () => {
    setup([{ id: "s1", reverses_sale_id: null }])
    const [a, b] = await Promise.all([call({ saleId: "s1", remis: true }), call({ saleId: "s1", remis: true })])
    expect([a.status, b.status]).toEqual([200, 200])
    const first = remises[0].remis_at
    await call({ saleId: "s1", remis: true })
    expect(remises).toHaveLength(1)
    expect(remises[0].remis_at).toBe(first)
    const up = queriesOn(mocks.admin!, "comptoir_remises").find((q) => q.op === "upsert")!
    expect(up.calls.find((c) => c.method === "upsert")!.args[1]).toEqual({ onConflict: "sale_id", ignoreDuplicates: true })
    // comptoir_sales jamais écrite
    expect(queriesOn(mocks.admin!, "comptoir_sales").every((q) => q.op === "select")).toBe(true)
  })

  it("décocher supprime la ligne (idempotent aussi)", async () => {
    setup([{ id: "s1", reverses_sale_id: null }])
    await call({ saleId: "s1", remis: true })
    expect((await call({ saleId: "s1", remis: false })).status).toBe(200)
    expect((await call({ saleId: "s1", remis: false })).status).toBe(200)
    expect(remises).toHaveLength(0)
  })

  it("vente annulée → 409 ; contre-écriture ou introuvable → 404 ; rien écrit", async () => {
    setup([{ id: "s1", reverses_sale_id: null }, { id: "rev-s1", reverses_sale_id: "s1" }])
    expect((await call({ saleId: "s1", remis: true })).status).toBe(409)
    expect((await call({ saleId: "rev-s1", remis: true })).status).toBe(404)
    expect((await call({ saleId: "nope", remis: true })).status).toBe(404)
    expect(remises).toHaveLength(0)
  })
})
