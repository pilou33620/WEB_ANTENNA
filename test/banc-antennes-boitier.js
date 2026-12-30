/* =============================================================================
   Banc d'essai des antennes portées par le boîtier (js/44-antennes-boitier.js) :
   film souple « fpc » et métallisation « lds ».

     node test/banc-antennes-boitier.js

   Il charge les vrais gabarits, le vrai 33-pieces.js (maillages, placement) et
   le vrai 41-candidats.js. Ce que 41 n'expose pas (encore) — RECH_MOTIFS_PLUS,
   rechPoserBase, rechPoserPort — est doublé ici ; rechCollision est TOUJOURS
   doublé le temps d'un essai, pour ne dépendre que du contrat. Il n'ouvre pas
   de navigateur : que le serveur ACCEPTE la pose n'est pas de son ressort.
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
global.mdlEsc=s=>String(s);
global.mdlDansPoly=()=>false;
global.hint=function(){};
global.mdlCharger=function(m){ V.modele=m; V.couches=m.empilage.map((e, i)=>({nom:e.nom, i:i, cuivre:e.type!=="DIELECTRIC"})); };
global.pnlTout=function(){}; global.fit=function(){}; global.dessiner=function(){}; global.antMaj=function(){};
global.ANT_CORPS={}; global.ANT_LIER={};

function charger(nom){
  const src=fs.readFileSync(path.join(JS, nom), "utf8")
    .replace(/^"use strict";/, "")
    .replace(/^(const|let) /gm, "var ");
  (0, eval)(src);
}
charger("25-polygones.js");
charger("10-etat.js");
global.CON={unite:"mm"};
charger("23-panneau-conception.js");
charger("20-conception.js");
charger("22-antennes.js");
charger("33-pieces.js");
global.RECH={spec:{technos:["fpc", "lds"], f1:2.4e9, f2:2.4835e9, essais:20, finalistes:5, cms:{L:3.2, W:1.6, H:1.1, er:20}},
             zone:null, carte:null, etat:null};
charger("41-candidats.js");
/* Les doublures de ce que l'agent 2 doit exposer, conformes au contrat. */
const DOUBLE=typeof rechPoserBase!=="function";
if(typeof RECH_MOTIFS_PLUS==="undefined")global.RECH_MOTIFS_PLUS=[];
if(DOUBLE){
  global.rechPoserBase=function(carte, spec){
    conEntrer();
    CON.pile=rechClone(carte.pile); CON.elements=[]; CON.carte.L=carte.L; CON.carte.W=carte.W;
    conRoleSeconde("gnd");
    const cu=conCuivres(), z=carte.zone;
    CON.elements.push(gRect(cu[1].e.uid, "GND", 0, 0, carte.L, carte.W));
    CON.elements.push(gRect(cu[1].e.uid, "", z.x1, z.y1, z.x2, z.y2, true));
    ANT.primitives=[];
  };
  global.rechPoserPort=function(port){ conPoser(port, null, null, []); };
}
charger("44-antennes-boitier.js");
console.log(DOUBLE?"(rechPoserBase / rechPoserPort : DOUBLURES du banc)":"(rechPoserBase / rechPoserPort : ceux de 41-candidats.js)");

const SPEC=RECH.spec;
const ZONES={haut:{x1:5, y1:28, x2:55, y2:40}, bas:{x1:5, y1:0, x2:55, y2:12},
             gauche:{x1:0, y1:4, x2:12, y2:36}, droite:{x1:48, y1:4, x2:60, y2:36}};
/* Une carte de conception 60 × 40 mm, FR-4 deux couches ; `pieces` déjà dans son repère. */
function carteAvec(zone, pieces){
  CON.actif=true; CON.pile=conPileDefaut(); CON.carte={L:60, W:40};
  ANT.pieces=[]; RECH.zone=zone;
  const c=rechCarteCapturer();
  CON.actif=false;
  c.pieces=pieces||[];
  return c;
}
const ZC=rechbHautPile(conPileDefaut());
/* Un couvercle : une plaque de x1..x2 × y1..y2, dont la face du dessous est à `h` mm de la carte. */
function plaque(nom, x1, y1, x2, y2, h, matiere){
  const m=antMaillageBoite(x1, y1, ZC+h, x2, y2, ZC+h+2);
  return antPieceNeuve(nom, "banc", [antCorpsNeuf(nom, m.pos, m.idx, matiere||"abs")]);
}
const dans=(e, z, tol)=>e.x1>=z.x1-tol&&e.y1>=z.y1-tol&&e.x2<=z.x2+tol&&e.y2<=z.y2+tol;
const boiteXY=o=>({x1:o.a[0], y1:o.a[1], x2:o.b[0], y2:o.b[1]});
const touche=(p, q)=>[0, 1, 2].every(k=>p.a[k]<=q.b[k]+1e-6&&q.a[k]<=p.b[k]+1e-6);
const FPC=RECH_MOTIFS_PLUS.find(m=>m.techno==="fpc"), LDS=RECH_MOTIFS_PLUS.find(m=>m.techno==="lds");

