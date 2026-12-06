import { describe, expect, it, vi } from "vitest";
import type { Api } from "../api";
import { campagne, crise, unite } from "../domaine/essai";
import { Magasin } from "../magasin";
import { PLANS } from "../plans";
import type { Campagne, Unite, Unites } from "../types";
import { ouvrirCrises } from "./crises";

const lot = (unites: Record<string, Unite>, version = 1): Unites => ({ version, unites, date_jeu: "2019-04-20" });

function monter(unites: Record<string, Unite>, c: Campagne = campagne({ date_jeu: "2019-04-20" })) {
  const m = new Magasin();
  m.appliquer(c);
  m.appliquerUnites(lot(unites));
  const api = {
    modifierUnite: vi.fn(async () => lot(unites)),
    ecrireEtat: vi.fn(async () => c),
  };
  const zone = document.createElement("div");
  document.body.replaceChildren(zone);
  const fin = ouvrirCrises(zone, m, api as unknown as Api);
  return { m, api, zone, fin };
}

const attendre = () => new Promise((r) => setTimeout(r, 0));
const texte = (zone: HTMLElement) => zone.textContent!.replace(/\s+/g, " ");
const parLabel = <T extends Element>(zone: HTMLElement, l: string) => zone.querySelector<T>(`[aria-label="${l}"]`)!;
const choisir = (s: HTMLSelectElement, v: string) => {
  s.value = v;
  s.dispatchEvent(new Event("change", { bubbles: true }));
};

describe("plan Crises : mission suivie", () => {
  it("une unité engagée au retour passé, avec suivi, n'est pas proposée", () => {
    const c = campagne({ date_jeu: "2019-04-20", crises: { c1: crise({ date: "2019-05-01", menaces: [{ t: "Menace d'essai", front: "fa", force: 2 }] }) } });
    const { zone, m } = monter({ a: unite({ nom: "Unité Alpha", force: 1, statut: "engage", retour: "2019-04-19" }) }, c);
    expect(zone.querySelector("select")?.textContent ?? "").toContain("Unité Alpha");
    m.missions = { version: 1, missions: { a: { en_cours: { titre: "T", difficulte: 7, objectif: 5, debut: "2019-04-10", jets: [] }, historique: [] } } };
    m.appliquer(campagne({ ...c, version: c.version + 1 }));
    expect(zone.querySelector("select")?.textContent ?? "").not.toContain("Unité Alpha");
  });
});

describe("plan Crises : missions seules", () => {
  it("se redessine quand seule la version des missions change", () => {
    const c = campagne({ date_jeu: "2019-04-20", crises: { c1: crise({ date: "2019-05-01", menaces: [{ t: "Menace d'essai", front: "fa", force: 2 }] }) } });
    const { zone, m } = monter({ a: unite({ nom: "Unité Alpha", force: 1, statut: "engage", retour: "2019-04-19" }) }, c);
    expect(zone.querySelector("select")?.textContent ?? "").toContain("Unité Alpha");
    m.appliquerMissions({ version: 1, missions: { a: { en_cours: { titre: "T", difficulte: 7, objectif: 5, debut: "2019-04-10", jets: [] }, historique: [] } } });
    expect(zone.querySelector("select")?.textContent ?? "").not.toContain("Unité Alpha");
  });
});

describe("plan Crises", () => {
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

  it("crises_sans_unites", () => {
    const m = new Magasin();
    m.appliquer(campagne({ date_jeu: "2019-04-20", crises: { c1: crise() } }));
    const zone = document.createElement("div");
    document.body.replaceChildren(zone);
    expect(() => ouvrirCrises(zone, m, {} as unknown as Api)).not.toThrow();
    expect(texte(zone)).toContain("En attente du serveur");
  });

  it("rendu_conserve_le_focus", () => {
    const c = campagne({ date_jeu: "2019-04-20", crises: { c1: crise({ date: "2019-05-01", menaces: [{ t: "Menace", front: "", force: 2 }] }) } });
    const u = { a: unite({ nom: "A", force: 1 }) };
    const { m, zone } = monter(u, c);
    const s = zone.querySelector<HTMLSelectElement>("select[data-crise]")!;
    s.focus();
    m.appliquerUnites(lot({ ...u, b: unite({ nom: "B" }) }, 2));
    const apres = zone.querySelector<HTMLSelectElement>("select[data-crise]")!;
    expect(document.activeElement).toBe(apres);
    expect(texte(zone)).toContain("B (puissance 0)");
  });

  it("plan_crises_en_septieme_position", () => {
    expect(PLANS.findIndex((p) => p.id === "crises")).toBe(6);
    expect(PLANS.findIndex((p) => p.id === "vault")).toBe(5);
  });
});
