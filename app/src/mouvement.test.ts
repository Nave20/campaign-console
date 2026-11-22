import { afterEach, describe, expect, it, vi } from "vitest";
import { lireChoix, niveau, niveauEffectif, oublierChoixEnMemoire, poserChoix, rejouer, suivreMouvement } from "./mouvement";

afterEach(() => {
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.animation;
  localStorage.clear();
  oublierChoixEnMemoire();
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

  it("choix_enregistre_et_applique", () => {
    const arret = suivreMouvement();
    poserChoix("legere");
    expect(lireChoix()).toBe("legere");
    expect(document.documentElement.dataset.animation).toBe("legere");
    arret();
  });

  it("choix_inconnu_vaut_complete", () => {
    localStorage.setItem("campaign-console.animation", "turbo");
    expect(lireChoix()).toBe("complete");
  });

  it("suivre_part_du_choix_enregistre", () => {
    localStorage.setItem("campaign-console.animation", "legere");
    const arret = suivreMouvement();
    expect(document.documentElement.dataset.animation).toBe("legere");
    arret();
  });

  it("systeme_reduit_l_emporte_sur_le_choix", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener: () => {}, removeEventListener: () => {} }));
    poserChoix("complete");
    expect(document.documentElement.dataset.animation).toBe("aucune");
    expect(lireChoix()).toBe("complete");
  });

  it("choix_garde_sans_stockage", () => {
    const casse = () => { throw new Error("indisponible"); };
    vi.stubGlobal("localStorage", { getItem: casse, setItem: casse });
    poserChoix("aucune");
    expect(lireChoix()).toBe("aucune");
    expect(document.documentElement.dataset.animation).toBe("aucune");
  });
});
