"use strict";
/* =============================================================================
   Antenne openEMS — 41-candidats.js
   La recherche automatique d'antenne, deuxième partie : LES CANDIDATS. De la
   carte du client et de la zone dessinée dessus (40-cahier.js), ce fichier
   tire la « carte équivalente », la liste des motifs à essayer, et sait en
   poser un en mode conception, prêt à simuler (42-recherche.js enchaîne).

   AUCUN MOTIF N'EST INVENTÉ ICI. Chaque candidat est un gabarit de
   22-antennes.js — monopôle, IFA, MIFA, brin coudé, hélice — tracé par SON
   `tracer()`, avec ses cotes. Ce fichier ne fait que trois choses au tracé :
   il jette la masse du gabarit (la masse est la carte du client), il tourne
   le reste par quarts de tour pour que le bord de masse du gabarit tombe sur
   le bord intérieur de la zone, et il le glisse le long de ce bord.

   LA MASSE est un rectangle L × W sur la DEUXIÈME couche de cuivre — celle
   contre laquelle `conPoser` pose le port —, la zone en découpe.
   shortcut: une seule couche de masse et aucun routage repris de la carte du
   client ; à reprendre le jour où la carte équivalente ne suffit plus.

   CE QUI EST « DANS LA ZONE ». Les motifs imprimés rayonnent dans la zone et
   s'alimentent par un pied de quelques millimètres qui entre dans la masse
   (ligne du monopôle, décroché et court-circuit des F inversés) : ce pied-là
   est hors zone, sur la carte, et il est compté (`pied`). Les antennes en
   volume (fils) sont ENTIÈREMENT dans la zone, pastille comprise : la masse
   avance alors sous la pastille, de sa largeur.

   NON VÉRIFIÉ : qu'un fil ou le bloc CMS passe sous le boîtier quand une pièce
   couvre la zone (les pièces sont des maillages quelconques) — seule la
   hauteur `h` de la zone borne le volume. `hb` (sous la carte) est ignoré :
   aucun motif existant ne se pose dessous.
   ============================================================================= */

const RECH_JEU=0.2;          // mm de garde entre le cuivre du motif et le bord de la zone
const RECH_BORD_TOL=0.05;    // mm : en deçà, la zone « touche » le bord de la carte
const RECH_BORDS=["haut", "bas", "gauche", "droite"];
const RECH_MOTIFS={
  pcb:["ifa", "mifa", "monopole"],
  fil:["brin", "helice"],
  cms:["cms"]
};
const RECH_NOMS={monopole:"Monopôle imprimé", ifa:"F inversé (IFA)", mifa:"F inversé à méandres (MIFA)",
                 brin:"Brin coudé (fil)", helice:"Hélice (fil)", cms:"Céramique CMS (modèle générique)"};
/* La cote que le réaccord multiplie par f0/f_cible : celle qui fixe la résonance. */
const RECH_ACCORD={monopole:"Lm", ifa:"La", mifa:"kd", brin:"L", helice:"N", cms:"Lm"};

function rechClone(o){ return JSON.parse(JSON.stringify(o)); }
function rechNb(v){ return String(+(+v).toFixed(2)).replace(".", ","); }

/* ==========================================================================
   La carte équivalente
   ========================================================================== */
/* L'empilage d'une carte importée, au format CON.pile : les cuivres de LT.cu,
   et entre deux voisins UN diélectrique à l'épaisseur et la permittivité que
   ltPreparer a retenues (fichier ou saisie). Rien n'est supposé : une valeur
   de repli ferait une antenne accordée sur un substrat qui n'existe pas. */
function rechPileDeCarte(){
  if(!LT.cu||LT.cu.length<2)
    throw new Error("Empilage incomplet : il faut au moins deux couches de cuivre, une pour l'antenne et une pour la masse.");
  const pile=[];
  let uid=1;
  LT.cu.forEach(function(c, i){
    pile.push({k:"cu", uid:uid++, nom:c.nom, ep:c.ep, role:i===1?"gnd":"signal", mat:"cuivre"});
    const g=LT.gap[i];
    if(i+1>=LT.cu.length)return;
    if(!g||!(g.t>0)||!g.erSrc)
      throw new Error("Empilage incomplet entre « "+c.nom+" » et « "+LT.cu[i+1].nom+" » : "+
                      (g&&g.t>0?"permittivité":"épaisseur")+" non renseignée — saisissez-la dans le panneau d'empilage.");
    pile.push({k:"die", uid:uid++, nom:"diélectrique "+(i+1), sorte:"core", ep:+g.t.toFixed(4),
               mat:"fr4", er:+g.er.toFixed(4), df:+g.df.toFixed(5)});
  });
  return pile;
}

