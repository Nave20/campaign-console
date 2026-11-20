//! Lecteur de vault Obsidian, en lecture seule.

pub mod index;
pub mod note;
pub mod reglages;

#[allow(unused_imports)]
pub use index::{Index, NoteComplete, Resultat};
#[allow(unused_imports)]
pub use note::{lire_note, Note, Valeur};
#[allow(unused_imports)]
pub use reglages::Reglages;
