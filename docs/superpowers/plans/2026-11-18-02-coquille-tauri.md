# Plan 2 : coquille Tauri et orbite

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** une application de bureau Windows, lancée d'un double-clic, qui démarre et surveille le serveur `control-room`, affiche son état, présente les plans en orbite (six au départ, sans limite codée en dur) avec leur forme réduite branchée sur les vraies données, et ouvre en grand les plans Fronts et Décisions, entièrement utilisables en séance.

**Architecture :** coquille Tauri 2 dans `app/`.
- Le cœur Rust (`app/src-tauri`) contient le **gardien du serveur**. C'est une machine à états pure, testée avec des doublures. Une boucle la fait tourner toutes les 2 s, et elle prévient l'interface par un événement Tauri.
- L'interface est en TypeScript sans framework, construite par Vite. Elle parle au serveur en HTTP (`127.0.0.1:30010`) : interrogation toutes les 3 s, rendu seulement si la `version` change, écriture directe.
- La logique de campagne (actes, retards, prochain présage, formes réduites) vit dans des modules purs testés avec Vitest. Le DOM est testé sous jsdom.

**Tech Stack :**
- Tauri 2 (dernière 2.x stable, gabarit `vanilla-ts` de `create-tauri-app`) ;
- Rust stable, cible `x86_64-pc-windows-msvc`, avec `serde` et `serde_json` déjà tirés par Tauri ;
- TypeScript en mode strict, Vite, Vitest et jsdom ;
- côté serveur, Python 3.14 (inchangé). Node 24 et npm 11 sont installés.

**Spec :** `<vault>\Projets\Dev\Campaign Console\Conception.md` (§ 4 cœur Rust et interface, § 5 orbite, § 6 mise à jour et conflits, § 7 Fronts, Décisions et voyant, § 8 thèmes, § 9 accessibilité, § 10). Comportement de référence : `<vault>\…\Sauvegardes\2026-11-18\pages\rolling-in-the-deep.html` (fonctions `acteOf`, `isLate`, `renderNow`, `toggle`, `block`, `renderDecisions`). Prototype de l'orbite : `<vault>\…\.superpowers\brainstorm\1311-1795020420\content\orbite-prototype.html`.

**Hors de ce plan :**
- plans Réserve, Factions et Carte ouverts (plan 3) ;
- plan Vault et lecteur de vault (plan 4) ;
- hologramme, anneau de runes et polices embarquées (plan 4).

Les plans hors de ce plan affichent, une fois ouverts, leur forme réduite en grand et la phrase « Ce plan arrive au plan 3 » (ou 4). La sémantique « remplacement complet » de `synchroniser_carte`, reportée du plan 1, passe au **plan 3**, où la carte devient modifiable dans l'application. *(Choix de Claude : l'application ne touche pas à la carte avant.)*

**Conflits d'écriture (choix de Claude, conforme au § 6) :**
- Pour un document existant, le dernier qui écrit gagne. Avant chaque `PUT`, l'application part de sa copie la plus récente du document, pas de celle de l'ouverture du plan.
- Une décision se crée par `POST /campagne/decisions` et n'écrase donc jamais rien.
- Une saisie refusée (serveur absent, 400, 503) garde son texte dans le champ, avec un message visible : rien n'est perdu en silence.

## Global Constraints

- Windows 11, WebView2 fourni par le système. Pas d'accès réseau à l'exécution en dehors de `127.0.0.1` : CSP `default-src 'self'; connect-src 'self' ipc: http://ipc.localhost http://127.0.0.1:30010; style-src 'self' 'unsafe-inline'; img-src 'self' data:`.
- Serveur : port `30010`, lancé par `<python> <script> http`, avec la variable d'environnement `PYTHONUTF8=1`.
  - `<python>` vaut la variable d'environnement `CAMPAIGN_CONSOLE_PYTHON` si elle est définie, sinon `python`.
  - `<script>` est la ressource Tauri `server/control_room_server.py`.
  - Le serveur Python n'est pas modifié dans ce plan.
