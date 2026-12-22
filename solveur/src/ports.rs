//! Les ports : les vias isoles, les sources, et les sondes de tension et de
//! courant que le depouillement relira.
//!
//! Ce module refait ce que faisaient, appeles par le script, `LumpedPort` et `MSLPort`
//! d'openEMS 0.0.36 (python/openEMS/ports.py, relu dans ses sources) : memes boites, memes
//! noms de sonde, memes poids, dans le meme ordre.
//!
//! UN SEUL PORT EXCITE, ET C'EST UNE DEFINITION AVANT D'ETRE UN REGLAGE.
//! S(j,i) vaut « ce qui sort en j quand SEUL i excite » : deux excitations
//! simultanees superposeraient leurs ondes dans la boite et aucun parametre S
//! ne se deduirait du melange. Les autres ports sont donc poses en CHARGE :
//! fermes sur leur impedance, ils absorbent ce qui leur arrive et le
//! mesurent. C'est exactement ce qu'est un analyseur de reseau a un port
//! charge : cinquante ohms et un voltmetre. (Un RESEAU, lui, excite plusieurs
//! ports ensemble : ce que chacun renvoie est alors son coefficient de
//! reflexion ACTIF, couplages compris.)

use antenne_modele::modele::ErreurModele;
use antenne_modele::Json;

use crate::xml::{_die_contre, _disque, f, liste, lit, lit_e, refus, txt, Csx, DEC, P3};

/// Comment un port se depouille.
#[derive(Debug, Clone, PartialEq)]
pub enum GenrePort {
    /// Element localise : l'impedance de reference est sa resistance.
    Localise { r: f64 },
    /// Microruban : Z0 et propagation MESURES entre trois sondes de tension et deux de courant.
    Microruban { u_delta: [f64; 2], i_delta: f64, plan: f64, deport: f64 },
}

/// Les fichiers de sonde d'un port, et ce qu'il faut pour les lire.
#[derive(Debug, Clone, PartialEq)]
pub struct PortMesure {
    pub n: i64,
    pub excite: bool,
    pub u: Vec<String>,
    pub i: Vec<String>,
    pub genre: GenrePort,
}

fn axe(nom: &str) -> usize {
    match nom {
        "x" => 0,
        "y" => 1,
        _ => 2,
    }
}

fn signe(v: f64) -> f64 {
    if v > 0.0 { 1.0 } else if v < 0.0 { -1.0 } else { 0.0 }
}

/// np.argmin(np.abs(lignes - cote)) : le premier des plus proches.
fn plus_proche(lignes: &[f64], cote: f64) -> usize {
    let mut i = 0;
    for (k, l) in lignes.iter().enumerate() {
        if (l - cote).abs() < (lignes[i] - cote).abs() {
            i = k;
        }
    }
    i
}

/// Le retard d'un port dephase d'un reseau, zero sinon.
///
/// La phase d'un port est rendue par un RETARD de l'impulsion : voir
/// `_retards` dans le modele.
fn retard(p: &Json) -> f64 {
    let r = f(&p["retard_s"]);
    if p["excite"].vrai() && r > 0.0 { lit_e(r, 6) } else { 0.0 }
}

/// Pose tous les ports dans la structure. `subs` : le rang de la propriete de chaque
/// dielectrique ; `lignes` : le maillage tel qu'il est ecrit.
pub fn poser(csx: &mut Csx, m: &Json, subs: &[usize], lignes: &[Vec<f64>; 3]) -> Result<Vec<PortMesure>, ErreurModele> {
    let volume = m["modele_cuivre"].as_str() == Some("volume");
    let mut air = None;
    let mut out = Vec::new();
    for p in liste(&m["ports"]) {
        let n = p["n"].as_i64().unwrap_or(1);
        let excite = if p["excite"].vrai() { 1.0 } else { 0.0 };
        let r = lit(f(&p["R"]), 3);
        if p["msl"].vrai() {
            out.push(microruban(csx, p, n, excite, r, lignes)?);
            continue;
        }
        // -- element localise : une resistance repartie sur un petit volume, orientee
        // selon le sens du champ electrique a l'entree.
        let mut a = [lit(f(&p["x1"]), DEC), lit(f(&p["y1"]), DEC), lit(f(&p["z1"]), DEC)];
        let mut b = [lit(f(&p["x2"]), DEC), lit(f(&p["y2"]), DEC), lit(f(&p["z2"]), DEC)];
        let ny = axe(txt(&p["dir"]));
        if p["inverse"].vrai() && !p["bras2"].vrai() {
            std::mem::swap(&mut a[ny], &mut b[ny]);
        }
        let v = &p["via"];
        if v.vrai() {
            // le via, ses pastilles, et un trou dans chaque couche croisee
            degager(csx, m, subs, &mut air, volume, p, &v["degagements"]);
            let met = csx.metal(&format!("port_via_{n}"));
            let (x, y) = (lit(f(&p["x"]), DEC), lit(f(&p["y"]), DEC));
            csx.cylindre(met, 20, [x, y, lit(f(&v["z0"]), DEC)], [x, y, lit(f(&v["z1"]), DEC)], lit(f(&v["r"]), DEC));
            let disque = _disque(f(&p["x"]), f(&p["y"]), f(&v["rp"]));
            for d in liste(&v["pastilles"]) {
                let longueur = volume.then(|| lit(f(&d["z1"]) - f(&d["z0"]), DEC));
                csx.polygone(met, 20, &disque, lit(f(&d["z0"]), DEC), longueur);
            }
        }
        let q = &p["bras2"];
        if q.vrai() {
            // PORT COPLANAIRE SYMETRIQUE : deux bras de 2R en parallele font R. La
            // tension est la moyenne des deux, le courant leur somme (depouillement.rs).
            let a2 = [lit(f(&q["x1"]), DEC), lit(f(&q["y1"]), DEC), lit(f(&q["z1"]), DEC)];
            let b2 = [lit(f(&q["x2"]), DEC), lit(f(&q["y2"]), DEC), lit(f(&q["z2"]), DEC)];
            let (ua, ia) = bras(csx, n, "A", 2.0 * r, a, b, ny, excite, retard(p))?;
            let (ub, ib) = bras(csx, n, "B", 2.0 * r, a2, b2, ny, excite, retard(p))?;
            out.push(PortMesure { n, excite: excite != 0.0, u: vec![ua, ub], i: vec![ia, ib], genre: GenrePort::Localise { r } });
            continue;
        }
        out.push(localise(csx, n, r, a, b, ny, excite, retard(p))?);
    }
    Ok(out)
}

