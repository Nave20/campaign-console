// Navigation en orbite : les plans en anneau autour du centre ; un plan ouvert glisse au centre, les autres se rangent sur les bords.
import { acteDe } from "../domaine/fronts";
import { dateLongue } from "../domaine/dates";
import type { Magasin } from "../magasin";
import { esc, estChamp } from "../outils";
import type { Plan } from "../plans";
import { dispositionAccueil, dispositionOuverte, type Rect } from "./disposition";

/** Touches 1 à 9 : les neuf premiers plans de la liste. */
const TOUCHES_MAX = 9;
const ID_DECISIONS = "decisions";

export class Orbite {
  actif: string | null = null;
  private scene: HTMLElement;
  private centre: HTMLElement;
  private contenuCentre: HTMLElement;
  private cartes = new Map<string, HTMLElement>();
  private nettoyer: (() => void) | null = null;
  private finAbonnement: () => void;
  private observateur: ResizeObserver | null = null;
  private surTouche = (e: KeyboardEvent) => this.touche(e);
  private surRedim = () => this.disposer();

  constructor(private racine: HTMLElement, private plans: Plan[], private magasin: Magasin, options: { centre?: string } = {}) {
    this.scene = document.createElement("div");
    this.scene.className = "scene";
    this.scene.setAttribute("role", "list");
    const idCentre = options.centre;
    const ouvrable = idCentre !== undefined && !!plans.find((p) => p.id === idCentre)?.ouvrir;
    if (ouvrable) {
      const bouton = document.createElement("button");
      bouton.type = "button";
      bouton.setAttribute("aria-label", "Ouvrir la carte");
      bouton.addEventListener("click", () => this.ouvrir(idCentre));
      this.centre = bouton;
      this.contenuCentre = document.createElement("span");
      this.contenuCentre.setAttribute("aria-live", "polite");
      bouton.append(this.contenuCentre);
    } else {
      this.centre = document.createElement("div");
      this.centre.setAttribute("aria-live", "polite");
      this.contenuCentre = this.centre;
    }
    this.centre.className = "centre";
    this.scene.append(this.centre);

    const accueil = document.createElement("button");
    accueil.type = "button";
    accueil.className = "bouton-accueil";
    accueil.textContent = "← Accueil (0 ou Échap)";
    accueil.addEventListener("click", () => this.accueil());
    this.scene.append(accueil);

    plans.forEach((p, i) => {
      const carte = document.createElement("section");
      carte.className = "carte-plan panneau";
      carte.dataset.plan = p.id;
      carte.tabIndex = 0;
      carte.setAttribute("role", "listitem");
      carte.setAttribute("aria-label", p.titre);
      const touche = i < TOUCHES_MAX ? `<span class="touche" aria-hidden="true">${i + 1}</span>` : "";
      carte.innerHTML = `<h2>${esc(p.titre)}${touche}</h2><div class="reduit"></div><div class="ouvert"></div>`;
      carte.addEventListener("click", () => { if (this.actif !== p.id) this.ouvrir(p.id); });
      carte.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && e.target === carte && this.actif !== p.id) this.ouvrir(p.id);
      });
      this.cartes.set(p.id, carte);
      this.scene.append(carte);
    });

    racine.append(this.scene);
    document.addEventListener("keydown", this.surTouche);
    if (typeof ResizeObserver !== "undefined") {
      this.observateur = new ResizeObserver(this.surRedim);
      this.observateur.observe(this.scene);
    } else {
      window.addEventListener("resize", this.surRedim);
    }
    this.finAbonnement = magasin.abonner(() => this.rendreReduits());
    this.rendreReduits();
    this.disposer();
    requestAnimationFrame(() => this.scene.classList.add("anime"));
  }

  ouvrir(id: string): void {
    const plan = this.plans.find((p) => p.id === id);
    if (!plan || this.actif === id) return;
    this.fermerZone();
    this.actif = id;
    this.racine.classList.add("plan-ouvert");
    for (const [pid, carte] of this.cartes) carte.classList.toggle("actif", pid === id);
    const zone = this.cartes.get(id)!.querySelector<HTMLElement>(".ouvert")!;
    if (plan.ouvrir) {
      this.nettoyer = plan.ouvrir(zone, this.magasin);
      if (plan.focus) zone.querySelector<HTMLElement>(plan.focus)?.focus();
    } else {
      const r = plan.resume(this.donnees());
      zone.innerHTML = `<div class="a-venir">${r.lignes.map((l) => `<p class="grand">${esc(l)}</p>`).join("")}
        <p class="doux">${esc(r.chiffres)}</p><p class="annonce">Ce plan arrive au ${esc(plan.arrive ?? "prochain plan")}.</p></div>`;
      this.nettoyer = () => zone.replaceChildren();
    }
    this.disposer();
  }

  accueil(): void {
    if (this.actif === null) return;
    this.fermerZone();
    this.actif = null;
    this.racine.classList.remove("plan-ouvert");
    for (const carte of this.cartes.values()) carte.classList.remove("actif");
    this.disposer();
  }

  detruire(): void {
    this.fermerZone();
    this.finAbonnement();
    document.removeEventListener("keydown", this.surTouche);
    this.observateur?.disconnect();
    window.removeEventListener("resize", this.surRedim);
    this.scene.remove();
  }

  private fermerZone() {
    this.nettoyer?.();
    this.nettoyer = null;
  }

  private donnees() {
    return { c: this.magasin.campagne, u: this.magasin.unites, k: this.magasin.carte, v: this.magasin.notesVault };
  }

  private touche(e: KeyboardEvent) {
    if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey) return;
    if (estChamp(e.target)) {
      if (e.key === "Escape") (e.target as HTMLElement).blur();
      return;
    }
    if (e.key === "Escape" || e.key === "0") {
      e.preventDefault();
      this.accueil();
      return;
    }
    const n = Number(e.key);
    if (Number.isInteger(n) && n >= 1 && n <= Math.min(TOUCHES_MAX, this.plans.length)) {
      e.preventDefault();
      this.ouvrir(this.plans[n - 1].id);
      return;
    }
    if (e.key.toLowerCase() === "n" && this.plans.some((p) => p.id === ID_DECISIONS)) {
      e.preventDefault();
      this.ouvrir(ID_DECISIONS);
      this.racine.querySelector<HTMLElement>("#saisie-decision")?.focus();
    }
  }

  private rendreReduits() {
    const d = this.donnees();
    for (const p of this.plans) {
      const r = p.resume(d);
      const el = this.cartes.get(p.id)!.querySelector(".reduit")!;
      el.innerHTML = r.lignes.map((l, i) => `<div class="${i === 0 ? "ligne-forte" : "ligne"}">${esc(l)}</div>`).join("")
        + (r.chiffres ? `<div class="chiffres">${esc(r.chiffres)}</div>` : "");
    }
    const c = this.magasin.campagne;
    if (c?.date_jeu) {
      const a = acteDe(c.date_jeu);
      this.contenuCentre.innerHTML = `<div class="date-jeu">${esc(dateLongue(c.date_jeu))}</div><div class="acte">Acte ${esc(a.numero)} · ${esc(a.titre)}</div>`;
    } else {
      this.contenuCentre.innerHTML = `<div class="acte">${esc(this.magasin.erreur ?? "En attente du serveur")}</div>`;
    }
  }

  private disposer() {
    const L = this.scene.clientWidth, H = this.scene.clientHeight;
    const n = this.plans.length;
    const i = this.plans.findIndex((p) => p.id === this.actif);
    const rects: Rect[] = i < 0 ? dispositionAccueil(n, L, H) : dispositionOuverte(n, i, L, H);
    this.plans.forEach((p, k) => {
      const r = rects[k], s = this.cartes.get(p.id)!.style;
      s.left = `${r.x}px`;
      s.top = `${r.y}px`;
      s.width = `${r.l}px`;
      s.height = `${r.h}px`;
    });
  }
}
