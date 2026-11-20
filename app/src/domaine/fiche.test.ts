import { describe, expect, it } from "vitest";
import { construireFiche } from "./fiche";

const bloc = (f: ReturnType<typeof construireFiche>, t: string) => f.blocs.find((b) => b.titre === t);

describe("construireFiche", () => {
  it("mage : bloc Sphères avec Vie 3/5", () => {
    const f = construireFiche({ tradition: "Essai", vie: 3, arete: 2, force: 2 });
    expect(bloc(f, "Sphères")!.lignes).toContainEqual({ nom: "Vie", valeur: 3, max: 5 });
    expect(bloc(f, "Attributs")!.lignes[0]).toEqual({ nom: "Force", valeur: 2, max: 5 });
    expect(f.entete).toContainEqual({ nom: "Tradition", valeur: "Essai" });
  });
  it("vampire : bloc Disciplines", () => {
    const f = construireFiche({ clan: "Test", disciplines: ["Auspex 2", "Puissance 1"], generation: 10, sang: 8, sang_max: 12, courage: 3 });
    const b = bloc(f, "Disciplines")!;
    expect(b.lignes[0]).toEqual({ nom: "Disciplines", valeur: "Auspex 2, Puissance 1" });
    expect(b.lignes).toContainEqual({ nom: "Sang", valeur: 8, max: 12 });
    expect(b.lignes).toContainEqual({ nom: "Courage", valeur: 3, max: 5 });
    expect(bloc(f, "Sphères")).toBeUndefined();
  });
  it("mortel : ni Sphères ni Disciplines", () => {
    const f = construireFiche({ force: 2, athletisme: 1, concept: "Facteur" });
    expect(bloc(f, "Sphères")).toBeUndefined();
    expect(bloc(f, "Disciplines")).toBeUndefined();
    expect(bloc(f, "Capacités")!.lignes[0].nom).toBe("Athlétisme");
  });
  it("echelle_max 10", () => {
    const f = construireFiche({ echelle_max: 10, force: 7 });
    expect(bloc(f, "Attributs")!.lignes[0].max).toBe(10);
  });
  it("propriété inconnue dans autres, propriétés ignorées absentes", () => {
    const f = construireFiche({ couleur_preferee: "bleu", type: "pnj", tags: ["x"], portrait: "a.png", vide: "" });
    expect(f.autres).toEqual([{ nom: "Couleur preferee", valeur: "bleu" }]);
    expect(f.blocs).toEqual([]);
  });
  it("volonté et santé", () => {
    const f = construireFiche({ volonte_permanente: 6, volonte_temporaire: 4, sante_niveaux: 7, degats_letaux: 1 });
    const b = bloc(f, "Volonté et santé")!;
    expect(b.lignes).toContainEqual({ nom: "Volonté temporaire", valeur: 4, max: 6 });
    expect(b.lignes).toContainEqual({ nom: "Dégâts létaux", valeur: 1 });
  });
});
