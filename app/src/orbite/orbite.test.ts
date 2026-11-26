import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GEO } from "../domaine/carte";
import { campagne, carte, lieu, quartier, unite } from "../domaine/essai";
import type { Relief, FabriqueRelief, OptionsRelief } from "../holo/relief";
import type { SceneParis } from "../holo/scene";
import { Magasin } from "../magasin";
import type { Plan } from "../plans";
import { DUREE_ECLAT_MS, DUREE_ECRIT_MS, DUREE_OUVERTURE_MS, Orbite } from "./orbite";
import { angleCarte, dispositionAccueil, tailleCoeur, SEUIL_SERRE } from "./disposition";

const resume = () => ({ lignes: ["Essai"], chiffres: "" });

function plansFactices(n: number): Plan[] {
  return Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, titre: `Plan ${i + 1}`, resume, arrive: "plan 3" }));
}

function monter(plans: Plan[], options?: { centre?: string; relief?: FabriqueRelief }, magasin = new Magasin()) {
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

  it("centre_inerte_sans_option", () => {
    const o = monter([{ id: "carte", titre: "Carte", resume, ouvrir: () => () => {} }]);
    const centre = document.querySelector<HTMLElement>(".centre")!;
    expect(centre.tagName).toBe("DIV");
    centre.click();
    expect(o.actif).toBeNull();
    o.detruire();
  });
});

