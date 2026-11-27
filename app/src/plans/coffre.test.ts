import { afterEach, describe, expect, it, vi } from "vitest";
import { ErreurServeur, type Api } from "../api";
import { releve } from "../domaine/coffre";
import { campagne, coffre } from "../domaine/essai";
import { Magasin } from "../magasin";
import { PLANS } from "../plans";
import type { Campagne, Coffre, MouvementCoffre } from "../types";
import { ouvrirCoffre } from "./coffre";

const DATE = "2019-04-21";

function monter(k: Coffre | null, version = 1) {
  const m = new Magasin();
  m.appliquer(campagne({ date_jeu: DATE, version, coffre: k }));
  const zone = document.createElement("div");
  document.body.replaceChildren(zone);
  const fin = ouvrirCoffre(zone, m, {} as unknown as Api);
  return { m, zone, fin };
}

const texte = (el: Element) => el.textContent!.replace(/\s+/g, " ");
const reserve = (zone: HTMLElement, r: string) => zone.querySelector<HTMLButtonElement>(`[data-reserve="${r}"]`)!;

function mvt(p: Partial<MouvementCoffre>): MouvementCoffre {
  return { id: "m1", date: DATE, reserve: "tass", sens: "retrait", quantite: 100, texte: "Achat d'essai", teinte: "", objet: "", confie: "", apres: 900, ...p };
}

