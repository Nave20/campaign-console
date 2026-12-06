// Règles pures de la Réserve (unités) : tri, groupes, déplacement, statuts, engagement, couverture.
import type { Crise, StatutUnite, Unite } from "../types";
import { ajouterJours } from "./dates";

export const STATUTS_UNITE: Record<StatutUnite, string> = {
  disponible: "Disponible", engage: "Engagée", blesse: "Indisponible", perdu: "Perdue", absent: "À gagner", vide: "Vide",
};

export const SANS_GROUPE = "Sans groupe";

/** Une unité engagée ou blessée redevient disponible à sa date de retour, sauf tant qu'une mission est suivie (`suivie`). */
export function statutEffectif(u: Unite, date: string, suivie: boolean): StatutUnite {
  if (!suivie && (u.statut === "engage" || u.statut === "blesse") && u.retour && u.retour <= date) return "disponible";
  return u.statut;
}

export function groupeDe(u: Unite): string {
  return (u.groupe ?? "").trim() || SANS_GROUPE;
}

/** Unités par `ordre` (99 sans ordre), puis par nom. */
export function unitesTriees(unites: Record<string, Unite>): [string, Unite][] {
  return Object.entries(unites).sort(
    (a, b) => (a[1].ordre ?? 99) - (b[1].ordre ?? 99) || (a[1].nom || "").localeCompare(b[1].nom || "", "fr"),
  );
}

/** Groupes dans l'ordre de leur première unité ; « Sans groupe » en dernier s'il sert. */
export function groupes(unites: Record<string, Unite>): string[] {
  const vus: string[] = [];
  for (const [, u] of unitesTriees(unites)) {
    const g = groupeDe(u);
    if (!vus.includes(g)) vus.push(g);
  }
  return [...vus.filter((g) => g !== SANS_GROUPE), ...vus.filter((g) => g === SANS_GROUPE)];
}

/**
 * Place l'unité `uid` dans `groupe`, avant l'unité `avant` (fin du groupe si null), et renumérote `ordre` de 1 à n.
 * Ne renvoie que les unités dont l'ordre ou le groupe change.
 */
export function deplacer(unites: Record<string, Unite>, uid: string, groupe: string, avant: string | null): [string, Partial<Unite>][] {
  const ids = unitesTriees(unites).map(([id]) => id).filter((id) => id !== uid);
  let pos = avant !== null && avant !== uid ? ids.indexOf(avant) : -1;
  if (pos < 0) {
    pos = ids.length;
    for (let i = ids.length - 1; i >= 0; i--) {
      if (groupeDe(unites[ids[i]]) === groupe) { pos = i + 1; break; }
    }
  }
  ids.splice(pos, 0, uid);
  const patchs: [string, Partial<Unite>][] = [];
  ids.forEach((id, i) => {
    const u = unites[id];
    const p: Partial<Unite> = {};
    if (u.ordre !== i + 1) p.ordre = i + 1;
    if (id === uid && groupeDe(u) !== groupe) p.groupe = groupe === SANS_GROUPE ? "" : groupe;
    if (Object.keys(p).length) patchs.push([id, p]);
  });
  return patchs;
}

/** Champs à changer quand une unité passe au statut `statut` à la date en jeu `date`. */
export function patchStatut(u: Unite, statut: StatutUnite, date: string): Partial<Unite> {
  const p: Partial<Unite> = { statut };
  if (statut === "disponible" || statut === "absent" || statut === "vide") {
    p.affectation = null; p.mission = ""; p.retour = "";
  }
  if (statut === "vide") { p.membres = 0; p.force = 0; }
  if ((statut === "engage" || statut === "blesse") && !u.retour) p.retour = ajouterJours(date, 14);
  return p;
}

/** Engage une unité sur la menace `i` de la crise `cid`. */
export function engager(crise: Crise, cid: string, i: number): Partial<Unite> {
  return { statut: "engage", affectation: { crise: cid, menace: i }, mission: crise.menaces[i].t, retour: ajouterJours(crise.date, 14) };
}

/** Couverture d'une menace : unités affectées (sauf perdues) et leur puissance cumulée. */
export function couverture(
  cid: string, i: number, menace: { force: number }, unites: Record<string, Unite>,
): { etat: "personne" | "insuffisant" | "couverte"; force: number; unites: string[] } {
  const ids = Object.entries(unites)
    .filter(([, u]) => u.statut !== "perdu" && u.affectation?.crise === cid && u.affectation.menace === i)
    .map(([id]) => id);
  const force = ids.reduce((n, id) => n + (unites[id].force ?? 0), 0);
  return { etat: !ids.length ? "personne" : force >= menace.force ? "couverte" : "insuffisant", force, unites: ids };
}

const REFUS: Partial<Record<StatutUnite, string>> = { absent: "Absente", blesse: "Indisponible", perdu: "Perdue", vide: "Vide" };

/** Une unité peut-elle être glissée sur un lieu ? (règles de `deploiement.mjs` du module Foundry) */
export function deployable(u: Unite): { ok: boolean; raison: string } {
  if (groupeDe(u) === STATUTS_UNITE.absent) return { ok: false, raison: STATUTS_UNITE.absent };
  const raison = REFUS[u.statut];
  return raison ? { ok: false, raison } : { ok: true, raison: "" };
}
