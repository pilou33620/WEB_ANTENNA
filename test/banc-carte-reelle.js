/* =============================================================================
   Banc d'essai de la vérification sur la carte réelle (js/45-carte-reelle.js).

     node test/banc-carte-reelle.js

   Le lecteur IPC-2581 est sur le serveur : la « carte réelle » est ici un
   document fabriqué par conModele (même forme), puis décalé hors de l'origine
   et, pour un essai, converti en pouces. Les VRAIS 02-modele.js (mdlCharger,
   ltPreparer), 11-geometrie.js (le cuivre qui part au solveur) et 41-candidats
   sont chargés. `poser` et `rechMotifSeul` (agent 2) sont doublés. Il n'ouvre
   pas de navigateur : que le serveur ACCEPTE le modèle n'est pas de son ressort.
   ============================================================================= */
const fs=require("fs");
const path=require("path");
const JS=path.join(__dirname, "..", "js");

let ok=0; const ko=[];
function verifie(nom, cond, detail){
  if(cond){ ok++; console.log("  ok   "+nom); }
  else { ko.push(nom); console.log("  RATE "+nom+"   "+(detail||"")); }
}
function leve(fn){ try{ fn(); return ""; }catch(e){ return e.message||"?"; } }

global.window={addEventListener(){}};
global.document={getElementById(){ return null; }, querySelector(){ return null; }, querySelectorAll(){ return []; },
                 addEventListener(){}, body:{classList:{toggle(){}, remove(){}, add(){}}}};
global.localStorage={getItem(){ return null; }, setItem(){}};
global.Path2D=class{ moveTo(){} lineTo(){} closePath(){} arc(){} rect(){} addPath(){} ellipse(){} };
global.hint=function(){};
global.pnlTout=function(){}; global.fit=function(){}; global.dessiner=function(){}; global.antMaj=function(){};

function charger(nom){
  const src=fs.readFileSync(path.join(JS, nom), "utf8")
    .replace(/^"use strict";/, "")
    .replace(/^(const|let) /gm, "var ");
  (0, eval)(src);
}
charger("02-modele.js");
charger("25-polygones.js");
charger("10-etat.js");
charger("11-geometrie.js");
global.CON={unite:"mm"};
charger("23-panneau-conception.js");
charger("20-conception.js");
charger("22-antennes.js");
global.ANT_CORPS={}; global.ANT_LIER={};      // les registres de 13-assistant.js
charger("17-objets.js");
charger("33-pieces.js");
global.RECH={spec:{s11_db:-10, technos:["pcb", "fil", "cms"], f1:2.4e9, f2:2.4835e9, essais:20, finalistes:5,
                   cms:{L:3.2, W:1.6, H:1.1, er:20}},
             zone:null, carte:null, etat:null};
charger("41-candidats.js");
charger("44-antennes-boitier.js");
charger("45-carte-reelle.js");

/* Doublure de `poser` (06, 19, 20) : sortir de conception, charger, remettre ANT à neuf. */
window.poser=function(doc, nom){ CON.actif=false; mdlCharger(doc, nom); antRaz(); };
/* Doublure de rechMotifSeul (agent 2) quand il n'est pas encore là : le tracé du candidat,
   sans la masse, plus la découpe en élément `trou`, dans le repère de la carte d'origine. */
if(typeof rechMotifSeul!=="function")global.rechMotifSeul=function(carte, cand, spec){
  const t=rechTracer(carte, cand, spec), o=carte.origine;
  const els=t.elements.concat((t.trous||[t.trou]).map(tr=>Object.assign({type:tr.pts?"poly":"rect", trou:true, cu:"bas", net:""}, tr)));
  els.forEach(el=>conDeplacer(el, o[0], o[1]));
  const z=carte.pile.slice(carte.pile.findIndex(e=>e.k==="cu")+1).reduce((s, e)=>s+(e.k==="cu"?0:e.ep), 0);
  const prim=(t.fils||[]).map(function(g){
    g.pied=[g.pied[0]+o[0], g.pied[1]+o[1], +z.toFixed(4)];
    return antFilAppliquer({nom:"antenne", type:"fil", materiau:"metal", priorite:20, motif:true, gen:g});
  });
  return {elements:els, port:{x:t.port.x+o[0], y:t.port.y+o[1], w:t.port.w, l:t.port.l}, primitives:prim};
};

/* --------------------------------------------------------------------------
   La « carte réelle » : 60 × 40 mm, quatre couches, coin en (100 ; 50).
   Masse pleine sur les couches 2 et 3, masse coulée sur le dessus, une piste
   de signal qui traverse la future zone, un via et un via de masse dedans.
   -------------------------------------------------------------------------- */
