import { describe, expect, it } from "vitest";
import { IDS_INSIGNES, nomInsigne, svgInsigne } from "./insignes";

describe("insignes", () => {
  it("9 planètes puis 30 écussons", () => {
    expect(IDS_INSIGNES).toHaveLength(39);
    expect(IDS_INSIGNES[0]).toBe("p1");
    expect(IDS_INSIGNES[9]).toBe("e01");
    expect(IDS_INSIGNES[38]).toBe("e30");
  });

  it("un dessin pour chaque insigne, rien pour un identifiant inconnu", () => {
    for (const id of IDS_INSIGNES) expect(svgInsigne(id, "currentColor", 20)).toMatch(/^<svg /);
    expect(svgInsigne("e31", "red", 20)).toBe("");
    expect(svgInsigne("", "red", 20)).toBe("");
    expect(svgInsigne(undefined, "red", 20)).toBe("");
  });

  it("noms lisibles", () => {
    expect(nomInsigne("p3")).toBe("Terre");
    expect(nomInsigne("e07")).toBe("Écusson 7");
    expect(nomInsigne("x")).toBe("");
  });
});
