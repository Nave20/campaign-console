import { describe, expect, it } from "vitest";
import { demarrer } from "./main";

describe("demarrer", () => {
  it("pose le titre", () => {
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    expect(div.querySelector("h1")?.textContent).toBe("Campaign Console");
  });

  it("cadre_de_visee_decoratif", () => {
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    const cadre = div.querySelector(".zone-orbite .cadre-visee");
    expect(cadre).not.toBeNull();
    expect(cadre!.getAttribute("aria-hidden")).toBe("true");
    expect(cadre!.querySelectorAll("i")).toHaveLength(4);
  });
});
