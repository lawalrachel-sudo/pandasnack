// PS-04 — Bandeau « Info parents ». PS-31 : il annonce l'heure limite de commande, LUE sur le
// créneau (service_slots.orders_cutoff_at → cutoffPhrase), jamais écrite en dur. Sans créneau
// ouvert (phrase null), rien n'est affiché. Visible à chaque visite, sans bouton fermer.
// PS-04c — contraste : fond --ink (#3A2A20) + texte --bg (#FBF5EC) = 12,65:1.

export function InfoParentsBanner({ phrase }: { phrase: string | null }) {
  if (!phrase) return null
  return (
    <section aria-label="Info parents" className="px-4 pb-4">
      <div className="rounded-2xl px-4 py-4 text-center font-display" style={{ background: "var(--ink)", color: "var(--bg)", boxShadow: "0 2px 16px var(--shadow)" }}>
        <p className="font-semibold text-lg leading-snug"><span aria-hidden="true">⏰</span> {phrase}</p>
      </div>
    </section>
  )
}
