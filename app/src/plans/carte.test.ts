import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErreurServeur, type Api } from "../api";
import { centreArrondissement, GEO, quartierEn, versLonLat, versXY } from "../domaine/carte";
import { MONUMENTS } from "../domaine/monuments";
import { ID_ROYAUME } from "../domaine/royaume";
import { carte, lieu, quartier } from "../domaine/essai";
import { Magasin } from "../magasin";
import type { Carte } from "../types";
import { CADRE, echelle, etatsCarte, ouvrirCarte, pointCarte } from "./carte";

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
const apercu = (z: HTMLElement) => clic(z.querySelector("[aria-label='Aperçu joueurs']"));

beforeEach(() => localStorage.clear());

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
    expect(svg.getAttribute("viewBox")).toBe(`${CADRE.x} ${+CADRE.y.toFixed(2)} ${CADRE.w} ${+CADRE.h.toFixed(2)}`);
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

describe("plan Carte, plein écran", () => {
  const [lonND, latND] = versLonLat(MONUMENTS[0].x + 1, MONUMENTS[0].y);
  const masque = (el: Element) => el.hasAttribute("hidden") || (el as SVGElement).style.display === "none";

  it("plein_ecran_structure", () => {
    const { zone } = monter();
    for (const s of [".carte-barre", ".carte-legende", ".carte-zoom", ".carte-plan-svg", ".carte-messages"]) expect(zone.querySelector(s), s).not.toBeNull();
    expect(zone.querySelector(".carte-barre [data-sel=factions]")).not.toBeNull();
    expect(zone.querySelector(".carte-barre h2")!.textContent).toBe("Carte");
    expect(zone.querySelector(".carte-barre [data-fermer]")!.getAttribute("aria-label")).toBe("Fermer la carte");
    expect([...zone.querySelector("svg")!.children].filter((e) => e.tagName === "g").map((g) => g.getAttribute("class")))
      .toEqual(["qus", "arrs", "defense", "royaume", "monuments", "reperes", "numeros", "royaume-titre"]);
    expect(zone.querySelectorAll(".numeros text.num")).toHaveLength(20);
    expect(zone.querySelectorAll(".monuments g[data-pos]")).toHaveLength(MONUMENTS.length);
    apercu(zone);
    expect(zone.querySelector("[data-sel=factions]")).toBeNull();
  });

  it("reperes_masquables", () => {
    const k = carteEssai();
    k.lieux.nd = lieu({ nom: "Lieu sur Notre-Dame", type: "node", lon: lonND, lat: latND, pj: true });
    const { zone, fin } = monter(k);
    expect(zone.querySelector(".monuments g.lie[data-sel='lieu:nd']")).not.toBeNull();
    const btn = zone.querySelector("[data-reperes]")!;
    expect(btn.getAttribute("aria-pressed")).toBe("true");
    expect(masque(zone.querySelector(".monuments")!)).toBe(false);
    clic(btn);
    expect(masque(zone.querySelector(".monuments")!)).toBe(true);
    expect(btn.getAttribute("aria-pressed")).toBe("false");
    // le lieu fondu dans Notre-Dame redevient une pastille cliquable
    const pastille = zone.querySelector(".reperes [data-sel='lieu:nd']");
    expect(pastille).not.toBeNull();
    clic(pastille);
    expect(etatsCarte.get(zone)!.selection).toEqual({ type: "lieu", id: "nd" });
    fin();
    const { zone: z2 } = monter(k);
    expect(z2.querySelector(".reperes [data-sel='lieu:nd']")).not.toBeNull();
    expect(masque(z2.querySelector(".monuments")!)).toBe(true);
    expect(z2.querySelector("[data-reperes]")!.getAttribute("aria-pressed")).toBe("false");
  });

  it("legende_repli_memorise", () => {
    const { zone, fin } = monter();
    const titre = () => zone.querySelector<HTMLElement>(".carte-legende [data-groupe='Autres']")!;
    expect(titre().getAttribute("aria-expanded")).toBe("true");
    titre().focus();
    clic(titre());
    expect(titre().getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(titre());
    fin();
    const { zone: z2 } = monter();
    expect(z2.querySelector(".carte-legende [data-groupe='Autres']")!.getAttribute("aria-expanded")).toBe("false");
  });

  it("apercu_monument_sans_lieu_cache", () => {
    const k = carteEssai();
    k.lieux.nd = lieu({ nom: "Crypte secrète", type: "node", faction: "cercle", lon: lonND, lat: latND, pj: false });
    const { zone } = monter(k);
    expect(zone.querySelector(".monuments g.lie[data-sel='lieu:nd']")).not.toBeNull();
    apercu(zone);
    expect(zone.querySelector(".monuments g.lie")).toBeNull();
    expect(zone.querySelector(".monuments [data-sel='lieu:nd']")).toBeNull();
    expect(zone.innerHTML).not.toContain("Crypte secrète");
    expect(zone.querySelectorAll(".monuments g[data-pos]")).toHaveLength(MONUMENTS.length);
  });

  it("apercu_sans_royaume_si_siege_cache", () => {
    const k = carteEssai();
    k.lieux[ID_ROYAUME] = lieu({ nom: "Siège secret", type: "siege", lon: 2.34, lat: 48.885, pj: false });
    k.lieux.p1 = lieu({ nom: "Porte révélée", type: "porte", lon: 2.33, lat: 48.89, pj: true });
    const { zone } = monter(k);
    expect(zone.querySelector(".royaume ellipse")).not.toBeNull();
    apercu(zone);
    expect(zone.querySelector(".royaume ellipse")).toBeNull();
    expect(zone.innerHTML).not.toContain("Siège secret");
    expect(zone.querySelector(".reperes [data-sel='lieu:p1'] path.porte")).not.toBeNull();
  });

  it("apercu_legende_vue_joueurs", () => {
    const k = carteEssai();
    k.factions.ombre = { nom: "Ombre d'essai", couleur: "#654321", groupe: "Vampires", motif: "", ordre: 2 };
    k.lieux.cache.faction = "ombre";
    const { zone } = monter(k);
    expect(zone.querySelector(".carte-legende")!.textContent).toContain("Ombre d'essai");
    apercu(zone);
    expect(zone.querySelector(".carte-legende")!.textContent).not.toContain("Ombre d'essai");
    expect(zone.querySelector(".carte-legende")!.textContent).toContain("Cercle d'essai");
  });

  it("apercu_motifs_vue_joueurs", () => {
    const k = carteEssai();
    k.factions.rayee = { nom: "Rayée d'essai", couleur: "#445566", groupe: "Autres", motif: "hachures", ordre: 3 };
    k.factions.visible = { nom: "Visible d'essai", couleur: "#665544", groupe: "Autres", motif: "hachures", ordre: 4 };
    k.quartiers["72"].controle = "visible";
    k.lieux.cache.faction = "rayee";
    const { zone } = monter(k);
    apercu(zone);
    const defs = zone.querySelector("defs")!;
    expect(defs.querySelector("#h-rayee")).toBeNull();
    expect(defs.innerHTML).not.toContain("#445566");
    expect(defs.querySelector("#h-visible")).not.toBeNull();
    expect(zone.querySelector("path[data-qu='72']")!.getAttribute("fill")).toBe("url(#h-visible)");
  });

  it("apercu_sans_selection_factions", () => {
    const { zone } = monter();
    clic(zone.querySelector("[data-sel=factions]"));
    apercu(zone);
    expect(etatsCarte.get(zone)!.selection).toBeNull();
  });

  it("apercu_garde_la_vue", () => {
    const { zone } = monter();
    clic(zone.querySelector("[aria-label='Zoom avant']"));
    clic(zone.querySelector("[aria-label='Zoom avant']"));
    const avant = { ...etatsCarte.get(zone)!.vue };
    expect(avant.w).toBeLessThan(GEO.W);
    apercu(zone);
    apercu(zone);
    expect(etatsCarte.get(zone)!.vue).toEqual(avant);
  });

  it("zoome_montre_les_etiquettes", () => {
    const { zone } = monter();
    const svg = zone.querySelector("svg")!;
    expect(svg.classList.contains("zoome")).toBe(false);
    clic(zone.querySelector("[aria-label='Zoom avant']"));
    clic(zone.querySelector("[aria-label='Zoom avant']"));
    expect(svg.classList.contains("zoome")).toBe(false); // largeur 444 : au-dessus du seuil GEO.W / 2.5
    clic(zone.querySelector("[aria-label='Zoom avant']"));
    expect(svg.classList.contains("zoome")).toBe(true);
    clic(zone.querySelector("[data-recentrer]"));
    expect(svg.classList.contains("zoome")).toBe(false);
  });

  it("fermer_la_carte", () => {
    const { zone } = monter();
    const espion = vi.spyOn(document, "dispatchEvent");
    try {
      clic(zone.querySelector("[data-fermer]"));
      const ev = espion.mock.calls.map((c) => c[0]).find((e) => e instanceof KeyboardEvent);
      expect(ev).toBeDefined();
      expect((ev as KeyboardEvent).type).toBe("keydown");
      expect((ev as KeyboardEvent).key).toBe("Escape");
    } finally {
      espion.mockRestore();
    }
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
    // le SVG mesure exactement le cadre de départ, décalé de son origine : 1 pixel = 1 unité, clientX = x du plan
    svg.getBoundingClientRect = () => ({ left: CADRE.x, top: CADRE.y, x: CADRE.x, y: CADRE.y, width: CADRE.w, height: CADRE.h, right: CADRE.x + CADRE.w, bottom: CADRE.y + CADRE.h, toJSON: () => ({}) });
    return { m, zone, svg, ecrireElementCarte };
  }
  const btnPose = (z: HTMLElement) => [...z.querySelectorAll<HTMLButtonElement>(".carte-barre button")].find((b) => b.textContent === "Poser un lieu") ?? null;
  const clicEn = (el: Element, x: number, y: number) => el.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: x, clientY: y }));
  const champ = (z: HTMLElement, c: string) => z.querySelector<HTMLInputElement & HTMLSelectElement>(`.carte-bulle [data-champ=${c}]`)!;
  const saisir = (z: HTMLElement, c: string, v: string) => {
    const e = champ(z, c);
    e.value = v;
    e.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const boutonPanneau = (z: HTMLElement, t: string) => [...z.querySelectorAll<HTMLButtonElement>(".carte-bulle button")].find((b) => b.textContent === t) ?? null;
  const formNouveau = (z: HTMLElement) => z.querySelector(".carte-bulle [data-lieu='__nouveau']");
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
    expect(zone.querySelector(".carte-bulle [data-lieu='lieu-d-essai']")).not.toBeNull();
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

  /** SVG de la taille du plan, à l'origine (pour raisonner en pixels = unités sous une vue donnée). */
  const tailleDuPlan = (svg: SVGSVGElement) => {
    svg.getBoundingClientRect = () => ({ left: 0, top: 0, x: 0, y: 0, width: GEO.W, height: GEO.H, right: GEO.W, bottom: GEO.H, toJSON: () => ({}) });
  };

  it("pose_sous_zoom", () => {
    const { svg } = monterPose();
    tailleDuPlan(svg);
    expect(pointCarte(svg, { x: 100, y: 100, w: GEO.W / 2, h: GEO.H / 2 }, 0, 0)).toEqual([100, 100]);
    const [x, y] = pointCarte(svg, { x: 100, y: 100, w: GEO.W / 2, h: GEO.H / 2 }, GEO.W, GEO.H);
    expect(x).toBeCloseTo(100 + GEO.W / 2, 6);
    expect(y).toBeCloseTo(100 + GEO.H / 2, 6);
  });

  it("pose_sous_zoom_au_clic", async () => {
    const { zone, svg, ecrireElementCarte } = monterPose();
    tailleDuPlan(svg);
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
    expect(zone.querySelector(".carte-bulle [data-sel='arr:0']")).toBeNull();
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

describe("plan Carte, plan plein cadre", () => {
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
        expect(1 / echelle(svg, etat.vue)).toBeCloseTo(1 / Math.min(400 / CADRE.w, 300 / CADRE.h), 9);
      } finally {
        globalThis.ResizeObserver = original;
      }
    });
  });
});

