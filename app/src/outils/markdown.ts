import { esc } from "../outils";

/** Mise en forme en ligne d'un texte déjà échappé. */
function enLigne(t: string): string {
  const jetons: string[] = [];
  const garde = (h: string) => `\u0000${jetons.push(h) - 1}\u0000`;
  // Le code en ligne passe en premier : son contenu échappe à toute autre mise en forme.
  let s = t.replace(/`([^`]+)`/g, (_m, c: string) => garde(`<code>${c}</code>`));
  s = s.replace(/!\[\[([^\]]*)\]\]/g, (_m, nom: string) => garde(`(image : ${nom.split("|")[0]})`));
  s = s.replace(/\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (m: string, cible: string, texte?: string) => {
    if (!cible.trim()) return m;
    // La ligne est déjà échappée : on revient au texte brut pour couper sur #/^ (sinon `&#39;` serait coupé),
    // puis on échappe séparément la cible et le libellé.
    const brut = (t: string) => t.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
    const [noteBrute, ...ancres] = brut(cible).split(/[#^]/);
    const note = esc(noteBrute.trim());
    const etiquette = texte || esc([noteBrute.trim(), ...ancres.map((a) => a.trim())].filter(Boolean).join(" › "));
    return garde(note
      ? `<button type="button" class="lien-note" data-note="${note}">${etiquette}</button>`
      : etiquette);
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*]+)\*/g, "<em>$1</em>");
  s = s.replace(/==([^=]+)==/g, "<mark>$1</mark>").replace(/~~([^~]+)~~/g, "<del>$1</del>");
  return s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => jetons[Number(i)]);
}

const LISTE = /^(\s*)([-*]|\d+\.)\s+(.*)$/;
const TRAIT = /^ {0,3}(-{3,}|\*{3,})\s*$/;
const SEPARATEUR = /^\s*\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

/** Découpe une ligne de tableau (texte brut) : `\|` échappé ou dans `[[…]]` ne coupe pas. */
function decouperLigne(ligne: string): string[] {
  let t = ligne.trim().replace(/^\|/, "");
  if (t.endsWith("|") && !t.endsWith("\\|")) t = t.slice(0, -1);
  const cellules: string[] = [];
  let cur = "";
  let dansLien = false;
  for (let i = 0; i < t.length; i++) {
    if (t.startsWith("[[", i)) { dansLien = true; cur += "[["; i++; }
    else if (t.startsWith("]]", i)) { dansLien = false; cur += "]]"; i++; }
    else if (t[i] === "\\" && t[i + 1] === "|") { cur += "|"; i++; }
    else if (t[i] === "|" && !dansLien) { cellules.push(cur.trim()); cur = ""; }
    else cur += t[i];
  }
  cellules.push(cur.trim());
  return cellules;
}

const debutTableau = (l: string[], i: number) =>
  l[i].includes("|") && i + 1 < l.length && l[i + 1].includes("|") && SEPARATEUR.test(l[i + 1])
  && decouperLigne(l[i + 1]).length === decouperLigne(l[i]).length;

