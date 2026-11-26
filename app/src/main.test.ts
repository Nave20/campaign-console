import { afterEach, describe, expect, it, vi } from "vitest";
import { DUREE_ALLUMAGE_MS, demarrer } from "./main";
import { creerRelief } from "./holo/relief";
import { oublierChoixEnMemoire } from "./mouvement";

vi.mock("./holo/relief", () => ({ creerRelief: vi.fn(() => null) }));

afterEach(() => {
  vi.mocked(creerRelief).mockClear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "hidden");
  localStorage.clear();
  oublierChoixEnMemoire();
  delete document.documentElement.dataset.animation;
});

describe("demarrer", () => {
  it("pose le titre", () => {
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    expect(div.querySelector("h1")?.textContent).toBe("Campaign Console");
  });

  it("pas de cadre de visée", () => {
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    expect(div.querySelector(".cadre-visee")).toBeNull();
  });

  it("demarrer ne crée aucun relief", () => {
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    expect(creerRelief).not.toHaveBeenCalled();
    expect(div.querySelector(".coeur .paris")).not.toBeNull();
    expect(div.querySelector("canvas")).toBeNull();
  });

  it("bouton_animations_fait_le_tour", () => {
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    const b = div.querySelector<HTMLButtonElement>(".bouton-animation")!;
    expect(b.nextElementSibling?.classList.contains("bouton-theme")).toBe(true);
    expect(b.textContent).toBe("Animations : complètes");
    b.click(); expect(b.textContent).toBe("Animations : légères");
    b.click(); expect(b.textContent).toBe("Animations : aucune");
    b.click(); expect(b.textContent).toBe("Animations : complètes");
  });

  it("bouton_animations_bloque_par_windows", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    const b = div.querySelector<HTMLButtonElement>(".bouton-animation")!;
    expect(b.textContent).toBe("Animations : aucune (réglage Windows)");
    expect(b.disabled).toBe(true);
  });

  it("bouton_animations_fait_le_tour_sans_stockage", () => {
    const casse = () => { throw new Error("indisponible"); };
    vi.stubGlobal("localStorage", { getItem: casse, setItem: casse });
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    const b = div.querySelector<HTMLButtonElement>(".bouton-animation")!;
    b.click(); expect(b.textContent).toBe("Animations : légères");
    expect(document.documentElement.dataset.animation).toBe("legere");
    b.click(); expect(b.textContent).toBe("Animations : aucune");
    b.click(); expect(b.textContent).toBe("Animations : complètes");
  });

  it("bouton_animations_suit_windows_en_cours_de_seance", () => {
    const garde: { f: (() => void) | null } = { f: null };
    const media = { matches: false, addEventListener: (_: string, f: () => void) => { garde.f = f; }, removeEventListener: () => {} };
    vi.stubGlobal("matchMedia", () => media);
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    const b = div.querySelector<HTMLButtonElement>(".bouton-animation")!;
    b.click();
    expect(b.textContent).toBe("Animations : légères");
    media.matches = true; garde.f!();
    expect(b.textContent).toBe("Animations : aucune (réglage Windows)");
    expect(b.disabled).toBe(true);
    media.matches = false; garde.f!();
    expect(b.disabled).toBe(false);
    expect(b.textContent).toBe("Animations : légères");
  });

  it("allumage_pose_puis_retire", () => {
    vi.useFakeTimers();
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    expect(div.classList.contains("allumage")).toBe(true);
    vi.advanceTimersByTime(DUREE_ALLUMAGE_MS);
    expect(div.classList.contains("allumage")).toBe(false);
  });

  it("allumage_absent_si_fenetre_cachee", () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    expect(div.classList.contains("allumage")).toBe(false);
  });

  it("allumage_absent_si_animations_reduites", () => {
    vi.useFakeTimers();
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    expect(div.classList.contains("allumage")).toBe(false);
  });

  it("allumage_absent_en_animations_legeres", () => {
    vi.useFakeTimers();
    localStorage.setItem("campaign-console.animation", "legere");
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    expect(div.classList.contains("allumage")).toBe(false);
  });

  it("bouton_theme_fait_le_tour", () => {
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    const b = div.querySelector<HTMLButtonElement>(".bouton-theme")!;
    expect(b.textContent).toBe("Thème : Plan de Paris");
    b.click();
    expect(b.textContent).toBe("Thème : Carte du ciel");
    expect(document.documentElement.dataset.theme).toBe("ciel");
  });

  it("le fond est monté dans le body", () => {
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    expect(document.body.querySelector("svg.fond")).not.toBeNull();
    expect(document.body.querySelectorAll("svg.fond").length).toBe(1);
    expect(document.body.querySelector(".lumiere")).not.toBeNull();
  });

  it("thème mémorisé inconnu : plan", () => {
    localStorage.setItem("campaign-console.theme", "arcanique");
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    expect(document.documentElement.dataset.theme).toBe("plan");
  });
});
