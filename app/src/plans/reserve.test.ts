import { describe, expect, it, vi } from "vitest";
import { ErreurServeur, type Api } from "../api";
import { campagne, carte, crise, lieu, unite } from "../domaine/essai";
import { deplacer, groupeDe } from "../domaine/reserve";
import { Magasin } from "../magasin";
import { Orbite } from "../orbite/orbite";
import type { Campagne, Carte, Unite, Unites } from "../types";
import { ouvrirReserve } from "./reserve";

const DEUX_GROUPES = (): Record<string, Unite> => ({
  a: unite({ nom: "A", groupe: "Groupe A", ordre: 1 }), b: unite({ nom: "B", groupe: "Groupe A", ordre: 2 }),
  c: unite({ nom: "C", groupe: "Groupe B", ordre: 3 }), d: unite({ nom: "D", groupe: "Groupe B", ordre: 4 }),
});

const lot = (unites: Record<string, Unite>, version = 1): Unites => ({ version, unites, date_jeu: "2019-04-20" });

function monter(unites: Record<string, Unite>, c: Campagne = campagne({ date_jeu: "2019-04-20" }), k: Carte = carte()) {
  const m = new Magasin();
  m.appliquer(c);
  m.appliquerUnites(lot(unites));
  m.appliquerCarte(k);
  const api = {
    modifierUnite: vi.fn(async () => lot(unites)),
    supprimerUnite: vi.fn(async () => lot(unites)),
    ecrireEtat: vi.fn(async () => c),
  };
  const zone = document.createElement("div");
  document.body.replaceChildren(zone);
  const fin = ouvrirReserve(zone, m, api as unknown as Api);
  return { m, api, zone, fin };
}

const attendre = () => new Promise((r) => setTimeout(r, 0));
const texte = (zone: HTMLElement) => zone.textContent!.replace(/\s+/g, " ");
const bouton = (zone: HTMLElement, t: string) => [...zone.querySelectorAll("button")].find((b) => b.textContent?.trim() === t)!;
const parLabel = <T extends Element>(zone: HTMLElement, l: string) => zone.querySelector<T>(`[aria-label="${l}"]`)!;
const choisir = (s: HTMLSelectElement, v: string) => {
  s.value = v;
  s.dispatchEvent(new Event("change", { bubbles: true }));
};

