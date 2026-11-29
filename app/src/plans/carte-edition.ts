// Plan Carte : formulaire d'un élément de carte. Trois genres : un lieu existant (nom, type, faction, textes,
// boutons Révéler / Cacher), un arrondissement et un quartier (contrôle, statut, textes ; jamais `pj`).
// Un lieu existant ne bouge jamais (`lon`, `lat` et `arr` restent) ; il se supprime en deux clics.
// Le lieu brouillon `NOUVEAU` (posé sur le plan, pas encore créé) a son propre formulaire : « Créer le lieu » l'écrit
// sous un identifiant tiré de son nom, jamais sous `NOUVEAU`.
// Le panneau n'est jamais refait sous un champ de texte en cours de frappe ; le plan Carte ne l'appelle pas en aperçu.
// Un brouillon est gardé par élément (clé "<bloc>:<id>") jusqu'à l'enregistrement réussi de cet élément : changer
// de sélection ou passer en aperçu ne l'efface pas. Les champs non modifiés viennent toujours de la copie la plus
// récente du magasin.
import { ErreurServeur, type Api } from "../api";
import { campDe, controleQuartier, factionsParOrdre, GEO, STATUTS, TYPES_LIEU } from "../domaine/carte";
import { nouvelId } from "../domaine/ids";
import { cleFocus, esc, rendreFocus } from "../outils";
import { creerReport, type Report } from "../outils/report";
import type { Arrondissement, Carte, Lieu, Quartier, TypeLieu } from "../types";

export type Cible = { bloc: "lieux"; id: string } | { bloc: "arrondissements"; id: string } | { bloc: "quartiers"; id: string };
type Bloc = Cible["bloc"];

/** Identifiant interne du lieu brouillon posé sur le plan ; jamais envoyé au serveur. */
export const NOUVEAU = "__nouveau";

export interface ContexteEdition {
  api: Pick<Api, "ecrireElementCarte" | "supprimerElementCarte">;
  /** Passe la carte renvoyée par le serveur au magasin. */
  appliquer(k: Carte): void;
  /** Texte de `[role=status]`. */
  message(t: string): void;
  /** Texte de `[role=alert]`. */
  erreur(t: string): void;
  /** La copie la plus récente de la carte du magasin. */
  courante(): Carte | null;
  /** Vrai tant que cet élément est affiché en mode MJ (jamais en aperçu joueurs). */
  actif(cible: Cible): boolean;
  /** Le lieu brouillon vient d'être créé sous l'identifiant `id` (à sélectionner). */
  lieuCree(id: string): void;
  /** « Annuler » : le lieu brouillon est abandonné. */
  nouveauAnnule(): void;
  /** Le lieu `id` vient d'être supprimé. */
  lieuSupprime(id: string): void;
  /** La création du lieu brouillon commence (true) ou se termine (false), réussie ou non. */
  creationEnCours(actif: boolean): void;
}

type Valeurs = Record<string, string>;
type Doc = Record<string, unknown>;

/** Ce qui distingue un genre d'élément : ses champs, sa valeur dans la carte, son formulaire, son écriture. */
interface Genre {
  champs: readonly string[];
  /** L'élément tel que le serveur le connaît, avec ses valeurs par défaut s'il est absent ; undefined s'il ne peut pas être édité. */
  element(k: Carte | null, id: string): Doc | undefined;
  formulaire(id: string, e: Doc, v: (c: string) => string, k: Carte, confirmer: boolean): string;
  /** Le document écrit, ou un message d'erreur. */
  doc(e: Doc, v: Valeurs, k: Carte | null, id: string): Doc | string;
  ok: string;
  absent: string;
}

const nomFaction = (k: Carte, f: string) => k.factions?.[f]?.nom ?? f;
const lien = (sel: string, texte: string) => `<button type="button" class="lien" data-sel="${esc(sel)}">${esc(texte)}</button>`;

