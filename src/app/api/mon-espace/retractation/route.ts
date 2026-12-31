import { NextRequest, NextResponse } from "next/server"
import { createServerSupabase } from "@/lib/supabase/server"
import { getSupabaseAdmin } from "@/lib/supabase/admin"
import { getStripe } from "@/lib/stripe"
import { NOTIFY_FROM, NOTIFY_TO_DEFAULT } from "@/lib/notify"
import { dateMartinique, ERREURS_RETRACTATION, euros, finRetractation, retractationOuverte } from "@/lib/retractation"

// PS-37 — Rétractation d'une recharge en ligne (CGV art. 7).
// GET  : recharges encore dans le délai. POST { txId, confirmer, nom, email } :
//   confirmer=false → aperçu du montant ; true → débit du wallet + accusé de réception par e-mail.
// Aucun remboursement automatique : Rachel rembourse la carte dans Stripe, prévenue par e-mail.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function compte(): Promise<{ id: string; email: string } | null> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const supabase: any = await createServerSupabase()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase.from("accounts").select("id").eq("auth_user_id", user.id).maybeSingle()
  return data ? { id: data.id, email: user.email || "" } : null
}

async function recharges(accountId: string) {
  const db = getSupabaseAdmin()
  if (!db) return []
  const { data: w } = await db.from("wallets").select("id").eq("account_id", accountId).maybeSingle()
  if (!w) return []
  const { data: tx } = await db.from("wallet_transactions")
    .select("id, created_at, description, stripe_payment_intent_id")
    .eq("wallet_id", w.id).eq("type", "credit_purchase").order("created_at", { ascending: false }).limit(20)
  const { data: deja } = await db.from("wallet_retractations").select("recharge_tx_id").eq("account_id", accountId)
  const faites = new Set((deja || []).map((d) => d.recharge_tx_id))
  return (tx || []).filter((t) => t.stripe_payment_intent_id && !faites.has(t.id) && retractationOuverte(t.created_at))
}

async function envoyer(to: string, subject: string, text: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY
  if (!key || !to) return false
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: NOTIFY_FROM, to: [to], subject, text }),
    })
    if (!res.ok) console.error("[retractation] Resend", res.status)
    return res.ok
  } catch (e) {
    console.error("[retractation] mail:", e)
    return false
  }
}

export async function GET() {
  const c = await compte()
  if (!c) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
  const liste = await recharges(c.id)
  return NextResponse.json({
    email: c.email,
    recharges: liste.map((t) => ({ id: t.id, date: t.created_at, libelle: t.description, fin: finRetractation(t.created_at).toISOString() })),
  })
}

export async function POST(req: NextRequest) {
  try {
    const c = await compte()
    if (!c) return NextResponse.json({ error: "Non authentifié" }, { status: 401 })
    const body = (await req.json().catch(() => ({}))) as { txId?: string; confirmer?: boolean; nom?: string; email?: string }
    const nom = String(body.nom || "").trim().slice(0, 120)
    const email = String(body.email || c.email).trim().slice(0, 200)
    const confirmer = body.confirmer === true
    if (confirmer && (!nom || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))) {
      return NextResponse.json({ error: "Indiquez votre nom et une adresse e-mail valide." }, { status: 400 })
    }

    const tx = (await recharges(c.id)).find((t) => t.id === body.txId)
    if (!tx) return NextResponse.json({ error: "Cette recharge ne peut plus être annulée en ligne. Écrivez à team@pandasnack.online." }, { status: 404 })

    const db = getSupabaseAdmin()
    const stripe = getStripe()
    if (!db || !stripe) return NextResponse.json({ error: "Service indisponible. Écrivez à team@pandasnack.online." }, { status: 503 })

    // Montant réellement payé par carte (hors bonus) = Stripe, jamais le navigateur ni un libellé.
    const pi = await stripe.paymentIntents.retrieve(tx.stripe_payment_intent_id as string)
    const { data, error } = await db.rpc("wallet_retracter", {
      p_account_id: c.id, p_tx_id: tx.id, p_paye_cents: pi.amount_received, p_nom: nom, p_email: email, p_confirmer: confirmer,
    })
    if (error) {
      const code = Object.keys(ERREURS_RETRACTATION).find((k) => error.message.includes(k))
      if (!code) console.error("[retractation] rpc:", error)
      return NextResponse.json({ error: code ? ERREURS_RETRACTATION[code] : "La demande n'a pas abouti. Réessayez." }, { status: code ? 400 : 500 })
    }
    const r = data as { id: string | null; rembourse_cents: number; bonus_annule_cents: number; solde_cents: number }
    if (!confirmer) return NextResponse.json({ apercu: r })

    const quand = dateMartinique(new Date())
    const declaration =
      `Je vous notifie ma rétractation du contrat portant sur la recharge de mon Panda Wallet du ${dateMartinique(new Date(tx.created_at))}.\n`
      + `Nom : ${nom}\nE-mail : ${email}\nDemande reçue le ${quand} (heure de Martinique)\nRéférence : ${r.id}`
    const accuse = await envoyer(email, "Panda Snack — accusé de réception de votre rétractation",
      `Bonjour,\n\nNous avons bien reçu votre demande :\n\n${declaration}\n\n`
      + `Montant remboursé : ${euros(r.rembourse_cents)}, sur la carte utilisée, sous 14 jours.\n`
      + (r.bonus_annule_cents > 0 ? `Bonus annulé : ${euros(r.bonus_annule_cents)}.\n` : "")
      + `Nouveau solde du Panda Wallet : ${euros(r.solde_cents)}.\n\nPanda Snack — La Tribe Corp SARL\nteam@pandasnack.online`)
    if (accuse) await db.from("wallet_retractations").update({ accuse_envoye_at: new Date().toISOString() }).eq("id", r.id)

    const alerte = await envoyer(process.env.NOTIFY_EMAIL || NOTIFY_TO_DEFAULT, `💶 À rembourser sous 14 jours : ${euros(r.rembourse_cents)} — ${nom}`,
      `${declaration}\n\nÀ faire : rembourser ${euros(r.rembourse_cents)} dans Stripe (remboursement partiel si besoin) :\n`
      + `https://dashboard.stripe.com/payments/${tx.stripe_payment_intent_id}\n\nLe Panda Wallet est déjà débité.`
      + (accuse ? "" : "\n\nATTENTION : l'accusé de réception n'est pas parti au parent, à lui envoyer."))
    if (!alerte) console.error("[retractation] ALERTE NON ENVOYÉE, à rembourser :", r.id)

    return NextResponse.json({ ok: true, reference: r.id, declaration, accuse, ...r })
  } catch (e) {
    console.error("[retractation]", e)
    return NextResponse.json({ error: "Erreur serveur. Écrivez à team@pandasnack.online." }, { status: 500 })
  }
}
