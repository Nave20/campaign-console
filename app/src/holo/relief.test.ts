import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { boucleActive, creerRelief, type FabriqueRelief, type MoteurMinimal } from "./relief";
import type { SceneParis } from "./scene";

// La signature à trois paramètres reste assignable au contrat des tâches 4 et 5.
const _contrat: FabriqueRelief = creerRelief;
void _contrat;

/** Faux moteur : enregistre ses appels, projette les lieux sur des positions choisies par le test. */
function fauxMoteur(positions: ({ x: number; y: number } | null)[] = []) {
  const appels = {
    rendre: 0,
    liberer: 0,
    couleurs: [] as string[],
    tailles: [] as [number, number][],
    scenes: [] as SceneParis[],
    orient: [] as [number, number, number][],
    hauteurs: [] as number[],
  };
  let perte: () => void = () => {};
  const moteur: MoteurMinimal = {
    rendre: () => { appels.rendre++; },
    couleurAccent: (c) => { appels.couleurs.push(c); },
    taille: (l, h) => { appels.tailles.push([l, h]); },
    liberer: () => { appels.liberer++; },
    maj: (s) => { appels.scenes.push(s); },
    orienter: (r, i, d) => { appels.orient.push([r, i, d]); },
    projeter: () => positions,
    hauteur: (f) => { appels.hauteurs.push(f); },
  };
  const fabrique = (p: () => void) => { perte = p; return moteur; };
  return { appels, fabrique, perdre: () => perte() };
}

const dernier = <T>(t: T[]): T => t[t.length - 1];

/** rAF simulé : les images ne partent que sur `images()`. */
let attente = new Map<number, FrameRequestCallback>();
let prochain = 1;
let horloge = 1000;
function images(n = 1, pas = 1000 / 60) {
  for (let k = 0; k < n; k++) {
    const lot = [...attente.entries()];
    attente = new Map();
    horloge += pas;
    for (const [, cb] of lot) cb(horloge);
  }
}

const SCENE: SceneParis = {
  quartiers: [{ code: "q1", anneaux: [[[0, 0], [10, 0], [10, 10]]], couleur: "#ff0000", hauteur: 16 }],
  contours: [[[0, 0], [10, 0], [10, 10]]],
  seine: [[0, 0], [5, 5]],
  lieux: [
    { id: "l1", nom: "Lieu essai 1", x: 100, y: 100 },
    { id: "l2", nom: "Lieu essai 2", x: 200, y: 200 },
  ],
};

let boite: HTMLDivElement;
let style: HTMLStyleElement;
let cache = false;

beforeEach(() => {
  attente = new Map();
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => { const id = prochain++; attente.set(id, cb); return id; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => { attente.delete(id); });
  cache = false;
  Object.defineProperty(document, "hidden", { configurable: true, get: () => cache });
  style = document.createElement("style");
  style.textContent = ':root[data-theme="essai-a"]{--accent:#d4af37} :root[data-theme="essai-b"]{--accent: #38e1ff}';
  document.head.append(style);
  document.documentElement.dataset.theme = "essai-a";
  boite = document.createElement("div");
  document.body.append(boite);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  style.remove();
  boite.remove();
  delete document.documentElement.dataset.theme;
  delete document.documentElement.dataset.animation;
});

describe("boucleActive", () => {
  it("boucle_active", () => {
    const e = { pause: false, cache: false, detruit: false, tourne: false, sale: false };
    expect(boucleActive(e)).toBe(false);
    expect(boucleActive({ ...e, tourne: true })).toBe(true);
    expect(boucleActive({ ...e, sale: true })).toBe(true);
    expect(boucleActive({ ...e, tourne: true, sale: true })).toBe(true);
    for (const bloque of ["pause", "cache", "detruit"] as const) {
      expect(boucleActive({ ...e, tourne: true, sale: true, [bloque]: true })).toBe(false);
      expect(boucleActive({ ...e, tourne: true, [bloque]: true })).toBe(false);
      expect(boucleActive({ ...e, sale: true, [bloque]: true })).toBe(false);
    }
  });
});

