import { describe, expect, it, vi } from "vitest";
import { ErreurServeur, type Api } from "../api";
import { campagne, direction } from "../domaine/essai";
import { Magasin } from "../magasin";
import { PLANS } from "../plans";
import type { Campagne, Direction, Force, NoteComplete, Occupant, Personnage } from "../types";
import { ouvrirForces } from "./forces";
import type { Appel } from "./vault";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async () => { throw "Tauri absent"; }),
  convertFileSrc: (p: string) => `asset://localhost/${encodeURIComponent(p)}`,
}));

// Données inventées.
function force(f: Partial<Force>): Force {
  return {
    nom: "Force d'essai", groupe: "Traditions", rang_nom: "Arété", rang_base: 3, sous_groupes: [],
    places: { "": { "3": 2 } }, alias: [], a_part: [], ordre: 0, ...f,
  };
}

function occupant(o: Partial<Occupant>): Occupant {
  return { force: "ordre", sous_groupe: "", rang: 3, nom: "", nature: "pnj", role: "", cabale: "", note: "", ...o };
}

function perso(p: Partial<Personnage>): Personnage {
  return { chemin: "Fiches/x.md", titre: "X", tradition: "", arete: 3, cabale: "", statut: "", role: "", prioritaire: true, ...p };
}

const FORCES: Record<string, Force> = {
  ordre: force({
    nom: "Ordre d'Essai", sous_groupes: ["Aube", "Crépuscule"], ordre: 1,
    places: { Aube: { "3": 3, "4": 1 }, Crépuscule: { "3": 2 } },
  }),
  cercle: force({ nom: "Cercle d'Essai", ordre: 2, places: { "": { "3": 4 } }, a_part: [{ nom: "Ermite fictif", note: "" }] }),
  autre: force({ nom: "Bande d'ailleurs", groupe: "Groupe B", rang_nom: "Rang", rang_base: 1, ordre: 3, places: { "": { "1": 2 } } }),
  clan: force({
    nom: "Clan d'ailleurs", groupe: "Groupe B", rang_nom: "Rang", rang_base: 1, ordre: 4, sous_groupes: ["Nord", "Sud"],
    places: { Nord: { "1": 2 }, Sud: { "1": 1 } },
  }),
  lignee: force({
    nom: "Lignée d'ailleurs", groupe: "Groupe B", rang_nom: "Palier", rang_base: 1, ordre: 5,
    places: { "": { "1": 2, "2": 1 } }, noms_rangs: { "1": "9 et plus", "2": "8", "3": "7" },
  }),
};

const OCCUPANTS: Record<string, Occupant> = {
  o1: occupant({ sous_groupe: "Aube", rang: 4, nom: "Iris Témoin", note: "Fiches/Iris.md", role: "Doyenne" }),
  o2: occupant({ sous_groupe: "Aube", rang: 3, nom: "", nature: "redempteur" }),
  o3: occupant({ sous_groupe: "Crépuscule", rang: 3, nom: "Paul Exemple", nature: "pj" }),
  o4: occupant({ force: "lignee", rang: 2, nom: "Ada Lignée" }),
};

const PERSONNAGES: Personnage[] = [
  perso({ chemin: "Fiches/Iris.md", titre: "Iris Témoin", tradition: "Ordre d'Essai (Aube)", arete: 4 }),
  perso({ chemin: "Fiches/Lou.md", titre: "Lou Candidat", tradition: "Ordre d'Essai (Crépuscule)", arete: 3, role: "Veilleur" }),
  perso({ chemin: "Fiches/Nina.md", titre: "Nina Candidate", tradition: "Ordre d'Essai", arete: 3 }),
  perso({ chemin: "Fiches/Zoe.md", titre: "Zoé Arrivante", tradition: "Ordre d'Essai (Aube)", arete: 5 }),
  perso({ chemin: "Fiches/Max.md", titre: "Max Cercle", tradition: "Cercle d'Essai", arete: 3 }),
  perso({ chemin: "Fiches/Rok.md", titre: "Rok Clan", tradition: "Clan d'ailleurs", arete: 1 }),
];

const NOTE_IRIS: NoteComplete = {
  chemin: "Fiches/Iris.md",
  note: { titre: "Iris Témoin", proprietes: [], corps: "Une mage inventée.", yaml_illisible: false },
  portrait: null,
};

function appelFactice() {
  return vi.fn(async (cmd: string, args?: object) => {
    switch (cmd) {
      case "vault_rafraichir": return { notes: 5 };
      case "vault_personnages": return PERSONNAGES;
      case "vault_note": return (args as { chemin: string }).chemin === NOTE_IRIS.chemin ? NOTE_IRIS : Promise.reject("introuvable");
    }
    throw `commande inconnue : ${cmd}`;
  });
}

function monter(appel: ReturnType<typeof vi.fn> = appelFactice()) {
  const m = new Magasin();
  const c: Campagne = campagne({ forces: FORCES, occupants: OCCUPANTS });
  m.appliquer(c);
  const api = {
    ecrireDocument: vi.fn(async () => c),
    placerOccupant: vi.fn(async () => ({ id: "o9", campagne: c })),
    retirerOccupant: vi.fn(async () => c),
    deplacerOccupant: vi.fn(async () => c),
    modifierPlaces: vi.fn(async () => c),
  };
  const presse = vi.fn(async () => {});
  const zone = document.createElement("div");
  document.body.replaceChildren(zone);
  const fin = ouvrirForces(zone, m, api as unknown as Api, appel as unknown as Appel, presse);
  return { m, c, api, presse, zone, fin };
}

const attendre = () => new Promise((r) => setTimeout(r, 0));
const texte = (zone: HTMLElement) => zone.textContent!.replace(/\s+/g, " ");
const boutons = (zone: HTMLElement) => [...zone.querySelectorAll<HTMLButtonElement>("button")];
const bouton = (zone: HTMLElement, t: string) => boutons(zone).find((b) => b.textContent!.replace(/\s+/g, " ").trim().startsWith(t))!;
const parLabel = <T extends Element = HTMLElement>(zone: HTMLElement, l: string) => zone.querySelector<T>(`[aria-label="${l}"]`)!;
const champ = <T extends HTMLElement = HTMLInputElement>(zone: HTMLElement, nom: string) => zone.querySelector<T>(`[data-champ="${nom}"]`)!;
const saisir = (el: HTMLInputElement | HTMLSelectElement, v: string) => {
  el.value = v;
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
};
const statut = (zone: HTMLElement) => zone.querySelector("[role=status]")!.textContent!;

async function ouvert(force = "Ordre d'Essai", appel?: ReturnType<typeof vi.fn>) {
  const r = monter(appel);
  await attendre();
  bouton(r.zone, force).click();
  return r;
}

const rang = (zone: HTMLElement, n: number) => zone.querySelector<HTMLButtonElement>(`[data-rang="${n}"]`)!;

