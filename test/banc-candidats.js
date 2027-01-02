/* =============================================================================
   Banc d'essai des candidats de la recherche d'antenne (js/41-candidats.js).

     node test/banc-candidats.js

   Il charge les vrais gabarits (20-conception.js, 22-antennes.js) et exerce la
   carte équivalente, la génération, la pose et le réaccord. Il n'ouvre pas de
   navigateur et n'appelle pas le serveur : que le solveur ACCEPTE le modèle
   posé n'est pas de son ressort.
   ============================================================================= */
const fs=require("fs");
const path=require("path");
const JS=path.join(__dirname, "..", "js");

let ok=0; const ko=[];
function verifie(nom, cond, detail){
  if(cond){ ok++; console.log("  ok   "+nom); }
  else { ko.push(nom); console.log("  RATE "+nom+"   "+(detail||"")); }
}

global.window={addEventListener(){}};
global.document={getElementById(){ return null; }, querySelector(){ return null; }, querySelectorAll(){ return []; },
                 addEventListener(){}, body:{classList:{toggle(){}, remove(){}, add(){}}}};
global.localStorage={getItem(){ return null; }, setItem(){}};
global.V={unite:"mm", couches:[], parNet:[], sel:[], modele:null, fichier:"", vue:{scale:1, ox:0, oy:0, flip:false}};
global.LT={pile:[], cu:[], gap:[]};
global.LT_ER=4.3; global.LT_DF=0.02;          // les replis de 02-modele.js
global.mdlEsc=s=>String(s);
global.mdlDansPoly=()=>false;
global.hint=function(){};
/* Ce que conReprendreSelection lit du modèle chargé : les noms des couches de cuivre. */
global.mdlCharger=function(m){ V.modele=m; V.couches=m.empilage.map((e, i)=>({nom:e.nom, i:i, cuivre:e.type!=="DIELECTRIC"})); };
global.pnlTout=function(){}; global.fit=function(){}; global.dessiner=function(){}; global.antMaj=function(){};

function charger(nom){
  const src=fs.readFileSync(path.join(JS, nom), "utf8")
    .replace(/^"use strict";/, "")
    .replace(/^(const|let) /gm, "var ");
  (0, eval)(src);
}
charger("25-polygones.js");
charger("10-etat.js");
global.CON={unite:"mm"};
charger("23-panneau-conception.js");      // conLong : les fiches des gabarits
charger("20-conception.js");
charger("22-antennes.js");
global.antKmm=()=>1;
charger("33-pieces.js");                  // les maillages des pièces : rechCollision les lit
/* Doublure de l'état partagé d'A (40-cahier.js), conforme au contrat. */
global.RECH={spec:{s11_db:-10, rendement_db:-3, dir_max_dbi:null, gain_min_dbi:null, technos:["pcb", "fil", "cms"], stricte:false, budget_s:900,
                   protocole:"ble", f1:2.4e9, f2:2.4835e9, essais:20, finalistes:5,
                   cms:{L:3.2, W:1.6, H:1.1, er:20, degL:5, degW:3, pastille:0.5}},
             zone:null, carte:null, etat:null};
charger("41-candidats.js");
{ const s42=fs.readFileSync(path.join(__dirname, "..", "js", "42-recherche.js"), "utf8"), i=s42.indexOf("function rechFragile("); (0, eval)(s42.slice(i, s42.indexOf("\n}", i)+2)); }

const SPEC=RECH.spec;
const spec=o=>Object.assign({}, SPEC, o);
/* Une carte de conception 60 × 40 mm, FR-4 deux couches. */
function carteAvec(zone){
  CON.actif=true; CON.pile=conPileDefaut(); CON.carte={L:60, W:40};
  RECH.zone=zone;
  const c=rechCarteCapturer();
  CON.actif=false;
  return c;
}
const ZONES={haut:{x1:5, y1:28, x2:55, y2:40}, bas:{x1:5, y1:0, x2:55, y2:12},
             gauche:{x1:0, y1:4, x2:12, y2:36}, droite:{x1:48, y1:4, x2:60, y2:36}};
const dans=(e, z, tol)=>e.x1>=z.x1-tol&&e.y1>=z.y1-tol&&e.x2<=z.x2+tol&&e.y2<=z.y2+tol;
/* La zone agrandie du pied d'alimentation, côté masse seulement. */
function zonePied(c, pied){
  const z=Object.assign({}, c.zone);
  if(c.bord==="haut")z.y1-=pied; else if(c.bord==="bas")z.y2+=pied;
  else if(c.bord==="gauche")z.x2+=pied; else z.x1-=pied;
  return z;
}

console.log("1. La carte équivalente");
for(const b of Object.keys(ZONES)){
  const c=carteAvec(Object.assign({h:20}, ZONES[b]));
  verifie("zone sur le bord « "+b+" » reconnue", c.bord===b&&c.L===60&&c.W===40, c.bord);
  verifie("  h recopié, plus de hb", c.zone.h===20&&!("hb" in c.zone));
}
verifie("pile au format CON.pile, deux cuivres", carteAvec(ZONES.haut).pile.filter(e=>e.k==="cu").length===2);
verifie("zone sans h : zone plane", carteAvec(ZONES.haut).zone.h===0);
verifie("zone relue avec hb : ignoré", (z=>z.h===3&&!("hb" in z))(carteAvec(Object.assign({h:3, hb:7}, ZONES.haut)).zone));
{ /* La zone d'un client, le 21/12/2026 : toute la largeur d'une carte de 70 × 70, tirée à 0,85 mm du bord du haut.
     Seuls la gauche et la droite étaient « touchées », sans masse derrière : aucun motif ne logeait. */
  CON.actif=true; CON.pile=conPileDefaut(); CON.carte={L:70, W:70}; RECH.zone={x1:0, y1:49.3, x2:70, y2:69.15, h:0};
  const c=rechCarteCapturer(), l=rechCandidats(c, SPEC);
  verifie("bande sur toute la largeur, à 0,85 mm du haut : le bord est « haut », la zone va jusqu'à lui, et des motifs y logent",
          c.bord==="haut"&&c.zone.y2===70&&c.zone.y1===49.3&&["ifa", "mifa", "monopole"].every(m=>l.some(x=>x.motif===m)), c.bord+" "+JSON.stringify(c.zone)+" "+l.map(x=>x.motif));
  let refus="";
  RECH.zone={x1:0, y1:0.5, x2:70, y2:69.5, h:0};
  try{ rechCarteCapturer(); }catch(e){ refus=e.message; }
  verifie("zone sur presque toute la carte : refusée, faute de masse", /pas de masse/.test(refus), refus);
  CON.actif=false;
}
{ /* Des zones dessinées point par point, sur la carte de 60 × 40. */
  const stub=global.mdlDansPoly;
  global.mdlDansPoly=(p, x, y)=>{ let d=false; for(let i=0, j=p.length-2; i<p.length; j=i, i+=2)
    if((p[i+1]>y)!==(p[j+1]>y)&&x<(p[j]-p[i])*(y-p[i+1])/(p[j+1]-p[i+1])+p[i])d=!d; return d; };
  const zone=(pts, h)=>({x1:Math.min(...pts.map(p=>p[0])), y1:Math.min(...pts.map(p=>p[1])), x2:Math.max(...pts.map(p=>p[0])), y2:Math.max(...pts.map(p=>p[1])), h:h||0, pts:pts});
  const dedans=(p, x, y)=>mdlDansPoly([].concat(...p), x, y), aire=p=>Math.abs(polyAire([].concat(...p)));
  /* une équerre : bandeau de 50 × 10 en haut, et un pan de 12 mm qui descend jusqu'à 14 mm du bas */
  const L=[[5, 40], [55, 40], [55, 30], [17, 30], [17, 14], [5, 14]];
  const c=carteAvec(zone(L)), z=c.zone;
  verifie("équerre : l'antenne prend le bandeau, le pan qui descend garde sa masse",
          c.bord==="haut"&&[z.x1, z.y1, z.x2, z.y2].join()==="5,30,55,40"&&Math.abs(aire(z.pts)-500)<0.01, JSON.stringify(z));
  const L2=[[5, 40], [55, 40], [55, 36], [35, 36], [35, 20], [5, 20]], c2=carteAvec(zone(L2)), l2=rechCandidats(c2, SPEC);
  verifie("équerre au pan plus grand : l'antenne prend le pan, le bandeau à côté est dégagé aussi",
          [c2.zone.x1, c2.zone.y1, c2.zone.x2, c2.zone.y2].join()==="5,20,35,40"&&Math.abs(aire(c2.zone.pts)-680)<0.01, JSON.stringify(c2.zone));
  const horsZone=l2.filter(x=>x.techno==="pcb"&&x.motif!=="fente").filter(function(x){
    const t=rechTracer(c2, x, SPEC);
    return !(t.trous.length===1&&t.trous[0].pts&&dans(t.emprise, c2.zone, 1e-6)&&dedans(c2.zone.pts, t.emprise.x1+0.01, t.emprise.y1+0.01));
  });
  verifie("  des motifs imprimés y logent, tous dans le contour", l2.some(x=>x.motif==="mifa")&&!horsZone.length, l2.map(x=>x.motif)+" / "+horsZone.length);
  const strict=rechTracer(c2, l2.find(x=>x.motif==="mifa"), spec({stricte:true}));
  verifie("  zone stricte : la masse avance dans le contour", strict.pied===0&&aire(strict.trous[0].pts)<680-1&&aire(strict.trous[0].pts)>300, aire(strict.trous[0].pts));
  rechPoser(c2, l2.find(x=>x.motif==="mifa"), SPEC);
  const tr=CON.elements.filter(e=>e.trou&&e.type==="poly");
  verifie("  posé : la masse est découpée selon le contour, pas selon sa boîte", tr.length===1&&Math.abs(aire(tr[0].pts)-680)<0.01, tr.length);
  CON.actif=false;
  /* un pan coupé : le rectangle reste dans le contour, à 5 % du meilleur (30 × 20 au milieu d'un triangle de 60 × 40) */
  const T=[[0, 0], [60, 0], [0, 40]], ut=rechZoneUtile(T, 60, 40);
  verifie("contour oblique : le rectangle tient dedans, près du plus grand possible",
          (ut.x2-ut.x1)*(ut.y2-ut.y1)>570&&ut.x2/60+ut.y2/40<=1+1e-6, JSON.stringify(ut));
  verifie("zone qui frôle le bord : collée", rechZoneUtile([[5, 39.2], [30, 39], [30, 25], [5, 25]], 60, 40).y2===40);
  verifie("les quatre bords rendent le même rectangle", ["haut", "bas", "gauche", "droite"].every(function(b){
    const p=L2.map(q=>({haut:q, bas:[60-q[0], 40-q[1]], gauche:[60-q[1]*1.5, q[0]/1.5], droite:[q[1]*1.5, 40-q[0]/1.5]})[b]);
    const x=carteAvec(zone(p));
    return x.bord===b&&Math.abs((x.zone.x2-x.zone.x1)*(x.zone.y2-x.zone.y1)-600)<0.1&&Math.abs(aire(x.zone.pts)-680)<0.1;
  }));
  let r="";
  try{ carteAvec(zone([[20, 15], [40, 15], [30, 25]])); }catch(e){ r=e.message; }
  verifie("contour au milieu de la carte : refusé", /aucun rectangle contre un bord/.test(r), r);
  global.mdlDansPoly=stub;
}
let refusMilieu="";
try{ carteAvec({x1:20, y1:15, x2:40, y2:25}); }catch(e){ refusMilieu=e.message; }
verifie("zone au milieu de la carte refusée, avec la raison", /aucun bord/.test(refusMilieu), refusMilieu);
let refusAbsente="";
try{ carteAvec(null); }catch(e){ refusAbsente=e.message; }
verifie("zone absente refusée", refusAbsente.length>0);
/* Carte importée : origine décalée, empilage lu dans LT. */
CON.actif=false;
V.bbox={x1:10, y1:20, x2:70, y2:60}; V.modele={};
LT.cu=[{nom:"TOP", ep:0.035}, {nom:"BOTTOM", ep:0.035}];
LT.gap=[{t:1.5, er:4.4, df:0.018, erSrc:"fichier"}];
RECH.zone={x1:15, y1:48, x2:65, y2:60, h:3};
const imp=rechCarteCapturer();
verifie("carte importée : zone ramenée à l'origine de la carte",
        imp.origine[0]===10&&imp.origine[1]===20&&imp.zone.x1===5&&imp.zone.y2===40&&imp.bord==="haut");
verifie("carte importée : empilage repris (εr, épaisseur)",
        imp.pile.length===3&&imp.pile[1].er===4.4&&imp.pile[1].ep===1.5&&imp.pile[2].role==="gnd");
verifie("carte deux couches sans rôle déclaré : masse en couche 2, et c'est dit", imp.hyp.includes("« BOTTOM » (couche 2)"), imp.hyp);
LT.gap=[{t:1.5, er:4.3, df:0.02, erSrc:""}];
LT.cu.forEach(c=>{ c.plan=c.nom==="BOTTOM"; });
const muet=rechCarteCapturer();
verifie("permittivité absente : FR-4 supposé, et dit (plus de refus)",
        muet.pile[1].er===4.3&&/suppose : permittivité absente, FR-4/.test(muet.hyp)&&!/couche 2/.test(muet.hyp), muet.hyp);
/* Quatre couches, la masse en couche 3 : la couche 2 (signal) est fusionnée dans le diélectrique,
   la masse de référence est la couche 3, la couche 4 reste derrière. */
