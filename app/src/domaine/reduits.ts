// Formes réduites des plans : l'essentiel affiché en permanence sur chaque carte de l'orbite.
import type { Campagne, Carte, Missions, Unites } from "../types";
import { dateLongue, joursEntre, pluriel } from "./dates";
import { aTrancher, campDe, ordinal } from "./carte";
import { barres } from "./forces";
import { equilibre } from "./factions";
import { aTraiter, MOTS_PALIER, palier, plusChaud, presageEnAttente } from "./fronts";
import { enCours } from "./missions";
import { couverture, statutEffectif } from "./reserve";
import { nombre, texteAvance } from "./coffre";

export { statutEffectif };

/** `v` : nombre de notes de la vault, une fois la vault relue ; `ms` : suivi des missions (absent tant que non lu). */
export interface Donnees { c: Campagne | null; u: Unites | null; k: Carte | null; v?: number | null; ms?: Missions | null }
/**
 * Carte de l'accueil : `lignes[0]` est le fait, `lignes[1]` l'appui (une troisième ligne n'est pas affichée).
 * `jauge.part` va de 0 à 1 ; `alerte` met l'appui en évidence (arrondissement à trancher).
 */
export interface ResumePlan { lignes: string[]; chiffres: string; jauge?: { part: number; teinte: "accent" | "chaleur" }; alerte?: boolean }

const ATTENTE: ResumePlan = { lignes: ["En attente du serveur"], chiffres: "" };

function couper(t: string, n = 80): string {
  return t.length <= n ? t : t.slice(0, n - 1).trimEnd() + "…";
}

export function resumeFronts({ c }: Donnees): ResumePlan {
  if (!c) return ATTENTE;
  const fronts = Object.values(c.fronts);
  const actifs = fronts.filter((f) => f.statut === "actif").length;
  const tombes = fronts.reduce((n, f) => n + f.presages.filter((p) => p.fait).length, 0);
  const brulants = aTraiter(c).length;
  const chaud = plusChaud(c);
  const attente = chaud && presageEnAttente(chaud.front);
  return {
    lignes: chaud
      ? [`${chaud.front.code} est ${MOTS_PALIER[palier(chaud.chaleur)]}`, attente ? couper(attente.presage.t) : "Plus de présage en attente"]
      : ["Aucun front actif"],
    ...(chaud && { jauge: { part: Math.max(0, Math.min(1, chaud.chaleur / 100)), teinte: "chaleur" as const } }),
    chiffres: `${pluriel(actifs, "actif", "actifs")} · ${pluriel(tombes, "présage tombé", "présages tombés")} · ${pluriel(brulants, "brûlant", "brûlants")}`,
  };
}

/** Décisions de la plus récente à la plus ancienne (date en jeu, puis date de création). */
export function decisionsTriees(c: Campagne) {
  return Object.entries(c.decisions).sort(
    (a, b) => (b[1].date || "").localeCompare(a[1].date || "") || (b[1].cree || "").localeCompare(a[1].cree || ""),
  );
}

export function resumeDecisions({ c }: Donnees): ResumePlan {
  if (!c) return ATTENTE;
  const liste = decisionsTriees(c);
  const d = liste[0]?.[1];
  return {
    lignes: d ? [couper(d.titre), `Dernière décision, le ${dateLongue(d.date)}`] : ["Aucune décision"],
    chiffres: pluriel(liste.length, "décision", "décisions"),
  };
}

export function resumeFactions({ c }: Donnees): ResumePlan {
  if (!c) return ATTENTE;
  const ds = Object.values(c.directions);
  const chiffres = pluriel(ds.length, "direction", "directions");
  if (!ds.length) return { lignes: ["Rien ne bouge"], chiffres };
  const { total, soutien } = equilibre(ds);
  const traditions = `${soutien} ${soutien <= 1 ? "Tradition" : "Traditions"} sur ${total} ${soutien <= 1 ? "soutient" : "soutiennent"} le Conseil`;
  const offensives = ds.filter((d) => d.tendance === "offensive").length;
  return { lignes: [traditions, pluriel(offensives, "faction à l'offensive", "factions à l'offensive")], chiffres };
}

export function resumeReserve({ c, u, ms }: Donnees): ResumePlan {
  if (!u) return ATTENTE;
  const date = c?.date_jeu || u.date_jeu;
  const statuts = Object.entries(u.unites).map(([id, x]) => statutEffectif(x, date, enCours(ms ?? null, id) !== null));
  const n = (s: string) => statuts.filter((x) => x === s).length;
  return {
    lignes: [pluriel(n("disponible"), "unité disponible", "unités disponibles"), pluriel(n("engage"), "engagée", "engagées")],
    chiffres: pluriel(statuts.length, "unité", "unités"),
  };
}

