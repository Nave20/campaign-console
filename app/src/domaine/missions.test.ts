import { describe, expect, it } from "vitest";
import type { MissionSuivie, Missions } from "../types";
import { enCours, facesDepuisTexte, objectifAtteint, reussitesDe, total } from "./missions";

const jet = (reussites: number) => ({ id: "j", date: "2019-04-24", par: "MJ", des: [], reussites, note: "" });
const mission = (objectif: number): MissionSuivie => ({ titre: "T", difficulte: 7, objectif, debut: "2019-04-24", jets: [jet(2), jet(3), jet(-1)] });

describe("missions", () => {
  it("facesDepuisTexte lit les faces", () => {
    expect(facesDepuisTexte("6")).toEqual([6]);
    expect(facesDepuisTexte("9 3,10 ; 1")).toEqual([9, 3, 10, 1]);
    expect(facesDepuisTexte("")).toEqual([]);
    expect(facesDepuisTexte("30 x".replace("30 x", "6 ".repeat(30)))).toHaveLength(30);
  });
  it("facesDepuisTexte refuse", () => {
    for (const t of ["6 11", "abc", "0", "6.5", "6 ".repeat(31)]) expect(facesDepuisTexte(t)).toBeNull();
  });
  it("reussitesDe", () => {
    expect(reussitesDe([6], 8)).toBe(0);
    expect(reussitesDe([8], 8)).toBe(1);
    expect(reussitesDe([10], 8)).toBe(2);
    expect(reussitesDe([1], 8)).toBe(-1);
    expect(reussitesDe([9, 3, 10, 1], 7)).toBe(2);
    expect(reussitesDe([], 7)).toBe(0);
  });
  it("total et objectifAtteint", () => {
    expect(total(mission(4))).toBe(4);
    expect(objectifAtteint(mission(4))).toBe(true);
    expect(objectifAtteint(mission(5))).toBe(false);
  });
  it("enCours", () => {
    const ms: Missions = { version: 1, missions: { a: { en_cours: mission(4), historique: [] }, b: { en_cours: null, historique: [] } } };
    expect(enCours(ms, "a")).toBe(ms.missions.a.en_cours);
    expect(enCours(ms, "b")).toBeNull();
    expect(enCours(ms, "z")).toBeNull();
    expect(enCours(null, "a")).toBeNull();
  });
});
