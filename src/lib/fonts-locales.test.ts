import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { describe, expect, it } from "vitest"

// PS-35 — garde anti-régression : aucune police ne doit être téléchargée chez Google Fonts
// au build (échecs Vercel du 09/12 et du 14/12/2026). Les polices sont auto-hébergées
// dans src/app/fonts/ et chargées par next/font/local dans src/app/layout.tsx.

const SRC = join(process.cwd(), "src")
const SELF = relative(process.cwd(), __filename)

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) return walk(p)
    return /\.(tsx?|jsx?|mjs|cjs|css)$/.test(name) ? [p] : []
  })
}

describe("polices auto-hébergées (PS-35)", () => {
  it("aucun fichier de src/ n'importe next/font/google ni fonts.googleapis.com", () => {
    const offenders = walk(SRC)
      .filter((f) => relative(process.cwd(), f) !== SELF)
      .filter((f) => /next\/font\/google|fonts\.(googleapis|gstatic)\.com/.test(readFileSync(f, "utf8")))
      .map((f) => relative(process.cwd(), f))
    expect(offenders).toEqual([])
  })

  it("layout.tsx charge Fredoka et Nunito en local, fichiers et licences OFL présents", () => {
    const layout = readFileSync(join(SRC, "app/layout.tsx"), "utf8")
    expect(layout).toMatch(/from "next\/font\/local"/)
    expect(layout).toMatch(/--font-fredoka/)
    expect(layout).toMatch(/--font-nunito/)
    for (const f of ["fredoka-latin-wght-normal.woff2", "nunito-latin-wght-normal.woff2", "OFL-Fredoka.txt", "OFL-Nunito.txt"]) {
      expect(statSync(join(SRC, "app/fonts", f)).size).toBeGreaterThan(1000)
    }
  })
})
