import copy
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from control_room_server import Magasin  # noqa: E402
from validation import entier  # noqa: E402
from campagne import (  # noqa: E402
    valider_front, valider_decision, valider_direction, valider_crise,
    valider_journal, valider_date_jeu, valider_dernier,
)

FRONT = {
    "titre": "Front d'essai", "code": "F1", "groupe": "Urgent", "statut": "actif", "ordre": 0.5,
    "resume": "Un résumé inventé.", "echec": "Un échec inventé.",
    "missions": ["Mission A", "Mission B"], "voies": ["Voie A"],
    "presages": [
        {"t": "Premier présage", "prevu": "2019-04-24", "fait": False, "bloque": False, "fin": False, "date": ""},
        {"t": "Second présage", "prevu": "2019-05", "fait": True, "bloque": False, "fin": True, "date": "2019-05-02"},
    ],
}
DECISION = {"date": "2019-04-19", "titre": "Décision d'essai", "detail": "Détail", "analyse": "",
            "fronts": ["f1"], "cree": "2000-01-01T00:00:00Z"}
DIRECTION = {"nom": "Faction d'essai", "groupe": "Traditions", "tendance": "repli", "attitude": 0,
             "representant": "Quelqu'un", "levier": "Un levier", "signes": "Des signes",
             "resume": "Résumé", "notes": "", "ordre": 1}
CRISE = {"titre": "Crise d'essai", "date": "2019-06-17", "resume": "Résumé", "ordre": 1,
         "menaces": [{"t": "Menace", "front": "f1", "force": 3}, {"t": "Autre", "front": "", "force": 1}]}
JOURNAL = {"seq": 1, "quand": "2000-01-01T00:00:00Z", "date_jeu": "2019-04-20", "texte": "Une entrée"}


def avec(base, **champs):
    d = copy.deepcopy(base)
    d.update(champs)
    return d


class TestFront(unittest.TestCase):
    def test_valide(self):
        entree = copy.deepcopy(FRONT)
        self.assertEqual(valider_front(entree), FRONT)
        self.assertEqual(entree, FRONT)

    def test_booleens_absents(self):
        r = valider_front(avec(FRONT, presages=[{"t": "x", "prevu": "", "date": ""}]))
        self.assertEqual(r["presages"][0], {"t": "x", "prevu": "", "fait": False, "bloque": False, "fin": False, "date": ""})

    def test_prevu_trois_longueurs(self):
        for p in ("", "2019-04", "2019-04-24"):
            valider_front(avec(FRONT, presages=[{"t": "x", "prevu": p}]))

    def test_refus(self):
        for champ, val in [("groupe", "Inconnu"), ("statut", "fini"), ("titre", ""), ("pirate", 1),
                           ("ordre", 100000), ("ordre", "1"), ("missions", ["x"] * 31)]:
            with self.assertRaises(ValueError, msg=champ):
                valider_front(avec(FRONT, **{champ: val}))
        with self.assertRaises(ValueError) as c:
            valider_front(avec(FRONT, presages=[{"t": "x", "prevu": "avril"}]))
        self.assertIn("prevu", str(c.exception))


class TestDecision(unittest.TestCase):
    def test_valide(self):
        self.assertEqual(valider_decision(copy.deepcopy(DECISION), {"f1"}), DECISION)

    def test_decision_front_inconnu(self):
        with self.assertRaises(ValueError) as c:
            valider_decision(avec(DECISION, fronts=["f99"]), {"f1"})
        self.assertIn("f99", str(c.exception))

    def test_refus(self):
        for champ, val in [("titre", ""), ("pirate", 1), ("date", "2020-05-01")]:
            with self.assertRaises(ValueError, msg=champ):
                valider_decision(avec(DECISION, **{champ: val}), {"f1"})


class TestDirection(unittest.TestCase):
    def test_valide(self):
        self.assertEqual(valider_direction(copy.deepcopy(DIRECTION)), DIRECTION)

    def test_refus(self):
        for champ, val in [("groupe", "Inconnu"), ("tendance", "fuite"), ("attitude", 3),
                           ("nom", ""), ("pirate", 1)]:
            with self.assertRaises(ValueError, msg=champ):
                valider_direction(avec(DIRECTION, **{champ: val}))


class TestCrise(unittest.TestCase):
    def test_valide(self):
        self.assertEqual(valider_crise(copy.deepcopy(CRISE), {"f1"}), CRISE)

    def test_refus(self):
        for champ, val in [("titre", ""), ("pirate", 1),
                           ("menaces", [{"t": "m", "front": "f1", "force": 0}]),
                           ("menaces", [{"t": "m", "front": "f9", "force": 1}])]:
            with self.assertRaises(ValueError, msg=champ):
                valider_crise(avec(CRISE, **{champ: val}), {"f1"})


class TestJournal(unittest.TestCase):
    def test_valide(self):
        self.assertEqual(valider_journal(copy.deepcopy(JOURNAL)), JOURNAL)
        valider_journal(avec(JOURNAL, date_jeu=""))

    def test_refus(self):
        for champ, val in [("texte", ""), ("seq", -1), ("pirate", 1)]:
            with self.assertRaises(ValueError, msg=champ):
                valider_journal(avec(JOURNAL, **{champ: val}))


