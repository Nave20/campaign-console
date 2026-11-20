# Plan 4b : hologramme et habillage arcanique

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :**
- À l'accueil, le centre montre un **relief 3D réduit de Paris**, qui tourne lentement sous la date et l'acte, avec un anneau de runes autour.
- Le plan Carte gagne un **« Aperçu joueurs » en 3D**.
- L'application prend l'**habillage arcanique complet** : cadre de visée, lignes de balayage, panneaux à liseré lumineux, polices embarquées.

**Architecture :**
- `app/src/holo/scene.ts` (pur, testé) transforme une `Carte` en une scène à dessiner :
  - quartiers en volume, teintés par la faction qui les contrôle ;
  - contours des arrondissements, Seine, lieux.
- `app/src/holo/relief.ts` dessine cette scène avec three.js :
  - il ne sait que dessiner, mettre en pause et se détruire ;
  - il renvoie `null` quand WebGL manque, et l'appelant retombe alors sur l'existant.
- L'orbite (centre) et le plan Carte (aperçu) reçoivent la fabrique du relief par injection. Leurs tests utilisent un faux relief.
- L'habillage passe uniquement par `theme.css` et ses variables. Il n'y a qu'un petit élément décoratif (cadre de visée) dans `main.ts`.

**Tech Stack :**
- TypeScript strict, Vite, Vitest + jsdom ;
- `three` (rendu WebGL, empaqueté par Vite, jamais par un CDN) ;
- polices `@fontsource` (fichiers woff2 empaquetés).

**Spec :**
- vault `Projets/Dev/Campaign Console/Conception.md` : § 5 (centre et hologramme), § 7 « Carte » (C14), § 8 (apparence), § 9 (accessibilité), § 10 (contraintes) ;
- maquette validée par le MJ le 20/11 : vault `Projets/Dev/Campaign Console/Maquettes/4b-habillage.html`, **centre B « relief »** et Aperçu joueurs 3D ;
- feuille de route `docs/superpowers/plans/2026-11-18-00-feuille-de-route.md`, ligne 4b.

**Décision du MJ (20/11) :**
- le centre est le **relief stylisé** de la maquette (quartiers en volume, colonnes de lumière pour les lieux) ;
- ce n'est **pas** la ville en bâtiments du module Foundry.

Conséquence sur le § 10 (« deux niveaux de qualité du module ») : il n'y a qu'un seul niveau, léger par construction. La résolution est plafonnée à 1,5 et le rendu s'arrête dès qu'il n'est pas visible.

## Global Constraints

- **Aucune ressource externe à l'exécution :**
  - la CSP (`default-src 'self'`) reste inchangée ;
  - three.js et les polices sont empaquetés par Vite ;
  - aucune URL `googleapis`, `jsdelivr` ni `cdnjs` dans `app/dist`.
- **Paquets ajoutés** (le MJ les approuve en validant ce plan), installés avec `--save-exact` :
  - `three` et `@types/three` (dev), même version mineure ;
  - `@fontsource/im-fell-english-sc` ;
  - `@fontsource/noto-sans-runic`.

  Licences : MIT pour three, OFL pour les polices. Rien d'autre.
- **Le décor ne passe jamais sur les données** (§ 8). Runes, anneaux, lueurs et balayage sont en `aria-hidden="true"` et `pointer-events: none`, sous le texte. Date, acte et chiffres restent nets et contrastés.
- **Accessibilité (§ 9) :**
  - avec `prefers-reduced-motion: reduce`, il n'y a ni rotation automatique ni animation des anneaux : le relief est dessiné une fois, immobile ;
  - l'aperçu 3D se manipule au clavier ;
  - la couleur des factions n'est jamais la seule information : la légende des factions reste dans le panneau, et un quartier contrôlé est aussi plus haut.
