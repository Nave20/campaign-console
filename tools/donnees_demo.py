"""Écrit un fichier de données de démonstration, entièrement inventé, pour essayer l'application.

    python tools/donnees_demo.py demo.json
    python server/control_room_server.py http --port 30011 --donnees demo.json

Rien ici ne vient d'une vraie campagne : noms, fronts, décisions et territoires sont fabriqués.
Le tirage est fixe (graine), donc le fichier est le même à chaque fois.
"""
import json
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "server"))
import coffre  # noqa: E402

DATE = "2019-05-12"
QUAND = "2026-01-01T12:00:00.000Z"

FACTIONS = {  # id : (nom, couleur, groupe)
    "aube": ("Cercle de l'Aube", "#8a72f0", "Mages"),
    "sextant": ("Loge du Sextant", "#a58bff", "Mages"),
    "vesper": ("Maison Vesper", "#d0405a", "Vampires"),
    "braise": ("Les Braises", "#e0607a", "Vampires"),
    "canal": ("Meute du Canal", "#35b070", "Garous"),
    "halde": ("Consortium Halde", "#b9c1cc", "Technocratie"),
    "dispute": ("Zone disputée", "#7f7f86", "Autres"),
}
# Qui tient chaque arrondissement (1 à 20).
CONTROLES = ["vesper", "vesper", "aube", "aube", "sextant", "sextant", "halde", "halde", "vesper", "aube",
             "aube", "canal", "halde", "braise", "halde", "canal", "braise", "aube", "sextant", "canal"]
# Quelques quartiers tenus par un autre camp que leur arrondissement : (code, faction).
QUARTIERS = [(33, "aube"), (34, "aube"), (49, "braise"), (50, "braise"), (5, "halde"), (41, "dispute"),
             (69, "vesper"), (77, "aube"), (14, "sextant")]

LIEUX = [  # id, nom, type, faction, lon, lat, arrondissement, révélé aux joueurs
    ("observatoire", "Observatoire des Brumes", "siege", "aube", 2.3365, 48.8365, 14, True),
    ("serre", "Serre du Sextant", "node", "sextant", 2.3592, 48.8440, 5, True),
    ("hotel-vesper", "Hôtel Vesper", "refuge", "vesper", 2.3310, 48.8650, 1, True),
    ("quai-braise", "Entrepôt des Braises", "refuge", "braise", 2.3440, 48.8860, 18, False),
    ("ecluse", "Écluse aux Loups", "porte", "canal", 2.3700, 48.8720, 10, True),
    ("tour-halde", "Tour Halde", "usine", "halde", 2.2900, 48.8420, 15, True),
    ("passage", "Passage des Lanternes", "acces", "dispute", 2.3420, 48.8710, 9, True),
    ("fontaine", "Fontaine muette", "node", "aube", 2.3622, 48.8590, 4, False),
    ("depot", "Dépôt de la petite ceinture", "evenement", "canal", 2.3990, 48.8640, 20, True),
    ("archives", "Archives closes", "autre", "halde", 2.3120, 48.8560, 7, False),
]

FRONTS = [  # id, code, titre, groupe, chaleur, vitesse, présages
    ("f1", "F1", "Les lanternes s'éteignent", "Urgent", 82, "rapide",
     ["Un passage ne s'ouvre plus à la tombée du jour", "Deux veilleurs manquent à l'appel", "Le quartier entier reste dans le noir"]),
    ("f2", "F2", "Le marché des reflets", "Urgent", 61, "rapide",
     ["Un miroir volé reparaît sur un étal", "Les prix doublent en une nuit"]),
    ("f3", "F3", "La trêve du canal", "Stratégique", 44, "normale",
     ["La meute pose ses conditions", "Un émissaire ne revient pas"]),
    ("f4", "F4", "Les comptes de la Tour", "Stratégique", 27, "normale",
     ["Un audit ferme trois ateliers", "La Tour rachète une rue entière"]),
    ("f5", "F5", "Les archives closes", "De fond", 15, "lente",
     ["Une clé change de main", "Un registre disparaît"]),
    ("f6", "F6", "L'invité sans nom", "Joker", 5, "arret",
     ["Quelqu'un signe d'un nom que personne ne connaît"]),
]

DIRECTIONS = [  # id, nom, groupe, tendance, attitude
    ("aube", "Cercle de l'Aube", "Traditions", "avancee", 2),
    ("sextant", "Loge du Sextant", "Traditions", "repli", 1),
    ("horloge", "Atelier de l'Horloge", "Traditions", "division", 0),
    ("jardin", "Confrérie du Jardin", "Traditions", "observation", 1),
    ("encre", "Maison de l'Encre", "Traditions", "repli", -1),
    ("halde", "Consortium Halde", "Technocratie", "offensive", -2),
    ("registre", "Bureau du Registre", "Technocratie", "infiltration", -1),
    ("vesper", "Maison Vesper", "Vampires", "opportunisme", 0),
    ("braise", "Les Braises", "Vampires", "offensive", -1),
    ("canal", "Meute du Canal", "Autres", "neutre", 0),
]

