//! Ce que python/test/banc-openems.py verifiait du script genere, repris sur le XML : la
//! meme intention pour chaque verification, sur ce que le solveur lit desormais.

use antenne_modele::{json_depuis_texte, modele, obj, Json};
use antenne_solveur::{antenne, ports::GenrePort, xml};

fn doc(nom: &str) -> Json {
    let chemin = format!("../modele/essais/cas/{nom}.json");
    json_depuis_texte(&std::fs::read_to_string(&chemin).unwrap_or_else(|e| panic!("{chemin} : {e}"))).unwrap()
}

fn generer(d: &Json) -> (Json, xml::Simulation) {
    let m = modele::normaliser(d).unwrap_or_else(|e| panic!("{}", e.message));
    let sim = xml::generer(&m.m, &m.pieces).unwrap_or_else(|e| panic!("{}", e.message));
    roxmltree::Document::parse(&sim.xml).expect("le XML produit est bien forme");
    (m.m, sim)
}

fn avec(mut d: Json, cle: &str, v: Json) -> Json {
    if let Json::Objet(o) = &mut d {
        o.insert(cle.into(), v);
    }
    d
}

/// Les valeurs d'un attribut sur tous les elements d'un nom.
fn attributs(texte: &str, balise: &str, cle: &str) -> Vec<String> {
    let d = roxmltree::Document::parse(texte).unwrap();
    d.descendants().filter(|n| n.has_tag_name(balise)).filter_map(|n| n.attribute(cle).map(String::from)).collect()
}

fn noms(texte: &str, balise: &str) -> Vec<String> {
    attributs(texte, balise, "Name")
}

#[test]
fn ecriture_des_nombres() {
    for (v, dec, attendu) in [(30.111544477, 6, "30.111544"), (-0.0000001, 6, "0"), (100.0, 6, "100"), (1.5, 6, "1.5"),
                              (-77.4463849833, 6, "-77.446385"), (0.035, 4, "0.035"), (4.3, 4, "4.3"), (2.5e-7, 6, "0")] {
        assert_eq!(xml::_f(v, dec), attendu);
    }
    assert_eq!((xml::nb(-0.0), xml::nb(35.0), xml::nb(1e-12), xml::nb(5.8e7)), ("0".into(), "35".into(), "0.000000000001".into(), "58000000".into()));
    assert_eq!(xml::lit_e(0.011960988102576398, 6), 0.01196099);
    assert_eq!((xml::_ident("TOP", "cu"), xml::_ident("3 couche-é", "cu"), xml::_ident("--", "x")), ("TOP".into(), "cu_3_couche".into(), "x".into()));
    assert_eq!(xml::_disque(1.0, 2.0, 0.5).len(), 24);
}

#[test]
fn le_xml_porte_la_simulation() {
    let (m, sim) = generer(&doc("banc-0001"));
    let t = &sim.xml;
    // l'impulsion, la PML et le port
    assert!(t.contains("<Excitation Type=\"0\" f0=\"2500000000\" fc=\"1000000000\" />"));
    assert_eq!(t.matches("\"PML_8\"").count(), 6);
    assert!(t.contains("NumberOfTimesteps=\"20000\" endCriteria=\"0.001\""));
    assert_eq!(noms(t, "ProbeBox"), ["port_ut_1", "port_it_1"]);
    assert_eq!(noms(t, "LumpedElement"), ["port_resist_1"]);
    assert!(t.contains("<LumpedElement ID=\"3\" Name=\"port_resist_1\" Direction=\"2\" Caps=\"1\" R=\"50\">"));
    // aucune valeur NaN ni infinie
    assert!(!t.contains("NaN") && !t.contains("inf") && !t.contains("nan"));
    // une liste de nombres n'a aucun blanc : CSXCAD sauterait le nombre qui en porte un
    for l in t.lines().filter(|l| l.contains("Lines ")) {
        let corps = l.split('>').nth(1).unwrap().split('<').next().unwrap();
        assert!(!corps.contains(' ') && corps.split(',').all(|v| v.parse::<f64>().is_ok()));
    }
    assert_eq!(attributs(t, "XLines", "Qty")[0].parse::<usize>().unwrap(), m["maillage"]["x"].as_liste().unwrap().len());

    // LE PORT LOCALISE PART AU SOLVEUR COMME UNE LIGNE, et ses cotes tombent sur le maillage
    // A LA MEME PRECISION : c'est ce qui fait survivre le collage des ports a l'ecriture.
    let p = &m["port"];
    let (x, y) = (xml::_f(p["x1"].as_f64().unwrap(), 6), xml::_f(p["y1"].as_f64().unwrap(), 6));
    assert!(t.contains(&format!("<P1 X=\"{x}\" Y=\"{y}\" Z=\"0\" />")) && t.contains(&format!("<P2 X=\"{x}\" Y=\"{y}\" Z=\"1.6\" />")));
    assert_eq!(y, "30.111544");
    let ligne = |balise: &str| t.lines().find(|l| l.contains(balise)).unwrap().split('>').nth(1).unwrap().split('<').next().unwrap().to_string();
    assert!(ligne("<XLines").split(',').any(|v| v == x) && ligne("<YLines").split(',').any(|v| v == y) && ligne("<ZLines").split(',').any(|v| v == "1.6"));

    // sans enregistrement de champ, aucune sonde de champ ; sans champ lointain, pas de boite
    assert!(noms(t, "DumpBox").is_empty() && sim.nf2ff.is_empty());
    assert_eq!(sim.ports[0].genre, GenrePort::Localise { r: 50.0 });
}

