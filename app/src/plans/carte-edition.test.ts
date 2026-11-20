import { describe, expect, it, vi } from "vitest";
import { ErreurServeur, type Api } from "../api";
import { carte, lieu } from "../domaine/essai";
import { Magasin } from "../magasin";
import type { Carte } from "../types";
import { ouvrirCarte } from "./carte";

const carteEssai = (): Carte => carte({
  factions: { cercle: { nom: "Cercle d'essai", couleur: "#2f5aa8", groupe: "Autres", motif: "", ordre: 1 } },
  lieux: {
    vu: lieu({ nom: "Phare révélé", type: "node", faction: "cercle", arr: 5, lon: 2.3, lat: 48.85, texte: "secret du MJ", texte_joueurs: "visible", pj: true }),
    cache: lieu({ nom: "Cave cachée", type: "refuge", arr: 11, lon: 2.37, lat: 48.86, texte: "autre secret", pj: false }),
  },
});

type Ecrire = (bloc: string, id: string, doc: object) => Promise<Carte>;

function monter(ecrire: Ecrire = async () => carteEssai()) {
  const m = new Magasin();
  m.carte = carteEssai();
  const ecrireElementCarte = vi.fn(ecrire);
  const api = { montrer: vi.fn(async () => ({ seq: 1 })), ecrireElementCarte } as unknown as Api;
  const zone = document.createElement("div");
  document.body.replaceChildren(zone);
  const fin = ouvrirCarte(zone, m, api);
  return { m, zone, fin, ecrireElementCarte };
}
const attendre = () => new Promise((r) => setTimeout(r, 0));
const clic = (el: Element | null) => el!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
const choisir = (z: HTMLElement, id: string) => clic(z.querySelector(`[data-sel='lieu:${id}']`));
const champ = (z: HTMLElement, c: string) => z.querySelector<HTMLInputElement & HTMLTextAreaElement & HTMLSelectElement>(`.carte-panneau [data-champ=${c}]`)!;
const saisir = (z: HTMLElement, c: string, v: string) => {
  const e = champ(z, c);
  e.value = v;
  e.dispatchEvent(new Event("input", { bubbles: true }));
};
const bouton = (z: HTMLElement, t: string) => [...z.querySelectorAll<HTMLButtonElement>(".carte-panneau button")].find((b) => b.textContent === t) ?? null;
const statut = (z: HTMLElement) => z.querySelector("[role=status]")!.textContent;
const alerte = (z: HTMLElement) => z.querySelector("[role=alert]")!.textContent;

