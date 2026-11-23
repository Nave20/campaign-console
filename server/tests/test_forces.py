import copy
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from control_room_server import Magasin, OUTILS, traiter_mcp  # noqa: E402
import forces  # noqa: E402
from forces import valider_force, valider_occupant  # noqa: E402

FORCE = {"nom": "Cercle d'essai", "groupe": "Traditions", "rang_nom": "Arété", "rang_base": 3,
         "sous_groupes": [], "places": {"": {"3": 4, "4": 1}}, "alias": ["Cercle d essai"], "a_part": [], "ordre": 1}
FORCE_SG = {**FORCE, "nom": "Ordre d'essai", "sous_groupes": ["Maison A", "Maison B"],
            "places": {"Maison A": {"3": 2, "4": 1}, "Maison B": {"3": 1}}}
OCCUPANT = {"force": "f1", "sous_groupe": "", "rang": 3, "nom": "Personnage inventé", "nature": "pnj",
            "role": "", "cabale": "", "note": ""}


def avec(base, **champs):
    d = copy.deepcopy(base)
    d.update(champs)
    return d


class TestValidation(unittest.TestCase):
    def test_valider_force_ok(self):
        entree = copy.deepcopy(FORCE)
        self.assertEqual(valider_force(entree), FORCE)
        self.assertEqual(entree, FORCE)
        self.assertEqual(valider_force(FORCE_SG), FORCE_SG)

    def test_places_cle_vide_si_sans_sous_groupes(self):
        with self.assertRaises(ValueError) as c:
            valider_force(avec(FORCE, places={"Maison A": {"3": 1}}))
        self.assertIn("places", str(c.exception))

    def test_places_sous_groupe_inconnu(self):
        with self.assertRaises(ValueError) as c:
            valider_force(avec(FORCE_SG, places={"Maison C": {"3": 1}}))
        self.assertIn("places", str(c.exception))
        with self.assertRaises(ValueError):
            valider_force(avec(FORCE_SG, places={"": {"3": 1}}))

    def test_rang_sous_base_refuse(self):
        for rangs in ({"2": 1}, {"14": 1}, {"x": 1}):
            with self.assertRaises(ValueError, msg=str(rangs)):
                valider_force(avec(FORCE, places={"": rangs}))

    def test_effectif_negatif_refuse(self):
        for n in (-1, 1000, 1.5, "2"):
            with self.assertRaises(ValueError, msg=str(n)):
                valider_force(avec(FORCE, places={"": {"3": n}}))

    def test_bornes_force(self):
        for champ, val in [("nom", ""), ("groupe", ""), ("rang_nom", "x" * 31), ("rang_base", 0), ("rang_base", 14),
                           ("sous_groupes", ["A", "A"]), ("sous_groupes", [""]), ("alias", ["x"] * 21),
                           ("a_part", [{"nom": "", "note": ""}]), ("ordre", -1), ("pirate", 1)]:
            with self.assertRaises(ValueError, msg=champ):
                valider_force(avec(FORCE, **{champ: val}))

    def test_occupant_redempteur_sans_nom_ok(self):
        r = valider_occupant(avec(OCCUPANT, nom="", nature="redempteur"), {"f1": FORCE})
        self.assertEqual(r["nom"], "")

    def test_occupant_pnj_sans_nom_refuse(self):
        with self.assertRaises(ValueError) as c:
            valider_occupant(avec(OCCUPANT, nom=""), {"f1": FORCE})
        self.assertIn("nom", str(c.exception))

    def test_occupant_force_et_sous_groupe(self):
        with self.assertRaises(ValueError):
            valider_occupant(avec(OCCUPANT, force="absente"), {"f1": FORCE})
        with self.assertRaises(ValueError):
            valider_occupant(avec(OCCUPANT, sous_groupe="Maison A"), {"f1": FORCE})
        with self.assertRaises(ValueError):
            valider_occupant(avec(OCCUPANT, sous_groupe=""), {"f1": FORCE_SG})
        with self.assertRaises(ValueError):
            valider_occupant(avec(OCCUPANT, rang=2), {"f1": FORCE})

    def test_note_chemin_hors_vault_refuse(self):
        for note in ("../x.md", "/x.md", "a\\b.md", "x.txt"):
            with self.assertRaises(ValueError, msg=note):
                valider_occupant(avec(OCCUPANT, note=note), {"f1": FORCE})
        valider_occupant(avec(OCCUPANT, note="Projets/x/Personnage.md"), {"f1": FORCE})


