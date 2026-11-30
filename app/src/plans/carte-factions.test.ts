import { describe, expect, it, vi } from "vitest";
import { ErreurServeur, type Api } from "../api";
import { carte, lieu } from "../domaine/essai";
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
const sel = <T extends HTMLElement>(z: HTMLElement, s: string) => z.querySelector<T>(`.carte-bulle ${s}`)!;
const saisir = (e: HTMLInputElement | HTMLSelectElement, v: string) => {
  e.value = v;
  e.dispatchEvent(new Event("input", { bubbles: true }));
};
const bouton = (z: HTMLElement, t: string, dans = ".carte-bulle") => [...z.querySelectorAll<HTMLButtonElement>(`${dans} button`)].find((b) => b.textContent === t) ?? null;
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
    bouton(zone, "Enregistrer", ".carte-bulle li[data-ligne=alpha]")!.click();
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
    bouton(zone, "Supprimer", ".carte-bulle li[data-ligne=f]")!.click();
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
    bouton(zone, "Supprimer", ".carte-bulle li[data-ligne=f]")!.click();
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
    bouton(zone, "Enregistrer", ".carte-bulle li[data-ligne=alpha]")!.click();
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

  it("apercu_sans_panneau_factions", () => {
    const { zone } = monter();
    zone.querySelector<HTMLElement>("[aria-label='Aperçu joueurs']")!.click();
    // en aperçu, pas de panneau Factions : la sélection est levée, la légende flottante reste
    expect(sel(zone, "input")).toBeNull();
    expect(zone.querySelector<HTMLElement>("[data-panneau]")!.hidden).toBe(true);
    expect(zone.querySelector(".carte-legende")).not.toBeNull();
  });

  const differe = () => {
    let fin!: (k: Carte) => void;
    const p = new Promise<Carte>((r) => (fin = r));
    return { p, fin };
  };

  it("pas_de_rendu_en_apercu_apres_bascule", async () => {
    const d = differe();
    const { zone } = monter(() => d.p);
    bouton(zone, "Enregistrer", ".carte-bulle li[data-ligne=alpha]")!.click();
    zone.querySelector<HTMLElement>("[aria-label='Aperçu joueurs']")!.click();
    d.fin(carteEssai());
    await attendre();
    // en aperçu, pas de panneau Factions : la sélection est levée, la légende flottante reste
    expect(sel(zone, "input")).toBeNull();
    expect(zone.querySelector<HTMLElement>("[data-panneau]")!.hidden).toBe(true);
    expect(zone.querySelector(".carte-legende")).not.toBeNull();
  });

  it("pas_de_rendu_sur_le_formulaire_d_un_lieu", async () => {
    const d = differe();
    const dep = () => carte({ ...carteEssai(), lieux: { l1: lieu({ nom: "Lieu d'essai", arr: 5, lon: 2.3, lat: 48.85 }) } });
    const { zone } = monter(() => d.p, undefined, dep);
    bouton(zone, "Enregistrer", ".carte-bulle li[data-ligne=alpha]")!.click();
    zone.querySelector("[data-sel='lieu:l1']")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    zone.querySelector<HTMLElement>("[data-modifier]")!.click();
    d.fin(dep());
    await attendre();
    expect(sel(zone, "[data-f]")).toBeNull();
    expect(sel(zone, "[data-champ=nom]")).not.toBeNull();
  });

  it("saisie_d_une_autre_ligne_preservee", async () => {
    const d = differe();
    const { zone } = monter(() => d.p);
    bouton(zone, "Enregistrer", ".carte-bulle li[data-ligne=alpha]")!.click();
    const b = sel<HTMLInputElement>(zone, "[data-faction=f][data-f=nom]");
    b.focus();
    saisir(b, "Frappe en cours");
    b.setSelectionRange(3, 3);
    d.fin(carteEssai());
    await attendre();
    const apres = sel<HTMLInputElement>(zone, "[data-faction=f][data-f=nom]");
    expect(apres).toBe(b);
    expect(apres.value).toBe("Frappe en cours");
    expect(apres.selectionStart).toBe(3);
  });

  it("frappe_pendant_l_envoi_preservee", async () => {
    const d = differe();
    const { zone } = monter(() => d.p);
    const c = sel<HTMLInputElement>(zone, "[data-faction=alpha][data-f=nom]");
    c.focus();
    saisir(c, "Nom envoyé");
    c.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    saisir(c, "Nom envoyé, suite");
    c.setSelectionRange(4, 4);
    d.fin(carteEssai());
    await attendre();
    const apres = sel<HTMLInputElement>(zone, "[data-faction=alpha][data-f=nom]");
    expect(apres).toBe(c);
    expect(apres.value).toBe("Nom envoyé, suite");
    expect(apres.selectionStart).toBe(4);
  });

  it("meme_ordre_que_la_liste_controle", () => {
    const dep = () => carte({
      factions: {
        a: { nom: "Zèbre d'essai", couleur: "#2f5aa8", groupe: "Autres", motif: "", ordre: 1 },
        b: { nom: "Alpha d'essai", couleur: "#aa3322", groupe: "Autres", motif: "", ordre: 1 },
      },
      lieux: { l1: lieu({ nom: "Lieu d'essai", arr: 5, lon: 2.3, lat: 48.85 }) },
    });
    const { zone } = monter(undefined, undefined, dep);
    const panneau = [...zone.querySelectorAll<HTMLInputElement>(".carte-bulle [data-f=nom]")].map((i) => i.value);
    zone.querySelector("[data-sel='lieu:l1']")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    zone.querySelector<HTMLElement>("[data-modifier]")!.click();
    const controle = [...sel<HTMLSelectElement>(zone, "[data-champ=faction]").options].map((o) => o.textContent).filter((t) => t?.endsWith("d'essai"));
    expect(panneau).toEqual(["Alpha d'essai", "Zèbre d'essai"]);
    expect(controle).toEqual(panneau);
  });

  it("double_clic_une_seule_ecriture", async () => {
    const d = differe();
    const { zone, ecrireElementCarte } = monter(() => d.p);
    const b = bouton(zone, "Enregistrer", ".carte-bulle li[data-ligne=alpha]")!;
    b.click();
    b.click();
    d.fin(carteEssai());
    await attendre();
    expect(ecrireElementCarte).toHaveBeenCalledTimes(1);
  });

  it("brouillon_retire_si_retour_a_la_valeur_du_serveur", async () => {
    const { zone, ecrireElementCarte, m } = monter();
    const c = sel<HTMLInputElement>(zone, "[data-faction=alpha][data-f=nom]");
    saisir(c, "Autre");
    saisir(c, "Faction Alpha");
    m.appliquerCarte({ ...carteEssai(), factions: { ...carteEssai().factions, alpha: { ...carteEssai().factions.alpha, nom: "Renommée ailleurs" } }, version: 7 });
    expect(sel<HTMLInputElement>(zone, "[data-faction=alpha][data-f=nom]").value).toBe("Renommée ailleurs");
    void ecrireElementCarte;
  });
});
