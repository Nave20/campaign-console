// Domaine des cabales : regroupement des occupants par cabale, par-dessus les forces, rattaché aux unités de Rédempteurs.
import type { Campagne, Force, Occupant, Unite } from "../types";
import { normaliser } from "./forces";

export interface Cabale {
  /** normaliser(nom) */
  cle: string;
  /** forme affichée */
  nom: string;
  /** un membre de nature « redempteur », ou une unité rattachée */
  redempteurs: boolean;
  /** rang décroissant, puis nom ; « Sans nom » en dernier à rang égal */
  membres: [string, Occupant][];
  uniteId: string | null;
  /** unite.ordre, sinon null */
  ordre: number | null;
}

const RE_UNITE = /^R[ée]dempteurs?\s+(?:de la |de l'|de l’|du |des |de |d'|d’)(.+?)(?:\s*\(.*\))?$/i;

/** « Rédempteurs de la Terre » → « Terre » ; null si le nom n'est pas de cette forme. */
export function nomDepuisUnite(nomUnite: string): string | null {
  const m = RE_UNITE.exec(nomUnite.trim());
  return m ? m[1].trim() : null;
}

const parNom = (a: string, b: string) => a.localeCompare(b, "fr");

export function comparerMembres([, a]: [string, Occupant], [, b]: [string, Occupant]): number {
  if (a.rang !== b.rang) return b.rang - a.rang;
  const sa = !a.nom.trim(), sb = !b.nom.trim();
  if (sa !== sb) return sa ? 1 : -1;
  return parNom(a.nom, b.nom);
}

export function cabales(c: Campagne, unites: Record<string, Unite> | null): Cabale[] {
  const groupes = new Map<string, [string, Occupant][]>();
  for (const [id, o] of Object.entries(c.occupants)) {
    if (!c.forces[o.force]) continue;
    const cle = normaliser(o.cabale);
    if (!cle) continue;
    const l = groupes.get(cle) ?? [];
    l.push([id, o]);
    groupes.set(cle, l);
  }

  // Unités de Rédempteurs rattachables, par clé de cabale (la première par ordre l'emporte).
  const rattachables = new Map<string, { id: string; nom: string; ordre: number | null }>();
  const triees = Object.entries(unites ?? {}).sort(([, a], [, b]) => (a.ordre ?? Infinity) - (b.ordre ?? Infinity));
  for (const [id, u] of triees) {
    if (normaliser(u.groupe ?? "") !== normaliser("Rédempteurs")) continue;
    const nom = nomDepuisUnite(u.nom);
    if (!nom) continue;
    const cle = normaliser(nom);
    if (cle && !rattachables.has(cle)) rattachables.set(cle, { id, nom, ordre: u.ordre ?? null });
  }

  const r: Cabale[] = [];
  for (const [cle, membres] of groupes) {
    const freq = new Map<string, number>();
    for (const [, o] of membres) {
      const f = o.cabale.trim();
      freq.set(f, (freq.get(f) ?? 0) + 1);
    }
    let nom = "", n = 0;
    for (const [f, k] of freq) if (k > n) { nom = f; n = k; }
    const u = rattachables.get(cle);
    r.push({
      cle, nom, membres: [...membres].sort(comparerMembres), uniteId: u?.id ?? null, ordre: u?.ordre ?? null,
      redempteurs: !!u || membres.some(([, o]) => o.nature === "redempteur"),
    });
  }
  for (const [cle, u] of rattachables) {
    if (!groupes.has(cle)) r.push({ cle, nom: u.nom, redempteurs: true, membres: [], uniteId: u.id, ordre: u.ordre });
  }
  return r;
}

const ordreRedempteurs = (a: Cabale, b: Cabale) =>
  (a.ordre ?? Infinity) - (b.ordre ?? Infinity) || parNom(a.nom, b.nom);

/** Onglet « redempteurs » : seulement les cabales de Rédempteurs ; onglet « cabales » : les deux listes. */
export function pourOnglet(
  cs: Cabale[], onglet: "cabales" | "redempteurs",
): { redempteurs: Cabale[]; autres: Cabale[] } {
  const redempteurs = cs.filter((k) => k.redempteurs).sort(ordreRedempteurs);
  if (onglet === "redempteurs") return { redempteurs, autres: [] };
  return { redempteurs, autres: cs.filter((k) => !k.redempteurs).sort((a, b) => parNom(a.nom, b.nom)) };
}

/** Dernier mot du nom de la force, avec une majuscule (« Ordre d'Hermès » → « Hermès »). */
function abreviation(f: Force): string {
  const mots = f.nom.split(/[\s'’]+/).filter(Boolean);
  const m = mots[mots.length - 1] ?? f.nom;
  return m.charAt(0).toLocaleUpperCase("fr") + m.slice(1);
}

/** « Hermès ×2, Éther » : membres comptés par force, la plus nombreuse d'abord ; les forces inconnues sont ignorées. */
export function resumeForces(membres: [string, Occupant][], forces: Record<string, Force>): string {
  const n = new Map<string, number>();
  for (const [, o] of membres) if (forces[o.force]) n.set(o.force, (n.get(o.force) ?? 0) + 1);
  return [...n]
    .sort((a, b) => b[1] - a[1])
    .map(([id, k]) => (k > 1 ? `${abreviation(forces[id])} ×${k}` : abreviation(forces[id])))
    .join(", ");
}
