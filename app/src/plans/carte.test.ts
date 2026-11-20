import { describe, expect, it, vi, type Mock } from "vitest";
import { ErreurServeur, type Api } from "../api";
import { GEO, quartierEn, versLonLat } from "../domaine/carte";
import { carte, lieu, quartier } from "../domaine/essai";
import { Magasin } from "../magasin";
import type { OptionsRelief, Relief } from "../holo/relief";
import type { SceneParis } from "../holo/scene";
import type { Carte } from "../types";
import { echelle, etatsCarte, ouvrirCarte, pointCarte } from "./carte";

const carteEssai = (): Carte => carte({
  factions: { cercle: { nom: "Cercle d'essai", couleur: "#2f5aa8", groupe: "Autres", motif: "", ordre: 1 } },
  quartiers: { "72": quartier({ ar: GEO.qu["72"].ar, nom: "La Chapelle", controle: "cercle" }) },
  lieux: {
    vu: lieu({ nom: "Phare révélé", type: "node", faction: "cercle", texte: "secret du MJ", texte_joueurs: "visible des joueurs", pj: true }),
    cache: lieu({ nom: "Cave cachée", type: "refuge", texte: "autre secret", pj: false }),
    fic: lieu({ nom: "Lieu fictif", type: "siege", texte: "", pj: true }),
  },
});

function monter(k: Carte = carteEssai(), montrer: () => Promise<unknown> = async () => ({ seq: 1 })) {
  const m = new Magasin();
  m.carte = k;
  const api = { montrer: vi.fn(montrer) } as unknown as Api & { montrer: ReturnType<typeof vi.fn> };
  const zone = document.createElement("div");
  document.body.replaceChildren(zone);
  const fin = ouvrirCarte(zone, m, api);
  return { m, api, zone, fin };
}
const attendre = () => new Promise((r) => setTimeout(r, 0));
const clic = (el: Element | null) => el!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
const txt = (z: HTMLElement) => z.textContent!.replace(/\s+/g, " ");

describe("plan Carte", () => {
  it("conteneur_sans_classe_d_orbite", () => {
    const { zone } = monter();
    expect(zone.querySelector(".carte-plan")).toBeNull();
    expect(zone.querySelector(".carte-paris")).not.toBeNull();
  });

  it("trace_80_quartiers", () => {
    const { zone } = monter();
    expect(zone.querySelectorAll("path[data-qu]")).toHaveLength(80);
    expect(zone.querySelectorAll("path[data-arr]")).toHaveLength(20);
  });

  it("couleur_heritee", () => {
    const { zone } = monter();
    expect(zone.querySelector("path[data-qu='72']")!.getAttribute("fill")).toBe("#2f5aa8");
    expect(zone.querySelector("path[data-qu='1']")!.getAttribute("fill")).toBe("var(--bloque)");
  });

  it("repere_lisible", () => {
    const { zone } = monter();
    expect(zone.querySelector("[data-sel='lieu:vu']")!.getAttribute("aria-label")).toBe("Phare révélé, Node, Cercle d'essai, révélé");
    expect(zone.querySelector("[data-sel='lieu:cache']")!.getAttribute("aria-label")).toContain("caché");
    expect(zone.querySelector("[data-sel='lieu:cache']")!.getAttribute("aria-label")).toContain("sans faction");
  });

  it("apercu_cache_le_secret", () => {
    const { zone } = monter();
    clic(zone.querySelector("[aria-label='Aperçu joueurs']"));
    expect(zone.querySelector("[data-sel='lieu:cache']")).toBeNull();
    clic(zone.querySelector("[data-sel='lieu:vu']"));
    expect(txt(zone)).toContain("visible des joueurs");
    expect(txt(zone)).not.toContain("secret du MJ");
    expect(txt(zone)).not.toContain("Cave cachée");
    expect(txt(zone)).toContain("Aperçu : ce que voient les joueurs dans Foundry");
    expect(zone.querySelector("[aria-label='Aperçu joueurs']")!.getAttribute("aria-pressed")).toBe("true");
  });

  it("apercu_recherche_et_selection_cachee", () => {
    const { zone } = monter();
    clic(zone.querySelector("[data-sel='lieu:cache']"));
    expect(txt(zone)).toContain("autre secret");
    clic(zone.querySelector("[aria-label='Aperçu joueurs']"));
    expect(txt(zone)).not.toContain("autre secret");
    const champ = zone.querySelector<HTMLInputElement>("input[type=search]")!;
    champ.value = "secret";
    champ.dispatchEvent(new Event("input", { bubbles: true }));
    expect(txt(zone)).not.toContain("Cave cachée");
  });

  it("montrer", async () => {
    const { zone, api } = monter();
    const b = zone.querySelector<HTMLButtonElement>("[data-montrer]")!;
    clic(b);
    await attendre();
    expect(api.montrer).toHaveBeenCalledWith("carte");
    expect(zone.querySelector("[role=status]")!.textContent).toBe("Demande envoyée : l'hologramme s'ouvre chez les joueurs connectés à Foundry.");
    expect(b.disabled).toBe(true);
  });

  it("montrer_echec", async () => {
    const { zone } = monter(carteEssai(), async () => { throw new ErreurServeur(0, "Serveur injoignable"); });
    clic(zone.querySelector("[data-montrer]"));
    await attendre();
    expect(zone.querySelector("[role=alert]")!.textContent).toBe("Serveur injoignable");
  });

  it("recherche_selectionne", () => {
    const { zone } = monter();
    const champ = zone.querySelector<HTMLInputElement>("input[type=search]")!;
    champ.value = "fictif";
    champ.dispatchEvent(new Event("input", { bubbles: true }));
    const premier = zone.querySelector("[data-resultat] [data-sel]") ?? zone.querySelector("[data-resultat] button");
    expect(premier).not.toBeNull();
    premier!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(zone.querySelector("[data-panneau]")!.textContent).toContain("Lieu fictif");
  });

  it("echap_vide_selection", () => {
    const { zone } = monter();
    const recu = vi.fn();
    document.addEventListener("keydown", recu);
    clic(zone.querySelector("[data-sel='lieu:vu']"));
    zone.querySelector("[data-sel='lieu:vu']")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(zone.querySelector("[data-panneau]")!.textContent).not.toContain("Phare révélé");
    expect(recu).not.toHaveBeenCalled();
    zone.querySelector("[data-sel='lieu:vu']")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(recu).toHaveBeenCalledTimes(1);
    document.removeEventListener("keydown", recu);
  });

  it("zoom_borne", () => {
    const { zone } = monter();
    const svg = zone.querySelector("svg")!;
    for (let i = 0; i < 40; i++) clic(zone.querySelector("[aria-label='Zoom avant']"));
    const w = Number(svg.getAttribute("viewBox")!.split(" ")[2]);
    expect(w).toBeCloseTo(GEO.W / 12, 1);
    clic(zone.querySelector("[data-recentrer]"));
    expect(svg.getAttribute("viewBox")).toBe(`0 0 ${GEO.W} ${GEO.H}`);
  });

  it("notification_met_a_jour_les_couleurs", () => {
    const { zone, m } = monter();
    const k = carteEssai();
    k.quartiers["72"].controle = "";
    m.appliquerCarte({ ...k, version: 2 });
    expect(zone.querySelector("path[data-qu='72']")!.getAttribute("fill")).toBe("var(--bloque)");
  });

  it("fermeture_retire_les_ecouteurs", async () => {
    const m = new Magasin();
    m.carte = carteEssai();
    const api = { montrer: vi.fn(async () => ({ seq: 1 })) } as unknown as Api & { montrer: ReturnType<typeof vi.fn> };
    const zone = document.createElement("div");
    document.body.replaceChildren(zone);
    ouvrirCarte(zone, m, api)();
    ouvrirCarte(zone, m, api);
    clic(zone.querySelector("[data-montrer]"));
    await attendre();
    expect(api.montrer).toHaveBeenCalledTimes(1);
  });
});