const OX=100, OY=50;
function carteReelle(opt){
  opt=opt||{};
  CON.actif=true; CON.uid=1;
  CON.pile=conPileDeModele(conModelesPour(4)[0]);
  CON.carte={L:60, W:40};
  const cu=conCuivres().map(c=>c.e.uid);
  CON.elements=[
    gRect(cu[0], "GND", 0, 0, 60, 40),                       // masse coulée dessus
    gRect(cu[1], opt.sansMasse2?"VCC":"GND", 0, 0, 60, 40),
    gRect(cu[2], opt.sansMasse3?"VCC":"GND", 0, 0, 60, 40),
    gRect(cu[3], "SIG", 2, 2, 20, 38),
    gPiste(cu[0], "SIG", [[2, 20], [30, 34], [58, 34], [58, 5]], 0.3),
    gVia("SIG", 30, 34, 0.4),
    gVia("GND", 40, 10, 0.4)
  ];
  const doc=conModele();
  CON.actif=false; CON.elements=[];
  const s=opt.pouces?1/25.4:1;
  const pl=p=>p.map((v, i)=>(v+(i%2?OY:OX))*s);
  doc.contour.o=pl(doc.contour.o);
  doc.plans.forEach(g=>g.g.forEach(function(ct){ ct.o=pl(ct.o); ct.t=(ct.t||[]).map(pl); }));
  doc.pistes.forEach(function(p){ p.p=pl(p.p); p.w*=s; });
  doc.percages.forEach(function(t){ t.x=(t.x+OX)*s; t.y=(t.y+OY)*s; t.d*=s; });
  if(opt.pouces){ doc.unites="INCH"; doc.empilage.forEach(e=>{ e.ep*=s; }); }
  doc.fichier="carte.xml"; doc.format="ipc2581-json";
  window.poser(doc, "carte.xml");
  return doc;
}
const ZONE={x1:OX+5, y1:OY+28, x2:OX+55, y2:OY+40, h:10};
function recherche(motif){
  /* rechMotifSeul laisse la carte équivalente à l'écran, en conception : la carte réelle d'abord. */
  if(CON.actif&&RECH_REELLE.doc)window.poser(JSON.parse(RECH_REELLE.doc), "carte.xml");
  RECH.zone=Object.assign({}, ZONE);
  RECH.carte=rechCarteCapturer();
  const l=rechCandidats(RECH.carte, RECH.spec);
  return l.find(c=>c.motif===motif);
}
const cuivreEn=(doc, nomCouche, x, y)=>doc.plans.filter(g=>doc.couches[g.c]===nomCouche&&mdlPlanContient(g, x, y)).map(g=>doc.nets[g.n]);
const boiteDe=function(doc, net){
  const b={x1:Infinity, y1:Infinity, x2:-Infinity, y2:-Infinity}, pt=function(x, y){ b.x1=Math.min(b.x1, x); b.x2=Math.max(b.x2, x); b.y1=Math.min(b.y1, y); b.y2=Math.max(b.y2, y); };
  doc.plans.filter(g=>g.n===net).forEach(g=>g.g.forEach(ct=>{ for(let i=0; i<ct.o.length; i+=2)pt(ct.o[i], ct.o[i+1]); }));
  doc.pistes.filter(p=>p.n===net).forEach(p=>{ for(let i=0; i<p.p.length; i+=2)pt(p.p[i], p.p[i+1]); });
  return b;
};

console.log("1. La capture");
CON.actif=true;
verifie("en conception : rien", rechReelleCapturer()===false&&!rechReellePossible());
verifie("sans capture : rechReelleDocument le dit", /Aucune carte réelle/.test(leve(()=>rechReelleDocument({elements:[], port:{}}, {}))));
carteReelle();
const noms=V.modele.couches.filter((n, i)=>V.couches[i].cuivre);
verifie("la carte d'essai : 4 cuivres, masse reconnue, coin hors origine",
        noms.length===4&&V.parNet[ANT.netMasse].nom==="GND"&&V.bbox.x1===OX&&V.bbox.y1===OY, JSON.stringify(V.bbox));
ANT.pieces=[{id:"p1", nom:"boîtier", source:"", position:[1, 2, 3], rotation:[0, 0, 90],
             corps:[{nom:"c", sommets:"AAAA", triangles:"AAAA", matiere:"ignore", boite:[0, 0, 0, 1, 1, 1]}]}];
ANT.carte3d={position:[0, 0, 1], rotation:[0, 0, 0]};
ANT.primitives=[{nom:"vis", type:"cylindre", r:1, a:[0, 0, 0], b:[0, 0, 5]}, {nom:"ancien motif", type:"fil", motif:true, r:1, pts:[]}];
V.sur.gap_er["x"]=3.3;
verifie("carte importée à l'écran : capturée", rechReelleCapturer()===true&&rechReellePossible());
const cand=recherche("ifa");
verifie("un IFA candidat sur la carte équivalente", !!cand&&RECH.carte.origine[0]===OX&&RECH.carte.pile.filter(e=>e.k==="cu").length===4);
verifie("possible tant que RECH.carte est l'équivalente de la capture", rechReellePossible());

