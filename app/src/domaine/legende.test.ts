import { describe, expect, it } from "vitest";
import { carte, lieu } from "./essai";
import { legende } from "./legende";
import { vueJoueurs } from "./carte";
import type { Faction } from "../types";

const faction = (nom: string, groupe: string, ordre = 0): Faction => ({ nom, couleur: "#123456", groupe, motif: "", ordre });
const ids = (k: ReturnType<typeof carte>) => legende(k).flatMap((g) => g.factions.map(([id]) => id));

describe("legende", () => {
  it("legende_seulement_presentes", () => {
    const k = carte({
      factions: { a: faction("A", "Mages"), b: faction("B", "Mages"), c: faction("C", "Mages") },
      lieux: { l1: lieu({ faction: "a" }) },
      quartiers: { "1": { ar: 1, nom: "Q", controle: "b" } as never },
    });
    expect(ids(k)).toEqual(["a", "b"]);
  });
  it("legende_ordre_des_groupes", () => {
    const k = carte({
      factions: { x: faction("X", "Autres"), m: faction("M", "Mages"), v: faction("V", "Vampires") },
      lieux: { l1: lieu({ faction: "x" }), l2: lieu({ faction: "m" }), l3: lieu({ faction: "v" }) },
    });
    expect(legende(k).map((g) => g.groupe)).toEqual(["Mages", "Vampires", "Autres"]);
  });
  it("legende_en_apercu", () => {
    const k = carte({
      factions: { a: faction("A", "Mages"), cachee: faction("Cachée", "Vampires") },
      lieux: { l1: lieu({ faction: "a", pj: true }), l2: lieu({ faction: "cachee", pj: false }) },
    });
    expect(ids(vueJoueurs(k))).toEqual(["a"]);
  });
});
