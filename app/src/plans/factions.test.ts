import { describe, expect, it, vi } from "vitest";
import { ErreurServeur, type Api } from "../api";
import { campagne, direction } from "../domaine/essai";
import { Magasin } from "../magasin";
import type { Campagne, Direction } from "../types";
import { ouvrirFactions } from "./factions";

function monter(directions: Record<string, Direction>) {
  const m = new Magasin();
  const c: Campagne = campagne({ date_jeu: "2019-04-20", directions });
  m.appliquer(c);
  const api = {
    ecrireDocument: vi.fn(async () => c),
    ecrireEtat: vi.fn(async () => c),
  };
  const zone = document.createElement("div");
  document.body.replaceChildren(zone);
  const fin = ouvrirFactions(zone, m, api as unknown as Api);
  return { m, api, zone, fin, c };
}

const attendre = () => new Promise((r) => setTimeout(r, 0));
const texte = (zone: HTMLElement) => zone.textContent!.replace(/\s+/g, " ");
const parLabel = <T extends Element>(zone: HTMLElement, l: string) => zone.querySelector<T>(`[aria-label="${l}"]`)!;
const choisir = (s: HTMLSelectElement, v: string) => {
  s.value = v;
  s.dispatchEvent(new Event("change", { bubbles: true }));
};
const avecVersion = (c: Campagne, directions: Record<string, Direction>, version: number): Campagne => ({ ...c, version, directions });

const trois = () => ({
  a: direction({ nom: "Alpha", attitude: 1, tendance: "avancee", ordre: 1 }),
  b: direction({ nom: "Bêta", attitude: 2, tendance: "avancee", ordre: 2 }),
  c: direction({ nom: "Gamma", attitude: -1, tendance: "repli", ordre: 3 }),
});

