"use strict";
/* =============================================================================
   Antenne openEMS — 22-antennes.js
   Le catalogue des motifs d'antenne imprimée : une fréquence, l'empilage et
   quelques cotes donnent un dessin complet, port compris.

   CE QUE CES FORMULES SONT, ET SURTOUT CE QU'ELLES NE SONT PAS. Ce sont les
   modèles de ligne de transmission — Hammerstad pour le microruban, le modèle
   de cavité de Balanis pour le patch. Ils ignorent tout ce qui fait la
   différence entre un calcul et une antenne : l'épaisseur du cuivre, le bord
   de la carte, le couplage entre la ligne et le patch, la masse qui n'est pas
   infinie, le connecteur. Leur écart honnête est de **2 à 5 %** sur la
   résonance, davantage sur un substrat épais ou un εr élevé.

   Cinq pour cent à 2,45 GHz, c'est 120 MHz — la largeur de toute la bande
   ISM. Un motif n'est donc PAS une antenne finie : c'est un point de départ
   qui tombe assez près pour que la première simulation soit exploitable, et
   qu'on corrige ensuite à la cote.

   POURQUOI LA GÉOMÉTRIE EST SÉPARÉE DE SA POSE. Chaque motif se décrit ici en
   deux temps : `defauts()` rend les cotes que le calcul propose, `tracer()`
   rend les formes et le port QUE CES COTES DONNENT — sans rien écrire dans le
   dessin. C'est ce qui permet au panneau d'AFFICHER un motif avant de le
   poser, et de le réafficher à chaque cote qu'on retouche. Un aperçu qui
   redessinerait la carte pour se montrer effacerait le travail en cours à
   chaque frappe ; un aperçu qui redessinerait autrement que la pose mentirait.
   Ici les deux lisent le même `tracer()`, donc ce qu'on voit est ce qu'on aura.

   LE SOLVEUR RESTE L'ARBITRE. Rien de ce qui est calculé ici n'entre dans le
   modèle FDTD autrement que comme des coordonnées de cuivre. openEMS ne sait
   pas qu'il simule un « patch » ; il simule le métal qu'on lui donne.
   ============================================================================= */

/* La vitesse de la lumière en mm/s : toutes les longueurs de ce fichier sont
   en millimètres, comme le dessin. */
const CON_C0=2.99792458e11;
/* LE SUBSTRAT MINCE CHARGE MOINS (mesuré sur openEMS, FR-4 1,6 mm, 868 MHz / 2,45 GHz / 5,5 GHz) :
   la part du champ dans le diélectrique suit g = 1 − exp(−(h / (λ₀/4)) / 0,046). Les facteurs
   des gabarits imprimés ont été calés à 2,45 GHz sur 1,6 mm : conMince rend ce qu'il faut
   multiplier leur longueur pour une autre fréquence ou une autre épaisseur, à la puissance p
   mesurée par motif (monopôle et dipôle 0,16 : +12 % à 868 MHz ; l'IFA, voir conIfaMince).
   shortcut: deux points par motif, un seul substrat ; borné à ±30 %, à recaler sur d'autres
   mesures (433 MHz, substrats minces) — la recherche du mode client, elle, mesure et retouche. */
/* L'épaisseur qui charge une ANTENNE est celle de toute la carte (hAnt) : sous elle, le cuivre de
   toutes les couches est ôté. Celle du premier isolant (h) ne vaut que pour une ligne. Sur 4 couches
   (0,175 mm de préimprégné), la confondre allongeait un MIFA de 868 MHz jusqu'à résonner sous 700 MHz. */
function conChargeSubstrat(c){ return 1-Math.exp(-(c.hAnt||c.h)*4*c.f/CON_C0/0.046); }
function conMince(c,p){
  const ref=1-Math.exp(-1.53*4*2.45e9/CON_C0/0.046);   // le calage : 2,45 GHz, 1,53 mm de FR-4
  return Math.min(1.3,Math.max(0.77,Math.pow(ref/conChargeSubstrat(c),p)));
}

/* ==========================================================================
   Le substrat vu par les formules
   --------------------------------------------------------------------------
   C'est le diélectrique entre la PREMIÈRE couche de cuivre et la SUIVANTE :
   une antenne imprimée travaille contre le plan qui est juste en dessous
   d'elle, pas contre le dessous de la carte. Sur un empilage à quatre
   couches, prendre l'épaisseur totale donnerait un patch deux fois trop
   court.
   ========================================================================== */
function conSubstrat(){
  const cu=conCuivres();
  if(cu.length<2)return {h:1.6, er:4.3, df:0.02, complet:false};
  let h=0,s=0,sdf=0;
  for(let i=cu[0].i+1;i<cu[1].i;i++){
    const e=CON.pile[i];
    if(e.k!=="die")continue;
    h+=e.ep; s+=e.ep*(e.er||1); sdf+=e.ep*(e.df||0);
  }
  if(!(h>0))return {h:1.6, er:4.3, df:0.02, complet:false};
  let hAnt=0;
  for(let i=cu[0].i+1;i<cu[cu.length-1].i;i++)if(CON.pile[i].k==="die")hAnt+=CON.pile[i].ep;
  return {h:h, hAnt:hAnt, er:s/h, df:sdf/h, complet:true};
}

/* ==========================================================================
   Microruban : synthèse et analyse (Hammerstad-Jensen, forme usuelle)
   ========================================================================== */
/* La largeur qui donne Z0 sur ce substrat. Les deux branches de la formule
   se recouvrent : on prend celle qui est valable dans le domaine où tombe le
   résultat, ce qui est la façon dont la synthèse est écrite. */
function conLargeurMicroruban(Z0,er,h){
  const A=Z0/60*Math.sqrt((er+1)/2)+(er-1)/(er+1)*(0.23+0.11/er);
  let wh=8*Math.exp(A)/(Math.exp(2*A)-2);
  if(!(wh>0)||wh>2){
    const B=377*Math.PI/(2*Z0*Math.sqrt(er));
    wh=2/Math.PI*(B-1-Math.log(2*B-1)+
        (er-1)/(2*er)*(Math.log(B-1)+0.39-0.61/er));
  }
  return Math.max(0.05,+(wh*h).toFixed(3));
}

/* La permittivité effective : une partie du champ passe dans l'air, la ligne
   est donc plus rapide que le substrat ne le laisserait croire. */
function conEeff(er,h,w){
  return (er+1)/2+(er-1)/2*Math.pow(1+12*h/Math.max(w,1e-6),-0.5);
}

/* L'impédance d'une largeur donnée : elle sert à DIRE ce que la ligne fait
   vraiment, une fois la largeur arrondie à une cote dessinable. Une synthèse
   qui ne se relit pas est une synthèse qu'on croit sur parole. */
function conZ0Microruban(er,h,w){
  const ee=conEeff(er,h,w), u=w/h;
  return (u<=1)
    ? 60/Math.sqrt(ee)*Math.log(8/u+u/4)
    : 120*Math.PI/(Math.sqrt(ee)*(u+1.393+0.667*Math.log(u+1.444)));
}

/* ==========================================================================
   Le contexte de calcul
   --------------------------------------------------------------------------
   Ce que TOUS les motifs lisent avant de calculer quoi que ce soit : la
   fréquence visée, le substrat, et la largeur de ligne 50 Ω qui en découle.
   Il est refait à chaque appel plutôt que retenu : changer une permittivité
   dans l'empilage doit changer le dessin proposé à la frappe suivante.
   ========================================================================== */
function conContexte(){
  const s=conSubstrat();
  const wmax=(CON.wmax>0)?CON.wmax:0;
  const wf50=conLargeurMicroruban(50,s.er,s.h);
  return {
    f:CON.fcible, s:s, er:s.er, h:s.h, hAnt:s.hAnt, df:s.df,
    /* La largeur de piste maximale, quand on en a imposé une (0 : aucune).
       `wf50` garde la largeur que 50 Ω demanderait, `wf` celle qu'on a le
       droit de dessiner : la fiche compare les deux pour dire ce que la
       borne coûte en adaptation. */
    wmax:wmax, wf50:wf50,
    wf:wmax>0?Math.min(wf50,wmax):wf50,
    /* Le brin d'une antenne qui sort du plan de masse a la moitié de son
       champ dans l'air : (εr+1)/2 est l'approximation d'usage, et elle vaut
       pour le monopôle, l'IFA, le MIFA et le dipôle. */
    eeffAir:(s.er+1)/2
  };
}

/* ==========================================================================
   La largeur de piste maximale
   --------------------------------------------------------------------------
   Une contrainte de fabrication ou de place — « pas de piste plus large que
   0,5 mm » — et non une règle d'antenne. Elle BORNE les largeurs que les
   motifs proposent (champs marqués `piste`), et c'est aux motifs de calculer
   leurs longueurs APRÈS la borne : le bras d'un IFA se compte sur l'axe du
   cuivre, une ligne étroite n'a pas le même εr effectif qu'une large. Borner
   après coup rendrait des largeurs justes et des longueurs fausses.

   Une largeur tapée à la main au-delà de la borne n'est PAS rabotée : c'est
   une décision, et la fiche la signale au lieu de la défaire. */
function conBorne(c,w){ return (c&&c.wmax>0)?Math.min(w,c.wmax):w; }

/* Les champs de piste qui dépassent la borne, dans les cotes `p`. */
function conPistesHorsBorne(g,c,p){
  if(!(c.wmax>0))return [];
  return g.champs.filter(ch=>ch.piste&&p[ch.id]!=null&&
                             +p[ch.id]>c.wmax*(1+1e-6));
}

/* ==========================================================================
   Les formes, écrites sans savoir sur quelle couche elles iront
   --------------------------------------------------------------------------
   « haut » et « bas » désignent la première et la seconde couche de cuivre.
   La traduction en `uid` se fait à la pose : un motif calculé pour un aperçu
   n'a pas à connaître l'empilage courant, et un motif posé ne doit pas
   inventer une couche qui n'existe pas.
   ========================================================================== */
function gRect(cu,net,x1,y1,x2,y2,trou){
  return {type:"rect", cu:cu, net:trou?"":net, trou:!!trou,
          x1:x1, y1:y1, x2:x2, y2:y2};
}
function gPiste(cu,net,pts,w){
  return {type:"piste", cu:cu, net:net, trou:false,
          pts:pts.map(q=>q.slice()), w:w};
}
function gVia(net,x,y,d){
  return {type:"via", cu:"haut", net:net, trou:false, x:x, y:y, d:d};
}
/* Une cote de l'aperçu : deux points, un décalage perpendiculaire en
   millimètres (positif = vers la droite ou vers le haut), et le nom de la
   grandeur. `id` est celui du champ de saisie — c'est ce qui permet au
   panneau d'allumer la cote du champ qu'on est en train de régler. */
function gCote(id,x1,y1,x2,y2,dec,t,sec){
  return {id:id, x1:x1, y1:y1, x2:x2, y2:y2, dec:dec||0, t:t, sec:!!sec};
}
/* Un REPÈRE, pour les longueurs qu'une ligne de cote ne saurait porter : la
   largeur d'une piste, la largeur d'une encoche, le diamètre d'un via. À
   l'échelle du dessin, ces cotes-là font deux pixels — la ligne, ses deux
   tirets et son étiquette ne tiendraient pas. Un trait part donc du détail et
   va poser son nom là où il reste de la place, comme sur un plan.

   `x,y` : le point désigné. `tx,ty` : où l'étiquette se pose. Un repère est
   secondaire par défaut : c'est une largeur, pas la cote qui fait résonner. */
function gRepere(id,x,y,tx,ty,t,sec){
  return {id:id, rep:true, x1:x, y1:y, x2:tx, y2:ty, dec:0, t:t,
          sec:(sec===undefined)?true:!!sec};
}

/* ==========================================================================
   Le symbole d'une cote : la MÊME lettre sur le dessin et sur le champ
   --------------------------------------------------------------------------
   Sans elle, il faut lire « longueur du bras » dans la liste et deviner que
   c'est le « La » du dessin. Le symbole est donné par l'identifiant du champ
   plutôt que répété dans chaque motif, et c'est voulu : la même lettre désigne
   la même grandeur d'un motif à l'autre — `wf` est toujours la largeur du brin
   d'alimentation, `Lg` toujours le plan de masse. Un motif qui aurait besoin
   d'une lettre à lui pose `sym` sur son champ.
   ========================================================================== */
const CON_SYMBOLES={
  L:"L", W:"W", y0:"y₀", g:"g", Lf:"Lf", marge:"m",
  Lm:"Lm", wr:"wr", Lg:"Lg", Lb:"Lb", wf:"wf",
  La:"La", ha:"ha", wb:"wb", d:"d", sc:"sc", dVia:"⌀via",
  ed:"ed", gd:"gd",
  Lx:"Lx", n:"n", wd:"wd", ov:"ov", Ll:"ℓ"
};
function conSymbole(ch){
  return ch.sym||CON_SYMBOLES[ch.id]||ch.id;
}

/* ==========================================================================
   1. Le patch rectangulaire, alimenté par une ligne encastrée
   --------------------------------------------------------------------------
   C'est l'antenne imprimée de référence, et c'est aussi celle dont le calcul
   à la main est le plus sûr : modèle de cavité, deux fentes rayonnantes, une
   longueur qui vaut une demi-longueur d'onde dans le substrat moins
   l'allongement des bords.

   L'ENCASTREMENT N'EST PAS UN ORNEMENT. Le bord d'un patch présente 150 à
   250 Ω : y brancher une ligne 50 Ω rend un S11 de −3 dB, c'est-à-dire une
   antenne qui renvoie la moitié de ce qu'on lui donne. On entre donc la ligne
   DANS le patch, à la profondeur où l'impédance vaut 50 Ω — elle varie en
   cos²(π·y/L), ce qui est la seule chose qu'il faut retenir.
   ========================================================================== */
/* LES DEUX CORRECTIONS MESURÉES DU PATCH (HISTORIQUE.md § 1, octobre 2026).

   - LA LONGUEUR. Le modèle de cavité la surestime, d'autant plus que le
     substrat est épais devant la longueur d'onde ; et les encoches, quand
     elles prennent une bonne part de la largeur (un tiers à 5,8 GHz), rendent
     de la fréquence : L = L_formule · (1 − 3,0·h/λ₀ + 0,72·q²), q étant la
     part de la largeur prise par la ligne et ses deux encoches. Recalée le
     26/12/2026 sur neuf calculs à la maille v5 (FR-4 1,53 mm de 433 MHz à
     5,8 GHz, RO4350B 0,762 mm à 2,45 et 5,8 GHz), à 1,5 % près. L'ancienne
     loi en racine de h/λ₀ posait le patch de 5,8 GHz 8 % trop haut.
   - LA RÉSISTANCE DE BORD, d'où sort l'encastrement. C'est la cavité avec ses
     TROIS pertes : R = 1,2·(4/π)·η₀·(L/W)·x / (tan δ + δ_cuivre/h + 225·x²),
     x = h/λ₀. Sous 1 GHz les pertes du FR-4 l'écrasent (43 Ω au bord à
     433 MHz : aucun encastrement), à 5,8 GHz c'est le rayonnement. Les deux
     coefficients sortent de huit cas simulés (26/12/2026 : FR-4 de 433 MHz à
     5,8 GHz, FR-4 à 0,012, RO4003C, RO4350B à 2,45 et 5,8 GHz), à 20 % près :
     −14 dB à 433 MHz, −18 dB ou mieux ailleurs. L'ancienne loi ne connaissait
     pas la fréquence : −8 dB à 433 MHz et à 5,8 GHz. */
const PATCH_K_EPAISSEUR=3.0, PATCH_K_ENCOCHE=0.72;
function patchCorrLongueur(h,f,q){
  /* shortcut: h/λ₀ et q bornés à la plage mesurée (0,03 et 0,4), à mesurer au-delà si un patch en sort. */
  return 1-PATCH_K_EPAISSEUR*Math.min(h*f/CON_C0,0.03)+PATCH_K_ENCOCHE*Math.pow(Math.min(q||0,0.4),2);
}
/* La résistance au bord d'un patch de largeur W à la fréquence visée. */
const PATCH_R_GAIN=1.2, PATCH_R_RAYON=225;
function patchRbord(c,W){
  const x=c.h*c.f/CON_C0, L=CON_C0/(2*c.f*Math.sqrt(conEeff(c.er,c.h,W)));
  const peau=Math.sqrt(1/(Math.PI*c.f*4e-7*Math.PI*5.8e7))*1000;     // cuivre, en mm comme h
  /* shortcut: le rayonnement ne croît plus au-delà de h/λ₀ = 0,0224, sur un seul cas (FR-4 1,53 mm à 5,8 GHz) ; à mesurer si un patch plus épais sort. */
  const pertes=(isFinite(c.df)?c.df:0.02)+peau/c.h+PATCH_R_RAYON*Math.pow(Math.min(x,0.0224),2);
  return PATCH_R_GAIN*480*(L/W)*x/pertes;
}

