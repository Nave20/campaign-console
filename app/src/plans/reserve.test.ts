import { afterEach, describe, expect, it, vi } from "vitest";
import { ErreurServeur, type Api } from "../api";
import { campagne, carte, crise, lieu, unite } from "../domaine/essai";
import { deplacer, groupeDe } from "../domaine/reserve";
import { Magasin } from "../magasin";
import { Orbite } from "../orbite/orbite";
import type { Campagne, Carte, MissionSuivie, Missions, Occupant, Unite, Unites } from "../types";
import { ouvrirReserve } from "./reserve";

const DEUX_GROUPES = (): Record<string, Unite> => ({
  a: unite({ nom: "A", groupe: "Groupe A", ordre: 1 }), b: unite({ nom: "B", groupe: "Groupe A", ordre: 2 }),
  c: unite({ nom: "C", groupe: "Groupe B", ordre: 3 }), d: unite({ nom: "D", groupe: "Groupe B", ordre: 4 }),
});

const lot = (unites: Record<string, Unite>, version = 1): Unites => ({ version, unites, date_jeu: "2019-04-20" });

const suivi = (m: Partial<MissionSuivie> = {}): MissionSuivie => ({ titre: "Surveiller Montclar", difficulte: 6, objectif: 12, debut: "2019-04-10", jets: [], ...m });
const jet = (reussites: number) => ({ id: "j" + reussites, date: "2019-04-15", par: "", des: [], reussites, note: "" });
const lotMissions = (en: Record<string, MissionSuivie>, version = 1): Missions => ({
  version, missions: Object.fromEntries(Object.entries(en).map(([id, s]) => [id, { en_cours: s, historique: [] }])),
});

function monter(unites: Record<string, Unite>, c: Campagne = campagne({ date_jeu: "2019-04-20" }), k: Carte = carte()) {
  const m = new Magasin();
  m.appliquer(c);
  m.appliquerUnites(lot(unites));
  m.appliquerCarte(k);
  const missions = async () => m.missions ?? lotMissions({});
  const api = {
    modifierUnite: vi.fn(async () => lot(unites)),
    supprimerUnite: vi.fn(async () => lot(unites)),
    ecrireEtat: vi.fn(async () => c),
    suivreMission: vi.fn(missions), reglerMission: vi.fn(missions), noterJet: vi.fn(missions),
    modifierJet: vi.fn(missions), supprimerJet: vi.fn(missions), terminerMission: vi.fn(missions),
  };
  const zone = document.createElement("div");
  document.body.replaceChildren(zone);
  const fin = ouvrirReserve(zone, m, api as unknown as Api);
  return { m, api, zone, fin };
}

const attendre = () => new Promise((r) => setTimeout(r, 0));
const texte = (el: Element) => el.textContent!.replace(/\s+/g, " ");
const bouton = (zone: HTMLElement, t: string) => [...zone.querySelectorAll("button")].find((b) => b.textContent?.trim() === t)!;
const parLabel = <T extends Element>(zone: HTMLElement, l: string) => zone.querySelector<T>(`[aria-label="${l}"]`)!;
const choisir = (s: HTMLSelectElement, v: string) => {
  s.value = v;
  s.dispatchEvent(new Event("change", { bubbles: true }));
};
const ligne = (zone: HTMLElement, id: string) => zone.querySelector<HTMLElement>(`.uligne[data-uid=${id}]`)!;
const tete = (zone: HTMLElement, id: string) => ligne(zone, id).querySelector<HTMLButtonElement>(".tete-ligne")!;
/** Déplie la ligne d'une unité (clic sur sa tête). */
const deplier = (zone: HTMLElement, id: string) => tete(zone, id).click();

afterEach(() => {
  delete document.documentElement.dataset.animation;
});

