//! Copie d'un portrait dans le dossier `Data` de Foundry, seule écriture du lecteur de vault.

use crate::serveur::ErreurDiffusion;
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
    let cible = dossier.join(&nom);
    // Sous Windows, `fs::copy` reporte l'attribut lecture seule : une copie précédente
    // d'une source en lecture seule bloquerait la suivante.
    rendre_modifiable(&cible);
    fs::copy(image, &cible).map_err(|e| format!("Copie du portrait vers Foundry impossible : {e}"))?;
    rendre_modifiable(&cible);
    Ok(format!("{DOSSIER_PORTRAITS}/{nom}"))
}

#[allow(clippy::permissions_set_readonly_false)]
fn rendre_modifiable(fichier: &Path) {
    if let Ok(meta) = fs::metadata(fichier) {
        let mut droits = meta.permissions();
        if droits.readonly() {
            droits.set_readonly(false);
            let _ = fs::set_permissions(fichier, droits);
        }
    }
}

/// « Montrer dans Foundry » : copie le portrait (déjà confiné) puis demande sa diffusion.
/// Rien n'est diffusé si la copie échoue ; jamais de copie dans la vault (`racine`).
pub fn montrer(image: &Path, foundry_data: &Path, racine: &Path, port: u16) -> Result<(), String> {
    if let (Ok(data), Ok(vault)) = (fs::canonicalize(foundry_data), fs::canonicalize(racine)) {
        if data.starts_with(&vault) {
            return Err("Dossier Data de Foundry refusé : il est dans la vault, qui n'est jamais écrite.".to_string());
        }
    }
    let relatif = copier_vers_foundry(image, foundry_data)?;
    crate::serveur::poster_diffusion(port, &relatif).map_err(|e| match e {
        ErreurDiffusion::Eteint => "Serveur éteint : image copiée mais pas montrée.".to_string(),
        ErreurDiffusion::Refus(m) => format!("Le serveur a refusé l'image : {m}"),
    })
}

fn fnv1a_64(octets: &[u8]) -> u64 {
    octets.iter().fold(0xcbf2_9ce4_8422_2325, |h, &o| (h ^ u64::from(o)).wrapping_mul(0x0000_0100_0000_01b3))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;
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

    #[test]
    fn source_en_lecture_seule_recopiee() {
        let t = Temp::nouveau("lecture-seule");
        let img = t.image("Jean Essai.webp");
        let mut droits = fs::metadata(&img).unwrap().permissions();
        droits.set_readonly(true);
        fs::set_permissions(&img, droits.clone()).unwrap();
        let a = copier_vers_foundry(&img, &t.data());
        let b = copier_vers_foundry(&img, &t.data());
        droits.set_readonly(false);
        fs::set_permissions(&img, droits).unwrap();
        assert_eq!(a.unwrap(), b.unwrap());
    }

    fn port_ferme() -> u16 {
        TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port()
    }

    #[test]
    fn montrer_serveur_eteint() {
        let t = Temp::nouveau("eteint");
        let img = t.image("Jean Essai.png");
        let e = montrer(&img, &t.data(), &t.0.join("Vault"), port_ferme()).unwrap_err();
        assert_eq!(e, "Serveur éteint : image copiée mais pas montrée.");
        let copies = fs::read_dir(t.data().join("campaign-console").join("portraits")).unwrap().count();
        assert_eq!(copies, 1);
    }

    #[test]
    fn montrer_sans_data_ne_diffuse_rien() {
        let t = Temp::nouveau("sans-data");
        let img = t.image("Jean Essai.png");
        let ecoute = TcpListener::bind("127.0.0.1:0").unwrap();
        ecoute.set_nonblocking(true).unwrap();
        let port = ecoute.local_addr().unwrap().port();
        let e = montrer(&img, &t.0.join("Pas de Data"), &t.0.join("Vault"), port).unwrap_err();
        assert!(e.contains("introuvable"), "{e}");
        assert!(ecoute.accept().is_err(), "une diffusion a été demandée");
    }

    #[test]
    fn montrer_refuse_data_dans_la_vault() {
        let t = Temp::nouveau("data-vault");
        let img = t.image("Jean Essai.png");
        // La « vault » est le dossier temporaire entier : Data est dedans.
        let e = montrer(&img, &t.data(), &t.0, port_ferme()).unwrap_err();
        assert!(e.contains("vault"), "{e}");
        assert!(!t.data().join("campaign-console").exists());
    }
}
