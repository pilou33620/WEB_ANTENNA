/* =============================================================================
   Banc d'essai de l'envoi vers les autres outils (js/49-transfert.js) : quel
   cuivre est « l'antenne », en millimètres, et l'esquisse DXF pour WEB_3D.

     node test/banc-transfert.js

   Le modèle est écrit à la main, à la forme de celui du lecteur IPC-2581 ;
   le geste lui-même (js/transfert.js) a son banc dans web_suite.
   ============================================================================= */
const fs=require("fs");
const path=require("path");

let ok=0; const ko=[];
function verifie(nom,cond,detail){
  if(cond){ ok++; console.log("  ok   "+nom); }
  else { ko.push(nom); console.log("  RATE "+nom+"   "+(detail||"")); }
}

const dits=[];
global.hint=t=>dits.push(t);
global.RECH_NET_ANTENNE="ANTENNE_RECH";
(0,eval)(fs.readFileSync(path.join(__dirname,"..","js","49-transfert.js"),"utf8").replace(/^"use strict";/,""));

const couches=[{cuivre:true,rangCu:0,type:"SIGNAL"},{cuivre:false},{cuivre:true,rangCu:1,type:"GROUND"}];
const carre=[0,0,1,0,1,1,0,1];

/* une carte réelle en pouces, où la recherche a posé son motif sous ANTENNE_RECH */
global.V={unite:"in", fichier:"carte.xml", couches:couches, modele:{
  nets:["GND","ANTENNE_RECH"], contour:{o:[0,0,2,0,2,1,0,1],t:[]},
  plans:[{c:2,n:0,g:[{o:carre,t:[]}]},{c:0,n:1,g:[{o:carre,t:[[0.2,0.2,0.4,0.2,0.4,0.4]]}]}],
  pistes:[{c:0,n:1,w:0.01,p:[0,0,1,0]},{c:0,n:0,w:0.01,p:[0,0,1,1]}],
  percages:[{x:0.5,y:0.5,d:0.012,p:"PLATED",n:1},{x:1,y:1,d:0.1,p:"NON_PLATED",n:1}]}};
let d=trfCuivre();
verifie("carte réelle : seul le net de la recherche part",d&&d.surfaces.length===1&&d.pistes.length===1&&d.vias.length===1,JSON.stringify(d));
verifie("carte réelle : pouces convertis en mm",d&&d.surfaces[0].o[2]===25.4&&d.pistes[0].w===0.254&&d.vias[0].d===0.3048&&d.surfaces[0].t[0][2]===10.16);
verifie("carte réelle : rang de couche et compte de cuivres",d&&d.surfaces[0].cu===0&&d.cuivres===2&&d.surfaces[0].net==="ANTENNE_RECH");
verifie("carte réelle : sans pose retenue, pas de fente",d&&d.decoupes.length===0);
global.RECH_REELLE={fentes:{modele:V.modele, trous:[[0.1,0.1,0.2,0.1,0.2,0.2]], couches:[0,2]}};
d=trfCuivre();
verifie("carte réelle : la fente de la pose part sur chaque cuivre, en mm",d&&d.decoupes.length===2&&d.decoupes[1].cu===1&&d.decoupes[0].o[2]===5.08,JSON.stringify(d&&d.decoupes));
RECH_REELLE.fentes.modele={};
verifie("carte réelle : la fente d'une autre pose ne part pas",trfCuivre().decoupes.length===0);

/* la même carte sans motif : rien à rendre, et on le dit */
V.modele.nets=["GND","SIG"]; dits.length=0;
verifie("carte importée sans motif : rien n'est envoyé",trfCuivre()===null&&/Pas d'antenne/.test(dits[0]));

/* une carte dessinée : tout son cuivre, sauf les surfaces de la couche de masse */
V.unite="mm";
V.modele={format:"conception-1", nets:["ANT","GND"], contour:{o:[0,0,30,0,30,20,0,20],t:[]},
  plans:[{c:0,n:0,g:[{o:carre,t:[]}]},{c:2,n:1,g:[{o:[0,0,30,0,30,20,0,20],t:[[10,9,20,9,20,11,10,11]]}]}],
  pistes:[{c:0,n:0,w:1,p:[0,0,5,0]}], percages:[{x:1,y:1,d:0.4,p:"PLATED",n:1}]};
d=trfCuivre();
verifie("carte dessinée : la masse dessinée reste, le reste part",d&&d.surfaces.length===1&&d.surfaces[0].net==="ANT"&&d.pistes.length===1&&d.vias.length===1,JSON.stringify(d));
verifie("carte dessinée : la fente du plan de masse part en découpe, sur sa couche",d&&d.decoupes.length===1&&d.decoupes[0].cu===1&&d.decoupes[0].o[0]===10,JSON.stringify(d&&d.decoupes));

/* l'esquisse DXF : le contour et les surfaces de l'antenne, en LWPOLYLINE fermées */
const dxf=trfDxf();
const n=(dxf.match(/LWPOLYLINE/g)||[]).length;
verifie("DXF : contour + surface d'antenne",n===2,n+" polylignes");
verifie("DXF : sommets en mm, polyligne fermée",/\r\n10\r\n30\.0000\r\n20\r\n0\.0000/.test(dxf)&&/70\r\n1\r\n/.test(dxf)&&/EOF\r\n$/.test(dxf));
V.modele=null; dits.length=0;
verifie("sans carte : rien, et on le dit",trfDxf()===null&&trfCuivre()===null&&dits.length===2);

console.log(ko.length?"\n"+ko.length+" RATÉ(S)":"\nbanc-transfert : "+ok+" ok");
process.exit(ko.length?1:0);