function rechCarteCapturer(){
  const zs=(typeof RECH!=="undefined")?RECH.zone:null;
  if(!zs)throw new Error("Aucune zone d'antenne : dessinez-la sur la carte.");
  let L, W, pile, ox=0, oy=0, k=1;
  if(CON.actif){
    L=CON.carte.L; W=CON.carte.W;
    if(conCuivres().length<2)throw new Error("Empilage incomplet : il faut au moins deux couches de cuivre.");
    pile=rechClone(CON.pile);
  }else{
    if(!V.bbox||!V.modele)throw new Error("Aucune carte ouverte : importez la carte du produit, ou entrez en conception.");
    k=antKmm();
    ox=V.bbox.x1*k; oy=V.bbox.y1*k;
    L=+((V.bbox.x2-V.bbox.x1)*k).toFixed(4); W=+((V.bbox.y2-V.bbox.y1)*k).toFixed(4);
    pile=rechPileDeCarte();
  }
  const borne=(v, max)=>+Math.min(Math.max(v, 0), max).toFixed(4);
  const z={x1:borne(zs.x1-ox, L), y1:borne(zs.y1-oy, W), x2:borne(zs.x2-ox, L), y2:borne(zs.y2-oy, W),
           h:Math.max(+zs.h||0, 0), hb:Math.max(+zs.hb||0, 0)};
  if(!(z.x2-z.x1>RECH_BORD_TOL)||!(z.y2-z.y1>RECH_BORD_TOL))
    throw new Error("La zone d'antenne est vide ou hors de la carte ("+rechNb(L)+" × "+rechNb(W)+" mm).");
  /* Le bord touché. En coin, celui que la zone longe le plus : le motif s'étire le long du bord. */
  const large=z.x2-z.x1, haute=z.y2-z.y1;
  const touche={haut:z.y2>=W-RECH_BORD_TOL, bas:z.y1<=RECH_BORD_TOL,
                gauche:z.x1<=RECH_BORD_TOL, droite:z.x2>=L-RECH_BORD_TOL};
  const bord=RECH_BORDS.filter(b=>touche[b])
    .sort((a, b)=>((b==="haut"||b==="bas")?large:haute)-((a==="haut"||a==="bas")?large:haute))[0];
  if(!bord)throw new Error("La zone d'antenne ne touche aucun bord de la carte : une antenne au milieu du cuivre ne rayonne pas. Étendez-la jusqu'à un bord.");
  /* Les pièces, vues de la carte et ramenées à son coin : en conception l'unité est le millimètre. */
  const pieces=(typeof antPieceRelative==="function"?ANT.pieces||[]:[]).map(function(p){
    const r=antPieceRelative(p), q=rechClone(p);
    q.position=[+(r.position[0]*k-ox).toFixed(4), +(r.position[1]*k-oy).toFixed(4), +(r.position[2]*k).toFixed(4)];
    q.rotation=r.rotation.slice();
    return q;
  });
  return {L:L, W:W, pile:pile, zone:z, bord:bord, pieces:pieces, origine:[+ox.toFixed(4), +oy.toFixed(4)]};
}

/* ==========================================================================
   Le repère de la zone
   --------------------------------------------------------------------------
   (u, v) : u le long du bord de masse, v vers le bord de la carte ; v = 0 est
   le bord intérieur de la zone, là où le gabarit a son bord de masse. C'est
   une ROTATION par quarts de tour, jamais un miroir : un F inversé retourné
   resterait un F inversé, mais une hélice changerait de sens.
   ========================================================================== */
