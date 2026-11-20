import { describe, expect, it, vi } from "vitest";
import { ErreurServeur, type Api } from "../api";
import { campagne, carte, crise, lieu, unite } from "../domaine/essai";
import { Magasin } from "../magasin";
import type { Campagne, Carte, Unite, Unites } from "../types";
import { ouvrirReserve } from "./reserve";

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
