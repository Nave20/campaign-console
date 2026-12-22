# Les factions dans l'onglet Forces : plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** l'onglet Forces montre, pour la force choisie, sa faction (case d'attitude au-dessus de la pyramide, textes et notes sous la liste des forces) ; les factions sans force y figurent avec une pyramide « À créer » ; l'onglet Factions disparaît.

**Architecture :** une table fixe relie les identifiants de directions et de forces (`domaine/factions.ts`). Le rendu et les écritures de l'ancienne carte faction sont déplacés dans un module réutilisable (`plans/faction-blocs.ts`), branché dans `plans/forces.ts`. Le serveur et `data.json` ne changent pas.

**Tech Stack :** TypeScript, Vite, Vitest (jsdom), Tauri 2.

**Spec :** `docs/superpowers/specs/2026-12-22-factions-dans-forces-design.md`

## Global Constraints

- Aucun changement du serveur, des routes, des outils MCP ni du format de `data.json` ; les directions restent la collection `directions`, écrites par `api.ecrireDocument("directions", id, doc)`.
- La couche « Factions » de la carte (`plans/carte-factions.ts`, `BlocCarte "factions"`) n'est pas touchée.
- Tout texte venu des données passe par `esc`.
- Interface, code, commentaires et commits en français.
- Animations : rien ne bouge si `<html data-animation="aucune">` (lire le niveau avec `niveau()` de `../mouvement`, comme `plans/reserve.ts`).
- Essais à l'écran sur une copie servie sur le port 30011 ; `BASE` (`app/src/api.ts`) remis à `30010` avant tout commit.
- Travail sur une branche `plan-16/factions-dans-forces` ; ni fusion, ni poussée, ni déploiement sans l'accord du MJ.
- Tests : `npx vitest run` depuis `app/` (863 réussis au départ).

## Review Focus

1. Une note du MJ en cours de frappe dans le bloc faction ne doit pas être effacée par un rendu (nouvelle version de la campagne, clic ailleurs) ; une note refusée par le serveur garde son texte. → test dans la tâche 3.
2. Changer de force pendant qu'une note est tapée : la note part au serveur à la sortie du champ, le bloc suit la nouvelle force. → test dans la tâche 3.
3. Une faction sans force choisie, puis le MJ fait créer la force par Claude (nouvelle version avec `forces[id]`) : la ligne « à créer » laisse place à la vraie force, toujours sélectionnée. → test dans la tâche 3.
4. Une direction supprimée ou un groupe sans aucune force ni faction : pas d'onglet de groupe vide, pas d'erreur. → tests dans les tâches 1 et 3.
5. L'accueil à 8 cartes reste sans chevauchement. → test dans la tâche 4.

---

### Task 1 : lien entre directions et forces (domaine)

**Files :**
- Modify : `app/src/domaine/factions.ts`
- Test : `app/src/domaine/factions.test.ts`

**Interfaces :**
- Produces :
  - `directionDeForce(c: Campagne, forceId: string): [string, Direction] | undefined`
  - `factionsSansForce(c: Campagne, groupe?: string): [string, Direction][]` — directions dont la force correspondante n'existe pas dans `c.forces`, triées par `ordre` ; filtrées sur `d.groupe === groupe` si `groupe` est donné.
  - `groupesForces(c: Campagne): string[]` — groupes des forces dans l'ordre de `ordre` des forces, puis les groupes des factions sans force qui manquent encore, dans l'ordre de `GROUPES_DIRECTION`.

- [ ] **Step 1 : écrire les tests**

Dans `factions.test.ts`, avec une campagne minimale (forces `hermes`, `akashite`, `camarilla` ; directions `hermes`, `akashites`, `camarilla`, `tremere` (Vampires, ordre 5), `marche-gris` (Autres, ordre 7), `turin` (Autres, ordre 8)) :

