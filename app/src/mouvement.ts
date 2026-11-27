/** Niveau d'animation de l'interface, posé sur <html data-animation>. */
export type Niveau = "complete" | "legere" | "aucune";

export const NIVEAUX: readonly Niveau[] = ["complete", "legere", "aucune"];
const CLE = "campaign-console.animation";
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

let enMemoire: Niveau | null = null;

/** Oublie le choix gardé en mémoire (tests seulement). */
export function oublierChoixEnMemoire(): void {
  enMemoire = null;
}

/** Choix de l'utilisateur : mémoire de la séance, sinon stockage ; « complete » à défaut. */
export function lireChoix(): Niveau {
  if (enMemoire) return enMemoire;
  try {
    const v = localStorage.getItem(CLE);
    return NIVEAUX.find((n) => n === v) ?? "complete";
  } catch {
    return "complete";
  }
}

/** Le système demande-t-il de réduire les animations ? */
export function systemeReduit(): boolean {
  return typeof matchMedia === "function" ? matchMedia(REQUETE).matches : false;
}

function appliquer(): void {
  document.documentElement.dataset.animation = niveauEffectif(lireChoix(), systemeReduit());
}

/** Enregistre le choix (aussi en mémoire) et met data-animation à jour tout de suite. */
export function poserChoix(n: Niveau): void {
  enMemoire = n;
  try {
    localStorage.setItem(CLE, n);
  } catch {
    // stockage indisponible : le choix vaut pour la séance, gardé en mémoire
  }
  appliquer();
}

/** Appelle `f` quand le réglage système change ; renvoie l'arrêt. */
export function ecouterSysteme(f: () => void): () => void {
  const media = typeof matchMedia === "function" ? matchMedia(REQUETE) : null;
  media?.addEventListener?.("change", f);
  return () => media?.removeEventListener?.("change", f);
}

/** Pose data-animation depuis le choix et la tient à jour avec le réglage système ; renvoie l'arrêt. */
export function suivreMouvement(): () => void {
  appliquer();
  return ecouterSysteme(appliquer);
}

/** Relance une animation CSS : retire la classe, force un recalcul, la remet. */
export function rejouer(el: Element, classe: string): void {
  el.classList.remove(classe);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(classe);
}

/**
 * Fait défiler un chiffre de `de` à `a` (niveau complet seulement), ralenti en fin de course.
 * La valeur finale est posée tout de suite dans aria-label ; hors niveau complet, ou sans écart, dans le texte aussi.
 * Renvoie l'annulation, qui pose la valeur finale.
 */
export function defiler(el: HTMLElement, de: number, a: number, format: (n: number) => string, duree = 600): () => void {
  const final = format(a);
  el.setAttribute("aria-label", final);
  if (niveau() !== "complete" || de === a || typeof requestAnimationFrame !== "function") {
    el.textContent = final;
    return () => {};
  }
  let image = 0;
  let debut: number | null = null;
  let fini = false;
  const finir = () => {
    if (fini) return;
    fini = true;
    if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(image);
    el.textContent = final;
  };
  const avancer = (t: number) => {
    if (fini) return;
    debut ??= t;
    const p = Math.min(1, (t - debut) / duree);
    if (p >= 1) return finir();
    const e = 1 - (1 - p) ** 3;
    el.textContent = format(Math.round(de + (a - de) * e));
    image = requestAnimationFrame(avancer);
  };
  el.textContent = format(de);
  image = requestAnimationFrame(avancer);
  return finir;
}
