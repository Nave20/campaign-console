import { describe, expect, it } from "vitest";
import { versXY } from "./carte";
import { carte, lieu } from "./essai";
import { ellipseRoyaume, ID_ROYAUME } from "./royaume";

describe("royaume", () => {
  it("ellipse_sans_siege", () => {
    expect(ellipseRoyaume(carte({}))).toBeNull();
  });
  it("ellipse_englobe_les_portes", () => {
    const k = carte({ lieux: {
      [ID_ROYAUME]: lieu({ type: "siege", lon: 2.33, lat: 48.86 }),
      p1: lieu({ type: "porte", lon: 2.28, lat: 48.88 }),
      p2: lieu({ type: "porte", lon: 2.4, lat: 48.83 }),
    } });
    const e = ellipseRoyaume(k)!;
    for (const id of ["p1", "p2"]) {
      const [px, py] = versXY(k.lieux[id].lon, k.lieux[id].lat);
      expect(((px - e.cx) / e.rx) ** 2 + ((py - e.cy) / e.ry) ** 2).toBeLessThan(1);
    }
  });
  it("ellipse_siege_seul", () => {
    const k = carte({ lieux: { [ID_ROYAUME]: lieu({ type: "siege", lon: 2.33, lat: 48.86 }) } });
    const [x, y] = versXY(2.33, 48.86);
    const e = ellipseRoyaume(k)!;
    expect(e.cx).toBeCloseTo(x, 9);
    expect(e.cy).toBeCloseTo(y, 9);
    expect(e.rx).toBe(15);
    expect(e.ry).toBe(15);
  });
});