/// Perce les degagements d'un port : la matiere voisine redessinee par-dessus le cuivre,
/// a la priorite 15 : au-dessus du cuivre (12) et des vias de la carte (13), sinon un plan
/// de masse sans decoupe ne serait pas perce, et le port serait en court-circuit.
fn degager(csx: &mut Csx, m: &Json, subs: &[usize], air: &mut Option<usize>, volume: bool, p: &Json, degagements: &Json) {
    for d in liste(degagements) {
        let cible = match _die_contre(m, f(&d["z0"])).or_else(|| _die_contre(m, f(&d["z1"]))) {
            Some(i) => subs[i],
            None => *air.get_or_insert_with(|| csx.materiau("via_air", 1.0, 0.0)),
        };
        // Le disque part des cotes du modele, et s'arrondit a l'ecriture.
        let disque = _disque(f(&p["x"]), f(&p["y"]), f(&d["r"]));
        // Une feuille conductrice est une SURFACE : ce qui la perce doit en etre une aussi.
        let longueur = volume.then(|| lit(f(&d["z1"]) - f(&d["z0"]), DEC));
        csx.polygone(cible, 15, &disque, lit(f(&d["z0"]), DEC), longueur);
    }
}

/// `LumpedPort` : la resistance, la source, une sonde de tension le long de l'axe et une
/// sonde de courant au milieu.
#[allow(clippy::too_many_arguments)]
pub fn localise(csx: &mut Csx, n: i64, r: f64, a: P3, b: P3, ny: usize, excite: f64, retard: f64) -> Result<PortMesure, ErreurModele> {
    let (u, i) = bras(csx, n, "", r, a, b, ny, excite, retard)?;
    Ok(PortMesure { n, excite: excite != 0.0, u: vec![u], i: vec![i], genre: GenrePort::Localise { r } })
}

/// Un bras de port localise, de `a` vers `b`. `suffixe` distingue les deux bras d'un port
/// coplanaire symetrique ; vide, les noms sont ceux du port a un bras. Rend les noms des
/// sondes de tension et de courant.
#[allow(clippy::too_many_arguments)]
fn bras(csx: &mut Csx, n: i64, suffixe: &str, r: f64, a: P3, b: P3, ny: usize, excite: f64, retard: f64) -> Result<(String, String), ErreurModele> {
    let sens = signe(b[ny] - a[ny]);
    if sens == 0.0 {
        return Err(refus(format!("Le port {n} n'a aucune longueur dans le sens de son excitation."),
                         "Ses deux bornes sont a la meme cote : verifiez les couches « de » et « a » du port."));
    }
    let res = if r > 0.0 { csx.resistance(&format!("port_resist_{n}{suffixe}"), ny, r) } else { csx.metal(&format!("port_resist_{n}{suffixe}")) };
    csx.boite(res, 50, a, b);
    if excite != 0.0 {
        let mut vec = [0.0; 3];
        vec[ny] = -sens * excite;
        let e = csx.excitation(&format!("port_excite_{n}{suffixe}"), vec, retard);
        csx.boite(e, 50, a, b);
    }
    let milieu = [0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1]), 0.5 * (a[2] + b[2])];
    let (mut u1, mut u2) = (milieu, milieu);
    u1[ny] = a[ny];
    u2[ny] = b[ny];
    let (nom_u, nom_i) = (format!("port_ut_{n}{suffixe}"), format!("port_it_{n}{suffixe}"));
    let u = csx.sonde(&nom_u, 0, -1.0, -1);
    csx.boite(u, 0, u1, u2);
    let (mut i1, mut i2) = (a, b);
    i1[ny] = milieu[ny];
    i2[ny] = milieu[ny];
    let i = csx.sonde(&nom_i, 1, sens, ny as i64);
    csx.boite(i, 0, i1, i2);
    Ok((nom_u, nom_i))
}

