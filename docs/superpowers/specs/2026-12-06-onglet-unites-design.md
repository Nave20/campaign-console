# Onglet Unités (ancien onglet Réserve) : conception

Date : 06/12/2026. Statut : validé par le MJ le 06/12/2026.

Maquettes de travail (non versionnées) : `.superpowers/brainstorm/1824-1796569885/content/unites-compact.html` (choix A retenu) et `unite-depliee.html`.

## 1. Intention

L'onglet Réserve est devenu dur à lire. Chaque unité y est une grande carte qui empile tout à la fois : statut, membres, Arété, puissance, notes, repère, résidence, mission, retour, plus sept ou huit commandes. Au-dessus, sept compteurs. Le MJ veut une vue **simple d'abord** : une étiquette par unité, avec l'essentiel. Le détail ne s'affiche que s'il clique dessus.

Deux besoins s'ajoutent :

1. **Voir qui compose une unité.** Les membres des Rédempteurs, des Traditions et des Maisons sont déjà rangés dans le plan Forces. Le plan 13 y a ajouté les cabales. L'onglet doit pouvoir les montrer sans les recopier.
2. **Suivre les jets de mission.** En séance, quatre cabales de Rédempteurs étaient en mission en même temps. Chaque jour en jeu, un joueur lançait un d10 par mission, et le MJ notait les réussites à la main dans une page de notes. Ces jets doivent se garder d'une séance à l'autre, à un seul endroit, et rester lisibles par Claude pour la préparation des séances.

**Réussite :** en séance, le MJ voit d'un coup d'œil quelles unités sont engagées et où en est chaque mission (« 7/12 »). Il déplie Mercure, tape « 6 » dans la saisie d'un jet, voit « 0 réussite » s'afficher pour une difficulté 8, et note le jet. Il retrouve tout à la séance suivante.

## 2. Décisions du MJ (06/12)

1. **Renommer l'onglet « Unités »** (au lieu de « Réserve »).
2. **Mise en page A : une ligne par unité**, rangée par groupe, avec des colonnes alignées. La grille d'étiquettes (B) est écartée.
3. **Un clic sur la ligne la déplie** et redonne les infos et les commandes d'aujourd'hui.
4. **Bouton « Membres »** : la liste des gens de l'unité, lue dans le plan Forces. Une même personne peut apparaître dans deux unités, par exemple chez des Rédempteurs et dans sa Tradition.
5. **Suivi de mission** : au début d'une mission, le MJ fixe une **difficulté** et un **objectif** (un nombre de réussites). Les deux s'affichent quand on déplie une unité en mission, avec le total atteint.
6. **Calcul des réussites** à partir des faces des dés saisies, pour chaque dé :
   - face strictement inférieure à la difficulté : 0 ;
   - face égale ou supérieure : +1 ;
   - **10 : +2** ;
   - **1 : −1** (le 1 compte −1 même si la difficulté est 1 ou moins ; la difficulté est en pratique entre 2 et 10).
   Le jet vaut la somme de ses dés, et il peut être négatif. **Le MJ garde la main** : il peut corriger le résultat calculé avant d'enregistrer, ou saisir directement un nombre de réussites sans donner de faces.
7. **Objectif atteint : seulement un signal.** La ligne et le bloc mission sont mis en surbrillance. La mission ne se ferme jamais toute seule : c'est le MJ qui la termine.

## 3. Objectifs

### 3.1 Nom

