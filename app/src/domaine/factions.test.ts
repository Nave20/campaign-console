import { describe, expect, it } from "vitest";
import { directionDeForce, directionDeMaison, equilibre, factionsSansForce, groupesForces, maisonDeDirection, motAttitude } from "./factions";
import { campagne, direction } from "./essai";
import type { Force } from "../types";

const force = (groupe: string, ordre: number): Force => ({
  nom: "Force d'essai", groupe, rang_nom: "Rang", rang_base: 1, sous_groupes: [], places: {}, alias: [], a_part: [], ordre,
});
const c = campagne({
  forces: { hermes: force("Traditions", 0), akashite: force("Traditions", 1), camarilla: force("Vampires", 2) },
  directions: {
    hermes: direction({ groupe: "Traditions", ordre: 0 }),
    akashites: direction({ groupe: "Traditions", ordre: 1 }),
    camarilla: direction({ groupe: "Vampires", ordre: 4 }),
    tremere: direction({ groupe: "Vampires", ordre: 5 }),
    "marche-gris": direction({ groupe: "Autres", ordre: 7 }),
    turin: direction({ groupe: "Autres", ordre: 8 }),
  },
});

describe("factions", () => {
  it("motAttitude borne de -2 à 2", () => {
    expect(motAttitude(-5)).toBe("Hostile");
    expect(motAttitude(0)).toBe("Neutre");
    expect(motAttitude(9)).toBe("Allié");
  });
  it("equilibre", () => {
    const ds = [
      direction({ attitude: 1, tendance: "avancee" }),
      direction({ attitude: 2, tendance: "avancee" }),
      direction({ attitude: -1, tendance: "repli" }),
      direction({ groupe: "Vampires", attitude: 2, tendance: "offensive" }),
    ];
    expect(equilibre(ds)).toEqual({ total: 3, soutien: 2, parTendance: [["repli", 1], ["avancee", 2]] });
  });
  it("relie les identifiants qui diffèrent", () => {
    expect(directionDeForce(c, "akashite")?.[0]).toBe("akashites");
    expect(directionDeForce(c, "hermes")?.[0]).toBe("hermes");
    expect(directionDeForce(c, "independants")).toBeUndefined();
  });
  it("liste les factions sans force, par groupe et par ordre", () => {
    expect(factionsSansForce(c).map(([id]) => id)).toEqual(["tremere", "marche-gris", "turin"]);
    expect(factionsSansForce(c, "Autres").map(([id]) => id)).toEqual(["marche-gris", "turin"]);
  });
  it("ajoute le groupe Autres après les groupes des forces", () => {
    expect(groupesForces(c)).toEqual(["Traditions", "Vampires", "Autres"]);
  });
  it("sans faction orpheline, pas de groupe en plus", () => {
    expect(groupesForces({ ...c, directions: {} })).toEqual(["Traditions", "Vampires"]);
  });
  describe("factions rattachées à une maison", () => {
    const avecMaisons = campagne({
      forces: { ...c.forces, camarilla: { ...force("Vampires", 2), sous_groupes: ["Ventrue", "Tremere", "Nosferatu"] } },
      directions: { ...c.directions, nosferatu: direction({ groupe: "Vampires", ordre: 6 }) },
    });
    it("Tremere et Nosferatu ne sont plus à créer quand leur maison existe", () => {
      expect(factionsSansForce(avecMaisons).map(([id]) => id)).toEqual(["marche-gris", "turin"]);
      expect(factionsSansForce(c).map(([id]) => id)).toContain("tremere");
    });
    it("trouve la faction d'une maison et la maison d'une faction", () => {
      expect(directionDeMaison(avecMaisons, "camarilla", "Tremere")?.[0]).toBe("tremere");
      expect(directionDeMaison(avecMaisons, "camarilla", "Ventrue")).toBeUndefined();
      expect(maisonDeDirection(avecMaisons, "nosferatu")).toEqual({ force: "camarilla", maison: "Nosferatu" });
      expect(maisonDeDirection(c, "tremere")).toBeUndefined();
    });
  });
});
