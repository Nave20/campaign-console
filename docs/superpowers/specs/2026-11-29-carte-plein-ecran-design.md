# Plan Carte en plein écran : conception

Date : 29/11/2026. Statut : brouillon, en attente de l'accord du MJ.

## 1. Intention

Le plan Carte (touche 5) est le plan le plus consulté en partie, et c'est aujourd'hui le plus pauvre :

- **Mal placé.** La carte s'ouvre au centre de l'orbite, coincée entre les colonnes des autres plans. Paris n'occupe qu'environ la moitié de sa boîte, et un panneau vide de 320 px reste affiché tant que rien n'est sélectionné.
- **Moins lisible que la v1.** L'artefact « Paris occulte » (claude.ai, 15/11) avait des numéros d'arrondissement, une légende toujours visible et groupée, 21 monuments réels avec pictogrammes, des portes du Conseil en arches dorées, le royaume du Conseil en ellipse et une Seine large. La console n'a rien de tout ça. Ses lieux sont de petites pastilles entassées au centre.
- **3D inutile.** L'« Aperçu joueurs » en relief three.js est un bandeau écrasé où les étiquettes se chevauchent. Le MJ le juge illisible et sans usage.

Les données sont complètes. Ce qui manque, c'est la mise en page et la couche de lecture.

**Réussite :** en partie, le MJ ouvre la carte d'une touche. Il voit tout Paris en grand, lit d'un coup d'œil qui tient quoi, et clique sur un endroit pour en lire ou modifier la fiche sans quitter la carte des yeux.

## 2. Décisions du MJ (29/11)

1. **Plein écran.** La carte prend tout l'écran. Les outils flottent par-dessus.
2. **Disposition** (maquette `Projets/Dev/Campaign Console/Maquettes/11-carte-plein-ecran.html` dans la vault) :
   - la **fiche en bulle** près de l'élément cliqué, comme dans la disposition B ;
   - la **légende flottante en bas à gauche**, toujours visible, comme dans la disposition A.
   - La barre d'outils est en haut, le zoom en bas à droite. Les deux maquettes concernées les placent ainsi.
3. **La 3D disparaît.** L'« Aperçu joueurs » devient la même carte 2D, réduite à ce que les joueurs connaissent.
4. **La bulle s'ouvre en lecture.** Un bouton « Modifier » la passe en formulaire.
5. **Ce chantier ne touche que la console.** Le MJ veut aussi, plus tard, montrer sur Foundry la carte telle qu'elle apparaissait dans Paris Occulte, car l'hologramme est moins lisible. C'est un chantier à part, dans le dépôt du module Foundry.

## 3. Objectifs

### 3.1 Plein écran

- Quand le plan Carte est ouvert, il occupe toute la fenêtre de l'application : les huit autres cartes de l'orbite, le centre et le bandeau d'état sont cachés.
- On en sort comme aujourd'hui : Échap à vide (aucune bulle, aucune pose en cours) ou bouton ✕ de la barre, retour à l'accueil. Les touches 1 à 9 ouvrent toujours un autre plan.
- Les autres plans ne changent pas : ils s'ouvrent toujours au centre de l'orbite.
- Le plan déclare qu'il veut le plein écran, par exemple avec un champ `pleinEcran: true` dans `Plan` (`plans.ts`). L'orbite (`orbite.ts`, `disposition.ts`) et `theme.css` en tiennent compte. Le mécanisme exact est laissé au constructeur.

### 3.2 Éléments flottants

Ils sont posés sur la carte, avec un fond de panneau légèrement translucide (variables du thème) :