#[test]
fn un_nom_venu_du_fichier_reste_du_texte() {
    // Le XML est LU par le solveur : un nom de couche ou de document piege ne doit ni fermer
    // un commentaire, ni ouvrir une balise, ni sortir d'un attribut.
    let pique = "--><Metal Name=\"x\"/><!--";
    let mut d = doc("banc-0001");
    if let Json::Objet(o) = &mut d {
        o.insert("nom".into(), format!("a\"\n{pique}\n--").into());
        if let Json::Liste(l) = &mut o["empilage"] {
            for e in l.iter_mut() {
                if let Json::Objet(c) = e {
                    let nom = format!("{}\n{pique} & < >", c["nom"].as_str().unwrap());
                    c.insert("nom".into(), nom.into());
                }
            }
        }
        for cle in ["cuivre"] {
            if let Json::Liste(l) = &mut o[cle] {
                for b in l.iter_mut() {
                    if let Json::Objet(c) = b {
                        let nom = format!("{}\n{pique} & < >", c["couche"].as_str().unwrap());
                        c.insert("couche".into(), nom.into());
                    }
                }
            }
        }
        if let Json::Objet(p) = &mut o["port"] {
            for cle in ["de", "a"] {
                let nom = format!("{}\n{pique} & < >", p[cle].as_str().unwrap());
                p.insert(cle.into(), nom.into());
            }
        }
    }
    let (_, piege) = generer(&d);
    let (_, sain) = generer(&doc("banc-0001"));
    let compte = |t: &str| roxmltree::Document::parse(t).unwrap().descendants().filter(|n| n.is_element()).count();
    assert_eq!(compte(&piege.xml), compte(&sain.xml));
    assert_eq!(noms(&piege.xml, "Metal"), noms(&sain.xml, "Metal"));
    assert!(noms(&piege.xml, "ConductingSheet").iter().all(|n| n.chars().all(|c| c.is_ascii_alphanumeric() || c == '_')));
}

#[test]
fn le_cuivre_et_ses_decoupes() {
    // la decoupe sort a une priorite superieure au plan de masse, le conducteur sans trou au-dessus
    let (m, sim) = generer(&doc("banc-0034"));
    let pr = attributs(&sim.xml, "Polygon", "Priority");
    assert!(pr.contains(&"10".to_string()) && pr.contains(&"11".to_string()) && pr.contains(&"12".to_string()));
    // Des trous sur TOUTES les couches : ceux de dessus se remplissent de substrat, ceux de
    // dessous d'air. `air_trou` n'est cree qu'une fois, et seulement s'il sert.
    let mut d = doc("banc-0001");
    if let Json::Objet(o) = &mut d {
        if let Json::Liste(blocs) = &mut o["cuivre"] {
            for b in blocs.iter_mut() {
                if let Json::Objet(b) = b {
                    if let Json::Liste(polys) = &mut b["polys"] {
                        for p in polys.iter_mut() {
                            if let Json::Objet(p) = p {
                                p.insert("t".into(), Json::Liste(vec![Json::Liste([30.0, 30.0, 40.0, 30.0, 40.0, 40.0, 30.0, 40.0].map(Json::from).to_vec())]));
                            }
                        }
                    }
                }
            }
        }
    }
    let (_, s3) = generer(&d);
    let materiaux = noms(&s3.xml, "Material");
    assert_eq!(materiaux.iter().filter(|n| *n == "air_trou").count(), 1, "{materiaux:?}");
    let x = roxmltree::Document::parse(&s3.xml).unwrap();
    let prims = |nom: &str| x.descendants().find(|n| n.attribute("Name") == Some(nom)).unwrap().descendants().filter(|n| n.has_tag_name("Polygon")).count();
    assert_eq!((prims("air_trou"), prims("CORE")), (1, 1));
    let _ = m;

    // Les trois modes de cuivre
    for (mode, balise, primitive) in [("volume", "Metal", "LinPoly"), ("pec", "Metal", "Polygon"), ("feuille", "ConductingSheet", "Polygon")] {
        let (m, s) = generer(&avec(doc("banc-0001"), "modele_cuivre", mode.into()));
        assert_eq!(noms(&s.xml, balise), ["cu_TOP", "cu_BOTTOM"], "{mode}");
        assert_eq!(attributs(&s.xml, primitive, "Priority"), ["12", "12"], "{mode}");
        if mode == "volume" {
            // le cuivre est extrude sur son epaisseur reelle
            assert_eq!(attributs(&s.xml, "LinPoly", "Length"), ["0.035", "0.035"]);
            assert!((m["z_haut"].as_f64().unwrap() - 1.67).abs() < 1e-9);
        }
        if mode == "feuille" {
            assert_eq!(attributs(&s.xml, "ConductingSheet", "Thickness"), ["0.000035", "0.000035"]);
        }
    }
    // La conductivite declaree par le document arrive jusqu'au solveur.
    let (_, s) = generer(&doc("banc-0038"));
    assert!(attributs(&s.xml, "ConductingSheet", "Conductivity").contains(&"5000000".to_string()), "{:?}", attributs(&s.xml, "ConductingSheet", "Conductivity"));
    // le via sort en cylindre plein
    let (m, s) = generer(&doc("banc-0042"));
    assert_eq!(noms(&s.xml, "Metal"), ["vias"]);
    assert_eq!((attributs(&s.xml, "Cylinder", "Priority"), attributs(&s.xml, "Cylinder", "Radius")), (vec!["13".to_string()], vec![xml::_f(m["vias"][0]["r"].as_f64().unwrap(), 6)]));
}