function rechRepere(carte){
  const z=carte.zone;
  const R={haut:  {o:[z.x1, z.y1], u:[1, 0],  v:[0, 1],  azim:90,  masse:z.y1},
           bas:   {o:[z.x2, z.y2], u:[-1, 0], v:[0, -1], azim:270, masse:carte.W-z.y2},
           droite:{o:[z.x1, z.y2], u:[0, -1], v:[1, 0],  azim:0,   masse:z.x1},
           gauche:{o:[z.x2, z.y1], u:[0, 1],  v:[-1, 0], azim:180, masse:carte.L-z.x2}}[carte.bord];
  const enX=R.u[0]!==0;
  R.a=enX?z.x2-z.x1:z.y2-z.y1;       // le long du bord
  R.p=enX?z.y2-z.y1:z.x2-z.x1;       // en profondeur
  R.pt=(u, v)=>[R.o[0]+u*R.u[0]+v*R.v[0], R.o[1]+u*R.u[1]+v*R.v[1]];
  R.rect=function(u1, v1, u2, v2){
    const a=R.pt(u1, v1), b=R.pt(u2, v2);
    return {x1:Math.min(a[0], b[0]), y1:Math.min(a[1], b[1]), x2:Math.max(a[0], b[0]), y2:Math.max(a[1], b[1])};
  };
  return R;
}

/* Le contexte des gabarits (substrat, fréquence) SUR LA CARTE DU CLIENT, sans
   rien poser : `conContexte` lit CON, on le lui prête le temps du calcul. */
function rechAvec(carte, spec, fn){
  const garde={pile:CON.pile, f:CON.fcible};
  CON.pile=carte.pile; CON.fcible=(spec.f1+spec.f2)/2;
  try{ return fn(conContexte()); }
  finally{ CON.pile=garde.pile; CON.fcible=garde.f; }
}

/* Ce que le tracé d'un gabarit ne refuse pas mais qui n'est plus l'antenne
   annoncée. Lève une Error lisible. */
function rechRegles(cand, g, c, spec){
  const q=cand.cotes;
  const nuls=conCotesImpossibles(g, q);
  if(nuls.length)throw new Error("cote "+nuls.map(conSymbole).join(", ")+" nulle ou négative");
  if(cand.motif==="ifa"){
    if(q.wb+q.d+q.wf>q.La)throw new Error("bras de "+rechNb(q.La)+" mm plus court que l'écart d'alimentation");
    if(q.ha<q.wb)throw new Error("hauteur de "+rechNb(q.ha)+" mm : le bras toucherait la masse");
  }else if(cand.motif==="mifa"){
    const quart=CON_C0/(4*c.f*Math.sqrt(c.eeffAir))*(q.kd||100)/100;
    const hm=(quart-q.ha-q.sc-q.Lx)/(2*q.n);
    if(hm<0.3)throw new Error("empreinte de "+rechNb(q.Lx)+" mm : plus de méandre, c'est un IFA droit");
    if(q.Lx/q.n/2-q.wb<q.wb/2)throw new Error(q.n+" replis sur "+rechNb(q.Lx)+" mm : brins trop serrés");
    if(q.d+q.wf/2>q.Lx)throw new Error("empreinte de "+rechNb(q.Lx)+" mm plus courte que l'écart d'alimentation");
  }else if(cand.motif==="helice"){
    if(q.N<1.5)throw new Error("moins d'une spire et demie : ce n'est plus une hélice à cette fréquence");
  }else if(cand.motif==="cms"){
    const b=spec.cms||{};
    if(!(b.L>0&&b.W>0&&b.H>0&&b.er>=1))throw new Error("bloc céramique mal défini (L, W, H, εr)");
  }
}

/* ==========================================================================
   Le tracé d'un candidat dans la zone
   --------------------------------------------------------------------------
   Rend le motif EN COORDONNÉES DE CARTE, sans rien poser : c'est la même
   fonction qui dit si un jeu de cotes tient (génération, réaccord) et qui
   fournit ce que `rechPoser` pose. Lève une Error lisible sinon.
   ========================================================================== */
