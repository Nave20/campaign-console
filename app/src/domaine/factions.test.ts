import { describe, expect, it } from "vitest";
import { equilibre, motAttitude } from "./factions";
import { direction } from "./essai";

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
});
