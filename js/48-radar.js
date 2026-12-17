"use strict";
/* =============================================================================
   Antenne openEMS — 48-radar.js
   LES POINTS D'ALIMENTATION QUE LA CARTE DÉSIGNE ELLE-MÊME. Un fichier IPC-2581
   porte ses composants, leurs pastilles et leurs nets : assez pour repérer où
   l'antenne s'alimente, et y poser le port d'un clic.

     connecteur   référence ou type de connecteur RF (J, X, CN, ANT ; SMA, U.FL,
                  MMCX, MHF, IPEX…), une seule pastille de signal, de la masse
     point de test TP…, une pastille hors masse
     passif       le composant à deux pastilles (C, L, R) dont un net ne va nulle
                  part ailleurs et porte du cuivre : la dernière pièce avant
                  l'antenne
     sélection    le composant sélectionné sur la carte, quel qu'il soit

   Le clic ne fait rien de neuf : il appelle antPortEn (15-overlay2d.js) au
   centre de la pastille, qui désigne l'antenne si rien ne l'est, trouve la
   masse et recale le port. C'est une PROPOSITION : le verdict de l'étape
   « Le port » juge ensuite, comme pour un port posé à la main.
   ============================================================================= */
const RADAR_MAX=6;
const RADAR_RE_RF=/SMA|U\.?FL|MMCX|MHF|IPEX|I-?PEX|COAX|SMP|SMB|\bRF\b|ANTENN/i;
const RADAR_RE_CONN=/^(J|X|CN|CON|P|ANT|AE|E)\d/i;
const RADAR_RE_TEST=/^(TP|PTST|TEST)\d*/i;
const RADAR_RE_PASSIF=/^(C|L|R|FB)\d/i;

/* Le cœur, sans la page : composants = [{ref, type, val, pads:[{n, x, y, c}]}]
   (pastilles déjà en coordonnées du monde), nets = [{pads, pistes, plans}],
   masse(i) dit si le net i est une masse. → candidats triés, RADAR_MAX au plus. */
function radarChercher(composants, nets, masse){
  const out=[];
  for(const comp of composants||[]){
    const pads=(comp.pads||[]).filter(p=>p.n!=null&&p.n>=0);
    const sig=pads.filter(p=>!masse(p.n)), nSig=new Set(sig.map(p=>p.n));
    const aMasse=pads.some(p=>masse(p.n)), nom=(comp.type||"")+" "+(comp.val||"");
    const ref=comp.ref||"";
    let genre=null, pad=null, rang=9;
    if(nSig.size===1&&aMasse&&(RADAR_RE_RF.test(nom)||RADAR_RE_RF.test(ref))){ genre="connecteur"; pad=sig[0]; rang=0; }
    else if(nSig.size===1&&aMasse&&RADAR_RE_CONN.test(ref)&&pads.length<=6){ genre="connecteur"; pad=sig[0]; rang=2; }
    else if(RADAR_RE_TEST.test(ref)&&nSig.size===1){ genre="test"; pad=sig[0]; rang=3; }
    else if(RADAR_RE_PASSIF.test(ref)&&pads.length===2){
      // un net que seul ce composant touche, et qui porte du cuivre : il part vers l'antenne
      pad=sig.find(function(p){ const n=nets[p.n]; return n&&n.pads.length===1&&(n.pistes.length||n.plans.length); });
      if(pad){ genre="passif"; rang=1; }
    }
    if(pad)out.push({ref:ref, genre:genre, net:pad.n, x:pad.x, y:pad.y, c:pad.c, rang:rang});
  }
  return out.sort((a, b)=>a.rang-b.rang||a.ref.localeCompare(b.ref, undefined, {numeric:true})).slice(0, RADAR_MAX);
}

function radarMasse(i){
  if(i===ANT.netMasse)return true;
  const n=V.parNet[i], cl=V.modele&&V.modele.netClasses;
  return !!n&&((cl&&cl[n.nom]==="gnd")||MDL_GND_RE.test(String(n.nom||"").replace(/[\s_-]/g, "")));
}

