// Point d'entrée de l'interface : en-tête (titre, voyant, thème) et orbite des plans.
import "@fontsource/barlow-condensed/500.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/im-fell-english-sc";
import "@fontsource/noto-sans-runic";
import "./theme.css";
import { ecouterSysteme, lireChoix, NIVEAUX, niveau, poserChoix, suivreMouvement, systemeReduit, type Niveau } from "./mouvement";
import { Fond } from "./fond/fond";
import { Magasin } from "./magasin";
import { Orbite } from "./orbite/orbite";
import { PLANS } from "./plans";
import { Voyant, type PontTauri } from "./voyant";

export const THEMES = ["plan", "ciel"] as const;
export const LIBELLES_THEME: Record<(typeof THEMES)[number], string> = { plan: "Plan de Paris", ciel: "Carte du ciel" };
const LIBELLES_NIVEAU: Record<Niveau, string> = { complete: "complètes", legere: "légères", aucune: "aucune" };
/** Durée de la classe passagère `allumage` : séquence d'allumage au lancement. */
export const DUREE_ALLUMAGE_MS = 2200;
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

/** Le fond du document : un seul à la fois, même si `demarrer` est appelée plusieurs fois (tests). */
let fond: Fond | null = null;

export function demarrer(racine: HTMLElement, options: Options = {}): void {
  poserTheme(lireTheme());
  suivreMouvement();
  racine.replaceChildren();
  const entete = document.createElement("header");
  entete.className = "entete";
  entete.innerHTML = `<h1>Campaign Console</h1><div class="voyant-zone"></div><button type="button" class="petit bouton-animation"></button><button type="button" class="petit bouton-theme">Thème</button>`;
  racine.append(entete);

  const magasin = new Magasin();
  const tauri = options.tauri ?? { invoke: () => Promise.reject(new Error("hors Tauri")), listen: () => Promise.reject(new Error("hors Tauri")) };
  const voyant = new Voyant(entete.querySelector(".voyant-zone")!, magasin, tauri);
  const bouton = entete.querySelector<HTMLButtonElement>(".bouton-theme")!;
  const majBouton = () => (bouton.textContent = `Thème : ${LIBELLES_THEME[document.documentElement.dataset.theme as (typeof THEMES)[number]]}`);
  majBouton();
  bouton.addEventListener("click", () => {
    const i = THEMES.indexOf(document.documentElement.dataset.theme as (typeof THEMES)[number]);
    poserTheme(THEMES[(i + 1) % THEMES.length]);
    majBouton();
  });

  const boutonAnim = entete.querySelector<HTMLButtonElement>(".bouton-animation")!;
  const majAnim = () => {
    const bloque = systemeReduit();
    boutonAnim.disabled = bloque;
    boutonAnim.textContent = bloque ? "Animations : aucune (réglage Windows)" : `Animations : ${LIBELLES_NIVEAU[lireChoix()]}`;
  };
  majAnim();
  boutonAnim.addEventListener("click", () => {
    poserChoix(NIVEAUX[(NIVEAUX.indexOf(lireChoix()) + 1) % NIVEAUX.length]);
    majAnim();
  });
  ecouterSysteme(majAnim);

  fond?.detruire();
  const lefond = (fond = new Fond(document.body));
  const zone = document.createElement("div");
  zone.className = "zone-orbite";
  racine.append(zone);
  new Orbite(zone, PLANS, magasin, { centre: "carte", surGeometrie: (g) => lefond.maj(g) });
  if (niveau() === "complete" && !document.hidden) {
    racine.classList.add("allumage");
    setTimeout(() => racine.classList.remove("allumage"), DUREE_ALLUMAGE_MS);
  }

  if (options.interroger !== false) {
    voyant.brancher();
    magasin.demarrer();
  }
}
