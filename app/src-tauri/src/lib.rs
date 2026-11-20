pub mod gardien;
pub mod serveur;
#[allow(dead_code)]
mod vault;

use gardien::{EtatServeur, Gardien};
use serveur::{ConfigServeur, LanceurPython, SondeHttp, PORT_SERVEUR};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
use tauri::path::BaseDirectory;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State};

/// Intervalle entre deux « tics » du gardien.
const INTERVALLE: Duration = Duration::from_secs(2);

struct Partage {
    gardien: Mutex<Gardien<SondeHttp, LanceurPython>>,
    etat: Mutex<EtatServeur>,
    arret: AtomicBool,
}

impl Partage {
    /// Un tic du gardien ; prévient l'interface si l'état change.
    fn tic(&self, app: &AppHandle) -> EtatServeur {
        let mut g = self.gardien.lock().unwrap();
        if self.arret.load(Ordering::SeqCst) {
            return self.etat.lock().unwrap().clone();
        }
        let nouveau = g.tic(Instant::now());
        let mut etat = self.etat.lock().unwrap();
        if *etat != nouveau {
            *etat = nouveau.clone();
            let _ = app.emit("etat-serveur", &nouveau);
        }
        nouveau
    }
}

#[tauri::command]
async fn etat_serveur(p: State<'_, Arc<Partage>>) -> Result<EtatServeur, ()> {
    Ok(p.etat.lock().unwrap().clone())
}

#[tauri::command]
async fn relancer_serveur(app: AppHandle, p: State<'_, Arc<Partage>>) -> Result<EtatServeur, ()> {
    p.gardien.lock().unwrap().relancer();
    Ok(p.tic(&app))
}

#[tauri::command]
async fn etat_foundry() -> Result<bool, ()> {
    Ok(serveur::foundry_en_ligne())
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let script = app.path().resolve("server/control_room_server.py", BaseDirectory::Resource)?;
            let config = ConfigServeur {
                python: std::env::var("CAMPAIGN_CONSOLE_PYTHON").unwrap_or_else(|_| "python".into()),
                script,
                port: PORT_SERVEUR,
                donnees: None,
            };
            let partage = Arc::new(Partage {
                gardien: Mutex::new(Gardien::new(SondeHttp { port: PORT_SERVEUR }, LanceurPython { config })),
                etat: Mutex::new(EtatServeur::Demarrage),
                arret: AtomicBool::new(false),
            });
            app.manage(partage.clone());
            let poignee = app.handle().clone();
            std::thread::spawn(move || {
                while !partage.arret.load(Ordering::SeqCst) {
                    partage.tic(&poignee);
                    std::thread::sleep(INTERVALLE);
                }
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![etat_serveur, relancer_serveur, etat_foundry])
        .build(tauri::generate_context!())
        .expect("erreur au lancement de Campaign Console")
        .run(|app, evenement| {
            if let RunEvent::Exit = evenement {
                let p = app.state::<Arc<Partage>>();
                p.arret.store(true, Ordering::SeqCst);
                p.gardien.lock().unwrap().arreter();
            }
        });
}