type Ecrire = (bloc: string, id: string, doc: object) => Promise<Carte>;

describe("plan Carte, poser un lieu", () => {
  const POSE = "Clique sur la carte pour poser le lieu (Entrée : au centre de la vue, Échap : annuler).";
  function monterPose(ecrire: Ecrire = async () => carteEssai(), k: Carte = carteEssai()) {
    const m = new Magasin();
    m.carte = k;
    const ecrireElementCarte = vi.fn(ecrire);
    const api = { montrer: vi.fn(async () => ({ seq: 1 })), ecrireElementCarte, supprimerElementCarte: vi.fn() } as unknown as Api;
    const zone = document.createElement("div");
    document.body.replaceChildren(zone);
    ouvrirCarte(zone, m, api);
    const svg = zone.querySelector("svg")!;
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, x: 0, y: 0, width: GEO.W, height: GEO.H, right: GEO.W, bottom: GEO.H, toJSON: () => ({}) });
    return { m, zone, svg, ecrireElementCarte };
  }
  const btnPose = (z: HTMLElement) => [...z.querySelectorAll<HTMLButtonElement>(".carte-outils button")].find((b) => b.textContent === "Poser un lieu") ?? null;
  const clicEn = (el: Element, x: number, y: number) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: x, clientY: y }));
  const champ = (z: HTMLElement, c: string) => z.querySelector<HTMLInputElement & HTMLSelectElement>(`.carte-panneau [data-champ=${c}]`)!;
  const saisir = (z: HTMLElement, c: string, v: string) => {
    const e = champ(z, c);
    e.value = v;
    e.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const boutonPanneau = (z: HTMLElement, t: string) => [...z.querySelectorAll<HTMLButtonElement>(".carte-panneau button")].find((b) => b.textContent === t) ?? null;
  const formNouveau = (z: HTMLElement) => z.querySelector(".carte-panneau [data-lieu='__nouveau']");
  /** Un quartier dont le centre (cx, cy) est bien dans son tracé. */
  const quartierSur = () => Object.entries(GEO.qu).find(([c, g]) => quartierEn(g.cx, g.cy) === c)!;

  it("pose_au_clic", async () => {
    const [code, g] = quartierSur();
    const { zone, svg, ecrireElementCarte } = monterPose();
    clic(btnPose(zone));
    expect(btnPose(zone)!.getAttribute("aria-pressed")).toBe("true");
    expect(zone.querySelector("[role=status]")!.textContent).toBe(POSE);
    clicEn(zone.querySelector(`path[data-qu='${code}']`) ?? svg, g.cx, g.cy);
    expect(formNouveau(zone)).not.toBeNull();
    expect(champ(zone, "nom").value).toBe("");
    expect(champ(zone, "type").value).toBe("autre");
    expect(zone.querySelector(".reperes g.provisoire")).not.toBeNull();
    expect(btnPose(zone)!.getAttribute("aria-pressed")).toBe("false");
    saisir(zone, "nom", "Lieu d'essai");
    clic(boutonPanneau(zone, "Créer le lieu"));
    await attendre();
    expect(ecrireElementCarte).toHaveBeenCalledTimes(1);
    const [bloc, id, doc] = ecrireElementCarte.mock.calls[0] as [string, string, Record<string, unknown>];
    expect([bloc, id]).toEqual(["lieux", "lieu-d-essai"]);
    const [lon, lat] = versLonLat(g.cx, g.cy);
    expect(doc).toEqual({ nom: "Lieu d'essai", type: "autre", faction: "", lon: expect.closeTo(lon, 6), lat: expect.closeTo(lat, 6), arr: GEO.qu[code].ar, texte: "", texte_joueurs: "", pj: false });
  });

  it("creation_selectionne_le_lieu_cree", async () => {
    const [, g] = quartierSur();
    let doc: Record<string, unknown> = {};
    const { zone, svg } = monterPose(async (_b, id, d) => {
      doc = d as Record<string, unknown>;
      const k = carteEssai();
      return { ...k, version: 2, lieux: { ...k.lieux, [id]: d as Carte["lieux"][string] } };
    });
    clic(btnPose(zone));
    clicEn(svg, g.cx, g.cy);
    saisir(zone, "nom", "Lieu d'essai");
    clic(boutonPanneau(zone, "Créer le lieu"));
    await attendre();
    expect(doc.nom).toBe("Lieu d'essai");
    expect(zone.querySelector("[role=status]")!.textContent).toBe("Lieu créé (caché aux joueurs).");
    expect(zone.querySelector(".carte-panneau [data-lieu='lieu-d-essai']")).not.toBeNull();
    expect(zone.querySelector("[data-sel='lieu:lieu-d-essai']")!.classList.contains("sel")).toBe(true);
    expect(zone.querySelector(".reperes g.provisoire")).toBeNull();
  });

  it("nom_obligatoire", async () => {
    const [, g] = quartierSur();
    const { zone, svg, ecrireElementCarte } = monterPose();
    clic(btnPose(zone));
    clicEn(svg, g.cx, g.cy);
    clic(boutonPanneau(zone, "Créer le lieu"));
    await attendre();
    expect(ecrireElementCarte).not.toHaveBeenCalled();
    expect(zone.querySelector("[role=alert]")!.textContent).toBe("Le lieu a besoin d'un nom.");
  });

  it("entree_dans_le_nom_cree_sans_envoyer_l_id_interne", async () => {
    const [, g] = quartierSur();
    const { zone, svg, ecrireElementCarte } = monterPose();
    clic(btnPose(zone));
    clicEn(svg, g.cx, g.cy);
    saisir(zone, "nom", "Lieu d'essai");
    champ(zone, "nom").dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await attendre();
    expect(ecrireElementCarte.mock.calls.map((c) => c[1])).toEqual(["lieu-d-essai"]);
  });

  it("annuler_abandonne_le_brouillon", () => {
    const [, g] = quartierSur();
    const { zone, svg, ecrireElementCarte } = monterPose();
    clic(btnPose(zone));
    clicEn(svg, g.cx, g.cy);
    saisir(zone, "nom", "Nom abandonné");
    clic(boutonPanneau(zone, "Annuler"));
    expect(formNouveau(zone)).toBeNull();
    expect(zone.querySelector(".reperes g.provisoire")).toBeNull();
    clic(btnPose(zone));
    clicEn(svg, g.cx, g.cy);
    expect(champ(zone, "nom").value).toBe("");
    expect(ecrireElementCarte).not.toHaveBeenCalled();
  });

  it("brouillon_neuf_survit_a_une_notification_et_a_un_detour", () => {
    const [, g] = quartierSur();
    const { m, zone, svg } = monterPose();
    clic(btnPose(zone));
    clicEn(svg, g.cx, g.cy);
    saisir(zone, "nom", "Nom en cours");
    m.appliquerCarte({ ...carteEssai(), version: 2 });
    expect(champ(zone, "nom").value).toBe("Nom en cours");
    clic(zone.querySelector("[data-sel='lieu:vu']"));
    expect(formNouveau(zone)).toBeNull();
    clic(zone.querySelector(".reperes g.provisoire"));
    expect(champ(zone, "nom").value).toBe("Nom en cours");
  });

  it("pose_sous_zoom", () => {
    const { svg } = monterPose();
    expect(pointCarte(svg, { x: 100, y: 100, w: GEO.W / 2, h: GEO.H / 2 }, 0, 0)).toEqual([100, 100]);
    const [x, y] = pointCarte(svg, { x: 100, y: 100, w: GEO.W / 2, h: GEO.H / 2 }, GEO.W, GEO.H);
    expect(x).toBeCloseTo(100 + GEO.W / 2, 6);
    expect(y).toBeCloseTo(100 + GEO.H / 2, 6);
  });

  it("pose_sous_zoom_au_clic", async () => {
    const { zone, svg, ecrireElementCarte } = monterPose();
    etatsCarte.get(zone)!.vue = { x: 100, y: 100, w: GEO.W / 2, h: GEO.H / 2 };
    clic(btnPose(zone));
    clicEn(svg, 0, 0);
    expect(zone.querySelector(".reperes g.provisoire")!.getAttribute("data-pos")).toBe("100.0 100.0");
    saisir(zone, "nom", "Lieu zoomé");
    clic(boutonPanneau(zone, "Créer le lieu"));
    await attendre();
    const [lon, lat] = versLonLat(100, 100);
    const doc = ecrireElementCarte.mock.calls[0][2] as { lon: number; lat: number };
    expect(doc.lon).toBeCloseTo(lon, 6);
    expect(doc.lat).toBeCloseTo(lat, 6);
  });

  it("creation_refusee_garde_le_brouillon", async () => {
    const [, g] = quartierSur();
    const { zone, svg } = monterPose(async () => { throw new ErreurServeur(400, "refus d'essai"); });
    clic(btnPose(zone));
    clicEn(svg, g.cx, g.cy);
    saisir(zone, "nom", "Nom refusé");
    clic(boutonPanneau(zone, "Créer le lieu"));
    await attendre();
    expect(zone.querySelector("[role=alert]")!.textContent).toBe("refus d'essai");
    expect(formNouveau(zone)).not.toBeNull();
    expect(champ(zone, "nom").value).toBe("Nom refusé");
    expect(zone.querySelector(".reperes g.provisoire")).not.toBeNull();
  });

  it("focus_sur_le_nom_apres_pose", () => {
    const [, g] = quartierSur();
    const { zone, svg } = monterPose();
    clic(btnPose(zone));
    clicEn(svg, g.cx, g.cy);
    expect(document.activeElement).toBe(champ(zone, "nom"));
    // reposer : le focus revient au nom
    zone.querySelector<HTMLElement>(".carte-plan-svg")!.focus();
    clic(btnPose(zone));
    zone.querySelector(".carte-plan-svg")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(document.activeElement).toBe(champ(zone, "nom"));
  });

  it("pose_desactivee_pendant_la_creation", async () => {
    const [, g] = quartierSur();
    let fin!: (k: Carte) => void;
    const { zone, svg } = monterPose(() => new Promise<Carte>((r) => { fin = r; }));
    clic(btnPose(zone));
    clicEn(svg, g.cx, g.cy);
    saisir(zone, "nom", "Lieu d'essai");
    clic(boutonPanneau(zone, "Créer le lieu"));
    expect(btnPose(zone)!.disabled).toBe(true);
    clic(btnPose(zone));
    expect(btnPose(zone)!.getAttribute("aria-pressed")).toBe("false");
    fin({ ...carteEssai(), version: 2 });
    await attendre();
    expect(btnPose(zone)!.disabled).toBe(false);
  });

  it("double_clic_creer_une_seule_ecriture", async () => {
    const [, g] = quartierSur();
    let fin!: (k: Carte) => void;
    const { zone, svg, ecrireElementCarte } = monterPose(() => new Promise<Carte>((r) => { fin = r; }));
    clic(btnPose(zone));
    clicEn(svg, g.cx, g.cy);
    saisir(zone, "nom", "Lieu d'essai");
    clic(boutonPanneau(zone, "Créer le lieu"));
    clic(boutonPanneau(zone, "Créer le lieu"));
    expect(ecrireElementCarte).toHaveBeenCalledTimes(1);
    fin({ ...carteEssai(), version: 2 });
    await attendre();
  });

  it("alerte_gardee_en_entrant_en_pose", async () => {
    const [, g] = quartierSur();
    const { zone, svg } = monterPose(async () => { throw new ErreurServeur(400, "refus d'essai"); });
    clic(btnPose(zone));
    clicEn(svg, g.cx, g.cy);
    saisir(zone, "nom", "Nom refusé");
    clic(boutonPanneau(zone, "Créer le lieu"));
    await attendre();
    clic(btnPose(zone));
    expect(zone.querySelector("[role=alert]")!.textContent).toBe("refus d'essai");
    // le message « Hors de Paris » posé par la pose est effacé par une pose réussie
    clicEn(svg, 1400, 100);
    expect(zone.querySelector("[role=alert]")!.textContent).toBe("Hors de Paris : pose impossible ici.");
    clicEn(svg, g.cx, g.cy);
    expect(zone.querySelector("[role=alert]")!.textContent).toBe("");
  });

  it("pose_avec_bandes", () => {
    const { svg } = monterPose();
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, x: 0, y: 0, width: GEO.W * 2, height: GEO.H, right: GEO.W * 2, bottom: GEO.H, toJSON: () => ({}) });
    const [x, y] = pointCarte(svg, { x: 0, y: 0, w: GEO.W, h: GEO.H }, GEO.W / 2, 0);
    expect(x).toBeCloseTo(0, 6);
    expect(y).toBeCloseTo(0, 6);
  });

  it("pose_hors_paris_refusee", () => {
    const { zone, svg } = monterPose();
    expect(versLonLat(1400, 100)[0]).toBeGreaterThan(2.55);
    clic(btnPose(zone));
    clicEn(svg, 1400, 100);
    expect(formNouveau(zone)).toBeNull();
    expect(zone.querySelector("[role=alert]")!.textContent).toBe("Hors de Paris : pose impossible ici.");
    expect(btnPose(zone)!.getAttribute("aria-pressed")).toBe("true");
  });

  it("pose_hors_quartier_arr_0", async () => {
    const { zone, svg, ecrireElementCarte } = monterPose();
    expect(quartierEn(2, 2)).toBeNull();
    clic(btnPose(zone));
    clicEn(svg, 2, 2);
    expect(formNouveau(zone)).not.toBeNull();
    expect(zone.querySelector(".carte-panneau [data-sel='arr:0']")).toBeNull();
    saisir(zone, "nom", "Lieu du bois");
    clic(boutonPanneau(zone, "Créer le lieu"));
    await attendre();
    expect((ecrireElementCarte.mock.calls[0][2] as { arr: number }).arr).toBe(0);
  });

  it("glisser_ne_pose_pas", () => {
    const { zone, svg } = monterPose();
    clic(zone.querySelector("[aria-label='Zoom avant']"));
    const avant = svg.getAttribute("viewBox");
    clic(btnPose(zone));
    svg.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 300, clientY: 200 }));
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 310, clientY: 200 }));
    window.dispatchEvent(new PointerEvent("pointerup", { clientX: 310, clientY: 200 }));
    clicEn(svg, 310, 200);
    expect(formNouveau(zone)).toBeNull();
    expect(svg.getAttribute("viewBox")).not.toBe(avant);
  });

  it("id_unique_a_la_creation", async () => {
    const [, g] = quartierSur();
    const k = carteEssai();
    k.lieux["lieu-d-essai"] = lieu({ nom: "Lieu d'essai" });
    const { zone, svg, ecrireElementCarte } = monterPose(async () => k, k);
    clic(btnPose(zone));
    clicEn(svg, g.cx, g.cy);
    saisir(zone, "nom", "Lieu d'essai");
    clic(boutonPanneau(zone, "Créer le lieu"));
    await attendre();
    expect(ecrireElementCarte.mock.calls[0][1]).toBe("lieu-d-essai-2");
  });

  it("entree_pose_au_centre", async () => {
    const { zone, ecrireElementCarte } = monterPose();
    clic(zone.querySelector("[aria-label='Zoom avant']"));
    clic(btnPose(zone));
    const plan = zone.querySelector<HTMLElement>(".carte-plan-svg")!;
    plan.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(formNouveau(zone)).not.toBeNull();
    saisir(zone, "nom", "Lieu central");
    clic(boutonPanneau(zone, "Créer le lieu"));
    await attendre();
    const [vx, vy, vw, vh] = zone.querySelector("svg")!.getAttribute("viewBox")!.split(" ").map(Number);
    const [lon, lat] = versLonLat(vx + vw / 2, vy + vh / 2);
    const doc = ecrireElementCarte.mock.calls[0][2] as { lon: number; lat: number };
    expect(doc.lon).toBeCloseTo(lon, 4);
    expect(doc.lat).toBeCloseTo(lat, 4);
  });

  it("echap_et_second_clic_quittent_la_pose", () => {
    const { zone } = monterPose();
    clic(btnPose(zone));
    zone.querySelector(".carte-plan-svg")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(btnPose(zone)!.getAttribute("aria-pressed")).toBe("false");
    expect(zone.querySelector("[role=status]")!.textContent).toBe("");
    clic(btnPose(zone));
    clic(btnPose(zone));
    expect(btnPose(zone)!.getAttribute("aria-pressed")).toBe("false");
  });

  it("pas_de_pose_en_apercu", () => {
    const { zone } = monterPose();
    expect(btnPose(zone)).not.toBeNull();
    clic(zone.querySelector("[aria-label='Aperçu joueurs']"));
    expect(btnPose(zone)).toBeNull();
  });
  it("focus_apres_creation", async () => {
    const [, g] = quartierSur();
    const { zone, svg } = monterPose(async (_b, id, d) => {
      const k = carteEssai();
      return { ...k, version: 2, lieux: { ...k.lieux, [id]: d as Carte["lieux"][string] } };
    });
    clic(btnPose(zone));
    clicEn(svg, g.cx, g.cy);
    saisir(zone, "nom", "Lieu d'essai");
    boutonPanneau(zone, "Créer le lieu")!.focus(); // comme un vrai clic : le focus est sur le bouton
    clic(boutonPanneau(zone, "Créer le lieu"));
    await attendre();
    expect(zone.querySelector("[data-lieu='lieu-d-essai']")).not.toBeNull();
    expect(document.activeElement).toBe(champ(zone, "nom"));
  });

  it("apercu_vide_alerte_et_statut", async () => {
    const [, g] = quartierSur();
    const { zone, svg } = monterPose(async () => { throw new ErreurServeur(400, "refus d'essai"); });
    clic(btnPose(zone));
    clicEn(svg, g.cx, g.cy);
    saisir(zone, "nom", "Nom refusé");
    clic(boutonPanneau(zone, "Créer le lieu"));
    await attendre();
    expect(zone.querySelector("[role=alert]")!.textContent).toBe("refus d'essai");
    clic(zone.querySelector("[aria-label='Aperçu joueurs']"));
    expect(zone.querySelector("[role=alert]")!.textContent).toBe("");
    expect(zone.querySelector("[role=status]")!.textContent).toBe("");
  });

  it("ecriture_resolue_pendant_apercu_reste_muette", async () => {
    const [, g] = quartierSur();
    let fin!: (k: Carte) => void;
    const { zone, svg } = monterPose(() => new Promise<Carte>((r) => { fin = r; }));
    clic(btnPose(zone));
    clicEn(svg, g.cx, g.cy);
    saisir(zone, "nom", "Lieu d'essai");
    clic(boutonPanneau(zone, "Créer le lieu"));
    clic(zone.querySelector("[aria-label='Aperçu joueurs']"));
    const k = carteEssai();
    fin({ ...k, version: 2, lieux: { ...k.lieux, "lieu-d-essai": lieu({ nom: "Lieu d'essai" }) } });
    await attendre();
    expect(zone.querySelector("[role=status]")!.textContent).toBe("");
    expect(zone.querySelector("[role=alert]")!.textContent).toBe("");
  });
});

