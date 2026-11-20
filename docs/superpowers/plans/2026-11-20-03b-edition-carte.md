# Plan 3b : Édition de la carte

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** finir la fonctionnalité du plan Carte et de la Réserve. Le MJ pose un lieu à la souris, supprime un lieu, édite les arrondissements, les quartiers et les factions de la carte, et range les unités par glisser-déposer. Un clic sur le centre de l'écran d'accueil ouvre la carte.

**Décisions du MJ (20/11/2026) :**
- **« Révéler la zone » est coupé.** Les joueurs continuent de voir tous les territoires et leur contrôle (choix du MJ du 14/11, `carte.mjs` du module). Aucun bouton de révélation de zone, et le champ `pj` des zones n'est jamais écrit par l'interface.
- **Le filtre des joueurs reste en deux copies** : `vueJoueurs` (application) et `filtrer` (module). Le test croisé `vue_joueurs_identique_au_module` les garde identiques. Pas de route `GET /carte/joueurs`. **Le module Foundry n'est pas modifié par ce plan.**
- **Clic sur le centre de l'orbite** : il ouvre le plan Carte (demande du MJ après le premier tour de l'application).

**Architecture :**
- **Aucun changement du serveur.** Les routes du plan 3a suffisent : `PUT /carte/<bloc>/<id>` crée ou remplace un élément, `DELETE /carte/lieux/<id>` et `DELETE /carte/factions/<id>` refusent un élément encore cité, avec un message qui nomme ce qui le cite. Le test serveur `test_ecrire_lieu` couvre déjà la création.
- **Interface** :
  - le mécanisme « rendu reporté pendant la frappe », recopié dans la Réserve, les Factions et la carte, est regroupé dans `app/src/outils/report.ts` ;
  - le formulaire d'un lieu (`carte-edition.ts`) devient le formulaire d'un élément de carte, qui sert aussi aux arrondissements et aux quartiers ;
  - la projection inverse et la recherche du quartier sous un point sont des fonctions pures de `domaine/carte.ts`.

**Tech Stack :** inchangée (Tauri 2, TypeScript strict sans framework, Vite, Vitest et jsdom).

**Spec :** `<vault>\Projets\Dev\Campaign Console\Conception.md`, § 7 (Réserve : « rangement à la souris et au clavier » ; Carte : « Lieux (ajout, modification, révélation), quartiers et arrondissements, factions et couleurs ») et § 9 (accessibilité). Avis : `<vault>\…\Avis de direction - Fable.md` (lignes 138, 143, 144 et A5).

