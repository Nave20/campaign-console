// Plan Décisions ouvert : saisie sur plusieurs lignes avec brouillon gardé, recherche, filtre par front, liste dépliable, modification et suppression.
// Les champs de saisie sont construits une seule fois : une mise à jour du serveur ne refait que la liste et les compteurs.
import { defautApi, ErreurServeur, type Api } from "../api";
import { dateLongue } from "../domaine/dates";
import { frontsTries } from "../domaine/fronts";
import { decisionsTriees } from "../domaine/reduits";
import type { Magasin } from "../magasin";
import { cleFocus, esc, rendreFocus } from "../outils";
import type { Campagne, Decision } from "../types";
import "./decisions.css";

/** Minuscules sans accents, pour la recherche. */
function normaliser(t: string): string {
  return t.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
}

/** Choix des fronts liés (saisie et modification) : résumé, filtre, une case par front « F12 · Titre ». */
function choixFronts(c: Campagne, coches: Set<string>): string {
  const tries = frontsTries(c);
  const codes = tries.filter(([id]) => coches.has(id)).map(([, f]) => f.code);
  const resume = codes.length ? `Fronts liés (${codes.length}) : ${codes.join(", ")}` : "Fronts liés";
  const lignes = tries.map(([id, f]) => `<label><input type="checkbox" value="${esc(id)}"${coches.has(id) ? " checked" : ""}><span class="code">${esc(f.code)}</span> · <span>${esc(f.titre)}</span></label>`).join("");
  return `<details class="fronts-lies"><summary>${esc(resume)}</summary>
    <input type="search" class="filtre-fronts" placeholder="Filtrer les fronts" aria-label="Filtrer les fronts" autocomplete="off">
    <div class="puces">${lignes}</div></details>`;
}

/** Applique le terme du filtre (lignes masquées, cases conservées) et met à jour le résumé. */
function majChoixFronts(d: HTMLElement) {
  const terme = normaliser(d.querySelector<HTMLInputElement>(".filtre-fronts")!.value.trim());
  const codes: string[] = [];
  d.querySelectorAll<HTMLLabelElement>(".puces label").forEach((l) => {
    l.hidden = !!terme && !normaliser(l.textContent ?? "").includes(terme);
    if (l.querySelector("input")!.checked) codes.push(l.querySelector(".code")!.textContent ?? "");
  });
  d.querySelector("summary")!.textContent = codes.length ? `Fronts liés (${codes.length}) : ${codes.join(", ")}` : "Fronts liés";
}

/** Clé du brouillon (ce qui est tapé et pas encore enregistré), gardé à la fermeture du plan et au redémarrage. */
export const CLE_BROUILLON = "campaign-console:brouillon-decisions";

interface Brouillon {
  nouvelle?: { titre: string; detail: string; fronts: string[]; ouvert: boolean };
  edition?: { id: string; date: string; titre: string; detail: string; fronts: string[] };
}

const texte = (v: unknown): v is string => typeof v === "string";
const listeTextes = (v: unknown): v is string[] => Array.isArray(v) && v.every(texte);

/** Lit le brouillon ; sans stockage, JSON invalide ou forme inattendue, la partie concernée est ignorée. */
function lireBrouillon(): Brouillon {
  try {
    const v = JSON.parse(localStorage.getItem(CLE_BROUILLON) ?? "{}");
    const r: Brouillon = {};
    if (!v || typeof v !== "object") return r;
    const n = v.nouvelle;
    if (n && texte(n.titre) && texte(n.detail) && listeTextes(n.fronts) && typeof n.ouvert === "boolean") r.nouvelle = { titre: n.titre, detail: n.detail, fronts: n.fronts, ouvert: n.ouvert };
    const e = v.edition;
    if (e && texte(e.id) && texte(e.date) && texte(e.titre) && texte(e.detail) && listeTextes(e.fronts)) r.edition = { id: e.id, date: e.date, titre: e.titre, detail: e.detail, fronts: e.fronts };
    return r;
  } catch {
    return {};
  }
}

