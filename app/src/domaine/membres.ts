// Membres d'une unité, lus dans les données Forces (cabales de Rédempteurs, forces, sous-groupes).
import type { Campagne, Force, Occupant, Unite } from "../types";
import { comparerMembres, nomDepuisUnite } from "./cabales";
import { normaliser } from "./forces";

export type CibleForces = { cabale: string } | { force: string; sousGroupe: string | null };
export interface MembresUnite {
  cible: CibleForces;
  /** rang décroissant, puis nom ; sans nom en dernier */
  membres: [string, Occupant][];
}

export function membresUnite(c: Campagne, u: Unite): MembresUnite | null {
  const trier = (l: [string, Occupant][]) => l.sort(comparerMembres);

  if (normaliser(u.groupe ?? "") === normaliser("Rédempteurs")) {
    const cabale = nomDepuisUnite(u.nom);
    if (cabale) {
      const cle = normaliser(cabale);
      const membres = Object.entries(c.occupants).filter(([, o]) => c.forces[o.force] && normaliser(o.cabale) === cle);
      return { cible: { cabale }, membres: trier(membres) };
    }
  }

  const occupantsDe = (force: string, sg: string | null): [string, Occupant][] =>
    trier(Object.entries(c.occupants).filter(([, o]) => o.force === force && (sg === null || o.sous_groupe === sg)));

  const nom = normaliser(u.nom).replace(/^maison\s+/, "");
  if (!nom) return null;
  const noms = (f: Force) => [f.nom, ...f.alias].map(normaliser);

  // Passe 1 : nom ou alias d'une force (toutes les forces avant tout sous-groupe).
  for (const [id, f] of Object.entries(c.forces)) {
    if (noms(f).includes(nom)) return { cible: { force: id, sousGroupe: null }, membres: occupantsDe(id, null) };
  }

  // Passe 2 : sous-groupes ; un nom présent dans plusieurs forces est ambigu (null).
  const trouves: { force: string; sg: string }[] = [];
  for (const [id, f] of Object.entries(c.forces)) {
    for (const sg of f.sous_groupes) {
      const s = normaliser(sg);
      // « Hermétiques sans maison » : alias de la force suivi du sous-groupe.
      if (s === nom || noms(f).some((n) => `${n} ${s}` === nom)) trouves.push({ force: id, sg });
    }
  }
  if (new Set(trouves.map((t) => t.force)).size !== 1) return null;
  const { force, sg } = trouves[0];
  return { cible: { force, sousGroupe: sg }, membres: occupantsDe(force, sg) };
}
