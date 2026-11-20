// Plan Carte : panneau « Factions » en mode MJ. Une ligne par faction de la carte (couleur, nom, Enregistrer,
// Supprimer en deux clics) et un formulaire « Nouvelle faction ». Ce ne sont pas les directions du plan Factions.
// Mêmes règles que carte-edition : chaque écriture part de la copie la plus récente du magasin, une saisie refusée
// garde son texte, un brouillon reste jusqu'à l'enregistrement réussi, jamais de rendu sous un champ en cours de frappe.
import { ErreurServeur } from "../api";
import { nouvelId } from "../domaine/ids";
import { cleFocus, esc, rendreFocus } from "../outils";
import { creerReport, type Report } from "../outils/report";
import type { Carte, Faction } from "../types";
import type { ContexteEdition } from "./carte-edition";

const COULEUR_DEFAUT = "#8fa2ff";
const NOUVELLE = "__nouvelle";
type Brouillon = { nom?: string; couleur?: string; groupe?: string };

interface Etat {
  el: HTMLElement;
  ctx: ContexteEdition;
  brouillons: Map<string, Brouillon>; // par faction (ou NOUVELLE) : champs modifiés pas encore enregistrés
  occupes: Set<string>;
  aConfirmer: string | null;
  report: Report;
  ferme: boolean;
  visible: boolean; // le panneau affiche les factions (faux en aperçu ou sur un autre élément)
  ecouteurs: [string, EventListener][];
}

const etats = new WeakMap<HTMLElement, Etat>();
const message = (e: unknown) => (e instanceof ErreurServeur ? e.message : String(e));
const parOrdre = (k: Carte) => Object.entries(k.factions ?? {}).sort((a, b) => (a[1].ordre ?? 99) - (b[1].ordre ?? 99) || a[1].nom.localeCompare(b[1].nom, "fr"));

/** Un champ du panneau a le focus avec une saisie pas encore enregistrée (ou une liste ouverte). */
function saisieEnCours(st: Etat): boolean {
  const a = document.activeElement;
  if (!st.el.contains(a)) return false;
  if (a instanceof HTMLSelectElement) return true;
  return a instanceof HTMLInputElement && (a.type === "text" || a.type === "color") && a.value !== a.defaultValue;
}

function dessiner(st: Etat, k: Carte) {
  st.report.oublier();
  const lignes = parOrdre(k);
  const groupes = [...new Set(lignes.map(([, f]) => f.groupe).filter((g) => g && g !== "Autres")), "Autres"];
  const bn = st.brouillons.get(NOUVELLE);
  const groupe = bn?.groupe ?? "Autres";
  const rangee = ([id, f]: [string, Faction]) => {
    const b = st.brouillons.get(id);
    const attr = `data-faction="${esc(id)}"`;
    return `<li data-ligne="${esc(id)}">
      <input type="color" ${attr} data-f="couleur" aria-label="${esc(`Couleur de ${f.nom}`)}" value="${esc(b?.couleur ?? f.couleur)}">
      <input type="text" ${attr} data-f="nom" aria-label="${esc(`Nom de ${f.nom}`)}" maxlength="80" autocomplete="off" value="${esc(b?.nom ?? f.nom)}">
      <button type="button" ${attr} data-act="enregistrer">Enregistrer</button>
      <button type="button" class="danger" ${attr} data-act="supprimer">Supprimer</button>
      ${st.aConfirmer === id ? `<button type="button" class="danger" ${attr} data-act="confirmer">Confirmer la suppression</button>` : ""}
    </li>`;
  };
  const focus = cleFocus(st.el);
  st.el.innerHTML = `<h3>Factions</h3>
    ${lignes.length ? `<ul class="factions-edition">${lignes.map(rangee).join("")}</ul>` : '<p class="doux">Aucune faction.</p>'}
    <h4>Nouvelle faction</h4>
    <div class="faction-nouvelle">
      <input type="color" data-nouvelle="couleur" aria-label="Couleur de la nouvelle faction" value="${esc(bn?.couleur ?? COULEUR_DEFAUT)}">
      <input type="text" data-nouvelle="nom" aria-label="Nom de la nouvelle faction" maxlength="80" autocomplete="off" value="${esc(bn?.nom ?? "")}">
      <select data-nouvelle="groupe" aria-label="Groupe de la nouvelle faction">${groupes.map((g) => `<option value="${esc(g)}"${g === groupe ? " selected" : ""}>${esc(g)}</option>`).join("")}</select>
      <button type="button" data-act="ajouter">Ajouter</button>
    </div>`;
  rendreFocus(st.el, focus);
}

