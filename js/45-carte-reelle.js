"use strict";
/* =============================================================================
   Antenne openEMS — 45-carte-reelle.js
   La recherche automatique d'antenne, dernière étape : LA VÉRIFICATION SUR LA
   CARTE RÉELLE. La recherche travaille sur une carte équivalente (41) ; le
   motif retenu est ici injecté dans le document IPC-2581 d'origine, qui
   revient à l'écran comme une carte importée, prête à être resimulée une fois.

   CE QUI REND LA CHOSE POSSIBLE : `conModele` (20-conception.js) fabrique un
   document au format du lecteur IPC-2581. Une carte importée est donc un
   document de même forme, et y ajouter du cuivre, c'est y pousser des `plans`,
   des `pistes` et des `percages` sous un net nouveau — rien d'autre.

   « UN DESSIN ET UNE CARTE RÉELLE NE COHABITENT PAS » reste vrai : on ne
   dessine pas SUR la carte importée. On SORT de conception, et c'est un
   document augmenté — une carte comme une autre — qui passe par `poser`.

   CE QUI EST FAIT AU DOCUMENT, dans l'unité du fichier (le motif, lui, est en
   millimètres) :
   - chaque découpe du motif (élément `trou`) est ôtée de TOUTES les couches
     de cuivre, et la zone entière de la couche du dessus ;
   - le cuivre du motif entre sous le net « ANTENNE_RECH » : dessus → couche
     extérieure du dessus, dessous → la couche de référence ;
   - la couche de référence est le premier cuivre SOUS le dessus qui porte du
     net de masse à l'aplomb du port. Le port va du dessus à elle.

   shortcut: une piste qui entre dans la zone perd ses SEGMENTS entiers (pas
   coupés au bord), un arc, une pastille ou un perçage qui la touche part en
   entier ; à affiner le jour où une carte réelle route serré contre la zone.
   shortcut: seuls le net d'antenne et LE net de masse partent au solveur ;
   les autres nets de la carte restent affichés mais ne sont pas simulés.

   NON VÉRIFIÉ ICI : que la masse réelle soit continue autour de la zone (une
   masse en îlots ne se comporte pas comme le rectangle plein de la carte
   équivalente — c'est justement ce que cette simulation dira).
   ============================================================================= */

const RECH_NET_ANTENNE="ANTENNE_RECH";
const RECH_REELLE_JEU=0.3;      // mm d'isolement entre le pied d'alimentation et le cuivre existant, hors zone
/* La carte capturée. `doc` est une CHAÎNE : mdlCharger écrit dans le document
   qu'on lui donne, une chaîne ne se laisse pas abîmer. En mémoire seulement —
   un rechargement de la page la perd, et rechReellePossible() le dit. */
const RECH_REELLE={doc:null, nom:"", unites:"", bbox:null, netMasse:-1, couches:[], sur:null,
                   pieces:[], carte3d:null, primitives:[], revetements:{},
                   /* Les fentes ôtées à la dernière pose, pour l'envoi au PCB (49-transfert.js) :
                      {modele, trous (unité du fichier), couches}. */
                   fentes:null};

function rechReelleClone(o){ return JSON.parse(JSON.stringify(o)); }
function rechReelleKmm(doc){
  return /INCH/i.test(doc.unites||"")?25.4:/MICRON/i.test(doc.unites||"")?1e-3:1;
}

/* À appeler tant que la carte importée est à l'écran. En conception, rien —
   sauf oublier une capture qui n'a plus cours : le dessin à l'écran n'est pas
   l'un des essais de la recherche, c'est donc d'une carte dessinée qu'on part. */
