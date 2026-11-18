// Configuration des plans de l'orbite. Ajouter un plan revient à ajouter une entrée à PLANS :
// l'orbite, la disposition, le clavier et le centre n'en connaissent ni le nombre ni les identifiants.
import {
  resumeCarte, resumeDecisions, resumeFactions, resumeFronts, resumeReserve, resumeVault,
  type Donnees, type ResumePlan,
} from "./domaine/reduits";
import type { Magasin } from "./magasin";
import { ouvrirFronts } from "./plans/fronts";

export interface Plan {
  id: string;
  titre: string;
  /** Forme réduite, affichée en permanence sur la carte. */
  resume: (d: Donnees) => ResumePlan;
  /** Remplit la zone du plan ouvert ; renvoie la fonction de nettoyage. */
  ouvrir?: (zone: HTMLElement, m: Magasin) => () => void;
  /** Plan pas encore construit : « Ce plan arrive au <arrive> ». */
  arrive?: string;
}

export const PLANS: Plan[] = [
  { id: "fronts", titre: "Fronts", resume: resumeFronts, ouvrir: (zone, m) => ouvrirFronts(zone, m) },
  { id: "decisions", titre: "Décisions", resume: resumeDecisions, arrive: "plan 2" },
  { id: "factions", titre: "Factions", resume: resumeFactions, arrive: "plan 3" },
  { id: "reserve", titre: "Réserve", resume: resumeReserve, arrive: "plan 3" },
  { id: "carte", titre: "Carte", resume: resumeCarte, arrive: "plan 3" },
  { id: "vault", titre: "Vault", resume: resumeVault, arrive: "plan 4" },
];
