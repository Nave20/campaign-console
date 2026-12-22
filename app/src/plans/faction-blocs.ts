// Blocs d'une faction réutilisables dans l'onglet Forces : équilibre du Conseil, case au-dessus de la pyramide
// (représentant, attitude, tendance) et texte sous la liste (résumé, signes, levier, réglages, notes du MJ).
// Comportement repris de l'ancien onglet Factions. L'éditeur ne cherche rien dans le DOM : il travaille depuis la cible
// de l'événement (data-fid, data-k) ; l'hôte lui transmet change / input / focusout et refait son rendu.
import { ErreurServeur, type Api } from "../api";
import { DATE_MIN } from "../domaine/dates";
import { equilibre, motAttitude, TENDANCES } from "../domaine/factions";
import type { Magasin } from "../magasin";
import { esc } from "../outils";
import type { Direction, Tendance } from "../types";
import "./faction-blocs.css";

const CLES_ATTITUDE = ["hostile", "mefiant", "neutre", "favorable", "allie"];
const ATTITUDES_VALEURS = [-2, -1, 0, 1, 2];

const message = (e: unknown): string => (e instanceof ErreurServeur ? e.message : String(e));
const borne = (a: number | undefined) => Math.max(-2, Math.min(2, Math.round(a ?? 0)));

/** L'équilibre du Conseil : phrase de soutien, barre par tendance et légende. */
export function equilibreHtml(directions: Direction[]): string {
  const e = equilibre(directions);
  const titre = `<h2>L'équilibre du Conseil</h2>`;
  if (!e.total && directions.length) return `${titre}<p class="doux">Aucune Tradition dans les données.</p>`;
  if (!e.total) return `${titre}<p class="doux">Les directions des factions s'afficheront ici.</p>`;
  const mots = e.parTendance.map(([k, n]) => `${TENDANCES[k]} : ${n}`);
  return `${titre}
      <p>Sur ${e.total} Traditions, <b>${e.soutien}</b> soutiennent le Conseil.</p>
      <div class="fac-barre" role="img" aria-label="${esc(mots.join(", "))}">${e.parTendance.map(([k, n]) => `<span class="seg" style="width:${(n / e.total) * 100}%;background:var(--tendance-${k})"></span>`).join("")}</div>
      <div class="fac-legende">${e.parTendance.map(([k, n]) => `<span><i style="background:var(--tendance-${k})"></i>${esc(TENDANCES[k])} : ${n}</span>`).join("")}</div>`;
}

export interface EditeurFaction {
  /** Case au-dessus de la pyramide : représentant, crans d'attitude, « Envers le Conseil : <mot> », étiquette de tendance. */
  caseHtml(id: string, d: Direction): string;
  /** Bloc sous la liste : résumé, « Ce qu'on voit », « Ce qui peut les faire changer », sélecteurs Tendance et Attitude, notes du MJ. */
  texteHtml(id: string, d: Direction): string;
  /** Vrai si l'événement venait d'un champ du bloc faction (et a été traité). */
  surChangement(e: Event): boolean;
  surSaisie(e: Event): boolean;
  surSortie(e: FocusEvent): void;
}