/** Options d'un contrôle : la première, une faction inconnue gardée telle quelle, puis les factions par `ordre`. */
function optionsControle(k: Carte, val: string, premiere: string): string {
  const fs = factionsParOrdre(k);
  const inconnue = val && !k.factions?.[val] ? `<option value="${esc(val)}" selected>${esc(val)}</option>` : "";
  return `<option value="">${esc(premiere)}</option>${inconnue}`
    + fs.map(([f, fa]) => `<option value="${esc(f)}"${f === val ? " selected" : ""}>${esc(fa.nom)}</option>`).join("");
}

/**
 * Options du statut : la valeur du serveur, si elle est inconnue (même vide), apparaît telle quelle en première option,
 * même quand le brouillon a choisi un statut connu (le MJ peut y revenir sans enregistrer).
 */
function optionsStatut(val: string, serveur: string): string {
  const connus = Object.entries(STATUTS);
  const inconnues = [...new Set([serveur, val])].filter((x) => !connus.some(([s]) => s === x));
  return inconnues.map((x) => `<option value="${esc(x)}"${x === val ? " selected" : ""}>${esc(x)}</option>`).join("") + connus.map(([s, mot]) => `<option value="${esc(s)}"${s === val ? " selected" : ""}>${esc(mot)}</option>`).join("");
}

const texte = (c: string, label: string, v: (c: string) => string, rows: number, max = 3000) =>
  `<label>${label} <textarea data-champ="${c}" rows="${rows}" maxlength="${max}">\n${esc(v(c))}</textarea></label>`;
const ligne = (c: string, label: string, v: (c: string) => string, max: number) =>
  `<label>${label} <input type="text" data-champ="${c}" maxlength="${max}" autocomplete="off" value="${esc(v(c))}"></label>`;

const listeLieux = (k: Carte, arr: number) => {
  const ls = Object.entries(k.lieux ?? {}).filter(([id, l]) => id !== NOUVEAU && l.arr === arr);
  return ls.length ? `<ul>${ls.map(([id, l]) => `<li>${lien(`lieu:${id}`, l.nom)}</li>`).join("")}</ul>` : '<p class="doux">Aucun lieu posé.</p>';
};

const ctrlLu = (k: Carte, f: string) => (f ? nomFaction(k, f) : "À définir");

