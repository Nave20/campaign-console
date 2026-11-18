/** Point d'entrée de l'interface : monte l'application dans `racine`. */
export function demarrer(racine: HTMLElement): void {
  const titre = document.createElement("h1");
  titre.textContent = "Campaign Console";
  racine.replaceChildren(titre);
}
