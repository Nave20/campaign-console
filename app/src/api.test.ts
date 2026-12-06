import { afterEach, describe, expect, it, vi } from "vitest";
import {
  creerDecision, defautApi, ecrireElementCarte, ErreurServeur, lireCampagne, modifierUnite, montrer,
  supprimerElementCarte, supprimerUnite, lireMissions, suivreMission, reglerMission, noterJet, modifierJet,
  supprimerJet, terminerMission,
} from "./api";

function reponse(statut: number, corps: unknown) {
  return Promise.resolve(new Response(JSON.stringify(corps), { status: statut }));
}

afterEach(() => vi.unstubAllGlobals());

describe("api", () => {
  it("erreur 400 porte le message", async () => {
    vi.stubGlobal("fetch", vi.fn(() => reponse(400, { erreur: "titre : obligatoire" })));
    const e = await lireCampagne().catch((x) => x);
    expect(e).toBeInstanceOf(ErreurServeur);
    expect(e.statut).toBe(400);
    expect(e.message).toBe("titre : obligatoire");
  });

  it("injoignable", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));
    const e = await lireCampagne().catch((x) => x);
    expect(e).toBeInstanceOf(ErreurServeur);
    expect(e.statut).toBe(0);
    expect(e.message).toBe("Serveur injoignable");
  });

  it("créer une décision fait un POST JSON", async () => {
    const f = vi.fn((_url: string, _init?: RequestInit) => reponse(201, { id: "d1", campagne: {} }));
    vi.stubGlobal("fetch", f);
    await creerDecision({ titre: "Essai" });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("http://127.0.0.1:30010/campagne/decisions");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(init?.body))).toEqual({ titre: "Essai" });
  });

  it("api_unites_et_carte", async () => {
    const f = vi.fn((_url: string, _init?: RequestInit) => reponse(200, { version: 1 }));
    vi.stubGlobal("fetch", f);
    await modifierUnite("u 1", { statut: "engage", force: 3 });
    await supprimerUnite("u 1");
    await ecrireElementCarte("lieux", "l1", { nom: "Essai" });
    await supprimerElementCarte("lieux", "l1");
    await montrer("carte");
    await montrer({ quoi: "lieu", lieu: "opera" });
    const appels = f.mock.calls.map(([u, i]) => [u, i?.method, i?.body === undefined ? undefined : JSON.parse(String(i.body))]);
    expect(appels).toEqual([
      ["http://127.0.0.1:30010/unites/u%201", "PUT", { statut: "engage", force: 3 }],
      ["http://127.0.0.1:30010/unites/u%201", "DELETE", undefined],
      ["http://127.0.0.1:30010/carte/lieux/l1", "PUT", { nom: "Essai" }],
      ["http://127.0.0.1:30010/carte/lieux/l1", "DELETE", undefined],
      ["http://127.0.0.1:30010/diffusion", "POST", { quoi: "carte" }],
      ["http://127.0.0.1:30010/diffusion", "POST", { quoi: "lieu", lieu: "opera" }],
    ]);
    for (const k of ["modifierUnite", "supprimerUnite", "ecrireElementCarte", "supprimerElementCarte", "montrer"])
      expect(defautApi).toHaveProperty(k);
  });
});

describe("api : missions", () => {
  const appel = async (f: () => Promise<unknown>) => {
    const fn = vi.fn((_url: string, _init?: RequestInit) => reponse(200, { version: 1, missions: {} }));
    vi.stubGlobal("fetch", fn);
    await f();
    const [url, init] = fn.mock.calls[0];
    return { url, methode: init?.method, corps: init?.body === undefined ? undefined : JSON.parse(String(init.body)) };
  };
  const B = "http://127.0.0.1:30010";

  it("lireMissions : GET /missions", async () => {
    expect(await appel(() => lireMissions())).toMatchObject({ url: `${B}/missions`, methode: "GET" });
  });
  it("suivreMission : POST avec identifiant encodé", async () => {
    const champs = { titre: "T", difficulte: 7, objectif: 5 };
    expect(await appel(() => suivreMission("r/é 1", champs))).toEqual({ url: `${B}/missions/r%2F%C3%A9%201`, methode: "POST", corps: champs });
  });
  it("reglerMission : PUT partiel", async () => {
    expect(await appel(() => reglerMission("a", { objectif: 8 }))).toEqual({ url: `${B}/missions/a`, methode: "PUT", corps: { objectif: 8 } });
  });
  it("noterJet : POST /jets", async () => {
    const jet = { date: "2019-04-20", par: "Moi", des: [3, 10], reussites: 2, note: "" };
    expect(await appel(() => noterJet("a b", jet))).toEqual({ url: `${B}/missions/a%20b/jets`, methode: "POST", corps: jet });
  });
  it("modifierJet : PUT /jets/<jid>", async () => {
    expect(await appel(() => modifierJet("a", "j/1", { note: "x" }))).toEqual({ url: `${B}/missions/a/jets/j%2F1`, methode: "PUT", corps: { note: "x" } });
  });
  it("supprimerJet : DELETE /jets/<jid>", async () => {
    expect(await appel(() => supprimerJet("a", "j1"))).toEqual({ url: `${B}/missions/a/jets/j1`, methode: "DELETE", corps: undefined });
  });
  it("terminerMission : POST /terminer", async () => {
    expect(await appel(() => terminerMission("a"))).toEqual({ url: `${B}/missions/a/terminer`, methode: "POST", corps: undefined });
  });
  it("defautApi expose les six écritures", () => {
    for (const k of ["suivreMission", "reglerMission", "noterJet", "modifierJet", "supprimerJet", "terminerMission"] as const) expect(typeof defautApi[k]).toBe("function");
  });
});
