import { NextRequest, NextResponse } from "next/server"
import { createServerSupabase } from "@/lib/supabase/server"
import { requireAdmin } from "@/lib/auth/admin"
import { getSupabaseAdmin } from "@/lib/supabase/admin"

export const dynamic = "force-dynamic"

// POST /api/admin/boutique/remis — PS-34 : case « Remis » d'une vente Boutique au Service du jour.
// Body: { saleId, remis: boolean }.
// - remis=true  → upsert comptoir_remises (sale_id PK, ignoreDuplicates) : idempotent, un
//   double clic ne crée qu'une ligne et garde la 1ʳᵉ heure de remise.
// - remis=false → supprime la ligne (idempotent aussi).
// comptoir_sales n'est JAMAIS modifiée (journal en ajout seul). Refus : vente introuvable,
// ligne de contre-écriture, ou vente annulée.
export async function POST(req: NextRequest) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase: any = await createServerSupabase()
  const auth = await requireAdmin(supabase)
  if ("error" in auth) return auth.error

  const { saleId, remis } = (await req.json().catch(() => ({}))) as { saleId?: string; remis?: boolean }
  if (!saleId || typeof saleId !== "string" || typeof remis !== "boolean") {
    return NextResponse.json({ error: "saleId et remis (boolean) requis" }, { status: 400 })
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin: any = getSupabaseAdmin()
  if (!admin) return NextResponse.json({ error: "Service indisponible" }, { status: 503 })

  if (!remis) {
    const { error } = await admin.from("comptoir_remises").delete().eq("sale_id", saleId)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ success: true, saleId, remis_at: null })
  }

  const { data: sale, error: sErr } = await admin
    .from("comptoir_sales").select("id, reverses_sale_id").eq("id", saleId).maybeSingle()
  if (sErr) return NextResponse.json({ error: sErr.message }, { status: 500 })
  if (!sale || sale.reverses_sale_id) return NextResponse.json({ error: "Vente introuvable" }, { status: 404 })
  const { data: rev, error: rErr } = await admin
    .from("comptoir_sales").select("id").eq("reverses_sale_id", saleId).limit(1)
  if (rErr) return NextResponse.json({ error: rErr.message }, { status: 500 })
  if (rev && rev.length > 0) return NextResponse.json({ error: "Vente annulée : rien à remettre" }, { status: 409 })

  const { error: upErr } = await admin
    .from("comptoir_remises")
    .upsert({ sale_id: saleId, remis_at: new Date().toISOString() }, { onConflict: "sale_id", ignoreDuplicates: true })
  if (upErr) {
    console.error("[admin/boutique/remis]", upErr)
    return NextResponse.json({ error: upErr.message }, { status: 500 })
  }
  const { data: row } = await admin.from("comptoir_remises").select("sale_id, remis_at").eq("sale_id", saleId).maybeSingle()
  return NextResponse.json({ success: true, saleId, remis_at: row?.remis_at ?? null })
}
