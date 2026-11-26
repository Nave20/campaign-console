# Plan 7 : les fronts en jauges de chaleur Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** chaque front porte une jauge de chaleur qui monte avec la date en jeu et que les décisions, les présages déclenchés et le MJ font baisser ; le plan Fronts montre ce qui brûle et les 14 derniers jours de chaque front, sans présage à date ni frise de 13 mois.

**Architecture :**
- Le serveur fait foi pour la chaleur. Un nouveau module `server/chaleur.py` porte la règle de montée et toutes les opérations, en fonctions sur le dict `d` (modèle : `server/forces.py`). `Magasin.campagne()` renvoie en plus `chaleurs` (la chaleur du moment de chaque front) et `reglages_chauffe`.
- L'app ne recalcule jamais la chaleur : elle lit `chaleurs` et envoie des opérations dédiées. La règle n'est donc écrite qu'une fois, en Python.
- `domaine/fronts.ts` garde des fonctions pures d'affichage (palier, présage en attente, « À traiter », marques de la frise de 14 jours). `plans/fronts.ts` dessine l'écran.

**Tech Stack :** Python 3.10+ (bibliothèque standard), TypeScript + Vite + Vitest (jsdom). Aucun nouveau paquet. Rien à changer côté Rust.

**Spec :** vault, `Projets/Dev/Campaign Console/Conception Fronts en chaleur.md` (à lire en entier ; hors dépôt, car elle contient des données de campagne). Maquettes : vault, `Projets/Dev/Campaign Console/Maquettes/fronts-chaleur-ecran.html` (écran) et `fronts-chaleur-options.html` (échelle, fiche). **Là où une maquette et la spec diffèrent, la spec l'emporte** (elle liste les trois écarts connus).

**Branche :** `worktree-plan-7+fronts-chaleur` (worktree `.claude/worktrees/plan-7+fronts-chaleur`), depuis `main`. Premier commit de la branche : ce fichier (`docs: plan 7, fronts en chaleur`).

**Prérequis à vérifier, pas à faire :** `correctif/forces-libelles` est déjà fusionnée dans `main`. C'est le chantier de quelqu'un d'autre, avec du travail non committé : ne pas y toucher. Elle modifie `server/control_room_server.py` et `app/src/types.ts`, que ce plan modifie aussi ; si elle n'est pas fusionnée, le dire au MJ avant de commencer.

## Global Constraints

- Aucune donnée de campagne dans le code ni dans les tests (règle A7) : ni titres de fronts, ni chaleurs de départ de la spec § 6. Les tests utilisent des fronts **inventés**.
- Serveur : bibliothèque standard seulement. Chaque écriture passe par `Magasin._verrouille()`, incrémente `version` et refuse par `ValueError`, avec un message en français qui nomme le champ.
- **`chaleur`, `chaleur_date` et `vitesse` d'un front ne changent que par les opérations de `chaleur.py`.** `PUT /campagne/fronts/<id>` ne les écrit jamais (pas de mise à jour perdue entre l'app et Claude).
- Chaleur : nombre de 0 à 100, arrondi à 2 décimales. Paliers : froid < 20 ≤ tiède < 50 ≤ chaud < 75 ≤ brûlant < 100, plein = 100.
- Réglages par défaut : `jours_plein` 14, `baisse_decision` 25, `baisse_presage` 12, `pas` 12. Vitesses : `arret` × 0, `lente` × 0,5, `normale` × 1, `rapide` × 2. Vitesse par défaut : Urgent `rapide`, Stratégique `normale`, De fond `lente`, Joker `arret`.
- Seul un front `actif` monte tout seul. `actif` et `maitrise` ont une jauge ; `resolu` et `perdu` n'en ont pas.
- `Presage.prevu` reste dans les données et ne pilote plus rien.
- Thème : seulement les variables de `app/src/theme.css`. Rien d'animé quand `data-animation` vaut `aucune` ; la pulsation d'une jauge pleine ne joue qu'en `complete`.
- Jamais la couleur seule : toute jauge écrit le nom de son palier.
- Tout texte venu du serveur passe par `esc()` avant d'entrer dans le HTML.
- Interface et messages en français. Commits au format `type(portée): message en français`.

## Review Focus

1. **Copie périmée d'un front** : l'app renvoie un front lu avant qu'une décision ne baisse sa chaleur. La baisse doit survivre. Test : `test_put_front_perime_garde_la_chaleur` (Task 2).
2. **Date en jeu reculée** avant la date où la chaleur a été posée : la jauge vaut la valeur posée, jamais moins, et retrouve les mêmes valeurs en avançant de nouveau. Test : `test_date_reculee` (Task 1).
3. **Fichier de données d'avant la chaleur, ou sans date en jeu** : le serveur démarre, chaque front reçoit ses champs, `campagne()` répond. Test : `test_donnees_d_avant_la_chaleur` (Task 2).
4. **Bords de la frise de 14 jours** : une marque du premier jour et une du jour même apparaissent, la veille du premier jour et le lendemain non ; deux décisions le même jour font une seule marque qui en annonce deux. Test : `marques de la frise : bords et cumul` (Task 4).
5. **Front brûlant sans présage en attente** (tous déclenchés ou bloqués) : il figure dans « À traiter » avec « Plus de présage en attente » et sans bouton « Déclencher ». Test : `brûlant sans présage en attente` (Task 5).