FORCES = [  # id, nom, groupe, nom du rang, sous-groupes, places
    ("aube", "Cercle de l'Aube", "Traditions", "Arété", ["Veilleurs", "Passeurs"],
     {"Veilleurs": {"3": 5, "4": 2, "5": 1}, "Passeurs": {"3": 4, "4": 1}}),
    ("sextant", "Loge du Sextant", "Traditions", "Arété", [], {"": {"3": 6, "4": 2, "6": 1}}),
    ("horloge", "Atelier de l'Horloge", "Traditions", "Arété", [], {"": {"3": 4, "4": 1}}),
    ("halde", "Consortium Halde", "Technocratie", "Échelon", [], {"": {"2": 9, "3": 4, "5": 1}}),
    ("vesper", "Maison Vesper", "Vampires", "Génération", [], {"": {"8": 3, "9": 6, "10": 8}}),
    ("canal", "Meute du Canal", "Garous", "Rang", [], {"": {"1": 5, "2": 3, "4": 1}}),
]
OCCUPANTS = [  # force, sous-groupe, rang, nom, nature, rôle
    ("aube", "Veilleurs", 5, "Maëlle Tisserand", "pnj", "Doyenne"),
    ("aube", "Veilleurs", 4, "Octave Brun", "pj", ""),
    ("aube", "Passeurs", 4, "Iris Valmont", "pj", ""),
    ("sextant", "", 6, "Honoré Lestrange", "pnj", "Maître de loge"),
    ("sextant", "", 4, "Colombe Ferrand", "pnj", ""),
    ("halde", "", 5, "Directrice Aubin", "pnj", "Direction"),
    ("canal", "", 4, "Grand-Pas", "pnj", "Alpha"),
]

UNITES = [  # nom, statut, force, membres, mission
    ("Veilleurs du pont", "disponible", 3, 4, ""),
    ("Passeurs de l'aube", "engage", 2, 3, "Escorte vers l'écluse"),
    ("Garde de la serre", "disponible", 2, 5, ""),
    ("Cabale de l'Horloge", "engage", 3, 4, "Enquête sur le marché des reflets"),
    ("Messagers", "disponible", 1, 2, ""),
    ("Arpenteurs", "blesse", 2, 3, ""),
    ("Sentinelles du canal", "disponible", 2, 4, ""),
    ("Veille de nuit", "engage", 1, 2, "Surveillance de la Tour"),
]

DECISIONS = [  # date, titre, détail, fronts
    ("2019-05-03", "Rouvrir le passage des Lanternes", "Deux veilleurs y restent chaque nuit.", ["f1"]),
    ("2019-05-07", "Parler à la meute avant la pleine lune", "Un émissaire part à l'écluse.", ["f3"]),
    ("2019-05-10", "Suivre les étals du marché des reflets", "La cabale de l'Horloge s'en charge.", ["f2"]),
    ("2019-05-12", "Ne rien céder à la Tour", "Le Conseil refuse l'offre de rachat.", ["f4"]),
]


COFFRE = {  # départ inventé du coffre
    "tass": {"depart": 12000, "depart_date": "2019-04-16"}, "artefacts": {"depart": 400},
    "familles": ["Brumes", "Lanternes", "Écorces"],
    "teintes": [
        {"nom": "Brume pâle", "famille": "Brumes", "coef": 1, "quantite": 60, "scellee": False},
        {"nom": "Lanterne d'ambre", "famille": "Lanternes", "coef": 3, "quantite": 24, "scellee": False},
        {"nom": "Écorce grise", "famille": "Écorces", "coef": 2, "quantite": 10, "scellee": True},
    ],
}


def coffre_demo(d: dict) -> None:
    coffre.initialiser(d, COFFRE)
    teinte = next(k for k, t in d["coffre"]["teintes"].items() if t["nom"] == "Lanterne d'ambre")
    coffre.ajouter_mouvement(d, {"reserve": "tass", "sens": "retrait", "quantite": 1500,
                                 "texte": "Remise en état de la serre", "date": "2019-05-03"})
    coffre.ajouter_mouvement(d, {"reserve": "teinte", "sens": "retrait", "quantite": 4, "teinte": teinte,
                                 "texte": "Rituel du passage des Lanternes", "date": "2019-05-07"})
    coffre.ajouter_mouvement(d, {"reserve": "artefacts", "sens": "retrait", "quantite": 20,
                                 "objet": "Compas du Sextant", "confie": "Iris Valmont", "date": "2019-05-10"})
    coffre.ecrire_ligne(d, None, {"nom": "Loyer de l'observatoire", "montant": 800, "sens": "sort", "active": True})
    coffre.ecrire_paiement(d, None, {"libelle": "Entretien du pont", "montant": 300, "rythme": "mois",
                                     "jusquau": "2019-12-31", "clos": False})