describe("plan Forces", () => {
  it("affiche les barres et sélectionne une force", async () => {
    const { zone } = monter();
    await attendre();
    expect(bouton(zone, "Traditions").getAttribute("aria-selected")).toBe("true");
    expect(bouton(zone, "Groupe B")).toBeDefined();
    const b = bouton(zone, "Ordre d'Essai");
    expect(texte(b as HTMLElement)).toContain("6 mages");
    expect(texte(b as HTMLElement)).toContain("1 fiches · 3 libres");
    expect(texte(zone)).not.toContain("Bande d'ailleurs");
    b.click();
    expect(zone.querySelector(".frc-detail h2")!.textContent).toBe("Ordre d'Essai");
    expect(bouton(zone, "Ordre d'Essai").getAttribute("aria-pressed")).toBe("true");
    expect(texte(zone)).toContain("Tout : Ordre d'Essai");
    expect(texte(zone)).not.toContain("Tout l'");
    bouton(zone, "Groupe B").click();
    expect(texte(zone)).toContain("Bande d'ailleurs");
  });

  it("clic sur un rang liste ses occupants", async () => {
    const { zone } = await ouvert();
    rang(zone, 3).click();
    const liste = texte(zone.querySelector(".frc-liste") as HTMLElement);
    expect(liste).toContain("Paul Exemple");
    expect(liste).toContain("PJ");
    expect(liste).toContain("Rédempteur");
    expect(liste).toContain("3 places libres");
    rang(zone, 4).click();
    const lien = zone.querySelector<HTMLAnchorElement>("a[data-fiche]")!;
    expect(lien.textContent).toContain("Iris Témoin");
    expect(zone.querySelector(".frc-sans")).toBeNull();
  });

  it("les cases de maison filtrent la pyramide", async () => {
    const { zone } = await ouvert();
    expect(zone.querySelectorAll(".frc-pyramide .frc-pion").length).toBe(6);
    expect(zone.querySelector(".frc-pion[title='Paul Exemple · Crépuscule']")).not.toBeNull();
    bouton(zone, "Crépuscule").click();
    expect(zone.querySelector(".frc-detail h2")!.textContent).toBe("Ordre d'Essai · Crépuscule");
    expect(zone.querySelectorAll(".frc-pyramide .frc-pion").length).toBe(2);
    expect(zone.querySelector("[data-rang='4']")).toBeNull();
    expect(texte(zone)).toContain("2 · 0 fiches · 1 libres");
  });

  it("modifier les places exige une maison", async () => {
    const { zone } = await ouvert();
    bouton(zone, "Modifier les places").click();
    expect(texte(zone)).toContain("Choisis une maison pour modifier ses places");
    expect(zone.querySelector("[data-places]")).toBeNull();
    bouton(zone, "Aube").click();
    expect(zone.querySelectorAll("[data-places]").length).toBeGreaterThan(0);
  });

  it("plus et moins appellent modifierPlaces", async () => {
    const { zone, api } = await ouvert();
    bouton(zone, "Aube").click();
    bouton(zone, "Modifier les places").click();
    parLabel<HTMLButtonElement>(zone, "Une place de plus au rang 4").click();
    await attendre();
    expect(api.modifierPlaces).toHaveBeenLastCalledWith("ordre", "Aube", 4, 1);
    parLabel<HTMLButtonElement>(zone, "Une place de moins au rang 3").click();
    await attendre();
    expect(api.modifierPlaces).toHaveBeenLastCalledWith("ordre", "Aube", 3, -1);
    bouton(zone, "Cercle d'Essai").click();
    parLabel<HTMLButtonElement>(zone, "Une place de plus au rang 3").click();
    await attendre();
    expect(api.modifierPlaces).toHaveBeenLastCalledWith("cercle", "", 3, 1);
  });

  it("changer le rang dans le formulaire appelle deplacerOccupant", async () => {
    const { zone, api } = await ouvert();
    rang(zone, 3).click();
    parLabel<HTMLButtonElement>(zone, "Modifier Paul Exemple").click();
    saisir(champ(zone, "role"), "Gardien");
    saisir(champ(zone, "rang"), "4");
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.ecrireDocument).toHaveBeenCalledWith("occupants", "o3", { ...OCCUPANTS.o3, role: "Gardien" });
    expect(api.deplacerOccupant).toHaveBeenCalledWith("o3", 4, "Crépuscule");
    expect(zone.querySelector("form.frc-form")).toBeNull();
  });

  it("une maison trop pleine ne cache pas les places libres d'une autre ; mages = places partout", async () => {
    const { zone, m, c } = await ouvert();
    // Aube : 5 occupants pour 3 places au rang 3 (−2) ; Crépuscule : 1 place libre au rang 3.
    const plus = Object.fromEntries([1, 2, 3, 4].map((i) => [`x${i}`, occupant({ sous_groupe: "Aube", nom: `Extra ${i}` })]));
    m.appliquer({ ...c, version: 2, occupants: { ...OCCUPANTS, ...plus } });
    const bilan = zone.querySelector(".frc-bilan")!.textContent!.replace(/\s+/g, " ");
    expect(bilan).toContain("1places libres");
    const barre = texte(zone.querySelector<HTMLElement>('.frc-barre[data-force="ordre"]')!);
    expect(barre).toContain("6 mages");
    expect(barre).toContain("· 1 libres");
    expect(zone.querySelector(".frc-detail-tete .doux")!.textContent).toBe("6 mages");
    expect(texte(zone.querySelector<HTMLElement>(".frc-maison[data-tout]")!)).toContain("6 mages");
    expect(texte(zone.querySelector<HTMLElement>('.frc-maison[data-sg="Aube"]')!)).toContain("4 ·");
  });

  it("le champ rang va du rang de base à 13", async () => {
    const { zone } = await ouvert();
    rang(zone, 3).click();
    parLabel<HTMLButtonElement>(zone, "Modifier Paul Exemple").click();
    expect(champ(zone, "rang").min).toBe("3");
    expect(champ(zone, "rang").max).toBe("13");
  });

  it("la liste des fiches n'offre pas une fiche liée à un autre occupant", async () => {
    const { zone } = await ouvert();
    rang(zone, 3).click();
    parLabel<HTMLButtonElement>(zone, "Modifier Paul Exemple").click();
    const options = [...champ<HTMLSelectElement>(zone, "note").options].map((o) => o.textContent);
    expect(options).not.toContain("Iris Témoin");
    expect(options).toContain("Lou Candidat");
    bouton(zone, "Annuler").click();
    rang(zone, 4).click();
    parLabel<HTMLButtonElement>(zone, "Modifier Iris Témoin").click();
    const note = champ<HTMLSelectElement>(zone, "note");
    expect([...note.options].map((o) => o.textContent)).toContain("Iris Témoin");
    expect(note.value).toBe("Fiches/Iris.md");
  });

  it("le formulaire filtre les fiches de la vault", async () => {
    const { zone } = await ouvert();
    rang(zone, 3).click();
    parLabel<HTMLButtonElement>(zone, "Modifier Paul Exemple").click();
    saisir(champ(zone, "recherche"), "nina");
    const options = [...champ<HTMLSelectElement>(zone, "note").options].map((o) => o.textContent);
    expect(options).toEqual(["Aucune fiche", "Nina Candidate"]);
  });

  it("le formulaire en cours survit à une nouvelle version", async () => {
    const { zone, m, c } = await ouvert();
    rang(zone, 3).click();
    parLabel<HTMLButtonElement>(zone, "Modifier Paul Exemple").click();
    const nom = champ(zone, "nom");
    nom.focus();
    nom.value = "Paul Modifié";
    nom.dispatchEvent(new Event("input", { bubbles: true }));
    m.appliquer({ ...c, version: 2, occupants: { ...OCCUPANTS, o4: occupant({ sous_groupe: "Aube", nom: "Nouvelle Venue" }) } });
    expect(champ(zone, "nom")).toBe(nom);
    expect(document.activeElement).toBe(nom);
    nom.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    expect(texte(zone)).toContain("Nouvelle Venue");
    expect(champ(zone, "nom").value).toBe("Paul Modifié");
  });

  it("placer une fiche non placée appelle placerOccupant en promotion", async () => {
    const { zone, api } = await ouvert();
    bouton(zone, "Fiches non placées").click();
    const ligne = [...zone.querySelectorAll(".frc-candidat")].find((x) => x.textContent!.includes("Lou Candidat"))!;
    expect(ligne).toBeDefined();
    expect(texte(zone)).not.toContain("Max Cercle");
    parLabel<HTMLButtonElement>(zone, "Placer Lou Candidat").click();
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.placerOccupant).toHaveBeenCalledWith(
      { force: "ordre", sous_groupe: "Crépuscule", rang: 3, nom: "Lou Candidat", nature: "pnj", role: "Veilleur", cabale: "", note: "Fiches/Lou.md" },
      "promotion",
    );
  });

  it("placer sans maison demande la maison", async () => {
    const { zone, api } = await ouvert();
    bouton(zone, "Fiches non placées").click();
    parLabel<HTMLButtonElement>(zone, "Placer Nina Candidate").click();
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.placerOccupant).not.toHaveBeenCalled();
    expect(statut(zone)).toContain("Choisis une maison");
    saisir(champ<HTMLSelectElement>(zone, "sous_groupe"), "Aube");
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.placerOccupant).toHaveBeenCalledWith(expect.objectContaining({ sous_groupe: "Aube", note: "Fiches/Nina.md" }), "promotion");
  });

  it("une force sans maisons place sans demander de maison", async () => {
    const { zone, api } = await ouvert("Cercle d'Essai");
    bouton(zone, "Fiches non placées").click();
    parLabel<HTMLButtonElement>(zone, "Placer Max Cercle").click();
    expect(champ(zone, "sous_groupe")).toBeNull();
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.placerOccupant).toHaveBeenCalledWith(expect.objectContaining({ force: "cercle", sous_groupe: "" }), "promotion");
  });

  it("place en plus envoie le mode en_plus", async () => {
    const { zone, api } = await ouvert();
    bouton(zone, "Fiches non placées").click();
    parLabel<HTMLButtonElement>(zone, "Placer Zoé Arrivante").click();
    const plus = champ(zone, "en_plus");
    expect(plus.checked).toBe(false);
    plus.checked = true;
    plus.dispatchEvent(new Event("change", { bubbles: true }));
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.placerOccupant).toHaveBeenCalledWith(expect.objectContaining({ rang: 5, sous_groupe: "Aube" }), "en_plus");
  });

  it("changer le rang ne refait pas le formulaire", async () => {
    const { zone } = await ouvert();
    bouton(zone, "Fiches non placées").click();
    parLabel<HTMLButtonElement>(zone, "Placer Lou Candidat").click();
    const r = champ(zone, "rang");
    const plus = zone.querySelector<HTMLElement>("[data-en-plus]")!;
    expect(plus.hidden).toBe(true);
    saisir(r, "4");
    expect(champ(zone, "rang")).toBe(r);
    expect(plus.hidden).toBe(false);
  });

  it("un rendu en attente ne perd pas l'envoi du formulaire", async () => {
    const { zone, api, m, c } = await ouvert();
    bouton(zone, "Fiches non placées").click();
    parLabel<HTMLButtonElement>(zone, "Placer Lou Candidat").click();
    const nom = champ(zone, "nom");
    nom.focus();
    saisir(nom, "Lou Renommé");
    m.appliquer({ ...c, version: 2 });
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.placerOccupant).toHaveBeenCalledWith(expect.objectContaining({ nom: "Lou Renommé" }), "promotion");
  });

  it("le refus du serveur s'affiche tel quel", async () => {
    const { zone, api } = await ouvert();
    api.placerOccupant.mockRejectedValueOnce(new ErreurServeur(409, "aucune place libre au rang 3"));
    bouton(zone, "Fiches non placées").click();
    parLabel<HTMLButtonElement>(zone, "Placer Lou Candidat").click();
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(statut(zone)).toBe("aucune place libre au rang 3");
    expect(zone.querySelector("form.frc-form")).not.toBeNull();
  });

  it("ajouter un nom place en promotion", async () => {
    const { zone, api } = await ouvert("Cercle d'Essai");
    rang(zone, 3).click();
    bouton(zone, "Ajouter un nom").click();
    saisir(champ(zone, "nom"), "Nouvel Essai");
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.placerOccupant).toHaveBeenCalledWith(
      { force: "cercle", sous_groupe: "", rang: 3, nom: "Nouvel Essai", nature: "pnj", role: "", cabale: "", note: "" },
      "promotion",
    );
  });

  it("retirer propose libérer et supprimer", async () => {
    const { zone, api } = await ouvert();
    rang(zone, 3).click();
    parLabel<HTMLButtonElement>(zone, "Retirer Paul Exemple").click();
    bouton(zone, "La place redevient libre").click();
    await attendre();
    expect(api.retirerOccupant).toHaveBeenLastCalledWith("o3", "liberer");
    parLabel<HTMLButtonElement>(zone, "Retirer Paul Exemple").click();
    bouton(zone, "Une place en moins").click();
    await attendre();
    expect(api.retirerOccupant).toHaveBeenLastCalledWith("o3", "supprimer");
  });

  it("demander une fiche copie la demande exacte", async () => {
    const { zone, presse } = await ouvert();
    bouton(zone, "Aube").click();
    rang(zone, 3).click();
    bouton(zone, "Demander une fiche à Claude").click();
    await attendre();
    expect(presse).toHaveBeenCalledWith(
      "Ordre d'Essai, maison Aube, Arété 3 : crée dans la vault une fiche de PNJ de la campagne, avec une description de base.",
    );
    expect(statut(zone)).toBe("Demande copiée");
  });

  it("le lien de fiche ouvre la surcouche et Échap la ferme", async () => {
    const { zone } = await ouvert();
    rang(zone, 4).click();
    zone.querySelector<HTMLAnchorElement>("a[data-fiche]")!.click();
    await attendre();
    const surcouche = zone.querySelector<HTMLElement>(".frc-surcouche")!;
    expect(surcouche.hidden).toBe(false);
    expect(surcouche.querySelector(".note-vault h3")!.textContent).toBe("Iris Témoin");
    expect(document.activeElement?.textContent).toBe("Fermer");
    const ev = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    document.activeElement!.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(surcouche.hidden).toBe(true);
    expect(document.activeElement).toBe(zone.querySelector("a[data-fiche]"));
  });

  it("le focus reste dans la surcouche", async () => {
    const { zone } = await ouvert();
    rang(zone, 4).click();
    zone.querySelector<HTMLAnchorElement>("a[data-fiche]")!.click();
    await attendre();
    const fermer = document.activeElement as HTMLElement;
    expect(fermer.textContent).toBe("Fermer");
    for (const shiftKey of [false, true]) {
      const ev = new KeyboardEvent("keydown", { key: "Tab", shiftKey, bubbles: true, cancelable: true });
      fermer.dispatchEvent(ev);
      expect(ev.defaultPrevented).toBe(true);
      expect(document.activeElement).toBe(fermer);
    }
  });

  it("sur Tout, demander et ajouter exigent une maison", async () => {
    const { zone } = await ouvert();
    rang(zone, 3).click();
    expect(texte(zone.querySelector(".frc-libres") as HTMLElement)).toContain("Choisis une maison");
    expect(zone.querySelector("[data-demande]")).toBeNull();
    expect(zone.querySelector("[data-ajouter]")).toBeNull();
  });

  it("sur Tout, les places libres sont rangées par maison", async () => {
    const { zone } = await ouvert();
    const titres = [...zone.querySelectorAll<HTMLElement>("[data-ligne='3'] .frc-pion")].map((p) => p.title);
    expect(titres).toEqual([
      "Sans nom · Aube", "Place libre · Aube", "Place libre · Aube", "Paul Exemple · Crépuscule", "Place libre · Crépuscule",
    ]);
  });

  it("la barre et le détail comptent les mêmes fiches", async () => {
    const sansIris = vi.fn(async (cmd: string, args?: object) =>
      cmd === "vault_personnages" ? PERSONNAGES.filter((p) => p.chemin !== "Fiches/Iris.md") : appelFactice()(cmd, args));
    const { zone } = await ouvert("Ordre d'Essai", sansIris);
    expect(texte(bouton(zone, "Ordre d'Essai") as HTMLElement)).toContain("0 fiches");
    expect(texte(zone.querySelector(".frc-bilan div") as HTMLElement)).toBe("0avec fiche");
  });

  it("à part en lecture seule", async () => {
    const { zone } = await ouvert("Cercle d'Essai");
    expect(texte(zone.querySelector(".frc-apart") as HTMLElement)).toContain("Ermite fictif");
  });

  it("sans vault, le plan reste lisible", async () => {
    const appel = vi.fn(async (_cmd: string, _args?: object): Promise<unknown> => { throw "vault absente"; });
    const { zone } = await ouvert("Ordre d'Essai", appel);
    expect(zone.querySelectorAll(".frc-barre").length).toBe(2);
    expect(zone.querySelectorAll(".frc-pyramide .frc-pion").length).toBe(6);
    expect(texte(zone)).toContain("vault indisponible");
    appel.mockImplementation(appelFactice());
    bouton(zone, "Relire la vault").click();
    await attendre();
    expect(appel.mock.calls.some((x) => x[0] === "vault_personnages")).toBe(true);
    expect(texte(zone)).not.toContain("vault indisponible");
  });

  describe("hors Arété : membres et groupes, pas mages et maisons", () => {
    async function groupeB(force: string) {
      const r = monter();
      await attendre();
      bouton(r.zone, "Groupe B").click();
      bouton(r.zone, force).click();
      return r;
    }

    it("les barres comptent des membres", async () => {
      const { zone } = await groupeB("Bande d'ailleurs");
      expect(texte(bouton(zone, "Bande d'ailleurs"))).toContain("2 membres");
      expect(texte(bouton(zone, "Clan d'ailleurs"))).toContain("3 membres");
    });

    it("l'en-tête et le bouton Tout comptent des membres", async () => {
      const { zone } = await groupeB("Clan d'ailleurs");
      expect(zone.querySelector(".frc-detail-tete .doux")!.textContent).toBe("3 membres");
      expect(texte(zone.querySelector<HTMLElement>(".frc-maison[data-tout]")!)).toContain("3 membres");
    });

    it("modifier les places exige un groupe", async () => {
      const { zone } = await groupeB("Clan d'ailleurs");
      bouton(zone, "Modifier les places").click();
      expect(texte(zone)).toContain("Choisis un groupe pour modifier ses places");
    });

    it("sur Tout, demander et ajouter exigent un groupe", async () => {
      const { zone } = await groupeB("Clan d'ailleurs");
      rang(zone, 1).click();
      expect(texte(zone.querySelector(".frc-libres") as HTMLElement)).toContain("Choisis un groupe pour demander une fiche ou ajouter un nom");
    });

    it("une fiche non placée attend son groupe, et le formulaire le demande", async () => {
      const { zone, api } = await groupeB("Clan d'ailleurs");
      bouton(zone, "Fiches non placées").click();
      expect(texte(zone.querySelector(".frc-candidat") as HTMLElement)).toContain("groupe à choisir");
      parLabel<HTMLButtonElement>(zone, "Placer Rok Clan").click();
      expect(champ<HTMLSelectElement>(zone, "sous_groupe").closest("label")!.textContent).toContain("Groupe");
      bouton(zone, "Enregistrer").click();
      await attendre();
      expect(api.placerOccupant).not.toHaveBeenCalled();
      expect(statut(zone)).toContain("Choisis un groupe");
    });

    it("aucun texte ne parle de mage ni de maison", async () => {
      const { zone } = await groupeB("Clan d'ailleurs");
      bouton(zone, "Modifier les places").click();
      rang(zone, 1).click();
      bouton(zone, "Fiches non placées").click();
      expect(texte(zone).toLowerCase()).not.toMatch(/mages|maison/);
    });
  });

  describe("une force qui nomme ses rangs", () => {
    async function lignee() {
      const r = monter();
      await attendre();
      bouton(r.zone, "Groupe B").click();
      bouton(r.zone, "Lignée d'ailleurs").click();
      return r;
    }

    it("la pyramide affiche les noms, du plus puissant au moins puissant", async () => {
      const { zone } = await lignee();
      expect([...zone.querySelectorAll(".frc-rang")].map((b) => b.textContent)).toEqual(["Palier 8", "Palier 9 et plus"]);
    });

    it("la liste d'un rang porte son nom", async () => {
      const { zone } = await lignee();
      rang(zone, 2).click();
      expect(zone.querySelector(".frc-liste h3")!.textContent).toBe("Palier 8");
      expect(texte(zone.querySelector(".frc-liste") as HTMLElement)).toContain("Ada Lignée");
    });

    it("la barre nomme ses segments", async () => {
      const { zone } = await lignee();
      const titres = [...bouton(zone, "Lignée d'ailleurs").querySelectorAll<HTMLElement>(".frc-seg")].map((s) => s.title);
      expect([...titres].sort()).toEqual(["Palier 8", "Palier 9 et plus"]);
    });

    it("le formulaire propose les rangs par leur nom et envoie le rang stocké", async () => {
      const { zone, api } = await lignee();
      rang(zone, 1).click();
      bouton(zone, "Ajouter un nom").click();
      const sel = champ<HTMLSelectElement>(zone, "rang");
      expect(sel.tagName).toBe("SELECT");
      expect([...sel.options].map((o) => [o.value, o.textContent])).toEqual([["3", "Palier 7"], ["2", "Palier 8"], ["1", "Palier 9 et plus"]]);
      expect(sel.value).toBe("1");
      saisir(champ(zone, "nom"), "Nouvelle Lignée");
      saisir(champ<HTMLSelectElement>(zone, "rang"), "3");
      bouton(zone, "Enregistrer").click();
      await attendre();
      expect(api.placerOccupant).toHaveBeenCalledWith(expect.objectContaining({ force: "lignee", rang: 3, nom: "Nouvelle Lignée" }), "promotion");
    });

    it("les boutons de places nomment le rang", async () => {
      const { zone } = await lignee();
      bouton(zone, "Modifier les places").click();
      expect(parLabel(zone, "Une place de plus : Palier 8")).not.toBeNull();
      expect(parLabel(zone, "Une place de moins : Palier 9 et plus")).not.toBeNull();
    });
  });

  it("forces en septième position", () => {
    expect(PLANS.findIndex((p) => p.id === "forces")).toBe(6);
  });
});

