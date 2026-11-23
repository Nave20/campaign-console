//! Index des notes en mémoire, recherche et résolution des portraits.

use super::note::{lire_note, Note, Valeur};
use super::reglages::Reglages;
use serde::Serialize;
use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;

#[derive(Debug, Clone, Serialize)]
pub struct Resultat {
    pub chemin: String,
    pub titre: String,
    pub sous_titre: String,
    pub prioritaire: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct NoteComplete {
    pub chemin: String,
    pub note: Note,
    pub portrait: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Personnage {
    pub chemin: String,
    pub titre: String,
    pub tradition: String,
    pub arete: Option<f64>,
    pub cabale: String,
    pub statut: String,
    pub role: String,
    pub prioritaire: bool,
}

struct Entree {
    modif: Option<SystemTime>,
    taille: u64,
    note: Note,
    prioritaire: bool,
    sous_titre: String,
    titre_n: String,
    alias_n: Vec<String>,
    props_n: String,
    corps_n: String,
}

pub struct Index {
    reglages: Reglages,
    /// Clé : chemin relatif à la racine, séparateurs `/`.
    notes: HashMap<String, Entree>,
    /// Clé : nom de fichier en minuscules.
    images: HashMap<String, PathBuf>,
}

impl Index {
    pub fn new(reglages: &Reglages) -> Index {
        Index { reglages: reglages.clone(), notes: HashMap::new(), images: HashMap::new() }
    }

    /// Relit les notes ajoutées ou modifiées, oublie les supprimées, reconstruit
    /// l'index des images. Renvoie le nombre de notes.
    pub fn rafraichir(&mut self) -> usize {
        let mut vus: HashSet<String> = HashSet::new();
        let dossiers = self.reglages.dossiers_notes.clone();
        for dossier in &dossiers {
            parcourir(dossier, &mut |chemin, meta| {
                if !a_extension(chemin, &["md"]) {
                    return;
                }
                let cle = self.cle_relative(chemin);
                let modif = meta.modified().ok();
                let a_jour =
                    self.notes.get(&cle).is_some_and(|e| e.modif == modif && e.taille == meta.len());
                vus.insert(cle.clone());
                if !a_jour {
                    if let Ok(octets) = fs::read(chemin) {
                        let texte = String::from_utf8_lossy(&octets);
                        let nom = chemin.file_name().and_then(|n| n.to_str()).unwrap_or("");
                        let e = self.construire(modif, meta.len(), lire_note(&texte, nom));
                        self.notes.insert(cle, e);
                    }
                }
            });
        }
        self.notes.retain(|cle, _| vus.contains(cle));

        let mut images = HashMap::new();
        for dossier in &self.reglages.dossiers_images {
            parcourir(dossier, &mut |chemin, _| {
                if a_extension(chemin, &["png", "jpg", "jpeg", "webp", "gif"]) {
                    if let Some(nom) = chemin.file_name().and_then(|n| n.to_str()) {
                        // Le premier dossier configuré gagne.
                        images.entry(nom.to_lowercase()).or_insert_with(|| chemin.to_path_buf());
                    }
                }
            });
        }
        self.images = images;
        self.notes.len()
    }

    fn cle_relative(&self, chemin: &Path) -> String {
        let rel = chemin.strip_prefix(&self.reglages.racine).unwrap_or(chemin);
        rel.to_string_lossy().replace('\\', "/")
    }

    fn construire(&self, modif: Option<SystemTime>, taille: u64, note: Note) -> Entree {
        let alias_n =
            valeur_textes(&note, &["alias", "aliases"]).iter().map(|a| normaliser(a)).collect();
        let mut props = String::new();
        for (_, v) in &note.proprietes {
            for t in textes_de(v) {
                props.push_str(&t);
                props.push(' ');
            }
        }
        let prioritaire = self.est_prioritaire(&note);
        let partie = |cles: &[&str]| valeur_textes(&note, cles).join(", ");
        let clan = partie(&["clan"]);
        let sous_titre = [
            partie(&["creature"]),
            if clan.is_empty() { partie(&["tradition"]) } else { clan },
            partie(&["chronique"]),
        ]
        .into_iter()
        .filter(|p| !p.is_empty())
        .collect::<Vec<_>>()
        .join(" · ");
        Entree {
            modif,
            taille,
            titre_n: normaliser(&note.titre),
            alias_n,
            props_n: normaliser(&props),
            corps_n: normaliser(&note.corps),
            prioritaire,
            sous_titre,
            note,
        }
    }

    fn est_prioritaire(&self, note: &Note) -> bool {
        if let Some(camp) = &self.reglages.campagne {
            let voulue = normaliser(camp);
            if valeur_textes(note, &["campagne"])
                .iter()
                .any(|c| normaliser(sans_wikilien(c)) == voulue)
            {
                return true;
            }
        }
        let chroniques: Vec<String> =
            self.reglages.chroniques_prioritaires.iter().map(|c| normaliser(c)).collect();
        valeur_textes(note, &["chronique"])
            .iter()
            .any(|c| chroniques.contains(&normaliser(sans_wikilien(c))))
    }

    /// Tous les termes sont requis. Tri : pertinence, puis priorité, puis titre.
    /// Requête vide : les notes prioritaires par titre.
    pub fn chercher(&self, requete: &str, max: usize) -> Vec<Resultat> {
        let termes: Vec<String> =
            normaliser(requete).split_whitespace().map(String::from).collect();
        let mut trouves: Vec<(u32, &str, &Entree)> = Vec::new();
        for (cle, e) in &self.notes {
            if termes.is_empty() {
                if e.prioritaire {
                    trouves.push((0, cle, e));
                }
                continue;
            }
            let mut total = 0;
            let mut tous = true;
            for t in &termes {
                match score_terme(e, t) {
                    Some(s) => total += s,
                    None => {
                        tous = false;
                        break;
                    }
                }
            }
            if tous {
                trouves.push((total, cle, e));
            }
        }
        trouves.sort_by(|a, b| {
            b.0.cmp(&a.0)
                .then(b.2.prioritaire.cmp(&a.2.prioritaire))
                .then(a.2.titre_n.cmp(&b.2.titre_n))
                .then(a.1.cmp(b.1))
        });
        trouves
            .into_iter()
            .take(max)
            .map(|(_, cle, e)| Resultat {
                chemin: cle.to_string(),
                titre: e.note.titre.clone(),
                sous_titre: e.sous_titre.clone(),
                prioritaire: e.prioritaire,
            })
            .collect()
    }

    /// Ne sert que des notes connues de l'index, donc situées dans les dossiers configurés.
    pub fn note(&self, chemin_relatif: &str) -> Result<NoteComplete, String> {
        let cle = chemin_relatif.trim().replace('\\', "/");
        let suspect = cle.is_empty()
            || cle.starts_with('/')
            || cle.contains(':')
            || cle.split('/').any(|p| p == ".." || p == ".");
        if suspect {
            return Err("Chemin de note refusé : il sort des dossiers de notes.".to_string());
        }
        let e = self.notes.get(&cle).ok_or_else(|| "Note introuvable dans la vault.".to_string())?;
        // Chemin indexé (non canonique) pour l'interface, après contrôle du confinement.
        let portrait = self.portrait_de(&cle).map(|p| p.to_string_lossy().into_owned());
        Ok(NoteComplete { chemin: cle, note: e.note.clone(), portrait })
    }

    /// Fiches dont la propriété `type` vaut `personnage`, triées par titre. YAML illisible : ignorées.
    pub fn personnages(&self) -> Vec<Personnage> {
        let mut liste: Vec<(&str, &Entree)> = self
            .notes
            .iter()
            .filter(|(_, e)| {
                !e.note.yaml_illisible
                    && valeur_textes(&e.note, &["type"]).iter().any(|t| normaliser(t) == "personnage")
            })
            .map(|(c, e)| (c.as_str(), e))
            .collect();
        liste.sort_by(|a, b| a.1.titre_n.cmp(&b.1.titre_n).then(a.0.cmp(b.0)));
        liste
            .into_iter()
            .map(|(cle, e)| Personnage {
                chemin: cle.to_string(),
                titre: e.note.titre.clone(),
                tradition: texte_propriete(&e.note, "tradition"),
                arete: arete_de(&e.note),
                cabale: texte_propriete(&e.note, "cabale"),
                statut: texte_propriete(&e.note, "statut"),
                role: texte_propriete(&e.note, "role"),
                prioritaire: e.prioritaire,
            })
            .collect()
    }

    pub fn reglages(&self) -> &Reglages {
        &self.reglages
    }

    /// Chemin canonique de `image` s'il est encore dans un dossier d'images configuré
    /// (canonique lui aussi) ; sinon `None`. Rattrape un fichier remplacé par un lien
    /// symbolique depuis l'indexation, ou disparu.
    pub fn confiner(&self, image: &Path) -> Option<PathBuf> {
        let reel = fs::canonicalize(image).ok().filter(|p| p.is_file())?;
        self.reglages
            .dossiers_images
            .iter()
            .filter_map(|d| fs::canonicalize(d).ok())
            .any(|d| reel.starts_with(&d))
            .then_some(reel)
    }

    /// Portrait d'une note, prêt à être copié : chemin canonique, confiné aux dossiers d'images.
    pub fn portrait_a_copier(&self, chemin_note: &str) -> Result<PathBuf, String> {
        let n = self.note(chemin_note)?;
        let e = &self.notes[&n.chemin];
        let lien = lien_portrait(&e.note).filter(|l| !l.trim().is_empty());
        let image = self.portrait_choisi(&n.chemin).ok_or_else(|| match &lien {
            Some(l) => format!("Portrait introuvable dans les dossiers d'images : {l}"),
            None => "Cette note n'a pas de portrait.".to_string(),
        })?;
        self.confiner(&image)
            .ok_or_else(|| "Portrait refusé : il sort des dossiers d'images.".to_string())
    }

    /// Image de la propriété `portrait` si elle se résout ; sinon image portant le nom de la note
    /// (`jpg`, `jpeg`, `png`, `webp`, casse ignorée). Non confiné.
    fn portrait_choisi(&self, cle: &str) -> Option<PathBuf> {
        let e = self.notes.get(cle)?;
        if let Some(p) = lien_portrait(&e.note).and_then(|l| self.image(&l)) {
            return Some(p);
        }
        let fichier = cle.rsplit('/').next().unwrap_or(cle);
        let nom = fichier.strip_suffix(".md").unwrap_or(fichier).to_lowercase();
        ["jpg", "jpeg", "png", "webp"]
            .iter()
            .find_map(|ext| self.images.get(&format!("{nom}.{ext}")).cloned())
    }

    /// Portrait d'une note, confiné aux dossiers d'images (chemin indexé, non canonique).
    fn portrait_de(&self, cle: &str) -> Option<PathBuf> {
        self.portrait_choisi(cle).filter(|p| self.confiner(p).is_some())
    }

    /// Résout `[[X.jpg]]`, `![[X.jpg|200]]` ou un chemin simple, par nom de fichier seul.
    /// Une adresse (`://`) n'est jamais résolue.
    pub fn image(&self, lien: &str) -> Option<PathBuf> {
        if lien.contains("://") {
            return None;
        }
        let mut s = lien.trim().trim_start_matches('!');
        if let Some(interieur) = s.strip_prefix("[[").and_then(|r| r.strip_suffix("]]")) {
            s = interieur;
        }
        let s = s.split('|').next().unwrap_or("").trim();
        let nom = s.rsplit(['/', '\\']).next().unwrap_or("").trim();
        if nom.is_empty() || nom == ".." || nom == "." || nom.contains(':') {
            return None;
        }
        self.images.get(&nom.to_lowercase()).cloned()
    }
}

fn score_terme(e: &Entree, terme: &str) -> Option<u32> {
    if e.titre_n.starts_with(terme) || e.alias_n.iter().any(|a| a.starts_with(terme)) {
        Some(4)
    } else if e.titre_n.contains(terme) {
        Some(3)
    } else if e.props_n.contains(terme) {
        Some(2)
    } else if e.corps_n.contains(terme) {
        Some(1)
    } else {
        None
    }
}

fn lien_portrait(note: &Note) -> Option<String> {
    note.proprietes
        .iter()
        .find(|(k, _)| k == "portrait")
        .and_then(|(_, v)| textes_de(v).into_iter().next())
}

fn textes_de(v: &Valeur) -> Vec<String> {
    match v {
        Valeur::Texte(t) => vec![t.clone()],
        Valeur::Liste(l) => l.clone(),
        Valeur::Nombre(n) => vec![n.to_string()],
        Valeur::Booleen(_) | Valeur::Vide => Vec::new(),
    }
}

fn valeur_textes(note: &Note, cles: &[&str]) -> Vec<String> {
    note.proprietes
        .iter()
        .filter(|(k, _)| cles.contains(&k.as_str()))
        .flat_map(|(_, v)| textes_de(v))
        .collect()
}

/// Valeur d'une propriété en texte ; une liste est jointe par ", ". Absente : chaîne vide.
fn texte_propriete(note: &Note, cle: &str) -> String {
    valeur_textes(note, &[cle]).join(", ")
}

/// Nombre, ou texte numérique ("4") ; tout autre cas donne `None`.
fn arete_de(note: &Note) -> Option<f64> {
    let (_, v) = note.proprietes.iter().find(|(k, _)| k == "arete")?;
    match v {
        Valeur::Nombre(n) => Some(*n),
        Valeur::Texte(t) => t.trim().parse::<f64>().ok().filter(|n| n.is_finite()),
        _ => None,
    }
}

fn sans_wikilien(s: &str) -> &str {
    s.trim().trim_start_matches("[[").trim_end_matches("]]")
}

fn a_extension(chemin: &Path, permises: &[&str]) -> bool {
    chemin
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| permises.iter().any(|p| e.eq_ignore_ascii_case(p)))
}

/// Parcours récursif trié ; ignore les dossiers cachés et ne suit aucun lien symbolique.
fn parcourir(dossier: &Path, f: &mut dyn FnMut(&Path, &fs::Metadata)) {
    let Ok(lecture) = fs::read_dir(dossier) else { return };
    let mut entrees: Vec<_> = lecture.flatten().collect();
    entrees.sort_by_key(|e| e.file_name());
    for e in entrees {
        if e.file_name().to_string_lossy().starts_with('.') {
            continue;
        }
        let Ok(genre) = e.file_type() else { continue };
        if genre.is_dir() {
            parcourir(&e.path(), f);
        } else if genre.is_file() {
            if let Ok(meta) = e.metadata() {
                f(&e.path(), &meta);
            }
        }
    }
}

/// Minuscules et sans accents (décomposition maison des lettres latines).
pub fn normaliser(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    for c in s.chars().flat_map(char::to_lowercase) {
        match c {
            '\u{300}'..='\u{36f}' => {}
            'à' | 'á' | 'â' | 'ã' | 'ä' | 'å' | 'ā' => out.push('a'),
            'ç' | 'ć' | 'č' => out.push('c'),
            'è' | 'é' | 'ê' | 'ë' | 'ē' | 'ę' | 'ě' => out.push('e'),
            'ì' | 'í' | 'î' | 'ï' | 'ī' => out.push('i'),
            'ñ' | 'ń' | 'ň' => out.push('n'),
            'ò' | 'ó' | 'ô' | 'õ' | 'ö' | 'ø' | 'ō' => out.push('o'),
            'ù' | 'ú' | 'û' | 'ü' | 'ū' | 'ů' => out.push('u'),
            'ý' | 'ÿ' => out.push('y'),
            'š' | 'ś' => out.push('s'),
            'ž' | 'ź' | 'ż' => out.push('z'),
            'œ' => out.push_str("oe"),
            'æ' => out.push_str("ae"),
            'ß' => out.push_str("ss"),
            _ => out.push(c),
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::{Duration, Instant};

    struct Vault {
        racine: PathBuf,
    }

    impl Vault {
        fn nouvelle(nom: &str) -> Vault {
            let racine = std::env::temp_dir().join(format!("cc-vault-{nom}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&racine);
            fs::create_dir_all(racine.join("Projets")).unwrap();
            fs::create_dir_all(racine.join("Images")).unwrap();
            Vault { racine }
        }
        fn ecrire(&self, rel: &str, texte: &str) -> PathBuf {
            let p = self.racine.join(rel);
            fs::create_dir_all(p.parent().unwrap()).unwrap();
            fs::write(&p, texte).unwrap();
            p
        }
        fn reglages(&self) -> Reglages {
            Reglages {
                racine: self.racine.clone(),
                dossiers_notes: vec![self.racine.join("Projets")],
                dossiers_images: vec![self.racine.join("Images")],
                campagne: None,
                chroniques_prioritaires: vec![],
                foundry_data: self.racine.join("Foundry"),
            }
        }
    }

    impl Drop for Vault {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.racine);
        }
    }

    #[test]
    fn rafraichir_compte() {
        let v = Vault::nouvelle("compte");
        v.ecrire("Projets/A.md", "---\nforce: 1\n---\nun");
        let b = v.ecrire("Projets/Sous/B.md", "---\nforce: 2\n---\ndeux");
        let c = v.ecrire("Projets/C.md", "trois");
        let mut idx = Index::new(&v.reglages());
        assert_eq!(idx.rafraichir(), 3);

        fs::write(&b, "---\nforce: 9\n---\ndeux modifié").unwrap();
        let f = fs::OpenOptions::new().write(true).open(&b).unwrap();
        f.set_modified(SystemTime::now() + Duration::from_secs(5)).unwrap();
        drop(f);
        fs::remove_file(&c).unwrap();
        assert_eq!(idx.rafraichir(), 2);
        let n = idx.note("Projets/Sous/B.md").unwrap();
        assert!(n.note.proprietes.contains(&("force".to_string(), Valeur::Nombre(9.0))));
        assert!(idx.note("Projets/C.md").is_err());
    }

    #[test]
    fn recherche_sans_accents() {
        let v = Vault::nouvelle("accents");
        v.ecrire("Projets/Éléonore Essai.md", "x");
        v.ecrire("Projets/Autre.md", "y");
        let mut idx = Index::new(&v.reglages());
        idx.rafraichir();
        let r = idx.chercher("eleonore", 10);
        assert_eq!(r.len(), 1);
        assert_eq!(r[0].titre, "Éléonore Essai");
        assert_eq!(idx.chercher("ÉLÉONORE", 10).len(), 1);
    }

    #[test]
    fn tous_les_termes() {
        let v = Vault::nouvelle("termes");
        v.ecrire("Projets/Jean Essai.md", "---\ntradition: Verbena\n---\n");
        v.ecrire("Projets/Jean Autre.md", "---\ntradition: Euthanatos\n---\n");
        let mut idx = Index::new(&v.reglages());
        idx.rafraichir();
        let r = idx.chercher("jean verbena", 10);
        assert_eq!(r.len(), 1);
        assert_eq!(r[0].titre, "Jean Essai");
        assert_eq!(r[0].sous_titre, "Verbena");
    }

    #[test]
    fn titre_avant_corps() {
        let v = Vault::nouvelle("titre");
        v.ecrire("Projets/Alpha.md", "On parle de dragon ici.");
        v.ecrire("Projets/Dragon Essai.md", "rien");
        let mut idx = Index::new(&v.reglages());
        idx.rafraichir();
        let r = idx.chercher("dragon", 10);
        assert_eq!(r.len(), 2);
        assert_eq!(r[0].titre, "Dragon Essai");
    }

    #[test]
    fn prioritaire_devant() {
        let v = Vault::nouvelle("prio");
        v.ecrire("Projets/Aaa Essai.md", "---\ncampagne: [\"Autre\"]\n---\n");
        v.ecrire("Projets/Zzz Essai.md", "---\ncampagne: [\"Essai\"]\n---\n");
        let mut reg = v.reglages();
        reg.campagne = Some("Essai".into());
        let mut idx = Index::new(&reg);
        idx.rafraichir();
        let r = idx.chercher("essai", 10);
        assert_eq!(r[0].titre, "Zzz Essai");
        assert!(r[0].prioritaire && !r[1].prioritaire);
        // Requête vide : seulement les prioritaires.
        let vide = idx.chercher("  ", 10);
        assert_eq!(vide.len(), 1);
        assert_eq!(vide[0].titre, "Zzz Essai");
    }

    #[test]
    fn portrait_resolu() {
        let v = Vault::nouvelle("portrait");
        v.ecrire("Projets/Jean Essai.md", "---\nportrait: \"[[Jean Essai.jpg]]\"\n---\n");
        v.ecrire("Projets/Sans Image.md", "---\nportrait: \"[[Absent.jpg]]\"\n---\n");
        v.ecrire("Images/Jean Essai.jpg", "faux");
        let img = v.racine.join("Images").join("Jean Essai.jpg");
        let mut idx = Index::new(&v.reglages());
        idx.rafraichir();
        let n = idx.note("Projets/Jean Essai.md").unwrap();
        assert_eq!(n.portrait.as_deref(), Some(img.to_string_lossy().as_ref()));
        assert_eq!(idx.note("Projets/Sans Image.md").unwrap().portrait, None);
        assert_eq!(idx.image("![[Jean Essai.jpg|200]]"), Some(img.clone()));
        assert_eq!(idx.image("Jean Essai.jpg"), Some(img));
    }

    #[test]
    fn portrait_de_secours_par_nom() {
        let v = Vault::nouvelle("secours");
        v.ecrire("Projets/Jean Essai.md", "---
portrait: \"\"
---
");
        v.ecrire("Projets/Anne Essai.md", "---
portrait: \"[[Absente.jpg]]\"
---
");
        v.ecrire("Projets/Paul Essai.md", "rien");
        v.ecrire("Images/Jean Essai.JPG", "faux");
        v.ecrire("Images/Anne Essai.png", "faux");
        let jean = v.racine.join("Images").join("Jean Essai.JPG");
        let anne = v.racine.join("Images").join("Anne Essai.png");
        let mut idx = Index::new(&v.reglages());
        idx.rafraichir();
        assert_eq!(idx.note("Projets/Jean Essai.md").unwrap().portrait.as_deref(), Some(jean.to_string_lossy().as_ref()));
        assert_eq!(idx.note("Projets/Anne Essai.md").unwrap().portrait.as_deref(), Some(anne.to_string_lossy().as_ref()));
        assert_eq!(idx.note("Projets/Paul Essai.md").unwrap().portrait, None);
        assert!(idx.portrait_a_copier("Projets/Jean Essai.md").is_ok());
        assert!(idx.portrait_a_copier("Projets/Paul Essai.md").unwrap_err().contains("pas de portrait"));
    }

    #[test]
    fn portrait_lie_prioritaire() {
        let v = Vault::nouvelle("lie");
        v.ecrire("Projets/Jean Essai.md", "---
portrait: \"[[Autre Essai.jpg]]\"
---
");
        v.ecrire("Images/Autre Essai.jpg", "faux");
        v.ecrire("Images/Jean Essai.jpg", "faux");
        let autre = v.racine.join("Images").join("Autre Essai.jpg");
        let mut idx = Index::new(&v.reglages());
        idx.rafraichir();
        assert_eq!(idx.note("Projets/Jean Essai.md").unwrap().portrait.as_deref(), Some(autre.to_string_lossy().as_ref()));
    }

    #[test]
    fn image_piegee() {
        let v = Vault::nouvelle("piege");
        v.ecrire("secret.jpg", "faux");
        v.ecrire("Images/ok.png", "faux");
        let mut idx = Index::new(&v.reglages());
        idx.rafraichir();
        assert_eq!(idx.image("[[../../secret.jpg]]"), None);
        assert_eq!(idx.image("[[..]]"), None);
        // Seul le nom de fichier compte : l'image du dossier configuré reste servie.
        assert!(idx.image("[[../Images/ok.png]]").is_some());
        // Une adresse ne désigne jamais une image locale du même nom.
        assert_eq!(idx.image("https://exemple.test/ok.png"), None);
        assert_eq!(idx.image("![[file://ailleurs/ok.png]]"), None);
    }

    #[test]
    fn portrait_confine() {
        let v = Vault::nouvelle("confine");
        v.ecrire("Projets/Jean Essai.md", "---\nportrait: \"[[Jean Essai.jpg]]\"\n---\n");
        v.ecrire("Projets/Sans Portrait.md", "rien");
        let img = v.ecrire("Images/Jean Essai.jpg", "faux");
        let dehors = v.ecrire("dehors.jpg", "faux");
        let mut idx = Index::new(&v.reglages());
        idx.rafraichir();
        assert!(idx.confiner(&img).is_some());
        assert_eq!(idx.confiner(&dehors), None);
        assert_eq!(idx.confiner(&v.racine.join("Images").join("..").join("dehors.jpg")), None);

        let p = idx.portrait_a_copier("Projets/Jean Essai.md").unwrap();
        assert_eq!(p, fs::canonicalize(&img).unwrap());
        assert!(idx.portrait_a_copier("Projets/Sans Portrait.md").unwrap_err().contains("portrait"));
        assert!(idx.portrait_a_copier("../dehors.md").is_err());

        // L'image a disparu depuis l'indexation : plus de portrait, rien n'est lu.
        fs::remove_file(&img).unwrap();
        assert_eq!(idx.note("Projets/Jean Essai.md").unwrap().portrait, None);
        assert!(idx.portrait_a_copier("Projets/Jean Essai.md").is_err());
    }

    #[test]
    fn note_hors_dossier() {
        let v = Vault::nouvelle("hors");
        v.ecrire("dehors.md", "x");
        v.ecrire("Projets/ok.md", "x");
        let mut idx = Index::new(&v.reglages());
        idx.rafraichir();
        assert!(idx.note("../dehors.md").is_err());
        assert!(idx.note("C:\\Windows\\win.ini").is_err());
        assert!(idx.note("dehors.md").is_err());
        assert!(idx.note("Projets/../dehors.md").is_err());
        assert!(idx.note("Projets\\ok.md").is_ok());
    }

    #[test]
    fn reglages_par_defaut() {
        let r = Reglages::charger(Path::new("n-existe-pas/vault.json"));
        assert_eq!(r.dossiers_notes, vec![r.racine.join("Projets")]);
        assert_eq!(r.dossiers_images, vec![r.racine.clone()]);
        assert_eq!(r.campagne, None);
    }

    #[test]
    fn yaml_casse_trouve_par_titre() {
        let v = Vault::nouvelle("yamlcasse");
        v.ecrire("Projets/Jean Cassé.md", "---
::::
clan: [
---
Texte.
");
        let mut idx = Index::new(&v.reglages());
        idx.rafraichir();
        let r = idx.chercher("jean casse", 10);
        assert_eq!(r.len(), 1);
        assert_eq!(r[0].titre, "Jean Cassé");
        assert!(idx.note("Projets/Jean Cassé.md").unwrap().note.yaml_illisible);
    }

    #[test]
    fn personnages_filtre_type() {
        let v = Vault::nouvelle("persfiltre");
        v.ecrire("Projets/Alix.md", "---
type: personnage
---
Texte.
");
        v.ecrire("Projets/Bois.md", "---
type: lieu
---
Texte.
");
        v.ecrire("Projets/Cora.md", "---
type: Personnage
---
Texte.
");
        v.ecrire("Projets/Sans type.md", "Texte.
");
        let mut idx = Index::new(&v.reglages());
        idx.rafraichir();
        let p = idx.personnages();
        let titres: Vec<&str> = p.iter().map(|x| x.titre.as_str()).collect();
        assert_eq!(titres, vec!["Alix", "Cora"]);
        assert_eq!(p[0].chemin, "Projets/Alix.md");
        assert_eq!(p[0].tradition, "");
        assert_eq!(p[0].arete, None);
    }

    #[test]
    fn personnages_proprietes() {
        let v = Vault::nouvelle("persprops");
        v.ecrire(
            "Projets/Alix.md",
            "---
type: personnage
tradition: Cercle Inventé
arete: 4
cabale: Les Veilleurs
statut: vivant
role: mentor
---
",
        );
        v.ecrire("Projets/Bram.md", "---
type: personnage
arete: \"4\"
---
");
        v.ecrire("Projets/Cora.md", "---
type: personnage
arete: inconnu
---
");
        v.ecrire("Projets/Dana.md", "---
type: personnage
tradition: [Cercle Alpha, Ordre Bêta]
---
");
        let mut idx = Index::new(&v.reglages());
        idx.rafraichir();
        let p = idx.personnages();
        assert_eq!(p.len(), 4);
        assert_eq!(p[0].tradition, "Cercle Inventé");
        assert_eq!(p[0].arete, Some(4.0));
        assert_eq!(p[0].cabale, "Les Veilleurs");
        assert_eq!(p[0].statut, "vivant");
        assert_eq!(p[0].role, "mentor");
        assert_eq!(p[1].arete, Some(4.0));
        assert_eq!(p[2].arete, None);
        assert_eq!(p[3].tradition, "Cercle Alpha, Ordre Bêta");
    }

    #[test]
    fn personnages_yaml_illisible() {
        let v = Vault::nouvelle("persyaml");
        v.ecrire("Projets/Casse.md", "---
::::
type: personnage
clan: [
---
Texte.
");
        v.ecrire("Projets/Alix.md", "---
type: personnage
---
");
        let mut idx = Index::new(&v.reglages());
        idx.rafraichir();
        let p = idx.personnages();
        assert_eq!(p.len(), 1);
        assert_eq!(p[0].titre, "Alix");
    }

    #[test]
    fn image_en_double_premier_dossier_gagne() {
        let v = Vault::nouvelle("doublon");
        let premier = v.ecrire("ImagesA/Jean Essai.jpg", "a");
        v.ecrire("ImagesB/Jean Essai.jpg", "b");
        let mut r = v.reglages();
        r.dossiers_images = vec![v.racine.join("ImagesA"), v.racine.join("ImagesB")];
        let mut idx = Index::new(&r);
        idx.rafraichir();
        assert_eq!(idx.image("[[Jean Essai.jpg]]"), Some(premier));
    }

    #[test]
    fn reglages_liste_vide_ou_refusee_ne_elargit_pas() {
        let v = Vault::nouvelle("vides");
        let racine = v.racine.to_string_lossy().to_string();
        // Clé présente mais vide, ou dont tout est refusé : liste vide, pas de repli sur la racine.
        for (nom, liste) in [("vide", serde_json::json!([])), ("refuse", serde_json::json!(["..", "C:\\Ailleurs", "\\Racine"]))] {
            let json = serde_json::json!({ "racine": racine, "dossiers_images": liste, "dossiers_notes": liste });
            let f = v.ecrire(&format!("{nom}.json"), &json.to_string());
            let r = Reglages::charger(&f);
            assert!(r.dossiers_images.is_empty(), "{nom} : images");
            assert!(r.dossiers_notes.is_empty(), "{nom} : notes");
        }
        // Clé absente : valeurs par défaut.
        let f = v.ecrire("absent.json", &serde_json::json!({ "racine": racine }).to_string());
        let r = Reglages::charger(&f);
        assert_eq!(r.dossiers_images, vec![v.racine.clone()]);
        assert_eq!(r.dossiers_notes, vec![v.racine.join("Projets")]);
        // Un index sans dossier d'images n'en résout aucune.
        let mut idx = Index::new(&r_vide(&v));
        idx.rafraichir();
        assert_eq!(idx.image("Quoi.jpg"), None);
    }

    fn r_vide(v: &Vault) -> Reglages {
        let mut r = v.reglages();
        r.dossiers_images = vec![];
        r.dossiers_notes = vec![];
        r
    }

    #[test]
    fn reglages_depuis_json() {
        let v = Vault::nouvelle("json");
        let json = serde_json::json!({
            "racine": v.racine.to_string_lossy(),
            "dossiers_notes": ["Notes"],
            "campagne": "Essai"
        });
        let f = v.ecrire("vault.json", &json.to_string());
        let r = Reglages::charger(&f);
        assert_eq!(r.dossiers_notes, vec![v.racine.join("Notes")]);
        assert_eq!(r.dossiers_images, vec![v.racine.clone()]);
        assert_eq!(r.campagne.as_deref(), Some("Essai"));
        // Dossiers absolus ou remontants : ignorés.
        let json = serde_json::json!({
            "racine": v.racine.to_string_lossy(),
            "dossiers_notes": ["..", "C:\\Ailleurs"],
            "dossiers_images": ["Images", "C:\\Ailleurs", "../Dehors", "Images/../..", "\\Racine", "C:Relatif"]
        });
        let f = v.ecrire("vault2.json", &json.to_string());
        let r = Reglages::charger(&f);
        assert_eq!(r.dossiers_images, vec![v.racine.join("Images")]);
        assert!(r.dossiers_notes.is_empty());
        // JSON illisible : valeurs par défaut.
        let casse = v.ecrire("casse.json", "{pas du json");
        assert_eq!(Reglages::charger(&casse).campagne, None);
    }

    #[test]
    fn perf_730_notes() {
        let v = Vault::nouvelle("perf");
        for i in 0..730 {
            let corps = "Lorem ipsum dolor sit amet, éléonore consectetur. ".repeat(40);
            v.ecrire(
                &format!("Projets/Dossier {}/Note {i}.md", i % 20),
                &format!("---\ncreature: mage\nforce: {}\ncampagne: [\"Essai\"]\n---\n{corps}", i % 5),
            );
        }
        let t = Instant::now();
        let mut idx = Index::new(&v.reglages());
        assert_eq!(idx.rafraichir(), 730);
        assert!(t.elapsed() < Duration::from_secs(1), "index trop lent : {:?}", t.elapsed());
        let t = Instant::now();
        let r = idx.chercher("note eleonore", 50);
        assert!(t.elapsed() < Duration::from_millis(50), "recherche trop lente : {:?}", t.elapsed());
        assert_eq!(r.len(), 50);
    }
}