describe("plan Carte, édition d'un lieu", () => {
  it("reveler_lieu", async () => {
    const reponse = { ...carteEssai(), version: 2 };
    const { m, zone, ecrireElementCarte } = monter(async () => reponse);
    const avant = m.carte!.lieux.cache;
    const appliquer = vi.spyOn(m, "appliquerCarte");
    choisir(zone, "cache");
    saisir(zone, "texte_joueurs", "Pour les joueurs");
    clic(bouton(zone, "Révéler aux joueurs"));
    await attendre();
    expect(ecrireElementCarte).toHaveBeenCalledWith("lieux", "cache", { ...avant, pj: true, texte_joueurs: "Pour les joueurs" });
    expect(appliquer).toHaveBeenCalledWith(reponse);
    expect(statut(zone)).toBe("Lieu révélé aux joueurs.");
  });

  it("cacher_lieu", async () => {
    const { m, zone, ecrireElementCarte } = monter();
    const avant = m.carte!.lieux.vu;
    choisir(zone, "vu");
    expect(bouton(zone, "Révéler aux joueurs")).toBeNull();
    clic(bouton(zone, "Cacher aux joueurs"));
    await attendre();
    expect(ecrireElementCarte).toHaveBeenCalledWith("lieux", "vu", { ...avant, pj: false });
    expect(statut(zone)).toBe("Lieu caché aux joueurs.");
  });

  it("enregistrer_garde_la_position", async () => {
    const { m, zone, ecrireElementCarte } = monter();
    const avant = m.carte!.lieux.cache;
    choisir(zone, "cache");
    saisir(zone, "nom", "Nom changé");
    champ(zone, "type").value = "usine";
    clic(bouton(zone, "Enregistrer"));
    await attendre();
    const doc = ecrireElementCarte.mock.calls[0][2] as typeof avant;
    expect(doc).toEqual({ ...avant, nom: "Nom changé", type: "usine" });
    expect([doc.lon, doc.lat, doc.arr]).toEqual([avant.lon, avant.lat, avant.arr]);
    expect(statut(zone)).toBe("Lieu enregistré.");
  });

  it("ecriture_part_de_la_copie_recente", async () => {
    const { m, zone, ecrireElementCarte } = monter();
    choisir(zone, "cache");
    const k = m.carte!;
    m.appliquerCarte({ ...k, version: 2, lieux: { ...k.lieux, cache: { ...k.lieux.cache, texte: "nouveau texte du MJ" } } });
    clic(bouton(zone, "Révéler aux joueurs"));
    await attendre();
    expect((ecrireElementCarte.mock.calls[0][2] as { texte: string }).texte).toBe("nouveau texte du MJ");
  });

  it("refus_affiche", async () => {
    const { zone } = monter(async () => { throw new ErreurServeur(400, "lieux.x.nom : trop long"); });
    choisir(zone, "cache");
    saisir(zone, "nom", "Nom refusé");
    clic(bouton(zone, "Enregistrer"));
    await attendre();
    expect(alerte(zone)).toContain("lieux.x.nom : trop long");
    expect(champ(zone, "nom").value).toBe("Nom refusé");
  });

  it("pas_d_edition_en_apercu", () => {
    const { zone } = monter();
    clic(zone.querySelector("[aria-label='Aperçu joueurs']"));
    choisir(zone, "vu");
    const p = zone.querySelector(".carte-panneau")!;
    expect(p.textContent).toContain("Phare révélé");
    expect(p.querySelectorAll("input, textarea, select, button[data-action]")).toHaveLength(0);
    expect(bouton(zone, "Cacher aux joueurs")).toBeNull();
  });

  it("note_en_cours_preservee", () => {
    const { m, zone } = monter();
    choisir(zone, "cache");
    const t = champ(zone, "texte");
    t.focus();
    saisir(zone, "texte", "ma note en cours");
    const k = m.carte!;
    m.appliquerCarte({ ...k, version: 2, lieux: { ...k.lieux, cache: { ...k.lieux.cache, nom: "Autre nom" } } });
    expect(champ(zone, "texte")).toBe(t);
    expect(t.value).toBe("ma note en cours");
    expect(document.activeElement).toBe(t);
  });

  it("apercu_pendant_une_ecriture_ne_montre_pas_le_formulaire", async () => {
    let fin!: (k: Carte) => void;
    const { zone } = monter(() => new Promise<Carte>((r) => { fin = r; }));
    choisir(zone, "vu");
    clic(bouton(zone, "Cacher aux joueurs"));
    clic(zone.querySelector("[aria-label='Aperçu joueurs']"));
    fin({ ...carteEssai(), version: 2 });
    await attendre();
    expect(zone.querySelector(".carte-panneau")!.textContent).not.toContain("Description (MJ)");
    expect(zone.querySelector(".carte-panneau")!.textContent).not.toContain("secret du MJ");
  });

  it("saisie_abandonnee_oubliee", () => {
    const { m, zone } = monter();
    choisir(zone, "cache");
    const t = champ(zone, "texte");
    t.focus();
    saisir(zone, "texte", "brouillon");
    t.blur();
    const k = m.carte!;
    m.appliquerCarte({ ...k, version: 2, lieux: { ...k.lieux, cache: { ...k.lieux.cache, texte: "version serveur" } } });
    expect(champ(zone, "texte").value).toBe("version serveur");
  });
});
