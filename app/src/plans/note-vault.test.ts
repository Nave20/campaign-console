import { describe, expect, it } from "vitest";
import type { NoteComplete } from "../types";
import { htmlNote } from "./note-vault";

const nc = (titre: string, extra: Partial<NoteComplete["note"]> = {}): NoteComplete => ({
  chemin: "a.md",
  portrait: null,
  note: { titre, proprietes: [], corps: "Texte", yaml_illisible: false, ...extra },
} as unknown as NoteComplete);

describe("htmlNote", () => {
  it("échappe le titre", () => {
    const h = htmlNote(nc("<b>Gras</b>"), null, "");
    expect(h).toContain("&lt;b&gt;Gras&lt;/b&gt;");
    expect(h).not.toContain("<b>Gras</b>");
  });
  it("avertit quand les propriétés sont illisibles", () => {
    expect(htmlNote(nc("X", { yaml_illisible: true }), null, "")).toContain("Propriétés illisibles");
    expect(htmlNote(nc("X"), null, "")).not.toContain("Propriétés illisibles");
  });
  it("insère les actions telles quelles sous le portrait", () => {
    const h = htmlNote(nc("X"), "asset://p.png", `<button class="zz">Go</button>`);
    expect(h).toContain(`<button class="zz">Go</button>`);
    expect(h).toContain(`src="asset://p.png"`);
  });
  it("sans portrait : texte et aucune action", () => {
    const h = htmlNote(nc("X"), null, `<button class="zz">Go</button>`);
    expect(h).toContain("Pas de portrait");
    expect(h).not.toContain("zz");
  });
});