/* Les pastilles d'un composant, dans le monde. */
function radarPads(comp){
  return (comp.pads||[]).map(function(p){
    const w=mdlPlacer(p.x, p.y, comp.x, comp.y, comp.r, !!comp.m);
    return {n:p.n, x:w.x, y:w.y, c:comp.c};
  });
}

let RADAR_CACHE={modele:null, masse:-2, liste:[]};
function radarCandidats(){
  if(!V.modele||!Array.isArray(V.modele.composants))return [];
  if(RADAR_CACHE.modele!==V.modele||RADAR_CACHE.masse!==ANT.netMasse)
    RADAR_CACHE={modele:V.modele, masse:ANT.netMasse,
                 liste:radarChercher(V.modele.composants.map(c=>({ref:c.ref, type:c.type, val:c.val, pads:radarPads(c)})), V.parNet, radarMasse)};
  const liste=RADAR_CACHE.liste.slice();
  // le composant sélectionné sur la carte, s'il n'est pas déjà proposé
  const sel=V.sel.length?V.sel[V.sel.length-1].s:null;
  const comp=sel&&sel.type==="composant"?V.parRef.get(sel.ref):null;
  if(comp&&!liste.some(q=>q.ref===comp.ref)){
    const pad=radarPads(comp).find(p=>p.n!=null&&p.n>=0&&!radarMasse(p.n));
    if(pad)liste.unshift({ref:comp.ref, genre:"sélection", net:pad.n, x:pad.x, y:pad.y, c:pad.c, rang:-1});
  }
  return liste;
}

const RADAR_NOM={connecteur:"connecteur", test:"point de test", passif:"dernier composant avant l'antenne", "sélection":"composant sélectionné"};

function radarHtml(){
  const liste=radarCandidats();
  if(!liste.length)return "";
  return '<div class="champ radar"><label>Points d\'alimentation repérés <small>un clic pose le port, et désigne l\'antenne si rien ne l\'est</small></label>'+
    liste.map((q, i)=>'<button class="tb mini" data-radar="'+i+'" title="'+aEsc(RADAR_NOM[q.genre])+" — net « "+
      aEsc((V.parNet[q.net]||{}).nom||"?")+' »">⚡ Simuler depuis '+aEsc(q.ref)+" <small>"+aEsc(RADAR_NOM[q.genre])+"</small></button>").join("")+"</div>";
}

function radarPoser(q){
  ANT.portActif=Math.min(ANT.portActif, ANT.ports.length-1);
  antPortEn(q.x, q.y);
  ANT.etape=ANT_ETAPES.findIndex(e=>e.id==="port");
  antAssistantRendre(true);
  if(typeof wsHint==="function")wsHint("Port posé sur "+q.ref+" ("+RADAR_NOM[q.genre]+"). Lisez le verdict de l'étape « Le port » avant de lancer.");
}

/* Un éclair sur chaque candidat, aux étapes où l'on cherche où alimenter. */
function radarPeindre(c, dpr){
  const id=(ANT_ETAPES[ANT.etape]||{}).id;
  if(id!=="cuivre"&&id!=="port")return;
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.font="13px sans-serif"; c.textAlign="center"; c.textBaseline="middle";
  for(const q of radarCandidats()){
    const s=w2s(q.x, q.y);
    c.fillStyle="rgba(20,24,30,.85)"; c.beginPath(); c.arc(s.x, s.y-16, 10, 0, 2*Math.PI); c.fill();
    c.strokeStyle="#f2c744"; c.lineWidth=1.2; c.stroke();
    c.fillStyle="#f2c744"; c.fillText("⚡", s.x, s.y-15);
  }
  c.textAlign="start"; c.textBaseline="alphabetic";
}

window.addEventListener("DOMContentLoaded", function(){
  document.addEventListener("click", function(ev){
    const b=ev.target.closest&&ev.target.closest("[data-radar]");
    if(!b)return;
    const q=radarCandidats()[+b.dataset.radar];
    if(q)radarPoser(q);
  });
});
