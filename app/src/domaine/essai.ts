// Données de test inventées (aucune donnée de campagne réelle dans le dépôt).
import type { Campagne, Carte, Crise, Direction, Front, Lieu, Presage, Unite } from "../types";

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

export function unite(u: Partial<Unite> = {}): Unite {
  return { nom: "Unité d'essai", statut: "disponible", ...u };
}

export function crise(c: Partial<Crise> = {}): Crise {
  return { titre: "Crise d'essai", date: "2019-05-01", resume: "", ordre: 0, menaces: [], ...c };
}

export function direction(d: Partial<Direction> = {}): Direction {
  return {
    nom: "Direction d'essai", groupe: "Traditions", tendance: "neutre", attitude: 0,
    representant: "", levier: "", signes: "", resume: "", notes: "", ordre: 0, ...d,
  };
}

export function lieu(l: Partial<Lieu> = {}): Lieu {
  return { nom: "Lieu d'essai", type: "autre", faction: "", lon: 2.35, lat: 48.86, arr: 1, texte: "", texte_joueurs: "", pj: false, ...l };
}

export function carte(k: Partial<Carte> = {}): Carte {
  return { version: 1, maj: "", lieux: {}, factions: {}, arrondissements: {}, quartiers: {}, ...k };
}
