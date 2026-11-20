import { describe, expect, it } from "vitest";
import { GEO, versXY } from "../domaine/carte";
import { arrondissement, carte, lieu, quartier } from "../domaine/essai";
import type { Faction } from "../types";
import { construireScene, etiquettesVisibles } from "./scene";

const fac = (couleur: string): Faction => ({ nom: "Faction d'essai", couleur, groupe: "Autres", motif: "", ordre: 1 });
const codes = Object.keys(GEO.qu);
const codeA = codes[0];
const codeB = codes[1];
const arB = GEO.qu[codeB].ar;

const carteEssai = () => carte({
  factions: { "essai-a": fac("#123456"), "essai-b": fac("#abcdef") },
  quartiers: {
    [codeA]: quartier({ ar: GEO.qu[codeA].ar, controle: "essai-a" }),
    [codeB]: quartier({ ar: arB, controle: "" }),
  },
  arrondissements: { [String(arB)]: arrondissement({ controle: "essai-b" }) },
  lieux: {
    revele: lieu({ nom: "Lieu essai", lon: 2.35, lat: 48.86, pj: true }),
    cache: lieu({ nom: "Lieu essai caché", lon: 2.3, lat: 48.85, pj: false }),
    dehors: lieu({ nom: "Lieu essai hors bornes", lon: 10, lat: 40, pj: true }),
  },
});

describe("scène de Paris", () => {
  it("quartier_controle_teinte_et_haut", () => {
    const s = construireScene(carteEssai(), "reveles");
    const z = s.quartiers.find((q) => q.code === codeA)!;
    expect(z.couleur).toBe("#123456");
    expect(z.hauteur).toBe(16);
    for (const q of s.quartiers.filter((q) => q.code !== codeA && q.code !== codeB)) {
      expect(q.couleur).toBeNull();
      expect(q.hauteur).toBe(7);
    }
  });

  it("controle_herite_de_l_arrondissement", () => {
    const z = construireScene(carteEssai(), "reveles").quartiers.find((q) => q.code === codeB)!;
    expect(z.couleur).toBe("#abcdef");
    expect(z.hauteur).toBe(16);
  });

  it("faction_supprimee_neutre", () => {
    const k = carteEssai();
    k.quartiers[codeA].controle = "disparue";
    const z = construireScene(k, "reveles").quartiers.find((q) => q.code === codeA)!;
    expect(z.couleur).toBeNull();
    expect(z.hauteur).toBe(7);
  });

  it("carte_absente", () => {
    const s = construireScene(null, "reveles");
    expect(s.quartiers).toHaveLength(codes.length);
    expect(s.quartiers.every((q) => q.couleur === null && q.hauteur === 7)).toBe(true);
    expect(s.lieux).toEqual([]);
  });

  it("lieux_reveles_seulement puis lieux_tous", () => {
    const r = construireScene(carteEssai(), "reveles").lieux;
    expect(r).toHaveLength(1);
    const [x, y] = versXY(2.35, 48.86);
    expect(r[0]).toEqual({ id: "revele", nom: "Lieu essai", x, y });
    const t = construireScene(carteEssai(), "tous").lieux;
    expect(t).toHaveLength(2);
    const c = t.find((l) => l.id === "cache")!;
    expect([c.x, c.y]).toEqual(versXY(2.3, 48.85));
    expect(construireScene(carteEssai(), "aucun").lieux).toEqual([]);
  });

  it("lieu_non_fini_ignore", () => {
    const k = carteEssai();
    k.lieux.nan = lieu({ lon: NaN, lat: 48.86, pj: true });
    expect(construireScene(k, "tous").lieux).toHaveLength(2);
  });

  it("contours_et_seine", () => {
    const s = construireScene(carteEssai(), "reveles");
    expect(s.contours).toHaveLength(Object.keys(GEO.arr).length);
    expect(s.seine.length).toBeGreaterThanOrEqual(10);
  });

  it("etiquettes_sans_chevauchement", () => {
    expect(etiquettesVisibles([
      { x: 0, y: 0, l: 50, h: 10 }, { x: 30, y: 5, l: 50, h: 10 }, { x: 100, y: 0, l: 50, h: 10 },
    ])).toEqual([true, false, true]);
    expect(etiquettesVisibles([{ x: 0, y: 0, l: 10, h: 10 }, { x: 13, y: 0, l: 10, h: 10 }], 4)).toEqual([true, false]);
  });
});
