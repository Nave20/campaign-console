// Plan Forces ouvert : barres des forces d'un groupe à gauche, pyramide des places de la force choisie à droite.
// La faction (direction) d'une force s'affiche avec elle : case au-dessus de la pyramide, texte sous les barres ;
// une faction sans force a sa ligne « à créer » et une pyramide à créer.
// Le plan est refait à chaque nouvelle version ; un rendu est reporté pendant la frappe dans le formulaire.
// Tout texte venu du serveur ou de la vault est échappé.
import { convertFileSrc } from "@tauri-apps/api/core";
import { defautApi, ErreurServeur, type Api } from "../api";
import {
  barres, candidats, casesDe, compteurs, compteursDe, demandeFiche, ecarts, etatPion, mots, nomRang, normaliser, placesDe, type Case, type Fiches,
} from "../domaine/forces";
import { directionDeForce, directionDeMaison, factionsSansForce, groupesForces, maisonDeDirection } from "../domaine/factions";
import { enCours } from "../domaine/missions";
import { STATUTS_UNITE, statutEffectif } from "../domaine/reserve";
import type { CibleForces } from "../domaine/membres";
import { cabales, pourOnglet, resumeForces, type Cabale } from "../domaine/cabales";
import type { Magasin } from "../magasin";
import { niveau } from "../mouvement";
import { cleFocus, esc, estChamp, rendreFocus } from "../outils";
import { creerReport } from "../outils/report";
import type { Campagne, NatureOccupant, NoteComplete, Occupant, Personnage } from "../types";
import { creerEditeurFaction, equilibreHtml } from "./faction-blocs";
import { htmlNote } from "./note-vault";
import { appelTauri, type Appel } from "./vault";
import "./vault.css";
import "./forces.css";

/** Formulaire en cours : modifier un occupant, ajouter un nom sur une place libre, placer une fiche de la vault. */
interface Brouillon {
  mode: "modifier" | "ajouter" | "placer";
  /** "o:<id>", "a:<rang>" ou "p:<chemin>" : où le formulaire s'affiche. */
  cle: string;
  id: string;
  /** La force de l'occupant modifié, ou celle choisie à l'ajout. */
  force: string;
  nom: string;
  role: string;
  nature: NatureOccupant;
  cabale: string;
  note: string;
  rang: string;
  sous_groupe: string;
  en_plus: boolean;
  recherche: string;
}

const NATURES: [NatureOccupant, string][] = [["pnj", "PNJ"], ["pj", "PJ"], ["redempteur", "Rédempteur"]];
const LEGENDE: [string, string][] = [
  ["fiche", "fiche"], ["afaire", "fiche à créer"], ["redemp", "Rédempteur"], ["introuvable", "fiche introuvable"], ["libre", "libre"],
];

/** Message d'une erreur : celui du serveur tel quel ; Tauri rejette avec une simple chaîne. */
function message(e: unknown): string {
  if (e instanceof ErreurServeur || e instanceof Error) return e.message;
  return String(e);
}

const nomDe = (o: Occupant) => o.nom.trim() || "Sans nom";