function rechReelleCapturer(){
  if(CON.actif){
    if(typeof RECH_C!=="undefined"&&typeof conEtatDessin==="function"&&
       (RECH_C.nous==null||RECH_C.nous!==conEtatDessin()))RECH_REELLE.doc=null;
    return false;
  }
  if(!V.modele||!V.bbox){ RECH_REELLE.doc=null; return false; }
  /* L'écran montre une carte DÉJÀ augmentée (une vérification précédente) : ce n'est pas un
     original. On garde celui qu'on tient si c'est le sien, sinon on n'en a pas — son cuivre
     ôté de la zone ne se retrouve pas. */
  if((V.modele.nets||[]).indexOf(RECH_NET_ANTENNE)>=0){
    if(!RECH_REELLE.doc||RECH_REELLE.nom!==V.fichier)RECH_REELLE.doc=null;
    return !!RECH_REELLE.doc;
  }
  /* `_b` : la boîte que mdlBoitePlan range sur chaque plan — périmée dès qu'on le découpe. */
  RECH_REELLE.doc=JSON.stringify(V.modele, (cle, v)=>cle==="_b"?undefined:v);
  RECH_REELLE.nom=V.fichier;
  RECH_REELLE.unites=V.modele.unites||"";
  RECH_REELLE.bbox=Object.assign({}, V.bbox);
  RECH_REELLE.netMasse=ANT.netMasse;
  RECH_REELLE.couches=Array.from(ANT.couches);
  RECH_REELLE.sur=rechReelleClone(V.sur);
  RECH_REELLE.pieces=rechReelleClone(ANT.pieces||[]);
  RECH_REELLE.carte3d=rechReelleClone(ANT.carte3d);
  RECH_REELLE.primitives=rechReelleClone((ANT.primitives||[]).filter(o=>!o.motif));
  RECH_REELLE.revetements=rechReelleClone(ANT.revetements||{});
  return true;
}

/* LA CARTE DU CLIENT REVIENT À L'ÉCRAN, telle qu'à la capture, quand ce qui s'y trouve est à nous : un
   essai posé (après un chiffrage ou une recherche) ou la carte réelle avec l'antenne. Sans cela, une
   épaisseur, un boîtier ou une zone changés après un chiffrage portaient sur l'essai affiché, et le
   calcul suivant gardait les anciennes valeurs. → true si elle est revenue. */
function rechReelleRevenir(){
  if(!RECH_REELLE.doc||RECH_C.enCours)return false;
  const essai=CON.actif?RECH_C.nous!=null&&RECH_C.nous===conEtatDessin()
                       :!!V.modele&&(V.modele.nets||[]).indexOf(RECH_NET_ANTENNE)>=0;
  if(!essai)return false;
  window.poser(JSON.parse(RECH_REELLE.doc), RECH_REELLE.nom);
  V.sur=rechReelleClone(RECH_REELLE.sur);
  ltPreparer();
  ANT.netMasse=RECH_REELLE.netMasse;
  ANT.couches=new Set(RECH_REELLE.couches);
  ANT.revetements=rechReelleClone(RECH_REELLE.revetements);
  ANT.primitives=rechReelleClone(RECH_REELLE.primitives);
  if(typeof antPiecesRelire==="function"){
    ANT.pieces=antPiecesRelire(rechReelleClone(RECH_REELLE.pieces));
    ANT.carte3d=rechReelleClone(RECH_REELLE.carte3d);
  }
  if(typeof antMaj==="function")antMaj(true);
  try{ RECH_C.revenue=rechEmpreinte(rechCarteCapturer()); }catch(_){ RECH_C.revenue=null; }
  return true;
}

/* La carte capturée est-elle celle dont RECH.carte est l'équivalente ? */
function rechReelleMeme(carte){
  const b=RECH_REELLE.bbox, k=rechReelleKmm({unites:RECH_REELLE.unites});
  if(!carte||!b)return false;
  const o=carte.origine||[0, 0], pres=(a, c)=>Math.abs(a-c)<1e-3;
  return pres(o[0], b.x1*k)&&pres(o[1], b.y1*k)&&pres(carte.L, (b.x2-b.x1)*k)&&pres(carte.W, (b.y2-b.y1)*k);
}

function rechReellePossible(){
  if(!RECH_REELLE.doc)return false;
  return typeof RECH==="undefined"||!RECH.carte||rechReelleMeme(RECH.carte);
}

/* ==========================================================================
   La découpe du cuivre existant
   ========================================================================== */
function rechReelleBoite(plat){
  const b={x1:Infinity, y1:Infinity, x2:-Infinity, y2:-Infinity};
  for(let i=0; i+1<plat.length; i+=2){
    b.x1=Math.min(b.x1, plat[i]); b.x2=Math.max(b.x2, plat[i]);
    b.y1=Math.min(b.y1, plat[i+1]); b.y2=Math.max(b.y2, plat[i+1]);
  }
  return b;
}
function rechReelleDisjoint(a, b){ return a.x2<=b.x1||a.x1>=b.x2||a.y2<=b.y1||a.y1>=b.y2; }