console.log("2. Le document augmenté (mm, 4 couches)");
const avant=RECH_REELLE.doc;
const motif=rechMotifSeul(RECH.carte, cand, RECH.spec);
let r=rechReelleDocument(motif, RECH.carte);
let d=r.doc;
mdlCharger(d, "essai");
const mx=OX+30, my=OY+34;         // en pleine zone
verifie("net ANTENNE_RECH ajouté en dernier", d.nets[r.net]==="ANTENNE_RECH"&&r.net===d.nets.length-1);
verifie("dessus = couche extérieure, référence = premier plan dessous", r.dessus===noms[0]&&r.reference===noms[1], r.dessus+" → "+r.reference);
verifie("dans la zone, plus de masse sur aucune couche", noms.every(n=>cuivreEn(d, n, mx, my).indexOf("GND")<0),
        noms.map(n=>cuivreEn(d, n, mx, my).join("+")).join(" | "));
verifie("hors zone, la masse est intacte sur les couches 2 et 3", cuivreEn(d, noms[1], OX+30, OY+10)[0]==="GND"&&cuivreEn(d, noms[2], OX+30, OY+10)[0]==="GND");
const ba=boiteDe(d, r.net), pied=cand?rechTracer(RECH.carte, cand, RECH.spec).pied:0;
verifie("le cuivre de l'antenne est dans la zone, au pied près",
        ba.x1>=ZONE.x1&&ba.x2<=ZONE.x2&&ba.y2<=ZONE.y2&&ba.y1>=ZONE.y1-pied-0.31, JSON.stringify(ba)+" pied "+pied);
verifie("tout le cuivre de l'antenne est sur le dessus", d.plans.concat(d.pistes).filter(o=>o.n===r.net).every(o=>d.couches[o.c]===noms[0]));
verifie("la piste qui traversait la zone y est coupée, le reste gardé",
        d.pistes.filter(p=>d.nets[p.n]==="SIG").every(p=>{ for(let i=0; i<p.p.length; i+=2)if(p.p[i]>ZONE.x1&&p.p[i]<ZONE.x2&&p.p[i+1]>ZONE.y1)return false; return true; })&&
        d.pistes.some(p=>d.nets[p.n]==="SIG"));
verifie("le via dans la zone est parti, celui dehors reste",
        !d.percages.some(t=>t.x===OX+30&&t.y===OY+34)&&d.percages.some(t=>t.x===OX+40&&t.y===OY+10));
verifie("les vias de l'antenne vont du dessus à la référence",
        d.percages.filter(t=>t.n===r.net).every(t=>d.couches[t.sa]===noms[0]&&d.couches[t.sb]===noms[1]));
verifie("port sur la masse de référence, hors de tout trou", cuivreEn(d, r.reference, r.port.x, r.port.y)[0]==="GND");
{ /* Un via de masse existant dont la PASTILLE touche le pied, centre hors de la garde : il part (simulé : court-circuit du port). */
  const garde=RECH_REELLE.doc, D=JSON.parse(garde), vx=r.port.x-(r.port.w/2+0.35*r.s), vy=r.port.y-0.2*r.s;
  D.percages.push({x:vx, y:vy, d:0.45*r.s, p:"PLATED", ps:"", n:RECH_REELLE.netMasse, sa:0, sb:D.couches.length-1});
  RECH_REELLE.doc=JSON.stringify(D);
  const rv=rechReelleDocument(motif, RECH.carte);
  verifie("un via existant dont la pastille touche le pied est ôté, et c'est dit",
          !rv.doc.percages.some(t=>t.x===vx&&t.y===vy)&&/via\(s\) ou pastille/.test(rv.avis.join(" ")), rv.avis.join(" | "));
  RECH_REELLE.doc=garde;
}
verifie("la masse coulée dessus cède la place au pied, et c'est dit",
        cuivreEn(d, noms[0], r.port.x, r.port.y).indexOf("GND")<0&&r.avis.length===1&&/GND/.test(r.avis[0]), r.avis.join(" "));
{ /* Le pied de court-circuit : hors zone lui aussi, mais il reste SUR la masse du dessus. */
  const pieds=[];
  d.pistes.filter(p=>p.n===r.net&&d.couches[p.c]===noms[0]).forEach(p=>{ for(let i=0; i<p.p.length; i+=2)
    if(p.p[i+1]<ZONE.y1&&Math.hypot(p.p[i]-r.port.x, p.p[i+1]-r.port.y)>0.5)pieds.push([p.p[i], p.p[i+1]]); });
  verifie("le pied de court-circuit garde sa masse, une seule garde autour de l'alimentation",
          pieds.length>0&&pieds.every(q=>cuivreEn(d, noms[0], q[0], q[1]).indexOf("GND")>=0), JSON.stringify(pieds));
}
verifie("la capture n'est pas abîmée, un second appel rend le même document",
        RECH_REELLE.doc===avant&&JSON.stringify(rechReelleDocument(motif, RECH.carte).doc.plans.length)===JSON.stringify(d.plans.length));