- Le titre de l'onglet dans `app/src/plans.ts` devient « Unités ». Les textes visibles qui disent « Réserve » à propos de cet onglet changent aussi : message vide, « retirée de la Réserve » dans le dernier événement, résumé du plan.
- Les identifiants internes restent (`reserve.ts`, `ouvrirReserve`, l'id de plan `reserve`, les routes `/unites`). Les renommer est laissé au constructeur, s'il le juge sans risque. *(Choix du rédacteur.)*

### 3.2 Barre de compteurs

Elle remplace les sept tuiles par **une seule ligne** : « **9** disponibles · **8** engagées · 10 à gagner · 1 vide ». On garde les mêmes calculs (`statutEffectif`) ; un compteur à zéro est masqué. La somme des mages disponibles peut rester en petit à côté de « disponibles ». *(Choix du rédacteur.)*

### 3.3 La ligne fermée

Une ligne par unité, sous l'intertitre de son groupe. L'ordre des groupes et des unités ne change pas (`groupes`, `unitesTriees`). Les colonnes, alignées d'une ligne à l'autre :

| Colonne | Contenu |
|---|---|
| Insigne | `insigne` (p1, e04…), discret |
| Nom | nom en gras ; mission en petit à la suite si elle existe |
| Statut | pastille du statut effectif. Si l'unité est engagée : date de retour (« → 8 mai ») et, si une mission est suivie, l'avancement (« 7/12 ») |
| Mages | « 5 mages », vide si 0 |
| Arété | « Arété 3 », ou le texte libre tel quel (« 6 (Joseph Aliker), 4 (Ajani), 3 ×5 ») tronqué avec infobulle |
| Puissance | `ronds(force)` |

- Les unités perdues ou vides restent atténuées, comme aujourd'hui.
- **Objectif atteint** : la ligne reçoit une surbrillance (bord ou fond de la couleur « ok » du thème) et l'avancement s'affiche par exemple « 12/12 ✓ ».
- La ligne entière est un bouton (`aria-expanded`). Clavier : Entrée ou Espace pour déplier.
- Plusieurs lignes peuvent être dépliées à la fois. *(Choix du rédacteur.)* L'état déplié survit aux rendus (comme `editee` aujourd'hui), pas au redémarrage.
- **Glisser-déposer** : il est gardé sur les lignes fermées (poignée ⠿), avec les mêmes règles de dépôt qu'aujourd'hui.

### 3.4 La ligne dépliée

Dans cet ordre :

1. **Infos** sur une rangée : lieu, retour prévu, résidence, sur la carte (avec « Rappeler »), notes (pleine largeur). Seules s'affichent celles qui ont une valeur.
2. **Bloc mission** (3.5), si l'unité est engagée ou blessée, ou si une mission est suivie.
3. **Bloc membres** (3.6), replié par défaut derrière un bouton « Membres (n) ». *(Choix du rédacteur.)*
4. **Commandes**, sur une rangée : statut ▾, déployer à… ▾, groupe ▾, ← →, Modifier, Supprimer (avec confirmation). Ce sont les commandes d'aujourd'hui, au même comportement.
5. **Historique des missions** (3.5.4), replié, s'il y en a.

Le formulaire « + Unité » et la modification d'une unité restent ce qu'ils sont. Le formulaire passe derrière un bouton « + Unité » au-dessus de la liste.

### 3.5 Suivi de mission

#### 3.5.1 Données

Chaque unité peut porter **une mission suivie à la fois**. Son contenu :

- `difficulte` : entier de 2 à 10 ;
- `objectif` : entier de 1 à 99 ;
- la liste des **jets**. Chaque jet a :
  - une date en jeu, la date en cours par défaut ;
  - « Lancé par », un texte libre court ;
  - les faces des dés, de 0 à 30 entiers entre 1 et 10, liste vide si le MJ a saisi un total ;
  - le nombre de réussites retenu, un entier qui peut être négatif ;
  - une note courte facultative.

Le **total** est la somme des réussites retenues ; il n'est pas stocké.

**Le suivi garde son propre titre.** Au démarrage du suivi, il est prérempli avec le champ `mission` de l'unité, puis il en devient indépendant. Il reste modifiable sur place. Les chemins qui réécrivent ou vident `mission` (`patchStatut`, `engager`, le formulaire « Modifier », un déploiement) ne touchent donc jamais au suivi ni à ses jets. *(Choix du rédacteur.)*

**Stockage :** les données vivent dans le fichier de la salle de contrôle et survivent donc entre les séances. Le suivi en cours et l'historique sont rangés **dans un bloc à part, indexé par identifiant d'unité**, et non dans l'objet unité. Ainsi le plafond de 10 000 octets des PUT d'unité ne joue pas, et un PUT venu de Foundry ne peut pas les écraser. Supprimer une unité supprime son suivi et son historique. *(Choix du rédacteur.)*

