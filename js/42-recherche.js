"use strict";
/* =============================================================================
   Antenne openEMS — 42-recherche.js
   La recherche automatique d'antenne : l'enchaînement. Le cahier des charges et
   la zone viennent de 40-cahier.js (RECH), les candidats et leur pose de
   41-candidats.js, le rapport de 43-rapport-recherche.js.

   LE DÉROULÉ :
     1. « rapide »  : chaque candidat est posé, simulé en réglages rapides
                      (rechReglages), noté sur son S11 seul (rechNote) ;
     2. « accord »  : les `spec.finalistes` mieux notés sont réaccordés une fois
                      (rechAccorder : cote de résonance × f0 mesurée / f cible) ;
     3. « complet » : chaque finaliste est resimulé aux réglages d'usine, champ
                      lointain compris, et jugé sur tout le cahier des charges ;
     4. « reelle »  : le meilleur (conforme d'abord, puis la note) est injecté
                      dans la carte importée (45-carte-reelle.js) et resimulé
                      une fois, aux réglages d'usine. Sans carte importée en
                      mémoire, l'étape est sautée et `reelle_raison` dit pourquoi ;
     5. « fini »    : le meilleur est reposé à l'écran SUR LA CARTE ÉQUIVALENTE
                      avec son résultat : les onglets de résultats le montrent
                      comme une simulation faite au clic. La vérification sur
                      la carte réelle, elle, est dans RECH.etat.reelle.

   LE BUDGET (spec.budget_s) : au lancement, le premier candidat de chaque
   techno est chiffré par le serveur, et rechPlan réduit les essais puis les
   finalistes pour tenir ; ce qu'il a laissé est dans RECH.etat.plan.

   LE RÉSEAU D'ADAPTATION : un candidat `adapte:true` (les « cms ») est jugé
   sur son S11 derrière un réseau en L idéal (rechAdapter).

   CE FICHIER N'INVENTE AUCUN GESTE : la simulation part par oeLancer et se suit
   par oeSuivre (12-api-openems.js), comme au bouton « Lancer ».

   CE QUI SURVIT À UN RECHARGEMENT : RECH.etat (phase, essai k, tâche en cours,
   notes déjà faites) et la carte équivalente, dans le stockage du navigateur.
   Le calcul tourne dans son propre processus : rouvrir la page le reprend au
   suivi. Une étape refusée ou échouée est notée et la recherche continue.
   ============================================================================= */

const RECH_CLE_ETAT="antenne.recherche.etat";

/* LA NOTE D'UN ESSAI SANS RÉSULTAT (erreur, refus, pas de résonance lue). Ce
   serait −Infinity, mais JSON ne le garde pas (il écrit null) et l'état est
   relu après un rechargement : −1e9, qu'aucune note réelle n'approche. */
const RECH_NOTE_NULLE=-1e9;

/* Les réglages de la phase rapide. Le maillage « grossier » est un pas SAISI :
   λ/12 à la fréquence haute de la bande simulée, au lieu du λ/20 du mailleur.
   Le serveur prend un pas saisi tel quel (modele/src/modele/mod.rs : « une
   valeur saisie reste une valeur saisie ») et continue d'affiner EN TRAVERS
   des pistes étroites (_mailler) : il commente, il ne refuse pas. */
const RECH_RAPIDE={energie:-25, cellules_par_lambda:12, bande:[0.75, 1.3]};   // plus large, le modèle de pertes (juste à une fréquence) s'écarte de plus de 40 %
/* Ce qu'un dB de marge pèse dans la note complète, critère par critère. */
const RECH_ECHELLE={s11:10, rendement:3, directivite:3, gain:3};
/* Phase rapide : dB de note perdus par unité d'écart relatif |f0−fc|/fc
   (1 % de désaccord coûte 1 dB de marge). */
const RECH_POIDS_F0=100;
const RECH_BUDGET_S=900;         // le temps maxi d'un cahier des charges qui n'en dit rien
const RECH_MIN_ESSAIS=3;         // le budget ne réduit jamais en dessous (ni sous 1 finaliste)

/* L'état de CE fichier, qui ne se garde pas : la boucle tourne-t-elle.
   rechEnCours() (40-cahier.js) lit la PHASE : la boucle ne sort donc jamais
   en laissant une phase active — elle la range en « arrete » + `reprise`. */
const RECH_C={enCours:false, stop:false, zoneCle:null, nous:null,
              deReelle:null};    // la carte équivalente vient-elle d'une carte importée (null : on ne sait plus)
const RECH_ACTIVES=["rapide", "accord", "complet", "reelle"];

/* ==========================================================================
   Les réglages de chaque phase
   ========================================================================== */
function rechReglages(phase){
  /* On juge l'antenne DANS LA BANDE : mesuré, un brin adapté par un réseau à 2440 MHz était jugé conforme sur l'efficacité lue à
     sa résonance, 2700 MHz. L'essai rapide la lit à la résonance : il sera réaccordé. */
  ANT.nf2ff.cible=phase!=="rapide";
  ANT.arret.nmax=0;                               // le garde-fou reste au modèle
  if(phase==="rapide"){
    /* BANDE LARGE POUR TRIER : un motif mal dimensionné résonne à 20–40 % de la cible, et un
       essai qui ne voit pas la résonance ne peut pas le réaccorder. (rechPoser remet la bande
       étroite, 0,75–1,15, à chaque pose : les phases complètes la gardent.) */
    if(RECH.spec&&RECH.spec.f1>0){ ANT.bande.f1=RECH.spec.f1*RECH_RAPIDE.bande[0]; ANT.bande.f2=RECH.spec.f2*RECH_RAPIDE.bande[1]; }
    ANT.arret.energie=RECH_RAPIDE.energie;
    /* L'efficacité dès le tri, si elle est demandée : elle vient de la forme et de ce qui l'entoure, aucune retouche ne la
       rattrape. Mesuré (carte tenue en main, demandé 50 %) : F inversé 38 % en rapide comme en complet, brin 64 %, pour 1 s de plus. */
    ANT.nf2ff.actif=!!(RECH.spec&&RECH.spec.rendement_db!=null)&&!(typeof APPR!=="undefined"&&APPR.fabrique);
    const er=Math.max.apply(null, [1].concat((typeof CON!=="undefined"&&CON.pile||[])
                                               .map(c=>+c.er).filter(x=>x>0)));
    const lam=299792458/ANT.bande.f2*1000/RECH_RAPIDE.cellules_par_lambda;      // mm
    const k=typeof antKmm==="function"?antKmm():1;                 // le document est dans l'unité affichée
    ANT.maillage.res_air=+(lam/k).toFixed(4);
    ANT.maillage.res_die=+(lam/Math.sqrt(er)/k).toFixed(4);
  }else{
    ANT.arret.energie=-40;
    /* La fabrique de données ne garde que le S11 : sans la boîte de rayonnement (le champ sur six
       faces à chaque pas de temps, 60 Mo par face mesurés), moins de disque usé ; le maillage, lui,
       n'en dépend pas. Rendement et gain manquent alors à ses lignes du journal. */
    ANT.nf2ff.actif=!(typeof APPR!=="undefined"&&APPR.fabrique);
    ANT.maillage.res_air=0; ANT.maillage.res_die=0;                // zéro : au mailleur
    ANT.maillage.facteur=0;                                        // la maille d'usine ; rechAffiner la resserre
  }
}

/* ==========================================================================
   La note
   ========================================================================== */
/* Le PIRE S11 (le plus haut, en dB) dans [f1,f2], bords interpolés : la bande
   tombe rarement sur deux points de la courbe. null si la courbe manque ou ne
   couvre pas la bande. Avec `fins` (rechAffiner : la même antenne en maille plus fine), le pire de tous ces calculs. */
function rechPireS11(r, f1, f2){
  const f=r&&r.f, s=r&&r.s11_db;
  if(!Array.isArray(f)||!Array.isArray(s)||f.length<2||!(f[0]<=f1)||!(f[f.length-1]>=f2))return null;
  const en=x=>{
    let i=1;
    while(i<f.length-1&&f[i]<x)i++;
    const t=(x-f[i-1])/((f[i]-f[i-1])||1);
    return s[i-1]+(s[i]-s[i-1])*t;
  };
  let pire=Math.max(en(f1), en(f2));
  for(let i=0;i<f.length;i++)if(f[i]>f1&&f[i]<f2&&s[i]>pire)pire=s[i];
  if(!isFinite(pire))return null;
  return (r.fins||[]).reduce((m, x)=>Math.max(m, rechPireS11(x, f1, f2)), pire);
}

/* Les composants qu'on trouve en 0402, série E24 : 0,2 à 100 pF, 0,6 à 120 nH. */
const RECH_E24=[1, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2, 2.2, 2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1];
const RECH_COMPOSANTS=(function(){
  const l=(a, b)=>[0.1, 1, 10, 100].flatMap(d=>RECH_E24.map(m=>+(m*d).toPrecision(2))).filter(x=>x>=a&&x<=b);
  return {C:l(0.2, 100), L:l(0.6, 120)};
})();
/* LE RÉSEAU D'ADAPTATION : un réseau en L, à un ou deux éléments sans pertes, de valeurs du commerce,
   entre la source (R0, l'impédance de référence du port) et l'antenne.

   Calculé sur l'impédance simulée Z = R + jX au CENTRE de bande fc (z_re, z_im
   du résultat, interpolés), ω = 2π·fc. Deux topologies, deux signes chacune :
     A. élément SÉRIE côté antenne, élément PARALLÈLE côté source (si R ≤ R0) :
          x = ±√(R·(R0−R)) − X        b = ±√((R0−R)/R) / R0      (même signe)
     B. élément PARALLÈLE côté antenne, élément SÉRIE côté source
        (si G ≤ 1/R0, avec G + jB = 1/Z) :
          b = ±√(G·(1/R0−G)) − B      x = ±R0·√((1/R0−G)/G)      (même signe)
   x est une réactance série (Ω), b une susceptance parallèle (S) :
     x > 0 : L = x/ω       x < 0 : C = −1/(ω·x)
     b > 0 : C = b/ω       b < 0 : L = −1/(ω·b)
   (ces valeurs exactes ne servent plus qu'à l'abaque de Smith : la recherche essaie toutes celles du commerce)
   Puis le réseau est appliqué à TOUTE la courbe, ses éléments variant avec f
   (une inductance en f/fc, une capacité en fc/f), et l'on garde la solution au
   meilleur pire S11 sur [f1,f2], après avoir ajusté x et b pour lui tant qu'il est au-dessus de −20 dB.

   R0 n'est pas dans le résultat (depouillement.rs ne rend que z_re/z_im et
   s11_re/s11_im) : il en est RETIRÉ, Zref = Z·(1−S)/(1+S) au point de la grille
   le plus proche de fc — c'est celui du calcul, même si le port a changé
   depuis. À défaut, la résistance du port excité, puis 50 Ω.

   `ideal` : les valeurs exactes du calcul, pour l'abaque de Smith.
   → null (pas d'impédance, bande non couverte, R ≤ 0) | {reseau, s11_db, s11_pire_db}.
   `reseau.elements` va DE L'ANTENNE VERS LA SOURCE. */
function rechAdapter(r, f1, f2, ideal){
  const f=r&&r.f, zr=r&&r.z_re, zi=r&&r.z_im;
  if(!Array.isArray(f)||!Array.isArray(zr)||!Array.isArray(zi)||f.length<2||zr.length!==f.length||
     zi.length!==f.length||!(f[0]<=f1)||!(f[f.length-1]>=f2))return null;
  const fc=(f1+f2)/2;
  let i=1;
  while(i<f.length-1&&f[i]<fc)i++;
  const t=(fc-f[i-1])/((f[i]-f[i-1])||1), R=zr[i-1]+(zr[i]-zr[i-1])*t, X=zi[i-1]+(zi[i]-zi[i-1])*t;
  if(!(R>0)||!isFinite(R)||!isFinite(X))return null;
  let R0=NaN;
  const sr=r.s11_re, si=r.s11_im, j=t<0.5?i-1:i;
  if(Array.isArray(sr)&&Array.isArray(si)){
    // Re( Z·(1−S)/(1+S) )
    const a=1-sr[j], b=-si[j], c=1+sr[j], d=si[j], m=c*c+d*d;
    R0=(zr[j]*(a*c+b*d)-zi[j]*(b*c-a*d))/m;
  }
  if(!(R0>=1&&R0<=1000)){
    const p=typeof antPortExcite==="function"?antPortExcite():typeof ANT!=="undefined"?ANT.port:null;
    R0=p&&+p.R>0?+p.R:50;
  }
  const G0=1/R0, D=R*R+X*X, G=R/D, B=-X/D, sols=[];
  if(R<=R0)[1, -1].forEach(s=>sols.push({serie:true, x:s*Math.sqrt(R*(R0-R))-X, b:s*Math.sqrt((R0-R)/R)/R0}));
  if(G<=G0)[1, -1].forEach(s=>sols.push({serie:false, b:s*Math.sqrt(G*(G0-G))-B, x:s*R0*Math.sqrt((G0-G)/G)}));
  const inv=(a, b)=>{ const m=a*a+b*b; return [a/m, -b/m]; };
  const tous=[r].concat(r.fins||[]);                     // le même réseau derrière chaque finesse de calcul, jugé au pire
  const juger=function(q){
    const s11=f.map((fk, k)=>Math.max(...tous.map(function({z_re:zr, z_im:zi}){
      const u=fk/fc, x=q.x>0?q.x*u:q.x/u, b=q.b>0?q.b*u:q.b/u;
      let z;
      if(q.serie){ const y=inv(zr[k], zi[k]+x); z=inv(y[0], y[1]+b); }
      else{ const y=inv(zr[k], zi[k]); z=inv(y[0], y[1]+b); z[1]+=x; }
      const g=Math.hypot(z[0]-R0, z[1])/Math.hypot(z[0]+R0, z[1]);
      return isFinite(g)?Math.max(-120, 20*Math.log10(g)):0;       // un point illisible ne flatte pas
    })));
    return {q:q, s11:s11, pire:rechPireS11({f:f, s11_db:s11}, f1, f2)};
  };
  /* EN VALEURS EXACTES, RÉGLÉ SUR TOUTE LA BANDE, pas à pas depuis chaque solution : un accord parfait au centre se paie aux bords.
     Sur les 354 cartes du journal du 28/12/2026 (hors patchs), 283 tiennent −10 dB ainsi contre 264, à composants égaux. */
  let mieux=null;
  if(ideal)sols.forEach(function(q0){
    let m=juger(q0);
    if(m.pire==null)return;
    for(let pas=0.32; m.pire>-20&&pas>0.005; pas/=2)
      for(let bouge=true; bouge;){
        bouge=false;
        [[1,0], [-1,0], [0,1], [0,-1], [1,1], [-1,-1], [1,-1], [-1,1]].forEach(function([i, j]){
          const n=juger(Object.assign({}, m.q, {x:m.q.x+i*pas*R0, b:m.q.b+j*pas*G0}));
          if(n.pire<m.pire-0.01){ m=n; bouge=true; }
        });
      }
    if(!mieux||m.pire<mieux.pire)mieux=m;
  });
  const w=2*Math.PI*fc;
  const el=function(pos, v){                       // v : x (série) ou b (parallèle), à fc
    if(!(Math.abs(v)*(pos==="serie"?G0:R0)>1e-4))return null;      // sans effet (|Γ| < −86 dB) : pas de composant
    const bobine=pos==="serie"?v>0:v<0, val=bobine?(pos==="serie"?v/w:-1/(w*v)):(pos==="serie"?-1/(w*v):v/w);
    return {type:bobine?"L":"C", pos:pos, valeur:+(val*(bobine?1e9:1e12)).toFixed(3), unite:bobine?"nH":"pF"};
  };
  /* DES VALEURS QUI S'ACHÈTENT (à 2,4 GHz, l'idéal demandait un condensateur de 0,01 pF) : tous les réseaux possibles, jugés sur
     sept points de la bande, puis les vingt meilleurs sur la courbe entière. Un composant de plus doit rapporter 0,3 dB, et rien
     au-delà de −20 dB. Sur 39 antennes simulées, 26 tiennent −10 dB ainsi, autant qu'avec les valeurs idéales. */
  if(!ideal){
    const zs=tous.flatMap(({z_re:zr, z_im:zi})=>[0, 1, 2, 3, 4, 5, 6].map(function(n){
      const x=f1+n*(f2-f1)/6; let k=1;
      while(k<f.length-1&&f[k]<x)k++;
      const t=(x-f[k-1])/((f[k]-f[k-1])||1);
      return {u:x/fc, r:zr[k-1]+(zr[k]-zr[k-1])*t, x:zi[k-1]+(zi[k]-zi[k-1])*t};
    }));
    const vals=pos=>[0].concat(RECH_COMPOSANTS.L.map(v=>pos==="serie"?w*v*1e-9:-1e9/(w*v)), RECH_COMPOSANTS.C.map(v=>pos==="serie"?-1e12/(w*v):w*v*1e-12));
    const xs=vals("serie"), bs=vals("parallele"), par=[[], [], []];
    for(const serie of [true, false])for(const x0 of xs)for(const b0 of bs){
      let g=0;
      for(const z of zs){
        const x=x0>0?x0*z.u:x0/z.u, b=b0>0?b0*z.u:b0/z.u;
        let a=z.r, c=serie?z.x+x:z.x, m=a*a+c*c;
        const gr=a/m, gi=b-c/m;
        m=gr*gr+gi*gi; a=gr/m; c=-gi/m+(serie?0:x);
        g=Math.max(g, ((a-R0)*(a-R0)+c*c)/((a+R0)*(a+R0)+c*c));
      }
      par[(x0?1:0)+(b0?1:0)].push({g:g, q:{serie:serie, x:x0, b:b0}});
    }
    par.forEach(function(l){
      const n=l.sort((a, b)=>a.g-b.g).slice(0, 20).map(e=>juger(e.q)).filter(e=>e.pire!=null).reduce((a, b)=>a&&a.pire<=b.pire?a:b, null);
      if(n&&(!mieux||mieux.pire>-20&&n.pire<mieux.pire-0.3))mieux=n;
    });
  }
  if(!mieux)return null;
  const q=mieux.q;
  const elements=(q.serie?[el("serie", q.x), el("parallele", q.b)]:[el("parallele", q.b), el("serie", q.x)]).filter(Boolean);
  return {reseau:{topologie:elements.map(e=>e.type+(e.pos==="serie"?" série":" parallèle")).join(" + ")||
                            (mieux.pire<=-10?"aucun élément (déjà adaptée)":"aucun élément (rien n'y gagne)"),
                  elements:elements, s11_pire_db_brut:rechPireS11(r, f1, f2), z0:R0, f:fc, z:[R, X]},
          s11_db:mieux.s11, s11_pire_db:mieux.pire};
}

