// Client HTTP du serveur control-room (127.0.0.1:30010).
import type { BlocCarte, Campagne, Carte, Dernier, JetMission, Missions, ReglagesChauffe, Unite, Unites, Vitesse } from "./types";

export const BASE = "http://127.0.0.1:30010";

/** Erreur renvoyée par le serveur ; statut 0 : serveur injoignable. */
export class ErreurServeur extends Error {
  constructor(public statut: number, message: string) {
    super(message);
    this.name = "ErreurServeur";
  }
}

async function appeler<T>(methode: string, chemin: string, corps?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(BASE + chemin, {
      method: methode,
      headers: corps === undefined ? undefined : { "Content-Type": "application/json" },
      body: corps === undefined ? undefined : JSON.stringify(corps),
      cache: "no-store",
    });
  } catch {
    throw new ErreurServeur(0, "Serveur injoignable");
  }
  let donnees: unknown = null;
  try {
    donnees = await r.json();
  } catch {
    // corps vide ou non JSON : traité ci-dessous
  }
  if (!r.ok) {
    const message = (donnees as { erreur?: string } | null)?.erreur ?? `Erreur ${r.status}`;
    throw new ErreurServeur(r.status, message);
  }
  return donnees as T;
}

export const lireCampagne = () => appeler<Campagne>("GET", "/campagne");
export const lireUnites = () => appeler<Unites>("GET", "/unites");
export const lireCarte = () => appeler<Carte>("GET", "/carte");
export const lireMissions = () => appeler<Missions>("GET", "/missions");

type ChampsMission = { titre: string; difficulte: number; objectif: number };
const chemMission = (uid: string) => `/missions/${encodeURIComponent(uid)}`;

export const suivreMission = (uid: string, champs: ChampsMission) => appeler<Missions>("POST", chemMission(uid), champs);
export const reglerMission = (uid: string, champs: Partial<ChampsMission>) => appeler<Missions>("PUT", chemMission(uid), champs);
export const noterJet = (uid: string, jet: Omit<JetMission, "id">) => appeler<Missions>("POST", `${chemMission(uid)}/jets`, jet);
export const modifierJet = (uid: string, jid: string, jet: Partial<Omit<JetMission, "id">>) =>
  appeler<Missions>("PUT", `${chemMission(uid)}/jets/${encodeURIComponent(jid)}`, jet);
export const supprimerJet = (uid: string, jid: string) =>
  appeler<Missions>("DELETE", `${chemMission(uid)}/jets/${encodeURIComponent(jid)}`);
export const terminerMission = (uid: string) => appeler<Missions>("POST", `${chemMission(uid)}/terminer`);

export const ecrireDocument = (col: string, id: string, doc: object) =>
  appeler<Campagne>("PUT", `/campagne/${encodeURIComponent(col)}/${encodeURIComponent(id)}`, doc);

export const creerDecision = (doc: object) =>
  appeler<{ id: string; campagne: Campagne }>("POST", "/campagne/decisions", doc);

export const placerOccupant = (occupant: object, mode?: string) =>
  appeler<{ id: string; campagne: Campagne }>("POST", "/campagne/occupants", mode ? { occupant, mode } : { occupant });

export const retirerOccupant = (id: string, place: "liberer" | "supprimer") =>
  appeler<Campagne>("POST", `/campagne/occupants/${encodeURIComponent(id)}/retirer`, { place });

export const deplacerOccupant = (id: string, rang: number, sous_groupe: string) =>
  appeler<Campagne>("POST", `/campagne/occupants/${encodeURIComponent(id)}/deplacer`, { rang, sous_groupe });

export const modifierPlaces = (forceId: string, sous_groupe: string, rang: number, delta: number) =>
  appeler<Campagne>("POST", `/campagne/forces/${encodeURIComponent(forceId)}/places`, { sous_groupe, rang, delta });

export const supprimerDocument = (col: string, id: string) =>
  appeler<Campagne>("DELETE", `/campagne/${encodeURIComponent(col)}/${encodeURIComponent(id)}`);

export const ecrireEtat = (champs: { date_jeu?: string; dernier?: Dernier | null }) =>
  appeler<Campagne>("PUT", "/etat", champs);

export const modifierUnite = (id: string, champs: Partial<Unite>) =>
  appeler<Unites>("PUT", `/unites/${encodeURIComponent(id)}`, champs);

export const supprimerUnite = (id: string) =>
  appeler<Unites>("DELETE", `/unites/${encodeURIComponent(id)}`);

export const ecrireElementCarte = (bloc: BlocCarte, id: string, doc: object) =>
  appeler<Carte>("PUT", `/carte/${bloc}/${encodeURIComponent(id)}`, doc);

export const supprimerElementCarte = (bloc: BlocCarte, id: string) =>
  appeler<Carte>("DELETE", `/carte/${bloc}/${encodeURIComponent(id)}`);

export const reglerChaleur = (id: string, champs: { valeur?: number; delta?: number; vitesse?: Vitesse }) =>
  appeler<Campagne>("POST", `/campagne/fronts/${encodeURIComponent(id)}/chaleur`, champs);

export const reglerChauffe = (champs: Partial<ReglagesChauffe>) => appeler<Campagne>("PUT", "/chauffe", champs);

/** Ce que le MJ montre aux joueurs : la carte entière, ou un lieu révélé. */
export type CibleMontrer = "carte" | { quoi: "lieu"; lieu: string };

export const montrer = (cible: CibleMontrer) =>
  appeler<{ seq: number }>("POST", "/diffusion", typeof cible === "string" ? { quoi: cible } : cible);

export const mouvementCoffre = (champs: object) => appeler<Campagne>("POST", "/coffre/mouvements", champs);
export const creerTeinte = (champs: object) => appeler<Campagne>("POST", "/coffre/teintes", champs);
export const modifierTeinte = (id: string, champs: object) =>
  appeler<Campagne>("PUT", `/coffre/teintes/${encodeURIComponent(id)}`, champs);
export const ecrireLigne = (id: string | null, champs: object) =>
  id === null ? appeler<Campagne>("POST", "/coffre/lignes", champs) : appeler<Campagne>("PUT", `/coffre/lignes/${encodeURIComponent(id)}`, champs);
export const supprimerLigne = (id: string) => appeler<Campagne>("DELETE", `/coffre/lignes/${encodeURIComponent(id)}`);
export const ecrirePaiement = (id: string | null, champs: object) =>
  id === null ? appeler<Campagne>("POST", "/coffre/paiements", champs) : appeler<Campagne>("PUT", `/coffre/paiements/${encodeURIComponent(id)}`, champs);

/** Les écritures, regroupées pour pouvoir les remplacer dans les tests des plans. */
export const defautApi = {
  ecrireDocument, creerDecision, supprimerDocument, ecrireEtat,
  modifierUnite, supprimerUnite, ecrireElementCarte, supprimerElementCarte, montrer,
  placerOccupant, retirerOccupant, deplacerOccupant, modifierPlaces, reglerChaleur, reglerChauffe,
  mouvementCoffre, creerTeinte, modifierTeinte, ecrireLigne, supprimerLigne, ecrirePaiement,
  suivreMission, reglerMission, noterJet, modifierJet, supprimerJet, terminerMission,
};
export type Api = typeof defautApi;