---

### Task 1 : règle et opérations de la chaleur (serveur)

**Files :**
- Create : `server/chaleur.py`
- Test : `server/tests/test_chaleur.py`

**Interfaces :**
- Produces (données) : sur un front, `chaleur` (nombre), `chaleur_date` (`AAAA-MM-JJ` ou `""` : date en jeu où `chaleur` a été posée), `vitesse` ; à la racine du fichier, `reglages_chauffe` (les clés réglées seulement).
- Produces (Python), toutes dans `chaleur.py` :
  - constantes `VITESSES`, `FACTEURS`, `VITESSE_GROUPE`, `REGLAGES_DEFAUT`, `CHAMPS = ("chaleur", "chaleur_date", "vitesse")` (valeurs : Global Constraints) ;
  - `reglages(d: dict) -> dict` : les défauts complétés par `d.get("reglages_chauffe")` ;
  - `a_jauge(front: dict) -> bool` ;
  - `actuelle(front: dict, date_jeu: str, regl: dict) -> float` ;
  - `chaleurs(d: dict) -> dict[str, float]` : chaleur du moment des fronts qui ont une jauge ;
  - `poser(d, fid: str, valeur: float) -> None` : borne à [0, 100], arrondit, écrit `chaleur` et `chaleur_date = d.get("date_jeu", "")` ;
  - `ajouter(d, fid, delta: float) -> None` : `poser(actuelle + delta)` ;
  - `figer(d, fid) -> None` : `poser(actuelle)` ;
  - `regler_front(d, fid, champs: dict) -> None` ;
  - `regler_reglages(d, champs: dict) -> None` ;
  - `apres_decision(d, fronts_ids: list) -> None` ;
  - `reprendre(d, ancien: dict | None, propre: dict) -> dict` : le front à enregistrer quand on écrit un front entier ;
  - `completer(d) -> bool` : donne leurs champs aux fronts qui ne les ont pas ; `True` si quelque chose a changé.

La règle de montée, seule partie que tests et signatures ne déterminent pas :

```python
def actuelle(front, date_jeu, regl):
    v, pose = front.get("chaleur", 0), front.get("chaleur_date", "")
    if front.get("statut") != "actif" or not date_jeu or not pose:
        return v
    jours = max(0, (date.fromisoformat(date_jeu) - date.fromisoformat(pose)).days)
    return round(min(100, v + jours * 100 / regl["jours_plein"] * FACTEURS[front.get("vitesse", "normale")]), 2)
```

Règles des opérations :
- `regler_front` : champs connus `valeur`, `delta`, `vitesse`. Refus : front inconnu ; front sans jauge (« plus de jauge ») ; `valeur` et `delta` ensemble ; aucun des trois. `valeur` : nombre de 0 à 100. `delta` : nombre de −100 à 100. `vitesse` : parmi `VITESSES`. Ordre : si `vitesse` est donnée, `figer` puis écrire la vitesse ; ensuite `poser` ou `ajouter`.
- `regler_reglages` : champs connus, les quatre réglages ; au moins un. `jours_plein` : entier de 1 à 365. `baisse_decision` et `baisse_presage` : entiers de 0 à 100. `pas` : entier de 1 à 100. D'abord `figer` tous les fronts à jauge, puis enregistrer.
- `apres_decision` : chaque front cité **une seule fois**, s'il a une jauge, reçoit `ajouter(-baisse_decision)`.
- `reprendre` :
  - `ancien is None` (nouveau front) : `chaleur` 0, `chaleur_date` = date en jeu, `vitesse` = `VITESSE_GROUPE[groupe]`.
  - sinon : les trois champs viennent de `ancien`, ceux de `propre` sont ignorés. Soit `n` le nombre d'indices `i` où `propre["presages"][i]["fait"]` est vrai et où l'ancien présage `i` n'existait pas ou n'était pas fait. Si le statut change ou si `n > 0` : la chaleur devient `actuelle(ancien)`, moins `n × baisse_presage` si le nouveau front a une jauge, posée à la date en jeu. Annuler ou bloquer un présage ne change rien.
- `completer` : `chaleur` 0, `chaleur_date` = date en jeu (ou `""`), `vitesse` = `VITESSE_GROUPE` du groupe (`normale` si le groupe est inconnu). Une `chaleur_date` vide compte comme absente dès qu'une date en jeu existe : sans cela, un front créé avant la première date en jeu ne chaufferait jamais.

