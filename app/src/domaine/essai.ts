// Données de test inventées (aucune donnée de campagne réelle dans le dépôt).
import type { Arrondissement, Campagne, Carte, Coffre, Crise, Direction, Front, Lieu, Presage, Quartier, Unite } from "../types";

export function presage(p: Partial<Presage>): Presage {
  return { t: "Présage d'essai", prevu: "", fait: false, bloque: false, fin: false, date: "", ...p };
}

export function front(f: Partial<Front>): Front {
  return {
    titre: "Front d'essai", code: "FA", groupe: "Urgent", statut: "actif", ordre: 0,
    resume: "", echec: "", missions: [], voies: [], presages: [], chaleur: 0, chaleur_date: "", vitesse: "normale", ...f,
  };
}

export function campagne(c: Partial<Campagne>): Campagne {
  return {
    version: 1, date_jeu: "2019-04-20", dernier: null,
    fronts: {}, decisions: {}, directions: {}, crises: {}, journal: {}, forces: {}, occupants: {},
    reglages_chauffe: { jours_plein: 14, baisse_decision: 25, baisse_presage: 12, pas: 12 }, chaleurs: {}, coffre: null, ...c,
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

export function arrondissement(a: Partial<Arrondissement> = {}): Arrondissement {
  return { controle: "", pj: false, titre: "", resume: "", notes: "", statut: "a_definir", lieux: "", ...a };
}

export function quartier(q: Partial<Quartier> = {}): Quartier {
  return { ar: 1, nom: "Quartier d'essai", controle: "", pj: false, titre: "", resume: "", notes: "", statut: "a_definir", ...q };
}

export function coffre(c: Partial<Coffre> = {}): Coffre {
  return {
    tass: { depart: 1000, depart_date: "2019-04-01", solde: 1000 },
    artefacts: { depart: 400, reste: 400 },
    familles: ["Famille A", "Famille B"],
    teintes: { "t-aaaaaa": { nom: "Teinte d'essai", famille: "Famille A", coef: 2, scellee: false, quantite: 5 } },
    mouvements: [], lignes: {}, paiements: {},
    teinte_unites: 5, teinte_valeur: 10, mois: { entre: 0, sort: 0 },
    avance: { mois: null, etat: null, cas: "sans_charge" }, ...c,
  };
}