- **Pause (§ 5) :** le relief du centre ne calcule rien quand un plan est ouvert, quand la fenêtre est cachée (`document.hidden`) ou quand le relief est détruit. Aucune boucle `requestAnimationFrame` ne tourne alors.
- **Thèmes :** toutes les couleurs du relief viennent des variables CSS (`--accent`) ou des couleurs des factions de la carte. Changer de thème recolore le relief sans le recréer.
- **Valeurs de la maquette validée** (unités du plan `GEO`, 1000 de large) :
  - groupe mis à l'échelle 0,62 et centré sur (500, 268), axe Y inversé ;
  - hauteur d'un quartier contrôlé 16, d'un quartier neutre 7 ;
  - Seine à z 18 ;
  - lieu : colonne de 60 de haut, centrée à z 46, rayon 1,6 ;
  - anneau au sol de rayon 330 à 334 ;
  - opacités : quartier contrôlé 0,2, neutre 0,07, arêtes 0,85, Seine 0,9, lieux 0,75, anneau 0,5 ; mélange additif ;
  - caméra : champ 32°, inclinaison initiale 0,64 rad, distance 940 au centre et 640 dans l'aperçu ;
  - rotation automatique 0,0016 rad par image.
- Pas de données de campagne dans le code ni dans les tests. Les cartes de test sont **inventées** (factions « essai-a », « essai-b », lieux « Lieu essai »). Les tracés de `paris-geo.json` (géographie publique) servent tels quels.
- Interface en français.
- Commits : `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Rien n'est poussé, rien n'est fusionné sans l'accord du MJ.

## Review Focus

1. **Carte absente ou incomplète.** Cas : serveur éteint (`m.carte` vaut null), aucune faction, quartier contrôlé par une faction supprimée, lieu aux coordonnées hors de Paris. Attendu : pas de plantage, couleur neutre, lieu ignoré, relief mis à jour dès que la carte arrive. Tests : Task 2 et Task 3.
2. **WebGL indisponible ou contexte perdu en cours de séance.** Attendu : le centre affiche la date seule, et l'aperçu retombe en 2D avec un message. Tests : Task 4 et Task 5, avec un faux relief.
3. **Ouvrir et fermer l'aperçu ou un plan à répétition.** Attendu : au plus un canevas dans la page, chaque relief créé est détruit, aucune boucle ne survit. Tests : Task 4 et Task 5.
4. **Changer de thème pendant que le relief tourne.** Attendu : les couleurs suivent sans recréer le relief. Test : Task 3 (`recolore_au_changement_de_theme`).
5. **Noms de lieux serrés dans l'aperçu.** Attendu : une étiquette qui en chevaucherait une autre est masquée, jamais superposée. Test : Task 2 (`etiquettes_sans_chevauchement`).

---

### Task 1 : polices embarquées et habillage arcanique

**Files :**
- Modify : `app/package.json`, `app/package-lock.json`, `app/src/main.ts`, `app/src/theme.css`, `app/src/main.test.ts`

**Interfaces :**
- Produces :
  - variables CSS `--police-runes`, `--balayage` (opacité des lignes de balayage), `--taille-coeur` (diamètre du centre) ;
  - classe `.cadre-visee` ;
  - le nom `"theme"` reste l'attribut `data-theme` de `<html>` (déjà en place).

- [ ] **Step 1 : installer** dans `app/` : `npm install --save-exact @fontsource/im-fell-english-sc @fontsource/noto-sans-runic`. Expected : les deux paquets apparaissent dans `dependencies`, avec des versions sans `^`.
- [ ] **Step 2 : test** dans `main.test.ts`. `cadre_de_visee_decoratif` : après `demarrer(racine, { interroger: false })`, `.zone-orbite .cadre-visee` existe, porte `aria-hidden="true"` et contient 4 éléments `i`. Lancer `npx vitest run src/main.test.ts`. Expected : FAIL.
- [ ] **Step 3 : implémenter.**
  - `main.ts` importe `@fontsource/im-fell-english-sc` et `@fontsource/noto-sans-runic`, puis ajoute le cadre de visée dans `.zone-orbite`.
  - `theme.css`, d'après la maquette :
    - `--police-runes: "Noto Sans Runic", serif` ;
    - lignes de balayage sur `body::before` (`repeating-linear-gradient`, 1 px tous les 4 px, couleur `--accent` à 7 %, `opacity: var(--balayage)`, valeur 0.28, `pointer-events: none`) ;
    - cadre de visée : 4 coins de 26 px, trait de 2 px `--accent`, opacité 0.65 ;
    - `.panneau::before` : liseré lumineux de 2 px sur 38 % du haut, avec la lueur `--accent` ;
    - `.panneau::after` : petit coin de 10 px en bas à droite ;
    - titres des plans en `--police-titre`. En thème holographique : majuscules et `letter-spacing: .1em`, et `.runes` est masqué.
  - Rien de décoratif ne capte la souris.
- [ ] **Step 4 :** `npx vitest run` puis `npm run build`. Expected : tous les tests passent. `app/dist/assets` contient des `.woff2`. `grep -rE "googleapis|jsdelivr|cdnjs" app/dist` ne trouve rien.
- [ ] **Step 5 : commit** `feat(app): polices embarquées et habillage arcanique`.

### Task 2 : scène de Paris (pure)

**Files :**
- Create : `app/src/holo/scene.ts`, `app/src/holo/scene.test.ts`
- Modify : `app/src/domaine/carte.ts` (exporter le découpage en anneaux existant sous le nom `anneaux`)

**Interfaces :**
- Consumes : `GEO`, `controleQuartier`, `versXY`, `dansBornes`, `anneaux` (`domaine/carte.ts`), type `Carte`.
- Produces :
  - `type Point = [x: number, y: number]` (coordonnées du plan `GEO`) ;
  - `interface ZoneRelief { code: string; anneaux: Point[][]; couleur: string | null; hauteur: number }` (`couleur` null = neutre ; `hauteur` 16 si contrôlé, 7 sinon) ;
  - `interface LieuRelief { id: string; nom: string; x: number; y: number }` ;
  - `interface SceneParis { quartiers: ZoneRelief[]; contours: Point[][]; seine: Point[]; lieux: LieuRelief[] }` ;
  - `construireScene(k: Carte | null, lieux: "reveles" | "tous"): SceneParis`. Avec `"reveles"`, seuls les lieux `pj` sont gardés ; avec `"tous"`, tous les lieux le sont (l'aperçu passe `vueJoueurs(k)`). Une carte null donne tous les quartiers neutres et aucun lieu.
  - `interface Boite { x: number; y: number; l: number; h: number }` ;
  - `etiquettesVisibles(boites: Boite[], marge = 4): boolean[]` : glouton dans l'ordre reçu ; une boîte qui chevauche, marge comprise, une boîte déjà gardée est masquée.

- [ ] **Step 1 : tests** dans `scene.test.ts`, avec une carte inventée : factions `essai-a` (`#123456`) et `essai-b`, un quartier réel de `GEO.qu` contrôlé par `essai-a`, et 3 lieux (un révélé, un caché, un hors bornes).
  - `quartier_controle_teinte_et_haut` : la couleur vaut `#123456` et la hauteur 16 ; les autres sont `null` et 7.
  - `controle_herite_de_l_arrondissement` : un quartier sans contrôle dont l'arrondissement est tenu par `essai-b` prend la couleur de `essai-b`.
  - `faction_supprimee_neutre` : un contrôle vers une faction absente donne `null` et 7.
  - `carte_absente` : `construireScene(null, "reveles")` donne autant de quartiers que `GEO.qu`, tous neutres, et `lieux` vide.
  - `lieux_reveles_seulement` puis `lieux_tous` : 1 lieu puis 2 lieux (celui hors bornes est toujours ignoré), et les coordonnées valent `versXY(lon, lat)`.
  - `contours_et_seine` : autant de contours que `GEO.arr` ; la Seine compte au moins 10 points.
  - `etiquettes_sans_chevauchement` : `[{0,0,50,10},{30,5,50,10},{100,0,50,10}]` donne `[true,false,true]`, et deux boîtes distantes de 3 px avec une marge de 4 donnent `[true,false]`.
