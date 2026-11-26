import { describe, expect, it } from "vitest";
import type { Campagne, Force, Occupant, Personnage } from "../types";
import {
  barres, candidats, casesDe, compteurs, compteursDe, demandeFiche, ecarts, etatPion, mots, nomRang, normaliser, placesDe, rapprocher,
} from "./forces";
import { campagne } from "./essai";

function force(f: Partial<Force> = {}): Force {
  return {
    nom: "Force d'essai", groupe: "Groupe A", rang_nom: "Arété", rang_base: 3, sous_groupes: [],
    places: { "": { "3": 2 } }, alias: [], a_part: [], ordre: 0, ...f,
  };
}

function occupant(o: Partial<Occupant> = {}): Occupant {
  return { force: "f1", sous_groupe: "", rang: 3, nom: "Occupant d'essai", nature: "pnj", role: "", cabale: "", note: "", ...o };
}

function perso(p: Partial<Personnage> = {}): Personnage {
  return {
    chemin: "Fiches/essai.md", titre: "Essai", tradition: "Force d'essai", arete: 3, cabale: "",
    statut: "", role: "", prioritaire: true, ...p,
  };
}

function fiches(...ps: Personnage[]): Map<string, Personnage> {
  return new Map(ps.map((p) => [p.chemin, p]));
}

const maisons = force({
  nom: "Ordre d'essai", sous_groupes: ["Maison A", "Maison B"],
  places: { "Maison A": { "3": 2, "4": 1 }, "Maison B": { "3": 1 } },
});

function monde(extra: Partial<Campagne> = {}): Campagne {
  return campagne({ forces: { f1: force(), f2: maisons }, ...extra });
}

describe("etatPion", () => {
  it("rédempteur sans nom et sans note : redemp", () => {
    expect(etatPion(occupant({ nature: "redempteur", nom: "" }), null)).toBe("redemp");
  });
  it("rédempteur nommé sans fiche : afaire", () => {
    expect(etatPion(occupant({ nature: "redempteur", nom: "Nommé" }), null)).toBe("afaire");
  });
  it("pnj sans note : afaire", () => {
    expect(etatPion(occupant(), new Map())).toBe("afaire");
  });
  it("pj sans note : afaire", () => {
    expect(etatPion(occupant({ nature: "pj" }), null)).toBe("afaire");
  });
  it("note présente et trouvée : fiche", () => {
    const p = perso();
    expect(etatPion(occupant({ note: p.chemin }), fiches(p))).toBe("fiche");
  });
  it("note présente mais absente de la vault : introuvable", () => {
    expect(etatPion(occupant({ note: "X.md" }), new Map())).toBe("introuvable");
  });
  it("vault indisponible : jamais introuvable", () => {
    expect(etatPion(occupant({ note: "X.md" }), null)).toBe("fiche");
  });
});

describe("casesDe", () => {
  it("additionne les sous-groupes quand sg est null", () => {
    const c = monde({ occupants: { o1: occupant({ force: "f2", sous_groupe: "Maison A" }) } });
    const cases = casesDe(c, "f2", null);
    expect(cases.map((x) => x.rang)).toEqual([4, 3]);
    const trois = cases.find((x) => x.rang === 3)!;
    expect(trois.places).toBe(3);
    expect(trois.libres).toBe(2);
    expect(trois.occupants.map(([id]) => id)).toEqual(["o1"]);
  });
  it("filtre sur un sous-groupe", () => {
    const cases = casesDe(monde(), "f2", "Maison B");
    expect(cases).toEqual([{ rang: 3, places: 1, occupants: [], libres: 1 }]);
  });
  it("le rang de base est présent même sans place", () => {
    const c = campagne({ forces: { f1: force({ places: {} }) } });
    expect(casesDe(c, "f1", null)).toEqual([{ rang: 3, places: 0, occupants: [], libres: 0 }]);
  });
  it("ignore les occupants d'une autre force", () => {
    const c = monde({ occupants: { o1: occupant({ force: "f2", sous_groupe: "Maison A" }) } });
    expect(casesDe(c, "f1", null)[0].occupants).toEqual([]);
  });
});

describe("compteurs", () => {
  it("compte fiches, à créer, rédempteurs et libres positifs", () => {
    const p = perso();
    const c = monde({
      occupants: {
        a: occupant({ note: p.chemin }),
        b: occupant(),
        c: occupant({ nature: "redempteur", nom: "" }),
        d: occupant({ rang: 4 }),
        e: occupant({ rang: 4 }),
      },
    });
    const r = compteurs(casesDe(c, "f1", null), fiches(p));
    expect(r.fiches).toBe(1);
    expect(r.aCreer).toBe(3);
    expect(r.redempteurs).toBe(1);
    expect(r.libres).toBe(0);
  });
  it("les libres négatifs ne sont pas comptés", () => {
    const c = monde({ occupants: { a: occupant(), b: occupant(), c: occupant() } });
    expect(compteurs(casesDe(c, "f1", null), null).libres).toBe(0);
    const c2 = monde({ forces: { f1: force({ places: { "": { "3": 3, "4": 1 } } }) }, occupants: { a: occupant() } });
    expect(compteurs(casesDe(c2, "f1", null), null).libres).toBe(3);
  });
});

