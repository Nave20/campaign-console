"""
Serveur central de la salle de contrôle.

Le serveur fait foi : une seule source de vérité pour les unités, la carte de Paris (lieux, factions, territoires) et
la campagne (fronts, décisions, directions, crises, journal, date en jeu), partagée par ses clients :
- Foundry : API HTTP sur 127.0.0.1 (le module « Salle de contrôle » la lit et l'écrit) ;
- l'application Campaign Console : la même API HTTP ;
- Claude : serveur MCP local (mode « mcp », lancé par l'application Claude).
Les deux modes lisent et écrivent le même fichier JSON. Python 3.10+, bibliothèque standard seulement.

Usage :
    python control_room_server.py http   [--port 30010] [--donnees CHEMIN]
    python control_room_server.py mcp    [--donnees CHEMIN]
Fichier de données par défaut : %USERPROFILE%\\wod-control-room\\data.json (créé au premier lancement).
Hors d'AppData exprès : l'application Claude redirige AppData vers son propre dossier, et le serveur MCP
qu'elle lance ne verrait pas les mêmes données que l'appli ouverte depuis Windows.
"""
import argparse
import json
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from datetime import datetime, timezone
import urllib.request
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from campagne import (GROUPES_FRONT, STATUTS_FRONT, valider_crise, valider_date_jeu, valider_decision,
                      valider_dernier, valider_direction, valider_front, valider_journal)
import camps
import chaleur
import coffre
import forces
import missions
from validation import DATE, ID_UNITE, booleen, champs_connus, entier, texte, verifier_id  # noqa: F401
from verrou import VerrouFichier

VERSION_SERVEUR = "1.2.0"
PORT_DEFAUT = 30010
# Ce que modifier_front peut changer : tout le front sauf la chaleur (regler_chaleur)
CHAMPS_FRONT_MODIFIABLES = {"titre", "code", "groupe", "statut", "ordre", "resume", "echec", "missions", "voies", "presages"}
COLLECTIONS = ("fronts", "decisions", "directions", "crises", "journal", "forces", "occupants")
_INCHANGE = object()  # « ne pas toucher » (None est une valeur : effacer le dernier événement)
# Statuts d'une unité
STATUTS = ("disponible", "engage", "blesse", "perdu", "absent", "vide")
# Statuts qui ramènent une unité à sa résidence (une unité blessée reste sur place)
STATUTS_RAPPEL = ("disponible", "perdu", "vide", "absent")
INSIGNE = re.compile(r"p[1-9]|e(0[1-9]|[12]\d|30)")
# Seules les pages locales (Foundry sur localhost) et l'application Campaign Console peuvent appeler l'API ; regex ancrée (\Z : pas de saut de ligne final)
ORIGINE_LOCALE = re.compile(
    r"^(https?://(localhost|127\.0\.0\.1|\[::1\])(:\d+)?|https?://tauri\.localhost|tauri://localhost)\Z")
# Carte : types de lieux, couleurs, bornes de Paris (avec une marge : La Défense en fait partie)
TYPES_LIEU = ("siege", "node", "refuge", "acces", "porte", "usine", "evenement", "autre")
COULEUR = re.compile(r"#[0-9a-fA-F]{6}")
BORNES = {"lon": (2.15, 2.55), "lat": (48.78, 48.95)}
TAILLE_CARTE = 600_000  # octets au plus pour PUT /carte
BLOCS_CARTE = ("lieux", "factions", "arrondissements", "quartiers")
TAILLE_DOCUMENT = 100_000  # octets au plus pour les routes /campagne et /etat


SAUVEGARDE = re.compile(r"data-(\d{8}-\d{6})(?:-(\d+))?\.json")


class DonneesIllisibles(Exception):
    """Le fichier de données existe mais n'est pas un objet JSON : on refuse de démarrer plutôt que de l'écraser."""

    def __init__(self, chemin: Path, cause: str):
        self.chemin = chemin
        super().__init__(f"{chemin} : {cause}")


def lire_donnees(chemin: Path) -> dict | None:
    """Le contenu du fichier de données ; None seulement s'il n'existe pas. Tout autre problème lève DonneesIllisibles."""
    try:
        texte = chemin.read_text(encoding="utf-8")
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as e:  # ValueError : UnicodeDecodeError
        raise DonneesIllisibles(chemin, f"lecture impossible ({e})") from e
    try:
        d = json.loads(texte)
    except ValueError as e:
        raise DonneesIllisibles(chemin, "le fichier est vide" if not texte.strip() else f"JSON invalide ({e})") from e
    if not isinstance(d, dict):
        raise DonneesIllisibles(chemin, "le fichier ne contient pas un objet JSON")
    return d


def rang_sauvegarde(f: Path) -> tuple:
    """Ordre des copies : horodatage puis numéro (data-…-2.json vient après data-….json)."""
    m = SAUVEGARDE.fullmatch(f.name)
    return (m.group(1), int(m.group(2) or 1))


def sauvegarder(chemin: Path, garder: int = 10) -> Path | None:
    """
    Copie le fichier de données dans sauvegardes/data-AAAAMMJJ-HHMMSS.json (même dossier) et ne garde que les
    `garder` plus récentes. Renvoie la copie créée, None si le fichier n'existe pas. Un fichier illisible lève
    DonneesIllisibles sans rien copier : il ne doit pas chasser les bonnes sauvegardes.
    """
    chemin = Path(chemin)
    dossier = chemin.parent / "sauvegardes"
    with VerrouFichier(chemin.with_suffix(".lock")):
        if lire_donnees(chemin) is None:
            return None
        dossier.mkdir(exist_ok=True)
        horodatage = time.strftime("%Y%m%d-%H%M%S", time.localtime())
        copies = sorted((rang_sauvegarde(f), f) for f in dossier.iterdir() if SAUVEGARDE.fullmatch(f.name))
        # Plusieurs démarrages dans la même seconde : numéro après le plus grand déjà pris (jamais un nom libéré)
        n = max((r[1] for r, _ in copies if r[0] == horodatage), default=0) + 1
        cible = dossier / (f"data-{horodatage}.json" if n == 1 else f"data-{horodatage}-{n}.json")
        shutil.copy2(chemin, cible)
        copies = [f for _, f in copies] + [cible]
        # Sous le verrou : l'autre mode, démarré au même moment, ne supprime pas les mêmes copies en parallèle
        for ancienne in copies[:-garder]:
            ancienne.unlink(missing_ok=True)
    return cible


def chemin_defaut() -> Path:
    return Path.home() / "wod-control-room" / "data.json"