- [ ] **Step 2 :** `npx vitest run src/holo/scene.test.ts`. Expected : FAIL (module absent).
- [ ] **Step 3 : implémenter** `scene.ts`.
- [ ] **Step 4 :** relancer. Expected : PASS. Puis `npx vitest run` et `npx tsc --noEmit` : tout passe.
- [ ] **Step 5 : commit** `feat(app): scène de Paris pour le relief 3D`.

### Task 3 : relief three.js

**Files :**
- Modify : `app/package.json`, `app/package-lock.json`
- Create : `app/src/holo/relief.ts`, `app/src/holo/relief.test.ts`

**Interfaces :**
- Consumes : `SceneParis`, `etiquettesVisibles` (Task 2).
- Produces :
  - `interface OptionsRelief { mode: "centre" | "apercu"; surPerte?: () => void }`.
    - `"centre"` : distance 940, rotation automatique, aucune interaction, aucun nom.
    - `"apercu"` : distance 640, pas de rotation automatique, noms des lieux, souris et clavier.
  - `interface Relief { maj(s: SceneParis): void; pause(p: boolean): void; zoomer(sens: 1 | -1): void; recentrer(): void; detruire(): void }` ;
  - `type FabriqueRelief = (boite: HTMLElement, o: OptionsRelief) => Relief | null` ;
  - `export const creerRelief: FabriqueRelief` ;
  - `boucleActive(e: { pause: boolean; cache: boolean; detruit: boolean; tourne: boolean; sale: boolean }): boolean` (pure) : vrai si ni pause, ni cache, ni détruit, et `tourne || sale`.

