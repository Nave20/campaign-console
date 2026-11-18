// Formes réduites des plans : l'essentiel affiché en permanence sur chaque carte de l'orbite.
import type { Campagne, Carte, Unite, Unites } from "../types";
import { dateLongue, moisOuDate, pluriel } from "./dates";
import { aDeclencher, prochainPresage } from "./fronts";

export interface Donnees { c: Campagne | null; u: Unites | null; k: Carte | null }
export interface ResumePlan { lignes: string[]; chiffres: string }

const ATTENTE: ResumePlan = { lignes: ["En attente du serveur"], chiffres: "" };

function couper(t: string, n = 80): string {
  return t.length <= n ? t : t.slice(0, n - 1).trimEnd() + "…";
}

export function resumeFronts({ c }: Donnees): ResumePlan {
  if (!c) return ATTENTE;
  const fronts = Object.values(c.fronts);
  const actifs = fronts.filter((f) => f.statut === "actif").length;
  const tombes = fronts.reduce((n, f) => n + f.presages.filter((p) => p.fait).length, 0);
  const retard = aDeclencher(c).length;
  const nx = prochainPresage(c);
  return {
    lignes: nx ? [`Prochain : ${nx.front.code}, le ${moisOuDate(nx.presage.prevu)}`, couper(nx.presage.t)] : ["Plus rien de prévu"],
    chiffres: `${pluriel(actifs, "actif", "actifs")} · ${pluriel(tombes, "présage tombé", "présages tombés")} · ${retard} en retard`,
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
    lignes: d ? [`Dernière, le ${dateLongue(d.date)}`, couper(d.titre)] : ["Aucune décision"],
    chiffres: `${pluriel(liste.length, "décision", "décisions")} · + pour en noter une`,
  };
}

export function resumeFactions({ c }: Donnees): ResumePlan {
  if (!c) return ATTENTE;
  const ds = Object.values(c.directions).sort((a, b) => a.ordre - b.ordre);
  const noms = (t: string) => ds.filter((d) => d.tendance === t).map((d) => d.nom).join(", ");
  const lignes: string[] = [];
  if (noms("avancee")) lignes.push(`↑ avancée : ${noms("avancee")}`);
  if (noms("offensive")) lignes.push(`⚔ offensive : ${noms("offensive")}`);
  return { lignes: lignes.length ? lignes : ["Rien ne bouge"], chiffres: pluriel(ds.length, "direction", "directions") };
}

/** Une unité engagée ou blessée redevient disponible à sa date de retour. */
export function statutEffectif(u: Unite, date: string): Unite["statut"] {
  if ((u.statut === "engage" || u.statut === "blesse") && u.retour && u.retour <= date) return "disponible";
  return u.statut;
}

export function resumeReserve({ c, u }: Donnees): ResumePlan {
  if (!u) return ATTENTE;
  const date = c?.date_jeu || u.date_jeu;
  const statuts = Object.values(u.unites).map((x) => statutEffectif(x, date));
  const n = (s: string) => statuts.filter((x) => x === s).length;
  const crises = c ? Object.keys(c.crises).length : 0;
  return {
    lignes: [`${pluriel(n("disponible"), "disponible", "disponibles")} · ${pluriel(n("engage"), "engagée", "engagées")}`],
    chiffres: `${pluriel(statuts.length, "unité", "unités")} · ${pluriel(crises, "nuit de crise", "nuits de crise")}`,
  };
}

export function resumeCarte({ k }: Donnees): ResumePlan {
  if (!k) return ATTENTE;
  const lieux = Object.values(k.lieux);
  const reveles = lieux.filter((l) => l.pj === true).length;
  return { lignes: [`${pluriel(reveles, "lieu révélé", "lieux révélés")} sur ${lieux.length}`], chiffres: "" };
}

export function resumeVault(_: Donnees): ResumePlan {
  return { lignes: ["Recherche au plan 4"], chiffres: "" };
}
