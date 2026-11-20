// Règles pures de la carte : projection, contrôle des territoires, vue des joueurs, recherche de lieux.
import type { Carte, Lieu, TypeLieu } from "../types";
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
  return { version: k.version, maj: k.maj, lieux, factions: k.factions ?? {}, arrondissements, quartiers };
}

/** Mot et lettre du repère de chaque type de lieu. */
export const TYPES_LIEU: Record<TypeLieu, [mot: string, lettre: string]> = {
  node: ["Node", "N"], siege: ["Siège", "S"], refuge: ["Refuge", "R"], usine: ["Usine", "U"],
  acces: ["Accès", "A"], porte: ["Porte du Conseil", "P"], evenement: ["Événement", "E"], autre: ["Autre", "•"],
};

const simple = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Lieux dont le nom ou un texte contient chaque mot de la requête (sans accents ni casse). */
export function chercherLieux(k: Carte, requete: string): [string, Lieu][] {
  const mots = simple(requete).split(/\s+/).filter(Boolean);
  return Object.entries(k.lieux).filter(([, l]) => {
    const texte = simple(`${l.nom} ${l.texte} ${l.texte_joueurs}`);
    return mots.every((m) => texte.includes(m));
  });
}