const GENRES: Record<Bloc, Genre> = {
  lieux: {
    champs: ["nom", "type", "faction", "texte", "texte_joueurs"],
    element: (k, id) => k?.lieux?.[id] as Doc | undefined,
    formulaire(id, e, v, k, confirmer) {
      const l = e as unknown as Lieu;
      const neuf = id === NOUVEAU;
      const types = Object.entries(TYPES_LIEU).map(([t, [mot]]) => `<option value="${esc(t)}"${t === v("type") ? " selected" : ""}>${esc(mot)}</option>`).join("");
      // arr 0 : hors de tout quartier, pas de lien (aucun arrondissement 0)
      const arr = l.arr ? `Arrondissement ${lien(`arr:${l.arr}`, String(l.arr))}` : "Hors des quartiers";
      const actions = neuf
        ? `<button type="button" data-action="creer">Créer le lieu</button>
        <button type="button" data-action="annuler">Annuler</button>`
        : `<button type="button" data-action="enregistrer">Enregistrer</button>
        <button type="button" data-action="${l.pj ? "cacher" : "reveler"}">${l.pj ? "Cacher aux joueurs" : "Révéler aux joueurs"}</button>
        <button type="button" class="danger" data-action="supprimer">Supprimer le lieu</button>
        ${confirmer ? '<button type="button" class="danger" data-action="confirmer">Confirmer la suppression</button>' : ""}`;
      return `<h3>${neuf ? "Nouveau lieu" : esc(l.nom)}</h3>
    <p class="doux">${arr} · ${l.pj ? "Révélé aux joueurs" : "Caché aux joueurs"}</p>
    <div class="lieu-form" data-lieu="${esc(id)}">
      ${ligne("nom", "Nom", v, 120)}
      <label>Type <select data-champ="type">${types}</select></label>
      <label>Faction <select data-champ="faction">${optionsControle(k, v("faction"), "Aucune")}</select></label>
      ${texte("texte", "Description (MJ)", v, 4)}
      ${texte("texte_joueurs", "Texte pour les joueurs", v, 3)}
      <div class="actions">
        ${actions}
      </div>
    </div>`;
    },
    doc(e, v) {
      if (!v.nom.trim()) return "Donne un nom au lieu.";
      return { ...e, nom: v.nom.trim(), type: v.type as TypeLieu, faction: v.faction, texte: v.texte, texte_joueurs: v.texte_joueurs };
    },
    ok: "Lieu enregistré.",
    absent: "Ce lieu n'existe plus.",
  },
  arrondissements: {
    champs: ["controle", "camp", "statut", "titre", "resume", "lieux", "notes"],
    element(k, id) {
      if (!GEO.arr[id]) return undefined;
      const a = k?.arrondissements?.[id];
      const defaut: Arrondissement = { controle: "", pj: false, titre: "", resume: "", notes: "", statut: "a_definir", lieux: "" };
      // `camp` : le choix du MJ s'il tranche l'égalité en cours, sinon « À trancher » (vide)
      const c = campDe(k, id);
      return { ...(a ?? defaut), camp: c.tranche ? (c.camp ?? "") : "" } as unknown as Doc;
    },
    formulaire(id, e, v, k) {
      const n = Number(id);
      const titre = String(e.titre ?? "");
      const qs = Object.entries(GEO.qu).filter(([, g]) => g.ar === n);
      const { camp, egalite } = campDe(k, id);
      const joints = egalite.length > 1 ? `${egalite.slice(0, -1).join(", ")} et ${egalite[egalite.length - 1]}` : egalite[0];
      const ligneCamp = egalite.length
        ? `<label>Camp (égalité) <select data-champ="camp"><option value="">À trancher</option>${egalite.map((c) => `<option value="${esc(c)}"${c === v("camp") ? " selected" : ""}>${esc(c)}</option>`).join("")}</select></label>
      <p class="doux">${esc(joints)} à égalité</p>`
        : `<p class="doux">Camp : ${camp ? esc(camp) : "aucun"}</p>`;
      return `<p class="doux">${esc(GEO.arr[id].nom)}</p>
    <h3>${titre ? esc(titre) : `Paris ${n}<sup>${n === 1 ? "er" : "e"}</sup>`}</h3>
    <div class="lieu-form" data-zone="arrondissements:${esc(id)}">
      <label>Contrôle <select data-champ="controle">${optionsControle(k, v("controle"), "À définir")}</select></label>
      ${ligneCamp}
      <label>Statut <select data-champ="statut">${optionsStatut(v("statut"), String(e.statut ?? ""))}</select></label>
      ${ligne("titre", "Titre de la fiche", v, 120)}
      ${texte("resume", "Situation", v, 4, 3000)}
      ${texte("lieux", "Lieux et repères de la campagne", v, 3, 1000)}
      ${texte("notes", "Notes du MJ", v, 4, 3000)}
      <div class="actions"><button type="button" data-action="enregistrer">Enregistrer</button></div>
    </div>
    <h4>Quartiers</h4><ul>${qs.map(([c, g]) => `<li>${lien(`qu:${c}`, g.nom)} <span class="doux">${esc(ctrlLu(k, controleQuartier(k, c)))}</span></li>`).join("")}</ul>
    <h4>Lieux</h4>${listeLieux(k, n)}`;
    },
    doc(e, v, k, id) {
      // le serveur conserve le choix existant d'un document sans clé `camp` : on ne l'envoie que si la fiche a montré la liste
      const { camp: _, ...reste } = e;
      const doc = { ...reste, controle: v.controle, statut: v.statut, titre: v.titre, resume: v.resume, lieux: v.lieux, notes: v.notes };
      return campDe(k, id).egalite.length ? { ...doc, camp: v.camp } : doc;
    },
    ok: "Arrondissement enregistré.",
    absent: "Cet arrondissement n'existe pas.",
  },
  quartiers: {
    champs: ["controle", "statut", "titre", "resume", "notes"],
    element(k, id) {
      const g = GEO.qu[id];
      if (!g) return undefined;
      const q = k?.quartiers?.[id];
      const defaut: Quartier = { ar: g.ar, nom: g.nom, controle: "", pj: false, titre: "", resume: "", notes: "", statut: "a_definir" };
      return (q ?? defaut) as unknown as Doc;
    },
    formulaire(id, e, v, k) {
      const g = GEO.qu[id];
      const herite = ctrlLu(k, k.arrondissements?.[String(g.ar)]?.controle ?? "");
      return `<p class="doux">${esc(g.nom)} · ${lien(`arr:${g.ar}`, GEO.arr[g.ar]?.nom ?? String(g.ar))}</p>
    <h3>${esc(String(e.titre ?? "") || g.nom)}</h3>
    <div class="lieu-form" data-zone="quartiers:${esc(id)}">
      <label>Contrôle <select data-champ="controle">${optionsControle(k, v("controle"), `Comme l'arrondissement (${herite})`)}</select></label>
      <label>Statut <select data-champ="statut">${optionsStatut(v("statut"), String(e.statut ?? ""))}</select></label>
      ${ligne("titre", "Titre", v, 120)}
      ${texte("resume", "Situation", v, 4, 3000)}
      ${texte("notes", "Notes du MJ", v, 4, 3000)}
      <div class="actions"><button type="button" data-action="enregistrer">Enregistrer</button></div>
    </div>
    <h4>Lieux de l'arrondissement</h4>${listeLieux(k, g.ar)}`;
    },
    doc: (e, v) => ({ ...e, controle: v.controle, statut: v.statut, titre: v.titre, resume: v.resume, notes: v.notes }),
    ok: "Quartier enregistré.",
    absent: "Ce quartier n'existe pas.",
  },
};

