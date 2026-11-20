// Plan Carte : formulaire d'un lieu existant (nom, type, faction, textes) et boutons Révéler / Cacher.
// Version 3a : pas de pose ni de suppression de lieu. `lon`, `lat` et `arr` ne changent jamais.
// Le panneau n'est jamais refait sous un champ de texte en cours de frappe ; le plan Carte ne l'appelle pas en aperçu.
// Un brouillon est gardé par lieu jusqu'à l'enregistrement réussi de ce lieu : changer de lieu, de quartier ou
// passer en aperçu ne l'efface pas. Les champs non modifiés viennent toujours de la copie la plus récente du magasin.
import { ErreurServeur, type Api } from "../api";
import { TYPES_LIEU } from "../domaine/carte";
import { cleFocus, esc, rendreFocus } from "../outils";
import { creerReport, type Report } from "../outils/report";
import type { Carte, Lieu, TypeLieu } from "../types";

export interface ContexteEdition {
  api: Pick<Api, "ecrireElementCarte">;
  /** Passe la carte renvoyée par le serveur au magasin. */
  appliquer(k: Carte): void;
  /** Texte de `[role=status]`. */
  message(t: string): void;
  /** Texte de `[role=alert]`. */
  erreur(t: string): void;
  /** La copie la plus récente de la carte du magasin. */
  courante(): Carte | null;
  /** Vrai tant que ce lieu est affiché en mode MJ (jamais en aperçu joueurs). */
  actif(id: string): boolean;
}

const CHAMPS = ["nom", "type", "faction", "texte", "texte_joueurs"] as const;
type Champ = (typeof CHAMPS)[number];
type Champs = Record<Champ, string>;

interface Etat {
  el: HTMLElement;
  ctx: ContexteEdition;
  id: string | null;
  brouillons: Map<string, Map<Champ, string>>; // par lieu : champs modifiés pas encore enregistrés
  rendu: Partial<Champs>; // valeurs écrites dans le formulaire affiché
  rendId: string | null; // lieu du formulaire affiché
  occupes: Set<string>; // lieux dont une écriture est en cours
  report: Report; // rendu reporté pendant la frappe
  ferme: boolean;
  ecouteurs: [string, EventListener][];
}

const etats = new WeakMap<HTMLElement, Etat>();

const message = (e: unknown) => (e instanceof ErreurServeur ? e.message : String(e));

type ChampHtml = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const champDe = (el: HTMLElement, c: Champ) => el.querySelector<ChampHtml>(`[data-champ=${c}]`);

function formulaire(id: string, l: Lieu, k: Carte, st: Etat): string {
  const b = st.brouillons.get(id);
  const v = (c: Champ) => b?.get(c) ?? String(l[c] ?? "");
  st.rendu = Object.fromEntries(CHAMPS.map((c) => [c, v(c)])) as Champs;
  st.rendId = id;
  const factions = Object.entries(k.factions ?? {}).sort((a, b) => (a[1].ordre ?? 99) - (b[1].ordre ?? 99));
  const fac = v("faction");
  const inconnue = fac && !k.factions?.[fac] ? `<option value="${esc(fac)}" selected>${esc(fac)}</option>` : "";
  const types = Object.entries(TYPES_LIEU).map(([t, [mot]]) => `<option value="${esc(t)}"${t === v("type") ? " selected" : ""}>${esc(mot)}</option>`).join("");
  const facs = factions.map(([f, fa]) => `<option value="${esc(f)}"${f === fac ? " selected" : ""}>${esc(fa.nom)}</option>`).join("");
  const arr = `<button type="button" class="lien" data-sel="arr:${l.arr}">${l.arr}</button>`;
  return `<h3>${esc(l.nom)}</h3>
    <p class="doux">Arrondissement ${arr} · ${l.pj ? "Révélé aux joueurs" : "Caché aux joueurs"}</p>
    <div class="lieu-form" data-lieu="${esc(id)}">
      <label>Nom <input type="text" data-champ="nom" maxlength="80" autocomplete="off" value="${esc(v("nom"))}"></label>
      <label>Type <select data-champ="type">${types}</select></label>
      <label>Faction <select data-champ="faction"><option value="">Aucune</option>${inconnue}${facs}</select></label>
      <label>Description (MJ) <textarea data-champ="texte" rows="4" maxlength="2000">\n${esc(v("texte"))}</textarea></label>
      <label>Texte pour les joueurs <textarea data-champ="texte_joueurs" rows="3" maxlength="2000">\n${esc(v("texte_joueurs"))}</textarea></label>
      <div class="actions">
        <button type="button" data-action="enregistrer">Enregistrer</button>
        <button type="button" data-action="${l.pj ? "cacher" : "reveler"}">${l.pj ? "Cacher aux joueurs" : "Révéler aux joueurs"}</button>
      </div>
    </div>`;
}

