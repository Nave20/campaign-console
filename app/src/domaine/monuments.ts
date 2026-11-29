// Monuments réels de Paris, pictogrammes et repères par arrondissement (géographie, pas des données de campagne).
import type { Carte } from "../types";
import { versXY } from "./carte";

export type TypeMonument = "eglise" | "tour" | "arc" | "dome" | "musee" | "gare" | "cimetiere" | "colonne" | "parc";
export interface Monument { nom: string; type: TypeMonument; x: number; y: number } // x, y : versXY(lon, lat)

const BRUTS: [string, TypeMonument, number, number][] = [
  ["Notre-Dame", "eglise", 2.3499, 48.8530],
  ["Sacré-Cœur", "eglise", 2.3431, 48.8865],
  ["Saint-Sulpice", "eglise", 2.3348, 48.8510],
  ["La Madeleine", "eglise", 2.3245, 48.8700],
  ["Tour Eiffel", "tour", 2.2945, 48.8584],
  ["Arc de Triomphe", "arc", 2.2950, 48.8738],
  ["Panthéon", "dome", 2.3464, 48.8462],
  ["Invalides", "dome", 2.3125, 48.8550],
  ["Opéra Garnier", "musee", 2.3316, 48.8720],
  ["Louvre", "musee", 2.3376, 48.8606],
  ["Musée d'Orsay", "musee", 2.3266, 48.8600],
  ["Centre Pompidou", "musee", 2.3522, 48.8606],
  ["Gare du Nord", "gare", 2.3553, 48.8809],
  ["Gare de l'Est", "gare", 2.3590, 48.8768],
  ["Gare Saint-Lazare", "gare", 2.3250, 48.8763],
  ["Gare de Lyon", "gare", 2.3735, 48.8443],
  ["Gare d'Austerlitz", "gare", 2.3655, 48.8420],
  ["Gare Montparnasse", "gare", 2.3200, 48.8405],
  ["Père-Lachaise", "cimetiere", 2.3933, 48.8614],
  ["Cimetière de Montmartre", "cimetiere", 2.3315, 48.8873],
  ["Cimetière du Montparnasse", "cimetiere", 2.3266, 48.8380],
  ["Bastille", "colonne", 2.3691, 48.8532],
  ["Concorde (obélisque)", "colonne", 2.3212, 48.8656],
  ["Jardin du Luxembourg", "parc", 2.3372, 48.8462],
  ["Buttes-Chaumont", "parc", 2.3828, 48.8809],
];

export const MONUMENTS: Monument[] = BRUTS.map(([nom, type, lon, lat]) => {
  const [x, y] = versXY(lon, lat);
  return { nom, type, x, y };
});

export const TYPES_MONUMENT: Record<TypeMonument, string> = {
  eglise: "Église", tour: "Tour", arc: "Arc", dome: "Monument", musee: "Musée", gare: "Gare",
  cimetiere: "Cimetière", colonne: "Colonne, obélisque", parc: "Jardin",
};

/** Balisage SVG des pictogrammes (`class="pl"` : forme pleine ; sinon forme en trait). */
export const GLYPHES: Record<TypeMonument, string> = {
  eglise: '<path d="M-4,5.5V0L0,-2.5L4,0V5.5Z"/><path d="M0,-2.5V-6.5M-1.8,-5H1.8"/>',
  tour: '<path d="M-4.5,5.5L0,-6.5L4.5,5.5"/><path d="M-2.8,1H2.8M-1.6,-2.5H1.6"/><path d="M-1.8,5.5A1.8,1.8 0 0 1 1.8,5.5"/>',
  arc: '<path class="pl" d="M-5,5.5V-4.5H5V5.5H2V1.5A2,2 0 0 0 -2,1.5V5.5Z"/>',
  dome: '<path d="M-5,5.5H5M-4,5.5V1H4V5.5M-3.5,1A3.5,3.5 0 0 1 3.5,1M0,-2.5V-5.5"/>',
  musee: '<path d="M-5.5,-1.5L0,-5.5L5.5,-1.5Z"/><path d="M-3.8,-0.5V4M-1.3,-0.5V4M1.3,-0.5V4M3.8,-0.5V4M-5.5,5.5H5.5"/>',
  gare: '<circle r="5"/><path d="M0,0V-3.2M0,0L2.3,1.3"/>',
  cimetiere: '<path d="M-3.5,5.5V-1.5A3.5,3.5 0 0 1 3.5,-1.5V5.5Z"/><path d="M0,-2.5V3M-1.7,-0.8H1.7"/>',
  colonne: '<path class="pl" d="M-1.4,4.5L-0.9,-4L0,-6.5L0.9,-4L1.4,4.5Z"/><path d="M-4,5.5H4"/>',
  parc: '<path d="M0,5.5V1"/><path class="pl" d="M0,-6C-3.8,-6 -5,-1.5 -3,1H3C5,-1.5 3.8,-6 0,-6Z"/>',
};

