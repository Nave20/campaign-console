import copy
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import missions  # noqa: E402

MISSION = {"titre": "Montclar surveillance", "difficulte": 7, "objectif": 12}


def neuf() -> dict:
    return {"date_jeu": "2019-04-24",
            "unites": {"r-mercure": {"nom": "Rédempteurs de Mercure", "statut": "engage", "ordre": 1}}}


def en_cours() -> dict:
    d = neuf()
    missions.demarrer(d, "r-mercure", dict(MISSION))
    return d


def jet(**plus) -> dict:
    return {"des": [8, 3], "reussites": 1, **plus}


class TestMissions(unittest.TestCase):
    def test_reussites(self):
        self.assertEqual(missions.reussites([6], 8), 0)
        self.assertEqual(missions.reussites([8], 8), 1)
        self.assertEqual(missions.reussites([10], 8), 2)
        self.assertEqual(missions.reussites([1], 8), -1)
        self.assertEqual(missions.reussites([9, 3, 10, 1], 7), 2)
        self.assertEqual(missions.reussites([], 7), 0)

    def test_demarrer(self):
        d = en_cours()
        m = d["missions"]["r-mercure"]
        self.assertEqual(m["en_cours"], {"titre": "Montclar surveillance", "difficulte": 7, "objectif": 12,
                                         "debut": "2019-04-24", "jets": []})
        self.assertEqual(m["historique"], [])

    def test_demarrer_refuse(self):
        cas = [("autre", "x-inconnu", {}, "unité inconnue"),
               ("diff1", "r-mercure", {"difficulte": 1}, "difficulte"),
               ("diff11", "r-mercure", {"difficulte": 11}, "difficulte"),
               ("objectif", "r-mercure", {"objectif": 0}, "objectif"),
               ("titre", "r-mercure", {"titre": "  "}, "titre")]
        for nom, uid, surcharge, msg in cas:
            with self.subTest(nom):
                d = neuf()
                avant = copy.deepcopy(d)
                with self.assertRaises(ValueError) as e:
                    missions.demarrer(d, uid, {**MISSION, **surcharge})
                self.assertIn(msg, str(e.exception))
                self.assertEqual(d, avant)
        d = en_cours()
        avant = copy.deepcopy(d)
        with self.assertRaises(ValueError) as e:
            missions.demarrer(d, "r-mercure", dict(MISSION))
        self.assertIn("une mission est déjà suivie", str(e.exception))
        self.assertEqual(d, avant)

    def test_ajouter_jet(self):
        d = en_cours()
        jid = missions.ajouter_jet(d, "r-mercure", {"des": [6], "reussites": 3})
        self.assertTrue(jid.startswith("j-"))
        j = d["missions"]["r-mercure"]["en_cours"]["jets"][0]
        self.assertEqual(j["id"], jid)
        self.assertEqual(j["date"], "2019-04-24")
        self.assertEqual(j["reussites"], 3)
        self.assertEqual(j["des"], [6])
        self.assertEqual((j["par"], j["note"]), ("", ""))
        j2 = d["missions"]["r-mercure"]["en_cours"]["jets"]
        missions.ajouter_jet(d, "r-mercure", {"reussites": 1, "date": "2019-04-20", "par": "Ana", "note": "n"})
        self.assertEqual(j2[1]["des"], [])
        self.assertEqual(j2[1]["date"], "2019-04-20")

    def test_jet_sans_date(self):
        d = en_cours()
        d["date_jeu"] = ""
        with self.assertRaises(ValueError) as e:
            missions.ajouter_jet(d, "r-mercure", jet())
        self.assertIn("date : indique la date du jet ou fixe d'abord la date en jeu", str(e.exception))

    def test_jet_faces_invalides(self):
        for des in ([11], [0], ["6"], [1] * 31):
            with self.subTest(des=des):
                d = en_cours()
                avant = copy.deepcopy(d)
                with self.assertRaises(ValueError) as e:
                    missions.ajouter_jet(d, "r-mercure", {"des": des, "reussites": 0})
                self.assertIn("des", str(e.exception))
                self.assertEqual(d, avant)
        for r in (61, -31):
            with self.assertRaises(ValueError) as e:
                missions.ajouter_jet(en_cours(), "r-mercure", {"des": [], "reussites": r})
            self.assertIn("reussites", str(e.exception))
        with self.assertRaises(ValueError):
            missions.ajouter_jet(en_cours(), "r-mercure", {"des": []})

    def test_jets_max(self):
        d = en_cours()
        d["missions"]["r-mercure"]["en_cours"]["jets"] = [{"id": f"j-{i}"} for i in range(missions.MAX_JETS)]
        with self.assertRaises(ValueError):
            missions.ajouter_jet(d, "r-mercure", jet())

    def test_sans_mission(self):
        d = neuf()
        for appel in (lambda: missions.ajouter_jet(d, "r-mercure", jet()),
                      lambda: missions.regler(d, "r-mercure", {"titre": "x"}),
                      lambda: missions.modifier_jet(d, "r-mercure", "j-a", {}),
                      lambda: missions.supprimer_jet(d, "r-mercure", "j-a"),
                      lambda: missions.terminer(d, "r-mercure")):
            with self.assertRaises(ValueError) as e:
                appel()
            self.assertIn("aucune mission suivie", str(e.exception))

    def test_modifier_et_supprimer_jet(self):
        d = en_cours()
        jid = missions.ajouter_jet(d, "r-mercure", jet())
        missions.modifier_jet(d, "r-mercure", jid, {"reussites": 4, "note": "ok"})
        j = d["missions"]["r-mercure"]["en_cours"]["jets"][0]
        self.assertEqual((j["reussites"], j["note"], j["des"]), (4, "ok", [8, 3]))
        avant = copy.deepcopy(d)
        with self.assertRaises(ValueError) as e:
            missions.modifier_jet(d, "r-mercure", jid, {"reussites": 99})
        self.assertEqual(d, avant)
        for appel in (lambda: missions.modifier_jet(d, "r-mercure", "j-zzz", {}),
                      lambda: missions.supprimer_jet(d, "r-mercure", "j-zzz")):
            with self.assertRaises(ValueError) as e:
                appel()
            self.assertIn("jet inconnu", str(e.exception))
        missions.supprimer_jet(d, "r-mercure", jid)
        self.assertEqual(d["missions"]["r-mercure"]["en_cours"]["jets"], [])

    def test_regler_ne_recalcule_pas(self):
        d = en_cours()
        missions.ajouter_jet(d, "r-mercure", {"des": [6], "reussites": 3})
        missions.regler(d, "r-mercure", {"difficulte": 9})
        e = d["missions"]["r-mercure"]["en_cours"]
        self.assertEqual(e["difficulte"], 9)
        self.assertEqual(e["jets"][0]["reussites"], 3)
        self.assertEqual(e["titre"], "Montclar surveillance")
        avant = copy.deepcopy(d)
        with self.assertRaises(ValueError):
            missions.regler(d, "r-mercure", {"titre": "ok", "objectif": 0})
        self.assertEqual(d, avant)
        with self.assertRaises(ValueError):
            missions.regler(d, "r-mercure", {"debut": "2019-01-01"})

    def test_terminer(self):
        d = en_cours()
        missions.ajouter_jet(d, "r-mercure", jet(reussites=2))
        missions.ajouter_jet(d, "r-mercure", jet(reussites=3))
        missions.terminer(d, "r-mercure")
        m = d["missions"]["r-mercure"]
        self.assertIsNone(m["en_cours"])
        self.assertEqual(len(m["historique"]), 1)
        h = m["historique"][0]
        self.assertEqual((h["fin"], h["total"], h["titre"], h["debut"]), ("2019-04-24", 5, "Montclar surveillance", "2019-04-24"))
        self.assertEqual(len(h["jets"]), 2)
        self.assertEqual(d["unites"]["r-mercure"]["statut"], "engage")
        missions.demarrer(d, "r-mercure", dict(MISSION))
        self.assertEqual(len(d["missions"]["r-mercure"]["historique"]), 1)

    def test_oublier(self):
        d = en_cours()
        missions.oublier(d, "r-mercure")
        self.assertNotIn("r-mercure", d["missions"])
        missions.oublier(d, "r-mercure")
        missions.oublier({}, "x")

    def test_resume_pour_mcp(self):
        d = en_cours()
        missions.ajouter_jet(d, "r-mercure", jet(reussites=2))
        missions.terminer(d, "r-mercure")
        missions.demarrer(d, "r-mercure", {"titre": "Suite", "difficulte": 6, "objectif": 5})
        r = missions.resume_pour_mcp(d)
        self.assertEqual(r["r-mercure"]["historique"],
                         [{"titre": "Montclar surveillance", "total": 2, "objectif": 12, "fin": "2019-04-24"}])
        self.assertEqual(r["r-mercure"]["en_cours"]["titre"], "Suite")
        self.assertEqual(missions.resume_pour_mcp({}), {})


if __name__ == "__main__":
    unittest.main()
