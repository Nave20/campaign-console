// Navigation en orbite : les plans en anneau autour du centre ; un plan ouvert glisse au centre, les autres se rangent sur les bords.
import type { CibleForces } from "../domaine/membres";
import { acteDe } from "../domaine/fronts";
import { dateLongue, joursEntre } from "../domaine/dates";
import { rejouer } from "../mouvement";
import type { Magasin } from "../magasin";
import { esc, estChamp } from "../outils";
import type { Plan } from "../plans";
import { angleCarte, carteBasse, dispositionAccueil, dispositionOuverte, rayonAccueil, tailleCoeur, SEUIL_SERRE, type Rect } from "./disposition";
import { Paris } from "./paris";

/** Touches 1 à 9 : les neuf premiers plans de la liste. */
const TOUCHES_MAX = 9;
/** Durée de la classe passagère `ouverture` : fondu du résumé puis apparition du plan. */
export const DUREE_OUVERTURE_MS = 1000;
/** Rotation de l'anneau par jour de jeu écoulé, et plafond de jours pris en compte d'un coup. */
export const CRAN_DEGRES = 15;
export const CRAN_JOURS_MAX = 6;
/** Durée de la classe passagère `ecrit` sur la date. */
export const DUREE_ECRIT_MS = 600;
/** Durée de la classe passagère `eclat` sur une ligne de résumé qui change. */
export const DUREE_ECLAT_MS = 1000;
const ID_DECISIONS = "decisions";
const NS = "http://www.w3.org/2000/svg";
/** Part de la taille du cœur occupée par la largeur de Paris. */
const PART_PARIS = 0.84;
const RUNES = "ᚠ ᚢ ᚦ ᚨ ᚱ ᚲ ᚷ ᚹ ᚺ ᚾ ᛁ ᛃ ᛇ ᛈ ᛉ ᛊ ᛏ ᛒ ᛖ ᛗ ᛚ ᛜ ᛞ ᛟ ᛫ ᚠ ᚢ ᚦ ᚨ ᚱ ᚲ ᚷ ᚹ ᚺ ᚾ ᛁ ᛃ ᛇ ᛈ ᛉ ᛊ ᛏ ᛒ ᛖ";

/** Graduations : 72 traits, un long toutes les six ; les quatre cardinaux portent la classe `cardinal` (le thème plan les remplace par des lettres). */
function graduations(): string {
  return Array.from({ length: 72 }, (_, i) => {
    const a = (i * 5 * Math.PI) / 180, r1 = 219, r2 = i % 6 ? 224 : 212;
    const f = (n: number) => n.toFixed(2);
    return `<line${i % 18 === 0 ? ' class="cardinal"' : ""} x1="${f(235 + r1 * Math.cos(a))}" y1="${f(235 + r1 * Math.sin(a))}" x2="${f(235 + r2 * Math.cos(a))}" y2="${f(235 + r2 * Math.sin(a))}" stroke="var(--accent)" opacity=".55"/>`;
  }).join("");
}

/** Anneaux décoratifs du centre (SVG) : le CSS montre les runes qui tournent (ciel) ou les lettres N E S O fixes (plan). */
function anneauxSvg(): SVGSVGElement {
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "anneaux");
  svg.setAttribute("viewBox", "0 0 470 470");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = `<g class="naissance"><g class="tourne"><circle cx="235" cy="235" r="228" fill="none" stroke="var(--trait)" stroke-dasharray="2 6"/><g class="graduations">${graduations()}</g></g>`
    + `<g class="vents"><text x="235" y="20">N</text><text x="450" y="235">E</text><text x="235" y="450">S</text><text x="20" y="235">O</text></g></g>`
    + `<g class="naissance n2"><g class="cran"><g class="tourne-inverse">`
    + `<path id="chemin-runes" d="M235,21 a214,214 0 1,1 -0.1,0" fill="none"/>`
    + `<text class="runes"><textPath href="#chemin-runes">${RUNES}</textPath></text></g></g></g>`;
  return svg;
}

