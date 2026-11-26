// Fonds dessinés : le plan de Paris en filigrane (thème `plan`) et la carte du ciel (thème `ciel`).
// Les deux tracent le cercle sur lequel l'accueil pose ses cartes.
import { GEO } from "../domaine/carte";

export type Geometrie = { cx: number; cy: number; r: number };

const NB_ETOILES = 520;
const GRAINE_CIEL = 2019;
/** Éclat au-dessus duquel une étoile est « vive » et relie une constellation. */
const SEUIL_VIVE = 0.9;
/** Distance maximale entre deux étoiles vives reliées. */
const PORTEE_TRAIT = 150;
/** Les constellations laissent libre le disque de rayon 1,25 · r autour du cœur. */
const MARGE_COEUR = 1.25;
const PAS_REPERES = 120;

/** Générateur pseudo-aléatoire mulberry32 : même graine, même suite. */
export function alea(graine: number): () => number {
  return () => {
    graine |= 0;
    graine = (graine + 0x6d2b79f5) | 0;
    let t = Math.imul(graine ^ (graine >>> 15), 1 | graine);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function cercle(g: Geometrie): string {
  return `<circle cx="${g.cx}" cy="${g.cy}" r="${g.r}" fill="none" stroke="var(--texte)" stroke-opacity=".1"/>`;
}

export function fondPlan(L: number, H: number, g: Geometrie): string {
  const k = Math.max(L * 1.12, 1300) / GEO.W;
  const tx = g.cx - (GEO.W / 2) * k, ty = g.cy - (GEO.H / 2) * k;
  let h = cercle(g);
  h += `<g transform="translate(${tx} ${ty}) scale(${k})" fill="none" stroke="var(--texte)" stroke-linejoin="round">`
    + Object.values(GEO.qu).map((q) => `<path d="${q.d}" stroke-opacity=".13" stroke-width="${1 / k}"/>`).join("")
    + Object.values(GEO.arr).map((a) => `<path d="${a.d}" stroke-opacity=".24" stroke-width="${1.4 / k}"/>`).join("")
    + `<path d="${GEO.seine}" stroke-opacity=".2" stroke-width="${7 / k}" stroke-linecap="round"/></g>`;
  // Repères de marge, comme le carroyage d'un plan : bords bas, gauche et droit.
  for (let x = g.cx % PAS_REPERES; x < L; x += PAS_REPERES) {
    h += `<line x1="${x}" y1="${H - 10}" x2="${x}" y2="${H}" stroke="var(--texte)" stroke-opacity=".35"/>`;
  }
  for (let y = g.cy % PAS_REPERES; y < H; y += PAS_REPERES) {
    h += `<line x1="0" y1="${y}" x2="10" y2="${y}" stroke="var(--texte)" stroke-opacity=".35"/>`
      + `<line x1="${L - 10}" y1="${y}" x2="${L}" y2="${y}" stroke="var(--texte)" stroke-opacity=".35"/>`;
  }
  return h;
}

export function fondCiel(L: number, H: number, g: Geometrie): string {
  const rnd = alea(GRAINE_CIEL);
  const etoiles: [number, number, number][] = [];
  let h = cercle(g);
  for (let i = 0; i < NB_ETOILES; i++) {
    // Coordonnées arrondies une fois : étoiles et traits coïncident.
    const x = Math.round(rnd() * L * 10) / 10, y = Math.round(rnd() * H * 10) / 10, m = rnd();
    etoiles.push([x, y, m]);
    h += `<circle cx="${x}" cy="${y}" r="${m > 0.93 ? 1.5 : m > 0.7 ? 1 : 0.6}" fill="var(--texte)" fill-opacity="${(0.12 + m * 0.5).toFixed(2)}"/>`;
  }
  const vives = etoiles.filter((e) => e[2] > SEUIL_VIVE && Math.hypot(e[0] - g.cx, e[1] - g.cy) > g.r * MARGE_COEUR);
  const tracees = new Set<string>();
  for (const e of vives) {
    const v = vives
      .filter((o) => o !== e)
      .sort((a, b) => Math.hypot(a[0] - e[0], a[1] - e[1]) - Math.hypot(b[0] - e[0], b[1] - e[1]))[0];
    if (v && Math.hypot(v[0] - e[0], v[1] - e[1]) < PORTEE_TRAIT) {
      const cle = e[0] < v[0] || (e[0] === v[0] && e[1] < v[1]) ? `${e[0]},${e[1]}|${v[0]},${v[1]}` : `${v[0]},${v[1]}|${e[0]},${e[1]}`;
      if (tracees.has(cle)) continue;
      tracees.add(cle);
      h += `<line x1="${e[0]}" y1="${e[1]}" x2="${v[0]}" y2="${v[1]}" stroke="var(--accent)" stroke-opacity=".2"/>`;
    }
  }
  h += `<ellipse cx="${g.cx}" cy="${g.cy}" rx="${g.r * 2.4}" ry="${g.r * 0.9}" transform="rotate(-23 ${g.cx} ${g.cy})" fill="none" stroke="var(--accent)" stroke-opacity=".14" stroke-dasharray="2 8"/>`;
  return h;
}

export class Fond {
  private readonly svg: SVGSVGElement;
  private readonly lumiere: HTMLDivElement;
  private readonly observateur: MutationObserver;
  private readonly surTaille = () => this.demander();
  private demande: number | null = null;
  private g: Geometrie | null = null;

  constructor(hote: HTMLElement) {
    this.svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    this.svg.setAttribute("class", "fond");
    this.svg.setAttribute("aria-hidden", "true");
    this.lumiere = document.createElement("div");
    this.lumiere.className = "lumiere";
    this.lumiere.setAttribute("aria-hidden", "true");
    hote.prepend(this.svg, this.lumiere);
    window.addEventListener("resize", this.surTaille);
    this.observateur = new MutationObserver(() => this.demander());
    this.observateur.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    this.dessiner();
  }

  maj(g: Geometrie): void {
    this.g = g;
    this.demander();
  }

  detruire(): void {
    if (this.demande !== null) cancelAnimationFrame(this.demande);
    this.demande = null;
    window.removeEventListener("resize", this.surTaille);
    this.observateur.disconnect();
    this.svg.remove();
    this.lumiere.remove();
  }

  /** Un seul redessin par image : maj, resize et changement de thème se regroupent, la dernière géométrie gagne. */
  private demander(): void {
    if (this.demande !== null) return;
    this.demande = requestAnimationFrame(() => {
      this.demande = null;
      this.dessiner();
    });
  }

  private dessiner(): void {
    const L = window.innerWidth, H = window.innerHeight;
    const g = this.g ?? { cx: L / 2, cy: H / 2, r: 0.36 * Math.min(L, H) };
    this.svg.setAttribute("viewBox", `0 0 ${L} ${H}`);
    this.lumiere.style.setProperty("--cx", `${g.cx}px`);
    this.lumiere.style.setProperty("--cy", `${g.cy}px`);
    this.svg.innerHTML = document.documentElement.dataset.theme === "ciel" ? fondCiel(L, H, g) : fondPlan(L, H, g);
  }
}