{ /* La zone imposée à la ligne d'excitation : sous la masse coulée du dessus, la ligne et le pied s'isolent. */
  window.poser(JSON.parse(avant), "carte.xml");
  const li={x1:OX+26, y1:OY+14, x2:OX+30, y2:OY+28};
  RECH.zone=Object.assign({}, ZONE, {ligne:li});
  RECH.carte=rechCarteCapturer();
  const cl=rechCandidats(RECH.carte, RECH.spec).find(c=>c.motif==="ifa");
  const ml=cl&&rechMotifSeul(RECH.carte, cl, RECH.spec), rl=ml&&rechReelleDocument(ml, RECH.carte);
  const dl=rl&&rl.doc; if(dl)mdlCharger(dl, "essai");
  const lig=ml&&ml.elements.find(el=>el.ligne), pts=[];
  if(lig)for(let i=1; i<lig.pts.length; i++)for(let k=0; k<=10; k++)
    pts.push([lig.pts[i-1][0]+(lig.pts[i][0]-lig.pts[i-1][0])*k/10, lig.pts[i-1][1]+(lig.pts[i][1]-lig.pts[i-1][1])*k/10]);
  if(lig)for(let k=0; k<=4; k++)pts.push([lig.pts[0][0], lig.pts[0][1]+(ZONE.y1-lig.pts[0][1])*k/4]);     // le pied, de la ligne à la zone
  verifie("zone de la ligne : un IFA, sa ligne dans la zone, le port au bout", !!lig&&Math.abs(rl.port.x-(OX+28))<1e-6&&rl.port.y<OY+15&&
          lig.pts.every(q=>q[0]>=li.x1&&q[0]<=li.x2&&q[1]>=li.y1), lig&&JSON.stringify(lig.pts));
  verifie("la masse coulée du dessus cède sous toute la ligne et sous le pied, et c'est dit",
          pts.length>0&&pts.every(q=>cuivreEn(dl, noms[0], q[0], q[1]).indexOf("GND")<0)&&/ligne d'excitation/.test(rl.avis.join(" ")),
          JSON.stringify(pts.filter(q=>cuivreEn(dl, noms[0], q[0], q[1]).indexOf("GND")>=0)));
  verifie("la masse de référence reste pleine sous la ligne", pts.slice(0, -5).every(q=>cuivreEn(dl, rl.reference, q[0], q[1])[0]==="GND"));
  verifie("à 2 mm de la ligne, la masse du dessus est intacte", !!lig&&cuivreEn(dl, noms[0], lig.pts[0][0]+2, OY+20).indexOf("GND")>=0);
  /* PIED DÉPORTÉ : la ligne part alors du brin, dans la zone, et non du pied resté au bord. Hors de la zone, tout bout de
     piste sans via est ce pied : il s'isole, bout arrondi compris ; avec un via, c'est le court-circuit, qui garde sa masse.
     (Simulé sur une carte de 30 mm à 2,4 GHz : pied resté sur la masse, S11 −0,6 dB ; isolé, creux à −28 dB.) */
  window.poser(JSON.parse(avant), "carte.xml");
  const sp=Object.assign({}, RECH.spec, {technos:["pcb"], f1:863e6, f2:870e6, piste_min:0.2, piste_max:0.4});
  RECH.zone=Object.assign({}, ZONE, {x2:OX+40.2, ligne:{x1:OX+19, y1:OY+18, x2:OX+23, y2:OY+28}});
  RECH.carte=rechCarteCapturer();
  const deps=rechCandidats(RECH.carte, sp).filter(c=>c.place&&c.place.deporte), mauvais=[];
  let isoles=0, courts=0;
  deps.forEach(function(c){
    const m=rechMotifSeul(RECH.carte, c, sp), x=rechReelleDocument(m, RECH.carte).doc;
    mdlCharger(x, "essai");
    m.elements.filter(e=>e.type==="piste"&&!e.ligne&&e.net!=="GND").forEach(e=>[e.pts[0], e.pts[e.pts.length-1]].forEach(function(q){
      if(q[1]>=ZONE.y1)return;
      const via=m.elements.some(v=>v.type==="via"&&Math.hypot(v.x-q[0], v.y-q[1])<e.w);
      const masse=[0, 0.25, 0.49].some(k=>cuivreEn(x, noms[0], q[0], q[1]-k*e.w).indexOf("GND")>=0);
      via?courts++:isoles++;
      if(masse!==via)mauvais.push([c.id, c.motif, via?"court-circuit isolé":"pied sur la masse", q]);
    }));
  });
  verifie("pied déporté : il s'isole de la masse du dessus, le court-circuit la garde", isoles>0&&courts>0&&!mauvais.length,
          deps.length+" candidats, "+isoles+" pieds, "+courts+" courts-circuits "+JSON.stringify(mauvais));
  /* LIGNE 50 Ω DE LARGEUR IMPOSÉE : l'antenne garde sa piste fine, seule sur la carte équivalente, port à son pied ; la carte
     réelle reçoit la ligne à sa largeur, à 0,2 mm de la masse, bout contre l'antenne, port au fond. */
  window.poser(JSON.parse(avant), "carte.xml");
  RECH.zone.ligne.w=1;
  RECH.carte=rechCarteCapturer();
  const fine=Object.assign({}, sp, {piste_min:0.25, piste_max:0.25}), lc=rechCandidats(RECH.carte, fine), faux=[];
  lc.forEach(function(c){
    const eq=rechTracer(RECH.carte, c, fine), m=rechMotifSeul(RECH.carte, c, fine), r=rechReelleDocument(m, RECH.carte), x=r.doc;
    const l=m.elements.find(e=>e.ligne), a=m.elements.filter(e=>e.type==="piste"&&!e.ligne), h=l&&l.pts[0], b=l&&l.pts[l.pts.length-1];
    mdlCharger(x, "essai");
    const cuivre=(dx, y)=>cuivreEn(x, noms[0], h[0]+dx, y), y=h&&(h[1]+b[1])/2;
    const tenu={seule:!eq.elements.some(e=>e.ligne)&&Math.abs(eq.port.w-0.25)<1e-6, larg:!!l&&l.w===1&&a.every(e=>Math.abs(e.w-0.25)<1e-6)};
    if(l)Object.assign(tenu, {bord:h[1]<=ZONE.y1-0.5+1e-3&&h[1]>ZONE.y1-1, joint:a.some(e=>e.pts.some(q=>Math.hypot(q[0]-h[0], q[1]-h[1])<0.5)),
      port:Math.hypot(m.port.x-b[0], m.port.y-b[1])<1e-3&&m.port.w===1, ecart:cuivre(0.65, y).indexOf("GND")<0, masse:cuivre(0.75, y).indexOf("GND")>=0,
      pied:!a.some(e=>[e.pts[0], e.pts[e.pts.length-1]].some(q=>q[1]<ZONE.y1&&!m.elements.some(v=>v.type==="via"&&Math.hypot(v.x-q[0], v.y-q[1])<0.6)&&cuivreEn(x, noms[0], q[0], q[1]).indexOf("GND")>=0))});
    if(!Object.values(tenu).every(Boolean))faux.push([c.id, c.motif, !!(c.place||{}).deporte, Object.keys(tenu).filter(k=>!tenu[k])]);
  });
  verifie("ligne de 1 mm imposée, antenne en 0,25 mm : chacune sa largeur, la ligne sur la carte réelle seulement",
          lc.length>0&&lc.some(c=>c.place.deporte)&&!faux.length, lc.length+" candidats, "+lc.filter(c=>c.place.deporte).length+" déportés "+JSON.stringify(faux));
  /* LES EMPLACEMENTS DU RÉSEAU : R1 en série et C1 à la masse sur cette ligne ; C9 à côté d'elle, J1 et une puce n'en sont pas. */
  const dr=JSON.parse(avant), G=dr.nets.indexOf("GND"), rf=dr.nets.push("RF")-1, an=dr.nets.push("ANT")-1, lx=OX+21, comp=(ref, x, y, r, a, b)=>({ref:ref, x:x, y:y, r:r, m:0, pins:[{num:"1", x:-0.5, y:0, n:a}, {num:"2", x:0.5, y:0, n:b}], pads:[]});
  dr.composants=[comp("R1", lx, OY+24, 90, rf, an), comp("C1", lx+0.5, OY+21, 0, rf, G), comp("C9", lx+8, OY+21, 0, rf, G), comp("J1", lx, OY+22, 90, rf, an), comp("C2", lx+0.5, OY+26, 0, an, G)];
  window.poser(dr, "carte.xml"); rechReelleCapturer(); RECH.carte=rechCarteCapturer();
  const mr=rechMotifSeul(RECH.carte, rechCandidats(RECH.carte, fine)[0], fine), lieu=rechEmplacements(mr, RECH.carte), py=mr.port.y;
  verifie("emplacements du réseau : R1 en série, C1 et C2 à la masse, à leur distance du port ; ni le connecteur, ni ce qui est à côté", !!lieu&&
          lieu.places.map(p=>p.ref+p.pos[0]).join()==="C1p,R1s,C2p"&&lieu.places.every((p, i)=>Math.abs(p.d-(OY+[21, 24, 26][i]-py))<0.01)&&lieu.r0===50, JSON.stringify(lieu)+" port "+py);
  const z=rechLigneZ(1, 0.2, 1.49, 4.3), ms=rechLigneZ(2.9, 7.5, 1.49, 4.3);
  verifie("ligne de 1 mm entre ses masses, ligne de 2,9 mm sans masse à côté : 50 Ω à 10 % près", Math.abs(z.z0-50)<5&&Math.abs(ms.z0-50)<5&&z.eeff>2.4&&z.eeff<3.2, z.z0+" / "+ms.z0);
  window.poser(JSON.parse(avant), "carte.xml"); rechReelleCapturer();
  /* LA LIGNE RF TROUVÉE SUR LA CARTE, sans zone dessinée : droite, coupée par un composant en série, elle s'arrête sous la zone. */
  const da=JSON.parse(avant), ci=da.couches.indexOf(noms[0]), nr=da.nets.push("RF_IN")-1, na=da.nets.push("ANT")-1;
  da.pistes=[{c:ci, n:nr, w:1, p:[OX+30, OY+10, OX+30, OY+18]}, {c:ci, n:na, w:1, p:[OX+30, OY+19.4, OX+30, OY+27.5]}, {c:ci, n:da.nets.indexOf("SIG"), w:0.3, p:[OX+12, OY+5, OX+12, OY+27]}];
  window.poser(da, "carte.xml"); rechReelleCapturer();
  RECH.zone=Object.assign({}, ZONE); RECH.carte=rechCarteCapturer();
  const ar=RECH.carte.zone.arrivee;
  verifie("ligne RF trouvée sur la carte : sa largeur, son axe, jusqu'à son départ au-delà du composant en série", !!ar&&ar.w===1&&Math.abs((ar.x1+ar.x2)/2-30)<1e-6&&Math.abs(ar.y1-(10-0.7))<1e-6&&ar.y2===28&&ar.bout==="bas", JSON.stringify(ar));
  const sf=Object.assign({}, RECH.spec, {technos:["fente"], stricte:true}), lf=rechCandidats(RECH.carte, sf), large=lf[0]&&Object.assign({}, lf[0], {cotes:Object.assign({}, lf[0].cotes, {rac:2.9})}), mf=large&&rechMotifSeul(RECH.carte, large, sf), rf2=mf&&rechReelleDocument(mf, RECH.carte);
  verifie("fente raccordée, sur la carte réelle : la ligne de 1 mm dessous, le raccord au-dessus sans toucher la masse du bord, le port au départ de la ligne", !!mf&&Math.abs(mf.port.y-(OY+10))<1e-3&&mf.port.w===1&&
          cuivreEn(rf2.doc, noms[0], OX+30, OY+28.3).indexOf(RECH_NET_ANTENNE)>=0&&cuivreEn(rf2.doc, noms[0], OX+31.2, OY+28.35).indexOf(RECH_NET_ANTENNE)>=0&&!cuivreEn(rf2.doc, noms[0], OX+31.2, OY+28.1).length&&cuivreEn(rf2.doc, noms[0], OX+31.2, OY+27.9).indexOf("GND")>=0, JSON.stringify(mf&&mf.port));
  window.poser(JSON.parse(avant), "carte.xml");
}