/** Un champ de texte du formulaire a le focus et contient une saisie pas encore enregistrée. */
function saisieEnCours(st: Etat): boolean {
  const a = document.activeElement;
  return (a instanceof HTMLTextAreaElement || (a instanceof HTMLInputElement && a.type === "text"))
    && st.el.contains(a) && a.value !== a.defaultValue;
}

const norm = (t: string) => t.replace(/\r\n/g, "\n");

/** Range (ou retire, si elle égale la valeur du serveur) la saisie d'un champ dans le brouillon du lieu `id`. */
function noter(st: Etat, id: string, c: Champ, valeur: string) {
  let b = st.brouillons.get(id);
  const serveur = String(st.ctx.courante()?.lieux?.[id]?.[c] ?? "");
  if (norm(valeur) === norm(serveur)) {
    b?.delete(c);
    if (b && !b.size) st.brouillons.delete(id);
    return;
  }
  if (!b) st.brouillons.set(id, (b = new Map()));
  b.set(c, valeur);
}

/** Range dans le brouillon du lieu affiché les champs modifiés dans le formulaire (même sans événement `input`). */
function capter(st: Etat) {
  const id = st.rendId;
  if (!id) return;
  for (const c of CHAMPS) {
    const e = champDe(st.el, c);
    const r = st.rendu[c];
    if (!e || r === undefined || norm(e.value) === norm(r)) continue;
    noter(st, id, c, e.value);
  }
}

function dessiner(st: Etat, k: Carte) {
  const { el } = st;
  capter(st);
  const l = st.id ? k.lieux?.[st.id] : undefined;
  st.report.oublier();
  if (!st.id || !l) {
    st.rendId = null;
    el.innerHTML = '<p class="doux">Ce lieu n\'existe plus.</p>';
    return;
  }
  const focus = cleFocus(el);
  el.innerHTML = formulaire(st.id, l, k, st);
  rendreFocus(el, focus);
}

/** Refait le panneau, sauf si une saisie est en cours ou si le lieu n'est plus affiché en mode MJ. */
function rerendre(st: Etat) {
  if (affichable(st)) st.report.demander();
}

/** La carte à dessiner, ou null si le panneau est fermé ou n'affiche plus ce lieu en mode MJ. */
function affichable(st: Etat): Carte | null {
  const k = st.ctx.courante();
  return st.ferme || !st.id || !k || !st.ctx.actif(st.id) ? null : k;
}

/** Rendu reporté : jamais sous un champ actif (Alt-Tab : focusout sans nouvelle cible, le champ garde le focus). */
function rendreMaintenant(st: Etat) {
  const k = affichable(st);
  if (k && !saisieEnCours(st)) dessiner(st, k);
}

/** Écrit le lieu complet (ce que le MJ voit) à partir de la copie la plus récente du magasin. */
async function ecrire(st: Etat, pj: boolean | null, ok: string) {
  const { ctx } = st;
  const id = st.id;
  if (!id) return;
  if (st.occupes.has(id)) {
    ctx.message("Enregistrement en cours…");
    return;
  }
  ctx.erreur("");
  ctx.message("");
  const l = ctx.courante()?.lieux?.[id];
  if (!l) {
    ctx.erreur("Ce lieu n'existe plus.");
    return;
  }
  capter(st);
  const b = st.brouillons.get(id);
  const v = Object.fromEntries(CHAMPS.map((c) => [c, b?.get(c) ?? String(l[c] ?? "")])) as Champs;
  if (!v.nom.trim()) {
    ctx.erreur("Donne un nom au lieu.");
    return;
  }
  const doc: Lieu = { ...l, nom: v.nom.trim(), type: v.type as TypeLieu, faction: v.faction, texte: v.texte, texte_joueurs: v.texte_joueurs };
  if (pj !== null) doc.pj = pj;
  st.occupes.add(id);
  try {
    const r = await ctx.api.ecrireElementCarte("lieux", id, doc);
    if (r) ctx.appliquer(r);
    const reste = st.brouillons.get(id);
    if (reste) {
      for (const c of CHAMPS) if (reste.get(c) === v[c]) reste.delete(c);
      if (!reste.size) st.brouillons.delete(id);
    }
    // le formulaire affiché (peut-être gardé tel quel, focus en cours) correspond désormais à ce qui est enregistré
    if (st.rendId === id) for (const c of CHAMPS) {
      const e = champDe(st.el, c);
      if (e && norm(e.value) === norm(v[c])) st.rendu[c] = e.value;
    }
    ctx.message(ok);
  } catch (e) {
    ctx.erreur(message(e));
  } finally {
    st.occupes.delete(id);
  }
  if (!st.ferme && st.id === id) rerendre(st);
}

