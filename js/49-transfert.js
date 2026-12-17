"use strict";
/* =============================================================================
   Antenne openEMS — 49-transfert.js
   Envoyer la carte vers un autre outil de WEB·SUITE, et recevoir ce qu'ils
   envoient (js/transfert.js, copie de web_suite, porte le geste).

   Vers WEB_CAO : le cuivre de L'ANTENNE seulement, au format neutre
     web_suite-cuivre-1 (mm, Y vers le haut, repère du fichier), que l'éditeur
     PCB pose en zones, pistes et vias. Ce qu'est « l'antenne » :
       - sur une carte réelle où la recherche a injecté son motif (45), le net
         RECH_NET_ANTENNE, et lui seul : le reste vient déjà du PCB ;
       - sur une carte dessinée (mode conception), tout le cuivre, sauf les
         surfaces des couches de masse : le PCB a déjà la sienne.
     Les fentes de l'antenne partent en `decoupes` (le PCB en fait des
     découpes de zone) : les trous des plans de masse dessinés, ou les fentes
     que la recherche a ôtées de toutes les couches de la carte réelle.
     Une carte importée sans motif n'a pas d'antenne à rendre : on le dit.
   Vers WEB_3D : une esquisse DXF (LWPOLYLINE fermées, mm) du contour de la
     carte et des surfaces de l'antenne, que la conception ouvre en esquisse :
     à extruder, ou à garder pour dessiner le boîtier autour.
   Reçu de WEB_CAO : un IPC-2581, ouvert comme un fichier choisi (charger).
   Reçu de WEB_3D : un STEP, importé en pièce à l'étape « Autour »
     (antPiecesImporter) ; un corps nommé « ANTENNE … » y devient l'antenne.
     Sans carte ouverte, la pièce attend la première carte.
   ============================================================================= */

function trfEchelle(){ return V.unite==="in"?25.4:V.unite==="um"?0.001:1; }

/* Le cuivre de l'antenne, au format neutre ; null (et la raison dite) s'il n'y en a pas. */
function trfCuivre(dire){
  dire=dire||hint;
  const m=V.modele;
  if(!m){ dire("Ouvrez ou dessinez d'abord une carte."); return null; }
  const k=trfEchelle(), mm=p=>(p||[]).map(v=>+(v*k).toFixed(4));
  const rech=(m.nets||[]).indexOf(RECH_NET_ANTENNE), dessin=m.format==="conception-1";
  if(rech<0&&!dessin){
    dire("Pas d'antenne à envoyer : dessinez-la (mode conception) ou laissez la recherche la poser sur la carte réelle.");
    return null;
  }
  const garde=n=>dessin||n===rech;
  const cuivre=c=>V.couches[c]&&V.couches[c].cuivre?V.couches[c]:null;
  const rang=c=>cuivre(c)?cuivre(c).rangCu:0;
  const net=n=>(m.nets||[])[n]||"";
  const d={format:"web_suite-cuivre-1", source:V.fichier||"", cuivres:V.couches.filter(c=>c.cuivre).length,
           surfaces:[], pistes:[], vias:[], decoupes:[]};
  for(const p of m.plans||[]){
    if(!garde(p.n))continue;
    if(dessin&&cuivre(p.c)&&/GROUND/i.test(cuivre(p.c).type)){     // la masse dessinée reste ici, ses fentes partent
      for(const g of p.g||[])for(const t of g.t||[])d.decoupes.push({cu:rang(p.c), o:mm(t)});
      continue;
    }
    for(const g of p.g||[])d.surfaces.push({cu:rang(p.c), net:net(p.n), o:mm(g.o), t:(g.t||[]).map(mm)});
  }
  for(const p of m.pistes||[])
    if(garde(p.n))d.pistes.push({cu:rang(p.c), net:net(p.n), w:+(p.w*k).toFixed(4), p:mm(p.p)});
  for(const q of m.percages||[])
    if(garde(q.n)&&q.p!=="NON_PLATED")d.vias.push({x:+(q.x*k).toFixed(4), y:+(q.y*k).toFixed(4), d:+(q.d*k).toFixed(4), net:net(q.n)});
  const f=typeof RECH_REELLE!=="undefined"&&RECH_REELLE.fentes&&RECH_REELLE.fentes.modele===m?RECH_REELLE.fentes:null;
  if(f)for(const t of f.trous)for(const c of f.couches)d.decoupes.push({cu:rang(c), o:mm(t)});
  if(!d.surfaces.length&&!d.pistes.length&&!d.vias.length&&!d.decoupes.length){ dire("Pas de cuivre d'antenne à envoyer."); return null; }
  return d;
}

