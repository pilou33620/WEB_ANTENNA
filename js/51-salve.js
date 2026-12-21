"use strict";
/* ============================================================================
   LES SALVES — lancement par l'adresse, salve de test A/B et rapport autonome
   ============================================================================
   DEUX MODES, pilotés par l'adresse de la page (sans boîte de confirmation :
   l'adresse vaut accord) :
     - ?salve=fabrique&cartes=150&graine=1&types=ifa,mifa,...
       Appelle apprFabriquer (js/50-apprentissage.js) sans dupliquer sa boucle.
     - ?salve=test&par_type=5&graine=900001
       Tire un lot séparé de cartes jamais vues pour chaque type dont le modèle
       est actif au départ. Le modèle est chargé une fois puis FIGÉ (APPR.gele)
       pour ne pas apprendre de ses propres cartes. Chaque carte est simulée
       deux fois — passe A sans le modèle (APPR.sansModele = true), puis passe B
       avec (false) — avec le même cahier des charges et le même nombre d'essais rapides (choisis en B par l'optimisation bayésienne, si elle est active).

   LE RAPPORT. Un HTML autonome (SVG écrits à la main, sans bibliothèque) et un
   JSON des mêmes chiffres, écrits dans le dossier des projets par la route
   POST /api/projet/rapport-salve : rapport-salve-test-<date>.html et .json.
   Aucune différence n'est annoncée sous SALVE_MIN_CARTES (5 cartes par type).
   ============================================================================ */

const SALVE_DEFAUT_CARTES=300;
const SALVE_DEFAUT_PAR_TYPE=5;
const SALVE_DEFAUT_GRAINE_TEST=900001;
const SALVE_MIN_CARTES=5;            // en dessous, on ne conclut aucune différence
const SALVE_SEUIL_TEMPS=5;           // % d'écart de temps moyen par carte pour conclure
const SALVE_SEUIL_RETOUCHES=0.25;    // simulations complètes par finaliste d'écart pour conclure
const SALVE_SEUIL_CONF=0.2;          // 20 points d'écart de conformité S11 nu

/* ============================================================================
   1. Lecture des paramètres d'adresse
   ============================================================================ */
function salveEntierPositif(brut, defaut){
  if(brut==null||String(brut).trim()==="")return defaut;
  const n=Math.floor(Number(brut));
  return Number.isFinite(n)&&n>0?n:defaut;
}
function salveGraine(brut, defaut){
  if(brut==null||String(brut).trim()==="")return defaut;
  const n=Number(brut);
  return Number.isFinite(n)?Math.trunc(n):defaut;
}

/* Extrait la commande de salve depuis la chaîne de requête (?salve=...) ; null sinon. */
function salveParametres(search){
  if(!search||typeof search!=="string")return null;
  const u=new URLSearchParams(search.charAt(0)==="?"?search.slice(1):search);
  const nom=String(u.get("salve")||"").trim().toLowerCase();
  if(nom==="fabrique"){
    return {nom:"fabrique", cartes:salveEntierPositif(u.get("cartes"), SALVE_DEFAUT_CARTES),
            graine:salveGraine(u.get("graine"), null), types:apprTypesValides(u.get("types"))};
  }
  if(nom==="test"){
    return {nom:"test", par_type:salveEntierPositif(u.get("par_type"), SALVE_DEFAUT_PAR_TYPE),
            graine:salveGraine(u.get("graine"), SALVE_DEFAUT_GRAINE_TEST),
            types:u.has("types")?apprTypesValides(u.get("types")):APPR_FABRIQUE.slice()};
  }
  /* ?salve=reference[&cas=mifa-1,6|ifa-1,6] : les antennes publiées (52-reference.js) */
  /* ?salve=maillage[&cas=…] : le même cas à trois mailles, et l'extrapolation de Richardson */
  if(nom==="reference"||nom==="maillage")return {nom:nom, cas:String(u.get("cas")||"").split("|").map(x=>x.trim()).filter(Boolean)};
  return null;
}

/* Horodatage sans deux-points (interdit dans les noms de fichiers Windows). */
function salveDateFichier(date){
  const d=date instanceof Date?date:new Date(date||Date.now());
  const p=v=>String(v).padStart(2, "0");
  return d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate())+"_"+p(d.getHours())+"-"+p(d.getMinutes())+"-"+p(d.getSeconds());
}

/* ============================================================================
   2. Statistiques et mesures A/B (fonctions pures)
   ============================================================================ */
function salveMoyenne(vals){
  const a=vals.filter(v=>typeof v==="number"&&isFinite(v));
  return a.length?a.reduce((s, v)=>s+v, 0)/a.length:null;
}
function salveMediane(vals){
  const a=vals.filter(v=>typeof v==="number"&&isFinite(v)).sort((x, y)=>x-y);
  if(!a.length)return null;
  const m=a.length>>1;
  return a.length%2?a[m]:(a[m-1]+a[m])/2;
}

/* Regroupe les lignes phase:"complet" d'une carte et d'une passe par finaliste,
   dans l'ordre chronologique où rechDerouler les a lancées : chaque ligne sans `pas`
   ouvre un finaliste, sauf si elle a les mêmes cotes et la même place que la précédente
   (reprise automatique après court-circuit au port dans rechCalcul). */
function salveGrouperFinalistes(lignesComplet){
  const groupes=[];
  let cleAvant="";
  (lignesComplet||[]).forEach(function(l){
    const cle=JSON.stringify([l.cotes||null, l.place||null]);
    if(!l.pas&&(!groupes.length||groupes[groupes.length-1].length>1||cle!==cleAvant)){
      groupes.push([l]);
      cleAvant=cle;
    }else if(groupes.length){
      groupes[groupes.length-1].push(l);
    }else{
      groupes.push([l]);
      cleAvant=cle;
    }
  });
  return groupes;
}

