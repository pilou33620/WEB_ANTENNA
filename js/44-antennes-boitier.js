"use strict";
/* =============================================================================
   Antenne openEMS — 44-antennes-boitier.js
   La recherche automatique d'antenne : les deux technologies PORTÉES PAR LE
   BOÎTIER. « fpc », un film souple collé sous le couvercle ; « lds », une
   métallisation de la face intérieure du boîtier. Elles entrent dans la
   recherche par le crochet `RECH_MOTIFS_PLUS` de 41-candidats.js.

   UN SEUL MOTIF, TROIS VISAGES. Un ruban de cuivre PLAN, à la hauteur H
   au-dessus de la carte, relié à elle par un contact vertical (le ressort)
   posé sur une pastille dans la zone ; le port est vertical, sous la pastille.
   Le ruban part du contact vers le bord de la carte puis court le long du
   bord, en n brins : n = 1, un brin coudé (L inversé) ; n = 2, un brin replié ;
   n ≥ 3, un méandre. Avec un second contact, à la masse, à `d` de
   l'alimentation, c'est un F inversé.

   CE QUE LE SOLVEUR REÇOIT. Des objets de l'étape « Autour » (17-objets.js),
   marqués `motif:true` comme les fils d'antenne :
     - chaque tronçon du ruban est une BOÎTE MÉTAL PLATE (épaisseur nulle en
       z : le serveur l'accepte, c'est son « plan réflecteur ») ; deux tronçons
       se recouvrent d'une largeur de ruban à chaque coude ;
     - chaque contact est une boîte métal de la section du ruban, de la face
       du dessus de la carte jusqu'au ruban : elle part DANS le cuivre de la
       pastille et finit SUR le ruban, c'est ce qui fait le contact.
   La pastille est du cuivre de la couche du dessus. Sous elle, la masse
   avance dans la zone d'une largeur de pastille (comme sous le pied d'un fil,
   41-candidats.js) : sans cuivre de masse dessous, le port n'aurait pas de
   second conducteur. Cette langue est une PISTE du net GND, parce que la
   découpe de zone retire tout versement de la couche, pas les pistes.

   CE QUE LE MODÈLE NE REPRÉSENTE PAS, et que `note` dit candidat par candidat :
     - le film (25 à 50 µm de polyimide) et sa colle ne sont pas maillés ;
     - le métal est un conducteur parfait, sans épaisseur : ni les pertes du
       cuivre, ni celles — plus fortes — d'une métallisation LDS ; le rendement
       calculé est donc optimiste ;
     - le ruban est PLAN, à hauteur constante : en LDS il est posé au point le
       plus bas de la face intérieure trouvée au-dessus de la zone, et la
       courbure ou les nervures du boîtier ne sont pas suivies ;
     - le ressort est une colonne droite, sans son inductance propre ;
     - le ruban est maillé par ses arêtes (une cellule dans sa largeur).
   Le boîtier lui-même, quand il est posé à l'étape « Autour », est simulé avec
   sa matière : c'est lui qui charge l'antenne, pas ce fichier.
   ============================================================================= */

const RECHB_NOMS={fpc:"Film souple collé au boîtier (FPC)", lds:"Métallisation du boîtier (LDS)"};
const RECHB_H_MIN=0.5;       // mm : en dessous, ce n'est plus une antenne en hauteur
const RECHB_W_MIN=0.8;       // mm : ruban (et contact) plus étroit = cellules-copeaux
const RECHB_RETRAIT=0.05;    // mm sous la face : les points d'essai de collision ne sont pas SUR la paroi
const RECHB_PLAT=0.5;        // mm : au-delà, la face intérieure n'est plus dite plane
/* LE DÉVELOPPÉ qui résonne à la fréquence visée, film nu au-dessus de la carte : un quart d'onde dans l'air, plus ce que des
   brins repliés s'annulent entre voisins (0,62 de leur longueur). Treize simulations à 6 % près (868 MHz à 5,5 GHz, 1 à 3 brins,
   3 à 10 mm de haut, 30/12/2026) ; à 0,95 quart d'onde, replié ou non, le creux tombait jusqu'à 38 % trop haut.
   shortcut: LDS raccourci de 7 % pour le plastique qui le porte, vérifié sur un seul boîtier simulé ; à recaler sur un vrai. */