describe("plan Réserve", () => {
  it("compteurs", () => {
    const { zone } = monter({
      a: unite({ nom: "A", membres: 3 }), b: unite({ nom: "B", membres: 2 }),
      c: unite({ nom: "C", statut: "engage", retour: "2019-06-01" }), d: unite({ nom: "D", statut: "vide" }),
    });
    const t = texte(zone);
    expect(t).toContain("Unités disponibles 2");
    expect(t).toContain("Mages disponibles 5");
    expect(t).toContain("Engagées 1");
    expect(t).toContain("Rangs vides 1");
  });

  it("retour_passe_rend_disponible", () => {
    const { zone } = monter({ a: unite({ nom: "A", statut: "engage", retour: "2019-04-19" }) });
    const t = texte(zone);
    expect(t).toContain("Disponible");
    expect(t).toContain("Revenue le 19 avril 2019");
  });

  it("engager_depuis_crise", async () => {
    const c = campagne({ date_jeu: "2019-04-20", crises: { c1: crise({ date: "2019-05-01", menaces: [{ t: "Menace d'essai", front: "fa", force: 2 }] }) } });
    const { zone, api } = monter({ a: unite({ nom: "A", force: 1 }) }, c);
    const s = zone.querySelector<HTMLSelectElement>("select[data-crise]")!;
    expect([...s.options].map((o) => o.textContent)).toContain("Engager une unité…");
    choisir(s, "a");
    await attendre();
    expect(api.modifierUnite).toHaveBeenCalledWith("a", { statut: "engage", affectation: { crise: "c1", menace: 0 }, mission: "Menace d'essai", retour: "2019-05-15" });
    expect(api.ecrireEtat).toHaveBeenCalledWith({ dernier: { front: "fa", texte: "A engagée : Menace d'essai", date: "2019-04-20" } });
  });

  it("couverture et retrait", async () => {
    const c = campagne({ date_jeu: "2019-04-20", crises: { c1: crise({ date: "2019-04-20", menaces: [{ t: "Menace", front: "", force: 3 }] }) } });
    const { zone, api } = monter({ a: unite({ nom: "A", force: 1, statut: "engage", affectation: { crise: "c1", menace: 0 }, retour: "2019-05-01" }) }, c);
    expect(texte(zone)).toContain("Cette nuit");
    expect(texte(zone)).toContain("Insuffisant");
    parLabel<HTMLButtonElement>(zone, "Retirer A").click();
    await attendre();
    expect(api.modifierUnite).toHaveBeenCalledWith("a", { statut: "disponible", affectation: null, mission: "", retour: "" });
  });

  it("statut_vide", async () => {
    const { zone, api } = monter({ a: unite({ nom: "A", membres: 3, force: 2 }) });
    choisir(parLabel<HTMLSelectElement>(zone, "Statut de A"), "vide");
    await attendre();
    const patch = (api.modifierUnite.mock.calls[0] as unknown as [string, Partial<Unite>])[1];
    expect(patch).toMatchObject({ statut: "vide", membres: 0, force: 0 });
  });

  it("perdue note le dernier événement", async () => {
    const { zone, api } = monter({ a: unite({ nom: "A" }) });
    choisir(parLabel<HTMLSelectElement>(zone, "Statut de A"), "perdu");
    await attendre();
    expect(api.ecrireEtat).toHaveBeenCalledWith({ dernier: { front: "", texte: "A : unité perdue", date: "2019-04-20" } });
  });

  it("fleche_clavier", async () => {
    const { zone, api } = monter({
      a: unite({ nom: "A", groupe: "Groupe A", ordre: 1 }), b: unite({ nom: "B", groupe: "Groupe A", ordre: 2 }), c: unite({ nom: "C", groupe: "Groupe A", ordre: 3 }),
    });
    parLabel<HTMLButtonElement>(zone, "Avancer B d'une place").click();
    await attendre();
    expect(api.modifierUnite.mock.calls).toEqual([["b", { ordre: 1 }], ["a", { ordre: 2 }]]);
  });

  it("changer de groupe", async () => {
    const { zone, api } = monter({ a: unite({ nom: "A", groupe: "Groupe A", ordre: 1 }), b: unite({ nom: "B", groupe: "Groupe B", ordre: 2 }) });
    choisir(parLabel<HTMLSelectElement>(zone, "Groupe de A"), "Groupe B");
    await attendre();
    expect(api.modifierUnite).toHaveBeenCalledWith("a", { ordre: 2, groupe: "Groupe B" });
  });

  it("deployer_lieu_revele_seulement", async () => {
    const k = carte({ lieux: { l1: lieu({ nom: "Lieu visible", pj: true }), l2: lieu({ nom: "Lieu caché", pj: false }) } });
    const { zone, api } = monter({ a: unite({ nom: "A" }), g: unite({ nom: "G", statut: "absent" }) }, undefined, k);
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
    expect(texte(zone)).toContain("Sur la carte : Lieu visible");
    expect(texte(zone)).toContain("Résidence : Lieu visible");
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
    expect(api.ecrireEtat).toHaveBeenCalledWith({ dernier: { front: "", texte: "Nouvelle unité dans la Réserve : Nouvelle unité", date: "2019-04-20" } });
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
    bouton(zone, "Supprimer").click();
    await attendre();
    expect(api.supprimerUnite).not.toHaveBeenCalled();
    bouton(zone, "Confirmer la suppression").click();
    await attendre();
    expect(api.supprimerUnite).toHaveBeenCalledWith("a");
    expect(api.ecrireEtat).toHaveBeenCalledWith({ dernier: { front: "", texte: "A : unité retirée de la Réserve", date: "2019-04-20" } });
  });

  it("note_en_cours_preservee", async () => {
    const { m, zone, api } = monter({ a: unite({ nom: "A", statut: "engage", retour: "2019-06-01" }) });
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
    const c = campagne({ date_jeu: "2019-04-20", crises: { c1: crise({ date: "2019-04-20", menaces: [{ t: "Menace", front: "", force: 3 }] }) } });
    const u = { a: unite({ nom: "A", force: 1, statut: "engage", affectation: { crise: "c1", menace: 0 }, retour: "2019-05-01" }) };
    const { m, zone, api } = monter(u, c);
    const t = zone.querySelector<HTMLTextAreaElement>("textarea[data-mission]")!;
    t.focus();
    t.value = "en route";
    t.dispatchEvent(new Event("input", { bubbles: true }));
    m.appliquerUnites(lot({ ...u, z: unite({ nom: "Zèbre" }) }, 2));
    const retirer = parLabel<HTMLButtonElement>(zone, "Retirer A");
    t.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: retirer }));
    await attendre();
    expect(retirer.isConnected).toBe(true);
    retirer.click();
    await attendre();
    expect(api.modifierUnite).toHaveBeenCalledWith("a", { statut: "disponible", affectation: null, mission: "", retour: "" });
  });

  it("saisie_refusee_gardee", async () => {
    const u = { a: unite({ nom: "A", statut: "engage", retour: "2019-06-01" }) };
    const { m, zone, api } = monter(u);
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
    bouton(zone, "Modifier").click();
    zone.querySelector<HTMLSelectElement>("[data-champ=statut]")!.value = "perdu";
    bouton(zone, "Enregistrer l'unité").click();
    await attendre();
    expect(api.ecrireEtat).toHaveBeenCalledWith({ dernier: { front: "", texte: "A : unité perdue", date: "2019-04-20" } });
  });

  it("saisie_abandonnee_oubliee", () => {
    const { m, zone } = monter({ a: unite({ nom: "A", statut: "engage", retour: "2019-06-01", mission: "origine" }) });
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
    api.modifierUnite.mockRejectedValueOnce(new ErreurServeur(400, "statut : valeur refusée"));
    choisir(parLabel<HTMLSelectElement>(zone, "Statut de A"), "engage");
    await attendre();
    expect(zone.querySelector("[role=alert]")!.textContent).toContain("statut : valeur refusée");
  });

  it("visibilite_annoncee", () => {
    const { zone } = monter({ a: unite({ nom: "A" }) });
    expect(texte(zone)).toContain("Les joueurs voient ces fiches dans Foundry, notes et mission comprises.");
  });
});

