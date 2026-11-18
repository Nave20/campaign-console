# Plan 1 : serveur central et migration

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** faire du serveur `control-room`, déménagé dans ce dépôt, la seule source de toutes les données de campagne (unités, carte, fronts, décisions, directions, crises, journal, date en jeu), y migrer les artefacts de façon vérifiée, puis rebrancher Foundry et Claude dessus.

**Architecture :** le serveur Python existant (HTTP pour Foundry et la future application, MCP pour Claude) est copié tel quel, puis transformé pas à pas. La file d'attente de synchronisation disparaît. Un verrou de fichier entre processus rend sûres les écritures des deux modes. Les nouvelles collections ont leurs validateurs dans un module à part. Un outil de migration construit le fichier de données à partir des exports des artefacts, et un outil de vérification compare document par document.

**Tech Stack :** Python 3.10+ (3.14 installé), bibliothèque standard seulement, `unittest`. Foundry V14, module `wod-control-room` (JavaScript).

**Spec :** `<vault>\Projets\Dev\Campaign Console\Conception.md` (§ 4, § 6, § 11, décisions C3 et C13). Formats d'origine : `Inventaire des artefacts.md` (même dossier).

**Hors de ce plan :**
- les routes « montrer une image aux joueurs » et « montrer la carte » (plans 3 et 4) ;
- le canal poussé : les clients continuent d'interroger le serveur toutes les 3 à 4 s.

**Conflits d'écriture (choix de Claude) :** le dernier qui écrit gagne pour les documents existants, verrou de fichier à l'appui. Une décision du MJ ne peut pas être perdue en silence, car chaque création reçoit un identifiant neuf et n'écrase jamais rien (tâche 6).

## Global Constraints

- Python : bibliothèque standard seulement. Lancer avec `PYTHONUTF8=1` sous Windows.
- Le serveur n'écoute que sur `127.0.0.1`, port par défaut `30010`.
- Fichier de données : `%LOCALAPPDATA%\wod-control-room\data.json` (inchangé, pour ne rien déplacer).
- Identifiants (unités, lieux, documents) : `[A-Za-z0-9_-]{1,64}`.
- Dates en jeu : `AAAA-MM-JJ`, comprises entre `2019-04-01` et `2020-04-30`.
- Le format JSON d'API reste en français, comme l'existant (`erreur`, `version`, `unites`…).
- Rien n'est poussé sur GitHub sans l'accord du MJ. Aucune donnée de campagne n'entre dans ce dépôt (`.gitignore` exclut `donnees/`, `*.json` hors `server/` et `tools/`).
- Les artefacts sont gelés jusqu'à la séance de début décembre : aucune compatibilité avec eux n'est à garder.
- `VERSION_SERVEUR = "1.0.0"` à la fin du plan.

## Review Focus

1. **Fichier de données illisible ou vide** (coupure de courant, édition à la main) : aujourd'hui, `_lire` renvoie `{}` et l'écriture suivante efface tout. Il faut refuser de démarrer et ne pas toucher le fichier. Test dans la tâche 3.
2. **Écritures simultanées HTTP et MCP** (deux processus) : aucune écriture perdue. Test dans la tâche 2.
3. **Texte accentué et typographie française** (é, œ, « », ’) : identique après un aller-retour HTTP et fichier. Test dans la tâche 8.
4. **Décision liée à un front inexistant** : refusée (400) plutôt que stockée avec un lien cassé. Test dans la tâche 6.
5. **Date en jeu hors campagne** (avant le 1er avril 2019, après le 30 avril 2020) : refusée. Test dans la tâche 6.

---

### Task 1 : déménager le serveur et ses tests dans le dépôt

