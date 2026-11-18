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
