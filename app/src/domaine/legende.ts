// Légende de la carte : les factions réellement présentes, par groupe.
import type { Carte, Faction } from "../types";
import { controleQuartier, factionsParOrdre, GEO } from "./carte";

export interface GroupeLegende { groupe: string; factions: [string, Faction][] }

const GROUPES = ["Mages", "Vampires", "Technocratie", "Garous", "Autres"];

/** Factions qui contrôlent au moins un des 80 quartiers (controleQuartier) ou portent au moins un lieu de k ; groupées par `groupe` dans l'ordre Mages, Vampires, Technocratie, Garous, Autres puis les autres groupes par nom ; dans un groupe, ordre de factionsParOrdre. Groupe vide → absent. */
export function legende(k: Carte): GroupeLegende[] {
  const presentes = new Set<string>();
  for (const code of Object.keys(GEO.qu)) presentes.add(controleQuartier(k, code));
  for (const l of Object.values(k.lieux ?? {})) presentes.add(l.faction);
  const par = new Map<string, [string, Faction][]>();
  for (const e of factionsParOrdre(k)) {
    if (!presentes.has(e[0])) continue;
    par.set(e[1].groupe, [...(par.get(e[1].groupe) ?? []), e]);
  }
  const rang = (g: string) => { const i = GROUPES.indexOf(g); return i < 0 ? GROUPES.length : i; };
  return [...par.entries()]
    .sort((a, b) => rang(a[0]) - rang(b[0]) || a[0].localeCompare(b[0], "fr"))
    .map(([groupe, factions]) => ({ groupe, factions }));
}
