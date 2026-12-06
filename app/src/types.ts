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

export type Vitesse = "arret" | "lente" | "normale" | "rapide";

/** Réglages de la montée en chaleur, fixés par le serveur. */
export interface ReglagesChauffe { jours_plein: number; baisse_decision: number; baisse_presage: number; pas: number }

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
  chaleur: number;
  /** "AAAA-MM-JJ" ou "" */
  chaleur_date: string;
  vitesse: Vitesse;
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
  forces: Record<string, Force>;
  occupants: Record<string, Occupant>;
  reglages_chauffe: ReglagesChauffe;
  /** Chaleur actuelle des fronts qui ont une jauge (actifs et maîtrisés). */
  chaleurs: Record<string, number>;
  /** Coffre du Conseil ; null tant qu'il n'est pas rempli. */
  coffre: Coffre | null;
}

export interface Teinte { nom: string; famille: string; coef: number; scellee: boolean; quantite: number }

export interface MouvementCoffre {
  id: string;
  date: string;
  reserve: "tass" | "artefacts" | "teinte";
  sens: "ajout" | "retrait";
  quantite: number;
  texte: string;
  /** Identifiant de la teinte (réserve « teinte »), sinon "". */
  teinte: string;
  objet: string;
  confie: string;
  /** Solde de la réserve après le mouvement. */
  apres: number;
}

export interface LigneMois { nom: string; montant: number; sens: "entre" | "sort"; active: boolean }

export interface PaiementCoffre { libelle: string; montant: number; rythme: "semaine" | "mois" | "fois"; jusquau: string; clos: boolean }

export interface AvanceCoffre { mois: number | null; etat: "aise" | "serre" | "sec" | "vide" | null; cas: "normal" | "couvert" | "sans_charge" }

export interface Coffre {
  tass: { depart: number; depart_date: string; solde: number };
  artefacts: { depart: number; reste: number };
  familles: string[];
  teintes: Record<string, Teinte>;
  mouvements: MouvementCoffre[];
  lignes: Record<string, LigneMois>;
  paiements: Record<string, PaiementCoffre>;
  teinte_unites: number;
  teinte_valeur: number;
  mois: { entre: number; sort: number };
  avance: AvanceCoffre;
}

export interface Force {
  nom: string;
  groupe: string;
  rang_nom: string;
  rang_base: number;
  /** rang -> nom affiché (« 10 et plus »). Absent ou vide : le rang s'affiche par son numéro. */
  noms_rangs?: Record<string, string>;
  sous_groupes: string[];
  /** sous-groupe ("" sans sous-groupes) -> rang -> nombre de places */
  places: Record<string, Record<string, number>>;
  alias: string[];
  a_part: { nom: string; note: string }[];
  ordre: number;
}

export type NatureOccupant = "pnj" | "pj" | "redempteur";

export interface Occupant {
  force: string;
  sous_groupe: string;
  rang: number;
  nom: string;
  nature: NatureOccupant;
  role: string;
  cabale: string;
  /** chemin relatif à la vault de la fiche, "" sinon */
  note: string;
}

/** Fiche de personnage lue dans la vault (commande Rust vault_personnages). */
export interface Personnage {
  chemin: string;
  titre: string;
  tradition: string;
  arete: number | null;
  cabale: string;
  statut: string;
  role: string;
  prioritaire: boolean;
}

export type StatutUnite = "disponible" | "engage" | "blesse" | "perdu" | "absent" | "vide";

export interface Unite {
  nom: string;
  statut: StatutUnite;
  /** puissance de 0 à 4 */
  force?: number;
  groupe?: string;
  membres?: number;
  arete?: string;
  notes?: string;
  mission?: string;
  retour?: string;
  ordre?: number;
  affectation?: { crise: string; menace: number } | null;
  /** filtrés pour les joueurs */
  repere?: string;
  residence?: string;
  lieu?: string;
  insigne?: string;
  composition?: string[];
}

export interface Unites { version: number; unites: Record<string, Unite>; date_jeu: string }

export type TypeLieu = "node" | "siege" | "refuge" | "usine" | "acces" | "porte" | "evenement" | "autre";

export interface Lieu {
  nom: string;
  type: TypeLieu;
  faction: string;
  lon: number;
  lat: number;
  arr: number;
  /** texte du MJ, jamais montré aux joueurs */
  texte: string;
  texte_joueurs: string;
  /** révélé aux joueurs */
  pj: boolean;
}

export interface Faction {
  nom: string;
  couleur: string;
  groupe: string;
  motif: string;
  ordre: number;
}

export type StatutTerritoire = "a_definir" | "en_discussion" | "valide";

export interface Arrondissement {
  controle: string;
  pj: boolean;
  titre: string;
  resume: string;
  notes: string;
  /** valeurs connues : StatutTerritoire ; le serveur accepte tout texte de 40 signes au plus */
  statut: StatutTerritoire | string;
  /** texte libre (le serveur stocke du texte, pas une liste) */
  lieux: string;
  /** choix du MJ en cas d'égalité, absent sinon ; le camp calculé est dans `Carte.camps` */
  camp?: string;
}

export interface Quartier {
  ar: number;
  nom: string;
  controle: string;
  pj: boolean;
  titre: string;
  resume: string;
  notes: string;
  /** valeurs connues : StatutTerritoire ; le serveur accepte tout texte de 40 signes au plus */
  statut: StatutTerritoire | string;
}

/** Camp d'un arrondissement tel que le serveur le calcule ; `egalite` : camps à égalité si `camp` est nul. */
export interface CampArrondissement { camp: string | null; egalite: string[]; tranche: boolean }

export interface Carte {
  version: number;
  maj: string;
  lieux: Record<string, Lieu>;
  factions: Record<string, Faction>;
  arrondissements: Record<string, Arrondissement>;
  quartiers: Record<string, Quartier>;
  camps?: Record<string, CampArrondissement>;
}

export type BlocCarte = "lieux" | "factions" | "arrondissements" | "quartiers";

// --- Vault (reflète src-tauri/src/vault) ---

/** Valeur d'une propriété de note (JSON sans étiquette). */
export type Valeur = string | number | boolean | string[] | null;

export interface Resultat {
  chemin: string;
  titre: string;
  sous_titre: string;
  prioritaire: boolean;
}

export interface NoteVault {
  titre: string;
  /** paires ordonnées [clé, valeur] */
  proprietes: [string, Valeur][];
  corps: string;
  yaml_illisible: boolean;
}

export interface NoteComplete {
  chemin: string;
  note: NoteVault;
  portrait: string | null;
}

// ---------- Suivi de mission (GET /missions) ----------

export interface JetMission { id: string; date: string; par: string; des: number[]; reussites: number; note: string }
export interface MissionSuivie { titre: string; difficulte: number; objectif: number; debut: string; jets: JetMission[] }
export interface MissionFinie extends MissionSuivie { fin: string; total: number }
export interface SuiviUnite { en_cours: MissionSuivie | null; historique: MissionFinie[] }
export interface Missions { version: number; missions: Record<string, SuiviUnite> }
