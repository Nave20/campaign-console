# Campaign Console

Outils pour le MJ d'une campagne de jeu de rôle. Pour l'instant : le serveur central « control-room » et les outils de migration ; l'application de bureau (Tauri) est dans `app/`. Python 3.10+, bibliothèque standard uniquement.

## Serveur control-room

Le serveur fait foi : il garde dans un seul fichier JSON les unités, la carte de Paris et la campagne (fronts, décisions, directions, crises, journal, date en jeu). Ses clients sont Foundry, l'application Campaign Console et Claude. Deux modes lisent et écrivent le même fichier (verrou de fichier, écriture atomique, sauvegardes datées) :

- `python server/control_room_server.py http [--port 30010] [--donnees CHEMIN]` : API HTTP sur 127.0.0.1 (ou double-clic sur `start-server.cmd`). Routes principales : `GET /sante`, `GET /unites`, `PUT` ou `DELETE /unites/<id>`, `GET` ou `PUT /carte` (blocs envoyés seulement), `PUT` ou `DELETE /carte/<bloc>/<id>` (bloc : lieux, factions, arrondissements, quartiers ; `DELETE` seulement pour lieux et factions), `GET /campagne`, `PUT` ou `DELETE /campagne/<collection>/<id>`, `POST /campagne/decisions`, `POST /campagne/occupants` (corps `{"occupant": {...}, "mode": "promotion"|"en_plus"}`), `POST /campagne/occupants/<id>/retirer` (`{"place": "liberer"|"supprimer"}`), `POST /campagne/occupants/<id>/deplacer` (`{"rang", "sous_groupe"}`), `POST /campagne/forces/<id>/places` (`{"sous_groupe", "rang", "delta"}`), `POST /campagne/fronts/<id>/chaleur` (`{"valeur"}` ou `{"delta"}`, et `{"vitesse"}` : `arret`, `lente`, `normale`, `rapide`), `PUT /chauffe` (un ou plusieurs de `jours_plein`, `baisse_decision`, `baisse_presage`, `pas`), `PUT /etat`, `POST /diffusion` (corps `{"quoi": "carte"}` ; « Montrer aux joueurs », état en mémoire seulement) et `GET /diffusion` (`seq`, `quoi`, `quand`).
- `python server/control_room_server.py mcp [--donnees CHEMIN]` : serveur MCP local, lancé par l'application Claude. Outils : `lister_unites`, `modifier_unite`, `lire_carte`, `synchroniser_carte`, `lire_campagne`, `lire_forces`, `ecrire_force`, `modifier_places`, `placer_occupant`, `modifier_occupant`, `retirer_occupant`, `deplacer_occupant`, `ajouter_decision`, `regler_chaleur`, `modifier_date_jeu`, `etat_serveur_foundry`, `lancer_serveur_foundry`.

## Migration des artefacts

- `python tools/migrer_artefacts.py <export> [--donnees CHEMIN] [--essai] [--forcer]` : importe un export des artefacts (un fichier JSON par document) dans le fichier de données. Tout ou rien, avec une copie `avant-migration-….json`. `--essai` valide et affiche les comptes sans rien écrire ; la migration est refusée si elle supprimerait des documents absents de l'export, sauf avec `--forcer`.
- `python tools/verifier_migration.py <export> [--donnees CHEMIN] [--avant COPIE]` : compare l'export au fichier migré, document par document ; `--avant` donne la copie d'avant la migration (code de sortie 0 : aucune différence, 1 : différences, 2 : vérification impossible).

## Tracés de Paris

`app/src/carte/paris-geo.json` contient les contours des 20 arrondissements, des 80 quartiers et de la Seine (géographie publique). Source : données ouvertes de la Ville de Paris (opendata.paris.fr), licence ODbL.

- `python tools/extraire_geo.py <page.html> <sortie.json>` : extrait ces tracés de la page « Paris occulte » (ligne `const GEO = {…};`), sans rien copier d'autre de la page. Code de sortie 1 si `GEO` est introuvable.

## Lancer les tests

```
PYTHONUTF8=1 python -m unittest discover -s server/tests -v
```

## Application (Tauri)

Prérequis : Node 24, Rust stable (`x86_64-pc-windows-msvc`), outils de compilation C++ de Visual Studio et Windows SDK.

```
cd app
npm install
npm run tauri dev     # lance l'application en développement
npm test              # tests de l'interface (Vitest)
cd src-tauri && cargo test   # tests du cœur Rust
```

Construire l'installateur Windows : `cd app && npm run tauri build`. Il se trouve ensuite dans `app/src-tauri/target/release/bundle/nsis/` et embarque le serveur Python (`server/*.py`, sans les tests). Python doit être installé sur le poste (`python` dans le PATH, ou la variable `CAMPAIGN_CONSOLE_PYTHON`).
