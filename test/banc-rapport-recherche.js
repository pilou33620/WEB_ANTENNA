/* =============================================================================
   Banc du rapport de recherche (js/43-rapport-recherche.js).

     node test/banc-rapport-recherche.js [dossier]

   Il fabrique un RECH.etat complet, conforme au contrat (20 essais, 5
   finalistes, résultats à la forme de solveur/src/depouillement.rs), et
   vérifie que le rapport dit tout ce qu'il doit dire, qu'il ne laisse fuir ni
   « undefined » ni « NaN », que les cas dégradés ne lèvent pas, et que les
   quatre exports se relisent. Avec un dossier en argument, il y écrit les
   rapports produits (pour les ouvrir dans un navigateur).
   ============================================================================= */
const fs=require("fs");
const path=require("path");
const JS=path.join(__dirname,"..","js");

let ok=0; const ko=[];
function verifie(nom,cond,detail){
  if(cond){ ok++; console.log("  ok   "+nom); }
  else { ko.push(nom); console.log("  RATE "+nom+"   "+(detail||"")); }
}

global.window={addEventListener(){}, open(){ return null; }};
global.document={getElementById(){ return null; }, addEventListener(){}};
global.localStorage={getItem(){ return null; }, setItem(){}};

/* Les mêmes chargeurs que test/banc-interface.js. */
function charger(nom){
  (0,eval)(fs.readFileSync(path.join(JS,nom),"utf8")
    .replace(/^"use strict";/,"").replace(/^(const|let) /gm,"var "));
}
function extraire(nom,fn){
  const src=fs.readFileSync(path.join(JS,nom),"utf8");
  const i=src.indexOf("function "+fn+"(");
  if(i<0)throw new Error(fn+" introuvable dans "+nom);
  let n=0, j=src.indexOf("{",i);
  for(let k=j;k<src.length;k++){
    if(src[k]==="{")n++;
    else if(src[k]==="}"&&!--n){ j=k+1; break; }
  }
  (0,eval)(src.slice(i,j).replace(/^function /,"var "+fn+"=function "));
}
global.CON_COTES_DISQUE=48;
extraire("20-conception.js","conContour");     // la vraie, pas une doublure
extraire("33-pieces.js","antMatiere");
global.ANT_MATIERES=[{id:"abs", nom:"ABS", m:"dielectrique", er:2.8, df:0.006},
                     {id:"metal", nom:"Métal (conducteur parfait)", m:"metal"}];
charger("31-rapport.js");
charger("43-rapport-recherche.js");

/* Les doublures des autres agents. */
global.RECH_PROTOCOLES=[{id:"ble", nom:"Bluetooth LE / WiFi 2,4 GHz", f1:2.4e9, f2:2.4835e9}];
let dernier=null;
global.telecharger=(blob,nom)=>{ dernier={blob, nom}; };

/* ---------- la fabrique ---------- */
const SPEC={s11_db:-10, rendement_db:-3, dir_max_dbi:5, gain_min_dbi:-2, technos:["pcb","fil","cms"],
            protocole:"ble", f1:2.4e9, f2:2.4835e9, essais:20, finalistes:5, cms:{L:3.2, W:1.6, H:1.1, er:20}};
const PILE=[{k:"cu", uid:1, nom:"Dessus", ep:0.035, role:"signal", mat:"cuivre"},
            {k:"die", uid:2, nom:"Âme 1", sorte:"core", ep:1.53, mat:"fr4", er:4.3, df:0.02},
            {k:"cu", uid:3, nom:"Dessous", ep:0.035, role:"masse", mat:"cuivre"}];
const CARTE={L:40, W:25, pile:PILE, zone:{x1:28, y1:0, x2:40, y2:25}, bord:"droite", origine:[0,0],
             pieces:[{id:"p1", nom:"Boîtier", corps:[{nom:"Coque", materiau:"dielectrique", matiere:"ABS", er:2.8, df:0.006}]},
                     {id:"p2", nom:"Pile CR2032", corps:[{nom:"Godet", matiere:"metal"}]}]};

