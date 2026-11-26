// Règles des fronts : actes, jauges de chaleur, frise des 14 derniers jours et interventions.
import type { Campagne, Front, Presage, ReglagesChauffe } from "../types";
import { ajouterJours, joursEntre } from "./dates";

export const ACTES = [
  { numero: "I", titre: "Prendre les rênes", debut: "2019-04-16" },
  { numero: "II", titre: "Tenir la ligne", debut: "2019-07-01" },
  { numero: "III", titre: "L'heure des comptes", debut: "2019-11-01" },
  { numero: "IV", titre: "Le jugement", debut: "2020-03-01" },
] as const;

export function acteDe(date: string): { numero: string; titre: string } {
  let a: (typeof ACTES)[number] = ACTES[0];
  for (const x of ACTES) if (date >= x.debut) a = x;
  return { numero: a.numero, titre: a.titre };
}

export function frontsTries(c: Campagne): Array<[string, Front]> {
  return Object.entries(c.fronts).sort((a, b) => (a[1].ordre ?? 99) - (b[1].ordre ?? 99));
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
  return c.chaleurs?.[id] ?? null; // un serveur resté sur l'ancien code n'envoie pas `chaleurs`
}

export const REGLAGES_DEFAUT: ReglagesChauffe = { jours_plein: 14, baisse_decision: 25, baisse_presage: 12, pas: 12 };

/** Réglages de chauffe, complétés par les valeurs par défaut si le serveur ne les envoie pas. */
export function reglagesDe(c: Campagne): ReglagesChauffe {
  return { ...REGLAGES_DEFAUT, ...c.reglages_chauffe };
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

export const LIBELLES: Record<MarqueFrise["type"], string> = {
  decision: "Décision", declenche: "Présage déclenché", bloque: "Présage bloqué",
};

/** Du plus récent au plus ancien, jusqu'à la date en jeu. */
export function interventions(c: Campagne, id: string): Intervention[] {
  return evenements(c, id)
    .filter((e) => e.date <= c.date_jeu)
    .map((e) => ({ date: e.date, texte: `${LIBELLES[e.type]} : ${e.titre}` }))
    .sort((a, b) => b.date.localeCompare(a.date));
}
