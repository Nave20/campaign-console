// Configuration des plans de l'orbite. Ajouter un plan revient à ajouter une entrée à PLANS :
// l'orbite, la disposition, le clavier et le centre n'en connaissent ni le nombre ni les identifiants.
import {
  resumeCarte, resumeCoffre, resumeCrises, resumeDecisions, resumeFactions, resumeForces, resumeFronts, resumeReserve, resumeVault,
  type Donnees, type ResumePlan,
} from "./domaine/reduits";
import { defautApi } from "./api";
import type { CibleForces } from "./domaine/membres";
import type { Magasin } from "./magasin";
import { ouvrirCarte } from "./plans/carte";
import { ouvrirCoffre } from "./plans/coffre";
import { ouvrirCrises } from "./plans/crises";
import { ouvrirDecisions } from "./plans/decisions";
import { ouvrirFactions } from "./plans/factions";
import { ouvrirForces } from "./plans/forces";
import { ouvrirFronts } from "./plans/fronts";
import { ouvrirReserve } from "./plans/reserve";
import { ouvrirVault } from "./plans/vault";

/** Ce que l'orbite donne à un plan ouvert : aller vers un autre plan (sur une cible), et la cible demandée à l'ouverture. */
export interface Navigation {
  aller(id: string, cible?: CibleForces): void;
  cible?: CibleForces;
}

export interface Plan {
  id: string;
  titre: string;
  /** Forme réduite, affichée en permanence sur la carte. */
  resume: (d: Donnees) => ResumePlan;
  /** Remplit la zone du plan ouvert ; renvoie la fonction de nettoyage. */
  ouvrir?: (zone: HTMLElement, m: Magasin, nav: Navigation) => () => void;
  /** Sélecteur de l'élément qui reçoit le focus quand le plan s'ouvre. */
  focus?: string;
  /** Plan pas encore construit : « Ce plan arrive au <arrive> ». */
  arrive?: string;
  /** Le plan ouvert couvre toute la fenêtre (classe `plein-ecran` sur la racine de l'orbite). */
  pleinEcran?: boolean;
}

export const PLANS: Plan[] = [
  { id: "fronts", titre: "Fronts", resume: resumeFronts, ouvrir: (zone, m) => ouvrirFronts(zone, m) },
  { id: "decisions", titre: "Décisions", resume: resumeDecisions, ouvrir: (zone, m) => ouvrirDecisions(zone, m) },
  { id: "factions", titre: "Factions", resume: resumeFactions, ouvrir: (zone, m) => ouvrirFactions(zone, m) },
  { id: "reserve", titre: "Unités", resume: resumeReserve, ouvrir: (zone, m, nav) => ouvrirReserve(zone, m, undefined, undefined, nav) },
  { id: "carte", titre: "Carte", resume: resumeCarte, ouvrir: (zone, m) => ouvrirCarte(zone, m, defautApi), pleinEcran: true },
  { id: "vault", titre: "Vault", resume: resumeVault, ouvrir: (zone, m) => ouvrirVault(zone, m), focus: "#recherche-vault" },
  { id: "crises", titre: "Crises", resume: resumeCrises, ouvrir: (zone, m) => ouvrirCrises(zone, m) },
  { id: "forces", titre: "Forces", resume: resumeForces, ouvrir: (zone, m, nav) => ouvrirForces(zone, m, undefined, undefined, undefined, nav.cible) },
  { id: "coffre", titre: "Coffre", resume: resumeCoffre, ouvrir: (zone, m) => ouvrirCoffre(zone, m) },
];
