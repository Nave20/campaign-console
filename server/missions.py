"""Suivi de mission des unités : une mission en cours par unité, ses jets, puis l'historique.

Chaque opération vérifie tout avant de modifier `d`. Le suivi vit dans `d["missions"]`, jamais dans
`d["unites"]` : rien ici ne change un statut. La valeur `reussites` d'un jet est celle que l'utilisateur
a validée ; elle n'est jamais recalculée (ni quand la difficulté change)."""
import secrets

from campagne import valider_date_jeu
from validation import champs_connus, entier, texte

MAX_JETS = 300
MAX_DES = 30


def reussites(des: list, difficulte: int) -> int:
    """1 : -1 ; 10 : +2 ; face >= difficulté : +1 ; sinon 0."""
    total = 0
    for f in des:
        if f == 1:
            total -= 1
        elif f == 10:
            total += 2
        elif f >= difficulte:
            total += 1
    return total


def _nouvel_id(prefixe: str, existants) -> str:
    while True:
        i = prefixe + "-" + "".join(secrets.choice("abcdefghijklmnopqrstuvwxyz0123456789") for _ in range(6))
        if i not in existants:
            return i


def _en_cours(d: dict, uid: str) -> dict:
    m = (d.get("missions") or {}).get(uid)
    if not m or not m.get("en_cours"):
        raise ValueError("mission : aucune mission suivie pour cette unité")
    return m["en_cours"]


def _date_courante(d: dict, cas: str = "du jet") -> str:
    if not d.get("date_jeu"):
        raise ValueError(f"date : indique la date {cas} ou fixe d'abord la date en jeu")
    return d["date_jeu"]


def _champs_mission(champs: dict, requis: bool) -> dict:
    champs = champs_connus("mission", champs, {"titre", "difficulte", "objectif"})
    if requis:
        manquants = {"titre", "difficulte", "objectif"} - set(champs)
        if manquants:
            raise ValueError(f"mission : champ manquant ({', '.join(sorted(manquants))})")
    out: dict = {}
    if "titre" in champs:
        out["titre"] = texte("titre", champs["titre"], 300, vide=False)
    if "difficulte" in champs:
        out["difficulte"] = entier("difficulte", champs["difficulte"], 2, 10)
    if "objectif" in champs:
        out["objectif"] = entier("objectif", champs["objectif"], 1, 99)
    return out


def des_valides(v) -> list:
    if not isinstance(v, list) or len(v) > MAX_DES:
        raise ValueError(f"des : liste de {MAX_DES} faces au plus")
    return [entier("des", f, 1, 10) for f in v]


def _champs_jet(d: dict, champs: dict, complet: bool) -> dict:
    champs = champs_connus("jet", champs, {"date", "par", "des", "reussites", "note"})
    out: dict = {}
    if "date" in champs:
        out["date"] = valider_date_jeu(champs["date"])
    elif complet:
        out["date"] = valider_date_jeu(_date_courante(d))
    if "par" in champs:
        out["par"] = texte("par", champs["par"], 40)
    elif complet:
        out["par"] = ""
    if "des" in champs:
        out["des"] = des_valides(champs["des"])
    elif complet:
        out["des"] = []
    if "reussites" in champs:
        out["reussites"] = entier("reussites", champs["reussites"], -30, 60)
    elif complet:
        raise ValueError("reussites : entier de -30 à 60")
    if "note" in champs:
        out["note"] = texte("note", champs["note"], 200)
    elif complet:
        out["note"] = ""
    return out


def demarrer(d: dict, uid: str, champs: dict) -> None:
    if uid not in (d.get("unites") or {}):
        raise ValueError("unité inconnue")
    m = (d.get("missions") or {}).get(uid)
    if m and m.get("en_cours"):
        raise ValueError("mission : une mission est déjà suivie pour cette unité")
    valeurs = _champs_mission(champs, requis=True)
    debut = valider_date_jeu(_date_courante(d, "de début de la mission"))
    entree = {"titre": valeurs["titre"], "difficulte": valeurs["difficulte"], "objectif": valeurs["objectif"],
              "debut": debut, "jets": []}
    m = d.setdefault("missions", {}).setdefault(uid, {"en_cours": None, "historique": []})
    m["en_cours"] = entree


def regler(d: dict, uid: str, champs: dict) -> None:
    en_cours = _en_cours(d, uid)
    en_cours.update(_champs_mission(champs, requis=False))


def ajouter_jet(d: dict, uid: str, champs: dict) -> str:
    en_cours = _en_cours(d, uid)
    if len(en_cours["jets"]) >= MAX_JETS:
        raise ValueError(f"jets : {MAX_JETS} au plus par mission")
    valeurs = _champs_jet(d, champs, complet=True)
    jid = _nouvel_id("j", {j["id"] for j in en_cours["jets"]})
    en_cours["jets"].append({"id": jid, **valeurs})
    return jid


def _trouver_jet(en_cours: dict, jid: str) -> dict:
    for j in en_cours["jets"]:
        if j["id"] == jid:
            return j
    raise ValueError("jet inconnu")


def modifier_jet(d: dict, uid: str, jid: str, champs: dict) -> None:
    en_cours = _en_cours(d, uid)
    j = _trouver_jet(en_cours, jid)
    j.update(_champs_jet(d, champs, complet=False))


def supprimer_jet(d: dict, uid: str, jid: str) -> None:
    en_cours = _en_cours(d, uid)
    en_cours["jets"].remove(_trouver_jet(en_cours, jid))


def terminer(d: dict, uid: str) -> None:
    en_cours = _en_cours(d, uid)
    fin = valider_date_jeu(_date_courante(d, "de fin de la mission"))
    total = sum(j["reussites"] for j in en_cours["jets"])
    m = d["missions"][uid]
    m["historique"].append({**en_cours, "fin": fin, "total": total})
    m["en_cours"] = None


def oublier(d: dict, uid: str) -> None:
    (d.get("missions") or {}).pop(uid, None)


def resume_pour_mcp(d: dict) -> dict:
    return {uid: {"en_cours": m.get("en_cours"),
                  "historique": [{"titre": h["titre"], "total": h["total"], "objectif": h["objectif"], "fin": h["fin"]}
                                 for h in m.get("historique", [])]}
            for uid, m in (d.get("missions") or {}).items()}