def donnees() -> dict:
    alea = random.Random(2019)
    fronts = {}
    for i, (fid, code, titre, groupe, chaleur, vitesse, presages) in enumerate(FRONTS, 1):
        fronts[fid] = {
            "titre": titre, "code": code, "groupe": groupe, "statut": "actif", "ordre": i,
            "resume": "Front de démonstration.", "echec": "Ce qui arrive si personne n'agit.",
            "missions": ["Comprendre ce qui se passe", "Choisir qui envoyer"], "voies": ["Négocier", "Tenir"],
            "presages": [{"t": t, "prevu": "", "fait": j == 0 and chaleur < 50, "bloque": False, "fin": j == len(presages) - 1,
                          "date": "2019-05-06" if j == 0 and chaleur < 50 else ""} for j, t in enumerate(presages)],
            "chaleur": chaleur, "chaleur_date": DATE, "vitesse": vitesse,
        }
    carte = {
        "version": 1, "maj": QUAND,
        "factions": {fid: {"nom": nom, "couleur": couleur, "groupe": groupe, "motif": "", "ordre": i}
                     for i, (fid, (nom, couleur, groupe)) in enumerate(FACTIONS.items(), 1)},
        "arrondissements": {str(n): {"controle": c, "pj": c in ("aube", "sextant"), "titre": "", "resume": "",
                                     "notes": "", "statut": "", "lieux": ""} for n, c in enumerate(CONTROLES, 1)},
        "quartiers": {str(code): {"ar": (code - 1) // 4 + 1, "nom": "", "controle": c, "pj": False, "titre": "",
                                  "resume": "", "notes": "", "statut": ""} for code, c in QUARTIERS},
        "lieux": {lid: {"nom": nom, "type": typ, "faction": faction, "lon": lon, "lat": lat, "arr": arr,
                        "texte": "Lieu de démonstration.", "texte_joueurs": "", "pj": pj}
                  for lid, nom, typ, faction, lon, lat, arr, pj in LIEUX},
    }
    d = {
        "version": 1,
        "date_jeu": DATE,
        "unites": {f"u{i}": {"nom": nom, "force": force, "statut": statut, "affectation": None, "arete": "",
                             "groupe": "Traditions", "membres": membres, "mission": mission, "notes": "",
                             "ordre": i, "retour": "", "repere": "", "residence": "", "insigne": ""}
                   for i, (nom, statut, force, membres, mission) in enumerate(UNITES, 1)},
        "carte": carte,
        "fronts": fronts,
        "decisions": {f"d{i}": {"date": date, "titre": titre, "detail": detail, "analyse": "", "fronts": fs, "cree": QUAND}
                      for i, (date, titre, detail, fs) in enumerate(DECISIONS, 1)},
        "directions": {did: {"nom": nom, "groupe": groupe, "tendance": tendance, "attitude": attitude,
                             "representant": "", "levier": "Ce qui les ferait changer d'avis.",
                             "signes": "Ce que les personnages voient.", "resume": "Faction de démonstration.",
                             "notes": "", "ordre": i}
                       for i, (did, nom, groupe, tendance, attitude) in enumerate(DIRECTIONS, 1)},
        "crises": {
            "c1": {"titre": "La nuit sans lanternes", "date": "2019-06-21", "ordre": 1,
                   "resume": "Tout le réseau de passages s'éteint le même soir.",
                   "menaces": [{"t": "Les passages restent fermés une semaine", "front": "f1", "force": 3},
                               {"t": "Le marché déménage hors de portée", "front": "f2", "force": 2}]},
            "c2": {"titre": "Le rachat", "date": "2019-09-02", "ordre": 2,
                   "resume": "La Tour met la main sur un arrondissement entier.",
                   "menaces": [{"t": "Un siège est exproprié", "front": "f4", "force": 4}]},
        },
        "journal": {"j1": {"seq": 1, "quand": QUAND, "date_jeu": DATE, "texte": "Décision du Conseil : ne rien céder à la Tour"}},
        "dernier": {"date": DATE, "front": "f4", "texte": "Décision du Conseil : ne rien céder à la Tour"},
        "forces": {fid: {"nom": nom, "groupe": groupe, "rang_nom": rang_nom, "rang_base": min(int(r) for p in places.values() for r in p),
                         "sous_groupes": sgs, "places": places, "alias": [], "a_part": [], "ordre": i, "noms_rangs": {}}
                   for i, (fid, nom, groupe, rang_nom, sgs, places) in enumerate(FORCES, 1)},
        "occupants": {f"o-{alea.randrange(16 ** 6):06x}": {"force": force, "sous_groupe": sg, "rang": rang, "nom": nom,
                                                          "nature": nature, "role": role, "cabale": "", "note": ""}
                      for force, sg, rang, nom, nature, role in OCCUPANTS},
    }
    coffre_demo(d)
    return d


def main() -> int:
    if len(sys.argv) != 2:
        print(__doc__)
        return 2
    sortie = Path(sys.argv[1])
    if sortie.exists():
        print(f"{sortie} existe déjà : rien n'est écrit.")
        return 1
    sortie.write_text(json.dumps(donnees(), ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Données de démonstration écrites dans {sortie}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
