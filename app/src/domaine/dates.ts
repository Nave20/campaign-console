// Dates en jeu : chaînes ISO "AAAA-MM-JJ", calculées en UTC pour éviter les décalages d'heure d'été.

export const DATE_MIN = "2019-04-01";
export const DATE_MAX = "2020-04-30";

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/** Décompose "AAAA-MM" ou "AAAA-MM-JJ" ; `jourDefaut` pour un mois seul. */
export function decomposer(d: string, jourDefaut = 1): { a: number; m: number; j: number } {
  const [a, m, j] = d.split("-").map(Number);
  return { a, m: m || 1, j: j || jourDefaut };
}

function versIso(t: number): string {
  return new Date(t).toISOString().slice(0, 10);
}

function temps(d: string): number {
  const { a, m, j } = decomposer(d);
  return Date.UTC(a, m - 1, j);
}

export function borner(d: string): string {
  return d < DATE_MIN ? DATE_MIN : d > DATE_MAX ? DATE_MAX : d;
}

export function ajouterJours(d: string, n: number): string {
  return versIso(temps(d) + n * 86_400_000);
}

export function joursEntre(a: string, b: string): number {
  return Math.round((temps(b) - temps(a)) / 86_400_000);
}

/** Dernier jour du mois de `d` ("AAAA-MM" ou date complète). */
export function finDuMois(d: string): string {
  const { a, m } = decomposer(d);
  return versIso(Date.UTC(a, m, 0));
}

export function dateLongue(d: string): string {
  if (!d) return "";
  const { a, m, j } = decomposer(d);
  return `${j} ${MOIS[m - 1]} ${a}`;
}

export function moisOuDate(p: string): string {
  if (!p) return "à placer";
  const { a, m } = decomposer(p);
  return p.length >= 10 ? dateLongue(p) : `${MOIS[m - 1]} ${a}`;
}

/** « 1 présage tombé », « 3 présages tombés » : le singulier vaut jusqu'à 1. */
export function pluriel(n: number, singulier: string, plurielle: string): string {
  return `${n} ${n <= 1 ? singulier : plurielle}`;
}