describe("plan Carte, bulle", () => {
  const rect = (l: number, t: number, w: number, h: number) => () => ({ left: l, top: t, x: l, y: t, width: w, height: h, right: l + w, bottom: t + h, toJSON: () => ({}) }) as DOMRect;
  const bulle = (z: HTMLElement) => z.querySelector<HTMLElement>(".carte-bulle")!;
  const visible = (z: HTMLElement) => !!z.querySelector(".carte-bulle") && !bulle(z).hidden;
  /** Mesures d'un écran de 1000 × 800 : le SVG et .carte-paris le remplissent. */
  const mesurer = (z: HTMLElement) => {
    z.querySelector("svg")!.getBoundingClientRect = rect(0, 0, 1000, 800);
    z.querySelector<HTMLElement>(".carte-paris")!.getBoundingClientRect = rect(0, 0, 1000, 800);
  };

  it("clic_ouvre_la_bulle_en_lecture", () => {
    const { zone } = monter();
    clic(zone.querySelector("path[data-qu='72']"));
    expect(visible(zone)).toBe(true);
    expect(bulle(zone).getAttribute("role")).toBe("dialog");
    expect(bulle(zone).getAttribute("aria-label")).toBe(bulle(zone).querySelector("h3")!.textContent);
    expect(bulle(zone).querySelector("[data-champ]")).toBeNull();
    expect(bulle(zone).querySelector("[data-modifier]")).not.toBeNull();
    expect(bulle(zone).querySelector("[data-fermer-bulle]")).not.toBeNull();
  });

  it("lecture_arrondissement_enrichie", () => {
    const k = carteEssai();
    k.arrondissements["18"] = { controle: "cercle", pj: false, titre: "La Butte", resume: "Situation tendue", notes: "note MJ", statut: "valide", lieux: "" };
    const { zone } = monter(k);
    clic(zone.querySelector("path[data-arr='18']"));
    const t = txt(bulle(zone));
    expect(t).toContain("18e arrondissement · Buttes-Montmartre");
    expect(t).toContain("Situation tendue");
    expect(t).toContain("Validé");
    expect(t).toContain("Repères réels");
    expect(t).toContain("Montmartre, Sacré-Cœur");
    expect(t).not.toContain("note MJ");
    expect(bulle(zone).querySelector(".pastille-faction")).not.toBeNull();
    apercu(zone);
    clic(zone.querySelector("path[data-arr='18']"));
    expect(txt(bulle(zone))).not.toContain("Situation tendue");
    expect(txt(bulle(zone))).not.toContain("Validé");
  });

  it("modifier_ouvre_le_formulaire", () => {
    const { zone } = monter();
    clic(zone.querySelector("path[data-qu='72']"));
    clic(zone.querySelector("[data-modifier]"));
    const c = zone.querySelector(".carte-bulle [data-champ=controle]");
    expect(c).not.toBeNull();
    expect(document.activeElement).toBe(c);
    expect(bulle(zone).classList.contains("en-formulaire")).toBe(true);
    expect(zone.querySelector("[data-modifier]")).toBeNull();
  });

  it("apercu_sans_modifier", () => {
    const { zone } = monter();
    apercu(zone);
    clic(zone.querySelector("[data-sel='lieu:vu']"));
    expect(visible(zone)).toBe(true);
    expect(zone.querySelector("[data-modifier]")).toBeNull();
    expect(txt(zone)).not.toContain("secret du MJ");
    expect(txt(zone)).not.toContain("Cave cachée");
    expect(zone.innerHTML).not.toContain("Cave cachée");
  });

  it("echap_ferme_la_bulle_avant_le_plan", () => {
    const { zone } = monter();
    const recu = vi.fn();
    document.addEventListener("keydown", recu);
    try {
      clic(zone.querySelector("path[data-qu='72']"));
      const plan = zone.querySelector<HTMLElement>(".carte-plan-svg")!;
      plan.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(visible(zone)).toBe(false);
      expect(recu).not.toHaveBeenCalled();
      expect(etatsCarte.get(zone)).toMatchObject({ selection: null, edition: false, ancre: null });
      plan.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(recu).toHaveBeenCalledTimes(1);
      // en formulaire : Échap dans le champ lui retire le focus, puis Échap (focus sur body) ferme la bulle, pas le plan
      clic(zone.querySelector("path[data-qu='72']"));
      clic(zone.querySelector("[data-modifier]"));
      const titre = zone.querySelector<HTMLInputElement>(".carte-bulle [data-champ=titre]")!;
      titre.focus();
      titre.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(visible(zone)).toBe(true);
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(visible(zone)).toBe(false);
      expect(recu).toHaveBeenCalledTimes(1);
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      expect(recu).toHaveBeenCalledTimes(2);
    } finally {
      document.removeEventListener("keydown", recu);
    }
  });

  it("fermer_la_bulle_rend_le_focus_au_plan", () => {
    const { zone } = monter();
    clic(zone.querySelector("path[data-qu='72']"));
    clic(zone.querySelector("[data-fermer-bulle]"));
    expect(visible(zone)).toBe(false);
    expect(etatsCarte.get(zone)).toMatchObject({ selection: null, edition: false, ancre: null });
    expect(document.activeElement).toBe(zone.querySelector(".carte-plan-svg"));
  });

  it("bulle_suit_le_deplacement_sans_perdre_la_saisie", () => {
    const { zone } = monter();
    mesurer(zone);
    clic(zone.querySelector("[aria-label='Zoom avant']"));
    clic(zone.querySelector("[aria-label='Zoom avant']"));
    zone.querySelector("path[data-qu='72']")!.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 400, clientY: 300 }));
    clic(zone.querySelector("[data-modifier]"));
    const titre = zone.querySelector<HTMLInputElement>(".carte-bulle [data-champ=titre]")!;
    titre.focus();
    titre.value = "Brouillon";
    titre.dispatchEvent(new Event("input", { bubbles: true }));
    const avant = bulle(zone).style.left;
    expect(avant).not.toBe("");
    const svg = zone.querySelector("svg")!;
    svg.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: 500, clientY: 400 }));
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: 550, clientY: 400 }));
    window.dispatchEvent(new PointerEvent("pointerup", { clientX: 550, clientY: 400 }));
    expect(bulle(zone).style.left).not.toBe(avant);
    expect(zone.querySelector<HTMLInputElement>(".carte-bulle [data-champ=titre]")).toBe(titre);
    expect(titre.value).toBe("Brouillon");
    expect(document.activeElement).toBe(titre);
  });

  it("bulle_fermee_quand_le_lieu_disparait", () => {
    const { zone } = monter();
    clic(zone.querySelector("[data-sel='lieu:cache']"));
    expect(visible(zone)).toBe(true);
    apercu(zone);
    expect(visible(zone)).toBe(false);
    expect(zone.innerHTML).not.toContain("Cave cachée");
    expect(document.activeElement).toBe(zone.querySelector(".carte-plan-svg"));
  });

  it("recherche_recentre_et_ouvre", () => {
    const { zone } = monter();
    for (let i = 0; i < 3; i++) clic(zone.querySelector("[aria-label='Zoom avant']"));
    const etat = etatsCarte.get(zone)!;
    const w = etat.vue.w;
    const champ = zone.querySelector<HTMLInputElement>("input[type=search]")!;
    champ.value = "Phare";
    champ.dispatchEvent(new Event("input", { bubbles: true }));
    champ.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    const l = carteEssai().lieux.vu;
    const [x, y] = versXY(l.lon, l.lat);
    expect(etat.vue.w).toBe(w);
    expect(etat.vue.x + etat.vue.w / 2).toBeCloseTo(x, 6);
    expect(etat.vue.y + etat.vue.h / 2).toBeCloseTo(y, 6);
    expect(etat.selection).toEqual({ type: "lieu", id: "vu" });
    expect(etat.ancre).toEqual([x, y]);
    expect(visible(zone)).toBe(true);
    expect(txt(bulle(zone))).toContain("Phare révélé");
  });

  it("factions_en_bulle", () => {
    const { zone } = monter();
    clic(zone.querySelector("[data-sel=factions]"));
    expect(visible(zone)).toBe(true);
    expect(bulle(zone).querySelector(".factions-edition")).not.toBeNull();
    expect(etatsCarte.get(zone)!.ancre).not.toBeNull();
  });

  it("lieu_pose_ouvre_le_formulaire", () => {
    const { zone } = monter();
    zone.querySelector("svg")!.getBoundingClientRect = rect(0, 0, GEO.W, GEO.H);
    const [code, g] = Object.entries(GEO.qu).find(([c, q]) => quartierEn(q.cx, q.cy) === c)!;
    clic(zone.querySelector("[data-poser]"));
    zone.querySelector(`path[data-qu='${code}']`)!.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: g.cx, clientY: g.cy }));
    expect(visible(zone)).toBe(true);
    expect(bulle(zone).querySelector("[data-lieu='__nouveau']")).not.toBeNull();
    expect([...bulle(zone).querySelectorAll("button")].some((b) => b.textContent === "Créer le lieu")).toBe(true);
    expect(etatsCarte.get(zone)!.edition).toBe(true);
  });

  /** Plan monté avec une écriture d'élément (mock) ; `ecrire` décide de la réponse. */
  const monterEcriture = (ecrire: () => Promise<Carte> = async () => ({ ...carteEssai(), version: 2 })) => {
    const m = new Magasin();
    m.carte = carteEssai();
    const ecrireElementCarte = vi.fn(ecrire);
    const api = { montrer: vi.fn(), ecrireElementCarte, supprimerElementCarte: vi.fn() } as unknown as Api;
    const zone = document.createElement("div");
    document.body.replaceChildren(zone);
    ouvrirCarte(zone, m, api);
    return { zone, ecrireElementCarte };
  };
  const saisirTitre = (z: HTMLElement, v: string) => {
    const e = z.querySelector<HTMLInputElement>(".carte-bulle [data-champ=titre]")!;
    e.value = v;
    e.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const enregistrer = (z: HTMLElement) => clic([...z.querySelectorAll(".carte-bulle button")].find((b) => b.textContent === "Enregistrer")!);

  it("enregistrer_ramene_en_lecture", async () => {
    const { zone, ecrireElementCarte } = monterEcriture();
    clic(zone.querySelector("path[data-qu='72']"));
    clic(zone.querySelector("[data-modifier]"));
    saisirTitre(zone, "Titre d'essai");
    enregistrer(zone);
    await attendre();
    expect(ecrireElementCarte).toHaveBeenCalledTimes(1);
    expect(zone.querySelector(".carte-bulle [data-champ]")).toBeNull();
    expect(etatsCarte.get(zone)!.edition).toBe(false);
    expect(document.activeElement).toBe(zone.querySelector("[data-modifier]"));
  });

  it("brouillon_restant_garde_le_formulaire", async () => {
    let fin!: (k: Carte) => void;
    const { zone } = monterEcriture(() => new Promise<Carte>((r) => { fin = r; }));
    clic(zone.querySelector("path[data-qu='72']"));
    clic(zone.querySelector("[data-modifier]"));
    saisirTitre(zone, "Premier titre");
    enregistrer(zone);
    saisirTitre(zone, "Second titre"); // tapé pendant l'envoi : pas encore enregistré
    fin({ ...carteEssai(), version: 2 });
    await attendre();
    expect(zone.querySelector<HTMLInputElement>(".carte-bulle [data-champ=titre]")!.value).toBe("Second titre");
    expect(etatsCarte.get(zone)!.edition).toBe(true);
  });

  it("retour_sur_un_brouillon_ouvre_le_formulaire", () => {
    const { zone } = monter();
    clic(zone.querySelector("path[data-qu='72']"));
    clic(zone.querySelector("[data-modifier]"));
    saisirTitre(zone, "Brouillon");
    clic(zone.querySelector("[data-sel='lieu:vu']"));
    expect(zone.querySelector(".carte-bulle [data-champ]")).toBeNull(); // un autre élément : en lecture
    clic(zone.querySelector("path[data-qu='72']"));
    expect(zone.querySelector<HTMLInputElement>(".carte-bulle [data-champ=titre]")!.value).toBe("Brouillon");
    expect(zone.querySelector("[data-modifier]")).toBeNull();
  });
});