function rechTracer(carte, cand, spec){
  const R=rechRepere(carte), z=carte.zone, q=cand.cotes, cms=cand.motif==="cms";
  const g=conGabarit(cms?"monopole":cand.motif);
  if(!g)throw new Error("motif inconnu : "+cand.motif);
  const t=rechAvec(carte, spec, function(c){ rechRegles(cand, g, c, spec); return g.tracer(c, rechClone(q)); });
  /* Tous les gabarits ont leur bord de masse en y = Lg. Un fil est avancé de
     sa pastille : tout son volume est alors dans la zone, la masse dessous. */
  const v0=t.fils?q.wp:0, dy=v0-q.Lg;
  const B={u1:Infinity, v1:Infinity, u2:-Infinity, v2:-Infinity, z2:0, zmin:Infinity};
  const etend=function(x1, y1, x2, y2){
    B.u1=Math.min(B.u1, x1); B.v1=Math.min(B.v1, y1); B.u2=Math.max(B.u2, x2); B.v2=Math.max(B.v2, y2);
  };
  const loc=t.formes.filter(fo=>fo.net!=="GND").map(function(fo){
    const el=Object.assign({}, fo);
    if(fo.pts)el.pts=fo.pts.map(a=>a.slice());
    conDeplacer(el, 0, dy);
    if(!el.trou){ const b=conBoite(el); etend(b.x1, b.y1, b.x2, b.y2); }
    return el;
  });
  const fils=(t.fils||[]).map(function(gen){
    gen.pied=[gen.pied[0], gen.pied[1]+dy, 0];
    /* Debout, l'hélice s'enroule à côté de son pied : on la tourne pour que ce soit vers la zone. */
    gen.azim=(gen.type==="helice"&&gen.incl>=45)?0:90;
    /* Un fil peut aussi courir LE LONG du bord de masse, quand la zone est large et peu profonde. */
    if(cand.place&&cand.place.sens==="long")gen.azim-=90;
    const tr=antFilTrace(gen);
    tr.pts.forEach(function(p, i){
      etend(p[0]-tr.r, p[1]-tr.r, p[0]+tr.r, p[1]+tr.r);
      B.z2=Math.max(B.z2, p[2]+tr.r);
      if(i)B.zmin=Math.min(B.zmin, p[2]-tr.r);       // le pied, lui, est soudé à z = 0
    });
    return gen;
  });
  let boite=null;
  if(cms){
    const b=spec.cms;
    boite={u1:t.port.x-b.W/2, v1:0, u2:t.port.x+b.W/2, v2:b.L, H:b.H};
    etend(boite.u1, boite.v1, boite.u2, boite.v2);
    B.z2=Math.max(B.z2, b.H);
  }
  const nom=RECH_NOMS[cand.motif];
  if(B.u2-B.u1>R.a-2*RECH_JEU)
    throw new Error(nom+" : "+rechNb(B.u2-B.u1)+" mm le long du bord pour "+rechNb(R.a)+" mm de zone");
  if(B.v2>R.p-RECH_JEU)
    throw new Error(nom+" : "+rechNb(B.v2)+" mm de profondeur pour "+rechNb(R.p)+" mm de zone");
  if(B.z2>z.h+1e-9)
    throw new Error(nom+" : "+rechNb(B.z2)+" mm au-dessus de la carte pour une zone haute de "+rechNb(z.h)+" mm");
  if(B.zmin<0)throw new Error(nom+" : le fil entrerait dans la carte");
  if(t.fils&&B.v1<0)throw new Error(nom+" : le fil déborde de la zone côté masse");
  if(-B.v1>R.masse-RECH_JEU)
    throw new Error(nom+" : l'alimentation entre de "+rechNb(Math.max(-B.v1, v0))+" mm dans la masse, qui n'en a que "+rechNb(R.masse));
  const pos=(cand.place&&cand.place.pos)||"centre";
  const du=pos==="debut"?RECH_JEU-B.u1:pos==="fin"?R.a-RECH_JEU-B.u2:(R.a-B.u1-B.u2)/2;
  const elements=loc.map(function(el){
    conDeplacer(el, du, 0);
    if(el.type==="rect")Object.assign(el, R.rect(el.x1, el.y1, el.x2, el.y2));
    else if(el.type==="via"){ const p=R.pt(el.x, el.y); el.x=p[0]; el.y=p[1]; }
    else el.pts=el.pts.map(p=>R.pt(p[0], p[1]));
    return conArrondir(el);
  });
  const pp=R.pt(t.port.x+du, t.port.y+dy), tourne=R.u[0]===0;
  fils.forEach(function(gen){
    const p=R.pt(gen.pied[0]+du, gen.pied[1]);
    gen.pied=[+p[0].toFixed(4), +p[1].toFixed(4), 0];
    gen.azim=(gen.azim-90+R.azim+360)%360;
  });
  return {
    elements:elements, fils:fils, ligne:t.ligne,
    port:{x:pp[0], y:pp[1], w:tourne?t.port.l:t.port.w, l:tourne?t.port.w:t.port.l},
    boite:boite?Object.assign(R.rect(boite.u1+du, boite.v1, boite.u2+du, boite.v2), {H:boite.H}):null,
    /* L'emprise de ce qui est DANS la zone, et de combien le pied d'alimentation en sort côté masse. */
    emprise:Object.assign(R.rect(B.u1+du, Math.max(B.v1, 0), B.u2+du, B.v2), {z:+B.z2.toFixed(4)}),
    pied:+Math.max(-B.v1, 0).toFixed(4),
    trou:R.rect(0, v0, R.a, R.p)
  };
}

