"use strict";
/* =============================================================================
   Antenne openEMS — 41-candidats.js
   La recherche automatique d'antenne, deuxième partie : LES CANDIDATS. De la
   carte du client et de la zone dessinée dessus (40-cahier.js), ce fichier
   tire la « carte équivalente », la liste des motifs à essayer, et sait en
   poser un en mode conception, prêt à simuler (42-recherche.js enchaîne).

   LES MOTIFS IMPRIMÉS ET LES FILS NE SONT PAS INVENTÉS ICI. Ce sont les
   gabarits de 22-antennes.js — monopôle, IFA, MIFA, brin coudé, hélice —
   tracés par LEUR `tracer()`, avec leurs cotes. Ce fichier ne fait que trois
   choses à leur tracé : il jette la masse du gabarit (la masse est la carte
   du client), il tourne le reste par quarts de tour pour que le bord de masse
   du gabarit tombe sur le bord intérieur de la zone, et il le glisse le long
   de ce bord.

   TROIS MOTIFS SONT TRACÉS ICI, faute de gabarit (RECH_PROPRES) : la puce CMS
   à l'empreinte de sa fiche, la fente quart d'onde dans la masse et la tôle
   pliée. Leurs cotes de départ sont les formules d'usage, dites
   à côté de chacune ; c'est le réaccord qui les rattrape.

   LES TECHNOLOGIES DES AUTRES FICHIERS (film collé, métallisation du boîtier :
   44-antennes-boitier.js) entrent par RECH_MOTIFS_PLUS : elles rendent leurs
   candidats, posent leur antenne et la réaccordent elles-mêmes.

   LA MASSE est sur la DEUXIÈME couche de cuivre — celle contre laquelle
   `conPoser` pose le port —, la zone en découpe : le VRAI CONTOUR de la masse
   d'une carte importée (rechMasseDeCarte), à défaut un rectangle L × W.
   shortcut: une seule couche de masse et aucun routage repris de la carte du
   client ; à reprendre le jour où la carte équivalente ne suffit plus.

   CE QUI EST « DANS LA ZONE ». Les motifs imprimés rayonnent dans la zone et
   s'alimentent par un pied de quelques millimètres qui entre dans la masse
   (ligne du monopôle, décroché et court-circuit des F inversés) : ce pied-là
   est hors zone, sur la carte, et il est compté (`pied`). Les antennes en
   volume (fils) sont ENTIÈREMENT dans la zone, pastille comprise : la masse
   avance alors sous la pastille, de sa largeur.
   ZONE STRICTE (spec.stricte) : le motif imprimé est avancé de son pied, comme
   un fil de sa pastille — tout son cuivre est dans la zone, la masse avance
   dessous d'autant — et ce qui ne peut pas l'être (fente qui sort de la zone,
   alimentation d'une puce CMS) est rejeté : `pied` vaut toujours 0.

   LES PIÈCES. Ce qui dépasse de la carte (fil, bloc) est échantillonné
   en points, et un candidat dont un point tombe DANS la matière d'une pièce
   est rejeté (rechCollision : parité des traversées, le boîtier est creux).
   shortcut: des points, pas des volumes — une paroi plus mince que le pas
   d'échantillonnage (0,5 mm sur un fil, 1 mm dans un bloc) peut passer entre
   deux points ; à reprendre par un vrai test segment-triangle si cela arrive.
   ============================================================================= */

const RECH_JEU=0.2;          // mm de garde entre le cuivre du motif et le bord de la zone
const RECH_BORD_TOL=0.05;    // mm : en deçà, la zone « touche » le bord de la carte
const RECH_BORD_PRES=1.5;    // mm : une zone tirée à la main aussi près du bord y va ; moins de masse que cela derrière elle n'en est pas une
const RECH_BORDS=["haut", "bas", "gauche", "droite"];
const RECH_MOTIFS={
  pcb:["ifa", "mifa", "monopole"],
  fil:["brin", "helice", "pifa"],
  cms:["cms"],
  fente:["fente"]
};
const RECH_PISTES_FINES=[0.5, 0.3, 0.2];   // mm : les largeurs des méandres d'une petite zone
const RECH_FINES_SI=3;                    // essayées tant que moins de MIFA que cela tiennent
const RECH_NOMS={monopole:"Monopôle imprimé", ifa:"F inversé (IFA)", mifa:"F inversé à méandres (MIFA)",
                 brin:"Brin coudé (fil)", helice:"Hélice (fil)", pifa:"Tôle pliée (PIFA)", cms:"Céramique CMS (empreinte de la fiche, rayonnant générique)",
                 fente:"Fente quart d'onde dans la masse"};
/* LE SECOND BRIN D'UN F INVERSÉ. 1,6 GHz, piste de 0,25 mm, carte réelle (01/01/2027) : 0,75 fois le développé de l'antenne, à 1,4 mm du court-circuit,
   il fait passer le pire S11 à ± 2 % en fréquence de −6,5 à −10,1 dB, une bobine en série comprise. */
const RECH_SECOND_L=0.753, RECH_SECOND_ECART=0.029;      // × le développé ha + La ; × le quart d'onde
const RECH_PIED_MONO=1.5;       // mm de brin à la largeur de la ligne avant qu'il s'élargisse
/* La cote que le réaccord multiplie par f0/f_cible : celle qui fixe la résonance. */
const RECH_ACCORD={monopole:"Lm", ifa:"La", mifa:"kd", brin:"L", helice:"N", pifa:"Lp", cms:"Lm", fente:"Ls"};
/* Le pas, le long du bord, d'un motif glissé jusqu'à la masse de la carte (mm), et ce qu'il lui
   faut de masse de part et d'autre de son port et de ses vias. */
const RECH_GLISSE=0.25, RECH_GLISSE_GARDE=0.4;
/* Les technologies venues d'ailleurs (44-antennes-boitier.js). Chaque entrée :
   {techno, candidats(carte, spec) → [candidats sans id] (la liste peut porter
   une `raison`), poser(carte, cand, spec) — l'antenne SEULE, rechPoserBase est
   déjà passé —, accorder(cand, k, carte, spec) → candidat | null, k = f0/f_cible}. */
const RECH_MOTIFS_PLUS=[];
function rechPlus(techno){ return RECH_MOTIFS[techno]?null:RECH_MOTIFS_PLUS.find(e=>e.techno===techno)||null; }

function rechClone(o){ return JSON.parse(JSON.stringify(o)); }
function rechNb(v){ return String(+(+v).toFixed(2)).replace(".", ","); }
/* Le dessus de la carte, compté de son dessous : là où se pose ce qui dépasse. */
function rechZHaut(pile){
  return +pile.slice(pile.findIndex(e=>e.k==="cu")+1).reduce((s, e)=>s+(e.k==="cu"?0:e.ep), 0).toFixed(4);
}

/* ==========================================================================
   La carte équivalente
   ========================================================================== */
/* L'empilage d'une carte importée, au format CON.pile : les cuivres de LT.cu,
   et entre deux voisins UN diélectrique à l'épaisseur et la permittivité que
   ltPreparer a retenues (fichier ou saisie). Rien n'est supposé : une valeur
   de repli ferait une antenne accordée sur un substrat qui n'existe pas. */
/* L'EMPILAGE DE LA CARTE ÉQUIVALENTE, lu dans LT : le cuivre du dessus (l'antenne), puis la PREMIÈRE
   couche de masse sous lui, le plan contre lequel l'antenne travaille — le port y descend, la masse
   y est posée (rechPoserBase), la ligne d'alimentation s'y calcule (conSubstrat : le second cuivre).
   Les couches de signal ENTRE les deux sont dégagées sous l'antenne : leur cuivre ne compte pas,
   leurs diélectriques sont fusionnés. Ce qui est DERRIÈRE le plan, le simulateur ne le voit pas
   (structure.rs, _masse_cachee) ; ces couches restent, pour l'épaisseur.
   CE QUE LE FICHIER NE DIT PAS EST SUPPOSÉ, ET DIT : épaisseurs absentes → l'empilage FR-4 de
   1,6 mm du catalogue pour ce nombre de couches ; permittivité absente → FR-4 (LT_ER) ; aucune
   couche déclarée masse → la couche 2, comme sur presque toutes les cartes.
   → {pile, ref : nom de la couche de masse, hyp : la phrase à montrer, "" si rien n'est supposé} */
function rechPileDeCarte(){
  if(!LT.cu||LT.cu.length<2)
    throw new Error("Empilage incomplet : il faut au moins deux couches de cuivre, une pour l'antenne et une pour la masse.");
  const n=LT.cu.length, hyp=[];
  const m=typeof CON_MODELES!=="undefined"?CON_MODELES.find(x=>x.n===n&&/^fr4-/.test(x.id)&&x.cible===1.6):null;
  const gaps=LT.cu.slice(1).map(function(_, i){
    const g=LT.gap[i]||{};
    return {t:g.t>0?g.t:(m?m.die[i].ep:+(1.53/(n-1)).toFixed(3)), sansT:!(g.t>0),
            er:g.erSrc&&g.er>0?g.er:LT_ER, sansEr:!g.erSrc, df:g.df>0?g.df:LT_DF};
  });
  if(gaps.some(g=>g.sansT))hyp.push("épaisseurs de diélectrique absentes du fichier, celles d'un « "+(m?m.nom:n+" couches · FR-4 1,6 mm")+" »");
  if(gaps.some(g=>g.sansEr))hyp.push("permittivité absente, FR-4 (εr "+String(LT_ER).replace(".", ",")+")");
  let r=LT.cu.findIndex((c, i)=>i>=1&&c.plan);
  if(r<0){ r=1; hyp.push("aucune couche déclarée masse, « "+LT.cu[1].nom+" » (couche 2)"); }
  const die=function(a, b, nom){                // les intervalles a … b−1 fusionnés
    const g=gaps.slice(a, b), t=g.reduce((s, x)=>s+x.t, 0);
    return {k:"die", uid:0, nom:nom, sorte:"core", ep:+t.toFixed(4), mat:"fr4",
            er:+(g.reduce((s, x)=>s+x.t*x.er, 0)/t).toFixed(4), df:+(g.reduce((s, x)=>s+x.t*x.df, 0)/t).toFixed(5)};
  };
  const cu=(c, role)=>({k:"cu", uid:0, nom:c.nom, ep:c.ep, role:role, mat:"cuivre"});
  const pile=[cu(LT.cu[0], "signal"), die(0, r, "diélectrique 1"), cu(LT.cu[r], "gnd")];
  for(let i=r+1; i<n; i++)pile.push(die(i-1, i, "diélectrique "+i), cu(LT.cu[i], LT.cu[i].plan?"gnd":"signal"));
  pile.forEach((e, i)=>{ e.uid=i+1; });
  return {pile:pile, ref:LT.cu[r].nom,
          hyp:hyp.length?"La recherche d'antenne suppose : "+hyp.join(" ; ")+". Complétez l'étape « L'empilage » si la carte diffère.":""};
}

/* LA VRAIE MASSE D'UNE CARTE IMPORTÉE : les versements du net de masse sur la couche que la
   carte équivalente prend pour sa masse (`nom`, la première sous l'antenne), en mm dans son repère, avec leurs
   trous d'au moins RECH_MASSE_TROU mm de long (une fente ; le dégagement d'un via ne change
   rien au rayonnement). MESURÉ sur openEMS, carte en L à 2,45 GHz : le même F inversé résonne
   à 2354 MHz sur le rectangle plein et à 2660 MHz sur la carte réelle — la recherche triait ses
   candidats sur une masse qui n'existe pas.
   → [{o:[[x, y]…], t:[[[x, y]…]…]}], ou null : masse non désignée, absente de cette couche,
   ou rectangle plein de l'emprise — rechPoserBase pose alors le rectangle, comme avant.
   shortcut: le substrat reste le rectangle L × W (du diélectrique là où la carte est échancrée)
   et seuls les versements comptent, pas les pistes de masse ; à reprendre si l'écart entre carte
   équivalente et carte réelle reste grand sur une carte échancrée.
   shortcut: au-delà de RECH_MASSE_PTS sommets on garde le rectangle (l'état de la recherche est
   gardé dans le navigateur, dessin de chaque finaliste compris) ; simplifier le contour le jour
   où une carte le dépasse. */
const RECH_MASSE_TROU=2;
const RECH_MASSE_PTS=3000;
function rechMasseDeCarte(k, ox, oy, L, W, nom){
  const m=V.modele||{}, n=typeof ANT!=="undefined"?ANT.netMasse:-1, c=(m.couches||[]).indexOf(nom||LT.cu[1].nom);
  if(!(n>=0)||c<0)return null;
  const pts=function(plat){
    const o=[];
    for(let i=0; i+1<plat.length; i+=2)o.push([+(plat[i]*k-ox).toFixed(4), +(plat[i+1]*k-oy).toFixed(4)]);
    if(o.length>3&&o[0][0]===o[o.length-1][0]&&o[0][1]===o[o.length-1][1])o.pop();      // contour refermé par le fichier
    return o;
  };
  const long=function(q){ const xs=q.map(v=>v[0]), ys=q.map(v=>v[1]);
                          return Math.max(Math.max.apply(null, xs)-Math.min.apply(null, xs), Math.max.apply(null, ys)-Math.min.apply(null, ys)); };
  const aire=q=>Math.abs(q.reduce((s, v, i)=>s+v[0]*q[(i+1)%q.length][1]-q[(i+1)%q.length][0]*v[1], 0))/2;
  const out=[];
  let nb=0;
  (m.plans||[]).forEach(function(g){
    if(g.c!==c||g.n!==n)return;
    (g.g||[]).forEach(function(ct){
      if(!ct.o||ct.o.length<6)return;
      const v={o:pts(ct.o), t:(ct.t||[]).filter(t=>t.length>=6).map(pts).filter(t=>long(t)>=RECH_MASSE_TROU)};
      nb+=v.o.length+v.t.reduce((s, t)=>s+t.length, 0);
      out.push(v);
    });
  });
  if(!out.length||nb>RECH_MASSE_PTS)return null;
  if(out.length===1&&!out[0].t.length&&aire(out[0].o)>=L*W*(1-1e-6))return null;
  return out;
}

/* Y a-t-il de la masse en (x, y) ? Toujours, tant que la carte équivalente a son rectangle plein. */
function rechSurMasse(carte, x, y){
  if(!carte.masse)return true;
  const dans=function(q){
    let d=false;
    for(let i=0, j=q.length-1; i<q.length; j=i++)
      if((q[i][1]>y)!==(q[j][1]>y)&&x<(q[j][0]-q[i][0])*(y-q[i][1])/(q[j][1]-q[i][1])+q[i][0])d=!d;
    return d;
  };
  return carte.masse.some(v=>dans(v.o)&&!v.t.some(dans));
}

/* D'UNE ZONE DESSINÉE POINT PAR POINT, LE PLUS GRAND RECTANGLE OÙ POSER L'ANTENNE : posé contre un
   bord de la carte, avec de la masse en face. `pts` en mm depuis le coin de la carte L × W. Un
   quadrillage passe par tous les sommets (exact pour un contour à angles droits) et tous les 1/48
   (approché, par l'intérieur, sur une oblique) ; un rectangle est une suite de cases vides de tout bord.
   → {x1, y1, x2, y2, pts : le contour collé aux bords de la carte} ou null.
   shortcut: les motifs restent taillés pour UN rectangle, le plus grand en surface ; essayer les
   suivants, ou plier l'antenne dans l'équerre, le jour où une zone en L refuse tous les motifs. */
function rechZoneUtile(pts, L, W){
  const colle=(v, max)=>v<=RECH_BORD_PRES?0:max-v<=RECH_BORD_PRES?max:v;
  const P=pts.map(q=>[colle(q[0], L), colle(q[1], W)]), n=P.length;
  const axe=function(k){
    const v=P.map(q=>q[k]), a=Math.min(...v), b=Math.max(...v);
    for(let i=1; i<48; i++)v.push(a+(b-a)*i/48);
    return Array.from(new Set(v)).sort((x, y)=>x-y);
  };
  const X=axe(0), Y=axe(1);
  const vide=function(x1, y1, x2, y2){
    const cx=(x1+x2)/2, cy=(y1+y2)/2, e=1e-7;
    let dans=false;
    for(let i=0; i<n; i++){
      const p=P[i], q=P[(i+1)%n];
      if((p[1]>cy)!==(q[1]>cy)&&cx<p[0]+(q[0]-p[0])*(cy-p[1])/(q[1]-p[1]))dans=!dans;
      let t0=0, t1=1;                          // le morceau de l'arête qui est dans la case ouverte
      for(const [o, d, lo, hi] of [[p[0], q[0]-p[0], x1+e, x2-e], [p[1], q[1]-p[1], y1+e, y2-e]]){
        if(!d){ if(o<=lo||o>=hi)t1=-1; continue; }
        t0=Math.max(t0, Math.min((lo-o)/d, (hi-o)/d)); t1=Math.min(t1, Math.max((lo-o)/d, (hi-o)/d));
      }
      if(t0<t1)return false;
    }
    return dans;
  };
  const libre=X.slice(1).map((x, i)=>Y.slice(1).map((y, j)=>vide(X[i], Y[j], x, y)));
  let best=null;
  for(const enX of [true, false])for(const fin of [true, false]){      // haut, bas, droite, gauche
    const U=enX?X:Y, V=enX?Y:X, max=enX?W:L, m=V.length-1;
    if(fin?V[m]!==max:V[0]!==0)continue;
    const prof=U.slice(1).map(function(_, i){
      let k=0;
      while(k<m&&(enX?libre[i][fin?m-1-k:k]:libre[fin?m-1-k:k][i]))k++;
      return k;
    });
    for(let i=0; i<prof.length; i++)for(let j=i, k=m; j<prof.length&&(k=Math.min(k, prof[j]))>0; j++){
      const v1=fin?V[m-k]:0, v2=fin?max:V[k], aire=(U[j+1]-U[i])*(v2-v1);
      if((fin?v1:max-v2)<=RECH_BORD_PRES||(best&&aire<=best.aire+1e-6))continue;
      best=enX?{aire:aire, x1:U[i], y1:v1, x2:U[j+1], y2:v2}:{aire:aire, x1:v1, y1:U[i], x2:v2, y2:U[j+1]};
    }
  }
  return best&&{x1:best.x1, y1:best.y1, x2:best.x2, y2:best.y2, pts:P};
}

