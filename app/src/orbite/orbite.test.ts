import { afterEach, describe, expect, it } from "vitest";
import { Magasin } from "../magasin";
import type { Plan } from "../plans";
import { Orbite } from "./orbite";

const resume = () => ({ lignes: ["Essai"], chiffres: "" });

function plansFactices(n: number): Plan[] {
  return Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, titre: `Plan ${i + 1}`, resume, arrive: "plan 3" }));
}

function monter(plans: Plan[], options?: { centre?: string }) {
  const racine = document.createElement("div");
  document.body.append(racine);
  return new Orbite(racine, plans, new Magasin(), options);
}

const touche = (key: string, cible: EventTarget = document.body) =>
  cible.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));

afterEach(() => {
  document.body.replaceChildren();
});

describe("Orbite", () => {
  it("clavier : chiffre puis Échap", () => {
    const o = monter([
      { id: "fronts", titre: "Fronts", resume, ouvrir: () => () => {} },
      { id: "decisions", titre: "Décisions", resume, ouvrir: () => () => {} },
    ]);
    touche("2");
    expect(o.actif).toBe("decisions");
    touche("Escape");
    expect(o.actif).toBeNull();
    o.detruire();
  });

  it("clavier : 0 revient à l'écran principal", () => {
    const o = monter(plansFactices(3));
    touche("2");
    expect(o.actif).toBe("p2");
    touche("0");
    expect(o.actif).toBeNull();
    o.detruire();
  });

  it("pas de raccourci dans un champ", () => {
    const o = monter(plansFactices(4));
    const champ = document.createElement("input");
    document.body.append(champ);
    champ.focus();
    touche("3", champ);
    expect(o.actif).toBeNull();
    o.detruire();
  });

  it("plan à venir", () => {
    const o = monter([{ id: "reserve", titre: "Réserve", resume, arrive: "plan 3" }]);
    o.ouvrir("reserve");
    expect(document.body.textContent).toContain("Ce plan arrive au plan 3");
    o.detruire();
  });

  it("huit plans", () => {
    const o = monter(plansFactices(8));
    expect(document.querySelectorAll("[data-plan]")).toHaveLength(8);
    touche("8");
    expect(o.actif).toBe("p8");
    o.detruire();
  });

  it("n ouvre les décisions et met le focus dans la saisie", () => {
    const o = monter([
      { id: "fronts", titre: "Fronts", resume },
      {
        id: "decisions", titre: "Décisions", resume,
        ouvrir: (zone) => {
          const champ = document.createElement("input");
          champ.id = "saisie-decision";
          zone.append(champ);
          return () => champ.remove();
        },
      },
    ]);
    touche("n");
    expect(o.actif).toBe("decisions");
    expect(document.activeElement?.id).toBe("saisie-decision");
    o.detruire();
  });

  it("fermer un plan appelle son nettoyage", () => {
    let nettoye = false;
    const o = monter([{ id: "a", titre: "A", resume, ouvrir: () => () => { nettoye = true; } }]);
    o.ouvrir("a");
    o.accueil();
    expect(nettoye).toBe(true);
    o.detruire();
  });

  it("centre_ouvre_la_carte", () => {
    const o = monter([{ id: "carte", titre: "Carte", resume, ouvrir: () => () => {} }], { centre: "carte" });
    const centre = document.querySelector<HTMLElement>(".centre")!;
    expect(centre.tagName).toBe("BUTTON");
    expect(centre.getAttribute("aria-label")).toBe("Ouvrir la carte");
    centre.click();
    expect(o.actif).toBe("carte");
    o.detruire();
  });

  it("centre_inerte_sans_option", () => {
    const o = monter([{ id: "carte", titre: "Carte", resume, ouvrir: () => () => {} }]);
    const centre = document.querySelector<HTMLElement>(".centre")!;
    expect(centre.tagName).toBe("DIV");
    centre.click();
    expect(o.actif).toBeNull();
    o.detruire();
  });
});
