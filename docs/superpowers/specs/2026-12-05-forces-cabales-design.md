# Onglets Cabales et Rédempteurs du plan Forces : conception

Date : 05/12/2026. Statut : validé par le MJ le 05/12/2026.

## 1. Intention

Pendant la séance du 05/12/2026, un joueur demande au MJ de quelles Traditions sont les Rédempteurs de Mercure. Le MJ n'a aucun moyen de répondre vite : les cinq membres de Mercure sont dispersés dans cinq forces du plan Forces (Ordre d'Hermès, Fils de l'Éther, Culte de l'Extase, Adeptes du virtuel…). Il faudrait ouvrir chaque force et chercher l'étiquette « Mercure ».

Le même besoin existe pour d'autres groupes qui traversent les forces ou se fondent dans un clan. Exemple : la bande **Porcelaine** (Brujah anarchs). Ses six membres sont rangés parmi les Brujah des Anarchs, sans que rien ne les en distingue, sinon leur étiquette.

Le champ `cabale` des occupants existe déjà, et il porte ce regroupement : « Mercure », « Porcelaine ». Ce qui manque, c'est une **vue par cabale**.

**Réussite :** en partie, le MJ ouvre l'onglet Rédempteurs, clique sur Mercure, et voit en un coup d'œil les cinq membres de la cabale avec leur Tradition, leur maison, leur rang, leur rôle et leur fiche. Il voit aussi la mission en cours de la cabale. Il peut tout modifier sur place.

## 2. Décisions du MJ (05/12)

1. **Deux onglets en plus** dans le plan Forces, à côté des groupes de forces (Traditions, Technocratie, Garous, Vampires) :
   - **« Cabales »** : toutes les cabales et bandes, celles des Rédempteurs comme les autres (Porcelaine…) ;
   - **« Rédempteurs »** : uniquement les cabales de Rédempteurs.
2. **Même pouvoir que la vue de base.** Tout ce qu'on fait sur un occupant dans le détail d'une force se fait aussi dans la vue d'une cabale : modifier (nom, rôle, nature, cabale, fiche liée, rang, maison ou groupe), retirer (libérer la place ou supprimer la place), ouvrir la fiche liée, ajouter un membre.
3. **L'étiquette de cabale est cliquable partout** dans le plan Forces. Cliquer sur « Porcelaine » à côté d'un nom ouvre la vue de cette cabale.
4. **Dans l'onglet Rédempteurs, les infos de mission de la cabale s'affichent en tête** (lu comme un oui : réponse « cabale » à la question « en tête de la cabale, ou seulement ses membres ? »).
5. **Porcelaine dans les données** (déjà fait le 05/12/2026, hors code) : Gabriel Marescot et Léna Okoye ont la cabale « Porcelaine ». Quatre membres sont ajoutés chez les Anarchs · Brujah, rang 1 (génération 10 et plus), sans fiche : Le Crémier, La Soucoupe, La Pince, Le Plateau.

## 3. Objectifs

### 3.1 Les onglets

- Les deux onglets suivent ceux des groupes de forces, dans cet ordre : `… Vampires | Cabales | Rédempteurs`. Ils ont le même aspect et le même rôle `tab`.
- Ils s'affichent même si aucune cabale n'existe encore. Un message dit alors « Aucune cabale pour l'instant. Renseigne le champ Cabale d'un occupant. »

### 3.2 Colonne de gauche : la liste des cabales

À la place des barres des forces, une ligne par cabale, cliquable comme une barre (`aria-pressed`).

- **Une cabale** est l'ensemble des occupants dont le champ `cabale` a la même valeur, une fois normalisée (`normaliser()` du domaine : casse, accents et espaces ignorés). Le nom affiché est la forme la plus fréquente, ou la première rencontrée en cas d'égalité.
- **Une cabale de Rédempteurs** a au moins un occupant de nature `redempteur`, **ou** correspond à une unité du groupe « Rédempteurs » de la salle de contrôle (rapprochement de 3.4).
- **Les cabales sans membre s'affichent** (décision du MJ, 05/12) : une unité de Rédempteurs sans aucun occupant rattaché (aujourd'hui « Rédempteurs de Saturne », statut `vide`) donne une cabale vide, nommée d'après l'unité (« Saturne »). Elle apparaît dans les deux onglets avec ses infos de mission et le bouton « Ajouter un membre ». Le premier membre ajouté reçoit ce nom dans son champ Cabale.
- **Onglet Cabales** : deux intertitres, « Rédempteurs » puis « Autres cabales et bandes ». Chaque section est triée par nom.
- **Onglet Rédempteurs** : seulement les cabales de Rédempteurs, dans l'ordre des unités de la salle de contrôle (champ `ordre` de l'unité, voir 3.4), puis par nom pour celles sans unité.
- **Chaque ligne affiche** : le nom de la cabale ; le nombre de membres ; le nombre de fiches ; le nombre de membres sans nom ; les forces représentées en abrégé (par exemple « Hermès ×2, Éther, Extase, Virtuel »). Dans l'onglet Rédempteurs, le statut de l'unité est ajouté (engagée, disponible…).

