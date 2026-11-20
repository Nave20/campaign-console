import type { Valeur } from "../types";

export interface Ligne { nom: string; valeur: string | number; max?: number }
export interface Bloc { titre: string; lignes: Ligne[] }
export interface Fiche { entete: Ligne[]; blocs: Bloc[]; autres: Ligne[] }

type Paires = [string, string][];

const ATTRIBUTS: Paires = [
  ["force", "Force"], ["dexterite", "Dextérité"], ["vigueur", "Vigueur"],
  ["charisme", "Charisme"], ["manipulation", "Manipulation"], ["apparence", "Apparence"],
  ["perception", "Perception"], ["intelligence", "Intelligence"], ["astuce", "Astuce"],
];
const CAPACITES: Paires = [
  ["vigilance", "Vigilance"], ["athletisme", "Athlétisme"], ["bagarre", "Bagarre"], ["esquive", "Esquive"],
  ["empathie", "Empathie"], ["expression", "Expression"], ["intimidation", "Intimidation"],
  ["intuition", "Intuition"], ["subterfuge", "Subterfuge"], ["commandement", "Commandement"],
  ["connaissance_de_la_rue", "Connaissance de la rue"], ["conduite", "Conduite"], ["etiquette", "Étiquette"],
  ["armes_a_feu", "Armes à feu"], ["melee", "Mêlée"], ["furtivite", "Furtivité"], ["survie", "Survie"],
  ["artisanat", "Artisanat"], ["arts_martiaux", "Arts martiaux"], ["meditation", "Méditation"],
  ["technologie", "Technologie"], ["instruments", "Instruments"], ["informatique", "Informatique"],
  ["erudition", "Érudition"], ["investigation", "Investigation"], ["medecine", "Médecine"],
  ["occultisme", "Occultisme"], ["politique", "Politique"], ["sciences", "Sciences"],
  ["esoterisme", "Ésotérisme"], ["cosmologie", "Cosmologie"], ["recherche", "Recherche"],
  ["linguistique", "Linguistique"], ["art", "Art"], ["pratique", "Pratique"],
];
const SPHERES: Paires = [
  ["correspondance", "Correspondance"], ["entropie", "Entropie"], ["forces", "Forces"], ["vie", "Vie"],
  ["matiere", "Matière"], ["mental", "Esprit (Psyché)"], ["esprit", "Esprit"], ["prime", "Prime"], ["temps", "Temps"],
];
const MAGE_AUTRES: Paires = [["arete", "Arété"], ["quintessence", "Quintessence"], ["paradoxe", "Paradoxe"]];
const VERTUS: Paires = [["conscience", "Conscience"], ["maitrise_de_soi", "Maîtrise de soi"], ["courage", "Courage"]];
const LISTES: Paires = [["historiques", "Historiques"], ["atouts", "Atouts"], ["handicaps", "Handicaps"]];
const DEGATS: Paires = [
  ["degats_contondants", "Dégâts contondants"], ["degats_letaux", "Dégâts létaux"], ["degats_aggraves", "Dégâts aggravés"],
];
const ENTETE: Paires = [
  ["creature", "Créature"], ["clan", "Clan"], ["tradition", "Tradition"],
  ["nature", "Nature"], ["attitude", "Attitude"], ["concept", "Concept"],
];
const IGNORES = ["type", "tags", "portrait", "jeton", "campagne", "chronique"];
const LIBELLES_AUTRES: Record<string, string> = {
  secte: "Secte", sire: "Sire", cabale: "Cabale", paradigme: "Paradigme", specialites: "Spécialités",
};

const vide = (v: Valeur | undefined): boolean =>
  v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

function nombre(v: Valeur | undefined): number | null {
  if (typeof v === "number") return v;
  if (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))) return Number(v);
  return null;
}

function texte(v: Valeur): string | number {
  if (Array.isArray(v)) return v.join(", ");
  if (typeof v === "boolean") return v ? "oui" : "non";
  return v === null ? "" : v;
}

function humaniser(cle: string): string {
  const s = cle.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Construit une fiche de PNJ à partir des propriétés d'une note. */
export function construireFiche(p: Record<string, Valeur>): Fiche {
  const vus = new Set<string>([...IGNORES, "echelle_max"]);
  const max = nombre(p.echelle_max) ?? 5;

  const points = (liste: Paires, zero = true): Ligne[] => {
    const r: Ligne[] = [];
    for (const [cle, nom] of liste) {
      const n = nombre(p[cle]);
      if (n === null) continue;
      vus.add(cle);
      if (n === 0 && !zero) continue;
      r.push({ nom, valeur: n, max });
    }
    return r;
  };
  const textes = (liste: Paires): Ligne[] => {
    const r: Ligne[] = [];
    for (const [cle, nom] of liste) {
      if (vide(p[cle])) continue;
      vus.add(cle);
      r.push({ nom, valeur: texte(p[cle]) });
    }
    return r;
  };

  const entete = textes(ENTETE);
  const capacites = [...points(CAPACITES, false), ...textes([["capacites_secondaires", "Capacités secondaires"]])];

  const sang: Ligne[] = [];
  const s = nombre(p.sang);
  if (s !== null) {
    vus.add("sang");
    vus.add("sang_max");
    const sm = nombre(p.sang_max);
    sang.push(sm === null ? { nom: "Sang", valeur: s } : { nom: "Sang", valeur: s, max: sm });
  }
  const spt = nombre(p.sang_par_tour);
  if (spt !== null) { vus.add("sang_par_tour"); sang.push({ nom: "Sang par tour", valeur: spt }); }
  const voie = textes([["voie", "Voie"]]);
  const vv = nombre(p.voie_valeur);
  if (vv !== null) { vus.add("voie_valeur"); voie.push({ nom: "Valeur de la voie", valeur: vv, max: 10 }); }
  const gen = nombre(p.generation);
  if (gen !== null) vus.add("generation");
  const disciplines: Ligne[] = [
    ...textes([["disciplines", "Disciplines"]]),
    ...(gen !== null ? [{ nom: "Génération", valeur: gen }] : []),
    ...sang, ...points(VERTUS), ...voie,
  ];

  const sante: Ligne[] = [];
  const vp = nombre(p.volonte_permanente);
  if (vp !== null) { vus.add("volonte_permanente"); sante.push({ nom: "Volonté permanente", valeur: vp, max }); }
  const vt = nombre(p.volonte_temporaire);
  if (vt !== null) { vus.add("volonte_temporaire"); sante.push({ nom: "Volonté temporaire", valeur: vt, max: vp ?? max }); }
  sante.push(...textes([["sante_niveaux", "Niveaux de santé"]]), ...textes(DEGATS));

  const blocs: Bloc[] = [
    { titre: "Attributs", lignes: points(ATTRIBUTS) },
    { titre: "Capacités", lignes: capacites },
    { titre: "Sphères", lignes: [...points(SPHERES), ...points(MAGE_AUTRES)] },
    { titre: "Disciplines", lignes: disciplines },
    { titre: "Historiques, atouts, handicaps", lignes: textes(LISTES) },
    { titre: "Volonté et santé", lignes: sante },
  ].filter((b) => b.lignes.length > 0);

  const autres: Ligne[] = [];
  for (const [cle, v] of Object.entries(p)) {
    if (vus.has(cle) || vide(v)) continue;
    autres.push({ nom: LIBELLES_AUTRES[cle] ?? humaniser(cle), valeur: texte(v) });
  }
  return { entete, blocs, autres };
}