const RECHB_K={fpc:1.01, lds:0.94};
function rechbDeveloppe(techno, l4, H, n, w, p){
  const pl=rechbPlis(p, n, w), g=0.62*(n-1)/n;
  return (RECHB_K[techno]*l4-g*(H+pl.v0-w/2+(n-1)*pl.s))/(1-g);
}
/* Les brins, le dernier contre le bord de la carte, les autres en retrait d'un pas `s` ; v0 : le premier. */
function rechbPlis(p, n, w){
  const vfin=p-RECH_JEU-w/2, vmin=2*w, s=n>1?Math.min((vfin-vmin)/(n-1), 4*w):0;
  return {vfin:vfin, vmin:vmin, s:s, v0:vfin-(n-1)*s};
}
const RECHB_LIMITE={
  fpc:"modèle : cuivre plan parfait sans épaisseur, film et colle non maillés, ressort = colonne droite",
  lds:"modèle : métallisation plane parfaite (pertes du LDS et courbure du boîtier non représentées), ressort = colonne droite"
};

function rechbNb(v){ return String(+(+v).toFixed(2)).replace(".", ","); }
function rechbA(v){ return +(+v).toFixed(3); }

/* La cote z de la face du dessus de la carte, dans le repère du modèle (z = 0
   sous l'empilage) : la somme de ce qui est sous le premier cuivre. */
function rechbHautPile(pile){
  return +pile.slice(pile.findIndex(e=>e.k==="cu")+1).reduce((s, e)=>s+(e.k==="cu"?0:e.ep), 0).toFixed(4);
}

/* ==========================================================================
   La face intérieure du boîtier au-dessus de la zone
   --------------------------------------------------------------------------
   Un rayon vers +z depuis la face du dessus de la carte, sur une grille de
   points de la zone ; le premier triangle touché est la face intérieure. Les
   pièces de `carte.pieces` sont déjà dans le repère de la carte équivalente,
   en mm ; un sommet placé vaut R·(p − c) + c + t (33-pieces.js).
   Rend {H, plat, piece, metal} ou {raison}.
   ========================================================================== */