```ts
it("relie les identifiants qui diffèrent", () => {
  expect(directionDeForce(c, "akashite")?.[0]).toBe("akashites");
  expect(directionDeForce(c, "hermes")?.[0]).toBe("hermes");
  expect(directionDeForce(c, "independants")).toBeUndefined();
});
it("liste les factions sans force, par groupe et par ordre", () => {
  expect(factionsSansForce(c).map(([id]) => id)).toEqual(["tremere", "marche-gris", "turin"]);
  expect(factionsSansForce(c, "Autres").map(([id]) => id)).toEqual(["marche-gris", "turin"]);
});
it("ajoute le groupe Autres après les groupes des forces", () => {
  expect(groupesForces(c)).toEqual(["Traditions", "Vampires", "Autres"]);
});
it("sans faction orpheline, pas de groupe en plus", () => {
  expect(groupesForces({ ...c, directions: {} })).toEqual(["Traditions", "Vampires"]);
});
```

- [ ] **Step 2 : lancer, constater l'échec** — `npx vitest run src/domaine/factions.test.ts` : fonctions inexistantes.

- [ ] **Step 3 : implémenter** dans `factions.ts`, avec la table exacte :

```ts
/** Direction → force quand les identifiants diffèrent ; sinon l'identifiant est le même. */
const FORCE_DE_DIRECTION: Record<string, string> = {
  akashites: "akashite", choeurs: "choeur", euthanatos: "euthanatoi", virtuels: "virtuel",
};
```

- [ ] **Step 4 : relancer** — les tests passent.

- [ ] **Step 5 : commit** — `feat(factions): relier directions et forces`

---

### Task 2 : module des blocs faction

**Files :**
- Create : `app/src/plans/faction-blocs.ts`, `app/src/plans/faction-blocs.css`, `app/src/plans/faction-blocs.test.ts`

**Interfaces :**
- Consumes : `motAttitude`, `TENDANCES`, `equilibre` de `../domaine/factions`.
- Produces :
  - `equilibreHtml(directions: Direction[]): string` — le titre « L'équilibre du Conseil », la phrase de soutien, la barre `role="img"` et sa légende ; mêmes textes et mêmes cas vides que `rendreEquilibre` de `plans/factions.ts`.
  - `creerEditeurFaction(m: Magasin, api: Api, dire: (t: string) => void, rendre: () => void): EditeurFaction`

```ts
export interface EditeurFaction {
  /** Case au-dessus de la pyramide : représentant, crans d'attitude, « Envers le Conseil : <mot> », étiquette de tendance. */
  caseHtml(id: string, d: Direction): string;
  /** Bloc sous la liste : résumé, « Ce qu'on voit », « Ce qui peut les faire changer », sélecteurs Tendance et Attitude, notes du MJ. */
  texteHtml(id: string, d: Direction): string;
  /** Vrai si l'événement venait d'un champ du bloc faction (et a été traité). */
  surChangement(e: Event): boolean;
  surSaisie(e: Event): boolean;
  surSortie(e: FocusEvent): void;
}
```

Le code vient de `plans/factions.ts` (fonction `carte`, `ecrire`, `noter`, `changerSelect`, `surChangement`, `surSaisie`, `surSortie`, maps `saisies` / `enVol` / `echecs`) et garde ses comportements : sélecteurs et zone de notes avec `data-fid` / `data-k`, même `aria-label`, `maxlength="600"`, ligne « dernier événement » (`api.ecrireEtat`) après un changement de tendance ou d'attitude, message « Enregistré, mais le dernier événement n'a pas été mis à jour : … », choix refusé non affiché (appel de `rendre`). Les messages d'erreur passent par `dire`. La case n'a pas de bouton plier. Les classes CSS sont préfixées `fac-` (`fac-case`, `fac-texte`, `fac-crans`, `fac-att`, `fac-tendance t-<tendance>`, `fac-k`, `fac-edition`, `fac-notes`, `fac-equilibre`, `fac-barre`, `fac-legende`) ; leurs styles sont repris de `factions.css`.