/* L'allongement d'un bord (Hammerstad), et la résonance que des cotes dessinées donnent. */
function patchDL(c,W){
  const ee=conEeff(c.er,c.h,W);
  return 0.412*c.h*(ee+0.3)*(W/c.h+0.264)/((ee-0.258)*(W/c.h+0.8));
}
function patchFestim(c,L,W,q){
  const f=CON_C0/(2*(L+2*patchDL(c,W))*Math.sqrt(conEeff(c.er,c.h,W)));
  return f*patchCorrLongueur(c.h,f,q);
}

const CON_MOTIF_PATCH={
  id:"patch", nom:"Patch rectangulaire", role:"gnd",
  aide:"l'antenne imprimée de référence, ligne encastrée à 50 Ω",
  besoin:"Il faut au moins deux couches de cuivre : un patch rayonne CONTRE "+
         "un plan de masse.",
  champs:[
    {id:"L",  nom:"longueur du patch",
     aide:"c'est elle qui fixe la résonance : λ/2 dans le substrat, moins "+
          "l'allongement des bords"},
    {id:"W",  nom:"largeur du patch",
     aide:"elle décide du rendement et de l'impédance de bord, peu de la "+
          "fréquence"},
    {id:"y0", nom:"encastrement",
     aide:"la profondeur d'entrée de la ligne dans le patch : c'est le "+
          "réglage d'adaptation, et la cote la moins sûre du motif. Le "+
          "calcul est recalé sur huit cas simulés (FR-4, RO4003C, RO4350B, "+
          "433 MHz à 5,8 GHz) ; sur un autre stratifié, balayez-le"},
    {id:"wf", nom:"largeur de la ligne", piste:true, z50:true,
     aide:"synthétisée pour 50 Ω sur ce substrat"},
    {id:"g",  nom:"largeur des encoches",
     aide:"le vide qui isole la ligne du cuivre du patch sur toute la "+
          "profondeur d'encastrement. Elles ajoutent une capacité que le "+
          "modèle de cavité ignore : plus serrées, mieux adapté — 8 dB "+
          "gagnés de 3,5 à 1,5 mm sur le cas mesuré"},
    {id:"Lf", nom:"longueur de ligne",
     aide:"entre le bord de la carte, où est le port, et le patch"},
    {id:"marge", nom:"marge de carte",
     aide:"le substrat et la masse qui dépassent du patch"}
  ],
  defauts:function(c){
    const er=c.er, h=c.h, f=c.f;
    /* La largeur : celle qui donne le meilleur rendement pour ce substrat. */
    const W=CON_C0/(2*f)*Math.sqrt(2/(er+1));
    const ee=conEeff(er,h,W);
    /* L'allongement des bords : le champ déborde du patch, il est donc
       électriquement plus long qu'il n'est dessiné. Deux fois 0,4 mm sur un
       FR-4 de 1,6 mm — soit 2 % de la longueur à 2,45 GHz. */
    const dL=patchDL(c,W);
    /* Puis la correction mesurée (voir `patchCorrLongueur`). */
    const g=Math.max(c.wf*0.48,0.3);
    const L=(CON_C0/(2*f*Math.sqrt(ee))-2*dL)*patchCorrLongueur(h,f,(c.wf+2*g)/W);
    /* L'impédance au bord, par la conductance de fente, corrigée par la
       mesure (voir `patchRbord`). */
    const Rin=patchRbord(c,W);
    return {
      W:W, L:L,
      y0:(Rin>50)?(L/Math.PI)*Math.acos(Math.sqrt(50/Rin)):0,
      wf:c.wf,
      /* Des encoches à la moitié de la ligne : de 1,25 à 2 mm pour 3,1 mm de
         ligne, le S₁₁ restait sous −30 dB (croisement g × y₀ prolongé). */
      g:g,
      Lf:Math.max(6,4*h),
      marge:Math.max(3*h,2)
    };
  },
  tracer:function(c,p){
    const Lb=p.Lf+p.L+p.marge, Wb=p.W+2*p.marge;
    const x0=p.Lf, yb=(Wb-p.W)/2, yc=Wb/2;
    const formes=[
      /* Le plan de masse : toute la carte. Un patch dont la masse s'arrête au
         bord du patch rayonne vers l'arrière et son impédance n'est plus
         celle du calcul. */
      gRect("bas","GND",0,0,Lb,Wb),
      gRect("haut","ANTENNE",x0,yb,x0+p.L,yb+p.W),
      gPiste("haut","ANTENNE",[[0,yc],[x0+p.y0,yc]],p.wf)
    ];
    /* Les deux encoches : elles isolent la ligne du cuivre du patch sur toute
       la profondeur d'encastrement. Sans elles, la ligne touche le bord et
       l'encastrement ne sert à rien. */
    if(p.y0>0.05){
      formes.push(gRect("haut","",x0,yc+p.wf/2,x0+p.y0,yc+p.wf/2+p.g,true));
      formes.push(gRect("haut","",x0,yc-p.wf/2-p.g,x0+p.y0,yc-p.wf/2,true));
    }

    /* Ce que les cotes DESSINÉES donnent, et non ce que le calcul proposait :
       c'est tout l'intérêt d'une cote qu'on retouche à la main. */
    const ee=conEeff(c.er,c.h,p.W), dL=patchDL(c,p.W);
    const festim=patchFestim(c,p.L,p.W,p.y0>0.05?(p.wf+2*p.g)/p.W:0);
    const Rin=patchRbord(c,p.W);
    const Zin=Rin*Math.pow(Math.cos(Math.PI*p.y0/Math.max(p.L,1e-6)),2);

    return {
      carte:{L:Lb, W:Wb},
      formes:formes,
      port:{x:p.wf/4, y:yc, w:p.wf/2, l:p.wf},
      /* LA LIGNE D'ALIMENTATION, DÉCLARÉE POUR CE QU'ELLE EST. Le port est au
         bord de la carte, le patch commence `Lf` plus loin : l'impédance lue
         au port n'est donc pas celle de l'antenne, elle en est la rotation le
         long de ce ruban. La déclarer permet de la ramener au pied du patch —
         le seul endroit où elle dise quoi corriger SUR l'antenne. Elle
         n'améliore aucune adaptation, et ne le prétend pas. */
      ligne:{d:p.Lf, w:p.wf},
      cotes:[
        gCote("L",x0,0,x0+p.L,0,-2.2,"L"),
        gCote("W",Lb,yb,Lb,yb+p.W,2.2,"W"),
        gCote("y0",x0,yb+p.W,x0+p.y0,yb+p.W,p.marge+2.2,"y₀"),
        gCote("Lf",0,0,x0,0,-2.2,"Lf"),
        gCote("marge",0,0,0,yb,-2.2,"m",true),
        gRepere("wf",x0*0.5,yc+p.wf/2,-4,yc+3,"wf"),
        gRepere("g",x0+Math.max(p.y0,0.6)*0.5,yc+p.wf/2+p.g/2,
                x0+p.L*0.6,Wb+7,"g")
      ],
      calcul:{
        titre:"Patch rectangulaire",
        resume:"L = "+conLong(p.L,2)+", W = "+conLong(p.W,2)+", "+
               "ligne "+conLong(p.wf,2)+" encastrée de "+conLong(p.y0,2),
        festim:festim,
        lignes:[
          ["Substrat", "εr = "+c.er.toFixed(3)+" · tanδ = "+c.df.toFixed(4)+
                       " · h = "+conLong(c.h,3)],
          ["εr effectif", ee.toFixed(3)],
          ["Allongement des bords ΔL", conLong(dL,3)+" (×2)"],
          /* LA RÉSISTANCE DE BORD EST LE TERME LE PLUS FRAGILE DU MOTIF, et
             c'est celui dont dépend l'encastrement. Elle sort du modèle de
             cavité, recalé par patchRbord sur huit cas simulés :
             hors de cette plage la correction est extrapolée, et c'est le
             balayage qui tranche. */
          ["Impédance au bord", Rin.toFixed(0)+" Ω  (modèle de cavité recalé "+
                                "sur mesures — balayez y₀)"],
          ["Impédance à l'encastrement", Zin.toFixed(1)+" Ω"],
          ["Ligne d'alimentation", conLong(p.wf,3)+" → "+
           conZ0Microruban(c.er,c.h,p.wf).toFixed(1)+" Ω"],
          ["Carte", conLong(Lb,2)+" × "+conLong(Wb,2)]
        ]
      }
    };
  }
};

/* ==========================================================================
   2. Le monopôle imprimé sur masse tronquée
   --------------------------------------------------------------------------
   L'antenne des modules radio : un brin de cuivre au-dessus d'un plan de
   masse qui s'arrête. Elle est large de bande, peu sensible au substrat, et
   sa longueur se calcule au quart d'onde — à ceci près que le champ se
   partage entre l'air et le substrat, d'où un εr effectif proche de
   (εr+1)/2.

   CE QUI LA FAIT MARCHER N'EST PAS LE BRIN, C'EST LA MASSE. Le plan de masse
   tronqué est le second bras du dipôle : sa longueur change la résonance
   autant que celle du brin, et une carte plus courte que ce motif ne rendra
   pas le même résultat. C'est pour cela que la carte entière est dessinée, et
   pas seulement l'antenne.
   ========================================================================== */
/* LA LONGUEUR DU MONOPÔLE, mesurée sur openEMS (26/12/2026, FR-4 1,53 mm, masse de 0,8 brin) : le quart
   d'onde dans (εr+1)/2 rend un brin bien trop court, et UN BRIN LARGE RÉSONNE PLUS BAS : sa largeur
   compte pour 0,38 de longueur. L'ancienne loi (1,29 quart, sans la largeur) tombait 11 % trop bas à
   5,8 GHz, où le brin est presque aussi large que long. Quatre cas, 433 MHz à 5,8 GHz, à 1,5 %.
   shortcut: un seul stratifié et une seule épaisseur, à recaler si un autre s'en écarte. */
const MONO_K_LONGUEUR=1.452, MONO_K_LARGEUR=0.38;
function monoLongueur(c,wr){
  return MONO_K_LONGUEUR*conMince(c,0.065)*CON_C0/(4*c.f*Math.sqrt(c.eeffAir))-MONO_K_LARGEUR*wr;
}

const CON_MOTIF_MONOPOLE={
  id:"monopole", nom:"Monopôle imprimé", role:"gnd",
  aide:"un brin quart d'onde sur masse tronquée : l'antenne des modules radio",
  besoin:"Il faut au moins deux couches de cuivre : le monopôle imprimé "+
         "travaille contre une masse tronquée.",
  champs:[
    {id:"Lm", nom:"longueur du brin",
     aide:"le quart d'onde : c'est la cote qui fixe la résonance"},
    {id:"wr", nom:"largeur du brin", piste:true,
     aide:"plus il est large, plus la bande est large et la résonance basse"},
    {id:"Lg", nom:"masse tronquée",
     aide:"c'est le second bras de l'antenne : la raccourcir déplace la "+
          "résonance"},
    {id:"wf", nom:"largeur de la ligne", piste:true, z50:true,
     aide:"synthétisée pour 50 Ω"},
    {id:"Lb", nom:"largeur de la carte", aide:"de part et d'autre du brin"},
    {id:"marge", nom:"marge au-dessus du brin",
     aide:"le substrat qui dépasse du bout du brin"}
  ],
  defauts:function(c){
    const Lq=CON_C0/(4*c.f*Math.sqrt(c.eeffAir));
    const wr=conBorne(c,Math.max(2*c.wf,Lq/6));
    const marge=Math.max(3*c.h,2);
    const Lm=monoLongueur(c,wr);
    return {
      Lm:Lm, wr:wr,
      Lg:Math.max(Lm*0.8,10),
      wf:c.wf,
      Lb:Math.max(wr+4*marge,20),
      marge:marge
    };
  },
  tracer:function(c,p){
    const Lb=p.Lb, Wb=p.Lg+p.Lm+p.marge, xc=Lb/2;
    const large=p.lc||p.wr, festim=c.f*(monoLongueur(c,large)+MONO_K_LARGEUR*large)/(p.Lm+MONO_K_LARGEUR*large);
    return {
      carte:{L:Lb, W:Wb},
      formes:[
        gRect("bas","GND",0,0,Lb,p.Lg),
        gPiste("haut","ANTENNE",[[xc,0],[xc,p.Lg]],p.wf),
        /* `hp` (la recherche, 41) : le brin garde la largeur de la ligne sur `hp` mm, puis s'élargit */
        ...(p.hp>0?[gRect("haut","ANTENNE",xc-p.wf/2,p.Lg,xc+p.wf/2,p.Lg+p.hp)]:[]),
        gRect("haut","ANTENNE",xc-p.wr/2,p.Lg+(p.hp||0),xc+p.wr/2,p.Lg+p.Lm),
        /* `lc`, `hc` (la recherche, 41) : LE CADRE, un contour de `lc` mm de large en piste de `wr`, posé à `hc` mm du bord de masse
           autour du brin. Il rend la bande d'un brin large sans piste large. */
        ...(p.lc>0?[gRect("haut","ANTENNE",xc-p.lc/2,p.Lg+p.hc,xc+p.lc/2,p.Lg+p.hc+p.wr),
                    gRect("haut","ANTENNE",xc-p.lc/2,p.Lg+p.Lm-p.wr,xc+p.lc/2,p.Lg+p.Lm),
                    gRect("haut","ANTENNE",xc-p.lc/2,p.Lg+p.hc,xc-p.lc/2+p.wr,p.Lg+p.Lm),
                    gRect("haut","ANTENNE",xc+p.lc/2-p.wr,p.Lg+p.hc,xc+p.lc/2,p.Lg+p.Lm)]:[])
      ],
      port:{x:xc, y:p.wf/4, w:p.wf, l:p.wf/2},
      /* Le brin commence où la masse s'arrête : c'est `Lg` de ruban entre le
         port et le pied de l'antenne. */
      ligne:{d:p.Lg, w:p.wf},
      cotes:[
        gCote("Lm",Lb,p.Lg,Lb,p.Lg+p.Lm,2.2,"Lm"),
        gCote("Lg",0,0,0,p.Lg,-2.2,"Lg"),
        gCote("wr",xc-p.wr/2,p.Lg+p.Lm,xc+p.wr/2,p.Lg+p.Lm,2.2,"wr"),
        gCote("marge",Lb,p.Lg+p.Lm,Lb,Wb,2.2,"m",true),
        gCote("Lb",0,0,Lb,0,-2.2,"Lb",true),
        gRepere("wf",xc+p.wf/2,p.Lg*0.45,Lb+4,p.Lg*0.45,"wf")
      ],
      calcul:{
        titre:"Monopôle imprimé",
        resume:"brin "+conLong(p.Lm,2)+" × "+conLong(p.wr,2)+(p.lc>0?" dans un cadre de "+conLong(p.lc,2):"")+
               " sur masse de "+conLong(p.Lg,1),
        festim:festim,
        lignes:[
          ["εr effectif retenu", c.eeffAir.toFixed(3)+
             "  ((εr+1)/2 : le brin est hors masse)"],
          ["Quart d'onde calculé",
             conLong(CON_C0/(4*c.f*Math.sqrt(c.eeffAir)),3)],
          ["Masse tronquée", conLong(p.Lg,2)+" — c'est le second bras"],
          ["Ligne d'alimentation", conLong(p.wf,3)+" → "+
           conZ0Microruban(c.er,c.h,p.wf).toFixed(1)+" Ω"],
          ["Carte", conLong(Lb,2)+" × "+conLong(Wb,2)]
        ]
      }
    };
  }
};