describe("plan Coffre", () => {
  it("sans coffre, le plan le dit", () => {
    const { zone } = monter(null);
    expect(texte(zone)).toContain("Le coffre n'est pas encore rempli");
    expect(zone.querySelector("[data-reserve]")).toBeNull();
  });

  it("les trois réserves sont visibles à l'ouverture", () => {
    const { zone } = monter(coffre());
    const r = [...zone.querySelectorAll<HTMLElement>("[data-reserve]")];
    expect(r.map((b) => b.dataset.reserve)).toEqual(["tass", "artefacts", "teinte"]);
    expect(reserve(zone, "tass").getAttribute("aria-pressed")).toBe("true");
    expect(reserve(zone, "teinte").getAttribute("aria-pressed")).toBe("false");
    expect(texte(zone)).toContain("1 000");
    expect(zone.querySelector("[data-releve]")).not.toBeNull();
  });

  it("un clic sur une réserve change le détail", () => {
    const { zone } = monter(coffre({ mouvements: [mvt({})] }));
    expect(zone.querySelector(".cof-mouvements")).not.toBeNull();
    reserve(zone, "teinte").focus();
    reserve(zone, "teinte").click();
    expect(zone.querySelectorAll(".cof-famille").length).toBe(2);
    expect(zone.querySelector(".cof-mouvements")).toBeNull();
    expect(reserve(zone, "teinte").getAttribute("aria-pressed")).toBe("true");
    expect(document.activeElement).toBe(reserve(zone, "teinte"));
  });

  it("le tass pur liste mouvements, paiements en cours et lignes du mois, dans cet ordre", () => {
    const { zone } = monter(coffre({
      mouvements: [mvt({ id: "a", date: "2019-04-05", texte: "Premier achat", apres: 900 }), mvt({ id: "b", date: "2019-04-10", texte: "Second achat", apres: 800 })],
      paiements: { p1: { libelle: "Paiement d'essai", montant: 50, rythme: "semaine", jusquau: "2019-04-28", clos: false } },
      lignes: { l1: { nom: "Ligne d'essai", montant: 300, sens: "sort", active: true } },
    }));
    const t = texte(zone.querySelector(".cof-detail")!);
    const i = ["Coffre de départ", "Premier achat", "Second achat", "Paiements en cours", "Paiement d'essai", "Lignes du mois", "Ligne d'essai"].map((s) => t.indexOf(s));
    expect(i.every((x) => x >= 0)).toBe(true);
    expect([...i].sort((a, b) => a - b)).toEqual(i);
    expect(t).toContain("− 100");
    expect(t).toContain("encore 7 jours");
  });

  it("un mouvement antidaté saisi en dernier : le solde après se lit dans l'ordre de saisie", () => {
    const { zone } = monter(coffre({
      tass: { depart: 1000, depart_date: "2019-04-01", solde: 700 },
      mouvements: [
        mvt({ id: "a", date: "2019-04-10", texte: "Saisi d'abord", quantite: 100, apres: 900 }),
        mvt({ id: "b", date: "2019-04-05", texte: "Antidaté", quantite: 200, apres: 700 }),
      ],
    }));
    const lignes = [...zone.querySelectorAll<HTMLTableRowElement>(".cof-mouvements tbody tr")];
    expect(lignes.map((tr) => texte(tr.cells[1]).trim())).toEqual(["Coffre de départ", "Saisi d'abord", "Antidaté"]);
    expect(lignes.map((tr) => texte(tr.cells[3]).trim())).toEqual(["1 000", "900", "700"]);
  });

  it("artefacts et teintes : le dernier saisi en tête, même antidaté", () => {
    const { zone } = monter(coffre({
      mouvements: [
        mvt({ id: "a", reserve: "artefacts", date: "2019-04-10", texte: "Objet saisi d'abord", quantite: 10, apres: 390 }),
        mvt({ id: "b", reserve: "artefacts", date: "2019-04-05", texte: "Objet antidaté", quantite: 10, apres: 380 }),
      ],
    }));
    reserve(zone, "artefacts").click();
    const t = texte(zone.querySelector(".cof-detail")!);
    expect(t.indexOf("Objet antidaté")).toBeGreaterThanOrEqual(0);
    expect(t.indexOf("Objet antidaté")).toBeLessThan(t.indexOf("Objet saisi d'abord"));
  });

  it("listes vides", () => {
    const { zone } = monter(coffre());
    const t = texte(zone);
    expect(t).toContain("Aucun mouvement");
    expect(t).toContain("Aucun paiement en cours");
    expect(t).toContain("Aucune ligne du mois");
  });

  it("un paiement clos n'apparaît pas", () => {
    const { zone } = monter(coffre({
      paiements: {
        p1: { libelle: "Paiement ouvert", montant: 50, rythme: "mois", jusquau: "2019-05-01", clos: false },
        p2: { libelle: "Paiement fermé", montant: 50, rythme: "mois", jusquau: "2019-05-01", clos: true },
      },
    }));
    expect(texte(zone)).toContain("Paiement ouvert");
    expect(texte(zone)).not.toContain("Paiement fermé");
  });

  it("une échéance dépassée porte la pastille et son texte", () => {
    const { zone } = monter(coffre({
      paiements: { p1: { libelle: "Paiement en retard", montant: 50, rythme: "semaine", jusquau: "2019-04-19", clos: false } },
    }));
    const ligne = [...zone.querySelectorAll("tr")].find((tr) => tr.textContent!.includes("Paiement en retard"))!;
    expect(ligne.querySelector(".cof-hachure")).not.toBeNull();
    expect(texte(ligne)).toContain("à renouveler depuis 2 jours");
  });

  it("une teinte scellée est marquée et la légende apparaît", () => {
    const sans = monter(coffre());
    reserve(sans.zone, "teinte").click();
    expect(sans.zone.querySelector(".cof-legende-scellee")).toBeNull();
    const { zone } = monter(coffre({
      teintes: {
        "t-a": { nom: "Teinte calme", famille: "Famille A", coef: 2, scellee: false, quantite: 5 },
        "t-b": { nom: "Teinte close", famille: "Famille B", coef: 9, scellee: true, quantite: 1 },
      },
    }));
    reserve(zone, "teinte").click();
    const li = [...zone.querySelectorAll(".cof-famille li")].find((l) => l.textContent!.includes("Teinte close"))!;
    expect(li.classList.contains("cof-scellee")).toBe(true);
    expect(texte(li)).toContain("scellée");
    expect(zone.querySelector(".cof-legende-scellee")).not.toBeNull();
    expect(texte(zone)).toContain("une unité vaut 9 tass");
    const d = zone.querySelector("details")!;
    expect(d.open).toBe(false);
    expect(texte(d.querySelector("summary")!)).toContain("Derniers mouvements");
  });

  it("le texte du serveur est échappé", () => {
    const { zone } = monter(coffre({ mouvements: [mvt({ texte: "<img src=x onerror=1>" })] }));
    expect(zone.querySelector("img")).toBeNull();
    expect(texte(zone)).toContain("<img src=x onerror=1>");
  });

  it("la réserve choisie survit à une mise à jour du serveur", () => {
    const k = coffre({ mouvements: [mvt({ reserve: "artefacts", objet: "Objet d'essai", confie: "Quelqu'un", quantite: 50, apres: 350 })] });
    const { m, zone } = monter(k);
    reserve(zone, "artefacts").click();
    expect(texte(zone)).toContain("Objet d'essai");
    m.appliquer(campagne({ date_jeu: DATE, version: 2, coffre: { ...k, artefacts: { depart: 400, reste: 300 } } }) as Campagne);
    expect(reserve(zone, "artefacts").getAttribute("aria-pressed")).toBe("true");
    expect(texte(zone)).toContain("Il reste 300 sur 400");
  });

  it("sans charge régulière, pas de jauge d'avance", () => {
    const sans = monter(coffre());
    expect(sans.zone.querySelectorAll(".cof-cases i").length).toBe(0);
    expect(texte(sans.zone)).toContain("Aucune charge régulière");
    const { zone } = monter(coffre({ avance: { mois: 4, etat: "serre", cas: "normal" }, mois: { entre: 0, sort: 200 } }));
    const cases = [...zone.querySelectorAll(".cof-cases i")];
    expect(cases.length).toBe(12);
    expect(cases.filter((c) => c.classList.contains("cof-allumee")).length).toBe(4);
    expect(texte(zone)).toContain("Serré");
    expect(texte(zone)).toContain("− 200");
  });

  it("le plan Coffre est le neuvième et s'ouvre", () => {
    expect(PLANS[8].id).toBe("coffre");
    expect(PLANS[8].ouvrir).toBeDefined();
    expect(PLANS[8].arrive).toBeUndefined();
  });
});

