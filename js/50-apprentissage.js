"use strict";
/* ============================================================================
   L'APPRENTISSAGE — un petit modèle appris du journal des simulations
   ============================================================================
   CE QU'IL FAIT. Il apprend DE COMBIEN L'ESSAI RAPIDE SE TROMPE : un finaliste réaccordé
   d'après son essai rapide (maillage grossier) tombe, en simulation complète, à côté du centre
   de la bande — mesuré : un essai rapide annonçait 6089 MHz là où la simulation complète a vu
   4748 MHz. Le modèle prédit ce biais pour un candidat sur une carte, et la recherche vise
   d'autant à côté pour que la simulation complète tombe au centre.

   CE QU'IL NE FAIT PAS. Il n'écarte aucun candidat et ne juge rien : la simulation
   reste le juge, et la retouche mesurée rattrape une visée fausse. Une mauvaise
   prédiction coûte un calcul, pas un mauvais résultat.

   QUAND IL SERT. Jamais tant qu'il n'a pas fait ses preuves. Un modèle par motif,
   VALIDÉ EN LAISSANT UNE CARTE DE CÔTÉ à tour de rôle (il ne connaît pas la carte
   qu'il prédit) : il n'est actif que si, corrigé du biais prédit, l'écart restant est
   d'au moins 20 % plus petit que le biais lui-même (APPR_MARGE), avec au moins APPR_MIN_LIGNES finalistes de
   APPR_MIN_CARTES cartes. Partir de l'essai rapide plutôt que de rien : prédire la
   fréquence entière, mesuré sur 8 cartes de F inversé, faisait 33 % d'erreur contre 7,5 %.

   LE MODÈLE. Une loi de puissance par motif, ajustée par moindres carrés amortis :
   ln(f0 / visée) linéaire en ln du substrat, de la zone, de la carte, et de chaque
   cote du motif ; quelques dizaines de coefficients, calculés dans la page en une
   milliseconde, sans aucun service extérieur.
   shortcut: une loi de puissance, sans interaction entre traits ; passer à des
   arbres quand le journal aura quelques milliers de lignes et que l'erreur stagne.

   LES DONNÉES. `journal-simulations.jsonl` (42-recherche.js l'écrit). La fabrique
   (apprFabriquer) le remplit sans personne : des cartes tirées au hasard, une
   recherche entière sur chacune.
   ============================================================================ */
const APPR={lignes:null, cartes:{}, modeles:{}, fabrique:null, test:null, salve:null, sansModele:false, gele:false, surJournal:null, stopAttente:null, arretMsg:""};
const APPR_MIN_LIGNES=60, APPR_MIN_CARTES=20;     // par motif : premiers calculs complets de finalistes, cartes distinctes
/* Mesuré sur 300 tirages d'un biais que rien n'explique : « mieux que l'essai rapide » s'obtient
   par hasard une fois sur huit, à 12 comme à 30 cartes ; « 20 % de mieux » une fois sur seize à
   12 cartes, une sur 75 à 20, jamais à 30. Une fausse activation coûte une retouche. */
const APPR_MARGE=0.8;
const APPR_AMORTI=1;                               // l'amortissement des moindres carrés, traits réduits
const APPR_DISQUE_MIN=5*1024*1024*1024;            // 5 Go : sous ce seuil, toute salve s'arrête proprement

/* Générateur pseudo-aléatoire à graine (mulberry32), dans [0, 1[ : reproductible sans
   dépendance, même graine -> mêmes cartes. Sans graine entière, Math.random. */
function apprAlea(graine){
  if(graine==null||graine===""||!Number.isFinite(+graine))return Math.random;
  let a=(+graine)>>>0;
  return function(){
    a=(a+0x6D2B79F5)>>>0;
    let t=Math.imul(a^(a>>>15), 1|a);
    t=(t+Math.imul(t^(t>>>7), 61|t))^t;
    return ((t^(t>>>14))>>>0)/4294967296;
  };
}

/* Liste des types valides pour une salve (tableau ou chaîne séparée par des virgules),
   bornée à APPR_FABRIQUE et sans doublon. Vide ou absent : tous ceux de APPR_FABRIQUE. */
function apprTypesValides(types){
  const brut=Array.isArray(types)?types:typeof types==="string"?types.split(","):[];
  const vus=[], ok=new Set(APPR_FABRIQUE);
  brut.forEach(function(t){
    const k=String(t||"").trim().toLowerCase();
    if(ok.has(k)&&vus.indexOf(k)<0)vus.push(k);
  });
  return vus.length?vus:APPR_FABRIQUE.slice();
}

/* Garde-fou disque : interroge GET /api/openems avant une carte. Un raté réseau passager
   ne déclare pas le disque plein ; seuls des octets mesurés sous le seuil arrêtent la salve. */
async function apprDisqueVerifier(seuil){
  const min=seuil>0?seuil:APPR_DISQUE_MIN;
  if(typeof oeAppel!=="function"||typeof OE_ROUTE==="undefined")return {ok:true, octets:null, message:""};
  try{
    const e=await oeAppel(OE_ROUTE);
    const o=e&&typeof e.disque_libre_octets==="number"&&isFinite(e.disque_libre_octets)?e.disque_libre_octets:null;
    if(o!==null&&o<min){
      const go=v=>(v/1073741824).toFixed(1).replace(".", ",");
      return {ok:false, octets:o, message:"moins de "+Math.round(min/1073741824)+" Go libres sur le disque ("+go(o)+" Go restants)."};
    }
    return {ok:true, octets:o, message:""};
  }catch(_){
    return {ok:true, octets:null, message:""};
  }
}

/* Pause interruptible par « Arrêter » (rechArreter appelle APPR.stopAttente). */
function apprAttendre(ms){
  if(!(ms>0))return Promise.resolve();
  return new Promise(function(resolve){
    const id=setTimeout(function(){ APPR.stopAttente=null; resolve(); }, ms);
    APPR.stopAttente=function(){ clearTimeout(id); APPR.stopAttente=null; resolve(); };
  });
}

