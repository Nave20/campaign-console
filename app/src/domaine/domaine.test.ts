import { describe, expect, it } from "vitest";
import { ajouterJours, borner, DATE_MIN, dateLongue, joursEntre, moisOuDate } from "./dates";
import {
  acteDe, aDeclencher, aTraiter, chaleurDe, enRetard, frontsTries, interventions, marquesFrise, palier, plusChaud,
  positionFrise, presageEnAttente, prochainPresage,
} from "./fronts";
import { resumeCarte, resumeCrises, resumeDecisions, resumeFactions, resumeForces, resumeFronts, resumeReserve } from "./reduits";
import { campagne, crise, front, presage, unite } from "./essai";

describe("dates", () => {
  it("borner et ajouter des jours", () => {
    expect(borner("2018-01-01")).toBe(DATE_MIN);
    expect(borner("2021-01-01")).toBe("2020-04-30");
    expect(ajouterJours("2019-04-30", 1)).toBe("2019-05-01");
    expect(ajouterJours("2019-03-31", 7)).toBe("2019-04-07"); // passage à l'heure d'été sans décalage
    expect(joursEntre("2019-04-20", "2019-04-24")).toBe(4);
  });
  it("formats en toutes lettres", () => {
    expect(dateLongue("2019-04-24")).toBe("24 avril 2019");
    expect(moisOuDate("2019-10")).toBe("octobre 2019");
    expect(moisOuDate("2019-10-03")).toBe("3 octobre 2019");
    expect(moisOuDate("")).toBe("à placer");
  });
});

