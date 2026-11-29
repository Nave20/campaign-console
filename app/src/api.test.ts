import { afterEach, describe, expect, it, vi } from "vitest";
import {
  creerDecision, defautApi, ecrireElementCarte, ErreurServeur, lireCampagne, modifierUnite, montrer,
  supprimerElementCarte, supprimerUnite,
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