// Jeu d'essai des cabales : o2 et o5 en « Mercure » (o5 Rédempteur), o4 en « Porcelaine ».
const OCCUPANTS_CABALES: Record<string, Occupant> = {
  ...OCCUPANTS,
  o2: { ...OCCUPANTS.o2, cabale: "Mercure" },
  o4: { ...OCCUPANTS.o4, cabale: "Porcelaine" },
  o5: occupant({ force: "cercle", rang: 3, nom: "Rémi Planète", nature: "redempteur", cabale: "Mercure" }),
};

function monterCabales(occupants: Record<string, Occupant> = OCCUPANTS_CABALES) {
  const m = new Magasin();
  const c: Campagne = campagne({ forces: FORCES, occupants });
  m.appliquer(c);
  const api = {
    ecrireDocument: vi.fn(async () => c),
    placerOccupant: vi.fn(async () => ({ id: "o9", campagne: c })),
    retirerOccupant: vi.fn(async () => c),
    deplacerOccupant: vi.fn(async () => c),
    modifierPlaces: vi.fn(async () => c),
  };
  const zone = document.createElement("div");
  document.body.replaceChildren(zone);
  const fin = ouvrirForces(zone, m, api as unknown as Api, appelFactice() as unknown as Appel, vi.fn(async () => {}));
  return { m, c, api, zone, fin };
}

