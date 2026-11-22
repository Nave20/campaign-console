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
  it("tableau_simple", () => {
    expect(rendreMarkdown("| A | B |\n|---|:-:|\n| 1 | **2** |")).toBe(
      '<div class="tableau"><table><thead><tr><th>A</th><th style="text-align:center">B</th></tr></thead>'
      + '<tbody><tr><td>1</td><td style="text-align:center"><strong>2</strong></td></tr></tbody></table></div>');
  });
  it("tableau_lien_alias_et_barre_echappee", () => {
    const h = rendreMarkdown("| Qui | Note |\n|---|---|\n| [[Jean Essai\\|Jean]] | a \\| b |");
    expect(h).toContain('<button type="button" class="lien-note" data-note="Jean Essai">Jean</button>');
    expect(h).toContain("<td>a | b</td>");
    expect(h.match(/<td/g)).toHaveLength(2);
  });
  it("barres_sans_separateur_restent_du_texte", () => {
    expect(rendreMarkdown("| a | b |\n| c | d |")).not.toContain("<table");
  });
  it("encadre_et_citation", () => {
    expect(rendreMarkdown("> [!warning] Attention\n> **Texte**")).toBe(
      '<aside class="encadre encadre-warning"><p class="encadre-titre">Attention</p><p><strong>Texte</strong></p></aside>');
    expect(rendreMarkdown("> [!note]\n> x")).toContain('<p class="encadre-titre">Note</p>');
    expect(rendreMarkdown("> cité")).toBe("<blockquote><p>cité</p></blockquote>");
  });
  it("listes_numerotees_et_imbriquees", () => {
    expect(rendreMarkdown("1. a\n2. b")).toBe("<ol><li>a</li><li>b</li></ol>");
    expect(rendreMarkdown("- a\n  - b\n- c")).toBe("<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>");
  });
  it("titres_profonds_trait_code_et_dataview", () => {
    expect(rendreMarkdown("#### T")).toBe("<h6>T</h6>");
    expect(rendreMarkdown("a\n\n---\n\nb")).toBe("<p>a</p>\n<hr>\n<p>b</p>");
    expect(rendreMarkdown("```\n<b>x</b>\n```")).toBe("<pre><code>&lt;b&gt;x&lt;/b&gt;</code></pre>");
    expect(rendreMarkdown("```dataview\nTABLE x\n```")).toBe('<p class="doux">Requête Dataview : visible dans Obsidian.</p>');
  });
  it("en_ligne_code_surligne_barre_commentaire", () => {
    expect(rendreMarkdown("`c` ==m== ~~d~~")).toBe("<p><code>c</code> <mark>m</mark> <del>d</del></p>");
    expect(rendreMarkdown("a %%caché%% b")).toBe("<p>a  b</p>");
    expect(rendreMarkdown("a\n%%\ncaché\n%%\nb")).not.toContain("caché");
  });
  it("entrees_hostiles_echappees", () => {
    const entrees = [
      "| h |\n|---|\n| <img src=x onerror=alert(1)> |",
      '> [!a"onload=x] <b>t</b>',
      '```"><script>\n<i>x</i>\n```',
      "> > <script>x</script>",
    ];
    for (const e of entrees) {
      const h = rendreMarkdown(e);
      expect(h).toContain("&lt;");
      for (const interdit of ["<img", "<script", "<b>", "<i>"]) expect(h).not.toContain(interdit);
      expect(h).not.toMatch(/<[^>]*\son\w+=/);
      expect(h).not.toContain("onload=x]");
    }
    expect(rendreMarkdown('> [!a"onload=x] t')).toContain('class="encadre encadre-aonloadx"');
  });
  it("code_en_ligne_protège_son_contenu", () => {
    expect(rendreMarkdown("`**a** ==b==`")).toBe("<p><code>**a** ==b==</code></p>");
  });
});