/* LE RÉSEAU AUX EMPLACEMENTS DE LA CARTE. rechAdapter le suppose au port ; sur une vraie carte, R1, C1 et C2 sont le long de la
   ligne, à quelques millimètres les uns des autres. Mesuré (868 MHz) : un réseau calculé au port à −15,5 dB n'en tient
   que −4,6 une fois posé à ses emplacements, 13 à 17 mm plus loin. L'impédance simulée est donc ramenée le long de la ligne
   jusqu'à chaque emplacement, et les valeurs du commerce sont essayées LÀ.
   `lieu` (rechEmplacements, 45) : {places:[{ref, pos:"serie"|"parallele", d}], z0, eeff}, d en mm depuis le port.
   JUGÉ AU PIRE DE TROIS COMPOSANTS (self parasite de 0, 0,3 et 0,5 nH, ce que valent un boîtier 0402 et ses vias), pertes comprises
   (Q de 40 pour une bobine, 0,3 Ω pour un condensateur) : `s11_db` est l'enveloppe des trois, et de chaque finesse de calcul (`fins`).
   `vise` : le S11 demandé. Tenu avec 1 dB de marge, c'est la tenue à ± 2 % en fréquence qui départage : le réseau le plus profond
   est souvent un circuit résonant, que le premier écart de fabrication désaccorde (868 MHz : −14 dB, et −3 dB à 2 % près).
   Un composant de plus doit rapporter RECH_SOUDURE_DB. Tous les couples d'abord, puis les meilleurs repris emplacement par emplacement.
   shortcut: la self parasite est la même pour tous, sans la tolérance des valeurs ; la compter si un prototype s'écarte.
   → comme rechAdapter, `elements` portant leur repère `ref`, et `vides` ceux à ne pas monter ; null sans impédance. */
const RECH_ESL=[0, 0.3e-9, 0.5e-9], RECH_Q_BOBINE=40, RECH_ESR=0.3, RECH_SOUDURE_DB=0.5;
function rechAdapterPlaces(r, f1, f2, lieu, vise){
  const brut=r?rechPireS11(r, f1, f2):null;
  if(brut==null||!Array.isArray(r.z_re)||!Array.isArray(r.z_im)||!lieu||!lieu.places.length)return null;
  const P=lieu.places.slice().sort((a, b)=>b.d-a.d), n=P.length, zl=lieu.z0, R0=lieu.r0>0?lieu.r0:50;
  /* une ligne sans pertes de `l` mm : z → zl·(z + j·zl·t)/(zl + j·z·t) ; l < 0 remonte vers l'antenne */
  const lg=function(z, t){
    const a=z[0], b=z[1]+zl*t, c=zl-z[1]*t, d=z[0]*t, m=c*c+d*d;
    return [zl*(a*c+b*d)/m, zl*(b*c-a*d)/m];
  };
  const tan=(f, l)=>Math.tan(2*Math.PI*f*Math.sqrt(lieu.eeff)*l*1e-3/299792458);
  const tous=[r].concat(r.fins||[]);                     // chaque finesse de calcul : le réseau les tient toutes, ou il ne tient pas
  const point=function(i, q){
    const f=r.f[i], w=2*Math.PI*f;
    return {f:f, w:w, z:lg([q.z_re[i], q.z_im[i]], -tan(f, P[0].d)), t:P.map((p, k)=>tan(f, p.d-(k+1<n?P[k+1].d:0)))};
  };
  /* `v` : par emplacement, null (0 Ω en série, vide en parallèle) ou {type, x (SI)}. → [|Γ|², part de la puissance qui passe] */
  const passe=function(p, v, esl){
    let z=p.z, eta=1;
    for(let k=0; k<n; k++){
      const e=v[k], serie=P[k].pos==="serie";
      if(e||serie){
        const X=!e?p.w*esl:e.type==="L"?p.w*(e.x+esl):p.w*esl-1/(p.w*e.x), R=!e?0:e.type==="L"?p.w*e.x/RECH_Q_BOBINE:RECH_ESR;
        if(serie){ eta*=z[0]/(z[0]+R); z=[z[0]+R, z[1]+X]; }
        else{
          const mz=z[0]*z[0]+z[1]*z[1], me=R*R+X*X, g=z[0]/mz, G=g+R/me, B=-z[1]/mz-X/me, m=G*G+B*B;
          eta*=g/G; z=[G/m, -B/m];
        }
      }
      z=lg(z, p.t[k]);
    }
    const d=(z[0]+R0)*(z[0]+R0)+z[1]*z[1];
    return [((z[0]-R0)*(z[0]-R0)+z[1]*z[1])/d, eta];
  };
  const dB=g=>10*Math.log10(Math.max(g, 1e-12));
  /* sept fréquences de la bande et les deux bords de la tolérance suffisent au choix ; la courbe rendue les a toutes */
  const pres=f=>r.f.reduce((m, v, i)=>Math.abs(v-f)<Math.abs(r.f[m]-f)?i:m, 0), but=(vise!=null?+vise:-10)-1;
  const pts=[[f1/(1+RECH_TOLERANCE), 0], [f2/(1-RECH_TOLERANCE), 0]].concat([0, 6, 3, 1, 5, 2, 4].map(k=>[f1+(f2-f1)*k/6, 1]))
    .flatMap(([f, bande])=>tous.map(q=>Object.assign(point(pres(f), q), {bande:bande}))), mil=point(pres((f1+f2)/2), r);
  const note=function(v, seuil){
    let g=0, gb=0, q=0, x=0;
    for(const p of pts){
      for(const e of RECH_ESL)g=Math.max(g, x=passe(p, v, e)[0]), gb=p.bande?Math.max(gb, x):gb;
      q=3*Math.max(0, dB(gb)-but)+Math.max(dB(g), -20);
      if(q>seuil)return Infinity;
    }
    return q+RECH_SOUDURE_DB*v.filter(Boolean).length-20*Math.log10(passe(mil, v, 0.3e-9)[1]);
  };
  const choix=[null].concat(["C", "L"].flatMap(t=>RECH_COMPOSANTS[t].map(x=>({type:t, x:x*(t==="C"?1e-12:1e-9), valeur:x}))));
  let bons=[{v:P.map(()=>null)}];
  bons[0].n=note(bons[0].v, Infinity);
  const garde=function(v, limite){
    const pire=bons.length<limite?Infinity:bons[bons.length-1].n, q=note(v, pire);
    if(!(q<pire)&&bons.length>=limite||bons.some(b=>b.v.every((e, k)=>e===v[k])))return;
    bons.push({v:v, n:q}); bons.sort((a, b)=>a.n-b.n); bons.length=Math.min(bons.length, limite);
  };
  for(let a=0; a<n; a++)for(let b=a+1; b<Math.max(n, a+2); b++)
    for(const x of choix)for(const y of b<n?choix:[null]){ const v=P.map(()=>null); v[a]=x; if(b<n)v[b]=y; garde(v, 12); }
  bons.slice().forEach(function(depart){
    let ici=depart;
    for(let mieux=true; mieux;){
      mieux=false;
      for(let k=0; k<n; k++)for(const x of choix){
        const v=ici.v.slice(); v[k]=x;
        const q=note(v, ici.n);
        if(q<ici.n-1e-6){ ici={v:v, n:q}; mieux=true; }
      }
    }
    if(ici.n<bons[0].n)bons[0]=ici;
  });
  /* DEUX COMPOSANTS À LA FOIS, depuis le meilleur : un par un, on restait à −11,1 dB (−9,3 à ± 2 %) là où trois composants tiennent −13,0 (−10,4),
     mesuré sur une fente à 2,6 GHz. */
  for(let mieux=n>2; mieux;){
    mieux=false;
    for(let a=0; a<n; a++)for(let b=a+1; b<n; b++)for(const x of choix)for(const y of choix){
      const v=bons[0].v.slice(); v[a]=x; v[b]=y;
      const q=note(v, bons[0].n);
      if(q<bons[0].n-1e-6){ bons[0]={v:v, n:q}; mieux=true; }
    }
  }
  const courbe=v=>r.f.map((_, i)=>+dB(Math.max(...tous.flatMap(function(q){ const p=point(i, q); return RECH_ESL.map(e=>passe(p, v, e)[0]); }))).toFixed(3));
  const v=bons[0].v, s11=courbe(v), s11_pire=rechPireS11({f:r.f, s11_db:s11}, f1, f2);
  const elements=P.map((p, k)=>v[k]?{ref:p.ref, type:v[k].type, pos:p.pos, valeur:v[k].valeur, unite:v[k].type==="C"?"pF":"nH"}
                                   :p.pos==="serie"?{ref:p.ref, type:"R", pos:p.pos, valeur:0, unite:"Ω"}:null).filter(Boolean);
  const vides=P.filter((p, k)=>!v[k]&&p.pos==="parallele").map(p=>p.ref);
  return {reseau:{topologie:"aux emplacements de votre carte", elements:elements, vides:vides, s11_pire_db_brut:brut, s11_db:s11,
                  s11_pire_db_zero:rechPireS11({f:r.f, s11_db:courbe(P.map(()=>null))}, f1, f2),      // les 0 Ω seuls montés
                  pertes_db:+(-10*Math.log10(passe(mil, v, 0.3e-9)[1])).toFixed(2)}, s11_db:s11, s11_pire_db:s11_pire};
}
/* « R1 = 2,7 nH, C1 = 4,7 pF, C2 : ne rien monter » ; "" pour un réseau sans repères. */
function rechReseauDit(rs){
  const l=((rs&&rs.elements)||[]).filter(e=>e&&e.ref);
  return l.map(e=>e.ref+" = "+rechNb(e.valeur)+" "+e.unite).concat(((rs&&rs.vides)||[]).map(x=>x+" : ne rien monter")).join(", ");
}
/* Ce que le client monte sur sa carte : le réseau à ses emplacements, ou, sans réseau, le 0 Ω en série et le reste vide. */
function rechMonter(e){
  const f=e&&e.reelle, rs=f&&!f.erreur&&f.resume&&f.resume.reseau, l=e&&e.lieu;
  if(!f||f.erreur)return "";
  return rs?rechReseauDit(rs):!l?"":rechReseauDit({elements:l.places.filter(p=>p.pos==="serie").map(p=>({ref:p.ref, valeur:0, unite:"Ω"})),
    vides:l.places.filter(p=>p.pos!=="serie").map(p=>p.ref)});
}

/* LA COURBE GLISSÉE EN FRÉQUENCE. Une retouche de longueur, comme un écart de fabrication
   (permittivité, gravure), déplace toute la réponse sans guère la déformer : le pire S11 dans la
   bande d'une réponse glissée d'un facteur k (creux à k·f0) se lit donc sur la courbe déjà
   simulée, sans calcul — rechPireS11 aux bornes f1/k et f2/k. null hors de la bande simulée.

   LE RECENTRAGE : le glissement k (± 10 %, pas de 0,25 %) qui donne le meilleur pire S11, et ce
   qu'il gagne. C'est LA BANDE qu'on centre, pas le creux : mesuré à 5,5 GHz, un creux à moins de
   1 % de la cible laissait le bord bas de 5,15–5,85 GHz à −10,0 dB pour −10 demandés, creux à −21. */
function rechRecentre(r, spec){
  const ici=rechPireS11(r, spec.f1, spec.f2);
  if(ici==null)return null;
  let k=1, pire=ici;
  for(let i=-40; i<=40; i++){
    const p=rechPireS11(r, spec.f1/(1+i*0.0025), spec.f2/(1+i*0.0025));
    if(p!=null&&p<pire-1e-9){ pire=p; k=1+i*0.0025; }
  }
  return {k:+k.toFixed(4), gain_db:+(ici-pire).toFixed(2)};
}
/* LA TENUE AUX TOLÉRANCES DE FABRICATION : le pire S11 dans la bande si la réponse glisse de
   ± RECH_TOLERANCE. null si la bande simulée ne couvre pas ce glissement.
   CALÉ UNE FOIS PAR SIMULATION (F inversé à 2,4 GHz, FR-4 de 0,8 mm) : la permittivité à
   + 5 % et − 5 % met le creux à 2319 et 2401 MHz, soit f ∝ εr^−0,35 — ± 2 % couvrent donc
   εr ± 6 % ; et la courbe resimulée à 1,7 % du centre tient −16,1 dB, pour −16,0 lus ici.
   shortcut: un glissement de fréquence seul, lu sur la courbe ; resimuler avec la permittivité
   et les cotes décalées si un client demande une tenue garantie. */
const RECH_TOLERANCE=0.02;
/* En main ou sur le corps (la réponse du client), l'antenne se désaccorde de quelques pour cent : la courbe
   est glissée de ± 5 %. La bande simulée (0,75·f1 – 1,15·f2) le couvre. PRÈS DU MÉTAL, ± 3 % : la plaque est déjà simulée à sa
   distance, et de 3 à 7 mm le creux va de 1902 à 1885 MHz, soit ± 0,5 % : 1 % de plus que la fabrication.
   shortcut: mesuré sur une seule tôle pliée à 1,89 GHz ; à recaler si une antenne sans masse propre est posée près du métal. */
function rechTol(spec){
  const u=typeof rechClient==="function"?rechClient(spec, "usage"):null;
  return !u||u.ou==="table"?RECH_TOLERANCE:/^metal/.test(u.ou)?0.03:0.05;
}
function rechTolerance(r, spec){
  const t=rechTol(spec);
  const bas=rechPireS11(r, spec.f1/(1-t), spec.f2/(1-t));
  const haut=rechPireS11(r, spec.f1/(1+t), spec.f2/(1+t));
  return bas==null||haut==null?null:{pct:100*t, s11_pire_db:+Math.max(bas, haut).toFixed(3)};
}
/* UNE TRÈS PETITE CARTE (moins de 25 mm de côté) A SA MÉTHODE : la fréquence calculée y est relevée de 4 %.
   Mesuré : 2450, 2440 et 2435 MHz pour 2325, 2320 et 2362 simulés (cartes de 20, 21 et 20 mm) ; corrigés, à 1,3 % près.
   À 25 et 43 mm le calcul est juste (−0,7 et +1,0 %) : la correction s'efface entre 21 et 25 mm.
   shortcut: calée sur trois cartes vers 2,4 GHz, sans cause prouvée (HISTORIQUE.md) ; à refaire à chaque carte mesurée. */
const RECH_PETITE_MM=25, RECH_PETITE_PLEINE=21, RECH_PETITE_K=0.04;
function rechPetiteK(carte){
  if(!carte||!(carte.L>0&&carte.W>0))return 1;
  return 1+RECH_PETITE_K*Math.max(0, Math.min(1, (RECH_PETITE_MM-Math.max(carte.L, carte.W))/(RECH_PETITE_MM-RECH_PETITE_PLEINE)));
}
/* → la copie de `r` à ses fréquences corrigées, marquée `correction_f`. */
function rechCorriger(r, k){
  if(!r||!(k>1)||r.correction_f)return r;
  const x=v=>typeof v==="number"?v*k:v, c=Object.assign({}, r, {correction_f:k, f:(r.f||[]).map(x)});
  ["f0", "bp_f1", "bp_f2"].forEach(n=>{ if(n in c)c[n]=x(c[n]); });
  if(r.nf2ff)c.nf2ff=Object.assign({}, r.nf2ff, {f:x(r.nf2ff.f)});
  return c;
}
function rechPetiteDit(q){
  return "Fréquences relevées de "+String(+(100*(q.correction_f-1)).toFixed(1)).replace(".", ",")+" % par rapport au calcul : trois cartes de moins de "+RECH_PETITE_MM+
    " mm ont été mesurées 3 à 5 % au-dessus (exemple : 2,33 GHz calculés, 2,45 mesurés). C'est un réglage d'expérience, sur peu de cartes : mesurez un prototype avant la série. Si la bande manque de peu, allongez la carte de 5 mm dans la profondeur (simulé à 2,4 GHz, même zone : −8,5 dB en 20 × 20 mm, −10,8 dB en 20 × 25)";
}
/* Le client n'a pas de place pour un réseau d'adaptation : l'antenne est jugée nue. */
function rechSansReseau(spec){
  const b=typeof rechClient==="function"?rechClient(spec, "reseau"):null;
  return !!b&&b.place==="non";
}
/* Conforme, mais plus au premier écart de fabrication : le S11 ne tient pas la courbe glissée. */
function rechFragile(f, spec){
  const t=f&&f.resume&&f.resume.tolerance;
  return !!(f&&f.conforme&&t&&t.s11_pire_db>+(spec||RECH.spec).s11_db);
}
/* LE CALCUL HÉSITE SUR LA FRÉQUENCE : chaque finesse de calcul, recentrée, tient l'écart de fabrication, mais aucun réglage ne les met
   toutes d'accord. C'est la mesure qui manque, pas la place : 868 MHz, −9,0 dB à ± 2 % en 60 × 105 mm comme en 60 × 120.
   shortcut: jugé sur l'antenne nue ; celle qui ne tient qu'avec son réseau n'est pas reconnue, à étendre si le cas se présente.
   → l'écart entre les finesses, en %, ou 0. */
function rechHesite(f, spec){
  const r=f&&f.resultat;
  if(!r||!(r.fins||[]).length)return 0;
  const centre=x=>(rechRecentre(x, spec)||{k:1}).k, tient=function(x){
    const k=centre(x), t=rechTolerance(x, Object.assign({}, spec, {f1:spec.f1/k, f2:spec.f2/k}));
    return !!t&&t.s11_pire_db<=+spec.s11_db;
  };
  const l=[Object.assign({}, r, {fins:null})].concat(r.fins), ks=l.map(centre);
  return tient(r)||!l.every(tient)?0:+(100*(Math.max(...ks)-Math.min(...ks))).toFixed(1);
}
/* Ce qui vaut encore une retouche : non conforme, ou conforme sans tenir les tolérances. */
function rechInsuffisant(f){ return !!f&&!!f.resultat&&(!f.conforme||rechFragile(f)); }
/* L'EFFICACITÉ QUI MANQUE, en dB, au-delà de ce qu'un réaccord peut encore changer (RECH_EFF_JEU ; 38 à 41 % mesurés
   pour un même motif retouché de 7 % en fréquence). 0 : tenue, pas demandée ou pas mesurée. */
const RECH_EFF_JEU=0.3, RECH_POIDS_EFF=10;
function rechManqueEff(q, spec){
  return q&&q.rendement>0&&spec.rendement_db!=null?Math.max(0, spec.rendement_db-10*Math.log10(q.rendement)-RECH_EFF_JEU):0;
}
/* Le S11 est tenu, il ne manque que l'efficacité : retoucher la longueur n'y peut rien (cinq retouches et 13 min mesurées
   sans gain). C'est un autre motif qu'il faut, voir rechReleve. */
function rechIrremediable(f){
  const s=f&&!f.conforme&&(f.ecarts||[]).find(e=>e.id==="s11");
  return !!s&&s.ok===true&&rechManqueEff(f.resume, RECH.spec)>0;
}
/* SUR LA CARTE RÉELLE, UN RECENTRAGE QUI PROMET GROS VAUT UN CALCUL, même conforme et solide :
   c'est la carte qui sera fabriquée, et il n'y a qu'un motif à resimuler. Mesuré (carte en L,
   2,4 GHz) : retenu conforme à −13,8 dB, creux 3 % trop haut, 7 dB à gagner en le recentrant. */