**Lecture par Claude :** `lister_unites` renvoie pour chaque unité le suivi en cours au complet, et pour l'historique un simple résumé par mission (titre, total sur objectif, date de fin). Un outil de lecture à part, ou un paramètre, donne l'historique complet d'une unité. L'historique est gardé sans limite. *(Choix du rédacteur.)*

**Laissé au constructeur :** les noms des champs, les routes HTTP et les outils MCP qui lisent et écrivent ces données (ajouter, modifier, supprimer un jet ; démarrer, modifier, terminer un suivi).

#### 3.5.2 Affichage

Dans le bloc mission :
- **en-tête** : « Mission : <texte de la mission> », avec le bouton « Terminer la mission » à droite ;
- **règle** : difficulté et objectif, modifiables sur place ; une jauge ; « 7 / 12 » ;
- **tableau des jets**, du plus ancien au plus récent : date, lancé par, faces, réussites (en vert si positif, en rouge si négatif), note, ✎ (modifier) et ✕ (supprimer, avec confirmation) ;
- **ligne de saisie** : date (préremplie), lancé par, faces, résultat calculé, note, bouton « Noter le jet ».

Si l'unité est engagée **sans mission suivie**, le bloc propose « Suivre cette mission » avec difficulté et objectif à remplir.

#### 3.5.3 Saisie d'un jet

- Le champ « Dés » accepte des faces séparées par des espaces ou des virgules (« 6 », « 9 3 10 1 »). Le résultat se calcule à chaque frappe, avec la règle de la décision 6 (section 2) et la difficulté de la mission, et s'affiche dans le champ « Réussites ».
- Le MJ peut écraser ce champ. Si les faces sont vides, il saisit directement un nombre. Ce qui est enregistré est la valeur du champ au moment du clic.
- Une face hors de 1 à 10, ou un texte illisible, empêche l'enregistrement, avec un message clair.
- Modifier la difficulté **ne recalcule pas** les jets déjà notés. *(Choix du rédacteur : le MJ garde la main.)*
- Le calcul est une fonction pure du domaine, testée.

#### 3.5.4 Fin de mission

- « Terminer la mission » (avec confirmation) range la mission dans l'**historique** de l'unité : texte, difficulté, objectif, jets, total, et date en jeu de fin. Le suivi en cours est ensuite vidé.
- Terminer une mission **ne change pas le statut** de l'unité. Le MJ le change avec le sélecteur habituel. *(Choix du rédacteur, dans l'esprit de la décision 7.)*
- Les changements de statut ne touchent jamais au suivi. Remettre une unité disponible, la déployer ou l'engager sur une crise n'efface ni n'archive ses jets. Seul « Terminer la mission » le fait. *(Choix du rédacteur, conforme à la décision 7.)* Une unité non engagée qui garde un suivi affiche quand même son bloc mission.
- L'historique est en lecture seule, avec une ligne par mission (« Montclar surveillance — 12/12 — terminée le 2 mai »). On le déplie pour voir les jets.

#### 3.5.5 Date de retour et mission suivie (décision du MJ, 06/12)

- Aujourd'hui, `statutEffectif` remet « disponible » une unité engagée ou blessée dont la date de retour est passée. **Tant qu'une mission est suivie, l'unité reste engagée** (ou blessée) malgré la date passée. Cela vaut partout où le statut effectif sert : colonne Statut, compteurs, `deployable`, et ce que reçoit Foundry si le statut effectif y est calculé.
- La date dépassée s'affiche comme telle (« retour prévu le 8 mai, dépassé »), sans alerte bloquante. *(Choix du rédacteur.)*
- Une fois la mission terminée, la règle normale reprend : si la date est passée, l'unité redevient disponible.
- `statutEffectif` doit donc savoir si un suivi existe pour l'unité. Comment le lui faire savoir est laissé au constructeur.

### 3.6 Membres

