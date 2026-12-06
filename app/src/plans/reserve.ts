// Onglet Unités (id de plan « reserve ») : barre des compteurs, une ligne par unité sous son groupe, qui se déplie
// sur ses infos et ses commandes, et formulaire « + Unité ».
// Comportement repris de l'artefact « Rolling in the Deep » (renderReserve, openUnitForm, record).
// Le formulaire est construit une seule fois ; seuls les blocs de contenu sont refaits à chaque mise à jour.
import { defautApi, ErreurServeur, type Api } from "../api";
import { DATE_MAX, DATE_MIN, dateLongue, pluriel } from "../domaine/dates";
import { nouvelId } from "../domaine/ids";
import { enCours, objectifAtteint, total } from "../domaine/missions";
import {
  deployable, deplacer, groupeDe, groupes, patchStatut, SANS_GROUPE, statutEffectif, STATUTS_UNITE, unitesTriees,
} from "../domaine/reserve";
import type { Magasin } from "../magasin";
import { cleFocus, esc, rendreFocus, ronds } from "../outils";
import { creerReport } from "../outils/report";
import type { Carte, MissionSuivie, StatutUnite, Unite } from "../types";
import "./reserve.css";

const ZONES_RENDU = "#res-compteurs, #res-unites";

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

export function ouvrirReserve(
  zone: HTMLElement, m: Magasin, api: Api = defautApi,
  sous: (x: number, y: number) => Element | null = (x, y) => document.elementFromPoint(x, y),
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

  zone.innerHTML = `<div class="reserve">
    <div role="alert" class="erreur"></div>
    <p id="res-compteurs" class="compteurs"></p>
    <p class="doux visibilite">Les joueurs voient ces fiches dans Foundry, notes et mission comprises.</p>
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
    const avancement = s ? `<span class="avancement"> · ${total(s)}/${s.objectif}${objectifAtteint(s) ? " ✓" : ""}</span>` : "";
    const arete = u.arete ? texteArete(u.arete) : "";
    return `<button type="button" class="tete-ligne" data-deplier="${esc(id)}" aria-expanded="${ouvertes.has(id)}">
      <span class="poignee" aria-hidden="true">⠿</span>
      <span class="insigne">${esc(u.insigne ?? "")}</span>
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
      u.residence ? `<div class="info">Résidence : ${esc(nomLieu(u.residence))}</div>` : "",
      u.repere ? `<div class="info">Sur la carte : ${esc(nomLieu(u.repere))} <button type="button" class="petit" data-rappeler="${esc(id)}">Rappeler</button></div>` : "",
      u.notes ? `<div class="info notes">${esc(u.notes)}</div>` : "",
    ].join("");
    return lignes ? `<div class="infos-unite">${lignes}</div>` : "";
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

  const ligne = (id: string, u: Unite, rang: number, taille: number, groupe: string, tous: string[], d: string) => {
    const s = suiviDe(id);
    const eff = statutEffectif(u, d, s !== null);
    const classes = ["uligne", eff === "perdu" || eff === "vide" ? "perdue" : "", s && objectifAtteint(s) ? "objectif-atteint" : "", ouvertes.has(id) ? "ouverte" : ""];
    // Blocs de la ligne dépliée, dans cet ordre : infos, mission, membres, commandes, historique.
    const blocs = ouvertes.has(id) ? [infos(id, u, eff, s, d), commandes(id, u, rang, taille, groupe, tous)] : [];
    return `<article class="${classes.filter(Boolean).join(" ")}" data-uid="${esc(id)}">${tete(id, u, eff, s, d)}${blocs.length ? `<div class="detail-unite">${blocs.join("")}</div>` : ""}</article>`;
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

  const rendre = () => {
    const c = m.campagne;
    const unites = m.unites?.unites;
    vu = [c?.version ?? null, m.unites?.version ?? null, m.carte?.version ?? null, m.missions?.version ?? null, m.erreur];
    modifie = false;
    report.oublier();
    if (!c || !unites) {
      for (const id of ["res-compteurs", "res-unites"]) q("#" + id).innerHTML = "";
      q("#res-compteurs").innerHTML = `<span class="doux">${esc(m.erreur ?? "En attente du serveur")}</span>`;
      return;
    }
    if (aConfirmer && !unites[aConfirmer]) aConfirmer = null;
    for (const id of ouvertes) if (!unites[id]) ouvertes.delete(id);
    const defile = zone.scrollTop;
    const focus = cleFocus(zone);
    const us = unitesTriees(unites);
    rendreCompteurs(us, c.date_jeu);
    rendreUnites(unites, c.date_jeu);
    const presents = new Set([...zone.querySelectorAll<HTMLElement>("textarea[data-mission]")].map((t) => "mission:" + t.dataset.mission));
    for (const cle of [...saisies.keys()]) if (!presents.has(cle)) saisies.delete(cle);
    rendreFocus(zone, focus);
    zone.scrollTop = defile;
  };

  /** Un champ de texte rendu qu'on est en train de modifier : on attend sa sortie avant de refaire le plan. */
  const saisieEnCours = () => {
    const a = document.activeElement;
    return modifie && a instanceof HTMLElement && zone.contains(a) && !!a.closest(ZONES_RENDU)
      && (a instanceof HTMLTextAreaElement || (a instanceof HTMLInputElement && a.type === "text"));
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
    if (d.bouger && d.uid) return decaler(d.uid, Number(d.bouger));
    if (d.rappeler) {
      afficherErreur("");
      return void ecrire(d.rappeler, { repere: "", statut: "disponible" });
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
    } else if (el instanceof HTMLInputElement && el.dataset.retour) {
      afficherErreur("");
      return void ecrire(el.dataset.retour, { retour: el.value });
    }
  };

  const surSaisie = (e: Event) => {
    const el = e.target as HTMLElement;
    if (el === champ("nom")) afficherErreur("");
    if (el instanceof HTMLTextAreaElement && el.dataset.mission) saisies.set("mission:" + el.dataset.mission, el.value);
    if (el.closest(ZONES_RENDU) && (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type === "text"))) modifie = true;
  };

  const surTouche = (e: KeyboardEvent) => {
    if (e.key === "Enter" && e.target === champ("nom")) {
      e.preventDefault();
      void valider();
    }
  };

  /** Si le focus passe à un autre élément du plan (un bouton qu'on clique), on ne remplace pas le DOM entre
   *  mousedown et mouseup : le rendu reporté se fait après l'action (voir surClic). */
  const surSortie = (e: FocusEvent) => {
    modifie = false;
    const sorti = e.target;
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
