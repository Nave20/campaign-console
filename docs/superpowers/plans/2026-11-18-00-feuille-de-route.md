# Campaign Console : feuille de route des plans

**Conception :** `<vault>\Projets\Dev\Campaign Console\Conception.md` (validée le 18/11/2026).

La conception couvre quatre sous-systèmes indépendants. Chacun a son propre plan et produit, une fois terminé, un logiciel qui fonctionne et se teste seul. Les plans s'écrivent l'un après l'autre : chacun repart de ce que le précédent a réellement livré.

| N° | Plan | Livre | Prérequis | Pour la séance de début décembre |
|---|---|---|---|---|
| 1 | [Serveur central et migration](2026-11-18-01-serveur-central.md) | Le serveur dans ce dépôt, toutes les données de campagne, la migration vérifiée, le module Foundry réduit à son rôle de client, Claude rebranché | Python 3.10+ (3.14 installé) | Oui |
| 2 | [Coquille Tauri et orbite](2026-11-18-02-coquille-tauri.md) | Application de bureau, gardien du serveur, voyant d'état, navigation en orbite, plans Fronts et Décisions | **Rust (rustup) et les outils de compilation C++ de Visual Studio : absents du PC**, à installer avec l'accord du MJ. WebView2 est fourni avec Windows 11 | Oui |
| 3a | [Réserve, Factions, Carte](2026-11-18-03-reserve-factions-carte.md) | Plans Réserve et Factions, carte 2D (lire, révéler, cacher, modifier un lieu existant), « Aperçu joueurs », « Montrer aux joueurs » (Foundry) | Plans 1 et 2 | Oui |
| 3b | Édition de la carte (à écrire) | Poser un lieu à la souris, supprimer un lieu, éditer arrondissements, quartiers et factions, « Révéler la zone » (à brancher dans le module ou à couper), glisser-déposer des unités au pointeur, filtre unique côté serveur (`GET /carte/joueurs`) | Plan 3a | Après la séance |
| 4 | Vault, hologramme, habillage | Lecteur de vault en Rust, plan Vault (fiche de PNJ, portrait), hologramme au centre, thème arcanique complet | Plans 2 et 3 | Si le temps le permet |

Après le plan 4 : séance de test, retrait des artefacts, données de démonstration, publication GitHub (conception, § 11 et § 12).
