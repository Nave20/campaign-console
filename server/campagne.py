"""Validateurs des collections de campagne : fronts, décisions, directions, crises, journal.

Chaque validateur renvoie une copie propre ou lève ValueError (message en français nommant le champ).
"""
import re
from datetime import date

from chaleur import VITESSE_GROUPE, VITESSES
from validation import DATE, ID_UNITE, booleen, champs_connus, entier, nombre, texte

DATE_MIN = "2019-04-01"
DATE_MAX = "2020-04-30"

GROUPES_FRONT = ("Urgent", "Stratégique", "De fond", "Joker")
STATUTS_FRONT = ("actif", "maitrise", "resolu", "perdu")
GROUPES_DIRECTION = ("Traditions", "Technocratie", "Vampires", "Autres")
TENDANCES = ("repli", "division", "avancee", "neutre", "offensive", "observation", "infiltration", "opportunisme")

PREVU = re.compile(r"\d{4}-\d{2}(-\d{2})?")
MAX_ORDRE = 99999


def _liste(cle: str, v, maxi: int):
    v = [] if v is None else v
    if not isinstance(v, list) or len(v) > maxi:
        raise ValueError(f"{cle} : liste de {maxi} éléments au plus")
    return v


def _textes(cle: str, v, maxi: int, maxi_texte: int) -> list:
    return [texte(f"{cle}[{i}]", t, maxi_texte, vide=False) for i, t in enumerate(_liste(cle, v, maxi))]


def _choix(cle: str, v, valeurs: tuple) -> str:
    if v not in valeurs:
        raise ValueError(f"{cle} : valeur parmi {', '.join(valeurs)}")
    return v


def _date_iso(cle: str, v, vide: bool = False) -> str:
    v = texte(cle, v, 10)
    if not v and vide:
        return v
    try:
        if not DATE.fullmatch(v):
            raise ValueError
        date.fromisoformat(v)
    except ValueError:
        raise ValueError(f"{cle} : date AAAA-MM-JJ valide") from None
    return v


def valider_date_jeu(v) -> str:
    v = _date_iso("date", v)
    if not DATE_MIN <= v <= DATE_MAX:
        raise ValueError(f"date : entre {DATE_MIN} et {DATE_MAX}")
    return v


def _id_front(cle: str, v, fronts: set, vide: bool = False) -> str:
    v = texte(cle, v, 64)
    if not v and vide:
        return v
    if not ID_UNITE.fullmatch(v):
        raise ValueError(f"{cle} : identifiant de front invalide")
    if v not in fronts:
        raise ValueError(f"{cle} : front inconnu ({v})")
    return v


def _presage(cle: str, p) -> dict:
    p = champs_connus(cle, p, {"t", "prevu", "fait", "bloque", "fin", "date"})
    prevu = texte(f"{cle}.prevu", p.get("prevu"), 10)
    if prevu and not PREVU.fullmatch(prevu):
        raise ValueError(f"{cle}.prevu : vide, AAAA-MM ou AAAA-MM-JJ")
    if prevu:
        _date_iso(f"{cle}.prevu", prevu if len(prevu) == 10 else prevu + "-01")
    return {
        "t": texte(f"{cle}.t", p.get("t"), 300, vide=False),
        "prevu": prevu,
        "fait": booleen(f"{cle}.fait", p.get("fait", False)),
        "bloque": booleen(f"{cle}.bloque", p.get("bloque", False)),
        "fin": booleen(f"{cle}.fin", p.get("fin", False)),
        "date": _date_iso(f"{cle}.date", p.get("date"), vide=True),
    }


def valider_front(doc: dict) -> dict:
    doc = champs_connus("front", doc, {"titre", "code", "groupe", "statut", "ordre", "resume", "echec",
                                       "missions", "voies", "presages", "chaleur", "chaleur_date", "vitesse"})
    groupe = _choix("groupe", doc.get("groupe"), GROUPES_FRONT)
    return {
        "titre": texte("titre", doc.get("titre"), 160, vide=False),
        "code": texte("code", doc.get("code"), 8),
        "groupe": groupe,
        "chaleur": nombre("chaleur", doc.get("chaleur", 0), 0, 100),
        "chaleur_date": _date_iso("chaleur_date", doc.get("chaleur_date", ""), vide=True),
        "vitesse": _choix("vitesse", doc.get("vitesse", VITESSE_GROUPE[groupe]), VITESSES),
        "statut": _choix("statut", doc.get("statut"), STATUTS_FRONT),
        "ordre": nombre("ordre", doc.get("ordre", 0), 0, MAX_ORDRE),
        "resume": texte("resume", doc.get("resume"), 3000),
        "echec": texte("echec", doc.get("echec"), 3000),
        "missions": _textes("missions", doc.get("missions"), 30, 300),
        "voies": _textes("voies", doc.get("voies"), 30, 300),
        "presages": [_presage(f"presages[{i}]", p) for i, p in enumerate(_liste("presages", doc.get("presages"), 30))],
    }


