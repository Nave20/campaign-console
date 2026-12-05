# Onglets Cabales et Rédempteurs du plan Forces : plan de travail

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Ajouter au plan Forces deux onglets, « Cabales » et « Rédempteurs », qui regroupent les occupants par valeur du champ `cabale` à travers les forces. Ils affichent la mission de l'unité rattachée et offrent les mêmes actions que le détail d'une force.

**Architecture:** Les calculs (regroupement, rapprochement cabale ↔ unité, tri, résumé des forces) vont dans un nouveau module de domaine pur, `domaine/cabales.ts`. Le plan `plans/forces.ts` reçoit un second mode d'affichage, piloté par un état `vue` distinct de `groupe`, et réutilise ses lignes d'occupant et son formulaire. Le brouillon porte désormais sa force, ce qui libère l'enregistrement de `forceId`.

**Tech Stack:** TypeScript, Vite, Vitest (jsdom), Tauri 2. Rendu en chaînes HTML échappées avec `esc`.

**Spec:** `docs/superpowers/specs/2026-12-05-forces-cabales-design.md`

**Branche :** `plan-13/cabales`, à partir de `main`.

## Global Constraints

- Aucun nouveau champ dans les données : tout repose sur `cabale` et `nature` des occupants, et sur `nom`, `groupe`, `ordre` et `statut` des unités.
- Pas de changement du serveur.
- Tout texte venu du serveur ou de la vault passe par `esc`, attributs `data-*` compris.
- Une cabale = les occupants dont `normaliser(cabale)` est identique et non vide (`normaliser` de `domaine/forces.ts`).
- Ordre des onglets : `… Vampires | Cabales | Rédempteurs`.
- Message sans cabale : « Aucune cabale pour l'instant. Renseigne le champ Cabale d'un occupant. »
- Intertitres de l'onglet Cabales : « Rédempteurs » puis « Autres cabales et bandes ».
- Bouton d'ajout : « Ajouter un membre ».
- Tests : `npm --prefix app test` (Vitest), et `npm --prefix app run build` pour le typage.
- Essai à l'écran : jamais sur le port 30010 (vraies données). Serveur d'essai sur 30011 avec une copie de `data.json` ; `BASE` d'`app/src/api.ts` rétabli avant tout commit.

## Review Focus

1. **Changer la cabale d'un membre depuis la vue de sa cabale** : il sort de la liste. Si la cabale devient vide et n'a pas d'unité, la sélection retombe à « aucune cabale choisie », sans erreur. *(Test : tâche 2.)*
2. **Même cabale écrite différemment** (« Mercure », « mercure », « Mercure  ») : une seule cabale, nommée par la forme la plus fréquente. *(Test : tâche 1.)*
3. **Unités pas encore chargées** (`m.unites` null) : les onglets marchent quand même, et une cabale de Rédempteurs se reconnaît à la nature de ses membres, sans bloc mission. Quand les unités arrivent, la vue se rafraîchit. *(Tests : tâches 1 et 3.)*
4. **Occupant d'une force disparue** (`c.forces[o.force]` absent) : il n'apparaît dans aucune cabale, sans plantage. *(Test : tâche 1.)*
5. **Nom de cabale contenant `<`, `"` ou `'`** : échappé dans le texte et dans `data-cabale`, et le clic sur l'étiquette retrouve bien la cabale. *(Test : tâche 4.)*

---

### Task 1: Domaine des cabales

**Files:**
- Create: `app/src/domaine/cabales.ts`
- Test: `app/src/domaine/cabales.test.ts`

**Interfaces:**
- Consumes: `normaliser(t: string): string` de `domaine/forces.ts` ; types `Campagne`, `Occupant`, `Unite`, `Force` de `types.ts` ; `campagne()` de `domaine/essai.ts` pour les tests.
- Produces:
  ```ts
  export interface Cabale {
    cle: string;                     // normaliser(nom)
    nom: string;                     // forme affichée
    redempteurs: boolean;            // un membre de nature "redempteur", ou une unité rattachée
    membres: [string, Occupant][];   // rang décroissant, puis nom (localeCompare "fr"), "Sans nom" en dernier à rang égal
    uniteId: string | null;
    ordre: number | null;            // unite.ordre, sinon null
  }
  export function nomDepuisUnite(nomUnite: string): string | null;
  export function cabales(c: Campagne, unites: Record<string, Unite> | null): Cabale[];
  export function pourOnglet(cs: Cabale[], onglet: "cabales" | "redempteurs"): { redempteurs: Cabale[]; autres: Cabale[] };
  export function resumeForces(membres: [string, Occupant][], forces: Record<string, Force>): string;
  ```