- [ ] **Step 1 : tests.** Dans `server/tests/test_chaleur.py`, avec un fabricant `d(date_jeu="2019-04-20", **fronts)` et `front(**champs)` (défauts : `groupe="Stratégique"`, `statut="actif"`, `presages=[]`, `chaleur=0`, `chaleur_date="2019-04-20"`, `vitesse="normale"`) :
  - `test_montee_normale` : au 2019-04-27 → 50.0 ; au 2019-05-04 → 100 ; au 2019-05-20 → 100 ;
  - `test_vitesses` : au 2019-04-27, `rapide` → 100, `lente` → 25.0, `arret` → 0 ;
  - `test_statuts` : `maitrise` à 40 reste 40 une semaine plus tard ; `resolu` et `perdu` sont absents de `chaleurs(d)` ; `actif` et `maitrise` y sont ;
  - `test_date_reculee` : chaleur 40 posée le 2019-04-20 ; au 2019-04-10 → 40 ; revenu au 2019-04-27 → 90.0 ;
  - `test_sans_date` : `date_jeu=""` ou `chaleur_date=""` → la valeur posée, sans erreur ;
  - `test_ajouter_borne` : 95 + 12 → 100 ; 5 − 12 → 0 ;
  - `test_regler_front_refus` : front inconnu ; front `resolu` ; `valeur` et `delta` ensemble ; `{}` ; `valeur` 101 ; `vitesse` « turbo » ; champ inconnu ;
  - `test_changer_de_vitesse_fige` : chaleur 0 posée le 04-20, date au 04-27, `vitesse: "lente"` → `chaleur` 50.0 et `chaleur_date` 2019-04-27 ; au 05-04 → 75.0 ;
  - `test_reglages` : même front au 04-27 ; `{"jours_plein": 28}` → `chaleur` 50.0 posée au 04-27, `reglages(d)` vaut `{"jours_plein": 28, "baisse_decision": 25, "baisse_presage": 12, "pas": 12}` ; refus pour `{}`, `jours_plein` 0, `pas` 0, `baisse_decision` 101 ;
  - `test_apres_decision` : fronts à 60 et 10, un `resolu` à 60 ; ids `["a", "b", "a", "r"]` → 35, 0, et `r` inchangé ; avec `baisse_decision` 0 rien ne bouge ;
  - `test_reprendre_nouveau` : groupe « Urgent » → chaleur 0, date 2019-04-20, vitesse `rapide` ;
  - `test_reprendre_garde_la_chaleur` : ancien à 40, `propre` porte `chaleur` 99 et `vitesse` `arret` → 40 et la vitesse de l'ancien ;
  - `test_reprendre_presage_declenche` : ancien à 60, un présage passe à `fait` → 48 ; deux → 36 ; un présage annulé ou bloqué → 60 ;
  - `test_reprendre_statut` : ancien `actif` à 0 posé le 04-20, date au 04-27, statut `maitrise` → 50.0 posée au 04-27 ;
  - `test_completer` : un front sans les trois champs les reçoit et l'appel renvoie `True` ; le second appel renvoie `False` ; un front à `chaleur_date` vide reçoit la date en jeu quand elle existe, et reste à `""` sinon.
- [ ] **Step 2 :** `PYTHONUTF8=1 python -m unittest server.tests.test_chaleur -v` → FAIL (module `chaleur` absent).
- [ ] **Step 3 :** écrire `server/chaleur.py`. Validation avec `champs_connus`, `nombre` et `entier` de `validation.py`.
- [ ] **Step 4 :** relancer la commande du Step 2 → PASS.
- [ ] **Step 5 :** commit `feat(serveur): règle et opérations de la chaleur des fronts`.

### Task 2 : la chaleur dans le magasin

**Files :**
- Modify : `server/campagne.py` (`valider_front`), `server/control_room_server.py` (`Magasin.__init__`, `campagne`, `ecrire_document`, `creer_decision`, deux méthodes nouvelles), `tools/verifier_migration.py`
- Test : `server/tests/test_campagne.py`, `server/tests/test_migration.py`

**Interfaces :**
- Consumes : tout `chaleur.py` (Task 1).
- Produces :
  - `valider_front` accepte et renvoie `chaleur` (nombre 0 à 100, défaut 0), `chaleur_date` (date ou `""`, défaut `""`), `vitesse` (parmi `VITESSES`, défaut `VITESSE_GROUPE[groupe]`) ;
  - `Magasin.campagne()` renvoie en plus `"reglages_chauffe": chaleur.reglages(d)` et `"chaleurs": chaleur.chaleurs(d)` ;
  - `Magasin.regler_chaleur(fid: str, champs: dict) -> dict` et `Magasin.regler_chauffe(champs: dict) -> dict`, qui renvoient `campagne()`.

