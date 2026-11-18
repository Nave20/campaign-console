# Plan 3 : Réserve, Factions, Carte

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** les plans Réserve, Factions et Carte deviennent utilisables en séance dans l'application. La carte de Paris se modifie en 2D, un « Aperçu joueurs » montre exactement ce que Foundry leur transmet, et « Montrer aux joueurs » ouvre l'hologramme chez eux dans Foundry.

**Architecture :**
- **Serveur Python** : deux ajouts.
  - La carte s'écrit élément par élément (un lieu, une faction, un arrondissement, un quartier) au lieu d'être remplacée en bloc.
  - Une **diffusion** (« montrer la carte ») est gardée en mémoire du serveur HTTP. Le MJ actif de Foundry la relit à chaque tour et la relaie aux joueurs par le socket du module.
- **Module Foundry** (dépôt séparé `wod-control-room`) : il relit `GET /diffusion` et ouvre l'hologramme chez les joueurs.
- **Interface** : trois plans de plus, sur le même modèle que Fronts et Décisions :
  - la logique pure vit dans `app/src/domaine/` ;
  - le rendu se fait sur une notification du magasin quand la version change ;
  - le focus est rendu après chaque rendu, et l'écriture va directement au serveur.
- **Tracés de Paris** : les tracés des 20 arrondissements, des 80 quartiers et de la Seine sont extraits une fois de la page Paris occulte, puis embarqués en JSON dans l'application.

**Tech Stack :** inchangée depuis le plan 2 (Tauri 2, TypeScript strict sans framework, Vite, Vitest et jsdom, Python 3.14 en bibliothèque standard). Le module Foundry est en JavaScript ES modules, testé avec `node --test`.

**Spec :** `<vault>\Projets\Dev\Campaign Console\Conception.md`, en particulier :
- § 2 : objectif 3 et anti-objectif « donnée cachée chez un joueur » ;
- § 3 : C2 et C14 ;
- § 6 : routes, écritures concurrentes et secret des joueurs ;
- § 7 : Factions, Réserve et Carte ;
- § 9.