describe("onglet Unités", () => {
  it("barre des compteurs", () => {
    const { zone } = monter({
      a: unite({ nom: "A", membres: 3 }), b: unite({ nom: "B", membres: 2 }),
      c: unite({ nom: "C", statut: "engage", retour: "2019-06-01" }), d: unite({ nom: "D", statut: "vide" }),
    });
    const t = texte(zone.querySelector("#res-compteurs")!).trim();
    expect(t).toBe("2 disponibles (5 mages) · 1 engagée · 1 vide");
    expect(t).not.toContain("perdue");
  });

  it("ligne fermée", () => {
    const { zone } = monter({
      p1: unite({ nom: "Rédempteurs de Mercure", insigne: "p1", statut: "engage", retour: "2019-05-08", membres: 5, arete: "3", force: 2, mission: "Montclar" }),
    });
    const t = texte(tete(zone, "p1"));
    expect(t).toContain("Rédempteurs de Mercure");
    expect(t).toContain("Montclar");
    expect(t).toContain("Engagée → 8 mai");
    expect(t).toContain("5 mages");
    expect(t).toContain("Arété 3");
    expect(tete(zone, "p1").getAttribute("aria-expanded")).toBe("false");
    expect(zone.querySelector("#res-unites select")).toBeNull();
    expect(zone.querySelector(".detail-unite")).toBeNull();
  });

  it("la ligne montre le dessin de l'insigne, pas son identifiant", () => {
    const { zone } = monter({ a: unite({ nom: "A", insigne: "p3" }), b: unite({ nom: "B", insigne: "zz" }) });
    const ins = tete(zone, "a").querySelector<HTMLElement>(".insigne")!;
    expect(ins.querySelector("svg")).not.toBeNull();
    expect(ins.textContent).not.toContain("p3");
    expect(ins.title).toBe("Terre");
    expect(tete(zone, "b").querySelector(".insigne")!.innerHTML).toBe("");
  });

  it("arete libre tronquée avec infobulle", () => {
    const { zone } = monter({ a: unite({ nom: "A", arete: "6 (Joseph Aliker), 4 (Ajani)" }) });
    const el = tete(zone, "a").querySelector<HTMLElement>(".arete")!;
    expect(el.textContent).toBe("6 (Joseph Aliker), 4 (Ajani)");
    expect(el.title).toBe("6 (Joseph Aliker), 4 (Ajani)");
  });

  it("clic sur la ligne : dépliée", () => {
    const k = carte({ lieux: { l1: lieu({ nom: "Siège du Conseil", pj: true }) } });
    const { zone } = monter({ a: unite({ nom: "A", residence: "l1" }) }, undefined, k);
    tete(zone, "a").focus();
    deplier(zone, "a");
    expect(tete(zone, "a").getAttribute("aria-expanded")).toBe("true");
    expect(document.activeElement).toBe(tete(zone, "a"));
    expect(parLabel<HTMLSelectElement>(zone, "Résidence de A").value).toBe("l1");
    expect(parLabel(zone, "Statut de A")).not.toBeNull();
    expect(bouton(zone, "Modifier")).toBeDefined();
    deplier(zone, "a");
    expect(tete(zone, "a").getAttribute("aria-expanded")).toBe("false");
    expect(zone.querySelector(".detail-unite")).toBeNull();
  });

  it("deux lignes dépliées survivent à un rendu", () => {
    const u = { a: unite({ nom: "A", ordre: 1 }), b: unite({ nom: "B", ordre: 2 }) };
    const { m, zone } = monter(u);
    deplier(zone, "a");
    deplier(zone, "b");
    m.appliquerUnites(lot({ ...u, z: unite({ nom: "Zèbre", ordre: 3 }) }, 2));
    expect(texte(zone)).toContain("Zèbre");
    expect(tete(zone, "a").getAttribute("aria-expanded")).toBe("true");
    expect(tete(zone, "b").getAttribute("aria-expanded")).toBe("true");
    expect(zone.querySelectorAll(".detail-unite").length).toBe(2);
  });

  it("avancement et objectif atteint", () => {
    const { m, zone } = monter({ a: unite({ nom: "A", statut: "engage", retour: "2019-05-08", mission: "ancienne" }) });
    expect(ligne(zone, "a").classList.contains("objectif-atteint")).toBe(false);
    m.appliquerMissions(lotMissions({ a: suivi({ jets: [jet(5), jet(7)] }) }));
    expect(ligne(zone, "a").classList.contains("objectif-atteint")).toBe(true);
    const t = texte(tete(zone, "a"));
    expect(t).toContain("12/12 ✓");
    expect(t).toContain("Surveiller Montclar");
    expect(t).not.toContain("ancienne");
  });

  it("avancement en cours", () => {
    const { m, zone } = monter({ a: unite({ nom: "A", statut: "engage", retour: "2019-05-08" }) });
    m.appliquerMissions(lotMissions({ a: suivi({ jets: [jet(7)] }) }));
    expect(texte(tete(zone, "a"))).toContain("Engagée → 8 mai · 7/12");
    expect(ligne(zone, "a").classList.contains("objectif-atteint")).toBe(false);
  });

  it("retour dépassé sous suivi", () => {
    const { m, zone } = monter({ a: unite({ nom: "A", statut: "engage", retour: "2019-04-19" }) });
    m.appliquerMissions(lotMissions({ a: suivi() }));
    deplier(zone, "a");
    const t = texte(ligne(zone, "a"));
    expect(t).toContain("Engagée");
    expect(t).toContain("Retour prévu le 19 avril 2019, dépassé");
    expect(t).not.toContain("Revenue");
  });

  it("retour_passe_rend_disponible", () => {
    const { zone } = monter({ a: unite({ nom: "A", statut: "engage", retour: "2019-04-19" }) });
    expect(texte(tete(zone, "a"))).toContain("Disponible");
    deplier(zone, "a");
    expect(texte(ligne(zone, "a"))).toContain("Revenue le 19 avril 2019");
  });

  it("infos de la ligne dépliée : seulement celles qui ont une valeur", () => {
    const { zone } = monter({ a: unite({ nom: "A", lieu: "Montclar", notes: "Intacte" }), b: unite({ nom: "B" }) });
    deplier(zone, "a");
    deplier(zone, "b");
    expect(texte(ligne(zone, "a"))).toContain("Lieu : Montclar");
    expect(texte(ligne(zone, "a"))).toContain("Intacte");
    expect(texte(ligne(zone, "b"))).not.toContain("Lieu");
  });

  it("vide : aucune unité", () => {
    const { zone } = monter({});
    expect(texte(zone)).toContain("Aucune unité.");
  });

  it("formulaire derrière le bouton « + Unité »", () => {
    const { zone } = monter({ a: unite({ nom: "A" }) });
    const f = zone.querySelector<HTMLDetailsElement>("details.formulaire")!;
    expect(f.open).toBe(false);
    expect(f.querySelector("summary")!.textContent).toBe("+ Unité");
    expect(f.compareDocumentPosition(zone.querySelector("#res-unites")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    deplier(zone, "a");
    bouton(zone, "Modifier").click();
    expect(f.open).toBe(true);
  });

  it("reserve_sans_nuits_de_crise", () => {
    const c = campagne({ date_jeu: "2019-04-20", crises: { c1: crise({ date: "2019-05-01", menaces: [{ t: "Menace", front: "", force: 2 }] }) } });
    const { zone } = monter({ a: unite({ nom: "A" }) }, c);
    deplier(zone, "a");
    expect(texte(zone)).not.toContain("Nuits de crise");
    expect(zone.querySelector("select[data-crise]")).toBeNull();
  });

  it("statut_vide", async () => {
    const { zone, api } = monter({ a: unite({ nom: "A", membres: 3, force: 2 }) });
    deplier(zone, "a");
    choisir(parLabel<HTMLSelectElement>(zone, "Statut de A"), "vide");
    await attendre();
    const patch = (api.modifierUnite.mock.calls[0] as unknown as [string, Partial<Unite>])[1];
    expect(patch).toMatchObject({ statut: "vide", membres: 0, force: 0 });
  });

  it("perdue note le dernier événement", async () => {
    const { zone, api } = monter({ a: unite({ nom: "A" }) });
    deplier(zone, "a");
    choisir(parLabel<HTMLSelectElement>(zone, "Statut de A"), "perdu");
    await attendre();
    expect(api.ecrireEtat).toHaveBeenCalledWith({ dernier: { front: "", texte: "A : unité perdue", date: "2019-04-20" } });
  });

  it("fleche_clavier", async () => {
    const { zone, api } = monter({
      a: unite({ nom: "A", groupe: "Groupe A", ordre: 1 }), b: unite({ nom: "B", groupe: "Groupe A", ordre: 2 }), c: unite({ nom: "C", groupe: "Groupe A", ordre: 3 }),
    });
    deplier(zone, "b");
    parLabel<HTMLButtonElement>(zone, "Avancer B d'une place").click();
    await attendre();
    expect(api.modifierUnite.mock.calls).toEqual([["b", { ordre: 1 }], ["a", { ordre: 2 }]]);
  });

  it("changer de groupe", async () => {
    const { zone, api } = monter({ a: unite({ nom: "A", groupe: "Groupe A", ordre: 1 }), b: unite({ nom: "B", groupe: "Groupe B", ordre: 2 }) });
    deplier(zone, "a");
    choisir(parLabel<HTMLSelectElement>(zone, "Groupe de A"), "Groupe B");
    await attendre();
    expect(api.modifierUnite).toHaveBeenCalledWith("a", { ordre: 2, groupe: "Groupe B" });
  });

  it("deployer_lieu_revele_seulement", async () => {
    const k = carte({ lieux: { l1: lieu({ nom: "Lieu visible", pj: true }), l2: lieu({ nom: "Lieu caché", pj: false }) } });
    const { zone, api } = monter({ a: unite({ nom: "A" }), g: unite({ nom: "G", statut: "absent" }) }, undefined, k);
    deplier(zone, "a");
    deplier(zone, "g");
    const s = parLabel<HTMLSelectElement>(zone, "Déployer A à…");
    const noms = [...s.options].map((o) => o.textContent);
    expect(noms).toContain("Lieu visible");
    expect(noms).not.toContain("Lieu caché");
    expect(zone.querySelector('[aria-label="Déployer G à…"]')).toBeNull();
    choisir(s, "l1");
    await attendre();
    expect(api.modifierUnite).toHaveBeenCalledWith("a", { repere: "l1" });
  });

  it("rappeler une unité déployée", async () => {
    const k = carte({ lieux: { l1: lieu({ nom: "Lieu visible", pj: true }) } });
    const { zone, api } = monter({ a: unite({ nom: "A", statut: "engage", repere: "l1", residence: "l1" }) }, undefined, k);
    deplier(zone, "a");
    expect(texte(zone)).toContain("Sur la carte : Lieu visible");
    expect(parLabel<HTMLSelectElement>(zone, "Résidence de A").value).toBe("l1");
    bouton(zone, "Rappeler").click();
    await attendre();
    expect(api.modifierUnite).toHaveBeenCalledWith("a", { repere: "", statut: "disponible" });
  });

  it("ajout", async () => {
    const { zone, api } = monter({ a: unite({ nom: "A", ordre: 4 }) });
    parLabel<HTMLInputElement>(zone, "Nom de l'unité").value = "Nouvelle unité";
    bouton(zone, "Ajouter l'unité").click();
    await attendre();
    expect(api.modifierUnite).toHaveBeenCalledWith("nouvelle-unite", expect.objectContaining({ nom: "Nouvelle unité", ordre: 5, statut: "disponible" }));
    expect(api.ecrireEtat).toHaveBeenCalledWith({ dernier: { front: "", texte: "Nouvelle unité : Nouvelle unité", date: "2019-04-20" } });
  });

  it("ajout_nom_vide", async () => {
    const { zone, api } = monter({});
    bouton(zone, "Ajouter l'unité").click();
    await attendre();
    expect(api.modifierUnite).not.toHaveBeenCalled();
    expect(zone.querySelector("[role=alert]")!.textContent).toBe("Donne un nom à l'unité.");
  });

  it("supprimer_confirme", async () => {
    const { zone, api } = monter({ a: unite({ nom: "A" }) });
    deplier(zone, "a");
    bouton(zone, "Supprimer").click();
    await attendre();
    expect(api.supprimerUnite).not.toHaveBeenCalled();
    bouton(zone, "Confirmer la suppression").click();
    await attendre();
    expect(api.supprimerUnite).toHaveBeenCalledWith("a");
    expect(api.ecrireEtat).toHaveBeenCalledWith({ dernier: { front: "", texte: "A : unité supprimée", date: "2019-04-20" } });
  });

  it("note_en_cours_preservee", async () => {
    const { m, zone, api } = monter({ a: unite({ nom: "A", statut: "engage", retour: "2019-06-01" }) });
    deplier(zone, "a");
    const t = zone.querySelector<HTMLTextAreaElement>("textarea[data-mission]")!;
    t.focus();
    t.value = "en route";
    t.dispatchEvent(new Event("input", { bubbles: true }));
    m.appliquerUnites(lot({ a: unite({ nom: "A", statut: "engage", retour: "2019-06-01" }), z: unite({ nom: "Zèbre" }) }, 2));
    expect(zone.querySelector("textarea[data-mission]")).toBe(t);
    expect(t.value).toBe("en route");
    expect(document.activeElement).toBe(t);
    expect(texte(zone)).not.toContain("Zèbre");
    t.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    expect(texte(zone)).toContain("Zèbre");
    const apres = zone.querySelector<HTMLTextAreaElement>("textarea[data-mission]")!;
    apres.value = "en route";
    apres.dispatchEvent(new Event("change", { bubbles: true }));
    await attendre();
    expect(api.modifierUnite).toHaveBeenCalledWith("a", { mission: "en route" });
  });

  it("clic_preserve_apres_champ_modifie", async () => {
    const u = { a: unite({ nom: "A", force: 1, statut: "engage", retour: "2019-05-01" }) };
    const { m, zone, api } = monter(u);
    deplier(zone, "a");
    const t = zone.querySelector<HTMLTextAreaElement>("textarea[data-mission]")!;
    t.focus();
    t.value = "en route";
    t.dispatchEvent(new Event("input", { bubbles: true }));
    m.appliquerUnites(lot({ ...u, z: unite({ nom: "Zèbre" }) }, 2));
    const supprimer = bouton(zone, "Supprimer");
    t.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: supprimer }));
    await attendre();
    expect(supprimer.isConnected).toBe(true);
    supprimer.click();
    await attendre();
    expect(bouton(zone, "Confirmer la suppression")).toBeDefined();
    expect(api.modifierUnite).not.toHaveBeenCalled();
  });

  it("saisie_refusee_gardee", async () => {
    const u = { a: unite({ nom: "A", statut: "engage", retour: "2019-06-01" }) };
    const { m, zone, api } = monter(u);
    deplier(zone, "a");
    api.modifierUnite.mockRejectedValueOnce(new ErreurServeur(400, "mission : trop longue"));
    const t = zone.querySelector<HTMLTextAreaElement>("textarea[data-mission]")!;
    t.focus();
    t.value = "en route";
    t.dispatchEvent(new Event("input", { bubbles: true }));
    m.appliquerUnites(lot({ ...u, z: unite({ nom: "Zèbre" }) }, 2));
    t.dispatchEvent(new Event("change", { bubbles: true }));
    t.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    await attendre();
    expect(zone.querySelector<HTMLTextAreaElement>("textarea[data-mission]")!.value).toBe("en route");
    expect(zone.querySelector("[role=alert]")!.textContent).toContain("mission : trop longue");
  });

  it("modification perdue note le dernier événement", async () => {
    const { zone, api } = monter({ a: unite({ nom: "A" }) });
    deplier(zone, "a");
    bouton(zone, "Modifier").click();
    zone.querySelector<HTMLSelectElement>("[data-champ=statut]")!.value = "perdu";
    bouton(zone, "Enregistrer l'unité").click();
    await attendre();
    expect(api.ecrireEtat).toHaveBeenCalledWith({ dernier: { front: "", texte: "A : unité perdue", date: "2019-04-20" } });
  });

  it("saisie_abandonnee_oubliee", () => {
    const { m, zone } = monter({ a: unite({ nom: "A", statut: "engage", retour: "2019-06-01", mission: "origine" }) });
    deplier(zone, "a");
    const t = zone.querySelector<HTMLTextAreaElement>("textarea[data-mission]")!;
    t.focus();
    t.value = "x";
    t.dispatchEvent(new Event("input", { bubbles: true }));
    t.value = "origine";
    t.dispatchEvent(new Event("input", { bubbles: true }));
    t.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    m.appliquerUnites(lot({ a: unite({ nom: "A", statut: "engage", retour: "2019-06-01", mission: "nouvelle" }) }, 2));
    expect(zone.querySelector<HTMLTextAreaElement>("textarea[data-mission]")!.value).toBe("nouvelle");
  });

  it("echec_affiche", async () => {
    const { zone, api } = monter({ a: unite({ nom: "A" }) });
    deplier(zone, "a");
    api.modifierUnite.mockRejectedValueOnce(new ErreurServeur(400, "statut : valeur refusée"));
    choisir(parLabel<HTMLSelectElement>(zone, "Statut de A"), "engage");
    await attendre();
    expect(zone.querySelector("[role=alert]")!.textContent).toContain("statut : valeur refusée");
  });

  it("visibilite_annoncee", () => {
    const { zone } = monter({ a: unite({ nom: "A" }) });
    expect(texte(zone)).toContain("Les joueurs voient ces fiches dans Foundry, notes et mission comprises ; le suivi des jets reste au MJ.");
  });
});

