import { describe, expect, it } from "vitest";
import { resumeCarte, resumeDecisions, resumeForces, resumeFronts, resumeReserve } from "./reduits";
import { campagne, carte, direction, front, lieu, presage, unite } from "./essai";

const vide = { u: null, k: null };

describe("resumeFronts", () => {
  it("le front le plus chaud : fait, présage en appui, jauge de chaleur", () => {
    const c = campagne({
      chaleurs: { fa: 60, fb: 30 },
      fronts: { fa: front({ code: "FA", presages: [presage({ t: "Un présage d'essai" })] }), fb: front({ code: "FB" }) },
    });
    const r = resumeFronts({ c, ...vide });
    expect(r.lignes).toEqual(["FA est chaud", "Un présage d'essai"]);
    expect(r.jauge).toEqual({ part: 0.6, teinte: "chaleur" });
  });
  it("la chaleur pleine remplit la jauge", () => {
    const c = campagne({ chaleurs: { fa: 100 }, fronts: { fa: front({ code: "FA" }) } });
    expect(resumeFronts({ c, ...vide }).jauge).toEqual({ part: 1, teinte: "chaleur" });
  });
  it("aucun front actif : pas de jauge", () => {
    expect(resumeFronts({ c: campagne({}), ...vide }).jauge).toBeUndefined();
  });
});

describe("resumeDecisions", () => {
  it("aucune décision", () => {
    const r = resumeDecisions({ c: campagne({}), ...vide });
    expect(r.lignes).toEqual(["Aucune décision"]);
    expect(r.jauge).toBeUndefined();
  });
});

describe("resumeReserve", () => {
  it("disponibles en fait, engagées en appui, nombre d'unités en chiffres", () => {
    const u = { version: 1, date_jeu: "2019-04-20", unites: {
      a: unite({ statut: "disponible" }), b: unite({ statut: "engage", retour: "2019-05-01" }), c: unite({ statut: "engage", retour: "2019-05-01" }),
    } };
    const r = resumeReserve({ c: campagne({}), u, k: null });
    expect(r.lignes).toEqual(["1 unité disponible", "2 engagées"]);
    expect(r.chiffres).toBe("3 unités");
    expect(r.jauge).toBeUndefined();
  });
  it("une unité engagée au retour passé reste engagée sous mission suivie", () => {
    const u = { version: 1, date_jeu: "2019-04-20", unites: { a: unite({ statut: "engage", retour: "2019-04-19" }) } };
    const ms = { version: 1, missions: { a: { en_cours: { titre: "T", difficulte: 7, objectif: 5, debut: "2019-04-10", jets: [] }, historique: [] } } };
    expect(resumeReserve({ c: campagne({}), u, k: null }).lignes).toEqual(["1 unité disponible", "0 engagée"]);
    expect(resumeReserve({ c: campagne({}), u, k: null, ms }).lignes).toEqual(["0 unité disponible", "1 engagée"]);
  });
});

describe("resumeForces", () => {
  it("la première ligne, puis les deux suivantes réunies par un point", () => {
    const f = (nom: string, ordre: number, libres: number) =>
      ({ nom, groupe: "Traditions", rang_nom: "Rang", rang_base: 3, sous_groupes: [], places: { "": { "3": libres } }, alias: [], a_part: [], ordre });
    const c = campagne({ forces: { a: f("Alpha", 1, 5), b: f("Bêta", 2, 3), c: f("Gamma", 3, 2) } });
    expect(resumeForces({ c, ...vide }).lignes).toEqual(["Alpha : 5 libres", "Bêta : 3 libres · Gamma : 2 libres"]);
  });
  it("avec des directions de Traditions : la phrase de soutien, puis la première ligne des places libres", () => {
    const f = (nom: string, ordre: number, libres: number) =>
      ({ nom, groupe: "Traditions", rang_nom: "Rang", rang_base: 3, sous_groupes: [], places: { "": { "3": libres } }, alias: [], a_part: [], ordre });
    const c = campagne({
      forces: { a: f("Alpha", 1, 5) },
      directions: { d1: direction({ groupe: "Traditions", tendance: "avancee", attitude: 2 }) },
    });
    const r = resumeForces({ c, ...vide });
    expect(r.lignes).toEqual(["1 Tradition sur 1 soutient le Conseil", "Alpha : 5 libres"]);
    expect(r.chiffres).toBe("5 · 5 libres");
    const sans = campagne({ forces: { a: f("Alpha", 1, 0) }, directions: { d1: direction({ groupe: "Traditions", tendance: "avancee", attitude: 2 }) } });
    expect(resumeForces({ c: sans, ...vide }).lignes).toEqual(["1 Tradition sur 1 soutient le Conseil", "Aucune place libre"]);
  });
});

const lieux = Object.fromEntries(Array.from({ length: 66 }, (_, i) => [`l${i}`, lieu({ pj: i < 40 })]));
const egal = (egalite: string[]) => ({ camp: null, egalite, tranche: false });

describe("resumeCarte", () => {
  it("sans égalité : le compte des lieux, sans appui ni chiffres, avec la jauge des lieux révélés", () => {
    const r = resumeCarte({ c: null, u: null, k: carte({ lieux }) });
    expect(r.lignes).toEqual(["40 lieux révélés sur 66"]);
    expect(r.chiffres).toBe("");
    expect(r.jauge).toEqual({ part: 40 / 66, teinte: "accent" });
    expect(r.alerte).toBeUndefined();
  });

  it("avec égalité : alerte, pas de jauge", () => {
    const r = resumeCarte({ c: null, u: null, k: carte({ lieux, camps: { "9": egal(["Bleus", "Rouges"]) } }) });
    expect(r.alerte).toBe(true);
    expect(r.jauge).toBeUndefined();
    const plusieurs = resumeCarte({ c: null, u: null, k: carte({ lieux, camps: { "7": egal(["A", "B"]), "9": egal(["A", "B"]) } }) });
    expect(plusieurs.alerte).toBe(true);
    expect(plusieurs.jauge).toBeUndefined();
  });

  it("sans aucun lieu : jauge à zéro", () => {
    expect(resumeCarte({ c: null, u: null, k: carte({}) }).jauge).toEqual({ part: 0, teinte: "accent" });
  });

  it("une égalité : l'arrondissement et les camps, le compte des lieux passe dans les chiffres", () => {
    const k = carte({ lieux, camps: { "9": egal(["Bleus", "Rouges"]) } });
    const r = resumeCarte({ c: null, u: null, k });
    expect(r.lignes[0]).toBe("9e à trancher");
    expect(r.lignes[1]).toBe("Bleus et Rouges à égalité");
    expect(r.chiffres).toBe("40 lieux révélés sur 66");
  });

  it("trois camps à égalité : liste jointe", () => {
    const k = carte({ lieux, camps: { "9": egal(["Bleus", "Rouges", "Verts"]) } });
    expect(resumeCarte({ c: null, u: null, k }).lignes[1]).toBe("Bleus, Rouges et Verts à égalité");
  });

  it("plusieurs égalités : le nombre et la liste", () => {
    const k = carte({ lieux, camps: { "13": egal(["A", "B"]), "7": egal(["A", "B"]), "9": egal(["A", "B"]) } });
    const r = resumeCarte({ c: null, u: null, k });
    expect(r.lignes).toEqual(["3 arrondissements à trancher", "7e, 9e, 13e"]);
  });
});
