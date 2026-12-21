//! « Signaler un problème » : deux textes, selon qui les lira.
//!
//! - `public` : corps d'une issue GitHub, lisible par tout le monde. Il ne reprend que des valeurs
//!   connues de Ludex : versions, nom et état des launchers, nombre de jeux, module des erreurs du
//!   journal. Jamais un chemin, un titre de jeu ni le texte d'une erreur (il peut contenir les deux) :
//!   rien n'est filtré après coup, ces valeurs ne sont pas lues.
//! - `message` : à envoyer en privé, sans compte GitHub. Rapport complet du Diagnostic, anonymisé,
//!   avec la fin du journal.
//!
//! Le front n'envoie ni texte ni adresse : `open_problem_report` ouvre le dernier texte public montré
//! par `problem_report`, sur le dépôt de `settings::REPOSITORY`.

use crate::diagnostic::{Diagnostic, SourceState, collect, state_text};
use crate::gog_online::api::encode;
use crate::settings::REPOSITORY;
use crate::{blocking, lock};
use serde::Serialize;
use std::sync::Mutex;
use tauri_plugin_opener::OpenerExt;

/// Longueur maximale de l'adresse ouverte : Windows coupe ou refuse au-delà de 2 083 caractères.
const MAX_URL: usize = 2000;

/// Dernier texte public montré : c'est lui qui part vers GitHub, à l'identique.
static SHOWN: Mutex<Option<String>> = Mutex::new(None);

#[derive(Clone, Debug, Serialize, PartialEq, Eq)]
pub struct ProblemReport {
    pub public: String,
    pub message: String,
}

/// Ce que l'utilisateur complète, en tête des deux textes.
fn questions() -> &'static str {
    tr_str!("Ce que je faisais :\n\nCe qui s'est passé :\n\n", "What I was doing:\n\nWhat happened:\n\n")
}

/// Erreur du journal réduite à ce qui vient du code de Ludex : niveau, module et, pour une panique,
/// fichier et ligne. `None` pour une ligne d'information ou illisible.
fn log_mark(line: &str) -> Option<String> {
    // « 2026-11-21 14:05:03 ERREUR [art] message » (`logfile::format_line`).
    let mut parts = line.splitn(5, ' ');
    let level = match parts.nth(2)? {
        "ERREUR" => tr_str!("erreur", "error"),
        "AVERTISSEMENT" => tr_str!("avertissement", "warning"),
        _ => return None,
    };
    let module = parts.next()?.strip_prefix('[')?.strip_suffix(']')?;
    if module.is_empty() || module.len() > 60 || !module.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | ':')) {
        return None;
    }
    let place = if module == "panique" { parts.next().and_then(panic_place) } else { None };
    Some(match place {
        Some(place) => format!("{level} {module} {place}"),
        None => format!("{level} {module}"),
    })
}

/// Fichier et ligne d'une panique (`logfile::panic_line`), sans le dossier où Ludex a été construit :
/// `C:\…\ureq-2.9.1\src\unit.rs:12` devient `ureq-2.9.1/src/unit.rs:12`.
fn panic_place(message: &str) -> Option<String> {
    let place = message.split_once("» (")?.1.split_once(") : ")?.0.replace('\\', "/");
    let (path, line) = place.rsplit_once(':')?;
    let parts: Vec<&str> = path.split('/').collect();
    let src = parts.iter().rposition(|p| *p == "src")?;
    let short = parts[src.saturating_sub(1)..].join("/");
    let safe = short.ends_with(".rs") && short.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.' | '/'));
    (safe && line.parse::<u32>().is_ok()).then(|| format!("{short}:{line}"))
}

/// Erreurs du journal, la plus récente d'abord, chacune une fois avec son nombre.
fn log_marks(lines: &[String]) -> Vec<String> {
    let mut marks: Vec<(String, usize)> = Vec::new();
    for mark in lines.iter().rev().filter_map(|l| log_mark(l)) {
        match marks.iter_mut().find(|(m, _)| *m == mark) {
            Some((_, n)) => *n += 1,
            None => marks.push((mark, 1)),
        }
    }
    marks.into_iter().map(|(m, n)| if n > 1 { format!("{m} ×{n}") } else { m }).collect()
}

