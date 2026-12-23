//! Mises à jour au démarrage : git fetch, et une ligne s'il y a du nouveau. Rien n'est installé :
//! c'est WEB·SUITE qui met à jour, quand on le lui demande.

use std::io::{self, Read};
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

struct Sortie {
    code: i32,
    stdout: String,
}

/// subprocess.run(capture_output=True, text=True, timeout=delai) : au-delà du délai,
/// la commande est tuée et l'erreur est TimedOut.
fn lancer(cmd: &mut Command, delai: Option<u64>) -> io::Result<Sortie> {
    let mut proc = cmd.stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null()).spawn()?;
    let mut flux = proc.stdout.take().expect("stdout");
    let sortie = std::thread::spawn(move || {
        let mut tout = Vec::new();
        let _ = flux.read_to_end(&mut tout);
        String::from_utf8_lossy(&tout).into_owned()
    });
    let fin = delai.map(|d| Instant::now() + Duration::from_secs(d));
    let statut = loop {
        if let Some(statut) = proc.try_wait()? {
            break statut;
        }
        if fin.is_some_and(|fin| Instant::now() >= fin) {
            let _ = proc.kill();
            let _ = proc.wait();
            let args: Vec<String> =
                std::iter::once(cmd.get_program()).chain(cmd.get_args()).map(|a| format!("'{}'", a.to_string_lossy())).collect();
            return Err(io::Error::new(
                io::ErrorKind::TimedOut,
                format!("Command '[{}]' timed out after {} seconds", args.join(", "), delai.unwrap_or(0)),
            ));
        }
        std::thread::sleep(Duration::from_millis(20));
    };
    Ok(Sortie { code: statut.code().unwrap_or(-1), stdout: sortie.join().unwrap_or_default() })
}

/// Cherche les mises a jour sur GitHub et les annonce dans le terminal, sans rien installer.
/// Renvoie le nombre de commits en attente (0 : a jour, hors ligne ou pas un depot).
pub fn annoncer_maj(racine: &Path) -> u64 {
    // Git doit etre disponible dans l'environnement
    if crate::quel("git").is_none() {
        return 0;
    }
    let essayer = |args: &[&str], delai: Option<u64>| {
        lancer(Command::new("git").args(args).current_dir(racine).env("GIT_TERMINAL_PROMPT", "0"), delai)
    };
    // une commande git qui dépasse son délai compte pour un échec
    let git = |args: &[&str], delai: u64| {
        essayer(args, Some(delai)).unwrap_or_else(|_| Sortie { code: 1, stdout: String::new() })
    };

    // Le dossier doit etre un depot Git
    if !racine.join(".git").is_dir() && !essayer(&["rev-parse", "--is-inside-work-tree"], None).is_ok_and(|r| r.code == 0) {
        return 0;
    }

    println!("[*] Recherche de mises a jour sur GitHub...");
    match essayer(&["fetch", "--quiet", "origin"], Some(10)) {
        Ok(fetch) if fetch.code == 0 => {}
        Ok(_) => {
            println!("[!] Impossible de contacter GitHub (hors ligne ou depot distant inaccessible).");
            println!("[*] Demarrage normal de l'outil...");
            return 0;
        }
        Err(e) if e.kind() == io::ErrorKind::TimedOut => {
            println!("[!] Delai de recherche de mise a jour depasse (reseau lent ou indisponible).");
            println!("[*] Demarrage normal de l'outil...");
            return 0;
        }
        Err(e) => {
            println!("[!] Echec de la recherche de mise a jour : {}", e);
            println!("[*] Demarrage normal de l'outil...");
            return 0;
        }
    }

    // Determination de la branche amont (upstream) ou repli sur origin/main
    let mut upstream = "@{u}";
    if git(&["rev-parse", "--verify", "@{u}"], 5).code != 0 {
        if git(&["rev-parse", "--verify", "origin/main"], 5).code == 0 {
            upstream = "origin/main";
        } else {
            // Aucune branche amont connue
            return 0;
        }
    }

    // Nombre de commits distants en attente de recuperation
    let compte = git(&["rev-list", &format!("HEAD..{}", upstream), "--count"], 5);
    if compte.code != 0 {
        return 0;
    }
    let nb_commits = compte.stdout.trim().parse::<u64>().unwrap_or(0);
    if nb_commits == 0 {
        println!("[*] Le logiciel est a jour.");
    } else {
        println!("[*] MISE A JOUR DISPONIBLE ({} nouveau(x) commit(s) sur GitHub) : bouton « Mettre a jour » de WEB·SUITE, ou « git pull ».", nb_commits);
    }
    nb_commits
}

#[cfg(test)]
mod essais {
    use super::*;

    fn git(dossier: &Path, args: &[&str]) {
        let r = Command::new("git")
            .args(["-c", "user.name=essai", "-c", "user.email=essai@exemple.invalid", "-c", "commit.gpgsign=false"])
            .args(args)
            .current_dir(dossier)
            .output()
            .unwrap();
        assert!(r.status.success(), "git {:?} : {}", args, String::from_utf8_lossy(&r.stderr));
    }

    /// Un dépôt en retard d'un commit sur son origine, avec une modification locale :
    /// la mise à jour est annoncée, et aucun fichier ne change.
    #[test]
    fn mise_a_jour_annoncee() {
        if crate::quel("git").is_none() {
            return;
        }
        let tmp = std::env::temp_dir().join(format!("webantenna-maj-{}", std::process::id()));
        let (origine, clone) = (tmp.join("origine"), tmp.join("clone"));
        std::fs::create_dir_all(&origine).unwrap();
        git(&origine, &["init", "--quiet", "-b", "main"]);
        std::fs::write(origine.join("a.txt"), "1\n").unwrap();
        std::fs::write(origine.join("b.txt"), "1\n").unwrap();
        git(&origine, &["add", "."]);
        git(&origine, &["commit", "--quiet", "-m", "un"]);
        git(&tmp, &["clone", "--quiet", origine.to_str().unwrap(), "clone"]);
        assert_eq!(annoncer_maj(&clone), 0);
        std::fs::write(origine.join("a.txt"), "2\n").unwrap();
        git(&origine, &["commit", "--quiet", "-am", "deux"]);
        std::fs::write(clone.join("b.txt"), "local\n").unwrap();
        assert_eq!(annoncer_maj(&clone), 1);
        assert_eq!(std::fs::read_to_string(clone.join("a.txt")).unwrap(), "1\n");
        assert_eq!(std::fs::read_to_string(clone.join("b.txt")).unwrap(), "local\n");
        assert_eq!(annoncer_maj(&tmp), 0); // pas un dépôt
        std::fs::remove_dir_all(&tmp).unwrap();
    }
}