/* ==========================================================================
   3. L'antenne F inversé imprimée (IFA)
   --------------------------------------------------------------------------
   Celle qu'on trouve dans presque tout objet connecté : un quart d'onde
   replié au-dessus du bord d'un plan de masse, court-circuité à une
   extrémité, alimenté un peu plus loin. Le court-circuit et le point
   d'alimentation forment une boucle dont la position règle l'impédance sans
   toucher à la résonance — c'est tout son intérêt, et c'est aussi ce qui la
   rend délicate : deux réglages qui interagissent.

   LES COTES SORTENT D'UN CALCUL, ET NON D'UNE ANTENNE RECOPIÉE. Ce gabarit
   posait auparavant les cotes relevées sur une antenne publiée, remises à
   l'échelle de la fréquence visée par une simple règle de trois. Cela faisait
   deux défauts en un : les valeurs ne valaient que pour les deux épaisseurs de
   substrat tabulées, et rien ne bougeait quand on changeait de permittivité.
   Les règles classiques du F inversé imprimé sont posées ici à la place, et
   chacune est écrite en face de sa cote :

       développé (sc + ha + bras)   =  λ₀ / (4·√εeff)   avec εeff ≈ 1,20
       hauteur au-dessus de la masse  ha  =  λ₀ / 20    (plage λ₀/40 … λ₀/20)
       écartement court-circuit → alim  d  =  λ₀ / 40   (réglage d'impédance)
       largeur des brins                   =  λ₀ / 100
       plan de masse                   Lg  ≥  λ₀ / 4
       couture de masse : un via tous les λ₀ / 20 au plus

   Aucun de ces nombres n'est un relevé : ce sont les proportions d'usage du
   motif, recalculées à chaque frappe. À 2,45 GHz elles rendent un bras de
   21,6 mm à 6,1 mm de la masse pour un développé de 27,93 mm — la taille des
   antennes des modules du commerce, ce qui est le seul contrôle qu'une règle
   de proportion accepte de passer.

   ELLES SUIVENT LA FRÉQUENCE, ET PRESQUE PAS LE SUBSTRAT — il faut le dire
   plutôt que de le laisser croire. Toutes sont écrites en λ₀, et le εeff
   retenu est une constante : changer la permittivité de l'empilage ne bouge
   donc ni le bras, ni la hauteur, ni l'écartement. Le substrat n'entre que
   par ce qui ne rayonne pas — la marge de carte et la profondeur du décroché.
   Ce n'est pas un oubli : un brin imprimé fin voit un εeff qui va d'environ
   1,05 sur un substrat mince à 1,20 sur un 1,6 mm, soit 7 % sur la longueur
   — l'ordre de l'écart que ce genre de modèle annonce déjà. Prendre le haut
   de la plage raccourcit donc légèrement le développé sur substrat mince, et
   c'est le solveur qui tranche, comme pour toute cote de départ.

   POURQUOI εeff ≈ 1,20 ET NON (εr+1)/2. Le monopôle et le MIFA de ce fichier
   prennent (εr+1)/2 — l'hypothèse du champ partagé moitié dans l'air, moitié
   dans le substrat, qui vaut pour un ruban large sur un substrat épais. Un
   brin d'un millimètre posé sur 1,6 mm de FR-4 n'est pas dans ce cas : il
   garde presque tout son champ dans l'air, et le raccourcissement dû au
   diélectrique se compte en pour-cent, pas en moitiés. 1,20 est la valeur
   d'usage pour un brin imprimé fin au bord d'une carte ; prendre 2,7 ici
   rendrait un développé de 18,6 mm à 2,45 GHz, soit une antenne qui
   résonnerait un bon tiers trop haut.

   LE COURT-CIRCUIT EST UN VIA, ET IL EST RÉEL. Il relie le bras à la masse de
   la face opposée, et il entre dans le modèle comme un cylindre métallisé —
   pas comme une hypothèse. Un IFA dont le court-circuit serait oublié ne
   résonne pas du tout ; le S11 le dirait, mais trop tard. Il y en a DEUX
   plutôt qu'un : le modèle classique court-circuite par un ruban de la
   largeur du brin, et deux vias côte à côte en approchent l'inductance mieux
   qu'un seul au milieu.

   LA LONGUEUR QUI RÉSONNE EST LE DÉVELOPPÉ : le chemin que le courant
   parcourt du court-circuit au bout ouvert. Trois morceaux, et non deux —
   l'enfoncement du via dans la masse, la hauteur au-dessus de la masse, puis
   le bras horizontal. Le premier ne se voit pas et se néglige volontiers :
   c'est une faute, parce qu'un via posé au ras du bord tomberait à moitié
   hors du cuivre, qu'il faut donc bien l'enfoncer, et que 0,8 mm à 2,45 GHz
   font 4 % du quart d'onde — davantage que l'écart qu'on annonce.

   IL SE COMPTE SUR L'AXE DU CUIVRE, pas sur son contour. `La` est la longueur
   HORS-TOUT du bras, bord gauche du court-circuit compris ; le courant, lui,
   suit l'axe, et il part donc une demi-largeur de brin plus loin. Le
   développé vaut `sc + ha + La − wb/2` : c'est la polyligne réellement
   dessinée, c'est cette expression que l'estimation de résonance emploie, et
   c'est elle que `La` est choisie pour satisfaire.

   CE QUE LE COMPTER SUPPOSE. Entre le via et le bord de la masse, le brin
   court AU-DESSUS du plan : c'est une ligne, pas un rayonneur, et sa longueur
   électrique n'est pas tout à fait celle d'un brin en l'air. Le compter en
   entier surestime donc un peu ; l'ignorer sous-estime de tout. On le compte,
   et c'est écrit.
   ========================================================================== */

/* Le εeff d'un brin imprimé fin au bord d'une carte — voir l'en-tête. Il est
   sorti des deux fonctions ci-dessous parce que TOUTES LES DEUX en ont besoin
   et doivent s'accorder : `conIfaClassique` s'en sert pour choisir la
   longueur du bras, `tracer` pour annoncer la résonance de ce bras-là. Deux
   copies du nombre, et l'aperçu annoncerait autre chose qu'il ne dessine. */
const CON_IFA_EEFF=1.20;
/* L'ALLONGEMENT DE L'IFA SUR SUBSTRAT MINCE, mesuré sur la maille calée sur les arêtes (25/12/2026) :
   0,87 à 5,5 GHz, 1 à 2,45 GHz, 1,09 à 1 575 MHz, 1,15 à 868 MHz (1,53 mm). Il monte vite puis
   ralentit : deux puissances de conMince, la plus petite des deux.
   Une piste plus fine que λ₀/100 est plus selfique, donc résonne plus bas à longueur égale : à 0,4 mm
   au lieu de 1,22, 2244 MHz simulés pour 2450 visés.
   shortcut: un seul stratifié (FR-4), à recaler si un autre s'en écarte. */
function conIfaMince(c, wb){
  return Math.min(conMince(c,0.45),1.06*conMince(c,0.11))*(1-0.055*Math.max(0,Math.log(CON_C0/c.f/100/wb)));
}

/* Les proportions classiques du F inversé imprimé, pour une fréquence et un
   substrat donnés. UNE SEULE FONCTION POUR LES DEUX USAGES — ce que la fiche
   propose, et ce sur quoi le tracé se rabat quand une cote manque — parce
   qu'un jeu de valeurs de repli qui différerait du jeu proposé ferait
   dessiner une antenne que personne n'a demandée. */
function conIfaClassique(c){
  const lam=CON_C0/Math.max(c.f,1e6);
  const dVia=Math.min(CON.diametreVia||0.6,0.6);
  /* Brins à λ₀/100 : assez larges pour être gravés et maillés sans excès,
     assez fins pour que le développé reste celui d'un fil. */
  const wb=conBorne(c,+Math.max(lam/100,0.6).toFixed(2));
  /* L'enfoncement du patin de court-circuit n'a pas de règle en λ : c'est le
     via qui le commande, et il lui faut du cuivre autour. */
  const sc=+Math.max(0.8,dVia*1.2).toFixed(2);
  /* λ₀/20 est le haut de la plage d'usage (λ₀/40 … λ₀/20) : c'est la hauteur
     qui donne la bande la plus large, et la largeur de bande est la raison
     pour laquelle on choisit un IFA. */
  const ha=+(lam/20).toFixed(2);
  /* Le développé visé, puis le bras qui reste à loger pour y arriver —
     compté sur l'axe du cuivre, d'où le demi-brin rendu. */
  const dev=lam/(4*Math.sqrt(CON_IFA_EEFF))*conIfaMince(c,wb);
  return {
    lam:lam, dev:dev,
    La:+(dev-sc-ha+wb/2).toFixed(2),
    ha:ha, wb:wb,
    /* Une seule largeur pour tout le F : c'est le motif classique, et le brin
       d'alimentation n'est de toute façon pas un microruban — il n'a de masse
       ni dessous ni dessus, seulement de part et d'autre. */
    wf:wb,
    d:+(lam/40).toFixed(2),
    sc:sc, dVia:dVia,
    /* Le décroché : quelques épaisseurs de substrat suffisent à isoler le
       brin d'alimentation de la masse, et cette profondeur sert aussi de
       ligne à dé-embarquer au port. Jamais plus de λ₀/20 : à 5,5 GHz, 6 mm de
       ligne ramenaient au port une tout autre impédance (−5 dB à la cible). */
    ed:+Math.min(lam/20,Math.max(3.0,4*c.h)).toFixed(2),
    gd:0.6,
    Lg:+Math.max(lam/4,25).toFixed(2),
    Lb:30.0,
    /* La marge de carte est tenue COURTE, et c'est propre à ce motif : le
       substrat qui dépasse du brin le charge, et tout ce qui est dessiné se
       maille. Une épaisseur de substrat, et au moins le millimètre que la
       gravure réclame. */
    marge:+Math.max(c.h,1.0).toFixed(2),
    /* Couture de masse : la règle classique est un via tous les λ₀/20 au
       plus, pour que le bord de masse reste un conducteur unique à cette
       fréquence. Plus serré ne change rien à l'antenne et coûte des cellules
       de maillage — c'est ce motif qui paie le plus cher le maillage fin. */
    pasCouture:Math.max(lam/20,2)
  };
}

/* LA CORRECTION MESURÉE (HISTORIQUE.md § 1, 03/10/2026). Une fois
   l'alimentation sortie du court-circuit, l'IFA aux proportions classiques
   résonnait à 2,21 GHz pour 2,45 visés, sous −10 dB. L'écart court-circuit →
   alimentation déplace la résonance autant que le bras : à 1,8 fois λ₀/40 et
   le bras à 1,018 fois le calcul, la bande à −10 dB couvre 2,405–2,575 GHz.
   ponytail: UN SEUL cas mesuré (2,45 GHz, FR-4) ; l'adaptation reste
   modeste (Z ≈ 33 + 19j), un croisement plus fin la gagnerait. */
const CON_IFA_K_BRAS=1.018, CON_IFA_K_ECART=1.8;
/* LA LONGUEUR ÉLECTRIQUE DU MIFA, mesurée sur openEMS : le creux du S11 tombe au quart d'onde de
   conMifaElec. À UN SEUL REPLI (868 MHz à 5,5 GHz, FR-4 1,6 mm) :
   Le = sc + ha + Lx + 0,24 × dents, conMifaDent. À DEUX REPLIS ET PLUS : conMifaElec, recalée le 30/12/2026.
   - Le substrat charge d'autant moins qu'il est mince devant l'onde : εe = 1 + (εr−1)/2 × g,
     g = 1 − exp(−((h/(λ₀/4))/0,050)^0,62). Recalé le 24/12/2026 sur la maille calée sur les arêtes :
     six cas à ±1,2 %, 868 MHz à 5,5 GHz sur 1,53 mm, 868 MHz et 2,45 GHz sur 0,73 mm. L'ancienne
     loi (exponentielle simple, commune au monopôle) mettait 868 MHz à 811.
   Le creux d'adaptation (≈ 50 Ω) est 20 à 40 % AU-DESSUS de la résonance parallèle (≈ 1 kΩ).
   shortcut: loi calée sur un seul empilage, à recaler si un autre substrat s'en écarte. */
const CON_MIFA_KD=100, CON_MIFA_DENT=0.24;
/* UN SEUL REPLI SE POSE AU BOUT DU BRAS : l'alimentation garde sa place sur la première moitié, donc sa résistance.
   Ses deux brins, écartés d'un demi-bras, ne s'annulent presque plus : 0,74, à 1,8 % près sur 32 simulations
   (5 cartes à 5,5 GHz, FR-4 de 0,2 à 1,6 mm). Avec 0,24, une retouche de 10 % déplaçait la résonance de 25 %. */
const CON_MIFA_DENT_BOUT=0.74;
function conMifaAuBout(p){ return Math.round(p.n)===1&&!(+p.cc>0)&&p.d<=p.Lx/2; }
function conMifaDent(p){ return conMifaAuBout(p)?CON_MIFA_DENT_BOUT:CON_MIFA_DENT; }
/* Où le brin d'alimentation touche le bras. Sous le sommet d'une dent il n'y a pas de cuivre à sa hauteur : il
   resterait en l'air (mesuré : Z = 5 − 400j, S11 plat). On le ramène sur le montant de dent le plus proche —
   jamais sur le court-circuit lui-même. */
function conMifaPied(p){
  const pas=p.Lx/Math.max(1,Math.round(p.n));
  if(p.d>=p.Lx||conMifaAuBout(p))return p.d;
  const i=Math.floor(p.d/pas), r=p.d-i*pas;
  return r<pas/2-1e-9?((i>0&&r<pas/4)?i*pas:i*pas+pas/2):p.d;
}
/* LA LONGUEUR ÉLECTRIQUE DE COTES DONNÉES, dents de hauteur hm. À deux replis et plus, 42 simulations de décembre 2026
   (433 MHz à 3,5 GHz, 2 à 4 replis, empreinte 1 à 2,6 fois celle du gabarit, FR-4 de 0,76 à 1,53 mm) : à 2,4 %
   près. L'ancienne loi (celle d'un repli) y mettait la résonance jusqu'à 18 % trop haut.
   - C'est ce qui est APRÈS l'alimentation qui résonne : elle recule quand les replis s'élargissent, d'où − 1,6 × pied.
   - La dent du bout s'annule moins que les autres (0,46) ; une piste fine moins qu'une large (0,064·ln) ;
     un substrat épais devant l'onde les annule davantage (0,5·h/quart).
   - La hauteur du bras n'y est pas : ce qu'elle allonge, l'adaptation le rend.
   Tient aussi hors du FR-4 1,5 mm (10 simulations) : FR-4 0,8 mm, RO4350B, RO4003C à 1,3 %, polyimide 0,2 mm à 3,5 %.
   COURT-CIRCUIT COUCHÉ (`cc`) : l'alimentation est au bout, la première dent compte presque en entier. 25 simulations,
   868 MHz et 2,45 GHz, pistes de 0,5 à 2,65 mm, 2 à 4 replis : à 2,1 % près. Sa longueur n'y joue pas.
   shortcut: la masse du gabarit ; dans un coin de carte, la résonance monte de 6 à 11 % (moins de substrat autour) : la recherche allonge l'antenne (rechJeux). */
function conMifaLoi(c,p){
  const n=Math.max(1,Math.round(p.n));
  const h=c.hAnt||c.h, fine=Math.max(0,Math.log(CON_C0/(80*c.f*Math.sqrt(c.eeffAir))/p.wb));
  if(+p.cc>0)return {fixe:1.21*p.Lx-1.87*p.wb+1.37*h, parHm:1.82+0.164*n+0.87*fine};
  if(n===1)return {fixe:p.sc+p.ha+p.Lx, parHm:2*conMifaDent(p)};
  return {fixe:p.sc+1.2*p.Lx-1.6*conMifaPied(p)+1.85*h,
          parHm:2*n*(0.205-0.5*h/conMifaQuart(c)+0.064*fine)+0.46};
}
function conMifaElec(c,p,hm){ const l=conMifaLoi(c,p); return l.fixe+l.parHm*hm; }
/* La hauteur des dents qui met le MIFA à sa longueur visée (kd) ; négative : l'empreinte suffit déjà. */
function conMifaHm(c,p){ const l=conMifaLoi(c,p); return (conMifaQuart(c)*(p.kd||100)/100-l.fixe)/l.parHm; }
function conMifaQuart(c,charge){
  const g=charge!=null?charge:1-Math.exp(-Math.pow((c.hAnt||c.h)*4*c.f/CON_C0/0.050,0.62));
  /* 0,15 mm : ce que l'ancien port, sans largeur, ajoutait en série (26/12/2026 ; 5,8 GHz à +3,2 % sans lui). */
  return CON_C0/(4*c.f*Math.sqrt(1+(c.eeffAir-1)*g))+0.15;
}
/* Les proportions classiques, bras et écart corrigés de la mesure : ce que
   proposent les défauts, et ce que le tracé prend pour un champ non fourni. */
function conIfaCorrige(c){
  const cl=conIfaClassique(c);
  return Object.assign({}, cl, {La:+(cl.La*CON_IFA_K_BRAS).toFixed(3),
                                d:+(cl.d*CON_IFA_K_ECART).toFixed(3)});
}