const enregistrer = (st: Etat) => ecrire(st, null, "Lieu enregistré.");
const reveler = (st: Etat, v: boolean) => ecrire(st, v, v ? "Lieu révélé aux joueurs." : "Lieu caché aux joueurs.");

function installer(el: HTMLElement, ctx: ContexteEdition): Etat {
  const st: Etat = { el, ctx, id: null, brouillons: new Map(), rendu: {}, rendId: null, occupes: new Set(),
    report: creerReport(el, () => rendreMaintenant(st), () => saisieEnCours(st)), ferme: false, ecouteurs: [] };
  const sur = (type: string, f: (e: never) => void) => {
    el.addEventListener(type, f as EventListener);
    st.ecouteurs.push([type, f as EventListener]);
  };

  sur("click", (e: MouseEvent) => {
    const b = (e.target as Element).closest<HTMLElement>("button[data-action]");
    if (!b || !el.contains(b)) return;
    // le rendu reporté se fait après l'action, jamais entre mousedown et mouseup
    st.report.apresClic();
    const a = b.dataset.action;
    if (a === "enregistrer") void enregistrer(st);
    else if (a === "reveler" || a === "cacher") void reveler(st, a === "reveler");
  });

  sur("input", (e: Event) => {
    const t = e.target;
    const c = t instanceof HTMLElement ? (t.dataset.champ as Champ | undefined) : undefined;
    if (!c || !CHAMPS.includes(c) || !st.id) return;
    noter(st, st.id, c, (t as ChampHtml).value);
  });

  sur("keydown", (e: KeyboardEvent) => {
    const t = e.target;
    if (e.key === "Escape" && (t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && t.type === "text"))) {
      // Échap dans un champ : le champ perd le focus, la sélection du plan reste
      e.stopPropagation();
      t.blur();
      return;
    }
    if (e.key === "Enter" && t instanceof HTMLInputElement && t.dataset.champ === "nom") {
      e.preventDefault();
      void enregistrer(st);
    }
  });

  sur("focusout", (e: FocusEvent) => {
    st.report.sortie(e); // un clic en cours dans le panneau : rendu après l'action (apresClic)
  });

  etats.set(el, st);
  return st;
}

/** Affiche le formulaire du lieu `id` dans `el` (k : la carte affichée). */
export function panneauLieu(el: HTMLElement, id: string, k: Carte, ctx: ContexteEdition): void {
  const st = etats.get(el) ?? installer(el, ctx);
  st.ctx = ctx;
  if (st.id !== id) {
    capter(st);
    st.id = id;
    st.report.oublier();
  } else if (saisieEnCours(st)) {
    st.report.demander();
    return;
  }
  dessiner(st, k);
}

/** Le panneau affiche autre chose qu'un lieu modifiable : les brouillons sont gardés pour le retour au lieu. */
export function libererLieu(el: HTMLElement): void {
  const st = etats.get(el);
  if (!st) return;
  capter(st);
  st.id = null;
  st.rendId = null;
  st.report.oublier();
}

/** Retire les écouteurs du panneau (fermeture du plan). */
export function fermerEdition(el: HTMLElement): void {
  const st = etats.get(el);
  if (!st) return;
  st.ferme = true;
  for (const [t, f] of st.ecouteurs) el.removeEventListener(t, f);
  etats.delete(el);
}