/* Les traits communs à tous les motifs : le substrat, la zone, la carte, la place. */
function apprTraitsCarte(carte, place){
  const R=rechRepere(carte), die=(carte.pile||[]).filter(c=>c.k==="die"&&c.ep>0);
  const h=die.reduce((s, c)=>s+c.ep, 0)||1, er=die.reduce((s, c)=>s+c.ep*(+c.er||1), 0)/h||1;
  /* l'antenne contre sa masse : le diélectrique entre les deux premiers cuivres (toute l'épaisseur en
     deux couches, 0,15 à 0,5 mm en multicouche) */
  const cus=(carte.pile||[]).map((c, i)=>c.k==="cu"?i:-1).filter(i=>i>=0);
  const h1=cus.length>1?carte.pile.slice(cus[0], cus[1]).filter(c=>c.k==="die").reduce((s, c)=>s+(c.ep||0), 0):h;
  /* la part de l'emprise que la masse couvre vraiment (1 : rectangle plein) */
  const aire=p=>Math.abs(p.reduce((s, a, i)=>s+a[0]*p[(i+1)%p.length][1]-p[(i+1)%p.length][0]*a[1], 0))/2;
  const masse=carte.masse?carte.masse.reduce((s, v)=>s+aire(v.o)-v.t.reduce((u, t)=>u+aire(t), 0), 0)/(carte.L*carte.W):1;
  const pos=place&&place.pos;
  return {"ln h":Math.log(h), "ln h masse":Math.log(h1||h), "ln er":Math.log(er), "ln zone long":Math.log(R.a), "ln zone prof":Math.log(R.p),
          "ln carte L":Math.log(carte.L), "ln carte W":Math.log(carte.W), "ln masse prof":Math.log(Math.max(R.masse, 0.1)), "masse":masse,
          "place":pos==="debut"?-1:pos==="fin"?1:0};
}
/* … plus les cotes du motif : ln d'une cote positive, 0 sinon (un drapeau éteint). */
function apprTraits(carte, cand){
  const t=apprTraitsCarte(carte, cand.place);
  Object.keys(cand.cotes||{}).forEach(function(k){
    const v=cand.cotes[k];
    if(typeof v==="number"&&isFinite(v))t["cote "+k]=v>0?Math.log(v):0;
  });
  return t;
}

/* MOINDRES CARRÉS AMORTIS sur des traits centrés-réduits. `X` : des objets {trait: valeur} ; `y` :
   la cible. → {noms, moy, ecart, w, b} ; prédire = b + Σ w·(x − moy)/ecart. Un trait constant
   (écart nul) ne pèse rien. */
function apprAjuster(X, y){
  const noms=[...new Set(X.flatMap(x=>Object.keys(x)))].sort(), n=X.length, d=noms.length;
  const col=j=>X.map(x=>+x[noms[j]]||0);
  const moy=noms.map((_, j)=>col(j).reduce((s, v)=>s+v, 0)/n);
  const ecart=noms.map((_, j)=>Math.sqrt(col(j).reduce((s, v)=>s+(v-moy[j])*(v-moy[j]), 0)/n));
  const b=y.reduce((s, v)=>s+v, 0)/n;
  const Z=X.map(x=>noms.map((k, j)=>ecart[j]>1e-9?((+x[k]||0)-moy[j])/ecart[j]:0));
  /* (ZᵀZ + αI) w = Zᵀ(y − b), par élimination de Gauss */
  const A=noms.map((_, i)=>noms.map((_, j)=>Z.reduce((s, z)=>s+z[i]*z[j], 0)+(i===j?APPR_AMORTI:0))
                           .concat(Z.reduce((s, z, k)=>s+z[i]*(y[k]-b), 0)));
  for(let i=0; i<d; i++){
    let p=i;
    for(let r=i+1; r<d; r++)if(Math.abs(A[r][i])>Math.abs(A[p][i]))p=r;
    [A[i], A[p]]=[A[p], A[i]];
    for(let r=0; r<d; r++){
      if(r===i)continue;
      const k=A[r][i]/A[i][i];
      for(let c=i; c<=d; c++)A[r][c]-=k*A[i][c];
    }
  }
  return {noms:noms, moy:moy, ecart:ecart, w:noms.map((_, i)=>A[i][d]/A[i][i]), b:b};
}
function apprEvaluer(m, x){
  return m.noms.reduce((s, k, j)=>s+(m.ecart[j]>1e-9?m.w[j]*((+x[k]||0)-m.moy[j])/m.ecart[j]:0), m.b);
}

/* Les exemples d'un motif, tirés du journal : le PREMIER calcul complet de chaque finaliste
   (aucune retouche encore), creux mesuré. `b` = ln(f0 / visée) : de combien le réaccord d'après
   l'essai rapide a manqué sa visée — le biais de l'essai rapide, ce que le modèle apprend.
   La visée est `vise` (le modèle l'a déplacée) ou, à défaut, le centre de la bande. */
function apprExemples(lignes, cartes, motif){
  return lignes.filter(l=>l.type==="simulation"&&l.phase==="complet"&&l.motif===motif&&!l.pas&&!l.sans_resonance&&l.f0>0&&cartes[l.carte]&&l.cotes)
    .map(function(l){
      try{
        return {x:apprTraits(cartes[l.carte], l), b:Math.log(l.f0/(l.vise||(l.f1+l.f2)/2)), carte:l.carte};
      }catch(_){ return null; }       // une carte du journal illisible ne casse pas l'apprentissage
    }).filter(Boolean);
}

