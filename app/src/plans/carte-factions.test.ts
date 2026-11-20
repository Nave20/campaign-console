import { describe, expect, it, vi } from "vitest";
import { ErreurServeur, type Api } from "../api";
import { carte } from "../domaine/essai";
import { Magasin } from "../magasin";
import type { Carte } from "../types";
import { ouvrirCarte } from "./carte";

const carteEssai = (): Carte => carte({
  factions: {
    alpha: { nom: "Faction Alpha", couleur: "#2f5aa8", groupe: "Cercles", motif: "hachures", ordre: 2 },
    f: { nom: "Faction F", couleur: "#aa3322", groupe: "Autres", motif: "", ordre: 5 },
  },
});

function monter(ecrire: (b: string, i: string, d: object) => Promise<Carte> = async () => carteEssai(), supprimer: (b: string, i: string) => Promise<Carte> = async () => carteEssai(), depart = carteEssai) {
  const m = new Magasin();
  m.carte = depart();
  const ecrireElementCarte = vi.fn(ecrire);
  const supprimerElementCarte = vi.fn(supprimer);
  const api = { montrer: vi.fn(), ecrireElementCarte, supprimerElementCarte } as unknown as Api;
  const zone = document.createElement("div");
  document.body.replaceChildren(zone);
  const fin = ouvrirCarte(zone, m, api);
  zone.querySelector<HTMLElement>("button[data-sel=factions]")!.click();
  return { m, zone, fin, ecrireElementCarte, supprimerElementCarte };
}
const attendre = () => new Promise((r) => setTimeout(r, 0));
const sel = <T extends HTMLElement>(z: HTMLElement, s: string) => z.querySelector<T>(`.carte-panneau ${s}`)!;
const saisir = (e: HTMLInputElement | HTMLSelectElement, v: string) => {
  e.value = v;
  e.dispatchEvent(new Event("input", { bubbles: true }));
};
const bouton = (z: HTMLElement, t: string, dans = ".carte-panneau") => [...z.querySelectorAll<HTMLButtonElement>(`${dans} button`)].find((b) => b.textContent === t) ?? null;
const ligne = (z: HTMLElement, id: string) => sel(z, `li[data-ligne=${id}]`);
const statut = (z: HTMLElement) => z.querySelector("[role=status]")!.textContent;
const alerte = (z: HTMLElement) => z.querySelector("[role=alert]")!.textContent;