describe("glisser-déposer", () => {
  const evt = (type: string, x: number, y: number, cible: EventTarget = document) => {
    const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0, buttons: type === "pointerup" ? 0 : 1 });
    cible.dispatchEvent(e);
  };
  const carteDe = (zone: HTMLElement, id: string) => zone.querySelector<HTMLElement>(`.ucarte[data-uid=${id}]`)!;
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
    evt("pointermove", 120, 20);
    expect(c.classList.contains("depot-avant")).toBe(true);
    evt("pointerup", 120, 20);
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
    evt("pointermove", 190, 20);
    expect(c.classList.contains("depot-apres")).toBe(true);
    evt("pointerup", 190, 20);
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
    evt("pointerdown", 10, 10, zone.querySelector("[data-bouger='1'][data-uid=a]")!);
    viser(zone.querySelector("[data-groupe='Groupe B']"));
    evt("pointermove", 40, 40);
    expect(document.querySelector(".fantome")).toBeNull();
    evt("pointerup", 40, 40);
    await attendre();
    expect(api.modifierUnite).not.toHaveBeenCalled();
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
    const o = new Orbite(racine, [{ id: "reserve", titre: "Réserve", resume, ouvrir: (z, mag) => ouvrirReserve(z, mag, api as unknown as Api, () => null) }], m);
    o.ouvrir("reserve");
    return { o, api };
  };

  it("echap_pendant_glisser_garde_la_reserve", async () => {
    const { o, api } = monterOrbite();
    const c = document.querySelector<HTMLElement>(".ucarte[data-uid=a]")!;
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
