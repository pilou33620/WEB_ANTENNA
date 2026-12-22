/* =============================================================================
   Banc d'essai du port en deux points et du port coplanaire (js/55-port-points.js).

     node test/banc-port-points.js

   Sans navigateur : la decision, l'aller-retour entre les deux points et les
   champs du port, le verdict du via isole et la mesure de la ligne, sur des
   cartes faites a la main. Les gestes de souris et le dessin restent hors de
   sa portee.
   ============================================================================= */
const fs=require("fs"), path=require("path");
const JS=path.join(__dirname,"..","js");
let ok=0; const ko=[];
function verifie(nom,cond,detail){
  if(cond){ ok++; console.log("  ok   "+nom); }
  else { ko.push(nom); console.log("  RATE "+nom+"   "+(detail===undefined?"":JSON.stringify(detail))); }
}
global.window={addEventListener(){}};
global.document={getElementById(){return null;},querySelector(){return null;},querySelectorAll(){return [];},
                 addEventListener(){},body:{classList:{toggle(){},remove(){},add(){}}}};
global.localStorage={getItem(){return null;},setItem(){}};
global.V={unite:"mm",couches:[],parNet:[],sel:[],modele:{},fichier:""};
global.LT={pile:[],cu:[],gap:[]};
global.mdlEsc=s=>String(s);
global.wsHint=()=>{};
function charger(nom){
  (0,eval)(fs.readFileSync(path.join(JS,nom),"utf8").replace(/^"use strict";/,"").replace(/^(const|let) /gm,"var "));
}
for(const n of ["mdlDansPoly","mdlNb"])
  (0,eval)(fs.readFileSync(path.join(JS,"02-modele.js"),"utf8").match(new RegExp("^function "+n+"\\([\\s\\S]*?^}","m"))[0]);
["10-etat.js","13-assistant.js","15-overlay2d.js","36-port-verdict.js","37-port-auto.js","55-port-points.js"].forEach(charger);

/* la carte : L1 l'antenne et sa masse, L2 et L3 deux plans, L4 la face arriere */
const R=(x1,y1,x2,y2,m,trous)=>({o:[x1,y1,x2,y1,x2,y2,x1,y2],m:!!m,
  t:(trous||[]).map(t=>[t[0],t[1],t[2],t[1],t[2],t[3],t[0],t[3]])});
let CU;
global.antCuivreDuModele=()=>CU;
global.antMaj=()=>{ antVieillir(); }; global.antPisteSous=()=>null; global.antAssistantRendre=()=>{}; global.antAntenneSousPort=()=>null;
const carte=function(k){
  k=k||1;
  const s=a=>a.map(v=>typeof v==="number"?v*k:v);
  const plan=()=>R(...s([-20,-20,40,40]),true);
  LT.cu=["L1","L2","L3","L4"].map(n=>({nom:n})); LT.gap=[{t:0.2,er:4.3},{t:1,er:4.3},{t:0.2,er:4.3}];
  CU={blocs:[{couche:"L1",polys:[R(...s([0,0,2,20])),R(...s([2.3,0,10,20]),true)]},
             {couche:"L2",polys:[plan()]},{couche:"L3",polys:[plan()]},{couche:"L4",polys:[plan()]}],vias:[]};
  ANT.netMasse=1;
  ANT.ports=[antPortNeuf()]; ANT.portActif=0; ANT.viaCotes=null; antPtsRaz();
};
const pt=(c,x,y)=>({c:c,x:x,y:y}), proche=(a,b,e)=>Math.abs(a-b)<(e||1e-3);

console.log("Deux points");
carte();
let p=ANT.port, r=antPtsEcrire(p,[pt("L1",1,5),pt("L2",1,5)]);
verifie("antenne puis masse dessous : port vertical, pose, sans via",
        p.pose&&p.dir==="z"&&p.de==="L1"&&p.a==="L2"&&!p.via&&p.inverse===true,p);
verifie("... les deux points se relisent dans l'ordre pique",
        antPts(p)[0].c==="L1"&&antPts(p)[1].c==="L2",antPts(p));
antPtsEcrire(p,[pt("L2",1,5),pt("L1",1,5)]);
verifie("pique dans l'autre sens : meme port, fleche retournee",
        p.de==="L1"&&p.a==="L2"&&!p.inverse&&antPts(p)[0].c==="L2",p);
