// Plan Coffre ouvert (disposition A) : trois réserves en tête, la bande « Par mois » et « Avance », puis le détail de la réserve choisie.
// Gestes : ajouter, retirer, teintes, paiements, lignes du mois, relevé pour les joueurs. Les formulaires se déplient sur place,
// jamais par-dessus ; un seul est ouvert à la fois et sa saisie survit aux redessins venus du serveur.
// Un mouvement ne se modifie ni ne s'efface. Tout texte venu du serveur est échappé.
import { defautApi, ErreurServeur, type Api } from "../api";
import { colonnesTeintes, echeance, mouvementsDe, nombre, releve, texteAvance, type ColonneTeinte } from "../domaine/coffre";
import { dateLongue, pluriel } from "../domaine/dates";
import type { Magasin } from "../magasin";
import { defiler, niveau } from "../mouvement";
import { cleFocus, esc, estChamp, rendreFocus } from "../outils";
import { creerReport } from "../outils/report";
import type { Campagne, Coffre, LigneMois, MouvementCoffre, PaiementCoffre } from "../types";
import "./coffre.css";

const LIBELLE_RELEVE = "Relevé pour les joueurs";

/** État des gestes, lu par le rendu du détail. */
interface Gestes {
  form: Formulaire | null;
  envoi: boolean;
  /** "clore:<id>" ou "ligne:<id>" : le bouton attend son second clic. */
  aConfirmer: string | null;
  modifTeintes: boolean;
  /** Refus du serveur pour le formulaire ouvert : il s'affiche dans le formulaire, près de « Enregistrer ». */
  refus: string | null;
}

/** Identifiant du message de refus affiché dans le formulaire (un seul formulaire ouvert à la fois). */
const ID_REFUS = "cof-refus";

/** Champ nommé en tête d'un message du serveur (« quantite : il ne reste que… »), ou "". */
function champRefuse(msg: string): string {
  const m = /^([a-z_]+) : /.exec(msg);
  return m ? m[1] : "";
}

/** Message d'une erreur : celui du serveur tel quel. */
function message(e: unknown): string {
  if (e instanceof ErreurServeur || e instanceof Error) return e.message;
  return String(e);
}

/** Sélecteur d'un bouton par ses attributs data-* (le focus y revient après un rendu). */
function cleDe(el: HTMLElement): string {
  return el.tagName.toLowerCase() + [...el.attributes].filter((x) => x.name.startsWith("data-"))
    .map((x) => `[${x.name}="${x.value.replace(/["\\]/g, "\\$&")}"]`).join("");
}

// ---------- formulaires des gestes ----------

type Reserve = "tass" | "artefacts" | "teinte";

/** Valeur du choix « Nouvelle teinte… » ; jamais envoyée au serveur. */
const NOUVELLE = "__nouvelle";

const RYTHMES = { semaine: "par semaine", mois: "par mois", fois: "une seule fois" } as const;

type Valeurs = Record<string, string | boolean>;

/** Le formulaire ouvert (un seul à la fois). */
interface Formulaire {
  /** Où il s'affiche : "geste:ajout", "geste:retrait", "teinte:<id>", "paiement", "repousser:<id>", "ligne". */
  cle: string;
  /** Sélecteur du bouton qui l'a ouvert : le focus y revient à la fermeture. */
  retour: string;
  /** La saisie, gardée d'un rendu à l'autre. */
  v: Valeurs;
}

/** Formulaire neuf, prérempli (date en jeu, teinte, valeurs actuelles d'une teinte ou d'un paiement). */
function nouveauFormulaire(cle: string, retour: string, k: Coffre, date: string): Formulaire {
  const [genre, id = ""] = cle.split(":");
  let v: Valeurs = {};
  if (genre === "geste") {
    const premiere = colonnesTeintes(k).flatMap((c) => c.teintes)[0]?.[0];
    v = { quantite: "", texte: "", date, objet: "", confie: "", teinte: premiere ?? (id === "ajout" ? NOUVELLE : ""),
      nom: "", famille: k.familles[0] ?? "", coef: "1", scellee: false };
  } else if (genre === "teinte") {
    const t = k.teintes[id];
    v = { nom: t?.nom ?? "", famille: t?.famille ?? "", coef: String(t?.coef ?? ""), scellee: t?.scellee ?? false };
  } else if (genre === "paiement") {
    v = { libelle: "", montant: "", rythme: "mois", jusquau: date };
  } else if (genre === "repousser") {
    v = { jusquau: k.paiements[id]?.jusquau ?? date };
  } else if (genre === "ligne") {
    v = { nom: "", montant: "", sens: "sort" };
  }
  return { cle, retour, v };
}

// ---------- champs ----------

const val = (f: Formulaire, k: string) => esc(f.v[k] ?? "");
const champTexte = (f: Formulaire, k: string, l: string, max: number) =>
  `<label>${l} <input type="text" data-champ="${k}" value="${val(f, k)}" maxlength="${max}"></label>`;
const champEntier = (f: Formulaire, k: string, l: string, min: number, max?: number) =>
  `<label>${l} <input type="number" inputmode="numeric" data-champ="${k}" value="${val(f, k)}" min="${min}"${max ? ` max="${max}"` : ""} step="1"></label>`;
const champDate = (f: Formulaire, k: string, l: string) => `<label>${l} <input type="date" data-champ="${k}" value="${val(f, k)}"></label>`;
const champChoix = (f: Formulaire, k: string, l: string, options: [string, string][]) =>
  `<label>${l} <select data-champ="${k}">${options.map(([v, t]) =>
    `<option value="${esc(v)}"${f.v[k] === v ? " selected" : ""}>${esc(t)}</option>`).join("")}</select></label>`;
