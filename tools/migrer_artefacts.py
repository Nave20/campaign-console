"""
Migration des artefacts claude.ai (« Rolling in the Deep », « Paris occulte ») vers le fichier de données du serveur.

    python tools/migrer_artefacts.py <export> [--donnees CHEMIN] [--essai] [--forcer]

<export> : dossier exporté, un fichier JSON par document (le document brut ou { data: document }, l'identifiant est
le nom du fichier) : rolling-in-the-deep/{reserve,fronts,decisions,directions,crises,journal_pont,etat}/ et
paris-occulte/{lieux,factions,arrondissements,quartiers}/.
Tout ou rien : le fichier de données est d'abord sauvegardé, puis chaque document est validé par les validateurs du
serveur ; la moindre erreur annule tout sans rien écrire. Aucun champ n'est écarté : un champ que le serveur ne
connaît pas fait échouer la migration. --essai valide et affiche les comptes sans rien écrire (pas même une sauvegarde).
Les fronts, décisions, directions, crises et entrées de journal sont remplacés par l'export : un document présent dans
le fichier de données mais absent de l'export disparaîtrait ; la migration est alors refusée, sauf avec --forcer.
Bibliothèque standard seulement.
"""
import argparse
import copy
import json
import os
import shutil
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
from campagne import (valider_crise, valider_date_jeu, valider_decision, valider_dernier,  # noqa: E402
                      valider_direction, valider_front, valider_journal)
from control_room_server import (DonneesIllisibles, attribuer_insignes, chemin_defaut, lire_donnees,  # noqa: E402
                                 sauvegarder, valider, valider_carte)
from validation import champs_connus, verifier_id  # noqa: E402
from verrou import VerrouFichier  # noqa: E402

CAMPAGNE = "rolling-in-the-deep"
PARIS = "paris-occulte"
CHAMPS_LOCAUX = ("repere", "residence", "insigne")  # connus du serveur seulement : l'artefact ne les avait pas
REMPLACEES = ("fronts", "decisions", "directions", "crises", "journal")  # collections remplacées par l'export
ORDRE_COMPTES = ("unites", "fronts", "decisions", "directions", "crises", "journal",
                 "lieux", "quartiers", "arrondissements", "factions")
NOMS = {"unites": "unités", "fronts": "fronts", "decisions": "décisions", "directions": "directions",
        "crises": "crises", "journal": "entrées de journal", "lieux": "lieux", "quartiers": "quartiers",
        "arrondissements": "arrondissements", "factions": "factions"}


def lire_collection(export: Path, projet: str, nom: str) -> dict:
    """{ id du document: document } ; un fichier { data: document } (seule clé) est déballé."""
    docs = {}
    for f in sorted((export / projet / nom).glob("*.json")):
        try:
            d = json.loads(f.read_text(encoding="utf-8"))
        except ValueError as e:
            raise ValueError(f"{projet}/{nom}/{f.name} : JSON illisible ({e})") from e
        if isinstance(d, dict) and set(d) == {"data"}:
            d = d["data"]
        if not isinstance(d, dict):
            raise ValueError(f"{projet}/{nom}/{f.name} : objet attendu")
        docs[f.stem] = d
    return docs


def _avec_contexte(nom: str, fonction, *args):
    """Préfixe l'erreur du validateur par le document en cause."""
    try:
        return fonction(*args)
    except ValueError as e:
        raise ValueError(f"{nom} : {e}") from e


def _valider_collection(nom: str, docs: dict, fonction, *args) -> dict:
    return {verifier_id(did): _avec_contexte(f"{nom} {did}", fonction, doc, *args) for did, doc in docs.items()}


def _par_cle(nom: str, docs: dict, champ: str, prefixe: str) -> dict:
    """Arrondissements (clé `n`) et quartiers (clé `code`) : le champ devient la clé, à défaut le nom du fichier sans
    son préfixe (a7 → 7). Deux documents de même clé : erreur."""
    propre = {}
    for did, doc in docs.items():
        doc = dict(doc)
        cle = doc.pop(champ, None)
        cle = str(cle) if cle is not None else did.removeprefix(prefixe)
        cle = str(int(cle)) if cle.isdigit() else cle  # comme valider_carte : « 07 » et « 7 » sont la même clé
        if cle in propre:
            raise ValueError(f"{nom} {cle} : présent deux fois (dont {did})")
        propre[cle] = doc
    return propre