/* Le contour de la zone, du bord de la carte jusqu'à `v0` mm au-dessus du bord intérieur du
   rectangle de l'antenne : au-delà la masse reste, pour que son bord soit droit sous le motif. Seul
   le morceau de l'antenne est rendu. → [[x, y]…] */
function rechContourCoupe(carte, v0){
  const z=carte.zone, b=carte.bord, enX=b==="haut"||b==="bas", k=enX?1:0;
  const ligne={haut:z.y1, bas:z.y2, gauche:z.x2, droite:z.x1}[b]+(b==="haut"||b==="droite"?v0:-v0);
  /* coupé 0,14 µm à côté de la ligne, puis ramené dessus : deux bords confondus, polyIntersection ne sait pas */
  const g=ligne+(b==="haut"||b==="droite"?1.37e-4:-1.37e-4), r=[-1, -1, carte.L+1, carte.W+1];
  r[{haut:1, bas:3, gauche:2, droite:0}[b]]=g;
  const cx=enX?(z.x1+z.x2)/2:(ligne+(b==="gauche"?0:carte.L))/2, cy=enX?(ligne+(b==="haut"?carte.W:0))/2:(z.y1+z.y2)/2;
  const m=(polyIntersection([].concat(...z.pts), [r[0], r[1], r[2], r[1], r[2], r[3], r[0], r[3]])||[]).find(p=>mdlDansPoly(p, cx, cy));
  if(!m)throw new Error("Le contour de la zone d'antenne ne se laisse pas découper : redessinez-le.");
  const out=[];
  for(let i=0; i<m.length; i+=2){
    const p=[+m[i].toFixed(4), +m[i+1].toFixed(4)];
    if(Math.abs(p[k]-ligne)<1e-3)p[k]=+ligne.toFixed(4);
    out.push(p);
  }
  return out;
}

/* LA LIGNE RF DÉJÀ SUR LA CARTE, quand le client n'a pas dessiné de zone pour elle : les fentes et la tôle pliée doivent
   savoir où elle arrive pour s'y raccorder. C'est la piste du dessus, hors masse, dont un bout est à moins de 3 mm du bord
   de la zone et qui y monte tout droit, suivie dans son alignement à travers les composants en série.
   → comme zone.ligne, {x1,y1,x2,y2,w,bout} (repère de la carte) ; null si rien n'y arrive, ou si deux pistes prétendent à ce rôle sans qu'un nom (RF, ANT) tranche.
   shortcut: une ligne droite seulement ; une ligne coudée se dessine à l'étape « La zone ». */
const RECH_ARRIVEE_MM=3;
function rechArrivee(carte, k){
  const m=V.modele||{}, masse=typeof ANT!=="undefined"?ANT.netMasse:-1, cu=(m.couches||[]).indexOf((carte.pile.find(e=>e.k==="cu")||{}).nom), R=rechRepere(carte), o=carte.origine;
  if(!(masse>=0)||cu<0)return null;
  const segs=[];
  (m.pistes||[]).forEach(function(p){
    if(p.c!==cu||p.n===masse)return;
    for(let i=0; i+3<p.p.length; i+=2){
      const a=R.inv(p.p[i]*k-o[0], p.p[i+1]*k-o[1]), b=R.inv(p.p[i+2]*k-o[0], p.p[i+3]*k-o[1]);
      if(Math.abs(a[0]-b[0])<0.05)segs.push({n:p.n, w:p.w*k, u:a[0], v1:Math.min(a[1], b[1]), v2:Math.max(a[1], b[1])});
    }
  });
  let bouts=segs.filter(s=>s.v2-s.v1>0.5&&s.v2>-RECH_ARRIVEE_MM&&s.v1<0&&s.u>0&&s.u<R.a);
  const nommes=bouts.filter(s=>/rf|ant/i.test((m.nets||[])[s.n]||""));
  if(nommes.length)bouts=nommes;
  if(!bouts.length||bouts.some(s=>Math.abs(s.u-bouts[0].u)>0.05))return null;
  const w=+bouts[0].w.toFixed(3), u=bouts[0].u;
  let v1=Math.min(...bouts.map(s=>s.v1));
  /* les morceaux du même alignement, 2 mm d'écart au plus entre eux (un composant en série) */
  for(let mieux=true; mieux;){
    mieux=false;
    segs.forEach(s=>{ if(Math.abs(s.u-u)<0.05&&s.v2>=v1-2&&s.v1<v1-1e-6){ v1=s.v1; mieux=true; } });
  }
  const r=R.rect(u-w/2-1, v1-w/2-RECH_JEU, u+w/2+1, 0), n4=v=>+v.toFixed(4);
  return {x1:n4(r.x1), y1:n4(r.y1), x2:n4(r.x2), y2:n4(r.y2), w:w, bout:{haut:"bas", bas:"haut", gauche:"droite", droite:"gauche"}[carte.bord]};
}
/* La ligne à laquelle se raccorder : celle du client, sinon celle trouvée sur sa carte (fentes et tôle seulement : une antenne imprimée
   sans zone de ligne garde sa place libre). */
function rechLigneRaccord(carte){ return carte.zone.ligne||carte.zone.arrivee||null; }
/* Ce que le résultat dit du raccord d'un motif qui ne part pas d'une piste : {titre, texte, ko} ; null pour les autres. */
function rechRaccordDit(cand){
  if(!cand||!RECH_PROPRES[cand.motif])return null;
  if(cand.cotes&&cand.cotes.rac>0)return {ko:false, titre:"Raccord compris.", texte:"La piste de "+rechNb(cand.cotes.rac)+" mm qui relie votre ligne à l'antenne est tracée et simulée avec elle."};
  return {ko:true, titre:"Raccord non simulé.", texte:"Aucune ligne RF n'a été trouvée jusqu'à la zone : ce résultat est celui de l'antenne alimentée à son pied. La piste qui l'y relie change ce résultat ; dessinez la zone de la ligne à l'étape 4 et relancez."};
}

function rechCarteCapturer(){
  const zs=(typeof RECH!=="undefined")?RECH.zone:null;
  if(!zs)throw new Error("Aucune zone d'antenne : dessinez-la sur la carte.");
  let L, W, pile, ox=0, oy=0, k=1, masse=null, hyp="";
  if(CON.actif){
    L=CON.carte.L; W=CON.carte.W;
    if(conCuivres().length<2)throw new Error("Empilage incomplet : il faut au moins deux couches de cuivre.");
    pile=rechClone(CON.pile);
  }else{
    if(!V.bbox||!V.modele)throw new Error("Aucune carte ouverte : importez la carte du produit, ou entrez en conception.");
    k=antKmm();
    ox=V.bbox.x1*k; oy=V.bbox.y1*k;
    L=+((V.bbox.x2-V.bbox.x1)*k).toFixed(4); W=+((V.bbox.y2-V.bbox.y1)*k).toFixed(4);
    const lu=rechPileDeCarte();
    pile=lu.pile; hyp=lu.hyp;
    masse=rechMasseDeCarte(k, ox, oy, L, W, lu.ref);
  }
  const borne=(v, max)=>+Math.min(Math.max(v, 0), max).toFixed(4);
  const z={x1:borne(zs.x1-ox, L), y1:borne(zs.y1-oy, W), x2:borne(zs.x2-ox, L), y2:borne(zs.y2-oy, W),
           h:Math.max(+zs.h||0, 0)};
  if(zs.pts){
    const u=rechZoneUtile(zs.pts.map(p=>[p[0]-ox, p[1]-oy]), L, W);
    if(!u)throw new Error("La zone d'antenne dessinée point par point ne loge aucun rectangle contre un bord de la carte, avec de la masse en face.");
    ["x1", "y1", "x2", "y2"].forEach(c=>{ z[c]=+u[c].toFixed(4); });
    z.pts=u.pts;
  }
  if(!(z.x2-z.x1>RECH_BORD_TOL)||!(z.y2-z.y1>RECH_BORD_TOL))
    throw new Error("La zone d'antenne est vide ou hors de la carte ("+rechNb(L)+" × "+rechNb(W)+" mm).");
  if(zs.ligne){
    const l=zs.ligne;
    z.ligne=Object.assign({x1:borne(l.x1-ox, L), y1:borne(l.y1-oy, W), x2:borne(l.x2-ox, L), y2:borne(l.y2-oy, W), bout:l.bout||"auto"}, l.w>0?{w:+l.w}:{});
    if(!(z.ligne.x2-z.ligne.x1>RECH_BORD_TOL)||!(z.ligne.y2-z.ligne.y1>RECH_BORD_TOL))
      throw new Error("La zone de la ligne d'excitation est vide ou hors de la carte.");
  }
  /* Le bord touché, avec DE LA MASSE EN FACE : une bande sur toute la largeur touche aussi la gauche
     et la droite, où il n'en reste pas. En coin, celui que la zone longe le plus : le motif s'étire
     le long du bord. */
  const large=z.x2-z.x1, haute=z.y2-z.y1;
  const ecart={haut:W-z.y2, bas:z.y1, gauche:z.x1, droite:L-z.x2}, face={haut:"bas", bas:"haut", gauche:"droite", droite:"gauche"};
  const touches=RECH_BORDS.filter(b=>ecart[b]<=RECH_BORD_PRES);
  const bord=touches.filter(b=>ecart[face[b]]>RECH_BORD_PRES)
    .sort((a, b)=>((b==="haut"||b==="bas")?large:haute)-((a==="haut"||a==="bas")?large:haute))[0];
  if(!bord&&touches.length)throw new Error("La zone d'antenne va d'un bord à l'autre de la carte : il ne reste pas de masse en face. Laissez du cuivre de masse d'un côté.");
  if(!bord)throw new Error("La zone d'antenne ne touche aucun bord de la carte : une antenne au milieu du cuivre ne rayonne pas. Étendez-la jusqu'à un bord.");
  if(bord==="haut")z.y2=W; else if(bord==="bas")z.y1=0; else if(bord==="gauche")z.x1=0; else z.x2=L;      // une fente doit déboucher
  if(z.pts)z.pts=rechContourCoupe({L:L, W:W, zone:z, bord:bord}, 0);
  /* Les pièces, vues de la carte et ramenées à son coin : en conception l'unité est le millimètre. */
  const pieces=(typeof antPieceRelative==="function"?ANT.pieces||[]:[]).map(function(p){
    const r=antPieceRelative(p), q=rechClone(p);
    q.position=[+(r.position[0]*k-ox).toFixed(4), +(r.position[1]*k-oy).toFixed(4), +(r.position[2]*k).toFixed(4)];
    q.rotation=r.rotation.slice();
    return q;
  });
  const carte={L:L, W:W, pile:pile, zone:z, bord:bord, pieces:pieces, origine:[+ox.toFixed(4), +oy.toFixed(4)], masse:masse, hyp:hyp};
  const arrivee=CON.actif||z.ligne?null:rechArrivee(carte, k);
  if(arrivee)z.arrivee=arrivee;
  return carte;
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
  R.inv=(x, y)=>[(x-R.o[0])*R.u[0]+(y-R.o[1])*R.u[1], (x-R.o[0])*R.v[0]+(y-R.o[1])*R.v[1]];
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
  CON.pile=carte.pile; CON.fcible=(spec.f1+spec.f2)/2/(typeof rechPetiteK==="function"?rechPetiteK(carte):1);      // la fréquence CALCULÉE qui tombera, corrigée, au centre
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
    if(conMifaHm(c, q)<0.3)throw new Error("empreinte de "+rechNb(q.Lx)+" mm : plus de méandre, c'est un IFA droit");
    if(q.Lx/q.n/2-q.wb<q.wb/2)throw new Error(q.n+" replis sur "+rechNb(q.Lx)+" mm : brins trop serrés");
    if(q.cc>0&&(q.cc>q.Lx||q.ha<q.hc+2*q.wb))throw new Error("court-circuit couché de "+rechNb(q.cc)+" mm : il toucherait le méandre");
    if(!(q.cc>0)&&q.d+q.wf/2>q.Lx)throw new Error("empreinte de "+rechNb(q.Lx)+" mm plus courte que l'écart d'alimentation");
  }else if(cand.motif==="helice"){
    if(q.N<1.5)throw new Error("moins d'une spire et demie : ce n'est plus une hélice à cette fréquence");
  }
}

/* ==========================================================================
   Les pièces : un point est-il DANS la matière ?
   --------------------------------------------------------------------------
   `points3d` en mm dans le repère de la carte équivalente, z = 0 sur la face
   du dessus. Un boîtier est creux et sa boîte englobante contient la carte :
   on compte donc, corps par corps, les triangles traversés par la demi-droite
   qui monte du point (parité), dans le repère du fichier de la pièce —
   p' = R·(p − c) + c + t s'inverse en p = Rᵀ·(p' − c − t) + c (33-pieces.js).
   Rend null, ou {piece, corps} : les noms de ce que le premier point touche.
   ========================================================================== */