const champCase = (f: Formulaire, k: string, l: string) =>
  `<label class="cof-coche"><input type="checkbox" data-champ="${k}"${f.v[k] ? " checked" : ""}> ${l}</label>`;

function choixTeinte(f: Formulaire, k: Coffre, ajout: boolean): string {
  const groupes = colonnesTeintes(k).filter((c) => c.teintes.length).map((c) =>
    `<optgroup label="${esc(c.famille)}">${c.teintes.map(([id, t]) =>
      `<option value="${esc(id)}"${f.v.teinte === id ? " selected" : ""}>${esc(t.nom)} (${nombre(t.quantite)})</option>`).join("")}</optgroup>`).join("");
  const fin = ajout ? `<option value="${NOUVELLE}"${f.v.teinte === NOUVELLE ? " selected" : ""}>Nouvelle teinte…</option>`
    : groupes ? "" : `<option value="">Aucune teinte</option>`;
  return `<label>Teinte <select data-champ="teinte">${groupes}${fin}</select></label>`;
}

/** Nom, famille, coefficient, scellée : la fiche d'une teinte (création ou modification). */
const ficheTeinte = (f: Formulaire, k: Coffre) => `${champTexte(f, "nom", "Nom de la teinte", 60)}
  ${champChoix(f, "famille", "Famille", k.familles.map((x) => [x, x]))}
  ${champEntier(f, "coef", "Coefficient", 1, 99)}
  ${champCase(f, "scellee", "scellée (dangereuse à utiliser)")}`;

function corpsGeste(f: Formulaire, k: Coffre, r: Reserve, sens: string): string {
  const explication = champTexte(f, "texte", "Explication", 300);
  const date = champDate(f, "date", "Date en jeu");
  if (r === "tass") return `${champEntier(f, "quantite", "Montant", 1)}${explication}${date}`;
  if (r === "artefacts") {
    return `${champTexte(f, "objet", "Objet", 120)}${champEntier(f, "quantite", "Valeur", 1)}
      ${sens === "retrait" ? champTexte(f, "confie", "Confié à", 120) : ""}${explication}${date}`;
  }
  const nouvelle = sens === "ajout" && f.v.teinte === NOUVELLE;
  return `${choixTeinte(f, k, sens === "ajout")}${nouvelle ? ficheTeinte(f, k) : ""}
    ${champEntier(f, "quantite", "Quantité", nouvelle ? 0 : 1)}${explication}
    ${nouvelle ? `<p class="doux cof-large">La nouvelle teinte est enregistrée à la date en jeu.</p>` : date}`;
}

const TITRES: Record<Reserve, string> = { tass: "tass pur", artefacts: "réserve d'artefacts", teinte: "tass teinté" };

/** Le formulaire ouvert, en HTML. `envoi` : un appel est en cours, « Enregistrer » est désactivé. `refus` : message du serveur. */
function htmlFormulaire(f: Formulaire, k: Coffre, r: Reserve, envoi: boolean, refus: string | null): string {
  const [genre, id = ""] = f.cle.split(":");
  let titre = "";
  let corps = "";
  if (genre === "geste") {
    titre = `${id === "ajout" ? "Ajouter au" : "Retirer du"} ${TITRES[r]}`;
    corps = corpsGeste(f, k, r, id);
  } else if (genre === "teinte") {
    titre = `Modifier la teinte ${k.teintes[id]?.nom ?? ""}`;
    corps = ficheTeinte(f, k);
  } else if (genre === "paiement") {
    titre = "Ajouter un paiement";
    corps = `${champTexte(f, "libelle", "Qui, pour quoi", 200)}${champEntier(f, "montant", "Montant", 1)}
      ${champChoix(f, "rythme", "Rythme", Object.entries(RYTHMES))}${champDate(f, "jusquau", "Payé jusqu'au")}`;
  } else if (genre === "repousser") {
    titre = `Repousser ${k.paiements[id]?.libelle ?? ""}`;
    corps = champDate(f, "jusquau", "Payé jusqu'au");
  } else if (genre === "ligne") {
    titre = "Ajouter une ligne du mois";
    corps = `${champTexte(f, "nom", "Nom", 120)}${champEntier(f, "montant", "Montant par mois", 1)}
      ${champChoix(f, "sens", "Sens", [["sort", "Sort (charge)"], ["entre", "Entre (recette)"]])}`;
  }
  const avis = refus ? `<p class="cof-refus cof-large" id="${ID_REFUS}"><span class="cof-hachure" aria-hidden="true"></span>${esc(refus)}</p>` : "";
  const decrit = refus ? ` aria-describedby="${ID_REFUS}"` : "";
  return `<form class="cof-form" data-form="${esc(f.cle)}" aria-label="${esc(titre)}">${corps}${avis}
    <div class="cof-actions"><button type="submit" data-enregistrer${decrit}${envoi ? " disabled" : ""}>Enregistrer</button><button type="button" data-annuler>Annuler</button></div></form>`;
}

// ---------- envoi ----------

/** Entier saisi ; vide ou illisible → null, que le serveur refuse avec son propre message. */
function entier(x: string | boolean | undefined): number | null {
  const s = String(x ?? "").trim();
  const n = Number(s);
  return s === "" || !Number.isFinite(n) ? null : n;
}
const txt = (x: string | boolean | undefined) => String(x ?? "").trim();

const paiementComplet = (p: PaiementCoffre): PaiementCoffre =>
  ({ libelle: p.libelle, montant: p.montant, rythme: p.rythme, jusquau: p.jusquau, clos: p.clos });
const ligneComplete = (l: LigneMois): LigneMois => ({ nom: l.nom, montant: l.montant, sens: l.sens, active: l.active });

