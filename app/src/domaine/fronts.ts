// Règles des fronts, reprises de l'artefact « Rolling in the Deep » (acteOf, isLate, renderNow, pos).
import type { Campagne, Front, Presage } from "../types";
import { ajouterJours, decomposer, finDuMois, joursEntre } from "./dates";

export const ACTES = [
  { numero: "I", titre: "Prendre les rênes", debut: "2019-04-16" },
  { numero: "II", titre: "Tenir la ligne", debut: "2019-07-01" },
  { numero: "III", titre: "L'heure des comptes", debut: "2019-11-01" },
  { numero: "IV", titre: "Le jugement", debut: "2020-03-01" },
] as const;

/** Mois couverts par la frise, à partir d'avril 2019. */
export const MOIS_FRISE = 13;

export function acteDe(date: string): { numero: string; titre: string } {
  let a: (typeof ACTES)[number] = ACTES[0];
  for (const x of ACTES) if (date >= x.debut) a = x;
  return { numero: a.numero, titre: a.titre };
}

const clos = (f: Front) => f.statut === "resolu" || f.statut === "perdu";

/** Un mois seul compte jusqu'à son dernier jour. */
export function enRetard(f: Front, p: Presage, date: string): boolean {
  if (p.fait || p.bloque || !p.prevu || clos(f)) return false;
  const fin = p.prevu.length < 10 ? finDuMois(p.prevu) : p.prevu;
  return date > fin;
}

export interface PresageRepere { id: string; front: Front; presage: Presage; index: number }

export function frontsTries(c: Campagne): Array<[string, Front]> {
  return Object.entries(c.fronts).sort((a, b) => (a[1].ordre ?? 99) - (b[1].ordre ?? 99));
}

function tous(c: Campagne): PresageRepere[] {
  return frontsTries(c).flatMap(([id, front]) => (front.presages ?? []).map((presage, index) => ({ id, front, presage, index })));
}

export function aDeclencher(c: Campagne): PresageRepere[] {
  return tous(c)
    .filter((x) => enRetard(x.front, x.presage, c.date_jeu))
    .sort((a, b) => a.presage.prevu.localeCompare(b.presage.prevu));
}

export function prochainPresage(c: Campagne): PresageRepere | null {
  const aVenir = tous(c)
    .filter((x) => !x.presage.fait && !x.presage.bloque && x.presage.prevu.length >= 10 && x.presage.prevu > c.date_jeu && !clos(x.front))
    .sort((a, b) => a.presage.prevu.localeCompare(b.presage.prevu));
  return aVenir[0] ?? null;
}

/** Position en % sur la frise (jour 15 pour un mois seul), bornée entre 0 et 100. */
export function positionFrise(d: string): number | null {
  if (!d) return null;
  const { a, m, j } = decomposer(d, 15);
  const mois = (a - 2019) * 12 + (m - 4) + (j - 1) / 31;
  return Math.max(0, Math.min(100, (mois / MOIS_FRISE) * 100));
}

export type Palier = "froid" | "tiede" | "chaud" | "brulant" | "plein";

export const MOTS_PALIER: Record<Palier, string> = {
  froid: "froid", tiede: "tiède", chaud: "chaud", brulant: "brûlant", plein: "plein",
};

export function palier(h: number): Palier {
  return h >= 100 ? "plein" : h >= 75 ? "brulant" : h >= 50 ? "chaud" : h >= 20 ? "tiede" : "froid";
}

/** `null` si le front n'a pas de jauge (résolu ou perdu). */
export function chaleurDe(c: Campagne, id: string): number | null {
  return c.chaleurs[id] ?? null;
}

export function presageEnAttente(f: Front): { presage: Presage; index: number } | null {
  const index = f.presages.findIndex((p) => !p.fait && !p.bloque);
  return index < 0 ? null : { presage: f.presages[index], index };
}

export interface FrontChaud { id: string; front: Front; chaleur: number }

/** Fronts actifs avec leur chaleur, du plus chaud au moins chaud, puis par `ordre`. */
function actifsParChaleur(c: Campagne): FrontChaud[] {
  return frontsTries(c)
    .filter(([, f]) => f.statut === "actif")
    .map(([id, front]) => ({ id, front, chaleur: chaleurDe(c, id) }))
    .filter((x): x is FrontChaud => x.chaleur !== null)
    .sort((a, b) => b.chaleur - a.chaleur); // tri stable : l'ordre est déjà celui de `frontsTries`
}

/** Fronts actifs à 75 et plus. */
export function aTraiter(c: Campagne): FrontChaud[] {
  return actifsParChaleur(c).filter((x) => x.chaleur >= 75);
}

export function plusChaud(c: Campagne): FrontChaud | null {
  return actifsParChaleur(c)[0] ?? null;
}

export const JOURS_FRISE = 14;

export interface MarqueFrise { jour: number; type: "decision" | "declenche" | "bloque"; titres: string[] }

const TYPES_MARQUE: MarqueFrise["type"][] = ["decision", "declenche", "bloque"];

interface Evenement { date: string; type: MarqueFrise["type"]; titre: string }

/** Décisions citant le front, présages déclenchés et bloqués, datés. */
function evenements(c: Campagne, id: string): Evenement[] {
  const decisions = Object.values(c.decisions)
    .filter((d) => d.date && d.fronts.includes(id))
    .map((d): Evenement => ({ date: d.date, type: "decision", titre: d.titre }));
  const presages = (c.fronts[id]?.presages ?? [])
    .filter((p) => p.date && (p.fait || p.bloque))
    .map((p): Evenement => ({ date: p.date, type: p.fait ? "declenche" : "bloque", titre: p.t }));
  return [...decisions, ...presages];
}

/** Les 14 derniers jours : `jour` 0 = date en jeu - 13, `jour` 13 = date en jeu. */
export function marquesFrise(c: Campagne, id: string): MarqueFrise[] {
  const debut = ajouterJours(c.date_jeu, -(JOURS_FRISE - 1));
  const marques = new Map<string, MarqueFrise>();
  for (const e of evenements(c, id)) {
    if (e.date < debut || e.date > c.date_jeu) continue;
    const jour = joursEntre(debut, e.date);
    const cle = `${jour}/${e.type}`;
    const m = marques.get(cle) ?? { jour, type: e.type, titres: [] };
    m.titres.push(e.titre);
    marques.set(cle, m);
  }
  return [...marques.values()].sort((a, b) => a.jour - b.jour || TYPES_MARQUE.indexOf(a.type) - TYPES_MARQUE.indexOf(b.type));
}

export interface Intervention { date: string; texte: string }

const LIBELLES: Record<MarqueFrise["type"], string> = {
  decision: "Décision", declenche: "Présage déclenché", bloque: "Présage bloqué",
};

/** Du plus récent au plus ancien, jusqu'à la date en jeu. */
export function interventions(c: Campagne, id: string): Intervention[] {
  return evenements(c, id)
    .filter((e) => e.date <= c.date_jeu)
    .map((e) => ({ date: e.date, texte: `${LIBELLES[e.type]} : ${e.titre}` }))
    .sort((a, b) => b.date.localeCompare(a.date));
}