describe("Orbite : relief du centre", () => {
  const plansCarte = (): Plan[] => [{ id: "carte", titre: "Carte", resume, ouvrir: () => () => {} }];
  function fauxRelief() {
    const j = { fabrique: 0, boite: null as HTMLElement | null, options: null as OptionsRelief | null,
      maj: [] as SceneParis[], pauses: [] as boolean[], detruit: 0 };
    const relief: Relief = {
      maj: (s) => { j.maj.push(s); }, pause: (p) => { j.pauses.push(p); }, zoomer() {}, recentrer() {},
      detruire: () => { j.detruit++; },
    };
    const fabrique: FabriqueRelief = (boite, o) => { j.fabrique++; j.boite = boite; j.options = o; return relief; };
    return { j, fabrique };
  }

  it("cartes_portent_leur_rang_d_arrivee", () => {
    const { fabrique } = fauxRelief();
    const o = monter(plansFactices(6), { relief: fabrique });
    const c = [...document.querySelectorAll<HTMLElement>(".carte-plan")];
    expect(c.map((x) => x.style.getPropertyValue("--n"))).toEqual(["0", "1", "2", "3", "4", "5"]);
    c.forEach((x, i) => {
      expect(parseFloat(x.style.getPropertyValue("--dx"))).toBeCloseTo(-22 * Math.cos(angleCarte(i, 6)), 1);
      expect(parseFloat(x.style.getPropertyValue("--dy"))).toBeCloseTo(-22 * Math.sin(angleCarte(i, 6)), 1);
    });
    expect(document.querySelectorAll(".anneaux .naissance")).toHaveLength(2);
    o.detruire();
  });

  it("relief_cree_au_centre", () => {
    const { j, fabrique } = fauxRelief();
    const o = monter(plansCarte(), { centre: "carte", relief: fabrique });
    expect(j.fabrique).toBe(1);
    expect(j.boite).toBe(document.querySelector(".coeur-relief"));
    expect(j.options).toEqual({ mode: "centre", surPerte: expect.any(Function) });
    expect(document.querySelector(".coeur")!.getAttribute("aria-hidden")).toBe("true");
    expect(document.querySelector(".coeur .runes")).not.toBeNull();
    expect(document.querySelector(".coeur")!.nextElementSibling).toBe(document.querySelector(".centre"));
    o.detruire();
  });

  it("relief_du_centre_sans_lieux", () => {
    const { j, fabrique } = fauxRelief();
    const m = new Magasin();
    m.appliquerCarte(carte({ version: 2, lieux: { l1: lieu({ lon: 2.35, lat: 48.86, pj: true }) } }));
    const o = monter(plansCarte(), { centre: "carte", relief: fabrique }, m);
    expect(j.maj[j.maj.length - 1].lieux).toEqual([]);
    o.detruire();
  });

  it("clic_sur_le_relief_ouvre_la_carte", () => {
    const { fabrique } = fauxRelief();
    const o = monter(plansCarte(), { centre: "carte", relief: fabrique });
    const boite = document.querySelector<HTMLElement>(".coeur-relief")!;
    expect(document.querySelector(".coeur")!.classList.contains("cliquable")).toBe(true);
    boite.click();
    expect(o.actif).toBe("carte");
    o.detruire();
  });

  it("relief_inerte_sans_plan_du_centre", () => {
    const { fabrique } = fauxRelief();
    const o = monter(plansCarte(), { relief: fabrique });
    expect(document.querySelector(".coeur")!.classList.contains("cliquable")).toBe(false);
    document.querySelector<HTMLElement>(".coeur-relief")!.click();
    expect(o.actif).toBeNull();
    o.detruire();
  });

  it("relief_en_pause_plan_ouvert", () => {
    const { j, fabrique } = fauxRelief();
    const o = monter(plansCarte(), { centre: "carte", relief: fabrique });
    o.ouvrir("carte");
    expect(j.pauses).toEqual([true]);
    o.accueil();
    expect(j.pauses).toEqual([true, false]);
    o.detruire();
  });

  it("relief_suit_la_carte", () => {
    const { j, fabrique } = fauxRelief();
    const m = new Magasin();
    const code = Object.keys(GEO.qu)[0];
    const o = monter(plansCarte(), { centre: "carte", relief: fabrique }, m);
    expect(j.maj).toHaveLength(1);
    m.appliquerCarte(carte({
      version: 5,
      factions: { "essai-a": { nom: "Faction d'essai", couleur: "#123456", groupe: "Autres", motif: "", ordre: 1 } },
      quartiers: { [code]: quartier({ ar: GEO.qu[code].ar, controle: "essai-a" }) },
    }));
    expect(j.maj).toHaveLength(2);
    expect(j.maj[1].quartiers.find((q) => q.code === code)!.couleur).toBe("#123456");
    (m as unknown as { prevenir(): void }).prevenir(); // même carte : pas de nouvelle maj
    expect(j.maj).toHaveLength(2);
    o.detruire();
  });

  it("relief_detruit", () => {
    const { j, fabrique } = fauxRelief();
    const o = monter(plansCarte(), { centre: "carte", relief: fabrique });
    o.detruire();
    expect(j.detruit).toBe(1);
  });

  it("relief_perdu_date_seule", () => {
    const { j, fabrique } = fauxRelief();
    const o = monter(plansCarte(), { centre: "carte", relief: fabrique });
    j.options!.surPerte!();
    expect(j.detruit).toBe(1);
    o.ouvrir("carte");
    o.accueil();
    o.detruire();
    expect(j.pauses).toEqual([]);
    expect(j.detruit).toBe(1);
  });

  it("fabrique_qui_leve_date_seule", () => {
    const o = monter(plansCarte(), { centre: "carte", relief: () => { throw new Error("WebGL"); } });
    expect(document.querySelector(".coeur")).toBeNull();
    expect(document.querySelector(".centre")!.textContent).toContain("En attente du serveur");
    o.detruire();
  });

  it("perte_pendant_la_fabrique_detruit_le_relief", () => {
    const { j } = fauxRelief();
    let o!: Orbite;
    const fabrique: FabriqueRelief = (_b, opt) => {
      opt.surPerte!();
      return { maj() {}, pause() {}, zoomer() {}, recentrer() {}, detruire: () => { j.detruit++; } };
    };
    o = monter(plansCarte(), { centre: "carte", relief: fabrique });
    expect(j.detruit).toBe(1);
    expect(document.querySelector(".coeur")).toBeNull();
    o.detruire();
    expect(j.detruit).toBe(1);
  });

  it("maj_qui_leve_laisse_les_resumes", () => {
    let detruit = 0;
    const fabrique: FabriqueRelief = () => ({
      maj() { throw new Error("maj"); }, pause() {}, zoomer() {}, recentrer() {}, detruire: () => { detruit++; },
    });
    const m = new Magasin();
    const o = monter([{ id: "carte", titre: "Carte", resume: () => ({ lignes: ["Résumé essai"], chiffres: "" }), ouvrir: () => () => {} }], { centre: "carte", relief: fabrique }, m);
    expect(detruit).toBe(1);
    expect(document.querySelector(".coeur")).toBeNull();
    expect(document.querySelector(".reduit")!.textContent).toContain("Résumé essai");
    o.detruire();
  });

  it("maj_qui_leve_plus_tard_laisse_les_resumes", () => {
    let leve = false, detruit = 0;
    const fabrique: FabriqueRelief = () => ({
      maj() { if (leve) throw new Error("maj"); }, pause() {}, zoomer() {}, recentrer() {}, detruire: () => { detruit++; },
    });
    const m = new Magasin();
    const o = monter([{ id: "carte", titre: "Carte", resume: () => ({ lignes: [`Version ${m.carte?.version ?? 0}`], chiffres: "" }), ouvrir: () => () => {} }], { centre: "carte", relief: fabrique }, m);
    leve = true;
    m.appliquerCarte(carte({ version: 7 }));
    expect(detruit).toBe(1);
    expect(document.querySelector(".coeur")).toBeNull();
    expect(document.querySelector(".reduit")!.textContent).toContain("Version 7");
    o.detruire();
  });

  it("deux_objets_de_meme_version_une_seule_maj", () => {
    const { j, fabrique } = fauxRelief();
    const m = new Magasin();
    m.carte = carte({ version: 3 });
    const o = monter(plansCarte(), { centre: "carte", relief: fabrique }, m);
    expect(j.maj).toHaveLength(1);
    m.carte = { ...m.carte! };
    (m as unknown as { prevenir(): void }).prevenir();
    m.carte = { ...m.carte! };
    (m as unknown as { prevenir(): void }).prevenir();
    expect(j.maj).toHaveLength(1);
    o.detruire();
  });

  it("plan_ouvert_aucune_maj_puis_une_a_l_accueil", () => {
    const { j, fabrique } = fauxRelief();
    const m = new Magasin();
    const o = monter(plansCarte(), { centre: "carte", relief: fabrique }, m);
    expect(j.maj).toHaveLength(1);
    o.ouvrir("carte");
    m.appliquerCarte(carte({ version: 9 }));
    m.appliquerCarte(carte({ version: 10 }));
    expect(j.maj).toHaveLength(1);
    o.accueil();
    expect(j.maj).toHaveLength(2);
    o.ouvrir("carte");
    o.accueil();
    expect(j.maj).toHaveLength(2);
    o.detruire();
  });

  it("sans_webgl_date_seule", () => {
    const o = monter(plansCarte(), { centre: "carte", relief: () => null });
    const centre = document.querySelector<HTMLElement>(".centre")!;
    expect(centre.textContent).toContain("En attente du serveur");
    centre.click();
    expect(o.actif).toBe("carte");
    o.detruire();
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
  const fabrique: FabriqueRelief = () => ({ maj() {}, pause() {}, zoomer() {}, recentrer() {}, detruire() {} });
  const cran = () => document.querySelector<SVGGElement>(".anneaux .cran")!;
  const date = () => document.querySelector<HTMLElement>(".date-jeu")!;
  function depart() {
    const m = new Magasin();
    m.appliquer(campagne({ version: 1, date_jeu: "2019-04-20" }));
    const o = monter(plansCarte(), { relief: fabrique }, m);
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