function rendreMaintenant(st: Etat) {
  const k = st.ctx.courante();
  if (!st.ferme && st.visible && k && !saisieEnCours(st)) dessiner(st, k);
}

/** Après une écriture réussie : retire du brouillon ce qui vient d'être enregistré, et les champs affichés ne sont plus « en cours ». */
function solder(st: Etat, cle: string, envoye: Brouillon, affiche: Record<string, string | undefined>) {
  const zone = cle === NOUVELLE ? "[data-nouvelle]" : `[data-faction="${cle.replace(/["\\]/g, "\\$&")}"]`;
  const b = st.brouillons.get(cle);
  if (b) {
    for (const c of Object.keys(envoye) as (keyof Brouillon)[]) if (b[c] === envoye[c]) delete b[c];
    if (!Object.keys(b).length) st.brouillons.delete(cle);
  }
  // seuls les champs dont la valeur affichée est celle qui est partie : une frappe arrivée pendant l'envoi reste « en cours »
  for (const i of st.el.querySelectorAll<HTMLInputElement>(`input[type=text]${zone}, input[type=color]${zone}`)) {
    const c = i.dataset.f ?? i.dataset.nouvelle ?? "";
    if (i.value === affiche[c]) i.defaultValue = i.value;
  }
}

const valeur = (st: Etat, id: string, f: Faction, c: "nom" | "couleur") => st.brouillons.get(id)?.[c] ?? f[c];

async function enregistrer(st: Etat, id: string) {
  const { ctx } = st;
  if (st.occupes.has(id)) return ctx.message("Enregistrement en cours…");
  ctx.erreur("");
  ctx.message("");
  const f = ctx.courante()?.factions?.[id];
  if (!f) return ctx.erreur("Cette faction n'existe plus.");
  const nomAffiche = valeur(st, id, f, "nom");
  const nom = nomAffiche.trim() || f.nom; // un nom vide garde l'ancien
  const couleur = valeur(st, id, f, "couleur");
  const envoye: Brouillon = { nom: st.brouillons.get(id)?.nom, couleur: st.brouillons.get(id)?.couleur };
  st.occupes.add(id);
  try {
    const r = await ctx.api.ecrireElementCarte("factions", id, { ...f, nom, couleur });
    if (r) ctx.appliquer(r);
    solder(st, id, envoye, { nom: nomAffiche, couleur });
    ctx.message("Faction enregistrée.");
  } catch (err) {
    ctx.erreur(message(err));
  } finally {
    st.occupes.delete(id);
  }
  if (!st.ferme && st.visible) st.report.demander();
}

async function ajouter(st: Etat) {
  const { ctx } = st;
  if (st.occupes.has(NOUVELLE)) return ctx.message("Enregistrement en cours…");
  ctx.erreur("");
  ctx.message("");
  const k = ctx.courante();
  const b = { ...st.brouillons.get(NOUVELLE) };
  const nom = (b.nom ?? "").trim();
  if (!nom) return ctx.erreur("La faction a besoin d'un nom.");
  if (!k) return;
  const fs = k.factions ?? {};
  const id = nouvelId(nom, Object.keys(fs), "faction");
  const ordre = Math.max(0, ...Object.values(fs).map((f) => f.ordre ?? 0)) + 1;
  const doc: Faction = { nom, couleur: b.couleur ?? COULEUR_DEFAUT, groupe: b.groupe ?? "Autres", motif: "", ordre };
  st.occupes.add(NOUVELLE);
  try {
    const r = await ctx.api.ecrireElementCarte("factions", id, doc);
    if (r) ctx.appliquer(r);
    solder(st, NOUVELLE, b, { nom: b.nom, couleur: b.couleur ?? COULEUR_DEFAUT });
    ctx.message("Faction ajoutée.");
  } catch (err) {
    ctx.erreur(message(err));
  } finally {
    st.occupes.delete(NOUVELLE);
  }
  if (!st.ferme && st.visible) st.report.demander();
}