export function ouvrirForces(
  zone: HTMLElement, m: Magasin, api: Api = defautApi, appel: Appel = appelTauri,
  presse: (t: string) => Promise<void> = (t) => navigator.clipboard.writeText(t),
  cible?: CibleForces,
): () => void {
  let groupe: string | null = null;
  let forceId: string | null = null;
  let factionId: string | null = null; // faction sans force choisie ; exclusif avec forceId
  let selPrec: string | null | undefined; // sélection du rendu précédent (undefined avant le premier) : anime son changement
  let vue: "cabales" | "redempteurs" | null = null; // null = un groupe de forces
  let cabaleCle: string | null = null;
  let sg: string | null = null; // maison choisie ; null = toute la force
  let rangOuvert: number | null = null;
  let brouillon: Brouillon | null = null;
  let retrait: string | null = null;
  let modifPlaces = false;
  let nonPlaces = false;
  let personnages: Personnage[] | null = null;
  let vault: "attente" | "ok" | "echec" = "attente";
  let retourFocus: string | null = null; // occupant dont le lien a ouvert la surcouche
  let modifie = false;
  let fini = false;
  let vu: (number | string | null)[] = [];
  let cibleEnAttente: CibleForces | undefined = cible; // appliquée dès que la campagne est là ; introuvable, elle est abandonnée

  /** Place la sélection sur la cible demandée par un autre plan. */
  const viser = (c: Campagne, cb: CibleForces) => {
    if ("cabale" in cb) {
      const cle = normaliser(cb.cabale);
      const k = cabales(c, m.unites?.unites ?? null).find((x) => x.cle === cle);
      if (!k) return;
      vue = k.redempteurs ? "redempteurs" : "cabales";
      cabaleCle = k.cle;
      factionId = null;
    } else if (c.forces[cb.force]) {
      vue = null;
      groupe = c.forces[cb.force].groupe;
      forceId = cb.force;
      factionId = null;
      sg = cb.sousGroupe;
    }
  };

  zone.innerHTML = `<div class="frc">
    <div class="frc-tete"><div class="frc-onglets" role="tablist" aria-label="Groupes de forces"></div>
      <button type="button" class="petit" data-relire>Relire la vault</button></div>
    <div role="status" aria-live="polite" class="frc-message"></div>
    <div class="frc-corps"><div class="frc-gauche"><section class="frc-ensemble" aria-label="Forces du groupe"></section><section class="frc-faction" aria-label="Faction" hidden></section></div><section class="frc-detail"></section></div>
    <div class="frc-surcouche" tabindex="-1" role="dialog" aria-modal="true" aria-label="Fiche de la vault" hidden></div>
  </div>`;

  const q = <T extends Element>(s: string) => zone.querySelector<T>(s)!;
  const onglets = q<HTMLElement>(".frc-onglets");
  const ensemble = q<HTMLElement>(".frc-ensemble");
  const detail = q<HTMLElement>(".frc-detail");
  const faction = q<HTMLElement>(".frc-faction");
  const statut = q<HTMLElement>("[role=status]");
  const surcouche = q<HTMLElement>(".frc-surcouche");
  const relire = q<HTMLButtonElement>("[data-relire]");
  const dire = (t: string) => { if (!fini) statut.textContent = t; };
  const editeur = creerEditeurFaction(m, api, dire, () => { if (!fini) rendre(); });

  const fiches = (): Fiches => (vault === "ok" && personnages ? new Map(personnages.map((p) => [p.chemin, p])) : null);
  const vaultAbsente = () => `<span class="doux frc-vault">${vault === "attente" ? "lecture de la vault…" : "vault indisponible"}</span>`;

  // ---------- rendu ----------

  const rendreOnglets = (groupes: string[]) => {
    onglets.innerHTML = groupes.map((g) =>
      `<button type="button" role="tab" data-groupe="${esc(g)}" aria-selected="${vue === null && g === groupe}">${esc(g)}</button>`).join("")
      + (["cabales", "redempteurs"] as const).map((v) =>
        `<button type="button" role="tab" data-onglet="${v}" aria-selected="${vue === v}">${v === "cabales" ? "Cabales" : "Rédempteurs"}</button>`).join("");
  };

  const lesCabales = (): Cabale[] => (vue && m.campagne ? cabales(m.campagne, m.unites?.unites ?? null) : []);
  const uniteDe = (k: Cabale) => (k.uniteId ? m.unites?.unites[k.uniteId] : undefined);
  const statutUnite = (k: Cabale) => {
    const u = uniteDe(k);
    return u ? STATUTS_UNITE[statutEffectif(u, m.campagne!.date_jeu, enCours(m.missions ?? null, k.uniteId!) !== null)] : "";
  };
  const blocMission = (k: Cabale) => {
    const u = uniteDe(k);
    if (!u) return "";
    const ligne = (libelle: string, v: string | number | undefined) =>
      v === undefined || v === "" ? "" : `<li><span class="doux">${libelle}</span> ${esc(String(v))}</li>`;
    return `<div class="frc-mission"><ul>
      ${ligne("Statut", statutUnite(k))}
      ${ligne("Mission", u.mission)}
      ${ligne("Retour", u.retour)}
      ${ligne("Lieu", u.lieu)}
      ${ligne("Membres", u.membres)}
      ${ligne("Arété", u.arete)}
    </ul></div>`;
  };
  const nMembres = (n: number) => `${n} ${n > 1 ? "membres" : "membre"}`;

  const rendreEnsembleCabales = () => {
    const c = m.campagne!;
    const { redempteurs, autres } = pourOnglet(lesCabales(), vue!);
    const ligne = (k: Cabale) => {
      const fichesN = k.membres.filter(([, o]) => o.note).length;
      const sansNom = k.membres.filter(([, o]) => !o.nom.trim()).length;
      return `<button type="button" class="frc-barre frc-cabale" data-cabale-choix="${esc(k.cle)}" aria-pressed="${k.cle === cabaleCle}">
        <span class="frc-nom">${esc(k.nom)}</span>
        ${vue === "redempteurs" && statutUnite(k) ? `<span class="frc-statut-unite">${esc(statutUnite(k))}</span>` : ""}
        <span class="frc-segments doux">${esc(resumeForces(k.membres, c.forces))}</span>
        <span class="frc-chiffres">${nMembres(k.membres.length)}<br><small>${fichesN} ${fichesN > 1 ? "fiches" : "fiche"} · ${sansNom} sans nom</small></span>
      </button>`;
    };
    const titre = vue === "cabales" ? "Cabales" : "Rédempteurs";
    const section = (intertitre: string, l: Cabale[]) => (l.length ? `<h3>${intertitre}</h3>${l.map(ligne).join("")}` : "");
    ensemble.innerHTML = `<h2>${titre}</h2>` + (redempteurs.length + autres.length
      ? (vue === "cabales" ? section("Rédempteurs", redempteurs) + section("Autres cabales et bandes", autres) : redempteurs.map(ligne).join(""))
      : `<p class="doux">Aucune cabale pour l'instant. Renseigne le champ Cabale d'un occupant.</p>`);
  };

  const rendreEnsemble = () => {
    const c = m.campagne!;
    const bs = barres(c, groupe!, fiches());
    const max = Math.max(1, ...bs.map((b) => b.total));
    const legende = (bs[0]?.segments ?? []).map((s, i) =>
      `<span><i class="frc-seg" data-i="${i % 3}"></i>${esc(s.libelle)}</span>`).join("");
    const aCreer = factionsSansForce(c, groupe!).map(([id, d]) =>
      `<button type="button" class="frc-barre frc-a-creer" data-faction="${esc(id)}" aria-pressed="${id === factionId}">
        <span class="frc-nom">${esc(d.nom)}</span><span class="frc-segments" aria-hidden="true"></span><span class="frc-chiffres">à créer</span>
      </button>`).join("");
    ensemble.innerHTML = `<h2>${esc(groupe)}</h2>
      ${groupe === "Traditions" ? `<div class="fac-equilibre">${equilibreHtml(Object.values(c.directions))}</div>` : ""}
      ${bs.length && c.forces[bs[0].forceId].rang_base === 3 ? `<div class="frc-legende">${legende}</div>` : ""}
      ${(bs.map((b) => `<button type="button" class="frc-barre" data-force="${esc(b.forceId)}" aria-pressed="${b.forceId === forceId}">
        <span class="frc-nom">${esc(b.nom)}</span>
        <span class="frc-segments" aria-hidden="true">${b.segments.map((s, i) => s.n
          ? `<span class="frc-seg" data-i="${i % 3}" style="width:${(s.n / max) * 100}%" title="${esc(s.libelle)}">${s.n}</span>` : "").join("")}</span>
        <span class="frc-chiffres">${b.total} ${mots(c.forces[b.forceId]).membres}<br><small>${b.fiches} fiches · ${b.libres} libres</small></span>
      </button>`).join("") + aCreer) || `<p class="doux">Aucune force dans ce groupe.</p>`}`;
  };

  const optionsFiches = (b: Brouillon) => {
    const filtre = normaliser(b.recherche);
    // une fiche liée à un autre occupant n'est pas proposée (le serveur la refuserait)
    const prises = new Set(Object.entries(m.campagne?.occupants ?? {})
      .filter(([id, o]) => o.note && !(b.mode === "modifier" && id === b.id)).map(([, o]) => o.note));
    const ps = (personnages ?? []).filter((p) => p.chemin === b.note
      || (!prises.has(p.chemin) && (!filtre || normaliser(p.titre).includes(filtre))));
    return `<option value="">Aucune fiche</option>` + ps.map((p) =>
      `<option value="${esc(p.chemin)}"${p.chemin === b.note ? " selected" : ""}>${esc(p.titre)}</option>`).join("");
  };

  const formulaire = (b: Brouillon) => {
    const f = m.campagne?.forces[b.force];
    const ajoutMembre = b.cle.startsWith("m:"); // ajout depuis une cabale : la force reste à choisir
    if (!f && !ajoutMembre) return "";
    const texte = (k: "nom" | "role" | "cabale", l: string) =>
      `<label>${l} <input type="text" data-champ="${k}" value="${esc(b[k])}" maxlength="120"></label>`;
    const enPlus = ajoutMembre || (f ? Number(b.rang) > f.rang_base : false);
    // une force qui nomme ses rangs les propose par leur nom, du plus puissant au moins puissant
    const nommes = Object.keys(f?.noms_rangs ?? {}).map(Number).sort((x, y) => y - x);
    const choixForce = () => {
      const groupes = new Map<string, [string, string][]>();
      for (const [id, x] of Object.entries(m.campagne?.forces ?? {}).sort((p, q) => p[1].ordre - q[1].ordre)) {
        groupes.set(x.groupe, [...(groupes.get(x.groupe) ?? []), [id, x.nom]]);
      }
      return `<label>Force <select data-champ="force"><option value="">— choisir —</option>${[...groupes].map(([g, l]) =>
        `<optgroup label="${esc(g)}">${l.map(([id, nom]) => `<option value="${esc(id)}"${id === b.force ? " selected" : ""}>${esc(nom)}</option>`).join("")}</optgroup>`).join("")}</select></label>`;
    };
    const rangEtMaison = !f ? "" : `${f.sous_groupes.length ? `<label>${mots(f).sousGroupe === "maison" ? "Maison" : "Groupe"} <select data-champ="sous_groupe"><option value="">— choisir —</option>${f.sous_groupes.map((s) =>
        `<option value="${esc(s)}"${s === b.sous_groupe ? " selected" : ""}>${esc(s)}</option>`).join("")}</select></label>` : ""}
      <label>Rang ${nommes.length
        ? `<select data-champ="rang">${nommes.map((r) => `<option value="${r}"${String(r) === b.rang ? " selected" : ""}>${esc(nomRang(f, r))}</option>`).join("")}</select>`
        : `<input type="number" data-champ="rang" value="${esc(b.rang)}" min="${f.rang_base}" max="13" step="1">`}</label>
      ${b.mode !== "modifier" ? `<label class="frc-large" data-en-plus${enPlus ? "" : " hidden"}><input type="checkbox" data-champ="en_plus"${b.en_plus ? " checked" : ""}> place en plus (nouvel arrivant)</label>` : ""}`;
    return `<form class="frc-form" data-form="${esc(b.cle)}">
      ${ajoutMembre ? choixForce() : ""}
      ${texte("nom", "Nom")}${texte("role", "Rôle")}
      <label>Nature <select data-champ="nature">${NATURES.map(([v, l]) => `<option value="${v}"${v === b.nature ? " selected" : ""}>${l}</option>`).join("")}</select></label>
      ${texte("cabale", "Cabale")}
      <label class="frc-large">Fiche liée ${vault === "ok"
        ? `<input type="search" data-champ="recherche" value="${esc(b.recherche)}" placeholder="Filtrer les fiches" aria-label="Filtrer les fiches">
           <select data-champ="note" aria-label="Fiche liée">${optionsFiches(b)}</select>`
        : vaultAbsente()}</label>
      ${rangEtMaison}
      <div class="frc-actions"><button type="submit">Enregistrer</button><button type="button" data-annuler>Annuler</button></div>
    </form>`;
  };

  const ligneOccupant = (id: string, o: Occupant, tout: boolean, fs: Fiches, origine = "") => {
    const e = etatPion(o, fs);
    const nom = esc(nomDe(o));
    const marque = o.nature === "pj" ? "PJ" : o.nature === "redempteur" ? "Rédempteur"
      : e === "afaire" ? "fiche à créer" : e === "introuvable" ? "fiche introuvable" : "";
    const etiquetteCabale = o.cabale
      ? `<button type="button" class="frc-cabale" data-cabale="${esc(normaliser(o.cabale))}" aria-label="Voir la cabale ${esc(o.cabale)}">${esc(o.cabale)}</button>`
      : "";
    const tags = [origine, tout ? o.sous_groupe : "", o.role].filter(Boolean).map(esc)
      .concat(etiquetteCabale || [], marque ? esc(marque) : []).join(" · ");
    return `<li class="frc-perso">
      <div class="frc-perso-tete">${o.note && e === "fiche"
        ? `<a href="#" class="frc-lien" data-fiche="${esc(o.note)}" data-oid="${esc(id)}">${nom} ↗</a>`
        : `<span class="frc-sans">${nom}</span>`}
        <span class="frc-tag">${tags}</span>
        <span class="frc-boutons"><button type="button" class="petit" data-modifier="${esc(id)}" aria-label="Modifier ${nom}">✎</button><button type="button" class="petit" data-retirer="${esc(id)}" aria-label="Retirer ${nom}">Retirer</button></span></div>
      ${retrait === id ? `<div class="frc-retrait"><button type="button" class="petit" data-liberer="${esc(id)}">La place redevient libre</button><button type="button" class="petit" data-supprimer="${esc(id)}">Une place en moins</button><button type="button" class="petit" data-annuler-retrait>Annuler</button></div>` : ""}
      ${brouillon?.cle === `o:${id}` ? formulaire(brouillon) : ""}
    </li>`;
  };

  const rendreDetailCabale = () => {
    const c = m.campagne!;
    const k = lesCabales().find((x) => x.cle === cabaleCle);
    if (!k) {
      detail.innerHTML = `<p class="doux frc-vide">Choisis une cabale à gauche.</p>`;
      return;
    }
    const fs = fiches();
    const origine = (o: Occupant) => {
      const f = c.forces[o.force];
      return [f.nom, o.sous_groupe, nomRang(f, o.rang)].filter(Boolean).join(" · ");
    };
    detail.innerHTML = `<div class="frc-detail-tete"><h2>${esc(k.nom)} · ${nMembres(k.membres.length)}</h2></div>
      ${blocMission(k)}
      <ul class="frc-personnes">${k.membres.map(([id, o]) => ligneOccupant(id, o, false, fs, origine(o))).join("")}</ul>
      <p><button type="button" class="petit" data-ajouter-membre>Ajouter un membre</button></p>
      ${brouillon?.cle === `m:${k.cle}` ? formulaire(brouillon) : ""}`;
  };

  const rendreDetail = () => {
    const c = m.campagne!;
    const f = forceId ? c.forces[forceId] : undefined;
    const dFaction = factionId ? c.directions[factionId] : undefined;
    if ((!f || !forceId) && factionId && dFaction) {
      detail.innerHTML = `<div class="frc-detail-tete"><h2>${esc(dFaction.nom)}</h2></div>
        ${editeur.caseHtml(factionId, dFaction)}
        <div class="frc-pyramide frc-a-creer-pyr" role="img" aria-label="Pyramide à créer">
          <div class="frc-a-creer-marches" aria-hidden="true"><span></span><span></span><span></span></div>
          <span class="frc-a-creer-mot">À créer</span></div>
        <p class="doux">Demande à Claude de créer cette force.</p>`;
      faction.innerHTML = editeur.texteHtml(factionId, dFaction);
      return;
    }
    if (!f || !forceId) {
      detail.innerHTML = `<p class="doux frc-vide">Choisis une force à gauche.</p>`;
      return;
    }
    const fid = forceId;
    const aMaisons = f.sous_groupes.length > 0;
    const mot = mots(f);
    if (!aMaisons || (sg !== null && !f.sous_groupes.includes(sg))) sg = null;
    // une maison qui a sa propre faction (Tremere, Nosferatu) l'affiche ; sinon, la faction de la force
    const dir = (sg !== null ? directionDeMaison(c, fid, sg) : undefined) ?? directionDeForce(c, fid);
    const tout = aMaisons && sg === null;
    const fs = fiches();
    const cases = casesDe(c, fid, sg);
    if (rangOuvert !== null && !cases.some((k) => k.rang === rangOuvert)) rangOuvert = null;
    const rangDe = (r: number) => esc(nomRang(f, r));
    const ordreSg = (o: Occupant) => f.sous_groupes.indexOf(o.sous_groupe);
    const tries = (k: Case) => (tout ? [...k.occupants].sort((a, b) => ordreSg(a[1]) - ordreSg(b[1])) : k.occupants);
    const k4 = compteursDe(c, fid, sg, fs);
    const lesEcarts = ecarts(c, fid, fs).filter((e) => sg === null || e.sous_groupe === sg);
    const placesBloquees = modifPlaces && tout;

    const maisons = aMaisons ? `<div class="frc-maisons">
        <button type="button" class="frc-maison" data-tout aria-pressed="${sg === null}"><b>Tout : ${esc(f.nom)}</b><span>${placesDe(casesDe(c, fid, null))} ${mot.membres}</span></button>
        ${f.sous_groupes.map((s) => {
          const k = casesDe(c, fid, s);
          const n = compteurs(k, fs);
          return `<button type="button" class="frc-maison" data-sg="${esc(s)}" aria-pressed="${s === sg}"><b>${esc(s)}</b><span>${placesDe(k)} · ${n.fiches} fiches · ${n.libres} libres</span></button>`;
        }).join("")}</div>` : "";

    const pion = (o: Occupant) =>
      `<span class="frc-pion" data-etat="${etatPion(o, fs)}" title="${esc(nomDe(o))}${tout ? ` · ${esc(o.sous_groupe)}` : ""}"></span>`;
    const pionsLibres = (n: number, maison: string) =>
      `<span class="frc-pion" data-etat="libre" title="Place libre${maison ? ` · ${esc(maison)}` : ""}"></span>`.repeat(n);
    const parMaison = tout ? f.sous_groupes.map((s) => [s, casesDe(c, fid, s)] as const) : [];
    /** Pions d'un rang et places libres visibles ; sur « Tout : … », maison par maison (occupants puis places libres). */
    const pionsDe = (k: Case): { html: string; libres: number } => {
      if (!tout) return { html: k.occupants.map(([, o]) => pion(o)).join("") + pionsLibres(Math.max(0, k.libres), ""), libres: Math.max(0, k.libres) };
      let html = "";
      let libres = 0;
      for (const [s, ks] of parMaison) {
        const km = ks.find((x) => x.rang === k.rang);
        if (!km) continue;
        const n = Math.max(0, km.libres);
        html += km.occupants.map(([, o]) => pion(o)).join("") + pionsLibres(n, s);
        libres += n;
      }
      html += k.occupants.filter(([, o]) => !f.sous_groupes.includes(o.sous_groupe)).map(([, o]) => pion(o)).join("");
      return { html, libres };
    };

    const auRang = (r: number) => (f.noms_rangs?.[String(r)] ? ` : ${rangDe(r)}` : ` au rang ${r}`);
    const pyramide = cases.map((k) => {
      const occ = k.occupants;
      const { html: pions, libres } = pionsDe(k);
      const places = modifPlaces && !placesBloquees
        ? `<span class="frc-places"><button type="button" class="petit" data-places="-1" data-prang="${k.rang}" aria-label="Une place de moins${auRang(k.rang)}">−</button><button type="button" class="petit" data-places="1" data-prang="${k.rang}" aria-label="Une place de plus${auRang(k.rang)}">+</button></span>` : "";
      const alertes = lesEcarts.filter((e) => e.rang === k.rang)
        .map((e) => `<span>${tout && e.sous_groupe ? `${esc(e.sous_groupe)} : ` : ""}${esc(e.texte)}</span>`).join("");
      return `<div class="frc-marche${rangOuvert === k.rang ? " sel" : ""}" data-ligne="${k.rang}">
        <button type="button" class="frc-rang" data-rang="${k.rang}" aria-expanded="${rangOuvert === k.rang}">${rangDe(k.rang)}</button>
        <div class="frc-pions">${pions}</div>
        <span class="frc-compte">${occ.length + libres}${libres ? ` · ${libres} libres` : ""}</span>${places}
        ${alertes ? `<div class="frc-ecart">${alertes}</div>` : ""}</div>`;
    }).join("");

    let liste = `<p class="doux">Clique sur un rang pour voir qui s'y trouve.</p>`;
    const kOuvert = cases.find((k) => k.rang === rangOuvert);
    if (kOuvert) {
      const libres = pionsDe(kOuvert).libres;
      liste = `<h3>${rangDe(kOuvert.rang)}</h3>
        <ul class="frc-personnes">${tries(kOuvert).map(([id, o]) => ligneOccupant(id, o, tout, fs)).join("")}</ul>
        ${libres ? `<div class="frc-libres"><span>${libres} ${libres > 1 ? "places libres" : "place libre"}${sg ? ` chez ${esc(sg)}` : ""}</span>
          ${tout ? `<span class="frc-avis">Choisis ${mot.unSousGroupe} pour demander une fiche ou ajouter un nom</span>`
            : `<button type="button" class="petit" data-demande>Demander une fiche à Claude</button>
          <button type="button" class="petit" data-ajouter="${kOuvert.rang}">Ajouter un nom</button>`}</div>` : ""}
        ${brouillon?.cle === `a:${kOuvert.rang}` ? formulaire(brouillon) : ""}`;
    }

    const cands = personnages && vault === "ok" ? candidats(personnages, c, fid) : [];
    const np = `<div class="frc-np"><button type="button" class="petit" data-np aria-expanded="${nonPlaces}">Fiches non placées${vault === "ok" ? ` (${cands.length})` : ""}</button>
      ${vault !== "ok" ? vaultAbsente() : ""}
      ${nonPlaces && vault === "ok" ? (cands.length ? `<ul>${cands.map(({ personnage: p, rapprochement: r }) => `<li class="frc-candidat">
          <span>${esc(p.titre)}</span><span class="doux">${rangDe(r.rang)}${r.sous_groupe ? ` · ${esc(r.sous_groupe)}` : aMaisons ? ` · ${mot.sousGroupe} à choisir` : ""}</span>
          <button type="button" class="petit" data-placer="${esc(p.chemin)}" aria-label="Placer ${esc(p.titre)}">Placer</button>
          ${brouillon?.cle === `p:${p.chemin}` ? formulaire(brouillon) : ""}</li>`).join("")}</ul>`
        : `<p class="doux">Aucune fiche à placer.</p>`) : ""}</div>`;

    detail.innerHTML = `<div class="frc-detail-tete"><h2>${esc(f.nom)}${sg ? ` · ${esc(sg)}` : ""}</h2>
        <span class="doux">${placesDe(cases)} ${mot.membres}</span>
        <button type="button" class="petit" data-modif aria-pressed="${modifPlaces}">Modifier les places</button></div>
      ${dir ? editeur.caseHtml(dir[0], dir[1]) : ""}
      ${maisons}
      <div class="frc-bilan">
        <div><b>${k4.fiches}</b>avec fiche</div><div><b>${k4.aCreer}</b>fiche à créer</div>
        <div><b>${k4.redempteurs}</b>Rédempteurs sans nom</div><div><b>${k4.libres}</b>places libres</div></div>
      <div class="frc-legende">${LEGENDE.map(([e, l]) => `<span><span class="frc-pion" data-etat="${e}"></span>${l}</span>`).join("")}</div>
      ${placesBloquees ? `<p class="frc-avis">Choisis ${mot.unSousGroupe} pour modifier ses places</p>` : ""}
      <div class="frc-pyramide">${pyramide}</div>
      <div class="frc-liste">${liste}</div>
      ${np}
      ${f.a_part.length ? `<div class="frc-apart"><h3>À part</h3><ul>${f.a_part.map((x) => `<li>${esc(x.nom)}</li>`).join("")}</ul></div>` : ""}`;
    if (dir) faction.innerHTML = editeur.texteHtml(dir[0], dir[1]);
  };

  /** Quand la force ou la faction choisie change : la case et le texte de la faction apparaissent en fondu. */
  const animerSelection = () => {
    const sel = vue === null ? (forceId ? `f:${forceId}` : factionId ? `a:${factionId}` : null) : null;
    faction.classList.remove("frc-apparait");
    if (selPrec !== undefined && sel !== null && sel !== selPrec && niveau() !== "aucune") {
      void faction.offsetWidth; // relance l'animation si la classe vient d'être retirée
      faction.classList.add("frc-apparait");
      detail.querySelector(".fac-case")?.classList.add("frc-apparait");
    }
    selPrec = sel;
  };

  const rendre = () => {
    const c = m.campagne;
    vu = [c?.version ?? null, m.unites?.version ?? null, m.missions?.version ?? null, m.erreur];
    modifie = false;
    report.oublier();
    if (!c) {
      faction.innerHTML = "";
      faction.hidden = true;
      onglets.innerHTML = "";
      ensemble.innerHTML = `<p class="doux">${esc(m.erreur ?? "En attente du serveur")}</p>`;
      detail.innerHTML = "";
      return;
    }
    if (cibleEnAttente) { viser(c, cibleEnAttente); cibleEnAttente = undefined; }
    const focus = cleFocus(zone);
    const defile = zone.scrollTop;
    faction.innerHTML = ""; // vidé après la lecture du focus et du défilement ; rempli par rendreDetail
    const groupes = groupesForces(c);
    if (factionId) {
      // La faction choisie a maintenant sa force (ou sa maison) : la sélection y passe. Disparue : plus de sélection.
      const fid = Object.keys(c.forces).find((id) => directionDeForce(c, id)?.[0] === factionId);
      const maison = maisonDeDirection(c, factionId);
      if (fid) { forceId = fid; groupe = c.forces[fid].groupe; factionId = null; sg = null; }
      else if (maison) { forceId = maison.force; groupe = c.forces[maison.force].groupe; factionId = null; sg = maison.maison; }
      else if (!c.directions[factionId]) factionId = null;
    }
    if (groupe === null || !groupes.includes(groupe)) groupe = groupes.includes("Traditions") ? "Traditions" : groupes[0] ?? null;
    if (forceId && c.forces[forceId]?.groupe !== groupe) forceId = null;
    if (factionId && c.directions[factionId]?.groupe !== groupe) factionId = null;
    if (brouillon?.mode === "modifier" && !c.occupants[brouillon.id]) brouillon = null;
    if (retrait && !c.occupants[retrait]) retrait = null;
    rendreOnglets(groupes);
    if (vue !== null) {
      if (cabaleCle && !lesCabales().some((k) => k.cle === cabaleCle)) cabaleCle = null;
      rendreEnsembleCabales();
      rendreDetailCabale();
    } else if (groupe === null) {
      ensemble.innerHTML = `<p class="doux">Aucune force pour l'instant.</p>`;
      detail.innerHTML = "";
    } else {
      rendreEnsemble();
      rendreDetail();
    }
    faction.hidden = !faction.innerHTML;
    animerSelection();
    rendreFocus(zone, focus);
    zone.scrollTop = defile;
  };

  const saisieEnCours = () => {
    const a = document.activeElement;
    return modifie && estChamp(a) && zone.contains(a);
  };
  const report = creerReport(zone, () => rendre(), saisieEnCours);

  const surMagasin = () => {
    const maintenant = [m.campagne?.version ?? null, m.unites?.version ?? null, m.missions?.version ?? null, m.erreur];
    if (!maintenant.every((v, i) => v === vu[i])) report.demander();
  };

  // ---------- vault ----------

  const chargerVault = async () => {
    relire.disabled = true;
    vault = "attente";
    try {
      const { notes } = (await appel("vault_rafraichir")) as { notes: number };
      if (fini) return;
      m.appliquerNotesVault(notes);
      const ps = (await appel("vault_personnages")) as Personnage[];
      if (fini) return;
      personnages = ps;
      vault = "ok";
    } catch {
      if (fini) return;
      personnages = null;
      vault = "echec";
    }
    relire.disabled = false;
    report.demander();
  };

  const ouvrirFiche = async (chemin: string, oid: string) => {
    dire("");
    try {
      const nc = (await appel("vault_note", { chemin })) as NoteComplete;
      if (fini) return;
      const src = nc.portrait ? convertFileSrc(nc.portrait) : null;
      surcouche.innerHTML = `<div class="frc-fenetre"><div class="frc-fermer"><button type="button" data-fermer>Fermer</button></div>
        <article class="note-vault">${htmlNote(nc, src, "")}</article></div>`;
      surcouche.hidden = false;
      retourFocus = oid;
      surcouche.querySelector<HTMLElement>("[data-fermer]")!.focus();
    } catch (e) {
      dire(`Fiche illisible : ${message(e)}`);
    }
  };

  const fermerFiche = () => {
    surcouche.hidden = true;
    surcouche.replaceChildren();
    [...zone.querySelectorAll<HTMLElement>("a[data-oid]")].find((a) => a.dataset.oid === retourFocus)?.focus();
    retourFocus = null;
  };

  // ---------- écritures ----------

  /** Une écriture : la campagne renvoyée est appliquée, l'erreur du serveur affichée telle quelle. */
  const ecrire = async (action: () => Promise<void>) => {
    dire("");
    try {
      await action();
      if (fini) return;
      rendre();
    } catch (e) {
      dire(message(e));
    }
  };

  const enregistrer = (b: Brouillon) => {
    const c = m.campagne;
    const f = c?.forces[b.force];
    if (!c) return;
    if (!f) return b.cle.startsWith("m:") ? dire("Choisis une force.") : undefined;
    const rang = Number(b.rang);
    if (b.rang.trim() === "" || !Number.isInteger(rang)) return dire("Rang invalide.");
    const sous_groupe = f.sous_groupes.length ? b.sous_groupe : "";
    if (f.sous_groupes.length && !sous_groupe) return dire(`Choisis ${mots(f).unSousGroupe}.`);
    const champs = { nom: b.nom.trim(), nature: b.nature, role: b.role.trim(), cabale: b.cabale.trim(), note: b.note };
    void ecrire(async () => {
      if (b.mode === "modifier") {
        const o = c.occupants[b.id];
        if (!o) throw new Error("Cet occupant n'existe plus.");
        m.appliquer(await api.ecrireDocument("occupants", b.id, { ...o, ...champs }));
        if (rang !== o.rang || sous_groupe !== o.sous_groupe) m.appliquer(await api.deplacerOccupant(b.id, rang, sous_groupe));
      } else {
        const mode = b.en_plus && (b.cle.startsWith("m:") || rang > f.rang_base) ? "en_plus" : "promotion";
        m.appliquer((await api.placerOccupant({ force: b.force, sous_groupe, rang, ...champs }, mode)).campagne);
      }
      brouillon = null;
    });
  };

  const nouveauBrouillon = (mode: Brouillon["mode"], cle: string, champs: Partial<Brouillon>): Brouillon => ({
    mode, cle, id: "", force: "", nom: "", role: "", nature: "pnj", cabale: "", note: "", rang: "", sous_groupe: "", en_plus: false, recherche: "", ...champs,
  });

  // ---------- événements ----------

  const surClic = (e: MouseEvent) => {
    const cible = e.target as HTMLElement;
    const lien = cible.closest<HTMLAnchorElement>("a[data-fiche]");
    if (lien && zone.contains(lien)) {
      e.preventDefault();
      void ouvrirFiche(lien.dataset.fiche!, lien.dataset.oid!);
      return;
    }
    const b = cible.closest<HTMLButtonElement>("button");
    if (!b || !zone.contains(b)) {
      const ligne = cible.closest<HTMLElement>("[data-ligne]");
      if (ligne && zone.contains(ligne)) basculerRang(Number(ligne.dataset.ligne));
      return;
    }
    if (b.type === "submit") return; // l'envoi passe par surSoumission ; un rendu reporté détacherait le formulaire
    report.apresClic();
    const d = b.dataset;
    const c = m.campagne;
    const f = forceId ? c?.forces[forceId] : undefined;
    const choix = () => { rangOuvert = null; brouillon = null; retrait = null; };
    if (d.relire !== undefined) return void chargerVault();
    if (d.fermer !== undefined) return fermerFiche();
    if (d.groupe !== undefined) { vue = null; groupe = d.groupe; forceId = null; factionId = null; sg = null; choix(); }
    else if (d.onglet !== undefined) { vue = d.onglet as "cabales" | "redempteurs"; cabaleCle = null; factionId = null; choix(); }
    else if (d.cabaleChoix !== undefined) { cabaleCle = d.cabaleChoix; choix(); }
    else if (d.cabale !== undefined) {
      const k = c ? cabales(c, m.unites?.unites ?? null).find((x) => x.cle === d.cabale) : undefined;
      vue = vue === "redempteurs" && k?.redempteurs ? "redempteurs" : "cabales";
      cabaleCle = d.cabale;
      choix();
    }
    else if (d.force !== undefined) { forceId = d.force; factionId = null; sg = null; choix(); }
    else if (d.faction !== undefined) { factionId = d.faction; forceId = null; sg = null; choix(); }
    else if (d.tout !== undefined) { sg = null; choix(); }
    else if (d.sg !== undefined) { sg = d.sg; choix(); }
    else if (d.rang !== undefined) return basculerRang(Number(d.rang));
    else if (d.modif !== undefined) modifPlaces = !modifPlaces;
    else if (d.np !== undefined) nonPlaces = !nonPlaces;
    else if (d.annuler !== undefined) brouillon = null;
    else if (d.annulerRetrait !== undefined) retrait = null;
    else if (d.retirer !== undefined) retrait = retrait === d.retirer ? null : d.retirer;
    else if (d.places !== undefined && forceId) {
      const [fid, delta, r] = [forceId, Number(d.places), Number(d.prang)];
      return void ecrire(async () => { m.appliquer(await api.modifierPlaces(fid, sg ?? "", r, delta)); });
    } else if (d.liberer !== undefined || d.supprimer !== undefined) {
      const id = (d.liberer ?? d.supprimer)!;
      return void ecrire(async () => {
        m.appliquer(await api.retirerOccupant(id, d.liberer !== undefined ? "liberer" : "supprimer"));
        retrait = null;
      });
    } else if (d.demande !== undefined && f) {
      presse(demandeFiche(f, sg ?? "")).then(() => dire("Demande copiée"), (err) => dire(`Copie impossible : ${message(err)}`));
      return;
    } else if (d.modifier !== undefined) {
      const o = c?.occupants[d.modifier];
      if (!o) return;
      brouillon = nouveauBrouillon("modifier", `o:${d.modifier}`, {
        id: d.modifier, force: o.force, nom: o.nom, role: o.role, nature: o.nature, cabale: o.cabale, note: o.note, rang: String(o.rang), sous_groupe: o.sous_groupe,
      });
      retrait = null;
    } else if (d.ajouterMembre !== undefined) {
      const k = lesCabales().find((x) => x.cle === cabaleCle);
      if (!k) return;
      brouillon = nouveauBrouillon("ajouter", `m:${k.cle}`, { cabale: k.nom, nature: vue === "redempteurs" ? "redempteur" : "pnj" });
    } else if (d.ajouter !== undefined) {
      brouillon = nouveauBrouillon("ajouter", `a:${d.ajouter}`, { force: forceId ?? "", rang: d.ajouter, sous_groupe: sg ?? "" });
    } else if (d.placer !== undefined && c && forceId) {
      const k = candidats(personnages ?? [], c, forceId).find((x) => x.personnage.chemin === d.placer);
      if (!k) return;
      const p = k.personnage;
      brouillon = nouveauBrouillon("placer", `p:${p.chemin}`, {
        force: forceId, nom: p.titre, role: p.role, cabale: p.cabale, note: p.chemin, rang: String(k.rapprochement.rang), sous_groupe: k.rapprochement.sous_groupe ?? "",
      });
    } else return;
    rendre();
  };

  const basculerRang = (r: number) => {
    rangOuvert = rangOuvert === r ? null : r;
    brouillon = null;
    retrait = null;
    rendre();
  };

  /** Recopie un champ du formulaire dans le brouillon. */
  const lireChamp = (el: HTMLElement): boolean => {
    const k = el.dataset.champ as keyof Brouillon | undefined;
    if (!k || !brouillon || !el.closest("form.frc-form")) return false;
    if (el instanceof HTMLInputElement && el.type === "checkbox") brouillon.en_plus = el.checked;
    else (brouillon as unknown as Record<string, string>)[k] = (el as HTMLInputElement).value;
    return true;
  };

  /** Choisir une force refait seulement le formulaire (un rendu complet perdrait la saisie), puis rend le focus au choix de force. */
  const changerForce = (el: HTMLElement) => {
    const b = brouillon;
    const forme = el.closest("form.frc-form");
    if (!b || !forme || el.dataset.champ !== "force" || b.force === (el as HTMLSelectElement).value) return;
    b.force = (el as HTMLSelectElement).value;
    b.rang = b.force ? String(m.campagne?.forces[b.force]?.rang_base ?? "") : "";
    b.sous_groupe = "";
    b.en_plus = false;
    const neuf = document.createElement("div");
    neuf.innerHTML = formulaire(b);
    forme.replaceWith(...neuf.children);
    zone.querySelector<HTMLSelectElement>("select[data-champ=force]")?.focus();
  };

  const surSaisie = (e: Event) => {
    if (editeur.surSaisie(e)) { modifie = true; return; } // notes de faction : le rendu attend la sortie du champ
    const el = e.target as HTMLElement;
    changerForce(el);
    if (!lireChamp(el)) return;
    modifie = true;
    if (el.dataset.champ === "recherche" && brouillon) {
      const s = zone.querySelector<HTMLSelectElement>("select[data-champ=note]");
      if (s) s.innerHTML = optionsFiches(brouillon);
    }
    if (el.dataset.champ === "rang" && brouillon) {
      // La case « place en plus » suit le rang sans refaire le formulaire (un rendu au blur perdrait le clic sur Enregistrer).
      const f = m.campagne?.forces[brouillon.force];
      const l = zone.querySelector<HTMLElement>("[data-en-plus]");
      if (l && f) l.hidden = !(brouillon.cle.startsWith("m:") || Number(brouillon.rang) > f.rang_base);
    }
  };

  const surChangement = (e: Event) => {
    if (editeur.surChangement(e)) return;
    changerForce(e.target as HTMLElement);
    lireChamp(e.target as HTMLElement);
  };

  const surSoumission = (e: Event) => {
    const form = (e.target as HTMLElement).closest("form.frc-form");
    if (!form || !zone.contains(form)) return;
    e.preventDefault();
    if (brouillon) enregistrer(brouillon);
  };

  const surTouche = (e: KeyboardEvent) => {
    if (surcouche.hidden) return;
    if (e.key === "Escape") {
      e.preventDefault();
      fermerFiche();
    } else if (e.key === "Tab") {
      // Fenêtre modale : Tab et Maj+Tab restent dans la fiche.
      const f = [...surcouche.querySelectorAll<HTMLElement>("button, a[href], input, select, textarea, [tabindex]:not([tabindex='-1'])")]
        .filter((x) => !x.hasAttribute("disabled"));
      if (!f.length) return;
      const [premier, dernier] = [f[0], f[f.length - 1]];
      const a = document.activeElement;
      const dedans = a instanceof HTMLElement && f.includes(a);
      if (e.shiftKey && (!dedans || a === premier)) { e.preventDefault(); dernier.focus(); }
      else if (!e.shiftKey && (!dedans || a === dernier)) { e.preventDefault(); premier.focus(); }
    }
  };

  const surSortie = (e: FocusEvent) => {
    editeur.surSortie(e);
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
  void chargerVault();
  return () => {
    fini = true;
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
