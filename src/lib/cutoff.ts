// PS-31 — Heure limite de commande : source unique = service_slots.orders_cutoff_at.
// Aucune heure écrite en dur : le libellé public est DÉRIVÉ du cutoff du créneau, en heure
// Martinique (America/Martinique, UTC-4 sans heure d'été). Pur, testé (cutoff.test.ts).

const TZ = "America/Martinique"

/** La commande est-elle encore ouverte ? (strictement avant le cutoff ; pas de cutoff = ouvert) */
export function isBeforeCutoff(cutoffAt: string | Date | null | undefined, now: Date = new Date()): boolean {
  if (!cutoffAt) return true
  const c = cutoffAt instanceof Date ? cutoffAt : new Date(cutoffAt)
  if (Number.isNaN(c.getTime())) return true
  return now.getTime() < c.getTime()
}

function mqParts(d: Date): { date: string; hour: number; minute: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d)
  const get = (t: string) => parts.find((p) => p.type === t)?.value || ""
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")), minute: Number(get("minute")) }
}

function prevDay(ymd: string): string {
  const d = new Date(`${ymd}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() - 1)
  return d.toISOString().slice(0, 10)
}

/** « 10 h », « 9 h 30 » — heure Martinique du cutoff. */
export function cutoffHourLabel(cutoffAt: string | Date): string {
  const d = cutoffAt instanceof Date ? cutoffAt : new Date(cutoffAt)
  const { hour, minute } = mqParts(d)
  return minute === 0 ? `${hour} h` : `${hour} h ${String(minute).padStart(2, "0")}`
}

/** « jusqu'à 10 h le jour même » / « jusqu'à 22 h la veille » / « jusqu'au 03/12 à 10 h ». */
export function cutoffWhen(cutoffAt: string | Date | null | undefined, serviceDate: string | null | undefined): string | null {
  if (!cutoffAt) return null
  const d = cutoffAt instanceof Date ? cutoffAt : new Date(cutoffAt)
  if (Number.isNaN(d.getTime())) return null
  const { date } = mqParts(d)
  const h = cutoffHourLabel(d)
  if (serviceDate && date === serviceDate) return `jusqu'à ${h} le jour même`
  if (serviceDate && date === prevDay(serviceDate)) return `jusqu'à ${h} la veille`
  return `jusqu'au ${date.slice(8, 10)}/${date.slice(5, 7)} à ${h}`
}

/** Phrase publique : « Commandes ouvertes jusqu'à 10 h le jour même. » */
export function cutoffPhrase(cutoffAt: string | Date | null | undefined, serviceDate: string | null | undefined): string | null {
  const w = cutoffWhen(cutoffAt, serviceDate)
  return w ? `Commandes ouvertes ${w}.` : null
}

/** Message de refus serveur après l'heure limite (dérivé du créneau). */
export function cutoffPassedMessage(cutoffAt: string | Date | null | undefined, serviceDate?: string | null): string {
  const w = cutoffWhen(cutoffAt, serviceDate ?? null)
  return w
    ? `L'heure limite de commande pour ce jour est passée (commandes ouvertes ${w}).`
    : "L'heure limite de commande pour ce jour est passée."
}
