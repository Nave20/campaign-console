// Plan Factions ouvert : équilibre du Conseil, cartes par groupe (tendance, attitude, notes du MJ).
// Comportement repris de l'artefact « Rolling in the Deep » (renderFactions).
// Le plan est refait à chaque nouvelle version ; un rendu est reporté pendant la frappe d'une note.
import { defautApi, ErreurServeur, type Api } from "../api";
import { DATE_MIN } from "../domaine/dates";
import { equilibre, GROUPES_DIRECTION, motAttitude, TENDANCES } from "../domaine/factions";
import type { Magasin } from "../magasin";
import { cleFocus, esc, rendreFocus } from "../outils";
import type { Direction, Tendance } from "../types";
import "./factions.css";

const CLES_ATTITUDE = ["hostile", "mefiant", "neutre", "favorable", "allie"];
const ATTITUDES_VALEURS = [-2, -1, 0, 1, 2];

function message(e: unknown): string {
  return e instanceof ErreurServeur ? e.message : String(e);
}

const borne = (a: number | undefined) => Math.max(-2, Math.min(2, Math.round(a ?? 0)));

export function ouvrirFactions(zone: HTMLElement, m: Magasin, api: Api = defautApi): () => void {
  const repliees = new Set<string>(); // cartes repliées à leur en-tête
  let modifie = false; // une note a été modifiée depuis le dernier rendu
  let reporte = false; // un rendu attend la sortie de cette note
  const saisies = new Map<string, string>(); // notes tapées pas encore enregistrées, par direction
  const enVol = new Set<string>(); // écritures de notes en cours
  const echecs = new Set<string>(); // dernières écritures de notes refusées : le texte tapé reste
  let vu: (number | string | null)[] = [];

  zone.innerHTML = `<div class="factions">
    <div role="alert" class="erreur"></div>
    <section class="equilibre" id="fac-equilibre"></section>
    <div class="outils-plan"><button type="button" class="petit" data-tout="replier">Tout replier</button><button type="button" class="petit" data-tout="deplier">Tout déplier</button></div>
    <div id="fac-groupes"></div>
  </div>`;

  const q = <T extends Element>(s: string) => zone.querySelector<T>(s)!;
  const alerte = q<HTMLElement>("[role=alert]");
  const afficherErreur = (t: string) => (alerte.textContent = t);

  // ---------- rendu ----------

  const rendreEquilibre = (ds: Direction[]) => {
    const e = equilibre(ds);
    if (!e.total && ds.length) {
      q("#fac-equilibre").innerHTML = `<h2>L'équilibre du Conseil</h2><p class="doux">Aucune Tradition dans les données.</p>`;
      return;
    }
    if (!e.total) {
      q("#fac-equilibre").innerHTML = `<h2>L'équilibre du Conseil</h2><p class="doux">Les directions des factions s'afficheront ici.</p>`;
      return;
    }
    const mots = e.parTendance.map(([k, n]) => `${TENDANCES[k]} : ${n}`);
    q("#fac-equilibre").innerHTML = `<h2>L'équilibre du Conseil</h2>
      <p>Sur ${e.total} Traditions, <b>${e.soutien}</b> soutiennent le Conseil.</p>
      <div class="barre" role="img" aria-label="${esc(mots.join(", "))}">${e.parTendance.map(([k, n]) => `<span class="seg" style="width:${(n / e.total) * 100}%;background:var(--tendance-${k})"></span>`).join("")}</div>
      <div class="legende">${e.parTendance.map(([k, n]) => `<span><i style="background:var(--tendance-${k})"></i>${esc(TENDANCES[k])} : ${n}</span>`).join("")}</div>`;
  };

  const carte = (id: string, d: Direction) => {
    const nom = esc(d.nom);
    const t: Tendance = d.tendance in TENDANCES ? d.tendance : "neutre";
    const a = borne(d.attitude);
    const ouverte = !repliees.has(id);
    const corps = `<div class="rep">${d.representant ? esc(d.representant) : ""}</div>
      <div><div class="crans" aria-hidden="true">${ATTITUDES_VALEURS.map((v) => `<span${v === a ? ` class="on" style="background:var(--attitude-${CLES_ATTITUDE[a + 2]})"` : ""}></span>`).join("")}</div>
        <div class="att-l"><span>Hostile</span><span>Envers le Conseil : <b>${esc(motAttitude(a))}</b></span><span>Allié</span></div></div>
      ${d.resume ? `<p>${esc(d.resume)}</p>` : ""}
      ${d.signes ? `<div><div class="k">Ce qu'on voit</div><p>${esc(d.signes)}</p></div>` : ""}
      ${d.levier ? `<div><div class="k">Ce qui peut les faire changer</div><p>${esc(d.levier)}</p></div>` : ""}
      <div class="edition">
        <label>Tendance <select data-fid="${esc(id)}" data-k="tendance" aria-label="Tendance de ${nom}">${(Object.entries(TENDANCES) as [Tendance, string][]).map(([k, v]) => `<option value="${k}"${k === t ? " selected" : ""}>${esc(v)}</option>`).join("")}</select></label>
        <label>Attitude <select data-fid="${esc(id)}" data-k="attitude" aria-label="Attitude de ${nom}">${ATTITUDES_VALEURS.map((v) => `<option value="${v}"${v === a ? " selected" : ""}>${esc(motAttitude(v))}</option>`).join("")}</select></label>
      </div>
      <label class="notes">Notes du MJ <textarea rows="2" maxlength="600" data-fid="${esc(id)}" data-k="notes" aria-label="Notes du MJ sur ${nom}">${esc(saisies.get(id) ?? d.notes ?? "")}</textarea></label>`;
    return `<article class="fcarte">
      <div class="tete"><button type="button" class="plier" data-plier="${esc(id)}" aria-expanded="${ouverte}" aria-label="${ouverte ? "Replier" : "Déplier"} ${nom}"><span class="fleche" aria-hidden="true">${ouverte ? "▾" : "▸"}</span> <h3>${nom}</h3></button>
        <span class="tendance t-${t}">${esc(TENDANCES[t])}</span></div>
      ${ouverte ? corps : ""}
    </article>`;
  };

  const rendre = () => {
    const c = m.campagne;
    vu = [c?.version ?? null, m.erreur];
    modifie = false;
    reporte = false;
    if (!c) {
      q("#fac-equilibre").innerHTML = `<p class="doux">${esc(m.erreur ?? "En attente du serveur")}</p>`;
      q("#fac-groupes").innerHTML = "";
      return;
    }
    const defile = zone.parentElement?.scrollTop ?? 0;
    const focus = cleFocus(zone);
    const toutes = Object.entries(c.directions).sort((x, y) => (x[1].ordre ?? 99) - (y[1].ordre ?? 99));
    rendreEquilibre(toutes.map(([, d]) => d));
    q("#fac-groupes").innerHTML = GROUPES_DIRECTION.map((g) => {
      const items = toutes.filter(([, d]) => (GROUPES_DIRECTION as readonly string[]).includes(d.groupe) ? d.groupe === g : g === "Autres");
      return items.length ? `<section class="fgroupe"><h2>${esc(g)}</h2><div class="fcartes">${items.map(([id, d]) => carte(id, d)).join("")}</div></section>` : "";
    }).join("") || `<p class="doux">Aucune direction pour l'instant.</p>`;
    const presentes = new Set([...zone.querySelectorAll<HTMLElement>("textarea[data-fid]")].map((t) => t.dataset.fid!));
    for (const id of [...saisies.keys()]) if (!presentes.has(id)) saisies.delete(id);
    for (const id of [...repliees]) if (!c.directions[id]) repliees.delete(id);
    rendreFocus(zone, focus);
    if (zone.parentElement) zone.parentElement.scrollTop = defile;
  };

  /** Une note qu'on est en train de modifier : on attend sa sortie avant de refaire le plan. */
  const saisieEnCours = () => {
    const a = document.activeElement;
    return modifie && a instanceof HTMLTextAreaElement && zone.contains(a);
  };

  const surMagasin = () => {
    const maintenant = [m.campagne?.version ?? null, m.erreur];
    if (maintenant.every((v, i) => v === vu[i])) return;
    if (saisieEnCours()) {
      reporte = true;
      return;
    }
    rendre();
  };

  // ---------- écritures ----------

  const date = () => m.campagne?.date_jeu ?? DATE_MIN;

  /** Écrit la direction à partir de la copie la plus récente du magasin ; faux en cas d'échec (message affiché). */
  const ecrire = async (id: string, champ: "tendance" | "attitude" | "notes", valeur: string | number): Promise<boolean> => {
    const d = m.campagne?.directions[id];
    if (!d) return false;
    try {
      const r = await api.ecrireDocument("directions", id, { ...d, [champ]: valeur });
      if (r) m.appliquer(r);
      return true;
    } catch (e) {
      afficherErreur(message(e));
      return false;
    }
  };

  /** « Dernier événement » : dans un try séparé, car la direction est déjà écrite. */
  const noter = async (texte: string) => {
    try {
      const r = await api.ecrireEtat({ dernier: { front: "", texte, date: date() } });
      if (r) m.appliquer(r);
    } catch (e) {
      afficherErreur(`Enregistré, mais le dernier événement n'a pas été mis à jour : ${message(e)}`);
    }
  };

  const changerSelect = async (id: string, champ: "tendance" | "attitude", brut: string) => {
    const d = m.campagne?.directions[id];
    if (!d) return;
    afficherErreur("");
    const valeur = champ === "attitude" ? borne(Number(brut)) : brut;
    if (await ecrire(id, champ, valeur)) {
      await noter(`${d.nom} : ${champ} ${(champ === "attitude" ? motAttitude(valeur as number) : TENDANCES[valeur as Tendance] ?? brut).toLowerCase()}`);
    } else rendre(); // le choix refusé ne reste pas affiché
  };

  // ---------- événements ----------

  const surClic = (e: MouseEvent) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>("button");
    if (!b || !zone.contains(b)) return;
    if (reporte) queueMicrotask(() => { if (reporte) rendre(); });
    const d = b.dataset;
    if (d.plier) {
      if (repliees.has(d.plier)) repliees.delete(d.plier);
      else repliees.add(d.plier);
      return rendre();
    }
    if (d.tout) {
      repliees.clear();
      if (d.tout === "replier") for (const id of Object.keys(m.campagne?.directions ?? {})) repliees.add(id);
      return rendre();
    }
  };

  const surChangement = (e: Event) => {
    const el = e.target as HTMLElement;
    const id = el.dataset.fid;
    if (!id) return;
    if (el instanceof HTMLSelectElement && (el.dataset.k === "tendance" || el.dataset.k === "attitude")) {
      void changerSelect(id, el.dataset.k, el.value);
    } else if (el instanceof HTMLTextAreaElement && el.dataset.k === "notes") {
      modifie = false;
      afficherErreur("");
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
    }
  };

  const surSaisie = (e: Event) => {
    const el = e.target as HTMLElement;
    if (el instanceof HTMLTextAreaElement && el.dataset.k === "notes") {
      saisies.set(el.dataset.fid!, el.value);
      modifie = true;
    }
  };

  /** Si le focus passe à un autre élément du plan (un bouton qu'on clique), on ne remplace pas le DOM entre
   *  mousedown et mouseup : le rendu reporté se fait après l'action (voir surClic). */
  const surSortie = (e: FocusEvent) => {
    modifie = false;
    const sorti = e.target;
    if (sorti instanceof HTMLTextAreaElement && sorti.dataset.fid) {
      const id = sorti.dataset.fid;
      if (!enVol.has(id) && !echecs.has(id)) saisies.delete(id); // saisie abandonnée : le serveur reprend la main
    }
    const vers = e.relatedTarget;
    if (reporte && !(vers instanceof Node && zone.contains(vers))) rendre();
  };

  zone.addEventListener("click", surClic);
  zone.addEventListener("change", surChangement);
  zone.addEventListener("input", surSaisie);
  zone.addEventListener("focusout", surSortie);
  const fin = m.abonner(surMagasin);
  rendre();
  return () => {
    fin();
    zone.removeEventListener("click", surClic);
    zone.removeEventListener("change", surChangement);
    zone.removeEventListener("input", surSaisie);
    zone.removeEventListener("focusout", surSortie);
    zone.replaceChildren();
  };
}
