import { describe, expect, it } from "vitest";
import type { Force, Occupant, Unite } from "../types";
import { cabales, nomDepuisUnite, pourOnglet, resumeForces, type Cabale } from "./cabales";
import { campagne, unite } from "./essai";

function force(f: Partial<Force> = {}): Force {
  return {
    nom: "Force d'essai", groupe: "Groupe A", rang_nom: "Arété", rang_base: 3, sous_groupes: [],
    places: { "": { "3": 2 } }, alias: [], a_part: [], ordre: 0, ...f,
  };
}

function occupant(o: Partial<Occupant> = {}): Occupant {
  return { force: "f1", sous_groupe: "", rang: 3, nom: "Occupant d'essai", nature: "pnj", role: "", cabale: "", note: "", ...o };
}

const base = (occupants: Record<string, Occupant>) => campagne({ forces: { f1: force() }, occupants });

describe("nomDepuisUnite", () => {
  it.each([
    ["Rédempteurs de Mercure", "Mercure"], ["Rédempteurs de la Terre", "Terre"],
    ["Rédempteurs d'Uranus", "Uranus"], ["Rédempteur de Pluton (Konstantin Varga)", "Pluton"],
    ["Rédempteurs de Mars", "Mars"], ["Parlesonges", null], ["Anarchs de Dalia Nakache", null],
  ])("%s → %s", (n, attendu) => expect(nomDepuisUnite(n)).toBe(attendu));
});

describe("cabales", () => {
  it("regroupe sans tenir compte de la casse ni des espaces, nomme par la forme la plus fréquente", () => {
    const r = cabales(base({
      a: occupant({ cabale: "Mercure" }), b: occupant({ cabale: "Mercure" }), c: occupant({ cabale: "mercure " }),
    }), null);
    expect(r).toHaveLength(1);
    expect(r[0].nom).toBe("Mercure");
    expect(r[0].cle).toBe("mercure");
    expect(r[0].membres).toHaveLength(3);
  });

  it("ignore les cabales vides ou blanches et les occupants d'une force inconnue", () => {
    const r = cabales(base({
      a: occupant({ cabale: "" }), b: occupant({ cabale: "   " }), c: occupant({ force: "fantome", cabale: "X" }),
    }), null);
    expect(r).toEqual([]);
  });

  it("trie les membres par rang décroissant puis par nom, sans nom en dernier", () => {
    const r = cabales(base({
      a: occupant({ cabale: "K", rang: 3, nom: "Zoé" }), b: occupant({ cabale: "K", rang: 4, nom: "Yann" }),
      c: occupant({ cabale: "K", rang: 3, nom: "" }), d: occupant({ cabale: "K", rang: 3, nom: "Alix" }),
    }), null);
    expect(r[0].membres.map(([id]) => id)).toEqual(["b", "d", "a", "c"]);
  });

  it("marque redempteurs par la nature d'un membre, sans unités", () => {
    const r = cabales(base({
      a: occupant({ cabale: "Mercure", nature: "redempteur" }), b: occupant({ cabale: "Mercure" }),
      c: occupant({ cabale: "Porcelaine", nature: "pnj" }),
    }), null);
    const m = r.find((x) => x.cle === "mercure")!;
    const p = r.find((x) => x.cle === "porcelaine")!;
    expect(m.redempteurs).toBe(true);
    expect(m.uniteId).toBeNull();
    expect(m.ordre).toBeNull();
    expect(p.redempteurs).toBe(false);
  });

  it("rattache l'unité par son nom, pas par son identifiant", () => {
    const unites: Record<string, Unite> = {
      "r-terre": unite({ nom: "Rédempteurs de Mars", groupe: "Rédempteurs", ordre: 4 }),
      "t-x": unite({ nom: "Rédempteurs de X", groupe: "Traditions", ordre: 9 }),
    };
    const r = cabales(base({
      a: occupant({ cabale: "Mars" }), b: occupant({ cabale: "X" }), c: occupant({ cabale: "Terre" }),
    }), unites);
    const mars = r.find((x) => x.cle === "mars")!;
    expect(mars.uniteId).toBe("r-terre");
    expect(mars.ordre).toBe(4);
    expect(mars.redempteurs).toBe(true);
    const x = r.find((k) => k.cle === "x")!;
    expect(x.uniteId).toBeNull();
    expect(x.redempteurs).toBe(false);
    expect(r.find((k) => k.cle === "terre")!.uniteId).toBeNull();
  });

  it("crée une cabale vide pour une unité de Rédempteurs sans membre", () => {
    const unites = { s1: unite({ nom: "Rédempteurs de Saturne", groupe: "Rédempteurs", ordre: 6 }) };
    const r = cabales(base({}), unites);
    expect(r).toEqual([
      { cle: "saturne", nom: "Saturne", redempteurs: true, membres: [], uniteId: "s1", ordre: 6 },
    ]);
  });
});

function cab(c: Partial<Cabale>): Cabale {
  return { cle: "k", nom: "K", redempteurs: false, membres: [], uniteId: null, ordre: null, ...c };
}

describe("pourOnglet", () => {
  const cs = [
    cab({ cle: "b", nom: "B", redempteurs: true, ordre: 2 }),
    cab({ cle: "z", nom: "Z", redempteurs: true, ordre: null }),
    cab({ cle: "a", nom: "A", redempteurs: true, ordre: 1 }),
    cab({ cle: "y", nom: "Y" }), cab({ cle: "c", nom: "C" }),
  ];

  it("redempteurs : seulement les cabales de Rédempteurs, par ordre d'unité puis par nom", () => {
    const r = pourOnglet(cs, "redempteurs");
    expect(r.redempteurs.map((x) => x.nom)).toEqual(["A", "B", "Z"]);
    expect(r.autres).toEqual([]);
  });

  it("cabales : Rédempteurs dans le même ordre, autres par nom", () => {
    const r = pourOnglet(cs, "cabales");
    expect(r.redempteurs.map((x) => x.nom)).toEqual(["A", "B", "Z"]);
    expect(r.autres.map((x) => x.nom)).toEqual(["C", "Y"]);
  });
});

describe("resumeForces", () => {
  it("compte par force, la plus nombreuse d'abord, ×n au-delà de un", () => {
    const forces = {
      eth: force({ nom: "Fils de l'Éther" }), her: force({ nom: "Ordre d'Hermès" }),
    };
    const ms: [string, Occupant][] = [
      ["a", occupant({ force: "eth" })], ["b", occupant({ force: "her" })], ["c", occupant({ force: "her" })],
      ["d", occupant({ force: "fantome" })],
    ];
    expect(resumeForces(ms, forces)).toBe("Hermès ×2, Éther");
  });

  it("renvoie une chaîne vide sans force connue", () => {
    expect(resumeForces([], {})).toBe("");
  });
});