function rechCollision(carte, points3d){
  const pieces=(carte&&carte.pieces)||[];
  if(!pieces.length||!points3d||!points3d.length||typeof antCorpsTab!=="function")return null;
  const zh=rechZHaut(carte.pile);
  for(const p of pieces){
    const corps=(p.corps||[]).filter(c=>c.matiere!=="ignore"&&c.boite);
    if(!corps.length)continue;
    const R=antRotation(p.rotation||[0, 0, 0]), t=p.position||[0, 0, 0];
    const b=[Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for(const c of p.corps||[])if(c.boite)for(let k=0; k<3; k++){
      b[k]=Math.min(b[k], c.boite[k]); b[k+3]=Math.max(b[k+3], c.boite[k+3]);
    }
    const ctr=[(b[0]+b[3])/2, (b[1]+b[4])/2, (b[2]+b[5])/2];      // antPieceCentre : corps ignorés compris
    for(const pt of points3d){
      const w=[pt[0]-ctr[0]-t[0], pt[1]-ctr[1]-t[1], pt[2]+zh-ctr[2]-t[2]];
      /* Décalé d'un rien : un point posé pile sur une arête ou une diagonale de
         face compterait deux triangles, ou aucun. */
      const x=R[0][0]*w[0]+R[1][0]*w[1]+R[2][0]*w[2]+ctr[0]+1.31e-4;
      const y=R[0][1]*w[0]+R[1][1]*w[1]+R[2][1]*w[2]+ctr[1]+0.73e-4;
      const z=R[0][2]*w[0]+R[1][2]*w[1]+R[2][2]*w[2]+ctr[2];
      for(const c of corps){
        const q=c.boite;
        if(x<q[0]||x>q[3]||y<q[1]||y>q[4]||z<q[2]||z>q[5])continue;
        const tab=antCorpsTab(c), P=tab.pos, I=tab.idx;
        let n=0;
        for(let i=0; i<I.length; i+=3){
          const a=3*I[i], d=3*I[i+1], e=3*I[i+2];
          const ax=P[a], ay=P[a+1], bx=P[d], by=P[d+1], cx=P[e], cy=P[e+1];
          if((x<ax&&x<bx&&x<cx)||(x>ax&&x>bx&&x>cx)||(y<ay&&y<by&&y<cy)||(y>ay&&y>by&&y>cy))continue;
          const det=(bx-ax)*(cy-ay)-(cx-ax)*(by-ay);
          if(!det)continue;
          const u=((x-ax)*(cy-ay)-(cx-ax)*(y-ay))/det, v=((bx-ax)*(y-ay)-(x-ax)*(by-ay))/det;
          if(u<0||v<0||u+v>1)continue;
          if(P[a+2]+u*(P[d+2]-P[a+2])+v*(P[e+2]-P[a+2])>z)n++;
        }
        if(n&1)return {piece:p.nom||"pièce", corps:c.nom||"corps"};
      }
    }
  }
  return null;
}

/* Les points de ce qui dépasse de la carte : l'axe des fils tous les 0,5 mm
   (et leur sommet, rayon compris), une grille au millimètre dans les blocs. */
function rechPoints(fils, prims){
  const pts=[];
  const fil=function(l, r){
    for(let i=1; i<l.length; i++){
      const a=l[i-1], b=l[i], n=Math.max(1, Math.ceil(Math.hypot(b[0]-a[0], b[1]-a[1], b[2]-a[2])/0.5));
      for(let k=(i>1?1:0); k<=n; k++)pts.push([0, 1, 2].map(j=>a[j]+(b[j]-a[j])*k/n));
    }
    const haut=l.reduce((m, q)=>q[2]>m[2]?q:m, l[0]);
    pts.push([haut[0], haut[1], haut[2]+r]);
  };
  fils.forEach(function(gen){ const tr=antFilTrace(gen); fil(tr.pts, tr.r); });
  prims.forEach(function(o){
    if(o.type==="fil"){ fil(o.pts, o.r); return; }
    const n=[0, 1, 2].map(k=>Math.min(12, Math.max(1, Math.ceil((o.b[k]-o.a[k])/1))));
    for(let i=0; i<=n[0]; i++)for(let j=0; j<=n[1]; j++)for(let k=0; k<=n[2]; k++)
      pts.push([o.a[0]+(o.b[0]-o.a[0])*i/n[0], o.a[1]+(o.b[1]-o.a[1])*j/n[1], o.a[2]+(o.b[2]-o.a[2])*k/n[2]]);
  });
  return pts;
}

/* ==========================================================================
   Les trois motifs tracés ici
   --------------------------------------------------------------------------
   Chacun rend, DANS LE REPÈRE DE LA ZONE (u le long du bord, v = 0 au bord
   intérieur, v = R.p au bord de la carte) : {formes, port, trous — les
   découpes de la masse, qui remplacent celle de la zone entière —, blocs
   {u1,v1,u2,v2,z1,z2,…}, sondes {u,v,z1,z2,r}}. L'origine en u est libre :
   rechTracer glisse le tout le long du bord.
   ========================================================================== */
const RECH_PROPRES={
  /* LA PUCE CMS, à l'empreinte de sa fiche : un dégagement de masse degL × degW
     contre le bord de la carte, le corps céramique au milieu, la pastille
     d'alimentation à un bout du corps, reliée au port posé juste derrière le
     dégagement, sur la masse. Le rayonnant est GÉNÉRIQUE : un ruban droit de
     la largeur de la pastille sous la céramique (le vrai est un méandre noyé,
     que la fiche ne donne pas) ; il est électriquement court, c'est le réseau
     d'adaptation qui l'accorde (`adapte`). */
  cms:function(R, q, spec){
    const b=spec.cms||{};
    if(!(b.L>0&&b.W>0&&b.H>0&&b.er>=1))throw new Error("bloc céramique mal défini (L, W, H, εr)");
    if(!(q.degL>0&&q.degW>0&&q.Lm>0&&q.wr>0))throw new Error("cote nulle ou négative");
    if(b.L>q.degL||b.W>q.degW-2*RECH_JEU)
      throw new Error("corps de "+rechNb(b.L)+" × "+rechNb(b.W)+" mm plus grand que le dégagement de "+rechNb(q.degL)+" × "+rechNb(q.degW)+" mm");
    const v1=R.p-q.degW, vc=R.p-q.degW/2, ua=(q.degL-b.L)/2, vp=v1-0.3-q.wr/2;
    if(ua+q.Lm>q.degL-RECH_JEU)
      throw new Error("brin de "+rechNb(q.Lm)+" mm trop long pour un dégagement de "+rechNb(q.degL)+" mm");
    return {formes:[gRect("haut", "ANTENNE", ua, vc-q.wr/2, ua+q.Lm, vc+q.wr/2),
                    gRect("haut", "ANTENNE", ua, vp-q.wr/2, ua+q.wr, vc)],
            port:{x:ua+q.wr/2, y:vp, w:q.wr, l:q.wr},
            trous:[{u1:0, v1:v1, u2:q.degL, v2:R.p}],
            blocs:[{nom:"céramique CMS (rayonnant générique)", materiau:"dielectrique", er:+b.er, df:+b.df||0.001, priorite:5,
                    u1:ua, v1:vc-b.W/2, u2:ua+b.L, v2:vc+b.W/2, z1:0, z2:+b.H}]};
  },
  /* LA FENTE : ouverte sur le bord de la carte, fermée au fond, longue d'un
     quart d'onde (Ls, comptée sur son axe). Droite, elle s'enfonce dans la
     carte ; coudée, elle tourne à 1,8 mm du bord intérieur de la zone et finit
     le long du bord. Le port est EN TRAVERS de la fente, à kp·Ls du fond : un
     ruban sur la face du dessus, soudé à la masse par un via d'un côté, le
     port vertical de l'autre.
     `rac` (mm) : la largeur du RACCORD qui monte de la ligne du client jusqu'au ruban, à 0,35 mm de la fente droite ; `foyer` est
     son arrivée, rechTracer le trace. Simulé (30/12/2026) : raccordées d'une piste de 1 mm au lieu de 2,9 (50 Ω sans masse à côté), les fentes
     tombaient de −11 à −6 et −3 dB. */
  fente:function(R, q){
    if(!(q.Ls>0&&q.ws>0&&q.wf>0&&q.kp>0&&q.kp<1))throw new Error("cote nulle ou négative");
    const la=1.6, dv=0.6, s=q.kp*q.Ls;
    if(!q.coude){
      const v1=R.p-q.Ls, vf=v1+s;
      const ur=q.rac>0?q.ws+0.35+q.rac/2:0;
      return {formes:[gRect("haut", "ANTENNE", -la, vf-q.wf/2, ur?ur+q.rac/2:q.ws+la, vf+q.wf/2), gVia("ANTENNE", -la/2, vf, dv)],
              foyer:ur?{x:ur, y:vf+q.wf/2, droit:true}:null,
              port:{x:q.ws+la/2, y:vf, w:q.wf, l:q.wf}, trous:[{u1:0, v1:v1, u2:q.ws, v2:R.p}]};
    }
    const m=la+RECH_JEU, a=R.p-m, Lb=q.Ls-a+q.ws, uf=Lb-s, wf=q.rac>0?q.rac:q.wf;
    if(a<2*q.ws)throw new Error("zone de "+rechNb(R.p)+" mm de profondeur : pas de place pour couder une fente de "+rechNb(q.ws)+" mm");
    if(Lb<3*q.ws)throw new Error("fente de "+rechNb(q.Ls)+" mm : elle tient droite, le coude n'a plus de bras");
    if(uf-wf/2<q.ws+0.5)throw new Error("port à "+rechNb(s)+" mm du fond : il tomberait dans le coude");
    return {formes:[gRect("haut", "ANTENNE", uf-wf/2, m-la, uf+wf/2, m+q.ws+la), gVia("ANTENNE", uf, m+q.ws+la/2, dv)],
            foyer:q.rac>0?{x:uf, y:m, droit:true}:null,
            port:{x:uf, y:m-la/2, w:q.wf, l:q.wf},
            /* `coin` : glissée le long du bord jusqu'à la ligne, elle reste ouverte jusqu'au bout de la zone, sans languette de masse isolée */
            trous:[{u1:0, v1:m, u2:q.ws, v2:R.p, coin:q.rac>0}, {u1:0, v1:m, u2:Lb, v2:m+q.ws}]};
  },
  /* LA TÔLE PLIÉE (PIFA) : un toit de Lp × Wp à la hauteur H au-dessus de la masse, qui reste PLEINE dessous — c'est elle qui
     cache à l'antenne le métal ou le corps placés derrière la carte. À un bout, une joue soudée large de Ws ; la patte
     d'alimentation est à ds d'elle. Le toit est poussé vers le bord de la carte. */
  pifa:function(R, q){
    if(!(q.Lp>0&&q.Wp>0&&q.Ws>0&&q.ds>0&&q.H>0))throw new Error("cote nulle ou négative");
    const w=1.2, v2=R.p-RECH_JEU-0.05-(q.rb||0), v1=v2-q.Wp;
    if(q.Ws>q.Wp)throw new Error("joue de "+rechNb(q.Ws)+" mm plus large que le toit de "+rechNb(q.Wp)+" mm");
    if(q.ds<w+0.4||q.ds+w/2>q.Lp)throw new Error("patte d'alimentation à "+rechNb(q.ds)+" mm de la joue : hors du toit, ou contre elle");
    const vf=v2-q.Ws/2, nv=Math.max(1, Math.ceil((q.Ws-0.8)/3)), formes=[gRect("haut", "GND", 0, v2-q.Ws, w, v2), gRect("haut", "ANTENNE", q.ds-w/2, vf-w/2, q.ds+w/2, vf+w/2)];
    for(let i=0; i<=nv; i++)formes.push(gVia("GND", w/2, v2-0.4-(q.Ws-0.8)*i/nv, 0.5));
    const tole=(nom, u1, a, u2, b, z1)=>({nom:nom, materiau:"metal", er:1, df:0, priorite:20, u1:u1, v1:a, u2:u2, v2:b, z1:z1, z2:q.H});
    return {formes:formes, foyer:q.rac>0?{x:q.ds, y:vf, droit:false}:null, port:{x:q.ds, y:vf, w:w, l:w}, trous:[],
            blocs:[tole("toit de la tôle", 0, v1, q.Lp, v2, q.H), tole("joue de la tôle", 0, v2-q.Ws, 0, v2, 0)],
            sondes:[{nom:"patte d'alimentation", u:q.ds, v:vf, z1:0, z2:q.H, r:0.4}]};
  }
};

/* ==========================================================================
   La ligne d'excitation dans SON couloir (zone.ligne, facultatif)
   --------------------------------------------------------------------------
   Le client impose où la ligne passe et où elle arrive : le motif est glissé
   le long du bord pour que son pied tombe dans le couloir, et une piste de la
   largeur du pied (bornée par les limites de piste) part du pied, droite ou
   avec UN coude, jusqu'au bout du couloir le plus loin de l'antenne — là est
   posé le port. Tout en (u, v) ; `du` est le glissement qu'aurait eu le motif.
   Rend {du, pts, w, long}, ou lève une Error lisible.
   LARGEUR DE LIGNE IMPOSÉE (ligne.w, la ligne 50 Ω du client) : `pts` ne commence qu'au bord de la
   zone, `ante` (largeur `wa`) y mène le pied. Sans masse sur le dessus, la carte équivalente donnerait
   86 Ω à une ligne de 1 mm qui en fait 50 entre ses masses : elle n'y est pas posée, voir rechTracer.
   shortcut: un seul coude et un couloir rectangulaire ; un vrai routage le
   jour où il faut contourner un composant.
   ========================================================================== */
function rechExcitation(R, ligne, port, q, spec, dy, du, B, loc, nom, deporte){
  const pmin=+spec.piste_min||0, pmax=+spec.piste_max||0;
  const wa=q.wf>0?q.wf:Math.max(pmin, pmax>0?Math.min(port.w, pmax):port.w), w=ligne.w>0?ligne.w:wa, m=w/2+RECH_JEU;
  const a=R.inv(ligne.x1, ligne.y1), b=R.inv(ligne.x2, ligne.y2);
  const C={u1:Math.min(a[0], b[0])+m, u2:Math.max(a[0], b[0])-m, v1:Math.min(a[1], b[1])+m, v2:Math.max(a[1], b[1])};
  const pv=port.y+dy;
  if(C.u2<C.u1)throw new Error(nom+" : zone de la ligne trop étroite pour une piste de "+rechNb(w)+" mm");
  if(C.v2<pv-0.5)throw new Error(nom+" : la zone de la ligne s'arrête à "+rechNb(pv-C.v2)+" mm du pied de l'antenne — étendez-la jusqu'à la zone d'antenne");
  if(C.v1>pv)throw new Error(nom+" : la zone de la ligne ne descend pas sous le pied de l'antenne");
  /* LE BOUT D'ARRIVÉE choisi par le client (un côté de sa zone, sur la carte) : vu d'ici, le fond
     (−v), ou un bout le long du bord (−u, +u). Le côté de l'antenne n'est pas une arrivée. */
  let cote=null;
  if(ligne.bout&&ligne.bout!=="auto"){
    const s={gauche:[-1, 0], droite:[1, 0], bas:[0, -1], haut:[0, 1]}[ligne.bout];
    if(s){
      const su=s[0]*R.u[0]+s[1]*R.u[1], sv=s[0]*R.v[0]+s[1]*R.v[1];
      if(sv>0.5)throw new Error(nom+" : le bout d'arrivée choisi pour la ligne (« "+ligne.bout+" ») est du côté de l'antenne — choisissez-en un autre");
      cote=sv<-0.5?"fond":su<0?"u1":"u2";
    }
  }
  const profond=cote?cote==="fond":C.v2-C.v1>=C.u2-C.u1, borne=(v, lo, hi)=>Math.min(hi, Math.max(lo, v));
  /* LA LIGNE DU CLIENT (largeur donnée) est déjà sur sa carte, composants compris : on reste sur son axe. Décalée de 0,6 mm
     par une retouche, elle ne passait plus par C1, R1 et C2, et le port finissait en court-circuit (1,6 GHz, −0,2 dB). */
  if(ligne.w>0&&profond)C.u1=C.u2=(C.u1+C.u2)/2;
  const vise=profond?(C.u1+C.u2)/2:borne(port.x+du, C.u1, C.u2);
  const du2=borne(vise-port.x, RECH_JEU-B.u1, R.a-RECH_JEU-B.u2), pu=port.x+du2;
  /* PIED DÉPORTÉ : le pied d'un F inversé qui ne peut pas tomber dans le couloir y est amené par une
     piste couchée entre la masse et le bras, à mi-hauteur. Le motif garde ainsi toute son empreinte
     et son écart d'alimentation (raccourci ou pied éloigné, il ne résonne plus seul : simulé).
     shortcut: le bas du brin d'alimentation reste en bout mort sous la piste ; à rogner si la simulation le montre gênant. */
  const hors=pu<C.u1-1e-6||pu>C.u2+1e-6, vj=dy+q.Lg+q.ha/2;
  if(hors&&!(deporte&&q.ha>0))
    throw new Error(nom+" : son pied ne peut pas tomber dans la zone de la ligne (il en reste à "+
                    rechNb(Math.max(C.u1-pu, pu-C.u2))+" mm) — élargissez-la ou déplacez-la le long du bord");
  /* Le reste du motif (court-circuit d'un F inversé…) : la ligne ne doit pas le toucher. */
  /* Une ligne imposée monte jusqu'à la zone : la boîte d'un bras coudé la recouvrirait sans la toucher, on regarde brin par brin ;
     ce qui part du bord de la zone au-dessus d'elle est le pied. */
  const brins=el=>ligne.w>0&&el.type==="piste"?el.pts.slice(1).map((p, i)=>conBoite(Object.assign({}, el, {pts:[el.pts[i], p]}))):[conBoite(el)];
  const autres=[].concat(...loc.filter(el=>!el.trou).map(brins))
    .filter(o=>!(port.x>=o.x1-1e-6&&port.x<=o.x2+1e-6&&(pv>=o.y1-1e-6&&pv<=o.y2+1e-6||ligne.w>0&&o.y1<=1e-6)));
  /* D'où part une ligne de largeur imposée : au bord de la zone, son bout arrondi compris ; au pied s'il y a un décroché de masse à passer. */
  const bord=-w/2, depart=hors?bord:pv>bord||loc.some(el=>el.trou)?Math.min(pv, bord):bord;
  const libre=function(pts, m){
    for(let i=1; i<pts.length; i++){
      const x1=Math.min(pts[i-1][0], pts[i][0])-m-du2, x2=Math.max(pts[i-1][0], pts[i][0])+m-du2;
      const y1=Math.min(pts[i-1][1], pts[i][1])-m, y2=Math.max(pts[i-1][1], pts[i][1])+m;
      if(autres.some(o=>o.x1<x2&&o.x2>x1&&o.y1<y2&&o.y2>y1))return false;
    }
    return true;
  };
  /* Couloir profond : l'arrivée au milieu du fond. Couloir large : à un bout, le plus loin du pied d'abord. */
  const vm=Math.max(C.v1, Math.min(pv, (C.v1+C.v2-m)/2));
  const bouts=profond?[[(C.u1+C.u2)/2, C.v1]]:cote?[[C[cote], vm]]:
    [C.u1, C.u2].sort((x, y)=>(hors?-1:1)*(Math.abs(y-pu)-Math.abs(x-pu))).map(u=>[u, vm]);
  for(const A of bouts){
    let pts=(hors?[[pu, vj], [A[0], vj], A]:[[pu, pv], [pu, A[1]], A]).filter((p, i, l)=>!i||Math.hypot(p[0]-l[i-1][0], p[1]-l[i-1][1])>0.01);
    let ante=[];
    if(ligne.w>0){
      const i=hors?1:0, bas=[pts[i][0], Math.max(A[1], depart)];
      ante=pts.slice(0, i+1).concat(pts[i][1]>bas[1]+0.01?[bas]:[]);
      pts=[bas].concat(pts.slice(i+1));
    }
    if(!libre(pts, m)||!libre(ante, wa/2+RECH_JEU))continue;
    let long=0;
    for(let i=1; i<pts.length; i++)long+=Math.hypot(pts[i][0]-pts[i-1][0], pts[i][1]-pts[i-1][1]);
    return {du:du2, pts:pts, w:w, long:long, ante:ante, wa:wa, pied:[pu, ligne.w>0&&!hors?Math.max(pv, depart):pv]};
  }
  throw new Error(nom+" : la ligne d'excitation toucherait le reste du motif dans sa zone");
}

/* ==========================================================================
   Le tracé d'un candidat dans la zone
   --------------------------------------------------------------------------
   Rend le motif EN COORDONNÉES DE CARTE, sans rien poser : c'est la même
   fonction qui dit si un jeu de cotes tient (génération, réaccord) et qui
   fournit ce que `rechPoser` pose. Lève une Error lisible sinon.
   ========================================================================== */
function rechTracer(carte, cand, spec){
  const R=rechRepere(carte), z=carte.zone, q=cand.cotes, propre=RECH_PROPRES[cand.motif];
  // un motif que la recherche ne connaît pas (patch céramique d'un ancien projet) ne prend pas le gabarit du même nom
  const g=propre||!RECH_ACCORD[cand.motif]?null:conGabarit(cand.motif);
  if(!propre&&!g)throw new Error("motif inconnu : "+cand.motif);
  const t=rechAvec(carte, spec, function(c){
    if(propre)return propre(R, q, spec, c);
    rechRegles(cand, g, c, spec);
    return g.tracer(c, rechClone(q));
  });
  /* Fente ou tôle raccordée à la ligne du client : tout se retourne ensemble. */
  const lr=propre&&q.rac>0?rechLigneRaccord(carte):null;
  if(propre&&q.rac>0&&!lr)throw new Error(RECH_NOMS[cand.motif]+" : plus de ligne à laquelle se raccorder");
  if(propre&&cand.place&&cand.place.miroir){
    t.trous.concat(t.blocs||[]).forEach(o=>{ const u=o.u1; o.u1=-o.u2; o.u2=-u; });
    (t.sondes||[]).forEach(s=>{ s.u=-s.u; });
    if(t.foyer)t.foyer.x=-t.foyer.x;
  }
  const formes=propre?t.formes:t.formes.filter(fo=>fo.net!=="GND");
  /* Tous les gabarits ont leur bord de masse en y = Lg. Un fil est avancé de
     sa pastille : tout son volume est alors dans la zone, la masse dessous.
     En zone stricte, un motif imprimé est avancé de même, de tout son pied. */
  let v0=0, dy=0;
  if(!propre){
    if(t.fils)v0=q.wp;
    else if(spec.stricte)v0=Math.max(0, q.Lg-Math.min.apply(null, formes.filter(fo=>!fo.trou).map(fo=>conBoite(fo).y1)));
    dy=v0-q.Lg;
  }
  const B={u1:Infinity, v1:Infinity, u2:-Infinity, v2:-Infinity, z2:0, zmin:Infinity};
  const etend=function(x1, y1, x2, y2){
    B.u1=Math.min(B.u1, x1); B.v1=Math.min(B.v1, y1); B.u2=Math.max(B.u2, x2); B.v2=Math.max(B.v2, y2);
  };
  /* RETOURNÉ le long du bord (place.miroir) : pour amener le pied d'un motif imprimé dans la zone
     de sa ligne. Jamais un fil : une hélice changerait de sens. */
  const miroir=!!(cand.place&&cand.place.miroir)&&!t.fils;
  if(miroir)t.port=Object.assign({}, t.port, {x:-t.port.x});
  const loc=formes.map(function(fo){
    const el=Object.assign({}, fo);
    if(fo.pts)el.pts=fo.pts.map(a=>a.slice());
    if(miroir){
      if(el.type==="rect"){ const x=el.x1; el.x1=-el.x2; el.x2=-x; }
      else if(el.type==="via")el.x=-el.x;
      else el.pts.forEach(a=>{ a[0]=-a[0]; });
    }
    conDeplacer(el, 0, dy);
    if(!el.trou){ const b=conBoite(el); etend(b.x1, b.y1, b.x2, b.y2); }
    return el;
  });
  /* LE PIED D'UN FIL AVANCÉ DANS LA ZONE (`rec`) : la pastille s'allonge en piste jusqu'à lui, la masse et le port ne bougent pas. */
  const rec=t.fils&&q.rec>0?q.rec:0;
  if(rec)loc.forEach(function(el){ el.y2+=rec; const b=conBoite(el); etend(b.x1, b.y1, b.x2, b.y2); });
  const fils=(t.fils||[]).map(function(gen){
    gen.pied=[gen.pied[0], gen.pied[1]+dy+rec, 0];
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
  /* LE PORT NE RESTE PAS SUR LE BORD D'UNE DÉCOUPE DE LA MASSE. Le décroché d'un F inversé finit
     exactement sous le port ; ici la masse est la carte entière et le décroché y reste un trou, que
     le solveur redessine bord compris : le pied du port tombait dans le trou, plus relié à la masse
     que par une capacité (mesuré : Z = 5 − 420j Ω, S11 plat). Le bord recule d'une demi-piste. */
  if(!propre){
    const px=t.port.x, py=t.port.y+dy, e=1e-6, rec=Math.max(0.2, (q.wf||t.port.w||0)/2);
    loc.forEach(function(el){
      if(!el.trou||el.type!=="rect"||el.y2-el.y1<=2*rec||el.x2-el.x1<=2*rec)return;
      const enX=px>el.x1-e&&px<el.x2+e, enY=py>el.y1-e&&py<el.y2+e;
      if(enX&&Math.abs(py-el.y1)<e)el.y1+=rec; else if(enX&&Math.abs(py-el.y2)<e)el.y2-=rec;
      else if(enY&&Math.abs(px-el.x1)<e)el.x1+=rec; else if(enY&&Math.abs(px-el.x2)<e)el.x2-=rec;
    });
  }
  (t.blocs||[]).forEach(function(b){ etend(b.u1, b.v1, b.u2, b.v2); B.z2=Math.max(B.z2, b.z2); });
  /* Une découpe de la masse va jusqu'au bord de la carte : elle ne compte que le long du bord, et côté masse. */
  (t.trous||[]).forEach(function(tr){ B.u1=Math.min(B.u1, tr.u1); B.u2=Math.max(B.u2, tr.u2); B.v1=Math.min(B.v1, tr.v1); });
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
  if((spec.stricte||cand.place&&cand.place.stricte)&&B.v1<-1e-6)
    throw new Error(nom+" : zone stricte, et le motif sortirait de la zone de "+rechNb(-B.v1)+" mm côté masse");
  const pos=(cand.place&&cand.place.pos)||"centre";
  let du=pos==="debut"?RECH_JEU-B.u1:pos==="fin"?R.a-RECH_JEU-B.u2:(R.a-B.u1-B.u2)/2;
  /* LE RACCORD : la ligne monte à la zone, le raccord la prolonge tout droit jusqu'au ruban de la fente (c'est la fente qui glisse), ou
     monte puis tourne jusqu'à la patte de la tôle, qui garde son coin. Le port est à son départ : la recherche accorde les deux ensemble. */
  const exc=lr?rechExcitation(R, Object.assign({}, lr, lr.w>0?{}:{w:q.rac}), {x:t.foyer.droit?t.foyer.x:0, y:0, w:q.rac}, {}, spec, 0, du, t.foyer.droit?B:{u1:1e3, u2:-1e3}, [], nom, false)
    :(z.ligne&&!propre)?rechExcitation(R, z.ligne, t.port, q, spec, dy, du, B, loc, nom, !!(cand.place&&cand.place.deporte)):null;
  if(exc&&!lr)du=exc.du;
  if(lr){
    if(t.foyer.droit)du=exc.du;
    exc.pts[0][1]=0; exc.ante=[];
    const ul=exc.pts[0][0], uf=t.foyer.x+du, m=q.rac/2, vf=t.foyer.y, col=lr.w>0&&lr.w<q.rac?RECH_JEU+0.1:0, bras=[gRect("haut", "ANTENNE", ul-m, col, ul+m, vf)];
    /* La masse du dessus s'arrête au bord de la zone : plus large que la ligne, le raccord la toucherait (simulé à 5,5 GHz : −0,7 dB au lieu de −28). */
    if(col)bras.push(gRect("haut", "ANTENNE", ul-lr.w/2, 0, ul+lr.w/2, col));
    if(Math.abs(ul-uf)>0.01)bras.push(gRect("haut", "ANTENNE", Math.min(ul, uf), vf-m, Math.max(ul, uf), vf+m));
    if(ul-m<RECH_JEU||ul+m>R.a-RECH_JEU)throw new Error(nom+" : le raccord de "+rechNb(q.rac)+" mm sortirait de la zone");
    bras.forEach(function(b){
      if(loc.some(function(el){ const o=conBoite(el), e=RECH_JEU; return el.net==="GND"&&o.x1+du<b.x2+e&&o.x2+du>b.x1-e&&o.y1<b.y2+e&&o.y2>b.y1-e; }))
        throw new Error(nom+" : le raccord passerait sur la soudure de la joue");
      conDeplacer(b, -du, 0); loc.push(b);
    });
    t.trous.forEach(tr=>{ if(tr.coin){ if(miroir)tr.u2=R.a-du; else tr.u1=-du; } });
    t.port={x:ul-du, y:0.5, w:q.rac, l:1};
  }
  /* La ligne imposée va jusqu'à la zone : le pied qui descendait dans la masse s'arrête où elle commence. */
  if(exc&&!lr&&z.ligne.w>0)loc.forEach(el=>{ if(!el.trou&&el.pts)el.pts.forEach(p=>{ if(Math.abs(p[0]-t.port.x)<1e-6&&p[1]<exc.pied[1])p[1]=exc.pied[1]; }); });
  /* GLISSÉ LE LONG DU BORD JUSQU'À LA VRAIE MASSE. Une masse en retrait de 2 mm du bord laissait
     en l'air le court-circuit d'un F inversé posé au début de la zone (simulé à 5,5 GHz :
     33 + 46j Ω au port, S11 plat à −6 dB) ; refusés, ces candidats manquaient : 6 sur 9 sur
     cette carte. Le motif est donc déplacé, au plus près de sa place, jusqu'à trouver la masse
     sous son port et sous ses vias de retour, avec RECH_GLISSE_GARDE de chaque côté.
     Pas avec une zone imposée à la ligne : c'est elle qui fixe la place.
     shortcut: glissé le long du bord seulement ; une masse en retrait en PROFONDEUR reste un refus. */
  let glisse=0;
  if(carte.masse&&!exc){
    const pieds=[[t.port.x, t.port.y+dy]].concat(loc.filter(el=>el.type==="via").map(el=>[el.x, el.y]));
    const sur=d=>pieds.every(function(p){ const m=R.pt(p[0]+d, p[1]); return rechSurMasse(carte, m[0], m[1]); });
    const pose=d=>sur(d)&&sur(d-RECH_GLISSE_GARDE)&&sur(d+RECH_GLISSE_GARDE);
    const d1=RECH_JEU-B.u1, d2=R.a-RECH_JEU-B.u2, du0=du;
    if(!sur(du))
      for(let s=RECH_GLISSE; s<=d2-d1+RECH_GLISSE&&du===du0; s+=RECH_GLISSE)
        for(const d of [du0+s, du0-s])if(d>=d1-1e-9&&d<=d2+1e-9&&pose(d)){ du=d; break; }
    glisse=du-du0;
  }
  const elements=loc.map(function(el){
    conDeplacer(el, du, 0);
    if(el.type==="rect")Object.assign(el, R.rect(el.x1, el.y1, el.x2, el.y2));
    else if(el.type==="via"){ const p=R.pt(el.x, el.y); el.x=p[0]; el.y=p[1]; }
    else el.pts=el.pts.map(p=>R.pt(p[0], p[1]));
    return conArrondir(el);
  });
  /* `ligne` : la marque que lit la carte réelle (45) pour isoler cette piste du cuivre existant, segment par segment. */
  const imposee=!!(exc&&(lr||z.ligne.w>0)), piste=(pts, w)=>conArrondir(gPiste("haut", "ANTENNE", pts.map(p=>R.pt(p[0], p[1])), w));
  const ligne=exc&&exc.pts.length>1?Object.assign(piste(exc.pts, exc.w), {ligne:true}):null;
  /* De largeur imposée, elle attend la carte réelle (rechMotifSeul) : ici le port est au pied de l'antenne. */
  if(ligne&&!imposee)elements.push(ligne);
  if(exc&&exc.ante.length>1)elements.push(piste(exc.ante, exc.wa));
  const arr=exc&&!lr?exc.pts[imposee?0:exc.pts.length-1]:null, wp=imposee?exc.wa:exc&&exc.w;
  const pp=arr?R.pt(arr[0], arr[1]):R.pt(t.port.x+du, t.port.y+dy), tourne=R.u[0]===0;
  fils.forEach(function(gen){
    const p=R.pt(gen.pied[0]+du, gen.pied[1]);
    gen.pied=[+p[0].toFixed(4), +p[1].toFixed(4), 0];
    gen.azim=(gen.azim-90+R.azim+360)%360;
  });
  /* Ce qui dépasse de la carte, hors les fils des gabarits : des primitives, z compté du dessus de la carte. */
  const n4=v=>+v.toFixed(4);
  const prims=(t.blocs||[]).map(function(b){
    const r=R.rect(b.u1+du, b.v1, b.u2+du, b.v2);
    return {nom:b.nom, type:"boite", materiau:b.materiau, er:b.er, df:b.df, priorite:b.priorite, motif:true,
            a:[n4(r.x1), n4(r.y1), n4(b.z1)], b:[n4(r.x2), n4(r.y2), n4(b.z2)]};
  }).concat((t.sondes||[]).map(function(s){
    const p=R.pt(s.u+du, s.v);
    return {nom:s.nom, type:"fil", materiau:"metal", er:1, df:0, priorite:20, motif:true, r:s.r, pas:+(5*s.r).toFixed(4),
            pts:[[n4(p[0]), n4(p[1]), n4(s.z1)], [n4(p[0]), n4(p[1]), n4(s.z2)]]};
  }));
  const choc=(carte.pieces&&carte.pieces.length)?rechCollision(carte, rechPoints(fils, prims)):null;
  if(choc)throw new Error(nom+" : il couperait la pièce « "+choc.piece+" » (corps « "+choc.corps+" »)");
  /* LE MOTIF DOIT TROUVER LA VRAIE MASSE sous son port et sous ses vias de retour : ce que le
     glissement ci-dessus n'a pas pu loger est refusé. */
  const hors=[[pp[0], pp[1], "port"]].concat(elements.filter(el=>el.type==="via").map(el=>[el.x, el.y, "court-circuit"]))
    .find(p=>!rechSurMasse(carte, p[0], p[1]));
  if(hors)throw new Error(nom+" : pas de masse de la carte sous son "+hors[2]+" (x "+rechNb(hors[0])+", y "+rechNb(hors[1])+" mm)");
  /* LES RÈGLES DU FABRICANT, quand le client les a données : le perçage minimal, et l'écart minimal
     entre deux cuivres de l'antenne qui ne se touchent pas — un motif plus serré est refusé. */
  const rg=typeof rechClient==="function"?rechClient(spec, "regles"):null;
  if(rg&&rg.via>0)elements.forEach(el=>{ if(el.type==="via"&&!(el.d>=rg.via))el.d=rg.via; });
  if(rg&&rg.ecart>0){
    /* Deux vias voisins du même net (le court-circuit d'un F inversé, 0,1 mm entre leurs trous) : percés plus fin, ou un
       seul quand le perçage mini ne le permet pas. Refusés, ils ôtaient tous les F inversés de la recherche. */
    const vias=elements.filter(el=>el.type==="via");
    vias.forEach((a, i)=>vias.slice(i+1).forEach(function(b){
      const d=Math.hypot(a.x-b.x, a.y-b.y)-rg.ecart;
      if(a.net!==b.net||d>=(a.d+b.d)/2||elements.indexOf(a)<0||elements.indexOf(b)<0)return;
      if(d>=Math.max(rg.via||0, 0.2))a.d=b.d=Math.min(a.d, b.d, +d.toFixed(3)); else elements.splice(elements.indexOf(b), 1);
    }));
    const e=rechEcartMin(elements);
    if(e!=null&&e<rg.ecart-1e-6)throw new Error(nom+" : deux cuivres à "+rechNb(e)+" mm l'un de l'autre, sous l'écart mini du fabricant ("+rechNb(rg.ecart)+" mm)");
  }
  return {
    /* Avec un couloir, le port est au bout de la ligne : rien n'est ramené, le S11 est celui vu de là. */
    elements:elements, fils:fils, ligne:exc?null:t.ligne||null, prims:prims,
    port:exc&&!lr?{x:pp[0], y:pp[1], w:wp, l:wp}:{x:pp[0], y:pp[1], w:tourne?t.port.l:t.port.w, l:tourne?t.port.w:t.port.l},
    excitation:exc?{w:exc.w, long:+exc.long.toFixed(2), pied:R.pt(exc.pied[0], exc.pied[1]), imposee:imposee?ligne:null}:null, miroir:miroir, glisse:+glisse.toFixed(3),
    /* L'emprise de ce qui est DANS la zone, et de combien le pied d'alimentation en sort côté masse. */
    emprise:Object.assign(R.rect(B.u1+du, Math.max(B.v1, 0), B.u2+du, B.v2), {z:+B.z2.toFixed(4)}),
    pied:+Math.max(-B.v1, 0).toFixed(4),
    /* Ce qu'il faut ôter de la masse : la zone (moins ce que la masse avance sous le motif), ou les découpes du motif. */
    trous:propre?t.trous.map(tr=>R.rect(tr.u1+du, tr.v1, tr.u2+du, tr.v2)):[z.pts?{pts:v0>0?rechContourCoupe(carte, v0):z.pts}:R.rect(0, v0, R.a, R.p)]
  };
}

/* LA LONGUEUR D'UNE FENTE, en quarts d'onde (εeff = (εr + 1)/2) : 22 simulations sur FR-4 de 1,6 mm (30/12/2026), à 6 % près
   de 1,5 à 5,5 GHz, 8 % trop longue à 868 MHz. À un quart d'onde nu, elle résonnait 10 à 30 % trop haut. Au-delà de
   kp = 0,35, le creux s'envole : 11 % d'écart à 0,45. Sur une carte plus mince, une fente droite résonne plus haut (6 à 16 % à 0,8 mm,
   24 % à 0,4). Une coudée bouge de −7 à +6 % selon la zone, sans biais moyen : la recherche finit le réglage. */
function rechFenteK(coude, kp, h){ return coude?1.13+1.05*kp:0.98*(1+kp)*(1+0.15*Math.max(0, 1.6-h)); }

/* ==========================================================================
   Les candidats
   --------------------------------------------------------------------------
   Par motif, une liste ORDONNÉE de jeux de cotes — le plus classique d'abord.
   Chacun part des `defauts()` du gabarit à la fréquence centrale, sur le
   substrat de la carte ; seules les cotes nommées ci-dessous varient.
   ========================================================================== */
function rechJeux(motif, carte, spec, c){
  const R=rechRepere(carte), h=carte.zone.h, f=c.f, out=[];
  const d=RECH_PROPRES[motif]?{}:conGabaritDefauts(conGabarit(motif), c);
  /* La largeur de piste du cahier des charges (mm, 0 : libre), tenue sur les cotes de largeur
     du gabarit (`piste`). Pas sur une ligne 50 Ω (`z50`) : sa largeur est son impédance. */
  const larges=RECH_PROPRES[motif]?[]:conGabarit(motif).champs.filter(ch=>ch.piste&&!ch.z50).map(ch=>ch.id);
  const pmin=+spec.piste_min||0, pmax=+spec.piste_max||0;
  const lp=w=>+Math.min(pmax>0?pmax:Infinity, Math.max(pmin, w)).toFixed(3);
  /* UN F INVERSÉ (droit ou à méandres) SE POUSSE VERS LE CÔTÉ LIBRE de la zone, loin de la masse voisine. Journal du
     28/12/2026 : zone au coin de la carte, bon creux sur 100 % des MIFA à 2,4 GHz et sous 2 GHz ainsi, contre 63 et 48 %
     à l'autre bout ; à 5,5 GHz, 0 sur 37. En encoche, au bout 0 %. Resimulé à 5,5 GHz, avec réseau : −5 → −21 dB et
     −8 → −14 en MIFA, −5,7 → −10,6 en IFA.
     IL SE TOURNE AUSSI LE BOUT LIBRE VERS LE COIN. Méandre, même antenne, même coin à 2,45 GHz (30/12/2026), −14 dB dans
     la bande ainsi contre −7 dans l'autre sens ; −11 contre −7 au bout d'une bande libre de 60 mm. */
  const [avant, apres]=motif==="ifa"||motif==="mifa"?rechMasseCotes(carte, spec):[];
  const placer=pos=>!avant&&!apres?pos:pos==="fin"?"centre":pos==="debut"&&!apres?"fin":pos;
  /* À ce coin, le bout libre n'a plus de substrat autour de lui : il manque l'épaisseur du substrat à la longueur électrique. De 868 MHz
     à 2,45 GHz : 3 à 11 % trop haut sans, de −2 à +3 % avec. En un repli (5,5 GHz), 18 % à 1,6 comme à 0,8 mm d'épaisseur.
     Une zone imposée à la ligne place l'antenne autrement. */
  const kCoin=motif==="mifa"&&!(avant&&apres)&&!carte.zone.ligne?1+(c.hAnt||c.h)/conMifaQuart(c):1;
  const kCoin1=q=>q.d>q.Lx/2?1.33:1.18, auCoin=p=>(motif==="mifa"||motif==="ifa")&&!carte.zone.ligne&&(p==="debut"&&!avant||p==="fin"&&!apres);
  /* le raccord d'une fente ou d'une tôle : 50 Ω au-dessus de la masse du dessous, sans masse à côté */
  const rac=(motif==="fente"||motif==="pifa")&&rechLigneRaccord(carte)?conLargeurMicroruban(50, c.er, c.h):0;
  const jeu=function(cotes, pos, note, sens, fin){
    if(rac&&!(cotes.rac>0))cotes=Object.assign({}, cotes, {rac:rac});
    const q=Object.assign({}, d, RECH_PROPRES[motif]?{}:{Lb:+R.a.toFixed(3)}, cotes);
    larges.forEach(function(k){
      if(typeof q[k]!=="number"||lp(q[k])===q[k])return;
      q[k]=lp(q[k]);
      if(note.indexOf("piste imposée")<0)note+=" — piste imposée à "+rechNb(q[k])+" mm";
    });
    const p=placer(pos), j={cotes:q, place:sens?{pos:p, sens:sens}:{pos:p}, note:note.replace(ou[pos], ou[p])};
    if(auCoin(p)){
      if(p==="debut")j.place.miroir=true;
      if(motif==="mifa")q.kd=+(q.kd*(q.n>1?kCoin:kCoin1(q))).toFixed(3);
      /* L'IFA DROIT AU COIN, tourné lui aussi : 5 % trop haut sur 0,8 mm à 2,45 GHz, 8 % sur 1,6 mm, 17 % à 5,5 GHz. L'autre sens,
         lui, allait de −17 % à 868 MHz à +11 % à 5,5 GHz, pour le même S11 une fois recentré. */
      else{
        const La=+(q.La+(q.La+d.ha+q.sc-q.wb/2)*(0.01+0.95*(c.hAnt||c.h)*4*f/CON_C0)).toFixed(3);
        j.note=j.note.replace("bras "+rechNb(q.La)+" mm", "bras "+rechNb(La)+" mm"); q.La=La;
      }
    }
    if(motif==="monopole"&&carte.zone.ligne&&carte.zone.ligne.w>0)q.wf=carte.zone.ligne.w;      // son pied EST la ligne
    /* LE PIED DU BRIN LARGE RESTE ÉTROIT : la masse du dessus s'arrête au bord de la zone, à l'écart de la ligne. Un brin de 2 mm
       qui partait de ce bord la touchait (3,5 GHz, carte réelle : −2,6 dB pour −11,4 sur la carte équivalente). */
    if(motif==="monopole"&&carte.zone.ligne&&q.wr>q.wf)q.hp=RECH_PIED_MONO;
    if(fin)j.fin=true;
    out.push(j);
  };
  const ou={centre:"centré", debut:"au début de la zone", fin:"en bout de zone"};
  if(motif==="monopole"){
    /* La ligne : trois épaisseurs de substrat sous la masse, le port au bout. La
       masse est celle de la carte, bien plus grande que celle du gabarit : le brin
       mesuré (1,29 quart d'onde) est donc aussi proposé plus court. */
    const Lg=+Math.max(3*c.h, 3).toFixed(2);
    /* Simulé le 30/12/2026 sur toute la largeur de la carte : 6 % trop bas à 2,45 GHz sur 0,8 mm, juste sur 1,6 mm. À 5,5 GHz deux résonances
       encadrent la bande et la carte les déplace : sur 40 × 45 mm, −6 dB au pire en longueur classique, −8 à × 0,85, −13 à × 0,65 ;
       sur 60 × 60 mm, −6 seulement à × 0,65 : la recherche finit le réglage, avec deux composants. */
    const mince=1-0.08*Math.max(0, 1.6-(c.hAnt||c.h)), court=f>4e9?0.65:0.85;
    [[1, 1, "centre"], [court, 1, "centre"], [1, 0.5, "centre"], [0.85, 0.5, "debut"], [0.72, 1, "fin"]].forEach(function(v){
      const Lm=+(d.Lm*v[0]*mince).toFixed(3), wr=+Math.max(d.wr*v[1], 0.3).toFixed(3);
      jeu({Lm:Lm, wr:wr, Lg:Lg}, v[2], "brin "+rechNb(Lm)+" × "+rechNb(wr)+" mm, "+ou[v[2]]);
    });
    /* LE CADRE, quand la piste imposée est trop fine pour un brin large. 3,3 à 3,8 GHz, piste de 0,25 mm, carte réelle (01/01/2027) : pire S11 à ± 2 %
       de −11,4 dB à 4 mm de large et −10,9 à 6 mm, contre −7,2 pour le brin seul. D'abord, puisqu'il remplace le brin large.
       Plus court que lui de 22 % : à la longueur du brin large, il résonnait à 2,95 GHz pour 3,55 visés, et l'essai rapide l'écartait. */
    const nus=out.length;
    [[0.78, 0.29], [0.74, 0.29], [0.76, 0.45]].forEach(function([k, l]){
      const lc=+(d.Lm*l).toFixed(3), Lm=+((d.Lm+MONO_K_LARGEUR*(d.wr-lc))*k*mince).toFixed(3);
      if(pmax>0&&pmax<lc/5)jeu({Lm:Lm, wr:pmax, lc:lc, hc:RECH_PIED_MONO, Lg:Lg}, "centre", "brin "+rechNb(Lm)+" mm dans un cadre de "+rechNb(lc)+" mm de large, piste "+rechNb(pmax)+" mm, "+ou.centre);
    });
    out.unshift(...out.splice(nus));
  }else if(motif==="ifa"){
    /* La hauteur est bornée par la profondeur de la zone ; le bras rend au développé ce qu'elle perd. */
    const hmax=Math.min(d.ha, R.p-RECH_JEU-d.wb/2-0.01);
    [[1, 1, 1, "debut"], [0.7, 1, 1, "debut"], [1, 0.67, 1, "debut"], [0.5, 1, 1, "fin"],
     [1, 1, 1.5, "centre"], [0.7, 0.67, 1, "fin"]].forEach(function(v, i){
      const ha=+(hmax*v[0]).toFixed(3), wb=+(d.wb*v[2]).toFixed(3);
      const La=+(d.La+(d.ha-ha+(wb-d.wb)/2)*CON_IFA_K_BRAS).toFixed(3), e=+(d.d*v[1]).toFixed(3);
      jeu({La:La, ha:ha, d:e, wb:wb, wf:wb, masseTop:0, viasCouture:0, Lg:+(d.ed+d.sc+5).toFixed(2)}, v[3],
          "bras "+rechNb(La)+" mm à "+rechNb(ha)+" mm de la masse, écart "+rechNb(e)+" mm, piste "+rechNb(wb)+" mm, "+ou[v[3]]);
      /* PLUS HAUT QUAND LA ZONE LE LOGE, en deuxième : c'est le remède d'une résistance trop basse.
         Simulé à 5,5 GHz (FR-4 0,8 mm) : à 1,6 fois la hauteur classique, bras inchangé, le pire S11
         sur 5,15–5,85 GHz passe de −5,3 à −10,5 dB (rendement 94 %) ; bras raccourci d'autant
         (CON_IFA_K_BRAS), il résonnait 20 % trop haut. */
      const haut=+Math.min(1.6*d.ha, R.p-RECH_JEU-d.wb/2-0.01).toFixed(3);
      if(i===0&&haut>=1.3*d.ha)
        jeu({La:d.La, ha:haut, d:d.d, wb:d.wb, wf:d.wb, masseTop:0, viasCouture:0, Lg:+(d.ed+d.sc+5).toFixed(2)}, "debut",
            "bras "+rechNb(d.La)+" mm à "+rechNb(haut)+" mm de la masse (haut : résistance relevée), écart "+rechNb(d.d)+" mm, piste "+rechNb(d.wb)+" mm, "+ou.debut);
      /* LE SECOND BRIN À LA MASSE, si la zone le loge à côté de l'antenne : aux deux écarts d'alimentation les plus courants */
      const w=lp(wb), h=i===0&&haut>=1.3*d.ha?haut:ha, B=h===haut?d.La:La, gp=+Math.max(w+0.5, RECH_SECOND_ECART*CON_C0/(4*f)).toFixed(3), Ls=+(RECH_SECOND_L*(h+B)).toFixed(3);
      const rp=+Math.min(Ls-h, R.a-2*RECH_JEU-B-gp-w-0.01).toFixed(3);
      if((i===0||i===2)&&rp>=2*w+0.5&&Ls-h-rp<=h-Math.max(0.75, 3*w))
        jeu({La:B, ha:h, d:e, wb:wb, wf:wb, lp:Ls, gp:gp, rp:rp, masseTop:0, viasCouture:0, Lg:+(d.ed+d.sc+5).toFixed(2)}, v[3],
            "bras "+rechNb(B)+" mm à "+rechNb(h)+" mm de la masse, écart "+rechNb(e)+" mm, second brin de "+rechNb(Ls)+" mm à la masse, piste "+rechNb(wb)+" mm, "+ou[v[3]]);
    });
  }else if(motif==="mifa"){
    const Lmax=R.a-2*RECH_JEU-d.wb-0.01, Lx0=+Math.min(d.Lx, Lmax).toFixed(3);
    const quart=CON_C0/(4*f*Math.sqrt(c.eeffAir));
    const Lx1=+Math.min(quart*0.55, Lmax).toFixed(3);
    /* VERS 5 GHz (le gabarit y rend un seul repli : la piste est à son plancher), DEUX REPLIS SONT TROP TASSÉS : mesuré
       sur 22 cartes, même recentrée la MIFA n'y tenait −10 dB que 11 fois derrière un réseau, l'IFA 10 fois sur 11.
       D'abord donc un bras LONG et bas, puis un bras HAUT qui ne garde qu'une amorce de repli (0,35 mm ; rechRegles
       en veut 0,3), au départ du bras puisque l'alimentation est après lui (`d` au-delà du demi-bras, cf. conMifaAuBout) :
       au bout, il tombait de 51 à 30 ohms sur un FR-4 de 0,2 mm. La résonance monte avec cet écart, d'où kd.
       Simulé en complet sur 5 des cartes ratées, réseau compris : bras long −21,8, −11,2, −13,8, −13,1 et −5,8 dB (encoche), bras
       haut −16,7 en essai rapide sur FR-4 de 0,2 mm. L'ancienne forme y restait entre −3 et −9. */
    if(d.n===1)[["long", 0.9, "debut"], ["haut", 1.6, "debut"], ["haut", 1.3, "debut"], ["long", 0.9, "fin"], ["haut", 1.3, "fin"]].forEach(function([forme, k, pos]){
      /* au coin, c'est l'empreinte qui s'allonge : le bras haut ne laisse pas de place aux dents */
      const Q=conMifaQuart(c)*(auCoin(placer(pos))?kCoin1({d:forme==="haut", Lx:1}):1), wb=2*d.wb, long=forme==="long", kd=long?1.33:1.4, ha=+Math.min(d.ha*k, R.p-RECH_JEU-wb-(long?1:0.65)).toFixed(3);
      const Lx=+Math.min(long?Q*0.83:Q*kd-d.sc-ha-2*CON_MIFA_DENT*0.35, Lmax).toFixed(3);
      jeu({Lx:Lx, n:1, ha:ha, wb:wb, wf:wb, d:+(Lx*(long?0.45:0.55)).toFixed(3), kd:CON_MIFA_KD*kd, Lg:+(Math.max(d.ed, d.sc)+5).toFixed(2)}, pos,
          "empreinte "+rechNb(Lx)+" mm en 1 repli, bras large de "+rechNb(wb)+" mm à "+rechNb(ha)+" mm de la masse, "+ou[pos]);
    });
    [[Lx0, 2, 1, "debut"], [Lx0, 3, 1, "debut"], [Lx1, 2, 1, "debut"], [Lx1, 3, 0.7, "debut"],
     [Lx0, 4, 0.7, "centre"], [Lx1, 4, 0.5, "debut"]].forEach(function(v){
      const ha=+(d.ha*v[2]).toFixed(3);
      jeu({Lx:v[0], n:v[1], ha:ha, kd:CON_MIFA_KD, Lg:+(Math.max(d.ed, d.sc)+5).toFixed(2)}, v[3],
          "empreinte "+rechNb(v[0])+" mm en "+v[1]+" replis à "+rechNb(ha)+" mm de la masse, "+ou[v[3]]);
    });
    /* TAILLÉS POUR LA ZONE : la partie droite compte bien plus que les dents (conMifaElec, mesuré).
       L'empreinte prend donc toute la zone (ou 70 % de la longueur électrique ; davantage si une piste large
       imposée ne laisse pas deux largeurs entre ses quatre brins), et le nombre de replis est celui qui loge les dents dans la profondeur qui reste, tant que deux brins
       gardent deux largeurs de piste entre eux. Plus bas sur la masse = plus de place pour
       les dents, mais moins de résistance au port (le réseau d'adaptation la rattrape). */
    const Q=conMifaQuart(c);
    /* Le moins de replis qui loge les dents dans `haut`, deux largeurs de piste entre brins au moins : simulé à 1,3
       largeur, leur couplage remonte la résonance de 30 % (974 MHz pour 750) et la loi des dents ne le sait pas. 0 : rien. */
    const replis=function(q, haut){
      for(let n=2; q.Lx/n/2-q.wb>=2*q.wb; n++){
        const hm=conMifaHm(c, Object.assign({n:n, kd:CON_MIFA_KD*kCoin}, q));
        if(hm<=haut)return haut>0.3&&hm>0?n:0;
      }
      return 0;
    };
    /* PISTES FINES : la largeur du gabarit (quart/20 : 0,94 mm à 2,44 GHz, 2,65 mm à 868 MHz) ne laisse
       pas de place aux replis d'une petite zone — à 868 MHz, 50 × 15 mm était refusé. Ensuite donc
       0,5 (celle de la note AN91445), 0,3 et 0,2 mm, marquées `fin` : rechCandidats ne les prend
       que si les larges ne tiennent pas (une piste fine double la maille). */
    const lambda4=CON_C0/(4*f);
    /* PETITE CARTE : une piste et une hauteur × 1,4 d'abord. Simulé à 2,45 GHz (30/12/2026), pire S11 bande centrée : −11,9 dB contre −9,2
       en 20 × 25 mm, −8,4 contre −8,0 en 20 × 20. */
    const petite=Math.max(carte.L, carte.W)<=30, w0=lp(d.wb);
    (petite?[1.4*d.wb]:[]).concat(d.wb, RECH_PISTES_FINES.filter(w=>w<d.wb)).map(lp).filter((w, i, l)=>l.indexOf(w)===i).forEach(function(wz){
    /* le bras et le pied débordent chacun d'une demi-piste, plus la garde des deux bords */
    const pleine=+Math.min(Math.max(Q*0.7, 12*wz+0.01), R.a-2*RECH_JEU-2*wz-0.01).toFixed(3), empreintes=[[pleine, d.d]];
    /* Une zone imposée à la ligne : le pied (à d du court-circuit) doit y tomber. L'empreinte est
       raccourcie à ce qui reste du côté le plus long du couloir — rechCandidats essaie aussi le motif retourné. */
    if(carte.zone.ligne){
      /* le pied se pose n'importe où dans le couloir : au bord le plus favorable, pas au milieu
         (au milieu, un couloir large de 13 mm au centre du bord perdait 7 mm d'empreinte) */
      const l=carte.zone.ligne, ua=R.inv(l.x1, l.y1)[0], ub=R.inv(l.x2, l.y2)[0], m=wz/2+RECH_JEU;
      const court=+Math.min(Q*0.7, Math.max(Math.max(ua, ub)-m, R.a-Math.min(ua, ub)-m)+d.d-RECH_JEU-2*wz-1).toFixed(3);
      if(court>0&&court<pleine)empreintes.push([court, d.d]);
    }
    /* LE COURT-CIRCUIT COUCHÉ, pour tout méandre. EN PISTE LARGE (30/12/2026) : −14 à −37 dB à 0,15 quart d'onde, à 868 MHz
       comme à 2,45 GHz, là où le court-circuit droit d'un MIFA étalé ne donne que −5 à −8 ; −13 dB à 0,23, −11 à 0,30.
       Il lui faut la hauteur du gabarit. EN PISTE FINE, simulé : avec le court-circuit droit, un
       méandre serré présente 18 à 20 Ω (−5 à −6 dB au mieux), et écarter l'alimentation l'empire. Couché
       sur 0,15 quart d'onde (l'air), 39 Ω et −18 dB à 2,4 GHz ; l'optimum est plat (−17 dB à 0,12, −13 à
       0,19) mais se perd en dessous (868 MHz, essais rapides : 15 Ω et −4 dB à 0,11, −16 à −22 dB entre
       0,15 et 0,23). Le bras au plus haut d'abord (celui de la note : 3 mm à 2,44 GHz) : à 2,4 mm, 30 Ω
       et 58 MHz de bande seulement. */
    const fine=wz<0.6*d.wb;
    if(fine||d.n>1)empreintes.forEach(([Lp])=>(fine?[[0.9, 0.23], [0.9, 0.15], [0.7, 0.15], [0.7, 0.23], [0.5, 0.15]]:wz>w0?[[1.4, 0.16]]:[[1, 0.15], [1, 0.2]]).forEach(function([k, kc]){
      const Lx2=fine?+Math.min(Lp, Q*0.55).toFixed(3):Lp;
      const ha=+(d.ha*k).toFixed(3), hc=+Math.max(ha/3, 1.5*wz).toFixed(3), cc=+Math.max(lambda4*kc, wz/2+d.gd+d.dVia/2+0.3).toFixed(3);   // hors du décroché de l'alimentation
      const n=replis({Lx:Lx2, ha:ha, cc:cc, sc:d.sc, wb:wz}, R.p-RECH_JEU-ha-wz-0.05);
      if(!n)return;
      jeu({Lx:Lx2, n:n, ha:ha, cc:cc, hc:hc, wb:wz, wf:wz, kd:CON_MIFA_KD, Lg:+(Math.max(d.ed, d.sc)+5).toFixed(2)}, "debut",
          "empreinte "+rechNb(Lx2)+" mm en "+n+" replis à "+rechNb(ha)+" mm de la masse, court-circuit couché de "+rechNb(cc)+" mm, taillé pour la zone, piste "+(fine?"fine ":"")+"de "+rechNb(wz)+" mm, "+ou.debut, null, wz<w0);
    }));
    if(wz===w0)empreintes.forEach(([Lx2, dd])=>[0.7, 0.5, 0.35, 0.25].forEach(function(k){
      const ha=+Math.max(d.ha*k, 2*wz).toFixed(3);
      const n=replis({Lx:Lx2, ha:ha, d:dd, sc:d.sc, wb:wz}, R.p-RECH_JEU-ha-wz-0.05);
      if(!n)return;
      jeu({Lx:Lx2, n:n, ha:ha, d:dd, kd:CON_MIFA_KD, Lg:+(Math.max(d.ed, d.sc)+5).toFixed(2)}, "debut",
          "empreinte "+rechNb(Lx2)+" mm en "+n+" replis à "+rechNb(ha)+" mm de la masse, taillé pour la zone"+(dd>d.d?", pied à "+rechNb(dd)+" mm du court-circuit":""));
    }));
    });
    /* en piste fine imposée, les couchés d'abord ; les largeurs de repli (`fin`) toujours en dernier */
    const rang=j=>j.fin?2:j.cotes.cc?0:1;
    out.sort((a, b)=>rang(a)-rang(b));
  }else if(motif==="brin"){
    /* Pied + brin = le quart d'onde mesuré du gabarit. Ce qui varie : la hauteur du
       pied et l'inclinaison, jusqu'à ce que la hauteur de la zone permet. */
    const r=d.d/2, T=d.L+d.h, Lg=d.wp+5, fond=R.p-RECH_JEU-d.wp-0.05;
    /* LE LONG DU BORD, LE PIED AVANCÉ AU LARGE (`rec`) : une zone moins profonde que le fil n'est long le couchait contre la masse,
       à 8 Ω quelle que soit la forme. Le recul est compté dans le quart d'onde. */
    const brin=function(hp, incl, pos, note){
      const cotes={L:+(T-hp).toFixed(3), h:+hp.toFixed(3), incl:incl, Lg:Lg}, rec=+Math.min(fond, (T-hp)/2).toFixed(3);
      jeu(cotes, pos, note+", vers le bord de la carte, pied "+rechNb(hp)+" mm, fil de "+rechNb(T)+" mm");
      if(incl<90&&rec>=2)jeu(Object.assign({}, cotes, {L:+(T-hp-rec).toFixed(3), rec:rec}), "debut", note+", le long du bord, pied avancé de "+rechNb(rec)+" mm au large de la masse, pied "+rechNb(hp)+" mm", "long");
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
        /* ÉTIRÉE jusqu'en haut de la zone : la hauteur donne la résistance et la bande, et l'hélice serrée n'en prenait
           que 7 mm sur 18. Simulations complètes retouchées, 2,4 GHz, deux zones de 14 mm : 4 à 5 dB de
           mieux nue, 4 à 6 dB derrière un réseau. Le pas est borné à 1,4 D, au-delà ce n'est plus qu'un fil ondulé. */
        const pe=+Math.min(1.4*D, (h-hp-r-0.1)/N/1.05).toFixed(3);
        if(incl&&pe>1.3*p)jeu(Object.assign({}, cotes, {p:pe}), "centre", rechNb(N)+" spires ⌀ "+D+" mm, debout, étirée sur "+rechNb(hp+N*pe)+" mm");
        /* … ou resserrée pour tenir dessous : à 868 MHz, sept spires au pas type montaient à 18 mm dans une zone de 15 */
        else if(incl&&pe<p&&pe>=1.5*d.d)jeu(Object.assign({}, cotes, {p:pe}), "centre", rechNb(N)+" spires ⌀ "+D+" mm, debout, resserrée sur "+rechNb(hp+N*pe)+" mm");
        jeu(cotes, "centre", incl?note:note+", vers le bord de la carte");
        /* LE PIED AVANCÉ AU LARGE DE LA MASSE, comme pour le brin : ce qu'il prend au quart d'onde, les spires le rendent */
        const sp=conHeliceSpire(D, f), rec=+Math.min(R.p-RECH_JEU-d.wp/2-D-r-0.05, (N-1.6)*sp).toFixed(3), Nr=+(N-rec/sp).toFixed(2);
        if(rec>=2){
          const pr=incl?+Math.max(p, Math.min(1.4*D, (h-hp-r-0.1)/Nr/1.05)).toFixed(3):p;
          jeu(Object.assign({}, cotes, {N:Nr, p:pr, rec:rec}), incl?"centre":"debut", rechNb(Nr)+" spires ⌀ "+D+" mm, "+(incl?"debout, haute de "+rechNb(hp+Nr*pr):"couchée le long du bord, longue de "+rechNb(Nr*pr))+
              " mm, pied avancé de "+rechNb(rec)+" mm au large de la masse", incl?"":"long");
        }
        if(!incl)jeu(cotes, "debut", note+", le long du bord de masse", "long");
      });
    });
  }else if(motif==="pifa"){
    /* Toit + joue = un quart d'onde : Lp + (Wp − Ws) + H. Haut et large d'abord, c'est la bande ; une joue plus étroite
       raccourcit le toit quand la zone est courte. */
    const Lq=CON_C0/(4*f), H=+Math.min(h-0.1, 0.09*4*Lq).toFixed(2), W0=R.p-2*RECH_JEU-0.1;
    /* `rb` : la joue se soude à la masse, qui s'arrête souvent 0,5 à 3 mm avant le bord de la carte */
    let rb=0;
    while(rb<R.p/2&&!rechSurMasse(carte, ...R.pt(R.a/2, R.p-RECH_JEU-0.05-rb)))rb+=0.5;
    if(H<2){ out.raison="hauteur de zone "+rechNb(h)+" mm : pas de place pour une tôle"; return out; }
    [[1, 1], [1, 0.5], [0.7, 1], [1, 0.25], [0.7, 0.5], [0.5, 1], [0.5, 0.3]].forEach(function(v){
      const Wp=+Math.min(W0-rb, 0.6*Lq*v[0]).toFixed(2), Ws=+Math.max(1.5, Wp*v[1]).toFixed(2), Lp=+(Lq-H-(Wp-Ws)).toFixed(3);
      /* un raccord aux trois quarts de la largeur 50 Ω, une fois sur deux : sous le toit, −21 dB contre −16 (simulé à 1,89 GHz) */
      [0.15, 0.25].forEach((k, i)=>jeu({Lp:Lp, Wp:Wp, Ws:Ws, H:H, rb:rb, rac:+(rac*(i?0.75:1)).toFixed(2), ds:+Math.max(1.7, k*Lp).toFixed(3)}, "debut",
        "toit de "+rechNb(Lp)+" × "+rechNb(Wp)+" mm à "+rechNb(H)+" mm au-dessus de la masse, joue de "+rechNb(Ws)+" mm, patte à "+rechNb(Math.max(1.7, k*Lp))+" mm"));
    });
  }else if(motif==="cms"){
    /* Ce qui varie est le DÉGAGEMENT DE MASSE de la fiche : ×1, ×1,25, ×1,5 en
       profondeur et en longueur, sans sortir de la zone. Le brin générique
       sous la céramique : son quart d'onde se compte dans la moyenne des deux
       permittivités sous le bloc, dans l'air au-delà — bien plus long que le
       dégagement, il est donc borné à 85 % de la place (le réaccord garde de
       quoi l'allonger) et c'est le réseau d'adaptation qui fait l'accord.
       shortcut: rayonnant générique, à remplacer par le modèle du fabricant
       quand la référence est connue. */
    const b=spec.cms||{}, Lq=CON_C0/(4*f), nc=Math.sqrt((c.er+(+b.er||1))/2), na=Math.sqrt(c.eeffAir);
    const Lm0=(b.L*nc>=Lq)?Lq/nc:b.L+(Lq-b.L*nc)/na;
    const degL=+b.degL||5, degW=+b.degW||3, wr=+Math.min(+b.pastille||0.5, b.W).toFixed(3);
    [[1, 1, "centre"], [1, 1.25, "centre"], [1, 1.5, "centre"], [1.25, 1, "debut"], [1.25, 1.25, "fin"],
     [1.5, 1.5, "centre"], [1.5, 1, "fin"]].forEach(function(v){
      const dL=+Math.min(degL*v[0], R.a-2*RECH_JEU).toFixed(3), dW=+Math.min(degW*v[1], R.p).toFixed(3);
      const Lm=+Math.min(Lm0, 0.85*((dL+b.L)/2-RECH_JEU)).toFixed(3);
      jeu({degL:dL, degW:dW, Lm:Lm, wr:wr}, v[2], "puce "+rechNb(b.L)+" × "+rechNb(b.W)+" × "+rechNb(b.H)+" mm, εr "+rechNb(b.er)+
          ", dégagement de masse "+rechNb(dL)+" × "+rechNb(dW)+" mm, "+ou[v[2]]+
          " — rayonnant générique (brin de "+rechNb(Lm)+" mm sous la céramique), accordé par un réseau d'adaptation");
    });
  }else if(motif==="fente"){
    /* Trop longue pour la profondeur de la zone, elle est d'abord proposée coudée (elle reste dans
       la zone), puis droite : elle part de la zone et finit dans la carte. LE PORT LOIN DU FOND élargit la fente
       droite : simulé à 2,45 GHz, −10 dB sur 24 % de bande à 0,35, −7 dB au mieux à 0,15. Coudée, c'est l'inverse :
       −27 dB à 0,1, −8 à 0,2. */
    const Q=CON_C0/(4*f*Math.sqrt(c.eeffAir)), wf=+Math.max(Math.min(c.wf, 1.5), 0.3).toFixed(3);
    const fente=function(coude, ws, kp){
      const Ls=+(Q*rechFenteK(coude, kp, c.hAnt||c.h)).toFixed(3), tient=Ls<=R.p-RECH_JEU;
      if(coude&&tient)return;
      jeu({Ls:Ls, ws:ws, kp:kp, wf:wf, coude:coude}, coude?"debut":"centre", "fente de "+rechNb(Ls)+" × "+rechNb(ws)+" mm, port à "+rechNb(kp*Ls)+" mm du fond"+
          (coude?", coudée en L pour rester dans la zone":tient?", droite, dans la zone":", droite : elle part de la zone et finit dans la carte"));
    };
    [[0.1, 0.35], [0.15, 0.25]].forEach(([kc, kd])=>[1, 2, 0.5].forEach(function(ws){ fente(1, ws, kc); fente(0, ws, kd); }));
  }
  return out;
}