/// Texte de l'issue publique, coupé (erreurs du journal les plus anciennes d'abord) pour que
/// l'adresse tienne dans `MAX_URL`.
fn public_text(d: &Diagnostic, log: &[String]) -> String {
    let colon = tr_str!(" : ", ": ");
    let mut head = vec![format!("Ludex {}", d.version), d.windows.clone()];
    if let Some(webview) = &d.webview {
        head.push(format!("WebView2 {webview}"));
    }
    let sources: Vec<String> = d
        .sources
        .iter()
        .filter(|s| !matches!(s.state, SourceState::Absent | SourceState::Unknown) && !(s.id == "manual" && s.state == SourceState::Empty))
        .map(|s| {
            // Le texte d'une erreur peut contenir un chemin : seulement le fait qu'il y en a une.
            let state = if s.state == SourceState::Error { tr!("erreur de lecture", "read error") } else { state_text(s) };
            format!("- {}{colon}{state}", s.label)
        })
        .collect();
    if sources.is_empty() {
        head.push(tr!("Aucun launcher lu", "No launcher read"));
    } else {
        head.push(String::new());
        head.push("Launchers".to_string());
        head.extend(sources);
    }
    let services: Vec<&str> = d
        .services
        .iter()
        .filter(|s| s.error_at.is_some_and(|at| s.last_ok.is_none_or(|ok| at >= ok)))
        .map(|s| s.label.as_str())
        .collect();
    if !services.is_empty() {
        head.push(String::new());
        head.push(tr!("Services en ligne en erreur : {}", "Online services with errors: {}", services.join(", ")));
    }
    let mut marks = log_marks(log);
    loop {
        let mut text = format!("{}{}", questions(), head.join("\n"));
        if !marks.is_empty() {
            let title = tr_str!("Journal, dernières erreurs", "Log, latest errors");
            text.push_str(&format!("\n\n{title}\n- {}", marks.join("\n- ")));
        }
        if marks.pop().is_none() || issue_url(&text).len() <= MAX_URL {
            return text;
        }
    }
}

fn issue_url(text: &str) -> String {
    // `encode` écrit un vrai « + » en %2B : ceux ajoutés ici ne sont que des espaces, plus courts.
    format!("{REPOSITORY}/issues/new?body={}", encode(text).replace("%20", "+"))
}

fn build(d: &Diagnostic, log: &[String]) -> ProblemReport {
    ProblemReport { public: public_text(d, log), message: format!("{}{}", questions(), d.report) }
}

/// Les deux textes de « Signaler un problème », d'après le dernier scan. Rien n'est envoyé.
#[tauri::command]
pub async fn problem_report(app: tauri::AppHandle) -> Result<ProblemReport, String> {
    blocking(move || {
        let (diag, log) = collect(&app)?;
        let report = build(&diag, &log);
        *lock(&SHOWN)? = Some(report.public.clone());
        Ok(report)
    })
    .await
}

