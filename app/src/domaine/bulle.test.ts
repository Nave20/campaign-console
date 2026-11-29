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

  it("bulle_haute_sous_la_barre_ne_couvre_pas_l_ancre", () => {
    // écran utile sous le haut flottant (barre et messages), bulle plus haute que lui
    const ecran: Boite = { x: 0, y: 56, l: 1280, h: 644 };
    const ancre: [number, number] = [400, 250];
    const r = placerBulle(ancre, { l: 360, h: 676 }, ecran, []);
    expect(["droite", "gauche"]).toContain(r.cote);
    expect(r.y).toBeGreaterThanOrEqual(56);
    expect(r.h).toBeLessThanOrEqual(644);
    const contient = ancre[0] >= r.x && ancre[0] <= r.x + r.l && ancre[1] >= r.y && ancre[1] <= r.y + r.h;
    expect(contient).toBe(false);
  });

  it("bulle_egalite_prefere_un_cote_qui_tient", () => {
    // un obstacle couvre tout l'écran : recouvrement égal partout ; droite ne tient pas (ancre au bord droit)
    const tout: Boite = { x: 0, y: 0, l: 1400, h: 900 };
    const r = placerBulle([1350, 450], TAILLE, ECRAN, [tout]);
    expect(r.cote).toBe("gauche");
    expect(r.x + r.l).toBe(1336);
  });

  it("bulle_ancre_au_dessus_de_l_ecran_s_ouvre_dessous", () => {
    // bulle des factions : ancre sous le bouton de la barre, donc au-dessus de l'écran utile
    const ecran: Boite = { x: 12, y: 62, l: 1256, h: 626 };
    const r = placerBulle([900, 50], { l: 360, h: 400 }, ecran, []);
    expect(r.cote).toBe("dessous");
    expect(r.y).toBe(76);
  });

  it("bulle_ancre_hors_vue", () => {
    const r = placerBulle([-500, 300], TAILLE, ECRAN, []);
    expect(r.x).toBeGreaterThanOrEqual(0);
    expect(r.x + r.l).toBeLessThanOrEqual(1400);
    expect(r.y).toBeGreaterThanOrEqual(0);
    expect(r.y + r.h).toBeLessThanOrEqual(900);
  });
});