/* LE PROCESSUS GAUSSIEN, second modèle, à côté de la loi de puissance : l'outil standard des
   modèles de substitution en conception d'antennes quand les simulations sont rares. Il ne suppose
   pas la forme de la loi (il capte qu'une cote compte plus sur une carte épaisse que sur une mince),
   et il sait où il ne sait pas : loin des cartes déjà vues, son incertitude grandit. Noyau gaussien
   sur les traits centrés-réduits, plus une constante (la moyenne du biais) et le bruit ; la portée
   et le bruit sont choisis sur une petite grille par la vraisemblance marginale.
   shortcut: tout le journal à chaque recherche, en n³ et six recherches de poids (0,1 s à 60
   finalistes, quelques secondes à 300) ; échantillonner, ou garder le modèle d'une carte à l'autre, au-delà. */
function apprReduire(X){
  const noms=[...new Set(X.flatMap(x=>Object.keys(x)))].sort(), n=X.length;
  const moy=noms.map(k=>X.reduce((s, x)=>s+(+x[k]||0), 0)/n);
  const ecart=noms.map((k, j)=>Math.sqrt(X.reduce((s, x)=>s+((+x[k]||0)-moy[j])**2, 0)/n));
  const z=x=>noms.map((k, j)=>ecart[j]>1e-9?((+x[k]||0)-moy[j])/ecart[j]:0);
  return {noms:noms, moy:moy, ecart:ecart, z:z};
}
function apprCholesky(A){
  const n=A.length, L=A.map(()=>new Float64Array(n));
  for(let i=0; i<n; i++)for(let j=0; j<=i; j++){
    let s=A[i][j];
    for(let k=0; k<j; k++)s-=L[i][k]*L[j][k];
    if(i===j){ if(!(s>0))return null; L[i][i]=Math.sqrt(s); }else L[i][j]=s/L[j][j];
  }
  return L;
}
function apprResoudre(L, b){                       // (L Lᵀ) x = b
  const n=L.length, y=new Float64Array(n), x=new Float64Array(n);
  for(let i=0; i<n; i++){ let s=b[i]; for(let k=0; k<i; k++)s-=L[i][k]*y[k]; y[i]=s/L[i][i]; }
  for(let i=n-1; i>=0; i--){ let s=y[i]; for(let k=i+1; k<n; k++)s-=L[k][i]*x[k]; x[i]=s/L[i][i]; }
  return x;
}
const APPR_GP_PORTEES=[0.5, 1, 2, 4], APPR_GP_BRUITS=[0.05, 0.2, 0.5, 1];   // × √d ; × la variance du biais
const APPR_GP_POIDS=[0, 0.25, 1, 4];                // le poids d'un trait dans la distance (0 : il ne compte pas)
/* La portée par trait (« ARD ») : un noyau qui pèse pareil tous les traits ne voit pas qu'une seule
   cote compte, noyée dans vingt autres. Mesuré : un biais en U selon une seule dimension de la
   carte, 7,3 % → 6,3 % sans poids par trait. Les poids se cherchent un trait à la fois, deux passes. */
function apprGP(X, y){
  const R=apprReduire(X), Z=X.map(R.z), n=y.length, d=Math.max(1, R.noms.length);
  const v=Math.max(1e-6, y.reduce((s, b)=>s+b*b, 0)/n);
  const D2=R.noms.map((_, k)=>Z.map(a=>Z.map(b=>(a[k]-b[k])**2)));          // par trait
  const essai=function(p, r, w){
    const l2=p*p*d, K=Z.map((_, i)=>Z.map(function(_, j){
      let q=0; for(let k=0; k<w.length; k++)if(w[k])q+=w[k]*D2[k][i][j];
      return v*Math.exp(-q/(2*l2))+v+(i===j?r*v:0);
    }));
    const L=apprCholesky(K);
    if(!L)return null;
    const a=apprResoudre(L, y);
    return {vm:-0.5*y.reduce((s, b, i)=>s+b*a[i], 0)-L.reduce((s, row, i)=>s+Math.log(row[i]), 0), l2:l2, p:p, r:r, w:w.slice(), L:L, a:a};
  };
  const mieux=(m, c)=>c&&(!m||c.vm>m.vm)?c:m;
  const grille=function(w){ let m=null; APPR_GP_PORTEES.forEach(p=>APPR_GP_BRUITS.forEach(r=>{ m=mieux(m, essai(p, r, w)); })); return m; };
  let m=grille(R.noms.map(()=>1));
  for(let passe=0; m&&passe<2; passe++)for(let k=0; k<d&&k<R.noms.length; k++)APPR_GP_POIDS.forEach(function(wk){
    if(wk===m.w[k])return;
    const w=m.w.slice(); w[k]=wk; m=mieux(m, essai(m.p, m.r, w));
  });
  m=m&&mieux(m, grille(m.w));
  return m&&Object.assign(m, {R:R, Z:Z, v:v});
}
/* → {b, sd} : le biais prédit et son incertitude (écart-type, en log). */
function apprGPPredire(m, x){
  const z=m.R.z(x), k=m.Z.map(zi=>m.v*Math.exp(-zi.reduce((s, a, j)=>s+m.w[j]*(a-z[j])**2, 0)/(2*m.l2))+m.v);
  const w=apprResoudre(m.L, k), varr=2*m.v-k.reduce((s, ki, i)=>s+ki*w[i], 0);
  return {b:k.reduce((s, ki, i)=>s+ki*m.a[i], 0), sd:Math.sqrt(Math.max(0, varr))};
}
/* L'examen du processus gaussien, en cinq groupes de cartes : chaque groupe est prédit par un
   processus gaussien qui ne l'a pas vu, POIDS COMPRIS. Mesuré : poids choisis avec toutes les
   cartes, un biais que rien n'explique passait l'examen une fois sur quatre (20 cartes). Cinq
   groupes plutôt qu'une carte à la fois : la recherche des poids coûte, refaite cinq fois.
   → Σ des écarts au carré. */