const RECH_CONFORT_DB=3;
function rechARecentrer(f){
  const rc=f&&f.resultat&&f.resume&&f.resume.recentre;
  return !!rc&&rc.gain_db>=RECH_CONFORT_DB;
}
/* Une fiche fait MIEUX qu'une autre : par son rang (rechRangFiche), puis par sa note. Entre deux antennes FRAGILES (rang 1), c'est la tenue à
   ± 2 % en fréquence qui leur manque, et qui départage : à 1,6 GHz, −11,4 dB (−6,8 à ± 2 %) passait devant −10,3 (−8,0). Au dB près : en dessous, la note. > 0 : `a` d'abord. */
function rechEcart(a, b){
  const r=rechRangFiche(a), tol=f=>Math.round(f.resume.tolerance.s11_pire_db);
  return r-rechRangFiche(b)||(r===1&&tol(b)-tol(a))||a.note-b.note;
}
function rechMieux(f, avant){ return !!f&&!!f.resultat&&rechEcart(f, avant)>0; }

/* LE CREUX SUIVI. Une antenne et sa carte résonnent souvent à deux fréquences, et le serveur rend
   le creux le plus PROFOND de la bande simulée : l'essai rapide lisait l'un, le calcul complet
   l'autre, et la cote se corrigeait d'après le mauvais (mesuré : 7 finalistes sur 170 lus à
   20 % ou plus à côté, F inversés et MIFA). On suit partout celui qu'on peut amener sur la bande : 1 dB
   perdu pour 4 % d'écart au centre, comme rechJugerCreux, et plus rien à gagner sous −10 dB : au-delà,
   l'antenne est adaptée. Au-dessus de −3 dB, ce n'est pas une résonance. Un bord de bande ne concourt
   que s'il est le plus bas.
   → `r`, ou sa copie relue à ce creux. */
const RECH_CREUX_PROM=0.5, RECH_CREUX_MIN=-3, RECH_CREUX_ASSEZ=-10;      // dB : sous les deux côtés de la courbe ; au moins ; au plus
function rechSuivre(r, spec){
  const f=r&&r.f, s=r&&r.s11_db;
  if(!Array.isArray(f)||!Array.isArray(s)||f.length<3||!(r.f0>0))return r;
  const fc=(spec.f1+spec.f2)/2, n=f.length, note=i=>Math.max(s[i], RECH_CREUX_ASSEZ)+RECH_POIDS_F0/4*Math.abs(f[i]-fc)/fc;
  const profond=s.reduce((m, v, i)=>v<s[m]?i:m, 0);
  let k=profond;
  for(let i=1; i<n-1; i++){
    if(!(s[i]<=RECH_CREUX_MIN&&s[i]<s[i-1]&&s[i]<=s[i+1]))continue;
    let g=s[i], d=s[i];                              // les deux épaules, jusqu'à plus profond que lui
    for(let j=i-1; j>=0&&s[j]>=s[i]; j--)g=Math.max(g, s[j]);
    for(let j=i+1; j<n&&s[j]>=s[i]; j++)d=Math.max(d, s[j]);
    if(Math.min(g, d)-s[i]>=RECH_CREUX_PROM&&note(i)<note(k))k=i;
  }
  if(k===profond)return r;
  const q=Object.assign({}, r, {f0:f[k], s11_min_db:s[k], bp_f1:null, bp_f2:null});
  if(r.z_re&&r.z_im){ q.z0_re=r.z_re[k]; q.z0_im=r.z_im[k]; }
  if(s[k]<-10){
    let a=k, b=k;
    while(a>0&&s[a-1]<-10)a--;
    while(b<n-1&&s[b+1]<-10)b++;
    q.bp_f1=f[a]; q.bp_f2=f[b];
  }
  return q;
}

/* `adapte` (cand.adapte) : le pire S11 est celui derrière le réseau d'adaptation,
   et `reseau` le dit avec le pire S11 brut. f0, s11_min_db et la bande passante
   restent ceux de l'antenne NUE : le réaccord en a besoin. */
function rechResume(r, spec, adapte){
  r=rechSuivre(r, spec);
  const nf=(r&&r.nf2ff)||{}, n=v=>(typeof v==="number"&&isFinite(v))?v:null;
  const q={f0:n(r&&r.f0), s11_min_db:n(r&&r.s11_min_db),
           s11_pire_db:r?rechPireS11(r, spec.f1, spec.f2):null,
           bp_f1:n(r&&r.bp_f1), bp_f2:n(r&&r.bp_f2),
           rendement:n(nf.rendement), dmax_dbi:n(nf.dmax_dbi),
           gain_dbi:n(nf.gain_dbi), gain_realise_dbi:n(nf.gain_realise_dbi)};
  const a=!adapte||!r||rechSansReseau(spec)?null:adapte.places?rechAdapterPlaces(r, spec.f1, spec.f2, adapte, spec.s11_db):rechAdapter(r, spec.f1, spec.f2);
  if(a){
    q.s11_pire_db=a.s11_pire_db; q.reseau=a.reseau;
    if(a.reseau.pertes_db>0){
      if(q.rendement!=null)q.rendement*=Math.pow(10, -a.reseau.pertes_db/10);
      if(q.gain_dbi!=null)q.gain_dbi-=a.reseau.pertes_db;
    }
    const i=nf.f>0?r.f.reduce((m, v, k)=>Math.abs(v-nf.f)<Math.abs(r.f[m]-nf.f)?k:m, 0):-1;
    if(i>=0&&q.gain_dbi!=null)q.gain_realise_dbi=q.gain_dbi+10*Math.log10(Math.max(1e-9, 1-Math.pow(10, a.s11_db[i]/10)));      // derrière le réseau, comme le S11
  }
  if(r){
    const rc=rechRecentre(r, spec), tol=rechTolerance(a?{f:r.f, s11_db:a.s11_db}:r, spec);
    if(r.correction_f)q.correction_f=r.correction_f;
    if(rc)q.recentre=rc;                 // de l'antenne NUE : c'est le cuivre qu'on retouche
    if(tol)q.tolerance=tol;              // de ce qui est jugé : derrière le réseau s'il y en a un
  }
  /* CE QUE LE PORT A VU, pour tout projet : un S11 plat n'est pas « une antenne désaccordée »
     quand l'impédance est celle d'un court-circuit. Même juge que la page (antResonance). */
  const res=r&&typeof antResonance==="function"?antResonance(r):null;
  if(res&&!res.reelle&&q.f0!=null){
    const d=(v, k)=>(+v).toFixed(k).replace(".", ",");
    const z=d(r.z0_re, 1)+(r.z0_im>=0?" + ":" − ")+d(Math.abs(r.z0_im), 1)+"j Ω";
    q.sans_resonance=true;
    q.panne=res.panne;
    const anti=res.anti;
    if(anti){
      q.anti=anti;
      q.alerte="résonance PARALLÈLE à "+d(anti.f/1e6, 0)+" MHz ("+d(anti.r, 0)+" Ω au port) : le S11 n'y plonge pas. Pour un F inversé, le creux d'adaptation est plus haut, vers "+
        d(anti.f*RECH_CREUX_F/1e6, 0)+" MHz (mesuré : 20 à 40 % au-dessus)";
    }else if(res.hors&&(res.hors.parallele||res.hors.serie)&&!res.au_dessus&&!res.panne){
      /* hors bande, sans qu'on sache ici la nature du motif : les deux lectures sont gardées,
         rechHorsBande(cand, q) choisira */
      q.hors=res.hors;
      q.alerte="aucune résonance dans la bande simulée (impédance "+z+") ; résonance estimée hors bande : "+
        [res.hors.parallele?"vers "+d(res.hors.parallele/1e6, 0)+" MHz (parallèle ; creux d'adaptation vers "+d(res.hors.parallele*RECH_CREUX_F/1e6, 0)+" MHz) pour un F inversé":"", res.hors.serie?"vers "+d(res.hors.serie/1e6, 0)+" MHz pour un monopôle ou un brin":""].filter(Boolean).join(", ");
    }else if(res.au_dessus){
      q.hors=res.hors;
      q.f_estimee=res.au_dessus;
      q.alerte="aucune résonance dans la bande simulée : au port, une self qui monte (impédance "+d(r.z0_re, 1)+" + "+d(Math.abs(r.z0_im), 1)+
        "j Ω). Pour un F inversé, c'est une résonance parallèle AU-DESSUS de la bande, estimée vers "+d(res.au_dessus/1e6, 0)+" MHz, et un creux d'adaptation plus haut encore : motif trop court";
    }else
    q.alerte=res.panne==="court"?"PORT EN COURT-CIRCUIT (impédance d'entrée "+z+(res.L_nH!=null?", une self de "+d(res.L_nH, 2)+" nH":"")+
        ") : le port touche la masse, l'antenne n'est pas mesurée — ce résultat ne juge pas le motif"
      :res.panne==="ouvert"?"PORT EN CIRCUIT OUVERT (impédance d'entrée "+z+") : le port ne touche pas l'antenne — ce résultat ne juge pas le motif"
      :"aucune résonance dans la bande simulée (S11 minimum "+d(q.s11_min_db, 2)+" dB"+(res.bord?", au bord de la bande":"")+
        ") : le f₀ affiché n'en est pas une";
  }
  if(r&&r.cuivre_ignore>0){
    q.sans_resonance=true; q.cuivre_ignore=r.cuivre_ignore;
    q.alerte="openEMS a ignoré "+r.cuivre_ignore+" morceau(x) de cuivre (aucune ligne de maillage dedans) : l'antenne n'est pas entière dans ce calcul"+
      (q.alerte?" ; "+q.alerte:"");
  }
  return q;
}

/* → {note, conforme, ecarts}. Plus grande = meilleure.
   RAPIDE  : note = (spec.s11_db − pire S11) − 100·|f0−fc|/fc − 10·(efficacité manquante, rechManqueEff), en dB ;
             `conforme` ne dit que le S11.
   COMPLET : pour chaque critère RENSEIGNÉ, marge normalisée m = marge en dB /
             RECH_ECHELLE ; un critère demandé mais non mesuré vaut m = −1.
             conforme ⇔ tous les m ≥ 0. note = Σ m si conforme (≥ 0), sinon
             Σ min(m, 0) (< 0) : un conforme bat toujours un non conforme, et
             une marge en trop ne rachète pas un critère manqué.
   `adapte` : le S11 jugé est celui derrière le réseau d'adaptation (rechResume) ; un `lieu` : le réseau à ses emplacements. */
function rechNote(resultat, spec, phase, adapte){
  const q=rechResume(resultat, spec, adapte), complet=phase==="complet";
  const rend=q.rendement>0?10*Math.log10(q.rendement):null;
  // sens +1 : l'obtenu doit être ≥ au voulu ; −1 : ≤
  const lignes=[["s11", "S11 sur la bande, pire point (dB)", spec.s11_db, q.s11_pire_db, -1, true],
                ["rendement", "Efficacité (dB)", spec.rendement_db, rend, 1, complet],
                ["directivite", "Directivité maximale (dBi)", spec.dir_max_dbi, q.dmax_dbi, -1, complet],
                ["gain", "Gain réalisé (dBi)", spec.gain_min_dbi, q.gain_realise_dbi, 1, complet]];
  let conforme=true, somme=0, deficit=0;
  const ecarts=lignes.map(function(l){
    const voulu=l[2]==null?null:+l[2], obtenu=l[5]?l[3]:null;
    // `critere` est le libellé que le rapport affiche ; `id` est la clé
    const e={critere:l[1], id:l[0], voulu:voulu, obtenu:obtenu, ok:null, marge_db:null};
    if(voulu==null||!l[5])return e;                    // sans limite, ou pas jugé dans cette phase
    let m=-1;                                          // demandé mais non mesuré
    if(obtenu!=null){
      e.marge_db=l[4]*(obtenu-voulu);
      e.ok=e.marge_db>=0;
      m=e.marge_db/RECH_ECHELLE[l[0]];
    }
    if(!(m>=0))conforme=false;
    somme+=m; deficit+=Math.min(m, 0);
    return e;
  });
  if(q.f0==null||q.s11_pire_db==null)return {note:RECH_NOTE_NULLE, conforme:false, ecarts:ecarts};
  if(!complet){
    const fc=(spec.f1+spec.f2)/2;
    return {note:ecarts[0].marge_db-RECH_POIDS_F0*Math.abs(q.f0-fc)/fc-RECH_POIDS_EFF*rechManqueEff(q, spec), conforme:conforme, ecarts:ecarts};
  }
  return {note:conforme?somme:deficit, conforme:conforme, ecarts:ecarts};
}

/* UN ESSAI RAPIDE RÉACCORDABLE EST JUGÉ SUR CE QU'IL TIENDRAIT DANS LA BANDE UNE FOIS RECENTRÉ (rechPotentiel),
   pas sur son S11 là où il est tombé : la fréquence se corrige (réaccord, puis retouches mesurées), la largeur non.
   PAS SUR LA PROFONDEUR DU CREUX non plus : à 4,4–5 GHz, un IFA creusé à −55 dB ne tenait que −9 dB sur la bande et
   passait premier ; le MIFA creusé à −23, qui en tient −13,5, était 9e et n'était pas simulé avec 5 finalistes.
   note = (spec.s11_db − pire S11 recentré) − 25·|f0−fc|/fc : 1 dB pour 4 % d'écart, un réaccord
   lointain étant une extrapolation. Mesuré à 5,5 GHz : un IFA sur la bande mais à 19 Ω
   (−5,3 dB, sans remède) passait devant un MIFA creusé à −17 dB, 27 % trop haut.
   Seulement si le creux TIENT le S11 demandé : un creux de −3 à −5 dB ne dit rien (mesuré à
   868 MHz : le plus creusé des trois, à 3,35 mm de la masse, rendait 18 % contre 27 %).
   Sans vraie résonance, ou si la zone ne loge pas le réaccord, la note de rechNote reste. */
function rechJugerCreux(x){
  const f=x.rapide, q=f&&f.resume, spec=RECH.spec, fc=(spec.f1+spec.f2)/2;
  if(!q||f.erreur||x.cand.adapte||q.sans_resonance||!(q.s11_min_db<=spec.s11_db)||!(q.f0>0))return;
  let n=null;
  /* court-circuit couché : l'écart de fréquence est celui de l'essai rapide (rechFinalistes), rien à loger */
  try{ n=x.cand.cotes&&x.cand.cotes.cc>0?x.cand:rechAccorder(x.cand, q.f0, fc); }catch(_){}
  if(n)f.note=(+spec.s11_db-(q.potentiel_db!=null?q.potentiel_db:q.s11_min_db))-RECH_POIDS_F0/4*Math.abs(q.f0-fc)/fc-RECH_POIDS_EFF*rechManqueEff(q, spec);
}

/* Les rangs d'une liste de fiches {note, conforme, erreur} (ou null), du
   meilleur au moins bon ; les essais en erreur ou pas encore faits n'y sont pas. */
function rechClasser(fiches, parConformite){
  return fiches.map((x, i)=>i).filter(i=>fiches[i]&&!fiches[i].erreur&&fiches[i].note>RECH_NOTE_NULLE)
    .sort((a, b)=>(parConformite?rechEcart(fiches[b], fiches[a]):fiches[b].note-fiches[a].note)||a-b);
}
/* LE CUIVRE D'ABORD, TANT QU'IL TIENT : 3 = conforme SEULE et tient les tolérances de fabrication (rechFragile),
   2 = les tient derrière un réseau d'adaptation, 1 = conforme mais fragile, seule ou non, 0 = non conforme. Fragile seule passait devant
   solide avec réseau : contre du métal à 1,89 GHz, −6,1 dB à ± 5 % était retenue devant −8,5. La note d'une antenne adaptée est celle d'un réseau IDÉAL (sans pertes, valeurs
   exactes) : mesuré, elle dépassait celle de trois finalistes qui tenaient −12 à −16 dB sans
   aucun composant, et c'est le motif à −7,6 dB brut qui était retenu. */
function rechRangFiche(f){ return !f||!f.conforme?0:rechFragile(f)?1:f.resume&&f.resume.reseau?2:3; }

/* ==========================================================================
   Ce qui se garde
   ========================================================================== */
/* La carte équivalente voyage AVEC l'état (champ `carte` du texte gardé) : la
   reprise après rechargement en a besoin pour poser les essais suivants. */
function rechEtatGarder(){
  const ecrire=function(sansLourd){
    const e=Object.assign({}, RECH.etat, {carte:RECH.carte});
    if(sansLourd)e.finalistes=(e.finalistes||[]).map(x=>Object.assign({}, x, {complet:x.complet&&
      Object.assign({}, x.complet, {resultat:undefined, dessin:undefined})}));
    if(sansLourd&&e.fiche)e.fiche=null;
    if(sansLourd&&e.reelle)e.reelle=Object.assign({}, e.reelle, {resultat:undefined});
    localStorage.setItem(RECH_CLE_ETAT, JSON.stringify(e));
  };
  // le stockage déborde : les notes d'abord, les courbes restent en mémoire
  try{ ecrire(false); }catch(_){ try{ ecrire(true); }catch(_2){} }
}
function rechEtatLire(){
  try{
    const e=JSON.parse(localStorage.getItem(RECH_CLE_ETAT)||"null");
    if(!e||!Array.isArray(e.essais))return null;
    if(e.carte)RECH.carte=e.carte;
    delete e.carte;
    return e;
  }catch(_){ return null; }
}

/* ==========================================================================
   La carte, la confirmation
   ========================================================================== */
/* Ce qui fait qu'une recherche arrêtée est encore LA MÊME : le cahier des charges et la zone. */
function rechSignature(){ return JSON.stringify([RECH.zone, RECH.spec]); }
/* Tout ce que porte `a` se retrouve dans `b`, null et absent confondus, dans n'importe quel ordre : relue du
   stockage, la zone a un `ligne:null` de plus et ses clés rangées autrement, et la comparaison des
   textes refusait de reprendre après un rechargement. */
function rechPareil(a, b){
  if(a==null||b==null)return a==null&&b==null;
  return typeof a!=="object"?a===b:typeof b==="object"&&(!Array.isArray(a)||a.length===b.length)&&Object.keys(a).every(k=>rechPareil(a[k], b[k]));
}
/* La carte du client à l'écran est-elle une autre que celle d'empreinte `id` ? null : on ne sait pas, l'écran montre l'un de nos essais ou rien. */
function rechAutreCarte(id){
  if(!id||CON.actif||typeof V==="undefined"||!V||!V.modele||(V.modele.nets||[]).indexOf(RECH_NET_ANTENNE)>=0)return null;
  try{ return rechEmpreinte(rechCarteCapturer())!==id; }catch(_){ return true; }
}
function rechZoneCle(){ return JSON.stringify([RECH.zone, typeof V!=="undefined"&&V?V.fichier||"":""]); }

