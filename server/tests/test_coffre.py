import contextlib
import copy
import io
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
import coffre  # noqa: E402

DEPART = {"tass": {"depart": 1000, "depart_date": "2019-04-16"}, "artefacts": {"depart": 400},
          "familles": ["Famille 1", "Famille 2"],
          "teintes": [{"nom": "Teinte A", "famille": "Famille 1", "coef": 2, "quantite": 50, "scellee": False}]}


def neuf() -> dict:
    d = {"date_jeu": "2019-04-21"}
    coffre.initialiser(d, copy.deepcopy(DEPART))
    return d


def tid(d: dict) -> str:
    return next(iter(d["coffre"]["teintes"]))


def retrait(**kw) -> dict:
    return {"reserve": "tass", "sens": "retrait", "quantite": 300, "texte": "Dépense d'essai", **kw}


class TestCoffre(unittest.TestCase):
    def setUp(self):
        self.d = neuf()

    def test_initialiser(self):
        c = self.d["coffre"]
        self.assertEqual(c["tass"]["solde"], 1000)
        self.assertEqual(c["artefacts"]["reste"], 400)
        self.assertEqual(len(c["teintes"]), 1)
        self.assertEqual(c["mouvements"], [])

    def test_initialiser_deux_fois(self):
        with self.assertRaisesRegex(ValueError, "déjà rempli"):
            coffre.initialiser(self.d, copy.deepcopy(DEPART))

    def test_retrait_tass(self):
        coffre.ajouter_mouvement(self.d, retrait())
        c = self.d["coffre"]
        self.assertEqual(c["tass"]["solde"], 700)
        m = c["mouvements"][0]
        for k, v in {"reserve": "tass", "sens": "retrait", "quantite": 300, "apres": 700,
                     "date": "2019-04-21"}.items():
            self.assertEqual(m[k], v)

    def test_retrait_superieur_au_reste(self):
        cas = [(retrait(quantite=1001), 1000), (
            {"reserve": "artefacts", "sens": "retrait", "quantite": 401, "objet": "Objet A"}, 400),
            ({"reserve": "teinte", "sens": "retrait", "quantite": 51, "texte": "Essai", "teinte": tid(self.d)}, 50)]
        for champs, reste in cas:
            with self.assertRaisesRegex(ValueError, f"il ne reste que {reste}"):
                coffre.ajouter_mouvement(self.d, champs)
        c = self.d["coffre"]
        self.assertEqual((c["tass"]["solde"], c["artefacts"]["reste"], c["teintes"][tid(self.d)]["quantite"]),
                         (1000, 400, 50))
        self.assertEqual(c["mouvements"], [])

    def test_artefact_exige_un_objet(self):
        with self.assertRaisesRegex(ValueError, "objet"):
            coffre.ajouter_mouvement(self.d, {"reserve": "artefacts", "sens": "retrait", "quantite": 1})

    def test_ajout_artefact_depasse_le_depart(self):
        coffre.ajouter_mouvement(self.d, {"reserve": "artefacts", "sens": "ajout", "quantite": 100,
                                          "objet": "Objet A", "confie": "Personne A"})
        self.assertEqual(self.d["coffre"]["artefacts"]["reste"], 500)
        self.assertEqual(self.d["coffre"]["mouvements"][0]["confie"], "Personne A")

    def test_champs_limites_a_leur_reserve(self):
        with self.assertRaisesRegex(ValueError, "objet"):
            coffre.ajouter_mouvement(self.d, retrait(objet="Objet A"))
        with self.assertRaisesRegex(ValueError, "confie"):
            coffre.ajouter_mouvement(self.d, retrait(confie="Personne A"))
        with self.assertRaisesRegex(ValueError, "teinte"):
            coffre.ajouter_mouvement(self.d, retrait(teinte=tid(self.d)))
        with self.assertRaisesRegex(ValueError, "texte"):
            coffre.ajouter_mouvement(self.d, retrait(texte=""))
        self.assertEqual(self.d["coffre"]["mouvements"], [])

    def test_mouvement_teinte(self):
        coffre.ajouter_mouvement(self.d, {"reserve": "teinte", "sens": "ajout", "quantite": 5,
                                          "texte": "Récolte d'essai", "teinte": tid(self.d)})
        self.assertEqual(self.d["coffre"]["teintes"][tid(self.d)]["quantite"], 55)
        self.assertEqual(self.d["coffre"]["mouvements"][0]["apres"], 55)

    def test_mouvement_sans_date_ni_date_jeu(self):
        d = {}
        coffre.initialiser(d, copy.deepcopy(DEPART))
        with self.assertRaisesRegex(ValueError, "fixez d'abord la date en jeu"):
            coffre.ajouter_mouvement(d, retrait())
        coffre.ajouter_mouvement(d, retrait(date="2019-05-01"))
        self.assertEqual(d["coffre"]["mouvements"][0]["date"], "2019-05-01")
        with self.assertRaisesRegex(ValueError, "date"):
            coffre.ajouter_mouvement(d, retrait(date="2019-02-30"))

    def test_operations_sans_coffre(self):
        with self.assertRaisesRegex(ValueError, "pas encore rempli"):
            coffre.ajouter_mouvement({}, retrait())
        self.assertIsNone(coffre.vue({}))

    def test_creer_teinte_avec_quantite(self):
        t = coffre.creer_teinte(self.d, {"nom": "Teinte B", "famille": "Famille 2", "coef": 5, "scellee": True,
                                         "quantite": 7, "texte": "Stock d'essai"})
        c = self.d["coffre"]
        self.assertEqual(c["teintes"][t]["quantite"], 7)
        self.assertEqual((c["mouvements"][0]["sens"], c["mouvements"][0]["apres"]), ("ajout", 7))
        with self.assertRaisesRegex(ValueError, "nom"):
            coffre.creer_teinte(self.d, {"nom": "teinte a", "famille": "Famille 1", "coef": 1, "scellee": False})
        self.assertEqual(len(c["teintes"]), 2)

    def test_creer_teinte_refusee_ne_laisse_rien(self):
        with self.assertRaisesRegex(ValueError, "texte"):
            coffre.creer_teinte(self.d, {"nom": "Teinte B", "famille": "Famille 2", "coef": 5, "scellee": True,
                                         "quantite": 7, "texte": ""})
        self.assertEqual(len(self.d["coffre"]["teintes"]), 1)
        self.assertEqual(self.d["coffre"]["mouvements"], [])

    def test_modifier_teinte_sans_quantite(self):
        self.assertEqual(coffre.vue(self.d)["teinte_valeur"], 100)
        coffre.modifier_teinte(self.d, tid(self.d), {"coef": 3})
        self.assertEqual(coffre.vue(self.d)["teinte_valeur"], 150)
        with self.assertRaisesRegex(ValueError, "champ inconnu"):
            coffre.modifier_teinte(self.d, tid(self.d), {"quantite": 9})
        with self.assertRaisesRegex(ValueError, "famille"):
            coffre.modifier_teinte(self.d, tid(self.d), {"famille": "Famille 9"})

    def _ligne(self, montant, sens="sort", active=True):
        return coffre.ecrire_ligne(self.d, None, {"nom": "Ligne d'essai", "montant": montant, "sens": sens,
                                                  "active": active})

    def test_avance_normale(self):
        l = self._ligne(100)
        self.assertEqual(coffre.vue(self.d)["avance"], {"mois": 10.0, "etat": "aise", "cas": "normal"})
        coffre.ecrire_ligne(self.d, l, {"nom": "Ligne d'essai", "montant": 250, "sens": "sort", "active": True})
        self.assertEqual(coffre.vue(self.d)["avance"], {"mois": 4.0, "etat": "serre", "cas": "normal"})
        coffre.ecrire_ligne(self.d, l, {"nom": "Ligne d'essai", "montant": 400, "sens": "sort", "active": True})
        self.assertEqual(coffre.vue(self.d)["avance"], {"mois": 2.5, "etat": "sec", "cas": "normal"})
        self.assertEqual(self.d["coffre"]["tass"]["solde"], 1000)  # aucune déduction automatique

    def test_avance_sans_charge(self):
        self.assertEqual(coffre.vue(self.d)["avance"], {"mois": None, "etat": None, "cas": "sans_charge"})

    def test_avance_couverte(self):
        self._ligne(100)
        self._ligne(100, "entre")
        self.assertEqual(coffre.vue(self.d)["avance"], {"mois": None, "etat": "aise", "cas": "couvert"})

    def test_avance_vide(self):
        self._ligne(100)
        coffre.ajouter_mouvement(self.d, retrait(quantite=1000))
        self.assertEqual(coffre.vue(self.d)["avance"]["etat"], "vide")
        l2 = {"d": {"date_jeu": "2019-04-21"}}
        coffre.initialiser(l2["d"], {**DEPART, "tass": {"depart": 0, "depart_date": "2019-04-16"}})
        self.assertEqual(coffre.vue(l2["d"])["avance"]["etat"], "vide")

    def test_ligne_inactive_ignoree(self):
        self._ligne(100, active=False)
        self.assertEqual(coffre.vue(self.d)["mois"], {"entre": 0, "sort": 0})

    def test_supprimer_ligne(self):
        l = self._ligne(100)
        coffre.supprimer_ligne(self.d, l)
        self.assertEqual(self.d["coffre"]["lignes"], {})
        with self.assertRaises(ValueError):
            coffre.supprimer_ligne(self.d, l)

    def test_paiement(self):
        champs = {"libelle": "Paiement d'essai", "montant": 50, "rythme": "mois", "jusquau": "2019-12-31",
                  "clos": False}
        p = coffre.ecrire_paiement(self.d, None, champs)
        coffre.ecrire_paiement(self.d, p, {**champs, "clos": True})
        self.assertTrue(self.d["coffre"]["paiements"][p]["clos"])
        self.assertEqual(len(self.d["coffre"]["paiements"]), 1)
        with self.assertRaisesRegex(ValueError, "rythme"):
            coffre.ecrire_paiement(self.d, None, {**champs, "rythme": "an"})
        self.assertEqual(self.d["coffre"]["tass"]["solde"], 1000)