const onglet = (zone: HTMLElement, n: string) => zone.querySelector<HTMLButtonElement>(`[data-onglet="${n}"]`)!;
const choixCabale = (zone: HTMLElement, cle: string) => zone.querySelector<HTMLButtonElement>(`[data-cabale-choix="${cle}"]`)!;

describe("plan Forces : cabales", () => {
  it("ajoute les onglets Cabales puis Rédempteurs après les groupes", async () => {
    const { zone } = monterCabales();
    await attendre();
    const noms = [...zone.querySelectorAll('[role="tab"]')].map((b) => b.textContent);
    expect(noms).toEqual(["Traditions", "Groupe B", "Cabales", "Rédempteurs"]);
    onglet(zone, "cabales").click();
    expect(onglet(zone, "cabales").getAttribute("aria-selected")).toBe("true");
    expect(bouton(zone, "Traditions").getAttribute("aria-selected")).toBe("false");
  });

  it("onglet Cabales : intertitres Rédempteurs puis Autres cabales et bandes", async () => {
    const { zone } = monterCabales();
    await attendre();
    onglet(zone, "cabales").click();
    const t = texte(zone.querySelector(".frc-ensemble") as HTMLElement);
    const [iR, iA] = [t.indexOf("Rédempteurs"), t.indexOf("Autres cabales et bandes")];
    expect(iR).toBeGreaterThan(-1);
    expect(iA).toBeGreaterThan(iR);
    expect(t.indexOf("Mercure")).toBeGreaterThan(iR);
    expect(t.indexOf("Mercure")).toBeLessThan(iA);
    expect(t.indexOf("Porcelaine")).toBeGreaterThan(iA);
    expect(t).toContain("2 membres");
    expect(texte(zone.querySelector(".frc-detail") as HTMLElement)).toContain("Choisis une cabale à gauche.");
  });

  it("onglet Rédempteurs : seulement Mercure", async () => {
    const { zone } = monterCabales();
    await attendre();
    onglet(zone, "redempteurs").click();
    expect(choixCabale(zone, "mercure")).not.toBeNull();
    expect(choixCabale(zone, "porcelaine")).toBeNull();
    expect(texte(zone)).not.toContain("Autres cabales et bandes");
  });

  it("affiche les membres d'une cabale avec leur force, groupe et rang", async () => {
    const { zone } = monterCabales();
    await attendre();
    onglet(zone, "cabales").click();
    choixCabale(zone, "mercure").click();
    expect(choixCabale(zone, "mercure").getAttribute("aria-pressed")).toBe("true");
    expect(zone.querySelectorAll(".frc-detail .frc-perso")).toHaveLength(2);
    const t = texte(zone.querySelector(".frc-detail") as HTMLElement);
    expect(t).toContain("Mercure · 2 membres");
    expect(t).toContain("Ordre d'Essai · Aube · Arété 3");
    expect(t).toContain("Cercle d'Essai · Arété 3");
  });

  it("le crayon d'un membre ouvre le formulaire de sa force et enregistre via ecrireDocument", async () => {
    const { zone, api } = monterCabales();
    await attendre();
    onglet(zone, "cabales").click();
    choixCabale(zone, "mercure").click();
    parLabel(zone, "Modifier Rémi Planète").click();
    expect(zone.querySelector("form.frc-form")).not.toBeNull();
    expect(champ(zone, "sous_groupe")).toBeNull(); // le Cercle n'a pas de maisons
    bouton(zone, "Enregistrer").click();
    zone.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await attendre();
    expect(api.ecrireDocument).toHaveBeenCalledWith("occupants", "o5", expect.objectContaining({ nom: "Rémi Planète", cabale: "Mercure" }));
    expect(api.deplacerOccupant).not.toHaveBeenCalled();
  });

  it("changer la cabale fait sortir le membre et une cabale vidée sans unité est désélectionnée", async () => {
    const { zone, api, m, c } = monterCabales();
    await attendre();
    onglet(zone, "cabales").click();
    choixCabale(zone, "porcelaine").click();
    expect(zone.querySelectorAll(".frc-detail .frc-perso")).toHaveLength(1);
    api.ecrireDocument.mockResolvedValueOnce({
      ...c, version: 2, occupants: { ...c.occupants, o4: { ...c.occupants.o4, cabale: "" } },
    });
    parLabel(zone, "Modifier Ada Lignée").click();
    saisir(champ(zone, "cabale"), "");
    zone.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await attendre();
    expect(m.campagne!.version).toBe(2);
    expect(choixCabale(zone, "porcelaine")).toBeNull();
    expect(texte(zone.querySelector(".frc-detail") as HTMLElement)).toContain("Choisis une cabale à gauche.");
  });

  it("sans cabale du tout : message d'invitation", async () => {
    const { zone } = monterCabales(OCCUPANTS);
    await attendre();
    onglet(zone, "cabales").click();
    expect(texte(zone)).toContain("Aucune cabale pour l'instant. Renseigne le champ Cabale d'un occupant.");
  });
});

