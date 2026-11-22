import { beforeEach, describe, expect, it, vi } from "vitest";
import { ErreurServeur, type Api } from "../api";
import { campagne, front } from "../domaine/essai";
import { Magasin } from "../magasin";
import type { Campagne, Decision } from "../types";
import { CLE_BROUILLON, ouvrirDecisions } from "./decisions";

const dec = (d: Partial<Decision>): Decision => ({ date: "2019-04-19", titre: "Décision d'essai", detail: "", analyse: "", fronts: [], ...d });

function monter(c: Campagne) {
  const m = new Magasin();
  m.appliquer(c);
  const api = {
    ecrireDocument: vi.fn(async () => c),
    ecrireEtat: vi.fn(async () => c),
    creerDecision: vi.fn(async () => ({ id: "dnouv", campagne: c })),
    supprimerDocument: vi.fn(async () => c),
  };
  const zone = document.createElement("div");
  document.body.replaceChildren(zone);
  const fin = ouvrirDecisions(zone, m, api as unknown as Api);
  return { m, api, zone, fin, saisie: zone.querySelector<HTMLTextAreaElement>("#saisie-decision")! };
}

const essai = (c: Partial<Campagne> = {}) => campagne({ date_jeu: "2019-04-20", fronts: { fa: front({ code: "FA" }) }, ...c });
const entree = (el: HTMLElement) => el.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
const clic = (zone: HTMLElement) => zone.querySelector<HTMLButtonElement>("[data-enregistrer]")!.click();
const attendre = () => new Promise((r) => setTimeout(r, 0));
const bouton = (zone: HTMLElement, texte: string) => [...zone.querySelectorAll("button")].find((b) => b.textContent?.trim() === texte)!;