- Foundry est jugé « en ligne » si `127.0.0.1:30000` accepte une connexion TCP en 300 ms.
- Interface sans framework. Toute couleur, police, taille et intensité d'effet passe par des variables CSS sur `:root`. `data-theme="arcanique"` (par défaut) ou `"holographique"`.
- Les textes affichés sont en français. Les dates s'affichent en toutes lettres (« 24 avril 2019 ») et la date en jeu reste bornée entre `2019-04-01` et `2020-04-30`.
- Actes (copie exacte de l'artefact) :
  - I, « Prendre les rênes », `2019-04-16` ;
  - II, « Tenir la ligne », `2019-07-01` ;
  - III, « L'heure des comptes », `2019-11-01` ;
  - IV, « Le jugement », `2020-03-01`.
- Accessibilité v1 (§ 9) :
  - tout se fait au clavier, avec un focus visible ;
  - aucun état n'est signalé par la seule couleur : « en retard », « déclenché », « bloqué » s'écrivent en mots ou s'accompagnent d'une icône ;
  - `prefers-reduced-motion` coupe les animations.
- Performance : l'interrogation du serveur s'arrête quand la fenêtre est cachée ou réduite (`document.hidden`) et reprend au retour.
- Identifiant Tauri : `app.campaignconsole.desktop`. Nom de la fenêtre : `Campaign Console`, 1400 × 900, au minimum 1100 × 700.
- Données de test inventées uniquement, comme au plan 1 : aucun nom de PNJ, de front ou de lieu de la campagne dans le dépôt.
- Rien n'est poussé sur GitHub sans l'accord du MJ. Branche de travail : `plan-2/coquille-tauri`.
- Commandes de test :
  - `cd app && npm test` (Vitest, une seule passe) ;
  - `cd app/src-tauri && cargo test` ;
  - `PYTHONUTF8=1 python -m unittest discover -s server/tests` (doit rester à 115 OK).

## Review Focus

1. **Serveur déjà lancé** (par `start-server.cmd` ou une autre fenêtre) : l'application ne lance pas un second serveur, et ne l'arrête pas en quittant. Test dans la tâche 3.
2. **Port 30010 pris par autre chose** (`/sante` ne répond pas `"serveur": "control-room"`) : état « port occupé », aucun lancement en boucle. Test dans la tâche 3.
3. **Données illisibles** (le serveur sort avec le code 2) : pas de relance en boucle, et un message qui cite le dossier `sauvegardes`. Test dans la tâche 3.
4. **Décision saisie quand le serveur est absent ou refuse** (connexion refusée, 400, 503) : le texte reste dans le champ et un message d'erreur s'affiche. Test dans la tâche 9.
5. **Mise à jour pendant une frappe** (Claude ajoute une décision pendant que le MJ tape) : le rendu suivant ne vide pas le champ et ne lui retire pas le focus. Test dans la tâche 9.

---

### Task 1 : prérequis (avec l'accord du MJ)

**Constat du 18/11 :** les outils de compilation C++ de Visual Studio 2022 sont installés (MSVC 14.44), mais le **Windows SDK** manque (`Windows Kits\10` ne contient ni `Lib` ni `Include`). **Rust** est absent.

- [ ] **Step 1 : demander l'accord du MJ** pour les deux installations, avec leur source et leur taille (environ 1,5 Go pour le SDK, 600 Mo pour Rust) :
  - Rust : `winget install --id Rustlang.Rustup -e`, puis `rustup default stable-x86_64-pc-windows-msvc` ;
  - Windows SDK : composant `Microsoft.VisualStudio.Component.Windows11SDK.22621` ajouté aux Build Tools 2022 par `vs_installer.exe modify`. Cette installation demande l'élévation Windows.

  Sans accord, le plan s'arrête ici.
- [ ] **Step 2 : vérifier**
  - `cargo --version` et `rustc -vV` (ligne `host: x86_64-pc-windows-msvc`) ;
  - `ls "C:\Program Files (x86)\Windows Kits\10\Lib"` affiche une version `10.0.22621.0`.
- [ ] **Step 3 : pas de commit.** Ajouter une ligne au journal de `Accueil Campaign Console.md` dans la vault.

### Task 2 : squelette Tauri et Vitest

**Files :**
- Create : `app/` par `npm create tauri-app@latest` (gabarit `vanilla-ts`, gestionnaire npm, nom `campaign-console`), puis :
  - `app/package.json` : scripts `dev`, `build`, `tauri`, `test` = `vitest run` ; dépendances de développement `vitest` et `jsdom` ;
  - `app/vitest.config.ts` : `environment: "jsdom"`, `include: ["src/**/*.test.ts"]` ;
  - `app/src-tauri/tauri.conf.json` : `identifier`, fenêtre et CSP des Global Constraints, `bundle.resources: { "../../server/*.py": "server/" }`, `bundle.targets: ["nsis"]`.
- Modify : `.gitignore` (ajouter `app/src-tauri/gen/`) et `README.md` (section « Application » : prérequis, `npm install`, `npm run tauri dev`, `npm test`, `cargo test`).
- Test : `app/src/main.test.ts`.

**Interfaces :**
- Produces : `app/src/main.ts` exporte `demarrer(racine: HTMLElement): void`, appelé au chargement sur `#app` ; `app/index.html` contient `<main id="app">`.

- [ ] **Step 1 : test** `demarrer pose le titre` : après `demarrer(div)`, `div.querySelector("h1")?.textContent === "Campaign Console"`.
- [ ] **Step 2 : lancer** `npm test` → FAIL (`demarrer` n'existe pas).
- [ ] **Step 3 : écrire `demarrer`**, puis supprimer le code d'exemple du gabarit (`greet`, logos).
- [ ] **Step 4 : vérifier**
  - `npm test` → PASS ;
  - `cargo test` → 0 test, OK ;
  - `npm run tauri dev` ouvre une fenêtre « Campaign Console » sans erreur dans la console.
- [ ] **Step 5 : commit** `chore(app): squelette Tauri 2 et Vitest`

### Task 3 : gardien du serveur, logique pure

**Files :**
- Create : `app/src-tauri/src/gardien.rs` (logique et tests `#[cfg(test)]` dans le même fichier).

**Interfaces :**
- Produces (Rust, `pub`) :
  - `enum Sondage { ControlRoom, Autre, Rien }` : réponse de `/sante`.
  - `trait Sonde { fn sonder(&self) -> Sondage; }`
  - `trait Processus: Send { fn fini(&mut self) -> Option<i32>; fn tuer(&mut self); fn erreurs(&self) -> String; }` : `fini` renvoie le code de sortie, ou `-1` sans code ; `erreurs` donne les dernières lignes de stderr.
  - `enum ErreurLancement { PythonIntrouvable, Autre(String) }`
  - `trait Lanceur { fn lancer(&self) -> Result<Box<dyn Processus>, ErreurLancement>; }`
  - `#[derive(Serialize, Clone, PartialEq, Debug)] #[serde(tag = "etat", rename_all = "snake_case")] enum EtatServeur { Demarrage, EnLigne { lance_par_nous: bool }, PortOccupe, PythonIntrouvable, DonneesIllisibles { message: String }, EnPanne { message: String } }`
  - `struct Gardien<S: Sonde, L: Lanceur>` :
    - `fn new(sonde: S, lanceur: L) -> Self` ;
    - `fn tic(&mut self, maintenant: Instant) -> EtatServeur` ;
    - `fn relancer(&mut self)` : remet à zéro une panne et repart de `Demarrage` ;
    - `fn arreter(&mut self)` : tue le processus seulement s'il a été lancé par le gardien.

**Règles de `tic`, dans l'ordre :**
1. Un processus lancé par le gardien est fini avec le code `2` : on passe à `DonneesIllisibles { message }`, sans relance. Le message contient `erreurs()`, ou à défaut « Données illisibles : voir le dossier sauvegardes ».
2. La sonde répond `ControlRoom` : `EnLigne { lance_par_nous }`.
3. La sonde répond `Autre` : `PortOccupe`, sans lancement. Si le gardien avait lancé un processus, il le tue.
4. La sonde répond `Rien` :
   - aucun processus, ou processus fini : on lance, au plus **3 lancements par fenêtre glissante de 60 s**. Au-delà, `EnPanne { message: "Le serveur s'arrête sans cesse : <erreurs>" }`, et plus aucun lancement jusqu'à `relancer()` ;
   - `PythonIntrouvable` au lancement : état `PythonIntrouvable`, plus de tentative jusqu'à `relancer()` ;
   - processus vivant mais muet : on attend **10 s** depuis son lancement (`Demarrage`), puis on passe à `EnPanne { message: "Le serveur ne répond pas" }`, on le tue, et un lancement reprend au `tic` suivant dans la limite des 3 par 60 s.
5. Les états `DonneesIllisibles`, `EnPanne` (après la limite) et `PythonIntrouvable` sont collants : seul `relancer()` les quitte.

- [ ] **Step 1 : tests**, avec une `SondeFausse` (file de `Sondage`) et un `LanceurFaux` (compte les lancements et rend des `ProcessusFaux` pilotables) :
  - `deja_lance_pas_de_second` : la sonde répond `ControlRoom` dès le premier tic → `EnLigne { lance_par_nous: false }`, 0 lancement ; `arreter()` ne tue rien.
  - `lance_si_absent_puis_en_ligne` : `Rien` puis `ControlRoom` → 1 lancement, puis `EnLigne { lance_par_nous: true }` ; `arreter()` tue ce processus.
  - `port_occupe` : `Autre` pendant 5 tics → `PortOccupe` à chaque fois, 0 lancement.
  - `donnees_illisibles_collant` : le processus finit avec le code 2 et les erreurs « illisible » → `DonneesIllisibles` dont le message contient « illisible » ; 5 tics de plus : toujours le même état, 1 seul lancement ; après `relancer()`, un nouveau lancement.
  - `relance_apres_plantage` : le processus finit avec le code 1, la sonde répond `Rien` → un 2e lancement au tic suivant.
  - `limite_trois_par_minute` : 4 plantages en 30 s → `EnPanne`, 3 lancements seulement ; à `t+61 s`, toujours `EnPanne` (état collant).
  - `muet_dix_secondes` : processus vivant, `Rien` jusqu'à 10 s → `Demarrage` ; à 10,1 s → `EnPanne`, avec le processus tué.
  - `python_introuvable` : `lancer` rend `PythonIntrouvable` → état `PythonIntrouvable`, puis plus aucun appel à `lancer`.
  - `serialisation` : `serde_json::to_string(&EtatServeur::EnLigne { lance_par_nous: true })` vaut `{"etat":"en_ligne","lance_par_nous":true}`.
- [ ] **Step 2 : lancer** `cargo test gardien` → FAIL.
- [ ] **Step 3 : écrire le module.** Le temps passe en paramètre (`Instant`), sans horloge interne, pour que les tests restent déterministes.
- [ ] **Step 4 : lancer** `cargo test gardien` → PASS.
- [ ] **Step 5 : commit** `feat(app): gardien du serveur, machine à états testée`

### Task 4 : gardien branché (processus réel, boucle, commandes Tauri)

**Files :**
- Create : `app/src-tauri/src/serveur.rs` (sonde et lanceur réels).
- Modify : `app/src-tauri/src/lib.rs` (boucle, état partagé, commandes, arrêt).
- Test : `app/src-tauri/tests/serveur_reel.rs`.

**Interfaces :**
- Consumes : `Gardien`, `Sonde`, `Lanceur`, `Processus` et `EtatServeur` (tâche 3).
- Produces :
  - `struct ConfigServeur { python: String, script: PathBuf, port: u16, donnees: Option<PathBuf> }` ;
  - `SondeHttp { port }`, qui implémente `Sonde`. Elle passe par `TcpStream::connect_timeout` (1 s) et envoie `GET /sante HTTP/1.0`. Si le corps JSON contient `serveur == "control-room"`, c'est `ControlRoom`. Une autre réponse donne `Autre`, une connexion refusée donne `Rien` ;
  - `LanceurPython { config }`, qui implémente `Lanceur`. Il appelle `Command::new(python)` avec les arguments `[script, "http", "--port", port]`, plus `--donnees` si la config en donne. Variable d'environnement `PYTHONUTF8=1`, `creation_flags(0x08000000)` (pas de fenêtre), stdout vers null, stderr lu par un fil d'exécution qui garde les 20 dernières lignes. `io::ErrorKind::NotFound` donne `PythonIntrouvable` ;
  - `fn foundry_en_ligne() -> bool` : TCP `127.0.0.1:30000`, délai de 300 ms ;
  - commandes Tauri, que l'interface appelle par `invoke` :
    - `etat_serveur() -> EtatServeur` ;
    - `relancer_serveur() -> EtatServeur` ;
    - `etat_foundry() -> bool` ;
  - événement Tauri `etat-serveur`, porteur d'un `EtatServeur` et émis à chaque changement d'état ;
  - `RunEvent::Exit` appelle `Gardien::arreter()`.

- [ ] **Step 1 : tests d'intégration**, qui lancent le vrai serveur Python du dépôt sur un port libre (pris par `TcpListener::bind("127.0.0.1:0")` puis relâché), avec `--donnees` dans un dossier temporaire :
  - `lance_et_repond` : `LanceurPython.lancer()`, puis `SondeHttp` répond `ControlRoom` en moins de 10 s ; ensuite `tuer()`, et `fini()` devient `Some(_)`.
  - `python_absent` : `python: "python-introuvable-xyz"` → `Err(PythonIntrouvable)`.
  - `port_pris_par_autre` : un `TcpListener` qui répond `HTTP/1.0 200 OK` avec le corps `{}` → la sonde répond `Autre`.
  - `fichier_illisible` : un `data.json` contenant `{` → le processus finit avec le code 2, et `erreurs()` contient « illisible ».
- [ ] **Step 2 : lancer** `cargo test --test serveur_reel` → FAIL.
- [ ] **Step 3 : écrire `serveur.rs` et le branchement dans `lib.rs`.**
  - Le gardien vit dans un `Mutex`, dans l'état Tauri. Un fil d'exécution appelle `tic` toutes les 2 s et émet `etat-serveur` quand l'état change.
  - Le script se trouve par `app.path().resolve("server/control_room_server.py", BaseDirectory::Resource)`.
- [ ] **Step 4 : vérifier**
  - `cargo test` → PASS ;
  - à la main, avec `npm run tauri dev` :
    - serveur arrêté au départ : un processus `python` apparaît, et il disparaît à la fermeture ;
    - serveur lancé avant par `start-server.cmd` : il survit à la fermeture.
- [ ] **Step 5 : commit** `feat(app): le gardien lance, surveille et arrête le serveur`

### Task 5 : client du serveur et magasin de l'interface

**Files :**
- Create : `app/src/api.ts`, `app/src/magasin.ts`, `app/src/types.ts`.
- Test : `app/src/api.test.ts`, `app/src/magasin.test.ts`.

**Interfaces :**
- Produces :
  - `types.ts` : `Presage`, `Front`, `Decision`, `Direction`, `Crise`, `Dernier`, `Campagne` (`{ version, date_jeu, dernier, fronts, decisions, directions, crises, journal }`), `Unite`, `Unites` (`{ version, unites, date_jeu }`) et `Carte` (`{ version, maj, lieux, … }`), avec les champs et types des validateurs de `server/campagne.py`. Un lieu porte `pj: boolean` (lieu révélé).
  - `api.ts` : `const BASE = "http://127.0.0.1:30010"` ; `class ErreurServeur extends Error { statut: number }`. Le message est le champ `erreur` de la réponse, et le statut `0` signifie « serveur injoignable » avec le message « Serveur injoignable ». Fonctions :
    - `lireCampagne(): Promise<Campagne>` ;
    - `lireUnites(): Promise<Unites>` ;
    - `lireCarte(): Promise<Carte>` ;
    - `ecrireDocument(col: string, id: string, doc: object): Promise<Campagne>` ;
    - `creerDecision(doc: object): Promise<{ id: string; campagne: Campagne }>` ;
    - `supprimerDocument(col: string, id: string): Promise<Campagne>` ;
    - `ecrireEtat(champs: { date_jeu?: string; dernier?: Dernier | null }): Promise<Campagne>` (`PUT /etat` renvoie la campagne entière, comme `Magasin.modifier_etat`).
  - `magasin.ts` : `class Magasin` avec :
    - `campagne: Campagne | null`, `unites: Unites | null`, `carte: Carte | null`, `derniereSynchro: Date | null`, `erreur: string | null` ;
    - `abonner(f: () => void): () => void` ;
    - `demarrer(intervalleMs = 3000): void` et `arreter(): void` ;
    - `appliquer(c: Campagne): void`, appelé avec la réponse de chaque écriture.

    Les abonnés ne sont prévenus que si une des trois `version` change, ou si `erreur` change.

- [ ] **Step 1 : tests**, avec `fetch` simulé (`vi.stubGlobal`) et de fausses minuteries :
  - `erreur_400_porte_le_message` : réponse 400 `{"erreur":"titre : obligatoire"}` → `ErreurServeur`, avec `statut === 400` et `message === "titre : obligatoire"`.
  - `injoignable` : `fetch` rejette → `ErreurServeur`, avec `statut === 0`.
  - `creer_decision_post` : `creerDecision({titre:"Essai"})` envoie `POST /campagne/decisions`, avec l'en-tête `Content-Type: application/json`.
  - `pas_de_rendu_si_meme_version` : deux interrogations de même version → l'abonné n'est appelé qu'une fois.
  - `pause_fenetre_cachee` : avec `document.hidden = true` et l'événement `visibilitychange`, aucun `fetch` pendant 10 s ; au retour, une interrogation immédiate.
  - `erreur_puis_retour` : `fetch` rejette, puis réussit → `erreur` passe de « Serveur injoignable » à `null`, et l'abonné est appelé les deux fois.
- [ ] **Step 2 : lancer** `npm test` → FAIL.
- [ ] **Step 3 : écrire les trois fichiers.**
- [ ] **Step 4 : lancer** `npm test` → PASS.
- [ ] **Step 5 : commit** `feat(app): client HTTP du serveur et magasin interrogé toutes les 3 s`

### Task 6 : logique de campagne et formes réduites

**Files :**
- Create : `app/src/domaine/dates.ts`, `app/src/domaine/fronts.ts`, `app/src/domaine/reduits.ts`.
- Test : `app/src/domaine/*.test.ts`.

**Interfaces :**
- Consumes : `types.ts` (tâche 5).
- Produces :
  - `dates.ts` :
    - `DATE_MIN = "2019-04-01"`, `DATE_MAX = "2020-04-30"` ;
    - `borner(d: string): string` ;
    - `ajouterJours(d: string, n: number): string` ;
    - `joursEntre(a: string, b: string): number` ;
    - `dateLongue(d: string): string` (« 24 avril 2019 ») ;
    - `moisOuDate(p: string): string` : « avril 2019 » pour `AAAA-MM`, « 24 avril 2019 » pour une date complète, « à placer » si vide.
  - `fronts.ts` :
    - `ACTES` (Global Constraints) et `acteDe(date: string): { numero: string; titre: string }` ;
    - `enRetard(f: Front, p: Presage, date: string): boolean`, règle de `isLate` : un mois seul compte jusqu'au dernier jour de ce mois ; jamais en retard si le présage est fait ou bloqué, s'il n'a pas de date prévue, ou si le front est `resolu` ou `perdu` ;
    - `aDeclencher(c: Campagne): Array<{ id; front; presage; index }>` : les présages en retard, triés par `prevu` ;
    - `prochainPresage(c: Campagne)`, règle de `renderNow` : seulement un `prevu` complet, après `date_jeu`, ni fait ni bloqué, sur un front ni résolu ni perdu ;
    - `positionFrise(d: string): number | null`, règle de `pos` : un pourcentage borné entre 0 et 100, sur 13 mois à partir d'avril 2019, avec le jour 15 pour un mois seul ;
    - `frontsTries(c)`, par `ordre`.
  - `reduits.ts` : `type Donnees = { c: Campagne | null; u: Unites | null; k: Carte | null }`, `ResumePlan = { lignes: string[]; chiffres: string }`, et **une fonction par plan** : `resumeFronts`, `resumeDecisions`, `resumeFactions`, `resumeReserve`, `resumeCarte` et `resumeVault`, chacune `(d: Donnees) => ResumePlan`. Il n'y a pas de table fermée des plans : chaque plan de `plans.ts` (tâche 7) désigne sa propre fonction de résumé. Contenu de chaque forme réduite :
    - Fronts : prochain présage (code du front, date, texte coupé à 80 caractères) ; « N actifs · N présages tombés · N en retard ».
    - Décisions : date et titre de la décision la plus récente (tri par `date`, puis par `cree`) ; « N décisions · + pour en noter une ».
    - Factions : les noms dont la `tendance` est `avancee`, puis ceux dont elle est `offensive` ; « N directions ».
    - Réserve : unités disponibles et engagées, avec le **statut effectif** (une unité `engage` ou `blesse` dont `retour` est antérieur ou égal à `date_jeu` compte comme disponible) ; « N unités · N nuits de crise » (une nuit par document de `crises`).
    - Carte : « N lieux révélés sur M » (`pj === true`).
    - Vault : « Recherche au plan 4 ».

    Avec des données `null`, chaque ligne vaut « En attente du serveur ».

- [ ] **Step 1 : tests**, sur des fronts inventés (« Front d'essai A »…) :
  - `acte_de` : `"2019-04-15"` → I ; `"2019-07-01"` → II ; `"2020-04-30"` → IV.
  - `retard_mois_seul` : `prevu: "2019-05"` → non en retard au `"2019-05-31"`, en retard au `"2019-06-01"`.
  - `retard_exclusions` : `fait`, `bloque`, `prevu` vide, front `resolu` et front `perdu` → `false`.
  - `prochain_ignore_mois_seul_et_passe` : présages `"2019-05"`, `"2019-04-10"` et `"2019-04-24"`, à la date `"2019-04-20"` → c'est `"2019-04-24"`.
  - `position_frise` : `"2019-04-01"` → 0 ; `"2020-05-01"` → 100 ; `"2019-10"` → `(6 + 14/31) / 13 × 100`, à 0,01 près.
  - `borner` : `"2018-01-01"` → `DATE_MIN` ; `ajouterJours("2019-04-30", 1)` → `"2019-05-01"`.
  - `reserve_statut_effectif` : une unité `engage` avec `retour: "2019-04-20"` et `date_jeu: "2019-04-20"` compte parmi les disponibles.
  - `reduits_null` : `resumeFronts({ c: null, u: null, k: null }).lignes[0] === "En attente du serveur"`.
- [ ] **Step 2 : lancer** `npm test` → FAIL.
- [ ] **Step 3 : écrire les trois modules.** Les calculs de dates se font sur des chaînes ISO et en UTC (`Date.UTC`), pour éviter les décalages d'heure d'été.
- [ ] **Step 4 : lancer** `npm test` → PASS.
- [ ] **Step 5 : commit** `feat(app): logique des fronts et formes réduites des plans`

### Task 7 : orbite, thème et voyant d'état

**Files :**
- Create :
  - `app/src/orbite/disposition.ts` et `app/src/orbite/orbite.ts` ;
  - `app/src/plans.ts` (configuration des plans) ;
  - `app/src/voyant.ts` ;
  - `app/src/theme.css` ;
  - `app/src/centre.ts` (date et acte au centre).
- Modify : `app/src/main.ts`.
- Test : `app/src/orbite/disposition.test.ts`, `app/src/orbite/orbite.test.ts`, `app/src/voyant.test.ts`.

**Interfaces :**
- Consumes :
  - `Magasin` (tâche 5) ;
  - `resumes` et `acteDe` (tâche 6) ;
  - les commandes `etat_serveur` et `etat_foundry`, et l'événement `etat-serveur` (tâche 4), appelés par `@tauri-apps/api`. `invoke` et `listen` sont injectés en paramètre pour les tests.
- Produces :
  - `disposition.ts` :
    - `type Rect = { x; y; l; h }` ;
    - `dispositionAccueil(n: number, L: number, H: number): Rect[]` : cartes de 250 × 135 sur une ellipse, la première en haut, dans le sens horaire, avec les rayons `min(L/2 − 135, 420)` et `min(H/2 − 77, 250)` ;
    - `dispositionOuverte(n: number, actif: number, L: number, H: number): Rect[]` : la largeur des bords vaut `clamp(180, L × 0,17, 260)` et l'écart 12. Les trois premiers plans inactifs vont à gauche, les autres à droite, chaque carte haute d'au plus 170 ; le plan actif remplit le centre, à partir de y = 34.

    Ces valeurs viennent du prototype. **Aucune des deux fonctions ne suppose 6 plans** : tout se calcule à partir de `n` (choix de Claude, à la demande du MJ).
    - Accueil : au-delà de 8 plans, les cartes rétrécissent dans la proportion `8/n`, sans descendre sous 150 × 90.
    - Ouvert : les `k = n − 1` plans inactifs se répartissent `ceil(k/2)` à gauche et le reste à droite. Avec 6 plans, cela fait 3 à gauche et 2 à droite, comme le prototype. Les hauteurs se partagent la colonne (au plus 170 chacune, au moins 60).
  - `plans.ts` : `interface Plan { id: string; titre: string; resume: (d: Donnees) => ResumePlan; ouvrir?: (zone: HTMLElement, m: Magasin) => () => void; arrive?: string }`. **Ajouter un plan revient à ajouter une entrée à `PLANS`** : l'orbite, la disposition, le clavier et le centre n'en connaissent ni le nombre ni les identifiants. `PLANS` suit l'ordre Fronts, Décisions, Factions, Réserve, Carte, Vault. `ouvrir` renvoie une fonction de nettoyage. Ici, Fronts et Décisions reçoivent provisoirement un `ouvrir` vide, rempli aux tâches 8 et 9 ; les autres portent `arrive: "plan 3"`, ou `"plan 4"` pour Vault.
  - `orbite.ts` : `class Orbite { constructor(racine, plans: Plan[], magasin); ouvrir(id: string): void; accueil(): void; actif: string | null }`.
    - Clavier : les touches `1` à `9` ouvrent les neuf premiers plans de la liste (au-delà, Tab et clic), `Échap` ramène à l'accueil, `Tab` suit l'ordre des plans (chaque carte a `tabindex=0`, `role="button"` et `aria-label`), `Entrée` ouvre la carte qui a le focus.
    - `n` ouvre le plan `decisions` s'il est dans la liste et met le focus dans le champ de saisie.
    - Aucun raccourci ne réagit quand le focus est dans un `input`, un `textarea` ou un `select`. Seul `Échap` y réagit, et il ôte le focus du champ.
    - Transition CSS de 0,5 s sur `left`, `top`, `width` et `height`, coupée sous `prefers-reduced-motion`.
  - `voyant.ts` : `class Voyant`. Il affiche, en mots et avec une pastille :
    - le serveur : « en ligne », « démarrage », « port 30010 occupé », « Python introuvable », « données illisibles » ou « en panne », avec un bouton « Relancer » pour ces trois derniers états et le message dans un `title` ;
    - Foundry, sondé toutes les 10 s ;
    - « synchro il y a N s », d'après `derniereSynchro`.
  - `theme.css` : jetons `--fond`, `--panneau`, `--liseré`, `--texte`, `--texte-doux`, `--accent`, `--alerte` (retard), `--declenche`, `--ok`, `--police-titre`, `--police-mono`, `--taille-base` et `--lueur`.
    - Valeurs `arcanique` : or `#d4af37` et violet `#8a5cf6` sur `#0b0d16` ; titres en `"IM Fell English SC", Georgia, serif` (police système de repli, l'embarquement attend le plan 4).
    - Valeurs `holographique` : cyan `#38e1ff` sur `#05090d`.
    - Panneaux aux coins coupés (`clip-path`) et liseré lumineux. Le décor reste hors du texte.

- [ ] **Step 1 : tests**
  - `accueil_six_plans` : `dispositionAccueil(6, 1400, 900)` → 6 rectangles de 250 × 135 ; le premier est centré en x (`x + 125 === 700`) et au-dessus du centre ; aucun ne dépasse la fenêtre.
  - `ouverte_bords` : `dispositionOuverte(6, 1, 1400, 900)` → le rectangle 1 commence à `x = 238 + 24` ; trois inactifs ont `x === 0`, deux ont `x === 1400 − 238`.
  - `sept_plans` : `dispositionOuverte(7, 0, 1400, 900)` → 3 à gauche, 3 à droite.
  - `douze_plans` : `dispositionAccueil(12, 1400, 900)` → 12 rectangles dans la fenêtre, de taille `250 × 8/12` par `135 × 8/12` ; `dispositionOuverte(12, 5, 1400, 900)` → 6 à gauche, 5 à droite, aucun ne dépasse la hauteur.
  - `orbite_huit_plans` : une `Orbite` montée avec 8 plans factices affiche 8 cartes, et la touche « 8 » ouvre le huitième.
  - `clavier` : sur une `Orbite` montée dans jsdom, la touche « 2 » donne `actif === "decisions"`, puis `Échap` donne `actif === null`.
  - `pas_de_raccourci_dans_un_champ` : avec le focus dans un `input`, la touche « 3 » ne change pas `actif`.
  - `plan_a_venir` : ouvrir « reserve » affiche « Ce plan arrive au plan 3 ».
  - `voyant_mots` : l'état `{etat:"port_occupe"}` affiche « port 30010 occupé » et un bouton « Relancer » ; l'état `{etat:"en_ligne",lance_par_nous:false}` affiche « en ligne » sans bouton.
- [ ] **Step 2 : lancer** `npm test` → FAIL.
- [ ] **Step 3 : écrire les modules et brancher `main.ts`.** Le centre de l'accueil montre la date en jeu en toutes lettres et « Acte II · Tenir la ligne ».
- [ ] **Step 4 : vérifier**
  - `npm test` → PASS ;
  - dans `npm run tauri dev`, les formes réduites des six plans montrent les vraies données (17 fronts, 39 lieux révélés sur 65) ;
  - le serveur coupé (processus tué) : le voyant passe à « démarrage », puis à « en ligne ».
- [ ] **Step 5 : commit** `feat(app): navigation en orbite, thèmes et voyant d'état`

### Task 8 : plan Fronts ouvert

**Files :**
- Create : `app/src/plans/fronts.ts` et `app/src/plans/fronts.css`.
- Modify : `app/src/plans.ts` (`ouvrir` de Fronts).
- Test : `app/src/plans/fronts.test.ts`.

**Interfaces :**
- Consumes :
  - `Magasin`, `ecrireDocument` et `ecrireEtat` (tâche 5) ;
  - `fronts.ts` et `dates.ts` (tâche 6).
- Produces : `ouvrirFronts(zone: HTMLElement, m: Magasin, api = defautApi): () => void`. Le paramètre `api` est injecté pour les tests.

**Contenu, de haut en bas, sans long défilement : le détail s'ouvre sur place.**

1. **Bandeau de date en jeu**, avec les boutons `−1 jour`, `+1 jour` et `+1 semaine`, un champ date précise et l'acte en cours. Chaque changement appelle `ecrireEtat({ date_jeu: borner(d) })`.
2. **« Maintenant », en trois blocs :**
   - le dernier événement (`dernier`) ;
   - « À déclencher maintenant » : les 5 premiers présages de `aDeclencher`, suivis de « et N autre(s) » ;
   - « Prochain présage si rien n'est fait », avec « dans N jour(s) ».

   Un clic sur un front ouvre son détail.
3. **Frise d'avril 2019 à avril 2020** : une ligne par front, regroupés par groupe (Urgent, Stratégique, De fond, Joker), avec les repères des actes II à IV. Les présages sont des boutons numérotés, placés par `positionFrise`. Leurs classes et leur `aria-label` disent « déclenché », « bloqué » ou « en retard ». Les décisions sont des losanges sur la ligne du haut. Chaque front porte une horloge SVG à N segments (déclenché, bloqué, en retard, à venir) et « n/N ».
4. **Détail du front choisi, ouvert sous sa ligne :**
   - un sélecteur de statut (Actif, Sous contrôle, Résolu, Perdu) ;
   - la liste des présages, avec les boutons « Déclencher » ou « Annuler », et « Bloquer » ou « Débloquer » ;
   - « Si rien n'est fait : présage N… » ;
   - les missions, les voies et l'échec, en texte.

**Écritures :** comme dans `toggle` et `block`, chaque écriture part de la copie du front dans le magasin.
- *Déclencher ou annuler* : bascule `fait`, et `date` prend `date_jeu` (déclenché) ou `""` (annulé). Un présage bloqué refuse avec le message « Ce présage est bloqué : débloque-le d'abord. »
- *Bloquer ou débloquer* : bascule `bloque`, `fait` devient `false`, et `date` prend `date_jeu` ou `""`.
- Après chaque écriture réussie, `ecrireEtat({ dernier: { front: id, texte, date: date_jeu } })` enregistre l'événement. Les textes sont « Présage déclenché : … », « Présage annulé : … », « Présage bloqué par les PJ : … », « Présage débloqué : … » et « Statut : Résolu ».
- Une erreur s'affiche dans une zone `role="alert"`, avec le message du serveur.

- [ ] **Step 1 : tests** (jsdom, `api` simulée, campagne inventée de deux fronts) :
  - `declencher_envoie_front_complet` : un clic sur « Déclencher » du présage 0 → `ecrireDocument("fronts", "fa", …)`, où `presages[0]` vaut `fait: true` et `date: date_jeu`, les autres champs restant identiques. Ensuite `ecrireEtat`, avec `dernier.texte` qui commence par « Présage déclenché : ».
  - `bloque_refuse_declencher` : présage bloqué → aucun appel, et le message apparaît.
  - `retard_en_mots` : à la date `"2019-06-01"`, un présage `prevu: "2019-05"` non fait → son bouton a un `aria-label` qui contient « en retard ».
  - `date_plus_semaine` : avec `date_jeu: "2020-04-28"`, « +1 semaine » → `ecrireEtat({ date_jeu: "2020-04-30" })`.
  - `erreur_affichee` : `ecrireDocument` rejette `ErreurServeur(400, "statut : …")` → le texte se trouve dans `[role=alert]`.
  - `nettoyage` : la fonction rendue désabonne la zone du magasin (plus de rendu après l'appel).
- [ ] **Step 2 : lancer** `npm test` → FAIL.
- [ ] **Step 3 : écrire le plan.** Le rendu complet se refait à chaque notification du magasin. Le front ouvert et la position de défilement de la zone sont gardés d'un rendu à l'autre.
- [ ] **Step 4 : vérifier**
  - `npm test` → PASS ;
  - dans l'application, déclencher puis annuler un présage d'un vrai front : la frise, l'horloge et « Dernier événement » suivent, et Foundry ne change pas (il ne lit que les unités et la carte).
- [ ] **Step 5 : commit** `feat(app): plan Fronts (frise, horloges, présages, date en jeu)`

### Task 9 : plan Décisions ouvert

**Files :**
- Create : `app/src/plans/decisions.ts` et `app/src/plans/decisions.css`.
- Modify : `app/src/plans.ts` (`ouvrir` de Décisions).
- Test : `app/src/plans/decisions.test.ts`.

**Interfaces :**
- Consumes :
  - `Magasin`, `creerDecision`, `ecrireDocument`, `supprimerDocument` et `ecrireEtat` (tâche 5) ;
  - `dateLongue` et `frontsTries` (tâche 6).
- Produces :
  - `ouvrirDecisions(zone, m, api = defautApi): () => void` ;
  - l'élément `#saisie-decision`, que l'orbite cible avec la touche `n` (tâche 7).

**Contenu :**
1. **Saisie en une ligne** `#saisie-decision`, avec le texte indicatif « Le Conseil décide que… (Entrée pour enregistrer, au JJ mois AAAA) ». Une rangée de puces de fronts à cocher (code, avec le titre au survol) est repliée sous « Fronts liés ». Un champ « détail » facultatif s'ouvre par « + détail ».
   - `Entrée` envoie `creerDecision({ date: date_jeu, titre, detail, fronts })` (`analyse` est laissé de côté).
   - En cas de succès : le champ se vide, puis `ecrireEtat({ dernier: { front: fronts[0] ?? "", texte: "Décision du Conseil : " + titre, date: date_jeu } })`.
   - En cas d'échec : le texte reste dans le champ, et le message s'affiche dans `[role=alert]`.
2. **Recherche** sur `titre`, `detail` et `analyse`, sans tenir compte des accents ni de la casse, et **filtre par front** (liste déroulante).
3. **Liste** regroupée par date en jeu, de la plus récente à la plus ancienne, puis par `cree`. Chaque ligne affiche le titre et les puces de fronts, plus la puce « Analyse » s'il y en a une. Elle se déplie sur place pour montrer le détail, l'analyse et la date de modification, avec les boutons « Modifier » et « Supprimer ». La suppression demande une confirmation sur place, avec le bouton « Confirmer la suppression ».
4. **« Modifier »** remplit un formulaire sur place : date, titre, détail et fronts. L'envoi part par `ecrireDocument("decisions", id, { ...doc, modifie: new Date().toISOString() })`. L'`analyse` et la date `cree` d'origine sont conservées.

**Rendu :** une notification du magasin pendant la frappe ne touche ni le champ de saisie ni le formulaire de modification. Seules la liste et les compteurs sont refaits.

- [ ] **Step 1 : tests**
  - `entree_cree_decision` : la frappe de « Essai de décision » suivie d'`Entrée` donne `creerDecision({ date: "2019-04-20", titre: "Essai de décision", detail: "", fronts: [] })`, puis un champ vide.
  - `echec_garde_le_texte` : `creerDecision` rejette `ErreurServeur(0, "Serveur injoignable")` → le champ contient toujours « Essai de décision », et `[role=alert]` contient « Serveur injoignable ».
  - `titre_vide_refuse` : `Entrée` sur un champ vide → aucun appel, et le message « Écris la décision avant d'enregistrer. »
  - `frappe_preservee` : avec la saisie en cours (« Essai en cours » et le focus dans le champ), le magasin notifie une nouvelle version qui contient une décision de plus → le champ vaut toujours « Essai en cours », `document.activeElement` est toujours le champ, et la liste compte une ligne de plus.
  - `recherche_sans_accents` : la recherche « deleguee » trouve le titre « Mission déléguée ».
  - `modifier_conserve_analyse` : modifier le titre d'une décision qui porte une `analyse` → l'objet envoyé garde la même `analyse` et la même `cree`, avec un nouveau `modifie`.
  - `supprimer_confirme` : un premier clic sur « Supprimer » ne fait aucun appel ; « Confirmer la suppression » donne ensuite `supprimerDocument("decisions", id)`.
- [ ] **Step 2 : lancer** `npm test` → FAIL.
- [ ] **Step 3 : écrire le plan.**
- [ ] **Step 4 : vérifier**
  - `npm test` → PASS ;
  - dans l'application, depuis l'accueil, `n`, une frappe puis `Entrée` : la décision apparaît dans le plan, dans la forme réduite et en losange sur la frise des Fronts ;
  - une décision ajoutée par Claude (outil MCP `ajouter_decision`) apparaît en moins de 3 s.
- [ ] **Step 5 : commit** `feat(app): plan Décisions (saisie rapide, recherche, filtre, modification)`

### Task 10 : construction, vérification de bout en bout et vault

**Files :**
- Modify : `README.md` (section « Application » : construire l'installateur, emplacement du `.exe`).
- Vault : `Projets/Dev/Campaign Console/Visite guidée - plan 2.md`, `Accueil Campaign Console.md` (journal) et `.milestone/timeline.json`.

- [ ] **Step 1 : construire** avec `cd app && npm run tauri build`. Attendu : un installateur NSIS dans `app/src-tauri/target/release/bundle/nsis/`, qui contient `server/control_room_server.py`, `campagne.py`, `validation.py` et `verrou.py`, sans les tests.
- [ ] **Step 2 : faire la vérification de bout en bout** sur l'application installée, et noter le résultat de chaque ligne en ✅ ou ❌ dans la visite guidée :
  - double-clic, avec le serveur arrêté : il démarre et le voyant passe à « en ligne » en moins de 5 s ;
  - avec le serveur lancé par `start-server.cmd` : il n'est pas relancé, et il survit à la fermeture de l'application ;
  - processus `python` tué pendant que l'application tourne : relance, puis voyant « en ligne » ;
  - touches 1 à 6 (un par plan), Échap et Tab ; `n` puis une décision ; un présage déclenché puis annulé ;
  - Foundry ouvert : voyant Foundry « en ligne », et l'hologramme montre toujours les 39 lieux révélés ;
  - Windows en mode « réduire les animations » : aucune transition.
- [ ] **Step 3 : lancer les trois suites de tests** (Global Constraints). Attendu : toutes au vert, Python toujours à 115.
- [ ] **Step 4 : mettre à jour la vault**
  - visite guidée pour le MJ, en langage simple : où vit chaque partie (gardien, magasin, orbite, plans), et comment une décision va du clavier au fichier `data.json` ;
  - ligne de journal ;
  - étapes du jalon.
- [ ] **Step 5 : commit** `docs: application construite et vérifiée, README à jour`