console.log("3. La couche de référence et les refus");
window.poser(JSON.parse(avant), "carte.xml");
carteReelle({sansMasse2:true}); rechReelleCapturer(); recherche("ifa");
r=rechReelleDocument(rechMotifSeul(RECH.carte, cand, RECH.spec), RECH.carte);
verifie("couche 2 sans masse sous le port : la référence descend à la couche 3", r.reference===noms[2], r.reference);
carteReelle({sansMasse2:true, sansMasse3:true}); rechReelleCapturer(); recherche("ifa");
/* La masse coulée du dessus est maintenant le plus grand cuivre GND : aucune couche SOUS le dessus ne la porte. */
verifie("aucune masse sous le port : Error lisible",
        /aucune couche .* ne porte le net de masse « GND »/.test(leve(()=>rechReelleDocument(rechMotifSeul(RECH.carte, cand, RECH.spec), RECH.carte))));
carteReelle(); ANT.netMasse=-1; rechReelleCapturer(); recherche("ifa");
verifie("masse non désignée : Error lisible", /Aucun net de masse/.test(leve(()=>rechReelleDocument(motif, RECH.carte))));
carteReelle(); rechReelleCapturer(); recherche("ifa");
verifie("carte équivalente d'une autre carte : refus, et rechReellePossible le sait",
        /n'est pas celle de cette recherche/.test(leve(()=>rechReelleDocument(motif, Object.assign({}, RECH.carte, {origine:[0, 0]}))))&&
        (RECH.carte.origine=[0, 0], !rechReellePossible()));
