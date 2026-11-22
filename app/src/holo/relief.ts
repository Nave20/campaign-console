// Relief 3D de Paris (three.js). La logique (boucle, pause, observateurs, interactions, noms) vit ici,
// hors du moteur : le moteur three.js est isolé derrière `MoteurMinimal` pour être remplacé en test.
import * as THREE from "three";
import { niveau } from "../mouvement";
import { etiquettesVisibles, type Point, type SceneParis } from "./scene";

export interface OptionsRelief {
  /** "centre" : rotation automatique, sans interaction ni noms. "apercu" : souris, clavier et noms des lieux. */
  mode: "centre" | "apercu";
  /** Appelé si le contexte WebGL est perdu (jamais après `detruire`). */
  surPerte?: () => void;
}

export interface Relief {
  maj(s: SceneParis): void;
  pause(p: boolean): void;
  zoomer(sens: 1 | -1): void;
  recentrer(): void;
  detruire(): void;
}

export type FabriqueRelief = (boite: HTMLElement, o: OptionsRelief) => Relief | null;

/** Position écran en pixels CSS, relative à la boîte. */
export interface PositionEcran { x: number; y: number }

/** Frontière qui isole three.js. */
export interface MoteurMinimal {
  rendre(): void;
  couleurAccent(c: string): void;
  taille(l: number, h: number): void;
  liberer(): void;
  /** Reconstruit les objets de la scène (libère les anciens). */
  maj(s: SceneParis): void;
  orienter(rotation: number, inclinaison: number, distance: number): void;
  /** Sommet de la colonne de chaque lieu de la dernière scène, null s'il est derrière la caméra. */
  projeter(): (PositionEcran | null)[];
  /** Facteur de hauteur du relief, de 0 (à plat) à 1. */
  hauteur(f: number): void;
}

export interface EtatBoucle { pause: boolean; cache: boolean; detruit: boolean; tourne: boolean; sale: boolean }

/** La boucle tourne si rien ne la bloque et qu'il y a quelque chose à dessiner. */
export function boucleActive(e: EtatBoucle): boolean {
  return !e.pause && !e.cache && !e.detruit && (e.tourne || e.sale);
}

// Valeurs de la maquette validée (unités du plan GEO).
const ECHELLE = 0.62;
const CENTRE_X = 500;
const CENTRE_Y = 268;
const Z_SEINE = 18;
const Z_LIEU = 46;
const HAUT_LIEU = 60;
const RAYON_LIEU = 1.6;
/** Point d'accroche des noms, un peu au-dessus du sommet des colonnes. */
const Z_NOM = Z_LIEU + 32;
const OPACITE = { controle: 0.2, neutre: 0.07, aretes: 0.85, seine: 0.9, lieux: 0.75, anneau: 0.5 };
const INCLINAISON = 0.64;
const DISTANCE = { centre: 940, apercu: 640 };
/** Format (largeur / hauteur) pour lequel les distances de base sont réglées. */
const FORMAT_REF = { centre: 420 / 250, apercu: 900 / 480 };
/** Rotation automatique par image à 60 images par seconde ; elle suit le temps écoulé (indépendante de la fréquence d'écran). */
const ROTATION_AUTO = 0.0016;
const MS_IMAGE = 1000 / 60;
/** Montée du relief à l'allumage (centre, niveau complet) : délai puis durée. */
const MONTEE_DELAI_MS = 1100;
const MONTEE_MS = 900;
/** Écart maximal pris en compte entre deux images (évite un saut après une pause). */
const ECART_MAX = 100;
const INCL_MIN = 0.35;
const INCL_MAX = 1.45;
const DIST_MIN = 380;
const DIST_MAX = 1100;
const ZOOM = 0.85;
const PAS_ROTATION = Math.PI / 12;
const PAS_INCLINAISON = 0.1;
const GLISSE_ROTATION = 0.006;
const GLISSE_INCLINAISON = 0.004;
const ETIQUETTE_APERCU = "Aperçu 3D de Paris : flèches pour tourner et incliner, plus et moins pour zoomer";

const borner = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Valeur calculée de `--accent` sur `<html>`, null si absente. */
function lireAccent(): string | null {
  return getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || null;
}

