// Scène de Paris pour le relief 3D : données pures, sans three.js ni DOM.
import type { Carte } from "../types";
import { anneaux, controleQuartier, dansBornes, GEO, versXY } from "../domaine/carte";

/** Point en coordonnées du plan `GEO`. */
export type Point = [x: number, y: number];

export interface ZoneRelief {
  code: string;
  anneaux: Point[][];
  /** null = neutre */
  couleur: string | null;
  /** 16 si contrôlé, 7 sinon */
  hauteur: number;
}
export interface LieuRelief { id: string; nom: string; x: number; y: number }
export interface SceneParis { quartiers: ZoneRelief[]; contours: Point[][]; seine: Point[]; lieux: LieuRelief[] }

const HAUT_CONTROLE = 16;
const HAUT_NEUTRE = 7;

/**
 * Relief de Paris : un quartier par entrée de `GEO.qu`, teinté par sa faction (la hauteur porte l'information,
 * pas la couleur seule). `"reveles"` garde les lieux `pj`, `"tous"` garde tous les lieux (aperçu joueurs), `"aucun"` n'en garde aucun (centre de l'accueil).
 */
export function construireScene(k: Carte | null, lieux: "reveles" | "tous" | "aucun"): SceneParis {
  const quartiers = Object.entries(GEO.qu).map(([code, q]): ZoneRelief => {
    const couleur = k ? k.factions[controleQuartier(k, code)]?.couleur ?? null : null;
    return { code, anneaux: anneaux(q.d), couleur, hauteur: couleur ? HAUT_CONTROLE : HAUT_NEUTRE };
  });
  // Un anneau par arrondissement dans le tracé fourni.
  const contours = Object.values(GEO.arr).map((a) => anneaux(a.d)[0] ?? []);
  const seine = anneaux(GEO.seine).flat();
  const places: LieuRelief[] = [];
  for (const [id, l] of Object.entries(k?.lieux ?? {})) {
    if (lieux === "aucun" || (lieux === "reveles" && !l.pj)) continue;
    if (!Number.isFinite(l.lon) || !Number.isFinite(l.lat) || !dansBornes(l.lon, l.lat)) continue;
    const [x, y] = versXY(l.lon, l.lat);
    places.push({ id, nom: l.nom, x, y });
  }
  return { quartiers, contours, seine, lieux: places };
}

export interface Boite { x: number; y: number; l: number; h: number }

/** Glouton dans l'ordre reçu : une boîte qui chevauche (marge comprise) une boîte gardée est masquée. */
export function etiquettesVisibles(boites: Boite[], marge = 4): boolean[] {
  const gardees: Boite[] = [];
  return boites.map((b) => {
    const gene = gardees.some((g) =>
      b.x < g.x + g.l + marge && g.x < b.x + b.l + marge && b.y < g.y + g.h + marge && g.y < b.y + b.h + marge);
    if (!gene) gardees.push(b);
    return !gene;
  });
}
