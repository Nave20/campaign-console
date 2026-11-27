"""Remplit le coffre du Conseil à partir d'un fichier JSON, une seule fois.

    python tools/remplir_coffre.py coffre.json                 aperçu, rien n'est écrit
    python tools/remplir_coffre.py coffre.json --ecrire        sauvegarde les données puis écrit
    python tools/remplir_coffre.py coffre.json --donnees data.json   autre fichier de données

Le fichier a la forme {"depart": <départ du coffre>, "mouvements": [...], "lignes": [...], "paiements": [...]}.
Un mouvement de teinte désigne sa teinte par son nom ("teinte": "Nom de la teinte").
Tout est rejoué d'abord sur une copie en mémoire : une erreur arrête avant la moindre écriture.
Codes de sortie : 0 réussi, 1 erreur dans le fichier, 2 coffre déjà rempli.
"""
import argparse
import copy
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import coffre  # noqa: E402
from control_room_server import DonneesIllisibles, Magasin, chemin_defaut, lire_donnees, sauvegarder  # noqa: E402


def rejouer(doc: dict, d: dict) -> dict:
    """Applique le fichier `doc` au dictionnaire de données `d` (modifié sur place) et le renvoie."""
    if not isinstance(doc, dict):
        raise ValueError("le fichier doit contenir un objet JSON")
    inconnus = set(doc) - {"depart", "mouvements", "lignes", "paiements"}
    if inconnus:
        raise ValueError(f"champs inconnus dans le fichier : {', '.join(sorted(inconnus))}")
    coffre.initialiser(d, doc.get("depart"))
    for i, m in enumerate(doc.get("mouvements") or [], 1):
        try:
            m = dict(m)
            if m.get("reserve") == "teinte":
                nom = m.get("teinte")
                ids = [k for k, t in d["coffre"]["teintes"].items() if t["nom"] == nom]
                if not ids:
                    raise ValueError(f"teinte inconnue : {nom}")
                m["teinte"] = ids[0]
            coffre.ajouter_mouvement(d, m)
        except (ValueError, TypeError) as e:
            raise ValueError(f"mouvement {i} : {e}") from None
    for i, ligne in enumerate(doc.get("lignes") or [], 1):
        try:
            coffre.ecrire_ligne(d, None, ligne)
        except (ValueError, TypeError) as e:
            raise ValueError(f"ligne {i} : {e}") from None
    for i, paiement in enumerate(doc.get("paiements") or [], 1):
        try:
            coffre.ecrire_paiement(d, None, paiement)
        except (ValueError, TypeError) as e:
            raise ValueError(f"paiement {i} : {e}") from None
    return d


def apercu(d: dict) -> None:
    v = coffre.vue(d)
    nom = {k: t["nom"] for k, t in v["teintes"].items()}
    print(f"Solde de tass : {v['tass']['solde']}")
    print(f"Reste d'artefacts : {v['artefacts']['reste']}")
    print(f"Teintes : {len(v['teintes'])}, {v['teinte_unites']} unités, valeur {v['teinte_valeur']}")
    print(f"\nMouvements ({len(v['mouvements'])})")
    for m in v["mouvements"]:
        cible = nom.get(m["teinte"]) or m["objet"] or ""
        print(f"  {m['date']}  {m['reserve']:<9} {m['sens']:<7} {m['quantite']:>8}  -> {m['apres']:>8}  "
              f"{(cible + ' ' + m['texte']).strip()}")
    print(f"\nLignes du mois ({len(v['lignes'])})")
    for x in v["lignes"].values():
        print(f"  {x['sens']:<5} {x['montant']:>8}  {x['nom']}{'' if x['active'] else ' (inactive)'}")
    print(f"\nPaiements ({len(v['paiements'])})")
    for p in v["paiements"].values():
        print(f"  {p['montant']:>8} par {p['rythme']}, jusqu'au {p['jusquau']}{' (clos)' if p['clos'] else ''}  {p['libelle']}")


def main(argv=None) -> int:
    p = argparse.ArgumentParser(description="Remplit le coffre du Conseil depuis un fichier JSON.")
    p.add_argument("fichier", help="fichier de départ, mouvements, lignes et paiements")
    p.add_argument("--donnees", help="fichier de données (par défaut, celui de l'application)")
    p.add_argument("--ecrire", action="store_true", help="écrit pour de bon (sinon, simple aperçu)")
    a = p.parse_args(argv)
    chemin = Path(a.donnees) if a.donnees else chemin_defaut()
    try:
        doc = json.loads(Path(a.fichier).read_text(encoding="utf-8"))
        # Aperçu sur une copie en mémoire : rien n'est écrit, et le magasin n'est même pas ouvert
        d = lire_donnees(chemin) or {}
        if d.get("coffre"):
            print("Le coffre est déjà rempli : rien n'est écrit.")
            return 2
        apercu(rejouer(doc, copy.deepcopy(d)))
    except (OSError, ValueError, TypeError, DonneesIllisibles) as e:
        print(f"Erreur : {e}\nRien n'est écrit.")
        return 1
    if not a.ecrire:
        print("\nAperçu seulement : ajoutez --ecrire pour écrire dans les données.")
        return 0
    try:
        sauvegarder(chemin)
        magasin = Magasin(chemin)
        with magasin._verrouille():
            d = magasin._lire()
            if d.get("coffre"):
                print("Le coffre est déjà rempli : rien n'est écrit.")
                return 2
            rejouer(doc, d)
            d["version"] += 1
            magasin._ecrire(d)
    except (OSError, ValueError, TypeError, DonneesIllisibles) as e:
        print(f"Erreur : {e}\nRien n'est écrit.")
        return 1
    print(f"\nCoffre écrit dans {chemin}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
