import contextlib
import io
import json
import os
import shutil
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

RACINE = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(RACINE / "server"))
sys.path.insert(0, str(RACINE / "tools"))
from campagne import valider_front  # noqa: E402
from control_room_server import SAUVEGARDE  # noqa: E402
import migrer_artefacts  # noqa: E402
import verifier_migration  # noqa: E402
from migrer_artefacts import construire_donnees, main, migrer  # noqa: E402

FRONT = {"titre": "La Brume", "code": "F1", "groupe": "Urgent", "statut": "actif", "ordre": 2.5,
         "resume": "Une brume monte.", "echec": "", "missions": ["Veiller"], "voies": [],
         "presages": [{"t": "Premier signe", "prevu": "2019-05", "fait": False, "date": ""}]}

EXPORT_MINI = {
    "rolling-in-the-deep": {
        "reserve": {"anarchs": {"nom": "Anarchs", "groupe": "Vampires", "membres": 4, "arete": "", "force": 2,
                                "statut": "disponible", "notes": "", "mission": "", "retour": "", "ordre": 3,
                                "affectation": None}},
        "fronts": {"brume": FRONT},
        "decisions": {"d1": {"date": "2019-05-02", "titre": "Fermer le pont", "detail": "", "analyse": "",
                             "fronts": ["brume"], "cree": "2026-11-01T10:00:00Z"}},
        "directions": {"verbena": {"nom": "Verbena", "groupe": "Traditions", "tendance": "repli", "attitude": 1,
                                   "representant": "", "levier": "", "signes": "", "resume": "", "notes": "",
                                   "ordre": 1}},
        "crises": {"c1": {"titre": "Crue", "date": "2019-05-03", "resume": "", "ordre": 0,
                          "menaces": [{"t": "La Seine monte", "front": "brume", "force": 2}]}},
        "journal_pont": {"j1": {"seq": 1, "quand": "2026-11-01T10:00:00Z", "date_jeu": "2019-05-02",
                                "texte": "Le pont est fermé."}},
        "etat": {"global": {"date": "2019-05-04",
                            "dernier": {"date": "2019-05-03", "front": "brume", "texte": "Crue"}}},
    },
    "paris-occulte": {
        "lieux": {"tour": {"nom": "La Tour", "type": "siege", "faction": "verbena", "lon": 2.29, "lat": 48.86,
                           "arr": 7, "description": "Texte du MJ", "texte_joueurs": "Ce que voient les joueurs",
                           "pj": True}},
        "factions": {"verbena": {"nom": "Verbena", "couleur": "#1D4A2E", "groupe": "Traditions", "ordre": 1}},
        "arrondissements": {"a7": {"n": 7, "controle": "verbena", "pj": True, "titre": "Le 7e", "resume": "",
                                   "notes": "", "statut": "", "lieux": "La Tour"}},
        "quartiers": {"q27": {"code": 27, "ar": 7, "nom": "Gros-Caillou", "controle": "", "titre": "",
                              "resume": "", "notes": "", "statut": ""}},
    },
}


def ecrire_export(racine: Path, export: dict, envelopper: bool = False):
    for projet, collections in export.items():
        for collection, docs in collections.items():
            dossier = racine / projet / collection
            dossier.mkdir(parents=True, exist_ok=True)
            for did, doc in docs.items():
                contenu = {"data": doc} if envelopper else doc
                (dossier / f"{did}.json").write_text(json.dumps(contenu, ensure_ascii=False), encoding="utf-8")


