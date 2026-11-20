import { esc } from "../outils";

/** Mise en forme en ligne d'un texte déjà échappé. */
function enLigne(t: string): string {
  const jetons: string[] = [];
  const garde = (h: string) => `\u0000${jetons.push(h) - 1}\u0000`;
  let s = t.replace(/!\[\[([^\]]*)\]\]/g, (_m, nom: string) => garde(`(image : ${nom.split("|")[0]})`));
  s = s.replace(/\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (m: string, cible: string, texte?: string) => {
    if (!cible.trim()) return m;
    // `Note#Section` / `Note^bloc` : on cherche la note seule ; une ancre sans note n'est pas un lien.
    const [note, ...ancres] = cible.split(/[#^]/);
    const etiquette = texte || [note.trim(), ...ancres.map((a) => a.trim())].filter(Boolean).join(" › ");
    return garde(note.trim()
      ? `<button type="button" class="lien-note" data-note="${note.trim()}">${etiquette}</button>`
      : etiquette);
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => jetons[Number(i)]);
}

/** Rend un texte Markdown simple en HTML sûr (tout le HTML d'origine est échappé). */
export function rendreMarkdown(texte: string): string {
  const sortie: string[] = [];
  let para: string[] = [];
  let liste: string[] = [];
  const finPara = () => { if (para.length) sortie.push(`<p>${para.join("<br>")}</p>`); para = []; };
  const finListe = () => { if (liste.length) sortie.push(`<ul>${liste.join("")}</ul>`); liste = []; };
  for (const brut of texte.replace(/\r\n?/g, "\n").split("\n")) {
    const ligne = esc(brut);
    let m: RegExpMatchArray | null;
    if ((m = ligne.match(/^(#{1,3})\s+(.*)$/))) {
      finPara(); finListe();
      const n = m[1].length + 2;
      sortie.push(`<h${n}>${enLigne(m[2])}</h${n}>`);
    } else if ((m = ligne.match(/^\s*[-*]\s+(.*)$/))) {
      finPara();
      liste.push(`<li>${enLigne(m[1])}</li>`);
    } else if (!ligne.trim()) {
      finPara(); finListe();
    } else {
      finListe();
      para.push(enLigne(ligne.trim()));
    }
  }
  finPara(); finListe();
  return sortie.join("\n");
}
