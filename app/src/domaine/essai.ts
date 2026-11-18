// Données de test inventées (aucune donnée de campagne réelle dans le dépôt).
import type { Campagne, Front, Presage } from "../types";

export function presage(p: Partial<Presage>): Presage {
  return { t: "Présage d'essai", prevu: "", fait: false, bloque: false, fin: false, date: "", ...p };
}

export function front(f: Partial<Front>): Front {
  return {
    titre: "Front d'essai", code: "FA", groupe: "Urgent", statut: "actif", ordre: 0,
    resume: "", echec: "", missions: [], voies: [], presages: [], ...f,
  };
}

export function campagne(c: Partial<Campagne>): Campagne {
  return {
    version: 1, date_jeu: "2019-04-20", dernier: null,
    fronts: {}, decisions: {}, directions: {}, crises: {}, journal: {}, ...c,
  };
}