Comportement de référence (pages sauvegardées dans `<vault>\…\Sauvegardes\2026-11-18\pages\`) :
- `rolling-in-the-deep.html` : fonctions `renderFactions`, `renderReserve`, `moveUnit`, `openUnitForm` et `record` ;
- `paris-occulte.html` : constante `GEO`, fonctions `toXY`, `toLonLat`, `renderMap`, `renderArrPanel`, `renderQuPanel`, `renderLieuPanel`, `renderFacPanel` et `searchLieux`.

Module Foundry : `%LOCALAPPDATA%\FoundryVTT\Data\modules\wod-control-room`, en particulier `scripts/control-room.mjs`, `carte.mjs` (`filtrer`) et `deploiement.mjs` (`deployable`, `filtrerUnites`).

**Hors de ce plan :**
- plan Vault, lecteur de vault, et lien vers la note « Forces de Paris (2019) » (plan 4) ;
- « Montrer une image aux joueurs » : la diffusion accepte seulement `"carte"`. Le plan 4 ajoutera `"image"` pour les portraits ;
- hologramme 3D dans l'application, royaume du Conseil, ancienne carte et repères réels (plan 4, habillage).

**Choix de Claude, à valider par le MJ en relisant :**
1. **« Aperçu joueurs » en 2D.** La conception (C14) le veut en 3D, mais l'hologramme n'arrive dans l'application qu'au plan 4. Au plan 3, l'aperçu est la même carte 2D, réduite exactement à ce que Foundry transmet aux joueurs (même filtre que `filtrer` dans `carte.mjs`). Il passera en 3D au plan 4.
   - *Coût si c'est faux :* la vue 3D attend une séance.
2. **Écriture de la carte élément par élément.** Chaque modification envoie seulement le lieu, la faction ou le territoire touché.
   - `PUT /carte` et l'outil MCP `synchroniser_carte` remplacent désormais **bloc par bloc** : un bloc absent de la requête (par exemple `factions`) est gardé tel quel au lieu d'être vidé.
   - C'est la règle « remplacement complet » reportée du plan 1. Elle évite qu'une synchronisation de Claude limitée aux lieux efface les factions et les territoires.
3. **La diffusion n'est pas écrite dans `data.json`.** Elle vit en mémoire du serveur HTTP, avec un numéro qui augmente.
   - Un redémarrage la remet à zéro, et Foundry ne rejoue jamais une ancienne diffusion en ouvrant le monde.
   - Elle ne change pas la `version` des données, pour ne pas refaire tous les rendus.
4. **Les unités se rangent à la souris et au clavier.** La souris glisse une carte d'unité d'un groupe à l'autre ; au clavier, les boutons « ← » et « → » changent sa place et la liste « Groupe » change son groupe, comme dans l'artefact.
5. **Pas de lien vers la note de la vault dans Factions avant le plan 4.** Il faut le lecteur de vault et un moyen d'ouvrir Obsidian, que le plan 2 a retiré (plugin « opener »).
6. **« Montrer aux joueurs » vit dans le plan Carte ouvert, pas sur sa carte réduite.** La carte réduite est déjà elle-même un bouton, et un bouton dans un bouton n'est pas valide. Elle garde « N lieux révélés sur M », et la touche 5 ouvre le plan.
   - *Coût si c'est faux :* un clic de plus.

**Conflits d'écriture (inchangés depuis le plan 2) :**
- Pour un document, le dernier qui écrit gagne. Chaque écriture part de la copie la plus récente du magasin.
- Une saisie refusée garde son texte et affiche un message dans `[role=alert]`.
- Une notification du magasin n'efface jamais un champ de texte en cours de frappe.

## Global Constraints

- Tout ce qui était fixé au plan 2 reste valable : CSP, port `30010`, variables de thème, textes en français, dates en toutes lettres, date en jeu bornée de `2019-04-01` à `2020-04-30`, accessibilité v1, arrêt de l'interrogation quand la fenêtre est cachée.
- **Secret des joueurs** : ce que voient l'aperçu et Foundry ne contient pour chaque lieu révélé (`pj: true`) que `nom`, `type`, `faction`, `lon`, `lat`, `arr` et `texte` (pris dans `texte_joueurs`). Un lieu caché et le champ `texte` du MJ n'y figurent jamais.
- **Unités** : les statuts valent `disponible`, `engage`, `blesse`, `perdu`, `absent` et `vide`. Les mots affichés sont les mêmes que dans l'artefact : « Disponible », « Engagée », « Indisponible », « Perdue », « À gagner » et « Vide ».
  - Puissance de 0 à 4, affichée en ronds pleins et vides, avec `aria-label="Puissance N"`.
  - Groupes de base : « Rédempteurs », « Alliés du Conseil », « À gagner ». Sans groupe, une unité va dans « Alliés du Conseil ».
- **Factions** :
  - attitudes de −2 à +2, affichées « Hostile », « Méfiant », « Neutre », « Favorable », « Allié » ;
  - tendances affichées « Repli », « Division », « Avancée », « Neutre », « Offensive », « Observation », « Infiltration », « Opportunisme » ;
  - groupes « Traditions », « Technocratie », « Vampires », « Autres ».
  - Chaque couleur de tendance de l'artefact devient une variable CSS `--tendance-<cle>`.
- **Carte** :
  - types de lieu, avec la lettre de leur repère : « Node » N, « Siège » S, « Refuge » R, « Usine » U, « Accès » A, « Porte du Conseil » P, « Événement » E, « Autre » • ;
  - statuts des territoires : « À définir », « En discussion », « Validé » ;
  - les bornes des coordonnées sont celles du serveur (`lon` de 2.15 à 2.55, `lat` de 48.78 à 48.95).
- **Données de test inventées uniquement** : aucun nom de PNJ, de front, de faction ou de lieu de la campagne dans le dépôt. Les tracés de Paris sont de la géographie publique, pas des données de campagne. Le README cite leur source (données ouvertes de la Ville de Paris, licence ODbL).
- **Dépôts et branches** : rien n'est poussé sans l'accord du MJ.
  - Branche de travail : `plan-3/reserve-factions-carte`.
  - Le module Foundry se modifie dans son propre dépôt, sur la branche `plan-3/montrer-aux-joueurs`, avec le skill `foundry-v14-system` chargé pour cette tâche.
- **Commandes de test :**
  - `cd app && npm test` (58 tests au départ) ;
  - `cd app/src-tauri && cargo test` (18, inchangé) ;
  - `PYTHONUTF8=1 python -m unittest discover -s server/tests` (115 au départ) ;
  - dans le module, `node --test tests/`.

## Review Focus

1. **Lieu caché qui fuit vers les joueurs** : l'aperçu ne montre jamais un lieu `pj: false` ni le `texte` du MJ d'un lieu révélé. Test `vue_joueurs_filtre` dans la tâche 8.
2. **Claude synchronise la carte pendant que le MJ l'édite** : une écriture d'un lieu ne touche pas les autres lieux, et une synchronisation limitée aux `lieux` garde les factions et les territoires. Tests `ecrire_lieu_garde_les_autres` et `synchro_par_blocs` dans la tâche 1.
3. **Supprimer un lieu où une unité est déployée ou réside, ou une faction encore citée** : refus, avec un message qui nomme ce qui le cite. Test `suppression_refusee_si_cite` dans la tâche 1.
4. **Rafraîchissement pendant la frappe d'une note** (notes de faction, mission d'une unité, texte d'un lieu) : le texte tapé et le focus restent. Tests `note_en_cours_preservee` dans les tâches 6, 7 et 10.
5. **Foundry rejoue une vieille diffusion** à l'ouverture du monde ou au retour du MJ : la première lecture ne fait que mémoriser le numéro. Test `premiere_lecture_sans_effet` dans la tâche 3.

---

### Task 1 : serveur, carte élément par élément et synchronisation par blocs

**Files :**
- Modify : `server/control_room_server.py` (`Magasin`, gestionnaire HTTP, outil MCP `synchroniser_carte`) et `README.md` (routes).
- Test : `server/tests/test_server.py` (classes `TestCarte` et `TestHTTP`).

**Interfaces :**
- Produces :
  - routes HTTP :
    - `PUT /carte/<bloc>/<id>` (corps : l'élément) ;
    - `DELETE /carte/<bloc>/<id>` ;
    - `<bloc>` vaut `lieux`, `factions`, `arrondissements` ou `quartiers`, et seuls `lieux` et `factions` acceptent `DELETE` ;
    - réponse : `200` avec `Magasin.carte()`, ou `400 {"erreur": …}` ;
  - `Magasin.ecrire_element(bloc: str, eid: str, doc: dict) -> dict` et `Magasin.supprimer_element(bloc: str, eid: str) -> dict`.

**Règles :**
- `ecrire_element` copie la carte courante et y remplace l'élément. Il valide la carte entière par `valider_carte`, ce qui réutilise toutes les règles existantes : bornes, types, couleur, numéros de 1 à 20 et de 1 à 80.
  - Si la carte change, elle passe à `version + 1` avec un nouveau `maj`, et elle est écrite.
  - Une écriture identique ne change pas la version.
- `supprimer_element` refuse, avec `ValueError`, de supprimer :
  - un lieu cité par une unité (`repere` ou `residence`), avec le message `lieu <id> encore cité par : unité <nom>, …` ;
  - une faction citée par un lieu, un arrondissement ou un quartier (`faction` ou `controle`), avec le message `faction <id> encore citée par : lieu <nom>, arrondissement <n>, quartier <code>, …`.
- `remplacer_carte` garde tout bloc absent de la requête. Les clés `version` et `maj` envoyées restent ignorées. La description de `synchroniser_carte` dit : « Remplace les blocs envoyés (lieux, factions, arrondissements, quartiers) ; un bloc absent est gardé tel quel. »
- La limite de corps des routes élément est `TAILLE_DOCUMENT`, avec un `413` au-delà.

- [ ] **Step 1 : tests**
  - `ecrire_lieu` : `ecrire_element("lieux", "lieu-neuf", {...})` → `carte()["lieux"]` contient `lieu-neuf`, et la version augmente de 1. La même écriture répétée ne change pas la version.
  - `ecrire_lieu_garde_les_autres` : après `remplacer_carte(CARTE)`, l'écriture du lieu `porte-fictive` avec `pj: True` laisse `siege-essai`, les factions et les territoires identiques.
  - `element_invalide` : un lieu avec `lon: 3.0`, une faction avec la couleur `"rouge"` et le quartier `"81"` → `ValueError`, sans aucune écriture (version inchangée).
  - `suppression_refusee_si_cite` :
    - une unité avec `residence: "siege-essai"` → la suppression du lieu lève une erreur dont le message contient « unité » et le nom de l'unité ;
    - la suppression de la faction `cercle` lève une erreur dont le message contient « lieu Lieu fictif » ;
    - la suppression d'un lieu non cité réussit.
  - `synchro_par_blocs` : `remplacer_carte({"lieux": {}})` après `CARTE` → `lieux` vide, `factions` et `quartiers` inchangés.
  - HTTP : `PUT /carte/lieux/lieu-neuf` → `200`, et le corps contient le lieu ; `PUT /carte/inconnu/x` → `404` ; `DELETE /carte/arrondissements/18` → `404` ; un corps de plus de 100 000 octets → `413` ; l'origine `https://site-pirate.example` → `403`.
  - MCP : `synchroniser_carte` avec les seuls `lieux` garde les factions.
- [ ] **Step 2 : lancer** les tests Python → FAIL sur les nouveaux tests.
- [ ] **Step 3 : écrire** les deux méthodes, les routes et la nouvelle règle de `remplacer_carte`. Mettre à jour la ligne des routes dans le README.
- [ ] **Step 4 : lancer** les tests Python → PASS, avec 115 tests plus les nouveaux.
- [ ] **Step 5 : commit** `feat(server): carte modifiable élément par élément, synchronisation par blocs`

### Task 2 : serveur, diffusion « Montrer aux joueurs »

**Files :**
- Modify : `server/control_room_server.py` et `README.md`.
- Test : `server/tests/test_server.py` (classe `TestDiffusion`).

**Interfaces :**
- Produces :
  - `POST /diffusion` avec le corps `{"quoi": "carte"}` → `201 {"seq": n, "quoi": "carte", "quand": "<ISO UTC>"}` ;
  - `GET /diffusion` → `200 {"seq": n, "quoi": …, "quand": …}`, avec `{"seq": 0, "quoi": "", "quand": ""}` au départ ;
  - `QUOI_DIFFUSION = ("carte",)`, que le plan 4 complétera avec `"image"`.

**Règles :**
- L'état de diffusion vit dans la fermeture de `fabriquer_gestionnaire`, protégé par un `threading.Lock`. Il n'est jamais écrit dans `data.json` et ne change pas la `version`.
- Une valeur de `quoi` hors de `QUOI_DIFFUSION` → `400` avec le message `quoi : valeur parmi carte`.
- Origine contrôlée comme pour les autres routes.

- [ ] **Step 1 : tests**
  - `diffusion_initiale` : `GET /diffusion` → `seq` vaut 0.
  - `diffusion_carte` : deux `POST /diffusion {"quoi": "carte"}` → `seq` vaut 1 puis 2, et `GET /campagne` donne la même `version` qu'avant.
  - `diffusion_refusee` : `{"quoi": "image"}` → `400`, et l'origine pirate → `403`.
- [ ] **Step 2 : lancer** les tests → FAIL.
- [ ] **Step 3 : écrire** les routes. Ajouter une ligne au README.
- [ ] **Step 4 : lancer** les tests → PASS.
- [ ] **Step 5 : commit** `feat(server): diffusion « montrer la carte aux joueurs »`

### Task 3 : module Foundry, ouvrir l'hologramme chez les joueurs

Le skill `foundry-v14-system` est chargé avant cette tâche.

**Files** (dépôt `%LOCALAPPDATA%\FoundryVTT\Data\modules\wod-control-room`, branche `plan-3/montrer-aux-joueurs`) :
- Create : `scripts/diffusion.mjs`.
- Modify : `scripts/control-room.mjs` (lecture de `/diffusion` dans `verifier()`, écoute du socket au `ready`) et `module.json` (version `0.6.0`).
- Test : `tests/diffusion.test.mjs`.

**Interfaces :**
- Consumes : `GET /diffusion` (tâche 2).
- Produces :
  - `aDiffuser(vu: number | null, recu: {seq: number, quoi: string}) -> {action: "rien" | "montrer", vu: number}`, une fonction pure ;
  - le message de socket `{ type: "montrer", quoi: "carte" }` sur `module.wod-control-room`.

**Règles :**
- `vu === null` (première lecture depuis le chargement de la page) → `{action: "rien", vu: recu.seq}`.
- `recu.seq > vu` avec un `quoi` connu → `"montrer"`.
- `recu.seq < vu` (le serveur a redémarré) → `"rien"`, et `vu` prend la valeur reçue.
- Seul le MJ actif relaie le message, par `game.socket.emit`. À la réception, un client qui n'est pas MJ ouvre l'hologramme (`ouvrirHologramme()`, qui le ramène au premier plan s'il est déjà ouvert). Le MJ, lui, reçoit une notification « Hologramme ouvert chez les joueurs ».
- Un message de socket mal formé, ou envoyé par un utilisateur qui n'est pas MJ, est ignoré. L'expéditeur est contrôlé par `game.users.get(expediteur)?.isGM`.
- Un serveur ancien qui répond `404` à `/diffusion` ne gêne rien.

- [ ] **Step 1 : tests** (`node --test tests/`)
  - `premiere_lecture_sans_effet` : `aDiffuser(null, {seq: 7, quoi: "carte"})` → `{action: "rien", vu: 7}`.
  - `nouvelle_diffusion` : `aDiffuser(7, {seq: 8, quoi: "carte"})` → `"montrer"`.
  - `serveur_redemarre` : `aDiffuser(8, {seq: 1, quoi: "carte"})` → `{action: "rien", vu: 1}`, puis `aDiffuser(1, {seq: 2, …})` → `"montrer"`.
  - `quoi_inconnu` : `aDiffuser(1, {seq: 2, quoi: "autre"})` → `"rien"`.
- [ ] **Step 2 : lancer** les tests → FAIL.
- [ ] **Step 3 : écrire** `diffusion.mjs` et le branchement dans `control-room.mjs`.
- [ ] **Step 4 : lancer** les tests → PASS, anciens tests compris.
- [ ] **Step 5 : commit** dans le dépôt du module : `feat: ouvrir l'hologramme chez les joueurs à la demande de Campaign Console (0.6.0)`. Rien n'est poussé.

### Task 4 : interface, types, API et magasin

**Files :**
- Modify : `app/src/types.ts`, `app/src/api.ts` et `app/src/magasin.ts`.
- Test : `app/src/api.test.ts` et `app/src/magasin.test.ts`.

**Interfaces :**
- Produces :
  - types :
    - `Unite`, complète : `nom`, `statut`, `force?`, `groupe?`, `membres?`, `arete?`, `notes?`, `mission?`, `retour?`, `ordre?`, `affectation?: {crise: string, menace: number} | null`, `repere?`, `residence?`, `insigne?` et `composition?: string[]` ;
    - `TypeLieu` ;
    - `Lieu {nom, type, faction, lon, lat, arr, texte, texte_joueurs, pj}` ;
    - `Faction {nom, couleur, groupe, motif, ordre}` ;
    - `Arrondissement {controle, pj, titre, resume, notes, statut, lieux}` ;
    - `Quartier {ar, nom, controle, pj, titre, resume, notes, statut}` ;
    - `Carte {version, maj, lieux, factions, arrondissements, quartiers}` ;
    - `BlocCarte = "lieux" | "factions" | "arrondissements" | "quartiers"` ;
  - API :
    - `modifierUnite(id, champs) => Promise<Unites>` (`PUT /unites/<id>`) ;
    - `supprimerUnite(id) => Promise<Unites>` ;
    - `ecrireElementCarte(bloc, id, doc) => Promise<Carte>` ;
    - `supprimerElementCarte(bloc, id) => Promise<Carte>` ;
    - `montrer(quoi: "carte") => Promise<{seq: number}>` ;
    - toutes ajoutées à `defautApi` ;
  - `Magasin.appliquerUnites(u: Unites)` et `Magasin.appliquerCarte(k: Carte)`, qui préviennent les abonnés seulement si la version change.

**Règle :** dans `interroger`, les unités et la carte ne reculent jamais de version, comme la campagne depuis la relecture du plan 2.

- [ ] **Step 1 : tests**
  - `api_unites_et_carte` : avec un `fetch` simulé, les chemins sont `/unites/u%201`, `/carte/lieux/l1` et `/diffusion`, les méthodes sont `PUT`, `DELETE` et `POST`, et les corps JSON sont attendus.
  - `unites_ne_reculent_pas` : `appliquerUnites` en version 5, puis une interrogation qui répond en version 4 → `m.unites.version` vaut 5.
  - `carte_ne_recule_pas` : même test pour la carte.
- [ ] **Step 2 : lancer** `npm test` → FAIL.
- [ ] **Step 3 : écrire.**
- [ ] **Step 4 : lancer** `npm test` → PASS.
- [ ] **Step 5 : commit** `feat(app): API et magasin pour les unités, la carte et la diffusion`

### Task 5 : domaine Réserve et Factions (règles pures)

**Files :**
- Create : `app/src/domaine/reserve.ts`, `app/src/domaine/factions.ts` et `app/src/domaine/ids.ts`.
- Modify : `app/src/domaine/essai.ts` (fabriques `unite`, `crise`, `direction`, `lieu` et `carte`) et `app/src/domaine/reduits.ts` (`statutEffectif` passe dans `reserve.ts` et y est réexporté).
- Test : `app/src/domaine/reserve.test.ts` et `app/src/domaine/factions.test.ts`.

**Interfaces :**
- Produces (`reserve.ts`) :
  - `STATUTS_UNITE: Record<StatutUnite, string>` (mots des Global Constraints) ;
  - `GROUPES_BASE = ["Rédempteurs", "Alliés du Conseil", "À gagner"]` ;
  - `groupeDe(u) -> string` ;
  - `groupes(unites) -> string[]` : les groupes de base, puis les autres dans l'ordre d'apparition ;
  - `unitesTriees(unites) -> [id, Unite][]` : par `ordre` (99 sans ordre), puis par nom ;
  - `deplacer(unites, uid, groupe, avant: string | null) -> [id, Partial<Unite>][]` : renumérote `ordre` de 1 à n sur toute la Réserve. Il renvoie seulement les unités dont l'`ordre` ou le `groupe` change. `avant` à `null` place l'unité à la fin du groupe ;
  - `patchStatut(u, statut, date) -> Partial<Unite>` :
    - `disponible`, `absent` ou `vide` → `affectation: null, mission: "", retour: ""` ;
    - `vide` → en plus `membres: 0, force: 0` ;
    - `engage` ou `blesse` sans `retour` → `retour` = `date + 14 jours` ;
  - `engager(crise: Crise, cid: string, i: number) -> Partial<Unite>` → `statut: "engage", affectation: {crise: cid, menace: i}, mission: menace.t, retour: crise.date + 14 jours` ;
  - `couverture(cid, i, menace, unites) -> {etat: "personne" | "insuffisant" | "couverte", force: number, unites: string[]}` : compte les unités affectées à cette menace, sauf celles au statut `perdu` ;
  - `deployable(u) -> {ok: boolean, raison: string}` : mêmes règles que `deploiement.mjs` du module ;
  - `statutEffectif` (déplacé, inchangé).
- Produces (`factions.ts`) :
  - `ATTITUDES = ["Hostile", "Méfiant", "Neutre", "Favorable", "Allié"]` ;
  - `motAttitude(a) -> string`, qui borne `a` de −2 à 2 ;
  - `TENDANCES: Record<Tendance, string>` ;
  - `GROUPES_DIRECTION` ;
  - `equilibre(directions) -> {total: number, soutien: number, parTendance: [Tendance, number][]}`, sur le seul groupe « Traditions » : `soutien` compte les attitudes ≥ 1, et une tendance à zéro est omise.
- Produces (`ids.ts`) : `nouvelId(nom, existants: string[], repli: string) -> string`. Il enlève les accents, passe en minuscules et remplace tout le reste par des `-`, sur 34 caractères au plus, puis ajoute `-2`, `-3`… si l'identifiant est pris. Si rien ne reste, il prend `repli`.

- [ ] **Step 1 : tests**
  - `deplacer_dans_le_groupe` : sur les unités `a`, `b` et `c` (ordres 1, 2 et 3, même groupe), `deplacer(u, "c", "Alliés du Conseil", "a")` → `[["c", {ordre: 1}], ["a", {ordre: 2}], ["b", {ordre: 3}]]`.
  - `deplacer_vers_autre_groupe` : `deplacer(u, "a", "Rédempteurs", null)` → le patch de `a` contient `groupe: "Rédempteurs"`, et `a` passe après la dernière unité de ce groupe.
  - `deplacer_sans_effet` : déplacer `a` à sa propre place → `[]`.
  - `patch_statut` :
    - `vide` → `{statut: "vide", affectation: null, mission: "", retour: "", membres: 0, force: 0}` ;
    - `engage` le `2019-04-20` sans retour → `retour: "2019-05-04"` ;
    - `engage` avec un `retour` déjà fixé → pas de `retour` dans le patch.
  - `engager_menace` : pour une crise du `2019-05-01` → `retour: "2019-05-15"` et `mission` égale au texte de la menace.
  - `couverture` : aucune unité → `"personne"` ; force 1 pour une menace de force 2 → `"insuffisant"` ; force 2 ou plus → `"couverte"` ; une unité perdue n'est pas comptée.
  - `deployable_regles` : les cas du test `deploiement.test.mjs` du module (« À gagner », « Indisponible », « Absente », « Perdue », « Vide », engagée = déplacement autorisé).
  - `ids` : `nouvelId("Cercle d'Été", [], "unite")` → `"cercle-d-ete"` ; avec `["cercle-d-ete"]` → `"cercle-d-ete-2"` ; `nouvelId("!!!", [], "lieu")` → `"lieu"`.
  - `equilibre` : 3 Traditions (attitudes 1, 2 et −1 ; tendances `avancee`, `avancee` et `repli`) et un Vampire → `{total: 3, soutien: 2, parTendance: [["repli", 1], ["avancee", 2]]}`, dans l'ordre des clés de `TENDANCES`.
- [ ] **Step 2 : lancer** `npm test` → FAIL.
- [ ] **Step 3 : écrire.**
- [ ] **Step 4 : lancer** `npm test` → PASS.
- [ ] **Step 5 : commit** `feat(app): règles de la Réserve et des factions`

### Task 6 : plan Réserve ouvert

**Files :**
- Create : `app/src/plans/reserve.ts` et `app/src/plans/reserve.css`.
- Modify : `app/src/plans.ts` (`ouvrir` de Réserve, sans `arrive`).
- Test : `app/src/plans/reserve.test.ts`.

**Interfaces :**
- Consumes :
  - `modifierUnite`, `supprimerUnite` et `ecrireEtat` (tâche 4) ;
  - tout `reserve.ts` et `nouvelId` (tâche 5) ;
  - `dateLongue` et `joursEntre`.
- Produces : `ouvrirReserve(zone, m, api = defautApi): () => void`.

**Contenu** (du haut vers le bas, sans long défilement : chaque bloc se replie sous son titre) :
1. **Compteurs**, à la date en jeu (`statutEffectif`) :
   - unités disponibles ;
   - mages disponibles (somme des `membres`) ;
   - engagées ;
   - indisponibles ;
   - perdues ;
   - à gagner ;
   - rangs vides.
2. **Nuits de crise**, par date, avec « Cette nuit », « Dans N jours » ou « Passée ». Pour chaque menace :
   - le texte, la puce du front (son code), la puissance requise et la puissance engagée ;
   - la couverture en mots : « Personne », « Insuffisant » ou « Couverte » ;
   - les unités affectées, chacune avec un bouton « Retirer <nom> » qui envoie `patchStatut(u, "disponible", date)` ;
   - la liste « Engager une unité… » des unités disponibles qui ne sont pas déjà sur cette crise, qui envoie `engager(...)` ;
   - le message « Plus aucune unité disponible. » quand il n'y en a plus.
3. **Unités par groupe** (`groupes`). Chaque carte montre :
   - le nom, le statut en mots, les membres, l'arété et la puissance ;
   - les notes ;
   - « Sur la carte : <lieu> » et « Résidence : <lieu> », avec le nom du lieu tiré de la carte ;
   - pour une unité engagée ou indisponible, le champ « Où ils sont engagés » (`mission`, écrit au `change`) et la date « Retour » ;
   - « Revenue le <date> » quand `statutEffectif` diffère du statut.
   
   Commandes de chaque carte :
   - les listes « Statut » (`patchStatut`) et « Groupe » (`deplacer` vers la fin du groupe) ;
   - les boutons « ← » et « → » (`deplacer`), avec `aria-label="Avancer <nom> d'une place"` ou « Reculer… » ;
   - « Déployer à… » : la liste des lieux **révélés** triés par nom. Elle n'apparaît que si `deployable(u).ok`, et elle envoie `{repere: id}` (le serveur engage l'unité). Le bouton « Rappeler » envoie `{repere: "", statut: "disponible"}` ;
   - « Modifier » et « Supprimer », la suppression avec « Confirmer la suppression » sur place.
4. **Glisser-déposer au pointeur**, repris de `wireDrag` et `dropTarget` de l'artefact :
   - le geste démarre au-delà de 6 px ;
   - une carte fantôme suit le pointeur ;
   - les classes `drop-before`, `drop-after` et `drop-end` marquent l'endroit où la carte va tomber ;
   - Échap annule ;
   - à la fin, `deplacer`, puis un `modifierUnite` par patch.
5. **Formulaire « + Unité »**, en haut, au-dessus des groupes :
   - champs : nom, groupe (liste `groupes` ou texte libre), membres, arété, puissance de 0 à 4, statut, notes ;
   - un nom vide → « Donne un nom à l'unité. » ;
   - une nouvelle unité reçoit `nouvelId(nom, ids, "unite")` et `ordre` = le maximum + 1.

**Dernier événement** (comme `record` de l'artefact, dans un `try` séparé) :
- `<nom> engagée : <menace>` ;
- `<nom> : unité perdue` ;
- `Nouvelle unité dans la Réserve : <nom>` ;
- `<nom> : unité retirée de la Réserve`.

**Rendu :**
- Le plan se refait sur un changement de version des unités, de la campagne ou de la carte, avec le focus rendu.
- Tant qu'un `textarea` ou un `input` de texte de la zone a le focus **et** a été modifié depuis le dernier rendu, le rendu est reporté jusqu'à sa sortie (`focusout`).

- [ ] **Step 1 : tests**
  - `compteurs` : 2 unités disponibles (3 et 2 membres), 1 engagée et 1 vide → « Unités disponibles 2 », « Mages disponibles 5 », « Engagées 1 », « Rangs vides 1 ».
  - `retour_passe_rend_disponible` : une unité engagée avec un retour au `2019-04-19`, à la date du `2019-04-20` → « Disponible » et « Revenue le 19 avril 2019 ».
  - `engager_depuis_crise` : le choix d'une unité dans « Engager une unité… » donne `modifierUnite(id, {statut: "engage", affectation: {crise, menace: 0}, mission, retour})`, puis `ecrireEtat` avec le texte « <nom> engagée : <menace> ».
  - `statut_vide` : la liste « Statut » sur « Vide » donne un patch qui contient `membres: 0` et `force: 0`.
  - `fleche_clavier` : « Avancer <nom> d'une place » sur la 2ᵉ unité d'un groupe → les patchs `ordre` attendus.
  - `deployer_lieu_revele_seulement` : la liste « Déployer à… » propose un lieu révélé et pas un lieu caché, et elle est absente pour une unité « À gagner ».
  - `ajout_nom_vide` : « Ajouter l'unité » avec un nom vide → aucun appel et le message « Donne un nom à l'unité. »
  - `supprimer_confirme` : un premier clic ne fait aucun appel ; la confirmation donne `supprimerUnite(id)`.
  - `note_en_cours_preservee` : le MJ tape « en route » dans « Où ils sont engagés » (focus et événement `input`), puis le magasin notifie une nouvelle version → la valeur et le focus restent. Après un `focusout`, le rendu a lieu.
  - `echec_affiche` : `modifierUnite` rejette `ErreurServeur(400, "statut : …")` → le message apparaît dans `[role=alert]`.
- [ ] **Step 2 : lancer** `npm test` → FAIL.
- [ ] **Step 3 : écrire** le plan.
- [ ] **Step 4 : vérifier**
  - `npm test` → PASS ;
  - dans l'application, sur les vraies données, en lecture seule, comme au plan 2 : compteurs, crises, groupes, et une carte glissée puis relâchée avec Échap (aucune écriture).
- [ ] **Step 5 : commit** `feat(app): plan Réserve (unités, nuits de crise, rangement, déploiement)`

### Task 7 : plan Factions ouvert

**Files :**
- Create : `app/src/plans/factions.ts` et `app/src/plans/factions.css`.
- Modify : `app/src/plans.ts` et `app/src/theme.css` (variables `--tendance-*` et `--attitude-*`, avec les couleurs de l'artefact).
- Test : `app/src/plans/factions.test.ts`.

**Interfaces :**
- Consumes : `ecrireDocument` et `ecrireEtat` ; `factions.ts` (tâche 5).
- Produces : `ouvrirFactions(zone, m, api = defautApi): () => void`.

**Contenu :**
1. **Équilibre du Conseil** :
   - la phrase « Sur N Traditions, S soutiennent la régence. » ;
   - une barre segmentée par tendance, avec `role="img"` et un `aria-label` qui liste « Tendance : nombre » ;
   - une légende en mots.
2. **Groupes** (`GROUPES_DIRECTION`), puis des cartes triées par `ordre`. Chaque carte montre :
   - le nom, la tendance (mot coloré), le représentant ;
   - l'attitude en 5 crans, avec le mot « Envers le Conseil : <mot> » ;
   - le résumé, « Ce qu'on voit » (signes) et « Ce qui peut les faire changer » (levier) ;
   - les listes « Tendance » et « Attitude », et le champ « Notes du MJ » écrit au `change`.
3. **Écriture** : `ecrireDocument("directions", id, {...copie la plus récente, [champ]: valeur})`. Un changement de tendance ou d'attitude écrit ensuite le dernier événement « <nom> : attitude <mot en minuscules> » ou « <nom> : tendance <mot en minuscules> ». Les notes n'en écrivent pas.
4. **Repli** : toute carte se replie à son en-tête (bouton `aria-expanded`), et une rangée « Tout replier / Tout déplier » évite le défilement.

**Rendu :** même règle que la tâche 6 (version, focus, rendu reporté pendant la frappe d'une note).

- [ ] **Step 1 : tests**
  - `equilibre_affiche` : avec les données du test `equilibre` (tâche 5) → le texte contient « Sur 3 Traditions, 2 soutiennent la régence », et l'`aria-label` de la barre contient « Avancée : 2 ».
  - `changer_attitude` : la liste « Attitude » sur « Allié » → `ecrireDocument("directions", id, {...d, attitude: 2})`, puis `ecrireEtat` avec le texte « <nom> : attitude allié ».
  - `notes_sans_dernier` : un changement des notes donne un `ecrireDocument` et aucun `ecrireEtat`.
  - `note_en_cours_preservee` : même scénario que dans la tâche 6, sur « Notes du MJ ».
  - `ecriture_part_de_la_copie_recente` : le magasin reçoit une direction modifiée (le représentant change), puis le MJ change la tendance → l'objet envoyé contient le nouveau représentant.
- [ ] **Step 2 : lancer** `npm test` → FAIL.
- [ ] **Step 3 : écrire** le plan.
- [ ] **Step 4 : vérifier** `npm test` → PASS, et un affichage en lecture seule sur les vraies données.
- [ ] **Step 5 : commit** `feat(app): plan Factions (équilibre, tendances, attitudes, notes)`

### Task 8 : tracés de Paris et domaine Carte

**Files :**
- Create :
  - `tools/extraire_geo.py` ;
  - `app/src/carte/paris-geo.json` (produit par l'outil) ;
  - `app/src/domaine/carte.ts`.
- Modify : `README.md` (source et licence des tracés, commande de l'outil) et `app/src/domaine/essai.ts`.
- Test : `server/tests/test_extraire_geo.py` (sur une page HTML d'essai minuscule) et `app/src/domaine/carte.test.ts`.

**Interfaces :**
- Produces :
  - `python tools/extraire_geo.py <page.html> <sortie.json>` : il lit la ligne `const GEO = {…};` et écrit seulement les clés `W`, `H`, `lon0`, `lat1`, `k`, `s`, `seine`, `arr` (`d`, `nom`) et `qu` (`d`, `nom`, `ar`, `cx`, `cy`). Il sort avec le code 1 et le message « GEO introuvable » si la constante manque ;
  - `carte.ts` :
    - `GEO` (le JSON typé) ;
    - `versXY(lon, lat) -> [x, y]` et `versLonLat(x, y) -> [lon, lat]`, avec les mêmes formules que `toXY` et `toLonLat` de l'artefact ;
    - `quartierEn(x, y, geo = GEO) -> string | null` : le test point-dans-polygone sur les tracés `M…L…Z` des quartiers (plusieurs sous-tracés possibles) ;
    - `controleQuartier(k: Carte, code) -> string` : le `controle` du quartier, sinon celui de son arrondissement, sinon `""` ;
    - `vueJoueurs(k: Carte) -> Carte`, le même filtre que `filtrer` de `carte.mjs` (Global Constraints, secret des joueurs) : seuls les lieux révélés restent, avec `texte` = `texte_joueurs` et sans `texte_joueurs`. Les arrondissements gardent `{controle, titre}`, les quartiers `{ar, nom, controle}`, et les factions restent entières ;
    - `TYPES_LIEU: Record<TypeLieu, [mot: string, lettre: string]>` ;
    - `chercherLieux(k, requete) -> [id, Lieu][]` : sur `nom`, `texte` et `texte_joueurs`, sans accents ni casse, chaque mot de la requête devant être présent.

- [ ] **Step 1 : tests**
  - Python : `extrait_les_cles` (une page d'essai avec `GEO` et une clé de plus, `old`, absente de la sortie) et `sans_geo_code_1`.
  - `aller_retour` : `versLonLat(...versXY(2.35, 48.86))` donne de nouveau `(2.35, 48.86)` à 1e-9 près.
  - `quartier_en` : un tracé d'essai carré `M0,0L10,0L10,10L0,10Z` sous le code `"99"` → `quartierEn(5, 5) === "99"` et `quartierEn(15, 5) === null`. La fonction prend un paramètre `geo` facultatif, pour les tests.
  - `vrai_paris` : `quartierEn(...versXY(2.3376, 48.8606))` (Louvre) vaut un quartier de l'arrondissement 1.
  - `vue_joueurs_filtre` : un lieu révélé avec `texte: "secret MJ"` et un lieu caché → la vue n'a qu'un lieu, et son `JSON.stringify` ne contient ni « secret MJ » ni l'identifiant du lieu caché.
  - `controle_herite` : un quartier sans `controle` dans un arrondissement contrôlé par `cercle` → `"cercle"`.
  - `recherche` : « eglise neuve » trouve « Église Neuve d'essai », et « eglise vieille » ne trouve rien.
- [ ] **Step 2 : lancer** les tests → FAIL.
- [ ] **Step 3 : écrire** l'outil.
  - L'exécuter sur `<vault>\Projets\Dev\Campaign Console\Sauvegardes\2026-11-18\pages\paris-occulte.html`.
  - Contrôler la sortie : 20 arrondissements, 80 quartiers, aucun nom de lieu ni de faction de la campagne.
  - Écrire `carte.ts`.
- [ ] **Step 4 : lancer** les tests → PASS, Python et Vitest.
- [ ] **Step 5 : commit** `feat(app): tracés de Paris et règles de la carte (projection, quartiers, vue joueurs)`

### Task 9 : plan Carte, affichage, aperçu joueurs et « Montrer aux joueurs »

**Files :**
- Create : `app/src/plans/carte.ts` et `app/src/plans/carte.css`.
- Modify : `app/src/plans.ts`.
- Test : `app/src/plans/carte.test.ts`.

**Interfaces :**
- Consumes :
  - `carte.ts` (tâche 8) ;
  - `montrer` (tâche 4) ;
  - le voyant n'est pas consulté : le message de « Montrer » est le même que Foundry soit ouvert ou non.
- Produces :
  - `ouvrirCarte(zone, m, api = defautApi): () => void` ;
  - l'état interne `{selection: {type: "arr", n} | {type: "qu", code} | {type: "lieu", id} | {type: "factions"} | null, apercu: boolean, vue: {x, y, w, h}}`, utilisé par la tâche 10.

**Contenu :**
1. **Mise en page** : la carte SVG à gauche (`viewBox` = la vue courante), le panneau à droite, et une barre d'outils au-dessus. La barre contient :
   - un champ « Chercher un lieu » ;
   - un bouton « Aperçu joueurs » avec `aria-pressed` ;
   - un bouton « Montrer aux joueurs » ;
   - un bouton « Factions » ;
   - les boutons « + » et « − » du zoom et « Recentrer ».
2. **Calques** :
   - les quartiers, remplis de la couleur de `controleQuartier` (motif hachuré si la faction a `motif: "hachures"`, gris neutre sans contrôle) ;
   - les bordures des arrondissements ;
   - la Seine ;
   - les repères des lieux : un cercle de la couleur de la faction avec la lettre du type, de taille constante au zoom.
   
   Chaque repère est un `role="button"` focalisable, avec `aria-label="<nom>, <mot du type>, <faction ou « sans faction »>, révélé"` ou « caché ».
3. **Sélection** :
   - un clic ou `Entrée` sur un quartier, un repère ou un résultat de recherche remplit le panneau ;
   - `Échap` vide la sélection avant de rendre la main à l'orbite. Dans ce cas, `stopPropagation` n'est appelé que s'il y avait une sélection.
4. **Panneau en lecture** :
   - pour un arrondissement : son titre, le contrôle (nom de la faction en mots), le statut, la liste des quartiers avec leur contrôle, et les lieux posés ;
   - pour un quartier : la même chose à son échelle ;
   - pour un lieu : le type, l'arrondissement, la faction, « Révélé aux joueurs » ou « Caché aux joueurs », la description du MJ et le texte pour les joueurs ;
   - pour « Factions » : la légende, avec un nom et une pastille par faction.
5. **Zoom et déplacement** :
   - la molette zoome autour du pointeur, jusqu'à ×12 au plus ;
   - le glisser du fond déplace la vue au-delà de 4 px ; un clic sans glisser reste un clic ;
   - au clavier, « + » et « − » zooment, et les flèches déplacent la vue quand la carte a le focus.
6. **« Aperçu joueurs »** : toute la carte et le panneau se rendent à partir de `vueJoueurs(k)`.
   - Le panneau d'un lieu n'affiche alors que le texte pour les joueurs.
   - Un bandeau « Aperçu : ce que voient les joueurs dans Foundry » reste visible.
   - Les commandes d'édition de la tâche 10 sont masquées.
7. **« Montrer aux joueurs »** :
   - le bouton appelle `api.montrer("carte")` ;
   - en cas de succès, `[role=status]` affiche « Demande envoyée : l'hologramme s'ouvre chez les joueurs connectés à Foundry. » ;
   - en cas d'échec, le message va dans `[role=alert]` ;
   - le bouton reste désactivé 2 s pour éviter un double envoi.

**Rendu :**
- Les tracés sont construits une seule fois à l'ouverture.
- Une notification de la carte ne refait que les couleurs, les repères et le panneau, si la version change.
- Le zoom ne touche que `viewBox` et l'échelle des repères.

- [ ] **Step 1 : tests**
  - `trace_80_quartiers` : la zone contient 80 `path[data-qu]` et 20 `path[data-arr]`.
  - `couleur_heritee` : avec la carte d'essai, le quartier `72` a `fill="#2f5aa8"`, et un quartier sans contrôle a la couleur neutre.
  - `repere_lisible` : l'`aria-label` du lieu révélé contient « révélé », et celui du lieu caché contient « caché ».
  - `apercu_cache_le_secret` : en mode aperçu, la zone n'a aucun repère pour le lieu caché, et son texte ne contient pas le `texte` du MJ d'un lieu révélé.
  - `montrer` : un clic donne `api.montrer("carte")`, le message de statut, et un bouton désactivé.
  - `recherche_selectionne` : la frappe « fictif », puis `Entrée` sur le premier résultat, remplit le panneau avec ce lieu.
  - `echap_vide_selection` : avec une sélection, `Échap` la vide et l'événement ne remonte pas. Sans sélection, il remonte.
- [ ] **Step 2 : lancer** `npm test` → FAIL.
- [ ] **Step 3 : écrire** le plan.
- [ ] **Step 4 : vérifier**
  - `npm test` → PASS ;
  - dans l'application, sur les vraies données : 39 lieux révélés sur 65 dans l'aperçu, couleurs des territoires, zoom et déplacement à la souris.
  - « Montrer aux joueurs » se vérifie à la tâche 11, avec Foundry.
- [ ] **Step 5 : commit** `feat(app): plan Carte (carte 2D, aperçu joueurs, montrer aux joueurs)`

### Task 10 : plan Carte, édition

**Files :**
- Create : `app/src/plans/carte-edition.ts`, qui contient les formulaires du panneau.
- Modify : `app/src/plans/carte.ts` (le panneau délègue à l'édition hors aperçu) et `carte.css`.
- Test : `app/src/plans/carte-edition.test.ts`.

**Interfaces :**
- Consumes : `ecrireElementCarte`, `supprimerElementCarte` et `appliquerCarte` (tâche 4) ; `quartierEn`, `versLonLat` et `nouvelId` (tâches 5 et 8).
- Produces : `panneauEdition(el, sel, k, ctx): void`, où `ctx` donne `api`, `appliquer`, `selectionner` et `message`.

**Contenu :**
1. **Lieu** :
   - champs : nom, type (`TYPES_LIEU`), faction (« Aucune », puis la liste) et les deux textes (« Description (MJ) », « Texte pour les joueurs ») ;
   - le bouton « Révéler aux joueurs » ou « Cacher aux joueurs » écrit `pj` tout de suite, avec le texte pour les joueurs en cours ;
   - « Enregistrer » écrit le lieu complet, à partir de la copie la plus récente, avec les champs du formulaire ;
   - « Supprimer » demande une confirmation sur place (« Oui, supprimer ») et affiche le refus du serveur s'il cite une unité.
2. **Ajouter un lieu** :
   - le bouton « + Lieu » passe en mode pose (curseur en croix, bandeau « Clique sur la carte pour poser le lieu, Échap pour annuler ») ;
   - un clic dans Paris crée un brouillon à `versLonLat` du point, avec `arr` = l'arrondissement de `quartierEn` ;
   - un clic hors des quartiers → « Clique dans Paris pour poser le lieu. » ;
   - le brouillon s'enregistre sous `nouvelId(nom, ids, "lieu")`, `pj: false` ;
   - « Annuler » l'abandonne.
3. **Arrondissement** :
   - champs : contrôle (« À définir », puis les factions), statut, titre, situation (`resume`), lieux et repères (`lieux`), notes du MJ ;
   - bouton « Révéler la zone aux joueurs » ou « Cacher la zone ».
4. **Quartier** :
   - champs : contrôle (« Comme l'arrondissement (<nom>) », puis les factions), statut, titre, situation, notes ;
   - bouton de révélation ;
   - `ar` et `nom` sont repris de `GEO`.
5. **Factions** :
   - une ligne par faction, avec la couleur (`input type=color`), le nom et le bouton « OK » ;
   - « Nouvelle faction » (couleur, nom, « Ajouter ») avec `nouvelId(nom, ids, "faction")` et `ordre` = le nombre de factions + 1 ;
   - « Supprimer » avec confirmation, et le refus du serveur affiché s'il cite la faction.
6. Après chaque écriture, la carte renvoyée passe par `m.appliquerCarte`, et un message de statut s'affiche : « Lieu enregistré. », « Lieu révélé aux joueurs. », etc.

**Rendu :** même règle que la tâche 6 pour les champs en cours de frappe.

- [ ] **Step 1 : tests**
  - `poser_lieu` : en mode pose, un clic simulé au point `versXY(2.3376, 48.8606)` (avec `getScreenCTM` simulé, puisque jsdom ne le calcule pas), le nom « Lieu posé » puis « Enregistrer » → `ecrireElementCarte("lieux", "lieu-pose", {nom: "Lieu posé", type: "autre", faction: "", lon: ≈2.3376, lat: ≈48.8606, arr: 1, texte: "", texte_joueurs: "", pj: false})`.
  - `poser_hors_paris` : un clic hors des quartiers → le message « Clique dans Paris pour poser le lieu. » et aucun brouillon.
  - `reveler_lieu` : « Révéler aux joueurs » → un `ecrireElementCarte` avec `pj: true`, puis `appliquerCarte` avec la réponse.
  - `refus_suppression_affiche` : `supprimerElementCarte` rejette « lieu x encore cité par : unité U » → ce texte apparaît dans `[role=alert]`.
  - `quartier_herite` : la première option du contrôle d'un quartier est « Comme l'arrondissement (Cercle fictif) ».
  - `nouvelle_faction` : « Ajouter » avec « Nouvelle Faction » et `#123456` → `ecrireElementCarte("factions", "nouvelle-faction", {nom: "Nouvelle Faction", couleur: "#123456", groupe: "", motif: "", ordre: 2})`.
  - `note_en_cours_preservee` : une frappe dans « Description (MJ) », puis une nouvelle version de la carte → le texte et le focus restent.
- [ ] **Step 2 : lancer** `npm test` → FAIL.
- [ ] **Step 3 : écrire** l'édition.
- [ ] **Step 4 : lancer** `npm test` → PASS.
- [ ] **Step 5 : commit** `feat(app): édition de la carte (lieux, territoires, factions, révélation)`

### Task 11 : branchement, vérification de bout en bout et vault

**Files :**
- Modify : `app/src/plans.ts` (plus aucun `arrive: "plan 3"`) et `README.md`.
- Vault :
  - `Projets/Dev/Campaign Console/Visite guidée - plan 3.md` ;
  - `Accueil Campaign Console.md` (journal) ;
  - `.milestone/timeline.json`.
- Feuille de route : lien vers ce plan dans `2026-11-18-00-feuille-de-route.md`.

- [ ] **Step 1 : construire** avec `cd app && npm run tauri build`. Attendu : l'installateur NSIS, qui embarque toujours seulement les 4 `.py` du serveur.
- [ ] **Step 2 : vérifier de bout en bout**, et noter le résultat de chaque ligne en ✅ ou ❌ dans la visite guidée.
  - Toute écriture sur les vraies données se fait **uniquement avec l'accord du MJ**, ou sur une copie (`--donnees` vers une copie de `data.json`).
  - Lignes :
    - touches 3, 4 et 5 : Factions, Réserve et Carte s'ouvrent, et les formes réduites restent justes ;
    - Réserve : une unité glissée d'un groupe à l'autre, puis la même chose au clavier ; une unité engagée sur une menace, avec la couverture qui passe à « Couverte » ;
    - Carte : un lieu posé, révélé puis caché ; Foundry ouvert, il apparaît chez un joueur en moins de 5 s, puis disparaît ;
    - « Aperçu joueurs » : les mêmes lieux que dans l'hologramme d'un joueur ;
    - « Montrer aux joueurs » : l'hologramme s'ouvre chez un joueur connecté, et un rechargement de Foundry ne le rouvre pas ;
    - une synchronisation par Claude (`synchroniser_carte` avec les seuls `lieux`) garde les factions.
- [ ] **Step 3 : lancer les quatre suites de tests** (Global Constraints). Attendu : toutes au vert.
- [ ] **Step 4 : mettre à jour la vault**
  - visite guidée en langage simple : comment un clic sur « Révéler » va de l'application à l'écran d'un joueur, avec le filtre au passage ;
  - journal et jalon.
- [ ] **Step 5 : commit** `docs: plan 3 vérifié, visite guidée et README`
