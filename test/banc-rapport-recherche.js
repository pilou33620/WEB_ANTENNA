/* =============================================================================
   Banc du rapport de recherche (js/43-rapport-recherche.js).

     node test/banc-rapport-recherche.js [dossier]

   Il fabrique un RECH.etat complet, conforme au contrat (20 essais, 5
   finalistes, résultats à la forme de solveur/src/depouillement.rs), et
   vérifie que le rapport dit tout ce qu'il doit dire, qu'il ne laisse fuir ni
   « undefined » ni « NaN », que les cas dégradés ne lèvent pas, et que les
   quatre exports se relisent. Lot 2 : la vérification sur la carte réelle
   (conforme, non conforme, absente, en échec, en cours), le réseau d'adaptation,
   le plan réduit par le budget, les sept technologies. Avec un dossier en argument, il y écrit les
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
["rechFragile","rechHesite","rechPireS11"].forEach(f=>extraire("42-recherche.js",f));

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
const CARTE={L:40, W:25, pile:PILE, zone:{x1:28, y1:0, x2:40, y2:25, h:6, hb:3}, bord:"droite", origine:[0,0],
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
/* E est un état du lot 1 : ni plan, ni reelle, ni reseau. Le verdict ne peut donc pas dire « sur la carte réelle ». */
verifie("état du lot 1 : « Conforme sur carte équivalente, NON vérifié sur la carte réelle »",
        /class="verdict att"><b class="t">Conforme en simulation sur carte équivalente, NON vérifié sur la carte réelle</.test(H), H.match(/<b class="t">[^<]*/));
verifie("état du lot 1 : la section de vérification dit qu'elle manque", T.includes("Vérification sur la carte réelle")&&
        T.includes("n'a pas été vérifié sur la carte réelle")&&T.includes("Zone stricte"));
verifie("plus de « dessous » dans la zone, même relue avec hb", !/hb|profondeur dessous/.test(T)&&T.includes("12 × 25 mm, 6 mm de hauteur libre au-dessus"));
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
verifie("le retenu est en CMS : empreinte de la fiche, rayonnant générique", T.includes("Antenne CMS : empreinte de la fiche, rayonnant générique"));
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
verifie("pas d'avertissement CMS pour un retenu en circuit imprimé", !texte(h).includes("rayonnant générique."));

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
verifie("le verdict tient sur le seul résumé", /<b class="t">Conforme en simulation sur carte équivalente/.test(h)&&!h.includes("<svg "));
rend("aucune recherche",null,SPEC,null);
rend("rien du tout",undefined,undefined,undefined);
rend("dessin déjà déplié, carte absente",(function(){ const e=etatComplet();
  e.finalistes.forEach(f=>{ f.complet.dessin=JSON.parse(f.complet.dessin); }); return e; })(),SPEC,null);

/* ---------- 3. le lot 2 ---------- */
console.log("3. Carte réelle, réseau d'adaptation, budget, technologies nouvelles");
const SPEC2=Object.assign({},SPEC,{technos:["pcb","fil","cms","fpc","lds","fente"], stricte:true, budget_s:900,
  cms:{L:3.2, W:1.6, H:1.1, er:20, degL:5, degW:3, pastille:0.5}});
const RAISON="pas de carte importée : la recherche est partie de la carte dessinée";
/* La vérification réelle, à la forme du contrat : {resume,note,conforme,ecarts,erreur,resultat}. */
function reelle(pire,conforme){
  const r=resultat(2.452e9,-19,2);
  return {resume:resume(r,pire), note:conforme?30:-5, conforme, ecarts:ecarts(pire,10*Math.log10(0.72),conforme), resultat:r};
}
/* Comme rechAdapter (42) : les éléments vont DE L'ANTENNE VERS LA SOURCE. */
const RESEAU={topologie:"L série + C parallèle", s11_pire_db_brut:-5.6,
              elements:[{type:"L", pos:"serie", valeur:3.3, unite:"nH"}, {type:"C", pos:"parallele", valeur:0.82, unite:"pF"}]};
function avec(f){ const e=etatComplet(); e.plan={essais:20, finalistes:5, demandes:{essais:20, finalistes:5}, reduit:false, texte:""};
                  e.reelle=null; f(e); return e; }