describe("bloc mission", () => {
  const R = "r-mercure";
  const mercure = (u: Partial<Unite> = {}) => ({ [R]: unite({ nom: "Rédempteurs de Mercure", statut: "engage", retour: "2019-06-01", mission: "Montclar surveillance", ...u }) });
  const jetsDeux = () => [
    { id: "j1", date: "2019-04-21", par: "Will", des: [8, 9], reussites: 2, note: "" },
    { id: "j2", date: "2019-04-24", par: "Will", des: [1], reussites: -1, note: "un mage blessé" },
  ];
  /** Unité Mercure, suivi éventuel, ligne dépliée. */
  const ouvrir = (s: MissionSuivie | null = suivi({ titre: "Montclar surveillance" }), u: Partial<Unite> = {}) => {
    const r = monter(mercure(u));
    if (s) r.m.appliquerMissions(lotMissions({ [R]: s }));
    deplier(r.zone, R);
    return r;
  };
  const champ = (zone: HTMLElement, l: string) => parLabel<HTMLInputElement>(zone, l);
  const taper = (el: HTMLInputElement, v: string) => {
    el.focus();
    el.value = v;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const alerte = (zone: HTMLElement) => zone.querySelector("[role=alert]")!.textContent;

  it("suivre une mission", async () => {
    const { zone, api } = ouvrir(null);
    expect(zone.querySelector(".bloc-mission")).not.toBeNull();
    bouton(zone, "Suivre cette mission").click();
    expect(champ(zone, "Titre de la mission").value).toBe("Montclar surveillance");
    expect(champ(zone, "Difficulté").value).toBe("6");
    taper(champ(zone, "Objectif"), "12");
    bouton(zone, "Commencer le suivi").click();
    await attendre();
    expect(api.suivreMission).toHaveBeenCalledWith(R, { titre: "Montclar surveillance", difficulte: 6, objectif: 12 });
  });

  it("pas de bloc pour une unité disponible sans suivi", () => {
    const { zone } = ouvrir(null, { statut: "disponible" });
    expect(zone.querySelector(".bloc-mission")).toBeNull();
  });

  it("en-tête, règle et jauge", () => {
    const { zone } = ouvrir(suivi({ titre: "Montclar surveillance", jets: [jet(7)] }));
    const t = texte(zone.querySelector(".bloc-mission")!);
    expect(t).toContain("Mission : Montclar surveillance");
    expect(t).toContain("7 / 12");
    expect(bouton(zone, "Terminer la mission")).toBeDefined();
    expect(champ(zone, "Difficulté").value).toBe("6");
    expect(champ(zone, "Objectif").value).toBe("12");
  });

  it("taper 6 en difficulté 8 donne 0", () => {
    const { zone } = ouvrir(suivi({ difficulte: 8 }));
    taper(champ(zone, "Dés"), "6");
    expect(champ(zone, "Réussites").value).toBe("0");
    taper(champ(zone, "Dés"), "9 10");
    expect(champ(zone, "Réussites").value).toBe("3");
  });

  it("noter un jet", async () => {
    const { zone, api } = ouvrir(suivi({ difficulte: 8 }));
    const d = champ(zone, "Date du jet");
    expect(d.value).toBe("2019-04-20");
    taper(d, "2019-04-24");
    taper(champ(zone, "Lancé par"), "Will");
    taper(champ(zone, "Dés"), "9 10");
    bouton(zone, "Noter le jet").click();
    await attendre();
    expect(api.noterJet).toHaveBeenCalledWith(R, { date: "2019-04-24", par: "Will", des: [9, 10], reussites: 3, note: "" });
    expect(champ(zone, "Dés").value).toBe("");
    expect(champ(zone, "Réussites").value).toBe("");
    expect(champ(zone, "Lancé par").value).toBe("Will");
    expect(champ(zone, "Date du jet").value).toBe("2019-04-24");
  });

  it("le résultat corrigé à la main est envoyé", async () => {
    const { zone, api } = ouvrir();
    taper(champ(zone, "Dés"), "6");
    taper(champ(zone, "Réussites"), "2");
    bouton(zone, "Noter le jet").click();
    await attendre();
    expect(api.noterJet).toHaveBeenCalledWith(R, expect.objectContaining({ des: [6], reussites: 2 }));
  });

  it("faces illisibles : rien n'est envoyé", async () => {
    const { zone, api } = ouvrir();
    taper(champ(zone, "Dés"), "6 11");
    bouton(zone, "Noter le jet").click();
    await attendre();
    expect(api.noterJet).not.toHaveBeenCalled();
    expect(alerte(zone)).toBe("Dés : des entiers de 1 à 10, 30 au plus");
  });

  it("ni dés ni réussites : refus", async () => {
    const { zone, api } = ouvrir();
    bouton(zone, "Noter le jet").click();
    await attendre();
    expect(api.noterJet).not.toHaveBeenCalled();
    expect(alerte(zone)).toBe("Indique les dés ou le nombre de réussites");
  });

  it("réussites 0 seules : envoyé", async () => {
    const { zone, api } = ouvrir();
    taper(champ(zone, "Réussites"), "0");
    bouton(zone, "Noter le jet").click();
    await attendre();
    expect(api.noterJet).toHaveBeenCalledWith(R, expect.objectContaining({ des: [], reussites: 0 }));
  });

  it("la saisie d'un jet survit à un rafraîchissement", () => {
    const { m, zone } = ouvrir();
    taper(champ(zone, "Date du jet"), "2019-04-22");
    taper(champ(zone, "Dés"), "7 9");
    taper(champ(zone, "Réussites"), "4"); // corrigé à la main après le calcul (2)
    const par = champ(zone, "Lancé par");
    taper(par, "Clara");
    m.appliquerMissions(lotMissions({ [R]: suivi({ titre: "Montclar surveillance", jets: [jet(1)] }) }, 2));
    expect(champ(zone, "Lancé par")).toBe(par);
    expect(document.activeElement).toBe(par);
    expect(par.value).toBe("Clara");
    expect(champ(zone, "Dés").value).toBe("7 9");
    // Le rendu reporté se fait à la sortie : les valeurs, date et nombre compris, sont rendues.
    par.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    expect(zone.querySelectorAll(".jets-mission tbody tr").length).toBe(1);
    expect(champ(zone, "Dés").value).toBe("7 9");
    expect(champ(zone, "Lancé par").value).toBe("Clara");
    expect(champ(zone, "Date du jet").value).toBe("2019-04-22");
    expect(champ(zone, "Réussites").value).toBe("4");
  });

  it("une saisie dans un champ nombre reporte le rendu", () => {
    const { m, zone } = ouvrir();
    const r = champ(zone, "Réussites");
    taper(r, "4");
    m.appliquerMissions(lotMissions({ [R]: suivi({ jets: [jet(1)] }) }, 2));
    expect(champ(zone, "Réussites")).toBe(r);
    expect(document.activeElement).toBe(r);
  });

  it("terminer la mission demande confirmation", async () => {
    const { zone, api } = ouvrir();
    bouton(zone, "Terminer la mission").click();
    await attendre();
    expect(api.terminerMission).not.toHaveBeenCalled();
    bouton(zone, "Confirmer la fin de la mission").click();
    await attendre();
    expect(api.terminerMission).toHaveBeenCalledWith(R);
  });

  it("mission gardée après remise à disponible", () => {
    const { zone } = ouvrir(suivi({ titre: "Montclar surveillance", jets: jetsDeux() }), { statut: "disponible" });
    expect(zone.querySelector(".bloc-mission")).not.toBeNull();
    const lignes = [...zone.querySelectorAll(".jets-mission tbody tr")].map(texte);
    expect(lignes.length).toBe(2);
    expect(lignes[0]).toContain("21 avril");
    expect(lignes[0]).toContain("8 9");
    expect(lignes[1]).toContain("un mage blessé");
    expect(zone.querySelector(".jets-mission tbody tr .plus")!.textContent).toBe("+2");
    expect(zone.querySelector(".jets-mission tbody tr .moins")!.textContent).toBe("−1");
  });

  it("historique replié", () => {
    const r = monter(mercure({ statut: "disponible" }));
    const finie = { ...suivi({ titre: "Montclar surveillance", jets: [jet(12)] }), fin: "2019-05-02", total: 12 };
    r.m.appliquerMissions({ version: 1, missions: { [R]: { en_cours: null, historique: [finie] } } });
    deplier(r.zone, R);
    expect(r.zone.querySelector(".bloc-mission")).toBeNull();
    const h = r.zone.querySelector<HTMLDetailsElement>("details.historique-missions")!;
    expect(h.open).toBe(false);
    expect(texte(h)).toContain("Montclar surveillance — 12/12 — terminée le 2 mai");
    expect(h.querySelector(".jets-mission")).not.toBeNull();
    expect(h.querySelector("button")).toBeNull();
    // L'état déplié survit à un rendu.
    h.open = true;
    h.dispatchEvent(new Event("toggle"));
    r.m.appliquerUnites(lot(mercure({ statut: "disponible", notes: "x" }), 2));
    expect(r.zone.querySelector<HTMLDetailsElement>("details.historique-missions")!.open).toBe(true);
  });

  it("supprimer un jet demande confirmation", async () => {
    const { zone, api } = ouvrir(suivi({ jets: jetsDeux() }));
    parLabel<HTMLButtonElement>(zone, "Supprimer le jet du 24 avril").click();
    await attendre();
    expect(api.supprimerJet).not.toHaveBeenCalled();
    bouton(zone, "Confirmer la suppression du jet").click();
    await attendre();
    expect(api.supprimerJet).toHaveBeenCalledWith(R, "j2");
  });

  it("un double clic sur la confirmation ne supprime le jet qu'une fois", async () => {
    const { zone, api } = ouvrir(suivi({ jets: jetsDeux() }));
    parLabel<HTMLButtonElement>(zone, "Supprimer le jet du 24 avril").click();
    const confirmer = bouton(zone, "Confirmer la suppression du jet");
    confirmer.click();
    confirmer.click();
    await attendre();
    expect(api.supprimerJet).toHaveBeenCalledTimes(1);
    expect(zone.querySelector(".erreur")!.textContent).toBe("");
  });

  it("les nombres venus du serveur sont échappés", () => {
    const piege = `7"><i id="inj">` as unknown as number;
    const { zone } = ouvrir(suivi({ difficulte: piege, objectif: piege, jets: [{ ...jet(1), reussites: piege }] }));
    expect(zone.querySelector("#inj")).toBeNull();
  });

  it("modifier un jet", async () => {
    const { zone, api } = ouvrir(suivi({ jets: jetsDeux() }));
    parLabel<HTMLButtonElement>(zone, "Modifier le jet du 21 avril").click();
    expect(champ(zone, "Dés").value).toBe("8 9");
    expect(champ(zone, "Réussites").value).toBe("2");
    expect(champ(zone, "Lancé par").value).toBe("Will");
    expect(champ(zone, "Date du jet").value).toBe("2019-04-21");
    expect(bouton(zone, "Noter le jet")).toBeUndefined();
    taper(champ(zone, "Note"), "repèrent les guetteurs");
    bouton(zone, "Enregistrer le jet").click();
    await attendre();
    expect(api.modifierJet).toHaveBeenCalledWith(R, "j1", { date: "2019-04-21", par: "Will", des: [8, 9], reussites: 2, note: "repèrent les guetteurs" });
    expect(api.noterJet).not.toHaveBeenCalled();
    expect(bouton(zone, "Noter le jet")).toBeDefined();
    expect(champ(zone, "Dés").value).toBe("");
  });

  it("annuler la modification d'un jet", () => {
    const { zone } = ouvrir(suivi({ jets: jetsDeux() }));
    parLabel<HTMLButtonElement>(zone, "Modifier le jet du 21 avril").click();
    parLabel<HTMLButtonElement>(zone, "Annuler la modification du jet").click();
    expect(bouton(zone, "Noter le jet")).toBeDefined();
    expect(champ(zone, "Dés").value).toBe("");
    expect(champ(zone, "Date du jet").value).toBe("2019-04-20");
  });

  it("changer le titre", async () => {
    const { zone, api } = ouvrir();
    parLabel<HTMLButtonElement>(zone, "Changer le titre de la mission").click();
    const t = champ(zone, "Titre de la mission");
    expect(document.activeElement).toBe(t);
    taper(t, "Montclar, nuit");
    t.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    t.dispatchEvent(new Event("change", { bubbles: true }));
    await attendre();
    expect(api.reglerMission).toHaveBeenCalledTimes(1);
    expect(api.reglerMission).toHaveBeenCalledWith(R, { titre: "Montclar, nuit" });
    expect(api.modifierUnite).not.toHaveBeenCalled();
  });

  it("retour passé, sans suivi : « Suivre cette mission » reste proposé (statut enregistré engagé)", () => {
    const { zone } = ouvrir(null, { statut: "engage", retour: "2019-04-19" });
    expect(bouton(zone, "Suivre cette mission")).toBeDefined();
  });

  it("le titre en édition se valide à la sortie du champ, une seule fois", async () => {
    const { zone, api } = ouvrir();
    parLabel<HTMLButtonElement>(zone, "Changer le titre de la mission").click();
    const t = champ(zone, "Titre de la mission");
    taper(t, "Montclar, nuit");
    t.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); // sans « change » : la sortie seule suffit
    await attendre();
    expect(api.reglerMission).toHaveBeenCalledTimes(1);
    expect(api.reglerMission).toHaveBeenCalledWith(R, { titre: "Montclar, nuit" });
    expect(zone.querySelector("input[data-titre-mission]")).toBeNull();
  });

  it("sortie du champ titre vers un bouton du plan : le bouton n'est pas remplacé avant son clic", async () => {
    const { zone, api } = ouvrir();
    parLabel<HTMLButtonElement>(zone, "Changer le titre de la mission").click();
    const t = champ(zone, "Titre de la mission");
    const fin = bouton(zone, "Terminer la mission");
    t.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: fin }));
    expect(fin.isConnected).toBe(true);
    fin.click();
    await attendre();
    expect(api.reglerMission).not.toHaveBeenCalled(); // titre inchangé
    expect(bouton(zone, "Confirmer la fin de la mission")).toBeDefined();
  });

  it("double clic sur « Commencer le suivi » : une seule requête", async () => {
    const { zone, api } = ouvrir(null);
    bouton(zone, "Suivre cette mission").click();
    taper(champ(zone, "Objectif"), "12");
    const b = bouton(zone, "Commencer le suivi");
    b.click();
    b.click();
    await attendre();
    expect(api.suivreMission).toHaveBeenCalledTimes(1);
  });

  it("double clic sur « Confirmer la fin de la mission » : une seule requête", async () => {
    const { zone, api } = ouvrir();
    bouton(zone, "Terminer la mission").click();
    const b = bouton(zone, "Confirmer la fin de la mission");
    b.click();
    b.click();
    await attendre();
    expect(api.terminerMission).toHaveBeenCalledTimes(1);
  });

  it("changer la difficulté ne touche pas aux jets", async () => {
    const { zone, api } = ouvrir(suivi({ jets: jetsDeux() }));
    const d = champ(zone, "Difficulté");
    d.value = "9";
    d.dispatchEvent(new Event("change", { bubbles: true }));
    await attendre();
    expect(api.reglerMission).toHaveBeenCalledWith(R, { difficulte: 9 });
    expect(api.modifierJet).not.toHaveBeenCalled();
    expect(api.modifierUnite).not.toHaveBeenCalled();
  });

  it("erreur du serveur affichée, saisie gardée", async () => {
    const { zone, api } = ouvrir();
    api.noterJet.mockRejectedValueOnce(new ErreurServeur(400, "jets : 300 au plus"));
    taper(champ(zone, "Dés"), "6");
    bouton(zone, "Noter le jet").click();
    await attendre();
    expect(alerte(zone)).toBe("jets : 300 au plus");
    expect(champ(zone, "Dés").value).toBe("6");
  });
});