const APPR_GP_GROUPES=5;
function apprGPExamen(ex){
  const ids=[...new Set(ex.map(e=>e.carte))].sort();
  let se=0;
  for(let g=0; g<APPR_GP_GROUPES; g++){
    const caches=new Set(ids.filter((_, i)=>i%APPR_GP_GROUPES===g));
    const vus=ex.filter(e=>!caches.has(e.carte)), m=caches.size&&apprGP(vus.map(e=>e.x), vus.map(e=>e.b));
    if(!caches.size)continue;
    if(!m)return Infinity;
    ex.filter(e=>caches.has(e.carte)).forEach(e=>{ const d=e.b-apprGPPredire(m, e.x).b; se+=d*d; });
  }
  return se;
}

/* Le modèle d'un motif et sa validation. → {n, cartes, f, erreur, base, actif, raison} :
   `base` est l'écart-type (en %) du biais de l'essai rapide, `erreur` celui de ce qu'il en reste
   une fois corrigé du biais prédit — le modèle prédisant chaque carte SANS l'avoir vue. Il part
   donc de l'essai rapide et ne peut que le corriger : mesuré sur 8 cartes de F inversé, prédire
   la fréquence entière faisait 33 % d'erreur contre 7,5 % pour l'essai rapide.
   shortcut: une fois actif, ses propres visées entrent dans l'apprentissage comme les autres
   (b reste mesuré contre la visée) ; le désactiver s'il dérive, quand il aura servi sur de vraies cartes. */
function apprEntrainer(ex){
  const ids=[...new Set(ex.map(e=>e.carte))], m={n:ex.length, cartes:ids.length, actif:false, erreur:null, base:null};
  if(ex.length<APPR_MIN_LIGNES||ids.length<APPR_MIN_CARTES){
    m.manque=true;
    m.raison="il faut "+APPR_MIN_LIGNES+" finalistes simulés de "+APPR_MIN_CARTES+" cartes, il y en a "+ex.length+" de "+ids.length;
    return m;
  }
  let se=0, sb=0;
  ids.forEach(function(id){
    const dedans=ex.filter(e=>e.carte!==id), mf=apprAjuster(dedans.map(e=>e.x), dedans.map(e=>e.b));
    ex.filter(e=>e.carte===id).forEach(function(e){ const d=e.b-apprEvaluer(mf, e.x); se+=d*d; sb+=e.b*e.b; });
  });
  m.base=100*Math.sqrt(sb/ex.length);
  m.erreur_loi=100*Math.sqrt(se/ex.length);
  m.f=apprAjuster(ex.map(e=>e.x), ex.map(e=>e.b));
  /* LE SECOND MODÈLE, au même examen : le meilleur des deux sert pour ce type */
  const g=apprGP(ex.map(e=>e.x), ex.map(e=>e.b));
  m.erreur_gp=g?100*Math.sqrt(apprGPExamen(ex)/ex.length):null;
  if(g&&isFinite(m.erreur_gp)&&m.erreur_gp<m.erreur_loi){ m.genre="gp"; m.gp=g; m.erreur=m.erreur_gp; }
  else{ m.genre="loi"; m.erreur=m.erreur_loi; }
  m.actif=m.erreur<APPR_MARGE*m.base;
  m.raison=m.actif?"":"corrigé, il reste "+m.erreur.toFixed(1)+" % d'écart, pas 20 % de moins que l'essai rapide seul ("+m.base.toFixed(1)+" %)";
  return m;
}

/* Relit le journal et réentraîne tout. Figé (`APPR.gele`) pendant la salve de test,
   pour ne pas apprendre de ses propres cartes. Sans serveur de projets, ou journal vide : aucun modèle. */
async function apprCharger(){
  if(APPR.gele)return APPR;
  APPR.lignes=[]; APPR.cartes={}; APPR.modeles={};
  try{
    const r=await prjAppel(PRJ_ROUTE+"/journal");
    APPR.lignes=(r&&r.lignes)||[];
  }catch(_){ return APPR; }
  APPR.lignes.forEach(l=>{ if(l.type==="carte"&&l.carte)APPR.cartes[l.id]=l.carte; });
  /* tous les types que la fabrique sait nourrir, puis ceux que le journal connaît en plus */
  [...new Set(APPR_FABRIQUE.concat(APPR.lignes.filter(l=>l.type==="simulation"&&l.motif).map(l=>l.motif)))].forEach(function(motif){
    APPR.modeles[motif]=apprEntrainer(apprExemples(APPR.lignes, APPR.cartes, motif));
  });
  return APPR;
}

/* Le biais prédit de l'essai rapide pour ce candidat (ln f0 / visée), borné à × 1,6 comme une
   retouche, par celui des deux modèles que l'examen a retenu ; null si le modèle du motif n'est
   pas actif, ou si le processus gaussien est moins sûr de lui que l'essai rapide n'est dispersé. */
function apprBiais(carte, cand){
  const m=APPR.modeles[cand.motif];
  if(!m||!m.actif)return null;
  let b;
  if(m.genre==="gp"){
    /* loin des cartes déjà vues, il n'en sait pas plus que l'essai rapide : on garde sa visée */
    const p=apprGPPredire(m.gp, apprTraits(carte, cand));
    if(p.sd>m.base/100)return null;
    b=p.b;
  }else b=apprEvaluer(m.f, apprTraits(carte, cand));
  return Math.max(-Math.log(1.6), Math.min(Math.log(1.6), b));
}

/* LA VISÉE D'UN FINALISTE, corrigée par le modèle. `accorder(vise)` est le réaccord d'après
   l'essai rapide (42-recherche.js) : on réaccorde une fois au centre de la bande, on demande au
   modèle de combien ce finaliste-là manquerait, et on réaccorde en visant d'autant à côté.
   null — et la recherche garde le réaccord simple — si le modèle n'est pas actif pour ce motif,
   si le réaccord est refusé, ou si l'interrupteur `APPR.sansModele` est mis. */