/* Ôte `forme` (contour plat) du cuivre du document, sur les couches de
   `couches` (Set d'index). Les versements reçoivent un trou coupé à leur bord
   — le geste de conDecoupesPour —, un versement entièrement dedans disparaît. */
function rechReelleOter(doc, forme, couches){
  const B=rechReelleBoite(forme), touches=new Set();
  const droite=Math.abs(polyAire(forme))>=(B.x2-B.x1)*(B.y2-B.y1)*(1-1e-6);       // un rectangle : sa boîte suffit
  const loin=function(b){
    if(rechReelleDisjoint(b, B))return true;
    if(droite)return false;
    const k=polyIntersection([b.x1, b.y1, b.x2, b.y1, b.x2, b.y2, b.x1, b.y2], forme);
    return !!k&&!k.length;
  };
  doc.plans=doc.plans.filter(function(g){
    if(!couches.has(g.c))return true;
    g.g=(g.g||[]).filter(function(ct){
      if(!ct.o||ct.o.length<6||rechReelleDisjoint(rechReelleBoite(ct.o), B))return true;
      const m=polyIntersection(ct.o, forme);
      if(m===null)throw new Error("Découpe de la zone d'antenne dans le cuivre de « "+doc.couches[g.c]+
                                  " » non calculable : la carte réelle ne peut pas être préparée.");
      if(!m.length)return true;
      touches.add(g.n);
      const aire=p=>Math.abs(polyAire(p));
      if(m.reduce((s, p)=>s+aire(p), 0)>=aire(ct.o)*(1-1e-6))return false;      // tout le versement est dans la zone
      /* Un ancien trou tout entier dans la forme ne sert plus : le nouveau le couvre. */
      const dedans=function(t){
        const b=rechReelleBoite(t);
        if(!(b.x1>=B.x1&&b.x2<=B.x2&&b.y1>=B.y1&&b.y2<=B.y2))return false;
        if(droite)return true;
        const k=polyIntersection(t, forme);            // un contour en équerre n'emplit pas sa boîte
        return !!k&&k.reduce((s, p)=>s+aire(p), 0)>=aire(t)*(1-1e-6);
      };
      ct.t=(ct.t||[]).filter(t=>!dedans(t)).concat(m);
      return true;
    });
    return g.g.length>0;
  });
  /* Les pistes : on garde les suites de segments qui ne touchent pas la boîte de la forme. */
  const pistes=[];
  doc.pistes.forEach(function(p){
    if(!couches.has(p.c)){ pistes.push(p); return; }
    const d=(p.w||0)/2;
    let suite=[];
    const fin=function(){ if(suite.length>=4)pistes.push(Object.assign({}, p, {p:suite})); suite=[]; };
    for(let i=0; i+3<p.p.length; i+=2){
      const s={x1:Math.min(p.p[i], p.p[i+2])-d, y1:Math.min(p.p[i+1], p.p[i+3])-d,
               x2:Math.max(p.p[i], p.p[i+2])+d, y2:Math.max(p.p[i+1], p.p[i+3])+d};
      if(loin(s)){
        if(!suite.length)suite.push(p.p[i], p.p[i+1]);
        suite.push(p.p[i+2], p.p[i+3]);
      }else{ fin(); touches.add(p.n); }
    }
    fin();
  });
  doc.pistes=pistes;
  doc.arcs=(doc.arcs||[]).filter(function(a){
    if(!couches.has(a.c)||typeof antArcEnPolyligne!=="function")return true;
    const b=rechReelleBoite(antArcEnPolyligne(a)), d=(a.w||0)/2;
    const garde=loin({x1:b.x1-d, y1:b.y1-d, x2:b.x2+d, y2:b.y2+d});
    if(!garde)touches.add(a.n);
    return garde;
  });
  return touches;
}

/* Pastilles et perçages dont le centre est dans l'une des formes : ils partent
   en entier, toutes couches (une pastille ne se coupe pas). */