/* Ce que RECH.etat a retenu en fin de recherche : conformité au S11 demandé
   SANS réseau d'adaptation, et S11 au pire de l'antenne nue (dB). */
function salveRetenu(etat, spec){
  const m=etat&&Array.isArray(etat.finalistes)&&etat.meilleur>=0?etat.finalistes[etat.meilleur]:null;
  const f=m&&m.complet&&!m.complet.erreur?m.complet:null;
  const q=f&&f.resume?f.resume:null;
  const reseau=!!(q&&q.reseau);
  const s11Brut=q?(q.reseau&&typeof q.reseau.s11_pire_db_brut==="number"&&isFinite(q.reseau.s11_pire_db_brut)?q.reseau.s11_pire_db_brut
                  :typeof q.s11_pire_db==="number"&&isFinite(q.s11_pire_db)?q.s11_pire_db:null):null;
  const eS11=f&&Array.isArray(f.ecarts)?f.ecarts.find(e=>e.id==="s11"):null;
  const seuil=spec&&typeof spec.s11_db==="number"&&isFinite(spec.s11_db)?spec.s11_db:-10;
  const conformeS11=!!(f&&q&&!reseau&&(eS11&&eS11.ok!=null?eS11.ok:(s11Brut!=null&&s11Brut<=seuil)));
  return {present:!!f, conforme_s11:conformeS11, s11_pire_db:s11Brut, reseau:reseau,
          nom:m&&m.cand?(m.cand.nom||m.cand.id||""):""};
}

/* Calcule les cinq mesures d'une passe ("A" ou "B") sur un lot de cartes appariées. */
function salveMesurerPasse(cartes, passe){
  const erreurs=[], retouches=[], temps=[], s11s=[];
  let confNb=0, confTot=0, completTot=0, completSansRes=0, premiersTot=0, premiersModele=0;
  (cartes||[]).forEach(function(c){
    const p=c[passe];
    if(!p)return;
    const sims=(p.lignes||[]).filter(l=>l&&l.type==="simulation");
    const comps=sims.filter(l=>l.phase==="complet");
    completTot+=comps.length;
    completSansRes+=comps.filter(l=>l.sans_resonance).length;
    /* 1. Erreur de départ : |ln(f0 / fc)| des premiers calculs complets de chaque finaliste */
    comps.filter(l=>!l.pas).forEach(function(l){
      premiersTot++;
      if(l.depart==="modele")premiersModele++;
      if(!l.sans_resonance&&l.f0>0&&l.f1>0&&l.f2>0){
        const fc=(l.f1+l.f2)/2;
        erreurs.push(100*Math.abs(Math.log(l.f0/fc)));
      }
    });
    /* 2. Retouches : nombre de simulations complètes par finaliste jusqu'à la fiche gardée */
    salveGrouperFinalistes(comps).forEach(g=>retouches.push(g.length));
    /* 3. Temps : somme des duree_s par carte */
    const durs=sims.map(l=>l.duree_s).filter(v=>typeof v==="number"&&isFinite(v)&&v>=0);
    if(durs.length)temps.push(durs.reduce((s, v)=>s+v, 0));
    /* 4 & 5. Conformité S11 nu et S11 au pire du retenu */
    const ret=salveRetenu(p.etat, c.spec);
    confTot++;
    if(ret.conforme_s11)confNb++;
    if(ret.s11_pire_db!=null)s11s.push(ret.s11_pire_db);
  });
  return {
    erreur:{moy:salveMoyenne(erreurs), med:salveMediane(erreurs), n:erreurs.length},
    retouches:{moy:salveMoyenne(retouches), med:salveMediane(retouches), n:retouches.length},
    temps:{moy:salveMoyenne(temps), med:salveMediane(temps), total:temps.length?temps.reduce((s, v)=>s+v, 0):null, n:temps.length},
    conformite:{nb:confNb, total:confTot, part:confTot?confNb/confTot:null},
    s11_pire_db:{med:salveMediane(s11s), moy:salveMoyenne(s11s), n:s11s.length},
    sans_resonance:{complet:completSansRes, total:completTot},
    depart_modele:{nb:premiersModele, total:premiersTot}
  };
}

function salveEcarts(A, B){
  const diff=(b, a)=>a!=null&&b!=null?b-a:null;
  const tempsPct=A.temps.moy>0&&B.temps.moy!=null?100*(B.temps.moy-A.temps.moy)/A.temps.moy:null;
  return {
    erreur_moy_pts:diff(B.erreur.moy, A.erreur.moy),
    erreur_med_pts:diff(B.erreur.med, A.erreur.med),
    retouches_moy:diff(B.retouches.moy, A.retouches.moy),
    retouches_gagnees:diff(A.retouches.moy, B.retouches.moy),
    temps_moy_s:diff(B.temps.moy, A.temps.moy),
    temps_pct:tempsPct,
    temps_gagne_pct:tempsPct!=null?-tempsPct:null,
    conformite_pts:A.conformite.part!=null&&B.conformite.part!=null?100*(B.conformite.part-A.conformite.part):null,
    s11_med_db:diff(B.s11_pire_db.med, A.s11_pire_db.med)
  };
}

function salveNb(v, dec){
  if(v==null||!isFinite(v))return "—";
  return Number(v).toFixed(dec==null?1:dec).replace(".", ",").replace("-", "−");
}

/* Conclusion en une phrase pour un type (ou au total) : aucune différence n'est
   annoncée sous SALVE_MIN_CARTES (5 cartes). */
