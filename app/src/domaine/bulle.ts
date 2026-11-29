export interface Boite { x: number; y: number; l: number; h: number }
export type Cote = "droite" | "gauche" | "dessous" | "dessus";
export const ECART_BULLE = 14; // entre l'ancre et la bulle (la flèche)

const COTES: Cote[] = ["droite", "gauche", "dessous", "dessus"];

const borner = (v: number, min: number, max: number) => Math.max(min, Math.min(v, max));

function aire(a: Boite, b: Boite): number {
  const l = Math.min(a.x + a.l, b.x + b.l) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return l > 0 && h > 0 ? l * h : 0;
}

/**
 * Position de la bulle de taille `taille` pour une ancre (pixels, repère de `ecran`).
 * L'ancre est d'abord ramenée dans `ecran` (bulle collée au bord si l'ancre sort de la vue).
 * Essaie droite, gauche, dessous, dessus : premier côté où la bulle tient dans `ecran` sans couvrir un obstacle. Une
 * ancre au-dessus (au-dessous, à gauche, à droite) de `ecran` essaie d'abord le côté qui lui fait face : dessous
 * (dessus, droite, gauche). Aucun ne convient : côté au moindre recouvrement, de préférence un côté qui tient sur son
 * axe principal. Puis la boîte est décalée pour rester dans `ecran`.
 * La hauteur rendue est min(taille.h, ecran.h) : au-delà, le contenu défile.
 */
export function placerBulle(ancre: [number, number], taille: { l: number; h: number }, ecran: Boite, obstacles: Boite[]): Boite & { cote: Cote } {
  const l = Math.min(taille.l, ecran.l);
  const h = Math.min(taille.h, ecran.h);
  const ax = borner(ancre[0], ecran.x, ecran.x + ecran.l);
  const ay = borner(ancre[1], ecran.y, ecran.y + ecran.h);
  const xMax = ecran.x + ecran.l - l;
  const yMax = ecran.y + ecran.h - h;

  // Boîte brute d'un côté : centrée sur l'ancre dans l'axe transverse, à ECART_BULLE dans l'axe principal.
  const brute = (cote: Cote): Boite => {
    if (cote === "droite") return { x: ax + ECART_BULLE, y: ay - h / 2, l, h };
    if (cote === "gauche") return { x: ax - ECART_BULLE - l, y: ay - h / 2, l, h };
    if (cote === "dessous") return { x: ax - l / 2, y: ay + ECART_BULLE, l, h };
    return { x: ax - l / 2, y: ay - ECART_BULLE - h, l, h };
  };
  // Seul l'axe principal compte pour « tenir » : l'axe transverse est rattrapé par le décalage.
  const tientPrincipal = (cote: Cote, b: Boite) =>
    cote === "droite" || cote === "gauche" ? b.x >= ecran.x && b.x <= xMax : b.y >= ecran.y && b.y <= yMax;
  const decaler = (b: Boite): Boite => ({ ...b, x: borner(b.x, ecran.x, xMax), y: borner(b.y, ecran.y, yMax) });
  const recouvrement = (b: Boite) => obstacles.reduce((s, o) => s + aire(b, o), 0);

  // Ancre ramenée dans l'écran (bulle des factions sous la barre, point sorti de la vue) : le côté qui lui fait face d'abord.
  const face: Cote | null = ancre[1] < ecran.y ? "dessous" : ancre[1] > ecran.y + ecran.h ? "dessus"
    : ancre[0] < ecran.x ? "droite" : ancre[0] > ecran.x + ecran.l ? "gauche" : null;
  const ordre = face ? [face, ...COTES.filter((c) => c !== face)] : COTES;

  let meilleur: { cote: Cote; boite: Boite; perte: number; tient: boolean } | null = null;
  for (const cote of ordre) {
    const b = brute(cote);
    const decalee = decaler(b);
    const perte = recouvrement(decalee);
    const tient = tientPrincipal(cote, b);
    if (tient && perte === 0) return { ...decalee, cote };
    if (!meilleur || perte < meilleur.perte || (perte === meilleur.perte && tient && !meilleur.tient)) meilleur = { cote, boite: decalee, perte, tient };
  }
  // Aucun côté libre : le moindre recouvrement ; à égalité, un côté qui tient sur son axe principal, puis l'ordre.
  return { ...meilleur!.boite, cote: meilleur!.cote };
}
