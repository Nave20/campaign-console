// Plan Crises ouvert : les nuits de crise, leurs menaces, leur couverture et l'engagement des unités.
// Code issu du plan Réserve (rendreCrises, engagerSur) ; aucun champ de texte ici, donc rendu direct sans report.
import { defautApi, ErreurServeur, type Api } from "../api";
import { DATE_MIN, dateLongue, joursEntre } from "../domaine/dates";
import { enCours } from "../domaine/missions";
import { couverture, engager, patchStatut, statutEffectif, unitesTriees } from "../domaine/reserve";
import type { Magasin } from "../magasin";
import { cleFocus, esc, rendreFocus, ronds } from "../outils";
import type { Unite } from "../types";
import "./crises.css";

const MOTS_COUVERTURE = { personne: "Personne", insuffisant: "Insuffisant", couverte: "Couverte" } as const;

function message(e: unknown): string {
  return e instanceof ErreurServeur ? e.message : String(e);
}

export function ouvrirCrises(zone: HTMLElement, m: Magasin, api: Api = defautApi): () => void {
  let vu: (number | string | null)[] = [];

  zone.innerHTML = `<div class="crises">
    <div role="alert" class="erreur"></div>
    <div id="cri-liste"></div>
  </div>`;
  const alerte = zone.querySelector<HTMLElement>("[role=alert]")!;
  const liste = zone.querySelector<HTMLElement>("#cri-liste")!;
  const afficherErreur = (t: string) => (alerte.textContent = t);

  const rendre = () => {
    const c = m.campagne;
    const unites = m.unites?.unites;
    vu = [c?.version ?? null, m.unites?.version ?? null, m.missions?.version ?? null, m.erreur];
    if (!c || !unites) {
      liste.innerHTML = `<p class="doux">${esc(m.erreur ?? "En attente du serveur")}</p>`;
      return;
    }
    const defile = zone.scrollTop;
    const focus = cleFocus(zone);
    const dispo = unitesTriees(unites).filter(([id, u]) => statutEffectif(u, c.date_jeu, enCours(m.missions ?? null, id) !== null) === "disponible");
    const crises = Object.entries(c.crises).sort((a, b) => a[1].date.localeCompare(b[1].date) || a[1].ordre - b[1].ordre);
    liste.innerHTML = crises.map(([cid, cr]) => {
      const dj = joursEntre(c.date_jeu, cr.date);
      const quand = dj === 0 ? "Cette nuit" : dj < 0 ? "Passée" : `Dans ${dj} jour${dj > 1 ? "s" : ""}`;
      const menaces = cr.menaces.map((mn, i) => {
        const cov = couverture(cid, i, mn, unites);
        const choix = dispo.filter(([, u]) => u.affectation?.crise !== cid);
        const puce = mn.front && c.fronts[mn.front] ? `<span class="puce">${esc(c.fronts[mn.front].code)}</span>` : "";
        return `<div class="menace"><div><div class="mt">${esc(mn.t)}</div>
          <div class="mm">${puce}<span>Puissance requise ${ronds(mn.force)}</span><span>Engagée : ${cov.force}</span></div></div>
          <span class="couv ${cov.etat}">${MOTS_COUVERTURE[cov.etat]}</span>
          <div class="affectes">${cov.unites.map((id) => `<span class="puce-unite">${esc(unites[id].nom)} ${ronds(unites[id].force)}<button type="button" class="petit" data-retirer="${esc(id)}" aria-label="Retirer ${esc(unites[id].nom)}">×</button></span>`).join("")}
            ${choix.length
              ? `<select data-crise="${esc(cid)}" data-menace="${i}" aria-label="Engager une unité"><option value="">Engager une unité…</option>${choix.map(([id, u]) => `<option value="${esc(id)}">${esc(u.nom)} (puissance ${u.force ?? 0})</option>`).join("")}</select>`
              : `<span class="doux">Plus aucune unité disponible.</span>`}</div></div>`;
      }).join("");
      return `<article class="crise${dj < 0 ? " passee" : ""}"><div class="entete-crise"><span class="titre-crise">${esc(cr.titre)}</span><span class="doux">${esc(dateLongue(cr.date))} · ${quand}</span></div>
        ${cr.resume ? `<p>${esc(cr.resume)}</p>` : ""}<div class="menaces">${menaces || `<p class="doux">Aucune menace.</p>`}</div></article>`;
    }).join("") || `<p class="doux">Aucune nuit de crise pour l'instant.</p>`;
    rendreFocus(zone, focus);
    zone.scrollTop = defile;
  };

  const surMagasin = () => {
    const maintenant = [m.campagne?.version ?? null, m.unites?.version ?? null, m.missions?.version ?? null, m.erreur];
    if (maintenant.every((v, i) => v === vu[i])) return;
    rendre();
  };

  // ---------- écritures ----------

  /** Écrit un patch d'unité ; renvoie faux en cas d'échec (message affiché). */
  const ecrire = async (id: string, patch: Partial<Unite>): Promise<boolean> => {
    try {
      const r = await api.modifierUnite(id, patch);
      if (r) m.appliquerUnites(r);
      return true;
    } catch (e) {
      afficherErreur(message(e));
      return false;
    }
  };

  /** « Dernier événement » : dans un try séparé, car l'unité est déjà écrite. */
  const noter = async (front: string, texte: string) => {
    try {
      const r = await api.ecrireEtat({ dernier: { front, texte, date: m.campagne?.date_jeu ?? DATE_MIN } });
      if (r) m.appliquer(r);
    } catch (e) {
      afficherErreur(`Enregistré, mais le dernier événement n'a pas été mis à jour : ${message(e)}`);
    }
  };

  const engagerSur = async (id: string, cid: string, i: number) => {
    const cr = m.campagne?.crises[cid];
    const u = m.unites?.unites[id];
    if (!u || !cr?.menaces[i]) return;
    afficherErreur("");
    if (await ecrire(id, engager(cr, cid, i))) await noter(cr.menaces[i].front, `${m.unites?.unites[id]?.nom ?? id} engagée : ${cr.menaces[i].t}`);
  };

  const retirer = async (id: string) => {
    const u = m.unites?.unites[id];
    if (!u) return;
    afficherErreur("");
    await ecrire(id, patchStatut(u, "disponible", m.campagne?.date_jeu ?? DATE_MIN));
  };

  // ---------- événements ----------

  const surClic = (e: MouseEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (b?.dataset.retirer && zone.contains(b)) void retirer(b.dataset.retirer);
  };

  const surChangement = (e: Event) => {
    const el = e.target;
    if (el instanceof HTMLSelectElement && el.dataset.crise && el.value) void engagerSur(el.value, el.dataset.crise, Number(el.dataset.menace));
  };

  zone.addEventListener("click", surClic);
  zone.addEventListener("change", surChangement);
  const fin = m.abonner(surMagasin);
  rendre();
  return () => {
    fin();
    zone.removeEventListener("click", surClic);
    zone.removeEventListener("change", surChangement);
    zone.replaceChildren();
  };
}
