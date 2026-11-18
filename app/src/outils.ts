/** Échappe un texte pour l'insérer dans du HTML. */
export function esc(t: unknown): string {
  return String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Vrai si l'élément est un champ de saisie (les raccourcis clavier s'y taisent). */
export function estChamp(el: EventTarget | null): boolean {
  return el instanceof HTMLElement && (el.matches("input, textarea, select") || el.isContentEditable);
}
