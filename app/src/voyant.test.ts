import { describe, expect, it } from "vitest";
import { Magasin } from "./magasin";
import { Voyant } from "./voyant";

function monter() {
  const el = document.createElement("div");
  const v = new Voyant(el, new Magasin(), { invoke: () => Promise.reject(new Error("hors Tauri")), listen: () => Promise.resolve(() => {}) });
  return { el, v };
}

describe("Voyant", () => {
  it("port occupé, en mots, avec Relancer", () => {
    const { el, v } = monter();
    v.afficherServeur({ etat: "port_occupe" });
    expect(el.textContent).toContain("port 30010 occupé");
    expect([...el.querySelectorAll("button")].some((b) => b.textContent === "Relancer")).toBe(true);
    v.detruire();
  });

  it("en ligne, sans bouton", () => {
    const { el, v } = monter();
    v.afficherServeur({ etat: "en_ligne", lance_par_nous: false });
    expect(el.textContent).toContain("en ligne");
    expect([...el.querySelectorAll("button")].some((b) => b.textContent === "Relancer")).toBe(false);
    v.detruire();
  });

  it("le message d'erreur est dans le title", () => {
    const { el, v } = monter();
    v.afficherServeur({ etat: "donnees_illisibles", message: "Fichier illisible" });
    expect(el.textContent).toContain("données illisibles");
    expect(el.querySelector("[title='Fichier illisible']")).not.toBeNull();
    v.detruire();
  });

  it("le message d'alerte est lisible en clair", () => {
    const { el, v } = monter();
    v.afficherServeur({ etat: "donnees_illisibles", message: "Voir le dossier sauvegardes" });
    expect(el.querySelector(".v-message")?.textContent).toContain("sauvegardes");
    v.afficherServeur({ etat: "en_ligne", lance_par_nous: true });
    expect(el.querySelector(".v-message")?.textContent ?? "").toBe("");
    v.detruire();
  });
});