- [ ] **Step 1 : installer** `npm install --save-exact three` et `npm install --save-exact --save-dev @types/three`, à la même version mineure. Expected : version sans `^`.
- [ ] **Step 2 : tests** dans `relief.test.ts` :
  - `boucle_active` : la table de vérité de `boucleActive`. En pause, caché ou détruit : faux. Sinon, vrai si `tourne` ou `sale`, faux si aucun des deux.
  - `sans_webgl_null` : sous jsdom, `creerRelief(div, { mode: "centre" })` renvoie `null` et `div` reste vide (aucun canevas laissé).
  - `recolore_au_changement_de_theme` : `creerRelief` accepte en troisième paramètre, réservé aux tests, `moteur?: () => MoteurMinimal`, avec `MoteurMinimal { rendre(): void; couleurAccent(c: string): void; taille(l: number, h: number): void; liberer(): void }`. Avec un faux moteur, changer `document.documentElement.dataset.theme` puis attendre une micro-tâche appelle `couleurAccent` avec la valeur courante de `--accent`. `detruire()` appelle `liberer()` une fois et coupe l'observation.

  Lancer `npx vitest run src/holo/relief.test.ts`. Expected : FAIL.
- [ ] **Step 3 : implémenter** `relief.ts`.
  - **Création du rendu :** `WebGLRenderer({ antialias: true, alpha: true })` dans un `try`. Un échec ou l'absence de contexte renvoie `null` après avoir retiré le canevas.
  - **Résolution et taille :** `setPixelRatio(Math.min(devicePixelRatio, 1.5))`. La taille suit `boite` (`ResizeObserver`, sinon une fois).
  - **Objets :** pour chaque quartier, `ExtrudeGeometry` (sans biseau) et `EdgesGeometry(g, 30)`. Contours, Seine, colonnes de lieux et anneau au sol suivent les valeurs des Global Constraints. Les objets neutres prennent `--accent`.
  - **Mise à jour :** `maj` libère les anciennes géométries et matériaux avant de reconstruire.
  - **Thème :** un `MutationObserver` sur l'attribut `data-theme` de `<html>` relit `--accent`.
  - **Mouvement :** `matchMedia("(prefers-reduced-motion: reduce)")` coupe la rotation automatique. `visibilitychange` alimente `cache`.
  - **Perte du contexte :** `webglcontextlost` appelle `surPerte`.
  - **Mode aperçu :**
    - glisser à la souris : x tourne de 0,006 rad par pixel ; y incline de 0,004 rad par pixel, borné entre 0,35 et 1,45 ;
    - la boîte reçoit `tabindex="0"`, `role="img"` et `aria-label="Aperçu 3D de Paris : flèches pour tourner et incliner, plus et moins pour zoomer"` ;
    - clavier : ← → tournent de 15°, ↑ ↓ inclinent de 0,1, + et − zooment ;
    - `zoomer` multiplie la distance par 0,85 ou 1/0,85, bornée entre 380 et 1100 ; `recentrer` remet la rotation, l'inclinaison et la distance initiales ;
    - noms : des `span.nom-lieu` en `aria-hidden` projetés au-dessus des colonnes et filtrés par `etiquettesVisibles`. La liste lisible des lieux reste celle du panneau.
  - **Boucle :** une seule chaîne `requestAnimationFrame`, relancée seulement quand `boucleActive` redevient vrai.
