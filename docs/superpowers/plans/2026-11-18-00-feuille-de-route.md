# Campaign Console : feuille de route des plans

**Conception :** `<vault>\Projets\Dev\Campaign Console\Conception.md` (validée le 18/11/2026).

La conception couvre quatre sous-systèmes indépendants. Chacun a son propre plan et produit, une fois terminé, un logiciel qui fonctionne et se teste seul. Les plans s'écrivent l'un après l'autre : chacun repart de ce que le précédent a réellement livré.

| N° | Plan | Livre | Prérequis | Pour la séance de début décembre |
|---|---|---|---|---|
| 1 | [Serveur central et migration](2026-11-18-01-serveur-central.md) | Le serveur dans ce dépôt, toutes les données de campagne, la migration vérifiée, le module Foundry réduit à son rôle de client, Claude rebranché | Python 3.10+ (3.14 installé) | Oui |
| 2 | [Coquille Tauri et orbite](2026-11-18-02-coquille-tauri.md) | Application de bureau, gardien du serveur, voyant d'état, navigation en orbite, plans Fronts et Décisions | **Rust (rustup) et les outils de compilation C++ de Visual Studio : absents du PC**, à installer avec l'accord du MJ. WebView2 est fourni avec Windows 11 | Oui |
| 3a | [Réserve, Factions, Carte](2026-11-18-03-reserve-factions-carte.md) | Plans Réserve et Factions, carte 2D (lire, révéler, cacher, modifier un lieu existant), « Aperçu joueurs », « Montrer aux joueurs » (Foundry) | Plans 1 et 2 | Oui |
| 3b | [Édition de la carte](2026-11-20-03b-edition-carte.md) | Poser un lieu à la souris, supprimer un lieu, éditer arrondissements, quartiers et factions de la carte, glisser-déposer des unités au pointeur, clic sur le centre pour ouvrir la carte. Coupés par le MJ (20/11) : « Révéler la zone » et le filtre unique côté serveur | Plan 3a | Réalisé le 20/11 (branche `plan-3b/edition-carte`), avant le plan 4, à la demande du MJ |
| 4a | [Vault](2026-11-20-04a-vault.md) | Lecteur de vault en Rust (lecture seule), plan Vault : recherche, fiche de PNJ, portrait avec « Copier » et « Montrer dans Foundry » (serveur et module touchés) | Plans 2 et 3 | Réalisé le 20/11 (branche `plan-4a/vault` ; module sur `plan-4a/montrer-image`) |
| 4b | [Hologramme et habillage](2026-11-20-04b-hologramme.md) | Hologramme au centre, thème arcanique complet, après maquettes validées par le MJ | Plan 4a | Réalisé le 20/11 (branche `plan-4b/hologramme`) |
| 5a | [Finitions visuelles](2026-11-20-05a-finitions.md) | Champs, listes et ascenseurs aux couleurs du thème, survol et focus des cartes de l'orbite, anneau dégagé des cartes, carte 2D pleine hauteur, défilement des plans | Plan 4b | Réalisé le 20/11 (branche `plan-5a/finitions`) |
| R1 | [Retours de la première séance](2026-11-22-r1-retours-seance.md) | Carte Crises (touche 7), bouton d'enregistrement des décisions, décisions sur plusieurs lignes et brouillon conservé, fronts liés avec leur titre, rendu complet des notes de la Vault (tableaux, encadrés…), portrait de secours par le nom | Plan 5a | Réalisé le 22/11 (branche `retours/seance-1`), avant le plan 5b |
| 5b | [Mouvement de l'interface](2026-11-22-05b-mouvement.md) | Réglage du niveau d'animation (complètes, légères, aucune ; réglage Windows respecté), ouverture d'un plan en fondu, allumage au lancement et montée du relief, date réécrite et cran de l'anneau, éclat d'une ligne qui change, voyant vivant, présages qui pulsent | Plan R1 | Réalisé le 22/11 (branche `plan-5b/mouvement`) ; rythme à l'écran à vérifier par le MJ |

Après le plan 4 : séance de test, retrait des artefacts, données de démonstration, publication GitHub (conception, § 11 et § 12).