LT.cu=[{nom:"L1", ep:0.035}, {nom:"L2", ep:0.018}, {nom:"L3", ep:0.018, plan:true}, {nom:"L4", ep:0.035, plan:true}];
LT.gap=[{t:0.2, er:4.0, df:0.02, erSrc:"fichier"}, {t:0.6, er:4.5, df:0.02, erSrc:"fichier"}, {t:0.7, er:4.4, df:0.02, erSrc:"fichier"}];
const q=rechCarteCapturer(), cus=q.pile.filter(e=>e.k==="cu");
verifie("4 couches, masse en couche 3 : antenne contre L3, à 0,8 mm (εr moyen 4,375), L4 derrière",
        cus.map(e=>e.nom+":"+e.role).join(" ")==="L1:signal L3:gnd L4:gnd"&&q.pile[1].ep===0.8&&q.pile[1].er===4.375&&!q.hyp,
        JSON.stringify(q.pile.map(e=>[e.nom, e.ep, e.er, e.role]))+" "+q.hyp);
LT.gap=[];
const vide=rechCarteCapturer();
verifie("4 couches sans épaisseurs : l'empilage FR-4 1,6 mm du catalogue, et c'est dit",
        Math.abs(vide.pile.filter(e=>e.k==="die").reduce((s, e)=>s+e.ep, 0)-1.495)<1e-9&&/4 couches · FR-4 1,6 mm/.test(vide.hyp), vide.hyp);
LT.cu=[{nom:"TOP", ep:0.035}, {nom:"BOTTOM", ep:0.035}];        // la carte deux couches des essais qui suivent
LT.gap=[{t:1.5, er:4.4, df:0.018, erSrc:"fichier"}];

console.log("2. Les candidats, zone sur chaque bord (h = 20 mm)");
for(const b of Object.keys(ZONES)){
  const c=carteAvec(Object.assign({h:20}, ZONES[b]));
  const l=rechCandidats(c, SPEC);
  verifie(b+" : des candidats, "+SPEC.essais+" au plus", l.length>0&&l.length<=SPEC.essais, String(l.length));
  verifie(b+" : identifiants uniques", new Set(l.map(x=>x.id)).size===l.length&&l.every(x=>/^c\d\d$/.test(x.id)));
  verifie(b+" : les trois technos présentes", ["pcb", "fil", "cms"].every(t=>l.some(x=>x.techno===t)),
          l.map(x=>x.motif).join(",")+" "+(l.raison||""));
  verifie(b+" : du JSON pur, avec sa cote d'accord",
          l.every(x=>JSON.stringify(JSON.parse(JSON.stringify(x)))===JSON.stringify(x)&&x.cotes[x.accord]>0&&x.nom&&x.note));
  const hors=l.filter(function(x){
    const t=rechTracer(c, x, SPEC);
    const zp=zonePied(c, t.pied);
    return !dans(t.emprise, c.zone, 1e-6)||t.emprise.z>c.zone.h||
           !t.elements.filter(e=>!e.trou).every(e=>dans(conBoite(e), zp, 1e-3))||
           !t.fils.every(g=>antFilTrace(g).pts.every(p=>dans({x1:p[0], y1:p[1], x2:p[0], y2:p[1]}, c.zone, 1e-6)))||
           !dans({x1:t.port.x, y1:t.port.y, x2:t.port.x, y2:t.port.y}, {x1:0, y1:0, x2:c.L, y2:c.W}, 0);
  });
  verifie(b+" : tous les candidats dans la zone", !hors.length, hors.map(x=>x.id+" "+x.motif).join(", "));
  verifie(b+" : le pied d'alimentation des fils et du bloc CMS ne sort pas de la zone",
          l.filter(x=>x.techno==="fil").every(x=>rechTracer(c, x, SPEC).pied===0));
}
{ /* le perçage minimal du fabricant (question du client) : les vias de l'antenne ne descendent pas dessous */
  const s40=fs.readFileSync(path.join(JS, "40-cahier.js"), "utf8"), i=s40.indexOf("function rechClient(");
  (0, eval)(s40.slice(i, s40.indexOf("\n", i)));
  const c=carteAvec(Object.assign({h:0}, ZONES.haut)), l=rechCandidats(c, SPEC).filter(x=>x.motif==="ifa");
  const vias=sp=>l.flatMap(x=>rechTracer(c, x, sp).elements.filter(e=>e.type==="via").map(e=>e.d));
  const avant=vias(SPEC), apres=vias(spec({client:{regles:{ignore:false, ecart:0.15, via:0.9}}})), ignore=vias(spec({client:{regles:{ignore:true, via:0.9}}}));
  verifie("règles du fabricant : vias d'au moins 0,9 mm ; ignorées, rien ne change",
          avant.length>0&&apres.every(d=>d>=0.9)&&avant.some(d=>d<0.9)&&JSON.stringify(ignore)===JSON.stringify(avant), JSON.stringify([avant, apres]));
}
{ /* l'écart mini entre deux cuivres qui ne se touchent pas */
  const R=(x1, y1, x2, y2)=>({type:"rect", cu:1, x1, y1, x2, y2});
  verifie("écart : deux rectangles à 0,2 mm → 0,2 ; qui se touchent ou l'un dans l'autre → rien ; autre couche → rien",
          rechEcartMin([R(0, 0, 1, 1), R(1.2, 0, 2, 1)])===0.2&&rechEcartMin([R(0, 0, 1, 1), R(1, 0, 2, 1)])===null&&
          rechEcartMin([R(0, 0, 3, 3), R(1, 1, 2, 2)])===null&&rechEcartMin([R(0, 0, 1, 1), Object.assign(R(1.2, 0, 2, 1), {cu:2})])===null);
  verifie("écart : une piste de 0,4 mm d'axe à 0,5 mm d'un rectangle → 0,3 ; un via de 0,4 mm à 1 mm d'un bord → 0,8",
          rechEcartMin([R(0, 0, 1, 1), {type:"piste", cu:1, w:0.4, pts:[[1.5, -1], [1.5, 2]]}])===0.3&&
          rechEcartMin([R(0, 0, 1, 1), {type:"via", x:2, y:0.5, d:0.4}])===0.8);
  const c=carteAvec(Object.assign({h:0}, ZONES.haut));
  const l=rechCandidats(c, SPEC).filter(x=>x.techno==="pcb"), gros=spec({client:{regles:{ignore:false, ecart:1.5, via:0}}});
  const refuses=l.filter(x=>{ try{ rechTracer(c, x, gros); return false; }catch(e){ return /écart mini du fabricant/.test(e.message); } });
  verifie("écart mini de 1,5 mm : les motifs imprimés plus serrés sont refusés, avec la raison", refuses.length>0, refuses.length+"/"+l.length);
  { const l=rechCandidats(c, SPEC).filter(x=>x.motif==="ifa"&&!x.cotes.lp), regle=via=>l.map(x=>{ try{ return rechTracer(c, x, spec({client:{regles:{ignore:false, ecart:0.15, via:via}}})).elements.filter(e=>e.type==="via"); }catch(e){ return null; } });
    const fins=regle(0.3), seuls=regle(0.6), n=l.map(x=>rechTracer(c, x, SPEC).elements.filter(e=>e.type==="via").length);
    verifie("écart de 0,15 mm par défaut : le court-circuit des F inversés passe, vias plus fins, ou un seul si le perçage mini l'interdit",
            l.length>0&&n.every(k=>k===2)&&fins.every(v=>v&&v.length===2&&v[0].d>=0.3&&v[0].d<0.6)&&seuls.every(v=>v&&v.length===1&&v[0].d>=0.6), JSON.stringify([n, fins, seuls])); }
  verifie("la sortie RF de la puce fait la résistance du port ; 50 Ω sans réponse",
          rechRPort(spec({client:{reseau:{ignore:false, place:"oui", z:100}}}))===100&&rechRPort(SPEC)===50);
  const u=(ou, bord)=>rechClientPrims({L:60, W:40, bord:bord, pile:[{k:"cu"}, {k:"die", ep:0.2}, {k:"cu"}, {k:"die", ep:1}, {k:"cu"}], zone:{x1:0, y1:30, x2:20, y2:40}}, spec({client:{usage:{ignore:false, ou:ou, dist:3}}}));
  const m=u("metal", "haut")[0], co=u("corps", "haut")[0], ma=u("main", "haut")[0];
  verifie("usage : métal, plaque débordante sous la carte à 3 mm ; corps, dalle de tissu de 20 mm ; main, sous la carte hors de la zone ; table ou ignoré, rien",
          m.materiau==="metal"&&m.b[2]===-3&&m.a[2]===-4&&m.a[0]===-10&&m.b[0]===70&&
          co.materiau==="dielectrique"&&co.er===40&&co.df>0.25&&co.df<0.3&&co.a[2]===-23&&
          ma.a[1]===0&&ma.b[1]===30&&ma.b[0]===60&&ma.client&&ma.motif&&
          u("table", "haut").length===0&&rechClientPrims({L:60, W:40, bord:"haut", zone:{x1:0, y1:30, x2:20, y2:40}}, SPEC).length===0,
          JSON.stringify([m, co, ma]));
  const bords=["haut", "bas", "gauche", "droite"].map(b=>{ const p=u("metal_bord", b)[0]; return [].concat(p.a.slice(0, 2), p.b.slice(0, 2)).join(); });
  verifie("antenne dépassant du métal : la plaque s'arrête au ras de la zone, du côté du bord",
          bords.join(" ")==="-10,-10,70,30 -10,40,70,50 20,-10,70,50 -10,-10,0,50", bords.join(" "));
  const vis=["haut", "bas", "gauche", "droite"].map(b=>u("metal_vis", b).slice(1).map(o=>[(o.a[0]+o.b[0])/2, (o.a[1]+o.b[1])/2]).join("/"));
  const v1=u("metal_vis", "haut")[1];
  verifie("vis de masse : deux, au bord de la masse, de la plaque jusqu'au plan de masse (ici à l'intérieur de la carte)",
          vis.join(" ")==="3,27/57,27 3,43/57,43 23,3/23,37 -3,3/-3,37"&&v1.a[2]===-3&&v1.b[2]===1&&v1.materiau==="metal", vis.join(" ")+JSON.stringify(v1));
  const am=(ou, dist)=>rechCandidats(c, spec({client:{usage:{ignore:false, ou:ou, dist:dist}}})).avis||"";
  verifie("métal trop près sous l'antenne : dit avant le calcul, avec la distance qu'il faut ; assez loin, ou l'antenne dépassant, rien",
          /dépasser du métal.*à 7 mm au moins/.test(am("metal", 3))&&!am("metal", 7)&&!am("metal_bord", 3)&&!am("metal_vis", 3)&&!am("corps", 3), am("metal", 3));
}

{ /* CARTE TROP PETITE POUR LA BANDE : les dix cartes du 01/01/2027. Une seule manquait sa bande faute de taille. */
  const t=(L, W, f1, f2, o)=>rechTropPetite(spec(Object.assign({f1:f1*1e6, f2:f2*1e6}, o)), {L:L, W:W, bord:(o&&o.bord)||"haut"});
  const c02=t(60, 40, 902, 928);
  verifie("carte trop petite : 60 × 40 à 902 – 928 MHz, dit avec ce qu'elle tient, la taille et la bande qu'il faudrait",
          !!c02&&/possible, mais en agrandissant la carte : à 60 × 115 mm environ.*tiennent environ 15 MHz de large, et vous en demandez 26\..*Réduire la bande à 11 MHz/.test(c02.texte), c02&&c02.texte);
  const autres=[[60, 115, 902, 928], [60, 105, 863, 870], [55, 35, 1559, 1610], [45, 35, 1880, 1900], [30, 30, 2400, 2483.5], [40, 30, 2500, 2690],
                [35, 35, 3300, 3800], [30, 30, 4400, 5000], [30, 25, 5150, 5850], [25, 25, 5725, 5875]].filter(x=>t(...x));
  verifie("carte trop petite : rien pour les huit cartes assez grandes, ni pour les deux autres à la taille conseillée", autres.length===0, JSON.stringify(autres));
  const juste=[t(60, 40, 863, 870), t(60, 80, 902, 928)];
  verifie("carte juste : elle tient la bande mais pas l'écart de fabrication, et c'est dit sans la dire trop petite",
          juste.every(x=>x&&x.juste&&/^Carte juste/.test(x.titre))&&/à 60 × 105 mm.*vous en demandez 7 : il en faudrait 42/.test(juste[0].texte)&&!c02.juste&&
          !t(60, 40, 863, 870, {client:{usage:{ignore:false, ou:"main", dist:3}}}), juste[0]&&juste[0].texte);
  const g=t(40, 60, 902, 928, {bord:"gauche"});
  verifie("carte trop petite : antenne à gauche, c'est l'autre côté qui s'allonge ; contre du métal ou sans bande, rien",
          !!g&&/à 115 × 60 mm/.test(g.texte)&&!t(60, 40, 902, 928, {client:{usage:{ignore:false, ou:"metal", dist:3}}})&&!rechTropPetite(spec({f1:null, f2:null}), {L:60, W:40})&&!rechTropPetite(SPEC, null), g&&g.texte);
  const s=spec({f1:902e6, f2:928e6}), k={L:60, W:40, bord:"haut"}, e=(id, ok)=>({ecarts:[{id:id, ok:ok}]});
  verifie("carte trop petite : après la recherche, seulement si le S11 manque",
          !!rechTailleEnCause(e("s11", false), s, k)&&!rechTailleEnCause(e("s11", true), s, k)&&!rechTailleEnCause(e("rendement", false), s, k)&&!rechTailleEnCause(null, s, k));
  const k1=spec({f1:863e6, f2:870e6, s11_db:-10}), frag=t=>({conforme:true, resume:{tolerance:{pct:2, s11_pire_db:t}}, ecarts:[{id:"s11", ok:true}]});
  verifie("carte juste : après la recherche, si l'antenne est fragile ; trop petite, non", !!rechTailleEnCause(frag(-3), k1, k)&&!rechTailleEnCause(frag(-11), k1, k)&&!rechTailleEnCause(frag(-3), s, k));
  const avis=rechCandidats(carteAvec({x1:0, y1:27, x2:60, y2:40, h:0}), s).avis||"";
  verifie("carte trop petite : dit dans le devis, avant le calcul", /Carte trop petite pour cette bande/.test(avis), avis);
}

