// Plan Carte : formulaire d'un lieu existant (nom, type, faction, textes) et boutons Révéler / Cacher.
// Version 3a : pas de pose ni de suppression de lieu. `lon`, `lat` et `arr` ne changent jamais.
// Le panneau n'est jamais refait sous un champ de texte en cours de frappe ; le plan Carte ne l'appelle pas en aperçu.
import { ErreurServeur, type Api } from "../api";
import { TYPES_LIEU } from "../domaine/carte";
import { cleFocus, esc, rendreFocus } from "../outils";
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
  saisies: Map<Champ, string>; // texte tapé pas encore enregistré
  enVol: Set<Champ>; // champs en cours d'écriture
  echecs: Set<Champ>; // dernière écriture refusée : le texte tapé reste
  reporte: boolean; // un rendu attend la sortie du champ en cours de frappe
  occupe: boolean;
  ferme: boolean;
  ecouteurs: [string, EventListener][];
}

const etats = new WeakMap<HTMLElement, Etat>();

const message = (e: unknown) => (e instanceof ErreurServeur ? e.message : String(e));

type ChampHtml = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const champDe = (el: HTMLElement, c: Champ) => el.querySelector<ChampHtml>(`[data-champ=${c}]`);

function formulaire(id: string, l: Lieu, k: Carte, st: Etat): string {
  const v = (c: Champ) => st.saisies.get(c) ?? String(l[c] ?? "");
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

function dessiner(st: Etat, k: Carte) {
  const { el } = st;
  const l = st.id ? k.lieux?.[st.id] : undefined;
  st.reporte = false;
  if (!st.id || !l) {
    el.innerHTML = '<p class="doux">Ce lieu n\'existe plus.</p>';
    return;
  }
  const focus = cleFocus(el);
  el.innerHTML = formulaire(st.id, l, k, st);
  rendreFocus(el, focus);
}

/** Refait le panneau, sauf si une saisie est en cours ou si le lieu n'est plus affiché en mode MJ. */
function rerendre(st: Etat) {
  const k = st.ctx.courante();
  if (st.ferme || !st.id || !k || !st.ctx.actif(st.id)) return;
  if (saisieEnCours(st)) {
    st.reporte = true;
    return;
  }
  dessiner(st, k);
}

function lireChamps(el: HTMLElement): Champs | null {
  const r: Partial<Champs> = {};
  for (const c of CHAMPS) {
    const e = champDe(el, c);
    if (!e) return null;
    r[c] = e.value;
  }
  return r as Champs;
}

/** Écrit le lieu complet à partir de la copie la plus récente du magasin. */
async function ecrire(st: Etat, champs: Champ[], pj: boolean | null, ok: string) {
  const { ctx, el } = st;
  const id = st.id;
  if (!id || st.occupe) return;
  const brut = lireChamps(el);
  if (!brut) return;
  ctx.erreur("");
  ctx.message("");
  if (pj === null && !brut.nom.trim()) {
    ctx.erreur("Donne un nom au lieu.");
    return;
  }
  const l = ctx.courante()?.lieux?.[id];
  if (!l) {
    ctx.erreur("Ce lieu n'existe plus.");
    return;
  }
  const maj: Partial<Lieu> = pj === null
    ? { nom: brut.nom.trim(), type: brut.type as TypeLieu, faction: brut.faction, texte: brut.texte, texte_joueurs: brut.texte_joueurs }
    : { pj, texte_joueurs: brut.texte_joueurs };
  for (const c of champs) {
    st.saisies.set(c, brut[c]);
    st.enVol.add(c);
    st.echecs.delete(c);
  }
  st.occupe = true;
  try {
    const r = await ctx.api.ecrireElementCarte("lieux", id, { ...l, ...maj });
    if (r) ctx.appliquer(r);
    for (const c of champs) st.saisies.delete(c);
    ctx.message(ok);
  } catch (e) {
    for (const c of champs) st.echecs.add(c);
    ctx.erreur(message(e));
  } finally {
    for (const c of champs) st.enVol.delete(c);
    st.occupe = false;
  }
  if (!st.ferme && st.id === id) rerendre(st);
}

const TOUS: Champ[] = [...CHAMPS];
const enregistrer = (st: Etat) => ecrire(st, TOUS, null, "Lieu enregistré.");
const reveler = (st: Etat, v: boolean) => ecrire(st, ["texte_joueurs"], v, v ? "Lieu révélé aux joueurs." : "Lieu caché aux joueurs.");

function installer(el: HTMLElement, ctx: ContexteEdition): Etat {
  const st: Etat = { el, ctx, id: null, saisies: new Map(), enVol: new Set(), echecs: new Set(), reporte: false, occupe: false, ferme: false, ecouteurs: [] };
  const sur = (type: string, f: (e: never) => void) => {
    el.addEventListener(type, f as EventListener);
    st.ecouteurs.push([type, f as EventListener]);
  };

  sur("click", (e: MouseEvent) => {
    const b = (e.target as Element).closest<HTMLElement>("button[data-action]");
    if (!b || !el.contains(b)) return;
    // le rendu reporté se fait après l'action, jamais entre mousedown et mouseup
    if (st.reporte) queueMicrotask(() => { if (st.reporte) rerendre(st); });
    const a = b.dataset.action;
    if (a === "enregistrer") void enregistrer(st);
    else if (a === "reveler" || a === "cacher") void reveler(st, a === "reveler");
  });

  sur("input", (e: Event) => {
    const t = e.target;
    const c = t instanceof HTMLElement ? (t.dataset.champ as Champ | undefined) : undefined;
    if (c && CHAMPS.includes(c)) st.saisies.set(c, (t as ChampHtml).value);
  });

  sur("keydown", (e: KeyboardEvent) => {
    const t = e.target;
    if (e.key === "Enter" && t instanceof HTMLInputElement && t.dataset.champ === "nom") {
      e.preventDefault();
      void enregistrer(st);
    }
  });

  sur("focusout", (e: FocusEvent) => {
    const vers = e.relatedTarget;
    if (vers instanceof Node && el.contains(vers)) return; // un clic en cours dans le panneau : rendu après l'action
    // le focus quitte le formulaire : saisie abandonnée, le serveur reprend la main (sauf écriture en cours ou refusée)
    for (const c of [...st.saisies.keys()]) if (!st.enVol.has(c) && !st.echecs.has(c)) st.saisies.delete(c);
    if (st.reporte) rerendre(st);
  });

  etats.set(el, st);
  return st;
}

/** Affiche le formulaire du lieu `id` dans `el` (k : la carte affichée). */
export function panneauLieu(el: HTMLElement, id: string, k: Carte, ctx: ContexteEdition): void {
  const st = etats.get(el) ?? installer(el, ctx);
  st.ctx = ctx;
  if (st.id !== id) {
    st.id = id;
    st.saisies.clear();
    st.enVol.clear();
    st.echecs.clear();
    st.reporte = false;
  } else if (saisieEnCours(st)) {
    st.reporte = true;
    return;
  }
  dessiner(st, k);
}

/** Le panneau affiche autre chose qu'un lieu modifiable : les brouillons sont oubliés. */
export function libererLieu(el: HTMLElement): void {
  const st = etats.get(el);
  if (!st) return;
  st.id = null;
  st.reporte = false;
  st.saisies.clear();
  st.echecs.clear();
}

/** Retire les écouteurs du panneau (fermeture du plan). */
export function fermerEdition(el: HTMLElement): void {
  const st = etats.get(el);
  if (!st) return;
  st.ferme = true;
  for (const [t, f] of st.ecouteurs) el.removeEventListener(t, f);
  etats.delete(el);
}