function apprAccorder(cand, carte, spec, accorder){
  if(APPR.sansModele||typeof accorder!=="function")return null;
  const fc=(spec.f1+spec.f2)/2, c0=accorder(fc), b=c0?apprBiais(carte, c0):null;
  if(b==null)return null;
  const vise=fc*Math.exp(-b), n=accorder(vise), m=APPR.modeles[cand.motif];
  if(!n)return null;
  n.vise=vise; n.depart="modele";
  n.note=(n.note||cand.note||"")+" — visée à "+Math.round(vise/1e6)+" MHz par le modèle appris (l'essai rapide manque de "+
         (b>0?"+":"")+(100*b).toFixed(1)+" % ici, d'après "+m.n+" finalistes)";
  return n;
}

/* L'état, pour le panneau : ce que le journal contient et ce que chaque modèle vaut, type par type. */
function apprEtat(){
  if(APPR.fabrique)return "Fabrique de données : carte "+Math.min(APPR.fabrique.fait+1, APPR.fabrique.total)+" / "+APPR.fabrique.total+
    (APPR.fabrique.motif?" ("+apprNom(APPR.fabrique.motif)+")":"")+" — "+(APPR.fabrique.lignes||0)+" ligne(s) journalisée(s) — « Arrêter » l'interrompt.";
  if(APPR.test)return "Salve de test : carte "+Math.min(APPR.test.fait+1, Math.max(1, APPR.test.total))+" / "+APPR.test.total+
    (APPR.test.motif?" ("+apprNom(APPR.test.motif)+(APPR.test.passe?", passe "+APPR.test.passe:"")+")":"")+
    " — "+(APPR.test.lignes||0)+" ligne(s) journalisée(s) — « Arrêter » l'interrompt.";
  if(!APPR.lignes)return APPR.arretMsg||"";
  const sims=APPR.lignes.filter(l=>l.type==="simulation").length;
  return "Modèle appris : "+sims+" simulation(s) au journal. Un type d'antenne s'active à "+APPR_MIN_LIGNES+" finalistes simulés de "+APPR_MIN_CARTES+
    " cartes, s'il corrige l'essai rapide. "+Object.keys(APPR.modeles).map(function(k){
    const m=APPR.modeles[k];
    return apprNom(k)+" : "+(m.actif?"ACTIF, "+apprGenre(m)+" (sur une carte inconnue, l'essai rapide manque de "+m.base.toFixed(1)+" %, corrigé de "+m.erreur.toFixed(1)+" %)":
      m.manque?m.n+" de "+m.cartes+" carte(s)":"inactif — "+m.raison);
  }).join(" ; ")+"."+(APPR.arretMsg?" "+APPR.arretMsg:"");
}
function apprGenre(m){ return m.genre==="gp"?"processus gaussien":"loi de puissance"; }
function apprNom(k){ return (typeof RECH_NOMS!=="undefined"&&RECH_NOMS[k])||k; }

/* ============================================================================
   La fabrique de données
   ============================================================================ */
/* LES TYPES D'ANTENNE QUE LA FABRIQUE NOURRIT, dans l'ordre où elle les sert, et la zone qu'il
   faut à chacun : profondeur `p` et longueur `a` en longueurs d'onde, hauteur `h` en mm (un fil,
   un pavé), fréquence la plus basse tirée `fmin` (en dessous, la carte dépasserait 110 mm), la plus haute
   `fmax` (à 5 GHz une hélice n'a plus une spire et demie ; un patch céramique de 8 mm n'y
   résonnait pas — mesuré, −0,7 dB : il reste au GNSS et à 2,4 GHz, son usage).
   N'Y SONT PAS : la puce CMS (son rayonnant est un modèle générique, pas celui de la fiche) et
   les antennes de boîtier, film collé et métallisation (il leur faut le boîtier du produit). */
const APPR_FABRIQUE=["ifa", "mifa", "monopole", "fente", "brin", "helice", "patch"];
const APPR_ZONES={ifa:{p:[0.06, 0.14], a:[0.2, 0.45]}, mifa:{p:[0.06, 0.14], a:[0.2, 0.45]},
                  monopole:{p:[0.2, 0.3], a:[0.15, 0.4], fmin:2e9}, fente:{p:[0.08, 0.25], a:[0.2, 0.45]},
                  brin:{p:[0.1, 0.3], a:[0.3, 0.5], h:[6, 20], fmin:1.5e9}, helice:{p:[0.08, 0.2], a:[0.2, 0.4], h:[8, 20], fmin:1.5e9, fmax:3e9},
                  patch:{fmin:1.5e9, fmax:2.5e9}};
const APPR_PAR_TYPE=12;       // l'avance, en cartes, au-delà de laquelle un type qui ne s'active pas cède son tour

/* Une carte au hasard, en IPC-2581, TAILLÉE POUR UN TYPE D'ANTENNE (`motif`, F inversé à défaut) :
   deux couches FR-4, masse au dos — pleine, en retrait des bords, ou fendue près de l'antenne —,
   une zone d'antenne sur le bord du haut. Pour un patch, le pavé céramique est tiré avec elle
   (`patch`, à mettre au cahier des charges). `h` : un tirage dans [0, 1[ (Math.random, ou une
   suite fixe pour un banc).
   shortcut: des cartes rectangulaires, la zone sur un seul bord, FR-4 seulement ; élargir
   (cartes en L, autres bords, autres substrats) quand le modèle plafonne sur ces cas. */
