import { describe, expect, it, vi } from "vitest"

// PS-31 — SA KI NI désactivé côté public : la route refuse proprement (410), sans jamais appeler la RPC.
const mocks = vi.hoisted(() => ({ rpcCalled: false }))
vi.mock("@/lib/supabase/server", () => ({
  createServerSupabase: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    rpc: async () => { mocks.rpcCalled = true; return { data: null, error: null } },
  }),
}))
vi.mock("@/lib/notify", () => ({ notifyNewOrder: async () => ({ sent: false }) }))

import { POST } from "./route"
import { SA_KI_NI_PUBLIC_ACTIF } from "@/lib/sa-ki-ni"
import { getSaKiNiHero } from "@/lib/sa-ki-ni-server"

describe("PS-31 — SA KI NI public désactivé", () => {
  it("le drapeau est coupé", () => {
    expect(SA_KI_NI_PUBLIC_ACTIF).toBe(false)
  })
  it("POST /api/sa-ki-ni/commander → 410 SKN_DESACTIVE, aucune RPC", async () => {
    const res = await POST(new Request("http://x/api/sa-ki-ni/commander", {
      method: "POST", body: JSON.stringify({ slotId: "s1", items: [{ catalog_item_id: "c", profil_id: "p" }] }),
      headers: { "Content-Type": "application/json" },
    }) as never)
    expect(res.status).toBe(410)
    expect((await res.json()).code).toBe("SKN_DESACTIVE")
    expect(mocks.rpcCalled).toBe(false)
  })
  it("aucun hero SA KI NI côté parents", async () => {
    const boom = { auth: { getUser: async () => { throw new Error("ne doit pas être appelé") } } }
    expect(await getSaKiNiHero(boom, boom)).toBeNull()
  })
})