class Magasin:
    """
    Le fichier de données : { version, unites: { id: unité }, date_jeu, dernier, carte, fronts, decisions, directions,
    crises, journal }.

    Le serveur fait foi : chaque modification (Foundry, application, MCP) est appliquée ici, il n'y a plus de file d'attente.
    """

    def __init__(self, chemin: Path):
        self.chemin = Path(chemin)
        self.verrou = threading.Lock()
        self.chemin.parent.mkdir(parents=True, exist_ok=True)
        with self._verrouille():
            # Fichier absent : on le crée. Fichier illisible : DonneesIllisibles, sans rien écrire
            if lire_donnees(self.chemin) is None:
                self._ecrire({"version": 0, "unites": {}})
            else:
                # Données d'avant les insignes (0.4.0) ou d'avant la chaleur : complétées au démarrage
                d = self._lire()
                insignes, jauges = attribuer_insignes(d["unites"]), chaleur.completer(d)  # les deux, sans court-circuit
                if insignes or jauges:
                    d["version"] += 1
                    self._ecrire(d)

    @contextmanager
    def _verrouille(self):
        """Verrou du processus (fils HTTP) puis verrou de fichier (l'autre mode, HTTP ou MCP, écrit le même fichier).
        Jamais pris deux fois : les méthodes qui le tiennent n'appellent que les fonctions internes (_lire, _ecrire)."""
        with self.verrou, VerrouFichier(self.chemin.with_suffix(".lock")):
            yield

    def lire(self) -> dict:
        with self._verrouille():
            return self._lire()

    def _lire(self) -> dict:
        # Seul un fichier absent vaut magasin vide ; un fichier illisible lève DonneesIllisibles (jamais écrasé)
        d = lire_donnees(self.chemin)
        if d is None:
            d = {}
        d.setdefault("version", 0)
        d.setdefault("unites", {})
        for c in COLLECTIONS:
            d.setdefault(c, {})
        d.setdefault("dernier", None)
        d.setdefault("missions", {})  # hors COLLECTIONS : jamais dans campagne() ni dans /unites
        # Ancienne file d'attente de synchronisation : retirée à la lecture, la première écriture la supprime du fichier
        d.pop("seq", None)
        d.pop("en_attente", None)
        return d

    def public(self) -> dict:
        """Ce que voient Foundry et l'application : la version, les unités et la date en jeu"""
        d = self.lire()
        return {"version": d["version"], "unites": d["unites"], "date_jeu": d.get("date_jeu", "")}

    def _ecrire(self, d: dict):
        # Écriture atomique : fichier temporaire puis remplacement (l'autre mode ne lit jamais un fichier à moitié écrit)
        # Sous Windows, un antivirus ou un lecteur peut tenir le fichier un instant : os.replace est retenté
        fd, tmp = tempfile.mkstemp(dir=self.chemin.parent, suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump(d, f, ensure_ascii=False, indent=1)
                f.flush()
                os.fsync(f.fileno())
            for essai in range(6):
                try:
                    os.replace(tmp, self.chemin)
                    return
                except PermissionError:
                    if essai == 5:
                        raise
                    time.sleep(0.05)
        except BaseException:
            Path(tmp).unlink(missing_ok=True)
            raise

    def modifier(self, uid: str, champs: dict) -> dict:
        """Crée ou modifie une unité (depuis Foundry, l'application ou Claude) ; renvoie l'état public."""
        uid = verifier_id(uid)
        with self._verrouille():
            d = self._lire()
            propre = valider(champs, (d.get("carte") or {}).get("lieux", {}))
            ins = propre.get("insigne", "")
            if ins.startswith("e") and any(k != uid and x.get("insigne") == ins for k, x in d["unites"].items()):
                raise ValueError(f"insigne : l'écusson {ins} est déjà porté par une autre unité")
            if propre.get("repere") and "statut" not in propre:
                propre["statut"] = "engage"  # déployer, c'est engager (décision du MJ, 14/11/2026)
            u = d["unites"].get(uid, {"nom": uid, "force": 0, "statut": "disponible"})
            u.update(propre)
            if u.get("statut") in STATUTS_RAPPEL and u.get("repere"):
                u["repere"] = ""
                propre["repere"] = ""
            d["unites"][uid] = u
            d["version"] += 1
            attribuer_insignes(d["unites"])
            self._ecrire(d)
        return self.public()

    def supprimer(self, uid: str) -> dict:
        with self._verrouille():
            d = self._lire()
            if d["unites"].pop(uid, None) is not None:
                missions.oublier(d, uid)
                d["version"] += 1
                self._ecrire(d)
        return self.public()

    def carte(self) -> dict:
        """La carte de Paris : { version, maj, lieux, factions, arrondissements, quartiers, camps } (vide au départ).
        `camps` est calculé à chaque lecture et jamais stocké."""
        d = self.lire()
        c = d.get("carte") or {}
        carte = {"version": c.get("version", 0), "maj": c.get("maj", ""),
                 **{k: c.get(k, {}) for k in ("lieux", "factions", "arrondissements", "quartiers")}}
        return {**carte, "camps": camps.camps(carte)}

    def campagne(self) -> dict:
        """Tout ce qui concerne la campagne : version, date en jeu, dernier événement et les cinq collections."""
        d = self.lire()
        return {"version": d["version"], "date_jeu": d.get("date_jeu", ""), "dernier": d["dernier"],
                **{c: d[c] for c in COLLECTIONS},
                "reglages_chauffe": chaleur.reglages(d), "chaleurs": chaleur.chaleurs(d),
                "coffre": coffre.vue(d)}

    @staticmethod
    def _verifier_collection(collection: str):
        if collection not in COLLECTIONS:
            raise ValueError(f"collection inconnue : {collection} (parmi {', '.join(COLLECTIONS)})")

    @staticmethod
    def _valider_document(collection: str, doc: dict, d: dict) -> dict:
        fronts = set(d["fronts"])
        if collection == "fronts":
            return valider_front(doc)
        if collection == "decisions":
            return valider_decision(doc, fronts)
        if collection == "directions":
            return valider_direction(doc)
        if collection == "crises":
            return valider_crise(doc, fronts)
        if collection == "forces":
            return forces.valider_force(doc)
        if collection == "occupants":
            return forces.valider_occupant(doc, d["forces"])
        return valider_journal(doc)

    def ecrire_document(self, collection: str, doc_id: str, doc: dict) -> dict:
        """Crée ou remplace un document, après validation ; renvoie campagne()."""
        self._verifier_collection(collection)
        doc_id = verifier_id(doc_id)
        if collection == "occupants":
            # jamais de création ni de changement de place par cette voie : placer et deplacer tiennent les places
            return self._operation(forces.remplacer_occupant, doc_id, doc)
        with self._verrouille():
            d = self._lire()
            propre = self._valider_document(collection, doc, d)
            if collection == "forces":
                forces.verifier_occupants(d, doc_id, propre)
            if collection == "fronts":
                propre = chaleur.reprendre(d, d["fronts"].get(doc_id), propre)
            d[collection][doc_id] = propre
            d["version"] += 1
            self._ecrire(d)
        return self.campagne()

    def creer_decision(self, doc: dict) -> str:
        """Crée une décision sous un identifiant généré dAAAAMMJJ-xxxxxx (date en jeu) ; n'écrase jamais une existante."""
        with self._verrouille():
            d = self._lire()
            propre = valider_decision(doc, set(d["fronts"]))
            propre.setdefault("cree", time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()))
            prefixe = "d" + propre["date"].replace("-", "")
            while True:
                did = f"{prefixe}-" + "".join(secrets.choice("abcdefghijklmnopqrstuvwxyz0123456789") for _ in range(6))
                if did not in d["decisions"]:
                    break
            d["decisions"][did] = propre
            chaleur.apres_decision(d, propre["fronts"])
            d["version"] += 1
            self._ecrire(d)
        return did

    def placer_occupant(self, occupant: dict, mode: str = "promotion") -> str:
        """Place un occupant dans une force (promotion par défaut) ; renvoie son identifiant o-xxxxxx."""
        with self._verrouille():
            d = self._lire()
            oid = forces.placer(d, occupant, mode)
            d["version"] += 1
            self._ecrire(d)
        return oid

    def modifier_occupant(self, oid: str, champs: dict) -> dict:
        """Modifie les champs d'un occupant sans toucher aux places ; renvoie campagne()."""
        return self._operation(forces.modifier_occupant, oid, champs)

    def retirer_occupant(self, oid: str, place: str) -> dict:
        """Retire un occupant (place « liberer » ou « supprimer ») ; renvoie campagne()."""
        return self._operation(forces.retirer, oid, place)

    def deplacer_occupant(self, oid: str, rang: int, sous_groupe: str) -> dict:
        """Déplace un occupant ; sa place le suit ; renvoie campagne()."""
        return self._operation(forces.deplacer, oid, rang, sous_groupe)

    def modifier_places(self, force_id: str, sous_groupe: str, rang: int, delta: int) -> dict:
        """Ajoute delta aux places d'une case de force ; renvoie campagne()."""
        return self._operation(forces.modifier_places, force_id, sous_groupe, rang, delta)

    def regler_chaleur(self, fid: str, champs: dict) -> dict:
        """Règle la chaleur (valeur ou delta) ou la vitesse d'un front ; renvoie campagne()."""
        return self._operation(chaleur.regler_front, fid, champs)

    def modifier_front(self, fid: str, champs: dict) -> dict:
        """Change les champs donnés d'un front existant (sauf la chaleur) ; les listes sont remplacées ; renvoie campagne()."""
        champs = champs_connus("front", champs, CHAMPS_FRONT_MODIFIABLES)
        if not champs:
            raise ValueError("front : au moins un champ à modifier attendu")
        with self._verrouille():
            d = self._lire()
            ancien = d["fronts"].get(fid)
            if ancien is None:
                raise ValueError(f"front : inconnu ({fid!r})")
            propre = chaleur.reprendre(d, ancien, valider_front({**ancien, **champs}))
            d["fronts"][fid] = propre
            d["version"] += 1
            self._ecrire(d)
        return self.campagne()

    def regler_chauffe(self, champs: dict) -> dict:
        """Règle la chauffe (jours_plein, baisse_decision, baisse_presage, pas) ; renvoie campagne()."""
        return self._operation(chaleur.regler_reglages, champs)

    def initialiser_coffre(self, doc: dict) -> dict:
        """Remplit le coffre du Conseil (une seule fois) ; renvoie campagne()."""
        return self._operation(coffre.initialiser, doc)

    def ajouter_mouvement_coffre(self, champs: dict) -> str:
        """Enregistre un mouvement (ajout ou retrait) sur une réserve du coffre ; renvoie son identifiant."""
        with self._verrouille():
            d = self._lire()
            mid = coffre.ajouter_mouvement(d, champs)
            d["version"] += 1
            self._ecrire(d)
        return mid

    def mouvement_coffre(self, champs: dict) -> dict:
        """Enregistre un mouvement sur une réserve du coffre ; renvoie campagne()."""
        self.ajouter_mouvement_coffre(champs)
        return self.campagne()

    def creer_teinte(self, champs: dict) -> dict:
        """Crée une teinte (et son mouvement d'ajout si la quantité est positive) ; renvoie campagne()."""
        return self._operation(coffre.creer_teinte, champs)

    def modifier_teinte(self, tid: str, champs: dict) -> dict:
        """Modifie nom, famille, coefficient ou scellé d'une teinte ; renvoie campagne()."""
        return self._operation(coffre.modifier_teinte, tid, champs)

    def ecrire_ligne(self, lid, champs: dict) -> dict:
        """Crée (lid None) ou remplace une ligne mensuelle ; renvoie campagne()."""
        return self._operation(coffre.ecrire_ligne, lid, champs)

    def supprimer_ligne(self, lid: str) -> dict:
        """Supprime une ligne mensuelle ; renvoie campagne()."""
        return self._operation(coffre.supprimer_ligne, lid)

    def ecrire_paiement(self, pid, champs: dict) -> dict:
        """Crée (pid None) ou remplace un paiement en cours ; renvoie campagne()."""
        return self._operation(coffre.ecrire_paiement, pid, champs)

    def _operation(self, operation, *args) -> dict:
        with self._verrouille():
            d = self._lire()
            operation(d, *args)
            d["version"] += 1
            self._ecrire(d)
        return self.campagne()

    def missions(self) -> dict:
        """Le suivi de mission des unités : { version, missions } (jamais dans campagne() ni dans /unites)."""
        d = self.lire()
        return {"version": d["version"], "missions": d["missions"]}

    def _operation_missions(self, operation, *args) -> dict:
        """Comme _operation, mais renvoie missions()."""
        with self._verrouille():
            d = self._lire()
            operation(d, *args)
            d["version"] += 1
            self._ecrire(d)
            return {"version": d["version"], "missions": d["missions"]}

    def demarrer_mission(self, uid: str, champs: dict) -> dict:
        return self._operation_missions(missions.demarrer, verifier_id(uid), champs)

    def regler_mission(self, uid: str, champs: dict) -> dict:
        return self._operation_missions(missions.regler, verifier_id(uid), champs)

    def suivre_mission(self, uid: str, champs: dict) -> dict:
        """Démarre le suivi de l'unité s'il n'y en a pas, le règle sinon (outil MCP)."""
        uid = verifier_id(uid)
        with self._verrouille():
            d = self._lire()
            if uid not in d["unites"]:
                raise ValueError("unité inconnue")
            if ((d["missions"].get(uid) or {}).get("en_cours")):
                missions.regler(d, uid, champs)
            else:
                champs = dict(champs)
                if not champs.get("titre"):
                    champs["titre"] = (d["unites"].get(uid) or {}).get("mission", "")
                    if not champs["titre"]:
                        raise ValueError("titre : indique le titre de la mission")
                missions.demarrer(d, uid, champs)
            d["version"] += 1
            self._ecrire(d)
            return {"version": d["version"], "missions": d["missions"]}

    def ajouter_jet_mission(self, uid: str, champs: dict, calculer: bool = False) -> tuple[str, dict]:
        """Note un jet ; avec `calculer`, des réussites absentes sont calculées sur la difficulté de la mission.
        Renvoie (identifiant du jet, missions())."""
        uid = verifier_id(uid)
        with self._verrouille():
            d = self._lire()
            champs = dict(champs)
            if calculer and "reussites" not in champs and isinstance(champs.get("des"), list) and champs["des"]:
                en_cours = ((d["missions"].get(uid) or {}).get("en_cours"))
                if en_cours:
                    champs["reussites"] = missions.reussites(missions.des_valides(champs["des"]), en_cours["difficulte"])
            jid = missions.ajouter_jet(d, uid, champs)
            d["version"] += 1
            self._ecrire(d)
            return jid, {"version": d["version"], "missions": d["missions"]}

    def modifier_jet_mission(self, uid: str, jid: str, champs: dict, calculer: bool = False) -> dict:
        """Modifie un jet ; avec `calculer`, de nouvelles faces sans réussites sont recomptées sur la difficulté."""
        uid = verifier_id(uid)
        with self._verrouille():
            d = self._lire()
            champs = dict(champs)
            if calculer and "reussites" not in champs and isinstance(champs.get("des"), list) and champs["des"]:
                en_cours = ((d["missions"].get(uid) or {}).get("en_cours"))
                if en_cours:
                    champs["reussites"] = missions.reussites(missions.des_valides(champs["des"]), en_cours["difficulte"])
            missions.modifier_jet(d, uid, jid, champs)
            d["version"] += 1
            self._ecrire(d)
            return {"version": d["version"], "missions": d["missions"]}

    def supprimer_jet_mission(self, uid: str, jid: str) -> dict:
        return self._operation_missions(missions.supprimer_jet, verifier_id(uid), jid)

    def terminer_mission(self, uid: str) -> dict:
        return self._operation_missions(missions.terminer, verifier_id(uid))

    def supprimer_document(self, collection: str, doc_id: str) -> dict:
        """Supprime un document ; un front encore cité par une décision ou une crise est refusé."""
        self._verifier_collection(collection)
        if collection == "occupants":
            raise ValueError("occupants : utilise retirer (libérer ou supprimer la place)")
        with self._verrouille():
            d = self._lire()
            if collection == "forces":
                citeurs = [f"occupant {k}" for k, x in d["occupants"].items() if x.get("force") == doc_id]
                if citeurs:
                    raise ValueError(f"force {doc_id} encore citée par : {', '.join(citeurs)}")
            if collection == "fronts":
                citeurs = [f"décision {k}" for k, x in d["decisions"].items() if doc_id in x.get("fronts", [])]
                citeurs += [f"crise {k}" for k, x in d["crises"].items()
                            if any(m.get("front") == doc_id for m in x.get("menaces", []))]
                if citeurs:
                    raise ValueError(f"front {doc_id} encore cité par : {', '.join(citeurs)}")
            if d[collection].pop(doc_id, None) is not None:
                d["version"] += 1
                self._ecrire(d)
        return self.campagne()

    def modifier_etat(self, date_jeu: str | None = None, dernier=_INCHANGE) -> dict:
        """Date en jeu (None : inchangée) et dernier événement (_INCHANGE : inchangé, None : effacé)."""
        with self._verrouille():
            d = self._lire()
            if date_jeu is not None:
                d["date_jeu"] = valider_date_jeu(date_jeu)
                chaleur.completer(d)
            if dernier is not _INCHANGE:
                d["dernier"] = valider_dernier(dernier)
            if date_jeu is not None or dernier is not _INCHANGE:
                d["version"] += 1
                self._ecrire(d)
        return self.campagne()

    def remplacer_carte(self, carte, version_lue: int | None = None) -> dict:
        """Remplace les blocs envoyés (lieux, factions, arrondissements, quartiers) ; un bloc absent est gardé tel quel.
        Si version_lue est donnée, refuse (sans rien écrire) quand la carte a changé depuis cette version."""
        propre = valider_carte(carte)
        envoyes = [k for k in BLOCS_CARTE if k in carte]
        if not envoyes:
            raise ValueError("aucun bloc de carte envoyé")
        with self._verrouille():
            d = self._lire()
            avant = d.get("carte") or {}
            actuelle = avant.get("version", 0)
            if version_lue is not None and version_lue != actuelle:
                raise ValueError(f"la carte a changé depuis ta lecture (version {actuelle}) : relis-la avec lire_carte")
            if isinstance(carte.get("arrondissements"), dict):
                carte = {**carte, "arrondissements": dict(carte["arrondissements"])}
                self._garder_camps(avant, carte["arrondissements"])
            propre = valider_carte(carte)
            fusion = {k: (propre[k] if k in envoyes else avant.get(k, {})) for k in BLOCS_CARTE}
            return self._enregistrer_carte(d, fusion)

    @staticmethod
    def _garder_camps(avant: dict, arrs: dict) -> None:
        """Un client qui ne connaît pas `camp` ne doit pas effacer le choix du MJ : tout arrondissement entrant sans la clé
        `camp` reprend celui qui est stocké (un `camp` vide explicite l'efface). Modifie `arrs` ; à appeler sous verrou."""
        stockes = avant.get("arrondissements") or {}
        for n, a in list(arrs.items()):
            if isinstance(a, dict) and "camp" not in a:
                cle = str(int(n)) if str(n).isdigit() else n
                choix = (stockes.get(cle) or {}).get("camp")
                if choix:
                    arrs[n] = {**a, "camp": choix}

    def _enregistrer_carte(self, d: dict, fusion: dict) -> dict:
        """Écrit la carte fusionnée si elle diffère de l'actuelle (version + 1, nouveau maj) ; à appeler sous verrou."""
        avant = d.get("carte") or {}
        # une nouvelle égalité (ou sa disparition) efface le choix du MJ : elle sera de nouveau à trancher
        fusion = {**fusion, "arrondissements": dict(fusion.get("arrondissements") or {})}
        camps.purger_choix(avant, fusion)
        change = any(avant.get(k, {}) != fusion[k] for k in BLOCS_CARTE)
        version = avant.get("version", 0)
        if change:
            version += 1
            d["carte"] = {"version": version, "maj": time.strftime("%Y-%m-%dT%H:%M:%S"), **fusion}
            self._ecrire(d)
        return {"version": version, "change": change, "lieux": len(fusion["lieux"])}

    @staticmethod
    def _verifier_bloc(bloc: str):
        if bloc not in BLOCS_CARTE:
            raise ValueError(f"bloc de carte inconnu : {bloc} (parmi {', '.join(BLOCS_CARTE)})")

    def ecrire_element(self, bloc: str, eid: str, doc: dict) -> dict:
        """Crée ou remplace un lieu, une faction, un arrondissement ou un quartier ; toute la carte est revalidée. Renvoie carte()."""
        self._verifier_bloc(bloc)
        eid = str(int(eid)) if bloc in ("arrondissements", "quartiers") and str(eid).isdigit() else eid
        with self._verrouille():
            d = self._lire()
            carte = {k: dict((d.get("carte") or {}).get(k, {})) for k in BLOCS_CARTE}
            carte[bloc][eid] = doc
            self._garder_camps(d.get("carte") or {}, carte["arrondissements"])
            self._enregistrer_carte(d, valider_carte(carte))
        return self.carte()

    def supprimer_element(self, bloc: str, eid: str) -> dict:
        """Supprime un lieu ou une faction encore non cité ; renvoie carte()."""
        if bloc not in ("lieux", "factions"):
            raise ValueError(f"suppression impossible pour {bloc}")
        with self._verrouille():
            d = self._lire()
            carte = {k: dict((d.get("carte") or {}).get(k, {})) for k in BLOCS_CARTE}
            if bloc == "lieux":
                citeurs = [f"unité {u.get('nom', k)}" for k, u in d["unites"].items()
                           if eid in (u.get("repere"), u.get("residence"))]
                libelle = "lieu"
            else:
                citeurs = [f"lieu {x.get('nom', k)}" for k, x in carte["lieux"].items() if x.get("faction") == eid]
                citeurs += [f"arrondissement {k}" for k, x in carte["arrondissements"].items() if x.get("controle") == eid]
                citeurs += [f"quartier {k}" for k, x in carte["quartiers"].items() if x.get("controle") == eid]
                libelle = "faction"
            if citeurs:
                raise ValueError(f"{libelle} {eid} encore cité{'e' if bloc == 'factions' else ''} par : {', '.join(citeurs)}")
            if carte[bloc].pop(eid, None) is not None:
                self._enregistrer_carte(d, carte)
        return self.carte()


