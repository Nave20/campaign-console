import { describe, expect, it } from "vitest";
import type { Force, Occupant } from "../types";
import { campagne, unite } from "./essai";
import { membresUnite } from "./membres";

function force(f: Partial<Force> = {}): Force {
  return {
    nom: "Force d'essai", groupe: "Groupe A", rang_nom: "Arété", rang_base: 3, sous_groupes: [],
    places: { "": { "3": 2 } }, alias: [], a_part: [], ordre: 0, ...f,
  };
}

function occupant(o: Partial<Occupant> = {}): Occupant {
  return { force: "hermes", sous_groupe: "", rang: 3, nom: "Occupant d'essai", nature: "pnj", role: "", cabale: "", note: "", ...o };
}

const c = campagne({
  forces: {
    hermes: force({ nom: "Ordre d'Hermès", alias: ["Ordre d'Hermes", "Hermétiques"], sous_groupes: ["Bonisagus", "Sans maison"] }),
    choeur: force({ nom: "Chœur céleste", alias: ["Choeur céleste"] }),
  },
  occupants: {
    a: occupant({ sous_groupe: "Bonisagus", nom: "Alma", rang: 5, cabale: "Mercure" }),
    b: occupant({ sous_groupe: "Bonisagus", nom: "", rang: 5 }),
    c: occupant({ sous_groupe: "Bonisagus", nom: "Zoé", rang: 7 }),
    d: occupant({ sous_groupe: "Sans maison", nom: "Sylvain" }),
    e: occupant({ force: "choeur", nom: "Ange" }),
  },
});
const ids = (r: ReturnType<typeof membresUnite>) => r?.membres.map(([id]) => id);

describe("membresUnite", () => {
  it("unité de Rédempteurs : la cabale", () => {
    const r = membresUnite(c, unite({ nom: "Rédempteurs de Mercure", groupe: "Rédempteurs" }));
    expect(r?.cible).toEqual({ cabale: "Mercure" });
    expect(ids(r)).toEqual(["a"]);
  });
  it("force par son nom", () => {
    const r = membresUnite(c, unite({ nom: "Chœur céleste" }));
    expect(r?.cible).toEqual({ force: "choeur", sousGroupe: null });
    expect(ids(r)).toEqual(["e"]);
  });
  it("force par un alias", () => {
    expect(membresUnite(c, unite({ nom: "Choeur celeste" }))?.cible).toEqual({ force: "choeur", sousGroupe: null });
  });
  it("Maison Bonisagus : sous-groupe, doublon avec la cabale voulu, tri", () => {
    const r = membresUnite(c, unite({ nom: "Maison Bonisagus" }));
    expect(r?.cible).toEqual({ force: "hermes", sousGroupe: "Bonisagus" });
    expect(ids(r)).toEqual(["c", "a", "b"]);
  });
  it("Hermétiques sans maison", () => {
    const r = membresUnite(c, unite({ nom: "Hermétiques sans maison" }));
    expect(r?.cible).toEqual({ force: "hermes", sousGroupe: "Sans maison" });
    expect(ids(r)).toEqual(["d"]);
  });
  it("cabale sans occupant : liste vide", () => {
    expect(membresUnite(c, unite({ nom: "Rédempteurs de Saturne", groupe: "Rédempteurs" }))).toEqual({ cible: { cabale: "Saturne" }, membres: [] });
  });
  it("aucune correspondance : null", () => {
    expect(membresUnite(c, unite({ nom: "Les rats de Madame DeFarge" }))).toBeNull();
  });
  it("le nom d'une force l'emporte sur le sous-groupe homonyme d'une force antérieure", () => {
    const k = campagne({
      forces: { a: force({ nom: "Camarilla", sous_groupes: ["Brujah"] }), b: force({ nom: "Brujah" }) },
      occupants: { x: occupant({ force: "b" }) },
    });
    expect(membresUnite(k, unite({ nom: "Brujah" }))?.cible).toEqual({ force: "b", sousGroupe: null });
  });
  it("sous-groupe présent dans deux forces : null", () => {
    const k = campagne({
      forces: { a: force({ nom: "Camarilla", sous_groupes: ["Brujah"] }), b: force({ nom: "Anarchs", sous_groupes: ["Brujah"] }) },
    });
    expect(membresUnite(k, unite({ nom: "Brujah" }))).toBeNull();
  });
});