- [ ] **Step 1: Write the failing tests** in `cabales.test.ts` (données inventées, comme dans `forces.test.ts`)

```ts
describe("nomDepuisUnite", () => {
  it.each([
    ["Rédempteurs de Mercure", "Mercure"], ["Rédempteurs de la Terre", "Terre"],
    ["Rédempteurs d'Uranus", "Uranus"], ["Rédempteur de Pluton (Konstantin Varga)", "Pluton"],
    ["Rédempteurs de Mars", "Mars"], ["Parlesonges", null], ["Anarchs de Dalia Nakache", null],
  ])("%s → %s", (n, attendu) => expect(nomDepuisUnite(n)).toBe(attendu));
});

describe("cabales", () => {
  it("regroupe sans tenir compte de la casse ni des espaces, nomme par la forme la plus fréquente");
    // occupants cabale "Mercure", "Mercure", "mercure " → une cabale, nom "Mercure", 3 membres
  it("ignore les cabales vides ou blanches et les occupants d'une force inconnue");
    // cabale "" et "   " → aucune cabale ; occupant force "fantome" cabale "X" → aucune cabale "x"
  it("trie les membres par rang décroissant puis par nom, sans nom en dernier");
  it("marque redempteurs par la nature d'un membre, sans unités");
    // unites null : cabale "Mercure" (un membre redempteur) → redempteurs true, uniteId null ; "Porcelaine" (pnj) → false
  it("rattache l'unité par son nom, pas par son identifiant");
    // unité r-terre nom "Rédempteurs de Mars" groupe "Rédempteurs" ordre 4 ; cabale "Mars" → uniteId "r-terre", ordre 4
    // unité d'un autre groupe ("Traditions") nommée "Rédempteurs de X" → non rattachée
  it("crée une cabale vide pour une unité de Rédempteurs sans membre");
    // unité "Rédempteurs de Saturne" ordre 6, aucun occupant → { nom: "Saturne", membres: [], redempteurs: true, uniteId, ordre: 6 }
});

describe("pourOnglet", () => {
  it("redempteurs : seulement les cabales de Rédempteurs, par ordre d'unité puis par nom");
    // ordres 2, null, 1 → [ordre 1, ordre 2, sans ordre] ; autres: []
  it("cabales : Rédempteurs dans le même ordre, autres par nom");
});

describe("resumeForces", () => {
  it("compte par force, la plus nombreuse d'abord, ×n au-delà de un");
    // 2 membres "Ordre d'Hermès", 1 "Fils de l'Éther" → commence par l'abréviation d'Hermès suivie de " ×2", puis ", " et celle de l'Éther
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm --prefix app test -- cabales`
Expected: FAIL, module `./cabales` introuvable.

- [ ] **Step 3: Implement `domaine/cabales.ts`**

- `nomDepuisUnite` : expression `^R[ée]dempteurs?\s+(?:de la |de l'|de l’|du |des |de |d'|d’)(.+?)(?:\s*\(.*\))?$`, insensible à la casse ; sinon `null`.
- `cabales` : une unité est rattachable si `groupe` vaut « Rédempteurs » (comparé avec `normaliser`) et si `nomDepuisUnite` donne un nom. Le rattachement se fait sur `normaliser(nomDepuisUnite(nom)) === cle`. Pour une cabale qui a des membres, le nom affiché vient des membres. Il ne vient de l'unité que pour une cabale vide.
- `resumeForces` : l'abréviation d'une force est laissée au constructeur. Elle doit rester courte et reconnaissable (par exemple le dernier mot significatif du nom, avec une majuscule). Une force inconnue est ignorée.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm --prefix app test -- cabales`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/src/domaine/cabales.ts app/src/domaine/cabales.test.ts
git commit -m "feat(domaine): cabales regroupées par-dessus les forces, rattachées aux unités"
```

---

### Task 2: Onglets Cabales et Rédempteurs, liste et membres

**Files:**
- Modify: `app/src/plans/forces.ts` (état, `rendreOnglets`, `rendreEnsemble`, `rendreDetail`, `ligneOccupant`, `formulaire`, `enregistrer`, `surClic`, `surSaisie`)
- Modify: `app/src/plans/forces.css`
- Test: `app/src/plans/forces.test.ts`