/* ==========================================================================
   Les candidats
   --------------------------------------------------------------------------
   Par motif, une liste ORDONNÉE de jeux de cotes — le plus classique d'abord.
   Chacun part des `defauts()` du gabarit à la fréquence centrale, sur le
   substrat de la carte ; seules les cotes nommées ci-dessous varient.
   ========================================================================== */
function rechJeux(motif, carte, spec, c){
  const R=rechRepere(carte), h=carte.zone.h, f=c.f, out=[];
  const d=motif==="cms"?conGabaritDefauts(CON_MOTIF_MONOPOLE, c):conGabaritDefauts(conGabarit(motif), c);
  const jeu=function(cotes, pos, note, sens){
    out.push({cotes:Object.assign({}, d, {Lb:+R.a.toFixed(3)}, cotes), place:sens?{pos:pos, sens:sens}:{pos:pos}, note:note});
  };
  const ou={centre:"centré", debut:"au début de la zone", fin:"en bout de zone"};
  if(motif==="monopole"){
    /* La ligne : trois épaisseurs de substrat sous la masse, le port au bout. La
       masse est celle de la carte, bien plus grande que celle du gabarit : le brin
       mesuré (1,29 quart d'onde) est donc aussi proposé plus court. */
    const Lg=+Math.max(3*c.h, 3).toFixed(2);
    [[1, 1, "centre"], [0.85, 1, "centre"], [1, 0.5, "centre"], [0.85, 0.5, "debut"], [0.72, 1, "fin"]].forEach(function(v){
      const Lm=+(d.Lm*v[0]).toFixed(3), wr=+Math.max(d.wr*v[1], 0.3).toFixed(3);
      jeu({Lm:Lm, wr:wr, Lg:Lg}, v[2], "brin "+rechNb(Lm)+" × "+rechNb(wr)+" mm, "+ou[v[2]]);
    });
  }else if(motif==="ifa"){
    /* La hauteur est bornée par la profondeur de la zone ; le bras rend au développé ce qu'elle perd. */
    const hmax=Math.min(d.ha, R.p-RECH_JEU-d.wb/2-0.01);
    [[1, 1, 1, "debut"], [0.7, 1, 1, "debut"], [1, 0.67, 1, "debut"], [0.5, 1, 1, "fin"],
     [1, 1, 1.5, "centre"], [0.7, 0.67, 1, "fin"]].forEach(function(v){
      const ha=+(hmax*v[0]).toFixed(3), wb=+(d.wb*v[2]).toFixed(3);
      const La=+(d.La+(d.ha-ha+(wb-d.wb)/2)*CON_IFA_K_BRAS).toFixed(3), e=+(d.d*v[1]).toFixed(3);
      jeu({La:La, ha:ha, d:e, wb:wb, wf:wb, masseTop:0, viasCouture:0, Lg:+(d.ed+d.sc+5).toFixed(2)}, v[3],
          "bras "+rechNb(La)+" mm à "+rechNb(ha)+" mm de la masse, écart "+rechNb(e)+" mm, piste "+rechNb(wb)+" mm, "+ou[v[3]]);
    });
  }else if(motif==="mifa"){
    const Lmax=R.a-2*RECH_JEU-d.wb-0.01, Lx0=+Math.min(d.Lx, Lmax).toFixed(3);
    const quart=CON_C0/(4*f*Math.sqrt(c.eeffAir));
    const Lx1=+Math.min(quart*0.55, Lmax).toFixed(3);
    [[Lx0, 2, 1, "debut"], [Lx0, 3, 1, "debut"], [Lx1, 2, 1, "debut"], [Lx1, 3, 0.7, "fin"],
     [Lx0, 4, 0.7, "centre"], [Lx1, 4, 0.5, "debut"]].forEach(function(v){
      const ha=+(d.ha*v[2]).toFixed(3);
      jeu({Lx:v[0], n:v[1], ha:ha, kd:100, Lg:+(Math.max(d.ed, d.sc)+5).toFixed(2)}, v[3],
          "empreinte "+rechNb(v[0])+" mm en "+v[1]+" replis à "+rechNb(ha)+" mm de la masse, "+ou[v[3]]);
    });
  }else if(motif==="brin"){
    /* Pied + brin = le quart d'onde mesuré du gabarit. Ce qui varie : la hauteur du
       pied et l'inclinaison, jusqu'à ce que la hauteur de la zone permet. */
    const r=d.d/2, T=d.L+d.h, Lg=d.wp+5;
    const brin=function(hp, incl, pos, note){
      const cotes={L:+(T-hp).toFixed(3), h:+hp.toFixed(3), incl:incl, Lg:Lg};
      jeu(cotes, pos, note+", vers le bord de la carte, pied "+rechNb(hp)+" mm, fil de "+rechNb(T)+" mm");
      if(incl<90)jeu(cotes, "debut", note+", le long du bord de masse, pied "+rechNb(hp)+" mm, fil de "+rechNb(T)+" mm", "long");
    };
    const hp=Math.min(d.h, h-r-0.05), L=T-hp;
    if(hp>=1){
      const imax=Math.floor(Math.asin(Math.min(1, (h-r-hp-0.05)/L))*180/Math.PI);
      if(imax>=90)brin(hp, 90, "centre", "vertical");
      if(imax>=15&&imax<90)brin(hp, imax, "centre", "incliné de "+imax+"° (toute la hauteur de la zone)");
      if(imax>45)brin(hp, 45, "centre", "incliné de 45°");
      brin(hp, 0, "centre", "couché");
      if(hp>2)brin(1.5, 0, "debut", "couché, pied bas");
      if(imax>=20&&imax<90)brin(hp, Math.round(imax/2), "fin", "incliné de "+Math.round(imax/2)+"°");
    }else out.raison="hauteur de zone "+rechNb(h)+" mm : pas de place pour le pied d'un fil";
  }else if(motif==="helice"){
    const r=d.d/2, Lq=CON_C0/(4*f), air=conFilAir(c), Lg=d.wp+5;
    [5, 3, 8].forEach(function(D){
      [90, 0].forEach(function(incl){
        /* Couchée, l'hélice tourne autour d'un axe à la hauteur du pied : il faut la tenir au-dessus de la carte. */
        const hp=incl?d.h:Math.max(d.h, D/2+r+0.5), p=+(D/2.5).toFixed(3);
        const N=+((Lq-conHeliceLeff(hp, D, 0, f, air))/conHeliceSpire(D, f)).toFixed(2);
        const cotes={N:N, D:D, p:p, h:+hp.toFixed(3), incl:incl, Lg:Lg};
        const note=rechNb(N)+" spires ⌀ "+D+" mm, "+(incl?"debout, haute de "+rechNb(hp+N*p):"couchée, longue de "+rechNb(N*p))+" mm";
        jeu(cotes, "centre", incl?note:note+", vers le bord de la carte");
        if(!incl)jeu(cotes, "debut", note+", le long du bord de masse", "long");
      });
    });
  }else if(motif==="cms"){
    /* Le brin sous la céramique : son quart d'onde se compte dans la moyenne des
       deux permittivités sous le bloc, dans (εr+1)/2 au-delà.
       shortcut: règle de mélange grossière, c'est le réaccord qui la rattrape ;
       à remplacer par le modèle du fabricant quand la référence est connue. */
    const b=spec.cms||{}, Lq=CON_C0/(4*f), nc=Math.sqrt((c.er+(+b.er||1))/2), na=Math.sqrt(c.eeffAir);
    const Lm0=(b.L*nc>=Lq)?Lq/nc:b.L+(Lq-b.L*nc)/na;
    const Lg=+Math.max(3*c.h, 3).toFixed(2);
    [[1, 0.6, "centre"], [0.85, 0.6, "centre"], [0.7, 0.6, "centre"], [1.2, 0.6, "centre"], [1, 0.3, "debut"], [0.7, 0.3, "fin"]].forEach(function(v){
      const Lm=+(Lm0*v[0]).toFixed(3), wr=+Math.max(b.W*v[1], 0.2).toFixed(3);
      jeu({Lm:Lm, wr:wr, Lg:Lg}, v[2], "bloc "+rechNb(b.L)+" × "+rechNb(b.W)+" × "+rechNb(b.H)+" mm, εr "+rechNb(b.er)+
          ", sur un brin de "+rechNb(Lm)+" × "+rechNb(wr)+" mm, "+ou[v[2]]+" — modèle générique, à recaler sur la fiche du fabricant");
    });
  }
  return out;
}