/* LA ZONE EST-ELLE UNE ENCOCHE : de la masse des deux côtés, à 0,03 longueur d'onde d'elle ? Simulé (fabrique des
   27 et 28/12/2026, réseau d'adaptation compris, loin du métal) : le monopôle y tient −10 dB sur 5 cartes sur 16,
   contre 28 sur 29 quand un côté est libre ; le centrer n'y change rien. Quatre de ces cartes ratées resimulées : le
   F inversé (droit ou à méandres) y rate aussi, la fente y tient −12 à −30 dB, sur les quatre. À 5,5 GHz le MIFA
   n'y tenait que 2 fois sur 8 ; une de ces cartes, resimulée : −5,8 dB en MIFA, −11,1 en fente, réseau compris.
   shortcut: un point sondé de chaque côté, à mi-profondeur ; en sonder plusieurs si une masse ajourée trompe. */
function rechEncoche(carte, spec){ return rechMasseCotes(carte, spec).every(Boolean); }
/* [avant, après] : y a-t-il de la masse de ce côté de la zone, le long du bord ? */
function rechMasseCotes(carte, spec){
  const R=rechRepere(carte), e=0.03*2*CON_C0/(spec.f1+spec.f2);
  return [-e, R.a+e].map(function(u){
    const [x, y]=R.pt(u, R.p/2);
    return x>=0&&x<=carte.L&&y>=0&&y<=carte.W&&rechSurMasse(carte, x, y);
  });
}