- [ ] **Step 1 : écrire les tests** (reprendre ceux de `plans/factions.test.ts` qui portent sur ces comportements, adaptés à l'éditeur monté dans une zone de test qui appelle `caseHtml` / `texteHtml` et branche les trois gestionnaires) :
  - `caseHtml` contient le représentant échappé, cinq crans dont un seul `on`, « Envers le Conseil : Neutre » pour l'attitude 0, l'étiquette de tendance ;
  - `texteHtml` n'affiche pas « Ce qu'on voit » si `signes` est vide ;
  - changer l'attitude appelle `ecrireDocument("directions", id, {...d, attitude: 1})` puis `ecrireEtat` avec le texte `"<nom> : attitude favorable"` ;
  - une note tapée puis un nouveau `texteHtml` (rendu) garde le texte tapé ;
  - une note refusée par le serveur garde son texte et `dire` reçoit le message du serveur ;
  - `equilibreHtml([])` affiche « Aucune Tradition dans les données. ».

- [ ] **Step 2 : lancer, constater l'échec.**
- [ ] **Step 3 : implémenter** `faction-blocs.ts` et `faction-blocs.css`.
- [ ] **Step 4 : relancer** — les tests passent.
- [ ] **Step 5 : commit** — `feat(forces): blocs faction réutilisables`

---

### Task 3 : les factions dans l'onglet Forces

**Files :**
- Modify : `app/src/plans/forces.ts`, `app/src/plans/forces.css`
- Test : `app/src/plans/forces.test.ts`

**Interfaces :**
- Consumes : tâche 1 (`directionDeForce`, `factionsSansForce`, `groupesForces`) ; tâche 2 (`equilibreHtml`, `creerEditeurFaction`).

Changements :
- **Disposition** : la colonne de gauche devient `<div class="frc-gauche"><section class="frc-ensemble" …></section><section class="frc-faction" aria-label="Faction"></section></div>` ; `.frc-faction` est vide (et caché) quand la sélection n'a pas de faction. `.frc-faction` a le même cadre que `.frc-ensemble`.
- **Groupes** : `rendre()` utilise `groupesForces(c)` au lieu des seuls groupes des forces.
- **Équilibre** : quand le groupe affiché est « Traditions », `equilibreHtml(Object.values(c.directions))` est placé en tête de `.frc-ensemble`, sous le `<h2>`.
- **Lignes « à créer »** : après les barres des forces du groupe, une ligne par `factionsSansForce(c, groupe)` : `<button type="button" class="frc-barre frc-a-creer" data-faction="<id>" aria-pressed="…">` avec le nom de la direction et « à créer » à la place des chiffres, sans segments. Un groupe sans force mais avec des factions sans force affiche ces seules lignes (pas « Aucune force dans ce groupe. »).
- **Sélection** : nouvel état `factionId: string | null`, exclusif avec `forceId` (choisir l'un remet l'autre à `null`). Si `factionId` désigne une direction dont la force existe maintenant, la sélection passe à cette force (`forceId` = la force, `factionId = null`). Une direction disparue remet `factionId` à `null`.
- **Détail d'une force avec faction** : `editeur.caseHtml(id, d)` juste après `.frc-detail-tete`, avant les maisons et la pyramide ; `.frc-faction` reçoit `editeur.texteHtml(id, d)`.
- **Détail d'une faction sans force** : `<div class="frc-detail-tete"><h2><nom></h2></div>`, la case, puis `<div class="frc-pyramide frc-a-creer-pyr" aria-label="Pyramide à créer">` : trois marches vides en grisé et le mot « À créer » au centre, puis `<p class="doux">Demande à Claude de créer cette force.</p>`. Pas de bouton « Modifier les places », pas de bilan ni de légende.
- **Événements** : `surChangement`, `surSaisie` et `surSortie` de l'onglet appellent d'abord ceux de l'éditeur ; `surSaisie` met `modifie = true` pour la zone de notes, pour que le rendu reporté attende la sortie du champ (le `saisieEnCours` actuel le permet déjà avec `estChamp`).
- **Animations** : quand la force ou la faction choisie change, `.fac-case` et `.frc-faction` reçoivent une classe passagère `frc-apparait` (fondu et léger glissement, environ 200 ms) ; rien si `niveau() === "aucune"`.
- La vue Cabales / Rédempteurs ne change pas : `.frc-faction` y est vide.

- [ ] **Step 1 : écrire les tests** dans `forces.test.ts` (jeu d'essai : forces `hermes` et `akashite` en Traditions, directions `hermes`, `akashites`, `tremere` en Vampires sans force, `turin` en Autres sans force) :
  - choisir Ordre d'Hermès : `.fac-case` est dans `.frc-detail` avant `.frc-pyramide`, et `.frc-faction` contient la zone de notes `textarea[data-fid="hermes"]` ;
  - choisir la Fraternité akashite affiche la direction `akashites` ;
  - le groupe Traditions affiche `.fac-equilibre` en tête de `.frc-ensemble` ; le groupe Vampires non ;
  - un onglet de groupe « Autres » existe ; il liste `[data-faction="turin"]` avec « à créer » ;
  - choisir `turin` : `.frc-a-creer-pyr` contient « À créer », pas de `[data-modif]` ;
  - une force sans direction (`independants`) : pas de `.fac-case`, `.frc-faction` vide ;
  - faction `tremere` choisie, puis nouvelle version de la campagne avec `forces.tremere` : la force Tremere est choisie (`[data-force="tremere"][aria-pressed="true"]`) ;
  - note tapée dans `.frc-faction` puis nouvelle version de la campagne : le texte tapé est toujours là ;
  - avec `data-animation="aucune"`, changer de force n'ajoute pas `frc-apparait`.
- [ ] **Step 2 : lancer, constater l'échec.**
- [ ] **Step 3 : implémenter.**
- [ ] **Step 4 : relancer toute la suite** — `npx vitest run` : tout passe.
- [ ] **Step 5 : commit** — `feat(forces): factions dans l'onglet Forces`

---

### Task 4 : retrait de l'onglet Factions

**Files :**
- Modify : `app/src/plans.ts`, `app/src/domaine/reduits.ts`, `app/src/domaine/reduits.test.ts`, `app/src/domaine/domaine.test.ts`, `app/src/orbite/disposition.test.ts`, `README.md`, `README.fr.md`
- Delete : `app/src/plans/factions.ts`, `app/src/plans/factions.css`, `app/src/plans/factions.test.ts`

- [ ] **Step 1 : tests**
  - `resumeForces` : quand la campagne a des directions de Traditions, `lignes[0]` est la phrase de soutien (`"1 Tradition sur 1 soutient le Conseil"`, mêmes accords que l'ancien `resumeFactions`) et `lignes[1]` la première ligne des places libres (ou « Aucune place libre ») ; sans direction, `lignes` reste celui d'aujourd'hui. `chiffres` ne change pas.
  - `disposition.test.ts` : le cas « neuf cartes » devient « huit cartes » (`dispositionAccueil(8, …)`, `toHaveLength(8)`), mêmes vérifications.
  - Retirer les tests de `resumeFactions` (`reduits.test.ts`, `domaine.test.ts`) et la mention dans la boucle de `domaine.test.ts:128`.
- [ ] **Step 2 : lancer, constater l'échec** de `resumeForces`.
- [ ] **Step 3 : implémenter** : retirer l'entrée `factions` de `PLANS` et ses imports ; supprimer `resumeFactions` ; adapter `resumeForces` ; supprimer les trois fichiers `plans/factions.*`. Chercher (`grep -rn "onglet Factions\|plan Factions"`) dans `app/src`, `server/` et les deux README les mentions de l'onglet et les rediriger vers l'onglet Forces (les descriptions des outils MCP ne changent que si elles nomment l'onglet ; aucun changement de comportement du serveur).
- [ ] **Step 4 : relancer** `npx vitest run` et `npx tsc --noEmit` depuis `app/` : tout passe.
- [ ] **Step 5 : commit** — `refactor: retrait de l'onglet Factions, réuni dans Forces`

---

### Task 5 : vérification à l'écran

- [ ] Copier `C:\Users\vipir\wod-control-room\data.json` dans le bloc-notes de la session, servir la copie sur le port 30011 (`control_room_server.py http --port 30011 --donnees <copie>`), `BASE` sur 30011, lancer Vite.
- [ ] Vérifier dans le navigateur, dans les deux thèmes : Ordre d'Hermès (case au-dessus de la pyramide, textes sous la liste, équilibre en tête des Traditions) ; changer l'attitude (le dernier événement se met à jour) ; taper une note et changer de force ; groupe Vampires (Tremere et Nosferatu « à créer ») ; groupe Autres ; pyramide « À créer » ; accueil à 8 cartes ; animations en réglage complet puis « aucune ».
- [ ] Rétablir `BASE` à 30010, arrêter le serveur d'essai et Vite, `git diff` sans `api.ts`.