function rechCandidats(carte, spec){
  const technos=(spec.technos||[]).filter(t=>RECH_MOTIFS[t]);
  const max=Math.max(0, Math.floor(+spec.essais||0));
  const refus=[];
  /* Par techno, les jeux qui TIENNENT, motifs alternés : la variété d'abord. */
  const files=technos.map(function(techno){
    const parMotif=RECH_MOTIFS[techno].map(function(motif){
      let jeux=[];
      try{ jeux=rechAvec(carte, spec, c=>rechJeux(motif, carte, spec, c)); }
      catch(e){ refus.push(RECH_NOMS[motif]+" : "+e.message); return []; }
      const bons=[], vus=new Set();
      let raison=jeux.raison||"";
      jeux.forEach(function(j){
        const cand={techno:techno, motif:motif, nom:RECH_NOMS[motif], cotes:j.cotes, place:j.place,
                    accord:RECH_ACCORD[motif], note:j.note};
        const cle=JSON.stringify([j.cotes, j.place]);
        if(vus.has(cle))return;
        vus.add(cle);
        try{ rechTracer(carte, cand, spec); bons.push(cand); }
        catch(e){ if(!raison)raison=e.message; }
      });
      if(!bons.length)refus.push(raison.indexOf(RECH_NOMS[motif])===0?raison:RECH_NOMS[motif]+" : "+(raison||"aucun jeu de cotes"));
      return bons;
    });
    const file=[];
    for(let i=0; parMotif.some(l=>i<l.length); i++)parMotif.forEach(l=>{ if(i<l.length)file.push(l[i]); });
    return file;
  });
  const out=[];
  for(let i=0; out.length<max&&files.some(l=>i<l.length); i++)
    files.forEach(l=>{ if(i<l.length&&out.length<max)out.push(l[i]); });
  out.forEach((cand, i)=>{ cand.id="c"+String(i+1).padStart(2, "0"); });
  const z=carte.zone, R=rechRepere(carte);
  const vides=technos.filter((t, i)=>!files[i].length);
  const dit="zone de "+rechNb(R.a)+" × "+rechNb(R.p)+" mm, haute de "+rechNb(z.h)+" mm, à "+
            rechNb((spec.f1+spec.f2)/2e9)+" GHz";
  if(!technos.length)out.raison="Aucune technologie permise dans le cahier des charges.";
  else if(!out.length&&max>0)out.raison="Aucun motif ne tient dans la "+dit+" — "+refus.join(" ; ")+".";
  else if(vides.length)out.raison="Aucun candidat « "+vides.join(" », « ")+" » dans la "+dit+" — "+refus.join(" ; ")+".";
  return out;
}

