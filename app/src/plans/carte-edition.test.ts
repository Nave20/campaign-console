import { describe, expect, it, vi } from "vitest";
import { ErreurServeur, type Api } from "../api";
import { GEO } from "../domaine/carte";
import { arrondissement, carte, lieu, quartier } from "../domaine/essai";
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

function monter(ecrire: Ecrire = async () => carteEssai(), depart: () => Carte = carteEssai) {
  const m = new Magasin();
  m.carte = depart();
  const ecrireElementCarte = vi.fn(ecrire);
  const api = { montrer: vi.fn(async () => ({ seq: 1 })), ecrireElementCarte } as unknown as Api;
  const zone = document.createElement("div");
  document.body.replaceChildren(zone);
  const fin = ouvrirCarte(zone, m, api);
  return { m, zone, fin, ecrireElementCarte };
}
const attendre = () => new Promise((r) => setTimeout(r, 0));
const clic = (el: Element | null) => el!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
/** La bulle s'ouvre en lecture : « Modifier » (s'il est là) passe au formulaire. */
const modifier = (z: HTMLElement) => { const b = z.querySelector("[data-modifier]"); if (b) clic(b); };
const choisir = (z: HTMLElement, id: string) => { clic(z.querySelector(`[data-sel='lieu:${id}']`)); modifier(z); };
const champ = (z: HTMLElement, c: string) => z.querySelector<HTMLInputElement & HTMLTextAreaElement & HTMLSelectElement>(`.carte-bulle [data-champ=${c}]`)!;
const saisir = (z: HTMLElement, c: string, v: string) => {
  const e = champ(z, c);
  e.value = v;
  e.dispatchEvent(new Event("input", { bubbles: true }));
};
const bouton = (z: HTMLElement, t: string) => [...z.querySelectorAll<HTMLButtonElement>(".carte-bulle button")].find((b) => b.textContent === t) ?? null;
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
    const p = zone.querySelector(".carte-bulle")!;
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
    expect(zone.querySelector(".carte-bulle")!.textContent).not.toContain("Description (MJ)");
    expect(zone.querySelector(".carte-bulle")!.textContent).not.toContain("secret du MJ");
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
    zone.querySelector(".carte-bulle")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(zone.querySelector(".carte-bulle [data-champ=texte]")).toBeNull();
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
    expect(zone.querySelector(".carte-bulle [data-champ=nom]")).toBeNull();
    choisir(zone, "cache");
    expect(champ(zone, "nom").value).toBe("Nom en cours");
  });

  it("apercu_bascule_avec_brouillon", () => {
    const { zone } = monter();
    choisir(zone, "vu");
    saisir(zone, "texte", "secret du brouillon");
    const bascule = () => clic(zone.querySelector("[aria-label='Aperçu joueurs']"));
    bascule();
    const p = zone.querySelector(".carte-bulle")!;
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
    // (B enregistré : la bulle est revenue en lecture, « Modifier » rouvre son formulaire)
    modifier(zone);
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
    modifier(zone); // enregistré : la bulle est revenue en lecture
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

const carteZones = (): Carte => ({
  ...carteEssai(),
  factions: {
    cercle: { nom: "Cercle d'essai", couleur: "#2f5aa8", groupe: "Autres", motif: "", ordre: 2 },
    ligue: { nom: "Ligue d'essai", couleur: "#a82f2f", groupe: "Autres", motif: "", ordre: 1 },
  },
  arrondissements: {
    3: arrondissement({ controle: "cercle", pj: true, titre: "", resume: "ancienne situation", notes: "notes d'essai", statut: "en_discussion", lieux: "repère d'essai" }),
    4: arrondissement({ statut: "provisoire" }),
  },
  quartiers: { 10: quartier({ ar: 3, nom: "Quartier inventé", titre: "Titre de quartier", pj: true }) },
});

describe("plan Carte, édition des arrondissements et des quartiers", () => {
  const monterZones = (ecrire: Ecrire = async () => carteZones()) => monter(ecrire, carteZones);
  const zone_ = (z: HTMLElement, sel: string) => { clic(z.querySelector(`[data-sel='${sel}']`)); modifier(z); };

  it("enregistrer_arrondissement", async () => {
    const { m, zone, ecrireElementCarte } = monterZones();
    const avant = m.carte!.arrondissements["3"];
    zone_(zone, "arr:3");
    expect(zone.querySelector(".carte-bulle h3")!.innerHTML).toBe("Paris 3<sup>e</sup>");
    expect(zone.querySelector(".carte-bulle")!.textContent).toContain(GEO.arr["3"].nom);
    const options = [...champ(zone, "controle").options].map((o) => o.textContent);
    expect(options).toEqual(["À définir", "Ligue d'essai", "Cercle d'essai"]);
    champ(zone, "controle").value = "ligue";
    saisir(zone, "resume", "nouvelle situation");
    clic(bouton(zone, "Enregistrer"));
    await attendre();
    expect(ecrireElementCarte).toHaveBeenCalledWith("arrondissements", "3", { ...avant, controle: "ligue", resume: "nouvelle situation" });
    expect((ecrireElementCarte.mock.calls[0][2] as { pj: boolean }).pj).toBe(true);
    expect(statut(zone)).toBe("Arrondissement enregistré.");
  });

  describe("camp d'un arrondissement", () => {
    const egalite = (tranche = false, camp: string | null = null) => (): Carte => ({
      ...carteZones(),
      camps: { 3: { camp, egalite: ["Bleus", "Rouges"], tranche } },
    });

    it("fiche d'un arrondissement à égalité", () => {
      const { zone } = monter(async () => egalite()(), egalite());
      zone_(zone, "arr:3");
      const s = champ(zone, "camp");
      expect(s.tagName).toBe("SELECT");
      expect([...s.options].map((o) => [o.value, o.textContent])).toEqual([["", "À trancher"], ["Bleus", "Bleus"], ["Rouges", "Rouges"]]);
      expect(s.value).toBe("");
      expect(s.closest("label")!.textContent).toContain("Camp (égalité)");
      expect(zone.querySelector(".carte-bulle")!.textContent).toContain("Bleus et Rouges à égalité");
    });

    it("égalité déjà tranchée : le camp choisi est sélectionné", () => {
      const { zone } = monter(async () => egalite(true, "Rouges")(), egalite(true, "Rouges"));
      zone_(zone, "arr:3");
      expect(champ(zone, "camp").value).toBe("Rouges");
    });

    it("fiche sans égalité", () => {
      const sans = (): Carte => ({ ...carteZones(), camps: { 3: { camp: "Rouges", egalite: [], tranche: false } } });
      const { zone } = monter(async () => sans(), sans);
      zone_(zone, "arr:3");
      expect(zone.querySelector(".carte-bulle [data-champ=camp]")).toBeNull();
      expect(zone.querySelector(".carte-bulle")!.textContent).toContain("Camp : Rouges");
      zone_(zone, "arr:4");
      expect(zone.querySelector(".carte-bulle [data-champ=camp]")).toBeNull();
      expect(zone.querySelector(".carte-bulle")!.textContent).toContain("Camp : aucun");
    });

    it("enregistrer envoie le camp choisi", async () => {
      const { m, zone, ecrireElementCarte } = monter(async () => egalite()(), egalite());
      const avant = m.carte!.arrondissements["3"];
      zone_(zone, "arr:3");
      champ(zone, "camp").value = "Bleus";
      clic(bouton(zone, "Enregistrer"));
      await attendre();
      expect(ecrireElementCarte).toHaveBeenCalledWith("arrondissements", "3", { ...avant, camp: "Bleus" });
    });

    it("enregistrer sans égalité n'envoie pas la clé camp", async () => {
      const { m, zone, ecrireElementCarte } = monterZones();
      m.carte!.arrondissements["3"] = { ...m.carte!.arrondissements["3"], camp: "Bleus" };
      zone_(zone, "arr:3");
      saisir(zone, "resume", "autre situation");
      clic(bouton(zone, "Enregistrer"));
      await attendre();
      const doc = ecrireElementCarte.mock.calls[0][2] as object;
      expect("camp" in doc).toBe(false);
    });
  });

  it("quartier_absent_cree", async () => {
    const { zone, ecrireElementCarte } = monterZones();
    zone_(zone, "qu:12");
    expect(GEO.qu["12"].ar).toBe(3); // arrondissement contrôlé par le Cercle dans les données d'essai
    const premiere = champ(zone, "controle").options[0];
    expect([premiere.value, premiere.textContent]).toEqual(["", "Comme l'arrondissement (Cercle d'essai)"]);
    saisir(zone, "titre", "Nouveau titre");
    clic(bouton(zone, "Enregistrer"));
    await attendre();
    expect(ecrireElementCarte).toHaveBeenCalledTimes(1);
    const [bloc, id, doc] = ecrireElementCarte.mock.calls[0];
    expect([bloc, id]).toEqual(["quartiers", "12"]);
    expect(doc).toMatchObject({ ar: GEO.qu["12"].ar, nom: GEO.qu["12"].nom, pj: false, titre: "Nouveau titre", controle: "" });
    expect(statut(zone)).toBe("Quartier enregistré.");
  });

  it("quartier_d_un_arrondissement_sans_donnees_herite_a_definir", () => {
    const { zone } = monterZones();
    const [code] = Object.entries(GEO.qu).find(([, g]) => g.ar === 5)!;
    zone_(zone, `qu:${code}`);
    expect(champ(zone, "controle").options[0].textContent).toBe("Comme l'arrondissement (À définir)");
    expect(champ(zone, "statut").value).toBe("a_definir");
  });

  it("quartier_existant_garde_pj_et_controle_herite_nomme", async () => {
    const { m, zone, ecrireElementCarte } = monterZones();
    const avant = m.carte!.quartiers["10"];
    zone_(zone, "qu:10");
    expect(champ(zone, "controle").options[0].textContent).toBe("Comme l'arrondissement (Cercle d'essai)");
    expect(zone.querySelector(".carte-bulle h3")!.textContent).toBe("Titre de quartier");
    saisir(zone, "notes", "notes du quartier");
    clic(bouton(zone, "Enregistrer"));
    await attendre();
    expect(ecrireElementCarte).toHaveBeenCalledWith("quartiers", "10", { ...avant, notes: "notes du quartier" });
  });

  it("statut_inconnu_garde", async () => {
    const { zone, ecrireElementCarte } = monterZones();
    zone_(zone, "arr:4");
    const s = champ(zone, "statut");
    expect([...s.options].map((o) => o.textContent)).toEqual(["provisoire", "À définir", "En discussion", "Validé"]);
    expect(s.value).toBe("provisoire");
    expect(s.options[0].selected).toBe(true);
    clic(bouton(zone, "Enregistrer"));
    await attendre();
    expect((ecrireElementCarte.mock.calls[0][2] as { statut: string }).statut).toBe("provisoire");
  });

  it("titre_premier_arrondissement", () => {
    const { zone } = monterZones();
    zone_(zone, "arr:1");
    expect(zone.querySelector(".carte-bulle h3")!.innerHTML).toBe("Paris 1<sup>er</sup>");
    zone_(zone, "arr:3");
    expect(zone.querySelector(".carte-bulle h3")!.innerHTML).toBe("Paris 3<sup>e</sup>");
  });

  it("libelle_titre_quartier", () => {
    const { zone } = monterZones();
    zone_(zone, "qu:10");
    expect(champ(zone, "titre").closest("label")!.firstChild!.textContent!.trim()).toBe("Titre");
    zone_(zone, "arr:3");
    expect(champ(zone, "titre").closest("label")!.firstChild!.textContent!.trim()).toBe("Titre de la fiche");
  });

  it("longueurs_alignees_sur_le_serveur", () => {
    const { zone } = monterZones();
    const max = (c: string) => champ(zone, c).getAttribute("maxlength");
    zone_(zone, "arr:3");
    expect([max("titre"), max("resume"), max("notes"), max("lieux")]).toEqual(["120", "3000", "3000", "1000"]);
    zone_(zone, "qu:10");
    expect([max("titre"), max("resume"), max("notes")]).toEqual(["120", "3000", "3000"]);
  });

  it("statut_inconnu_reste_propose_apres_un_choix_connu", () => {
    const { m, zone } = monterZones();
    zone_(zone, "arr:4");
    const s = champ(zone, "statut");
    s.value = "valide";
    s.dispatchEvent(new Event("input", { bubbles: true }));
    m.appliquerCarte({ ...m.carte!, version: 2 }); // le panneau est refait avec le brouillon « valide »
    const s2 = champ(zone, "statut");
    expect(s2).not.toBe(s);
    expect(s2.value).toBe("valide");
    expect([...s2.options].map((o) => o.textContent)).toEqual(["provisoire", "À définir", "En discussion", "Validé"]);
    expect(s2.options[0].selected).toBe(false);
  });

  it("brouillon_zone_garde", () => {
    const { m, zone } = monterZones();
    zone_(zone, "arr:3");
    const t = champ(zone, "notes");
    t.focus();
    saisir(zone, "notes", "notes tapées");
    const k = m.carte!;
    m.appliquerCarte({ ...k, version: 2, arrondissements: { ...k.arrondissements, 3: { ...k.arrondissements["3"], titre: "Titre de Claude" } } });
    expect(champ(zone, "notes")).toBe(t);
    expect(t.value).toBe("notes tapées");
    t.blur();
    expect(champ(zone, "notes").value).toBe("notes tapées");
    expect(champ(zone, "titre").value).toBe("Titre de Claude");
  });

  it("refus_garde_la_saisie", async () => {
    const { zone } = monterZones(async () => { throw new ErreurServeur(400, "refus d'essai"); });
    zone_(zone, "arr:3");
    saisir(zone, "notes", "texte refusé");
    clic(bouton(zone, "Enregistrer"));
    await attendre();
    expect(alerte(zone)).toContain("refus d'essai");
    expect(champ(zone, "notes").value).toBe("texte refusé");
  });

  it("pas_de_bouton_reveler_zone", () => {
    const { zone } = monterZones();
    for (const sel of ["arr:3", "qu:10", "qu:12"]) {
      zone_(zone, sel);
      expect(zone.querySelector(".carte-bulle [data-champ=statut]")).not.toBeNull();
      const textes = [...zone.querySelectorAll(".carte-bulle button")].map((b) => b.textContent ?? "");
      expect(textes.some((t) => t.includes("Révéler"))).toBe(false);
    }
  });

  it("zone_en_apercu_reste_en_lecture", () => {
    const { zone } = monterZones();
    zone_(zone, "arr:3");
    saisir(zone, "notes", "brouillon secret");
    clic(zone.querySelector("[aria-label='Aperçu joueurs']"));
    const p = zone.querySelector(".carte-bulle")!;
    expect(p.querySelectorAll("input, textarea, select")).toHaveLength(0);
    expect(p.textContent).not.toContain("notes d'essai");
    expect(p.textContent).not.toContain("brouillon secret");
    clic(zone.querySelector("[aria-label='Aperçu joueurs']"));
    expect(champ(zone, "notes").value).toBe("brouillon secret");
  });
});

describe("plan Carte, supprimer un lieu", () => {
  function monterSuppr(supprimer: (bloc: string, id: string) => Promise<Carte>) {
    const m = new Magasin();
    m.carte = carteEssai();
    const supprimerElementCarte = vi.fn(supprimer);
    const api = { montrer: vi.fn(async () => ({ seq: 1 })), ecrireElementCarte: vi.fn(async () => carteEssai()), supprimerElementCarte } as unknown as Api;
    const zone = document.createElement("div");
    document.body.replaceChildren(zone);
    ouvrirCarte(zone, m, api);
    return { m, zone, supprimerElementCarte };
  }
  const sansCache = (): Carte => {
    const k = carteEssai();
    delete (k.lieux as Record<string, unknown>).cache;
    return { ...k, version: 2 };
  };

  it("supprimer_en_deux_temps", async () => {
    const { m, zone, supprimerElementCarte } = monterSuppr(async () => sansCache());
    const appliquer = vi.spyOn(m, "appliquerCarte");
    choisir(zone, "cache");
    saisir(zone, "nom", "Brouillon à oublier");
    expect(bouton(zone, "Confirmer la suppression")).toBeNull();
    bouton(zone, "Supprimer le lieu")!.focus(); // comme un vrai clic : le champ du nom (focus d'entrée) perd le focus
    clic(bouton(zone, "Supprimer le lieu"));
    expect(supprimerElementCarte).not.toHaveBeenCalled();
    clic(bouton(zone, "Confirmer la suppression"));
    await attendre();
    expect(supprimerElementCarte).toHaveBeenCalledWith("lieux", "cache");
    expect(appliquer).toHaveBeenCalledWith(sansCache());
    expect(statut(zone)).toBe("Lieu supprimé.");
    expect(zone.querySelector("[data-sel='lieu:cache']")).toBeNull();
    expect(zone.querySelector(".carte-bulle [data-champ=nom]")).toBeNull();
    // brouillon oublié : le lieu revenu (par exemple recréé) ne montre pas l'ancien brouillon
    m.appliquerCarte({ ...carteEssai(), version: 3 });
    choisir(zone, "cache");
    expect(champ(zone, "nom").value).toBe("Cave cachée");
  });

  it("focus_sur_la_carte_apres_suppression", async () => {
    const { zone } = monterSuppr(async () => sansCache());
    choisir(zone, "cache");
    clic(bouton(zone, "Supprimer le lieu"));
    const confirmer = bouton(zone, "Confirmer la suppression")!;
    confirmer.focus();
    clic(confirmer);
    await attendre();
    expect(document.activeElement).toBe(zone.querySelector(".carte-plan-svg"));
  });

  it("confirmation_disparait_au_changement_de_selection", () => {
    const { zone } = monterSuppr(async () => sansCache());
    choisir(zone, "cache");
    clic(bouton(zone, "Supprimer le lieu"));
    expect(bouton(zone, "Confirmer la suppression")).not.toBeNull();
    choisir(zone, "vu");
    choisir(zone, "cache");
    expect(bouton(zone, "Confirmer la suppression")).toBeNull();
  });

  it("suppression_refusee_affichee", async () => {
    const { zone } = monterSuppr(async () => { throw new ErreurServeur(409, "lieu x encore cité par : unité Essai"); });
    choisir(zone, "cache");
    clic(bouton(zone, "Supprimer le lieu"));
    clic(bouton(zone, "Confirmer la suppression"));
    await attendre();
    expect(alerte(zone)).toContain("lieu x encore cité par : unité Essai");
    expect(zone.querySelector("[data-sel='lieu:cache']")!.classList.contains("sel")).toBe(true);
    expect(zone.querySelector(".carte-bulle [data-lieu='cache']")).not.toBeNull();
  });

  it("longueurs_lieu_alignees_sur_le_serveur", () => {
    const { zone } = monterSuppr(async () => sansCache());
    choisir(zone, "cache");
    const max = (c: string) => champ(zone, c).getAttribute("maxlength");
    expect([max("nom"), max("texte"), max("texte_joueurs")]).toEqual(["120", "3000", "3000"]);
  });
});
