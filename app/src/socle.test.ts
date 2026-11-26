import { describe, expect, it } from "vitest";

// @ts-expect-error type error without @types/node package
import { readdirSync, readFileSync } from "node:fs";
// @ts-expect-error type error without @types/node package
import { join } from "node:path";

/** Les tests se lancent depuis app/ (`npm --prefix app test`). */
const SRC = "src";
const lire = (chemin: string): string => readFileSync(chemin, "utf8");
const css = lire(join(SRC, "theme.css"));

/** Tous les fichiers .ts et .css de app/src, hors tests, avec leur texte. */
function sources(dossier: string = SRC): [string, string][] {
  const entrees: { name: string; isDirectory(): boolean }[] = readdirSync(dossier, { withFileTypes: true });
  return entrees.flatMap((e): [string, string][] => {
    const chemin: string = join(dossier, e.name);
    if (e.isDirectory()) return sources(chemin);
    return /\.(ts|css)$/.test(e.name) && !/\.test\.ts$/.test(e.name) ? [[chemin, lire(chemin)]] : [];
  });
}

/** Les variables propres à chaque thème (lignes du tableau du brief). */
const PAR_THEME = [
  "--fond", "--fond-2", "--panneau", "--surface-2", "--surface-3", "--trait", "--liseré",
  "--texte", "--texte-doux", "--accent", "--accent-2", "--clair", "--police-titre",
  "--graisse-titre", "--casse-titre", "--approche-titre", "--coin", "--cadre-carte", "--carte-plein",
];

/** Corps du bloc dont le sélecteur mentionne `[data-theme="<nom>"]`. */
function bloc(nom: string): string {
  for (const morceau of css.replace(/\/\*[^]*?\*\//g, "").split("}")) {
    const [selecteur, corps] = morceau.split("{");
    if (corps !== undefined && selecteur.includes(`[data-theme="${nom}"]`) && selecteur.trim().endsWith("]")) return corps;
  }
  throw new Error(`bloc ${nom} introuvable`);
}
const noms = (corps: string) => [...corps.matchAll(/(--[\p{L}\d-]+)\s*:/gu)].map((m) => m[1]);

describe("socle", () => {
  it("deux thèmes, mêmes variables", () => {
    const plan = noms(bloc("plan"));
    const ciel = noms(bloc("ciel"));
    for (const v of PAR_THEME) {
      expect(plan, `plan ${v}`).toContain(v);
      expect(ciel, `ciel ${v}`).toContain(v);
    }
    expect(plan.filter((v) => PAR_THEME.includes(v)).sort()).toEqual(ciel.filter((v) => PAR_THEME.includes(v)).sort());
  });

  it("jetons communs définis", () => {
    for (const v of ["--t-xs", "--t-sm", "--t-md", "--t-xl", "--t-affiche", "--rayon", "--lueur",
      "--camp-vampires", "--camp-mages", "--camp-garous", "--camp-technocratie", "--camp-autre"]) {
      expect(css).toContain(`${v}:`);
    }
    expect(css).toContain("--taille-base: 14px");
  });

  it("plus d'ancien thème", () => {
    const fichiers = sources();
    const fautifs = fichiers.filter(([, texte]) => /arcanique|holographique/i.test(texte)).map(([nom]) => nom);
    expect(fichiers.length).toBeGreaterThan(10);
    expect(fautifs).toEqual([]);
  });
});
