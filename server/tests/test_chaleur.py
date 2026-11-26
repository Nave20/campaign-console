import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import chaleur  # noqa: E402


def front(**champs):
    base = {"groupe": "Stratégique", "statut": "actif", "presages": [], "chaleur": 0,
            "chaleur_date": "2019-04-20", "vitesse": "normale"}
    base.update(champs)
    return base


def d(date_jeu="2019-04-20", **fronts):
    return {"date_jeu": date_jeu, "fronts": fronts}


def au(f, date_jeu):
    return chaleur.actuelle(f, date_jeu, chaleur.reglages({}))


class TestChaleur(unittest.TestCase):
    def test_montee_normale(self):
        f = front()
        self.assertEqual(au(f, "2019-04-27"), 50.0)
        self.assertEqual(au(f, "2019-05-04"), 100)
        self.assertEqual(au(f, "2019-05-20"), 100)

    def test_vitesses(self):
        self.assertEqual(au(front(vitesse="rapide"), "2019-04-27"), 100)
        self.assertEqual(au(front(vitesse="lente"), "2019-04-27"), 25.0)
        self.assertEqual(au(front(vitesse="arret"), "2019-04-27"), 0)

    def test_statuts(self):
        self.assertEqual(au(front(statut="maitrise", chaleur=40), "2019-04-27"), 40)
        data = d(a=front(), m=front(statut="maitrise"), r=front(statut="resolu"), p=front(statut="perdu"))
        self.assertEqual(set(chaleur.chaleurs(data)), {"a", "m"})

    def test_date_reculee(self):
        f = front(chaleur=40)
        self.assertEqual(au(f, "2019-04-10"), 40)
        self.assertEqual(au(f, "2019-04-27"), 90.0)

    def test_sans_date(self):
        self.assertEqual(au(front(chaleur=40), ""), 40)
        self.assertEqual(au(front(chaleur=40, chaleur_date=""), "2019-04-27"), 40)

    def test_ajouter_borne(self):
        data = d(a=front(chaleur=95), b=front(chaleur=5))
        chaleur.ajouter(data, "a", 12)
        chaleur.ajouter(data, "b", -12)
        self.assertEqual(data["fronts"]["a"]["chaleur"], 100)
        self.assertEqual(data["fronts"]["b"]["chaleur"], 0)

    def test_regler_front_refus(self):
        data = d(a=front(), r=front(statut="resolu"))
        for fid, champs in [("zz", {"valeur": 10}), ("r", {"valeur": 10}),
                            ("a", {"valeur": 10, "delta": 5}), ("a", {}), ("a", {"valeur": 101}),
                            ("a", {"vitesse": "turbo"}), ("a", {"couleur": 1})]:
            with self.subTest(fid=fid, champs=champs):
                with self.assertRaises(ValueError):
                    chaleur.regler_front(data, fid, champs)
        self.assertEqual(data["fronts"]["a"]["chaleur"], 0)

    def test_changer_de_vitesse_fige(self):
        data = d(date_jeu="2019-04-27", a=front())
        chaleur.regler_front(data, "a", {"vitesse": "lente"})
        f = data["fronts"]["a"]
        self.assertEqual(f["chaleur"], 50.0)
        self.assertEqual(f["chaleur_date"], "2019-04-27")
        self.assertEqual(f["vitesse"], "lente")
        self.assertEqual(chaleur.actuelle(f, "2019-05-04", chaleur.reglages(data)), 75.0)

    def test_reglages(self):
        data = d(date_jeu="2019-04-27", a=front())
        chaleur.regler_reglages(data, {"jours_plein": 28})
        self.assertEqual(data["fronts"]["a"]["chaleur"], 50.0)
        self.assertEqual(data["fronts"]["a"]["chaleur_date"], "2019-04-27")
        self.assertEqual(chaleur.reglages(data),
                         {"jours_plein": 28, "baisse_decision": 25, "baisse_presage": 12, "pas": 12})
        for champs in [{}, {"jours_plein": 0}, {"pas": 0}, {"baisse_decision": 101}]:
            with self.subTest(champs=champs):
                with self.assertRaises(ValueError):
                    chaleur.regler_reglages(data, champs)

    def test_apres_decision(self):
        data = d(a=front(chaleur=60), b=front(chaleur=10), r=front(chaleur=60, statut="resolu"))
        chaleur.apres_decision(data, ["a", "b", "a", "r"])
        self.assertEqual(data["fronts"]["a"]["chaleur"], 35)
        self.assertEqual(data["fronts"]["b"]["chaleur"], 0)
        self.assertEqual(data["fronts"]["r"]["chaleur"], 60)
        data = d(a=front(chaleur=60))
        chaleur.regler_reglages(data, {"baisse_decision": 0})
        chaleur.apres_decision(data, ["a"])
        self.assertEqual(data["fronts"]["a"]["chaleur"], 60)

    def test_reprendre_nouveau(self):
        data = d()
        f = chaleur.reprendre(data, None, front(groupe="Urgent", chaleur=77, vitesse="arret"))
        self.assertEqual((f["chaleur"], f["chaleur_date"], f["vitesse"]), (0, "2019-04-20", "rapide"))

    def test_reprendre_garde_la_chaleur(self):
        ancien = front(chaleur=40, vitesse="lente")
        f = chaleur.reprendre(d(), ancien, front(chaleur=99, vitesse="arret"))
        self.assertEqual((f["chaleur"], f["vitesse"]), (40, "lente"))

    def test_reprendre_presage_declenche(self):
        def p(**c):
            return {"t": "x", "prevu": "", "fait": False, "bloque": False, "fin": "", "date": "", **c}
        ancien = front(chaleur=60, presages=[p(), p(), p(bloque=True)])
        un = front(presages=[p(fait=True), p(), p(bloque=True)])
        deux = front(presages=[p(fait=True), p(fait=True), p(bloque=True)])
        autre = front(presages=[p(), p(bloque=True), p(fait=False)])
        self.assertEqual(chaleur.reprendre(d(), ancien, un)["chaleur"], 48)
        self.assertEqual(chaleur.reprendre(d(), ancien, deux)["chaleur"], 36)
        self.assertEqual(chaleur.reprendre(d(), ancien, autre)["chaleur"], 60)

    def test_reprendre_presage_annule(self):
        def p(**c):
            return {"t": "x", "prevu": "", "fait": False, "bloque": False, "fin": "", "date": "", **c}
        ancien = front(chaleur=60, presages=[p(fait=True), p()])
        annule = front(presages=[p(fait=False), p()])
        self.assertEqual(chaleur.reprendre(d(date_jeu="2019-04-20"), ancien, annule)["chaleur"], 60)

    def _recul(self):
        # front à 50 posé le 27 avril, puis date en jeu reculée au 22 avril (la jauge y vaut 50)
        data = d(date_jeu="2019-04-22", a=front(chaleur=50, chaleur_date="2019-04-27"))
        self.assertEqual(chaleur.chaleurs(data)["a"], 50)
        return data

    def _jauge(self, data, jour):
        return chaleur.actuelle(data["fronts"]["a"], jour, chaleur.reglages(data))

    def test_recul_puis_reglage(self):
        data = self._recul()
        chaleur.regler_reglages(data, {"pas": 10})
        f = data["fronts"]["a"]
        self.assertEqual((f["chaleur"], f["chaleur_date"]), (50, "2019-04-27"))
        self.assertEqual(self._jauge(data, "2019-04-27"), 50)
        self.assertEqual(self._jauge(data, "2019-05-04"), 100)

    def test_recul_puis_decision(self):
        data = self._recul()
        chaleur.apres_decision(data, ["a"])
        f = data["fronts"]["a"]
        self.assertEqual((f["chaleur"], f["chaleur_date"]), (25, "2019-04-27"))
        self.assertEqual(self._jauge(data, "2019-04-27"), 25)
        self.assertEqual(self._jauge(data, "2019-05-04"), 75)

    def test_recul_puis_presage(self):
        def p(**c):
            return {"t": "x", "prevu": "", "fait": False, "bloque": False, "fin": "", "date": "", **c}
        data = d(date_jeu="2019-04-22")
        ancien = front(chaleur=50, chaleur_date="2019-04-27", presages=[p()])
        f = chaleur.reprendre(data, ancien, front(presages=[p(fait=True)]))
        self.assertEqual((f["chaleur"], f["chaleur_date"]), (38, "2019-04-27"))

    def test_recul_puis_reglage_a_la_main(self):
        data = self._recul()
        chaleur.regler_front(data, "a", {"valeur": 10})
        f = data["fronts"]["a"]
        self.assertEqual((f["chaleur"], f["chaleur_date"]), (10, "2019-04-27"))
        self.assertEqual(self._jauge(data, "2019-05-04"), 60)

    def test_reprendre_statut(self):
        ancien = front()
        f = chaleur.reprendre(d(date_jeu="2019-04-27"), ancien, front(statut="maitrise"))
        self.assertEqual(f["chaleur"], 50.0)
        self.assertEqual(f["chaleur_date"], "2019-04-27")

    def test_completer(self):
        data = d(a={"groupe": "De fond", "statut": "actif", "presages": []})
        self.assertTrue(chaleur.completer(data))
        f = data["fronts"]["a"]
        self.assertEqual((f["chaleur"], f["chaleur_date"], f["vitesse"]), (0, "2019-04-20", "lente"))
        self.assertFalse(chaleur.completer(data))
        data = d(a=front(chaleur_date=""), b={"groupe": "Inconnu", "statut": "actif", "presages": []})
        chaleur.completer(data)
        self.assertEqual(data["fronts"]["a"]["chaleur_date"], "2019-04-20")
        self.assertEqual(data["fronts"]["b"]["vitesse"], "normale")
        sans = d(date_jeu="", a=front(chaleur_date=""))
        chaleur.completer(sans)
        self.assertEqual(sans["fronts"]["a"]["chaleur_date"], "")


if __name__ == "__main__":
    unittest.main()