describe("compteursDe", () => {
  // Maison A trop pleine (−1) au rang 3, Maison B avec 2 places libres au même rang.
  const trop = () => monde({
    forces: { f1: force(), f2: force({ ...maisons, groupe: "G", places: { "Maison A": { "3": 1 }, "Maison B": { "3": 2 } } }) },
    occupants: { a: occupant({ force: "f2", sous_groupe: "Maison A" }), b: occupant({ force: "f2", sous_groupe: "Maison A" }) },
  });
  it("toute une force à maisons : les places libres se comptent maison par maison", () => {
    const c = trop();
    expect(compteurs(casesDe(c, "f2", null), null).libres).toBe(1); // somme des cases agrégées : faux
    expect(compteursDe(c, "f2", null, null).libres).toBe(2);
    expect(compteursDe(c, "f2", "Maison A", null).libres).toBe(0);
    expect(compteursDe(c, "f2", "Maison B", null).libres).toBe(2);
    expect(compteursDe(c, "f2", null, null).aCreer).toBe(2);
  });
  it("une force sans maisons : comme compteurs", () => {
    const c = monde({ occupants: { a: occupant() } });
    expect(compteursDe(c, "f1", null, null)).toEqual(compteurs(casesDe(c, "f1", null), null));
  });
  it("la barre compte aussi maison par maison, et son total est celui des places", () => {
    const c = trop();
    const b = barres(c, "G")[0];
    expect(b.libres).toBe(2);
    expect(b.total).toBe(3);
    expect(placesDe(casesDe(c, "f2", null))).toBe(3);
  });
});

describe("barres", () => {
  it("paliers 5+ / 4 / 3 pour un rang de base 3", () => {
    const c = campagne({
      forces: {
        f1: force({ groupe: "G", places: { "": { "3": 2, "4": 1, "5": 1, "6": 1 } } }),
        f2: force({ groupe: "G", nom: "Autre", ordre: -1, places: { "": { "3": 1 } } }),
        f3: force({ groupe: "H" }),
      },
      occupants: { a: occupant({ rang: 5 }) },
    });
    const r = barres(c, "G");
    expect(r.map((b) => b.forceId)).toEqual(["f2", "f1"]);
    const b = r[1];
    expect(b.segments).toEqual([
      { libelle: "Archimages", n: 2 }, { libelle: "Commandeurs", n: 1 }, { libelle: "Mages", n: 2 },
    ]);
    expect(b.total).toBe(5);
    expect(b.libres).toBe(4);
    expect(b.fiches).toBe(0);
  });
  it("fiches de la vault : une note absente ne compte pas", () => {
    const p = perso({ chemin: "Fiches/la.md" });
    const c = campagne({
      forces: { f1: force({ groupe: "G" }) },
      occupants: { a: occupant({ note: "Fiches/la.md" }), b: occupant({ note: "Fiches/absente.md" }) },
    });
    expect(barres(c, "G")[0].fiches).toBe(2);
    expect(barres(c, "G", fiches(p))[0].fiches).toBe(1);
  });
  it("repli : un segment par rang pour une autre base", () => {
    const c = campagne({ forces: { f1: force({ groupe: "G", rang_base: 8, places: { "": { "8": 1, "9": 2 } } }) } });
    const segs = barres(c, "G")[0].segments;
    expect(segs.map((s) => s.n)).toEqual([2, 1]);
    expect(segs).toHaveLength(2);
  });
});

describe("normaliser", () => {
  it("retire accents, casse, espaces et apostrophes typographiques", () => {
    expect(normaliser("  Chœur   d’Essai Éé ")).toBe("choeur d'essai ee");
  });
});

describe("rapprocher", () => {
  const c = campagne({
    forces: {
      f1: force({ nom: "Chœur d'essai", alias: ["Orphéon"] }),
      f2: maisons,
    },
  });
  it("alias accentué contre non accentué", () => {
    const r = rapprocher(perso({ tradition: "Choeur d’essai", arete: 3 }), c);
    expect(r).toEqual({ forceId: "f1", sous_groupe: null, rang: 3 });
    expect(rapprocher(perso({ tradition: "orpheon" }), c)?.forceId).toBe("f1");
  });
  it("maison lue dans la parenthèse", () => {
    const r = rapprocher(perso({ tradition: "Ordre d'essai (Maison B)", arete: 3.4 }), c);
    expect(r).toEqual({ forceId: "f2", sous_groupe: "Maison B", rang: 3 });
  });
  it("maison lue dans la cabale", () => {
    const r = rapprocher(perso({ tradition: "Ordre d'essai", cabale: "Rédempteurs de X (maison A)" }), c);
    expect(r?.sous_groupe).toBe("Maison A");
  });
  it("maison introuvable : null", () => {
    const r = rapprocher(perso({ tradition: "Ordre d'essai (Autre)" }), c);
    expect(r).toEqual({ forceId: "f2", sous_groupe: null, rang: 3 });
  });
  it("tradition inconnue : null", () => {
    expect(rapprocher(perso({ tradition: "Inconnue" }), c)).toBeNull();
  });
  it("arete absente : null", () => {
    expect(rapprocher(perso({ arete: null }), c)).toBeNull();
  });
});