/* La carte équivalente. Reprise telle quelle si l'écran montre déjà l'un de
   nos essais et que la zone n'a pas bougé : la recapturer là lirait la zone
   dans le mauvais repère (celui de la carte du client, qui n'est plus à l'écran). */
function rechCarte(){
  if(RECH.carte&&CON.actif&&RECH_C.zoneCle===rechZoneCle())return RECH.carte;
  /* Un essai posé (le chiffrage en pose) renomme le fichier à l'écran : la clé ne correspond plus, et
     recapturer ici faisait oublier la carte importée — « Chiffrer » puis « Lancer » sautait la
     vérification sur la carte réelle. Tant que l'écran montre l'un de nos essais et que la zone n'a pas bougé, on garde. */
  if(RECH.carte&&CON.actif&&RECH_C.nous!=null&&RECH_C.nous===conEtatDessin()&&RECH_C.zoneCle&&
     JSON.stringify(JSON.parse(RECH_C.zoneCle)[0])===JSON.stringify(RECH.zone))return RECH.carte;
  if(typeof rechReelleRevenir==="function")rechReelleRevenir();     // la zone a bougé, un essai est encore affiché
  // le seul moment où la carte importée est encore à l'écran : 45-carte-reelle.js la met de côté
  RECH_C.deReelle=!CON.actif&&typeof V!=="undefined"&&!!(V&&V.modele);
  if(typeof rechReelleCapturer==="function")try{ rechReelleCapturer(); }catch(_){}
  RECH.carte=rechCarteCapturer();
  RECH_C.zoneCle=rechZoneCle();
  return RECH.carte;
}

/* L'écran porte-t-il autre chose que l'un de nos essais ? */
function rechEcranAPerdre(){
  if(CON.actif&&RECH_C.nous!=null&&RECH_C.nous===conEtatDessin())return false;
  return !!(CON.elements.length||(!CON.actif&&typeof V!=="undefined"&&V&&V.modele));
}
function rechConfirmer(quoi){
  return !rechEcranAPerdre()||window.confirm(quoi+" remplace le dessin en cours (une carte importée "+
    "est remplacée par sa carte équivalente : emprise, empilage, contour de sa masse hors de la zone). Continuer ?");
}

/* Pourquoi la vérification sur la carte réelle ne peut pas se faire ; null si elle le peut. */
function rechReelleRaison(){
  if(typeof rechReellePossible!=="function"||typeof rechReellePoser!=="function")
    return "la vérification sur la carte réelle n'est pas installée dans cette page";
  if(RECH_C.deReelle===false)return "pas de carte importée : la recherche est partie d'une carte dessinée";
  if(typeof APPR!=="undefined"&&(APPR.fabrique||APPR.salve))
    return (APPR.salve&&APPR.salve.nom==="test"?"salve de test":"fabrique de données")+" : la carte tirée au hasard n'a rien de plus que sa carte équivalente";
  if(!rechReellePossible())return "la carte importée n'est plus en mémoire (page rechargée depuis le lancement) : "+
    "rouvrez-la et relancez la recherche";
  return null;
}

/* Le projet ouvert suit la recherche (28-projet.js), à chaque changement de phase. */
function rechProjet(){
  if(typeof rechProjetGarder!=="function")return;
  try{ const p=rechProjetGarder(); if(p&&typeof p.catch==="function")p.catch(()=>{}); }catch(_){}
}

function rechPoserEssai(cand, phase){
  rechPoser(RECH.carte, cand, RECH.spec);
  rechReglages(phase);
  RECH_C.nous=conEtatDessin();
}
/* Le dessin de l'essai à l'écran, avec ses primitives de motif : ce que le rapport et le DXF relisent. */
function rechDessinPose(){
  return Object.assign(JSON.parse(conEtatDessin()), {prims:JSON.parse(JSON.stringify((ANT.primitives||[]).filter(o=>o.motif&&!o.client)))});
}

/* ==========================================================================
   Le devis
   ========================================================================== */
/* Le premier candidat de chaque techno est posé et chiffré par le serveur
   (oePreparer().estimation.duree_s), en rapide puis en complet ; le reste est
   une règle de trois. C'est une ESTIMATION, et le texte le dit.
   → {moyR, moyC, lignes} : la durée moyenne d'un essai rapide et d'une
   simulation complète (0 si rien n'a pu être chiffré). */
/* LA PART DU DEVIS QU'UN CALCUL CONSOMME VRAIMENT. Le devis du serveur est un plafond (tous les
   pas de `nmax`) ; l'énergie arrête presque toujours avant — mesuré : 20 à 70 % du devis. Chaque
   calcul fini de la recherche note sa part (durée/devis), gardée sur ce poste par phase ; elle
   monte plus vite qu'elle ne redescend : un plan trop optimiste dépasse le temps maxi. Elle ne monte
   que de moitié : un seul calcul qui n'a pas convergé doublait la durée annoncée de tous les suivants.
   rechPart(phase) la lit (RECH_PART tant que rien n'est mesuré : le haut de ce qui l'a été ailleurs),
   rechPart(phase, r) la met à jour.
   LA CARTE RÉELLE A LA SIENNE (« reelle »). Elle était comptée à tout son devis : mesuré sur dix
   recherches, elle en consomme 18 à 33 %, comme une simulation complète (18 à 39 %) — et c'est
   elle qui faisait dire 19 min pour 7 et ne laissait qu'un finaliste. Tant qu'aucune
   vérification n'a tourné sur ce poste, elle prend la part des simulations complètes. */
const RECH_CLE_PART="antenne.recherche.part", RECH_PART={rapide:0.7, complet:0.4, reelle:0.4};
function rechPart(phase, r){
  let p={};
  try{ p=JSON.parse(localStorage.getItem(RECH_CLE_PART)||"{}")||{}; }catch(_){}
  const lu=x=>p[x]>0&&p[x]<=1?p[x]:0, k=lu(phase)||(phase==="reelle"&&lu("complet"))||RECH_PART[phase];
  if(!(r>0))return k;
  const q=Math.min(1, r);
  p[phase]=+(q>k?(k+q)/2:0.7*k+0.3*q).toFixed(3);
  try{ localStorage.setItem(RECH_CLE_PART, JSON.stringify(p)); }catch(_){}
  return p[phase];
}

/* Le devis de la vérification, sur la VRAIE carte : ses perçages et ses découpes resserrent la maille — mesuré
   sur une 4 couches, 48 min pour 2 annoncées d'après la carte équivalente. 0 : pas de carte réelle, ou refusée. */
async function rechDevisReel(cand){
  if(rechReelleRaison()!==null)return 0;
  try{
    await rechReellePoser({cand:cand});
    rechReglages("complet");
    await rechControler();                         // la maille qu'il resserre fait partie du prix
    return +ANT.modele.estimation.duree_s||0;
  }catch(_){ return 0; }
}
async function rechEstimer(cands){
  const lignes=[], durees={}, devis={cle:rechEffortCle(), carte:RECH.carte, empreinte:rechEmpreinte(RECH.carte), durees:durees};
  for(const techno of [...new Set(cands.map(c=>c.techno))]){
    const groupe=cands.filter(c=>c.techno===techno);
    try{
      rechPoserEssai(groupe[0], "rapide");
      const brutR=(await oePreparer()).estimation.duree_s, r=brutR*rechPart("rapide");
      rechReglages("complet");
      const brut=(await oePreparer()).estimation.duree_s, c=brut*rechPart("complet");
      if(!(r>0)||!(c>0))throw new Error("le serveur n'a pas rendu de durée");
      durees[techno]={rapide:brutR, complet:brut, reelle:await rechDevisReel(groupe[0])||brut};
      lignes.push(techno+" ("+groupe.length+" essai(s)) : ≈ "+rechDuree(r)+" l'essai rapide, ≈ "+
                  rechDuree(c)+" la simulation complète");
    }catch(e){ lignes.push(techno+" : REFUSÉ — "+String(e.message||e).split("\n")[0]); }
  }
  RECH_C.devis=devis;                              // ce que rechEffortSuivre relit sans rien reposer
  return Object.assign(rechMoyennes(cands, durees), {lignes:lignes});
}
/* Les durées moyennes de ces candidats, d'après le devis de chaque techno (celles qu'il a chiffrées). */
function rechMoyennes(cands, durees){
  let rapide=0, nRapide=0, sommeC=0, brutV=0, nC=0;
  for(const techno of new Set(cands.map(c=>c.techno))){
    const d=durees[techno], n=cands.filter(c=>c.techno===techno).length;
    if(!d)continue;
    rapide+=d.rapide*rechPart("rapide")*n; nRapide+=n; sommeC+=d.complet*rechPart("complet"); brutV+=d.reelle; nC++;
  }
  return {moyR:nC?rapide/nRapide:0, moyC:nC?sommeC/nC:0, brutV:nC?brutV/nC:0};
}

/* CE QUE LE BUDGET LAISSE. `n` candidats trouvés, `moyR`/`moyC` les durées
   moyennes (0 : non chiffré), `reelle` : la vérification sur la carte réelle
   aura lieu, comptée comme UNE simulation complète ; un NOMBRE est sa durée, en
   secondes (le devis de la vraie carte, rechDevisReel, corrigé de rechPart("reelle")).
   LES RETOUCHES N'Y SONT PAS : jusqu'à RECH_RETOUCHES par finaliste non conforme, deux sur la carte
   réelle — on ne sait pas d'avance lesquels en auront besoin. Le temps maxi borne le plan,
   pas elles, tant qu'aucun finaliste n'est conforme ; dès qu'un l'est, il les borne aussi (rechTempsReste).
   coût = essais·moyR + finalistes·moyC + réelle. S'il dépasse spec.budget_s :
     1. les ESSAIS descendent, sans passer sous max(3, finalistes) ;
     2. puis les FINALISTES descendent, sans passer sous 1 ;
     3. puis les essais descendent encore, jusqu'à 3 ;
     4. si 3 essais + 1 finaliste dépassent encore, ce minimum est lancé quand
        même, et `depasse` et le texte le disent.
   budget_s = 0 : sans limite, rien n'est réduit. Fonction pure. */
function rechBudget(spec){ return spec.budget_s==null?RECH_BUDGET_S:Math.max(0, +spec.budget_s||0); }
function rechPlan(spec, n, moyR, moyC, reelle){
  const budget=rechBudget(spec);
  const dem={essais:Math.max(0, spec.essais|0), finalistes:Math.max(1, spec.finalistes|0)};
  const chiffre=moyR>0&&moyC>0, vr=reelle&&chiffre?(reelle>1?reelle:moyC):0, min=Math.min(RECH_MIN_ESSAIS, n);
  const cout=(a, b)=>a*moyR+b*moyC+vr, tient=(reste, un)=>Math.floor(reste/un+1e-9);
  const n0=n, f0=Math.min(dem.finalistes, n);
  let nf=f0;
  if(budget>0&&chiffre&&cout(n, nf)>budget){
    n=Math.min(n, Math.max(min, nf, tient(budget-nf*moyC-vr, moyR)));
    if(cout(n, nf)>budget)nf=Math.min(nf, Math.max(1, tient(budget-n*moyR-vr, moyC)));
    if(cout(n, nf)>budget)n=Math.min(n, Math.max(min, nf, tient(budget-nf*moyC-vr, moyR)));
  }
  const p={essais:n, finalistes:nf, demandes:dem, reduit:n<n0||nf<f0, depasse:budget>0&&chiffre&&cout(n, nf)>budget,
           budget_s:budget, rapide_s:n*moyR, complet_s:nf*moyC, reelle_s:vr, total_s:chiffre?cout(n, nf):0};
  const dit=(a, b)=>a+" essai(s) rapide(s), "+b+" finaliste(s) en complet"+(reelle?", 1 vérification sur la carte réelle":"");
  const duree=chiffre?" — ≈ "+rechDuree(p.total_s):"";
  p.texte=(!budget?"Sans limite de temps : "+dit(n, nf)+duree+".":
    !chiffre?"Temps maxi de "+rechDuree(budget)+" NON appliqué (le serveur n'a chiffré aucun candidat) : "+dit(n, nf)+".":
    p.depasse?"ATTENTION : même le minimum ("+dit(n, nf)+") prend ≈ "+rechDuree(p.total_s)+", plus que le temps maxi de "+
      rechDuree(budget)+" ; il est lancé quand même.":
    p.reduit?"Temps maxi de "+rechDuree(budget)+" : le plan demandé ("+dit(n0, f0)+") prendrait ≈ "+rechDuree(cout(n0, f0))+
      " ; il est réduit à "+dit(n, nf)+duree+".":
    "Le temps maxi de "+rechDuree(budget)+" suffit : "+dit(n, nf)+duree+".")+
    (n0<dem.essais?" La zone ne donne que "+n0+" candidat(s) sur les "+dem.essais+" demandés : au-delà de "+n0+" essais, le temps ne change plus.":"")+
    (chiffre?" Un finaliste qui manque le cahier des charges est retouché : jusqu'à "+RECH_RETOUCHES+" simulations complètes de plus chacun, hors de ce temps tant qu'aucun n'est conforme ; s'il ne lui manque que l'efficacité, une autre antenne est essayée à la place.":"")+
    (chiffre&&reelle?" L'antenne retenue est ensuite refaite deux fois en maille plus fine : 2 à 5 min de plus le plus souvent, hors de ce temps.":"");
  return p;
}

/* ESSAIS, FINALISTES ET TEMPS SE SUIVENT. Changer les essais ou les finalistes donne le temps qu'il
   faut ; changer le temps donne les essais (et, s'il le faut, moins de finalistes) qui y tiennent.
   Temps à 0 : sans limite, il le reste. Le devis de chaque techno est gardé : la suite n'est qu'un calcul. */
const RECH_EFFORT_ESSAIS=100;                      // au plus, quand c'est le temps qui les donne
function rechEffortCle(){
  return JSON.stringify([RECH.zone, Object.assign({}, RECH.spec, {essais:0, finalistes:0, budget_s:0})]);
}
/* Le devis de cette carte et de ce cahier des charges, ou null. Il n'est chiffré d'office qu'en mode
   client, sur la carte importée et sans résultat affiché : le chiffrage pose des essais à l'écran. */
async function rechEffortDevis(){
  const carte=!CON.actif&&typeof V!=="undefined"&&!!(V&&V.modele)&&(V.modele.nets||[]).indexOf(RECH_NET_ANTENNE)<0;
  const essai=CON.actif?RECH_C.nous!=null&&RECH_C.nous===conEtatDessin():!carte;
  const d=RECH_C.devis;
  if(d&&d.cle===rechEffortCle()&&(carte?d.empreinte===rechEmpreinte(rechCarteCapturer()):essai))return d;
  if(!carte||ANT.resultat||typeof cliActif!=="function"||!cliActif())return null;
  try{ await rechEstimer(rechCandidats(rechCarte(), Object.assign({}, RECH.spec, {essais:Math.max(20, RECH.spec.essais)}))); }
  finally{ rechReelleRevenir(); }
  return RECH_C.devis;
}
/* `cle` : le champ changé ; absent, à l'ouverture de l'étape : les réglages ne bougent que s'ils ne vont pas
   ensemble, d'après le dernier changé. → le texte du plan, null si une saisie plus récente a pris le relais. */
function rechEffortSuivre(cle){
  const n=RECH_C.nEffort=(RECH_C.nEffort||0)+1;
  return RECH_C.temps=(RECH_C.temps||Promise.resolve()).then(()=>n===RECH_C.nEffort?rechEffortCalculer(cle, n):null)
    .catch(e=>"Temps non calculé — "+String(e&&e.message||e).split("\n")[0]);
}
async function rechEffortCalculer(cle, n){
  const s=RECH.spec, ouverture=!cle;
  if(RECH_C.enCours)return "";
  if(ouverture)cle=RECH_C.menant||"essais"; else RECH_C.menant=cle;
  // les finalistes voulus, retrouvés quand le temps ou les essais remontent
  if(!RECH_C.finalistes||RECH_C.finalistes.pose!==s.finalistes)RECH_C.finalistes={voulus:s.finalistes};
  const voulus=RECH_C.finalistes.voulus;
  if(cle==="essais"&&s.essais>=1)RECH_C.finalistes.pose=s.finalistes=Math.min(voulus, s.essais);
  if(rechSpecErreurs().length)return "";
  const d=await rechEffortDevis();
  if(n!==RECH_C.nEffort)return null;
  if(d&&!Object.keys(d.durees).length){ const r=rechCandidats(d.carte, s).raison; if(r)return r; }
  if(!d||!Object.keys(d.durees).length)return ouverture?"":"Cliquez sur « Chiffrer » : le temps, les essais et les finalistes se suivront ensuite.";
  const plan=spec=>{
    const c=rechCandidats(d.carte, spec), m=rechMoyennes(c, d.durees);
    return Object.assign(rechPlan(spec, c.length, m.moyR, m.moyC, rechReelleRaison()===null&&(m.brutV*rechPart("reelle")||true)), {avis:[c.avis, c.raison].filter(Boolean).join(" ")});
  };
  // le détail : un essai rapide dure des secondes, le total en minutes bouge à peine quand on en ajoute
  const dire=p=>p.texte+" Détail : essais rapides ≈ "+rechDuree(p.rapide_s)+", finalistes ≈ "+rechDuree(p.complet_s)+
    (p.reelle_s?", carte réelle ≈ "+rechDuree(p.reelle_s):"")+"."+(p.avis?" "+p.avis:"");
  const p0=plan(s);
  if(!(s.budget_s>0)||(ouverture&&!p0.reduit&&!p0.depasse))return dire(p0);
  if(cle==="budget_min"){
    // les finalistes qui tiennent, puis les essais qui remplissent le temps restant ; le dernier tour
    // revérifie : moins d'essais, c'est un autre mélange de technos, donc une autre durée moyenne
    let p={finalistes:voulus};
    for(const max of [RECH_EFFORT_ESSAIS, RECH_EFFORT_ESSAIS, 0])
      p=plan(Object.assign({}, s, {essais:max||p.essais, finalistes:p.finalistes}));
    if(p.essais>0){ s.essais=p.essais; RECH_C.finalistes.pose=s.finalistes=p.finalistes; }
  }else{
    const p=plan(Object.assign({}, s, {budget_s:0}));
    if(p.total_s>0)s.budget_s=Math.ceil(p.total_s/60)*60;
  }
  return dire(plan(s));
}

