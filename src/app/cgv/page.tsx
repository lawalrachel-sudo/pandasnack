import Link from "next/link"
import { NavbarServer } from "@/components/NavbarServer"

export const metadata = { title: "CGV — Panda Snack" }

// PS-37 — CGV version 2, texte validé par Rachel le 31/12/2026 (source : PK claude/CGV_PANDA_SNACK_V2_PROJET.md).
// Toute modification du texte = nouvelle CURRENT_CGU_VERSION (src/lib/legal.ts).
const SOMMAIRE: { id: string; t: string }[] = [
  { id: "exploitant", t: "1. Qui sommes-nous" },
  { id: "objet", t: "2. Objet" },
  { id: "compte", t: "3. Compte famille" },
  { id: "prix", t: "4. Prix et paiement" },
  { id: "commander", t: "5. Commander et annuler" },
  { id: "non-servie", t: "6. Si nous ne pouvons pas servir une commande" },
  { id: "retractation", t: "7. Droit de rétractation" },
  { id: "wallet", t: "8. Panda Wallet" },
  { id: "plafond", t: "9. Plafond goûter" },
  { id: "cloture", t: "10. Clôture au 30 juin" },
  { id: "depart", t: "11. Départ en cours d'année" },
  { id: "jetons", t: "12. Jetons Bambou" },
  { id: "allergenes", t: "13. Allergènes" },
  { id: "non-conforme", t: "14. Produit non conforme" },
  { id: "donnees", t: "15. Données personnelles" },
  { id: "mediation", t: "16. Réclamation et médiation" },
  { id: "droit", t: "17. Droit applicable" },
  { id: "version", t: "18. Nouvelle version" },
]