### 3.3 Colonne de droite : les membres d'une cabale

- **En-tête** : le nom de la cabale et le nombre de membres.
- **Liste des membres**, triée par rang décroissant puis par nom. Chaque ligne reprend l'occupant tel que le montre le détail d'une force (lien vers la fiche, boutons ✎ et Retirer), avec en plus d'où il vient :
  - force et groupe : « Ordre d'Hermès · Bonisagus », « Anarchs · Brujah » ;
  - rang dans les mots de sa force : `nomRang()`, donc « Arété 3 » ou « Génération 7 » ;
  - rôle, et marque PJ, Rédempteur, fiche à créer ou fiche introuvable, comme aujourd'hui.
- **Modifier** ouvre le même formulaire que dans le détail d'une force, calé sur la force de l'occupant (rangs, maisons). Il garde le comportement actuel : changer de rang ou de maison passe par `deplacerOccupant`. Changer la cabale fait sortir l'occupant de la vue ; la liste se met à jour.
- **Retirer** propose les deux mêmes choix qu'aujourd'hui : la place redevient libre, ou une place en moins.
- **Ajouter un membre** : un bouton « Ajouter un membre » ouvre le formulaire d'ajout, avec la cabale déjà remplie. Le formulaire demande en plus la **force**, puis le groupe ou la maison si la force en a, puis le rang. L'ajout passe par `placerOccupant` avec les mêmes règles de places : promotion par défaut, case « place en plus » si aucune place n'est libre. Si l'onglet est Rédempteurs, la nature vaut `redempteur` par défaut.
- **Écarts** : aucun. Les écarts de places restent dans le détail de chaque force.

### 3.4 Infos de mission (onglet Rédempteurs)

- Une cabale de Rédempteurs se rattache à une **unité** de la salle de contrôle quand l'unité est du groupe « Rédempteurs » et que son nom désigne la cabale : « Rédempteurs de Mercure » pour « Mercure », « Rédempteurs de la Terre » pour « Terre », « Rédempteur de Pluton (Konstantin Varga) » pour « Pluton ». La règle de rapprochement est laissée au constructeur, du moment qu'elle couvre ces cas.
- Le bloc mission s'affiche pour une cabale de Rédempteurs dans **les deux onglets**, pour qu'un clic sur l'étiquette (qui mène à l'onglet Cabales) le montre aussi. *(Choix du rédacteur.)*
- Si une unité est rattachée, l'en-tête de la cabale affiche, en lecture seule : statut, mission, date de retour, lieu ou résidence, membres et Arété annoncés par l'unité.
- Sans unité rattachée : rien, et aucun message d'erreur.
- **Données réelles à connaître :** l'unité d'identifiant `r-terre` s'appelle « Rédempteurs de Mars », et une autre unité s'appelle « Rédempteurs de la Terre ». Le rapprochement se fait par le **nom**, pas par l'identifiant.
- L'édition des unités reste dans le plan qui les gère aujourd'hui.

### 3.5 L'étiquette cliquable

- Dans toutes les lignes d'occupant du plan Forces (détail d'une force et vue d'une cabale), la cabale devient un bouton discret dans la ligne d'étiquettes.
- Un clic bascule sur l'onglet Cabales, ou Rédempteurs si l'on y est déjà et que la cabale en fait partie, avec cette cabale choisie.

## 4. Hors du champ

- Pas de nouveau champ dans les données : tout repose sur `cabale` et `nature`.
- Pas de changement du serveur, sauf si le constructeur découvre qu'une route manque. Les routes actuelles d'occupants suffisent a priori.
- Pas de renommage groupé d'une cabale.
- Pas de recherche texte libre dans le plan Forces.
- Ne rien changer à la salle de contrôle ni aux unités.

## 5. Contraintes

- **Code existant** : plan `app/src/plans/forces.ts` (rendu en chaînes HTML, état local, `creerReport`), domaine `app/src/domaine/forces.ts`, styles `app/src/plans/forces.css`. Les calculs (regroupement, rapprochement des unités, tri) vont dans le domaine, avec des tests ; le rendu dans le plan, avec ses tests (`plans/forces.test.ts`).
- Tout texte venu du serveur ou de la vault est échappé (`esc`).
- Accessibilité au niveau du reste du plan : boutons réels, `aria-pressed` et `aria-selected`, focus rendu après chaque rendu (`cleFocus` / `rendreFocus`).
- Les unités viennent du magasin, comme dans les autres plans. Le constructeur vérifie comment le plan Forces y accède.
- Essai à l'écran sans toucher aux vraies données : serveur d'essai sur un autre port avec une copie de `data.json`, `BASE` rétabli avant tout commit (voir la mémoire de déploiement).
- Installation : reconstruire et réinstaller l'application selon la procédure habituelle, avec l'accord du MJ.

## 6. Laissé au constructeur

- La forme exacte des abréviations de forces dans la liste de gauche.
- La règle de rapprochement cabale ↔ unité, dans les limites de 3.4.
- Le découpage du code entre domaine et plan.
- L'aspect visuel, dans le socle existant (jetons, deux thèmes).