function salveConclure(nCartes, A, B){
  if(nCartes<SALVE_MIN_CARTES){
    return {verdict:"insuffisant",
            texte:"Pas d'effet mesurable ("+nCartes+" carte(s) testée(s) : il en faut au moins "+SALVE_MIN_CARTES+" pour conclure)."};
  }
  const e=salveEcarts(A, B);
  const gT=e.temps_gagne_pct, gR=e.retouches_gagnees, gC=e.conformite_pts!=null?e.conformite_pts/100:null;
  const gainT=gT!=null&&gT>=SALVE_SEUIL_TEMPS, gainR=gR!=null&&gR>=SALVE_SEUIL_RETOUCHES;
  const pireT=gT!=null&&gT<=-SALVE_SEUIL_TEMPS, pireR=gR!=null&&gR<=-SALVE_SEUIL_RETOUCHES;
  const pireC=gC!=null&&gC<=-SALVE_SEUIL_CONF;
  if((gainT||gainR)&&!pireT&&!pireR&&!pireC){
    const parts=[];
    if(gT!=null&&gT>0)parts.push(salveNb(gT, 1)+" % de temps");
    if(gR!=null&&gR>0)parts.push(salveNb(gR, 2)+" retouche(s) par finaliste");
    return {verdict:"gain", texte:"Le modèle fait gagner "+parts.join(" / ")+"."};
  }
  if((pireT||pireR||pireC)&&!gainT&&!gainR){
    const parts=[];
    if(pireT)parts.push("+"+salveNb(-gT, 1)+" % de temps");
    if(pireR)parts.push("+"+salveNb(-gR, 2)+" retouche(s) par finaliste");
    if(pireC)parts.push("conformité "+salveNb(e.conformite_pts, 0)+" pts");
    return {verdict:"pire", texte:"Le modèle fait pire ("+parts.join(", ")+")."};
  }
  return {verdict:"neutre", texte:"Pas d'effet mesurable."};
}

/* Résumé léger d'une carte testée pour le JSON et le tableau de détail du rapport. */
function salveResumeCarte(c){
  const un=function(passe){
    const m=salveMesurerPasse([c], passe), r=salveRetenu(c[passe]&&c[passe].etat, c.spec);
    return {temps_s:m.temps.total, erreur_moy:m.erreur.moy, retouches_moy:m.retouches.moy,
            conforme_s11:r.conforme_s11, s11_pire_db:r.s11_pire_db, reseau:r.reseau,
            depart_modele:m.depart_modele.nb, premiers:m.depart_modele.total,
            sans_resonance:m.sans_resonance.complet, complet_total:m.sans_resonance.total};
  };
  return {carte_test:c.carte_test, motif:c.motif, nom:c.nom||"", f1:c.f1||null, f2:c.f2||null,
          A:un("A"), B:un("B")};
}

/* Assemble le bilan complet de la salve de test (objet JSON autonome). */
function salveAnalyser(meta, cartes, modelesDepart, refusees){
  meta=meta||{}; cartes=cartes||[]; modelesDepart=modelesDepart||{}; refusees=refusees||[];
  const tousMotifs=[...new Set(APPR_FABRIQUE.concat(Object.keys(modelesDepart), cartes.map(c=>c.motif)))];
  const etatsDepart=tousMotifs.map(function(k){
    const m=modelesDepart[k]||{n:0, cartes:0, actif:false, erreur:null, base:null, raison:"aucune donnée au journal"};
    return {motif:k, nom:apprNom(k), actif:!!m.actif, n:m.n||0, cartes:m.cartes||0,
            erreur:m.erreur!=null?+m.erreur.toFixed(2):null, base:m.base!=null?+m.base.toFixed(2):null,
            raison:m.raison||""};
  });
  const demandes=Array.isArray(meta.types_demandes)&&meta.types_demandes.length?meta.types_demandes:APPR_FABRIQUE;
  const actifs=tousMotifs.filter(k=>demandes.includes(k)&&modelesDepart[k]&&modelesDepart[k].actif);
  const nonTestes=etatsDepart.filter(e=>!actifs.includes(e.motif)).map(function(e){
    const hors=e.actif&&!demandes.includes(e.motif);
    return Object.assign({}, e, {raison:hors?"exclu par le paramètre types":(e.raison||"modèle inactif au départ")});
  });
  const parType=actifs.map(function(k){
    const lot=cartes.filter(c=>c.motif===k), ref=refusees.filter(r=>r.motif===k);
    const A=salveMesurerPasse(lot, "A"), B=salveMesurerPasse(lot, "B");
    return {motif:k, nom:apprNom(k), cartes:lot.length, refusees:ref.length,
            A:A, B:B, ecart:salveEcarts(A, B), conclusion:salveConclure(lot.length, A, B)};
  });
  const totA=salveMesurerPasse(cartes, "A"), totB=salveMesurerPasse(cartes, "B");
  const total={cartes:cartes.length, refusees:refusees.length, A:totA, B:totB,
               ecart:salveEcarts(totA, totB), conclusion:salveConclure(cartes.length, totA, totB)};
  return {
    format:"antenne-openems/rapport-salve-test",
    version:1,
    meta:Object.assign({date:new Date().toISOString(), graine:SALVE_DEFAUT_GRAINE_TEST,
                        par_type:SALVE_DEFAUT_PAR_TYPE, types_demandes:demandes.slice(),
                        arret_raison:"", duree_s:null}, meta),
    modeles_depart:etatsDepart,
    par_type:parType,
    total:total,
    non_testes:nonTestes,
    refusees:refusees.slice(),
    cartes:cartes.map(salveResumeCarte)
  };
}

/* ============================================================================
   3. Le rapport HTML autonome (HTML + SVG écrits à la main)
   ============================================================================ */