- [ ] **Step 1 : tests.** Dans `TestMagasinCampagne` de `test_campagne.py`, date en jeu fixée au 2019-04-20 et un front `f1` (groupe « Urgent ») écrit par `ecrire_document` :
  - `test_front_champs_chaleur_par_defaut` : `valider_front(FRONT)` donne `chaleur` 0, `chaleur_date` `""`, `vitesse` `rapide` ;
  - `test_nouveau_front_date_de_pose` : après `ecrire_document`, `chaleur_date` vaut 2019-04-20 ;
  - `test_front_cree_avant_la_date_en_jeu` : magasin sans date en jeu, front écrit (`chaleur_date` `""`), puis `modifier_etat("2019-04-20")` → `chaleur_date` 2019-04-20 ; au 2019-04-27 la jauge a monté ;
  - `test_campagne_contient_reglages_et_chaleurs` : `reglages_chauffe` vaut les quatre défauts, `chaleurs` vaut `{"f1": 0}` ;
  - `test_changer_la_date_fait_monter` : `modifier_etat("2019-04-27")` → `chaleurs["f1"]` 100 (vitesse rapide) ;
  - `test_decision_baisse_les_fronts_cites` : `regler_chaleur("f1", {"valeur": 60})`, puis `creer_decision` citant `f1` → 35 ; une décision sans front ne change rien ;
  - `test_put_front_perime_garde_la_chaleur` : lire `f1`, `regler_chaleur` à 60, créer la décision (35), réécrire la copie lue au début → `chaleurs["f1"]` toujours 35 ;
  - `test_presage_declenche_baisse` : à 60, `ecrire_document` avec le premier présage `fait` → 48 ;
  - `test_statut_resolu_retire_la_jauge` : statut `resolu` → `f1` absent de `chaleurs` ; `regler_chaleur` est alors refusé ;
  - `test_reglage_ne_change_pas_la_chaleur_du_moment` : `f1` à 0, date au 2019-04-23, `chaleurs["f1"]` relevée ; `regler_chauffe({"jours_plein": 28})` → même valeur ;
  - `test_donnees_d_avant_la_chaleur` : écrire à la main un fichier `{"version": 3, "unites": {}, "date_jeu": "2019-04-20", "fronts": {"f1": <front sans les trois champs>}}`, ouvrir `Magasin` → le front a ses trois champs, `chaleur_date` 2019-04-20, `chaleurs == {"f1": 0}`, `version` 4 ; même fichier sans `date_jeu` → pas d'erreur, `chaleur_date` `""`.

  Dans `test_migration.py` : `test_verifier_tolere_la_chaleur` : après migration, un front du serveur avec `chaleur` 40, `chaleur_date` et `vitesse` renseignés → `verifier_migration.comparer(...)` renvoie `[]`.
- [ ] **Step 2 :** `PYTHONUTF8=1 python -m unittest server.tests.test_campagne server.tests.test_migration -v` → FAIL.
- [ ] **Step 3 :** brancher :
  - `valider_front` : les trois champs ;
  - `Magasin.__init__` : après l'attribution des insignes, `chaleur.completer(d)` ; une seule écriture si l'un des deux a changé ;
  - `campagne()` : les deux clés ;
  - `modifier_etat` : quand la date en jeu est écrite, `chaleur.completer(d)` avant l'écriture ;
  - `ecrire_document`, collection `fronts` : `propre = chaleur.reprendre(d, d["fronts"].get(doc_id), propre)` ;
  - `creer_decision` : `chaleur.apres_decision(d, propre["fronts"])` avant l'écriture ;
  - `regler_chaleur` et `regler_chauffe` : par `_operation_forces`, renommée `_operation` (elle ne dépend pas des forces) ;
  - `verifier_migration.py` : pour la collection `fronts`, `ignorer=chaleur.CHAMPS`.
- [ ] **Step 4 :** mettre à jour les attentes des tests existants qui comparent un front entier. Puis `PYTHONUTF8=1 python -m unittest discover -s server/tests -v` → tout passe.
- [ ] **Step 5 :** commit `feat(serveur): chaleur tenue par le magasin, baisse à la décision et au présage`.

### Task 3 : routes HTTP et outil MCP

**Files :**
- Modify : `server/control_room_server.py` (`_campagne`, `OUTILS`, `traiter_mcp`), `README.md` (routes et outils)
- Test : `server/tests/test_server.py`

**Interfaces :**
- Consumes : `Magasin.regler_chaleur`, `Magasin.regler_chauffe` (Task 2).
- Produces :
  - `POST /campagne/fronts/<id>/chaleur`, corps `{valeur?, delta?, vitesse?}` → 200 et `campagne()` ;
  - `PUT /chauffe`, corps avec un ou plusieurs des quatre réglages → 200 et `campagne()` ;
  - outil MCP `regler_chaleur`, placé entre `ajouter_decision` et `modifier_date_jeu`. Arguments : `front` (requis), `valeur`, `delta`, `vitesse` (`enum` = `VITESSES`). Renvoie `{"front": id, "chaleur": <chaleur du moment>, "vitesse": <vitesse>}`.

- [ ] **Step 1 : tests.** Dans `test_server.py` :
  - `test_post_chaleur` : front à 60 ; `{"delta": -12}` → 200 et `chaleurs` à 48 ; `{"valeur": 10, "delta": 1}` → 400 ; front inconnu → 400 ; `{"vitesse": "arret"}` → 200 et le front porte `arret` ;
  - `test_put_chauffe` : `{"jours_plein": 28}` → 200 et `reglages_chauffe["jours_plein"] == 28` ; `{"jours_plein": 0}` → 400 ; `{}` → 400 ;
  - ajouter `("POST", "/campagne/fronts/a/chaleur")` et `("PUT", "/chauffe")` aux cas de `test_origine_etrangere_refusee`, et `("POST", "/campagne/fronts/a/chaleur", "regler_chaleur")`, `("PUT", "/chauffe", "regler_chauffe")` à ceux de `test_verrou_indisponible_503` ;
  - liste des outils : `regler_chaleur` à sa place ;
  - `test_outil_regler_chaleur` : `{"front": "f1", "valeur": 40}` → `structuredContent == {"front": "f1", "chaleur": 40, "vitesse": "rapide"}` ; front inconnu → `isError`.