describe("glisser-déposer", () => {
  const evt = (type: string, x: number, y: number, cible: EventTarget = document) => {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: type === "pointerup" ? 0 : 1 });
    cible.dispatchEvent(e);
  };
  const carteDe = (zone: HTMLElement, id: string) => zone.querySelector<HTMLElement>(`.uligne[data-uid=${id}]`)!;
  const monterGlisse = (unites = DEUX_GROUPES()) => {
    const r = monter(unites);
    let sous: Element | null = null;
    r.fin();
    const zone = document.createElement("div");
    document.body.replaceChildren(zone);
    const fin = ouvrirReserve(zone, r.m, r.api as unknown as Api, () => sous);
    return { ...r, zone, fin, viser: (e: Element | null) => (sous = e), unites };
  };
  const demarrer = (zone: HTMLElement, id: string) => evt("pointerdown", 10, 10, carteDe(zone, id).querySelector(".nom-unite")!);

  it("glisser_change_de_groupe", async () => {
    const { zone, api, viser, unites } = monterGlisse();
    demarrer(zone, "a");
    viser(zone.querySelector("[data-groupe='Groupe B']"));
    evt("pointermove", 40, 40);
    expect(document.querySelector(".fantome")).not.toBeNull();
    expect(carteDe(zone, "a").classList.contains("glisse")).toBe(true);
    expect(zone.querySelector("[data-groupe='Groupe B']")!.classList.contains("depot-fin")).toBe(true);
    evt("pointerup", 40, 40);
    await attendre();
    const attendu = deplacer(unites, "a", "Groupe B", null);
    expect(attendu.find(([id]) => id === "a")![1].groupe).toBe("Groupe B");
    expect(api.modifierUnite.mock.calls).toEqual(attendu);
    expect(document.querySelector(".fantome")).toBeNull();
  });

  it("glisser_avant_une_carte", async () => {
    const { zone, api, viser, unites } = monterGlisse();
    const c = carteDe(zone, "c");
    c.getBoundingClientRect = () => ({ left: 100, width: 100, top: 0, height: 50, right: 200, bottom: 50, x: 100, y: 0, toJSON: () => ({}) });
    demarrer(zone, "a");
    viser(c);
    evt("pointermove", 120, 10);
    expect(c.classList.contains("depot-avant")).toBe(true);
    evt("pointerup", 120, 10);
    await attendre();
    expect(api.modifierUnite.mock.calls).toEqual(deplacer(unites, "a", groupeDe(unites.c), "c"));
    expect(api.modifierUnite).toHaveBeenCalled();
  });

  it("glisser_apres_une_carte", async () => {
    const { zone, api, viser, unites } = monterGlisse();
    const c = carteDe(zone, "c");
    c.getBoundingClientRect = () => ({ left: 100, width: 100, top: 0, height: 50, right: 200, bottom: 50, x: 100, y: 0, toJSON: () => ({}) });
    demarrer(zone, "a");
    viser(c);
    evt("pointermove", 120, 40);
    expect(c.classList.contains("depot-apres")).toBe(true);
    evt("pointerup", 120, 40);
    await attendre();
    expect(api.modifierUnite.mock.calls).toEqual(deplacer(unites, "a", "Groupe B", "d"));
  });

  it("petit_mouvement_reste_un_clic", async () => {
    const { zone, api, viser } = monterGlisse();
    demarrer(zone, "a");
    viser(zone.querySelector("[data-groupe='Groupe B']"));
    evt("pointermove", 13, 10);
    expect(document.querySelector(".fantome")).toBeNull();
    evt("pointerup", 13, 10);
    await attendre();
    expect(api.modifierUnite).not.toHaveBeenCalled();
  });

  it("echap_annule_glisse", async () => {
    const { zone, api, viser } = monterGlisse();
    demarrer(zone, "a");
    viser(zone.querySelector("[data-groupe='Groupe B']"));
    evt("pointermove", 30, 10);
    expect(document.querySelector(".fantome")).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    evt("pointerup", 30, 10);
    await attendre();
    expect(api.modifierUnite).not.toHaveBeenCalled();
    expect(document.querySelector(".fantome")).toBeNull();
    expect(zone.querySelector(".glisse, .depot-fin")).toBeNull();
  });

  it("fantome_inerte_et_masque", () => {
    const { zone, viser } = monterGlisse();
    demarrer(zone, "a");
    viser(zone.querySelector("[data-groupe='Groupe B']"));
    evt("pointermove", 40, 40);
    const f = document.querySelector<HTMLElement>(".fantome")!;
    expect(f.getAttribute("aria-hidden")).toBe("true");
    expect(f.hasAttribute("inert") || (f as HTMLElement & { inert?: boolean }).inert === true).toBe(true);
    evt("pointerup", 40, 40);
  });

  it("pas_de_glisser_depuis_un_bouton", async () => {
    const { zone, api, viser } = monterGlisse();
    carteDe(zone, "a").querySelector<HTMLButtonElement>(".tete-ligne")!.click();
    evt("pointerdown", 10, 10, zone.querySelector("[data-bouger='1'][data-uid=a]")!);
    viser(zone.querySelector("[data-groupe='Groupe B']"));
    evt("pointermove", 40, 40);
    expect(document.querySelector(".fantome")).toBeNull();
    evt("pointerup", 40, 40);
    await attendre();
    expect(api.modifierUnite).not.toHaveBeenCalled();
  });

  it("clic_apres_glisser_ne_deplie_pas", () => {
    const { zone } = monterGlisse();
    demarrer(zone, "a");
    evt("pointermove", 40, 40);
    evt("pointerup", 40, 40);
    const t = carteDe(zone, "a").querySelector<HTMLButtonElement>(".tete-ligne")!;
    t.click(); // le navigateur envoie un clic au relâcher d'un glisser fini sur la même ligne
    expect(t.getAttribute("aria-expanded")).toBe("false");
    t.click(); // le clic suivant, lui, déplie
    expect(carteDe(zone, "a").querySelector(".tete-ligne")!.getAttribute("aria-expanded")).toBe("true");
  });

  it("fantome_sans_le_detail", () => {
    const { zone } = monterGlisse();
    carteDe(zone, "a").querySelector<HTMLButtonElement>(".tete-ligne")!.click();
    demarrer(zone, "a");
    evt("pointermove", 40, 40);
    const f = document.querySelector<HTMLElement>(".fantome")!;
    expect(f.querySelector(".detail-unite")).toBeNull();
    expect(f.textContent).toContain("A");
    evt("pointercancel", 40, 40);
  });

  it("pas_de_glisser_depuis_le_detail", () => {
    const { zone } = monterGlisse();
    carteDe(zone, "a").querySelector<HTMLButtonElement>(".tete-ligne")!.click();
    evt("pointerdown", 10, 10, carteDe(zone, "a").querySelector(".detail-unite")!);
    evt("pointermove", 40, 40);
    expect(document.querySelector(".fantome")).toBeNull();
    evt("pointerup", 40, 40);
  });

  it("tactile_seulement_par_la_poignee", () => {
    const { zone } = monterGlisse();
    const touche = (cible: Element) => {
      const e = new MouseEvent("pointerdown", { bubbles: true, cancelable: true, clientX: 10, clientY: 10, button: 0 });
      Object.defineProperty(e, "pointerType", { value: "touch" });
      cible.dispatchEvent(e);
    };
    touche(carteDe(zone, "a").querySelector(".nom-unite")!);
    evt("pointermove", 40, 40);
    expect(document.querySelector(".fantome")).toBeNull();
    touche(carteDe(zone, "a").querySelector(".poignee")!);
    evt("pointermove", 40, 40);
    expect(document.querySelector(".fantome")).not.toBeNull();
    evt("pointercancel", 40, 40);
    expect(document.querySelector(".fantome")).toBeNull();
  });

  it("notification_reportee_pendant_le_glisser", () => {
    const { zone, m, unites } = monterGlisse();
    demarrer(zone, "a");
    evt("pointermove", 40, 40);
    m.appliquerUnites(lot({ ...unites, e: unite({ nom: "Nouvelle", groupe: "Groupe B", ordre: 5 }) }, 2));
    expect(texte(zone)).not.toContain("Nouvelle");
    evt("pointercancel", 40, 40);
    expect(texte(zone)).toContain("Nouvelle");
  });

  it("lacher_sur_sa_carte_n_ecrit_rien", async () => {
    const { zone, api, viser } = monterGlisse();
    demarrer(zone, "a");
    viser(carteDe(zone, "a"));
    evt("pointermove", 30, 10);
    expect(zone.querySelector(".depot-fin, .depot-avant, .depot-apres")).toBeNull();
    evt("pointerup", 30, 10);
    await attendre();
    expect(api.modifierUnite).not.toHaveBeenCalled();
  });

  it("bouton_relache_hors_fenetre_annule", async () => {
    const { zone, api, viser } = monterGlisse();
    demarrer(zone, "a");
    viser(zone.querySelector("[data-groupe='Groupe B']"));
    evt("pointermove", 30, 10);
    document.dispatchEvent(new MouseEvent("pointermove", { bubbles: true, clientX: 40, clientY: 40, buttons: 0 }));
    expect(document.querySelector(".fantome")).toBeNull();
    evt("pointerup", 40, 40);
    await attendre();
    expect(api.modifierUnite).not.toHaveBeenCalled();
  });

  it("autre_pointeur_ignore", async () => {
    const { zone, api, viser } = monterGlisse();
    const avec = (type: string, id: number, cible: EventTarget) => {
      const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: type === "pointerdown" ? 10 : 40, clientY: type === "pointerdown" ? 10 : 40, button: 0, buttons: 1 });
      Object.defineProperty(e, "pointerId", { value: id });
      cible.dispatchEvent(e);
    };
    avec("pointerdown", 1, carteDe(zone, "a").querySelector(".nom-unite")!);
    viser(zone.querySelector("[data-groupe='Groupe B']"));
    avec("pointermove", 2, document);
    expect(document.querySelector(".fantome")).toBeNull();
    avec("pointermove", 1, document);
    avec("pointerup", 2, document);
    expect(document.querySelector(".fantome")).not.toBeNull();
    avec("pointerup", 1, document);
    await attendre();
    expect(api.modifierUnite).toHaveBeenCalled();
  });

  it("clic_simple_rend_au_relacher", () => {
    const { zone, m, unites } = monterGlisse();
    demarrer(zone, "a");
    m.appliquerUnites(lot({ ...unites, e: unite({ nom: "Nouvelle", groupe: "Groupe B", ordre: 5 }) }, 2));
    expect(texte(zone)).not.toContain("Nouvelle");
    evt("pointerup", 10, 10);
    expect(texte(zone)).toContain("Nouvelle");
  });

  it("nettoyage_retire_fantome_et_ecouteurs", () => {
    const { zone, fin, api } = monterGlisse();
    demarrer(zone, "a");
    evt("pointermove", 40, 40);
    fin();
    expect(document.querySelector(".fantome")).toBeNull();
    evt("pointerup", 40, 40);
    expect(api.modifierUnite).not.toHaveBeenCalled();
  });
});

