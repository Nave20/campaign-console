# Plan 12 : la Carte en plein écran (plan de développement)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** le plan Carte s'ouvre en plein écran. Les outils, la légende et le zoom flottent sur un Paris en 2D qui retrouve les couches de lecture de la v1 « Paris occulte ». Une bulle ancrée près de l'élément cliqué montre sa fiche en lecture, puis en formulaire avec « Modifier ». La 3D disparaît.

**Architecture :**
- Les règles nouvelles sont des fonctions pures du domaine, testées seules :
  - `domaine/monuments.ts` : monuments et repères réels ;
  - `domaine/royaume.ts` : ellipse du royaume du Conseil ;
  - `domaine/legende.ts` : factions présentes, groupées ;
  - `domaine/bulle.ts` : placement de la bulle.
- `plans/carte.ts` garde son rôle d'assembleur (état, événements, rendu). Le dessin des couches SVG passe dans `plans/carte-couches.ts`, qui ne fait que produire du balisage.
- L'orbite apprend un seul drapeau, `Plan.pleinEcran`. Le reste du plein écran se règle en CSS.

**Tech Stack :** TypeScript strict, Vite, Vitest + jsdom. Aucune dépendance nouvelle. `three` est retiré.

**Spec :** [docs/superpowers/specs/2026-11-29-carte-plein-ecran-design.md](../specs/2026-11-29-carte-plein-ecran-design.md). Maquette validée par le MJ le 29/11 : vault `Projets/Dev/Campaign Console/Maquettes/11-carte-plein-ecran.html`, avec la bulle de la disposition B et la légende de la disposition A.

## Global Constraints

- **Tests :** `npm --prefix app test`. **Types et bundle :** `npm --prefix app run build`. Les deux passent à la fin de chaque tâche.
- **Couleurs :** toute couleur nouvelle est une variable CSS définie dans **les deux** thèmes de `app/src/theme.css` (`:root[data-theme="plan"]` et `:root[data-theme="ciel"]`). Le test « deux thèmes, mêmes variables » de `socle.test.ts` l'exige. Aucune couleur en dur dans le TS ou le CSS des plans. Seules les couleurs de faction viennent des données.
- **Socle :** tailles de texte seulement `var(--t-*)`, rayons seulement `var(--rayon)`, `50%` ou `0`. Ni « arcanique » ni « holographique » dans les sources.
- **Vue des joueurs :** en aperçu, tout ce qui est rendu dérive de `vueJoueurs(m.carte)` : couleurs, lieux, monuments liés, portes, royaume, légende, bulle, recherche, étiquettes. Aucun texte du MJ (`texte`, `notes`, `resume`, `statut`, lieu caché) n'atteint le DOM.
- **Saisie :** les règles de `carte-edition.ts` et `carte-factions.ts` restent telles quelles : brouillon par élément, pas de rendu sous un champ en cours de frappe, suppression en deux clics.
- **Échap :** dans cet ordre, il annule la pose en cours, puis ferme la bulle (lecture ou formulaire), puis ferme le plan (géré par l'orbite).
- **Données d'essai :** les tests n'utilisent que les données inventées de `domaine/essai.ts`. Les monuments et repères sont de la géographie réelle de Paris, pas des données de campagne. Ils peuvent vivre dans le dépôt.
- **Branche :** `plan-12/carte-plein-ecran`, à créer depuis `main` au démarrage (superpowers:using-git-worktrees). Le premier commit y ajoute la spec et ce plan.

## Review Focus

1. **Glisser la carte avec une bulle ouverte** pendant que le MJ tape dans le formulaire : la bulle suit son ancre, le texte tapé reste et le focus aussi. Test en tâche 6 : `bulle_suit_le_deplacement_sans_perdre_la_saisie`.
2. **Fenêtre basse (≤ 700 px) et formulaire d'arrondissement** (7 champs) : la bulle ne dépasse jamais l'écran, son contenu défile. Test en tâche 4 : `bulle_plus_haute_que_l_ecran`.
3. **Lieu caché posé sur un monument, en aperçu :** le pictogramme du monument reste, mais sans nom de lieu, sans lien et sans état sélectionné. Test en tâche 5 : `apercu_monument_sans_lieu_cache`.
4. **Royaume absent :** `siege-conseil` manque, ou il est caché aux joueurs en aperçu. Il n'y a alors ni ellipse ni étiquette, et ses portes restent visibles en arches. Tests en tâche 3 (`ellipse_sans_siege`) et en tâche 5 (`apercu_sans_royaume_si_siege_cache`).
5. **Lieu sélectionné qui disparaît** (supprimé, ou caché en entrant en aperçu) **bulle ouverte :** la bulle se ferme, sans erreur et sans laisser de focus perdu. Test en tâche 6 : `bulle_fermee_quand_le_lieu_disparait`.

---

### Task 1 : Retirer la 3D

**Files :**
- Delete : `app/src/holo/relief.ts`, `app/src/holo/relief.test.ts`, `app/src/holo/scene.ts`, `app/src/holo/scene.test.ts`
- Modify : `app/package.json` (retirer `three` et `@types/three`), `app/package-lock.json` (via `npm --prefix app uninstall three @types/three`)
- Modify : `app/src/plans.ts` (import `creerRelief` et 4ᵉ argument de `ouvrirCarte`)
- Modify : `app/src/plans/carte.ts` (paramètre `fabrique`, variables `relief`, `boite3d`, `version3d`, `repli`, fonctions `majRelief`, `arreter3d`, `demarrer3d`, constante `SANS_3D`, branches `relief` de `surClic`, imports `holo/*`)
- Modify : `app/src/plans/carte.css` (bloc `.carte-apercu-3d`)
- Modify : `app/src/main.test.ts` (mock `./holo/relief` et test « demarrer ne crée aucun relief »)
- Modify : `app/src/plans/carte.test.ts` (imports `OptionsRelief`, `Relief`, `SceneParis`, le `describe("plan Carte, aperçu 3D")` et le test `panneau_fonctionne_en_apercu_3d`)
- Modify : `README.md:144`, `README.fr.md:98` (retirer la mention de three.js)

**Interfaces :**
- Produces : `ouvrirCarte(zone: HTMLElement, m: Magasin, api?: Api): () => void`

- [ ] **Step 1 :** créer la branche, puis committer la spec et ce plan.

```bash
git switch -c plan-12/carte-plein-ecran
git add docs/superpowers/specs/2026-11-29-carte-plein-ecran-design.md docs/superpowers/plans/2026-11-29-12-carte-plein-ecran.md
git commit -m "docs: spec et plan 12, carte en plein écran"
```

- [ ] **Step 2 :** retirer les fichiers, la dépendance et le code listés ci-dessus. L'aperçu joueurs reste en 2D sur `vueJoueurs`, sans autre changement de comportement.
- [ ] **Step 3 :** vérifier qu'il ne reste aucune trace de la 3D. `grep -rn "holo\|three\|relief\|3D" app/src README.md README.fr.md` ne renvoie que les occurrences sans rapport (par exemple `coeur-relief` dans `orbite.test.ts`, qui teste justement l'absence de relief).
- [ ] **Step 4 :** lancer `npm --prefix app test` puis `npm --prefix app run build`. Résultat attendu : tout passe.
- [ ] **Step 5 :** commit `refactor(carte): retire la 3D de l'aperçu joueurs`.

