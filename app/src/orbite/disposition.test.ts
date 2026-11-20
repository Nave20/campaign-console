import { describe, expect, it } from "vitest";
import { dispositionAccueil, dispositionOuverte, tailleCoeur, type Rect } from "./disposition";

const dedans = (r: Rect, L: number, H: number) => r.x >= 0 && r.y >= 0 && r.x + r.l <= L && r.y + r.h <= H;

describe("disposition", () => {
  it("accueil, six plans", () => {
    const rs = dispositionAccueil(6, 1400, 900);
    expect(rs).toHaveLength(6);
    for (const r of rs) {
      expect([r.l, r.h]).toEqual([250, 135]);
      expect(dedans(r, 1400, 900)).toBe(true);
    }
    expect(rs[0].x + 125).toBeCloseTo(700);
    expect(rs[0].y + 67.5).toBeLessThan(450);
  });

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
    const acc = dispositionAccueil(12, 1400, 900);
    expect(acc).toHaveLength(12);
    for (const r of acc) {
      expect(dedans(r, 1400, 900)).toBe(true);
      expect(r.l).toBeCloseTo((250 * 8) / 12);
      expect(r.h).toBeCloseTo((135 * 8) / 12);
    }
    const ouv = dispositionOuverte(12, 5, 1400, 900);
    const inactifs = ouv.filter((_, i) => i !== 5);
    expect(inactifs.filter((r) => r.x === 0)).toHaveLength(6);
    expect(inactifs.filter((r) => r.x > 0)).toHaveLength(5);
    for (const r of ouv) expect(r.y + r.h).toBeLessThanOrEqual(900);
  });
});

const distance = (r: Rect, cx: number, cy: number) =>
  Math.hypot(Math.max(r.x - cx, 0, cx - (r.x + r.l)), Math.max(r.y - cy, 0, cy - (r.y + r.h)));

describe("anneau du centre", () => {
  it("accueil_cartes_haut_et_bas_aux_bords", () => {
    const rs = dispositionAccueil(6, 1400, 900);
    expect(rs[0].y).toBeCloseTo(10);
    expect(rs[3].y + rs[3].h).toBeCloseTo(890);
  });

  it("taille_coeur_degage_les_cartes", () => {
    const rs = dispositionAccueil(6, 1536, 760);
    const S = tailleCoeur(rs, 1536, 760);
    expect(S).toBeLessThanOrEqual(470);
    for (const r of rs) expect(distance(r, 768, 380)).toBeGreaterThanOrEqual(S / 2 + 13 - 0.01);
  });

  it("taille_coeur_plafond_et_plancher", () => {
    expect(tailleCoeur(dispositionAccueil(6, 3000, 2000), 3000, 2000)).toBe(470);
    expect(tailleCoeur(dispositionAccueil(6, 700, 420), 700, 420)).toBe(260);
  });

  it("taille_coeur_generique", () => {
    const rs = dispositionAccueil(10, 1100, 700);
    const S = tailleCoeur(rs, 1100, 700);
    expect(S).toBeGreaterThan(260);
    expect(S).toBeLessThan(470);
    for (const r of rs) expect(distance(r, 550, 350)).toBeGreaterThanOrEqual(S / 2 + 13 - 0.01);
  });
});
