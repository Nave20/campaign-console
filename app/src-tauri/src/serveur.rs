//! Branchement réel du gardien : sonde HTTP de `/sante` et lancement du serveur Python.

use crate::gardien::{ErreurLancement, Lanceur, Processus, Sondage, Sonde};
use std::collections::VecDeque;
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpStream};
use std::path::PathBuf;
use std::process::{Child, Command, Stdio};
use std::sync::{Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Duration;

pub const PORT_SERVEUR: u16 = 30010;
pub const PORT_FOUNDRY: u16 = 30000;
/// Nombre de lignes de la sortie d'erreur gardées pour le voyant.
const LIGNES_ERREUR: usize = 20;
/// Pas de fenêtre de console pour le processus Python (CREATE_NO_WINDOW).
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Clone, Debug)]
pub struct ConfigServeur {
    pub python: String,
    pub script: PathBuf,
    pub port: u16,
    pub donnees: Option<PathBuf>,
}

fn local(port: u16) -> SocketAddr {
    SocketAddr::from(([127, 0, 0, 1], port))
}

pub struct SondeHttp {
    pub port: u16,
}

impl Sonde for SondeHttp {
    fn sonder(&self) -> Sondage {
        let Ok(mut c) = TcpStream::connect_timeout(&local(self.port), Duration::from_secs(1)) else {
            return Sondage::Rien;
        };
        let _ = c.set_read_timeout(Some(Duration::from_secs(1)));
        let _ = c.set_write_timeout(Some(Duration::from_secs(1)));
        if c.write_all(b"GET /sante HTTP/1.0\r\nHost: 127.0.0.1\r\n\r\n").is_err() {
            return Sondage::Autre;
        }
        let mut brut = Vec::new();
        let _ = c.read_to_end(&mut brut);
        let texte = String::from_utf8_lossy(&brut);
        // Pas de réponse HTTP complète (délai dépassé, connexion coupée) : on ne conclut rien.
        let Some((tete, corps)) = texte.split_once("\r\n\r\n") else {
            return Sondage::Incertain;
        };
        if !tete.starts_with("HTTP/") {
            return Sondage::Incertain;
        }
        let statut_ok = tete.lines().next().is_some_and(|l| l.split_whitespace().nth(1) == Some("200"));
        let est_control_room = serde_json::from_str::<serde_json::Value>(corps)
            .is_ok_and(|v| v.get("serveur").and_then(|s| s.as_str()) == Some("control-room"));
        if statut_ok && est_control_room { Sondage::ControlRoom } else { Sondage::Autre }
    }
}

/// Échec d'une demande de diffusion.
#[derive(Debug, Clone, PartialEq)]
pub enum ErreurDiffusion {
    /// Pas de connexion ou pas de réponse HTTP complète.
    Eteint,
    /// Le serveur a répondu sans accepter ; message du serveur (`erreur`) ou statut.
    Refus(String),
}

/// `POST /diffusion {"quoi":"image","image":…}` au serveur local, sur le même port que la sonde.
pub fn poster_diffusion(port: u16, image: &str) -> Result<(), ErreurDiffusion> {
    let corps = serde_json::json!({ "quoi": "image", "image": image }).to_string();
    let Ok(mut c) = TcpStream::connect_timeout(&local(port), Duration::from_secs(1)) else {
        return Err(ErreurDiffusion::Eteint);
    };
    let _ = c.set_read_timeout(Some(Duration::from_secs(3)));
    let _ = c.set_write_timeout(Some(Duration::from_secs(3)));
    let requete = format!(
        "POST /diffusion HTTP/1.0\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: {}\r\n\r\n{corps}",
        corps.len()
    );
    if c.write_all(requete.as_bytes()).is_err() {
        return Err(ErreurDiffusion::Eteint);
    }
    let mut brut = Vec::new();
    let _ = c.read_to_end(&mut brut);
    let texte = String::from_utf8_lossy(&brut);
    let Some((tete, reponse)) = texte.split_once("\r\n\r\n") else {
        return Err(ErreurDiffusion::Eteint);
    };
    let statut = tete.lines().next().filter(|l| l.starts_with("HTTP/")).and_then(|l| l.split_whitespace().nth(1));
    let Some(statut) = statut else {
        return Err(ErreurDiffusion::Eteint);
    };
    if statut.starts_with('2') {
        return Ok(());
    }
    let message = serde_json::from_str::<serde_json::Value>(reponse)
        .ok()
        .and_then(|v| v.get("erreur").and_then(|e| e.as_str()).map(String::from))
        .unwrap_or_else(|| format!("réponse {statut} du serveur"));
    Err(ErreurDiffusion::Refus(message))
}

/// Foundry est jugé en ligne si son port accepte une connexion TCP en 300 ms.
pub fn foundry_en_ligne() -> bool {
    TcpStream::connect_timeout(&local(PORT_FOUNDRY), Duration::from_millis(300)).is_ok()
}

struct ProcessusPython {
    enfant: Child,
    erreurs: Arc<Mutex<VecDeque<String>>>,
    lecteur: Option<JoinHandle<()>>,
}

