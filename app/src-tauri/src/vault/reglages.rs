//! Réglages locaux du lecteur de vault (`vault.json`), jamais dans les sources.

use serde::Deserialize;
use std::path::{Path, PathBuf};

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
        let relatifs = |v: Vec<PathBuf>| v.into_iter().map(|d| racine.join(d)).collect::<Vec<_>>();
        let dossiers_notes = match brut.dossiers_notes {
            Some(v) if !v.is_empty() => relatifs(v),
            _ => vec![racine.join("Projets")],
        };
        let dossiers_images = match brut.dossiers_images {
            Some(v) if !v.is_empty() => relatifs(v),
            _ => vec![racine.clone()],
        };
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
