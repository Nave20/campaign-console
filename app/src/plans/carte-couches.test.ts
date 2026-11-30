import { describe, expect, it } from "vitest";
import { versLonLat, vueJoueurs } from "../domaine/carte";
import { carte, lieu } from "../domaine/essai";
import { MONUMENTS } from "../domaine/monuments";
import { ID_ROYAUME } from "../domaine/royaume";
import type { Carte, Faction } from "../types";
import { coucheDefense, coucheLieux, coucheMonuments, coucheNumeros, coucheRoyaume, coucheTitreDefense, coucheTitreRoyaume, legendeHtml } from "./carte-couches";

/** Analyse un balisage de couche dans un SVG, pour l'interroger comme le DOM réel. */
const svg = (balisage: string): SVGSVGElement => {
  const d = document.createElement("div");
  d.innerHTML = `<svg>${balisage}</svg>`;
  return d.querySelector("svg")!;
};
const html = (balisage: string): HTMLElement => {
  const d = document.createElement("div");
  d.innerHTML = balisage;
  return d;
};
const surNotreDame = (extra = {}) => {
  const [lon, lat] = versLonLat(MONUMENTS[0].x + 1, MONUMENTS[0].y);
  return lieu({ nom: "Lieu sur Notre-Dame", type: "node", lon, lat, ...extra });
};
const faction = (nom: string, groupe: string, ordre = 0): Faction => ({ nom, couleur: "#123456", groupe, motif: "", ordre });

describe("couches de la carte", () => {
  it("numeros_20", () => {
    const nums = [...svg(coucheNumeros()).querySelectorAll("text.num")].map((t) => t.textContent);
    expect(nums).toEqual(Array.from({ length: 20 }, (_, i) => String(i + 1)));
  });

  it("monument_lie_ouvre_le_lieu", () => {
    const k = carte({ lieux: { nd: surNotreDame() } });
    const m = svg(coucheMonuments(k, ""));
    const lie = m.querySelector("g.lie")!;
    expect(lie.getAttribute("data-sel")).toBe("lieu:nd");
    expect(lie.getAttribute("role")).toBe("button");
    expect(lie.getAttribute("tabindex")).toBe("0");
    expect(lie.getAttribute("aria-label")).toContain("Lieu sur Notre-Dame");
    expect(m.querySelectorAll("g[data-pos]")).toHaveLength(MONUMENTS.length);
    expect(svg(coucheLieux(k, "", false)).querySelector("[data-sel='lieu:nd']")).toBeNull();
    // repères masqués (fondre à faux) : le lieu redevient une pastille
    expect(svg(coucheLieux(k, "", false, false)).querySelector("[data-sel='lieu:nd'] circle.pastille-lieu")).not.toBeNull();
    // la couleur de la faction passe par la variable --c (un attribut stroke serait écrasé par la CSS)
    const kf = carte({ factions: { f: faction("F", "Mages") }, lieux: { nd: surNotreDame({ faction: "f" }) } });
    expect(svg(coucheMonuments(kf, "")).querySelector<SVGGElement>("g.lie")!.getAttribute("style")).toBe("--c:#123456");
    // la sélection courante marque le monument lié
    expect(svg(coucheMonuments(k, "lieu:nd")).querySelector("g.lie")!.classList.contains("sel")).toBe(true);
    // la vue des joueurs n'a pas pj : le monument lié s'y annonce révélé
    const vue = vueJoueurs(carte({ lieux: { nd: surNotreDame({ pj: true }) } }));
    expect(svg(coucheMonuments(vue, "")).querySelector("g.lie")!.getAttribute("aria-label")).toContain("révélé");
  });

  it("porte_en_arche", () => {
    const k = carte({ lieux: { p: lieu({ nom: "Porte d'essai", type: "porte", lon: 2.3, lat: 48.83 }) } });
    const g = svg(coucheLieux(k, "", false)).querySelector("[data-sel='lieu:p']")!;
    expect(g.querySelector("path.porte")).not.toBeNull();
    expect(g.querySelector("circle")).toBeNull();
  });

  it("royaume_remplace_le_siege", () => {
    const k: Carte = carte({ lieux: {
      [ID_ROYAUME]: lieu({ nom: "Siège d'essai", type: "siege", lon: 2.34, lat: 48.885 }),
      p1: lieu({ type: "porte", lon: 2.33, lat: 48.89 }),
      p2: lieu({ type: "porte", lon: 2.35, lat: 48.88 }),
    } });
    const r = svg(coucheRoyaume(k, ""));
    expect(r.querySelector("ellipse")).not.toBeNull();
    expect(r.querySelector(`[data-sel='lieu:${ID_ROYAUME}']`)!.getAttribute("role")).toBe("button");
    expect(r.textContent).not.toContain("Siège d'essai"); // le titre est dans sa propre couche
    expect(svg(coucheTitreRoyaume(k)).querySelector("text.royaume-nom")!.textContent).toBe("Siège d'essai");
    expect(svg(coucheLieux(k, "", false)).querySelector(`[data-sel='lieu:${ID_ROYAUME}']`)).toBeNull();
    const sans = carte({ lieux: { p1: k.lieux.p1, p2: k.lieux.p2 } });
    expect(coucheRoyaume(sans, "")).toBe("");
    expect(coucheTitreRoyaume(sans)).toBe("");
  });

  it("legende_groupes_et_repli", () => {
    const k = carte({
      factions: { m: faction("Mage d'essai", "Mages"), v: faction("Vampire d'essai", "Vampires") },
      lieux: { a: lieu({ faction: "m" }), b: lieu({ faction: "v" }) },
    });
    const l = html(legendeHtml(k, new Set(["Mages"]), true));
    const mages = l.querySelector("[data-groupe='Mages']")!;
    const vampires = l.querySelector("[data-groupe='Vampires']")!;
    expect(mages.getAttribute("aria-expanded")).toBe("false");
    expect(vampires.getAttribute("aria-expanded")).toBe("true");
    expect(mages.closest("section")!.querySelectorAll(".pastille-faction")).toHaveLength(0);
    expect(vampires.closest("section")!.querySelectorAll(".pastille-faction")).toHaveLength(1);
    expect(l.textContent).not.toContain("Mage d'essai");
    expect(l.textContent).toContain("Vampire d'essai");
    expect(l.textContent).toContain("À définir");
  });
});