console.log("1. Le crochet");
verifie("« fpc » et « lds » inscrits dans RECH_MOTIFS_PLUS, avec candidats / poser / accorder",
        [FPC, LDS].every(m=>m&&["candidats", "poser", "accorder"].every(k=>typeof m[k]==="function")));

console.log("2. Le film souple (FPC) : candidats et tracé, sur les quatre bords");
for(const b of Object.keys(ZONES)){
  const c=carteAvec(Object.assign({h:5}, ZONES[b]));
  const l=FPC.candidats(c, SPEC);
  verifie(b+" : des candidats, sans id, techno « fpc », cote d'accord Ld, note avec la limite du modèle",
          l.length>=5&&l.every(x=>x.techno==="fpc"&&x.id==null&&x.accord==="Ld"&&x.cotes.Ld>0&&/modèle : /.test(x.note)&&x.nom), l.raison);
  verifie(b+" : les variations — replis, largeur, place du contact, F inversé, développé",
          new Set(l.map(x=>x.cotes.n)).size>=3&&new Set(l.map(x=>x.cotes.w)).size>=2&&new Set(l.map(x=>x.place.pos)).size===3&&
          l.some(x=>x.cotes.d>0)&&new Set(l.map(x=>x.cotes.Ld)).size>=2);
  let tout=true, detail="";
  for(const x of l){
    const t=rechBoitierTracer(c, x, SPEC), w=x.cotes.w, H=x.cotes.H;
    const rubans=t.primitives.filter(o=>/^ruban/.test(o.nom)), contacts=t.primitives.filter(o=>/^contact/.test(o.nom));
    /* Tout est connexe à partir du contact d'alimentation : le ruban TOUCHE le contact. */
    const vus=new Set([contacts[0]]); let grandi=true;
    while(grandi){ grandi=false; for(const o of t.primitives)if(!vus.has(o)&&[...vus].some(q=>touche(o, q))){ vus.add(o); grandi=true; } }
    const axe=rubans.filter(o=>!(x.cotes.d>0&&o===rubans[rubans.length-1]))
      .reduce((s, o)=>s+Math.max(o.b[0]-o.a[0], o.b[1]-o.a[1])-w, 0)+H;
    const pastille=t.elements.find(e=>e.net==="ANTENNE"), pb=conBoite(pastille);
    const bon=t.primitives.every(o=>o.type==="boite"&&o.materiau==="metal"&&o.motif&&dans(boiteXY(o), c.zone, 1e-6)&&o.b[2]<=c.zone.h+1e-9)&&
      rubans.every(o=>o.a[2]===H&&o.b[2]===H)&&contacts.every(o=>o.a[2]===0&&o.b[2]===H)&&
      contacts.length===(x.cotes.d>0?2:1)&&vus.size===t.primitives.length&&Math.abs(axe-x.cotes.Ld)<0.02&&
      t.pied===0&&dans(pb, c.zone, 1e-6)&&dans(boiteXY(contacts[0]), pb, 1e-6)&&pastille.cu==="haut"&&
      t.port.x>pb.x1&&t.port.x<pb.x2&&t.port.y>pb.y1&&t.port.y<pb.y2&&
      t.elements.some(e=>e.type==="piste"&&e.net==="GND"&&e.cu==="bas")&&
      (!(x.cotes.d>0)||t.elements.some(e=>e.type==="via"&&e.net==="GND"))&&
      t.points.length>5&&t.points.every(p=>p[2]>0&&p[2]<H&&p[0]>=c.zone.x1&&p[0]<=c.zone.x2&&p[1]>=c.zone.y1&&p[1]<=c.zone.y2);
    if(!bon){ tout=false; detail=JSON.stringify(x.cotes)+" "+x.place.pos+" axe="+axe+" connexes="+vus.size+"/"+t.primitives.length; break; }
  }
  verifie(b+" : boîtes métal dans le volume de la zone, ruban plat à H, contact de 0 à H sur la pastille, tout connexe, développé = Ld",
          tout, detail);
}
const plate=FPC.candidats(carteAvec(Object.assign({h:0}, ZONES.haut)), SPEC);
verifie("zone sans hauteur : aucun candidat, et la raison", plate.length===0&&/hauteur/.test(plate.raison||""), plate.raison);
const etroite=FPC.candidats(carteAvec({x1:25, y1:37.5, x2:35, y2:40, h:5}), SPEC);
verifie("zone trop petite : aucun candidat, et la raison", etroite.length===0&&!!etroite.raison, etroite.raison);