describe("plan Carte, factions de la carte", () => {
  it("enregistrer_faction", async () => {
    const { m, zone, ecrireElementCarte } = monter();
    const avant = m.carte!.factions.alpha;
    expect(sel(zone, "input[type=color][aria-label='Couleur de Faction Alpha']")).not.toBeNull();
    saisir(sel(zone, "[data-faction=alpha][data-f=couleur]"), "#112233");
    saisir(sel(zone, "[data-faction=alpha][data-f=nom]"), "Faction Bêta");
    bouton(zone, "Enregistrer", ".carte-panneau li[data-ligne=alpha]")!.click();
    await attendre();
    expect(ecrireElementCarte).toHaveBeenCalledWith("factions", "alpha", { ...avant, nom: "Faction Bêta", couleur: "#112233" });
    expect(statut(zone)).toBe("Faction enregistrée.");
  });

  it("ajouter_faction", async () => {
    const { zone, ecrireElementCarte } = monter();
    saisir(sel(zone, "[data-nouvelle=nom]"), "Nouvelle Essai");
    saisir(sel(zone, "[data-nouvelle=groupe]"), "Autres");
    bouton(zone, "Ajouter")!.click();
    await attendre();
    expect(ecrireElementCarte).toHaveBeenCalledWith("factions", "nouvelle-essai", { nom: "Nouvelle Essai", couleur: "#8fa2ff", groupe: "Autres", motif: "", ordre: 6 });
    expect(statut(zone)).toBe("Faction ajoutée.");
  });

  it("faction_id_unique", async () => {
    const dep = () => carte({ factions: { "nouvelle-essai": { nom: "Nouvelle Essai", couleur: "#2f5aa8", groupe: "Autres", motif: "", ordre: 1 } } });
    const { zone, ecrireElementCarte } = monter(async () => dep(), async () => dep(), dep);
    saisir(sel(zone, "[data-nouvelle=nom]"), "Nouvelle Essai");
    bouton(zone, "Ajouter")!.click();
    await attendre();
    expect(ecrireElementCarte.mock.calls[0][1]).toBe("nouvelle-essai-2");
  });

  it("supprimer_faction_refusee", async () => {
    const { zone, supprimerElementCarte } = monter(undefined, async () => { throw new ErreurServeur(409, "faction f encore citée par : lieu Essai"); });
    bouton(zone, "Supprimer", ".carte-panneau li[data-ligne=f]")!.click();
    expect(supprimerElementCarte).not.toHaveBeenCalled();
    bouton(zone, "Confirmer la suppression")!.click();
    await attendre();
    expect(supprimerElementCarte).toHaveBeenCalledWith("factions", "f");
    expect(alerte(zone)).toBe("faction f encore citée par : lieu Essai");
    expect(ligne(zone, "f")).not.toBeNull();
  });

  it("supprimer_faction_confirmee", async () => {
    const reste = carte({ factions: { alpha: carteEssai().factions.alpha } });
    const { zone, m } = monter(undefined, async () => reste);
    bouton(zone, "Supprimer", ".carte-panneau li[data-ligne=f]")!.click();
    bouton(zone, "Confirmer la suppression")!.click();
    await attendre();
    m.appliquerCarte({ ...reste, version: 9 });
    expect(statut(zone)).toBe("Faction supprimée.");
    expect(ligne(zone, "f")).toBeNull();
  });

  it("nom_vide_refuse_a_la_creation", async () => {
    const { zone, ecrireElementCarte } = monter();
    bouton(zone, "Ajouter")!.click();
    await attendre();
    expect(ecrireElementCarte).not.toHaveBeenCalled();
    expect(alerte(zone)).toBe("La faction a besoin d'un nom.");
  });

  it("nom_vide_garde_l_ancien", async () => {
    const { zone, ecrireElementCarte, m } = monter();
    saisir(sel(zone, "[data-faction=alpha][data-f=nom]"), "  ");
    bouton(zone, "Enregistrer", ".carte-panneau li[data-ligne=alpha]")!.click();
    await attendre();
    expect(ecrireElementCarte).toHaveBeenCalledWith("factions", "alpha", m.carte!.factions.alpha);
  });

  it("note_en_cours_preservee", () => {
    const { zone, m } = monter();
    const champ = sel<HTMLInputElement>(zone, "[data-faction=alpha][data-f=nom]");
    champ.focus();
    saisir(champ, "Nom en cours");
    m.appliquerCarte({ ...carteEssai(), version: 5 });
    expect(sel<HTMLInputElement>(zone, "[data-faction=alpha][data-f=nom]").value).toBe("Nom en cours");
    expect(document.activeElement).toBe(sel(zone, "[data-faction=alpha][data-f=nom]"));
  });

  it("brouillon_garde_hors_focus", () => {
    const { zone, m } = monter();
    saisir(sel(zone, "[data-faction=alpha][data-f=nom]"), "Nom gardé");
    m.appliquerCarte({ ...carteEssai(), version: 5 });
    expect(sel<HTMLInputElement>(zone, "[data-faction=alpha][data-f=nom]").value).toBe("Nom gardé");
  });

  it("apercu_reste_une_legende", () => {
    const { zone } = monter();
    zone.querySelector<HTMLElement>("[aria-label='Aperçu joueurs']")!.click();
    expect(sel(zone, "input")).toBeNull();
    expect(sel(zone, ".legende")).not.toBeNull();
  });
});
