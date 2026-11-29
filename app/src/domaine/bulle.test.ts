import { describe, expect, it } from "vitest";
import { type Boite, placerBulle } from "./bulle";

const ECRAN: Boite = { x: 0, y: 0, l: 1400, h: 900 };
const TAILLE = { l: 300, h: 200 };

function recoupe(a: Boite, b: Boite): boolean {
  return a.x < b.x + b.l && b.x < a.x + a.l && a.y < b.y + b.h && b.y < a.y + a.h;
}

describe("placerBulle", () => {
  it("bulle_a_droite_par_defaut", () => {
    const r = placerBulle([100, 300], TAILLE, ECRAN, []);
    expect(r.cote).toBe("droite");
    expect(r.x).toBe(114);
    expect(r.y).toBe(200); // centrée verticalement sur l'ancre
  });

  it("bulle_a_gauche_pres_du_bord", () => {
    const r = placerBulle([1300, 300], TAILLE, ECRAN, []);
    expect(r.cote).toBe("gauche");
    expect(r.x + r.l).toBe(1286);
  });

  it("bulle_evite_un_obstacle", () => {
    // Une ancre posée sur la légende ne peut pas être évitée : on la met juste au-dessus.
    const legende: Boite = { x: 0, y: 600, l: 400, h: 300 };
    const r = placerBulle([100, 560], TAILLE, ECRAN, [legende]);
    expect(recoupe(r, legende)).toBe(false);
    expect(r.cote).toBe("dessus");
    expect(r.x).toBe(0); // décalée pour rester dans l'écran
  });

  it("bulle_sans_cote_libre_prend_le_moindre_recouvrement", () => {
    const legende: Boite = { x: 0, y: 600, l: 400, h: 300 };
    const r = placerBulle([100, 700], TAILLE, ECRAN, [legende]);
    expect(r.cote).toBe("dessus");
  });

  it("bulle_plus_haute_que_l_ecran", () => {
    const r = placerBulle([100, 300], { l: 360, h: 1200 }, { x: 0, y: 0, l: 1400, h: 700 }, []);
    expect(r.h).toBe(700);
    expect(r.y).toBe(0);
  });

  it("bulle_ancre_hors_vue", () => {
    const r = placerBulle([-500, 300], TAILLE, ECRAN, []);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.l).toBeLessThanOrEqual(1400);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.y + r.h).toBeLessThanOrEqual(900);
  });
});
