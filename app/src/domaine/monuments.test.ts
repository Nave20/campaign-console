import { describe, expect, it } from "vitest";
import { versLonLat, versXY } from "./carte";
import { carte, lieu } from "./essai";
import { fusions, GLYPHES, MONUMENTS, REPERES_ARR, TYPES_MONUMENT } from "./monuments";

const surNotreDame = (dx: number, extra = {}) => {
  const [lon, lat] = versLonLat(MONUMENTS[0].x + dx, MONUMENTS[0].y);
  return lieu({ type: "node", lon, lat, ...extra });
};

describe("monuments", () => {
  it("monuments_25", () => {
    expect(MONUMENTS).toHaveLength(25);
    for (const m of MONUMENTS) {
      expect(GLYPHES[m.type]).toBeTruthy();
      expect(TYPES_MONUMENT[m.type]).toBeTruthy();
    }
    expect(Object.keys(REPERES_ARR).map(Number).sort((a, b) => a - b)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1));
  });
  it("monument_position", () => {
    const [x, y] = versXY(2.3499, 48.853);
    expect(MONUMENTS[0].nom).toBe("Notre-Dame");
    expect(MONUMENTS[0].x).toBeCloseTo(x, 9);
    expect(MONUMENTS[0].y).toBeCloseTo(y, 9);
  });
  it("fusion_sous_le_rayon", () => {
    expect(fusions(carte({ lieux: { a: surNotreDame(3) } })).get("a")).toBe(0);
    expect(fusions(carte({ lieux: { a: surNotreDame(10) } })).has("a")).toBe(false);
  });
  it("fusion_jamais_une_porte", () => {
    expect(fusions(carte({ lieux: { a: surNotreDame(0, { type: "porte" }) } })).size).toBe(0);
  });
  it("fusion_un_lieu_par_monument", () => {
    const f = fusions(carte({ lieux: { a: surNotreDame(1), b: surNotreDame(2) } }));
    expect([...f.keys()]).toEqual(["a"]);
  });
});
