//! Lecture d'une note : propriétés (sous-ensemble YAML d'Obsidian) et texte.

use serde::Serialize;

/// Valeur d'une propriété ; JSON naturel (sans étiquette), `Vide` devient `null`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(untagged)]
pub enum Valeur {
    Texte(String),
    Nombre(f64),
    Booleen(bool),
    Liste(Vec<String>),
    Vide,
}

/// Une note lue : titre, propriétés (ordre conservé), texte, drapeau d'échec YAML.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Note {
    pub titre: String,
    pub proprietes: Vec<(String, Valeur)>,
    pub corps: String,
    pub yaml_illisible: bool,
}

/// Lit une note. Ne plante jamais : un YAML absent ou abîmé donne au pire
/// `yaml_illisible = true`.
pub fn lire_note(texte: &str, nom_fichier: &str) -> Note {
    let titre = nom_fichier
        .strip_suffix(".md")
        .or_else(|| nom_fichier.strip_suffix(".MD"))
        .unwrap_or(nom_fichier)
        .to_string();
    let sans_bom = texte.strip_prefix('\u{feff}').unwrap_or(texte);
    match separer(sans_bom) {
        Some((yaml, corps)) => {
            let (proprietes, yaml_illisible) = lire_proprietes(yaml);
            Note { titre, proprietes, corps: corps.to_string(), yaml_illisible }
        }
        None => Note {
            titre,
            proprietes: Vec::new(),
            corps: texte.to_string(),
            yaml_illisible: false,
        },
    }
}

/// Sépare `---\n…\n---\n` du reste ; `None` si pas de bloc complet.
fn separer(texte: &str) -> Option<(&str, &str)> {
    let mut lignes = texte.split_inclusive('\n');
    if lignes.next()?.trim_end() != "---" {
        return None;
    }
    let debut = texte.find('\n')? + 1;
    let mut pos = debut;
    for ligne in lignes {
        if ligne.trim_end() == "---" {
            return Some((&texte[debut..pos], &texte[pos + ligne.len()..]));
        }
        pos += ligne.len();
    }
    None
}

fn lire_proprietes(yaml: &str) -> (Vec<(String, Valeur)>, bool) {
    let mut props: Vec<(String, Valeur)> = Vec::new();
    let mut illisible = false;
    // Vrai tant que la dernière clé est vide et peut recevoir des `- item`.
    let mut liste_ouverte = false;
    for brute in yaml.lines() {
        let ligne = brute.trim_end();
        let net = ligne.trim_start();
        if net.is_empty() || net.starts_with('#') {
            continue;
        }
        if net == "-" || net.starts_with("- ") {
            let item = net[1..].trim();
            match props.last_mut() {
                Some((_, v)) if liste_ouverte => {
                    let texte = retirer_guillemets(item).to_string();
                    match v {
                        Valeur::Liste(l) => l.push(texte),
                        _ => *v = Valeur::Liste(vec![texte]),
                    }
                }
                _ => illisible = true,
            }
            continue;
        }
        let indente = ligne.len() != net.len();
        match net.split_once(':') {
            Some((cle, reste)) if !indente && !cle.trim().is_empty() => {
                let valeur = lire_valeur(reste.trim());
                liste_ouverte = valeur == Valeur::Vide;
                props.push((cle.trim().to_string(), valeur));
            }
            _ => {
                illisible = true;
                liste_ouverte = false;
            }
        }
    }
    (props, illisible)
}

fn retirer_guillemets(s: &str) -> &str {
    let s = s.trim();
    for q in ['"', '\''] {
        if s.len() >= 2 && s.starts_with(q) && s.ends_with(q) {
            return &s[1..s.len() - 1];
        }
    }
    s
}

fn lire_valeur(s: &str) -> Valeur {
    if s.is_empty() {
        return Valeur::Vide;
    }
    if s.starts_with('[') && s.ends_with(']') {
        return Valeur::Liste(decouper_liste(&s[1..s.len() - 1]));
    }
    if s.len() >= 2 && ((s.starts_with('"') && s.ends_with('"')) || (s.starts_with('\'') && s.ends_with('\''))) {
        return Valeur::Texte(s[1..s.len() - 1].to_string());
    }
    match s {
        "true" => return Valeur::Booleen(true),
        "false" => return Valeur::Booleen(false),
        _ => {}
    }
    let ressemble_nombre = s.chars().all(|c| c.is_ascii_digit() || matches!(c, '.' | '-' | '+'))
        && s.chars().any(|c| c.is_ascii_digit());
    if ressemble_nombre {
        if let Ok(n) = s.parse::<f64>() {
            return Valeur::Nombre(n);
        }
    }
    Valeur::Texte(s.to_string())
}