function rechbFace(carte){
  const z=carte.zone, zc=rechbHautPile(carte.pile);
  const corps=[];
  (carte.pieces||[]).forEach(function(p){
    if(typeof antCorpsTab!=="function")return;
    const R=antRotation(p.rotation||[0, 0, 0]), c=antPieceCentre(p), t=p.position||[0, 0, 0];
    (p.corps||[]).filter(q=>q.matiere!=="ignore").forEach(function(q){
      const tab=antCorpsTab(q), pos=new Float64Array(tab.pos.length);
      for(let i=0; i<pos.length; i+=3){
        const x=tab.pos[i]-c[0], y=tab.pos[i+1]-c[1], w=tab.pos[i+2]-c[2];
        for(let a=0; a<3; a++)pos[i+a]=R[a][0]*x+R[a][1]*y+R[a][2]*w+c[a]+t[a];
      }
      corps.push({piece:p.nom, metal:q.matiere==="metal", pos:pos, idx:tab.idx});
    });
  });
  if(!corps.length)return {raison:"aucune pièce posée autour de la carte : une métallisation LDS a besoin du boîtier (étape « Autour »)"};
  /* Le premier triangle au-dessus de (x, y, zc). */
  const tir=function(x, y){
    let best=null;
    for(const k of corps){
      const P=k.pos, I=k.idx;
      for(let i=0; i<I.length; i+=3){
        const a=3*I[i], b=3*I[i+1], c=3*I[i+2];
        const d=(P[b+1]-P[c+1])*(P[a]-P[c])+(P[c]-P[b])*(P[a+1]-P[c+1]);
        if(Math.abs(d)<1e-12)continue;                       // triangle vu par la tranche
        const l1=((P[b+1]-P[c+1])*(x-P[c])+(P[c]-P[b])*(y-P[c+1]))/d;
        const l2=((P[c+1]-P[a+1])*(x-P[c])+(P[a]-P[c])*(y-P[c+1]))/d;
        if(l1<0||l2<0||l1+l2>1)continue;
        const h=l1*P[a+2]+l2*P[b+2]+(1-l1-l2)*P[c+2]-zc;
        if(h>1e-6&&(!best||h<best.h))best={h:h, piece:k.piece, metal:k.metal};
      }
    }
    return best;
  };
  /* Points décalés d'un rien : un rayon pile sur une arête de la triangulation compterait deux fois. */
  const N=5, touches=[];
  for(let i=0; i<N; i++)for(let j=0; j<N; j++){
    const x=z.x1+RECH_JEU+(z.x2-z.x1-2*RECH_JEU)*(i+0.5)/N+0.0137;
    const y=z.y1+RECH_JEU+(z.y2-z.y1-2*RECH_JEU)*(j+0.5)/N+0.0071;
    const t=tir(x, y);
    if(!t)return {raison:"aucune pièce au-dessus de toute la zone : pas de face de boîtier à métalliser"};
    touches.push(t);
  }
  const bas=touches.reduce((m, t)=>t.h<m.h?t:m);
  if(bas.metal)return {raison:"la pièce « "+bas.piece+" » au-dessus de la zone est en métal : rien à métalliser en LDS"};
  return {H:+bas.h.toFixed(3), piece:bas.piece,
          plat:+(Math.max.apply(null, touches.map(t=>t.h))-bas.h).toFixed(3)};
}

/* ==========================================================================
   Le tracé
   --------------------------------------------------------------------------
   Rend, EN COORDONNÉES DE CARTE ÉQUIVALENTE et sans rien poser :
     elements   le cuivre de la carte (pastilles, langue de masse, via), avec
                `cu` = "haut" | "bas" comme les gabarits ;
     port       {x, y, w, l}, sous la pastille d'alimentation ;
     primitives le ruban et les contacts, z compté DEPUIS LA FACE DU DESSUS ;
     points     des points [x, y, z] du métal en hauteur, pour `rechCollision` ;
     emprise, pied (toujours 0 : tout est dans la zone).
   Lève une Error lisible quand le motif ne tient pas. cotes = {Ld développé
   de l'alimentation au bout ouvert, contact compris ; n brins ; w largeur du
   ruban ; d écart du contact de masse (0 : aucun) ; H hauteur du plan}.
   ========================================================================== */