class TestMagasinCoffre(unittest.TestCase):
    def test_magasin_campagne_porte_le_coffre(self):
        with tempfile.TemporaryDirectory() as tmp:
            m = Magasin(Path(tmp) / "data.json")
            c = m.campagne()
            self.assertIsNone(c["coffre"])
            c2 = m.initialiser_coffre(copy.deepcopy(DEPART))
            self.assertEqual(c2["coffre"]["tass"]["solde"], 1000)
            self.assertEqual(c2["version"], c["version"] + 1)
            with self.assertRaisesRegex(ValueError, "déjà rempli"):
                m.initialiser_coffre(copy.deepcopy(DEPART))
            self.assertEqual(m.campagne()["version"], c2["version"])


class TestRoutesCoffre(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.m = Magasin(Path(self.tmp.name) / "data.json")
        self.m.modifier_etat(date_jeu="2019-04-21")
        self.m.initialiser_coffre(copy.deepcopy(DEPART))
        self.srv =ThreadingHTTPServer(("127.0.0.1", 0), fabriquer_gestionnaire(self.m))
        self.url = f"http://127.0.0.1:{self.srv.server_address[1]}"
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.addCleanup(self.srv.server_close)
        self.addCleanup(self.srv.shutdown)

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

    def coffre(self):
        return self.m.lire()["coffre"]

    def test_post_mouvement(self):
        code, corps = self.appel("POST", "/coffre/mouvements", retrait())
        self.assertEqual(code, 201)
        self.assertEqual(corps["coffre"]["tass"]["solde"], 700)
        self.assertEqual(len(self.coffre()["mouvements"]), 1)

    def test_post_mouvement_refuse(self):
        v = self.m.lire()["version"]
        code, corps = self.appel("POST", "/coffre/mouvements", retrait(quantite=5000))
        self.assertEqual(code, 400)
        self.assertIn("il ne reste que", corps["erreur"])
        self.assertEqual(self.m.lire()["version"], v)

    def test_origine_etrangere_refusee(self):
        code, _ = self.appel("POST", "/coffre/mouvements", retrait(), origine="http://exemple.test")
        self.assertEqual(code, 403)
        self.assertEqual(self.coffre()["mouvements"], [])

    def test_corps_trop_grand(self):
        code, _ = self.appel("POST", "/coffre/mouvements", retrait(texte="x" * 150_000))
        self.assertEqual(code, 413)

    def test_post_teinte(self):
        code, corps = self.appel("POST", "/coffre/teintes", {"nom": "Teinte B", "famille": "Famille 2", "coef": 3,
                                                           "scellee": False, "quantite": 7, "texte": "Stock d'essai"})
        self.assertEqual(code, 201)
        self.assertEqual(len(corps["coffre"]["teintes"]), 2)
        self.assertEqual(corps["coffre"]["mouvements"][-1]["apres"], 7)

    def test_put_teinte(self):
        t = tid(self.m.lire())
        code, corps = self.appel("PUT", f"/coffre/teintes/{t}", {"nom": "Teinte renommée"})
        self.assertEqual(code, 200)
        self.assertEqual(corps["coffre"]["teintes"][t]["nom"], "Teinte renommée")
        code, corps = self.appel("PUT", "/coffre/teintes/t-inconnu", {"nom": "X"})
        self.assertEqual(code, 400)
        self.assertIn("identifiant inconnu", corps["erreur"])

    def test_lignes_cycle(self):
        ligne = {"nom": "Ligne d'essai", "montant": 40, "sens": "sort", "active": True}
        code, corps = self.appel("POST", "/coffre/lignes", ligne)
        self.assertEqual(code, 201)
        (lid,) = corps["coffre"]["lignes"]
        code, corps = self.appel("PUT", f"/coffre/lignes/{lid}", {**ligne, "montant": 60})
        self.assertEqual((code, corps["coffre"]["lignes"][lid]["montant"]), (200, 60))
        code, corps = self.appel("DELETE", f"/coffre/lignes/{lid}")
        self.assertEqual((code, corps["coffre"]["lignes"]), (200, {}))
        code, corps = self.appel("DELETE", f"/coffre/lignes/{lid}")
        self.assertEqual(code, 400)

    def test_paiements_cycle(self):
        p = {"libelle": "Paiement d'essai", "montant": 25, "rythme": "mois", "jusquau": "2020-01-01", "clos": False}
        code, corps = self.appel("POST", "/coffre/paiements", p)
        self.assertEqual(code, 201)
        (pid,) = corps["coffre"]["paiements"]
        code, corps = self.appel("PUT", f"/coffre/paiements/{pid}", {**p, "clos": True})
        self.assertEqual((code, corps["coffre"]["paiements"][pid]["clos"]), (200, True))
        self.assertEqual(corps["coffre"]["tass"]["solde"], 1000)

    def test_pas_de_route_pour_modifier_un_mouvement(self):
        self.appel("POST", "/coffre/mouvements", retrait())
        mid = self.coffre()["mouvements"][0]["id"]
        for methode in ("PUT", "DELETE"):
            code, _ = self.appel(methode, f"/coffre/mouvements/{mid}", {} if methode == "PUT" else None)
            self.assertEqual(code, 404)
        code, _ = self.appel("PUT", "/coffre/mouvements/m-aaaaaa", {})
        self.assertEqual(code, 404)
        self.assertEqual(len(self.coffre()["mouvements"]), 1)

    def test_aucune_route_n_initialise_le_coffre(self):
        for methode in ("POST", "PUT"):
            code, _ = self.appel(methode, "/coffre", copy.deepcopy(DEPART))
            self.assertEqual(code, 404)


class TestOutilsCoffre(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.m = Magasin(Path(self.tmp.name) / "data.json")
        self.m.modifier_etat(date_jeu="2019-04-21")
        self.n = 0

    def appel(self, outil, /, **args):
        self.n += 1
        return traiter_mcp(self.m, {"jsonrpc": "2.0", "id": self.n, "method": "tools/call",
                                    "params": {"name": outil, "arguments": args}})["result"]

    def remplir(self):
        self.m.initialiser_coffre(copy.deepcopy(DEPART))

    def test_outils_declares(self):
        par_nom = {o["name"]: o for o in OUTILS}
        self.assertTrue(par_nom["lire_coffre"]["annotations"]["readOnlyHint"])
        ajout = par_nom["ajouter_mouvement_coffre"]
        self.assertIs(ajout["inputSchema"]["additionalProperties"], False)
        self.assertEqual(set(ajout["inputSchema"]["required"]), {"reserve", "sens", "quantite"})
        self.assertEqual(set(ajout["inputSchema"]["properties"]),
                         {"reserve", "sens", "quantite", "texte", "date", "teinte", "objet", "confie"})
        self.assertEqual([n for n in par_nom if "coffre" in n], ["lire_coffre", "ajouter_mouvement_coffre"])

    def test_outil_lire_coffre_sans_coffre(self):
        r = self.appel("lire_coffre")
        self.assertNotIn("isError", r)
        self.assertEqual(r["structuredContent"], {"coffre": None})

    def test_outil_lire_coffre(self):
        self.remplir()
        for i in range(25):
            self.appel("ajouter_mouvement_coffre", reserve="tass", sens="retrait", quantite=1, texte=f"Retrait {i}")
        self.m.ecrire_paiement(None, {"libelle": "Ouvert", "montant": 5, "rythme": "mois", "jusquau": "2020-01-01",
                                      "clos": False})
        self.m.ecrire_paiement(None, {"libelle": "Terminé", "montant": 5, "rythme": "fois", "jusquau": "2020-01-01",
                                      "clos": True})
        r = self.appel("lire_coffre")
        self.assertNotIn("isError", r)
        c = r["structuredContent"]["coffre"]
        self.assertNotIn("mouvements", c)
        self.assertEqual(len(c["derniers_mouvements"]), 20)
        self.assertEqual(c["derniers_mouvements"][-1]["texte"], "Retrait 24")
        self.assertEqual(c["derniers_mouvements"][0]["texte"], "Retrait 5")
        self.assertEqual([p["libelle"] for p in c["paiements"].values()], ["Ouvert"])
        self.assertEqual(c["tass"]["solde"], 975)
        for cle in ("teintes", "teinte_unites", "mois", "avance", "lignes"):
            self.assertIn(cle, c)
        self.assertEqual(len(self.m.lire()["coffre"]["paiements"]), 2)  # le filtre ne touche pas aux données

    def test_outil_ajouter_mouvement(self):
        self.remplir()
        r = self.appel("ajouter_mouvement_coffre", reserve="tass", sens="retrait", quantite=300, texte="Essai")
        self.assertNotIn("isError", r)
        s = r["structuredContent"]
        self.assertEqual(s["mouvement"], self.m.lire()["coffre"]["mouvements"][0])
        self.assertEqual(s["id"], s["mouvement"]["id"])
        self.assertEqual(s["coffre"]["tass"]["solde"], 700)
        self.assertNotIn("mouvements", s["coffre"])
        self.assertEqual(s["coffre"]["derniers_mouvements"][-1]["id"], s["id"])
        v = self.m.lire()["version"]
        r = self.appel("ajouter_mouvement_coffre", reserve="tass", sens="retrait", quantite=5000, texte="Trop")
        self.assertTrue(r["isError"])
        self.assertIn("il ne reste que", r["content"][0]["text"])
        self.assertEqual(self.m.lire()["version"], v)

    def test_outil_renvoie_l_id_du_mouvement_cree(self):
        self.remplir()
        for i in range(3):
            r = self.appel("ajouter_mouvement_coffre", reserve="tass", sens="ajout", quantite=i + 1, texte=f"Ajout {i}")
            s = r["structuredContent"]
            self.assertEqual(s["mouvement"]["texte"], f"Ajout {i}")
            self.assertEqual(s["id"], self.m.lire()["coffre"]["mouvements"][i]["id"])
        self.assertEqual(self.m.ajouter_mouvement_coffre(retrait()), self.m.lire()["coffre"]["mouvements"][3]["id"])

    def test_outil_ajouter_mouvement_sans_coffre(self):
        r = self.appel("ajouter_mouvement_coffre", reserve="tass", sens="retrait", quantite=1, texte="x")
        self.assertTrue(r["isError"])
        self.assertIn("pas encore rempli", r["content"][0]["text"])


class TestRemplissage(unittest.TestCase):
    def setUp(self):
        import importlib.util
        spec = importlib.util.spec_from_file_location(
            "remplir_coffre", Path(__file__).resolve().parents[2] / "tools" / "remplir_coffre.py")
        self.script = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.script)
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.donnees = Path(self.tmp.name) / "data.json"
        self.donnees.write_text(json.dumps({"version": 3, "unites": {}, "date_jeu": "2019-04-21"}), encoding="utf-8")
        self.fichier = Path(self.tmp.name) / "coffre.json"
        self.fichier.write_text(json.dumps(self.doc()), encoding="utf-8")

    def doc(self) -> dict:
        return {"depart": copy.deepcopy(DEPART),
                "mouvements": [retrait(),
                               {"reserve": "teinte", "sens": "retrait", "quantite": 5, "texte": "Usage d'essai",
                                "teinte": "Teinte A"}],
                "lignes": [{"nom": "Ligne d'essai", "montant": 20, "sens": "sort", "active": True}],
                "paiements": [{"libelle": "Paiement d'essai", "montant": 10, "rythme": "mois",
                               "jusquau": "2019-12-31", "clos": False}]}

    def test_rejouer(self):
        d = self.script.rejouer(self.doc(), {"date_jeu": "2019-04-21"})
        c = d["coffre"]
        self.assertEqual(c["tass"]["solde"], 700)
        self.assertEqual(next(iter(c["teintes"].values()))["quantite"], 45)
        self.assertEqual((len(c["mouvements"]), len(c["lignes"]), len(c["paiements"])), (2, 1, 1))

    def test_rejouer_teinte_inconnue(self):
        doc = self.doc()
        doc["mouvements"][1]["teinte"] = "Teinte Fantôme"
        with self.assertRaisesRegex(ValueError, "Teinte Fantôme"):
            self.script.rejouer(doc, {"date_jeu": "2019-04-21"})

    def lancer(self, *args):
        """Appelle main() en capturant sa sortie ; renvoie (code, texte affiché)."""
        sortie = io.StringIO()
        with contextlib.redirect_stdout(sortie), contextlib.redirect_stderr(sortie):
            code = self.script.main(list(args))
        return code, sortie.getvalue()

    def test_ecrire_refuse_un_coffre_existant(self):
        args = [str(self.fichier), "--donnees", str(self.donnees), "--ecrire"]
        self.assertEqual(self.lancer(*args)[0], 0)
        avant = self.donnees.read_text(encoding="utf-8")
        self.assertEqual(json.loads(avant)["coffre"]["tass"]["solde"], 700)
        code, texte = self.lancer(*args)
        self.assertEqual(code, 2)
        self.assertIn("Le coffre est déjà rempli", texte)
        self.assertEqual(self.donnees.read_text(encoding="utf-8"), avant)

    def test_coffre_rempli_entre_l_apercu_et_l_ecriture(self):
        args = [str(self.fichier), "--donnees", str(self.donnees), "--ecrire"]
        self.assertEqual(self.lancer(*args)[0], 0)
        avant = self.donnees.read_text(encoding="utf-8")
        # l'aperçu croit le coffre vide (un autre processus l'a rempli entre-temps) : le verrou le refuse
        self.script.lire_donnees = lambda chemin: {"version": 3, "unites": {}, "date_jeu": "2019-04-21"}
        code, texte = self.lancer(*args)
        self.assertEqual(code, 2)
        self.assertIn("Le coffre est déjà rempli", texte)
        self.assertEqual(self.donnees.read_text(encoding="utf-8"), avant)

    def test_erreur_n_ecrit_rien(self):
        doc = self.doc()
        doc["mouvements"].append(retrait(quantite=99999))
        self.fichier.write_text(json.dumps(doc), encoding="utf-8")
        avant = self.donnees.read_text(encoding="utf-8")
        code, texte = self.lancer(str(self.fichier), "--donnees", str(self.donnees), "--ecrire")
        self.assertEqual(code, 1)
        self.assertIn("mouvement 3", texte)
        self.assertEqual(self.donnees.read_text(encoding="utf-8"), avant)
        self.assertFalse((self.donnees.parent / "sauvegardes").exists())

    def test_fichier_mal_forme_donne_un_message(self):
        self.fichier.write_text(json.dumps({"depart": copy.deepcopy(DEPART), "mouvements": [3]}), encoding="utf-8")
        code, texte = self.lancer(str(self.fichier), "--donnees", str(self.donnees), "--ecrire")
        self.assertEqual(code, 1)
        self.assertIn("Rien n'est écrit", texte)

    def test_sans_ecrire_ne_touche_pas_au_fichier(self):
        avant = self.donnees.read_text(encoding="utf-8")
        code, texte = self.lancer(str(self.fichier), "--donnees", str(self.donnees))
        self.assertEqual(code, 0)
        self.assertIn("Solde de tass : 700", texte)
        self.assertEqual(self.donnees.read_text(encoding="utf-8"), avant)
        self.assertEqual(sorted(p.name for p in self.donnees.parent.iterdir()), ["coffre.json", "data.json"])


if __name__ == "__main__":
    unittest.main()