const cleDe = (c: Cible) => `${c.bloc}:${c.id}`;

interface Etat {
  el: HTMLElement;
  ctx: ContexteEdition;
  cible: Cible | null;
  brouillons: Map<string, Map<string, string>>; // par élément ("<bloc>:<id>") : champs modifiés pas encore enregistrés
  rendu: Partial<Valeurs>; // valeurs écrites dans le formulaire affiché
  rendCible: Cible | null; // élément du formulaire affiché
  occupes: Set<string>; // éléments dont une écriture est en cours
  aConfirmer: string | null; // élément ("<bloc>:<id>") dont la suppression attend sa confirmation
  report: Report; // rendu reporté pendant la frappe
  ferme: boolean;
  ecouteurs: [string, EventListener][];
}

const etats = new WeakMap<HTMLElement, Etat>();

const message = (e: unknown) => (e instanceof ErreurServeur ? e.message : String(e));

type ChampHtml = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const champDe = (el: HTMLElement, c: string) => el.querySelector<ChampHtml>(`[data-champ=${c}]`);

/** Valeur d'un champ dans la copie la plus récente du magasin (avec les défauts d'une zone absente). */
const serveur = (st: Etat, c: Cible, champ: string) => String(GENRES[c.bloc].element(st.ctx.courante(), c.id)?.[champ] ?? "");

/** Un champ de texte du formulaire a le focus et contient une saisie pas encore enregistrée. */
function saisieEnCours(st: Etat): boolean {
  const a = document.activeElement;
  return (a instanceof HTMLTextAreaElement || (a instanceof HTMLInputElement && a.type === "text"))
    && st.el.contains(a) && a.value !== a.defaultValue;
}

const norm = (t: string) => t.replace(/\r\n/g, "\n");

