import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { campagne, carte, unite } from "../domaine/essai";
import { Magasin } from "../magasin";
import type { Plan } from "../plans";
import { DUREE_ECLAT_MS, DUREE_ECRIT_MS, DUREE_OUVERTURE_MS, Orbite } from "./orbite";
import { angleCarte, dispositionAccueil, rayonAccueil, tailleCoeur, SEUIL_SERRE } from "./disposition";
import { Paris } from "./paris";

const resume = () => ({ lignes: ["Essai"], chiffres: "" });

function plansFactices(n: number): Plan[] {
  return Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, titre: `Plan ${i + 1}`, resume, arrive: "plan 3" }));
}

function monter(plans: Plan[], options?: { centre?: string; surGeometrie?: (g: { cx: number; cy: number; r: number }) => void }, magasin = new Magasin()) {
  const racine = document.createElement("div");
  document.body.append(racine);
  return new Orbite(racine, plans, magasin, options);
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

  it("ouvrir avec une cible la transmet au plan, et aller() ouvre un autre plan", () => {
    const recus: unknown[] = [];
    const o = monter([
      { id: "a", titre: "A", resume, ouvrir: (_z, _m, nav) => { recus.push(["a", nav.cible]); return () => {}; } },
      { id: "forces", titre: "Forces", resume, ouvrir: (_z, _m, nav) => { recus.push(["forces", nav.cible]); return () => {}; } },
    ]);
    o.ouvrir("a");
    o.ouvrir("forces", { cabale: "Mercure" });
    expect(o.actif).toBe("forces");
    expect(recus).toEqual([["a", undefined], ["forces", { cabale: "Mercure" }]]);
    o.detruire();
  });

  it("le plan peut demander à aller ailleurs par nav.aller", () => {
    let aller: ((id: string, c?: { cabale: string }) => void) | null = null;
    const recus: unknown[] = [];
    const o = monter([
      { id: "a", titre: "A", resume, ouvrir: (_z, _m, nav) => { aller = nav.aller; return () => {}; } },
      { id: "forces", titre: "Forces", resume, ouvrir: (_z, _m, nav) => { recus.push(nav.cible); return () => {}; } },
    ]);
    o.ouvrir("a");
    aller!("forces", { cabale: "Mercure" });
    expect(o.actif).toBe("forces");
    expect(recus).toEqual([{ cabale: "Mercure" }]);
    o.detruire();
  });

  it("un clic dans la zone ouverte d'un plan qui appelle nav.aller ne rouvre pas ce plan", () => {
    let ouvertures = 0;
    const o = monter([
      {
        id: "a", titre: "A", resume,
        ouvrir: (zone, _m, nav) => {
          ouvertures++;
          zone.innerHTML = '<button id="vers-autre">Aller</button>';
          zone.querySelector("button")!.addEventListener("click", () => nav.aller("autre"));
          return () => zone.replaceChildren(); // la zone est vidée : le bouton est détaché avant que le clic remonte
        },
      },
      { id: "autre", titre: "Autre", resume, ouvrir: () => () => {} },
    ]);
    o.ouvrir("a");
    document.getElementById("vers-autre")!.click();
    expect(o.actif).toBe("autre");
    expect(ouvertures).toBe(1);
    o.detruire();
  });

  it("une nouvelle cible rouvre le plan déjà ouvert ; sans cible rien ne change", () => {
    const recus: unknown[] = [];
    let nettoyages = 0;
    const o = monter([{ id: "forces", titre: "Forces", resume, ouvrir: (_z, _m, nav) => { recus.push(nav.cible); return () => { nettoyages++; }; } }]);
    o.ouvrir("forces");
    o.ouvrir("forces");
    expect(recus).toHaveLength(1);
    o.ouvrir("forces", { cabale: "Mercure" });
    expect(recus).toEqual([undefined, { cabale: "Mercure" }]);
    expect(nettoyages).toBe(1);
    o.detruire();
  });

  it("plein_ecran_pose_et_retire_la_classe", () => {
    const o = monter([
      { id: "carte", titre: "Carte", resume, pleinEcran: true, ouvrir: () => () => {} },
      { id: "autre", titre: "Autre", resume, ouvrir: () => () => {} },
    ]);
    const racine = document.body.firstElementChild as HTMLElement;
    o.ouvrir("carte");
    expect(racine.classList.contains("plein-ecran")).toBe(true);
    o.ouvrir("autre"); // passage direct à un autre plan
    expect(racine.classList.contains("plein-ecran")).toBe(false);
    o.ouvrir("carte");
    o.accueil();
    expect(racine.classList.contains("plein-ecran")).toBe(false);
    o.detruire();
  });

  it("plan_ordinaire_sans_plein_ecran", () => {
    const o = monter([{ id: "autre", titre: "Autre", resume, ouvrir: () => () => {} }]);
    o.ouvrir("autre");
    expect((document.body.firstElementChild as HTMLElement).classList.contains("plein-ecran")).toBe(false);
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

  it("taille_du_coeur_posee_sur_la_scene", () => {
    const o = monter(plansFactices(3));
    const scene = document.querySelector<HTMLElement>(".scene")!;
    const taille = (L: number, H: number) => {
      Object.defineProperty(scene, "clientWidth", { value: L, configurable: true });
      Object.defineProperty(scene, "clientHeight", { value: H, configurable: true });
    };
    const attendu = (L: number, H: number) => `${tailleCoeur(dispositionAccueil(3, L, H), L, H)}px`;
    const lu = () => scene.style.getPropertyValue("--taille-coeur");
    expect(lu()).toBe("260px");
    taille(1536, 760);
    o.ouvrir("p2");
    o.accueil();
    expect(lu()).toBe(attendu(1536, 760));
    expect(lu()).not.toBe("260px");
    const pose = lu();
    o.ouvrir("p2");
    taille(900, 500);
    window.dispatchEvent(new Event("resize"));
    expect(lu()).toBe(pose);
    o.accueil();
    expect(lu()).toBe(attendu(900, 500));
    expect(lu()).not.toBe(pose);
    o.detruire();
  });

  it("la disposition pose --echelle-coeur", () => {
    const o = monter(plansFactices(3));
    const scene = document.querySelector<HTMLElement>(".scene")!;
    Object.defineProperty(scene, "clientWidth", { value: 1400, configurable: true });
    Object.defineProperty(scene, "clientHeight", { value: 800, configurable: true });
    window.dispatchEvent(new Event("resize"));
    const coeur = tailleCoeur(dispositionAccueil(3, 1400, 800), 1400, 800);
    expect(scene.style.getPropertyValue("--echelle-coeur")).toBe(String(coeur / 470));
    o.detruire();
  });

  it("scene_serree_sous_le_seuil", () => {
    const o = monter(plansFactices(3));
    const scene = document.querySelector<HTMLElement>(".scene")!;
    const taille = (L: number, H: number) => {
      Object.defineProperty(scene, "clientWidth", { value: L, configurable: true });
      Object.defineProperty(scene, "clientHeight", { value: H, configurable: true });
      window.dispatchEvent(new Event("resize"));
    };
    taille(1072, SEUIL_SERRE - 1);
    expect(scene.classList.contains("serre")).toBe(true);
    taille(1372, SEUIL_SERRE);
    expect(scene.classList.contains("serre")).toBe(false);
    o.detruire();
  });

  it("scene_serree_quand_les_cartes_sont_trop_basses", () => {
    const taille = (scene: HTMLElement, L: number, H: number) => {
      Object.defineProperty(scene, "clientWidth", { value: L, configurable: true });
      Object.defineProperty(scene, "clientHeight", { value: H, configurable: true });
      window.dispatchEvent(new Event("resize"));
    };
    const o9 = monter(plansFactices(9));
    const s9 = document.querySelector<HTMLElement>(".scene")!;
    taille(s9, 1242, 647);
    expect(s9.classList.contains("serre")).toBe(true);
    o9.detruire();
    document.body.replaceChildren();
    const o8 = monter(plansFactices(8));
    const s8 = document.querySelector<HTMLElement>(".scene")!;
    taille(s8, 1882, 1007);
    expect(s8.classList.contains("serre")).toBe(false);
    o8.detruire();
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

describe("Orbite : Paris du centre", () => {
  const plansCarte = (): Plan[] => [{ id: "carte", titre: "Carte", resume, ouvrir: () => () => {} }];
  const prevenir = (m: Magasin) => (m as unknown as { prevenir(): void }).prevenir();
  const dimensionner = (L: number, H: number, x = 0, y = 0) => {
    const scene = document.querySelector<HTMLElement>(".scene")!;
    Object.defineProperty(scene, "clientWidth", { value: L, configurable: true });
    Object.defineProperty(scene, "clientHeight", { value: H, configurable: true });
    scene.getBoundingClientRect = () => ({ left: x, top: y, width: L, height: H, right: x + L, bottom: y + H, x, y, toJSON() {} });
  };
  afterEach(() => { vi.restoreAllMocks(); });

  it("cartes_portent_leur_rang_d_arrivee", () => {
    const o = monter(plansFactices(6));
    const c = [...document.querySelectorAll<HTMLElement>(".carte-plan")];
    expect(c.map((x) => x.style.getPropertyValue("--n"))).toEqual(["0", "1", "2", "3", "4", "5"]);
    c.forEach((x, i) => {
      expect(parseFloat(x.style.getPropertyValue("--dx"))).toBeCloseTo(-22 * Math.cos(angleCarte(i, 6)), 1);
      expect(parseFloat(x.style.getPropertyValue("--dy"))).toBeCloseTo(-22 * Math.sin(angleCarte(i, 6)), 1);
    });
    expect(document.querySelectorAll(".anneaux .naissance")).toHaveLength(2);
    o.detruire();
  });

  it("le cœur contient Paris, pas de canvas", () => {
    const o = monter(plansCarte(), { centre: "carte" });
    const coeur = document.querySelector<HTMLElement>(".coeur")!;
    expect(coeur.getAttribute("aria-hidden")).toBe("true");
    expect(coeur.querySelector(".paris svg")).not.toBeNull();
    expect(coeur.querySelector(".paris .legende")).not.toBeNull();
    expect(coeur.querySelector("canvas")).toBeNull();
    expect(coeur.querySelector(".coeur-relief")).toBeNull();
    expect(coeur.nextElementSibling).toBe(document.querySelector(".centre"));
    o.detruire();
  });

  it("anneaux : runes pour le ciel, lettres N E S O pour le plan", () => {
    const o = monter(plansCarte(), { centre: "carte" });
    expect(document.querySelector(".coeur .runes")).not.toBeNull();
    expect([...document.querySelectorAll(".coeur .vents text")].map((t) => t.textContent)).toEqual(["N", "E", "S", "O"]);
    expect(document.querySelectorAll(".coeur .graduations line")).toHaveLength(72);
    expect(document.querySelectorAll(".coeur .graduations line.cardinal")).toHaveLength(4);
    o.detruire();
  });

  it("la carte du centre suit le magasin", () => {
    const maj = vi.spyOn(Paris.prototype, "maj");
    const m = new Magasin();
    const o = monter(plansCarte(), { centre: "carte" }, m);
    expect(maj).toHaveBeenCalledTimes(1);
    expect(maj).toHaveBeenLastCalledWith(null);
    const k = carte({ version: 5 });
    m.appliquerCarte(k);
    expect(maj).toHaveBeenCalledTimes(2);
    expect(maj).toHaveBeenLastCalledWith(k);
    prevenir(m); // même version : rien
    expect(maj).toHaveBeenCalledTimes(2);
    o.detruire();
  });

  it("deux_objets_de_meme_version_une_seule_maj", () => {
    const maj = vi.spyOn(Paris.prototype, "maj");
    const m = new Magasin();
    m.carte = carte({ version: 3 });
    const o = monter(plansCarte(), { centre: "carte" }, m);
    m.carte = { ...m.carte! }; prevenir(m);
    m.carte = { ...m.carte! }; prevenir(m);
    expect(maj).toHaveBeenCalledTimes(1);
    o.detruire();
  });

  it("plan ouvert : aucune maj, rattrapage au retour à l'accueil", () => {
    const maj = vi.spyOn(Paris.prototype, "maj");
    const m = new Magasin();
    const o = monter(plansCarte(), { centre: "carte" }, m);
    expect(maj).toHaveBeenCalledTimes(1);
    o.ouvrir("carte");
    m.appliquerCarte(carte({ version: 9 }));
    m.appliquerCarte(carte({ version: 10 }));
    expect(maj).toHaveBeenCalledTimes(1);
    o.accueil();
    expect(maj).toHaveBeenCalledTimes(2);
    expect(maj).toHaveBeenLastCalledWith(m.carte);
    o.ouvrir("carte");
    o.accueil();
    expect(maj).toHaveBeenCalledTimes(2);
    o.detruire();
  });

  it("clic sur Paris ouvre le plan du centre", () => {
    const o = monter(plansCarte(), { centre: "carte" });
    expect(document.querySelector(".coeur")!.classList.contains("cliquable")).toBe(true);
    document.querySelector<HTMLElement>(".coeur .paris svg")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(o.actif).toBe("carte");
    o.detruire();
  });

  it("Paris n'est pas focalisable : au clavier, le bouton de la date ouvre le plan", () => {
    const o = monter(plansCarte(), { centre: "carte" });
    expect(document.querySelector(".coeur")!.querySelectorAll("button, [tabindex]")).toHaveLength(0);
    const bouton = document.querySelector<HTMLElement>("button.centre")!;
    expect(bouton.getAttribute("aria-label")).toBe("Ouvrir la carte");
    bouton.click();
    expect(o.actif).toBe("carte");
    o.detruire();
  });

  it("Paris inerte sans plan du centre", () => {
    const o = monter(plansCarte());
    expect(document.querySelector(".coeur")!.classList.contains("cliquable")).toBe(false);
    document.querySelector<HTMLElement>(".coeur .paris svg")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    expect(o.actif).toBeNull();
    o.detruire();
  });

  it("surGeometrie reçoit le centre et le rayon, à l'accueil seulement", () => {
    const racine = document.createElement("div");
    document.body.append(racine);
    const g: { cx: number; cy: number; r: number }[] = [];
    const o = new Orbite(racine, plansFactices(3), new Magasin(), { surGeometrie: (x) => g.push(x) });
    expect(g).toHaveLength(1); // jsdom : scène sans taille
    dimensionner(1400, 800, 20, 100);
    window.dispatchEvent(new Event("resize"));
    expect(g).toHaveLength(2);
    expect(g[1]).toEqual({ cx: 720, cy: 500, r: rayonAccueil(3, 1400, 800) });
    o.ouvrir("p2");
    window.dispatchEvent(new Event("resize"));
    expect(g).toHaveLength(2);
    o.accueil();
    expect(g).toHaveLength(3);
    o.detruire();
  });

  it("Paris.taille reçoit 0,84 fois la taille du cœur à chaque disposition de l'accueil", () => {
    const taille = vi.spyOn(Paris.prototype, "taille");
    const o = monter(plansFactices(3));
    expect(taille).toHaveBeenLastCalledWith(expect.closeTo(0.84 * 260, 5));
    dimensionner(1536, 760);
    window.dispatchEvent(new Event("resize"));
    const coeur = tailleCoeur(dispositionAccueil(3, 1536, 760), 1536, 760);
    expect(taille).toHaveBeenLastCalledWith(expect.closeTo(0.84 * coeur, 5));
    const n = taille.mock.calls.length;
    o.ouvrir("p2");
    expect(taille).toHaveBeenCalledTimes(n); // plan ouvert : rien
    o.detruire();
  });

  it("detruire détruit Paris", () => {
    const detruire = vi.spyOn(Paris.prototype, "detruire");
    const o = monter(plansCarte(), { centre: "carte" });
    o.detruire();
    expect(detruire).toHaveBeenCalledTimes(1);
  });
});

describe("Orbite : ouverture en fondu enchaîné", () => {
  const carteDe = (id: string) => document.querySelector<HTMLElement>(`.carte-plan[data-plan="${id}"]`)!;

  afterEach(() => {
    vi.useRealTimers();
  });

  it("ouverture_garde_la_place_du_resume", () => {
    // Le résumé qui s'efface reste là où il était, sous le titre, au lieu de passer dessus.
    const o = monter(plansFactices(3));
    const red = carteDe("p1").querySelector<HTMLElement>(".reduit")!;
    Object.defineProperty(red, "offsetTop", { configurable: true, get: () => (carteDe("p1").classList.contains("actif") ? 0 : 34) });
    o.ouvrir("p1");
    expect(carteDe("p1").style.getPropertyValue("--haut-reduit")).toBe("34px");
    o.detruire();
  });

  it("ouverture_classe_passagere", () => {
    vi.useFakeTimers();
    const o = monter(plansFactices(3));
    o.ouvrir("p1");
    expect(carteDe("p1").classList.contains("ouverture")).toBe(true);
    vi.advanceTimersByTime(DUREE_OUVERTURE_MS);
    expect(carteDe("p1").classList.contains("ouverture")).toBe(false);
    o.detruire();
  });

  it("ouverture_echange_rapide", () => {
    vi.useFakeTimers();
    const o = monter(plansFactices(3));
    o.ouvrir("p1");
    vi.advanceTimersByTime(100);
    o.ouvrir("p2");
    expect(carteDe("p1").classList.contains("ouverture")).toBe(false);
    expect(carteDe("p2").classList.contains("ouverture")).toBe(true);
    vi.advanceTimersByTime(100);
    o.accueil();
    expect(document.querySelectorAll(".ouverture")).toHaveLength(0);
    expect(vi.getTimerCount()).toBe(0);
    o.detruire();
  });

  it("detruire_annule_la_minuterie_d_ouverture", () => {
    vi.useFakeTimers();
    const o = monter(plansFactices(3));
    vi.advanceTimersByTime(50); // laisse passer le requestAnimationFrame du constructeur (classe « anime »)
    o.ouvrir("p1");
    expect(vi.getTimerCount()).toBe(1);
    o.detruire();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("focus_immediat_a_l_ouverture", () => {
    vi.useFakeTimers();
    const o = monter([{
      id: "p1", titre: "Plan 1", resume, focus: "#champ",
      ouvrir: (zone) => { zone.innerHTML = '<input id="champ">'; return () => zone.replaceChildren(); },
    }]);
    o.ouvrir("p1");
    expect(document.activeElement?.id).toBe("champ");
    o.detruire();
  });
});

describe("Orbite : avance de la date", () => {
  const plansCarte = (): Plan[] => [{ id: "p1", titre: "Plan 1", resume, ouvrir: () => () => {} }];
  const cran = () => document.querySelector<SVGGElement>(".anneaux .cran")!;
  const date = () => document.querySelector<HTMLElement>(".date-jeu")!;
  function depart() {
    const m = new Magasin();
    m.appliquer(campagne({ version: 1, date_jeu: "2019-04-20" }));
    const o = monter(plansCarte(), undefined, m);
    return { m, o };
  }

  it("date_premiere_valeur_sans_effet", () => {
    const { o } = depart();
    expect(date().classList.contains("ecrit")).toBe(false);
    expect(cran().style.transform).toBe("");
    o.detruire();
  });

  it("date_avancee_a_l_accueil", () => {
    const { m, o } = depart();
    m.appliquer(campagne({ version: 2, date_jeu: "2019-04-21" }));
    expect(date().classList.contains("ecrit")).toBe(true);
    expect(cran().style.transform).toBe("rotate(15deg)");
    o.detruire();
  });

  it("date_plafond_et_recul", () => {
    const { m, o } = depart();
    m.appliquer(campagne({ version: 2, date_jeu: "2019-04-21" })); // +1 : 15°
    m.appliquer(campagne({ version: 3, date_jeu: "2019-05-21" })); // +30 jours : plafonné à 6 crans
    expect(cran().style.transform).toBe("rotate(105deg)");
    m.appliquer(campagne({ version: 4, date_jeu: "2019-05-20" }));
    expect(cran().style.transform).toBe("rotate(90deg)");
    o.detruire();
  });

  it("date_changee_plan_ouvert_rejouee_a_l_accueil", () => {
    const { m, o } = depart();
    o.ouvrir("p1");
    m.appliquer(campagne({ version: 2, date_jeu: "2019-04-21" }));
    m.appliquer(campagne({ version: 3, date_jeu: "2019-04-22" }));
    expect(cran().style.transform).toBe("");
    o.accueil();
    expect(date().classList.contains("ecrit")).toBe(true);
    expect(cran().style.transform).toBe("rotate(30deg)");
    o.detruire();
  });

  it("date_revenue_a_sa_valeur_pendant_l_ouverture_sans_effet", () => {
    const { m, o } = depart();
    o.ouvrir("p1");
    m.appliquer(campagne({ version: 2, date_jeu: "2019-04-21" }));
    m.appliquer(campagne({ version: 3, date_jeu: "2019-04-20" }));
    o.accueil();
    expect(date().classList.contains("ecrit")).toBe(false);
    expect(cran().style.transform).toBe("");
    o.detruire();
  });

  it("ecrit_retire_apres_la_duree", () => {
    vi.useFakeTimers();
    const { m, o } = depart();
    vi.advanceTimersByTime(50);
    m.appliquer(campagne({ version: 2, date_jeu: "2019-04-21" }));
    expect(date().classList.contains("ecrit")).toBe(true);
    vi.advanceTimersByTime(DUREE_ECRIT_MS);
    expect(date().classList.contains("ecrit")).toBe(false);
    o.ouvrir("p1");
    o.accueil();
    expect(date().classList.contains("ecrit")).toBe(false);
    o.detruire();
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });

  it("centre_non_reconstruit_si_inchange", () => {
    const { m, o } = depart();
    const avant = date();
    m.appliquerUnites({ version: 2, unites: { u1: unite() }, date_jeu: "2019-04-20" });
    expect(date()).toBe(avant);
    o.detruire();
  });
});

describe("Orbite : éclat d'une ligne qui change", () => {
  const plans: Plan[] = [
    { id: "p1", titre: "Plan 1", resume: (d) => ({ lignes: ["Fixe", d.c?.date_jeu ?? "attente"], chiffres: String(d.c?.version ?? "") }), ouvrir: () => () => {} },
    { id: "p2", titre: "Plan 2", resume },
  ];
  const m = new Magasin();
  const racine = document.createElement("div");
  let o: Orbite;
  beforeEach(() => { document.body.append(racine); }); // les quatre premiers tests s'enchaînent sur la même scène
  it("eclat_pas_aux_premieres_donnees", () => {
    o = new Orbite(racine, plans, m); // rendu « attente »
    m.appliquer(campagne({ version: 1, date_jeu: "2019-04-20" }));
    expect(document.querySelectorAll(".eclat")).toHaveLength(0);
  });
  it("eclat_sur_les_lignes_changees_seulement", () => {
    m.appliquer(campagne({ version: 2, date_jeu: "2019-04-20" }));
    const e = [...document.querySelectorAll(".carte-plan[data-plan=p1] .eclat")];
    expect(e.map((x) => x.className)).toEqual(["chiffres eclat"]); // « Fixe » et la date n'ont pas changé
  });
  it("eclat_pas_apres_une_erreur", () => {
    m.erreur = "Serveur injoignable";
    m.appliquer(campagne({ version: 3, date_jeu: "2019-04-21" }));
    m.erreur = null;
    m.appliquer(campagne({ version: 4, date_jeu: "2019-04-22" }));
    expect(document.querySelectorAll(".eclat")).toHaveLength(0);
  });
  it("resume_inchange_non_reconstruit", () => {
    const avant = document.querySelector(".carte-plan[data-plan=p2] .ligne-forte"); // p2 : résumé constant
    m.appliquer(campagne({ version: 5, date_jeu: "2019-04-23" }));
    expect(document.querySelector(".carte-plan[data-plan=p2] .ligne-forte")).toBe(avant);
    o.detruire();
  });
  it("eclat_retire_apres_la_duree", () => {
    vi.useFakeTimers();
    const m2 = new Magasin();
    m2.appliquer(campagne({ version: 1, date_jeu: "2019-04-20" }));
    const o2 = monter(plans, undefined, m2);
    m2.appliquer(campagne({ version: 2, date_jeu: "2019-04-20" }));
    expect(document.querySelectorAll(".eclat")).toHaveLength(1);
    m2.appliquer(campagne({ version: 3, date_jeu: "2019-04-20" })); // nouvel éclat du même plan : une seule minuterie
    vi.advanceTimersByTime(DUREE_ECLAT_MS);
    expect(document.querySelectorAll(".eclat")).toHaveLength(0);
    m2.appliquer(campagne({ version: 4, date_jeu: "2019-04-20" }));
    o2.detruire();
    expect(vi.getTimerCount()).toBe(0);
    vi.useRealTimers();
  });
});

describe("Orbite : contenu des cartes", () => {
  const planAvec = (resumeEssai: Plan["resume"]): Plan[] => [{ id: "p1", titre: "Plan 1", resume: resumeEssai, ouvrir: () => () => {} }];
  const reduit = () => document.querySelector<HTMLElement>(".carte-plan[data-plan=p1] .reduit")!;

  it("la carte montre une jauge quand le résumé en porte une", () => {
    monter(planAvec(() => ({ lignes: ["Fait", "Appui"], chiffres: "1", jauge: { part: 0.366, teinte: "chaleur" } })));
    const jauge = reduit().querySelector<HTMLElement>("div.jauge")!;
    expect(jauge.dataset.teinte).toBe("chaleur");
    expect(jauge.querySelector("i")!.getAttribute("style")).toBe("width:37%");
  });

  it("pas de jauge sans jauge", () => {
    monter(planAvec(resume));
    expect(reduit().querySelector(".jauge")).toBeNull();
  });

  it("la part de la jauge est bornée de 0 à 100 %", () => {
    monter(planAvec(() => ({ lignes: ["Fait"], chiffres: "", jauge: { part: 3, teinte: "accent" } })));
    expect(reduit().querySelector("i")!.getAttribute("style")).toBe("width:100%");
  });

  it("alerte : pastille hachurée devant l'appui", () => {
    monter(planAvec(() => ({ lignes: ["9e à trancher", "Bleus et Rouges à égalité"], chiffres: "", alerte: true })));
    const appui = reduit().querySelector(".ligne")!;
    expect(appui.classList.contains("alerte")).toBe(true);
    const pastille = appui.firstElementChild!;
    expect(pastille.matches("span.pastille-alerte")).toBe(true);
    expect(pastille.getAttribute("aria-hidden")).toBe("true");
    expect(appui.textContent).toBe("Bleus et Rouges à égalité");
  });

  it("sans alerte : pas de pastille", () => {
    monter(planAvec(() => ({ lignes: ["Fait", "Appui"], chiffres: "" })));
    expect(reduit().querySelector(".pastille-alerte")).toBeNull();
  });

  it("le texte du résumé est échappé et une troisième ligne n'est pas affichée", () => {
    monter(planAvec(() => ({ lignes: ["<b>x</b>", "Appui", "Troisième"], chiffres: "" })));
    expect(reduit().querySelector("b")).toBeNull();
    expect(reduit().textContent).not.toContain("Troisième");
  });

  it("l'éclat joue quand une ligne change même avec une jauge", () => {
    const m = new Magasin();
    m.appliquer(campagne({ version: 1, date_jeu: "2019-04-20" }));
    monter(planAvec((d) => ({ lignes: ["Fait", d.c?.date_jeu ?? ""], chiffres: "", jauge: { part: 0.5, teinte: "accent" } })), undefined, m);
    m.appliquer(campagne({ version: 2, date_jeu: "2019-04-21" }));
    expect([...reduit().querySelectorAll(".eclat")].map((x) => x.textContent)).toEqual(["2019-04-21"]);
  });

  it("une jauge qui change sans changer les textes réécrit la carte", () => {
    const m = new Magasin();
    m.appliquer(campagne({ version: 1 }));
    monter(planAvec((d) => ({ lignes: ["Fait"], chiffres: "", jauge: { part: (d.c?.version ?? 0) / 10, teinte: "accent" } })), undefined, m);
    m.appliquer(campagne({ version: 5 }));
    expect(reduit().querySelector("i")!.getAttribute("style")).toBe("width:50%");
  });
});