describe("creerRelief", () => {
  it("sans_webgl_null", () => {
    const err = vi.spyOn(console, "error");
    const warn = vi.spyOn(console, "warn");
    expect(creerRelief(boite, { mode: "centre" })).toBeNull();
    expect(boite.childNodes.length).toBe(0);
    expect(boite.hasAttribute("tabindex")).toBe(false);
    expect(err).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });

  it("recolore_au_changement_de_theme", async () => {
    const f = fauxMoteur();
    const r = creerRelief(boite, { mode: "centre" }, f.fabrique)!;
    expect(f.appels.couleurs).toEqual(["#d4af37"]);
    document.documentElement.dataset.theme = "essai-b";
    await Promise.resolve();
    expect(f.appels.couleurs).toEqual(["#d4af37", "#38e1ff"]);
    r.detruire();
    expect(f.appels.liberer).toBe(1);
    document.documentElement.dataset.theme = "essai-a";
    await Promise.resolve();
    expect(f.appels.couleurs).toEqual(["#d4af37", "#38e1ff"]);
    r.detruire();
    expect(f.appels.liberer).toBe(1);
  });

  it("centre_tourne_sans_interaction", () => {
    const f = fauxMoteur([{ x: 10, y: 10 }]);
    const r = creerRelief(boite, { mode: "centre" }, f.fabrique)!;
    r.maj(SCENE);
    images(3);
    expect(f.appels.rendre).toBe(3);
    const rot = f.appels.orient.map((o) => o[0]);
    expect(rot[rot.length - 1] - rot[rot.length - 2]).toBeCloseTo(0.0016, 6);
    expect(dernier(f.appels.orient).slice(1)).toEqual([0.64, 940]);
    expect(boite.hasAttribute("tabindex")).toBe(false);
    expect(boite.querySelector(".nom-lieu")).toBeNull();
    r.detruire();
  });

  it("rotation_suit_le_temps_ecoule", () => {
    const f = fauxMoteur();
    const r = creerRelief(boite, { mode: "centre" }, f.fabrique)!;
    const rot = () => f.appels.orient.map((o) => o[0]);
    images(2, 1000 / 60);
    let a = rot();
    expect(a[a.length - 1] - a[a.length - 2]).toBeCloseTo(0.0016, 6);
    images(2, 1000 / 144);
    a = rot();
    expect(a[a.length - 1] - a[a.length - 2]).toBeCloseTo(0.0016 * 60 / 144, 6);
    images(2, 5000); // après une pause : écart borné à 100 ms
    a = rot();
    expect(a[a.length - 1] - a[a.length - 2]).toBeCloseTo(0.0016 * 6, 6);
    r.detruire();
  });

  it("pause_arrete_la_boucle", () => {
    const f = fauxMoteur();
    const r = creerRelief(boite, { mode: "centre" }, f.fabrique)!;
    images(2);
    r.pause(true);
    expect(attente.size).toBe(0);
    images(3);
    expect(f.appels.rendre).toBe(2);
    r.pause(false);
    r.pause(false);
    expect(attente.size).toBe(1);
    images(1);
    expect(f.appels.rendre).toBe(3);
    r.detruire();
  });

  it("cache_arrete_la_boucle", () => {
    const f = fauxMoteur();
    const r = creerRelief(boite, { mode: "centre" }, f.fabrique)!;
    images(1);
    cache = true;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(attente.size).toBe(0);
    cache = false;
    document.dispatchEvent(new Event("visibilitychange"));
    expect(attente.size).toBe(1);
    r.detruire();
    expect(attente.size).toBe(0);
    images(2);
    expect(f.appels.rendre).toBe(1);
    // Plus d'écoute après destruction.
    document.dispatchEvent(new Event("visibilitychange"));
    expect(attente.size).toBe(0);
  });

  it("mouvement_reduit_une_image_puis_arret", () => {
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: q.includes("reduce"), media: q,
      addEventListener: () => {}, removeEventListener: () => {},
    }));
    const f = fauxMoteur();
    const r = creerRelief(boite, { mode: "centre" }, f.fabrique)!;
    images(1);
    expect(f.appels.rendre).toBe(1);
    expect(attente.size).toBe(0);
    r.maj(SCENE);
    images(3);
    expect(f.appels.rendre).toBe(2);
    expect(f.appels.orient.every((o) => o[0] === 0)).toBe(true);
    r.detruire();
  });

  it("niveau_aucune_arrete_la_rotation", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({
      matches: false, media: q,
      addEventListener: () => {}, removeEventListener: () => {},
    }));
    const f = fauxMoteur();
    const r = creerRelief(boite, { mode: "centre" }, f.fabrique)!;
    images(1);
    expect(attente.size).toBe(1);
    document.documentElement.dataset.animation = "aucune";
    await Promise.resolve();
    images(1);
    expect(f.appels.rendre).toBe(2);
    expect(attente.size).toBe(0);
    r.detruire();
  });

  it("taille_suit_la_boite", () => {
    let rappel: ResizeObserverCallback = () => {};
    let observee: Element | null = null;
    let debranche = 0;
    vi.stubGlobal("ResizeObserver", class {
      constructor(cb: ResizeObserverCallback) { rappel = cb; }
      observe(e: Element) { observee = e; }
      unobserve() {}
      disconnect() { debranche++; }
    });
    const f = fauxMoteur();
    const r = creerRelief(boite, { mode: "centre" }, f.fabrique)!;
    expect(observee).toBe(boite);
    const taille = (width: number, height: number) =>
      rappel([{ contentRect: { width, height } } as ResizeObserverEntry], {} as ResizeObserver);
    taille(420, 250);
    taille(0, 0);
    expect(f.appels.tailles).toEqual([[420, 250]]);
    r.detruire();
    expect(debranche).toBe(1);
  });

  describe("distance_adaptee_au_format", () => {
    function distanceApres(mode: "centre" | "apercu", l: number, h: number, apres?: (r: NonNullable<ReturnType<typeof creerRelief>>) => void) {
      let rappel: ResizeObserverCallback = () => {};
      vi.stubGlobal("ResizeObserver", class {
        constructor(cb: ResizeObserverCallback) { rappel = cb; }
        observe() {}
        unobserve() {}
        disconnect() {}
      });
      const f = fauxMoteur();
      const r = creerRelief(boite, { mode }, f.fabrique)!;
      rappel([{ contentRect: { width: l, height: h } } as ResizeObserverEntry], {} as ResizeObserver);
      apres?.(r);
      images();
      const d = dernier(f.appels.orient)[2];
      r.detruire();
      return d;
    }

    it("boite_etroite_en_apercu_eloigne_la_camera", () => {
      expect(distanceApres("apercu", 330, 536)).toBeGreaterThan(640);
      expect(distanceApres("apercu", 330, 536)).toBeCloseTo(640 * (900 / 480) / (330 / 536), 5);
    });

    it("boite_au_format_de_reference_garde_la_distance_de_base", () => {
      expect(distanceApres("apercu", 900, 480)).toBe(640);
      expect(distanceApres("apercu", 1200, 536)).toBe(640);
      expect(distanceApres("centre", 420, 250)).toBe(940);
    });

    it("le_zoom_s_applique_par_dessus_le_facteur_et_les_bornes_portent_sur_la_base", () => {
      const facteur = (900 / 480) / (330 / 536);
      expect(distanceApres("apercu", 330, 536, (r) => r.zoomer(1))).toBeCloseTo(640 * 0.85 * facteur, 5);
      // Bornes sur la distance de base : 20 zooms avant s'arrêtent à 380, puis le facteur s'applique.
      expect(distanceApres("apercu", 330, 536, (r) => { for (let k = 0; k < 20; k++) r.zoomer(1); })).toBeCloseTo(380 * facteur, 5);
    });
  });

  it("perte_de_contexte", () => {
    const f = fauxMoteur();
    const surPerte = vi.fn();
    const r = creerRelief(boite, { mode: "centre", surPerte }, f.fabrique)!;
    f.perdre();
    expect(surPerte).toHaveBeenCalledTimes(1);
    r.detruire();
    f.perdre();
    expect(surPerte).toHaveBeenCalledTimes(1);
  });

  it("apercu_clavier_et_bornes", () => {
    const f = fauxMoteur();
    const r = creerRelief(boite, { mode: "apercu" }, f.fabrique)!;
    expect(boite.getAttribute("tabindex")).toBe("0");
    expect(boite.getAttribute("role")).toBe("img");
    expect(boite.getAttribute("aria-label"))
      .toBe("Aperçu 3D de Paris : flèches pour tourner et incliner, plus et moins pour zoomer");
    const touche = (key: string) => boite.dispatchEvent(new KeyboardEvent("keydown", { key, cancelable: true, bubbles: true }));
    const vue = () => { images(1); return dernier(f.appels.orient); };
    expect(vue()).toEqual([0, 0.64, 640]);
    // Aucune rotation automatique en aperçu.
    expect(attente.size).toBe(0);
    expect(touche("ArrowRight")).toBe(false);
    expect(vue()[0]).toBeCloseTo(Math.PI / 12, 6);
    touche("ArrowLeft"); touche("ArrowLeft");
    expect(vue()[0]).toBeCloseTo(-Math.PI / 12, 6);
    touche("ArrowUp");
    expect(vue()[1]).toBeCloseTo(0.74, 6);
    for (let k = 0; k < 20; k++) touche("ArrowUp");
    expect(vue()[1]).toBe(1.45);
    for (let k = 0; k < 30; k++) touche("ArrowDown");
    expect(vue()[1]).toBe(0.35);
    touche("+");
    expect(vue()[2]).toBeCloseTo(640 * 0.85, 6);
    for (let k = 0; k < 20; k++) touche("=");
    expect(vue()[2]).toBe(380);
    for (let k = 0; k < 20; k++) touche("-");
    expect(vue()[2]).toBe(1100);
    r.zoomer(1);
    expect(vue()[2]).toBeCloseTo(1100 * 0.85, 6);
    r.recentrer();
    expect(vue()).toEqual([0, 0.64, 640]);
    // Une touche non gérée n'est pas interceptée.
    expect(touche("a")).toBe(true);
    r.detruire();
    expect(boite.hasAttribute("tabindex")).toBe(false);
    expect(boite.hasAttribute("role")).toBe(false);
    touche("ArrowRight");
    expect(attente.size).toBe(0);
  });

  it("apercu_glisser_a_la_souris", () => {
    const f = fauxMoteur();
    const r = creerRelief(boite, { mode: "apercu" }, f.fabrique)!;
    const pointeur = (type: string, x: number, y: number) =>
      boite.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }));
    pointeur("pointerdown", 100, 100);
    pointeur("pointermove", 110, 125);
    images(1);
    const [rot, incl] = dernier(f.appels.orient);
    expect(rot).toBeCloseTo(0.06, 6);
    expect(incl).toBeCloseTo(0.74, 6);
    pointeur("pointerup", 110, 125);
    pointeur("pointermove", 200, 200);
    expect(attente.size).toBe(0);
    r.detruire();
  });

  it("apercu_noms_sans_chevauchement", () => {
    // Deux lieux projetés au même point : le second est masqué.
    const f = fauxMoteur([{ x: 50, y: 40 }, { x: 50, y: 40 }]);
    const r = creerRelief(boite, { mode: "apercu" }, f.fabrique)!;
    r.maj(SCENE);
    images(1);
    const noms = [...boite.querySelectorAll<HTMLElement>("span.nom-lieu")];
    expect(noms.map((n) => n.textContent)).toEqual(["Lieu essai 1", "Lieu essai 2"]);
    expect(noms.every((n) => n.getAttribute("aria-hidden") === "true")).toBe(true);
    expect([noms[0].style.left, noms[0].style.top]).toEqual(["50px", "40px"]);
    expect(noms[0].style.visibility).toBe("visible");
    expect(noms[1].style.visibility).toBe("hidden");
    // Une nouvelle scène remplace les noms, la destruction les retire.
    r.maj({ ...SCENE, lieux: [SCENE.lieux[0]] });
    expect(boite.querySelectorAll("span.nom-lieu").length).toBe(1);
    r.detruire();
    expect(boite.querySelectorAll("span.nom-lieu").length).toBe(0);
  });
});