Comportement de référence (`<vault>\…\Sauvegardes\2026-11-18\pages\`) :
- `paris-occulte.html` : `toLonLat`, `quAt`, `onMapClick` (pose), `renderArrPanel`, `renderQuPanel`, `renderFacPanel` ;
- `rolling-in-the-deep.html` : `wireDrag`, le `pointermove` qui suit, `endDrag`, `moveUnit`, et les classes CSS `.ughost`, `.dragging`, `.drop-before`, `.drop-after`, `.drop-end`.

**Hors de ce plan :** déplacer un lieu existant, éditer les tracés, l'hologramme 3D et le thème (plan 4), et la route `GET /carte/joueurs` (coupée, voir plus haut).

**Choix de Claude, à valider par le MJ en relisant :**
1. **Poser un lieu au clavier** : en mode pose, Entrée sur la carte pose le lieu au centre de la vue. Le MJ zoome et déplace d'abord la vue avec les flèches.
   - *Coût si c'est faux :* le clavier ne sert plus qu'à viser au centre.
2. **Un lieu neuf est toujours caché** (`pj: false`). On le révèle ensuite avec le bouton habituel.
3. **Supprimer demande deux clics** : « Supprimer le lieu », puis « Confirmer la suppression ». La même règle vaut pour les factions. La confirmation disparaît si on change de sélection.
4. **Le centre de l'orbite devient un bouton** seulement si un plan `carte` existe. L'orbite reçoit son identifiant en option et ne connaît toujours aucun plan par son nom.

## Global Constraints

- Tout ce qui était fixé aux plans 2 et 3a reste valable : CSP, port `30010`, variables de thème, textes en français, accessibilité v1, secret des joueurs, mots des types de lieu et des statuts de territoire, bornes `lon` de 2.15 à 2.55 et `lat` de 48.78 à 48.95.
- **Données de test inventées uniquement** : aucun nom de PNJ, de front, de faction ou de lieu de la campagne dans le dépôt (A7).
- **Conflits d'écriture** : chaque écriture part de la copie la plus récente du magasin. Une saisie refusée garde son texte et affiche le message du serveur dans `[role=alert]`. Une notification du magasin n'efface jamais un champ en cours de frappe. Un brouillon reste jusqu'à l'enregistrement réussi de son élément. Le magasin ne revient jamais à une version plus ancienne.
- **Zones** : l'interface n'écrit jamais `pj` d'un arrondissement ou d'un quartier ; elle renvoie la valeur reçue du serveur, ou `false` pour un élément absent.
- **Branche** : `plan-3b/edition-carte`, partie de `main`. Rien n'est poussé, et rien n'est fusionné sans l'accord du MJ.
- **Commandes de test :**
  - `cd app && npm test` (143 au départ, dont 1 sauté sans `CC_MODULE_FOUNDRY`) ;
  - `PYTHONUTF8=1 python -m unittest discover -s server/tests` (130, inchangé) ;
  - `cd app/src-tauri && cargo test` (18, inchangé).
- **Données réelles et outils MCP** : un sous-agent n'appelle **jamais** les outils MCP `control-room`, et ne lance jamais l'application ni le serveur sur les vraies données. Toute vérification dans l'application se fait à la tâche 8, par le coordinateur, sur une copie (`--donnees`).

## Review Focus

1. **Pose hors de Paris** : un point qui sort des bornes du serveur n'ouvre pas de formulaire et affiche « Hors de Paris : pose impossible ici. ». Un point dans les bornes mais hors de tout quartier (bois, banlieue) donne `arr: 0`. Tests `pose_hors_paris_refusee` et `pose_hors_quartier_arr_0` (tâche 5).
2. **Pose sous zoom** : un clic sur la carte zoomée donne les coordonnées du point visé, pas celles de la carte entière. Test `pose_sous_zoom` (tâche 5).
3. **Glisser la carte en mode pose** : un glisser au-delà de 4 px déplace la vue et ne pose rien. Test `glisser_ne_pose_pas` (tâche 5).
4. **Nom de lieu ou de faction déjà pris** : l'identifiant créé est unique (`nouvelId`), et un élément existant n'est jamais écrasé. Tests `id_unique_a_la_creation` (tâche 5) et `faction_id_unique` (tâche 6).
5. **Brouillon d'une zone pendant une écriture de Claude** : le texte tapé reste, et les champs non modifiés suivent le serveur. Test `brouillon_zone_garde` (tâche 4).
6. **Glisser une unité puis Échap** : rien n'est écrit et la carte reprend sa place. Test `echap_annule_glisse` (tâche 7).

---

### Task 1 : centre de l'orbite et message des Factions

**Files :**
- Modify : `app/src/orbite/orbite.ts`, `app/src/main.ts` (création de l'orbite), `app/src/theme.css` (`.centre`), `app/src/plans/factions.ts:51`
- Test : `app/src/orbite/orbite.test.ts`, `app/src/plans/factions.test.ts`

**Interfaces :**
- Produces : `new Orbite(racine, plans, magasin, options?: { centre?: string })`. `options.centre` est l'identifiant du plan que le centre ouvre.

1. Si `options.centre` désigne un plan qui a `ouvrir`, le centre est un `<button type="button" class="centre">` avec `aria-label="Ouvrir la carte"`. Son contenu (date, acte) passe dans un `<span aria-live="polite">` intérieur. Le clic, ou Entrée ou Espace (natifs du bouton), ouvre ce plan. Sinon, le centre reste un `div` sans rôle.
2. `main.ts` passe `{ centre: "carte" }`.
3. Le bouton garde l'apparence actuelle du centre : pas de bordure ni de fond de bouton, `cursor: pointer`, et un anneau de focus visible (`:focus-visible`, variable `--accent`).
4. Factions : avec 0 Tradition, la phrase devient « Aucune Tradition dans les données. » au lieu de « Sur 0 Traditions… ».

- [ ] **Step 1 : tests rouges**
  - `centre_ouvre_la_carte` : orbite avec un plan `carte` qui a `ouvrir` et `{ centre: "carte" }`. Un clic sur `.centre` donne `o.actif === "carte"`, et `.centre` est un `BUTTON` avec `aria-label` « Ouvrir la carte ».
  - `centre_inerte_sans_option` : sans option, `.centre` est un `DIV` et un clic laisse `o.actif === null`.
  - `factions_sans_tradition` : aucune direction du groupe « Traditions » → le texte contient « Aucune Tradition dans les données. » et pas « Sur 0 ».
- [ ] **Step 2 : lancer** `cd app && npx vitest run src/orbite src/plans/factions.test.ts` → les trois tests ÉCHOUENT.
- [ ] **Step 3 : implémenter**.
- [ ] **Step 4 : vérifier** `cd app && npm test` → PASS.
- [ ] **Step 5 : commit** `feat(app): un clic sur le centre ouvre la carte ; message sans Tradition`

### Task 2 : rendu reporté partagé

**Files :**
- Create : `app/src/outils/report.ts`, `app/src/outils/report.test.ts`
- Modify : `app/src/plans/reserve.ts`, `app/src/plans/factions.ts`, `app/src/plans/carte-edition.ts`

Les trois plans portent chacun une copie du même mécanisme : `reporte`, `saisieEnCours`, la microtâche après un clic et le `focusout` qui ne rend que si le focus quitte la zone. `fronts.ts` et `decisions.ts` (plan 2) gardent le leur.

**Interfaces :**
- Produces :
```ts
export interface Report {
  /** Une notification arrive : rend tout de suite, ou attend la fin de la frappe. */
  demander(): void;
  /** À appeler au début de chaque clic de la zone : le rendu en attente se fait après l'action (microtâche). */
  apresClic(): void;
  /** À appeler sur focusout : rend si un rendu attend et que le focus quitte la zone. */
  sortie(e: FocusEvent): void;
  /** À appeler au début de chaque rendu. */
  oublier(): void;
  readonly enAttente: boolean;
}
export function creerReport(zone: HTMLElement, rendre: () => void, saisieEnCours: () => boolean): Report;
```

- [ ] **Step 1 : tests rouges** dans `report.test.ts` :
  - `rend_tout_de_suite_sans_frappe` : `saisieEnCours` faux → `demander()` appelle `rendre` une fois.
  - `attend_pendant_la_frappe` : `saisieEnCours` vrai → `demander()` n'appelle pas `rendre`, et `enAttente` est vrai.
  - `rend_quand_le_focus_sort` : en attente, `sortie` avec un `relatedTarget` hors de la zone → `rendre` est appelé.
  - `pas_de_rendu_si_le_focus_reste` : en attente, `sortie` avec un `relatedTarget` dans la zone → `rendre` n'est pas appelé.
  - `clic_rend_apres_l_action` : en attente, `apresClic()` → pas de rendu synchrone, un rendu après `await Promise.resolve()`, et aucun si `oublier()` a été appelé entre-temps.
- [ ] **Step 2 : lancer** `cd app && npx vitest run src/outils/report.test.ts` → ÉCHOUE (module absent).
- [ ] **Step 3 : implémenter** `creerReport`, puis faire passer les trois plans dessus. Le code propre à chaque plan reste dans le plan : les saisies de mission de la Réserve, et les brouillons et écritures en cours de la carte. **Aucun test existant ne change.** Ce sont eux qui prouvent que le comportement est resté le même.
- [ ] **Step 4 : vérifier** `cd app && npm test` → PASS, avec le même nombre de tests que le départ, plus les 5 nouveaux.
- [ ] **Step 5 : commit** `refactor(app): rendu reporté pendant la frappe regroupé dans outils/report`

### Task 3 : domaine Carte, projection inverse et quartier sous un point

**Files :**
- Modify : `app/src/domaine/carte.ts`
- Test : `app/src/domaine/carte.test.ts`

**Interfaces :**
- Produces :
  - `versLonLat(x: number, y: number): [lon: number, lat: number]`, l'inverse exact de `versXY` (formule `toLonLat` de l'artefact) ;
  - `quartierEn(x: number, y: number): string | null` renvoie le code du quartier (clé de `GEO.qu`) dont le tracé contient le point, ou `null` ;
  - `dansBornes(lon: number, lat: number): boolean`, avec les bornes du serveur.

`quartierEn` ne peut pas utiliser `isPointInFill`, absent de jsdom. Les tracés de `paris-geo.json` ne contiennent que des commandes absolues `M`, `L` et `Z`. On les découpe en anneaux, puis on applique le test du rayon (règle pair-impair sur tous les anneaux du tracé). Les anneaux découpés sont gardés en mémoire au premier appel.

- [ ] **Step 1 : tests rouges**
  - `aller_retour_projection` : pour `(2.35, 48.86)`, `versLonLat(...versXY(2.35, 48.86))` redonne les deux valeurs à `1e-9` près.
  - `quartier_au_centre` : pour trois quartiers pris dans `GEO.qu`, `quartierEn(q.cx, q.cy)` renvoie leur code. Si un centre `cx, cy` tombe hors de son propre tracé (forme en croissant), on prend un autre quartier : le test choisit ceux dont le centre est intérieur.
  - `hors_de_paris` : `quartierEn(-1000, -1000)` renvoie `null`.
  - `bornes` : `dansBornes(2.35, 48.86)` est vrai, `dansBornes(2.6, 48.86)` et `dansBornes(2.35, 48.7)` sont faux.
- [ ] **Step 2 : lancer** `cd app && npx vitest run src/domaine/carte.test.ts` → ÉCHOUE.
- [ ] **Step 3 : implémenter**.
- [ ] **Step 4 : vérifier** `cd app && npm test` → PASS.
- [ ] **Step 5 : commit** `feat(app): projection inverse et quartier sous un point`

### Task 4 : formulaires des arrondissements et des quartiers

**Files :**
- Modify : `app/src/plans/carte-edition.ts`, `app/src/plans/carte.ts` (le panneau d'un arrondissement ou d'un quartier hors aperçu passe par l'édition), `app/src/plans/carte.css`
- Test : `app/src/plans/carte-edition.test.ts`

Le mécanisme du formulaire d'un lieu (brouillons par élément, écritures en cours, rendu reporté, saisie gardée en cas de refus) sert désormais à trois genres d'éléments. Les brouillons sont indexés par `"<bloc>:<id>"`.

**Interfaces :**
- Consumes : `creerReport` (tâche 2).
- Produces :
```ts
export type Cible = { bloc: "lieux"; id: string } | { bloc: "arrondissements"; id: string } | { bloc: "quartiers"; id: string };
export function panneauElement(el: HTMLElement, cible: Cible, k: Carte, ctx: ContexteEdition): void;
export function libererPanneau(el: HTMLElement): void; // remplace libererLieu
export function fermerEdition(el: HTMLElement): void;   // inchangé
```
  `panneauLieu(el, id, k, ctx)` reste en raccourci de `panneauElement(el, { bloc: "lieux", id }, k, ctx)`.

1. **Arrondissement** (référence `renderArrPanel`) :
   - titre « Paris N<sup>e</sup> » ou le `titre` des données, et le nom de l'arrondissement (`GEO.arr[n].nom`) au-dessus ;
   - champs : Contrôle (« À définir », puis les factions de la carte triées par `ordre`), Statut (« À définir », « En discussion », « Validé » ; une valeur inconnue des données apparaît telle quelle en première option), Titre de la fiche, Situation (`resume`), Lieux et repères de la campagne (`lieux`), Notes du MJ (`notes`) ;
   - un bouton « Enregistrer ». Il écrit `ecrireElementCarte("arrondissements", n, {...copie la plus récente, ...champs})` puis affiche « Arrondissement enregistré. ».
2. **Quartier** (référence `renderQuPanel`) :
   - mêmes règles, avec ces champs : Contrôle (première option « Comme l'arrondissement (X) », où X est le nom de la faction de l'arrondissement ou « À définir »), Statut, Titre, Situation, Notes du MJ ;
   - un quartier absent des données s'écrit avec `ar` et `nom` pris dans `GEO.qu[code]` et `pj: false` ;
   - message « Quartier enregistré. ».
3. Aucun bouton de révélation de zone (décision du MJ).
4. En aperçu joueurs, rien ne change : le panneau reste en lecture, à partir de `vueJoueurs`.

- [ ] **Step 1 : tests rouges**
  - `enregistrer_arrondissement` : on change Contrôle et Situation, puis Enregistrer → l'API factice reçoit `("arrondissements", "3", {...})` avec `pj` inchangé, et le statut affiche « Arrondissement enregistré. ».
  - `quartier_absent_cree` : quartier `"12"` absent des données → l'écriture contient `ar` et `nom` de `GEO.qu["12"]` et `pj: false`.
  - `statut_inconnu_garde` : un arrondissement de statut `"provisoire"` → la liste propose « provisoire » sélectionné, et l'enregistrer sans y toucher renvoie `"provisoire"`.
  - `brouillon_zone_garde` : on tape dans Notes, puis le magasin reçoit une carte plus récente où le `titre` de la zone a changé → Notes garde le texte tapé, et après la sortie du champ, Titre montre la nouvelle valeur.
  - `refus_garde_la_saisie` : l'API rejette avec `ErreurServeur("refus d'essai")` → le texte reste et `[role=alert]` contient « refus d'essai ».
  - `pas_de_bouton_reveler_zone` : aucun bouton dont le texte contient « Révéler » dans le panneau d'un arrondissement ou d'un quartier.
- [ ] **Step 2 : lancer** `cd app && npx vitest run src/plans/carte-edition.test.ts` → les nouveaux tests ÉCHOUENT, les anciens passent.
- [ ] **Step 3 : implémenter**.
- [ ] **Step 4 : vérifier** `cd app && npm test` → PASS.
- [ ] **Step 5 : commit** `feat(app): modifier les arrondissements et les quartiers`

### Task 5 : poser et supprimer un lieu

**Files :**
- Modify : `app/src/plans/carte.ts`, `app/src/plans/carte-edition.ts`, `app/src/plans/carte.css`
- Test : `app/src/plans/carte.test.ts`, `app/src/plans/carte-edition.test.ts`

**Interfaces :**
- Consumes : `versLonLat`, `quartierEn`, `dansBornes` (tâche 3) ; `nouvelId(nom, existants, "lieu")` (`domaine/ids.ts`) ; `panneauElement` (tâche 4) ; `api.supprimerElementCarte`.
- Produces : `pointCarte(svg: SVGSVGElement, vue: Vue, clientX: number, clientY: number): [x: number, y: number]` (exportée de `carte.ts`). Elle convertit un point de l'écran en coordonnées du plan, avec `svg.getBoundingClientRect()` et la vue courante.

1. **Mode pose** : un bouton « Poser un lieu » (`aria-pressed`) dans la barre d'outils, absent en aperçu. Pendant le mode pose :
   - `[role=status]` affiche « Clique sur la carte pour poser le lieu (Entrée : au centre de la vue, Échap : annuler). » ;
   - un clic sans glisser sur la carte pose le lieu au point visé ;
   - Entrée sur la carte (focus sur le SVG) pose le lieu au centre de la vue ;
   - Échap ou un second clic sur le bouton quitte le mode pose.
2. **Point posé** : `[lon, lat] = versLonLat(x, y)`.
   - Hors des bornes : `[role=alert]` affiche « Hors de Paris : pose impossible ici. », et le mode pose continue.
   - Sinon, le code du quartier est `quartierEn(x, y)`, et `arr` vaut `GEO.qu[code].ar`, ou `0` sans quartier.
   - Le panneau ouvre un **lieu brouillon** (identifiant interne `"__nouveau"`, jamais envoyé au serveur), avec les champs du formulaire d'un lieu, un nom vide et le type « Autre ». Un repère provisoire, distinct, s'affiche au point posé.
3. **« Créer le lieu »** : le nom est obligatoire (sinon `[role=alert]` « Le lieu a besoin d'un nom. »). L'identifiant est `nouvelId(nom, ids existants, "lieu")`. On écrit `ecrireElementCarte("lieux", id, {nom, type, faction, lon, lat, arr, texte, texte_joueurs, pj: false})`. Après le succès : la carte renvoyée passe par `appliquerCarte`, le lieu créé est sélectionné et le statut affiche « Lieu créé (caché aux joueurs). ». « Annuler » abandonne le brouillon.
4. **Supprimer** : dans le formulaire d'un lieu existant, « Supprimer le lieu », puis « Confirmer la suppression » (choix 3). Après le succès : `appliquerCarte`, sélection vide, brouillon du lieu oublié, statut « Lieu supprimé. ». Si le serveur refuse (par exemple un lieu où réside une unité), son message va dans `[role=alert]` et le lieu reste.

- [ ] **Step 1 : tests rouges.** Le SVG reçoit un `getBoundingClientRect` factice (`{left: 0, top: 0, width: GEO.W, height: GEO.H}`), pour qu'un pixel vaille une unité du plan à la vue pleine.
  - `pose_au_clic` : mode pose, clic au centre `cx, cy` d'un quartier connu → le formulaire « __nouveau » s'ouvre, et après saisie du nom « Lieu d'essai » puis « Créer le lieu », l'API reçoit `("lieux", "lieu-d-essai", {…, arr: GEO.qu[code].ar, pj: false})`. `lon` et `lat` valent `versLonLat(cx, cy)` à `1e-6` près.
  - `pose_sous_zoom` : vue `{x: 100, y: 100, w: GEO.W / 2, h: GEO.H / 2}`, clic au pixel `(0, 0)` → le point posé est `(100, 100)` dans le plan.
  - `pose_hors_paris_refusee` : un point qui donne une longitude au-delà de 2.55 → aucun formulaire, et le message « Hors de Paris : pose impossible ici. ».
  - `pose_hors_quartier_arr_0` : un point dans les bornes où `quartierEn` renvoie `null` → `arr: 0` dans l'écriture.
  - `glisser_ne_pose_pas` : en mode pose, `pointerdown` puis `pointermove` de 10 px puis `pointerup` → aucun formulaire, et la vue a bougé.
  - `id_unique_a_la_creation` : un lieu `lieu-d-essai` existe déjà → l'écriture utilise `lieu-d-essai-2`.
  - `entree_pose_au_centre` : mode pose, Entrée sur le SVG → point posé au centre de la vue.
  - `supprimer_en_deux_temps` : « Supprimer le lieu » n'appelle pas l'API, « Confirmer la suppression » appelle `supprimerElementCarte("lieux", id)`, puis le statut affiche « Lieu supprimé. ».
  - `suppression_refusee_affichee` : l'API rejette avec `ErreurServeur("lieu x encore cité par : unité Essai")` → `[role=alert]` contient ce message, et le lieu reste sélectionné.
  - `pas_de_pose_en_apercu` : en aperçu, pas de bouton « Poser un lieu ».
- [ ] **Step 2 : lancer** `cd app && npx vitest run src/plans/carte.test.ts src/plans/carte-edition.test.ts` → les nouveaux tests ÉCHOUENT.
- [ ] **Step 3 : implémenter**.
- [ ] **Step 4 : vérifier** `cd app && npm test` → PASS.
- [ ] **Step 5 : commit** `feat(app): poser un lieu à la souris ou au clavier, supprimer un lieu`

### Task 6 : factions de la carte

**Files :**
- Modify : `app/src/plans/carte.ts` (panneau « Factions »), `app/src/plans/carte.css`
- Create : `app/src/plans/carte-factions.ts`
- Test : `app/src/plans/carte-factions.test.ts`

Ce sont les factions de la **carte** (`carte.factions` : nom, couleur, groupe, motif, ordre), pas les directions du plan Factions (touche 3).

**Interfaces :**
- Consumes : `nouvelId(nom, existants, "faction")`, `api.ecrireElementCarte`, `api.supprimerElementCarte`, `creerReport` (tâche 2).
- Produces : `panneauFactions(el: HTMLElement, k: Carte, ctx: ContexteEdition & { api: Pick<Api, "ecrireElementCarte" | "supprimerElementCarte"> }): void`.

1. Une ligne par faction, triée par `ordre` puis par nom. Chaque ligne a :
   - une couleur (`<input type="color">`, `aria-label` « Couleur de <nom> ») et un nom ;
   - un bouton « Enregistrer » qui écrit `{...copie la plus récente, nom, couleur}`, avec le statut « Faction enregistrée. » ;
   - un bouton « Supprimer », puis « Confirmer la suppression ». Un refus du serveur (faction encore citée) va dans `[role=alert]`.
2. **« Nouvelle faction »** : couleur (par défaut `#8fa2ff`), nom obligatoire et groupe (liste des groupes déjà présents dans les factions de la carte, puis « Autres »). L'identifiant vient de `nouvelId(nom, ids existants, "faction")`, `ordre` vaut le plus grand `ordre` existant plus 1, et `motif` vaut `""`. Statut « Faction ajoutée. ».
3. En aperçu joueurs, le panneau reste la légende en lecture du plan 3a.
4. Un nom vide garde l'ancien nom (comme l'artefact) ; à la création, il est refusé avec « La faction a besoin d'un nom. ».