/* Le texte à plat : les balises ôtées laissent des blancs doubles et des « mot . ». */
const plat=h=>texte(h).replace(/\s+/g," ").replace(/ ([.,])/g,"$1");

const RC=avec(e=>{ e.reelle=reelle(-11.8,true); });
h=SORTIES.reelle_conforme=rend("vérification réelle conforme",RC,SPEC2,CARTE);
let t=plat(h);
verifie("jugé sur la carte réelle : le verdict dit ce qui n'est pas simulé, et seulement alors", t.includes(RR_REELLE_LIMITE)&&!T.includes(RR_REELLE_LIMITE));
verifie("« Conforme sur la carte réelle », en vert", /class="verdict ok"><b class="t">Conforme en simulation sur la carte réelle</.test(h), h.match(/<b class="t">[^<]*/));
verifie("les deux cartes côte à côte, critère par critère", /<th class="n">Carte équivalente<\/th><th>Tenu<\/th><th class="n">Carte réelle<\/th><th>Tenu<\/th>/.test(h)&&
        t.includes("−13,2")&&t.includes("−11,8")&&t.includes("la résonance se déplace de 12,0 MHz"));
verifie("la courbe de la carte réelle sur le graphe", h.includes('stroke="#c2410c" stroke-width="2.2"')&&t.includes("le même sur la carte réelle en orange"));
verifie("la limite « carte équivalente » dit ce qui a été vérifié", t.includes("Seul le motif retenu a ensuite été injecté dans la carte réelle")&&
        !t.includes("La vérification sur la carte réelle n'a pas eu lieu"));
verifie("cahier des charges du lot 2 : stricte, temps maxi, empreinte CMS, six technologies",
        t.includes("oui : tout le cuivre de l'antenne, pied d'alimentation compris")&&t.includes("Temps maxi de la recherche")&&t.includes("15 min")&&
        t.includes("dégagement de masse 5 × 3 mm")&&t.includes("pastille d'alimentation de 0,5 mm")&&
        ["Circuit imprimé","Fil ou métal embouti","Composant CMS","Film souple collé au boîtier (FPC)","Métallisation du boîtier (LDS)",
         "Fente dans le plan de masse"].every(x=>t.includes(x)));
verifie("le plan exécuté est dit égal au plan demandé", t.includes("le plan demandé, sans réduction (demandé : 20 motifs, 5 finalistes)"));
let px=JSON.parse(h.match(/id="rrExports">([\s\S]*?)<\/script>/)[1]);
verifie(".s1p et .csv du rapport : ceux de la carte réelle, et l'en-tête le dit", px.s1p.nom.endsWith("-carte-reelle.s1p")&&
        px.s1p.contenu.includes("! verification finale sur la carte reelle")&&px.csv.contenu.startsWith("source;verification finale sur la carte reelle")&&
        Math.abs(+px.s1p.contenu.split("\r\n").filter(l=>l[0]!=="!")[1].trim().split(/\s+/)[1]-RC.reelle.resultat.s11_re[0])<1e-12);
verifie(".json du rapport : porte reelle et plan", (function(){ const j=JSON.parse(px.json.contenu);
        return j.etat.reelle.conforme===true&&j.etat.reelle.resultat.f.length===81&&j.etat.plan.essais===20; })());
verifie("un autre finaliste que le retenu garde sa simulation sur carte équivalente",
        (function(){ global.RECH={etat:RC, spec:SPEC2, carte:CARTE};
          const a=rechExportS1p(RC.finalistes[1]), b=rechExportS1p(), c=rechExportCsv();
          delete global.RECH;
          return a.contenu.includes("carte equivalente")&&b.contenu.includes("carte reelle")&&c.nom.includes("-carte-reelle-"); })());

/* Retouché d'après la carte réelle (rechReelle, 42-recherche.js) : `premiere` est ce que le motif d'avant y mesurait. */
const RT=avec(e=>{ e.reelle=reelle(-11.8,true); e.reelle.premiere={f0:2.38e9, s11_pire_db:-6.1, conforme:false};
                   e.reelle.resume.retouche="longueur × 0,97 (résonance mesurée à 2380 MHz), sur la carte réelle — mieux, gardé"; });
