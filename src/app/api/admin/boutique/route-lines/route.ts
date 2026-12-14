import { NextRequest, NextResponse } from "next/server"
import { createServerSupabase } from "@/lib/supabase/server"
import { requireAdmin } from "@/lib/auth/admin"
import { getSupabaseAdmin } from "@/lib/supabase/admin"
import { loadBoutiqueSales } from "@/lib/service-boutique"

export const dynamic = "force-dynamic"

// GET /api/admin/boutique/route-lines?date=YYYY-MM-DD — PS-08a-e.
// Lignes comptoir d'un jour de SERVICE (consommation) pour la Feuille de route :
// ventes non contre-passées, is_test exclu. + totaux par article/variante.
// PS-34 : la lecture/le filtrage vivent dans src/lib/service-boutique (partagé avec
// le Service du jour).
export async function GET(req: NextRequest) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase: any = await createServerSupabase()
  const auth = await requireAdmin(supabase)
  if ("error" in auth) return auth.error

  const date = req.nextUrl.searchParams.get("date") || ""
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "date invalide" }, { status: 400 })

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const admin: any = getSupabaseAdmin()
  if (!admin) return NextResponse.json({ error: "Service indisponible" }, { status: 503 })

  const { sales, error } = await loadBoutiqueSales(admin, date)
  if (error) return NextResponse.json({ error }, { status: 500 })

  const lines = sales.map((s) => ({
    id: s.id,
    prenom: s.prenom,
    profil_id: s.profil_id,
    payment_mode: s.payment_mode,
    jeton_qty: s.jeton_qty,
    items: s.items,
  }))

  // Totaux par article/variante (nom = « Parent · Variante »).
  const totalsMap = new Map<string, number>()
  for (const l of lines) for (const it of l.items) totalsMap.set(it.name, (totalsMap.get(it.name) || 0) + it.qty)
  const totals = [...totalsMap.entries()].map(([name, qty]) => ({ name, qty })).sort((a, b) => b.qty - a.qty)

  return NextResponse.json({ date, lines, totals })
}