/* DU MÉTAL SOUS L'ANTENNE : la carte et lui font une cavité, qui décide de la réponse à la place de l'antenne. Journal du
   28/12/2026, réseau compris, tous motifs : à moins de 0,055 longueur d'onde, 4 cartes sur 26 tiennent la bande ; au-delà, 18 sur 28.
   Resimulé en essai rapide sur 6 cartes ratées, métal arrêté au ras de la zone d'antenne, à 1,3–8 mm : −2 → −14 dB,
   −3 → −19, −7 → −11, −8 → −11, −7 → −10, et −8 → −7. Des vis, SANS que l'antenne dépasse, déplacent la cavité au
   hasard : −11 dB avec quatre, −4 avec deux, sur la même carte.
   shortcut: un seuil unique pour tous les motifs ; un par motif quand le journal en aura assez. */
const RECH_METAL_MIN=0.055;
function rechMetalMin(spec){ return Math.ceil(RECH_METAL_MIN*2*CON_C0/(spec.f1+spec.f2)); }
/* LA CARTE EN FACE DU MÉTAL EST ELLE-MÊME UNE ANTENNE PLAQUÉE : longue d'une demi-onde (bords compris), elle coupe la bande en deux
   creux. Simulé à 1,58 GHz, métal à 5 mm : 80 mm de carte, deux creux et 6 Ω au milieu ; 60 mm, un seul creux. */
