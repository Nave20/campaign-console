import { describe, expect, it } from "vitest";
import { demarrer } from "./main";

describe("demarrer", () => {
  it("pose le titre", () => {
    const div = document.createElement("div");
    demarrer(div, { interroger: false });
    expect(div.querySelector("h1")?.textContent).toBe("Campaign Console");
  });
});
