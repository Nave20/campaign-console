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

  it("perte_de_focus_de_la_fenetre_ne_refait_pas_le_panneau_sous_le_champ_actif", () => {
    const { m, zone } = monter();
    choisir(zone, "cache");
    const t = champ(zone, "texte");
    t.focus();
    saisir(zone, "texte", "ma note en cours");
    t.setSelectionRange(3, 6);
    const k = m.carte!;
    m.appliquerCarte({ ...k, version: 2, lieux: { ...k.lieux, cache: { ...k.lieux.cache, nom: "Autre nom" } } });
    t.dispatchEvent(new FocusEvent("focusout", { bubbles: true, relatedTarget: null })); // Alt-Tab : le champ garde le focus
    expect(champ(zone, "texte")).toBe(t);
    expect(t.value).toBe("ma note en cours");
    expect(t.selectionStart).toBe(3);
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

  it("brouillon_garde_jusqu_a_l_enregistrement_et_champs_non_modifies_frais", () => {
    const { m, zone } = monter();
    choisir(zone, "cache");
    const t = champ(zone, "texte");
    t.focus();
    saisir(zone, "texte", "brouillon");
    t.blur();
    const k = m.carte!;
    m.appliquerCarte({ ...k, version: 2, lieux: { ...k.lieux, cache: { ...k.lieux.cache, texte: "version serveur", nom: "Nom du serveur" } } });
    expect(champ(zone, "texte").value).toBe("brouillon");
    expect(champ(zone, "nom").value).toBe("Nom du serveur");
  });

  it("echap_dans_un_champ_garde_brouillon_et_selection", () => {
    const { zone } = monter();
    choisir(zone, "cache");
    const t = champ(zone, "texte");
    t.focus();
    saisir(zone, "texte", "brouillon");
    t.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(document.activeElement).not.toBe(t);
    expect(champ(zone, "texte")).not.toBeNull();
    expect(champ(zone, "texte").value).toBe("brouillon");
    // Échap hors champ : la sélection est levée
    zone.querySelector(".carte-panneau")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(zone.querySelector(".carte-panneau [data-champ=texte]")).toBeNull();
  });

  it("brouillon_garde_apres_un_detour_par_un_autre_lieu", () => {
    const { zone } = monter();
    choisir(zone, "cache");
    saisir(zone, "nom", "Nom en cours");
    choisir(zone, "vu");
    expect(champ(zone, "nom").value).toBe("Phare révélé");
    choisir(zone, "cache");
    expect(champ(zone, "nom").value).toBe("Nom en cours");
  });

  it("brouillon_garde_apres_un_detour_par_un_quartier", () => {
    const { zone } = monter();
    choisir(zone, "cache");
    saisir(zone, "nom", "Nom en cours");
    clic(zone.querySelector("[data-sel^='qu:']"));
    expect(zone.querySelector(".carte-panneau [data-champ=nom]")).toBeNull();
    choisir(zone, "cache");
    expect(champ(zone, "nom").value).toBe("Nom en cours");
  });

  it("apercu_bascule_avec_brouillon", () => {
    const { zone } = monter();
    choisir(zone, "vu");
    saisir(zone, "texte", "secret du brouillon");
    const bascule = () => clic(zone.querySelector("[aria-label='Aperçu joueurs']"));
    bascule();
    const p = zone.querySelector(".carte-panneau")!;
    expect(p.querySelectorAll("input, textarea, select")).toHaveLength(0);
    expect(p.textContent).not.toContain("secret du brouillon");
    expect(p.textContent).not.toContain("Description (MJ)");
    bascule();
    expect(champ(zone, "texte").value).toBe("secret du brouillon");
  });

  it("reveler_envoie_le_formulaire_complet", async () => {
    const { m, zone, ecrireElementCarte } = monter();
    const avant = m.carte!.lieux.cache;
    choisir(zone, "cache");
    saisir(zone, "nom", "Nouveau nom");
    saisir(zone, "texte", "Nouvelle description");
    clic(bouton(zone, "Révéler aux joueurs"));
    await attendre();
    expect(ecrireElementCarte).toHaveBeenCalledWith("lieux", "cache", { ...avant, nom: "Nouveau nom", texte: "Nouvelle description", pj: true });
  });

  it("serveur_change_le_nom_pendant_que_le_mj_edite_le_texte", async () => {
    const { m, zone, ecrireElementCarte } = monter();
    choisir(zone, "cache");
    const t = champ(zone, "texte");
    t.focus();
    saisir(zone, "texte", "ma note");
    const k = m.carte!;
    m.appliquerCarte({ ...k, version: 2, lieux: { ...k.lieux, cache: { ...k.lieux.cache, nom: "Nom du serveur" } } });
    clic(bouton(zone, "Enregistrer"));
    await attendre();
    const doc = ecrireElementCarte.mock.calls[0][2] as { nom: string; texte: string };
    expect([doc.nom, doc.texte]).toEqual(["Nom du serveur", "ma note"]);
  });

  it("ecriture_d_un_lieu_n_efface_pas_le_brouillon_d_un_autre_et_b_pas_ignore", async () => {
    let fin!: (k: Carte) => void;
    let n = 0;
    const { m, zone, ecrireElementCarte } = monter(() => (n++ === 0 ? new Promise<Carte>((r) => { fin = r; }) : Promise.resolve(carteEssai())));
    choisir(zone, "cache");
    saisir(zone, "nom", "Brouillon A");
    clic(bouton(zone, "Enregistrer")); // écriture de A en cours
    choisir(zone, "vu");
    saisir(zone, "nom", "Brouillon B");
    clic(bouton(zone, "Enregistrer")); // B n'est pas ignoré
    await attendre();
    expect(ecrireElementCarte.mock.calls.map((c) => c[1])).toEqual(["cache", "vu"]);
    fin({ ...carteEssai(), version: 2 });
    await attendre();
    // le brouillon de B a été envoyé puis nettoyé, celui de A aussi ; un nouveau brouillon de B survit à la fin de A
    saisir(zone, "texte", "encore B");
    m.appliquerCarte({ ...carteEssai(), version: 3 });
    expect(champ(zone, "texte").value).toBe("encore B");
  });

  it("deuxieme_enregistrement_du_meme_lieu_signale_en_cours", async () => {
    let fin!: (k: Carte) => void;
    const { zone, ecrireElementCarte } = monter(() => new Promise<Carte>((r) => { fin = r; }));
    choisir(zone, "cache");
    saisir(zone, "nom", "Nom");
    clic(bouton(zone, "Enregistrer"));
    clic(bouton(zone, "Enregistrer"));
    expect(statut(zone)).toBe("Enregistrement en cours…");
    expect(ecrireElementCarte).toHaveBeenCalledTimes(1);
    fin(carteEssai());
    await attendre();
  });

  const serveur = (m: Magasin, id: string, maj: object, version: number) => {
    const k = m.carte!;
    m.appliquerCarte({ ...k, version, lieux: { ...k.lieux, [id]: { ...k.lieux[id], ...maj } } });
  };

  it("brouillon_revenu_a_l_original_ne_masque_pas_le_serveur", () => {
    const { m, zone } = monter();
    choisir(zone, "cache");
    saisir(zone, "nom", "Autre");
    saisir(zone, "nom", "Cave cachée");
    serveur(m, "cache", { nom: "Nom de Claude" }, 2);
    expect(champ(zone, "nom").value).toBe("Nom de Claude");
  });

  it("entree_dans_nom_puis_blur_ne_recapture_pas_la_valeur_enregistree", async () => {
    const { m, zone, ecrireElementCarte } = monter();
    choisir(zone, "cache");
    const n = champ(zone, "nom");
    n.focus();
    saisir(zone, "nom", "Nom enregistré");
    n.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await attendre();
    serveur(m, "cache", { nom: "Nom enregistré" }, 2);
    n.blur();
    serveur(m, "cache", { nom: "Nom de Claude" }, 3);
    expect(champ(zone, "nom").value).toBe("Nom de Claude");
    clic(bouton(zone, "Enregistrer"));
    await attendre();
    expect((ecrireElementCarte.mock.calls[1][2] as { nom: string }).nom).toBe("Nom de Claude");
  });

  it("brouillon_de_b_survit_a_la_fin_de_a_sans_etre_envoye", async () => {
    let fin!: (k: Carte) => void;
    const { m, zone, ecrireElementCarte } = monter(() => new Promise<Carte>((r) => { fin = r; }));
    choisir(zone, "cache");
    saisir(zone, "nom", "Brouillon A");
    clic(bouton(zone, "Enregistrer"));
    choisir(zone, "vu");
    saisir(zone, "texte", "brouillon de B");
    fin({ ...carteEssai(), version: 2 });
    await attendre();
    expect(ecrireElementCarte).toHaveBeenCalledTimes(1);
    choisir(zone, "cache");
    choisir(zone, "vu");
    expect(champ(zone, "texte").value).toBe("brouillon de B");
    expect(m.carte!.version).toBe(2);
  });
});