function rechBoitierTracer(carte, cand, spec){
  const R=rechRepere(carte), z=carte.zone, q=cand.cotes, nom=RECHB_NOMS[cand.techno]||cand.nom;
  const w=+q.w, H=+q.H, n=Math.round(+q.n), d=Math.max(+q.d||0, 0), Ld=+q.Ld, J=RECH_JEU;
  if(!(H>=RECHB_H_MIN))throw new Error(nom+" : "+rechbNb(H)+" mm au-dessus de la carte, il en faut au moins "+rechbNb(RECHB_H_MIN));
  if(H>z.h+1e-9)throw new Error(nom+" : plan à "+rechbNb(H)+" mm pour une zone haute de "+rechbNb(z.h)+" mm");
  if(!(w>=RECHB_W_MIN))throw new Error(nom+" : ruban de "+rechbNb(w)+" mm, trop étroit pour le maillage");
  if(!(n>=1)||!(Ld>0))throw new Error(nom+" : cotes nulles ou négatives");
  if(d>0&&d<2*w)throw new Error(nom+" : contact de masse à "+rechbNb(d)+" mm, il toucherait celui d'alimentation");
  /* Les contacts : au bord intérieur de la zone, la pastille de la largeur du ruban. */
  const pos=(cand.place&&cand.place.pos)||"debut", dir=pos==="fin"?-1:1, vp=w/2;
  const uc=pos==="fin"?R.a-J-w/2-d:pos==="centre"?R.a/2:J+w/2+d, us=uc-dir*d;
  const {vfin, vmin, s, v0}=rechbPlis(R.p, n, w);
  if(vfin<vmin)throw new Error(nom+" : "+rechbNb(R.p)+" mm de profondeur, pas de place pour un brin au-delà de la pastille");
  if(n>1&&s<2*w-1e-9)throw new Error(nom+" : "+n+" brins dans "+rechbNb(R.p)+" mm de profondeur, trop serrés");
  const a=(Ld-H-(v0-vp)-(n-1)*s)/n;
  if(a<2*w)throw new Error(nom+" : développé de "+rechbNb(Ld)+" mm trop court pour "+n+" brin"+(n>1?"s":"")+" à "+rechbNb(H)+" mm de haut");
  const ub=uc+dir*a;
  if(ub>R.a-J-w/2+1e-9||ub<J+w/2-1e-9||us<J+w/2-1e-9||us>R.a-J-w/2+1e-9)
    throw new Error(nom+" : brins de "+rechbNb(a+d)+" mm le long du bord pour "+rechbNb(R.a)+" mm de zone");
  /* L'axe du ruban, en (u, v). */
  const axe=[[uc, vp], [uc, v0]];
  for(let i=0; i<n; i++){
    const v=v0+i*s;
    axe.push([i%2?uc:ub, v]);
    if(i<n-1)axe.push([i%2?uc:ub, v+s]);
  }
  const troncons=[];
  for(let i=1; i<axe.length; i++)troncons.push([axe[i-1], axe[i]]);
  if(d>0)troncons.push([[us, vp], [uc, vp]]);
  const B={u1:Infinity, v1:Infinity, u2:-Infinity, v2:-Infinity};
  const boite=function(u1, v1, u2, v2, z1, z2, nomObjet){
    const r=R.rect(Math.min(u1, u2)-w/2, Math.min(v1, v2)-w/2, Math.max(u1, u2)+w/2, Math.max(v1, v2)+w/2);
    B.u1=Math.min(B.u1, u1-w/2, u2-w/2); B.u2=Math.max(B.u2, u1+w/2, u2+w/2);
    B.v1=Math.min(B.v1, v1-w/2, v2-w/2); B.v2=Math.max(B.v2, v1+w/2, v2+w/2);
    return {nom:nomObjet, type:"boite", materiau:"metal", er:4.3, df:0.02, priorite:20, motif:true,
            a:[rechbA(r.x1), rechbA(r.y1), rechbA(z1)], b:[rechbA(r.x2), rechbA(r.y2), rechbA(z2)]};
  };
  const primitives=troncons.map((t, i)=>boite(t[0][0], t[0][1], t[1][0], t[1][1], H, H, "ruban "+(i+1)));
  primitives.push(boite(uc, vp, uc, vp, 0, H, "contact d'alimentation"));
  if(d>0)primitives.push(boite(us, vp, us, vp, 0, H, "contact de masse"));
  /* Le cuivre de la carte. La langue de masse dépasse d'une demi-pastille sous la masse : elle s'y raccorde. */
  const pastille=function(u, net){
    const r=R.rect(u-w/2, 0, u+w/2, w);
    return conArrondir(gRect("haut", net, r.x1, r.y1, r.x2, r.y2));
  };
  const langue=function(u){
    return conArrondir(gPiste("bas", "GND", [R.pt(u, -w/2), R.pt(u, w/2)], w));
  };
  const elements=[pastille(uc, "ANTENNE"), langue(uc)];
  if(d>0){
    const p=R.pt(us, vp);
    elements.push(pastille(us, "GND"), langue(us), conArrondir(gVia("GND", p[0], p[1], Math.min(0.4, w/2))));
  }
  /* Les points d'essai : tous les `w` le long de l'axe, juste sous le plan, et les contacts sur leur hauteur. */
  const points=[], zp=H-RECHB_RETRAIT;
  troncons.forEach(function(t){
    const L=Math.hypot(t[1][0]-t[0][0], t[1][1]-t[0][1]), m=Math.max(1, Math.ceil(L/w));
    for(let i=0; i<=m; i++){
      const p=R.pt(t[0][0]+(t[1][0]-t[0][0])*i/m, t[0][1]+(t[1][1]-t[0][1])*i/m);
      points.push([rechbA(p[0]), rechbA(p[1]), rechbA(zp)]);
    }
  });
  (d>0?[uc, us]:[uc]).forEach(function(u){
    const p=R.pt(u, vp), m=Math.max(2, Math.ceil(H/w));
    for(let i=1; i<m; i++)points.push([rechbA(p[0]), rechbA(p[1]), rechbA(zp*i/m)]);
  });
  const pp=R.pt(uc, vp);
  return {elements:elements, fils:[], ligne:null, boite:null, primitives:primitives, points:points,
          port:{x:pp[0], y:pp[1], w:w, l:w},
          emprise:Object.assign(R.rect(B.u1, Math.max(B.v1, 0), B.u2, B.v2), {z:+H.toFixed(4)}),
          pied:0, trou:R.rect(0, 0, R.a, R.p)};
}