describe("membres d'une unité", () => {
  const R = "r-mercure";
  const hermes = { nom: "Ordre d'Hermès", groupe: "Traditions", rang_nom: "Arété", rang_base: 3, sous_groupes: ["Bonisagus"], places: { "": { "3": 2 } }, alias: [], a_part: [], ordre: 0 };
  const occ = (o: Partial<Occupant>): Occupant => ({ force: "hermes", sous_groupe: "Bonisagus", rang: 3, nom: "", nature: "redempteur", role: "", cabale: "Mercure", note: "", ...o });
  const camp = (occupants: Record<string, Occupant>) => campagne({ date_jeu: "2019-04-20", forces: { hermes }, occupants });
  const cinq = () => camp({
    a: occ({ nom: "Orenzio Frazzini", role: "Meneur", note: "PNJ/Orenzio.md" }),
    ...Object.fromEntries(["b", "c", "d", "e"].map((k) => [k, occ({})])),
  });
  const monterMembres = (c: Campagne, unites: Record<string, Unite>) => {
    const m = new Magasin();
    m.appliquer(c);
    m.appliquerUnites(lot(unites));
    m.appliquerCarte(carte());
    const nav = { aller: vi.fn() };
    const zone = document.createElement("div");
    document.body.replaceChildren(zone);
    const fin = ouvrirReserve(zone, m, {} as unknown as Api, () => null, nav);
    deplier(zone, R);
    return { zone, nav, fin, m };
  };
  const mercure = () => ({ [R]: unite({ nom: "Rédempteurs de Mercure", groupe: "Rédempteurs" }) });

  it("membres de Mercure", () => {
    const { zone, fin, m } = monterMembres(cinq(), mercure());
    expect(zone.querySelector(".liste-membres")).toBeNull();
    const b = [...zone.querySelectorAll("button")].find((x) => x.textContent?.startsWith("Membres"))!;
    expect(b.textContent).toBe("Membres (5)");
    b.click();
    const t = texte(zone.querySelector(".liste-membres")!);
    expect(t).toContain("Orenzio Frazzini");
    expect(t).toContain("Meneur");
    expect(t).toContain("Ordre d'Hermès · Bonisagus");
    expect(t).toContain("Arété 3");
    expect(t).toContain("fiche ↗");
    expect(t.match(/sans nom/g)).toHaveLength(4);
    // l'état survit à un rendu : une nouvelle version des unités relance le rendu
    m.appliquerUnites(lot(mercure(), 2));
    expect(zone.querySelector(".liste-membres")).not.toBeNull();
    fin();
  });

  it("ouvrir la liste des membres la fait apparaître", () => {
    document.documentElement.dataset.animation = "complete";
    const { zone, fin } = monterMembres(cinq(), mercure());
    zone.querySelector<HTMLButtonElement>("[data-membres]")!.click();
    expect(zone.querySelector(".liste-membres")!.classList.contains("u-apparait")).toBe(true);
    fin();
  });

  it("pas de bouton sans correspondance", () => {
    const { zone, fin } = monterMembres(cinq(), { [R]: unite({ nom: "Les rats de Madame DeFarge" }) });
    expect(zone.querySelector(".bloc-membres")).toBeNull();
    expect(zone.textContent).not.toContain("Membres (");
    fin();
  });

  it("ouvrir dans Forces", () => {
    const { zone, nav, fin } = monterMembres(cinq(), mercure());
    bouton(zone, "Ouvrir dans Forces").click();
    expect(nav.aller).toHaveBeenCalledWith("forces", { cabale: "Mercure" });
    fin();
  });

  it("fiche ↗ ouvre aussi Forces", () => {
    const { zone, nav, fin } = monterMembres(cinq(), mercure());
    bouton(zone, "Membres (5)").click();
    bouton(zone, "fiche ↗").click();
    expect(nav.aller).toHaveBeenCalledWith("forces", { cabale: "Mercure" });
    fin();
  });

  it("nom de membre échappé", () => {
    const { zone, fin } = monterMembres(camp({ a: occ({ nom: "<b>Gras</b>" }) }), mercure());
    bouton(zone, "Membres (1)").click();
    expect(zone.querySelector(".liste-membres b")).toBeNull();
    expect(zone.querySelector(".nom-membre")!.textContent).toBe("<b>Gras</b>");
    fin();
  });

  it("état déplié gardé après mise à jour du magasin", () => {
    const { zone, m, fin } = monterMembres(cinq(), mercure());
    bouton(zone, "Membres (5)").click();
    m.appliquerUnites(lot(mercure(), 2));
    expect(zone.querySelector(".liste-membres")).not.toBeNull();
    fin();
  });
});

