//! Gardien du serveur control-room : décide, à chaque « tic », s'il faut lancer, attendre, relancer ou abandonner.
//!
//! Logique pure : la sonde (`/sante`) et le lanceur (processus Python) sont des traits, et le temps est passé en
//! paramètre. Le branchement réel est dans `serveur.rs`.

use serde::Serialize;
use std::collections::VecDeque;
use std::time::{Duration, Instant};

/// Réponse de `GET /sante` sur le port du serveur.
#[derive(Clone, Copy, PartialEq, Debug)]
pub enum Sondage {
    /// Le serveur control-room répond.
    ControlRoom,
    /// Quelque chose d'autre répond sur ce port.
    Autre,
    /// Personne ne répond.
    Rien,
    /// Une connexion s'ouvre mais aucune réponse HTTP complète n'arrive à temps (serveur lent, machine chargée).
    Incertain,
}

pub trait Sonde {
    fn sonder(&self) -> Sondage;
}

pub trait Processus: Send {
    /// Code de sortie si le processus est fini (-1 s'il n'en a pas), sinon None.
    fn fini(&mut self) -> Option<i32>;
    fn tuer(&mut self);
    /// Dernières lignes écrites sur la sortie d'erreur.
    fn erreurs(&self) -> String;
}

#[derive(Debug, PartialEq)]
pub enum ErreurLancement {
    PythonIntrouvable,
    Autre(String),
}

pub trait Lanceur {
    fn lancer(&self) -> Result<Box<dyn Processus>, ErreurLancement>;
}

#[derive(Serialize, Clone, PartialEq, Debug)]
#[serde(tag = "etat", rename_all = "snake_case")]
pub enum EtatServeur {
    Demarrage,
    EnLigne { lance_par_nous: bool },
    PortOccupe,
    PythonIntrouvable,
    DonneesIllisibles { message: String },
    EnPanne { message: String },
}

/// Au plus `MAX_LANCEMENTS` lancements par fenêtre glissante de `FENETRE`.
pub const MAX_LANCEMENTS: usize = 3;
pub const FENETRE: Duration = Duration::from_secs(60);
/// Délai accordé à un processus vivant pour répondre à `/sante`.
pub const DELAI_REPONSE: Duration = Duration::from_secs(10);
/// Sondes incertaines d'affilée tolérées avant de conclure qu'autre chose occupe le port.
pub const SONDES_INCERTAINES_MAX: u32 = 5;
/// Code de sortie du serveur quand le fichier de données est illisible.
pub const CODE_DONNEES_ILLISIBLES: i32 = 2;

pub struct Gardien<S: Sonde, L: Lanceur> {
    sonde: S,
    lanceur: L,
    processus: Option<Box<dyn Processus>>,
    lance_a: Option<Instant>,
    lancements: VecDeque<Instant>,
    dernieres_erreurs: String,
    /// État dont seul `relancer()` fait sortir.
    collant: Option<EtatServeur>,
    /// Dernier état rendu, gardé tant que la sonde est incertaine.
    dernier: EtatServeur,
    incertains: u32,
}

impl<S: Sonde, L: Lanceur> Gardien<S, L> {
    pub fn new(sonde: S, lanceur: L) -> Self {
        Gardien {
            sonde,
            lanceur,
            processus: None,
            lance_a: None,
            lancements: VecDeque::new(),
            dernieres_erreurs: String::new(),
            collant: None,
            dernier: EtatServeur::Demarrage,
            incertains: 0,
        }
    }

    pub fn tic(&mut self, maintenant: Instant) -> EtatServeur {
        let e = self.tic_interne(maintenant);
        self.dernier = e.clone();
        e
    }

