import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Magasin } from "../magasin";
import { Orbite } from "../orbite/orbite";
import { PLANS } from "../plans";
import type { NoteComplete, Resultat } from "../types";
import { ouvrirVault, type Appel } from "./vault";

// Hors de Tauri, convertFileSrc n'existe pas : on le remplace par une conversion lisible.
vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn(async () => { throw "Tauri absent"; }),
  convertFileSrc: (p: string) => `asset://localhost/${encodeURIComponent(p)}`,
}));

// Données inventées.
const RESULTATS: Resultat[] = [
  { chemin: "PNJ/Jean Essai.md", titre: "Jean Essai", sous_titre: "Clan Essai · Quartier fictif", prioritaire: true },
  { chemin: "PNJ/Jeanne Exemple.md", titre: "Jeanne Exemple", sous_titre: "", prioritaire: false },
  { chemin: "PNJ/Autre Essai.md", titre: "Autre Essai", sous_titre: "", prioritaire: false },
];

const NOTES: Record<string, NoteComplete> = {
  "PNJ/Jean Essai.md": {
    chemin: "PNJ/Jean Essai.md",
    note: {
      titre: "Jean Essai",
      proprietes: [["clan", "Clan Essai"], ["force", 3], ["dexterite", 2], ["vigueur", 4]],
      corps: "Un personnage inventé. Voir [[Autre Essai]].",
      yaml_illisible: false,
    },
    portrait: "C:/essai/portraits/jean.png",
  },
  "PNJ/Jeanne Exemple.md": {
    chemin: "PNJ/Jeanne Exemple.md",
    note: { titre: "Jeanne Exemple", proprietes: [["force", 2]], corps: "", yaml_illisible: false },
    portrait: null,
  },
  "PNJ/Autre Essai.md": {
    chemin: "PNJ/Autre Essai.md",
    note: { titre: "Autre Essai", proprietes: [], corps: "Texte de l'autre note.", yaml_illisible: true },
    portrait: null,
  },
};

type Args = { requete?: string; chemin?: string };

function appelFactice(surcharges: Record<string, (a: Args) => unknown> = {}) {
  return vi.fn(async (cmd: string, args?: object) => {
    const a = (args ?? {}) as Args;
    if (surcharges[cmd]) return surcharges[cmd](a);
    switch (cmd) {
      case "vault_rafraichir": return { notes: 3 };
      case "vault_chercher": {
        const r = (a.requete ?? "").toLowerCase();
        return r ? RESULTATS.filter((x) => x.titre.toLowerCase().includes(r)) : RESULTATS.filter((x) => x.prioritaire);
      }
      case "vault_note": return NOTES[a.chemin!];
      case "vault_montrer": return null;
    }
    throw `commande inconnue : ${cmd}`;
  });
}

function monter(appel: ReturnType<typeof appelFactice>, copier?: (src: string) => Promise<void>) {
  const m = new Magasin();
  const zone = document.createElement("div");
  document.body.replaceChildren(zone);
  const fin = ouvrirVault(zone, m, appel as Appel, copier ? { copier } : {});
  return { m, zone, fin };
}

const texte = (zone: HTMLElement) => zone.textContent!.replace(/\s+/g, " ");
const bouton = (zone: HTMLElement, t: string) => [...zone.querySelectorAll("button")].find((b) => b.textContent?.trim() === t);
const recherche = (zone: HTMLElement) => zone.querySelector<HTMLInputElement>("#recherche-vault")!;
const taper = (champ: HTMLInputElement, v: string) => {
  champ.value = v;
  champ.dispatchEvent(new Event("input", { bubbles: true }));
};
const touche = (cible: EventTarget, key: string) =>
  cible.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
const appelsDe = (appel: ReturnType<typeof appelFactice>, cmd: string) => appel.mock.calls.filter((c) => c[0] === cmd);

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  document.body.replaceChildren();
});