/** Nuits de crise : la prochaine (date en jeu ou après, puis `ordre`) et combien de ses menaces sont couvertes. */
export function resumeCrises({ c, u }: Donnees): ResumePlan {
  if (!c) return ATTENTE;
  const toutes = Object.entries(c.crises);
  const chiffres = pluriel(toutes.length, "nuit de crise", "nuits de crise");
  const prochaine = toutes
    .filter(([, cr]) => cr.date >= c.date_jeu)
    .sort((a, b) => a[1].date.localeCompare(b[1].date) || a[1].ordre - b[1].ordre)[0];
  if (!prochaine) return { lignes: ["Aucune nuit de crise à venir"], chiffres };
  const [cid, cr] = prochaine;
  const dj = joursEntre(c.date_jeu, cr.date);
  const quand = dj === 0 ? "cette nuit" : `dans ${pluriel(dj, "jour", "jours")}`;
  const k = u ? cr.menaces.filter((mn, i) => couverture(cid, i, mn, u.unites).etat === "couverte").length : 0;
  return { lignes: [`Prochaine : ${cr.titre}`, `${quand} · ${pluriel(k, "menace couverte", "menaces couvertes")} sur ${cr.menaces.length}`], chiffres };
}

export function resumeCarte({ k }: Donnees): ResumePlan {
  if (!k) return ATTENTE;
  const lieux = Object.values(k.lieux);
  const reveles = lieux.filter((l) => l.pj === true).length;
  const compte = `${pluriel(reveles, "lieu révélé", "lieux révélés")} sur ${lieux.length}`;
  const ns = aTrancher(k);
  if (!ns.length) return { lignes: [compte], chiffres: "", jauge: { part: lieux.length ? reveles / lieux.length : 0, teinte: "accent" } };
  if (ns.length > 1) return { lignes: [`${ns.length} arrondissements à trancher`, ns.map(ordinal).join(", ")], chiffres: compte, alerte: true };
  const camps = campDe(k, ns[0]).egalite;
  const joints = camps.length > 1 ? `${camps.slice(0, -1).join(", ")} et ${camps[camps.length - 1]}` : camps[0];
  return { lignes: [`${ordinal(ns[0])} à trancher`, `${joints} à égalité`], chiffres: compte, alerte: true };
}

export function resumeVault({ v }: Donnees): ResumePlan {
  return { lignes: ["Recherche dans la vault"], chiffres: v == null ? "" : pluriel(v, "note", "notes") };
}

/** Forces : mages et places libres des Traditions ; les trois forces (tous groupes) qui ont le plus de places libres. */
export function resumeForces({ c }: Donnees): ResumePlan {
  if (!c) return ATTENTE;
  const groupes = [...new Set(Object.values(c.forces).map((f) => f.groupe))];
  if (!groupes.length) return { lignes: ["Aucune force"], chiffres: "—" };
  const parGroupe = new Map(groupes.map((g) => [g, barres(c, g)]));
  const traditions = parGroupe.get("Traditions") ?? [];
  const total = traditions.reduce((s, b) => s + b.total, 0);
  const libres = traditions.reduce((s, b) => s + b.libres, 0);
  const lignes = [...parGroupe.values()].flat()
    .filter((b) => b.libres > 0)
    .sort((a, b) => b.libres - a.libres || c.forces[a.forceId].ordre - c.forces[b.forceId].ordre)
    .slice(0, 3)
    .map((b) => `${b.nom} : ${b.libres} libres`);
  return { lignes: lignes.length ? [lignes[0], ...(lignes.length > 1 ? [lignes.slice(1).join(" · ")] : [])] : ["Aucune place libre"], chiffres: `${total} · ${libres} libres` };
}

/** Coffre : tass en caisse, mois d'avance (jauge), artefacts et teintes ; alerte quand le coffre est à sec ou vide. */
export function resumeCoffre({ c }: Donnees): ResumePlan {
  if (!c) return ATTENTE;
  const k = c.coffre;
  if (!k) return { lignes: ["Le coffre n'est pas encore rempli"], chiffres: "" };
  const a = texteAvance(k.avance);
  return {
    lignes: [`${nombre(k.tass.solde)} tass en caisse`, a.phrase],
    ...(k.avance.cas !== "sans_charge" && { jauge: { part: a.cases / 12, teinte: "accent" as const } }),
    chiffres: `${nombre(k.artefacts.reste)} artefacts · ${nombre(k.teinte_unites)} teinté`,
    ...((k.avance.etat === "sec" || k.avance.etat === "vide") && { alerte: true }),
  };
}