// ---------- gestes ----------

type ApiFactice = Record<"mouvementCoffre" | "creerTeinte" | "modifierTeinte" | "ecrireLigne" | "supprimerLigne" | "ecrirePaiement", ReturnType<typeof vi.fn>>;

function apiFactice(): ApiFactice {
  const f = () => vi.fn(async () => campagne({ date_jeu: DATE, version: 2, coffre: coffre() }) as Campagne);
  return { mouvementCoffre: f(), creerTeinte: f(), modifierTeinte: f(), ecrireLigne: f(), supprimerLigne: f(), ecrirePaiement: f() };
}

function monterAvec(k: Coffre, api: ApiFactice = apiFactice()) {
  const m = new Magasin();
  m.appliquer(campagne({ date_jeu: DATE, version: 1, coffre: k }));
  const zone = document.createElement("div");
  document.body.replaceChildren(zone);
  const fin = ouvrirCoffre(zone, m, api as unknown as Api);
  return { m, zone, fin, api };
}

const attendre = () => new Promise((r) => setTimeout(r, 0));
const bouton = (zone: HTMLElement, t: string) => [...zone.querySelectorAll<HTMLButtonElement>("button")].find((b) => texte(b).trim().startsWith(t))!;
const geste = (zone: HTMLElement, s: "ajout" | "retrait") => zone.querySelector<HTMLButtonElement>(`[data-geste="${s}"]`)!;
const champ = <T extends HTMLElement = HTMLInputElement>(zone: HTMLElement, k: string) => zone.querySelector<T>(`.cof-form [data-champ="${k}"]`);
function saisir(el: HTMLInputElement | HTMLSelectElement | null, v: string | boolean) {
  if (typeof v === "boolean") (el as HTMLInputElement).checked = v;
  else el!.value = v;
  el!.dispatchEvent(new Event("input", { bubbles: true }));
  el!.dispatchEvent(new Event("change", { bubbles: true }));
}
const alerte = (zone: HTMLElement) => zone.querySelector("[role=alert]")!.textContent!;

const PAIEMENT = { libelle: "Paiement d'essai", montant: 50, rythme: "semaine" as const, jusquau: "2019-04-28", clos: false };
const LIGNE = { nom: "Ligne d'essai", montant: 300, sens: "sort" as const, active: true };

