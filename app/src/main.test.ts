import { afterEach, describe, expect, it, vi } from "vitest";
import { demarrer } from "./main";
import { oublierChoixEnMemoire } from "./mouvement";

afterEach(() => {
  vi.unstubAllGlobals();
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

  it("cadre_de_visee_decoratif", () => {
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    const cadre = div.querySelector(".zone-orbite .cadre-visee");
    expect(cadre).not.toBeNull();
    expect(cadre!.getAttribute("aria-hidden")).toBe("true");
    expect(cadre!.querySelectorAll("i")).toHaveLength(4);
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
});