**Files :**
- Create : `server/control_room_server.py` (copie exacte de `%LOCALAPPDATA%\FoundryVTT\Data\modules\wod-control-room\server\control_room_server.py`, 0.5.0)
- Create : `server/tests/test_server.py` (copie exacte de `…\wod-control-room\server\test_server.py`, avec l'import adapté : `sys.path.insert(0, str(Path(__file__).resolve().parent.parent))`)
- Create : `start-server.cmd` (copie de `…\wod-control-room\start-server.cmd`, chemin `python server\control_room_server.py http` inchangé depuis la racine du dépôt)
- Create : `README.md` (titre, une phrase de présentation, comment lancer les tests), `.gitignore` (`__pycache__/`, `donnees/`, `*.tmp`, `*.lock`, `node_modules/`, `target/`, `dist/`)

**Interfaces :**
- Produces : `server/control_room_server.py` importable depuis `server/tests/` ; lanceur `start-server.cmd` à la racine (utilisé par `demarrer_http`, qui le cherche dans `Path(__file__).resolve().parent.parent`).

- [ ] **Step 1 : copier les fichiers** sans modifier le code du serveur.
- [ ] **Step 2 : lancer les tests**
  Run : `PYTHONUTF8=1 python -m unittest discover -s server/tests -v`
  Expected : tous les tests de l'ancien dépôt passent (même nombre qu'en lançant `test_server.py` dans le module).
- [ ] **Step 3 : commit** `chore: déménage le serveur control-room 0.5.0 depuis le module Foundry`

### Task 2 : verrou de fichier entre processus

**Files :**
- Create : `server/verrou.py`
- Modify : `server/control_room_server.py` (classe `Magasin`)
- Test : `server/tests/test_verrou.py`

**Interfaces :**
- Produces : `class VerrouFichier` (gestionnaire de contexte), `VerrouFichier(chemin: Path, delai: float = 10.0)`. Il verrouille `chemin` (un fichier `.lock` à côté des données) entre processus : `msvcrt.locking` sous Windows, `fcntl.flock` ailleurs. Il lève `TimeoutError` après `delai` secondes.
- `Magasin` prend le verrou de processus (`self.verrou`, gardé) **et** `VerrouFichier(self.chemin.with_suffix(".lock"))` autour de chaque lecture-modification-écriture, ainsi que dans `lire()`.

- [ ] **Step 1 : test qui échoue** : `test_deux_processus_ne_perdent_rien`. Deux sous-processus (`subprocess.Popen([sys.executable, "-c", …])`) ouvrent chacun un `Magasin` sur le même fichier et appellent 100 fois `modifier(f"u{n}", {"force": 1})` avec des identifiants distincts par processus. Assertions : `len(Magasin(chemin).lire()["unites"]) == 200` et `version == 200`.
- [ ] **Step 2 :** Run `PYTHONUTF8=1 python -m unittest server.tests.test_verrou -v` (depuis la racine, avec `server/tests/__init__.py` vide). Expected : FAIL, moins de 200 unités.
- [ ] **Step 3 : implémenter `VerrouFichier`** et l'utiliser dans `Magasin`.
- [ ] **Step 4 : test** `test_delai_depasse` : un verrou tenu dans un sous-processus pendant 3 s, puis `VerrouFichier(..., delai=0.5)` doit lever `TimeoutError`.
- [ ] **Step 5 :** Run toute la suite. Expected : PASS.
- [ ] **Step 6 : commit** `feat(serveur): verrou de fichier entre les modes HTTP et MCP`

### Task 3 : fichier illisible refusé et sauvegardes au démarrage

**Files :**
- Modify : `server/control_room_server.py` (`Magasin.__init__`, `Magasin._lire`)
- Test : `server/tests/test_sauvegardes.py`