h=rend("réelle conforme après retouche sur la carte réelle",RT,SPEC2,CARTE);
t=plat(h);
verifie("retouché d'après la carte réelle : c'est dit, et l'écart entre cartes est celui du motif d'avant la retouche",
        t.includes("il a été retouché d'après cette mesure, puis resimulé sur la carte réelle")&&
        t.includes("la colonne « carte équivalente » est celle du motif d'avant la retouche")&&
        t.includes("la résonance du motif d'avant la retouche se déplace de −60,0 MHz")&&
        t.includes("Retouche mesurée : longueur × 0,97")&&t.includes("puis retouché d'après cette mesure et resimulé")&&!t.includes("resimulé une fois"),
        (t.match(/Le motif retenu a été injecté[^<]{0,420}/)||[""])[0]+" | "+(t.match(/la résonance [^.]*/)||[""])[0]);

const RN=avec(e=>{ e.reelle=reelle(-7.4,false); });
h=SORTIES.reelle_nonconforme=rend("réelle non conforme alors que l'équivalente l'était",RN,SPEC2,CARTE);
t=plat(h);
verifie("« Non conforme sur la carte réelle », en rouge", /class="verdict ko"><b class="t">Non conforme sur la carte réelle</.test(h), h.match(/<b class="t">[^<]*/));
verifie("dit que l'équivalente tenait, et nomme le critère manqué sur la réelle", t.includes("tenait tout le cahier des charges sur la carte équivalente, mais ne le tient plus")&&
        /Critère le plus loin du compte sur la carte réelle : <b class="rouge">S11 sur la bande \(dB\)<\/b> — voulu −10, obtenu −7,4 \(écart 2,6\)/.test(h),
        (h.match(/Critère le plus loin[^.]*/)||[""])[0]);
verifie("le classement garde le retenu conforme sur carte équivalente", compte(h,/class="retenu"/g)===1&&t.includes("Il n'y tient pas tous les critères"));

const RA=avec(e=>{ e.reelle_raison=RAISON; });
h=SORTIES.reelle_absente=rend("vérification réelle absente, avec sa raison",RA,SPEC2,CARTE);
t=plat(h);
verifie("« NON vérifié sur la carte réelle », en orange", /class="verdict att"><b class="t">Conforme en simulation sur carte équivalente, NON vérifié sur la carte réelle</.test(h));
verifie("la raison est dite en tête, dans la section et dans les limites", compte(t,new RegExp(RAISON,"g"))===3, compte(t,new RegExp(RAISON,"g")));
const RAK=avec(e=>{ e.reelle_raison=RAISON; e.meilleur=-1; e.finalistes.forEach(f=>{ f.complet.conforme=false; f.complet.ecarts=ecarts(-6,-1.4,false); f.complet.resume.s11_pire_db=-6; }); });
h=rend("non conforme et non vérifié",RAK,SPEC2,CARTE);
verifie("« Non conforme » reste rouge, et dit qu'il n'est pas vérifié", /class="verdict ko"><b class="t">Non conforme</.test(h)&&plat(h).includes("Non vérifié sur la carte réelle : "+RAISON));

const RE=avec(e=>{ e.reelle={erreur:"le mailleur a refusé la carte : 3 polygones ouverts"}; });
h=SORTIES.reelle_erreur=rend("vérification réelle en erreur",RE,SPEC2,CARTE);
t=plat(h);
verifie("« vérification sur la carte réelle en échec », et l'erreur est citée", /class="verdict att"><b class="t">Conforme en simulation sur carte équivalente, vérification sur la carte réelle en échec</.test(h)&&
        t.includes("la simulation sur la carte réelle a échoué (le mailleur a refusé la carte : 3 polygones ouverts)"));
px=JSON.parse(h.match(/id="rrExports">([\s\S]*?)<\/script>/)[1]);
verifie("en échec : les exports reviennent à la carte équivalente", px.s1p.contenu.includes("carte equivalente")&&!px.s1p.nom.includes("reelle"));