/* Le devis : le chiffrage et le plan qu'une recherche lancée maintenant suivrait. */
async function rechChiffrer(){
  const rien=t=>({rapide_s:0, complet_s:0, reelle_s:0, total_s:0, texte:t, plan:null});
  if(RECH_C.temps)await RECH_C.temps;
  if(RECH_C.enCours)return rien("Une recherche est en cours.");
  const err=typeof rechSpecErreurs==="function"?rechSpecErreurs():[];
  if(err.length)return rien("Cahier des charges incomplet : "+err.join(" ; "));
  if(!rechConfirmer("Le chiffrage pose des candidats : il"))return rien("Chiffrage annulé.");
  const spec=RECH.spec;
  let cands;
  try{ cands=rechCandidats(rechCarte(), spec); }
  catch(e){ return rien("REFUSÉ — "+String(e.message||e).split("\n")[0]); }
  let est;
  try{ est=await rechEstimer(cands); }
  finally{ if(typeof rechReelleRevenir==="function")rechReelleRevenir(); }
  if(!est.moyC)return rien(est.lignes.concat(cands.raison||"Aucune technologie n'a pu être chiffrée.").join("\n"));
  const plan=rechPlan(spec, cands.length, est.moyR, est.moyC, rechReelleRaison()===null&&(est.brutV*rechPart("reelle")||true));
  return {rapide_s:plan.rapide_s, complet_s:plan.complet_s, reelle_s:plan.reelle_s, total_s:plan.total_s, plan:plan,
          texte:est.lignes.concat(cands.avis||[], cands.raison||[], plan.texte, "Une estimation, extrapolée du premier candidat de chaque "+
                                  "technologie, corrigée de la part que ces calculs consomment d'ordinaire.").join("\n")};
}

function rechDuree(s){
  if(!(s>0))return "?";
  if(s<90)return Math.round(s)+" s";
  const h=Math.floor(s/3600), m=Math.round((s%3600)/60);
  return h?h+" h "+String(m).padStart(2, "0"):m+" min";
}

/* ==========================================================================
   Le lancement, la boucle, l'arrêt
   ========================================================================== */
function rechInachevee(){
  const e=RECH.etat;
  if(!e||e.phase==="fini"||!RECH.carte||!e.signature)return false;
  const la=JSON.parse(e.signature), ici=[RECH.zone, RECH.spec];
  if(!rechPareil(la, ici)||!rechPareil(ici, la))return false;
  /* La carte du client est revenue à l'écran (rechReelleRevenir, ou rouverte après un rechargement) et son
     empilage ou son boîtier a changé depuis : la recherche arrêtée portait sur une autre carte. */
  return !rechAutreCarte(RECH_C.revenue||e.carte_id);
}

/* Lance une recherche neuve, ou REPREND celle qui a été arrêtée ou coupée si
   le cahier des charges et la zone n'ont pas changé. `neuve` force la première.
   Un refus (cahier des charges, zone, aucun candidat) est une Error : le
   panneau l'affiche. */
async function rechLancer(neuve){
  if(RECH_C.temps)await RECH_C.temps;              // un chiffrage d'office pose ses essais : pas deux à la fois
  if(RECH_C.enCours)return;
  if(!neuve&&rechInachevee()){
    if(RECH.etat.phase==="arrete"){ RECH.etat.phase=RECH.etat.reprise||"rapide"; RECH.etat.reprise=null; }
    // la page a été rechargée puis la même carte rouverte : remise de côté, sans quoi la vérification réelle serait sautée
    if(rechAutreCarte(RECH.etat.carte_id)===false&&typeof rechReelleCapturer==="function")try{ if(rechReelleCapturer())RECH_C.deReelle=true; }catch(_){}
    return rechDerouler();
  }
  const err=typeof rechSpecErreurs==="function"?rechSpecErreurs():[];
  if(err.length)throw new Error("Cahier des charges incomplet : "+err.join(" ; "));
  if(!rechConfirmer("La recherche"))return;
  const spec=RECH.spec, carte=rechCarte();
  /* le modèle appris (50-apprentissage.js) est réentraîné sur le journal du moment ; sans lui, rien ne change */
  if(typeof apprCharger==="function")try{ await apprCharger(); }catch(_){}
  let cands=rechCandidats(carte, spec), plan;
  if(!cands.length)throw new Error(cands.raison||"Aucun candidat ne tient dans la zone.");
  // le budget : chiffrer d'abord (sans limite de temps, rien à chiffrer), réduire ensuite
  RECH_C.enCours=true; RECH_C.stop=false;
  try{
    const est=rechBudget(spec)?await rechEstimer(cands):{moyR:0, moyC:0};
    plan=rechPlan(spec, cands.length, est.moyR, est.moyC, rechReelleRaison()===null&&(est.brutV*rechPart("reelle")||true));
    if(plan.essais<cands.length){
      // redemandés à 41-candidats.js plutôt que tronqués : la répartition par techno est la sienne
      const moins=rechCandidats(carte, Object.assign({}, spec, {essais:plan.essais}));
      cands=moins.length?moins:cands.slice(0, plan.essais);
    }
  }finally{ RECH_C.enCours=false; }
  if(RECH_C.stop)return;                           // « Arrêter » pendant le chiffrage
  /* La fabrique de données remplace un jeu type sur deux par une variante au hasard : des formes
     toujours les mêmes n'apprendraient rien de l'effet d'une cote (54-bayes.js). */
  if(typeof APPR!=="undefined"&&APPR.fabrique&&APPR.fabrique.alea)cands=apprVarier(cands, carte, spec, APPR.fabrique.alea);
  RECH.etat={debut:new Date().toISOString(), fin:null, phase:"rapide", k:0, tache:null, fiche:null,
             reprise:null, signature:rechSignature(), carte_id:rechEmpreinte(carte), plan:plan, reelle:null, reelle_raison:null,
             essais:cands.map(c=>({cand:c, rapide:null})), finalistes:[], meilleur:-1};
  rechEtatGarder(); rechProjet();
  const ligneCarte={type:"carte", v:typeof APPR_MAILLE==="number"?APPR_MAILLE:1, date:RECH.etat.debut, id:RECH.etat.carte_id, carte:carte,
                    cuivre:typeof apprCuivre==="function"?apprCuivre(carte):null};
  if(typeof APPR!=="undefined"&&APPR.salve)ligneCarte.salve=Object.assign({}, APPR.salve);
  rechJournalEcrire([ligneCarte]);
  return rechDerouler();
}

/* UN GRAND RÉACCORD SE REVÉRIFIE AVANT LA SIMULATION COMPLÈTE : la loi « longueur × k » ne vaut que de près.
   Mesuré sur 489 finalistes de la fabrique du 27/12/2026 : à plus de 15 % de sa visée une fois sur cinq
   réaccordé de 15 à 30 %, une sur quinze de 5 à 15 %, une sur vingt-cinq de moins de 5 %. Un second essai rapide
   (quelques secondes) mesure l'antenne réaccordée, et la réaccorde depuis là. `revoir` : ce qui
   reste à faire, gardé avec l'état. Un seul : la retouche mesurée prend la suite. */
const RECH_REVOIR=0.1;
function rechRevu(x, fiche){
  const q=fiche.resume, vise=x.cand.vise||(RECH.spec.f1+RECH.spec.f2)/2;
  delete x.revoir;
  if(fiche.erreur||!q||q.sans_resonance||!(q.f0>0))return;      // rien lu : le premier réaccord reste
  const n=rechAccorder(x.cand, q.f0, vise);
  if(n){ n.id=x.cand.id; x.cand=n; }
}
/* L'essai `x`, réaccordé sur la bande : ce qui part en simulation complète. */
function rechReaccorde(x){
  const spec=RECH.spec, fc=(spec.f1+spec.f2)/2;
  let cand=null;
  const q=x.rapide.resume;
  /* Un méandre à court-circuit couché ne se réaccorde pas sur l'essai rapide : sa maille lit ces pistes
     fines 14 à 15 % trop haut (réaccordés sur lui pour 2440 et 867 MHz, ils ont donné 2106 et 739). Sa longueur de départ est
     calée sur des simulations complètes (conMifaLoi), et la retouche mesurée prend la suite. */
  if(x.cand.cotes&&x.cand.cotes.cc>0)return {cand:x.cand, rapide:x.rapide, complet:null};
  /* Le réaccord d'après l'essai rapide, vers une visée. Sans résonance, f0 n'est qu'un bord de
     bande : on allonge d'après le creux estimé hors bande (rechHorsBande) ; si la zone ne le
     loge pas, des trois quarts, de la moitié, du quart de l'écart — mieux que de ne rien faire. */
  const accorder=function(vise){
    if(!q.sans_resonance)return rechAccorder(x.cand, q.f0, vise);
    const fh=rechHorsBande(x.cand, q);
    if(fh)for(const part of [1, 0.75, 0.5, 0.25]){ const c=rechAccorder(x.cand, vise+(fh-vise)*part, vise); if(c)return c; }
    return null;
  };
  try{
    /* LE MODÈLE APPRIS D'ABORD, s'il a fait ses preuves pour ce motif (apprAccorder, null sinon) :
       il corrige la visée du biais qu'il a appris de l'essai rapide. */
    if(typeof apprAccorder==="function")cand=apprAccorder(x.cand, RECH.carte, spec, accorder);
    if(!cand)cand=accorder(fc);
  }catch(_){}
  const loin=cand&&(q.sans_resonance||Math.abs(Math.log((cand.vise||fc)/q.f0))>RECH_REVOIR);
  return Object.assign({cand:cand||x.cand, rapide:x.rapide, complet:null}, loin?{revoir:true}:{});
}
/* LA RELÈVE : tous les finalistes sont simulés, aucun n'est conforme, et l'un tient le S11 sans l'efficacité. On ajoute le
   meilleur essai dont le rapide TIENT l'efficacité, à la place des retouches qu'on ne fait plus. RECH_RELEVES en tout. */
const RECH_RELEVES=2;
function rechReleve(){
  const e=RECH.etat, base=c=>String(c.id).replace(/[a-z]+$/, "");
  if((e.releves||0)>=RECH_RELEVES||e.finalistes.some(x=>x.complet&&x.complet.conforme)||!e.finalistes.some(x=>rechIrremediable(x.complet)))return false;
  const pris=e.finalistes.map(x=>base(x.cand));
  const i=rechClasser(e.essais.map(x=>x.rapide)).find(function(n){
    const x=e.essais[n], q=x.rapide.resume;
    return !pris.includes(base(x.cand))&&q&&q.rendement>0&&rechManqueEff(q, RECH.spec)===0;
  });
  if(i==null)return false;
  e.releves=(e.releves||0)+1;
  e.finalistes.push(rechReaccorde(e.essais[i]));
  return true;
}
/* Les finalistes : les `plan.finalistes` meilleurs essais rapides, chacun
   réaccordé une fois. Un réaccord refusé (null : il sortirait de la zone)
   garde le candidat tel quel. */
function rechFinalistes(){
  const e=RECH.etat, spec=RECH.spec;
  e.phase="accord";
  const combien=Math.max(1, (e.plan?e.plan.finalistes:spec.finalistes)|0), reaccorde=i=>rechReaccorde(e.essais[i]);
  const rangs=rechClasser(e.essais.map(x=>x.rapide));
  /* LE MODÈLE DE LA COURBE, s'il a fait ses preuves : les finalistes sont ceux dont la simulation
     complète PROMET le meilleur pire S11 (polPrevoir), et non ceux dont l'essai rapide plaît. Un
     motif sans modèle actif concourt avec le potentiel de son essai rapide, dans la même unité. */
  const prevoir=typeof polPrevoir==="function"&&!(typeof APPR!=="undefined"&&APPR.fabrique);
  const tous=prevoir?rangs.map(reaccorde):rangs.slice(0, combien).map(reaccorde);
  const vus=prevoir?tous.map(f=>polPrevoir(RECH.carte, f.cand, f.rapide.resume, spec)):[];
  if(vus.some(v=>v!=null)){
    const cle=tous.map((f, i)=>vus[i]!=null?vus[i]:f.rapide.resume.potentiel_db!=null?f.rapide.resume.potentiel_db:0);
    tous.forEach((x, i)=>{ cle[i]+=RECH_POIDS_EFF*rechManqueEff(x.rapide.resume, spec); });
    e.finalistes=tous.map((_, i)=>i).sort((a, b)=>cle[a]-cle[b]||a-b).slice(0, combien).map(function(i){
      const f=tous[i];
      if(vus[i]!=null)f.cand=Object.assign({}, f.cand, {prevu_db:+vus[i].toFixed(1), note:(f.cand.note||"")+" — "+rechNb(vus[i]).replace("-", "−")+" dB prévus au pire de la bande par le modèle appris"});
      return f;
    });
  }else e.finalistes=tous.slice(0, combien);
  e.k=0;
  e.phase="complet";
}

/* LA RETOUCHE D'UN FINALISTE D'APRÈS SA SIMULATION COMPLÈTE — mesurée, plus estimée : la
   longueur, quand le creux mesuré du S11 (sinon le creux estimé du motif, rechHorsBande) est à
   plus de 1 % de la cible. L'ancienne loi en d² de l'écart d'alimentation visait la résonance
   parallèle, où un F inversé ne s'adapte pas (mesuré) : elle n'est pas revenue. Quand le creux
   est MESURÉ, la retouche porte sur deux cotes, à leurs sensibilités mesurées (plus bas). */
/* Les motifs dont le port voit une résonance PARALLÈLE (pied de court-circuit) : pour eux seuls
   une self qui monte veut dire « trop court ». Un monopôle trop LONG montre la même self. */
function rechParallele(cand){ return !!cand&&(cand.motif==="ifa"||cand.motif==="mifa"); }
/* MESURÉ sur openEMS : un F inversé s'adapte à 50 Ω au creux du S11, AU-DESSUS de sa résonance
   parallèle (≈ 1 kΩ, S11 plat) : 1,22 à 1,41 fois pour 8 MIFA, plus de 1,65 pour l'IFA droit.
   C'est le creux qu'on amène sur la cible ; ce facteur n'est qu'un premier pas prudent, la
   retouche suivante mesure le creux sur une bande élargie. */
const RECH_CREUX_F=1.32;
/* Le creux estimé hors bande qui vaut pour CE motif : lecture parallèle × RECH_CREUX_F pour un
   F inversé, série pour un monopôle, un brin ou une hélice ; aucune pour les autres. */
function rechHorsBande(cand, q){
  const h=(q&&q.hors)||{};
  if(rechParallele(cand)){ const fp=(q.anti&&q.anti.f)||h.parallele||q.f_estimee; return fp?fp*RECH_CREUX_F:null; }
  return cand&&["monopole", "brin", "helice"].includes(cand.motif)?h.serie||null:null;
}

/* LA RETOUCHE PAR SENSIBILITÉS MESURÉES — pour tout motif, sans loi écrite par motif.
   Deux cibles : la fréquence du creux (la bande centrée, rechRecentre) et la résistance qu'il
   présente (RECH_Z0). Deux réglages : la LONGUEUR (la cote du réaccord, cand.accord) et la COTE
   D'ADAPTATION du motif (RECH_ADAPT). Chaque simulation complète d'un finaliste laisse un POINT
   {p, m, re} : p = [ln échelle de longueur, ln échelle de la cote d'adaptation] depuis son
   entrée en phase complète (cand.pas), m = [ln f du creux, ln R au creux], re = 1 sur la carte
   réelle. Les écarts entre points d'une même carte donnent, par moindres carrés, la matrice
   2 × 2 des sensibilités ; le pas qui annule les deux écarts s'en déduit, borné
   (RECH_PAS_MAX), et la simulation qui suit le juge — gardé seulement s'il fait mieux.
   Ce qui remplace la loi du F inversé droit (f ∝ bras^−0,67 · écart^0,32, R ∝ 1/bras) : mesurée
   sur UNE géométrie, elle n'a rien apporté ailleurs, et extrapolait à basse résistance.
   Les sensibilités mesurées sur la carte équivalente servent encore sur la carte réelle : la
   carte déplace la résonance, pas la façon dont le motif répond à ses cotes.

   LA COTE D'ADAPTATION, par motif. F inversé droit : l'écart d'alimentation (mesuré : × 2 →
   creux × 1,245, résistance inchangée — c'est le bras qui la règle). F à méandres : la hauteur,
   son écart ne réglant rien (mesuré : × 2 → +3 %, 90 → 94 Ω). Fente : la place du port.
   Un motif absent d'ici n'a que sa longueur. Rien n'est supposé de
   l'effet de cette cote : il est mesuré par un essai (× RECH_SONDE) avant de servir.
   shortcut: une cote d'adaptation par motif, et deux cibles — la largeur de bande n'en est pas
   une ; en déclarer une seconde si un motif tient fréquence et résistance sans tenir sa bande. */
const RECH_ADAPT={ifa:"d", mifa:"ha", fente:"kp", pifa:"ds", brin:"rec", helice:"rec"};
const RECH_ADAPT_NOMS={cc:"court-circuit couché", d:"écart d'alimentation", ha:"hauteur", kp:"place du port", ds:"place de l'alimentation", rec:"avance du pied"};
/* LE PAS EST BORNÉ À × 1,6 SUR CHAQUE COTE : au-delà, les sensibilités ne valent plus. Simulé
   (F inversé, 2,4 GHz, 36 Ω) : un pas à écart × 0,56 a bien remonté la résistance à 46 Ω, mais
   déplacé le creux de 3,4 % que le calcul n'annonçait pas. */
const RECH_Z0=50, RECH_SONDE=1.3, RECH_PAS_MAX=[Math.log(1.6), Math.log(1.6)];
const RECH_RECENTRE_DB=0.3;       // le gain attendu en dessous duquel recentrer la bande ne vaut pas un calcul
const RECH_RETOUCHES=4;           // par finaliste, sur la carte équivalente : longueur, essai de sensibilité, deux pas calculés
/* Ce réglage a-t-il déjà été simulé sur cette carte ? On ne recalcule pas ce qu'on a mesuré. */
function rechDejaVu(points, pas, reelle){
  return !!pas&&(points||[]).some(x=>x.re===(reelle?1:0)&&Math.abs(x.p[0]-pas[0])<2e-3&&Math.abs(x.p[1]-pas[1])<2e-3);
}

/* Le point de mesure d'un candidat simulé ; null sans creux mesuré. */
function rechPoint(cand, q, reelle){
  const R=q&&q.diag&&q.diag.z_re;
  if(!q||q.sans_resonance||!(q.f0>0)||!(R>0))return null;
  return {p:(cand.pas||[0, 0]).slice(), m:[Math.log(q.f0), Math.log(R)], re:reelle?1:0};
}

/* Les sensibilités autour du réglage `pas` : {a, b}, chacune [d ln f, d ln R] par unité de ln
   de la longueur (a) ou de la cote d'adaptation (b) ; null pour ce qui n'a pas été exploré.
   Moindres carrés sur les écarts à un point de référence, carte par carte (la carte réelle
   décale tout : ses points ne se comparent qu'entre eux). */
