// Règles pures du suivi de mission : lecture des faces, calcul des réussites, total et objectif.
import type { MissionSuivie, Missions } from "../types";

const MAX_DES = 30;

/** Faces de dés saisies (séparées par espaces, virgules ou points-virgules) ; null si un morceau n'est pas un entier de 1 à 10, ou au-delà de 30 dés. */
export function facesDepuisTexte(t: string): number[] | null {
  const morceaux = t.split(/[\s,;]+/).filter((x) => x !== "");
  if (morceaux.length > MAX_DES) return null;
  const faces: number[] = [];
  for (const x of morceaux) {
    if (!/^\d+$/.test(x)) return null;
    const n = Number(x);
    if (n < 1 || n > 10) return null;
    faces.push(n);
  }
  return faces;
}

/** Un dé contre la difficulté : 1 retire un succès, 10 en vaut deux, une face au moins égale à la difficulté en vaut un. */
export function reussitesDe(faces: number[], difficulte: number): number {
  return faces.reduce((s, f) => s + (f === 1 ? -1 : f === 10 ? 2 : f >= difficulte ? 1 : 0), 0);
}

export function total(m: MissionSuivie): number {
  return m.jets.reduce((s, j) => s + j.reussites, 0);
}

export function objectifAtteint(m: MissionSuivie): boolean {
  return total(m) >= m.objectif;
}

export function enCours(ms: Missions | null, uid: string): MissionSuivie | null {
  return ms?.missions[uid]?.en_cours ?? null;
}
