import contextlib
import io
import sys
import tempfile
import time
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from control_room_server import DonneesIllisibles, Magasin, main, sauvegarder  # noqa: E402


class TestFichierIllisible(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.TemporaryDirectory()
        self.chemin = Path(self.dossier.name) / "data.json"

    def tearDown(self):
        self.dossier.cleanup()

    def _refuse(self, contenu: bytes):
        self.chemin.write_bytes(contenu)
        with self.assertRaises(DonneesIllisibles):
            Magasin(self.chemin).lire()
        self.assertEqual(self.chemin.read_bytes(), contenu)

    def test_fichier_corrompu_refuse(self):
        self._refuse("{pas du json".encode("utf-8"))

    def test_fichier_vide_refuse(self):
        self._refuse(b"")

    def test_json_qui_n_est_pas_un_objet_refuse(self):
        self._refuse(b"[1, 2, 3]")

    def test_fichier_absent_cree(self):
        self.assertEqual(Magasin(self.chemin).lire()["unites"], {})
        self.assertTrue(self.chemin.exists())

    def test_main_quitte_avec_le_code_2(self):
        self.chemin.write_text("{pas du json", encoding="utf-8")
        erreur = io.StringIO()
        with contextlib.redirect_stderr(erreur), self.assertRaises(SystemExit) as fin:
            main(["mcp", "--donnees", str(self.chemin)])
        self.assertEqual(fin.exception.code, 2)
        self.assertIn(str(self.chemin), erreur.getvalue())
        self.assertEqual(self.chemin.read_text(encoding="utf-8"), "{pas du json")
        self.assertFalse((self.chemin.parent / "sauvegardes").exists())


class TestSauvegardes(unittest.TestCase):
    def setUp(self):
        self.dossier = tempfile.TemporaryDirectory()
        self.chemin = Path(self.dossier.name) / "data.json"

    def tearDown(self):
        self.dossier.cleanup()

    def test_sauvegarde_tournante(self):
        self.chemin.write_text('{"version": 3, "unites": {}}', encoding="utf-8")
        debut = time.mktime((2026, 11, 18, 12, 0, 0, 0, 0, -1))
        crees = []
        for n in range(12):
            with mock.patch("time.localtime", return_value=time.localtime(debut + n)):
                crees.append(sauvegarder(self.chemin))
        fichiers = sorted((self.chemin.parent / "sauvegardes").iterdir())
        self.assertEqual(len(fichiers), 10)
        self.assertEqual(fichiers, sorted(crees[2:]))
        self.assertEqual(crees[-1].name, "data-20261118-120011.json")
        self.assertEqual(crees[-1].read_bytes(), self.chemin.read_bytes())

    def test_meme_seconde_noms_distincts(self):
        self.chemin.write_text('{"version": 0, "unites": {}}', encoding="utf-8")
        fige = time.localtime()
        with mock.patch("time.localtime", return_value=fige):
            crees = [sauvegarder(self.chemin, garder=3) for _ in range(5)]
        self.assertEqual(len(set(crees)), 5)
        restants = set((self.chemin.parent / "sauvegardes").iterdir())
        self.assertEqual(restants, set(crees[2:]))  # les plus récentes, malgré la même seconde

    def test_main_cree_une_sauvegarde(self):
        self.chemin.write_text('{"version": 1, "unites": {}}', encoding="utf-8")
        with mock.patch("sys.stdin", io.StringIO("")):  # mode mcp : stdin vide, il s'arrête tout de suite
            main(["mcp", "--donnees", str(self.chemin)])
        fichiers = list((self.chemin.parent / "sauvegardes").iterdir())
        self.assertEqual(len(fichiers), 1)
        self.assertEqual(fichiers[0].read_bytes(), self.chemin.read_bytes())

    def test_fichier_absent(self):
        self.assertIsNone(sauvegarder(self.chemin))


if __name__ == "__main__":
    unittest.main()