describe("fronts", () => {
  it("acte de", () => {
    expect(acteDe("2019-04-15").numero).toBe("I");
    expect(acteDe("2019-07-01")).toEqual({ numero: "II", titre: "Tenir la ligne" });
    expect(acteDe("2020-04-30").numero).toBe("IV");
  });

  it("retard d'un mois seul", () => {
    const f = front({});
    const p = presage({ prevu: "2019-05" });
    expect(enRetard(f, p, "2019-05-31")).toBe(false);
    expect(enRetard(f, p, "2019-06-01")).toBe(true);
  });

  it("exclusions du retard", () => {
    const d = "2019-12-01";
    expect(enRetard(front({}), presage({ prevu: "2019-05-01", fait: true }), d)).toBe(false);
    expect(enRetard(front({}), presage({ prevu: "2019-05-01", bloque: true }), d)).toBe(false);
    expect(enRetard(front({}), presage({ prevu: "" }), d)).toBe(false);
    expect(enRetard(front({ statut: "resolu" }), presage({ prevu: "2019-05-01" }), d)).toBe(false);
    expect(enRetard(front({ statut: "perdu" }), presage({ prevu: "2019-05-01" }), d)).toBe(false);
  });

  it("prochain présage : ignore le mois seul et le passé", () => {
    const c = campagne({
      date_jeu: "2019-04-20",
      fronts: { fa: front({ presages: [presage({ prevu: "2019-05" }), presage({ prevu: "2019-04-10" }), presage({ prevu: "2019-04-24", t: "Le bon" })] }) },
    });
    const p = prochainPresage(c);
    expect(p?.presage.prevu).toBe("2019-04-24");
    expect(p?.index).toBe(2);
    expect(aDeclencher(c).map((x) => x.presage.prevu)).toEqual(["2019-04-10"]);
  });

  it("position sur la frise", () => {
    expect(positionFrise("2019-04-01")).toBe(0);
    expect(positionFrise("2020-05-01")).toBe(100);
    expect(positionFrise("2019-10")!).toBeCloseTo(((6 + 14 / 31) / 13) * 100, 2);
    expect(positionFrise("")).toBeNull();
  });

  it("paliers", () => {
    expect([0, 19.99].map(palier)).toEqual(["froid", "froid"]);
    expect([20, 49.99].map(palier)).toEqual(["tiede", "tiede"]);
    expect([50, 74.99].map(palier)).toEqual(["chaud", "chaud"]);
    expect([75, 99.99].map(palier)).toEqual(["brulant", "brulant"]);
    expect(palier(100)).toBe("plein");
  });

  it("chaleur d'un front", () => {
    const c = campagne({ chaleurs: { fa: 42 }, fronts: { fa: front({}), fb: front({ statut: "resolu" }) } });
    expect(chaleurDe(c, "fa")).toBe(42);
    expect(chaleurDe(c, "fb")).toBeNull();
  });

  it("présage en attente", () => {
    const f = front({ presages: [presage({ fait: true }), presage({ bloque: true }), presage({ t: "Le suivant" })] });
    const r = presageEnAttente(f);
    expect(r?.index).toBe(2);
    expect(r?.presage.t).toBe("Le suivant");
    expect(presageEnAttente(front({ presages: [presage({ fait: true })] }))).toBeNull();
  });

  it("à traiter", () => {
    const c = campagne({
      chaleurs: { fa: 80, fb: 100, fc: 80, fd: 90, fe: 74.99 },
      fronts: {
        fa: front({ ordre: 2 }), fb: front({ ordre: 3 }), fc: front({ ordre: 1 }),
        fd: front({ statut: "maitrise" }), fe: front({}),
      },
    });
    expect(aTraiter(c).map((x) => x.id)).toEqual(["fb", "fc", "fa"]);
    expect(plusChaud(c)?.id).toBe("fb");
    expect(plusChaud(campagne({}))).toBeNull();
  });

  it("marques de la frise : bords et cumul", () => {
    const dec = (date: string, titre: string, fronts: string[]) => ({ date, titre, detail: "", analyse: "", fronts });
    const c = campagne({
      date_jeu: "2019-04-20",
      decisions: {
        d1: dec("2019-04-06", "Trop ancienne", ["fa"]),
        d2: dec("2019-04-07", "Au bord", ["fa"]),
        d3: dec("2019-04-19", "Veille un", ["fa"]),
        d4: dec("2019-04-19", "Veille deux", ["fa"]),
        d5: dec("2019-04-20", "Aujourd'hui", ["fa"]),
        d6: dec("2019-04-21", "Demain", ["fa"]),
        d7: dec("2019-04-19", "Autre front", ["fb"]),
      },
      fronts: {
        fa: front({ presages: [presage({ fait: true, date: "2019-04-19", t: "Tombé" }), presage({ bloque: true, date: "2019-04-10", t: "Bloqué" })] }),
      },
    });
    const m = marquesFrise(c, "fa");
    expect(m.map((x) => [x.jour, x.type, x.titres.length])).toEqual([
      [0, "decision", 1], [3, "bloque", 1], [12, "decision", 2], [12, "declenche", 1], [13, "decision", 1],
    ]);
    expect(m[2].titres).toEqual(["Veille un", "Veille deux"]);
  });

  it("interventions", () => {
    const dec = (date: string, titre: string, fronts: string[]) => ({ date, titre, detail: "", analyse: "", fronts });
    const c = campagne({
      date_jeu: "2019-04-20",
      decisions: { d1: dec("2019-04-12", "Choix", ["fa"]), d2: dec("2019-04-25", "Futur", ["fa"]), d3: dec("2019-04-18", "Ailleurs", ["fb"]) },
      fronts: {
        fa: front({ presages: [
          presage({ fait: true, date: "2019-04-19", t: "Tombé" }),
          presage({ bloque: true, date: "2019-04-05", t: "Bloqué" }),
          presage({ fait: true, date: "2019-04-30", t: "Futur aussi" }),
        ] }),
      },
    });
    expect(interventions(c, "fa")).toEqual([
      { date: "2019-04-19", texte: "Présage déclenché : Tombé" },
      { date: "2019-04-12", texte: "Décision : Choix" },
      { date: "2019-04-05", texte: "Présage bloqué : Bloqué" },
    ]);
  });

  it("fronts triés par ordre", () => {
    const c = campagne({ fronts: { b: front({ ordre: 2 }), a: front({ ordre: 1 }) } });
    expect(frontsTries(c).map(([id]) => id)).toEqual(["a", "b"]);
  });
});

