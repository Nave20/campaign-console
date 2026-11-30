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


def egalite(carte: dict, n: int) -> tuple[str, ...]:
    """Camps à égalité en tête dans l'arrondissement n, sans tenir compte du choix du MJ ; () sans égalité."""
    compte = Counter()
    arr = (carte.get("arrondissements") or {}).get(str(n)) or {}
    quartiers = carte.get("quartiers") or {}
    for code in codes_quartiers(n):
        camp = camp_de(carte, (quartiers.get(str(code)) or {}).get("controle") or arr.get("controle") or "")
        if camp:
            compte[camp] += 1
    if not compte:
        return ()
    maxi = max(compte.values())
    tete = tuple(sorted(c for c, v in compte.items() if v == maxi))
    return tete if len(tete) > 1 else ()


def purger_choix(avant: dict, apres: dict) -> None:
    """Le choix du MJ (`camp` d'un arrondissement) ne vaut que pour l'égalité qu'il a tranchée : si cette écriture
    change l'égalité de l'arrondissement (elle disparaît, apparaît ou change de camps), le choix est effacé et
    toute égalité qui suit redevient à trancher. Modifie les arrondissements de `apres`."""
    arrs = apres.get("arrondissements") or {}
    for n in ARRONDISSEMENTS:
        a = arrs.get(str(n))
        if not isinstance(a, dict) or not a.get("camp"):
            continue
        if egalite(avant, n) != egalite(apres, n):
            arrs[str(n)] = {k: v for k, v in a.items() if k != "camp"}


def camps(carte: dict) -> dict[str, dict]:
    return {str(n): _decision(carte, n) for n in ARRONDISSEMENTS}