function rechCarteResonne(spec, carte, dist){
  const demi=CON_C0/(spec.f1+spec.f2), d=[carte.L, carte.W].find(x=>Math.abs((x+2*dist)/demi-1)<0.1);
  return d?" Votre carte de "+rechNb(d)+" mm résonne elle-même contre ce métal à cette fréquence : 15 mm de plus ou de moins l'évitent.":"";
}
function rechAvisMetal(spec, carte){
  const zone=carte.zone, u=typeof rechClient==="function"?rechClient(spec, "usage"):null, min=rechMetalMin(spec);
  return !u||u.ou!=="metal"||+u.dist>=min?"":"Métal à "+rechNb(+u.dist||0)+" mm sous l'antenne : trop près, la bande y est rarement tenue. "+
    (spec.technos.indexOf("fil")<0||!(+zone.h>=5)?"Cochez « Fil ou métal embouti » et donnez 5 mm de hauteur ou plus à la zone : une tôle pliée (PIFA) supporte ce métal. Sinon, laissez":"Une tôle pliée (PIFA), qui supporte ce métal, est essayée d'abord. Sinon, laissez")+
    " l'antenne dépasser du métal, au mieux avec deux vis de masse à ses côtés (deux choix de « L'usage du produit »), ou éloignez la carte à "+min+" mm au moins."+rechCarteResonne(spec, carte, +u.dist||0);
}