/** Modifie une partie du brouillon (undefined l'efface). Sans stockage, rien ne se passe. */
function ecrireBrouillon<K extends keyof Brouillon>(cle: K, valeur: Brouillon[K] | undefined) {
  try {
    const b = lireBrouillon();
    if (valeur === undefined) delete b[cle];
    else b[cle] = valeur;
    localStorage.setItem(CLE_BROUILLON, JSON.stringify(b));
  } catch {
    // stockage indisponible : le plan marche comme avant, sans brouillon
  }
}

function message(e: unknown): string {
  return e instanceof ErreurServeur ? e.message : String(e);
}

export function ouvrirDecisions(zone: HTMLElement, m: Magasin, api: Api = defautApi): () => void {
  let ouverte: string | null = null;
  let aConfirmer: string | null = null;
  let editee: string | null = null;
  let clesFronts: string | null = null;
  let enCours = false;
  let vuVersion: number | null = null;
  let vuErreur: string | null = null;
  const brouillon = lireBrouillon();
  let frontsEnAttente: string[] | null = brouillon.nouvelle?.fronts ?? null;
  let editionEnAttente = brouillon.edition ?? null;

  zone.innerHTML = `<div class="decisions">
    <div class="saisie">
      <textarea id="saisie-decision" rows="2" maxlength="160" autocomplete="off" aria-label="Nouvelle décision du Conseil"></textarea>
      <button type="button" class="petit bouton-detail" aria-expanded="false">+ détail</button>
      <button type="button" class="bouton-enregistrer" data-enregistrer>Enregistrer la décision</button>
    </div>
    <textarea class="saisie-detail" rows="3" maxlength="3000" placeholder="Détail (facultatif)" aria-label="Détail de la décision" hidden></textarea>
    <div class="hote-fronts"></div>
    <div role="alert" class="erreur"></div>
    <div class="edition" hidden></div>
    <div class="outils">
      <input type="search" placeholder="Chercher une décision" aria-label="Chercher une décision">
      <select class="filtre-front" aria-label="Filtrer par front"><option value="">Tous les fronts</option></select>
      <span class="compteur mono doux"></span>
    </div>
    <div class="liste" role="list"></div>
  </div>`;

  const q = <T extends Element>(s: string) => zone.querySelector<T>(s)!;
  const saisie = q<HTMLTextAreaElement>("#saisie-decision");
  const detail = q<HTMLTextAreaElement>(".saisie-detail");
  const boutonDetail = q<HTMLButtonElement>(".bouton-detail");
  const hote = q<HTMLElement>(".hote-fronts");
  const cochees = (r: ParentNode) => [...r.querySelectorAll<HTMLInputElement>(".puces input:checked")];
  const alerte = q<HTMLElement>("[role=alert]");
  const edition = q<HTMLElement>(".edition");
  const recherche = q<HTMLInputElement>(".outils input[type=search]");
  const filtre = q<HTMLSelectElement>(".filtre-front");
  const compteur = q<HTMLElement>(".compteur");
  const liste = q<HTMLElement>(".liste");

  const code = (c: Campagne, id: string) => c.fronts[id]?.code || id;

  /** Choix des fronts et options du filtre : refaits seulement si la liste des fronts change, en gardant cases, terme du filtre et ouverture. */
  const majFronts = (c: Campagne) => {
    const tries = frontsTries(c);
    const cles = tries.map(([id, f]) => `${id}:${f.code}:${f.titre}`).join("|");
    if (cles === clesFronts) return;
    clesFronts = cles;
    const avant = hote.querySelector<HTMLDetailsElement>("details");
    const terme = avant?.querySelector<HTMLInputElement>(".filtre-fronts")!.value ?? "";
    const coches = new Set([...cochees(hote).map((i) => i.value), ...(frontsEnAttente ?? [])]);
    frontsEnAttente = null;
    hote.innerHTML = choixFronts(c, coches);
    const apres = hote.querySelector<HTMLDetailsElement>("details")!;
    apres.open = !!avant?.open;
    apres.querySelector<HTMLInputElement>(".filtre-fronts")!.value = terme;
    majChoixFronts(apres);
    const choix = filtre.value;
    filtre.innerHTML = `<option value="">Tous les fronts</option>` + tries.map(([id, f]) => `<option value="${esc(id)}">${esc(f.code)} · ${esc(f.titre)}</option>`).join("");
    filtre.value = c.fronts[choix] ? choix : "";
  };

  const rendreListe = () => {
    const c = m.campagne;
    vuVersion = c?.version ?? null;
    vuErreur = m.erreur;
    const focus = cleFocus(liste);
    if (!c) {
      liste.innerHTML = `<p class="doux">${esc(m.erreur ?? "En attente du serveur")}</p>`;
      return;
    }
    saisie.placeholder = `Le Conseil décide que… (au ${dateLongue(c.date_jeu)})`;
    majFronts(c);
    if (editionEnAttente) restaurerEdition(c);
    const toutes = decisionsTriees(c);
    const terme = normaliser(recherche.value.trim());
    const f = filtre.value;
    const items = toutes.filter(([, d]) => (!f || d.fronts.includes(f))
      && (!terme || normaliser(`${d.titre} ${d.detail} ${d.analyse}`).includes(terme)));
    compteur.textContent = items.length === toutes.length ? `${toutes.length} décision(s)` : `${items.length} sur ${toutes.length}`;
    let date = "";
    liste.innerHTML = items.map(([id, d]) => {
      const entete = d.date !== date ? `<div class="date-groupe">${esc(dateLongue(d.date))}</div>` : "";
      date = d.date;
      const ouvert = ouverte === id;
      const puces = d.fronts.map((x) => `<span class="puce" title="${esc(c.fronts[x]?.titre ?? "")}">${esc(code(c, x))}</span>`).join("") + (d.analyse ? `<span class="puce analyse">Analyse</span>` : "");
      return `${entete}<div class="ligne-dec" role="listitem">
        <button type="button" class="tete-dec" data-ouvrir="${esc(id)}" aria-expanded="${ouvert}"><span class="titre-dec">${esc(d.titre)}</span><span class="puces-dec">${puces}</span></button>
        ${ouvert ? corps(id, d) : ""}</div>`;
    }).join("") || `<p class="doux">${toutes.length ? "Aucune décision ne correspond." : "Aucune décision pour l'instant."}</p>`;
    rendreFocus(liste, focus);
  };

  /** Notification du magasin : la liste n'est refaite que si la campagne a changé. */
  const surMagasin = () => {
    if ((m.campagne?.version ?? null) !== vuVersion || m.erreur !== vuErreur) rendreListe();
  };

  const corps = (id: string, d: Decision) => `<div class="corps-dec">
    ${d.detail ? `<p>${esc(d.detail)}</p>` : `<p class="doux">Pas de détail.</p>`}
    ${d.analyse ? `<p class="analyse-dec"><b>Analyse :</b> ${esc(d.analyse)}</p>` : ""}
    ${d.modifie ? `<p class="doux">Modifiée le ${esc(new Date(d.modifie).toLocaleDateString("fr-FR"))}</p>` : ""}
    <div class="actions"><button type="button" class="petit" data-modifier="${esc(id)}">Modifier</button>
      <button type="button" class="petit" data-supprimer="${esc(id)}">Supprimer</button>
      ${aConfirmer === id ? `<button type="button" class="petit danger" data-confirmer="${esc(id)}">Confirmer la suppression</button>` : ""}</div></div>`;

  /** Rouvre le formulaire de modification du brouillon si la décision existe encore (sinon le brouillon est effacé). */
  const restaurerEdition = (c: Campagne) => {
    const b = editionEnAttente!;
    editionEnAttente = null;
    if (!c.decisions[b.id]) return ecrireBrouillon("edition", undefined);
    ouvrirEdition(b.id, false);
    const form = edition.querySelector("form")!;
    const champ = (n: string) => form.elements.namedItem(n) as HTMLInputElement;
    champ("date").value = b.date ?? "";
    champ("titre").value = b.titre ?? "";
    champ("detail").value = b.detail ?? "";
    const coches = new Set(b.fronts ?? []);
    form.querySelectorAll<HTMLInputElement>(".puces input").forEach((i) => (i.checked = coches.has(i.value)));
    majChoixFronts(form.querySelector<HTMLElement>(".fronts-lies")!);
  };

  /** Remet dans les champs de saisie le brouillon d'une nouvelle décision (les fronts le sont à la construction du choix). */
  const restaurerNouvelle = () => {
    const b = brouillon.nouvelle;
    if (!b) return;
    saisie.value = b.titre ?? "";
    detail.value = b.detail ?? "";
    detail.hidden = !b.ouvert;
    boutonDetail.setAttribute("aria-expanded", String(!!b.ouvert));
  };

  const noterNouvelle = () => ecrireBrouillon("nouvelle", { titre: saisie.value, detail: detail.value, fronts: cochees(hote).map((i) => i.value), ouvert: !detail.hidden });

  const noterEdition = () => {
    const form = edition.querySelector("form");
    if (!form || !editee) return;
    const val = (n: string) => (form.elements.namedItem(n) as HTMLInputElement).value;
    ecrireBrouillon("edition", { id: editee, date: val("date"), titre: val("titre"), detail: val("detail"), fronts: cochees(form).map((i) => i.value) });
  };

  const afficherErreur = (t: string) => (alerte.textContent = t);

  const noterDernier = async (c: Campagne, front: string, texte: string) => {
    m.appliquer(await api.ecrireEtat({ dernier: { front, texte, date: c.date_jeu } }));
  };

  const creer = async () => {
    if (enCours) return;
    const c = m.campagne;
    const titre = saisie.value.trim();
    if (!titre) {
      afficherErreur("Écris la décision avant d'enregistrer.");
      saisie.focus();
      return;
    }
    if (!c) {
      afficherErreur(m.erreur ?? "En attente du serveur");
      return;
    }
    const fronts = cochees(hote).map((i) => i.value);
    afficherErreur("");
    enCours = true;
    try {
      const r = await api.creerDecision({ date: c.date_jeu, titre, detail: detail.value.trim(), fronts });
      saisie.value = "";
      detail.value = "";
      cochees(hote).forEach((i) => (i.checked = false));
      const d = hote.querySelector<HTMLElement>("details");
      if (d) majChoixFronts(d);
      ecrireBrouillon("nouvelle", undefined);
      m.appliquer(r.campagne);
    } catch (e) {
      afficherErreur(`Décision non enregistrée : ${message(e)}`);
      return;
    } finally {
      enCours = false;
    }
    try {
      await noterDernier(c, fronts[0] ?? "", `Décision du Conseil : ${titre}`);
    } catch (e) {
      afficherErreur(`Décision enregistrée, mais le dernier événement n'a pas été mis à jour : ${message(e)}`);
    }
  };

  const ouvrirEdition = (id: string, focus = true) => {
    const c = m.campagne;
    const d = c?.decisions[id];
    if (!c || !d) return;
    editee = id;
    edition.hidden = false;
    edition.innerHTML = `<form class="panneau">
      <label>Date <input type="date" name="date" value="${esc(d.date)}" min="2019-04-01" max="2020-04-30" required></label>
      <label>Titre <textarea name="titre" rows="2" maxlength="160">${esc(d.titre)}</textarea></label>
      <label>Détail <textarea name="detail" rows="3" maxlength="3000">${esc(d.detail)}</textarea></label>
      ${choixFronts(c, new Set(d.fronts))}
      <div class="actions"><button type="submit">Enregistrer les modifications</button><button type="button" data-annuler>Annuler</button></div></form>`;
    if (focus) {
      edition.querySelector<HTMLTextAreaElement>("[name=titre]")!.focus();
      noterEdition();
    }
  };

  const fermerEdition = () => {
    editee = null;
    ecrireBrouillon("edition", undefined);
    edition.hidden = true;
    edition.replaceChildren();
  };

  const enregistrerEdition = async () => {
    const c = m.campagne;
    const id = editee;
    const d = id ? c?.decisions[id] : undefined;
    if (!c || !id || !d) return fermerEdition();
    const form = edition.querySelector("form")!;
    const val = (n: string) => (form.elements.namedItem(n) as HTMLInputElement).value.trim();
    const titre = val("titre");
    if (!titre) return afficherErreur("Écris la décision avant d'enregistrer.");
    const fronts = cochees(form).map((i) => i.value);
    afficherErreur("");
    try {
      m.appliquer(await api.ecrireDocument("decisions", id, { ...d, date: val("date"), titre, detail: val("detail"), fronts, modifie: new Date().toISOString() }));
      fermerEdition();
      ouverte = id;
      rendreListe();
    } catch (e) {
      afficherErreur(`Modification non enregistrée : ${message(e)}`);
      return;
    }
    try {
      await noterDernier(c, fronts[0] ?? "", `Décision modifiée : ${titre}`);
    } catch (e) {
      afficherErreur(`Modification enregistrée, mais le dernier événement n'a pas été mis à jour : ${message(e)}`);
    }
  };

  const supprimer = async (id: string) => {
    afficherErreur("");
    try {
      m.appliquer(await api.supprimerDocument("decisions", id));
      aConfirmer = null;
      ouverte = null;
      rendreListe();
    } catch (e) {
      afficherErreur(`Suppression impossible : ${message(e)}`);
    }
  };

  const surClic = (e: MouseEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!b || !zone.contains(b)) return;
    if (b === boutonDetail) {
      detail.hidden = !detail.hidden;
      boutonDetail.setAttribute("aria-expanded", String(!detail.hidden));
      if (!detail.hidden) detail.focus();
      return noterNouvelle();
    }
    if (b.hasAttribute("data-enregistrer")) return void creer();
    if (b.dataset.ouvrir) {
      ouverte = ouverte === b.dataset.ouvrir ? null : b.dataset.ouvrir;
      aConfirmer = null;
      return rendreListe();
    }
    if (b.dataset.modifier) return ouvrirEdition(b.dataset.modifier);
    if (b.dataset.supprimer) {
      aConfirmer = b.dataset.supprimer;
      return rendreListe();
    }
    if (b.dataset.confirmer) return void supprimer(b.dataset.confirmer);
    if (b.hasAttribute("data-annuler")) return fermerEdition();
  };

  /** Entrée ne doit rien enregistrer : ni dans le filtre des fronts, ni depuis un champ (date, case) du formulaire de modification. Les zones de texte gardent leurs retours à la ligne. */
  const surTouche = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (e.key === "Enter" && (t.classList.contains("filtre-fronts") || (t instanceof HTMLInputElement && edition.contains(t)))) e.preventDefault();
  };

  /** Filtre saisi ou case cochée : une seule écoute pour la saisie et le formulaire de modification. */
  const surChoixFronts = (e: Event) => {
    const t = e.target as HTMLElement;
    const d = t.closest<HTMLElement>(".fronts-lies");
    if (d && zone.contains(d) && (t.classList.contains("filtre-fronts") || t instanceof HTMLInputElement && t.type === "checkbox")) majChoixFronts(d);
  };

  /** Brouillon écrit à chaque frappe ou case cochée dans la saisie et le formulaire de modification (pas dans la recherche ni les filtres). */
  const surBrouillon = (e: Event) => {
    const t = e.target as HTMLElement;
    if (t.classList.contains("filtre-fronts")) return;
    if (edition.contains(t)) return noterEdition();
    if (t === saisie || t === detail || (hote.contains(t) && t instanceof HTMLInputElement && t.type === "checkbox")) noterNouvelle();
  };

  const surSoumission = (e: SubmitEvent) => {
    e.preventDefault();
    void enregistrerEdition();
  };

  saisie.addEventListener("input", () => afficherErreur(""));
  recherche.addEventListener("input", rendreListe);
  filtre.addEventListener("change", rendreListe);
  zone.addEventListener("click", surClic);
  zone.addEventListener("keydown", surTouche);
  zone.addEventListener("input", surChoixFronts);
  zone.addEventListener("change", surChoixFronts);
  zone.addEventListener("input", surBrouillon);
  zone.addEventListener("change", surBrouillon);
  edition.addEventListener("submit", surSoumission);
  const fin = m.abonner(surMagasin);
  restaurerNouvelle();
  rendreListe();
  return () => {
    fin();
    zone.removeEventListener("click", surClic);
    zone.removeEventListener("keydown", surTouche);
    zone.removeEventListener("input", surChoixFronts);
    zone.removeEventListener("change", surChoixFronts);
    zone.removeEventListener("input", surBrouillon);
    zone.removeEventListener("change", surBrouillon);
    zone.replaceChildren();
  };
}