**Interfaces:**
- Consumes: `cabales`, `pourOnglet`, `resumeForces`, `Cabale` (tâche 1) ; `m.unites?.unites ?? null`.
- Produces (internes au plan, repris par les tâches 3 à 5) :
  - état `let vue: "cabales" | "redempteurs" | null = null;` (null = un groupe de forces) et `let cabaleCle: string | null = null;` ;
  - onglets `<button role="tab" data-onglet="cabales|redempteurs">` (distincts de `data-groupe`) ;
  - lignes de gauche `<button class="frc-barre" data-cabale-choix="<cle>" aria-pressed>` ;
  - `Brouillon` gagne `force: string` : la force de l'occupant modifié, ou celle choisie à l'ajout. `enregistrer`, `formulaire` et le suivi de « place en plus » dans `surSaisie` lisent `c.forces[b.force]`, plus `forceId`.
  - `ligneOccupant(id, o, f, tout, fs, origine = "")` : `origine` est mis en tête des étiquettes s'il n'est pas vide.

- [ ] **Step 1: Write the failing tests** (ajouter aux données d'essai : `o5` cabale « Mercure » dans `cercle`, nature `redempteur`, rang 3, nom « Rémi Planète » ; `o2` cabale « Mercure » ; `o4` cabale « Porcelaine »)

```ts
describe("plan Forces : cabales", () => {
  it("ajoute les onglets Cabales puis Rédempteurs après les groupes");
    // ordre des role=tab : Traditions, Groupe B, Cabales, Rédempteurs
  it("onglet Cabales : intertitres Rédempteurs puis Autres cabales et bandes");
    // texte contient « Mercure » sous « Rédempteurs » et « Porcelaine » sous « Autres cabales et bandes »
  it("onglet Rédempteurs : seulement Mercure");
  it("affiche les membres d'une cabale avec leur force, groupe et rang");
    // clic Mercure → 2 lignes ; contient « Ordre d'Essai · Aube · Arété 3 » et « Cercle d'Essai · Arété 3 »
  it("le crayon d'un membre ouvre le formulaire de sa force et enregistre via ecrireDocument");
    // ✎ sur Rémi → select maison absent (cercle n'a pas de maisons) ; Enregistrer → api.ecrireDocument("occupants", "o5", …)
  it("changer la cabale fait sortir le membre et une cabale vidée sans unité est désélectionnée");
    // ecrireDocument renvoie une campagne où o4 n'a plus de cabale ; Porcelaine choisie → disparaît, message « Choisis une cabale à gauche. »
  it("sans cabale du tout : message d'invitation");
    // occupants sans cabale → « Aucune cabale pour l'instant. Renseigne le champ Cabale d'un occupant. »
});
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm --prefix app test -- plans/forces`
Expected: FAIL, pas d'onglet « Cabales ».

- [ ] **Step 3: Implement**

- `rendreOnglets` ajoute les deux onglets ; `aria-selected` vaut `vue === "cabales"` et `vue === "redempteurs"`, et celui des groupes `vue === null && g === groupe`.
- Si `vue !== null`, `rendreEnsemble` liste `pourOnglet(cabales(c, unites), vue)` : intertitres en onglet Cabales seulement, et pour chaque ligne le nom, `n membres`, `n fiches · n sans nom` et `resumeForces`. `rendreDetail` montre l'en-tête « <nom> · n membres » et la liste `<ul class="frc-personnes">` des membres. Chaque ligne passe par `ligneOccupant(id, o, c.forces[o.force], false, fs, origine)`, où `origine` = `force.nom · sous_groupe · nomRang(force, rang)`, sans sous-groupe vide. Sans cabale choisie : « Choisis une cabale à gauche. »
- Clic `data-onglet` : `vue` reçoit la valeur, `cabaleCle = null`, `choix()`. Clic `data-groupe` : `vue = null`. Clic `data-cabale-choix` : `cabaleCle` reçoit la clé.
- Dans `rendre()`, si `cabaleCle` n'est plus dans la liste de l'onglet, il repasse à `null`.
- Retirer, libérer, supprimer et ouvrir la fiche marchent déjà par identifiant : ils ne changent pas.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm --prefix app test -- plans/forces`
Expected: PASS, anciens tests compris.

- [ ] **Step 5: Commit**

```bash
git add app/src/plans/forces.ts app/src/plans/forces.css app/src/plans/forces.test.ts
git commit -m "feat(forces): onglets Cabales et Rédempteurs, membres d'une cabale"
```

---

### Task 3: Bloc mission de l'unité

**Files:**
- Modify: `app/src/plans/forces.ts` (`rendreDetail`, `surMagasin`)
- Test: `app/src/plans/forces.test.ts`

**Interfaces:**
- Consumes: `Cabale.uniteId` (tâche 1) ; `m.unites`, `m.appliquerUnites(u)`.
- Produces: `<div class="frc-mission">` dans l'en-tête de la cabale, dans les deux onglets.

- [ ] **Step 1: Write the failing tests**

```ts
it("affiche statut, mission, retour, lieu, membres et Arété de l'unité rattachée");
  // m.appliquerUnites({ version: 1, date_jeu: "2019-04-24", unites: { "r-mercure": { nom: "Rédempteurs de Mercure", groupe: "Rédempteurs",
  //   statut: "engage", mission: "Montclar surveillance", retour: "2019-05-08", lieu: "19e arrondissement", membres: 5, arete: "3", ordre: 1 } } })
  // vue Mercure → texte contient « Montclar surveillance » et « 2019-05-08 » (format de date au choix du constructeur s'il réutilise domaine/dates.ts)
it("bloc mission aussi dans l'onglet Cabales");
it("onglet Rédempteurs : la ligne de gauche d'une cabale rattachée montre le statut de l'unité");
  // ligne Mercure contient « engagée »
it("unité de Rédempteurs sans membre : cabale vide avec sa mission et Ajouter un membre");
  // unité « Rédempteurs de Saturne », statut "vide" → onglet Rédempteurs liste Saturne ; clic → bouton « Ajouter un membre », 0 membre
it("se rafraîchit quand les unités arrivent après l'ouverture");
  // ouvrir sans unités, choisir Mercure, puis m.appliquerUnites(...) et attendre → mission affichée
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm --prefix app test -- plans/forces`
Expected: FAIL.

- [ ] **Step 3: Implement**

- `surMagasin` compare aussi `m.unites?.version`. `vu` passe à `[campagne.version, unites.version, erreur]`, mis à jour dans `rendre()`.
- Le bloc est en lecture seule et n'affiche que les champs renseignés. Libellés français du statut : reprendre ceux du plan qui gère les unités s'il en expose, sinon les écrire ici (engage → « engagée », disponible → « disponible », absent → « absente », vide → « vide »).

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm --prefix app test -- plans/forces`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/src/plans/forces.ts app/src/plans/forces.test.ts app/src/plans/forces.css
git commit -m "feat(forces): mission de l'unité en tête d'une cabale de Rédempteurs"
```

---

### Task 4: Étiquette de cabale cliquable

**Files:**
- Modify: `app/src/plans/forces.ts` (`ligneOccupant`, `surClic`)
- Modify: `app/src/plans/forces.css`
- Test: `app/src/plans/forces.test.ts`

**Interfaces:**
- Consumes: `normaliser`, `cabales` ; état `vue`, `cabaleCle` (tâche 2).
- Produces: `<button type="button" class="frc-cabale" data-cabale="${esc(normaliser(o.cabale))}" aria-label="Voir la cabale ${esc(o.cabale)}">` dans `.frc-tag`, à la place du texte brut.

- [ ] **Step 1: Write the failing tests**

```ts
it("depuis le détail d'une force, l'étiquette ouvre la cabale dans l'onglet Cabales");
  // Ordre d'Essai, rang 3 ouvert, clic « Voir la cabale Mercure » → onglet Cabales aria-selected, Mercure aria-pressed
it("depuis l'onglet Rédempteurs, l'étiquette d'une cabale de Rédempteurs y reste");
it("un nom de cabale avec < et guillemets est échappé et retrouvé");
  // o3 cabale `Les <"Cadets">` → aucun élément <"Cadets"> créé ; clic → cabale choisie, nom affiché tel quel
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm --prefix app test -- plans/forces`
Expected: FAIL.

- [ ] **Step 3: Implement** : au clic, `vue = vue === "redempteurs" && <cabale de Rédempteurs> ? "redempteurs" : "cabales"`, `cabaleCle` = clé, `rangOuvert`, `brouillon` et `retrait` remis à zéro. Le clic sur l'étiquette ne doit pas déclencher `basculerRang`.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm --prefix app test -- plans/forces`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app/src/plans/forces.ts app/src/plans/forces.css app/src/plans/forces.test.ts
git commit -m "feat(forces): l'étiquette de cabale ouvre sa cabale"
```

---

### Task 5: Ajouter un membre depuis une cabale

**Files:**
- Modify: `app/src/plans/forces.ts` (`formulaire`, `nouveauBrouillon`, `surClic`, `surSaisie`, `enregistrer`)
- Test: `app/src/plans/forces.test.ts`

**Interfaces:**
- Consumes: `Brouillon.force` (tâche 2), `Cabale.nom`.
- Produces: bouton `data-ajouter-membre` (« Ajouter un membre ») sous la liste des membres ; brouillon `mode: "ajouter"`, `cle: "m:<cle>"`, `cabale` = nom de la cabale, `nature` = `"redempteur"` dans l'onglet Rédempteurs, sinon `"pnj"`, `force: ""`.

- [ ] **Step 1: Write the failing tests**

```ts
it("le formulaire d'ajout demande la force, puis la maison, puis le rang");
  // Ajouter un membre (Mercure, onglet Rédempteurs) → select data-champ="force" ; nature vaut redempteur ; cabale vaut « Mercure »
  // choisir « Ordre d'Essai » → select maison apparaît, rang min 3
it("enregistre par placerOccupant dans la force choisie, en promotion");
  // force ordre, maison Aube, rang 3 → api.placerOccupant({ force: "ordre", sous_groupe: "Aube", rang: 3, cabale: "Mercure", nature: "redempteur", … }, "promotion")
it("sans force choisie : message, aucun appel");
  // statut contient « Choisis une force. »
it("dans une cabale vide, le membre reçoit le nom de l'unité comme cabale");
  // Saturne → placerOccupant appelé avec cabale « Saturne »
```

- [ ] **Step 2: Run them to verify they fail**

Run: `npm --prefix app test -- plans/forces`
Expected: FAIL.

- [ ] **Step 3: Implement**

- `formulaire(b, f | undefined)` : quand `b.cle` commence par `m:`, il commence par `<label>Force <select data-champ="force">`. Les forces sont groupées par `groupe` (`<optgroup>`), dans l'ordre de `ordre`. Les champs maison et rang n'apparaissent qu'une fois la force choisie.
- Choisir une force refait seulement le formulaire, pas tout le plan (même précaution que le champ `rang` dans `surSaisie`). Remplacer le `<form>` concerné par son nouveau rendu, puis redonner le focus au select de force.
- `enregistrer` refuse un brouillon sans force : « Choisis une force. »

- [ ] **Step 4: Run the tests to verify they pass**

Run: `npm --prefix app test`
Expected: PASS, toute la suite.

- [ ] **Step 5: Commit**

```bash
git add app/src/plans/forces.ts app/src/plans/forces.test.ts
git commit -m "feat(forces): ajouter un membre depuis une cabale"
```

---

### Task 6: Vérification à l'écran, documentation, installation

**Files:**
- Modify: `README.md`, `README.fr.md` (une ligne sur les onglets Cabales et Rédempteurs dans la section du plan Forces)
- Modify: feuille de route dans la vault, `Projets/Dev/Campaign Console/Accueil Campaign Console.md` (ligne 13 du tableau des plans, hors dépôt : pas de commit)

- [ ] **Step 1: Build and type-check**

Run: `npm --prefix app run build`
Expected: aucune erreur TypeScript.

- [ ] **Step 2: Essai sur une copie des vraies données**

Copier `C:\Users\vipir\wod-control-room\data.json` dans le scratchpad. Lancer `python server/control_room_server.py http --port 30011 --donnees <copie>`, passer temporairement `BASE` d'`api.ts` sur 30011, puis ouvrir l'appli de dev. Vérifier :
- onglet Rédempteurs : Mercure, Vénus, Terre, Mars, Jupiter, Saturne (vide), Uranus, Neptune, Pluton, dans l'ordre des unités ;
- Mercure : 5 membres, dont Orenzio Frazzini (Ordre d'Hermès · Bonisagus · Arété 3), et la mission « Montclar surveillance » jusqu'au 2019-05-08 ;
- onglet Cabales : Porcelaine, 6 membres (Anarchs · Brujah) ;
- clic sur l'étiquette Porcelaine depuis Vampires › Anarchs.

Rétablir `BASE` sur 30010, arrêter le serveur d'essai, puis vérifier avec `git diff app/src/api.ts` que rien ne reste.

- [ ] **Step 3: Commit documentation**

```bash
git add README.md README.fr.md docs/
git commit -m "docs: onglets Cabales et Rédempteurs (plan 13)"
```

- [ ] **Step 4: Installer, avec l'accord du MJ**

Lancer `npm --prefix app run tauri build`. Avec l'accord du MJ, fermer `campaign-console.exe`, puis lancer l'installeur NSIS `/S` et relancer l'appli **par un .cmd via l'Explorateur** (mémoire de déploiement). Fusionner `plan-13/cabales` dans `main` seulement si le MJ le demande.