- [ ] **Step 4 :** `npx vitest run` et `npx tsc --noEmit`. Expected : tout passe.
- [ ] **Step 5 : commit** `feat(app): relief 3D de Paris (three.js)`.

### Task 4 : centre de l'accueil

**Files :**
- Modify : `app/src/orbite/orbite.ts`, `app/src/orbite/orbite.test.ts`, `app/src/main.ts`, `app/src/theme.css`

**Interfaces :**
- Consumes : `FabriqueRelief`, `Relief` (Task 3), `construireScene` (Task 2).
- Produces : `new Orbite(racine, plans, magasin, { centre?: string; relief?: FabriqueRelief })`. `main.ts` passe `creerRelief`. Sans `relief`, le centre reste comme aujourd'hui.

Structure du centre :
- un conteneur `.coeur` (`aria-hidden="true"`, `pointer-events: none`) contient :
  - le SVG des anneaux : graduations, anneau pointillé, et un `text.runes` sur un `textPath` circulaire avec la suite de la maquette ;
  - le `div.coeur-relief` qui reçoit le relief ;
- le bouton `.centre` (date et acte), au-dessus, garde son `aria-label` et son comportement ;
- taille `var(--taille-coeur)`, qui vaut `min(470px, 52vh, 40vw)` ;
- les anneaux tournent en CSS (70 s et 110 s en sens inverse), sauf avec `prefers-reduced-motion`.

- [ ] **Step 1 : tests** dans `orbite.test.ts`, avec un faux relief qui enregistre ses appels (`maj`, `pause`, `detruire`) :
  - `relief_cree_au_centre` : la fabrique est appelée une fois, avec `.coeur-relief` et `{ mode: "centre" }`. `.coeur` a `aria-hidden="true"`, et `.coeur .runes` existe.
  - `relief_en_pause_plan_ouvert` : `ouvrir("x")` appelle `pause(true)`, puis `accueil()` appelle `pause(false)`.
  - `relief_suit_la_carte` : quand le magasin reçoit une carte inventée et prévient ses abonnés, `maj` reçoit une scène dont un quartier a la couleur de `essai-a`. Aucune nouvelle `maj` n'a lieu si la carte n'a pas changé (même objet).
  - `relief_detruit` : `detruire()` de l'orbite appelle `detruire()` du relief une fois.
  - `sans_webgl_date_seule` : une fabrique qui renvoie `null` ne casse rien ; la date reste affichée et le bouton du centre ouvre toujours la carte.
  - `centre_ouvre_la_carte` existant : il passe toujours.
- [ ] **Step 2 :** `npx vitest run src/orbite`. Expected : les nouveaux tests échouent.
- [ ] **Step 3 : implémenter.** La perte du contexte (`surPerte`) détruit le relief et laisse la date seule.
- [ ] **Step 4 :** `npx vitest run` et `npx tsc --noEmit`. Expected : tout passe.
- [ ] **Step 5 : commit** `feat(app): hologramme de Paris au centre de l'accueil`.

### Task 5 : Aperçu joueurs en 3D

**Files :**
- Modify : `app/src/plans/carte.ts`, `app/src/plans/carte.test.ts`, `app/src/plans/carte.css`, `app/src/plans.ts`

**Interfaces :**
- Consumes : `FabriqueRelief` (Task 3), `construireScene` (Task 2), `vueJoueurs` (existant).
- Produces : `ouvrirCarte(zone, m, api = defautApi, relief: FabriqueRelief | null = null)`. `plans.ts` passe `creerRelief`. Avec `null` (tests existants), l'aperçu reste en 2D comme aujourd'hui.

