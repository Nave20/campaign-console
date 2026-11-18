"""Validateurs de base partagés par le serveur et les collections de campagne."""
import math
import re

ID_UNITE = re.compile(r"[A-Za-z0-9_-]{1,64}")
DATE = re.compile(r"\d{4}-\d{2}-\d{2}")


def verifier_id(uid) -> str:
    uid = str(uid).strip()
    if not ID_UNITE.fullmatch(uid):
        raise ValueError("identifiant d'unité invalide (lettres, chiffres, _ et -, 64 caractères au plus)")
    return uid


def entier(cle: str, v, mini: int, maxi: int) -> int:
    if isinstance(v, float) and not math.isfinite(v):
        raise ValueError(f"{cle} : entier de {mini} à {maxi}")
    if isinstance(v, bool) or not isinstance(v, (int, float)) or int(v) != v or not mini <= v <= maxi:
        raise ValueError(f"{cle} : entier de {mini} à {maxi}")
    return int(v)


def texte(cle: str, v, maxi: int, vide: bool = True) -> str:
    v = "" if v is None else v
    if not isinstance(v, str) or len(v.strip()) > maxi or (not vide and not v.strip()):
        raise ValueError(f"{cle} : texte de {maxi} caractères au plus" + ("" if vide else ", non vide"))
    return v.strip()


def booleen(cle: str, v) -> bool:
    if not isinstance(v, bool):
        raise ValueError(f"{cle} : vrai ou faux")
    return v


def champs_connus(cle: str, objet, autorises: set) -> dict:
    if not isinstance(objet, dict):
        raise ValueError(f"{cle} : objet attendu")
    inconnus = set(objet) - autorises
    if inconnus:
        raise ValueError(f"{cle} : champ inconnu ({', '.join(sorted(inconnus))})")
    return objet


def nombre(cle: str, v, mini: float, maxi: float) -> float | int:
    """Nombre (entier ou décimal) compris entre mini et maxi."""
    if isinstance(v, bool) or not isinstance(v, (int, float)) or not mini <= v <= maxi:
        raise ValueError(f"{cle} : nombre de {mini} à {maxi}")
    return v
