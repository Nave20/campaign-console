// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { creerReport } from "./report";

function mise(saisie: boolean) {
  const zone = document.createElement("div");
  const dedans = document.createElement("button");
  zone.append(dedans);
  document.body.append(zone);
  const rendre = vi.fn();
  const etat = { saisie };
  const r = creerReport(zone, rendre, () => etat.saisie);
  return { zone, dedans, rendre, r };
}

const sortie = (relatedTarget: EventTarget | null) => new FocusEvent("focusout", { relatedTarget });

describe("creerReport", () => {
  it("rend_tout_de_suite_sans_frappe", () => {
    const { r, rendre } = mise(false);
    r.demander();
    expect(rendre).toHaveBeenCalledTimes(1);
  });

  it("attend_pendant_la_frappe", () => {
    const { r, rendre } = mise(true);
    r.demander();
    expect(rendre).not.toHaveBeenCalled();
    expect(r.enAttente).toBe(true);
  });

  it("rend_quand_le_focus_sort", () => {
    const { r, rendre } = mise(true);
    r.demander();
    r.sortie(sortie(document.body));
    expect(rendre).toHaveBeenCalledTimes(1);
  });

  it("pas_de_rendu_si_le_focus_reste", () => {
    const { r, rendre, dedans } = mise(true);
    r.demander();
    r.sortie(sortie(dedans));
    expect(rendre).not.toHaveBeenCalled();
  });

  it("clic_rend_apres_l_action", async () => {
    const a = mise(true);
    a.r.demander();
    a.r.apresClic();
    expect(a.rendre).not.toHaveBeenCalled();
    await Promise.resolve();
    expect(a.rendre).toHaveBeenCalledTimes(1);

    const b = mise(true);
    b.r.demander();
    b.r.apresClic();
    b.r.oublier();
    await Promise.resolve();
    expect(b.rendre).not.toHaveBeenCalled();
    expect(b.r.enAttente).toBe(false);
  });

  it("sortie_sans_cible_rend_quand_un_rendu_attend", () => {
    const { r, rendre } = mise(true);
    r.demander();
    r.sortie(sortie(null));
    expect(rendre).toHaveBeenCalledTimes(1);
  });

  it("rien_ne_rend_quand_rien_n_attend", async () => {
    const { r, rendre } = mise(false);
    r.sortie(sortie(null));
    r.apresClic();
    await Promise.resolve();
    expect(rendre).not.toHaveBeenCalled();
  });
});