**Comportement en aperçu :**
- un `div.carte-apercu-3d` prend la place de `.carte-plan-svg` (qui reçoit `hidden`) et reçoit le relief en `{ mode: "apercu" }` ;
- `maj(construireScene(vueJoueurs(k), "tous"))` à l'ouverture, puis à chaque changement de la carte ;
- les boutons + / − / Recentrer pilotent `zoomer` et `recentrer` ;
- le panneau (légende des factions, recherche, fiche d'un lieu) fonctionne comme avant.

**Sortie de l'aperçu ou fermeture du plan :** le relief est détruit et la 2D réapparaît.

**Repli :** si la fabrique renvoie `null` ou si `surPerte` est appelé, l'aperçu repasse en 2D. Le statut affiche alors « Aperçu 3D indisponible : affichage en 2D. ».

- [ ] **Step 1 : tests** dans `carte.test.ts`, avec un faux relief :
  - `apercu_3d_remplace_le_plan` : après un clic sur « Aperçu joueurs », la fabrique est appelée avec `.carte-apercu-3d` et `{ mode: "apercu" }`. `.carte-plan-svg` est `hidden`. La scène reçue par `maj` ne contient que les lieux révélés de la carte inventée.
  - `apercu_suit_la_carte` : une nouvelle carte du magasin déclenche une nouvelle `maj`.
  - `sortie_apercu_detruit` : un second clic appelle `detruire()` une fois, et `.carte-plan-svg` n'est plus `hidden`.
  - `apercu_repete_sans_fuite` : 5 allers-retours donnent 5 créations et 5 destructions, avec au plus un `.carte-apercu-3d` non vide à tout moment.
  - `fermeture_detruit` : la fonction de nettoyage du plan, appelée en plein aperçu, détruit le relief.
  - `sans_webgl_reste_2d` : une fabrique qui renvoie `null` laisse la 2D visible, et `[role=status]` contient « Aperçu 3D indisponible ».
  - `perte_contexte_retour_2d` : appeler `surPerte` repasse en 2D avec le même message, toujours en aperçu (bouton `aria-pressed="true"`).
  - `zoom_en_apercu` : + / − / Recentrer appellent `zoomer(1)`, `zoomer(-1)` et `recentrer()`.
  - Les tests existants de l'aperçu (sans fabrique) passent inchangés.
- [ ] **Step 2 :** `npx vitest run src/plans/carte.test.ts`. Expected : les nouveaux tests échouent.
- [ ] **Step 3 : implémenter.** `carte.css` : `.carte-apercu-3d`, de même taille que le plan 2D (hauteur `min(62vh, 560px)`), avec un focus visible et le style `.nom-lieu` de la maquette.
- [ ] **Step 4 :** `npx vitest run` et `npx tsc --noEmit`. Expected : tout passe.
- [ ] **Step 5 : commit** `feat(app): Aperçu joueurs en 3D dans le plan Carte`.

### Task 6 : vérification à l'écran et livraison

**Files :**
- Modify : `docs/superpowers/plans/2026-11-18-00-feuille-de-route.md` (ligne 4b)
- Vault : `Visite guidée - plan 4b.md`, journal d'`Accueil Campaign Console.md`, `.milestone/timeline.json`

- [ ] **Step 1 : écran réel.**
  1. Lancer le serveur sur une **copie** des données (`--donnees`), puis `npm run dev`.
  2. Ouvrir l'interface dans le panneau navigateur, en 1536 × 864.
  3. Comparer à la maquette en thème arcanique, puis holographique :
     - le centre tourne, et les runes ne sont visibles qu'en arcanique ;
     - ouvrir un plan arrête le relief (vérifier dans la console qu'aucune image n'est calculée) ;
     - l'aperçu 3D se manipule à la souris et au clavier ;
     - les noms des lieux ne se chevauchent pas.
  4. Avec l'émulation « réduire les animations », rien ne tourne.

  Captures jointes à la visite guidée. Tout écart avec la maquette est corrigé, et chaque correction a son test quand elle touche la logique.
- [ ] **Step 2 :** `npx vitest run`, `npx tsc --noEmit`, `cargo test` (cœur Rust inchangé), tests du serveur. Expected : tout passe.
- [ ] **Step 3 :** reconstruire l'installateur (`npm run tauri build`). En cas d'« Accès refusé (os error 5) » de Windows, relancer depuis PowerShell.
- [ ] **Step 4 : mettre à jour la documentation.**
  - Feuille de route : ligne 4b → « Réalisé le JJ/MM (branche `plan-4b/hologramme`) ».
  - Vault : visite guidée en tableaux ✅/⏳, avec les essais du MJ en ⏳ :
    - le centre pendant une séance avec Foundry ouvert ;
    - l'aperçu comparé à ce que voit un joueur ;
    - la lisibilité des deux thèmes.
  - Vault : ligne de journal et jalon dans `timeline.json`.
- [ ] **Step 5 : commit** `docs: feuille de route, plan 4b réalisé`.
