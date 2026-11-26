import { afterEach, describe, expect, it, vi } from "vitest";
import { alea, Fond, fondCiel, fondPlan, type Geometrie } from "./fond";

const G: Geometrie = { cx: 700, cy: 450, r: 320 };

afterEach(() => {
  document.body.replaceChildren();
  document.documentElement.dataset.theme = "plan";
});

/** Laisse passer une image d'animation (requestAnimationFrame) et la file des mutations. */
const image = () => new Promise<void>((r) => setTimeout(r, 50));

function lire(s: string): Document {
  return new DOMParser().parseFromString(`<svg xmlns="http://www.w3.org/2000/svg">${s}</svg>`, "image/svg+xml");
}

describe("alea", () => {
  it("même graine, même suite", () => {
    const a = alea(2019), b = alea(2019);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
  });
});

describe("fondCiel", () => {
  it("même graine, même ciel", () => {
    expect(fondCiel(1400, 900, G)).toBe(fondCiel(1400, 900, G));
    const etoiles = lire(fondCiel(1400, 900, G)).querySelectorAll("circle[fill-opacity]");
    expect(etoiles.length).toBe(520);
  });

  it("aucune constellation sur le cœur", () => {
    const traits = [...lire(fondCiel(1400, 900, G)).querySelectorAll("line")];
    expect(traits.length).toBeGreaterThan(0);
    for (const t of traits) {
      for (const [x, y] of [["x1", "y1"], ["x2", "y2"]]) {
        const d = Math.hypot(Number(t.getAttribute(x)) - G.cx, Number(t.getAttribute(y)) - G.cy);
        expect(d).toBeGreaterThanOrEqual(1.25 * G.r);
      }
    }
  });

  it("aucun trait en double", () => {
    const traits = [...lire(fondCiel(1400, 900, G)).querySelectorAll("line")].map((t) => {
      const a = `${t.getAttribute("x1")},${t.getAttribute("y1")}`, b = `${t.getAttribute("x2")},${t.getAttribute("y2")}`;
      return a < b ? `${a}|${b}` : `${b}|${a}`;
    });
    expect(new Set(traits).size).toBe(traits.length);
  });

  it("trace l'écliptique", () => {
    expect(lire(fondCiel(1400, 900, G)).querySelector("ellipse[stroke-dasharray]")).not.toBeNull();
  });
});

describe("fondPlan", () => {
  it("cent tracés de Paris et la Seine", () => {
    const chemins = lire(fondPlan(1400, 900, G)).querySelectorAll("path");
    expect(chemins.length).toBe(80 + 20 + 1);
  });

  it("des repères de marge", () => {
    expect(lire(fondPlan(1400, 900, G)).querySelectorAll("line").length).toBeGreaterThan(0);
  });
});

describe("cercle de l'orbite", () => {
  it("les deux fonds tracent le cercle de rayon r", () => {
    for (const s of [fondPlan(1400, 900, G), fondCiel(1400, 900, G)]) {
      const c = lire(s).querySelector(`circle[r="${G.r}"]`);
      expect(c).not.toBeNull();
      expect(c!.getAttribute("cx")).toBe(String(G.cx));
    }
  });
});

describe("Fond", () => {
  it("svg et lumière en premiers enfants, svg masqué et sans pointeur", () => {
    const fond = new Fond(document.body);
    expect(document.body.firstElementChild?.tagName.toLowerCase()).toBe("svg");
    const svg = document.body.querySelector("svg.fond")!;
    expect(svg.getAttribute("aria-hidden")).toBe("true");
    expect(document.body.children[1].classList.contains("lumiere")).toBe(true);
    fond.detruire();
  });

  it("regroupe les redessins : un seul par image, au plus tard demandé", () => {
    const rappels: FrameRequestCallback[] = [];
    vi.stubGlobal("requestAnimationFrame", (f: FrameRequestCallback) => rappels.push(f));
    vi.stubGlobal("cancelAnimationFrame", vi.fn());
    const fond = new Fond(document.body);
    rappels.splice(0).forEach((f) => f(0));
    const svg = document.body.querySelector("svg.fond")!;
    fond.maj(G);
    fond.maj({ ...G, cx: 300 });
    window.dispatchEvent(new Event("resize"));
    expect(rappels.length).toBe(1);
    rappels.splice(0).forEach((f) => f(0));
    expect(svg.querySelector(`circle[r="${G.r}"]`)!.getAttribute("cx")).toBe("300");
    fond.detruire();
    vi.unstubAllGlobals();
  });

  it("detruire annule le redessin en attente", () => {
    const annule = vi.fn();
    vi.stubGlobal("requestAnimationFrame", () => 42);
    vi.stubGlobal("cancelAnimationFrame", annule);
    const fond = new Fond(document.body);
    fond.maj(G);
    fond.detruire();
    expect(annule).toHaveBeenCalledWith(42);
    vi.unstubAllGlobals();
  });

  it("redessine au changement de thème", async () => {
    document.documentElement.dataset.theme = "plan";
    const fond = new Fond(document.body);
    fond.maj(G);
    await image();
    const svg = document.body.querySelector("svg.fond")!;
    expect(svg.querySelectorAll("path").length).toBe(101);
    document.documentElement.dataset.theme = "ciel";
    await image();
    expect(svg.querySelectorAll("circle[fill-opacity]").length).toBe(520);
    fond.detruire();
  });

  it("maj pose la lumière sur le centre", async () => {
    const fond = new Fond(document.body);
    fond.maj(G);
    await image();
    const l = document.body.querySelector<HTMLElement>(".lumiere")!;
    expect(l.style.getPropertyValue("--cx")).toBe("700px");
    expect(l.style.getPropertyValue("--cy")).toBe("450px");
    fond.detruire();
  });

  it("redessine au redimensionnement", async () => {
    const fond = new Fond(document.body);
    fond.maj(G);
    await image();
    const svg = document.body.querySelector("svg.fond")!;
    const avant = svg.innerHTML;
    vi.stubGlobal("innerWidth", 1000);
    window.dispatchEvent(new Event("resize"));
    await image();
    expect(svg.innerHTML).not.toBe(avant);
    vi.unstubAllGlobals();
    fond.detruire();
  });

  it("detruire retire les nœuds et les écouteurs", async () => {
    const retrait = vi.spyOn(window, "removeEventListener");
    const fond = new Fond(document.body);
    fond.maj(G);
    fond.detruire();
    expect(document.body.querySelector("svg.fond")).toBeNull();
    expect(document.body.querySelector(".lumiere")).toBeNull();
    expect(retrait).toHaveBeenCalledWith("resize", expect.any(Function));
    document.documentElement.dataset.theme = "ciel";
    await image();
    expect(document.body.querySelector("svg.fond")).toBeNull();
    retrait.mockRestore();
  });
});
