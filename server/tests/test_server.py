import io
import json
import os
import socket
import subprocess
import sys
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from unittest import mock
from http.server import ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import control_room_server  # noqa: E402
from control_room_server import Magasin, attribuer_insignes, fabriquer_gestionnaire, traiter_mcp  # noqa: E402

ICI = Path(__file__).resolve().parent.parent


class TestMagasin(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.TemporaryDirectory()
        self.m = Magasin(Path(self.dossier.name) / "d.json")

    def tearDown(self):
        self.dossier.cleanup()

    def test_creation_et_modification(self):
        self.assertEqual(self.m.public(), {"version": 0, "unites": {}, "date_jeu": ""})
        d = self.m.modifier("cercle", {"nom": "Cercle d'essai", "force": 3})
        self.assertEqual(d["version"], 1)
        self.assertEqual(d["unites"]["cercle"], {"nom": "Cercle d'essai", "force": 3, "statut": "disponible", "insigne": "e01"})
        d = self.m.modifier("cercle", {"statut": "engage", "retour": "2019-05-03"})
        self.assertEqual((d["version"], d["unites"]["cercle"]["force"]), (2, 3))

    def test_ecriture_echouee_ne_laisse_pas_de_temporaire(self):
        avant = self.m.chemin.read_bytes()
        with mock.patch.object(control_room_server.os, "replace", side_effect=PermissionError("tenu")),                 mock.patch.object(control_room_server.time, "sleep") as pause:
            with self.assertRaises(PermissionError):
                self.m.modifier("a", {"force": 1})
        self.assertEqual(pause.call_count, 5)  # 5 nouvelles tentatives après la première
        self.assertEqual(list(self.m.chemin.parent.glob("*.tmp")), [])
        self.assertEqual(self.m.chemin.read_bytes(), avant)

    def test_ecriture_retentee_si_le_fichier_est_tenu(self):
        vrai = os.replace
        appels = []

        def replace(src, dst):
            appels.append(src)
            if len(appels) < 3:
                raise PermissionError("tenu")
            return vrai(src, dst)
        with mock.patch.object(control_room_server.os, "replace", side_effect=replace),                 mock.patch.object(control_room_server.time, "sleep"):
            self.m.modifier("a", {"force": 1})
        self.assertEqual(len(appels), 3)
        self.assertEqual(self.m.lire()["unites"]["a"]["force"], 1)
        self.assertEqual(list(self.m.chemin.parent.glob("*.tmp")), [])

    def test_valeurs_refusees(self):
        for champs in ({"force": 5}, {"force": "3"}, {"force": True}, {"statut": "parti"}, {"nom": ""}, {"pirate": 1},
                       {"retour": "demain"}, {"membres": -1}, {"notes": "x" * 601}):
            with self.assertRaises(ValueError, msg=champs):
                self.m.modifier("a", champs)
        with self.assertRaises(ValueError):
            self.m.modifier("../x", {"force": 1})
        self.assertEqual(self.m.lire()["version"], 0)

    def test_champs_affichage(self):
        d = self.m.modifier("a", {"groupe": "Alliés fictifs", "composition": ["4 mages", "Arété 3"], "lieu": "Quartier fictif"})
        self.assertEqual(d["unites"]["a"]["composition"], ["4 mages", "Arété 3"])
        for champs in ({"composition": "pas une liste"}, {"composition": [""]}, {"lieu": "x" * 81}):
            with self.assertRaises(ValueError, msg=champs):
                self.m.modifier("a", champs)

    def test_ancien_fichier_sans_file(self):
        """Un fichier d'avant (avec seq et en_attente) est lu sans ces clés ; la première écriture les fait disparaître"""
        f = self.m.chemin
        f.write_text(json.dumps({"version": 3, "unites": {"a": {"nom": "A", "force": 1, "statut": "disponible", "insigne": "e01"}},
                                 "seq": 7, "en_attente": [{"seq": 7, "id": "a", "supprime": True}]}), encoding="utf-8")
        d = self.m.lire()
        self.assertNotIn("seq", d)
        self.assertNotIn("en_attente", d)
        self.assertIn("seq", json.loads(f.read_text(encoding="utf-8")))  # la lecture n'écrit pas
        self.m.modifier("a", {"force": 2})
        brut = json.loads(f.read_text(encoding="utf-8"))
        self.assertNotIn("seq", brut)
        self.assertNotIn("en_attente", brut)
        self.assertEqual(brut["unites"]["a"]["force"], 2)

    def test_suppression(self):
        self.m.modifier("a", {"force": 1})
        self.assertEqual(self.m.supprimer("a")["unites"], {})


CARTE = {
    "lieux": {
        "siege-essai": {"nom": "Lieu fictif", "type": "siege", "faction": "cercle", "lon": 2.35, "lat": 48.88,
                          "arr": 18, "texte": "Note du MJ", "texte_joueurs": "Le lieu fictif.", "pj": True},
        "porte-fictive": {"nom": "Porte fictive", "type": "porte", "faction": "cercle", "lon": 2.36, "lat": 48.89,
                            "arr": 18, "texte": "", "texte_joueurs": "", "pj": False}},
    "factions": {"cercle": {"nom": "Cercle fictif", "couleur": "#2f5aa8", "groupe": "Cercles", "motif": "", "ordre": 1}},
    "arrondissements": {"18": {"controle": "cercle", "pj": True, "titre": "Le 18e", "resume": ""}},
    "quartiers": {"72": {"ar": 18, "nom": "Quartier fictif", "controle": "cercle", "pj": True}}
}


class TestCarte(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.TemporaryDirectory()
        self.m = Magasin(Path(self.dossier.name) / "d.json")

    def tearDown(self):
        self.dossier.cleanup()

    def test_vide_puis_remplacee(self):
        neutres = {str(n): {"camp": None, "egalite": [], "tranche": False} for n in range(1, 21)}
        self.assertEqual(self.m.carte(), {"version": 0, "maj": "", "lieux": {}, "factions": {}, "arrondissements": {}, "quartiers": {},
                                          "camps": neutres})
        r = self.m.remplacer_carte(CARTE)
        self.assertEqual((r["version"], r["change"], r["lieux"]), (1, True, 2))
        c = self.m.carte()
        self.assertEqual(c["lieux"]["porte-fictive"]["pj"], False)
        self.assertTrue(c["maj"])
        # Même carte : rien ne change, la version reste
        self.assertEqual(self.m.remplacer_carte(CARTE)["change"], False)
        self.assertEqual(self.m.carte()["version"], 1)
        # Les unités ne sont pas touchées
        self.assertEqual(self.m.public()["unites"], {})

    def test_carte_refusee(self):
        import copy
        def avec(chemin, valeur):
            c = copy.deepcopy(CARTE); d = c
            for k in chemin[:-1]: d = d[k]
            d[chemin[-1]] = valeur
            return c
        mauvaises = [
            avec(["lieux", "siege-essai", "lon"], 3.5),          # hors de Paris
            avec(["lieux", "siege-essai", "type"], "chateau"),
            avec(["lieux", "siege-essai", "nom"], ""),
            avec(["lieux", "siege-essai", "pj"], "oui"),
            avec(["lieux", "../x"], CARTE["lieux"]["siege-essai"]),
            avec(["factions", "cercle", "couleur"], "bleu"),
            avec(["arrondissements", "21"], {"controle": "", "pj": False}),
            avec(["quartiers", "72", "ar"], 25),
            avec(["lieux", "siege-essai", "pirate"], 1),
            "pas une carte",
        ]
        for c in mauvaises:
            with self.assertRaises(ValueError, msg=str(c)[:80]):
                self.m.remplacer_carte(c)
        self.assertEqual(self.m.carte()["version"], 0)

    def test_champs_mj_quartier(self):
        import copy
        c = copy.deepcopy(CARTE)
        c["quartiers"] = {"5": {"ar": 2, "nom": "Quartier d'essai", "titre": "Titre d'essai", "resume": "Résumé d'essai",
                                "notes": "Note secrète du MJ", "statut": None}}
        self.m.remplacer_carte(c)
        q = self.m.carte()["quartiers"]["5"]
        self.assertEqual((q["titre"], q["resume"], q["notes"], q["statut"]), ("Titre d'essai", "Résumé d'essai", "Note secrète du MJ", ""))
        for champ, trop in (("titre", 121), ("resume", 3001), ("notes", 3001), ("statut", 41)):
            c["quartiers"]["5"][champ] = "x" * trop
            with self.assertRaises(ValueError, msg=champ):
                self.m.remplacer_carte(c)
            c["quartiers"]["5"][champ] = ""

    def test_champs_mj_arrondissement(self):
        import copy
        c = copy.deepcopy(CARTE)
        c["arrondissements"] = {"3": {"controle": "", "pj": False, "notes": "Note du MJ", "statut": "disputé", "lieux": "Marais, Temple"}}
        self.m.remplacer_carte(c)
        a = self.m.carte()["arrondissements"]["3"]
        self.assertEqual((a["notes"], a["statut"], a["lieux"]), ("Note du MJ", "disputé", "Marais, Temple"))
        for champ, trop in (("notes", 3001), ("statut", 41), ("lieux", 1001)):
            c["arrondissements"]["3"][champ] = "x" * trop
            with self.assertRaises(ValueError, msg=champ):
                self.m.remplacer_carte(c)
            c["arrondissements"]["3"][champ] = ""

    def test_ecrire_lieu(self):
        self.m.remplacer_carte(CARTE)
        v = self.m.carte()["version"]
        lieu = {"nom": "Lieu neuf", "type": "refuge", "lon": 2.3, "lat": 48.85}
        c = self.m.ecrire_element("lieux", "lieu-neuf", lieu)
        self.assertIn("lieu-neuf", c["lieux"])
        self.assertEqual(c["version"], v + 1)
        self.assertEqual(self.m.ecrire_element("lieux", "lieu-neuf", lieu)["version"], v + 1)

    def test_ecrire_lieu_garde_les_autres(self):
        self.m.remplacer_carte(CARTE)
        avant = self.m.carte()
        lieu = dict(CARTE["lieux"]["porte-fictive"], pj=True)
        c = self.m.ecrire_element("lieux", "porte-fictive", lieu)
        self.assertTrue(c["lieux"]["porte-fictive"]["pj"])
        for k in ("factions", "arrondissements", "quartiers"):
            self.assertEqual(c[k], avant[k])
        self.assertEqual(c["lieux"]["siege-essai"], avant["lieux"]["siege-essai"])

    def test_element_invalide(self):
        self.m.remplacer_carte(CARTE)
        v = self.m.carte()["version"]
        mauvais = [("lieux", "siege-essai", dict(CARTE["lieux"]["siege-essai"], lon=3.0)),
                   ("factions", "cercle", dict(CARTE["factions"]["cercle"], couleur="rouge")),
                   ("quartiers", "81", {"ar": 18, "nom": "Hors limites"})]
        for bloc, eid, doc in mauvais:
            with self.assertRaises(ValueError, msg=bloc):
                self.m.ecrire_element(bloc, eid, doc)
        with self.assertRaises(ValueError):
            self.m.ecrire_element("inconnu", "x", {})
        self.assertEqual(self.m.carte()["version"], v)

    def test_suppression_refusee_si_cite(self):
        self.m.remplacer_carte(CARTE)
        self.m.modifier("garde", {"nom": "Garde d'essai", "residence": "siege-essai"})
        with self.assertRaises(ValueError) as e:
            self.m.supprimer_element("lieux", "siege-essai")
        self.assertIn("unité Garde d'essai", str(e.exception))
        self.m.modifier("garde", {"residence": ""})
        self.m.modifier("sentinelle", {"nom": "Sentinelle d'essai", "repere": "siege-essai"})
        with self.assertRaises(ValueError) as e:
            self.m.supprimer_element("lieux", "siege-essai")
        self.assertIn("unité Sentinelle d'essai", str(e.exception))
        self.assertNotIn("Garde d'essai", str(e.exception))
        with self.assertRaises(ValueError) as e:
            self.m.supprimer_element("factions", "cercle")
        self.assertIn("lieu Lieu fictif", str(e.exception))
        self.assertIn("arrondissement 18", str(e.exception))
        self.assertIn("quartier 72", str(e.exception))
        c = self.m.supprimer_element("lieux", "porte-fictive")
        self.assertNotIn("porte-fictive", c["lieux"])
        with self.assertRaises(ValueError):
            self.m.supprimer_element("arrondissements", "18")

    def test_synchro_par_blocs(self):
        import copy
        self.m.remplacer_carte(CARTE)
        avant = copy.deepcopy(self.m.carte())
        self.assertTrue(avant["factions"] and avant["quartiers"] and avant["arrondissements"])
        self.m.remplacer_carte({"lieux": {}})
        c = self.m.carte()
        self.assertEqual(c["lieux"], {})
        for k in ("factions", "arrondissements", "quartiers"):
            self.assertEqual(c[k], avant[k], k)
        with self.assertRaises(ValueError) as e:
            self.m.remplacer_carte({"version": 9})
        self.assertIn("aucun bloc de carte envoyé", str(e.exception))

    def test_carte_renvoie_les_camps(self):
        self.m.remplacer_carte(CARTE)
        camps = self.m.carte()["camps"]
        self.assertEqual(camps["18"], {"camp": "Cercles", "egalite": [], "tranche": False})
        self.assertEqual(len(camps), 20)

    def test_camps_jamais_stockes(self):
        self.m.remplacer_carte(CARTE)
        self.assertNotIn("camps", self.m.lire()["carte"])

    def test_put_carte_avec_camps_relus(self):
        self.m.remplacer_carte(CARTE)
        version = self.m.carte()["version"]
        r = self.m.remplacer_carte(self.m.carte(), version)
        self.assertNotIn("camps", self.m.lire()["carte"])
        self.assertFalse(r["change"])
        self.assertEqual(self.m.carte()["version"], version)

    def test_ecrire_camp_d_un_arrondissement(self):
        self.m.remplacer_carte(CARTE)
        self.m.ecrire_element("arrondissements", "18", dict(CARTE["arrondissements"]["18"], camp="Cercles"))
        self.assertEqual(self.m.carte()["arrondissements"]["18"]["camp"], "Cercles")

    def test_camp_trop_long_refuse(self):
        self.m.remplacer_carte(CARTE)
        with self.assertRaises(ValueError) as e:
            self.m.ecrire_element("arrondissements", "18", dict(CARTE["arrondissements"]["18"], camp="x" * 41))
        self.assertIn("camp", str(e.exception))

    def test_synchro_sans_camp_garde_le_choix(self):
        self.m.remplacer_carte(CARTE)
        self.m.ecrire_element("arrondissements", "18", dict(CARTE["arrondissements"]["18"], camp="Cercles"))
        self.m.remplacer_carte({"arrondissements": {"18": {"controle": "cercle"}}}, self.m.carte()["version"])
        self.assertEqual(self.m.carte()["arrondissements"]["18"]["camp"], "Cercles")
        self.m.ecrire_element("arrondissements", "18", {"controle": "cercle", "titre": "Autre titre"})
        a = self.m.carte()["arrondissements"]["18"]
        self.assertEqual((a["camp"], a["titre"]), ("Cercles", "Autre titre"))

    def test_nouvelle_egalite_redemande_le_choix(self):
        q = lambda n, c: {"ar": 18, "nom": f"Q{n}", "controle": c, "pj": False}
        carte = {**CARTE, "factions": {**CARTE["factions"],
                 "ombre": {"nom": "Ombre fictive", "couleur": "#333333", "groupe": "Ombres", "motif": "", "ordre": 2}},
                 "quartiers": {"69": q(69, "ombre"), "70": q(70, "ombre"), "71": q(71, "cercle"), "72": q(72, "cercle")}}
        self.m.remplacer_carte(carte)
        self.assertEqual(self.m.carte()["camps"]["18"]["egalite"], ["Cercles", "Ombres"])
        self.m.ecrire_element("arrondissements", "18", dict(CARTE["arrondissements"]["18"], camp="Ombres"))
        self.assertTrue(self.m.carte()["camps"]["18"]["tranche"])
        # l'égalité disparaît : le choix est effacé
        self.m.ecrire_element("quartiers", "70", q(70, "cercle"))
        self.assertNotIn("camp", self.m.carte()["arrondissements"]["18"])
        # la même égalité revient : elle est de nouveau à trancher
        self.m.ecrire_element("quartiers", "70", q(70, "ombre"))
        self.assertEqual(self.m.carte()["camps"]["18"], {"camp": None, "egalite": ["Cercles", "Ombres"], "tranche": False})

    def test_camp_vide_efface_le_choix(self):
        self.m.remplacer_carte(CARTE)
        self.m.ecrire_element("arrondissements", "18", dict(CARTE["arrondissements"]["18"], camp="Cercles"))
        self.m.ecrire_element("arrondissements", "18", dict(CARTE["arrondissements"]["18"], camp=""))
        self.assertNotIn("camp", self.m.carte()["arrondissements"]["18"])
        self.m.ecrire_element("arrondissements", "18", dict(CARTE["arrondissements"]["18"], camp="Cercles"))
        self.m.remplacer_carte({"arrondissements": {"18": {"controle": "cercle", "camp": ""}}})
        self.assertNotIn("camp", self.m.carte()["arrondissements"]["18"])

    def test_sans_choix_pas_de_cle_camp(self):
        self.m.remplacer_carte(CARTE)
        for a in self.m.lire()["carte"]["arrondissements"].values():
            self.assertNotIn("camp", a)

    def test_donnees_sans_champ_camp(self):
        self.m.remplacer_carte(CARTE)
        brut = json.loads(self.m.chemin.read_text(encoding="utf-8"))
        brut["carte"]["arrondissements"]["18"].pop("camp", None)
        self.m.chemin.write_text(json.dumps(brut), encoding="utf-8")
        c = self.m.carte()
        self.assertIn("camps", c)
        self.assertNotIn("camp", c["arrondissements"]["18"])
        self.assertEqual(c["camps"]["18"]["camp"], "Cercles")


CARTE_DEPLOIEMENT = {
    "lieux": {
        "opera": {"nom": "Opéra Garnier", "type": "autre", "lon": 2.3316, "lat": 48.8719, "pj": True},
        "cave": {"nom": "Cave cachée", "type": "refuge", "lon": 2.35, "lat": 48.86, "pj": False}},
    "factions": {}, "arrondissements": {}, "quartiers": {}
}


class TestDeploiement(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.TemporaryDirectory()
        self.m = Magasin(Path(self.dossier.name) / "d.json")
        self.m.remplacer_carte(CARTE_DEPLOIEMENT)

    def tearDown(self):
        self.dossier.cleanup()

    def test_deployer_sur_lieu_revele(self):
        d = self.m.modifier("r-mercure", {"repere": "opera", "statut": "engage"})
        self.assertEqual(d["unites"]["r-mercure"]["repere"], "opera")

    def test_refus_lieu_cache_ou_inconnu(self):
        for lid in ("cave", "nulle-part"):
            with self.assertRaises(ValueError, msg=lid):
                self.m.modifier("r-mercure", {"repere": lid})
        with self.assertRaises(ValueError):
            self.m.modifier("r", {"residence": "nulle-part"})

    def test_residence_peut_etre_cachee(self):
        self.assertEqual(self.m.modifier("r", {"residence": "cave"})["unites"]["r"]["residence"], "cave")

    def test_statut_rappel_vide_repere(self):
        self.m.modifier("r", {"repere": "opera", "statut": "engage"})
        self.assertEqual(self.m.modifier("r", {"statut": "perdu"})["unites"]["r"]["repere"], "")

    def test_blesse_garde_repere(self):
        self.m.modifier("r", {"repere": "opera", "statut": "engage"})
        self.assertEqual(self.m.modifier("r", {"statut": "blesse"})["unites"]["r"]["repere"], "opera")

    def test_ecusson_deja_pris_refuse(self):
        self.m.modifier("a", {"nom": "A"})
        self.m.modifier("b", {"nom": "B"})
        pris = self.m.public()["unites"]["a"]["insigne"]
        with self.assertRaises(ValueError):
            self.m.modifier("b", {"insigne": pris})
        self.m.modifier("a", {"insigne": pris})  # garder le sien est permis

    def test_repere_seul_engage_l_unite(self):
        d = self.m.modifier("r", {"nom": "R", "repere": "opera"})
        self.assertEqual((d["unites"]["r"]["repere"], d["unites"]["r"]["statut"]), ("opera", "engage"))



class TestInsignes(unittest.TestCase):
    def test_planete_depuis_le_nom(self):
        u = {"a": {"nom": "Rédempteurs de Neptune", "groupe": "Rédempteurs"},
             "b": {"nom": "Rédempteur de Pluton (A. Exemple)", "groupe": "Rédempteurs"},
             "c": {"nom": "Rédempteurs de la Terre", "groupe": "Rédempteurs"}}
        self.assertTrue(attribuer_insignes(u))
        self.assertEqual([u[k]["insigne"] for k in "abc"], ["p8", "p9", "p3"])

    def test_ecussons_libres_dans_l_ordre(self):
        u = {"x": {"nom": "X", "insigne": "e01"}, "y": {"nom": "Y", "ordre": 2}, "z": {"nom": "Z", "ordre": 1}}
        attribuer_insignes(u)
        self.assertEqual((u["z"]["insigne"], u["y"]["insigne"]), ("e02", "e03"))

    def test_redempteur_sans_planete_prend_un_ecusson(self):
        u = {"a": {"nom": "Rédempteurs inconnus", "groupe": "Rédempteurs"}}
        attribuer_insignes(u)
        self.assertEqual(u["a"]["insigne"], "e01")

    def test_plus_d_ecusson_libre(self):
        u = {f"u{i}": {"nom": f"U{i}", "insigne": f"e{i:02d}"} for i in range(1, 31)}
        u["neuf"] = {"nom": "Neuf"}
        attribuer_insignes(u)
        self.assertEqual(u["neuf"]["insigne"], "")

    def test_insigne_existant_conserve(self):
        u = {"a": {"nom": "A", "insigne": "e07"}}
        self.assertFalse(attribuer_insignes(u))
        self.assertEqual(u["a"]["insigne"], "e07")

    def test_attribue_a_la_creation(self):
        with tempfile.TemporaryDirectory() as dossier:
            m = Magasin(Path(dossier) / "d.json")
            m.modifier("a", {"nom": "A"})
            m.modifier("b", {"nom": "B"})
            u = m.public()["unites"]
            self.assertEqual(sorted((u["a"]["insigne"], u["b"]["insigne"])), ["e01", "e02"])

    def test_attribue_au_demarrage(self):
        with tempfile.TemporaryDirectory() as dossier:
            f = Path(dossier) / "d.json"
            f.write_text(json.dumps({"version": 4, "unites": {"r": {"nom": "Rédempteurs de Mars", "groupe": "Rédempteurs"}}}), encoding="utf-8")
            d = Magasin(f).public()
            self.assertEqual((d["version"], d["unites"]["r"]["insigne"]), (5, "p4"))


class TestHTTP(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.dossier = tempfile.TemporaryDirectory()
        cls.m = Magasin(Path(cls.dossier.name) / "d.json")
        cls.srv = ThreadingHTTPServer(("127.0.0.1", 0), fabriquer_gestionnaire(cls.m))
        cls.url = f"http://127.0.0.1:{cls.srv.server_address[1]}"
        threading.Thread(target=cls.srv.serve_forever, daemon=True).start()

    @classmethod
    def tearDownClass(cls):
        cls.srv.shutdown()
        cls.srv.server_close()
        cls.dossier.cleanup()

    def appel(self, methode, chemin, corps=None, origine="http://localhost:30000"):
        req = urllib.request.Request(self.url + chemin, method=methode,
                                     data=json.dumps(corps).encode() if corps is not None else None,
                                     headers={"Content-Type": "application/json", **({"Origin": origine} if origine else {})})
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.loads(r.read() or b"{}"), r.headers
        except urllib.error.HTTPError as e:
            with e:  # referme la réponse d'erreur
                return e.code, json.loads(e.read() or b"{}"), e.headers

    def test_sante_et_cors(self):
        code, corps, entetes = self.appel("GET", "/sante")
        self.assertEqual((code, corps["ok"]), (200, True))
        self.assertEqual(entetes["Access-Control-Allow-Origin"], "http://localhost:30000")

    def test_ecriture_lecture(self):
        code, corps, _ = self.appel("PUT", "/unites/garde", {"nom": "Garde d'essai", "force": 2})
        self.assertEqual(code, 200)
        code, corps, _ = self.appel("GET", "/unites")
        self.assertEqual(corps["unites"]["garde"]["force"], 2)

    def test_carte(self):
        code, corps, _ = self.appel("PUT", "/carte", CARTE)
        self.assertEqual((code, corps["lieux"]), (200, 2))
        code, corps, _ = self.appel("GET", "/carte")
        self.assertEqual((code, corps["lieux"]["siege-essai"]["nom"]), (200, "Lieu fictif"))
        self.assertEqual(self.appel("PUT", "/carte", {"lieux": []})[0], 400)
        self.assertEqual(self.appel("GET", "/carte", origine="https://site-pirate.example")[0], 403)

    def test_carte_http_version(self):
        self.appel("PUT", "/carte", CARTE)
        v = self.appel("GET", "/carte")[1]["version"]
        self.assertEqual(self.appel("PUT", "/carte", {"lieux": {}, "version": v + 3})[0], 400)
        self.assertTrue(self.appel("GET", "/carte")[1]["lieux"])
        self.assertEqual(self.appel("PUT", "/carte", {"lieux": {}, "version": v})[0], 200)

    def test_carte_element(self):
        self.appel("PUT", "/carte", CARTE)
        lieu = {"nom": "Lieu neuf", "type": "refuge", "lon": 2.3, "lat": 48.85}
        code, corps, _ = self.appel("PUT", "/carte/lieux/lieu-neuf", lieu)
        self.assertEqual(code, 200)
        self.assertEqual(corps["lieux"]["lieu-neuf"]["nom"], "Lieu neuf")
        self.assertEqual(self.appel("PUT", "/carte/lieux/lieu-neuf", {"nom": "x", "type": "refuge", "lon": 3.0, "lat": 48.85})[0], 400)
        self.assertEqual(self.appel("PUT", "/carte/inconnu/x", lieu)[0], 404)
        self.assertEqual(self.appel("DELETE", "/carte/arrondissements/18")[0], 404)
        self.assertEqual(self.appel("DELETE", "/carte/factions/cercle")[0], 400)
        self.assertEqual(self.appel("DELETE", "/carte/lieux/lieu-neuf")[0], 200)
        gros = dict(lieu, texte="x" * 100_000)
        self.assertEqual(self.appel("PUT", "/carte/lieux/gros", gros)[0], 413)
        self.assertEqual(self.appel("PUT", "/carte/lieux/lieu-neuf", lieu, origine="https://site-pirate.example")[0], 403)

    def test_refus(self):
        self.assertEqual(self.appel("PUT", "/unites/garde", {"force": 99})[0], 400)
        self.assertEqual(self.appel("GET", "/unites", origine="https://site-pirate.example")[0], 403)
        self.assertEqual(self.appel("GET", "/ailleurs")[0], 404)

    DECISION = {"date": "2019-05-03", "titre": "Le cercle se réunit", "detail": "", "analyse": "", "fronts": []}

    def test_get_campagne(self):
        code, corps, _ = self.appel("GET", "/campagne")
        self.assertEqual(code, 200)
        for cle in ("version", "date_jeu", "dernier", "fronts", "decisions", "directions", "crises", "journal"):
            self.assertIn(cle, corps)

    def test_post_decision_puis_get(self):
        code, corps, _ = self.appel("POST", "/campagne/decisions", self.DECISION)
        self.assertEqual(code, 201)
        self.assertEqual(corps["campagne"]["decisions"][corps["id"]]["titre"], "Le cercle se réunit")
        code, relu, _ = self.appel("GET", "/campagne")
        self.assertEqual(relu["decisions"][corps["id"]]["titre"], "Le cercle se réunit")
        self.assertEqual(self.appel("POST", "/campagne/decisions", {**self.DECISION, "date": "demain"})[0], 400)
        self.assertEqual(self.appel("POST", "/campagne/crises", self.DECISION)[0], 404)

    def test_accents_aller_retour(self):
        titre = "« Le Cœur d’essai revient à Zoé » — é è à ç œ"
        code, corps, _ = self.appel("POST", "/campagne/decisions", {**self.DECISION, "titre": titre})
        self.assertEqual(code, 201)
        did = corps["id"]
        self.assertEqual(self.appel("GET", "/campagne")[1]["decisions"][did]["titre"], titre)
        fichier = json.loads(self.m.chemin.read_text(encoding="utf-8"))
        self.assertEqual(fichier["decisions"][did]["titre"], titre)

    def test_put_et_delete_document(self):
        front = {"titre": "Front d'essai", "groupe": "Urgent", "statut": "actif"}
        code, corps, _ = self.appel("PUT", "/campagne/fronts/essai", front)
        self.assertEqual((code, corps["fronts"]["essai"]["titre"]), (200, "Front d'essai"))
        self.assertEqual(self.appel("PUT", "/campagne/fronts/essai", {**front, "groupe": "Nul"})[0], 400)
        self.assertEqual(self.appel("PUT", "/campagne/fronts/../x", front)[0], 404)
        self.assertEqual(self.appel("PUT", "/campagne/inconnue/a", front)[0], 404)
        self.assertEqual(self.appel("DELETE", "/campagne/inconnue/a")[0], 404)
        code, corps, _ = self.appel("DELETE", "/campagne/fronts/essai")
        self.assertEqual((code, "essai" in corps["fronts"]), (200, False))

    FORCE_HTTP = {"nom": "Cercle d'essai", "groupe": "Traditions", "rang_nom": "Arété", "rang_base": 3,
                  "sous_groupes": [], "places": {"": {"3": 2}}, "alias": [], "a_part": [], "ordre": 1}
    OCCUPANT_HTTP = {"sous_groupe": "", "rang": 4, "nom": "Personnage inventé", "nature": "pnj",
                     "role": "", "cabale": "", "note": ""}

    def force_http(self, fid):
        self.assertEqual(self.appel("PUT", f"/campagne/forces/{fid}", self.FORCE_HTTP)[0], 200)

    def placer_http(self, fid):
        return self.appel("POST", "/campagne/occupants", {"occupant": {**self.OCCUPANT_HTTP, "force": fid}})

    def test_post_occupant_promotion(self):
        self.force_http("fpromo")
        code, corps, _ = self.placer_http("fpromo")
        self.assertEqual(code, 201)
        self.assertRegex(corps["id"], r"^o-[a-z0-9]{6}$")
        self.assertEqual(corps["campagne"]["forces"]["fpromo"]["places"], {"": {"3": 1, "4": 1}})
        self.assertEqual(corps["campagne"]["occupants"][corps["id"]]["rang"], 4)
        code, corps, _ = self.appel("POST", "/campagne/occupants",
                                    {"occupant": {**self.OCCUPANT_HTTP, "force": "fpromo", "nom": "Autre"},
                                     "mode": "en_plus"})
        self.assertEqual((code, corps["campagne"]["forces"]["fpromo"]["places"]), (201, {"": {"3": 1, "4": 2}}))

    def test_post_occupant_mode_inconnu_400(self):
        self.force_http("fmode")
        occ = {**self.OCCUPANT_HTTP, "force": "fmode"}
        self.assertEqual(self.appel("POST", "/campagne/occupants", {"occupant": occ, "mode": "magie"})[0], 400)
        self.assertEqual(self.appel("POST", "/campagne/occupants", {"occupant": occ, "pirate": 1})[0], 400)
        self.assertEqual(self.appel("POST", "/campagne/occupants", {"mode": "promotion"})[0], 400)
        self.assertEqual(self.appel("POST", "/campagne/occupants", {"occupant": "x"})[0], 400)

    def test_retirer_route(self):
        self.force_http("fretire")
        oid = self.placer_http("fretire")[1]["id"]
        self.assertEqual(self.appel("POST", f"/campagne/occupants/{oid}/retirer", {"place": "x"})[0], 400)
        self.assertEqual(self.appel("POST", f"/campagne/occupants/{oid}/retirer", {})[0], 400)
        code, corps, _ = self.appel("POST", f"/campagne/occupants/{oid}/retirer", {"place": "liberer"})
        self.assertEqual(code, 200)
        self.assertNotIn(oid, corps["occupants"])
        self.assertEqual(corps["forces"]["fretire"]["places"], {"": {"3": 2, "4": 0}})
        self.assertEqual(self.appel("POST", "/campagne/occupants/o-inconnu/retirer", {"place": "liberer"})[0], 400)

    def test_deplacer_route(self):
        self.force_http("fdepl")
        oid = self.placer_http("fdepl")[1]["id"]
        code, corps, _ = self.appel("POST", f"/campagne/occupants/{oid}/deplacer", {"rang": 5, "sous_groupe": ""})
        self.assertEqual(code, 200)
        self.assertEqual(corps["occupants"][oid]["rang"], 5)
        self.assertEqual(corps["forces"]["fdepl"]["places"], {"": {"3": 1, "4": 0, "5": 1}})
        self.assertEqual(self.appel("POST", f"/campagne/occupants/{oid}/deplacer", {"rang": 99})[0], 400)

    def test_put_occupant_generique_400(self):
        self.force_http("fput")
        oid = self.placer_http("fput")[1]["id"]
        occ = {**self.OCCUPANT_HTTP, "force": "fput"}
        code, corps, _ = self.appel("PUT", "/campagne/occupants/o-manuel", occ)
        self.assertEqual(code, 400)
        self.assertIn("id inconnu", corps["erreur"])
        code, corps, _ = self.appel("PUT", f"/campagne/occupants/{oid}", {**occ, "rang": 5})
        self.assertEqual(code, 400)
        self.assertIn("utilise deplacer", corps["erreur"])
        code, corps, _ = self.appel("PUT", f"/campagne/occupants/{oid}", {**occ, "role": "Chef"})
        self.assertEqual((code, corps["occupants"][oid]["role"]), (200, "Chef"))
        self.assertEqual(corps["forces"]["fput"]["places"], {"": {"3": 1, "4": 1}})

    def test_places_route_delta(self):
        self.force_http("fplaces")
        code, corps, _ = self.appel("POST", "/campagne/forces/fplaces/places",
                                    {"sous_groupe": "", "rang": 3, "delta": 2})
        self.assertEqual((code, corps["forces"]["fplaces"]["places"][""]["3"]), (200, 4))
        for delta in (-5, 100, "1"):
            self.assertEqual(self.appel("POST", "/campagne/forces/fplaces/places",
                                        {"sous_groupe": "", "rang": 3, "delta": delta})[0], 400)
        self.assertEqual(self.appel("POST", "/campagne/forces/inconnue/places",
                                    {"sous_groupe": "", "rang": 3, "delta": 1})[0], 400)

    def test_delete_occupant_400(self):
        self.force_http("fsuppr")
        oid = self.placer_http("fsuppr")[1]["id"]
        code, corps, _ = self.appel("DELETE", f"/campagne/occupants/{oid}")
        self.assertEqual(code, 400)
        self.assertIn("retirer", corps["erreur"])
        self.assertEqual(self.appel("DELETE", "/campagne/forces/fsuppr")[0], 400)  # encore citée

    def test_corps_trop_grand(self):
        gros = {"titre": "x" * 100_000, "groupe": "Urgent", "statut": "actif"}
        self.assertEqual(self.appel("PUT", "/campagne/fronts/gros", gros)[0], 413)

    def test_put_etat(self):
        code, corps, _ = self.appel("PUT", "/etat", {"date_jeu": "2019-06-01"})
        self.assertEqual((code, corps["date_jeu"]), (200, "2019-06-01"))
        self.assertEqual(self.appel("GET", "/campagne")[1]["date_jeu"], "2019-06-01")

    def test_put_etat_hors_campagne(self):
        self.assertEqual(self.appel("PUT", "/etat", {"date_jeu": "2025-01-01"})[0], 400)
        self.assertEqual(self.appel("PUT", "/etat", ["pas", "un", "objet"])[0], 400)

    def front_chaud_http(self, fid, valeur=60):
        self.appel("PUT", "/etat", {"date_jeu": "2019-06-01"})
        self.appel("PUT", f"/campagne/fronts/{fid}", {"titre": "Front d'essai", "groupe": "Urgent", "statut": "actif"})
        self.m.regler_chaleur(fid, {"valeur": valeur})

    def test_post_chaleur(self):
        self.front_chaud_http("fchaud")
        code, corps, _ = self.appel("POST", "/campagne/fronts/fchaud/chaleur", {"delta": -12})
        self.assertEqual((code, corps["chaleurs"]["fchaud"]), (200, 48))
        self.assertEqual(self.appel("POST", "/campagne/fronts/fchaud/chaleur", {"valeur": 10, "delta": 1})[0], 400)
        self.assertEqual(self.appel("POST", "/campagne/fronts/inconnu/chaleur", {"delta": 1})[0], 400)
        code, corps, _ = self.appel("POST", "/campagne/fronts/fchaud/chaleur", {"vitesse": "arret"})
        self.assertEqual((code, corps["fronts"]["fchaud"]["vitesse"]), (200, "arret"))

    def test_put_chauffe(self):
        code, corps, _ = self.appel("PUT", "/chauffe", {"jours_plein": 28})
        self.assertEqual((code, corps["reglages_chauffe"]["jours_plein"]), (200, 28))
        self.assertEqual(self.appel("PUT", "/chauffe", {"jours_plein": 0})[0], 400)
        self.assertEqual(self.appel("PUT", "/chauffe", {})[0], 400)
        self.appel("PUT", "/chauffe", {"jours_plein": 14})

    def test_origine_tauri_acceptee(self):
        for origine in ("http://tauri.localhost", "https://tauri.localhost", "tauri://localhost"):
            code, _, entetes = self.appel("GET", "/campagne", origine=origine)
            self.assertEqual(code, 200, origine)
            self.assertEqual(entetes["Access-Control-Allow-Origin"], origine)
        self.assertIn("POST", self.appel("GET", "/sante", origine="tauri://localhost")[2]["Access-Control-Allow-Methods"])

    def test_origine_etrangere_refusee(self):
        for origine in ("https://exemple.com", "http://tauri.localhost.evil.com", "http://evil.com/tauri.localhost",
                        "tauri://localhost.evil.com", "http://localhost.evil.com", "ftp://tauri.localhost"):
            for methode, chemin in (("GET", "/campagne"), ("POST", "/campagne/decisions"), ("PUT", "/etat"),
                                    ("POST", "/campagne/fronts/a/chaleur"), ("PUT", "/chauffe"),
                                    ("DELETE", "/campagne/fronts/a"), ("OPTIONS", "/campagne")):
                self.assertEqual(self.appel(methode, chemin, {}, origine=origine)[0], 403, (origine, methode))

    def test_content_length_negatif(self):
        for chemin in ("/campagne/fronts/a", "/carte", "/unites/a", "/etat"):
            with socket.create_connection(self.srv.server_address, timeout=5) as c:
                c.sendall(f"PUT {chemin} HTTP/1.0\r\nContent-Length: -1\r\n\r\n".encode())
                self.assertTrue(c.recv(100).startswith(b"HTTP/1.0 400"), chemin)

    def test_preflight_origine_tauri(self):
        code, _, entetes = self.appel("OPTIONS", "/campagne", origine="tauri://localhost")
        self.assertEqual((code, entetes["Access-Control-Allow-Origin"]), (204, "tauri://localhost"))

    def test_verrou_indisponible_503(self):
        cas = (("GET", "/campagne", "campagne"), ("PUT", "/campagne/fronts/a", "ecrire_document"),
               ("POST", "/campagne/decisions", "creer_decision"), ("DELETE", "/campagne/fronts/a", "supprimer_document"),
               ("PUT", "/etat", "modifier_etat"), ("GET", "/unites", "public"),
               ("POST", "/campagne/fronts/a/chaleur", "regler_chaleur"), ("PUT", "/chauffe", "regler_chauffe"))
        for methode, chemin, nom in cas:
            with mock.patch.object(Magasin, nom, side_effect=TimeoutError("verrou")):
                code, corps, _ = self.appel(methode, chemin, {"date_jeu": "2019-06-01"} if methode != "GET" else None)
            self.assertEqual(code, 503, (methode, chemin))
            self.assertIn("erreur", corps)

    def test_disque_en_erreur_ou_donnees_illisibles_503(self):
        for erreur in (OSError("disque plein"), control_room_server.DonneesIllisibles(Path("d.json"), "JSON invalide")):
            with mock.patch.object(Magasin, "campagne", side_effect=erreur):
                code, corps, _ = self.appel("GET", "/campagne")
            self.assertEqual(code, 503, erreur)
            self.assertIn("erreur", corps)

    def test_put_etat_refuse_les_cles_inconnues(self):
        code, corps, _ = self.appel("PUT", "/etat", {"date_jeu": "2019-06-01", "pirate": 1})
        self.assertEqual(code, 400)
        self.assertIn("pirate", corps["erreur"])


class TestDiffusion(unittest.TestCase):
    setUpClass = classmethod(TestHTTP.setUpClass.__func__)
    tearDownClass = classmethod(TestHTTP.tearDownClass.__func__)
    appel = TestHTTP.appel

    def test_diffusion_carte(self):
        version = self.appel("GET", "/campagne")[1]["version"]
        c1, a, _ = self.appel("POST", "/diffusion", {"quoi": "carte"})
        c2, b, _ = self.appel("POST", "/diffusion", {"quoi": "carte"})
        self.assertEqual((c1, c2, a["seq"], b["seq"], b["quoi"]), (201, 201, a["seq"], a["seq"] + 1, "carte"))
        self.assertRegex(b["quand"], r"^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$")
        self.assertEqual(self.appel("GET", "/diffusion")[1], b)
        self.assertEqual(self.appel("GET", "/campagne")[1]["version"], version)

    def test_diffusion_lieu(self):
        lieu = {"nom": "Opéra", "type": "node", "faction": "", "lon": 2.3316, "lat": 48.872,
                "arr": 9, "texte": "", "texte_joueurs": "", "pj": True}
        self.assertEqual(self.appel("PUT", "/carte/lieux/opera", lieu)[0], 200)
        avant = self.appel("GET", "/diffusion")[1]["seq"]
        code, corps, _ = self.appel("POST", "/diffusion", {"quoi": "lieu", "lieu": "opera"})
        self.assertEqual((code, corps["seq"], corps["quoi"], corps["lieu"], corps["image"]),
                         (201, avant + 1, "lieu", "opera", ""))
        self.assertEqual(self.appel("GET", "/diffusion")[1], corps)
        code, corps, _ = self.appel("POST", "/diffusion", {"quoi": "carte"})
        self.assertEqual((code, corps["lieu"]), (201, ""))

    def test_diffusion_lieu_refusee(self):
        cache = {"nom": "Caché", "type": "node", "faction": "", "lon": 2.3, "lat": 48.86,
                 "arr": 1, "texte": "", "texte_joueurs": "", "pj": False}
        self.assertEqual(self.appel("PUT", "/carte/lieux/cache", cache)[0], 200)
        avant = self.appel("GET", "/diffusion")[1]
        attendu = "lieu : identifiant de lieu attendu"
        for corps in ({"quoi": "lieu"}, {"quoi": "lieu", "lieu": 3}, {"quoi": "lieu", "lieu": ""}):
            code, rep, _ = self.appel("POST", "/diffusion", corps)
            self.assertEqual((code, rep["erreur"]), (400, attendu), corps)
        code, rep, _ = self.appel("POST", "/diffusion", {"quoi": "lieu", "lieu": "nulle-part"})
        self.assertEqual((code, rep["erreur"]), (400, "lieu : nulle-part inconnu"))
        code, rep, _ = self.appel("POST", "/diffusion", {"quoi": "lieu", "lieu": "cache"})
        self.assertEqual((code, rep["erreur"]), (400, "lieu : cache n'est pas révélé aux joueurs"))
        self.assertEqual(self.appel("GET", "/diffusion")[1], avant)

    def test_diffusion_initiale_puis_premier_envoi(self):
        m = Magasin(Path(self.dossier.name) / "autre.json")
        srv = ThreadingHTTPServer(("127.0.0.1", 0), fabriquer_gestionnaire(m))
        threading.Thread(target=srv.serve_forever, daemon=True).start()
        self.addCleanup(srv.server_close)
        self.addCleanup(srv.shutdown)
        url = f"http://127.0.0.1:{srv.server_address[1]}/diffusion"
        with urllib.request.urlopen(url) as r:
            self.assertEqual(json.loads(r.read()), {"seq": 0, "quoi": "", "quand": "", "image": "", "lieu": ""})
        req = urllib.request.Request(url, method="POST", data=b'{"quoi": "carte"}',
                                     headers={"Content-Type": "application/json"})
        with urllib.request.urlopen(req) as r:
            self.assertEqual(json.loads(r.read())["seq"], 1)

    def test_diffusion_refusee(self):
        avant = self.appel("GET", "/diffusion")[1]
        code, corps, _ = self.appel("POST", "/diffusion", {"quoi": "musique"})
        self.assertEqual((code, corps["erreur"]), (400, "quoi : valeur parmi carte, image, lieu"))
        self.assertEqual(self.appel("POST", "/diffusion", {})[0], 400)
        self.assertEqual(self.appel("POST", "/diffusion", {"quoi": "carte"}, origine="https://site-pirate.example")[0], 403)
        self.assertEqual(self.appel("GET", "/diffusion", origine="https://site-pirate.example")[0], 403)
        self.assertEqual(self.appel("GET", "/diffusion")[1], avant)

    def test_diffusion_image(self):
        chemin = "campaign-console/portraits/0123456789abcdef.png"
        avant = self.appel("GET", "/diffusion")[1]["seq"]
        code, corps, _ = self.appel("POST", "/diffusion", {"quoi": "image", "image": chemin})
        self.assertEqual((code, corps["seq"], corps["quoi"], corps["image"]), (201, avant + 1, "image", chemin))
        self.assertEqual(self.appel("GET", "/diffusion")[1], corps)

    def test_diffusion_image_refusee(self):
        avant = self.appel("GET", "/diffusion")[1]
        for corps in ({"quoi": "image", "image": "../x.jpg"},
                      {"quoi": "image", "image": "C:/x.jpg"},
                      {"quoi": "image", "image": "campaign-console/portraits/x.gif"},
                      {"quoi": "image", "image": "campaign-console/portraits/0123456789ABCDEF.png"},
                      {"quoi": "image", "image": 12},
                      {"quoi": "image", "image": "campaign-console/portraits/" + "a" * 200 + ".png"},
                      {"quoi": "image"}):
            code, rep, _ = self.appel("POST", "/diffusion", corps)
            self.assertEqual(code, 400, corps)
            self.assertIn("image", rep["erreur"])
        self.assertEqual(self.appel("GET", "/diffusion")[1], avant)

    def test_diffusion_carte_sans_image(self):
        code, corps, _ = self.appel("POST", "/diffusion", {"quoi": "carte", "image": "campaign-console/portraits/0123456789abcdef.png"})
        self.assertEqual((code, corps["image"]), (201, ""))
        self.assertEqual(self.appel("GET", "/diffusion")[1]["image"], "")


class TestMCP(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.TemporaryDirectory()
        self.m = Magasin(Path(self.dossier.name) / "d.json")

    def tearDown(self):
        self.dossier.cleanup()

    def test_outils(self):
        r = traiter_mcp(self.m, {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}})
        self.assertEqual(r["result"]["serverInfo"]["name"], "control-room")
        self.assertIsNone(traiter_mcp(self.m, {"jsonrpc": "2.0", "method": "notifications/initialized"}))
        noms = [o["name"] for o in traiter_mcp(self.m, {"jsonrpc": "2.0", "id": 2, "method": "tools/list"})["result"]["tools"]]
        self.assertEqual(r["result"]["serverInfo"]["version"], "1.2.0")
        self.assertEqual(noms, ["lister_unites", "modifier_unite", "etat_serveur_foundry", "lancer_serveur_foundry",
                                "lire_carte", "synchroniser_carte", "lire_campagne", "lire_forces", "ecrire_force",
                                "modifier_places", "placer_occupant", "modifier_occupant", "retirer_occupant",
                                "deplacer_occupant", "lire_coffre", "ajouter_mouvement_coffre", "lire_missions",
                                "suivre_mission", "noter_jet_mission", "modifier_jet_mission", "supprimer_jet_mission",
                                "terminer_mission", "ajouter_decision",
                                "regler_chaleur", "modifier_front", "modifier_date_jeu"])
        self.assertNotIn("synchroniser_reserve", noms)
        r = traiter_mcp(self.m, {"jsonrpc": "2.0", "id": 3, "method": "tools/call",
                                 "params": {"name": "modifier_unite", "arguments": {"id": "a", "force": 4}}})
        self.assertEqual(r["result"]["structuredContent"]["unites"]["a"]["force"], 4)
        r = traiter_mcp(self.m, {"jsonrpc": "2.0", "id": 4, "method": "tools/call",
                                 "params": {"name": "modifier_unite", "arguments": {"id": "a", "force": 5}}})
        self.assertTrue(r["result"]["isError"])

    def outil(self, nom, arguments=None):
        return traiter_mcp(self.m, {"jsonrpc": "2.0", "id": 9, "method": "tools/call",
                                    "params": {"name": nom, "arguments": arguments or {}}})["result"]

    def test_outils_campagne(self):
        r = self.outil("modifier_date_jeu", {"date_jeu": "2019-06-01"})
        self.assertEqual(r["structuredContent"]["date_jeu"], "2019-06-01")
        r = self.outil("ajouter_decision", {"titre": "Décision d'essai"})
        self.assertNotIn("isError", r)
        sortie = r["structuredContent"]
        self.assertEqual(sortie["decision"]["date"], "2019-06-01")
        self.assertIn(sortie["id"], self.outil("lire_campagne")["structuredContent"]["decisions"])
        r = self.outil("ajouter_decision", {"titre": "Autre", "date": "2019-07-02"})
        self.assertEqual(r["structuredContent"]["decision"]["date"], "2019-07-02")

    def test_outil_regler_chaleur(self):
        self.m.modifier_etat(date_jeu="2019-06-01")
        self.m.ecrire_document("fronts", "f1", {"titre": "Front d'essai", "groupe": "Urgent", "statut": "actif"})
        r = self.outil("regler_chaleur", {"front": "f1", "valeur": 40})
        self.assertNotIn("isError", r)
        self.assertEqual(r["structuredContent"], {"front": "f1", "chaleur": 40, "vitesse": "rapide"})
        self.assertTrue(self.outil("regler_chaleur", {"front": "inconnu", "valeur": 40})["isError"])
        r = self.outil("regler_chaleur", {"front": ["f1"], "valeur": 1})
        self.assertTrue(r["isError"])
        self.assertEqual(r["content"][0]["text"], "front : identifiant de front attendu")

    def test_outil_modifier_front(self):
        self.m.modifier_etat(date_jeu="2019-06-01")
        self.m.ecrire_document("fronts", "f1", {"titre": "Front d'essai", "groupe": "Urgent", "statut": "actif",
                                                "resume": "Ancien", "missions": ["M"], "voies": ["V"]})
        self.m.regler_chaleur("f1", {"valeur": 40})
        presages = [{"t": "Présage neuf", "prevu": "2019-07-01"}, {"t": "Fin", "prevu": "2019-09", "fin": True}]
        r = self.outil("modifier_front", {"front": "f1", "resume": "Nouveau", "voies": ["A", "B"], "presages": presages})
        self.assertNotIn("isError", r)
        f = r["structuredContent"]["front"]
        self.assertEqual((f["titre"], f["resume"], f["missions"], f["voies"]), ("Front d'essai", "Nouveau", ["M"], ["A", "B"]))
        self.assertEqual(f["presages"][1], {"t": "Fin", "prevu": "2019-09", "fait": False, "bloque": False, "fin": True, "date": ""})
        self.assertEqual((f["chaleur"], f["vitesse"]), (40, "rapide"))
        self.assertEqual(r["structuredContent"]["chaleur"], 40)
        self.assertEqual(self.m.campagne()["fronts"]["f1"]["resume"], "Nouveau")
        self.assertTrue(self.outil("modifier_front", {"front": "inconnu", "resume": "x"})["isError"])
        self.assertTrue(self.outil("modifier_front", {"front": "f1"})["isError"])
        self.assertTrue(self.outil("modifier_front", {"front": "f1", "chaleur": 90})["isError"])
        self.assertTrue(self.outil("modifier_front", {"front": "f1", "presages": [{"prevu": "2019-07-01"}]})["isError"])
        self.assertEqual(self.m.campagne()["chaleurs"]["f1"], 40)

    def test_synchroniser_carte_par_blocs(self):
        self.m.remplacer_carte(CARTE)
        v = self.m.carte()["version"]
        r = self.outil("synchroniser_carte", {"lieux": {}, "version": v})
        self.assertNotIn("isError", r)
        c = self.m.carte()
        self.assertEqual(c["lieux"], {})
        self.assertIn("cercle", c["factions"])
        outil = next(o for o in traiter_mcp(self.m, {"jsonrpc": "2.0", "id": 2, "method": "tools/list"})["result"]["tools"]
                     if o["name"] == "synchroniser_carte")
        self.assertIs(outil["annotations"]["destructiveHint"], True)
        self.assertEqual(outil["inputSchema"]["required"], ["version"])
        self.assertTrue(self.outil("synchroniser_carte", {})["isError"])

    def test_synchroniser_carte_version_obsolete(self):
        self.m.remplacer_carte(CARTE)
        v = self.m.carte()["version"]
        avant = self.m.carte()
        r = self.outil("synchroniser_carte", {"lieux": {}, "version": v - 1})
        self.assertTrue(r["isError"])
        self.assertIn(f"version {v}", r["content"][0]["text"])
        self.assertIn("lire_carte", r["content"][0]["text"])
        self.assertEqual(self.m.carte(), avant)
        r = self.outil("synchroniser_carte", {"lieux": {}})
        self.assertTrue(r["isError"])
        self.assertEqual(self.m.carte(), avant)

    def test_remplacer_carte_version_lue(self):
        self.m.remplacer_carte(CARTE)
        v = self.m.carte()["version"]
        with self.assertRaises(ValueError) as e:
            self.m.remplacer_carte({"lieux": {}}, version_lue=v + 1)
        self.assertIn("a changé", str(e.exception))
        self.assertTrue(self.m.carte()["lieux"])
        self.m.remplacer_carte({"lieux": {}}, version_lue=v)
        self.assertEqual(self.m.carte()["lieux"], {})

    def test_decision_sans_date_ni_date_jeu(self):
        r = self.outil("ajouter_decision", {"titre": "Sans date"})
        self.assertTrue(r["isError"])
        self.assertIn("date", r["content"][0]["text"])

    def test_erreurs_outils_campagne(self):
        self.assertTrue(self.outil("modifier_date_jeu", {"date_jeu": "pas une date"})["isError"])
        self.assertTrue(self.outil("modifier_date_jeu", {})["isError"])
        self.assertTrue(self.outil("modifier_date_jeu", {"date_jeu": None})["isError"])
        self.assertTrue(self.outil("ajouter_decision", {"titre": "", "date": "2019-06-01"})["isError"])
        with mock.patch.object(Magasin, "campagne", side_effect=TimeoutError("verrou")):
            r = self.outil("lire_campagne")
        self.assertTrue(r["isError"])
        self.assertIn("verrou", r["content"][0]["text"])

    def test_donnees_illisibles_isError(self):
        self.m.chemin.write_text("pas du json", encoding="utf-8")
        for nom in ("lire_campagne", "lister_unites"):
            r = self.outil(nom)
            self.assertTrue(r["isError"], nom)
            self.assertTrue(r["content"][0]["text"])

    def test_boucle_stdio_survit_a_une_erreur_interne(self):
        entree = "\n".join(json.dumps(m) for m in [
            {"jsonrpc": "2.0", "id": 1, "method": "ping"},
            {"jsonrpc": "2.0", "id": 2, "method": "ping"}]) + "\n"
        vrai = control_room_server.traiter_mcp
        appels = []

        def fantome(magasin, message):
            appels.append(message["id"])
            if message["id"] == 1:
                raise RuntimeError("boum")
            return vrai(magasin, message)

        with mock.patch.object(control_room_server, "traiter_mcp", fantome),                 mock.patch("sys.stdin", io.StringIO(entree)), mock.patch("sys.stdout", io.StringIO()) as sortie:
            control_room_server.lancer_mcp(self.m)
        lignes = [json.loads(l) for l in sortie.getvalue().splitlines()]
        self.assertEqual(appels, [1, 2])
        self.assertEqual(lignes[0]["error"]["code"], -32603)
        self.assertEqual(lignes[1]["result"], {})

    def test_processus_stdio(self):
        """Le vrai processus, comme l'application Claude le lance"""
        entree = "\n".join(json.dumps(m) for m in [
            {"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {"protocolVersion": "2025-06-18"}},
            {"jsonrpc": "2.0", "method": "notifications/initialized"},
            {"jsonrpc": "2.0", "id": 2, "method": "tools/call", "params": {"name": "lister_unites", "arguments": {}}}]) + "\n"
        p = subprocess.run([sys.executable, str(ICI / "control_room_server.py"), "mcp", "--donnees", str(self.m.chemin)],
                           input=entree, capture_output=True, text=True, encoding="utf-8", timeout=20)
        lignes = [json.loads(l) for l in p.stdout.splitlines() if l.strip()]
        self.assertEqual([l["id"] for l in lignes], [1, 2])
        self.assertEqual(lignes[1]["result"]["structuredContent"]["unites"], {})


if __name__ == "__main__":
    unittest.main()