class TestEntier(unittest.TestCase):
    def test_infini_refuse(self):
        for v in (float("inf"), float("-inf"), float("nan")):
            with self.assertRaises(ValueError):
                entier("x", v, 0, 10)


class TestDates(unittest.TestCase):
    def test_date_hors_campagne(self):
        for d in ("2019-03-31", "2020-05-01"):
            with self.assertRaises(ValueError):
                valider_date_jeu(d)
        for d in ("2019-04-01", "2020-04-30"):
            self.assertEqual(valider_date_jeu(d), d)

    def test_dernier(self):
        self.assertIsNone(valider_dernier(None))
        d = {"date": "2019-04-20", "front": "", "texte": "Un texte"}
        self.assertEqual(valider_dernier(dict(d)), d)
        with self.assertRaises(ValueError):
            valider_dernier(avec(d, pirate=1))


class TestMagasinCampagne(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.m = Magasin(Path(self.tmp.name) / "data.json")

    def test_ecrire_et_relire_front(self):
        v = self.m.campagne()["version"]
        self.m.ecrire_document("fronts", "f1", copy.deepcopy(FRONT))
        c = self.m.campagne()
        self.assertEqual(c["fronts"]["f1"], FRONT)
        self.assertEqual(c["version"], v + 1)
        self.assertIsNone(c["dernier"])

    def test_creer_decision_identifiant(self):
        self.m.ecrire_document("fronts", "f1", FRONT)
        a = self.m.creer_decision(copy.deepcopy(DECISION))
        b = self.m.creer_decision(copy.deepcopy(DECISION))
        self.assertNotEqual(a, b)
        self.assertTrue(a.startswith("d20190419-") and b.startswith("d20190419-"))
        self.assertEqual(len(self.m.campagne()["decisions"]), 2)

    def test_creer_decision_remplit_cree(self):
        d = {k: v for k, v in DECISION.items() if k != "cree"}
        d["fronts"] = []
        did = self.m.creer_decision(d)
        self.assertTrue(self.m.campagne()["decisions"][did]["cree"])

    def test_decision_front_inconnu_refusee(self):
        self.m.ecrire_document("fronts", "f1", FRONT)
        v = self.m.campagne()["version"]
        with self.assertRaises(ValueError):
            self.m.creer_decision(avec(DECISION, fronts=["f2"]))
        self.assertEqual(self.m.campagne()["version"], v)
        self.assertEqual(self.m.campagne()["decisions"], {})

    def test_suppression_front_cite_refusee(self):
        self.m.ecrire_document("fronts", "f1", FRONT)
        did = self.m.creer_decision(DECISION)
        self.m.ecrire_document("crises", "c1", CRISE)
        v = self.m.campagne()["version"]
        with self.assertRaises(ValueError) as c:
            self.m.supprimer_document("fronts", "f1")
        self.assertIn(did, str(c.exception))
        self.assertIn("c1", str(c.exception))
        self.assertEqual(self.m.campagne()["version"], v)
        self.m.supprimer_document("decisions", did)
        self.m.supprimer_document("crises", "c1")
        self.assertEqual(self.m.supprimer_document("fronts", "f1")["fronts"], {})

    def test_date_jeu_hors_campagne_refusee(self):
        v = self.m.campagne()["version"]
        with self.assertRaises(ValueError):
            self.m.modifier_etat(date_jeu="2020-05-01")
        self.assertEqual(self.m.campagne()["version"], v)

    def test_modifier_etat(self):
        c = self.m.modifier_etat(date_jeu="2019-04-20")
        self.assertEqual(c["date_jeu"], "2019-04-20")
        self.assertEqual(self.m.public()["date_jeu"], "2019-04-20")
        dernier = {"date": "2019-04-20", "front": "", "texte": "Un texte"}
        self.assertEqual(self.m.modifier_etat(dernier=dernier)["dernier"], dernier)
        self.assertEqual(self.m.modifier_etat(date_jeu="2019-04-21")["dernier"], dernier)  # dernier inchangé
        self.assertIsNone(self.m.modifier_etat(dernier=None)["dernier"])
        self.assertEqual(self.m.campagne()["date_jeu"], "2019-04-21")

    def test_collection_inconnue(self):
        with self.assertRaises(ValueError):
            self.m.ecrire_document("pirates", "x", {})
        with self.assertRaises(ValueError):
            self.m.supprimer_document("pirates", "x")

    def test_autres_collections(self):
        self.m.ecrire_document("directions", "d1", DIRECTION)
        self.m.ecrire_document("journal", "j1", JOURNAL)
        self.m.ecrire_document("fronts", "f1", FRONT)
        self.m.ecrire_document("crises", "c1", CRISE)
        c = self.m.campagne()
        self.assertEqual(c["directions"]["d1"], DIRECTION)
        self.assertEqual(c["journal"]["j1"], JOURNAL)
        self.assertEqual(c["crises"]["c1"], CRISE)


if __name__ == "__main__":
    unittest.main()
