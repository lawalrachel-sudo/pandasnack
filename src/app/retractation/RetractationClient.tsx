"use client"

import { useEffect, useState } from "react"
import Link from "next/link"
import { dateMartinique, euros } from "@/lib/retractation"

interface Recharge { id: string; date: string; libelle: string | null; fin: string }
interface Montants { rembourse_cents: number; bonus_annule_cents: number; solde_cents: number }

const URL_API = "/api/mon-espace/retractation"
const champ = "focus-ring w-full min-h-11 rounded-lg border px-3 text-base mb-3"
const bouton = "focus-ring w-full min-h-11 h-12 rounded-xl font-semibold text-white disabled:opacity-40"

export function RetractationClient() {
  const [etat, setEtat] = useState<"charge" | "anonyme" | "pret" | "erreur">("charge")
  const [recharges, setRecharges] = useState<Recharge[]>([])
  const [choix, setChoix] = useState<Recharge | null>(null)
  const [apercu, setApercu] = useState<Montants | null>(null)
  const [nom, setNom] = useState("")
  const [email, setEmail] = useState("")
  const [envoi, setEnvoi] = useState(false)
  const [erreur, setErreur] = useState<string | null>(null)
  const [recu, setRecu] = useState<{ declaration: string; accuse: boolean } & Montants | null>(null)

  useEffect(() => {
    fetch(URL_API, { redirect: "manual" }).then(async (r) => {
      // Sans session, le middleware redirige vers /auth (réponse opaque) ou l'API répond 401.
      if (r.type === "opaqueredirect" || r.status === 401) return setEtat("anonyme")
      if (!r.ok) return setEtat("erreur")
      const d = await r.json()
      setRecharges(d.recharges); setEmail(d.email); setEtat("pret")
    }).catch(() => setEtat("erreur"))
  }, [])

  async function appeler(tx: Recharge, confirmer: boolean) {
    setEnvoi(true); setErreur(null)
    try {
      const r = await fetch(URL_API, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txId: tx.id, confirmer, nom, email }),
      })
      const d = await r.json()
      if (!r.ok) return setErreur(d.error)
      if (confirmer) setRecu(d)
      else { setChoix(tx); setApercu(d.apercu) }
    } catch {
      setErreur("La demande n'a pas abouti. Réessayez.")
    } finally {
      setEnvoi(false)
    }
  }

  if (etat === "charge") return <p className="text-sm">Chargement…</p>
  if (etat === "erreur") return <p role="alert" className="text-sm">La page n&apos;a pas pu charger vos recharges. Écrivez à team@pandasnack.online.</p>
  if (etat === "anonyme") return (
    <p className="text-sm">
      <Link href="/auth" className="focus-ring underline font-semibold" style={{ color: "var(--accent)" }}>Connectez-vous</Link>
      {" "}pour choisir la recharge concernée, ou écrivez à team@pandasnack.online.
    </p>
  )

  if (recu) return (
    <div role="status" className="rounded-xl p-4 text-sm" style={{ background: "var(--bg-alt)" }}>
      <p className="font-bold mb-2">Votre rétractation est enregistrée.</p>
      <p className="mb-2">{euros(recu.rembourse_cents)} seront remboursés sur votre carte sous 14 jours.</p>
      <p className="whitespace-pre-line mb-2">{recu.declaration}</p>
      <p>{recu.accuse ? "Un accusé de réception vous a été envoyé par e-mail." : "L'e-mail n'est pas parti : gardez une copie de cette page, nous vous l'enverrons."}</p>
    </div>
  )

  return (
    <div>
      {erreur && <p role="alert" className="text-sm mb-3 font-semibold" style={{ color: "var(--status-cancelled, #DC2626)" }}>{erreur}</p>}
      {!choix && (recharges.length === 0
        ? <p className="text-sm rounded-xl p-4" style={{ background: "var(--bg-alt)" }}>Aucune recharge en ligne de moins de 14 jours sur votre compte.</p>
        : recharges.map((t) => (
          <div key={t.id} className="rounded-xl p-4 mb-3" style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
            <p className="text-sm font-semibold">{t.libelle || "Recharge"}</p>
            <p className="text-sm mb-3" style={{ color: "var(--ink-soft)" }}>
              Le {dateMartinique(new Date(t.date))} · possible jusqu&apos;au {dateMartinique(new Date(new Date(t.fin).getTime() - 60_000))}
            </p>
            <button type="button" disabled={envoi} onClick={() => appeler(t, false)} className={bouton} style={{ background: "var(--accent)" }}>Renoncer au contrat ici</button>
          </div>
        )))}
      {choix && apercu && (
        <form onSubmit={(e) => { e.preventDefault(); appeler(choix, true) }} className="rounded-xl p-4" style={{ background: "var(--card)", border: "1px solid var(--border)" }}>
          <p className="text-sm font-semibold mb-1">{choix.libelle || "Recharge"}, le {dateMartinique(new Date(choix.date))}</p>
          <ul className="text-sm mb-4 space-y-1">
            <li>Remboursé sur votre carte : <strong>{euros(apercu.rembourse_cents)}</strong></li>
            {apercu.bonus_annule_cents > 0 && <li>Bonus annulé : {euros(apercu.bonus_annule_cents)}</li>}
            <li>Solde restant du Panda Wallet : {euros(apercu.solde_cents)}</li>
          </ul>
          <label className="text-sm font-semibold" htmlFor="r-nom">Votre nom</label>
          <input id="r-nom" required autoComplete="name" value={nom} onChange={(e) => setNom(e.target.value)} className={champ} style={{ borderColor: "var(--border)" }} />
          <label className="text-sm font-semibold" htmlFor="r-mail">E-mail pour l&apos;accusé de réception</label>
          <input id="r-mail" type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={champ} style={{ borderColor: "var(--border)" }} />
          <button type="submit" disabled={envoi || !nom || !email} className={bouton} style={{ background: "var(--accent)" }}>{envoi ? "Envoi…" : "Confirmer la rétractation"}</button>
          <button type="button" onClick={() => { setChoix(null); setApercu(null) }} className="focus-ring w-full min-h-11 mt-2 text-sm underline">Retour</button>
        </form>
      )}
    </div>
  )
}