function rechSensibilite(points, pas){
  let Saa=0, Sab=0, Sbb=0, Tfa=0, Tfb=0, TRa=0, TRb=0;
  [0, 1].forEach(function(re){
    const g=(points||[]).filter(x=>x.re===re);
    if(g.length<2)return;
    const d2=x=>Math.pow(x.p[0]-pas[0], 2)+Math.pow(x.p[1]-pas[1], 2);
    const ref=g.reduce((m, x)=>d2(x)<d2(m)?x:m);
    g.forEach(function(x){
      if(x===ref)return;
      const da=x.p[0]-ref.p[0], db=x.p[1]-ref.p[1], df=x.m[0]-ref.m[0], dR=x.m[1]-ref.m[1];
      Saa+=da*da; Sab+=da*db; Sbb+=db*db; Tfa+=df*da; Tfb+=df*db; TRa+=dR*da; TRb+=dR*db;
    });
  });
  const det=Saa*Sbb-Sab*Sab, e=1e-6;
  if(Saa>e&&Sbb>e&&det>0.05*Saa*Sbb)
    return {a:[(Tfa*Sbb-Tfb*Sab)/det, (TRa*Sbb-TRb*Sab)/det], b:[(Tfb*Saa-Tfa*Sab)/det, (TRb*Saa-TRa*Sab)/det]};
  if(Saa>e&&Sbb<=e)return {a:[Tfa/Saa, TRa/Saa], b:null};
  if(Sbb>e&&Saa<=e)return {a:null, b:[Tfb/Sbb, TRb/Sbb]};
  return {a:null, b:null};
}

/* Le candidat `cand`, longueur × e^da (par le réaccord du motif, qui vérifie la zone) et cote
   d'adaptation `c2` × e^db ; null si la zone ne le loge pas. */
function rechVarier(cand, da, db, c2, carte, spec){
  let n=cand;
  if(db){
    n=rechClone(cand);
    n.cotes[c2]=+(cand.cotes[c2]*Math.exp(db)).toFixed(3);
    if(cand.motif==="ifa"&&n.cotes.d<(n.cotes.wb||0))return null;      // un écart plus étroit que la piste n'est plus un écart
  }
  try{ return rechAccorder(n, Math.exp(da), 1, carte, spec)||null; }catch(_){ return null; }
}

/* `points` : ceux du finaliste (rechPoint) ; `reste` : les retouches encore permises APRÈS
   celle-ci — un essai de sensibilité n'est lancé que s'il en reste une pour s'en servir.
   → le candidat retouché (`retouche` dit ce qui a changé, `pas` son réglage, `sonde` qu'il
   est un essai de sensibilité, qui n'a pas à faire mieux), ou null : rien à retoucher. */
function rechRetoucher(cand, q, carte, spec, points, reste){
  spec=spec||RECH.spec; carte=carte||RECH.carte;
  const fc=(spec.f1+spec.f2)/2, nb=v=>String(+(+v).toFixed(2)).replace(".", ","), pas=cand.pas||[0, 0];
  const fini=function(parts, da, db, c2, dit, sonde){
    for(const part of parts){
      const n=rechVarier(cand, da*part, db*part, c2, carte, spec);
      if(!n)continue;
      n.id=cand.id+"s"; n.pas=[pas[0]+da*part, pas[1]+db*part];
      if(sonde)n.sonde=true; else delete n.sonde;
      n.retouche=[da?"longueur × "+nb(Math.exp(da*part)):"", db?RECH_ADAPT_NOMS[c2]+" × "+nb(Math.exp(db*part)):""].filter(Boolean).join(" et ")+dit;
      return n;
    }
    return null;
  };
  /* AUCUN CREUX MESURÉ : le creux estimé du motif (rechHorsBande), la longueur seule. */
  if(q.sans_resonance||!(q.f0>0)){
    const fm=rechHorsBande(cand, q);
    return fm>0&&Math.abs(fm/fc-1)>0.01?fini([1, 0.75, 0.5, 0.25], Math.log(fm/fc), 0, null, " (résonance estimée à "+nb(fm/1e6)+" MHz)"):null;
  }
  /* LES DEUX ÉCARTS, en ln. Creux hors de la bande : on l'amène au centre. Dedans : on glisse
     de ce que le recentrage de la bande demande, s'il gagne quelque chose. */
  const R=q.diag&&q.diag.z_re, dans=q.f0>=spec.f1&&q.f0<=spec.f2, rc=q.recentre;
  const ef=Math.log(!dans?fc/q.f0:rc&&rc.gain_db>=RECH_RECENTRE_DB?rc.k:1), eR=R>0?Math.log(RECH_Z0/R):0;
  const fOff=Math.abs(ef)>(dans?1e-9:0.01), ROff=Math.abs(eR)>0.15;
  if(!fOff&&!ROff)return null;
  const c2=cand.cotes&&["cc", RECH_ADAPT[cand.motif]].find(k=>cand.cotes[k]>0)||null;   // cc : le court-circuit couché règle la résistance
  const J=rechSensibilite(points, pas);
  /* une longueur dont la mesure sort de f ∝ L^−0,2…−2 ne dit rien de sûr : le premier pas, f ∝ 1/L */
  /* … sauf un méandre serré : sa longueur visée (kd) ne joue que sur les dents, une petite part du tout.
     Mesuré à 868 MHz : 4 % de kd, 10 % de fréquence (−2,6) ; refusée, la mesure faisait rejouer le même pas. */
  const ja=J.a&&J.a[0]<-0.2&&J.a[0]>(cand.cotes&&cand.cotes.cc>0?-4:-2)?J.a:null;
  /* une cote d'adaptation essayée sans effet est SOURDE, le motif n'a que sa longueur : sous
     f ou R ∝ cote^0,1 il faudrait la décupler pour 25 % (mesuré, l'écart d'un F à méandres :
     f ∝ d^0,04, R ∝ d^0,06) */
  const jb=c2&&J.b&&(Math.abs(J.b[0])>=0.1||Math.abs(J.b[1])>=0.1)?J.b:null;
  /* LA RÉSISTANCE EST À REPRENDRE ET LA COTE D'ADAPTATION N'EST PAS MESURÉE : on l'essaie, dans un
     sens puis l'autre, dès que la longueur l'est (ou que la fréquence est juste) — le pas
     calculé reprendra fréquence et résistance ensemble. Simulé : deux retouches de longueur
     d'affilée ne laissaient plus de quoi essayer, et le motif restait à 74 Ω. */
  const mesure=" (creux mesuré à "+nb(q.f0/1e6)+" MHz"+(R>0?", "+Math.round(R)+" Ω":"")+(dans&&fOff?", bande recentrée":"");
  if(c2&&!J.b&&ROff&&reste>0&&(!fOff||ja)){
    /* le court-circuit couché, lui, a un sens connu : plus court, la résistance monte (simulé à 2,4 GHz : 32, 39, 39, 54 Ω
       pour 6,0, 4,6, 3,7 et 2,3 mm) */
    const n=fini(c2==="cc"&&eR>0?[-1, 1]:[1, -1], 0, Math.log(RECH_SONDE), c2, mesure+" ; essai de sensibilité)", true);
    if(n)return n;
  }
  if(jb){
    const A=ja||[-1, 0], det=A[0]*jb[1]-jb[0]*A[1];
    if(Math.abs(det)>0.05){
      /* LE PAS QUI ANNULE LES DEUX ÉCARTS, raccourci d'un bloc s'il sort des bornes : la direction reste */
      let da=(ef*jb[1]-jb[0]*eR)/det, db=(A[0]*eR-A[1]*ef)/det;
      const t=Math.min(1, RECH_PAS_MAX[0]/Math.abs(da||1e-9), RECH_PAS_MAX[1]/Math.abs(db||1e-9));
      da*=t; db*=t;
      const n=fini([1, 0.5], da, db, c2, mesure+" ; pas calculé sur les sensibilités mesurées)");
      if(n)return n;
    }else if(!ja&&ROff&&reste>0){
      /* la cote d'adaptation ne règle pas la résistance et la longueur n'est pas mesurée : on
         la sonde (plus court si la résistance est basse), la fréquence tenue par l'autre cote */
      const da=Math.log(eR>0?1/1.15:1.15), db=Math.max(-RECH_PAS_MAX[1], Math.min(RECH_PAS_MAX[1], (ef+da)/jb[0]));
      const n=fini([1], da, db, c2, mesure+" ; essai de sensibilité de la longueur)", true);
      if(n)return n;
    }
  }
  /* LA LONGUEUR SEULE, quand la fréquence est à reprendre : à sa sensibilité mesurée, sinon f ∝ 1/L */
  if(fOff){
    const da=Math.max(-RECH_PAS_MAX[0], Math.min(RECH_PAS_MAX[0], ef/(ja?ja[0]:-1)));
    return fini([1, 0.75, 0.5, 0.25], da, 0, null, mesure.replace("creux mesuré", "résonance mesurée")+(ja?" ; f ∝ longueur^"+nb(ja[0])+", mesuré":"")+")");
  }
  return null;
}

/* Le temps maxi laisse-t-il encore une simulation complète ? Pour les retouches une fois qu'UN finaliste
   est conforme : la sienne ou celle d'un autre ne vaut pas de dépasser. shortcut: compté depuis le lancement, pauses
   comprises ; une recherche reprise le lendemain n'a plus de retouche de confort. */
function rechTempsReste(){
  const e=RECH.etat, p=e&&e.plan;
  if(!p||!(p.budget_s>0)||!(p.complet_s>0))return true;
  return (Date.now()-Date.parse(e.debut))/1000+p.complet_s/Math.max(1, p.finalistes)<=p.budget_s;
}

/* Une antenne qui ne tient pas seule le S11, imprimée ou non, est jugée derrière un réseau d'adaptation de
   deux composants, comme une antenne CMS : le rapport en donne les valeurs. La fiche est rejugée
   sur le même résultat, sans nouveau calcul. */
function rechAdapterFinaliste(x){ return rechAdapterFiche(x.cand, x.complet); }
/* `f` : la fiche à rejuger — la simulation complète, ou la vérification sur la carte réelle ; là, `lieu` : les emplacements du réseau. */
function rechAdapterFiche(cand, f, lieu){
  const s11=f&&(f.ecarts||[]).find(e=>e.id==="s11");
  if(!f||!f.resultat||(f.resume&&f.resume.reseau)||!s11||s11.ok!==false&&!lieu||rechSansReseau(RECH.spec))return false;
  const autre=rechNote(f.resultat, RECH.spec, "complet", lieu||true), r=rechResume(f.resultat, RECH.spec, lieu||true);
  /* Conforme seule : elle le reste avec un vrai 0 Ω à l'emplacement en série, ou c'est le réseau qui la juge
     (0,5 nH à 3,5 GHz : −10,4 dB devenait −8,8). */
  const zero=s11.ok!==false&&!!r.reseau&&r.reseau.s11_pire_db_zero>RECH.spec.s11_db;
  /* Conforme de peu : le réseau qui rapporte 1 dB à ± 2 % en fréquence la sort du bord (fente à 2,6 GHz : −8,7 dB devenait −11,2). */
  const tol=q=>q&&q.tolerance?q.tolerance.s11_pire_db:null;
  const sauve=s11.ok!==false&&!zero&&!!r.reseau&&rechFragile(f)&&autre.conforme&&tol(r)!=null&&tol(f.resume)-tol(r)>=1;
  if(s11.ok!==false&&!zero&&!sauve)return false;
  /* deux soudures pour 0,4 dB (carte de 20 × 20 mm) : il rend l'antenne conforme, ou il rapporte 1 dB */
  if(!zero&&!sauve&&(!r.reseau||!(autre.note>f.note)||!autre.conforme&&!(r.reseau.s11_pire_db_brut-r.s11_pire_db>=1)))return false;
  rechRejuger(f, autre, r);
  cand.adapte=true;
  return true;
}
/* La fiche prend son nouveau jugement, et garde ce qui raconte son calcul. */
function rechRejuger(f, note, r){
  ["controle", "repris", "diag", "retouche", "fins"].forEach(k=>{ if(f.resume&&f.resume[k]!=null)r[k]=f.resume[k]; });
  Object.assign(f, note, {resume:r});
}

/* Le meilleur : conforme d'abord, puis la note. */
function rechChoisir(){
  const e=RECH.etat, rangs=rechClasser(e.finalistes.map(x=>x.complet), true);
  e.meilleur=rangs.length?rangs[0]:-1;
}

/* La fin : le meilleur est reposé à l'écran, sur la carte ÉQUIVALENTE, avec son
   résultat, que les onglets de résultats montrent alors tels quels. Pas la
   carte réelle augmentée du motif : relancer une recherche la recapturerait
   avec l'antenne dedans. */
function rechConclure(){
  const e=RECH.etat;
  e.phase="fini"; e.fin=new Date().toISOString(); e.tache=null; e.fiche=null;
  rechEtatGarder();
  const m=e.finalistes[e.meilleur];
  /* LA VÉRIFICATION RÉELLE VIENT DE TOURNER : l'écran montre la carte du client avec l'antenne
     retenue, et c'est elle qu'on laisse, avec son résultat. Relancer ne la recapture pas comme
     un original : rechReelleCapturer reconnaît son net d'antenne. */
  const reelle=e.reelle&&e.reelle.resultat&&!CON.actif&&typeof V!=="undefined"&&V&&V.modele&&
               typeof RECH_NET_ANTENNE!=="undefined"&&(V.modele.nets||[]).indexOf(RECH_NET_ANTENNE)>=0;
  if(reelle){
    if(typeof antMaj==="function")antMaj(true);       // le lanceur et l'assistant quittent « en cours »
    ANT.resultat=e.reelle.resultat;
    if(typeof antResultatsRendre==="function")antResultatsRendre();
    if(typeof antResultatsReveler==="function")antResultatsReveler();
  }else if(m)try{
    rechPoserEssai(m.cand, "complet");
    // retouché sur la carte réelle, le retenu n'a plus de résultat sur la carte équivalente : rien à montrer ici
    if(m.complet.resultat&&!(e.reelle&&e.reelle.premiere)){
      ANT.resultat=m.complet.resultat;
      if(typeof antResultatsRendre==="function")antResultatsRendre();
      if(typeof antResultatsReveler==="function")antResultatsReveler();
    }
  }catch(_){}                    // le classement est fait : une repose refusée ne le défait pas
  rechProjet();
}

/* UN CALCUL : posé par `poser` (ou repris au suivi si sa tâche est gardée),
   lancé, suivi, noté. → la fiche, ou null si le suivi s'est interrompu (arrêt,
   autre projet ouvert) : rien n'est noté, la reprise le refera ou le reprendra. */
/* LE CONTRÔLE AVANT CHAQUE CALCUL, sur le modèle que le serveur va simuler (oePreparer) :
   tant que le maillage soude l'antenne à la masse quelque part (`ponts_maille` : les écarts
   qu'il n'a pas su ouvrir seul), la maille du diélectrique est divisée par deux — deux fois
   au plus —, AVANT de dépenser un calcul. Les avis « graves » du modèle (port court-circuité
   par le dessin, âme en l'air, maillage hors de portée…) sont gardés pour être dits.
   Rend le texte à joindre au résultat, "" quand tout est net. Ne lève pas : un contrôle
   impossible n'empêche pas le calcul, qui dira lui-même ce qui ne va pas. */
/* LES VIAS QUE LE MAILLAGE NE VOIT PAS. openEMS ignore sans un mot un via dont le cercle ne contient
   aucun nœud ; le solveur l'élargit jusqu'au nœud voisin, dans la limite de deux rayons (`rayon_vu`,
   modele/src/modele/maillage.rs). Au-delà il manque : un F inversé perd son court-circuit. Mesuré au journal
   de la fabrique : 45 % de ses essais rapides, lus 8 à 50 % à côté. */
function rechViasPerdus(m){
  const g=(m&&m.maillage)||{}, ecart=(l, v)=>l.reduce((s, u)=>Math.min(s, Math.abs(u-v)), Infinity);
  if(!Array.isArray(g.x)||!Array.isArray(g.y))return 0;
  return (m.vias||[]).filter(v=>Math.hypot(ecart(g.x, v.x), ecart(g.y, v.y))>2*v.r).length;
}
/* LA MASSE QUI PORTE LE PIED D'UNE ANTENNE EST « MIXTE » POUR LE SERVEUR, et `ponts_maille` ne la regarde pas : la ligne 50 Ω, à 0,21 mm d'elle,
   s'y soudait sur toute sa longueur sans un mot (868 MHz : S11 à 0 dB). Même règle qu'openEMS : une arête de la grille est du métal quand
   son milieu est dans le cuivre. → le nombre de nœuds communs à cette masse et à un cuivre d'antenne dessiné à l'écart.
   shortcut: à faire dans ponts.rs, qui ouvrirait l'écart sans resserrer toute la maille, à la prochaine compilation du serveur. */
function rechSoudures(m){
  const X=m&&m.maillage&&m.maillage.x, Y=m&&m.maillage&&m.maillage.y;
  if(!Array.isArray(X)||!Array.isArray(Y))return 0;
  const dans=(q, x, y)=>mdlDansPoly(q.o, x, y)&&!q.t.some(t=>mdlDansPoly(t, x, y));
  const touche=(q, i, j)=>[[i-1, j], [i+1, j], [i, j-1], [i, j+1]].some(([u, v])=>X[u]!=null&&Y[v]!=null&&dans(q, (X[i]+X[u])/2, (Y[j]+Y[v])/2));
  let n=0;
  for(const c of m.cuivre||[]){
    const plats=f=>(c.polys||[]).filter(f).map(p=>({o:p.o.flat(), t:(p.t||[]).map(t=>t.flat())})), masses=plats(p=>p.mixte);
    if(masses.length)for(const a of plats(p=>!p.mixte&&!p.m)){
      if(a.o.some((_, i)=>i%2===0&&masses.some(q=>dans(q, a.o[i], a.o[i+1]))))continue;      // un pied posé sur la masse : contact dessiné
      const borne=(L, k)=>{ const v=a.o.filter((_, i)=>i%2===k); return [Math.max(0, L.findIndex(x=>x>=Math.min(...v))-1), L.filter(x=>x<=Math.max(...v)).length]; };
      const [i0, i1]=borne(X, 0), [j0, j1]=borne(Y, 1);
      for(let i=i0; i<=i1&&i<X.length; i++)for(let j=j0; j<=j1&&j<Y.length; j++)if(touche(a, i, j)&&masses.some(q=>touche(q, i, j)))n++;
    }
  }
  return n;
}
/* shortcut: au-delà de 40 vias (une vraie carte et ses coutures) on n'affine pas pour quelques vias de
   masse ; ne viser que ceux de l'antenne si une carte réelle en souffre. */
