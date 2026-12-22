<p align="center">
  <img src=".github/assets/banner.svg" width="100%" alt="Campaign Console: a desktop control room for tabletop RPG game masters">
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Windows-desktop_app-ff5f45?style=flat-square&labelColor=12141a" alt="Windows desktop app">
  <img src="https://img.shields.io/badge/version-0.1.0-ffb21e?style=flat-square&labelColor=12141a" alt="Version 0.1.0">
  <img src="https://img.shields.io/badge/Tauri-2-14c8a8?style=flat-square&labelColor=12141a" alt="Tauri 2">
  <img src="https://img.shields.io/badge/TypeScript-Vite-3d9bff?style=flat-square&labelColor=12141a" alt="TypeScript and Vite">
  <img src="https://img.shields.io/badge/Python-3.10+-ffb21e?style=flat-square&labelColor=12141a" alt="Python 3.10+">
</p>

<p align="center"><b>English</b> · <a href="README.fr.md">Français</a></p>

<p align="center">
  <img src=".github/assets/preview.webp" width="100%" alt="The home screen: eight cards on a circle around a flat map of Paris; two districts change sides">
</p>

**Everything a game master tracks between two sessions, on one screen that updates itself.** Campaign Console keeps the threats, the decisions, the factions, the troops and a map of Paris in one place. A small local server holds the data, so the desktop app, a Foundry VTT module and Claude all read and write the same campaign.

> [!NOTE]
> The interface is in French, and so are the server routes and tool names. The app is built for one long-running World of Darkness campaign set in Paris; the map and the act titles are tied to that setting. Python 3.10+ must be installed: the app starts the server itself.

<table>
  <tr>
    <td width="33%"><img src=".github/assets/fronts.webp" alt="Fronts"><br><sub>Fronts: every threat has a heat gauge that rises with the in-game date.</sub></td>
    <td width="33%"><img src=".github/assets/factions.webp" alt="Factions"><br><sub>Factions, now in the Forces view: who backs the Council, who is drifting away, and what would change their mind.</sub></td>
    <td width="33%"><img src=".github/assets/forces.webp" alt="Forces"><br><sub>Forces: head counts by rank, with named characters on their seats.</sub></td>
  </tr>
</table>

<p align="center">
  <img src=".github/assets/carte.webp" width="100%" alt="The Carte view in full screen: Paris coloured by side, a legend grouped by side, the « À trancher » list of tied districts, and the reading sheet of a place">
</p>
<p align="center"><sub>Carte: the whole screen is the map. Click a place, a district or a quarter to read its sheet, then « Modifier ».</sub></p>

<sub>All screenshots use invented demo data (<code>tools/donnees_demo.py</code>), in the « Carte du ciel » theme.</sub>

## Features

- **Fronts that heat up.** Each threat carries a gauge from cold to full. It rises as the in-game date moves forward, drops when a decision or a triggered omen answers it, and never fires on its own.
- **A map that follows the table.** Twenty districts, eighty quarters, the Seine, La Défense and 25 real landmarks, on a full-screen map with floating tools and a legend grouped by side. The server works out which side holds each district from its quarters; a tie is hatched, listed under « À trancher », and asked again whenever a new tie appears. A sheet opens next to the click, can be dragged and folded, and the « Aperçu joueurs » mode shows only what the players know.
- **Cabals across forces.** The Forces view has « Cabales » and « Rédempteurs » tabs that group characters by cabal or gang whatever their faction, with each member's origin and rank, the linked unit's mission, and the same editing as the base view. Clicking a cabal tag anywhere opens it.
- **Factions inside Forces.** Pick a force and its faction comes with it. An attitude box sits above the seat pyramid: the spokesperson, five steps from Hostile to Allied, and the trend. Under the list of forces come the summary, what can be seen, what would change their mind, the trend and attitude pickers and the GM's notes. The Council's balance heads the Traditions group. A house with its own faction, such as Tremere or Nosferatu in the Camarilla, shows that faction when you pick the house. A faction without a force yet is listed in its group with an empty « À créer » pyramid.
- **Eight views, one keystroke each.** Fronts, Décisions, Unités, Carte, Vault, Crises, Forces, Coffre. Keys `1` to `8` open a view, `0` or `Esc` goes home.
- **Units and mission tracking.** The Unités view lists one compact row per unit under its group (insignia, status, return date, mages, Arété, strength) and unfolds it on its details and commands. There you set its residence from the map's places and pick its insignia from a grid of the 9 planets and 30 shields (a shield worn by another unit is greyed out). For an engaged or wounded unit you can track a mission: a difficulty, an objective, and a table of rolls. Typing the dice faces fills in the successes (1 counts −1, a 10 counts +2, a face at or above the difficulty counts +1), and you can overwrite the result before saving. Finished missions go to a collapsed history. Members are read from Forces, with a button that opens the unit's cabal there. This tracking is for the GM only and never appears in what Foundry reads.
- **Your Obsidian vault, searchable.** The Vault view searches campaign notes and renders them next to the result list.
- **One source of truth.** A single JSON file behind a local server, with a file lock, atomic writes and dated backups. The same data is served over HTTP and as MCP tools.
- **Two themes.** « Plan de Paris » (a staff map) and « Carte du ciel » (a star atlas), with three animation levels and support for reduced motion.