/** L'appel au serveur qui enregistre le formulaire ; null s'il n'y a plus rien à enregistrer (paiement disparu). */
function ecriture(f: Formulaire, k: Coffre, r: Reserve, api: Api): (() => Promise<Campagne>) | null {
  const [genre, id = ""] = f.cle.split(":");
  const v = f.v;
  if (genre === "geste") {
    const sens = id;
    const base = { reserve: r, sens, quantite: entier(v.quantite), texte: txt(v.texte), date: txt(v.date) };
    if (r === "tass") return () => api.mouvementCoffre(base);
    if (r === "artefacts") {
      return () => api.mouvementCoffre({ ...base, objet: txt(v.objet), ...(sens === "retrait" ? { confie: txt(v.confie) } : {}) });
    }
    if (sens === "ajout" && v.teinte === NOUVELLE) {
      return () => api.creerTeinte({ nom: txt(v.nom), famille: v.famille, coef: entier(v.coef), scellee: v.scellee === true,
        quantite: entier(v.quantite) ?? 0, texte: txt(v.texte) });
    }
    return () => api.mouvementCoffre({ ...base, teinte: v.teinte });
  }
  if (genre === "teinte") {
    return () => api.modifierTeinte(id, { nom: txt(v.nom), famille: v.famille, coef: entier(v.coef), scellee: v.scellee === true });
  }
  if (genre === "paiement") {
    return () => api.ecrirePaiement(null, { libelle: txt(v.libelle), montant: entier(v.montant), rythme: v.rythme, jusquau: txt(v.jusquau), clos: false });
  }
  if (genre === "repousser") {
    const p = k.paiements[id];
    return p ? () => api.ecrirePaiement(id, { ...paiementComplet(p), jusquau: txt(v.jusquau) }) : null;
  }
  if (genre === "ligne") {
    return () => api.ecrireLigne(null, { nom: txt(v.nom), montant: entier(v.montant), sens: v.sens, active: true });
  }
  return null;
}

/** « 16 avril » dans l'année de la date en jeu, « 16 avril 2020 » sinon. */
function court(d: string, ref: string): string {
  const l = dateLongue(d);
  return d.slice(0, 4) === ref.slice(0, 4) ? l.split(" ").slice(0, 2).join(" ") : l;
}

/** Part d'une jauge, en pourcentage borné à 0–100. */
function part(n: number, sur: number): number {
  return sur > 0 ? Math.max(0, Math.min(100, (n / sur) * 100)) : 0;
}

const jauge = (pct: number, cls = "") => `<div class="cof-jauge${cls}" aria-hidden="true"><i style="width:${pct.toFixed(1)}%"></i></div>`;

/** Montant signé : « + 300 » ou « − 300 », avec la classe du sens. */
const signe = (n: number, entre: boolean) => `<span class="${entre ? "cof-entre" : "cof-sort"}">${entre ? "+" : "−"} ${nombre(n)}</span>`;

function carte(r: Reserve, choisie: Reserve, nom: string, chiffre: number, unite: string, appui: string, pct: number): string {
  return `<button type="button" class="cof-reserve" data-reserve="${r}" aria-pressed="${r === choisie}">
    <h3>${nom}</h3>
    <div class="cof-chiffre"><span class="cof-valeur">${nombre(chiffre)}</span> <span class="cof-unite">${unite}</span></div>
    <div class="doux cof-petit">${appui}</div>${jauge(pct)}</button>`;
}

function reserves(k: Coffre, choisie: Reserve): string {
  const sortis = mouvementsDe(k, "artefacts").filter((x) => x.sens === "retrait").length;
  const nbTeintes = Object.keys(k.teintes).length;
  return `<div class="cof-reserves">
    ${carte("tass", choisie, "Tass pur", k.tass.solde, "tass", `${nombre(k.tass.depart)} au ${esc(dateLongue(k.tass.depart_date).split(" ").slice(0, 2).join(" "))}`, part(k.tass.solde, k.tass.depart))}
    ${carte("artefacts", choisie, "Artefacts", k.artefacts.reste, "de valeur", `sur ${nombre(k.artefacts.depart)} · ${pluriel(sortis, "objet sorti", "objets sortis")}`, part(k.artefacts.reste, k.artefacts.depart))}
    ${carte("teinte", choisie, "Tass teinté", k.teinte_unites, "unités", `${pluriel(nbTeintes, "teinte", "teintes")} · vaut environ ${nombre(k.teinte_valeur)}`, 100)}
  </div>`;
}

function bande(k: Coffre): string {
  const a = texteAvance(k.avance);
  const etat = k.avance.etat && a.etat ? `<span class="cof-pastille" data-etat="${esc(k.avance.etat)}" aria-hidden="true"></span><b>${esc(a.etat)}</b> : ` : "";
  const cases = k.avance.cas === "sans_charge" ? ""
    : `<div class="cof-cases" role="img" aria-label="${a.cases} cases sur 12">${Array.from({ length: 12 }, (_, i) => `<i style="--i:${11 - i}"${i < a.cases ? ` class="cof-allumee"` : ""}></i>`).join("")}</div>`;
  return `<div class="cof-bande">
    <div class="cof-bloc"><h3>Par mois</h3>
      <div class="cof-flux"><span>Entre par mois</span><b class="cof-mono">${signe(k.mois.entre, true)}</b></div>
      <div class="cof-flux"><span>Sort par mois</span><b class="cof-mono">${signe(k.mois.sort, false)}</b></div></div>
    <div class="cof-bloc"><h3>Avance</h3><div>${etat}${esc(a.phrase)}</div>${cases}</div>
  </div>`;
}

const vide = (cols: number, t: string) => `<tr><td colspan="${cols}" class="doux cof-vide">${t}</td></tr>`;

