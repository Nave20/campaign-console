# Les factions dans l'onglet Forces

Date : 22/12/2026. Décisions du MJ prises dans la conversation du même jour.

## Pourquoi

Les onglets Factions et Forces font doublon : 18 des 24 factions (« directions » dans les données) sont aussi des forces, avec le même nom et dans le même groupe. Pour voir à la fois les effectifs d'une force et son attitude envers le Conseil, le MJ doit aujourd'hui changer d'onglet. On réunit tout dans l'onglet Forces et on retire l'onglet Factions.

## Ce qu'on veut (décisions du MJ)

1. **Quand une force est choisie**, deux nouveaux blocs apparaissent, et ils suivent la force choisie :
   - **à droite, au-dessus de la pyramide**, une petite case reprenant l'en-tête de l'ancienne carte : le représentant, la barre à cinq crans (Hostile → Allié, avec « Envers le Conseil : <mot> ») et l'étiquette de tendance ;
   - **à gauche, sous la liste des forces**, dans la place laissée vide aujourd'hui : le résumé (`resume`), « Ce qu'on voit » (`signes`), « Ce qui peut les faire changer » (`levier`), les deux sélecteurs Tendance et Attitude, et les notes du MJ (modifiables comme aujourd'hui).
2. **Les factions sans force** (Société de Léopold, Marché gris, Conseil du Nouvel Horizon, Conseil de Turin, Chantrie Tremere, Nosferatu de Dame Mnemach) apparaissent quand même dans l'onglet Forces : on peut les choisir, elles ont leurs deux blocs Faction, et à la place de la pyramide, une **pyramide vide marquée « À créer »**. Le MJ pourra ensuite demander à Claude de créer la force ou d'y ajouter des membres.
3. **L'onglet Factions disparaît** du menu.

## Propositions de Claude acceptées par le MJ

- La barre « L'équilibre du Conseil » passe en tête du groupe Traditions, au-dessus de la liste des forces.
- Une force sans faction (les tribus Garous, les Orphelins et indépendants, les Clans indépendants) reste comme aujourd'hui, sans case ni bloc Faction.
- Les identifiants qui diffèrent un peu entre directions et forces sont reliés une fois pour toutes.

## Choix de Claude (à vérifier par le MJ en lisant)

- **Le lien entre une force et une faction** se fait par une table de correspondance fixe dans le code de l'appli (`domaine/`), pas par un nouveau champ dans les données : `akashites↔akashite`, `choeurs↔choeur`, `euthanatos↔euthanatoi`, `virtuels↔virtuel`, et identifiant égal pour les autres. On ne renomme rien dans `data.json`, pour ne casser ni la carte, ni les outils de Claude, ni le module Foundry.
- **Tremere et Nosferatu** (décision du MJ, après coup) : ce sont des maisons de la Camarilla. Choisir la maison affiche leur faction ; « Tout : Camarilla » et les autres maisons affichent la faction Camarilla. Elles ne sont plus « à créer ».
- **Où vont les factions sans force** : Les quatre autres n'ont pas de groupe de forces correspondant : un nouvel onglet de groupe **« Autres »** apparaît dans l'onglet Forces, qui ne contient que des factions « À créer ». Il disparaît de lui-même s'il est vide.
- Dans la liste de gauche, une faction sans force est une ligne comme les autres, sans segments, avec « à créer » à la place des chiffres.
- Le résumé de l'onglet Factions sur l'écran d'accueil (`resumeFactions`) disparaît ; l'équilibre du Conseil rejoint le résumé de la carte Forces.
- Le code de rendu et d'écriture de la carte faction (`plans/factions.ts`) est déplacé dans un module réutilisé par Forces ; ses comportements actuels sont gardés : écriture de la tendance, de l'attitude et des notes, ligne « dernier événement », rendu reporté pendant la frappe d'une note, texte tapé conservé si l'écriture échoue.
- Les vues Cabales et Rédempteurs de l'onglet Forces ne changent pas.

## Ce qui ne change pas

- Le serveur et le format des données : aucune route ni aucun outil MCP nouveau. Les directions restent la collection `directions`.
- La couche « Factions » de la carte (qui est une autre chose : les factions qui contrôlent des quartiers).
- Rien côté Foundry.

## Hors champ

- Créer automatiquement les forces manquantes : c'est le MJ qui le demandera à Claude, au cas par cas.
- Renommer les identifiants dans les données.

## Contraintes

- Essais à l'écran sur une copie des données servie sur le port 30011 ; `BASE` remis à 30010 avant tout commit.
- Interface, code et commits en français ; animations selon le réglage `data-animation`, comme dans l'onglet Unités.
- Fusion et déploiement seulement avec l'accord du MJ.