function rechReelleOterPonctuels(doc, formes, gardes){
  /* Autour du pied et de la ligne (`gardes`), c'est la COLLERETTE qui compte, pas le centre : un
     via de masse à 0,35 mm du pied, centre hors de la garde, le court-circuitait par sa pastille
     (simulé : Z = 0 + 1,4j). Rayon : celui du padstack, à défaut le diamètre du trou. */
  const B=(gardes||[]).map(rechReelleBoite);
  const rayon=o=>{ const ps=doc.padstacks&&doc.padstacks[o.ps]; return Math.max(ps&&+ps.pad||0, 2*(+o.d||0))/2; };
  let otes=0;
  const dans=function(x, y, o){
    if(formes.some(f=>mdlDansPoly(f, x, y)))return true;
    const r=o?rayon(o):0, pres=B.some(b=>x>b.x1-r&&x<b.x2+r&&y>b.y1-r&&y<b.y2+r);
    if(pres)otes++;
    return pres;
  };
  doc.percages=doc.percages.filter(t=>!dans(t.x, t.y, t));
  doc.pads=(doc.pads||[]).filter(p=>!dans(p.x, p.y, p));
  (doc.composants||[]).forEach(function(c){
    c.pads=(c.pads||[]).filter(function(p){
      const q=mdlPlacer(p.x, p.y, c.x, c.y, c.r, !!c.m);
      return !dans(q.x, q.y, p);
    });
  });
  return otes;
}

/* Un élément de dessin (mm) dans l'unité du fichier. */
function rechReelleEchelle(el, s){
  const e=rechReelleClone(el);
  ["x1", "y1", "x2", "y2", "x", "y", "d", "cx", "cy", "r", "w"].forEach(c=>{ if(typeof e[c]==="number")e[c]*=s; });
  if(e.pts)e.pts=e.pts.map(p=>[p[0]*s, p[1]*s]);
  return e;
}
/* Une primitive 3D (mm) dans l'unité du fichier. Les cotes génératrices d'un
   fil (`gen`) restent en mm : on les lâche plutôt que de laisser le panneau
   retracer le fil à la mauvaise échelle. */
function rechReellePrimitive(o, s){
  const p=rechReelleClone(o);
  if(s===1)return p;
  ["a", "b", "c"].forEach(c=>{ if(Array.isArray(p[c]))p[c]=p[c].map(v=>+(v*s).toFixed(6)); });
  if(p.pts)p.pts=p.pts.map(q=>q.map(v=>+(v*s).toFixed(6)));
  ["r", "pas"].forEach(c=>{ if(typeof p[c]==="number")p[c]=+(p[c]*s).toFixed(6); });
  delete p.gen;
  return p;
}

/* ==========================================================================
   Les emplacements du réseau d'adaptation, lus sur la carte du client
   ========================================================================== */
/* Impédance et permittivité effective d'une ligne de largeur `w`, masse à `s` de chaque côté et dessous à `h` (mm) :
   transformation conforme ; un écart de plusieurs `h` donne la ligne sans masse à côté. */
function rechLigneZ(w, s, h, er){
  const agm=function(a, b){ for(let i=0; i<25; i++)[a, b]=[(a+b)/2, Math.sqrt(a*b)]; return a; };
  const K=k=>agm(1, k)/agm(1, Math.sqrt(1-k*k)), th=x=>Math.tanh(Math.PI*x/4/h);
  const a=K(w/(w+2*s)), b=K(th(w)/th(w+2*s)), eeff=(a+er*b)/(a+b);
  return {z0:60*Math.PI/Math.sqrt(eeff)/(a+b), eeff:eeff};
}
/* Les composants R, L ou C à deux broches posés sur la ligne du motif : en série (aucune broche à la masse) ou en parallèle
   (une broche à la masse, l'autre sur la ligne), avec leur distance au port le long de la ligne. → le `lieu` de
   rechAdapterPlaces (42) ; null sans ligne, sans masse ou sans composant.
   shortcut: la valeur inscrite n'est pas lue : un condensateur d'isolement déjà choisi compte comme un emplacement libre. */
