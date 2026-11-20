// Règles pures des factions (directions) : attitudes, tendances et équilibre des Traditions.
import type { Direction, Tendance } from "../types";

export const ATTITUDES = ["Hostile", "Méfiant", "Neutre", "Favorable", "Allié"];

/** Mot de l'attitude `a` (de −2 à 2, borné). */
export function motAttitude(a: number): string {
  return ATTITUDES[Math.max(-2, Math.min(2, Math.round(a || 0))) + 2];
}

export const TENDANCES: Record<Tendance, string> = {
  repli: "Repli", division: "Division", avancee: "Avancée", neutre: "Neutre",
  offensive: "Offensive", observation: "Observation", infiltration: "Infiltration", opportunisme: "Opportunisme",
};

export const GROUPES_DIRECTION = ["Traditions", "Technocratie", "Vampires", "Autres"] as const;

export function equilibre(directions: Direction[]): { total: number; soutien: number; parTendance: [Tendance, number][] } {
  const trad = directions.filter((d) => d.groupe === "Traditions");
  const parTendance = (Object.keys(TENDANCES) as Tendance[])
    .map((t) => [t, trad.filter((d) => d.tendance === t).length] as [Tendance, number])
    .filter(([, n]) => n > 0);
  return { total: trad.length, soutien: trad.filter((d) => d.attitude >= 1).length, parTendance };
}