const debutBloc = (l: string[], i: number) =>
  /^\s*```/.test(l[i]) || TRAIT.test(l[i]) || /^#{1,6}\s+/.test(l[i]) || /^\s*>/.test(l[i]) || LISTE.test(l[i]) || debutTableau(l, i);

function rendreTableau(l: string[], i: number): [string, number] {
  const entete = decouperLigne(l[i]);
  const aligne = decouperLigne(l[i + 1]).map((c) =>
    c.startsWith(":") && c.endsWith(":") ? ' style="text-align:center"' : c.endsWith(":") ? ' style="text-align:right"' : "");
  const cellule = (balise: string, c: string | undefined, k: number) => `<${balise}${aligne[k]}>${enLigne(esc(c ?? ""))}</${balise}>`;
  const lignes: string[] = [];
  let j = i + 2;
  for (; j < l.length && l[j].trim() && l[j].includes("|"); j++) {
    const cs = decouperLigne(l[j]);
    lignes.push(`<tr>${entete.map((_e, k) => cellule("td", cs[k], k)).join("")}</tr>`);
  }
  return [`<div class="tableau"><table><thead><tr>${entete.map((c, k) => cellule("th", c, k)).join("")}</tr></thead>`
    + `<tbody>${lignes.join("")}</tbody></table></div>`, j];
}

function rendreListe(items: { niv: number; tag: string; texte: string }[]): string {
  const pile: { niv: number; tag: string }[] = [];
  let h = "";
  for (const it of items) {
    while (pile.length && it.niv < pile[pile.length - 1].niv) h += `</li></${pile.pop()!.tag}>`;
    const haut = pile[pile.length - 1];
    if (haut && haut.niv === it.niv && haut.tag === it.tag) h += "</li>";
    else {
      if (haut && haut.niv === it.niv) h += `</li></${pile.pop()!.tag}>`;
      h += `<${it.tag}>`;
      pile.push({ niv: it.niv, tag: it.tag });
    }
    h += `<li>${enLigne(esc(it.texte))}`;
  }
  while (pile.length) h += `</li></${pile.pop()!.tag}>`;
  return h;
}

function rendreCitation(l: string[], i: number): [string, number] {
  let j = i;
  const corps: string[] = [];
  for (; j < l.length && /^\s*>/.test(l[j]); j++) corps.push(l[j].replace(/^\s*> ?/, ""));
  const m = corps[0].match(/^\[!([^\]\s]+)\][+-]?\s*(.*)$/);
  if (!m) return [`<blockquote>${rendreBlocs(corps)}</blockquote>`, j];
  const type = m[1].toLowerCase().replace(/[^a-z-]/g, "") || "note";
  const titre = m[2].trim() || type[0].toUpperCase() + type.slice(1);
  return [`<aside class="encadre encadre-${type}"><p class="encadre-titre">${enLigne(esc(titre))}</p>${rendreBlocs(corps.slice(1))}</aside>`, j];
}

function rendreBlocs(l: string[]): string {
  const sortie: string[] = [];
  let i = 0;
  while (i < l.length) {
    let m: RegExpMatchArray | null;
    if ((m = l[i].match(/^\s*```\s*(\S*)/))) {
      const code: string[] = [];
      for (i++; i < l.length && !/^\s*```\s*$/.test(l[i]); i++) code.push(l[i]);
      i++;
      sortie.push(/^dataview(js)?$/i.test(m[1])
        ? '<p class="doux">Requête Dataview : visible dans Obsidian.</p>'
        : `<pre><code>${esc(code.join("\n"))}</code></pre>`);
    } else if (TRAIT.test(l[i])) {
      sortie.push("<hr>"); i++;
    } else if ((m = l[i].match(/^(#{1,6})\s+(.*)$/))) {
      const n = Math.min(m[1].length + 2, 6);
      sortie.push(`<h${n}>${enLigne(esc(m[2]))}</h${n}>`); i++;
    } else if (/^\s*>/.test(l[i])) {
      const [h, j] = rendreCitation(l, i); sortie.push(h); i = j;
    } else if (debutTableau(l, i)) {
      const [h, j] = rendreTableau(l, i); sortie.push(h); i = j;
    } else if (LISTE.test(l[i])) {
      const items: { niv: number; tag: string; texte: string }[] = [];
      for (; i < l.length && (m = l[i].match(LISTE)); i++) {
        items.push({ niv: Math.floor(m[1].replace(/\t/g, "  ").length / 2), tag: /\d/.test(m[2]) ? "ol" : "ul", texte: m[3] });
      }
      sortie.push(rendreListe(items));
    } else if (!l[i].trim()) {
      i++;
    } else {
      const para: string[] = [];
      for (; i < l.length && l[i].trim() && (!para.length || !debutBloc(l, i)); i++) para.push(enLigne(esc(l[i].trim())));
      sortie.push(`<p>${para.join("<br>")}</p>`);
    }
  }
  return sortie.join("\n");
}

/** Rend un texte Markdown (style Obsidian) en HTML sûr (tout le HTML d'origine est échappé). */
export function rendreMarkdown(texte: string): string {
  return rendreBlocs(texte.replace(/\r\n?/g, "\n").replace(/%%[\s\S]*?%%/g, "").split("\n"));
}
