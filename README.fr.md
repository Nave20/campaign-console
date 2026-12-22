<p align="center">
  <img src=".github/assets/banner.svg" width="100%" alt="Campaign Console : une salle de contrôle de bureau pour les MJ de jeu de rôle">
</p>

<p align="center"><a href="README.md">English</a> · <b>Français</b></p>

<p align="center">
  <img src=".github/assets/preview.webp" width="100%" alt="L'accueil : huit cartes sur un cercle autour d'un plan de Paris ; deux arrondissements changent de camp">
</p>

**Tout ce qu'un MJ suit entre deux séances, sur un écran qui se met à jour tout seul.** Campaign Console réunit les menaces, les décisions, les factions, les troupes et une carte de Paris. Un petit serveur local garde les données : l'application de bureau, un module Foundry VTT et Claude lisent et écrivent la même campagne.

> [!NOTE]
> L'application est faite pour une campagne du Monde des Ténèbres à Paris : la carte et les titres d'actes sont liés à ce cadre. Python 3.10+ doit être installé : l'application lance le serveur elle-même.

<p align="center">
  <img src=".github/assets/carte.webp" width="100%" alt="Le plan Carte en plein écran : Paris colorié par camp, la légende par camp, la liste « À trancher » et la fiche d'un lieu en lecture">
</p>
<p align="center"><sub>Carte : tout l'écran est la carte. Un clic sur un lieu, un arrondissement ou un quartier ouvre sa fiche en lecture, puis « Modifier ».</sub></p>

Les captures utilisent des données de démonstration inventées (`tools/donnees_demo.py`), dans le thème « Carte du ciel ».

## Ce que fait l'application

- **Des fronts qui chauffent.** Chaque menace porte une jauge, de froid à plein. Elle monte quand la date en jeu avance, baisse quand une décision ou un présage déclenché y répond, et ne déclenche rien toute seule.
- **Une carte qui suit la table.** Vingt arrondissements, quatre-vingts quartiers, la Seine, La Défense et 25 monuments réels, sur une carte en plein écran aux outils flottants, avec une légende par camp. Le serveur calcule le camp qui tient chaque arrondissement à partir de ses quartiers ; une égalité est hachurée, listée sous « À trancher », et redemandée à chaque nouvelle égalité. La fiche s'ouvre près du clic, se déplace et se replie ; l'« Aperçu joueurs » ne montre que ce que les joueurs savent.
- **Des cabales par-dessus les forces.** Le plan Forces a des onglets « Cabales » et « Rédempteurs » qui regroupent les personnages par cabale ou par bande, quelle que soit leur faction, avec l'origine et le rang de chacun, la mission de l'unité rattachée et les mêmes modifications que la vue de base. Un clic sur l'étiquette d'une cabale l'ouvre, où qu'on soit.
- **Les factions dans les forces.** Choisir une force montre aussi sa faction. Une case d'attitude se place au-dessus de la pyramide des places : le représentant, cinq crans d'Hostile à Allié, et la tendance. Sous la liste des forces viennent le résumé, ce qu'on voit, ce qui peut les faire changer, les choix de tendance et d'attitude, et les notes du MJ. L'équilibre du Conseil ouvre le groupe Traditions. Une maison qui a sa propre faction, comme les Tremere ou les Nosferatu dans la Camarilla, affiche cette faction quand on la choisit. Une faction qui n'a pas encore de force figure dans son groupe avec une pyramide vide « À créer ».
- **Huit plans, une touche chacun.** Fronts, Décisions, Unités, Carte, Vault, Crises, Forces, Coffre. Les touches `1` à `8` ouvrent un plan, `0` ou `Échap` revient à l'accueil.
- **Les unités et le suivi de mission.** Le plan Unités liste une ligne compacte par unité sous son groupe (insigne, statut, retour, mages, Arété, puissance) et la déplie sur ses détails et ses commandes. On y règle sa résidence parmi les lieux de la carte et on choisit son insigne dans une grille des 9 planètes et 30 écussons (un écusson porté par une autre unité est grisé). Pour une unité engagée ou blessée, on peut suivre une mission : une difficulté, un objectif et un tableau de jets. En tapant les faces des dés, les réussites se remplissent (1 compte −1, un 10 compte +2, une face au moins égale à la difficulté compte +1) et on peut corriger le résultat avant d'enregistrer. Les missions finies vont dans un historique replié. Les membres se lisent dans Forces, avec un bouton qui y ouvre la cabale de l'unité. Ce suivi est réservé au MJ et n'apparaît jamais dans ce que lit Foundry.
- **La vault Obsidian, en recherche.** Le plan Vault cherche dans les notes de campagne et affiche la note à côté des résultats.
- **Une seule source.** Un fichier JSON derrière un serveur local, avec verrou de fichier, écriture atomique et sauvegardes datées. Les mêmes données sont servies en HTTP et en outils MCP.
- **Deux thèmes.** « Plan de Paris » et « Carte du ciel », trois niveaux d'animation, et le réglage système de réduction des animations est respecté.

