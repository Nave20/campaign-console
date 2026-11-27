"""Coffre du Conseil : réserves (Tass, artefacts, teintes), mouvements, lignes mensuelles et paiements.

Chaque opération vérifie tout avant de modifier `d`. Un mouvement ne se modifie ni ne se supprime jamais ;
les lignes et les paiements n'entament aucun solde (aucune déduction automatique)."""
import copy
import secrets
from datetime import date

from validation import DATE, booleen, champs_connus, entier, texte

RESERVES = ("tass", "artefacts", "teinte")
SENS = ("ajout", "retrait")
SENS_LIGNE = ("entre", "sort")
RYTHMES = ("semaine", "mois", "fois")
MAX_DEPART = 99_999_999
MAX_QUANTITE = 9_999_999
MAX_TEINTES, MAX_LIGNES, MAX_PAIEMENTS = 200, 30, 60


def _coffre(d: dict) -> dict:
    if not d.get("coffre"):
        raise ValueError("coffre : pas encore rempli")
    return d["coffre"]


def _date(cle: str, v) -> str:
    v = texte(cle, v, 10, vide=False)
    try:
        if not DATE.fullmatch(v):
            raise ValueError
        date.fromisoformat(v)
    except ValueError:
        raise ValueError(f"{cle} : date AAAA-MM-JJ attendue") from None
    return v


def _choix(cle: str, v, valeurs: tuple) -> str:
    if v not in valeurs:
        raise ValueError(f"{cle} : {' ou '.join(valeurs)}")
    return v


def _nouvel_id(prefixe: str, existants) -> str:
    while True:
        i = prefixe + "-" + "".join(secrets.choice("abcdefghijklmnopqrstuvwxyz0123456789") for _ in range(6))
        if i not in existants:
            return i


def _valider_teinte(champs: dict, familles: list, teintes: dict, sauf: str = "") -> dict:
    nom = texte("nom", champs.get("nom"), 60, vide=False)
    if any(t["nom"].casefold() == nom.casefold() for k, t in teintes.items() if k != sauf):
        raise ValueError("nom : une teinte porte déjà ce nom")
    famille = champs.get("famille")
    if famille not in familles:
        raise ValueError(f"famille : une de {', '.join(familles)}")
    return {"nom": nom, "famille": famille, "coef": entier("coef", champs.get("coef"), 1, 99),
            "scellee": booleen("scellee", champs.get("scellee"))}


def initialiser(d: dict, doc: dict) -> None:
    if d.get("coffre"):
        raise ValueError("coffre : déjà rempli")
    doc = champs_connus("coffre", doc, {"tass", "artefacts", "familles", "teintes"})
    tass = champs_connus("tass", doc.get("tass"), {"depart", "depart_date"})
    arte = champs_connus("artefacts", doc.get("artefacts"), {"depart"})
    depart_tass = entier("tass.depart", tass.get("depart"), 0, MAX_DEPART)
    depart_date = _date("tass.depart_date", tass.get("depart_date"))
    depart_arte = entier("artefacts.depart", arte.get("depart"), 0, MAX_DEPART)
    familles = doc.get("familles")
    if not isinstance(familles, list) or not 1 <= len(familles) <= 12:
        raise ValueError("familles : 1 à 12 textes")
    familles = [texte("familles", f, 40, vide=False) for f in familles]
    if len(set(familles)) != len(familles):
        raise ValueError("familles : sans doublon")
    liste = doc.get("teintes")
    if not isinstance(liste, list) or len(liste) > MAX_TEINTES:
        raise ValueError(f"teintes : liste de {MAX_TEINTES} au plus")
    teintes: dict = {}
    for t in liste:
        t = champs_connus("teintes", t, {"nom", "famille", "coef", "quantite", "scellee"})
        v = _valider_teinte(t, familles, teintes)
        v["quantite"] = entier("quantite", t.get("quantite"), 0, MAX_QUANTITE)
        teintes[_nouvel_id("t", teintes)] = v
    d["coffre"] = {"tass": {"depart": depart_tass, "depart_date": depart_date, "solde": depart_tass},
                   "artefacts": {"depart": depart_arte, "reste": depart_arte},
                   "familles": familles, "teintes": teintes, "mouvements": [], "lignes": {}, "paiements": {}}