antPtsEcrire(p,[pt("L1",1,5),pt("L4",1,5)]);
verifie("deux plans en chemin : via isole aux cotes standard",
        p.pose&&p.a==="L4"&&p.via&&p.via.percage===0.3&&p.via.isolement===1.2&&!p.inverse,p);
verifie("... son verdict n'a pas de ✗",antPortVerdict(p).length>1&&antPortVerdict(p).every(d=>d.ok===true),antPortVerdict(p));
let d=antPortDoc(Object.assign({},p,{ligne_d:3,ligne_w:1,msl:true}),0);
verifie("... le document porte le via, ni ligne ni msl",d.via&&d.via.pastille===0.6&&!d.ligne&&!d.msl&&!d.inverse,d);
p.inverse=true;
verifie("... inverse : la fleche va de la masse a l'antenne",antPts(p)[0].c==="L4"&&antPortDoc(p,0).inverse===true);

r=antPtsEcrire(p,[pt("L1",1,5),pt("L1",3,5)]);
verifie("dans le plan : le port ne couvre que la fente de 0,3 mm",
        p.pose&&p.dir==="x"&&proche(p.x,2.15)&&proche(p.ecart,0.3)&&!p.inverse&&!p.via,p);
verifie("... et son verdict est juste",antPortVerdict(p).every(q=>q.ok!==false),antPortVerdict(p));
antPtsEcrire(p,[pt("L1",3,5),pt("L1",1,5)]);
verifie("... pique depuis la masse : inverse",p.inverse===true&&proche(antPts(p)[0].x,2.3),antPts(p));

for(const [nom,a,b,re] of [
  ["dans le vide",pt("L1",-3,5),pt("L2",-3,5),/point 1 est dans le vide/],
  ["masse sur masse",pt("L2",1,5),pt("L3",1,5),/même conducteur/],
  ["meme cuivre dans le plan",pt("L1",0.5,5),pt("L1",1.5,5),/même conducteur/],
  ["en biais",pt("L1",1,5),pt("L2",3,5),/biais/],
  ["au meme endroit",pt("L1",1,5),pt("L1",1,5),/même endroit/]]){
  r=antPtsEcrire(p,[a,b]);
  verifie("refus : "+nom+", et le port n'est pas pose",re.test(r.refus)&&!p.pose&&p.pts.length===2,r);
}
carte(1/25.4); V.unite="in"; p=ANT.port;
antPtsEcrire(p,[pt("L1",1/25.4,5/25.4),pt("L4",1/25.4,5/25.4)]);
verifie("carte en pouces : le via garde ses 0,3 mm",p.via&&proche(p.via.percage*25.4,0.3),p.via);
V.unite="mm";

console.log("Le via isole");
carte(); p=ANT.port;
CU.blocs[0]={couche:"L1",polys:[R(0.75,0,1.25,20),R(1.5,0,10,20,true),R(-10,0,0.5,20,true)]};
antPtsEcrire(p,[pt("L1",1,5),pt("L4",1,5)]);
verifie("pastille de 0,6 a 0,2 mm d'une masse voisine : elle tient",p.via.pastille===0.6&&antPortVerdictVia(p).every(q=>q.ok),p.via);
CU.blocs[0]={couche:"L1",polys:[R(0.75,0,1.25,20),R(1.26,0,10,20,true)]};
antPtsEcrire(p,[pt("L1",1,5),pt("L4",1,5)]); p.via=null; antPtsEcrire(p,[pt("L1",1,5),pt("L4",1,5)]);
verifie("elle mordrait sur la masse voisine : le petit jeu est pris",p.via.pastille===0.45,p.via);
p.via={percage:0.6,pastille:0.3,isolement:1.2};
verifie("cotes impossibles : ✗, et le lancement est refuse",antPortVerdict(p)[0].ok===false&&/Port 1/.test(antPortBloque()));
p.via={percage:0.3,pastille:0.45,isolement:1.2};
CU.vias=[{x:1.8,y:5,d:0.3,de:"L1",a:"L4"}];
verifie("un via de la carte a 0,8 mm : ✗",antPortVerdict(p).some(q=>q.ok===false&&/Un autre via/.test(q.t)),antPortVerdict(p));
CU.vias=[];
CU.blocs[3]={couche:"L4",polys:[R(-10,0,1.4,20,true)]};
verifie("la face arriere s'arrete avant l'isolement : ✗",antPortVerdict(p).some(q=>q.ok===false&&/Pas de masse/.test(q.t)));
carte(); p=ANT.port;
antPtsEcrire(p,[pt("L1",1,5),pt("L2",1,5)]); antPtsRetour("via");
verifie("« face arriere, par un via » repose le port deja pique",p.a==="L4"&&!!p.via&&PTS.i===0,p);
antPtsRetour("pres");
verifie("... et « juste dessous » le ramene",p.a==="L2"&&!p.via,p);