function salveEsc(t){
  return String(t==null?"":t).replace(/[&<>"]/g, c=>({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;"}[c]));
}
function salveDuree(s){
  if(s==null||!isFinite(s))return "—";
  if(s<90)return Math.round(s)+" s";
  const h=Math.floor(s/3600), m=Math.round((s%3600)/60);
  return h?h+" h "+String(m).padStart(2, "0")+" min":m+" min";
}
function salveSigne(v, dec, unite){
  if(v==null||!isFinite(v))return "—";
  const p=v>0?"+":"";
  return p+salveNb(v, dec)+(unite?" "+unite:"");
}
function salveConfTxt(c){
  if(!c||!c.total||c.part==null)return "—";
  return Math.round(100*c.part)+" % ("+c.nb+"/"+c.total+")";
}

/* Graphique à barres groupées A vs B, en SVG écrit à la main. */
function salveSvgBarres(titre, unite, lignes, lireA, lireB, dec){
  const items=(lignes||[]).map(r=>({nom:r.nom||r.motif, a:lireA(r), b:lireB(r)}))
    .filter(x=>x.a!=null||x.b!=null);
  if(!items.length)return "";
  const W=520, rowH=36, padL=140, padR=66, padT=38, padB=18;
  const H=padT+items.length*rowH+padB;
  const maxV=Math.max(1e-6, Math.max.apply(null, items.flatMap(x=>[x.a||0, x.b||0])))*1.12;
  const bw=W-padL-padR, sx=v=>Math.max(0, v)/maxV*bw;
  let s='<svg viewBox="0 0 '+W+" "+H+'" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="'+salveEsc(titre)+'">'+
    '<rect width="'+W+'" height="'+H+'" fill="#fff" stroke="#d6d9de" rx="4"/>'+
    '<text x="12" y="18" font-weight="600" fill="#1a1d21">'+salveEsc(titre)+'</text>'+
    '<rect x="'+(W-190)+'" y="8" width="10" height="10" fill="#64748b"/>'+
    '<text x="'+(W-176)+'" y="17" fill="#374151">A (sans modèle)</text>'+
    '<rect x="'+(W-86)+'" y="8" width="10" height="10" fill="#1b62c4"/>'+
    '<text x="'+(W-72)+'" y="17" fill="#374151">B (avec)</text>'+
    '<line x1="'+padL+'" y1="'+(padT-4)+'" x2="'+padL+'" y2="'+(H-padB)+'" stroke="#cbd5e1"/>';
  items.forEach(function(it, i){
    const y=padT+i*rowH, va=it.a, vb=it.b;
    const wa=va!=null?sx(va):0, wb=vb!=null?sx(vb):0;
    s+='<text x="'+(padL-8)+'" y="'+(y+17)+'" text-anchor="end" fill="#1a1d21">'+salveEsc(it.nom.slice(0, 20))+'</text>';
    if(va!=null)s+='<rect x="'+padL+'" y="'+(y+2)+'" width="'+wa.toFixed(1)+'" height="11" fill="#64748b" rx="2"/>'+
                   '<text x="'+(padL+wa+5).toFixed(1)+'" y="'+(y+11)+'" fill="#475569">'+salveEsc(salveNb(va, dec)+(unite?" "+unite:""))+'</text>';
    if(vb!=null)s+='<rect x="'+padL+'" y="'+(y+15)+'" width="'+wb.toFixed(1)+'" height="11" fill="#1b62c4" rx="2"/>'+
                   '<text x="'+(padL+wb+5).toFixed(1)+'" y="'+(y+24)+'" fill="#1b62c4">'+salveEsc(salveNb(vb, dec)+(unite?" "+unite:""))+'</text>';
  });
  return s+"</svg>";
}

const SALVE_STYLE=
"*{box-sizing:border-box}body{margin:0;background:#f3f4f6;color:#1a1d21;font:14px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}"+
"main{max-width:1160px;margin:0 auto;padding:28px 32px 48px;background:#fff}"+
"h1{font-size:22px;margin:0 0 2px}h2{font-size:16px;margin:28px 0 10px;padding-bottom:5px;border-bottom:2px solid #1a1d21}"+
"p{margin:6px 0}.sous{color:#6b7280;font-size:13px}"+
".verdict{margin:16px 0 10px;padding:14px 18px;border-left:8px solid;border-radius:4px}"+
".verdict b.t{display:block;font-size:20px;line-height:1.25}"+
".verdict.gain{background:#e8f5ec;border-color:#15803d}.verdict.gain b.t{color:#15803d}"+
".verdict.pire{background:#fdecea;border-color:#b42318}.verdict.pire b.t,.non{color:#b42318}"+
".verdict.neutre,.verdict.insuffisant{background:#fff4e0;border-color:#b45309}.verdict.neutre b.t,.verdict.insuffisant b.t{color:#b45309}"+
".tab{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:13px;margin:6px 0}"+
"th,td{border:1px solid #d6d9de;padding:5px 8px;text-align:left;vertical-align:top}"+
"th{background:#f3f4f6;font-weight:600}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}"+
"tr.total td{background:#eef4fd;font-weight:600}.oui{color:#15803d;font-weight:600}.neutre{color:#6b7280}"+
".fig{display:flex;flex-wrap:wrap;gap:16px;margin:10px 0}.fig>div{flex:1 1 340px;min-width:0}"+
"svg{width:100%;height:auto;display:block}svg text{font:11px system-ui,sans-serif}"+
".note-bloc{background:#f8f9fb;border:1px solid #d6d9de;border-radius:4px;padding:10px 14px;margin:8px 0}"+
".outils{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}"+
"button{font:inherit;padding:6px 12px;border:1px solid #1a1d21;border-radius:4px;background:#fff;cursor:pointer}"+
"button:hover{background:#1a1d21;color:#fff}"+
"@media print{body{background:#fff}main{padding:0;max-width:none}.outils{display:none}h2{break-after:avoid}table,svg,.verdict{break-inside:avoid}}";