## Essayer avec les données de démonstration

```
python tools/donnees_demo.py demo.json
python server/control_room_server.py http --donnees demo.json
```

Pour remplir le coffre d'une vraie campagne depuis un fichier JSON : `python tools/remplir_coffre.py <fichier.json>` (aperçu ; `--ecrire` pour écrire).

Puis, dans `app/` : `npm install` et `npm run tauri dev`. L'application utilise le port 30010 et adopte un serveur déjà lancé. Sans `--donnees`, le serveur prend son fichier par défaut et part d'une campagne vide.

## Serveur control-room

Le serveur fait foi : il garde dans un seul fichier JSON les unités, la carte de Paris et la campagne (fronts, décisions, directions, crises, journal, date en jeu). Ses clients sont Foundry, l'application Campaign Console et Claude. Deux modes lisent et écrivent le même fichier :

- `python server/control_room_server.py http [--port 30010] [--donnees CHEMIN]` : API HTTP sur 127.0.0.1 (ou double-clic sur `start-server.cmd`). Routes principales :
  - `GET /sante`, `GET /unites`, `PUT` ou `DELETE /unites/<id>` ;
  - `GET /missions`, `POST` ou `PUT /missions/<unité>` (démarrer ou régler la mission suivie), `POST /missions/<unité>/jets`, `PUT` ou `DELETE /missions/<unité>/jets/<id>`, `POST /missions/<unité>/terminer` : suivi réservé au MJ, jamais renvoyé par `GET /unites` ni `GET /campagne` ;
  - `GET` ou `PUT /carte` (blocs envoyés seulement), `PUT` ou `DELETE /carte/<bloc>/<id>` (bloc : `lieux`, `factions`, `arrondissements`, `quartiers` ; `DELETE` seulement pour `lieux` et `factions`) ;
  - `GET /campagne`, `PUT` ou `DELETE /campagne/<collection>/<id>`, `POST /campagne/decisions` ;
  - `POST /campagne/occupants` (corps `{"occupant": {...}, "mode": "promotion"|"en_plus"}`), `POST /campagne/occupants/<id>/retirer` (`{"place": "liberer"|"supprimer"}`), `POST /campagne/occupants/<id>/deplacer` (`{"rang", "sous_groupe"}`), `POST /campagne/forces/<id>/places` (`{"sous_groupe", "rang", "delta"}`) ;
  - `POST /campagne/fronts/<id>/chaleur` (`{"valeur"}` ou `{"delta"}`, et `{"vitesse"}` : `arret`, `lente`, `normale`, `rapide`), `PUT /chauffe` (un ou plusieurs de `jours_plein`, `baisse_decision`, `baisse_presage`, `pas`) ;
  - `POST /coffre/mouvements`, `POST /coffre/teintes`, `PUT /coffre/teintes/<id>`, `POST /coffre/lignes`, `PUT` ou `DELETE /coffre/lignes/<id>`, `POST /coffre/paiements`, `PUT /coffre/paiements/<id>` : toutes renvoient la campagne ; le coffre se lit par `GET /campagne` (clé `coffre`) ;
  - `PUT /etat`, `POST /diffusion` (corps `{"quoi": "carte"}`, ou `{"quoi": "lieu", "lieu": "<id>"}` pour un lieu déjà révélé aux joueurs ; « Montrer aux joueurs », état en mémoire seulement) et `GET /diffusion` (`seq`, `quoi`, `quand`, `image`, `lieu`).
- `python server/control_room_server.py mcp [--donnees CHEMIN]` : serveur MCP local, lancé par l'application Claude. Outils : `lister_unites`, `modifier_unite`, `lire_carte`, `synchroniser_carte`, `lire_campagne`, `lire_forces`, `ecrire_force`, `modifier_places`, `placer_occupant`, `modifier_occupant`, `retirer_occupant`, `deplacer_occupant`, `ajouter_decision`, `regler_chaleur`, `modifier_front`, `lire_coffre`, `ajouter_mouvement_coffre`, `lire_missions`, `suivre_mission`, `noter_jet_mission`, `modifier_jet_mission`, `supprimer_jet_mission`, `terminer_mission`, `modifier_date_jeu`, `etat_serveur_foundry`, `lancer_serveur_foundry`.

### Le camp d'un arrondissement