const RP=avec(e=>{ e.phase="reelle"; e.fin=null; });
h=rend("vérification réelle en cours",RP,SPEC2,CARTE);
verifie("en cours : dit en cours, et le classement n'est pas dit partiel", /<b class="t">Conforme en simulation sur carte équivalente, vérification sur la carte réelle en cours</.test(h)&&
        !plat(h).includes("Le classement ci-dessous est partiel"));

/* Le retenu est un CMS avec son réseau d'adaptation ; la courbe adaptée vient de rechAdapter (doublure). */
const AD=avec(e=>{ e.reelle_raison=RAISON;
  Object.assign(e.finalistes[0].cand,{adapte:true});
  e.finalistes[0].complet.resume.reseau=RESEAU; });
h=rend("retenu avec réseau d'adaptation, courbe adaptée inconnue",AD,SPEC2,CARTE);
verifie("sans courbe adaptée : la brute seule, en pointillé, et c'est dit", compte(h,/stroke="#1b62c4" stroke-width="1.4" stroke-dasharray="5 4"/g)===1&&
        !h.includes('stroke="#1b62c4" stroke-width="2.2"')&&plat(h).includes("la courbe adaptée n'a pas été conservée"));
global.rechAdapter=(r,f1,f2)=>({reseau:RESEAU, s11_db:r.s11_db.map(v=>v-6), s11_pire_db:-13.2});
h=SORTIES.reseau=rend("retenu avec réseau d'adaptation",AD,SPEC2,CARTE);
t=plat(h);
verifie("le réseau : topologie, valeurs, brut contre adapté", t.includes("L série + C parallèle")&&t.includes("3,3 nH")&&t.includes("0,82 pF")&&
        t.includes("−5,6 dB pour l'antenne seule, −13,2 dB avec le réseau")&&t.includes("en parallèle, vers la masse"));
const sch=(h.match(/<pre class="schema">([\s\S]*?)<\/pre>/)||["",""])[1].split("\n");
verifie("le schéma texte, du port vers l'antenne : série sur la ligne, parallèle pendu à la masse sous son nœud", sch.length===5&&
        sch[0]==="Port ──┬──[ L 3,3 nH ]── Antenne"&&h.indexOf("<td>Condensateur</td>")<h.indexOf("<td>Inductance</td>")&&sch[1].indexOf("│")===sch[0].indexOf("┬")&&sch[2].includes("[ C 0,82 pF ]")&&sch[4].trim()==="masse", sch.join(" / "));
verifie("courbe adaptée en trait plein, brute en pointillé", compte(h,/stroke="#1b62c4" stroke-width="1.4" stroke-dasharray="5 4"/g)===1&&
        compte(h,/stroke="#1b62c4" stroke-width="2.2"/g)===1&&t.includes("Pointillé : S11 brut de l'antenne seule."));
verifie("limites : réseau idéal, CMS empreinte de la fiche", t.includes("Réseau d'adaptation idéal.")&&t.includes("sans pertes, sans tolérance")&&
        t.includes("Antenne CMS : empreinte de la fiche, rayonnant générique."));
px=JSON.parse(h.match(/id="rrExports">([\s\S]*?)<\/script>/)[1]);
verifie(".s1p : dit que le S11 est brut, sans le réseau", px.s1p.contenu.includes("! S11 brut de l'antenne, SANS le reseau d'adaptation"));
/* Réseau sur les deux cartes : celui de la carte réelle passe devant. */
const AD2=avec(e=>{ e.finalistes[0].complet.resume.reseau=RESEAU; e.reelle=reelle(-12.1,true);
  e.reelle.resume.reseau={topologie:"C série + L parallèle", s11_pire_db_brut:-4.9,
    elements:[{type:"C", pos:"serie", valeur:1.2, unite:"pF"},{type:"L", pos:"parallele", valeur:5.6, unite:"nH"}]}; });
h=SORTIES.reseau_reelle=rend("réseau d'adaptation recalculé sur la carte réelle",AD2,SPEC2,CARTE);
verifie("les deux réseaux, celui de la carte réelle « à câbler » en premier", h.indexOf("à câbler (calculé sur la carte réelle)")>0&&
        h.indexOf("à câbler (calculé sur la carte réelle)")<h.indexOf("calculé sur la carte équivalente (pour mémoire)")&&
        plat(h).includes("sur la carte réelle : résonance".replace("sur","Sur"))&&plat(h).includes("avec réseau d'adaptation (−4,9 dB sans)"));