/* DXF R12 au plus court, en LWPOLYLINE fermées : ce que lit l'esquisse de WEB_3D (lireDxf). */
function trfDxf(){
  const m=V.modele;
  if(!m){ hint("Ouvrez ou dessinez d'abord une carte."); return null; }
  const k=trfEchelle(), polys=[];
  if(m.contour&&m.contour.o&&m.contour.o.length>=6){
    polys.push(["CARTE",m.contour.o.map(v=>v*k)]);
    for(const t of m.contour.t||[])polys.push(["CARTE",t.map(v=>v*k)]);
  }
  const ant=(m.nets||[]).indexOf(RECH_NET_ANTENNE)>=0||m.format==="conception-1";
  const c=ant?trfCuivre(function(){}):null;
  if(c)for(const s of c.surfaces){
    polys.push(["CUIVRE_"+s.cu,s.o]);
    for(const t of s.t)polys.push(["CUIVRE_"+s.cu,t]);
  }
  if(!polys.length){ hint("Rien à envoyer : ni contour ni cuivre d'antenne."); return null; }
  const l=["999","WEB_ANTENNA - unites : mm","0","SECTION","2","ENTITIES"];
  for(const [calque,p] of polys){
    const n=Math.floor(p.length/2);
    if(n<3)continue;
    l.push("0","LWPOLYLINE","8",calque,"90",String(n),"70","1");
    for(let i=0;i<n;i++)l.push("10",(+p[2*i]).toFixed(4),"20",(+p[2*i+1]).toFixed(4));
  }
  l.push("0","ENDSEC","0","EOF");
  return l.join("\r\n")+"\r\n";
}

function trfNom(ext){ return (String(V.fichier||"antenne").replace(/\.[^.]*$/,"")||"antenne")+ext; }

function trfEnvoyerCao(){
  WebSuiteTransfert.envoyer("pcb",function(){
    const d=trfCuivre();
    return d&&{nom:trfNom("-antenne.json"), contenu:JSON.stringify(d), type:"application/json", role:"cuivre"};
  },hint);
}
function trfEnvoyer3d(){
  WebSuiteTransfert.envoyer("3d",function(){
    const t=trfDxf();
    return t&&{nom:trfNom(".dxf"), contenu:t, type:"application/dxf", role:"esquisse"};
  },hint);
}

/* La pièce reçue de WEB_3D quand aucune carte n'est ouverte : elle attend la
   première, qui passe par `mdlCharger` (fichier ouvert comme carte dessinée).
   La lecture est asynchrone : la pièce arrive après la remise à zéro que
   `poser` fait suivre (antRaz), et reste. */
let TRF_PIECE=null;
function trfRecevoir(f){
  if(/\.(xml|cvg|zip|json)$/i.test(f.name))return charger(f);
  if(/\.(step|stp|iges|igs|brep|brp|stl)$/i.test(f.name)){
    if(V.modele)return antPiecesImporter([f]);
    TRF_PIECE=f;
    hint("« "+f.name+" » reçu de WEB_3D : ouvrez ou dessinez une carte, il s'importera en pièce à l'étape « Autour ».");
    return;
  }
  throw new Error("format non pris en charge ici");
}

if(typeof document!=="undefined"&&typeof WebSuiteTransfert!=="undefined"){
  const chargerAvant=mdlCharger;
  mdlCharger=function(){
    const r=chargerAvant.apply(this,arguments);
    if(TRF_PIECE){ const f=TRF_PIECE; TRF_PIECE=null; antPiecesImporter([f]); }
    return r;
  };
  document.getElementById("bEnvCao").onclick=trfEnvoyerCao;
  document.getElementById("bEnv3d").onclick=trfEnvoyer3d;
  WebSuiteTransfert.recevoir(trfRecevoir);
}