describe("plan Coffre, gestes", () => {
  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
  });

  it("retirer du tass envoie le mouvement", async () => {
    const { zone, api } = monterAvec(coffre());
    expect(geste(zone, "ajout")).not.toBeNull();
    geste(zone, "retrait").click();
    expect(zone.querySelectorAll(".cof-form").length).toBe(1);
    expect(champ(zone, "date")!.value).toBe(DATE);
    expect(champ(zone, "objet")).toBeNull();
    saisir(champ(zone, "quantite"), "300");
    saisir(champ(zone, "texte"), "Essai");
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.mouvementCoffre).toHaveBeenCalledWith({ reserve: "tass", sens: "retrait", quantite: 300, texte: "Essai", date: DATE });
    expect(zone.querySelector(".cof-form")).toBeNull();
  });

  it("un seul formulaire ouvert à la fois", () => {
    const { zone } = monterAvec(coffre());
    geste(zone, "retrait").click();
    geste(zone, "ajout").click();
    expect(zone.querySelectorAll(".cof-form").length).toBe(1);
    expect(geste(zone, "ajout").getAttribute("aria-expanded")).toBe("true");
    expect(geste(zone, "retrait").getAttribute("aria-expanded")).toBe("false");
  });

  it("sortir un artefact envoie objet et confié à", async () => {
    const { zone, api } = monterAvec(coffre());
    reserve(zone, "artefacts").click();
    geste(zone, "ajout").click();
    expect(champ(zone, "confie")).toBeNull();
    geste(zone, "retrait").click();
    saisir(champ(zone, "objet"), "Objet d'essai");
    saisir(champ(zone, "quantite"), "50");
    saisir(champ(zone, "confie"), "Quelqu'un");
    saisir(champ(zone, "texte"), "Prêt");
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.mouvementCoffre).toHaveBeenCalledWith({
      reserve: "artefacts", sens: "retrait", objet: "Objet d'essai", quantite: 50, confie: "Quelqu'un", texte: "Prêt", date: DATE,
    });
  });

  it("ajouter à une teinte envoie son identifiant", async () => {
    const { zone, api } = monterAvec(coffre());
    reserve(zone, "teinte").click();
    geste(zone, "ajout").click();
    expect(champ<HTMLSelectElement>(zone, "teinte")!.value).toBe("t-aaaaaa");
    saisir(champ(zone, "quantite"), "3");
    saisir(champ(zone, "texte"), "Essai");
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.mouvementCoffre).toHaveBeenCalledWith({ reserve: "teinte", sens: "ajout", teinte: "t-aaaaaa", quantite: 3, texte: "Essai", date: DATE });
  });

  it("nouvelle teinte appelle creerTeinte, et n'existe pas en retrait", async () => {
    const { zone, api } = monterAvec(coffre());
    reserve(zone, "teinte").click();
    geste(zone, "retrait").click();
    const options = [...champ<HTMLSelectElement>(zone, "teinte")!.options].map((o) => o.textContent!);
    expect(options.some((o) => o.includes("Nouvelle teinte"))).toBe(false);
    geste(zone, "ajout").click();
    saisir(champ<HTMLSelectElement>(zone, "teinte"), "__nouvelle");
    expect(champ(zone, "date")).toBeNull();
    saisir(champ(zone, "nom"), "Teinte neuve");
    saisir(champ<HTMLSelectElement>(zone, "famille"), "Famille B");
    saisir(champ(zone, "coef"), "4");
    saisir(champ(zone, "scellee"), true);
    saisir(champ(zone, "quantite"), "2");
    saisir(champ(zone, "texte"), "Trouvée");
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.creerTeinte).toHaveBeenCalledWith({ nom: "Teinte neuve", famille: "Famille B", coef: 4, scellee: true, quantite: 2, texte: "Trouvée" });
    expect(api.mouvementCoffre).not.toHaveBeenCalled();
  });

  it("deux clics n'envoient qu'un mouvement", async () => {
    const api = apiFactice();
    api.mouvementCoffre = vi.fn(() => new Promise<Campagne>(() => {}));
    const { m, zone } = monterAvec(coffre(), api);
    geste(zone, "ajout").click();
    saisir(champ(zone, "quantite"), "10");
    bouton(zone, "Enregistrer").click();
    (document.activeElement as HTMLElement | null)?.blur();
    m.appliquer(campagne({ date_jeu: DATE, version: 2, coffre: coffre() }) as Campagne);
    expect(champ(zone, "quantite")!.value).toBe("10");
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.mouvementCoffre).toHaveBeenCalledTimes(1);
    expect(bouton(zone, "Enregistrer").disabled).toBe(true);
  });

  it("un refus du serveur s'affiche et ne ferme pas le formulaire", async () => {
    const api = apiFactice();
    api.mouvementCoffre = vi.fn(async () => { throw new ErreurServeur(400, "quantite : il ne reste que 1000"); });
    const { zone } = monterAvec(coffre(), api);
    geste(zone, "retrait").click();
    saisir(champ(zone, "quantite"), "3000");
    saisir(champ(zone, "texte"), "Trop");
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(alerte(zone)).toContain("quantite : il ne reste que 1000");
    expect(zone.querySelector(".cof-form")).not.toBeNull();
    expect(champ(zone, "quantite")!.value).toBe("3000");
    expect(champ(zone, "texte")!.value).toBe("Trop");
    expect(bouton(zone, "Enregistrer").disabled).toBe(false);
  });

  it("après un refus, le focus reste dans le formulaire, sur le champ refusé, et le refus s'y lit", async () => {
    const api = apiFactice();
    api.mouvementCoffre = vi.fn(async () => { throw new ErreurServeur(400, "quantite : il ne reste que 1000"); });
    const { zone } = monterAvec(coffre(), api);
    geste(zone, "retrait").click();
    saisir(champ(zone, "quantite"), "3000");
    const b = bouton(zone, "Enregistrer");
    b.focus();
    b.click();
    await attendre();
    const form = zone.querySelector(".cof-form")!;
    expect(document.activeElement).toBe(champ(zone, "quantite"));
    const msg = form.querySelector<HTMLElement>(".cof-refus")!;
    expect(msg.textContent).toContain("quantite : il ne reste que 1000");
    expect(champ(zone, "quantite")!.getAttribute("aria-describedby")).toBe(msg.id);
    expect(bouton(zone, "Enregistrer").getAttribute("aria-describedby")).toBe(msg.id);
    expect(alerte(zone)).toContain("quantite : il ne reste que 1000");
  });

  it("après un refus sans champ nommé, le focus va sur Enregistrer et y reste après un redessin", async () => {
    const api = apiFactice();
    api.mouvementCoffre = vi.fn(async () => { throw new ErreurServeur(500, "Erreur du serveur"); });
    const { m, zone } = monterAvec(coffre(), api);
    geste(zone, "retrait").click();
    saisir(champ(zone, "quantite"), "10");
    const b = bouton(zone, "Enregistrer");
    b.focus();
    b.click();
    await attendre();
    expect(document.activeElement).toBe(bouton(zone, "Enregistrer"));
    m.appliquer(campagne({ date_jeu: DATE, version: 2, coffre: coffre() }) as Campagne);
    expect(document.activeElement).toBe(bouton(zone, "Enregistrer"));
    expect(zone.querySelector(".cof-form .cof-refus")!.textContent).toContain("Erreur du serveur");
  });

  it("l'alerte du haut n'est réécrite que si son texte change", async () => {
    const api = apiFactice();
    api.mouvementCoffre = vi.fn(async () => { throw new ErreurServeur(400, "quantite : refus d'essai"); });
    const { m, zone } = monterAvec(coffre(), api);
    geste(zone, "retrait").click();
    saisir(champ(zone, "quantite"), "10");
    bouton(zone, "Enregistrer").click();
    await attendre();
    const el = zone.querySelector("[role=alert]")!;
    const releves: MutationRecord[] = [];
    const obs = new MutationObserver((r) => releves.push(...r));
    obs.observe(el, { childList: true, characterData: true, subtree: true });
    (document.activeElement as HTMLElement | null)?.blur();
    m.appliquer(campagne({ date_jeu: DATE, version: 2, coffre: coffre() }) as Campagne);
    await attendre();
    releves.push(...obs.takeRecords());
    obs.disconnect();
    expect(el.textContent).toContain("quantite : refus d'essai");
    expect(releves).toHaveLength(0);
  });

  it("Échap referme le formulaire et rend le focus", () => {
    const { zone } = monterAvec(coffre());
    geste(zone, "retrait").click();
    const q = champ(zone, "quantite")!;
    expect(document.activeElement).toBe(q);
    const ev = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    q.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(zone.querySelector(".cof-form")).toBeNull();
    expect(document.activeElement).toBe(geste(zone, "retrait"));
    geste(zone, "ajout").click();
    bouton(zone, "Annuler").click();
    expect(zone.querySelector(".cof-form")).toBeNull();
    expect(document.activeElement).toBe(geste(zone, "ajout"));
  });

  it("le brouillon survit à une mise à jour du serveur", () => {
    const { m, zone } = monterAvec(coffre());
    geste(zone, "retrait").click();
    saisir(champ(zone, "quantite"), "300");
    saisir(champ(zone, "texte"), "Essai");
    (document.activeElement as HTMLElement).blur();
    m.appliquer(campagne({ date_jeu: DATE, version: 2, coffre: coffre({ tass: { depart: 1000, depart_date: "2019-04-01", solde: 876 } }) }) as Campagne);
    // Le chiffre défile (niveau complet) : sa valeur finale est déjà dans aria-label.
    expect(reserve(zone, "tass").querySelector(".cof-valeur")!.getAttribute("aria-label")).toBe("876");
    expect(champ(zone, "quantite")!.value).toBe("300");
    expect(champ(zone, "texte")!.value).toBe("Essai");
  });

  it("modifier une teinte n'envoie pas de quantité", async () => {
    const { zone, api } = monterAvec(coffre());
    reserve(zone, "teinte").click();
    expect(zone.querySelector("[data-modifier-teinte]")).toBeNull();
    bouton(zone, "Modifier les teintes").click();
    expect(bouton(zone, "Modifier les teintes").getAttribute("aria-pressed")).toBe("true");
    zone.querySelector<HTMLButtonElement>(`[data-modifier-teinte="t-aaaaaa"]`)!.click();
    expect(champ(zone, "quantite")).toBeNull();
    expect(champ(zone, "nom")!.value).toBe("Teinte d'essai");
    saisir(champ(zone, "nom"), "Teinte renommée");
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.modifierTeinte).toHaveBeenCalledWith("t-aaaaaa", { nom: "Teinte renommée", famille: "Famille A", coef: 2, scellee: false });
  });

  it("clore un paiement demande deux clics", async () => {
    const { zone, api } = monterAvec(coffre({ paiements: { p1: PAIEMENT } }));
    zone.querySelector<HTMLButtonElement>(`[data-clore="p1"]`)!.click();
    expect(api.ecrirePaiement).not.toHaveBeenCalled();
    const b = zone.querySelector<HTMLButtonElement>(`[data-clore="p1"]`)!;
    expect(texte(b)).toContain("Confirmer la clôture");
    b.click();
    await attendre();
    expect(api.ecrirePaiement).toHaveBeenCalledWith("p1", { ...PAIEMENT, clos: true });
  });

  it("après la clôture d'un paiement, le focus va sur « Ajouter un paiement »", async () => {
    const { zone } = monterAvec(coffre({ paiements: { p1: PAIEMENT } }));
    zone.querySelector<HTMLButtonElement>(`[data-clore="p1"]`)!.click();
    const b = zone.querySelector<HTMLButtonElement>(`[data-clore="p1"]`)!;
    b.focus();
    b.click();
    await attendre();
    expect(zone.querySelector(`[data-clore="p1"]`)).toBeNull();
    expect(document.activeElement).toBe(zone.querySelector("[data-ajout-paiement]"));
  });

  it("après la suppression d'une ligne du mois, le focus va sur « Ajouter une ligne du mois »", async () => {
    const { zone } = monterAvec(coffre({ lignes: { l1: LIGNE } }));
    zone.querySelector<HTMLButtonElement>(`[data-supprimer-ligne="l1"]`)!.click();
    const b = zone.querySelector<HTMLButtonElement>(`[data-supprimer-ligne="l1"]`)!;
    b.focus();
    b.click();
    await attendre();
    expect(zone.querySelector(`[data-supprimer-ligne="l1"]`)).toBeNull();
    expect(document.activeElement).toBe(zone.querySelector("[data-ajout-ligne]"));
  });

  it("repousser envoie le paiement complet avec la nouvelle date", async () => {
    const { zone, api } = monterAvec(coffre({ paiements: { p1: PAIEMENT } }));
    zone.querySelector<HTMLButtonElement>(`[data-repousser="p1"]`)!.click();
    expect(champ(zone, "jusquau")!.value).toBe("2019-04-28");
    saisir(champ(zone, "jusquau"), "2019-05-05");
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.ecrirePaiement).toHaveBeenCalledWith("p1", { ...PAIEMENT, jusquau: "2019-05-05" });
  });

  it("ajouter un paiement envoie un paiement ouvert", async () => {
    const { zone, api } = monterAvec(coffre());
    bouton(zone, "Ajouter un paiement").click();
    expect(champ(zone, "jusquau")!.value).toBe(DATE);
    saisir(champ(zone, "libelle"), "Paiement neuf");
    saisir(champ(zone, "montant"), "20");
    saisir(champ<HTMLSelectElement>(zone, "rythme"), "mois");
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.ecrirePaiement).toHaveBeenCalledWith(null, { libelle: "Paiement neuf", montant: 20, rythme: "mois", jusquau: DATE, clos: false });
  });

  it("décocher une ligne du mois envoie active: false", async () => {
    const { zone, api } = monterAvec(coffre({ lignes: { l1: LIGNE } }));
    const c = zone.querySelector<HTMLInputElement>(`[data-active-ligne="l1"]`)!;
    expect(c.checked).toBe(true);
    c.checked = false;
    c.dispatchEvent(new Event("change", { bubbles: true }));
    await attendre();
    expect(api.ecrireLigne).toHaveBeenCalledWith("l1", { ...LIGNE, active: false });
  });

  it("ajouter et supprimer une ligne du mois", async () => {
    const { zone, api } = monterAvec(coffre({ lignes: { l1: LIGNE } }));
    api.ecrireLigne.mockResolvedValue(campagne({ date_jeu: DATE, version: 2, coffre: coffre({ lignes: { l1: LIGNE } }) }) as Campagne);
    bouton(zone, "Ajouter une ligne du mois").click();
    saisir(champ(zone, "nom"), "Ligne neuve");
    saisir(champ(zone, "montant"), "40");
    saisir(champ<HTMLSelectElement>(zone, "sens"), "entre");
    bouton(zone, "Enregistrer").click();
    await attendre();
    expect(api.ecrireLigne).toHaveBeenCalledWith(null, { nom: "Ligne neuve", montant: 40, sens: "entre", active: true });
    zone.querySelector<HTMLButtonElement>(`[data-supprimer-ligne="l1"]`)!.click();
    expect(api.supprimerLigne).not.toHaveBeenCalled();
    const b = zone.querySelector<HTMLButtonElement>(`[data-supprimer-ligne="l1"]`)!;
    expect(texte(b)).toContain("Confirmer la suppression");
    b.click();
    await attendre();
    expect(api.supprimerLigne).toHaveBeenCalledWith("l1");
  });

  it("le relevé est copié et le bouton dit Copié", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const k = coffre();
    const { zone } = monterAvec(k);
    const b = zone.querySelector<HTMLButtonElement>("[data-releve]")!;
    b.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(writeText).toHaveBeenCalledWith(releve(k, DATE));
    expect(b.textContent).toBe("Copié");
    await vi.advanceTimersByTimeAsync(1499);
    expect(b.textContent).toBe("Copié");
    await vi.advanceTimersByTimeAsync(1);
    expect(b.textContent).toBe("Relevé pour les joueurs");
  });

  it("sans presse-papiers, le relevé s'affiche à copier", async () => {
    const k = coffre();
    const { zone } = monterAvec(k);
    zone.querySelector<HTMLButtonElement>("[data-releve]")!.click();
    await attendre();
    const t = zone.querySelector<HTMLTextAreaElement>("textarea")!;
    expect(t.readOnly).toBe(true);
    expect(t.value).toBe(releve(k, DATE));
    expect(document.activeElement).toBe(t);
    expect(t.selectionEnd - t.selectionStart).toBe(t.value.length);
  });

  it("une erreur du magasin s'affiche dans l'alerte", () => {
    const { m, zone } = monterAvec(coffre());
    expect(alerte(zone)).toBe("");
    m.erreur = "Serveur injoignable";
    m.appliquerNotesVault(42);
    expect(alerte(zone)).toBe("Serveur injoignable");
  });

  it("aucun geste sur un mouvement", () => {
    const { zone } = monterAvec(coffre({ mouvements: [mvt({})] }));
    const ligne = [...zone.querySelectorAll(".cof-mouvements tbody tr")].find((tr) => tr.textContent!.includes("Achat d'essai"))!;
    expect(ligne.querySelector("button, input")).toBeNull();
  });
});