describe("Échap et Orbite", () => {
  const evt = (type: string, x: number, y: number, cible: EventTarget = document) =>
    cible.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: type === "pointerup" ? 0 : 1 }));
  const echap = () => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  const monterOrbite = () => {
    const m = new Magasin();
    m.appliquer(campagne({ date_jeu: "2019-04-20" }));
    m.appliquerUnites(lot(DEUX_GROUPES()));
    m.appliquerCarte(carte());
    const api = { modifierUnite: vi.fn(async () => lot(DEUX_GROUPES())), supprimerUnite: vi.fn(), ecrireEtat: vi.fn() };
    const racine = document.createElement("div");
    document.body.replaceChildren(racine);
    const resume = () => ({ lignes: ["Essai"], chiffres: "" });
    const o = new Orbite(racine, [{ id: "reserve", titre: "Unités", resume, ouvrir: (z, mag) => ouvrirReserve(z, mag, api as unknown as Api, () => null) }], m);
    o.ouvrir("reserve");
    return { o, api };
  };

  it("echap_pendant_glisser_garde_la_reserve", async () => {
    const { o, api } = monterOrbite();
    const c = document.querySelector<HTMLElement>(".uligne[data-uid=a]")!;
    evt("pointerdown", 10, 10, c.querySelector(".nom-unite")!);
    evt("pointermove", 30, 10);
    expect(document.querySelector(".fantome")).not.toBeNull();
    echap();
    expect(o.actif).toBe("reserve");
    evt("pointerup", 30, 10);
    await attendre();
    expect(api.modifierUnite).not.toHaveBeenCalled();
    expect(document.querySelector(".fantome")).toBeNull();
    o.detruire();
  });

  it("echap_sans_glisser_revient_a_l_accueil", () => {
    const { o } = monterOrbite();
    echap();
    expect(o.actif).toBeNull();
    o.detruire();
  });
});

