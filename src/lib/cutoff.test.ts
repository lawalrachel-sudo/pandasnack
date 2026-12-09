import { describe, it, expect } from "vitest"
import { isBeforeCutoff, cutoffPhrase, cutoffWhen, cutoffHourLabel, cutoffPassedMessage } from "./cutoff"

// Créneau du samedi 05/12/2026, cutoff 10 h Martinique (= 14:00 UTC).
const CUTOFF = "2026-12-05T14:00:00+00:00"
const SERVICE = "2026-12-05"

describe("PS-31 — cutoff 10 h le jour J", () => {
  it("commande acceptée à 9 h 59, refusée à 10 h 01 (heure Martinique)", () => {
    expect(isBeforeCutoff(CUTOFF, new Date("2026-12-05T09:59:00-04:00"))).toBe(true)
    expect(isBeforeCutoff(CUTOFF, new Date("2026-12-05T10:01:00-04:00"))).toBe(false)
  })
  it("10 h pile = fermé (même règle que le serveur : now >= cutoff)", () => {
    expect(isBeforeCutoff(CUTOFF, new Date("2026-12-05T10:00:00-04:00"))).toBe(false)
  })
  it("pas de cutoff = ouvert", () => {
    expect(isBeforeCutoff(null)).toBe(true)
  })
  it("libellé lu depuis le créneau : jour même", () => {
    expect(cutoffHourLabel(CUTOFF)).toBe("10 h")
    expect(cutoffPhrase(CUTOFF, SERVICE)).toBe("Commandes ouvertes jusqu'à 10 h le jour même.")
  })
  it("l'heure suit la base (aucune heure en dur) : veille 22 h, 9 h 30", () => {
    expect(cutoffWhen("2026-12-02T02:00:00+00:00", "2026-12-02")).toBe("jusqu'à 22 h la veille")
    expect(cutoffWhen("2026-12-05T13:30:00+00:00", SERVICE)).toBe("jusqu'à 9 h 30 le jour même")
    expect(cutoffWhen("2026-12-01T14:00:00+00:00", SERVICE)).toBe("jusqu'au 01/12 à 10 h")
  })
  it("message de refus serveur", () => {
    expect(cutoffPassedMessage(CUTOFF, SERVICE)).toBe("L'heure limite de commande pour ce jour est passée (commandes ouvertes jusqu'à 10 h le jour même).")
    expect(cutoffPassedMessage(null)).toBe("L'heure limite de commande pour ce jour est passée.")
  })
})