/** Range (ou retire, si elle égale la valeur du serveur) la saisie d'un champ dans le brouillon de l'élément `c`. */
function noter(st: Etat, c: Cible, champ: string, valeur: string) {
  const cle = cleDe(c);
  let b = st.brouillons.get(cle);
  if (norm(valeur) === norm(serveur(st, c, champ))) {
    b?.delete(champ);
    if (b && !b.size) st.brouillons.delete(cle);
    return;
  }
  if (!b) st.brouillons.set(cle, (b = new Map()));
  b.set(champ, valeur);
}

/** Range dans le brouillon de l'élément affiché les champs modifiés dans le formulaire (même sans événement `input`). */
function capter(st: Etat) {
  const c = st.rendCible;
  if (!c) return;
  for (const champ of GENRES[c.bloc].champs) {
    const e = champDe(st.el, champ);
    const r = st.rendu[champ];
    if (!e || r === undefined || norm(e.value) === norm(r)) continue;
    noter(st, c, champ, e.value);
  }
}

/** Valeurs de l'élément `c` : son brouillon, sinon l'élément `e`. */
function valeurs(st: Etat, c: Cible, e: Doc): Valeurs {
  const b = st.brouillons.get(cleDe(c));
  return Object.fromEntries(GENRES[c.bloc].champs.map((ch) => [ch, b?.get(ch) ?? String(e[ch] ?? "")]));
}

function dessiner(st: Etat, k: Carte) {
  const { el } = st;
  capter(st);
  st.report.oublier();
  const c = st.cible;
  const g = c ? GENRES[c.bloc] : null;
  const e = c && g ? g.element(k, c.id) : undefined;
  if (!c || !g || !e) {
    st.rendCible = null;
    el.innerHTML = `<p class="doux">${esc(g?.absent ?? GENRES.lieux.absent)}</p>`;
    return;
  }
  const v = valeurs(st, c, e);
  st.rendu = { ...v };
  st.rendCible = c;
  const focus = cleFocus(el);
  el.innerHTML = g.formulaire(c.id, e, (ch) => v[ch] ?? "", k, st.aConfirmer === cleDe(c));
  rendreFocus(el, focus);
}

/** Refait le panneau, sauf si une saisie est en cours ou si l'élément n'est plus affiché en mode MJ. */
function rerendre(st: Etat) {
  if (affichable(st)) st.report.demander();
}

/** La carte à dessiner, ou null si le panneau est fermé ou n'affiche plus cet élément en mode MJ. */
function affichable(st: Etat): Carte | null {
  const k = st.ctx.courante();
  return st.ferme || !st.cible || !k || !st.ctx.actif(st.cible) ? null : k;
}

/** Rendu reporté : jamais sous un champ actif (Alt-Tab : focusout sans nouvelle cible, le champ garde le focus). */
function rendreMaintenant(st: Etat) {
  const k = affichable(st);
  if (k && !saisieEnCours(st)) dessiner(st, k);
}

const memeCible = (a: Cible | null, b: Cible | null) => !!a && !!b && a.bloc === b.bloc && a.id === b.id;

/**
 * Écrit l'élément complet (ce que le MJ voit) à partir de la copie la plus récente du magasin.
 * `pj` ne sert qu'aux lieux ; celui d'une zone est toujours la valeur reçue du serveur (false si elle est absente).
 */