const CON_MOTIF_IFA={
  id:"ifa", nom:"F inversé (IFA)", role:"gnd",
  aide:"quart d'onde replié aux proportions classiques : compact, large bande, plan TOP et couture de masse",
  besoin:"Il faut au moins deux couches de cuivre : un F inversé se "+
         "court-circuite à la masse.",
  champs:[
    {id:"La", nom:"longueur du bras",
     aide:"longueur hors-tout du bras horizontal : c'est elle qui boucle le développé au quart d'onde"},
    {id:"ha", nom:"hauteur au-dessus de la masse",
     aide:"hauteur au-dessus du bord de masse (classique : λ₀/40 à λ₀/20 — plus haut, plus large de bande)"},
    {id:"wb", nom:"largeur du bras", piste:true,
     aide:"largeur du bras horizontal (classique : λ₀/100)"},
    {id:"d",  nom:"écartement court-circuit → alim",
     aide:"espace libre entre brins verticaux (classique : λ₀/40) — c'est le réglage d'impédance"},
    {id:"sc", nom:"enfoncement / patin court-circuit",
     aide:"portée du patin de raccordement des 2 vias de court-circuit sur la masse : elle compte dans le développé"},
    {id:"ed", nom:"profondeur du décroché",
     aide:"pénétration de la ligne d'alimentation dans la masse : isole l'alimentation"},
    {id:"gd", nom:"dégagement du décroché",
     aide:"largeur du vide de part et d'autre du brin d'alimentation"},
    {id:"Lg", nom:"plan de masse",
     aide:"longueur du plan de masse : un quart d'onde au moins"},
    {id:"Lb", nom:"largeur de la carte",
     aide:"largeur totale de la carte et du plan de masse (au moins 30 mm)"},
    {id:"wf", nom:"largeur brins verticaux", piste:true,
     aide:"largeur du brin de court-circuit et d'alimentation (classique : la même que le bras)"},
    {id:"dVia", nom:"diamètre des vias", aide:"vias traversants de court-circuit et de couture"},
    {id:"marge", nom:"marge de carte", aide:"substrat qui dépasse du bras à gauche"},
    {id:"masseTop", nom:"plan de masse dessus (TOP)", booleen:true, sym:"GND₂",
     aide:"plan de masse sur la face supérieure (recommandé et actif par défaut)"},
    {id:"viasCouture", nom:"vias de couture de masse", booleen:true, sym:"Vias",
     aide:"vias de couture sur tout le tour de la masse, espacés d'au plus λ₀/20"}
  ],
  defauts:function(c){
    /* Les proportions classiques, bras et écart corrigés de la mesure :
       `conGabaritDefauts` ne retient que les clés qui ont un champ, les trois
       autres (λ₀, développé visé, pas de couture) ne servent qu'au tracé et
       à la fiche. */
    return Object.assign(conIfaCorrige(c), {masseTop:1, viasCouture:1});
  },
  tracer:function(c,p){
    /* Un champ non fourni prend la valeur des défauts, correction mesurée
       comprise : sans elle, le bras serait tracé court alors que la
       résonance annoncée plus bas retire la correction. */
    const cl=conIfaCorrige(c);
    const wb=p.wb||cl.wb;
    const wf=p.wf||cl.wf;
    /* `lp`, `gp`, `rp` (la recherche, 41) : LE SECOND BRIN, relié à la masse à `gp` mm du court-circuit, à l'opposé du bras. Il monte à la
       hauteur du bras, se couche sur `rp` mm au plus, puis redescend : `lp` mm en tout. Sa résonance, à côté de celle du bras, élargit la bande. */
    const marge=(p.marge||cl.marge)+(p.lp>0?p.gp+p.rp:0);
    const d=p.d!=null?+p.d:cl.d;
    const ha=p.ha!=null?+p.ha:cl.ha;
    const La=p.La!=null?+p.La:cl.La;
    const sc=Math.max(p.sc!=null?+p.sc:cl.sc, 0.4);
    const ed=Math.max(p.ed!=null?+p.ed:cl.ed, 0.5);
    const gd=Math.max(p.gd!=null?+p.gd:cl.gd, 0.2);
    const dVia=Math.max(p.dVia!=null?+p.dVia:cl.dVia, 0.2);

    /* Coordonnées géométriques :
       - x0 : axe du court-circuit = marge + wb/2
       - xf : axe de l'alimentation = marge + wb + d + wf/2 (d = espace libre entre brins verticaux)
       - xEnd : bout du bras horizontal = marge + La
       - yg : frontière du plan de masse
       - yb : axe du bras horizontal = yg + ha */
    const x0=marge+wb/2;
    const xf=marge+wb+d+wf/2;
    const xEnd=marge+La;
    const LbMin=xEnd+Math.max(marge,2.0);
    const Lb=Math.max(LbMin, p.Lb!=null?+p.Lb:30);
    const yg=p.Lg;
    const yb=yg+ha;
    const ys=yg-sc;
    const yd=yg-ed;
    const Wb=yb+wb/2+Math.max(marge,1.5);

    const xg1=xf-wf/2-gd;
    const xg2=xf+wf/2+gd;

    /* Le développé, sur l'axe du cuivre : l'enfoncement du court-circuit, la
       montée jusqu'au bras, puis le bras à partir de son axe. C'est
       exactement la polyligne posée quinze lignes plus bas, et c'est pourquoi
       les deux ne divergent pas. */
    const dev=sc+ha+La-wb/2;
    /* `CON_C0` est en mm/s et `dev` en millimètres, comme partout dans ce
       fichier : la division se fait TELLE QUELLE. Le facteur 1e-3 qui traînait
       ici prenait le développé pour des mètres et rendait une résonance mille
       fois trop haute — 2 320 GHz au lieu de 2,32. */
    /* La résonance annoncée se lit sur le développé RAMENÉ de la correction
       mesurée du bras (× CON_IFA_K_BRAS, voir `conIfaCorrige`) : avec l'écart
       d porté à CON_IFA_K_ECART fois λ₀/40, c'est ce développé-là qui résonne
       à la cible. */
    const festim=conIfaMince(c,wb)*CON_C0/(4*(dev-La*(1-1/CON_IFA_K_BRAS))*Math.sqrt(CON_IFA_EEFF));

    const formes=[
      /* Plan de masse inférieur (continu sous toute la zone de masse) */
      gRect("bas","GND",0,0,Lb,yg),

      /* Le bras et son court-circuit : une seule piste coudée */
      gPiste("haut","ANTENNE",[[x0,ys],[x0,yb],[xEnd,yb]],wb),

      /* Le brin d'alimentation descend dans le plan de masse jusqu'à yd */
      gPiste("haut","ANTENNE",[[xf,yb],[xf,yd]],wf),

      /* 2 vias côte à côte : ils tiennent lieu du ruban de court-circuit du
         modèle classique, dont ils approchent l'inductance. */
      gVia("ANTENNE", x0 - Math.min(wb*0.35, 0.35), (ys+yg)/2, dVia),
      gVia("ANTENNE", x0 + Math.min(wb*0.35, 0.35), (ys+yg)/2, dVia)
    ];

    if(p.lp>0){
      const xp=x0-p.gp, couche=Math.min(p.rp,p.lp-ha), pts=[[xp,ys],[xp,yb],[xp-couche,yb]];
      if(!(couche>wb)||p.lp-ha-couche>ha-Math.max(0.75,3*wb)+1e-3)throw new Error("le second brin à la masse ne tient pas à côté de l'antenne");
      if(p.lp-ha-couche>wb)pts.push([xp-couche,yb-(p.lp-ha-couche)]);
      formes.push(gPiste("haut","ANTENNE",pts,wb), gVia("ANTENNE",xp,(ys+yg)/2,dVia));
    }

    if(p.masseTop){
      /* Plan de masse supérieur avec décroché d'isolation autour de l'alimentation */
      formes.push(gRect("haut","GND",0,0,Lb,yg));
      /* LE DÉCROCHÉ DESCEND SOUS LE BOUT DE LA LIGNE, de son dégagement : la
         piste finit en arrondi d'une demi-largeur, et un décroché arrêté à
         0,3 mm sous le port laissait ce bout mordre dans la masse du dessus —
         l'alimentation était en court-circuit (HISTORIQUE.md § 1, 03/10/2026). */
      formes.push(gRect("haut","",xg1,yd-wf/2-gd,xg2,yg,true));
    }

    if(p.viasCouture){
      /* Vias de couture le long du bord de masse, au pas classique de λ₀/20 */
      const yStitch=(ys+yg)/2;
      const pas=cl.pasCouture;
      for(let x=pas; x<=Lb-pas/2; x+=pas){
        if(Math.abs(x-x0)<wb+0.3)continue;
        if(x>=xg1-0.4 && x<=xg2+0.4)continue;
        formes.push(gVia("GND", +x.toFixed(3), yStitch, dVia));
      }
      /* ET SUR LES TROIS AUTRES CÔTÉS, quand il y a deux plans : cousus d'un seul bord, ils
         forment une cavité ouverte qui résonne. Sur 50 × 50 mm elle posait un second creux à
         2,61 GHz (mesuré le 22/12/2026) ; le tour cousu l'efface sans bouger l'antenne. */
      const b=dVia/2+0.7, bas=yd-wf/2-gd-0.4;
      if(p.masseTop&&Lb>2*b&&yg>2*b){
        const coins=[[b,yg-b],[b,b],[Lb-b,b],[Lb-b,yg-b]];
        for(let k=0;k<3;k++){
          const [xa,ya]=coins[k], [xb,ybas]=coins[k+1];
          const n=Math.ceil(Math.hypot(xb-xa,ybas-ya)/pas);
          for(let i=k?1:0;i<=n;i++){
            const x=xa+(xb-xa)*i/n, y=ya+(ybas-ya)*i/n;
            if(x>=xg1-0.4&&x<=xg2+0.4&&y>=bas)continue;
            if(formes.some(v=>v.type==="via"&&Math.hypot(v.x-x,v.y-y)<dVia+0.3))continue;
            formes.push(gVia("GND", +x.toFixed(3), +y.toFixed(3), dVia));
          }
        }
      }
    }

    return {
      carte:{L:Lb, W:Wb},
      formes:formes,
      port:{x:xf, y:yd, w:wf, l:Math.min(ed,0.6)},
      ligne:{d:ed, w:wf},
      cotes:[
        gCote("La",marge,Wb,xEnd,Wb,2.2,"La"),
        gCote("ha",0,yg,0,yb,-2.2,"ha"),
        gCote("Lg",Lb,0,Lb,yg,2.2,"Lg"),
        gCote("d",x0+wb/2,yg,xf-wf/2,yg,-1.4,"d"),
        gCote("marge",0,Wb,marge,Wb,2.2,"m",true),
        gRepere("wb",xEnd,yb+wb/2,Lb+3.5,yb+wb/2+2,"wb"),
        gRepere("wf",xf+wf/2,(yd+yb)/2,xf+4,yg*0.62,"wf"),
        gRepere("sc",x0,(ys+yg)/2,-4.5,yg-4,"sc"),
        gRepere("ed",xg2,(yd+yg)/2,xg2+5,(yd+yg)/2-2,"ed"),
        gRepere("gd",xf+wf/2+gd/2,yg,xg2+5,yg*0.88,"gd"),
        gRepere("dVia",x0+wb/2+0.5,ys,-4.5,yg-9,"⌀via")
      ],
      calcul:{
        titre:"F inversé imprimé (proportions classiques)",
        resume:"bras "+conLong(La,2)+" à "+conLong(ha,2)+
               " de la masse, écartement "+conLong(d,2)+(p.lp>0?", second brin de "+conLong(p.lp,2)+" à la masse":"")+
               (p.masseTop?" [masse TOP+BOT]":"")+
               (p.viasCouture?" [couture λ₀/20]":""),
        festim:festim,
        lignes:[
          ["εr effectif retenu", CON_IFA_EEFF.toFixed(2)+
             "  (brin imprimé fin : presque tout le champ dans l'air)"],
          ["Quart d'onde visé", conLong(cl.dev,3)+
             "   (λ₀ = "+conLong(cl.lam,2)+")"],
          ["Développé dessiné (sc + ha + La − wb/2)", conLong(dev,3)],
          ["Hauteur au-dessus de la masse (ha)", conLong(ha,2)+
             " — λ₀/"+(cl.lam/Math.max(ha,1e-6)).toFixed(0)+
             " (classique : λ₀/40 à λ₀/20)"],
          ["Écartement brins (d)", conLong(d,2)+" — règle l'impédance"],
          ["Vias de court-circuit", "2 vias ⌀ "+conLong(dVia,2)+" (réduit l'inductance)"],
          ["Vias de couture", p.viasCouture
             ? ("au pas de "+conLong(cl.pasCouture,2)+" — λ₀/20, "+(p.masseTop?"tout autour":"le long")+" de la masse")
             : "aucun"],
          ["Plan de masse", p.masseTop
             ? (conLong(yg,1)+" — dessus (TOP) et dessous (BOTTOM)")
             : (conLong(yg,1)+" — dessous uniquement")],
          ["Carte", conLong(Lb,2)+" × "+conLong(Wb,2)]
        ]
      }
    };
  }
};

/* ==========================================================================
   4. Le F inversé à méandres (MIFA)
   --------------------------------------------------------------------------
   Le même quart d'onde, REPLIÉ EN ACCORDÉON pour tenir sur une empreinte deux
   fois plus courte. C'est l'antenne des clés USB, des traceurs et de tout ce
   qui n'a pas la place d'un IFA droit.

   CE QUE LE MÉANDRE COÛTE, ET IL FAUT LE SAVOIR AVANT DE DESSINER. Replier ne
   raccourcit pas le fil : le développé reste le quart d'onde, et c'est
   l'empreinte seule qui diminue. On le paie trois fois — la bande se
   rétrécit (les brins repliés rayonnent en opposition et s'annulent deux à
   deux), le rendement baisse, et les brins voisins SE COUPLENT : au-delà d'un
   certain serrement, la résonance remonte au-dessus du calcul parce que le
   courant ne parcourt plus toute la longueur dessinée.

   LE CALCUL EST DONC UNE BORNE, PAS UNE PRÉVISION. Il pose le développé
   exact ; la fiche prévient dès que l'écartement des brins descend sous deux
   fois leur largeur, parce que c'est là que le modèle du fil déplié cesse de
   valoir. Sur un MIFA serré, attendre 5 à 10 % d'écart, pas 2 à 5 %.

   COMMENT LES COTES SE COMPOSENT. L'empreinte `Lx` et le nombre de replis `n`
   sont ce qu'on choisit ; la hauteur des dents s'en déduit, parce que c'est
   elle qui doit boucher le compte :

       longueur électrique (conMifaElec) = quart d'onde

   Allonger l'empreinte raccourcit donc les dents, et les supprime quand elle
   atteint le quart d'onde — ce qui est exactement l'IFA droit. `sc` est
   l'enfoncement du court-circuit dans la masse, compté comme sur l'IFA et
   pour la même raison.
   ========================================================================== */
