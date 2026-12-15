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
/* Doublure de l'état partagé d'A (40-cahier.js), conforme au contrat. */
global.RECH={spec:{s11_db:-10, rendement_db:-3, dir_max_dbi:null, gain_min_dbi:null, technos:["pcb", "fil", "cms"],
                   protocole:"ble", f1:2.4e9, f2:2.4835e9, essais:20, finalistes:5, cms:{L:3.2, W:1.6, H:1.1, er:20}},
             zone:null, carte:null, etat:null};
charger("41-candidats.js");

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
  verifie("  h recopié, hb à zéro par défaut", c.zone.h===20&&c.zone.hb===0);
}
verifie("pile au format CON.pile, deux cuivres", carteAvec(ZONES.haut).pile.filter(e=>e.k==="cu").length===2);
verifie("zone sans h : zone plane", carteAvec(ZONES.haut).zone.h===0);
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
LT.gap=[{t:1.5, er:4.3, df:0.02, erSrc:""}];
let refusPile="";
try{ rechCarteCapturer(); }catch(e){ refusPile=e.message; }
verifie("empilage muet refusé, avec la raison", /Empilage incomplet/.test(refusPile), refusPile);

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

console.log("3. Le cahier des charges borne la liste");
const cH=carteAvec(Object.assign({h:20}, ZONES.haut));
verifie("essais = 4 : quatre candidats au plus", rechCandidats(cH, spec({essais:4})).length===4);
verifie("technos = pcb seul : rien d'autre", rechCandidats(cH, spec({technos:["pcb"]})).every(x=>x.techno==="pcb"));
verifie("technos = fil seul : brin et hélice",
        (l=>l.length>0&&l.every(x=>x.techno==="fil")&&l.some(x=>x.motif==="helice")&&l.some(x=>x.motif==="brin"))
        (rechCandidats(cH, spec({technos:["fil"]}))));
verifie("plusieurs jeux de cotes par motif",
        (l=>["ifa", "mifa"].every(m=>l.filter(x=>x.motif===m).length>=3))(rechCandidats(cH, spec({technos:["pcb"]}))));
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

console.log("5. Le réaccord");
RECH.carte=cH;
const lH=rechCandidats(cH, SPEC);
for(const m of ["ifa", "mifa", "brin", "helice", "cms"]){
  const x=lH.find(y=>y.motif===m&&!(y.cotes.incl>0));
  if(!x){ verifie(m+" présent pour le réaccord", false); continue; }
  const r=rechAccorder(x, 2.5e9, 2.44e9);
  const autres=r?Object.keys(x.cotes).filter(k=>k!==x.accord&&x.cotes[k]!==r.cotes[k]):["null"];
  verifie(m+" : seule la cote « "+x.accord+" » change, × f0/f_cible",
          !!r&&r.id===x.id+"r"&&!autres.length&&Math.abs(r.cotes[x.accord]/x.cotes[x.accord]-2.5/2.44)<0.02&&x.id.slice(-1)!=="r",
          autres.join(","));
}
const ifa=lH.find(y=>y.motif==="ifa");
verifie("réaccord qui sort de la zone en plan : null", rechAccorder(ifa, 6e9, 2.44e9)===null);
verifie("réaccord sans mesure : null", rechAccorder(ifa, 0, 2.44e9)===null&&rechAccorder(ifa, NaN, 2.44e9)===null);
const c12=carteAvec(Object.assign({h:12}, ZONES.haut));
const incline=rechCandidats(c12, spec({technos:["fil"]})).find(x=>x.motif==="brin"&&x.cotes.incl>0);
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
            Math.abs(ANT.bande.f1-2.4e9*0.85)<1&&Math.abs(ANT.bande.f2-2.4835e9*1.15)<1&&
            Math.abs(ANT.bande.fcible-2.44175e9)<1&&CON.fcible===ANT.bande.fcible&&ANT.nf2ff.actif===false&&
            CON.decoupesOrphelines===0&&CON.decoupesRatees===0&&
            doc.plans.some(p=>p.g[0].t.length>0));
    const fils=ANT.primitives.filter(o=>o.motif&&o.type==="fil"), blocs=ANT.primitives.filter(o=>o.motif&&o.type==="boite");
    if(x.techno==="fil")
      verifie(b+" / "+m+" : un fil, soudé au port, dans le volume",
              fils.length===1&&Math.abs(fils[0].pts[0][0]-ANT.port.x)<1e-3&&Math.abs(fils[0].pts[0][1]-ANT.port.y)<1e-3&&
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
let refusPose="";
try{ rechPoser(cM, Object.assign({}, mono, {cotes:Object.assign({}, mono.cotes, {Lm:200})}), SPEC); }catch(e){ refusPose=e.message; }
verifie("poser un candidat qui déborde lève une Error lisible", /profondeur/.test(refusPose), refusPose);

console.log("\n"+ok+" ok, "+ko.length+" RATE"+(ko.length?" : "+ko.join(" | "):""));
process.exit(ko.length?1:0);