async function ecrire(st: Etat, pj: boolean | null, ok?: string) {
  const { ctx } = st;
  const c = st.cible;
  if (!c) return;
  if (c.bloc === "lieux" && c.id === NOUVEAU) return creer(st); // jamais écrit sous l'identifiant interne
  const cle = cleDe(c);
  const g = GENRES[c.bloc];
  if (st.occupes.has(cle)) {
    ctx.message("Enregistrement en cours…");
    return;
  }
  ctx.erreur("");
  ctx.message("");
  const e = g.element(ctx.courante(), c.id);
  if (!e) {
    ctx.erreur(g.absent);
    return;
  }
  capter(st);
  const v = valeurs(st, c, e);
  const doc = g.doc(e, v, ctx.courante(), c.id);
  if (typeof doc === "string") {
    ctx.erreur(doc);
    return;
  }
  if (pj !== null && c.bloc === "lieux") doc.pj = pj;
  st.occupes.add(cle);
  try {
    const r = await ctx.api.ecrireElementCarte(c.bloc, c.id, doc);
    if (r) ctx.appliquer(r);
    const reste = st.brouillons.get(cle);
    if (reste) {
      for (const ch of g.champs) if (reste.get(ch) === v[ch]) reste.delete(ch);
      if (!reste.size) st.brouillons.delete(cle);
    }
    // le formulaire affiché (peut-être gardé tel quel, focus en cours) correspond désormais à ce qui est enregistré
    if (memeCible(st.rendCible, c)) for (const ch of g.champs) {
      const h = champDe(st.el, ch);
      if (h && norm(h.value) === norm(v[ch])) st.rendu[ch] = h.value;
    }
    ctx.message(ok ?? g.ok);
  } catch (err) {
    ctx.erreur(message(err));
  } finally {
    st.occupes.delete(cle);
  }
  if (!st.ferme && memeCible(st.cible, c)) rerendre(st);
}

/** Oublie le brouillon d'un élément, sans que le formulaire encore affiché le recrée (capter). */
function oublier(st: Etat, cle: string) {
  if (st.rendCible && cleDe(st.rendCible) === cle) st.rendCible = null;
  st.brouillons.delete(cle);
}

/** « Créer le lieu » : écrit le lieu brouillon sous un identifiant neuf tiré de son nom, caché aux joueurs. */
async function creer(st: Etat) {
  const { ctx } = st;
  const cible: Cible = { bloc: "lieux", id: NOUVEAU };
  const cle = cleDe(cible);
  if (st.occupes.has(cle)) {
    ctx.message("Enregistrement en cours…");
    return;
  }
  ctx.erreur("");
  ctx.message("");
  const k = ctx.courante();
  const e = k?.lieux?.[NOUVEAU];
  if (!k || !e) {
    ctx.erreur(GENRES.lieux.absent);
    return;
  }
  capter(st);
  const v = valeurs(st, cible, e as unknown as Doc);
  const nom = v.nom.trim();
  if (!nom) {
    ctx.erreur("Le lieu a besoin d'un nom.");
    return;
  }
  const id = nouvelId(nom, Object.keys(k.lieux).filter((i) => i !== NOUVEAU), "lieu");
  const doc: Lieu = { nom, type: v.type as TypeLieu, faction: v.faction, lon: e.lon, lat: e.lat, arr: e.arr, texte: v.texte, texte_joueurs: v.texte_joueurs, pj: false };
  st.occupes.add(cle);
  ctx.creationEnCours(true);
  try {
    const r = await ctx.api.ecrireElementCarte("lieux", id, doc);
    // le formulaire du brouillon est encore affiché : on le détache avant tout rendu pour qu'il ne recrée pas le brouillon
    oublier(st, cle);
    if (r) ctx.appliquer(r);
    ctx.message("Lieu créé (caché aux joueurs).");
    if (!st.ferme) ctx.lieuCree(id);
  } catch (err) {
    ctx.erreur(message(err));
  } finally {
    st.occupes.delete(cle);
    if (!st.ferme) ctx.creationEnCours(false);
  }
}

/** « Annuler » : abandonne le lieu brouillon et ce qui y a été tapé. */
function annuler(st: Etat) {
  oublier(st, cleDe({ bloc: "lieux", id: NOUVEAU }));
  st.ctx.erreur("");
  st.ctx.nouveauAnnule();
}