const CON_MOTIF_MIFA={
  id:"mifa", nom:"F inversé à méandres (MIFA)", role:"gnd",
  aide:"le quart d'onde replié en accordéon : deux fois plus court, plus "+
       "étroit de bande",
  besoin:"Il faut au moins deux couches de cuivre : un F inversé se "+
         "court-circuite à la masse.",
  champs:[
    {id:"Lx", nom:"empreinte du méandre",
     aide:"la longueur hors-tout occupée : c'est ce qu'on gagne sur l'IFA "+
          "droit"},
    {id:"n",  nom:"nombre de replis", entier:true,
     aide:"plus il y en a, plus les dents sont courtes et les brins serrés"},
    {id:"ha", nom:"hauteur au-dessus de la masse",
     aide:"elle compte dans le développé, comme sur l'IFA"},
    {id:"wb", nom:"largeur du bras", piste:true,
     aide:"c'est elle qui décide de la distance minimale entre deux brins"},
    {id:"d",  nom:"court-circuit → alimentation",
     aide:"le réglage d'impédance"},
    {id:"sc", nom:"enfoncement du court-circuit",
     aide:"de combien le via entre dans la masse : cette longueur compte "+
          "dans le développé"},
    {id:"ed", nom:"profondeur du décroché",
     aide:"retrait de la masse sous le port : isole le brin d'alimentation"},
    {id:"gd", nom:"dégagement du décroché",
     aide:"largeur du vide de part et d'autre du brin d'alimentation"},
    {id:"Lg", nom:"plan de masse", aide:"il fait partie de l'antenne"},
    {id:"wf", nom:"largeur du brin d'alimentation", piste:true,
     aide:"comme le bras : c'est un brin de l'antenne, pas une ligne 50 Ω. "+
          "Synthétisé à 50 Ω, il faisait 3 mm de large à 1,6 mm du "+
          "court-circuit, et les deux se touchaient"},
    {id:"dVia", nom:"diamètre du via", aide:"le court-circuit, traversant"},
    {id:"marge", nom:"marge de carte", aide:"le substrat qui dépasse"},
    /* Le développé visé, en % du quart d'onde : à empreinte fixe, c'est la
       hauteur des dents qu'il fait varier. La cote à balayer pour chiffrer le
       couplage entre dents (HISTORIQUE.md § 1, « Plans de mesure »). */
    {id:"kd", nom:"longueur électrique visée", sym:"kd", unite:"%",
     aide:"en % du quart d'onde, les dents comptées pour ce qu'elles pèsent (mesuré) : "+
          "plus haut, des dents plus hautes et une résonance plus basse"}
  ],
  defauts:function(c){
    const quart=CON_C0/(4*c.f*Math.sqrt(c.eeffAir));
    const ha=Math.max(quart*0.18,2.5);
    const dVia=Math.min(CON.diametreVia,0.8);
    const sc=Math.max(0.8,dVia);
    const wb=conBorne(c,Math.max(quart/20,0.6));
    /* Le brin d'alimentation a la largeur du bras, et l'écart au court-
       circuit ne descend jamais sous ce qui les sépare : deux demi-largeurs
       et 0,3 mm de vide. */
    const d=Math.max(quart*0.35/4,1.0,wb+0.3);
    const droit=quart*0.35<6*wb;
    const ed=Math.max(0.8,sc);
    const gd=Math.max(0.6,+(Math.min(wb,Math.max(0.6,(d-dVia)/2-0.2))).toFixed(3));
    return {
      /* Une empreinte au tiers du quart d'onde et deux replis : c'est le
         compromis des modules du commerce — assez court pour que le méandre
         serve, assez lâche pour que le couplage reste supportable. */
      /* Quand la largeur de piste est au plancher (au-delà de 4,5 GHz environ)
         deux dents ne tiennent plus dans le tiers du quart d'onde : simulé à
         5,5 GHz, le méandre donne un S11 plat (−6,6 dB) et le bras droit
         −9,7 dB à +2,5 %. On rend alors un F inversé droit. */
      Lx:droit?Math.max(quart*0.35,conMifaQuart(c)-ha-sc):quart*0.35,
      n:droit?1:2,
      ha:ha,
      wb:wb,
      d:d, ed:ed, gd:gd,
      sc:sc,
      Lg:Math.max(quart,15),
      wf:wb,
      dVia:dVia,
      marge:Math.max(3*c.h,2),
      kd:CON_MIFA_KD
    };
  },
  tracer:function(c,p){
    const quart=conMifaQuart(c)*(p.kd||100)/100;
    const n=Math.max(1,Math.round(p.n));
    const pas=p.Lx/n;
    /* La hauteur des dents est ce qui reste à loger : elle peut tomber à zéro
       (l'empreinte suffit déjà) mais jamais en dessous — un méandre négatif
       n'existe pas, et la fiche dit alors que le développé est trop court. */
    const hm=Math.max(0,conMifaHm(c,p));

    const x0=p.marge, yg=p.Lg, yb=yg+p.ha, ys=yg-p.sc;
    const ed=Math.max(p.ed!=null?+p.ed:p.sc,0.2);
    const gd=Math.max(p.gd!=null?+p.gd:0.6,0.2);
    const yd=yg-ed;
    const auBout=conMifaAuBout(p);
    let dR=hm>0.01?conMifaPied(p):p.d;
    /* LE COURT-CIRCUIT COUCHÉ (`cc`, sa longueur ; `hc`, sa hauteur) — celui de la note AN91445, pour un
       méandre serré : l'alimentation est au bout, et le court-circuit longe la masse sous les dents
       avant d'y descendre. Absent : le court-circuit droit, l'alimentation à `d`. */
    const cc=+p.cc||0, hc=+p.hc||0;
    if(cc>0)dR=0;
    const xf=x0+dR;
    const xg1=xf-p.wf/2-gd;
    const xg2=xf+p.wf/2+gd;
    /* Le tracé part du pied du court-circuit, monte à la hauteur du bras,
       puis pose n dents : chacune monte de hm, avance d'un demi-pas,
       redescend, et avance du demi-pas suivant. Développé d'une dent :
       2·hm + pas ; empreinte d'une dent : pas. */
    const pts=[[x0,cc>0?yd:ys],[x0,yb]];
    if(hm>0.01&&auBout){
      pts.push([x0+pas/2,yb],[x0+pas/2,yb+hm],[x0+pas,yb+hm],[x0+pas,yb]);
    }else if(hm>0.01){
      for(let i=0;i<n;i++){
        const xg=x0+i*pas;
        pts.push([xg,yb+hm]);
        pts.push([xg+pas/2,yb+hm]);
        pts.push([xg+pas/2,yb]);
        pts.push([xg+pas,yb]);
      }
    }else{
      /* Plus de dent à poser : le bras est droit, et on le dit en UN segment.
         Empiler n points alignés donnerait le même cuivre et un document plus
         lourd, mais surtout une piste qu'on ne peut plus reprendre à la main
         sans tomber sur des sommets qui ne veulent rien dire. */
      pts.push([x0+p.Lx,yb]);
    }
    const Lb=p.Lx+2*p.marge+p.wb;
    const Wb=p.Lg+p.ha+hm+p.wb+p.marge;
    const dev=p.sc+p.ha+p.Lx+2*n*hm;
    const elec=conMifaElec(c,p,hm);
    const festim=c.f*conMifaQuart(c)/elec;
    /* L'écartement entre deux brins voisins : c'est le demi-pas moins la
       largeur du bras, et c'est le nombre qui dit si le méandre est sain. */
    const ecart=pas/2-p.wb;

    const lignes=[
      ["Longueur électrique visée (kd × λ/4)", conLong(quart,3)],
      ["Longueur électrique dessinée (mesurée sur openEMS)", conLong(elec,3)],
      ["Développé dessiné (sc + ha + Lx + 2·n·hm)", conLong(dev,3)],
      ["Court-circuit → alimentation", conLong(dR,3)+(dR!==p.d?" (d ramené sur un montant de dent : sous une dent, le brin ne toucherait pas le bras)":"")],
      ["Décroché de masse (ed × (wf + 2·gd))",
         conLong(ed,2)+" × "+conLong(p.wf+2*gd,2)+" — isole l'alimentation"],
      ["Hauteur des dents hm",
         conLong(hm,3)+" ("+n+" repli"+(n>1?"s":"")+")"],
      ["Pas du méandre", conLong(pas,3)],
      ["Écartement des brins", conLong(ecart,3)+
        " (largeur de bras : "+conLong(p.wb,3)+")"],
      ["Gain d'encombrement",
        (100*(1-p.Lx/Math.max(quart-p.ha-p.sc,1e-6))).toFixed(0)+
        " % sur l'IFA droit"],
      ["Plan de masse", conLong(p.Lg,1)],
      ["Carte", conLong(Lb,2)+" × "+conLong(Wb,2)]
    ];
    if(hm<=0.01)
      lignes.push(["⚠ Méandre nul",
        "l'empreinte suffit déjà au développé : c'est un IFA droit"]);
    else if(ecart<2*p.wb)
      lignes.push(["⚠ Brins serrés",
        "moins de deux largeurs de bras : le couplage remonte la résonance"]);

    return {
      carte:{L:Lb, W:Wb},
      formes:[
        gRect("bas","GND",0,0,Lb,p.Lg),
        /* Décroché dans la masse sous le brin d'alimentation */
        gRect("bas","",xg1,yd,xg2,yg,true),
        gPiste("haut","ANTENNE",pts,p.wb),
        /* Le brin d'alimentation descend dans le décroché jusqu'au fond */
        cc>0?gPiste("haut","ANTENNE",[[x0,yg+hc],[x0+cc,yg+hc],[x0+cc,ys]],p.wb):gPiste("haut","ANTENNE",[[xf,yb],[xf,yd]],p.wf),
        gVia("ANTENNE",x0+cc,ys,p.dVia)
      ],
      port:{x:xf, y:yd, w:p.wf, l:Math.min(ed,0.6)},
      cotes:[
        gCote("Lx",x0,Wb,x0+p.Lx,Wb,2.2,"Lx"),
        gCote("ha",0,yg,0,yb,-2.2,"ha"),
        gCote("Lg",Lb,0,Lb,p.Lg,2.2,"Lg"),
        gCote("n",x0,yb,x0,yb+hm,-1.4,"hm"),
        gCote("d",x0,yg,xf,yg,-1.4,"d"),
        gCote("marge",0,Wb,x0,Wb,2.2,"m",true),
        gRepere("wb",x0+(n-1)*pas+pas/4,yb+hm+p.wb/2,
                Lb+3.5,yb+hm+2,"wb"),
        gRepere("wf",xf+p.wf/2,(yd+yb)/2,xf+4,yg*0.62,"wf"),
        gRepere("sc",x0,(ys+yg)/2,-4.5,yg-4,"sc"),
        gRepere("ed",xg2,(yd+yg)/2,xg2+5,(yd+yg)/2-2,"ed"),
        gRepere("gd",xf+p.wf/2+gd/2,yg,xg2+5,yg*0.88,"gd"),
        gRepere("dVia",x0+p.dVia/2,ys-p.dVia/2,-4.5,yg-9,"⌀via")
      ],
      calcul:{
        titre:"F inversé à méandres",
        resume:"développé "+conLong(dev,2)+" replié sur "+conLong(p.Lx,2)+
               " en "+n+" repli"+(n>1?"s":"")+
               ", décroché "+conLong(ed,2)+" × "+conLong(p.wf+2*gd,2),
        festim:festim,
        lignes:lignes
      }
    };
  }
};

/* ==========================================================================
   5. Le dipôle imprimé, un bras par face
   --------------------------------------------------------------------------
   Deux bras d'un quart d'onde, l'un sur le dessus, l'autre sur le dessous,
   qui se chevauchent au centre. C'est une antenne équilibrée, sans plan de
   masse — donc sans le rayonnement arrière d'un patch, et avec un diagramme
   en huit.

   POURQUOI UN BRAS PAR FACE, ET NON DEUX SUR LA MÊME. Le port de cet outil
   est LOCALISÉ ET VERTICAL : il excite une différence de potentiel entre deux
   couches. Deux bras coplanaires demanderaient un port dans le plan de la
   carte, que l'assistant sait poser (« dir » x ou y) mais qu'il faudrait
   régler à la main. Un bras par face est la forme qui se nourrit
   naturellement de ce port — et c'est une antenne qui se fabrique vraiment :
   le dipôle imprimé à ligne équilibrée est exactement cela.
   ========================================================================== */
/* LA CORRECTION MESURÉE DU DIPÔLE : les bras sur deux faces voient moins de substrat que (εr+1)/2
   ne le dit. 1,155 fois le quart d'onde, à chevauchement h, tient 433 MHz, 868 MHz, 2,45 et 5,8 GHz
   à 3 % près sur FR-4 1,53 mm (openEMS, port étalé, 26/12/2026).
   shortcut: un seul stratifié, à recaler si un autre s'en écarte. */
const CON_DIPOLE_K=1.155;

const CON_MOTIF_DIPOLE={
  id:"dipole", nom:"Dipôle imprimé", role:"signal",
  aide:"un bras par face, sans plan de masse : diagramme en huit",
  besoin:"Il faut deux couches de cuivre : un bras du dipôle est sur chaque "+
         "face.",
  champs:[
    {id:"La", nom:"longueur d'un bras",
     aide:"le quart d'onde : les deux bras font la demi-onde du dipôle"},
    {id:"wd", nom:"largeur des bras", piste:true,
     aide:"plus large, plus large de bande"},
    {id:"ov", nom:"chevauchement central",
     aide:"c'est le volume du port : les deux bras s'y superposent d'une face "+
          "à l'autre"},
    {id:"marge", nom:"marge de carte",
     aide:"le substrat qui dépasse des bras"}
  ],
  defauts:function(c){
    const Lq=CON_C0/(4*c.f*Math.sqrt(c.eeffAir));
    const La=Lq*CON_DIPOLE_K*conMince(c,0.16);
    return {
      La:La,
      wd:conBorne(c,Math.max(Lq/12,1.0)),
      ov:Math.max(c.h,0.5),
      marge:Math.max(4*c.h,3)
    };
  },
  tracer:function(c,p){
    const Lb=2*p.La+2*p.marge, Wb=p.wd+4*p.marge;
    const xc=Lb/2, yc=Wb/2;
    const festim=CON_DIPOLE_K*conMince(c,0.16)*CON_C0/(4*p.La*Math.sqrt(c.eeffAir));  // la correction mesurée, voir `defauts`
    return {
      carte:{L:Lb, W:Wb},
      formes:[
        gRect("haut","ANTENNE",xc-p.ov/2,yc-p.wd/2,xc-p.ov/2+p.La,yc+p.wd/2),
        gRect("bas","ANTENNE",xc+p.ov/2-p.La,yc-p.wd/2,xc+p.ov/2,yc+p.wd/2)
      ],
      port:{x:xc, y:yc, w:p.ov, l:p.wd},
      cotes:[
        gCote("La",xc-p.ov/2,Wb,xc-p.ov/2+p.La,Wb,2.2,"La"),
        gCote("wd",Lb,yc-p.wd/2,Lb,yc+p.wd/2,2.2,"wd"),
        gCote("ov",xc-p.ov/2,0,xc+p.ov/2,0,-2.2,"ov"),
        gCote("marge",0,0,p.marge,0,-2.2,"m",true)
      ],
      calcul:{
        titre:"Dipôle imprimé",
        resume:"deux bras de "+conLong(p.La,2)+", un par face, chevauchement "+
               conLong(p.ov,2),
        festim:festim,
        lignes:[
          ["εr effectif retenu", c.eeffAir.toFixed(3)],
          ["Quart d'onde calculé",
             conLong(CON_C0/(4*c.f*Math.sqrt(c.eeffAir)),3)],
          ["Longueur totale rayonnante", conLong(2*p.La,3)],
          ["Chevauchement central",
             conLong(p.ov,3)+" — c'est le volume du port"],
          ["Plan de masse", "aucun : l'antenne est équilibrée"],
          ["Carte", conLong(Lb,2)+" × "+conLong(Wb,2)]
        ]
      }
    };
  }
};

/* ==========================================================================
   5 bis. Le réseau 3 × 3 de dipôles imprimés
   --------------------------------------------------------------------------
   Neuf fois le dipôle ci-dessus, au pas d'une demi-onde dans l'air dans les
   deux directions, et UN PORT PAR ÉLÉMENT, tous excités en phase. C'est ce
   qu'un réseau alimenté par un répartiteur idéal verrait : pas de lignes à
   dessiner ni à adapter, seulement les éléments et leurs couplages.

   CE QU'IL REND N'EST PAS UN S₁₁. Quand les neuf émettent, chacun reçoit
   aussi ce que ses voisins lui envoient : ce qui revient à un port est son
   coefficient de réflexion ACTIF. Le « S₁₁ » affiché est celui de l'élément
   CENTRAL — le port 1, le plus entouré —, les huit autres suivent dans
   l'onglet des couplages. Le diagramme, lui, est celui du réseau entier.

   LE PAS EST DANS L'AIR, LA LONGUEUR DANS LE SUBSTRAT. Un pas au-delà de
   λ₀ ferait naître des lobes de réseau ; λ₀/2 est la valeur d'usage, et elle
   laisse entre deux bras colinéaires un écart d'environ la moitié d'un bras.
   ========================================================================== */
const CON_MOTIF_RESEAU={
  id:"reseau", nom:"Réseau 3 × 3 de dipôles", role:"signal",
  aide:"neuf dipôles imprimés, un port chacun, excités en phase",
  besoin:CON_MOTIF_DIPOLE.besoin,
  champs:CON_MOTIF_DIPOLE.champs.slice(0,3).concat([
    {id:"pas", nom:"pas du réseau", sym:"p",
     aide:"d'un centre d'élément au suivant, dans les deux directions : "+
          "λ₀/2 évite les lobes de réseau"},
    CON_MOTIF_DIPOLE.champs[3],
    /* LE DÉPHASAGE PROGRESSIF : une colonne (ou une rangée) en avance de Δφ
       sur la précédente. C'est ce qui ORIENTE le faisceau — zéro le garde
       droit devant, dans l'axe de la carte. Des degrés, pas des millimètres,
       et le seul champ qui a le droit d'être nul ou négatif (`signe`). */
    {id:"dphx", nom:"déphasage entre colonnes (x)", sym:"Δφx", unite:"°",
     signe:true, aide:"oriente le faisceau dans le plan xz, le long des bras"},
    {id:"dphy", nom:"déphasage entre rangées (y)", sym:"Δφy", unite:"°",
     signe:true, aide:"oriente le faisceau dans le plan yz, en travers des bras"}
  ]),
  defauts:function(c){
    const d=CON_MOTIF_DIPOLE.defauts(c);
    d.pas=CON_C0/(2*c.f);
    d.dphx=0; d.dphy=0;
    return d;
  },
  tracer:function(c,p){
    const n=3, s=p.pas;
    const Lb=(n-1)*s+2*p.La+2*p.marge, Wb=(n-1)*s+p.wd+4*p.marge;
    const x0=Lb/2-s, y0=Wb/2-s;
    const formes=[], ports=[];
    for(let j=0;j<n;j++)for(let i=0;i<n;i++){
      const xc=x0+i*s, yc=y0+j*s;
      formes.push(
        gRect("haut","ANTENNE",xc-p.ov/2,yc-p.wd/2,xc-p.ov/2+p.La,yc+p.wd/2),
        gRect("bas","ANTENNE",xc+p.ov/2-p.La,yc-p.wd/2,xc+p.ov/2,yc+p.wd/2));
      /* La phase est comptée depuis l'élément central : c'est le port 1, et
         il reste à zéro quel que soit le dépointage. */
      ports.push({x:xc, y:yc, w:p.ov, l:p.wd,
                  phase:(i-1)*p.dphx+(j-1)*p.dphy});
    }
    /* L'élément central d'abord : c'est lui le port 1, celui du « S₁₁ ». */
    const centre=ports.splice(4,1)[0];
    const festim=CON_DIPOLE_K*conMince(c,0.16)*CON_C0/(4*p.La*Math.sqrt(c.eeffAir));  // les bras du dipôle, corrigés comme lui
    /* Le dépointage attendu : le faisceau part là où les retards de phase
       compensent le chemin, k·p·sin θ + Δφ = 0. Au-delà de |sin θ| = 1 il
       n'y a plus de lobe principal réel — on le dit plutôt que d'afficher NaN. */
    const k0p=360*s*c.f/CON_C0;
    const angle=function(dph){
      const u=-dph/k0p;
      return Math.abs(u)>1 ? "aucun lobe principal réel (|Δφ| > "+
                             k0p.toFixed(0)+"°)"
                           : (Math.asin(u)*180/Math.PI).toFixed(1)+"°";
    };
    return {
      carte:{L:Lb, W:Wb},
      formes:formes,
      port:centre,
      autres:ports,
      cotes:[
        gCote("La",x0-p.ov/2,Wb,x0-p.ov/2+p.La,Wb,2.2,"La"),
        gCote("pas",x0,0,x0+s,0,-2.2,"p"),
        gCote("wd",Lb,y0-p.wd/2,Lb,y0+p.wd/2,2.2,"wd"),
        gCote("marge",0,0,p.marge,0,-2.2,"m",true)
      ],
      calcul:{
        titre:"Réseau 3 × 3 de dipôles",
        resume:"neuf dipôles de "+conLong(2*p.La,2)+" au pas de "+
               conLong(s,2)+", neuf ports excités en phase",
        festim:festim,
        lignes:[
          ["Couplage entre éléments", "la résonance estimée est celle du "+
             "dipôle SEUL : les voisins la déplacent de quelques pour cent"],
          ["Longueur d'un dipôle", conLong(2*p.La,3)],
          ["Pas du réseau", conLong(s,3)+" ("+(s*c.f/CON_C0).toFixed(2)+" λ₀)"],
          ["Ports", "9, tous excités : le « S₁₁ » est le coefficient de "+
                    "réflexion ACTIF de l'élément central"],
          ["Dépointage estimé (plan xz)", angle(p.dphx)+" pour Δφx = "+
                                          p.dphx+"°"],
          ["Dépointage estimé (plan yz)", angle(p.dphy)+" pour Δφy = "+
                                          p.dphy+"°"],
          ["Plan de masse", "aucun : diagramme bidirectionnel"],
          ["Carte", conLong(Lb,2)+" × "+conLong(Wb,2)]
        ]
      }
    };
  }
};