`GET /carte` renvoie `camps` : pour chacun des vingt arrondissements, le camp qui le tient. Il est calculé à chaque lecture, jamais stocké.

- Un camp est le `groupe` d'une faction de la carte. Le groupe `Autres` et les quartiers sans contrôle ne comptent pour personne.
- On compte les quatre quartiers ; un quartier sans contrôle propre prend celui de son arrondissement.
- Le camp qui a le plus de quartiers tient l'arrondissement. En cas d'égalité, `camp` vaut `null` et `egalite` liste les camps à égalité.
- Le MJ tranche dans la fiche de l'arrondissement du plan Carte (champ `camp`), ou depuis la liste « À trancher » en haut à droite. Ce choix ne vaut que pour l'égalité tranchée : dès qu'une écriture change l'égalité de l'arrondissement (elle disparaît, apparaît ou change de camps), le serveur efface le choix, et toute nouvelle égalité est à trancher de nouveau. Un client qui n'envoie pas ce champ ne l'efface jamais.

## Le plan Carte

- Plein écran : champ de recherche et boutons « Poser un lieu », « Aperçu joueurs », « Montrer aux joueurs », « Repères » et « Factions » sur une barre flottante ; légende en bas à gauche (groupes repliables), zoom et « Recentrer » en bas à droite.
- Couches reprises de la première version de la carte : numéros d'arrondissement (cliquables), Seine, 25 monuments réels masquables, portes du Conseil en arches, ellipse du royaume du Conseil, La Défense hors de Paris.
- Un clic sur un lieu, un arrondissement ou un quartier ouvre sa fiche près du clic, en lecture ; « Modifier » la passe en formulaire. La fiche se déplace par sa barre de titre et se replie d'un double-clic ; ✕ ou `Échap` la ferme.
- L'« Aperçu joueurs » redessine la carte depuis la vue des joueurs seule : les lieux cachés et les notes du MJ ne sont pas du tout dans la page. « Montrer aux joueurs » envoie la carte, ou un lieu révélé, à Foundry.

## Migration des artefacts

- `python tools/migrer_artefacts.py <export> [--donnees CHEMIN] [--essai] [--forcer]` : importe un export des artefacts (un fichier JSON par document) dans le fichier de données. Tout ou rien, avec une copie `avant-migration-….json`. `--essai` valide et affiche les comptes sans rien écrire ; la migration est refusée si elle supprimerait des documents absents de l'export, sauf avec `--forcer`.
- `python tools/verifier_migration.py <export> [--donnees CHEMIN] [--avant COPIE]` : compare l'export au fichier migré, document par document ; `--avant` donne la copie d'avant la migration (code de sortie 0 : aucune différence, 1 : différences, 2 : vérification impossible).

## Tracés de Paris

`app/src/carte/paris-geo.json` contient les contours des 20 arrondissements, des 80 quartiers et de la Seine (géographie publique). Source : données ouvertes de la Ville de Paris (opendata.paris.fr), licence ODbL.

- `python tools/extraire_geo.py <page.html> <sortie.json>` : extrait ces tracés d'une page qui les contient (ligne `const GEO = {…};`), sans rien copier d'autre. Code de sortie 1 si `GEO` est introuvable.

## Développement

Prérequis : Python 3.10+, Node 24, Rust stable (`x86_64-pc-windows-msvc`), outils de compilation C++ de Visual Studio et Windows SDK.

```
# tests du serveur (bibliothèque standard seulement)
PYTHONUTF8=1 python -m unittest discover -s server/tests

# tests de l'interface (Vitest), depuis app/
npm test

# vérification des types et construction de l'interface, depuis app/
npm run build

# tests du cœur Rust, depuis app/src-tauri/
cargo test

# régénérer la bannière du README
node tools/readme-banner.mjs
```

Construire l'installateur Windows : `cd app && npm run tauri build`. Il se trouve ensuite dans `app/src-tauri/target/release/bundle/nsis/` et embarque le serveur Python (`server/*.py`, sans les tests). Python doit être installé sur le poste (`python` dans le PATH, ou la variable `CAMPAIGN_CONSOLE_PYTHON`).

## Crédits

- Tracés de Paris : données ouvertes de la Ville de Paris ([opendata.paris.fr](https://opendata.paris.fr)), licence ODbL.
- Construit avec [Tauri](https://tauri.app), [Vite](https://vite.dev) et les polices Barlow Condensed, IM Fell English SC et Noto Sans Runic (via Fontsource).
- Outil de fan pour une campagne maison. Sans lien avec les éditeurs du Monde des Ténèbres.

<p align="center"><sub>Fait par Nave20, MJ et étudiant à 42 Lyon.</sub></p>
