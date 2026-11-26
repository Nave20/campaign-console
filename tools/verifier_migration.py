"""
Vérification de la migration : compare l'export des artefacts au fichier de données, document par document, champ par
champ, sans passer par le code de migration (seuls lire_collection et _rejouer sont repris, pour lire l'export et
rejouer l'ancienne file d'attente).

    python tools/verifier_migration.py <export> [--donnees CHEMIN] [--avant CHEMIN]

--avant : le fichier de données d'avant la migration (sauvegardes/avant-migration-….json). Sa file d'attente
`en_attente` est rejouée sur la réserve exportée (ces champs diffèrent légitimement de l'export) et ses unités absentes
de l'export, conservées par la migration, doivent exister à l'identique.
Code de sortie : 0 si aucune différence, 1 sinon. Bibliothèque standard seulement.
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
import chaleur  # noqa: E402
from control_room_server import DonneesIllisibles, chemin_defaut, lire_donnees  # noqa: E402
from migrer_artefacts import CAMPAGNE, PARIS, _rejouer, lire_collection  # noqa: E402

AJOUTES_PAR_LE_SERVEUR = ("insigne", "repere", "residence")
ABSENT = object()


def _court(v, maxi: int = 60) -> str:
    t = "(absent)" if v is ABSENT else repr(v)
    return t if len(t) <= maxi else t[:maxi - 1] + "…"


def _vide(v) -> bool:
    """Valeur par défaut du serveur pour un champ que l'export ne portait pas."""
    return v is None or v is False or v == ""


def _comparer_valeurs(chemin: str, exp, srv, sortie: list, doc: str):
    if isinstance(exp, dict) and isinstance(srv, dict):
        for cle in sorted(set(exp) | set(srv), key=str):
            e, s = exp.get(cle, ABSENT), srv.get(cle, ABSENT)
            sous = f"{chemin}.{cle}" if chemin else str(cle)
            if e is ABSENT and _vide(s) or s is ABSENT and _vide(e):
                continue  # défaut ajouté par le serveur (présages, textes vides…)
            _comparer_valeurs(sous, e, s, sortie, doc)
        return
    if isinstance(exp, list) and isinstance(srv, list):
        for i in range(max(len(exp), len(srv))):
            _comparer_valeurs(f"{chemin}[{i}]", exp[i] if i < len(exp) else ABSENT,
                              srv[i] if i < len(srv) else ABSENT, sortie, doc)
        return
    if exp is ABSENT or srv is ABSENT:
        egal = False
    elif exp is None or exp == "":
        egal = srv is None or srv == ""  # None et "" sont la même chose pour un champ texte
    elif isinstance(exp, bool) or isinstance(srv, bool):
        egal = isinstance(exp, bool) and isinstance(srv, bool) and exp == srv
    elif isinstance(exp, str) and isinstance(srv, str) and chemin.rsplit(".", 1)[-1] == "couleur":
        egal = exp.lower() == srv.lower()  # le serveur range les couleurs en minuscules
    else:
        egal = type(exp) is type(srv) and exp == srv or (isinstance(exp, (int, float)) and isinstance(srv, (int, float))
                                                          and exp == srv)
    if not egal:
        sortie.append(f"{doc} : {chemin} : export={_court(exp)}, serveur={_court(srv)}")


def _collection(nom: str, attendus: dict, presents, sortie: list, ignorer=()) -> int:
    """Compare { id: document } attendus à ceux du serveur ; renvoie le nombre de documents attendus."""
    presents = presents if isinstance(presents, dict) else {}
    for did in sorted(attendus, key=str):
        if did not in presents:
            sortie.append(f"{nom}/{did} : absent du serveur")
            continue
        exp = {k: v for k, v in attendus[did].items() if k not in ignorer}
        srv = {k: v for k, v in presents[did].items() if k not in ignorer} if isinstance(presents[did], dict) \
            else presents[did]
        _comparer_valeurs("", exp, srv, sortie, f"{nom}/{did}")
    for did in sorted(set(presents) - set(attendus), key=str):
        sortie.append(f"{nom}/{did} : en trop sur le serveur")
    return len(attendus)


def _cle_numerique(cle) -> str:
    cle = str(cle)
    return str(int(cle)) if cle.isdigit() else cle


def _par_cle(docs: dict, champ: str, prefixe: str) -> dict:
    """Arrondissements (champ n, a7) et quartiers (champ code, q27) : clé du serveur → document sans ce champ."""
    resultat = {}
    for did, doc in docs.items():
        doc = dict(doc)
        cle = doc.pop(champ, None)
        resultat[_cle_numerique(cle if cle is not None else did.removeprefix(prefixe))] = doc
    return resultat


