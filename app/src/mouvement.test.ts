import { afterEach, describe, expect, it, vi } from "vitest";
import { niveau, niveauEffectif, rejouer, suivreMouvement } from "./mouvement";

afterEach(() => {
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.animation;
});

describe("mouvement", () => {
  it("niveau_effectif", () => {
    expect(niveauEffectif("complete", false)).toBe("complete");
    expect(niveauEffectif("legere", false)).toBe("legere");
    expect(niveauEffectif("complete", true)).toBe("aucune");
  });

  it("niveau_par_defaut_complete", () => {
    delete document.documentElement.dataset.animation;
    expect(niveau()).toBe("complete");
    document.documentElement.dataset.animation = "n'importe quoi";
    expect(niveau()).toBe("complete");
  });

  it("systeme_change_en_cours", () => {
    const garde: { f: (() => void) | null } = { f: null };
    const media = { matches: false, addEventListener: (_: string, f: () => void) => { garde.f = f; }, removeEventListener: (_: string, f: () => void) => { if (garde.f === f) garde.f = null; } };
    vi.stubGlobal("matchMedia", () => media);
    const arret = suivreMouvement();
    expect(document.documentElement.dataset.animation).toBe("complete");
    media.matches = true; garde.f!();
    expect(document.documentElement.dataset.animation).toBe("aucune");
    arret();
    media.matches = false; garde.f?.();
    expect(document.documentElement.dataset.animation).toBe("aucune");
  });

  it("sans_matchMedia_non_reduit", () => {
    vi.stubGlobal("matchMedia", undefined);
    const arret = suivreMouvement();
    expect(document.documentElement.dataset.animation).toBe("complete");
    arret();
  });

  it("rejouer_remet_la_classe", () => {
    const el = document.createElement("i"); el.className = "bat";
    rejouer(el, "bat");
    expect(el.classList.contains("bat")).toBe(true);
  });
});