/**
 * Crée le relief dans `boite`, ou null si WebGL est indisponible (la boîte reste alors intacte).
 * `moteur` est réservé aux tests ; par défaut, le moteur three.js.
 */
export function creerRelief(
  boite: HTMLElement,
  o: OptionsRelief,
  moteur?: (perte: () => void) => MoteurMinimal,
): Relief | null {
  const etat: EtatBoucle = { pause: false, cache: document.hidden, detruit: false, tourne: false, sale: true };
  const perte = () => { if (!etat.detruit) o.surPerte?.(); };
  const cree = moteur ? moteur(perte) : moteurThree(boite, perte);
  if (!cree) return null;
  const m: MoteurMinimal = cree;

  const apercu = o.mode === "apercu";
  const depart = { rotation: 0, inclinaison: INCLINAISON, distance: apercu ? DISTANCE.apercu : DISTANCE.centre };
  const vue = { ...depart };
  /** Montée prévue à la création (centre, niveau complet) ; `debut` : temps de la première image après `maj`. */
  const montee = { prevue: false, sceneFaite: false, debut: null as number | null };
  /** Boîte plus étroite que le format de référence : la caméra recule pour garder la ville entière. */
  let facteurFormat = 1;
  let accent = lireAccent();
  if (accent) m.couleurAccent(accent);

  // Boucle : une seule chaîne requestAnimationFrame.
  let raf = 0;
  let dernierT: number | null = null;
  const ajuster = () => {
    if (boucleActive(etat)) { if (!raf) raf = requestAnimationFrame(image); }
    else { if (raf) { cancelAnimationFrame(raf); raf = 0; } dernierT = null; }
  };
  const salir = () => { etat.sale = true; ajuster(); };
  function image(t: number) {
    raf = 0;
    if (!boucleActive(etat)) { dernierT = null; return; }
    const ecart = dernierT === null ? MS_IMAGE : Math.min(ECART_MAX, Math.max(0, t - dernierT));
    dernierT = t;
    if (montee.prevue && montee.sceneFaite) {
      montee.debut ??= t;
      // Temps brut de requestAnimationFrame, sans écrêtage : après une pause, la montée se termine d'un coup.
      const x = borner((t - montee.debut - MONTEE_DELAI_MS) / MONTEE_MS, 0, 1);
      m.hauteur(1 - (1 - x) ** 3);
      if (x === 1) montee.prevue = false;
    }
    if (etat.tourne) vue.rotation += ROTATION_AUTO * (ecart / MS_IMAGE);
    m.orienter(vue.rotation, vue.inclinaison, vue.distance * facteurFormat);
    m.rendre();
    if (noms.length) placerNoms();
    // La boucle reste en vie tant que la montée n'est pas finie.
    etat.sale = montee.prevue && montee.sceneFaite;
    ajuster();
  }

  // Mouvement réduit : la rotation automatique (centre seulement) s'arrête.
  const reduit = typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  const majMouvement = () => {
    // Passage à « aucune » ou mouvement réduit en cours de montée : le relief reste à sa hauteur finale.
    if (montee.prevue && (reduit?.matches || niveau() !== "complete")) { montee.prevue = false; if (montee.debut !== null) m.hauteur(1); }
    etat.tourne = !apercu && !reduit?.matches && niveau() !== "aucune";
    salir();
  };
  reduit?.addEventListener?.("change", majMouvement);
  majMouvement();
  // Montée prévue seulement au centre, en niveau complet et sans mouvement réduit ; le niveau « aucune » n'en plante aucune.
  montee.prevue = !apercu && !reduit?.matches && niveau() === "complete" && !document.hidden;

  const surVisibilite = () => { etat.cache = document.hidden; salir(); };
  document.addEventListener("visibilitychange", surVisibilite);

  // Thème : relire --accent quand <html data-theme> change ; data-animation relance majMouvement.
  const obsTheme = new MutationObserver(() => {
    majMouvement();
    const c = lireAccent();
    if (c && c !== accent) { accent = c; m.couleurAccent(c); salir(); }
  });
  obsTheme.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-animation"] });

  // Taille : suit la boîte.
  const dimensionner = (l: number, h: number) => {
    if (l > 0 && h > 0) {
      const ref = FORMAT_REF[o.mode];
      facteurFormat = l / h < ref ? ref / (l / h) : 1;
      m.taille(l, h);
      salir();
    }
  };
  let obsTaille: ResizeObserver | null = null;
  if (typeof ResizeObserver === "function") {
    obsTaille = new ResizeObserver((entrees) => {
      const r = entrees[entrees.length - 1]?.contentRect;
      if (r) dimensionner(r.width, r.height);
    });
    obsTaille.observe(boite);
  } else {
    dimensionner(boite.clientWidth, boite.clientHeight);
  }

  // Noms des lieux (aperçu) : décor en aria-hidden, la liste lisible reste celle du panneau.
  let noms: HTMLSpanElement[] = [];
  const retirerNoms = () => { for (const n of noms) n.remove(); noms = []; };
  function placerNoms() {
    const pos = m.projeter();
    const tailles = noms.map((n) => [n.offsetWidth, n.offsetHeight] as const);
    const boites = noms.map((_, i) => {
      const p = pos[i], [l, h] = tailles[i];
      // Hors champ : boîte rejetée au loin, ne gêne personne.
      return p ? { x: p.x - l / 2, y: p.y - h, l, h } : { x: -1e6, y: -1e6, l: 0, h: 0 };
    });
    const visibles = etiquettesVisibles(boites);
    noms.forEach((n, i) => {
      const p = pos[i];
      const voir = !!p && visibles[i];
      n.style.visibility = voir ? "visible" : "hidden";
      if (p) { n.style.left = `${p.x}px`; n.style.top = `${p.y}px`; }
    });
  }

  const tourner = (d: number) => { vue.rotation += d; salir(); };
  const incliner = (d: number) => { vue.inclinaison = borner(vue.inclinaison + d, INCL_MIN, INCL_MAX); salir(); };
  const zoomer = (sens: 1 | -1) => {
    vue.distance = borner(vue.distance * (sens === 1 ? ZOOM : 1 / ZOOM), DIST_MIN, DIST_MAX);
    salir();
  };

  // Interactions (aperçu) : posées sur la boîte, retirées à la destruction.
  const ecouteurs: [string, EventListener][] = [];
  if (apercu) {
    boite.setAttribute("tabindex", "0");
    boite.setAttribute("role", "img");
    boite.setAttribute("aria-label", ETIQUETTE_APERCU);
    boite.style.cursor = "grab";
    let glisse: { x: number; y: number } | null = null;
    const bas = (e: Event) => {
      const p = e as PointerEvent;
      glisse = { x: p.clientX, y: p.clientY };
      try { boite.setPointerCapture(p.pointerId); } catch { /* capture indisponible */ }
      boite.style.cursor = "grabbing";
    };
    const bouge = (e: Event) => {
      if (!glisse) return;
      const p = e as PointerEvent;
      vue.rotation += (p.clientX - glisse.x) * GLISSE_ROTATION;
      vue.inclinaison = borner(vue.inclinaison + (p.clientY - glisse.y) * GLISSE_INCLINAISON, INCL_MIN, INCL_MAX);
      glisse = { x: p.clientX, y: p.clientY };
      salir();
    };
    const haut = () => { glisse = null; boite.style.cursor = "grab"; };
    const touche = (e: Event) => {
      const k = (e as KeyboardEvent).key;
      if (k === "ArrowLeft") tourner(-PAS_ROTATION);
      else if (k === "ArrowRight") tourner(PAS_ROTATION);
      else if (k === "ArrowUp") incliner(PAS_INCLINAISON);
      else if (k === "ArrowDown") incliner(-PAS_INCLINAISON);
      else if (k === "+" || k === "=") zoomer(1);
      else if (k === "-" || k === "_") zoomer(-1);
      else return;
      e.preventDefault();
    };
    ecouteurs.push(["pointerdown", bas], ["pointermove", bouge], ["pointerup", haut], ["pointercancel", haut], ["keydown", touche]);
    for (const [t, f] of ecouteurs) boite.addEventListener(t, f);
  }

  ajuster();

  return {
    maj(s) {
      if (etat.detruit) return;
      m.maj(s);
      montee.sceneFaite = true;
      if (apercu) {
        retirerNoms();
        noms = s.lieux.map((l) => {
          const n = document.createElement("span");
          n.className = "nom-lieu";
          n.setAttribute("aria-hidden", "true");
          n.textContent = l.nom;
          n.style.visibility = "hidden";
          boite.append(n);
          return n;
        });
      }
      salir();
    },
    pause(p) {
      if (etat.detruit || etat.pause === p) return;
      etat.pause = p;
      if (p) ajuster(); else salir();
    },
    zoomer(sens) { if (!etat.detruit) zoomer(sens); },
    recentrer() { if (!etat.detruit) { Object.assign(vue, depart); salir(); } },
    detruire() {
      if (etat.detruit) return;
      etat.detruit = true;
      ajuster();
      reduit?.removeEventListener?.("change", majMouvement);
      document.removeEventListener("visibilitychange", surVisibilite);
      obsTheme.disconnect();
      obsTaille?.disconnect();
      for (const [t, f] of ecouteurs) boite.removeEventListener(t, f);
      if (apercu) {
        for (const a of ["tabindex", "role", "aria-label"]) boite.removeAttribute(a);
        boite.style.cursor = "";
      }
      retirerNoms();
      m.liberer();
    },
  };
}