console.log("3. Le cahier des charges borne la liste");
const cH=carteAvec(Object.assign({h:20}, ZONES.haut));
verifie("essais = 4 : quatre candidats au plus", rechCandidats(cH, spec({essais:4})).length===4);
{ /* La largeur de piste du cahier : tenue sur les cotes de largeur, pas sur une ligne 50 Ω. */
  const cotesW=l=>[].concat.apply([], l.map(x=>["wb", "wr"].filter(k=>typeof x.cotes[k]==="number").map(k=>x.cotes[k])));
  const libre=cotesW(rechCandidats(cH, spec({technos:["pcb"]}))), fin=rechCandidats(cH, spec({technos:["pcb"], piste_max:0.5}));
  verifie("piste maxi 0,5 mm : aucune largeur de bras au-delà, et c'est dit",
          libre.some(w=>w>0.5)&&fin.length>0&&cotesW(fin).length>0&&cotesW(fin).every(w=>w<=0.5)&&fin.some(x=>/piste imposée à 0,5 mm/.test(x.note)),
          JSON.stringify(cotesW(fin)));
  verifie("piste mini 1,2 mm : aucune largeur de bras en deçà",
          (l=>l.length>0&&cotesW(l).every(w=>w>=1.2))(rechCandidats(cH, spec({technos:["pcb"], piste_min:1.2}))));
}
verifie("technos = pcb seul : rien d'autre", rechCandidats(cH, spec({technos:["pcb"]})).every(x=>x.techno==="pcb"));
verifie("technos = fil seul : brin et hélice",
        (l=>l.length>0&&l.every(x=>x.techno==="fil")&&l.some(x=>x.motif==="helice")&&l.some(x=>x.motif==="brin"))
        (rechCandidats(cH, spec({technos:["fil"]}))));
{ const hel=h=>rechCandidats(carteAvec(Object.assign({h:h}, ZONES.haut)), spec({technos:["fil"], motifs:["helice"]})), et=l=>l.filter(x=>/étirée/.test(x.note));
  const l=et(hel(18)), q=l.length?l[0].cotes:{};
  verifie("hélice debout : une forme étirée prend la hauteur de la zone (18 mm), sans en sortir ; dans 7,5 mm, il n'y a rien à étirer",
          l.length>0&&q.h+q.N*q.p>14&&q.h+q.N*q.p<18&&q.p<=1.4*q.D+1e-9&&hel(7.5).length>0&&et(hel(7.5)).length===0, JSON.stringify(l.map(x=>x.cotes)));
}
verifie("plusieurs jeux de cotes par motif",
        (l=>["ifa", "mifa"].every(m=>l.filter(x=>x.motif===m).length>=3))(rechCandidats(cH, spec({technos:["pcb"]}))));
{ /* L'IFA haut : proposé en deuxième quand la zone loge 1,3 fois la hauteur classique, jamais sinon. */
  const l=rechCandidats(cH, spec({technos:["pcb"]})).filter(x=>x.motif==="ifa"), h=l.filter(x=>/haut : résistance relevée/.test(x.note));
  verifie("IFA haut : en deuxième, bras inchangé, 1,3 à 1,6 fois la hauteur classique — ou absent si la zone ne le loge pas",
          h.length===0?l.every(x=>x.cotes.ha<=l[0].cotes.ha*1.3):h.length===1&&l[1]===h[0]&&h[0].cotes.La===l[0].cotes.La&&
          h[0].cotes.ha>=1.3*l[0].cotes.ha-1e-9&&h[0].cotes.ha<=1.6*l[0].cotes.ha+1e-3, l.map(x=>x.cotes.ha).join(" ")+" / "+h.length);
  console.log("    (IFA haut présent sur cette zone : "+(h.length===1)+")"); }
{ /* La zone d'un client réel : 35,22 × 11,97 mm à 868 MHz, pistes de 0,2 à 0,4 mm, imprimé seul. */
  const l=rechCandidats(carteAvec({x1:0, y1:28.03, x2:35.22, y2:40, h:0}), spec({f1:863e6, f2:870e6, technos:["pcb"], piste_min:0.2, piste_max:0.4}));
  verifie("zone courte de 35 × 12 mm à 868 MHz : des MIFA taillés pour la zone, replis calculés sur la profondeur",
          l.filter(x=>x.motif==="mifa"&&/taillé pour la zone/.test(x.note)&&x.cotes.n>=6).length>=2, l.length+" candidat(s) "+(l.raison||"")); }
{ /* La zone imposée à la ligne d'excitation : le pied y tombe, la ligne y reste, le port est au bout. */
  const sp=spec({f1:863e6, f2:870e6, technos:["pcb"], piste_min:0.2, piste_max:0.4});
  const essai=function(ligne){
    const c=carteAvec({x1:0, y1:28.03, x2:35.22, y2:40, h:0, ligne:ligne}), l=rechCandidats(c, sp);
    return {c, l, t:l.map(x=>rechTracer(c, x, sp))};
  };
  const dans=(e, li)=>e.t.length>0&&e.t.every(function(t){
    const p=t.elements[t.elements.length-1];
    return t.excitation&&t.ligne===null&&p.type==="piste"&&p.w<=0.4+1e-9&&
      p.pts.slice(e.l[e.t.indexOf(t)].place.deporte?2:1).every(q=>q[0]>=li.x1&&q[0]<=li.x2&&q[1]>=li.y1&&q[1]<=li.y2)&&
      Math.abs(t.port.x-p.pts[p.pts.length-1][0])<1e-6&&Math.abs(t.port.y-p.pts[p.pts.length-1][1])<1e-6;
  });
  const m={x1:3.6, y1:18, x2:7.6, y2:28.03}, d={x1:28, y1:18, x2:32, y2:28.03}, g={x1:5, y1:24, x2:30, y2:28.5};
  const em=essai(m), ed=essai(d), eg=essai(g);
  verifie("zone de la ligne profonde sous le pied : ligne droite dans la zone, port au fond", dans(em, m)&&em.t.every(t=>Math.abs(t.port.x-5.6)<0.01&&t.port.y<19), em.l.length+" "+(em.l.raison||""));
  /* Au milieu du bord, le pied n'y tombe d'aucune façon : il est DÉPORTÉ par une piste couchée entre la masse
     et le bras. Le motif garde son empreinte et son écart d'alimentation, jamais de méandre trop serré. */
  const mi={x1:14, y1:18, x2:18, y2:28.03}, emi=essai(mi), dep=emi.l.filter(x=>x.place.deporte);
  verifie("zone de la ligne au milieu du bord : pied déporté, la piste couchée reste entre la masse et le bras",
          dans(emi, mi)&&dep.length>0&&dep.every(function(x){
            const p=emi.t[emi.l.indexOf(x)].elements.slice(-1)[0].pts;
            return p.length===3&&Math.abs(p[0][1]-p[1][1])<1e-6&&p[0][1]>28.03+0.2&&p[0][1]<28.03+x.cotes.ha-0.2&&/pied déporté/.test(x.note);
          }), emi.l.length+" dont "+dep.length+" déporté(s) "+(emi.l.raison||""));
  verifie("zone de la ligne à droite : le motif est retourné pour y amener son pied", dans(ed, d)&&ed.l.some(x=>x.place.miroir), ed.l.length+" "+(ed.l.raison||""));
  verifie("zone de la ligne large : un coude, arrivée au bout le plus loin du pied", dans(eg, g)&&eg.t.every(t=>t.elements[t.elements.length-1].pts.length===3), eg.l.length+" "+(eg.l.raison||""));
  const bout=(b, li)=>essai(Object.assign({bout:b}, li));
  const bd=bout("droite", g), bg=bout("gauche", g), bb=bout("bas", g), bh=bout("haut", g);
  verifie("arrivée choisie : droite, gauche ou bas de la zone, le port y est",
          dans(bd, g)&&bd.t.every(t=>t.port.x>29)&&dans(bg, g)&&bg.t.every(t=>t.port.x<6)&&dans(bb, g)&&bb.t.every(t=>t.port.y<24.7),
          [bd, bg, bb].map(e=>e.l.length+":"+(e.t[0]?e.t[0].port.x.toFixed(1)+","+e.t[0].port.y.toFixed(1):e.l.raison)).join(" | "));
  verifie("arrivée choisie du côté de l'antenne : refus, et la raison le dit", bh.l.length===0&&/côté de l'antenne/.test(bh.l.raison||""), bh.l.raison);
  const loin=essai({x1:14, y1:10, x2:18, y2:20}).l;
  verifie("zone de la ligne qui ne rejoint pas le pied : aucun candidat, et la raison le dit", loin.length===0&&/zone de la ligne s'arrête/.test(loin.raison||""), loin.raison);
}
{ /* Largeur de ligne imposée : aucun pied, même long (IFA, monopôle), ne prend la place de la ligne sous la zone. */
  const sp=spec({f1:5725e6, f2:5875e6, technos:["pcb"], piste_min:0.25, piste_max:0.25}), y1=28.03;
  const c=carteAvec({x1:0, y1:y1, x2:35.22, y2:40, h:0, ligne:{x1:15.6, y1:18, x2:19.6, y2:y1, bout:"bas", w:1}}), l=rechCandidats(c, sp), faux=[];
  l.forEach(function(x){
    const t=rechTracer(c, x, sp), li=t.excitation.imposee, dep=li.pts[0];
    const bas=Math.min(...t.elements.filter(e=>e.type==="piste"&&e.pts.some(p=>Math.abs(p[0]-dep[0])<1e-3)).map(e=>Math.min(...e.pts.filter(p=>Math.abs(p[0]-dep[0])<1e-3).map(p=>p[1]))));
    if(li.w!==1||dep[1]<y1-0.81||dep[1]>y1-0.49||bas<dep[1]-1e-3||Math.abs(t.port.y-dep[1])>1e-3||t.elements.some(e=>e.type==="piste"&&e.w!==0.25&&e.w!==1))faux.push([x.id, x.motif, dep, bas, t.port.y]);
  });
  verifie("ligne de largeur imposée à 5,8 GHz : elle monte jusqu'à la zone, le pied ne la remplace pas",
          ["ifa", "mifa", "monopole"].every(m=>l.some(x=>x.motif===m))&&!faux.length, l.length+" candidats "+l.map(x=>x.motif)+" "+(l.raison||"")+JSON.stringify(faux));
}
{ /* Le port d'un F inversé est en pleine masse : aucune découpe de la masse ne le touche, bord compris. */
  const c=carteAvec({x1:0, y1:28.03, x2:35.22, y2:40, h:0}), sp=spec({f1:863e6, f2:870e6, technos:["pcb"], piste_min:0.2, piste_max:0.4});
  const l=rechCandidats(c, sp).filter(x=>x.motif==="mifa"||x.motif==="ifa");
  verifie("port d'un F inversé : à 0,2 mm au moins de toute découpe de la masse",
          l.length>0&&l.every(function(x){ const t=rechTracer(c, x, sp);
            return t.elements.filter(el=>el.trou&&el.type==="rect").every(el=>t.port.x<el.x1-0.19||t.port.x>el.x2+0.19||t.port.y<el.y1-0.19||t.port.y>el.y2+0.19); }), l.length);
  /* Le brin d'alimentation d'un MIFA touche le bras : sous une dent il restait en l'air (S11 plat, mesuré). */
  const surSeg=(q, a, b)=>{ const dx=b[0]-a[0], dy=b[1]-a[1], k=Math.max(0, Math.min(1, ((q[0]-a[0])*dx+(q[1]-a[1])*dy)/(dx*dx+dy*dy||1))); return Math.hypot(q[0]-a[0]-k*dx, q[1]-a[1]-k*dy)<1e-3; };
  const mifas=l.filter(x=>x.motif==="mifa");
  verifie("brin d'alimentation d'un MIFA : il touche le bras, quel que soit le nombre de replis",
          mifas.length>0&&mifas.some(x=>x.cotes.n>2)&&mifas.every(function(x){ const P=rechTracer(c, x, sp).elements.filter(el=>el.pts);
            /* court-circuit couché : l'alimentation est le début du méandre, le port à son pied ; le couché part de ce brin et finit sur le via */
            if(x.cotes.cc>0){ const t=rechTracer(c, x, sp), v=t.elements.find(el=>el.type==="via"), b=P[0].pts[0], k=P[1].pts;
              return Math.hypot(t.port.x-b[0], t.port.y-b[1])<1e-3&&surSeg(k[0], b, P[0].pts[1])&&Math.hypot(k[k.length-1][0]-v.x, k[k.length-1][1]-v.y)<1e-3; }
            const brin=P.filter(el=>el.pts.length===2), bras=P.filter(el=>el.pts.length>2);
            return brin.length>0&&brin.every(el=>el.pts.some(q=>bras.some(B=>B.pts.some((w, i)=>i>0&&surSeg(q, B.pts[i-1], w))))); }), mifas.map(x=>x.cotes.n).join(","));
}
{ /* LES ZONES COMPACTES : pistes fines et court-circuit couché, seulement quand la piste du gabarit ne loge rien. */
  const z=(a, p, o)=>{ const c=carteAvec({x1:30-a/2, y1:40-p, x2:30+a/2, y2:40, h:0}), sp=spec(Object.assign({technos:["pcb"], essais:99}, o)); return {c, sp, l:rechCandidats(c, sp)}; };
  const L={f1:863e6, f2:870e6}, inf=z(11.5, 7.5), lora=z(50, 15, L), large=z(30, 15);
  const tient=e=>e.l.length>0&&e.l.every(x=>x.motif==="mifa"&&x.cotes.cc>0&&x.cotes.wb<=0.5&&x.cotes.wf===x.cotes.wb);
  verifie("11,5 × 7,5 mm à 2,44 GHz et 50 × 15 mm à 868 MHz : des MIFA en piste fine, court-circuit couché", tient(inf)&&tient(lora), inf.l.raison||lora.l.raison);
  verifie("  aucun cuivre à moins de 1,2 largeur de piste d'un autre, couché et dents compris",
          [inf, lora].every(e=>e.l.every(x=>rechEcartMin(rechTracer(e.c, x, e.sp).elements)>=1.2*x.cotes.wb)), [inf, lora].map(e=>e.l.map(x=>rechEcartMin(rechTracer(e.c, x, e.sp).elements)+"/"+x.cotes.wb)).join(" "));
  verifie("  zone large : la piste du gabarit suffit, aucune piste fine ; court-circuit couché d'abord (−14 dB ou mieux simulés), droit ensuite",
          large.l.every(x=>!(x.cotes.wb<0.9))&&large.l.filter(x=>x.motif==="mifa").map(x=>x.cotes.cc>0).join().startsWith("true,true,false")&&
          large.l.every(x=>!x.cotes.cc||rechEcartMin(rechTracer(large.c, x, large.sp).elements)>=0.4), large.l.map(x=>x.cotes.cc||0).join());
  verifie("  piste mini de 0,8 mm au cahier des charges : jamais plus fin", z(11.5, 7.5, {piste_min:0.8}).l.every(x=>x.cotes.wb>=0.8));
  const vrai=global.rechClient;
  verifie("  écart mini du fabricant tenu", (global.rechClient=(s, k)=>k==="regles"?{ecart:0.7}:null, z(11.5, 7.5).l.every(x=>rechEcartMin(rechTracer(inf.c, x, inf.sp).elements)>=0.7)));
  global.rechClient=vrai;
  const non=z(7, 5).l, dit=/Il faudrait environ ([\d,]+) × ([\d,]+) mm/.exec(non.raison||"").slice(1).map(v=>+v.replace(",", "."));
  verifie("  zone trop petite : le refus dit la taille qu'il faudrait, et elle suffit", non.length===0&&dit[0]<12&&z(dit[0], dit[1]).l.length>0, non.raison);
}
const petite=rechCandidats(carteAvec({x1:25, y1:38, x2:30, y2:40, h:1}), spec({f1:863e6, f2:870e6}));
verifie("zone trop petite pour la bande : liste vide et raison lisible",
        petite.length===0&&typeof petite.raison==="string"&&petite.raison.length>20, petite.raison);
verifie("aucune techno : liste vide et raison", (l=>l.length===0&&!!l.raison)(rechCandidats(cH, spec({technos:[]}))));

console.log("4. Le volume de la zone");
const c0=carteAvec(Object.assign({h:0}, ZONES.haut));
const l0=rechCandidats(c0, SPEC);
verifie("h = 0 : aucun candidat qui dépasse du plan",
        l0.length>0&&l0.every(x=>x.techno==="pcb"&&rechTracer(c0, x, SPEC).emprise.z===0), l0.map(x=>x.motif).join(","));
verifie("h = 0 : la raison dit que fil et cms n'ont rien donné", /fil/.test(l0.raison||"")&&/cms/.test(l0.raison||""), l0.raison);
for(const h of [5, 20]){
  const c=carteAvec(Object.assign({h:h}, ZONES.haut));
  const l=rechCandidats(c, SPEC), l3=l.filter(x=>x.techno!=="pcb");
  verifie("h = "+h+" : des candidats en volume, tous sous h",
          l3.length>0&&l3.every(x=>{ const z=rechTracer(c, x, SPEC).emprise.z; return z>0&&z<=h; }),
          l3.map(x=>x.motif+" "+rechTracer(c, x, SPEC).emprise.z).join(", "));
  verifie("h = "+h+" : le fil lui-même est sous h",
          l.every(x=>rechTracer(c, x, SPEC).fils.every(g=>antFilTrace(g).pts.every(p=>p[2]+g.d/2<=h+1e-6))));
}
const l20=rechCandidats(cH, spec({technos:["fil"]})), l5=rechCandidats(carteAvec(Object.assign({h:5}, ZONES.haut)), spec({technos:["fil"]}));
verifie("h = 20 : des fils debout ou inclinés exploitent la hauteur", l20.some(x=>x.cotes.incl>0));
verifie("h = 5 : pas de fil plus haut que la zone, mais des fils couchés", l5.length>0&&l5.every(x=>x.motif!=="brin"||x.cotes.incl<15));

/* un fil couché contre la masse ne faisait que 8 Ω : son pied avance au large, la masse et le port ne bougent pas */
{ const c=carteAvec({x1:0, y1:20, x2:60, y2:40, h:10}), l=rechCandidats(c, spec({technos:["fil"], essais:99}));
  for(const m of ["brin", "helice"]){
    const x=l.find(y=>y.motif===m&&y.cotes.rec>0), n=x&&rechClone(x); if(n)n.cotes.rec=0;
    const a=x&&rechTracer(c, x, SPEC), b=n&&rechTracer(c, n, SPEC), y=t=>t.fils[0].pied[1];
    verifie(m+" : pied avancé de `rec` dans la zone, port et masse inchangés", !!x&&Math.abs(y(a)-y(b)-x.cotes.rec)<0.01&&a.port.y===b.port.y&&JSON.stringify(a.trous)===JSON.stringify(b.trous), x&&x.note);
  }
  const serre=carteAvec({x1:0, y1:20, x2:60, y2:40, h:14}), hx=rechCandidats(serre, spec({technos:["fil"], essais:99})).find(y=>y.motif==="helice"&&/étirée/.test(y.note)), hr=rechAccorder(hx, 1.08, 1, serre, SPEC);
  verifie("réaccord d'une hélice qui remplit la hauteur : plus de spires, même hauteur", !!hr&&hr.cotes.N>hx.cotes.N&&Math.abs(hr.cotes.N*hr.cotes.p-hx.cotes.N*hx.cotes.p)<0.05, hr&&JSON.stringify(hr.cotes));
  verifie("brin avancé : proposé aussi dans une zone peu profonde, où le recul va au fond", rechCandidats(carteAvec({x1:10, y1:25, x2:50, y2:40, h:10}), spec({technos:["fil"], essais:99})).some(y=>y.motif==="brin"&&y.cotes.rec>10));
  verifie("brin avancé : le recul est compté dans le quart d'onde", (([p, q])=>Math.abs(p.L+p.h+p.rec-q.L-q.h)<0.01)([true, false].map(v=>l.find(y=>y.motif==="brin"&&!y.cotes.incl&&!!y.cotes.rec===v).cotes)));
}
/* la tôle pliée : contre du métal ou un corps, d'abord ; ailleurs, seulement si on la demande. Sa masse reste pleine */
{ const c=carteAvec({x1:0, y1:20, x2:60, y2:40, h:8}), l=u=>rechCandidats(c, spec({technos:["fil"], essais:99, client:u?{usage:{ignore:false, ou:u, dist:3}}:{}}));
  const a=rechAccorder(l("metal")[0], 1.02, 1, c, SPEC), o=q=>q.Lp+q.H+q.Wp-q.Ws;
  verifie("réaccord d'une tôle : la joue compte dans le quart d'onde", !!a&&Math.abs(o(a.cotes)/o(l("metal")[0].cotes)-1.02)<1e-3, a&&JSON.stringify(a.cotes));
  const x=l("metal")[0], t=rechTracer(c, x, SPEC), q=x.cotes, d=t.prims.find(p=>/toit/.test(p.nom));
  verifie("contre du métal : la tôle est essayée la première, au-dessus d'une masse pleine", x.motif==="pifa"&&!t.trous.length&&t.prims.length===3&&d.b[2]<=8&&Math.abs(q.Lp+q.Wp-q.Ws+q.H-CON_C0/2/(SPEC.f1+SPEC.f2))<0.05, JSON.stringify(q));
  verifie("métal assez loin pour la fréquence : les antennes ordinaires y tiennent, pas de tôle", !rechCandidats(c, spec({technos:["fil"], f1:5.15e9, f2:5.85e9, essais:99, client:{usage:{ignore:false, ou:"metal", dist:3}}})).some(y=>y.motif==="pifa"));
  const res=W=>rechCarteResonne({f1:1.559e9, f2:1.61e9}, {L:50, W:W}, 5);
  verifie("carte longue d'une demi-onde contre du métal : dit ; plus courte, rien", /80 mm résonne/.test(res(80))&&res(60)==="", res(80));
  verifie("sans métal ni corps : pas de tôle", !l().some(y=>y.motif==="pifa")&&l("corps")[0].motif==="pifa");
}

console.log("5. Le réaccord");
RECH.carte=cH;
const lH=rechCandidats(cH, spec({essais:40}));
for(const m of ["ifa", "mifa", "brin", "helice", "cms"]){
  // le premier qui a la place de s'allonger de 2,5 % : le tout premier MIFA remplit sa zone
  const x=lH.find(y=>y.motif===m&&!(y.cotes.incl>0)&&rechAccorder(y, 2.5e9, 2.44e9));
  if(!x){ verifie(m+" présent pour le réaccord", false); continue; }
  const r=rechAccorder(x, 2.5e9, 2.44e9);
  const autres=r?Object.keys(x.cotes).filter(k=>k!==x.accord&&x.cotes[k]!==r.cotes[k]):["null"];
  verifie(m+" : seule la cote « "+x.accord+" » change, × f0/f_cible",
          !!r&&r.id===x.id+"r"&&!autres.length&&Math.abs(r.cotes[x.accord]/x.cotes[x.accord]-2.5/2.44)<0.02&&x.id.slice(-1)!=="r",
          autres.join(","));
}
const ifa=lH.find(y=>y.motif==="ifa");
verifie("réaccord qui sort de la zone en plan : null", rechAccorder(ifa, 6e9, 2.44e9)===null);
/* Vu à 5,5 GHz : 4,5 mm d'empreinte dans une zone de 19,9 × 5,7 mm, et le réaccord refusé faute de profondeur. */
{ const c5=carteAvec({x1:0, y1:0, x2:19.9, y2:5.7, h:0}, "bas"), s5=spec({f1:5.15e9, f2:5.85e9, motifs:["mifa"], technos:["pcb"]});
  const m5=rechCandidats(c5, s5).find(x=>x.motif==="mifa"), l5m=m5&&rechAccorder(m5, 6.7e9, 5.5e9, c5, s5);
  verifie("MIFA dont les dents remplissent la profondeur : l'empreinte s'élargit, la longueur visée est tenue",
          !!l5m&&l5m.cotes.Lx>m5.cotes.Lx&&Math.abs(l5m.cotes.kd/m5.cotes.kd-6.7/5.5)<1e-3&&!!rechTracer(c5, l5m, s5), m5?JSON.stringify(m5.cotes):"pas de candidat");
  /* sur un substrat épais, une seule forme y était proposée : deux replis tassés sur 4,6 mm */
  const f5=rechCandidats(c5, Object.assign({}, s5, {essais:99}));
  verifie("MIFA vers 5 GHz : un bras long, un bras haut (tous deux larges, à un repli), puis l'ancienne forme",
          f5.length>=4&&[f5[0], f5[1]].every(x=>x.cotes.n===1&&x.cotes.wb>1)&&f5[1].cotes.ha>1.5*f5[0].cotes.ha&&f5.some(x=>x.cotes.n===2),
          JSON.stringify(f5.map(x=>[x.cotes.Lx, x.cotes.n, x.cotes.ha])));
  verifie("… repli au bout du bras long, au départ du bras haut, et une retouche ne le change pas de côté",
          f5.slice(0, 2).every((x, i)=>{ const y=rechAccorder(x, 6.6e9, 5.5e9, c5, s5); return conMifaAuBout(x.cotes)===!i&&!!y&&conMifaAuBout(y.cotes)===!i; }));
  { const c50=carteAvec({x1:0, y1:0, x2:19.9, y2:5, h:0}, "bas"), l=rechCandidats(c50, Object.assign({}, s5, {essais:99})).filter(x=>x.cotes.n===1);
    verifie("… et chacune se retouche dans une zone de 5 mm, de −15 à +25 %", l.length>=2&&l.every(x=>[4.7e9, 5.2e9, 6e9, 6.9e9].every(f=>rechAccorder(x, f, 5.5e9, c50, s5))),
            JSON.stringify(l.map(x=>[x.cotes.Lx, x.cotes.ha].concat([4.7e9, 5.2e9, 6e9, 6.9e9].map(f=>!!rechAccorder(x, f, 5.5e9, c50, s5)))))); }
  { const c50=carteAvec({x1:0, y1:0, x2:15, y2:5, h:0}, "bas"), x=rechCandidats(c50, s5)[0], y=rechAccorder(x, 1.6*5.5e9, 5.5e9, c50, s5);
    verifie("… la zone ne loge pas toute la retouche : la moitié du chemin plutôt que rien", !!y&&Math.abs(y.cotes.kd/x.cotes.kd-1.3)<1e-3, y&&y.cotes.kd/x.cotes.kd); }
  verifie("MIFA à 2,4 GHz : formes inchangées, deux replis au moins", rechCandidats(carteAvec(ZONES.haut), spec({motifs:["mifa"], technos:["pcb"], essais:99})).every(x=>x.cotes.n>=2));
  verifie("… et refuse encore ce que la zone ne loge ni en profondeur ni en largeur", !!m5&&rechAccorder(m5, 5*5.5e9, 5.5e9, c5, s5)===null); }
verifie("réaccord sans mesure : null", rechAccorder(ifa, 0, 2.44e9)===null&&rechAccorder(ifa, NaN, 2.44e9)===null);
const c12=carteAvec(Object.assign({h:12}, ZONES.haut));
const incline=rechCandidats(c12, spec({technos:["fil"]})).find(x=>x.motif==="brin"&&x.cotes.incl>0&&!x.cotes.rec);
verifie("un brin incliné jusqu'en haut de la zone (h = 12)", !!incline);
verifie("réaccord qui dépasse h : null", !!incline&&rechAccorder(incline, 2.44e9*1.3, 2.44e9, c12, SPEC)===null);
verifie("le même, raccourci, reste posable", !!incline&&!!rechAccorder(incline, 2.44e9*0.95, 2.44e9, c12, SPEC));

console.log("6. La pose");
for(const b of Object.keys(ZONES)){
  const c=carteAvec(Object.assign({h:20}, ZONES[b]));
  const l=rechCandidats(c, SPEC);
  for(const m of ["ifa", "mifa", "brin", "helice", "cms"]){
    const x=l.find(y=>y.motif===m);
    if(!x){ verifie(b+" / "+m+" : présent", false, l.raison); continue; }
    CON.actif=false; ANT.nf2ff.actif=false;
    let err="";
    try{ rechPoser(c, x, SPEC); }catch(e){ err=e.stack; }
    const cu=conCuivres();
    const ant=CON.elements.filter(e=>e.net==="ANTENNE");
    const masse=CON.elements.filter(e=>e.net==="GND");
    const zp=zonePied(c, rechTracer(c, x, SPEC).pied);
    const doc=V.modele||{plans:[], pistes:[]};
    verifie(b+" / "+m+" : posé, port posé sur la carte, cuivre d'antenne dans la zone",
            !err&&CON.actif&&ANT.port.pose&&ANT.port.x>0&&ANT.port.x<c.L&&ANT.port.y>0&&ANT.port.y<c.W&&
            ANT.port.de===cu[0].e.nom&&ANT.port.a===cu[1].e.nom&&
            ant.length>0&&ant.every(e=>e.cu===cu[0].e.uid&&dans(conBoite(e), zp, 1e-3))&&
            ant.some(e=>{ const q=conBoite(e); return q.x2>c.zone.x1&&q.x1<c.zone.x2&&q.y2>c.zone.y1&&q.y1<c.zone.y2; }),
            err);
    verifie(b+" / "+m+" : masse = la carte, zone en découpe, sur le second cuivre ; motif pur oublié ; bande et carte posées",
            masse.length===1&&masse[0].cu===cu[1].e.uid&&masse[0].x2===60&&masse[0].y2===40&&
            CON.elements.some(e=>e.trou&&e.cu===cu[1].e.uid)&&cu[1].e.role==="gnd"&&
            CON.gabarit===null&&CON.carte.L===60&&CON.carte.W===40&&
            Math.abs(ANT.bande.f1-2.4e9*0.75)<1&&Math.abs(ANT.bande.f2-2.4835e9*1.15)<1&&
            Math.abs(ANT.bande.fcible-2.44175e9)<1&&CON.fcible===ANT.bande.fcible&&ANT.nf2ff.actif===false&&
            CON.decoupesOrphelines===0&&CON.decoupesRatees===0&&
            doc.plans.some(p=>p.g[0].t.length>0));
    const fils=ANT.primitives.filter(o=>o.motif&&o.type==="fil"), blocs=ANT.primitives.filter(o=>o.motif&&o.type==="boite");
    if(x.techno==="fil")
      verifie(b+" / "+m+" : un fil, soudé au port ou au bout de sa pastille, dans le volume",
              fils.length===1&&Math.abs(Math.hypot(fils[0].pts[0][0]-ANT.port.x, fils[0].pts[0][1]-ANT.port.y)-(x.cotes.rec||0))<1e-3&&
              fils[0].pts.every(p=>dans({x1:p[0], y1:p[1], x2:p[0], y2:p[1]}, c.zone, 1e-6)&&p[2]-fils[0].pts[0][2]<=20));
    else if(m==="cms")
      verifie(b+" / cms : un bloc diélectrique εr 20 aux cotes du cahier, dans la zone, marqué motif",
              blocs.length===1&&blocs[0].materiau==="dielectrique"&&blocs[0].er===20&&
              Math.abs(blocs[0].b[2]-blocs[0].a[2]-1.1)<1e-6&&
              Math.abs((blocs[0].b[0]-blocs[0].a[0])*(blocs[0].b[1]-blocs[0].a[1])-3.2*1.6)<1e-3&&
              dans({x1:blocs[0].a[0], y1:blocs[0].a[1], x2:blocs[0].b[0], y2:blocs[0].b[1]}, c.zone, 1e-6));
    else verifie(b+" / "+m+" : aucun fil ni bloc resté du candidat précédent", !fils.length&&!blocs.length);
  }
}
const cM=carteAvec(Object.assign({h:20}, ZONES.haut));
const mono=rechCandidats(carteAvec({x1:5, y1:10, x2:55, y2:40}), spec({technos:["pcb"]})).find(x=>x.motif==="monopole");
verifie("zone profonde : le monopôle imprimé est proposé", !!mono);
/* un F inversé se pousse vers le côté libre de la zone, quel que soit le bord ; il ne se colle pas à la masse d'une encoche */
{ const p=(z, m)=>rechCandidats(carteAvec(Object.assign({h:0}, z)), spec({motifs:[m], technos:["pcb"], essais:99})).map(x=>x.place.pos);
  const droite={x1:30, y1:30, x2:60, y2:40}, gauche={x1:0, y1:30, x2:30, y2:40}, encoche={x1:15, y1:30, x2:45, y2:40}, large={x1:0, y1:30, x2:60, y2:40};
  const c=rechCandidats(carteAvec(Object.assign({h:0}, droite)), spec({motifs:["mifa"], technos:["pcb"]}))[0];
  verifie("F inversés : au coin libre d'abord, jamais au bout d'une encoche", ["ifa", "mifa"].every(m=>p(droite, m)[0]==="fin"&&p(gauche, m)[0]==="debut"&&p(large, m)[0]==="debut"&&p(encoche, m)[0]==="debut"&&!p(encoche, m).includes("fin")&&!p(droite, m).includes("debut")&&!p(gauche, m).includes("fin"))&&/en bout de zone/.test(c.note),
          JSON.stringify([droite, gauche, encoche, large].map(z=>["ifa", "mifa"].map(m=>p(z, m).join())))+c.note); }
{ const cP=carteAvec(ZONES.haut), f=()=>rechAvec(cP, SPEC, ()=>CON.fcible), avant=f(); global.rechPetiteK=()=>1.04;
  verifie("très petite carte : l'antenne est dessinée pour la fréquence calculée 4 % plus bas", Math.abs(f()*1.04/avant-1)<1e-9); delete global.rechPetiteK; }
/* LE BOUT LIBRE D'UN MÉANDRE VA AU COIN LIBRE, allongé de l'épaisseur du substrat ; mais pas en encoche */
{ const l=(z, m)=>rechCandidats(carteAvec(Object.assign({h:0}, z)), spec({motifs:[m], technos:["pcb"], essais:99}));
  const mea=(z, f)=>l(z, "mifa").filter(x=>x.cotes.n>1&&x.place.pos!=="centre").every(f), g={x1:0, y1:30, x2:30, y2:40}, d={x1:30, y1:30, x2:60, y2:40}, e={x1:15, y1:30, x2:45, y2:40};
  verifie("méandre au coin : bout libre au bord de la carte des deux côtés, et plus long", mea(g, x=>x.place.miroir&&x.cotes.kd>103)&&mea(d, x=>!x.place.miroir&&x.cotes.kd>103)&&
          mea(e, x=>!x.place.miroir&&x.cotes.kd===100)&&l(e, "ifa").every(x=>!x.place.miroir));
  const bras=z=>l(z, "ifa").find(x=>x.place.pos!=="centre"), bE=l(e, "ifa")[0].cotes.La;
  verifie("  l'IFA droit aussi, et son bras est plus long qu'en encoche", bras(g).place.miroir&&!bras(d).place.miroir&&bras(g).cotes.La===bras(d).cotes.La&&bras(g).cotes.La>1.04*bE&&
          bras(g).note.includes("bras "+rechNb(bras(g).cotes.La)+" mm"), bras(g).cotes.La+" "+bE);
  const via=(z)=>{ const c=carteAvec(Object.assign({h:0}, z)), v=rechTracer(c, l(z, "mifa")[0], SPEC).elements.filter(x=>x.type==="via"); return v.reduce((s, x)=>s+x.x, 0)/v.length; };
  verifie("  son court-circuit est donc du côté du milieu de la carte", via(g)>10&&via(d)<50, via(g)+" "+via(d)); }
/* UNE ENCOCHE (de la masse des deux côtés d'une zone profonde) : la fente est essayée d'office si elle tient dans la zone */
{ const l=(z, m, o)=>rechCandidats(Object.assign(carteAvec(Object.assign({h:0}, z)), m?{masse:m}:{}), spec(Object.assign({technos:["pcb"], essais:99}, o)));
  const enc={x1:12, y1:10, x2:48, y2:40}, coin={x1:24, y1:10, x2:60, y2:40}, retrait=[{o:[[13,0], [60,0], [60,40], [13,40]], t:[]}];
  const e=l(enc), c=l(coin);
  const sans=l=>l.filter(x=>x.motif!=="fente"&&!x.cotes.lp).map(x=>x.motif).sort().join();      // le second brin d'un F inversé, lui, dépend de la place
  verifie("encoche profonde : des fentes sont ajoutées, toutes dans la zone, les autres candidats restent les mêmes", /Des fentes dans le plan de masse/.test(e.avis)&&e.some(x=>x.motif==="fente")&&
          e.filter(x=>x.motif==="fente").every(x=>rechTracer(carteAvec(Object.assign({h:0}, enc)), x, SPEC).trous.every(t=>t.y1>=enc.y1-1e-6))&&!c.some(x=>x.motif==="fente")&&sans(e)===sans(c), e.avis+" / "+sans(e)+" / "+sans(c));
  const m5=z=>l(z, null, {f1:5.15e9, f2:5.85e9, motifs:["mifa"]}).avis;
  verifie("encoche à 5 GHz : la fente est conseillée aussi pour un MIFA seul", /Fente dans le plan de masse/.test(m5({x1:20, y1:35, x2:35, y2:40}))&&!m5({x1:45, y1:35, x2:60, y2:40}));
  verifie("zone en coin, sans masse réelle d'un côté, fente déjà cochée, ou trop peu profonde pour un monopôle : rien à dire",
          !c.avis&&!l(enc, retrait).avis&&!l(enc, null, {technos:["pcb", "fente"]}).avis&&!l({x1:12, y1:30, x2:48, y2:40}).avis); }
let refusPose="";
try{ rechPoser(cM, Object.assign({}, mono, {cotes:Object.assign({}, mono.cotes, {Lm:200})}), SPEC); }catch(e){ refusPose=e.message; }
verifie("poser un candidat qui déborde lève une Error lisible", /profondeur/.test(refusPose), refusPose);

console.log("7. La zone stricte");
const dansZ=(c, t)=>t.pied===0&&t.elements.filter(e=>!e.trou).every(e=>dans(conBoite(e), c.zone, 1e-3))&&
                   dans({x1:t.port.x, y1:t.port.y, x2:t.port.x, y2:t.port.y}, c.zone, 1e-6);
const STR=spec({stricte:true, technos:["pcb", "fil", "cms", "fente"], essais:60});
for(const b of Object.keys(ZONES)){
  const c=carteAvec(Object.assign({h:20}, ZONES[b]));
  const l=rechCandidats(c, STR);
  const hors=l.filter(x=>!dansZ(c, rechTracer(c, x, STR)));
  verifie(b+" : stricte, tout le cuivre et le port dans la zone, pied vide ("+l.length+" candidats)",
          l.length>0&&!hors.length, hors.map(x=>x.id+" "+x.motif).join(", "));
  verifie(b+" : stricte, il reste de l'imprimé", l.some(x=>x.techno==="pcb"), l.map(x=>x.motif).join(","));
  const ifaS=l.find(x=>x.motif==="ifa"), tS=rechTracer(c, ifaS, STR), tL=rechTracer(c, ifaS, SPEC);
  const aire=r=>(r.x2-r.x1)*(r.y2-r.y1);
  verifie(b+" : stricte, la masse avance sous le pied (découpe plus petite que la zone) ; sans, pied compté",
          aire(tS.trous[0])<aire(tL.trous[0])-1&&tL.pied>0&&tS.pied===0);
}
const cS=carteAvec(Object.assign({h:20}, ZONES.haut));
const fDroite=rechCandidats(cS, spec({technos:["fente"]})).find(x=>!x.cotes.coude);
let refusStr="";
try{ rechTracer(cS, fDroite, STR); }catch(e){ refusStr=e.message; }
verifie("stricte : la fente droite qui finit dans la carte est rejetée, avec la raison", /zone stricte/.test(refusStr), refusStr);
verifie("stricte : pas de fente droite dans la liste, des coudées oui",
        (l=>l.length>0&&l.every(x=>x.cotes.coude===1))(rechCandidats(cS, spec({stricte:true, technos:["fente"]}))));

console.log("8. Les collisions (parité des traversées)");
/* Un cube creux fabriqué : 30 mm de côté, paroi de 2 mm, autour de l'origine du fichier. */
function creux(nom, position, rotation){
  const m=antMaillageJoindre(antMaillageBoite(-15, -15, -15, 15, 15, 15), antMaillageBoite(-13, -13, -13, 13, 13, 13, true));
  const p=antPieceNeuve(nom, "banc", [antCorpsNeuf("coque", m.pos, m.idx, "abs")]);
  p.position=position; p.rotation=rotation||[0, 0, 0];
  return p;
}
const cC=carteAvec(Object.assign({h:20}, ZONES.haut));
const zh=cC.pile.filter(e=>e.k!=="cu").reduce((s, e)=>s+e.ep, 0);
cC.pieces=[creux("cube", [30, 30, zh])];           // centré sur (30, 30), à cheval sur le dessus de la carte
verifie("le corps est fermé (le banc fabrique un vrai maillage)", cC.pieces[0].corps[0].bords===0&&cC.pieces[0].corps[0].matiere==="abs");
verifie("point dans le creux : libre", rechCollision(cC, [[30, 30, 5]])===null);
verifie("point dans la paroi du dessus : touché, pièce et corps nommés",
        (r=>!!r&&r.piece==="cube"&&r.corps==="coque")(rechCollision(cC, [[30, 30, 14]])));
verifie("point dans une paroi de côté : touché", !!rechCollision(cC, [[16, 30, 5]])&&!!rechCollision(cC, [[30, 44.5, 0]]));
verifie("point dehors, au-dessus et à côté : libre", rechCollision(cC, [[30, 30, 16]])===null&&rechCollision(cC, [[5, 30, 5]])===null);
verifie("point sur une arête de triangle, dans le creux : libre", rechCollision(cC, [[30, 30, 0], [17, 17, 0], [30, 17, -12]])===null);
verifie("un seul point touché suffit", !!rechCollision(cC, [[30, 30, 5], [30, 30, 13.5]]));
verifie("sans pièce : null", rechCollision(Object.assign({}, cC, {pieces:[]}), [[30, 30, 14]])===null);
const cR=Object.assign({}, cC, {pieces:[creux("tourné", [30, 30, zh], [0, 0, 45])]});
verifie("cube tourné de 45° : son coin (30+20, 30) est dans la paroi, l'ancien coin (44, 44) est dehors",
        !!rechCollision(cR, [[30+19.5, 30, 0]])&&rechCollision(cR, [[44, 44, 0]])===null&&rechCollision(cR, [[30, 30, 0]])===null);
const cI=Object.assign({}, cC, {pieces:[creux("ignoré", [30, 30, zh])]});
cI.pieces[0].corps[0].matiere="ignore";
verifie("corps ignoré : il ne compte pas", rechCollision(cI, [[30, 30, 14]])===null);
/* Un couvercle bas au-dessus de la zone : le brin debout est rejeté avec la raison, le couché passe. */
const cB=carteAvec(Object.assign({h:40}, ZONES.haut));
const brins=rechCandidats(cB, spec({technos:["fil"], essais:40})).filter(x=>x.motif==="brin");
const debout=brins.find(x=>x.cotes.incl===90), couche=brins.find(x=>x.cotes.incl===0);
cB.pieces=[(function(){
  const m=antMaillageBoite(0, 0, 0, 60, 40, 2);
  const p=antPieceNeuve("couvercle", "banc", [antCorpsNeuf("plaque", m.pos, m.idx, "abs")]);
  p.position=[0, 0, zh+6];
  return p;
})()];
verifie("un brin debout et un brin couché à essayer", !!debout&&!!couche);
let refusChoc="";
try{ rechTracer(cB, debout, SPEC); }catch(e){ refusChoc=e.message; }
verifie("brin vertical plus haut que le couvercle : rejeté, la raison nomme la pièce", /couvercle/.test(refusChoc)&&/plaque/.test(refusChoc), refusChoc);
let passe=true;
try{ rechTracer(cB, couche, SPEC); }catch(e){ passe=false; }
verifie("brin couché sous le couvercle : accepté", passe);
const lB=rechCandidats(cB, spec({technos:["fil", "pcb"], essais:40}));
verifie("la liste écarte ce qui coupe la pièce et garde le reste",
        lB.length>0&&lB.every(x=>rechTracer(cB, x, SPEC).emprise.z<6)&&lB.some(x=>x.techno==="fil"));
verifie("réaccord d'un candidat qui coupe la pièce : null", rechAccorder(debout, 2.44e9, 2.44e9, cB, SPEC)===null);

console.log("9. La puce CMS à l'empreinte de sa fiche");
for(const b of Object.keys(ZONES)){
  const c=carteAvec(Object.assign({h:20}, ZONES[b]));
  const l=rechCandidats(c, spec({technos:["cms"]}));
  const R=rechRepere(c);
  verifie(b+" : des candidats cms, tous adapte:true, note qui dit le rayonnant générique",
          l.length>=3&&l.every(x=>x.adapte===true&&/générique/.test(x.note)&&x.accord==="Lm"), String(l.length));
  verifie(b+" : dégagements ×1, ×1,25, ×1,5 de la fiche (5 × 3 mm)",
          [3, 3.75, 4.5].every(w=>l.some(x=>x.cotes.degW===w))&&[5, 6.25, 7.5].every(w=>l.some(x=>x.cotes.degL===w)),
          l.map(x=>x.cotes.degL+"x"+x.cotes.degW).join(" "));
  const mauvais=l.filter(function(x){
    const t=rechTracer(c, x, SPEC), d=t.trous[0], enX=R.u[0]!==0;
    const le=enX?d.x2-d.x1:d.y2-d.y1, pr=enX?d.y2-d.y1:d.x2-d.x1, bloc=t.prims[0];
    const auBord={haut:d.y2===c.W, bas:d.y1===0, gauche:d.x1===0, droite:d.x2===c.L}[b];
    return !(t.trous.length===1&&dans(d, c.zone, 1e-6)&&auBord&&Math.abs(le-x.cotes.degL)<1e-3&&Math.abs(pr-x.cotes.degW)<1e-3&&
             dans({x1:bloc.a[0], y1:bloc.a[1], x2:bloc.b[0], y2:bloc.b[1]}, d, 1e-6)&&
             !(t.port.x>d.x1&&t.port.x<d.x2&&t.port.y>d.y1&&t.port.y<d.y2));
  });
  verifie(b+" : le dégagement est dans la zone, contre le bord de carte, à ses cotes ; la puce dedans, le port sur la masse",
          !mauvais.length, mauvais.map(x=>x.id).join(","));
}
verifie("sans cms dans les technos, aucun candidat adapte", rechCandidats(cH, spec({technos:["pcb", "fil"]})).every(x=>!x.adapte));
const lC=rechCandidats(cH, spec({technos:["cms"]}));
verifie("le réaccord garde adapte", (r=>!!r&&r.adapte===true)(rechAccorder(lC[0], 2.5e9, 2.44e9, cH, SPEC)));
const etroite=rechCandidats(carteAvec({x1:25, y1:36, x2:31, y2:40, h:5}), spec({technos:["cms"]}));
verifie("zone de 6 × 4 mm : dégagements bornés à la zone",
        etroite.length>0&&etroite.every(x=>x.cotes.degL<=6-2*RECH_JEU+1e-9&&x.cotes.degW<=4), etroite.raison);

{ const L=(ep, f)=>{ const c=carteAvec({x1:0, y1:10, x2:60, y2:40, h:0}); c.pile=c.pile.map(e=>e.k==="die"?Object.assign({}, e, {ep:ep}):e);
    return rechCandidats(c, spec({motifs:["monopole"], technos:["pcb"], f1:f*0.98, f2:f*1.02, essais:99})).map(x=>x.cotes.Lm); };
  const a=L(1.6, 2.45e9), b=L(1.6, 5.5e9);
  verifie("monopôle : une forme bien plus courte à 5,5 GHz qu'à 2,45", Math.abs(a[1]/a[0]-0.85)<0.01&&Math.abs(b[1]/b[0]-0.65)<0.01, a+" / "+b); }

console.log("10. La fente");
/* [coudée, kp, Ls mm, creux simulé MHz] */
verifie("fente : neuf creux simulés, à 6 % près", [[0,0.35,21.047,2914], [0,0.25,21.047,2672], [0,0.35,32.74,1902], [0,0.35,9.375,6443], [0,0.15,18.792,2732],
        [1,0.1,24.054,2363], [1,0.15,18.792,3195], [1,0.2,37.417,1640], [1,0.2,10.38,5602]]
        .every(([coude, kp, Ls, creux])=>Math.abs(Ls/(299792.458/(4*creux*Math.sqrt(2.65)))/rechFenteK(coude, kp, 1.6)-1)<0.06));
verifie("fente droite plus longue sur une carte mince, la coudée non", rechFenteK(0, 0.35, 0.8)>1.1*rechFenteK(0, 0.35, 1.6)&&rechFenteK(1, 0.1, 0.8)===rechFenteK(1, 0.1, 1.6));
for(const b of Object.keys(ZONES)){
  const c=carteAvec(Object.assign({h:20}, ZONES[b])), R=rechRepere(c);
  const l=rechCandidats(c, spec({technos:["fente"]}));
  verifie(b+" : des fentes, droites et coudées, accord « Ls » à la longueur calée",
          l.some(x=>x.cotes.coude===1)&&l.some(x=>x.cotes.coude===0)&&
          l.every(x=>x.accord==="Ls"&&Math.abs(x.cotes.Ls-299.792458/(4*2.44175*Math.sqrt((c.pile[1].er+1)/2))*rechFenteK(x.cotes.coude, x.cotes.kp, c.pile.filter(e=>e.k==="die").reduce((s, e)=>s+e.ep, 0)))<0.01),
          l.map(x=>x.cotes.Ls).join(" ")+(l.raison||""));
  verifie(b+" : largeurs et positions du port variées", new Set(l.map(x=>x.cotes.ws)).size>=2&&new Set(l.map(x=>x.cotes.kp)).size>=2);
  const faux=l.filter(function(x){
    const t=rechTracer(c, x, SPEC), enX=R.u[0]!==0;
    const ouverte=t.trous.some(d=>({haut:d.y2===c.W, bas:d.y1===0, gauche:d.x1===0, droite:d.x2===c.L})[b]);
    /* La longueur sur l'axe : la somme des bras, moins le recouvrement du coude. */
    const bras=t.trous.map(d=>Math.max(d.x2-d.x1, d.y2-d.y1));
    const axe=bras.length===1?bras[0]:bras[0]+bras[1]-x.cotes.ws;
    const part=t.trous.some(d=>d.x2>c.zone.x1&&d.x1<c.zone.x2&&d.y2>c.zone.y1&&d.y1<c.zone.y2);
    const coudeDans=!x.cotes.coude||(t.pied===0&&t.trous.every(d=>dans(d, c.zone, 1e-6)));
    const ruban=t.elements.find(e=>e.type==="rect"), via=t.elements.find(e=>e.type==="via");
    /* Le port et le via de part et d'autre de la fente, le ruban par-dessus. */
    const f=t.trous[t.trous.length-1], long=(f.x2-f.x1)>(f.y2-f.y1);
    const travers=long?(t.port.y-f.y1)*(via.y-f.y1)<0&&(t.port.y<f.y1||t.port.y>f.y2)&&ruban.y1<f.y1&&ruban.y2>f.y2
                      :(t.port.x-f.x1)*(via.x-f.x1)<0&&(t.port.x<f.x1||t.port.x>f.x2)&&ruban.x1<f.x1&&ruban.x2>f.x2;
    return !(ouverte&&Math.abs(axe-x.cotes.Ls)<1e-3&&part&&coudeDans&&travers&&t.trous.length===(x.cotes.coude?2:1));
  });
  verifie(b+" : fente ouverte sur le bord, longue de Ls sur son axe, dans la zone ou partant d'elle, port en travers",
          !faux.length, faux.map(x=>x.id+(x.cotes.coude?"L":"I")).join(","));
}
/* LE RACCORD À LA LIGNE DU CLIENT, sur les quatre bords : du bord de la zone au ruban, port à son départ, sans barrer la fente. */
for(const b of Object.keys(ZONES)){
  const z=Object.assign({h:20}, ZONES[b]), enX=b==="haut"||b==="bas", mi=enX?(z.x1+z.x2)/2:(z.y1+z.y2)/2;
  z.ligne=Object.assign(enX?{x1:mi-2, x2:mi+2, y1:b==="haut"?3:z.y2, y2:b==="haut"?z.y1:37}:{y1:mi-2, y2:mi+2, x1:b==="droite"?3:z.x2, x2:b==="droite"?z.x1:57}, {w:1, bout:"auto"});
  const c=carteAvec(z), R=rechRepere(c), sp=spec({technos:["fente"], stricte:true}), l=rechCandidats(c, sp), faux=[];
  l.forEach(function(x){
    const t=rechTracer(c, x, sp), p=R.inv(t.port.x, t.port.y), lu=R.inv(mi, mi)[0], r=t.elements.filter(e=>e.type==="rect"), via=t.elements.find(e=>e.type==="via"), dans=(o, a, d)=>a>=o.x1-1e-6&&a<=o.x2+1e-6&&d>=o.y1-1e-6&&d<=o.y2+1e-6;
    const tenu={rac:x.cotes.rac>1, port:Math.abs(p[0]-lu)<0.01&&p[1]>0&&p[1]<1, dessous:r.some(e=>dans(e, ...R.pt(p[0], 0.01))), relie:r.length===3&&!(r[0].x2<r[1].x1||r[1].x2<r[0].x1||r[0].y2<r[1].y1||r[1].y2<r[0].y1),
      via:!t.trous.some(d=>dans(d, via.x, via.y)), masse:!t.trous.some(d=>dans(d, t.port.x, t.port.y)), ligne:!!t.excitation.imposee&&t.excitation.w===1, bord:t.pied===0};
    if(!Object.values(tenu).every(Boolean))faux.push([x.id, Object.keys(tenu).filter(k=>!tenu[k])]);
  });
  verifie(b+" : fentes raccordées à la ligne du client, port au départ du raccord", l.length>0&&!faux.length&&/raccordée à votre ligne/.test(l[0].note)&&!rechRaccordDit(l[0]).ko, (l.raison||"")+JSON.stringify(faux));
}
{ const c=carteAvec({x1:0, y1:22, x2:60, y2:40, h:0, ligne:{x1:28, y1:3, x2:32, y2:22, w:1, bout:"bas"}}), sp=spec({motifs:["ifa"], technos:["pcb"], f1:1.559e9, f2:1.61e9, piste_min:0.25, piste_max:1.5, essais:99}), x0=rechCandidats(c, sp).find(x=>/ifa/.test(x.motif)), x=x0&&Object.assign({}, x0, {place:{pos:"debut", deporte:true}});
  const axes=x?[6.384, 8.514, 11.068].flatMap(d=>[35, 37, 39, 41, 43, 45].map(La=>{ try{ return rechTracer(c, Object.assign({}, x, {cotes:Object.assign({}, x.cotes, {La:La, d:d})}), sp).excitation.imposee.pts.map(p=>p[0]); }catch(_){ return null; } })).filter(l=>l&&l.length):[];
  verifie("ligne du client : quelle que soit la retouche de l'antenne, on reste sur son axe (décalée de 0,6 mm, elle manquait R1, C1 et C2)", axes.length>=6&&axes.every(l=>l.every(u=>Math.abs(u-30)<1e-6)), JSON.stringify(axes)); }
{ const proche=(a, b, e)=>Math.abs(a-b)<e, c=carteAvec({x1:0, y1:20, x2:60, y2:40, h:0, ligne:{x1:28, y1:3, x2:32, y2:20, w:1, bout:"bas"}}), de=(a, b)=>{ const s=spec({motifs:["monopole"], technos:["pcb"], f1:3.3e9, f2:3.8e9, piste_min:a, piste_max:b, essais:99}), l=rechCandidats(c, s); return l.map(x=>rechTracer(c, x, s).elements.filter(e=>e.type==="rect"&&e.net==="ANTENNE"&&e.y1<20+1.5-1e-6)); };
  const large=de(4, 4), fin=de(0.25, 0.25);
  verifie("monopôle plus large que la ligne : 1,5 mm de pied à la largeur de la ligne au bord de la zone, où la masse du dessus le toucherait ; fin, rien ne change",
          large.length>0&&large.every(r=>r.length===1&&proche(r[0].x2-r[0].x1, 1, 1e-6)&&proche(r[0].y1, 20, 1e-6)&&proche(r[0].y2, 21.5, 1e-6))&&fin.length>0&&fin.every(r=>r.length===1&&proche(r[0].x2-r[0].x1, 0.25, 1e-6)&&r[0].y2>25), JSON.stringify([large[0], fin[0]])); }
/* LES FORMES POUR PISTE FINE (01/01/2027) : chaque morceau d'antenne touche le reste, et reste dans la zone */
{ const c=carteAvec({x1:0, y1:20, x2:60, y2:40, h:0, ligne:{x1:28, y1:3, x2:32, y2:20, w:1, bout:"bas"}}), dans=r=>r.emprise.x1>=-1e-6&&r.emprise.x2<=60+1e-6&&r.emprise.y2<=40+1e-6;
  const de=(motif, w)=>{ const s=spec({motifs:[motif], technos:["pcb"], f1:3.3e9, f2:3.8e9, piste_min:w, piste_max:w, essais:99}); return rechCandidats(c, s).map(x=>({x:x, t:rechTracer(c, x, s)})); };
  const cadres=de("monopole", 0.25).filter(o=>o.x.cotes.lc>0), rects=o=>o.t.elements.filter(e=>e.type==="rect"&&e.net==="ANTENNE"&&e.y2>20+1e-6);
  verifie("cadre : proposé d'abord en piste fine, tout en piste de 0,25 mm, à 1,5 mm de la masse ; jamais en piste large", cadres.length===3&&de("monopole", 0.25)[0].x.cotes.lc>0&&!de("monopole", 3).some(o=>o.x.cotes.lc>0)&&
          cadres.every(o=>dans(o.t)&&rects(o).length>=5&&rects(o).every(e=>Math.abs(Math.min(e.x2-e.x1, e.y2-e.y1)-0.25)<1e-6)&&rects(o).filter(e=>e.y1<21.5-1e-6).length===1), JSON.stringify(cadres.map(o=>rects(o))));
  const c2=carteAvec({x1:0, y1:24, x2:60, y2:40, h:0, ligne:{x1:28, y1:3, x2:32, y2:24, w:1, bout:"bas"}}), s2=spec({motifs:["ifa"], technos:["pcb"], f1:1.559e9, f2:1.61e9, piste_min:0.25, piste_max:0.25, essais:99});
  const sb=rechCandidats(c2, s2).filter(x=>x.cotes.lp>0).map(x=>({x:x, t:rechTracer(c2, x, s2)})), pistes=o=>o.t.elements.filter(e=>e.type==="piste"&&e.net==="ANTENNE").map(e=>e.pts);
  const second=o=>pistes(o).find(p=>Math.abs(p.slice(1).reduce((s, q, i)=>s+Math.hypot(q[0]-p[i][0], q[1]-p[i][1]), 0)-o.x.cotes.lp-o.x.cotes.sc)<0.01);
  verifie("second brin d'un F inversé : relié à la masse par son via, de la longueur dite, à côté de l'antenne et sans la toucher", sb.length>0&&sb.every(o=>{ const p=second(o); return p&&o.t.emprise.x1>=-1e-6&&o.t.emprise.x2<=60+1e-6&&p[0][1]<24&&
          o.t.elements.filter(e=>e.type==="via"&&Math.abs(e.x-p[0][0])<1e-6&&e.y<24).length===1&&o.x.cotes.gp>=0.75&&Math.min(...p.slice(2).map(q=>q[1]))>24.5; }), JSON.stringify(sb.map(o=>[o.x.cotes, pistes(o)])));
  const r=sb.map(o=>[o, rechAccorder(o.x, 0.9, 1, c2, s2)]).filter(x=>x[1]), larg=(o, t)=>t.emprise.x2-t.emprise.x1;
  verifie("réaccordé : le second brin suit le bras et garde la place de l'ensemble", r.length>0&&r.every(([o, n])=>Math.abs(n.cotes.lp-o.x.cotes.lp-0.753*(n.cotes.La-o.x.cotes.La))<0.002&&n.cotes.La<o.x.cotes.La&&larg(o, rechTracer(c2, n, s2))<=larg(o, o.t)+0.01), JSON.stringify(r.map(([o, n])=>[o.x.cotes, n.cotes]))); }
{ const c=carteAvec({x1:0, y1:20, x2:60, y2:40, h:8, ligne:{x1:26, y1:3, x2:30, y2:20, w:1, bout:"bas"}}), sp=spec({technos:["fil"], motifs:["pifa"], essais:99}), l=rechCandidats(c, sp), x=l[0], t=x&&rechTracer(c, x, sp);
  const r=t&&t.elements.filter(e=>e.type==="rect"&&e.net!=="GND"), joue=t&&t.elements.find(e=>e.type==="rect"&&e.net==="GND");
  verifie("tôle raccordée : une piste monte de la ligne et tourne jusqu'à la patte, sans toucher la joue", !!t&&r.length===4&&Math.abs(t.port.x-28)<0.01&&t.port.y===20.5&&r.every(e=>e.x1>joue.x2+0.19)&&
          new Set(l.map(y=>y.cotes.rac)).size===2, t?JSON.stringify(r):l.raison);
  const g=carteAvec({x1:0, y1:20, x2:60, y2:40, h:8, ligne:{x1:1, y1:3, x2:5, y2:20, w:1, bout:"bas"}}), lg=rechCandidats(g, sp), tg=lg.length&&rechTracer(g, lg[0], sp);
  verifie("ligne du côté de la joue : la tôle se retourne", !!tg&&tg.miroir&&Math.abs(tg.port.x-3)<0.01, lg.raison);
  const s=rechCandidats(carteAvec({x1:0, y1:20, x2:60, y2:40, h:8}), sp)[0];
  verifie("sans ligne connue : pas de raccord, et c'est dit", !(s.cotes.rac>0)&&rechRaccordDit(s).ko&&rechRaccordDit({motif:"mifa", cotes:{}})===null); }
{ /* un ancien projet peut porter un patch céramique : refusé, et surtout pas tracé avec le gabarit du patch imprimé */
  let err="";
  try{ rechTracer(carteAvec(Object.assign({h:20}, ZONES.haut)), {techno:"patch", motif:"patch", cotes:{a:20, ds:3}, place:{pos:"centre"}}, SPEC); }catch(e){ err=e.message; }
  verifie("patch céramique d'un ancien projet : motif inconnu, le gabarit du même nom n'est pas pris", /motif inconnu : patch/.test(err), err);
}
{
  const c=carteAvec(Object.assign({h:20}, ZONES.haut)), sp=spec({technos:["fente"]}), m="fente";
  const x=rechCandidats(c, sp)[0];
  const r=rechAccorder(x, 1.05*(sp.f1+sp.f2)/2, (sp.f1+sp.f2)/2, c, sp);
  verifie(m+" : réaccord de la cote « "+x.accord+" » seule", !!r&&Math.abs(r.cotes[x.accord]/x.cotes[x.accord]-1.05)<1e-3&&
          Object.keys(x.cotes).every(k=>k===x.accord||x.cotes[k]===r.cotes[k]));
  let err="";
  CON.actif=false;
  try{ rechPoser(c, x, sp); }catch(e){ err=e.stack; }
  const cu=conCuivres(), trous=CON.elements.filter(e=>e.trou);
  verifie(m+" : posé, port sur la carte, "+"la fente en découpe de la masse, aucune primitive",
          !err&&ANT.port.pose&&CON.elements[0].net==="GND"&&CON.elements[0].cu===cu[1].e.uid&&CON.decoupesOrphelines===0&&CON.decoupesRatees===0&&
          trous.length>=1&&trous.every(e=>e.cu===cu[1].e.uid)&&!ANT.primitives.some(o=>o.motif), err);
}

console.log("11. Le crochet RECH_MOTIFS_PLUS");
const vu={poser:0, accorder:0};
RECH_MOTIFS_PLUS.push({techno:"fpc",
  candidats:function(carte, sp){
    return [1, 2, 3].map(i=>({motif:"ruban", nom:"Ruban doublure", cotes:{Ld:20+i}, accord:"Ld", note:"doublure "+i}));
  },
  poser:function(carte, cand, sp){
    vu.poser++;
    vu.base=CON.actif&&CON.elements.length===2&&CON.elements[0].net==="GND"&&CON.elements[1].trou&&!ANT.primitives.some(o=>o.motif);
    ANT.primitives.push({nom:"ruban", type:"boite", materiau:"metal", motif:true, a:[10, 30, 5], b:[10+cand.cotes.Ld, 32, 5]});
    rechPoserPort({x:10, y:31, w:1, l:1});
  },
  accorder:function(cand, k, carte, sp){
    vu.accorder++;
    if(k>2)return null;
    const n=JSON.parse(JSON.stringify(cand)); n.cotes.Ld=+(cand.cotes.Ld*k).toFixed(3); return n;
  }});
RECH_MOTIFS_PLUS.push({techno:"lds", candidats:function(){ const l=[]; l.raison="aucune pièce au-dessus de la zone"; return l; },
                       poser:function(){}, accorder:function(){ return null; }});
RECH_MOTIFS_PLUS.push({techno:"pcb", candidats:function(){ throw new Error("jamais appelé"); }, poser:function(){}, accorder:function(){}});
const lPlus=rechCandidats(cH, spec({technos:["pcb", "fpc", "lds"], essais:8}));
verifie("la doublure est mêlée aux autres, techno par techno, ids donnés par 41",
        lPlus.length===8&&lPlus.filter(x=>x.techno==="fpc").length===3&&lPlus[0].techno==="pcb"&&lPlus[1].techno==="fpc"&&
        lPlus.every((x, i)=>x.id==="c"+String(i+1).padStart(2, "0")), lPlus.map(x=>x.id+":"+x.techno).join(" "));
verifie("une techno du crochet sans candidat : sa raison remonte", /lds/.test(lPlus.raison||"")&&/aucune pièce au-dessus/.test(lPlus.raison||""), lPlus.raison);
verifie("une techno de 41 n'est jamais prise au crochet", lPlus.filter(x=>x.techno==="pcb").every(x=>RECH_MOTIFS.pcb.concat("fente").includes(x.motif)));
const dbl=lPlus.find(x=>x.techno==="fpc");
ANT.port.msl=true;      // un choix d'avant la recherche ne doit pas y entrer
CON.actif=false; ANT.primitives=[{nom:"vieux", type:"boite", motif:true, a:[0, 0, 0], b:[1, 1, 1]}, {nom:"câble", type:"fil", pts:[[0, 0, 0], [1, 1, 1]], r:0.2}];
let errPlus="";
try{ rechPoser(cH, dbl, SPEC); }catch(e){ errPlus=e.stack; }
verifie("la doublure est posée APRÈS la base (carte, masse découpée, anciennes primitives du motif ôtées)", !errPlus&&vu.poser===1&&vu.base===true, errPlus);
verifie("rechPoserPort pose le port sans toucher aux primitives ; ce qui n'est pas du motif reste",
        ANT.port.pose&&ANT.port.x===10&&ANT.port.y===31&&ANT.port.dir==="z"&&ANT.port.de===conCuivres()[0].e.nom&&ANT.port.a===conCuivres()[1].e.nom&&
        ANT.ports.length===1&&ANT.ports[0].msl===false&&
        ANT.primitives.map(o=>o.nom).join(",")==="câble,ruban"&&V.modele&&V.modele.plans.length>0);
const dblR=rechAccorder(dbl, 2.5e9, 2.44e9, cH, SPEC);
verifie("la doublure est réaccordée par SON accorder, k = f0/f_cible, id suivi de r",
        vu.accorder===1&&!!dblR&&dblR.id===dbl.id+"r"&&dblR.techno==="fpc"&&Math.abs(dblR.cotes.Ld/dbl.cotes.Ld-2.5/2.44)<1e-3);
verifie("son refus (null) remonte", rechAccorder(dbl, 3*2.44e9, 2.44e9, cH, SPEC)===null);
ANT.primitives=[];

console.log("12. Le motif seul, pour la carte réelle");
CON.actif=false;
V.bbox={x1:10, y1:20, x2:70, y2:60}; V.modele={};
LT.gap=[{t:1.5, er:4.4, df:0.018, erSrc:"fichier"}];
RECH.zone={x1:15, y1:48, x2:65, y2:60, h:20};
const cO=rechCarteCapturer();
const lO=rechCandidats(cO, spec({technos:["pcb", "fil", "cms", "fente"], essais:40}));
const zO={x1:15, y1:48, x2:65, y2:60};
for(const m of ["ifa", "helice", "cms", "fente"]){
  const x=lO.find(y=>y.motif===m);
  const s=rechMotifSeul(cO, x, SPEC), t=rechTracer(cO, x, SPEC);
  const trous=s.elements.filter(e=>e.trou);
  verifie(m+" : pas de masse de carte, la découpe à pratiquer en élément trou, dans le repère d'origine",
          !s.elements.some(e=>e.net==="GND"&&e.type==="rect"&&e.x2-e.x1===60)&&trous.length===t.trous.length&&
          trous.every((e, i)=>e.cu==="bas"&&Math.abs(e.x1-t.trous[i].x1-10)<1e-6&&Math.abs(e.y1-t.trous[i].y1-20)<1e-6&&
                              e.x2>zO.x1&&e.x1<zO.x2&&e.y2>zO.y1&&e.y1<zO.y2)&&
          (m!=="ifa"&&m!=="helice"||dans(trous[0], zO, 1e-6)&&trous[0].y2===60));
  verifie(m+" : cuivre d'antenne en « haut », décalé de l'origine ; port décalé ; du JSON pur",
          s.elements.filter(e=>!e.trou).length===t.elements.length&&s.elements.every(e=>e.cu==="haut"||e.cu==="bas")&&
          s.elements.filter(e=>e.net==="ANTENNE").every(e=>e.cu==="haut"&&dans(conBoite(e), zonePied({zone:zO, bord:"haut"}, t.pied), 1e-3))&&
          Math.abs(s.port.x-t.port.x-10)<1e-3&&Math.abs(s.port.y-t.port.y-20)<1e-3&&s.port.w>0&&s.port.l>0&&
          JSON.stringify(JSON.parse(JSON.stringify(s)))===JSON.stringify(s));
  if(m==="helice")verifie("hélice : le fil en primitive, pied sur le port d'origine, au-dessus de la carte",
          s.primitives.length===1&&s.primitives[0].type==="fil"&&Math.abs(s.primitives[0].pts[0][0]-s.port.x)<1e-3&&
          Math.abs(s.primitives[0].pts[0][1]-s.port.y)<1e-3&&Math.abs(s.primitives[0].pts[0][2]-1.5)<1e-6&&
          Math.abs(s.primitives[0].gen.pied[0]-s.port.x)<1e-3);
  if(m==="cms")verifie("cms : le bloc en primitive, dans la zone d'origine",
          s.primitives.length===1&&dans({x1:s.primitives[0].a[0], y1:s.primitives[0].a[1], x2:s.primitives[0].b[0], y2:s.primitives[0].b[1]}, zO, 1e-6));
  if(m==="ifa"||m==="fente")verifie(m+" : aucune primitive", s.primitives.length===0);
}
CON.actif=false;
const sPlus=rechMotifSeul(cO, Object.assign({}, dbl), SPEC);
verifie("une techno du crochet passe aussi : sa primitive décalée, le trou de zone, son port",
        sPlus.primitives.length===1&&sPlus.primitives[0].a[0]===20&&sPlus.primitives[0].a[1]===50&&sPlus.port.x===20&&sPlus.port.y===51&&
        sPlus.elements.length===1&&sPlus.elements[0].trou&&sPlus.elements[0].x1===15&&sPlus.elements[0].y2===60);
RECH_MOTIFS_PLUS.length=0;

console.log("13. Le vrai contour de masse d'une carte importée");
/* carte en L de 60 × 40 (origine 10, 20) : échancrée en haut à droite, une fente et un dégagement de via dans la masse */
const enL=[10,20, 70,20, 70,45, 55,45, 55,60, 10,60, 10,20];      // refermé, comme le lecteur IPC-2581 le rend
CON.actif=false;
V.bbox={x1:10, y1:20, x2:70, y2:60};
V.modele={couches:["TOP", "CORE", "BOTTOM"], nets:["", "GND", "VCC"], plans:[
  {c:2, n:1, g:[{o:enL, t:[[20,30, 40,30, 40,31, 20,31], [30,40, 30.6,40, 30.6,40.6, 30,40.6]]}]},
  {c:2, n:2, g:[{o:[60,22, 68,22, 68,30, 60,30], t:[]}]},
  {c:0, n:1, g:[{o:[10,20, 20,20, 20,30, 10,30], t:[]}]}]};
ANT.netMasse=1;
RECH.zone={x1:10, y1:48, x2:55, y2:60, h:0};
const cL=rechCarteCapturer();
verifie("masse reprise du second cuivre, au net de masse, dans le repère de la carte : le L, sa fente, pas le dégagement de via",
        cL.masse&&cL.masse.length===1&&cL.masse[0].o.length===6&&cL.masse[0].o[3].join()==="45,25"&&
        cL.masse[0].t.length===1&&cL.masse[0].t[0][0].join()==="10,10", JSON.stringify(cL.masse));
const xL=rechCandidats(cL, SPEC).find(y=>y.motif==="ifa");
rechPoser(cL, xL, SPEC);
const masseL=CON.elements.filter(e=>e.masse);
verifie("posée telle quelle sous l'antenne : un polygone de masse et sa fente en découpe, plus de rectangle plein",
        masseL.length===2&&masseL[0].type==="poly"&&masseL[0].net==="GND"&&masseL[1].trou&&
        !CON.elements.some(e=>e.type==="rect"&&e.net==="GND"&&e.x2-e.x1===60), JSON.stringify(masseL));
verifie("le motif seul n'emporte ni cette masse ni sa fente sur la carte réelle",
        !rechMotifSeul(cL, xL, SPEC).elements.some(e=>e.masse||e.type==="poly"));
CON.actif=false; ANT.netMasse=1;        // rechPoser est entré en conception, qui oublie la masse désignée
V.modele.plans[0].g[0]={o:[10,20, 70,20, 70,60, 10,60], t:[]};
verifie("masse pleine sur toute l'emprise : rien à reprendre, le rectangle comme avant", rechCarteCapturer().masse===null);
/* masse en retrait de 4 mm du bord gauche : le court-circuit d'un F inversé « au début » n'a plus rien dessous */
V.modele.plans[0].g[0]={o:[14,20, 70,20, 70,60, 14,60], t:[]};
const cRet=rechCarteCapturer(), cPlein=Object.assign({}, cRet, {masse:null});
delete xL.place.miroir;      // court-circuit au coin, comme avant que l'IFA se tourne
const tPlein=rechTracer(cPlein, xL, SPEC), tRet=rechTracer(cRet, xL, SPEC), viaDe=t=>t.elements.find(e=>e.type==="via");
const lRet=rechCandidats(cRet, SPEC), lPlein=rechCandidats(cPlein, SPEC);
verifie("masse en retrait : le motif dont le court-circuit tombait dans le vide est GLISSÉ le long du bord jusqu'à la masse, sans se déformer",
        viaDe(tPlein).x<4&&tRet.glisse>0&&viaDe(tRet).x>=4+RECH_GLISSE_GARDE&&viaDe(tRet).x<4+RECH_GLISSE_GARDE+2*RECH_GLISSE&&
        Math.abs(tRet.port.x-tPlein.port.x-tRet.glisse)<1e-3&&viaDe(tRet).y===viaDe(tPlein).y&&tPlein.glisse===0&&
        rechSurMasse(cRet, 4.5, 10)&&!rechSurMasse(cRet, 3.5, 10), JSON.stringify([viaDe(tPlein).x, viaDe(tRet).x, tRet.glisse]));
verifie("masse en retrait : aucun candidat n'est perdu, tous sont posés sur la masse",
        lRet.length===lPlein.length&&
        lRet.every(function(y){ const t=rechTracer(cRet, y, SPEC); return t.port.x>=4&&t.elements.every(e=>e.type!=="via"||e.x>=4); }), lRet.length+" / "+lPlein.length+" candidat(s)");
/* la masse ne passe nulle part sous la zone d'antenne ni à son pied : rien à quoi glisser */
V.modele.plans[0].g[0]={o:[62,20, 70,20, 70,60, 62,60], t:[]};
let refusMasse="";
try{ rechTracer(rechCarteCapturer(), xL, SPEC); }catch(e){ refusMasse=e.message; }
verifie("aucune masse où glisser : le candidat reste refusé, avec la raison", /pas de masse de la carte sous son (court-circuit|port)/.test(refusMasse), refusMasse);
ANT.netMasse=-1; V.modele.plans[0].g[0].o=enL;
verifie("masse non désignée : rectangle, comme avant", rechCarteCapturer().masse===null);

/* LES VARIANTES DE FORME (rechVariantes) : la matière de l'optimisation bayésienne et de la fabrique */
{
  let g=7; const h=()=>(g=(g*1103515245+12345)%2147483648)/2147483648;
  const cV=carteAvec({x1:0, y1:28, x2:45, y2:40, h:12}), sV=spec({piste_min:0.3, piste_max:2});
  Object.keys(RECH_FORMES).forEach(function(m){
    const v=rechVariantes(cV, sV, m, 12, h), types=rechCandidats(cV, Object.assign({}, sV, {motifs:[m], technos:Object.keys(RECH_MOTIFS).filter(t=>RECH_MOTIFS[t].includes(m)), essais:99}));
    if(!types.length){ verifie(m+" : aucun jeu type ne tient, aucune variante", v.length===0); return; }
    const cle=c=>JSON.stringify([c.cotes, c.place]);
    verifie(m+" : "+v.length+" variantes, toutes tracées sans refus, toutes différentes entre elles et des jeux types",
            v.length>=4&&v.every(c=>{ try{ rechTracer(cV, c, sV); return true; }catch(_){ return false; } })&&new Set(v.concat(types).map(cle)).size===v.length+types.length&&v.every(c=>/variante/.test(c.note)&&c.motif===m), v.length);
  });
  const vi=rechVariantes(cV, sV, "ifa", 12, h);
  verifie("F inversé : la largeur de piste imposée est tenue, le pied suit le bras, l'écart ne descend pas sous la piste",
          vi.every(c=>c.cotes.wb>=0.3&&c.cotes.wb<=2&&c.cotes.wf===c.cotes.wb&&c.cotes.d>=c.cotes.wb), JSON.stringify(vi.map(c=>[c.cotes.wb, c.cotes.d])));
  /* CHAQUE DEMANDE DU CLIENT borne les formes proposées — lue sur le CUIVRE tracé, pas sur les cotes annoncées */
  const cli=(k, v)=>({client:{[k]:Object.assign({ignore:false}, v)}}), cW=cV;
  const larg=(c)=>c.motif==="monopole"?c.cotes.wr:c.cotes.wb;
  const cP=carteAvec({x1:0, y1:10, x2:45, y2:40, h:0});      // un monopôle veut une zone profonde
  ["ifa", "mifa", "monopole"].forEach(function(m){
    const cV=m==="monopole"?cP:cW, pistes=(c, s)=>rechTracer(cV, c, s).elements;
    const fin=spec({piste_max:0.5}), gros=spec({piste_min:1.4}), f=rechVariantes(cV, fin, m, 12, h), g=rechVariantes(cV, gros, m, 12, h);
    verifie(m+" : piste maxi 0,5 mm et piste mini 1,4 mm tenues par toutes les variantes ("+f.length+", "+g.length+")",
            f.every(c=>larg(c)<=0.5)&&g.every(c=>larg(c)>=1.4)&&g.length>0&&(f.length>0||m==="monopole")      // un monopôle n'a que sa largeur à varier : bloquée, pas de variante
            , JSON.stringify([f.map(larg), g.map(larg)]));
    const se=spec(cli("regles", {ecart:0.9, via:0.8})), e=rechVariantes(cV, se, m, 12, h);
    verifie(m+" : écart mini 0,9 mm et via mini 0,8 mm du fabricant tenus par toutes les variantes ("+e.length+")",
            e.every(c=>{ const el=pistes(c, se), q=rechEcartMin(el); return (q==null||q>=0.9-1e-6)&&el.every(x=>x.type!=="via"||x.d>=0.8); }));
  });
  const tous=Object.keys(RECH_FORMES).flatMap(m=>rechVariantes(cV, sV, m, 12, h));
  verifie("aucune variante ne sort de la zone du client, ni ne dépasse sa hauteur",
          tous.every(c=>{ const q=rechTracer(cV, c, sV).emprise; return q.x1>=-0.01&&q.x2<=45.01&&q.y2<=40.01&&(q.y1>=28-0.01||c.motif==="fente")&&      // une fente entame la masse, par principe
                          q.z<=12.01; }),
          JSON.stringify(tous.map(c=>[c.motif, rechTracer(cV, c, sV).emprise]).find(a=>a[1].x2>45.01||a[1].y1<27.99||a[1].z>12.01)));
  verifie("un motif inconnu, ou zéro variante demandée : rien", rechVariantes(cV, sV, "cms", 5, h).length===0&&rechVariantes(cV, sV, "ifa", 0, h).length===0);
}

console.log("\n"+ok+" ok, "+ko.length+" RATE"+(ko.length?" : "+ko.join(" | "):""));
process.exit(ko.length?1:0);
