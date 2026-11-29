// Plan Carte ouvert, en plein écran : plan SVG de Paris (80 quartiers, 20 arrondissements) et ses couches de lecture
// (carte-couches.ts), avec en flottant la barre d'outils, les messages, la légende, le zoom et le panneau d'édition
// (lecture en aperçu). Zoom et déplacement, « Aperçu joueurs » et « Montrer aux joueurs », pose d'un lieu à la souris
// ou au clavier. En aperçu, tout (couches, couleurs, légende, panneau, recherche) est rendu à partir de vueJoueurs(k) :
// un lieu caché et les textes du MJ n'atteignent jamais le DOM.
import { panneauElement, libererPanneau, fermerEdition, NOUVEAU, type Cible, type ContexteEdition } from "./carte-edition";
import { panneauFactions, libererFactions, fermerFactions } from "./carte-factions";
import { coucheLieux, coucheMonuments, coucheNumeros, coucheRoyaume, coucheTitreRoyaume, legendeHtml, NEUTRE, nomFaction } from "./carte-couches";
import { defautApi, ErreurServeur, type Api } from "../api";
import { chercherLieux, controleQuartier, dansBornes, GEO, quartierEn, STATUTS, TYPES_LIEU, versLonLat, vueJoueurs } from "../domaine/carte";
import type { Magasin } from "../magasin";
import { cleFocus, esc, rendreFocus } from "../outils";
import type { Carte, Faction, Lieu } from "../types";
import "./carte.css";

export type Selection = { type: "arr"; n: number } | { type: "qu"; code: string } | { type: "lieu"; id: string } | { type: "factions" } | null;
export interface Vue { x: number; y: number; w: number; h: number }
/** État interne du plan, lu et modifié par la tâche 10 (édition) via `etatsCarte`. */
export interface EtatCarte { selection: Selection; apercu: boolean; vue: Vue }
/** Contexte de rendu du panneau d'un lieu : `src` est la carte affichée (vue des joueurs en aperçu). */
export interface ContexteLieu { id: string; lieu: Lieu; src: Carte; apercu: boolean; factions: Record<string, Faction> }

export const etatsCarte = new WeakMap<HTMLElement, EtatCarte>();

const ZOOM_MAX = 12;
const SEUIL_GLISSE = 4;
const VIDE: Carte = { version: 0, maj: "", lieux: {}, factions: {}, arrondissements: {}, quartiers: {} };

/** Les étiquettes des lieux et des monuments s'affichent en permanence quand la vue est plus étroite que ce seuil. */
const SEUIL_ETIQUETTES = GEO.W / 2.5;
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

/** Panneau d'un lieu en lecture. Rendu isolé : la tâche 10 le remplace pour ajouter l'édition (hors aperçu). */
export const rendus = {
  lieu({ lieu: l, apercu, factions }: ContexteLieu): string {
    const t = TYPES_LIEU[l.type] ?? TYPES_LIEU.autre;
    if (apercu) return `<h3>${esc(l.nom)}</h3><p class="doux">${esc(t[0])}, ${esc(nomFaction(factions, l.faction))}</p>${l.texte ? `<p>${esc(l.texte)}</p>` : ""}`;
    return `<h3>${esc(l.nom)}</h3>
      <dl><dt>Type</dt><dd>${esc(t[0])}</dd><dt>Arrondissement</dt><dd>${bouton(`arr:${l.arr}`, `${l.arr}`)}</dd>
      <dt>Faction</dt><dd>${esc(nomFaction(factions, l.faction))}</dd><dt>Joueurs</dt><dd>${l.pj ? "Révélé aux joueurs" : "Caché aux joueurs"}</dd></dl>
      <h4>Description du MJ</h4><p>${l.texte ? esc(l.texte) : '<span class="doux">Aucune description.</span>'}</p>
      <h4>Texte pour les joueurs</h4><p>${l.texte_joueurs ? esc(l.texte_joueurs) : '<span class="doux">Aucun texte.</span>'}</p>`;
  },
};

