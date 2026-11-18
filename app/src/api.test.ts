import { afterEach, describe, expect, it, vi } from "vitest";
import { creerDecision, ErreurServeur, lireCampagne } from "./api";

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
});