/** Le formulaire ouvert s'il s'affiche à cet endroit. */
const formSi = (g: Gestes, cle: string, k: Coffre, r: Reserve) => (g.form?.cle === cle ? htmlFormulaire(g.form, k, r, g.envoi, g.refus) : "");

/** « Ajouter » et « Retirer » d'une réserve, et leur formulaire déplié dessous. */
function barreGestes(g: Gestes, k: Coffre, r: Reserve): string {
  const ouvert = (s: string) => g.form?.cle === `geste:${s}`;
  return `<div class="cof-gestes"><button type="button" data-geste="ajout" aria-expanded="${ouvert("ajout")}">Ajouter</button>
    <button type="button" data-geste="retrait" aria-expanded="${ouvert("retrait")}">Retirer</button></div>
    ${formSi(g, "geste:ajout", k, r)}${formSi(g, "geste:retrait", k, r)}`;
}

/** Une ligne de tableau qui porte un formulaire sur toute sa largeur (un formulaire ne se pose pas directement dans un tableau). */
const ligneForm = (html: string, cols: number) => (html ? `<tr class="cof-tr-form"><td colspan="${cols}">${html}</td></tr>` : "");

function detailTass(k: Coffre, date: string, g: Gestes): string {
  // Dans l'ordre de saisie, sous la ligne de départ : le solde après se lit de haut en bas.
  const mv = mouvementsDe(k, "tass").reverse();
  const lignesMv = mv.map((x) => `<tr data-mvt="${esc(x.id)}"><td>${esc(court(x.date, date))}</td><td>${esc(x.texte)}</td>
    <td class="cof-n">${signe(x.quantite, x.sens === "ajout")}</td><td class="cof-n">${nombre(x.apres)}</td></tr>`).join("");
  const paiements = Object.entries(k.paiements).filter(([, p]) => !p.clos);
  const lignesPaie = paiements.map(([id, p]) => {
    const e = echeance(p, date);
    const ech = e.retard ? `<span class="cof-hachure" aria-hidden="true"></span>${esc(e.texte)}` : `<span class="doux">${esc(e.texte)}</span>`;
    const confirmer = g.aConfirmer === `clore:${id}`;
    return `<tr data-paiement="${esc(id)}"${e.retard ? ` class="cof-retard"` : ""}><td>${esc(p.libelle)}</td><td class="cof-n">${nombre(p.montant)}</td>
      <td>${RYTHMES[p.rythme] ?? esc(p.rythme)}</td><td>${esc(court(p.jusquau, date))}</td><td>${ech}</td>
      <td class="cof-boutons"><button type="button" class="petit" data-repousser="${esc(id)}" aria-expanded="${g.form?.cle === `repousser:${id}`}" aria-label="Repousser : ${esc(p.libelle)}">Repousser</button>
        <button type="button" class="petit" data-clore="${esc(id)}" aria-label="${confirmer ? "Confirmer la clôture" : "Clore"} : ${esc(p.libelle)}">${confirmer ? "Confirmer la clôture" : "Clore"}</button></td></tr>
      ${ligneForm(formSi(g, `repousser:${id}`, k, "tass"), 6)}`;
  }).join("");
  const lignes = Object.entries(k.lignes);
  const lignesMois = lignes.map(([id, l]) => {
    const confirmer = g.aConfirmer === `ligne:${id}`;
    return `<tr${l.active ? "" : ` class="cof-inactive"`}>
      <td><label class="cof-coche"><input type="checkbox" data-active-ligne="${esc(id)}"${l.active ? " checked" : ""} aria-label="Ligne active : ${esc(l.nom)}"> active</label></td>
      <td>${esc(l.nom)}${l.active ? "" : ` <span class="doux">(inactive)</span>`}</td>
      <td class="cof-n">${signe(l.montant, l.sens === "entre")}</td>
      <td class="cof-boutons"><button type="button" class="petit" data-supprimer-ligne="${esc(id)}" aria-label="${confirmer ? "Confirmer la suppression" : "Supprimer"} : ${esc(l.nom)}">${confirmer ? "Confirmer la suppression" : "Supprimer"}</button></td></tr>`;
  }).join("");
  return `${barreGestes(g, k, "tass")}
    <h3>Mouvements du tass pur</h3>
    <table class="cof-mouvements"><thead><tr><th>Date en jeu</th><th>Explication</th><th class="cof-n">Montant</th><th class="cof-n">Solde après</th></tr></thead>
    <tbody><tr class="cof-depart"><td>${esc(court(k.tass.depart_date, date))}</td><td>Coffre de départ</td><td class="cof-n"></td><td class="cof-n">${nombre(k.tass.depart)}</td></tr>
    ${lignesMv || vide(4, "Aucun mouvement")}</tbody></table>
    <h3>Paiements en cours</h3>
    <table><thead><tr><th>Qui, pour quoi</th><th class="cof-n">Montant</th><th>Rythme</th><th>Payé jusqu'au</th><th>Échéance</th><th><span class="cof-cache">Gestes</span></th></tr></thead>
    <tbody>${lignesPaie || vide(6, "Aucun paiement en cours")}</tbody></table>
    <div class="cof-gestes"><button type="button" class="petit" data-ajout-paiement aria-expanded="${g.form?.cle === "paiement"}">Ajouter un paiement</button></div>
    ${formSi(g, "paiement", k, "tass")}
    <h3>Lignes du mois</h3>
    <table><tbody>${lignesMois || vide(4, "Aucune ligne du mois")}</tbody></table>
    <div class="cof-gestes"><button type="button" class="petit" data-ajout-ligne aria-expanded="${g.form?.cle === "ligne"}">Ajouter une ligne du mois</button></div>
    ${formSi(g, "ligne", k, "tass")}`;
}

