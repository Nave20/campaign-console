import { describe, expect, it, vi } from "vitest";
import { ErreurServeur, type Api } from "../api";
import { campagne, direction } from "../domaine/essai";
import { Magasin } from "../magasin";
import type { Campagne, Direction } from "../types";
import { creerEditeurFaction, equilibreHtml } from "./faction-blocs";

function monter(directions: Record<string, Direction>) {
  const m = new Magasin();
  const c: Campagne = campagne({ date_jeu: "2019-04-20", directions });
  m.appliquer(c);
  const api = { ecrireDocument: vi.fn(async () => c), ecrireEtat: vi.fn(async () => c) };
  const dire = vi.fn();
  const zone = document.createElement("div");
  document.body.replaceChildren(zone);
  const ed = creerEditeurFaction(m, api as unknown as Api, dire, () => rendre());
  const rendre = vi.fn(() => {
    const d = m.campagne!.directions.a;
    zone.innerHTML = ed.caseHtml("a", d) + ed.texteHtml("a", d);
  });
  rendre.mockClear();
  zone.innerHTML = ed.caseHtml("a", directions.a) + ed.texteHtml("a", directions.a);
  zone.addEventListener("change", (e) => ed.surChangement(e));
  zone.addEventListener("input", (e) => ed.surSaisie(e));
  zone.addEventListener("focusout", (e) => ed.surSortie(e as FocusEvent));
  return { m, api, dire, zone, ed, rendre, c };
}

const attendre = () => new Promise((r) => setTimeout(r, 0));
const parLabel = <T extends Element>(zone: HTMLElement, l: string) => zone.querySelector<T>(`[aria-label="${l}"]`)!;
const alpha = (p: Partial<Direction> = {}) => ({ a: direction({ nom: "Alpha", representant: "Dr <b>X</b>", attitude: 0, tendance: "avancee", ...p }) });

describe("blocs faction", () => {
  it("case_contenu", () => {
    const { zone } = monter(alpha());
    expect(zone.innerHTML).toContain("Dr &lt;b&gt;X&lt;/b&gt;");
    expect(zone.querySelectorAll(".fac-crans span").length).toBe(5);
    expect(zone.querySelectorAll(".fac-crans span.on").length).toBe(1);
    expect(zone.textContent).toContain("Envers le Conseil : Neutre");
    expect(zone.querySelector(".fac-tendance.t-avancee")).not.toBeNull();
  });

  it("signes_vides_masques", () => {
    const { zone } = monter(alpha({ signes: "" }));
    expect(zone.textContent).not.toContain("Ce qu'on voit");
  });

  it("changer_attitude", async () => {
    const d = alpha();
    const { zone, api } = monter(d);
    const s = parLabel<HTMLSelectElement>(zone, "Attitude de Alpha");
    s.value = "1";
    s.dispatchEvent(new Event("change", { bubbles: true }));
    await attendre();
    expect(api.ecrireDocument).toHaveBeenCalledWith("directions", "a", { ...d.a, attitude: 1 });
    expect(api.ecrireEtat).toHaveBeenCalledWith({ dernier: { front: "", texte: "Alpha : attitude favorable", date: "2019-04-20" } });
  });

  it("note_tapee_gardee_au_rendu", () => {
    const { zone, rendre } = monter(alpha());
    const t = parLabel<HTMLTextAreaElement>(zone, "Notes du MJ sur Alpha");
    t.value = "en cours";
    t.dispatchEvent(new Event("input", { bubbles: true }));
    rendre();
    expect(parLabel<HTMLTextAreaElement>(zone, "Notes du MJ sur Alpha").value).toBe("en cours");
  });

  it("note_refusee_gardee", async () => {
    const { zone, api, dire, rendre } = monter(alpha());
    api.ecrireDocument.mockRejectedValueOnce(new ErreurServeur(400, "notes : trop longues"));
    const t = parLabel<HTMLTextAreaElement>(zone, "Notes du MJ sur Alpha");
    t.value = "en cours";
    t.dispatchEvent(new Event("input", { bubbles: true }));
    t.dispatchEvent(new Event("change", { bubbles: true }));
    t.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    await attendre();
    expect(dire).toHaveBeenCalledWith("notes : trop longues");
    expect(rendre).toHaveBeenCalled();
    expect(parLabel<HTMLTextAreaElement>(zone, "Notes du MJ sur Alpha").value).toBe("en cours");
  });

  it("equilibre_vide", () => {
    expect(equilibreHtml([])).toContain("Les directions des factions s'afficheront ici.");
    expect(equilibreHtml([direction({ groupe: "Autres" })])).toContain("Aucune Tradition dans les données.");
  });

  it("equilibre_barre", () => {
    const h = equilibreHtml([direction({ tendance: "avancee", attitude: 1 }), direction({ tendance: "repli", attitude: -1 })]);
    expect(h).toContain("Sur 2 Traditions");
    expect(h).toContain('role="img"');
  });
});
