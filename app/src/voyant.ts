// Voyant d'état : serveur (gardien Rust), Foundry et dernière synchronisation. Toujours en mots, jamais par la seule couleur.
import type { Magasin } from "./magasin";
import { rejouer } from "./mouvement";
import { esc } from "./outils";

export type EtatServeur =
  | { etat: "demarrage" }
  | { etat: "en_ligne"; lance_par_nous: boolean }
  | { etat: "port_occupe" }
  | { etat: "python_introuvable" }
  | { etat: "donnees_illisibles"; message: string }
  | { etat: "en_panne"; message: string };

/** Les fonctions de Tauri, injectées pour pouvoir tester sans Tauri. */
export interface PontTauri {
  invoke: <T>(commande: string) => Promise<T>;
  listen: <T>(evenement: string, f: (e: { payload: T }) => void) => Promise<() => void>;
}

const MOTS: Record<EtatServeur["etat"], [string, "ok" | "attente" | "alerte"]> = {
  demarrage: ["démarrage", "attente"],
  en_ligne: ["en ligne", "ok"],
  port_occupe: ["port 30010 occupé", "alerte"],
  python_introuvable: ["Python introuvable", "alerte"],
  donnees_illisibles: ["données illisibles", "alerte"],
  en_panne: ["en panne", "alerte"],
};

const INTERVALLE_FOUNDRY = 10_000;
const INTERVALLE_SYNCHRO = 1_000;
/** Durée de l'onde de la pastille ; la classe passagère `bat` est retirée à l'échéance. */
export const DUREE_ONDE_MS = 900;

export class Voyant {
  private serveur: HTMLElement;
  private foundry: HTMLElement;
  private synchro: HTMLElement;
  private message: HTMLElement;
  private minuteries: ReturnType<typeof setInterval>[] = [];
  private finEcoute: (() => void) | null = null;
  private derniereSynchroVue: number | null = null;
  private minuterieOnde: ReturnType<typeof setTimeout> | null = null;

  constructor(private el: HTMLElement, private magasin: Magasin, private tauri: PontTauri) {
    el.classList.add("voyant");
    el.setAttribute("aria-label", "État de la liaison");
    el.innerHTML = `<span class="v-serveur"></span><span class="v-foundry"></span><span class="v-synchro"></span><span class="v-message"></span>`;
    this.serveur = el.querySelector(".v-serveur")!;
    this.foundry = el.querySelector(".v-foundry")!;
    this.synchro = el.querySelector(".v-synchro")!;
    this.message = el.querySelector(".v-message")!;
    this.afficherServeur({ etat: "demarrage" });
    this.afficherFoundry(null);
    this.afficherSynchro();
  }

  /** Branche le voyant sur le gardien (événement et commandes Tauri). */
  brancher(): void {
    this.tauri.invoke<EtatServeur>("etat_serveur").then((e) => this.afficherServeur(e), () => this.horsApplication());
    this.tauri.listen<EtatServeur>("etat-serveur", (e) => this.afficherServeur(e.payload)).then((f) => (this.finEcoute = f), () => {});
    const sonderFoundry = () => this.tauri.invoke<boolean>("etat_foundry").then((b) => this.afficherFoundry(b), () => this.afficherFoundry(null));
    sonderFoundry();
    this.minuteries.push(setInterval(sonderFoundry, INTERVALLE_FOUNDRY), setInterval(() => this.afficherSynchro(), INTERVALLE_SYNCHRO));
  }

  afficherServeur(e: EtatServeur): void {
    const [mot, ton] = MOTS[e.etat];
    const message = "message" in e ? e.message : "";
    const relancer = ton === "alerte" ? ` <button type="button" class="petit">Relancer</button>` : "";
    this.serveur.innerHTML = `<span class="pastille ${ton}" aria-hidden="true"></span><span${message ? ` title="${esc(message)}"` : ""}>Serveur : ${esc(mot)}</span>${relancer}`;
    this.message.textContent = ton === "alerte" ? message : "";
    this.serveur.querySelector("button")?.addEventListener("click", () => {
      this.tauri.invoke<EtatServeur>("relancer_serveur").then((x) => this.afficherServeur(x), () => {});
    });
  }

  afficherFoundry(enLigne: boolean | null): void {
    const [mot, ton] = enLigne === null ? ["inconnu", "attente"] : enLigne ? ["en ligne", "ok"] : ["fermé", "attente"];
    this.foundry.innerHTML = `<span class="pastille ${ton}" aria-hidden="true"></span>Foundry : ${mot}`;
  }

  afficherSynchro(): void {
    const d = this.magasin.derniereSynchro;
    const texte = this.magasin.erreur
      ? this.magasin.erreur
      : d ? `synchro il y a ${Math.max(0, Math.round((Date.now() - d.getTime()) / 1000))} s` : "pas encore de synchro";
    this.synchro.textContent = texte;
    const heure = d ? d.getTime() : null;
    if (heure !== this.derniereSynchroVue) {
      this.derniereSynchroVue = heure;
      if (heure !== null && !this.magasin.erreur) this.ondeSynchro();
    }
  }

  /** Onde sur la pastille du serveur ; la classe est retirée de l'élément capturé (inoffensif s'il a été remplacé entre-temps). */
  private ondeSynchro(): void {
    const pastille = this.serveur.querySelector(".pastille");
    if (!pastille) return;
    if (this.minuterieOnde !== null) clearTimeout(this.minuterieOnde);
    rejouer(pastille, "bat");
    this.minuterieOnde = setTimeout(() => {
      this.minuterieOnde = null;
      pastille.classList.remove("bat");
    }, DUREE_ONDE_MS);
  }

  detruire(): void {
    if (this.minuterieOnde !== null) clearTimeout(this.minuterieOnde);
    this.minuteries.forEach(clearInterval);
    this.finEcoute?.();
    this.el.replaceChildren();
  }

  private horsApplication() {
    this.serveur.innerHTML = `<span class="pastille attente" aria-hidden="true"></span>Serveur : hors application`;
  }
}
