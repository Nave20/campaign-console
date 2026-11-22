/** Échappe un texte pour l'insérer dans du HTML. */
export function esc(t: unknown): string {
  return String(t ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

/** Vrai si l'élément est un champ de saisie (les raccourcis clavier s'y taisent). */
export function estChamp(el: EventTarget | null): boolean {
  return el instanceof HTMLElement && (el.matches("input, textarea, select") || el.isContentEditable);
}

/** Sélecteur qui retrouve l'élément ayant le focus dans `zone` après un rendu (par ses attributs data-*), ou null. */
export function cleFocus(zone: HTMLElement): string | null {
  const a = document.activeElement;
  if (!(a instanceof HTMLElement) || !zone.contains(a)) return null;
  const attrs = [...a.attributes].filter((x) => x.name.startsWith("data-"));
  if (!attrs.length) return null;
  return a.tagName.toLowerCase() + attrs.map((x) => `[${x.name}="${x.value.replace(/["\\]/g, "\\$&")}"]`).join("");
}

/** Rend le focus à l'élément désigné par `cle` (voir cleFocus). */
export function rendreFocus(zone: HTMLElement, cle: string | null): void {
  if (cle) zone.querySelector<HTMLElement>(cle)?.focus();
}

/** Puissance sur quatre ronds (pleins puis vides), avec son libellé pour les lecteurs d'écran. */
export function ronds(n: number | undefined): string {
  const f = Math.max(0, Math.min(4, Math.round(n ?? 0)));
  return `<span class="ronds" role="img" aria-label="Puissance ${f}">${"●".repeat(f)}${"○".repeat(4 - f)}</span>`;
}