/* ==========================================================================
   5 ter. Le réseau 4 × 4 de patchs et son répartiteur gravé
   --------------------------------------------------------------------------
   Seize patchs sur un plan de masse, alimentés PAR LE CUIVRE : un seul port, au
   centre, et des lignes qui partagent la puissance en parts égales et en phase.

   TOUT TIENT EN DEUX RÈGLES. Les éléments sont à UNE LONGUEUR D'ONDE GUIDÉE l'un de
   l'autre : ils sont donc en phase sans une ligne de plus. Et chaque jonction est
   adaptée : une rangée (deux patchs en série) est ramenée à 100 Ω par la branche quart
   d'onde ; deux rangées en parallèle font 50 Ω, la largeur du tronçon épais ; les deux
   moitiés d'une colonne font 25 Ω, qu'un quart d'onde de 50 Ω remonte à 100 ; et les
   deux colonnes en parallèle, au centre, 50 Ω.

   LE MÊME CUIVRE SANS RÉPARTITEUR (case décochée) : un port par rangée, huit ports qui
   émettent ensemble, chacun avec sa phase. C'est ce que fait un réseau à déphaseurs, et
   c'est la seule façon d'orienter le faisceau — le cuivre, lui, fige les phases. Huit et
   non seize : le serveur s'arrête à neuf ports (MAX_PORTS).
   ========================================================================== */
const CON_MOTIF_RESEAU4={
  id:"reseau4", nom:"Réseau 4 × 4 de patchs", role:"gnd",
  aide:"seize patchs en phase, répartiteur gravé, un seul port au centre — ou huit ports déphasables",
  besoin:CON_MOTIF_PATCH.besoin,
  champs:[
    {id:"L",  nom:"longueur des patchs", aide:"c'est elle qui fixe la résonance, comme pour un patch seul"},
    {id:"W",  nom:"largeur des patchs", aide:"elle décide de l'impédance de bord"},
    {id:"pasx", nom:"pas dans une rangée", sym:"px",
     aide:"d'un patch au suivant : le patch plus une demi-onde de ligne, pour rester en phase. C'est elle qui redresse le faisceau dans le plan xz"},
    {id:"pasy", nom:"pas entre rangées", sym:"py",
     aide:"une longueur d'onde guidée le long de la colonne, pour rester en phase"},
    {id:"lb", nom:"quart d'onde", sym:"λ/4",
     aide:"la branche qui adapte chaque rangée, et le tronçon épais de part et d'autre du centre"},
    {id:"wl", nom:"ligne fine (100 Ω)", sym:"wl", piste:true, aide:"entre deux patchs, bouts de colonne, ligne centrale"},
    {id:"wf", nom:"ligne épaisse (50 Ω)", piste:true, z50:true, aide:"milieu de colonne et quarts d'onde centraux"},
    {id:"wb", nom:"branche de rangée", piste:true, aide:"calculée pour ramener deux patchs à 100 Ω"},
    {id:"marge", nom:"marge de carte", aide:"le substrat et la masse qui dépassent des patchs"},
    {id:"repart", nom:"répartiteur gravé", booleen:true, sym:"1 port",
     aide:"coché : un seul port au centre. Décoché : huit ports, un par rangée, à déphaser ci-dessous"},
    {id:"dphx", nom:"déphasage entre moitiés (x)", sym:"Δφx", unite:"°", signe:true,
     aide:"sans répartiteur : la moitié droite, par rapport à la gauche"},
    {id:"dphy", nom:"déphasage entre rangées (y)", sym:"Δφy", unite:"°", signe:true,
     aide:"sans répartiteur : oriente le faisceau dans le plan yz"}
  ],
  defauts:function(c){
    const u=CON_MOTIF_PATCH.defauts(c);
    const lg=w=>CON_C0/(c.f*Math.sqrt(conEeff(c.er,c.h,w)));
    const wl=conBorne(c,conLargeurMicroruban(100,c.er,c.h));
    const wb=conBorne(c,conLargeurMicroruban(Math.sqrt(100*patchRbord(c,u.W)/2),c.er,c.h));
    /* LES QUATRE FACTEURS SONT MESURÉS (openEMS, FR-4 1,53 mm, 2,45 GHz, 22/12/2026). La théorie
       seule penchait le faisceau de 7° : un patch traversé retarde plus que la demi-onde du modèle,
       la ligne qui le suit se raccourcit d'autant (0,85) ; les coudes et les jonctions, eux,
       demandent des lignes un peu plus longues.
       shortcut: une fréquence et un substrat ; ailleurs, balayez px (faisceau) puis λ/4 (S₁₁). */
    /* Ces patchs n'ont pas d'encoche : `u.L` compte celle du patch seul, on la retire. */
    const L=1.008*u.L*patchCorrLongueur(c.h,c.f,0)/patchCorrLongueur(c.h,c.f,(c.wf+2*u.g)/u.W);
    return {L:L, W:u.W, pasx:L+0.85*lg(wl)/2, pasy:1.037*lg(wl), lb:1.062*lg(wb)/4,
            wl:wl, wf:c.wf, wb:wb, marge:Math.max(6*c.h,3), repart:1, dphx:0, dphy:0};
  },
  tracer:function(c,p){
    const xt=[0,1].map(i=>p.marge+p.wf/2+2*i*p.pasx);          // les deux colonnes
    const y=[0,1,2,3].map(j=>p.marge+p.W/2+j*p.pasy);           // les quatre rangées
    const Lb=xt[1]+p.lb+p.pasx+p.L+p.marge, Wb=y[3]+p.W/2+p.marge, xc=(xt[0]+xt[1])/2, yc=Wb/2;
    const h=(x1,x2,yy,w)=>gRect("haut","ANTENNE",x1,yy-w/2,x2,yy+w/2);
    const v=(xx,y1,y2,w)=>gRect("haut","ANTENNE",xx-w/2,y1,xx+w/2,y2);
    const formes=[gRect("bas","GND",0,0,Lb,Wb)], ports=[];
    xt.forEach(function(x,i){
      y.forEach(function(yy,j){
        const x1=x+p.lb, x2=x1+p.pasx;
        formes.push(h(x1,x1+p.L,yy,p.W), h(x2,x2+p.L,yy,p.W), h(x1+p.L,x2,yy,p.wl));
        /* Sans répartiteur, la branche part d'un port de 50 Ω et non de 100 : à la largeur
           épaisse, 50²/(R/2) retombe près de 50. */
        formes.push(h(p.repart?x:x-p.wf/2,x1,yy,p.repart?p.wb:p.wf));
        if(!p.repart)ports.push({x:x-p.wf/4, y:yy, w:p.wf/2, l:p.wf, phase:i*p.dphx+j*p.dphy});
      });
      if(!p.repart)return;
      formes.push(v(x,y[0]-p.wb/2,y[1],p.wl), v(x,y[2],y[3]+p.wb/2,p.wl), v(x,y[1]-p.wb/2,y[2]+p.wb/2,p.wf));
      formes.push(i?h(x-p.lb,x,yc,p.wf):h(x,x+p.lb,yc,p.wf));
    });
    if(p.repart){
      formes.push(h(xt[0]+p.lb,xt[1]-p.lb,yc,p.wl));
      ports.push({x:xc, y:yc, w:p.wl, l:p.wl});
    }
    const lam0=CON_C0/c.f, R2=patchRbord(c,p.W)/2, z=w=>conZ0Microruban(c.er,c.h,w);
    /* Même loi que le réseau de dipôles : k·d·sin θ + Δφ = 0. */
    const angle=function(dph,d){
      const u=-dph*lam0/(360*d);
      return Math.abs(u)>1?"aucun lobe principal réel":(Math.asin(u)*180/Math.PI).toFixed(1)+"°";
    };
    const x1=xt[0]+p.lb;
    return {
      carte:{L:Lb, W:Wb},
      formes:formes,
      port:ports[0],
      autres:ports.slice(1),
      cotes:[
        gCote("L",x1,Wb,x1+p.L,Wb,2.2,"L"),
        gCote("pasx",x1,0,x1+p.pasx,0,-2.2,"px"),
        gCote("W",Lb,y[0]-p.W/2,Lb,y[0]+p.W/2,2.2,"W"),
        gCote("pasy",0,y[0],0,y[1],-2.2,"py"),
        gCote("lb",xt[1],Wb,xt[1]+p.lb,Wb,2.2,"λ/4"),
        gCote("marge",Lb-p.marge,0,Lb,0,-2.2,"m",true)
      ],
      calcul:{
        titre:"Réseau 4 × 4 de patchs",
        resume:"seize patchs de "+conLong(p.L,2)+" × "+conLong(p.W,2)+", "+
               (p.repart?"répartiteur gravé, un port":"huit ports déphasables"),
        festim:patchFestim(c,p.L,p.W),
        lignes:[
          ["Pas du réseau", conLong(p.pasx,2)+" × "+conLong(p.pasy,2)+" ("+(p.pasx/lam0).toFixed(2)+" × "+
                            (p.pasy/lam0).toFixed(2)+" λ₀)"]
        ].concat(p.repart?[
          ["Une rangée, vue de la colonne", (z(p.wb)*z(p.wb)/R2).toFixed(0)+" Ω (100 attendus)"],
          ["Ligne fine", conLong(p.wl,3)+" → "+z(p.wl).toFixed(1)+" Ω"],
          ["Ligne épaisse", conLong(p.wf,3)+" → "+z(p.wf).toFixed(1)+" Ω"],
          ["Port", "un seul, au centre : les phases sont figées par le cuivre"]
        ]:[
          ["Ports", "8, tous excités : le « S₁₁ » est le coefficient de réflexion ACTIF du port 1"],
          ["Dépointage estimé (plan xz)", angle(p.dphx,2*p.pasx)+" pour Δφx = "+p.dphx+"°"],
          ["Dépointage estimé (plan yz)", angle(p.dphy,p.pasy)+" pour Δφy = "+p.dphy+"°"]
        ]).concat([["Carte", conLong(Lb,2)+" × "+conLong(Wb,2)]])
      }
    };
  }
};

/* ==========================================================================
   6. La ligne 50 Ω seule — l'étalon
   --------------------------------------------------------------------------
   Ce n'est pas une antenne : c'est une ligne microruban ouverte au bout,
   au-dessus d'un plan de masse entier. Elle ne rayonne presque pas, et c'est
   ce qui la rend utile : on sait d'avance ce qu'elle doit rendre.

   CE QU'ON ATTEND N'EST PAS 50 Ω, ET LE DIRE ÉTAIT UNE FAUTE. Une ligne
   OUVERTE au bout ne présente jamais 50 Ω à son entrée : elle présente
   −jZ₀·cot(βℓ), c'est-à-dire un pur réactif qui passe par zéro et par
   l'infini. Les 50 Ω sont son impédance CARACTÉRISTIQUE — ce qu'elle fait
   voir à une onde qui la parcourt, pas ce qu'un pont de mesure lit à son
   entrée.

   CE QU'IL FAUT REGARDER. La ligne fait exactement une demi-longueur d'onde
   guidée à la fréquence visée : à cette fréquence-là, et à elle seule,
   l'ouverture du bout se retrouve telle quelle à l'entrée — |Z| passe par un
   MAXIMUM. Si ce maximum tombe à la fréquence visée à un ou deux pour cent
   près, alors εr effectif, l'épaisseur du substrat, le maillage et le port
   disent tous la même chose que le calcul à la main.
   ========================================================================== */
const CON_MOTIF_LIGNE={
  id:"ligne", nom:"Ligne 50 Ω (étalon)", role:"gnd",
  aide:"pas une antenne : la structure dont on connaît d'avance le résultat",
  besoin:"Il faut deux couches de cuivre : une ligne microruban court "+
         "au-dessus d'un plan.",
  champs:[
    {id:"wf", nom:"largeur de la ligne", piste:true, z50:true,
     aide:"synthétisée pour 50 Ω, et relue ci-dessous"},
    {id:"Ll", nom:"longueur de la ligne",
     aide:"une demi-longueur d'onde guidée : c'est ce qu'on éprouve"},
    {id:"marge", nom:"marge de carte",
     aide:"le substrat et la masse autour de la ligne"}
  ],
  defauts:function(c){
    const ee=conEeff(c.er,c.h,c.wf);
    return {
      wf:c.wf,
      Ll:CON_C0/(c.f*Math.sqrt(ee))/2,
      marge:Math.max(5*c.h,3)
    };
  },
  tracer:function(c,p){
    const ee=conEeff(c.er,c.h,p.wf);
    /* La carte dépasse la ligne du côté OUVERT seulement : le port est à
       l'autre bout, au ras du bord, et la ligne doit faire λg/2 entre les
       deux — c'est cette longueur-là qu'on éprouve. */
    const Lb=p.Ll+p.marge, Wb=p.wf+6*p.marge, yc=Wb/2;
    const festim=CON_C0/(2*p.Ll*Math.sqrt(ee));
    return {
      carte:{L:Lb, W:Wb},
      formes:[
        gRect("bas","GND",0,0,Lb,Wb),
        gPiste("haut","ANTENNE",[[0,yc],[p.Ll,yc]],p.wf)
      ],
      port:{x:p.wf/4, y:yc, w:p.wf/2, l:p.wf},
      cotes:[
        gCote("Ll",0,0,p.Ll,0,-2.2,"ℓ"),
        gCote("wf",Lb,yc-p.wf/2,Lb,yc+p.wf/2,2.2,"wf"),
        gCote("marge",p.Ll,0,Lb,0,-2.2,"m",true)
      ],
      calcul:{
        titre:"Ligne microruban 50 Ω",
        resume:"largeur "+conLong(p.wf,3)+", longueur "+conLong(p.Ll,2)+
               " (λg/2), ouverte au bout",
        festim:festim,
        lignes:[
          ["Impédance relue", conZ0Microruban(c.er,c.h,p.wf).toFixed(2)+" Ω"],
          ["εr effectif", ee.toFixed(3)],
          ["Longueur d'onde guidée", conLong(CON_C0/(c.f*Math.sqrt(ee)),2)],
          ["Ce qu'on attend", "|Z| maximal à "+conFreq(festim)+" "+
                              "(ligne ouverte de λg/2), et non 50 Ω"],
          ["Carte", conLong(Lb,2)+" × "+conLong(Wb,2)]
        ]
      }
    };
  }
};

/* La liste, dans l'ordre où le panneau la montre : les motifs qu'on dessine
   le plus souvent d'abord, l'étalon en dernier — il ne rayonne pas, et il ne
   se cherche que lorsqu'on doute du reste. */
/* ==========================================================================
   Les antennes filaires : un fil soudé sur une pastille
   --------------------------------------------------------------------------
   LA CARTE N'EST ICI QUE LE SUPPORT : un plan de masse dessous, une pastille
   dessus au bord de ce plan, et le port vertical entre les deux. L'antenne
   est un FIL — un objet de l'étape « Autour », tracé par `antFilTrace`
   ci-dessous — que `conPoser` range dans `ANT.primitives`. Le fil part
   vers +y, côté sans masse ; son inclinaison le relève (90° : vertical) ou le
   rabat au-dessus de la masse (180°).
   ========================================================================== */