/* Le tracé ET la collision avec les pièces (`rechCollision`, 41-candidats.js, quand il existe). */
function rechbTient(carte, cand, spec){
  const t=rechBoitierTracer(carte, cand, spec);
  const c=typeof rechCollision==="function"?rechCollision(carte, t.points):null;
  if(c)throw new Error((RECHB_NOMS[cand.techno]||cand.nom)+" : le ruban ou son contact coupe la pièce « "+c.piece+" »"+
                       (c.corps!=null&&c.corps!==""?" (corps « "+c.corps+" »)":""));
  return t;
}

/* ==========================================================================
   Les candidats
   ========================================================================== */
function rechBoitierCandidats(techno, carte, spec){
  const out=[], z=carte.zone, f=(spec.f1+spec.f2)/2;
  let H=z.h, face=null;
  if(!(z.h>=RECHB_H_MIN)){
    out.raison=RECHB_NOMS[techno]+" : zone haute de "+rechbNb(z.h)+" mm — donnez à la zone la hauteur libre sous le boîtier";
    return out;
  }
  if(techno==="lds"){
    face=rechbFace(carte);
    if(face.raison){ out.raison=RECHB_NOMS.lds+" : "+face.raison; return out; }
    H=face.H;
    if(H>z.h+1e-9){
      out.raison=RECHB_NOMS.lds+" : la face intérieure de « "+face.piece+" » est à "+rechbNb(H)+
                 " mm de la carte, au-dessus de la zone haute de "+rechbNb(z.h)+" mm — montez la zone jusqu'à elle";
      return out;
    }
  }else{
    const sous=rechbFace(carte);          // le film se colle sous le boîtier quand il est plus bas que le haut de la zone, au lieu de le traverser
    if(sous.H<H)H=sous.H;
  }
  const l4=299792458e3/(4*f), prof=rechRepere(carte).p, dF=+Math.max(0.12*l4, 3).toFixed(2);
  const ou={debut:"au début de la zone", centre:"au milieu de la zone", fin:"en bout de zone"};
  const support=techno==="lds"
    ? "sur la face intérieure de « "+face.piece+" », à "+rechbNb(H)+" mm de la carte"+
      (face.plat>RECHB_PLAT?" (face non plane : "+rechbNb(face.plat)+" mm d'écart sur la zone, motif posé à plat au point bas)":"")
    : "à "+rechbNb(H)+" mm au-dessus de la carte";
  let raison="";
  /* n brins, largeur du ruban, place du contact, F inversé ou non, développé relatif — le plus classique d'abord. */
  [[1, 1, "debut", 0, 1], [2, 1, "debut", 0, 1], [1, 1, "debut", 1, 1], [3, 1, "debut", 0, 1],
   [2, 1.5, "fin", 0, 1], [2, 1, "centre", 1, 1], [1, 2, "fin", 0, 1], [1, 1, "debut", 0, 0.88],
   [3, 1.5, "centre", 0, 1], [2, 1, "fin", 1, 0.88], [4, 1, "debut", 0, 1]].forEach(function(v){
    const Ld=+(rechbDeveloppe(techno, l4, H, v[0], v[1], prof)*v[4]).toFixed(3), d=v[3]?dF:0;
    const forme=(d?"F inversé, contact de masse à "+rechbNb(d)+" mm, ":"")+
                (v[0]===1?"brin coudé":v[0]===2?"brin replié en 2":"méandre de "+v[0]+" brins");
    const cand={techno:techno, motif:techno+"-ruban", nom:RECHB_NOMS[techno], accord:"Ld",
                cotes:{Ld:Ld, n:v[0], w:v[1], d:d, H:H}, place:{pos:v[2]},
                note:forme+", ruban de "+rechbNb(v[1])+" mm développé sur "+rechbNb(Ld)+" mm, "+support+
                     ", contact "+ou[v[2]]+" — "+RECHB_LIMITE[techno]};
    try{ rechbTient(carte, cand, spec); out.push(cand); }
    catch(e){ if(!raison)raison=e.message; }
  });
  if(!out.length)out.raison=raison;
  return out;
}

