// Règles pures de la carte : projection, contrôle des territoires, vue des joueurs, recherche de lieux.
import type { CampArrondissement, Carte, Faction, Lieu, StatutTerritoire, TypeLieu } from "../types";
import geo from "../carte/paris-geo.json";

export interface Geo {
  W: number; H: number; lon0: number; lat1: number; k: number; s: number; seine: string;
  arr: Record<string, { d: string; nom: string }>;
  qu: Record<string, { d: string; nom: string; ar: number; cx: number; cy: number }>;
}

export const GEO: Geo = geo;

/** Longitude et latitude → position sur le plan (même formule que `toXY` de l'artefact). */
export function versXY(lon: number, lat: number): [number, number] {
  return [(lon - GEO.lon0) * GEO.k * GEO.s, (GEO.lat1 - lat) * GEO.s];
}

/** Position sur le plan → longitude et latitude (inverse exact de `versXY`). */
export function versLonLat(x: number, y: number): [lon: number, lat: number] {
  return [GEO.lon0 + x / (GEO.k * GEO.s), GEO.lat1 - y / GEO.s];
}

/** Le point est-il dans les bornes acceptées par le serveur (bornes incluses) ? */
export function dansBornes(lon: number, lat: number): boolean {
  return lon >= 2.15 && lon <= 2.55 && lat >= 48.78 && lat <= 48.95;
}

type Anneau = [number, number][];
let anneauxQuartiers: [string, Anneau[]][] | null = null;

/** Découpe un tracé (commandes absolues M, L, Z) en anneaux de points. */
export function anneaux(d: string): Anneau[] {
  const res: Anneau[] = [];
  let cur: Anneau = [];
  for (const [, cmd, args] of d.matchAll(/([MLZ])([^MLZ]*)/g)) {
    if (cmd.toUpperCase() === "Z") { if (cur.length) res.push(cur); cur = []; continue; }
    const nombres = args.match(/-?\d*\.?\d+(?:e[-+]?\d+)?/gi)?.map(Number) ?? [];
    if (cmd.toUpperCase() === "M") { if (cur.length) res.push(cur); cur = []; }
    for (let i = 0; i + 1 < nombres.length; i += 2) cur.push([nombres[i], nombres[i + 1]]);
  }
  if (cur.length) res.push(cur);
  return res;
}

/** Centre de gravité du premier anneau du tracé de l'arrondissement (milieu du plan si le tracé manque). */
export function centreArrondissement(n: string): [number, number] {
  const anneau = GEO.arr[n] ? anneaux(GEO.arr[n].d)[0] : undefined;
  if (!anneau?.length) return [GEO.W / 2, GEO.H / 2];
  let aire = 0, cx = 0, cy = 0;
  for (let i = 0, j = anneau.length - 1; i < anneau.length; j = i++) {
    const [xi, yi] = anneau[i], [xj, yj] = anneau[j];
    const v = xj * yi - xi * yj;
    aire += v; cx += (xj + xi) * v; cy += (yj + yi) * v;
  }
  if (aire === 0) return [anneau.reduce((t, p) => t + p[0], 0) / anneau.length, anneau.reduce((t, p) => t + p[1], 0) / anneau.length];
  return [cx / (3 * aire), cy / (3 * aire)];
}

/** Nom de camp → identifiant : minuscules, sans accents, tout autre signe en tiret. */
export const slugCamp = (nom: string): string =>
  nom.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** Test du rayon, règle pair-impair sur tous les anneaux. */
function contient(rings: Anneau[], x: number, y: number): boolean {
  let dedans = false;
  for (const r of rings) {
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i], [xj, yj] = r[j];
      if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedans = !dedans;
    }
  }
  return dedans;
}

/** Code du quartier dont le tracé contient le point (coordonnées du plan), sinon null. */
export function quartierEn(x: number, y: number): string | null {
  anneauxQuartiers ??= Object.entries(GEO.qu).map(([code, q]) => [code, anneaux(q.d)]);
  for (const [code, rings] of anneauxQuartiers) if (contient(rings, x, y)) return code;
  return null;
}