function salveRapportHtml(bilan){
  const esc=salveEsc, meta=bilan.meta||{}, tot=bilan.total||{}, parType=bilan.par_type||[];
  const nonTestes=bilan.non_testes||[], refusees=bilan.refusees||[], modeles=bilan.modeles_depart||[];
  const conclTot=tot.conclusion||{verdict:"insuffisant", texte:"Aucune carte testée."};
  const clsVerdict=v=>v==="gain"?"oui":v==="pire"?"non":"neutre";
  let dateLisible=meta.date||"—";
  try{ const d=new Date(meta.date); if(!isNaN(d))dateLisible=d.toLocaleString("fr-FR", {dateStyle:"long", timeStyle:"short"}); }catch(_){}

  let h='<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<title>Salve de test du modèle appris — rapport</title><style>'+SALVE_STYLE+'</style></head><body><main>'+
    '<h1>Salve de test du modèle appris — comparaison A / B</h1>'+
    '<p class="sous">Exécutée le '+esc(dateLisible)+' · graine <b>'+esc(meta.graine)+'</b> · objectif '+esc(meta.par_type)+' carte(s) par type actif'+
    (meta.duree_s!=null?' · durée totale '+esc(salveDuree(meta.duree_s)):'')+' · Antenne openEMS</p>'+
    '<div class="verdict '+esc(conclTot.verdict)+'"><b class="t">Bilan global ('+esc(tot.cartes||0)+' carte(s) testée(s), '+esc(tot.refusees||0)+' refusée(s))</b>'+
    esc(conclTot.texte)+(meta.arret_raison?'<br><b class="non">Arrêt anticipé :</b> '+esc(meta.arret_raison):'')+'</div>'+
    '<div class="outils"><button type="button" id="bJson">Exporter .json</button><button type="button" onclick="print()">Imprimer</button></div>';

  /* 1. Tableau principal A vs B par type puis au total */
  const ligneMesure=function(nom, r, cls){
    const A=r.A, B=r.B, E=r.ecart;
    const errTxt=x=>x.erreur.moy!=null?salveNb(x.erreur.moy, 1)+" % (méd. "+salveNb(x.erreur.med, 1)+" %)":"—";
    const errEc=E.erreur_moy_pts!=null?salveSigne(E.erreur_moy_pts, 1, "pts"):"—";
    const retEc=E.retouches_moy!=null?salveSigne(E.retouches_moy, 2):"";
    const tmpEc=E.temps_pct!=null?salveSigne(E.temps_pct, 1, "%"):"—";
    const confEc=E.conformite_pts!=null?salveSigne(E.conformite_pts, 0, "pts"):"—";
    const s11Ec=E.s11_med_db!=null?salveSigne(E.s11_med_db, 1, "dB"):"—";
    return '<tr'+(cls?' class="'+cls+'"':'')+'>'+
      '<td><b>'+esc(nom)+'</b></td>'+
      '<td class="n">'+r.cartes+(r.refusees?' <span class="sous">('+r.refusees+' ref.)</span>':'')+'</td>'+
      '<td class="n">'+esc(errTxt(A))+'</td><td class="n">'+esc(errTxt(B))+'</td><td class="n">'+esc(errEc)+'</td>'+
      '<td class="n">'+esc(salveNb(A.retouches.moy, 2))+'</td><td class="n">'+esc(salveNb(B.retouches.moy, 2))+'</td><td class="n">'+esc(retEc||"—")+'</td>'+
      '<td class="n">'+esc(salveDuree(A.temps.moy))+'</td><td class="n">'+esc(salveDuree(B.temps.moy))+'</td><td class="n">'+esc(tmpEc)+'</td>'+
      '<td class="n">'+esc(salveConfTxt(A.conformite))+'</td><td class="n">'+esc(salveConfTxt(B.conformite))+'</td><td class="n">'+esc(confEc)+'</td>'+
      '<td class="n">'+esc(salveNb(A.s11_pire_db.med, 1))+'</td><td class="n">'+esc(salveNb(B.s11_pire_db.med, 1))+'</td><td class="n">'+esc(s11Ec)+'</td>'+
      '<td class="'+clsVerdict(r.conclusion.verdict)+'">'+esc(r.conclusion.texte)+'</td></tr>';
  };
  h+='<h2>1. Mesures A (sans modèle) contre B (avec modèle)</h2>';
  if(parType.length){
    h+='<div class="tab"><table><thead><tr>'+
      '<th rowspan="2">Type</th><th rowspan="2" class="n">Cartes</th>'+
      '<th colspan="3">Erreur de départ |ln(f₀/fc)|</th>'+
      '<th colspan="3">Retouches (sims / fin.)</th>'+
      '<th colspan="3">Temps / carte</th>'+
      '<th colspan="3">Conformité S11 nu</th>'+
      '<th colspan="3">S11 pire méd. (dB)</th>'+
      '<th rowspan="2">Conclusion</th></tr><tr>'+
      '<th class="n">A</th><th class="n">B</th><th class="n">Écart</th>'+
      '<th class="n">A</th><th class="n">B</th><th class="n">Écart</th>'+
      '<th class="n">A</th><th class="n">B</th><th class="n">Écart</th>'+
      '<th class="n">A</th><th class="n">B</th><th class="n">Écart</th>'+
      '<th class="n">A</th><th class="n">B</th><th class="n">Écart</th></tr></thead><tbody>'+
      parType.map(r=>ligneMesure(r.nom, r, "")).join("")+
      ligneMesure("Total", tot, "total")+'</tbody></table></div>'+
      '<p class="sous">Écart = B − A (pour l\'erreur, les retouches, le temps et le S11 en dB, un nombre négatif est meilleur ; pour la conformité, un nombre positif est meilleur). '+
      'Le modèle est resté figé pendant toute la salve. Passe A : '+esc(tot.A.depart_modele.nb)+'/'+esc(tot.A.depart_modele.total)+' finaliste(s) avec depart="modele" ; '+
      'passe B : '+esc(tot.B.depart_modele.nb)+'/'+esc(tot.B.depart_modele.total)+'.</p>';
    /* Transparence sur les simulations sans résonance (brin, hélice…) */
    const srA=tot.A.sans_resonance, srB=tot.B.sans_resonance;
    if(srA.complet>0||srB.complet>0){
      h+='<div class="note-bloc"><b>Simulations complètes sans résonance mesurée (<code>sans_resonance: true</code>) :</b> '+
         srA.complet+' / '+srA.total+' en passe A, '+srB.complet+' / '+srB.total+' en passe B. '+
         'Ces calculs n\'entrent pas dans l\'erreur de départ (pas de f₀ réel ; cas fréquent sur le brin et l\'hélice, qui résonnent rarement seuls sans réseau d\'adaptation).</div>';
    }
    /* Graphiques SVG */
    const g1=salveSvgBarres("Erreur de départ moyenne (%)", "%", parType, r=>r.A.erreur.moy, r=>r.B.erreur.moy, 1);
    const g2=salveSvgBarres("Simulations complètes par finaliste", "", parType, r=>r.A.retouches.moy, r=>r.B.retouches.moy, 2);
    const g3=salveSvgBarres("Temps moyen par carte (s)", "s", parType, r=>r.A.temps.moy, r=>r.B.temps.moy, 0);
    if(g1||g2||g3){
      h+='<h2>2. Comparaison visuelle A / B</h2><div class="fig">'+
         [g1, g2, g3].filter(Boolean).map(g=>'<div>'+g+'</div>').join("")+'</div>';
    }
  }else{
    h+='<p class="note-bloc">Aucun type d\'antenne n\'avait de modèle actif au départ : aucune comparaison A/B n\'a pu être menée. Voir l\'état des modèles ci-dessous.</p>';
  }

  /* État des modèles au départ et types non testés */
  h+='<h2>'+(parType.length?3:2)+'. État des modèles au départ (modèle figé)</h2>'+
     '<div class="tab"><table><thead><tr><th>Type</th><th>Statut</th><th class="n">Simulations (n)</th><th class="n">Cartes</th>'+
     '<th class="n">Erreur modèle (%)</th><th class="n">Base essai rapide (%)</th><th>Raison / remarque</th></tr></thead><tbody>'+
     modeles.map(function(m){
       const nt=nonTestes.find(x=>x.motif===m.motif);
       const statut=nt?'<span class="non">non testé</span>':'<span class="oui">testé (actif)</span>';
       return '<tr><td><b>'+esc(m.nom)+'</b> <span class="sous">('+esc(m.motif)+')</span></td><td>'+statut+'</td>'+
              '<td class="n">'+esc(m.n)+'</td><td class="n">'+esc(m.cartes)+'</td>'+
              '<td class="n">'+esc(salveNb(m.erreur, 1))+'</td><td class="n">'+esc(salveNb(m.base, 1))+'</td>'+
              '<td>'+esc(nt?nt.raison:"actif au départ")+'</td></tr>';
     }).join("")+'</tbody></table></div>';

  /* Cartes testées et refusées */
  h+='<h2>'+(parType.length?4:3)+'. Cartes testées et cartes refusées</h2>'+
     '<p><b>'+esc(tot.cartes||0)+'</b> carte(s) comparée(s) en passes A et B ; <b>'+esc(refusees.length)+'</b> carte(s) refusée(s) ou interrompue(s).</p>';
  if(refusees.length){
    h+='<div class="tab"><table><thead><tr><th class="n">#</th><th>Type</th><th>Carte</th><th>Raison du refus</th></tr></thead><tbody>'+
       refusees.map(r=>'<tr><td class="n">'+esc(r.carte_test)+'</td><td>'+esc(apprNom(r.motif))+'</td><td>'+esc(r.nom||"—")+'</td><td>'+esc(r.raison||"—")+'</td></tr>').join("")+
       '</tbody></table></div>';
  }else{
    h+='<p class="sous">Aucune carte refusée.</p>';
  }
  if((bilan.cartes||[]).length){
    h+='<div class="tab"><table><thead><tr><th class="n">#</th><th>Type</th><th>Carte</th>'+
       '<th class="n">Err. A (%)</th><th class="n">Err. B (%)</th><th class="n">Ret. A</th><th class="n">Ret. B</th>'+
       '<th class="n">Temps A</th><th class="n">Temps B</th><th>Conf. A</th><th>Conf. B</th>'+
       '<th class="n">S11 A (dB)</th><th class="n">S11 B (dB)</th></tr></thead><tbody>'+
       bilan.cartes.map(c=>'<tr><td class="n">'+esc(c.carte_test)+'</td><td>'+esc(apprNom(c.motif))+'</td><td>'+esc(c.nom)+'</td>'+
         '<td class="n">'+esc(salveNb(c.A.erreur_moy, 1))+'</td><td class="n">'+esc(salveNb(c.B.erreur_moy, 1))+'</td>'+
         '<td class="n">'+esc(salveNb(c.A.retouches_moy, 2))+'</td><td class="n">'+esc(salveNb(c.B.retouches_moy, 2))+'</td>'+
         '<td class="n">'+esc(salveDuree(c.A.temps_s))+'</td><td class="n">'+esc(salveDuree(c.B.temps_s))+'</td>'+
         '<td>'+(c.A.conforme_s11?'<span class="oui">oui</span>':'<span class="non">non</span>')+'</td>'+
         '<td>'+(c.B.conforme_s11?'<span class="oui">oui</span>':'<span class="non">non</span>')+'</td>'+
         '<td class="n">'+esc(salveNb(c.A.s11_pire_db, 1))+'</td><td class="n">'+esc(salveNb(c.B.s11_pire_db, 1))+'</td></tr>').join("")+
       '</tbody></table></div>';
  }

  /* Export JSON autonome embarqué dans le HTML */
  const nomJson="rapport-salve-test-"+salveDateFichier(meta.date)+".json";
  h+='<script type="application/json" id="salveJson">'+JSON.stringify(bilan).replace(/</g, "\\u003c")+'</script>'+
     '<script>(function(){var b=document.getElementById("bJson");if(!b)return;b.onclick=function(){'+
     'var a=document.createElement("a");a.href=URL.createObjectURL(new Blob([document.getElementById("salveJson").textContent],{type:"application/json;charset=utf-8"}));'+
     'a.download='+JSON.stringify(nomJson)+';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(a.href);},10000);};})();</script>';
  return h+"</main></body></html>";
}