/* g = {type, pied:[x,y,z], h, L | D, p, N, incl, azim, d} : voir 17-objets.js. */
const ANT_HELICE_SEGMENTS=16;      // par spire

function antFilTrace(g){
  const ri=(+g.incl||0)*Math.PI/180, ra=(+g.azim||0)*Math.PI/180;
  /* w : l'axe du brin. u et v : le plan en travers, u dans le plan de la carte. */
  const w=[Math.cos(ri)*Math.cos(ra), Math.cos(ri)*Math.sin(ra), Math.sin(ri)];
  const u=[-Math.sin(ra), Math.cos(ra), 0];
  const v=[w[1]*u[2]-w[2]*u[1], w[2]*u[0]-w[0]*u[2], w[0]*u[1]-w[1]*u[0]];
  const h=Math.max(+g.h||0,0), d=Math.max(+g.d||0,1e-6);
  const loc=[[0,0,0]];
  if(h>0)loc.push([0,0,h]);
  let pas;
  if(g.type==="helice"){
    const R=Math.max(+g.D||0,1e-6)/2, p=Math.max(+g.p||0,1e-6);
    const n=Math.max(1,Math.round(ANT_HELICE_SEGMENTS*(+g.N||0)));
    /* L'axe de l'hélice est décalé d'un rayon : la première spire part du
       bout du pied, sans coude vers le centre. */
    for(let i=(h>0?1:0);i<=n;i++){
      const t=2*Math.PI*i/ANT_HELICE_SEGMENTS;
      const a=R*(1-Math.cos(t)), b=R*Math.sin(t), c=p*i/ANT_HELICE_SEGMENTS;
      loc.push([a*u[0]+b*v[0]+c*w[0], a*u[1]+b*v[1]+c*w[1], h+a*u[2]+b*v[2]+c*w[2]]);
    }
    /* Huit cellules dans le diamètre, quatre dans le pas : en dessous, deux
       spires voisines se touchent sur la grille. */
    pas=Math.min(2*R/8, p/4);
  }else{
    const L=Math.max(+g.L||0,1e-6);
    loc.push([L*w[0], L*w[1], h+L*w[2]]);
    /* Un fil posé sur une arête de grille a le rayon apparent d'un cinquième
       de cellule environ : cinq rayons de pas, sans dépasser soixante
       cellules sur la longueur. */
    pas=Math.max(2.5*d, (h+L)/60);
  }
  const pied=g.pied||[0,0,0];
  const pts=loc.map(q=>[0,1,2].map(k=>+((+pied[k]||0)+q[k]).toFixed(4)));
  return {pts:pts, pas:+pas.toFixed(4), r:+(d/2).toFixed(4),
          zmin:Math.min.apply(null,pts.map(q=>q[2]))};
}

/* Les sommets, le rayon et le pas d'un fil d'antenne suivent ses cotes. */
function antFilAppliquer(o){
  const t=antFilTrace(o.gen);
  o.pts=t.pts; o.r=t.r; o.pas=t.pas;
  return o;
}

const CON_CHAMPS_FIL_CARTE=[
  {id:"d", nom:"diamètre du fil", aide:"le fil réel : 0,8 mm pour un fil de cuivre courant"},
  {id:"wp", nom:"pastille de soudure", aide:"un carré de cuivre sur la face du dessus ; le port est dessous"},
  {id:"Lg", nom:"longueur du plan de masse", aide:"c'est le second bras de l'antenne : la raccourcir remonte la résonance (mesuré à 433 MHz : +15 % avec 80 mm au lieu de 138)"},
  {id:"Lb", nom:"largeur de la carte", aide:"de part et d'autre de la pastille"},
  {id:"marge", nom:"carte au-delà de la masse", aide:"le substrat sans cuivre, du côté où part le fil"}
];
const CON_CHAMP_INCL={id:"incl", nom:"inclinaison du fil", sym:"θ", unite:"°", signe:true,
  aide:"0° : parallèle à la carte, vers le côté sans masse ; 90° : vertical ; 180° : rabattu au-dessus de la masse (mesuré : −0,6 dB, inadapté sans circuit d'accord)"};

/* SANS CARTE, C'EST LE MÊME MOTIF SUR UN AUTRE EMPILAGE : avec de l'air pour
   diélectrique, le « cuivre dessous » est une plaque de masse nue et le port
   excite l'intervalle d'air sous le pied du fil. Rien d'autre à coder. */
const CON_FIL_SANS_CARTE=["Antenne sans carte",
  "choisissez l'empilage « patch suspendu sur 3 mm d'air » : la masse devient une plaque nue, "+
  "le port excite les 3 mm d'air sous le pied"];

/* SUR DE L'AIR, L'INTERVALLE SOUS LE PIED EST UN BOUT DE L'ANTENNE : le port
   y est une ligne de 3 mm en série avec le fil. Mesuré (plaque de 60 × 60 mm,
   brin vertical) : sans le compter, 2,22 GHz pour 2,45 visés. Sur un stratifié
   il est déjà dans le facteur mesuré. */
function conFilAir(c){ return c.er<1.05?c.h:0; }

function conFilCarte(c){
  const Lq=CON_C0/(4*c.f);
  /* LA MASSE VAUT 0,8 QUART D'ONDE, SANS PLAFOND. Mesuré à 433 MHz : plafonnée à
     80 mm (0,46 quart d'onde), brin et hélice sortaient 15 à 18 % trop haut. */
  return {Lq:Lq, d:0.8, wp:2.5, Lb:25, marge:3, Lg:Math.max(Lq*0.8,10)};
}

/* La carte commune aux motifs filaires, et le fil `g` posé sur sa pastille. */
function conFilTracer(p,g,calcul){
  const xc=p.Lb/2, yp=p.Lg-p.wp/2;
  g.pied=[xc,yp,0]; g.azim=90; g.incl=p.incl; g.h=p.h; g.d=p.d;
  return {
    carte:{L:p.Lb, W:p.Lg+p.marge},
    formes:[
      gRect("bas","GND",0,0,p.Lb,p.Lg),
      gRect("haut","ANTENNE",xc-p.wp/2,yp-p.wp/2,xc+p.wp/2,yp+p.wp/2)
    ],
    port:{x:xc, y:yp, w:p.wp/2, l:p.wp/2},
    fils:[g],
    cotes:[
      gCote("Lg",0,0,0,p.Lg,-2.2,"Lg"),
      gCote("Lb",0,0,p.Lb,0,-2.2,"Lb",true),
      gCote("marge",p.Lb,p.Lg,p.Lb,p.Lg+p.marge,2.2,"m",true),
      gRepere("wp",xc+p.wp/2,yp,p.Lb+4,yp,"wp")
    ],
    calcul:calcul
  };
}

/* LE FACTEUR MESURÉ (openEMS, 19/11/2026, FR-4 1,6 mm, fil de 0,8 mm, cotes du
   motif). Avec pied + brin = 0,94 quart d'onde, la résonance sortait de −0,2 à
   +8,8 % au-dessus de la cible : 868 MHz +3,9 % couché et +6,1 % vertical,
   2,45 GHz +6,7 % et +3,3 %, 5,8 GHz +8,8 % et −0,2 %. À 0,98 les six cas
   tiennent dans ±4,4 %. Maille v5 (26/12/2026) : couché, +1,4 % à 433 MHz, +0,5 % à 868, +2,3 % à
   2,45 GHz et +3,2 % à 5,8 GHz, d'où 0,99. L'inclinaison ne donne pas de loi nette.
   À 180° (rabattu sur la masse, à 3 mm) rien ne s'adapte : −0,6 dB. */
const CON_BRIN_K=0.99;

const CON_MOTIF_BRIN={
  id:"brin", nom:"Brin coudé (fil)", role:"gnd",
  aide:"un fil soudé par un pied plié sur la carte : brin quart d'onde, couché, incliné ou vertical",
  besoin:"Il faut au moins deux couches de cuivre : la pastille dessus, la masse dessous.",
  champs:[
    {id:"L", nom:"longueur du brin", aide:"avec le pied, c'est le quart d'onde : la cote qui fixe la résonance"},
    {id:"h", nom:"hauteur du pied", aide:"la partie verticale, de la pastille au coude"},
    CON_CHAMP_INCL
  ].concat(CON_CHAMPS_FIL_CARTE),
  defauts:function(c){
    const k=conFilCarte(c);
    return {L:Math.max(CON_BRIN_K*k.Lq-3-conFilAir(c),1), h:3, incl:0, d:k.d, wp:k.wp, Lg:k.Lg, Lb:k.Lb, marge:k.marge};
  },
  tracer:function(c,p){
    return conFilTracer(p,{type:"brin", L:p.L},{
      titre:"Brin coudé",
      resume:"fil de "+conLong(p.h+p.L,1)+" (pied "+conLong(p.h,1)+"), incliné de "+p.incl+"°, sur masse de "+conLong(p.Lg,1),
      festim:CON_BRIN_K*CON_C0/(4*(p.h+p.L+conFilAir(c))),
      lignes:[
        ["Quart d'onde dans l'air", conLong(CON_C0/(4*c.f),2)],
        ["Fil développé (pied + brin)", conLong(p.h+p.L,2)+" — "+Math.round(CON_BRIN_K*100)+" % du quart d'onde, mesuré à ±5 %"],
        ["Diamètre du fil", "il règle le maillage autour du fil, pas un volume : le fil est simulé sur les arêtes de la grille"],
        ["Masse", conLong(p.Lg,2)+" — c'est le second bras"],
        ["Port", "vertical, sous la pastille : l'impédance est lue au pied du fil"],
        CON_FIL_SANS_CARTE
      ]
    });
  }
};

/* LA LOI MESURÉE DE L'HÉLICE (openEMS, 19/11/2026, FR-4 1,6 mm, pied de 3 mm,
   carte du motif à 2,45 GHz). L'hélice résonne comme un brin de longueur
   pied + 6,8 mm + N·2,6·(D − 0,8 mm) — bien moins que son fil développé, et le
   pas entre spires n'y change presque rien (1,2 → 2,4 mm : +2 %). Dix cas, D
   de 3 à 8 mm, pas de 1,2 à 3 mm, 1,5 à 6,5 spires, 1,4 à 3,1 GHz : ±3,5 %.
   ponytail: hors de ces bornes c'est une extrapolation ; l'adaptation est
   mauvaise par nature (5 à 20 Ω au pied) — prévoir un circuit d'accord. */
/* DEUX RETOUCHES MESURÉES, sur les hélices par défaut. Sous 1,4 GHz la spire
   « vaut » moins : −7 % à 868 MHz, −12 % à 433 MHz, soit 8 % par octave. Et
   sur de l'air (plaque nue) le décalage tombe de 6,8 à 5,1 mm, l'intervalle
   d'air `air` s'ajoutant au pied. */
function conHeliceSpire(D,f){
  return 2.6*(D-0.8)*Math.max(0.8,1-0.08*Math.max(0,Math.log2(1.4e9/f)));
}
/* Sous deux spires, la spire compte moins (26/12/2026, port étalé : neuf hélices de 1 à 2 spires,
   D de 2 à 3 mm, 3,6 à 6,8 GHz, à 3,3 % près). */
function conHeliceLeff(h,D,N,f,air){
  const s=conHeliceSpire(D,f);
  return h+(air?air+5.1:6.8)+(N>0&&N<2?(1.32*N-0.44)*s-1.3:N*s);
}
function conHeliceSpires(Lq,h,D,f,air){
  const s=conHeliceSpire(D,f), q=(Lq-conHeliceLeff(h,D,0,f,air))/s;
  return Math.max(1,q<2?(q+1.3/s+0.44)/1.32:q);
}

const CON_MOTIF_HELICE={
  id:"helice", nom:"Hélice (fil)", role:"gnd",
  aide:"un fil enroulé soudé sur la carte : l'antenne ressort, plus courte qu'un brin pour la même fréquence",
  besoin:"Il faut au moins deux couches de cuivre : la pastille dessus, la masse dessous.",
  champs:[
    {id:"N", nom:"nombre de spires", sym:"N", unite:"spires", pas:0.5, aide:"la cote qui fixe la résonance : c'est elle qu'on balaye"},
    {id:"D", nom:"diamètre des spires", aide:"mesuré à l'axe du fil"},
    {id:"p", nom:"pas entre spires", aide:"d'une spire à la suivante, le long de l'axe"},
    {id:"h", nom:"hauteur du pied", aide:"la partie droite, de la pastille à la première spire"},
    CON_CHAMP_INCL
  ].concat(CON_CHAMPS_FIL_CARTE),
  defauts:function(c){
    const k=conFilCarte(c);
    /* Au-delà de 5,5 GHz une spire de 3 mm est déjà trop longue : le diamètre tombe à celui d'UNE spire. */
    const une=0.8+(k.Lq-conHeliceLeff(3,3,0,c.f,conFilAir(c))+1.3)/(0.88*2.6);
    const D=Math.min(Math.max(k.Lq/20,Math.min(3,Math.max(une,2*k.d))),8), p=D/2.5;
    return {N:+conHeliceSpires(k.Lq,3,D,c.f,conFilAir(c)).toFixed(1), D:D, p:p, h:3, incl:90,
            d:k.d, wp:k.wp, Lg:k.Lg, Lb:k.Lb, marge:k.marge};
  },
  tracer:function(c,p){
    const dev=p.h+p.N*Math.hypot(Math.PI*p.D,p.p);
    return conFilTracer(p,{type:"helice", D:p.D, p:p.p, N:p.N},{
      titre:"Hélice",
      resume:p.N+" spires de "+conLong(p.D,1)+" au pas de "+conLong(p.p,1)+", haute de "+conLong(p.h+p.N*p.p,1),
      festim:CON_C0/(4*conHeliceLeff(p.h,p.D,p.N,c.f,conFilAir(c))),
      lignes:[
        ["Quart d'onde dans l'air", conLong(CON_C0/(4*c.f),2)],
        ["Fil développé", conLong(dev,2)+" — plus long que le quart d'onde : c'est normal"],
        ["Longueur équivalente", conLong(conHeliceLeff(p.h,p.D,p.N,c.f,conFilAir(c)),2)+" — loi mesurée (D 2 à 8 mm, 433 MHz à 6 GHz)"],
        ["Adaptation", "5 à 20 Ω au pied, mesuré : une hélice courte demande un circuit d'accord"],
        ["Diamètre du fil", "il règle le maillage autour du fil, pas un volume"],
        ["Hauteur de l'hélice", conLong(p.h+p.N*p.p,2)],
        ["Port", "vertical, sous la pastille : l'impédance est lue au pied du fil"],
        CON_FIL_SANS_CARTE
      ]
    });
  }
};

const CON_GABARITS=[
  CON_MOTIF_PATCH, CON_MOTIF_MONOPOLE, CON_MOTIF_IFA,
  CON_MOTIF_MIFA, CON_MOTIF_DIPOLE, CON_MOTIF_RESEAU, CON_MOTIF_RESEAU4,
  CON_MOTIF_LIGNE,
  CON_MOTIF_BRIN, CON_MOTIF_HELICE
];

function conGabarit(id){
  return CON_GABARITS.find(g=>g.id===id)||null;
}

/* ==========================================================================
   Les cotes : proposées, retouchées, remises d'aplomb
   ========================================================================== */
/* Les cotes du calcul, arrondies au dixième de micron comme le dessin. Un
   champ qui affiche quinze décimales invite à croire à la quinzième. */
function conGabaritDefauts(g,c){
  const d=g.defauts(c||conContexte());
  const out={};
  g.champs.forEach(function(ch){
    const v=d[ch.id];
    if(ch.booleen)out[ch.id]=v?1:0;
    else out[ch.id]=ch.entier?Math.max(1,Math.round(v)):+(+v).toFixed(4);
  });
  return out;
}

/* Ce que le tracé recevra : les cotes données, complétées par le calcul pour
   celles qui manquent, et bornées à des valeurs dessinables. UNE COTE VIDE OU
   NÉGATIVE NE SE REFUSE PAS ICI — elle se remplace par celle du calcul : un
   champ vidé pendant la saisie ne doit pas faire disparaître l'aperçu. */
function conGabaritCotes(g,c,p){
  const d=conGabaritDefauts(g,c);
  const out={};
  g.champs.forEach(function(ch){
    if(ch.booleen){
      out[ch.id]=(p&&p[ch.id]!=null)?(p[ch.id]?1:0):(d[ch.id]?1:0);
      return;
    }
    let v=(p&&p[ch.id]!=null)?+p[ch.id]:NaN;
    if(!isFinite(v))v=d[ch.id];
    if(ch.entier)v=Math.max(1,Math.round(v));
    /* L'encastrement est la seule cote qui a le droit d'être nulle : un patch
       alimenté au bord existe, il est juste mal adapté. */
    else if(!ch.signe&&(v<0||(v===0&&ch.id!=="y0")))v=d[ch.id];
    out[ch.id]=v;
  });
  return out;
}