- [ ] **Step 1 : tests rouges**
  - `enregistrer_faction` : couleur `#112233` et nom « Faction Bêta » → l'API reçoit `("factions", id, {…, nom: "Faction Bêta", couleur: "#112233"})` avec `groupe`, `motif` et `ordre` inchangés.
  - `ajouter_faction` : nom « Nouvelle Essai », groupe « Autres » → id `nouvelle-essai`, `ordre` égal au plus grand + 1, `motif: ""`.
  - `faction_id_unique` : une faction `nouvelle-essai` existe déjà → id `nouvelle-essai-2`.
  - `supprimer_faction_refusee` : l'API rejette avec `ErreurServeur("faction f encore citée par : lieu Essai")` → le message va dans `[role=alert]`, et la ligne reste.
  - `nom_vide_refuse_a_la_creation` : « Ajouter » sans nom → aucun appel à l'API, et le message « La faction a besoin d'un nom. ».
  - `note_en_cours_preservee` : on tape un nom, puis le magasin reçoit une carte plus récente → le texte tapé reste.
- [ ] **Step 2 : lancer** `cd app && npx vitest run src/plans/carte-factions.test.ts` → ÉCHOUE.
- [ ] **Step 3 : implémenter**, puis brancher le panneau « Factions » de `carte.ts` dessus hors aperçu.
- [ ] **Step 4 : vérifier** `cd app && npm test` → PASS.
- [ ] **Step 5 : commit** `feat(app): modifier, ajouter et supprimer les factions de la carte`