#[test]
fn pertes_de_debye() {
    let (m, sim) = generer(&doc("banc-0045"));
    assert!(noms(&sim.xml, "Material").is_empty());
    assert_eq!(noms(&sim.xml, "DebyeMaterial"), ["CORE"]);
    let x = roxmltree::Document::parse(&sim.xml).unwrap();
    let prop = x.descendants().find(|n| n.has_tag_name("Property")).unwrap();
    let jeu = &m["dielectriques"][0]["debye"];
    let poles = jeu["poles"].as_liste().unwrap();
    // LES POLES SONT DES ATTRIBUTS de <Property>, numerotes a partir de 1 : ailleurs, le
    // solveur les lit comme des zeros et le substrat ressort sans pertes, sans un mot.
    for (i, p) in poles.iter().enumerate() {
        let lu = |cle: &str| prop.attribute(format!("{cle}_{}", i + 1).as_str()).unwrap().split(',').map(|v| v.parse::<f64>().unwrap()).collect::<Vec<_>>();
        let (de, tau) = (lu("EpsilonDelta"), lu("EpsilonRelaxTime"));
        assert!(de.len() == 3 && (de[0] - p["de"].as_f64().unwrap()).abs() < 1e-8 * de[0] && (tau[2] - p["tau"].as_f64().unwrap()).abs() < 1e-8 * tau[2]);
        // LA BORNE QUI COMPTE : openEMS saute en silence tout pole plus rapide que le pas de temps
        assert!(tau[0] > m["estimation"]["dt_s"].as_f64().unwrap());
    }
    assert!(prop.attribute(format!("EpsilonDelta_{}", poles.len() + 1).as_str()).is_none());
    // eps_inf remplace eps_r, et kappa ne s'ajoute pas aux poles
    assert!((prop.attribute("Epsilon").unwrap().split(',').next().unwrap().parse::<f64>().unwrap() - jeu["eps_inf"].as_f64().unwrap()).abs() < 1e-7);
    assert_eq!(prop.attribute("Kappa"), Some("0,0,0"));
    // en kappa, la frequence de calage se lit dans la conductivite
    let (m1, s1) = generer(&doc("banc-0043"));
    let (m2, s2) = generer(&doc("banc-0044"));
    let k = |s: &xml::Simulation| attributs(&s.xml, "Property", "Kappa")[0].split(',').next().unwrap().parse::<f64>().unwrap();
    let rapport = m2["pertes"]["f_kappa"].as_f64().unwrap() / m1["pertes"]["f_kappa"].as_f64().unwrap();
    assert!((k(&s2) / k(&s1) - rapport).abs() < 1e-5 && rapport != 1.0);
}

