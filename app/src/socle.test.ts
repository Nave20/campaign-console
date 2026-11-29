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
  "--eau", "--or-conseil", "--or-conseil-encre", "--repere-fond", "--repere-trait", "--repere-encre", "--flottant",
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

/** Toutes les CSS de app/src, avec leur texte (commentaires blanchis, lignes conservées). */
const feuilles = sources().filter(([nom]) => nom.endsWith(".css"))
  .map(([nom, texte]): [string, string] => [nom, texte.replace(/\/\*[^]*?\*\//g, (m) => m.replace(/[^\n]/g, " "))]);

/** Déclarations de `proprietes` (nom exact, pas de variable ni de propriété voisine), avec fichier et ligne. */
function declarations(proprietes: string): { lieu: string; propriete: string; valeur: string }[] {
  const re = new RegExp(`(?<![\\w-])(${proprietes})\\s*:\\s*([^;}]+)`, "g");
  return feuilles.flatMap(([nom, texte]) => [...texte.matchAll(re)].map((m) => ({
    lieu: `${nom}:${texte.slice(0, m.index).split("\n").length}`,
    propriete: m[1],
    valeur: m[2].trim().replace(/\s+/g, " "),
  })));
}

/** Seule taille hors jetons : les numéros de la carte de Paris (Task 5), à l'échelle de la carte. */
const TAILLE_NUMEROS_PARIS = "calc(var(--t-xs) / var(--echelle-paris))";
/** Seconde exception : lettres et runes des anneaux, à l'échelle du cœur (repère 470). */
const TAILLE_ANNEAUX = "calc(var(--t-xs) / var(--echelle-coeur))";
const TAILLE_SOCLE = /^(var\(--t-(xs|sm|md|xl|affiche)\)|inherit)$/;

describe("socle", () => {
  it("tailles de texte : seulement le socle", () => {
    const fautifs = declarations("font-size|font").filter(({ propriete, valeur }) => {
      if (propriete === "font-size") return !TAILLE_SOCLE.test(valeur) && valeur !== TAILLE_NUMEROS_PARIS && valeur !== TAILLE_ANNEAUX;
      // Raccourci `font` : la taille est le premier élément (suivie de `/ interligne` ou de la police).
      const taille = valeur.match(/^(var\([^)]*\)|\S+?)(?=\s|\/|$)/)?.[1] ?? valeur;
      return !TAILLE_SOCLE.test(taille);
    }).map((d) => `${d.lieu}  ${d.propriete}: ${d.valeur}`);
    expect(feuilles.length).toBeGreaterThan(5);
    expect(fautifs, `${fautifs.length} déclaration(s) fautive(s)`).toEqual([]);
  });

  it("rayons : seulement le socle", () => {
    const fautifs = declarations("border-radius|border-[a-z]+-[a-z]+-radius")
      .filter(({ valeur }) => !valeur.split(/[\s/]+/).every((v) => ["var(--rayon)", "50%", "0"].includes(v)))
      .map((d) => `${d.lieu}  ${d.propriete}: ${d.valeur}`);
    expect(fautifs, `${fautifs.length} déclaration(s) fautive(s)`).toEqual([]);
  });

  it("résumé d'une carte : ses règles ne touchent pas le plan ouvert", () => {
    const sansCommentaires = css.replace(/\/\*[^]*?\*\//g, "");
    const selecteurs = sansCommentaires.split("}").map((m) => m.split("{")).filter((p) => p.length === 2)
      .flatMap(([sel]) => sel.split(",").map((x) => x.trim()));
    const concernes = selecteurs.filter((x) => /\.carte-plan/.test(x) && /\.(jauge|ligne|ligne-forte|chiffres|pastille-alerte)(?![w-])/.test(x));
    expect(concernes.length).toBeGreaterThan(0);
    for (const x of concernes) expect(x, x).toMatch(/\.reduit(?![w-])/);
  });

  it("chiffres alignés", () => {
    for (const classe of ["mono", "chiffres"]) {
      const re = new RegExp(`\\.${classe}(?![\\w-])[^{}]*\\{([^}]*)\\}`, "g");
      const regles = feuilles.flatMap(([, texte]) => [...texte.matchAll(re)].map((m) => m[1]));
      expect(regles.length, `.${classe} déclaré`).toBeGreaterThan(0);
      for (const corps of regles) expect(corps, `.${classe}`).toMatch(/font-variant-numeric:\s*tabular-nums/);
    }
  });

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
    for (const v of ["--t-xs", "--t-sm", "--t-md", "--t-xl", "--t-affiche", "--rayon",
      "--camp-vampires", "--camp-mages", "--camp-garous", "--camp-technocratie", "--camp-autre"]) {
      expect(css).toContain(`${v}:`);
    }
    expect(css).toContain("--taille-base: 14px");
  });

  it("décor retiré", () => {
    for (const motif of ["cadre-visee", "--balayage", "--coin-deco", "--lueur", "--cadre-taille", "--cadre-opacite",
      "text-shadow", "box-shadow: inset 0 0 30px"]) {
      const fautifs = feuilles.filter(([, texte]) => texte.includes(motif)).map(([nom]) => nom);
      expect(fautifs, motif).toEqual([]);
    }
  });

  it("plus d'ancien thème", () => {
    const fichiers = sources();
    const fautifs = fichiers.filter(([, texte]) => /arcanique|holographique/i.test(texte)).map(([nom]) => nom);
    expect(fichiers.length).toBeGreaterThan(10);
    expect(fautifs).toEqual([]);
  });
});
