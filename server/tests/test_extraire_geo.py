import json
import sys
import tempfile
import unittest
from pathlib import Path

RACINE = Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(RACINE / "tools"))
from extraire_geo import main  # noqa: E402

GEO = {"W": 1000, "H": 500.5, "lon0": 2.2, "lat1": 48.9, "k": 0.65, "s": 6000.0, "seine": "M0,0L1,1",
       "arr": {"1": {"d": "M0,0Z", "nom": "Premier d'essai", "cx": 1, "cy": 2}},
       "qu": {"1": {"d": "M1,1Z", "nom": "Quartier d'essai", "ar": 1, "cx": 3, "cy": 4, "autre": "x"}},
       "old": {"secret": "à ne pas copier"}}
PAGE = "<html><script>\nconst LIEUX = {};\nconst GEO = " + json.dumps(GEO) + ";\nconst Z = 1;\n</script></html>"


class ExtraireGeoTest(unittest.TestCase):
    def test_extrait_les_cles(self):
        with tempfile.TemporaryDirectory() as d:
            page, sortie = Path(d) / "p.html", Path(d) / "s.json"
            page.write_text(PAGE, encoding="utf-8")
            self.assertEqual(main([str(page), str(sortie)]), 0)
            j = json.loads(sortie.read_text(encoding="utf-8"))
        self.assertEqual(sorted(j), sorted(["W", "H", "lon0", "lat1", "k", "s", "seine", "arr", "qu"]))
        self.assertNotIn("old", j)
        self.assertEqual(j["arr"]["1"], {"d": "M0,0Z", "nom": "Premier d'essai"})
        self.assertEqual(j["qu"]["1"], {"d": "M1,1Z", "nom": "Quartier d'essai", "ar": 1, "cx": 3, "cy": 4})

    def test_sans_geo_code_1(self):
        with tempfile.TemporaryDirectory() as d:
            page, sortie = Path(d) / "p.html", Path(d) / "s.json"
            page.write_text("<html>rien</html>", encoding="utf-8")
            self.assertEqual(main([str(page), str(sortie)]), 1)
            self.assertFalse(sortie.exists())


if __name__ == "__main__":
    unittest.main()