impl Processus for ProcessusPython {
    fn fini(&mut self) -> Option<i32> {
        let code = match self.enfant.try_wait() {
            Ok(Some(statut)) => statut.code().unwrap_or(-1),
            Ok(None) => return None,
            Err(_) => -1,
        };
        // Le processus est fini : on attend la fin de la lecture de sa sortie d'erreur pour ne rien perdre.
        if let Some(l) = self.lecteur.take() {
            let _ = l.join();
        }
        Some(code)
    }

    fn tuer(&mut self) {
        let _ = self.enfant.kill();
        let _ = self.enfant.wait();
    }

    fn erreurs(&self) -> String {
        self.erreurs.lock().map(|e| e.iter().cloned().collect::<Vec<_>>().join("\n")).unwrap_or_default()
    }
}

pub struct LanceurPython {
    pub config: ConfigServeur,
}

impl Lanceur for LanceurPython {
    fn lancer(&self) -> Result<Box<dyn Processus>, ErreurLancement> {
        let c = &self.config;
        let mut cmd = Command::new(&c.python);
        cmd.arg(&c.script).args(["http", "--port", &c.port.to_string()]);
        if let Some(d) = &c.donnees {
            cmd.arg("--donnees").arg(d);
        }
        cmd.env("PYTHONUTF8", "1").stdin(Stdio::null()).stdout(Stdio::null()).stderr(Stdio::piped());
        #[cfg(windows)]
        {
            use std::os::windows::process::CommandExt;
            cmd.creation_flags(CREATE_NO_WINDOW);
        }
        let mut enfant = cmd.spawn().map_err(|e| match e.kind() {
            std::io::ErrorKind::NotFound => ErreurLancement::PythonIntrouvable,
            _ => ErreurLancement::Autre(format!("Lancement impossible : {e}")),
        })?;
        let erreurs = Arc::new(Mutex::new(VecDeque::new()));
        let lecteur = enfant.stderr.take().map(|sortie| {
            let erreurs = erreurs.clone();
            std::thread::spawn(move || {
                for ligne in BufReader::new(sortie).lines().map_while(Result::ok) {
                    if let Ok(mut e) = erreurs.lock() {
                        if e.len() == LIGNES_ERREUR {
                            e.pop_front();
                        }
                        e.push_back(ligne);
                    }
                }
            })
        });
        Ok(Box::new(ProcessusPython { enfant, erreurs, lecteur }))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::net::TcpListener;

    /// Faux serveur : une seule requête, une réponse fixe ; renvoie le port et la requête reçue.
    fn faux_serveur(reponse: &'static str) -> (u16, JoinHandle<String>) {
        let l = TcpListener::bind("127.0.0.1:0").unwrap();
        let port = l.local_addr().unwrap().port();
        let fil = std::thread::spawn(move || {
            let (mut c, _) = l.accept().unwrap();
            let mut lu = Vec::new();
            let mut tampon = [0u8; 4096];
            // Lit jusqu'à la fin du corps annoncé.
            loop {
                let n = c.read(&mut tampon).unwrap();
                lu.extend_from_slice(&tampon[..n]);
                let texte = String::from_utf8_lossy(&lu).to_string();
                if let Some((tete, corps)) = texte.split_once("\r\n\r\n") {
                    let taille: usize = tete
                        .lines()
                        .find_map(|l| l.to_ascii_lowercase().strip_prefix("content-length:").map(|v| v.trim().parse().unwrap()))
                        .unwrap_or(0);
                    if corps.len() >= taille {
                        break;
                    }
                }
                if n == 0 {
                    break;
                }
            }
            c.write_all(reponse.as_bytes()).unwrap();
            String::from_utf8_lossy(&lu).to_string()
        });
        (port, fil)
    }

    #[test]
    fn diffusion_acceptee() {
        let (port, fil) = faux_serveur("HTTP/1.0 201 Created\r\nContent-Type: application/json\r\n\r\n{\"seq\": 1}");
        let r = poster_diffusion(port, "campaign-console/portraits/0123456789abcdef.jpg");
        assert_eq!(r, Ok(()));
        let requete = fil.join().unwrap();
        assert!(requete.starts_with("POST /diffusion HTTP/1."), "{requete}");
        assert!(!requete.to_ascii_lowercase().contains("origin:"));
        let corps: serde_json::Value = serde_json::from_str(requete.split_once("\r\n\r\n").unwrap().1).unwrap();
        assert_eq!(corps, serde_json::json!({"quoi": "image", "image": "campaign-console/portraits/0123456789abcdef.jpg"}));
    }

    #[test]
    fn diffusion_refusee() {
        let (port, fil) = faux_serveur("HTTP/1.0 400 Bad Request\r\n\r\n{\"erreur\": \"image : chemin attendu\"}");
        let r = poster_diffusion(port, "x.jpg");
        assert_eq!(r, Err(ErreurDiffusion::Refus("image : chemin attendu".into())));
        fil.join().unwrap();
    }

    #[test]
    fn diffusion_serveur_eteint() {
        let port = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        assert_eq!(poster_diffusion(port, "x.jpg"), Err(ErreurDiffusion::Eteint));
    }
}