/// Ouvre une nouvelle issue GitHub, remplie avec le texte public affiché. Sans argument.
#[tauri::command]
pub fn open_problem_report(app: tauri::AppHandle) -> Result<(), String> {
    let text = lock(&SHOWN)?.clone().ok_or_else(|| tr!("Rapport pas encore prêt.", "The report isn't ready yet."))?;
    app.opener()
        .open_url(issue_url(&text), None::<&str>)
        .map_err(|e| tr!("Impossible d'ouvrir le navigateur : {e}", "Can't open the browser: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::diagnostic::{Service, ServiceDiag, SourceDiag};
    use crate::i18n::{Lang, with};
    use crate::library::{Location, Skipped};

    fn source(id: &str, label: &str, state: SourceState, count: usize) -> SourceDiag {
        SourceDiag {
            id: id.into(),
            label: label.into(),
            state,
            count,
            error: (state == SourceState::Error).then(|| r"D:\Secret\manifest.json : accès refusé".to_string()),
            millis: Some(12),
            locations: vec![Location { label: "Dossier".into(), path: r"D:\Secret\Steam".into(), found: true }],
            skipped: vec![Skipped { title: "Titre Secret".into(), reason: r"D:\Secret introuvable".into() }],
            tools: vec!["Outil Secret".into()],
        }
    }

    fn service(id: Service, last_ok: Option<u64>, error_at: Option<u64>) -> ServiceDiag {
        ServiceDiag {
            id,
            label: id.label().into(),
            host: id.host().into(),
            busy: false,
            last_ok,
            last_error: error_at.map(|_| "https://exemple.test/Secret".into()),
            error_at,
        }
    }

    fn diag() -> Diagnostic {
        Diagnostic {
            version: "0.3.0".into(),
            windows: "Windows 11 Home 25H2 (build 26300.7171)".into(),
            webview: Some("131.0.2903.70".into()),
            data_dir: r"D:\Secret\com.ludex.app".into(),
            scanned_at: Some(1),
            created: 2,
            sources: vec![
                source("steam", "Steam", SourceState::Games, 102),
                source("epic", "Epic Games", SourceState::Error, 0),
                source("gog", "GOG", SourceState::Absent, 0),
                source("manual", "Jeux ajoutés à la main", SourceState::Empty, 0),
            ],
            services: vec![service(Service::Hltb, Some(5), Some(9)), service(Service::News, Some(9), Some(5)), service(Service::Art, None, None)],
            discord: Default::default(),
            gog: Default::default(),
            epic: Default::default(),
            steam_key: Default::default(),
            report: "Rapport de diagnostic de Ludex\nD:\\Jeux\n".into(),
        }
    }

    fn log() -> Vec<String> {
        [
            "2026-12-21 10:00:00 INFO [library] Scan complet : 102 jeux",
            r"2026-12-21 10:00:01 AVERTISSEMENT [art] Cache non enregistré : D:\Secret",
            r"2026-12-21 10:00:02 ERREUR [game_move] Copie de D:\Secret\Titre Secret impossible",
            r"2026-12-21 10:00:03 AVERTISSEMENT [art] Cache non enregistré : D:\Secret",
            r"2026-12-21 10:00:04 ERREUR [panique] Panique dans le fil « main » (src\art.rs:120) : Titre Secret (D:\Secret:3) : x",
        ]
        .map(String::from)
        .to_vec()
    }

    #[test]
    fn issue_publique_sans_chemin_ni_titre_ni_texte_d_erreur() {
        let text = with(Lang::Fr, || public_text(&diag(), &log()));
        assert_eq!(
            text,
            "Ce que je faisais :\n\nCe qui s'est passé :\n\nLudex 0.3.0\nWindows 11 Home 25H2 (build 26300.7171)\nWebView2 131.0.2903.70\n\nLaunchers\n- Steam : 102 jeux\n- Epic Games : erreur de lecture\n\nServices en ligne en erreur : Durées de vie\n\nJournal, dernières erreurs\n- erreur panique src/art.rs:120\n- avertissement art ×2\n- erreur game_move"
        );
        for lang in [Lang::Fr, Lang::En] {
            let text = with(lang, || public_text(&diag(), &log()));
            assert!(!text.contains("Secret") && !text.contains('\\'), "{text}");
        }
    }

    #[test]
    fn message_prive_avec_le_rapport_complet() {
        let report = with(Lang::En, || build(&diag(), &log()));
        assert!(report.message.starts_with("What I was doing:\n"));
        assert!(report.message.ends_with("Rapport de diagnostic de Ludex\nD:\\Jeux\n"));
        assert!(report.public.contains("- Steam: 102 games\n- Epic Games: read error\n"));
    }

    #[test]
    fn lignes_du_journal_illisibles_ignorees() {
        for line in ["", "texte libre", "2026-12-21 10:00:00 ERREUR", "2026-12-21 10:00:00 ERREUR sans module", r"2026-12-21 10:00:00 ERREUR [C:\Secret] x"] {
            assert_eq!(log_mark(line), None, "{line}");
        }
    }

    #[test]
    fn emplacement_d_une_panique() {
        let place = |p: &str| panic_place(&format!("Panique dans le fil « main » ({p}) : message"));
        assert_eq!(place(r"src\library\steam.rs:42").as_deref(), Some("src/library/steam.rs:42"));
        assert_eq!(place(r"C:\Users\Anne\.cargo\registry\src\index.crates.io-1\ureq-2.9.1\src\unit.rs:12").as_deref(), Some("ureq-2.9.1/src/unit.rs:12"));
        assert_eq!(place("/rustc/abc/library/core/src/option.rs:9").as_deref(), Some("core/src/option.rs:9"));
        assert_eq!(place(r"C:\Users\Anne\x.rs:1"), None);
        assert_eq!(place("emplacement inconnu"), None);
    }

    #[test]
    fn adresse_fixe_et_assez_courte() {
        let mut d = diag();
        // Tous les launchers installés, tous les services en erreur, journal rempli : le pire cas.
        d.sources = ["Steam", "Epic Games", "GOG Galaxy", "Ubisoft Connect", "EA App", "Battle.net", "Rockstar Games", "Xbox", "Riot Games", "Amazon Games", "itch.io", "Émulateurs", "Autres"]
            .iter()
            .map(|l| source("x", l, SourceState::Games, 1234))
            .collect();
        let many: Vec<String> = (0..50).map(|n| format!("2026-12-21 10:00:00 AVERTISSEMENT [gog_online::module_{n}] x")).collect();
        for lang in [Lang::Fr, Lang::En] {
            d.services = with(lang, || Service::ALL.iter().map(|&s| service(s, None, Some(1))).collect());
            let text = with(lang, || public_text(&d, &many));
            let url = issue_url(&text);
            assert!(url.len() <= MAX_URL, "{} caractères", url.len());
            assert!(text.contains("module_49"), "la plus récente est gardée");
            assert!(url.starts_with("https://github.com/Nerow75/ludex/issues/new?body="));
        }
        assert_eq!(issue_url("a b+c\né&d"), format!("{REPOSITORY}/issues/new?body=a+b%2Bc%0A%C3%A9%26d"));
    }
}