function detailArtefacts(k: Coffre, date: string, g: Gestes): string {
  const mv = mouvementsDe(k, "artefacts");
  const lignes = mv.map((x) => `<tr data-mvt="${esc(x.id)}"><td>${esc(court(x.date, date))}</td><td>${esc(x.objet || x.texte)}</td><td>${esc(x.confie)}</td>
    <td class="cof-n">${signe(x.quantite, x.sens === "ajout")}</td></tr>`).join("");
  return `${barreGestes(g, k, "artefacts")}
    <h3>Réserve d'artefacts</h3>
    <p class="cof-reste">Il reste <b>${nombre(k.artefacts.reste)}</b> sur ${nombre(k.artefacts.depart)} tass de valeur. Cette réserve ne se change pas en tass pur.</p>
    ${jauge(part(k.artefacts.reste, k.artefacts.depart), " cof-jauge-haute")}
    <h3>Mouvements d'artefacts</h3>
    <table><thead><tr><th>Date en jeu</th><th>Objet</th><th>Confié à</th><th class="cof-n">Valeur</th></tr></thead>
    <tbody>${lignes || vide(4, "Aucun mouvement")}</tbody></table>`;
}

function famille(c: ColonneTeinte, k: Coffre, g: Gestes): string {
  const prix = !c.teintes.length ? "" : c.coefMin === c.coefMax ? `une unité vaut ${c.coefMin} tass` : `une unité vaut ${c.coefMin} à ${c.coefMax} tass`;
  const lignes = c.teintes.map(([id, t]) => {
    const modifier = g.modifTeintes
      ? `<button type="button" class="petit" data-modifier-teinte="${esc(id)}" aria-expanded="${g.form?.cle === `teinte:${id}`}" aria-label="Modifier ${esc(t.nom)}">Modifier</button>` : "";
    const form = formSi(g, `teinte:${id}`, k, "teinte");
    return `<li data-teinte="${esc(id)}"${t.scellee ? ` class="cof-scellee"` : ""}><span class="cof-nom">${esc(t.nom)}${t.scellee ? `<span class="cof-cache"> (scellée)</span>` : ""}</span>
      <span class="cof-coef">×${esc(t.coef)}</span><span class="cof-qte">${nombre(t.quantite)}</span>${modifier}</li>
      ${form ? `<li class="cof-li-form">${form}</li>` : ""}`;
  }).join("");
  return `<div class="cof-famille" data-famille="${esc(c.famille)}"><h4>${esc(c.famille)}</h4><div class="cof-prix">${prix}</div>
    <div class="cof-total"><span><b>${nombre(c.unites)}</b> unités</span><span class="doux">vaut ${nombre(c.valeur)}</span></div>
    <ul>${lignes || `<li class="doux cof-vide">Aucune teinte</li>`}</ul></div>`;
}

function detailTeinte(k: Coffre, date: string, ouvert: boolean, g: Gestes): string {
  const nbTeintes = Object.keys(k.teintes).length;
  const scellees = Object.values(k.teintes).some((t) => t.scellee);
  const mv = mouvementsDe(k, "teinte");
  const nomTeinte = (x: MouvementCoffre) => k.teintes[x.teinte]?.nom ?? x.teinte;
  const lignes = mv.map((x) => `<tr data-mvt="${esc(x.id)}"><td>${esc(court(x.date, date))}</td><td>${esc(nomTeinte(x))}</td><td>${esc(x.texte)}</td>
    <td class="cof-n">${signe(x.quantite, x.sens === "ajout")}</td></tr>`).join("");
  return `${barreGestes(g, k, "teinte")}
    <h3>Tass teinté</h3>
    <div class="cof-resume"><span><b>${nombre(k.teinte_unites)}</b> unités</span>
      <span><b>${nbTeintes}</b> ${nbTeintes > 1 ? "teintes" : "teinte"} en ${pluriel(k.familles.length, "famille", "familles")}</span>
      <span>vaut environ <b>${nombre(k.teinte_valeur)}</b> tass incolore</span>
      <button type="button" class="petit" data-modif-teintes aria-pressed="${g.modifTeintes}">Modifier les teintes</button></div>
    <p class="doux cof-petit cof-aide">Du plus courant (à gauche) au plus rare (à droite). Le chiffre « ×2 » veut dire : une unité de cette teinte vaut 2 tass incolores. Ce tass ne se change pas en tass pur.</p>
    <div class="cof-familles${g.modifTeintes ? " cof-modif" : ""}">${colonnesTeintes(k).map((c) => famille(c, k, g)).join("")}</div>
    ${scellees ? `<p class="doux cof-petit cof-legende-scellee">Souligné en tirets : teinte scellée, dangereuse à utiliser.</p>` : ""}
    <details class="cof-volet" data-volet="teinte"${ouvert ? " open" : ""}><summary>Derniers mouvements</summary>
      <table><thead><tr><th>Date en jeu</th><th>Teinte</th><th>Explication</th><th class="cof-n">Quantité</th></tr></thead>
      <tbody>${lignes || vide(4, "Aucun mouvement")}</tbody></table></details>`;
}

// ---------- animations ----------

/** Ce que montrait le rendu précédent : les effets comparent le nouveau rendu à celui-ci. */
interface Vu {
  k: Coffre;
  date: string;
  choisie: Reserve;
  form: string | null;
}

/** Pose l'état d'avant, force un recalcul, puis l'état final : la transition CSS joue sur un élément tout juste dessiné. */
function depuis(el: HTMLElement | null, avant: (e: HTMLElement) => void, apres: (e: HTMLElement) => void): void {
  if (!el) return;
  avant(el);
  void el.offsetWidth;
  apres(el);
}

const allumer = (n: number) => (b: HTMLElement) => [...b.children].forEach((c, i) => c.classList.toggle("cof-allumee", i < n));

