# Plan 8 : le camp de chaque arrondissement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** le serveur calcule à quel camp (Mages, Vampires, Garous, Technocratie) appartient chaque arrondissement, signale les égalités, et le MJ les tranche dans le plan Carte.

**Architecture :**
- Le serveur fait foi. Un nouveau module `server/camps.py` porte la règle, en fonctions pures sur le dict de la carte (modèle : `server/chaleur.py`). `Magasin.carte()` renvoie en plus `camps`, calculé à chaque lecture, jamais stocké.
- Le choix du MJ en cas d'égalité est un nouveau champ `camp` de l'arrondissement, écrit par la route existante `PUT /carte/arrondissements/<n>`.
- L'app ne recalcule rien : elle lit `camps`. Ce plan n'ajoute que le signalement (résumé de la carte « Carte ») et la liste pour trancher (fiche d'un arrondissement). Le dessin de la carte à l'accueil est au plan 9.

**Tech Stack :** Python 3.10+ (bibliothèque standard, `unittest`), TypeScript + Vitest (jsdom). Aucun nouveau paquet.

**Spec :** vault, `Projets/Dev/Campaign Console/Conception Socle visuel et deux thèmes.md`, § 2 « Camp d'un arrondissement ». Hors dépôt.

**Branche :** `plan-8-camps`, depuis `main`. Premier commit : ce fichier (`docs: plan 8, camps des arrondissements`).

## Global Constraints

- Aucune donnée de campagne dans le code ni dans les tests : factions, groupes et contrôles **inventés** (modèle : `CARTE` de `server/tests/test_server.py`).
- Un camp est la valeur `groupe` d'une faction de la carte. Le groupe `"Autres"`, un groupe vide, une faction inconnue et un contrôle vide ne comptent pour aucun camp.
- Un arrondissement `n` (1 à 20) a exactement quatre quartiers, de codes `4(n-1)+1` à `4n`. Un quartier absent des données, ou sans `controle`, prend le `controle` de son arrondissement.
- `camps` n'est jamais écrit dans le fichier de données.
- Serveur : bibliothèque standard ; chaque écriture passe par `Magasin._verrouille()` ; refus par `ValueError`, message en français qui nomme le champ.
- Un client qui ne connaît pas `camp` (module Foundry, synchronisation de Claude) ne doit jamais effacer un choix du MJ.
- Tout texte venu du serveur passe par `esc()` avant d'entrer dans le HTML. Interface et messages en français. Commits `type(portée): message en français`.

## Review Focus

1. **Synchronisation par un client ancien** : `PUT /carte` ou `synchroniser_carte` envoie des arrondissements sans champ `camp`. Le choix du MJ doit survivre. Test : `test_synchro_sans_camp_garde_le_choix` (Task 2).
2. **Carte relue puis renvoyée telle quelle** : un client renvoie ce que `GET /carte` lui a donné, donc avec la clé `camps`. Le serveur l'accepte et l'ignore. Test : `test_put_carte_avec_camps_relus` (Task 2).
3. **Choix périmé** : le MJ a tranché pour un camp qui n'est plus à égalité (un quartier a changé). Le calcul reprend la main et `tranche` vaut faux. Test : `test_choix_hors_egalite_ignore` (Task 1).
4. **Fichier de données d'avant ce plan, ou carte vide** : `carte()` répond, `camps` a vingt entrées neutres. Test : `test_carte_vide_vingt_neutres` (Task 1) et `test_donnees_sans_champ_camp` (Task 2).
5. **Serveur d'avant ce plan** (app plus récente que le serveur embarqué) : `camps` absent de la réponse. L'app n'affiche aucun signalement et ne lève rien. Test : `carte sans camps : aucun arrondissement à trancher` (Task 3).

---

### Task 1 : la règle (serveur)

**Files :**
- Create : `server/camps.py`
- Test : `server/tests/test_camps.py`

**Interfaces :**
- Produces (Python), dans `camps.py` :
  - `AUTRES = "Autres"`, `ARRONDISSEMENTS = range(1, 21)` ;
  - `codes_quartiers(n: int) -> range` : les quatre codes de l'arrondissement `n` ;
  - `camp_de(carte: dict, controle: str) -> str` : le groupe de la faction, ou `""` s'il ne compte pas ;
  - `camps(carte: dict) -> dict[str, dict]` : une entrée par arrondissement, clés `"1"` à `"20"`, de forme `{"camp": str | None, "egalite": list[str], "tranche": bool}`.
- Sens des champs : `camp` est le camp retenu ou `None` ; `egalite` liste, triée, les camps à égalité en tête (vide s'il y a un vainqueur net ou aucun quartier compté) ; `tranche` est vrai quand `camp` vient du choix du MJ.

- [ ] **Step 1 : écrire les tests qui échouent**, dans `server/tests/test_camps.py` (`unittest`), sur une carte inventée bâtie par un petit utilitaire `carte(arrs, quartiers)` avec trois factions `rouge` (groupe `Rouges`), `bleu` (groupe `Bleus`), `gris` (groupe `Autres`) :
  - `test_majorite_nette` : 3 quartiers `rouge`, 1 `bleu` → `{"camp": "Rouges", "egalite": [], "tranche": False}` ;
  - `test_quartier_sans_controle_herite` : arrondissement `bleu`, un seul quartier renseigné, `rouge` → `Bleus` (3 contre 1) ;
  - `test_quartier_absent_herite` : même résultat quand les trois autres quartiers manquent du dict ;
  - `test_autres_ne_compte_pas` : 2 `gris`, 1 `rouge`, 1 sans contrôle dans un arrondissement sans contrôle → `Rouges` ;
  - `test_egalite` : 2 `rouge`, 2 `bleu` → `{"camp": None, "egalite": ["Bleus", "Rouges"], "tranche": False}` ;
  - `test_egalite_tranchee` : même carte, arrondissement avec `"camp": "Bleus"` → `{"camp": "Bleus", "egalite": ["Bleus", "Rouges"], "tranche": True}` ;
  - `test_choix_hors_egalite_ignore` : 3 `rouge`, 1 `bleu`, `"camp": "Bleus"` → `Rouges`, `tranche` faux ; et 2 `rouge`, 2 `bleu`, `"camp": "Verts"` → `camp` `None` ;
  - `test_aucun_quartier_compte` : rien de renseigné → `{"camp": None, "egalite": [], "tranche": False}` ;
  - `test_carte_vide_vingt_neutres` : `camps({})` a les clés `"1"` à `"20"`, toutes neutres ;
  - `test_codes_quartiers` : `list(codes_quartiers(1)) == [1, 2, 3, 4]` et `list(codes_quartiers(20)) == [77, 78, 79, 80]` ;
  - `test_numerotation_du_trace` : lit `app/src/carte/paris-geo.json` et vérifie que chaque quartier `code` a `ar == (code - 1) // 4 + 1`.
- [ ] **Step 2 :** `python -m unittest server.tests.test_camps -v` → échec (module absent).
- [ ] **Step 3 : écrire `server/camps.py`.** Compter avec `collections.Counter` ; l'égalité se juge entre les camps qui ont le décompte maximal.
- [ ] **Step 4 :** même commande → tout passe.
- [ ] **Step 5 :** commit `feat(serveur): règle du camp d'un arrondissement`.

### Task 2 : `camps` dans la carte, champ `camp` de l'arrondissement (serveur)

**Files :**
- Modify : `server/control_room_server.py` (`Magasin.carte`, `remplacer_carte`, `ecrire_element_carte`, `valider_carte`, description de l'outil MCP `lire_carte`)
- Test : `server/tests/test_server.py` (classe `TestCarte`)

**Interfaces :**
- Consumes : `camps.camps(carte)` (Task 1).
- Produces : `GET /carte` et l'outil `lire_carte` renvoient `camps` ; un arrondissement porte `camp` (texte de 40 signes au plus, `""` par défaut).

- [ ] **Step 1 : tests qui échouent**, dans `TestCarte` :
  - `test_carte_renvoie_les_camps` : après `remplacer_carte(CARTE)`, `carte()["camps"]["18"] == {"camp": "Cercles", "egalite": [], "tranche": False}` et `len(carte()["camps"]) == 20` ;
  - `test_camps_jamais_stockes` : après la même écriture, `"camps"` n'est pas une clé de `self.m.lire()["carte"]` ;
  - `test_put_carte_avec_camps_relus` : `remplacer_carte(self.m.carte())` ne lève pas ;
  - `test_ecrire_camp_d_un_arrondissement` : `ecrire_element_carte("arrondissements", "18", {..., "camp": "Cercles"})` puis `carte()["arrondissements"]["18"]["camp"] == "Cercles"` ;
  - `test_camp_trop_long_refuse` : 41 signes → `ValueError` dont le message contient `camp` ;
  - `test_synchro_sans_camp_garde_le_choix` : un arrondissement a `camp` posé ; `remplacer_carte({"arrondissements": {"18": {"controle": "cercle"}}}, version_lue)` le conserve ; même chose par `ecrire_element_carte` avec un document sans clé `camp` ;
  - `test_camp_vide_efface_le_choix` : un document avec `"camp": ""` l'efface ;
  - `test_donnees_sans_champ_camp` : un fichier de données écrit à la main, arrondissement sans `camp` → `carte()` répond et `camps` est présent.
- [ ] **Step 2 :** `python -m unittest server.tests.test_server.TestCarte -v` → les nouveaux tests échouent. Le test existant `test_vide_puis_remplacee` compare la forme exacte de `carte()` : le mettre à jour pour qu'il attende aussi `camps` (vingt entrées neutres).
- [ ] **Step 3 : implémenter.**
  - `valider_carte` : `"camps"` rejoint les clés connues de la carte (ignoré) ; `"camp"` rejoint celles d'un arrondissement, validé par `texte(f"arrondissement {n} : camp", a.get("camp", ""), 40)`.
  - Conservation : une fonction `_garder_camps(avant: dict, arrs: dict) -> None` copie le `camp` stocké dans tout arrondissement entrant qui n'a pas la clé `camp`. Elle est appelée dans `remplacer_carte` et `ecrire_element_carte` avant `valider_carte`, sous le verrou.
  - `Magasin.carte()` ajoute `"camps": camps.camps(c)`.
  - Outil MCP `lire_carte` : sa description cite `camps` (camp calculé de chaque arrondissement, égalités à trancher).
- [ ] **Step 4 :** `python -m unittest discover -s server/tests -v` → tout passe.
- [ ] **Step 5 :** commit `feat(serveur): camps dans la carte, choix du MJ en cas d'égalité`.

### Task 3 : types et signalement à l'accueil (app)

**Files :**
- Modify : `app/src/types.ts`, `app/src/domaine/carte.ts`, `app/src/domaine/reduits.ts`, `app/src/domaine/essai.ts`
- Test : `app/src/domaine/carte.test.ts`, `app/src/domaine/reduits.test.ts`

**Interfaces :**
- Produces (`types.ts`) : `interface CampArrondissement { camp: string | null; egalite: string[]; tranche: boolean }` ; `Carte.camps?: Record<string, CampArrondissement>` ; `Arrondissement.camp?: string`.
- Produces (`domaine/carte.ts`) :
  - `campDe(k: Carte | null, n: string | number): CampArrondissement` : l'entrée du serveur, ou l'entrée neutre `{ camp: null, egalite: [], tranche: false }` ;
  - `aTrancher(k: Carte | null): number[]` : numéros des arrondissements sans camp et avec une égalité, triés par numéro ;
  - `ordinal(n: number): string` : `"1er"`, `"2e"`, `"20e"`.
- `vueJoueurs` recopie `camps`. Le test de parité avec le module Foundry (`vue_joueurs_identique_au_module`, sauté sans `CC_MODULE_FOUNDRY`) ne compare que `lieux`, `factions`, `arrondissements` et `quartiers` : il n'est pas touché, et `vueJoueurs` continue de ne recopier que `controle` et `titre` d'un arrondissement (jamais `camp`).

- [ ] **Step 1 : tests qui échouent.**
  - `carte.test.ts` : `aTrancher` renvoie `[7, 9, 13]` pour trois égalités données dans le désordre, ignore une égalité tranchée et un arrondissement neutre ; `carte sans camps : aucun arrondissement à trancher` (`aTrancher` renvoie `[]`, `campDe` l'entrée neutre, pour `k` nul et pour une carte sans `camps`) ; `ordinal(1) === "1er"`, `ordinal(9) === "9e"`.
  - `reduits.test.ts`, `resumeCarte` : sans égalité, `lignes` vaut `["40 lieux révélés sur 66"]` comme aujourd'hui (avec les nombres du test existant) ; une égalité Bleus/Rouges au 9e → `lignes[0] === "9e à trancher"`, `lignes[1] === "Bleus et Rouges à égalité"`, et le compte des lieux passe dans `chiffres` ; trois égalités → `lignes[0] === "3 arrondissements à trancher"`, `lignes[1] === "7e, 9e, 13e"`.
- [ ] **Step 2 :** `npm --prefix app test -- carte reduits` → échec.
- [ ] **Step 3 : implémenter** les trois fonctions et la nouvelle forme de `resumeCarte`. `essai.ts` : l'utilitaire de carte de test accepte `camps`.
- [ ] **Step 4 :** `npm --prefix app test` → tout passe ; `npm --prefix app run build` → pas d'erreur de types.
- [ ] **Step 5 :** commit `feat(app): arrondissements à trancher signalés à l'accueil`.

### Task 4 : trancher dans la fiche d'un arrondissement (app)

**Files :**
- Modify : `app/src/plans/carte-edition.ts` (bloc `arrondissements` : `champs`, formulaire, `doc`), `app/src/plans/carte.css` si une règle manque
- Test : `app/src/plans/carte-edition.test.ts`

**Interfaces :**
- Consumes : `campDe`, `ordinal` (Task 3) ; `Arrondissement.camp`.

- [ ] **Step 1 : tests qui échouent.**
  - `fiche d'un arrondissement à égalité` : la fiche montre un `select[data-champ="camp"]` dont les options sont, dans l'ordre, `""` (« À trancher ») puis les camps de `egalite` ; son libellé est « Camp (égalité) » ; une phrase dit « Bleus et Rouges à égalité ».
  - `fiche sans égalité` : pas de `select[data-champ="camp"]` ; la fiche écrit « Camp : Rouges », ou « Camp : aucun » pour un arrondissement neutre.
  - `enregistrer envoie le camp choisi` : choisir « Bleus » puis Enregistrer appelle `ecrireElementCarte("arrondissements", id, doc)` avec `doc.camp === "Bleus"`, les autres champs inchangés.
  - `enregistrer sans égalité n'envoie pas la clé camp` : le document envoyé n'a pas de clé `camp` (le serveur conserve alors le choix existant).
- [ ] **Step 2 :** `npm --prefix app test -- carte-edition` → échec.
- [ ] **Step 3 : implémenter.** `camp` rejoint `champs` du bloc `arrondissements` ; le formulaire place la ligne du camp juste sous « Contrôle » ; `doc` part de l'arrondissement lu (`...e`), qui peut déjà porter `camp` : il retire cette clé, puis ne la remet, avec la valeur de la liste, que si la fiche a montré la liste.
- [ ] **Step 4 :** `npm --prefix app test` → tout passe.
- [ ] **Step 5 : vérifier à l'écran**, sur une copie des données (jamais les vraies) : lancer un serveur d'essai sur un autre port avec `--donnees <copie>`, pointer `BASE` de `app/src/api.ts` dessus le temps de l'essai, trancher une égalité, constater que le résumé de l'accueil perd son signalement, puis **rétablir `BASE` avant tout commit**.
- [ ] **Step 6 :** commit `feat(app): le MJ tranche une égalité dans la fiche de l'arrondissement`.

### Task 5 : bascule

**Files :**
- Modify : `docs/superpowers/plans/2026-11-18-00-feuille-de-route.md` (ligne du plan 8)

- [ ] **Step 1 :** ajouter le plan 8 à la feuille de route, avec la consigne de bascule : les trois lanceurs du serveur (appli installée, serveur MCP de l'application Claude, `start-server.cmd`) doivent repartir sur le nouveau code, sinon `camps` manque.
- [ ] **Step 2 :** dire au MJ que le module Foundry peut désormais lire `camps` dans `GET /carte`, et que l'adapter est un chantier à part.
- [ ] **Step 3 :** commit `docs: feuille de route, plan 8`.