#[test]
fn objets_pieces_et_carte() {
    let (m, sim) = generer(&doc("banc-0046"));
    let objets = m["primitives"].as_liste().unwrap();
    let x = roxmltree::Document::parse(&sim.xml).unwrap();
    for o in objets {
        let balise = match o["type"].as_str().unwrap() {
            "fil" => "Wire",
            "cylindre" => "Cylinder",
            "boite" => "Box",
            _ => "Sphere",
        };
        let p = x.descendants().find(|n| n.attribute("Name") == Some(xml::_ident(o["nom"].as_str().unwrap(), "obj").as_str())).unwrap();
        assert_eq!(p.tag_name().name(), if o["materiau"].as_str() == Some("metal") { "Metal" } else { "Material" });
        let q = p.descendants().find(|n| n.has_tag_name(balise)).unwrap_or_else(|| panic!("{balise} absent"));
        assert_eq!(q.attribute("Priority"), Some(o["priorite"].as_i64().unwrap().to_string().as_str()));
    }
    // le fil d'antenne (il porte un pas) part en courbe, sans rayon : voir xml.rs
    let fil = antenne_modele::json_depuis_texte(r#"[{"nom":"brin","type":"fil","r":0.4,"pas":1,"pts":[[35,30.1,1.6],[35,30.1,20]]}]"#).unwrap();
    let (_, sim) = generer(&avec(doc("banc-0001"), "primitives", fil));
    assert!(sim.xml.contains("<Curve Priority=\"20\">") && !sim.xml.contains("<Wire"));
    // un fil du decor garde son rayon ET passe par les aretes : plus fin que la maille, il disparaissait
    let fil = antenne_modele::json_depuis_texte(r#"[{"nom":"cable","type":"fil","r":0.2,"pts":[[35,30.1,1.6],[35,30.1,20]]}]"#).unwrap();
    let (_, sim) = generer(&avec(doc("banc-0001"), "primitives", fil));
    assert!(sim.xml.contains("<Curve Priority=\"20\">") && sim.xml.contains("<Wire Priority=\"20\" WireRadius=\"0.2\""));
    // les pieces importees : un polyedre ferme par corps, ses triangles DANS le fichier
    let d = doc("banc-0139");
    let m = modele::normaliser(&d).unwrap();
    let sim = xml::generer(&m.m, &m.pieces).unwrap();
    let x = roxmltree::Document::parse(&sim.xml).unwrap();
    let poly = x.descendants().find(|n| n.has_tag_name("Polyhedron")).unwrap();
    let corps = &m.m["pieces"][0]["corps"][0];
    assert_eq!(poly.children().filter(|n| n.has_tag_name("Face")).count() as i64, corps["triangles"].as_i64().unwrap());
    assert_eq!(poly.children().filter(|n| n.has_tag_name("Vertex")).count() as i64, corps["sommets"].as_i64().unwrap());
    // un plastique cede a la carte : sa priorite est sous celle du substrat
    assert_eq!(poly.attribute("Priority"), Some("0"));
    assert_eq!(poly.parent().unwrap().parent().unwrap().attribute("Name"), Some("boitier_coque_0"));
    // les sommets sont places et se relisent sans arrondi, dans l'emprise annoncee
    let e: Vec<f64> = corps["emprise"].as_liste().unwrap().iter().map(|v| v.as_f64().unwrap()).collect();
    for v in poly.children().filter(|n| n.has_tag_name("Vertex")) {
        let c: Vec<f64> = v.text().unwrap().split(',').map(|t| t.parse().unwrap()).collect();
        assert!(c.len() == 3 && (0..3).all(|k| c[k] >= e[k] - 1e-9 && c[k] <= e[k + 3] + 1e-9));
    }
    // le contour de la carte entiere, et non l'emprise du cuivre
    let (m, sim) = generer(&doc("banc-0152"));
    assert_eq!(attributs(&sim.xml, "LinPoly", "QtyVertices")[0].parse::<usize>().unwrap(), m["carte"]["contour"].as_liste().unwrap().len());
    assert_eq!(attributs(&sim.xml, "LinPoly", "Priority")[0], "1");
}

#[test]
fn enregistrements_et_champ_lointain() {
    let (m, f) = generer(&doc("banc-0047"));
    assert_eq!(noms(&f.xml, "DumpBox"), ["J"]);
    assert_eq!((attributs(&f.xml, "DumpBox", "DumpType"), attributs(&f.xml, "DumpBox", "SubSampling")), (vec!["12".to_string()], vec!["2,2,2".to_string()]));
    assert!(f.xml.contains("<FD_Samples>2450000000</FD_Samples>"));
    let _ = m;
    let (_, t) = generer(&doc("banc-0048"));
    assert!(!t.xml.contains("FD_Samples") && attributs(&t.xml, "DumpBox", "DumpType").iter().all(|v| v.parse::<i64>().unwrap() < 10));

    // la boite de champ lointain : DANS la boite de calcul, HORS de la PML
    let (m, sim) = generer(&doc("f1-0019"));
    assert_eq!(noms(&sim.xml, "DumpBox"), ["nf2ff_E", "nf2ff_H"]);
    assert_eq!(sim.nf2ff.len(), 6);
    assert_eq!(sim.nf2ff[5], ("nf2ff_E_5.h5".to_string(), "nf2ff_H_5.h5".to_string()));
    let x = roxmltree::Document::parse(&sim.xml).unwrap();
    let e = x.descendants().find(|n| n.attribute("Name") == Some("nf2ff_E")).unwrap();
    assert_eq!((e.attribute("DumpType"), e.attribute("DumpMode"), e.attribute("FileType")), (Some("0"), Some("1"), Some("1")));
    let boites: Vec<_> = e.descendants().filter(|n| n.has_tag_name("Box")).collect();
    assert_eq!(boites.len(), 6);
    let pml = m["boite"]["pml"].as_i64().unwrap() as usize;
    for (axe, cle) in ["x", "y", "z"].iter().zip(["X", "Y", "Z"]) {
        let l: Vec<f64> = m["maillage"][*axe].as_liste().unwrap().iter().map(|v| xml::lit(v.as_f64().unwrap(), 6)).collect();
        for b in &boites {
            for p in b.children().filter(|n| n.is_element()) {
                let v: f64 = p.attribute(cle).unwrap().parse().unwrap();
                assert!(v == l[pml + 1] || v == l[l.len() - 2 - pml], "{axe} {v}");
            }
        }
    }
}

#[test]
fn plusieurs_ports() {
    // DEUX PORTS NE SONT PAS DEUX SIMULATIONS : un seul excite, l'autre est pose en charge.
    let (_, s) = generer(&doc("banc-0049"));
    assert_eq!(noms(&s.xml, "LumpedElement"), ["port_resist_1", "port_resist_2"]);
    assert_eq!(noms(&s.xml, "Excitation"), ["port_excite_1"]);
    assert_eq!(noms(&s.xml, "ProbeBox"), ["port_ut_1", "port_it_1", "port_ut_2", "port_it_2"]);
    assert_eq!(s.ports.iter().map(|p| p.excite).collect::<Vec<_>>(), [true, false]);
    // UN RESEAU : les ports excites emettent ensemble.
    let (_, s) = generer(&doc("banc-0051"));
    assert_eq!(noms(&s.xml, "Excitation"), ["port_excite_1", "port_excite_2"]);
    assert_eq!(attributs(&s.xml, "Excitation", "Delay"), ["0", "0"]);
    // LE DEPHASAGE EST UN RETARD. Port 2 en avance de 90 deg : c'est le port 1 qui attend.
    let (m, s) = generer(&doc("banc-0052"));
    let retards = attributs(&s.xml, "Excitation", "Delay");
    let r1 = m["ports"][0]["retard_s"].as_f64().unwrap();
    assert!(r1 > 0.0 && (retards[0].parse::<f64>().unwrap() - r1).abs() < 1e-6 * r1 && retards[1] == "0", "{retards:?}");
}

/// Le document, son premier port retouche.
fn port_retouche(nom: &str, champs: &[(&str, Json)]) -> Json {
    let mut d = doc(nom);
    if let Json::Objet(o) = &mut d {
        if let Some(Json::Liste(t)) = o.get_mut("ports") {
            if let Json::Objet(p) = &mut t[0] {
                for (c, v) in champs {
                    p.insert((*c).into(), v.clone());
                }
            }
        }
    }
    d
}

#[test]
fn port_etale_et_port_coplanaire() {
    // LE PORT S'ETALE en travers de la piste, sur les lignes deja posees ; trop large, il s'arrete au cuivre (38 mm).
    let large = |w: f64| {
        let (m, _) = generer(&port_retouche("banc-0049", &[("dir", "z".into()), ("w", w.into()), ("l", 0.01.into())]));
        let p = &m["ports"][0];
        assert!(p["y1"].as_f64() == p["y2"].as_f64(), "{p:?}");
        (p["x2"].as_f64().unwrap() - p["x1"].as_f64().unwrap(), m["maillage"]["x"].clone())
    };
    let (fil, piste, trop) = (large(1.0), large(5.0), large(60.0));
    assert!(fil.0 == 0.0 && piste.0 > 4.0 && piste.0 <= 5.001, "{} {}", fil.0, piste.0);
    assert!(trop.0 > 30.0 && trop.0 <= 38.001, "{}", trop.0);
    assert!(fil.1 == piste.1, "la maille a bouge");
    // LE PORT COPLANAIRE : deux bras opposes, de 2R chacun, mesures ensemble.
    let (m, s) = generer(&port_retouche("banc-0049", &[("dir", "x".into()), ("cpw", true.into())]));
    let p = &m["ports"][0];
    assert!(p["x1"].as_f64().unwrap() > p["bras2"]["x1"].as_f64().unwrap() && p["x2"].as_f64().unwrap() > p["x1"].as_f64().unwrap()
            && p["bras2"]["x2"].as_f64().unwrap() < p["bras2"]["x1"].as_f64().unwrap(), "{p:?}");
    assert_eq!(noms(&s.xml, "LumpedElement"), ["port_resist_1A", "port_resist_1B", "port_resist_2"]);
    assert_eq!(noms(&s.xml, "Excitation"), ["port_excite_1A", "port_excite_1B"]);
    assert_eq!(s.ports[0].u, ["port_ut_1A", "port_ut_1B"]);
    let r = attributs(&s.xml, "LumpedElement", "R");
    assert_eq!(r[0].parse::<f64>().unwrap(), 2.0 * r[2].parse::<f64>().unwrap());
}

#[test]
fn port_microruban() {
    let (m, s) = generer(&doc("banc-0100"));
    let q = &m["port"]["msl"];
    assert_eq!(noms(&s.xml, "Metal").iter().filter(|n| *n == "msl_1").count(), 1);
    assert_eq!(noms(&s.xml, "ProbeBox"), ["port_ut_1A", "port_ut_1B", "port_ut_1C", "port_it_1A", "port_it_1B"]);
    match &s.ports[0].genre {
        GenrePort::Microruban { u_delta, i_delta, plan, deport } => {
            let longueur = (q["fin"].as_f64().unwrap() - q["debut"].as_f64().unwrap()).abs();
            assert!((deport - longueur).abs() < 1e-6 && *plan > 0.0 && *plan < longueur);
            assert!(u_delta[0] != 0.0 && u_delta[0].signum() == u_delta[1].signum() && (i_delta - 0.5 * (u_delta[0] + u_delta[1])).abs() < 1e-12);
        }
        g => panic!("{g:?}"),
    }
    // « maillage » : les lignes du MSLPort sous un port localise
    let mut d = doc("banc-0100");
    if let Json::Objet(o) = &mut d {
        if let Json::Objet(p) = &mut o["port"] {
            p.insert("msl".into(), "maillage".into());
        }
    }
    let (_, loc) = generer(&d);
    assert!(noms(&loc.xml, "ProbeBox") == ["port_ut_1", "port_it_1"] && matches!(loc.ports[0].genre, GenrePort::Localise { .. }));
}

#[test]
fn fils_banc_et_export() {
    modele::regler_fils(0);
    let d = doc("banc-0001");
    let e = antenne::script(&d).unwrap();
    assert_eq!(e["nom"].as_str(), Some("patch-2450_openems.xml"));
    assert!(e["script"].as_str().unwrap().starts_with("<?xml") && e["estimation"]["cellules"].as_i64().is_some() && e["avis"].as_liste().is_some());
    // a zero, le choix reste a openEMS, et le lisez-moi le dit
    let lm = e["lisez_moi"].as_str().unwrap();
    assert!(lm.contains("openEMS patch-2450_openems.xml -vvv") && !lm.contains("--numThreads=") && lm.contains("tatonne"));
    modele::regler_fils(4);
    let lm = antenne::script(&d).unwrap();
    assert!(lm["lisez_moi"].as_str().unwrap().contains("openEMS patch-2450_openems.xml --numThreads=4 -vvv"));
    modele::regler_fils(0);
    // le banc : une vraie antenne (bords absorbants, cuivre, substrat), 500 pas
    let (b, cellules) = xml::generer_banc().unwrap();
    let x = roxmltree::Document::parse(&b).unwrap();
    assert_eq!(b.matches("\"PML_8\"").count(), 6);
    assert!(b.contains("<ConductingSheet ") && b.contains("<Material ") && !b.contains("<DumpBox "));
    assert!((400_000..900_000).contains(&cellules), "{cellules}");
    let fdtd = x.descendants().find(|n| n.has_tag_name("FDTD")).unwrap();
    assert_eq!(fdtd.attribute("NumberOfTimesteps"), Some("500"));
    // un document que le modele refuse est refuse a l'export aussi
    assert!(antenne::script(&Json::Nul).is_err());
    // les chiffrages sans lancement
    let bal = antenne::balayage(&doc("banc-0066")).unwrap();
    assert!(bal["points"][0]["cellules"].as_i64().is_some() && bal["points"][0].get("modele").is_none());
    let ts = antenne::tableau_s(&doc("banc-0053")).unwrap();
    assert_eq!(ts["colonnes"].as_liste().unwrap().len(), 2);
}

/// Quatre couches : l'antenne sur L1, la masse pleine sur L2, L3 et L4.
fn quatre_couches(port: &str) -> Json {
    let texte = r#"{"nom":"via.xml","unite":"mm","modele_cuivre":"feuille","empilage":[
        {"nom":"L1","cuivre":true,"ep":0.035,"seq":1},{"nom":"D1","cuivre":false,"ep":0.335,"er":4.3,"df":0.02,"seq":2},
        {"nom":"L2","cuivre":true,"ep":0.035,"seq":3},{"nom":"D2","cuivre":false,"ep":0.675,"er":4.3,"df":0.02,"seq":4},
        {"nom":"L3","cuivre":true,"ep":0.035,"seq":5},{"nom":"D3","cuivre":false,"ep":0.335,"er":4.3,"df":0.02,"seq":6},
        {"nom":"L4","cuivre":true,"ep":0.035,"seq":7}],
      "cuivre":[{"couche":"L1","polys":[{"o":[10,10,40,10,40,40,10,40]}]},
        {"couche":"L2","polys":[{"m":1,"o":[0,0,50,0,50,50,0,50]}]},{"couche":"L3","polys":[{"m":1,"o":[0,0,50,0,50,50,0,50]}]},
        {"couche":"L4","polys":[{"m":1,"o":[0,0,50,0,50,50,0,50]}]}],
      "vias":VIAS,"bande":{"f1":2e9,"f2":3e9,"fcible":2.45e9},"nf2ff":{"actif":false},
      "ports":[{"type":"localise","dir":"z","x":20,"y":25,"R":50,"de":"L1","excite":true,PORT}]}"#;
    json_depuis_texte(&texte.replace("PORT", port).replace("VIAS", "[]")).unwrap()
}