/* Un réseau d'un seul côté : le tableau côte à côte ne se décale pas. */
const AD3=avec(e=>{ e.finalistes[0].complet.resume.reseau=RESEAU; e.reelle=reelle(-12.1,true); });
h=rend("réseau sur la seule carte équivalente",AD3,SPEC2,CARTE);
verifie("un réseau d'un seul côté : l'autre carte est dite « sans réseau », son brut est son S11",
        /avec le réseau d'adaptation<\/td><td class="n">−13,2 dB<\/td><td class="n">sans réseau<\/td>/.test(h)&&
        /antenne seule \(brut\)<\/td><td class="n">−5,6 dB<\/td><td class="n">−12,1 dB<\/td>/.test(h));
h=rend("antenne déjà adaptée : réseau sans élément",avec(e=>{ e.finalistes[0].complet.resume.reseau={topologie:"aucun élément (déjà adaptée)", elements:[], s11_pire_db_brut:-13.2}; }),SPEC2,CARTE);
verifie("réseau vide : dit, sans schéma", plat(h).includes("aucun élément (déjà adaptée)")&&plat(h).includes("Aucun composant à poser")&&!h.includes('<pre class="schema">'));
delete global.rechAdapter;

const PR=avec(e=>{ e.reelle_raison=RAISON; e.essais=e.essais.slice(0,12); e.finalistes=e.finalistes.slice(2);
  e.plan={essais:12, finalistes:3, demandes:{essais:20, finalistes:5}, reduit:true,
          texte:"Temps maxi de 15 min : 12 essais au lieu de 20 et 3 finalistes au lieu de 5."}; });
h=SORTIES.plan_reduit=rend("plan réduit par le budget",PR,SPEC2,CARTE);
t=plat(h);
verifie("exécuté contre demandé, et le texte du budget", t.includes("12 motifs en simulation rapide, 3 finalistes en simulation complète")&&
        t.includes("(demandé : 20 motifs, 5 finalistes)")&&t.includes("12 essais au lieu de 20")&&t.includes("Plan d'essais réduit pour tenir le temps maxi.")&&
        t.includes("un meilleur motif a pu ne pas être essayé")&&t.includes("Essais rapides (12)"));
h=rend("plan sans demandes ni texte, budget sans limite",avec(e=>{ e.plan={essais:20, finalistes:5, reduit:true}; }),Object.assign({},SPEC2,{budget_s:0}),CARTE);
verifie("budget 0 : « sans limite » ; plan lacunaire : les nombres du cahier des charges", plat(h).includes("sans limite")&&plat(h).includes("(demandé : 20 motifs, 5 finalistes)"));

const NOTES={fpc:"méandre à 3 replis sur film ; le film de 25-50 µm et sa colle ne sont pas maillés",
             lds:"F inversé sur la paroi intérieure du boîtier ; la courbure de la paroi est ignorée.",
             fente:"fente coudée en L, port à 30 % de la longueur"};
const NOMS={fpc:"Film souple collé au boîtier (FPC)", lds:"Métallisation du boîtier (LDS)", fente:"Fente dans le plan de masse"};
for(const k of ["fpc","lds","fente"]){
  const e=avec(x=>{ x.reelle_raison=RAISON; Object.assign(x.finalistes[0].cand,{techno:k, motif:k, nom:"Motif "+k, note:NOTES[k]}); });
  h=SORTIES["techno_"+k]=rend("retenu en « "+k+" »",e,SPEC2,CARTE);
  t=plat(h);
  const lim=t.slice(t.indexOf("Limites de ce résultat"));
  verifie("« "+k+" » : libellé en tête, note du motif"+(k==="fpc"||k==="lds"?", limite du modèle reprise de cand.note":", pas de limite CMS"),
          t.includes("technologie : "+NOMS[k])&&t.includes(NOTES[k])&&!lim.includes("rayonnant générique.")&&
          (k==="fpc"||k==="lds"?lim.includes(NOMS[k]+".")&&lim.includes(NOTES[k])&&!lim.includes(".."):!lim.includes(NOTES[k])), lim.slice(0,400));
}
verifie("technologie inconnue : son identifiant, sans lever", plat(rend("retenu d'une technologie inconnue",
        avec(x=>{ x.finalistes[0].cand.techno="zzz"; }),SPEC2,CARTE)).includes("technologie : zzz"));
