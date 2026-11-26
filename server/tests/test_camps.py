import json
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
import camps  # noqa: E402

RACINE = Path(__file__).resolve().parents[2]
FACTIONS = {
    "rouge": {"nom": "Les Rouges", "groupe": "Rouges"},
    "bleu": {"nom": "Les Bleus", "groupe": "Bleus"},
    "gris": {"nom": "Les Gris", "groupe": "Autres"},
}
NEUTRE = {"camp": None, "egalite": [], "tranche": False}


def carte(arrs=None, quartiers=None):
    return {"factions": FACTIONS,
            "arrondissements": {str(n): v for n, v in (arrs or {}).items()},
            "quartiers": {str(n): {"controle": c} for n, c in (quartiers or {}).items()}}


class TestCamps(unittest.TestCase):
    def test_majorite_nette(self):
        r = camps.camps(carte({1: {}}, {1: "rouge", 2: "rouge", 3: "rouge", 4: "bleu"}))
        self.assertEqual(r["1"], {"camp": "Rouges", "egalite": [], "tranche": False})

    def test_quartier_sans_controle_herite(self):
        c = carte({1: {"controle": "bleu"}}, {1: "rouge"})
        c["quartiers"].update({"2": {}, "3": {"controle": ""}, "4": {}})
        self.assertEqual(camps.camps(c)["1"]["camp"], "Bleus")

    def test_quartier_absent_herite(self):
        c = carte({1: {"controle": "bleu"}}, {1: "rouge"})
        self.assertEqual(camps.camps(c)["1"], {"camp": "Bleus", "egalite": [], "tranche": False})

    def test_autres_ne_compte_pas(self):
        c = carte({1: {}}, {1: "gris", 2: "gris", 3: "rouge"})
        c["quartiers"]["4"] = {}
        self.assertEqual(camps.camps(c)["1"]["camp"], "Rouges")

    def test_egalite(self):
        r = camps.camps(carte({1: {}}, {1: "rouge", 2: "rouge", 3: "bleu", 4: "bleu"}))
        self.assertEqual(r["1"], {"camp": None, "egalite": ["Bleus", "Rouges"], "tranche": False})

    def test_egalite_tranchee(self):
        r = camps.camps(carte({1: {"camp": "Bleus"}}, {1: "rouge", 2: "rouge", 3: "bleu", 4: "bleu"}))
        self.assertEqual(r["1"], {"camp": "Bleus", "egalite": ["Bleus", "Rouges"], "tranche": True})

    def test_choix_hors_egalite_ignore(self):
        r = camps.camps(carte({1: {"camp": "Bleus"}}, {1: "rouge", 2: "rouge", 3: "rouge", 4: "bleu"}))
        self.assertEqual(r["1"], {"camp": "Rouges", "egalite": [], "tranche": False})
        r = camps.camps(carte({1: {"camp": "Verts"}}, {1: "rouge", 2: "rouge", 3: "bleu", 4: "bleu"}))
        self.assertIsNone(r["1"]["camp"])
        self.assertFalse(r["1"]["tranche"])

    def test_aucun_quartier_compte(self):
        self.assertEqual(camps.camps(carte({1: {}}))["1"], NEUTRE)

    def test_carte_vide_vingt_neutres(self):
        r = camps.camps({})
        self.assertEqual(list(r), [str(n) for n in range(1, 21)])
        self.assertTrue(all(v == NEUTRE for v in r.values()))

    def test_codes_quartiers(self):
        self.assertEqual(list(camps.codes_quartiers(1)), [1, 2, 3, 4])
        self.assertEqual(list(camps.codes_quartiers(20)), [77, 78, 79, 80])

    def test_numerotation_du_trace(self):
        geo = json.loads((RACINE / "app" / "src" / "carte" / "paris-geo.json").read_text(encoding="utf-8"))
        self.assertEqual(len(geo["qu"]), 80)
        for code, q in geo["qu"].items():
            self.assertEqual(q["ar"], (int(code) - 1) // 4 + 1, code)


if __name__ == "__main__":
    unittest.main()
