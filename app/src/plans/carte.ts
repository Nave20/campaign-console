// Plan Carte ouvert, en plein écran : plan SVG de Paris (80 quartiers, 20 arrondissements) et ses couches de lecture
// (carte-couches.ts), avec en flottant la barre d'outils, les messages, la légende, le zoom et la bulle : une fiche
// ancrée près de l'élément choisi, en lecture, que « Modifier » passe en formulaire (carte-edition.ts). Zoom et
// déplacement, « Aperçu joueurs » et « Montrer aux joueurs », pose d'un lieu à la souris ou au clavier. En aperçu, tout
// (couches, couleurs, légende, bulle, recherche) est rendu à partir de vueJoueurs(k) : un lieu caché et les textes du
// MJ n'atteignent jamais le DOM.
import { aBrouillon, panneauElement, libererPanneau, fermerEdition, NOUVEAU, type Cible, type ContexteEdition } from "./carte-edition";
import { panneauFactions, libererFactions, fermerFactions } from "./carte-factions";
import { coucheDefense, coucheLieux, coucheMonuments, coucheNumeros, coucheRoyaume, coucheTitreDefense, coucheTitreRoyaume, legendeHtml, NEUTRE, nomFaction } from "./carte-couches";
import { defautApi, ErreurServeur, type Api, type CibleMontrer } from "../api";
import { placerBulle, type Boite } from "../domaine/bulle";
import { aTrancher, campDe, centreArrondissement, chercherLieux, controleQuartier, dansBornes, GEO, ordinal, quartierEn, STATUTS, TYPES_LIEU, versLonLat, versXY, vueJoueurs } from "../domaine/carte";
import { REPERES_ARR } from "../domaine/monuments";
import { ellipseRoyaume, ID_ROYAUME } from "../domaine/royaume";
import type { Magasin } from "../magasin";
import { cleFocus, esc, estChamp, rendreFocus } from "../outils";
import type { Carte, Faction, Lieu } from "../types";
import "./carte.css";

export type Selection = { type: "arr"; n: number } | { type: "qu"; code: string } | { type: "lieu"; id: string } | { type: "factions" } | null;
export interface Vue { x: number; y: number; w: number; h: number }
/**
 * État interne du plan (lu par les tests via `etatsCarte`). `edition` : la bulle montre le formulaire plutôt que la
 * lecture. `ancre` : point du plan (unités de carte) près duquel la bulle se place, null quand elle est fermée.
 */
export interface EtatCarte { selection: Selection; apercu: boolean; vue: Vue; edition: boolean; ancre: [x: number, y: number] | null }
/** Contexte de rendu du panneau d'un lieu : `src` est la carte affichée (vue des joueurs en aperçu). */
export interface ContexteLieu { id: string; lieu: Lieu; src: Carte; apercu: boolean; factions: Record<string, Faction> }

export const etatsCarte = new WeakMap<HTMLElement, EtatCarte>();

const ZOOM_MAX = 12;
const SEUIL_GLISSE = 4;
const MARGE_BULLE = 12; // entre la bulle et le bord de .carte-paris
const ECART_HAUT = 6; // entre le haut flottant (barre et messages) et la bulle
const VIDE: Carte = { version: 0, maj: "", lieux: {}, factions: {}, arrondissements: {}, quartiers: {} };

/** Les étiquettes des lieux et des monuments s'affichent en permanence quand la vue est plus étroite que ce seuil. */
const SEUIL_ETIQUETTES = GEO.W / 2.5;
/** Vue la plus large : Paris avec une marge, assez pour La Défense (à l'ouest, hors du plan) et son titre ; mêmes proportions que le plan. */
const MARGE_CADRE = 60;
export const CADRE: Vue = (() => {
  const w = GEO.W + 2 * MARGE_CADRE, h = w * (GEO.H / GEO.W);
  return { x: -MARGE_CADRE, y: -(h - GEO.H) / 2, w, h };
})();
const CLE_REPERES = "carte-reperes";
const CLE_REPLIES = "carte-legende-replies";