/* Des champs nouveaux mal formés ne doivent pas faire tomber le rapport. */
rend("plan, reelle et reseau mal formés",avec(e=>{ e.plan="12"; e.reelle={}; e.finalistes[0].complet.resume.reseau={}; }),{},CARTE);
rend("reelle sans résumé ni résultat",avec(e=>{ e.reelle={conforme:true}; e.finalistes[0].complet.resume.reseau={elements:[null,{}]}; }),SPEC2,null);

/* ---------- 4. les exports ---------- */
console.log("4. Les exports"); delete global.RECH;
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
verifie(".csv : S11 (81 lignes) puis diagramme (73 angles, 2 plans)", lc[0]==="source;simulation complete sur la carte equivalente (masse de la carte hors zone)"&&lc[1].startsWith("frequence_Hz;s11_dB")&&lc[83]===""&&
        lc[85]==="theta_deg;phi_0_deg_dB;phi_90_deg_dB"&&lc.length===86+73, lc.length+" "+lc[85]);
verifie(".csv : virgule décimale, colonnes constantes", !/\d\.\d/.test(csv.contenu)&&lc.slice(1,83).every(l=>l.split(";").length===7)&&
        lc.slice(86).every(l=>l.split(";").length===3));
verifie(".csv sans champ lointain : le S11 seul", rechExportCsv(SR.finalistes[0]).contenu.split("\r\n").length===83);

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
/* Ce qu'un résultat autorise à dire : trois verdicts, et le but du client. */
{ const SP={s11_db:-10, f1:2.4e9, f2:2.48e9, technos:["pcb"], piste_max:0.25}, s11=(o,k)=>({id:"s11", voulu:-10, obtenu:o, ok:k});
  const F=(s,t,k,plus)=>({conforme:k, resume:{s11_pire_db:s, tolerance:t==null?null:{pct:2, s11_pire_db:t}}, ecarts:[s11(s,s<=-10)].concat(plus||[])});
  const M=d=>({mesure:{f:[2e9,2.4e9,2.48e9,3e9], s11_db:[-1,d,d,-1]}}), id=(f,reel,e)=>rechNiveau(f,reel,SP,e||{},null).id;
  const pret=(f,reel)=>rechNiveau(f,reel,SP,{},null).etapes.map(x=>x.ok).join();
  verifie("niveau : tient à ± 2 %, conforme en simulation et prêt pour un prototype, pas pour la série", id(F(-13,-12,true),true)==="simule"&&pret(F(-13,-12,true),true)==="true,true,false");
  verifie("niveau : sur la carte équivalente seulement, pas de prototype", id(F(-13,-12,true),false)==="simule"&&pret(F(-13,-12,true),false)==="true,false,false");
  verifie("niveau : ne tient plus à ± 2 %, fragile, pas de prototype, des solutions", id(F(-11.6,-8.5,true),true)==="fragile"&&pret(F(-11.6,-8.5,true),true)==="true,false,false"&&
          /plus large que 0,25 mm/.test(rechNiveau(F(-11.6,-8.5,true),true,SP,{},null).solutions.join()));
  { const avant=RECH.carte, sol=(L, W, c)=>{ RECH.carte={L:L, W:W}; return rechNiveau(F(-11.6,-8.5,true),true,Object.assign({},SP,c),{},null).solutions.some(x=>/^Agrandir la carte/.test(x)); };
    global.RECH_TAILLE_KA=1.5; if(typeof CON_C0==="undefined")global.CON_C0=299792458e3;
    verifie("solutions : agrandir la carte sous une demi-onde, pas au-delà ni contre du métal", sol(40,30)&&!sol(100,60)&&
            (typeof rechClient!=="function"||!sol(40,30,{client:{usage:{ignore:false, ou:"metal", dist:5}}})));
    const vrai=rechHesite; global.rechHesite=()=>1.9; RECH.carte={L:40, W:30};
    const h=rechNiveau(F(-11.6,-8.5,true),true,SP,{},null), eq=rechNiveau(F(-11.6,-8.5,true),false,SP,{},null);
    verifie("niveau : le calcul hésite sur la fréquence, à régler après mesure, sans conseiller d'agrandir la carte",
            h.id==="fragile"&&/qu'à 1,9 % près.*après mesure d'un prototype/.test(h.texte)&&h.etapes.map(x=>x.ok).join()==="true,true,false"&&!/Agrandir la carte/.test(h.solutions.join())&&
            !/après mesure/.test(eq.texte)&&/Agrandir la carte/.test(eq.solutions.join()), h.texte);
    global.rechHesite=vrai; RECH.carte=avant; delete global.RECH_TAILLE_KA; }
  verifie("niveau : non conforme", id(F(-8.5,-3,false),true)==="ko"&&pret(F(-8.5,-3,false),true)==="false,false,false");
  verifie("niveau : la mesure l'emporte, dans les deux sens", id(F(-8.5,-3,false),true,M(-12))==="valide"&&id(F(-13,-12,true),true,M(-7))==="mesure");
  verifie("niveau : une mesure qui ne couvre pas la bande ne juge pas", id(F(-13,-12,true),true,{mesure:{f:[2.41e9,2.42e9], s11_db:[-20,-20]}})==="simule");
  verifie("niveau : le S11 mesuré ne rachète pas l'efficacité manquée", id(F(-12,-11,false,[{id:"rendement", voulu:-3, obtenu:-5, ok:false}]),true,M(-12))==="ko");
  verifie("niveau : tenue non calculée, c'est dit", /pas pu être calculée/.test(rechNiveau(F(-13,null,true),true,SP,{},null).texte));
  RECH.but="proto"; const h=texte(rechRapportHtml(E,SPEC,CARTE)); RECH.but="";
  verifie("rapport : où en est le projet, et le but du client", /Où en est le projet/.test(h)&&/Prototype \(but du client\)/.test(h), h.slice(0,600));
}
/* La mesure de la carte fabriquée. */
{ const src=fs.readFileSync(path.join(JS,"42-recherche.js"),"utf8").replace(/^const /gm,"var ");
  (0,eval)(src.slice(src.indexOf("var RECH_E24="),src.indexOf("/* LE RÉSEAU D'ADAPTATION")));
  ["rechPireS11","rechAdapter","rechRecentre"].forEach(f=>extraire("42-recherche.js",f));
  const lu=rechLireS1p(s1p.contenu), r0=rrSource(F).r;
  verifie("mesure : le .s1p de l'outil se relit à l'identique", lu.f.length===r0.f.length&&lu.f.every((f,i)=>f===r0.f[i]&&lu.s11_re[i]===r0.s11_re[i]));
  /* une antenne connue : R + série accordée à f0, en trois écritures */
  const f=Array.from({length:101},(_,i)=>1.9e9+i*1e7), s=(R,f0)=>f.map(v=>{ const x=300*(v/f0-f0/v), d=(R+50)*(R+50)+x*x; return [(R*R-2500+x*x)/d, 100*x/d]; });
  const ri=(R,f0)=>"! NanoVNA\n# HZ S RI R 50\n"+s(R,f0).map((q,i)=>f[i]+" "+q.join(" ")).join("\n");
  const db=(R,f0)=>"# MHz S DB R 50\r\n"+s(R,f0).map((q,i)=>[f[i]/1e6,20*Math.log10(Math.hypot(...q)),Math.atan2(q[1],q[0])*180/Math.PI].join("\t")).join("\r\n");
  const a=rechLireS1p(ri(45,2.3e9)), b=rechLireS1p(db(45,2.3e9));
  verifie("mesure : Hz réel/imaginaire et MHz dB/degrés donnent la même impédance", a.z_re.every((z,i)=>Math.abs(z-45)<1e-6&&Math.abs(b.z_re[i]-45)<1e-6&&Math.abs(b.f[i]-a.f[i])<1));
  const dit=(R,f0)=>rechMesureDire(rechLireS1p(ri(R,f0)),E,SPEC), bas=dit(45,2.3e9), haut=dit(45,2.6e9), bon=dit(45,2.44e9), mal=dit(10,2.44e9);
  verifie("mesure : 2,3 GHz pour 2,44 visés, raccourcir de 6 %", !bas.ok&&Math.abs(bas.long-2.3/2.4417)<0.01&&/raccourcir/.test(bas.lignes.join()), JSON.stringify(bas));
  verifie("mesure : 2,6 GHz, allonger de 6 %", !haut.ok&&Math.abs(haut.long-2.6/2.4417)<0.012&&/allonger/.test(haut.lignes.join()), JSON.stringify(haut));
  verifie("mesure : dans la bande, rien à faire", bon.ok&&bon.long===null, JSON.stringify(bon));
  verifie("mesure : bien placée mais 10 Ω, un réseau et pas de longueur", !mal.ok&&/pH|nH|pF/.test(mal.lignes.join())&&!/raccourcir|allonger/.test(mal.lignes.join()), JSON.stringify(mal));
  verifie("mesure : balayage trop court, dit quoi mesurer", /ne couvre pas la bande/.test(rechMesureDire({f:[2.42e9,2.43e9],s11_db:[-9,-9]},E,SPEC).lignes[0]));
  const refus=t=>{ try{ rechLireS1p(t); return ""; }catch(e){ return e.message; } };
  verifie("mesure : fichier vide, deux ports ou 75 Ω refusés en clair", /0 point/.test(refus(""))&&/un seul port/.test(refus("# HZ S RI R 50\n1 2 3 4 5 6 7 8 9"))&&/75 Ω/.test(refus("# HZ S RI R 75\n1 2 3")));
  E.mesure=Object.assign(rechLireS1p(ri(45,2.3e9)),{nom:"<b>carte 1</b>.s1p"});
  const h=rechRapportHtml(E,SPEC,CARTE); delete E.mesure;
  verifie("mesure : dans le rapport, courbe verte et nom échappé", /votre mesure en vert/.test(h)&&/&lt;b&gt;carte 1/.test(h)&&!/<b>carte 1<\/b>/.test(h)&&/raccourcir/.test(h)&&!/NaN|undefined/.test(h));
}
const js=rechExportJson();
verifie(".json : {nom,contenu,mime}", forme(js,".json"));
const relu=JSON.parse(js.contenu);
verifie(".json : tout l'état, le cahier des charges et la carte", relu.etat.essais.length===20&&relu.etat.finalistes.length===5&&
        relu.spec.s11_db===-10&&relu.carte.L===40);