const RECH_VIAS_MAX=40;
async function rechControler(){
  const dits=[];
  try{
    const k=(typeof antKmm==="function"?antKmm():1)*(ANT.maillage.facteur||1);      // le serveur multiplie aussi la maille imposée par `facteur`
    let m=await oePreparer(), fin=0;
    for(let i=0; i<2&&m&&m.resolution&&(m.ponts_maille||[]).length; i++){
      fin=m.resolution.die/2;
      ANT.maillage.res_die=+(fin/k).toFixed(4);
      m=await oePreparer();
    }
    const reste=((m&&m.ponts_maille)||[]).length;
    if(fin)dits.push("maille du diélectrique affinée à "+String(+fin.toFixed(3)).replace(".", ",")+" mm avant le calcul, le maillage soudant l'antenne à la masse"+
                     (reste?" — "+reste+" endroit(s) restent soudés":""));
    /* un via oublié : la maille se resserre de 10 % en 10 % jusqu'à ce qu'une ligne tombe assez près */
    if(m&&m.resolution&&(m.vias||[]).length<=RECH_VIAS_MAX&&rechViasPerdus(m)){
      const die=m.resolution.die;
      for(let f=0.9; f>0.45&&rechViasPerdus(m); f-=0.1){ ANT.maillage.res_die=+(die*f/k).toFixed(4); m=await oePreparer(); }
      const perdus=rechViasPerdus(m);
      dits.push("maille du diélectrique resserrée à "+String(+(ANT.maillage.res_die*k).toFixed(3)).replace(".", ",")+" mm avant le calcul, un via passant entre ses lignes"+
                (perdus?" — "+perdus+" via(s) restent ignorés":""));
    }
    if(m&&m.resolution&&rechSoudures(m)){
      const die=m.resolution.die;
      for(let f=0.95; f>0.3&&rechSoudures(m); f-=0.05){ ANT.maillage.res_die=+(die*f/k).toFixed(4); m=await oePreparer(); }
      dits.push("maille du diélectrique resserrée à "+String(+m.resolution.die.toFixed(3)).replace(".", ",")+" mm avant le calcul, la grille soudant la ligne à la masse"+
                (rechSoudures(m)?" — elle y reste soudée":""));
    }
    const graves=((m&&m.avis)||[]).filter(a=>a.rang==="grave").map(a=>a.titre);
    if(graves.length)dits.push("avant le calcul, le modèle signalait : "+graves.join(" ; "));
  }catch(_){}
  return dits.join(". ");
}

/* LE JOURNAL DES SIMULATIONS : chaque calcul fini de la recherche — essai rapide, simulation
   complète, retouche gardée ou non, carte réelle — laisse UNE LIGNE dans
   `journal-simulations.jsonl`, au dossier des projets (route /api/projet/journal) : le motif,
   ses cotes, ce que le port a mesuré, la courbe réduite à RECH_JOURNAL_PTS points. La carte
   équivalente y est écrite une fois par recherche, sous son empreinte, que chaque ligne cite.
   La recherche en jetait la plus grande part ; c'est la matière d'un modèle appris, quand il y
   en aura assez. Rien n'attend la réponse, et un échec d'écriture ne coûte rien à la recherche. */
const RECH_JOURNAL_PTS=41;
/* LE S11 COMPLEXE, amplitude et phase, pour l'ajustement en pôles (53-poles.js) : 201 points au
   plus, régulièrement espacés — {f: [premier, pas] en MHz, re, im}. Mesuré : 401 points calculés,
   un sur deux suffit à un ajustement au millième. */
const RECH_JOURNAL_PTS_S=201;
function rechJournalS(r){
  const f=r&&r.f, re=r&&r.s11_re, im=r&&r.s11_im;
  if(!Array.isArray(f)||!Array.isArray(re)||!Array.isArray(im)||f.length<3||re.length!==f.length||im.length!==f.length)return null;
  const pas=Math.max(1, Math.ceil((f.length-1)/(RECH_JOURNAL_PTS_S-1))), l=v=>v.filter((_, i)=>i%pas===0).map(x=>+(+x).toFixed(4));
  return {f:[+(f[0]/1e6).toFixed(4), +((f[pas]-f[0])/1e6).toFixed(6)], re:l(re), im:l(im)};
}
function rechEmpreinte(o){
  const t=JSON.stringify(o, (k, v)=>k==="arrivee"?undefined:v);      // déduite de la carte : les empreintes d'avant restent bonnes
  let h=5381;
  for(let i=0; i<t.length; i++)h=((h<<5)+h+t.charCodeAt(i))>>>0;
  return h.toString(36);
}
function rechJournalEcrire(lignes){
  if(typeof APPR!=="undefined"&&typeof APPR.surJournal==="function")try{ APPR.surJournal(lignes); }catch(_){}
  if(typeof prjPost!=="function"||typeof PRJ==="undefined"||!PRJ.dispo)return;
  const suivi=typeof APPR!=="undefined"?(APPR.fabrique||APPR.test):null;
  if(suivi)suivi.lignes=(suivi.lignes||0)+lignes.length;
  try{
    Promise.resolve(prjPost(PRJ_ROUTE+"/journal", {lignes:lignes})).catch(function(){
      if(suivi)suivi.lignes=Math.max(0, (suivi.lignes||0)-lignes.length);
    });
  }catch(_){
    if(suivi)suivi.lignes=Math.max(0, (suivi.lignes||0)-lignes.length);
  }
}
function rechJournalLigne(phase, cand, fiche, r){
  const s=RECH.spec, q=fiche.resume, d=q.diag||{}, f=(r&&r.f)||[], pas=Math.max(1, Math.ceil(f.length/RECH_JOURNAL_PTS));
  /* `recherche` et `id` relient un finaliste (c03r) à son essai rapide (c03) : ce que l'un devient à l'autre */
  /* v 3 : chaque via vu par le maillage, ou compté dans `vias_perdus` ; avant, ils manquaient sans le dire */
  /* v 4 et plus : la version de la maille, dite par le moteur (`maille`) et non par la page. Un exécutable
     plus ancien qu'elle ne la dit pas : ses lignes restent en v 3, que l'apprentissage ignore. */
  const ligne={type:"simulation", v:typeof ANT!=="undefined"&&ANT.modele&&ANT.modele.maille||3, date:new Date().toISOString(), recherche:RECH.etat&&RECH.etat.debut||null, id:cand.id||null, carte:rechEmpreinte(RECH.carte), phase:phase, f1:s.f1, f2:s.f2,
    techno:cand.techno||null, motif:cand.motif||null, cotes:cand.cotes||null, place:cand.place||null, pas:cand.pas||null, depart:cand.depart||null, vise:cand.vise||null,
    f0:q.f0, s11_min_db:q.s11_min_db, s11_pire_db:q.reseau?q.reseau.s11_pire_db_brut:q.s11_pire_db,      // l'antenne NUE
    z:[d.z_re, d.z_im], sans_resonance:!!q.sans_resonance, bp:[q.bp_f1, q.bp_f2], rendement:q.rendement, gain_realise_dbi:q.gain_realise_dbi,
    cellules:d.cellules, duree_s:d.duree_s,
    courbe:f.map((x, i)=>i%pas?null:[Math.round(x/1e5)/10, +(+r.s11_db[i]).toFixed(2)]).filter(Boolean),      // [MHz, dB]
    s:rechJournalS(r)};
  if(cand.bande_large)ligne.bande_large=true;                    // reprise d'une résonance sortie de la bande (apprReprendreBord)
  const perdus=typeof ANT!=="undefined"?rechViasPerdus(ANT.modele):0;
  if(perdus)ligne.vias_perdus=perdus;                            // antenne incomplète aussi
  if(q.cuivre_ignore>0)ligne.cuivre_ignore=q.cuivre_ignore;      // l'antenne n'est pas entière : apprCreux l'écarte
  /* ce que le client a répondu et qui change la physique (apprTraitsDemande) : l'usage, la sortie de la puce */
  ["usage", "reseau"].forEach(function(k){ const b=typeof rechClient==="function"?rechClient(s, k):null; if(b)(ligne.client=ligne.client||{})[k]=Object.assign({}, b); });
  if(typeof APPR!=="undefined"&&APPR.salve)ligne.salve=Object.assign({}, APPR.salve);
  return ligne;
}
function rechJournal(phase, cand, fiche){
  if(!cand||!RECH.carte||!fiche.resume)return;
  try{ rechJournalEcrire([rechJournalLigne(phase, cand, fiche, typeof ANT!=="undefined"?ANT.resultat:null)]); }catch(_){}
}

/* LE CARNET DE DÉBOGAGE D'UN CALCUL : ce qu'il faut pour dire, après coup, pourquoi un S11 est
   plat (port, maillage, cuivre ignoré, durée) sans rouvrir le journal du solveur. */
function rechDiag(t, r){
  const m=(typeof ANT!=="undefined"&&ANT.modele)||{}, g=m.maillage||{}, e=m.estimation||{}, a=(t&&t.avancement)||{};
  const n=v=>typeof v==="number"&&isFinite(v)?v:null;
  return {z_re:n(r&&r.z0_re), z_im:n(r&&r.z0_im), tache:(t&&t.id)||null,
    duree_s:n(t&&t.duree), devis_s:n(e.duree_s), cellules:n(e.cellules),
    lignes:[g.x, g.y, g.z].map(v=>Array.isArray(v)?v.length:null),
    maille_die_mm:n(m.resolution&&m.resolution.die), fils:n(a.fils), pas:n(a.pas), energie_db:n(a.energie_dB),
    cuivre_ignore:(r&&r.cuivre_ignore)||0, cuivre_axe:m.cuivre_axe||null,
    ponts:(m.ponts_maille||[]).length, ecarts_ouverts:(m.ecarts_ouverts||[]).length,
    avis:(m.avis||[]).filter(x=>x.rang!=="info").map(x=>x.rang+" : "+x.titre)};
}

async function rechCalcul(poser, phase, adapte, cand){
  const e=RECH.etat, complet=phase!=="rapide";
  const fiche={resume:null, note:RECH_NOTE_NULLE, conforme:false, ecarts:[], erreur:null};
  let controle="";
  const k=rechPetiteK(RECH.carte);
  try{
   /* UN PORT EN COURT-CIRCUIT SE CORRIGE, IL NE SE NOTE PAS : la cause courante est un écart
      antenne-masse que la grille referme. Le même essai est REFAIT UNE FOIS, maille du
      diélectrique divisée par deux (des lignes tombent alors dans l'écart). S'il reste en
      court-circuit, c'est le dessin : l'alerte reste. shortcut: une seule reprise, à ÷ 2 ;
      viser l'écart exact (ponts_maille du modèle) si des cartes y résistent. */
   let avant="";   // le défaut de maillage vu à la première passe, que la seconde tente de lever
   for(let passe=0; ; passe++){
    if(passe){
      const fin=(await oePreparer()).resolution.die/2/(typeof antKmm==="function"?antKmm():1);
      ANT.maillage.res_die=+fin.toFixed(4);
      fiche.erreur=null;
      await oeLancer();
      e.tache=ANT.tache.id;
      rechEtatGarder();
    }else if(e.tache){
      ANT.tache={id:e.tache, etat:"en cours", lignes:[]};           // rechargement : on reprend le suivi
    }else{
      await poser();
      if(ANT.nf2ff.cible)ANT.nf2ff.cible=1/k;           // le rayonnement lu là où tombera le centre de bande, une fois corrigé
      controle=await rechControler();
      await oeLancer();
      e.tache=ANT.tache.id;
      rechEtatGarder();
    }
    rechAvance(true);
    const t=await oeSuivre(()=>rechAvance(false));
    if(!t||t.etat==="perdu")return null;               // suivi arrêté ou serveur muet > OE_PATIENCE_MS : la tâche est gardée, reprise ou carte suivante en salve
    if(RECH_C.stop&&t.etat!=="fini"){
      if(typeof APPR!=="undefined"&&(APPR.fabrique||APPR.salve)&&t.id&&t.etat!=="perdu"&&typeof oePost==="function")
        oePost(OE_ROUTE+"/effacer?id="+encodeURIComponent(t.id), {}).catch(()=>{});
      e.tache=null; return null;
    }  // la reprise refera ce calcul
    if(t.etat==="fini"&&ANT.resultat){
      ANT.resultat=rechCorriger(ANT.resultat, k);
      const p=complet?"complet":"rapide";
      Object.assign(fiche, rechNote(ANT.resultat, RECH.spec, p, adapte),
                    {resume:rechResume(ANT.resultat, RECH.spec, adapte)});
      if(complet)fiche.resultat=ANT.resultat;
      if(fiche.note<=RECH_NOTE_NULLE)fiche.erreur="pas de résonance lisible sur la bande simulée";
      if(controle)fiche.resume.controle=controle;
      fiche.resume.diag=rechDiag(t, rechSuivre(ANT.resultat, RECH.spec));
      if(!complet){      // ce que l'optimisation bayésienne et le modèle de la courbe liront (54-bayes.js, 53-poles.js)
        if(typeof rechPotentiel==="function")fiche.resume.potentiel_db=rechPotentiel(ANT.resultat, RECH.spec);
        if(typeof polNoeuds==="function"&&!fiche.resume.sans_resonance)fiche.resume.noeuds=polNoeuds(ANT.resultat, fiche.resume.f0);
      }
      /* « fine » : ni part du devis, ni journal. Les modèles apprennent de la maille d'usine. */
      if(phase!=="fine"&&fiche.resume.diag.devis_s>0)rechPart(phase==="reelle"?"reelle":p, fiche.resume.diag.duree_s/fiche.resume.diag.devis_s);
      if(phase!=="fine")rechJournal(phase, cand, fiche);
      if(passe)fiche.resume.repris="refait avec une maille de "+String(ANT.maillage.res_die*(typeof antKmm==="function"?antKmm():1)).replace(".", ",")+
        " mm dans le diélectrique, le premier calcul ayant vu "+(avant==="court"?"un court-circuit au port":"du cuivre ignoré par openEMS")+
        (fiche.resume.panne==="court"||fiche.resume.cuivre_ignore?" — sans le lever":" — levé");
    }else fiche.erreur=t.etat+(t.detail?" — "+String(t.detail).split("\n")[0]:"");
    /* les salves ne gardent que le journal : sans projet, tout dossier de calcul fini ou échoué
       resterait dans le dossier temporaire (29 Go en une nuit, disque plein) */
    if(typeof APPR!=="undefined"&&(APPR.fabrique||APPR.salve)&&t.id&&t.etat!=="perdu"&&typeof oePost==="function")
      oePost(OE_ROUTE+"/effacer?id="+encodeURIComponent(t.id), {}).catch(()=>{});
    avant=fiche.resume&&(fiche.resume.panne==="court"?"court":fiche.resume.cuivre_ignore?"cuivre":"");
    if(passe||!avant||RECH_C.stop)break;
    e.tache=null;
   }
  }catch(err){
    fiche.erreur=String(err.message||err).split("\n")[0];
  }
  return fiche;
}

/* LA VÉRIFICATION SUR LA CARTE RÉELLE : le retenu injecté dans la carte importée
   (rechReellePoser, 45-carte-reelle.js), simulé aux réglages d'usine, noté comme
   une phase complète. Un échec est noté dans `reelle.erreur` : la recherche
   finit quand même. → false si le suivi s'est interrompu.

   ET SA RECORRECTION : la carte réelle déplace la résonance (routage, vraie masse), et la
   carte équivalente ne peut pas le prédire. Non conforme, le retenu est donc retouché d'après
   CE QUE LA CARTE RÉELLE A MESURÉ (rechRetoucher, la même loi que sur la carte équivalente),
   reposé sur la carte réelle et resimulé — gardé seulement si sa note monte. Le cuivre gardé
   est toujours celui du résultat gardé : `fin.cand` et son dessin suivent, `reelle.premiere`
   garde ce que le motif d'avant mesurait.
   `etat.reelle_essai` {cand, passe, dessin} : la retouche en cours de calcul, gardée avec
   l'état — un rechargement reprend son suivi sans la confondre avec la première vérification.
   LE CUIVRE D'ABORD, ICI AUSSI : une antenne imprimée est jugée NUE sur la carte réelle, même
   retenue derrière un réseau sur la carte équivalente — sinon le réseau la dit conforme et la
   retouche ne part jamais (mesuré : résonance déplacée de 14 à 23 %, « conforme » quand même).
   Le réseau n'est recalculé qu'à la fin, sur la courbe gardée, si le cuivre n'a pas suffi.
   shortcut: ces simulations ne sont pas au devis (comme les retouches de la phase complète),
   RECH_REELLE_RETOUCHES en borne le nombre ; à compter dans rechPlan si le temps maxi doit tenir. */
const RECH_REELLE_RETOUCHES=2;
async function rechReelle(){
  const e=RECH.etat, fin=e.finalistes[e.meilleur];
  if(!e.reelle_essai&&!e.reelle_fin)e.reelle=null;
  e.reelle_raison=null;
  if(!fin){ e.reelle_raison="aucun candidat retenu"; return true; }
  if(!e.tache&&!e.reelle_fin){
    const raison=rechReelleRaison();
    if(raison&&e.reelle_essai){      // la carte importée s'est perdue en pleine retouche : la première vérification reste
      e.reelle.resume.retouche=(e.reelle.resume.retouche?e.reelle.resume.retouche+" ; puis ":"")+e.reelle_essai.cand.retouche+
        ", sur la carte réelle — non simulé ("+raison+")";
      e.reelle_essai=null;
      return true;
    }
    e.reelle_raison=raison;
    if(raison)return true;
  }
  let rejete=false;
  const nue=c=>c.techno==="cms"&&c.adapte;       // seule la puce CMS est faite pour son réseau : les autres sont retouchées nues
  while(!e.reelle_fin){                          // le calcul fin est commencé : la vérification est déjà faite
    const essai=e.reelle_essai, avant=e.reelle;
    const fiche=await rechCalcul(async function(){
      if(essai){ rechPoserEssai(essai.cand, "complet"); essai.dessin=rechDessinPose(); }
      e.lieu=((await rechReellePoser(essai?{cand:essai.cand}:fin))||{}).lieu||null;       // gardé avec l'état : un rechargement perd la carte importée
      rechReglages("complet");
      // aucun creux vu sur la carte réelle : on regarde plus large pour le MESURER (comme en phase complète)
      if(essai&&avant.resume.sans_resonance){ ANT.bande.f1=RECH.spec.f1*0.6; ANT.bande.f2=RECH.spec.f2*1.6; }
    }, "reelle", nue(essai?essai.cand:fin.cand), essai?essai.cand:fin.cand);
    if(!fiche)return false;
    e.tache=null;
    const pt=rechPoint(essai?essai.cand:fin.cand, fiche.resume, true);
    fin.points=(fin.points||[]).concat(pt||[]);
    if(!essai)e.reelle=Object.assign({resultat:null}, fiche);
    else{
      const dit=(avant.resume.retouche?avant.resume.retouche+" ; puis ":"")+essai.cand.retouche+", sur la carte réelle";
      e.reelle_essai=null;
      if(rechMieux(fiche, avant)){
        rejete=false;
        fiche.resume.retouche=dit+" — mieux, gardé";
        fiche.premiere=avant.premiere||{f0:avant.resume.f0, s11_pire_db:avant.resume.s11_pire_db, conforme:avant.conforme};
        fin.cand=essai.cand;
        if(fin.complet)fin.complet.dessin=essai.dessin;
        e.reelle=fiche;
      }else{
        rejete=true;
        avant.resume.retouche=dit+(essai.cand.sonde&&pt?" — mesuré, motif précédent gardé":" — essayé, pas mieux : motif précédent gardé");
        if(!pt)break;
      }
    }
    const passe=essai?essai.passe:0;
    if(rechIrremediable(e.reelle)||!(rechInsuffisant(e.reelle)||rechARecentrer(e.reelle))||passe>=RECH_REELLE_RETOUCHES)break;
    const n=rechRetoucher(fin.cand, e.reelle.resume, null, null, fin.points, RECH_REELLE_RETOUCHES-1-passe);
    if(!n||rechDejaVu(fin.points, n.pas, true))break;
    e.reelle_essai={cand:n, passe:passe+1};
  }
  // la retouche rejetée est à l'écran et dans RECH_REELLE.fentes : on y remet le motif gardé, sans calcul
  if(rejete)try{ await rechReellePoser(fin); rechReglages("complet"); }catch(_){}
  if(!await rechAffiner(fin.cand, e.reelle, nue(fin.cand)))return false;
  rechAdapterFiche(fin.cand, e.reelle, e.lieu);       // dernier recours, sans calcul : le réseau, sur les courbes gardées
  return true;
}