### Task 7 : Réserve, glisser-déposer au pointeur

**Files :**
- Modify : `app/src/plans/reserve.ts`, `app/src/plans/reserve.css`
- Test : `app/src/plans/reserve.test.ts`

**Interfaces :**
- Consumes : `deplacer(unites, uid, groupe, avant)` (`domaine/reserve.ts`, déjà utilisée par ← et →) et les écritures de patchs d'unités déjà présentes dans `reserve.ts`.
- Produces : `ouvrirReserve(zone, m, api?, sous?: (x: number, y: number) => Element | null)`. `sous` vaut par défaut `document.elementFromPoint` ; les tests l'injectent, parce que jsdom n'a pas de mise en page.

Comportement de référence : `wireDrag`, `pointermove` et `endDrag` de l'artefact. Les boutons ← et → et la liste « Groupe » restent : ce sont les moyens au clavier.

1. Un `pointerdown` du bouton principal sur une carte d'unité, hors d'un champ, d'un bouton ou d'une liste, prépare un glisser. Au doigt, seule la poignée « ⠿ » (nouvelle, `aria-hidden`) le démarre.
2. Au-delà de **6 px**, un fantôme (clone de la carte, classe `fantome`, `position: fixed`, `pointer-events: none`) suit le pointeur. La carte d'origine prend la classe `glisse`.
3. Sous le pointeur (`sous(x, y)`) :
   - une autre carte reçoit `depot-avant` (moitié gauche) ou `depot-apres` (moitié droite) ;
   - le fond d'un groupe reçoit `depot-fin`.
