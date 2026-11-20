//! Réglages locaux du lecteur de vault (`vault.json`), jamais dans les sources.

use serde::Deserialize;
use std::path::{Component, Path, PathBuf};

#[derive(Debug, Clone, PartialEq)]
pub struct Reglages {
    pub racine: PathBuf,
    pub dossiers_notes: Vec<PathBuf>,
    pub dossiers_images: Vec<PathBuf>,
    pub campagne: Option<String>,
    pub chroniques_prioritaires: Vec<String>,
    pub foundry_data: PathBuf,
}

/// Forme du fichier JSON : tout est facultatif, les dossiers sont relatifs à `racine`.
#[derive(Deserialize, Default)]
#[serde(default)]
struct Brut {
    racine: Option<PathBuf>,
    dossiers_notes: Option<Vec<PathBuf>>,
    dossiers_images: Option<Vec<PathBuf>>,
    campagne: Option<String>,
    chroniques_prioritaires: Option<Vec<String>>,
    foundry_data: Option<PathBuf>,
}

impl Reglages {
    /// Charge `fichier` ; absent, illisible ou incomplet : valeurs par défaut.
    pub fn charger(fichier: &Path) -> Reglages {
        let brut: Brut = std::fs::read_to_string(fichier)
            .ok()
            .and_then(|t| serde_json::from_str(t.trim_start_matches('\u{feff}')).ok())
            .unwrap_or_default();
        let racine = brut.racine.unwrap_or_else(racine_par_defaut);
        // Un dossier absolu ou qui remonte (`..`) sortirait de la racine : il est ignoré.
        let relatifs = |v: Vec<PathBuf>| {
            v.into_iter().filter(|d| relatif_sur(d)).map(|d| racine.join(d)).collect::<Vec<_>>()
        };
        // Clé absente : valeur par défaut. Clé présente : la liste filtrée est gardée telle quelle,
        // même vide (une liste vide ou entièrement refusée n'élargit jamais l'accès à la racine).
        let dossiers_notes = brut.dossiers_notes.map(relatifs).unwrap_or_else(|| vec![racine.join("Projets")]);
        let dossiers_images = brut.dossiers_images.map(relatifs).unwrap_or_else(|| vec![racine.clone()]);
        Reglages {
            dossiers_notes,
            dossiers_images,
            campagne: brut.campagne.filter(|c| !c.trim().is_empty()),
            chroniques_prioritaires: brut.chroniques_prioritaires.unwrap_or_default(),
            foundry_data: brut.foundry_data.unwrap_or_else(foundry_par_defaut),
            racine,
        }
    }
}

/// Seulement des composants ordinaires : ni lecteur (`C:`), ni racine (`\`), ni `..`.
fn relatif_sur(d: &Path) -> bool {
    !d.as_os_str().is_empty() && d.components().all(|c| matches!(c, Component::Normal(_) | Component::CurDir))
}

fn racine_par_defaut() -> PathBuf {
    match std::env::var_os("USERPROFILE") {
        Some(p) => PathBuf::from(p).join("Documents").join("Vault"),
        None => PathBuf::from("Vault"),
    }
}

fn foundry_par_defaut() -> PathBuf {
    match std::env::var_os("LOCALAPPDATA") {
        Some(p) => PathBuf::from(p).join("FoundryVTT").join("Data"),
        None => PathBuf::from("FoundryVTT").join("Data"),
    }
}
