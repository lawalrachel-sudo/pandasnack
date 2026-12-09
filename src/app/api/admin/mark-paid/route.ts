import { NextRequest, NextResponse } from "next/server"
import { createClient } from "@supabase/supabase-js"
import { createServerSupabase } from "@/lib/supabase/server"
import { requireAdmin } from "@/lib/auth/admin"
import { getStripe } from "@/lib/stripe"
import { encaissementVerdict, isModeEncaissement, MODES_ENCAISSEMENT } from "@/lib/service-du-jour"

export const dynamic = "force-dynamic"

// Client service_role (bypass RLS) — l'admin encaisse une commande qui ne lui appartient
// pas, et l'accès admin peut se faire par cookie signé (auth.uid() NULL). Même pattern que
// le webhook Stripe. L'autorisation est portée en amont par requireAdmin.
function getSupabaseAdmin() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key || key === "xxx") return null
  return createClient(url, key)
}

const ORDER_COLS = "id, status, payment_method, paid_at, payment_mode, wallet_transaction_id, stripe_payment_intent_id, stripe_checkout_session_id"

// POST /api/admin/mark-paid — encaissement comptoir d'une commande non réglée.
// Body: { orderId, mode: 'especes' | 'cb_sumup' | 'jeton' }.
//
// PS-33 : accepte TOUTE commande non annulée et non réglée (sur place, brouillon = panier
// validé sans paiement, paiement en ligne non abouti). Effet : payment_method='on_site',
// status='paid', paid_at=now(), payment_mode=mode → la caisse (caisse_z) la compte comme
// les autres encaissements comptoir.
// Garde-fous :
//   • refuse une commande annulée, déjà réglée (wallet / Stripe), ou dont une part a déjà
//     été débitée du Panda Wallet (wallet_card en attente de CB) ;
//   • session Stripe encore ouverte → on l'EXPIRE d'abord (le parent ne peut plus payer
//     en ligne) ; session déjà « complete » → refus (le webhook va marquer la commande payée) ;
//   • UPDATE conditionnel (status pending_payment, paid_at null) : un double clic ne fait
//     qu'une seule mise à jour, le second renvoie { already: true }.
export async function POST(req: NextRequest) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase: any = await createServerSupabase()
  const auth = await requireAdmin(supabase)
  if ("error" in auth) return auth.error

  const { orderId, mode } = await req.json().catch(() => ({})) as { orderId?: string; mode?: string }
  if (!orderId) return NextResponse.json({ error: "orderId requis" }, { status: 400 })
  if (!isModeEncaissement(mode)) {
    return NextResponse.json({ error: `mode invalide (${MODES_ENCAISSEMENT.join(" | ")})` }, { status: 400 })
  }

  const admin = getSupabaseAdmin()
  if (!admin) return NextResponse.json({ error: "Service indisponible" }, { status: 503 })

  const { data: order, error: readErr } = await admin.from("orders").select(ORDER_COLS).eq("id", orderId).maybeSingle()
  if (readErr) {
    console.error("[admin/mark-paid] read", readErr)
    return NextResponse.json({ error: readErr.message }, { status: 500 })
  }
  if (!order) return NextResponse.json({ error: "Commande introuvable" }, { status: 404 })

  const verdict = encaissementVerdict(order)
  if (!verdict.ok) {
    if ("already" in verdict) {
      return NextResponse.json({ success: true, already: true, orderId, status: "paid", payment_mode: order.payment_mode ?? null })
    }
    return NextResponse.json({ error: verdict.message, code: verdict.code }, { status: 409 })
  }

  // Session Stripe ouverte : la fermer avant d'encaisser (évite un 2ᵉ paiement en ligne).
  const sessionId: string | null = order.stripe_checkout_session_id
  if (sessionId && sessionId.startsWith("cs_")) {
    const stripe = getStripe()
    if (!stripe) return NextResponse.json({ error: "Stripe indisponible : impossible de vérifier le paiement en ligne en cours." }, { status: 503 })
    try {
      const session = await stripe.checkout.sessions.retrieve(sessionId)
      if (session.status === "complete" || session.payment_status === "paid") {
        return NextResponse.json({ error: "Le parent vient de payer en ligne : la commande va passer « Payé ». Ne pas encaisser.", code: "STRIPE_PAYE" }, { status: 409 })
      }
      if (session.status === "open") await stripe.checkout.sessions.expire(sessionId)
    } catch (e) {
      console.error("[admin/mark-paid] stripe", e)
      return NextResponse.json({ error: "Paiement en ligne en cours non vérifiable : réessaie dans un instant.", code: "STRIPE_INCONNU" }, { status: 502 })
    }
  }

  const paidAt = new Date().toISOString()
  const { data, error } = await admin
    .from("orders")
    .update({ status: "paid", paid_at: paidAt, payment_method: "on_site", payment_mode: mode })
    .eq("id", orderId)
    .eq("status", "pending_payment")
    .is("paid_at", null)
    .is("wallet_transaction_id", null)
    .select("id, paid_at, status, payment_mode")
  if (error) {
    console.error("[admin/mark-paid]", error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
  if (!data || data.length === 0) {
    // Course (double clic, webhook arrivé entre-temps…) : relire et répondre honnêtement.
    const { data: after } = await admin.from("orders").select(ORDER_COLS).eq("id", orderId).maybeSingle()
    const v2 = after ? encaissementVerdict(after) : null
    if (v2 && !v2.ok && "already" in v2) {
      return NextResponse.json({ success: true, already: true, orderId, status: "paid", payment_mode: after?.payment_mode ?? null })
    }
    return NextResponse.json({ error: v2 && !v2.ok && "message" in v2 ? v2.message : "Commande non encaissable", code: v2 && !v2.ok && "code" in v2 ? v2.code : "CONFLIT" }, { status: 409 })
  }

  return NextResponse.json({ success: true, orderId, paid_at: paidAt, status: "paid", payment_mode: mode })
}
