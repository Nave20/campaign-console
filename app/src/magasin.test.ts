import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Magasin } from "./magasin";
import { campagne } from "./domaine/essai";

function fauxServeur(version: () => number, echoue: () => boolean = () => false, versionCarte = 1, versionMissions: number | null = 1) {
  return vi.fn((url: string) => {
    if (echoue()) return Promise.reject(new TypeError("Failed to fetch"));
    const v = version();
    if (url.endsWith("/missions")) {
      return Promise.resolve(versionMissions === null
        ? new Response(JSON.stringify({ erreur: "Introuvable" }), { status: 404 })
        : new Response(JSON.stringify({ version: versionMissions, missions: {} }), { status: 200 }));
    }
    const corps = url.endsWith("/campagne")
      ? { version: v, date_jeu: "2019-04-20", dernier: null, fronts: {}, decisions: {}, directions: {}, crises: {}, journal: {} }
      : url.endsWith("/unites") ? { version: v, unites: {}, date_jeu: "2019-04-20" } : { version: versionCarte, maj: "", lieux: {}, factions: {}, arrondissements: {}, quartiers: {} };
    return Promise.resolve(new Response(JSON.stringify(corps), { status: 200 }));
  });
}

function cacher(cache: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => cache });
  document.dispatchEvent(new Event("visibilitychange"));
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); cacher(false); });

describe("Magasin", () => {
  it("pas de rendu si même version", async () => {
    vi.stubGlobal("fetch", fauxServeur(() => 5));
    const m = new Magasin();
    const abonne = vi.fn();
    m.abonner(abonne);
    m.demarrer(3000);
    await vi.advanceTimersByTimeAsync(10);
    await vi.advanceTimersByTimeAsync(3000);
    expect(abonne).toHaveBeenCalledTimes(1);
    expect(m.campagne?.version).toBe(5);
    m.arreter();
  });

  it("pause quand la fenêtre est cachée", async () => {
    const f = fauxServeur(() => 1);
    vi.stubGlobal("fetch", f);
    const m = new Magasin();
    m.demarrer(3000);
    await vi.advanceTimersByTimeAsync(10);
    cacher(true);
    f.mockClear();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(f).not.toHaveBeenCalled();
    cacher(false);
    await vi.advanceTimersByTimeAsync(10);
    expect(f).toHaveBeenCalled();
    m.arreter();
  });

  it("erreur puis retour", async () => {
    let panne = true;
    vi.stubGlobal("fetch", fauxServeur(() => 1, () => panne));
    const m = new Magasin();
    const abonne = vi.fn();
    m.abonner(abonne);
    m.demarrer(3000);
    await vi.advanceTimersByTimeAsync(10);
    expect(m.erreur).toBe("Serveur injoignable");
    panne = false;
    await vi.advanceTimersByTimeAsync(3000);
    expect(m.erreur).toBeNull();
    expect(abonne).toHaveBeenCalledTimes(2);
    m.arreter();
  });

  it("appliquer prévient les abonnés", () => {
    const m = new Magasin();
    const abonne = vi.fn();
    const fin = m.abonner(abonne);
    m.appliquer(campagne({ version: 9 }));
    fin();
    m.appliquer(campagne({ version: 10 }));
    expect(abonne).toHaveBeenCalledTimes(1);
  });

  it("une interrogation plus ancienne n'écrase pas une écriture récente", async () => {
    vi.stubGlobal("fetch", fauxServeur(() => 5));
    const m = new Magasin();
    m.appliquer(campagne({ version: 6 }));
    await m.interroger();
    expect(m.campagne?.version).toBe(6);
  });

  it("unites_ne_reculent_pas", async () => {
    vi.stubGlobal("fetch", fauxServeur(() => 4));
    const m = new Magasin();
    m.appliquerUnites({ version: 5, unites: {}, date_jeu: "2019-04-20" });
    await m.interroger();
    expect(m.unites?.version).toBe(5);
  });

  it("carte_ne_recule_pas", async () => {
    vi.stubGlobal("fetch", fauxServeur(() => 4, () => false, 4));
    const m = new Magasin();
    m.appliquerCarte({ version: 5, maj: "", lieux: {}, factions: {}, arrondissements: {}, quartiers: {} });
    await m.interroger();
    expect(m.carte?.version).toBe(5);
  });

  it("appliquer ignore un document de version plus ancienne", () => {
    const m = new Magasin();
    const abonne = vi.fn();
    const k = (version: number) => ({ version, maj: "", lieux: {}, factions: {}, arrondissements: {}, quartiers: {} });
    m.appliquerCarte(k(5));
    m.abonner(abonne);
    abonne.mockClear();
    m.appliquerCarte(k(4));
    expect(m.carte!.version).toBe(5);
    expect(abonne).not.toHaveBeenCalled();
    m.appliquerUnites({ version: 5, maj: "", unites: {} } as never);
    m.appliquerUnites({ version: 4, maj: "", unites: {} } as never);
    expect(m.unites!.version).toBe(5);
  });

  it("appliquerUnites et appliquerCarte préviennent seulement si la version change", () => {
    const m = new Magasin();
    const abonne = vi.fn();
    m.abonner(abonne);
    const u = { version: 2, unites: {}, date_jeu: "2019-04-20" };
    const k = { version: 2, maj: "", lieux: {}, factions: {}, arrondissements: {}, quartiers: {} };
    m.appliquerUnites(u); m.appliquerUnites(u);
    m.appliquerCarte(k); m.appliquerCarte(k);
    expect(abonne).toHaveBeenCalledTimes(2);
  });

  it("interroger remplit missions", async () => {
    vi.stubGlobal("fetch", fauxServeur(() => 1, () => false, 1, 3));
    const m = new Magasin();
    await m.interroger();
    expect(m.missions?.version).toBe(3);
  });

  it("une nouvelle version de missions seule prévient", async () => {
    let vm = 1;
    vi.stubGlobal("fetch", vi.fn((url: string) => fauxServeur(() => 1, () => false, 1, vm)(url)));
    const m = new Magasin();
    await m.interroger();
    const abonne = vi.fn();
    m.abonner(abonne);
    await m.interroger();
    expect(abonne).not.toHaveBeenCalled();
    vm = 2;
    await m.interroger();
    expect(abonne).toHaveBeenCalledTimes(1);
  });

  it("appliquerMissions ignore une version plus ancienne et prévient si la version change", () => {
    const m = new Magasin();
    const abonne = vi.fn();
    m.abonner(abonne);
    m.appliquerMissions({ version: 5, missions: {} });
    m.appliquerMissions({ version: 4, missions: {} });
    expect(m.missions?.version).toBe(5);
    m.appliquerMissions({ version: 5, missions: {} });
    expect(abonne).toHaveBeenCalledTimes(1);
  });

  it("serveur sans /missions : le reste marche, missions null, pas d'erreur", async () => {
    vi.stubGlobal("fetch", fauxServeur(() => 2, () => false, 1, null));
    const m = new Magasin();
    await m.interroger();
    expect(m.campagne?.version).toBe(2);
    expect(m.unites?.version).toBe(2);
    expect(m.missions).toBeNull();
    expect(m.erreur).toBeNull();
  });
});