/** Repères réels par arrondissement. */
export const REPERES_ARR: Record<number, string[]> = {
  1: ["Louvre, Tuileries, Palais-Royal", "Les Halles", "Pont-Neuf, Conciergerie, Sainte-Chapelle (ouest de la Cité)"],
  2: ["Palais Brongniart (Bourse)", "Passages couverts", "BnF Richelieu"],
  3: ["Haut-Marais", "Musée des Arts et Métiers (pendule de Foucault)", "Carreau du Temple (ancienne tour des Templiers)"],
  4: ["Notre-Dame et île de la Cité (est)", "Île Saint-Louis, Hôtel de Ville", "Tour Saint-Jacques (Nicolas Flamel)", "Marais, place des Vosges, Hôtel-Dieu"],
  5: ["Montagne Sainte-Geneviève, Panthéon", "Sorbonne, Quartier latin", "Arènes de Lutèce, musée de Cluny", "Jardin des Plantes"],
  6: ["Jardin du Luxembourg (Sénat)", "Saint-Germain-des-Prés", "Saint-Sulpice (gnomon)"],
  7: ["Tour Eiffel, Champ-de-Mars", "Invalides", "Assemblée nationale, musée d'Orsay"],
  8: ["Champs-Élysées, Arc de Triomphe", "Élysée", "Concorde, Madeleine"],
  9: ["Opéra Garnier (lac souterrain)", "Pigalle", "Hôtel Drouot (enchères)"],
  10: ["Gare du Nord, gare de l'Est", "Canal Saint-Martin", "Porte Saint-Denis"],
  11: ["Bastille (nord)", "Oberkampf", "Cirque d'Hiver"],
  12: ["Bercy, gare de Lyon", "Bois de Vincennes", "Opéra Bastille, Coulée verte"],
  13: ["Quartier asiatique (Olympiades)", "BnF François-Mitterrand", "Pitié-Salpêtrière", "Butte-aux-Cailles"],
  14: ["Catacombes (Denfert-Rochereau)", "Montparnasse, cimetière", "Observatoire"],
  15: ["Tour Montparnasse", "Institut Pasteur", "Île aux Cygnes, parc André-Citroën"],
  16: ["Trocadéro, Palais de Tokyo", "Bois de Boulogne", "Passy"],
  17: ["Batignolles (Palais de Justice)", "Porte Maillot", "Parc Monceau (limite)"],
  18: ["Montmartre, Sacré-Cœur", "Château-Rouge, Goutte d'Or", "Clignancourt (puces de Saint-Ouen juste au nord)", "Anciennes carrières de gypse, cimetière de Montmartre"],
  19: ["Buttes-Chaumont", "La Villette, Cité des sciences", "Bassin de la Villette"],
  20: ["Père-Lachaise", "Belleville, Ménilmontant", "Rue du Capitaine-Marchal"],
};

/** Distance (unités du plan) en dessous de laquelle un lieu se fond dans un monument. */
export const RAYON_FUSION = 8;

/** Lieu → indice du monument où il se fond : distance < RAYON_FUSION, type ≠ "porte", le plus proche gagne ; un monument ne prend qu'un lieu (ordre des clés de k.lieux). */
export function fusions(k: Carte): Map<string, number> {
  const res = new Map<string, number>();
  const pris = new Set<number>();
  for (const [id, l] of Object.entries(k.lieux ?? {})) {
    if (l.type === "porte") continue;
    const [x, y] = versXY(l.lon, l.lat);
    let meilleur = -1, dMin = RAYON_FUSION;
    MONUMENTS.forEach((m, i) => {
      const d = Math.hypot(m.x - x, m.y - y);
      if (d < dMin) { dMin = d; meilleur = i; }
    });
    if (meilleur >= 0 && !pris.has(meilleur)) { pris.add(meilleur); res.set(id, meilleur); }
  }
  return res;
}
