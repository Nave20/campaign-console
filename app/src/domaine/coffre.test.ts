import { describe, expect, it } from "vitest";
import { colonnesTeintes, echeance, mouvementsDe, nombre, releve, texteAvance } from "./coffre";
import { coffre } from "./essai";
import type { MouvementCoffre, PaiementCoffre } from "../types";

const mvt = (m: Partial<MouvementCoffre>): MouvementCoffre => ({
  id: "m-1", date: "2019-04-20", reserve: "tass", sens: "retrait", quantite: 10, texte: "dépense", teinte: "", objet: "", confie: "", apres: 0, ...m,
});
const paiement = (p: Partial<PaiementCoffre>): PaiementCoffre => ({ libelle: "Paiement d'essai", montant: 5, rythme: "mois", jusquau: "2019-04-27", clos: false, ...p });

describe("nombre", () => {
  it("sépare les milliers par une espace insécable", () => {
    expect(nombre(123456)).toBe("123 456");
    expect(nombre(0)).toBe("0");
  });
});

describe("colonnesTeintes", () => {
  it("garde l'ordre des familles et trie par quantité", () => {
    const c = coffre({
      familles: ["Famille B", "Famille A"],
      teintes: {
        a: { nom: "Zeta", famille: "Famille A", coef: 2, scellee: false, quantite: 3 },
        b: { nom: "Alpha", famille: "Famille A", coef: 5, scellee: false, quantite: 3 },
        c: { nom: "Mu", famille: "Famille A", coef: 1, scellee: false, quantite: 9 },
        d: { nom: "Nu", famille: "Famille B", coef: 4, scellee: false, quantite: 1 },
      },
    });
    const cols = colonnesTeintes(c);
    expect(cols.map((x) => x.famille)).toEqual(["Famille B", "Famille A"]);
    expect(cols[1].teintes.map(([id]) => id)).toEqual(["c", "b", "a"]);
    expect(cols[1]).toMatchObject({ coefMin: 1, coefMax: 5, unites: 15, valeur: 9 * 1 + 3 * 5 + 3 * 2 });
  });
  it("garde une famille vide", () => {
    const cols = colonnesTeintes(coffre({ familles: ["Famille A", "Vide"], teintes: {} }));
    expect(cols).toHaveLength(2);
    expect(cols[1]).toMatchObject({ famille: "Vide", unites: 0, valeur: 0, teintes: [] });
  });
});

describe("mouvementsDe", () => {
  it("filtre la réserve, du dernier saisi au premier", () => {
    const c = coffre({ mouvements: [mvt({ id: "1", date: "2019-04-02" }), mvt({ id: "2", reserve: "artefacts" }), mvt({ id: "3", date: "2019-04-09" })] });
    expect(mouvementsDe(c, "tass").map((m) => m.id)).toEqual(["3", "1"]);
  });
  it("suit l'ordre de saisie, pas la date : un mouvement antidaté saisi en dernier vient en tête", () => {
    const c = coffre({ mouvements: [mvt({ id: "1", date: "2019-04-10" }), mvt({ id: "2", date: "2019-04-05" })] });
    expect(mouvementsDe(c, "tass").map((m) => m.id)).toEqual(["2", "1"]);
  });
});

describe("echeance", () => {
  it("compte les jours", () => {
    expect(echeance(paiement({ jusquau: "2019-04-27" }), "2019-04-20")).toEqual({ retard: false, texte: "encore 7 jours" });
    expect(echeance(paiement({ jusquau: "2019-04-21" }), "2019-04-20").texte).toBe("encore 1 jour");
    expect(echeance(paiement({ jusquau: "2019-04-20" }), "2019-04-20")).toEqual({ retard: false, texte: "dernier jour payé" });
    expect(echeance(paiement({ jusquau: "2019-04-18" }), "2019-04-20")).toEqual({ retard: true, texte: "à renouveler depuis 2 jours" });
    expect(echeance(paiement({ jusquau: "2019-04-19" }), "2019-04-20").texte).toBe("à renouveler depuis 1 jour");
  });
  it("un paiement unique n'est jamais en retard", () => {
    expect(echeance(paiement({ rythme: "fois", jusquau: "2019-01-01" }), "2019-04-20")).toEqual({ retard: false, texte: "payé une fois" });
  });
});