function rechEmplacements(motif, carte){
  const l=motif.elements.find(el=>el.ligne&&el.pts), doc=RECH_REELLE.doc?JSON.parse(RECH_REELLE.doc):null, n=RECH_REELLE.netMasse;
  if(!l||!doc||!(n>=0))return null;
  const k=rechReelleKmm(doc), port=l.pts[l.pts.length-1], tol=l.w/2+0.3, places=[];
  const long=l.pts.slice(1).reduce((s, p, i)=>s+Math.hypot(p[0]-l.pts[i][0], p[1]-l.pts[i][1]), 0);
  /* la distance au port, le long de la ligne ; null à côté d'elle */
  const lu=function(x, y){
    let s=0, d=null;
    for(let i=1; i<l.pts.length; i++){
      const a=l.pts[i-1], b=l.pts[i], L=Math.hypot(b[0]-a[0], b[1]-a[1]);
      if(!(L>0))continue;
      const t=((x-a[0])*(b[0]-a[0])+(y-a[1])*(b[1]-a[1]))/L, e=Math.abs((x-a[0])*(b[1]-a[1])-(y-a[1])*(b[0]-a[0]))/L;
      if(t>=-0.3&&t<=L+0.3&&e<=tol)d=long-s-t;
      s+=L;
    }
    return d;
  };
  (doc.composants||[]).forEach(function(c){
    const b=c.pins||[];
    if(b.length!==2||!/^[RLCZ]\d/i.test(c.ref||"")||b[0].n===b[1].n)return;
    const d=b.map(function(p){ const q=mdlPlacer(p.x, p.y, c.x, c.y, c.r, !!c.m); return p.n===n?undefined:lu(q.x*k, q.y*k); }).filter(v=>v!==undefined);
    if(!d.length||d.some(v=>v===null))return;
    places.push({ref:c.ref, pos:d.length===2?"serie":"parallele", d:+(d.reduce((s, v)=>s+v, 0)/d.length).toFixed(3)});
  });
  if(!places.length)return null;
  const h=rechAvec(carte, RECH.spec, c=>({h:c.h, er:c.er})), cu=doc.couches.indexOf(carte.pile.find(e=>e.k==="cu").nom);
  /* la masse coulée longe-t-elle la ligne ? lue à mi-ligne, sur la carte telle qu'elle est */
  const a=l.pts[0], m=[(a[0]+l.pts[1][0])/2, (a[1]+l.pts[1][1])/2], L=Math.hypot(l.pts[1][0]-a[0], l.pts[1][1]-a[1])||1, e=l.w/2+1;
  const u=[-(l.pts[1][1]-a[1])/L*e, (l.pts[1][0]-a[0])/L*e];
  const longe=[1, -1].every(s=>(doc.plans||[]).some(g=>g.c===cu&&g.n===n&&(g.g||[]).some(ct=>mdlDansPoly(ct.o, (m[0]+s*u[0])/k, (m[1]+s*u[1])/k))));
  return Object.assign({places:places.sort((x, y)=>x.d-y.d), r0:rechRPort(RECH.spec)}, rechLigneZ(l.w, longe?motif.jeuLigne||RECH_REELLE_JEU:5*h.h, h.h, h.er));
}

/* ==========================================================================
   Le document augmenté — sans rien toucher à l'écran : c'est ce que le banc
   éprouve. Rend {doc, port (unité du fichier), dessus, reference, net,
   primitives, avis}. Lève une Error lisible.
   ========================================================================== */