describe("plan Carte, aperçu 3D", () => {
  /** Faux relief : enregistre les appels ; `surPerte` reste accessible pour simuler la perte du contexte. */
  function fauxRelief(renvoieNull = false) {
    const crees: { boite: HTMLElement; o: OptionsRelief; r: { [K in keyof Relief]: Mock<Relief[K]> } }[] = [];
    const fabrique = vi.fn((boite: HTMLElement, o: OptionsRelief) => {
      if (renvoieNull) return null;
      const r = {
        maj: vi.fn((s: SceneParis) => { boite.replaceChildren(...s.lieux.map((l) => Object.assign(document.createElement("span"), { className: "nom-lieu", textContent: l.nom }))); }),
        pause: vi.fn(), zoomer: vi.fn(), recentrer: vi.fn(),
        detruire: vi.fn(() => boite.replaceChildren()),
      };
      crees.push({ boite, o, r });
      return r;
    });
    return { fabrique, crees };
  }
  function monter3d(renvoieNull = false) {
    const m = new Magasin();
    m.carte = carteEssai();
    const api = { montrer: vi.fn(async () => ({ seq: 1 })) } as unknown as Api;
    const zone = document.createElement("div");
    document.body.replaceChildren(zone);
    const f = fauxRelief(renvoieNull);
    const fin = ouvrirCarte(zone, m, api, f.fabrique);
    const basculer = () => clic(zone.querySelector("[aria-label='Aperçu joueurs']"));
    return { m, zone, fin, basculer, ...f };
  }
  const svgPlan = (z: HTMLElement) => z.querySelector<HTMLElement>(".carte-plan-svg")!;
  const MSG = "Aperçu 3D indisponible : affichage en 2D.";

  it("apercu_3d_remplace_le_plan", () => {
    const { zone, basculer, fabrique, crees } = monter3d();
    expect(fabrique).not.toHaveBeenCalled();
    basculer();
    expect(fabrique).toHaveBeenCalledTimes(1);
    const [boite, o] = fabrique.mock.calls[0];
    expect(boite.classList.contains("carte-apercu-3d")).toBe(true);
    expect(boite.isConnected).toBe(true);
    expect(o.mode).toBe("apercu");
    expect(svgPlan(zone).hidden).toBe(true);
    const scene = crees[0].r.maj.mock.lastCall![0];
    expect(scene.lieux.map((l) => l.id).sort()).toEqual(["fic", "vu"]);
    expect(scene.lieux.map((l) => l.nom)).not.toContain("Cave cachée");
  });

  it("apercu_suit_la_carte", () => {
    const { m, basculer, crees } = monter3d();
    basculer();
    const avant = crees[0].r.maj.mock.calls.length;
    const k = carteEssai();
    m.appliquerCarte({ ...k, version: 2, lieux: { ...k.lieux, neuf: lieu({ nom: "Lieu essai", pj: true }) } });
    expect(crees[0].r.maj.mock.calls.length).toBe(avant + 1);
    const scene = crees[0].r.maj.mock.lastCall![0];
    expect(scene.lieux.map((l) => l.id)).toContain("neuf");
  });

  it("sortie_apercu_detruit", () => {
    const { zone, basculer, crees } = monter3d();
    basculer();
    basculer();
    expect(crees[0].r.detruire).toHaveBeenCalledTimes(1);
    expect(svgPlan(zone).hidden).toBe(false);
    expect(zone.querySelector(".carte-apercu-3d")).toBeNull();
  });

  it("apercu_repete_sans_fuite", () => {
    const { zone, basculer, fabrique, crees } = monter3d();
    const pleins = () => [...zone.querySelectorAll(".carte-apercu-3d")].filter((b) => b.childNodes.length > 0).length;
    for (let i = 0; i < 5; i++) {
      basculer();
      expect(pleins()).toBeLessThanOrEqual(1);
      expect(zone.querySelectorAll(".carte-apercu-3d").length).toBeLessThanOrEqual(1);
      basculer();
      expect(pleins()).toBe(0);
    }
    expect(fabrique).toHaveBeenCalledTimes(5);
    expect(crees.every((c) => c.r.detruire.mock.calls.length === 1)).toBe(true);
  });

  it("fermeture_detruit", () => {
    const { basculer, fin, crees } = monter3d();
    basculer();
    fin();
    expect(crees[0].r.detruire).toHaveBeenCalledTimes(1);
  });

  it("sans_webgl_reste_2d", () => {
    const { zone, basculer, fabrique } = monter3d(true);
    basculer();
    expect(fabrique).toHaveBeenCalledTimes(1);
    expect(svgPlan(zone).hidden).toBe(false);
    expect(zone.querySelector(".carte-apercu-3d")).toBeNull();
    expect(zone.querySelector("[role=status]")!.textContent).toContain("Aperçu 3D indisponible");
    expect(zone.querySelector("[role=status]")!.textContent).toBe(MSG);
  });

  it("perte_contexte_retour_2d", () => {
    const { zone, m, basculer, fabrique, crees } = monter3d();
    basculer();
    crees[0].o.surPerte!();
    expect(crees[0].r.detruire).toHaveBeenCalledTimes(1);
    expect(svgPlan(zone).hidden).toBe(false);
    expect(zone.querySelector(".carte-apercu-3d")).toBeNull();
    expect(zone.querySelector("[role=status]")!.textContent).toBe(MSG);
    expect(zone.querySelector("[aria-label='Aperçu joueurs']")!.getAttribute("aria-pressed")).toBe("true");
    // une notification ensuite ne relance pas la 3D
    m.appliquerCarte({ ...carteEssai(), version: 2 });
    expect(fabrique).toHaveBeenCalledTimes(1);
    expect(svgPlan(zone).hidden).toBe(false);
  });

  it("perte_pendant_la_fabrique", () => {
    const m = new Magasin();
    m.carte = carteEssai();
    const zone = document.createElement("div");
    document.body.replaceChildren(zone);
    const detruire = vi.fn();
    const fabrique = vi.fn((_b: HTMLElement, o: OptionsRelief) => {
      o.surPerte!();
      return { maj: vi.fn(), pause: vi.fn(), zoomer: vi.fn(), recentrer: vi.fn(), detruire };
    });
    ouvrirCarte(zone, m, { montrer: vi.fn() } as unknown as Api, fabrique);
    clic(zone.querySelector("[aria-label='Aperçu joueurs']"));
    expect(detruire).toHaveBeenCalled();
    expect(svgPlan(zone).hidden).toBe(false);
    expect(zone.querySelector("[role=status]")!.textContent).toBe(MSG);
  });

  it("fabrique_qui_leve_reste_2d_sans_reessai", () => {
    const m = new Magasin();
    m.carte = carteEssai();
    const zone = document.createElement("div");
    document.body.replaceChildren(zone);
    const fabrique = vi.fn((): Relief | null => { throw new Error("WebGL"); });
    ouvrirCarte(zone, m, { montrer: vi.fn() } as unknown as Api, fabrique);
    clic(zone.querySelector("[aria-label='Aperçu joueurs']"));
    expect(svgPlan(zone).hidden).toBe(false);
    expect(zone.querySelector(".carte-apercu-3d")).toBeNull();
    expect(zone.querySelector("[role=status]")!.textContent).toBe(MSG);
    m.appliquerCarte({ ...carteEssai(), version: 2 });
    expect(fabrique).toHaveBeenCalledTimes(1);
    expect(zone.querySelectorAll(".carte-apercu-3d")).toHaveLength(0);
  });

  it("maj_qui_leve_retour_2d_et_rendu_continue", () => {
    const m = new Magasin();
    m.carte = carteEssai();
    const zone = document.createElement("div");
    document.body.replaceChildren(zone);
    const detruire = vi.fn();
    const fabrique = vi.fn((): Relief => ({ maj: () => { throw new Error("maj"); }, pause: vi.fn(), zoomer: vi.fn(), recentrer: vi.fn(), detruire }));
    ouvrirCarte(zone, m, { montrer: vi.fn() } as unknown as Api, fabrique);
    clic(zone.querySelector("[aria-label='Aperçu joueurs']"));
    expect(detruire).toHaveBeenCalledTimes(1);
    expect(svgPlan(zone).hidden).toBe(false);
    expect(zone.querySelector(".carte-apercu-3d")).toBeNull();
    expect(zone.querySelector("[role=status]")!.textContent).toBe(MSG);
    m.appliquerCarte({ ...carteEssai(), version: 2 });
    expect(fabrique).toHaveBeenCalledTimes(1);
    expect(zone.querySelector("[aria-label='Aperçu joueurs']")!.getAttribute("aria-pressed")).toBe("true");
  });

  it("deux_objets_de_meme_version_une_seule_maj", () => {
    const { m, basculer, crees } = monter3d();
    basculer();
    const avant = crees[0].r.maj.mock.calls.length;
    m.carte = { ...m.carte! };
    (m as unknown as { prevenir(): void }).prevenir();
    expect(crees[0].r.maj.mock.calls.length).toBe(avant);
  });

  it("zoom_en_apercu", () => {
    const { zone, basculer, crees } = monter3d();
    basculer();
    const vue = { ...etatsCarte.get(zone)!.vue };
    clic(zone.querySelector("[data-zoom='1']"));
    clic(zone.querySelector("[data-zoom='-1']"));
    clic(zone.querySelector("[data-recentrer]"));
    const r = crees[0].r;
    expect(r.zoomer.mock.calls).toEqual([[1], [-1]]);
    expect(r.recentrer).toHaveBeenCalledTimes(1);
    expect(etatsCarte.get(zone)!.vue).toEqual(vue);
  });

  it("reperes_redimensionnes_au_retour_2d", () => {
    const { zone, basculer, crees } = monter3d();
    const svg = zone.querySelector("svg")!;
    // le SVG ne mesure rien tant que le plan est caché (comme un vrai navigateur)
    svg.getBoundingClientRect = () => ({ width: svgPlan(zone).hidden ? 0 : 500, height: 300, left: 0, top: 0, right: 500, bottom: 300, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
    const echelle = () => zone.querySelector("g[data-pos]")!.getAttribute("transform");
    const attendu = `scale(${(GEO.W / 500).toFixed(4)})`;
    basculer();
    basculer();
    expect(echelle()).toContain(attendu);
    basculer();
    crees[1].o.surPerte!();
    expect(echelle()).toContain(attendu);
  });

  it("panneau_fonctionne_en_apercu_3d", () => {
    const { zone, basculer } = monter3d();
    basculer();
    clic(zone.querySelector("[data-sel='factions']"));
    expect(txt(zone)).toContain("Cercle d'essai");
    const champ = zone.querySelector<HTMLInputElement>("input[type=search]")!;
    champ.value = "Phare";
    champ.dispatchEvent(new Event("input", { bubbles: true }));
    clic(zone.querySelector("[data-resultat] [data-sel='lieu:vu']"));
    expect(txt(zone)).toContain("visible des joueurs");
    expect(txt(zone)).not.toContain("secret du MJ");
  });

  describe("carte qui remplit son panneau", () => {
    const rect = (w: number, h: number) => () => ({ left: 0, top: 0, x: 0, y: 0, width: w, height: h, right: w, bottom: h, toJSON: () => ({}) }) as DOMRect;
    const monterSvg = () => { const { zone } = monter(); return { zone, svg: zone.querySelector("svg")! }; };
    const pleine = () => ({ x: 0, y: 0, w: GEO.W, h: GEO.H });

    it("echelle_avec_bandes_vides", () => {
      const { svg } = monterSvg();
      svg.getBoundingClientRect = rect(1000, 1000);
      expect(echelle(svg, pleine())).toBeCloseTo(Math.min(1000 / GEO.W, 1000 / GEO.H), 9);
    });

    it("molette_zoome_sous_le_curseur_avec_bandes", () => {
      const { zone, svg } = monterSvg();
      svg.getBoundingClientRect = rect(1000, 1000);
      const etat = etatsCarte.get(zone)!;
      const e = echelle(svg, pleine());
      const oy = (1000 - GEO.H * e) / 2;
      const [cx, cy] = [300, oy + GEO.H * e * 0.8];
      const avant = pointCarte(svg, etat.vue, cx, cy);
      svg.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100, clientX: cx, clientY: cy }));
      expect(etat.vue.w).toBeLessThan(GEO.W);
      const apres = pointCarte(svg, etat.vue, cx, cy);
      expect(Math.abs(apres[0] - avant[0])).toBeLessThan(0.5);
      expect(Math.abs(apres[1] - avant[1])).toBeLessThan(0.5);
    });

    it("glisser_suit_la_souris_avec_bandes", () => {
      const { zone, svg } = monterSvg();
      svg.getBoundingClientRect = rect(1000, 1000);
      const etat = etatsCarte.get(zone)!;
      Object.assign(etat.vue, { x: GEO.W / 4, y: GEO.H / 4, w: GEO.W / 2, h: GEO.H / 2 });
      const dep = { ...etat.vue };
      svg.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 500, clientY: 500 }));
      window.dispatchEvent(new PointerEvent("pointermove", { clientX: 600, clientY: 500 }));
      window.dispatchEvent(new PointerEvent("pointerup"));
      expect(etat.vue.x).toBeCloseTo(dep.x - 100 / echelle(svg, dep), 6);
    });

    it("molette_zoome_sous_le_curseur_avec_bandes_laterales", () => {
      const { zone, svg } = monterSvg();
      svg.getBoundingClientRect = rect(3000, 500);
      const etat = etatsCarte.get(zone)!;
      const [cx, cy] = [1500 + 100, 300];
      const avant = pointCarte(svg, etat.vue, cx, cy);
      svg.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaY: -100, clientX: cx, clientY: cy }));
      expect(etat.vue.w).toBeLessThan(GEO.W);
      const apres = pointCarte(svg, etat.vue, cx, cy);
      expect(Math.abs(apres[0] - avant[0])).toBeLessThan(0.5);
      expect(Math.abs(apres[1] - avant[1])).toBeLessThan(0.5);
    });

    it("glisser_suit_la_souris_avec_bandes_laterales", () => {
      const { zone, svg } = monterSvg();
      svg.getBoundingClientRect = rect(3000, 500);
      const etat = etatsCarte.get(zone)!;
      Object.assign(etat.vue, { x: GEO.W / 4, y: GEO.H / 4, w: GEO.W / 2, h: GEO.H / 2 });
      const dep = { ...etat.vue };
      svg.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 1500, clientY: 250 }));
      window.dispatchEvent(new PointerEvent("pointermove", { clientX: 1560, clientY: 250 }));
      window.dispatchEvent(new PointerEvent("pointerup"));
      expect(etat.vue.x).toBeCloseTo(dep.x - 60 / echelle(svg, dep), 6);
    });

    it("observateur_deconnecte_au_nettoyage", () => {
      const original = globalThis.ResizeObserver;
      let coupes = 0;
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() { coupes++; }
      } as unknown as typeof ResizeObserver;
      try {
        const { fin } = monter();
        expect(coupes).toBe(0);
        fin();
        expect(coupes).toBe(1);
      } finally {
        globalThis.ResizeObserver = original;
      }
    });

    it("repères_suivent_la_taille_du_panneau", () => {
      const original = globalThis.ResizeObserver;
      let rappel: (() => void) | null = null;
      globalThis.ResizeObserver = class {
        constructor(cb: () => void) { rappel = cb; }
        observe() {}
        unobserve() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver;
      try {
        const { zone, svg } = monterSvg();
        svg.getBoundingClientRect = rect(1000, 1000);
        const etat = etatsCarte.get(zone)!;
        expect(rappel).not.toBeNull();
        rappel!();
        const transform = () => zone.querySelector("g[data-pos]")!.getAttribute("transform");
        expect(transform()).toContain(`scale(${(1 / echelle(svg, etat.vue)).toFixed(4)})`);
        svg.getBoundingClientRect = rect(400, 300);
        rappel!();
        expect(transform()).toContain(`scale(${(1 / echelle(svg, etat.vue)).toFixed(4)})`);
        expect(1 / echelle(svg, etat.vue)).toBeCloseTo(1 / Math.min(400 / GEO.W, 300 / GEO.H), 9);
      } finally {
        globalThis.ResizeObserver = original;
      }
    });
  });
});