verifie("motif sans éléments : refus", (recherche("ifa"), /ne se laisse pas extraire/.test(leve(()=>rechReelleDocument(null, RECH.carte)))));
{ /* un film collé au boîtier : sa langue de masse, dans la zone dégagée, se raccorde à la masse de la carte */
  const technos=RECH.spec.technos; RECH.spec.technos=["fpc"];
  carteReelle(); rechReelleCapturer();
  const cb=recherche("fpc-ruban"), mb=cb&&rechMotifSeul(RECH.carte, cb, RECH.spec);
  let rb=null; const refus=leve(()=>{ rb=rechReelleDocument(mb, RECH.carte); }), iG=rb?rb.doc.nets.indexOf("GND"):-1;
  verifie("FPC sur la carte réelle : référence en couche 2, la langue de masse passe sous le port",
          !!rb&&rb.reference===noms[1]&&rb.doc.pistes.some(p=>rb.doc.couches[p.c]===noms[1]&&p.n===iG&&mdlDansPoly(conContour({type:"rect", x1:Math.min(p.p[0], p.p[2])-p.w/2, y1:Math.min(p.p[1], p.p[3])-p.w/2,
            x2:Math.max(p.p[0], p.p[2])+p.w/2, y2:Math.max(p.p[1], p.p[3])+p.w/2}), rb.port.x, rb.port.y)), refus||JSON.stringify(rb&&[rb.reference, rb.port]));
  RECH.spec.technos=technos; carteReelle(); rechReelleCapturer(); recherche("ifa");
}
verifie("sans candidat : refus", /Aucun candidat/.test(leve(()=>rechReellePoser(null))));