function rechReelleDocument(motif, carte){
  if(!RECH_REELLE.doc)throw new Error("Aucune carte réelle en mémoire : la recherche est partie d'une carte dessinée, ou la page a été rechargée.");
  if(!rechReelleMeme(carte))throw new Error("La carte importée en mémoire n'est pas celle de cette recherche : vérification sur la carte réelle impossible.");
  if(!motif||!Array.isArray(motif.elements)||!motif.port)throw new Error("Le motif retenu ne se laisse pas extraire de la carte équivalente.");
  const doc=JSON.parse(RECH_REELLE.doc), s=1/rechReelleKmm(doc);
  const iMasse=RECH_REELLE.netMasse;
  if(!(iMasse>=0)||doc.nets[iMasse]==null)
    throw new Error("Aucun net de masse reconnu sur « "+RECH_REELLE.nom+" » : désignez la masse à l'étape « Le cuivre » avant de lancer la recherche.");
  /* Les cuivres, du dessus au dessous : les noms sont ceux de l'empilage de la carte équivalente. */
  const cu=carte.pile.filter(e=>e.k==="cu").map(e=>doc.couches.indexOf(e.nom));
  if(cu.length<2||cu.some(i=>i<0))throw new Error("L'empilage de la carte équivalente ne correspond plus aux couches de « "+RECH_REELLE.nom+" ».");
  const dessus=cu[0];

  const z=carte.zone, o=carte.origine||[0, 0];
  const rect=conContour({type:"rect", x1:(z.x1+o[0])*s, y1:(z.y1+o[1])*s, x2:(z.x2+o[0])*s, y2:(z.y2+o[1])*s});
  const zone=z.pts?[].concat(...z.pts.map(p=>[(p[0]+o[0])*s, (p[1]+o[1])*s])):rect;
  const els=motif.elements.map(el=>rechReelleEchelle(el, s));
  const trous=els.filter(el=>el.trou&&el.type!=="via"&&el.type!=="piste").map(conContour).filter(Boolean);
  rechReelleOter(doc, zone, new Set([dessus]));
  trous.forEach(t=>rechReelleOter(doc, t, new Set(cu)));

  /* La référence : le premier cuivre sous le dessus qui porte la masse sous le port. */
  const port={x:motif.port.x*s, y:motif.port.y*s, w:motif.port.w*s, l:motif.port.l*s};
  /* Un film ou une métallisation apporte sa langue de masse sous le port, dans la zone dégagée : on cherche à son départ. */
  const langue=els.find(el=>el.type==="piste"&&el.cu==="bas"&&el.net==="GND"&&el.pts), [mx, my]=langue?langue.pts[0]:[port.x, port.y];
  const masseEn=ci=>doc.plans.some(g=>g.c===ci&&g.n===iMasse&&(g.g||[]).some(ct=>
    mdlDansPoly(ct.o, mx, my)&&!(ct.t||[]).some(t=>mdlDansPoly(t, mx, my))));
  const reference=cu.slice(1).find(masseEn);
  if(reference==null)
    throw new Error("Sous le port de l'antenne (x "+rechNb(motif.port.x)+", y "+rechNb(motif.port.y)+" mm), aucune couche de « "+
                    RECH_REELLE.nom+" » ne porte le net de masse « "+doc.nets[iMasse]+" » : pas de plan de référence pour l'alimenter.");

  /* HORS DE LA ZONE, le pied d'alimentation tombe sur la carte telle qu'elle est : le cuivre
     existant de sa couche lui cède la place, à RECH_REELLE_JEU près — sans quoi une masse
     coulée sur le dessus le court-circuiterait. Ce qui est ôté là est DIT (`avis`). */
  const Z=rechReelleBoite(rect), jeu=RECH_REELLE_JEU*s, gardes=[], cedes=new Set();
  const garder=function(b, couche, jeu){
    const garde=conContour({type:"rect", x1:b.x1-jeu, y1:b.y1-jeu, x2:b.x2+jeu, y2:b.y2+jeu});
    gardes.push(garde);
    rechReelleOter(doc, garde, new Set([couche])).forEach(n=>cedes.add(n));
  };
  /* LA LIGNE D'EXCITATION DE LA ZONE IMPOSÉE (marque `ligne`, 41) : le port est à son bout, le pied
     de l'antenne à son départ. Elle s'isole segment par segment — la boîte d'un coude ôterait
     tout le rectangle — et c'est son DÉPART qui désigne alors le pied à isoler. */
  const pieds=[[port.x, port.y]];
  if(motif.pied)pieds.push([motif.pied[0]*s, motif.pied[1]*s]);      // PIED DÉPORTÉ (41) : la ligne part du brin, dans la zone ; le pied est resté au bord
  els.forEach(function(el){
    if(!el.ligne||!el.pts)return;
    pieds.push(el.pts[0]);
    const d=(el.w||0)/2;
    for(let i=1; i<el.pts.length; i++){
      const p=el.pts[i-1], q=el.pts[i];
      garder({x1:Math.min(p[0], q[0])-d, y1:Math.min(p[1], q[1])-d, x2:Math.max(p[0], q[0])+d, y2:Math.max(p[1], q[1])+d}, dessus,
             motif.jeuLigne>0?motif.jeuLigne*s:jeu);      // la ligne 50 Ω du client garde l'écart qui fait son impédance
    }
  });
  els.forEach(function(el){
    if(el.trou||el.type==="via"||el.net==="GND"||el.ligne)return;
    let b=conBoite(el);
    if(b.x1>=Z.x1&&b.x2<=Z.x2&&b.y1>=Z.y1&&b.y2<=Z.y2&&el.cu!=="bas")return;
    /* Une piste ne cède que là où elle SORT de la zone : la boîte de toute la polyligne ôtait
       la masse sur la largeur de l'antenne. */
    if(el.type==="piste"&&el.pts&&el.cu!=="bas"){
      const dehors=el.pts.filter(q=>q[0]<Z.x1||q[0]>Z.x2||q[1]<Z.y1||q[1]>Z.y2), d=(el.w||0)/2;
      /* … et jusqu'au bord de la zone : une garde autour du seul bout laissait le pied d'une piste fine sur la masse coulée. */
      const h=dehors.concat(dehors.map(q=>[Math.min(Z.x2, Math.max(Z.x1, q[0])), Math.min(Z.y2, Math.max(Z.y1, q[1]))]));
      if(h.length)b={x1:Math.min.apply(null, h.map(q=>q[0]))-d, y1:Math.min.apply(null, h.map(q=>q[1]))-d,
                     x2:Math.max.apply(null, h.map(q=>q[0]))+d, y2:Math.max.apply(null, h.map(q=>q[1]))+d};
    }
    /* SEUL LE PIED D'ALIMENTATION s'isole. Le pied de court-circuit d'un IFA n'est pas au net
       « GND » dans le motif, mais il DOIT toucher la masse : isolé lui aussi, l'antenne perdait
       son retour, et sa garde recouvrait celle de l'alimentation (deux trous l'un sur l'autre). */
    const e=1e-6*s;
    if(!pieds.some(q=>q[0]>=b.x1-e&&q[0]<=b.x2+e&&q[1]>=b.y1-e&&q[1]<=b.y2+e))return;
    garder(b, el.cu==="bas"?reference:dessus, jeu);
  });
  const otes=rechReelleOterPonctuels(doc, [zone].concat(trous), gardes);
  const avis=[];
  if(otes)avis.push("Hors de la zone, "+otes+" via(s) ou pastille(s) existant(s) touchai"+(otes>1?"en":"")+"t le pied d'alimentation ou sa ligne : ôté(s), à reprendre au routage.");
  if(cedes.size)avis.push("Hors de la zone, "+(pieds.length>1?"la ligne d'excitation et le pied d'alimentation ont":"le pied d'alimentation a")+" fait ôter du cuivre existant ("+
    Array.from(cedes).map(n=>"« "+(doc.nets[n]!=null?doc.nets[n]:"sans net")+" »").join(", ")+") : à reprendre au routage.");

  let net=doc.nets.indexOf(RECH_NET_ANTENNE);
  if(net<0)net=doc.nets.push(RECH_NET_ANTENNE)-1;
  let pose=0;
  els.forEach(function(el){
    if(el.trou&&el.type!=="via")return;
    const n=el.net==="GND"?iMasse:net, c=el.cu==="bas"?reference:dessus;
    if(el.type==="via"){
      if(el.d>0){ doc.percages.push({x:el.x, y:el.y, d:el.d, p:"PLATED", ps:"", n:n, sa:dessus, sb:reference}); pose++; }
    }else if(el.type==="piste"){
      if(el.pts&&el.pts.length>=2&&el.w>0){ doc.pistes.push({c:c, n:n, w:el.w, p:[].concat.apply([], el.pts)}); pose++; }
    }else{
      const ct=conContour(el);
      if(ct&&ct.length>=6){ doc.plans.push({c:c, n:n, f:"", g:[{o:ct, t:[]}]}); pose++; }
    }
  });
  const primitives=(motif.primitives||[]).map(p=>rechReellePrimitive(p, s));
  if(!pose&&!primitives.length&&!trous.length)throw new Error("Le motif retenu n'a ni cuivre, ni fil, ni fente : rien à poser sur la carte réelle.");
  if(doc.stats){ doc.stats.nets=doc.nets.length; doc.stats.pistes=doc.pistes.length;
                 doc.stats.plans=doc.plans.length; doc.stats.percages=doc.percages.length; }
  return {doc:doc, port:port, dessus:doc.couches[dessus], reference:doc.couches[reference],
          couches:[dessus, reference], net:net, primitives:primitives, ligne:motif.ligne||null, s:s, avis:avis,
          trous:trous, cuivres:cu};
}