verifie("sans argument, les exports prennent le retenu", rechExportS1p().nom===s1p.nom&&rechExportDxf().contenu===dxf.contenu);
verifie("rien à exporter : null, sans lever", rechExportS1p(MEM.finalistes[0])===null&&rechExportCsv(MEM.finalistes[0])===null&&
        rechExportDxf(MEM.finalistes[0])===null&&rechTelecharger(null)===false);
global.Blob=function(parts,o){ this.parts=parts; this.type=o.type; };
{ const dg=rrDiagTexte({phase:"fini", essais:[{cand:{id:"c01"}, rapide:{resume:{f0:9e8, s11_min_db:-0.1, alerte:"PORT EN COURT-CIRCUIT",
    diag:{z_re:0.02, z_im:-3.4, lignes:[40,50,20], cellules:40000, maille_die_mm:0.35, cuivre_ignore:26, duree_s:54, devis_s:60, fils:8, pas:15288, avis:["grave : pont"]}}}},
    {cand:{id:"c02"}, rapide:{erreur:"echoue"}}], reelle:{resume:{f0:9.4e8}}}, {f1:863e6, f2:870e6}).contenu;
  verifie("rapport de débogage : port, maillage, cuivre ignoré, alerte, et les calculs sans carnet",
    /\[rapide\] c01\n  port : Z = 0 − 3,4j Ω/.test(dg)&&/40 × 50 × 20 lignes · 40000 cellules · maille diélectrique 0,35 mm/.test(dg)&&
    /ignoré par openEMS 26/.test(dg)&&/ALERTE : PORT EN COURT/.test(dg)&&/erreur : echoue/.test(dg)&&/\[carte réelle\] retenu[^]*pas de carnet/.test(dg), dg); }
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