/// Découpe `a, "b, c", d` sur les virgules hors guillemets.
fn decouper_liste(s: &str) -> Vec<String> {
    let mut items = Vec::new();
    let mut courant = String::new();
    let mut guillemet: Option<char> = None;
    for c in s.chars() {
        match (guillemet, c) {
            (None, '"' | '\'') => {
                guillemet = Some(c);
                courant.push(c);
            }
            (Some(q), _) if c == q => {
                guillemet = None;
                courant.push(c);
            }
            (None, ',') => {
                items.push(std::mem::take(&mut courant));
            }
            _ => courant.push(c),
        }
    }
    items.push(courant);
    items
        .into_iter()
        .map(|i| retirer_guillemets(&i).to_string())
        .filter(|i| !i.is_empty())
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn prop<'a>(n: &'a Note, cle: &str) -> Option<&'a Valeur> {
        n.proprietes.iter().find(|(k, _)| k == cle).map(|(_, v)| v)
    }

    #[test]
    fn proprietes_simples() {
        let n = lire_note("---\nforce: 3\ntradition: \"Verbena\"\n---\nTexte", "Jean Essai.md");
        assert_eq!(n.titre, "Jean Essai");
        assert_eq!(prop(&n, "force"), Some(&Valeur::Nombre(3.0)));
        assert_eq!(prop(&n, "tradition"), Some(&Valeur::Texte("Verbena".into())));
        assert!(!n.yaml_illisible);
    }

    #[test]
    fn liste_en_lignes() {
        let n = lire_note("---\nhistoriques:\n  - \"Avatar 3\"\n  - \"Mentor 1\"\n---\n", "a.md");
        assert_eq!(
            prop(&n, "historiques"),
            Some(&Valeur::Liste(vec!["Avatar 3".into(), "Mentor 1".into()]))
        );
    }

    #[test]
    fn liste_en_ligne() {
        let n = lire_note("---\ncampagne: [\"Essai A\", Essai B]\n---\n", "a.md");
        assert_eq!(
            prop(&n, "campagne"),
            Some(&Valeur::Liste(vec!["Essai A".into(), "Essai B".into()]))
        );
    }

    #[test]
    fn wikilien_garde() {
        let n = lire_note("---\nportrait: \"[[Jean Essai.jpg]]\"\n---\n", "a.md");
        assert_eq!(prop(&n, "portrait"), Some(&Valeur::Texte("[[Jean Essai.jpg]]".into())));
    }

    #[test]
    fn sans_yaml() {
        let t = "# Titre\n\nJuste du texte.\n";
        let n = lire_note(t, "a.md");
        assert_eq!(n.corps, t);
        assert!(n.proprietes.is_empty());
        assert!(!n.yaml_illisible);
    }

    #[test]
    fn yaml_casse() {
        let n = lire_note("---\n::::\nforce: 2\n---\nCorps", "a.md");
        assert!(n.yaml_illisible);
        assert_eq!(prop(&n, "force"), Some(&Valeur::Nombre(2.0)));
    }

    #[test]
    fn corps_apres_yaml() {
        let n = lire_note("---\nforce: 2\n---\nPremière ligne\nDeuxième", "a.md");
        assert_eq!(n.corps, "Première ligne\nDeuxième");
    }

    #[test]
    fn autres_valeurs_et_ordre() {
        let n = lire_note("---\nz: true\na:\nb: 'x'\nc: 2.5\n---\n", "a.md");
        let cles: Vec<&str> = n.proprietes.iter().map(|(k, _)| k.as_str()).collect();
        assert_eq!(cles, ["z", "a", "b", "c"]);
        assert_eq!(prop(&n, "z"), Some(&Valeur::Booleen(true)));
        assert_eq!(prop(&n, "a"), Some(&Valeur::Vide));
        assert_eq!(prop(&n, "b"), Some(&Valeur::Texte("x".into())));
        assert_eq!(prop(&n, "c"), Some(&Valeur::Nombre(2.5)));
    }

    #[test]
    fn yaml_non_ferme_est_du_texte() {
        let t = "---\nforce: 2\npas de fin";
        let n = lire_note(t, "a.md");
        assert_eq!(n.corps, t);
        assert!(n.proprietes.is_empty());
    }

    #[test]
    fn serialisation_json() {
        let n = lire_note("---\nforce: 3\nvide:\nl: [a]\n---\n", "a.md");
        let j = serde_json::to_value(&n).unwrap();
        assert_eq!(
            j["proprietes"],
            serde_json::json!([["force", 3.0], ["vide", null], ["l", ["a"]]])
        );
    }
}
