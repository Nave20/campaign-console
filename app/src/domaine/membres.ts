// Membres d'une unité, lus dans les données Forces (cabales de Rédempteurs, forces, sous-groupes).
import type { Campagne, Occupant, Unite } from "../types";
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

  const nom = normaliser(u.nom).replace(/^maison\s+/, "");
  if (!nom) return null;
  for (const [id, f] of Object.entries(c.forces)) {
    const noms = [f.nom, ...f.alias].map(normaliser);
    if (noms.includes(nom)) return { cible: { force: id, sousGroupe: null }, membres: occupantsDe(c, id, null) };
    for (const sg of f.sous_groupes) {
      const s = normaliser(sg);
      // « Hermétiques sans maison » : alias de la force suivi du sous-groupe.
      if (s === nom || noms.some((n) => `${n} ${s}` === nom)) {
        return { cible: { force: id, sousGroupe: sg }, membres: occupantsDe(c, id, sg) };
      }
    }
  }
  return null;

  function occupantsDe(camp: Campagne, force: string, sg: string | null): [string, Occupant][] {
    return trier(Object.entries(camp.occupants).filter(([, o]) => o.force === force && (sg === null || o.sous_groupe === sg)));
  }
}