def construire_carte(export: Path) -> dict:
    """Base de « Paris occulte » → carte du serveur (repris de wod-control-room/tools/envoyer_carte.py, étendu aux
    champs de la tâche 7). Tous les champs passent : valider_carte refuse ceux qu'il ne connaît pas."""
    lieux = {}
    for lid, l in lire_collection(export, PARIS, "lieux").items():
        l = dict(l)
        if "description" in l:
            if "texte" in l:
                raise ValueError(f"lieu {lid} : description et texte à la fois")
            l["texte"] = l.pop("description")
        lieux[lid] = l
    return {"lieux": lieux,
            "factions": lire_collection(export, PARIS, "factions"),
            "arrondissements": _par_cle("arrondissement", lire_collection(export, PARIS, "arrondissements"), "n", "a"),
            "quartiers": _par_cle("quartier", lire_collection(export, PARIS, "quartiers"), "code", "q")}


def _rejouer(reserve: dict, en_attente) -> dict:
    """Ancienne file d'attente du serveur (avant 1.0.0) : modifications faites côté serveur (Foundry) que l'artefact
    n'a jamais reçues. Rejouées dans l'ordre `seq` sur les documents de l'export : { seq, id, champs } met à jour,
    { seq, id, supprime: true } retire l'unité. repere/residence/insigne sont repris du serveur à part. Une entrée
    pour une unité absente de l'export est ignorée ici : l'unité, déjà à jour côté serveur, est conservée telle quelle."""
    reserve = copy.deepcopy(reserve)
    if en_attente is None:
        return reserve
    if not isinstance(en_attente, list):
        raise ValueError("en_attente : liste attendue")
    for i, e in enumerate(en_attente):
        if not isinstance(e, dict) or not isinstance(e.get("seq"), int) or not isinstance(e.get("id"), str):
            raise ValueError(f"en_attente[{i}] : {{ seq, id, champs | supprime }} attendu")
        if set(e) not in ({"seq", "id", "champs"}, {"seq", "id", "supprime"}) or (
                "champs" in e and not isinstance(e["champs"], dict)) or (
                "supprime" in e and e["supprime"] is not True):
            raise ValueError(f"en_attente[{i}] (seq {e['seq']}) : forme inconnue ({', '.join(sorted(e))})")
    for e in sorted(en_attente, key=lambda e: e["seq"]):
        if "supprime" in e:
            reserve.pop(e["id"], None)
        elif e["id"] in reserve:
            reserve[e["id"]].update({k: v for k, v in e["champs"].items() if k not in CHAMPS_LOCAUX})
    return reserve


def _court(v, maxi: int = 60) -> str:
    t = v if isinstance(v, str) else json.dumps(v, ensure_ascii=False)
    return t if len(t) <= maxi else t[:maxi - 1] + "…"


def _differences(unites: dict, actuelles: dict) -> list:
    """Chaque champ d'une unité déjà connue du serveur dont la valeur migrée diffère : [id, champ, avant, après]."""
    diff = []
    for uid in sorted(set(unites) & set(actuelles)):
        avant, apres = actuelles[uid], unites[uid]
        for cle in sorted(set(avant) | set(apres)):
            if avant.get(cle) != apres.get(cle):
                diff.append([uid, cle, _court(avant.get(cle)), _court(apres.get(cle))])
    return diff


def _unites(reserve: dict, actuelles: dict, lieux: dict) -> tuple[dict, list]:
    """L'export fait foi pour les unités qui existent ; une unité connue du seul serveur est gardée telle quelle.
    Les champs locaux repris du serveur doivent désigner des lieux de la carte migrée (repere : lieu révélé)."""
    unites = {}
    for uid, doc in reserve.items():
        uid = verifier_id(uid)
        champs = dict(doc)
        avant = actuelles.get(uid, {})
        for cle in CHAMPS_LOCAUX:
            if cle in avant:
                champs[cle] = avant[cle]
        unites[uid] = {"nom": uid, "force": 0, "statut": "disponible",
                       **_avec_contexte(f"unité {uid}", valider, champs, None)}
        _avec_contexte(f"unité {uid}", valider, {k: champs[k] for k in CHAMPS_LOCAUX if k in champs}, lieux)
    conservees = sorted(set(actuelles) - set(unites))
    for uid in conservees:
        unites[uid] = copy.deepcopy(actuelles[uid])
    attribuer_insignes(unites)
    return unites, conservees