describe("plan Carte, vague de corrections finale", () => {
  const rect = (l: number, t: number, w: number, h: number) => () => ({ left: l, top: t, x: l, y: t, width: w, height: h, right: l + w, bottom: t + h, toJSON: () => ({}) }) as DOMRect;
  const bulle = (z: HTMLElement) => z.querySelector<HTMLElement>(".carte-bulle")!;
  const visible = (z: HTMLElement) => !bulle(z).hidden;
  const touche = (el: EventTarget, key: string) => el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  const btnLieu = (z: HTMLElement) => z.querySelector<HTMLButtonElement>(".carte-bulle [data-montrer-lieu]");
  /** Bulle d'un quartier en formulaire, focus dans le champ titre. */
  const formulaire = (z: HTMLElement) => {
    clic(z.querySelector("path[data-qu='72']"));
    clic(z.querySelector("[data-modifier]"));
    const titre = z.querySelector<HTMLInputElement>(".carte-bulle [data-champ=titre]")!;
    titre.focus();
    return titre;
  };

  // ---------- 1. Montrer un lieu aux joueurs ----------

  it("montrer_lieu_absent_si_cache_ou_en_apercu", () => {
    const { zone } = monter();
    clic(zone.querySelector("[data-sel='lieu:cache']"));
    expect(visible(zone)).toBe(true);
    expect(btnLieu(zone)).toBeNull();
    clic(zone.querySelector("[data-sel='lieu:vu']"));
    expect(btnLieu(zone)!.textContent).toBe("Montrer aux joueurs");
    apercu(zone);
    clic(zone.querySelector("[data-sel='lieu:vu']"));
    expect(visible(zone)).toBe(true);
    expect(btnLieu(zone)).toBeNull();
  });

  it("montrer_lieu_envoie_le_lieu", async () => {
    const { zone, api, m } = monter();
    clic(zone.querySelector("[data-sel='lieu:vu']"));
    clic(btnLieu(zone));
    await attendre();
    expect(api.montrer).toHaveBeenCalledWith({ quoi: "lieu", lieu: "vu" });
    expect(zone.querySelector("[role=status]")!.textContent).toBe("Lieu montré aux joueurs connectés à Foundry.");
    expect(btnLieu(zone)!.disabled).toBe(true);
    // une notification refait la bulle : le bouton reste désactivé, un second clic n'envoie rien
    m.appliquerCarte({ ...carteEssai(), version: 2 });
    expect(btnLieu(zone)!.disabled).toBe(true);
    clic(btnLieu(zone));
    await attendre();
    expect(api.montrer).toHaveBeenCalledTimes(1);
  });

  it("montrer_lieu_reactive_apres_deux_secondes", async () => {
    vi.useFakeTimers();
    try {
      const { zone } = monter();
      clic(zone.querySelector("[data-sel='lieu:vu']"));
      clic(btnLieu(zone));
      await vi.advanceTimersByTimeAsync(0);
      expect(btnLieu(zone)!.disabled).toBe(true);
      await vi.advanceTimersByTimeAsync(2000);
      expect(btnLieu(zone)!.disabled).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("montrer_lieu_erreur_du_serveur", async () => {
    const { zone } = monter(carteEssai(), async () => { throw new ErreurServeur(400, "Lieu inconnu ou caché aux joueurs."); });
    clic(zone.querySelector("[data-sel='lieu:vu']"));
    clic(btnLieu(zone));
    await attendre();
    expect(zone.querySelector("[role=alert]")!.textContent).toBe("Lieu inconnu ou caché aux joueurs.");
    expect(zone.querySelector("[role=status]")!.textContent).toBe("");
  });

  // ---------- 2. Glisser la carte garde le focus du champ ----------

  it("mousedown_sur_la_carte_garde_le_focus_de_la_bulle", () => {
    const { zone } = monter();
    const titre = formulaire(zone);
    const trace = zone.querySelector("path[data-qu='72']")!;
    const appui = () => {
      const ev = new MouseEvent("mousedown", { cancelable: true, bubbles: true });
      trace.dispatchEvent(ev);
      return ev.defaultPrevented;
    };
    expect(appui()).toBe(true);
    titre.blur();
    expect(appui()).toBe(false);
  });

  // ---------- 3. Bulle haute : sous le haut flottant, jamais sur l'ancre ----------

  it("bulle_haute_sous_le_haut_flottant", () => {
    const { zone } = monter();
    zone.querySelector("svg")!.getBoundingClientRect = rect(0, 0, 1280, 700);
    zone.querySelector<HTMLElement>(".carte-paris")!.getBoundingClientRect = rect(0, 0, 1280, 700);
    zone.querySelector<HTMLElement>(".carte-haut")!.getBoundingClientRect = rect(12, 12, 1256, 44);
    zone.querySelector<HTMLElement>(".carte-barre")!.getBoundingClientRect = rect(12, 12, 1256, 44);
    zone.querySelector<HTMLElement>(".carte-legende")!.getBoundingClientRect = rect(12, 500, 230, 188);
    zone.querySelector<HTMLElement>(".carte-zoom")!.getBoundingClientRect = rect(1100, 646, 168, 42);
    Object.defineProperty(bulle(zone), "offsetWidth", { configurable: true, get: () => 360 });
    Object.defineProperty(bulle(zone), "offsetHeight", { configurable: true, get: () => 676 });
    zone.querySelector("path[data-qu='72']")!.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: 400, clientY: 250 }));
    clic(zone.querySelector("[data-modifier]"));
    const b = bulle(zone);
    expect(b.style.maxHeight).toBe("626px"); // 700 - 12 (marge du bas) - 62 (sous le haut flottant)
    const top = parseFloat(b.style.top);
    const left = parseFloat(b.style.left);
    expect(top).toBeGreaterThanOrEqual(62);
    expect(["droite", "gauche"]).toContain(b.dataset.cote);
    expect(left >= 400 || left + 360 <= 400).toBe(true); // la boîte ne couvre pas l'ancre
  });

  // ---------- 4. Échap après un champ : la bulle, pas le plan ----------

  it("echap_apres_un_champ_ferme_la_bulle_pas_le_plan", () => {
    const { zone } = monter();
    const recu = vi.fn();
    document.addEventListener("keydown", recu);
    try {
      const titre = formulaire(zone);
      titre.value = "Brouillon";
      titre.dispatchEvent(new Event("input", { bubbles: true }));
      touche(titre, "Escape"); // le champ perd le focus, la bulle reste
      expect(document.activeElement).toBe(document.body);
      expect(visible(zone)).toBe(true);
      expect(recu).not.toHaveBeenCalled();
      touche(document.body, "Escape"); // focus sur body : la bulle se ferme, l'orbite ne le voit pas
      expect(visible(zone)).toBe(false);
      expect(recu).not.toHaveBeenCalled();
      touche(document.body, "Escape"); // bulle fermée : il atteint l'orbite
      expect(recu).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("keydown", recu);
    }
  });

  it("echap_sur_body_annule_la_pose", () => {
    const { zone } = monter();
    const recu = vi.fn();
    document.addEventListener("keydown", recu);
    try {
      clic(zone.querySelector("[data-poser]"));
      expect(zone.querySelector("[data-poser]")!.getAttribute("aria-pressed")).toBe("true");
      touche(document.body, "Escape");
      expect(zone.querySelector("[data-poser]")!.getAttribute("aria-pressed")).toBe("false");
      expect(recu).not.toHaveBeenCalled();
    } finally {
      document.removeEventListener("keydown", recu);
    }
  });

  it("croix_ferme_le_plan_meme_bulle_ouverte", () => {
    const { zone } = monter();
    const recu = vi.fn();
    document.addEventListener("keydown", recu);
    try {
      clic(zone.querySelector("path[data-qu='72']"));
      clic(zone.querySelector("[data-fermer]"));
      expect(recu).toHaveBeenCalledTimes(1);
      expect((recu.mock.calls[0][0] as KeyboardEvent).key).toBe("Escape");
    } finally {
      document.removeEventListener("keydown", recu);
    }
  });

  it("croix_ne_laisse_pas_remonter_le_clic", () => {
    // l'orbite rouvre le plan sur un clic de sa carte : le clic du ✕ ne doit pas lui parvenir
    const { zone } = monter();
    const parent = document.createElement("div");
    zone.replaceWith(parent);
    parent.append(zone);
    const recu = vi.fn();
    parent.addEventListener("click", recu);
    clic(zone.querySelector("[data-fermer]"));
    expect(recu).not.toHaveBeenCalled();
  });

  it("echap_ignore_apres_le_nettoyage", () => {
    const { zone, fin } = monter();
    clic(zone.querySelector("path[data-qu='72']"));
    fin();
    const recu = vi.fn();
    document.addEventListener("keydown", recu);
    try {
      touche(document.body, "Escape");
      expect(recu).toHaveBeenCalledTimes(1);
    } finally {
      document.removeEventListener("keydown", recu);
    }
  });

  // ---------- 5. Recentrage au clavier ----------

  it("entree_sur_un_lieu_hors_vue_recentre", () => {
    const { zone } = monter();
    const etat = etatsCarte.get(zone)!;
    Object.assign(etat.vue, { x: 0, y: 0, w: GEO.W / 6, h: GEO.H / 6 }); // coin haut gauche : le lieu est hors de la vue
    const w = etat.vue.w;
    touche(zone.querySelector("[data-sel='lieu:vu']")!, "Enter");
    const l = carteEssai().lieux.vu;
    const [x, y] = versXY(l.lon, l.lat);
    expect(etat.selection).toEqual({ type: "lieu", id: "vu" });
    expect(etat.vue.w).toBe(w);
    expect(etat.vue.x + etat.vue.w / 2).toBeCloseTo(x, 6);
    expect(etat.vue.y + etat.vue.h / 2).toBeCloseTo(y, 6);
  });

  it("entree_sur_un_lieu_visible_garde_la_vue", () => {
    const { zone } = monter();
    const etat = etatsCarte.get(zone)!;
    const avant = { ...etat.vue };
    touche(zone.querySelector("[data-sel='lieu:vu']")!, "Enter");
    expect(etat.vue).toEqual(avant);
  });

  it("entree_sur_un_arrondissement_ancre_au_centre", () => {
    const { zone } = monter();
    touche(zone.querySelector("path[data-arr='18']")!, "Enter");
    const etat = etatsCarte.get(zone)!;
    expect(etat.selection).toEqual({ type: "arr", n: 18 });
    expect(etat.ancre).toEqual(centreArrondissement("18"));
  });

  // ---------- 6. Petits défauts ----------

  it("recherche_videe_apres_entree", () => {
    const { zone, m } = monter();
    const champ = zone.querySelector<HTMLInputElement>("input[type=search]")!;
    const res = zone.querySelector<HTMLElement>("[data-resultat]")!;
    champ.value = "Phare";
    champ.dispatchEvent(new Event("input", { bubbles: true }));
    expect(res.hidden).toBe(false);
    touche(champ, "Enter");
    expect(etatsCarte.get(zone)!.selection).toEqual({ type: "lieu", id: "vu" });
    expect(res.hidden).toBe(true);
    expect(res.innerHTML).toBe("");
    m.appliquerCarte({ ...carteEssai(), version: 2 });
    expect(res.hidden).toBe(true);
  });

  it("recherche_videe_apres_clic", () => {
    const { zone } = monter();
    const champ = zone.querySelector<HTMLInputElement>("input[type=search]")!;
    const res = zone.querySelector<HTMLElement>("[data-resultat]")!;
    champ.value = "Phare";
    champ.dispatchEvent(new Event("input", { bubbles: true }));
    clic(res.querySelector("[data-sel='lieu:vu']"));
    expect(etatsCarte.get(zone)!.selection).toEqual({ type: "lieu", id: "vu" });
    expect(res.hidden).toBe(true);
    expect(res.innerHTML).toBe("");
  });

  it("factions_second_clic_ferme", () => {
    const { zone } = monter();
    clic(zone.querySelector("[data-sel=factions]"));
    expect(visible(zone)).toBe(true);
    clic(zone.querySelector("[data-sel=factions]"));
    expect(visible(zone)).toBe(false);
    expect(etatsCarte.get(zone)!.selection).toBeNull();
  });
});

