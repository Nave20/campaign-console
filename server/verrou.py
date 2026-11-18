"""
Verrou de fichier entre processus : les modes HTTP et MCP du serveur écrivent le même fichier de données.

Le verrou porte sur un fichier « .lock » à côté des données, jamais sur les données elles-mêmes (sous Windows,
os.replace échoue si la cible est ouverte). msvcrt.locking sous Windows, fcntl.flock ailleurs.
Bibliothèque standard seulement.
"""
import time
from pathlib import Path

try:
    import msvcrt
except ImportError:  # pas Windows
    msvcrt = None
    import fcntl

PAUSE = 0.01  # secondes entre deux tentatives


class VerrouFichier:
    """Gestionnaire de contexte : verrouille `chemin` entre processus, lève TimeoutError après `delai` secondes."""

    def __init__(self, chemin: Path, delai: float = 10.0):
        self.chemin = Path(chemin)
        self.delai = delai
        self._f = None

    def _essayer(self) -> bool:
        try:
            if msvcrt:
                self._f.seek(0)
                msvcrt.locking(self._f.fileno(), msvcrt.LK_NBLCK, 1)  # 1 octet à l'offset 0
            else:
                fcntl.flock(self._f.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            return True
        except OSError:
            return False

    def __enter__(self):
        self.chemin.parent.mkdir(parents=True, exist_ok=True)
        self._f = open(self.chemin, "a+b")
        limite = time.monotonic() + self.delai
        while not self._essayer():
            if time.monotonic() >= limite:
                self._f.close()
                self._f = None
                raise TimeoutError(f"verrou {self.chemin} : toujours pris après {self.delai} s")
            time.sleep(PAUSE)
        return self

    def __exit__(self, *exc):
        try:
            if msvcrt:
                self._f.seek(0)
                msvcrt.locking(self._f.fileno(), msvcrt.LK_UNLCK, 1)
            else:
                fcntl.flock(self._f.fileno(), fcntl.LOCK_UN)
        finally:
            self._f.close()
            self._f = None
        return False