/* ==========================================================================
   Poser un candidat : les gestes de campPoser, sur la carte du client
   ========================================================================== */
function rechPoser(carte, cand, spec){
  conEntrer();
  CON.pile=rechClone(carte.pile);
  CON.uid=1+CON.pile.reduce((m, e)=>Math.max(m, e.uid||0), 0);
  CON.modele="";
  CON.coucheActive=conPremierCuivre();
  CON.demarrage=false;
  const f=(spec.f1+spec.f2)/2;
  CON.fcible=f;
  const t=rechTracer(carte, cand, spec);       // lève avant d'avoir rien effacé du dessin
  /* Ce que fait conGabaritDebut, SAUF rallumer le champ lointain : c'est
     rechReglages (42-recherche.js) qui décide de la phase. */
  CON.elements=[]; CON.sel=-1; CON.courant=null;
  CON.carte.L=carte.L; CON.carte.W=carte.W;
  ANT.bande.f1=spec.f1*0.85; ANT.bande.f2=spec.f2*1.15; ANT.bande.fcible=f;
  conRoleSeconde("gnd");
  /* Ce n'est plus le motif pur : ses cotes ne se balayent pas, sa fiche ne vaut plus. */
  CON.gabarit=null; CON.gabaritP={}; CON.gabaritTouche={}; CON.calcul=null;
  const cu=conCuivres(), uid={haut:cu[0].e.uid, bas:cu[1].e.uid};
  CON.elements.push(conArrondir(gRect(uid.bas, "GND", 0, 0, carte.L, carte.W)));
  CON.elements.push(conArrondir(gRect(uid.bas, "", t.trou.x1, t.trou.y1, t.trou.x2, t.trou.y2, true)));
  t.elements.forEach(function(el){ el.cu=uid[el.cu]!=null?uid[el.cu]:uid.haut; CON.elements.push(el); });
  conPoser(t.port, t.ligne, null, t.fils);
  if(t.boite){
    /* Le bloc céramique, posé sur la face du dessus. Priorité sous celle du cuivre : il ne l'efface pas. */
    const zc=+CON.pile.slice(CON.pile.findIndex(e=>e.k==="cu")+1).reduce((s, e)=>s+(e.k==="cu"?0:e.ep), 0).toFixed(4);
    ANT.primitives.push({nom:"céramique CMS (modèle générique)", type:"boite", materiau:"dielectrique",
                         er:+spec.cms.er, df:+spec.cms.df||0.001, priorite:5, motif:true,
                         a:[+t.boite.x1.toFixed(4), +t.boite.y1.toFixed(4), zc],
                         b:[+t.boite.x2.toFixed(4), +t.boite.y2.toFixed(4), +(zc+t.boite.H).toFixed(4)]});
  }
  if(typeof antPiecesRelire==="function"){
    ANT.pieces=antPiecesRelire(rechClone(carte.pieces||[]));
    ANT.carte3d={position:[0, 0, 0], rotation:[0, 0, 0]};
  }
  ANT.ports.forEach(p=>{ p.msl=false; });
  if(ANT.balayage)ANT.balayage.actif=false;
  CON.outil="select";
  conAppliquer(true);
}

/* ==========================================================================
   Le réaccord d'un finaliste
   --------------------------------------------------------------------------
   Sa cote de résonance × f0/f_cible : mesuré trop haut, on l'allonge. `carte`
   et `spec` sont ceux de la recherche en cours quand ils ne sont pas donnés.
   ========================================================================== */
function rechAccorder(cand, f0, fcible, carte, spec){
  const k=f0/fcible;
  if(!(k>0)||!isFinite(k)||!cand||cand.cotes[cand.accord]==null)return null;
  const n=rechClone(cand);
  n.id=cand.id+"r";
  n.cotes[n.accord]=+(cand.cotes[cand.accord]*k).toFixed(3);
  n.note=cand.note+" — réaccordé ("+conSymbole({id:n.accord})+" × "+rechNb(k)+")";
  carte=carte||(typeof RECH!=="undefined"?RECH.carte:null);
  spec=spec||(typeof RECH!=="undefined"?RECH.spec:null);
  /* Sans carte, rien à vérifier ici : rechPoser, lui, refusera ce qui déborde. */
  if(carte&&spec){
    try{ rechTracer(carte, n, spec); }catch(_){ return null; }
  }
  return n;
}