/* LE CALCUL FIN. La maille d'usine flatte certaines antennes : mesuré sur six cartes, un F inversé à 2,4 GHz annoncé à −12,0 dB derrière
   son réseau n'en tenait que −8,4 et −8,2 en maille × 0,7 et × 0,5 ; deux autres antennes perdaient 0,6 et 1,6 dB. L'antenne gardée est donc
   refaite deux fois sur la carte réelle, et le S11 annoncé, comme le choix du réseau, est le PIRE DES TROIS calculs (`resultat.fins`).
   `etat.reelle_fin` {n, rates} : où l'on en est, pour reprendre après un arrêt. Un calcul fin raté ou trop long est dit, jamais compté.
   shortcut: le rendement reste celui de la maille d'usine (écart mesuré : 0,1 dB), et le cuivre n'est plus retouché d'après ces calculs ;
   les ajouter si une antenne manque le cahier des charges pour si peu. */
const RECH_FINES=[0.7, 0.5], RECH_FIN_MAX_S=600;
async function rechAffiner(cand, v, adapte){
  const e=RECH.etat;
  if(!v||v.erreur||!v.resultat||v.resume.sans_resonance){ e.reelle_fin=null; return true; }
  const s=e.reelle_fin||(e.reelle_fin={n:0, rates:[]}), tache=(v.resume.diag||{}).tache;
  for(; s.n<RECH_FINES.length; s.n++){
    const k=RECH_FINES[s.n];
    const f=await rechCalcul(async function(){
      const raison=rechReelleRaison();
      if(raison)throw new Error(raison);
      await rechReellePoser({cand:cand});
      rechReglages("complet");
      ANT.maillage.facteur=k; ANT.nf2ff.actif=false;
      const d=(await oePreparer()).estimation.duree_s*rechPart("reelle");
      if(d>RECH_FIN_MAX_S)throw new Error("trop long (≈ "+rechDuree(d)+")");
    }, "fine", adapte, cand);
    if(!f)return false;
    e.tache=null;
    const r=f.resultat;
    if(f.erreur||!r||f.resume.sans_resonance||r.f.length!==v.resultat.f.length)
      s.rates.push("maille × "+rechNb(k)+" : "+(f.erreur||(f.resume&&f.resume.alerte)||"courbe illisible"));
    else v.resultat.fins=(v.resultat.fins||[]).concat({facteur:k, f:r.f, s11_db:r.s11_db, z_re:r.z_re||null, z_im:r.z_im||null});
    rechEtatGarder();
  }
  const fins=v.resultat.fins||[], seul=r=>rechNb(+rechPireS11(Object.assign({}, r, {fins:null}), RECH.spec.f1, RECH.spec.f2).toFixed(1));
  if(fins.length)rechRejuger(v, rechNote(v.resultat, RECH.spec, "complet", adapte), rechResume(v.resultat, RECH.spec, adapte));
  v.resume.controle=[v.resume.controle, fins.length&&"refait avec une maille plus fine ("+fins.map(x=>"× "+rechNb(x.facteur)).join(" puis ")+") : antenne seule à "+
    [v.resultat].concat(fins).map(seul).join(", ")+" dB, le S11 annoncé est le pire de ces calculs",
    s.rates.length&&"calcul fin NON fait — "+s.rates.join(" ; ")].filter(Boolean).join(". ");
  v.resume.fins=fins.length;
  e.reelle_fin=null;
  rechReglages("complet");
  if(tache)ANT.tache={id:tache, etat:"fini", lignes:[]};      // l'écran montre le calcul d'usine, le seul qui a son rayonnement
  return true;
}

/* La boucle : un essai après l'autre, reprise à `k` dans la phase gardée. */
async function rechDerouler(){
  if(RECH_C.enCours||!RECH.etat||!RECH.carte)return;
  RECH_C.enCours=true; RECH_C.stop=false;
  const e=RECH.etat;
  try{
    while(!RECH_C.stop&&RECH_ACTIVES.includes(e.phase)){
      if(e.phase==="accord"){ e.phase="rapide"; e.k=e.essais.length; }  // coupée pendant l'accord : on le refait
      if(e.phase==="reelle"){
        if(await rechReelle())rechConclure();
        break;
      }
      const complet=e.phase==="complet", liste=complet?e.finalistes:e.essais;
      if(e.k>=liste.length){
        if(complet){ rechChoisir(); e.phase="reelle"; e.k=0; }
        else{
          rechFinalistes();
          if(!e.finalistes.length){ rechChoisir(); rechConclure(); break; } // rien n'a résonné : fini, sans meilleur
        }
        rechEtatGarder(); rechProjet(); rechAvance(true);
        continue;
      }
      if(!complet&&!e.tache&&!e.essais[e.k].rapide&&typeof bayChoisir==="function")try{ bayChoisir(e, RECH.carte, RECH.spec); }catch(_){}
      const x=liste[e.k], phase=e.phase;
      if(complet&&x.revoir){
        /* « c03v » au journal : ce n'est pas l'essai rapide dont le finaliste c03r est parti (apprVisees, polExemples) */
        const v=Object.assign({}, x.cand, {id:x.cand.id.replace(/r+$/, "")+"v"});
        const f=await rechCalcul(function(){ rechPoserEssai(v, "rapide"); e.fiche=null; }, "rapide", v.adapte, v);
        if(!f)break;
        rechRevu(x, f);
        e.tache=null;
        rechEtatGarder();
        rechAvance(true);
        continue;
      }
      const fiche=await rechCalcul(function(){
        rechPoserEssai(x.cand, phase);
        e.fiche=complet?{dessin:rechDessinPose()}:null;
      }, phase, x.cand.adapte, x.cand);
      if(!fiche)break;
      if(complet&&fiche.resultat)fiche.dessin=e.fiche?e.fiche.dessin:null;
      x[phase]=fiche;
      if(!complet)rechJugerCreux(x);
      if(complet&&fiche.resultat){
        x.points=[rechPoint(x.cand, fiche.resume)].filter(Boolean);
        /* Jusqu'à RECH_RETOUCHES retouches mesurées, chacune resimulée et gardée si elle fait
           mieux : aucune loi cote → fréquence n'est linéaire, c'est la mesure qui converge.
           Une retouche qui ne fait pas mieux laisse quand même son point de mesure : la suivante
           repart du motif gardé avec des sensibilités mieux connues. */
        let arret=false;
        /* La fabrique de données ne retouche pas : le modèle n'apprend que du premier calcul de chaque
           finaliste (apprExemples), et les retouches prenaient la moitié du temps d'une carte. */
        const retouches=typeof APPR!=="undefined"&&APPR.fabrique?0:RECH_RETOUCHES;
        for(let passe=0; passe<retouches&&rechInsuffisant(x[phase])&&!rechIrremediable(x[phase]); passe++){
          const avant=x[phase];
          if(liste.some(y=>y.complet&&y.complet.conforme)&&!rechTempsReste())break;
          const n=rechRetoucher(x.cand, avant.resume, null, null, x.points, RECH_RETOUCHES-1-passe);
          if(!n||rechDejaVu(x.points, n.pas))break;
          e.tache=null;   // sinon rechCalcul « reprend le suivi » du calcul fini au lieu de simuler la retouche
          const f2=await rechCalcul(function(){
            rechPoserEssai(n, phase);
            /* aucun creux vu : on regarde plus large (0,6 à 1,6 × la bande) pour le MESURER —
               le creux d'un F inversé est 1,2 à 1,7 fois au-dessus de sa résonance parallèle */
            if(avant.resume.sans_resonance){ ANT.bande.f1=RECH.spec.f1*0.6; ANT.bande.f2=RECH.spec.f2*1.6; }
            e.fiche={dessin:rechDessinPose()};
          }, phase, n.adapte, n);
          if(!f2){ arret=true; break; }
          const pt=rechPoint(n, f2.resume);
          if(pt)x.points.push(pt);
          const dit=(avant.resume.retouche?avant.resume.retouche+" ; puis ":"")+n.retouche;
          if(rechMieux(f2, avant)){
            f2.dessin=e.fiche?e.fiche.dessin:null; f2.resume.retouche=dit+" — mieux, gardé";
            x.cand=n; x[phase]=f2;
          }else{
            avant.resume.retouche=dit+(n.sonde&&pt?" — mesuré, motif précédent gardé":" — essayé, pas mieux : motif précédent gardé");
            if(!pt)break;       // mesuré, le point sert à la retouche suivante ; sans mesure, rien à en tirer
          }
        }
        if(arret)break;
        rechAdapterFinaliste(x);
      }
      if(complet&&e.k===liste.length-1)rechReleve();
      e.tache=null; e.fiche=null; e.k++;
      rechEtatGarder();
      rechAvance(true);
    }
  }finally{
    rechSuspendre();
    RECH_C.enCours=false;
    rechAvance(true);
  }
}

/* La boucle ne tourne plus mais la recherche n'est pas finie : « arrete », et
   `reprise` dit où « Lancer » la reprendra. */
function rechSuspendre(){
  const e=RECH.etat;
  if(!e||!RECH_ACTIVES.includes(e.phase))return;
  e.reprise=e.phase; e.phase="arrete";
  rechEtatGarder(); rechProjet();
}

async function rechArreter(){
  const enSalve=typeof APPR!=="undefined"&&!!(APPR.fabrique||APPR.test);
  if(!RECH_C.enCours&&!enSalve)return;
  RECH_C.stop=true;
  if(typeof APPR!=="undefined"&&typeof APPR.stopAttente==="function")APPR.stopAttente();
  if(RECH_C.enCours)try{ await oeArreter(); }catch(_){}
}

/* ==========================================================================
   Le suivi : #rechSuivi, dans le panneau de 40-cahier.js
   ========================================================================== */
/* `tout` : le panneau entier est refait (une étape a changé) ; sinon le suivi
   seul, pour ne pas refaire toutes les deux secondes un champ en cours de saisie. */
function rechAvance(tout){
  if(tout&&typeof rechRendre==="function")try{ rechRendre(); }catch(_){}
  rechSuiviRendre();
  if(typeof antBoutonsEtat==="function")antBoutonsEtat();   // l'en-tête et le pied de page suivent aussi
}

function rechSuiviRendre(){
  const box=document.getElementById("rechSuivi");
  if(!box)return;
  const e=RECH.etat, esc=rechEsc, nb=(v, d)=>v==null?"–":v.toFixed(d).replace(".", ",");
  let h="";
  if(e){
    const phase=e.phase==="arrete"?e.reprise:e.phase, reelle=phase==="reelle";
    const complet=phase==="complet"||reelle||phase==="fini";
    const reseau=function(q){                       // « L série 3,99 nH + C parallèle 0,38 pF »
      return rechReseauDit(q.reseau)||q.reseau.elements.map(x=>x.type+(x.pos==="serie"?" série ":" parallèle ")+nb(x.valeur, 2)+" "+x.unite).join(" + ")||
             "aucun élément (déjà adaptée)";
    };
    const n=complet?e.finalistes.length:e.essais.length;
    const tache="";
    h+='<p class="rechAvance">'+(
      e.phase==="fini"?(e.meilleur<0?"Recherche terminée : aucun candidat n'a rendu de résultat exploitable.":
        "Recherche terminée : « "+esc(e.finalistes[e.meilleur].cand.nom||e.finalistes[e.meilleur].cand.id)+" » est retenu"+
        (e.finalistes[e.meilleur].complet.conforme?(e.reelle&&e.reelle.conforme===false?", conforme sur la carte simplifiée mais PAS sur votre carte réelle.":
          rechFragile(e.reelle&&e.reelle.ecarts?e.reelle:e.finalistes[e.meilleur].complet, rechSpecDe(e))?", conforme en simulation mais FRAGILE : elle ne tient plus au premier écart de fabrication.":", conforme en simulation."):
         ", le plus proche du cahier des charges — il ne le tient PAS en entier.")):
      (reelle?(e.reelle_fin?"Calcul fin du retenu, "+Math.min(e.reelle_fin.n+1, RECH_FINES.length)+" / "+RECH_FINES.length:"Vérification du retenu sur la carte réelle"):
       (complet?"Simulation complète":"Essai rapide")+" "+Math.min(e.k+1, n)+" / "+n)+
      (e.phase==="arrete"?" — arrêtée, « Lancer » la reprend":tache))+"</p>"+
      (RECH_C.enCours&&typeof progHtml==="function"?progHtml(true):"");
    if(e.plan&&(e.plan.reduit||e.plan.depasse))h+='<p class="rechNote">'+esc(e.plan.texte)+"</p>";
    const ligne=function(rang, cand, f, classe){
      const q=(f&&f.resume)||{};
      return '<tr class="'+classe+'"><td>'+rang+"</td><td>"+esc(cand.nom||cand.id)+"</td><td>"+esc(cand.techno||"")+
        "</td><td>"+(q.alerte?'<span title="'+esc(q.alerte)+'">'+(q.panne==="court"?"⚠ court-circuit":q.panne==="ouvert"?"⚠ ouvert":"⚠ aucune")+"</span>"
                     :q.f0!=null?nb(q.f0/1e6, 0):"–")+"</td><td>"+nb(q.s11_pire_db, 1)+(q.reseau?" *":"")+"</td><td>"+
        (q.rendement>0?nb(10*Math.log10(q.rendement), 1):"–")+"</td><td>"+
        (q.repris||q.controle?'<span title="'+esc([q.controle, q.repris].filter(Boolean).join(". "))+'">↻ </span>':"")+
        (!f?"…":f.erreur?'<span title="'+esc(f.erreur)+'">erreur</span>':nb(f.note, 2)+(complet?(f.conforme?" ✓":" ✗"):""))+"</td></tr>";
    };
    const fiches=complet?e.finalistes.map(x=>x.complet):e.essais.map(x=>x.rapide);
    const liste=complet?e.finalistes:e.essais, rangs=rechClasser(fiches, complet);
    const hors=liste.map((x, i)=>i).filter(i=>!rangs.includes(i)&&(fiches[i]||complet));
    h+='<table class="rechClassement"><caption>'+(complet?(e.phase==="fini"?"Classement des finalistes":
       "Classement provisoire des finalistes"):"Classement provisoire (essais rapides)")+
       "</caption><tr><th>#</th><th>Candidat</th><th>Techno</th><th>f₀ (MHz)</th><th>S11 pire (dB)</th>"+
       "<th>Eff. (dB)</th><th>Note</th></tr>"+
       rangs.slice(0, complet?n:Math.max(5, (e.plan?e.plan.finalistes:RECH.spec.finalistes)|0)).map((i, r)=>ligne(r+1, liste[i].cand, fiches[i],
         e.phase==="fini"&&i===e.meilleur?"rechMeilleur":"")).join("")+
       (complet?hors.map(i=>ligne("–", liste[i].cand, fiches[i], "rechHors")).join(""):"")+"</table>";
    const ko=e.essais.filter(x=>x.rapide&&x.rapide.erreur).length;
    if(ko)h+='<p class="rechNote">'+ko+" essai(s) rapide(s) en erreur ou sans résonance, écarté(s).</p>";
    if(fiches.some(f=>f&&f.resume&&f.resume.reseau))h+='<p class="rechNote">* S11 derrière un réseau d\'adaptation idéal '+
      "(deux composants sans pertes), calculé sur l'impédance simulée.</p>";
    const m=e.finalistes[e.meilleur], qm=m&&m.complet&&m.complet.resume;
    if(qm&&qm.reseau)h+='<p class="rechNote">Réseau d\'adaptation de « '+esc(m.cand.nom||m.cand.id)+" », de l'antenne vers la source : "+
      esc(reseau(qm))+" — S11 pire "+nb(qm.s11_pire_db, 1)+" dB adapté, "+nb(qm.reseau.s11_pire_db_brut, 1)+" dB brut.</p>";
    if(e.phase==="fini"&&m){
      const v=e.reelle, qv=v&&v.resume;
      const t=typeof rechTailleEnCause==="function"?rechTailleEnCause(v&&v.ecarts?v:m.complet, rechSpecDe(e), RECH.carte):null;
      if(t)h+='<p class="rechNote"><b>⚠ '+esc(t.titre)+".</b> "+esc(t.texte)+"</p>";
      h+='<p class="rechNote">Vérification sur la carte réelle : '+(
        !v?"NON faite — "+esc(e.reelle_raison||"raison inconnue")+".":
        v.erreur?"en erreur — "+esc(v.erreur)+".":
        (v.conforme?"conforme":"NON conforme")+" (f₀ "+(qv.f0!=null?nb(qv.f0/1e6, 0):"–")+" MHz, S11 pire "+nb(qv.s11_pire_db, 1)+
        " dB"+(qv.reseau?" avec "+esc(reseau(qv)):"")+", efficacité "+(qv.rendement>0?nb(10*Math.log10(qv.rendement), 1):"–")+" dB)."+
        (qv.retouche?" Retouche mesurée : "+esc(qv.retouche)+".":"")+(qv.controle?" Contrôle : "+esc(qv.controle)+".":"")+(qv.repris?" Calcul "+esc(qv.repris)+".":"")+(qv.alerte?" <b>⚠ "+esc(qv.alerte)+".</b>":""))+"</p>";
    }
  }
  box.innerHTML=h;
}

window.addEventListener("DOMContentLoaded", function(){
  RECH.etat=rechEtatLire();
  /* Lancement demandé par l'adresse (?salve=...) : ne pas reprendre un calcul résiduel qui bloquerait la salve. */
  if(typeof location!=="undefined"&&/[?&]salve=/.test(location.search||"")){ rechSuspendre(); return; }
  // une recherche coupée par un rechargement reprend d'elle-même, au suivi de sa tâche
  if(RECH.etat&&RECH_ACTIVES.includes(RECH.etat.phase)){
    if(RECH.etat.tache&&RECH.carte){
      if(typeof rechOuvrir==="function")rechOuvrir();
      rechDerouler();
    }else rechSuspendre();
  }
});