/** localStorage peut manquer ou refuser (navigation privée, données bloquées) : repli silencieux. */
function lireStockage(cle: string): string | null {
  try {
    return localStorage.getItem(cle);
  } catch {
    return null;
  }
}
function ecrireStockage(cle: string, valeur: string): void {
  try {
    localStorage.setItem(cle, valeur);
  } catch {
    // préférence non mémorisée
  }
}
function lireReplies(): Set<string> {
  try {
    const v: unknown = JSON.parse(lireStockage(CLE_REPLIES) ?? "[]");
    return new Set(Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
  } catch {
    return new Set();
  }
}

const HORS_PARIS = "Hors de Paris : pose impossible ici.";
const MSG_POSE = "Clique sur la carte pour poser le lieu (Entrée : au centre de la vue, Échap : annuler).";

/** Pixels par unité de carte pour la vue courante (la vue tient entière dans le SVG) ; sans taille (jsdom), celle de la carte pleine. */
export function echelle(svg: SVGSVGElement, vue: Vue): number {
  const r = svg.getBoundingClientRect();
  return r.width && r.height ? Math.min(r.width / vue.w, r.height / vue.h) : GEO.W / vue.w;
}

/**
 * Point de l'écran → coordonnées du plan, pour la vue courante (`preserveAspectRatio="xMidYMid meet"` : la vue est
 * centrée dans le rectangle du SVG). Le point n'est pas borné.
 */
export function pointCarte(svg: SVGSVGElement, vue: Vue, clientX: number, clientY: number): [x: number, y: number] {
  const r = svg.getBoundingClientRect();
  if (!r.width || !r.height) return [vue.x + vue.w / 2, vue.y + vue.h / 2];
  const e = echelle(svg, vue);
  const ox = (r.width - vue.w * e) / 2;
  const oy = (r.height - vue.h * e) / 2;
  return [vue.x + (clientX - r.left - ox) / e, vue.y + (clientY - r.top - oy) / e];
}

const motStatut = (s: string) => (STATUTS as Record<string, string>)[s] ?? s;
const cle = (s: Selection) => (!s ? "" : s.type === "arr" ? `arr:${s.n}` : s.type === "qu" ? `qu:${s.code}` : s.type === "lieu" ? `lieu:${s.id}` : "factions");

function lire(c: string): Selection {
  const i = c.indexOf(":");
  const t = i < 0 ? c : c.slice(0, i);
  const v = c.slice(i + 1);
  if (t === "arr" && GEO.arr[v]) return { type: "arr", n: Number(v) };
  if (t === "qu" && GEO.qu[v]) return { type: "qu", code: v };
  if (t === "lieu" && v) return { type: "lieu", id: v };
  return c === "factions" ? { type: "factions" } : null;
}

const bouton = (sel: string, texte: string) => `<button type="button" class="lien" data-sel="${esc(sel)}">${esc(texte)}</button>`;

/**
 * Fiche d'un lieu en lecture (le formulaire, après « Modifier », vient de carte-edition.ts). Hors aperçu, un lieu
 * révélé porte « Montrer aux joueurs ».
 */
export const rendus = {
  lieu({ id, lieu: l, apercu, factions }: ContexteLieu): string {
    const t = TYPES_LIEU[l.type] ?? TYPES_LIEU.autre;
    if (apercu) return `<h3>${esc(l.nom)}</h3><p class="doux">${esc(t[0])}, ${esc(nomFaction(factions, l.faction))}</p>${l.texte ? `<p>${esc(l.texte)}</p>` : ""}`;
    return `<h3>${esc(l.nom)}</h3>
      <dl><dt>Type</dt><dd>${esc(t[0])}</dd><dt>Arrondissement</dt><dd>${l.arr ? bouton(`arr:${l.arr}`, `${l.arr}`) : "Hors de Paris"}</dd>
      <dt>Faction</dt><dd>${esc(nomFaction(factions, l.faction))}</dd><dt>Joueurs</dt><dd>${l.pj ? "Révélé aux joueurs" : "Caché aux joueurs"}</dd></dl>
      <h4>Description du MJ</h4><p>${l.texte ? esc(l.texte) : '<span class="doux">Aucune description.</span>'}</p>
      <h4>Texte pour les joueurs</h4><p>${l.texte_joueurs ? esc(l.texte_joueurs) : '<span class="doux">Aucun texte.</span>'}</p>
      ${l.pj ? `<p><button type="button" class="petit" data-montrer-lieu="${esc(id)}">Montrer aux joueurs</button></p>` : ""}`;
  },
};

export function ouvrirCarte(zone: HTMLElement, m: Magasin, api: Api = defautApi): () => void {
  const pleine: Vue = { ...CADRE };
  const etat: EtatCarte = { selection: null, apercu: false, vue: { ...pleine }, edition: false, ancre: null };
  etatsCarte.set(zone, etat);
  let version: number | null | undefined;
  let requete = "";
  let minuteur: ReturnType<typeof setTimeout> | undefined;
  let finGlisse: (() => void) | null = null;
  let glisse = false;
  let ferme = false;
  let creation = false; // une création de lieu est en cours d'envoi
  let pose = false; // mode pose : le prochain clic sur le plan (ou Entrée) pose un lieu
  let nouveau: { lieu: Lieu; x: number; y: number } | null = null; // lieu brouillon posé, pas encore créé
  let ecrite: Cible | null = null; // écriture réussie de l'élément du formulaire, en attente de son message de succès
  let diffusion = false; // une diffusion aux joueurs vient de partir : les boutons « Montrer aux joueurs » attendent 2 s
  let echapFermer: Event | null = null; // l'Échap synthétique du ✕, destiné à l'orbite

  let reperesVisibles = lireStockage(CLE_REPERES) !== "0";
  const replies = lireReplies();

  zone.innerHTML = `<div class="carte-paris">
    <div class="carte-plan-svg" tabindex="0" role="group" aria-label="Carte de Paris : touches plus et moins pour zoomer, flèches pour déplacer">
      <svg viewBox="${CADRE.x} ${CADRE.y} ${CADRE.w} ${CADRE.h}" preserveAspectRatio="xMidYMid meet" role="presentation">
        <defs></defs>
        <g class="qus">${Object.entries(GEO.qu).map(([c, g]) => `<path d="${g.d}" data-qu="${c}" data-sel="qu:${c}" role="button" tabindex="-1" aria-label="Quartier ${esc(g.nom)}"/>`).join("")}</g>
        <path class="seine" d="${GEO.seine}" fill="none"/>
        <g class="arrs">${Object.entries(GEO.arr).map(([n, a]) => `<path d="${a.d}" data-arr="${n}" data-sel="arr:${n}" role="button" tabindex="0" aria-label="${esc(a.nom)}" fill="none"/>`).join("")}</g>
        <g class="defense"></g>
        <g class="royaume"></g>
        <g class="monuments"></g>
        <g class="reperes"></g>
        <g class="numeros">${coucheNumeros()}</g>
        <g class="royaume-titre"></g>
      </svg>
    </div>
    <div class="carte-haut">
      <div class="carte-barre">
        <h2>Carte</h2>
        <div class="carte-recherche">
          <input type="search" placeholder="Chercher un lieu" aria-label="Chercher un lieu" autocomplete="off">
          <div class="carte-resultats" data-resultat></div>
        </div>
        <button type="button" class="petit" data-poser aria-pressed="false">Poser un lieu</button>
        <button type="button" class="petit" aria-label="Aperçu joueurs" aria-pressed="false">Aperçu joueurs</button>
        <button type="button" class="petit" data-montrer>Montrer aux joueurs</button>
        <button type="button" class="petit" data-reperes aria-pressed="true">Repères</button>
        <button type="button" class="petit" data-sel="factions">Factions</button>
        <button type="button" class="petit" data-fermer aria-label="Fermer la carte">✕</button>
      </div>
      <div class="carte-messages">
        <div role="status" class="carte-statut"></div><div role="alert" class="erreur"></div>
        <div class="carte-bandeau" hidden>Aperçu : ce que voient les joueurs dans Foundry</div>
      </div>
    </div>
    <div class="carte-legende" role="region" aria-label="Légende"></div>
    <div class="carte-trancher" role="region" aria-label="Arrondissements à trancher" hidden></div>
    <div class="carte-zoom">
      <button type="button" class="petit" aria-label="Zoom avant" data-zoom="1">+</button>
      <button type="button" class="petit" aria-label="Zoom arrière" data-zoom="-1">−</button>
      <button type="button" class="petit" data-recentrer>Recentrer</button>
    </div>
    <div class="carte-bulle" data-panneau role="dialog" hidden>
      <div class="carte-bulle-outils" title="Glisser pour déplacer, double-clic pour replier"><span class="carte-bulle-titre"></span><button type="button" class="petit" data-fermer-bulle aria-label="Fermer la fiche">✕</button></div>
      <div class="carte-bulle-corps" aria-live="polite"></div>
    </div>
  </div>`;

  const q = <T extends Element>(s: string) => zone.querySelector<T>(s)!;
  const svg = q<SVGSVGElement>("svg");
  const defs = q<SVGDefsElement>("defs");
  const reperes = q<SVGGElement>(".reperes");
  const monuments = q<SVGGElement>(".monuments");
  const royaume = q<SVGGElement>(".royaume");
  const titreRoyaume = q<SVGGElement>(".royaume-titre");
  const defense = q<SVGGElement>(".defense");
  const legendeEl = q<HTMLElement>(".carte-legende");
  const trancherEl = q<HTMLElement>(".carte-trancher");
  const racine = q<HTMLElement>(".carte-paris");
  const bulle = q<HTMLElement>("[data-panneau]");
  const outils = q<HTMLElement>(".carte-bulle-outils");
  const panneau = q<HTMLElement>(".carte-bulle-corps"); // le contenu de la bulle : lecture, formulaire ou factions
  const titreBulle = q<HTMLElement>(".carte-bulle-titre");
  // Bulle déplacée par le MJ : sa position (repère de .carte-paris), gardée jusqu'à sa fermeture ; elle ne suit plus
  // ni la carte ni la sélection. Bulle repliée : seule sa barre (titre, Modifier, ✕) reste, le corps est masqué.
  let posee: [x: number, y: number] | null = null;
  let repliee = false;
  let finGlisseBulle: (() => void) | null = null;
  const haut = q<HTMLElement>(".carte-haut");
  const zoomEl = q<HTMLElement>(".carte-zoom");
  const resultats = q<HTMLElement>("[data-resultat]");
  const champ = q<HTMLInputElement>("input[type=search]");
  const plan = q<HTMLElement>(".carte-plan-svg");
  const statut = q<HTMLElement>("[role=status]");
  const alerte = q<HTMLElement>("[role=alert]");
  const btnApercu = q<HTMLButtonElement>("[aria-label='Aperçu joueurs']");
  const btnMontrer = q<HTMLButtonElement>("[data-montrer]");
  const btnPoser = q<HTMLButtonElement>("[data-poser]");
  const btnFactions = q<HTMLButtonElement>("[data-sel=factions]");
  const btnReperes = q<HTMLButtonElement>("[data-reperes]");
  const btnFermer = q<HTMLButtonElement>("[data-fermer]");
  // « Modifier » n'existe qu'en lecture, hors aperçu : il entre et sort du DOM (comme Poser et Factions)
  const btnModifier = document.createElement("button");
  btnModifier.type = "button";
  btnModifier.className = "petit";
  btnModifier.dataset.modifier = "";
  btnModifier.textContent = "Modifier";

  /** La carte affichée : en aperçu, uniquement ce que voient les joueurs. */
  const src = (): Carte => {
    const k = m.carte ?? VIDE;
    return etat.apercu ? vueJoueurs(k) : k;
  };

  /** La carte du MJ avec le lieu brouillon (pour le formulaire) ; jamais en aperçu. */
  const avecNouveau = (k: Carte): Carte => (!nouveau || etat.apercu ? k : { ...k, lieux: { ...k.lieux, [NOUVEAU]: nouveau.lieu } });

  // ---------- rendu ----------

  /** Boîte d'un élément dans le repère de .carte-paris (celui de la bulle, en position absolue). */
  const boiteDe = (el: Element, r: DOMRect): Boite => {
    const b = el.getBoundingClientRect();
    return { x: b.left - r.left, y: b.top - r.top, l: b.width, h: b.height };
  };

  /**
   * Place la bulle près de son ancre (vue courante) : ne pose que `left`, `top`, le côté et la position de la flèche,
   * sans jamais refaire son contenu (une saisie en cours reste intacte). Sans mesure (jsdom), rien à faire.
   */
  const placer = () => {
    if (bulle.hidden || (!etat.ancre && !posee)) return;
    const r = racine.getBoundingClientRect();
    if (!r.width || !r.height) return;
    // l'écran utile commence sous le haut flottant (barre et messages) : la bulle ne passe jamais dessous
    const bh = boiteDe(haut, r);
    const y0 = bh.l > 0 && bh.h > 0 ? Math.max(MARGE_BULLE, bh.y + bh.h + ECART_HAUT) : MARGE_BULLE;
    const ecran: Boite = { x: MARGE_BULLE, y: y0, l: r.width - 2 * MARGE_BULLE, h: Math.max(0, r.height - MARGE_BULLE - y0) };
    bulle.style.maxHeight = `${Math.round(ecran.h)}px`; // avant la mesure : au-delà, le corps défile
    if (posee) {
      // posée à la main : bornée à l'écran utile, sans flèche (elle ne pointe plus vers rien)
      const b = bulle.getBoundingClientRect();
      const l = bulle.offsetWidth || b.width, h = bulle.offsetHeight || b.height;
      const x = Math.max(ecran.x, Math.min(posee[0], ecran.x + ecran.l - l));
      const y = Math.max(ecran.y, Math.min(posee[1], ecran.y + ecran.h - h));
      bulle.style.left = `${Math.round(x)}px`;
      bulle.style.top = `${Math.round(y)}px`;
      delete bulle.dataset.cote;
      return;
    }
    if (!etat.ancre) return;
    const v = etat.vue;
    const rs = svg.getBoundingClientRect();
    const e = echelle(svg, v);
    const ax = rs.left - r.left + (rs.width - v.w * e) / 2 + (etat.ancre[0] - v.x) * e;
    const ay = rs.top - r.top + (rs.height - v.h * e) / 2 + (etat.ancre[1] - v.y) * e;
    const obstacles = [legendeEl, zoomEl, trancherEl].map((o) => boiteDe(o, r)).filter((b) => b.l > 0 && b.h > 0);
    const b = placerBulle([ax, ay], { l: bulle.offsetWidth, h: bulle.offsetHeight }, ecran, obstacles);
    bulle.style.left = `${Math.round(b.x)}px`;
    bulle.style.top = `${Math.round(b.y)}px`;
    bulle.dataset.cote = b.cote;
    // la flèche pointe vers l'ancre, le long du bord de la bulle qui lui fait face
    const lateral = b.cote === "droite" || b.cote === "gauche";
    const long = lateral ? b.h : b.l;
    const pos = lateral ? ay - b.y : ax - b.x;
    bulle.style.setProperty("--fleche", `${Math.round(Math.max(14, Math.min(long - 14, pos)))}px`);
  };

  const appliquerVue = () => {
    const v = etat.vue;
    svg.setAttribute("viewBox", `${+v.x.toFixed(2)} ${+v.y.toFixed(2)} ${+v.w.toFixed(2)} ${+v.h.toFixed(2)}`);
    const s = 1 / echelle(svg, v); // repères, numéros et étiquettes gardent la même taille à l'écran
    for (const g of svg.querySelectorAll<SVGGElement>("g[data-pos]")) g.setAttribute("transform", `translate(${g.dataset.pos}) scale(${s.toFixed(4)})`);
    svg.classList.toggle("zoome", v.w < SEUIL_ETIQUETTES);
    placer();
  };

  const couleurs = (k: Carte) => {
    const id = (f: string) => `h-${f.replace(/[^\w-]/g, "_")}`;
    // motifs des seules factions qui contrôlent un quartier de la carte affichée : rien d'autre n'atteint le DOM en aperçu
    const utilisees = new Set(Object.keys(GEO.qu).map((code) => controleQuartier(k, code)));
    defs.innerHTML = Object.entries(k.factions ?? {}).filter(([f, fa]) => fa.motif === "hachures" && utilisees.has(f)).map(([f, fa]) =>
      `<pattern id="${id(f)}" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)"><rect width="6" height="6" fill="${esc(fa.couleur)}"/><line x1="0" y1="0" x2="0" y2="6" stroke="var(--fond)" stroke-width="2"/></pattern>`).join("");
    for (const p of zone.querySelectorAll<SVGPathElement>("path[data-qu]")) {
      const f = controleQuartier(k, p.dataset.qu!);
      const fa = k.factions?.[f];
      p.setAttribute("fill", !fa ? NEUTRE : fa.motif === "hachures" ? `url(#${id(f)})` : fa.couleur);
    }
  };

  /**
   * Raccourci « À trancher » (en haut à droite) : les arrondissements à égalité sans choix du MJ, puis rappel des
   * égalités déjà tranchées (pour revenir sur un choix). Jamais en aperçu ; masqué s'il n'y a aucune égalité.
   */
  const rendreTrancher = (k: Carte) => {
    const ouverts = etat.apercu ? [] : aTrancher(k);
    const tranches = etat.apercu ? [] : Object.entries(k.camps ?? {})
      .filter(([, c]) => c.tranche && c.egalite.length > 0).map(([n]) => Number(n)).sort((a, b) => a - b);
    trancherEl.hidden = !ouverts.length && !tranches.length;
    if (trancherEl.hidden) { trancherEl.innerHTML = ""; return; }
    const ligne = (n: number, choix: string) => {
      const c = campDe(k, n);
      return `<li><button type="button" class="lien" data-sel="arr:${n}" data-trancher>${esc(ordinal(n))}</button> <span class="doux">${esc(c.egalite.join(" / "))}${choix ? ` → ${esc(choix)}` : ""}</span></li>`;
    };
    trancherEl.innerHTML = (ouverts.length
      ? `<h3>À trancher <span class="compte">${ouverts.length}</span></h3><ul>${ouverts.map((n) => ligne(n, "")).join("")}</ul>` : "")
      + (tranches.length
        ? `<h4>Égalités tranchées</h4><ul>${tranches.map((n) => ligne(n, campDe(k, n).camp ?? "")).join("")}</ul>` : "");
  };

  /** Couches qui dépendent de la carte affichée : royaume, monuments, lieux (et le lieu brouillon, jamais en aperçu). */
  const couches = (k: Carte) => {
    const sel = cle(etat.selection);
    royaume.innerHTML = coucheRoyaume(k, sel);
    titreRoyaume.innerHTML = coucheTitreRoyaume(k) + coucheTitreDefense(k);
    defense.innerHTML = coucheDefense(k, sel);
    // repères masqués : aucun monument dessiné, les lieux qui s'y fondaient redeviennent des pastilles
    monuments.innerHTML = reperesVisibles ? coucheMonuments(k, sel, etat.apercu) : "";
    monuments.style.display = reperesVisibles ? "" : "none";
    btnReperes.setAttribute("aria-pressed", String(reperesVisibles));
    reperes.innerHTML = coucheLieux(k, sel, etat.apercu, reperesVisibles) + (nouveau && !etat.apercu
      ? `<g class="provisoire" data-pos="${nouveau.x.toFixed(1)} ${nouveau.y.toFixed(1)}" data-sel="lieu:${NOUVEAU}" role="button" tabindex="0" aria-label="Nouveau lieu, pas encore créé">
        <circle r="9"/><text class="lettre" text-anchor="middle" dy="0.35em" aria-hidden="true">+</text></g>`
      : "");
    appliquerVue();
  };

  const rendreLegende = (k = src()) => {
    const focus = cleFocus(zone);
    legendeEl.innerHTML = legendeHtml(k, replies, reperesVisibles);
    rendreTrancher(k);
    rendreFocus(zone, focus);
  };

  const liste = (ids: [string, Lieu][]) => ids.length
    ? `<ul>${ids.map(([id, l]) => `<li>${bouton(`lieu:${id}`, l.nom)}</li>`).join("")}</ul>` : '<p class="doux">Aucun lieu posé.</p>';

  /** Pastille de la couleur de la faction (hachures pour une zone disputée, gris neutre sans faction). */
  const pastille = (fs: Record<string, Faction>, f: string) => {
    const fa = fs[f];
    return fa
      ? `<i class="pastille-faction${fa.motif === "hachures" ? " hachures" : ""}" style="--c:${esc(fa.couleur)}" aria-hidden="true"></i>`
      : '<i class="pastille-faction a-definir" aria-hidden="true"></i>';
  };

  const contenu = (k: Carte): string => {
    const s = etat.selection;
    const fs = k.factions ?? {};
    const lieux = Object.entries(k.lieux ?? {});
    const ctrl = (f: string) => (f ? nomFaction(fs, f) : "Aucun contrôle");
    // sans sélection, pas de bulle ; les factions ont leur éditeur (carte-factions.ts) et n'existent pas en aperçu
    if (!s || s.type === "factions") return "";
    if (s.type === "lieu") {
      const l = k.lieux?.[s.id];
      if (!l && s.id === NOUVEAU) return '<p class="doux">Choisissez un arrondissement, un quartier ou un lieu.</p>'; // brouillon, en aperçu
      return l ? rendus.lieu({ id: s.id, lieu: l, src: k, apercu: etat.apercu, factions: fs }) : '<p class="doux">Ce lieu n\'existe plus.</p>';
    }
    // statut et situation sont des textes du MJ : jamais en aperçu (vueJoueurs ne les garde d'ailleurs pas)
    const statutLigne = (st: string | undefined) => (etat.apercu || !st ? "" : `<dt>Statut</dt><dd>${esc(motStatut(st))}</dd>`);
    const situation = (r: string | undefined) => (etat.apercu || !r ? "" : `<h4>Situation</h4><p>${esc(r)}</p>`);
    if (s.type === "arr") {
      const n = s.n;
      const a = k.arrondissements?.[String(n)];
      const qs = Object.entries(GEO.qu).filter(([, g]) => g.ar === n);
      const { camp, egalite } = campDe(k, n);
      const reperesReels = REPERES_ARR[n] ?? [];
      return `<p class="doux">${ordinal(n)} arrondissement · ${esc(GEO.arr[n].nom)}</p>
        <h3>${esc(a?.titre || GEO.arr[n].nom)}</h3>
        <dl><dt>Camp</dt><dd>${camp ? esc(camp) : egalite.length ? "À trancher" : "Aucun"}</dd>
        <dt>Contrôle</dt><dd>${esc(ctrl(a?.controle ?? ""))}</dd>${statutLigne(a?.statut)}</dl>
        ${situation(a?.resume)}
        <h4>Quartiers</h4><ul>${qs.map(([c, g]) => `<li>${pastille(fs, controleQuartier(k, c))}${bouton(`qu:${c}`, g.nom)} <span class="doux">${esc(ctrl(controleQuartier(k, c)))}</span></li>`).join("")}</ul>
        <h4>Lieux</h4>${liste(lieux.filter(([, l]) => l.arr === n))}
        ${reperesReels.length ? `<h4>Repères réels</h4><ul>${reperesReels.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}`;
    }
    const g = GEO.qu[s.code];
    const qd = k.quartiers?.[s.code];
    return `<h3>${esc(g.nom)}${qd?.titre ? ` : ${esc(qd.titre)}` : ""}</h3>
      <dl><dt>Arrondissement</dt><dd>${bouton(`arr:${g.ar}`, GEO.arr[g.ar].nom)}</dd><dt>Contrôle</dt><dd>${esc(ctrl(controleQuartier(k, s.code)))}</dd>${statutLigne(qd?.statut)}</dl>
      ${situation(qd?.resume)}
      <h4>Lieux de l'arrondissement</h4>${liste(lieux.filter(([, l]) => l.arr === g.ar))}`;
  };

  const marquer = () => {
    const c = cle(etat.selection);
    for (const e of zone.querySelectorAll("[data-sel]")) e.classList.toggle("sel", c !== "" && e.getAttribute("data-sel") === c);
  };

  const memeCible = (a: Cible | null, b: Cible | null) => !!a && !!b && a.bloc === b.bloc && a.id === b.id;

  const ctxEdition: ContexteEdition = {
    api: {
      // une écriture réussie de l'élément du formulaire est notée : son message de succès (qui suit le tri du
      // brouillon dans carte-edition) ramène la bulle en lecture
      ecrireElementCarte: async (bloc, id, doc) => {
        const r = await api.ecrireElementCarte(bloc, id, doc);
        const c = cibleEdition(avecNouveau(m.carte ?? VIDE));
        ecrite = c && c.bloc === bloc && c.id === id ? c : null;
        return r;
      },
      supprimerElementCarte: (bloc, id) => api.supprimerElementCarte(bloc, id),
    },
    appliquer: (k) => m.appliquerCarte(k),
    // en aperçu joueurs, aucun message du MJ (une écriture peut revenir pendant l'aperçu)
    message: (t) => {
      if (!etat.apercu) statut.textContent = t;
      if (t && ecrite) retourLecture(ecrite);
    },
    erreur: (t) => { if (!etat.apercu) alerte.textContent = t; },
    courante: () => (m.carte ? avecNouveau(m.carte) : null),
    actif: (c) => memeCible(cibleEdition(avecNouveau(m.carte ?? VIDE)), c),
    lieuCree: (id) => {
      // le lieu créé reste en formulaire : le focus va à son nom, le bouton « Créer » ayant disparu
      nouveau = null;
      etat.selection = { type: "lieu", id };
      etat.edition = true;
      rendre();
      panneau.querySelector<HTMLElement>("[data-champ=nom]")?.focus();
    },
    nouveauAnnule: () => {
      nouveau = null;
      if (etat.selection?.type === "lieu" && etat.selection.id === NOUVEAU) return fermerBulle(true);
      rendre();
    },
    lieuSupprime: (id) => {
      if (etat.selection?.type === "lieu" && etat.selection.id === id) return fermerBulle(true);
      rendre();
      plan.focus(); // le bouton du formulaire a disparu : le focus revient à la carte
    },
    creationEnCours: (actif) => {
      // pas de second brouillon pendant l'envoi : il serait effacé au succès du premier
      creation = actif;
      btnPoser.disabled = actif;
      if (actif && pose) modePose(false);
    },
  };

  /** L'élément modifiable que montre la sélection (lieu existant ou brouillon, arrondissement, quartier), ou null. */
  const cibleDe = (s: Selection, k: Carte): Cible | null => {
    if (!s) return null;
    if (s.type === "lieu") return k.lieux?.[s.id] ? { bloc: "lieux", id: s.id } : null;
    if (s.type === "arr") return { bloc: "arrondissements", id: String(s.n) };
    if (s.type === "qu") return { bloc: "quartiers", id: s.code };
    return null;
  };

  /** L'élément dont la bulle est le formulaire d'édition (après « Modifier », jamais en aperçu), ou null. */
  const cibleEdition = (k: Carte): Cible | null => (etat.apercu || !etat.edition ? null : cibleDe(etat.selection, k));

  /** Une écriture réussie de `c` : sans brouillon restant pour lui, la bulle revient en lecture, focus sur « Modifier ». */
  const retourLecture = (c: Cible) => {
    ecrite = null;
    if (!memeCible(cibleEdition(avecNouveau(m.carte ?? VIDE)), c) || aBrouillon(panneau, c)) return;
    etat.edition = false;
    rendrePanneau();
    if (btnModifier.isConnected) btnModifier.focus();
  };

  const rendrePanneau = (k = src()) => {
    // hors aperçu, après « Modifier », la bulle d'un lieu, d'un arrondissement ou d'un quartier est le formulaire
    // d'édition ; sinon la lecture (en aperçu : la vue des joueurs)
    const ka = avecNouveau(k);
    const s = etat.selection;
    const c = cibleEdition(ka);
    const factions = s?.type === "factions" && !etat.apercu;
    bulle.hidden = !s; // sans sélection, pas de bulle sur la carte
    bulle.classList.toggle("en-formulaire", !!c || factions);
    // « Modifier » : en lecture d'un élément modifiable, hors aperçu
    if (!etat.apercu && !c && cibleDe(s, ka)) {
      if (!btnModifier.isConnected) titreBulle.after(btnModifier);
    } else btnModifier.remove();
    if (!factions) libererFactions(panneau);
    if (c) panneauElement(panneau, c, ka, ctxEdition);
    else {
      libererPanneau(panneau);
      if (factions) panneauFactions(panneau, ka, ctxEdition);
      else {
        const focus = cleFocus(zone);
        // bulle fermée : rien d'un élément (lieu caché compris) ne reste dans le DOM
        panneau.innerHTML = s ? contenu(k) : "";
        const montrerLieu = panneau.querySelector<HTMLButtonElement>("[data-montrer-lieu]");
        if (montrerLieu) montrerLieu.disabled = diffusion; // refaite pendant l'attente de 2 s : le bouton reste bloqué
        rendreFocus(zone, focus);
      }
    }
    const titre = panneau.querySelector("h3")?.textContent?.trim();
    if (s) bulle.setAttribute("aria-label", titre || "Fiche");
    else bulle.removeAttribute("aria-label");
    titreBulle.textContent = s ? titre || "Fiche" : "";
    marquerBulle();
    marquer();
    placer();
  };

  /** Ferme la bulle (✕, Échap, élément disparu) ; `focusPlan` : le focus revient au plan. */
  const fermerBulle = (focusPlan: boolean) => {
    etat.selection = null;
    etat.edition = false;
    etat.ancre = null;
    posee = null; // la prochaine bulle se recolle à l'élément choisi, dépliée
    repliee = false;
    rendre();
    if (focusPlan) plan.focus();
  };

  /** Classes de la bulle posée ou repliée ; repliée, le corps est masqué mais gardé (une saisie y reste). */
  function marquerBulle() {
    bulle.classList.toggle("posee", !!posee);
    bulle.classList.toggle("repliee", repliee);
    panneau.hidden = repliee;
  }

  // ---------- bulle : glisser par sa barre, double-clic pour replier ----------

  const surBarre = (e: Event) => !(e.target as Element).closest("button");
  // pas de sélection de texte ni de perte du focus d'un champ de la bulle en attrapant la barre
  outils.addEventListener("mousedown", (e) => { if (surBarre(e)) e.preventDefault(); });
  outils.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 || !surBarre(e)) return;
    const r = racine.getBoundingClientRect();
    const b = bulle.getBoundingClientRect();
    const [ox, oy] = [e.clientX - b.left, e.clientY - b.top];
    const bouge = (ev: PointerEvent) => {
      posee = [ev.clientX - r.left - ox, ev.clientY - r.top - oy];
      marquerBulle();
      placer();
    };
    const fin = () => {
      window.removeEventListener("pointermove", bouge);
      window.removeEventListener("pointerup", fin);
      window.removeEventListener("pointercancel", fin);
      finGlisseBulle = null;
    };
    finGlisseBulle?.();
    finGlisseBulle = fin;
    window.addEventListener("pointermove", bouge);
    window.addEventListener("pointerup", fin);
    window.addEventListener("pointercancel", fin);
  });
  /** Animations permises (réglage de l'appli et de Windows) ; null : aucune, sinon la durée en ms. */
  const dureeAnimation = (complete: number, legere: number): number | null => {
    const n = document.documentElement.dataset.animation;
    if (n === "aucune" || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return null;
    return n === "legere" ? legere : complete;
  };

  outils.addEventListener("dblclick", (e) => {
    if (!surBarre(e)) return;
    const avant = bulle.offsetHeight;
    repliee = !repliee;
    marquerBulle();
    placer();
    // la bulle se plie ou se déplie en hauteur (le contenu reste dessous, coupé pendant l'animation)
    const apres = bulle.offsetHeight;
    const d = dureeAnimation(220, 120);
    if (d && avant && apres && avant !== apres && typeof bulle.animate === "function") {
      bulle.animate([{ height: `${avant}px`, overflow: "hidden" }, { height: `${apres}px`, overflow: "hidden" }],
        { duration: d, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
  });

  const rendreResultats =(k = src()): [string, Lieu][] => {
    const actif = requete.trim() !== "";
    // la vue des joueurs n'a pas de texte_joueurs : on évite qu'il soit cherché comme « undefined »
    const sure: Carte = { ...k, lieux: Object.fromEntries(Object.entries(k.lieux ?? {}).map(([i, l]) => [i, { ...l, texte: l.texte ?? "", texte_joueurs: l.texte_joueurs ?? "" }])) };
    const trouves = actif ? chercherLieux(sure, requete).slice(0, 8) : [];
    resultats.hidden = !actif;
    resultats.innerHTML = !actif ? "" : trouves.length
      ? `<ul>${trouves.map(([id, l]) => `<li>${bouton(`lieu:${id}`, l.nom)}</li>`).join("")}</ul>` : '<p class="doux">Aucun lieu trouvé.</p>';
    return trouves;
  };

  /** Après le choix d'un résultat, la recherche est vidée et sa liste masquée. */
  const viderRecherche = () => {
    requete = "";
    champ.value = "";
    rendreResultats();
  };

  const rendre = () => {
    const k = src();
    // un lieu devenu invisible (caché en aperçu) ou supprimé n'est plus sélectionné ; le brouillon reste jusqu'à
    // sa création ou « Annuler »
    const s = etat.selection;
    if (s?.type === "lieu" && !k.lieux?.[s.id] && !(s.id === NOUVEAU && nouveau)) etat.selection = null;
    // le panneau Factions n'existe pas en aperçu (il listerait toutes les factions, même absentes de la vue joueurs)
    if (etat.apercu && s?.type === "factions") etat.selection = null;
    // bulle fermée parce que son élément a disparu : le focus revient au plan s'il était dans la bulle ou nulle part
    const disparue = !!s && !etat.selection;
    const actif = document.activeElement;
    const focusPerdu = disparue && (!actif || actif === document.body || bulle.contains(actif));
    if (disparue) {
      etat.edition = false;
      etat.ancre = null;
    }
    if (etat.apercu) pose = false;
    const focus = cleFocus(zone);
    couleurs(k);
    couches(k);
    rendrePanneau(k);
    rendreResultats(k);
    rendreLegende(k);
    btnApercu.setAttribute("aria-pressed", String(etat.apercu));
    // pas de pose en aperçu : le bouton quitte la barre
    if (etat.apercu) btnPoser.remove();
    else if (!btnPoser.isConnected) btnApercu.before(btnPoser);
    if (etat.apercu) btnFactions.remove();
    else if (!btnFactions.isConnected) btnFermer.before(btnFactions);
    marquerPose();
    q<HTMLElement>(".carte-bandeau").hidden = !etat.apercu;
    zone.classList.toggle("en-apercu", etat.apercu);
    rendreFocus(zone, focus);
    if (focusPerdu) plan.focus();
    marquer();
  };

  const surMagasin = () => {
    const v = m.carte?.version;
    if (v === version) return;
    version = v;
    rendre();
  };

  // ---------- sélection ----------

  /** Point d'ancrage par défaut : centre de l'arrondissement ou du quartier, position du lieu, centre du royaume. */
  const ancreDe = (s: Exclude<Selection, null>): [number, number] => {
    if (s.type === "arr") return centreArrondissement(String(s.n));
    if (s.type === "qu") return [GEO.qu[s.code].cx, GEO.qu[s.code].cy];
    if (s.type === "factions") {
      // sous le bouton de la barre, converti en point du plan à l'ouverture
      const b = btnFactions.getBoundingClientRect();
      return pointCarte(svg, etat.vue, b.left + b.width / 2, b.bottom);
    }
    if (s.id === NOUVEAU && nouveau) return [nouveau.x, nouveau.y];
    const k = src();
    const e = s.id === ID_ROYAUME ? ellipseRoyaume(k) : null;
    if (e) return [e.cx, e.cy];
    const l = k.lieux?.[s.id];
    return l ? versXY(l.lon, l.lat) : [etat.vue.x + etat.vue.w / 2, etat.vue.y + etat.vue.h / 2];
  };

  /**
   * Ouvre la bulle sur `s`, ancrée en `ancre` (sinon son point par défaut). Un autre élément s'ouvre en lecture, sauf
   * s'il garde un brouillon ou vient d'être posé (formulaire). La vue se centre sur lui (même zoom) si son ancre est hors
   * de la vue, quelle que soit l'origine (clavier, lien d'une bulle, recherche), et toujours avec `recentrer`. Pas pour
   * les factions : leur ancre est sous le bouton de la barre, pas un point de Paris.
   */
  const choisir = (s: Selection, ancre?: [number, number], recentrer = false) => {
    if (!s) return fermerBulle(true);
    if (cle(s) !== cle(etat.selection)) {
      const c = cibleDe(s, avecNouveau(src()));
      etat.edition = !etat.apercu && !!c && (c.id === NOUVEAU || aBrouillon(panneau, c));
    }
    etat.selection = s;
    etat.ancre = ancre ?? ancreDe(s);
    const v = etat.vue;
    const [x, y] = etat.ancre;
    const horsVue = x < v.x || x > v.x + v.w || y < v.y || y > v.y + v.h;
    if (s.type !== "factions" && (recentrer || horsVue)) {
      etat.vue.x = etat.ancre[0] - etat.vue.w / 2;
      etat.vue.y = etat.ancre[1] - etat.vue.h / 2;
      borner();
    }
    rendrePanneau();
  };

  /** Sélectionne l'élément `[data-sel]` qui contient `el` ; `e` : le clic, dont le point ancre un territoire du plan. */
  const activer = (el: Element | null, e?: MouseEvent): boolean => {
    const cible = el?.closest("[data-sel]");
    const c = cible?.getAttribute("data-sel");
    if (!cible || !c) return false;
    const s = lire(c);
    const territoire = s?.type === "arr" || s?.type === "qu";
    const resultat = resultats.contains(cible);
    choisir(s, e && territoire && svg.contains(cible) ? pointCarte(svg, etat.vue, e.clientX, e.clientY) : undefined, resultat);
    if (resultat) viderRecherche();
    return true;
  };

  /** Passe la bulle en formulaire ; le focus va au premier champ. */
  const modifier = () => {
    etat.edition = true;
    rendrePanneau();
    panneau.querySelector<HTMLElement>("[data-champ]")?.focus();
  };

  // ---------- pose d'un lieu ----------

  const marquerPose = () => {
    btnPoser.setAttribute("aria-pressed", String(pose));
    plan.classList.toggle("en-pose", pose);
  };

  const modePose = (actif: boolean) => {
    pose = actif && !etat.apercu && !creation;
    // en entrant, une erreur précédente (refus d'une création) reste visible ; seul « Hors de Paris » est effacé
    if (!pose || alerte.textContent === HORS_PARIS) alerte.textContent = "";
    if (pose) statut.textContent = MSG_POSE;
    else if (statut.textContent === MSG_POSE) statut.textContent = "";
    marquerPose();
  };

  /** Pose le lieu brouillon au point (x, y) du plan ; hors des bornes du serveur, le mode pose continue. */
  const poser = (x: number, y: number) => {
    const [lon, lat] = versLonLat(x, y);
    if (!dansBornes(lon, lat)) {
      alerte.textContent = HORS_PARIS;
      return;
    }
    const code = quartierEn(x, y);
    const arr = code ? GEO.qu[code].ar : 0;
    nouveau = { x, y, lieu: { nom: "", type: "autre", faction: "", lon, lat, arr, texte: "", texte_joueurs: "", pj: false } };
    modePose(false);
    etat.selection = { type: "lieu", id: NOUVEAU };
    etat.edition = true;
    etat.ancre = [x, y];
    rendre();
    panneau.querySelector<HTMLInputElement>("[data-champ=nom]")?.focus();
  };

  // ---------- zoom et déplacement ----------

  const borner = () => {
    const v = etat.vue;
    v.w = Math.min(CADRE.w, Math.max(GEO.W / ZOOM_MAX, v.w));
    v.h = v.w * (GEO.H / GEO.W);
    v.x = Math.min(CADRE.x + CADRE.w - v.w, Math.max(CADRE.x, v.x));
    v.y = Math.min(CADRE.y + CADRE.h - v.h, Math.max(CADRE.y, v.y));
    appliquerVue();
  };

  /** Zoome d'un facteur autour du point (fx, fy) de la vue, en fractions de 0 à 1. */
  const zoomer = (facteur: number, fx = 0.5, fy = 0.5) => {
    const v = etat.vue;
    const px = v.x + fx * v.w;
    const py = v.y + fy * v.h;
    v.w = Math.min(CADRE.w, Math.max(GEO.W / ZOOM_MAX, v.w * facteur));
    v.h = v.w * (GEO.H / GEO.W);
    v.x = px - fx * v.w;
    v.y = py - fy * v.h;
    borner();
  };

  // survol d'un numéro : le contour de son arrondissement s'éclaire (on voit ce qu'un clic ouvrira)
  const survolNumero = (e: MouseEvent, actif: boolean) => {
    const n = (e.target as Element).closest?.(".numeros [data-sel]")?.getAttribute("data-sel")?.slice(4);
    if (n) svg.querySelector(`path[data-arr="${n}"]`)?.classList.toggle("survol", actif);
  };
  svg.addEventListener("mouseover", (e) => survolNumero(e, true));
  svg.addEventListener("mouseout", (e) => survolNumero(e, false));

  svg.addEventListener("wheel", (e) => {
    e.preventDefault();
    const v = etat.vue;
    const [px, py] = pointCarte(svg, v, e.clientX, e.clientY);
    const borne = (f: number) => Math.min(1, Math.max(0, f));
    zoomer(e.deltaY < 0 ? 1 / 1.25 : 1.25, borne((px - v.x) / v.w), borne((py - v.y) / v.h));
  }, { passive: false });

  // le plan prend le focus (tabindex) : un appui pour glisser la carte ne le retire pas au champ de la bulle
  svg.addEventListener("mousedown", (e) => {
    if (bulle.contains(document.activeElement)) e.preventDefault();
  });

  svg.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    const [x0, y0, dep] = [e.clientX, e.clientY, { ...etat.vue }];
    glisse = false;
    const bouge = (ev: PointerEvent) => {
      const dx = ev.clientX - x0;
      const dy = ev.clientY - y0;
      if (!glisse && Math.hypot(dx, dy) <= SEUIL_GLISSE) return;
      glisse = true;
      const u = 1 / echelle(svg, dep);
      etat.vue.x = dep.x - dx * u;
      etat.vue.y = dep.y - dy * u;
      borner();
    };
    const fin = () => {
      window.removeEventListener("pointermove", bouge);
      window.removeEventListener("pointerup", fin);
      window.removeEventListener("pointercancel", fin);
      finGlisse = null;
      setTimeout(() => (glisse = false), 0); // le clic qui suit un glisser est ignoré
    };
    finGlisse = fin;
    window.addEventListener("pointermove", bouge);
    window.addEventListener("pointerup", fin);
    window.addEventListener("pointercancel", fin);
  });

  const surRedim = () => appliquerVue();
  window.addEventListener("resize", surRedim);
  const observateur = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(surRedim);
  observateur?.observe(plan);
  observateur?.observe(bulle);
  observateur?.observe(haut); // une ligne de messages agrandit le haut flottant : la bulle se replace dessous

  // ---------- Montrer aux joueurs ----------

  /** Bloque (ou libère) les boutons « Montrer aux joueurs » : celui de la barre et celui de la bulle d'un lieu. */
  const bloquerDiffusion = (actif: boolean) => {
    diffusion = actif;
    btnMontrer.disabled = actif;
    const b = panneau.querySelector<HTMLButtonElement>("[data-montrer-lieu]");
    if (b) b.disabled = actif;
  };

  /** Montre la carte ou un lieu aux joueurs ; pas de double envoi pendant 2 s (un seul verrou pour les deux boutons). */
  const montrer = async (cible: CibleMontrer, succes: string) => {
    if (diffusion) return;
    bloquerDiffusion(true);
    statut.textContent = "";
    alerte.textContent = "";
    try {
      await api.montrer(cible);
      statut.textContent = succes;
    } catch (e) {
      alerte.textContent = e instanceof ErreurServeur ? e.message : String(e);
    }
    if (ferme) return;
    minuteur = setTimeout(() => bloquerDiffusion(false), 2000);
  };

  // ---------- événements ----------

  const surClic = (e: MouseEvent) => {
    const t = e.target as Element;
    if (glisse && svg.contains(t)) {
      glisse = false;
      return;
    }
    const zm = t.closest<HTMLElement>("[data-zoom]");
    if (zm) return zoomer(Number(zm.dataset.zoom) > 0 ? 1 / 1.5 : 1.5);
    if (t.closest("[data-recentrer]")) {
      etat.vue = { ...pleine };
      return borner();
    }
    if (pose && svg.contains(t)) {
      const [x, y] = pointCarte(svg, etat.vue, e.clientX, e.clientY);
      return poser(x, y);
    }
    if (t.closest("[data-poser]")) return modePose(!pose);
    if (t.closest("[aria-label='Aperçu joueurs']")) {
      etat.apercu = !etat.apercu;
      if (etat.apercu) {
        alerte.textContent = "";
        statut.textContent = "";
      }
      if (pose) modePose(false);
      return rendre();
    }
    if (t.closest("[data-montrer]")) return void montrer("carte", "Demande envoyée : l'hologramme s'ouvre chez les joueurs connectés à Foundry.");
    const lieuMontre = t.closest<HTMLElement>("[data-montrer-lieu]")?.dataset.montrerLieu;
    if (lieuMontre) return void montrer({ quoi: "lieu", lieu: lieuMontre }, "Lieu montré aux joueurs connectés à Foundry.");
    if (t.closest("[data-fermer]")) {
      // le clic ne remonte pas jusqu'à la carte de l'orbite, qui rouvrirait aussitôt le plan
      e.stopPropagation();
      // l'orbite écoute Échap sur document et ferme le plan ; l'écouteur Échap de la carte (surEchap) laisse passer celui-ci
      echapFermer = new KeyboardEvent("keydown", { key: "Escape" });
      document.dispatchEvent(echapFermer);
      echapFermer = null;
      return;
    }
    if (t.closest("[data-reperes]")) {
      reperesVisibles = !reperesVisibles;
      ecrireStockage(CLE_REPERES, reperesVisibles ? "1" : "0");
      couches(src());
      marquer();
      return rendreLegende();
    }
    const groupe = t.closest<HTMLElement>("[data-groupe]")?.dataset.groupe;
    if (groupe !== undefined) {
      if (!replies.delete(groupe)) replies.add(groupe);
      ecrireStockage(CLE_REPLIES, JSON.stringify([...replies]));
      return rendreLegende();
    }
    if (t.closest("[data-fermer-bulle]")) return fermerBulle(true);
    if (t.closest("[data-modifier]")) return modifier();
    const trancher = t.closest("[data-trancher]");
    if (trancher) {
      // raccourci : la fiche s'ouvre en formulaire, sur la liste « Camp (égalité) »
      activer(trancher);
      modifier();
      panneau.querySelector<HTMLElement>("[data-champ=camp]")?.focus();
      return;
    }
    // second clic sur « Factions » : la bulle des factions se ferme
    if (t.closest("[data-sel=factions]") && etat.selection?.type === "factions") return fermerBulle(false);
    activer(t, e);
  };
  zone.addEventListener("click", surClic);

  champ.addEventListener("input", () => {
    requete = champ.value;
    rendreResultats();
  });

  /** Échap : annule la pose en cours, sinon ferme la bulle ; sinon il continue vers l'orbite (qui ferme le plan). */
  const echap = (e: KeyboardEvent) => {
    if (pose) modePose(false);
    else if (etat.selection) fermerBulle(true);
    else return;
    e.stopPropagation();
  };

  /**
   * Échap hors d'un champ (focus sur body après un Échap dans un champ, par exemple) : écouté sur document en capture
   * tant que le plan est ouvert, avant l'orbite qui fermerait le plan et jetterait les brouillons. Un champ garde sa
   * règle (il perd d'abord le focus) ; l'Échap synthétique du ✕ est destiné à l'orbite.
   */
  const surEchap = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e === echapFermer || !zone.isConnected || estChamp(e.target)) return;
    echap(e);
  };
  document.addEventListener("keydown", surEchap, true);

  const surTouche = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (e.key === "Escape") {
      echap(e); // depuis un champ de la carte que sa propre règle laisse passer (recherche, liste)
      return;
    }
    if (pose && e.key === "Enter" && plan.contains(t)) {
      // au clavier : pose au centre de la vue (le MJ la déplace d'abord avec les flèches)
      e.preventDefault();
      const v = etat.vue;
      poser(v.x + v.w / 2, v.y + v.h / 2);
      return;
    }
    if (e.key === "Enter" && t === champ) {
      const premier = rendreResultats()[0];
      if (premier) {
        e.preventDefault();
        choisir({ type: "lieu", id: premier[0] }, undefined, true);
        viderRecherche();
      }
      return;
    }
    if ((e.key === "Enter" || e.key === " ") && t.hasAttribute("data-sel")) {
      e.preventDefault();
      activer(t);
      return;
    }
    if (t === plan) {
      const v = etat.vue;
      const pas = v.w / 10;
      if (e.key === "+" || e.key === "=") zoomer(1 / 1.5);
      else if (e.key === "-" || e.key === "−") zoomer(1.5);
      else if (e.key === "ArrowLeft") { v.x -= pas; borner(); }
      else if (e.key === "ArrowRight") { v.x += pas; borner(); }
      else if (e.key === "ArrowUp") { v.y -= pas; borner(); }
      else if (e.key === "ArrowDown") { v.y += pas; borner(); }
      else return;
      e.preventDefault();
    }
  };
  zone.addEventListener("keydown", surTouche);

  const desabonner = m.abonner(surMagasin);
  version = m.carte?.version;
  rendre();

  return () => {
    ferme = true;
    zone.removeEventListener("click", surClic);
    zone.removeEventListener("keydown", surTouche);
    document.removeEventListener("keydown", surEchap, true);
    fermerEdition(panneau);
    fermerFactions(panneau);
    desabonner();
    clearTimeout(minuteur);
    finGlisse?.();
    finGlisseBulle?.();
    window.removeEventListener("resize", surRedim);
    observateur?.disconnect();
    etatsCarte.delete(zone);
  };
}