/** Contrôle du quartier, sinon celui de son arrondissement, sinon "". */
export function controleQuartier(k: Carte, code: string | number): string {
  const q = k.quartiers[String(code)];
  if (!q) return "";
  return q.controle || k.arrondissements[String(q.ar)]?.controle || "";
}

/** Ce que voient les joueurs (même filtre que `filtrer` de carte.mjs du module Foundry). */
export function vueJoueurs(k: Carte): Carte {
  const lieux: Record<string, Lieu> = {};
  for (const [id, l] of Object.entries(k.lieux ?? {})) {
    if (l.pj) lieux[id] = { nom: l.nom, type: l.type, faction: l.faction, lon: l.lon, lat: l.lat, arr: l.arr, texte: l.texte_joueurs ?? "" } as Lieu;
  }
  const arrondissements: Record<string, never> = {};
  for (const [n, a] of Object.entries(k.arrondissements ?? {})) arrondissements[n] = { controle: a.controle, titre: a.titre } as never;
  const quartiers: Record<string, never> = {};
  for (const [n, q] of Object.entries(k.quartiers ?? {})) quartiers[n] = { ar: q.ar, nom: q.nom, controle: q.controle } as never;
  return { version: k.version, maj: k.maj, lieux, factions: k.factions ?? {}, arrondissements, quartiers, camps: k.camps };
}

const NEUTRE: CampArrondissement = { camp: null, egalite: [], tranche: false };

/** Camp d'un arrondissement calculé par le serveur, sinon l'entrée neutre. */
export const campDe = (k: Carte | null, n: string | number): CampArrondissement => k?.camps?.[String(n)] ?? NEUTRE;

/** Numéros des arrondissements sans camp et à égalité (le MJ doit trancher), dans l'ordre. */
export function aTrancher(k: Carte | null): number[] {
  return Object.entries(k?.camps ?? {})
    .filter(([, c]) => c.camp === null && c.egalite.length > 0)
    .map(([n]) => Number(n))
    .sort((a, b) => a - b);
}

/** « 1er », « 2e », « 20e ». */
export const ordinal = (n: number): string => (n === 1 ? "1er" : `${n}e`);

/** Mot et lettre du repère de chaque type de lieu. */
export const TYPES_LIEU: Record<TypeLieu, [mot: string, lettre: string]> = {
  node: ["Node", "N"], siege: ["Siège", "S"], refuge: ["Refuge", "R"], usine: ["Usine", "U"],
  acces: ["Accès", "A"], porte: ["Porte du Conseil", "P"], evenement: ["Événement", "E"], autre: ["Autre", "•"],
};

/** Mot affiché de chaque statut connu d'un territoire (un autre texte s'affiche tel quel). */
export const STATUTS: Record<StatutTerritoire, string> = { a_definir: "À définir", en_discussion: "En discussion", valide: "Validé" };

const simple = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Lieux dont le nom ou un texte contient chaque mot de la requête (sans accents ni casse). */
export function chercherLieux(k: Carte, requete: string): [string, Lieu][] {
  const mots = simple(requete).split(/\s+/).filter(Boolean);
  return Object.entries(k.lieux).filter(([, l]) => {
    const texte = simple(`${l.nom} ${l.texte} ${l.texte_joueurs}`);
    return mots.every((m) => texte.includes(m));
  });
}

/** Les factions d'une carte dans l'ordre d'affichage commun (panneau Factions, liste « Contrôle ») : `ordre`, puis nom. */
export const factionsParOrdre = (k: Carte): [string, Faction][] =>
  Object.entries(k.factions ?? {}).sort((a, b) => (a[1].ordre ?? 99) - (b[1].ordre ?? 99) || a[1].nom.localeCompare(b[1].nom, "fr"));