const UNITES_CABALES = {
  version: 1, date_jeu: "2019-04-24",
  unites: {
    "r-mercure": { nom: "Rédempteurs de Mercure", groupe: "Rédempteurs", statut: "engage" as const, mission: "Montclar surveillance", retour: "2019-05-08", lieu: "19e arrondissement", membres: 5, arete: "3", ordre: 1 },
    "r-saturne": { nom: "Rédempteurs de Saturne", groupe: "Rédempteurs", statut: "vide" as const, ordre: 2 },
  },
};

describe("plan Forces : mission de l'unité", () => {
  it("affiche statut, mission, retour, lieu, membres et Arété de l'unité rattachée", async () => {
    const { zone, m } = monterCabales();
    m.appliquerUnites(UNITES_CABALES);
    await attendre();
    onglet(zone, "redempteurs").click();
    choixCabale(zone, "mercure").click();
    const mission = zone.querySelector(".frc-detail .frc-mission") as HTMLElement;
    expect(mission).not.toBeNull();
    const t = texte(mission);
    for (const s of ["Engagée", "Montclar surveillance", "2019-05-08", "19e arrondissement", "Membres 5", "Arété 3"]) expect(t).toContain(s);
  });

  it("sous mission suivie, une unité engagée au retour passé reste Engagée", async () => {
    const { zone, m } = monterCabales();
    m.appliquerUnites({ ...UNITES_CABALES, date_jeu: "2019-06-01", unites: { ...UNITES_CABALES.unites } });
    m.appliquer(campagne({ forces: FORCES, occupants: OCCUPANTS_CABALES, date_jeu: "2019-06-01", version: 99 }));
    await attendre();
    onglet(zone, "redempteurs").click();
    expect(texte(choixCabale(zone, "mercure"))).not.toContain("Engagée");
    m.missions = { version: 1, missions: { "r-mercure": { en_cours: { titre: "T", difficulte: 7, objectif: 5, debut: "2019-04-10", jets: [] }, historique: [] } } };
    m.appliquer(campagne({ forces: FORCES, occupants: OCCUPANTS_CABALES, date_jeu: "2019-06-01", version: 100 }));
    await attendre();
    expect(texte(choixCabale(zone, "mercure"))).toContain("Engagée");
  });

  it("se redessine quand seule la version des missions change", async () => {
    const { zone, m } = monterCabales();
    m.appliquerUnites({ ...UNITES_CABALES, date_jeu: "2019-06-01", unites: { ...UNITES_CABALES.unites } });
    m.appliquer(campagne({ forces: FORCES, occupants: OCCUPANTS_CABALES, date_jeu: "2019-06-01", version: 99 }));
    await attendre();
    onglet(zone, "redempteurs").click();
    expect(texte(choixCabale(zone, "mercure"))).not.toContain("Engagée");
    m.appliquerMissions({ version: 1, missions: { "r-mercure": { en_cours: { titre: "T", difficulte: 7, objectif: 5, debut: "2019-04-10", jets: [] }, historique: [] } } });
    await attendre();
    expect(texte(choixCabale(zone, "mercure"))).toContain("Engagée");
  });

  it("bloc mission aussi dans l'onglet Cabales", async () => {
    const { zone, m } = monterCabales();
    m.appliquerUnites(UNITES_CABALES);
    await attendre();
    onglet(zone, "cabales").click();
    choixCabale(zone, "mercure").click();
    expect(texte(zone.querySelector(".frc-detail .frc-mission") as HTMLElement)).toContain("Montclar surveillance");
    choixCabale(zone, "porcelaine").click();
    expect(zone.querySelector(".frc-detail .frc-mission")).toBeNull();
  });

  it("onglet Rédempteurs : la ligne de gauche d'une cabale rattachée montre le statut de l'unité", async () => {
    const { zone, m } = monterCabales();
    m.appliquerUnites(UNITES_CABALES);
    await attendre();
    onglet(zone, "redempteurs").click();
    expect(texte(choixCabale(zone, "mercure"))).toContain("Engagée");
  });

  it("la liste des cabales accorde « fiche » au singulier", async () => {
    const { zone } = monterCabales({ ...OCCUPANTS_CABALES, o1: { ...OCCUPANTS.o1, cabale: "Porcelaine" } });
    await attendre();
    onglet(zone, "cabales").click();
    const t = [...zone.querySelectorAll<HTMLElement>("[data-cabale-choix]")].map((b) => texte(b)).join(" | ");
    expect(t).toMatch(/(^|\D)1 fiche ·/);
    expect(t).not.toMatch(/(^|\D)1 fiches/);
  });

  it("unité de Rédempteurs sans membre : cabale vide avec sa mission", async () => {
    const { zone, m } = monterCabales();
    m.appliquerUnites(UNITES_CABALES);
    await attendre();
    onglet(zone, "redempteurs").click();
    expect(choixCabale(zone, "saturne")).not.toBeNull();
    choixCabale(zone, "saturne").click();
    expect(zone.querySelector(".frc-detail .frc-mission")).not.toBeNull();
    expect(texte(zone.querySelector(".frc-detail") as HTMLElement)).toContain("0 membre");
    expect(zone.querySelectorAll(".frc-detail .frc-perso")).toHaveLength(0);
    const t = texte(zone.querySelector(".frc-detail .frc-mission") as HTMLElement);
    expect(t).toContain("Vide");
    expect(t).not.toContain("Mission");
    expect(t).not.toContain("Retour");
    const ajout = bouton(zone.querySelector(".frc-detail") as HTMLElement, "Ajouter un membre");
    expect(ajout).toBeInstanceOf(HTMLButtonElement);
    ajout.click();
    expect(zone.querySelector("form.frc-form")).not.toBeNull();
  });

  it("une unité engagée dont le retour est passé s'affiche Disponible", async () => {
    const { zone, m } = monterCabales();
    m.appliquerUnites({ ...UNITES_CABALES, unites: { ...UNITES_CABALES.unites, "r-mercure": { ...UNITES_CABALES.unites["r-mercure"], retour: "2019-04-20" } } });
    await attendre();
    onglet(zone, "redempteurs").click();
    expect(texte(choixCabale(zone, "mercure"))).toContain("Disponible");
    choixCabale(zone, "mercure").click();
    expect(texte(zone.querySelector(".frc-detail .frc-mission") as HTMLElement)).toContain("Statut Disponible");
  });

  it("se rafraîchit quand les unités arrivent après l'ouverture", async () => {
    const { zone, m } = monterCabales();
    await attendre();
    onglet(zone, "redempteurs").click();
    choixCabale(zone, "mercure").click();
    expect(zone.querySelector(".frc-detail .frc-mission")).toBeNull();
    m.appliquerUnites(UNITES_CABALES);
    await attendre();
    expect(texte(zone.querySelector(".frc-detail .frc-mission") as HTMLElement)).toContain("Montclar surveillance");
  });
});

