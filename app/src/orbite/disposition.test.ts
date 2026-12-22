import { describe, expect, it } from "vitest";
import { angleCarte, carteBasse, dispositionAccueil, dispositionOuverte, rayonAccueil, tailleCoeur, SEUIL_SERRE, type Rect } from "./disposition";

const dedans = (r: Rect, L: number, H: number) => r.x >= -1e-9 && r.y >= -1e-9 && r.x + r.l <= L + 1e-9 && r.y + r.h <= H + 1e-9;

describe("disposition", () => {
  it("ouvert, bords", () => {
    const rs = dispositionOuverte(6, 1, 1400, 900);
    expect(rs[1].x).toBeCloseTo(238 + 24);
    const inactifs = rs.filter((_, i) => i !== 1);
    expect(inactifs.filter((r) => r.x === 0)).toHaveLength(3);
    expect(inactifs.filter((r) => Math.abs(r.x - (1400 - 238)) < 0.01)).toHaveLength(2);
  });

  it("sept plans", () => {
    const rs = dispositionOuverte(7, 0, 1400, 900).slice(1);
    expect(rs.filter((r) => r.x === 0)).toHaveLength(3);
    expect(rs.filter((r) => r.x > 0)).toHaveLength(3);
  });

  it("douze plans", () => {
    const ouv = dispositionOuverte(12, 5, 1400, 900);
    const inactifs = ouv.filter((_, i) => i !== 5);
    expect(inactifs.filter((r) => r.x === 0)).toHaveLength(6);
    expect(inactifs.filter((r) => r.x > 0)).toHaveLength(5);
    for (const r of ouv) expect(r.y + r.h).toBeLessThanOrEqual(900);
  });
});

const distance = (r: Rect, cx: number, cy: number) =>
  Math.hypot(Math.max(r.x - cx, 0, cx - (r.x + r.l)), Math.max(r.y - cy, 0, cy - (r.y + r.h)));

const centre = (r: Rect) => ({ x: r.x + r.l / 2, y: r.y + r.h / 2 });
const chevauche = (a: Rect, b: Rect) => a.x < b.x + b.l && b.x < a.x + a.l && a.y < b.y + b.h && b.y < a.y + a.h;
const aucunChevauchement = (rs: Rect[]) => {
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) expect(chevauche(rs[i], rs[j])).toBe(false);
};

describe("accueil : cercle", () => {
  it("cercle : toutes les cartes à la même distance du centre", () => {
    const rs = dispositionAccueil(8, 1372, 827);
    const r = rayonAccueil(8, 1372, 827);
    for (const c of rs.map(centre)) expect(Math.hypot(c.x - 686, c.y - 413.5)).toBeCloseTo(r, 2);
  });

  it("cercle : aucune carte en haut ni en bas", () => {
    for (const n of [6, 8, 12]) {
      for (const r of dispositionAccueil(n, 1372, 827)) expect(centre(r).x).not.toBeCloseTo(686, 3);
    }
  });

  it("cercle : les angles suivent angleCarte", () => {
    expect(angleCarte(0, 6)).toBeCloseTo(-Math.PI / 2 - Math.PI / 6);
    expect(angleCarte(1, 6)).toBeCloseTo(-Math.PI / 2 + Math.PI / 6);
  });

  it("cercle : aucune carte n'en chevauche une autre", () => {
    const cas: [number, number, number][] = [[8, 1372, 827], [8, 1072, 627], [6, 1372, 827], [7, 1372, 827], [12, 1372, 827]];
    for (const [n, L, H] of cas) {
      const rs = dispositionAccueil(n, L, H);
      aucunChevauchement(rs);
      for (const r of rs) expect(dedans(r, L, H)).toBe(true);
    }
  });

  it("cercle : cartes basses sous le seuil", () => {
    expect(SEUIL_SERRE).toBe(640);
    expect(dispositionAccueil(8, 1072, 627)[0].h).toBe(124);
    expect(dispositionAccueil(8, 1372, 827)[0].h).toBe(160);
  });

  it("carteBasse : vrai quand les cartes calculées sont plus basses que la hauteur basse", () => {
    expect(carteBasse(dispositionAccueil(9, 1242, 647))).toBe(true);
    expect(carteBasse(dispositionAccueil(8, 1882, 1007))).toBe(false);
    expect(carteBasse(dispositionAccueil(8, 1072, 627))).toBe(false);
    expect(carteBasse([])).toBe(false);
  });
});

describe("anneau du centre", () => {
  it("cœur : dégagé des cartes", () => {
    for (const [L, H] of [[1372, 827], [1072, 627]]) {
      const rs = dispositionAccueil(8, L, H);
      const S = tailleCoeur(rs, L, H);
      expect(S).toBeGreaterThanOrEqual(260);
      expect(S).toBeLessThanOrEqual(470);
      for (const r of rs) expect(distance(r, L / 2, H / 2)).toBeGreaterThanOrEqual(S / 2);
    }
  });

  it("taille_coeur_plafond_et_plancher", () => {
    expect(tailleCoeur(dispositionAccueil(6, 3000, 2000), 3000, 2000)).toBe(470);
    expect(tailleCoeur(dispositionAccueil(6, 700, 420), 700, 420)).toBe(260);
  });
});

describe("accueil : huit cartes", () => {
  it("huit cartes sans chevauchement, dans la scène, de taille positive", () => {
    for (const [L, H] of [[1242, 647], [1882, 1007]]) {
      const rs = dispositionAccueil(8, L, H);
      expect(rs).toHaveLength(8);
      for (const r of rs) {
        expect(dedans(r, L, H)).toBe(true);
        expect(r.h).toBeGreaterThan(0);
        expect(r.l).toBeGreaterThanOrEqual(120);
      }
      for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) expect(chevauche(rs[i], rs[j])).toBe(false);
    }
  });

  it("jamais de dimension nulle ou négative, de 1 à 12 plans", () => {
    for (const [L, H] of [[1242, 647], [1882, 1007]]) {
      for (let n = 1; n <= 12; n++) for (const r of dispositionAccueil(n, L, H)) {
        expect(r.h).toBeGreaterThan(0);
        expect(r.l).toBeGreaterThan(0);
      }
    }
  });
});
