// Couches de lecture de la carte (reprises de la v1) : numéros d'arrondissement, royaume du Conseil, monuments réels,
// lieux et légende. Balisage seulement, sans état ni événement. Chaque couche reçoit la carte affichée : en aperçu,
// vueJoueurs(k), si bien qu'un lieu caché n'y apparaît jamais. Les groupes `data-pos` gardent une taille constante
// à l'écran (appliquerVue de carte.ts).
import { centreArrondissement, GEO, TYPES_LIEU, versXY } from "../domaine/carte";
import { legende } from "../domaine/legende";
import { fusions, GLYPHES, MONUMENTS, TYPES_MONUMENT } from "../domaine/monuments";
import { ellipseRoyaume, ID_ROYAUME } from "../domaine/royaume";
import { esc } from "../outils";
import type { Carte, Faction, Lieu } from "../types";

/** Couleur d'un territoire ou d'un lieu sans faction. */
export const NEUTRE = "var(--bloque)";
const pos = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
export const nomFaction = (fs: Record<string, Faction>, id: string) => (id ? (fs[id]?.nom ?? id) : "sans faction");
const couleur = (k: Carte, f: string) => {
  const fa = k.factions?.[f];
  return fa ? esc(fa.couleur) : NEUTRE;
};
const classeSel = (sel: string, c: string) => (sel !== "" && sel === c ? " sel" : "");
/** Libellé d'un lieu pour les lecteurs d'écran ; en aperçu, tout lieu affiché est révélé (la vue des joueurs n'a pas `pj`). */
const libelleLieu = (k: Carte, l: Lieu, apercu: boolean) =>
  `${l.nom}, ${(TYPES_LIEU[l.type] ?? TYPES_LIEU.autre)[0]}, ${nomFaction(k.factions ?? {}, l.faction)}, ${apercu || l.pj !== false ? "révélé" : "caché"}`;

/** Arche des portes du Conseil et son halo (un tracé, pas un cercle). */
const ARCHE = "M-6,7V-1A6,6 0 0 1 6,-1V7H3V0A3,3 0 0 0 -3,0V7Z";
const HALO = "M-12,0A12,12 0 1 0 12,0A12,12 0 1 0 -12,0";

/** Gros numéro au centre de chaque arrondissement ; un clic ouvre la fiche de l'arrondissement. */
export function coucheNumeros(): string {
  return Object.keys(GEO.arr).map((n) => {
    const [x, y] = centreArrondissement(n);
    // cliquable à la souris (ouvre l'arrondissement) ; au clavier, le contour de l'arrondissement fait la même chose
    return `<g class="num-arr" data-pos="${pos(x, y)}" data-sel="arr:${esc(n)}" aria-hidden="true"><text class="num" text-anchor="middle" dy="0.35em">${esc(n)}</text></g>`;
  }).join("");
}

/** Ellipse du royaume du Conseil, qui remplace le repère du siège ; "" sans siège dans la carte affichée. */
export function coucheRoyaume(k: Carte, sel: string): string {
  const e = ellipseRoyaume(k);
  const siege = k.lieux?.[ID_ROYAUME];
  if (!e || !siege) return "";
  const c = `lieu:${ID_ROYAUME}`;
  return `<g class="royaume-zone${classeSel(sel, c)}" data-sel="${c}" role="button" tabindex="0" aria-label="${esc(`${siege.nom}, royaume du Conseil`)}">
    <ellipse class="prise" cx="${e.cx.toFixed(1)}" cy="${e.cy.toFixed(1)}" rx="${e.rx.toFixed(1)}" ry="${e.ry.toFixed(1)}"/>
    <ellipse class="bord" cx="${e.cx.toFixed(1)}" cy="${e.cy.toFixed(1)}" rx="${e.rx.toFixed(1)}" ry="${e.ry.toFixed(1)}"/>
  </g>`;
}

/** Nom du royaume sur le bord haut de l'ellipse, dans une couche à lui rendue en dernier (lisible, sans clic). */
export function coucheTitreRoyaume(k: Carte): string {
  const e = ellipseRoyaume(k);
  const siege = k.lieux?.[ID_ROYAUME];
  if (!e || !siege) return "";
  return `<g data-pos="${pos(e.cx, e.cy - e.ry)}" aria-hidden="true"><text class="royaume-nom" text-anchor="middle" dy="-6">${esc(siege.nom)}</text></g>`;
}

/** La Défense (v1) : hors de Paris, bastion technocrate ; la zone suit le lieu `la-defense` (révélé ou non). */
export const ID_DEFENSE = "la-defense";
const POLY_DEFENSE: [lon: number, lat: number][] = [
  [2.2232, 48.8958], [2.2335, 48.8978], [2.2512, 48.8932], [2.2498, 48.8866], [2.23, 48.8858], [2.2228, 48.89],
];
const CENTRE_DEFENSE: [lon: number, lat: number] = [2.2368, 48.8915];

/** Polygone pointillé de La Défense, teinté de la faction du lieu ; "" sans le lieu dans la carte affichée. */
export function coucheDefense(k: Carte, sel: string): string {
  const l = k.lieux?.[ID_DEFENSE];
  if (!l) return "";
  const c = `lieu:${ID_DEFENSE}`;
  const d = `M${POLY_DEFENSE.map(([lo, la]) => versXY(lo, la).map((v) => v.toFixed(1)).join(",")).join("L")}Z`;
  return `<g class="defense-zone${classeSel(sel, c)}" data-sel="${c}" role="button" tabindex="0" aria-label="${esc(`${l.nom}, La Défense, bastion technocrate`)}">
    <path d="${d}" style="--c:${couleur(k, l.faction)}"/>
  </g>`;
}