describe("plan Carte, bulle déplaçable et repliable", () => {
  const rect = (l: number, t: number, w: number, h: number) => () => ({ left: l, top: t, x: l, y: t, width: w, height: h, right: l + w, bottom: t + h, toJSON: () => ({}) }) as DOMRect;
  const bulle = (z: HTMLElement) => z.querySelector<HTMLElement>(".carte-bulle")!;
  const barre = (z: HTMLElement) => z.querySelector<HTMLElement>(".carte-bulle-outils")!;
  const mesurer = (z: HTMLElement) => {
    z.querySelector("svg")!.getBoundingClientRect = rect(0, 0, 1000, 800);
    z.querySelector<HTMLElement>(".carte-paris")!.getBoundingClientRect = rect(0, 0, 1000, 800);
  };
  const glisser = (z: HTMLElement, de: [number, number], a: [number, number], cible: Element = barre(z)) => {
    cible.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, button: 0, clientX: de[0], clientY: de[1] }));
    window.dispatchEvent(new PointerEvent("pointermove", { clientX: a[0], clientY: a[1] }));
    window.dispatchEvent(new PointerEvent("pointerup", { clientX: a[0], clientY: a[1] }));
  };
  const ouvrir = (z: HTMLElement, code: string, x = 400, y = 300) =>
    z.querySelector(`path[data-qu='${code}']`)!.dispatchEvent(new MouseEvent("click", { bubbles: true, clientX: x, clientY: y }));

  it("glisser_la_barre_deplace_la_bulle_et_retire_la_fleche", () => {
    const { zone } = monter();
    mesurer(zone);
    ouvrir(zone, "72");
    bulle(zone).getBoundingClientRect = rect(500, 200, 300, 200);
    glisser(zone, [600, 210], [500, 310]);
    expect(bulle(zone).style.left).toBe("400px");
    expect(bulle(zone).style.top).toBe("300px");
    expect(bulle(zone).dataset.cote).toBeUndefined();
    expect(bulle(zone).classList.contains("posee")).toBe(true);
  });

  it("bulle_posee_ne_suit_plus_la_carte_ni_la_selection", () => {
    const { zone } = monter();
    mesurer(zone);
    ouvrir(zone, "72");
    bulle(zone).getBoundingClientRect = rect(500, 200, 300, 200);
    glisser(zone, [600, 210], [500, 310]);
    clic(zone.querySelector("[aria-label='Zoom avant']"));
    expect(bulle(zone).style.left).toBe("400px");
    ouvrir(zone, "1", 100, 100);
    expect(bulle(zone).style.left).toBe("400px");
    expect(bulle(zone).style.top).toBe("300px");
  });

  it("bulle_posee_reste_dans_l_ecran", () => {
    const { zone } = monter();
    mesurer(zone);
    ouvrir(zone, "72");
    bulle(zone).getBoundingClientRect = rect(500, 200, 300, 200);
    glisser(zone, [600, 210], [5000, -500]);
    expect(parseInt(bulle(zone).style.left)).toBeLessThanOrEqual(1000);
    expect(parseInt(bulle(zone).style.left)).toBeGreaterThanOrEqual(0);
    expect(parseInt(bulle(zone).style.top)).toBeGreaterThanOrEqual(0);
  });

  it("glisser_depuis_un_bouton_ne_deplace_pas", () => {
    const { zone } = monter();
    mesurer(zone);
    ouvrir(zone, "72");
    const avant = bulle(zone).style.left;
    glisser(zone, [600, 210], [500, 310], zone.querySelector("[data-modifier]")!);
    expect(bulle(zone).style.left).toBe(avant);
    expect(bulle(zone).classList.contains("posee")).toBe(false);
  });

  it("double_clic_replie_puis_deplie", () => {
    const { zone } = monter();
    ouvrir(zone, "72");
    const titre = bulle(zone).querySelector("h3")!.textContent!.trim();
    barre(zone).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(bulle(zone).classList.contains("repliee")).toBe(true);
    expect(zone.querySelector<HTMLElement>(".carte-bulle-corps")!.hidden).toBe(true);
    expect(zone.querySelector(".carte-bulle-titre")!.textContent).toBe(titre);
    barre(zone).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(bulle(zone).classList.contains("repliee")).toBe(false);
    expect(zone.querySelector<HTMLElement>(".carte-bulle-corps")!.hidden).toBe(false);
  });

  it("repliee_garde_la_saisie_et_suit_la_selection", () => {
    const { zone } = monter();
    ouvrir(zone, "72");
    clic(zone.querySelector("[data-modifier]"));
    const champ = zone.querySelector<HTMLInputElement>(".carte-bulle [data-champ=titre]")!;
    champ.value = "Brouillon";
    champ.dispatchEvent(new Event("input", { bubbles: true }));
    barre(zone).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    barre(zone).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    expect(zone.querySelector<HTMLInputElement>(".carte-bulle [data-champ=titre]")!.value).toBe("Brouillon");
    barre(zone).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    clic(zone.querySelector("[data-sel='lieu:vu']"));
    expect(bulle(zone).classList.contains("repliee")).toBe(true);
    expect(zone.querySelector(".carte-bulle-titre")!.textContent).toBe("Phare révélé");
  });

  it("fermer_remet_a_zero", () => {
    const { zone } = monter();
    mesurer(zone);
    ouvrir(zone, "72");
    bulle(zone).getBoundingClientRect = rect(500, 200, 300, 200);
    glisser(zone, [600, 210], [500, 310]);
    barre(zone).dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    clic(zone.querySelector("[data-fermer-bulle]"));
    ouvrir(zone, "72");
    expect(bulle(zone).classList.contains("posee")).toBe(false);
    expect(bulle(zone).classList.contains("repliee")).toBe(false);
    expect(bulle(zone).dataset.cote).toBeDefined();
  });
});