function resultat(f0,creux,nPlans){
  const r={f:[], s11_db:[], s11_re:[], s11_im:[], z_re:[], z_im:[], vswr:[]};
  for(let i=0;i<81;i++){
    const f=2.08e9+i*10e6, x=(f-f0)/60e6;
    const db=creux/(1+x*x), a=Math.pow(10,db/20), ph=x;
    r.f.push(f); r.s11_db.push(db);
    r.s11_re.push(a*Math.cos(ph)); r.s11_im.push(a*Math.sin(ph));
    r.z_re.push(50*(1+a)); r.z_im.push(30*x); r.vswr.push((1+a)/(1-a));
  }
  r.f0=f0; r.s11_min_db=creux; r.z0_re=52; r.z0_im=-3;
  r.bp_f1=f0-80e6; r.bp_f2=f0+80e6; r.bp_continue=true; r.bp_bord=false;
  if(nPlans){
    const theta=[]; for(let t=-180;t<=180;t+=5)theta.push(t);
    r.nf2ff={theta, phi:[0,90].slice(0,nPlans), f:f0, dmax_dbi:2.4, prad:4e-4,
             e_norm:[theta.map(t=>Math.max(Math.abs(Math.sin(t*Math.PI/180)),0.03)),
                     theta.map(t=>0.8+0.2*Math.cos(t*Math.PI/180))].slice(0,nPlans),
             rendement:0.72, gain_dbi:0.97, gain_realise_dbi:0.85};
  }
  return r;
}
function resume(r,pire){
  const nf=r.nf2ff||{};
  return {f0:r.f0, s11_min_db:r.s11_min_db, s11_pire_db:pire, bp_f1:r.bp_f1, bp_f2:r.bp_f2,
          rendement:nf.rendement, dmax_dbi:nf.dmax_dbi, gain_dbi:nf.gain_dbi, gain_realise_dbi:nf.gain_realise_dbi};
}
/* conEtatDessin() rend une CHAÎNE : le rapport doit la déplier lui-même. */
function dessin(){
  return JSON.stringify({
    el:[{type:"rect", cu:1, net:"GND", trou:false, x1:0, y1:0, x2:28, y2:25},
        {type:"rect", cu:3, net:"GND", trou:false, x1:0, y1:0, x2:28, y2:25},
        {type:"piste", cu:1, net:"ANT", trou:false, pts:[[28,12],[31,12],[31,22],[35,22],[35,4],[38,4]], w:0.8},
        {type:"poly", cu:1, net:"ANT", trou:false, pts:[[30,2],[33,2],[33,3.5],[30,3.5]]},
        {type:"disque", cu:1, net:"ANT", trou:false, cx:38, cy:20, r:0.9},
        {type:"via", cu:"haut", net:"GND", trou:false, x:29, y:12.8, d:0.6},
        {type:"rect", cu:1, net:"", trou:true, x1:10, y1:10, x2:12, y2:12}],
    carte:{L:40, W:25}, pile:PILE, uid:4,
    ports:[{pose:true, type:"localise", x:28, y:12, de:"Dessus", a:"Dessous", R:50, excite:true}], pa:0,
    bande:{f1:2.04e9, f2:2.856e9, fcible:2.44175e9}});
}
const CRITERES=["S11 sur la bande (dB)","Rendement (dB)","Directivité maximale (dBi)","Gain réalisé (dBi)"];
function ecarts(pire,rend,conforme){
  return [{critere:CRITERES[0], voulu:-10, obtenu:pire, ok:pire<=-10},
          {critere:CRITERES[1], voulu:-3, obtenu:rend, ok:rend==null?false:rend>=-3},
          {critere:CRITERES[2], voulu:5, obtenu:2.4, ok:true},
          {critere:CRITERES[3], voulu:-2, obtenu:0.85, ok:true}].map(e=>conforme?Object.assign(e,{ok:true}):e);
}
function etatComplet(){
  const technos=["pcb","pcb","fil","cms"], motifs=["ifa","mifa","brin","ceramique"];
  const essais=[];
  for(let i=0;i<20;i++){
    const id="c"+String(i+1).padStart(2,"0"), k=i%4;
    const cand={id, techno:technos[k], motif:motifs[k], nom:"Motif "+motifs[k]+" n°"+(i+1),
                cotes:{L:18.4+i/10, w:0.8, h:5, meandres:3, ecart:2.25}, accord:"L", note:"variante "+(i+1)};
    const pire=-4-i*0.4;
    essais.push({cand, rapide:i===7?{erreur:"maillage refusé"}
      :{resume:resume(resultat(2.40e9+i*3e6,pire-8,0),pire), note:-pire, conforme:pire<=-10, ecarts:[]}});
  }
  const finalistes=[19,18,17,16,15].map(function(n,rang){
    const e=essais[n], r=resultat(2.44e9+rang*4e6,-24+rang*2,2), pire=-13.2+rang*1.1;
    return {cand:Object.assign({},e.cand,{id:e.cand.id+"r"}), rapide:e.rapide,
            complet:{resume:resume(r,pire), note:40-rang*5, conforme:pire<=-10,
                     ecarts:ecarts(pire,10*Math.log10(0.72),false), resultat:r, dessin:dessin()}};
  });
  return {debut:"2026-12-14T08:12:00Z", fin:"2026-12-14T11:47:00Z", phase:"fini", k:25, tache:"",
          essais, finalistes, meilleur:0};
}
/* Le texte que lit un humain : ni les scripts, ni les styles, ni les balises. */
function texte(html){
  return html.replace(/<script[\s\S]*?<\/script>/g,"").replace(/<style[\s\S]*?<\/style>/g,"")
             .replace(/<[^>]+>/g," ");
}
function propre(html){ return !/undefined|NaN|null|\[object/.test(texte(html)); }
function compte(t,re){ return (t.match(re)||[]).length; }

/* ---------- 1. le rapport complet ---------- */
console.log("1. Le rapport complet");
const E=etatComplet();
const H=rechRapportHtml(E,SPEC,CARTE);
const T=texte(H);
verifie("un document HTML entier", /^<!DOCTYPE html>/.test(H)&&/<\/html>$/.test(H));
verifie("autonome : ni feuille de style ni script extérieurs", !/<link|src=|@import|url\(http/.test(H));
verifie("le verdict « Conforme » en tête", /class="verdict ok"><b class="t">Conforme</, H.match(/<b class="t">[^<]*/));
verifie("le motif retenu, sa technologie, ses cotes", T.includes("Motif ceramique n°20")&&T.includes("Composant CMS")&&T.includes("Cotes principales : L = 20,3"));
verifie("chaque critère est jugé", CRITERES.every(c=>T.includes(c)));
verifie("les cinq finalistes, classés", [1,2,3,4,5].every(n=>H.includes('<td class="n">'+n+'</td>'))&&
        E.finalistes.every(f=>T.includes(f.cand.id))&&compte(H,/class="retenu"/g)===1);
const iFin=E.finalistes.map(f=>H.indexOf('<span class="sous">'+f.cand.id+"<"));
verifie("dans l'ordre de leur note", iFin.every((v,i)=>v>0&&(!i||v>iFin[i-1])), iFin.join(","));
verifie("les vingt essais", E.essais.every(e=>T.includes(e.cand.nom))&&T.includes("Essais rapides (20)"));
verifie("un essai en échec est dit en échec", T.includes("échec : maillage refusé"));
verifie("des figures SVG : S11, diagramme, deux dessins", compte(H,/<svg /g)===4, compte(H,/<svg /g));
verifie("la bande et le seuil sur la courbe", H.includes("seuil −10,0 dB"));
verifie("les deux plans du diagramme", H.includes("φ = 0°")&&H.includes("φ = 90°"));
verifie("ni undefined, ni NaN, ni null dans le texte", propre(H), (T.match(/.{30}(undefined|NaN|null|\[object).{20}/)||[""])[0]);
verifie("nombres à la française, fréquences en GHz", T.includes("2,4 GHz – 2,4835 GHz")&&!/\d\.\d+ (dB|GHz|MHz|mm)/.test(T),
        (T.match(/\d\.\d+ (dB|GHz|MHz|mm)/)||[""])[0]);
verifie("une date lisible", /14 décembre 2026/.test(T));
verifie("la limite « carte équivalente » est dite", T.includes("Carte équivalente.")&&T.includes("routage réel de la carte client n'est pas repris"));
verifie("le retenu est en CMS : modèle générique annoncé", T.includes("Modèle CMS générique, à recaler sur la fiche du fabricant"));
verifie("l'empilage et les matières des pièces", T.includes("Âme 1")&&T.includes("ABS")&&T.includes("Métal (conducteur parfait)"));
verifie("les quatre boutons d'export, données dans le document", ["s1p","csv","dxf","json"].every(k=>H.includes('data-export="'+k+'"')));
const porte=JSON.parse(H.match(/id="rrExports">([\s\S]*?)<\/script>/)[1]);
verifie("le bloc de données se relit, sans « < » nu", ["s1p","csv","dxf","json"].every(k=>porte[k]&&porte[k].nom&&porte[k].contenu&&porte[k].mime)&&
        !H.match(/id="rrExports">([\s\S]*?)<\/script>/)[1].includes("<"));

/* ---------- 2. les cas dégradés ---------- */
console.log("2. Les cas dégradés");
function rend(nom,etat,spec,carte){
  try{ const h=rechRapportHtml(etat,spec,carte); verifie(nom+" : ne lève pas, texte propre", propre(h),
       (texte(h).match(/.{30}(undefined|NaN|null|\[object).{20}/)||[""])[0]); return h; }
  catch(e){ verifie(nom+" : ne lève pas", false, e.stack.split("\n").slice(0,3).join(" | ")); return ""; }
}
const SORTIES={complet:H};

const KO=etatComplet(); KO.meilleur=-1;
KO.finalistes.forEach(function(f,i){
  f.cand.techno="pcb";
  f.complet.resume.s11_pire_db=-6.5+i; f.complet.conforme=false; f.complet.note=10-i;
  f.complet.ecarts=ecarts(-6.5+i,-1.4,false);
});
let h=SORTIES.nonconforme=rend("aucun finaliste conforme",KO,SPEC,CARTE);
verifie("« Non conforme », en rouge, en tête", /class="verdict ko"><b class="t">Non conforme</.test(h));
verifie("le critère le plus loin du compte est nommé", /Critère le plus loin du compte : <b class="rouge">S11 sur la bande \(dB\)<\/b> — voulu −10, obtenu −6,5 \(écart 3,5\)/.test(h),
        (h.match(/Critère le plus loin[^.]*/)||[""])[0]);
verifie("pas d'avertissement CMS pour un retenu en circuit imprimé", !texte(h).includes("Modèle CMS générique"));

const ARR=etatComplet(); ARR.phase="arrete"; ARR.fin=null; ARR.finalistes=[]; ARR.meilleur=-1;
ARR.essais=ARR.essais.slice(0,9); ARR.essais[8].rapide=null;
h=SORTIES.arretee=rend("recherche arrêtée en phase rapide",ARR,SPEC,CARTE);
verifie("dite inachevée, sans verdict de conformité", texte(h).includes("Recherche inachevée")&&!/<b class="t">(Non c|C)onforme/.test(h));
verifie("le meilleur essai rapide est donné pour ce qu'il est", texte(h).includes("Meilleur essai rapide à ce stade"));

const MI=etatComplet(); MI.phase="arrete"; MI.fin=null;
MI.finalistes[2].complet=null; MI.finalistes[3].complet={erreur:"arrêtée par l'utilisateur"}; delete MI.finalistes[4].complet;
h=rend("arrêt au milieu de la phase complète",MI,SPEC,CARTE);
verifie("le classement est dit partiel", texte(h).includes("2 finaliste(s) sur 5 simulé(s) en complet"));

const SR=etatComplet();
SR.finalistes.forEach(function(f){
  delete f.complet.resultat.nf2ff;
  Object.assign(f.complet.resume,{rendement:null, dmax_dbi:null, gain_dbi:undefined, gain_realise_dbi:null});
  f.complet.ecarts=ecarts(-13,null,false); f.complet.conforme=false;
});
h=rend("rendement absent, pas de champ lointain",SR,SPEC,CARTE);
verifie("le rendement est dit non mesuré, pas nul", texte(h).includes("non mesuré")&&texte(h).includes("Pas de diagramme de rayonnement"));

const UP=etatComplet();
UP.finalistes.forEach(f=>{ f.complet.resultat=resultat(2.44e9,-20,1); });
h=rend("un seul plan de diagramme",UP,SPEC,CARTE);
verifie("un seul plan : dit, et un seul tracé", texte(h).includes("Un seul plan de coupe")&&!h.includes("φ = 90°"));

const MEM=etatComplet();                       // localStorage a débordé : ni resultat ni dessin
MEM.finalistes.forEach(f=>{ delete f.complet.resultat; delete f.complet.dessin; });
h=rend("résultat et dessin perdus (relecture de localStorage)",MEM,SPEC,null);
verifie("le verdict tient sur le seul résumé", /<b class="t">Conforme</.test(h)&&!h.includes("<svg "));
rend("aucune recherche",null,SPEC,null);
rend("rien du tout",undefined,undefined,undefined);
rend("dessin déjà déplié, carte absente",(function(){ const e=etatComplet();
  e.finalistes.forEach(f=>{ f.complet.dessin=JSON.parse(f.complet.dessin); }); return e; })(),SPEC,null);

/* ---------- 3. les exports ---------- */
console.log("3. Les exports");
const F=E.finalistes[0];
function forme(x,ext){ return !!x&&typeof x.nom==="string"&&x.nom.endsWith(ext)&&typeof x.contenu==="string"&&x.contenu.length>0&&typeof x.mime==="string"&&x.mime.length>0; }

const s1p=rechExportS1p(F);
verifie(".s1p : {nom,contenu,mime}", forme(s1p,".s1p"));
const ls=s1p.contenu.split("\r\n").filter(l=>l[0]!=="!");
verifie(".s1p : ligne d'option Touchstone", ls[0]==="# HZ S RI R 50", ls[0]);
verifie(".s1p : 81 points, trois nombres chacun", ls.length===82&&ls.slice(1).every(l=>l.trim().split(/\s+/).length===3&&l.trim().split(/\s+/).every(v=>isFinite(v))));
verifie(".s1p : le S11 relu est celui du résultat", Math.abs(+ls[1].trim().split(/\s+/)[1]-F.complet.resultat.s11_re[0])<1e-12);

const csv=rechExportCsv(F);
verifie(".csv : {nom,contenu,mime}", forme(csv,".csv"));
const lc=csv.contenu.split("\r\n");
verifie(".csv : S11 (81 lignes) puis diagramme (73 angles, 2 plans)", lc[0].startsWith("frequence_Hz;s11_dB")&&lc[82]===""&&
        lc[84]==="theta_deg;phi_0_deg_dB;phi_90_deg_dB"&&lc.length===85+73, lc.length+" "+lc[84]);
verifie(".csv : virgule décimale, colonnes constantes", !/\d\.\d/.test(csv.contenu)&&lc.slice(1,82).every(l=>l.split(";").length===7)&&
        lc.slice(85).every(l=>l.split(";").length===3));
verifie(".csv sans champ lointain : le S11 seul", rechExportCsv(SR.finalistes[0]).contenu.split("\r\n").length===82);

const dxf=rechExportDxf(F);
verifie(".dxf : {nom,contenu,mime}", forme(dxf,".dxf"));
const ld=dxf.contenu.split("\r\n"); if(ld[ld.length-1]==="")ld.pop();
const paires=[]; for(let i=0;i+1<ld.length;i+=2)paires.push([ld[i],ld[i+1]]);
const nEl=JSON.parse(F.complet.dessin).el.length;
verifie(".dxf : des paires code/valeur, codes entiers", ld.length%2===0&&paires.every(p=>/^\d+$/.test(p[0])));
verifie(".dxf : SECTION ENTITIES … ENDSEC, EOF", paires[1].join()==="0,SECTION"&&paires[2].join()==="2,ENTITIES"&&
        paires[paires.length-2].join()==="0,ENDSEC"&&paires[paires.length-1].join()==="0,EOF");
const nPoly=paires.filter(p=>p[0]==="0"&&p[1]==="POLYLINE").length;
verifie(".dxf : une POLYLINE par forme de cuivre ("+nEl+")", nPoly===nEl&&paires.filter(p=>p[0]==="0"&&p[1]==="SEQEND").length===nEl, nPoly);
verifie(".dxf : toutes fermées", paires.filter(p=>p[0]==="70").length===nEl&&paires.filter(p=>p[0]==="70").every(p=>p[1]==="1"));
const calques=[...new Set(paires.filter(p=>p[0]==="8").map(p=>p[1]))].sort();
verifie(".dxf : un calque par couche de cuivre", calques.join()==="DESSOUS,DESSUS,DESSUS_DECOUPE,VIAS", calques.join());
verifie(".dxf : coordonnées finies, dans la carte (mm)", paires.filter(p=>p[0]==="10").every(p=>+p[1]>=-0.5&&+p[1]<=40.5)&&
        paires.filter(p=>p[0]==="20").every(p=>+p[1]>=-0.5&&+p[1]<=25.5));
/* La piste : 6 sommets, donc un contour de 12, à w/2 de l'axe. */
const cp=rrPisteContour([[0,0],[10,0],[10,5]],1);
verifie("contour d'une piste coudée : onglet exact", cp.length===12&&
        cp.join()===[0,0.5, 9.5,0.5, 9.5,5, 10.5,5, 10.5,-0.5, 0,-0.5].join(), cp.map(v=>+v.toFixed(3)).join());

global.RECH={etat:E, spec:SPEC, carte:CARTE};
const js=rechExportJson();
verifie(".json : {nom,contenu,mime}", forme(js,".json"));
const relu=JSON.parse(js.contenu);
verifie(".json : tout l'état, le cahier des charges et la carte", relu.etat.essais.length===20&&relu.etat.finalistes.length===5&&
        relu.spec.s11_db===-10&&relu.carte.L===40);
verifie("sans argument, les exports prennent le retenu", rechExportS1p().nom===s1p.nom&&rechExportDxf().contenu===dxf.contenu);
verifie("rien à exporter : null, sans lever", rechExportS1p(MEM.finalistes[0])===null&&rechExportCsv(MEM.finalistes[0])===null&&
        rechExportDxf(MEM.finalistes[0])===null&&rechTelecharger(null)===false);
global.Blob=function(parts,o){ this.parts=parts; this.type=o.type; };
verifie("rechTelecharger passe par telecharger()", rechTelecharger(dxf)===true&&dernier.nom===dxf.nom&&dernier.blob.type===dxf.mime);
global.URL={createObjectURL(){ return "blob:x"; }, revokeObjectURL(){}};
const tempo=global.setTimeout; global.setTimeout=()=>0;
rechRapportOuvrir();
global.setTimeout=tempo;
verifie("fenêtre refusée : le rapport part en téléchargement", dernier.nom==="recherche-antenne-rapport.html");

if(process.argv[2])
  for(const k in SORTIES)fs.writeFileSync(path.join(process.argv[2],"rapport-recherche-"+k+".html"),SORTIES[k]);

console.log("\n"+ok+" ok, "+ko.length+" RATE"+(ko.length?" : "+ko.join(" ; "):""));
process.exit(ko.length?1:0);