/* Les cotes que le calcul lui-même rend nulles ou négatives : la fréquence
   visée est hors de portée du motif (un patch à 100 GHz sur 1,6 mm de FR-4
   sortait L = −0,048 mm, et « Dessiner » restait permis). */
function conCotesImpossibles(g,q){
  return g.champs.filter(function(ch){
    if(ch.booleen||ch.signe||ch.unite)return false;
    const v=q[ch.id];
    return !isFinite(v)||v<0||(v===0&&ch.id!=="y0");
  });
}

/* Ce que l'utilisateur a repris à la main, pour que la fiche le dise. Le
   seuil est de deux pour mille : en dessous, c'est l'arrondi de l'affichage,
   pas une décision. */
function conGabaritEcarts(g,c,p){
  const d=conGabaritDefauts(g,c);
  const out=[];
  g.champs.forEach(function(ch){
    const a=d[ch.id], b=p[ch.id];
    if(a==null||b==null)return;
    if(ch.booleen){
      if(!a!==!b)
        out.push({champ:ch, calcul:a?1:0, pose:b?1:0});
      return;
    }
    if(Math.abs(a-b)>Math.max(1e-4,Math.abs(a)*0.002))
      out.push({champ:ch, calcul:a, pose:b});
  });
  return out;
}

/* ==========================================================================
   Poser un motif
   ========================================================================== */
/* Le rôle des couches FAIT PARTIE DU MOTIF. Un patch travaille contre une
   masse, un dipôle équilibré n'en a aucune : laisser la seconde couche
   déclarée « masse » parce que c'est le réglage d'usine ferait dire au
   document le contraire de ce que l'antenne est. */
function conRoleSeconde(role){
  const cu=conCuivres();
  if(cu.length>1)cu[1].e.role=role;
}

/* Tous les motifs passent par ici : on vide le dessin, on pose la carte, on
   règle la bande autour de la fréquence visée.

   LA BANDE EST ÉLARGIE À ±15 %, et ce n'est pas un détail. Un motif tombe à
   quelques pour cent de la cible ; simuler sur ±2 % rendrait une courbe sans
   creux, dont on ne saurait même pas de quel côté chercher. Une bande large
   coûte des cellules, mais elle DIT dans quel sens corriger. */
function conGabaritDebut(f,L,W){
  CON.elements=[];
  CON.sel=-1;
  CON.courant=null;
  CON.carte.L=+L.toFixed(3);
  CON.carte.W=+W.toFixed(3);
  CON.fcible=f;
  ANT.bande.f1=f*0.85;
  ANT.bande.f2=f*1.15;
  ANT.bande.fcible=f;
  ANT.nf2ff.actif=true; ANT.nf2ff.cible=false;
}

/* La virgule décimale, comme partout ailleurs dans l'outil. Elle est posée
   ICI, en une passe sur le résultat, plutôt que dans chaque `toFixed` des six
   motifs : un formatage dispersé à quarante endroits finit toujours par en
   oublier un, et une fiche où deux nombres sur trois portent une virgule se
   lit plus mal qu'une fiche qui n'en porte aucune. */
function conVirgules(t){ return String(t).replace(/(\d)\.(\d)/g,"$1,$2"); }

/* Le port d'une antenne imprimée : vertical, entre la couche du dessus et le
   premier plan de masse. `w` est l'étendue en x, `l` celle en y — c'est ainsi
   que python/openems_modele.py construit son volume, et les confondre pose un
   port en travers de la ligne. */
function conPoser(port,ligne,autres,fils){
  const cu=conCuivres();
  /* LES FILS DU MOTIF REMPLACENT CEUX DU MOTIF PRÉCÉDENT, et rien d'autre : un
     boîtier ou un câble posé à la main à l'étape « Autour » reste. Le pied est
     au-dessus du cuivre du dessus — l'épaisseur de ce qui est sous lui. */
  const i0=CON.pile.findIndex(e=>e.k==="cu");
  const z=CON.pile.slice(i0+1).reduce((s,e)=>s+(e.k==="cu"?0:e.ep),0);
  ANT.primitives=ANT.primitives.filter(o=>!o.motif).concat((fils||[]).map(function(g,i){
    g.pied[2]=+z.toFixed(4);
    return antFilAppliquer({nom:"antenne"+(i?" "+(i+1):""), type:"fil", materiau:"metal",
                            er:4.3, df:0.02, priorite:20, motif:true, gen:g});
  }));
  /* UN MOTIF REFAIT LA CARTE ENTIÈRE : les ports supplémentaires posés sur le
     dessin précédent désignaient du cuivre qui n'existe plus. On revient donc
     à un seul port, celui que le motif alimente. */
  ANT.ports=[ANT.ports[0]];
  ANT.portActif=0;
  ANT.ports[0].excite=true;
  antPortSimple(ANT.port);
  ANT.port.cpw=false;
  ANT.port.pose=true;
  ANT.port.dir="z";
  ANT.port.x=+port.x.toFixed(4);
  ANT.port.y=+port.y.toFixed(4);
  ANT.port.w=+Math.max(port.w,0.05).toFixed(4);
  ANT.port.l=+Math.max(port.l,0.05).toFixed(4);
  ANT.port.de=cu.length?cu[0].e.nom:"";
  ANT.port.a=cu.length>1?cu[1].e.nom:"";
  /* La ligne d'alimentation du motif, quand il en a une. Elle est REPOSÉE à
     chaque pose — y compris à zéro pour un motif qui n'en a pas : hériter de
     la ligne du motif précédent ferait ramener l'impédance sur une longueur
     de ruban qui n'existe plus, et le nombre aurait l'air d'un nombre. */
  ANT.port.ligne_d=(ligne&&ligne.d>0)?+ligne.d.toFixed(4):0;
  ANT.port.ligne_w=(ligne&&ligne.w>0)?+ligne.w.toFixed(4):0;
  ANT.port.phase=+port.phase||0;
  /* LES AUTRES ÉLÉMENTS D'UN RÉSEAU : un port chacun, TOUS EXCITÉS — ils
     émettent ensemble, en phase. Le serveur lit alors le modèle comme un
     réseau (voir MAX_PORTS, python/openems_modele.py). */
  (autres||[]).forEach(function(q){
    const p=antPortNeuf(true);
    p.pose=true; p.dir="z"; p.de=ANT.port.de; p.a=ANT.port.a; p.R=ANT.port.R;
    p.x=+q.x.toFixed(4); p.y=+q.y.toFixed(4);
    p.w=+Math.max(q.w,0.05).toFixed(4); p.l=+Math.max(q.l,0.05).toFixed(4);
    p.phase=+q.phase||0;
    ANT.ports.push(p);
  });
}

/* La fiche : ce que le motif a calculé, ce que les cotes posées donnent, et
   ce qui a été repris à la main. LA RÉSONANCE ESTIMÉE EST CALCULÉE SUR LES
   COTES DESSINÉES, pas sur la fréquence visée — c'est elle qui dit ce qu'une
   cote retouchée a changé, et c'est la seule raison de retoucher une cote
   sans lancer le solveur. */
function conGabaritFiche(g,c,p,t){
  const lignes=[["Fréquence visée",conFreq(c.f)]];
  if(t.calcul.festim>0){
    const ec=100*(t.calcul.festim-c.f)/c.f;
    lignes.push(["Résonance estimée (cotes dessinées)",
      conFreq(t.calcul.festim)+"  ("+
      (ec>=0?"+":"")+ec.toFixed(1)+" %)"]);
  }
  /* LA BORNE DE PISTE, ET CE QU'ELLE COÛTE. Une ligne d'alimentation plus
     étroite que sa largeur 50 Ω n'est plus une ligne 50 Ω : on dit de
     combien elle s'en écarte plutôt que de laisser croire que le port est
     adapté par construction. */
  if(c.wmax>0){
    const pistes=g.champs.filter(ch=>ch.piste).map(conSymbole);
    lignes.push(["Largeur de piste max", conLong(c.wmax,3)+
      (pistes.length?" — appliquée à "+pistes.join(", "):"")]);
    const z=g.champs.find(ch=>ch.z50);
    if(z&&p[z.id]!=null&&+p[z.id]<c.wf50*0.995){
      lignes.push(["⚠ Ligne sous sa largeur 50 Ω",
        conLong(+p[z.id],3)+" → "+conZ0Microruban(c.er,c.h,+p[z.id]).toFixed(1)+
        " Ω (50 Ω demanderait "+conLong(c.wf50,3)+") : attendez une "+
        "désadaptation au port"]);
    }
    conPistesHorsBorne(g,c,p).forEach(function(ch){
      lignes.push(["⚠ "+conSymbole(ch)+" au-delà de la borne",
        conLong(+p[ch.id],3)+" > "+conLong(c.wmax,3)+" (repris à la main)"]);
    });
  }
  const fiche={titre:t.calcul.titre, resume:t.calcul.resume,
               lignes:lignes.concat(t.calcul.lignes)};
  const val=function(ch,v){
    return ch.entier?String(v):ch.unite?v+" "+ch.unite:conLong(v,3);
  };
  conGabaritEcarts(g,c,p).forEach(function(e){
    fiche.lignes.push(["↻ "+e.champ.nom,
      val(e.champ,e.pose)+" au lieu de "+val(e.champ,e.calcul)]);
  });
  return fiche;
}

function conGabaritFin(calcul){
  calcul.resume=conVirgules(calcul.resume);
  calcul.lignes=calcul.lignes.map(l=>[l[0],conVirgules(l[1])]);
  CON.calcul=calcul;
  CON.outil="select";
  conAppliquer(true);
  hint(calcul.titre+" posé : "+calcul.resume+
       " — c'est un point de départ à ±5 %, pas une antenne finie. "+
       "Lancez la simulation, puis corrigez à la cote.");
}

/* Le motif tracé, mis en éléments de dessin — ET RIEN D'AUTRE. Aucun état
   n'est touché : ni `CON.elements`, ni la carte, ni le port, ni la bande.

   EXTRAIT DE `conGabaritPoser` PARCE QUE LE BALAYAGE EN A BESOIN AUSSI. Faire
   varier une cote de motif, c'est reposer le motif pour chaque valeur ; le
   faire en appelant `conGabaritPoser` remettrait au passage la bande à ±15 %
   et le zoom à l'échelle de la carte — une bande resserrée à la main serait
   silencieusement rétablie à chaque point, et on ne le verrait qu'en lisant
   les quarante courbes. Deux implémentations du tracé, en revanche, finiraient
   par diverger : c'est bien LE tracé de l'outil qu'un balayage doit éprouver.
   Rend `null` quand il manque une couche — le balayage n'a alors rien à
   proposer, et le panneau non plus. */
function conGabaritTrace(g,c,q){
  const cu=conCuivres();
  if(cu.length<2)return null;
  const t=g.tracer(c,q);
  const uid={haut:cu[0].e.uid, bas:cu[1].e.uid};
  const elements=t.formes.map(function(fo){
    const el={};
    for(const k in fo)el[k]=fo[k];
    el.cu=(uid[fo.cu]!=null)?uid[fo.cu]:uid.haut;
    if(fo.pts)el.pts=fo.pts.map(a=>a.slice());
    return conArrondir(el);
  });
  return {t:t, elements:elements};
}

/* LE DESSIN EST-IL ENCORE LE MOTIF, ET RIEN QUE LUI ?

   La question n'est pas cosmétique, c'est un garde-fou de balayage. Faire
   varier une cote de motif REPOSE le motif à chaque point : un via ajouté à
   la main, une piste déplacée, un second élément quelconque disparaîtraient
   de tous les points sans que rien ne le dise, et la famille de courbes
   décrirait une autre antenne que celle qu'on a sous les yeux. C'est
   exactement le genre de résultat qu'on croit sur parole.

   On repose donc le motif dans le vide et on compare : si le dessin en est
   la copie exacte, la cote est balayable ; sinon elle n'est pas proposée, et
   les cotes des formes le restent, elles. */
function conGabaritConforme(){
  const a=conGabaritAjouts();
  return !!a&&!a.length;
}

/* CE QUI A ÉTÉ AJOUTÉ PAR-DESSUS LE MOTIF : le dessin commence par le motif
   tel que son tracé le rend, et ce qui suit a été posé à la main (une carte
   « formes », un outil de dessin). Rend la liste des ajouts — vide si le
   dessin EST le motif —, ou null si le motif lui-même a été retouché : alors
   le reposer effacerait la retouche, et ses cotes ne se balayent plus. Les
   ajouts, eux, se recollent tels quels sur chaque point d'un balayage. */
function conGabaritAjouts(){
  const g=conGabarit(CON.gabarit);
  if(!g||!CON.gabaritP)return null;
  let r=null;
  try{ r=conGabaritTrace(g,conContexte(),
                         conGabaritCotes(g,conContexte(),CON.gabaritP)); }
  catch(e){ return null; }
  if(!r)return null;
  const n=r.elements.length;
  if(CON.elements.length<n||
     JSON.stringify(r.elements)!==JSON.stringify(CON.elements.slice(0,n)))
    return null;
  return CON.elements.slice(n);
}

/* Poser le motif `id` avec les cotes `p` (celles du calcul si `p` manque).
   C'EST LE SEUL POINT D'ENTRÉE QUI ÉCRIT : l'aperçu, lui, appelle `tracer()`
   et ne touche à rien. */
function conGabaritPoser(id,p){
  const g=(typeof id==="string")?conGabarit(id):id;
  if(!g)return false;
  const cu=conCuivres();
  if(cu.length<2){ hint(g.besoin); return false; }

  const c=conContexte();
  const q=conGabaritCotes(g,c,p);
  const nuls=conCotesImpossibles(g,q);
  if(nuls.length){
    hint("Motif non dessiné : "+nuls.map(conSymbole).join(", ")+" nulle(s) ou négative(s) — "+
         "la fréquence visée est hors de portée de ce motif sur cet empilage.");
    return false;
  }
  const r=conGabaritTrace(g,c,q);
  if(!r)return false;
  const t=r.t;

  /* Le motif posé reste le motif choisi, avec les cotes qui ont servi : le
     panneau montre donc la fiche de CE qui est dessiné, et la passe suivante
     — allonger le patch de 0,4 mm et reposer — part de là. Un motif posé par
     un autre chemin que la fiche (le bouton « Exemple ») remet les cotes à
     plat, faute de quoi la fiche prétendrait qu'on a repris à la main des
     cotes qu'on n'a jamais vues. */
  if(CON.gabarit!==g.id){ CON.gabarit=g.id; CON.gabaritTouche={}; }
  CON.gabaritP=q;

  /* UNE COTE IMPOSÉE EST UNE COTE REPRISE À LA MAIN, ET IL FAUT LE DIRE ICI.
     `conGabaritRafraichir` ne garde que les cotes marquées comme reprises et
     rend toutes les autres au calcul : sans ce marquage, les cotes passées en
     argument étaient posées dans le DESSIN puis effacées de l'ÉTAT au premier
     rafraîchissement du panneau. Le patch de l'exemple était dessiné à 27,5 mm
     — c'est bien lui qui partait au solveur — pendant que la fiche affichait
     les 29,16 mm du calcul, et trois choses en découlaient sans qu'on les
     voie : la fiche mentait sur le dessin, « Dessiner ce motif » aurait
     remplacé le patch recalé par celui du calcul, et surtout `conGabaritTrace`
     ne retombait plus sur le dessin — donc `conGabaritConforme` rendait faux,
     donc LE BALAYAGE DE COTE N'ÉTAIT PLUS PROPOSÉ après un exemple. C'est
     l'outil qui sert à corriger une antenne qui disparaissait au moment
     précis où l'on en avait besoin.

     Seules les cotes qui S'ÉCARTENT du calcul sont marquées, au même seuil de
     deux pour mille que `conGabaritEcarts` : reposer une cote sur la valeur
     que le calcul propose de toute façon n'est pas une reprise, et la fiche
     n'a pas à l'annoncer comme telle. */
  if(p){
    const dc=conGabaritDefauts(g,c);
    g.champs.forEach(function(ch){
      if(p[ch.id]==null)return;
      const a=dc[ch.id], b=q[ch.id];
      const ecart=ch.booleen ? (!a!==!b)
                             : Math.abs(a-b)>Math.max(1e-4,Math.abs(a)*0.002);
      /* On MARQUE ou on DÉMARQUE, jamais seulement l'un des deux : reposer le
         même motif avec la cote du calcul est un retour au calcul, et laisser
         la marque ferait annoncer par la fiche une reprise qui n'a plus
         lieu. L'état dit ce qui a été posé, rien de plus. */
      if(ecart)CON.gabaritTouche[ch.id]=true;
      else delete CON.gabaritTouche[ch.id];
    });
  }

  conGabaritDebut(c.f,t.carte.L,t.carte.W);
  conRoleSeconde(g.role);
  r.elements.forEach(function(el){ CON.elements.push(el); });
  conPoser(t.port,t.ligne,t.autres,t.fils);
  conGabaritFin(conGabaritFiche(g,c,q,t));
  return true;
}