/* ==========================================================================
   La pose : l'antenne SEULE. `rechPoser` (41-candidats.js) a déjà posé la
   carte, la masse découpée, les pièces et la bande (`rechPoserBase`), et
   c'est lui qui applique le dessin ensuite (`conAppliquer`).
   ========================================================================== */
function rechBoitierPoser(carte, cand, spec){
  const t=rechbTient(carte, cand, spec);
  const cu=conCuivres(), uid={haut:cu[0].e.uid, bas:cu[1].e.uid};
  t.elements.forEach(function(el){ el.cu=uid[el.cu]; CON.elements.push(el); });
  rechPoserPort(t.port);
  const zc=rechbHautPile(CON.pile);
  t.primitives.forEach(function(o){
    o.a[2]=+(o.a[2]+zc).toFixed(4); o.b[2]=+(o.b[2]+zc).toFixed(4);
    ANT.primitives.push(o);
  });
}

/* Le réaccord : le développé × k (k = f0 / f_cible). null quand il ne tient plus. */
function rechBoitierAccorder(cand, k, carte, spec){
  if(!(k>0)||!isFinite(k))return null;
  const n=JSON.parse(JSON.stringify(cand));
  n.cotes.Ld=+(cand.cotes.Ld*k).toFixed(3);
  n.note=cand.note.replace(/développé sur [\d,]+ mm/, "développé sur "+rechbNb(n.cotes.Ld)+" mm")+
         " — réaccordé (développé × "+rechbNb(k)+")";
  try{ rechbTient(carte, n, spec); }catch(_){ return null; }
  return n;
}

if(typeof RECH_MOTIFS_PLUS!=="undefined")
  ["fpc", "lds"].forEach(function(techno){
    RECH_MOTIFS_PLUS.push({techno:techno, candidats:(carte, spec)=>rechBoitierCandidats(techno, carte, spec),
                           poser:rechBoitierPoser, accorder:rechBoitierAccorder});
  });