export class Orbite {
  actif: string | null = null;
  private scene: HTMLElement;
  private centre: HTMLElement;
  private contenuCentre: HTMLElement;
  private cartes = new Map<string, HTMLElement>();
  private nettoyer: (() => void) | null = null;
  private finAbonnement: () => void;
  private observateur: ResizeObserver | null = null;
  private coeur: HTMLElement;
  private paris = new Paris();
  private minuterieOuverture: ReturnType<typeof setTimeout> | null = null;
  private minuterieEcrit: ReturnType<typeof setTimeout> | null = null;
  private htmlCentre = "";
  private resumes = new Map<string, { textes: string[]; pret: boolean }>(); // dernier rendu des résumés, par plan
  private minuteriesEclat = new Map<string, ReturnType<typeof setTimeout>>();
  private dateVue: string | null = null; // date montrée au MJ à l'accueil
  private rotationCran = 0;
  private derniereVersion: number | null | undefined = undefined;
  private surTouche = (e: KeyboardEvent) => this.touche(e);
  private surRedim = () => this.disposer();
  private surGeometrie: ((g: { cx: number; cy: number; r: number }) => void) | undefined;

  constructor(private racine: HTMLElement, private plans: Plan[], private magasin: Magasin, options: { centre?: string; surGeometrie?: (g: { cx: number; cy: number; r: number }) => void } = {}) {
    this.surGeometrie = options.surGeometrie;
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
    // Anneaux et Paris, sous le bouton du centre. Un clic sur Paris ouvre le plan du centre (à la souris ; au clavier, le bouton de la date).
    this.coeur = document.createElement("div");
    this.coeur.className = "coeur";
    this.coeur.setAttribute("aria-hidden", "true");
    if (ouvrable) {
      this.coeur.classList.add("cliquable");
      this.paris.el.addEventListener("click", () => this.ouvrir(idCentre));
    }
    this.coeur.append(anneauxSvg(), this.paris.el);
    this.scene.append(this.coeur, this.centre);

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
      const angle = angleCarte(i, plans.length);
      carte.style.setProperty("--n", String(i));
      carte.style.setProperty("--dx", `${(-22 * Math.cos(angle)).toFixed(1)}px`);
      carte.style.setProperty("--dy", `${(-22 * Math.sin(angle)).toFixed(1)}px`);
      carte.tabIndex = 0;
      carte.setAttribute("role", "listitem");
      carte.setAttribute("aria-label", p.titre);
      const touche = i < TOUCHES_MAX ? `<span class="touche" aria-hidden="true">${i + 1}</span>` : "";
      carte.innerHTML = `<h2>${esc(p.titre)}${touche}</h2><div class="reduit"></div><div class="ouvert"></div>`;
      // Un clic venu de la zone ouverte est celui du plan lui-même (qui a pu appeler nav.aller) : il ne rouvre pas ce plan.
      // Le chemin de l'événement, et non e.target : le bouton peut déjà avoir été retiré du DOM.
      const zoneOuverte = carte.querySelector(".ouvert")!;
      carte.addEventListener("click", (e) => {
        if (e.composedPath().includes(zoneOuverte)) return;
        if (this.actif !== p.id) this.ouvrir(p.id);
      });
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

  /** Ouvre un plan, éventuellement sur une cible. Redemander le plan déjà ouvert sans cible ne fait rien ; avec une cible, il est rouvert dessus. */
  ouvrir(id: string, cible?: CibleForces): void {
    const plan = this.plans.find((p) => p.id === id);
    if (!plan || (this.actif === id && !cible)) return;
    this.fermerZone();
    this.actif = id;
    this.racine.classList.add("plan-ouvert");
    this.racine.classList.toggle("plein-ecran", !!plan.pleinEcran);
    const carteOuverte = this.cartes.get(id)!;
    // Place du résumé avant l'ouverture : il s'y efface au lieu de remonter sur le titre.
    const hautReduit = carteOuverte.querySelector<HTMLElement>(".reduit")?.offsetTop ?? 0;
    for (const [pid, carte] of this.cartes) carte.classList.toggle("actif", pid === id);
    carteOuverte.style.setProperty("--haut-reduit", `${hautReduit}px`);
    this.marquerOuverture(id);
    const zone = this.cartes.get(id)!.querySelector<HTMLElement>(".ouvert")!;
    if (plan.ouvrir) {
      this.nettoyer = plan.ouvrir(zone, this.magasin, { aller: (i, c) => this.ouvrir(i, c), cible });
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
    this.racine.classList.remove("plan-ouvert", "plein-ecran");
    for (const carte of this.cartes.values()) carte.classList.remove("actif");
    this.retirerOuverture();
    this.majParis(); // la carte a pu changer pendant l'ouverture d'un plan
    this.majDate();
    this.disposer();
  }

  detruire(): void {
    this.retirerOuverture();
    if (this.minuterieEcrit !== null) clearTimeout(this.minuterieEcrit);
    this.minuterieEcrit = null;
    for (const t of this.minuteriesEclat.values()) clearTimeout(t);
    this.minuteriesEclat.clear();
    this.fermerZone();
    this.finAbonnement();
    this.paris.detruire();
    document.removeEventListener("keydown", this.surTouche);
    this.observateur?.disconnect();
    window.removeEventListener("resize", this.surRedim);
    this.scene.remove();
  }

  /**
   * Une mise à jour de Paris seulement quand la version de la carte a changé (le magasin renvoie un nouvel objet
   * à chaque interrogation). Aucune mise à jour tant qu'un plan est ouvert : `accueil()` rattrape.
   */
  private majParis() {
    if (this.actif !== null) return;
    const k = this.magasin.carte;
    const v = k ? k.version : null;
    if (v === this.derniereVersion) return;
    this.derniereVersion = v;
    this.paris.maj(k);
  }

  /** Classe passagère : retirée par minuterie, car les plans reconstruisent leur racine à chaque mise à jour. */
  private marquerOuverture(id: string) {
    this.retirerOuverture();
    this.cartes.get(id)?.classList.add("ouverture");
    this.minuterieOuverture = setTimeout(() => this.retirerOuverture(), DUREE_OUVERTURE_MS);
  }

  private retirerOuverture() {
    if (this.minuterieOuverture !== null) clearTimeout(this.minuterieOuverture);
    this.minuterieOuverture = null;
    for (const carte of this.cartes.values()) carte.classList.remove("ouverture");
  }

  private fermerZone() {
    this.nettoyer?.();
    this.nettoyer = null;
  }

  private donnees() {
    return { c: this.magasin.campagne, u: this.magasin.unites, k: this.magasin.carte, v: this.magasin.notesVault, ms: this.magasin.missions };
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
    this.majParis();
    const d = this.donnees();
    const pret = this.magasin.campagne !== null && this.magasin.erreur === null;
    for (const p of this.plans) this.rendreResume(p, d, pret);
    const c = this.magasin.campagne;
    let html: string;
    if (c?.date_jeu) {
      const a = acteDe(c.date_jeu);
      html = `<div class="date-jeu">${esc(dateLongue(c.date_jeu))}</div><div class="acte">Acte ${esc(a.numero)} · ${esc(a.titre)}</div>`;
    } else {
      html = `<div class="acte">${esc(this.magasin.erreur ?? "En attente du serveur")}</div>`;
    }
    if (html !== this.htmlCentre) { // un centre inchangé n'est pas reconstruit : sa date garde sa classe passagère
      this.htmlCentre = html;
      this.contenuCentre.innerHTML = html;
    }
    this.majDate();
  }

  /**
   * Résumé d'une carte : `.reduit` est réécrit seulement si ses textes changent. Les lignes modifiées reçoivent `eclat`
   * quand le rendu précédent et le courant sont prêts (campagne connue, pas d'erreur) ; la classe est retirée par minuterie.
   */
  private rendreResume(p: Plan, d: ReturnType<Orbite["donnees"]>, pret: boolean) {
    const r = p.resume(d);
    const part = r.jauge ? Math.round(Math.max(0, Math.min(1, r.jauge.part)) * 100) : null;
    const lignes = r.lignes.slice(0, 2); // le fait et l'appui : une troisième ligne n'est pas affichée
    // La jauge et l'alerte ferment la liste : un changement d'eux seuls réécrit la carte sans éclat de ligne.
    const textes = [...lignes, r.chiffres, `${part ?? ""}|${r.jauge?.teinte ?? ""}|${r.alerte ? 1 : 0}`];
    const avant = this.resumes.get(p.id);
    if (avant && avant.textes.length === textes.length && avant.textes.every((t, i) => t === textes[i])) {
      avant.pret = pret;
      return;
    }
    this.resumes.set(p.id, { textes, pret });
    const el = this.cartes.get(p.id)!.querySelector(".reduit")!;
    const eclat = (i: number) => (avant?.pret && pret && avant.textes[i] !== textes[i] ? " eclat" : "");
    const n = lignes.length;
    const ligne = (l: string, i: number) => i === 0
      ? `<div class="ligne-forte${eclat(i)}">${esc(l)}</div>`
      : `<div class="ligne${r.alerte ? " alerte" : ""}${eclat(i)}">${r.alerte ? '<span class="pastille-alerte" aria-hidden="true"></span>' : ""}${esc(l)}</div>`;
    el.innerHTML = lignes.map(ligne).join("")
      + (part !== null ? `<div class="jauge" data-teinte="${r.jauge!.teinte}"><i style="width:${part}%"></i></div>` : "")
      + (r.chiffres ? `<div class="chiffres${eclat(n)}">${esc(r.chiffres)}</div>` : "");
    const ancienne = this.minuteriesEclat.get(p.id);
    if (ancienne !== undefined) clearTimeout(ancienne);
    this.minuteriesEclat.delete(p.id);
    if (el.querySelector(".eclat")) {
      this.minuteriesEclat.set(p.id, setTimeout(() => {
        for (const x of el.querySelectorAll(".eclat")) x.classList.remove("eclat");
        this.minuteriesEclat.delete(p.id);
      }, DUREE_ECLAT_MS));
    }
  }

  /**
   * Date avancée à l'accueil : la date est réécrite et l'anneau fait un cran par jour (plafonné, dans les deux sens).
   * Plan ouvert : rien, `accueil()` compare la date vue à la date courante. Première date connue : mémorisation seule.
   */
  private majDate() {
    const d = this.magasin.campagne?.date_jeu;
    if (this.actif !== null || !d) return;
    const avant = this.dateVue;
    this.dateVue = d;
    if (avant === null || avant === d) return;
    const el = this.contenuCentre.querySelector<HTMLElement>(".date-jeu");
    if (this.minuterieEcrit !== null) clearTimeout(this.minuterieEcrit);
    this.minuterieEcrit = null;
    if (el) {
      rejouer(el, "ecrit");
      this.minuterieEcrit = setTimeout(() => { el.classList.remove("ecrit"); this.minuterieEcrit = null; }, DUREE_ECRIT_MS);
    }
    const cran = this.coeur.querySelector<SVGGElement>(".cran");
    if (cran) {
      const jours = Math.max(-CRAN_JOURS_MAX, Math.min(CRAN_JOURS_MAX, joursEntre(avant, d)));
      this.rotationCran += CRAN_DEGRES * jours;
      cran.style.transform = `rotate(${this.rotationCran}deg)`;
    }
  }

  private disposer() {
    const L = this.scene.clientWidth, H = this.scene.clientHeight;
    const n = this.plans.length;
    const i = this.plans.findIndex((p) => p.id === this.actif);
    const rects: Rect[] = i < 0 ? dispositionAccueil(n, L, H) : dispositionOuverte(n, i, L, H);
    // Compact sous le seuil, ou à l'accueil quand le calcul a dû baisser les cartes sous leur hauteur basse (neuf plans et plus).
    this.scene.classList.toggle("serre", H < SEUIL_SERRE || (i < 0 && carteBasse(rects)));
    if (i < 0) {
      const coeur = tailleCoeur(rects, L, H);
      this.scene.style.setProperty("--taille-coeur", `${coeur}px`);
      this.scene.style.setProperty("--echelle-coeur", String(coeur / 470));
      this.paris.taille(PART_PARIS * coeur);
    }
    this.plans.forEach((p, k) => {
      const r = rects[k], s = this.cartes.get(p.id)!.style;
      s.left = `${r.x}px`;
      s.top = `${r.y}px`;
      s.width = `${r.l}px`;
      s.height = `${r.h}px`;
    });
    if (i < 0 && this.surGeometrie) {
      const boite = this.scene.getBoundingClientRect();
      this.surGeometrie({ cx: boite.left + L / 2, cy: boite.top + H / 2, r: rayonAccueil(n, L, H) });
    }
  }
}
