import { describe, expect, it } from "vitest";
import { deplacer, deployable, engager, couverture, groupes, patchStatut, statutEffectif } from "./reserve";
import { statutEffectif as reexport } from "./reduits";
import { nouvelId } from "./ids";
import { crise, unite } from "./essai";

const trois = () => ({
  a: unite({ nom: "A", groupe: "Groupe A", ordre: 1 }),
  b: unite({ nom: "B", groupe: "Groupe A", ordre: 2 }),
  c: unite({ nom: "C", groupe: "Groupe A", ordre: 3 }),
});

describe("reserve", () => {
  it("groupes_depuis_les_donnees", () => {
    const u = {
      x: unite({ nom: "X", groupe: "Groupe A", ordre: 2 }),
      y: unite({ nom: "Y", groupe: "Groupe B", ordre: 1 }),
      z: unite({ nom: "Z", ordre: 0 }),
    };
    expect(groupes(u)).toEqual(["Groupe B", "Groupe A", "Sans groupe"]);
  });
  it("deplacer_dans_le_groupe", () => {
    expect(deplacer(trois(), "c", "Groupe A", "a")).toEqual([["c", { ordre: 1 }], ["a", { ordre: 2 }], ["b", { ordre: 3 }]]);
  });
  it("deplacer_vers_autre_groupe", () => {
    const u = { ...trois(), d: unite({ nom: "D", groupe: "Groupe B", ordre: 4 }) };
    const r = deplacer(u, "a", "Groupe B", null);
    expect(r.find(([id]) => id === "a")![1].groupe).toBe("Groupe B");
    expect(r.find(([id]) => id === "a")![1].ordre).toBe(4);
    expect(r.find(([id]) => id === "d")![1].ordre).toBe(3);
  });
  it("deplacer_sans_effet", () => {
    expect(deplacer(trois(), "a", "Groupe A", "b")).toEqual([]);
    expect(deplacer(trois(), "c", "Groupe A", null)).toEqual([]);
  });
  it("patch_statut", () => {
    expect(patchStatut(unite({}), "vide", "2019-04-20")).toEqual({
      statut: "vide", affectation: null, mission: "", retour: "", membres: 0, force: 0,
    });
    expect(patchStatut(unite({}), "engage", "2019-04-20").retour).toBe("2019-05-04");
    expect("retour" in patchStatut(unite({ retour: "2019-06-01" }), "engage", "2019-04-20")).toBe(false);
  });
  it("engager_menace", () => {
    const c = crise({ date: "2019-05-01", menaces: [{ t: "Texte de menace", front: "", force: 2 }] });
    expect(engager(c, "k1", 0)).toEqual({
      statut: "engage", affectation: { crise: "k1", menace: 0 }, mission: "Texte de menace", retour: "2019-05-15",
    });
  });
  it("couverture", () => {
    const aff = { crise: "k1", menace: 0 };
    expect(couverture("k1", 0, { force: 2 }, {}).etat).toBe("personne");
    expect(couverture("k1", 0, { force: 2 }, { a: unite({ force: 1, affectation: aff }) }).etat).toBe("insuffisant");
    expect(couverture("k1", 0, { force: 2 }, { a: unite({ force: 1, affectation: aff }), b: unite({ force: 1, affectation: aff }) }).etat).toBe("couverte");
    expect(couverture("k1", 0, { force: 2 }, { a: unite({ force: 3, statut: "perdu", affectation: aff }) }).etat).toBe("personne");
  });
  it("deployable_regles", () => {
    expect(deployable(unite({ statut: "disponible" }))).toEqual({ ok: true, raison: "" });
    expect(deployable(unite({ groupe: "À gagner", statut: "disponible" }))).toEqual({ ok: false, raison: "À gagner" });
    expect(deployable(unite({ groupe: " À gagner ", statut: "blesse" })).raison).toBe("À gagner");
    expect(deployable(unite({ statut: "engage" })).ok).toBe(true);
    expect(deployable(unite({ statut: "blesse" }))).toEqual({ ok: false, raison: "Indisponible" });
    expect(deployable(unite({ statut: "absent" }))).toEqual({ ok: false, raison: "Absente" });
    expect(deployable(unite({ statut: "perdu" }))).toEqual({ ok: false, raison: "Perdue" });
    expect(deployable(unite({ statut: "vide" }))).toEqual({ ok: false, raison: "Vide" });
  });
  it("statutEffectif_reexporte", () => {
    expect(reexport).toBe(statutEffectif);
    expect(statutEffectif(unite({ statut: "engage", retour: "2019-04-20" }), "2019-04-20", false)).toBe("disponible");
  });
  it("statutEffectif_sous_mission_suivie", () => {
    const eng = unite({ statut: "engage", retour: "2019-04-19" });
    expect(statutEffectif(eng, "2019-04-20", false)).toBe("disponible");
    expect(statutEffectif(eng, "2019-04-20", true)).toBe("engage");
    expect(statutEffectif(unite({ statut: "blesse", retour: "2019-04-19" }), "2019-04-20", true)).toBe("blesse");
    expect(statutEffectif(unite({ statut: "disponible" }), "2019-04-20", true)).toBe("disponible");
  });
  it("ids", () => {
    expect(nouvelId("Cercle d'Été", [], "unite")).toBe("cercle-d-ete");
    expect(nouvelId("Cercle d'Été", ["cercle-d-ete"], "unite")).toBe("cercle-d-ete-2");
    expect(nouvelId("!!!", [], "lieu")).toBe("lieu");
    expect(nouvelId("Cercle", ["cercle", "cercle-2"], "unite")).toBe("cercle-3");
    const long = nouvelId("a".repeat(50), [], "unite");
    expect(long).toBe("a".repeat(34));
    expect(nouvelId("a".repeat(33) + " b", [], "unite")).toBe("a".repeat(33));
  });
});