describe("plan Forces : étiquette de cabale", () => {
  it("depuis le détail d'une force, l'étiquette ouvre la cabale dans l'onglet Cabales", async () => {
    const { zone, m } = monterCabales();
    await attendre();
    bouton(zone, "Ordre d'Essai").click();
    rang(zone, 3).click();
    expect(rang(zone, 3).getAttribute("aria-expanded")).toBe("true");
    parLabel(zone, "Voir la cabale Mercure").click();
    expect(onglet(zone, "cabales").getAttribute("aria-selected")).toBe("true");
    expect(choixCabale(zone, "mercure").getAttribute("aria-pressed")).toBe("true");
    expect(zone.querySelectorAll(".frc-detail .frc-perso")).toHaveLength(2);
    expect(m.campagne).not.toBeNull();
  });

  it("depuis l'onglet Rédempteurs, l'étiquette d'une cabale de Rédempteurs y reste", async () => {
    const { zone } = monterCabales();
    await attendre();
    onglet(zone, "redempteurs").click();
    choixCabale(zone, "mercure").click();
    parLabel(zone, "Voir la cabale Mercure").click();
    expect(onglet(zone, "redempteurs").getAttribute("aria-selected")).toBe("true");
    expect(choixCabale(zone, "mercure").getAttribute("aria-pressed")).toBe("true");
  });

  it("un nom de cabale avec < et guillemets est échappé et retrouvé", async () => {
    const nom = 'Les <"Cadets">';
    const { zone } = monterCabales({ ...OCCUPANTS, o3: { ...OCCUPANTS.o3, cabale: nom } });
    await attendre();
    bouton(zone, "Ordre d'Essai").click();
    rang(zone, 3).click();
    expect(zone.getElementsByTagName('"cadets"')).toHaveLength(0);
    expect(zone.innerHTML).not.toContain('<"Cadets">');
    const b = [...zone.querySelectorAll<HTMLElement>("[data-cabale]")].find((x) => x.getAttribute("aria-label") === `Voir la cabale ${nom}`)!;
    expect(b).toBeDefined();
    expect(b.dataset.cabale).toBe("les <\"cadets\">");
    b.click();
    expect(onglet(zone, "cabales").getAttribute("aria-selected")).toBe("true");
    expect(texte(zone.querySelector(".frc-detail") as HTMLElement)).toContain(`${nom} · 1 membre`);
  });
});

describe("plan Forces : ajouter un membre à une cabale", () => {
  const ouvrirAjout = async () => {
    const r = monterCabales();
    await attendre();
    onglet(r.zone, "redempteurs").click();
    choixCabale(r.zone, "mercure").click();
    bouton(r.zone, "Ajouter un membre").click();
    return r;
  };

  it("le formulaire d'ajout demande la force, puis la maison, puis le rang", async () => {
    const { zone } = await ouvrirAjout();
    const force = champ<HTMLSelectElement>(zone, "force");
    expect(force).not.toBeNull();
    expect(champ(zone, "nature").value).toBe("redempteur");
    expect(champ(zone, "cabale").value).toBe("Mercure");
    expect(champ(zone, "sous_groupe")).toBeNull();
    expect(champ(zone, "rang")).toBeNull();
    expect(zone.querySelectorAll("select[data-champ=force] optgroup").length).toBe(2);
    saisir(force, "ordre");
    expect(champ(zone, "sous_groupe")).not.toBeNull();
    expect(champ(zone, "rang").getAttribute("min")).toBe("3");
    expect(document.activeElement).toBe(champ(zone, "force"));
    expect(champ<HTMLSelectElement>(zone, "force").value).toBe("ordre");
  });

  it("dans l'onglet Cabales, la nature par défaut est PNJ", async () => {
    const { zone } = monterCabales();
    await attendre();
    onglet(zone, "cabales").click();
    choixCabale(zone, "porcelaine").click();
    bouton(zone, "Ajouter un membre").click();
    expect(champ(zone, "nature").value).toBe("pnj");
    expect(champ(zone, "cabale").value).toBe("Porcelaine");
  });

  it("enregistre par placerOccupant dans la force choisie, en promotion", async () => {
    const { zone, api } = await ouvrirAjout();
    saisir(champ(zone, "force"), "ordre");
    saisir(champ(zone, "sous_groupe"), "Aube");
    saisir(champ(zone, "rang"), "3");
    saisir(champ(zone, "nom"), "Nouvel Arrivant");
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.placerOccupant).toHaveBeenCalledWith(
      { force: "ordre", sous_groupe: "Aube", rang: 3, nom: "Nouvel Arrivant", nature: "redempteur", role: "", cabale: "Mercure", note: "" },
      "promotion",
    );
  });

  it("sans force choisie : message, aucun appel", async () => {
    const { zone, api } = await ouvrirAjout();
    zone.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await attendre();
    expect(statut(zone)).toContain("Choisis une force.");
    expect(api.placerOccupant).not.toHaveBeenCalled();
  });

  it("la case « place en plus » est toujours proposée à l'ajout, même au rang de base", async () => {
    const { zone, api } = await ouvrirAjout();
    saisir(champ(zone, "force"), "cercle");
    const l = zone.querySelector<HTMLElement>("[data-en-plus]")!;
    expect(l.hidden).toBe(false);
    saisir(champ(zone, "rang"), "4");
    expect(l.hidden).toBe(false);
    saisir(champ(zone, "rang"), "3");
    expect(l.hidden).toBe(false);
    const c = champ<HTMLInputElement>(zone, "en_plus");
    c.checked = true;
    c.dispatchEvent(new Event("change", { bubbles: true }));
    saisir(champ(zone, "nom"), "Surnombre");
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.placerOccupant).toHaveBeenCalledWith(expect.objectContaining({ force: "cercle", rang: 3, nom: "Surnombre" }), "en_plus");
  });

  it("la maison précède le rang dans le formulaire", async () => {
    const { zone } = await ouvrirAjout();
    saisir(champ(zone, "force"), "ordre");
    const ordre = [...zone.querySelectorAll("[data-champ]")].map((e) => (e as HTMLElement).dataset.champ);
    expect(ordre.indexOf("sous_groupe")).toBeGreaterThan(-1);
    expect(ordre.indexOf("sous_groupe")).toBeLessThan(ordre.indexOf("rang"));
  });

  it("dans une cabale vide, le membre reçoit le nom de l'unité comme cabale", async () => {
    const { zone, m, api } = monterCabales();
    m.appliquerUnites(UNITES_CABALES);
    await attendre();
    onglet(zone, "redempteurs").click();
    choixCabale(zone, "saturne").click();
    bouton(zone, "Ajouter un membre").click();
    saisir(champ(zone, "force"), "cercle");
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.placerOccupant).toHaveBeenCalledWith(expect.objectContaining({ force: "cercle", cabale: "Saturne", nature: "redempteur" }), "promotion");
  });
});

