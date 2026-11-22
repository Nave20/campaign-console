/** Niveau d'animation de l'interface, posé sur <html data-animation>. */
export type Niveau = "complete" | "legere" | "aucune";

const NIVEAUX: readonly Niveau[] = ["complete", "legere", "aucune"];
const REQUETE = "(prefers-reduced-motion: reduce)";

/** Le réglage système « mouvement réduit » l'emporte sur le choix. */
export function niveauEffectif(choix: Niveau, reduit: boolean): Niveau {
  return reduit ? "aucune" : choix;
}

/** Niveau courant lu sur <html> ; « complete » si absent ou inconnu. */
export function niveau(): Niveau {
  const v = document.documentElement.dataset.animation;
  return NIVEAUX.find((n) => n === v) ?? "complete";
}

/** Pose data-animation et la tient à jour avec le réglage système ; renvoie l'arrêt. */
export function suivreMouvement(): () => void {
  const media = typeof matchMedia === "function" ? matchMedia(REQUETE) : null;
  const choix: Niveau = "complete";
  const maj = () => {
    document.documentElement.dataset.animation = niveauEffectif(choix, media?.matches ?? false);
  };
  media?.addEventListener?.("change", maj);
  maj();
  return () => media?.removeEventListener?.("change", maj);
}

/** Relance une animation CSS : retire la classe, force un recalcul, la remet. */
export function rejouer(el: Element, classe: string): void {
  el.classList.remove(classe);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(classe);
}