/* ==========================================================================
   Poser : la carte réelle revient à l'écran, l'antenne dedans
   ========================================================================== */
function rechReellePoser(fin){
  if(!fin||!fin.cand)throw new Error("Aucun candidat retenu à vérifier sur la carte réelle.");
  if(typeof rechMotifSeul!=="function")throw new Error("Extraction du motif indisponible (rechMotifSeul) : vérification sur la carte réelle impossible.");
  /* rechMotifSeul POSE le candidat en conception pour le relire (41-candidats.js) : si la
     suite échoue, c'est lui — la carte équivalente — qui reste à l'écran, rien n'est perdu. */
  const motif=rechMotifSeul(RECH.carte, fin.cand, RECH.spec);
  /* La ligne d'alimentation que la pose vient de déclarer au port (mm) : même plan de
     référence de l'impédance que sur la carte équivalente. */
  if(!motif.ligne&&ANT.port&&ANT.port.ligne_d>0)motif.ligne={d:ANT.port.ligne_d, w:ANT.port.ligne_w};
  const r=rechReelleDocument(motif, RECH.carte);
  r.lieu=rechEmplacements(motif, RECH.carte);
  /* `poser` sort de conception (20-conception.js) et remet ANT à neuf (19-demarrage.js). */
  window.poser(r.doc, RECH_REELLE.nom);
  RECH_REELLE.fentes={modele:r.doc, trous:r.trous, couches:r.cuivres};
  /* L'empilage saisi à la main sur la carte d'origine : tel qu'il était à la capture. */
  V.sur=rechReelleClone(RECH_REELLE.sur);
  ltPreparer();
  ANT.nets=new Set([r.net]);
  ANT.formes=[];
  ANT.netMasse=RECH_REELLE.netMasse;
  ANT.couches=new Set(RECH_REELLE.couches.concat(r.couches).filter(i=>V.couches[i]&&V.couches[i].cuivre));
  ANT.revetements=rechReelleClone(RECH_REELLE.revetements);
  ANT.primitives=rechReelleClone(RECH_REELLE.primitives).concat(r.primitives);
  if(typeof antPiecesRelire==="function"){
    ANT.pieces=antPiecesRelire(rechReelleClone(RECH_REELLE.pieces));
    ANT.carte3d=rechReelleClone(RECH_REELLE.carte3d);
  }
  const p=antPortNeuf();
  p.pose=true; p.dir="z"; p.excite=true;
  p.x=+r.port.x.toFixed(5); p.y=+r.port.y.toFixed(5);
  p.w=+Math.max(r.port.w, 0.05*r.s).toFixed(5); p.l=+Math.max(r.port.l, 0.05*r.s).toFixed(5);
  p.de=r.dessus; p.a=r.reference;
  if(typeof rechRPort==="function")p.R=rechRPort(RECH.spec);          // la sortie RF de la puce, comme sur la carte équivalente
  if(r.ligne&&r.ligne.d>0&&r.ligne.w>0){ p.ligne_d=+(r.ligne.d*r.s).toFixed(5); p.ligne_w=+(r.ligne.w*r.s).toFixed(5); }
  ANT.ports=[p]; ANT.portActif=0;
  const f=(RECH.spec.f1+RECH.spec.f2)/2;
  ANT.bande.f1=RECH.spec.f1*0.75; ANT.bande.f2=RECH.spec.f2*1.15; ANT.bande.fcible=f;
  if(typeof antMaj==="function")antMaj(true);
  if(typeof hint==="function")hint("Carte réelle « "+RECH_REELLE.nom+" » : antenne injectée dans la zone (net "+RECH_NET_ANTENNE+
                                   "), port "+r.dessus+" → "+r.reference+"."+(r.avis.length?" "+r.avis.join(" "):""));
  return r;
}