PLANETES = ("mercure", "venus", "terre", "mars", "jupiter", "saturne", "uranus", "neptune", "pluton")
ECUSSONS = tuple(f"e{i:02d}" for i in range(1, 31))


def _sans_accents(t: str) -> str:
    import unicodedata
    return "".join(c for c in unicodedata.normalize("NFD", t) if unicodedata.category(c) != "Mn").lower()


def attribuer_insignes(unites: dict) -> bool:
    """Donne un insigne à chaque unité qui n'en a pas : la planète de son nom pour un Rédempteur (p1 Mercure … p9 Pluton),
    sinon le premier écusson libre (e01 … e30), dans l'ordre `ordre` puis nom. Modifie sur place ; True si un insigne a été posé."""
    pris = {u.get("insigne") for u in unites.values()}
    pose = False
    for uid in sorted(unites, key=lambda k: (unites[k].get("ordre", 999), str(unites[k].get("nom", k)))):
        u = unites[uid]
        if u.get("insigne"):
            continue
        choix = ""
        if _sans_accents(str(u.get("groupe", ""))).startswith("redempteur"):
            mots = set(re.findall(r"[a-z]+", _sans_accents(str(u.get("nom", "")))))
            choix = next((f"p{i + 1}" for i, p in enumerate(PLANETES) if p in mots), "")
        if not choix:
            choix = next((e for e in ECUSSONS if e not in pris), "")
        pose |= bool(choix)
        u["insigne"] = choix
        pris.add(choix)
    return pose


TEXTES = {"groupe": 60, "lieu": 80, "arete": 60, "notes": 600, "mission": 300}


def faction_id(cle: str, v) -> str:
    v = texte(cle, v, 64)
    if v and not ID_UNITE.fullmatch(v):
        raise ValueError(f"{cle} : identifiant de faction invalide")
    return v