/// `MSLPort` : pose SUR la ligne d'alimentation, du point d'alimentation au pied de
/// l'antenne. La source et sa resistance sont au debut ; trois sondes de tension et deux
/// de courant, au milieu, mesurent le Z0 et la propagation de la ligne TELLE QU'ELLE EST
/// MAILLEE. Le depouillement ramene la mesure au pied de l'antenne.
fn microruban(csx: &mut Csx, p: &Json, n: i64, excite: f64, feed_r: f64, lignes: &[Vec<f64>; 3]) -> Result<PortMesure, ErreurModele> {
    let q = &p["msl"];
    let metal = csx.metal(&format!("msl_{n}"));
    let prop = axe(txt(&q["axe"]));
    let exc = 2;
    let (deb, fin, t1, t2) = (lit(f(&q["debut"]), DEC), lit(f(&q["fin"]), DEC), lit(f(&q["t1"]), DEC), lit(f(&q["t2"]), DEC));
    let (zr, zm) = (lit(f(&q["z_ruban"]), DEC), lit(f(&q["z_masse"]), DEC));
    let (a, b): (P3, P3) = if prop == 0 { ([deb, t1, zr], [fin, t2, zm]) } else { ([t1, deb, zr], [t2, fin, zm]) };
    let sens = signe(b[prop] - a[prop]);
    let renverse = signe(b[exc] - a[exc]);
    let l = &lignes[prop];
    if (0..3).any(|k| a[k] == b[k]) || l.len() <= 5 {
        return Err(refus(format!("Le port microruban {n} ne peut pas etre pose : ligne de longueur ou de largeur nulle, ou moins de six lignes de maillage dans son sens."),
                         "Verifiez la ligne d'alimentation declaree, ou revenez au port localise."));
    }
    // le ruban du port
    let mut b_ruban = b;
    b_ruban[exc] = a[exc];
    csx.boite(metal, 50, a, b_ruban);

    // le plan de mesure, a mi-longueur, pose sur une ligne de maillage
    let pos = a[prop] + 0.5 * (a[prop] - b[prop]).abs() * sens;
    let im = plus_proche(l, pos).clamp(1, l.len() - 2);
    let plan = (a[prop] - l[im]).abs();
    let mut idx = [im - 1, im, im + 1];
    if sens < 0.0 {
        idx.reverse();
    }
    let u_pos = idx.map(|k| l[k]);
    let u_delta = [u_pos[1] - u_pos[0], u_pos[2] - u_pos[1]];
    let milieu = [0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1]), 0.5 * (a[2] + b[2])];
    let (mut us, mut is) = (Vec::new(), Vec::new());
    for (k, lettre) in ["A", "B", "C"].iter().enumerate() {
        let (mut u1, mut u2) = (milieu, milieu);
        u1[prop] = u_pos[k];
        u2[prop] = u_pos[k];
        u1[exc] = a[exc];
        u2[exc] = b[exc];
        let nom = format!("port_ut_{n}{lettre}");
        let s = csx.sonde(&nom, 0, 1.0, -1);
        csx.boite(s, 0, u1, u2);
        us.push(nom);
    }
    // les courants : a mi-chemin entre deux sondes de tension, parce que dans une grille
    // de Yee H vit une demi-cellule plus loin que E
    let i_pos = [u_pos[0] + u_delta[0] / 2.0, u_pos[1] + u_delta[1] / 2.0];
    for (k, lettre) in ["A", "B"].iter().enumerate() {
        let (mut i1, mut i2) = (a, b);
        i2[exc] = a[exc];
        i1[prop] = i_pos[k];
        i2[prop] = i_pos[k];
        let nom = format!("port_it_{n}{lettre}");
        let s = csx.sonde(&nom, 1, sens, prop as i64);
        csx.boite(s, 0, i1, i2);
        is.push(nom);
    }
    if excite != 0.0 {
        let k = plus_proche(l, a[prop]);
        let (mut e1, mut e2) = (a, b);
        e1[prop] = l[k];
        e2[prop] = l[k];
        let mut vec = [0.0; 3];
        vec[exc] = -renverse * excite;
        let e = csx.excitation(&format!("port_excite_{n}"), vec, retard(p));
        csx.boite(e, 50, e1, e2);
    }
    let mut r2 = b;
    r2[prop] = a[prop];
    if feed_r == 0.0 {
        csx.boite(metal, 0, a, r2);
    } else if feed_r > 0.0 && feed_r.is_finite() {
        let res = csx.resistance(&format!("port_resist_{n}"), exc, feed_r);
        csx.boite(res, 0, a, r2);
    }
    let deport = lit((f(&q["fin"]) - f(&q["debut"])).abs(), 6);
    Ok(PortMesure { n, excite: excite != 0.0, u: us, i: is,
                    genre: GenrePort::Microruban { u_delta, i_delta: i_pos[1] - i_pos[0], plan, deport } })
}
