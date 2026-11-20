// Rendu reporté pendant la frappe : une notification du magasin ne remplace pas le champ qu'on est en train de taper.
export interface Report {
  /** Une notification arrive : rend tout de suite, ou attend la fin de la frappe. */
  demander(): void;
  /** À appeler au début de chaque clic de la zone : le rendu en attente se fait après l'action (microtâche). */
  apresClic(): void;
  /** À appeler sur focusout : rend si un rendu attend et que le focus quitte la zone. */
  sortie(e: FocusEvent): void;
  /** À appeler au début de chaque rendu. */
  oublier(): void;
  readonly enAttente: boolean;
}

export function creerReport(zone: HTMLElement, rendre: () => void, saisieEnCours: () => boolean): Report {
  let attente = false;
  return {
    demander() {
      if (saisieEnCours()) attente = true;
      else rendre();
    },
    apresClic() {
      if (attente) queueMicrotask(() => { if (attente) rendre(); });
    },
    sortie(e) {
      const vers = e.relatedTarget;
      if (attente && !(vers instanceof Node && zone.contains(vers))) rendre();
    },
    oublier() {
      attente = false;
    },
    get enAttente() {
      return attente;
    },
  };
}
