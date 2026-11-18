// Formes des données du serveur control-room (voir server/campagne.py et server/control_room_server.py).

export interface Presage {
  t: string;
  /** "" (à placer), "AAAA-MM" ou "AAAA-MM-JJ" */
  prevu: string;
  fait: boolean;
  bloque: boolean;
  fin: boolean;
  /** date en jeu du déclenchement ou du blocage, "" sinon */
  date: string;
}

export type GroupeFront = "Urgent" | "Stratégique" | "De fond" | "Joker";
export type StatutFront = "actif" | "maitrise" | "resolu" | "perdu";

export interface Front {
  titre: string;
  code: string;
  groupe: GroupeFront;
  statut: StatutFront;
  ordre: number;
  resume: string;
  echec: string;
  missions: string[];
  voies: string[];
  presages: Presage[];
}

export interface Decision {
  date: string;
  titre: string;
  detail: string;
  analyse: string;
  fronts: string[];
  cree?: string;
  modifie?: string;
}

export type Tendance =
  | "repli" | "division" | "avancee" | "neutre" | "offensive" | "observation" | "infiltration" | "opportunisme";

export interface Direction {
  nom: string;
  groupe: "Traditions" | "Technocratie" | "Vampires" | "Autres";
  tendance: Tendance;
  attitude: number;
  representant: string;
  levier: string;
  signes: string;
  resume: string;
  notes: string;
  ordre: number;
}

export interface Menace { t: string; front: string; force: number }
export interface Crise { titre: string; date: string; resume: string; ordre: number; menaces: Menace[] }
export interface EntreeJournal { seq: number; quand: string; date_jeu: string; texte: string }
export interface Dernier { date: string; front: string; texte: string }

export interface Campagne {
  version: number;
  date_jeu: string;
  dernier: Dernier | null;
  fronts: Record<string, Front>;
  decisions: Record<string, Decision>;
  directions: Record<string, Direction>;
  crises: Record<string, Crise>;
  journal: Record<string, EntreeJournal>;
}

export type StatutUnite = "disponible" | "engage" | "blesse" | "perdu" | "absent" | "vide";

export interface Unite {
  nom: string;
  statut: StatutUnite;
  force?: number;
  groupe?: string;
  retour?: string;
  [champ: string]: unknown;
}

export interface Unites { version: number; unites: Record<string, Unite>; date_jeu: string }

export interface Lieu {
  nom: string;
  /** révélé aux joueurs */
  pj: boolean;
  [champ: string]: unknown;
}

export interface Carte {
  version: number;
  maj: string;
  lieux: Record<string, Lieu>;
  [champ: string]: unknown;
}