4. `pointerup` sur une cible : `deplacer(...)`, puis l'écriture des patchs avec le message habituel. `pointerup` sans cible, `pointercancel` ou Échap : rien n'est écrit, et le fantôme et les classes disparaissent.
5. Une notification du magasin pendant un glisser est reportée à la fin du glisser.
6. Toute carte d'unité se glisse, comme toute unité se range avec ← et →. Le dépôt passe par la fonction interne `bouger(id, groupe, avant)` de `reserve.ts`, celle des flèches, et pas par une seconde copie des écritures.

- [ ] **Step 1 : tests rouges**, avec des `MouseEvent` de types `pointerdown`, `pointermove` et `pointerup` (`clientX`, `clientY`, `button: 0`) et `sous` injecté :
  - `glisser_change_de_groupe` : on glisse l'unité A sur le fond du groupe « Groupe B » → l'API reçoit un patch `{groupe: "Groupe B", ...}` pour A, et les `ordre` suivent `deplacer`.
  - `glisser_avant_une_carte` : on dépose A sur la moitié gauche de C → les patchs égalent ceux de `deplacer(unites, "A", groupeDe(C), "C")`.
  - `petit_mouvement_reste_un_clic` : 3 px de mouvement → aucun fantôme, aucune écriture.
  - `echap_annule_glisse` : glisser de 20 px, puis Échap, puis `pointerup` sur une cible → aucune écriture, et aucun élément `.fantome` dans le document.
  - `pas_de_glisser_depuis_un_bouton` : `pointerdown` sur ← → pas de glisser.