LT.cu=[{nom:"L1"},{nom:"L4"}]; LT.gap=[{t:1.5,er:4.3}]; CU.vias=[];
antPtsEcrire(p,[pt("L1",1,5),pt("L4",1,5)]);
verifie("double face : pas de via sans le demander",p.pose&&!p.via);
antPtsRetour("via");
verifie("... et le via demande y est possible aussi",!!p.via&&antPortVerdict(p).every(q=>q.ok),p);

console.log("Les clics");
carte(); p=ANT.port; ANT.posePort=true;
antPtsClic(1,5,0.2);
verifie("premier clic : point 1 sur l'antenne, port non pose",p.pts&&p.pts[0].c==="L1"&&!p.pose&&ANT.posePort&&PTS.i===1,p.pts);
antPtsClic(1.1,5.1,0.2);
verifie("second clic aimante a l'aplomb : la masse la plus proche",p.pose&&p.a==="L2"&&p.x===1&&p.y===5&&!ANT.posePort,p);
antPtsEffacer();
verifie("Clear : un seul port, non pose, l'impedance reste",ANT.ports.length===1&&!ANT.port.pose&&ANT.port.R===50);

console.log("Coplanaire");
carte();
CU.blocs[0]={couche:"L1",polys:[R(0,0,1,20),R(-9,0,-0.2,15,true),R(1.3,0,9,15,true)]};
let m=antCpwMesurer(antCuivreRetenuEn,"L1",0.2,3,1);
verifie("ruban de 1 mm, fentes de 0,3 et 0,2, au centre",m&&m.dir==="x"&&proche(m.w,1)&&proche(m.g,0.3)&&proche(m.g2,0.2)&&proche(m.x,0.5),m);
verifie("... l'antenne est la ou le ruban quitte ses masses, 3 mm restent derriere",m.vers===1&&proche(m.reste,3,0.06),m);
p=ANT.port; antGenrePoser(p,"cpw"); antPtsClic(0.2,3,0.1);
verifie("un clic pose le port, deux bras sur la masse",p.pose&&p.cpw&&proche(p.ecart,0.3)&&proche(p.ecart2,0.2)&&
        antPortBornesPlan(p).every(b=>b.touche==="masse")&&antPortVerdict(p).every(q=>q.ok!==false),antPortVerdict(p));
verifie("... le document porte les deux fentes",antPortDoc(p,0).cpw===true&&proche(antPortDoc(p,0).ecart2,0.2));
antCpwAuDebut();
verifie("... « au debut du ruban » : plus rien derriere",proche(antCpwDe(p).reste,0,0.06)&&p.y<0.06,p.y);
antPtsClic(5,3,0.1);
verifie("un clic sur la masse est refuse",!p.pose);
antGenrePoser(p,"points");
verifie("changer de genre rend un port vertical neuf",antSaisie(p)==="points"&&p.dir==="z"&&!p.cpw&&!p.ecart2);

/* L'impedance : valeurs verifiables a part. Fente = ruban/2 sans dielectrique : k=1/2, 30π/(K/K') ;
   K(0,5)/K(√0,75) = 1,6858/2,1565 = 0,7817. Le plan tres loin rejoint la ligne sans plan. */
verifie("Z0 dans l'air, k = 1/2 : 120,6 ohms",proche(antCpwZ0(1,0.5,1,1,false),120.56,0.1),antCpwZ0(1,0.5,1,1,false));
verifie("... un plan tres loin ne change rien",proche(antCpwZ0(1,0.5,1e3,1,true),antCpwZ0(1,0.5,1e3,1,false),0.1));
verifie("... un plan proche la fait baisser vers celle d'un microruban",(z=>z>20&&z<50)(antCpwZ0(1,1,0.2,4.3,true)),antCpwZ0(1,1,0.2,4.3,true));
verifie("... fini sur un substrat tres mince",isFinite(antCpwZ0(5,1,0.001,4.3,false)));

console.log("\n"+(ok+ko.length)+" verifications, "+(ko.length?ko.length+" ratee(s) : "+ko.join(" ; "):"toutes passees."));
process.exit(ko.length?1:0);
