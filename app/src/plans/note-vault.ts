// Rendu HTML d'une note de la vault (portrait, identité, fiche, texte), partagé entre le plan Vault et les Forces.
// Tout texte venu d'une note est échappé ; le corps passe par rendreMarkdown.
import { construireFiche, type Ligne } from "../domaine/fiche";
import { esc } from "../outils";
import { rendreMarkdown } from "../outils/markdown";
import type { NoteComplete } from "../types";

/** Au-delà, les points deviennent illisibles : seul le chiffre reste. */
const POINTS_MAX = 10;

/** Valeur d'une ligne de fiche : points ●○ et chiffre quand il y a un maximum, sinon le texte. */
function valeurLigne(l: Ligne): string {
  if (typeof l.valeur !== "number" || l.max === undefined) return esc(l.valeur);
  const max = Number.isFinite(l.max) ? Math.floor(l.max) : 0;
  const n = Number.isFinite(l.valeur) ? Math.floor(l.valeur) : 0;
  const chiffre = `<span class="chiffre">${esc(l.valeur)}</span>`;
  if (max < 1 || max > POINTS_MAX) return `${chiffre}${max >= 1 ? `<span class="doux"> / ${esc(max)}</span>` : ""}`;
  const plein = Math.min(Math.max(n, 0), max);
  return `<span class="points" aria-hidden="true">${"●".repeat(plein)}${"○".repeat(max - plein)}</span> ${chiffre}`;
}

const lignes = (ls: Ligne[]) =>
  `<dl>${ls.map((l) => `<div class="ligne-fiche"><dt>${esc(l.nom)}</dt><dd>${valeurLigne(l)}</dd></div>`).join("")}</dl>`;

/**
 * HTML d'une note. `src` : adresse du portrait (null = pas de portrait) ;
 * `actions` : HTML des boutons sous le portrait, inséré tel quel (jamais de texte de la vault).
 */
export function htmlNote(nc: NoteComplete, src: string | null, actions: string): string {
  const { note } = nc;
  const fiche = construireFiche(Object.fromEntries(note.proprietes));
  const blocs = [...fiche.blocs, ...(fiche.autres.length ? [{ titre: "Autres", lignes: fiche.autres }] : [])];
  return `<header class="tete-note">
        <div class="portrait">${src
          ? `<img src="${esc(src)}" alt="Portrait de ${esc(note.titre)}">
             <div class="actions">${actions}</div>`
          : `<p class="sans-portrait doux">Pas de portrait</p>`}</div>
        <div class="identite"><h3>${esc(note.titre)}</h3>
          ${fiche.entete.length ? lignes(fiche.entete) : ""}
          ${note.yaml_illisible ? `<p class="yaml-illisible">⚠ Propriétés illisibles : l'en-tête de la note n'a pas pu être lu.</p>` : ""}</div>
      </header>
      ${blocs.length ? `<div class="fiche">${blocs.map((b) => `<section class="bloc-fiche"><h4>${esc(b.titre)}</h4>${lignes(b.lignes)}</section>`).join("")}</div>` : ""}
      <div class="texte-note">${rendreMarkdown(note.corps) || `<p class="doux">Note sans texte.</p>`}</div>`;
}