/** « Confirmer la suppression » du lieu affiché. Un refus du serveur garde le lieu et affiche son message. */
async function supprimer(st: Etat) {
  const { ctx } = st;
  const c = st.cible;
  if (!c || c.bloc !== "lieux" || c.id === NOUVEAU) return;
  const cle = cleDe(c);
  if (st.occupes.has(cle)) {
    ctx.message("Enregistrement en cours…");
    return;
  }
  ctx.erreur("");
  ctx.message("");
  st.occupes.add(cle);
  try {
    const r = await ctx.api.supprimerElementCarte("lieux", c.id);
    st.aConfirmer = null;
    oublier(st, cle); // le formulaire encore affiché ne recrée pas le brouillon au rendu suivant
    if (r) ctx.appliquer(r);
    ctx.message("Lieu supprimé.");
    if (!st.ferme) ctx.lieuSupprime(c.id);
  } catch (err) {
    ctx.erreur(message(err));
    if (st.aConfirmer === cle) st.aConfirmer = null;
    if (!st.ferme && memeCible(st.cible, c)) rerendre(st);
  } finally {
    st.occupes.delete(cle);
  }
}

const enregistrer = (st: Etat) => ecrire(st, null);
const reveler = (st: Etat, v: boolean) => ecrire(st, v, v ? "Lieu révélé aux joueurs." : "Lieu caché aux joueurs.");

function installer(el: HTMLElement, ctx: ContexteEdition): Etat {
  const st: Etat = { el, ctx, cible: null, brouillons: new Map(), rendu: {}, rendCible: null, occupes: new Set(), aConfirmer: null,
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
    else if ((a === "reveler" || a === "cacher") && st.cible?.bloc === "lieux") void reveler(st, a === "reveler");
    else if (a === "creer") void creer(st);
    else if (a === "annuler") annuler(st);
    else if (a === "supprimer" && st.cible) {
      st.aConfirmer = cleDe(st.cible);
      rendreMaintenant(st);
    } else if (a === "confirmer") void supprimer(st);
  });

  sur("input", (e: Event) => {
    const t = e.target;
    const ch = t instanceof HTMLElement ? t.dataset.champ : undefined;
    const c = st.rendCible;
    if (!ch || !c || !GENRES[c.bloc].champs.includes(ch)) return;
    noter(st, c, ch, (t as ChampHtml).value);
  });

  sur("keydown", (e: KeyboardEvent) => {
    const t = e.target;
    if (e.key === "Escape" && (t instanceof HTMLTextAreaElement || (t instanceof HTMLInputElement && t.type === "text"))) {
      // Échap dans un champ : le champ perd le focus, la sélection du plan reste
      e.stopPropagation();
      t.blur();
      return;
    }
    if (e.key === "Enter" && t instanceof HTMLInputElement && t.type === "text" && t.dataset.champ) {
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

/** Affiche le formulaire de l'élément `cible` dans `el` (k : la carte affichée). */
export function panneauElement(el: HTMLElement, cible: Cible, k: Carte, ctx: ContexteEdition): void {
  const st = etats.get(el) ?? installer(el, ctx);
  st.ctx = ctx;
  if (!memeCible(st.cible, cible)) {
    capter(st);
    st.cible = { ...cible };
    st.aConfirmer = null;
    st.report.oublier();
  } else if (saisieEnCours(st)) {
    st.report.demander();
    return;
  }
  dessiner(st, k);
}

/** Affiche le formulaire du lieu `id` dans `el`. */
export function panneauLieu(el: HTMLElement, id: string, k: Carte, ctx: ContexteEdition): void {
  panneauElement(el, { bloc: "lieux", id }, k, ctx);
}

/** L'élément `cible` a-t-il un brouillon pas encore enregistré dans le panneau `el` ? (lecture seule, après capture du formulaire affiché) */
export function aBrouillon(el: HTMLElement, cible: Cible): boolean {
  const st = etats.get(el);
  if (!st) return false;
  capter(st);
  return st.brouillons.has(cleDe(cible));
}

/** Le panneau affiche autre chose qu'un élément modifiable : les brouillons sont gardés pour le retour à l'élément. */
export function libererPanneau(el: HTMLElement): void {
  const st = etats.get(el);
  if (!st) return;
  capter(st);
  st.cible = null;
  st.rendCible = null;
  st.aConfirmer = null;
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