def valider_decision(doc: dict, fronts: set) -> dict:
    doc = champs_connus("décision", doc, {"date", "titre", "detail", "analyse", "fronts", "cree", "modifie"})
    propre = {
        "date": valider_date_jeu(doc.get("date")),
        "titre": texte("titre", doc.get("titre"), 160, vide=False),
        "detail": texte("detail", doc.get("detail"), 3000),
        "analyse": texte("analyse", doc.get("analyse"), 6000),
        "fronts": [_id_front(f"fronts[{i}]", f, fronts) for i, f in enumerate(_liste("fronts", doc.get("fronts"), 20))],
    }
    for cle in ("cree", "modifie"):
        if doc.get(cle) is not None:
            propre[cle] = texte(cle, doc[cle], 40)
    return propre


def valider_direction(doc: dict) -> dict:
    doc = champs_connus("direction", doc, {"nom", "groupe", "tendance", "attitude", "representant", "levier",
                                           "signes", "resume", "notes", "ordre"})
    return {
        "nom": texte("nom", doc.get("nom"), 120, vide=False),
        "groupe": _choix("groupe", doc.get("groupe"), GROUPES_DIRECTION),
        "tendance": _choix("tendance", doc.get("tendance"), TENDANCES),
        "attitude": entier("attitude", doc.get("attitude", 0), -2, 2),
        "representant": texte("representant", doc.get("representant"), 1000),
        "levier": texte("levier", doc.get("levier"), 1000),
        "signes": texte("signes", doc.get("signes"), 1000),
        "resume": texte("resume", doc.get("resume"), 3000),
        "notes": texte("notes", doc.get("notes"), 3000),
        "ordre": entier("ordre", doc.get("ordre", 0), 0, MAX_ORDRE),
    }


def _menace(cle: str, m, fronts: set) -> dict:
    m = champs_connus(cle, m, {"t", "front", "force"})
    return {
        "t": texte(f"{cle}.t", m.get("t"), 300, vide=False),
        "front": _id_front(f"{cle}.front", m.get("front"), fronts, vide=True),
        "force": entier(f"{cle}.force", m.get("force"), 1, 4),
    }


def valider_crise(doc: dict, fronts: set) -> dict:
    doc = champs_connus("crise", doc, {"titre", "date", "resume", "ordre", "menaces"})
    return {
        "titre": texte("titre", doc.get("titre"), 160, vide=False),
        "date": valider_date_jeu(doc.get("date")),
        "resume": texte("resume", doc.get("resume"), 3000),
        "ordre": entier("ordre", doc.get("ordre", 0), 0, MAX_ORDRE),
        "menaces": [_menace(f"menaces[{i}]", m, fronts) for i, m in enumerate(_liste("menaces", doc.get("menaces"), 20))],
    }


def valider_journal(doc: dict) -> dict:
    doc = champs_connus("journal", doc, {"seq", "quand", "date_jeu", "texte"})
    date_jeu = texte("date_jeu", doc.get("date_jeu"), 10)
    return {
        "seq": entier("seq", doc.get("seq"), 0, 2**53),
        "quand": texte("quand", doc.get("quand"), 40, vide=False),
        "date_jeu": valider_date_jeu(date_jeu) if date_jeu else "",
        "texte": texte("texte", doc.get("texte"), 600, vide=False),
    }


def valider_dernier(doc: dict | None) -> dict | None:
    if doc is None:
        return None
    doc = champs_connus("dernier", doc, {"date", "front", "texte"})
    front = texte("front", doc.get("front"), 64)
    if front and not ID_UNITE.fullmatch(front):
        raise ValueError("front : identifiant invalide")
    return {"date": valider_date_jeu(doc.get("date")), "front": front, "texte": texte("texte", doc.get("texte"), 300)}
