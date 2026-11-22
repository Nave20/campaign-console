import { afterEach, describe, expect, it, vi } from "vitest";
import { Magasin } from "./magasin";
import { DUREE_ONDE_MS, Voyant } from "./voyant";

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

  describe("onde à la synchro", () => {
    afterEach(() => vi.useRealTimers());
    const pastille = (el: HTMLElement) => el.querySelector(".v-serveur .pastille")!;

    it("onde_a_chaque_nouvelle_synchro", () => {
      const m = new Magasin();
      const el = document.createElement("div");
      const v = new Voyant(el, m, { invoke: () => Promise.reject(new Error("hors Tauri")), listen: () => Promise.resolve(() => {}) });
      v.afficherServeur({ etat: "en_ligne", lance_par_nous: true });
      m.derniereSynchro = new Date(1000); v.afficherSynchro();
      expect(pastille(el).classList.contains("bat")).toBe(true);
      pastille(el).classList.remove("bat");
      v.afficherSynchro(); // même synchro : pas de nouvelle onde
      expect(pastille(el).classList.contains("bat")).toBe(false);
      m.derniereSynchro = new Date(4000); v.afficherSynchro();
      expect(pastille(el).classList.contains("bat")).toBe(true);
      v.detruire();
    });

    it("pas_d_onde_en_erreur", () => {
      const m = new Magasin();
      const el = document.createElement("div");
      const v = new Voyant(el, m, { invoke: () => Promise.reject(new Error("hors Tauri")), listen: () => Promise.resolve(() => {}) });
      m.erreur = "Serveur injoignable"; m.derniereSynchro = new Date(9000); v.afficherSynchro();
      expect(pastille(el).classList.contains("bat")).toBe(false);
      v.detruire();
    });

    it("onde_retiree_apres_la_duree", () => {
      vi.useFakeTimers();
      const m = new Magasin();
      const el = document.createElement("div");
      const v = new Voyant(el, m, { invoke: () => Promise.reject(new Error("hors Tauri")), listen: () => Promise.resolve(() => {}) });
      v.afficherServeur({ etat: "en_ligne", lance_par_nous: true });
      m.derniereSynchro = new Date(1000); v.afficherSynchro();
      expect(pastille(el).classList.contains("bat")).toBe(true);
      vi.advanceTimersByTime(DUREE_ONDE_MS);
      expect(pastille(el).classList.contains("bat")).toBe(false);
      // pastille remplacée avant l'échéance : la minuterie ne lève rien
      m.derniereSynchro = new Date(2000); v.afficherSynchro();
      v.afficherServeur({ etat: "en_ligne", lance_par_nous: true });
      expect(() => vi.advanceTimersByTime(DUREE_ONDE_MS)).not.toThrow();
      v.detruire();
    });
  });
});