- **Barre d'outils, en haut :** titre « Carte », champ de recherche avec ses résultats en liste déroulante, Poser un lieu, Aperçu joueurs, Montrer aux joueurs, Repères (afficher ou masquer les monuments), Factions (ouvre l'éditeur des factions, voir § 3.5), ✕.
- **Légende, en bas à gauche :** voir § 3.4.
- **Zoom, en bas à droite :** +, −, recentrer.
- **Messages :** statut, erreurs et « Aperçu : ce que voient les joueurs » forment une ligne sous la barre d'outils, visible seulement quand elle a un contenu.
- **La carte dessous** remplit tout l'espace restant (`preserveAspectRatio="xMidYMid meet"`). Au départ, la vue montre tout Paris.

### 3.3 Couches de lecture reprises de la v1

Toutes les couches suivent le zoom. Leur épaisseur et la taille de leurs textes restent constantes à l'écran, comme les repères aujourd'hui.

- **Numéros d'arrondissement :** gros chiffres au centre de chaque arrondissement (`GEO.arr[n].cx/cy`), en police de titre, avec un contour de la couleur du fond. Ils ne captent pas les clics.
- **Seine :** large (environ 9 unités de carte), dans une couleur « eau » ajoutée aux deux thèmes.
- **Monuments réels :** les 25 repères du tableau `MONUMENTS` de la v1 (Notre-Dame, Sacré-Cœur, gares, cimetières…), tous repris, avec leurs 9 pictogrammes (église, tour, arc, monument, musée, gare, cimetière, colonne, jardin).
  - On les affiche ou les masque depuis la barre. Le choix est mémorisé dans `localStorage`, avec repli silencieux.
  - Leur nom apparaît au survol, au focus, et en permanence au-delà d'un certain zoom.
  - Ce sont des données fixes, pas des données de campagne. Elles vont dans un module du domaine, par exemple `app/src/domaine/monuments.ts` avec ses tests, avec les listes de repères réels par arrondissement de la v1 (`REPERES`).
  - Un lieu de campagne posé à moins de 8 unités d'un monument (sauf une porte) se fond dans ce monument. Le pictogramme prend l'état sélectionné du lieu et ouvre sa fiche au clic, comme dans la v1.
- **Portes du Conseil** (`type: "porte"`) : arche dorée avec halo pointillé, au lieu de la pastille à lettre.
- **Royaume du Conseil :** ellipse dorée pointillée qui englobe les portes et le node primordial, avec son nom sur le bord haut. Elle remplace le repère du lieu `siege-conseil` et ouvre sa fiche au clic.
  - *Mon choix :* le calcul de l'ellipse est repris de la v1 (`renderRealm`), en fonction pure et testée. Elle n'est dessinée que si `siege-conseil` existe dans la carte affichée.
  - Les identifiants `siege-conseil` et `node-primordial-montmartre` restent en dur, comme dans la v1. Ils existent dans les données réelles (vérifié le 29/11).
- **Lieux :** pastille couleur de la faction avec la lettre du type, comme aujourd'hui, mais plus lisible (rayon environ 9 px à l'écran, contour du fond). *Mon choix :* le nom du lieu s'affiche au survol et au focus, et en permanence au-delà d'un certain zoom, comme les monuments.

### 3.4 Légende

- Elle est toujours visible en bas à gauche.
- Les factions sont groupées par `groupe` (Mages, Vampires, Technocratie, Garous, Autres), dans l'ordre de `factionsParOrdre`, avec une pastille de couleur (hachures pour les zones disputées). Elle se termine par « À définir » (gris neutre), la porte du Conseil et le pictogramme des repères.
- La carte réelle compte 24 factions. *Mon choix* pour que la légende ne couvre pas le 15e et le 16e :
  - elle ne montre que les factions **présentes sur la carte affichée**, c'est-à-dire qui contrôlent au moins un quartier ou ont au moins un lieu ;
  - chaque groupe se replie d'un clic sur son nom ;
  - elle a une hauteur maximale avec ascenseur.
  - Le repli des groupes est mémorisé dans `localStorage`.
- En aperçu joueurs, elle est calculée à partir de `vueJoueurs(k)`.

