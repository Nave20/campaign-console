import { describe, expect, it } from "vitest";
import { rendreMarkdown } from "./markdown";

describe("rendreMarkdown", () => {
  it("échappe le HTML", () => {
    const h = rendreMarkdown("<script>alert(1)</script>");
    expect(h).not.toContain("<script>");
    expect(h).toContain("&lt;script&gt;");
  });
  it("gras, italique, titres, listes", () => {
    expect(rendreMarkdown("**a**")).toContain("<strong>a</strong>");
    expect(rendreMarkdown("*b*")).toContain("<em>b</em>");
    expect(rendreMarkdown("# T")).toBe("<h3>T</h3>");
    expect(rendreMarkdown("### T")).toBe("<h5>T</h5>");
    expect(rendreMarkdown("- x\n* y")).toBe("<ul><li>x</li><li>y</li></ul>");
  });
  it("paragraphes séparés par une ligne vide", () => {
    expect(rendreMarkdown("a\n\nb")).toBe("<p>a</p>\n<p>b</p>");
  });
  it("lien de note en bouton", () => {
    expect(rendreMarkdown("[[Jean Essai|Jean]]")).toContain('<button type="button" class="lien-note" data-note="Jean Essai">Jean</button>');
    expect(rendreMarkdown("[[Seul]]")).toContain('data-note="Seul">Seul</button>');
  });
  it("lien au texte vide : montre la cible", () => {
    expect(rendreMarkdown("[[a|]]")).toContain('data-note="a">a</button>');
  });
  it("lien vide : pas de bouton", () => {
    expect(rendreMarkdown("[[]]")).not.toContain("<button");
    expect(rendreMarkdown("[[|x]]")).not.toContain("<button");
  });
  it("échappe l'attribut du lien", () => {
    const h = rendreMarkdown('[[a"b]]');
    expect(h).toContain('data-note="a&quot;b"');
    expect(h).not.toContain('a"b');
  });
  it("image remplacée par du texte", () => {
    expect(rendreMarkdown("![[photo.png]]")).toContain("(image : photo.png)");
    expect(rendreMarkdown("![[photo.png]]")).not.toContain("<img");
  });
  it("lien vers une section : la cible de recherche est la note seule", () => {
    const h = rendreMarkdown("[[Note Essai#Histoire]]");
    expect(h).toContain('data-note="Note Essai">Note Essai › Histoire</button>');
    expect(rendreMarkdown("[[Note Essai#Histoire|voir]]")).toContain('data-note="Note Essai">voir</button>');
    expect(rendreMarkdown("[[Note Essai^abc123]]")).toContain('data-note="Note Essai">Note Essai › abc123</button>');
  });
  it("ancre de la même note : texte simple, pas de bouton", () => {
    const a = rendreMarkdown("[[#Histoire]]");
    expect(a).not.toContain("<button");
    expect(a).toContain("Histoire");
    const b = rendreMarkdown("[[^abc123|ici <b>]]");
    expect(b).not.toContain("<button");
    expect(b).toContain("ici &lt;b&gt;");
  });
  it("apostrophe dans la cible : coupe sur le texte brut, puis échappement", () => {
    const a = rendreMarkdown("[[L'Ombre]]");
    expect(a).toContain('data-note="L&#39;Ombre">L&#39;Ombre</button>');
    const b = rendreMarkdown("[[L'Ombre#Histoire]]");
    expect(b).toContain('data-note="L&#39;Ombre">L&#39;Ombre › Histoire</button>');
    const c = rendreMarkdown('[[a"b<c#S]]');
    expect(c).toContain('data-note="a&quot;b&lt;c">a&quot;b&lt;c › S</button>');
    expect(c).not.toContain("<c");
  });
});