describe("candidats", () => {
  it("exclut archivée, déjà liée, sans arete et arete trop basse", () => {
    const c = monde({ occupants: { o: occupant({ note: "lie.md" }) } });
    const liste = [
      perso({ chemin: "ok.md" }),
      perso({ chemin: "archive.md", statut: "Archivé" }),
      perso({ chemin: "lie.md" }),
      perso({ chemin: "sans.md", arete: null }),
      perso({ chemin: "bas.md", arete: 2 }),
      perso({ chemin: "second.md", prioritaire: false }),
      perso({ chemin: "autre.md", tradition: "Inconnue" }),
    ];
    const r = candidats(liste, c, "f1");
    expect(r.map((x) => x.personnage.chemin)).toEqual(["ok.md"]);
    expect(r[0].rapprochement).toEqual({ forceId: "f1", sous_groupe: null, rang: 3 });
  });
});

describe("ecarts", () => {
  it("signale une Arété différente", () => {
    const p = perso({ arete: 4 });
    const c = monde({ occupants: { a: occupant({ nom: "Alix", note: p.chemin }) } });
    expect(ecarts(c, "f1", fiches(p))).toEqual([{ rang: 3, sous_groupe: "", texte: "Alix : fiche à Arété 4" }]);
  });
  it("signale une fiche introuvable", () => {
    const c = monde({ occupants: { a: occupant({ nom: "Alix", note: "X.md" }) } });
    expect(ecarts(c, "f1", new Map())).toEqual([{ rang: 3, sous_groupe: "", texte: "Alix : fiche introuvable" }]);
    expect(ecarts(c, "f1", null)).toEqual([]);
  });
  it("signale une case trop pleine", () => {
    const c = monde({ occupants: { a: occupant(), b: occupant(), c: occupant(), d: occupant() } });
    expect(ecarts(c, "f1", null)).toEqual([{ rang: 3, sous_groupe: "", texte: "2 de trop" }]);
  });
  it("rien à signaler quand tout concorde", () => {
    const p = perso();
    const c = monde({ occupants: { a: occupant({ note: p.chemin }) } });
    expect(ecarts(c, "f1", fiches(p))).toEqual([]);
  });
});

describe("demandeFiche", () => {
  it("avec et sans maison", () => {
    expect(demandeFiche(maisons, "Maison A")).toBe(
      "Ordre d'essai, maison Maison A, Arété 3 : crée dans la vault une fiche de PNJ de la campagne, avec une description de base.",
    );
    expect(demandeFiche(force(), "")).toBe(
      "Force d'essai, Arété 3 : crée dans la vault une fiche de PNJ de la campagne, avec une description de base.",
    );
  });

  it("hors Arété, le sous-groupe est nommé sans « maison »", () => {
    const bande = force({ nom: "Bande d'essai", rang_nom: "Rang", rang_base: 1, sous_groupes: ["Nord"], places: { Nord: { "1": 1 } } });
    expect(demandeFiche(bande, "Nord")).toBe(
      "Bande d'essai, Nord, Rang 1 : crée dans la vault une fiche de PNJ de la campagne, avec une description de base.",
    );
  });
});

// Une force qui nomme ses rangs : le rang stocké reste un ordinal, le nom est ce qu'on affiche.
const nommee = force({
  nom: "Lignée d'essai", groupe: "G", rang_nom: "Palier", rang_base: 1, places: { "": { "1": 2, "2": 1 } },
  noms_rangs: { "1": "9 et plus", "2": "8", "3": "7" },
});

describe("nomRang", () => {
  it("sans noms, un rang s'affiche par son numéro", () => {
    expect(nomRang(force(), 4)).toBe("Arété 4");
  });

  it("avec des noms, un rang s'affiche par son nom", () => {
    expect(nomRang(nommee, 1)).toBe("Palier 9 et plus");
    expect(nomRang(nommee, 3)).toBe("Palier 7");
  });

  it("les segments d'une barre portent les noms des rangs", () => {
    const libelles = barres(campagne({ forces: { f: nommee } }), "G")[0].segments.map((s) => s.libelle);
    expect([...libelles].sort()).toEqual(["Palier 8", "Palier 9 et plus"]);
  });

  it("la demande de fiche nomme le rang de base", () => {
    expect(demandeFiche(nommee, "")).toBe(
      "Lignée d'essai, Palier 9 et plus : crée dans la vault une fiche de PNJ de la campagne, avec une description de base.",
    );
  });
});

describe("mots", () => {
  it("une force à Arété parle de mages et de maisons", () => {
    expect(mots(force())).toEqual({ membres: "mages", sousGroupe: "maison", unSousGroupe: "une maison" });
  });

  it("une autre force parle de membres et de groupes", () => {
    expect(mots(force({ rang_nom: "Rang", rang_base: 1 }))).toEqual({ membres: "membres", sousGroupe: "groupe", unSousGroupe: "un groupe" });
  });
});