/* LA CARTE EST-ELLE TROP PETITE POUR LA BANDE ? Sous une demi-onde environ, la masse de la carte est la moitié de l'antenne : la bande tenable
   suit le cube de sa taille en longueurs d'onde (limite de Chu, a = demi-diagonale). Calé le 01/01/2027 sur dix cartes simulées en
   pistes de 0,25 mm ou plus, avec un réseau idéal : bande tenue à −10 dB = 0,046 à 0,085 × (ka)³ sur les cartes de ka < 1,4 (60 × 40 mm à
   915 MHz : 1,6 %, pour 1,65 % annoncés). Une 60 × 40 allongée à 60 × 80 passe de −6,9 à −11,6 dB.
   Muet contre du métal, qui prolonge la masse, et au-delà de ka = 1,5, où la loi n'est pas éprouvée.
   shortcut: l'emprise seule, sans les pièces métalliques ni le câble reliés à la masse ; les compter si un produit en dépend.
   → null | {juste, titre, texte} */
const RECH_TAILLE_K=0.05, RECH_TAILLE_MARGE=0.7, RECH_TAILLE_KA=1.5, RECH_TAILLE_TOL=0.02, RECH_TAILLE_JUSTE=0.7, RECH_TAILLE_VISE=1.3;
/* LA CARTE JUSTE : elle tient la bande, pas la bande élargie de ± 2 %, l'écart de fabrication. Sous 0,7 fois cette largeur, toutes
   les antennes simulées étaient fragiles (60 × 40 à 866 MHz, 0,29 : −2,7 dB ; 60 × 80 à 915 MHz, 0,64 : −7,2) ; à 0,86
   et au-dessus, il en existe qui tiennent (30 × 30 à 2,44 GHz : −13,4). La taille conseillée vise 1,3 : à 1,0 (60 × 95 à
   866 MHz), 43 à 45 MHz simulés pour 42 voulus, mais le creux bouge de 1,5 % d'une finesse de calcul à l'autre : −8,2 dB à ± 2 %.
   À 1,3 (60 × 105), chaque finesse tiendrait −11 une fois réglée, mais le creux bouge de 1,9 % de l'une à l'autre : −9,0 au pire des trois.
   Plus grand n'y change rien (60 × 120 : −9,0 aussi, creux à 2,7 % près) : c'est le calcul qui ne fixe pas la fréquence, pas la carte qui manque.
   shortcut: muette quand un usage est annoncé (± 3 ou 5 %), aucun calcul ne l'y cale ; l'étendre si des cartes tenues en main sont simulées. */
function rechTropPetite(spec, carte){
  const u=typeof rechClient==="function"?rechClient(spec, "usage"):null, f=spec?(+spec.f1+ +spec.f2)/2:0;
  if(!carte||!(carte.L>0&&carte.W>0&&f>0)||u&&/^metal/.test(u.ou))return null;
  const ka=Math.PI*Math.hypot(carte.L, carte.W)*f/CON_C0, tient=RECH_TAILLE_K*Math.pow(ka, 3)*f, veut=spec.f2-spec.f1;
  const sur=spec.f2*(1+RECH_TAILLE_TOL)-spec.f1*(1-RECH_TAILLE_TOL), juste=!(veut>tient);
  if(ka>RECH_TAILLE_KA||juste&&(!(tient<RECH_TAILLE_JUSTE*sur)||u&&u.ou!=="table"))return null;
  const d=Math.cbrt(RECH_TAILLE_VISE*sur/f/RECH_TAILLE_K)*CON_C0/f/Math.PI, enX=carte.bord==="gauche"||carte.bord==="droite";
  const large=enX?carte.W:carte.L, prof=Math.ceil(Math.sqrt(Math.max(0, d*d-large*large))/5)*5, mhz=x=>rechNb(Math.max(1, Math.round(x/1e6)));
  return {juste:juste, titre:juste?"Carte juste pour cette bande : antenne fragile":"Carte trop petite pour cette bande",
    texte:"C'est possible, mais en agrandissant la carte : à "+rechNb(enX?prof:carte.L)+" × "+rechNb(enX?carte.W:prof)+" mm environ, à l'opposé de l'antenne. La masse de la carte est la moitié de l'antenne. À "+
      rechNb(Math.round(f/1e6))+" MHz, "+rechNb(carte.L)+" × "+rechNb(carte.W)+" mm tiennent environ "+mhz(tient)+" MHz de large, et vous en demandez "+mhz(veut)+
      (juste?" : il en faudrait "+mhz(sur)+" pour supporter un écart de fabrication de ± 2 %. À cette taille, même une antenne conforme serait à régler après mesure, et fragile d'une carte à l'autre."
        :". Un réseau d'adaptation ou un autre dessin d'antenne n'y suffisent pas. Réduire la bande à "+mhz(tient*RECH_TAILLE_MARGE)+" MHz environ la ferait tenir, mais sans marge.")+
      " C'est une estimation tirée de nos simulations : refaites la recherche avec la nouvelle taille pour la confirmer."};
}
/* La même, une fois la recherche faite : si c'est bien le S11 qui manque, ou sa marge. */
function rechTailleEnCause(fiche, spec, carte){
  const s11=fiche&&(fiche.ecarts||[]).some(e=>e.id==="s11"&&e.ok===false), t=s11||fiche&&rechFragile(fiche, spec)?rechTropPetite(spec, carte):null;
  return t&&(s11||t.juste)?t:null;
}

function rechCandidats(carte, spec){
  const technos=(spec.technos||[]).filter(t=>RECH_MOTIFS[t]||rechPlus(t));
  const max=Math.max(0, Math.floor(+spec.essais||0));
  const refus=[], encoche=rechEncoche(carte, spec), usage=typeof rechClient==="function"?rechClient(spec, "usage"):null;
  /* CONTRE DU MÉTAL OU UN CORPS, la tôle d'abord : sa masse les lui cache. Ailleurs elle ne ferait que prendre la place d'essais plus sûrs.
     EN ENCOCHE, la fente est ajoutée aux imprimées sans attendre qu'on la coche, tant qu'elle reste dans la zone (`stricte`). */
  const cache=!!usage&&/^(metal|corps)$/.test(usage.ou)&&+usage.dist<rechMetalMin(spec), fenteEn=encoche&&technos.indexOf("fente")<0;
  let avis="";
  /* Par techno, les jeux qui TIENNENT, motifs alternés : la variété d'abord. */
  const files=technos.map(function(techno){
    const plus=rechPlus(techno);
    if(plus){
      let l=[];
      try{ l=plus.candidats(carte, spec)||[]; }catch(e){ l=[]; l.raison=e.message; }
      if(!l.length)refus.push("« "+techno+" » : "+(l.raison||"aucun candidat"));
      return l.map(x=>Object.assign(x, {techno:techno}));
    }
    /* `spec.motifs` : la fabrique de données (50-apprentissage.js) ne demande qu'un motif par carte */
    const liste=RECH_MOTIFS[techno].filter(m=>m!=="pifa"||cache||spec.motifs).sort((a, b)=>(b==="pifa")-(a==="pifa")).concat(techno==="pcb"&&fenteEn?["fente"]:[]);
    const parMotif=liste.filter(m=>!spec.motifs||spec.motifs.indexOf(m)>=0).map(function(motif){
      let jeux=[];
      try{ jeux=rechAvec(carte, spec, c=>rechJeux(motif, carte, spec, c)); }
      catch(e){ refus.push(RECH_NOMS[motif]+" : "+e.message); return []; }
      const bons=[], vus=new Set();
      let raison=jeux.raison||"";
      const lr=RECH_PROPRES[motif]&&motif!=="cms"?rechLigneRaccord(carte):null, couloir=!!carte.zone.ligne&&!RECH_PROPRES[motif];
      jeux.forEach(function(j){
        const cle=JSON.stringify([j.cotes, couloir?Object.assign({}, j.place, {pos:0}):j.place]);
        if(vus.has(cle)||(j.fin&&bons.length>=RECH_FINES_SI))return;
        vus.add(cle);
        /* Avec une zone imposée à la ligne, le motif est essayé à l'endroit puis retourné : le premier qui tient. */
        /* … puis, si son pied n'y tombe d'aucune façon, avec le pied déporté (rechExcitation). */
        for(const [miroir, deporte] of couloir?[[false, false], [true, false], [false, true], [true, true]]:lr?[[false, false], [true, false]]:[[false, false]]){
          const cand={techno:techno, motif:motif, nom:RECH_NOMS[motif], cotes:j.cotes,
                      place:(miroir||deporte)?Object.assign({}, j.place, miroir?{miroir:true}:{}, deporte?{deporte:true}:{}):j.place, accord:RECH_ACCORD[motif], note:j.note};
          if(motif==="fente"&&techno==="pcb")cand.place=Object.assign({}, cand.place, {stricte:true});
          if(motif==="cms")cand.adapte=true;       // le S11 se juge derrière un réseau d'adaptation (42-recherche.js)
          try{
            const tr=rechTracer(carte, cand, spec);
            if(tr.glisse)cand.note+=" — glissé de "+rechNb(Math.abs(tr.glisse))+" mm le long du bord, jusqu'à la masse de la carte";
            if(tr.excitation&&lr)cand.note+=(tr.miroir?", retournée":"")+" — raccordée à votre ligne par une piste de "+rechNb(j.cotes.rac)+" mm";
            else if(tr.excitation)cand.note+=(tr.miroir?", retourné":"")+(deporte?", pied déporté":"")+" — ligne d'excitation de "+rechNb(tr.excitation.long)+" mm × "+rechNb(tr.excitation.w)+" mm dans sa zone";
            bons.push(cand);
            break;
          }
          /* le refus qui parle de la zone de la ligne passe devant : c'est elle que le client peut corriger */
          catch(e){ if(!raison||(/ligne/.test(e.message)&&!/ligne/.test(raison)))raison=e.message; }
        }
      });
      if(!bons.length)refus.push(raison.indexOf(RECH_NOMS[motif])===0?raison:RECH_NOMS[motif]+" : "+(raison||"aucun jeu de cotes"));
      return bons;
    });
    const file=[];
    for(let i=0; parMotif.some(l=>i<l.length); i++)parMotif.forEach(l=>{ if(i<l.length)file.push(l[i]); });
    if(encoche&&technos.indexOf("fente")<0&&file.some(c=>c.motif==="monopole"||c.motif==="mifa"&&spec.f1>4e9))
      avis="Zone entourée de masse des deux côtés : une antenne imprimée y tient rarement la bande. "+(file.some(c=>c.motif==="fente")
          ?"Des fentes dans le plan de masse, qui y réussissent, sont essayées aussi."
          :"Cochez aussi « Fente dans le plan de masse », qui y réussit mais déborde ici de la zone, ou placez la zone dans un coin de la carte.");
    return file;
  });
  const out=[];
  for(let i=0; out.length<max&&files.some(l=>i<l.length); i++)
    files.forEach(l=>{ if(i<l.length&&out.length<max)out.push(l[i]); });
  const petite=rechTropPetite(spec, carte);
  avis=[petite?"⚠ "+petite.titre+". "+petite.texte:"", avis, rechAvisMetal(spec, carte)].filter(Boolean).join(" ");
  if(avis)out.avis=avis;
  out.forEach((cand, i)=>{ cand.id="c"+String(i+1).padStart(2, "0"); });
  const z=carte.zone, R=rechRepere(carte);
  const vides=technos.filter((t, i)=>!files[i].length);
  const dit="zone de "+rechNb(R.a)+" × "+rechNb(R.p)+" mm, haute de "+rechNb(z.h)+" mm, à "+
            rechNb((spec.f1+spec.f2)/2e9)+" GHz";
  if(!technos.length)out.raison="Aucune technologie permise dans le cahier des charges.";
  else if(!out.length&&max>0)out.raison="Aucun motif ne tient dans la "+dit+" — "+refus.join(" ; ")+"."+rechTailleQuiVa(carte, spec);
  else if(vides.length)out.raison="Aucun candidat « "+vides.join(" », « ")+" » dans la "+dit+" — "+refus.join(" ; ")+".";
  return out;
}

/* LA TAILLE QU'IL FAUDRAIT, quand aucune antenne imprimée ne tient : la zone agrandie à ses proportions,
   de 5 % en 5 %, jusqu'à ce qu'un F inversé à méandres y entre. "" si même le triple ne suffit pas, ou si la taille
   n'est pas en cause (la zone telle quelle suffirait, sans sa masse, ses pièces ou sa ligne).
   shortcut: la géométrie seule — ni la masse, ni les pièces, ni la ligne imposée ne sont regardées. */
function rechTailleQuiVa(carte, spec){
  if(spec.sansTaille||(spec.technos||[]).indexOf("pcb")<0)return "";
  const z=carte.zone, R=rechRepere(carte);
  for(let k=1; k<=3; k+=0.05){
    const a=R.a*k, p=R.p*k, essai=Object.assign({}, carte, {bord:"haut", L:a, W:p+100, masse:null, pieces:[], zone:{x1:0, y1:100, x2:a, y2:100+p, h:z.h}});
    if(rechCandidats(essai, Object.assign({}, spec, {technos:["pcb"], motifs:["mifa"], essais:1, sansTaille:true})).length)
      return k===1?"":" Il faudrait environ "+rechNb(Math.ceil(a*2)/2)+" × "+rechNb(Math.ceil(p*2)/2)+" mm à ces proportions pour une antenne imprimée.";
  }
  return "";
}

/* LES VARIANTES D'UN MOTIF : les jeux de cotes de rechJeux, leurs cotes de FORME (celles qui ne
   règlent pas la fréquence) décalées au hasard de × 0,7 à × 1,45. Les jeux types ne couvrent que cinq
   ou six formes, toujours les mêmes : c'est peu à choisir pour l'optimisation bayésienne
   (54-bayes.js), et rien à apprendre pour ses modèles (la fabrique en tire aussi).
   `suit` : la longueur compense, pour que la variante résonne près du même endroit — le bras d'un
   F inversé monté rend ce que la hauteur gagne, un fil garde pied + brin.
   → au plus `n` candidats tracés sans refus, tirés avec `h` ([0, 1[), sans doublon.
   shortcut: cotes de forme seulement, une dizaine de tirages refusés tolérés par variante ; y ajouter
   le nombre de replis d'un MIFA si les modèles montrent qu'il compte. */
const RECH_FORMES={monopole:["wr", "lc"], ifa:["ha", "d", "wb", "lp", "gp"], mifa:["ha"], brin:["h", "rec"], helice:["p", "rec"], pifa:["Ws", "ds", "rac"], fente:["ws", "kp"]};
function rechVariantes(carte, spec, motif, n, h){
  const techno=Object.keys(RECH_MOTIFS).find(t=>RECH_MOTIFS[t].indexOf(motif)>=0), cotes=RECH_FORMES[motif];
  if(!techno||!cotes||!(n>0))return [];
  const base=rechCandidats(carte, Object.assign({}, spec, {technos:[techno], motifs:[motif], essais:99})), out=[];
  if(!base.length)return out;
  const pmin=+spec.piste_min||0, pmax=+spec.piste_max||Infinity, vus=new Set(base.map(c=>JSON.stringify([c.cotes, c.place])));
  for(let k=0; out.length<n&&k<10*n; k++){
    const v=rechClone(base[Math.floor(h()*base.length)]), q=v.cotes, dits=[];
    cotes.forEach(function(c){
      if(!(q[c]>0))return;
      const avant=q[c];
      const large=c==="wb"||c==="wr";
      /* une piste ne s'affine pas, elle s'élargit : la maille suit la piste la plus étroite, et mesuré,
         × 0,78 sur une piste de 0,6 mm doublait les cellules d'une simulation complète */
      let x=avant*Math.exp(large?0.37*h():-0.36+0.73*h());
      if(large)x=Math.max(pmin, Math.min(pmax, x));
      if(c==="kp")x=Math.min(0.45, x);
      q[c]=+x.toFixed(3);
      if(motif==="ifa"&&c==="ha")q.La=+(q.La+(avant-q[c])*CON_IFA_K_BRAS).toFixed(3);
      if(motif==="ifa"&&c==="wb")q.wf=q[c];
      if(motif==="brin")q.L=+(q.L+avant-q[c]).toFixed(3);
      dits.push(conSymbole({id:c})+" × "+rechNb(q[c]/avant));
    });
    if(!(q[v.accord]>0)||(motif==="ifa"&&q.d<q.wb))continue;
    const cle=JSON.stringify([q, v.place]);
    if(vus.has(cle))continue;
    vus.add(cle);
    try{ rechTracer(carte, v, spec); }catch(_){ continue; }
    delete v.id;
    v.note=v.note.split(" — ")[0]+" — variante ("+dits.join(", ")+")";
    v.variante=true;
    out.push(v);
  }
  return out;
}

/* ==========================================================================
   Poser un candidat : les gestes du bouton « Exemple », sur la carte du client
   ========================================================================== */
/* Tout sauf l'antenne et le port : la conception, l'empilage, la carte, la
   bande, la masse et ses découpes (la zone entière quand `trous` n'est pas
   donné), les pièces. Les primitives du motif précédent sont ôtées. N'appelle
   PAS conAppliquer : c'est à qui pose l'antenne ensuite de le faire. */