/** Titre « LA DÉFENSE » et sous-titre, dans la couche des titres (lisibles, sans clic). */
export function coucheTitreDefense(k: Carte): string {
  if (!k.lieux?.[ID_DEFENSE]) return "";
  const [x, y] = versXY(...CENTRE_DEFENSE);
  return `<g data-pos="${pos(x, y)}" aria-hidden="true"><text class="defense-nom" text-anchor="middle" dy="-4">LA DÉFENSE</text><text class="defense-sous" text-anchor="middle" dy="10">bastion technocrate</text></g>`;
}

/** Les 25 monuments réels ; un lieu fondu dans un monument le rend cliquable (il ouvre la fiche du lieu). */
export function coucheMonuments(k: Carte, sel: string, apercu = false): string {
  const lies = new Map<number, string>();
  for (const [id, i] of fusions(k)) lies.set(i, id);
  return MONUMENTS.map((m, i) => {
    const id = lies.get(i);
    const l = id !== undefined ? k.lieux[id] : undefined;
    const dessin = `<circle class="disque" r="9"/><g class="glyphe">${GLYPHES[m.type]}</g>`;
    if (id === undefined || !l) {
      return `<g class="monument" data-pos="${pos(m.x, m.y)}" role="img" aria-label="${esc(`${m.nom}, ${TYPES_MONUMENT[m.type]}`)}">${dessin}<text class="etiquette" text-anchor="middle" dy="21">${esc(m.nom)}</text></g>`;
    }
    const c = `lieu:${id}`;
    // la couleur de la faction passe par une variable : la règle CSS du disque l'emporterait sur un attribut stroke
    return `<g class="monument lie${classeSel(sel, c)}" style="--c:${couleur(k, l.faction)}" data-pos="${pos(m.x, m.y)}" data-sel="${esc(c)}" role="button" tabindex="0" aria-label="${esc(`${libelleLieu(k, l, apercu)}, ${m.nom}`)}">${dessin}<text class="etiquette" text-anchor="middle" dy="21">${esc(l.nom)}</text></g>`;
  }).join("");
}

/**
 * Lieux de campagne : pastille à la lettre du type, arche pour une porte. Les lieux fondus dans un monument et le
 * siège du Conseil quand le royaume est dessiné n'y sont pas. `apercu` : la carte est la vue des joueurs.
 * `fondre` à faux (repères masqués, aucun monument dessiné) : les lieux fondus redeviennent des pastilles.
 */
export function coucheLieux(k: Carte, sel: string, apercu: boolean, fondre = true): string {
  const fondus = fondre ? fusions(k) : new Map<string, number>();
  const royaume = ellipseRoyaume(k) !== null;
  return Object.entries(k.lieux ?? {}).filter(([id]) => !fondus.has(id) && !(royaume && id === ID_ROYAUME)).map(([id, l]) => {
    const [, lettre] = TYPES_LIEU[l.type] ?? TYPES_LIEU.autre;
    const [x, y] = versXY(l.lon, l.lat);
    const c = `lieu:${id}`;
    const dessin = l.type === "porte"
      ? `<path class="halo" d="${HALO}"/><path class="porte" d="${ARCHE}"/>`
      : `<circle class="pastille-lieu" r="9" fill="${couleur(k, l.faction)}"/><text class="lettre" text-anchor="middle" dy="0.35em" aria-hidden="true">${esc(lettre)}</text>`;
    return `<g class="lieu${classeSel(sel, c)}" data-pos="${pos(x, y)}" data-sel="${esc(c)}" role="button" tabindex="0" aria-label="${esc(libelleLieu(k, l, apercu))}">${dessin}<text class="etiquette" text-anchor="middle" dy="${l.type === "porte" ? 24 : 21}">${esc(l.nom)}</text></g>`;
  }).join("");
}

/** Légende : factions présentes sur la carte affichée, par groupe repliable, puis « À définir », porte et repères. */
export function legendeHtml(k: Carte, replies: Set<string>, reperesVisibles: boolean): string {
  const groupes = legende(k).map(({ groupe, factions }) => {
    const replie = replies.has(groupe);
    const items = replie ? "" : `<ul>${factions.map(([, f]) =>
      `<li><i class="pastille-faction${f.motif === "hachures" ? " hachures" : ""}" style="--c:${esc(f.couleur)}"></i>${esc(f.nom)}</li>`).join("")}</ul>`;
    return `<section><button type="button" class="legende-titre" data-groupe="${esc(groupe)}" aria-expanded="${!replie}">${esc(groupe)}</button>${items}</section>`;
  }).join("");
  const mini = (contenu: string) => `<svg class="mini" viewBox="-12 -12 24 24" aria-hidden="true">${contenu}</svg>`;
  return `${groupes}<ul class="legende-fin">
    <li><i class="pastille-faction a-definir"></i>À définir</li>
    <li>${mini(`<path class="porte" d="${ARCHE}"/>`)}Porte du Conseil</li>
    ${reperesVisibles ? `<li>${mini(`<circle class="disque" r="9"/><g class="glyphe">${GLYPHES.eglise}</g>`)}Repères réels</li>` : ""}
  </ul>`;
}
