//! Lance le vrai serveur Python du dépôt sur un port libre, avec un fichier de données temporaire.
use campaign_console_lib::gardien::{ErreurLancement, Lanceur, Sondage, Sonde};
use campaign_console_lib::serveur::{poster_diffusion, ConfigServeur, ErreurDiffusion, LanceurPython, SondeHttp};
use std::io::{Read, Write};
use std::net::TcpListener;
use std::path::PathBuf;
use std::time::{Duration, Instant};

fn port_libre() -> u16 {
    TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port()
}

fn dossier_temp(nom: &str) -> PathBuf {
    let d = std::env::temp_dir().join(format!("cc-test-{}-{nom}", std::process::id()));
    let _ = std::fs::remove_dir_all(&d);
    std::fs::create_dir_all(&d).unwrap();
    d
}

fn config(port: u16, donnees: PathBuf) -> ConfigServeur {
    ConfigServeur {
        python: std::env::var("CAMPAIGN_CONSOLE_PYTHON").unwrap_or_else(|_| "python".into()),
        script: PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../../server/control_room_server.py"),
        port,
        donnees: Some(donnees),
    }
}

#[test]
fn lance_et_repond() {
    let port = port_libre();
    let l = LanceurPython { config: config(port, dossier_temp("lance").join("data.json")) };
    let mut p = l.lancer().expect("lancement");
    let sonde = SondeHttp { port };
    let limite = Instant::now() + Duration::from_secs(10);
    while sonde.sonder() != Sondage::ControlRoom {
        assert!(Instant::now() < limite, "pas de réponse en 10 s : {}", p.erreurs());
        std::thread::sleep(Duration::from_millis(200));
    }
    p.tuer();
    assert!(p.fini().is_some());
}

#[test]
fn python_absent() {
    let mut c = config(port_libre(), dossier_temp("absent").join("data.json"));
    c.python = "python-introuvable-xyz".into();
    assert!(matches!(LanceurPython { config: c }.lancer(), Err(ErreurLancement::PythonIntrouvable)));
}

#[test]
fn port_pris_par_autre() {
    let ecoute = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = ecoute.local_addr().unwrap().port();
    std::thread::spawn(move || {
        if let Ok((mut c, _)) = ecoute.accept() {
            let mut tampon = [0u8; 512];
            let _ = c.read(&mut tampon);
            let _ = c.write_all(b"HTTP/1.0 200 OK\r\nContent-Type: application/json\r\n\r\n{}");
        }
    });
    assert_eq!(SondeHttp { port }.sonder(), Sondage::Autre);
}

#[test]
fn personne() {
    assert_eq!(SondeHttp { port: port_libre() }.sonder(), Sondage::Rien);
}

#[test]
fn fichier_illisible() {
    let d = dossier_temp("illisible").join("data.json");
    std::fs::write(&d, "{").unwrap();
    let mut p = LanceurPython { config: config(port_libre(), d) }.lancer().expect("lancement");
    let limite = Instant::now() + Duration::from_secs(10);
    let code = loop {
        if let Some(c) = p.fini() {
            break c;
        }
        assert!(Instant::now() < limite, "toujours vivant");
        std::thread::sleep(Duration::from_millis(100));
    };
    assert_eq!(code, 2);
    assert!(p.erreurs().contains("illisible"), "{}", p.erreurs());
}

#[test]
fn ecoute_muette_incertaine() {
    let ecoute = TcpListener::bind("127.0.0.1:0").unwrap();
    let port = ecoute.local_addr().unwrap().port();
    std::thread::spawn(move || {
        if let Ok((c, _)) = ecoute.accept() {
            std::thread::sleep(Duration::from_secs(3));
            drop(c);
        }
    });
    assert_eq!(SondeHttp { port }.sonder(), Sondage::Incertain);
}

#[test]
fn diffusion_au_vrai_serveur() {
    let port = port_libre();
    let l = LanceurPython { config: config(port, dossier_temp("diffusion").join("data.json")) };
    let mut p = l.lancer().expect("lancement");
    let sonde = SondeHttp { port };
    let limite = Instant::now() + Duration::from_secs(10);
    while sonde.sonder() != Sondage::ControlRoom {
        assert!(Instant::now() < limite, "pas de réponse en 10 s : {}", p.erreurs());
        std::thread::sleep(Duration::from_millis(200));
    }
    let ok = poster_diffusion(port, "campaign-console/portraits/0123456789abcdef.jpg");
    let refus = poster_diffusion(port, "../secret.jpg");
    p.tuer();
    assert_eq!(ok, Ok(()));
    assert!(matches!(refus, Err(ErreurDiffusion::Refus(m)) if m.contains("image")));
    assert_eq!(poster_diffusion(port_libre(), "x.jpg"), Err(ErreurDiffusion::Eteint));
}
