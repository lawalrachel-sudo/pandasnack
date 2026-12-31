import { describe, expect, it } from "vitest"
import { retractationOuverte } from "./retractation"

const ouvert = (recharge: string, now: string) => retractationOuverte(recharge, new Date(now))

describe("délai de rétractation (PS-37)", () => {
  it("ouvert jusqu'à la fin du 14e jour, heure de Martinique", () => {
    const lundi = "2027-01-04T15:00:00Z" // 14e jour = lundi 18/01
    expect(ouvert(lundi, "2027-01-19T03:59:00Z")).toBe(true)
    expect(ouvert(lundi, "2027-01-19T04:00:00Z")).toBe(false)
  })
  it("compte le jour civil de Martinique, pas le jour UTC", () => {
    const dimancheSoir = "2027-01-06T02:00:00Z" // mardi 05/01 à 22 h en Martinique → mardi 19/01
    expect(ouvert(dimancheSoir, "2027-01-20T03:59:00Z")).toBe(true)
    expect(ouvert(dimancheSoir, "2027-01-20T04:00:00Z")).toBe(false)
  })
  it("un délai qui finit le samedi ou le dimanche va jusqu'au lundi", () => {
    expect(ouvert("2027-01-09T15:00:00Z", "2027-01-26T03:59:00Z")).toBe(true)  // sam 23 → lun 25
    expect(ouvert("2027-01-10T15:00:00Z", "2027-01-26T04:00:00Z")).toBe(false) // dim 24 → lun 25
  })
})