console.log("4. Un fichier en pouces");
carteReelle({pouces:true});
verifie("carte en pouces chargée", V.unite==="in"&&Math.abs(V.bbox.x1-OX/25.4)<1e-9);
rechReelleCapturer();
const candP=recherche("ifa");
r=rechReelleDocument(rechMotifSeul(RECH.carte, candP, RECH.spec), RECH.carte);
const mm=rechReelleDocument.length&&rechMotifSeul(RECH.carte, candP, RECH.spec);
verifie("port en pouces = port du motif (mm) / 25,4", Math.abs(r.port.x*25.4-mm.port.x)<1e-6&&Math.abs(r.port.w*25.4-mm.port.w)<1e-6);
const bp=boiteDe(r.doc, r.net);
verifie("antenne dans la zone, en pouces", bp.x1*25.4>=ZONE.x1-1e-6&&bp.x2*25.4<=ZONE.x2+1e-6&&bp.y2*25.4<=ZONE.y2+1e-6, JSON.stringify(bp));
mdlCharger(r.doc, "essai");
verifie("zone découpée au bon endroit, en pouces", cuivreEn(r.doc, noms[1], mx/25.4, my/25.4).length===0&&cuivreEn(r.doc, noms[1], (OX+30)/25.4, (OY+10)/25.4)[0]==="GND");
const candF=recherche("brin");
if(candF){
  r=rechReelleDocument(rechMotifSeul(RECH.carte, candF, RECH.spec), RECH.carte);
  const fm=rechMotifSeul(RECH.carte, candF, RECH.spec).primitives[0], f=r.primitives[0];
  verifie("le fil est converti en pouces (sommets, rayon), ses cotes génératrices lâchées",
          Math.abs(f.pts[1][0]*25.4-fm.pts[1][0])<1e-3&&Math.abs(f.pts[1][2]*25.4-fm.pts[1][2])<1e-3&&Math.abs(f.r*25.4-fm.r)<1e-4&&!f.gen);
}else verifie("un brin candidat", false);

console.log("5. La pose");
carteReelle();
ANT.pieces=[{id:"p1", nom:"boîtier", source:"", position:[1, 2, 3], rotation:[0, 0, 90],
             corps:[{nom:"c", sommets:"AAAA", triangles:"AAAA", matiere:"ignore", boite:[0, 0, 0, 1, 1, 1]}]}];
ANT.carte3d={position:[0, 0, 1], rotation:[0, 0, 0]};
ANT.primitives=[{nom:"vis", type:"cylindre", r:1, a:[0, 0, 0], b:[0, 0, 5]}, {nom:"ancien motif", type:"fil", motif:true, r:1, pts:[]}];
V.sur.gap_er["x"]=3.3;
rechReelleCapturer();
const candB=recherche("brin");
/* Comme pendant la recherche : la carte équivalente est à l'écran, en conception (RECH_C : 42-recherche.js). */
CON.actif=true; CON.elements=[gRect(1, "GND", 0, 0, 1, 1)];
global.RECH_C={nous:conEtatDessin()};
verifie("pendant la recherche (conception, l'un de nos essais) : la capture tient", rechReelleCapturer()===false&&rechReellePossible());
const garde=Object.assign({}, RECH_REELLE);
RECH_C.nous=null;
verifie("en conception sur un dessin qui n'est pas un essai : la capture est oubliée", rechReelleCapturer()===false&&!rechReellePossible());
Object.assign(RECH_REELLE, garde);
r=rechReellePoser({cand:candB});
verifie("sorti de conception, la carte réelle est revenue", !CON.actif&&V.fichier==="carte.xml"&&V.modele.nets.indexOf("ANTENNE_RECH")>=0);
verifie("cuivre désigné : le net d'antenne, et la masse d'origine", ANT.nets.size===1&&ANT.nets.has(r.net)&&V.parNet[ANT.netMasse].nom==="GND");
verifie("couches du dessus et de référence cochées", r.couches.every(i=>ANT.couches.has(i)));
verifie("port posé, vertical, du dessus à la référence",
        ANT.ports.length===1&&ANT.port.pose&&ANT.port.excite&&ANT.port.dir==="z"&&ANT.port.de===noms[0]&&ANT.port.a===noms[1]&&ANT.port.w>0&&ANT.port.l>0);
