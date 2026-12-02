import { describe, it, expect } from "vitest"
import { buildGouterCards, gouterAddCheck, isGouterPrecommandable, gouterSlotOk, gouterStockLeft, gouterLineLabel, GOUTER_PHRASE } from "./gouters"
import { visForSource } from "./visibility"

const base = { active: true, coming_soon: false, sellable_comptoir: true, sellable_alone: false, sellable_in_menu: false, stock_qty: null, sort_order: 0 }
const GAUFRE = { ...base, id: "g", sku: "GOUT-GAUFRE", name: "Gaufres (pré-emballées)", price_alone_cents: 50 }
const CHOCO = { ...base, id: "gc", sku: "GOUT-GAUFRE-CHOCO", name: "Chocolat", parent_id: "g", price_alone_cents: 50 }
const NATURE = { ...base, id: "gn", sku: "GOUT-GAUFRE-NAT", name: "Nature", parent_id: "g", price_alone_cents: 50, active: false }
const PACK = { ...base, id: "p", sku: "GOUT-PANDA-GOUTER-CLASSIQUE", name: "PANDA GOÛTER Classique", price_alone_cents: 300, stock_qty: 2 }
const SEASON = { ...base, id: "s", sku: "GOUT-PANDA-GOUTER-SEASON", name: "Season", price_alone_cents: 500, active: false }
const BBL = { ...base, id: "b", sku: "DRINK-BBL", name: "Bubble Tea", price_alone_cents: 250, sellable_alone: true, sellable_in_menu: true }
const CAKE = { ...base, id: "c", sku: "DESSERT-CAKE", name: "Cake", price_alone_cents: 200, coming_soon: true }

describe("PS-31 — goûters en précommande", () => {
  it("phrase affichée au-dessus de la section", () => {
    expect(GOUTER_PHRASE).toBe("Réservez et réglez le goûter à l'avance, pour avant le cours ou l'inter-cours du samedi.")
  })
  it("comptoir-only actif = précommandable ; inactif, bientôt, ou déjà à la carte = non", () => {
    expect(isGouterPrecommandable(PACK)).toBe(true)
    expect(isGouterPrecommandable(SEASON)).toBe(false)
    expect(isGouterPrecommandable(CAKE)).toBe(false)
    expect(isGouterPrecommandable(BBL)).toBe(false) // déjà dans la carte normale
  })
  it("la visibilité carte (visForSource) reste inchangée : comptoir-only jamais dans la carte normale", () => {
    expect(visForSource(PACK, "pandattitude")).toBe(false)
  })
  it("cartes : variantes regroupées, variantes inactives exclues, inactifs absents", () => {
    const cards = buildGouterCards([GAUFRE, CHOCO, NATURE, PACK, SEASON, BBL, CAKE])
    expect(cards.map((c) => c.item.id).sort()).toEqual(["g", "p"])
    expect(cards.find((c) => c.item.id === "g")!.variants.map((v) => v.id)).toEqual(["gc"])
  })
  it("article à variantes sans variante disponible → masqué", () => {
    expect(buildGouterCards([GAUFRE, { ...CHOCO, active: false }])).toEqual([])
  })
  it("créneaux : jours de cours oui, Devoirs et stage non", () => {
    expect(gouterSlotOk("samedi")).toBe(true)
    expect(gouterSlotOk("mercredi")).toBe(true)
    expect(gouterSlotOk("devoirs")).toBe(false)
    expect(gouterSlotOk("stage")).toBe(false)
  })
  it("ajout : variante au prix du parent ; parent à variantes refusé", () => {
    expect(gouterAddCheck({ item: CHOCO, parent: GAUFRE, hasVariants: false, dayType: "samedi", alreadyInOrder: 0 })).toEqual({ ok: true, priceCents: 50 })
    expect(gouterAddCheck({ item: GAUFRE, hasVariants: true, dayType: "samedi", alreadyInOrder: 0 })).toEqual({ ok: false, code: "VARIANTE_REQUISE" })
    expect(gouterAddCheck({ item: { ...CHOCO, price_alone_cents: 1 }, parent: GAUFRE, hasVariants: false, dayType: "samedi", alreadyInOrder: 0 })).toEqual({ ok: true, priceCents: 50 })
  })
  it("ajout : limite de stock (stock 2 → 2 unités max dans la commande)", () => {
    expect(gouterAddCheck({ item: PACK, hasVariants: false, dayType: "mercredi", alreadyInOrder: 1 }).ok).toBe(true)
    expect(gouterAddCheck({ item: PACK, hasVariants: false, dayType: "mercredi", alreadyInOrder: 2 })).toEqual({ ok: false, code: "STOCK" })
    expect(gouterStockLeft(null, 5)).toBeNull()
    expect(gouterStockLeft(2, 5)).toBe(0)
  })
  it("ajout refusé hors jours de cours et pour un article indisponible", () => {
    expect(gouterAddCheck({ item: PACK, hasVariants: false, dayType: "stage", alreadyInOrder: 0 })).toEqual({ ok: false, code: "CRENEAU" })
    expect(gouterAddCheck({ item: SEASON, hasVariants: false, dayType: "samedi", alreadyInOrder: 0 })).toEqual({ ok: false, code: "INDISPONIBLE" })
    expect(gouterAddCheck({ item: CHOCO, parent: { ...GAUFRE, active: false }, hasVariants: false, dayType: "samedi", alreadyInOrder: 0 })).toEqual({ ok: false, code: "INDISPONIBLE" })
  })
  it("libellé de ligne « Parent · Variante »", () => {
    expect(gouterLineLabel(CHOCO, GAUFRE)).toBe("Gaufres (pré-emballées) · Chocolat")
    expect(gouterLineLabel(PACK)).toBe("PANDA GOÛTER Classique")
  })
})

import { gouterShortfall } from "./gouters-server"
describe("PS-31 — stock au paiement", () => {
  const cat = { id: "p", name: "PANDA GOÛTER Classique", stock_qty: 1, sellable_comptoir: true, sellable_alone: false, sellable_in_menu: false }
  it("refuse quand le stock restant ne couvre plus la commande", () => {
    const lines = [{ order_id: "o", catalog_item_id: "p", menu_formula_id: null, quantity: 1 }, { order_id: "o", catalog_item_id: "p", menu_formula_id: null, quantity: 1 }]
    expect(gouterShortfall(lines, [cat])).toBe("PANDA GOÛTER Classique")
    expect(gouterShortfall(lines.slice(0, 1), [cat])).toBeNull()
  })
  it("ignore stock non suivi et articles hors comptoir", () => {
    const lines = [{ order_id: "o", catalog_item_id: "p", menu_formula_id: null, quantity: 9 }]
    expect(gouterShortfall(lines, [{ ...cat, stock_qty: null }])).toBeNull()
    expect(gouterShortfall(lines, [{ ...cat, sellable_alone: true }])).toBeNull()
  })
})
