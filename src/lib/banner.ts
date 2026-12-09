// Bandeau d'accueil /commander — PS-01 Rentrée 2026.
// Texte éditable ici sans toucher au composant (CommanderClient). Permanent, non daté.
export const RENTREE_BANNER = {
  title: "À la rentrée, Panda prévoit tout : le repas commandé d'avance, le snack sur place.",
  subtitle: "Ouvert le mercredi et le samedi dès 12h, jusqu'au début des cours (fermé pendant les cours). Le samedi, on rouvre à l'inter-cours, de 15h à 15h30.",
} as const

// Libellés de sections /commander (PS-01 Opération Beauty), indexés par catalog_categories.id.
// L'emoji vient toujours de la DB (catalog_categories.emoji) ; ici uniquement le titre affiché
// quand on veut un libellé différent du `name` DB. Absent → on affiche le `name` DB.
export const SECTION_LABELS: Record<string, string> = {
  SAND: "Sandwichs & Clubs",
  SOUP: "Soupe-repas",
  DRINK: "Boissons",
}

export const SNACK_SECTION = { title: "Un petit en-cas", emoji: "🍿" } as const
export const COMING_SOON_LABEL = "Bientôt disponible !"

// PS-02 — Toast pédagogique « Comment ça marche ? » (/commander) : auto 2 s après l'arrivée,
// rappel via la pilule sous le bandeau. `key` = étape que les parents oublient (en premier, en gras).
export const HOWTO_TITLE = "Comment ça marche ?"
export const HOWTO_PILL = "Comment ça marche ?"
export const HOWTO_STEPS: ReadonlyArray<{ icon: string; text: string; key?: boolean; cutoff?: boolean }> = [
  { icon: "📅", text: "Choisis le JOUR de ton repas (mercredi ou samedi).", key: true },
  { icon: "🍱", text: "Choisis ton plat : Menu Panda (plat + Bubble Tea + dessert) ou un article seul." },
  { icon: "🥗", text: "Pour un sandwich ou un club : choisis tes crudités." },
  // PS-31 — l'heure limite n'est jamais écrite ici : elle est lue sur le créneau (orders_cutoff_at),
  // voir howtoCutoffText() et src/lib/cutoff.ts.
  { icon: "⏰", text: "Commande avant l'heure limite du jour choisi ; paiement en ligne ou sur place.", cutoff: true },
]

/** PS-31 — texte de l'étape ⏰, dérivé du créneau : « Commandes ouvertes jusqu'à 10 h le jour même. … » */
export function howtoCutoffText(phrase: string | null): string {
  return phrase ? `${phrase} Paiement en ligne ou sur place.` : "Commande avant l'heure limite du jour choisi ; paiement en ligne ou sur place."
}

// PS-17 — Hero temporel « Stage de Toussaint » (affiché sur / et /commander tant qu'un créneau
// stage actif est à venir) + bandeau horaires de la semaine de stage. Dérivés des créneaux
// day_type='stage' actifs (aucune date en dur) — voir src/lib/stage-state.ts.
export const STAGE_HERO = {
  title: "🎃 Stage de Toussaint · 26 → 30 octobre — le midi, commande à l'avance sur Panda Snack : précommande ouverte, boutique au comptoir.",
  subtitle: "Tes cours reprennent le mercredi 4 novembre — tes créneaux habituels sont déjà ouverts.",
} as const

// PS-31 — l'heure limite vient du créneau (cutoffWhen) ; jamais écrite en dur.
export function stageHoraires(when: string | null): string {
  return `Semaine de stage : Panda Snack sert le midi, précommande ${when ?? "avant l'heure limite du jour"} ; boutique au comptoir toute la journée.`
}
