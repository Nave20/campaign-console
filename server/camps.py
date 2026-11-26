"""Camp d'un arrondissement : le groupe de faction qui tient le plus de ses quatre quartiers.

Un camp est la valeur `groupe` d'une faction de la carte. Le groupe "Autres", un groupe vide, une faction inconnue
et un contrôle vide ne comptent pour aucun camp. Un quartier absent des données, ou sans `controle`, prend le
`controle` de son arrondissement. Le résultat se calcule à la lecture et n'est jamais écrit dans les données.
"""
from collections import Counter

AUTRES = "Autres"
ARRONDISSEMENTS = range(1, 21)


def codes_quartiers(n: int) -> range:
    return range(4 * (n - 1) + 1, 4 * n + 1)


def camp_de(carte: dict, controle: str) -> str:
    groupe = ((carte.get("factions") or {}).get(controle) or {}).get("groupe") or ""
    return "" if groupe == AUTRES else groupe


def _decision(carte: dict, n: int) -> dict:
    arr = (carte.get("arrondissements") or {}).get(str(n)) or {}
    quartiers = carte.get("quartiers") or {}
    compte = Counter()
    for code in codes_quartiers(n):
        controle = (quartiers.get(str(code)) or {}).get("controle") or arr.get("controle") or ""
        camp = camp_de(carte, controle)
        if camp:
            compte[camp] += 1
    if not compte:
        return {"camp": None, "egalite": [], "tranche": False}
    maxi = max(compte.values())
    tete = sorted(c for c, v in compte.items() if v == maxi)
    if len(tete) == 1:
        return {"camp": tete[0], "egalite": [], "tranche": False}
    choix = arr.get("camp")
    if choix in tete:
        return {"camp": choix, "egalite": tete, "tranche": True}
    return {"camp": None, "egalite": tete, "tranche": False}


def camps(carte: dict) -> dict[str, dict]:
    return {str(n): _decision(carte, n) for n in ARRONDISSEMENTS}
