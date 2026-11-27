import { afterEach, describe, expect, it, vi } from "vitest";
import { defiler, lireChoix, niveau, niveauEffectif, oublierChoixEnMemoire, poserChoix, rejouer, suivreMouvement } from "./mouvement";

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

  it("defiler pose la valeur finale tout de suite pour les lecteurs d'écran", () => {
    const images: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => images.push(f));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const el = document.createElement("b");
    defiler(el, 10, 50, (n) => `${n} u`);
    expect(el.getAttribute("aria-label")).toBe("50 u");
    expect(el.textContent).toBe("10 u");
  });

  it("defiler n'anime pas hors du niveau complet", () => {
    const raf = vi.fn();
    vi.stubGlobal("requestAnimationFrame", raf);
    document.documentElement.dataset.animation = "legere";
    const el = document.createElement("b");
    defiler(el, 10, 50, String);
    expect(el.textContent).toBe("50");
    expect(el.getAttribute("aria-label")).toBe("50");
    expect(raf).not.toHaveBeenCalled();
    document.documentElement.dataset.animation = "complete";
    defiler(el, 50, 50, String);
    expect(raf).not.toHaveBeenCalled();
  });

  it("defiler finit sur la valeur exacte", () => {
    const images: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => images.push(f));
    vi.stubGlobal("cancelAnimationFrame", () => {});
    const el = document.createElement("b");
    defiler(el, 0, 1000, String, 600);
    for (const t of [100, 400]) images.shift()!(t);
    const milieu = Number(el.textContent);
    expect(milieu).toBeGreaterThan(0);
    expect(milieu).toBeLessThan(1000);
    images.shift()!(800);
    expect(el.textContent).toBe("1000");
    expect(images.length).toBe(0);
  });

  it("l'annulation pose la valeur finale", () => {
    const images: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => images.push(f));
    const annule = vi.fn();
    vi.stubGlobal("cancelAnimationFrame", annule);
    const el = document.createElement("b");
    const arret = defiler(el, 3, 7, String);
    images.shift()!(0);
    arret();
    expect(el.textContent).toBe("7");
    expect(annule).toHaveBeenCalled();
  });
});