- [ ] **Step 2 :** `PYTHONUTF8=1 python -m unittest server.tests.test_server -v` → FAIL.
- [ ] **Step 3 :** écrire les deux routes et l'outil. Compléter deux descriptions d'outils : `lire_campagne` (« … `chaleurs` : chaleur du moment de chaque front, de 0 à 100 ; `reglages_chauffe` ») et `ajouter_decision` (« Chaque front cité baisse de `baisse_decision` »). Compléter les deux listes du `README.md`.
- [ ] **Step 4 :** `PYTHONUTF8=1 python -m unittest discover -s server/tests -v` → tout passe.
- [ ] **Step 5 :** commit `feat(serveur): routes et outil MCP de la chaleur`.

### Task 4 : domaine des fronts (TypeScript pur)

**Files :**
- Modify : `app/src/types.ts`, `app/src/api.ts`, `app/src/domaine/essai.ts`, `app/src/domaine/fronts.ts`, `app/src/domaine/reduits.ts`
- Test : `app/src/domaine/domaine.test.ts`

**Interfaces :**
- Consumes : la forme de `GET /campagne` (Task 2) et les deux routes (Task 3).
- Produces :
  - `types.ts` : `type Vitesse = "arret" | "lente" | "normale" | "rapide"` ; `interface ReglagesChauffe { jours_plein: number; baisse_decision: number; baisse_presage: number; pas: number }` ; `Front` gagne `chaleur: number`, `chaleur_date: string`, `vitesse: Vitesse` ; `Campagne` gagne `reglages_chauffe: ReglagesChauffe` et `chaleurs: Record<string, number>` ;
  - `api.ts`, ajoutées à `defautApi` : `reglerChaleur(id: string, champs: { valeur?: number; delta?: number; vitesse?: Vitesse }): Promise<Campagne>` et `reglerChauffe(champs: Partial<ReglagesChauffe>): Promise<Campagne>` ;
  - `essai.ts` : `front()` donne `chaleur: 0, chaleur_date: "", vitesse: "normale"` ; `campagne()` donne les quatre réglages par défaut et `chaleurs: {}` ;
  - `domaine/fronts.ts` (gardés : `ACTES`, `acteDe`, `frontsTries`) :
    - `type Palier = "froid" | "tiede" | "chaud" | "brulant" | "plein"` ; `MOTS_PALIER: Record<Palier, string>` (`froid`, `tiède`, `chaud`, `brûlant`, `plein`) ;
    - `palier(h: number): Palier` ;
    - `chaleurDe(c: Campagne, id: string): number | null` : `null` si le front n'a pas de jauge ;
    - `presageEnAttente(f: Front): { presage: Presage; index: number } | null` : le premier ni fait ni bloqué ;
    - `aTraiter(c: Campagne): Array<{ id: string; front: Front; chaleur: number }>` : fronts `actif` à 75 et plus, du plus chaud au moins chaud, puis par `ordre` ;
    - `plusChaud(c: Campagne): { id: string; front: Front; chaleur: number } | null` : le front `actif` le plus chaud ;
    - `JOURS_FRISE = 14` ;
    - `interface MarqueFrise { jour: number; type: "decision" | "declenche" | "bloque"; titres: string[] }` ;
    - `marquesFrise(c: Campagne, id: string): MarqueFrise[]` : `jour` 0 = date en jeu − 13, `jour` 13 = date en jeu ; une marque par couple (jour, type), triées par jour puis dans l'ordre des types ci-dessus ;
    - `interface Intervention { date: string; texte: string }` ;
    - `interventions(c: Campagne, id: string): Intervention[]` : décisions citant le front (`Décision : <titre>`), présages déclenchés (`Présage déclenché : <t>`) et bloqués (`Présage bloqué : <t>`), datés au plus tard de la date en jeu, du plus récent au plus ancien.
  - `enRetard`, `aDeclencher`, `prochainPresage`, `positionFrise`, `MOIS_FRISE` et `PresageRepere` **restent** dans `domaine/fronts.ts` jusqu'à la Task 5 : `plans/fronts.ts` les importe encore, et chaque commit doit compiler.
  - `resumeFronts` : `lignes` = `["Le plus chaud : <code>, <mot du palier>", <présage en attente coupé, ou « Plus de présage en attente »>]`, ou `["Aucun front actif"]` ; `chiffres` = `"<N actifs> · <N présages tombés> · <N brûlants>"`, où N brûlants = `aTraiter(c).length` (accord : `brûlant`, `brûlants`).