describe("plan Factions", () => {
  it("equilibre_affiche", () => {
    const { zone } = monter(trois());
    expect(texte(zone)).toContain("Sur 3 Traditions, 2 soutiennent le Conseil");
    expect(zone.querySelector("[role=img][aria-label*='Avancée : 2']")).not.toBeNull();
  });

  it("factions_sans_tradition", () => {
    const { zone } = monter({ x: direction({ nom: "Delta", groupe: "Autres", ordre: 1 }) });
    expect(texte(zone)).toContain("Aucune Tradition dans les données.");
    expect(texte(zone)).not.toContain("Sur 0");
  });

  it("changer_attitude", async () => {
    const d = trois();
    const { zone, api } = monter(d);
    choisir(parLabel<HTMLSelectElement>(zone, "Attitude de Alpha"), "2");
    await attendre();
    expect(api.ecrireDocument).toHaveBeenCalledWith("directions", "a", { ...d.a, attitude: 2 });
    expect(api.ecrireEtat).toHaveBeenCalledWith({ dernier: { front: "", texte: "Alpha : attitude allié", date: "2019-04-20" } });
  });

  it("changer_tendance", async () => {
    const d = trois();
    const { zone, api } = monter(d);
    choisir(parLabel<HTMLSelectElement>(zone, "Tendance de Alpha"), "offensive");
    await attendre();
    expect(api.ecrireDocument).toHaveBeenCalledWith("directions", "a", { ...d.a, tendance: "offensive" });
    expect(api.ecrireEtat).toHaveBeenCalledWith({ dernier: { front: "", texte: "Alpha : tendance offensive", date: "2019-04-20" } });
  });

  it("notes_sans_dernier", async () => {
    const d = trois();
    const { zone, api } = monter(d);
    const t = parLabel<HTMLTextAreaElement>(zone, "Notes du MJ sur Alpha");
    t.value = "à surveiller";
    t.dispatchEvent(new Event("change", { bubbles: true }));
    await attendre();
    expect(api.ecrireDocument).toHaveBeenCalledWith("directions", "a", { ...d.a, notes: "à surveiller" });
    expect(api.ecrireEtat).not.toHaveBeenCalled();
  });

  it("note_en_cours_preservee", async () => {
    const d = trois();
    const { m, zone, api, c } = monter(d);
    const t = parLabel<HTMLTextAreaElement>(zone, "Notes du MJ sur Alpha");
    t.focus();
    t.value = "en cours";
    t.dispatchEvent(new Event("input", { bubbles: true }));
    m.appliquer(avecVersion(c, { ...d, z: direction({ nom: "Zèbre", ordre: 9 }) }, 2));
    expect(parLabel(zone, "Notes du MJ sur Alpha")).toBe(t);
    expect(t.value).toBe("en cours");
    expect(document.activeElement).toBe(t);
    expect(texte(zone)).not.toContain("Zèbre");
    t.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    expect(texte(zone)).toContain("Zèbre");
    const apres = parLabel<HTMLTextAreaElement>(zone, "Notes du MJ sur Alpha");
    apres.value = "en cours";
    apres.dispatchEvent(new Event("change", { bubbles: true }));
    await attendre();
    expect(api.ecrireDocument).toHaveBeenCalledWith("directions", "a", { ...d.a, notes: "en cours" });
  });

  it("clic_preserve_apres_note_modifiee", async () => {
    const d = trois();
    const { m, zone, c } = monter(d);
    const t = parLabel<HTMLTextAreaElement>(zone, "Notes du MJ sur Alpha");
    t.focus();
    t.value = "en cours";
    t.dispatchEvent(new Event("input", { bubbles: true }));
    m.appliquer(avecVersion(c, { ...d, z: direction({ nom: "Zèbre", ordre: 9 }) }, 2));
    const plier = parLabel<HTMLButtonElement>(zone, "Replier Bêta");
    t.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: plier }));
    await attendre();
    expect(plier.isConnected).toBe(true);
    plier.click();
    await attendre();
    expect(zone.querySelector("[aria-label='Déplier Bêta']")).not.toBeNull();
  });

  it("saisie_refusee_gardee", async () => {
    const d = trois();
    const { m, zone, api, c } = monter(d);
    api.ecrireDocument.mockRejectedValueOnce(new ErreurServeur(400, "notes : trop longues"));
    const t = parLabel<HTMLTextAreaElement>(zone, "Notes du MJ sur Alpha");
    t.focus();
    t.value = "en cours";
    t.dispatchEvent(new Event("input", { bubbles: true }));
    m.appliquer(avecVersion(c, { ...d, z: direction({ nom: "Zèbre", ordre: 9 }) }, 2));
    t.dispatchEvent(new Event("change", { bubbles: true }));
    t.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    await attendre();
    expect(parLabel<HTMLTextAreaElement>(zone, "Notes du MJ sur Alpha").value).toBe("en cours");
    expect(zone.querySelector("[role=alert]")!.textContent).toContain("notes : trop longues");
  });

  it("saisie_abandonnee_oubliee", () => {
    const d = trois();
    const { m, zone, c } = monter(d);
    const t = parLabel<HTMLTextAreaElement>(zone, "Notes du MJ sur Alpha");
    t.focus();
    t.value = "x";
    t.dispatchEvent(new Event("input", { bubbles: true }));
    t.value = "";
    t.dispatchEvent(new Event("input", { bubbles: true }));
    t.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    m.appliquer(avecVersion(c, { ...d, a: { ...d.a, notes: "nouvelle" } }, 2));
    expect(parLabel<HTMLTextAreaElement>(zone, "Notes du MJ sur Alpha").value).toBe("nouvelle");
  });

  it("ecriture_part_de_la_copie_recente", async () => {
    const d = trois();
    const { m, zone, api, c } = monter(d);
    m.appliquer(avecVersion(c, { ...d, a: { ...d.a, representant: "Nouveau représentant" } }, 2));
    choisir(parLabel<HTMLSelectElement>(zone, "Tendance de Alpha"), "division");
    await attendre();
    expect(api.ecrireDocument).toHaveBeenCalledWith("directions", "a", { ...d.a, representant: "Nouveau représentant", tendance: "division" });
  });

  it("repli_des_cartes", () => {
    const { zone } = monter(trois());
    const b = parLabel<HTMLButtonElement>(zone, "Replier Alpha");
    expect(b.getAttribute("aria-expanded")).toBe("true");
    b.click();
    expect(parLabel(zone, "Déplier Alpha").getAttribute("aria-expanded")).toBe("false");
    expect(zone.querySelector("[aria-label='Notes du MJ sur Alpha']")).toBeNull();
    expect(zone.querySelector("[aria-label='Notes du MJ sur Bêta']")).not.toBeNull();
    [...zone.querySelectorAll("button")].find((x) => x.textContent === "Tout replier")!.click();
    expect(zone.querySelector("textarea")).toBeNull();
    [...zone.querySelectorAll("button")].find((x) => x.textContent === "Tout déplier")!.click();
    expect(zone.querySelectorAll("textarea").length).toBe(3);
  });
});