#[test]
fn port_a_via_traversant_isole() {
    let graves = |m: &Json| m["avis"].as_liste().unwrap().iter().filter(|a| a["rang"] == "grave".into())
        .map(|a| a["titre"].as_str().unwrap().to_string()).filter(|t| t.contains("port")).collect::<Vec<_>>();
    let via = r#""via":{"percage":0.3,"pastille":0.6,"isolement":1.2}"#;
    let (m, s) = generer(&quatre_couches(&format!(r#""a":"L4",{via}"#)));
    let (p, c) = (&m["ports"][0], |q: &Json, k: &str| q[k].as_f64().unwrap());
    // la source est dans l'anneau de L4, de la pastille (0,3) a la masse (0,6)
    assert_eq!((p["dir"].as_str(), c(p, "x1"), c(p, "x2"), c(p, "z1")), (Some("x"), 20.3, 20.6, 0.0));
    // toutes les couches sont percees sauf celle de l'antenne, et le via va d'une face a l'autre
    let x = roxmltree::Document::parse(&s.xml).unwrap();
    let perces: Vec<_> = x.descendants().filter(|n| n.has_tag_name("Polygon") && n.attribute("Priority") == Some("15"))
        .map(|n| n.attribute("Elevation").unwrap().parse::<f64>().unwrap()).collect();
    let mut attendu: Vec<f64> = m["conducteurs"].as_liste().unwrap().iter().filter(|k| k["nom"] != "L1".into()).map(|k| c(k, "z0")).collect();
    attendu.sort_by(f64::total_cmp);
    let mut tries = perces.clone();
    tries.sort_by(f64::total_cmp);
    assert_eq!(tries, attendu);
    let met = x.descendants().find(|n| n.attribute("Name") == Some("port_via_1")).unwrap();
    let cyl = met.descendants().find(|n| n.has_tag_name("Cylinder")).unwrap();
    assert_eq!((cyl.attribute("Priority"), cyl.attribute("Radius")), (Some("20"), Some("0.15")));
    assert_eq!(met.descendants().filter(|n| n.has_tag_name("Polygon")).count(), 2); // L1 et L4
    // une ligne de maillage sur chaque rayon
    let mx: Vec<f64> = m["maillage"]["x"].as_liste().unwrap().iter().map(|v| v.as_f64().unwrap()).collect();
    for v in [19.4, 19.7, 19.85, 20.0, 20.15, 20.3, 20.6] {
        assert!(mx.iter().any(|l| (l - v).abs() < 1e-6), "{v}");
    }
    assert_eq!(graves(&m), Vec::<String>::new());
    // vers L3, le via debouche quand meme en face arriere : trois pastilles, L4 percee
    let (_, s3) = generer(&quatre_couches(&format!(r#""a":"L3",{via}"#)));
    let x3 = roxmltree::Document::parse(&s3.xml).unwrap();
    let met = x3.descendants().find(|n| n.attribute("Name") == Some("port_via_1")).unwrap();
    assert_eq!(met.descendants().filter(|n| n.has_tag_name("Polygon")).count(), 3);
    // cotes refusees, autre via trop pres, port hors de l'antenne
    let e = modele::normaliser(&quatre_couches(r#""a":"L4","via":{"percage":0.7,"pastille":0.6,"isolement":1.2}"#)).err().unwrap();
    assert!(e.message.contains("Cotes du via"), "{}", e.message);
    let vias = json_depuis_texte(r#"[{"x":20.7,"y":25,"d":0.3,"de":"L1","a":"L4"}]"#).unwrap();
    let (m, _) = generer(&avec(quatre_couches(&format!(r#""a":"L4",{via}"#)), "vias", vias));
    assert!(graves(&m).iter().any(|t| t.contains("trop pres")), "{:?}", graves(&m));
    let (m, _) = generer(&quatre_couches(&format!(r#""a":"L4","x":45,{via}"#)));
    assert!(graves(&m).iter().any(|t| t.contains("ne part pas de l'antenne")), "{:?}", graves(&m));
}

#[test]
fn sens_du_port_et_fentes_inegales() {
    // INVERSER LE SENS : la source et les deux sondes se retournent ensemble.
    let (_, d) = generer(&quatre_couches(r#""a":"L2""#));
    let (_, i) = generer(&quatre_couches(r#""a":"L2","inverse":true"#));
    assert_eq!((attributs(&d.xml, "Excitation", "Excite"), attributs(&i.xml, "Excitation", "Excite")),
               (vec!["0,0,-1".to_string()], vec!["0,0,1".to_string()]));
    assert_eq!((&attributs(&d.xml, "ProbeBox", "Weight")[1], &attributs(&i.xml, "ProbeBox", "Weight")[1]), (&"1".to_string(), &"-1".to_string()));
    // DEUX FENTES INEGALES : chaque bras du port coplanaire a la sienne.
    let (m, _) = generer(&port_retouche("banc-0049", &[("dir", "x".into()), ("cpw", true.into()), ("ecart", 0.2.into()), ("ecart2", 0.5.into())]));
    let (p, l) = (&m["ports"][0], |q: &Json| (q["x2"].as_f64().unwrap() - q["x1"].as_f64().unwrap()).abs());
    assert!((l(p) - 0.2).abs() < 1e-6 && (l(&p["bras2"]) - 0.5).abs() < 1e-6, "{p:?}");
}

/// Un via qui tombe entre les lignes du maillage est elargi jusqu'au noeud le plus proche (sinon
/// openEMS l'ignore sans le dire) ; un via deja vu garde son rayon.
#[test]
fn chaque_via_touche_le_maillage() {
    let vias = (0..60).map(|i| obj! {"x" => 1.0 + 0.37 * i as f64, "y" => 5.0 + 0.23 * i as f64, "d" => 0.9}).collect();
    let (_, sim) = generer(&avec(doc("banc-0047"), "vias", Json::Liste(vias)));
    let x = roxmltree::Document::parse(&sim.xml).unwrap();
    let lignes = |n: &str| -> Vec<f64> { x.descendants().find(|e| e.has_tag_name(n)).unwrap().text().unwrap().split(',').map(|v| v.parse().unwrap()).collect() };
    let (lx, ly) = (lignes("XLines"), lignes("YLines"));
    let (mut elargis, mut tels) = (0, 0);
    for c in x.descendants().filter(|n| n.has_tag_name("Cylinder")) {
        let r: f64 = c.attribute("Radius").unwrap().parse().unwrap();
        let p = c.children().find(|n| n.has_tag_name("P1")).unwrap();
        let ecart = |l: &[f64], a: &str| { let v: f64 = p.attribute(a).unwrap().parse().unwrap(); l.iter().map(|u| (u - v).abs()).fold(f64::INFINITY, f64::min) };
        let d = ecart(&lx, "X").hypot(ecart(&ly, "Y"));
        assert!(r >= 0.45 && r <= 0.902);
        assert!(d < r || d > 0.9, "via invisible : ecart {d}, rayon {r}");
        if r > 0.45 { elargis += 1 } else if d < r { tels += 1 }
    }
    assert!(elargis > 5 && tels > 5, "{elargis} elargis, {tels} tels quels");
}

/// Le cable de mesure traverse la PML du cote demande, et le champ lointain qu'il fausse est signale.
#[test]
fn un_cable_sort_de_la_simulation() {
    let d = avec(doc("banc-0001"), "nf2ff", obj! {"actif" => true});
    let d = avec(d, "primitives", json_depuis_texte(
        r#"[{"nom":"cable","type":"boite","materiau":"metal","a":[10,10,-1],"b":[13.6,13.6,0],"sort":"z-"}]"#).unwrap());
    let (m, sim) = generer(&d);
    let [_, _, z] = xml::lignes_ecrites(&m);
    let boite = sim.xml.split("Name=\"cable\"").nth(1).unwrap().split("</Box>").next().unwrap();
    assert!(boite.contains(&format!("Z=\"{}\"", xml::_f(z[0], 6))) && boite.contains("Z=\"0\""), "{boite}");
    assert!(m["avis"].as_liste().unwrap().iter().any(|a| a["titre"].as_str().unwrap().contains("cable sort")));
}