/**
 * Effets du rendu par rapport au précédent (jamais au premier) : classes passagères, défilement des chiffres,
 * transitions des jauges et des cases. La valeur finale est toujours en place. Renvoie l'arrêt des défilements.
 */
function animer(corps: HTMLElement, av: Vu, k: Coffre, choisie: Reserve, form: string | null): (() => void)[] {
  const arrets: (() => void)[] = [];
  const complet = niveau() === "complete";
  if (choisie !== av.choisie) corps.querySelector(".cof-detail")?.classList.add("cof-apparait");
  if (form && form !== av.form) corps.querySelector(".cof-form")?.classList.add("cof-apparait");

  // Grands chiffres des réserves et leur jauge.
  const chiffres: [Reserve, number, number, number, number][] = [
    ["tass", av.k.tass.solde, k.tass.solde, part(av.k.tass.solde, av.k.tass.depart), part(k.tass.solde, k.tass.depart)],
    ["artefacts", av.k.artefacts.reste, k.artefacts.reste, part(av.k.artefacts.reste, av.k.artefacts.depart), part(k.artefacts.reste, k.artefacts.depart)],
    ["teinte", av.k.teinte_unites, k.teinte_unites, 100, 100],
  ];
  const cartes = [...corps.querySelectorAll<HTMLElement>("[data-reserve]")];
  for (const [r, de, a, pDe, pA] of chiffres) {
    const carte = cartes.find((b) => b.dataset.reserve === r);
    if (!carte) continue;
    if (de !== a) {
      arrets.push(defiler(carte.querySelector<HTMLElement>(".cof-valeur")!, de, a, nombre));
      if (complet) carte.querySelector(".cof-chiffre")?.classList.add("eclat");
    }
    if (pDe !== pA) {
      depuis(carte.querySelector<HTMLElement>(".cof-jauge i"), (i) => { i.style.width = `${pDe.toFixed(1)}%`; },
        (i) => { i.style.width = `${pA.toFixed(1)}%`; });
    }
  }

  // Mois d'avance : les cases passent de l'ancien compte au nouveau.
  const casesDe = av.k.avance.cas === "sans_charge" ? null : texteAvance(av.k.avance).cases;
  const casesA = texteAvance(k.avance).cases;
  if (casesDe !== null && casesDe !== casesA) depuis(corps.querySelector<HTMLElement>(".cof-cases"), allumer(casesDe), allumer(casesA));

  // Teintes : la ligne qui change s'éclaire, le total de sa colonne défile.
  const totaux = new Map(colonnesTeintes(av.k).map((c) => [c.famille, c.unites]));
  const colonnes = new Map(colonnesTeintes(k).map((c) => [c.famille, c.unites]));
  corps.querySelectorAll<HTMLElement>("[data-famille]").forEach((f) => {
    const de = totaux.get(f.dataset.famille!);
    const a = colonnes.get(f.dataset.famille!);
    const b = f.querySelector<HTMLElement>(".cof-total b");
    if (b && de !== undefined && a !== undefined && de !== a) arrets.push(defiler(b, de, a, nombre));
  });
  if (!complet) return arrets;

  corps.querySelectorAll<HTMLElement>("[data-teinte]").forEach((li) => {
    const id = li.dataset.teinte!;
    if (av.k.teintes[id]?.quantite !== k.teintes[id]?.quantite) li.classList.add("eclat");
  });
  const connus = new Set(av.k.mouvements.map((x) => x.id));
  corps.querySelectorAll<HTMLElement>("[data-mvt]").forEach((tr) => {
    if (!connus.has(tr.dataset.mvt!)) tr.classList.add("cof-nouveau");
  });
  if (k.avance.etat !== av.k.avance.etat) corps.querySelector(".cof-pastille")?.classList.add("cof-bat");
  // Échéance dépassée qui apparaît : la pastille hachurée bat, puis reste fixe.
  corps.querySelectorAll<HTMLElement>("[data-paiement]").forEach((tr) => {
    const p = av.k.paiements[tr.dataset.paiement!];
    if (!(p && !p.clos && echeance(p, av.date).retard)) tr.querySelector(".cof-hachure")?.classList.add("cof-bat");
  });
  return arrets;
}