## How it works

```mermaid
flowchart LR
  A[Campaign Console<br>desktop app]:::coral -->|every 3 s| S[(control-room server<br>one JSON file)]:::amber
  F[Foundry VTT module]:::sky -->|HTTP| S
  C[Claude]:::teal -->|MCP tools| S
  classDef coral fill:#12141a,stroke:#ff5f45,color:#f3f4f6,stroke-width:2px
  classDef amber fill:#12141a,stroke:#ffb21e,color:#f3f4f6,stroke-width:2px
  classDef sky fill:#12141a,stroke:#3d9bff,color:#f3f4f6,stroke-width:2px
  classDef teal fill:#12141a,stroke:#14c8a8,color:#f3f4f6,stroke-width:2px
```

The server is the authority: clients never compute shared state on their own, they ask for it. The app polls every three seconds and redraws only what changed, so an edit made from Foundry or by Claude shows up on the home screen without a reload.

## Quick start

1. Install Python 3.10+, Node 24 and Rust stable (`x86_64-pc-windows-msvc`, with the Visual Studio C++ build tools and the Windows SDK).
2. Write the invented demo campaign to a file:
   ```
   python tools/donnees_demo.py demo.json
   ```
   (To fill the coffre of a real campaign from a JSON file: `python tools/remplir_coffre.py <file.json>` previews; add `--ecrire` to write.)
3. Start the server on that file (the app uses port 30010 and adopts a server that is already running):
   ```
   python server/control_room_server.py http --donnees demo.json
   ```
4. Start the app:
   ```
   cd app
   npm install
   npm run tauri dev
   ```

Without `--donnees`, the server uses its default data file and starts from an empty campaign.

<details>
<summary><b>Full feature guide</b></summary>

### The control-room server

It keeps units, the map of Paris and the campaign (fronts, decisions, faction leaderships, crises, log, in-game date) in one JSON file. Two modes read and write that same file.

- `python server/control_room_server.py http [--port 30010] [--donnees PATH]`: HTTP API on 127.0.0.1 (or double-click `start-server.cmd`). Main routes:
  - `GET /sante`, `GET /unites`, `PUT` or `DELETE /unites/<id>`;
  - `GET /missions`, `POST` or `PUT /missions/<unit>` (start or adjust the tracked mission), `POST /missions/<unit>/jets`, `PUT` or `DELETE /missions/<unit>/jets/<id>`, `POST /missions/<unit>/terminer`: GM-only tracking, never returned by `GET /unites` or `GET /campagne`;
  - `GET` or `PUT /carte` (only the blocks you send), `PUT` or `DELETE /carte/<bloc>/<id>` (bloc: `lieux`, `factions`, `arrondissements`, `quartiers`; `DELETE` only for `lieux` and `factions`);
  - `GET /campagne`, `PUT` or `DELETE /campagne/<collection>/<id>`, `POST /campagne/decisions`;
  - `POST /campagne/occupants` (body `{"occupant": {...}, "mode": "promotion"|"en_plus"}`), `POST /campagne/occupants/<id>/retirer` (`{"place": "liberer"|"supprimer"}`), `POST /campagne/occupants/<id>/deplacer` (`{"rang", "sous_groupe"}`), `POST /campagne/forces/<id>/places` (`{"sous_groupe", "rang", "delta"}`);
  - `POST /campagne/fronts/<id>/chaleur` (`{"valeur"}` or `{"delta"}`, and `{"vitesse"}`: `arret`, `lente`, `normale`, `rapide`), `PUT /chauffe` (any of `jours_plein`, `baisse_decision`, `baisse_presage`, `pas`);
  - `POST /coffre/mouvements`, `POST /coffre/teintes`, `PUT /coffre/teintes/<id>`, `POST /coffre/lignes`, `PUT` or `DELETE /coffre/lignes/<id>`, `POST /coffre/paiements`, `PUT /coffre/paiements/<id>`: all return the campaign; the coffre itself is read through `GET /campagne` (key `coffre`);
  - `PUT /etat`, `POST /diffusion` (body `{"quoi": "carte"}`, or `{"quoi": "lieu", "lieu": "<id>"}` for a place already revealed to players: « Montrer aux joueurs », kept in memory only) and `GET /diffusion` (`seq`, `quoi`, `quand`, `image`, `lieu`).