verifie("bande comme rechPoser", ANT.bande.f1===RECH.spec.f1*0.75&&ANT.bande.f2===RECH.spec.f2*1.15&&ANT.bande.fcible===(RECH.spec.f1+RECH.spec.f2)/2);
verifie("pièces et carte 3D à leur place d'origine", ANT.pieces.length===1&&ANT.pieces[0].position[2]===3&&ANT.pieces[0].rotation[2]===90&&ANT.carte3d.position[2]===1);
verifie("objets d'« Autour » gardés, ancien motif jeté, fil de l'antenne ajouté",
        ANT.primitives.length===2&&ANT.primitives[0].nom==="vis"&&ANT.primitives[1].type==="fil"&&ANT.primitives[1].pts.length>1);
verifie("empilage saisi rendu", V.sur.gap_er["x"]===3.3);
const tenu=RECH_REELLE.doc;
verifie("relance sur la carte augmentée : l'original reste celui de la capture",
        rechReelleCapturer()===true&&RECH_REELLE.doc===tenu&&tenu.indexOf("ANTENNE_RECH")<0);
RECH_REELLE.doc=null;
verifie("carte augmentée sans original en mémoire : pas de capture", rechReelleCapturer()===false&&!rechReellePossible());
RECH_REELLE.doc=tenu;
const cuivre=antCuivreDuModele();
const blocHaut=cuivre.blocs.find(b=>b.couche===noms[0]);
verifie("le cuivre qui part au solveur : la pastille de l'antenne sur le dessus, la masse marquée",
        !!blocHaut&&blocHaut.polys.some(p=>!p.m)&&cuivre.blocs.some(b=>b.polys.some(p=>p.m)));
verifie("document du solveur dans l'unité du fichier, un port posé", antDocument().unite==="mm"&&antDocument().ports[0].pose===true);

/* Changer l'empilage après un chiffrage ou une recherche : c'est la carte du client qu'on change. */
V.sur.gap_er={x:9};
verifie("la carte du client revient à la place de l'antenne posée : sans son net, saisies et pièces de la capture",
        rechReelleRevenir()===true&&!CON.actif&&V.modele.nets.indexOf("ANTENNE_RECH")<0&&V.sur.gap_er["x"]===3.3&&
        ANT.pieces.length===1&&ANT.primitives.length===1&&V.parNet[ANT.netMasse].nom==="GND");
verifie("déjà à l'écran : rien à remettre, une saisie n'est pas défaite", rechReelleRevenir()===false);

console.log("Une zone dessinée point par point : en équerre, une piste passe dans son creux");
{ carteReelle(); rechReelleCapturer();
  const pts=[[5, 40], [55, 40], [55, 36], [35, 36], [35, 20], [5, 20]].map(p=>[p[0]+OX, p[1]+OY]);
  V.modele.pistes.push({c:0, n:V.modele.nets.indexOf("SIG"), w:0.3, p:[OX+45, OY+22, OX+45, OY+33]});      // dans la boîte, hors du contour
  rechReelleCapturer();
  RECH.zone={x1:OX+5, y1:OY+20, x2:OX+55, y2:OY+40, h:0, pts:pts};
  RECH.carte=rechCarteCapturer();
  const c=rechCandidats(RECH.carte, RECH.spec).find(x=>x.motif==="mifa");
  const rr=rechReelleDocument(rechMotifSeul(RECH.carte, c, RECH.spec), RECH.carte);
  mdlCharger(rr.doc, "essai");
  const vide=(x, y)=>noms.every(n=>cuivreEn(rr.doc, n, OX+x, OY+y).indexOf("GND")<0);
  verifie("cuivre ôté dans le contour, gardé dans son creux", vide(30, 39.9)&&vide(50, 38)&&cuivreEn(rr.doc, noms[0], OX+50, OY+28).indexOf("GND")>=0&&
          cuivreEn(rr.doc, noms[1], OX+50, OY+28).indexOf("GND")>=0);
  verifie("la piste du creux est intacte", rr.doc.pistes.some(p=>p.p.join()===[OX+45, OY+22, OX+45, OY+33].join()));
}

console.log("\n"+ok+" vérification(s) passée(s), "+ko.length+" ratée(s).");
if(ko.length){ console.log("RATÉES : "+ko.join(" ; ")); process.exit(1); }