export function ouvrirCarte(zone: HTMLElement, m: Magasin, api: Api = defautApi): () => void {
  const pleine: Vue = { x: 0, y: 0, w: GEO.W, h: GEO.H };
  const etat: EtatCarte = { selection: null, apercu: false, vue: { ...pleine } };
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

  let reperesVisibles = lireStockage(CLE_REPERES) !== "0";
  const replies = lireReplies();

  zone.innerHTML = `<div class="carte-paris">
    <div class="carte-plan-svg" tabindex="0" role="group" aria-label="Carte de Paris : touches plus et moins pour zoomer, flèches pour déplacer">
      <svg viewBox="0 0 ${GEO.W} ${GEO.H}" preserveAspectRatio="xMidYMid meet" role="presentation">
        <defs></defs>
        <g class="qus">${Object.entries(GEO.qu).map(([c, g]) => `<path d="${g.d}" data-qu="${c}" data-sel="qu:${c}" role="button" tabindex="-1" aria-label="Quartier ${esc(g.nom)}"/>`).join("")}</g>
        <path class="seine" d="${GEO.seine}" fill="none"/>
        <g class="arrs">${Object.entries(GEO.arr).map(([n, a]) => `<path d="${a.d}" data-arr="${n}" data-sel="arr:${n}" role="button" tabindex="0" aria-label="${esc(a.nom)}" fill="none"/>`).join("")}</g>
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
    <div class="carte-zoom">
      <button type="button" class="petit" aria-label="Zoom avant" data-zoom="1">+</button>
      <button type="button" class="petit" aria-label="Zoom arrière" data-zoom="-1">−</button>
      <button type="button" class="petit" data-recentrer>Recentrer</button>
    </div>
    <aside class="carte-panneau" data-panneau aria-live="polite" hidden></aside>
  </div>`;

  const q = <T extends Element>(s: string) => zone.querySelector<T>(s)!;
  const svg = q<SVGSVGElement>("svg");
  const defs = q<SVGDefsElement>("defs");
  const reperes = q<SVGGElement>(".reperes");
  const monuments = q<SVGGElement>(".monuments");
  const royaume = q<SVGGElement>(".royaume");
  const titreRoyaume = q<SVGGElement>(".royaume-titre");
  const legendeEl = q<HTMLElement>(".carte-legende");
  const panneau = q<HTMLElement>("[data-panneau]");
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

  /** La carte affichée : en aperçu, uniquement ce que voient les joueurs. */
  const src = (): Carte => {
    const k = m.carte ?? VIDE;
    return etat.apercu ? vueJoueurs(k) : k;
  };

  /** La carte du MJ avec le lieu brouillon (pour le formulaire) ; jamais en aperçu. */
  const avecNouveau = (k: Carte): Carte => (!nouveau || etat.apercu ? k : { ...k, lieux: { ...k.lieux, [NOUVEAU]: nouveau.lieu } });

  // ---------- rendu ----------

  const appliquerVue = () => {
    const v = etat.vue;
    svg.setAttribute("viewBox", `${+v.x.toFixed(2)} ${+v.y.toFixed(2)} ${+v.w.toFixed(2)} ${+v.h.toFixed(2)}`);
    const s = 1 / echelle(svg, v); // repères, numéros et étiquettes gardent la même taille à l'écran
    for (const g of svg.querySelectorAll<SVGGElement>("g[data-pos]")) g.setAttribute("transform", `translate(${g.dataset.pos}) scale(${s.toFixed(4)})`);
    svg.classList.toggle("zoome", v.w < SEUIL_ETIQUETTES);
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

  /** Couches qui dépendent de la carte affichée : royaume, monuments, lieux (et le lieu brouillon, jamais en aperçu). */
  const couches = (k: Carte) => {
    const sel = cle(etat.selection);
    royaume.innerHTML = coucheRoyaume(k, sel);
    titreRoyaume.innerHTML = coucheTitreRoyaume(k);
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
    rendreFocus(zone, focus);
  };

  const liste = (ids: [string, Lieu][]) => ids.length
    ? `<ul>${ids.map(([id, l]) => `<li>${bouton(`lieu:${id}`, l.nom)}</li>`).join("")}</ul>` : '<p class="doux">Aucun lieu posé.</p>';

  const contenu = (k: Carte): string => {
    const s = etat.selection;
    const fs = k.factions ?? {};
    const lieux = Object.entries(k.lieux ?? {});
    const ctrl = (f: string) => (f ? nomFaction(fs, f) : "Aucun contrôle");
    if (!s) return '<p class="doux">Choisissez un arrondissement, un quartier ou un lieu.</p>';
    if (s.type === "factions") {
      const fl = Object.entries(fs).sort((a, b) => (a[1].ordre ?? 99) - (b[1].ordre ?? 99));
      return `<h3>Factions</h3>${fl.length ? `<ul class="legende">${fl.map(([, f]) => `<li><i style="background:${esc(f.couleur)}"></i>${esc(f.nom)}</li>`).join("")}</ul>` : '<p class="doux">Aucune faction.</p>'}`;
    }
    if (s.type === "lieu") {
      const l = k.lieux?.[s.id];
      if (!l && s.id === NOUVEAU) return '<p class="doux">Choisissez un arrondissement, un quartier ou un lieu.</p>'; // brouillon, en aperçu
      return l ? rendus.lieu({ id: s.id, lieu: l, src: k, apercu: etat.apercu, factions: fs }) : '<p class="doux">Ce lieu n\'existe plus.</p>';
    }
    const statutLigne = (st: string | undefined) => (etat.apercu || !st ? "" : `<dt>Statut</dt><dd>${esc(motStatut(st))}</dd>`);
    if (s.type === "arr") {
      const a = k.arrondissements?.[String(s.n)];
      const qs = Object.entries(GEO.qu).filter(([, g]) => g.ar === s.n);
      return `<h3>${esc(GEO.arr[s.n].nom)}${a?.titre ? ` : ${esc(a.titre)}` : ""}</h3>
        <dl><dt>Contrôle</dt><dd>${esc(ctrl(a?.controle ?? ""))}</dd>${statutLigne(a?.statut)}</dl>
        <h4>Quartiers</h4><ul>${qs.map(([c, g]) => `<li>${bouton(`qu:${c}`, g.nom)} <span class="doux">${esc(ctrl(controleQuartier(k, c)))}</span></li>`).join("")}</ul>
        <h4>Lieux</h4>${liste(lieux.filter(([, l]) => l.arr === s.n))}`;
    }
    const g = GEO.qu[s.code];
    const qd = k.quartiers?.[s.code];
    return `<h3>${esc(g.nom)}${qd?.titre ? ` : ${esc(qd.titre)}` : ""}</h3>
      <dl><dt>Arrondissement</dt><dd>${bouton(`arr:${g.ar}`, GEO.arr[g.ar].nom)}</dd><dt>Contrôle</dt><dd>${esc(ctrl(controleQuartier(k, s.code)))}</dd>${statutLigne(qd?.statut)}</dl>
      <h4>Lieux de l'arrondissement</h4>${liste(lieux.filter(([, l]) => l.arr === g.ar))}`;
  };

  const marquer = () => {
    const c = cle(etat.selection);
    for (const e of zone.querySelectorAll("[data-sel]")) e.classList.toggle("sel", c !== "" && e.getAttribute("data-sel") === c);
  };

  const ctxEdition: ContexteEdition = {
    api,
    appliquer: (k) => m.appliquerCarte(k),
    // en aperçu joueurs, aucun message du MJ (une écriture peut revenir pendant l'aperçu)
    message: (t) => { if (!etat.apercu) statut.textContent = t; },
    erreur: (t) => { if (!etat.apercu) alerte.textContent = t; },
    courante: () => (m.carte ? avecNouveau(m.carte) : null),
    actif: (c) => {
      const s = cibleEdition(avecNouveau(m.carte ?? VIDE));
      return s !== null && s.bloc === c.bloc && s.id === c.id;
    },
    lieuCree: (id) => {
      nouveau = null;
      etat.selection = { type: "lieu", id };
      rendre();
      panneau.querySelector<HTMLElement>("[data-champ=nom]")?.focus(); // le bouton « Créer » a disparu : le focus va au nom du lieu créé
    },
    nouveauAnnule: () => {
      nouveau = null;
      if (etat.selection?.type === "lieu" && etat.selection.id === NOUVEAU) etat.selection = null;
      rendre();
    },
    lieuSupprime: (id) => {
      if (etat.selection?.type === "lieu" && etat.selection.id === id) etat.selection = null;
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

  /** L'élément dont le panneau est le formulaire d'édition (jamais en aperçu), ou null. */
  const cibleEdition = (k: Carte): Cible | null => {
    const s = etat.selection;
    if (etat.apercu || !s) return null;
    if (s.type === "lieu") return k.lieux?.[s.id] ? { bloc: "lieux", id: s.id } : null;
    if (s.type === "arr") return { bloc: "arrondissements", id: String(s.n) };
    if (s.type === "qu") return { bloc: "quartiers", id: s.code };
    return null;
  };

  const rendrePanneau = (k = src()) => {
    // hors aperçu, le panneau d'un lieu existant, d'un arrondissement ou d'un quartier est le formulaire d'édition ;
    // l'aperçu reste la vue des joueurs
    const ka = avecNouveau(k);
    const c = cibleEdition(ka);
    panneau.hidden = !etat.selection; // sans sélection, le panneau flottant ne couvre pas la carte
    if (etat.apercu || etat.selection?.type !== "factions") libererFactions(panneau);
    if (c) {
      panneauElement(panneau, c, ka, ctxEdition);
      marquer();
      return;
    }
    libererPanneau(panneau);
    if (etat.selection?.type === "factions" && !etat.apercu) {
      panneauFactions(panneau, ka, ctxEdition);
      marquer();
      return;
    }
    const focus = cleFocus(zone);
    panneau.innerHTML = contenu(k);
    marquer();
    rendreFocus(zone, focus);
  };

  const rendreResultats = (k = src()): [string, Lieu][] => {
    const actif = requete.trim() !== "";
    // la vue des joueurs n'a pas de texte_joueurs : on évite qu'il soit cherché comme « undefined »
    const sure: Carte = { ...k, lieux: Object.fromEntries(Object.entries(k.lieux ?? {}).map(([i, l]) => [i, { ...l, texte: l.texte ?? "", texte_joueurs: l.texte_joueurs ?? "" }])) };
    const trouves = actif ? chercherLieux(sure, requete).slice(0, 8) : [];
    resultats.hidden = !actif;
    resultats.innerHTML = !actif ? "" : trouves.length
      ? `<ul>${trouves.map(([id, l]) => `<li>${bouton(`lieu:${id}`, l.nom)}</li>`).join("")}</ul>` : '<p class="doux">Aucun lieu trouvé.</p>';
    return trouves;
  };

  const rendre = () => {
    const k = src();
    // un lieu devenu invisible (caché en aperçu) ou supprimé n'est plus sélectionné ; le brouillon reste jusqu'à
    // sa création ou « Annuler »
    const s = etat.selection;
    if (s?.type === "lieu" && !k.lieux?.[s.id] && !(s.id === NOUVEAU && nouveau)) etat.selection = null;
    // le panneau Factions n'existe pas en aperçu (il listerait toutes les factions, même absentes de la vue joueurs)
    if (etat.apercu && s?.type === "factions") etat.selection = null;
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
    marquer();
  };

  const surMagasin = () => {
    const v = m.carte?.version;
    if (v === version) return;
    version = v;
    rendre();
  };

  // ---------- sélection ----------

  const choisir = (s: Selection) => {
    etat.selection = s;
    rendrePanneau();
  };

  const activer = (el: Element | null): boolean => {
    const c = el?.closest("[data-sel]")?.getAttribute("data-sel");
    if (!c) return false;
    choisir(lire(c));
    return true;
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
    rendre();
    panneau.querySelector<HTMLInputElement>("[data-champ=nom]")?.focus();
  };

  // ---------- zoom et déplacement ----------

  const borner = () => {
    const v = etat.vue;
    v.w = Math.min(GEO.W, Math.max(GEO.W / ZOOM_MAX, v.w));
    v.h = v.w * (GEO.H / GEO.W);
    v.x = Math.min(GEO.W - v.w, Math.max(0, v.x));
    v.y = Math.min(GEO.H - v.h, Math.max(0, v.y));
    appliquerVue();
  };

  /** Zoome d'un facteur autour du point (fx, fy) de la vue, en fractions de 0 à 1. */
  const zoomer = (facteur: number, fx = 0.5, fy = 0.5) => {
    const v = etat.vue;
    const px = v.x + fx * v.w;
    const py = v.y + fy * v.h;
    v.w = Math.min(GEO.W, Math.max(GEO.W / ZOOM_MAX, v.w * facteur));
    v.h = v.w * (GEO.H / GEO.W);
    v.x = px - fx * v.w;
    v.y = py - fy * v.h;
    borner();
  };

  svg.addEventListener("wheel", (e) => {
    e.preventDefault();
    const v = etat.vue;
    const [px, py] = pointCarte(svg, v, e.clientX, e.clientY);
    const borne = (f: number) => Math.min(1, Math.max(0, f));
    zoomer(e.deltaY < 0 ? 1 / 1.25 : 1.25, borne((px - v.x) / v.w), borne((py - v.y) / v.h));
  }, { passive: false });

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

  // ---------- Montrer aux joueurs ----------

  const montrer = async () => {
    if (btnMontrer.disabled) return;
    btnMontrer.disabled = true; // pas de double envoi pendant 2 s
    statut.textContent = "";
    alerte.textContent = "";
    try {
      await api.montrer("carte");
      statut.textContent = "Demande envoyée : l'hologramme s'ouvre chez les joueurs connectés à Foundry.";
    } catch (e) {
      alerte.textContent = e instanceof ErreurServeur ? e.message : String(e);
    }
    if (ferme) return;
    minuteur = setTimeout(() => (btnMontrer.disabled = false), 2000);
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
    if (t.closest("[data-montrer]")) return void montrer();
    if (t.closest("[data-fermer]")) {
      // l'orbite écoute Échap sur document ; l'écouteur de la carte, posé sur zone, ne voit pas cet évènement
      document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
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
    activer(t);
  };
  zone.addEventListener("click", surClic);

  champ.addEventListener("input", () => {
    requete = champ.value;
    rendreResultats();
  });

  const surTouche = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (e.key === "Escape") {
      if (pose) {
        e.stopPropagation();
        modePose(false);
        return;
      }
      if (etat.selection) {
        etat.selection = null;
        e.stopPropagation();
        rendrePanneau();
      }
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
        choisir({ type: "lieu", id: premier[0] });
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
    fermerEdition(panneau);
    fermerFactions(panneau);
    desabonner();
    clearTimeout(minuteur);
    finGlisse?.();
    window.removeEventListener("resize", surRedim);
    observateur?.disconnect();
    etatsCarte.delete(zone);
  };
}