/** Coordonnées du plan GEO vers le repère du groupe : centré, réduit, Y inversé (les hauteurs ne sont pas réduites). */
const versGroupe = ([x, y]: Point): [number, number] => [(x - CENTRE_X) * ECHELLE, -(y - CENTRE_Y) * ECHELLE];

function dansAnneau(r: Point[], [x, y]: Point): boolean {
  let dedans = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [xi, yi] = r[i], [xj, yj] = r[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}

/** Anneaux d'un quartier vers des formes : un anneau inclus dans un anneau précédent devient un trou (règle pair-impair). */
function formes(anneaux: Point[][]): THREE.Shape[] {
  const res: { bord: Point[]; forme: THREE.Shape }[] = [];
  for (const a of anneaux) {
    if (a.length < 3) continue;
    const pts = a.map((p) => new THREE.Vector2(...versGroupe(p)));
    const hote = res.find((r) => dansAnneau(r.bord, a[0]));
    if (hote) hote.forme.holes.push(new THREE.Path(pts));
    else res.push({ bord: a, forme: new THREE.Shape(pts) });
  }
  return res.map((r) => r.forme);
}

/** Moteur three.js réel, ou null si WebGL 2 est indisponible (three ne gère plus WebGL 1 depuis r163). */
function moteurThree(boite: HTMLElement, perte: () => void): MoteurMinimal | null {
  // Garde avant getContext : sous jsdom, getContext écrit « Not implemented » sur la console.
  if (typeof WebGL2RenderingContext === "undefined") return null;
  const canvas = document.createElement("canvas");
  let rendu: THREE.WebGLRenderer;
  try {
    const context = canvas.getContext("webgl2", { antialias: true, alpha: true });
    if (!context) return null;
    rendu = new THREE.WebGLRenderer({ canvas, context, antialias: true, alpha: true });
  } catch {
    return null;
  }
  rendu.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  canvas.style.display = "block";
  const surPerte = () => perte();
  canvas.addEventListener("webglcontextlost", surPerte);
  boite.append(canvas);

  let l = Math.max(1, boite.clientWidth), h = Math.max(1, boite.clientHeight);
  rendu.setSize(l, h);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, l / h, 1, 5000);
  const groupe = new THREE.Group();
  scene.add(groupe);

  const materiau = (couleur: string, opacite: number) => new THREE.MeshBasicMaterial({
    color: couleur, transparent: true, opacity: opacite, blending: THREE.AdditiveBlending, depthWrite: false,
  });
  const trait = (couleur: string, opacite: number) => new THREE.LineBasicMaterial({
    color: couleur, transparent: true, opacity: opacite, blending: THREE.AdditiveBlending,
  });

  let accent = "#ffffff";

  // Anneau au sol : permanent (symétrique, donc hors du groupe qui tourne), non reconstruit par `maj`.
  const anneauGeo = new THREE.RingGeometry(330, 334, 128);
  const anneauMat = materiau(accent, OPACITE.anneau);
  scene.add(new THREE.Mesh(anneauGeo, anneauMat));

  /** Géométries et matériaux de la scène courante, libérés à chaque `maj`. */
  let jetables: { dispose(): void }[] = [];
  /** Matériaux de la scène courante qui prennent --accent. */
  let neutres: (THREE.MeshBasicMaterial | THREE.LineBasicMaterial)[] = [];
  let sommets: THREE.Vector3[] = [];
  const neutre = <T extends THREE.MeshBasicMaterial | THREE.LineBasicMaterial>(mat: T): T => { neutres.push(mat); return mat; };

  const vider = () => {
    for (const o of [...groupe.children]) groupe.remove(o);
    for (const j of jetables) j.dispose();
    jetables = [];
    neutres = [];
    sommets = [];
  };
  const garder = <T extends { dispose(): void }>(j: T): T => { jetables.push(j); return j; };

  const v = new THREE.Vector3();
  return {
    rendre() { rendu.render(scene, camera); },
    couleurAccent(c) {
      accent = c;
      anneauMat.color.set(c);
      for (const mat of neutres) mat.color.set(c);
    },
    taille(nl, nh) {
      l = nl; h = nh;
      rendu.setSize(l, h);
      camera.aspect = l / h;
      camera.updateProjectionMatrix();
    },
    maj(s) {
      vider();
      for (const q of s.quartiers) {
        const geo = garder(new THREE.ExtrudeGeometry(formes(q.anneaux), { depth: q.hauteur, bevelEnabled: false }));
        const surface = garder(q.couleur ? materiau(q.couleur, OPACITE.controle) : neutre(materiau(accent, OPACITE.neutre)));
        groupe.add(new THREE.Mesh(geo, surface));
        const aretes = garder(new THREE.EdgesGeometry(geo, 30));
        const traitMat = garder(q.couleur ? trait(q.couleur, OPACITE.aretes) : neutre(trait(accent, OPACITE.aretes)));
        groupe.add(new THREE.LineSegments(aretes, traitMat));
      }
      // Contours des arrondissements : lignes au sol.
      const contourMat = garder(neutre(trait(accent, OPACITE.aretes)));
      for (const c of s.contours) {
        if (c.length < 2) continue;
        const geo = garder(new THREE.BufferGeometry().setFromPoints(c.map((p) => new THREE.Vector3(...versGroupe(p), 0))));
        groupe.add(new THREE.LineLoop(geo, contourMat));
      }
      if (s.seine.length > 1) {
        const geo = garder(new THREE.BufferGeometry().setFromPoints(s.seine.map((p) => new THREE.Vector3(...versGroupe(p), Z_SEINE))));
        groupe.add(new THREE.Line(geo, garder(neutre(trait(accent, OPACITE.seine)))));
      }
      if (s.lieux.length) {
        const colonne = garder(new THREE.CylinderGeometry(RAYON_LIEU, RAYON_LIEU, HAUT_LIEU, 6));
        colonne.rotateX(Math.PI / 2);
        const mat = garder(neutre(materiau(accent, OPACITE.lieux)));
        for (const lieu of s.lieux) {
          const [x, y] = versGroupe([lieu.x, lieu.y]);
          const c = new THREE.Mesh(colonne, mat);
          c.position.set(x, y, Z_LIEU);
          groupe.add(c);
          sommets.push(new THREE.Vector3(x, y, Z_NOM));
        }
      }
    },
    hauteur(f) { groupe.scale.z = Math.max(0.001, f); },
    orienter(rotation, inclinaison, distance) {
      groupe.rotation.z = rotation;
      camera.position.set(0, -distance * Math.cos(inclinaison), distance * Math.sin(inclinaison));
      camera.lookAt(0, 0, 0);
    },
    projeter() {
      groupe.updateMatrixWorld();
      camera.updateMatrixWorld();
      return sommets.map((s) => {
        v.copy(s).applyMatrix4(groupe.matrixWorld).project(camera);
        if (v.z > 1) return null;
        return { x: ((v.x + 1) / 2) * l, y: ((1 - v.y) / 2) * h };
      });
    },
    liberer() {
      canvas.removeEventListener("webglcontextlost", surPerte);
      vider();
      anneauGeo.dispose();
      anneauMat.dispose();
      rendu.dispose();
      // Rend le contexte au navigateur tout de suite ; déjà perdu, l'extension n'est plus disponible.
      if (!rendu.getContext().isContextLost()) rendu.forceContextLoss();
      canvas.remove();
    },
  };
}