- [ ] **Step 1 : tests.** Dans `domaine.test.ts`, remplacer « fronts : prochain présage et compteurs » par « résumé des fronts » ci-dessous, garder pour l'instant les trois tests du retard et de la frise, et ajouter :
  - `paliers` : 0 et 19.99 → `froid` ; 20 et 49.99 → `tiede` ; 50 et 74.99 → `chaud` ; 75 et 99.99 → `brulant` ; 100 → `plein` ;
  - `chaleur d'un front` : `chaleurs: { fa: 42 }` → 42 pour `fa`, `null` pour un front absent de `chaleurs` ;
  - `présage en attente` : [fait, bloqué, à venir] → index 2 ; tous faits → `null` ;
  - `à traiter` : `fa` actif à 80 (`ordre` 2), `fb` actif à 100, `fc` actif à 80 (`ordre` 1), `fd` `maitrise` à 90, `fe` actif à 74.99 → `fb`, `fc`, `fa` ;
  - `marques de la frise : bords et cumul` : date en jeu 2019-04-20 ; décisions citant `fa` les 04-06, 04-07, 04-19, 04-19, 04-20, 04-21, plus une décision du 04-19 qui ne cite que `fb` ; présage déclenché le 04-19, présage bloqué le 04-10 → `[{jour 0, decision, 1 titre}, {jour 3, bloque}, {jour 12, decision, 2 titres}, {jour 12, declenche}, {jour 13, decision}]` ;
  - `interventions` : ordre du plus récent au plus ancien, textes aux trois formats, rien de postérieur à la date en jeu ;
  - `résumé des fronts` : deux actifs dont un à 88 avec un présage en attente, un `resolu` → lignes et chiffres attendus ; aucun front actif → `["Aucun front actif"]`.
- [ ] **Step 2 :** `npm --prefix app test -- src/domaine/domaine.test.ts` → FAIL.
- [ ] **Step 3 :** écrire types, API, données d'essai, fonctions du domaine et `resumeFronts`.
- [ ] **Step 4 :** `npm --prefix app test` → tout passe ; `npm --prefix app run build` → sans erreur de types.
- [ ] **Step 5 :** commit `feat(app): domaine des fronts en chaleur`.

### Task 5 : l'écran Fronts

**Files :**
- Modify : `app/src/theme.css`, `app/src/plans/fronts.css`, `app/src/plans/fronts.ts`, `app/src/domaine/fronts.ts` (retraits)
- Test : `app/src/plans/fronts.test.ts`, `app/src/domaine/domaine.test.ts` (retraits)

**Interfaces :**
- Consumes : tout ce que produit la Task 4.
- Produces : `ouvrirFronts(zone, m, api)` garde sa signature.

L'écran, de haut en bas (spec § 4, maquette `fronts-chaleur-ecran.html`) :