class TestMigration(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.racine = Path(self.tmp.name)
        self.export = self.racine / "export"
        self.donnees = self.racine / "donnees" / "data.json"
        self.donnees.parent.mkdir()

    def tearDown(self):
        self.tmp.cleanup()

    def _actuel(self, d: dict):
        self.donnees.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")

    def _relire(self) -> dict:
        return json.loads(self.donnees.read_text(encoding="utf-8"))

    def test_migration_mini(self):
        ecrire_export(self.export, EXPORT_MINI, envelopper=True)
        self._actuel({"version": 4, "unites": {}})
        comptes = migrer(self.export, self.donnees)
        self.assertEqual(comptes, {"unites": 1, "fronts": 1, "decisions": 1, "directions": 1, "crises": 1,
                                   "journal": 1, "lieux": 1, "quartiers": 1, "arrondissements": 1, "factions": 1,
                                   "conservees": [], "differences": [],
                                   "file_rejouee": 0, "absents_de_l_export": [],
                                   "avant_migration": comptes["avant_migration"]})
        copie = Path(comptes["avant_migration"])
        self.assertTrue(copie.name.startswith("avant-migration-"))
        self.assertIsNone(SAUVEGARDE.fullmatch(copie.name))  # hors de la rotation du serveur
        self.assertEqual(json.loads(copie.read_text(encoding="utf-8")), {"version": 4, "unites": {}})
        d = self._relire()
        self.assertEqual(d["version"], 5)
        self.assertEqual(d["fronts"]["brume"], valider_front(FRONT))
        self.assertEqual(d["fronts"]["brume"]["ordre"], 2.5)
        self.assertEqual(d["carte"]["lieux"]["tour"]["texte"], "Texte du MJ")
        self.assertEqual(d["carte"]["arrondissements"]["7"]["lieux"], "La Tour")
        self.assertEqual(d["carte"]["quartiers"]["27"]["nom"], "Gros-Caillou")
        self.assertEqual(d["carte"]["factions"]["verbena"]["couleur"], "#1d4a2e")
        self.assertEqual(d["carte"]["version"], 1)
        self.assertEqual(d["journal"]["j1"]["texte"], "Le pont est fermé.")
        self.assertEqual(d["date_jeu"], "2019-05-04")
        self.assertEqual(d["dernier"]["front"], "brume")
        self.assertTrue(d["unites"]["anarchs"]["insigne"])
        self.assertEqual(len(list((self.donnees.parent / "sauvegardes").glob("data-*.json"))), 1)

    def test_fichier_absent_cree(self):
        ecrire_export(self.export, EXPORT_MINI)
        migrer(self.export, self.donnees)
        self.assertEqual(self._relire()["version"], 1)

    def test_champs_locaux_conserves(self):
        ecrire_export(self.export, EXPORT_MINI)
        actuel = {"version": 9, "unites": {
            "anarchs": {"nom": "Anarchs", "force": 1, "statut": "engage", "repere": "tour", "residence": "tour",
                        "insigne": "e07"},
            "fantome": {"nom": "Unité locale", "force": 1, "statut": "disponible", "insigne": "e02"}},
            "carte": {"version": 6, "maj": "2026-11-01T10:00:00", "lieux": {}, "factions": {},
                      "arrondissements": {}, "quartiers": {}}}
        self._actuel(actuel)
        comptes = migrer(self.export, self.donnees)
        u = self._relire()["unites"]
        self.assertEqual((u["anarchs"]["repere"], u["anarchs"]["residence"], u["anarchs"]["insigne"]),
                         ("tour", "tour", "e07"))
        self.assertEqual(u["anarchs"]["force"], 2)  # l'export fait foi pour le reste
        self.assertEqual(u["fantome"], actuel["unites"]["fantome"])
        self.assertEqual(comptes["conservees"], ["fantome"])
        self.assertEqual(self._relire()["carte"]["version"], 7)

    def test_erreur_annule_tout(self):
        export = json.loads(json.dumps(EXPORT_MINI))
        export["rolling-in-the-deep"]["fronts"]["brume"]["groupe"] = "Inconnu"
        ecrire_export(self.export, export)
        self._actuel({"version": 3, "unites": {}})
        avant = self.donnees.read_bytes()
        with self.assertRaises(ValueError):
            migrer(self.export, self.donnees)
        self.assertEqual(self.donnees.read_bytes(), avant)

    def test_champ_inconnu_refuse(self):
        export = json.loads(json.dumps(EXPORT_MINI))
        export["paris-occulte"]["lieux"]["tour"]["secret"] = "à ne pas perdre"
        ecrire_export(self.export, export)
        with self.assertRaisesRegex(ValueError, "secret"):
            construire_donnees(self.export, {})

    def test_cle_en_double_refusee(self):
        export = json.loads(json.dumps(EXPORT_MINI))
        export["paris-occulte"]["quartiers"]["autre"] = dict(export["paris-occulte"]["quartiers"]["q27"])
        ecrire_export(self.export, export)
        with self.assertRaisesRegex(ValueError, "27"):
            construire_donnees(self.export, {})

    def test_essai_n_ecrit_rien(self):
        ecrire_export(self.export, EXPORT_MINI)
        self._actuel({"version": 3, "unites": {}})
        avant = self.donnees.read_bytes()
        sortie = io.StringIO()
        with contextlib.redirect_stdout(sortie):
            main([str(self.export), "--donnees", str(self.donnees), "--essai"])
        self.assertIn("1 front", sortie.getvalue())
        self.assertEqual(self.donnees.read_bytes(), avant)
        self.assertFalse((self.donnees.parent / "sauvegardes").exists())

    def _unite_actuelle(self, **champs) -> dict:
        """L'unité « anarchs » telle que le serveur la connaît, identique à l'export migré."""
        u = dict(EXPORT_MINI["rolling-in-the-deep"]["reserve"]["anarchs"], insigne="e01")
        u.update(champs)
        return u

    def test_file_attente_rejouee(self):
        ecrire_export(self.export, EXPORT_MINI)
        self._actuel({"version": 2, "seq": 2, "unites": {"anarchs": self._unite_actuelle(notes="Plus récent", membres=5)},
                      "en_attente": [{"seq": 2, "id": "anarchs", "champs": {"membres": 5}},
                                     {"seq": 1, "id": "anarchs", "champs": {"notes": "Plus récent", "membres": 9}},
                                     {"seq": 3, "id": "absente", "champs": {"notes": "ignorée"}}]})
        comptes = migrer(self.export, self.donnees)
        d = self._relire()
        self.assertEqual((d["unites"]["anarchs"]["notes"], d["unites"]["anarchs"]["membres"]), ("Plus récent", 5))
        self.assertEqual(comptes["differences"], [])
        self.assertEqual(comptes["file_rejouee"], 3)
        sortie = io.StringIO()
        with contextlib.redirect_stdout(sortie):
            migrer_artefacts.afficher(comptes)
        self.assertIn("file_rejouee: 3", sortie.getvalue())
        self.assertNotIn("en_attente", d)
        self.assertNotIn("absente", d["unites"])

    def test_document_absent_de_l_export_refuse(self):
        ecrire_export(self.export, EXPORT_MINI)
        migrer(self.export, self.donnees)
        d = self._relire()
        d["fronts"]["cree-apres"] = valider_front(FRONT)  # créé côté serveur après la migration
        d["journal"]["j9"] = d["journal"]["j1"]
        self._actuel(d)
        avant = self.donnees.read_bytes()
        with self.assertRaisesRegex(ValueError, "fronts/cree-apres.*journal/j9"):
            migrer(self.export, self.donnees)
        self.assertEqual(self.donnees.read_bytes(), avant)
        erreur = io.StringIO()
        with contextlib.redirect_stderr(erreur), self.assertRaises(SystemExit) as fin:
            main([str(self.export), "--donnees", str(self.donnees)])
        self.assertEqual(fin.exception.code, 1)
        self.assertEqual(self.donnees.read_bytes(), avant)
        sortie = io.StringIO()  # l'essai liste toujours les documents absents, sans rien écrire
        with contextlib.redirect_stdout(sortie):
            main([str(self.export), "--donnees", str(self.donnees), "--essai"])
        self.assertIn("fronts/cree-apres", sortie.getvalue())
        self.assertEqual(self.donnees.read_bytes(), avant)

    def test_document_absent_de_l_export_avec_forcer(self):
        ecrire_export(self.export, EXPORT_MINI)
        migrer(self.export, self.donnees)
        d = self._relire()
        d["fronts"]["cree-apres"] = valider_front(FRONT)
        self._actuel(d)
        comptes = migrer(self.export, self.donnees, forcer=True)
        self.assertEqual(comptes["absents_de_l_export"], ["fronts/cree-apres"])
        self.assertNotIn("cree-apres", self._relire()["fronts"])

    def test_suppression_en_attente(self):
        ecrire_export(self.export, EXPORT_MINI)
        d = construire_donnees(self.export, {"unites": {}, "en_attente": [{"seq": 1, "id": "anarchs", "supprime": True}]})
        self.assertEqual(d["unites"], {})

    def test_file_attente_de_forme_inconnue_refusee(self):
        ecrire_export(self.export, EXPORT_MINI)
        with self.assertRaisesRegex(ValueError, "en_attente"):
            construire_donnees(self.export, {"unites": {}, "en_attente": [{"seq": 1, "id": "anarchs", "efface": 1}]})

    def test_difference_listee(self):
        ecrire_export(self.export, EXPORT_MINI)
        self._actuel({"version": 1, "unites": {"anarchs": self._unite_actuelle(notes="Note du serveur")}})
        comptes = migrer(self.export, self.donnees)
        self.assertEqual(comptes["differences"], [["anarchs", "notes", "Note du serveur", ""]])
        sortie = io.StringIO()
        with contextlib.redirect_stdout(sortie):
            migrer_artefacts.afficher(comptes)
        self.assertIn("anarchs.notes", sortie.getvalue())

    def test_repere_vers_lieu_inconnu_refuse(self):
        ecrire_export(self.export, EXPORT_MINI)
        with self.assertRaisesRegex(ValueError, "nulle-part"):
            construire_donnees(self.export, {"unites": {"anarchs": self._unite_actuelle(repere="nulle-part")}})

    def test_cle_numerique_normalisee(self):
        export = json.loads(json.dumps(EXPORT_MINI))
        q = dict(export["paris-occulte"]["quartiers"]["q27"])
        del q["code"]
        export["paris-occulte"]["quartiers"]["q027"] = q
        ecrire_export(self.export, export)
        with self.assertRaisesRegex(ValueError, "27"):
            construire_donnees(self.export, {})

    def test_cli_verrou_occupe(self):
        erreur = io.StringIO()
        with mock.patch.object(migrer_artefacts, "migrer", side_effect=TimeoutError("verrou pris")),                 contextlib.redirect_stderr(erreur), self.assertRaises(SystemExit) as fin:
            main([str(self.export), "--donnees", str(self.donnees)])
        self.assertEqual(fin.exception.code, 1)
        self.assertIn("migration refusée", erreur.getvalue())

    def test_export_reel(self):
        chemin = os.environ.get("CC_EXPORT_REEL")
        if not chemin or not Path(chemin).is_dir():
            self.skipTest("CC_EXPORT_REEL : dossier d'export réel non fourni")
        d = construire_donnees(Path(chemin), {})
        carte = d["carte"]
        self.assertEqual(
            {"unites": len(d["unites"]), "fronts": len(d["fronts"]), "decisions": len(d["decisions"]),
             "directions": len(d["directions"]), "crises": len(d["crises"]), "journal": len(d["journal"]),
             "lieux": len(carte["lieux"]), "quartiers": len(carte["quartiers"]),
             "arrondissements": len(carte["arrondissements"]), "factions": len(carte["factions"])},
            {"unites": 31, "fronts": 17, "decisions": 11, "directions": 24, "crises": 5, "journal": 37,
             "lieux": 65, "quartiers": 67, "arrondissements": 20, "factions": 24})


class TestVerification(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.racine = Path(self.tmp.name)
        self.export = self.racine / "export"
        self.donnees = self.racine / "donnees" / "data.json"
        self.donnees.parent.mkdir()

    def tearDown(self):
        self.tmp.cleanup()

    def _migrer(self, export=EXPORT_MINI, actuel=None) -> dict:
        ecrire_export(self.export, export)
        if actuel is not None:
            self.donnees.write_text(json.dumps(actuel, ensure_ascii=False), encoding="utf-8")
        migrer(self.export, self.donnees)
        return json.loads(self.donnees.read_text(encoding="utf-8"))

    def test_migration_propre(self):
        d = self._migrer()
        self.assertEqual(verifier_migration.comparer(self.export, d), [])

    def test_verifier_tolere_la_chaleur(self):
        d = self._migrer()
        d["fronts"]["brume"].update(chaleur=40, chaleur_date="2019-05-04", vitesse="lente")
        self.assertEqual(verifier_migration.comparer(self.export, d), [])

    def test_un_presage_modifie(self):
        d = self._migrer()
        d["fronts"]["brume"]["presages"][0]["fait"] = True
        self.assertEqual(verifier_migration.comparer(self.export, d),
                         ["fronts/brume : presages[0].fait : export=False, serveur=True"])

    def test_documents_manquants_et_en_trop(self):
        d = self._migrer()
        del d["decisions"]["d1"]
        d["crises"]["c9"] = d["crises"]["c1"]
        self.assertEqual(verifier_migration.comparer(self.export, d),
                         ["decisions/d1 : absent du serveur", "crises/c9 : en trop sur le serveur"])

    def test_none_et_chaine_vide_equivalents(self):
        d = self._migrer()
        d["carte"]["arrondissements"]["7"]["statut"] = None
        self.assertEqual(verifier_migration.comparer(self.export, d), [])

    def test_file_attente_avec_et_sans_avant(self):
        avant = {"version": 2, "seq": 1, "unites": {"anarchs": dict(
            EXPORT_MINI["rolling-in-the-deep"]["reserve"]["anarchs"], insigne="e01", membres=7)},
            "en_attente": [{"seq": 1, "id": "anarchs", "champs": {"membres": 7}}]}
        d = self._migrer(actuel=avant)
        self.assertEqual(d["unites"]["anarchs"]["membres"], 7)
        self.assertEqual(verifier_migration.comparer(self.export, d, avant), [])
        self.assertEqual(verifier_migration.comparer(self.export, d),
                         ["unites/anarchs : membres : export=4, serveur=7"])

    def test_unite_conservee(self):
        fantome = {"nom": "Unité locale", "force": 1, "statut": "disponible", "insigne": "e02"}
        avant = {"version": 1, "unites": {"fantome": fantome}}
        d = self._migrer(actuel=avant)
        self.assertEqual(verifier_migration.comparer(self.export, d, avant), [])
        self.assertEqual(verifier_migration.comparer(self.export, d), ["unites/fantome : en trop sur le serveur"])
        d["unites"]["fantome"]["force"] = 3
        self.assertEqual(verifier_migration.comparer(self.export, d, avant),
                         ["unites/fantome : force : export=1, serveur=3"])

    def _avant_local(self, **champs) -> dict:
        u = dict(EXPORT_MINI["rolling-in-the-deep"]["reserve"]["anarchs"], insigne="e01", **champs)
        return {"version": 1, "unites": {"anarchs": u}}

    def test_champs_locaux_verifies(self):
        avant = self._avant_local(repere="tour")
        ecrire_export(self.export, EXPORT_MINI)
        d = self._migrer(actuel=avant | {"carte": {"version": 0, "maj": "", "lieux": {
            "tour": {"nom": "La Tour", "type": "siege", "lon": 2.29, "lat": 48.86}}, "factions": {},
            "arrondissements": {}, "quartiers": {}}})
        self.assertEqual(verifier_migration.comparer(self.export, d, avant), [])
        d["unites"]["anarchs"]["repere"] = "ailleurs"
        self.assertEqual(verifier_migration.comparer(self.export, d, avant),
                         ["unites/anarchs : repere : export='tour', serveur='ailleurs'"])
        del d["unites"]["anarchs"]["repere"]
        self.assertEqual(verifier_migration.comparer(self.export, d, avant),
                         ["unites/anarchs : repere : export='tour', serveur=(absent)"])

    def test_champ_du_serveur_retire_ou_en_trop(self):
        d = self._migrer()
        titre = d["fronts"]["brume"].pop("titre")
        d["fronts"]["brume"]["notes_serveur"] = "inconnu"
        self.assertEqual(verifier_migration.comparer(self.export, d),
                         ["fronts/brume : notes_serveur : export=(absent), serveur='inconnu'",
                          f"fronts/brume : titre : export={titre!r}, serveur=(absent)"])

    def test_unite_avant_illisible(self):
        d = self._migrer()
        with self.assertRaisesRegex(ValueError, "anarchs"):
            verifier_migration.comparer(self.export, d, {"unites": {"anarchs": "x"}})

    def test_avant_mal_forme_est_illisible(self):
        self._migrer()
        for contenu in ("[]", '{"unites": []}', '"x"'):
            avant = self.racine / "avant.json"
            avant.write_text(contenu, encoding="utf-8")
            erreur = io.StringIO()
            with contextlib.redirect_stderr(erreur), self.assertRaises(SystemExit) as fin:
                verifier_migration.main([str(self.export), "--donnees", str(self.donnees), "--avant", str(avant)])
            self.assertEqual(fin.exception.code, 2, contenu)
            self.assertIn("avant :", erreur.getvalue())

    def test_cli(self):
        self._migrer()
        sortie = io.StringIO()
        with contextlib.redirect_stdout(sortie):
            verifier_migration.main([str(self.export), "--donnees", str(self.donnees)])
        self.assertIn("Aucune différence (", sortie.getvalue())
        d = json.loads(self.donnees.read_text(encoding="utf-8"))
        d["fronts"]["brume"]["titre"] = "Autre"
        self.donnees.write_text(json.dumps(d, ensure_ascii=False), encoding="utf-8")
        sortie = io.StringIO()
        with contextlib.redirect_stdout(sortie), self.assertRaises(SystemExit) as fin:
            verifier_migration.main([str(self.export), "--donnees", str(self.donnees)])
        self.assertEqual(fin.exception.code, 1)
        self.assertIn("fronts/brume : titre", sortie.getvalue())

    def test_export_reel(self):
        chemin = os.environ.get("CC_EXPORT_REEL")
        if not chemin or not Path(chemin).is_dir():
            self.skipTest("CC_EXPORT_REEL : dossier d'export réel non fourni")
        source = Path(chemin) / "control-room-data.json"
        if not source.is_file():
            self.skipTest("control-room-data.json absent de l'export réel")
        shutil.copy(source, self.donnees)
        avant = json.loads(source.read_text(encoding="utf-8"))
        comptes = migrer(Path(chemin), self.donnees)
        self.assertEqual(comptes["file_rejouee"], len(avant.get("en_attente") or []))
        self.assertEqual(comptes["absents_de_l_export"], [])
        d = json.loads(self.donnees.read_text(encoding="utf-8"))
        self.assertEqual(verifier_migration.comparer(Path(chemin), d, avant), [])


if __name__ == "__main__":
    unittest.main()
