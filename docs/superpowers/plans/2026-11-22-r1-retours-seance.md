# Plan R1 : retours de la première séance

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** corriger ce qui a gêné le MJ pendant la première séance réelle (22/11) :
- les nuits de crise quittent la Réserve pour leur propre carte ;
- un bouton enregistre une décision (la touche Entrée n'enregistre plus) ; une décision s'écrit sur plusieurs lignes, et son brouillon survit à la fermeture du plan ;
- les fronts liés s'affichent avec leur titre ;
- la Vault affiche correctement tableaux, encadrés et autres mises en forme ;
- un PNJ sans lien de portrait prend l'image qui porte son nom exact.

**Architecture :**
- La carte Crises est un nouveau plan (`plans/crises.ts`) ajouté en septième position de `PLANS`. L'orbite, la disposition et le clavier n'ont rien à changer : ils ne connaissent pas le nombre de plans. Le code des crises est déplacé depuis `plans/reserve.ts`, pas réécrit.
- Le rendu Markdown reste un petit analyseur maison dans `outils/markdown.ts`, qui échappe tout le HTML d'origine. Aucun paquet ajouté.
- Le portrait de secours se décide dans l'index Rust (`vault/index.rs`), au même endroit que le portrait lié, et passe par le même contrôle de confinement.

**Tech Stack :** TypeScript strict, Vite, Vitest + jsdom, CSS, Rust (Tauri 2). Aucun nouveau paquet.

**Spec :** vault, `Projets/Dev/Campaign Console/Retours de séance - 2026-11-22.md` (retours R1 à R8 et décisions du MJ).

**Branche :** `retours/seance-1`, créée depuis `main`.

## Global Constraints

- Aucun nouveau paquet npm ni crate. La CSP `default-src 'self'` est inchangée.
- Tout texte venu des données ou d'une note est échappé avant d'entrer dans le HTML.
- Couleurs par les variables de `theme.css` ; chaque élément nouveau se lit dans les deux thèmes (arcanique, holographique).
- L'appli n'écrit jamais dans la vault.
- Les tests utilisent des données inventées (fabriques de `app/src/domaine/essai.ts`, notes d'essai en Rust) : ni données de campagne ni nom réel.
- Les touches existantes ne changent pas : 1 à 6 gardent leur plan, `n` ouvre Décisions avec le curseur dans la saisie. Crises prend la touche 7.
- Commits terminés par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Pas de push, pas de merge.

## Review Focus

1. **Tableau Obsidian avec un lien à alias** (`[[Note\|Texte]]`) ou une barre échappée (`\|`) dans une cellule : la cellule n'est pas coupée en deux. Test `tableau_lien_alias_et_barre_echappee` (tâche 4).
2. **Lignes commençant par `|` sans ligne de séparation** (`|---|`) : texte ordinaire, pas un tableau à moitié construit. Test `barres_sans_separateur_restent_du_texte` (tâche 4).
3. **Données des unités pas encore reçues** à l'ouverture de Crises : message d'attente, pas d'erreur ; le résumé de la carte reste lisible. Test `crises_sans_unites` (tâche 3).
4. **Entrée dans la saisie ou dans le filtre des fronts** : rien n'est enregistré, et Entrée garde le retour à la ligne dans le détail. Test `entree_n_enregistre_rien` (tâche 1) ; avec la saisie sur plusieurs lignes, Entrée y fait un retour à la ligne (tâche 2).
5. **Lien de portrait vers une image absente**, ou nom d'image dont seule la casse diffère (`Jean Essai.JPG`) : l'image au nom de la note est prise, toujours confinée aux dossiers d'images. Test `portrait_de_secours_par_nom` (tâche 5).

---

### Task 1 : Décisions, bouton d'enregistrement et fronts liés lisibles

**Files :**
- Modify : `app/src/plans/decisions.ts`, `app/src/plans/decisions.css`
- Test : `app/src/plans/decisions.test.ts`

**Interfaces :**
- Consumes : `frontsTries(c)` de `domaine/fronts` (renvoie `[id, Front][]`, `Front` ayant `code` et `titre`).
- Produces : rien pour les autres tâches.

Comportement attendu :
- À droite de la saisie, un bouton **« Enregistrer la décision »** (`data-enregistrer`), placé après « + détail ». Il appelle la création actuelle (`creer`), avec la même garde `enCours`.
- Entrée dans `#saisie-decision` n'enregistre plus rien : supprimer l'écoute `keydown` qui appelait `creer`. Rien d'autre ne la remplace.
- Texte d'attente de la saisie : `Le Conseil décide que… (au ${dateLongue(c.date_jeu)})`.
- **Choix des fronts** (saisie et formulaire de modification), même composant dans les deux cas :
  - une liste de cases, une par front, libellée `F12 · Titre du front` (code en police mono, titre en texte normal), sur deux colonnes, une seule sous 700 px ;
  - au-dessus de la liste, un champ `type="search"` « Filtrer les fronts » (`aria-label="Filtrer les fronts"`) qui masque (`hidden`) les lignes dont ni le code ni le titre ne contiennent le terme (comparaison avec `normaliser`, déjà présent dans le fichier). Les cases cochées et masquées restent cochées ;
  - le résumé du `<details class="fronts-lies">` affiche le nombre choisi et les codes : `Fronts liés (2) : F1, F12`, ou `Fronts liés` quand rien n'est coché. Il se met à jour à chaque case cochée.
- Dans la liste des décisions, chaque puce de front porte `title="<titre du front>"`.

- [ ] **Step 1 : écrire les tests qui échouent**

Remplacer les tests « Entrée crée la décision à la date en jeu » et « deux Entrée de suite ne créent qu'une décision » ; adapter ceux qui appelaient `entree(saisie)` pour cliquer sur le bouton.

```ts
it("bouton_cree_la_decision_a_la_date_en_jeu", async () => {
  // saisie "Décision d'essai", clic sur [data-enregistrer]
  // → api.creerDecision appelé une fois avec { date: <date_jeu>, titre: "Décision d'essai", detail: "", fronts: [] }
});
it("entree_n_enregistre_rien", () => {
  // Entrée sur #saisie-decision puis sur le champ "Filtrer les fronts" → api.creerDecision jamais appelé
  // la saisie garde son texte
});
it("deux_clics_de_suite_ne_creent_qu_une_decision", async () => {
  // deux clics sans attendre → api.creerDecision appelé une fois
});
it("fronts_lies_affiches_avec_leur_titre", () => {
  // campagne à deux fronts inventés { code: "F1", titre: "Front d'essai un" }, { code: "F12", titre: "Front d'essai deux" }
  // le texte des labels de .fronts-lies contient "F1 · Front d'essai un" et "F12 · Front d'essai deux"
});
it("filtre_des_fronts_garde_les_choix", () => {
  // cocher F1, taper "deux" dans le filtre → la ligne F1 est hidden, F12 visible ; la case F1 reste cochée
  // enregistrer → fronts: [<id de F1>]
});
it("resume_des_fronts_lies", () => {
  // rien coché → summary "Fronts liés" ; cocher F1 et F12 → "Fronts liés (2) : F1, F12"
});
```

- [ ] **Step 2 : vérifier qu'ils échouent**

Run : `cd app; npx vitest run src/plans/decisions.test.ts`
Expected : FAIL sur les six nouveaux tests (bouton absent, libellés sans titre).

- [ ] **Step 3 : réaliser le comportement ci-dessus dans `decisions.ts` et `decisions.css`**

Une fonction locale `choixFronts(c: Campagne, coches: Set<string>): string` produit le HTML commun (filtre, liste, résumé) pour la saisie et le formulaire ; une seule fonction d'écoute gère le filtre et le résumé pour les deux. `majFronts` continue de ne refaire la liste que si les fronts changent, en gardant les cases cochées et le terme du filtre.

- [ ] **Step 4 : vérifier que tout passe**

Run : `cd app; npx vitest run src/plans/decisions.test.ts src/orbite/orbite.test.ts; npx tsc --noEmit`
Expected : PASS, aucune erreur de type. Le test de la touche `n` passe toujours.

- [ ] **Step 5 : commit**

```bash
git add app/src/plans/decisions.ts app/src/plans/decisions.css app/src/plans/decisions.test.ts
git commit -m "feat(app): bouton d'enregistrement des décisions, fronts liés avec leur titre"
```

### Task 2 : Décisions, brouillon persistant et retours à la ligne

**Files :**
- Modify : `app/src/plans/decisions.ts`, `app/src/plans/decisions.css`
- Test : `app/src/plans/decisions.test.ts`

**Interfaces :**
- Consumes : la tâche 1 (bouton `data-enregistrer`, composant de choix des fronts).
- Produces : `export const CLE_BROUILLON = "campaign-console:brouillon-decisions"` dans `plans/decisions.ts`.

Comportement attendu :
- **Retours à la ligne.** `#saisie-decision` devient un `<textarea rows="2" maxlength="160">` qui grandit avec son contenu jusqu'à 6 lignes (`field-sizing: content` avec `max-height`, et `rows` en repli). Entrée y fait un retour à la ligne. Le champ Titre du formulaire de modification devient lui aussi un `<textarea>`. À l'affichage, titre (`.titre-dec`) et détail gardent leurs retours à la ligne (`white-space: pre-line`). Le texte est envoyé tel quel : seuls les espaces de début et de fin sont retirés, comme aujourd'hui.
- **Brouillon persistant.** Ce qui est tapé et pas encore enregistré survit à la fermeture du plan et au redémarrage de l'appli :
  - saisie d'une nouvelle décision : titre, détail, fronts cochés, détail ouvert ou non ;
  - formulaire de modification ouvert : identifiant de la décision et ses champs (date, titre, détail, fronts).
  - Stockage : `localStorage[CLE_BROUILLON]`, un JSON `{ nouvelle?: {...}, edition?: { id, ... } }`, écrit à chaque `input` ou `change` dans ces champs. Lecture et écriture dans un `try/catch` : sans stockage, le plan marche comme avant.
  - À l'ouverture du plan, le brouillon est remis dans les champs. Le formulaire de modification n'est rouvert que si la décision existe encore (sinon son brouillon est effacé). Les fronts disparus entre-temps sont ignorés.
  - Un enregistrement réussi efface la partie correspondante du brouillon ; « Annuler » efface celle du formulaire. Un échec la garde.

- [ ] **Step 1 : écrire les tests qui échouent**

```ts
it("retours_a_la_ligne_gardes", async () => {
  // saisie "Ligne un\nLigne deux", clic Enregistrer → creerDecision reçoit titre "Ligne un\nLigne deux"
  // décision existante au détail "a\nb" → .titre-dec et le détail déplié contiennent le "\n" (textContent)
  // Entrée dans la saisie n'appelle pas creerDecision
});
it("brouillon_survit_a_la_fermeture_du_plan", () => {
  // taper un titre, un détail, cocher F1 ; appeler la fonction de nettoyage ; rouvrir ouvrirDecisions sur une zone neuve
  // → mêmes titre, détail, F1 coché, détail visible
});
it("brouillon_efface_apres_enregistrement", async () => {
  // enregistrer avec succès → localStorage[CLE_BROUILLON] n'a plus de partie "nouvelle" ; réouverture : saisie vide
});
it("brouillon_garde_apres_echec", async () => {
  // creerDecision rejette → réouverture : le titre tapé est toujours là
});
it("brouillon_de_modification", () => {
  // ouvrir Modifier sur d1, changer le titre, fermer puis rouvrir le plan → formulaire rouvert sur d1 avec le titre changé
  // si d1 a été supprimée entre-temps → pas de formulaire, brouillon d'édition effacé
});
it("sans_stockage_le_plan_marche", () => {
  // localStorage.getItem et setItem qui lèvent → le plan s'ouvre, l'enregistrement fonctionne
});
```

Chaque test vide `localStorage` dans un `beforeEach`.

- [ ] **Step 2 : vérifier qu'ils échouent**

Run : `cd app; npx vitest run src/plans/decisions.test.ts`
Expected : FAIL sur les six nouveaux tests.

- [ ] **Step 3 : réaliser le comportement ci-dessus**

- [ ] **Step 4 : vérifier que tout passe**

Run : `cd app; npx vitest run src/plans/decisions.test.ts src/orbite/orbite.test.ts; npx tsc --noEmit`
Expected : PASS. La touche `n` met toujours le focus dans `#saisie-decision`.

- [ ] **Step 5 : commit**

```bash
git add app/src/plans/decisions.ts app/src/plans/decisions.css app/src/plans/decisions.test.ts
git commit -m "feat(app): décisions sur plusieurs lignes, brouillon gardé à la fermeture du plan"
```

### Task 3 : carte Crises

**Files :**
- Create : `app/src/plans/crises.ts`, `app/src/plans/crises.css`, `app/src/plans/crises.test.ts`
- Modify : `app/src/plans/reserve.ts`, `app/src/plans/reserve.css`, `app/src/plans/reserve.test.ts`, `app/src/plans.ts`, `app/src/domaine/reduits.ts`, `app/src/domaine/domaine.test.ts`, `app/src/outils.ts`

**Interfaces :**
- Consumes : `couverture`, `engager`, `statutEffectif`, `unitesTriees` de `domaine/reserve` ; `creerReport` n'est pas nécessaire (aucun champ de texte dans ce plan).
- Produces :
  - `export function ouvrirCrises(zone: HTMLElement, m: Magasin, api: Api = defautApi): () => void` dans `plans/crises.ts` ;
  - `export function resumeCrises(d: Donnees): ResumePlan` dans `domaine/reduits.ts` ;
  - `export function ronds(n: number | undefined): string` déplacé dans `app/src/outils.ts`, importé par Réserve et Crises.

Comportement attendu :
- `PLANS` reçoit en dernier `{ id: "crises", titre: "Crises", resume: resumeCrises, ouvrir: (zone, m) => ouvrirCrises(zone, m) }`. Les six premiers plans gardent leur rang.
- Le plan Crises affiche exactement ce que montrait le bloc « Nuits de crise » de la Réserve : tri par date puis `ordre`, « Cette nuit / Passée / Dans N jours », menaces, couverture, unités engagées avec « × » (`aria-label="Retirer <nom>"`), liste « Engager une unité… », et le même « dernier événement » après un engagement. Les messages d'erreur vont dans un `role="alert"` en tête du plan.
- Rendu refait seulement quand la version de la campagne, celle des unités ou l'erreur change ; focus (`cleFocus`/`rendreFocus`) et défilement (`zone.scrollTop`) conservés.
- Sans campagne ou sans unités : `<p class="doux">` avec l'erreur du magasin ou « En attente du serveur ».
- La Réserve perd le bloc « Nuits de crise », `rendreCrises`, `engagerSur`, l'écoute `data-crise` et le cas `data-retirer`. Son résumé devient `chiffres: pluriel(n, "unité", "unités")` (les crises n'y sont plus comptées). Les styles `.crise`, `.entete-crise`, `.titre-crise`, `.menace`, `.couv` et ceux des puces d'unité engagée passent dans `crises.css`.
- `resumeCrises` :
  - sans campagne : `ATTENTE` ;
  - prochaine nuit (date ≥ date en jeu, la plus proche, puis `ordre`) : lignes `[`Prochaine : ${titre}`, `${quand} · ${k} menace(s) couverte(s) sur ${n}`]`, où `quand` vaut « cette nuit » ou « dans N jour(s) » et `k` compte les menaces à l'état `couverte` (0 si les unités manquent) ;
  - aucune nuit à venir : lignes `["Aucune nuit de crise à venir"]` ;
  - `chiffres` : `pluriel(total, "nuit de crise", "nuits de crise")`.

- [ ] **Step 1 : écrire les tests qui échouent**

Déplacer `engager_depuis_crise` et `couverture et retrait` de `reserve.test.ts` vers `crises.test.ts` (même monteur, adapté à `ouvrirCrises`), sans changer leurs attentes. Dans `clic_preserve_apres_champ_modifie`, remplacer le bouton « Retirer A » par « Supprimer » de la carte d'unité et attendre l'apparition de « Confirmer la suppression ».

```ts
// crises.test.ts
it("crises_sans_unites", () => {
  // magasin avec campagne mais sans appliquerUnites → texte "En attente du serveur", aucune exception
});
it("rendu_conserve_le_focus", () => {
  // focus sur select[data-crise], nouvelle version des unités → le select a toujours le focus
});
it("plan_crises_en_septieme_position", () => {
  // PLANS.map(p => p.id) se termine par "crises", et PLANS.findIndex(p => p.id === "vault") === 5
});
// reserve.test.ts
it("reserve_sans_nuits_de_crise", () => {
  // campagne avec une crise → la Réserve ne contient ni "Nuits de crise" ni select[data-crise]
});
// domaine.test.ts
it("resume_crises", () => {
  // date_jeu 2019-04-20 ; crise passée (2019-04-10), crise c2 le 2019-04-23 à deux menaces dont une couverte
  // → lignes ["Prochaine : <titre c2>", "dans 3 jours · 1 menace couverte sur 2"], chiffres "2 nuits de crise"
  // sans crise à venir → ["Aucune nuit de crise à venir"] ; campagne null → ATTENTE
});
```

- [ ] **Step 2 : vérifier qu'ils échouent**

Run : `cd app; npx vitest run src/plans/crises.test.ts src/plans/reserve.test.ts src/domaine/domaine.test.ts`
Expected : FAIL (module `./crises` introuvable, `resumeCrises` absent, Réserve qui montre encore les crises).

- [ ] **Step 3 : créer `plans/crises.ts` en déplaçant le code de la Réserve, puis brancher `PLANS` et `resumeCrises`**

- [ ] **Step 4 : vérifier que tout passe**

Run : `cd app; npx vitest run; npx tsc --noEmit`
Expected : toute la suite PASS, aucune erreur de type.

- [ ] **Step 5 : commit**

```bash
git add app/src
git commit -m "feat(app): carte Crises, les nuits de crise quittent la Réserve"
```

### Task 4 : rendu Markdown complet dans la Vault

**Files :**
- Modify : `app/src/outils/markdown.ts`, `app/src/plans/vault.css`
- Test : `app/src/outils/markdown.test.ts`

**Interfaces :**
- Consumes : `esc` de `outils`.
- Produces : `rendreMarkdown(texte: string): string`, même signature. Ses sorties existantes ne changent pas (les tests actuels passent tels quels).

Éléments à reconnaître (tout le HTML d'origine reste échappé) :

| Source | Sortie |
|---|---|
| Tableau : ligne d'en-tête `\| a \| b \|`, puis ligne de séparation (`\|---\|:---:\|`), puis lignes | `<div class="tableau"><table><thead><tr><th>…</th></tr></thead><tbody><tr><td>…</td></tr></tbody></table></div>` ; cellules passées par `enLigne` ; alignement `:---:` / `---:` en `style="text-align:center"` / `right` ; ligne trop courte complétée de cellules vides, trop longue tronquée |
| Découpage des cellules | sur `\|` non échappé et hors de `[[…]]` ; `\|` devient `\|` littéral, `[[Note\|Texte]]` reste un lien à alias |
| `> [!type] Titre` (aussi `[!type]-` et `[!type]+`) et lignes `>` suivantes | `<aside class="encadre encadre-<type>"><p class="encadre-titre">Titre</p>…contenu rendu…</aside>` ; sans titre, le type avec sa majuscule (`Note`) ; `<type>` réduit à `[a-z-]` |
| `> texte` (citation simple) | `<blockquote>…contenu rendu…</blockquote>` |
| `1. x` | `<ol><li>x</li></ol>` |
| Listes imbriquées (2 espaces ou une tabulation par niveau) | `<ul>`/`<ol>` imbriqués dans le `<li>` parent |
| `#### T` à `###### T` | `<h6>T</h6>` (les niveaux 1 à 3 restent `h3` à `h5`) |
| `---`, `***` seuls sur une ligne | `<hr>` |
| Bloc de code ```` ``` ```` | `<pre><code>…</code></pre>` ; si la langue est `dataview` ou `dataviewjs` : `<p class="doux">Requête Dataview : visible dans Obsidian.</p>` |
| `` `code` ``, `==surligné==`, `~~barré~~` | `<code>`, `<mark>`, `<del>` |
| `%%commentaire%%`, sur une ou plusieurs lignes | supprimé |

Le contenu d'un encadré ou d'une citation est rendu par un appel récursif sur les lignes débarrassées de leur `>` initial.

- [ ] **Step 1 : écrire les tests qui échouent**

```ts
it("tableau_simple", () => {
  expect(rendreMarkdown("| A | B |\n|---|:-:|\n| 1 | **2** |")).toBe(
    '<div class="tableau"><table><thead><tr><th>A</th><th style="text-align:center">B</th></tr></thead>'
    + '<tbody><tr><td>1</td><td style="text-align:center"><strong>2</strong></td></tr></tbody></table></div>');
});
it("tableau_lien_alias_et_barre_echappee", () => {
  const h = rendreMarkdown("| Qui | Note |\n|---|---|\n| [[Jean Essai\\|Jean]] | a \\| b |");
  expect(h).toContain('<button type="button" class="lien-note" data-note="Jean Essai">Jean</button>');
  expect(h).toContain("<td>a | b</td>");
  expect(h.match(/<td/g)).toHaveLength(2);
});
it("barres_sans_separateur_restent_du_texte", () => {
  expect(rendreMarkdown("| a | b |\n| c | d |")).not.toContain("<table");
});
it("encadre_et_citation", () => {
  expect(rendreMarkdown("> [!warning] Attention\n> **Texte**")).toBe(
    '<aside class="encadre encadre-warning"><p class="encadre-titre">Attention</p><p><strong>Texte</strong></p></aside>');
  expect(rendreMarkdown("> [!note]\n> x")).toContain('<p class="encadre-titre">Note</p>');
  expect(rendreMarkdown("> cité")).toBe("<blockquote><p>cité</p></blockquote>");
});
it("listes_numerotees_et_imbriquees", () => {
  expect(rendreMarkdown("1. a\n2. b")).toBe("<ol><li>a</li><li>b</li></ol>");
  expect(rendreMarkdown("- a\n  - b\n- c")).toBe("<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>");
});
it("titres_profonds_trait_code_et_dataview", () => {
  expect(rendreMarkdown("#### T")).toBe("<h6>T</h6>");
  expect(rendreMarkdown("a\n\n---\n\nb")).toBe("<p>a</p>\n<hr>\n<p>b</p>");
  expect(rendreMarkdown("```\n<b>x</b>\n```")).toBe("<pre><code>&lt;b&gt;x&lt;/b&gt;</code></pre>");
  expect(rendreMarkdown("```dataview\nTABLE x\n```")).toBe('<p class="doux">Requête Dataview : visible dans Obsidian.</p>');
});
it("en_ligne_code_surligne_barre_commentaire", () => {
  expect(rendreMarkdown("`c` ==m== ~~d~~")).toBe("<p><code>c</code> <mark>m</mark> <del>d</del></p>");
  expect(rendreMarkdown("a %%caché%% b")).toBe("<p>a  b</p>");
  expect(rendreMarkdown("a\n%%\ncaché\n%%\nb")).not.toContain("caché");
});
```

Les égalités exactes fixent la forme ; l'implémenteur peut ajuster les espaces entre blocs (`\n`) tant que les tests existants et ceux-ci passent, en mettant à jour l'attente du test et en le signalant dans son rapport.

- [ ] **Step 2 : vérifier qu'ils échouent**

Run : `cd app; npx vitest run src/outils/markdown.test.ts`
Expected : FAIL sur les sept nouveaux tests ; les anciens passent.

- [ ] **Step 3 : réaliser l'analyseur dans `markdown.ts` et les styles dans `vault.css`**

Styles sous `.texte-note` : tableau à bordures fines (`var(--liseré)`), en-tête en `var(--accent)`, conteneur `.tableau` avec `overflow-x: auto` pour les tableaux larges ; encadré bordé à gauche (`var(--accent-2)`), titre en gras ; `blockquote` en retrait, texte doux ; `mark` lisible dans les deux thèmes ; `pre` qui défile horizontalement.

- [ ] **Step 4 : vérifier que tout passe**

Run : `cd app; npx vitest run src/outils/markdown.test.ts src/plans/vault.test.ts; npx tsc --noEmit`
Expected : PASS.

- [ ] **Step 5 : commit**

```bash
git add app/src/outils/markdown.ts app/src/outils/markdown.test.ts app/src/plans/vault.css
git commit -m "feat(app): la Vault affiche tableaux, encadrés, citations, listes imbriquées et code"
```

### Task 5 : portrait de secours par le nom de la note

**Files :**
- Modify : `app/src-tauri/src/vault/index.rs`
- Test : module de tests du même fichier

**Interfaces :**
- Produces : `fn portrait_de(&self, cle: &str) -> Option<PathBuf>` (privée), utilisée par `note()` et `portrait_a_copier()`. Le type `NoteComplete` ne change pas.

Règle :
1. Si la propriété `portrait` donne un lien qui se résout (`self.image`), c'est le portrait.
2. Sinon (propriété absente, vide ou image introuvable), on cherche dans l'index des images `<nom du fichier de la note sans .md>.<ext>` pour `ext` dans l'ordre `jpg`, `jpeg`, `png`, `webp`, sans tenir compte de la casse (l'index est déjà en minuscules).
3. Le résultat passe par `confiner` comme aujourd'hui.

`portrait_a_copier` garde ses messages : « Cette note n'a pas de portrait. » quand ni lien ni image au nom de la note n'existent.

- [ ] **Step 1 : écrire les tests qui échouent**

```rust
#[test]
fn portrait_de_secours_par_nom() {
    // notes d'essai : "Projets/Jean Essai.md" avec portrait: "" ; "Projets/Anne Essai.md" avec portrait: "[[Absente.jpg]]" ;
    // "Projets/Paul Essai.md" sans propriété ; images "Images/Jean Essai.JPG" et "Images/Anne Essai.png"
    // → note("Projets/Jean Essai.md").portrait = Some(<chemin de Jean Essai.JPG>)
    // → note("Projets/Anne Essai.md").portrait = Some(<chemin de Anne Essai.png>)
    // → note("Projets/Paul Essai.md").portrait = None
    // → portrait_a_copier("Projets/Jean Essai.md") est Ok ; pour Paul : Err contenant "pas de portrait"
}
#[test]
fn portrait_lie_prioritaire() {
    // "Projets/Jean Essai.md" avec portrait: "[[Autre Essai.jpg]]", images "Autre Essai.jpg" et "Jean Essai.jpg"
    // → le portrait est Autre Essai.jpg
}
```

- [ ] **Step 2 : vérifier qu'ils échouent**

Run : `cd app/src-tauri; cargo test portrait`
Expected : FAIL sur `portrait_de_secours_par_nom` ; `portrait_lie_prioritaire` peut déjà passer.

- [ ] **Step 3 : écrire `portrait_de` et l'utiliser dans `note()` et `portrait_a_copier()`**

- [ ] **Step 4 : vérifier que tout passe**

Run : `cd app/src-tauri; cargo test`
Expected : tous les tests PASS (dont `portrait_confine` et `image_piegee`, inchangés).

- [ ] **Step 5 : commit**

```bash
git add app/src-tauri/src/vault/index.rs
git commit -m "feat(vault): un PNJ sans lien de portrait prend l'image à son nom"
```

### Task 6 : vérification, liens de portrait à proposer et livraison (contrôleur)

**Files :**
- Create (vault) : `Sortant/Liens de portrait à valider - Campaign Console.md`, `Projets/Dev/Campaign Console/Visite guidée - retours de séance 1.md`
- Modify (vault) : `Projets/Dev/Campaign Console/Retours de séance - 2026-11-22.md`, `Accueil Campaign Console.md`, `.milestone/timeline.json`
- Modify : `docs/superpowers/plans/2026-11-18-00-feuille-de-route.md`, `docs/superpowers/plans/2026-11-22-05b-mouvement.md`

- [ ] **Step 1 : vérification à l'écran** (appli lancée sur les vraies données, lecture seule : aucune décision, aucun engagement créés)
  - accueil à sept cartes en 1536 × 864 et 1280 × 720 : aucune carte ne se chevauche, l'anneau reste dégagé ;
  - touche 7 → Crises ; Réserve sans nuits de crise ;
  - Décisions : bouton visible, liste des fronts lisible, filtre ; une décision sur deux lignes ; un brouillon qui survit au passage vers un autre plan (sans l'enregistrer) ;
  - Vault : « Forces de Paris (2019) » en tableau ; une note à encadrés ; une fiche de PNJ qui gagne un portrait (Alphonso Addeo ou Charles Bon) ;
  - les deux thèmes.
- [ ] **Step 2 : liste des liens de portrait.** Pour chaque fiche de `02 - Personnages/PNJ` au portrait vide, proposer une image probable dans `Ressources/Images` (nom complet, puis nom partiel ou jeton), en tableau : fiche · image proposée · certitude. Rien n'est écrit dans les fiches ; le MJ valide la liste avant toute écriture.
- [ ] **Step 3 : plan 5b.** Remplacer « six plans » par « sept plans » et passer la cascade de six à sept blocs si elle compte les cartes de l'orbite (lignes 244-251 et 569) ; aucune autre modification.
- [ ] **Step 4 : tests complets** (`npx vitest run`, `cargo test`, tests du serveur), installateur reconstruit.
- [ ] **Step 5 : vault.** Visite guidée en tableau (un composant par ligne, ✅ ⏳ ❌), statuts des retours R1 à R8, journal, planning ; feuille de route : ligne « Retours de séance 1 ».