// ---------- animations ----------

describe("plan Coffre, animations", () => {
  afterEach(() => {
    delete document.documentElement.dataset.animation;
  });

  const maj = (m: Magasin, k: Coffre, version = 2, date = DATE) => m.appliquer(campagne({ date_jeu: date, version, coffre: k }) as Campagne);
  const marques = (zone: HTMLElement) => zone.querySelectorAll(".cof-nouveau, .eclat, .cof-bat, .cof-apparait").length;
  const AVANCE = { mois: 6, etat: "aise" as const, cas: "normal" as const };

  it("un mouvement venu du serveur marque sa ligne", () => {
    const k = coffre({ mouvements: [mvt({ id: "a" })] });
    const { m, zone } = monter(k);
    maj(m, { ...k, mouvements: [mvt({ id: "b", texte: "Achat suivant", apres: 800 }), mvt({ id: "a" })], tass: { ...k.tass, solde: 800 } });
    const nouveaux = [...zone.querySelectorAll(".cof-nouveau")];
    expect(nouveaux.length).toBe(1);
    expect(texte(nouveaux[0])).toContain("Achat suivant");
  });

  it("un mouvement enregistré depuis le plan marque sa ligne", async () => {
    const api = apiFactice();
    api.mouvementCoffre.mockImplementation(async () => campagne({ date_jeu: DATE, version: 2, coffre: coffre({ mouvements: [mvt({ id: "n" })], tass: { depart: 1000, depart_date: "2019-04-01", solde: 900 } }) }) as Campagne);
    const { zone } = monterAvec(coffre(), api);
    geste(zone, "retrait").click();
    saisir(champ(zone, "quantite"), "100");
    zone.querySelector("form.cof-form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await attendre();
    expect(zone.querySelectorAll(".cof-nouveau").length).toBe(1);
    const chiffre = reserve(zone, "tass").querySelector(".cof-valeur")!;
    expect(chiffre.getAttribute("aria-label")).toBe("900");
    expect(reserve(zone, "tass").querySelector(".cof-chiffre")!.classList.contains("eclat")).toBe(true);
  });

  it("rien n'est marqué au premier rendu", () => {
    const k = coffre({ mouvements: [mvt({})], avance: AVANCE, mois: { entre: 0, sort: 100 },
      paiements: { p1: { ...PAIEMENT, jusquau: "2019-04-01" } } });
    const { zone } = monter(k);
    expect(marques(zone)).toBe(0);
    // Le coffre qui arrive du serveur pour la première fois n'anime rien non plus.
    const vide = monter(null);
    maj(vide.m, k);
    expect(vide.zone.querySelector(".cof-reserves")).not.toBeNull();
    expect(marques(vide.zone)).toBe(0);
  });

  it("un rendu sans changement n'anime rien", () => {
    const k = coffre({ mouvements: [mvt({ id: "a" })] });
    const { m, zone } = monter(k);
    maj(m, { ...k, mouvements: [mvt({ id: "b" }), mvt({ id: "a" })] });
    expect(zone.querySelectorAll(".cof-nouveau").length).toBe(1);
    maj(m, { ...k, mouvements: [mvt({ id: "b" }), mvt({ id: "a" })] }, 3);
    expect(zone.querySelectorAll(".cof-nouveau").length).toBe(0);
  });

  it("le changement d'état fait battre la pastille", () => {
    const k = coffre({ avance: AVANCE, mois: { entre: 0, sort: 100 } });
    const { m, zone } = monter(k);
    expect(zone.querySelector(".cof-pastille.cof-bat")).toBeNull();
    maj(m, { ...k, avance: { mois: 2, etat: "serre", cas: "normal" } });
    expect(zone.querySelector(".cof-pastille")!.classList.contains("cof-bat")).toBe(true);
  });

  it("une échéance dépassée qui apparaît bat", () => {
    const k = coffre({ paiements: { p1: { ...PAIEMENT, jusquau: "2019-04-25" } } });
    const { m, zone } = monter(k);
    expect(zone.querySelector(".cof-hachure")).toBeNull();
    maj(m, k, 2, "2019-04-28");
    expect(zone.querySelector(".cof-hachure")!.classList.contains("cof-bat")).toBe(true);
    maj(m, k, 3, "2019-04-29");
    expect(zone.querySelector(".cof-hachure")!.classList.contains("cof-bat")).toBe(false);
  });

  it("un chiffre qui change pose sa valeur finale et s'éclaire", () => {
    const k = coffre();
    const { m, zone } = monter(k);
    maj(m, { ...k, artefacts: { depart: 400, reste: 250 } });
    const carte = reserve(zone, "artefacts");
    expect(carte.querySelector(".cof-valeur")!.getAttribute("aria-label")).toBe("250");
    expect(carte.querySelector(".cof-chiffre")!.classList.contains("eclat")).toBe(true);
    expect(reserve(zone, "tass").querySelector(".eclat")).toBeNull();
    expect(carte.querySelector<HTMLElement>(".cof-jauge i")!.style.width).toBe("62.5%");
  });

  it("une teinte qui change s'éclaire et son total défile", () => {
    const k = coffre();
    const { m, zone } = monter(k);
    reserve(zone, "teinte").click();
    const t = k.teintes["t-aaaaaa"];
    maj(m, { ...k, teintes: { "t-aaaaaa": { ...t, quantite: 8 } }, teinte_unites: 8 });
    const li = [...zone.querySelectorAll(".cof-famille li")].find((l) => l.textContent!.includes("Teinte d'essai"))!;
    expect(li.classList.contains("eclat")).toBe(true);
    const famille = [...zone.querySelectorAll<HTMLElement>(".cof-famille")].find((f) => f.textContent!.includes("Famille A"))!;
    expect(famille.querySelector(".cof-total b")!.getAttribute("aria-label")).toBe("8");
  });

  it("changer de réserve fait apparaître le détail, ouvrir un formulaire aussi", () => {
    const { zone } = monter(coffre());
    expect(zone.querySelector(".cof-detail")!.classList.contains("cof-apparait")).toBe(false);
    reserve(zone, "artefacts").click();
    expect(zone.querySelector(".cof-detail")!.classList.contains("cof-apparait")).toBe(true);
    geste(zone, "ajout").click();
    expect(zone.querySelector(".cof-detail")!.classList.contains("cof-apparait")).toBe(false);
    expect(zone.querySelector(".cof-form")!.classList.contains("cof-apparait")).toBe(true);
  });

  it("en niveau aucune, aucune classe d'animation n'est posée", () => {
    document.documentElement.dataset.animation = "aucune";
    const k = coffre({ avance: AVANCE, mois: { entre: 0, sort: 100 } });
    const { m, zone } = monter(k);
    reserve(zone, "artefacts").click();
    reserve(zone, "tass").click();
    maj(m, { ...k, mouvements: [mvt({ id: "z" })], tass: { ...k.tass, solde: 900 }, avance: { mois: 2, etat: "serre", cas: "normal" } });
    expect(marques(zone)).toBe(0);
    expect(texte(reserve(zone, "tass"))).toContain("900");
  });
});
