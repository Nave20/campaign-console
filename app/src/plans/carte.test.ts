import { describe, expect, it, vi } from "vitest";
import { ErreurServeur, type Api } from "../api";
import { GEO } from "../domaine/carte";
import { carte, lieu, quartier } from "../domaine/essai";
import { Magasin } from "../magasin";
import type { Carte } from "../types";
import { ouvrirCarte } from "./carte";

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