/* ============================================================================
   4. Exécution de la salve de test A/B
   ============================================================================ */
/* Garde l'essentiel de RECH.etat sans les courbes complètes (qui pèsent des Mo en mémoire). */
function salveEtatLeger(etat){
  if(!etat)return null;
  return {phase:etat.phase, meilleur:etat.meilleur,
          finalistes:(etat.finalistes||[]).map(f=>({
            cand:f.cand?{id:f.cand.id, nom:f.cand.nom, motif:f.cand.motif, techno:f.cand.techno, pas:f.cand.pas||null, depart:f.cand.depart||null}:null,
            complet:f.complet?{conforme:!!f.complet.conforme, erreur:f.complet.erreur||null, note:f.complet.note,
                               ecarts:f.complet.ecarts||[], resume:f.complet.resume||null}:null
          }))};
}

/* Clone l'état des modèles au départ (sans les poids internes, inutiles au rapport). */
function salveModelesSnapshot(){
  const out={};
  Object.keys(APPR.modeles||{}).forEach(function(k){
    const m=APPR.modeles[k]||{};
    out[k]={n:m.n||0, cartes:m.cartes||0, actif:!!m.actif, erreur:m.erreur!=null?m.erreur:null,
            base:m.base!=null?m.base:null, raison:m.raison||""};
  });
  return out;
}

