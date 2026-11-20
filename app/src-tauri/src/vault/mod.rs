//! Lecteur de vault Obsidian, en lecture seule.

pub mod note;

#[allow(unused_imports)]
pub use note::{lire_note, Note, Valeur};