describe("formes réduites", () => {
  it("en attente du serveur", () => {
    for (const r of [resumeFronts, resumeDecisions, resumeFactions, resumeReserve, resumeCarte, resumeForces]) {
      expect(r({ c: null, u: null, k: null }).lignes[0]).toBe("En attente du serveur");
    }
  });

  it("résumé des fronts", () => {
    const c = campagne({
      chaleurs: { fa: 88, fb: 30 },
      fronts: {
        fa: front({ code: "FA", ordre: 1, presages: [presage({ fait: true }), presage({ t: "Un présage d'essai" })] }),
        fb: front({ code: "FB", ordre: 2 }),
        fc: front({ code: "FC", ordre: 3, statut: "resolu" }),
      },
    });
    const r = resumeFronts({ c, u: null, k: null });
    expect(r.lignes).toEqual(["Le plus chaud : FA, brûlant", "Un présage d'essai"]);
    expect(r.chiffres).toBe("2 actifs · 1 présage tombé · 1 brûlant");
    const sans = campagne({ chaleurs: { fa: 10 }, fronts: { fa: front({ code: "FA" }) } });
    expect(resumeFronts({ c: sans, u: null, k: null }).lignes[1]).toBe("Plus de présage en attente");
    const aucun = campagne({ fronts: { fc: front({ statut: "resolu" }) } });
    expect(resumeFronts({ c: aucun, u: null, k: null }).lignes).toEqual(["Aucun front actif"]);
  });

  it("décisions : la plus récente", () => {
    const c = campagne({
      decisions: {
        a: { date: "2019-04-18", titre: "Ancienne", detail: "", analyse: "", fronts: [] },
        b: { date: "2019-04-19", titre: "Récente", detail: "", analyse: "", fronts: [], cree: "2019-01-01T00:00:00Z" },
        c: { date: "2019-04-19", titre: "Plus récente", detail: "", analyse: "", fronts: [], cree: "2019-01-02T00:00:00Z" },
      },
    });
    const r = resumeDecisions({ c, u: null, k: null });
    expect(r.lignes).toEqual(["Dernière, le 19 avril 2019", "Plus récente"]);
    expect(r.chiffres).toBe("3 décisions · + pour en noter une");
  });

  it("réserve : statut effectif", () => {
    const u = {
      version: 1, date_jeu: "2019-04-20",
      unites: {
        a: { nom: "A", statut: "engage" as const, retour: "2019-04-20" },
        b: { nom: "B", statut: "engage" as const, retour: "2019-04-25" },
        c: { nom: "C", statut: "disponible" as const },
      },
    };
    const c = campagne({ crises: { x: { titre: "Nuit", date: "2019-05-01", resume: "", ordre: 0, menaces: [] } } });
    const r = resumeReserve({ c, u, k: null });
    expect(r.lignes[0]).toBe("2 disponibles · 1 engagée");
    expect(r.chiffres).toBe("3 unités");
  });

  it("resume_crises", () => {
    const menace = (t: string, force: number) => ({ t, front: "", force });
    const c = campagne({
      date_jeu: "2019-04-20",
      crises: {
        c0: crise({ titre: "Passée", date: "2019-04-10", menaces: [] }),
        c2: crise({ titre: "Nuit proche", date: "2019-04-23", menaces: [menace("M1", 1), menace("M2", 5)] }),
      },
    });
    const u = { version: 1, date_jeu: "2019-04-20", unites: { a: unite({ nom: "A", force: 1, statut: "engage" as const, affectation: { crise: "c2", menace: 0 }, retour: "2019-05-01" }) } };
    const r = resumeCrises({ c, u, k: null });
    expect(r.lignes).toEqual(["Prochaine : Nuit proche", "dans 3 jours · 1 menace couverte sur 2"]);
    expect(r.chiffres).toBe("2 nuits de crise");
    const sans = campagne({ date_jeu: "2019-04-20", crises: { c0: crise({ date: "2019-04-10" }) } });
    expect(resumeCrises({ c: sans, u: null, k: null }).lignes).toEqual(["Aucune nuit de crise à venir"]);
    expect(resumeCrises({ c: null, u: null, k: null }).lignes[0]).toBe("En attente du serveur");
  });

  it("carte : lieux révélés", () => {
    const lieu = { type: "autre" as const, faction: "", lon: 2.3, lat: 48.85, arr: 1, texte: "", texte_joueurs: "" };
    const k = {
      version: 1, maj: "", factions: {}, arrondissements: {}, quartiers: {},
      lieux: { a: { ...lieu, nom: "A", pj: true }, b: { ...lieu, nom: "B", pj: false } },
    };
    expect(resumeCarte({ c: null, u: null, k }).lignes[0]).toBe("1 lieu révélé sur 2");
  });

  it("factions : avancent et attaquent", () => {
    const d = (nom: string, tendance: "avancee" | "offensive" | "neutre") =>
      ({ nom, groupe: "Autres" as const, tendance, attitude: 0, representant: "", levier: "", signes: "", resume: "", notes: "", ordre: 0 });
    const c = campagne({ directions: { a: d("Alpha", "avancee"), b: d("Bêta", "offensive"), c: d("Gamma", "neutre") } });
    const r = resumeFactions({ c, u: null, k: null });
    expect(r.lignes).toEqual(["↑ avancée : Alpha", "⚔ offensive : Bêta"]);
    expect(r.chiffres).toBe("3 directions");
  });

  it("forces : mages des Traditions, libres et trois forces les plus libres", () => {
    const f = (nom: string, groupe: string, ordre: number, places: Record<string, number>) =>
      ({ nom, groupe, rang_nom: "Rang", rang_base: Number(Object.keys(places)[0]), sous_groupes: [], places: { "": places }, alias: [], a_part: [], ordre });
    const occ = (force: string, rang: number) =>
      ({ force, sous_groupe: "", rang, nom: "Essai", nature: "pnj" as const, role: "", cabale: "", note: "" });
    const c = campagne({
      forces: {
        a: f("Alpha", "Traditions", 1, { "3": 5 }),
        b: f("Bêta", "Traditions", 2, { "3": 2 }),
        c: f("Gamma", "Groupe B", 3, { "1": 10 }),
        d: f("Delta", "Traditions", 4, { "3": 1 }),
        e: f("Epsilon", "Groupe B", 5, { "1": 1 }),
      },
      occupants: { o1: occ("a", 3), o2: occ("d", 3) },
    });
    const r = resumeForces({ c, u: null, k: null });
    expect(r.chiffres).toBe("8 · 6 libres");
    expect(r.lignes).toEqual(["Gamma : 10 libres", "Alpha : 4 libres", "Bêta : 2 libres"]);
    expect(resumeForces({ c: campagne({}), u: null, k: null })).toEqual({ lignes: ["Aucune force"], chiffres: "—" });
  });

  it("forces : une maison trop pleine ne cache pas les places libres d'une autre", () => {
    const occ = (sous_groupe: string) =>
      ({ force: "o", sous_groupe, rang: 3, nom: "Essai", nature: "pnj" as const, role: "", cabale: "", note: "" });
    const c = campagne({
      forces: {
        o: { nom: "Ordre", groupe: "Traditions", rang_nom: "Rang", rang_base: 3, sous_groupes: ["A", "B"],
             places: { A: { "3": 1 }, B: { "3": 2 } }, alias: [], a_part: [], ordre: 1 },
      },
      occupants: { o1: occ("A"), o2: occ("A") },
    });
    const r = resumeForces({ c, u: null, k: null });
    expect(r.chiffres).toBe("3 · 2 libres");
    expect(r.lignes).toEqual(["Ordre : 2 libres"]);
  });
});