/* Lance la salve de test : `opts` = {par_type, graine, types, pause_ms, seuil_disque}. */
async function salveTest(opts){
  opts=opts||{};
  if(APPR.fabrique||APPR.test||RECH_C.enCours)return null;
  const parType=salveEntierPositif(opts.par_type, SALVE_DEFAUT_PAR_TYPE);
  const graine=salveGraine(opts.graine, SALVE_DEFAUT_GRAINE_TEST);
  const types=opts.types?apprTypesValides(opts.types):APPR_FABRIQUE.slice();
  const pauseMs=opts.pause_ms!=null?opts.pause_ms:30000;
  const garde=JSON.stringify({spec:RECH.spec, zone:RECH.zone}), demander=window.confirm;
  const debutMs=Date.now(), debutIso=new Date(debutMs).toISOString();
  const cartes=[], refusees=[];
  let modelesDepart={}, arretRaison="", fichiers=null;
  APPR.arretMsg="";
  if(typeof RECH_UI!=="undefined")RECH_UI.msg="";
  if(typeof RECH_C!=="undefined")RECH_C.stop=false;
  APPR.test={fait:0, total:0, motif:"", passe:"", lignes:0, graine:graine, par_type:parType};
  try{
    try{ await prjFermer(); }catch(_){}
    APPR.gele=false;
    APPR.sansModele=false;
    await apprCharger();
    modelesDepart=salveModelesSnapshot();
    /* Le modèle est figé pour toute la durée du test : rechLancer appelle apprCharger,
       qui ne doit plus rien relire sinon le test apprendrait de ses propres cartes. */
    APPR.gele=true;
    const actifs=types.filter(m=>[APPR.modeles[m], (APPR.modeles[m]||{}).courbe, (APPR.modeles[m]||{}).choix].some(q=>q&&q.actif));      // l'un des trois modèles du type
    APPR.test.total=actifs.length*parType;
    if(typeof rechRendre==="function")rechRendre();
    window.confirm=()=>true;
    const h=apprAlea(graine);
    let numCarte=0;

    const jouerPasse=async function(c, motif, passe, num){
      APPR.sansModele=(passe==="A");
      APPR.salve={nom:"test", passe:passe, carte_test:num};
      Object.assign(APPR.test, {motif:motif, passe:passe});
      const lignes=[];
      APPR.surJournal=function(ls){ lignes.push.apply(lignes, ls); };
      try{
        await apprPreparerCarte(c, motif);
        if(RECH_C.stop)return {statut:"stop"};
        const specSnap=JSON.parse(JSON.stringify(RECH.spec));
        try{ await rechLancer(true); }
        catch(err){ return {statut:"refuse", raison:String(err&&err.message||err).split("\n")[0]}; }
        if(RECH_C.stop)return {statut:"stop"};
        if(!RECH.etat||RECH.etat.phase!=="fini")
          return {statut:"interrompu", raison:"recherche interrompue sans arrêt volontaire (serveur injoignable)"};
        return {statut:"ok", lignes:lignes, etat:salveEtatLeger(RECH.etat), spec:specSnap};
      }finally{
        APPR.surJournal=null;
      }
    };

    for(let ti=0; ti<actifs.length&&!arretRaison; ti++){
      const motif=actifs[ti];
      for(let faitType=0, tours=0; faitType<parType&&tours<3*parType+10; tours++){
        if(RECH_C.stop){ arretRaison="Salve de test arrêtée par l'utilisateur."; break; }
        const d1=await apprDisqueVerifier(opts.seuil_disque);
        if(!d1.ok){ arretRaison="Salve de test arrêtée : "+d1.message; break; }
        const c=apprCarteHasard(h, motif);
        numCarte++;
        const resA=await jouerPasse(c, motif, "A", numCarte);
        if(resA.statut==="stop"){ arretRaison="Salve de test arrêtée par l'utilisateur."; break; }
        if(resA.statut==="refuse"){ refusees.push({carte_test:numCarte, motif:motif, nom:c.nom, raison:resA.raison}); continue; }
        if(resA.statut==="interrompu"){ refusees.push({carte_test:numCarte, motif:motif, nom:c.nom, raison:resA.raison}); await apprAttendre(pauseMs); continue; }
        const d2=await apprDisqueVerifier(opts.seuil_disque);
        if(!d2.ok){ arretRaison="Salve de test arrêtée : "+d2.message; break; }
        const resB=await jouerPasse(c, motif, "B", numCarte);
        if(resB.statut==="stop"){ arretRaison="Salve de test arrêtée par l'utilisateur."; break; }
        if(resB.statut==="refuse"){ refusees.push({carte_test:numCarte, motif:motif, nom:c.nom, raison:"passe B : "+resB.raison}); continue; }
        if(resB.statut==="interrompu"){ refusees.push({carte_test:numCarte, motif:motif, nom:c.nom, raison:"passe B : "+resB.raison}); await apprAttendre(pauseMs); continue; }
        cartes.push({carte_test:numCarte, motif:motif, nom:c.nom, f1:c.f1, f2:c.f2, spec:resA.spec,
                     A:{lignes:resA.lignes, etat:resA.etat}, B:{lignes:resB.lignes, etat:resB.etat}});
        faitType++;
        APPR.test.fait++;
        if(typeof rechRendre==="function")rechRendre();
      }
    }

    const bilan=salveAnalyser({date:debutIso, graine:graine, par_type:parType, types_demandes:types,
                               arret_raison:arretRaison, duree_s:+((Date.now()-debutMs)/1000).toFixed(1)},
                              cartes, modelesDepart, refusees);
    const html=salveRapportHtml(bilan);
    const dateSlug=salveDateFichier(new Date(debutMs));
    if(typeof prjPost==="function"&&typeof PRJ!=="undefined"&&PRJ.dispo){
      try{
        fichiers=await prjPost(PRJ_ROUTE+"/rapport-salve", {date:dateSlug, html:html, json:bilan});
      }catch(err){
        arretRaison=(arretRaison?arretRaison+" ":"")+"Échec d'écriture du rapport : "+String(err&&err.message||err);
      }
    }
    const resumeMsg=(arretRaison?arretRaison+" ":"Salve de test terminée ("+cartes.length+" carte(s)). ")+
      (fichiers&&fichiers.html?"Rapport écrit : "+fichiers.html+" et "+fichiers.json+".":"");
    APPR.arretMsg=resumeMsg.trim();
    if(typeof RECH_UI!=="undefined")RECH_UI.msg=APPR.arretMsg;
    return {bilan:bilan, html:html, fichiers:fichiers};
  }finally{
    window.confirm=demander;
    APPR.surJournal=null;
    APPR.stopAttente=null;
    APPR.sansModele=false;
    APPR.gele=false;
    APPR.salve=null;
    APPR.test=null;
    const g=JSON.parse(garde);
    RECH.spec=g.spec; RECH.zone=g.zone;
    if(typeof rechGarder==="function")rechGarder();
    await apprCharger();
    if(typeof rechRendre==="function")rechRendre();
  }
}

