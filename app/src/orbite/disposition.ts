// Disposition des cartes de l'orbite. Tout se calcule à partir du nombre de plans `n` : aucun nombre de plans n'est supposé.

export interface Rect { x: number; y: number; l: number; h: number }

/** Taille d'une carte à l'accueil : 248 × 160, ou 248 × 124 quand la scène est basse. */
const CARTE = { l: 248, h: 160, hBasse: 124 };
/** Hauteur de scène sous laquelle les cartes sont basses (la classe `serre` masque alors leurs lignes de détail). */
export const SEUIL_SERRE = 640;
/** Au-delà de ce nombre de plans, les cartes de l'accueil rétrécissent. */
const PLANS_PLEINE_TAILLE = 8;
const LARGEUR_PLANCHER = 170;
/** Largeur en dessous de laquelle on réduit la hauteur des cartes plutôt que leur largeur. */
const LARGEUR_SERREE = 120;
/** Planchers absolus : une carte garde toujours une taille positive. */
const HAUTEUR_MIN = 60;
const LARGEUR_MIN = 60;
/** Jeu laissé entre deux cartes voisines. */
const JEU = 16;
/** Anneau du centre : taille maximale, minimale, et écart laissé jusqu'aux cartes. */
const COEUR_MAX = 470;
const COEUR_MIN = 260;
export const ECART_COEUR = 20;
/** Vue ouverte : largeur des bords, écart, hauteur des cartes réduites et haut du plan actif. */
const BORD = { min: 180, part: 0.17, max: 260 };
const ECART = 12;
const HAUTEUR_REDUITE = { min: 60, max: 170 };
const HAUT_ACTIF = 34;

/** Angle du centre de la carte `i` : demi-pas de décalage, donc aucune carte tout en haut ni tout en bas (n pair). */
export function angleCarte(i: number, n: number): number {
  return -Math.PI / 2 - Math.PI / n + (i * 2 * Math.PI) / n;
}

/** Taille et rayon de l'accueil : un seul calcul, partagé par `rayonAccueil` et `dispositionAccueil`. */
function geometrieAccueil(n: number, L: number, H: number): { r: number; l: number; h: number } {
  let l = n > PLANS_PLEINE_TAILLE ? (CARTE.l * PLANS_PLEINE_TAILLE) / n : CARTE.l;
  const h = H < SEUIL_SERRE ? CARTE.hBasse : CARTE.h;
  let S = 0, C = 0;
  for (let i = 0; i < n; i++) {
    S = Math.max(S, Math.abs(Math.sin(angleCarte(i, n))));
    C = Math.max(C, Math.abs(Math.cos(angleCarte(i, n))));
  }
  const rayon = (largeur: number) => Math.max(0, Math.min((H / 2 - h / 2) / S, (L / 2 - largeur / 2) / C));
  let r = rayon(l);
  const corde = 2 * Math.cos(Math.PI / 2 - Math.PI / n);
  if (l > corde * r - JEU) {
    l = Math.max(LARGEUR_PLANCHER, Math.floor(corde * r - JEU));
    r = rayon(l);
  }
  // Beaucoup de plans : deux voisines peuvent se chevaucher en hauteur sans que la corde le dise.
  // On réduit alors la largeur (sous le plancher si besoin) ; si elle tomberait sous LARGEUR_SERREE, on réduit la hauteur
  // (sauf si les voisines sont côte à côte : la hauteur ne les dégagerait pas).
  const paires = Array.from({ length: n }, (_, i) => {
    const a = angleCarte(i, n), b = angleCarte(i + 1, n);
    return { dx: r * Math.abs(Math.cos(b) - Math.cos(a)), dy: r * Math.abs(Math.sin(b) - Math.sin(a)) };
  });
  const gene = (p: { dy: number }) => n > 2 && p.dy < h + JEU;
  for (const p of paires) if (gene(p) && p.dx - JEU >= LARGEUR_SERREE) l = Math.min(l, Math.floor(p.dx - JEU));
  let hh = h;
  // Deux voisines presque à la même hauteur (dy faible) ne se dégagent pas en hauteur : la largeur cède alors, jusqu'à un minimum.
  for (const p of paires) {
    if (!gene(p) || p.dx - JEU >= LARGEUR_SERREE) continue;
    if (p.dy - JEU / 2 >= HAUTEUR_MIN) hh = Math.min(hh, Math.floor(p.dy - JEU / 2));
    else l = Math.max(LARGEUR_MIN, Math.min(l, Math.floor(p.dx - JEU)));
  }
  return { r, l, h: hh };
}

export function rayonAccueil(n: number, L: number, H: number): number {
  return geometrieAccueil(n, L, H).r;
}

/** Cartes sur un cercle autour du cœur, toutes à la même distance du centre. */
export function dispositionAccueil(n: number, L: number, H: number): Rect[] {
  const { r, l, h } = geometrieAccueil(n, L, H);
  return Array.from({ length: n }, (_, i) => {
    const a = angleCarte(i, n);
    return { x: L / 2 + r * Math.cos(a) - l / 2, y: H / 2 + r * Math.sin(a) - h / 2, l, h };
  });
}

/** Vrai si les cartes de l'accueil sont plus basses que la hauteur basse : elles passent alors en mode compact (`serre`). */
export function carteBasse(rects: Rect[]): boolean {
  return rects.some((r) => r.h < CARTE.hBasse);
}

/** Taille de l'anneau du centre : il reste à ECART_COEUR de la carte la plus proche, entre COEUR_MIN et COEUR_MAX. */
export function tailleCoeur(rects: Rect[], L: number, H: number): number {
  const cx = L / 2, cy = H / 2;
  let d = Infinity;
  for (const r of rects) {
    d = Math.min(d, Math.hypot(Math.max(r.x - cx, 0, cx - (r.x + r.l)), Math.max(r.y - cy, 0, cy - (r.y + r.h))));
  }
  return Math.max(COEUR_MIN, Math.min(COEUR_MAX, 2 * d - ECART_COEUR));
}

export function largeurBord(L: number): number {
  return Math.min(BORD.max, Math.max(BORD.min, L * BORD.part));
}

/** Plan actif au centre ; les autres en colonnes, ceil(k/2) à gauche et le reste à droite. */
export function dispositionOuverte(n: number, actif: number, L: number, H: number): Rect[] {
  const bord = largeurBord(L);
  const rects: Rect[] = new Array(n);
  const autres = Array.from({ length: n }, (_, i) => i).filter((i) => i !== actif);
  const gauche = autres.slice(0, Math.ceil(autres.length / 2));
  const droite = autres.slice(gauche.length);
  const colonne = (indices: number[], x: number) => {
    const m = indices.length;
    if (!m) return;
    const h = Math.min(HAUTEUR_REDUITE.max, Math.max(HAUTEUR_REDUITE.min, (H - ECART * (m - 1)) / m));
    indices.forEach((idx, j) => (rects[idx] = { x, y: j * (h + ECART), l: bord, h }));
  };
  colonne(gauche, 0);
  colonne(droite, L - bord);
  if (actif >= 0 && actif < n) {
    rects[actif] = { x: bord + ECART * 2, y: HAUT_ACTIF, l: Math.max(0, L - 2 * bord - ECART * 4), h: Math.max(0, H - HAUT_ACTIF) };
  }
  return rects;
}
