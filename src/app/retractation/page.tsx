import { NavbarServer } from "@/components/NavbarServer"
import { RetractationClient } from "./RetractationClient"

export const metadata = { title: "Renoncer au contrat — Panda Snack" }

export default async function RetractationPage() {
  return (
    <div className="min-h-screen">
      <NavbarServer />
      <div className="max-w-2xl mx-auto px-4 py-6">
        <h1 className="text-xl font-bold mb-2">Renoncer au contrat</h1>
        <p className="text-sm mb-4 leading-relaxed">
          Vous avez rechargé votre Panda Wallet en ligne ? Vous avez 14 jours pour changer d&apos;avis, sans motif.
          L&apos;argent versé et non dépensé est remboursé sous 14 jours, sur la carte utilisée.
        </p>
        <RetractationClient />
        <p className="text-sm mt-6" style={{ color: "var(--ink-soft)" }}>
          Les repas et goûters s&apos;annulent jusqu&apos;à l&apos;heure limite, depuis votre espace. Une question ? team@pandasnack.online
        </p>
      </div>
    </div>
  )
}
