// Point d'entrée de l'interface : en-tête (titre, voyant, thème) et orbite des plans.
import "@fontsource/im-fell-english-sc";
import "@fontsource/noto-sans-runic";
import "./theme.css";
import { Magasin } from "./magasin";
import { Orbite } from "./orbite/orbite";
import { PLANS } from "./plans";
import { Voyant, type PontTauri } from "./voyant";

const THEMES = ["arcanique", "holographique"] as const;
const CLE_THEME = "campaign-console.theme";

export interface Options {
  /** Interroger le serveur (faux dans les tests). */
  interroger?: boolean;
  tauri?: PontTauri;
}

function lireTheme(): string {
  try {
    const t = localStorage.getItem(CLE_THEME);
    return t && (THEMES as readonly string[]).includes(t) ? t : THEMES[0];
  } catch {
    return THEMES[0];
  }
}

function poserTheme(t: string) {
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem(CLE_THEME, t);
  } catch {
    // stockage indisponible : le thème vaut pour cette session
  }
}

export function demarrer(racine: HTMLElement, options: Options = {}): void {
  poserTheme(lireTheme());
  racine.replaceChildren();
  const entete = document.createElement("header");
  entete.className = "entete";
  entete.innerHTML = `<h1>Campaign Console</h1><div class="voyant-zone"></div><button type="button" class="petit bouton-theme">Thème</button>`;
  racine.append(entete);

  const magasin = new Magasin();
  const tauri = options.tauri ?? { invoke: () => Promise.reject(new Error("hors Tauri")), listen: () => Promise.reject(new Error("hors Tauri")) };
  const voyant = new Voyant(entete.querySelector(".voyant-zone")!, magasin, tauri);
  const bouton = entete.querySelector<HTMLButtonElement>(".bouton-theme")!;
  const majBouton = () => (bouton.textContent = `Thème : ${document.documentElement.dataset.theme}`);
  majBouton();
  bouton.addEventListener("click", () => {
    const i = THEMES.indexOf(document.documentElement.dataset.theme as (typeof THEMES)[number]);
    poserTheme(THEMES[(i + 1) % THEMES.length]);
    majBouton();
  });

  const zone = document.createElement("div");
  zone.className = "zone-orbite";
  zone.insertAdjacentHTML("beforeend", '<div class="cadre-visee" aria-hidden="true"><i></i><i></i><i></i><i></i></div>');
  racine.append(zone);
  new Orbite(zone, PLANS, magasin, { centre: "carte" });

  if (options.interroger !== false) {
    voyant.brancher();
    magasin.demarrer();
  }
}