def construire_donnees(export: Path, actuel: dict) -> dict:
    """Le contenu complet du fichier de données (sans `version`), validé ; lève ValueError à la moindre erreur.
    Les clés de `actuel` que la migration ne remplace pas sont gardées."""
    return _assembler(_lire_export(Path(export)), actuel)[0]


def _lire_export(export: Path) -> dict:
    if not (export / CAMPAGNE).is_dir() or not (export / PARIS).is_dir():
        raise ValueError(f"{export} : dossiers {CAMPAGNE}/ et {PARIS}/ attendus")
    brut = {nom: lire_collection(export, CAMPAGNE, nom)
            for nom in ("reserve", "fronts", "decisions", "directions", "crises", "journal_pont", "etat")}
    brut["carte"] = construire_carte(export)
    return brut


def _assembler(brut: dict, actuel: dict) -> tuple[dict, dict]:
    """(données, { conservees : unités gardées parce qu'absentes de l'export, differences : voir _differences,
    file_rejouee : nombre d'entrées de `en_attente` rejouées, absents_de_l_export : « collection/id » des documents du
    fichier actuel que la migration supprime })"""
    d = {k: copy.deepcopy(v) for k, v in actuel.items() if k not in ("version", "seq", "en_attente")}
    avant = actuel.get("carte") or {}
    d["carte"] = {"version": avant.get("version", 0) + 1, "maj": time.strftime("%Y-%m-%dT%H:%M:%S"),
                  **_avec_contexte("carte", valider_carte, brut["carte"])}
    actuelles = actuel.get("unites") or {}
    reserve = _rejouer(brut["reserve"], actuel.get("en_attente"))
    d["unites"], conservees = _unites(reserve, actuelles, d["carte"]["lieux"])
    d["fronts"] = _valider_collection("front", brut["fronts"], valider_front)
    fronts = set(d["fronts"])
    d["decisions"] = _valider_collection("décision", brut["decisions"], valider_decision, fronts)
    d["directions"] = _valider_collection("direction", brut["directions"], valider_direction)
    d["crises"] = _valider_collection("crise", brut["crises"], valider_crise, fronts)
    d["journal"] = _valider_collection("journal", brut["journal_pont"], valider_journal)
    etat = brut["etat"]
    if set(etat) - {"global"}:
        raise ValueError(f"etat : document inconnu ({', '.join(sorted(set(etat) - {'global'}))})")
    if "global" in etat:
        g = champs_connus("etat global", etat["global"], {"date", "dernier"})
        d["date_jeu"] = _avec_contexte("etat global", valider_date_jeu, g.get("date"))
        d["dernier"] = _avec_contexte("etat global", valider_dernier, g.get("dernier"))
    d.setdefault("dernier", None)
    absents = [f"{coll}/{did}" for coll in REMPLACEES for did in sorted(set(actuel.get(coll) or {}) - set(d[coll]))]
    file_rejouee = len(actuel["en_attente"]) if isinstance(actuel.get("en_attente"), list) else 0
    return d, {"conservees": conservees, "differences": _differences(d["unites"], actuelles),
               "file_rejouee": file_rejouee, "absents_de_l_export": absents}


def _comptes(d: dict, infos: dict) -> dict:
    carte = d["carte"]
    comptes = {k: len(carte[k] if k in ("lieux", "quartiers", "arrondissements", "factions") else d[k])
               for k in ORDRE_COMPTES}
    return {**comptes, **infos}


