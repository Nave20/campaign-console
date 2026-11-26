import { describe, expect, it, vi } from "vitest";
import { ErreurServeur, type Api } from "../api";
import { campagne, front, presage } from "../domaine/essai";
import { Magasin } from "../magasin";
import type { Campagne } from "../types";
import { ouvrirFronts } from "./fronts";

function monter(c: Campagne) {
  const m = new Magasin();
  m.appliquer(c);
  const api = {
    ecrireDocument: vi.fn(async () => c),
    ecrireEtat: vi.fn(async () => c),
    reglerChaleur: vi.fn(async () => c),
    reglerChauffe: vi.fn(async () => c),
    creerDecision: vi.fn(),
    supprimerDocument: vi.fn(),
  };
  const zone = document.createElement("div");
  document.body.replaceChildren(zone);
  const fin = ouvrirFronts(zone, m, api as unknown as Api);
  return { m, api, zone, fin };
}

const essai = (c: Partial<Campagne> = {}) =>
  campagne({
    date_jeu: "2019-04-20",
    fronts: {
      fa: front({ code: "FA", titre: "Front d'essai A", presages: [presage({ t: "Premier", prevu: "2019-04-24" }), presage({ t: "Second", prevu: "2019-05", bloque: true })] }),
      fb: front({ code: "FB", titre: "Front d'essai B", groupe: "Stratégique", ordre: 1 }),
    },
    ...c,
  });

const bouton = (zone: HTMLElement, texte: string) =>
  [...zone.querySelectorAll("button")].find((b) => b.textContent?.trim() === texte)!;

const attendre = () => new Promise((r) => setTimeout(r, 0));

