# Onglet Unités (ancien onglet Réserve) : plan de travail

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Refaire l'onglet Réserve en onglet « Unités » : une ligne par unité qui se déplie au clic, un suivi de mission (difficulté, objectif, jets calculés depuis les faces des dés) stocké côté serveur, et la liste des membres lue dans le plan Forces.

**Architecture:**
- **Côté serveur.** Le suivi des missions vit dans un bloc `missions` du fichier de données, indexé par identifiant d'unité. Un module pur, `server/missions.py`, porte ses opérations. Le magasin les expose par des routes `/missions/...` et par des outils MCP. `/unites`, la route que lit Foundry, ne change pas et n'en contient rien.
- **Côté application.** Elle lit `/missions` en plus de ses trois lectures actuelles. Les calculs (faces → réussites, total, membres d'une unité) vont dans le domaine. Le plan `plans/reserve.ts` est réécrit en trois blocs : ligne, mission, membres.
- **Navigation.** Une petite interface de navigation, passée par l'orbite aux plans, permet à « Ouvrir dans Forces » d'ouvrir le plan Forces sur une cabale ou une force.

**Tech Stack:** Python 3 (stdlib, unittest), TypeScript, Vite, Vitest (jsdom), Tauri 2. Rendu en chaînes HTML échappées avec `esc`.

**Spec:** `docs/superpowers/specs/2026-12-06-onglet-unites-design.md`

**Branche :** `plan-14/unites`, à partir de `main`.

**Hors de ce plan :** l'onglet « missions en cours » du module Foundry (spec 3.7). Il fera l'objet d'un plan séparé, dans le dépôt du module, une fois celui-ci fusionné, en suivant le skill `foundry-v14-system`. Ce module affichera toutes les unités engagées avec leur champ `mission`, que `/unites` envoie déjà : ce plan-ci n'ajoute rien pour lui. Si le module calcule lui-même un statut à partir de la date de retour, son plan devra appliquer la spec 3.5.5 (une unité reste engagée tant qu'une mission est suivie). Il lui faudra alors savoir quelles unités ont un suivi, par exemple avec une route publique qui ne renvoie que leurs identifiants. C'est à décider dans ce plan-là.

## Global Constraints

- Titre de l'onglet : « Unités ». Les identifiants internes restent (`reserve.ts`, `ouvrirReserve`, id de plan `reserve`, routes `/unites`).
- Le suivi n'apparaît jamais dans `GET /unites` ni dans `GET /campagne` (routes lues par Foundry). Aucune route lue par Foundry n'en expose quoi que ce soit.
- Calcul d'un dé contre une difficulté `d` : 1 → −1 ; 10 → +2 ; face ≥ `d` → +1 ; sinon 0. Le jet vaut la somme et peut être négatif.
- Bornes : `difficulte` entier de 2 à 10 ; `objectif` de 1 à 99 ; faces de 0 à 30 dés, entiers de 1 à 10 ; `reussites` entier de −30 à 60 ; `titre` de 1 à 300 caractères ; `par` de 40 caractères au plus ; `note` de 200 au plus ; 300 jets au plus par mission. Historique sans limite.
- La valeur enregistrée est celle du champ « Réussites » au moment du clic. Le calcul ne fait que préremplir ce champ.
- Changer la difficulté ne recalcule aucun jet déjà noté.
- Aucune action ne clôt une mission ni ne change un statut toute seule. Seul « Terminer la mission » archive le suivi, et il ne touche pas au statut.
- Tant qu'une mission est suivie, une unité engagée ou blessée garde ce statut même après sa date de retour.
- Tout texte venu du serveur passe par `esc`, attributs `data-*` compris.
- Tests : `PYTHONUTF8=1 python -m unittest discover -s server/tests -v`, `npm --prefix app test`, `npm --prefix app run build` (typage).
- Essai à l'écran : jamais sur le port 30010 (vraies données). Serveur d'essai sur 30011 avec une copie de `data.json`. `BASE` d'`app/src/api.ts` est rétabli avant tout commit.

## Review Focus

1. **Le serveur se met à jour pendant qu'on tape un jet** (interrogation toutes les 3 s, ou écriture depuis Claude) : les champs de la ligne de saisie gardent ce qui est tapé et le focus. *(Test : tâche 8, `la saisie d'un jet survit à un rafraîchissement`.)*
2. **Faces illisibles** (« 6 11 », « abc », 31 dés) : rien n'est envoyé et un message dit pourquoi. Le serveur refuse aussi. *(Tests : tâche 1, `test_jet_faces_invalides` ; tâche 3, `facesDepuisTexte refuse…` ; tâche 8, `faces illisibles : rien n'est envoyé`.)*
3. **Faces et réussites vides** : refus avec « Indique les dés ou le nombre de réussites ». Un 0 tapé à la main reste un jet valable. *(Test : tâche 8.)*
4. **Unité supprimée alors qu'elle a un suivi** : le suivi et l'historique disparaissent. Une unité recréée sous le même identifiant n'en hérite pas. *(Test : tâche 2, `test_supprimer_unite_supprime_son_suivi`.)*
5. **Unité remise disponible sans terminer la mission** : le bloc mission reste affiché avec ses jets. La règle normale de retour s'applique, puisque le statut stocké n'est plus engagé. *(Tests : tâche 3, `statutEffectif` ; tâche 8, `mission gardée après remise à disponible`.)*

---

### Task 1: Domaine serveur des missions

**Files:**
- Create: `server/missions.py`
- Test: `server/tests/test_missions.py`

**Interfaces:**
- Consumes: `texte`, `entier`, `champs_connus` de `validation.py` ; `valider_date_jeu` de `campagne.py`.
- Produces (chaque opération vérifie tout avant de modifier `d`, et lève `ValueError` avec un message en français qui nomme le champ) :
  ```python
  MAX_JETS = 300
  def reussites(des: list[int], difficulte: int) -> int          # règle des Global Constraints
  def demarrer(d: dict, uid: str, champs: dict) -> None          # champs {titre, difficulte, objectif}; debut = d["date_jeu"]
  def regler(d: dict, uid: str, champs: dict) -> None            # sous-ensemble de {titre, difficulte, objectif}
  def ajouter_jet(d: dict, uid: str, champs: dict) -> str        # {date?, par?, des?, reussites, note?} -> "j-xxxxxx"
  def modifier_jet(d: dict, uid: str, jid: str, champs: dict) -> None   # mêmes champs, tous facultatifs
  def supprimer_jet(d: dict, uid: str, jid: str) -> None
  def terminer(d: dict, uid: str) -> None                        # en_cours -> historique (+ fin = date_jeu, total)
  def oublier(d: dict, uid: str) -> None                         # retire d["missions"][uid] s'il existe
  def resume_pour_mcp(d: dict) -> dict                           # uid -> {"en_cours": ..., "historique": [{titre, total, objectif, fin}]}
  ```
  Forme stockée : `d["missions"][uid] = {"en_cours": {"titre", "difficulte", "objectif", "debut", "jets": [{"id", "date", "par", "des", "reussites", "note"}]} | None, "historique": [{...mêmes champs, "fin", "total"}]}`.

- [ ] **Step 1: Write the failing tests** (`unittest`, données construites à la main : `{"date_jeu": "2019-04-24", "unites": {"r-mercure": {"nom": "Rédempteurs de Mercure", "statut": "engage", "ordre": 1}}}`)
  - `test_reussites` : `reussites([6], 8) == 0` ; `reussites([8], 8) == 1` ; `reussites([10], 8) == 2` ; `reussites([1], 8) == -1` ; `reussites([9, 3, 10, 1], 7) == 2` ; `reussites([], 7) == 0`.
  - `test_demarrer` : `en_cours == {"titre": "Montclar surveillance", "difficulte": 7, "objectif": 12, "debut": "2019-04-24", "jets": []}` et `historique == []`.
  - `test_demarrer_refuse` : unité inconnue (« unité inconnue ») ; mission déjà suivie (« une mission est déjà suivie ») ; difficulté 1 ou 11 ; objectif 0 ; titre vide. Dans chaque cas, `d` est inchangé (`copy.deepcopy` avant et après).
  - `test_ajouter_jet` : renvoie un id qui commence par `j-` ; date par défaut `"2019-04-24"` ; `reussites` enregistré tel quel, même s'il ne correspond pas à `des` (`des=[6]`, `reussites=3` → 3).
  - `test_jet_faces_invalides` : `des=[11]`, `des=[0]`, `des=["6"]`, 31 dés → `ValueError` qui contient « des ». `reussites=61` → `ValueError`.
  - `test_jet_sans_mission` : « aucune mission suivie ».
  - `test_modifier_et_supprimer_jet` : id inconnu → « jet inconnu ».
  - `test_regler_ne_recalcule_pas` : `regler(difficulte=9)` laisse les `reussites` des jets inchangées.
  - `test_terminer` : l'historique gagne `{..., "fin": "2019-04-24", "total": 5}` (jets à 2 et 3) ; `en_cours is None` ; `d["unites"]["r-mercure"]["statut"] == "engage"`.
  - `test_resume_pour_mcp` : l'historique est résumé à `titre`, `total`, `objectif` et `fin`.
- [ ] **Step 2:** `PYTHONUTF8=1 python -m unittest server.tests.test_missions -v` → FAIL (module `missions` absent).
- [ ] **Step 3:** Écrire `server/missions.py` avec les signatures ci-dessus. Ids de jet : comme `_nouvel_id` de `coffre.py`, préfixe `j`. Date d'un jet : `valider_date_jeu`. Si la date est absente, prendre `d["date_jeu"]` ; si celle-ci est vide, refuser avec « date : indique la date du jet ou fixe d'abord la date en jeu ».
- [ ] **Step 4:** `PYTHONUTF8=1 python -m unittest server.tests.test_missions -v` → PASS.
- [ ] **Step 5: Commit** — `git add server/missions.py server/tests/test_missions.py && git commit -m "feat(missions): domaine serveur du suivi de mission"`

### Task 2: Missions dans le magasin, les routes HTTP et les outils MCP

**Files:**
- Modify: `server/control_room_server.py` (`Magasin._lire`, `Magasin.supprimer`, nouvelles méthodes, `do_GET`/`do_POST`/`do_PUT`/`do_DELETE`, `OUTILS`, `traiter_mcp`)
- Test: `server/tests/test_missions.py` (classe `TestMissionsServeur`, sur le modèle de `test_coffre.py` : `Magasin` sur un fichier temporaire, serveur HTTP sur un port libre, `traiter_mcp`)

**Interfaces:**
- Consumes: tâche 1.
- Produces:
  - `Magasin.missions() -> dict` : `{"version": int, "missions": dict}`.
  - `Magasin._operation_missions(op, *args)` : comme `_operation`, mais renvoie `missions()`. Toute écriture fait `d["version"] += 1`.
  - Routes, chacune renvoyant `missions()` (201 pour les créations) :
    `GET /missions` · `POST /missions/<uid>` (démarrer) · `PUT /missions/<uid>` (régler) · `POST /missions/<uid>/jets` · `PUT /missions/<uid>/jets/<jid>` · `DELETE /missions/<uid>/jets/<jid>` · `POST /missions/<uid>/terminer`.
    Corps limité à `TAILLE_DOCUMENT` ; `ValueError` → 400 ; `verifier_id` sur `uid`.
  - MCP : `lister_unites` renvoie en plus `"missions": resume_pour_mcp(d)`. Nouveaux outils :
    - `lire_missions {id}` → `d["missions"].get(id)` complet ;
    - `suivre_mission {id, titre?, difficulte?, objectif?}` → démarre si rien n'est suivi, règle sinon. Au démarrage, `difficulte` et `objectif` sont requis ; sans `titre`, on prend le champ `mission` de l'unité, et si lui aussi est vide, l'appel est refusé (« titre : indique le titre de la mission ») ;
    - `noter_jet_mission {id, date?, par?, des?, reussites?, note?}` → si `reussites` est absent, le calcule avec `reussites(des, difficulte)` ; renvoie `{"id": jid, "en_cours": ...}` ;
    - `terminer_mission {id}`.
    Chaque outil a des `annotations` comme les outils existants. Les descriptions disent que rien n'est montré aux joueurs.

- [ ] **Step 1: Write the failing tests**
  - `test_get_missions_vide` : `GET /missions` → `{"version": n, "missions": {}}`.
  - `test_cycle_http` : POST démarrer → 201 ; POST jet → 201 et le jet est présent ; PUT jet ; DELETE jet ; POST terminer → l'historique a un élément.
  - `test_unites_et_campagne_sans_missions` : après un jet, ni `GET /unites` ni `GET /campagne` ne contiennent la clé `missions`, ni le titre « Montclar surveillance ». Le titre est choisi différent du champ `mission` de l'unité.
  - `test_supprimer_unite_supprime_son_suivi` : `DELETE /unites/r-mercure`, puis `PUT /unites/r-mercure {nom: ...}` → `missions()["missions"]` n'a pas de `r-mercure`.
  - `test_version_monte` : chaque écriture de mission augmente `public()["version"]`.
  - `test_mcp_noter_jet_calcule` : `noter_jet_mission {id, des: [9, 3, 10, 1]}` avec difficulté 7 → jet à 2 réussites ; `lister_unites` contient `missions["r-mercure"]["en_cours"]`.
  - Les tests existants qui comparent la liste des `OUTILS` sont mis à jour.
- [ ] **Step 2:** `PYTHONUTF8=1 python -m unittest server.tests.test_missions -v` → FAIL.
- [ ] **Step 3:** Implémenter. `_lire` fait `d.setdefault("missions", {})`. `missions` n'entre **pas** dans `COLLECTIONS`, sinon il partirait dans `campagne()`. `supprimer` appelle `missions.oublier(d, uid)` dans la même écriture. Routes : une méthode `_missions(methode)` du gestionnaire, appelée en tête de `do_GET`, `do_POST`, `do_PUT` et `do_DELETE`, sur le modèle de `_campagne`.
- [ ] **Step 4:** `PYTHONUTF8=1 python -m unittest discover -s server/tests -v` → tout passe.
- [ ] **Step 5: Commit** — `git commit -m "feat(missions): routes /missions et outils MCP du suivi"`

### Task 3: Domaine des missions côté application, et statut effectif

**Files:**
- Modify: `app/src/types.ts` (types ci-dessous)
- Create: `app/src/domaine/missions.ts`
- Modify: `app/src/domaine/reserve.ts` (`statutEffectif`) et ses appelants : `app/src/domaine/reduits.ts`, `app/src/plans/crises.ts`, `app/src/plans/forces.ts`, `app/src/plans/reserve.ts`
- Test: `app/src/domaine/missions.test.ts`, `app/src/domaine/reserve.test.ts`, `app/src/domaine/reduits.test.ts` (ou `domaine.test.ts` selon l'endroit où `resumeReserve` est testé)

**Interfaces:**
- Produces:
  ```ts
  export interface JetMission { id: string; date: string; par: string; des: number[]; reussites: number; note: string }
  export interface MissionSuivie { titre: string; difficulte: number; objectif: number; debut: string; jets: JetMission[] }
  export interface MissionFinie extends MissionSuivie { fin: string; total: number }
  export interface SuiviUnite { en_cours: MissionSuivie | null; historique: MissionFinie[] }
  export interface Missions { version: number; missions: Record<string, SuiviUnite> }
  // domaine/missions.ts
  export function facesDepuisTexte(t: string): number[] | null;   // séparateurs espaces, virgules, points-virgules ; null si un morceau n'est pas un entier de 1 à 10, ou plus de 30 dés
  export function reussitesDe(faces: number[], difficulte: number): number;
  export function total(m: MissionSuivie): number;
  export function objectifAtteint(m: MissionSuivie): boolean;      // total >= objectif
  export function enCours(ms: Missions | null, uid: string): MissionSuivie | null;
  // domaine/reserve.ts
  export function statutEffectif(u: Unite, date: string, suivie: boolean): StatutUnite;   // paramètre OBLIGATOIRE : un appelant oublié ne compile pas
  // domaine/reduits.ts
  export function resumeReserve(d: Donnees): ResumePlan;           // Donnees gagne `ms?: Missions | null`
  ```
  Tous les appelants passent `enCours(m.missions, id) !== null` : `reduits.ts` (`resumeReserve`, qui lit `d.ms`, `null` si absent), `plans/crises.ts` (unités proposées comme disponibles), `plans/forces.ts:106` (libellé de statut de l'unité rattachée), `plans/reserve.ts`.

- [ ] **Step 1: Write the failing tests**
  - `facesDepuisTexte` : `"6"` → `[6]` ; `"9 3,10 ; 1"` → `[9, 3, 10, 1]` ; `""` → `[]` ; `facesDepuisTexte refuse…` `"6 11"`, `"abc"`, `"0"`, `"6.5"`, 31 fois `"6"` → `null`.
  - `reussitesDe` : mêmes cas que `test_reussites` de la tâche 1.
  - `total` et `objectifAtteint` : jets à 2, 3, −1 → total 4 ; objectif 4 → atteint, objectif 5 → non.
  - `statutEffectif` : unité engagée, retour `2019-04-19`, date `2019-04-20` → `"disponible"` sans suivi, `"engage"` avec suivi ; unité blessée → `"blesse"` avec suivi ; unité `"disponible"` avec suivi → `"disponible"`.
  - `resumeReserve` : une unité engagée au retour passé, avec suivi → comptée dans « engagées ».
  - `plans/crises.test.ts` : une unité engagée au retour passé, avec suivi, n'est **pas** proposée parmi les unités disponibles.
  - `plans/forces.test.ts` : la cabale rattachée à une unité engagée au retour passé, avec suivi, affiche « Engagée ».
- [ ] **Step 2:** `npm --prefix app test` → FAIL.
- [ ] **Step 3:** Implémenter. `Magasin.missions` n'existe pas encore : les appelants le lisent par `m.missions ?? null` après la tâche 4. Ajouter dès maintenant le champ `missions: Missions | null = null` à `Magasin`, pour que le typage passe.
- [ ] **Step 4:** `npm --prefix app test` et `npm --prefix app run build` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(unites): calcul des réussites et statut effectif sous mission suivie"`

### Task 4: Lecture et écritures des missions dans l'application

**Files:**
- Modify: `app/src/api.ts`, `app/src/magasin.ts`, `app/src/orbite/orbite.ts` (là où les `Donnees` des résumés sont construites, pour ajouter `ms`)
- Test: `app/src/api.test.ts`, `app/src/magasin.test.ts`

**Interfaces:**
- Consumes: types de la tâche 3.
- Produces:
  ```ts
  export const lireMissions: () => Promise<Missions>;                                   // GET /missions
  export const suivreMission: (uid: string, champs: { titre: string; difficulte: number; objectif: number }) => Promise<Missions>;  // POST /missions/<uid>
  export const reglerMission: (uid: string, champs: Partial<{ titre: string; difficulte: number; objectif: number }>) => Promise<Missions>;
  export const noterJet: (uid: string, jet: Omit<JetMission, "id">) => Promise<Missions>;
  export const modifierJet: (uid: string, jid: string, jet: Partial<Omit<JetMission, "id">>) => Promise<Missions>;
  export const supprimerJet: (uid: string, jid: string) => Promise<Missions>;
  export const terminerMission: (uid: string) => Promise<Missions>;
  // defautApi gagne ces six écritures.
  // Magasin
  missions: Missions | null;
  appliquerMissions(ms: Missions): void;   // même règle que appliquerUnites : jamais de version plus ancienne
  ```
  `interroger()` lit `/missions` en même temps que les trois autres routes et compare aussi `missions?.version` pour décider de prévenir. **Un échec de `/missions` seul** (serveur ancien qui répond 404) ne doit pas faire échouer l'interrogation : `missions` reste `null`, `erreur` n'est pas touchée, et le reste de l'appli marche. `Donnees` (`orbite.ts`, méthode `donnees()`) gagne `ms: this.magasin.missions`.

- [ ] **Step 1: Write the failing tests** — `api.test.ts` : chaque fonction appelle la bonne méthode et le bon chemin (identifiants encodés). `magasin.test.ts` : `interroger` remplit `missions` ; `appliquerMissions` ignore une version plus ancienne et prévient quand la version change ; `serveur sans /missions` (404 sur cette route seule) : `campagne` et `unites` sont remplies, `missions` vaut `null` et `erreur` vaut `null`.
- [ ] **Step 2:** `npm --prefix app test` → FAIL.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** `npm --prefix app test` et `npm --prefix app run build` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(unites): lecture et écritures des missions dans l'application"`

### Task 5: Membres d'une unité

**Files:**
- Create: `app/src/domaine/membres.ts`
- Test: `app/src/domaine/membres.test.ts`

**Interfaces:**
- Consumes: `nomDepuisUnite(nomUnite)` de `domaine/cabales.ts` ; `normaliser(t)` de `domaine/forces.ts` ; `campagne()` de `domaine/essai.ts`.
- Produces:
  ```ts
  export type CibleForces = { cabale: string } | { force: string; sousGroupe: string | null };
  export interface MembresUnite { cible: CibleForces; membres: [string, Occupant][] }   // rang décroissant puis nom ("fr"), sans nom en dernier
  export function membresUnite(c: Campagne, u: Unite): MembresUnite | null;            // null : aucune correspondance
  ```
- **Règle de rapprochement :**
  - unité du groupe « Rédempteurs » : `nomDepuisUnite(u.nom)` donne la cabale ; les membres sont les occupants dont `normaliser(cabale)` est égal ;
  - sinon, `normaliser(u.nom)`, débarrassé d'un préfixe « Maison », est comparé à `normaliser` du nom et des `alias` de chaque force, puis à chaque sous-groupe de chaque force. Le premier égal gagne ; le sous-groupe donne `{ force, sousGroupe }` ;
  - cas particulier : « Hermétiques sans maison » donne la maison « Sans maison » d'Hermès. Il est couvert par la comparaison sur l'alias « Hermétiques » plus « sans maison ». Si le constructeur préfère, une petite table d'exceptions en tête du fichier convient aussi.
  - Une cabale de Rédempteurs sans aucun occupant donne `{ cible, membres: [] }`, pas `null`.

- [ ] **Step 1: Write the failing tests** (campagne d'essai avec les forces `hermes` (alias « Hermétiques », sous-groupes « Bonisagus », « Sans maison »), `choeur` (« Chœur céleste ») et des occupants dont un est de cabale « Mercure » chez Hermès · Bonisagus)
  - « Rédempteurs de Mercure » (groupe Rédempteurs) → `cible {cabale: "Mercure"}`, membres de la cabale ;
  - « Chœur céleste » → `{force: "choeur", sousGroupe: null}`, tous les occupants de `choeur` ;
  - « Maison Bonisagus » → `{force: "hermes", sousGroupe: "Bonisagus"}` ; le membre de Mercure y figure aussi (doublon voulu) ;
  - « Hermétiques sans maison » → `{force: "hermes", sousGroupe: "Sans maison"}` ;
  - « Rédempteurs de Saturne » sans occupant → `membres: []` ;
  - « Les rats de Madame DeFarge » → `null` ;
  - tri : rang décroissant, puis nom, « sans nom » en dernier.
- [ ] **Step 2:** `npm --prefix app test` → FAIL.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** `npm --prefix app test` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(unites): membres d'une unité lus dans Forces"`

### Task 6: Navigation entre plans (« Ouvrir dans Forces »)

**Files:**
- Modify: `app/src/plans.ts` (interface `Plan`), `app/src/orbite/orbite.ts` (`ouvrir`), `app/src/plans/forces.ts` (lecture de la cible)
- Test: `app/src/orbite/orbite.test.ts`, `app/src/plans/forces.test.ts`

**Interfaces:**
- Consumes: `CibleForces` de la tâche 5.
- Produces:
  ```ts
  // plans.ts
  export interface Navigation { aller(id: string, cible?: CibleForces): void; cible?: CibleForces }
  ouvrir?: (zone: HTMLElement, m: Magasin, nav: Navigation) => () => void;
  // orbite.ts
  ouvrir(id: string, cible?: CibleForces): void;   // passe { aller: (i, c) => this.ouvrir(i, c), cible } au plan
  // forces.ts
  ouvrirForces(zone, m, api?, appel?, presse?, cible?: CibleForces)
  ```
  Avec `{cabale}`, Forces s'ouvre sur l'onglet Cabales avec la cabale choisie, ou sur l'onglet Rédempteurs si elle en fait partie. Avec `{force, sousGroupe}`, Forces s'ouvre sur le groupe de la force, avec la force choisie, et sur le sous-groupe s'il est donné. Si la cible est introuvable, l'ouverture se fait normalement, sans erreur.

- [ ] **Step 1: Write the failing tests** — orbite : `ouvrir("forces", {cabale: "Mercure"})` transmet la cible au plan. Forces : la cible `{cabale: "Mercure"}` affiche la vue de Mercure ; `{force: "choeur", sousGroupe: null}` affiche le détail du Chœur céleste ; une cible inconnue ouvre la vue par défaut.
- [ ] **Step 2:** `npm --prefix app test` → FAIL.
- [ ] **Step 3:** Implémenter. Les autres plans ignorent `nav`.
- [ ] **Step 4:** `npm --prefix app test` et `npm --prefix app run build` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(navigation): ouvrir un plan sur une cible, pour Forces"`

### Task 7: Onglet Unités — liste compacte et ligne dépliée

**Files:**
- Modify: `app/src/plans.ts` (titre « Unités »), `app/src/plans/reserve.ts`, `app/src/plans/reserve.css`
- Test: `app/src/plans/reserve.test.ts` (les tests de compteurs et de cartes sont réécrits ; ceux du glisser-déposer, des statuts, du déploiement et du formulaire sont gardés en adaptant les sélecteurs)

**Interfaces:**
- Consumes: tâches 3 et 4 (`enCours`, `total`, `objectifAtteint`, `m.missions`).
- Produces: dans le DOM, `article.uligne[data-uid]` contient `button.tete-ligne[aria-expanded]` (la ligne fermée) puis `div.detail-unite` (rendu seulement si dépliée). Les tâches 8 et 9 ajoutent leurs blocs dans `div.detail-unite`, dans l'ordre : infos, mission, membres, commandes, historique.

Contenu (spec 3.2 à 3.4) :
- **Barre des compteurs** : « **N** disponibles (M mages) · **N** engagées · **N** indisponibles · **N** perdues · **N** à gagner · **N** vides ». Un compteur à zéro est masqué.
- **Rendu** : `vu` et `surMagasin` incluent `m.missions?.version`, sinon un changement de mission ne redessine rien.
- **Ligne fermée**, en colonnes : poignée ⠿, insigne, nom + mission en petit (le titre du suivi s'il y en a un, sinon `u.mission`), statut (avec « → 8 mai » si engagée et « · 7/12 » si une mission est suivie), « N mages », Arété (tronqué, attribut `title`), ronds.
- **Objectif atteint** : classe `objectif-atteint` sur la ligne, avancement « 12/12 ✓ ».
- **Ligne dépliée**, ordre : infos (lieu, retour, résidence, sur la carte + « Rappeler », notes ; seules celles qui ont une valeur), puis commandes (statut, groupe, ← →, déployer à…, Modifier, Supprimer + confirmation) avec le comportement d'aujourd'hui. Mission engagée ou blessée : les champs actuels « Où ils sont engagés » et « Retour » restent dans les infos.
- **Date de retour passée avec suivi** : « Retour prévu le 8 mai 2019, dépassé ». **Sans suivi**, l'info actuelle « Revenue le 19 avril 2019 » est gardée, et son test aussi.
- **Plusieurs lignes peuvent être dépliées** ; l'ensemble `ouvertes: Set<string>` survit aux rendus.
- **Formulaire « + Unité »** : derrière un bouton au-dessus de la liste. « Modifier » l'ouvre comme aujourd'hui.
- **Textes** : message vide « Aucune unité. » ; dernier événement « <nom> : unité supprimée » et « Nouvelle unité : <nom> ».

- [ ] **Step 1: Write the failing tests**
  - `barre des compteurs` : avec 2 disponibles (3 + 2 mages), 1 engagée et 1 vide → texte « 2 disponibles (5 mages) · 1 engagée · 1 vide », sans « perdue ».
  - `ligne fermée` : « Rédempteurs de Mercure », « Engagée → 8 mai », « 5 mages », « Arété 3 ». Aucun `select` dans la zone tant que rien n'est déplié.
  - `clic sur la ligne : dépliée` : `aria-expanded="true"`, la résidence et les commandes sont visibles ; un second clic referme.
  - `deux lignes dépliées survivent à un rendu` : `m.appliquerUnites` avec une version plus haute garde les deux ouvertes.
  - `avancement et objectif atteint` : un suivi à 12/12 donne `objectif-atteint` et « 12/12 ✓ ».
  - `retour dépassé sous suivi` : « Engagée », « dépassé ».
  - Le glisser-déposer garde ses tests actuels, sur la poignée de la ligne fermée.
- [ ] **Step 2:** `npm --prefix app test` → FAIL.
- [ ] **Step 3:** Implémenter. On garde l'architecture du plan : formulaire construit une fois, `creerReport`, focus et défilement préservés.
- [ ] **Step 4:** `npm --prefix app test` et `npm --prefix app run build` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(unites): onglet Unités, une ligne par unité qui se déplie"`

### Task 8: Onglet Unités — bloc mission

**Files:**
- Modify: `app/src/plans/reserve.ts`, `app/src/plans/reserve.css`
- Test: `app/src/plans/reserve.test.ts`

**Interfaces:**
- Consumes: tâche 3 (`facesDepuisTexte`, `reussitesDe`, `total`, `objectifAtteint`), tâche 4 (`suivreMission`, `reglerMission`, `noterJet`, `modifierJet`, `supprimerJet`, `terminerMission`, `m.appliquerMissions`), tâche 7 (`div.detail-unite`).

Contenu (spec 3.5) :
- Le bloc s'affiche si l'unité a un suivi, ou si elle est engagée ou blessée.
- **Sans suivi** : « Suivre cette mission » ouvre trois champs. Titre, prérempli avec `u.mission`. Difficulté, 6 par défaut *(choix du rédacteur du plan)*. Objectif. Puis le bouton « Commencer le suivi ».
- **Avec suivi** : en-tête « Mission : <titre> ». Un ✎ à côté du titre le change en champ texte, écrit par `reglerMission` à la sortie du champ ou sur Entrée. À droite, « Terminer la mission », qui demande confirmation (« Confirmer la fin de la mission ») ; difficulté et objectif dans des champs `number` qui écrivent au `change` ; jauge (`<meter>` ou barre, `max = objectif`) ; « 7 / 12 ».
- **Tableau des jets**, du plus ancien au plus récent : date (`dateCourte` ou équivalent existant), lancé par, faces, réussites (classe `plus` ou `moins`), note, ✎ et ✕. ✕ demande confirmation, comme la suppression d'une unité. ✎ remplit la ligne de saisie avec le jet, et « Noter le jet » devient « Enregistrer le jet », avec un bouton « Annuler ».
- **Ligne de saisie** : date (`input type=date`, préremplie avec la date en jeu), « Lancé par », « Dés », « Réussites » (`number`), « Note », bouton « Noter le jet ».
  - À chaque frappe dans « Dés », si `facesDepuisTexte` réussit et n'est pas vide, « Réussites » reçoit `reussitesDe(faces, difficulte)`.
  - À l'envoi : faces illisibles → message « Dés : des entiers de 1 à 10, 30 au plus », rien n'est envoyé. Faces vides et réussites vides → « Indique les dés ou le nombre de réussites », rien n'est envoyé.
  - Après un envoi réussi, la ligne de saisie est vidée, sauf la date et « Lancé par ».
- Les saisies de la ligne, et celles de l'édition d'un jet, sont gardées dans `saisies`, comme `mission:<id>` aujourd'hui, pour survivre aux rendus. Cela vaut **tous les champs, `date` et `number` compris** : `saisieEnCours()` ne retient que les champs texte et les zones de texte. Il faut l'étendre aux champs de la ligne de saisie, ou restaurer leurs valeurs depuis `saisies` après chaque rendu.
- **Historique** (replié, `<details>`) : une ligne par mission finie, « <titre> — <total>/<objectif> — terminée le <fin> », et son tableau de jets en lecture seule.

- [ ] **Step 1: Write the failing tests** (api simulée qui renvoie un `Missions` construit à la main)
  - `suivre une mission` : clic « Suivre cette mission », titre prérempli avec `u.mission`, objectif 12 → `suivreMission("r-mercure", {titre, difficulte: 6, objectif: 12})`.
  - `taper 6 en difficulté 8 donne 0` : le champ « Réussites » vaut `"0"` ; `"9 10"` → `"3"`.
  - `noter un jet` : `noterJet` reçoit `{date: "2019-04-24", par: "Will", des: [9, 10], reussites: 3, note: ""}`.
  - `le résultat corrigé à la main est envoyé` : faces `"6"`, réussites remplacées par `2` → `reussites: 2`.
  - `faces illisibles : rien n'est envoyé` : `"6 11"` → message, `noterJet` non appelé.
  - `ni dés ni réussites : refus` ; `réussites 0 seules : envoyé` avec `des: []`.
  - `la saisie d'un jet survit à un rafraîchissement` : on tape dans « Lancé par » et « Dés », puis `m.appliquerMissions` avec une version plus haute. Les valeurs et le focus restent.
  - `terminer la mission demande confirmation` : un premier clic n'appelle rien, la confirmation appelle `terminerMission`.
  - `mission gardée après remise à disponible` : unité `disponible` avec suivi → bloc et jets visibles.
  - `historique replié` : une mission finie affiche « Montclar surveillance — 12/12 — terminée le ».
  - `supprimer un jet demande confirmation`, `modifier un jet` → `modifierJet(uid, jid, {...})`.
  - `changer le titre` : ✎, nouveau titre, Entrée → `reglerMission(uid, {titre})`. `modifierUnite` n'est pas appelé (le champ `mission` de l'unité ne bouge pas).
  - `changer la difficulté ne touche pas aux jets` : `reglerMission(uid, {difficulte: 9})` seulement.
- [ ] **Step 2:** `npm --prefix app test` → FAIL.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** `npm --prefix app test` et `npm --prefix app run build` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(unites): suivi de mission et jets dans l'onglet Unités"`

### Task 9: Onglet Unités — bloc membres et passage à Forces

**Files:**
- Modify: `app/src/plans/reserve.ts`, `app/src/plans/reserve.css`, `app/src/plans.ts` (passer `nav` à `ouvrirReserve`)
- Test: `app/src/plans/reserve.test.ts`

**Interfaces:**
- Consumes: tâche 5 (`membresUnite`), tâche 6 (`Navigation`), `nomRang` de `domaine/forces.ts`.
- Produces: `ouvrirReserve(zone, m, api?, sous?, nav?: Navigation)`.

Contenu (spec 3.6) :
- **Bouton** « Membres (n) » dans la ligne dépliée, sauf si `membresUnite` renvoie `null`. Il déplie une liste, repliée par défaut. L'état déplié est gardé par unité.
- **Chaque membre** : nom ou « sans nom » (en doux), rôle en étiquette, « Force · Maison » (sans la maison si elle est vide), `nomRang(force, rang)`, et, si `note` n'est pas vide, un lien « fiche ↗ ». Il appelle `nav.aller("forces", cible)`, et la fiche s'ouvre ensuite dans Forces comme d'habitude. *(Choix du rédacteur du plan : ouvrir la note de la vault demande toute la machinerie de lecture de Forces, qu'on ne recopie pas ici.)*
- **Lien** « Ouvrir dans Forces » → `nav.aller("forces", cible)`.
- Si `m.campagne` n'est pas encore chargée, pas de bouton Membres.

- [ ] **Step 1: Write the failing tests**
  - `membres de Mercure` : « Membres (5) », puis après clic « Orenzio Frazzini », « Meneur », « Ordre d'Hermès · Bonisagus », « Arété 3 », et quatre « sans nom ».
  - `pas de bouton sans correspondance` (« Les rats de Madame DeFarge »).
  - `ouvrir dans Forces` : `nav.aller` reçoit `("forces", {cabale: "Mercure"})`.
  - `nom de membre échappé` : `<b>` s'affiche en texte.
- [ ] **Step 2:** `npm --prefix app test` → FAIL.
- [ ] **Step 3:** Implémenter.
- [ ] **Step 4:** `npm --prefix app test` et `npm --prefix app run build` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat(unites): membres d'une unité et passage à Forces"`

### Task 10: Vérification à l'écran et documentation

**Files:**
- Modify: `README.md`, `README.fr.md` (mentions de l'onglet Réserve → Unités, suivi de mission, nouveaux outils MCP)

- [ ] **Step 1:** Serveur d'essai sur 30011 avec une copie de `data.json` ; `BASE` d'`app/src/api.ts` pointé sur 30011 le temps de l'essai. Vérifier dans le navigateur : la liste compacte ; le dépliage de Mercure ; démarrer un suivi ; taper « 6 » en difficulté 8 et voir 0 ; noter, corriger, supprimer un jet ; atteindre l'objectif (surbrillance) ; terminer ; historique ; « Membres » ; « Ouvrir dans Forces » ; les deux thèmes.
- [ ] **Step 2:** Rétablir `BASE` sur 30010 et vérifier : `git diff app/src/api.ts` est vide.
- [ ] **Step 3:** Mettre à jour les deux README.
- [ ] **Step 4:** `PYTHONUTF8=1 python -m unittest discover -s server/tests -v`, `npm --prefix app test` et `npm --prefix app run build` → tout passe.
- [ ] **Step 5:** Passer `VERSION_SERVEUR` à `"1.1.0"`, en mettant à jour le test qui la vérifie s'il y en a un.
- [ ] **Step 6: Commit** — `git commit -m "docs: onglet Unités et suivi de mission (plan 14)"`
- [ ] **Step 7: Déploiement** (mémoire « Déploiement des serveurs control-room »), seulement avec l'accord du MJ :
  1. `npm --prefix app run tauri build`, lancé par un `.cmd` via l'Explorateur ;
  2. fermer `campaign-console.exe` ;
  3. installeur NSIS `/S`, lancé par un `.cmd` via l'Explorateur ;
  4. relancer l'appli.
  Puis demander au MJ de **redémarrer l'application Claude**, pour que le serveur MCP prenne le nouveau code. Sans ce redémarrage, Claude ne voit pas les jets. Un `start-server.cmd` resté ouvert sur l'ancien code doit être fermé. Fusionner `plan-14/unites` dans `main` seulement si le MJ le demande.
