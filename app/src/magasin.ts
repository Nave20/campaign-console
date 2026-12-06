// Magasin de l'interface : interroge le serveur, garde la dernière copie et prévient les abonnés quand elle change.
import { ErreurServeur, lireCampagne, lireCarte, lireMissions, lireUnites } from "./api";
import type { Campagne, Carte, Missions, Unites } from "./types";

export class Magasin {
  campagne: Campagne | null = null;
  unites: Unites | null = null;
  carte: Carte | null = null;
  /** Suivi des missions des unités ; reste null avec un serveur qui ne connaît pas /missions. */
  missions: Missions | null = null;
  derniereSynchro: Date | null = null;
  erreur: string | null = null;
  /** Nombre de notes de la vault, connu après une relecture. */
  notesVault: number | null = null;

  private abonnes = new Set<() => void>();
  private minuterie: ReturnType<typeof setTimeout> | null = null;
  private intervalle = 3000;
  private actif = false;
  private surVisibilite = () => {
    if (!this.actif) return;
    if (document.hidden) this.suspendre();
    else this.planifier(0);
  };

  abonner(f: () => void): () => void {
    this.abonnes.add(f);
    return () => this.abonnes.delete(f);
  }

  demarrer(intervalleMs = 3000): void {
    this.intervalle = intervalleMs;
    this.actif = true;
    document.addEventListener("visibilitychange", this.surVisibilite);
    if (!document.hidden) this.planifier(0);
  }

  arreter(): void {
    this.actif = false;
    this.suspendre();
    document.removeEventListener("visibilitychange", this.surVisibilite);
  }

  /** Applique la campagne renvoyée par une écriture, sans attendre la prochaine interrogation. */
  appliquer(c: Campagne): void {
    if (this.campagne && c.version < this.campagne.version) return; // jamais de retour en arrière
    const change = c.version !== this.campagne?.version;
    this.campagne = c;
    this.derniereSynchro = new Date();
    if (change) this.prevenir();
  }

  /** Applique les unités renvoyées par une écriture. */
  appliquerUnites(u: Unites): void {
    if (this.unites && u.version < this.unites.version) return;
    const change = u.version !== this.unites?.version;
    this.unites = u;
    this.derniereSynchro = new Date();
    if (change) this.prevenir();
  }

  /** Applique le suivi des missions renvoyé par une écriture. */
  appliquerMissions(ms: Missions): void {
    if (this.missions && ms.version < this.missions.version) return;
    const change = ms.version !== this.missions?.version;
    this.missions = ms;
    this.derniereSynchro = new Date();
    if (change) this.prevenir();
  }

  /** Applique la carte renvoyée par une écriture. */
  appliquerCarte(k: Carte): void {
    if (this.carte && k.version < this.carte.version) return;
    const change = k.version !== this.carte?.version;
    this.carte = k;
    this.derniereSynchro = new Date();
    if (change) this.prevenir();
  }

  /** Retient le nombre de notes de la vault (pour la forme réduite du plan). */
  appliquerNotesVault(n: number): void {
    const change = n !== this.notesVault;
    this.notesVault = n;
    if (change) this.prevenir();
  }

  /** Une interrogation du serveur (exposée pour les tests). */
  async interroger(): Promise<void> {
    const avant = [this.campagne?.version, this.unites?.version, this.carte?.version, this.missions?.version, this.erreur];
    try {
      // Un serveur ancien répond 404 sur /missions : on s'en passe sans signaler d'erreur.
      const [c, u, k, ms] = await Promise.all([lireCampagne(), lireUnites(), lireCarte(), lireMissions().catch(() => null)]);
      // Une réponse partie avant une écriture peut revenir après elle : on ne recule jamais de version.
      if (!this.campagne || c.version >= this.campagne.version) this.campagne = c;
      if (!this.unites || u.version >= this.unites.version) this.unites = u;
      if (!this.carte || k.version >= this.carte.version) this.carte = k;
      if (ms && (!this.missions || ms.version >= this.missions.version)) this.missions = ms;
      this.erreur = null;
      this.derniereSynchro = new Date();
    } catch (e) {
      this.erreur = e instanceof ErreurServeur ? e.message : String(e);
    }
    const apres = [this.campagne?.version, this.unites?.version, this.carte?.version, this.missions?.version, this.erreur];
    if (avant.some((v, i) => v !== apres[i])) this.prevenir();
  }

  private prevenir() {
    for (const f of [...this.abonnes]) f();
  }

  private suspendre() {
    if (this.minuterie !== null) clearTimeout(this.minuterie);
    this.minuterie = null;
  }

  private planifier(delai: number) {
    this.suspendre();
    this.minuterie = setTimeout(async () => {
      this.minuterie = null;
      await this.interroger();
      if (this.actif && !document.hidden && this.minuterie === null) this.planifier(this.intervalle);
    }, delai);
  }
}