const APPR_BANDES=[[2.4e9, 2.4835e9, 9], [5.15e9, 5.85e9, 6], [1.559e9, 1.61e9, 3], [863e6, 870e6, 2]];   // f1, f2, poids
function apprCarteHasard(h, motif){
  const entre=(a, b)=>a+(b-a)*h(), borne=(v, a, b)=>Math.min(b, Math.max(a, v)), mm=v=>+v.toFixed(1);
  const Z=APPR_ZONES[motif]||APPR_ZONES.ifa, bandes=APPR_BANDES.filter(b=>b[0]>=(Z.fmin||0)&&b[0]<=(Z.fmax||Infinity));
  let t=h()*bandes.reduce((s, b)=>s+b[2], 0);
  const bande=bandes.find(b=>(t-=b[2])<0)||bandes[0], lam=299792458/((bande[0]+bande[1])/2)*1000;
  let prof, long, haut=0, pave=null;
  if(motif==="patch"){
    /* le pavé : un carré un peu plus grand que la demi-onde dans la céramique */
    const erp=[20, 30, 40][Math.floor(h()*3)], cote=Math.ceil(lam/(2*Math.sqrt(erp))*entre(1.15, 1.4));
    pave={L:cote, W:cote, H:[2, 3, 4][Math.floor(h()*3)], er:erp};
    prof=mm(cote+entre(3, 6)); long=mm(cote+entre(2, 10)); haut=mm(pave.H+entre(1, 4));
  }else{
    prof=mm(borne(entre(Z.p[0], Z.p[1])*lam, 5, 60)); long=mm(borne(entre(Z.a[0], Z.a[1])*lam, 8, 110));
    if(Z.h)haut=mm(entre(Z.h[0], Z.h[1]));
  }
  const L=mm(borne(Math.max(entre(0.25, 0.7)*lam, long), 20, 110)), W=mm(borne(Math.max(entre(0.3, 0.8)*lam, prof*(Z.p&&Z.p[1]>0.14||pave?1.8:3)), 24, 110));
  prof=Math.min(prof, mm(W*0.6)); long=Math.min(long, L);
  const x1=[0, mm((L-long)/2), mm(L-long)][Math.floor(h()*3)];
  /* L'EMPILAGE : une carte sur deux en deux couches, de 0,4 à 1,6 mm (le tableau 3 de la note Cypress
     AN91445) ; l'autre en 4, 6 ou 8 couches du catalogue (APPR_EMPILAGES). `er` : celui du FR-4. */
  const ep2=[0.4, 0.8, 1.0, 1.2, 1.6][Math.floor(h()*5)], er=+entre(4.1, 4.6).toFixed(2);
  let te=h()-0.5;
  const mod=te>=0&&typeof conModeleEmpilage==="function"?conModeleEmpilage((APPR_EMPILAGES.find(e=>(te-=e[1])<0)||APPR_EMPILAGES[0])[0]):null;
  const pile=mod?{id:mod.id, cu:mod.cu, die:mod.die.map(function(d){
    const m=conDielectrique(d.mat);
    return d.mat==="fr4"?{ep:d.ep, er:er, df:0.02}:{ep:d.ep, er:m.er, df:m.df};
  })}:{id:"2c", cu:[0.035, 0.035], die:[{ep:ep2, er:er, df:0.02}]};
  const ep=+pile.die.reduce((s, d)=>s+d.ep, 0).toFixed(3);
  const rect=(a, b, c, d)=>[[a, b], [c, b], [c, d], [a, d]];
  const genre=h(), retrait=genre>=0.6?mm(entre(0.5, 3)):0;
  const masse=rect(retrait, 0, L-retrait, W);
  const trous=genre>=0.8?[rect(retrait, mm(W-prof-entre(3, 10)), mm(L*entre(0.4, 0.7)), 0)]:[];
  trous.forEach(function(f){ f[2][1]=f[3][1]=mm(f[0][1]+1); });           // une fente de 1 mm
  const nom="HASARD-"+Math.floor(h()*1e9).toString(36).toUpperCase();
  return {nom:nom, motif:motif||"ifa", f1:bande[0], f2:bande[1], L:L, W:W, ep:ep, er:er, patch:pave,
    couches:pile.cu.length, empilage:pile.id,
    zone:{x1:x1, y1:mm(W-prof), x2:mm(x1+long), y2:W, h:haut},
    xml:apprCarteXml(nom, L, W, pile, er, masse, trous)};
}
/* Les multicouches de la fabrique, pris au catalogue du mode conception (20-conception.js), et la
   part des cartes de chacun : l'antenne y travaille contre la couche 2, à 0,15–0,5 mm au lieu de
   toute l'épaisseur — la ligne d'alimentation et le court-circuit le sentent. */
const APPR_EMPILAGES=[["fr4-4c-16", 0.12], ["fr4-4c-10", 0.1], ["hyb-4c-16", 0.05], ["fr4-6c-16", 0.13], ["fr4-8c-16", 0.1]];

/* Le fichier IPC-2581 d'une carte : `ep` une épaisseur de FR-4 (deux couches, permittivité `er`,
   pertes 0,02) ou un empilage {cu:[épaisseurs], die:[{ep, er, df}]} ; la masse (`masse` : un contour
   [[x, y]…], `trous` : ses découpes) en couche 2, au net GND — la couche que la recherche prend pour
   masse (rechPileDeCarte). Aussi les cartes des antennes de référence (52-reference.js). */
