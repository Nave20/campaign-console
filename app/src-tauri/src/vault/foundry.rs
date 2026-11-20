//! Copie d'un portrait dans le dossier `Data` de Foundry, seule écriture du lecteur de vault.

use std::fs;
use std::path::Path;

/// Sous-dossier de `Data` où vont les copies ; doit rester aligné sur le serveur et le module.
const DOSSIER_PORTRAITS: &str = "campaign-console/portraits";
const EXTENSIONS: [&str; 4] = ["jpg", "jpeg", "png", "webp"];

/// Copie `image` dans `<foundry_data>/campaign-console/portraits/<hache>.<ext>` et renvoie
/// ce chemin relatif à `Data`, avec des `/`. `hache` : FNV-1a 64 bits du chemin source, donc
/// une même image garde le même nom. Le dossier `Data` lui-même n'est jamais créé.
pub fn copier_vers_foundry(image: &Path, foundry_data: &Path) -> Result<String, String> {
    let ext = image
        .extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
        .filter(|e| EXTENSIONS.contains(&e.as_str()))
        .ok_or_else(|| "Format d'image non pris en charge".to_string())?;
    if !foundry_data.is_dir() {
        return Err(format!("Dossier Data de Foundry introuvable : {}", foundry_data.display()));
    }
    let nom = format!("{:016x}.{ext}", fnv1a_64(image.to_string_lossy().as_bytes()));
    let dossier = foundry_data.join("campaign-console").join("portraits");
    fs::create_dir_all(&dossier)
        .map_err(|e| format!("Impossible de créer le dossier des portraits dans Foundry : {e}"))?;
    fs::copy(image, dossier.join(&nom))
        .map_err(|e| format!("Copie du portrait vers Foundry impossible : {e}"))?;
    Ok(format!("{DOSSIER_PORTRAITS}/{nom}"))
}

fn fnv1a_64(octets: &[u8]) -> u64 {
    octets.iter().fold(0xcbf2_9ce4_8422_2325, |h, &o| (h ^ u64::from(o)).wrapping_mul(0x0000_0100_0000_01b3))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    struct Temp(PathBuf);

    impl Temp {
        fn nouveau(nom: &str) -> Temp {
            let d = std::env::temp_dir().join(format!("cc-foundry-{nom}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&d);
            fs::create_dir_all(d.join("Data")).unwrap();
            fs::create_dir_all(d.join("Images")).unwrap();
            Temp(d)
        }
        fn image(&self, nom: &str) -> PathBuf {
            let p = self.0.join("Images").join(nom);
            fs::write(&p, b"faux portrait").unwrap();
            p
        }
        fn data(&self) -> PathBuf {
            self.0.join("Data")
        }
    }

    impl Drop for Temp {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    /// Même forme que l'expression du serveur et du module.
    fn forme_attendue(rel: &str) -> bool {
        let Some(nom) = rel.strip_prefix("campaign-console/portraits/") else { return false };
        let Some((hache, ext)) = nom.split_once('.') else { return false };
        hache.len() == 16
            && hache.chars().all(|c| matches!(c, '0'..='9' | 'a'..='f'))
            && ["jpg", "jpeg", "png", "webp"].contains(&ext)
    }

    #[test]
    fn copie_portrait() {
        let t = Temp::nouveau("copie");
        let img = t.image("Jean Essai.jpg");
        let rel = copier_vers_foundry(&img, &t.data()).unwrap();
        assert!(rel.starts_with("campaign-console/portraits/"), "{rel}");
        assert!(forme_attendue(&rel), "{rel}");
        assert_eq!(fs::read(t.data().join(&rel)).unwrap(), b"faux portrait");
    }

    #[test]
    fn meme_source_meme_nom() {
        let t = Temp::nouveau("meme");
        let img = t.image("Jean Essai.png");
        let autre = t.image("Autre Essai.png");
        let a = copier_vers_foundry(&img, &t.data()).unwrap();
        let b = copier_vers_foundry(&img, &t.data()).unwrap();
        assert_eq!(a, b);
        assert_ne!(a, copier_vers_foundry(&autre, &t.data()).unwrap());
    }

    #[test]
    fn extension_en_minuscules() {
        let t = Temp::nouveau("majuscules");
        let img = t.image("Jean Essai.JPG");
        let rel = copier_vers_foundry(&img, &t.data()).unwrap();
        assert!(rel.ends_with(".jpg") && forme_attendue(&rel), "{rel}");
    }

    #[test]
    fn data_absent() {
        let t = Temp::nouveau("absent");
        let img = t.image("Jean Essai.jpg");
        let data = t.0.join("Pas de Data");
        let e = copier_vers_foundry(&img, &data).unwrap_err();
        assert!(e.contains("introuvable"), "{e}");
        // Le dossier Data n'est jamais créé.
        assert!(!data.exists());
    }

    #[test]
    fn format_refuse() {
        let t = Temp::nouveau("format");
        let img = t.image("Jean Essai.gif");
        let e = copier_vers_foundry(&img, &t.data()).unwrap_err();
        assert_eq!(e, "Format d'image non pris en charge");
        assert!(!t.data().join("campaign-console").exists());
    }

    #[test]
    fn fnv1a_connu() {
        // Valeurs de référence de FNV-1a 64 bits.
        assert_eq!(fnv1a_64(b""), 0xcbf2_9ce4_8422_2325);
        assert_eq!(fnv1a_64(b"a"), 0xaf63_dc4c_8601_ec8c);
    }
}
