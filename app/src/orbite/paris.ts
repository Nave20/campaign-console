// Paris à plat : vingt arrondissements numérotés, coloriés en aplats selon le camp calculé par le serveur, avec une légende.
import { campDe, centreArrondissement, GEO, slugCamp } from "../domaine/carte";
import { esc } from "../outils";
import type { Carte, CampArrondissement } from "../types";

export const DUREE_BASCULE_MS = 1400;
const NS = "http://www.w3.org/2000/svg";
const NUMEROS = Array.from({ length: 20 }, (_, i) => String(i + 1));
/** Largeur d'une période de rayures, en unités du plan. */
const PAS_RAYURE = 24;

const couleur = (slug: string) => `var(--camp-${slug}, var(--camp-autre))`;
const svg = (nom: string, attrs: Record<string, string> = {}): SVGElement => {
  const e = document.createElementNS(NS, nom);
  for (const [a, v] of Object.entries(attrs)) e.setAttribute(a, v);
  return e;
};

/** Ce qui détermine le rendu d'un arrondissement : camp retenu, sinon égalité, sinon rien. */
function etat(c: CampArrondissement): { camp: string; style: string; motif: string[] } {
  if (c.camp !== null) { const s = slugCamp(c.camp); return { camp: s, style: `--c: ${couleur(s)}`, motif: [] }; }
  if (c.egalite.length > 0) {
    const slugs = [...new Set(c.egalite.map(slugCamp))].sort();
    return { camp: "egalite", style: `--c: var(--texte); --motif: url(#${idMotif(slugs)})`, motif: slugs };
  }
  return { camp: "aucun", style: "--c: var(--texte)", motif: [] };
}
const idMotif = (slugs: string[]) => `egalite-${slugs.join("-")}`;

export class Paris {
  readonly el: HTMLElement = document.createElement("div");
  private readonly defs = svg("defs");
  private readonly legende = document.createElement("div");
  private readonly chemins = new Map<string, SVGElement>();
  private readonly rendu = new Map<string, string>();
  private readonly minuteries = new Map<string, ReturnType<typeof setTimeout>>();
  private signature: string | null = null;
  private carteLue = false;

  constructor() {
    this.el.className = "paris";
    const plan = svg("svg", { viewBox: `0 0 ${GEO.W} ${GEO.H}`, role: "img", "aria-label": "Paris, arrondissements par camp" });
    plan.append(this.defs);
    for (const n of NUMEROS) {
      const p = svg("path", { class: "arr", d: GEO.arr[n]?.d ?? "", "data-n": n });
      this.chemins.set(n, p);
      plan.append(p);
    }
    plan.append(svg("path", { class: "seine", d: GEO.seine }));
    for (const n of NUMEROS) {
      const [x, y] = centreArrondissement(n);
      const t = svg("text", { class: "no", x: x.toFixed(1), y: y.toFixed(1) });
      t.textContent = n;
      plan.append(t);
    }
    this.legende.className = "legende";
    this.el.append(plan, this.legende);
    this.taille(330);
  }

  /** Largeur affichée en pixels : les numéros et les liserés gardent leur taille à l'écran. */
  taille(largeurPx: number): void {
    this.el.style.setProperty("--echelle-paris", String(largeurPx / 1000));
  }

  maj(k: Carte | null): void {
    const etats = NUMEROS.map((n) => [n, etat(campDe(k, n))] as const);
    const signature = etats.map(([n, e]) => `${n}:${e.camp}:${e.motif.join(",")}`).join("|");
    const allumer = this.carteLue;
    this.carteLue = k !== null;
    if (signature === this.signature) return;
    for (const [n, e] of etats) {
      const cle = `${e.camp}:${e.motif.join(",")}`;
      const avant = this.rendu.get(n);
      if (avant === cle) continue;
      this.rendu.set(n, cle);
      const p = this.chemins.get(n)!;
      p.setAttribute("data-camp", e.camp);
      p.setAttribute("style", e.style);
      if (e.motif.length) this.motif(e.motif);
      if (allumer && avant !== undefined) this.allumer(n, p);
    }
    this.signature = signature;
    this.legende.innerHTML = this.camps(k).map(([nom, slug]) =>
      `<span><i style="background: ${couleur(slug)}"></i>${esc(nom)}</span>`).join("");
  }

  detruire(): void {
    for (const t of this.minuteries.values()) clearTimeout(t);
    this.minuteries.clear();
  }

  /** Camps présents sur la carte (retenus, ou à égalité non tranchée), triés par nom, sans doublon. */
  private camps(k: Carte | null): [string, string][] {
    const noms = new Map<string, string>();
    for (const n of NUMEROS) {
      const c = campDe(k, n);
      for (const nom of c.camp !== null ? [c.camp] : c.egalite) noms.set(slugCamp(nom), nom);
    }
    return [...noms].map(([slug, nom]): [string, string] => [nom, slug]).sort((a, b) => a[0].localeCompare(b[0], "fr"));
  }

  /** Crée à la demande le motif rayé à 45° d'une égalité (une bande par camp). */
  private motif(slugs: string[]): void {
    const id = idMotif(slugs);
    if (this.defs.querySelector(`[id="${id}"]`)) return;
    const m = svg("pattern", { id, width: String(PAS_RAYURE), height: String(PAS_RAYURE), patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" });
    const l = PAS_RAYURE / slugs.length;
    slugs.forEach((s, i) => {
      const r = svg("rect", { x: "0", y: String(i * l), width: String(PAS_RAYURE), height: String(l) });
      r.setAttribute("style", `fill: ${couleur(s)}`);
      m.append(r);
    });
    this.defs.append(m);
  }

  private allumer(n: string, p: SVGElement): void {
    clearTimeout(this.minuteries.get(n));
    p.classList.remove("change");
    void (p as unknown as HTMLElement).getBoundingClientRect?.();
    p.classList.add("change");
    this.minuteries.set(n, setTimeout(() => { p.classList.remove("change"); this.minuteries.delete(n); }, DUREE_BASCULE_MS));
  }
}