describe("plan Fronts", () => {
  it("déclencher envoie le front complet puis le dernier événement", async () => {
    const { zone, api } = monter(essai());
    zone.querySelector<HTMLButtonElement>("[data-sel='fa']")!.click();
    zone.querySelector<HTMLButtonElement>("[data-declencher='0']")!.click();
    await attendre();
    const [col, id, doc] = api.ecrireDocument.mock.calls[0] as unknown as [string, string, { presages: Array<{ fait: boolean; date: string }>; titre: string }];
    expect([col, id]).toEqual(["fronts", "fa"]);
    expect(doc.presages[0]).toMatchObject({ fait: true, date: "2019-04-20" });
    expect(doc.presages[1]).toMatchObject({ bloque: true, fait: false });
    expect(doc.titre).toBe("Front d'essai A");
    const etat = api.ecrireEtat.mock.calls[0] as unknown as [{ dernier: { texte: string; front: string } }];
    expect(etat[0].dernier.texte.startsWith("Présage déclenché : ")).toBe(true);
    expect(etat[0].dernier.front).toBe("fa");
  });

  it("un présage bloqué refuse d'être déclenché", async () => {
    const { zone, api } = monter(essai());
    zone.querySelector<HTMLButtonElement>("[data-sel='fa']")!.click();
    zone.querySelector<HTMLButtonElement>("[data-declencher='1']")!.click();
    await attendre();
    expect(api.ecrireDocument).not.toHaveBeenCalled();
    expect(zone.querySelector("[role=alert]")!.textContent).toBe("Ce présage est bloqué : débloque-le d'abord.");
  });

  it("+1 semaine reste bornée à la fin de la campagne", async () => {
    const { zone, api } = monter(essai({ date_jeu: "2020-04-28" }));
    bouton(zone, "+1 semaine").click();
    await attendre();
    expect(api.ecrireEtat).toHaveBeenCalledWith({ date_jeu: "2020-04-30" });
  });

  it("une erreur du serveur s'affiche", async () => {
    const { zone, api } = monter(essai());
    api.ecrireDocument.mockRejectedValueOnce(new ErreurServeur(400, "statut : valeur inconnue"));
    zone.querySelector<HTMLButtonElement>("[data-sel='fa']")!.click();
    zone.querySelector<HTMLButtonElement>("[data-declencher='0']")!.click();
    await attendre();
    await attendre();
    expect(zone.querySelector("[role=alert]")!.textContent).toBe("statut : valeur inconnue");
  });

  it("changer le statut", async () => {
    const { zone, api } = monter(essai());
    zone.querySelector<HTMLButtonElement>("[data-sel='fa']")!.click();
    const sel = zone.querySelector<HTMLSelectElement>("select[data-statut]")!;
    sel.value = "resolu";
    sel.dispatchEvent(new Event("change", { bubbles: true }));
    await attendre();
    const doc = (api.ecrireDocument.mock.calls[0] as unknown as [string, string, { statut: string }])[2];
    expect(doc.statut).toBe("resolu");
    await attendre();
    const etat = api.ecrireEtat.mock.calls[0] as unknown as [{ dernier: { texte: string } }];
    expect(etat[0].dernier.texte).toBe("Statut : Résolu");
  });

  it("le nettoyage désabonne la zone", () => {
    const { zone, m, fin } = monter(essai());
    fin();
    m.appliquer(essai({ version: 99 }));
    expect(zone.childElementCount).toBe(0);
  });

  it("pas de rendu si seule une autre donnée change", () => {
    const { zone, m } = monter(essai());
    const avant = zone.querySelector(".fronts");
    m.unites = { version: 42, unites: {}, date_jeu: "2019-04-20" };
    (m as unknown as { prevenir: () => void }).prevenir();
    expect(zone.querySelector(".fronts")).toBe(avant);
  });

  it("le focus clavier revient sur le bouton après une action", async () => {
    const { zone, m, api } = monter(essai());
    api.ecrireEtat.mockImplementationOnce(async () => essai({ version: 7, date_jeu: "2019-04-21" }));
    const b = bouton(zone, "+1 jour");
    b.focus();
    b.click();
    await attendre();
    expect(m.campagne?.version).toBe(7);
    expect((document.activeElement as HTMLElement).dataset.jours).toBe("1");
  });

  it("la date précise ne s'écrit qu'à la validation", async () => {
    const { zone, api } = monter(essai());
    const champ = zone.querySelector<HTMLInputElement>("input[type=date]")!;
    champ.value = "2019-05-02";
    champ.dispatchEvent(new Event("change", { bubbles: true }));
    await attendre();
    expect(api.ecrireEtat).not.toHaveBeenCalled();
    champ.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await attendre();
    expect(api.ecrireEtat).toHaveBeenCalledWith({ date_jeu: "2019-05-02" });
  });

  it("defilement_conserve_dans_la_zone_ouverte", () => {
    const { m, zone } = monter(essai());
    // jsdom ne borne pas le défilement : on simule le navigateur, où remplacer le contenu remet la zone en haut
    let haut = 0;
    Object.defineProperty(zone, "scrollTop", { get: () => haut, set: (v: number) => { haut = v; }, configurable: true });
    const decrire = Object.getOwnPropertyDescriptor(Element.prototype, "innerHTML")!;
    Object.defineProperty(zone, "innerHTML", { get: () => decrire.get!.call(zone), set: (v: string) => { decrire.set!.call(zone, v); haut = 0; }, configurable: true });
    zone.scrollTop = 120;
    m.appliquer(essai({ version: 99 }));
    expect(zone.scrollTop).toBe(120);
  });

  describe("présages qui pulsent", () => {
    const avecPresageFait = (fait: boolean, version: number) =>
      essai({
        version,
        fronts: {
          fa: front({ code: "FA", titre: "Front d'essai A", presages: [presage({ t: "Premier", prevu: "2019-04-24", fait, date: fait ? "2019-04-20" : "" }), presage({ t: "Second", prevu: "2019-05", bloque: true })] }),
        },
      });
    const vient = (zone: HTMLElement) => zone.querySelectorAll(".marque.vient");

    it("presage_declenche_marque_une_fois", async () => {
      const { zone, api, m } = monter(avecPresageFait(false, 1));
      api.ecrireDocument.mockResolvedValue(avecPresageFait(true, 2));
      api.ecrireEtat.mockResolvedValue(avecPresageFait(true, 3));
      zone.querySelector<HTMLButtonElement>("[data-sel='fa']")!.click();
      zone.querySelector<HTMLButtonElement>("[data-declencher='0']")!.click();
      await attendre();
      expect(vient(zone)).toHaveLength(1);
      expect(vient(zone)[0].classList.contains("declenche")).toBe(true);
      m.appliquer(avecPresageFait(true, 4)); // rendu suivant
      expect(vient(zone)).toHaveLength(0);
      expect(zone.querySelectorAll(".marque.declenche")).toHaveLength(1);
    });

    it("presage_annule_sans_marque", async () => {
      const { zone, api, m } = monter(avecPresageFait(true, 1));
      api.ecrireDocument.mockResolvedValue(avecPresageFait(false, 2));
      api.ecrireEtat.mockResolvedValue(avecPresageFait(false, 3));
      zone.querySelector<HTMLButtonElement>("[data-sel='fa']")!.click();
      zone.querySelector<HTMLButtonElement>("[data-declencher='0']")!.click();
      await attendre();
      expect(vient(zone)).toHaveLength(0);
      m.appliquer(avecPresageFait(true, 4));
      expect(vient(zone)).toHaveLength(0);
    });

    it("ecriture_refusee_sans_marque", async () => {
      const { zone, api, m } = monter(avecPresageFait(false, 1));
      api.ecrireDocument.mockRejectedValueOnce(new ErreurServeur(400, "refusé"));
      zone.querySelector<HTMLButtonElement>("[data-sel='fa']")!.click();
      zone.querySelector<HTMLButtonElement>("[data-declencher='0']")!.click();
      await attendre();
      expect(zone.querySelector("[role=alert]")!.textContent).toBe("refusé");
      expect(vient(zone)).toHaveLength(0);
      m.appliquer(avecPresageFait(true, 2)); // le présage est fait ailleurs : pas de marque
      expect(vient(zone)).toHaveLength(0);
    });
  });

  describe("chaleur", () => {
    const ouvrir = (zone: HTMLElement, id: string) => zone.querySelector<HTMLButtonElement>(`[data-sel='${id}'][data-ou='ligne']`)!.click();
    const ligne = (zone: HTMLElement, id: string) => zone.querySelector<HTMLElement>(`[data-ligne='${id}']`)!;
    const traiter = (zone: HTMLElement) => zone.querySelector<HTMLElement>(".a-traiter")!;

    it("chauffer et baisser envoient le pas", async () => {
      const { zone, api } = monter(essai({ chaleurs: { fa: 30 } }));
      ouvrir(zone, "fa");
      zone.querySelector<HTMLButtonElement>("[data-chauffer='fa']")!.click();
      await attendre();
      expect(api.reglerChaleur).toHaveBeenLastCalledWith("fa", { delta: 12 });
      zone.querySelector<HTMLButtonElement>("[data-baisser='fa']")!.click();
      await attendre();
      expect(api.reglerChaleur).toHaveBeenLastCalledWith("fa", { delta: -12 });
      expect(api.ecrireEtat).not.toHaveBeenCalled();
    });

    it("le curseur pose la valeur", async () => {
      const { zone, api } = monter(essai({ chaleurs: { fa: 30 } }));
      ouvrir(zone, "fa");
      const curseur = zone.querySelector<HTMLInputElement>("input[type=range][data-curseur='fa']")!;
      expect(curseur.getAttribute("aria-label")).toBe("Chaleur de FA");
      curseur.value = "40";
      curseur.dispatchEvent(new Event("change", { bubbles: true }));
      await attendre();
      expect(api.reglerChaleur).toHaveBeenCalledWith("fa", { valeur: 40 });
      expect(api.ecrireEtat).not.toHaveBeenCalled();
    });

    it("la vitesse est envoyée", async () => {
      const { zone, api } = monter(essai({ chaleurs: { fa: 30 } }));
      ouvrir(zone, "fa");
      const sel = zone.querySelector<HTMLSelectElement>("select[data-vitesse='fa']")!;
      expect(sel.getAttribute("aria-label")).toBe("Vitesse de chauffe de FA");
      sel.value = [...sel.options].find((o) => o.textContent === "Lente")!.value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      await attendre();
      expect(api.reglerChaleur).toHaveBeenCalledWith("fa", { vitesse: "lente" });
      expect(api.ecrireEtat).not.toHaveBeenCalled();
    });

    it("à traiter : tri, filtre et vide", () => {
      const { zone } = monter(essai({ chaleurs: { fa: 80, fb: 100 } }));
      const ids = [...traiter(zone).querySelectorAll<HTMLElement>("[data-sel]")].map((b) => b.dataset.sel);
      expect(ids).toEqual(["fb", "fa"]);
      const { zone: froide } = monter(essai({ chaleurs: { fa: 10 } }));
      expect(traiter(froide).querySelector("[data-sel]")).toBeNull();
      expect(traiter(froide).textContent).toContain("Rien ne brûle.");
    });

    it("brûlant sans présage en attente", () => {
      const { zone } = monter(campagne({
        chaleurs: { fa: 90 },
        fronts: { fa: front({ code: "FA", presages: [presage({ t: "Seul", fait: true, date: "2019-04-18" })] }) },
      }));
      const bloc = traiter(zone);
      expect(bloc.textContent).toContain("Plus de présage en attente");
      expect(bloc.querySelector("[data-declencher]")).toBeNull();
      expect(bloc.querySelector("[data-chauffer='fa']")!.getAttribute("aria-label")).toBe("Chauffer FA");
      expect(bloc.querySelector("[data-baisser='fa']")!.getAttribute("aria-label")).toBe("Baisser FA");
    });

    it("déclencher depuis « À traiter »", async () => {
      const { zone, api } = monter(essai({ chaleurs: { fa: 80 } }));
      const b = traiter(zone).querySelector<HTMLButtonElement>("[data-declencher]")!;
      expect(b.getAttribute("aria-label")).toBe("Déclencher FA");
      expect(traiter(zone).textContent).toContain("Présage en attente : Premier");
      b.click();
      await attendre();
      const [, id, doc] = api.ecrireDocument.mock.calls[0] as unknown as [string, string, { presages: Array<{ fait: boolean }> }];
      expect(id).toBe("fa");
      expect(doc.presages[0].fait).toBe(true);
      expect(doc.presages[1].fait).toBe(false);
    });

    it("la jauge est annoncée", () => {
      const { zone } = monter(essai({ chaleurs: { fa: 88.7 } }));
      const jauge = ligne(zone, "fa").querySelector<HTMLElement>("[role=meter]")!;
      expect(jauge.getAttribute("aria-valuenow")).toBe("88");
      expect(jauge.getAttribute("aria-valuemin")).toBe("0");
      expect(jauge.getAttribute("aria-valuemax")).toBe("100");
      expect(jauge.getAttribute("aria-label")).toContain("FA");
      expect(jauge.getAttribute("aria-label")).toContain("brûlant");
      expect(jauge.textContent).toContain("brûlant");
      expect(ligne(zone, "fa").classList.contains("n-brulant")).toBe(true);
    });

    it("front à l'arrêt", () => {
      const { zone } = monter(campagne({ chaleurs: { fa: 30 }, fronts: { fa: front({ code: "FA", vitesse: "arret" }) } }));
      expect(ligne(zone, "fa").querySelector("[role=meter]")!.textContent).toContain("à la main");
    });

    it("front résolu sans jauge", () => {
      const { zone } = monter(campagne({
        chaleurs: { fa: 30 },
        fronts: { fa: front({ code: "FA" }), fb: front({ code: "FB", statut: "resolu", ordre: 1 }) },
      }));
      expect(ligne(zone, "fb").querySelector("[role=meter]")).toBeNull();
      expect(ligne(zone, "fb").textContent).toContain("Résolu");
      ouvrir(zone, "fb");
      expect(zone.querySelector("[data-curseur]")).toBeNull();
      expect(zone.querySelector("[data-chauffer]")).toBeNull();
      expect(zone.querySelector("[data-vitesse]")).toBeNull();
    });

    it("frise : marques d'un front", () => {
      const { zone } = monter(essai({
        chaleurs: { fa: 30 },
        decisions: {
          d1: { date: "2019-04-18", titre: "Première décision", detail: "", analyse: "", fronts: ["fa"] },
          d2: { date: "2019-04-18", titre: "Seconde décision", detail: "", analyse: "", fronts: ["fa"] },
          d3: { date: "2019-04-18", titre: "Décision orpheline", detail: "", analyse: "", fronts: [] },
        },
      }));
      const marques = ligne(zone, "fa").querySelectorAll<HTMLElement>(".marque.decision");
      expect(marques).toHaveLength(1);
      const etiquette = marques[0].getAttribute("aria-label")!;
      expect(etiquette).toBe("18 avril 2019 · Décisions : Première décision ; Seconde décision");
      expect(marques[0].getAttribute("title")).toBe(etiquette);
      expect(marques[0].textContent).toContain("2");
      expect(zone.innerHTML).not.toContain("Décision orpheline");
    });

    it("frise : une marque dit sa nature", () => {
      const { zone } = monter(essai({
        chaleurs: { fa: 30 },
        fronts: {
          fa: front({ code: "FA", presages: [
            presage({ t: "Signe tombé", fait: true, date: "2019-04-17" }),
            presage({ t: "Signe bloqué", bloque: true, date: "2019-04-18" }),
          ] }),
        },
        decisions: { d1: { date: "2019-04-19", titre: "Une décision", detail: "", analyse: "", fronts: ["fa"] } },
      }));
      const etiquette = (sel: string) => ligne(zone, "fa").querySelector(sel)!.getAttribute("aria-label");
      expect(etiquette(".marque.declenche")).toBe("17 avril 2019 · Présage déclenché : Signe tombé");
      expect(etiquette(".marque.bloque")).toBe("18 avril 2019 · Présage bloqué : Signe bloqué");
      expect(etiquette(".marque.decision")).toBe("19 avril 2019 · Décision : Une décision");
    });

    it("front sous contrôle : jauge figée", () => {
      const { zone } = monter(campagne({ chaleurs: { fa: 30 }, fronts: { fa: front({ code: "FA", statut: "maitrise" }) } }));
      expect(ligne(zone, "fa").querySelector("[role=meter]")!.textContent).toContain("figée");
    });

    it("ancien serveur : ni chaleurs ni réglages", () => {
      const c = essai();
      delete (c as Partial<Campagne>).chaleurs;
      delete (c as Partial<Campagne>).reglages_chauffe;
      const { zone } = monter(c);
      expect(ligne(zone, "fa").textContent).toContain("FA");
      expect(zone.querySelector("[role=meter]")).toBeNull();
      zone.querySelector<HTMLButtonElement>("[data-reglages]")!.click();
      expect(zone.querySelector<HTMLInputElement>("[data-reglage='jours_plein']")!.value).toBe("14");
      expect(zone.querySelector<HTMLInputElement>("[data-reglage='pas']")!.value).toBe("12");
    });

    it("bornes des champs de réglage", () => {
      const { zone } = monter(essai());
      zone.querySelector<HTMLButtonElement>("[data-reglages]")!.click();
      const min = (cle: string) => zone.querySelector(`[data-reglage='${cle}']`)!.getAttribute("min");
      expect([min("jours_plein"), min("pas"), min("baisse_decision"), min("baisse_presage")]).toEqual(["1", "1", "0", "0"]);
    });

    it("réglages enregistrés", async () => {
      const { zone, api } = monter(essai());
      const roue = zone.querySelector<HTMLButtonElement>("[data-reglages]")!;
      expect(roue.getAttribute("aria-expanded")).toBe("false");
      expect(zone.querySelector("[data-reglage]")).toBeNull();
      roue.click();
      expect(zone.querySelector("[data-reglages]")!.getAttribute("aria-expanded")).toBe("true");
      zone.querySelector<HTMLInputElement>("[data-reglage='jours_plein']")!.value = "28";
      zone.querySelector<HTMLButtonElement>("[data-enregistrer-reglages]")!.click();
      await attendre();
      expect(api.reglerChauffe).toHaveBeenCalledWith({ jours_plein: 28, baisse_decision: 25, baisse_presage: 12, pas: 12 });
      expect(api.ecrireEtat).not.toHaveBeenCalled();
    });

    it("les boutons de la fiche nomment leur présage", () => {
      const { zone } = monter(essai({
        chaleurs: { fa: 80 },
        fronts: { fa: front({ code: "FA", presages: [presage({ t: "Premier signe" }), presage({ t: "Second signe" }), presage({ t: "Signe tombé", fait: true, date: "2019-04-18" })] }) },
      }));
      expect(traiter(zone).querySelector("[data-declencher]")!.getAttribute("aria-label")).toBe("Déclencher FA");
      ouvrir(zone, "fa");
      const nom = (sel: string) => zone.querySelector(`${sel}[data-ou='fiche']`)!.getAttribute("aria-label");
      expect(nom("[data-declencher='0']")).toBe("Déclencher FA : Premier signe");
      expect(nom("[data-declencher='1']")).toBe("Déclencher FA : Second signe");
      expect(nom("[data-declencher='2']")).toBe("Annuler FA : Signe tombé");
      expect(nom("[data-bloquer='0']")).toBe("Bloquer FA : Premier signe");
    });

    it("un réglage vide est refusé", async () => {
      const { zone, api } = monter(essai());
      zone.querySelector<HTMLButtonElement>("[data-reglages]")!.click();
      zone.querySelector<HTMLInputElement>("[data-reglage='baisse_decision']")!.value = "";
      zone.querySelector<HTMLButtonElement>("[data-enregistrer-reglages]")!.click();
      await attendre();
      expect(api.reglerChauffe).not.toHaveBeenCalled();
      expect(zone.querySelector("[role=alert]")!.textContent).toBe("Baisse d'une décision : indique un nombre.");
    });

    it("un réglage à zéro est envoyé", async () => {
      const { zone, api } = monter(essai());
      zone.querySelector<HTMLButtonElement>("[data-reglages]")!.click();
      zone.querySelector<HTMLInputElement>("[data-reglage='baisse_presage']")!.value = "0";
      zone.querySelector<HTMLButtonElement>("[data-enregistrer-reglages]")!.click();
      await attendre();
      expect(api.reglerChauffe).toHaveBeenCalledWith({ jours_plein: 14, baisse_decision: 25, baisse_presage: 0, pas: 12 });
    });

    it("repère d'origine", () => {
      const { zone } = monter(essai({ date_jeu: "2019-06-01", chaleurs: { fa: 30 } }));
      ouvrir(zone, "fa");
      expect(zone.textContent).toContain("repère d'origine : 24 avril 2019");
      expect(zone.textContent).not.toContain("en retard");
    });

    it("erreur d'un réglage", async () => {
      const { zone, api } = monter(essai({ chaleurs: { fa: 30 } }));
      api.reglerChaleur.mockRejectedValueOnce(new ErreurServeur(400, "valeur : hors bornes"));
      ouvrir(zone, "fa");
      zone.querySelector<HTMLButtonElement>("[data-chauffer='fa']")!.click();
      await attendre();
      expect(zone.querySelector("[role=alert]")!.textContent).toBe("valeur : hors bornes");
    });

    it("le focus reste dans la fiche", async () => {
      const { zone, api, m } = monter(essai({ chaleurs: { fa: 90 } }));
      api.reglerChaleur.mockImplementationOnce(async () => essai({ version: 5, chaleurs: { fa: 78 } }));
      ouvrir(zone, "fa");
      expect(traiter(zone).querySelector("[data-baisser='fa']")).not.toBeNull();
      const b = zone.querySelector<HTMLButtonElement>("[data-baisser='fa'][data-ou='fiche']")!;
      b.focus();
      b.click();
      await attendre();
      expect(m.campagne?.version).toBe(5);
      expect((document.activeElement as HTMLElement).dataset.ou).toBe("fiche");
      expect((document.activeElement as HTMLElement).dataset.baisser).toBe("fa");
    });
  });
});
