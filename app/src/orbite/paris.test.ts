import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GEO } from "../domaine/carte";
import { carte } from "../domaine/essai";
import type { CampArrondissement } from "../types";
import { DUREE_BASCULE_MS, Paris } from "./paris";

const neutre: CampArrondissement = { camp: null, egalite: [], tranche: false };
const camp = (nom: string): CampArrondissement => ({ camp: nom, egalite: [], tranche: false });
const egalite: CampArrondissement = { camp: null, egalite: ["Rouges", "Bleus"], tranche: false };

/** Carte d'essai : 1er rouge, 11e bleu, 5e et 6e à égalité. */
const k = () => carte({ camps: { "1": camp("Rouges"), "11": camp("Bleus"), "5": egalite, "6": egalite } });
const chemin = (p: Paris, n: string) => p.el.querySelector<SVGPathElement>(`path.arr[data-n="${n}"]`)!;
const chemins = (p: Paris) => [...p.el.querySelectorAll<SVGPathElement>("path.arr")];

describe("Paris", () => {
  let p: Paris;
  beforeEach(() => { vi.useFakeTimers(); p = new Paris(); });
  afterEach(() => { p.detruire(); vi.useRealTimers(); });

  it("vingt arrondissements, vingt numéros", () => {
    p.maj(k());
    expect(p.el.classList.contains("paris")).toBe(true);
    expect(chemins(p)).toHaveLength(20);
    const nums = [...p.el.querySelectorAll("text")].map((t) => t.textContent);
    expect(nums).toHaveLength(20);
    expect(new Set(nums).size).toBe(20);
    expect(p.el.querySelector("svg")!.getAttribute("viewBox")).toBe(`0 0 ${GEO.W} ${GEO.H}`);
    expect(p.el.querySelector("path.seine")).not.toBeNull();
  });

  it("data-camp suit le serveur", () => {
    p.maj(k());
    expect(chemin(p, "1").dataset.camp).toBe("rouges");
    expect(chemin(p, "1").getAttribute("style")).toContain("--camp-rouges");
    expect(chemin(p, "11").dataset.camp).toBe("bleus");
  });

  it("égalité : motif rayé et data-camp=\"egalite\"", () => {
    p.maj(k());
    expect(chemin(p, "5").dataset.camp).toBe("egalite");
    expect(chemin(p, "6").dataset.camp).toBe("egalite");
    const motifs = p.el.querySelectorAll("pattern");
    expect(motifs).toHaveLength(1);
    expect(motifs[0].id).toBe("egalite-bleus-rouges");
    expect(chemin(p, "5").getAttribute("style")).toContain("url(#egalite-bleus-rouges)");
    expect(motifs[0].getAttribute("patternTransform")).toContain("45");
  });

  it("égalité tranchée : couleur du camp retenu", () => {
    p.maj(carte({ camps: { "3": { camp: "Rouges", egalite: ["Rouges", "Bleus"], tranche: true } } }));
    expect(chemin(p, "3").dataset.camp).toBe("rouges");
    expect(p.el.querySelectorAll("pattern")).toHaveLength(0);
  });

  it("Paris sans camps : vingt arrondissements neutres", () => {
    for (const c of [null, carte()]) {
      const q = new Paris();
      q.maj(c);
      expect(chemins(q)).toHaveLength(20);
      expect(chemins(q).every((x) => x.dataset.camp === "aucun")).toBe(true);
      expect(q.el.querySelectorAll(".legende > *")).toHaveLength(0);
      q.detruire();
    }
  });

  it("camp inconnu : couleur de repli et légende", () => {
    p.maj(k());
    expect(chemin(p, "1").getAttribute("style")).toContain("var(--camp-autre)");
    const items = [...p.el.querySelectorAll(".legende > *")];
    expect(items.map((i) => i.textContent)).toEqual(["Bleus", "Rouges"]);
    expect(items[0].querySelector("i")!.getAttribute("style")).toContain("--camp-bleus");
  });

  it("légende : camps des égalités non tranchées, sans doublon, texte échappé", () => {
    p.maj(carte({ camps: { "1": camp("<b>X</b>"), "2": camp("<b>X</b>"), "3": egalite, "4": neutre } }));
    const items = [...p.el.querySelectorAll(".legende > *")].map((i) => i.textContent);
    expect(items).toEqual(["<b>X</b>", "Bleus", "Rouges"]);
    expect(p.el.querySelector(".legende b")).toBeNull();
  });

  it("pas d'allumage au premier rendu", () => {
    p.maj(k());
    expect(p.el.querySelectorAll(".change")).toHaveLength(0);
  });

  it("pas d'allumage quand le rendu précédent n'avait pas de carte", () => {
    p.maj(null);
    p.maj(k());
    expect(p.el.querySelectorAll(".change")).toHaveLength(0);
  });

  it("une carte lue sans camps compte : null, carte sans camps, puis camps allume", () => {
    p.maj(null);
    p.maj(carte());
    p.maj(k());
    expect([...p.el.querySelectorAll(".change")].map((x) => (x as SVGElement).dataset.n).sort()).toEqual(["1", "11", "5", "6"]);
  });

  it("un changement allume l'arrondissement", () => {
    p.maj(k());
    const avant = chemin(p, "11");
    p.maj(carte({ camps: { ...k().camps, "11": camp("Rouges") } }));
    expect(p.el.querySelectorAll(".change")).toHaveLength(1);
    expect(chemin(p, "11")).toBe(avant);
    expect(avant.classList.contains("change")).toBe(true);
    expect(avant.dataset.camp).toBe("rouges");
    vi.advanceTimersByTime(DUREE_BASCULE_MS - 1);
    expect(avant.classList.contains("change")).toBe(true);
    vi.advanceTimersByTime(1);
    expect(avant.classList.contains("change")).toBe(false);
    expect(DUREE_BASCULE_MS).toBe(1400);
  });

  it("même version : rien n'est reconstruit", () => {
    p.maj(k());
    const avant = chemins(p);
    const legende = p.el.querySelector(".legende")!.innerHTML;
    const svg = p.el.querySelector("svg")!;
    const mut = new MutationObserver(() => {});
    mut.observe(p.el, { subtree: true, childList: true, attributes: true });
    p.maj(k());
    expect(mut.takeRecords()).toHaveLength(0);
    mut.disconnect();
    expect(chemins(p).every((x, i) => x === avant[i])).toBe(true);
    expect(p.el.querySelector("svg")).toBe(svg);
    expect(p.el.querySelector(".legende")!.innerHTML).toBe(legende);
  });

  it("taille(420) pose --echelle-paris à 0.42", () => {
    p.taille(420);
    expect(p.el.style.getPropertyValue("--echelle-paris")).toBe("0.42");
  });

  it("detruire annule les minuteries", () => {
    p.maj(k());
    p.maj(carte({ camps: { ...k().camps, "11": camp("Rouges") } }));
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    p.detruire();
    expect(vi.getTimerCount()).toBe(0);
  });
});