    fn tic_interne(&mut self, maintenant: Instant) -> EtatServeur {
        if let Some(e) = &self.collant {
            return e.clone();
        }
        // 1. Notre processus s'est-il arrêté ?
        if let Some(p) = self.processus.as_mut() {
            if let Some(code) = p.fini() {
                self.dernieres_erreurs = p.erreurs();
                self.processus = None;
                if code == CODE_DONNEES_ILLISIBLES {
                    let message = if self.dernieres_erreurs.trim().is_empty() {
                        "Données illisibles : voir le dossier sauvegardes".to_string()
                    } else {
                        self.dernieres_erreurs.trim().to_string()
                    };
                    return self.coller(EtatServeur::DonneesIllisibles { message });
                }
            }
        }
        let mut sondage = self.sonde.sonder();
        if sondage == Sondage::Incertain {
            // Une sonde lente ne prouve rien : on garde l'état, sans tuer ni lancer, quelques tics durant.
            self.incertains += 1;
            if self.incertains < SONDES_INCERTAINES_MAX {
                return self.dernier.clone();
            }
            sondage = Sondage::Autre;
        } else {
            self.incertains = 0;
        }
        match sondage {
            Sondage::Incertain => unreachable!(),
            Sondage::ControlRoom => EtatServeur::EnLigne { lance_par_nous: self.processus.is_some() },
            Sondage::Autre => {
                self.tuer_le_notre();
                EtatServeur::PortOccupe
            }
            Sondage::Rien => {
                if self.processus.is_some() {
                    let depuis = self.lance_a.map_or(Duration::ZERO, |t| maintenant.saturating_duration_since(t));
                    if depuis >= DELAI_REPONSE {
                        self.tuer_le_notre();
                        return EtatServeur::EnPanne { message: "Le serveur ne répond pas".to_string() };
                    }
                    return EtatServeur::Demarrage;
                }
                self.lancer(maintenant)
            }
        }
    }

    fn lancer(&mut self, maintenant: Instant) -> EtatServeur {
        while let Some(&t) = self.lancements.front() {
            if maintenant.saturating_duration_since(t) >= FENETRE {
                self.lancements.pop_front();
            } else {
                break;
            }
        }
        if self.lancements.len() >= MAX_LANCEMENTS {
            let message = format!("Le serveur s'arrête sans cesse : {}", self.dernieres_erreurs.trim());
            return self.coller(EtatServeur::EnPanne { message });
        }
        self.lancements.push_back(maintenant);
        match self.lanceur.lancer() {
            Ok(p) => {
                self.processus = Some(p);
                self.lance_a = Some(maintenant);
                EtatServeur::Demarrage
            }
            Err(ErreurLancement::PythonIntrouvable) => self.coller(EtatServeur::PythonIntrouvable),
            Err(ErreurLancement::Autre(m)) => {
                self.dernieres_erreurs = m.clone();
                EtatServeur::EnPanne { message: m }
            }
        }
    }

    fn coller(&mut self, e: EtatServeur) -> EtatServeur {
        self.collant = Some(e.clone());
        e
    }

    fn tuer_le_notre(&mut self) {
        if let Some(mut p) = self.processus.take() {
            p.tuer();
        }
    }

    /// Quitte un état collant (panne, données illisibles, Python introuvable) et repart de zéro.
    pub fn relancer(&mut self) {
        self.collant = None;
        self.lancements.clear();
    }

