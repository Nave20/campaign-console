"""Chaleur des fronts : jauge de 0 à 100 qui monte avec la date en jeu.

Un front porte `chaleur`, `chaleur_date` (date en jeu où `chaleur` a été posée) et `vitesse`. La valeur du moment
se calcule à la lecture ; les opérations écrivent dans le dictionnaire de données `d` sur place, après avoir tout
vérifié : si elles lèvent ValueError (message en français nommant le champ), `d` n'a pas été touché.
"""
from datetime import date

from validation import champs_connus, entier, nombre

VITESSES = ("arret", "lente", "normale", "rapide")
FACTEURS = {"arret": 0, "lente": 0.5, "normale": 1, "rapide": 2}
VITESSE_GROUPE = {"Urgent": "rapide", "Stratégique": "normale", "De fond": "lente", "Joker": "arret"}
REGLAGES_DEFAUT = {"jours_plein": 14, "baisse_decision": 25, "baisse_presage": 12, "pas": 12}
CHAMPS = ("chaleur", "chaleur_date", "vitesse")
STATUTS_AVEC_JAUGE = ("actif", "maitrise")


def reglages(d: dict) -> dict:
    return {**REGLAGES_DEFAUT, **(d.get("reglages_chauffe") or {})}


def a_jauge(front: dict) -> bool:
    return front.get("statut") in STATUTS_AVEC_JAUGE


def actuelle(front: dict, date_jeu: str, regl: dict) -> float:
    v, pose = front.get("chaleur", 0), front.get("chaleur_date", "")
    if front.get("statut") != "actif" or not date_jeu or not pose:
        return v
    jours = max(0, (date.fromisoformat(date_jeu) - date.fromisoformat(pose)).days)
    return round(min(100, v + jours * 100 / regl["jours_plein"] * FACTEURS[front.get("vitesse", "normale")]), 2)


def chaleurs(d: dict) -> dict:
    regl, jour = reglages(d), d.get("date_jeu", "")
    return {fid: actuelle(f, jour, regl) for fid, f in d.get("fronts", {}).items() if a_jauge(f)}


def _actuelle_de(d: dict, fid: str) -> float:
    return actuelle(d["fronts"][fid], d.get("date_jeu", ""), reglages(d))


def _date_de_pose(front: dict, jour: str) -> str:
    # La date de pose ne recule jamais : sinon les jours entre les deux seraient comptés deux fois
    return max(front.get("chaleur_date") or "", jour)


def poser(d: dict, fid: str, valeur: float) -> None:
    front = d["fronts"][fid]
    front["chaleur"] = round(min(100, max(0, valeur)), 2)
    front["chaleur_date"] = _date_de_pose(front, d.get("date_jeu", ""))


def ajouter(d: dict, fid: str, delta: float) -> None:
    poser(d, fid, _actuelle_de(d, fid) + delta)


def figer(d: dict, fid: str) -> None:
    poser(d, fid, _actuelle_de(d, fid))


def regler_front(d: dict, fid: str, champs: dict) -> None:
    champs = champs_connus("chaleur", champs, {"valeur", "delta", "vitesse"})
    front = d.get("fronts", {}).get(fid)
    if front is None:
        raise ValueError(f"front : inconnu ({fid!r})")
    if not a_jauge(front):
        raise ValueError(f"front {fid} : plus de jauge (statut {front.get('statut')})")
    if "valeur" in champs and "delta" in champs:
        raise ValueError("valeur et delta : un seul des deux à la fois")
    if not champs:
        raise ValueError("chaleur : valeur, delta ou vitesse attendu")
    if "valeur" in champs:
        nombre("valeur", champs["valeur"], 0, 100)
    if "delta" in champs:
        nombre("delta", champs["delta"], -100, 100)
    if "vitesse" in champs and champs["vitesse"] not in VITESSES:
        raise ValueError(f"vitesse : une parmi {', '.join(VITESSES)}")
    if "vitesse" in champs:
        figer(d, fid)
        front["vitesse"] = champs["vitesse"]
    if "valeur" in champs:
        poser(d, fid, champs["valeur"])
    elif "delta" in champs:
        ajouter(d, fid, champs["delta"])


def regler_reglages(d: dict, champs: dict) -> None:
    champs = champs_connus("reglages_chauffe", champs, set(REGLAGES_DEFAUT))
    if not champs:
        raise ValueError("reglages_chauffe : au moins un réglage attendu")
    bornes = {"jours_plein": (1, 365), "baisse_decision": (0, 100), "baisse_presage": (0, 100), "pas": (1, 100)}
    propres = {cle: entier(cle, v, *bornes[cle]) for cle, v in champs.items()}
    for fid, front in d.get("fronts", {}).items():
        if a_jauge(front):
            figer(d, fid)
    d["reglages_chauffe"] = {**(d.get("reglages_chauffe") or {}), **propres}


def apres_decision(d: dict, fronts_ids: list) -> None:
    baisse = reglages(d)["baisse_decision"]
    if not baisse:
        return
    for fid in dict.fromkeys(fronts_ids):
        front = d.get("fronts", {}).get(fid)
        if front is not None and a_jauge(front):
            ajouter(d, fid, -baisse)


def reprendre(d: dict, ancien: dict | None, propre: dict) -> dict:
    jour = d.get("date_jeu", "")
    front = dict(propre)
    if ancien is None:
        front.update(chaleur=0, chaleur_date=jour, vitesse=VITESSE_GROUPE.get(propre.get("groupe"), "normale"))
        return front
    for cle in CHAMPS:
        if cle in ancien:
            front[cle] = ancien[cle]
        else:
            front.pop(cle, None)
    avant = ancien.get("presages", [])
    n = sum(1 for i, p in enumerate(propre.get("presages", []))
            if p.get("fait") and not (i < len(avant) and avant[i].get("fait")))
    if propre.get("statut") != ancien.get("statut") or n > 0:
        v = actuelle(ancien, jour, reglages(d))
        if a_jauge(propre):
            v -= n * reglages(d)["baisse_presage"]
        front["chaleur"] = round(min(100, max(0, v)), 2)
        front["chaleur_date"] = _date_de_pose(ancien, jour)
    return front


def completer(d: dict) -> bool:
    jour, change = d.get("date_jeu", ""), False
    for front in d.get("fronts", {}).values():
        if "chaleur" not in front:
            front["chaleur"], change = 0, True
        if "chaleur_date" not in front or (not front["chaleur_date"] and jour):
            front["chaleur_date"], change = jour, True
        if "vitesse" not in front:
            front["vitesse"], change = VITESSE_GROUPE.get(front.get("groupe"), "normale"), True
    return change
