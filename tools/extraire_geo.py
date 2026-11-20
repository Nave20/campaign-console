"""
Extrait les tracés de Paris (géographie publique) de la page « Paris occulte » vers un JSON.

    python tools/extraire_geo.py <page.html> <sortie.json>

Lit la ligne `const GEO = {...};` et n'écrit que les clés W, H, lon0, lat1, k, s, seine, arr (d, nom) et
qu (d, nom, ar, cx, cy). Rien d'autre de la page (lieux, factions…) n'est copié.
Code de sortie 1 et message « GEO introuvable » si la constante manque. Bibliothèque standard seulement.
"""
import json
import re
import sys
from pathlib import Path

MOTIF = re.compile(r"const\s+GEO\s*=\s*(\{.*?\})\s*;", re.S)
CLES = ("W", "H", "lon0", "lat1", "k", "s", "seine")
CHAMPS_ARR = ("d", "nom")
CHAMPS_QU = ("d", "nom", "ar", "cx", "cy")


def extraire(html: str) -> dict:
    m = MOTIF.search(html)
    if not m:
        raise ValueError("GEO introuvable")
    try:
        geo = json.loads(m.group(1))
    except json.JSONDecodeError as e:
        raise ValueError(f"GEO introuvable : {e}") from e
    sortie = {c: geo[c] for c in CLES if c in geo}
    sortie["arr"] = {n: {c: a[c] for c in CHAMPS_ARR if c in a} for n, a in geo.get("arr", {}).items()}
    sortie["qu"] = {n: {c: q[c] for c in CHAMPS_QU if c in q} for n, q in geo.get("qu", {}).items()}
    return sortie


def main(argv=None) -> int:
    args = sys.argv[1:] if argv is None else argv
    if len(args) != 2:
        print("usage : python tools/extraire_geo.py <page.html> <sortie.json>", file=sys.stderr)
        return 2
    try:
        sortie = extraire(Path(args[0]).read_text(encoding="utf-8"))
    except ValueError as e:
        print(e, file=sys.stderr)
        return 1
    Path(args[1]).write_text(json.dumps(sortie, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"{len(sortie['arr'])} arrondissements, {len(sortie['qu'])} quartiers")
    return 0


if __name__ == "__main__":
    sys.exit(main())