console.log("3. La métallisation (LDS) : la face intérieure du boîtier");
const zH=Object.assign({h:6}, ZONES.haut);
const nue=LDS.candidats(carteAvec(zH), SPEC);
verifie("sans pièce : aucun candidat, et la raison", nue.length===0&&/aucune pièce/.test(nue.raison||""), nue.raison);
const cL=carteAvec(zH, [plaque("Couvercle", -2, -2, 62, 42, 4)]);
/* [brins, H mm, profondeur mm, creux simulé MHz, développé mm], ruban de 1 mm */
verifie("film souple : douze creux simulés, à 6 % près", [[1,6,10,2760,29.06], [1,3,10,2661,29.06], [2,6,10,3085,29.06], [2,10,10,3023,29.06], [3,6,12,3201,29.06], [2,8,20,1195,82.03], [1,3,8,5552,12.95],
        [1,8,20,886,82.03], [1,5,10,2264,32.31], [2,6,12,2546,37.33], [1,6,10,2379,32.71], [1,4,8,5500,13.44]]
        .every(([n, H, p, creux, Ld])=>Math.abs(rechbDeveloppe("fpc", 299792.458/(4*creux), H, n, 1, p)/Ld-1)<0.06));
const lds=LDS.candidats(cL, SPEC);
verifie("couvercle à 4 mm : des candidats, plan À 4 mm (et non à la hauteur de la zone), pièce nommée dans la note",
        lds.length>=5&&lds.every(x=>x.techno==="lds"&&Math.abs(x.cotes.H-4)<1e-3&&/« Couvercle »/.test(x.note)&&/modèle : /.test(x.note)), lds.raison);
verifie("  le développé LDS est plus court que le FPC (plastique voisin)",
        lds.length&&lds[0].cotes.Ld<FPC.candidats(carteAvec(zH), SPEC)[0].cotes.Ld);
const haute=LDS.candidats(carteAvec(Object.assign({}, zH, {h:3}), [plaque("Couvercle", -2, -2, 62, 42, 4)]), SPEC);
verifie("face plus haute que la zone : aucun candidat, et la raison", haute.length===0&&/au-dessus de la zone/.test(haute.raison||""), haute.raison);
const demi=LDS.candidats(carteAvec(zH, [plaque("Demi", -2, -2, 30, 42, 4)]), SPEC);
verifie("pièce qui ne couvre que la moitié de la zone : aucun candidat, et la raison", demi.length===0&&/toute la zone/.test(demi.raison||""), demi.raison);
const metal=LDS.candidats(carteAvec(zH, [plaque("Capot", -2, -2, 62, 42, 4, "metal")]), SPEC);
verifie("pièce en métal au-dessus : aucun candidat, et la raison", metal.length===0&&/métal/.test(metal.raison||""), metal.raison);
/* Pièce déplacée et tournée d'un demi-tour autour de z : la face reste à 4 + 1 mm. */
const tournee=plaque("Couvercle", -2, -2, 62, 42, 4); tournee.position=[0, 0, 1]; tournee.rotation=[0, 0, 180];
const lt=LDS.candidats(carteAvec(zH, [tournee]), SPEC);
verifie("pièce déplacée de 1 mm en z et tournée : plan à 5 mm", lt.length>0&&Math.abs(lt[0].cotes.H-5)<1e-3, lt.raison);
/* Deux marches : la face la plus basse au-dessus de la zone fait foi, et la note dit qu'elle n'est pas plane. */
const marches=LDS.candidats(carteAvec(zH, [plaque("Bas", -2, -2, 30, 42, 3), plaque("Haut", 30, -2, 62, 42, 5)]), SPEC);
verifie("face en marches : plan au point bas (3 mm), et la note dit « non plane »",
        marches.length>0&&Math.abs(marches[0].cotes.H-3)<1e-3&&/non plane/.test(marches[0].note), marches.raison);

console.log("4. Les collisions (rechCollision doublé)");
const vraie=typeof rechCollision==="function"?rechCollision:undefined;
let recus=0;
global.rechCollision=function(carte, pts){ recus+=pts.length; return pts.some(p=>p[2]>3.5)?{piece:"Pile", corps:"godet"}:null; };
const coupe=FPC.candidats(carteAvec(Object.assign({h:5}, ZONES.haut)), SPEC);
verifie("antenne dans une pièce : candidats rejetés, la pièce est nommée dans la raison",
        coupe.length===0&&recus>0&&/« Pile »/.test(coupe.raison||""), coupe.raison);
