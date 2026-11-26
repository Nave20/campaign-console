// Domaine des forces : cases (rang x places x occupants), pions, rapprochement des fiches de la vault.
import type { Campagne, Force, Occupant, Personnage } from "../types";

export type Pion = "fiche" | "afaire" | "redemp" | "introuvable" | "libre";
export type Fiches = Map<string, Personnage> | null;

export interface Case {
  rang: number;
  places: number;
  occupants: [string, Occupant][];
  libres: number;
}

export interface Rapprochement {
  forceId: string;
  sous_groupe: string | null;
  rang: number;
}

export function normaliser(t: string): string {
  return t
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae")
    .replace(/’/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function etatPion(o: Occupant, fiches: Fiches): Pion {
  if (!o.note) return o.nature === "redempteur" && !o.nom.trim() ? "redemp" : "afaire";
  if (fiches && !fiches.has(o.note)) return "introuvable";
  return "fiche";
}

export function casesDe(c: Campagne, forceId: string, sg: string | null): Case[] {
  const f = c.forces[forceId];
  if (!f) return [];
  const places = new Map<number, number>([[f.rang_base, 0]]);
  for (const [cle, parRang] of Object.entries(f.places)) {
    if (sg !== null && cle !== sg) continue;
    for (const [rang, n] of Object.entries(parRang)) {
      places.set(Number(rang), (places.get(Number(rang)) ?? 0) + n);
    }
  }
  const occ = new Map<number, [string, Occupant][]>();
  for (const [id, o] of Object.entries(c.occupants)) {
    if (o.force !== forceId || (sg !== null && o.sous_groupe !== sg)) continue;
    const liste = occ.get(o.rang) ?? [];
    liste.push([id, o]);
    occ.set(o.rang, liste);
    if (!places.has(o.rang)) places.set(o.rang, 0);
  }
  return [...places.keys()]
    .sort((a, b) => b - a)
    .map((rang) => {
      const occupants = occ.get(rang) ?? [];
      const p = places.get(rang) ?? 0;
      return { rang, places: p, occupants, libres: p - occupants.length };
    });
}

export function compteurs(cases: Case[], fiches: Fiches) {
  const r = { fiches: 0, aCreer: 0, redempteurs: 0, libres: 0 };
  for (const k of cases) {
    if (k.libres > 0) r.libres += k.libres;
    for (const [, o] of k.occupants) {
      const e = etatPion(o, fiches);
      if (e === "fiche") r.fiches++;
      else if (e === "afaire") r.aCreer++;
      else if (e === "redemp") r.redempteurs++;
    }
  }
  return r;
}

/** Compteurs d'une force (sg null) ou d'une maison. Sur toute une force à maisons, les places libres se comptent
 * maison par maison : une maison trop pleine ne cache pas les places libres d'une autre. */
export function compteursDe(c: Campagne, forceId: string, sg: string | null, fiches: Fiches) {
  const r = compteurs(casesDe(c, forceId, sg), fiches);
  const f = c.forces[forceId];
  if (f && sg === null && f.sous_groupes.length) {
    r.libres = f.sous_groupes.reduce((s, m) => s + compteurs(casesDe(c, forceId, m), null).libres, 0);
  }
  return r;
}

/** Nombre de places (le « N mages » des barres, de l'en-tête et des maisons). */
export const placesDe = (cases: Case[]) => cases.reduce((s, k) => s + k.places, 0);

export interface Barre {
  forceId: string;
  nom: string;
  segments: { libelle: string; n: number }[];
  total: number;
  fiches: number;
  libres: number;
}

/** `fiches` : fiches de la vault, pour compter les pions « fiche » comme le détail (null : vault inconnue). */
export function barres(c: Campagne, groupe: string, fiches: Fiches = null): Barre[] {
  return Object.entries(c.forces)
    .filter(([, f]) => f.groupe === groupe)
    .sort(([, a], [, b]) => a.ordre - b.ordre)
    .map(([forceId, f]) => {
      const cases = casesDe(c, forceId, null);
      const total = placesDe(cases);
      const somme = (garde: (rang: number) => boolean) =>
        cases.filter((k) => garde(k.rang)).reduce((s, k) => s + k.places, 0);
      const segments =
        f.rang_base === 3
          ? [
              { libelle: "Archimages", n: somme((r) => r >= 5) },
              { libelle: "Commandeurs", n: somme((r) => r === 4) },
              { libelle: "Mages", n: somme((r) => r === 3) },
            ]
          : cases.map((k) => ({ libelle: nomRang(f, k.rang), n: k.places }));
      const k = compteursDe(c, forceId, null, fiches);
      return { forceId, nom: f.nom, segments, total, fiches: k.fiches, libres: k.libres };
    });
}

function trouverSousGroupe(f: Force, candidat: string): string | null {
  const n = normaliser(candidat);
  if (!n) return null;
  for (const sg of f.sous_groupes) {
    const s = normaliser(sg);
    if (s === n || s === `maison ${n}`) return sg;
  }
  return null;
}

export function rapprocher(p: Personnage, c: Campagne): Rapprochement | null {
  if (p.arete === null || p.arete === undefined) return null;
  const m = /^([^(]*)(?:\(([^)]*)\))?/.exec(p.tradition);
  const base = normaliser(m?.[1] ?? "");
  const paren = m?.[2] ?? "";
  if (!base) return null;
  const entree = Object.entries(c.forces).find(
    ([, f]) => normaliser(f.nom) === base || f.alias.some((a) => normaliser(a) === base),
  );
  if (!entree) return null;
  const [forceId, f] = entree;
  let sous_groupe: string | null = null;
  if (f.sous_groupes.length > 0) {
    sous_groupe = trouverSousGroupe(f, paren.replace(/^\s*maison\s+/i, ""));
    if (sous_groupe === null) {
      const mc = /maison\s+([\p{L}-]+)/iu.exec(p.cabale);
      if (mc) sous_groupe = trouverSousGroupe(f, mc[1]);
    }
  }
  return { forceId, sous_groupe, rang: Math.round(p.arete) };
}

export function candidats(
  personnages: Personnage[], c: Campagne, forceId: string,
): { personnage: Personnage; rapprochement: Rapprochement }[] {
  const f = c.forces[forceId];
  if (!f) return [];
  const lies = new Set(Object.values(c.occupants).map((o) => o.note).filter(Boolean));
  const r: { personnage: Personnage; rapprochement: Rapprochement }[] = [];
  for (const p of personnages) {
    if (!p.prioritaire || normaliser(p.statut) === "archive" || lies.has(p.chemin)) continue;
    if (p.arete === null || p.arete < f.rang_base) continue;
    const rapprochement = rapprocher(p, c);
    if (rapprochement && rapprochement.forceId === forceId) r.push({ personnage: p, rapprochement });
  }
  return r;
}

export function ecarts(
  c: Campagne, forceId: string, fiches: Fiches,
): { rang: number; sous_groupe: string; texte: string }[] {
  const f = c.forces[forceId];
  if (!f) return [];
  const r: { rang: number; sous_groupe: string; texte: string }[] = [];
  const groupes = new Set<string>(f.sous_groupes.length ? f.sous_groupes : [""]);
  for (const o of Object.values(c.occupants)) if (o.force === forceId) groupes.add(o.sous_groupe);
  for (const sg of groupes) {
    for (const k of casesDe(c, forceId, sg)) {
      if (k.libres < 0) r.push({ rang: k.rang, sous_groupe: sg, texte: `${-k.libres} de trop` });
      if (!fiches) continue;
      for (const [, o] of k.occupants) {
        if (!o.note) continue;
        const fiche = fiches.get(o.note);
        if (!fiche) {
          r.push({ rang: k.rang, sous_groupe: sg, texte: `${o.nom} : fiche introuvable` });
        } else if (fiche.arete !== null && Math.round(fiche.arete) !== o.rang) {
          r.push({ rang: k.rang, sous_groupe: sg, texte: `${o.nom} : fiche à ${f.rang_nom} ${fiche.arete}` });
        }
      }
    }
  }
  return r;
}

/** Nom affiché d'un rang : « Arété 4 », ou le nom que la force lui donne (« Génération 10 et plus »). */
export function nomRang(f: Force, rang: number): string {
  return `${f.rang_nom} ${f.noms_rangs?.[String(rang)] ?? rang}`;
}

/** Mots de l'interface selon la force : les mages (rang « Arété ») se rangent par maisons, les autres par groupes. */
export function mots(f: Force): { membres: string; sousGroupe: string; unSousGroupe: string } {
  return normaliser(f.rang_nom) === "arete"
    ? { membres: "mages", sousGroupe: "maison", unSousGroupe: "une maison" }
    : { membres: "membres", sousGroupe: "groupe", unSousGroupe: "un groupe" };
}

export function demandeFiche(f: Force, sg: string): string {
  const ou = sg ? (mots(f).sousGroupe === "maison" ? `, maison ${sg}` : `, ${sg}`) : "";
  return `${f.nom}${ou}, ${nomRang(f, f.rang_base)} : crée dans la vault une fiche de PNJ de la campagne, avec une description de base.`;
}