describe("plan Décisions", () => {
  beforeEach(() => localStorage.clear());

  it("bouton_cree_la_decision_a_la_date_en_jeu", async () => {
    const { api, saisie, zone } = monter(essai());
    saisie.value = "Essai de décision";
    clic(zone);
    await attendre();
    expect(api.creerDecision).toHaveBeenCalledWith({ date: "2019-04-20", titre: "Essai de décision", detail: "", fronts: [] });
    expect(saisie.value).toBe("");
    const etat = api.ecrireEtat.mock.calls[0] as unknown as [{ dernier: { texte: string } }];
    expect(etat[0].dernier.texte).toBe("Décision du Conseil : Essai de décision");
  });

  it("un échec garde le texte", async () => {
    const { api, saisie, zone } = monter(essai());
    api.creerDecision.mockRejectedValueOnce(new ErreurServeur(0, "Serveur injoignable"));
    saisie.value = "Essai de décision";
    clic(zone);
    await attendre();
    expect(saisie.value).toBe("Essai de décision");
    expect(zone.querySelector("[role=alert]")!.textContent).toContain("Serveur injoignable");
  });

  it("un titre vide est refusé", async () => {
    const { api, zone } = monter(essai());
    clic(zone);
    await attendre();
    expect(api.creerDecision).not.toHaveBeenCalled();
    expect(zone.querySelector("[role=alert]")!.textContent).toBe("Écris la décision avant d'enregistrer.");
  });

  it("une mise à jour pendant la frappe préserve la saisie", () => {
    const { m, saisie, zone } = monter(essai({ decisions: { a: dec({}) } }));
    saisie.focus();
    saisie.value = "Essai en cours";
    const avant = zone.querySelectorAll(".ligne-dec").length;
    m.appliquer(essai({ version: 2, decisions: { a: dec({}), b: dec({ titre: "Ajoutée par Claude" }) } }));
    expect(saisie.value).toBe("Essai en cours");
    expect(document.activeElement).toBe(saisie);
    expect(zone.querySelectorAll(".ligne-dec").length).toBe(avant + 1);
  });

  it("recherche sans accents", () => {
    const { zone } = monter(essai({ decisions: { a: dec({ titre: "Mission déléguée" }), b: dec({ titre: "Autre chose" }) } }));
    const q = zone.querySelector<HTMLInputElement>(".outils input[type=search]")!;
    q.value = "deleguee";
    q.dispatchEvent(new Event("input", { bubbles: true }));
    const lignes = [...zone.querySelectorAll(".ligne-dec")].map((l) => l.textContent);
    expect(lignes).toHaveLength(1);
    expect(lignes[0]).toContain("Mission déléguée");
  });

  it("filtre par front", () => {
    const { zone } = monter(essai({ decisions: { a: dec({ titre: "Liée", fronts: ["fa"] }), b: dec({ titre: "Libre" }) } }));
    const f = zone.querySelector<HTMLSelectElement>("select.filtre-front")!;
    f.value = "fa";
    f.dispatchEvent(new Event("change", { bubbles: true }));
    expect(zone.querySelectorAll(".ligne-dec")).toHaveLength(1);
  });

  it("modifier conserve l'analyse et la création", async () => {
    const d = dec({ titre: "Ancien titre", analyse: "Analyse de Claude", cree: "2019-01-01T00:00:00Z" });
    const { zone, api } = monter(essai({ decisions: { a: d } }));
    zone.querySelector<HTMLButtonElement>("[data-ouvrir='a']")!.click();
    zone.querySelector<HTMLButtonElement>("[data-modifier='a']")!.click();
    const titre = zone.querySelector<HTMLTextAreaElement>(".edition [name=titre]")!;
    titre.value = "Nouveau titre";
    bouton(zone, "Enregistrer les modifications").click();
    await attendre();
    const [col, id, envoye] = api.ecrireDocument.mock.calls[0] as unknown as [string, string, Decision];
    expect([col, id]).toEqual(["decisions", "a"]);
    expect(envoye.titre).toBe("Nouveau titre");
    expect(envoye.analyse).toBe("Analyse de Claude");
    expect(envoye.cree).toBe("2019-01-01T00:00:00Z");
    expect(envoye.modifie).toBeTruthy();
  });

  it("supprimer demande une confirmation", async () => {
    const { zone, api } = monter(essai({ decisions: { a: dec({}) } }));
    zone.querySelector<HTMLButtonElement>("[data-ouvrir='a']")!.click();
    zone.querySelector<HTMLButtonElement>("[data-supprimer='a']")!.click();
    expect(api.supprimerDocument).not.toHaveBeenCalled();
    bouton(zone, "Confirmer la suppression").click();
    await attendre();
    expect(api.supprimerDocument).toHaveBeenCalledWith("decisions", "a");
  });

  it("décision enregistrée mais dernier événement refusé : pas de faux échec", async () => {
    const { api, saisie, zone } = monter(essai());
    api.ecrireEtat.mockRejectedValueOnce(new ErreurServeur(503, "Serveur occupé"));
    saisie.value = "Essai de décision";
    clic(zone);
    await attendre();
    await attendre();
    expect(saisie.value).toBe("");
    const msg = zone.querySelector("[role=alert]")!.textContent!;
    expect(msg).toContain("Décision enregistrée");
    expect(msg).not.toContain("non enregistrée");
  });

  it("deux_clics_de_suite_ne_creent_qu_une_decision", async () => {
    const { api, saisie, zone } = monter(essai());
    saisie.value = "Essai de décision";
    clic(zone);
    clic(zone);
    await attendre();
    expect(api.creerDecision).toHaveBeenCalledTimes(1);
  });

  it("le focus d'un bouton de la liste survit à un rendu", () => {
    const { m, zone } = monter(essai({ decisions: { a: dec({}) } }));
    zone.querySelector<HTMLButtonElement>("[data-ouvrir='a']")!.click();
    zone.querySelector<HTMLButtonElement>("[data-supprimer='a']")!.focus();
    zone.querySelector<HTMLButtonElement>("[data-supprimer='a']")!.click();
    expect((document.activeElement as HTMLElement).dataset.supprimer).toBe("a");
    m.appliquer(essai({ version: 5, decisions: { a: dec({}), b: dec({ titre: "Autre" }) } }));
    expect((document.activeElement as HTMLElement).dataset.supprimer).toBe("a");
  });

  const deux = () => essai({ fronts: { fa: front({ code: "F1", titre: "Front d'essai un" }), fb: front({ code: "F12", titre: "Front d'essai deux" }) } });
  const case_ = (zone: HTMLElement, id: string) => zone.querySelector<HTMLInputElement>(`.fronts-lies input[value='${id}']`)!;
  const cocher = (zone: HTMLElement, id: string) => case_(zone, id).click();

  it("entree_n_enregistre_rien", async () => {
    const { api, saisie, zone } = monter(deux());
    saisie.value = "Essai de décision";
    entree(saisie);
    entree(zone.querySelector<HTMLInputElement>("[aria-label='Filtrer les fronts']")!);
    await attendre();
    expect(api.creerDecision).not.toHaveBeenCalled();
    expect(saisie.value).toBe("Essai de décision");
  });

  it("fronts_lies_affiches_avec_leur_titre", () => {
    const { zone } = monter(deux());
    const t = [...zone.querySelectorAll(".fronts-lies label")].map((l) => l.textContent);
    expect(t).toContain("F1 · Front d'essai un");
    expect(t).toContain("F12 · Front d'essai deux");
  });

  it("filtre_des_fronts_garde_les_choix", async () => {
    const { api, saisie, zone } = monter(deux());
    cocher(zone, "fa");
    const filtre = zone.querySelector<HTMLInputElement>("[aria-label='Filtrer les fronts']")!;
    filtre.value = "deux";
    filtre.dispatchEvent(new Event("input", { bubbles: true }));
    expect(case_(zone, "fa").closest("label")!.hidden).toBe(true);
    expect(case_(zone, "fb").closest("label")!.hidden).toBe(false);
    expect(case_(zone, "fa").checked).toBe(true);
    saisie.value = "Essai de décision";
    clic(zone);
    await attendre();
    expect(api.creerDecision).toHaveBeenCalledWith({ date: "2019-04-20", titre: "Essai de décision", detail: "", fronts: ["fa"] });
  });

  it("resume_des_fronts_lies", () => {
    const { zone } = monter(deux());
    const resume = () => zone.querySelector(".fronts-lies summary")!.textContent;
    expect(resume()).toBe("Fronts liés");
    cocher(zone, "fa");
    cocher(zone, "fb");
    expect(resume()).toBe("Fronts liés (2) : F1, F12");
  });

  it("puce_de_front_avec_son_titre", () => {
    const { zone } = monter(essai({ fronts: { fa: front({ code: "F1", titre: "Front d'essai un" }) }, decisions: { a: dec({ fronts: ["fa"] }) } }));
    expect(zone.querySelector(".puces-dec .puce")!.getAttribute("title")).toBe("Front d'essai un");
  });

  it("le formulaire de modification reprend le choix des fronts", () => {
    const { zone } = monter(essai({ fronts: deux().fronts, decisions: { a: dec({ fronts: ["fb"] }) } }));
    zone.querySelector<HTMLButtonElement>("[data-ouvrir='a']")!.click();
    zone.querySelector<HTMLButtonElement>("[data-modifier='a']")!.click();
    expect(zone.querySelector(".edition .fronts-lies summary")!.textContent).toBe("Fronts liés (1) : F12");
    expect(zone.querySelector<HTMLInputElement>(".edition input[value='fb']")!.checked).toBe(true);
  });

  const saisir = (el: HTMLElement, v: string) => {
    (el as HTMLTextAreaElement).value = v;
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const brouillon = () => JSON.parse(localStorage.getItem(CLE_BROUILLON) ?? "{}");

  it("retours_a_la_ligne_gardes", async () => {
    const { api, saisie, zone } = monter(essai({ decisions: { a: dec({ titre: "x\ny", detail: "a\nb" }) } }));
    expect(saisie.tagName).toBe("TEXTAREA");
    saisie.value = "Ligne un\nLigne deux";
    entree(saisie);
    expect(api.creerDecision).not.toHaveBeenCalled();
    clic(zone);
    await attendre();
    expect(api.creerDecision).toHaveBeenCalledWith({ date: "2019-04-20", titre: "Ligne un\nLigne deux", detail: "", fronts: [] });
    expect(zone.querySelector(".titre-dec")!.textContent).toBe("x\ny");
    zone.querySelector<HTMLButtonElement>("[data-ouvrir='a']")!.click();
    expect(zone.querySelector(".corps-dec p")!.textContent).toBe("a\nb");
    zone.querySelector<HTMLButtonElement>("[data-modifier='a']")!.click();
    expect(zone.querySelector(".edition [name=titre]")!.tagName).toBe("TEXTAREA");
  });

  it("brouillon_survit_a_la_fermeture_du_plan", () => {
    const c = deux();
    const a = monter(c);
    saisir(a.saisie, "Titre en cours");
    a.zone.querySelector<HTMLButtonElement>(".bouton-detail")!.click();
    saisir(a.zone.querySelector<HTMLElement>(".saisie-detail")!, "Détail\nen cours");
    cocher(a.zone, "fa");
    a.fin();
    const b = monter(c);
    expect(b.saisie.value).toBe("Titre en cours");
    const det = b.zone.querySelector<HTMLTextAreaElement>(".saisie-detail")!;
    expect(det.value).toBe("Détail\nen cours");
    expect(det.hidden).toBe(false);
    expect(case_(b.zone, "fa").checked).toBe(true);
    expect(case_(b.zone, "fb").checked).toBe(false);
    expect(b.zone.querySelector(".fronts-lies summary")!.textContent).toBe("Fronts liés (1) : F1");
  });

  it("brouillon_efface_apres_enregistrement", async () => {
    const c = deux();
    const a = monter(c);
    saisir(a.saisie, "Titre en cours");
    expect(brouillon().nouvelle.titre).toBe("Titre en cours");
    clic(a.zone);
    await attendre();
    expect(brouillon().nouvelle).toBeUndefined();
    a.fin();
    expect(monter(c).saisie.value).toBe("");
  });

  it("brouillon_garde_apres_echec", async () => {
    const c = deux();
    const a = monter(c);
    a.api.creerDecision.mockRejectedValueOnce(new ErreurServeur(0, "Serveur injoignable"));
    saisir(a.saisie, "Titre en cours");
    clic(a.zone);
    await attendre();
    a.fin();
    expect(monter(c).saisie.value).toBe("Titre en cours");
  });

  it("brouillon_de_modification", () => {
    const avec = essai({ fronts: deux().fronts, decisions: { d1: dec({ titre: "Ancien", fronts: ["fb"] }) } });
    const a = monter(avec);
    a.zone.querySelector<HTMLButtonElement>("[data-ouvrir='d1']")!.click();
    a.zone.querySelector<HTMLButtonElement>("[data-modifier='d1']")!.click();
    saisir(a.zone.querySelector<HTMLElement>(".edition [name=titre]")!, "Titre changé");
    a.zone.querySelector<HTMLInputElement>(".edition input[value='fa']")!.click();
    a.fin();
    const b = monter(avec);
    expect(b.zone.querySelector<HTMLTextAreaElement>(".edition [name=titre]")!.value).toBe("Titre changé");
    expect(b.zone.querySelector<HTMLInputElement>(".edition input[value='fa']")!.checked).toBe(true);
    expect(b.zone.querySelector<HTMLInputElement>(".edition input[value='fb']")!.checked).toBe(true);
    b.fin();
    const c = monter(essai({ fronts: deux().fronts }));
    expect(c.zone.querySelector(".edition form")).toBeNull();
    expect(brouillon().edition).toBeUndefined();
  });

  it("sans_stockage_le_plan_marche", async () => {
    const lire = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("indisponible"); });
    const ecrire = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("indisponible"); });
    try {
      const { api, saisie, zone } = monter(essai());
      saisir(saisie, "Essai de décision");
      clic(zone);
      await attendre();
      expect(api.creerDecision).toHaveBeenCalledTimes(1);
      expect(saisie.value).toBe("");
      expect(ecrire).toHaveBeenCalled();
    } finally {
      lire.mockRestore();
      ecrire.mockRestore();
    }
  });

  it("brouillon_mal_forme_ignore", async () => {
    localStorage.setItem(CLE_BROUILLON, '{"nouvelle":{"titre":3,"fronts":"F1"},"edition":{"id":5}}');
    const { api, saisie, zone } = monter(deux());
    expect(saisie.value).toBe("");
    expect(zone.querySelector(".edition form")).toBeNull();
    saisir(saisie, "Essai de décision");
    clic(zone);
    await attendre();
    expect(api.creerDecision).toHaveBeenCalledTimes(1);
  });

  it("ouvrir_une_autre_modification_change_le_brouillon", () => {
    const c = essai({ decisions: { d1: dec({ titre: "Un" }), d2: dec({ titre: "Deux" }) } });
    const { zone } = monter(c);
    for (const id of ["d1", "d2"]) {
      zone.querySelector<HTMLButtonElement>(`[data-ouvrir='${id}']`)!.click();
      zone.querySelector<HTMLButtonElement>(`[data-modifier='${id}']`)!.click();
    }
    expect(brouillon().edition.id).toBe("d2");
  });

  it("entree_dans_la_date_n_enregistre_pas", async () => {
    const { zone, api } = monter(essai({ decisions: { a: dec({}) } }));
    zone.querySelector<HTMLButtonElement>("[data-ouvrir='a']")!.click();
    zone.querySelector<HTMLButtonElement>("[data-modifier='a']")!.click();
    const ev = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    zone.querySelector<HTMLInputElement>(".edition input[name=date]")!.dispatchEvent(ev);
    await attendre();
    expect(ev.defaultPrevented).toBe(true);
    expect(api.ecrireDocument).not.toHaveBeenCalled();
    const nl = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    zone.querySelector<HTMLTextAreaElement>(".edition [name=detail]")!.dispatchEvent(nl);
    expect(nl.defaultPrevented).toBe(false);
  });
});