describe("plan Forces : ouverture sur une cible", () => {
  function monterCible(cible: Parameters<typeof ouvrirForces>[5], occupants = OCCUPANTS_CABALES) {
    const m = new Magasin();
    m.appliquer(campagne({ forces: FORCES, occupants }));
    const zone = document.createElement("div");
    document.body.replaceChildren(zone);
    const fin = ouvrirForces(zone, m, {} as unknown as Api, appelFactice() as unknown as Appel, vi.fn(async () => {}), cible);
    return { m, zone, fin };
  }

  it("{cabale} : onglet Rédempteurs avec la cabale choisie quand elle en fait partie", async () => {
    const { zone } = monterCible({ cabale: "mercure" });
    await attendre();
    expect(onglet(zone, "redempteurs").getAttribute("aria-selected")).toBe("true");
    expect(choixCabale(zone, "mercure").getAttribute("aria-pressed")).toBe("true");
    expect(texte(zone.querySelector(".frc-detail") as HTMLElement)).toContain("Mercure · 2 membres");
  });

  it("{cabale} : onglet Cabales pour une cabale sans Rédempteur", async () => {
    const { zone } = monterCible({ cabale: "Porcelaine" });
    await attendre();
    expect(onglet(zone, "cabales").getAttribute("aria-selected")).toBe("true");
    expect(choixCabale(zone, "porcelaine").getAttribute("aria-pressed")).toBe("true");
  });

  it("{force, sousGroupe} : groupe de la force, force choisie, sous-groupe", async () => {
    const { zone } = monterCible({ force: "clan", sousGroupe: "Sud" });
    await attendre();
    expect(bouton(zone, "Groupe B").getAttribute("aria-selected")).toBe("true");
    expect(zone.querySelector<HTMLElement>('[data-force="clan"]')!.getAttribute("aria-pressed")).toBe("true");
    expect(zone.querySelector<HTMLElement>('[data-sg="Sud"]')!.getAttribute("aria-pressed")).toBe("true");
  });

  it("{force, sousGroupe: null} : la force entière", async () => {
    const { zone } = monterCible({ force: "cercle", sousGroupe: null });
    await attendre();
    expect(zone.querySelector<HTMLElement>('[data-force="cercle"]')!.getAttribute("aria-pressed")).toBe("true");
    expect(texte(zone.querySelector(".frc-detail") as HTMLElement)).toContain("Cercle d'Essai");
  });

  it("cible inconnue : ouverture normale, sans erreur", async () => {
    for (const cible of [{ cabale: "Nulle part" }, { force: "absente", sousGroupe: null }] as const) {
      const { zone } = monterCible(cible);
      await attendre();
      expect(bouton(zone, "Traditions").getAttribute("aria-selected")).toBe("true");
      expect(texte(zone.querySelector(".frc-detail") as HTMLElement)).toContain("Choisis une force à gauche.");
    }
  });

  it("sous-groupe inconnu : la force est choisie, toute la force", async () => {
    const { zone } = monterCible({ force: "ordre", sousGroupe: "Nulle" });
    await attendre();
    expect(zone.querySelector<HTMLElement>('[data-force="ordre"]')!.getAttribute("aria-pressed")).toBe("true");
    expect(zone.querySelector<HTMLElement>("[data-tout]")!.getAttribute("aria-pressed")).toBe("true");
  });
});

// Jeu d'essai des factions : forces hermes, akashite (Traditions) et independants (sans direction) ;
// directions hermes, akashites (Traditions), tremere (Vampires, sans force), turin (Autres, sans force).
const FORCES_FACTIONS: Record<string, Force> = {
  hermes: force({ nom: "Ordre d'Hermès", ordre: 1 }),
  akashite: force({ nom: "Fraternité akashite", ordre: 2 }),
  independants: force({ nom: "Indépendants", groupe: "Vampires", rang_nom: "Rang", rang_base: 1, ordre: 3, places: { "": { "1": 1 } } }),
};
const DIRECTIONS_FACTIONS: Record<string, Direction> = {
  hermes: direction({ nom: "Ordre d'Hermès", groupe: "Traditions", representant: "Mage fictif", tendance: "avancee", attitude: 1, ordre: 1 }),
  akashites: direction({ nom: "Fraternité akashite", groupe: "Traditions", representant: "Moine fictif", tendance: "neutre", attitude: 0, ordre: 2 }),
  tremere: direction({ nom: "Tremere", groupe: "Vampires", ordre: 3 }),
  turin: direction({ nom: "Turin fictif", groupe: "Autres", ordre: 4 }),
};

function monterFactions() {
  const m = new Magasin();
  const c: Campagne = campagne({ forces: FORCES_FACTIONS, occupants: {}, directions: DIRECTIONS_FACTIONS });
  m.appliquer(c);
  const api = { ecrireDocument: vi.fn(async () => c), ecrireEtat: vi.fn(async () => c) };
  const zone = document.createElement("div");
  document.body.replaceChildren(zone);
  const fin = ouvrirForces(zone, m, api as unknown as Api, appelFactice() as unknown as Appel, vi.fn(async () => {}));
  return { m, c, api, zone, fin };
}

const choixForce = (zone: HTMLElement, id: string) => zone.querySelector<HTMLButtonElement>(`[data-force="${id}"]`)!;
const choixFaction = (zone: HTMLElement, id: string) => zone.querySelector<HTMLButtonElement>(`[data-faction="${id}"]`)!;
const groupeOnglet = (zone: HTMLElement, g: string) => zone.querySelector<HTMLButtonElement>(`[data-groupe="${g}"]`)!;

