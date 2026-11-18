// Règles des fronts, reprises de l'artefact « Rolling in the Deep » (acteOf, isLate, renderNow, pos).
import type { Campagne, Front, Presage } from "../types";
import { decomposer, finDuMois } from "./dates";

export const ACTES = [
  { numero: "I", titre: "Prendre les rênes", debut: "2019-04-16" },
  { numero: "II", titre: "Tenir la ligne", debut: "2019-07-01" },
  { numero: "III", titre: "L'heure des comptes", debut: "2019-11-01" },
  { numero: "IV", titre: "Le jugement", debut: "2020-03-01" },
] as const;

/** Mois couverts par la frise, à partir d'avril 2019. */
export const MOIS_FRISE = 13;

export function acteDe(date: string): { numero: string; titre: string } {
  let a: (typeof ACTES)[number] = ACTES[0];
  for (const x of ACTES) if (date >= x.debut) a = x;
  return { numero: a.numero, titre: a.titre };
}

const clos = (f: Front) => f.statut === "resolu" || f.statut === "perdu";

/** Un mois seul compte jusqu'à son dernier jour. */
export function enRetard(f: Front, p: Presage, date: string): boolean {
  if (p.fait || p.bloque || !p.prevu || clos(f)) return false;
  const fin = p.prevu.length < 10 ? finDuMois(p.prevu) : p.prevu;
  return date > fin;
}

export interface PresageRepere { id: string; front: Front; presage: Presage; index: number }

export function frontsTries(c: Campagne): Array<[string, Front]> {
  return Object.entries(c.fronts).sort((a, b) => (a[1].ordre ?? 99) - (b[1].ordre ?? 99));
}

function tous(c: Campagne): PresageRepere[] {
  return frontsTries(c).flatMap(([id, front]) => (front.presages ?? []).map((presage, index) => ({ id, front, presage, index })));
}

export function aDeclencher(c: Campagne): PresageRepere[] {
  return tous(c)
    .filter((x) => enRetard(x.front, x.presage, c.date_jeu))
    .sort((a, b) => a.presage.prevu.localeCompare(b.presage.prevu));
}

export function prochainPresage(c: Campagne): PresageRepere | null {
  const aVenir = tous(c)
    .filter((x) => !x.presage.fait && !x.presage.bloque && x.presage.prevu.length >= 10 && x.presage.prevu > c.date_jeu && !clos(x.front))
    .sort((a, b) => a.presage.prevu.localeCompare(b.presage.prevu));
  return aVenir[0] ?? null;
}

/** Position en % sur la frise (jour 15 pour un mois seul), bornée entre 0 et 100. */
export function positionFrise(d: string): number | null {
  if (!d) return null;
  const { a, m, j } = decomposer(d, 15);
  const mois = (a - 2019) * 12 + (m - 4) + (j - 1) / 31;
  return Math.max(0, Math.min(100, (mois / MOIS_FRISE) * 100));
}
