// Disposition des cartes de l'orbite. Tout se calcule à partir du nombre de plans `n` : aucun nombre de plans n'est supposé.

export interface Rect { x: number; y: number; l: number; h: number }

/** Taille d'une carte à l'accueil (prototype : 250 × 135). */
const CARTE = { l: 250, h: 135 };
/** Au-delà de ce nombre de plans, les cartes de l'accueil rétrécissent. */
const PLANS_PLEINE_TAILLE = 8;
const CARTE_MIN = { l: 150, h: 90 };
/** Rayon horizontal maximal de l'ellipse de l'accueil (pas de plafond vertical : les cartes vont jusqu'aux bords). */
const RAYON_MAX = { x: 440 };
/** Anneau du centre : taille maximale, minimale, et écart laissé jusqu'aux cartes. */
const COEUR_MAX = 470;
const COEUR_MIN = 260;
const ECART_COEUR = 26;
const MARGE = 10;
/** Vue ouverte : largeur des bords, écart, hauteur des cartes réduites et haut du plan actif. */
const BORD = { min: 180, part: 0.17, max: 260 };
const ECART = 12;
const HAUTEUR_REDUITE = { min: 60, max: 170 };
const HAUT_ACTIF = 34;

export function tailleCarte(n: number): { l: number; h: number } {
  const f = n > PLANS_PLEINE_TAILLE ? PLANS_PLEINE_TAILLE / n : 1;
  return { l: Math.max(CARTE_MIN.l, CARTE.l * f), h: Math.max(CARTE_MIN.h, CARTE.h * f) };
}

/** Cartes sur une ellipse, la première en haut, dans le sens horaire. */
export function dispositionAccueil(n: number, L: number, H: number): Rect[] {
  const { l, h } = tailleCarte(n);
  const rx = Math.max(0, Math.min(L / 2 - l / 2 - MARGE, RAYON_MAX.x));
  const ry = Math.max(0, H / 2 - h / 2 - MARGE);
  return Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return { x: L / 2 + rx * Math.cos(a) - l / 2, y: H / 2 + ry * Math.sin(a) - h / 2, l, h };
  });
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