def valider_carte(carte) -> dict:
    """Vérifie une carte complète ; renvoie une copie propre ou lève ValueError."""
    carte = champs_connus("carte", carte, {"lieux", "factions", "arrondissements", "quartiers", "version", "maj", "camps"})
    lieux, factions, arrs, quartiers = (carte.get(k, {}) for k in ("lieux", "factions", "arrondissements", "quartiers"))
    for cle, bloc, maxi in (("lieux", lieux, 500), ("factions", factions, 100), ("arrondissements", arrs, 20), ("quartiers", quartiers, 80)):
        if not isinstance(bloc, dict) or len(bloc) > maxi:
            raise ValueError(f"{cle} : objet de {maxi} éléments au plus")
    propre = {"lieux": {}, "factions": {}, "arrondissements": {}, "quartiers": {}}
    for lid, l in lieux.items():
        lid = verifier_id(lid)
        champs_connus(f"lieu {lid}", l, {"nom", "type", "faction", "lon", "lat", "arr", "texte", "texte_joueurs", "pj"})
        if l.get("type") not in TYPES_LIEU:
            raise ValueError(f"lieu {lid} : type parmi {', '.join(TYPES_LIEU)}")
        coords = {}
        for k in ("lon", "lat"):
            v = l.get(k)
            if isinstance(v, bool) or not isinstance(v, (int, float)) or not BORNES[k][0] <= v <= BORNES[k][1]:
                raise ValueError(f"lieu {lid} : {k} hors de Paris")
            coords[k] = float(v)
        arr = l.get("arr", 0)
        propre["lieux"][lid] = {
            "nom": texte(f"lieu {lid} : nom", l.get("nom"), 120, vide=False), "type": l["type"],
            "faction": faction_id(f"lieu {lid} : faction", l.get("faction", "")), **coords,
            "arr": entier(f"lieu {lid} : arr", arr, 0, 20) if arr else 0,
            "texte": texte(f"lieu {lid} : texte", l.get("texte", ""), 3000),
            "texte_joueurs": texte(f"lieu {lid} : texte_joueurs", l.get("texte_joueurs", ""), 3000),
            "pj": booleen(f"lieu {lid} : pj", l.get("pj", False))}
    for fid, f in factions.items():
        fid = verifier_id(fid)
        champs_connus(f"faction {fid}", f, {"nom", "couleur", "groupe", "motif", "ordre"})
        if not COULEUR.fullmatch(str(f.get("couleur", ""))):
            raise ValueError(f"faction {fid} : couleur #rrggbb")
        propre["factions"][fid] = {"nom": texte(f"faction {fid} : nom", f.get("nom"), 80, vide=False), "couleur": f["couleur"].lower(),
                                   "groupe": texte(f"faction {fid} : groupe", f.get("groupe", ""), 40),
                                   "motif": texte(f"faction {fid} : motif", f.get("motif", ""), 20),
                                   "ordre": entier(f"faction {fid} : ordre", f.get("ordre", 0), 0, 99999)}
    for n, a in arrs.items():
        if not (str(n).isdigit() and 1 <= int(n) <= 20):
            raise ValueError(f"arrondissement {n} : numéro de 1 à 20")
        champs_connus(f"arrondissement {n}", a, {"controle", "pj", "titre", "resume", "notes", "statut", "lieux", "camp"})
        propre["arrondissements"][str(int(n))] = {
            "controle": faction_id(f"arrondissement {n} : controle", a.get("controle", "")),
            "pj": booleen(f"arrondissement {n} : pj", a.get("pj", False)),
            "titre": texte(f"arrondissement {n} : titre", a.get("titre", ""), 120),
            "resume": texte(f"arrondissement {n} : resume", a.get("resume", ""), 3000),
            "notes": texte(f"arrondissement {n} : notes", a.get("notes", ""), 3000),
            "statut": texte(f"arrondissement {n} : statut", a.get("statut", ""), 40),
            "lieux": texte(f"arrondissement {n} : lieux", a.get("lieux", ""), 1000)}
        # Le choix du MJ n'est stocké que s'il existe : un ancien serveur refuse toute clé inconnue.
        if camp := texte(f"arrondissement {n} : camp", a.get("camp", ""), 40):
            propre["arrondissements"][str(int(n))]["camp"] = camp
    for code, q in quartiers.items():
        if not (str(code).isdigit() and 1 <= int(code) <= 80):
            raise ValueError(f"quartier {code} : numéro de 1 à 80")
        champs_connus(f"quartier {code}", q, {"ar", "nom", "controle", "pj", "titre", "resume", "notes", "statut"})
        propre["quartiers"][str(int(code))] = {
            "ar": entier(f"quartier {code} : ar", q.get("ar"), 1, 20),
            "nom": texte(f"quartier {code} : nom", q.get("nom", ""), 80),
            "controle": faction_id(f"quartier {code} : controle", q.get("controle", "")),
            "pj": booleen(f"quartier {code} : pj", q.get("pj", False)),
            "titre": texte(f"quartier {code} : titre", q.get("titre", ""), 120),
            "resume": texte(f"quartier {code} : resume", q.get("resume", ""), 3000),
            "notes": texte(f"quartier {code} : notes", q.get("notes", ""), 3000),
            "statut": texte(f"quartier {code} : statut", q.get("statut", ""), 40)}
    return propre


def valider(champs: dict, lieux: dict | None = None) -> dict:
    """Champs d'unité propres. Avec `lieux` (saisie depuis Foundry, l'application ou Claude), `repere` doit être un lieu révélé et
    `residence` un lieu existant ; sans (synchronisation), seul le format est vérifié."""
    if not isinstance(champs, dict):
        raise ValueError("objet attendu")
    propre = {}
    for cle, v in champs.items():
        if cle == "nom":
            v = str(v).strip()
            if not v or len(v) > 120:
                raise ValueError("nom vide ou trop long (120 caractères au plus)")
        elif cle == "force":  # puissance de la Réserve : 0 (rang vide) à 4 (redoutable)
            v = entier(cle, v, 0, 4)
        elif cle == "membres":
            v = entier(cle, v, 0, 999)
        elif cle == "ordre":
            v = entier(cle, v, 0, 99999)
        elif cle == "retour":
            v = str(v or "")
            if v and not DATE.fullmatch(v):
                raise ValueError("retour : date AAAA-MM-JJ ou vide")
        elif cle == "affectation":
            if v is not None and not (isinstance(v, dict) and len(json.dumps(v)) <= 300):
                raise ValueError("affectation : objet court ou null")
        elif cle in ("repere", "residence"):
            v = str(v or "")
            if v and not ID_UNITE.fullmatch(v):
                raise ValueError(f"{cle} : identifiant de lieu ou vide")
            if v and lieux is not None:
                if v not in lieux:
                    raise ValueError(f"{cle} : lieu inconnu ({v})")
                if cle == "repere" and not lieux[v].get("pj"):
                    raise ValueError(f"repere : le lieu {v} n'est pas révélé aux joueurs")
        elif cle == "insigne":
            v = str(v or "")
            if v and not INSIGNE.fullmatch(v):
                raise ValueError("insigne : p1 à p9, e01 à e30, ou vide")
        elif cle == "statut":
            if v not in STATUTS:
                raise ValueError(f"statut : une valeur parmi {', '.join(STATUTS)}")
        elif cle in TEXTES:
            v = str(v or "").strip()
            if len(v) > TEXTES[cle]:
                raise ValueError(f"{cle} : {TEXTES[cle]} caractères au plus")
        elif cle == "composition":
            if not isinstance(v, list) or len(v) > 12 or any(not isinstance(x, str) or not x.strip() or len(x) > 40 for x in v):
                raise ValueError("composition : liste de 12 textes au plus, de 40 caractères au plus")
            v = [x.strip() for x in v]
        else:
            raise ValueError(f"champ inconnu : {cle}")
        propre[cle] = v
    return propre


# ---------------------------------------------------------------- HTTP (Foundry)

QUOI_DIFFUSION = ("carte", "image", "lieu")
# Copie d'un portrait par l'application dans les données de Foundry (nom = FNV-1a 64 bits du chemin source)
CHEMIN_IMAGE_DIFFUSION = re.compile(r"campaign-console/portraits/[0-9a-f]{16}\.(jpg|jpeg|png|webp)")


class CorpsTropGrand(Exception):
    """Corps de requête au-delà de la limite de la route (réponse 413)."""