class TestClesDeRang(unittest.TestCase):
    def test_cle_de_rang_chiffres_ascii_seulement(self):
        for cle in ("\uff13", "\u0663", " 3", "+3", "3.0"):
            with self.assertRaises(ValueError, msg=repr(cle)):
                valider_force(avec(FORCE, places={"": {cle: 1}}))

    def test_cle_de_rang_en_double_refusee(self):
        with self.assertRaises(ValueError) as c:
            valider_force(avec(FORCE, places={"": {"03": 1, "3": 2}}))
        self.assertIn("places", str(c.exception))
        self.assertIn("double", str(c.exception))
        self.assertEqual(valider_force(avec(FORCE, places={"": {"03": 1}}))["places"], {"": {"3": 1}})


class TestOperations(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.m = Magasin(Path(self.tmp.name) / "data.json")
        self.m.ecrire_document("forces", "f1", FORCE)
        self.m.ecrire_document("forces", "f2", FORCE_SG)

    def doc(self):
        return self.m.lire()

    def test_placer_promotion_rang_superieur(self):
        oid = self.m.placer_occupant(avec(OCCUPANT, rang=5))
        d = self.doc()
        self.assertRegex(oid, r"^o-[a-z0-9]{6}$")
        self.assertEqual(d["forces"]["f1"]["places"], {"": {"3": 3, "4": 1, "5": 1}})
        self.assertEqual(d["occupants"][oid]["rang"], 5)

    def test_placer_promotion_prend_la_place_libre_du_rang(self):
        d = self.doc()
        d["forces"]["f1"]["places"] = {"": {"3": 2, "4": 1}}
        oid = forces.placer(d, avec(OCCUPANT, rang=4), "promotion")
        self.assertEqual(d["forces"]["f1"]["places"], {"": {"3": 2, "4": 1}})
        self.assertEqual(d["occupants"][oid]["rang"], 4)
        # la place du rang 4 est prise : la suivante monte depuis le rang de base
        forces.placer(d, avec(OCCUPANT, rang=4, nom="Autre"), "promotion")
        self.assertEqual(d["forces"]["f1"]["places"], {"": {"3": 1, "4": 2}})

    def test_placer_promotion_place_libre_du_rang_sans_base_libre(self):
        d = self.doc()
        d["forces"]["f1"]["places"] = {"": {"3": 0, "4": 1}}
        forces.placer(d, avec(OCCUPANT, rang=4), "promotion")
        self.assertEqual(d["forces"]["f1"]["places"], {"": {"3": 0, "4": 1}})

    def test_placer_promotion_rang_base(self):
        d = self.doc()
        forces.placer(d, avec(OCCUPANT, rang=3), "promotion")
        self.assertEqual(d["forces"]["f1"]["places"], {"": {"3": 4, "4": 1}})
        libres = [c for c in forces.cases(d) if c["force"] == "f1" and c["rang"] == 3][0]["libres"]
        self.assertEqual(libres, 3)

    def test_placer_promotion_sans_place_libre(self):
        for i in range(4):
            self.m.placer_occupant(avec(OCCUPANT, nom=f"P{i}"))
        v = self.doc()["version"]
        with self.assertRaises(ValueError) as c:
            self.m.placer_occupant(avec(OCCUPANT, rang=5))
        self.assertIn("place en plus", str(c.exception))
        self.assertEqual(self.doc()["version"], v)
        self.assertEqual(len(self.doc()["occupants"]), 4)

    def test_placer_en_plus(self):
        oid = self.m.placer_occupant(avec(OCCUPANT, rang=4), mode="en_plus")
        d = self.doc()
        self.assertEqual(d["forces"]["f1"]["places"], {"": {"3": 4, "4": 2}})
        self.assertIn(oid, d["occupants"])

    def test_placer_refus_ne_change_rien(self):
        v = self.doc()["version"]
        with self.assertRaises(ValueError):
            self.m.placer_occupant(avec(OCCUPANT, force="absente"))
        with self.assertRaises(ValueError):
            self.m.placer_occupant(OCCUPANT, mode="inconnu")
        self.assertEqual(self.doc()["version"], v)

    def test_retirer_liberer_redescend(self):
        oid = self.m.placer_occupant(avec(OCCUPANT, rang=5))
        v = self.doc()["version"]
        self.m.retirer_occupant(oid, "liberer")
        d = self.doc()
        self.assertEqual(d["forces"]["f1"]["places"], {"": {"3": 4, "4": 1, "5": 0}})
        self.assertEqual(d["occupants"], {})
        self.assertEqual(d["version"], v + 1)

    def test_retirer_liberer_au_rang_de_base(self):
        oid = self.m.placer_occupant(OCCUPANT)
        self.m.retirer_occupant(oid, "liberer")
        self.assertEqual(self.doc()["forces"]["f1"]["places"], {"": {"3": 4, "4": 1}})

    def test_retirer_supprimer(self):
        oid = self.m.placer_occupant(avec(OCCUPANT, rang=5))
        self.m.retirer_occupant(oid, "supprimer")
        self.assertEqual(self.doc()["forces"]["f1"]["places"], {"": {"3": 3, "4": 1, "5": 0}})

    def test_retirer_liberer_sans_place_ne_cree_rien(self):
        d = self.doc()
        d["forces"]["f1"]["places"] = {"": {"3": 4, "4": 1}}
        d["occupants"]["o-exces"] = avec(OCCUPANT, rang=5)  # en trop : aucune place au rang 5
        forces.retirer(d, "o-exces", "liberer")
        self.assertEqual(d["forces"]["f1"]["places"], {"": {"3": 4, "4": 1}})
        self.assertEqual(d["occupants"], {})

    def test_retirer_refus(self):
        with self.assertRaises(ValueError):
            self.m.retirer_occupant("o-absent", "liberer")
        oid = self.m.placer_occupant(OCCUPANT)
        v = self.doc()["version"]
        with self.assertRaises(ValueError):
            self.m.retirer_occupant(oid, "jeter")
        self.assertEqual(self.doc()["version"], v)

    def test_deplacer_la_place_suit(self):
        oid = self.m.placer_occupant(OCCUPANT)
        self.m.deplacer_occupant(oid, 4, "")
        d = self.doc()
        self.assertEqual(d["forces"]["f1"]["places"], {"": {"3": 3, "4": 2}})
        self.assertEqual(d["occupants"][oid]["rang"], 4)

    def test_deplacer_depuis_rang_sans_place_garde_le_total(self):
        d = self.doc()
        d["forces"]["f1"]["places"] = {"": {"3": 4, "4": 1}}
        d["occupants"]["o-exces"] = avec(OCCUPANT, rang=5)  # en trop : aucune place au rang 5
        forces.deplacer(d, "o-exces", 4, "")
        self.assertEqual(d["forces"]["f1"]["places"], {"": {"3": 4, "4": 1}})
        self.assertEqual(d["occupants"]["o-exces"]["rang"], 4)

    def test_deplacer_sous_groupe(self):
        oid = self.m.placer_occupant(avec(OCCUPANT, force="f2", sous_groupe="Maison A"))
        self.m.deplacer_occupant(oid, 3, "Maison B")
        d = self.doc()
        self.assertEqual(d["forces"]["f2"]["places"], {"Maison A": {"3": 1, "4": 1}, "Maison B": {"3": 2}})
        self.assertEqual(d["occupants"][oid]["sous_groupe"], "Maison B")

    def test_deplacer_refus(self):
        oid = self.m.placer_occupant(OCCUPANT)
        v = self.doc()["version"]
        for rang, sg in ((2, ""), (4, "Maison A")):
            with self.assertRaises(ValueError):
                self.m.deplacer_occupant(oid, rang, sg)
        self.assertEqual(self.doc()["version"], v)

    def test_modifier_places_delta(self):
        r = self.m.modifier_places("f1", "", 4, 2)
        self.assertEqual(r["forces"]["f1"]["places"], {"": {"3": 4, "4": 3}})
        self.m.modifier_places("f2", "Maison B", 5, 1)
        self.assertEqual(self.doc()["forces"]["f2"]["places"]["Maison B"], {"3": 1, "5": 1})

    def test_modifier_places_negatif_refuse(self):
        v = self.doc()["version"]
        for args in (("f1", "", 4, -2), ("f1", "", 4, 100), ("f1", "", 2, 1), ("f1", "Maison A", 4, 1),
                     ("absente", "", 4, 1)):
            with self.assertRaises(ValueError, msg=str(args)):
                self.m.modifier_places(*args)
        self.assertEqual(self.doc()["version"], v)

    def test_supprimer_force_citee_refuse(self):
        self.m.placer_occupant(OCCUPANT)
        with self.assertRaises(ValueError) as c:
            self.m.supprimer_document("forces", "f1")
        self.assertIn("occupant", str(c.exception))
        self.m.supprimer_document("forces", "f2")
        self.assertNotIn("f2", self.doc()["forces"])

    def test_supprimer_occupant_generique_refuse(self):
        oid = self.m.placer_occupant(OCCUPANT)
        with self.assertRaises(ValueError) as c:
            self.m.supprimer_document("occupants", oid)
        self.assertIn("utilise retirer", str(c.exception))
        self.assertIn(oid, self.doc()["occupants"])

    def test_ecrire_document_occupant_id_inconnu_refuse(self):
        v = self.doc()["version"]
        with self.assertRaises(ValueError) as c:
            self.m.ecrire_document("occupants", "o-manuel", OCCUPANT)
        self.assertIn("occupants : id inconnu", str(c.exception))
        self.assertIn("POST /campagne/occupants", str(c.exception))
        self.assertEqual(self.doc()["occupants"], {})
        self.assertEqual(self.doc()["version"], v)

    def test_ecrire_document_occupant_force_rang_sous_groupe_refuses(self):
        oid = self.m.placer_occupant(avec(OCCUPANT, force="f2", sous_groupe="Maison A"))
        v = self.doc()["version"]
        actuel = self.doc()["occupants"][oid]
        for champ, valeur in (("rang", 4), ("sous_groupe", "Maison B"), ("force", "f1")):
            with self.assertRaises(ValueError, msg=champ) as c:
                self.m.ecrire_document("occupants", oid, avec(actuel, **{champ: valeur}))
            self.assertIn(champ, str(c.exception))
            self.assertIn("utilise deplacer", str(c.exception))
        self.assertEqual(self.doc()["version"], v)
        self.assertEqual(self.doc()["occupants"][oid], actuel)

    def test_ecrire_document_occupant_valeurs_inchangees_ok(self):
        oid = self.m.placer_occupant(OCCUPANT)
        places = self.doc()["forces"]["f1"]["places"]
        c = self.m.ecrire_document("occupants", oid, avec(OCCUPANT, role="Chef"))
        self.assertEqual(c["occupants"][oid]["role"], "Chef")
        self.assertEqual(c["forces"]["f1"]["places"], places)
        with self.assertRaises(ValueError):
            self.m.ecrire_document("occupants", oid, avec(OCCUPANT, nature="inconnue"))

    def test_note_deja_liee_refusee(self):
        note = "Projets/x/Personnage.md"
        a = self.m.placer_occupant(avec(OCCUPANT, nom="Alice", note=note))
        b = self.m.placer_occupant(avec(OCCUPANT, nom="Bruno"))
        r = self.m.placer_occupant(avec(OCCUPANT, nom="", nature="redempteur", note="Projets/x/R.md"))
        v = self.doc()["version"]
        with self.assertRaises(ValueError) as c:
            self.m.placer_occupant(avec(OCCUPANT, nom="Autre", note=note))
        self.assertEqual(str(c.exception), f"note : fiche déjà liée à Alice ({a})")
        with self.assertRaises(ValueError) as c:
            self.m.modifier_occupant(b, {"note": note})
        self.assertIn(f"Alice ({a})", str(c.exception))
        with self.assertRaises(ValueError) as c:
            self.m.ecrire_document("occupants", b, avec(OCCUPANT, nom="Bruno", note="Projets/x/R.md"))
        self.assertEqual(str(c.exception), f"note : fiche déjà liée à Rédempteur ({r})")
        self.assertEqual(self.doc()["version"], v)
        # sa propre fiche et une fiche vide restent permises
        self.m.modifier_occupant(a, {"note": note, "role": "Chef"})
        self.m.ecrire_document("occupants", b, avec(OCCUPANT, nom="Bruno", note=""))
        self.m.placer_occupant(avec(OCCUPANT, nom="Chloé", note=""))

    def test_reecrire_force_retire_sous_groupe_occupe_refuse(self):
        self.m.placer_occupant(avec(OCCUPANT, force="f2", sous_groupe="Maison B"))
        v = self.doc()["version"]
        with self.assertRaises(ValueError) as c:
            self.m.ecrire_document("forces", "f2", avec(FORCE_SG, sous_groupes=["Maison A"],
                                                        places={"Maison A": {"3": 1}}))
        self.assertIn("sous_groupes", str(c.exception))
        with self.assertRaises(ValueError):
            self.m.ecrire_document("forces", "f2", FORCE)
        self.assertEqual(self.doc()["version"], v)

    def test_reecrire_force_rang_base_releve_refuse(self):
        self.m.placer_occupant(OCCUPANT)
        v = self.doc()["version"]
        with self.assertRaises(ValueError) as c:
            self.m.ecrire_document("forces", "f1", avec(FORCE, rang_base=4, places={"": {"4": 1}}))
        self.assertIn("rang_base", str(c.exception))
        self.assertEqual(self.doc()["version"], v)

    def test_reecrire_force_compatible_ok(self):
        oid = self.m.placer_occupant(avec(OCCUPANT, force="f2", sous_groupe="Maison A"))
        self.m.ecrire_document("forces", "f2", avec(FORCE_SG, nom="Ordre renommé", sous_groupes=["Maison A", "Maison C"],
                                                    places={"Maison A": {"3": 5}}))
        d = self.doc()
        self.assertEqual(d["forces"]["f2"]["nom"], "Ordre renommé")
        self.assertIn(oid, d["occupants"])

    def test_plafond_ne_laisse_rien_a_moitie(self):
        d = self.doc()
        d["forces"]["f1"]["places"] = {"": {"3": 5, "4": 999}}
        for i in range(999):  # rang 4 plein : la promotion doit faire monter une place
            d["occupants"][f"o-{i:06d}"] = avec(OCCUPANT, rang=4, nom=f"P{i}")
        avant = copy.deepcopy(d)
        with self.assertRaises(ValueError):
            forces.placer(d, avec(OCCUPANT, rang=4), "promotion")
        self.assertEqual(d, avant)

    def test_campagne_expose_les_collections(self):
        c = self.m.campagne()
        self.assertEqual(set(c["forces"]), {"f1", "f2"})
        self.assertEqual(c["occupants"], {})

    def test_cases_libres(self):
        for i in range(2):
            self.m.placer_occupant(avec(OCCUPANT, nom=f"P{i}"))
        cases = {(c["force"], c["sous_groupe"], c["rang"]): c for c in forces.cases(self.doc())}
        self.assertEqual(cases[("f1", "", 3)], {"force": "f1", "sous_groupe": "", "rang": 3,
                                                "places": 4, "occupes": 2, "libres": 2})
        # base toujours présente, même sans place, et tri par rang décroissant
        self.assertIn(("f2", "Maison B", 3), cases)
        liste = [c["rang"] for c in forces.cases(self.doc()) if c["force"] == "f1"]
        self.assertEqual(liste, sorted(liste, reverse=True))

    def test_cases_trop_pleine_et_rang_occupe_sans_place(self):
        d = self.doc()
        d["occupants"]["o-a"] = avec(OCCUPANT, rang=5)
        d["forces"]["f1"]["places"] = {"": {"3": 0}}
        d["occupants"]["o-b"] = avec(OCCUPANT)
        cases = {c["rang"]: c for c in forces.cases(d) if c["force"] == "f1"}
        self.assertEqual(cases[3]["libres"], -1)
        self.assertEqual((cases[5]["places"], cases[5]["libres"]), (0, -1))


class TestMCP(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.m = Magasin(Path(self.tmp.name) / "data.json")
        self.m.ecrire_document("forces", "f1", FORCE)
        self.n = 0

    def appel(self, outil, /, **args):
        self.n += 1
        r = traiter_mcp(self.m, {"jsonrpc": "2.0", "id": self.n, "method": "tools/call",
                                 "params": {"name": outil, "arguments": args}})
        return r["result"]

    def test_mcp_lire_forces_cases(self):
        r = self.appel("lire_forces")
        self.assertNotIn("isError", r)
        self.assertEqual(set(r["structuredContent"]), {"forces", "occupants", "cases"})
        self.assertEqual(r["structuredContent"]["cases"], forces.cases(self.m.lire()))
        self.assertIn("f1", r["structuredContent"]["forces"])

    def test_mcp_modifier_places_negatif_refuse(self):
        r = self.appel("modifier_places", force="f1", rang=4, delta=-2)
        self.assertTrue(r["isError"])
        self.assertIn("delta", r["content"][0]["text"])
        r = self.appel("modifier_places", force="f1", rang=3, delta=1)
        self.assertNotIn("isError", r)
        self.assertEqual(self.m.lire()["forces"]["f1"]["places"], {"": {"3": 5, "4": 1}})

    def test_mcp_placer_defaut_promotion(self):
        r = self.appel("placer_occupant", force="f1", rang=5, nature="pnj", nom="Personnage inventé")
        self.assertNotIn("isError", r)
        oid = r["structuredContent"]["id"]
        self.assertEqual(self.m.lire()["forces"]["f1"]["places"], {"": {"3": 3, "4": 1, "5": 1}})
        self.assertEqual(self.m.lire()["occupants"][oid]["sous_groupe"], "")
        self.appel("placer_occupant", force="f1", rang=5, nature="pnj", nom="Autre", mode="en_plus")
        self.assertEqual(self.m.lire()["forces"]["f1"]["places"], {"": {"3": 3, "4": 1, "5": 2}})
        self.assertTrue(self.appel("placer_occupant", force="f1", rang=4, nature="pnj", mode="x")["isError"])

    def test_mcp_retirer_place_requise(self):
        oid = self.appel("placer_occupant", force="f1", rang=3, nature="pnj", nom="A")["structuredContent"]["id"]
        r = self.appel("retirer_occupant", id=oid)
        self.assertTrue(r["isError"])
        self.assertIn("place", r["content"][0]["text"])
        self.assertIn(oid, self.m.lire()["occupants"])
        self.assertNotIn("isError", self.appel("retirer_occupant", id=oid, place="supprimer"))
        self.assertNotIn(oid, self.m.lire()["occupants"])

    def test_mcp_ecrire_force_modifier_deplacer(self):
        r = self.appel("ecrire_force", id="f9", **{**FORCE, "nom": "Neuve"})
        self.assertNotIn("isError", r)
        self.assertEqual(self.m.lire()["forces"]["f9"]["nom"], "Neuve")
        oid = self.appel("placer_occupant", force="f1", rang=3, nature="pnj", nom="A")["structuredContent"]["id"]
        r = self.appel("modifier_occupant", id=oid, role="Chef")
        self.assertNotIn("isError", r)
        occ = self.m.lire()["occupants"][oid]
        self.assertEqual((occ["role"], occ["nom"], occ["rang"]), ("Chef", "A", 3))
        self.assertTrue(self.appel("modifier_occupant", id="o-inconnu", role="x")["isError"])
        r = self.appel("deplacer_occupant", id=oid, rang=5)
        self.assertNotIn("isError", r)
        self.assertEqual(self.m.lire()["occupants"][oid]["rang"], 5)

    def test_magasin_modifier_occupant(self):
        oid = self.m.placer_occupant({"force": "f1", "sous_groupe": "", "rang": 3, "nom": "A", "nature": "pnj"})
        v = self.m.lire()["version"]
        for champs in ({"rang": 4}, {"force": "f1"}, {"sous_groupe": ""}):
            with self.assertRaises(ValueError) as c:
                self.m.modifier_occupant(oid, champs)
            self.assertIn("deplacer_occupant", str(c.exception))
        with self.assertRaises(ValueError):
            self.m.modifier_occupant("o-inconnu", {"role": "x"})
        self.assertEqual(self.m.lire()["version"], v)
        c = self.m.modifier_occupant(oid, {"role": "Chef"})
        self.assertEqual((c["version"], c["occupants"][oid]["role"]), (v + 1, "Chef"))

    def test_mcp_outils_annotes(self):
        par_nom = {o["name"]: o for o in OUTILS}
        for nom in ("lire_forces", "lire_campagne"):
            self.assertTrue(par_nom[nom]["annotations"]["readOnlyHint"])
        self.assertTrue(par_nom["retirer_occupant"]["annotations"]["destructiveHint"])
        for nom in ("ecrire_force", "modifier_places", "placer_occupant", "modifier_occupant", "deplacer_occupant"):
            self.assertIn(nom, par_nom)


if __name__ == "__main__":
    unittest.main()