def _preparer_mouvement(d: dict, c: dict, champs: dict) -> dict:
    """Valide un mouvement et le renvoie complet, sans rien modifier."""
    champs = champs_connus("mouvement", champs,
                           {"reserve", "sens", "quantite", "texte", "date", "teinte", "objet", "confie"})
    reserve = _choix("reserve", champs.get("reserve"), RESERVES)
    sens = _choix("sens", champs.get("sens"), SENS)
    quantite = entier("quantite", champs.get("quantite"), 1, MAX_QUANTITE)
    txt = texte("texte", champs.get("texte"), 300, vide=reserve == "artefacts")
    objet = texte("objet", champs.get("objet"), 120, vide=reserve != "artefacts")
    if reserve != "artefacts" and objet:
        raise ValueError("objet : réservé aux artefacts")
    confie = texte("confie", champs.get("confie"), 120)
    if confie and reserve != "artefacts":
        raise ValueError("confie : réservé aux artefacts")
    tid = texte("teinte", champs.get("teinte"), 64)
    if reserve == "teinte":
        if tid not in c["teintes"]:
            raise ValueError("teinte : identifiant inconnu")
    elif tid:
        raise ValueError("teinte : réservé aux mouvements de teinte")
    jour = champs.get("date")
    jour = _date("date", jour) if jour not in (None, "") else (d.get("date_jeu") or "")
    if not jour:
        raise ValueError("date : fixez d'abord la date en jeu, ou donnez une date")
    if reserve == "tass":
        actuel = c["tass"]["solde"]
    elif reserve == "artefacts":
        actuel = c["artefacts"]["reste"]
    else:
        actuel = c["teintes"][tid]["quantite"]
    if sens == "retrait" and quantite > actuel:
        raise ValueError(f"quantite : il ne reste que {actuel}")
    apres = actuel + quantite if sens == "ajout" else actuel - quantite
    return {"id": _nouvel_id("m", {m["id"] for m in c["mouvements"]}), "date": jour, "reserve": reserve,
            "sens": sens, "quantite": quantite, "texte": txt, "teinte": tid, "objet": objet, "confie": confie,
            "apres": apres}


def _appliquer(c: dict, m: dict) -> None:
    if m["reserve"] == "tass":
        c["tass"]["solde"] = m["apres"]
    elif m["reserve"] == "artefacts":
        c["artefacts"]["reste"] = m["apres"]
    else:
        c["teintes"][m["teinte"]]["quantite"] = m["apres"]
    c["mouvements"].append(m)


def ajouter_mouvement(d: dict, champs: dict) -> str:
    c = _coffre(d)
    m = _preparer_mouvement(d, c, champs)
    _appliquer(c, m)
    return m["id"]


def creer_teinte(d: dict, champs: dict) -> str:
    c = _coffre(d)
    champs = champs_connus("teinte", champs, {"nom", "famille", "coef", "scellee", "quantite", "texte"})
    if len(c["teintes"]) >= MAX_TEINTES:
        raise ValueError(f"teintes : {MAX_TEINTES} au plus")
    v = _valider_teinte(champs, c["familles"], c["teintes"])
    quantite = entier("quantite", champs.get("quantite", 0), 0, MAX_QUANTITE)
    travail = copy.deepcopy(c)  # tout est validé sur une copie : rien n'est touché si le mouvement est refusé
    tid = _nouvel_id("t", travail["teintes"])
    travail["teintes"][tid] = {**v, "quantite": 0}
    if quantite > 0:
        _appliquer(travail, _preparer_mouvement(
            d, travail, {"reserve": "teinte", "sens": "ajout", "quantite": quantite,
                         "texte": champs.get("texte"), "teinte": tid}))
    d["coffre"] = travail
    return tid