export function ouvrirCoffre(zone: HTMLElement, m: Magasin, api: Api = defautApi): () => void {
  let choisie: Reserve = "tass";
  let vu: (number | string | null)[] = [];
  const g: Gestes = { form: null, envoi: false, aConfirmer: null, modifTeintes: false, refus: null };
  /** Refus du serveur pour le dernier geste ; gardé jusqu'au geste suivant. */
  let refus: string | null = null;
  let modifie = false;
  let fini = false;
  let minuterie: ReturnType<typeof setTimeout> | null = null;
  /** Le rendu précédent, null avant le premier coffre : rien ne s'anime à l'ouverture ni à la première arrivée. */
  let avant: Vu | null = null;
  let arrets: (() => void)[] = [];
  let rendus = 0;

  zone.innerHTML = `<div class="cof">
    <div class="cof-tete"><button type="button" data-releve>${LIBELLE_RELEVE}</button></div>
    <div class="cof-copie" hidden></div>
    <div role="alert" class="erreur"></div>
    <div class="cof-corps"></div>
  </div>`;
  const corps = zone.querySelector<HTMLElement>(".cof-corps")!;
  const boutonReleve = zone.querySelector<HTMLButtonElement>("[data-releve]")!;
  const copie = zone.querySelector<HTMLElement>(".cof-copie")!;
  const alerte = zone.querySelector<HTMLElement>("[role=alert]")!;

  /** L'alerte du haut n'est réécrite que si son texte change (sinon elle serait relue à chaque redessin). */
  const ecrireAlerte = (t: string) => {
    if (alerte.textContent !== t) alerte.textContent = t;
  };
  const oublierRefus = () => {
    refus = null;
    g.refus = null;
  };

  const formOuvert = () => zone.querySelector<HTMLFormElement>("form.cof-form");

  const rendre = () => {
    const c = m.campagne;
    vu = [c?.version ?? null, m.erreur];
    rendus++;
    arrets.forEach((f) => f());
    arrets = [];
    modifie = false;
    report.oublier();
    const k = c?.coffre;
    boutonReleve.hidden = !k;
    ecrireAlerte(refus ?? (k ? m.erreur ?? "" : ""));
    if (!c || !k) {
      avant = null;
      corps.innerHTML = `<p class="doux">${esc(!c ? m.erreur ?? "En attente du serveur" : "Le coffre n'est pas encore rempli")}</p>`;
      return;
    }
    // Un formulaire dont la cible a disparu se referme.
    const [genre, id = ""] = g.form?.cle.split(":") ?? [];
    if ((genre === "teinte" && !k.teintes[id]) || (genre === "repousser" && (!k.paiements[id] || k.paiements[id].clos))) g.form = null;
    const defile = zone.scrollTop;
    const focus = cleFocus(zone);
    const volet = corps.querySelector<HTMLDetailsElement>("[data-volet]")?.open ?? false;
    const detail = choisie === "tass" ? detailTass(k, c.date_jeu, g)
      : choisie === "artefacts" ? detailArtefacts(k, c.date_jeu, g) : detailTeinte(k, c.date_jeu, volet, g);
    corps.innerHTML = `${reserves(k, choisie)}${bande(k)}<section class="cof-detail" aria-label="Détail de la réserve">${detail}</section>`;
    const form = g.form?.cle ?? null;
    if (avant && niveau() !== "aucune") arrets = animer(corps, avant, k, choisie, form);
    avant = { k, date: c.date_jeu, choisie, form };
    // Le champ nommé par le refus est décrit par le message affiché dans le formulaire.
    if (g.refus) formOuvert()?.querySelector(`[data-champ="${champRefuse(g.refus)}"]`)?.setAttribute("aria-describedby", ID_REFUS);
    rendreFocus(zone, focus);
    zone.scrollTop = defile;
  };

  const saisieEnCours = () => {
    const a = document.activeElement;
    return modifie && estChamp(a) && zone.contains(a);
  };
  const report = creerReport(zone, () => rendre(), saisieEnCours);

  const surMagasin = () => {
    const maintenant = [m.campagne?.version ?? null, m.erreur];
    if (!maintenant.every((v, i) => v === vu[i])) report.demander();
  };

  // ---------- formulaires ----------

  const ouvrir = (cle: string, bouton: HTMLElement) => {
    const c = m.campagne;
    if (!c?.coffre || g.envoi) return; // la réponse attendue fermera le formulaire en cours
    oublierRefus();
    g.aConfirmer = null;
    if (g.form?.cle === cle) {
      g.form = null;
      rendre();
      return;
    }
    g.form = nouveauFormulaire(cle, cleDe(bouton), c.coffre, c.date_jeu);
    rendre();
    formOuvert()?.querySelector<HTMLElement>("[data-champ]")?.focus();
  };

  const fermer = () => {
    const retour = g.form?.retour;
    g.form = null;
    oublierRefus();
    rendre();
    if (retour) zone.querySelector<HTMLElement>(retour)?.focus();
  };

  /**
   * Une écriture : la campagne renvoyée est appliquée ; un refus s'affiche et la saisie reste.
   * `fermerApres` : envoi d'un formulaire, refermé en cas de succès. `focusApres` : où rendre le focus après un succès.
   */
  const envoyer = async (action: () => Promise<Campagne>, fermerApres: boolean, focusApres?: string) => {
    if (g.envoi) return;
    g.envoi = true;
    oublierRefus();
    ecrireAlerte("");
    const enregistrer = formOuvert()?.querySelector<HTMLButtonElement>("button[type=submit]");
    if (enregistrer) enregistrer.disabled = true;
    try {
      const c = await action();
      if (fini) return;
      g.envoi = false;
      g.aConfirmer = null;
      const retour = fermerApres ? g.form?.retour : focusApres;
      if (fermerApres) g.form = null;
      // La notification du magasin a souvent déjà rendu : un second rendu identique effacerait les effets.
      const n = rendus;
      m.appliquer(c);
      if (rendus === n) rendre();
      if (retour) zone.querySelector<HTMLElement>(retour)?.focus();
    } catch (e) {
      if (fini) return;
      g.envoi = false;
      refus = message(e);
      g.refus = fermerApres && g.form ? refus : null;
      rendre();
      // Le refus d'un formulaire garde le focus dedans : sur le champ nommé par le serveur, sinon sur « Enregistrer ».
      // Un champ qui avait déjà le focus (envoi par Entrée) le garde.
      const f = g.refus ? formOuvert() : null;
      const a = document.activeElement;
      if (f && (!f.contains(a) || (a instanceof HTMLElement && a.dataset.enregistrer !== undefined))) {
        (f.querySelector<HTMLElement>(`[data-champ="${champRefuse(g.refus!)}"]`) ?? f.querySelector<HTMLElement>("[data-enregistrer]"))?.focus();
      }
    }
  };

  /** Recopie un champ du formulaire dans la saisie gardée. */
  const lireChamp = (el: HTMLElement): boolean => {
    const k = el.dataset.champ;
    if (!k || !g.form || !el.closest("form.cof-form")) return false;
    g.form.v[k] = el instanceof HTMLInputElement && el.type === "checkbox" ? el.checked : (el as HTMLInputElement).value;
    return true;
  };

  // ---------- relevé ----------

  const copierReleve = async () => {
    const c = m.campagne;
    if (!c?.coffre) return;
    const t = releve(c.coffre, c.date_jeu);
    try {
      await navigator.clipboard.writeText(t);
      if (fini) return;
      copie.hidden = true;
      copie.replaceChildren();
      boutonReleve.textContent = "Copié";
      if (minuterie !== null) clearTimeout(minuterie);
      minuterie = setTimeout(() => {
        minuterie = null;
        if (!fini) boutonReleve.textContent = LIBELLE_RELEVE;
      }, 1500);
    } catch {
      if (fini) return;
      // Sans presse-papiers : le texte s'affiche, sélectionné, pour une copie à la main.
      copie.innerHTML = `<label>Copie impossible : sélectionne le relevé et copie-le à la main.
        <textarea readonly rows="7" data-releve-texte></textarea></label>`;
      copie.hidden = false;
      const zoneTexte = copie.querySelector<HTMLTextAreaElement>("textarea")!;
      zoneTexte.value = t;
      zoneTexte.focus();
      zoneTexte.select();
    }
  };

  // ---------- événements ----------

  const surClic = (e: MouseEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>("button");
    if (!b || !zone.contains(b)) return;
    if (b.type === "submit") return; // l'envoi passe par surSoumission
    report.apresClic();
    const d = b.dataset;
    const k = m.campagne?.coffre;
    if (d.releve !== undefined) return void copierReleve();
    if (d.annuler !== undefined) return fermer();
    if (d.reserve !== undefined) {
      const r = d.reserve as Reserve;
      if (r === choisie) return;
      choisie = r;
      g.form = null;
      g.aConfirmer = null;
      oublierRefus();
      return rendre();
    }
    if (d.geste !== undefined) return ouvrir(`geste:${d.geste}`, b);
    if (d.modifierTeinte !== undefined) return ouvrir(`teinte:${d.modifierTeinte}`, b);
    if (d.ajoutPaiement !== undefined) return ouvrir("paiement", b);
    if (d.repousser !== undefined) return ouvrir(`repousser:${d.repousser}`, b);
    if (d.ajoutLigne !== undefined) return ouvrir("ligne", b);
    if (d.modifTeintes !== undefined) {
      g.modifTeintes = !g.modifTeintes;
      if (!g.modifTeintes && g.form?.cle.startsWith("teinte:")) g.form = null;
      g.aConfirmer = null;
      return rendre();
    }
    if (d.clore !== undefined || d.supprimerLigne !== undefined) {
      const cle = d.clore !== undefined ? `clore:${d.clore}` : `ligne:${d.supprimerLigne}`;
      if (g.aConfirmer !== cle) {
        // Premier clic : le bouton demande confirmation.
        g.aConfirmer = cle;
        return rendre();
      }
      if (!k) return;
      if (d.clore !== undefined) {
        const p = k.paiements[d.clore];
        const id = d.clore;
        if (p) void envoyer(() => api.ecrirePaiement(id, { ...paiementComplet(p), clos: true }), false, "[data-ajout-paiement]");
      } else {
        const id = d.supprimerLigne!;
        void envoyer(() => api.supprimerLigne(id), false, "[data-ajout-ligne]");
      }
      return;
    }
    if (g.aConfirmer) {
      g.aConfirmer = null;
      rendre();
    }
  };

  const surSaisie = (e: Event) => {
    if (lireChamp(e.target as HTMLElement)) modifie = true;
  };

  const surChangement = (e: Event) => {
    const el = e.target as HTMLElement;
    const lid = el.dataset.activeLigne;
    if (lid !== undefined && el instanceof HTMLInputElement) {
      const l = m.campagne?.coffre?.lignes[lid];
      if (!l || g.envoi) return rendre();
      const active = el.checked;
      void envoyer(() => api.ecrireLigne(lid, { ...ligneComplete(l), active }), false);
      return;
    }
    if (!lireChamp(el)) return;
    // Le choix de la teinte change les champs (« Nouvelle teinte… » ajoute sa fiche) : le formulaire est refait.
    if (el.dataset.champ === "teinte") rendre();
  };

  const surSoumission = (e: Event) => {
    const form = (e.target as HTMLElement).closest("form.cof-form");
    if (!form || !zone.contains(form)) return;
    e.preventDefault();
    const c = m.campagne;
    if (g.envoi || !g.form || !c?.coffre) return;
    form.querySelectorAll<HTMLElement>("[data-champ]").forEach(lireChamp);
    const action = ecriture(g.form, c.coffre, choisie, api);
    if (action) void envoyer(action, true);
  };

  const surTouche = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || !g.form) return;
    const t = e.target as HTMLElement;
    if (!t.closest("form.cof-form")) return;
    e.preventDefault(); // l'orbite ne revient pas à l'accueil
    fermer();
  };

  const surSortie = (e: FocusEvent) => {
    modifie = false;
    report.sortie(e);
  };

  zone.addEventListener("click", surClic);
  zone.addEventListener("input", surSaisie);
  zone.addEventListener("change", surChangement);
  zone.addEventListener("submit", surSoumission);
  zone.addEventListener("keydown", surTouche);
  zone.addEventListener("focusout", surSortie);
  const fin = m.abonner(surMagasin);
  rendre();
  return () => {
    fini = true;
    arrets.forEach((f) => f());
    if (minuterie !== null) clearTimeout(minuterie);
    fin();
    zone.removeEventListener("click", surClic);
    zone.removeEventListener("input", surSaisie);
    zone.removeEventListener("change", surChangement);
    zone.removeEventListener("submit", surSoumission);
    zone.removeEventListener("keydown", surTouche);
    zone.removeEventListener("focusout", surSortie);
    zone.replaceChildren();
  };
}