/* ============================================================================
   5. Déclenchement automatique par l'adresse (?salve=fabrique | ?salve=test | ?salve=reference)
   ============================================================================ */
async function salveDemarrerUrl(search){
  const p=salveParametres(search!=null?search:(typeof location!=="undefined"?location.search:""));
  if(!p)return null;
  /* Attendre que le serveur et le dossier des projets soient sondés : sans cela PRJ.dispo
     serait encore faux et les premières lignes du journal ne partiraient pas. */
  if(typeof apiConnecter==="function")try{ await apiConnecter(); }catch(_){}
  if(typeof prjSonder==="function")try{ await prjSonder(); }catch(_){}
  if(typeof oeEtat==="function")try{ await oeEtat(); }catch(_){}
  if(typeof rechOuvrir==="function")rechOuvrir();
  if(p.nom==="fabrique")return apprFabriquer(p.cartes, {graine:p.graine, types:p.types, confirmer:false});
  if(p.nom==="test")return salveTest({par_type:p.par_type, graine:p.graine, types:p.types});
  if(p.nom==="reference"&&typeof refSalve==="function")return refSalve(p.cas);
  if(p.nom==="maillage"&&typeof refMaillage==="function")return refMaillage(p.cas);
  return null;
}

if(typeof window!=="undefined"&&typeof window.addEventListener==="function"){
  window.addEventListener("DOMContentLoaded", function(){
    if(!salveParametres(typeof location!=="undefined"?location.search:""))return;
    salveDemarrerUrl().catch(function(err){
      if(typeof RECH_UI!=="undefined")RECH_UI.msg=String(err&&err.message||err).split("\n")[0];
      if(typeof rechRendre==="function")rechRendre();
    });
  });
}
