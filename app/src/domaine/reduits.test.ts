import { describe, expect, it } from "vitest";
import { resumeCarte } from "./reduits";
import { carte, lieu } from "./essai";

const lieux = Object.fromEntries(Array.from({ length: 66 }, (_, i) => [`l${i}`, lieu({ pj: i < 40 })]));
const egal = (egalite: string[]) => ({ camp: null, egalite, tranche: false });

describe("resumeCarte", () => {
  it("sans égalité : le compte des lieux", () => {
    expect(resumeCarte({ c: null, u: null, k: carte({ lieux }) }).lignes).toEqual(["40 lieux révélés sur 66"]);
  });

  it("une égalité : l'arrondissement et les camps, le compte des lieux passe dans les chiffres", () => {
    const k = carte({ lieux, camps: { "9": egal(["Bleus", "Rouges"]) } });
    const r = resumeCarte({ c: null, u: null, k });
    expect(r.lignes[0]).toBe("9e à trancher");
    expect(r.lignes[1]).toBe("Bleus et Rouges à égalité");
    expect(r.chiffres).toBe("40 lieux révélés sur 66");
  });

  it("trois camps à égalité : liste jointe", () => {
    const k = carte({ lieux, camps: { "9": egal(["Bleus", "Rouges", "Verts"]) } });
    expect(resumeCarte({ c: null, u: null, k }).lignes[1]).toBe("Bleus, Rouges et Verts à égalité");
  });

  it("plusieurs égalités : le nombre et la liste", () => {
    const k = carte({ lieux, camps: { "13": egal(["A", "B"]), "7": egal(["A", "B"]), "9": egal(["A", "B"]) } });
    const r = resumeCarte({ c: null, u: null, k });
    expect(r.lignes).toEqual(["3 arrondissements à trancher", "7e, 9e, 13e"]);
  });
});
