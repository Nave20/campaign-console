pub mod gardien;
pub mod serveur;
mod vault;

use gardien::{EtatServeur, Gardien};
use serde::Serialize;
use serveur::{ConfigServeur, ErreurDiffusion, LanceurPython, SondeHttp, PORT_SERVEUR};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, PoisonError};
use vault::{Index, NoteComplete, Reglages, Resultat};
use std::time::{Duration, Instant};
use tauri::path::BaseDirectory;
use tauri::{AppHandle, Emitter, Manager, RunEvent, State};

/// Intervalle entre deux « tics » du gardien.
const INTERVALLE: Duration = Duration::from_secs(2);
/// Nombre maximal de résultats d'une recherche dans la vault.
const MAX_RESULTATS: usize = 40;

struct Partage {
    gardien: Mutex<Gardien<SondeHttp, LanceurPython>>,
    etat: Mutex<EtatServeur>,
    arret: AtomicBool,
    /// Port du serveur local, le même que celui du gardien.
    port: u16,
}

/// Index de la vault, partagé entre les commandes.
type IndexPartage = Arc<Mutex<Index>>;

/// Exécute `f` sur l'index hors du fil de l'interface ; le verrou ne dure que le temps de `f`.
async fn avec_index<T: Send + 'static>(
    index: &IndexPartage,
    f: impl FnOnce(&mut Index) -> T + Send + 'static,
) -> Result<T, String> {
    let index = index.clone();
    tauri::async_runtime::spawn_blocking(move || f(&mut index.lock().unwrap_or_else(PoisonError::into_inner)))
        .await
        .map_err(|e| format!("Erreur interne du lecteur de vault : {e}"))
}

#[derive(Serialize)]
struct Rafraichi {
    notes: usize,
}

#[tauri::command]
async fn vault_rafraichir(v: State<'_, IndexPartage>) -> Result<Rafraichi, String> {
    let notes = avec_index(&v, |i| i.rafraichir()).await?;
    Ok(Rafraichi { notes })
}

#[tauri::command]
async fn vault_chercher(requete: String, v: State<'_, IndexPartage>) -> Result<Vec<Resultat>, String> {
    avec_index(&v, move |i| i.chercher(&requete, MAX_RESULTATS)).await
}

#[tauri::command]
async fn vault_note(chemin: String, v: State<'_, IndexPartage>) -> Result<NoteComplete, String> {
    avec_index(&v, move |i| i.note(&chemin)).await?
}

/// Copie le portrait de la note dans Foundry puis demande sa diffusion aux joueurs.
#[tauri::command]
async fn vault_montrer(chemin: String, v: State<'_, IndexPartage>, p: State<'_, Arc<Partage>>) -> Result<(), String> {
    // Verrou court : seulement la résolution du portrait.
    let (image, data) =
        avec_index(&v, move |i| i.portrait_a_copier(&chemin).map(|img| (img, i.reglages().foundry_data.clone())))
            .await??;
    let port = p.port;
    tauri::async_runtime::spawn_blocking(move || {
        let relatif = vault::foundry::copier_vers_foundry(&image, &data)?;
        serveur::poster_diffusion(port, &relatif).map_err(|e| match e {
            ErreurDiffusion::Eteint => "Serveur éteint : image copiée mais pas montrée.".to_string(),
            ErreurDiffusion::Refus(m) => format!("Le serveur a refusé l'image : {m}"),
        })
    })
    .await
    .map_err(|e| format!("Erreur interne du lecteur de vault : {e}"))?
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
            // Vault : réglages locaux (absents : valeurs par défaut) ; l'index se remplit au
            // premier `vault_rafraichir`, jamais sur le fil principal.
            let fichier = app.path().app_config_dir().map(|d| d.join("vault.json")).unwrap_or_default();
            let reglages = Reglages::charger(&fichier);
            // Portail d'images : les seuls dossiers d'images configurés, rien d'autre.
            let portail = app.asset_protocol_scope();
            for dossier in reglages.dossiers_images.iter().filter(|d| d.is_dir()) {
                let _ = portail.allow_directory(dossier, true);
            }
            app.manage::<IndexPartage>(Arc::new(Mutex::new(Index::new(&reglages))));

            let port = PORT_SERVEUR;
            let script = app.path().resolve("server/control_room_server.py", BaseDirectory::Resource)?;
            let config = ConfigServeur {
                python: std::env::var("CAMPAIGN_CONSOLE_PYTHON").unwrap_or_else(|_| "python".into()),
                script,
                port,
                donnees: None,
            };
            let partage = Arc::new(Partage {
                gardien: Mutex::new(Gardien::new(SondeHttp { port }, LanceurPython { config })),
                etat: Mutex::new(EtatServeur::Demarrage),
                arret: AtomicBool::new(false),
                port,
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
        .invoke_handler(tauri::generate_handler![
            etat_serveur,
            relancer_serveur,
            etat_foundry,
            vault_rafraichir,
            vault_chercher,
            vault_note,
            vault_montrer
        ])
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