### 3.5 Bulle (fiche)

- **Ouverture :** un clic sur un arrondissement, un quartier, un lieu, un monument lié ou le royaume ouvre une bulle ancrée près de ce point.
  - Arrondissement ou quartier : point du clic, ou centre de l'élément au clavier.
  - Lieu : position du lieu.
  - Une seule bulle à la fois. Un autre clic la déplace.
- **Placement :** *mon choix*, elle se place automatiquement du côté où elle tient (droite, puis gauche, puis dessous, puis dessus) et ne sort jamais de l'écran ni ne passe sous la barre, la légende ou le zoom. Elle a une flèche vers le point d'ancrage.
- **Déplacement et zoom :** la bulle suit son point d'ancrage. Si le point sort de la vue, elle reste collée au bord le plus proche.
- **Sélection par la recherche ou au clavier :** la vue se recentre sur le lieu, en gardant le zoom s'il le montre déjà, puis la bulle s'ouvre sur lui.
- **Contenu en lecture, la vue par défaut :**
  - **Arrondissement :** surtitre (« 18e arrondissement · Buttes-Montmartre »), titre, camp (avec « À trancher » s'il y a égalité), contrôle, statut, situation, quartiers avec leur pastille de couleur, lieux posés, repères réels.
  - **Quartier :** arrondissement (lien), contrôle, statut, situation, lieux de l'arrondissement.
  - **Lieu :** type, arrondissement, faction, révélé ou caché, description du MJ, texte joueurs.
  - En aperçu, uniquement ce que voient les joueurs (`rendus.lieu` en aperçu, aucune donnée du MJ).
- **Édition :** un bouton « Modifier » dans la bulle la fait passer en formulaire (décision du MJ).
  - Les tests qui supposent le formulaire affiché dès la sélection (`carte.test.ts`, `carte-edition.test.ts`) sont adaptés.
  - Le focus va au premier champ en entrant dans le formulaire.
  - « Enregistrer » réussi ramène à la lecture.
  - Un brouillon non enregistré garde la bulle en formulaire quand on revient sur l'élément.
  - C'est le formulaire actuel de `carte-edition.ts`, sans changement de règles.
  - La bulle s'élargit (environ 360 px), avec une hauteur maximale à la hauteur utile de l'écran moins les marges et un ascenseur interne.
  - Le formulaire d'arrondissement (7 champs dont 4 zones de texte) tient donc par défilement.
  - Un lieu tout juste posé ouvre directement la bulle en formulaire « Créer le lieu ».
- **Règles reprises telles quelles de `carte-edition` :**
  - brouillon gardé par élément jusqu'à l'enregistrement réussi ;
  - jamais de nouveau rendu sous un champ en cours de frappe ;
  - suppression d'un lieu en deux clics ;
  - focus rendu au plan après une suppression ;
  - un lieu existant ne bouge pas.
- **Factions :** le bouton « Factions » de la barre ouvre l'éditeur actuel (`carte-factions.ts`) dans une bulle ancrée sous le bouton. Il n'existe pas en aperçu.
- **Fermeture :** ✕ de la bulle, ou Échap. Échap ferme d'abord la pose en cours, puis la bulle, puis le plan.

### 3.6 Aperçu joueurs en 2D

- Le bouton bascule la même carte 2D sur `vueJoueurs(m.carte)` : couleurs, lieux, monuments liés, portes, royaume, légende, bulle et recherche.
- La ligne « Aperçu : ce que voient les joueurs dans Foundry » s'affiche.
- Pas de pose, pas de formulaire, pas de bouton Factions.
- La vue (zoom, position) est gardée en entrant et en sortant de l'aperçu.

### 3.7 Retrait de la 3D

À supprimer :

- `app/src/holo/` (relief, scène et leurs tests) ;
- la dépendance `three` et `@types/three` de `app/package.json` (seul `holo/relief.ts` l'importe, vérifié le 29/11) ;
- l'injection `creerRelief` dans `plans.ts` et le paramètre `fabrique` d'`ouvrirCarte` ;
- le mock de `main.test.ts` et les cas 3D de `carte.test.ts` ;
- la classe `.carte-apercu-3d` ;
- la mention de three.js dans `README.md` et `README.fr.md`.

Les captures du README qui montrent la carte sont refaites après coup, avec le skill `readme-vitrine` si le MJ le souhaite.

## 4. Non-objectifs

- Rien ne change côté serveur, dans le format des données (`Carte`) ou dans les outils MCP.
- « Montrer aux joueurs » (la carte entière) ne change pas. Ce que Foundry affiche est hors de ce chantier : voir le § 7. Ajout du 29/11, après fusion de `montrer-lieu` dans `main` : la bulle d'un lieu révélé porte son propre bouton « Montrer aux joueurs » (`api.montrer({ quoi: "lieu", lieu })`).
- Les autres plans gardent leur disposition. Le rail latéral des plans ouverts (plan 11 de la feuille de route) n'est pas traité ici.
- Pas de nouveaux types de lieu, de calques personnalisés ni d'impression.

## 5. Anti-objectifs (échec même si « ça marche »)

- **Fuite en aperçu :** un lieu caché, une note du MJ, un statut, un texte MJ ou une faction absente de la vue joueurs atteint le DOM pendant l'aperçu. Cela vaut pour toutes les nouvelles couches (royaume, monument lié, légende, bulle, étiquettes). Chacune est rendue à partir de `vueJoueurs(k)`, et un test le vérifie.
- **Saisie perdue :** une bulle qui se ferme, se déplace ou se redessine efface ce que le MJ tape.
- **Carte masquée :** la légende ou la bulle couvre durablement une partie de Paris sans qu'on puisse l'écarter.
- **Couleurs en dur :** une couleur hors des variables du thème, ou un thème (Plan de Paris, Carte du ciel) où la carte devient illisible. Les tests du socle (`socle.test.ts`) passent.
- **Régression clavier :** le plan, la sélection, le zoom et la pose ne sont plus accessibles au clavier.

## 6. Contraintes

- TypeScript strict, Vite, Vitest + jsdom. Les tests existants de `carte.test.ts`, `carte-edition.test.ts` et `carte-factions.test.ts` sont adaptés, pas supprimés, sauf les cas 3D.
- Pas de bibliothèque nouvelle. Le placement de la bulle est écrit à la main, en fonction pure testée.
- Deux thèmes : toute nouvelle couleur (eau, or du Conseil, fond des repères) est une variable définie dans les deux thèmes.
- Vocabulaire du socle : ni « arcanique » ni « holographique » dans les sources.
- L'application se lance sous Tauri. La bascule demande une réinstallation (`npm --prefix app run tauri build`, puis l'installeur), avec l'accord du MJ avant de fermer son application.

## 7. Foundry (hors chantier)

- « Montrer aux joueurs » de la barre et son texte restent tels quels ; la bulle d'un lieu révélé a en plus un bouton qui montre ce lieu (voir § 4).
- Le critère d'acceptation de l'aperçu est le suivant : il montre exactement les données de `vueJoueurs`. Il n'a pas à ressembler à l'hologramme Foundry.
- Afficher dans Foundry la carte façon Paris Occulte fera l'objet d'un chantier séparé, dans le dépôt du module, avec le skill `foundry-v14-system`.

## 8. Laissé au constructeur

- Le mécanisme exact du plein écran dans l'orbite.
- Les seuils de zoom qui affichent les noms.
- Les tailles exactes, en respectant les ordres de grandeur ci-dessus.
- Le découpage en fichiers du rendu SVG : couches, bulle, légende.
- Le numéro du plan dans la feuille de route. *Mon choix :* plan 12, puisque le 11 est déjà réservé au rail latéral.