export default async function CGVPage() {
  return (
    <div className="min-h-screen">
      <NavbarServer />
      <div className="max-w-2xl mx-auto px-4 py-6">
        <h1 className="text-xl font-bold mb-1">Conditions Générales de Vente</h1>
        <p className="text-xs mb-4" style={{ color: "var(--ink-soft)" }}>Panda Snack — pandasnack.online</p>

        <nav className="rounded-xl border p-3 mb-6" style={{ borderColor: "var(--border)", background: "var(--bg-alt)" }}>
          <p className="text-xs font-bold mb-2" style={{ color: "var(--ink-soft)" }}>Sommaire</p>
          <ul className="text-sm space-y-1">
            {SOMMAIRE.map((s) => (
              <li key={s.id}><a href={`#${s.id}`} className="underline" style={{ color: "var(--accent)" }}>{s.t}</a></li>
            ))}
          </ul>
        </nav>

        <div className="prose prose-sm" style={{ color: "var(--ink)" }}>
          <h2 id="exploitant" className="text-base font-bold mt-6 mb-2 scroll-mt-20">1. Qui sommes-nous</h2>
          <p className="text-sm mb-3">
            Panda Snack est une marque de petite restauration artisanale exploitée par LA TRIBE CORP, SARL au capital de 2 000 €, RCS Fort-de-France 920 447 125, TVA intracommunautaire FR95 920447125, dont le siège est situé 12 rue des Arts et Métiers, Imm. Équinoxes, Lot. Dillon Stade, 97200 Fort-de-France. Gérante : Rachel Lawal. Contact : team@pandasnack.online.
          </p>

          <h2 id="objet" className="text-base font-bold mt-6 mb-2 scroll-mt-20">2. Objet</h2>
          <p className="text-sm mb-3">
            Ces conditions s&apos;appliquent aux repas et goûters commandés sur pandasnack.online, aux achats au comptoir et aux recharges du Panda Wallet. Elles valent pour l&apos;année scolaire en cours, jusqu&apos;au 30 juin.
          </p>

          <h2 id="compte" className="text-base font-bold mt-6 mb-2 scroll-mt-20">3. Compte famille</h2>
          <p className="text-sm mb-3">
            Le compte est ouvert par un parent ou un responsable légal majeur, avec son adresse e-mail et un mot de passe personnel. Il peut regrouper plusieurs enfants. Un élève peut utiliser son propre compte avec l&apos;accord de son parent, qui en reste responsable.
          </p>
          <p className="text-sm mb-3">
            Pour commander, il faut au moins un enfant inscrit cette année chez Pandattitude 3D. Un repas peut aussi être commandé pour un membre de la famille non inscrit, avec le profil « Famille · repas ».
          </p>

          <h2 id="prix" className="text-base font-bold mt-6 mb-2 scroll-mt-20">4. Prix et paiement</h2>
          <p className="text-sm mb-3">
            Les prix sont en euros, toutes taxes comprises. Le prix affiché au moment de la commande est le prix à payer.
          </p>
          <p className="text-sm mb-3">
            Une commande se règle avec le Panda Wallet, par carte bancaire en ligne (Stripe) ou sur place lorsque l&apos;appli le propose. Au comptoir, le paiement se fait avec le Panda Wallet, en espèces ou par carte (terminal SumUp).
          </p>

          <h2 id="commander" className="text-base font-bold mt-6 mb-2 scroll-mt-20">5. Commander et annuler</h2>
          <p className="text-sm mb-3">
            Les commandes sont ouvertes <strong>jusqu&apos;à 10 h le jour même</strong>, heure de Martinique. Si une autre heure s&apos;applique à un service, l&apos;appli l&apos;indique avant la commande.
          </p>
          <p className="text-sm mb-3">
            Les goûters et boissons proposés en ligne se commandent dans le même délai et se règlent à l&apos;avance.
          </p>
          <ul className="text-sm mb-3 list-disc pl-5 space-y-2">
            <li><strong>Avant l&apos;heure limite</strong> : la commande peut être annulée, et le montant payé est recrédité sur le Panda Wallet.</li>
            <li><strong>Après l&apos;heure limite</strong> : la commande est ferme et due, même en cas d&apos;absence de l&apos;enfant, car le repas est préparé pour lui.</li>
            <li><strong>Commande non récupérée</strong> : elle reste due, sans recrédit ni remboursement. Elle peut être remise à une autre personne désignée par le parent, jusqu&apos;à la fin du service. Ensuite, elle n&apos;est pas conservée, par sécurité alimentaire.</li>
          </ul>

          <h2 id="non-servie" className="text-base font-bold mt-6 mb-2 scroll-mt-20">6. Si nous ne pouvons pas servir une commande</h2>
          <p className="text-sm mb-3">
            Vous êtes prévenu et vous choisissez : un recrédit intégral sur le Panda Wallet, ou un remboursement intégral de la somme payée.
          </p>

          <h2 id="retractation" className="text-base font-bold mt-6 mb-2 scroll-mt-20">7. Droit de rétractation</h2>
          <p className="text-sm mb-3">
            Les repas et goûters sont des produits qui se périment vite, commandés pour une date précise : le délai légal de rétractation de 14 jours ne s&apos;y applique pas (article L221-28 du Code de la consommation). Les règles d&apos;annulation de l&apos;article 5 s&apos;appliquent.
          </p>
          <p className="text-sm mb-3">
            Pour une recharge du Panda Wallet faite en ligne, vous disposez de 14 jours pour changer d&apos;avis, sans motif. Il suffit d&apos;utiliser la fonction <Link href="/retractation" className="underline font-semibold" style={{ color: "var(--accent)" }}>« Renoncer au contrat ici »</Link> du site ou d&apos;écrire à team@pandasnack.online. L&apos;argent versé et non dépensé est remboursé sous 14 jours. Le bonus lié à cette recharge est annulé.
          </p>

          <h2 id="wallet" className="text-base font-bold mt-6 mb-2 scroll-mt-20">8. Panda Wallet</h2>
          <p className="text-sm mb-3">
            Le Panda Wallet est un solde prépayé, personnel et non cessible, utilisable uniquement chez Panda Snack. Il se recharge en ligne par carte, ou au comptoir en espèces ou par carte. Au comptoir, un reçu est remis et le solde est crédité au plus tard en fin de journée.
          </p>
          <p className="text-sm mb-3">
            Un IBAN est demandé avant la première recharge. Il sert uniquement à vous rembourser, jamais à prélever.
          </p>
          <p className="text-sm mb-3">
            Un bonus est offert à chaque recharge : <strong>1,50 € pour 30 €, 5 € pour 50 €, 15 € pour 100 €</strong>. Ce bonus est une remise commerciale : il est utilisé en premier, et il n&apos;est ni remboursable ni transférable.
          </p>
          <p className="text-sm mb-3">
            Les recharges, commandes et achats sont consultables à tout moment dans l&apos;espace parent.
          </p>

          <h2 id="plafond" className="text-base font-bold mt-6 mb-2 scroll-mt-20">9. Plafond goûter</h2>
          <p className="text-sm mb-3">
            Le parent peut fixer, pour chaque enfant, un montant maximum par jour pour les achats au comptoir réglés avec le Panda Wallet. Sans plafond, l&apos;enfant peut utiliser tout le solde. Les repas commandés à l&apos;avance ne sont pas concernés.
          </p>

          <h2 id="cloture" className="text-base font-bold mt-6 mb-2 scroll-mt-20">10. Clôture au 30 juin</h2>
          <p className="text-sm mb-3">
            L&apos;argent versé et non dépensé au 30 juin est remboursé automatiquement en juillet, par virement sur l&apos;IBAN renseigné. Aucun solde n&apos;est reporté sur l&apos;année suivante.
          </p>

          <h2 id="depart" className="text-base font-bold mt-6 mb-2 scroll-mt-20">11. Départ en cours d&apos;année</h2>
          <p className="text-sm mb-3">
            L&apos;argent versé et non dépensé est remboursé sur demande, par virement, sous 30 jours.
          </p>

          <h2 id="jetons" className="text-base font-bold mt-6 mb-2 scroll-mt-20">12. Jetons Bambou</h2>
          <p className="text-sm mb-3">
            Les jetons Bambou sont une récompense obtenue chez Pandattitude 3D. Ils n&apos;ont pas de valeur monétaire et ne sont pas remboursables. Le nombre de jetons demandé par article est affiché en classe et peut évoluer pendant l&apos;année. Les jetons non utilisés au 30 juin sont reportés pour les élèves réinscrits.
          </p>

          <h2 id="allergenes" className="text-base font-bold mt-6 mb-2 scroll-mt-20">13. Allergènes</h2>
          <p className="text-sm mb-3">
            La liste des allergènes est disponible sur la page dédiée et au comptoir. En cas d&apos;allergie, vérifiez-la avant chaque commande. En cas d&apos;allergie grave, contactez-nous avant de commander.
          </p>

          <h2 id="non-conforme" className="text-base font-bold mt-6 mb-2 scroll-mt-20">14. Produit non conforme</h2>
          <p className="text-sm mb-3">
            En cas d&apos;erreur ou de problème sur un produit, signalez-le le jour même si possible, au comptoir ou à team@pandasnack.online. Vos garanties légales, dont la garantie légale de conformité et celle des vices cachés, s&apos;appliquent dans tous les cas.
          </p>

          <h2 id="donnees" className="text-base font-bold mt-6 mb-2 scroll-mt-20">15. Données personnelles</h2>
          <p className="text-sm mb-3">
            Nous utilisons uniquement les données utiles au service : nom, e-mail, enfants, commandes et IBAN de remboursement. Les paiements par carte sont traités par Stripe et SumUp ; nous ne conservons aucun numéro de carte. Le site fonctionne avec Vercel (hébergement), Supabase (base de données) et Resend (e-mails).
          </p>
          <p className="text-sm mb-3">
            L&apos;IBAN est supprimé à la clôture du compte ou sur demande. Vous pouvez demander l&apos;accès, la correction ou la suppression de vos données à team@pandasnack.online, et saisir la CNIL (cnil.fr).
          </p>

          <h2 id="mediation" className="text-base font-bold mt-6 mb-2 scroll-mt-20">16. Réclamation et médiation</h2>
          <p className="text-sm mb-3">
            Adressez d&apos;abord votre réclamation à team@pandasnack.online. Sans solution amiable sous un mois, vous pouvez saisir gratuitement le médiateur de la consommation : CM2C, 49 rue de Ponthieu, 75008 Paris, www.cm2c.net.
          </p>

          <h2 id="droit" className="text-base font-bold mt-6 mb-2 scroll-mt-20">17. Droit applicable</h2>
          <p className="text-sm mb-3">
            Le droit français s&apos;applique. En cas de litige, vous pouvez saisir l&apos;un des tribunaux compétents selon le Code de procédure civile, ou celui du lieu où vous habitiez au moment de la commande ou du fait dommageable.
          </p>

          <h2 id="version" className="text-base font-bold mt-6 mb-2 scroll-mt-20">18. Nouvelle version</h2>
          <p className="text-sm mb-3">
            Une nouvelle version s&apos;applique après votre acceptation, demandée à la connexion. Les commandes déjà passées restent soumises à la version acceptée auparavant. Si vous refusez, vous n&apos;avez plus accès au service : il n&apos;est plus possible de commander ni de recharger le Panda Wallet. L&apos;argent versé et non dépensé vous est alors remboursé, sur demande à team@pandasnack.online, sous 30 jours.
          </p>

          <p className="text-xs mt-8" style={{ color: "var(--ink-soft)" }}>
            Version 2 · Dernière mise à jour : 31 décembre 2026 · La Tribe Corp SARL · Martinique
          </p>
        </div>
      </div>
    </div>
  )
}