def fabriquer_gestionnaire(magasin: Magasin):
    # Diffusion « Montrer aux joueurs » : en mémoire seulement, jamais dans data.json
    diffusion = {"seq": 0, "quoi": "", "quand": "", "image": "", "lieu": ""}
    verrou_diffusion = threading.Lock()

    def gardien(methode):
        """Verrou non obtenu, disque en erreur ou données illisibles : 503 plutôt qu'une connexion coupée sans réponse."""
        def enveloppe(self):
            try:
                methode(self)
            except TimeoutError:
                self._repondre(503, {"erreur": "données occupées, réessayer dans un instant"})
            except DonneesIllisibles as e:
                self._repondre(503, {"erreur": str(e)})
            except OSError as e:
                self._repondre(503, {"erreur": f"données inaccessibles : {e}"})
        return enveloppe

    class Gestionnaire(BaseHTTPRequestHandler):
        server_version = f"ControlRoom/{VERSION_SERVEUR}"

        def log_message(self, *args):  # silencieux
            pass

        def _cors(self):
            origine = self.headers.get("Origin", "")
            if ORIGINE_LOCALE.match(origine):
                self.send_header("Access-Control-Allow-Origin", origine)
                self.send_header("Vary", "Origin")
                self.send_header("Access-Control-Allow-Methods", "GET, PUT, POST, DELETE, OPTIONS")
                self.send_header("Access-Control-Allow-Headers", "Content-Type")

        def _repondre(self, code: int, corps: dict):
            brut = json.dumps(corps, ensure_ascii=False).encode("utf-8")
            self.send_response(code)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(brut)))
            self.send_header("Cache-Control", "no-store")
            self._cors()
            self.end_headers()
            self.wfile.write(brut)

        def _origine_refusee(self) -> bool:
            origine = self.headers.get("Origin")
            if origine and not ORIGINE_LOCALE.match(origine):
                self._repondre(403, {"erreur": "origine non autorisée"})
                return True
            return False

        def _taille(self) -> int:
            """Content-Length : entier positif ou nul, sinon ValueError (un nombre négatif ferait lire jusqu'à la fermeture)."""
            taille = int(self.headers.get("Content-Length") or 0)
            if taille < 0:
                raise ValueError("Content-Length invalide")
            return taille

        def _corps_objet(self) -> dict:
            """Corps JSON (objet) de 100 000 octets au plus ; lève ValueError, ou CorpsTropGrand."""
            taille = self._taille()
            if taille > TAILLE_DOCUMENT:
                raise CorpsTropGrand("requête trop grande")
            corps = json.loads(self.rfile.read(taille) or b"{}")
            if not isinstance(corps, dict):
                raise ValueError("objet JSON attendu")
            return corps

        @staticmethod
        def _action_coffre(methode: str, ressource: str, rid):
            """Action d'une route /coffre/... (None si la combinaison n'existe pas). Aucune route ne touche à un
            mouvement existant, et aucune n'initialise le coffre."""
            creer = {"mouvements": magasin.mouvement_coffre, "teintes": magasin.creer_teinte,
                     "lignes": lambda c: magasin.ecrire_ligne(None, c),
                     "paiements": lambda c: magasin.ecrire_paiement(None, c)}
            if methode == "POST" and rid is None:
                return lambda corps: (201, creer[ressource](corps))
            if methode == "PUT" and rid is not None and ressource != "mouvements":
                ecrire = {"teintes": magasin.modifier_teinte, "lignes": magasin.ecrire_ligne,
                          "paiements": magasin.ecrire_paiement}[ressource]
                return lambda corps: (200, ecrire(rid, corps))
            if methode == "DELETE" and rid is not None and ressource == "lignes":
                return lambda corps: (200, magasin.supprimer_ligne(rid))
            return None

        def _campagne(self, methode: str):
            """Routes /campagne/..., /etat et /coffre/... ; renvoie False si le chemin n'en est pas une."""
            m = re.fullmatch(r"/campagne/([^/]+)(?:/([^/]+))?", self.path)
            mf = re.fullmatch(r"/campagne/(?:occupants/([^/]+)/(retirer|deplacer)|forces/([^/]+)/(places))", self.path)
            if mf and methode == "POST":
                def action(corps):
                    if mf.group(4):
                        c = champs_connus("places", corps, {"sous_groupe", "rang", "delta"})
                        return 200, magasin.modifier_places(mf.group(3), c.get("sous_groupe", ""), c.get("rang"), c.get("delta"))
                    if mf.group(2) == "retirer":
                        c = champs_connus("retirer", corps, {"place"})
                        return 200, magasin.retirer_occupant(mf.group(1), c.get("place"))
                    c = champs_connus("deplacer", corps, {"rang", "sous_groupe"})
                    return 200, magasin.deplacer_occupant(mf.group(1), c.get("rang"), c.get("sous_groupe", ""))
            elif (mc := re.fullmatch(r"/campagne/fronts/([^/]+)/chaleur", self.path)) and methode == "POST":
                action = lambda corps: (200, magasin.regler_chaleur(mc.group(1), corps))  # noqa: E731
            elif self.path == "/chauffe" and methode == "PUT":
                action = lambda corps: (200, magasin.regler_chauffe(corps))  # noqa: E731
            elif m and m.group(1) == "occupants" and methode == "POST" and not m.group(2):
                def action(corps):
                    c = champs_connus("requête", corps, {"occupant", "mode"})
                    if not isinstance(c.get("occupant"), dict):
                        raise ValueError("occupant : objet attendu")
                    oid = magasin.placer_occupant(c["occupant"], c.get("mode", "promotion"))
                    return 201, {"id": oid, "campagne": magasin.campagne()}
            elif self.path == "/etat" and methode == "PUT":
                def action(corps):
                    corps = champs_connus("etat", corps, {"date_jeu", "dernier"})
                    return 200, magasin.modifier_etat(corps.get("date_jeu"),
                                                      corps["dernier"] if "dernier" in corps else _INCHANGE)
            elif m and m.group(1) in COLLECTIONS and methode == "PUT" and m.group(2):
                action = lambda corps: (200, magasin.ecrire_document(m.group(1), m.group(2), corps))  # noqa: E731
            elif m and m.group(1) == "decisions" and methode == "POST" and not m.group(2):
                def action(corps):
                    did = magasin.creer_decision(corps)
                    return 201, {"id": did, "campagne": magasin.campagne()}
            elif m and m.group(1) in COLLECTIONS and methode == "DELETE" and m.group(2):
                action = lambda corps: (200, magasin.supprimer_document(m.group(1), m.group(2)))  # noqa: E731
            elif (mk := re.fullmatch(r"/coffre/(mouvements|teintes|lignes|paiements)(?:/([^/]+))?", self.path)) \
                    and (action := self._action_coffre(methode, mk.group(1), mk.group(2))):
                pass
            else:
                return False
            try:
                corps = self._corps_objet() if methode != "DELETE" else {}
                self._repondre(*action(corps))
            except CorpsTropGrand as e:
                self._repondre(413, {"erreur": str(e)})
            except ValueError as e:
                self._repondre(400, {"erreur": str(e)})
            return True

        def _missions(self, methode: str):
            """Routes /missions et /missions/<uid>/... ; renvoie False si le chemin n'en est pas une."""
            m = re.fullmatch(r"/missions(?:/([^/]+)(?:/(jets|terminer)(?:/([^/]+))?)?)?", self.path)
            if not m:
                return False
            uid, ressource, jid = m.groups()
            if uid is None:
                action = (lambda corps: (200, magasin.missions())) if methode == "GET" else None
            elif ressource is None:
                action = {"POST": lambda corps: (201, magasin.demarrer_mission(uid, corps)),
                          "PUT": lambda corps: (200, magasin.regler_mission(uid, corps))}.get(methode)
            elif ressource == "terminer":
                action = (lambda corps: (200, magasin.terminer_mission(uid))) \
                    if methode == "POST" and jid is None else None
            elif jid is None:
                action = (lambda corps: (201, magasin.ajouter_jet_mission(uid, corps)[1])) if methode == "POST" else None
            else:
                action = {"PUT": lambda corps: (200, magasin.modifier_jet_mission(uid, jid, corps)),
                          "DELETE": lambda corps: (200, magasin.supprimer_jet_mission(uid, jid))}.get(methode)
            if action is None:
                return False
            try:
                corps = self._corps_objet() if methode in ("POST", "PUT") else {}
                self._repondre(*action(corps))
            except CorpsTropGrand as e:
                self._repondre(413, {"erreur": str(e)})
            except ValueError as e:
                self._repondre(400, {"erreur": str(e)})
            return True

        def _carte_element(self, methode: str):
            """Routes /carte/<bloc>/<id> ; renvoie False si le chemin n'en est pas une."""
            m = re.fullmatch(r"/carte/([^/]+)/([^/]+)", self.path)
            if not m or m.group(1) not in BLOCS_CARTE or (methode == "DELETE" and m.group(1) not in ("lieux", "factions")):
                return False
            try:
                if methode == "PUT":
                    self._repondre(200, magasin.ecrire_element(m.group(1), m.group(2), self._corps_objet()))
                else:
                    self._repondre(200, magasin.supprimer_element(m.group(1), m.group(2)))
            except CorpsTropGrand as e:
                self._repondre(413, {"erreur": str(e)})
            except ValueError as e:
                self._repondre(400, {"erreur": str(e)})
            return True

        def _diffuser(self):
            try:
                corps = self._corps_objet()
                quoi = corps.get("quoi")
                if quoi not in QUOI_DIFFUSION:
                    raise ValueError("quoi : valeur parmi " + ", ".join(QUOI_DIFFUSION))
                image = ""
                lieu = ""
                if quoi == "lieu":
                    lieu = corps.get("lieu")
                    if not isinstance(lieu, str) or not ID_UNITE.fullmatch(lieu):
                        raise ValueError("lieu : identifiant de lieu attendu")
                    fiche = magasin.carte()["lieux"].get(lieu)
                    if fiche is None:
                        raise ValueError(f"lieu : {lieu} inconnu")
                    if not fiche.get("pj"):
                        raise ValueError(f"lieu : {lieu} n'est pas révélé aux joueurs")
                if quoi == "image":
                    image = corps.get("image")
                    if (not isinstance(image, str) or len(image) > 200
                            or not CHEMIN_IMAGE_DIFFUSION.fullmatch(image)):
                        raise ValueError("image : chemin campaign-console/portraits/<nom>.<jpg|jpeg|png|webp> attendu")
            except CorpsTropGrand as e:
                return self._repondre(413, {"erreur": str(e)})
            except ValueError as e:
                return self._repondre(400, {"erreur": str(e)})
            with verrou_diffusion:
                diffusion.update(seq=diffusion["seq"] + 1, quoi=quoi, image=image, lieu=lieu,
                                 quand=datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%fZ"))
                etat = dict(diffusion)
            self._repondre(201, etat)

        def do_OPTIONS(self):
            if self._origine_refusee():
                return
            self.send_response(204)
            self._cors()
            self.end_headers()

        @gardien
        def do_GET(self):
            if self._origine_refusee():
                return
            if self._missions("GET"):
                return
            if self.path == "/campagne":
                return self._repondre(200, magasin.campagne())
            if self.path == "/sante":
                return self._repondre(200, {"ok": True, "serveur": "control-room", "version": VERSION_SERVEUR})
            if self.path == "/unites":
                return self._repondre(200, magasin.public())
            if self.path == "/carte":
                return self._repondre(200, magasin.carte())
            if self.path == "/diffusion":
                with verrou_diffusion:
                    return self._repondre(200, dict(diffusion))
            self._repondre(404, {"erreur": "inconnu"})

        @gardien
        def do_PUT(self):
            if self._origine_refusee():
                return
            if self._missions("PUT") or self._campagne("PUT"):
                return
            if self._carte_element("PUT"):
                return
            if self.path == "/carte":
                try:
                    taille = self._taille()
                    if taille > TAILLE_CARTE:
                        raise ValueError("carte trop grande")
                    corps = json.loads(self.rfile.read(taille) or b"{}")
                    version_lue = corps.pop("version", None) if isinstance(corps, dict) else None
                    if version_lue is not None and (type(version_lue) is not int):
                        raise ValueError("version : entier attendu")
                    return self._repondre(200, magasin.remplacer_carte(corps, version_lue))
                except ValueError as e:
                    return self._repondre(400, {"erreur": str(e)})
            m = re.fullmatch(r"/unites/([^/]+)", self.path)
            if not m:
                return self._repondre(404, {"erreur": "inconnu"})
            try:
                taille = self._taille()
                if taille > 10_000:
                    raise ValueError("requête trop grande")
                champs = json.loads(self.rfile.read(taille) or b"{}")
                if not isinstance(champs, dict):
                    raise ValueError("objet JSON attendu")
                self._repondre(200, magasin.modifier(m.group(1), champs))
            except ValueError as e:
                self._repondre(400, {"erreur": str(e)})

        @gardien
        def do_POST(self):
            if self._origine_refusee():
                return
            if self.path == "/diffusion":
                return self._diffuser()
            if not (self._missions("POST") or self._campagne("POST")):
                self._repondre(404, {"erreur": "inconnu"})

        @gardien
        def do_DELETE(self):
            if self._origine_refusee():
                return
            if self._missions("DELETE") or self._campagne("DELETE") or self._carte_element("DELETE"):
                return
            m = re.fullmatch(r"/unites/([^/]+)", self.path)
            if not m:
                return self._repondre(404, {"erreur": "inconnu"})
            self._repondre(200, magasin.supprimer(m.group(1)))

    return Gestionnaire


def lancer_http(magasin: Magasin, port: int):
    # 127.0.0.1 seulement : le serveur n'est jamais joignable depuis un autre ordinateur
    serveur = ThreadingHTTPServer(("127.0.0.1", port), fabriquer_gestionnaire(magasin))
    print(f"Salle de contrôle : http://127.0.0.1:{port} (données : {magasin.chemin})", flush=True)
    serveur.serve_forever()


# ---------------------------------------------------------------- Serveur pour Foundry, vu depuis le mode MCP

def http_en_ligne(port: int = PORT_DEFAUT) -> bool:
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/sante", timeout=1) as r:
            return json.loads(r.read()).get("serveur") == "control-room"
    except (OSError, ValueError):
        return False


def demarrer_http(port: int = PORT_DEFAUT) -> dict:
    """Lance le serveur pour Foundry dans sa propre fenêtre (comme start-server.cmd), s'il ne tourne pas déjà."""
    if http_en_ligne(port):
        return {"en_ligne": True, "deja_lance": True, "port": port}
    lanceur = Path(__file__).resolve().parent.parent / "start-server.cmd"
    if os.name == "nt" and lanceur.exists():
        # « start » ouvre une nouvelle fenêtre : le serveur n'hérite pas du canal MCP et survit à l'application Claude
        subprocess.Popen(["cmd", "/c", "start", "", str(lanceur)], cwd=str(lanceur.parent),
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         creationflags=subprocess.CREATE_NO_WINDOW)
    else:
        subprocess.Popen([sys.executable, str(Path(__file__).resolve()), "http", "--port", str(port)],
                         stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                         start_new_session=True)
    for _ in range(20):  # jusqu'à 5 s pour démarrer
        time.sleep(0.25)
        if http_en_ligne(port):
            return {"en_ligne": True, "deja_lance": False, "port": port}
    return {"en_ligne": False, "deja_lance": False, "port": port}


# ---------------------------------------------------------------- MCP (Claude)

OUTILS = [
    {"name": "lister_unites", "description": "Liste les unités de la salle de contrôle (nom, force, statut) et la version des données. "
                                        "La clé missions donne, par unité, le suivi en cours au complet et un résumé de l'historique. "
                                        "Le statut renvoyé est celui qui est enregistré : une unité engagée ou blessée dont un suivi est en cours reste engagée ou blessée même si sa date de retour est passée.",
     "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
     "annotations": {"readOnlyHint": True, "title": "Lister les unités"}},
    {"name": "modifier_unite", "description": "Crée ou modifie une unité : nom, force (puissance 0 à 4), statut (disponible, engage, blesse, perdu, absent, vide), groupe, membres, arete, notes, mission, retour (AAAA-MM-JJ).",
     "inputSchema": {"type": "object", "required": ["id"], "additionalProperties": False, "properties": {
         "id": {"type": "string", "description": "Identifiant de l'unité (a-z, 0-9, _ et -)"},
         "nom": {"type": "string"}, "force": {"type": "integer", "minimum": 0, "maximum": 4},
         "membres": {"type": "integer", "minimum": 0}, "arete": {"type": "string"}, "notes": {"type": "string"},
         "mission": {"type": "string"}, "retour": {"type": "string"},
         "statut": {"type": "string", "enum": list(STATUTS)},
         "groupe": {"type": "string", "description": "Groupe d'affichage (Rédempteurs, Alliés du Conseil…)"},
         "composition": {"type": "array", "items": {"type": "string"}, "maxItems": 12, "description": "Membres ou caractéristiques"},
         "lieu": {"type": "string", "description": "Lieu ou affectation"},
         "repere": {"type": "string", "description": "Déploiement : identifiant d'un lieu révélé de la carte (l'unité passe engagée), ou vide pour rappeler (avec statut disponible)"},
         "residence": {"type": "string", "description": "Lieu de résidence par défaut (identifiant de lieu), ou vide"},
         "insigne": {"type": "string", "description": "Insigne : p1 à p9 (planètes), e01 à e30 (écussons), vide pour en attribuer un"}}},
     "annotations": {"readOnlyHint": False, "title": "Modifier une unité"}},
    {"name": "etat_serveur_foundry", "description": "Indique si le serveur pour Foundry (HTTP, 127.0.0.1:30010) est lancé.",
     "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
     "annotations": {"readOnlyHint": True, "title": "État du serveur pour Foundry"}},
    {"name": "lancer_serveur_foundry", "description": "Lance le serveur pour Foundry dans sa propre fenêtre, s'il ne tourne pas déjà.",
     "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "title": "Lancer le serveur pour Foundry"}},
    {"name": "lire_carte", "description": "Carte de Paris de la table de contrôle : lieux, factions, arrondissements, quartiers ; `camps` : camp calculé de chaque arrondissement (le groupe de faction qui tient le plus de ses quatre quartiers) et égalités à trancher (le choix du MJ est le champ `camp` de l'arrondissement).",
     "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
     "annotations": {"readOnlyHint": True, "title": "Lire la carte"}},
    {"name": "synchroniser_carte", "description": "Exige `version` : la version de la carte telle que lire_carte l'a renvoyée ; si la carte a changé depuis, l'appel est refusé (relis-la avec lire_carte). Remplace les blocs envoyés (lieux, factions, arrondissements, quartiers) ; un bloc absent est gardé tel quel. Attention : un bloc envoyé remplace tout ce bloc (envoyer `lieux` remplace tous les lieux). Formes : lieux { id: { nom, type, faction, lon, lat, arr, texte, texte_joueurs, pj } }, factions { id: { nom, couleur, groupe, motif, ordre } }, arrondissements { n: { controle, pj, titre, resume } }, quartiers { code: { ar, nom, controle, pj } }.",
     "inputSchema": {"type": "object", "required": ["version"], "additionalProperties": False, "properties": {
         "version": {"type": "integer", "description": "Version de la carte lue avec lire_carte"},
         "lieux": {"type": "object"}, "factions": {"type": "object"}, "arrondissements": {"type": "object"}, "quartiers": {"type": "object"}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": True, "title": "Synchroniser la carte"}},
    {"name": "lire_campagne", "description": "Lit toute la campagne : date en jeu, dernier événement, fronts, décisions, directions, crises, journal, forces et occupants ; `chaleurs` : chaleur du moment de chaque front, de 0 à 100 ; `reglages_chauffe`.",
     "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
     "annotations": {"readOnlyHint": True, "title": "Lire la campagne"}},
    {"name": "lire_forces", "description": "Lit les forces (factions et leurs places par rang et sous-groupe), leurs occupants et les cases : pour chaque case (force, sous-groupe, rang), les places, les places occupées et les places libres.",
     "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
     "annotations": {"readOnlyHint": True, "title": "Lire les forces"}},
    {"name": "ecrire_force", "description": "Crée ou remplace une force (nom, groupe, rang_nom, rang_base, sous_groupes, places { sous-groupe: { rang: nombre } }, alias, a_part, ordre, noms_rangs). Le rang stocké est un ordinal : plus il est haut, plus on est puissant. noms_rangs { rang: nom } donne le nom affiché de chaque rang (par exemple { 1: « 10 et plus », 2: « 9 » } avec rang_nom « Génération ») ; s'il est rempli, chaque rang utilisé doit y figurer. Pour changer seulement le nombre de places, préfère modifier_places. Réécrire une force qui laisserait des occupants hors place est refusé.",
     "inputSchema": {"type": "object", "required": ["id"], "additionalProperties": False, "properties": {
         "id": {"type": "string", "description": "Identifiant de la force (a-z, 0-9, _ et -)"},
         "nom": {"type": "string"}, "groupe": {"type": "string"}, "rang_nom": {"type": "string", "description": "Nom du rang (Arété, Rang…)"},
         "rang_base": {"type": "integer", "minimum": 1, "maximum": 13},
         "sous_groupes": {"type": "array", "items": {"type": "string"}, "description": "Vide si la force n'a pas de sous-groupes"},
         "places": {"type": "object", "description": "{ sous-groupe (chaîne vide si aucun): { rang: nombre de places } }"},
         "alias": {"type": "array", "items": {"type": "string"}},
         "a_part": {"type": "array", "items": {"type": "object", "properties": {"nom": {"type": "string"}, "note": {"type": "string"}}}},
         "ordre": {"type": "integer", "minimum": 0},
         "noms_rangs": {"type": "object", "description": "{ rang: nom affiché } ; vide si les rangs s'affichent par leur numéro"}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "title": "Écrire une force"}},
    {"name": "modifier_places", "description": "Ajoute ou retire des places à une case (force, sous-groupe, rang). delta : entier de -99 à 99 ; un résultat négatif est refusé. Pour un nouvel arrivant, préfère placer_occupant avec mode en_plus.",
     "inputSchema": {"type": "object", "required": ["force", "rang", "delta"], "additionalProperties": False, "properties": {
         "force": {"type": "string", "description": "Identifiant de la force"},
         "sous_groupe": {"type": "string", "description": "Sous-groupe ; vide si la force n'en a pas"},
         "rang": {"type": "integer", "minimum": 1, "maximum": 13},
         "delta": {"type": "integer", "minimum": -99, "maximum": 99}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "title": "Modifier les places"}},
    {"name": "placer_occupant", "description": "Place un occupant dans une force. Promotion par défaut : il prend une place libre de son rang s'il y en a une, sinon une place libre du rang de base, qui monte à son rang ; place en plus (mode en_plus) pour un nouvel arrivant : une place est créée à son rang. Renvoie son identifiant.",
     "inputSchema": {"type": "object", "required": ["force", "rang", "nature"], "additionalProperties": False, "properties": {
         "force": {"type": "string", "description": "Identifiant de la force"},
         "sous_groupe": {"type": "string", "description": "Sous-groupe ; vide si la force n'en a pas"},
         "rang": {"type": "integer", "minimum": 1, "maximum": 13},
         "nature": {"type": "string", "enum": list(forces.NATURES)},
         "nom": {"type": "string"}, "role": {"type": "string"}, "cabale": {"type": "string"},
         "note": {"type": "string", "description": "Chemin relatif d'une note .md, ou vide"},
         "mode": {"type": "string", "enum": list(forces.MODES), "description": "promotion (par défaut) ou en_plus"}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "title": "Placer un occupant"}},
    {"name": "modifier_occupant", "description": "Modifie les champs d'un occupant (nom, nature, role, cabale, note) sans toucher aux places. Pour changer son rang ou son sous-groupe, utilise deplacer_occupant.",
     "inputSchema": {"type": "object", "required": ["id"], "additionalProperties": False, "properties": {
         "id": {"type": "string", "description": "Identifiant de l'occupant (o-xxxxxx)"},
         "nom": {"type": "string"}, "nature": {"type": "string", "enum": list(forces.NATURES)},
         "role": {"type": "string"}, "cabale": {"type": "string"},
         "note": {"type": "string", "description": "Chemin relatif d'une note .md, ou vide"}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "title": "Modifier un occupant"}},
    {"name": "retirer_occupant", "description": "Retire un occupant. place est requis : liberer garde la place (au rang de base si elle était plus haute), supprimer la fait disparaître avec lui.",
     "inputSchema": {"type": "object", "required": ["id", "place"], "additionalProperties": False, "properties": {
         "id": {"type": "string", "description": "Identifiant de l'occupant (o-xxxxxx)"},
         "place": {"type": "string", "enum": list(forces.PLACES)}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": True, "title": "Retirer un occupant"}},
    {"name": "deplacer_occupant", "description": "Déplace un occupant vers un autre rang ou sous-groupe ; sa place le suit. Refusé si le rang d'arrivée dépasse l'effectif maximal.",
     "inputSchema": {"type": "object", "required": ["id", "rang"], "additionalProperties": False, "properties": {
         "id": {"type": "string", "description": "Identifiant de l'occupant (o-xxxxxx)"},
         "rang": {"type": "integer", "minimum": 1, "maximum": 13},
         "sous_groupe": {"type": "string", "description": "Sous-groupe d'arrivée ; vide si la force n'en a pas"}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "title": "Déplacer un occupant"}},
    {"name": "lire_coffre", "description": "Lit le coffre du Conseil : le Tass (solde), les artefacts (reste), les teintes (quantité, coefficient, scellé ; ids à donner à ajouter_mouvement_coffre), les lignes du mois, l'avance, les paiements non clos et `derniers_mouvements` (les 20 derniers, le plus récent en dernier). `coffre` vaut null tant que le coffre n'est pas rempli.",
     "inputSchema": {"type": "object", "properties": {}, "additionalProperties": False},
     "annotations": {"readOnlyHint": True, "title": "Lire le coffre"}},
    {"name": "ajouter_mouvement_coffre", "description": "Ajoute un mouvement au coffre : un ajout ou un retrait sur une réserve (tass, artefacts ou teinte). Un mouvement s'ajoute et ne se corrige que par un mouvement inverse ; il n'existe aucun moyen de le modifier ni de le supprimer. L'outil ne crée pas de teinte et ne touche ni aux lignes du mois ni aux paiements. Un retrait supérieur au reste est refusé. `texte` est requis sauf pour les artefacts, qui exigent `objet` ; `confie` est réservé aux artefacts ; `teinte` (id lu dans lire_coffre) est requis pour une teinte. La date vaut par défaut la date en jeu. Renvoie l'identifiant, le mouvement enregistré et le coffre à jour.",
     "inputSchema": {"type": "object", "required": ["reserve", "sens", "quantite"], "additionalProperties": False, "properties": {
         "reserve": {"type": "string", "enum": list(coffre.RESERVES)},
         "sens": {"type": "string", "enum": list(coffre.SENS)},
         "quantite": {"type": "integer", "minimum": 1, "maximum": coffre.MAX_QUANTITE},
         "texte": {"type": "string", "description": "Motif du mouvement"},
         "date": {"type": "string", "description": "Date en jeu (AAAA-MM-JJ) ; par défaut la date en jeu"},
         "teinte": {"type": "string", "description": "Identifiant de la teinte (lu dans lire_coffre), pour la réserve teinte"},
         "objet": {"type": "string", "description": "Objet concerné, pour la réserve artefacts"},
         "confie": {"type": "string", "description": "À qui l'objet est confié, pour la réserve artefacts"}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "title": "Ajouter un mouvement au coffre"}},
    {"name": "lire_missions", "description": "Lit le suivi de mission d'une unité : la mission en cours (titre, difficulté, objectif, début, jets) et l'historique des missions terminées. Ce suivi est réservé au MJ : rien n'est montré aux joueurs.",
     "inputSchema": {"type": "object", "required": ["id"], "additionalProperties": False, "properties": {
         "id": {"type": "string", "description": "Identifiant de l'unité"}}},
     "annotations": {"readOnlyHint": True, "title": "Lire le suivi de mission"}},
    {"name": "suivre_mission", "description": "Démarre le suivi d'une mission pour une unité si rien n'est suivi, sinon règle la mission en cours. Au démarrage, `difficulte` (2 à 10) et `objectif` (1 à 99) sont requis ; sans `titre`, on prend le champ `mission` de l'unité. Ne change jamais le statut de l'unité. Rien n'est montré aux joueurs.",
     "inputSchema": {"type": "object", "required": ["id"], "additionalProperties": False, "properties": {
         "id": {"type": "string", "description": "Identifiant de l'unité"},
         "titre": {"type": "string", "description": "Titre de la mission (300 caractères au plus)"},
         "difficulte": {"type": "integer", "minimum": 2, "maximum": 10},
         "objectif": {"type": "integer", "minimum": 1, "maximum": 99, "description": "Réussites à atteindre"}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "title": "Suivre une mission"}},
    {"name": "noter_jet_mission", "description": "Note un jet sur la mission en cours d'une unité : `des` (0 à 30 faces de 1 à 10) et `reussites` (-30 à 60). Sans `reussites`, elles sont calculées sur la difficulté de la mission (1 : -1 ; 10 : +2 ; face >= difficulté : +1). La date vaut par défaut la date en jeu. Rien n'est montré aux joueurs. Renvoie l'identifiant du jet et la mission en cours.",
     "inputSchema": {"type": "object", "required": ["id"], "additionalProperties": False, "properties": {
         "id": {"type": "string", "description": "Identifiant de l'unité"},
         "date": {"type": "string", "description": "Date en jeu (AAAA-MM-JJ) ; par défaut la date en jeu"},
         "par": {"type": "string", "description": "Qui a lancé les dés (40 caractères au plus)"},
         "des": {"type": "array", "items": {"type": "integer", "minimum": 1, "maximum": 10}, "maxItems": 30},
         "reussites": {"type": "integer", "minimum": -30, "maximum": 60},
         "note": {"type": "string", "description": "200 caractères au plus"}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "title": "Noter un jet de mission"}},
    {"name": "modifier_jet_mission", "description": "Corrige un jet déjà noté sur la mission en cours d'une unité : seuls les champs donnés changent (`date`, `par`, `des`, `reussites`, `note`). Avec de nouvelles faces `des` sans `reussites`, les réussites sont recalculées sur la difficulté de la mission. Rien n'est montré aux joueurs. Renvoie la mission en cours.",
     "inputSchema": {"type": "object", "required": ["id", "jet"], "additionalProperties": False, "properties": {
         "id": {"type": "string", "description": "Identifiant de l'unité"},
         "jet": {"type": "string", "description": "Identifiant du jet (j-…), lu avec lire_missions"},
         "date": {"type": "string", "description": "Date en jeu (AAAA-MM-JJ)"},
         "par": {"type": "string", "description": "Qui a lancé les dés (40 caractères au plus)"},
         "des": {"type": "array", "items": {"type": "integer", "minimum": 1, "maximum": 10}, "maxItems": 30},
         "reussites": {"type": "integer", "minimum": -30, "maximum": 60},
         "note": {"type": "string", "description": "200 caractères au plus"}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "title": "Corriger un jet de mission"}},
    {"name": "supprimer_jet_mission", "description": "Supprime un jet noté sur la mission en cours d'une unité. Rien n'est montré aux joueurs. Renvoie la mission en cours.",
     "inputSchema": {"type": "object", "required": ["id", "jet"], "additionalProperties": False, "properties": {
         "id": {"type": "string", "description": "Identifiant de l'unité"},
         "jet": {"type": "string", "description": "Identifiant du jet (j-…), lu avec lire_missions"}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": True, "title": "Supprimer un jet de mission"}},
    {"name": "terminer_mission", "description": "Termine la mission suivie d'une unité : elle passe dans l'historique avec son total de réussites. Ne change pas le statut de l'unité. Rien n'est montré aux joueurs.",
     "inputSchema": {"type": "object", "required": ["id"], "additionalProperties": False, "properties": {
         "id": {"type": "string", "description": "Identifiant de l'unité"}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "title": "Terminer une mission"}},
    {"name": "ajouter_decision", "description": "Ajoute une décision au journal de la campagne. La date (AAAA-MM-JJ) vaut par défaut la date en jeu. Chaque front cité baisse de `baisse_decision`. Renvoie l'identifiant et la décision enregistrée.",
     "inputSchema": {"type": "object", "required": ["titre"], "additionalProperties": False, "properties": {
         "titre": {"type": "string"}, "detail": {"type": "string"},
         "date": {"type": "string", "description": "Date en jeu de la décision (AAAA-MM-JJ) ; par défaut la date en jeu"},
         "fronts": {"type": "array", "items": {"type": "string"}, "description": "Identifiants des fronts concernés"}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "title": "Ajouter une décision"}},
    {"name": "regler_chaleur", "description": "Règle la jauge de chaleur d'un front actif ou maîtrisé : valeur (0 à 100) ou delta (-100 à 100), un seul des deux ; vitesse change la cadence de montée (la chaleur du moment est figée avant). Renvoie la chaleur du moment et la vitesse.",
     "inputSchema": {"type": "object", "required": ["front"], "additionalProperties": False, "properties": {
         "front": {"type": "string", "description": "Identifiant du front"},
         "valeur": {"type": "number", "minimum": 0, "maximum": 100, "description": "Chaleur à poser"},
         "delta": {"type": "number", "minimum": -100, "maximum": 100, "description": "Variation de chaleur"},
         "vitesse": {"type": "string", "enum": list(chaleur.VITESSES)}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "title": "Régler la chaleur d'un front"}},
    {"name": "modifier_front", "description": "Modifie un front existant : seuls les champs donnés changent (titre, code, groupe, statut, ordre, resume, echec, missions, voies, presages). Une liste envoyée remplace toute la liste (envoyer `presages` remplace tous les présages). La chaleur et la vitesse ne se règlent qu'avec regler_chaleur ; marquer un présage fait refroidit le front comme dans l'application. Renvoie le front enregistré et sa chaleur du moment.",
     "inputSchema": {"type": "object", "required": ["front"], "additionalProperties": False, "properties": {
         "front": {"type": "string", "description": "Identifiant du front (par exemple f5)"},
         "titre": {"type": "string"}, "code": {"type": "string"},
         "groupe": {"type": "string", "enum": list(GROUPES_FRONT)},
         "statut": {"type": "string", "enum": list(STATUTS_FRONT)},
         "ordre": {"type": "number"},
         "resume": {"type": "string"}, "echec": {"type": "string", "description": "Ce qui arrive si le front échoue"},
         "missions": {"type": "array", "items": {"type": "string"}},
         "voies": {"type": "array", "items": {"type": "string"}, "description": "Voies de résolution"},
         "presages": {"type": "array", "description": "Présages dans l'ordre", "items": {
             "type": "object", "required": ["t"], "additionalProperties": False, "properties": {
                 "t": {"type": "string", "description": "Texte du présage"},
                 "prevu": {"type": "string", "description": "Date prévue : vide, AAAA-MM ou AAAA-MM-JJ"},
                 "fait": {"type": "boolean"}, "bloque": {"type": "boolean"},
                 "fin": {"type": "boolean", "description": "Présage de fin du front"},
                 "date": {"type": "string", "description": "Date où il s'est produit (AAAA-MM-JJ) ou vide"}}}}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "title": "Modifier un front"}},
    {"name": "modifier_date_jeu", "description": "Fixe la date en jeu de la campagne (AAAA-MM-JJ).",
     "inputSchema": {"type": "object", "required": ["date_jeu"], "additionalProperties": False, "properties": {
         "date_jeu": {"type": "string", "description": "Date en jeu (AAAA-MM-JJ)"}}},
     "annotations": {"readOnlyHint": False, "destructiveHint": False, "title": "Modifier la date en jeu"}},
]


DERNIERS_MOUVEMENTS = 20


def _coffre_pour_mcp(c):
    """Le coffre sous la forme lue par Claude : sans l'historique complet (les derniers mouvements seulement)
    et avec les seuls paiements non clos ; None tant que le coffre n'est pas rempli."""
    if c is None:
        return None
    return {**{k: v for k, v in c.items() if k != "mouvements"},
            "derniers_mouvements": c["mouvements"][-DERNIERS_MOUVEMENTS:],
            "paiements": {k: p for k, p in c["paiements"].items() if not p["clos"]}}


def traiter_mcp(magasin: Magasin, message: dict):
    """Une requête JSON-RPC MCP → la réponse (None pour une notification)"""
    methode, ident, params = message.get("method"), message.get("id"), message.get("params") or {}
    if ident is None:
        return None
    try:
        if methode == "initialize":
            resultat = {"protocolVersion": params.get("protocolVersion", "2025-06-18"),
                        "capabilities": {"tools": {}},
                        "serverInfo": {"name": "control-room", "version": VERSION_SERVEUR}}
        elif methode == "ping":
            resultat = {}
        elif methode == "tools/list":
            resultat = {"tools": OUTILS}
        elif methode == "tools/call":
            nom, args = params.get("name"), dict(params.get("arguments") or {})
            if nom == "lister_unites":
                d = magasin.lire()  # une seule lecture : version, unités et suivi vont ensemble
                donnees = {"version": d["version"], "unites": d["unites"], "date_jeu": d.get("date_jeu", ""),
                           "missions": missions.resume_pour_mcp(d)}
            elif nom == "modifier_unite":
                donnees = magasin.modifier(args.pop("id", ""), args)
            elif nom == "etat_serveur_foundry":
                donnees = {"en_ligne": http_en_ligne(), "port": PORT_DEFAUT}
            elif nom == "lancer_serveur_foundry":
                donnees = demarrer_http()
            elif nom == "lire_carte":
                donnees = magasin.carte()
            elif nom == "synchroniser_carte":
                version_lue = args.pop("version", None)
                if type(version_lue) is not int:
                    raise ValueError("version : indique la version de la carte lue avec lire_carte")
                donnees = magasin.remplacer_carte(args, version_lue)
            elif nom == "lire_campagne":
                donnees = magasin.campagne()
            elif nom == "lire_forces":
                d = magasin.lire()
                donnees = {"forces": d["forces"], "occupants": d["occupants"], "cases": forces.cases(d)}
            elif nom == "ecrire_force":
                donnees = magasin.ecrire_document("forces", args.pop("id", ""), args)
            elif nom == "modifier_places":
                c = champs_connus("modifier_places", args, {"force", "sous_groupe", "rang", "delta"})
                donnees = magasin.modifier_places(c.get("force"), c.get("sous_groupe", ""), c.get("rang"), c.get("delta"))
            elif nom == "placer_occupant":
                mode = args.pop("mode", "promotion")
                args.setdefault("sous_groupe", "")
                oid = magasin.placer_occupant(args, mode)
                donnees = {"id": oid, "occupant": magasin.lire()["occupants"][oid]}
            elif nom == "modifier_occupant":
                donnees = magasin.modifier_occupant(args.pop("id", ""), args)
            elif nom == "retirer_occupant":
                c = champs_connus("retirer_occupant", args, {"id", "place"})
                donnees = magasin.retirer_occupant(c.get("id", ""), c.get("place"))
            elif nom == "deplacer_occupant":
                c = champs_connus("deplacer_occupant", args, {"id", "rang", "sous_groupe"})
                donnees = magasin.deplacer_occupant(c.get("id", ""), c.get("rang"), c.get("sous_groupe", ""))
            elif nom == "lire_coffre":
                donnees = {"coffre": _coffre_pour_mcp(magasin.campagne()["coffre"])}
            elif nom == "ajouter_mouvement_coffre":
                mid = magasin.ajouter_mouvement_coffre(args)
                c = magasin.campagne()["coffre"]
                donnees = {"id": mid, "mouvement": next(m for m in c["mouvements"] if m["id"] == mid),
                           "coffre": _coffre_pour_mcp(c)}
            elif nom == "lire_missions":
                c = champs_connus("lire_missions", args, {"id"})
                uid = verifier_id(c.get("id", ""))
                d = magasin.lire()
                if uid not in d["unites"]:
                    raise ValueError("unité inconnue")
                donnees = (d["missions"].get(uid)) or {"en_cours": None, "historique": []}
            elif nom == "suivre_mission":
                uid = args.pop("id", "")
                donnees = magasin.suivre_mission(uid, args)["missions"][uid]
            elif nom == "noter_jet_mission":
                uid = args.pop("id", "")
                jid, vue = magasin.ajouter_jet_mission(uid, args, calculer=True)
                donnees = {"id": jid, "en_cours": vue["missions"][uid]["en_cours"]}
            elif nom == "modifier_jet_mission":
                c = champs_connus("modifier_jet_mission", args, {"id", "jet", "date", "par", "des", "reussites", "note"})
                uid, jid = c.pop("id", ""), c.pop("jet", "")
                donnees = {"en_cours": magasin.modifier_jet_mission(uid, jid, c, calculer=True)["missions"][uid]["en_cours"]}
            elif nom == "supprimer_jet_mission":
                c = champs_connus("supprimer_jet_mission", args, {"id", "jet"})
                uid = c.get("id", "")
                donnees = {"en_cours": magasin.supprimer_jet_mission(uid, c.get("jet", ""))["missions"][uid]["en_cours"]}
            elif nom == "terminer_mission":
                c = champs_connus("terminer_mission", args, {"id"})
                donnees = magasin.terminer_mission(c.get("id", ""))["missions"][c["id"]]
            elif nom == "ajouter_decision":
                if not args.get("date"):
                    args["date"] = magasin.campagne()["date_jeu"]
                    if not args["date"]:
                        raise ValueError("date : indiquez la date de la décision ou fixez d'abord la date en jeu")
                did = magasin.creer_decision(args)
                donnees = {"id": did, "decision": magasin.campagne()["decisions"][did]}
            elif nom == "regler_chaleur":
                fid = args.pop("front", "")
                if not isinstance(fid, str):
                    raise ValueError("front : identifiant de front attendu")
                c = magasin.regler_chaleur(fid, args)
                donnees = {"front": fid, "chaleur": c["chaleurs"][fid], "vitesse": c["fronts"][fid]["vitesse"]}
            elif nom == "modifier_front":
                fid = args.pop("front", "")
                if not isinstance(fid, str):
                    raise ValueError("front : identifiant de front attendu")
                c = magasin.modifier_front(fid, args)
                donnees = {"front": c["fronts"][fid], "chaleur": c["chaleurs"].get(fid)}
            elif nom == "modifier_date_jeu":
                if args.get("date_jeu") is None:
                    raise ValueError("date_jeu : champ requis")
                donnees = magasin.modifier_etat(date_jeu=args["date_jeu"])
            else:
                return {"jsonrpc": "2.0", "id": ident, "error": {"code": -32602, "message": f"outil inconnu : {nom}"}}
            resultat = {"content": [{"type": "text", "text": json.dumps(donnees, ensure_ascii=False)}],
                        "structuredContent": donnees}
        else:
            return {"jsonrpc": "2.0", "id": ident, "error": {"code": -32601, "message": f"méthode inconnue : {methode}"}}
    except (ValueError, TimeoutError, DonneesIllisibles, OSError) as e:
        resultat = {"content": [{"type": "text", "text": str(e)}], "isError": True}
    return {"jsonrpc": "2.0", "id": ident, "result": resultat}


def lancer_mcp(magasin: Magasin):
    # Transport stdio : un message JSON par ligne ; rien d'autre ne doit sortir sur stdout
    for ligne in sys.stdin:
        ligne = ligne.strip()
        if not ligne:
            continue
        try:
            message = json.loads(ligne)
        except ValueError:
            continue
        try:
            reponse = traiter_mcp(magasin, message)
        except Exception as e:  # une requête défaillante ne doit pas arrêter la boucle stdio
            ident = message.get("id") if isinstance(message, dict) else None
            reponse = None if ident is None else {"jsonrpc": "2.0", "id": ident, "error": {
                "code": -32603, "message": f"erreur interne : {e}"}}
        if reponse is not None:
            sys.stdout.write(json.dumps(reponse, ensure_ascii=False) + "\n")
            sys.stdout.flush()


def main(argv=None):
    p = argparse.ArgumentParser(description="Mini-serveur de la salle de contrôle")
    p.add_argument("mode", choices=["http", "mcp"])
    p.add_argument("--port", type=int, default=PORT_DEFAUT)
    p.add_argument("--donnees", type=Path, default=None)
    a = p.parse_args(argv)
    chemin = a.donnees or chemin_defaut()
    try:
        sauvegarder(chemin)  # avant tout le reste, à chaque démarrage (http comme mcp)
        magasin = Magasin(chemin)
    except DonneesIllisibles as e:
        print(f"Fichier de données illisible : {e}\n"
              "Le serveur refuse de démarrer pour ne pas l'écraser. Réparez-le ou remettez une copie "
              f"du dossier {Path(chemin).parent / 'sauvegardes'}.", file=sys.stderr, flush=True)
        sys.exit(2)
    if a.mode == "http":
        lancer_http(magasin, a.port)
    else:
        lancer_mcp(magasin)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stdin.reconfigure(encoding="utf-8")
    main()
