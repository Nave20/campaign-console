// Règles pures des factions (directions) : attitudes, tendances et équilibre des Traditions.
import type { Campagne, Direction, Tendance } from "../types";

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

/** Direction → force quand les identifiants diffèrent ; sinon l'identifiant est le même. */
const FORCE_DE_DIRECTION: Record<string, string> = {
  akashites: "akashite", choeurs: "choeur", euthanatos: "euthanatoi", virtuels: "virtuel",
};

const forceDe = (idDirection: string) => FORCE_DE_DIRECTION[idDirection] ?? idDirection;

/** La direction (faction) qui correspond à une force, s'il y en a une. */
export function directionDeForce(c: Campagne, forceId: string): [string, Direction] | undefined {
  return Object.entries(c.directions).find(([id]) => forceDe(id) === forceId);
}

/** Directions qui sont une maison d'une force (clans de la Camarilla), et non une force entière. */
const MAISON_DE_DIRECTION: Record<string, { force: string; maison: string }> = {
  tremere: { force: "camarilla", maison: "Tremere" },
  nosferatu: { force: "camarilla", maison: "Nosferatu" },
};

/** La maison d'une direction, si cette maison existe dans sa force. */
export function maisonDeDirection(c: Campagne, idDirection: string): { force: string; maison: string } | undefined {
  const m = MAISON_DE_DIRECTION[idDirection];
  return m && c.forces[m.force]?.sous_groupes.includes(m.maison) ? m : undefined;
}

/** La direction rattachée à une maison d'une force, s'il y en a une. */
export function directionDeMaison(c: Campagne, forceId: string, maison: string): [string, Direction] | undefined {
  return Object.entries(c.directions).find(([id]) => {
    const m = maisonDeDirection(c, id);
    return m?.force === forceId && m.maison === maison;
  });
}

/** Directions sans force ni maison existante, triées par ordre ; filtrées sur un groupe si donné. */
export function factionsSansForce(c: Campagne, groupe?: string): [string, Direction][] {
  return Object.entries(c.directions)
    .filter(([id, d]) => !c.forces[forceDe(id)] && !maisonDeDirection(c, id) && (groupe === undefined || d.groupe === groupe))
    .sort((a, b) => a[1].ordre - b[1].ordre);
}

/** Groupes des forces (dans l'ordre des forces), puis ceux des factions sans force qui manquent encore. */
export function groupesForces(c: Campagne): string[] {
  const groupes: string[] = [];
  for (const [, f] of Object.entries(c.forces).sort((a, b) => a[1].ordre - b[1].ordre)) {
    if (!groupes.includes(f.groupe)) groupes.push(f.groupe);
  }
  const orphelines = factionsSansForce(c);
  for (const g of GROUPES_DIRECTION) {
    if (!groupes.includes(g) && orphelines.some(([, d]) => d.groupe === g)) groupes.push(g);
  }
  return groupes;
}