- Le bouton « Membres (n) » liste les occupants du plan Forces rattachés à l'unité :
  - **unité du groupe « Rédempteurs »** : les occupants de la cabale correspondante. On réutilise le rapprochement unité ↔ cabale du plan 13 (`nomDepuisUnite` dans `domaine/cabales.ts`), qui sait déjà que « Rédempteurs de Mercure » donne « Mercure », etc. ;
  - **autre unité** (Traditions, Maisons hermétiques, Alliés…) : les occupants de la force ou de la maison du même nom. La règle de rapprochement est laissée au constructeur. Elle doit couvrir « Chœur céleste » → force Chœur céleste et « Maison Bonisagus » → maison Bonisagus de l'Ordre d'Hermès. Sans correspondance, le bouton n'apparaît pas ;
  - une même personne peut donc apparaître sous deux unités. C'est voulu.
- Chaque membre affiche : son nom (ou « sans nom »), son rôle (étiquette), sa force et sa maison, son rang dans les mots de sa force (`nomRang`), et un lien vers sa fiche s'il y en a une.
- La liste est **en lecture seule**. Un lien « Ouvrir dans Forces » ouvre le plan Forces sur la cabale ou la force concernée.
- Le nombre de membres trouvés peut différer de `membres` de l'unité, qui est un nombre saisi à la main. On l'affiche tel quel, sans alerte. *(Choix du rédacteur.)*

### 3.7 Côté Foundry : les missions en cours (décision du MJ, 06/12)

- Les joueurs ne voient **ni la difficulté, ni l'objectif, ni les jets, ni le total**. Tout cela reste du côté du MJ.
- L'onglet des unités du module Foundry (`wod-control-room`), qui montre aujourd'hui le tableau de toutes les unités, jugé indigeste, est **remplacé par la liste des missions en cours** : **toutes les unités engagées** (décision du MJ, 06/12), qu'elles aient un suivi de jets ou non, avec le nom de l'équipe (« Rédempteurs de Mercure ») et sa mission (« Montclar surveillance »).
- Le texte affiché est le champ `mission` de l'unité, déjà envoyé par `/unites`. Le serveur n'a donc rien à exposer de plus. Le bloc de suivi (titre du suivi, difficulté, objectif, jets) ne part jamais vers Foundry.
- Ce travail touche le dépôt du module Foundry, qui est à part. Il fait l'objet d'une **étape séparée du plan**, après l'onglet de l'application, en suivant le skill `foundry-v14-system`. Ce qui reste de l'ancien onglet Foundry (glisser une unité sur la carte, etc.) sera inventorié à ce moment-là. Rien n'en est supprimé sans l'accord du MJ.

## 4. Hors du champ

- Pas de lancer de dés dans l'appli : les dés restent lancés sur Discord ou Foundry. Le MJ saisit les faces obtenues.
- Pas d'édition des membres depuis l'onglet Unités : elle reste dans Forces.
- Pas de clôture automatique de mission, ni de changement de statut automatique.
- Côté Foundry, rien d'autre que l'onglet des missions en cours (3.7).

## 5. Contraintes

- Code existant : `app/src/plans/reserve.ts` (rendu en chaînes HTML, `creerReport`, focus et défilement préservés, saisies en cours gardées), `app/src/domaine/reserve.ts`, `reserve.css`, serveur `server/control_room_server.py` (`valider`, `TEXTES`, routes `/unites`, outils MCP).
- Les calculs (réussites, total, objectif atteint, rapprochement unité ↔ force) vont dans le domaine, avec des tests. Le rendu va dans le plan, avec ses tests.
- Tout texte venu du serveur est échappé (`esc`).
- Les deux thèmes existants doivent rester lisibles. La surbrillance utilise les variables du thème (`--ok`, `--accent`).
- Le vrai fichier de données de la campagne n'est jamais touché par les tests.

## 6. Décisions ouvertes (à trancher par le MJ)

1. ~~Foundry~~ : tranché, voir 3.7.
2. ~~Date de retour~~ : tranché, voir 3.5.5.

Aucune décision ouverte ne reste.
