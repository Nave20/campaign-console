//! Lecteur de vault Obsidian, en lecture seule.

pub mod foundry;
pub mod index;
pub mod note;
pub mod reglages;

pub use index::{Index, NoteComplete, Personnage, Resultat};
pub use reglages::Reglages;