export function creerEditeurFaction(m: Magasin, api: Api, dire: (t: string) => void, rendre: () => void): EditeurFaction {
  const saisies = new Map<string, string>(); // notes tapées pas encore enregistrées, par direction
  const enVol = new Set<string>(); // écritures de notes en cours
  const echecs = new Set<string>(); // dernières écritures de notes refusées : le texte tapé reste

  const tendanceDe = (d: Direction): Tendance => (d.tendance in TENDANCES ? d.tendance : "neutre");

  const caseHtml = (_id: string, d: Direction) => {
    const t = tendanceDe(d);
    const a = borne(d.attitude);
    return `<div class="fac-case">
      <div class="rep">${d.representant ? esc(d.representant) : ""}</div>
      <div><div class="fac-crans" aria-hidden="true">${ATTITUDES_VALEURS.map((v) => `<span${v === a ? ` class="on" style="background:var(--attitude-${CLES_ATTITUDE[a + 2]})"` : ""}></span>`).join("")}</div>
        <div class="fac-att"><span>Hostile</span><span>Envers le Conseil : <b>${esc(motAttitude(a))}</b></span><span>Allié</span></div></div>
      <span class="fac-tendance t-${t}">${esc(TENDANCES[t])}</span>
    </div>`;
  };

  const texteHtml = (id: string, d: Direction) => {
    const nom = esc(d.nom);
    const t = tendanceDe(d);
    const a = borne(d.attitude);
    return `<div class="fac-texte">
      ${d.resume ? `<p>${esc(d.resume)}</p>` : ""}
      ${d.signes ? `<div><div class="fac-k">Ce qu'on voit</div><p>${esc(d.signes)}</p></div>` : ""}
      ${d.levier ? `<div><div class="fac-k">Ce qui peut les faire changer</div><p>${esc(d.levier)}</p></div>` : ""}
      <div class="fac-edition">
        <label>Tendance <select data-fid="${esc(id)}" data-k="tendance" aria-label="Tendance de ${nom}">${(Object.entries(TENDANCES) as [Tendance, string][]).map(([k, v]) => `<option value="${k}"${k === t ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></label>
        <label>Attitude <select data-fid="${esc(id)}" data-k="attitude" aria-label="Attitude de ${nom}">${ATTITUDES_VALEURS.map((v) => `<option value="${v}"${v === a ? " selected" : ""}>${esc(motAttitude(v))}</option>`).join("")}</select></label>
      </div>
      <label class="fac-notes">Notes du MJ <textarea rows="2" maxlength="600" data-fid="${esc(id)}" data-k="notes" aria-label="Notes du MJ sur ${nom}">${esc(saisies.get(id) ?? d.notes ?? "")}</textarea></label>
    </div>`;
  };

  /** Écrit la direction à partir de la copie la plus récente du magasin ; faux en cas d'échec (message affiché). */
  const ecrire = async (id: string, champ: "tendance" | "attitude" | "notes", valeur: string | number): Promise<boolean> => {
    const d = m.campagne?.directions[id];
    if (!d) return false;
    try {
      const r = await api.ecrireDocument("directions", id, { ...d, [champ]: valeur });
      if (r) m.appliquer(r);
      return true;
    } catch (e) {
      dire(message(e));
      return false;
    }
  };

  /** « Dernier événement » : dans un try séparé, car la direction est déjà écrite. */
  const noter = async (texte: string) => {
    try {
      const r = await api.ecrireEtat({ dernier: { front: "", texte, date: m.campagne?.date_jeu ?? DATE_MIN } });
      if (r) m.appliquer(r);
    } catch (e) {
      dire(`Enregistré, mais le dernier événement n'a pas été mis à jour : ${message(e)}`);
    }
  };

  const changerSelect = async (id: string, champ: "tendance" | "attitude", brut: string) => {
    const d = m.campagne?.directions[id];
    if (!d) return;
    dire("");
    const valeur = champ === "attitude" ? borne(Number(brut)) : brut;
    if (await ecrire(id, champ, valeur)) {
      await noter(`${d.nom} : ${champ} ${(champ === "attitude" ? motAttitude(valeur as number) : TENDANCES[valeur as Tendance] ?? brut).toLowerCase()}`);
    } else rendre(); // le choix refusé ne reste pas affiché
  };

  const surChangement = (e: Event): boolean => {
    const el = e.target as HTMLElement;
    const id = el.dataset?.fid;
    if (!id) return false;
    if (el instanceof HTMLSelectElement && (el.dataset.k === "tendance" || el.dataset.k === "attitude")) {
      void changerSelect(id, el.dataset.k, el.value);
      return true;
    }
    if (el instanceof HTMLTextAreaElement && el.dataset.k === "notes") {
      dire("");
      saisies.set(id, el.value);
      enVol.add(id);
      echecs.delete(id);
      void ecrire(id, "notes", el.value).then((ok) => {
        enVol.delete(id);
        if (ok) saisies.delete(id);
        else {
          echecs.add(id);
          rendre();
        }
      });
      return true;
    }
    return false;
  };

  const surSaisie = (e: Event): boolean => {
    const el = e.target as HTMLElement;
    if (el instanceof HTMLTextAreaElement && el.dataset.k === "notes" && el.dataset.fid) {
      saisies.set(el.dataset.fid, el.value);
      return true;
    }
    return false;
  };

  const surSortie = (e: FocusEvent): void => {
    const sorti = e.target;
    if (sorti instanceof HTMLTextAreaElement && sorti.dataset.k === "notes" && sorti.dataset.fid) {
      const id = sorti.dataset.fid;
      if (!enVol.has(id) && !echecs.has(id)) saisies.delete(id); // saisie abandonnée : le serveur reprend la main
    }
  };

  return { caseHtml, texteHtml, surChangement, surSaisie, surSortie };
}