describe("zone de La Défense (v1)", () => {
  const avecDefense = (pj = true) => carte({
    factions: { techno: faction("Technocratie (Symposium)", "Technocratie") },
    lieux: { "la-defense": lieu({ nom: "Grande Arche : le Symposium", type: "siege", faction: "techno", lon: 2.236, lat: 48.8925, pj }) },
  });

  it("defense_absente_sans_le_lieu", () => {
    expect(coucheDefense(carte({}), "")).toBe("");
    expect(coucheTitreDefense(carte({}))).toBe("");
  });

  it("defense_polygone_cliquable_ouvre_le_lieu", () => {
    const s = svg(coucheDefense(avecDefense(), ""));
    const g = s.querySelector("g.defense-zone")!;
    expect(g.getAttribute("data-sel")).toBe("lieu:la-defense");
    expect(g.getAttribute("role")).toBe("button");
    const d = g.querySelector("path")!.getAttribute("d")!;
    expect(d.startsWith("M")).toBe(true);
    expect(d.endsWith("Z")).toBe(true);
    expect(d.split("L")).toHaveLength(6); // six sommets
    expect(g.querySelector("path")!.getAttribute("style")).toContain("#123456");
    expect(svg(coucheDefense(avecDefense(), "lieu:la-defense")).querySelector("g.defense-zone.sel")).not.toBeNull();
  });

  it("defense_titre_et_sous_titre", () => {
    const t = svg(coucheTitreDefense(avecDefense())).textContent!;
    expect(t).toContain("LA DÉFENSE");
    expect(t).toContain("bastion technocrate");
  });

  it("defense_cachee_absente_en_apercu", () => {
    expect(coucheDefense(vueJoueurs(avecDefense(false)), "")).toBe("");
    expect(coucheDefense(vueJoueurs(avecDefense(true)), "")).not.toBe("");
  });
});
