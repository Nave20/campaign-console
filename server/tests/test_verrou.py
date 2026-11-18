import subprocess
import sys
import tempfile
import time
import unittest
from pathlib import Path

ICI = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ICI))
from control_room_server import Magasin  # noqa: E402

# Chaque sous-processus ouvre son propre Magasin sur le même fichier et crée 100 unités distinctes
ECRIVAIN = """
import sys
sys.path.insert(0, sys.argv[1])
from pathlib import Path
from control_room_server import Magasin
m = Magasin(Path(sys.argv[2]))
for n in range(100):
    m.modifier(f"{sys.argv[3]}{n}", {"force": 1})
"""

# Tient le verrou pendant 3 s ; écrit « pris » sur la sortie dès qu'il l'a
TENEUR = """
import sys, time
sys.path.insert(0, sys.argv[1])
from pathlib import Path
from verrou import VerrouFichier
with VerrouFichier(Path(sys.argv[2])):
    print("pris", flush=True)
    time.sleep(3)
"""


class TestVerrou(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.TemporaryDirectory()
        self.chemin = Path(self.dossier.name) / "data.json"

    def tearDown(self):
        self.dossier.cleanup()

    def test_deux_processus_ne_perdent_rien(self):
        procs = [subprocess.Popen([sys.executable, "-c", ECRIVAIN, str(ICI), str(self.chemin), prefixe],
                                  stderr=subprocess.PIPE, text=True)
                 for prefixe in ("a", "b")]
        for p in procs:
            _, err = p.communicate(timeout=120)
            self.assertEqual(p.returncode, 0, err)
        d = Magasin(self.chemin).lire()
        self.assertEqual(len(d["unites"]), 200)
        self.assertEqual(d["version"], 200)

    def test_delai_depasse(self):
        from verrou import VerrouFichier
        verrou = self.chemin.with_suffix(".lock")
        p = subprocess.Popen([sys.executable, "-c", TENEUR, str(ICI), str(verrou)],
                             stdout=subprocess.PIPE, text=True)
        try:
            self.assertEqual(p.stdout.readline().strip(), "pris")
            debut = time.monotonic()
            with self.assertRaises(TimeoutError):
                with VerrouFichier(verrou, delai=0.5):
                    pass
            self.assertLess(time.monotonic() - debut, 2.5)
        finally:
            p.communicate(timeout=10)
        with VerrouFichier(verrou, delai=1):  # libéré à la fin du sous-processus
            pass


if __name__ == "__main__":
    unittest.main()