describe("plan Carte, numéros cliquables et arrondissements à trancher", () => {
  const bulle = (z: HTMLElement) => z.querySelector<HTMLElement>(".carte-bulle")!;
  const fenetre = (z: HTMLElement) => z.querySelector<HTMLElement>(".carte-trancher")!;
  const egalite = (): Carte => {
    const k = carteEssai();
    k.factions.rival = { nom: "Rivaux", couleur: "#aa3344", groupe: "Vampires", motif: "", ordre: 2 };
    k.camps = {
      "9": { camp: null, egalite: ["Autres", "Vampires"], tranche: false },
      "13": { camp: "Vampires", egalite: ["Autres", "Vampires"], tranche: true },
    };
    return k;
  };

  it("numero_ouvre_l_arrondissement", () => {
    const { zone } = monter();
    const num = zone.querySelector(".numeros [data-sel='arr:18']")!;
    expect(num).not.toBeNull();
    clic(num);
    expect(bulle(zone).hidden).toBe(false);
    expect(etatsCarte.get(zone)!.selection).toEqual({ type: "arr", n: 18 });
  });

  it("survol_d_un_numero_souligne_l_arrondissement", () => {
    const { zone } = monter();
    zone.querySelector(".numeros [data-sel='arr:18'] text")!.dispatchEvent(new MouseEvent("mouseover", { bubbles: true }));
    expect(zone.querySelector("path[data-arr='18']")!.classList.contains("survol")).toBe(true);
    zone.querySelector(".numeros [data-sel='arr:18'] text")!.dispatchEvent(new MouseEvent("mouseout", { bubbles: true }));
    expect(zone.querySelector("path[data-arr='18']")!.classList.contains("survol")).toBe(false);
  });

  it("fenetre_a_trancher_absente_sans_egalite", () => {
    const { zone } = monter();
    expect(fenetre(zone).hidden).toBe(true);
  });

  it("fenetre_a_trancher_liste_et_ouvre_le_choix", () => {
    const { zone } = monter(egalite());
    expect(fenetre(zone).hidden).toBe(false);
    const boutons = [...fenetre(zone).querySelectorAll<HTMLButtonElement>("h3 + ul [data-trancher]")];
    expect(boutons.map((b) => b.dataset.sel)).toEqual(["arr:9"]);
    expect(fenetre(zone).textContent).toContain("9e");
    expect(fenetre(zone).textContent).toContain("Autres / Vampires");
    clic(boutons[0]);
    expect(etatsCarte.get(zone)!.selection).toEqual({ type: "arr", n: 9 });
    const choix = zone.querySelector<HTMLSelectElement>(".carte-bulle [data-champ=camp]")!;
    expect(choix).not.toBeNull();
    expect(document.activeElement).toBe(choix);
  });

  it("fenetre_rappelle_les_egalites_deja_tranchees", () => {
    const { zone } = monter(egalite());
    const t = fenetre(zone).textContent!;
    expect(t).toContain("13e");
    expect(t).toContain("Vampires");
    expect(fenetre(zone).querySelector("[data-sel='arr:13']")).not.toBeNull();
  });

  it("fenetre_a_trancher_absente_en_apercu", () => {
    const { zone } = monter(egalite());
    apercu(zone);
    expect(fenetre(zone).hidden).toBe(true);
    expect(fenetre(zone).innerHTML).toBe("");
  });
});

describe("plan Carte, bulle sans collision de classes", () => {
  it("bulle_en_formulaire_sans_la_classe_globale_edition", () => {
    // la classe « edition » porte des règles globales (decisions.css) : la bulle ne doit jamais la porter
    const { zone } = monter();
    clic(zone.querySelector("path[data-qu='72']"));
    clic(zone.querySelector("[data-modifier]"));
    const b = zone.querySelector<HTMLElement>(".carte-bulle")!;
    expect(b.classList.contains("en-formulaire")).toBe(true);
    expect(b.classList.contains("edition")).toBe(false);
  });
});

describe("plan Carte, lieu hors de Paris", () => {
  it("lieu_sans_arrondissement_affiche_hors_de_paris", () => {
    const k = carteEssai();
    k.lieux.defense = lieu({ nom: "Grande Arche", type: "siege", lon: 2.236, lat: 48.8925, arr: 0, pj: true });
    const { zone } = monter(k);
    clic(zone.querySelector("[data-sel='lieu:defense']"));
    const t = zone.querySelector(".carte-bulle")!.textContent!;
    expect(t).toContain("Hors de Paris");
    expect(zone.querySelector(".carte-bulle [data-sel='arr:0']")).toBeNull();
  });
});
