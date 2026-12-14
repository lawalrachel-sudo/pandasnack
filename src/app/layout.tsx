import type { Metadata, Viewport } from "next"
import localFont from "next/font/local"
import "./globals.css"
import { LayoutClient } from "@/components/LayoutClient"
import { ImpersonationBanner } from "@/components/ImpersonationBanner"

// PS-01 Opération Beauty — polices chargées UNE fois ici.
// PS-35 — auto-hébergées (next/font/local) : le build ne télécharge plus rien chez Google Fonts
// (échecs de build Vercel du 09/12 et du 14/12). Fichiers woff2 VARIABLES, sous-ensemble latin,
// issus de @fontsource-variable/{fredoka,nunito} 5.3.1 (OFL 1.1, licences dans src/app/fonts/).
// Fredoka = titres / noms d'items / prix / boutons (token --font-display, classe `font-display`),
//   axe wght 300–700 (couvre 400/500/600/700).
// Nunito = corps de texte (token --font-body, appliqué sur body dans globals.css),
//   axe wght 200–1000 (couvre 400/600/700/800).
const fredoka = localFont({
  src: "./fonts/fredoka-latin-wght-normal.woff2",
  weight: "300 700",
  style: "normal",
  variable: "--font-fredoka",
  display: "swap",
})
const nunito = localFont({
  src: "./fonts/nunito-latin-wght-normal.woff2",
  weight: "200 1000",
  style: "normal",
  variable: "--font-nunito",
  display: "swap",
})

export const metadata: Metadata = {
  title: "Panda Snack — Commande en ligne",
  description: "Commande tes repas Panda Snack en ligne. Sandwichs, croques, pasta box, salades et boissons maison.",
  manifest: "/manifest.json",
  // PS-02 — favicon + icône écran d'accueil = panda cuisto (src/app/icon.png, apple-icon.png,
  // favicon.ico générés depuis public/icons/icon-512.png). Next émet aussi les <link> conventionnels.
  icons: {
    icon: [{ url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "Panda Snack",
  },
}

export const viewport: Viewport = {
  themeColor: "#C85A3C",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
}

// PS-02 — choix « Vue mobile / Vue ordinateur » (localStorage ps_layout, défaut 'mobile') appliqué
// AVANT l'hydratation pour éviter tout flash : data-layout sur <html>, lu par globals.css (.ps-shell).
const LAYOUT_BOOT = `try{var l=localStorage.getItem('ps_layout');document.documentElement.setAttribute('data-layout',l==='desktop'?'desktop':'mobile')}catch(e){document.documentElement.setAttribute('data-layout','mobile')}`

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="fr" data-layout="mobile" suppressHydrationWarning className={`h-full antialiased overflow-x-hidden ${fredoka.variable} ${nunito.variable}`}>
      <body className="min-h-full flex flex-col overflow-x-hidden">
        <script dangerouslySetInnerHTML={{ __html: LAYOUT_BOOT }} />
        <ImpersonationBanner />
        <LayoutClient>{children}</LayoutClient>
      </body>
    </html>
  )
}
