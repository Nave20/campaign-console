# Campaign Console

Application de bureau pour le MJ d'une campagne de jeu de rôle : elle héberge le serveur central « control-room » (Python, bibliothèque standard uniquement).

## Lancer le serveur

Double-cliquer sur `start-server.cmd` (ou `python server\control_room_server.py http`).

## Lancer les tests

```
PYTHONUTF8=1 python -m unittest discover -s server/tests -v
```