describe("texteAvance", () => {
  it("couvre les quatre cas", () => {
    expect(texteAvance({ mois: 13.7, etat: "aise", cas: "normal" })).toEqual({ etat: "À l'aise", phrase: "13 mois d'avance", cases: 12 });
    expect(texteAvance({ mois: 1.4, etat: "sec", cas: "normal" })).toEqual({ etat: "À sec", phrase: "1 mois d'avance", cases: 1 });
    expect(texteAvance({ mois: 4, etat: "serre", cas: "normal" }).etat).toBe("Serré");
    expect(texteAvance({ mois: null, etat: null, cas: "sans_charge" })).toEqual({ etat: "", phrase: "Aucune charge régulière", cases: 0 });
    expect(texteAvance({ mois: null, etat: "aise", cas: "couvert" })).toEqual({ etat: "À l'aise", phrase: "Les entrées couvrent les charges", cases: 12 });
    expect(texteAvance({ mois: null, etat: "vide", cas: "couvert" }).etat).toBe("Vide");
  });
  it("plafonne à 12 cases", () => {
    expect(texteAvance({ mois: 40, etat: "aise", cas: "normal" }).cases).toBe(12);
  });
});

describe("releve", () => {
  const base = () => coffre({
    tass: { depart: 1234, depart_date: "2019-04-01", solde: 1234 }, artefacts: { depart: 380, reste: 380 },
    teinte_unites: 5,
  });
  it("donne le titre et les soldes arrondis", () => {
    const l = releve(base(), "2019-04-21").split("\n");
    expect(l[0]).toBe("**Relevé du coffre, 21 avril 2019.** *Le greffier du Conseil.*");
    expect(l[1]).toBe("En caisse : environ 1 200 tass.");
    expect(l[2]).toBe("Réserve d'artefacts : environ 400 tass de valeur.");
    expect(l[3]).toBe("Tass teinté : 5 unités en 1 teinte.");
    expect(l).toHaveLength(4);
  });
  it("liste les lignes actives du mois, sans avance ni état", () => {
    const c = { ...base(), avance: { mois: 2, etat: "sec" as const, cas: "normal" as const }, lignes: {
      a: { nom: "Loyer d'essai", montant: 1500, sens: "sort" as const, active: true },
      c: { nom: "Ancienne", montant: 7, sens: "sort" as const, active: false },
    } };
    const t = releve(c, "2019-04-21");
    expect(t).toContain("Chaque mois : 1 500 tass : Loyer d'essai ; aucune recette.");
    expect(t).not.toContain("Ancienne");
    expect(t).not.toMatch(/avance|sec/);
    const avecRecette = { ...c, lignes: { ...c.lignes, b: { nom: "Rente d'essai", montant: 80, sens: "entre" as const, active: true } } };
    expect(releve(avecRecette, "2019-04-21")).toContain("Chaque mois : 1 500 tass : Loyer d'essai ; 80 tass : Rente d'essai.");
  });
  it("omet « Chaque mois » sans ligne active et « Dernières sorties » sans retrait", () => {
    const t = releve(base(), "2019-04-21");
    expect(t).not.toContain("Chaque mois");
    expect(t).not.toContain("Dernières sorties");
  });
  it("cite les trois derniers retraits de tass, du plus ancien au plus récent", () => {
    const c = { ...base(), mouvements: [
      mvt({ id: "1", quantite: 11, texte: "premier", date: "2019-04-02" }),
      mvt({ id: "2", quantite: 22, texte: "deuxième", date: "2019-04-05" }),
      mvt({ id: "3", quantite: 33, texte: "troisième", date: "2019-04-09" }),
      mvt({ id: "4", quantite: 44, texte: "quatrième", date: "2019-04-15" }),
      mvt({ id: "5", sens: "ajout", quantite: 55, texte: "entrée", date: "2019-04-16" }),
      mvt({ id: "6", reserve: "artefacts", quantite: 66, texte: "objet", date: "2019-04-17" }),
    ] };
    const t = releve(c, "2019-04-21");
    expect(t).toContain("Dernières sorties : 22 : deuxième (5 avril), 33 : troisième (9 avril), 44 : quatrième (15 avril).");
    expect(t).not.toContain("premier");
  });
  it("les dernières sorties suivent l'ordre de saisie, même antidatées", () => {
    const c = { ...base(), mouvements: [
      mvt({ id: "1", quantite: 11, texte: "premier", date: "2019-04-10" }),
      mvt({ id: "2", quantite: 22, texte: "oublié", date: "2019-04-03" }),
    ] };
    expect(releve(c, "2019-04-21")).toContain("Dernières sorties : 11 : premier (10 avril), 22 : oublié (3 avril).");
  });
});