describe("plan Vault", () => {
  it("à l'ouverture : relit la vault puis montre les prioritaires, et compte les notes", async () => {
    const appel = appelFactice();
    const { zone, m } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    expect(appel.mock.calls[0][0]).toBe("vault_rafraichir");
    expect(appel).toHaveBeenCalledWith("vault_chercher", { requete: "" });
    expect(texte(zone)).toContain("Jean Essai");
    expect(texte(zone)).toContain("★ campagne");
    expect(m.notesVault).toBe(3);
  });

  it("frappe « jean » : une seule recherche après 150 ms, résultats affichés", async () => {
    const appel = appelFactice();
    const { zone } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    const champ = recherche(zone);
    taper(champ, "j");
    taper(champ, "je");
    taper(champ, "jean");
    await vi.advanceTimersByTimeAsync(149);
    expect(appelsDe(appel, "vault_chercher").filter((c) => (c[1] as Args).requete !== "")).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    const recherches = appelsDe(appel, "vault_chercher").filter((c) => (c[1] as Args).requete !== "");
    expect(recherches).toEqual([["vault_chercher", { requete: "jean" }]]);
    expect(zone.querySelectorAll("[role=option]")).toHaveLength(2);
    expect(texte(zone)).toContain("Jeanne Exemple");
  });

  it("↓ puis Entrée ouvre la note et affiche la fiche", async () => {
    const appel = appelFactice();
    const { zone } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    const champ = recherche(zone);
    taper(champ, "jean");
    await vi.advanceTimersByTimeAsync(150);
    touche(champ, "ArrowDown");
    expect(zone.querySelector("[role=option][aria-selected=true]")?.textContent).toContain("Jean Essai");
    touche(champ, "Enter");
    await vi.advanceTimersByTimeAsync(0);
    expect(appel).toHaveBeenCalledWith("vault_note", { chemin: "PNJ/Jean Essai.md" });
    expect(texte(zone)).toContain("Attributs");
    expect(texte(zone)).toContain("Force");
    expect(texte(zone)).toContain("●●●○○");
    expect(texte(zone)).toContain("Un personnage inventé.");
    expect(zone.querySelector<HTMLImageElement>(".portrait img")?.src).toContain("asset://localhost/");
    expect(bouton(zone, "Montrer dans Foundry")).toBeTruthy();
    expect(bouton(zone, "Copier")).toBeTruthy();
  });

  it("note sans portrait : pas de boutons, « Pas de portrait »", async () => {
    const appel = appelFactice();
    const { zone } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    taper(recherche(zone), "jeanne");
    await vi.advanceTimersByTimeAsync(150);
    touche(recherche(zone), "Enter");
    await vi.advanceTimersByTimeAsync(0);
    expect(texte(zone)).toContain("Pas de portrait");
    expect(bouton(zone, "Montrer dans Foundry")).toBeUndefined();
    expect(bouton(zone, "Copier")).toBeUndefined();
  });

  it("vault_montrer en erreur : le message s'affiche et le bouton redevient actif", async () => {
    let rejeter!: (e: unknown) => void;
    const appel = appelFactice({ vault_montrer: () => new Promise((_, r) => (rejeter = r)) });
    const { zone } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    zone.querySelector<HTMLElement>("[role=option]")!.click();
    await vi.advanceTimersByTimeAsync(0);
    const b = bouton(zone, "Montrer dans Foundry")!;
    b.click();
    expect(b.disabled).toBe(true);
    expect(appel).toHaveBeenCalledWith("vault_montrer", { chemin: "PNJ/Jean Essai.md" });
    rejeter("Foundry ne répond pas : vérifie que le serveur tourne.");
    await vi.advanceTimersByTimeAsync(0);
    expect(zone.querySelector("[role=status]")!.textContent).toContain("Foundry ne répond pas : vérifie que le serveur tourne.");
    expect(b.disabled).toBe(false);
  });

  it("vault_montrer réussi : message de succès", async () => {
    const appel = appelFactice();
    const { zone } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    zone.querySelector<HTMLElement>("[role=option]")!.click();
    await vi.advanceTimersByTimeAsync(0);
    bouton(zone, "Montrer dans Foundry")!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(zone.querySelector("[role=status]")!.textContent).toContain("Portrait montré dans Foundry");
  });

  it("lien [[Autre Essai]] cliqué : recherche « Autre Essai » puis ouverture", async () => {
    const appel = appelFactice();
    const { zone } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    zone.querySelector<HTMLElement>("[role=option]")!.click();
    await vi.advanceTimersByTimeAsync(0);
    zone.querySelector<HTMLElement>(".lien-note")!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(appel).toHaveBeenCalledWith("vault_chercher", { requete: "Autre Essai" });
    expect(appel).toHaveBeenCalledWith("vault_note", { chemin: "PNJ/Autre Essai.md" });
    expect(texte(zone)).toContain("Texte de l'autre note.");
    expect(texte(zone)).toContain("Propriétés illisibles");
  });

  it("lien [[Autre Essai#Section]] cliqué : recherche « Autre Essai » (sans la section)", async () => {
    const appel = appelFactice({ vault_note: (a) => a.chemin === "PNJ/Autre Essai.md" ? NOTES[a.chemin] : ({ ...NOTES["PNJ/Jean Essai.md"], note: { ...NOTES["PNJ/Jean Essai.md"].note, corps: "[[Autre Essai#Section]]" } }) });
    const { zone } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    zone.querySelector<HTMLElement>("[role=option]")!.click();
    await vi.advanceTimersByTimeAsync(0);
    zone.querySelector<HTMLElement>(".lien-note")!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(appel).toHaveBeenCalledWith("vault_chercher", { requete: "Autre Essai" });
    expect(appel).toHaveBeenCalledWith("vault_note", { chemin: "PNJ/Autre Essai.md" });
  });

  it("lien [[L'Essai#Section]] cliqué : recherche « L'Essai »", async () => {
    const appel = appelFactice({ vault_note: () => ({ ...NOTES["PNJ/Jean Essai.md"], note: { ...NOTES["PNJ/Jean Essai.md"].note, corps: "[[L'Essai#Section]]" } }) });
    const { zone } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    zone.querySelector<HTMLElement>("[role=option]")!.click();
    await vi.advanceTimersByTimeAsync(0);
    zone.querySelector<HTMLElement>(".lien-note")!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(appel).toHaveBeenCalledWith("vault_chercher", { requete: "L'Essai" });
  });

  it("note ouverte : aria-current et marqueur visible, pas seulement la couleur", async () => {
    const appel = appelFactice();
    const { zone } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    expect(zone.querySelector("[aria-current]")).toBeNull();
    zone.querySelector<HTMLElement>("[role=option]")!.click();
    await vi.advanceTimersByTimeAsync(0);
    const ouvertes = zone.querySelectorAll("[role=option][aria-current=true]");
    expect(ouvertes.length).toBe(1);
    expect(ouvertes[0].textContent).toContain("Jean Essai");
    expect(ouvertes[0].querySelector(".marque-ouverte")?.textContent).toContain("ouverte");
  });

  it("lien vers une note absente : message clair", async () => {
    const appel = appelFactice({ vault_note: () => ({ ...NOTES["PNJ/Jean Essai.md"], note: { ...NOTES["PNJ/Jean Essai.md"].note, corps: "[[Personne Inconnue]]" } }) });
    const { zone } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    zone.querySelector<HTMLElement>("[role=option]")!.click();
    await vi.advanceTimersByTimeAsync(0);
    zone.querySelector<HTMLElement>(".lien-note")!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(zone.querySelector("[role=status]")!.textContent).toContain("Aucune note nommée « Personne Inconnue »");
  });

  it("propriétés hostiles : échappées, jamais interprétées", async () => {
    const appel = appelFactice({
      vault_note: () => ({
        chemin: "PNJ/Piege.md", portrait: null,
        note: { titre: "<i>Piège</i>", proprietes: [["<b>cle</b>", "<img src=x onerror=alert(1)>"], ["force", 1e9]], corps: "", yaml_illisible: false },
      }),
    });
    const { zone } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    zone.querySelector<HTMLElement>("[role=option]")!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(zone.querySelector(".note-vault img, .note-vault b, .note-vault i")).toBeNull();
    expect(texte(zone)).toContain("<img src=x onerror=alert(1)>");
    expect(texte(zone)).toContain("1000000000");
  });

  it("Copier : « Portrait copié » ou l'erreur en clair", async () => {
    const copier = vi.fn(async () => {});
    const appel = appelFactice();
    const { zone } = monter(appel, copier);
    await vi.advanceTimersByTimeAsync(0);
    zone.querySelector<HTMLElement>("[role=option]")!.click();
    await vi.advanceTimersByTimeAsync(0);
    bouton(zone, "Copier")!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(copier).toHaveBeenCalledWith(expect.stringContaining("asset://localhost/"));
    expect(zone.querySelector("[role=status]")!.textContent).toBe("Portrait copié");
  });

  it("Copier sans presse-papiers d'images : erreur en clair", async () => {
    const appel = appelFactice();
    const { zone } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    zone.querySelector<HTMLElement>("[role=option]")!.click();
    await vi.advanceTimersByTimeAsync(0);
    bouton(zone, "Copier")!.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(zone.querySelector("[role=status]")!.textContent).toMatch(/^Copie impossible : /);
    expect(bouton(zone, "Copier")!.disabled).toBe(false);
  });

  it("relire la vault en erreur : message clair", async () => {
    const appel = appelFactice({ vault_rafraichir: () => Promise.reject("Dossier de la vault introuvable.") });
    const { zone } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    expect(zone.querySelector("[role=status]")!.textContent).toContain("Dossier de la vault introuvable.");
    expect(bouton(zone, "Relire la vault")!.disabled).toBe(false);
  });

  it("le nettoyage arrête la recherche en attente", async () => {
    const appel = appelFactice();
    const { zone, fin } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    taper(recherche(zone), "jean");
    fin();
    await vi.advanceTimersByTimeAsync(200);
    expect(appelsDe(appel, "vault_chercher").filter((c) => (c[1] as Args).requete === "jean")).toHaveLength(0);
    expect(zone.childElementCount).toBe(0);
  });

  // « jeanne » plutôt que « jean » : le premier prioritaire est déjà Jean Essai, le test ne verrait pas l'erreur.
  it("taper puis Entrée sans attendre le délai : ouvre le résultat de la frappe", async () => {
    const appel = appelFactice();
    const { zone } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    taper(recherche(zone), "jeanne");
    touche(recherche(zone), "Enter");
    await vi.advanceTimersByTimeAsync(0);
    expect(appel).toHaveBeenCalledWith("vault_chercher", { requete: "jeanne" });
    expect(appelsDe(appel, "vault_note")).toEqual([["vault_note", { chemin: "PNJ/Jeanne Exemple.md" }]]);
    await vi.advanceTimersByTimeAsync(200);
    expect(appelsDe(appel, "vault_chercher").filter((c) => (c[1] as Args).requete === "jeanne")).toHaveLength(1);
  });

  it("Entrée pendant une recherche en vol : attend sa réponse", async () => {
    let repondre!: (r: Resultat[]) => void;
    const appel = appelFactice({
      vault_chercher: (a) => (a.requete ? new Promise((r) => (repondre = r)) : RESULTATS.filter((x) => x.prioritaire)),
    });
    const { zone } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    taper(recherche(zone), "jeanne");
    await vi.advanceTimersByTimeAsync(150);
    touche(recherche(zone), "Enter");
    await vi.advanceTimersByTimeAsync(0);
    expect(appelsDe(appel, "vault_note")).toHaveLength(0);
    repondre([RESULTATS[1]]);
    await vi.advanceTimersByTimeAsync(0);
    expect(appelsDe(appel, "vault_note")).toEqual([["vault_note", { chemin: "PNJ/Jeanne Exemple.md" }]]);
  });

  it("↓ pendant une frappe en attente : ignorée, la recherche part tout de suite", async () => {
    const appel = appelFactice();
    const { zone } = monter(appel);
    await vi.advanceTimersByTimeAsync(0);
    taper(recherche(zone), "jeanne");
    touche(recherche(zone), "ArrowDown");
    expect(zone.querySelector("[role=option][aria-selected=true]")).toBeNull();
    expect(appel).toHaveBeenCalledWith("vault_chercher", { requete: "jeanne" });
    await vi.advanceTimersByTimeAsync(0);
    touche(recherche(zone), "ArrowDown");
    expect(zone.querySelector("[role=option][aria-selected=true]")?.textContent).toContain("Jeanne Exemple");
  });

  it("touche 6 : le plan Vault s'ouvre, focus dans #recherche-vault", async () => {
    const appel = appelFactice();
    const plans = PLANS.map((p) => (p.id === "vault" ? { ...p, ouvrir: (z: HTMLElement, m: Magasin) => ouvrirVault(z, m, appel as Appel) } : p));
    expect(plans.findIndex((p) => p.id === "vault")).toBe(5);
    const racine = document.createElement("div");
    document.body.append(racine);
    const o = new Orbite(racine, plans, new Magasin());
    touche(document.body, "6");
    expect(o.actif).toBe("vault");
    expect(document.activeElement?.id).toBe("recherche-vault");
    await vi.advanceTimersByTimeAsync(0);
    o.detruire();
  });
});

describe("réduit Vault", () => {
  it("annonce la recherche et le nombre de notes une fois connu", async () => {
    const { resumeVault } = await import("../domaine/reduits");
    expect(resumeVault({ c: null, u: null, k: null })).toEqual({ lignes: ["Recherche dans la vault"], chiffres: "" });
    expect(resumeVault({ c: null, u: null, k: null, v: 12 })).toEqual({ lignes: ["Recherche dans la vault"], chiffres: "12 notes" });
  });
});
