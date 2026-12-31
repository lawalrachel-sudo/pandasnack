// PS-37 — Rétractation d'une recharge du Panda Wallet faite en ligne (CGV art. 7).
// Le délai : 14 jours après la recharge, jour civil Martinique ; s'il finit un samedi ou un
// dimanche, il est prolongé jusqu'au lundi. Le calcul de l'argent vit dans la RPC wallet_retracter.
const JOUR = 86_400_000
const DECALAGE_MQ = 4 * 3_600_000 // America/Martinique = UTC-4 toute l'année

/** Instant (exclu) où la rétractation n'est plus possible. */
export function finRetractation(rechargeISO: string): Date {
  const local = new Date(new Date(rechargeISO).getTime() - DECALAGE_MQ)
  const dernier = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) + 14 * JOUR)
  const j = dernier.getUTCDay()
  if (j === 6) dernier.setTime(dernier.getTime() + 2 * JOUR)
  if (j === 0) dernier.setTime(dernier.getTime() + JOUR)
  return new Date(dernier.getTime() + JOUR + DECALAGE_MQ)
}

export function retractationOuverte(rechargeISO: string, now: Date = new Date()): boolean {
  return now.getTime() < finRetractation(rechargeISO).getTime()
}

export const ERREURS_RETRACTATION: Record<string, string> = {
  RECHARGE_INTROUVABLE: "Cette recharge est introuvable.",
  DEJA_RETRACTEE: "Vous avez déjà renoncé à cette recharge.",
  RIEN_A_REMBOURSER: "L'argent de cette recharge est déjà dépensé : il n'y a rien à rembourser.",
}

export function euros(cents: number): string {
  return `${(cents / 100).toFixed(2).replace(".", ",")} €`
}

export function dateMartinique(d: Date): string {
  return d.toLocaleString("fr-FR", { timeZone: "America/Martinique", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })
}
