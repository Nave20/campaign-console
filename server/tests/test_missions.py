import copy
import json
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from control_room_server import Magasin, OUTILS, fabriquer_gestionnaire, traiter_mcp  # noqa: E402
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

    def test_date_en_jeu_vide(self):
        for nom, depart, appel in (("demarrer", neuf, lambda d: missions.demarrer(d, "r-mercure", dict(MISSION))),
                                   ("terminer", en_cours, lambda d: missions.terminer(d, "r-mercure"))):
            with self.subTest(nom):
                d = depart()
                d["date_jeu"] = ""
                with self.assertRaises(ValueError) as e:
                    appel(d)
                self.assertIn("date en jeu", str(e.exception))
                self.assertNotIn("du jet", str(e.exception))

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


class TestMissionsServeur(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.m = Magasin(Path(self.tmp.name) / "data.json")
        self.m.modifier_etat(date_jeu="2019-04-24")
        self.m.modifier("r-mercure", {"nom": "Rédempteurs de Mercure", "statut": "engage",
                                      "mission": "Garde du refuge"})
        self.srv = ThreadingHTTPServer(("127.0.0.1", 0), fabriquer_gestionnaire(self.m))
        self.url = f"http://127.0.0.1:{self.srv.server_address[1]}"
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.addCleanup(self.srv.server_close)
        self.addCleanup(self.srv.shutdown)
        self.n = 0

    def appel(self, methode, chemin, corps=None, origine="http://localhost:30000"):
        req = urllib.request.Request(self.url + chemin, method=methode,
                                     data=json.dumps(corps).encode() if corps is not None else None,
                                     headers={"Content-Type": "application/json", **({"Origin": origine} if origine else {})})
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read() or b"{}")
        except urllib.error.HTTPError as e:
            with e:
                return e.code, json.loads(e.read() or b"{}")

    def mcp(self, outil, /, **args):
        self.n += 1
        return traiter_mcp(self.m, {"jsonrpc": "2.0", "id": self.n, "method": "tools/call",
                                    "params": {"name": outil, "arguments": args}})["result"]

    def test_get_missions_vide(self):
        code, corps = self.appel("GET", "/missions")
        self.assertEqual(code, 200)
        self.assertEqual(corps, {"version": self.m.lire()["version"], "missions": {}})

    def test_cycle_http(self):
        code, corps = self.appel("POST", "/missions/r-mercure", dict(MISSION))
        self.assertEqual(code, 201)
        self.assertEqual(corps["missions"]["r-mercure"]["en_cours"]["titre"], "Montclar surveillance")
        code, corps = self.appel("PUT", "/missions/r-mercure", {"objectif": 15})
        self.assertEqual((code, corps["missions"]["r-mercure"]["en_cours"]["objectif"]), (200, 15))
        code, corps = self.appel("POST", "/missions/r-mercure/jets", jet())
        self.assertEqual(code, 201)
        (j,) = corps["missions"]["r-mercure"]["en_cours"]["jets"]
        code, corps = self.appel("PUT", f"/missions/r-mercure/jets/{j['id']}", {"reussites": 3})
        self.assertEqual((code, corps["missions"]["r-mercure"]["en_cours"]["jets"][0]["reussites"]), (200, 3))
        code, corps = self.appel("DELETE", f"/missions/r-mercure/jets/{j['id']}")
        self.assertEqual((code, corps["missions"]["r-mercure"]["en_cours"]["jets"]), (200, []))
        self.appel("POST", "/missions/r-mercure/jets", jet())
        code, corps = self.appel("POST", "/missions/r-mercure/terminer", {})
        self.assertEqual(code, 200)
        self.assertEqual(len(corps["missions"]["r-mercure"]["historique"]), 1)
        self.assertIsNone(corps["missions"]["r-mercure"]["en_cours"])

    def test_erreurs_http(self):
        self.assertEqual(self.appel("POST", "/missions/r-mercure", {"titre": "x"})[0], 400)
        self.assertEqual(self.appel("POST", "/missions/r-mercure/jets", jet())[0], 400)
        self.assertEqual(self.appel("POST", "/missions/R%20mercure!", dict(MISSION))[0], 400)
        self.assertEqual(self.appel("POST", "/missions/r-mercure", dict(MISSION), origine="http://exemple.test")[0], 403)
        self.assertEqual(self.appel("POST", "/missions/r-mercure", {"titre": "x" * 150_000})[0], 413)
        self.assertEqual(self.m.lire()["missions"], {})

    def test_unites_et_campagne_sans_missions(self):
        self.appel("POST", "/missions/r-mercure", dict(MISSION))
        self.appel("POST", "/missions/r-mercure/jets", jet())
        for chemin in ("/unites", "/campagne"):
            code, corps = self.appel("GET", chemin)
            self.assertEqual(code, 200)
            self.assertNotIn("missions", corps)
            self.assertNotIn("Montclar surveillance", json.dumps(corps, ensure_ascii=False))

    def test_supprimer_unite_supprime_son_suivi(self):
        self.appel("POST", "/missions/r-mercure", dict(MISSION))
        self.appel("DELETE", "/unites/r-mercure")
        self.appel("PUT", "/unites/r-mercure", {"nom": "Rédempteurs de Mercure"})
        self.assertNotIn("r-mercure", self.appel("GET", "/missions")[1]["missions"])

    def test_version_monte(self):
        etapes = [("POST", "/missions/r-mercure", dict(MISSION)), ("PUT", "/missions/r-mercure", {"objectif": 9}),
                  ("POST", "/missions/r-mercure/jets", jet())]
        for methode, chemin, corps in etapes:
            v = self.m.public()["version"]
            self.assertIn(self.appel(methode, chemin, corps)[0], (200, 201))
            self.assertEqual(self.m.public()["version"], v + 1)
        jid = self.m.lire()["missions"]["r-mercure"]["en_cours"]["jets"][0]["id"]
        for methode, chemin, corps in [("PUT", f"/missions/r-mercure/jets/{jid}", {"note": "n"}),
                                       ("DELETE", f"/missions/r-mercure/jets/{jid}", None),
                                       ("POST", "/missions/r-mercure/terminer", {})]:
            v = self.m.public()["version"]
            self.assertEqual(self.appel(methode, chemin, corps)[0], 200)
            self.assertEqual(self.m.public()["version"], v + 1)

    def test_outils_declares(self):
        par_nom = {o["name"]: o for o in OUTILS}
        self.assertTrue(par_nom["lire_missions"]["annotations"]["readOnlyHint"])
        for nom in ("suivre_mission", "noter_jet_mission", "modifier_jet_mission", "supprimer_jet_mission", "terminer_mission"):
            self.assertFalse(par_nom[nom]["annotations"]["readOnlyHint"])
        for nom in ("lire_missions", "suivre_mission", "noter_jet_mission", "modifier_jet_mission", "supprimer_jet_mission", "terminer_mission"):
            self.assertIn("joueurs", par_nom[nom]["description"])

    def test_mcp_noter_jet_calcule(self):
        r = self.mcp("suivre_mission", id="r-mercure", **MISSION)
        self.assertNotIn("isError", r)
        r = self.mcp("noter_jet_mission", id="r-mercure", des=[9, 3, 10, 1])
        self.assertEqual(r["structuredContent"]["en_cours"]["jets"][0]["reussites"], 2)
        self.assertTrue(r["structuredContent"]["id"].startswith("j-"))
        r = self.mcp("noter_jet_mission", id="r-mercure", des=[9], reussites=5)
        self.assertEqual(r["structuredContent"]["en_cours"]["jets"][1]["reussites"], 5)
        lu = self.mcp("lister_unites")["structuredContent"]
        self.assertEqual(len(lu["missions"]["r-mercure"]["en_cours"]["jets"]), 2)
        self.assertIn("r-mercure", lu["unites"])
        self.assertEqual(self.mcp("lire_missions", id="r-mercure")["structuredContent"]["en_cours"]["difficulte"], 7)

    def test_mcp_suivre_mission(self):
        r = self.mcp("suivre_mission", id="r-mercure", difficulte=6, objectif=10)  # titre = champ mission
        self.assertEqual(self.m.lire()["missions"]["r-mercure"]["en_cours"]["titre"], "Garde du refuge")
        r = self.mcp("suivre_mission", id="r-mercure", objectif=20)  # règle
        self.assertEqual(r["structuredContent"]["en_cours"]["objectif"], 20)
        self.m.modifier("v", {"nom": "Vide"})
        r = self.mcp("suivre_mission", id="v", difficulte=6, objectif=10)
        self.assertTrue(r["isError"])
        self.assertIn("titre : indique le titre de la mission", r["content"][0]["text"])
        r = self.mcp("suivre_mission", id="v", titre="T")
        self.assertTrue(r["isError"])

    def test_mcp_terminer_mission(self):
        self.mcp("suivre_mission", id="r-mercure", **MISSION)
        self.mcp("noter_jet_mission", id="r-mercure", des=[10])
        r = self.mcp("terminer_mission", id="r-mercure")
        self.assertEqual(r["structuredContent"]["historique"][0]["total"], 2)
        self.assertTrue(self.mcp("terminer_mission", id="r-mercure")["isError"])
        self.assertEqual(self.mcp("lire_missions", id="r-mercure")["structuredContent"]["en_cours"], None)

    def test_mcp_modifier_jet(self):
        self.mcp("suivre_mission", id="r-mercure", **MISSION)
        jid = self.mcp("noter_jet_mission", id="r-mercure", des=[9], par="Will")["structuredContent"]["id"]
        r = self.mcp("modifier_jet_mission", id="r-mercure", jet=jid, note="relance")
        self.assertNotIn("isError", r)
        j = r["structuredContent"]["en_cours"]["jets"][0]
        self.assertEqual((j["note"], j["par"], j["reussites"]), ("relance", "Will", 1))
        # Nouvelles faces sans réussites : recalculées sur la difficulté (7).
        r = self.mcp("modifier_jet_mission", id="r-mercure", jet=jid, des=[10, 1, 8])
        self.assertEqual(r["structuredContent"]["en_cours"]["jets"][0]["reussites"], 2)
        # Réussites données : gardées telles quelles.
        r = self.mcp("modifier_jet_mission", id="r-mercure", jet=jid, des=[3], reussites=4)
        self.assertEqual(r["structuredContent"]["en_cours"]["jets"][0]["reussites"], 4)
        r = self.mcp("modifier_jet_mission", id="r-mercure", jet="j-inconnu", note="x")
        self.assertTrue(r["isError"])
        r = self.mcp("modifier_jet_mission", id="r-mercure", jet=jid, inconnu=1)
        self.assertTrue(r["isError"])

    def test_mcp_supprimer_jet(self):
        self.mcp("suivre_mission", id="r-mercure", **MISSION)
        jid = self.mcp("noter_jet_mission", id="r-mercure", des=[9])["structuredContent"]["id"]
        self.mcp("noter_jet_mission", id="r-mercure", des=[10])
        r = self.mcp("supprimer_jet_mission", id="r-mercure", jet=jid)
        self.assertNotIn("isError", r)
        jets = r["structuredContent"]["en_cours"]["jets"]
        self.assertEqual([j["reussites"] for j in jets], [2])
        self.assertTrue(self.mcp("supprimer_jet_mission", id="r-mercure", jet=jid)["isError"])

    def test_mcp_jet_sans_faces_refuse(self):
        self.mcp("suivre_mission", id="r-mercure", **MISSION)
        r = self.mcp("noter_jet_mission", id="r-mercure", des=[])
        self.assertTrue(r["isError"])
        self.assertIn("reussites", r["content"][0]["text"])
        self.assertEqual(self.m.lire()["missions"]["r-mercure"]["en_cours"]["jets"], [])

    def test_mcp_unite_inconnue(self):
        r = self.mcp("lire_missions", id="x-inconnu")
        self.assertTrue(r["isError"])
        self.assertIn("unité inconnue", r["content"][0]["text"])
        r = self.mcp("suivre_mission", id="x-inconnu", difficulte=6, objectif=10)
        self.assertTrue(r["isError"])
        self.assertIn("unité inconnue", r["content"][0]["text"])

    def test_lister_unites_decrit_le_suivi(self):
        desc = {o["name"]: o["description"] for o in OUTILS}["lister_unites"]
        self.assertIn("missions", desc)
        self.assertIn("reste engag", desc)

    def test_lister_unites_une_seule_lecture(self):
        lectures = []
        vraie = self.m.lire
        self.m.lire = lambda: (lectures.append(1), vraie())[1]
        self.mcp("lister_unites")
        self.assertEqual(len(lectures), 1)


if __name__ == "__main__":
    unittest.main()