function rechPoserBase(carte, spec, trous){
  conEntrer();
  CON.pile=rechClone(carte.pile);
  CON.uid=1+CON.pile.reduce((m, e)=>Math.max(m, e.uid||0), 0);
  CON.modele="";
  CON.coucheActive=conPremierCuivre();
  CON.demarrage=false;
  const f=(spec.f1+spec.f2)/2;
  CON.fcible=f;
  /* Ce que fait conGabaritDebut, SAUF rallumer le champ lointain : c'est
     rechReglages (42-recherche.js) qui décide de la phase. */
  CON.elements=[]; CON.sel=-1; CON.courant=null;
  CON.carte.L=carte.L; CON.carte.W=carte.W;
  /* 0,75 en bas et non 0,85 : un F inversé sur six (2,4 GHz) résonnait SOUS la bande simulée, et la
     retouche partait du bord au lieu de sa résonance. Mesuré : + 15 % de calcul. */
  ANT.bande.f1=spec.f1*0.75; ANT.bande.f2=spec.f2*1.15; ANT.bande.fcible=f;
  conRoleSeconde("gnd");
  /* Ce n'est plus le motif pur : ses cotes ne se balayent pas, sa fiche ne vaut plus. */
  CON.gabarit=null; CON.gabaritP={}; CON.gabaritTouche={}; CON.calcul=null;
  const bas=conCuivres()[1].e.uid;
  /* La masse : le vrai contour de la carte importée quand il a été repris, sinon le rectangle.
     Marquée `masse` : rechMotifSeul ne l'emporte pas sur la carte réelle, qui a la sienne. */
  if(carte.masse)carte.masse.forEach(function(v){
    CON.elements.push(conArrondir({type:"poly", cu:bas, net:"GND", trou:false, masse:true, pts:rechClone(v.o)}));
    v.t.forEach(t=>CON.elements.push(conArrondir({type:"poly", cu:bas, net:"", trou:true, masse:true, pts:rechClone(t)})));
  });
  else CON.elements.push(conArrondir(Object.assign(gRect(bas, "GND", 0, 0, carte.L, carte.W), {masse:true})));
  (trous||[carte.zone]).forEach(function(r){
    CON.elements.push(conArrondir(r.pts?{type:"poly", cu:bas, net:"", trou:true, pts:rechClone(r.pts)}:gRect(bas, "", r.x1, r.y1, r.x2, r.y2, true)));
  });
  ANT.primitives=ANT.primitives.filter(o=>!o.motif);
  if(typeof antPiecesRelire==="function"){
    ANT.pieces=antPiecesRelire(rechClone(carte.pieces||[]));
    ANT.carte3d={position:[0, 0, 0], rotation:[0, 0, 0]};
  }
  if(ANT.balayage)ANT.balayage.actif=false;
  CON.outil="select";
}

/* Le port vertical, de la face du dessus à la masse, SANS toucher aux
   primitives déjà posées (conPoser, lui, remplace celles du motif). */
function rechPoserPort(port){
  const prims=ANT.primitives;
  conPoser(port, null, null, []);
  ANT.primitives=prims;
  ANT.ports.forEach(p=>{ p.msl=false; });
}

/* L'ÉCART LE PLUS PETIT ENTRE DEUX CUIVRES D'UNE MÊME COUCHE QUI NE SE TOUCHENT PAS (mm), ou null.
   Chaque forme est un jeu de segments gonflé d'un rayon : le bord d'un rectangle ou d'un polygone
   (rayon 0), l'axe d'une piste (sa demi-largeur), le centre d'un via (son rayon, toutes couches). */
function rechEcartMin(elements){
  const formes=elements.filter(el=>!el.trou).map(function(el){
    if(el.type==="via")return {cu:null, s:[[el.x, el.y, el.x, el.y]], r:el.d/2, p:null};
    if(el.type==="piste")return {cu:el.cu, s:el.pts.slice(1).map((q, i)=>[el.pts[i][0], el.pts[i][1], q[0], q[1]]), r:(el.w||0)/2, p:null};
    const c=conContour(el);
    if(!c)return null;
    const p=[];
    for(let i=0; i<c.length; i+=2)p.push([c[i], c[i+1]]);
    return {cu:el.cu, s:p.map((q, i)=>[q[0], q[1], p[(i+1)%p.length][0], p[(i+1)%p.length][1]]), r:0, p:p};
  }).filter(Boolean);
  const dPS=function(px, py, s){           // point → segment
    const dx=s[2]-s[0], dy=s[3]-s[1], l=dx*dx+dy*dy, t=l>0?Math.max(0, Math.min(1, ((px-s[0])*dx+(py-s[1])*dy)/l)):0;
    return Math.hypot(px-s[0]-t*dx, py-s[1]-t*dy);
  };
  const croise=function(a, b){
    const o=(p, q, r)=>Math.sign((q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]));
    const A=[a[0], a[1]], B=[a[2], a[3]], C=[b[0], b[1]], D=[b[2], b[3]];
    return o(A, B, C)*o(A, B, D)<0&&o(C, D, A)*o(C, D, B)<0;
  };
  const dSS=(a, b)=>croise(a, b)?0:Math.min(dPS(a[0], a[1], b), dPS(a[2], a[3], b), dPS(b[0], b[1], a), dPS(b[2], b[3], a));
  const dedans=(p, x, y)=>p.reduce((v, q, i)=>{ const r=p[(i+1)%p.length];
    return ((q[1]>y)!==(r[1]>y))&&x<(r[0]-q[0])*(y-q[1])/(r[1]-q[1])+q[0]?!v:v; }, false);
  let min=null;
  for(let i=0; i<formes.length; i++)for(let j=i+1; j<formes.length; j++){
    const a=formes[i], b=formes[j];
    if(a.cu!=null&&b.cu!=null&&a.cu!==b.cu)continue;
    if((a.p&&dedans(a.p, b.s[0][0], b.s[0][1]))||(b.p&&dedans(b.p, a.s[0][0], a.s[0][1])))continue;   // l'un dans l'autre : ils se touchent
    let d=Infinity;
    a.s.forEach(u=>b.s.forEach(v=>{ d=Math.min(d, dSS(u, v)); }));
    d-=a.r+b.r;
    if(d>1e-6&&(min==null||d<min))min=d;
  }
  return min==null?null:+min.toFixed(4);
}

/* CE QUE LE CLIENT A DIT DE L'USAGE (40-cahier.js), POSÉ SOUS LA CARTE, à `dist` mm de sa face du
   dessous (z = 0) : une plaque de métal débordant de 10 mm, ou arrêtée au ras de la zone d'antenne
   (« metal_bord »), avec au besoin deux vis de masse (« metal_vis ») ; le corps, une dalle de tissu de 20 mm
   débordant de 10 mm ; la main, un bloc de tissu de 15 mm sous la partie de la carte hors de la zone
   d'antenne (on tient le produit par là). Le tissu : εr 40, σ 1,5 S/m — peau et muscle vers 2,4 GHz.
   shortcut: un seul tissu pour toutes les bandes, et maillé au pas de la carte (λ/20 dans le FR-4,
   pas dans le tissu) : l'effet de désaccord est approché ; reprendre si la main doit faire foi.
   Marqués `motif` : ils suivent le candidat sur la carte réelle (rechMotifSeul) ; `client` : rien
   d'autre n'est à eux, le rapport et le DXF ne les prennent pas pour l'antenne. */
const RECH_TISSU={er:40, sigma:1.5};
function rechClientPrims(carte, spec){
  const u=typeof rechClient==="function"?rechClient(spec, "usage"):null;
  if(!u||u.ou==="table")return [];
  const z=-Math.max(+u.dist||0, 0), L=carte.L, W=carte.W, n4=v=>+v.toFixed(4);
  const boite=(nom, mat, r, ep, er, df)=>({nom:nom, type:"boite", materiau:mat, er:er, df:df, priorite:mat==="metal"?20:5, motif:true, client:true,
                                           a:[n4(r[0]), n4(r[1]), n4(z-ep)], b:[n4(r[2]), n4(r[3]), n4(z)]});
  const zn=carte.zone;
  if(/^metal/.test(u.ou)){
    const r=[-10, -10, L+10, W+10], [i, v]={haut:[3, zn.y1], bas:[1, zn.y2], gauche:[0, zn.x2], droite:[2, zn.x1]}[carte.bord]||[];
    if(u.ou!=="metal"&&i!=null)r[i]=v;
    const l=[boite("plaque de métal (usage du client)", "metal", r, 1, 1, 0)];
    /* Deux vis de 3 mm aux deux bouts du bord de masse, jusqu'au plan de masse (la carte est percée là). Simulé, essai rapide : une
       carte d'une demi-onde résonnait contre la plaque, −7 dB quelle que soit la forme ; −17 dB avec elles, −20 avec quatre.
       shortcut: posées sans regarder les pistes de la carte réelle ; les y chercher si l'une tombe sur un signal. */
    if(u.ou==="metal_vis"&&i!=null){
      const zm=rechZHaut(carte.pile.slice(carte.pile.findIndex(e=>e.k==="cu")+1)), w=i>1?v-3:v+3;
      (i%2?[[3, w], [L-3, w]]:[[w, 3], [w, W-3]]).forEach(function(p, k){
        const o=boite("vis de masse "+(k+1)+" (usage du client)", "metal", [p[0]-1.5, p[1]-1.5, p[0]+1.5, p[1]+1.5], 0, 1, 0);
        o.b[2]=zm; l.push(o);
      });
    }
    return l;
  }
  const f=(spec.f1+spec.f2)/2, df=+Math.min(RECH_TISSU.sigma/(2*Math.PI*f*8.854e-12*RECH_TISSU.er), 2).toFixed(3);
  if(u.ou==="corps")return [boite("corps (usage du client)", "dielectrique", [-10, -10, L+10, W+10], 20, RECH_TISSU.er, df)];
  const r={haut:[0, 0, L, zn.y1], bas:[0, zn.y2, L, W], gauche:[zn.x2, 0, L, W], droite:[0, 0, zn.x1, W]}[carte.bord];
  return r&&r[2]>r[0]&&r[3]>r[1]?[boite("main (usage du client)", "dielectrique", r, 15, RECH_TISSU.er, df)]:[];
}
/* La résistance du port : la sortie RF de la puce quand le client l'a donnée, 50 Ω sinon. */
function rechRPort(spec){
  const b=typeof rechClient==="function"?rechClient(spec, "reseau"):null;
  return b&&b.z>0?+b.z:50;
}

function rechPoser(carte, cand, spec){
  const plus=rechPlus(cand.techno);
  const t=plus?null:rechTracer(carte, cand, spec);       // lève avant d'avoir rien effacé du dessin
  rechPoserBase(carte, spec, t&&t.trous);
  if(plus)plus.poser(carte, cand, spec);
  else{
    const cu=conCuivres(), uid={haut:cu[0].e.uid, bas:cu[1].e.uid}, zc=rechZHaut(CON.pile);
    t.elements.forEach(function(el){ el.cu=uid[el.cu]!=null?uid[el.cu]:uid.haut; CON.elements.push(el); });
    conPoser(t.port, t.ligne, null, t.fils);
    /* Blocs et sondes, posés sur la face du dessus. La céramique a sa priorité sous celle du cuivre : elle ne l'efface pas. */
    t.prims.forEach(function(o){
      (o.pts||[o.a, o.b]).forEach(p=>{ p[2]=+(p[2]+zc).toFixed(4); });
      ANT.primitives.push(o);
    });
  }
  const R=rechRPort(spec);
  ANT.ports.forEach(p=>{ p.msl=false; p.R=R; });
  ANT.primitives=ANT.primitives.concat(rechClientPrims(carte, spec));
  conAppliquer(true);
}

/* ==========================================================================
   Le motif seul, pour la carte réelle (45-carte-reelle.js)
   --------------------------------------------------------------------------
   Ce que rechPoser pose, MOINS la masse de la carte équivalente, dans le
   repère de la carte D'ORIGINE (décalé de carte.origine), en millimètres :
   {elements, port:{x,y,w,l}, primitives}. Les éléments portent `cu` "haut" ou
   "bas" (le second cuivre, celui de la masse) ; ceux marqués `trou` sont ce
   qu'il faut ôter de la masse réelle. Les z des primitives sont comptés du
   dessous de la carte, sur l'empilage de la carte équivalente.
   LE CANDIDAT EST POSÉ POUR DE BON (rechPoser) et relu : c'est le seul chemin
   qui vaille aussi pour les motifs de RECH_MOTIFS_PLUS, et il garantit que la
   carte réelle reçoit ce qui a été simulé. La page reste donc en conception,
   le candidat à l'écran.
   ========================================================================== */
function rechMotifSeul(carte, cand, spec){
  rechPoser(carte, cand, spec);
  const cu=conCuivres(), o=carte.origine||[0, 0];
  const elements=rechClone(CON.elements)
    .filter(el=>!el.masse)
    .map(function(el){ el.cu=el.cu===cu[1].e.uid?"bas":"haut"; conDeplacer(el, o[0], o[1]); return el; });
  const primitives=rechClone(ANT.primitives.filter(p=>p.motif)).map(function(p){
    (p.pts||[]).concat([p.a, p.b, p.c, p.gen&&p.gen.pied].filter(Boolean)).forEach(q=>{ q[0]=+(q[0]+o[0]).toFixed(4); q[1]=+(q[1]+o[1]).toFixed(4); });
    return p;
  });
  const motif={elements:elements, primitives:primitives,
          port:{x:+(ANT.port.x+o[0]).toFixed(4), y:+(ANT.port.y+o[1]).toFixed(4), w:ANT.port.w, l:ANT.port.l}};
  const exc=rechPlus(cand.techno)?null:rechTracer(carte, cand, spec).excitation;
  if(exc){
    motif.pied=[exc.pied[0]+o[0], exc.pied[1]+o[1]];
    if(exc.imposee){
      conDeplacer(exc.imposee, o[0], o[1]);
      elements.push(exc.imposee);
      const p=exc.imposee.pts[exc.imposee.pts.length-1];
      motif.port={x:p[0], y:p[1], w:exc.w, l:exc.w};
      motif.jeuLigne=RECH_JEU;
    }
  }
  return motif;
}

/* ==========================================================================
   Le réaccord d'un finaliste
   --------------------------------------------------------------------------
   Sa cote de résonance × f0/f_cible : mesuré trop haut, on l'allonge. `carte`
   et `spec` sont ceux de la recherche en cours quand ils ne sont pas donnés.
   ========================================================================== */
function rechAccorder(cand, f0, fcible, carte, spec, moitie){
  const k=f0/fcible;
  if(!(k>0)||!isFinite(k)||!cand)return null;
  carte=carte||(typeof RECH!=="undefined"?RECH.carte:null);
  spec=spec||(typeof RECH!=="undefined"?RECH.spec:null);
  const plus=rechPlus(cand.techno);
  if(plus){
    let r=null;
    try{ r=plus.accorder(cand, k, carte, spec)||null; }catch(_){}
    if(r){ r.id=cand.id+"r"; r.techno=cand.techno; }
    return r;
  }
  if(!cand.cotes||cand.cotes[cand.accord]==null)return null;
  const n=rechClone(cand);
  n.id=cand.id+"r";
  /* CE QUI COMPTE DANS LE QUART D'ONDE SANS ÊTRE LA COTE : le pied avancé d'un fil, la joue d'une tôle. Sans lui, un brin dont la
     moitié est dans son pied n'allait qu'à mi-chemin (simulé : 0,86 → 0,89 fois la cible). */
  const q=cand.cotes, fixe=q.rec>0?(q.h+q.rec)/(cand.motif==="helice"?conHeliceSpire(q.D, spec?(spec.f1+spec.f2)/2:2.4e9):1):cand.motif==="pifa"?q.H+q.Wp-q.Ws:0;
  n.cotes[n.accord]=+((q[cand.accord]+fixe)*k-fixe).toFixed(3);
  if(!(n.cotes[n.accord]>0))return null;
  /* LE SECOND BRIN SUIT LE BRAS, et prend la place qu'il laisse. Resté à sa longueur quand le bras perdait 14 %, il se désaccordait
     (1,6 GHz : −5,1 dB à ± 2 % en fréquence, pour −10,1 à la bonne longueur). */
  if(q.lp>0){
    const dL=n.cotes.La-q.La;
    n.cotes.lp=+(q.lp+RECH_SECOND_L*dL).toFixed(3); n.cotes.rp=+Math.min(n.cotes.lp-q.ha, q.rp-dL).toFixed(3);
  }
  n.note=cand.note+" — réaccordé ("+conSymbole({id:n.accord})+" × "+rechNb(k)+")";
  /* Sans carte, rien à vérifier ici : rechPoser, lui, refusera ce qui déborde. */
  if(carte&&spec){
    const tient=()=>{ try{ rechTracer(carte, n, spec); return true; }catch(_){ return false; } };
    /* Un méandre ne s'allonge que par ses dents : zone pleine en profondeur, il se refusait alors que l'empreinte
       n'en prenait que le quart en largeur (mesuré à 5,5 GHz : 4 cartes sur 9 restées 17 à 20 % trop haut).
       L'empreinte s'élargit donc (ou se resserre, quand il ne reste plus de dents) du moins qu'il faut ;
       la longueur visée, kd, ne change pas : les dents rendent ce que l'empreinte prend. Par pas de 1 % : à 5 %, on
       sautait par-dessus la seule empreinte possible dans une zone de 5 mm, et la retouche se refusait. */
    /* Une hélice qui remplit sa zone prend ses spires en plus dans la même longueur : le pas ne règle presque pas la fréquence. */
    if(n.motif==="helice"&&k>1&&!tient())n.cotes.p=+Math.max(1.5*q.d, q.p*q.N/n.cotes.N).toFixed(3);
    const Lx=n.motif==="mifa"?n.cotes.Lx:0;
    for(let i=1; !tient(); i++){
      if(!(Lx>0)||moitie&&i>100)return null;
      if(i>100)return rechAccorder(cand, fcible*(1+k)/2, fcible, carte, spec, true);       // la zone ne loge pas tout : la moitié du chemin
      const e=Math.pow(1.01, k>1?i:-i);
      n.cotes.Lx=+(Lx*e).toFixed(3);
      if(n.cotes.n===1)n.cotes.d=+(cand.cotes.d*e).toFixed(3);       // le repli reste du même côté de l'alimentation
    }
    if(Lx&&n.cotes.Lx!==Lx)n.note+=", empreinte "+rechNb(Lx)+" → "+rechNb(n.cotes.Lx)+" mm";
  }
  return n;
}