describe("animations de l'onglet Unités", () => {
  const ENGAGEE = () => ({ a: unite({ nom: "A", statut: "engage" as const, mission: "Montclar" }), b: unite({ nom: "B" }) });
  const avecSuivi = (s: MissionSuivie, version = 2) => {
    const r = monter(ENGAGEE());
    r.m.appliquerMissions(lotMissions({ a: s }, version));
    return r;
  };
  const majMissions = (m: Magasin, s: MissionSuivie, version: number) => m.appliquerMissions(lotMissions({ a: s }, version));
  const marques = (zone: HTMLElement) => zone.querySelectorAll(".u-apparait, .u-nouveau, .u-bat, .eclat").length;

  it("déplier fait apparaître le détail, pas au rendu suivant", () => {
    document.documentElement.dataset.animation = "complete";
    const { m, zone } = monter(ENGAGEE());
    deplier(zone, "a");
    expect(ligne(zone, "a").querySelector(".detail-unite")!.classList.contains("u-apparait")).toBe(true);
    m.appliquerUnites(lot(ENGAGEE(), 2));
    expect(ligne(zone, "a").querySelector(".detail-unite")!.classList.contains("u-apparait")).toBe(false);
  });

  it("un jet noté arrive surligné, sa jauge part de l'ancienne valeur", () => {
    document.documentElement.dataset.animation = "complete";
    const { m, zone } = avecSuivi(suivi({ jets: [jet(2)] }));
    deplier(zone, "a");
    majMissions(m, suivi({ jets: [jet(2), jet(4)] }), 3);
    const lignes = ligne(zone, "a").querySelectorAll("tbody tr");
    expect(lignes[0].classList.contains("u-nouveau")).toBe(false);
    expect(lignes[1].classList.contains("u-nouveau")).toBe(true);
    expect(ligne(zone, "a").querySelector<HTMLElement>(".jauge-mission i")!.style.width).toBe("50%");
    expect(ligne(zone, "a").querySelector(".score-mission")!.classList.contains("eclat")).toBe(true);
    expect(ligne(zone, "a").querySelector(".avancement")!.classList.contains("eclat")).toBe(true);
  });

  it("l'objectif tout juste atteint fait battre le bloc mission", () => {
    document.documentElement.dataset.animation = "complete";
    const { m, zone } = avecSuivi(suivi({ objectif: 3, jets: [jet(2)] }));
    deplier(zone, "a");
    expect(zone.querySelector(".u-bat")).toBeNull();
    majMissions(m, suivi({ objectif: 3, jets: [jet(2), jet(1)] }), 3);
    expect(ligne(zone, "a").querySelector(".bloc-mission")!.classList.contains("u-bat")).toBe(true);
    majMissions(m, suivi({ objectif: 3, jets: [jet(2), jet(1)], titre: "Autre" }), 4);
    expect(ligne(zone, "a").querySelector(".bloc-mission")!.classList.contains("u-bat")).toBe(false);
  });

  it("un statut qui change fait battre sa pastille", () => {
    document.documentElement.dataset.animation = "complete";
    const { m, zone } = monter(ENGAGEE());
    m.appliquerUnites(lot({ ...ENGAGEE(), b: unite({ nom: "B", statut: "blesse" }) }, 2));
    expect(ligne(zone, "b").querySelector(".statut")!.classList.contains("u-bat")).toBe(true);
    expect(ligne(zone, "a").querySelector(".statut")!.classList.contains("u-bat")).toBe(false);
  });

  it("les premières lignes portent leur rang pour la cascade d'ouverture", () => {
    const { zone } = monter(ENGAGEE());
    expect(ligne(zone, "a").style.getPropertyValue("--i")).toBe("0");
    expect(ligne(zone, "b").style.getPropertyValue("--i")).toBe("1");
  });

  it("en niveau légère, pas de surlignage ni de battement, mais le détail apparaît", () => {
    document.documentElement.dataset.animation = "legere";
    const { m, zone } = avecSuivi(suivi({ objectif: 3, jets: [jet(2)] }));
    deplier(zone, "a");
    expect(ligne(zone, "a").querySelector(".detail-unite")!.classList.contains("u-apparait")).toBe(true);
    majMissions(m, suivi({ objectif: 3, jets: [jet(2), jet(1)] }), 3);
    expect(zone.querySelectorAll(".u-nouveau, .u-bat, .eclat").length).toBe(0);
  });

  it("en niveau aucune, aucune classe d'animation n'est posée", () => {
    document.documentElement.dataset.animation = "aucune";
    const { m, zone } = avecSuivi(suivi({ objectif: 3, jets: [jet(2)] }));
    deplier(zone, "a");
    majMissions(m, suivi({ objectif: 3, jets: [jet(2), jet(1)] }), 3);
    m.appliquerUnites(lot({ ...ENGAGEE(), b: unite({ nom: "B", statut: "blesse" }) }, 2));
    expect(marques(zone)).toBe(0);
    expect(ligne(zone, "a").querySelector<HTMLElement>(".jauge-mission i")!.style.width).toBe("100%");
    delete document.documentElement.dataset.animation;
  });
});