function apprCarteXml(nom, L, W, ep, er, masse, trous){
  const P=typeof ep==="object"?ep:{cu:[0.035, 0.035], die:[{ep:ep, er:er, df:0.02}]}, n=P.cu.length;
  const rect=(a, b, c, d)=>[[a, b], [c, b], [c, d], [a, d]];
  const poly=(pts, b)=>"<"+b+'><PolyBegin x="'+pts[0][0]+'" y="'+pts[0][1]+'"/>'+
    pts.slice(1).concat([pts[0]]).map(p=>'<PolyStepSegment x="'+p[0]+'" y="'+p[1]+'"/>').join("")+"</"+b+">";
  const nomCu=i=>i===0?"TOP":i===n-1?"BOTTOM":"L"+(i+1);
  const tot=(P.die.reduce((s, d)=>s+d.ep, 0)+P.cu.reduce((s, c)=>s+c, 0)).toFixed(3);
  let couches="", pile="", seq=1;
  P.cu.forEach(function(c, i){
    couches+='<Layer name="'+nomCu(i)+'" layerFunction="'+(i===1?"PLANE":"SIGNAL")+'" side="'+(i===0?"TOP":i===n-1?"BOTTOM":"INTERNAL")+'" polarity="POSITIVE"/>';
    pile+='<StackupLayer layerOrGroupRef="'+nomCu(i)+'" thickness="'+c+'" sequence="'+(seq++)+'"/>';
    const d=P.die[i];
    if(!d||i===n-1)return;
    couches+='<Layer name="DIE'+(i+1)+'" layerFunction="DIELPREG" side="INTERNAL"/>';
    pile+='<StackupLayer layerOrGroupRef="DIE'+(i+1)+'" thickness="'+d.ep.toFixed(3)+'" sequence="'+(seq++)+'"><SpecRef id="DIE'+(i+1)+'_Dk"/><SpecRef id="DIE'+(i+1)+'_Df"/></StackupLayer>';
  });
  const specs=P.die.map((d, i)=>'<Spec name="DIE'+(i+1)+'_Dk"><Dielectric type="DIELECTRIC_CONSTANT"><Property value="'+d.er.toFixed(2)+'"/></Dielectric></Spec>'+
    '<Spec name="DIE'+(i+1)+'_Df"><Dielectric type="LOSS_TANGENT"><Property value="'+d.df.toFixed(3)+'"/></Dielectric></Spec>').join("");
  return '<?xml version="1.0" encoding="UTF-8"?><IPC-2581 revision="B" xmlns="http://webstds.ipc.org/2581"><Content roleRef="owner"><FunctionMode mode="USERDEF" level="1"/><StepRef name="'+nom+'"/></Content>'+
      '<Ecad name="'+nom+'"><CadHeader units="MILLIMETER">'+specs+'</CadHeader><CadData>'+couches+
      '<Stackup overallThickness="'+tot+'"><StackupGroup name="AllStackupLayers" thickness="'+tot+'">'+pile+'</StackupGroup></Stackup><Step name="'+nom+'"><Datum x="0" y="0"/><Profile>'+poly(rect(0, 0, L, W), "Polygon")+
      '</Profile><LogicalNet name="GND" netClass="GROUND"/><LayerFeature layerRef="'+nomCu(1)+'"><Set net="GND"><Features><Contour>'+poly(masse, "Polygon")+(trous||[]).map(f=>poly(f, "Cutout")).join("")+
      "</Contour></Features></Set></LayerFeature></Step></CadData></Ecad></IPC-2581>";
}

/* LE TYPE D'ANTENNE DE LA PROCHAINE CARTE : À TOUR DE RÔLE, pour que chaque type ait des données
   même si la fabrique s'arrête tôt — parmi ceux à qui il manque encore des simulations ou des
   cartes pour s'activer, le moins servi dans ce lancement (`faits` : cartes essayées par type),
   l'ordre de APPR_FABRIQUE départageant. Un type qui a essayé APPR_PAR_TYPE cartes de plus que
   le moins servi cède son tour (ses cartes ne résonnent pas, ou ne logent rien). Quand plus rien
   ne manque : le moins servi de tous, et la fabrique continue d'enrichir le journal. */
function apprTypeSuivant(faits, types){
  const liste=Array.isArray(types)&&types.length?types:APPR_FABRIQUE;
  const m=k=>APPR.modeles[k]||{n:0, cartes:0}, vu=k=>faits[k]||0;
  const moins=l=>l.slice().sort((a, b)=>vu(a)-vu(b)||liste.indexOf(a)-liste.indexOf(b))[0];
  const min=Math.min.apply(null, liste.map(vu));
  const manque=liste.filter(k=>(m(k).n<APPR_MIN_LIGNES||m(k).cartes<APPR_MIN_CARTES)&&vu(k)-min<APPR_PAR_TYPE);
  return moins(manque.length?manque:liste);
}

/* Charge une carte tirée au hasard et règle RECH pour la simuler sur ce seul motif,
   aux exigences d'usine (indépendantes de ce que l'utilisateur avait saisi au panneau). */
async function apprPreparerCarte(c, motif){
  await charger(new File([c.xml], c.nom+".xml", {type:"text/xml"}));
  RECH.zone=Object.assign({}, c.zone); RECH.etat=null; RECH.carte=null;
  Object.assign(RECH.spec, {s11_db:-10, rendement_db:-3, dir_max_dbi:null, gain_min_dbi:null, stricte:false, piste_min:0, piste_max:0,
                            f1:c.f1, f2:c.f2, protocole:"libre", budget_s:0, essais:6, finalistes:3, motifs:[motif],
                            client:typeof rechClientVide==="function"?rechClientVide():undefined, gain_portee:null,
                            technos:Object.keys(RECH_MOTIFS).filter(t=>RECH_MOTIFS[t].indexOf(motif)>=0)}, c.patch?{patch:c.patch}:{});
  if(typeof rechRendre==="function")rechRendre();
}

/* LA FABRIQUE : `n` cartes au hasard, chacune taillée pour un type d'antenne (apprTypeSuivant),
   une recherche entière sur chacune, sans limite de temps, de ce seul type : 6 essais rapides,
   3 finalistes — il faut des cartes différentes plus que des finalistes. Chaque calcul rejoint
   le journal. Elle REMPLACE la carte affichée et ferme le projet ouvert (une recherche écrirait
   dedans) : elle le dit et demande d'abord, sauf si `opts.confirmer === false` (lancement par
   l'adresse). `opts` : {graine, types, confirmer, pause_ms, seuil_disque}. « Arrêter » arrête
   la recherche en cours et la fabrique avec elle. Le cahier des charges est rendu à la fin. */