- [ ] **Step 2 : lancer** `cd app && npx vitest run src/plans/reserve.test.ts` → les nouveaux tests ÉCHOUENT.
- [ ] **Step 3 : implémenter**. Les écouteurs de `document` (`pointermove`, `pointerup`, `pointercancel`, `keydown`) sont nommés et retirés au nettoyage du plan.
- [ ] **Step 4 : vérifier** `cd app && npm test` → PASS.
- [ ] **Step 5 : commit** `feat(app): ranger les unités par glisser-déposer`

### Task 8 : vérification de bout en bout et vault (coordinateur)

Faite par le coordinateur, pas par un sous-agent.

- [ ] Les trois suites : `npm test` (avec `CC_MODULE_FOUNDRY` pointé sur le module pour lancer le test croisé), `unittest` et `cargo test`.
- [ ] Copie de `data.json` dans le bloc-notes de la session, et serveur sur cette copie (`--port 30077 --donnees <copie>`). Vérifier par HTTP :
  - qu'un lieu créé apparaît, et qu'il est caché ;
  - qu'un lieu supprimé disparaît, et qu'un lieu cité est refusé ;
  - qu'une faction ajoutée puis supprimée laisse les autres intactes ;
  - qu'un arrondissement enregistré garde son `pj`.
- [ ] Reconstruire l'installateur (`cd app && npm run tauri build`).
- [ ] Vault :
  - `Visite guidée - plan 3b.md`, avec une ligne ⏳ par vérification à faire par le MJ dans l'application ;
  - journal d'`Accueil Campaign Console.md` ;
  - jalon `.milestone/timeline.json` ;
  - feuille de route : ligne 3b reliée à ce plan, et « Révéler la zone » et le filtre serveur notés comme coupés.
- [ ] Demander au MJ l'accord pour fusionner `plan-3b/edition-carte` dans `main`.
