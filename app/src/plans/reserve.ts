// Onglet Unités (id de plan « reserve ») : barre des compteurs, une ligne par unité sous son groupe, qui se déplie
// sur ses infos, son suivi de mission (jets), ses commandes et l'historique de ses missions, et formulaire « + Unité ».
// Comportement repris de l'artefact « Rolling in the Deep » (renderReserve, openUnitForm, record).
// Le formulaire est construit une seule fois ; seuls les blocs de contenu sont refaits à chaque mise à jour.
import { defautApi, ErreurServeur, type Api } from "../api";
import { DATE_MAX, DATE_MIN, dateLongue, pluriel } from "../domaine/dates";
import { nomRang } from "../domaine/forces";
import { nouvelId } from "../domaine/ids";
import { IDS_INSIGNES, nomInsigne, svgInsigne } from "../domaine/insignes";
import { membresUnite } from "../domaine/membres";
import { enCours, facesDepuisTexte, objectifAtteint, reussitesDe, total } from "../domaine/missions";
import {
  deployable, deplacer, groupeDe, groupes, patchStatut, SANS_GROUPE, statutEffectif, STATUTS_UNITE, unitesTriees,
} from "../domaine/reserve";
import type { Magasin } from "../magasin";
import type { Navigation } from "../plans";
import { niveau } from "../mouvement";
import { cleFocus, esc, rendreFocus, ronds } from "../outils";
import { creerReport } from "../outils/report";
import type { Carte, JetMission, MissionSuivie, Missions, StatutUnite, Unite } from "../types";
import "./reserve.css";

const ZONES_RENDU = "#res-compteurs, #res-unites";