1. **Bandeau de date** inchangé, plus un bouton `data-reglages` « ⚙ Réglages de chauffe » (`aria-expanded`). Ouvert, il montre sous le bandeau quatre champs numériques `data-reglage="jours_plein|baisse_decision|baisse_presage|pas"` et un bouton `data-enregistrer-reglages` « Enregistrer ». Libellés : « De froid à plein, en jours (vitesse normale) », « Baisse d'une décision », « Baisse d'un présage déclenché », « Pas des boutons Chauffer et Baisser ».
2. **Dernier événement** en une ligne.
3. **« À traiter »** : `aTraiter(c)`. Chaque bouton de ce bloc porte en plus `data-ou="traiter"`, et chaque bouton de la fiche `data-ou="fiche"` : `cleFocus` (`app/src/outils.ts`) retrouve le bouton par ses attributs `data-`, et deux boutons identiques rendraient le focus au mauvais. Par front : code et titre (bouton `data-sel`), groupe, jauge, « Présage en attente : … » ou « Plus de présage en attente », « Dernière intervention : … » ou « Aucune intervention », boutons « Déclencher » (`data-declencher="<index>" data-front="<id>"`, absent sans présage en attente), « Chauffer » (`data-chauffer="<id>"`), « Baisser » (`data-baisser="<id>"`). Liste vide : « Rien ne brûle. »
4. **Tous les fronts**, par groupe. Par ligne : code et titre (`data-sel`), jauge, présage en attente, frise de 14 jours. L'en-tête de la frise nomme le premier jour et « auj. ».
5. **Fiche** sous la ligne choisie : statut ; curseur `<input type="range" min="0" max="100" step="1" data-curseur="<id>">` ; « Chauffer », « Baisser » ; `<select data-vitesse="<id>">` (« À l'arrêt », « Lente », « Normale », « Rapide ») ; les cinq dernières interventions ; les présages dans l'ordre avec leur état, « (repère d'origine : <moisOuDate(prevu)>) » quand `prevu` existe, « Déclencher » ou « Annuler », « Bloquer » ou « Débloquer » ; résumé, missions, voies, échec comme aujourd'hui. Un front sans jauge n'a ni curseur, ni boutons de chaleur, ni vitesse.

Détails fixés :
- **Jauge** : `<div class="jauge n-<palier>" role="meter" aria-valuemin="0" aria-valuemax="100" aria-valuenow="<entier>" aria-label="Chaleur de <code> : <mot>, <entier> %">`, avec la barre et le mot du palier. L'entier est `Math.floor(chaleur)`. Vitesse `arret` : le texte « à la main » suit le mot. Front sans jauge : pas de jauge, le statut à la place.
- **Ligne** : classe `n-<palier>` sur la ligne ; `chaud`, `brulant` et `plein` reçoivent un fond léger de leur teinte.
- **Frise** : une marque par `MarqueFrise`, placée à `(jour + 0,5) / 14` de la largeur. `◆` pour une décision, pastille pleine pour un présage déclenché, cercle en pointillés pour un présage bloqué. Deux titres ou plus : le nombre s'affiche à côté. `title` et `aria-label` : « <date longue> : <titres joints par « ; »> ». La marque d'un présage qui vient d'être déclenché garde la classe `vient` (pulsation existante).
- **Écritures** :
  - « Chauffer » et « Baisser » : `api.reglerChaleur(id, { delta: ±c.reglages_chauffe.pas })` ;
  - curseur, à l'événement `change` : `{ valeur }` ;
  - vitesse : `{ vitesse }` ;
  - réglages : `api.reglerChauffe` avec les quatre valeurs.
  - Aucune de ces quatre n'écrit le « dernier événement ». Déclencher, bloquer et changer le statut restent sur `ecrireFront`, inchangé.
- **Thème** : dans `theme.css`, cinq variables `--chaleur-froid`, `--chaleur-tiede`, `--chaleur-chaud`, `--chaleur-brulant`, `--chaleur-plein`. Arcanique : `#7f8bbd`, `#e6d28a`, `#ffb066`, `#ff7a59`, `#ff4d5e`. Holographique : `#5fa8c9`, `#9fe8d0`, `#ffd27a`, `#ff9a5c`, `#ff5a6e` (à faire valider à l'écran, Task 6).
- **Jauge pleine** : halo permanent ; pulsation `bat` trois fois, seulement sous `:root[data-animation="complete"]`.
- **Noms pour le lecteur d'écran** : « Chauffer », « Baisser » et « Déclencher » portent `aria-label="<verbe> <code>"` ; le curseur, `aria-label="Chaleur de <code>"` ; la vitesse, `aria-label="Vitesse de chauffe de <code>"`.
- **Retirés de `plans/fronts.ts` et `fronts.css`** : `horloge()`, l'état « retard » de `etatPresage`, `maintenant()`, la frise de 13 mois et ses actes, la ligne « Décisions », `RETARDS_MONTRES`, `MOIS_COURTS`, les styles `.repere`, `.horloge`, `.mois`, `.acte-repere`, `.losange`, `.marque-retard`.
- **Retirés de `domaine/fronts.ts`** : `enRetard`, `aDeclencher`, `prochainPresage`, `positionFrise`, `MOIS_FRISE`, `PresageRepere`, avec leurs trois tests dans `domaine.test.ts` (« retard d'un mois seul », « exclusions du retard », « position sur la frise »).

- [ ] **Step 1 : tests.** Dans `fronts.test.ts`, ajouter `reglerChaleur` et `reglerChauffe` (`vi.fn(async () => c)`) à l'API de `monter`. Supprimer « le retard est dit en mots ». Adapter « présages qui pulsent » : la classe `vient` se lit sur la marque `declenche` de la frise. Ajouter :
  - `chauffer et baisser envoient le pas` : clic sur `data-chauffer='fa'` → `reglerChaleur("fa", { delta: 12 })` ; `data-baisser` → `{ delta: -12 }` ; `ecrireEtat` n'est pas appelé ;
  - `le curseur pose la valeur` : valeur 40 puis événement `change` → `{ valeur: 40 }` ;
  - `la vitesse est envoyée` : choisir « Lente » → `{ vitesse: "lente" }` ;
  - `à traiter : tri, filtre et vide` : `chaleurs: { fa: 80, fb: 100 }` → `fb` avant `fa` ; `chaleurs: { fa: 10 }` → « Rien ne brûle. » ;
  - `brûlant sans présage en attente` : front à 90 dont tous les présages sont faits → « Plus de présage en attente », aucun bouton « Déclencher » dans son bloc ;
  - `déclencher depuis « À traiter »` : envoie le front avec le présage en attente `fait` ;
  - `la jauge est annoncée` : `role="meter"`, `aria-valuenow="88"` pour 88.7, `aria-label` contient le code et « brûlant », le mot « brûlant » est écrit ;
  - `front à l'arrêt` : « à la main » est écrit ;
  - `front résolu sans jauge` : aucun `[role=meter]` sur sa ligne, pas de `data-curseur` dans sa fiche ;
  - `frise : marques d'un front` : deux décisions le même jour citant `fa` → une marque dont l'`aria-label` contient les deux titres, avec « 2 » affiché ; une décision sans front n'apparaît nulle part dans la zone ;
  - `réglages enregistrés` : ouvrir le panneau, mettre `jours_plein` à 28, « Enregistrer » → `reglerChauffe({ jours_plein: 28, baisse_decision: 25, baisse_presage: 12, pas: 12 })` ;
  - `repère d'origine` : un présage `prevu: "2019-04-24"` montre « repère d'origine » dans la fiche ; la zone ne contient jamais « en retard » ;
  - `erreur d'un réglage` : `reglerChaleur` rejette avec `ErreurServeur` → le message s'affiche dans `[role=alert]` ;
  - `le focus reste dans la fiche` : front brûlant ouvert, donc « Baisser » présent dans « À traiter » et dans la fiche ; focus puis clic sur celui de la fiche → après le rendu, `document.activeElement` est le bouton `data-ou="fiche"`.
- [ ] **Step 2 :** `npm --prefix app test -- src/plans/fronts.test.ts` → FAIL.
- [ ] **Step 3 :** réécrire le rendu et les gestionnaires de `plans/fronts.ts`, `fronts.css` et les variables de `theme.css`. Garder tels quels : `ecrireFront`, `changerDate`, la validation de la date, la conservation du défilement et du focus, `surMagasin`.
- [ ] **Step 4 :** `npm --prefix app test` → tout passe ; `npm --prefix app run build` → sans erreur de types.
- [ ] **Step 5 :** commit `feat(app): plan Fronts en jauges de chaleur`.

### Task 6 : vérification à l'écran et livraison

**Files :**
- Modify : `docs/superpowers/plans/2026-11-18-00-feuille-de-route.md` (ligne « 7 · Fronts en chaleur »)
- Create (vault) : `Projets/Dev/Campaign Console/Visite guidée - plan 7.md` ; une ligne dans le journal de `Accueil Campaign Console.md`

- [ ] **Step 1 : essai sur une copie, jamais sur les vraies données.** L'app parle toujours à `127.0.0.1:30010` (`app/src/api.ts`) et l'entrée `serveur` de `.claude/launch.json` n'a pas de `--donnees`. Donc :
  - vérifier que le port est libre : `GET http://127.0.0.1:30010/sante` ne doit pas répondre. S'il répond, c'est le serveur de l'appli installée : demander au MJ de la fermer ;
  - copier le fichier de données réel (`%LOCALAPPDATA%\wod-control-room\data.json`) dans le dossier temporaire de la session ;
  - ajouter à `.claude/launch.json` (non versionné) une entrée `serveur-essai` : mêmes arguments que `serveur`, plus `--donnees <chemin de la copie>` ;
  - lancer `serveur-essai` et `interface`, ouvrir le plan Fronts et comparer à la maquette `fronts-chaleur-ecran.html`.
- [ ] **Step 2 :** vérifier à l'écran, dans les deux thèmes : avancer la date d'une semaine fait monter les jauges ; « Chauffer » et « Baisser » ; le curseur ; une décision saisie dans le plan Décisions baisse ses fronts ; déclencher un présage ; un front à 100 a son halo ; la frise montre les décisions du front. Au clavier : tous les boutons sont atteignables et nommés. En animations `aucune` : rien ne bouge.
- [ ] **Step 3 :** faire valider par le MJ les cinq teintes du thème holographique.
- [ ] **Step 4 :** suites complètes : `PYTHONUTF8=1 python -m unittest discover -s server/tests -v` et `npm --prefix app test` → tout passe.
- [ ] **Step 5 :** écrire la visite guidée (ce qui a changé, comment régler la chauffe, ce qui a disparu), la ligne du journal et la ligne de la feuille de route. Commit `docs: feuille de route, plan 7 Fronts en chaleur`.

### Task 7 : bascule avec le MJ (pas de code)

**Files :** aucun dans le dépôt.

- [ ] **Step 0 : sauvegarde d'abord.** Le nouveau serveur écrit dans le fichier de données dès son premier démarrage (`completer`). Avant de fusionner ou de relancer quoi que ce soit, copier le fichier de données réel et noter le chemin de la copie.
- [ ] **Step 1 : les deux serveurs sur le nouveau code.** Le serveur HTTP de l'appli et le serveur MCP de l'application Claude sont deux processus sur le même fichier. Un processus resté sur l'ancien code refuserait toute écriture d'un front entier (déclencher, bloquer, statut), car il ne connaît pas les trois nouveaux champs. Une décision créée par un processus resté sur l'ancien code ne baisse aucune chaleur, sans rien signaler. Il y a trois lanceurs à remettre sur le nouveau code : le serveur de l'appli, le serveur MCP de l'application Claude, et tout serveur lancé à la main (fenêtre `start-server.cmd` restée ouverte, ou serveur démarré par l'outil `lancer_serveur_foundry`), que l'appli adopte tel quel s'il répond déjà sur le port. Fusionner la branche, fermer toute fenêtre `start-server.cmd`, reconstruire et réinstaller l'appli (`npm run tauri build`), relancer l'appli **et** l'application Claude, puis vérifier les deux : `GET /campagne` contient `chaleurs`, et l'entrée MCP `control-room` expose `regler_chaleur`. Si `chaleurs` manque, un ancien serveur tient encore le port : le fermer et relancer l'appli.
- [ ] **Step 2 :** poser les chaleurs de départ de la spec § 6 avec `regler_chaleur` (`valeur`), front par front. Elles valent pour la date en jeu du moment.
- [ ] **Step 3 :** relire avec `lire_campagne` et montrer au MJ un tableau front, vitesse, chaleur. Corriger ce qu'il demande.
- [ ] **Step 4 :** rappeler au MJ le risque de la spec § 9 (environ huit jauges pleines par semaine en jeu si le Conseil ne fait rien) et le réglage « De froid à plein ».