describe("plan Forces : factions", () => {
  it("choisir une force avec faction : la case avant la pyramide, le texte dans .frc-faction", async () => {
    const { zone } = monterFactions();
    await attendre();
    choixForce(zone, "hermes").click();
    const det = zone.querySelector<HTMLElement>(".frc-detail")!;
    const cas = det.querySelector(".fac-case")!;
    const pyr = det.querySelector(".frc-pyramide")!;
    expect(cas).not.toBeNull();
    expect(cas.compareDocumentPosition(pyr) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(cas.textContent).toContain("Mage fictif");
    const fac = zone.querySelector<HTMLElement>(".frc-gauche .frc-faction")!;
    expect(fac.hidden).toBe(false);
    expect(fac.querySelector('textarea[data-fid="hermes"]')).not.toBeNull();
  });

  it("la Fraternité akashite affiche la direction akashites", async () => {
    const { zone } = monterFactions();
    await attendre();
    choixForce(zone, "akashite").click();
    expect(zone.querySelector(".frc-detail .fac-case")!.textContent).toContain("Moine fictif");
    expect(zone.querySelector('.frc-faction textarea[data-fid="akashites"]')).not.toBeNull();
  });

  it("l'équilibre du Conseil en tête des Traditions, pas des Vampires", async () => {
    const { zone } = monterFactions();
    await attendre();
    const ens = zone.querySelector<HTMLElement>(".frc-ensemble")!;
    expect(ens.firstElementChild!.tagName).toBe("H2");
    expect(ens.children[1].classList.contains("fac-equilibre")).toBe(true);
    groupeOnglet(zone, "Vampires").click();
    expect(zone.querySelector(".frc-ensemble .fac-equilibre")).toBeNull();
  });

  it("un groupe Autres liste la faction sans force « à créer »", async () => {
    const { zone } = monterFactions();
    await attendre();
    expect(groupeOnglet(zone, "Autres")).not.toBeNull();
    groupeOnglet(zone, "Autres").click();
    const l = choixFaction(zone, "turin");
    expect(l).not.toBeNull();
    expect(l.classList.contains("frc-a-creer")).toBe(true);
    expect(texte(l)).toContain("Turin fictif");
    expect(texte(l)).toContain("à créer");
    expect(texte(zone)).not.toContain("Aucune force dans ce groupe.");
    // dans Vampires, la faction sans force suit les forces du groupe
    groupeOnglet(zone, "Vampires").click();
    const lignes = [...zone.querySelectorAll<HTMLElement>(".frc-ensemble .frc-barre")];
    expect(lignes.map((b) => b.dataset.force ?? b.dataset.faction)).toEqual(["independants", "tremere"]);
  });

  it("choisir une faction sans force : pyramide « À créer », sans modifier les places", async () => {
    const { zone } = monterFactions();
    await attendre();
    groupeOnglet(zone, "Autres").click();
    choixFaction(zone, "turin").click();
    expect(choixFaction(zone, "turin").getAttribute("aria-pressed")).toBe("true");
    const det = zone.querySelector<HTMLElement>(".frc-detail")!;
    expect(det.querySelector(".frc-detail-tete h2")!.textContent).toBe("Turin fictif");
    expect(det.querySelector(".fac-case")).not.toBeNull();
    expect(det.querySelector(".frc-a-creer-pyr")!.textContent).toContain("À créer");
    expect(det.querySelector("[data-modif]")).toBeNull();
    expect(det.querySelector(".frc-bilan")).toBeNull();
    expect(texte(det)).toContain("Demande à Claude de créer cette force.");
    expect(zone.querySelector('.frc-faction textarea[data-fid="turin"]')).not.toBeNull();
  });

  it("une force sans direction : pas de case, .frc-faction vide", async () => {
    const { zone } = monterFactions();
    await attendre();
    groupeOnglet(zone, "Vampires").click();
    choixForce(zone, "independants").click();
    expect(zone.querySelector(".fac-case")).toBeNull();
    const fac = zone.querySelector<HTMLElement>(".frc-faction")!;
    expect(fac.innerHTML).toBe("");
    expect(fac.hidden).toBe(true);
  });

  it("choisir une faction remet la force à rien, et inversement ; un onglet de groupe remet la faction", async () => {
    const { zone } = monterFactions();
    await attendre();
    groupeOnglet(zone, "Vampires").click();
    choixForce(zone, "independants").click();
    choixFaction(zone, "tremere").click();
    expect(choixForce(zone, "independants").getAttribute("aria-pressed")).toBe("false");
    expect(choixFaction(zone, "tremere").getAttribute("aria-pressed")).toBe("true");
    choixForce(zone, "independants").click();
    expect(choixFaction(zone, "tremere").getAttribute("aria-pressed")).toBe("false");
    choixFaction(zone, "tremere").click();
    groupeOnglet(zone, "Vampires").click();
    expect(choixFaction(zone, "tremere").getAttribute("aria-pressed")).toBe("false");
    expect(zone.querySelector(".frc-faction")!.innerHTML).toBe("");
  });

  it("une faction choisie dont la force apparaît : la force est choisie", async () => {
    const { zone, m, c } = monterFactions();
    await attendre();
    groupeOnglet(zone, "Vampires").click();
    choixFaction(zone, "tremere").click();
    m.appliquer({ ...c, version: c.version + 1, forces: { ...c.forces, tremere: force({ nom: "Clan Tremere", groupe: "Vampires", ordre: 4 }) } });
    expect(zone.querySelector('[data-force="tremere"][aria-pressed="true"]')).not.toBeNull();
    expect(zone.querySelector("[data-faction]")).toBeNull();
    expect(zone.querySelector(".frc-detail h2")!.textContent).toBe("Clan Tremere");
  });

  it("une faction choisie qui disparaît : la sélection est vidée", async () => {
    const { zone, m, c } = monterFactions();
    await attendre();
    groupeOnglet(zone, "Autres").click();
    choixFaction(zone, "turin").click();
    const { turin: _t, ...reste } = c.directions;
    m.appliquer({ ...c, version: c.version + 1, directions: { ...reste, autre: direction({ nom: "Autre fictif", groupe: "Autres", ordre: 5 }) } });
    expect(texte(zone.querySelector(".frc-detail") as HTMLElement)).toContain("Choisis une force à gauche.");
    expect(zone.querySelector(".frc-faction")!.innerHTML).toBe("");
  });

  it("une note tapée survit à une nouvelle version de la campagne", async () => {
    const { zone, m, c } = monterFactions();
    await attendre();
    choixForce(zone, "hermes").click();
    const t = zone.querySelector<HTMLTextAreaElement>('.frc-faction textarea[data-fid="hermes"]')!;
    t.focus();
    t.value = "Note en cours";
    t.dispatchEvent(new Event("input", { bubbles: true }));
    m.appliquer({ ...c, version: c.version + 1 });
    expect(zone.querySelector('.frc-faction textarea[data-fid="hermes"]')).toBe(t); // rendu reporté : le champ n'est pas refait
    expect(zone.querySelector<HTMLTextAreaElement>('.frc-faction textarea[data-fid="hermes"]')!.value).toBe("Note en cours");
    // même après le rendu reporté (sortie du champ vers l'extérieur de la zone)
    t.blur();
    expect(zone.querySelector<HTMLTextAreaElement>('.frc-faction textarea[data-fid="hermes"]')).not.toBeNull();
  });

  it("le focus sur un choix de la faction survit à une nouvelle version", async () => {
    const { zone, m, c } = monterFactions();
    await attendre();
    choixForce(zone, "hermes").click();
    const sel = '.frc-faction select[data-fid="hermes"][data-k="tendance"]';
    zone.querySelector<HTMLSelectElement>(sel)!.focus();
    m.appliquer({ ...c, version: c.version + 1 });
    expect(document.activeElement).toBe(zone.querySelector(sel));
  });

  it("changer de force anime la case et le texte, sauf sans animation", async () => {
    try {
      document.documentElement.dataset.animation = "complete";
      const { zone } = monterFactions();
      await attendre();
      choixForce(zone, "hermes").click();
      expect(zone.querySelector(".fac-case")!.classList.contains("frc-apparait")).toBe(true);
      expect(zone.querySelector(".frc-faction")!.classList.contains("frc-apparait")).toBe(true);

      document.documentElement.dataset.animation = "aucune";
      const r = monterFactions();
      await attendre();
      choixForce(r.zone, "hermes").click();
      choixForce(r.zone, "akashite").click();
      expect(r.zone.querySelector(".fac-case")!.classList.contains("frc-apparait")).toBe(false);
      expect(r.zone.querySelector(".frc-faction")!.classList.contains("frc-apparait")).toBe(false);
    } finally {
      delete document.documentElement.dataset.animation;
    }
  });

  it("dans l'onglet Cabales, .frc-faction est vide", async () => {
    const { zone } = monterFactions();
    await attendre();
    choixForce(zone, "hermes").click();
    onglet(zone, "cabales").click();
    expect(zone.querySelector(".frc-faction")!.innerHTML).toBe("");
  });
});

describe("plan Forces : factions rattachées à une maison", () => {
  const camarilla = force({ nom: "Camarilla", groupe: "Vampires", rang_nom: "Rang", rang_base: 1, ordre: 5, sous_groupes: ["Ventrue", "Tremere"], places: { Ventrue: { "1": 1 }, Tremere: { "1": 1 } } });
  const directions = {
    ...DIRECTIONS_FACTIONS,
    camarilla: direction({ nom: "Camarilla", groupe: "Vampires", representant: "Prince fictif", ordre: 5 }),
    tremere: direction({ nom: "Tremere", groupe: "Vampires", representant: "Régent fictif", ordre: 6 }),
  };
  function monter(avecCamarilla: boolean) {
    const m = new Magasin();
    const forces = avecCamarilla ? { ...FORCES_FACTIONS, camarilla } : FORCES_FACTIONS;
    const c: Campagne = campagne({ forces, occupants: {}, directions });
    m.appliquer(c);
    const api = { ecrireDocument: vi.fn(async () => c), ecrireEtat: vi.fn(async () => c) };
    const zone = document.createElement("div");
    document.body.replaceChildren(zone);
    ouvrirForces(zone, m, api as unknown as Api, appelFactice() as unknown as Appel, vi.fn(async () => {}));
    return { m, c, zone };
  }

  it("la maison Tremere affiche la faction Tremere ; toute la Camarilla affiche la Camarilla", async () => {
    const { zone } = monter(true);
    await attendre();
    groupeOnglet(zone, "Vampires").click();
    expect(choixFaction(zone, "tremere")).toBeNull();
    choixForce(zone, "camarilla").click();
    expect(zone.querySelector(".frc-detail .fac-case")!.textContent).toContain("Prince fictif");
    zone.querySelector<HTMLButtonElement>('[data-sg="Tremere"]')!.click();
    expect(zone.querySelector(".frc-detail .fac-case")!.textContent).toContain("Régent fictif");
    expect(zone.querySelector('.frc-faction textarea[data-fid="tremere"]')).not.toBeNull();
    zone.querySelector<HTMLButtonElement>('[data-sg="Ventrue"]')!.click();
    expect(zone.querySelector(".frc-detail .fac-case")!.textContent).toContain("Prince fictif");
  });

  it("une faction choisie dont la maison apparaît : la force et la maison sont choisies", async () => {
    const { zone, m, c } = monter(false);
    await attendre();
    groupeOnglet(zone, "Vampires").click();
    choixFaction(zone, "tremere").click();
    m.appliquer({ ...c, version: c.version + 1, forces: { ...c.forces, camarilla } });
    expect(zone.querySelector('[data-force="camarilla"][aria-pressed="true"]')).not.toBeNull();
    expect(zone.querySelector('[data-sg="Tremere"][aria-pressed="true"]')).not.toBeNull();
    expect(zone.querySelector(".frc-detail .fac-case")!.textContent).toContain("Régent fictif");
  });
});