def _ecrire(chemin: Path, d: dict):
    """Écriture atomique, comme Magasin._ecrire : fichier temporaire puis remplacement."""
    fd, tmp = tempfile.mkstemp(dir=chemin.parent, suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(d, f, ensure_ascii=False, indent=1)
        os.replace(tmp, chemin)
    except BaseException:
        Path(tmp).unlink(missing_ok=True)
        raise


def _copie_avant_migration(chemin: Path) -> Path | None:
    """sauvegardes/avant-migration-AAAAMMJJ-HHMMSS.json : nom hors de la rotation du serveur (data-….json), cette
    copie n'est jamais supprimée par un démarrage. None si le fichier n'existe pas."""
    if not chemin.exists():
        return None
    dossier = chemin.parent / "sauvegardes"
    dossier.mkdir(exist_ok=True)
    base = "avant-migration-" + time.strftime("%Y%m%d-%H%M%S", time.localtime())
    cible, n = dossier / f"{base}.json", 1
    while cible.exists():
        n += 1
        cible = dossier / f"{base}-{n}.json"
    shutil.copy2(chemin, cible)
    return cible


def _refuser_absents(infos: dict, forcer: bool):
    if infos["absents_de_l_export"] and not forcer:
        raise ValueError(f"{len(infos['absents_de_l_export'])} documents du fichier de données sont absents de l'export "
                         f"et disparaîtraient ({', '.join(infos['absents_de_l_export'])}) ; --forcer pour les supprimer")


def migrer(export: Path, donnees: Path, forcer: bool = False) -> dict:
    """Sauvegarde, construit et valide tout, puis écrit sous le verrou du serveur ; renvoie les comptes, les unités
    conservées, les différences avec le serveur, le nombre d'entrées de file rejouées, les documents absents de
    l'export et la copie avant migration (`avant_migration`). Des documents absents de l'export (donc supprimés) font
    refuser la migration, sauf avec forcer=True."""
    donnees = Path(donnees)
    sauvegarder(donnees)
    brut = _lire_export(Path(export))
    _refuser_absents(_assembler(brut, lire_donnees(donnees) or {})[1], forcer)  # validation complète avant le verrou
    donnees.parent.mkdir(parents=True, exist_ok=True)
    with VerrouFichier(donnees.with_suffix(".lock")):
        actuel = lire_donnees(donnees) or {}  # relu sous le verrou : les champs locaux les plus récents
        d, infos = _assembler(brut, actuel)
        _refuser_absents(infos, forcer)
        copie = _copie_avant_migration(donnees)
        _ecrire(donnees, {"version": actuel.get("version", 0) + 1, **d})
    return {**_comptes(d, infos), "avant_migration": str(copie) if copie else None}


def afficher(comptes: dict):
    print(", ".join(f"{comptes[k]} {NOMS[k]}" for k in ORDRE_COMPTES))
    print(f"file d'attente du serveur rejouée : file_rejouee: {comptes['file_rejouee']}")
    if comptes["absents_de_l_export"]:
        print(f"documents absents de l'export (supprimés par la migration) : {', '.join(comptes['absents_de_l_export'])}")
    if comptes["conservees"]:
        print(f"unités absentes de l'export, gardées telles quelles : {', '.join(comptes['conservees'])}")
    if comptes["differences"]:
        print(f"{len(comptes['differences'])} champs d'unités changent par rapport au serveur :")
        for uid, cle, avant, apres in comptes["differences"]:
            print(f"  {uid}.{cle} : {avant!r} → {apres!r}")
    else:
        print("aucun champ d'unité ne change par rapport au serveur")


def main(argv=None):
    p = argparse.ArgumentParser(description="Migre les artefacts exportés vers le fichier de données du serveur")
    p.add_argument("export", type=Path)
    p.add_argument("--donnees", type=Path, default=None)
    p.add_argument("--essai", action="store_true", help="valide et affiche les comptes sans rien écrire")
    p.add_argument("--forcer", action="store_true",
                   help="supprime les documents du fichier de données absents de l'export")
    a = p.parse_args(argv)
    donnees = a.donnees or chemin_defaut()
    try:
        if a.essai:
            afficher(_comptes(*_assembler(_lire_export(a.export), lire_donnees(donnees) or {})))
            print("essai : rien n'a été écrit")
            return
        comptes = migrer(a.export, donnees, a.forcer)
    except (ValueError, DonneesIllisibles, OSError) as e:  # OSError comprend TimeoutError (verrou)
        print(f"migration refusée, fichier de données inchangé : {e}", file=sys.stderr)
        sys.exit(1)
    afficher(comptes)
    if comptes["avant_migration"]:
        print("copie avant migration :", comptes["avant_migration"])
    print("→", donnees)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