async function supprimer(st: Etat, id: string) {
  const { ctx } = st;
  if (st.occupes.has(id)) return ctx.message("Enregistrement en cours…");
  ctx.erreur("");
  ctx.message("");
  st.occupes.add(id);
  try {
    const r = await ctx.api.supprimerElementCarte("factions", id);
    st.aConfirmer = null;
    st.brouillons.delete(id);
    if (r) ctx.appliquer(r);
    ctx.message("Faction supprimée.");
  } catch (err) {
    ctx.erreur(message(err));
    if (st.aConfirmer === id) st.aConfirmer = null;
  } finally {
    st.occupes.delete(id);
  }
  if (!st.ferme && st.visible) st.report.demander();
}

function installer(el: HTMLElement, ctx: ContexteEdition): Etat {
  const st: Etat = { el, ctx, brouillons: new Map(), occupes: new Set(), aConfirmer: null,
    report: creerReport(el, () => rendreMaintenant(st), () => saisieEnCours(st)), ferme: false, visible: false, ecouteurs: [] };
  const sur = (type: string, f: (e: never) => void) => {
    el.addEventListener(type, f as EventListener);
    st.ecouteurs.push([type, f as EventListener]);
  };

  sur("click", (e: MouseEvent) => {
    const b = (e.target as Element).closest<HTMLElement>("button[data-act]");
    if (!b || !el.contains(b)) return;
    st.report.apresClic();
    const id = b.dataset.faction ?? "";
    const a = b.dataset.act;
    if (a === "enregistrer") void enregistrer(st, id);
    else if (a === "ajouter") void ajouter(st);
    else if (a === "supprimer") {
      st.aConfirmer = id;
      rendreMaintenant(st);
    } else if (a === "confirmer") void supprimer(st, id);
  });

  const noter = (e: Event) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement || t instanceof HTMLSelectElement)) return;
    const c = (t.dataset.f ?? t.dataset.nouvelle) as keyof Brouillon | undefined;
    if (!c) return;
    const cle = t.dataset.f ? (t.dataset.faction ?? "") : NOUVELLE;
    const b = st.brouillons.get(cle) ?? {};
    const k = st.ctx.courante();
    const f = k?.factions?.[cle];
    const serveur = cle === NOUVELLE ? { nom: "", couleur: COULEUR_DEFAUT, groupe: "Autres" }[c] : f?.[c];
    if (t.value === serveur) delete b[c];
    else b[c] = t.value;
    if (Object.keys(b).length) st.brouillons.set(cle, b);
    else st.brouillons.delete(cle);
  };
  sur("input", noter);
  sur("change", noter);

  sur("keydown", (e: KeyboardEvent) => {
    const t = e.target;
    if (!(t instanceof HTMLInputElement) || t.type !== "text") return;
    if (e.key === "Escape") {
      e.stopPropagation();
      t.blur();
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (t.dataset.nouvelle) void ajouter(st);
      else if (t.dataset.faction) void enregistrer(st, t.dataset.faction);
    }
  });

  sur("focusout", (e: FocusEvent) => st.report.sortie(e));

  etats.set(el, st);
  return st;
}

/** Affiche le panneau des factions de la carte `k` (mode MJ) dans `el`. */
export function panneauFactions(el: HTMLElement, k: Carte, ctx: ContexteEdition): void {
  const st = etats.get(el) ?? installer(el, ctx);
  st.ctx = ctx;
  st.visible = true;
  if (saisieEnCours(st)) return st.report.demander();
  dessiner(st, k);
}

/** Le panneau affiche autre chose : la confirmation en attente tombe, les brouillons restent. */
export function libererFactions(el: HTMLElement): void {
  const st = etats.get(el);
  if (!st) return;
  st.visible = false;
  st.aConfirmer = null;
  st.report.oublier();
}

/** Retire les écouteurs du panneau (fermeture du plan). */
export function fermerFactions(el: HTMLElement): void {
  const st = etats.get(el);
  if (!st) return;
  st.ferme = true;
  for (const [t, f] of st.ecouteurs) el.removeEventListener(t, f);
  etats.delete(el);
}
