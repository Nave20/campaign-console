# Plan 9 : socle visuel, deux thèmes, nouvel accueil Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** l'app prend un socle visuel sobre (quatre tailles de texte, bordures neutres, surfaces opaques), deux thèmes neufs (« Plan de Paris » et « Carte du ciel ») à la place d'arcanique et d'holographique, et un accueil où les cartes sont sur un vrai cercle autour d'un Paris à plat colorié par camp.

**Architecture :**
- Le socle vit dans `app/src/theme.css`. **Les noms de variables existants sont gardés** (`--liseré`, `--panneau`, `--accent-2`, `--lueur`…) et changent de valeur : les 49 usages de `--liseré` deviennent neutres sans toucher aux CSS des plans. Un test lit les CSS et interdit toute taille de texte ou tout rayon hors du socle.
- L'accueil : `orbite/disposition.ts` calcule le cercle (fonctions pures) ; un nouveau module `orbite/paris.ts` dessine Paris en SVG à partir de `Carte.camps` (plan 8) ; l'orbite n'utilise plus le relief three.js. Le relief reste dans le plan Carte : three.js reste dans l'app.
- Les fonds : un nouveau module `fond/fond.ts` produit le SVG du fond de chaque thème (fonctions pures, tirage d'étoiles à graine fixe), posé derrière `#app` et redessiné quand la fenêtre, le thème ou le cercle changent.

**Tech Stack :** TypeScript + Vite + Vitest (jsdom), CSS. Un nouveau paquet : `@fontsource/barlow-condensed` (même famille de paquets que les deux polices déjà installées, version épinglée). Rien côté Python ni Rust.

**Spec :** vault, `Projets/Dev/Campaign Console/Conception Socle visuel et deux thèmes.md` (à lire en entier). Maquette de référence : vault, `Projets/Dev/Campaign Console/Maquettes/8-deux-themes-accueil.html`, variante « Aplats » (les autres variantes de signalétique sont écartées). **Là où la maquette et la spec diffèrent, la spec l'emporte.**

**Prérequis :** plan 8 fusionné (`Carte.camps`, `campDe`). Sans lui, la carte du centre s'affiche neutre.

**Branche :** `plan-9-socle`, depuis `main` après le plan 8. Premier commit : ce fichier (`docs: plan 9, socle visuel et deux thèmes`).

## Global Constraints

- Tailles de texte : `--t-xs` 12 px, `--t-sm` 14 px, `--t-md` 16 px, `--t-xl` 24 px, `--t-affiche` 40 px (date de l'accueil seulement). `--taille-base` vaut 14 px. Aucune autre taille, dans aucune CSS de `app/src`.
- Rayon : `var(--rayon)` (4 px), `50%` pour un rond, ou `0`. Aucun autre.
- Thèmes : `plan` (libellé « Plan de Paris », thème par défaut) et `ciel` (« Carte du ciel »). Les chaînes `arcanique` et `holographique` disparaissent de `app/src`. Un thème mémorisé inconnu retombe sur `plan`.
- Valeurs des thèmes : tableau de la Task 1, copié de la maquette 8. Couleurs des camps : Vampires `#d0405a`, Mages `#8a72f0`, Garous `#35b070`, Technocratie `#b9c1cc`, autre `#7f7f86`.
- L'accent sert aux titres, à la sélection et au focus. Une bordure n'est jamais de la couleur d'accent, sauf le focus et l'élément choisi.
- Décor retiré : lignes de balayage (`body::before`), cadre de visée, coin décoratif des panneaux, `--lueur`, ombres internes, `text-shadow`.
- Jamais la couleur seule : la carte des camps porte les numéros d'arrondissement et une légende ; un arrondissement à trancher est hachuré **et** annoncé en texte dans la carte « Carte ».
- Rien d'animé quand `data-animation` vaut `aucune` ; l'allumage d'un arrondissement qui change et la rotation des anneaux ne jouent qu'en `complete` ; `prefers-reduced-motion` coupe tout.
- Fenêtre : 1400 × 900 par défaut, 1100 × 700 au minimum. À ces deux tailles, aucune carte de l'accueil n'en chevauche une autre, ne touche le cœur ni ne sort de la scène.
- Tout texte venu du serveur passe par `esc()`. Interface en français. Commits `type(portée): message en français`.
- Hors périmètre : rail latéral et « lecture d'abord » des plans ouverts (plan 10) ; la disposition d'un plan ouvert (`dispositionOuverte`) ne change pas.

## Review Focus

1. **Serveur sans `camps`, ou carte pas encore lue** : le centre montre Paris en neutre, sans hachures, et ne lève rien. Test : `Paris sans camps : vingt arrondissements neutres` (Task 5).
2. **Camp inconnu du thème** (le MJ crée un groupe « Fées ») : l'arrondissement prend la couleur `--camp-autre` et la légende ajoute « Fées ». Test : `camp inconnu : couleur de repli et légende` (Task 5).
3. **Première lecture de la carte** : aucun arrondissement ne s'allume au premier rendu ; seul un changement après un rendu prêt l'allume. Test : `pas d'allumage au premier rendu` (Task 5).
4. **Fenêtre minimale et nombre de plans différent de huit** : pas de chevauchement à 1072 × 627 avec huit plans, ni avec six, sept ou douze plans à 1372 × 827. Test : `cercle : aucune carte n'en chevauche une autre` (Task 4).
5. **Thème mémorisé d'avant ce plan** (`arcanique` dans le stockage local) : l'app démarre en `plan`. Test : `thème mémorisé inconnu : plan` (Task 1).

---

### Task 1 : jetons du socle et deux thèmes

**Files :**
- Modify : `app/src/theme.css` (blocs `:root`), `app/src/main.ts` (`THEMES`, libellés, imports de polices), `app/package.json`
- Test : `app/src/socle.test.ts` (nouveau), `app/src/main.test.ts`

**Interfaces :**
- Produces (CSS, sur `:root`) : les variables existantes, plus `--trait`, `--surface-2`, `--surface-3`, `--t-xs`, `--t-sm`, `--t-md`, `--t-xl`, `--t-affiche`, `--rayon`, `--graisse-titre`, `--casse-titre`, `--approche-titre`, `--cadre-carte`, `--carte-plein`, `--camp-vampires`, `--camp-mages`, `--camp-garous`, `--camp-technocratie`, `--camp-autre`.
- Produces (`main.ts`) : `export const THEMES = ["plan", "ciel"] as const` ; `export const LIBELLES_THEME: Record<(typeof THEMES)[number], string>`.

Valeurs par thème :

| Variable | `plan` | `ciel` |
|---|---|---|
| `--fond` | `#0a0d0e` | `#07070a` |
| `--fond-2` | `#0a0d0e` | `#07070a` |
| `--panneau` | `#12171a` | `#121216` |
| `--surface-2` | `#182024` | `#19191e` |
| `--surface-3` | `#222c31` | `#24242b` |
| `--trait` | `rgba(236,231,218,.12)` | `rgba(236,230,214,.10)` |
| `--liseré` | `rgba(236,231,218,.24)` | `rgba(236,230,214,.18)` |
| `--texte` | `#ece7da` | `#ece6d6` |
| `--texte-doux` | `#9ea9a8` | `#a5a3a8` |
| `--accent` | `#ece7da` | `#d4af37` |
| `--accent-2` | `#ece7da` | `#d4af37` |
| `--clair` | `#ffffff` | `#ffe08a` |
| `--police-titre` | `"Barlow Condensed", "Bahnschrift", "Segoe UI", sans-serif` | `"IM Fell English SC", Georgia, serif` |
| `--graisse-titre` | `600` | `400` |
| `--casse-titre` | `uppercase` | `none` |
| `--approche-titre` | `0.11em` | `0.04em` |
| `--coin` | `0px` | `14px` |
| `--cadre-carte` | `inset 0 0 0 1px var(--liseré)` | `none` |
| `--carte-plein` | `0.58` | `0.46` |

Communs aux deux : `--lueur: none`, `--rayon: 4px`, les cinq tailles, les cinq couleurs de camp. Les couleurs de chaleur, de tendance, d'attitude, `--alerte`, `--declenche`, `--ok`, `--bloque` gardent leurs valeurs du thème arcanique. Les variables de décor (`--balayage*`, `--cadre-*`, `--coin-deco*`, `--liseré-lueur`) sont supprimées avec leurs usages à la Task 3 ; `--liseré-largeur` reste.

- [ ] **Step 1 : tests qui échouent.**
  - `socle.test.ts` : lit `theme.css` ; `deux thèmes, mêmes variables` (les blocs `plan` et `ciel` définissent le même ensemble de noms pour les lignes du tableau) ; `plus d'ancien thème` (aucun fichier de `app/src` hors tests ne contient `arcanique` ni `holographique`).
  - `main.test.ts` : le bouton affiche « Thème : Plan de Paris », un clic donne « Thème : Carte du ciel » et `data-theme="ciel"` ; `thème mémorisé inconnu : plan` (stockage local à `arcanique` → `data-theme="plan"`).
- [ ] **Step 2 :** `npm --prefix app test -- socle main` → échec.
- [ ] **Step 3 : implémenter.** Installer `@fontsource/barlow-condensed` (version exacte, comme les deux autres) et importer ses graisses 500 et 600 dans `main.ts`. Réécrire les blocs `:root` de `theme.css` ; les règles propres à `holographique` deviennent des règles pilotées par les variables (`text-transform: var(--casse-titre)` sur les titres, pour tous les thèmes).
- [ ] **Step 4 :** `npm --prefix app test` → tout passe.
- [ ] **Step 5 :** commit `feat(app): jetons du socle, thèmes Plan de Paris et Carte du ciel`.

### Task 2 : quatre tailles de texte, un rayon

**Files :**
- Modify : `app/src/theme.css`, `app/src/plans/*.css` (huit fichiers)
- Test : `app/src/socle.test.ts`

- [ ] **Step 1 : tests qui échouent**, sur toutes les CSS de `app/src` :
  - `tailles de texte : seulement le socle` : chaque déclaration `font-size` et chaque raccourci `font` a pour taille `var(--t-xs|sm|md|xl|affiche)` ou `inherit` ; aucune taille en `px`, `rem` ou `em`. Une seule exception, nommée dans le test : les numéros de la carte de Paris, dont la taille est `calc(var(--t-xs) / var(--echelle-paris))` (Task 5) ;
  - `rayons : seulement le socle` : chaque `border-radius` vaut `var(--rayon)`, `50%` ou `0` (une valeur à plusieurs coins ne combine que celles-là) ;
  - `chiffres alignés` : `.mono` et `.chiffres` déclarent `font-variant-numeric: tabular-nums`.
- [ ] **Step 2 :** `npm --prefix app test -- socle` → échec, avec la liste des déclarations fautives.
- [ ] **Step 3 : migrer.** Règle de conversion, par taille actuelle (base 15 px) : jusqu'à 0,85 (rem ou em) → `--t-xs` ; de 0,88 à 1 → `--t-sm` ; de 1,05 à 1,2 → `--t-md` ; 1,4 → `--t-xl` ; 1,8 (date de l'accueil) → `--t-affiche`. Les titres en `--police-titre` reçoivent aussi `font-weight: var(--graisse-titre)`, `text-transform: var(--casse-titre)`, `letter-spacing: var(--approche-titre)`. `.mono` passe à `--t-xs`.
- [ ] **Step 4 :** `npm --prefix app test` → tout passe.
- [ ] **Step 5 :** commit `refactor(app): quatre tailles de texte et un seul rayon`.

### Task 3 : surfaces, bordures, décor retiré

**Files :**
- Modify : `app/src/theme.css`, `app/src/main.ts` (le cadre de visée n'est plus créé), `app/src/plans/*.css` (seulement les fonds translucides et les ombres)
- Test : `app/src/socle.test.ts`, `app/src/main.test.ts`

- [ ] **Step 1 : tests qui échouent.**
  - `socle.test.ts`, `décor retiré` : aucune CSS ne contient `cadre-visee`, `--balayage`, `--coin-deco`, `text-shadow`, ni `box-shadow: inset 0 0 30px`.
  - `main.test.ts` : après `demarrer`, aucun élément `.cadre-visee` dans la racine.
- [ ] **Step 2 :** `npm --prefix app test -- socle main` → échec.
- [ ] **Step 3 : implémenter**, dans cet ordre :
  - `html, body` : fond uni `var(--fond)` (le dessin du fond arrive à la Task 7) ; suppression de `body::before` ;
  - `.panneau` : fond `var(--panneau)`, plus de bordure, `box-shadow: var(--cadre-carte)`, pan coupé conservé (`--coin` vaut 0 en `plan`) ; `.panneau::after` supprimé ; `.panneau::before` garde la couleur d'accent, sans lueur ;
  - boutons : bordure `var(--liseré)`, survol `background: var(--surface-3)` ; champs : fond `var(--surface-2)` ; focus inchangé (contour d'accent) ;
  - `.carte-plan` au survol et au focus : fond `var(--surface-3)`, liseré qui s'allonge, touche en accent ; plus de bordure dorée ni de lueur ;
  - dans les CSS des plans : chaque fond `rgba(0, 0, 0, …)` devient `var(--surface-2)` ; le séparateur `rgba(255, 255, 255, 0.05)` devient `var(--trait)`.
- [ ] **Step 4 :** `npm --prefix app test` → tout passe.
- [ ] **Step 5 :** commit `feat(app): surfaces opaques, bordures neutres, décor retiré`.

### Task 4 : les cartes de l'accueil sur un vrai cercle

**Files :**
- Modify : `app/src/orbite/disposition.ts`, `app/src/orbite/orbite.ts` (angle de l'arrivée des cartes, classe `serre`)
- Test : `app/src/orbite/disposition.test.ts`, `app/src/orbite/orbite.test.ts`

**Interfaces :**
- Produces (`disposition.ts`) :
  - `angleCarte(i: number, n: number): number` : `-π/2 - π/n + i·2π/n` (demi-pas de décalage : aucune carte en haut ni en bas) ;
  - `rayonAccueil(n: number, L: number, H: number): number` ;
  - `dispositionAccueil(n: number, L: number, H: number): Rect[]` (signature inchangée) ;
  - `tailleCoeur(rects, L, H)` inchangée, avec `ECART_COEUR = 20` ;
  - `SEUIL_SERRE = 640` : hauteur de scène sous laquelle les cartes sont basses.
- Constantes : carte de 248 × 160 px ; 248 × 124 px quand `H < SEUIL_SERRE` ; largeur plancher 170 px.

Algorithme de `dispositionAccueil`, pour `n` plans, avec `s = sin(π/2 - π/n)` et `c = 2·cos(π/2 - π/n)` :
1. `l = 248` (réduit comme aujourd'hui au-delà de huit plans), `h` selon `SEUIL_SERRE` ;
2. `r = min((H/2 - h/2) / S, (L/2 - l/2) / C)`, où `S` et `C` sont le plus grand `|sin|` et le plus grand `|cos|` des angles des `n` cartes (pour `n` multiple de 4, les deux valent `s` ; pour `n` impair, une carte est tout en bas et `S` vaut 1) ;
3. si `l > c·r - 16`, alors `l = max(170, floor(c·r - 16))` et `r` est recalculé ;
4. la carte `i` a son centre en `(L/2 + r·cos(angleCarte(i, n)), H/2 + r·sin(angleCarte(i, n)))`.

- [ ] **Step 1 : tests qui échouent** (les tests d'accueil existants, qui supposent une carte en haut au milieu et des cartes de 250 × 135, sont remplacés) :
  - `cercle : toutes les cartes à la même distance du centre` : pour `n = 8`, scène 1372 × 827, les huit centres sont à `rayonAccueil(8, 1372, 827)` du centre, à 0,01 px près ;
  - `cercle : aucune carte en haut ni en bas` : pour `n` pair (6, 8, 12), aucun centre n'a `x = L/2` ;
  - `cercle : aucune carte n'en chevauche une autre` : `n = 8` à 1372 × 827 et 1072 × 627 ; `n = 6, 7, 12` à 1372 × 827 ; toutes dans la scène ;
  - `cercle : cartes basses sous le seuil` : hauteur 124 à 1072 × 627, 160 à 1372 × 827 ;
  - `cœur : dégagé des cartes` : `tailleCoeur` entre 260 et 470, et aucun rectangle n'entre dans le disque du cœur, aux deux tailles ;
  - `orbite.test.ts` : la scène porte la classe `serre` quand sa hauteur est sous `SEUIL_SERRE` ; `--dx` et `--dy` d'une carte suivent `angleCarte`.
- [ ] **Step 2 :** `npm --prefix app test -- disposition orbite` → échec.
- [ ] **Step 3 : implémenter.** `orbite.ts` : `.scene.serre .carte-plan .ligne { display: none }` côté CSS, classe posée dans `disposer()`.
- [ ] **Step 4 :** `npm --prefix app test` → tout passe.
- [ ] **Step 5 :** commit `feat(app): cartes de l'accueil sur un vrai cercle`.

### Task 4b : les cartes de l'accueil, un fait, un appui, des chiffres

**Files :**
- Modify : `app/src/domaine/reduits.ts`, `app/src/orbite/orbite.ts` (`rendreResume`), `app/src/theme.css` (`.carte-plan`)
- Test : `app/src/domaine/reduits.test.ts`, `app/src/orbite/orbite.test.ts`

**Interfaces :**
- Produces (`reduits.ts`) : `interface ResumePlan { lignes: string[]; chiffres: string; jauge?: { part: number; teinte: "accent" | "chaleur" }; alerte?: boolean }`. `lignes[0]` est le fait, `lignes[1]` l'appui ; une troisième ligne n'est plus affichée. `part` va de 0 à 1.
- Rendu d'une carte : titre et touche ; fait en `--t-md` graisse 600 ; appui en `--t-sm`, couleur douce, deux lignes au plus (`-webkit-line-clamp: 2`) ; jauge de 4 px si `jauge` ; chiffres en `--t-xs`. Quand `alerte` est vrai, l'appui est en couleur de texte et précédé d'une pastille hachurée.

Résumés (les formulations de Décisions et de Factions sont à confirmer par le MJ avant d'exécuter cette tâche ; à défaut, garder les textes actuels et ne faire que le rendu) :

| Plan | Fait | Appui | Chiffres | Jauge |
|---|---|---|---|---|
| Fronts | `<code> est <palier>` du front le plus chaud | son présage en attente | actifs, tombés, brûlants | chaleur du front, teinte `chaleur` |
| Décisions | titre de la dernière décision | `Dernière décision, le <date>` | nombre de décisions | aucune |
| Factions | `N Traditions sur M soutiennent le Conseil` (attitude favorable ou alliée, groupe Traditions) | `N factions à l'offensive` | nombre de directions | aucune |
| Réserve | `N unités disponibles` | `N engagées` | nombre d'unités | aucune |
| Carte | sans égalité : `N lieux révélés sur M` ; avec : textes du plan 8, `alerte` vrai | aucun | aucun | part des lieux révélés, teinte `accent`, sans égalité seulement |
| Vault, Crises | inchangés | inchangés | inchangés | aucune |
| Forces | première ligne actuelle | les deux suivantes réunies par un point | inchangés | aucune |

- [ ] **Step 1 : tests qui échouent.** `reduits.test.ts` : un test par ligne du tableau, sur des données inventées, plus `Factions : aucune direction` (fait : « Rien ne bouge »). `orbite.test.ts` : `la carte montre une jauge quand le résumé en porte une` (largeur en pourcentage arrondi) ; `alerte : pastille hachurée devant l'appui` ; l'éclat d'une ligne qui change continue de jouer.
- [ ] **Step 2 :** `npm --prefix app test -- reduits orbite` → échec.
- [ ] **Step 3 : implémenter.**
- [ ] **Step 4 :** `npm --prefix app test` → tout passe.
- [ ] **Step 5 :** commit `feat(app): cartes de l'accueil, un fait, un appui, des chiffres`.

### Task 5 : Paris à plat, colorié par camp

**Files :**
- Create : `app/src/orbite/paris.ts`
- Modify : `app/src/domaine/carte.ts` (centres des arrondissements), `app/src/theme.css` (règles `.paris`)
- Test : `app/src/orbite/paris.test.ts`, `app/src/domaine/carte.test.ts`

**Interfaces :**
- Consumes : `campDe(k, n)` (plan 8), `GEO`, `anneaux` (`domaine/carte.ts`).
- Produces (`domaine/carte.ts`) : `centreArrondissement(n: string): [number, number]` (centre de gravité du premier anneau) ; `slugCamp(nom: string): string` (minuscules, sans accents, tout autre signe en `-` ; `"Technocratie"` → `technocratie`).
- Produces (`orbite/paris.ts`) :
  - `DUREE_BASCULE_MS = 1400` ;
  - `class Paris { readonly el: HTMLElement; maj(k: Carte | null): void; taille(largeurPx: number): void; detruire(): void }`.
- Échelle : le SVG a un repère de 1000 unités pour une largeur affichée d'environ 330 px. `taille(largeurPx)` pose `--echelle-paris: largeurPx / 1000` sur `el`. Les numéros ont pour taille `calc(var(--t-xs) / var(--echelle-paris))`, soit 12 px à l'écran ; les contours ont `vector-effect: non-scaling-stroke` (1,2 px) ; le liseré des numéros fait 3 px divisés par l'échelle ; la Seine fait 5 unités. Sans appel à `taille`, `--echelle-paris` vaut 0,33.
- DOM produit, dans `el` (classe `paris`) : un `<svg viewBox="0 0 1000 535.7">` avec un `path.arr[data-n][data-camp]` par arrondissement (`data-camp` : slug du camp, `aucun`, ou `egalite`), le tracé de la Seine, un `text` par numéro ; un `div.legende` avec un item par camp présent sur la carte.
- Couleur : `style="--c: var(--camp-<slug>, var(--camp-autre))"` sur chaque `path` ; un arrondissement à égalité est rempli par un motif SVG rayé à 45° aux couleurs des camps de `egalite` (un `<pattern>` par combinaison, créé à la demande) ; un arrondissement sans camp est rempli par `var(--texte)` à 6 % d'opacité.
- Changement : quand le camp d'un arrondissement diffère du rendu précédent, et que ce rendu précédent existait avec une carte lue, le `path` reçoit la classe `change`, retirée après `DUREE_BASCULE_MS`.

- [ ] **Step 1 : tests qui échouent** (carte de test inventée, camps « Rouges » et « Bleus ») :
  - `vingt arrondissements, vingt numéros` ;
  - `data-camp suit le serveur` : camp `Rouges` → `data-camp="rouges"` et `--c` qui cite `--camp-rouges` ;
  - `égalité : motif rayé et data-camp="egalite"` ; un seul `<pattern>` pour deux arrondissements à la même égalité ;
  - `Paris sans camps : vingt arrondissements neutres` (`k` nul, et carte sans `camps`) ;
  - `camp inconnu : couleur de repli et légende` : la légende liste « Rouges » et « Bleus », dans l'ordre alphabétique, sans doublon ;
  - `pas d'allumage au premier rendu` : après le premier `maj` avec une carte, aucun `.change` ;
  - `un changement allume l'arrondissement` : second `maj` où le 11e passe de Bleus à Rouges → seul `path[data-n="11"]` a `change` ; la classe part après `DUREE_BASCULE_MS` (minuteries simulées) ;
  - `même version : rien n'est reconstruit` : deux `maj` de suite avec la même carte gardent les mêmes nœuds `path` ;
  - `taille(420)` pose `--echelle-paris` à `0.42` ;
  - `detruire` annule les minuteries ;
  - `carte.test.ts` : `slugCamp("Technocratie") === "technocratie"`, `slugCamp("Fées d'hiver") === "fees-d-hiver"` ; `centreArrondissement("1")` tombe dans le rectangle englobant du tracé du 1er.
- [ ] **Step 2 :** `npm --prefix app test -- paris carte` → échec.
- [ ] **Step 3 : implémenter `Paris`** et les règles CSS, copiées de la maquette 8 (variante « Aplats ») : `fill-opacity: var(--carte-plein)`, transition du remplissage de 0,9 s, contour `var(--texte)` à 70 % en `plan`, contour de la couleur du camp et halo `drop-shadow` en `ciel`, numéros en `--t-xs` graisse 600 avec un liseré de la couleur du fond, animation `bascule` de 1,4 s sur `.change` en `data-animation="complete"` seulement.
- [ ] **Step 4 :** `npm --prefix app test` → tout passe.
- [ ] **Step 5 :** commit `feat(app): Paris à plat colorié par camp`.

### Task 6 : le cœur de l'accueil sans relief

**Files :**
- Modify : `app/src/orbite/orbite.ts`, `app/src/main.ts`, `app/src/theme.css` (cœur, anneaux, rose des vents)
- Test : `app/src/orbite/orbite.test.ts` (le bloc `Orbite : relief du centre` est remplacé par `Orbite : Paris du centre`), `app/src/main.test.ts`

**Interfaces :**
- Consumes : `Paris` (Task 5).
- Produces : `new Orbite(racine, plans, magasin, options)` avec `options: { centre?: string; surGeometrie?: (g: { cx: number; cy: number; r: number }) => void }`. L'option `relief` disparaît de l'orbite ; `main.ts` n'importe plus `creerRelief`. `plans.ts` et le plan Carte gardent le relief.
- `surGeometrie` est appelée à chaque disposition de l'accueil, avec le centre de la scène en coordonnées de la fenêtre et le rayon du cercle.
- À chaque disposition de l'accueil, l'orbite appelle `paris.taille(0,84 × taille du cœur)`.

Disposition du cœur (en parts de sa taille) : date à 14 % du haut, Paris de 8 % à 92 % en largeur à partir de 31,5 % du haut, légende à 79,5 %. Anneaux : le cercle pointillé et les 72 graduations restent ; en `ciel`, runes en `--t-xs` sur un cercle de rayon 214 (repère 470) et rotation ; en `plan`, pas de runes, quatre lettres N, E, S, O à la place des graduations cardinales, aucune rotation. Le cran de l'anneau à l'avance de la date est conservé.

- [ ] **Step 1 : tests qui échouent.**
  - `le cœur contient Paris, pas de canvas` ;
  - `la carte du centre suit le magasin` : une notification du magasin avec une nouvelle version de carte appelle `Paris.maj` ; plan ouvert, rien ; retour à l'accueil, rattrapage ;
  - `clic sur Paris ouvre le plan du centre` ; au clavier, le bouton de la date garde ce rôle ;
  - `surGeometrie reçoit le centre et le rayon` à chaque disposition de l'accueil, jamais plan ouvert ;
  - `Paris.taille` reçoit 0,84 fois la taille du cœur à chaque disposition de l'accueil ;
  - `detruire` détruit `Paris` ;
  - `main.test.ts` : `demarrer` ne crée aucun relief (fabrique jamais appelée).
- [ ] **Step 2 :** `npm --prefix app test -- orbite main` → échec.
- [ ] **Step 3 : implémenter.** Supprimer de l'orbite `creerCoeur(fabrique…)`, `retirerCoeur`, `majRelief` et l'import de `holo/scene` ; le cœur est toujours créé.
- [ ] **Step 4 :** `npm --prefix app test` → tout passe ; `npm --prefix app run build` → sans erreur.
- [ ] **Step 5 :** commit `feat(app): Paris à plat au centre de l'accueil, relief retiré de l'orbite`.

### Task 7 : les deux fonds

**Files :**
- Create : `app/src/fond/fond.ts`
- Modify : `app/src/main.ts` (montage, branchement de `surGeometrie`), `app/src/theme.css` (`.fond`, `.lumiere`)
- Test : `app/src/fond/fond.test.ts`

**Interfaces :**
- Produces (`fond/fond.ts`) :
  - `type Geometrie = { cx: number; cy: number; r: number }` ;
  - `alea(graine: number): () => number` (mulberry32) ;
  - `fondPlan(L: number, H: number, g: Geometrie): string` et `fondCiel(L: number, H: number, g: Geometrie): string` : le contenu SVG ;
  - `class Fond { constructor(hote: HTMLElement); maj(g: Geometrie): void; detruire(): void }` : crée `svg.fond` et `div.lumiere` en premiers enfants de `hote`, redessine quand `maj` est appelée, quand la fenêtre change de taille et quand `data-theme` change.
- Contenu, copié de la maquette 8 :
  - les deux : le cercle de l'orbite, rayon `g.r`, trait `var(--texte)` à 10 % ;
  - `plan` : les 80 quartiers (13 %), les 20 arrondissements (24 %) et la Seine (20 %, 7 px) de `GEO`, centrés sur `g`, à l'échelle `max(1,12·L, 1300) / 1000` ; un repère de marge tous les 120 px sur les bords gauche, droit et bas ;
  - `ciel` : 520 étoiles tirées avec `alea(2019)` ; un trait entre deux étoiles vives voisines de moins de 150 px, hors du disque de rayon `1,25·g.r` ; une ellipse pointillée (écliptique) ; `div.lumiere` en dégradé radial de la couleur d'accent, visible en `ciel` seulement.
- Le fond est sous `#app`, sans pointeur, `aria-hidden`.

- [ ] **Step 1 : tests qui échouent.**
  - `fondCiel : même graine, même ciel` : deux appels donnent la même chaîne ; 520 étoiles ;
  - `fondCiel : aucune constellation sur le cœur` : aucun trait n'a une extrémité à moins de `1,25·r` du centre ;
  - `fondPlan : cent tracés de Paris et la Seine` (80 + 20 + 1) ;
  - `les deux fonds tracent le cercle de rayon r` ;
  - `Fond : redessine au changement de thème` (`data-theme` passe de `plan` à `ciel` → le SVG contient des étoiles) ; `detruire` retire les nœuds et les écouteurs.
- [ ] **Step 2 :** `npm --prefix app test -- fond` → échec.
- [ ] **Step 3 : implémenter**, puis brancher dans `main.ts` : `const fond = new Fond(document.body)` ; `new Orbite(zone, PLANS, magasin, { centre: "carte", surGeometrie: (g) => fond.maj(g) })`.
- [ ] **Step 4 :** `npm --prefix app test` → tout passe ; `npm --prefix app run build` → sans erreur.
- [ ] **Step 5 :** commit `feat(app): fonds Plan de Paris et Carte du ciel`.

### Task 8 : vérification à l'écran et bascule

**Files :**
- Modify : `docs/superpowers/plans/2026-11-18-00-feuille-de-route.md`
- Create (vault) : `Projets/Dev/Campaign Console/Visite guidée - plan 9.md`

- [ ] **Step 1 : vérifier à l'écran**, sur une copie des données (serveur d'essai sur un autre port avec `--donnees <copie>`, `BASE` de `app/src/api.ts` pointé dessus le temps de l'essai, **rétabli avant tout commit**), à 1400 × 900 puis 1100 × 700, dans les deux thèmes :
  - accueil : huit cartes sur le cercle, aucune coupée, Paris colorié, légende, hachures sur une égalité ;
  - changer le contrôle d'un quartier dans le plan Carte jusqu'à faire basculer un arrondissement : à l'accueil, sa couleur glisse et il s'allume ;
  - ouvrir chacun des huit plans : aucun texte sous 12 px (mesure par `getComputedStyle` sur tous les éléments visibles), aucune bordure dorée hors focus et sélection, aucun texte illisible sur son fond ;
  - carte de Paris : numéros lisibles (12 px mesurés à l'écran), contours fins ;
  - thème `plan` : l'accent a la couleur du texte, donc tout état qui ne reposait que sur la couleur d'accent (survol d'un `button.lien`, ligne choisie, onglet actif) doit rester visible ; lui donner un fond `var(--surface-3)` ou un soulignement s'il ne l'est plus ;
  - `data-animation="aucune"` : rien ne bouge ;
  - console sans erreur.
- [ ] **Step 2 :** corriger ce que la vérification révèle, avec un test quand c'est une règle (taille, rayon, chevauchement).
- [ ] **Step 3 :** écrire la visite guidée dans la vault (captures des deux thèmes, ce qui a changé, ce qui attend le plan 10) et la ligne du plan 9 dans la feuille de route, avec la consigne de réinstallation de l'appli.
- [ ] **Step 4 :** commit `docs: feuille de route, plan 9`.