### Task 2 : Plein écran dans l'orbite

**Files :**
- Modify : `app/src/plans.ts` (champ `pleinEcran?: boolean` dans `Plan`, `pleinEcran: true` sur l'entrée `carte`)
- Modify : `app/src/orbite/orbite.ts` (`ouvrir` et `accueil`)
- Modify : `app/src/theme.css`
- Test : `app/src/orbite/orbite.test.ts`

**Interfaces :**
- Produces : la classe `plein-ecran` sur `racine` tant qu'un plan `pleinEcran` est ouvert. La carte active couvre alors toute la fenêtre.

- [ ] **Step 1 : tests.**

```ts
it("plein_ecran_pose_et_retire_la_classe", () => {
  // deux plans dont un { id: "carte", pleinEcran: true, ouvrir: () => () => {} }
  orbite.ouvrir("carte");
  expect(racine.classList.contains("plein-ecran")).toBe(true);
  orbite.ouvrir("autre");               // passage direct à un autre plan
  expect(racine.classList.contains("plein-ecran")).toBe(false);
  orbite.ouvrir("carte"); orbite.accueil();
  expect(racine.classList.contains("plein-ecran")).toBe(false);
});
it("plan_ordinaire_sans_plein_ecran", () => { /* ouvrir("autre") → pas de classe */ });
```

- [ ] **Step 2 :** lancer `npm --prefix app test -- orbite`. Résultat attendu : échec, la classe est absente.
- [ ] **Step 3 :** dans `ouvrir`, faire `this.racine.classList.toggle("plein-ecran", !!plan.pleinEcran)`. Dans `accueil`, retirer la classe.
- [ ] **Step 4 : CSS.** Sous `.plein-ecran` :
  - la carte active a `.carte-plan.actif { position: fixed; inset: 0; z-index: 20; }`, sans titre `h2` ni liseré `::before` ;
  - `.ouvert` remplit la carte sans marge interne et sans ascenseur (`overflow: hidden`) ;
  - les autres `.carte-plan`, l'en-tête de l'application et `.bouton-accueil` sont masqués.
  
  La règle du socle « résumé d'une carte » ne doit pas être touchée.
- [ ] **Step 5 :** lancer `npm --prefix app test` (tout passe), puis commit `feat(orbite): plans en plein écran`.

### Task 3 : Domaine (monuments, royaume, légende)

**Files :**
- Create : `app/src/domaine/monuments.ts`, `app/src/domaine/royaume.ts`, `app/src/domaine/legende.ts`
- Test : `app/src/domaine/monuments.test.ts`, `app/src/domaine/royaume.test.ts`, `app/src/domaine/legende.test.ts`

**Interfaces (Produces) :**

```ts
// monuments.ts
export type TypeMonument = "eglise" | "tour" | "arc" | "dome" | "musee" | "gare" | "cimetiere" | "colonne" | "parc";
export interface Monument { nom: string; type: TypeMonument; x: number; y: number } // x, y : versXY(lon, lat)
export const MONUMENTS: Monument[];                          // 25 entrées, ordre de l'annexe A
export const TYPES_MONUMENT: Record<TypeMonument, string>;   // « Église », « Tour »… (annexe B)
export const GLYPHES: Record<TypeMonument, string>;          // balisage SVG des pictogrammes (annexe B)
export const REPERES_ARR: Record<number, string[]>;          // repères réels par arrondissement (annexe C)
export const RAYON_FUSION = 8;
/** Lieu → indice du monument où il se fond : distance < RAYON_FUSION, type ≠ "porte", le plus proche gagne ; un monument ne prend qu'un lieu (ordre des clés de k.lieux). */
export function fusions(k: Carte): Map<string, number>;

// royaume.ts
export const ID_ROYAUME = "siege-conseil";
export const DANS_ROYAUME = ["node-primordial-montmartre"];
export interface Ellipse { cx: number; cy: number; rx: number; ry: number }
/** null sans lieu ID_ROYAUME dans k ; sinon englobe les portes et DANS_ROYAUME présents dans k (le siège seul si moins de 2 points), marge 9. */
export function ellipseRoyaume(k: Carte): Ellipse | null;

// legende.ts
export interface GroupeLegende { groupe: string; factions: [string, Faction][] }
/** Factions qui contrôlent au moins un des 80 quartiers (controleQuartier) ou portent au moins un lieu de k ; groupées par `groupe` dans l'ordre Mages, Vampires, Technocratie, Garous, Autres puis les autres groupes par nom ; dans un groupe, ordre de factionsParOrdre. Groupe vide → absent. */
export function legende(k: Carte): GroupeLegende[];
```

Algorithme de l'ellipse, repris de `renderRealm` de la v1 :
- c = milieu de la boîte englobante des points ;
- a = max(6, demi-largeur), b = max(6, demi-hauteur) ;
- s = max(1, max sur les points de hypot((x − cx)/a, (y − cy)/b)) ;
- rx = a·s + 9, ry = b·s + 9.

- [ ] **Step 1 : tests.**
  - `monuments_25` : `MONUMENTS.length === 25`, chaque `type` a un glyphe et un libellé, et `REPERES_ARR` a les clés 1 à 20.
  - `monument_position` : `MONUMENTS[0]` (Notre-Dame) vaut `versXY(2.3499, 48.8530)`.
  - `fusion_sous_le_rayon` : un lieu `node` posé à `versLonLat(m.x + 3, m.y)` de Notre-Dame donne `fusions(k).get(id) === 0`. À 10 unités, rien.
  - `fusion_jamais_une_porte` : un lieu de type `porte` sur Notre-Dame n'est pas fusionné.
  - `fusion_un_lieu_par_monument` : deux lieux sur Notre-Dame, le premier seulement est fusionné.
  - `ellipse_sans_siege` : `ellipseRoyaume(carte({}))` vaut `null`.
  - `ellipse_englobe_les_portes` : siège et deux portes ; chaque porte p vérifie `((px−cx)/rx)² + ((py−cy)/ry)² < 1`.
  - `ellipse_siege_seul` : le siège seul donne une ellipse centrée sur lui, avec `rx === ry === 6 + 9`.
  - `legende_seulement_presentes` : avec 3 factions dont une sans quartier ni lieu, cette dernière est absente.
  - `legende_ordre_des_groupes` : des factions Autres, Mages et Vampires ressortent dans l'ordre `["Mages", "Vampires", "Autres"]`.
  - `legende_en_apercu` : `legende(vueJoueurs(k))` ne contient pas une faction qui n'existe que par un lieu caché.
- [ ] **Step 2 :** lancer `npm --prefix app test -- domaine`. Résultat attendu : échec, les modules n'existent pas.
- [ ] **Step 3 :** implémenter les trois modules (données des annexes A, B et C).
- [ ] **Step 4 :** relancer `npm --prefix app test -- domaine`. Résultat attendu : succès.
- [ ] **Step 5 :** commit `feat(domaine): monuments, royaume et légende de la carte`.

### Task 4 : Placement de la bulle

**Files :**
- Create : `app/src/domaine/bulle.ts`
- Test : `app/src/domaine/bulle.test.ts`

**Interfaces (Produces) :**

```ts
export interface Boite { x: number; y: number; l: number; h: number }
export type Cote = "droite" | "gauche" | "dessous" | "dessus";
export const ECART_BULLE = 14; // entre l'ancre et la bulle (la flèche)
/**
 * Position de la bulle de taille `taille` pour une ancre (pixels, repère de `ecran`).
 * L'ancre est d'abord ramenée dans `ecran` (bulle collée au bord si l'ancre sort de la vue).
 * Essaie droite, gauche, dessous, dessus : premier côté où la bulle tient dans `ecran` sans couvrir un obstacle.
 * Aucun ne convient : côté au meilleur recouvrement minimal. Puis la boîte est décalée pour rester dans `ecran`.
 * La hauteur rendue est min(taille.h, ecran.h) : au-delà, le contenu défile.
 */
export function placerBulle(ancre: [number, number], taille: { l: number; h: number }, ecran: Boite, obstacles: Boite[]): Boite & { cote: Cote };
```

- [ ] **Step 1 : tests.**
  - `bulle_a_droite_par_defaut` : ancre (100, 300), taille 300×200, écran 0 0 1400×900, sans obstacle. Résultat : `cote === "droite"` et `x === 114`.
  - `bulle_a_gauche_pres_du_bord` : ancre (1300, 300). Résultat : `cote === "gauche"` et `x + l === 1286`.
  - `bulle_evite_un_obstacle` : une légende en 0 600 400×300 et une ancre (100, 700). La bulle ne recoupe pas la légende.
  - `bulle_plus_haute_que_l_ecran` : taille 360×1200 dans un écran de hauteur 700. Résultat : `h === 700` et `y === 0`.
  - `bulle_ancre_hors_vue` : ancre (−500, 300). La bulle reste dans l'écran, avec `x >= 0`.
- [ ] **Step 2 :** lancer `npm --prefix app test -- bulle`. Résultat attendu : échec.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** relancer `npm --prefix app test -- bulle`. Résultat attendu : succès.
- [ ] **Step 5 :** commit `feat(domaine): placement de la bulle`.

### Task 5 : Plein écran et couches de lecture de la carte

**Files :**
- Create : `app/src/plans/carte-couches.ts`
- Modify : `app/src/plans/carte.ts` (gabarit, `pins` → couches, légende, barre), `app/src/plans/carte.css`, `app/src/theme.css` (variables)
- Test : `app/src/plans/carte.test.ts`, `app/src/plans/carte-couches.test.ts`

**Interfaces :**
- Consumes : tâche 3 (`MONUMENTS`, `GLYPHES`, `TYPES_MONUMENT`, `fusions`, `ellipseRoyaume`, `ID_ROYAUME`, `legende`) ; `centreArrondissement`, `versXY`, `TYPES_LIEU` de `domaine/carte`.
- Produces :

```ts
// carte-couches.ts (balisage seulement, sans état ni événement)
export function coucheNumeros(): string;                                   // <text class="num"> par arrondissement, au centreArrondissement
export function coucheRoyaume(k: Carte, sel: string): string;             // "" si ellipseRoyaume(k) est null ; data-sel="lieu:siege-conseil"
export function coucheMonuments(k: Carte, sel: string): string;           // un <g data-pos> par monument ; lié : data-sel="lieu:<id>" et class "lie"
export function coucheLieux(k: Carte, sel: string, apercu: boolean): string; // pastilles, arches pour type "porte", sans les lieux fusionnés ni le siège quand l'ellipse existe
export function legendeHtml(k: Carte, replies: Set<string>, reperesVisibles: boolean): string;
```

Ici, `sel` est la clé de sélection courante (`cle(etat.selection)`). Chaque élément cliquable porte `data-sel`, `role="button"`, `tabindex="0"` et un `aria-label`. Les pictogrammes, les pastilles et les étiquettes gardent une taille constante à l'écran grâce à `data-pos` et à `appliquerVue`, comme aujourd'hui. Les étiquettes `<text class="etiquette">` des lieux et des monuments sont masquées, et s'affichent au survol, au focus ou quand la classe `zoome` est sur le SVG. `zoome` est posée quand `etat.vue.w < GEO.W / 2.5` (mon choix).

**Gabarit de `ouvrirCarte` :** un `.carte-paris` (position relative, 100 % × 100 %) qui contient :
- `.carte-plan-svg` en `inset: 0`, avec dans le SVG les couches dans cet ordre : `.qus`, `.seine`, `.arrs`, `.royaume`, `.numeros`, `.monuments`, `.reperes` (lieux) ;
- `.carte-barre`, flottante en haut. Elle contient le titre `<h2>Carte</h2>`, la recherche et ses résultats, puis les boutons Poser un lieu, Aperçu joueurs, Montrer aux joueurs, `[data-reperes]` « Repères » (`aria-pressed`) et `[data-sel=factions]` « Factions » (absent en aperçu), puis `[data-fermer]` ✕ (`aria-label="Fermer la carte"`). Il ferme le plan en émettant `document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }))`. L'orbite écoute `keydown` sur `document`, alors que l'écouteur de la carte est posé sur `zone` et ne voit donc pas cet évènement ;
- `.carte-messages`, sous la barre, avec le statut, l'alerte et le bandeau d'aperçu ; masqué quand tout est vide ;
- `.carte-legende`, en bas à gauche, de hauteur maximale 40 vh avec ascenseur. Un clic sur le nom d'un groupe (`[data-groupe]`) le replie ou le déplie. Les groupes repliés sont mémorisés dans `localStorage["carte-legende-replies"]`, les repères dans `localStorage["carte-reperes"]`, les deux entourés de try/catch ;
- `.carte-zoom`, en bas à droite (+, −, recentrer) ;
- `[data-panneau]`, qui reste à ce stade le panneau existant, posé en flottant à droite. La tâche 6 en fait une bulle.

**Variables du thème** (dans les deux thèmes, valeurs au choix du constructeur, lisibles sur chaque fond) : `--eau`, `--or-conseil`, `--or-conseil-encre`, `--repere-fond`, `--repere-trait`, `--repere-encre`, `--flottant` (fond translucide des éléments flottants, par exemple `color-mix(in srgb, var(--panneau) 88%, transparent)`).

- [ ] **Step 1 : tests de `carte-couches.test.ts`.**
  - `numeros_20` : 20 `text.num`, de « 1 » à « 20 ».
  - `monument_lie_ouvre_le_lieu` : un lieu sur Notre-Dame donne un monument `.lie` avec `data-sel="lieu:<id>"`, et aucune pastille pour ce lieu.
  - `porte_en_arche` : un lieu `porte` est rendu en `path.porte` (pas de `circle`).
  - `royaume_remplace_le_siege` : avec `siege-conseil` et des portes, on a une `ellipse` et aucune pastille `lieu:siege-conseil`. Sans le siège, ni ellipse ni étiquette.
  - `legende_groupes_et_repli` : `legendeHtml(k, new Set(["Mages"]), true)` rend le groupe Mages replié (`aria-expanded="false"`, aucune pastille) et les autres dépliés.
- [ ] **Step 2 : tests ajoutés ou adaptés dans `carte.test.ts`.**
  - `plein_ecran_structure` : `.carte-barre`, `.carte-legende`, `.carte-zoom` et `.carte-plan-svg` existent. `[data-sel=factions]` est dans la barre.
  - `reperes_masquables` : un clic sur `[data-reperes]` masque `.monuments` (`hidden` ou `display: none`) et met `aria-pressed="false"`. L'état est relu depuis `localStorage` au montage suivant.
  - `apercu_monument_sans_lieu_cache` : un lieu caché (`pj: false`) sur Notre-Dame, en aperçu. Le monument est rendu sans `.lie`, sans `data-sel` de lieu, et le nom du lieu n'apparaît nulle part dans `zone`.
  - `apercu_sans_royaume_si_siege_cache` : un `siege-conseil` caché. En aperçu, pas d'`ellipse`. Hors aperçu, l'ellipse est là.
  - `apercu_legende_vue_joueurs` : une faction présente seulement par un lieu caché est absente de `.carte-legende` en aperçu.
  - `apercu_garde_la_vue` : zoomer deux fois, entrer en aperçu puis en sortir. `etat.vue` est la même qu'avant.
  - `fermer_la_carte` : un clic sur `[data-fermer]` émet un `keydown` Échap sur `document` (espion sur `document.dispatchEvent`).
  - Adapter les tests existants qui ciblaient `.carte-outils`, `.carte-corps` ou les anciens repères. Leurs assertions sur le comportement restent les mêmes.
- [ ] **Step 3 :** lancer `npm --prefix app test -- carte`. Résultat attendu : échec sur les nouveaux tests.
- [ ] **Step 4 :** implémenter `carte-couches.ts`, le nouveau gabarit, les variables et la CSS. La Seine passe à `stroke: var(--eau); stroke-width: 9`. Les lieux sont des pastilles de rayon 9 avec la lettre du type.
- [ ] **Step 5 :** lancer `npm --prefix app test` puis `npm --prefix app run build`. Résultat attendu : tout passe.
- [ ] **Step 6 : vérification dans le navigateur** (préréglages `serveur` et `interface` de `.claude/launch.json`). Ouvrir la carte (touche 5), puis faire une capture :
  - en 1440 × 900, dans les deux thèmes ;
  - en aperçu joueurs.
  
  On doit voir Paris en plein écran, avec les numéros, la Seine, les monuments, les portes et l'ellipse dans le 18e, et la légende groupée en bas à gauche.
- [ ] **Step 7 :** commit `feat(carte): plein écran et couches de lecture de la v1`.

### Task 6 : La bulle (lecture, puis « Modifier »)

**Files :**
- Modify : `app/src/plans/carte.ts`, `app/src/plans/carte.css`
- Test : `app/src/plans/carte.test.ts`

**Interfaces :**
- Consumes : `placerBulle`, `Boite` (tâche 4) ; `panneauElement`, `libererPanneau`, `fermerEdition` (`carte-edition.ts`) ; `panneauFactions`, `libererFactions`, `fermerFactions` (`carte-factions.ts`) ; `REPERES_ARR` (tâche 3).
- Produces :
  - `EtatCarte` gagne `edition: boolean` et `ancre: [x: number, y: number] | null`, en coordonnées du plan (unités de carte, pas pixels) ;
  - `[data-panneau]` devient `.carte-bulle` : position absolue, flèche `[data-cote]`, bouton `[data-fermer-bulle]` ✕, `role="dialog"` et `aria-label` égal au titre de la fiche.

**Comportement :**
- **Ancre :**
  - clic souris : `pointCarte(...)` du clic ;
  - lieu : sa position `versXY` ;
  - royaume : le centre de l'ellipse ;
  - Entrée sur un arrondissement : `centreArrondissement` ;
  - Entrée sur un quartier : `GEO.qu[c].cx/cy` ;
  - Factions : sous le bouton de la barre (ancre en pixels, convertie à l'ouverture).
- **Position :** `placerBulle` avec `ecran` = la boîte de `.carte-paris` et `obstacles` = `.carte-barre`, `.carte-legende` et `.carte-zoom`. Elle est recalculée dans `appliquerVue` (zoom ou déplacement), au redimensionnement, et quand la hauteur de la bulle change. Ce recalcul ne fait que poser `style.left` et `style.top` sur la bulle, sans jamais refaire son contenu.
- **Recherche ou Entrée sur un résultat :** la vue se recentre sur le lieu (même `w`, centre sur le lieu, puis `borner()`), puis la bulle s'ouvre en lecture.
- **Lecture (par défaut) :** le contenu actuel de `contenu(k)`, enrichi selon l'élément.
  - Arrondissement : surtitre « 18e arrondissement · Buttes-Montmartre », camp (« À trancher » si égalité), contrôle, statut, situation (`resume`), quartiers avec pastille de couleur, lieux, puis « Repères réels » (`REPERES_ARR`).
  - Hors aperçu, un bouton `[data-modifier]` « Modifier ».
  - En aperçu, seule la vue des joueurs, sans « Modifier », comme aujourd'hui.
- **Formulaire :** `[data-modifier]` met `etat.edition = true` et appelle `panneauElement`. La bulle passe en classe `edition` (largeur 360 px), avec une hauteur maximale égale à la hauteur utile et un défilement interne. Le focus va au premier champ.
  - Un enregistrement réussi (le magasin renvoie la nouvelle version sans brouillon pour cette cible) ramène en lecture.
  - Une sélection qui revient sur un élément ayant un brouillon s'ouvre directement en formulaire.
  - Un lieu tout juste posé (`NOUVEAU`) s'ouvre directement en formulaire.
- **Factions :** `[data-sel=factions]` ouvre `panneauFactions` dans la bulle. Il n'est jamais présent en aperçu.
- **Fermeture :** ✕, ou Échap. Elle remet `selection = null`, `edition = false` et `ancre = null`, et rend le focus au plan.

- [ ] **Step 1 : tests.**
  - `clic_ouvre_la_bulle_en_lecture` : un clic sur `path[data-qu='72']` ouvre `.carte-bulle` visible, sans `[data-champ]`, avec `[data-modifier]`.
  - `modifier_ouvre_le_formulaire` : un clic sur `[data-modifier]` fait apparaître `[data-champ=controle]`, qui reçoit le focus.
  - `apercu_sans_modifier` : en aperçu, la bulle d'un lieu révélé n'a pas `[data-modifier]`, et on n'y trouve ni « secret du MJ » ni « Cave cachée ».
  - `echap_ferme_la_bulle_avant_le_plan` : une première frappe Échap ferme la bulle, et l'évènement ne remonte pas (`stopPropagation`). Une deuxième Échap n'est pas arrêtée.
  - `bulle_suit_le_deplacement_sans_perdre_la_saisie` : en formulaire, taper « Brouillon » dans `[data-champ=titre]`, puis glisser le plan (`pointerdown`, `pointermove` de 50 px, `pointerup`). Le champ garde « Brouillon » et reste `document.activeElement`. Pour l'ancrage, mocker `getBoundingClientRect` du SVG et de `.carte-paris` : `style.left` de la bulle a changé.
  - `bulle_fermee_quand_le_lieu_disparait` : bulle ouverte sur `cache`, puis passage en aperçu. Pas de `.carte-bulle` visible, et le focus est sur le plan.
  - `recherche_recentre_et_ouvre` : taper « Phare » puis Entrée. `etat.vue` est centrée sur le lieu `vu` et la bulle s'ouvre sur lui.
  - `factions_en_bulle` : un clic sur `[data-sel=factions]` ouvre la bulle avec l'éditeur des factions.
  - `lieu_pose_ouvre_le_formulaire` : en mode pose, un clic sur le plan ouvre la bulle en formulaire « Créer le lieu ».
  - Adapter les tests existants qui attendaient le formulaire dès la sélection : ils cliquent d'abord sur `[data-modifier]`.
- [ ] **Step 2 :** lancer `npm --prefix app test -- carte`. Résultat attendu : échec sur les nouveaux tests.
- [ ] **Step 3 :** implémenter.
- [ ] **Step 4 :** lancer `npm --prefix app test` puis `npm --prefix app run build`. Résultat attendu : tout passe.
- [ ] **Step 5 : vérification dans le navigateur.** En 1440 × 900 puis en 1280 × 700 :
  - ouvrir la bulle du 18e en lecture, puis en formulaire, et vérifier qu'elle défile ;
  - ouvrir la bulle d'un lieu au bord droit (elle passe à gauche) ;
  - glisser la carte avec la bulle ouverte ;
  - ouvrir l'éditeur des factions.
  
  Capture à l'appui, aucune erreur dans la console.
- [ ] **Step 6 :** commit `feat(carte): bulle ancrée, lecture puis Modifier`.

### Task 7 : Feuille de route et relecture finale

**Files :**
- Modify : `docs/superpowers/plans/2026-11-18-00-feuille-de-route.md` (ligne du plan 12)

- [ ] **Step 1 :** ajouter la ligne 12 à la feuille de route : « Carte en plein écran » ; lien vers ce plan ; résumé : plein écran, couches de la v1, bulle, légende, 3D retirée ; dépend du plan 10 ; statut et branche. Préciser la **bascule** : réinstaller l'appli (`npm --prefix app run tauri build`, puis l'installeur), avec l'accord du MJ avant de fermer son appli.
- [ ] **Step 2 :** passer le skill `web-design-guidelines` sur `carte.css` et `carte-couches.ts` (accessibilité, focus, contrastes dans les deux thèmes), puis corriger ce qui relève de ce plan.
- [ ] **Step 3 :** lancer `npm --prefix app test` et `npm --prefix app run build`. Résultat attendu : tout passe.
- [ ] **Step 4 :** commit `docs: feuille de route, plan 12`.

---

## Annexe A : monuments (nom, type, lon, lat), repris de la v1

```js
const MONUMENTS = [
  ["Notre-Dame", "eglise", 2.3499, 48.8530],
  ["Sacré-Cœur", "eglise", 2.3431, 48.8865],
  ["Saint-Sulpice", "eglise", 2.3348, 48.8510],
  ["La Madeleine", "eglise", 2.3245, 48.8700],
  ["Tour Eiffel", "tour", 2.2945, 48.8584],
  ["Arc de Triomphe", "arc", 2.2950, 48.8738],
  ["Panthéon", "dome", 2.3464, 48.8462],
  ["Invalides", "dome", 2.3125, 48.8550],
  ["Opéra Garnier", "musee", 2.3316, 48.8720],
  ["Louvre", "musee", 2.3376, 48.8606],
  ["Musée d'Orsay", "musee", 2.3266, 48.8600],
  ["Centre Pompidou", "musee", 2.3522, 48.8606],
  ["Gare du Nord", "gare", 2.3553, 48.8809],
  ["Gare de l'Est", "gare", 2.3590, 48.8768],
  ["Gare Saint-Lazare", "gare", 2.3250, 48.8763],
  ["Gare de Lyon", "gare", 2.3735, 48.8443],
  ["Gare d'Austerlitz", "gare", 2.3655, 48.8420],
  ["Gare Montparnasse", "gare", 2.3200, 48.8405],
  ["Père-Lachaise", "cimetiere", 2.3933, 48.8614],
  ["Cimetière de Montmartre", "cimetiere", 2.3315, 48.8873],
  ["Cimetière du Montparnasse", "cimetiere", 2.3266, 48.8380],
  ["Bastille", "colonne", 2.3691, 48.8532],
  ["Concorde (obélisque)", "colonne", 2.3212, 48.8656],
  ["Jardin du Luxembourg", "parc", 2.3372, 48.8462],
  ["Buttes-Chaumont", "parc", 2.3828, 48.8809],
];
```

## Annexe B : libellés et pictogrammes (`TYPES_MONUMENT`, `GLYPHES`)

```js
const REP_TYPES = { eglise:"Église", tour:"Tour", arc:"Arc", dome:"Monument", musee:"Musée", gare:"Gare", cimetiere:"Cimetière", colonne:"Colonne, obélisque", parc:"Jardin" };
const REP_GLYPHS = {
  eglise: '<path d="M-4,5.5V0L0,-2.5L4,0V5.5Z"/><path d="M0,-2.5V-6.5M-1.8,-5H1.8"/>',
  tour: '<path d="M-4.5,5.5L0,-6.5L4.5,5.5"/><path d="M-2.8,1H2.8M-1.6,-2.5H1.6"/><path d="M-1.8,5.5A1.8,1.8 0 0 1 1.8,5.5"/>',
  arc: '<path class="pl" d="M-5,5.5V-4.5H5V5.5H2V1.5A2,2 0 0 0 -2,1.5V5.5Z"/>',
  dome: '<path d="M-5,5.5H5M-4,5.5V1H4V5.5M-3.5,1A3.5,3.5 0 0 1 3.5,1M0,-2.5V-5.5"/>',
  musee: '<path d="M-5.5,-1.5L0,-5.5L5.5,-1.5Z"/><path d="M-3.8,-0.5V4M-1.3,-0.5V4M1.3,-0.5V4M3.8,-0.5V4M-5.5,5.5H5.5"/>',
  gare: '<circle r="5"/><path d="M0,0V-3.2M0,0L2.3,1.3"/>',
  cimetiere: '<path d="M-3.5,5.5V-1.5A3.5,3.5 0 0 1 3.5,-1.5V5.5Z"/><path d="M0,-2.5V3M-1.7,-0.8H1.7"/>',
  colonne: '<path class="pl" d="M-1.4,4.5L-0.9,-4L0,-6.5L0.9,-4L1.4,4.5Z"/><path d="M-4,5.5H4"/>',
  parc: '<path d="M0,5.5V1"/><path class="pl" d="M0,-6C-3.8,-6 -5,-1.5 -3,1H3C5,-1.5 3.8,-6 0,-6Z"/>',
};
```

Dans les glyphes, `class="pl"` désigne une forme pleine (`fill: var(--repere-encre)`). Les autres formes sont en trait (`stroke: var(--repere-encre)`, `fill: none`). Le badge est un `rect` de −8 à 8, `rx` égal à 3,5, rempli de `var(--repere-fond)` avec un trait `var(--repere-trait)`.

## Annexe C : repères réels par arrondissement (`REPERES_ARR`)

```js
const REPERES = {
  1:["Louvre, Tuileries, Palais-Royal","Les Halles","Pont-Neuf, Conciergerie, Sainte-Chapelle (ouest de la Cité)"],
  2:["Palais Brongniart (Bourse)","Passages couverts","BnF Richelieu"],
  3:["Haut-Marais","Musée des Arts et Métiers (pendule de Foucault)","Carreau du Temple (ancienne tour des Templiers)"],
  4:["Notre-Dame et île de la Cité (est)","Île Saint-Louis, Hôtel de Ville","Tour Saint-Jacques (Nicolas Flamel)","Marais, place des Vosges, Hôtel-Dieu"],
  5:["Montagne Sainte-Geneviève, Panthéon","Sorbonne, Quartier latin","Arènes de Lutèce, musée de Cluny","Jardin des Plantes"],
  6:["Jardin du Luxembourg (Sénat)","Saint-Germain-des-Prés","Saint-Sulpice (gnomon)"],
  7:["Tour Eiffel, Champ-de-Mars","Invalides","Assemblée nationale, musée d'Orsay"],
  8:["Champs-Élysées, Arc de Triomphe","Élysée","Concorde, Madeleine"],
  9:["Opéra Garnier (lac souterrain)","Pigalle","Hôtel Drouot (enchères)"],
  10:["Gare du Nord, gare de l'Est","Canal Saint-Martin","Porte Saint-Denis"],
  11:["Bastille (nord)","Oberkampf","Cirque d'Hiver"],
  12:["Bercy, gare de Lyon","Bois de Vincennes","Opéra Bastille, Coulée verte"],
  13:["Quartier asiatique (Olympiades)","BnF François-Mitterrand","Pitié-Salpêtrière","Butte-aux-Cailles"],
  14:["Catacombes (Denfert-Rochereau)","Montparnasse, cimetière","Observatoire"],
  15:["Tour Montparnasse","Institut Pasteur","Île aux Cygnes, parc André-Citroën"],
  16:["Trocadéro, Palais de Tokyo","Bois de Boulogne","Passy"],
  17:["Batignolles (Palais de Justice)","Porte Maillot","Parc Monceau (limite)"],
  18:["Montmartre, Sacré-Cœur","Château-Rouge, Goutte d'Or","Clignancourt (puces de Saint-Ouen juste au nord)","Anciennes carrières de gypse, cimetière de Montmartre"],
  19:["Buttes-Chaumont","La Villette, Cité des sciences","Bassin de la Villette"],
  20:["Père-Lachaise","Belleville, Ménilmontant","Rue du Capitaine-Marchal"] };
```