describe("montée à l'allumage", () => {
  it("montee_au_centre", () => {
    const { appels, fabrique } = fauxMoteur();
    document.documentElement.dataset.animation = "complete";
    const r = creerRelief(boite, { mode: "centre" }, fabrique)!;
    r.maj(SCENE);
    images(1);
    expect(dernier(appels.hauteurs)).toBe(0);
    images(90);
    expect(dernier(appels.hauteurs)).toBeGreaterThan(0);
    expect(dernier(appels.hauteurs)).toBeLessThan(1);
    images(60);
    expect(dernier(appels.hauteurs)).toBe(1);
    const n = appels.hauteurs.length;
    images(10);
    expect(appels.hauteurs).toHaveLength(n);
    r.detruire();
  });

  it("montee_finie_d_un_coup_apres_une_pause", () => {
    const { appels, fabrique } = fauxMoteur();
    document.documentElement.dataset.animation = "complete";
    const r = creerRelief(boite, { mode: "centre" }, fabrique)!;
    r.maj(SCENE);
    images(1);
    r.pause(true);
    horloge += 5000;
    r.pause(false);
    images(1);
    expect(dernier(appels.hauteurs)).toBe(1);
    r.detruire();
  });

  it("pas_de_montee_en_apercu", () => {
    const { appels, fabrique } = fauxMoteur();
    document.documentElement.dataset.animation = "complete";
    const r = creerRelief(boite, { mode: "apercu" }, fabrique)!;
    r.maj(SCENE);
    images(100);
    expect(appels.hauteurs).toEqual([]);
    r.detruire();
  });

  it("pas_de_montee_hors_niveau_complet", () => {
    const { appels, fabrique } = fauxMoteur();
    document.documentElement.dataset.animation = "legere";
    const r = creerRelief(boite, { mode: "centre" }, fabrique)!;
    r.maj(SCENE);
    images(100);
    expect(appels.hauteurs).toEqual([]);
    r.detruire();
  });
  it("pas_de_montee_si_fenetre_cachee_au_lancement", () => {
    const { appels, fabrique } = fauxMoteur();
    cache = true;
    const r = creerRelief(boite, { mode: "centre" }, fabrique)!;
    r.maj(SCENE);
    cache = false;
    document.dispatchEvent(new Event("visibilitychange"));
    images(100);
    expect(appels.hauteurs).toEqual([]);
    r.detruire();
  });
  it("montee_finie_si_le_niveau_passe_a_legere", async () => {
    const { appels, fabrique } = fauxMoteur();
    const r = creerRelief(boite, { mode: "centre" }, fabrique)!;
    r.maj(SCENE);
    images(80); // montée en cours
    document.documentElement.dataset.animation = "legere";
    await Promise.resolve(); // observateur de data-animation
    images(1);
    expect(dernier(appels.hauteurs)).toBe(1);
    const n = appels.hauteurs.length;
    images(30);
    expect(appels.hauteurs).toHaveLength(n);
    r.detruire();
  });
});