def _comparer(export: Path, donnees: dict, avant: dict | None) -> tuple[list, int]:
    export = Path(export)
    sortie, n = [], 0
    campagne = lambda nom: lire_collection(export, CAMPAGNE, nom)  # noqa: E731
    paris = lambda nom: lire_collection(export, PARIS, nom)  # noqa: E731

    reserve = campagne("reserve")
    conservees = {}
    if avant is not None:
        if not isinstance(avant, dict):
            raise ValueError("avant : objet attendu")
        if not isinstance(avant.get("unites", {}), dict):
            raise ValueError("avant : unites : objet attendu")
        for uid, u in (avant.get("unites") or {}).items():
            if not isinstance(u, dict):
                raise ValueError(f"avant : unité {uid} : objet attendu")
        reserve = _rejouer(reserve, avant.get("en_attente"))
        anciennes = avant.get("unites") or {}
        conservees = {uid: u for uid, u in anciennes.items() if uid not in reserve}
        # les champs propres au serveur sont repris de l'ancien fichier : la migration doit les avoir gardés
        reserve = {uid: {**u, **{k: anciennes[uid][k] for k in AJOUTES_PAR_LE_SERVEUR if k in anciennes[uid]}}
                   if uid in anciennes else u for uid, u in reserve.items()}
    attendues = {**reserve, **conservees}
    presentes = donnees.get("unites")
    if isinstance(presentes, dict):
        # un champ propre au serveur que l'ancien fichier n'avait pas (insigne attribué à la migration) est toléré
        presentes = {uid: {k: v for k, v in u.items() if k not in AJOUTES_PAR_LE_SERVEUR or k in attendues[uid]}
                     if uid in attendues and isinstance(u, dict) else u for uid, u in presentes.items()}
    n += _collection("unites", attendues, presentes, sortie)

    for nom_serveur, nom_export in (("fronts", "fronts"), ("decisions", "decisions"), ("directions", "directions"),
                                    ("crises", "crises"), ("journal", "journal_pont")):
        # la chaleur d'un front est tenue par le serveur : l'export ne la porte pas
        ignorer = chaleur.CHAMPS if nom_serveur == "fronts" else ()
        n += _collection(nom_serveur, campagne(nom_export), donnees.get(nom_serveur), sortie, ignorer)

    etat = campagne("etat")
    for did in sorted(set(etat) - {"global"}):
        sortie.append(f"etat/{did} : document inconnu de la migration")
    if "global" in etat:
        n += 1
        g = etat["global"]
        _comparer_valeurs("date", g.get("date", ABSENT), donnees.get("date_jeu", ABSENT), sortie, "etat/global")
        _comparer_valeurs("dernier", g.get("dernier", ABSENT), donnees.get("dernier", ABSENT), sortie, "etat/global")

    carte = donnees.get("carte") or {}
    lieux = {}
    for lid, lieu in paris("lieux").items():
        lieu = dict(lieu)
        if "description" in lieu:
            lieu["texte"] = lieu.pop("description")
        lieux[lid] = lieu
    n += _collection("lieux", lieux, carte.get("lieux"), sortie)
    n += _collection("factions", paris("factions"), carte.get("factions"), sortie)
    n += _collection("arrondissements", _par_cle(paris("arrondissements"), "n", "a"), carte.get("arrondissements"), sortie)
    n += _collection("quartiers", _par_cle(paris("quartiers"), "code", "q"), carte.get("quartiers"), sortie)
    return sortie, n


def comparer(export: Path, donnees: dict, avant: dict | None = None) -> list[str]:
    """Les différences lisibles entre l'export et les données, une par ligne ; [] si tout concorde."""
    return _comparer(export, donnees, avant)[0]


def main(argv=None):
    p = argparse.ArgumentParser(description="Compare l'export des artefacts au fichier de données migré")
    p.add_argument("export", type=Path)
    p.add_argument("--donnees", type=Path, default=None)
    p.add_argument("--avant", type=Path, default=None, help="fichier de données d'avant la migration")
    a = p.parse_args(argv)
    try:
        donnees = lire_donnees(a.donnees or chemin_defaut()) or {}
        avant = json.loads(a.avant.read_text(encoding="utf-8")) if a.avant else None
        diffs, n = _comparer(a.export, donnees, avant)
    except (ValueError, DonneesIllisibles, OSError) as e:
        print(f"vérification impossible : {e}", file=sys.stderr)
        sys.exit(2)
    if not diffs:
        print(f"Aucune différence ({n} documents comparés)")
        return
    print(f"{len(diffs)} différences ({n} documents comparés) :")
    for ligne in diffs:
        print(" ", ligne)
    sys.exit(1)


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