verifie("  plus bas, hors de la pièce : candidats gardés", FPC.candidats(carteAvec(Object.assign({h:3}, ZONES.haut)), SPEC).length>0);
if(vraie)global.rechCollision=vraie; else delete global.rechCollision;
if(vraie){
  /* Zone de 6 mm sous un couvercle dont la face est à 5 mm : le film s'y colle ; mis de force à 6 mm, il est DANS la paroi. */
  const c6=carteAvec(Object.assign({h:6}, ZONES.haut), [plaque("Couvercle", -2, -2, 62, 42, 5)]), colle=FPC.candidats(c6, SPEC);
  verifie("FPC sous un couvercle plus bas que la zone : collé dessous, au lieu de le traverser", colle.length>=5&&colle.every(x=>x.cotes.H===5), colle.raison);
  let coupe6=""; const force=rechClone(colle[0]); force.cotes.H=6; CON.actif=false;
  try{ rechPoserBase(c6, SPEC); FPC.poser(c6, force, SPEC); }catch(e){ coupe6=e.message; }
  verifie("vrai rechCollision : film mis à 6 mm dans la paroi (face à 5 mm) rejeté", /coupe la pièce « Couvercle »/.test(coupe6), coupe6);
  const dessous=LDS.candidats(carteAvec(Object.assign({h:6}, ZONES.haut), [plaque("Couvercle", -2, -2, 62, 42, 5)]), SPEC);
  verifie("vrai rechCollision : la métallisation SUR la face n'est pas une collision", dessous.length>0, dessous.raison);
}

console.log("5. Le réaccord");
const c5=carteAvec(Object.assign({h:5}, ZONES.haut)), x5=FPC.candidats(c5, SPEC)[0];
const r5=FPC.accorder(x5, 1.1, c5, SPEC);
verifie("k = 1,1 : développé × 1,1, le reste inchangé, la note le dit, l'original intact",
        r5&&Math.abs(r5.cotes.Ld-x5.cotes.Ld*1.1)<0.002&&r5.cotes.n===x5.cotes.n&&/réaccordé/.test(r5.note)&&!/réaccordé/.test(x5.note));
verifie("k = 5 : ne tient plus, null", FPC.accorder(x5, 5, c5, SPEC)===null);
verifie("k nul ou infini : null", FPC.accorder(x5, 0, c5, SPEC)===null&&FPC.accorder(x5, Infinity, c5, SPEC)===null);

console.log("6. La pose");
for(const m of [FPC, LDS]){
  const c=m===LDS?cL:carteAvec(Object.assign({h:5}, ZONES.droite));
  const l=m.candidats(c, SPEC), x=l.find(q=>q.cotes.d>0)||l[0];
  CON.actif=false;
  let err="";
  /* Par rechPoser quand 41 connaît le crochet ; sinon ses gestes, à la main. */
  try{ if(DOUBLE){ rechPoserBase(c, SPEC); m.poser(c, x, SPEC); conAppliquer(true); }else rechPoser(c, x, SPEC); }catch(e){ err=e.stack; }
  const cu=conCuivres(), prim=ANT.primitives.filter(o=>o.motif);
  const pastille=CON.elements.find(e=>e.net==="ANTENNE");
  verifie(m.techno+" : pastille sur le cuivre du dessus, langue de masse en piste sur le second, port vertical posé dessous",
          !err&&pastille&&pastille.cu===cu[0].e.uid&&CON.elements.some(e=>e.type==="piste"&&e.net==="GND"&&e.cu===cu[1].e.uid)&&
          ANT.port.pose&&ANT.port.dir==="z"&&ANT.port.de===cu[0].e.nom&&ANT.port.a===cu[1].e.nom&&
          Math.abs(ANT.port.x-(pastille.x1+pastille.x2)/2)<1e-3&&Math.abs(ANT.port.y-(pastille.y1+pastille.y2)/2)<1e-3, err);
  verifie(m.techno+" : ruban et contacts dans ANT.primitives, le contact part de la face du dessus ("+ZC+" mm) et finit au ruban",
          prim.length>=3&&prim.filter(o=>/^contact/.test(o.nom)).every(o=>o.a[2]===ZC&&Math.abs(o.b[2]-ZC-x.cotes.H)<1e-3)&&
          prim.filter(o=>/^ruban/.test(o.nom)).every(o=>o.a[2]===o.b[2]&&Math.abs(o.a[2]-ZC-x.cotes.H)<1e-3), JSON.stringify(prim.map(o=>[o.a[2], o.b[2]])));
  if(V.modele)verifie(m.techno+" : le document porte la pastille (plan) et la langue (piste)", V.modele.plans.length>=2&&V.modele.pistes.length>=1);
}
let refus="";
try{ FPC.poser(c5, Object.assign({}, x5, {cotes:Object.assign({}, x5.cotes, {Ld:400})}), SPEC); }catch(e){ refus=e.message; }
verifie("poser un candidat qui déborde lève une Error lisible", /le long du bord/.test(refus), refus);

console.log("\n"+ok+" ok, "+ko.length+" RATE"+(ko.length?" : "+ko.join(" | "):""));
process.exit(ko.length?1:0);