**Interfaces :**
- Produces : `class DonneesIllisibles(Exception)` ; `Magasin._lire()` lève `DonneesIllisibles` si le fichier existe mais ne contient pas un objet JSON (au lieu de renvoyer `{}`). `main()` l'attrape, affiche le chemin et un message clair, puis quitte avec le code 2.
- Produces : `sauvegarder(chemin: Path, garder: int = 10) -> Path | None` : copie `data.json` en `sauvegardes/data-AAAAMMJJ-HHMMSS.json` dans le même dossier, garde les `garder` plus récentes et renvoie le chemin créé (`None` si le fichier n'existe pas). Elle est appelée par `main()` au démarrage de chaque mode, pas par `Magasin` (les tests ne doivent pas créer de sauvegardes).

- [ ] **Step 1 : tests qui échouent** :
  - `test_fichier_corrompu_refuse` : écrire `"{pas du json"` dans le fichier, puis `with self.assertRaises(DonneesIllisibles): Magasin(chemin).lire()`, et le contenu du fichier est identique avant et après.
  - `test_fichier_vide_refuse` : fichier de 0 octet, même attente.
  - `test_sauvegarde_tournante` : 12 appels à `sauvegarder` (en forçant des noms distincts, par exemple en patchant l'horloge) donnent exactement 10 fichiers dans `sauvegardes/`, et le plus récent est identique à `data.json`.
- [ ] **Step 2 :** Run. Expected : FAIL.
- [ ] **Step 3 : implémenter.**
- [ ] **Step 4 :** Run toute la suite. Expected : PASS.
- [ ] **Step 5 : commit** `feat(serveur): refuse un fichier illisible, sauvegardes au démarrage`

### Task 4 : retirer la file d'attente de synchronisation

**Files :**
- Modify : `server/control_room_server.py`, `server/tests/test_server.py`

**Interfaces :**
- Supprimés : `Magasin.synchroniser`, `Magasin.changements`, `Magasin.acquitter`, `Magasin._attente`, les clés `seq` et `en_attente` (`_lire` les retire si elles existent encore), les outils MCP `synchroniser_reserve`, `recuperer_changements` et `acquitter_changements`, la constante `LOCAUX`.
- Inchangés : `modifier`, `supprimer`, `public`, `carte`, `remplacer_carte`, `attribuer_insignes`, routes HTTP `/sante`, `/unites`, `/unites/<id>`, `/carte`.

- [ ] **Step 1 :** supprimer les tests de la file et de la synchronisation dans `test_server.py`. Ajouter `test_ancien_fichier_sans_file` : un fichier contenant `seq` et `en_attente` est lu sans ces clés, et la première écriture les fait disparaître du fichier.
- [ ] **Step 2 :** Run. Expected : FAIL sur le nouveau test.
- [ ] **Step 3 :** retirer le code listé.
- [ ] **Step 4 :** Run toute la suite. Expected : PASS.
- [ ] **Step 5 : commit** `refactor(serveur): le serveur fait foi, plus de file d'attente`

### Task 5 : validateurs des collections de campagne

**Files :**
- Create : `server/campagne.py`
- Test : `server/tests/test_campagne.py`

**Interfaces :**
- Consumes : `texte`, `entier`, `booleen`, `verifier_id`, `DATE` de `control_room_server` (les déplacer dans `server/validation.py` s'il le faut pour éviter un import circulaire, et les réimporter dans `control_room_server`).
- Produces, chacun renvoie une copie propre ou lève `ValueError` avec un message en français nommant le champ :
  - `valider_front(doc: dict) -> dict` : `titre` (1 à 160 caractères), `code` (≤ 8), `groupe` ∈ `GROUPES_FRONT = ("Urgent", "Stratégique", "De fond", "Joker")`, `statut` ∈ `STATUTS_FRONT = ("actif", "maitrise", "resolu", "perdu")`, `ordre` (nombre de 0 à 99999, décimal accepté : les données ont 0.5, 2.7…), `resume` et `echec` (≤ 3000), `missions` et `voies` (listes de 30 textes au plus, de 300 caractères au plus), `presages` (30 au plus), chacun `{t: 1 à 300, prevu: "" | AAAA-MM | AAAA-MM-JJ, fait: bool, bloque: bool, fin: bool, date: "" | AAAA-MM-JJ}` (champs booléens absents ⇒ `False`).
  - `valider_decision(doc: dict, fronts: set[str]) -> dict` : `date` (date en jeu), `titre` (1 à 160), `detail` (≤ 3000), `analyse` (≤ 6000), `fronts` (liste de 20 identifiants au plus, **chacun présent dans `fronts`**), `cree` et `modifie` (textes ISO ≤ 40, facultatifs).
  - `valider_direction(doc: dict) -> dict` : `nom` (1 à 120), `groupe` ∈ `("Traditions", "Technocratie", "Vampires", "Autres")`, `tendance` ∈ `TENDANCES = ("repli", "division", "avancee", "neutre", "offensive", "observation", "infiltration", "opportunisme")`, `attitude` (entier de −2 à 2), `representant`, `levier` et `signes` (≤ 1000), `resume` et `notes` (≤ 3000), `ordre` (entier de 0 à 99999).
  - `valider_crise(doc: dict, fronts: set[str]) -> dict` : `titre` (1 à 160), `date` (date en jeu), `resume` (≤ 3000), `ordre` (entier), `menaces` (20 au plus, `{t: 1 à 300, front: "" ou identifiant présent dans fronts, force: 1 à 4}`).
  - `valider_journal(doc: dict) -> dict` : `seq` (entier ≥ 0), `quand` (ISO ≤ 40), `date_jeu` (date en jeu ou ""), `texte` (1 à 600).
  - `valider_date_jeu(v) -> str` et `valider_dernier(doc: dict | None) -> dict | None` (`{date, front, texte ≤ 300}`).
  - Constantes : `DATE_MIN = "2019-04-01"`, `DATE_MAX = "2020-04-30"`.
- Tout champ inconnu est refusé (comme `champs_connus`).

- [ ] **Step 1 : tests qui échouent**, un par validateur :
  - cas valide tiré des exports (front `f1` réduit à deux présages, une décision, une direction, une crise) qui passe tel quel ;
  - refus de : groupe inconnu, statut inconnu, `attitude = 3`, `force = 0` dans une menace, `prevu = "avril"`, titre vide, champ inconnu `pirate` ;
  - `test_date_hors_campagne` : `valider_date_jeu("2019-03-31")` et `valider_date_jeu("2020-05-01")` lèvent `ValueError`, `"2019-04-01"` et `"2020-04-30"` passent ;
  - `test_decision_front_inconnu` : `valider_decision({... "fronts": ["f99"]}, {"f1"})` lève `ValueError` dont le message contient `f99`.
- [ ] **Step 2 :** Run `PYTHONUTF8=1 python -m unittest server.tests.test_campagne -v`. Expected : FAIL (module absent).
- [ ] **Step 3 : implémenter `server/campagne.py`.**
- [ ] **Step 4 :** Run. Expected : PASS.
- [ ] **Step 5 : commit** `feat(serveur): validateurs des fronts, décisions, directions, crises et journal`

### Task 6 : collections de campagne dans le magasin

**Files :**
- Modify : `server/control_room_server.py` (`Magasin`)
- Test : `server/tests/test_campagne.py` (classe `TestMagasinCampagne`)

**Interfaces :**
- Consumes : les validateurs de la tâche 5.
- Format du fichier, en plus de l'existant : `fronts`, `decisions`, `directions`, `crises`, `journal` (chacun `{id: document}`), `dernier` (objet ou `null`). `date_jeu` reste à la racine (Foundry le lit dans `/unites`).
- Produces :
  - `COLLECTIONS = ("fronts", "decisions", "directions", "crises", "journal")`
  - `Magasin.campagne() -> dict` : `{version, date_jeu, dernier, fronts, decisions, directions, crises, journal}`.
  - `Magasin.ecrire_document(collection: str, doc_id: str, doc: dict) -> dict` : crée ou remplace, valide selon la collection, incrémente `version` et renvoie `campagne()`. `collection` doit être dans `COLLECTIONS`, sinon `ValueError`.
  - `Magasin.creer_decision(doc: dict) -> str` : identifiant généré `dAAAAMMJJ-xxxxxx` (date en jeu, puis 6 caractères aléatoires `[a-z0-9]`). Elle remplit `cree` (heure ISO) si absent et n'écrase jamais une décision existante.
  - `Magasin.supprimer_document(collection: str, doc_id: str) -> dict` : supprimer un front encore cité par une décision ou une crise lève `ValueError` qui nomme les documents concernés.
  - `Magasin.modifier_etat(date_jeu: str | None = None, dernier: dict | None = ...) -> dict` : sentinelle pour distinguer « ne pas toucher » de `None`.
  - `public()` inclut toujours `date_jeu` (inchangé).

- [ ] **Step 1 : tests qui échouent** :
  - `test_ecrire_et_relire_front` : `ecrire_document("fronts", "f1", front)` puis `campagne()["fronts"]["f1"] == front_propre`, et la version augmente de 1.
  - `test_creer_decision_identifiant` : deux décisions le même jour ont deux identifiants distincts qui commencent par `d20190420-`.
  - `test_decision_front_inconnu_refusee` : avec un seul front `f1` en base, `creer_decision({... "fronts": ["f2"]})` lève `ValueError` et la base ne change pas (même version).
  - `test_suppression_front_cite_refusee`.
  - `test_date_jeu_hors_campagne_refusee` : `modifier_etat(date_jeu="2020-05-01")` lève `ValueError`.
  - `test_collection_inconnue`.
- [ ] **Step 2 :** Run. Expected : FAIL.
- [ ] **Step 3 : implémenter.**
- [ ] **Step 4 :** Run toute la suite. Expected : PASS.
- [ ] **Step 5 : commit** `feat(serveur): fronts, décisions, directions, crises et journal dans le magasin`

### Task 7 : carte complète (champs du MJ)

**Files :**
- Modify : `server/control_room_server.py` (`valider_carte`)
- Test : `server/tests/test_server.py` (classe `TestCarte`)

**Interfaces :**
- `quartiers[code]` accepte en plus `titre` (≤ 120), `resume` (≤ 3000), `notes` (≤ 3000), `statut` (≤ 40, `None` ⇒ `""`).
- `arrondissements[n]` accepte en plus `notes` (≤ 3000), `statut` (≤ 40), `lieux` (≤ 1000).
- Les autres champs sont inchangés. Le client du MJ dans Foundry reçoit ces champs. Le filtrage pour les joueurs (`carte.mjs`) ne transmet que `pj`, `controle` et les champs déjà diffusés : vérifier en lisant `carte.mjs` que `notes` n'est **jamais** recopié vers les joueurs, et l'écrire dans le commit.

- [ ] **Step 1 : tests qui échouent** : `test_champs_mj_quartier` (un quartier avec `notes` et `statut: None` est accepté, `statut` vaut `""`) et `test_champs_mj_arrondissement`.
- [ ] **Step 2 :** Run. Expected : FAIL (champ inconnu).
- [ ] **Step 3 : implémenter.**
- [ ] **Step 4 :** Run toute la suite. Expected : PASS.
- [ ] **Step 5 : commit** `feat(serveur): la carte garde les notes et statuts du MJ`

### Task 8 : routes HTTP de campagne et origine de l'application

**Files :**
- Modify : `server/control_room_server.py` (`fabriquer_gestionnaire`, `ORIGINE_LOCALE`)
- Test : `server/tests/test_server.py` (classe `TestHTTP`)

**Interfaces :**
- `GET /campagne` → `Magasin.campagne()`.
- `PUT /campagne/<collection>/<id>` → `ecrire_document`. Corps de 100 000 octets au plus.
- `POST /campagne/decisions` → `creer_decision`, réponse `201 {"id": …, "campagne": …}`.
- `DELETE /campagne/<collection>/<id>` → `supprimer_document`.
- `PUT /etat` → `modifier_etat`, corps `{date_jeu?, dernier?}`.
- Erreurs de validation : `400 {"erreur": message}`. Collection inconnue : `404`.
- `do_POST` ajouté, et `Access-Control-Allow-Methods` devient `GET, PUT, POST, DELETE, OPTIONS`.
- `ORIGINE_LOCALE` accepte aussi `http://tauri.localhost`, `https://tauri.localhost` et `tauri://localhost` (origines de l'application Tauri), toujours rien d'autre.

- [ ] **Step 1 : tests qui échouent**, sur le modèle des tests HTTP existants (serveur sur un port libre dans un fil) :
  - `test_get_campagne` ;
  - `test_post_decision_puis_get` (201, puis la décision apparaît) ;
  - `test_accents_aller_retour` : une décision titrée `« Le Cœur d’essai revient à Zoé » — é è à ç œ` est relue à l'identique par `GET /campagne` et dans le fichier (`json.loads` du fichier) ;
  - `test_origine_tauri_acceptee` (`Origin: http://tauri.localhost` → 200 avec `Access-Control-Allow-Origin` en écho) et `test_origine_etrangere_refusee` (`Origin: https://exemple.com` → 403) ;
  - `test_put_etat_hors_campagne` → 400.
- [ ] **Step 2 :** Run. Expected : FAIL.
- [ ] **Step 3 : implémenter.**
- [ ] **Step 4 :** Run toute la suite. Expected : PASS.
- [ ] **Step 5 : commit** `feat(serveur): routes HTTP de campagne, origine de l'application`

### Task 9 : outils MCP de campagne

**Files :**
- Modify : `server/control_room_server.py` (`OUTILS`, `traiter_mcp`)
- Test : `server/tests/test_server.py` (classe `TestMCP`)

**Interfaces :**
- `lire_campagne` (lecture seule, sans paramètre) → `Magasin.campagne()`.
- `ajouter_decision` `{date?, titre, detail?, fronts?}` → `creer_decision`. `date` vaut par défaut la date en jeu. Résultat : `{id, decision}`.
- `modifier_date_jeu` `{date_jeu}` → `modifier_etat(date_jeu=…)`.
- Les outils existants restent : `lister_unites`, `modifier_unite`, `lire_carte`, `synchroniser_carte`, `etat_serveur_foundry`, `lancer_serveur_foundry`. Descriptions en français, sur le modèle existant.

- [ ] **Step 1 : tests qui échouent** : `tools/list` contient les trois nouveaux outils et ne contient plus `synchroniser_reserve` ; `ajouter_decision` sans date prend la date en jeu ; une erreur de validation renvoie `isError: True` avec le message.
- [ ] **Step 2 :** Run. Expected : FAIL.
- [ ] **Step 3 : implémenter.** Passer `VERSION_SERVEUR` à `"1.0.0"`.
- [ ] **Step 4 :** Run toute la suite. Expected : PASS.
- [ ] **Step 5 : commit** `feat(serveur): outils MCP lire_campagne, ajouter_decision, modifier_date_jeu (1.0.0)`

### Task 10 : outil de migration

**Files :**
- Create : `tools/migrer_artefacts.py`
- Test : `server/tests/test_migration.py`

**Interfaces :**
- Entrée : un dossier d'export au format de `Sauvegardes/2026-11-18/` : `rolling-in-the-deep/<collection>/<id>.json` et `paris-occulte/<collection>/<id>.json`, chaque fichier étant le document brut ou `{data: document}`.
- Produces : `construire_donnees(export: Path, actuel: dict) -> dict`, qui renvoie le contenu complet du fichier de données (sans `version`). Correspondances :
  - `reserve/*` → `unites`. Les champs `repere`, `residence` et `insigne` sont repris de `actuel["unites"][id]` quand ils y existent (l'artefact ne les connaissait pas).
  - `fronts`, `decisions`, `directions`, `crises` → mêmes noms. `journal_pont` → `journal`.
  - `etat/global` → `date_jeu` (champ `date`) et `dernier`.
  - Paris occulte → `carte` : la fonction `construire_carte` de `…\wod-control-room\tools\envoyer_carte.py` est reprise ici et étendue aux champs de la tâche 7 (`description` → `texte`, `n` et `code` servent de clés).
- Produces : `migrer(export: Path, donnees: Path) -> dict`, qui sauvegarde d'abord avec `sauvegarder(donnees)`, construit, valide tout avec les validateurs (la moindre erreur annule tout, sans rien écrire), écrit sous `VerrouFichier`, incrémente `version` et renvoie les comptes par collection.
- CLI : `python tools/migrer_artefacts.py <export> [--donnees CHEMIN] [--essai]`. `--essai` valide et affiche les comptes sans écrire.

- [ ] **Step 1 : tests qui échouent** :
  - `test_migration_mini` : un faux export minimal (un document par collection, construit dans un dossier temporaire), puis `migrer` donne les bons comptes, un front relu identique et `texte` égal à `description` pour le lieu.
  - `test_champs_locaux_conserves` : `actuel` a une unité avec `repere` ; après migration, le `repere` est toujours là.
  - `test_erreur_annule_tout` : un front invalide dans l'export lève `ValueError`, et le fichier de données est inchangé.
  - `test_export_reel` : si la variable d'environnement `CC_EXPORT_REEL` donne un dossier qui existe (sinon `skipTest`, et aucun chemin personnel n'est écrit dans le dépôt), `construire_donnees` passe toutes les validations, avec exactement 31 unités, 17 fronts, 11 décisions, 24 directions, 5 crises, 37 entrées de journal, 65 lieux, 67 quartiers, 20 arrondissements et 24 factions.
- [ ] **Step 2 :** Run. Expected : FAIL.
- [ ] **Step 3 : implémenter.** Les limites des validateurs viennent des tailles réelles mesurées le 18/11 (par exemple résumé de front ≤ 907 caractères, représentant ≤ 252) : si `test_export_reel` échoue sur une limite, relever la limite et le noter dans le commit, ne jamais tronquer.
- [ ] **Step 4 :** Run toute la suite. Expected : PASS.
- [ ] **Step 5 : commit** `feat(outils): migration des artefacts vers le serveur`

### Task 11 : outil de vérification de la migration

**Files :**
- Create : `tools/verifier_migration.py`
- Test : `server/tests/test_migration.py` (classe `TestVerification`)

**Interfaces :**
- Produces : `comparer(export: Path, donnees: dict) -> list[str]`, la liste des différences lisibles, par exemple `fronts/f3 : presages[2].fait : export=True, serveur=False`. Elle compare chaque document de l'export, champ par champ, après la même correspondance de noms que la tâche 10 (sans tenir compte des champs ajoutés par le serveur : `insigne`, `repere`, `residence`, valeurs par défaut `False` des présages). Elle signale aussi les documents en trop ou manquants.
- CLI : `python tools/verifier_migration.py <export> [--donnees CHEMIN]`. Elle affiche `Aucune différence (N documents comparés)` et sort avec le code 0, sinon elle liste les différences et sort avec le code 1.

- [ ] **Step 1 : tests qui échouent** : sur le faux export de la tâche 10, `comparer` après `migrer` renvoie `[]` ; après avoir modifié un présage dans les données, elle renvoie exactement une ligne qui nomme le front et le champ.
- [ ] **Step 2 :** Run. Expected : FAIL.
- [ ] **Step 3 : implémenter.**
- [ ] **Step 4 :** Run toute la suite. Expected : PASS.
- [ ] **Step 5 : commit** `feat(outils): vérification document par document de la migration`

### Task 12 : migration réelle

Opération sur les vraies données, sans nouveau code. Chaque action qui touche les données du MJ se fait après son accord dans la conversation.

- [ ] **Step 1 : exportation fraîche** des deux artefacts avec l'outil ArtifactData (`list`, `out_dir`, une collection à la fois) dans `<vault>\Projets\Dev\Campaign Console\Sauvegardes\<date du jour>\`, au même format que celui du 18/11. Recopier aussi `%LOCALAPPDATA%\wod-control-room\data.json` dans ce dossier, sous le nom `control-room-data.json`.
- [ ] **Step 2 : comparer** les deux exports (18/11 et frais) : si les artefacts ont bougé malgré le gel, le signaler au MJ avant de continuer.
- [ ] **Step 3 : arrêter** le serveur HTTP s'il tourne (fenêtre « Control Room - mini-server »).
- [ ] **Step 3 bis : contrôler la file d'attente.** Vérifier que le `data.json` vivant contient bien ses entrées `en_attente` (10 au 18/11). Ne lancer AUCUN serveur de ce dépôt avant la migration : il effacerait la file à sa première écriture.
- [ ] **Step 4 : essai** : `PYTHONUTF8=1 python tools/migrer_artefacts.py <export frais> --essai`. Expected : les comptes de la tâche 10, sans erreur, et `file_rejouee` égal au nombre d'entrées `en_attente` contrôlé à l'étape 3 bis (10 au 18/11).
- [ ] **Step 5 : migration** : la même commande sans `--essai`.
- [ ] **Step 6 : vérification** : `PYTHONUTF8=1 python tools/verifier_migration.py <export frais> --avant <copie avant-migration affichée par la migration>`. Expected : `Aucune différence`.
- [ ] **Step 6 bis : aucun appel** aux outils MCP control-room et aucune ouverture d'artefact entre la migration et le redémarrage de la tâche 14. Faire la tâche 14 juste après la tâche 12 : l'ancien serveur 0.5.0, encore branché à Claude, n'a pas de verrou de fichier.
- [ ] **Step 7 : démarrer** le serveur depuis ce dépôt (`start-server.cmd`), puis vérifier `GET http://127.0.0.1:30010/sante` (version `1.0.0`) et `GET /campagne` (17 fronts).

### Task 13 : le module Foundry devient client

**Files (dépôt `%LOCALAPPDATA%\FoundryVTT\Data\modules\wod-control-room`) :**
- Delete : `server/`, `start-server.cmd`, `tools/envoyer_carte.py`
- Keep : `tools/extract_paris.py` (il produit `data/paris*.bin`)
- Modify : `lang/fr.json` et `lang/en.json` (message `Lancer` : « Lance Campaign Console, ou `start-server.cmd` dans son dossier »), `README.md` (le serveur vit dans Campaign Console, avec le lien du dépôt une fois publié), `module.json` (version mineure +1), `CHANGELOG.md` s'il existe

- [ ] **Step 1 : chercher** toutes les mentions restantes : `grep -rn "control_room_server\|start-server\|envoyer_carte\|synchroniser_reserve" .` dans le module. Expected après modification : aucune, sauf dans le CHANGELOG.
- [ ] **Step 2 : lancer les tests JavaScript du module**, s'il y en a (`tests/`, par exemple `node --test tests/`). Expected : PASS.
- [ ] **Step 3 : vérifier dans Foundry** avec le compte MJ « Claude » : serveur du dépôt Campaign Console lancé, hologramme et panneau des unités chargés sans erreur dans la console, 31 unités, et une unité modifiée depuis Foundry visible dans `GET /unites`. Côté joueurs (compte joueur de test) : les **39 lieux révélés** sont présents dans l'hologramme avec leur texte, ainsi que les territoires (condition de la conception, § 6, Migration, étape 5).
- [ ] **Step 4 : commit local** dans le dépôt du module `refactor: le serveur déménage dans Campaign Console`. **Pas de push** sans l'accord du MJ (règle de fin de session du module : vérifier qu'aucune information personnelle n'est publiée).

### Task 14 : rebrancher Claude sur le serveur déménagé

- [ ] **Step 1 : demander l'accord du MJ**, puis modifier l'entrée `control-room` de `<config de l'application Claude>\claude_desktop_config.json` : `args[0]` devient `<dépôt>\server\control_room_server.py`, et `command` (`<python>`) ainsi que `env` (`PYTHONUTF8=1`) restent inchangés. Ne toucher à aucune autre clé.
- [ ] **Step 2 :** le MJ redémarre l'application Claude.
- [ ] **Step 3 : vérifier** depuis une conversation : l'outil `lire_campagne` renvoie 17 fronts, et `ajouter_decision` sur une décision de test fonctionne. La décision de test est ensuite supprimée par `DELETE /campagne/decisions/<id>`.
- [ ] **Step 4 :** noter dans la vault (`Accueil Campaign Console.md`, Journal) la fin du plan 1, avec la version du serveur et le nombre de documents migrés.