describe("résidence et insigne", () => {
  const lieux = () => carte({ lieux: {
    l2: lieu({ nom: "Zénith", pj: true }), l1: lieu({ nom: "Atelier", pj: false }), l3: lieu({ nom: "Beffroi", pj: true }),
  } });
  const trois = () => ({ a: unite({ nom: "A", insigne: "e01", residence: "l3" }), b: unite({ nom: "B", insigne: "e02" }), c: unite({ nom: "C", insigne: "p1" }) });
  const grille = (zone: HTMLElement) => zone.querySelector<HTMLElement>(".grille-insignes");
  const case_ = (zone: HTMLElement, id: string) => grille(zone)!.querySelector<HTMLButtonElement>(`[data-insigne="${id}"]`)!;

  it("liste des résidences : Aucune d'abord, triée par nom, lieux cachés marqués", () => {
    const { zone } = monter(trois(), undefined, lieux());
    deplier(zone, "b");
    const sel = parLabel<HTMLSelectElement>(zone, "Résidence de B");
    expect([...sel.options].map((o) => o.textContent)).toEqual(["Aucune", "Atelier (caché)", "Beffroi", "Zénith"]);
    expect(sel.value).toBe("");
  });

  it("changer la résidence l'écrit", async () => {
    const { zone, api } = monter(trois(), undefined, lieux());
    deplier(zone, "a");
    choisir(parLabel<HTMLSelectElement>(zone, "Résidence de A"), "l2");
    await attendre();
    expect(api.modifierUnite).toHaveBeenCalledWith("a", { residence: "l2" });
    choisir(parLabel<HTMLSelectElement>(zone, "Résidence de A"), "");
    await attendre();
    expect(api.modifierUnite).toHaveBeenLastCalledWith("a", { residence: "" });
  });

  it("une résidence disparue de la carte reste affichée", () => {
    const { zone } = monter({ a: unite({ nom: "A", residence: "lx" }) }, undefined, lieux());
    deplier(zone, "a");
    const sel = parLabel<HTMLSelectElement>(zone, "Résidence de A");
    expect(sel.value).toBe("lx");
    expect(sel.selectedOptions[0].textContent).toBe("lieu introuvable");
  });

  it("la grille s'ouvre sur l'insigne : planètes libres, écussons d'autrui grisés", () => {
    const { zone } = monter(trois(), undefined, lieux());
    deplier(zone, "a");
    expect(grille(zone)).toBeNull();
    parLabel<HTMLButtonElement>(zone, "Changer l'insigne de A").click();
    expect(grille(zone)!.querySelectorAll("button[data-insigne]")).toHaveLength(39);
    expect(case_(zone, "e01").getAttribute("aria-pressed")).toBe("true");
    expect(case_(zone, "e01").disabled).toBe(false);
    expect(case_(zone, "e02").disabled).toBe(true);
    expect(case_(zone, "e03").disabled).toBe(false);
    expect(case_(zone, "p1").disabled).toBe(false); // planète portée par C : toujours choisissable
    expect(case_(zone, "p3").getAttribute("aria-label")).toBe("Terre");
  });

  it("la grille apparaît à l'ouverture seulement", () => {
    document.documentElement.dataset.animation = "complete";
    const { m, zone } = monter(trois(), undefined, lieux());
    deplier(zone, "a");
    parLabel<HTMLButtonElement>(zone, "Changer l'insigne de A").click();
    expect(grille(zone)!.classList.contains("u-apparait")).toBe(true);
    m.appliquerUnites(lot(trois(), 2));
    expect(grille(zone)!.classList.contains("u-apparait")).toBe(false);
  });

  it("choisir un insigne l'écrit et referme la grille", async () => {
    const { zone, api } = monter(trois(), undefined, lieux());
    deplier(zone, "a");
    parLabel<HTMLButtonElement>(zone, "Changer l'insigne de A").click();
    case_(zone, "e07").click();
    await attendre();
    expect(api.modifierUnite).toHaveBeenCalledWith("a", { insigne: "e07" });
    expect(grille(zone)).toBeNull();
  });

  it("un écusson pris n'écrit rien", async () => {
    const { zone, api } = monter(trois(), undefined, lieux());
    deplier(zone, "a");
    parLabel<HTMLButtonElement>(zone, "Changer l'insigne de A").click();
    case_(zone, "e02").click();
    await attendre();
    expect(api.modifierUnite).not.toHaveBeenCalled();
  });

  it("refus du serveur affiché", async () => {
    const { zone, api } = monter(trois(), undefined, lieux());
    api.modifierUnite.mockRejectedValueOnce(new ErreurServeur(400, "insigne : l'écusson e07 est déjà porté par une autre unité"));
    deplier(zone, "a");
    parLabel<HTMLButtonElement>(zone, "Changer l'insigne de A").click();
    case_(zone, "e07").click();
    await attendre();
    expect(zone.querySelector("[role=alert]")!.textContent).toContain("déjà porté");
  });

  it("Échap referme la grille sans quitter le plan, et sans rien écrire", async () => {
    const m = new Magasin();
    m.appliquer(campagne({ date_jeu: "2019-04-20" }));
    m.appliquerUnites(lot(trois()));
    m.appliquerCarte(lieux());
    const api = { modifierUnite: vi.fn(async () => lot(trois())), supprimerUnite: vi.fn(), ecrireEtat: vi.fn() };
    const racine = document.createElement("div");
    document.body.replaceChildren(racine);
    const o = new Orbite(racine, [{ id: "reserve", titre: "Unités", resume: () => ({ lignes: [""], chiffres: "" }),
      ouvrir: (z, mag) => ouvrirReserve(z, mag, api as unknown as Api, () => null) }], m);
    o.ouvrir("reserve");
    const z = document.querySelector<HTMLElement>(".reserve")!.parentElement!;
    deplier(z, "a");
    parLabel<HTMLButtonElement>(z, "Changer l'insigne de A").click();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    expect(grille(z)).toBeNull();
    expect(o.actif).toBe("reserve");
    expect(document.activeElement).toBe(parLabel(z, "Changer l'insigne de A"));
    await attendre();
    expect(api.modifierUnite).not.toHaveBeenCalled();
    o.detruire();
  });
});
