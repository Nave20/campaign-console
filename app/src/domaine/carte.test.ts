// @vitest-environment node
import { describe, expect, it } from "vitest";
// Pas de @types/node dans le projet : on déclare le peu qu'on utilise.
// @ts-expect-error type error without @types/node package
import { pathToFileURL } from "node:url";
import { anneaux, aTrancher, campDe, centreArrondissement, chercherLieux, controleQuartier, dansBornes, GEO, ordinal, quartierEn, slugCamp, versLonLat, versXY, vueJoueurs } from "./carte";
import { arrondissement as arr, carte, lieu, quartier } from "./essai";
import type { Faction } from "../types";

declare const process: { env: Record<string, string | undefined> };

const faction: Faction = { nom: "Faction d'essai", couleur: "#123456", groupe: "Autres", motif: "", ordre: 1 };

const carteEssai = () => carte({
  lieux: {
    visible: lieu({ nom: "Lieu révélé", type: "node", texte: "secret MJ", texte_joueurs: "vu des joueurs", pj: true }),
    cache: lieu({ nom: "Lieu caché", texte: "autre secret", pj: false }),
  },
  factions: { f1: faction },
  arrondissements: { "1": arr({ controle: "cercle", titre: "Titre", notes: "note MJ" }) },
  quartiers: { "5": quartier({ controle: "", notes: "note MJ" }) },
});

describe("carte", () => {
  it("projection", () => {
    expect(versXY(GEO.lon0, GEO.lat1)).toEqual([0, 0]);
    const [x, y] = versXY(2.35, 48.86);
    expect(x).toBeGreaterThanOrEqual(0);
    expect(x).toBeLessThanOrEqual(GEO.W);
    expect(y).toBeGreaterThanOrEqual(0);
    expect(y).toBeLessThanOrEqual(GEO.H);
  });

  it("vue_joueurs_filtre", () => {
    const v = vueJoueurs(carteEssai());
    expect(Object.keys(v.lieux)).toEqual(["visible"]);
    expect(v.lieux.visible.texte).toBe("vu des joueurs");
    expect("texte_joueurs" in v.lieux.visible).toBe(false);
    const s = JSON.stringify(v);
    expect(s).not.toContain("secret MJ");
    expect(s).not.toContain("cache");
    expect(s).not.toContain("note MJ");
  });

  const racine = process.env.CC_MODULE_FOUNDRY;
  it.skipIf(!racine)(
    racine ? "vue_joueurs_identique_au_module" : "vue_joueurs_identique_au_module (sauté : CC_MODULE_FOUNDRY absent)",
    async () => {
      const url = (pathToFileURL(`${racine}/scripts/carte.mjs`) as { href: string }).href;
      const mod = await import(/* @vite-ignore */ url);
      const k = carteEssai();
      const { territoires: _exclu, ...attendu } = mod.filtrer(k);
      void _exclu;
      const vue = vueJoueurs(k);
      for (const cle of ["lieux", "factions", "arrondissements", "quartiers"] as const) {
        expect(vue[cle]).toEqual(attendu[cle]);
        expect(JSON.stringify(vue[cle])).toBe(JSON.stringify(attendu[cle]));
      }
    },
  );

  it("controle_herite", () => {
    const k = carte({ arrondissements: { "3": arr({ controle: "cercle" }) }, quartiers: { "9": quartier({ ar: 3 }) } });
    expect(controleQuartier(k, "9")).toBe("cercle");
    expect(controleQuartier(k, "inconnu")).toBe("");
  });

  it("recherche", () => {
    const k = carte({ lieux: { a: lieu({ nom: "Église Neuve d'essai" }) } });
    expect(chercherLieux(k, "eglise neuve").map(([id]) => id)).toEqual(["a"]);
    expect(chercherLieux(k, "eglise vieille")).toEqual([]);
  });
});

describe("projection inverse et quartier sous un point", () => {
  it("aller_retour_projection", () => {
    const [lon, lat] = versLonLat(...versXY(2.35, 48.86));
    expect(lon).toBeCloseTo(2.35, 9);
    expect(lat).toBeCloseTo(48.86, 9);
  });
  it("quartier_au_centre", () => {
    const tous = Object.entries(GEO.qu);
    const trouves = tous.filter(([code, q]) => quartierEn(q.cx, q.cy) === code);
    expect(tous).toHaveLength(80);
    expect(trouves).toHaveLength(80);
    for (const [, q] of tous) {
      const r = quartierEn(q.cx, q.cy);
      if (r !== null) expect(GEO.qu[r].ar).toBe(q.ar);
    }
  });
  it("traces_en_M_L_Z", () => {
    for (const q of Object.values(GEO.qu)) expect(q.d).not.toMatch(/[^MLZ\d\s,.\-eE]/);
  });
  it("hors_de_paris", () => {
    expect(quartierEn(-1000, -1000)).toBeNull();
  });
  it("bornes", () => {
    expect(dansBornes(2.35, 48.86)).toBe(true);
    expect(dansBornes(2.15, 48.78)).toBe(true);
    expect(dansBornes(2.55, 48.95)).toBe(true);
    expect(dansBornes(2.6, 48.86)).toBe(false);
    expect(dansBornes(2.35, 48.7)).toBe(false);
  });
});

describe("camps des arrondissements", () => {
  const neutre = { camp: null, egalite: [], tranche: false };
  const egal = { camp: null, egalite: ["Bleus", "Rouges"], tranche: false };

  it("aTrancher : égalités sans camp, triées, sans les tranchées ni les neutres", () => {
    const k = carte({ camps: { "13": egal, "7": egal, "9": egal, "2": { camp: "Bleus", egalite: ["Bleus", "Rouges"], tranche: true }, "4": neutre } });
    expect(aTrancher(k)).toEqual([7, 9, 13]);
    expect(campDe(k, 7)).toBe(egal);
  });

  it("carte sans camps : aucun arrondissement à trancher", () => {
    for (const k of [null, carte()]) {
      expect(aTrancher(k)).toEqual([]);
      expect(campDe(k, 5)).toEqual(neutre);
    }
  });

  it("ordinal", () => {
    expect(ordinal(1)).toBe("1er");
    expect(ordinal(2)).toBe("2e");
    expect(ordinal(9)).toBe("9e");
    expect(ordinal(20)).toBe("20e");
  });
});

describe("slugCamp et centreArrondissement", () => {
  it("slugCamp : minuscules, sans accents, tout autre signe en tiret", () => {
    expect(slugCamp("Technocratie")).toBe("technocratie");
    expect(slugCamp("Fées d'hiver")).toBe("fees-d-hiver");
  });

  it("centreArrondissement(1) tombe dans le rectangle englobant du tracé du 1er", () => {
    const pts = anneaux(GEO.arr["1"].d)[0];
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const [cx, cy] = centreArrondissement("1");
    expect(cx).toBeGreaterThanOrEqual(Math.min(...xs));
    expect(cx).toBeLessThanOrEqual(Math.max(...xs));
    expect(cy).toBeGreaterThanOrEqual(Math.min(...ys));
    expect(cy).toBeLessThanOrEqual(Math.max(...ys));
  });
});