async function apprFabriquer(n, opts){
  n=Math.floor(+n);
  opts=opts||{};
  if(!(n>0)||APPR.fabrique||APPR.test||RECH_C.enCours)return null;
  if(opts.confirmer!==false&&!window.confirm("Fabriquer des données d'apprentissage : "+n+" carte(s) tirée(s) au hasard, une recherche complète sur chacune (5 à 20 minutes par carte, un seul type d'antenne).\n\n"+
                     "La carte affichée sera remplacée et le projet ouvert fermé : enregistrez d'abord votre travail.\n\nContinuer ?"))return null;
  const garde=JSON.stringify({spec:RECH.spec, zone:RECH.zone}), demander=window.confirm, faits={};
  const types=apprTypesValides(opts.types), h=apprAlea(opts.graine), pauseMs=opts.pause_ms!=null?opts.pause_ms:30000;
  let fait=0, arret="";
  APPR.arretMsg="";
  if(typeof RECH_UI!=="undefined")RECH_UI.msg="";
  if(typeof RECH_C!=="undefined")RECH_C.stop=false;
  APPR.fabrique={fait:0, total:n, motif:"", lignes:0, graine:opts.graine!=null?opts.graine:null, types:types};
  try{
    try{ await prjFermer(); }catch(_){}
    await apprCharger();
    window.confirm=()=>true;                         // la recherche demande confirmation à chaque lancement
    for(let tours=0; fait<n&&tours<3*n+10; tours++){
      if(RECH_C.stop){ arret="stop"; break; }
      const disque=await apprDisqueVerifier(opts.seuil_disque);
      if(!disque.ok){
        arret="disque";
        APPR.arretMsg="Fabrique arrêtée : "+disque.message;
        if(typeof RECH_UI!=="undefined")RECH_UI.msg=APPR.arretMsg;
        break;
      }
      const motif=apprTypeSuivant(faits, types), c=apprCarteHasard(h, motif);
      faits[motif]=(faits[motif]||0)+1;
      Object.assign(APPR.fabrique, {fait:fait, motif:motif});
      await apprPreparerCarte(c, motif);
      if(RECH_C.stop){ arret="stop"; break; }
      try{ await rechLancer(true); }catch(_){ continue; }        // le type ne loge pas sur cette carte : une autre
      if(RECH_C.stop){ arret="stop"; break; }                    // « Arrêter »
      /* Arrêtée sans qu'on le demande (suivi perdu : le serveur n'a plus répondu) : la carte ne
         compte pas, on souffle et on passe à la suivante — plutôt que de finir la nuit là. */
      if(!RECH.etat||RECH.etat.phase!=="fini"){ await apprAttendre(pauseMs); continue; }
      fait++;                                                    // rechLancer a relu le journal : apprTypeSuivant voit ce qui manque encore
      APPR.fabrique.fait=fait;
    }
    return {fait:fait, total:n, lignes:APPR.fabrique.lignes, arret:arret};
  }finally{
    window.confirm=demander;
    const g=JSON.parse(garde);
    RECH.spec=g.spec; RECH.zone=g.zone;
    APPR.fabrique=null;
    APPR.stopAttente=null;
    if(typeof rechGarder==="function")rechGarder();
    await apprCharger();
    if(typeof rechRendre==="function")rechRendre();
  }
}

/* ============================================================================
   La carte du cuivre autour de la zone — pour la seconde étape
   ============================================================================
   Quinze nombres ne disent pas ce qu'il y a AUTOUR de l'antenne. Cette grille le dit : sur
   APPR_GRILLE × APPR_GRILLE cases couvrant la zone élargie de sa profondeur, le nombre de
   couches où un versement du net de masse passe sous la case. Elle part au journal avec la
   carte, une fois par recherche ; AUCUN MODÈLE NE S'EN SERT ENCORE — il faudra bien plus de
   simulations sur de vraies cartes pour apprendre l'écart entre carte équivalente et carte
   réelle.
   LA MASSE SEULEMENT, et ce n'est pas un choix : sur la carte réelle l'outil ne simule que
   l'antenne et le net de masse. Une piste d'un autre net ou un connecteur près de l'antenne ne
   sont pas simulés, donc aucun modèle appris de ces simulations ne pourrait en dire l'effet.
   shortcut: les versements, pas les pistes de masse ; les ajouter quand un modèle s'en servira. */
const APPR_GRILLE=24;
function apprCuivre(carte){
  const m=typeof V!=="undefined"&&V?V.modele:null, n=typeof ANT!=="undefined"?ANT.netMasse:-1;
  if(!m||!(n>=0)||typeof CON!=="undefined"&&CON.actif)return null;
  const k=antKmm(), z=carte.zone, R=rechRepere(carte), marge=R.p;
  const x0=z.x1-marge, y0=z.y1-marge, pas=Math.max(z.x2-z.x1, z.y2-z.y1)+2*marge;
  /* parité des traversées, sur un contour à plat [x, y, x, y…] du document */
  const dans=function(c, x, y){
    let d=false;
    for(let i=0, j=c.length-2; i<c.length; j=i, i+=2)
      if((c[i+1]>y)!==(c[j+1]>y)&&x<(c[j]-c[i])*(y-c[i+1])/(c[j+1]-c[i+1])+c[i])d=!d;
    return d;
  };
  const plans=(m.plans||[]).filter(g=>g.n===n);
  const lignes=[];
  for(let j=0; j<APPR_GRILLE; j++){
    let l="";
    for(let i=0; i<APPR_GRILLE; i++){
      const x=(x0+(i+0.5)*pas/APPR_GRILLE+carte.origine[0])/k, y=(y0+(j+0.5)*pas/APPR_GRILLE+carte.origine[1])/k;
      l+=Math.min(9, new Set(plans.filter(g=>(g.g||[]).some(ct=>ct.o&&dans(ct.o, x, y)&&!(ct.t||[]).some(t=>dans(t, x, y)))).map(g=>g.c)).size);
    }
    lignes.push(l);
  }
  return {x0:+x0.toFixed(3), y0:+y0.toFixed(3), pas:+(pas/APPR_GRILLE).toFixed(4), lignes:lignes};
}