    /// Arrête le serveur seulement si c'est le gardien qui l'a lancé.
    pub fn arreter(&mut self) {
        self.tuer_le_notre();
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;
    use std::sync::{Arc, Mutex};

    struct SondeFausse(RefCell<VecDeque<Sondage>>, RefCell<Sondage>);
    impl SondeFausse {
        fn new(v: &[Sondage]) -> Self {
            SondeFausse(RefCell::new(v.iter().copied().collect()), RefCell::new(*v.last().unwrap()))
        }
    }
    impl Sonde for SondeFausse {
        fn sonder(&self) -> Sondage {
            let s = self.0.borrow_mut().pop_front().unwrap_or(*self.1.borrow());
            *self.1.borrow_mut() = s;
            s
        }
    }

    #[derive(Default)]
    struct EtatProc {
        code: Option<i32>,
        tue: bool,
        erreurs: String,
    }
    struct ProcessusFaux(Arc<Mutex<EtatProc>>);
    impl Processus for ProcessusFaux {
        fn fini(&mut self) -> Option<i32> {
            let e = self.0.lock().unwrap();
            if e.tue { Some(1) } else { e.code }
        }
        fn tuer(&mut self) {
            self.0.lock().unwrap().tue = true;
        }
        fn erreurs(&self) -> String {
            self.0.lock().unwrap().erreurs.clone()
        }
    }

    /// Chaque processus lancé finit aussitôt avec `code` (None : reste vivant).
    struct LanceurFaux {
        lances: Arc<Mutex<Vec<Arc<Mutex<EtatProc>>>>>,
        code: Option<i32>,
        erreurs: String,
        python_absent: bool,
    }
    impl LanceurFaux {
        fn new(code: Option<i32>) -> Self {
            LanceurFaux { lances: Default::default(), code, erreurs: String::new(), python_absent: false }
        }
    }
    impl Lanceur for LanceurFaux {
        fn lancer(&self) -> Result<Box<dyn Processus>, ErreurLancement> {
            if self.python_absent {
                self.lances.lock().unwrap().push(Default::default());
                return Err(ErreurLancement::PythonIntrouvable);
            }
            let e = Arc::new(Mutex::new(EtatProc { code: self.code, tue: false, erreurs: self.erreurs.clone() }));
            self.lances.lock().unwrap().push(e.clone());
            Ok(Box::new(ProcessusFaux(e)))
        }
    }

    fn s(n: u64) -> Duration {
        Duration::from_millis(n)
    }

    #[test]
    fn deja_lance_pas_de_second() {
        let l = LanceurFaux::new(None);
        let lances = l.lances.clone();
        let mut g = Gardien::new(SondeFausse::new(&[Sondage::ControlRoom]), l);
        assert_eq!(g.tic(Instant::now()), EtatServeur::EnLigne { lance_par_nous: false });
        g.arreter();
        assert_eq!(lances.lock().unwrap().len(), 0);
    }

    #[test]
    fn lance_si_absent_puis_en_ligne() {
        let l = LanceurFaux::new(None);
        let lances = l.lances.clone();
        let mut g = Gardien::new(SondeFausse::new(&[Sondage::Rien, Sondage::ControlRoom]), l);
        let t = Instant::now();
        assert_eq!(g.tic(t), EtatServeur::Demarrage);
        assert_eq!(g.tic(t + s(2000)), EtatServeur::EnLigne { lance_par_nous: true });
        assert_eq!(lances.lock().unwrap().len(), 1);
        g.arreter();
        assert!(lances.lock().unwrap()[0].lock().unwrap().tue);
    }

    #[test]
    fn port_occupe() {
        let l = LanceurFaux::new(None);
        let lances = l.lances.clone();
        let mut g = Gardien::new(SondeFausse::new(&[Sondage::Autre]), l);
        let t = Instant::now();
        for i in 0..5 {
            assert_eq!(g.tic(t + s(i * 2000)), EtatServeur::PortOccupe);
        }
        assert_eq!(lances.lock().unwrap().len(), 0);
    }

    #[test]
    fn donnees_illisibles_collant() {
        let mut l = LanceurFaux::new(Some(2));
        l.erreurs = "Fichier de données illisible : JSON invalide".into();
        let lances = l.lances.clone();
        let mut g = Gardien::new(SondeFausse::new(&[Sondage::Rien]), l);
        let t = Instant::now();
        assert_eq!(g.tic(t), EtatServeur::Demarrage);
        let e = g.tic(t + s(2000));
        match &e {
            EtatServeur::DonneesIllisibles { message } => assert!(message.contains("illisible")),
            autre => panic!("{autre:?}"),
        }
        for i in 2..7 {
            assert_eq!(g.tic(t + s(i * 2000)), e);
        }
        assert_eq!(lances.lock().unwrap().len(), 1);
        g.relancer();
        g.tic(t + s(20_000));
        assert_eq!(lances.lock().unwrap().len(), 2);
    }

    #[test]
    fn relance_apres_plantage() {
        let l = LanceurFaux::new(Some(1));
        let lances = l.lances.clone();
        let mut g = Gardien::new(SondeFausse::new(&[Sondage::Rien]), l);
        let t = Instant::now();
        g.tic(t);
        assert_eq!(g.tic(t + s(2000)), EtatServeur::Demarrage);
        assert_eq!(lances.lock().unwrap().len(), 2);
    }

    #[test]
    fn limite_trois_par_minute() {
        let l = LanceurFaux::new(Some(1));
        let lances = l.lances.clone();
        let mut g = Gardien::new(SondeFausse::new(&[Sondage::Rien]), l);
        let t = Instant::now();
        let mut dernier = EtatServeur::Demarrage;
        for i in 0..8 {
            dernier = g.tic(t + s(i * 4000));
        }
        assert!(matches!(dernier, EtatServeur::EnPanne { .. }), "{dernier:?}");
        assert_eq!(lances.lock().unwrap().len(), 3);
        assert!(matches!(g.tic(t + s(61_000)), EtatServeur::EnPanne { .. }));
        assert_eq!(lances.lock().unwrap().len(), 3);
    }

    #[test]
    fn muet_dix_secondes() {
        let l = LanceurFaux::new(None);
        let lances = l.lances.clone();
        let mut g = Gardien::new(SondeFausse::new(&[Sondage::Rien]), l);
        let t = Instant::now();
        assert_eq!(g.tic(t), EtatServeur::Demarrage);
        assert_eq!(g.tic(t + s(9_900)), EtatServeur::Demarrage);
        assert!(matches!(g.tic(t + s(10_100)), EtatServeur::EnPanne { .. }));
        assert!(lances.lock().unwrap()[0].lock().unwrap().tue);
    }

    #[test]
    fn python_introuvable() {
        let mut l = LanceurFaux::new(None);
        l.python_absent = true;
        let lances = l.lances.clone();
        let mut g = Gardien::new(SondeFausse::new(&[Sondage::Rien]), l);
        let t = Instant::now();
        assert_eq!(g.tic(t), EtatServeur::PythonIntrouvable);
        for i in 1..5 {
            assert_eq!(g.tic(t + s(i * 2000)), EtatServeur::PythonIntrouvable);
        }
        assert_eq!(lances.lock().unwrap().len(), 1);
    }

    #[test]
    fn port_occupe_tue_le_notre() {
        let l = LanceurFaux::new(None);
        let lances = l.lances.clone();
        let mut g = Gardien::new(SondeFausse::new(&[Sondage::Rien, Sondage::Autre]), l);
        let t = Instant::now();
        g.tic(t);
        assert_eq!(g.tic(t + s(2000)), EtatServeur::PortOccupe);
        assert!(lances.lock().unwrap()[0].lock().unwrap().tue);
    }

    #[test]
    fn sonde_incertaine_garde_l_etat() {
        let l = LanceurFaux::new(None);
        let lances = l.lances.clone();
        let mut g = Gardien::new(
            SondeFausse::new(&[Sondage::Rien, Sondage::ControlRoom, Sondage::Incertain, Sondage::Incertain, Sondage::ControlRoom]),
            l,
        );
        let t = Instant::now();
        g.tic(t);
        assert_eq!(g.tic(t + s(2000)), EtatServeur::EnLigne { lance_par_nous: true });
        assert_eq!(g.tic(t + s(4000)), EtatServeur::EnLigne { lance_par_nous: true });
        assert_eq!(g.tic(t + s(6000)), EtatServeur::EnLigne { lance_par_nous: true });
        assert!(!lances.lock().unwrap()[0].lock().unwrap().tue);
        assert_eq!(g.tic(t + s(8000)), EtatServeur::EnLigne { lance_par_nous: true });
        assert_eq!(lances.lock().unwrap().len(), 1);
    }

    #[test]
    fn sonde_incertaine_prolongee_port_occupe() {
        let l = LanceurFaux::new(None);
        let lances = l.lances.clone();
        let mut g = Gardien::new(SondeFausse::new(&[Sondage::Incertain]), l);
        let t = Instant::now();
        let mut e = EtatServeur::Demarrage;
        for i in 0..SONDES_INCERTAINES_MAX as u64 {
            e = g.tic(t + s(i * 2000));
        }
        assert_eq!(e, EtatServeur::PortOccupe);
        assert_eq!(lances.lock().unwrap().len(), 0);
    }

    #[test]
    fn serialisation() {
        let j = serde_json::to_string(&EtatServeur::EnLigne { lance_par_nous: true }).unwrap();
        assert_eq!(j, r#"{"etat":"en_ligne","lance_par_nous":true}"#);
    }
}