- `python server/control_room_server.py mcp [--donnees PATH]`: local MCP server, started by the Claude app. Tools: `lister_unites`, `modifier_unite`, `lire_carte`, `synchroniser_carte`, `lire_campagne`, `lire_forces`, `ecrire_force`, `modifier_places`, `placer_occupant`, `modifier_occupant`, `retirer_occupant`, `deplacer_occupant`, `ajouter_decision`, `regler_chaleur`, `modifier_front`, `lire_coffre`, `ajouter_mouvement_coffre`, `lire_missions`, `suivre_mission`, `noter_jet_mission`, `modifier_jet_mission`, `supprimer_jet_mission`, `terminer_mission`, `modifier_date_jeu`, `etat_serveur_foundry`, `lancer_serveur_foundry`.

### Who holds a district

`GET /carte` returns `camps`: for each of the twenty districts, the side that holds it. It is computed on every read and never stored.

- A side is the `groupe` of a map faction. The group `Autres` and quarters without control count for nobody.
- The four quarters of a district are counted; a quarter without its own control takes the control of its district.
- The side with the most quarters holds the district. On a tie, `camp` is `null` and `egalite` lists the tied sides.
- The game master settles a tie in the district sheet of the Carte view (field `camp`), or from the « À trancher » list in its top-right corner. The choice only covers the tie it settled: as soon as a write changes that district's tie (it ends, appears or involves other sides), the server erases the choice, so any new tie must be settled again. A client that does not send the field never erases it.

### The Carte view

- Full screen, with a search field and the buttons « Poser un lieu », « Aperçu joueurs », « Montrer aux joueurs », « Repères » and « Factions » on a floating bar; legend bottom-left (groups fold), zoom and « Recentrer » bottom-right.
- Layers taken from the first version of the map: district numbers (clickable), the Seine, 25 real landmarks that can be hidden, Council gates drawn as arches, the ellipse of the Council's realm, and La Défense outside Paris.
- Clicking a place, district or quarter opens its sheet next to the click, in reading mode; « Modifier » turns it into a form. Drag the sheet by its title bar, double-click the bar to fold it; ✕ or `Esc` closes it.
- « Aperçu joueurs » redraws the map from the players' view only: hidden places and game master notes are not in the page at all. « Montrer aux joueurs » sends the map, or a revealed place, to Foundry.

### Migrating older data

- `python tools/migrer_artefacts.py <export> [--donnees PATH] [--essai] [--forcer]`: imports an export (one JSON file per document) into the data file. All or nothing, with a copy named `avant-migration-….json`. `--essai` validates and prints the counts without writing; the migration is refused if it would delete documents missing from the export, unless `--forcer` is given.
- `python tools/verifier_migration.py <export> [--donnees PATH] [--avant COPY]`: compares the export with the migrated file, document by document (exit code 0: no difference, 1: differences, 2: check impossible).

### Paris outlines

`app/src/carte/paris-geo.json` holds the outlines of the 20 districts, the 80 quarters and the Seine (public geography).

- `python tools/extraire_geo.py <page.html> <output.json>`: extracts these outlines from a page that embeds them (line `const GEO = {…};`). Exit code 1 if `GEO` is not found.

### Windows installer

`cd app && npm run tauri build` writes the installer to `app/src-tauri/target/release/bundle/nsis/`. It bundles the Python server (`server/*.py`, without the tests). Python must be on the machine (`python` in the PATH, or the `CAMPAIGN_CONSOLE_PYTHON` variable).

</details>

## Development

```
# server tests (Python standard library only)
PYTHONUTF8=1 python -m unittest discover -s server/tests

# interface tests (Vitest), from app/
npm test

# type check and production build of the interface, from app/
npm run build

# Rust core tests, from app/src-tauri/
cargo test

# regenerate the README banner
node tools/readme-banner.mjs
```

## Credits

- Outlines of Paris: open data from the City of Paris ([opendata.paris.fr](https://opendata.paris.fr)), ODbL licence.
- Built with [Tauri](https://tauri.app), [Vite](https://vite.dev) and the fonts Barlow Condensed, IM Fell English SC and Noto Sans Runic (via Fontsource).
- Fan-made tool for a home campaign. Not affiliated with or endorsed by the publishers of World of Darkness.

<p align="center"><sub>Made by Nave20, Game Master and student at 42 Lyon.</sub></p>