/** Valeur sûre dans un sélecteur d'attribut entre guillemets (CSS.escape manque à jsdom). */
const CSS_ID = (v: string) => v.replace(/["\\]/g, "\\$&");

function message(e: unknown): string {
  return e instanceof ErreurServeur ? e.message : String(e);
}

/** Compteurs de la barre, dans l'ordre : statut effectif, singulier, pluriel. */
const COMPTEURS: [StatutUnite, string, string][] = [
  ["disponible", "disponible", "disponibles"], ["engage", "engagée", "engagées"], ["blesse", "indisponible", "indisponibles"],
  ["perdu", "perdue", "perdues"], ["absent", "à gagner", "à gagner"], ["vide", "vide", "vides"],
];

/** « 8 mai » : la date longue sans l'année. */
const jourMois = (d: string) => dateLongue(d).replace(/ \d+$/, "");

/** Arété : un nombre ou un écart (« 3 », « 3–7 ») prend le libellé, un texte libre reste tel quel. */
const texteArete = (a: string) => (/^[\d\s–-]+$/.test(a) ? `Arété ${a}` : a);

const MSG_DES = "Dés : des entiers de 1 à 10, 30 au plus";
const MSG_SANS_JET = "Indique les dés ou le nombre de réussites";
const MSG_DIFFICULTE = "Difficulté : un entier de 2 à 10";
const MSG_OBJECTIF = "Objectif : un entier de 1 à 99";

/** Champs de la ligne de saisie d'un jet, gardés dans `saisies` sous `jet:<uid>:<champ>`. */
const CHAMPS_JET = ["date", "par", "des", "reussites", "note"] as const;
const cleJet = (uid: string, c: string) => `jet:${uid}:${c}`;

/** Entier dans [min, max] lu dans un champ, ou null. */
function entier(t: string, min: number, max: number): number | null {
  if (t.trim() === "") return null;
  const n = Number(t);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

/** « +3 », « −1 », « 0 ». */
const signe = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

/** Champ de saisie dont le rendu doit attendre la fin de la frappe : zone de texte, champ texte, nombre ou date. */
const champSaisi = (a: unknown) =>
  a instanceof HTMLTextAreaElement || (a instanceof HTMLInputElement && ["text", "number", "date"].includes(a.type));

const SEUIL_GLISSE = 6; // px de mouvement avant qu'un appui devienne un glisser
const CLASSES_DEPOT = ["depot-avant", "depot-apres", "depot-fin"];

interface Glisse {
  uid: string;
  pointeur: number | undefined;
  carte: HTMLElement;
  x0: number;
  y0: number;
  fantome: HTMLElement | null;
  dx: number;
  dy: number;
  cible: { groupe: string; avant: string | null } | null;
}

/** Ce que montrait le rendu précédent, par unité : les animations comparent le nouveau rendu à celui-ci. */
interface VuUnite {
  statut: StatutUnite;
  total: number | null; // null sans suivi
  objectif: number;
  atteint: boolean;
  jets: Set<string>;
  suivreOuvert: boolean;
}
interface Vu {
  ouvertes: Set<string>;
  membres: Set<string>;
  insigne: string | null;
  unites: Map<string, VuUnite>;
}

/** Pose l'état d'avant, force un recalcul, puis l'état final : la transition CSS joue sur un élément tout juste dessiné. */
function depuis(el: HTMLElement | null, avant: (e: HTMLElement) => void, apres: (e: HTMLElement) => void): void {
  if (!el) return;
  avant(el);
  void el.offsetWidth;
  apres(el);
}

export function ouvrirReserve(
  zone: HTMLElement, m: Magasin, api: Api = defautApi,
  sous: (x: number, y: number) => Element | null = (x, y) => document.elementFromPoint(x, y),
  nav?: Navigation,
): () => void {
  let aConfirmer: string | null = null;
  let editee: string | null = null;
  const ouvertes = new Set<string>(); // lignes dépliées ; survit aux rendus, pas à la fermeture du plan
  let ignorerClic = false; // un glisser vient de finir : le clic que le navigateur envoie au relâcher ne déplie pas
  let modifie = false; // un champ de texte rendu a été modifié depuis le dernier rendu
  const saisies = new Map<string, string>(); // texte tapé pas encore enregistré, par champ
  const enVol = new Set<string>(); // écritures de champ en cours
  const echecs = new Set<string>(); // dernières écritures refusées : le texte tapé reste
  let vu: (number | string | null)[] = [];
  let glisse: Glisse | null = null; // appui sur la tête d'une ligne d'unité, devenu glisser au-delà du seuil
  // Suivi de mission : états d'affichage, qui survivent aux rendus.
  const suivreOuvert = new Set<string>(); // formulaire « Suivre cette mission » ouvert, par unité
  let titreEdite: string | null = null; // unité dont le titre de suivi est en champ texte
  let finAConfirmer: string | null = null; // « Terminer la mission » cliqué, en attente de confirmation
  let jetAConfirmer: { uid: string; jid: string } | null = null; // ✕ cliqué sur un jet
  const jetsEdites = new Map<string, string>(); // unité → jet chargé dans la ligne de saisie (✎)
  const membresOuverts = new Set<string>(); // listes de membres dépliées, par unité
  const histOuverts = new Set<string>(); // <details> d'historique dépliés
  let insigneOuvert: string | null = null; // unité dont la grille des insignes est ouverte
  /** Le rendu précédent, null avant le premier : rien ne s'anime à l'ouverture du plan (la cascade CSS s'en charge). */
  let avant: Vu | null = null;
  let courant = new Map<string, VuUnite>(); // rempli par ligne() pendant le rendu
  let rangCascade = 0; // rang des premières lignes, pour la cascade d'ouverture

  zone.innerHTML = `<div class="reserve">
    <div role="alert" class="erreur"></div>
    <p id="res-compteurs" class="compteurs"></p>
    <p class="doux visibilite">Les joueurs voient ces fiches dans Foundry, notes et mission comprises ; le suivi des jets reste au MJ.</p>
    <details class="formulaire"><summary>+ Unité</summary>
      <div class="champs">
        <label>Nom <input type="text" data-champ="nom" maxlength="80" autocomplete="off" aria-label="Nom de l'unité"></label>
        <label>Groupe <input type="text" data-champ="groupe" maxlength="60" list="res-groupes" autocomplete="off" aria-label="Groupe de l'unité"><datalist id="res-groupes"></datalist></label>
        <label>Membres <input type="number" data-champ="membres" min="0" max="99" value="0" aria-label="Nombre de membres"></label>
        <label>Arété <input type="text" data-champ="arete" maxlength="40" autocomplete="off" aria-label="Arété"></label>
        <label>Puissance <select data-champ="force" aria-label="Puissance de l'unité">${[0, 1, 2, 3, 4].map((n) => `<option value="${n}">${n}</option>`).join("")}</select></label>
        <label>Statut <select data-champ="statut" aria-label="Statut de l'unité">${Object.entries(STATUTS_UNITE).map(([k, v]) => `<option value="${k}">${v}</option>`).join("")}</select></label>
        <label class="large">Notes <textarea data-champ="notes" rows="2" maxlength="600" aria-label="Notes de l'unité"></textarea></label>
      </div>
      <div class="actions"><button type="button" data-valider>Ajouter l'unité</button><button type="button" data-annuler-edition hidden>Annuler</button></div>
    </details>
    <div id="res-unites"></div>
  </div>`;

  const q = <T extends Element>(s: string) => zone.querySelector<T>(s)!;
  const alerte = q<HTMLElement>("[role=alert]");
  const formulaire = q<HTMLDetailsElement>("details.formulaire");
  const champ = (n: string) => q<HTMLInputElement & HTMLSelectElement & HTMLTextAreaElement>(`[data-champ=${n}]`);
  const boutonValider = q<HTMLButtonElement>("[data-valider]");
  const boutonAnnuler = q<HTMLButtonElement>("[data-annuler-edition]");

  const afficherErreur = (t: string) => (alerte.textContent = t);
  const date = () => m.campagne?.date_jeu ?? DATE_MIN;
  const lieux = (): Carte["lieux"] => m.carte?.lieux ?? {};

  const nomLieu = (id: string) => lieux()[id]?.nom ?? "lieu introuvable";

  // ---------- rendu ----------

  const suiviDe = (id: string) => enCours(m.missions ?? null, id);

  const rendreCompteurs = (us: [string, Unite][], d: string) => {
    const par = (s: StatutUnite) => us.filter(([id, u]) => statutEffectif(u, d, suiviDe(id) !== null) === s);
    q("#res-compteurs").innerHTML = COMPTEURS.map(([s, un, plusieurs]) => {
      const l = par(s);
      if (!l.length) return "";
      const mages = s === "disponible" ? l.reduce((n, [, u]) => n + (u.membres ?? 0), 0) : 0;
      return `<span class="compteur"><b>${l.length}</b> ${l.length > 1 ? plusieurs : un}${mages ? ` <span class="doux">(${pluriel(mages, "mage", "mages")})</span>` : ""}</span>`;
    }).filter(Boolean).join(`<span class="sep"> · </span>`);
  };

  /** Ligne fermée : poignée, insigne, nom et mission, statut (retour, avancement), mages, Arété, puissance. */
  const tete = (id: string, u: Unite, eff: StatutUnite, s: MissionSuivie | null, d: string) => {
    const mission = s?.titre || u.mission || "";
    const retour = (eff === "engage" || eff === "blesse") && u.retour
      ? ` <span class="retour${u.retour <= d ? " depasse" : ""}">→ ${esc(jourMois(u.retour))}</span>` : "";
    const avancement = s ? `<span class="avancement"> · ${esc(total(s))}/${esc(s.objectif)}${objectifAtteint(s) ? " ✓" : ""}</span>` : "";
    const arete = u.arete ? texteArete(u.arete) : "";
    return `<button type="button" class="tete-ligne" data-deplier="${esc(id)}" aria-expanded="${ouvertes.has(id)}">
      <span class="poignee" aria-hidden="true">⠿</span>
      <span class="insigne"${u.insigne && nomInsigne(u.insigne) ? ` title="${esc(nomInsigne(u.insigne))}"` : ""}>${svgInsigne(u.insigne, "currentColor", 24)}</span>
      <span class="col-nom"><span class="nom-unite">${esc(u.nom)}</span>${mission ? ` <span class="mission-unite">${esc(mission)}</span>` : ""}</span>
      <span class="col-statut"><span class="statut st-${eff}">${STATUTS_UNITE[eff]}${retour}</span>${avancement}</span>
      <span class="col-mages">${u.membres ? pluriel(u.membres, "mage", "mages") : ""}</span>
      <span class="arete"${arete ? ` title="${esc(arete)}"` : ""}>${esc(arete)}</span>
      ${ronds(u.force)}
    </button>`;
  };

  /** Infos de la ligne dépliée : seules celles qui ont une valeur. */
  const infos = (id: string, u: Unite, eff: StatutUnite, s: MissionSuivie | null, d: string) => {
    const engagee = u.statut === "engage" || u.statut === "blesse";
    const depasse = s !== null && engagee && !!u.retour && u.retour <= d;
    const lignes = [
      u.lieu ? `<div class="info">Lieu : ${esc(u.lieu)}</div>` : "",
      engagee ? `<label class="info bloc-champ">Où ils sont engagés <textarea rows="2" maxlength="300" data-mission="${esc(id)}">${esc(saisies.get("mission:" + id) ?? u.mission ?? "")}</textarea></label>
        <label class="info">Retour <input type="date" data-retour="${esc(id)}" value="${esc(u.retour ?? "")}" min="${DATE_MIN}" max="${DATE_MAX}"></label>` : "",
      eff !== u.statut ? `<div class="info revenue">Revenue le ${esc(dateLongue(u.retour ?? ""))}</div>` : "",
      depasse ? `<div class="info depasse">Retour prévu le ${esc(dateLongue(u.retour!))}, dépassé</div>` : "",
      reglages(id, u),
      u.repere ? `<div class="info">Sur la carte : ${esc(nomLieu(u.repere))} <button type="button" class="petit" data-rappeler="${esc(id)}">Rappeler</button></div>` : "",
      u.notes ? `<div class="info notes">${esc(u.notes)}</div>` : "",
    ].join("");
    return lignes ? `<div class="infos-unite">${lignes}</div>` : "";
  };

  /** Résidence (liste des lieux) et insigne (dessin ; un clic ouvre la grille des 39 insignes). */
  const reglages = (id: string, u: Unite) => {
    const nom = esc(u.nom);
    const res = u.residence ?? "";
    const tries = Object.entries(lieux()).sort((a, b) => a[1].nom.localeCompare(b[1].nom, "fr"));
    const options = [
      `<option value=""${res ? "" : " selected"}>Aucune</option>`,
      res && !lieux()[res] ? `<option value="${esc(res)}" selected>lieu introuvable</option>` : "",
      ...tries.map(([lid, l]) => `<option value="${esc(lid)}"${lid === res ? " selected" : ""}>${esc(l.nom)}${l.pj ? "" : " (caché)"}</option>`),
    ].join("");
    const ins = u.insigne ?? "";
    const titre = ins && nomInsigne(ins) ? ` · ${esc(nomInsigne(ins))}` : "";
    return `<div class="info reglages-unite">
      <label>Résidence <select data-residence="${esc(id)}" aria-label="Résidence de ${nom}">${options}</select></label>
      <span class="choix-insigne">Insigne <button type="button" class="bouton-insigne" data-choisir-insigne="${esc(id)}" aria-label="Changer l'insigne de ${nom}" aria-expanded="${insigneOuvert === id}" title="Changer l'insigne${titre}">${svgInsigne(ins, "currentColor", 28) || "—"}</button></span>
      ${insigneOuvert === id ? grilleInsignes(id, ins) : ""}
    </div>`;
  };

  /** Les 9 planètes puis les 30 écussons ; un écusson porté par une autre unité est grisé. */
  const grilleInsignes = (id: string, actuel: string) => {
    const pris = new Set(Object.entries(m.unites?.unites ?? {}).filter(([k, x]) => k !== id && x.insigne?.startsWith("e")).map(([, x]) => x.insigne));
    const cases = IDS_INSIGNES.map((ins) => {
      const occupe = pris.has(ins);
      return `<button type="button" class="case-insigne${ins === "e01" ? " debut-ecussons" : ""}" data-insigne="${ins}" data-uid="${esc(id)}" aria-label="${esc(nomInsigne(ins))}${occupe ? " (déjà porté)" : ""}" aria-pressed="${ins === actuel}"${occupe ? " disabled" : ""}>${svgInsigne(ins, "currentColor", 30)}</button>`;
    }).join("");
    return `<div class="grille-insignes" role="group" aria-label="Choisir un insigne">${cases}</div>`;
  };

  /** Commandes de la ligne dépliée : statut, groupe, ← →, déployer à…, Modifier, Supprimer (avec confirmation). */
  const commandes = (id: string, u: Unite, rang: number, taille: number, groupe: string, tous: string[]) => {
    const nom = esc(u.nom);
    const revelees = Object.entries(lieux()).filter(([, l]) => l.pj).sort((a, b) => a[1].nom.localeCompare(b[1].nom, "fr"));
    return `<div class="commandes">
      <select data-statut-unite="${esc(id)}" aria-label="Statut de ${nom}">${Object.entries(STATUTS_UNITE).map(([k, v]) => `<option value="${k}"${k === u.statut ? " selected" : ""}>${v}</option>`).join("")}</select>
      <select data-groupe-unite="${esc(id)}" aria-label="Groupe de ${nom}">${tous.map((g) => `<option value="${esc(g)}"${g === groupe ? " selected" : ""}>${esc(g)}</option>`).join("")}</select>
      <button type="button" class="petit" data-bouger="-1" data-uid="${esc(id)}" aria-label="Avancer ${nom} d'une place"${rang === 0 ? " disabled" : ""}>←</button>
      <button type="button" class="petit" data-bouger="1" data-uid="${esc(id)}" aria-label="Reculer ${nom} d'une place"${rang === taille - 1 ? " disabled" : ""}>→</button>
      ${deployable(u).ok && revelees.length ? `<select data-deployer="${esc(id)}" aria-label="Déployer ${nom} à…"><option value="">Déployer à…</option>${revelees.map(([lid, l]) => `<option value="${esc(lid)}">${esc(l.nom)}</option>`).join("")}</select>` : ""}
      <button type="button" class="petit" data-modifier="${esc(id)}">Modifier</button>
      <button type="button" class="petit" data-supprimer="${esc(id)}">Supprimer</button>
      ${aConfirmer === id ? `<button type="button" class="petit danger" data-confirmer="${esc(id)}">Confirmer la suppression</button>` : ""}
    </div>`;
  };

  /** Champ gardé dans `saisies` sous `cle` : valeur tapée, sinon `defaut`. */
  const attrSaisie = (cle: string) => `data-saisie="${esc(cle)}"`;
  const valeur = (cle: string, defaut: string) => esc(saisies.get(cle) ?? defaut);

  /** Tableau des jets, du plus ancien au plus récent ; avec ✎ et ✕ si `modifiable`. */
  const tableJets = (uid: string, jets: JetMission[], modifiable: boolean) => {
    if (!jets.length) return modifiable ? `<p class="doux aucun-jet">Aucun jet noté.</p>` : "";
    const edite = modifiable ? jetsEdites.get(uid) : undefined;
    const lignes = jets.map((j) => {
      const jour = esc(jourMois(j.date));
      const classe = j.reussites > 0 ? "plus" : j.reussites < 0 ? "moins" : "";
      const actions = modifiable ? `<td class="actions-jet">
          <button type="button" class="petit" data-modifier-jet="${esc(j.id)}" data-uid="${esc(uid)}" aria-label="Modifier le jet du ${jour}">✎</button>
          <button type="button" class="petit" data-supprimer-jet="${esc(j.id)}" data-uid="${esc(uid)}" aria-label="Supprimer le jet du ${jour}">✕</button>
          ${jetAConfirmer?.uid === uid && jetAConfirmer.jid === j.id ? `<button type="button" class="petit danger" data-confirmer-jet="${esc(j.id)}" data-uid="${esc(uid)}">Confirmer la suppression du jet</button>` : ""}
        </td>` : "";
      return `<tr${modifiable ? ` data-jet="${esc(j.id)}"` : ""}${edite === j.id ? ` class="edite"` : ""}><td>${jour}</td><td>${esc(j.par)}</td><td class="faces">${j.des.length ? esc(j.des.join(" ")) : "—"}</td><td class="${classe}">${esc(signe(j.reussites))}</td><td>${esc(j.note)}</td>${actions}</tr>`;
    }).join("");
    return `<table class="jets-mission"><thead><tr><th>Date en jeu</th><th>Lancé par</th><th>Dés</th><th>Réussites</th><th>Note</th>${modifiable ? "<th></th>" : ""}</tr></thead><tbody>${lignes}</tbody></table>`;
  };

  /** Ligne de saisie d'un jet (ou de modification, après ✎). */
  const saisieJet = (id: string, d: string) => {
    const edite = jetsEdites.has(id);
    const c = (n: string) => cleJet(id, n);
    return `<div class="saisie-jet" role="group" aria-label="${edite ? "Modifier le jet" : "Nouveau jet"}">
      <input type="date" ${attrSaisie(c("date"))} value="${valeur(c("date"), d)}" min="${DATE_MIN}" max="${DATE_MAX}" aria-label="Date du jet">
      <input type="text" class="par-jet" ${attrSaisie(c("par"))} value="${valeur(c("par"), "")}" maxlength="40" placeholder="Lancé par" autocomplete="off" aria-label="Lancé par">
      <input type="text" class="des-jet" ${attrSaisie(c("des"))} data-des="${esc(id)}" value="${valeur(c("des"), "")}" maxlength="120" placeholder="Dés" autocomplete="off" aria-label="Dés">
      <span class="doux" aria-hidden="true">→</span>
      <input type="number" class="reussites-jet" ${attrSaisie(c("reussites"))} value="${valeur(c("reussites"), "")}" min="-30" max="60" step="1" placeholder="Réussites" aria-label="Réussites">
      <input type="text" class="note-jet" ${attrSaisie(c("note"))} value="${valeur(c("note"), "")}" maxlength="200" placeholder="Note" autocomplete="off" aria-label="Note">
      <button type="button" data-noter-jet="${esc(id)}">${edite ? "Enregistrer le jet" : "Noter le jet"}</button>
      ${edite ? `<button type="button" class="petit" data-annuler-jet="${esc(id)}" aria-label="Annuler la modification du jet">Annuler</button>` : ""}
    </div>`;
  };

  /** Bloc mission : proposé si l'unité est engagée ou blessée (statut effectif), affiché tant qu'un suivi existe. */
  const blocMission = (id: string, u: Unite, eff: StatutUnite, s: MissionSuivie | null, d: string) => {
    if (!s) {
      const engage = (x: StatutUnite) => x === "engage" || x === "blesse";
      if (!engage(eff) && !engage(u.statut)) return ""; // retour passé et sans suivi : le statut enregistré propose encore le suivi
      if (!suivreOuvert.has(id)) return `<section class="bloc-mission"><button type="button" class="petit" data-suivre="${esc(id)}">Suivre cette mission</button></section>`;
      const c = (n: string) => `suivre:${id}:${n}`;
      return `<section class="bloc-mission"><div class="suivre-mission">
        <label class="titre-suivi">Titre <input type="text" ${attrSaisie(c("titre"))} value="${valeur(c("titre"), u.mission ?? "")}" maxlength="300" autocomplete="off" aria-label="Titre de la mission"></label>
        <label>Difficulté <input type="number" ${attrSaisie(c("difficulte"))} value="${valeur(c("difficulte"), "6")}" min="2" max="10" step="1" aria-label="Difficulté"></label>
        <label>Objectif <input type="number" ${attrSaisie(c("objectif"))} value="${valeur(c("objectif"), "")}" min="1" max="99" step="1" aria-label="Objectif"></label>
        <button type="button" data-commencer="${esc(id)}">Commencer le suivi</button>
        <button type="button" class="petit" data-renoncer="${esc(id)}" aria-label="Ne pas suivre cette mission">Annuler</button>
      </div></section>`;
    }
    const t = total(s);
    const part = Math.max(0, Math.min(100, (t / s.objectif) * 100));
    const titre = titreEdite === id
      ? `<span class="titre-mission">Mission : <input type="text" ${attrSaisie("titre:" + id)} data-titre-mission="${esc(id)}" value="${valeur("titre:" + id, s.titre)}" maxlength="300" autocomplete="off" aria-label="Titre de la mission"></span>`
      : `<span class="titre-mission">Mission : ${esc(s.titre)} <button type="button" class="petit" data-editer-titre="${esc(id)}" aria-label="Changer le titre de la mission">✎</button></span>`;
    return `<section class="bloc-mission">
      <div class="entete-mission">${titre}<span class="fin-mission">
        <button type="button" class="petit" data-terminer="${esc(id)}">Terminer la mission</button>
        ${finAConfirmer === id ? `<button type="button" class="petit danger" data-confirmer-fin="${esc(id)}">Confirmer la fin de la mission</button>` : ""}
      </span></div>
      <div class="regle-mission">
        <label>Difficulté <input type="number" data-regle="difficulte" data-uid="${esc(id)}" value="${esc(s.difficulte)}" min="2" max="10" step="1" aria-label="Difficulté"></label>
        <label>Objectif <input type="number" data-regle="objectif" data-uid="${esc(id)}" value="${esc(s.objectif)}" min="1" max="99" step="1" aria-label="Objectif"></label>
        <div class="jauge-mission" role="progressbar" aria-label="Avancement de la mission" aria-valuemin="0" aria-valuemax="${esc(s.objectif)}" aria-valuenow="${esc(Math.max(0, Math.min(t, s.objectif)))}"><i style="width:${esc(part)}%"></i></div>
        <b class="score-mission">${esc(t)} / ${esc(s.objectif)}</b>
      </div>
      ${tableJets(id, s.jets, true)}
      ${saisieJet(id, d)}
    </section>`;
  };

  /** Historique des missions finies, replié ; chaque mission se déplie sur ses jets, en lecture seule. */
  const blocHistorique = (id: string) => {
    const h = m.missions?.missions[id]?.historique ?? [];
    if (!h.length) return "";
    const cle = "hist:" + id;
    const ouvert = (k: string) => (histOuverts.has(k) ? " open" : "");
    return `<details class="historique-missions" data-hist="${esc(cle)}"${ouvert(cle)}><summary>Historique des missions (${h.length})</summary>${h.map((f, i) => {
      const k = `${cle}:${i}`;
      return `<details class="mission-finie" data-hist="${esc(k)}"${ouvert(k)}><summary>${esc(f.titre)} — ${esc(f.total)}/${esc(f.objectif)} — terminée le ${esc(jourMois(f.fin))}</summary>${tableJets(id, f.jets, false)}</details>`;
    }).join("")}</details>`;
  };

  /** Membres de l'unité lus dans Forces : bouton « Membres (n) », liste repliée par défaut, et passage à Forces. */
  const blocMembres = (id: string, u: Unite) => {
    const c = m.campagne;
    const r = c ? membresUnite(c, u) : null;
    if (!c || !r) return "";
    const ouvert = membresOuverts.has(id);
    const lignes = r.membres.map(([oid, o]) => {
      const f = c.forces[o.force];
      const appart = [f?.nom ?? "", o.sous_groupe].filter(Boolean).join(" · ");
      const nom = o.nom ? esc(o.nom) : `<span class="doux">sans nom</span>`;
      const role = o.role ? `<span class="role-membre">${esc(o.role)}</span>` : "";
      const fiche = o.note ? `<button type="button" class="lien-fiche" data-fiche="${esc(id)}" aria-label="Fiche de ${esc(o.nom || "membre sans nom")} dans Forces">fiche ↗</button>` : "";
      return `<li data-membre="${esc(oid)}"><span class="nom-membre">${nom}</span>${role}<span class="doux">${esc(appart)}</span><span class="doux">${f ? esc(nomRang(f, o.rang)) : ""}</span>${fiche}</li>`;
    }).join("");
    return `<section class="bloc-membres"><div class="barre-membres">
      <button type="button" data-membres="${esc(id)}" aria-expanded="${ouvert}">Membres (${r.membres.length})</button>
      ${nav ? `<button type="button" class="lien-forces" data-forces="${esc(id)}">Ouvrir dans Forces</button>` : ""}
    </div>${ouvert ? `<ul class="liste-membres">${lignes}</ul>` : ""}</section>`;
  };

  const ligne = (id: string, u: Unite, rang: number, taille: number, groupe: string, tous: string[], d: string) => {
    const s = suiviDe(id);
    const eff = statutEffectif(u, d, s !== null);
    const classes = ["uligne", eff === "perdu" || eff === "vide" ? "perdue" : "", s && objectifAtteint(s) ? "objectif-atteint" : "", ouvertes.has(id) ? "ouverte" : ""];
    // Blocs de la ligne dépliée, dans cet ordre : infos, mission, membres, commandes, historique.
    const blocs = ouvertes.has(id)
      ? [infos(id, u, eff, s, d), blocMission(id, u, eff, s, d), blocMembres(id, u), commandes(id, u, rang, taille, groupe, tous), blocHistorique(id)].filter(Boolean) : [];
    courant.set(id, {
      statut: eff, total: s ? total(s) : null, objectif: s?.objectif ?? 0, atteint: !!s && objectifAtteint(s),
      jets: new Set(s?.jets.map((j) => j.id) ?? []), suivreOuvert: suivreOuvert.has(id),
    });
    const cascade = rangCascade < 8 ? ` style="--i:${rangCascade}"` : "";
    rangCascade++;
    return `<article class="${classes.filter(Boolean).join(" ")}" data-uid="${esc(id)}"${cascade}>${tete(id, u, eff, s, d)}${blocs.length ? `<div class="detail-unite">${blocs.join("")}</div>` : ""}</article>`;
  };

  const rendreUnites = (unites: Record<string, Unite>, d: string) => {
    const tous = groupes(unites);
    const tries = unitesTriees(unites);
    const options = tous.includes(SANS_GROUPE) ? tous : [...tous, SANS_GROUPE];
    q("#res-groupes").innerHTML = tous.filter((g) => g !== SANS_GROUPE).map((g) => `<option value="${esc(g)}"></option>`).join("");
    q("#res-unites").innerHTML = tous.map((g) => {
      const items = tries.filter(([, u]) => groupeDe(u) === g);
      return `<section class="groupe-unites" data-groupe="${esc(g)}"><h3>${esc(g)}</h3><div class="lignes">${items.map(([id, u], i) => ligne(id, u, i, items.length, g, options, d)).join("")}</div></section>`;
    }).join("") || `<p class="doux">Aucune unité.</p>`;
  };

  /**
   * Effets du rendu par rapport au précédent (jamais au premier) : classes passagères et transition de la jauge.
   * La valeur finale est toujours en place. Niveau léger : seulement les apparitions et la jauge.
   */
  const animer = (av: Vu) => {
    const complet = niveau() === "complete";
    for (const el of zone.querySelectorAll<HTMLElement>(".uligne[data-uid]")) {
      const id = el.dataset.uid!;
      const now = courant.get(id);
      if (!now) continue;
      const prec = av.unites.get(id);
      if (ouvertes.has(id) && !av.ouvertes.has(id)) el.querySelector(".detail-unite")?.classList.add("u-apparait");
      if (membresOuverts.has(id) && !av.membres.has(id)) el.querySelector(".liste-membres")?.classList.add("u-apparait");
      if (insigneOuvert === id && av.insigne !== id) el.querySelector(".grille-insignes")?.classList.add("u-apparait");
      if (!prec) continue;
      const bloc = el.querySelector<HTMLElement>(".bloc-mission");
      const blocNouveau = (now.total !== null && prec.total === null) || (now.suivreOuvert && !prec.suivreOuvert);
      if (av.ouvertes.has(id) && blocNouveau) bloc?.classList.add("u-apparait");
      // Jauge : de l'ancien avancement au nouveau.
      if (now.total !== null && prec.total !== null && (now.total !== prec.total || now.objectif !== prec.objectif)) {
        const p = (t: number, o: number) => `${Math.max(0, Math.min(100, (t / o) * 100))}%`;
        depuis(el.querySelector<HTMLElement>(".jauge-mission > i"), (i) => { i.style.width = p(prec.total!, prec.objectif); },
          (i) => { i.style.width = p(now.total!, now.objectif); });
      }
      if (!complet) continue;
      if (now.statut !== prec.statut) el.querySelector(".tete-ligne .statut")?.classList.add("u-bat");
      if (now.total !== null && prec.total !== null && now.total !== prec.total) {
        el.querySelector(".score-mission")?.classList.add("eclat");
        el.querySelector(".avancement")?.classList.add("eclat");
      }
      if (now.atteint && !prec.atteint && prec.total !== null) bloc?.classList.add("u-bat");
      if (prec.total !== null) {
        el.querySelectorAll<HTMLElement>("tr[data-jet]").forEach((tr) => {
          if (!prec.jets.has(tr.dataset.jet!)) tr.classList.add("u-nouveau");
        });
      }
    }
  };

  const rendre = () => {
    const c = m.campagne;
    const unites = m.unites?.unites;
    vu = [c?.version ?? null, m.unites?.version ?? null, m.carte?.version ?? null, m.missions?.version ?? null, m.erreur];
    modifie = false;
    report.oublier();
    if (!c || !unites) {
      avant = null;
      for (const id of ["res-compteurs", "res-unites"]) q("#" + id).innerHTML = "";
      q("#res-compteurs").innerHTML = `<span class="doux">${esc(m.erreur ?? "En attente du serveur")}</span>`;
      return;
    }
    if (aConfirmer && !unites[aConfirmer]) aConfirmer = null;
    for (const id of ouvertes) if (!unites[id]) ouvertes.delete(id);
    for (const id of membresOuverts) if (!unites[id]) membresOuverts.delete(id);
    if (insigneOuvert && !ouvertes.has(insigneOuvert)) insigneOuvert = null;
    // États du suivi de mission : oubliés si la ligne est fermée, le suivi fini ou le jet disparu.
    const avecSuivi = (id: string | null) => !!id && ouvertes.has(id) && suiviDe(id) !== null;
    const aLeJet = (uid: string, jid: string) => avecSuivi(uid) && suiviDe(uid)!.jets.some((j) => j.id === jid);
    for (const id of suivreOuvert) if (!ouvertes.has(id) || suiviDe(id)) suivreOuvert.delete(id);
    if (!avecSuivi(titreEdite)) titreEdite = null;
    if (!avecSuivi(finAConfirmer)) finAConfirmer = null;
    if (jetAConfirmer && !aLeJet(jetAConfirmer.uid, jetAConfirmer.jid)) jetAConfirmer = null;
    for (const [uid, jid] of jetsEdites) if (!aLeJet(uid, jid)) jetsEdites.delete(uid);
    const defile = zone.scrollTop;
    const focus = cleFocus(zone);
    const us = unitesTriees(unites);
    rendreCompteurs(us, c.date_jeu);
    courant = new Map();
    rangCascade = 0;
    rendreUnites(unites, c.date_jeu);
    if (avant && niveau() !== "aucune") animer(avant);
    avant = { ouvertes: new Set(ouvertes), membres: new Set(membresOuverts), insigne: insigneOuvert, unites: courant };
    const presents = new Set([
      ...[...zone.querySelectorAll<HTMLElement>("textarea[data-mission]")].map((t) => "mission:" + t.dataset.mission),
      ...[...zone.querySelectorAll<HTMLElement>("[data-saisie]")].map((t) => t.dataset.saisie!),
    ]);
    for (const cle of [...saisies.keys()]) if (!presents.has(cle)) saisies.delete(cle);
    rendreFocus(zone, focus);
    zone.scrollTop = defile;
  };

  /** Un champ rendu (texte, nombre, date) qu'on est en train de modifier : on attend sa sortie avant de refaire le plan. */
  const saisieEnCours = () => {
    const a = document.activeElement;
    return modifie && a instanceof HTMLElement && zone.contains(a) && !!a.closest(ZONES_RENDU) && champSaisi(a);
  };

  const report = creerReport(zone, () => rendre(), () => glisse !== null || saisieEnCours());

  const surMagasin = () => {
    const maintenant = [m.campagne?.version ?? null, m.unites?.version ?? null, m.carte?.version ?? null, m.missions?.version ?? null, m.erreur];
    if (maintenant.every((v, i) => v === vu[i])) return;
    report.demander();
  };

  // ---------- écritures ----------

  /** Écrit un patch d'unité à partir de la copie du magasin ; renvoie faux en cas d'échec (message affiché). */
  const ecrire = async (id: string, patch: Partial<Unite>): Promise<boolean> => {
    try {
      const r = await api.modifierUnite(id, patch);
      if (r) m.appliquerUnites(r);
      return true;
    } catch (e) {
      afficherErreur(message(e));
      return false;
    }
  };

  /** « Dernier événement » : dans un try séparé, car l'unité est déjà écrite. */
  const noter = async (front: string, texte: string) => {
    try {
      const r = await api.ecrireEtat({ dernier: { front, texte, date: date() } });
      if (r) m.appliquer(r);
    } catch (e) {
      afficherErreur(`Enregistré, mais le dernier événement n'a pas été mis à jour : ${message(e)}`);
    }
  };

  const unite = (id: string) => m.unites?.unites[id];

  const changerStatut = async (id: string, statut: StatutUnite) => {
    const u = unite(id);
    if (!u) return;
    afficherErreur("");
    if (await ecrire(id, patchStatut(u, statut, date())) && statut === "perdu") await noter("", `${u.nom} : unité perdue`);
  };

  const bouger = async (id: string, groupe: string, avant: string | null) => {
    const unites = m.unites?.unites;
    if (!unites?.[id]) return;
    afficherErreur("");
    for (const [uid, patch] of deplacer(unites, id, groupe, avant)) {
      if (!(await ecrire(uid, patch))) return;
    }
  };

  const decaler = (id: string, sens: number) => {
    const unites = m.unites?.unites;
    const u = unites?.[id];
    if (!unites || !u) return;
    const g = groupeDe(u);
    const ids = unitesTriees(unites).filter(([, x]) => groupeDe(x) === g).map(([x]) => x);
    const i = ids.indexOf(id);
    if (sens < 0) {
      if (i > 0) void bouger(id, g, ids[i - 1]);
    } else if (i >= 0 && i < ids.length - 1) void bouger(id, g, ids[i + 2] ?? null);
  };

  const supprimer = async (id: string) => {
    const u = unite(id);
    afficherErreur("");
    try {
      const r = await api.supprimerUnite(id);
      if (r) m.appliquerUnites(r);
    } catch (e) {
      afficherErreur(message(e));
      return;
    }
    aConfirmer = null;
    if (u) await noter("", `${u.nom} : unité supprimée`);
  };

  // ---------- suivi de mission ----------

  /** Champ de saisie gardé sous `cle` dans le DOM rendu, ou null. */
  const champSaisie = (cle: string) =>
    [...zone.querySelectorAll<HTMLInputElement>("[data-saisie]")].find((e) => e.dataset.saisie === cle) ?? null;
  const lire = (cle: string, defaut = "") => champSaisie(cle)?.value ?? saisies.get(cle) ?? defaut;

  /** Écrit dans le suivi. Sur succès, `avant` règle l'état local, puis le suivi renvoyé est appliqué et le plan
   *  refait (l'action vient d'un clic ou d'une validation). Renvoie faux en cas d'échec (message affiché). */
  const ecrireMission = async (appel: () => Promise<Missions>, avant?: () => void): Promise<boolean> => {
    let r: Missions;
    try {
      r = await appel();
    } catch (e) {
      afficherErreur(message(e));
      return false;
    }
    avant?.();
    const v = m.missions?.version;
    m.appliquerMissions(r);
    if (m.missions?.version === v || report.enAttente) rendre();
    return true;
  };

  const commencerSuivi = (uid: string) => {
    const c = (n: string) => `suivre:${uid}:${n}`;
    const titre = lire(c("titre"), unite(uid)?.mission ?? "").trim();
    const difficulte = entier(lire(c("difficulte"), "6"), 2, 10);
    const objectif = entier(lire(c("objectif")), 1, 99);
    if (!titre) return afficherErreur("Donne un titre à la mission.");
    if (difficulte === null) return afficherErreur(MSG_DIFFICULTE);
    if (objectif === null) return afficherErreur(MSG_OBJECTIF);
    const cle = "suivre:" + uid;
    if (enVol.has(cle)) return;
    enVol.add(cle);
    afficherErreur("");
    void ecrireMission(() => api.suivreMission(uid, { titre, difficulte, objectif }), () => {
      suivreOuvert.delete(uid);
      for (const n of ["titre", "difficulte", "objectif"]) saisies.delete(c(n));
    }).finally(() => enVol.delete(cle));
  };

  /** Fin de l'édition du titre (Entrée ou sortie du champ) : une seule écriture, et seulement s'il a changé. */
  const validerTitre = (uid: string, texte: string, parEntree: boolean, sansRendu = false) => {
    if (titreEdite !== uid) return;
    titreEdite = null;
    saisies.delete("titre:" + uid);
    const titre = texte.trim();
    const s = suiviDe(uid);
    if (!sansRendu) rendre(); // sinon le focus part vers un bouton du plan : le DOM reste jusqu'à son clic
    if (parEntree) zone.querySelectorAll<HTMLElement>("[data-editer-titre]").forEach((b) => b.dataset.editerTitre === uid && b.focus());
    if (!s || !titre || titre === s.titre) return;
    afficherErreur("");
    void ecrireMission(() => api.reglerMission(uid, { titre })).then((ok) => {
      if (ok || !suiviDe(uid)) return;
      titreEdite = uid; // refus : le champ revient avec le texte tapé
      saisies.set("titre:" + uid, texte);
      rendre();
    });
  };

  const reglerNombre = (el: HTMLInputElement) => {
    const uid = el.dataset.uid!;
    const s = suiviDe(uid);
    if (!s) return;
    const quoi = el.dataset.regle === "difficulte" ? "difficulte" : "objectif";
    const n = quoi === "difficulte" ? entier(el.value, 2, 10) : entier(el.value, 1, 99);
    if (n === null) {
      afficherErreur(quoi === "difficulte" ? MSG_DIFFICULTE : MSG_OBJECTIF);
      el.value = String(s[quoi]);
      return;
    }
    if (n === s[quoi]) return;
    afficherErreur("");
    void ecrireMission(() => api.reglerMission(uid, quoi === "difficulte" ? { difficulte: n } : { objectif: n }));
  };

  /** Frappe dans « Dés » : des faces lisibles préremplissent « Réussites » (le MJ peut l'écraser ensuite). */
  const calculerReussites = (uid: string, texte: string) => {
    const s = suiviDe(uid);
    const faces = facesDepuisTexte(texte);
    if (!s || !faces?.length) return;
    const n = String(reussitesDe(faces, s.difficulte));
    const cle = cleJet(uid, "reussites");
    const el = champSaisie(cle);
    if (el) el.value = n;
    saisies.set(cle, n);
  };

  const oublierJet = (uid: string, champs: readonly string[] = CHAMPS_JET) => {
    for (const c of champs) saisies.delete(cleJet(uid, c));
  };

  /** « Noter le jet » ou « Enregistrer le jet » : la valeur envoyée est celle du champ Réussites au clic. */
  const enregistrerJet = (uid: string) => {
    const s = suiviDe(uid);
    if (!s) return;
    const v = (c: string) => lire(cleJet(uid, c));
    const faces = facesDepuisTexte(v("des"));
    if (faces === null) return afficherErreur(MSG_DES);
    const brut = v("reussites").trim();
    if (!faces.length && brut === "") return afficherErreur(MSG_SANS_JET);
    const reussites = brut === "" ? reussitesDe(faces, s.difficulte) : Number(brut);
    if (!Number.isInteger(reussites)) return afficherErreur("Réussites : un nombre entier");
    const jet = { date: v("date") || date(), par: v("par").trim(), des: faces, reussites, note: v("note").trim() };
    const jid = jetsEdites.get(uid);
    const cle = "jet:" + uid;
    if (enVol.has(cle)) return;
    enVol.add(cle);
    afficherErreur("");
    void ecrireMission(() => (jid ? api.modifierJet(uid, jid, jet) : api.noterJet(uid, jet)), () => {
      // Après une modification, la ligne repart de zéro ; après un nouveau jet, date et « Lancé par » restent.
      oublierJet(uid, jid ? CHAMPS_JET : ["des", "reussites", "note"]);
      jetsEdites.delete(uid);
    }).finally(() => enVol.delete(cle));
  };

  /** ✎ sur un jet : la ligne de saisie reçoit ses valeurs. */
  const chargerJet = (uid: string, jid: string) => {
    const j = suiviDe(uid)?.jets.find((x) => x.id === jid);
    if (!j) return;
    jetsEdites.set(uid, jid);
    const valeurs: Record<string, string> = { date: j.date, par: j.par, des: j.des.join(" "), reussites: String(j.reussites), note: j.note };
    for (const c of CHAMPS_JET) saisies.set(cleJet(uid, c), valeurs[c]);
    rendre();
    champSaisie(cleJet(uid, "des"))?.focus();
  };

  // ---------- formulaire ----------

  const viderFormulaire = () => {
    editee = null;
    for (const n of ["nom", "groupe", "arete", "notes"]) champ(n).value = "";
    champ("membres").value = "0";
    champ("force").value = "0";
    champ("statut").value = "disponible";
    boutonValider.textContent = "Ajouter l'unité";
    boutonAnnuler.hidden = true;
  };

  const modifierUneUnite = (id: string) => {
    const u = unite(id);
    if (!u) return;
    editee = id;
    champ("nom").value = u.nom;
    champ("groupe").value = u.groupe ?? "";
    champ("membres").value = String(u.membres ?? 0);
    champ("arete").value = u.arete ?? "";
    champ("force").value = String(u.force ?? 0);
    champ("statut").value = u.statut;
    champ("notes").value = u.notes ?? "";
    boutonValider.textContent = "Enregistrer l'unité";
    boutonAnnuler.hidden = false;
    formulaire.open = true;
    champ("nom").focus();
  };

  const valider = async () => {
    const unites = m.unites?.unites;
    const nom = champ("nom").value.trim();
    if (!nom) {
      afficherErreur("Donne un nom à l'unité.");
      champ("nom").focus();
      return;
    }
    if (!unites) return afficherErreur(m.erreur ?? "En attente du serveur");
    const base: Partial<Unite> = {
      nom, groupe: champ("groupe").value.trim(), membres: Math.max(0, Number(champ("membres").value) || 0),
      arete: champ("arete").value.trim(), force: Number(champ("force").value) || 0, notes: champ("notes").value.trim(),
    };
    const statut = champ("statut").value as StatutUnite;
    afficherErreur("");
    if (editee) {
      const id = editee;
      const u = unites[id];
      if (!u) return viderFormulaire();
      const patch: Partial<Unite> = statut === u.statut ? { ...base } : { ...base, ...patchStatut(u, statut, date()) };
      if (patch.statut === "vide") Object.assign(patch, { membres: 0, force: 0 });
      if (await ecrire(id, patch)) {
        viderFormulaire();
        if (patch.statut === "perdu") await noter("", `${nom} : unité perdue`);
      }
      return;
    }
    const id = nouvelId(nom, Object.keys(unites), "unite");
    const ordre = Math.max(0, ...Object.values(unites).map((u) => u.ordre ?? 0)) + 1;
    const patch: Partial<Unite> = { ...base, ...patchStatut({ nom, statut }, statut, date()), ordre };
    if (statut === "vide") Object.assign(patch, { membres: 0, force: 0 });
    if (await ecrire(id, patch)) {
      viderFormulaire();
      await noter("", `Nouvelle unité : ${nom}`);
    }
  };

  // ---------- glisser-déposer ----------

  const effacerDepot = () => {
    for (const el of zone.querySelectorAll(CLASSES_DEPOT.map((c) => "." + c).join(","))) el.classList.remove(...CLASSES_DEPOT);
  };

  /** Retire le fantôme et les marques, oublie le glisser. Un rendu reporté pendant le glisser se fait alors. */
  const finirGlisse = () => {
    const g = glisse;
    glisse = null;
    g?.fantome?.remove();
    document.body.classList.remove("glisse-en-cours");
    effacerDepot();
    zone.querySelectorAll(".glisse").forEach((c) => c.classList.remove("glisse"));
    if (g && report.enAttente) report.demander();
    return g;
  };

  /** Où la ligne glissée atterrirait : groupe visé et ligne qui la suivra (null : fin du groupe). */
  const cibleDepot = (x: number, y: number, uid: string) => {
    const el = sous(x, y);
    const section = el?.closest<HTMLElement>(".groupe-unites");
    if (!el || !section || !zone.contains(section)) return null;
    const groupe = section.dataset.groupe ?? "";
    const carte = el.closest<HTMLElement>(".uligne");
    if (carte && carte.dataset.uid === uid) return null; // lâcher sur sa propre ligne : on annule
    if (carte) {
      const r = carte.getBoundingClientRect();
      const apres = y > r.top + r.height / 2; // les lignes s'empilent : moitié haute avant, moitié basse après
      let avant: string | null = carte.dataset.uid ?? null;
      if (apres) {
        let n = carte.nextElementSibling as HTMLElement | null;
        while (n && n.dataset.uid === uid) n = n.nextElementSibling as HTMLElement | null;
        avant = n?.dataset.uid ?? null;
      }
      return { groupe, avant, marque: carte, classe: apres ? "depot-apres" : "depot-avant" };
    }
    return { groupe, avant: null, marque: section, classe: "depot-fin" };
  };

  const surAppui = (e: PointerEvent) => {
    if (glisse || e.button !== 0) return;
    ignorerClic = false;
    const t = e.target;
    if (!(t instanceof Element)) return;
    // On ne glisse que par la tête de la ligne (la ligne fermée), jamais depuis le détail déplié.
    const carte = t.closest(".tete-ligne")?.closest<HTMLElement>(".uligne");
    if (!carte || !zone.contains(carte) || !carte.dataset.uid) return;
    if (e.pointerType === "touch" && !t.closest(".poignee")) return; // au doigt, seule la poignée déplace : le reste fait défiler
    if (e.pointerType === "touch") e.preventDefault();
    glisse = { uid: carte.dataset.uid, pointeur: e.pointerId, carte, x0: e.clientX, y0: e.clientY, fantome: null, dx: 0, dy: 0, cible: null };
  };

  const surDeplacement = (e: PointerEvent) => {
    const g = glisse;
    if (!g || e.pointerId !== g.pointeur) return;
    if (e.buttons === 0) return void finirGlisse(); // bouton relâché hors de la fenêtre : annulation
    if (!g.fantome) {
      if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < SEUIL_GLISSE) return;
      const tete = g.carte.querySelector<HTMLElement>(".tete-ligne") ?? g.carte; // le fantôme n'emporte pas le détail déplié
      const r = tete.getBoundingClientRect();
      g.dx = g.x0 - r.left;
      g.dy = g.y0 - r.top;
      const f = tete.cloneNode(true) as HTMLElement;
      f.classList.add("fantome");
      f.removeAttribute("data-deplier");
      f.removeAttribute("aria-expanded");
      f.setAttribute("aria-hidden", "true"); // simple image du glissé : ni lecteur d'écran, ni focus, ni clic
      f.setAttribute("inert", "");
      f.style.width = r.width + "px";
      document.body.appendChild(f);
      g.fantome = f;
      g.carte.classList.add("glisse");
      document.body.classList.add("glisse-en-cours");
    }
    e.preventDefault();
    g.fantome.style.left = e.clientX - g.dx + "px";
    g.fantome.style.top = e.clientY - g.dy + "px";
    effacerDepot();
    const c = cibleDepot(e.clientX, e.clientY, g.uid);
    g.cible = c ? { groupe: c.groupe, avant: c.avant } : null;
    c?.marque.classList.add(c.classe);
  };

  const surLacher = (e: PointerEvent) => {
    if (glisse && e.pointerId !== glisse.pointeur) return;
    const g = finirGlisse();
    if (g?.fantome) {
      ignorerClic = true; // le clic du relâcher, s'il vient, arrive avant ce délai
      setTimeout(() => (ignorerClic = false), 0);
    }
    if (g?.fantome && g.cible) void bouger(g.uid, g.cible.groupe, g.cible.avant);
  };

  const surAnnulation = () => void (glisse && finirGlisse());

  const surEchap = (e: KeyboardEvent) => {
    if (e.key === "Escape" && !glisse && insigneOuvert) {
      e.preventDefault(); // la grille se referme ; le plan reste ouvert
      e.stopPropagation();
      const id = insigneOuvert;
      insigneOuvert = null;
      rendre();
      zone.querySelector<HTMLElement>(`[data-choisir-insigne="${CSS_ID(id)}"]`)?.focus();
      return;
    }
    if (e.key !== "Escape" || !glisse) return;
    e.preventDefault(); // l'Orbite ne doit pas fermer le plan : Échap n'annule ici que le glisser
    e.stopPropagation();
    finirGlisse();
  };

  // ---------- événements ----------

  const surClic = (e: MouseEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!b || !zone.contains(b)) return;
    const d = b.dataset;
    report.apresClic();
    if (d.deplier !== undefined) {
      if (ignorerClic) return void (ignorerClic = false);
      if (!ouvertes.delete(d.deplier)) ouvertes.add(d.deplier);
      return rendre();
    }
    if (d.choisirInsigne !== undefined) {
      insigneOuvert = insigneOuvert === d.choisirInsigne ? null : d.choisirInsigne;
      return rendre();
    }
    if (d.insigne !== undefined && d.uid) {
      if ((b as HTMLButtonElement).disabled) return;
      insigneOuvert = null;
      afficherErreur("");
      rendre();
      return void ecrire(d.uid, { insigne: d.insigne });
    }
    if (d.membres !== undefined) {
      if (!membresOuverts.delete(d.membres)) membresOuverts.add(d.membres);
      return rendre();
    }
    if (d.forces !== undefined || d.fiche !== undefined) {
      const u = m.unites?.unites[(d.forces ?? d.fiche)!];
      const r = u && m.campagne ? membresUnite(m.campagne, u) : null;
      if (r) nav?.aller("forces", r.cible);
      return;
    }
    if (d.bouger && d.uid) return decaler(d.uid, Number(d.bouger));
    if (d.rappeler) {
      afficherErreur("");
      return void ecrire(d.rappeler, { repere: "", statut: "disponible" });
    }
    if (d.suivre) {
      suivreOuvert.add(d.suivre);
      rendre();
      return champSaisie(`suivre:${d.suivre}:objectif`)?.focus();
    }
    if (d.renoncer) {
      suivreOuvert.delete(d.renoncer);
      return rendre();
    }
    if (d.commencer) return commencerSuivi(d.commencer);
    if (d.editerTitre) {
      titreEdite = d.editerTitre;
      rendre();
      const t = champSaisie("titre:" + d.editerTitre);
      t?.focus();
      return t?.select();
    }
    if (d.terminer) {
      finAConfirmer = d.terminer;
      return rendre();
    }
    if (d.confirmerFin) {
      const uid = d.confirmerFin;
      const cle = "fin:" + uid;
      if (enVol.has(cle)) return;
      enVol.add(cle);
      afficherErreur("");
      return void ecrireMission(() => api.terminerMission(uid), () => {
        finAConfirmer = null;
        jetsEdites.delete(uid);
        oublierJet(uid);
      }).finally(() => enVol.delete(cle));
    }
    if (d.modifierJet && d.uid) return chargerJet(d.uid, d.modifierJet);
    if (d.supprimerJet && d.uid) {
      jetAConfirmer = { uid: d.uid, jid: d.supprimerJet };
      return rendre();
    }
    if (d.confirmerJet && d.uid) {
      const { uid, confirmerJet: jid } = d;
      const cle = `supprjet:${uid}:${jid}`;
      if (enVol.has(cle)) return; // double clic : une seule suppression
      enVol.add(cle);
      afficherErreur("");
      return void ecrireMission(() => api.supprimerJet(uid, jid), () => {
        jetAConfirmer = null;
        if (jetsEdites.get(uid) === jid) {
          jetsEdites.delete(uid);
          oublierJet(uid);
        }
      }).finally(() => enVol.delete(cle));
    }
    if (d.noterJet) return enregistrerJet(d.noterJet);
    if (d.annulerJet) {
      jetsEdites.delete(d.annulerJet);
      oublierJet(d.annulerJet);
      return rendre();
    }
    if (d.modifier) return modifierUneUnite(d.modifier);
    if (d.supprimer) {
      aConfirmer = d.supprimer;
      return rendre();
    }
    if (d.confirmer) return void supprimer(d.confirmer);
    if (b.hasAttribute("data-valider")) return void valider();
    if (b.hasAttribute("data-annuler-edition")) return viderFormulaire();
  };

  const surChangement = (e: Event) => {
    const el = e.target as HTMLElement;
    if (el instanceof HTMLSelectElement) {
      const d = el.dataset;
      if (d.statutUnite) return void changerStatut(d.statutUnite, el.value as StatutUnite);
      if (d.groupeUnite) return void bouger(d.groupeUnite, el.value, null);
      if (d.residence !== undefined) {
        afficherErreur("");
        return void ecrire(d.residence, { residence: el.value });
      }
      if (d.deployer && el.value) {
        afficherErreur("");
        return void ecrire(d.deployer, { repere: el.value });
      }
    } else if (el instanceof HTMLTextAreaElement && el.dataset.mission) {
      modifie = false;
      afficherErreur("");
      const id = el.dataset.mission;
      const cle = "mission:" + id;
      saisies.set(cle, el.value);
      enVol.add(cle);
      echecs.delete(cle);
      return void ecrire(id, { mission: el.value.trim() }).then((ok) => {
        enVol.delete(cle);
        if (ok) saisies.delete(cle);
        else {
          echecs.add(cle);
          rendre();
        }
      });
    } else if (el instanceof HTMLInputElement && el.dataset.titreMission) {
      return validerTitre(el.dataset.titreMission, el.value, false);
    } else if (el instanceof HTMLInputElement && el.dataset.regle) {
      modifie = false;
      return reglerNombre(el);
    } else if (el instanceof HTMLInputElement && el.dataset.retour) {
      modifie = false;
      afficherErreur("");
      return void ecrire(el.dataset.retour, { retour: el.value });
    }
  };

  const surSaisie = (e: Event) => {
    const el = e.target as HTMLElement;
    if (el === champ("nom")) afficherErreur("");
    if (el instanceof HTMLTextAreaElement && el.dataset.mission) saisies.set("mission:" + el.dataset.mission, el.value);
    if (el instanceof HTMLInputElement && el.dataset.saisie) {
      saisies.set(el.dataset.saisie, el.value);
      if (el.dataset.des) calculerReussites(el.dataset.des, el.value);
    }
    if (el.closest(ZONES_RENDU) && champSaisi(el)) modifie = true;
  };

  const surTouche = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    const el = e.target as HTMLElement;
    if (el === champ("nom")) {
      e.preventDefault();
      void valider();
    } else if (el instanceof HTMLInputElement && el.dataset.titreMission) {
      e.preventDefault();
      validerTitre(el.dataset.titreMission, el.value, true);
    } else if (el instanceof HTMLInputElement && el.dataset.saisie) {
      // Entrée dans la ligne de saisie note le jet ; dans le formulaire de suivi, commence le suivi.
      const [quoi, ...reste] = el.dataset.saisie.split(":");
      const uid = reste.slice(0, -1).join(":");
      if (quoi === "jet") {
        e.preventDefault();
        enregistrerJet(uid);
      } else if (quoi === "suivre") {
        e.preventDefault();
        commencerSuivi(uid);
      }
    }
  };

  /** Dépliage d'un <details> d'historique : retenu pour les rendus suivants (toggle ne remonte pas : écouté en capture). */
  const surBascule = (e: Event) => {
    const el = e.target;
    if (!(el instanceof HTMLDetailsElement) || !el.dataset.hist) return;
    if (el.open) histOuverts.add(el.dataset.hist);
    else histOuverts.delete(el.dataset.hist);
  };

  /** Si le focus passe à un autre élément du plan (un bouton qu'on clique), on ne remplace pas le DOM entre
   *  mousedown et mouseup : le rendu reporté se fait après l'action (voir surClic). */
  const surSortie = (e: FocusEvent) => {
    modifie = false;
    const sorti = e.target;
    if (sorti instanceof HTMLInputElement && sorti.dataset.titreMission) {
      const vers = e.relatedTarget;
      validerTitre(sorti.dataset.titreMission, sorti.value, false, vers instanceof Node && zone.contains(vers));
    }
    if (sorti instanceof HTMLTextAreaElement && sorti.dataset.mission) {
      const cle = "mission:" + sorti.dataset.mission;
      if (!enVol.has(cle) && !echecs.has(cle)) saisies.delete(cle); // saisie abandonnée : le serveur reprend la main
    }
    report.sortie(e);
  };

  zone.addEventListener("click", surClic);
  zone.addEventListener("change", surChangement);
  zone.addEventListener("input", surSaisie);
  zone.addEventListener("keydown", surTouche);
  zone.addEventListener("focusout", surSortie);
  zone.addEventListener("toggle", surBascule, true);
  zone.addEventListener("pointerdown", surAppui);
  document.addEventListener("pointermove", surDeplacement);
  document.addEventListener("pointerup", surLacher);
  document.addEventListener("pointercancel", surAnnulation);
  document.addEventListener("keydown", surEchap, true); // capture : avant l'Orbite
  const fin = m.abonner(surMagasin);
  rendre();
  return () => {
    fin();
    zone.removeEventListener("click", surClic);
    zone.removeEventListener("change", surChangement);
    zone.removeEventListener("input", surSaisie);
    zone.removeEventListener("keydown", surTouche);
    zone.removeEventListener("focusout", surSortie);
    zone.removeEventListener("toggle", surBascule, true);
    zone.removeEventListener("pointerdown", surAppui);
    document.removeEventListener("pointermove", surDeplacement);
    document.removeEventListener("pointerup", surLacher);
    document.removeEventListener("pointercancel", surAnnulation);
    document.removeEventListener("keydown", surEchap, true);
    report.oublier();
    finirGlisse();
    zone.replaceChildren();
  };
}