def modifier_teinte(d: dict, tid: str, champs: dict) -> None:
    c = _coffre(d)
    if tid not in c["teintes"]:
        raise ValueError("teinte : identifiant inconnu")
    champs = champs_connus("teinte", champs, {"nom", "famille", "coef", "scellee"})
    t = c["teintes"][tid]
    c["teintes"][tid] = {**t, **_valider_teinte({**t, **champs}, c["familles"], c["teintes"], sauf=tid)}


def ecrire_ligne(d: dict, lid, champs: dict) -> str:
    c = _coffre(d)
    if lid is not None and lid not in c["lignes"]:
        raise ValueError("ligne : identifiant inconnu")
    champs = champs_connus("ligne", champs, {"nom", "montant", "sens", "active"})
    v = {"nom": texte("nom", champs.get("nom"), 120, vide=False),
         "montant": entier("montant", champs.get("montant"), 1, MAX_QUANTITE),
         "sens": _choix("sens", champs.get("sens"), SENS_LIGNE),
         "active": booleen("active", champs.get("active"))}
    if lid is None:
        if len(c["lignes"]) >= MAX_LIGNES:
            raise ValueError(f"lignes : {MAX_LIGNES} au plus")
        lid = _nouvel_id("l", c["lignes"])
    c["lignes"][lid] = v
    return lid


def supprimer_ligne(d: dict, lid: str) -> None:
    c = _coffre(d)
    if lid not in c["lignes"]:
        raise ValueError("ligne : identifiant inconnu")
    del c["lignes"][lid]


def ecrire_paiement(d: dict, pid, champs: dict) -> str:
    c = _coffre(d)
    if pid is not None and pid not in c["paiements"]:
        raise ValueError("paiement : identifiant inconnu")
    champs = champs_connus("paiement", champs, {"libelle", "montant", "rythme", "jusquau", "clos"})
    v = {"libelle": texte("libelle", champs.get("libelle"), 200, vide=False),
         "montant": entier("montant", champs.get("montant"), 1, MAX_QUANTITE),
         "rythme": _choix("rythme", champs.get("rythme"), RYTHMES),
         "jusquau": _date("jusquau", champs.get("jusquau")),
         "clos": booleen("clos", champs.get("clos"))}
    if pid is None:
        if len(c["paiements"]) >= MAX_PAIEMENTS:
            raise ValueError(f"paiements : {MAX_PAIEMENTS} au plus")
        pid = _nouvel_id("p", c["paiements"])
    c["paiements"][pid] = v
    return pid


def _avance(solde: int, entre: int, sort: int) -> dict:
    """Combien de mois le solde tient, selon les lignes actives (jamais déduites du solde)."""
    net = sort - entre
    if sort == 0:
        return {"mois": None, "etat": "vide" if solde == 0 else None, "cas": "sans_charge"}
    if net <= 0:
        return {"mois": None, "etat": "vide" if solde == 0 else "aise", "cas": "couvert"}
    mois = round(solde / net, 2)
    etat = "vide" if solde == 0 else "aise" if mois >= 6 else "serre" if mois >= 3 else "sec"
    return {"mois": mois, "etat": etat, "cas": "normal"}


def vue(d: dict):
    c = d.get("coffre")
    if not c:
        return None
    actives = [x for x in c["lignes"].values() if x["active"]]
    entre = sum(x["montant"] for x in actives if x["sens"] == "entre")
    sort = sum(x["montant"] for x in actives if x["sens"] == "sort")
    return {**c, "teinte_unites": sum(t["quantite"] for t in c["teintes"].values()),
            "teinte_valeur": sum(t["quantite"] * t["coef"] for t in c["teintes"].values()),
            "mois": {"entre": entre, "sort": sort}, "avance": _avance(c["tass"]["solde"], entre, sort)}
