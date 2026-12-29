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

   LE MODÈLE. Le plus simple d'abord : un décalage fixe par motif, la médiane des biais (une hélice et un
   brin tombent 2,6 % trop haut quelle que soit la carte). Sinon une loi de puissance par motif, ajustée par moindres carrés amortis :
   ln(f0 / visée) linéaire en ln du substrat, de la zone, de la carte, et de chaque
   cote du motif ; quelques dizaines de coefficients, calculés dans la page en une
   milliseconde, sans aucun service extérieur.
   shortcut: une loi de puissance, sans interaction entre traits ; passer à des
   arbres quand le journal aura quelques milliers de lignes et que l'erreur stagne.

   LES DONNÉES. `journal-simulations.jsonl` (42-recherche.js l'écrit). La fabrique
   (apprFabriquer) le remplit sans personne : des cartes tirées au hasard, une
   recherche entière sur chacune.
   ============================================================================ */
const APPR={lignes:null, cartes:{}, modeles:{}, memo:{}, fabrique:null, test:null, salve:null, sansModele:false, gele:false, surJournal:null, stopAttente:null, arretMsg:""};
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
/* CE QUE LA DEMANDE DU CLIENT CHANGE À LA PHYSIQUE — 0 : rien demandé. La main, le corps ou le métal
   sous la carte (1 contre elle, 0 au loin), la sortie de la puce, le boîtier, une ligne d'excitation
   tracée. `s` : le cahier des charges, ou une ligne du journal (même champ `client`, 42-recherche.js).
   Le reste de la demande n'est pas ici : bande, zone, empilage et cotes sont déjà des traits ; la
   technologie, les largeurs de piste et les règles du fabricant bornent les formes elles-mêmes
   (rechVariantes, rechTracer).
   shortcut: un boîtier est là ou non, sans sa distance ni sa matière ; les ajouter si l'examen plafonne. */
const APPR_DEMANDES=["main", "corps", "metal", "metal_bord", "metal_vis", "ln R port", "boitier", "piece metal", "metal taille", "ligne"];
/* LA PIÈCE MÉTALLIQUE LA PLUS PROCHE DE L'ANTENNE (pile, blindage, vis) : [1 contre la zone, 0 au loin ;
   sa plus grande longueur à plat / 50 mm]. Un boîtier métallique entoure la zone : 1, ce que la
   fabrique ne simule jamais — les modèles se taisent.
   shortcut: la boîte englobante, une seule pièce ; en compter plusieurs si l'examen plafonne. */
function apprMetal(carte){
  const z=carte.zone||{}, haut=(carte.pile||[]).reduce((s, c)=>s+(c.ep||0), 0), vide=(a, b, c, d)=>Math.max(0, c-b, a-d);
  let mieux=[0, 0];
  (carte.pieces||[]).forEach(function(p){
    const t=p.position||[0, 0, 0], r=p.rotation||[0, 0, 0], tous=(p.corps||[]).map(c=>c.boite).filter(Boolean);
    const ctr=[0, 1, 2].map(k=>(Math.min(...tous.map(b=>b[k]))+Math.max(...tous.map(b=>b[k+3])))/2);      // le pivot, comme rechCollision
    const R=r.some(v=>v)&&typeof antRotation==="function"?antRotation(r):[[1, 0, 0], [0, 1, 0], [0, 0, 1]];
    (p.corps||[]).filter(c=>c.matiere==="metal").forEach(function(c){
      if(!c.boite){ mieux=[1, 1]; return; }
      const e=[0, 1, 2].map(function(k){
        const v=[0, 1, 2, 3, 4, 5, 6, 7].map(i=>[0, 1, 2].reduce((s, j)=>s+R[k][j]*(c.boite[j+(i>>j&1?3:0)]-ctr[j]), 0)+ctr[k]+t[k]);
        return [Math.min(...v), Math.max(...v)];
      });
      const d=Math.hypot(vide(e[0][0], e[0][1], z.x1, z.x2), vide(e[1][0], e[1][1], z.y1, z.y2), vide(e[2][0], e[2][1], haut, haut+(z.h||0)));
      const pres=1/(1+d/5);
      if(pres>mieux[0])mieux=[pres, Math.max(e[0][1]-e[0][0], e[1][1]-e[1][0])/50];
    });
  });
  return mieux;
}
function apprTraitsDemande(carte, s){
  const dit=k=>{ const b=s&&s.client&&s.client[k]; return b&&!b.ignore?b:null; }, u=dit("usage"), r=dit("reseau");
  const corps=(carte.pieces||[]).flatMap(p=>p.corps||[]).filter(c=>c.matiere!=="ignore"), t={};
  APPR_DEMANDES.forEach(k=>{ t[k]=0; });
  if(u&&t[u.ou]===0)t[u.ou]=1/(1+Math.max(0, +u.dist||0)/5);
  if(r&&r.z>0)t["ln R port"]=Math.log(r.z/50);
  if(corps.some(c=>c.matiere!=="metal"))t.boitier=1;
  [t["piece metal"], t["metal taille"]]=apprMetal(carte);
  if(carte.zone&&carte.zone.ligne)t.ligne=1;
  return t;
}
/* UN MODÈLE SE TAIT DEVANT UNE DEMANDE QU'IL N'A PAS APPRISE : un trait resté à zéro dans tout
   l'apprentissage n'y pèse rien, et il répondrait comme si la main ou le métal n'existait pas. Connu :
   au moins APPR_VU cartes simulées avec, et une valeur dans ce qu'elles couvrent. */
const APPR_VU=4;
function apprVus(ex){
  const v={};
  APPR_DEMANDES.forEach(function(k){
    const l=ex.filter(e=>e.x[k]);
    v[k]={cartes:new Set(l.map(e=>e.carte)).size, min:Math.min(0, ...l.map(e=>e.x[k])), max:Math.max(0, ...l.map(e=>e.x[k]))};
  });
  return v;
}
function apprInconnues(m, carte, s){
  const t=apprTraitsDemande(carte, s);
  return APPR_DEMANDES.filter(k=>t[k]&&!(m.vus&&m.vus[k].cartes>=APPR_VU&&t[k]>=m.vus[k].min-0.1&&t[k]<=m.vus[k].max+0.1));
}
/* … plus les cotes du motif : ln d'une cote positive, 0 sinon (un drapeau éteint). */
function apprTraits(carte, cand, s){
  const t=Object.assign(apprTraitsCarte(carte, cand.place), apprTraitsDemande(carte, s));
  Object.keys(cand.cotes||{}).forEach(function(k){
    const v=cand.cotes[k];
    if(typeof v==="number"&&isFinite(v))t["cote "+k]=v>0?Math.log(v):0;
  });
  /* un patch résonne dans sa céramique : sans elle, l'exemple ne dit rien et la prédiction non plus */
  if(cand.motif==="patch"){
    const p=s&&s.patch;
    if(!p||!(p.H>0)||!(p.er>0))throw new Error("patch sans son pavé céramique");
    t["ln H pave"]=Math.log(p.H); t["ln er pave"]=Math.log(p.er);
  }
  return t;
}
/* LE PAVÉ DES PATCHS D'AVANT : le journal ne le notait pas, mais les essais rapides d'une carte sont taillés
   sur lui (rechPatchCote, × 1, 0,95 ou 1,05) et la fabrique n'en tire que neuf (APPR_PAVES), dont les
   côtés diffèrent d'au moins 0,01 mm. Mesuré sur les 7 cartes patch du journal : un seul pavé convient, et
   à toutes les cotes. `patch` {H, er}, sans L ni W, est ajouté aux lignes en mémoire ; un pavé qui ne se
   retrouve pas laisse la ligne telle quelle, et elle ne sert pas. */
const APPR_PAVES={er:[20, 30, 40], H:[2, 3, 4]};
function apprPaves(lignes){
  const sans=lignes.filter(l=>l.type==="simulation"&&l.motif==="patch"&&!l.patch&&l.cotes), par={};
  if(!sans.length||typeof rechPatchCote!=="function")return;
  sans.forEach(l=>{ if(l.phase==="rapide")(par[l.carte]=par[l.carte]||[]).push(l); });
  Object.keys(par).forEach(function(k){
    const f=(par[k][0].f1+par[k][0].f2)/2, bons=[];
    APPR_PAVES.er.forEach(er=>APPR_PAVES.H.forEach(function(H){
      const a=rechPatchCote(f, H, er);
      if(par[k].every(l=>[1, 0.95, 1.05].some(v=>Math.abs(l.cotes.a-a*v)<0.0015)))bons.push({H:H, er:er});
    }));
    if(bons.length===1)sans.forEach(l=>{ if(l.carte===k)l.patch=bons[0]; });
  });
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
   La visée : apprVisees. */
function apprExemples(lignes, cartes, motif){
  const l1=lignes.filter(l=>l.type==="simulation"&&l.motif===motif&&l.cotes), visee=apprVisees(l1);
  return l1.filter(l=>l.phase==="complet"&&!l.pas&&apprCreux(l)&&cartes[l.carte])
    .map(function(l){
      try{
        const v=visee(l);
        return v?{x:apprTraits(cartes[l.carte], l, l), b:Math.log(l.f0/v), carte:l.carte}:null;
      }catch(_){ return null; }       // une carte du journal illisible ne casse pas l'apprentissage
    }).filter(Boolean);
}
/* UN CREUX PEU PROFOND RESTE UNE RÉSONANCE. `sans_resonance` juge si l'antenne est utilisable (S11 sous
   −3 dB) ; une hélice courte (5 à 20 Ω) n'y arrive pas, et sa fréquence se lit pourtant très bien :
   12 hélices sur 20, 6 brins et 4 patchs étaient perdus pour l'apprentissage. Le creux compte s'il
   est à APPR_CREUX_DB sous les deux côtés de la courbe. Mesuré sur 33 simulations complètes sans
   résonance : 0 à 0,28 dB pour une courbe plate ou un bord de bande, 0,52 à 2,4 pour un vrai creux.
   Sous −3 dB et `sans_resonance` quand même : du cuivre ignoré par openEMS, l'antenne n'est pas entière. */
const APPR_CREUX_DB=0.4;
/* −1 ou 1 : le minimum est au premier ou au dernier point de la bande simulée. Ce n'est que le flanc du
   creux, la résonance est au-delà et f0 n'est que le bord ; 0 sinon. Prolonger la courbe par ses pôles
   (53-poles.js) a été essayé sur 49 courbes coupées exprès : 0,6 % d'erreur à 2 % du bord, 5 % à 10 % du
   bord, autant que le biais à apprendre. L'antenne est donc resimulée plus large (apprReprendreBord). */
function apprBord(l){
  const c=l.courbe, n=Array.isArray(c)?c.length:0, f=l.f0/1e6;
  if(n<3||!(f>0))return 0;
  const t=(c[1][0]-c[0][0])/5;
  return f<=c[0][0]+t?-1:f>=c[n-1][0]-t?1:0;
}
function apprCreux(l, bordAdmis){
  if(!(l.f0>0)||(!bordAdmis&&apprBord(l)))return false;
  if(!l.sans_resonance)return true;
  if(l.cuivre_ignore>0||!(l.s11_min_db>-3)||!Array.isArray(l.courbe)||l.courbe.length<3)return false;
  const v=l.courbe.map(p=>p[1]), m=Math.min(...v), i=v.indexOf(m);
  return Math.min(Math.max(...v.slice(0, i+1)), Math.max(...v.slice(i)))-m>=APPR_CREUX_DB;
}
/* CE QUE L'ESSAI RAPIDE ANNONÇAIT pour une simulation complète : `vise` (le modèle l'a déplacée) ou le
   centre de la bande si le finaliste a été réaccordé ; s'il ne l'a pas été (creux trop faible, zone
   pleine, court-circuit couché : mêmes cotes que son essai rapide), la fréquence que cet essai a lue.
   Mesuré sur 10 hélices non réaccordées : −11 à 0 % contre le centre de la bande, +3 à +7 % contre leur
   essai rapide, comme les hélices réaccordées. null : l'essai rapide n'a rien lu, il n'y a pas de biais. */
function apprVisees(lignes){
  const forme=l=>JSON.stringify([l.carte, l.cotes, l.place]), lien=l=>l.recherche&&l.id?l.recherche+"|"+String(l.id).replace(/[rs]+$/, ""):null;
  const memes={}, parents={};
  lignes.forEach(l=>{ if(l.phase==="rapide"){ memes[forme(l)]=l; if(lien(l))parents[lien(l)]=l; } });
  return function(l){
    const q=memes[forme(l)], p=q||parents[lien(l)];
    /* réaccordé sur un essai rapide au bord de sa bande : la recherche a visé d'après ce bord, l'écart se mesure pareil */
    return p&&!apprCreux(p, !q)?null:q?q.f0:l.vise||(l.f1+l.f2)/2;
  };
}

/* LE PROCESSUS GAUSSIEN, second modèle, à côté de la loi de puissance : l'outil standard des
   modèles de substitution en conception d'antennes quand les simulations sont rares. Il ne suppose
   pas la forme de la loi (il capte qu'une cote compte plus sur une carte épaisse que sur une mince),
   et il sait où il ne sait pas : loin des cartes déjà vues, son incertitude grandit. Noyau gaussien
   sur les traits centrés-réduits, plus une constante (la moyenne du biais) et le bruit ; la portée
   et le bruit sont choisis sur une petite grille par la vraisemblance marginale.
   Coût : les réglages sur 120 exemples au plus, et seul un type qui a reçu des simulations est
   réentraîné (apprCharger). */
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
/* Le noyau posé sur des exemples : `Z` leurs traits réduits, `Y` leurs sorties réduites (une colonne
   par sortie), `o` = {l2, r, w}. PLUSIEURS SORTIES partagent le même noyau : une seule
   factorisation pour les huit nombres d'une courbe (53-poles.js). `Q` : les distances pesées
   (triangle du bas), si elles sont déjà faites. */
function apprGPDistances(Z, w){
  const actifs=w.map((_, k)=>k).filter(k=>w[k]);
  return Z.map(function(a, i){
    const l=new Float64Array(i+1);
    for(let j=0; j<i; j++){ let q=0; for(const k of actifs)q+=w[k]*(a[k]-Z[j][k])**2; l[j]=q; }
    return l;
  });
}
function apprGPPoser(Z, Y, o, Q){
  Q=Q||apprGPDistances(Z, o.w);
  const c=-1/(2*o.l2), L=apprCholesky(Q.map(function(l, i){ const r=l.map(q=>Math.exp(q*c)+1); r[i]=2+o.r; return r; }));
  if(!L)return null;
  const a=Y.map(y=>apprResoudre(L, y)), det=L.reduce((s, row, i)=>s+Math.log(row[i]), 0);
  return Object.assign({}, o, {Z:Z, L:L, a:a, vm:Y.reduce((t, y, c)=>t-0.5*y.reduce((s, b, i)=>s+b*a[c][i], 0)-det, 0)});
}
/* `y` : un nombre par exemple, ou un tableau de nombres (plusieurs sorties). LES RÉGLAGES SE
   CHERCHENT SUR APPR_GP_REGLAGE EXEMPLES AU PLUS, régulièrement pris : c'est la recherche des poids
   (près de deux cents noyaux) qui coûte, pas le modèle, posé ensuite sur tous les exemples. */
const APPR_GP_REGLAGE=120;
function apprGP(X, y){
  const plusieurs=Array.isArray(y[0]), cols=plusieurs?y[0].map((_, c)=>y.map(l=>l[c])):[y];
  const R=apprReduire(X), Z=X.map(R.z), n=y.length, d=Math.max(1, R.noms.length);
  const ech=cols.map(c=>Math.sqrt(Math.max(1e-6, c.reduce((s, b)=>s+b*b, 0)/n))), Y=cols.map((c, i)=>c.map(b=>b/ech[i]));
  const pas=Math.max(1, n/APPR_GP_REGLAGE), pris=[];
  for(let i=0; i<n; i+=pas)pris.push(Math.floor(i));
  const Zr=pris.map(i=>Z[i]), Yr=Y.map(c=>pris.map(i=>c[i]));
  const essai=(p, r, w, Q)=>apprGPPoser(Zr, Yr, {l2:p*p*d, p:p, r:r, w:w.slice()}, Q);
  const mieux=(m, c)=>c&&(!m||c.vm>m.vm)?c:m;
  const grille=function(w, Q){ let m=null; APPR_GP_PORTEES.forEach(p=>APPR_GP_BRUITS.forEach(r=>{ m=mieux(m, essai(p, r, w, Q)); })); return m; };
  let Q=apprGPDistances(Zr, R.noms.map(()=>1)), m=grille(R.noms.map(()=>1), Q);
  for(let passe=0; m&&passe<2; passe++)for(let k=0; k<d&&k<R.noms.length; k++){
    if(!(R.ecart[k]>1e-9))continue;                    // un trait constant ne change aucune distance
    const depuis=m.w[k], Q0=Q, glisse=dw=>Q0.map((l, i)=>l.map((q, j)=>q+dw*(Zr[i][k]-Zr[j][k])**2));
    APPR_GP_POIDS.forEach(function(wk){
      if(wk===depuis)return;
      const w=m.w.slice(), Qk=glisse(wk-depuis); w[k]=wk;
      const c=essai(m.p, m.r, w, Qk);
      if(mieux(m, c)===c&&c){ m=c; Q=Qk; }
    });
  }
  m=m&&mieux(m, grille(m.w, apprGPDistances(Zr, m.w)));
  if(m&&pris.length<n)m=apprGPPoser(Z, Y, {l2:m.l2, p:m.p, r:m.r, w:m.w});
  return m&&Object.assign(m, {R:R, Y:Y, ech:ech, plusieurs:plusieurs});
}
/* Le même modèle, réglages gardés, avec quelques exemples de plus (les essais de la carte en cours). */
function apprGPAvec(m, X, y){
  if(!X.length)return m;
  const n=apprGPPoser(m.Z.concat(X.map(m.R.z)), m.Y.map((c, i)=>c.concat(y.map(v=>(m.plusieurs?v[i]:v)/m.ech[i]))), {l2:m.l2, p:m.p, r:m.r, w:m.w});
  return n?Object.assign({}, m, n, {Y:m.Y}):m;
}
/* → {b, sd} : la valeur prédite et son incertitude (écart-type) ; des tableaux à plusieurs sorties. */
function apprGPPredire(m, x){
  const z=m.R.z(x), k=m.Z.map(zi=>Math.exp(-zi.reduce((s, a, j)=>s+m.w[j]*(a-z[j])**2, 0)/(2*m.l2))+1);
  const w=apprResoudre(m.L, k), sd=Math.sqrt(Math.max(0, 2-k.reduce((s, ki, i)=>s+ki*w[i], 0)));
  const b=m.a.map((a, c)=>m.ech[c]*k.reduce((s, ki, i)=>s+ki*a[i], 0));
  return m.plusieurs?{b:b, sd:m.ech.map(e=>e*sd)}:{b:b[0], sd:m.ech[0]*sd};
}
/* L'examen du processus gaussien, en cinq groupes de cartes : chaque groupe est prédit par un
   processus gaussien qui ne l'a pas vu, POIDS COMPRIS. Mesuré : poids choisis avec toutes les
   cartes, un biais que rien n'explique passait l'examen une fois sur quatre (20 cartes). Cinq
   groupes plutôt qu'une carte à la fois : la recherche des poids coûte, refaite cinq fois.
   → les écarts, un par exemple. */
const APPR_GP_GROUPES=5;
/* `juger(caches, m)` : les exemples d'un groupe et le modèle qui ne les a pas vus ; false si un groupe ne s'ajuste pas. */
function apprGPGroupes(ex, juger){
  const ids=[...new Set(ex.map(e=>e.carte))].sort();
  for(let g=0; g<APPR_GP_GROUPES; g++){
    const caches=new Set(ids.filter((_, i)=>i%APPR_GP_GROUPES===g));
    if(!caches.size)continue;
    const vus=ex.filter(e=>!caches.has(e.carte)), m=vus.length&&apprGP(vus.map(e=>e.x), vus.map(e=>e.b));
    if(!m)return false;
    juger(ex.filter(e=>caches.has(e.carte)), m);
  }
  return true;
}
function apprGPExamen(ex){
  const r=[];
  return apprGPGroupes(ex, (l, m)=>l.forEach(e=>r.push(e.b-apprGPPredire(m, e.x).b)))?r:null;
}

/* L'écart type (%) d'une liste d'écarts, chacun compté pour `borne` au plus. */
function apprRms(r, borne){ return 100*Math.sqrt(r.reduce((s, d)=>s+Math.min(Math.abs(d), borne)**2, 0)/r.length); }
function apprMediane(a){ const s=a.slice().sort((x, y)=>x-y), n=s.length>>1; return s.length%2?s[n]:(s[n-1]+s[n])/2; }
/* UN CAS ABERRANT NE DÉCIDE PAS SEUL. Au-delà de 15 % la simulation complète a trouvé une autre
   résonance que l'essai rapide : aucune correction n'y peut rien, la retouche s'en charge. Mesuré sur la
   fabrique du 27/12/2026 : 1 hélice sur 79, à −26 %, cachait un gain de 25 % (même verdict pour une borne
   de 10 ou 20 %). LE DÉCALAGE FIXE SEUL y a droit : avec des dizaines de coefficients, les deux autres
   s'activaient à tort 14 fois sur 100 sur des biais de ± 20 % tirés au hasard, contre 2 sans borne. Et il
   ne doit pas perdre sur les écarts entiers. */
const APPR_BORNE=0.15;
/* Le modèle d'un motif et sa validation. → {n, cartes, f, erreur, base, actif, raison} :
   `base` est l'écart-type (en %) du biais de l'essai rapide, `erreur` celui de ce qu'il en reste
   une fois corrigé du biais prédit — le modèle prédisant chaque carte SANS l'avoir vue. Il part
   donc de l'essai rapide et ne peut que le corriger : mesuré sur 8 cartes de F inversé, prédire
   la fréquence entière faisait 33 % d'erreur contre 7,5 % pour l'essai rapide.
   shortcut: une fois actif, ses propres visées entrent dans l'apprentissage comme les autres
   (b reste mesuré contre la visée) ; le désactiver s'il dérive, quand il aura servi sur de vraies cartes. */
function apprEntrainer(ex){
  const ids=[...new Set(ex.map(e=>e.carte))], m={n:ex.length, cartes:ids.length, vus:apprVus(ex), actif:false, erreur:null, base:null};
  if(ex.length<APPR_MIN_LIGNES||ids.length<APPR_MIN_CARTES){
    m.manque=true;
    m.raison="il faut "+APPR_MIN_LIGNES+" finalistes simulés de "+APPR_MIN_CARTES+" cartes, il y en a "+ex.length+" de "+ids.length;
    return m;
  }
  const sans=[], fixe=[], loi=[];
  ids.forEach(function(id){
    const dedans=ex.filter(e=>e.carte!==id), y=dedans.map(e=>e.b), mf=apprAjuster(dedans.map(e=>e.x), y), md=apprMediane(y);
    ex.filter(e=>e.carte===id).forEach(function(e){ sans.push(e.b); fixe.push(e.b-md); loi.push(e.b-apprEvaluer(mf, e.x)); });
  });
  m.f=apprAjuster(ex.map(e=>e.x), ex.map(e=>e.b));
  m.decalage=apprMediane(ex.map(e=>e.b));
  /* LES TROIS MODÈLES au même examen : le meilleur de ceux qui passent sert pour ce type */
  const g=apprGP(ex.map(e=>e.x), ex.map(e=>e.b)), gp=g&&apprGPExamen(ex);
  m.gp=g;
  const notes=[["decalage", fixe, APPR_BORNE], ["loi", loi, Infinity], ["gp", gp, Infinity]].filter(q=>q[1]).map(function(q){
    const e=apprRms(q[1], q[2]), base=apprRms(sans, q[2]);
    m["erreur_"+q[0]]=e;
    return {genre:q[0], erreur:e, base:base, actif:e<APPR_MARGE*base&&apprRms(q[1], Infinity)<apprRms(sans, Infinity)};
  }).sort((a, b)=>b.actif-a.actif||a.erreur/a.base-b.erreur/b.base);
  Object.assign(m, notes[0]);
  m.raison=m.actif?"":"corrigé, il reste "+m.erreur.toFixed(1)+" % d'écart, pas 20 % de moins que l'essai rapide seul ("+m.base.toFixed(1)+" %)";
  return m;
}

/* Le début et la fin d'un examen, communs aux modèles de la courbe (53-poles.js) et du choix des
   essais (54-bayes.js) : mêmes minimums de données, même marge de 20 %. */
function apprManque(ex){
  const m={n:ex.length, cartes:new Set(ex.map(e=>e.carte)).size, vus:apprVus(ex), actif:false, erreur:null, base:null, raison:""};
  if(ex.length<APPR_MIN_LIGNES||m.cartes<APPR_MIN_CARTES){
    m.manque=true;
    m.raison="il faut "+APPR_MIN_LIGNES+" exemples de "+APPR_MIN_CARTES+" cartes, il y en a "+m.n+" de "+m.cartes;
  }
  return m;
}
function apprJuger(m, unite){
  m.actif=m.erreur<APPR_MARGE*m.base;
  m.raison=m.actif?"":"il reste "+(isFinite(m.erreur)?m.erreur.toFixed(1):"—")+" "+unite+" d'écart, pas 20 % de moins que sans lui ("+m.base.toFixed(1)+" "+unite+")";
  return m;
}

/* Relit le journal et réentraîne tout. Figé (`APPR.gele`) pendant la salve de test,
   pour ne pas apprendre de ses propres cartes. Sans serveur de projets, ou journal vide : aucun modèle. */
/* Une simulation refaite à l'identique (même carte, même forme, même résultat ; seules l'heure et la
   durée changent) ne compte qu'une fois : la carte réelle testée trois fois sur le Mac le 18/12 pesait
   triple. Une même forme posée ailleurs, ou un résultat qui change, reste une ligne à part. */
function apprSansDoublons(lignes){
  const vus=new Set();
  return lignes.filter(function(l){
    const {date, duree_s, ...reste}=l, k=JSON.stringify(reste);
    return vus.has(k)?false:(vus.add(k), true);
  });
}
/* SEULES APPRENNENT LES LIGNES DE LA MAILLE ACTUELLE. Le modèle prédit de combien l'essai rapide se
   trompe : mélanger deux mailles, c'est lui apprendre l'écart entre deux outils. La maille du 25/12/2026
   change les 945 essais rapides du journal d'avant, donc tous ses exemples (donnees/LISEZMOI.md).
   Et une antenne à qui il manque un via n'apprend rien : sans son court-circuit, un F inversé résonne ailleurs.
   Le même nombre que MAILLE, modele/src/modele/maillage.rs. */
const APPR_MAILLE=7;
/* La 7 n'a déplacé que la maille des fentes (80 grilles comparées, 7 types) : les autres types gardent leurs lignes de la 6. */
const APPR_MAILLE_AUTRES=6;
function apprEntiere(l){ return l.v>=(l.motif==="fente"?APPR_MAILLE:APPR_MAILLE_AUTRES)&&!(l.vias_perdus>0); }
async function apprCharger(){
  if(APPR.gele)return APPR;
  APPR.lignes=[]; APPR.cartes={}; APPR.modeles={};
  try{
    const r=await prjAppel(PRJ_ROUTE+"/journal");
    APPR.lignes=apprSansDoublons(((r&&r.lignes)||[]).filter(apprEntiere));
  }catch(_){ return APPR; }
  APPR.lignes.forEach(l=>{ if(l.type==="carte"&&l.carte)APPR.cartes[l.id]=l.carte; });
  apprPaves(APPR.lignes);
  /* tous les types que la fabrique sait nourrir, puis ceux que le journal connaît en plus.
     UN TYPE N'EST RÉENTRAÎNÉ QUE SI SES LIGNES ONT CHANGÉ : la fabrique relit le journal à chaque
     carte, qui n'en nourrit qu'un. Et la page respire entre deux types. */
  const par={}, lignes=APPR.lignes, modeles={};
  lignes.forEach(l=>{ if(l.type==="simulation"&&l.motif)(par[l.motif]=par[l.motif]||[]).push(l); });
  for(const motif of new Set(APPR_FABRIQUE.concat(Object.keys(par)))){
    const l=par[motif]||[], cle=[l.length, l.reduce((s, x)=>s+(x.f0||0), 0), l.reduce((s, x)=>s+(x.s11_pire_db||0), 0), l.filter(x=>APPR.cartes[x.carte]).length, l.filter(x=>x.s).length].join("|");
    let g=APPR.memo[motif];
    if(!g||g.cle!==cle){
      const m=apprEntrainer(apprExemples(l, APPR.cartes, motif));
      if(typeof polEntrainer==="function")m.courbe=polEntrainer(polExemples(l, APPR.cartes, motif));
      if(typeof bayEntrainer==="function")m.choix=bayEntrainer(bayExemples(l, APPR.cartes, motif));
      g=APPR.memo[motif]={cle:cle, m:m};
      await new Promise(r=>setTimeout(r, 0));
    }
    modeles[motif]=g.m;
  }
  APPR.modeles=modeles;
  return APPR;
}

/* Le biais prédit de l'essai rapide pour ce candidat (ln f0 / visée), borné à × 1,6 comme une
   retouche, par celui des trois modèles que l'examen a retenu ; null si le modèle du motif n'est
   pas actif, si la demande `s` sort de ce qu'il a appris, ou si le processus gaussien est moins sûr de
   lui que l'essai rapide n'est dispersé. */
function apprBiais(carte, cand, s){
  const m=APPR.modeles[cand.motif];
  if(!m||!m.actif||apprInconnues(m, carte, s).length)return null;
  let b;
  if(m.genre==="gp"){
    /* loin des cartes déjà vues, il n'en sait pas plus que l'essai rapide : on garde sa visée */
    const p=apprGPPredire(m.gp, apprTraits(carte, cand, s));
    if(p.sd>m.base/100)return null;
    b=p.b;
  }else b=m.genre==="decalage"?m.decalage:apprEvaluer(m.f, apprTraits(carte, cand, s));
  return Math.max(-Math.log(1.6), Math.min(Math.log(1.6), b));
}

/* LA VISÉE D'UN FINALISTE, corrigée par le modèle. `accorder(vise)` est le réaccord d'après
   l'essai rapide (42-recherche.js) : on réaccorde une fois au centre de la bande, on demande au
   modèle de combien ce finaliste-là manquerait, et on réaccorde en visant d'autant à côté.
   null — et la recherche garde le réaccord simple — si le modèle n'est pas actif pour ce motif,
   si le réaccord est refusé, ou si l'interrupteur `APPR.sansModele` est mis. */
function apprAccorder(cand, carte, spec, accorder){
  if(APPR.sansModele||typeof accorder!=="function")return null;
  const fc=(spec.f1+spec.f2)/2, c0=accorder(fc), b=c0?apprBiais(carte, c0, spec):null;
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
      m.manque?m.n+" de "+m.cartes+" carte(s)":"inactif — "+m.raison)+
      [["courbe prédite", m.courbe], ["choix des essais", m.choix]].filter(q=>q[1]&&q[1].actif)
        .map(q=>", "+q[0]+" ACTIF ("+q[1].base.toFixed(1)+" → "+q[1].erreur.toFixed(1)+" dB)").join("");
  }).join(" ; ")+"."+(APPR.arretMsg?" "+APPR.arretMsg:"");
}
function apprGenre(m){ return {gp:"processus gaussien", decalage:"décalage fixe"}[m.genre]||"loi de puissance"; }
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
    const erp=APPR_PAVES.er[Math.floor(h()*3)], cote=Math.ceil(lam/(2*Math.sqrt(erp))*entre(1.15, 1.4));
    pave={L:cote, W:cote, H:APPR_PAVES.H[Math.floor(h()*3)], er:erp};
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
  return {nom:nom, demande:apprDemandeHasard(h, motif||"ifa", haut, L, mm(W-prof), bande[0]), motif:motif||"ifa", f1:bande[0], f2:bande[1], L:L, W:W, ep:ep, er:er, patch:pave,
    couches:pile.cu.length, empilage:pile.id,
    zone:{x1:x1, y1:mm(W-prof), x2:mm(x1+long), y2:W, h:haut},
    xml:apprCarteXml(nom, L, W, pile, er, masse, trous)};
}
/* LA DEMANDE DU CLIENT, tirée avec la carte : sans elle les modèles n'apprendraient que des cartes nues,
   et se tairaient dès qu'un client parle d'une main ou d'un boîtier (apprInconnues). Une carte sur trois
   a un boîtier plastique, 55 % un usage (main, corps, métal, métal que l'antenne dépasse, avec ou sans vis), une sur quatre une puce qui n'est pas à
   50 Ω, une antenne imprimée sur trois une largeur de piste imposée, et trois sur dix une pile ou un
   blindage métallique. `haut` : la hauteur de la zone ; `L`, `y1` : la carte sous la zone, en mm.
   Deux fois moins de boîtiers au-dessus de 4 GHz (`f1`) : mesuré, il y triple les cellules (6 millions). */
function apprDemandeHasard(h, motif, haut, L, y1, f1){
  const entre=(a, b)=>+(a+(b-a)*h()).toFixed(1), d={client:{}, piste_min:0, piste_max:0, boitier:null, metal:null};
  const b=h()<(f1>4e9?0.16:0.33)?{jeu:entre(0.5, 3), dessus:entre(haut+1, haut+7), dessous:entre(2, 6), ep:entre(1, 2.5), matiere:["abs", "pc", "pa66"][Math.floor(h()*3)]}:null;
  d.boitier=b;
  const u=h();
  /* la main est au plus près contre la paroi du boîtier */
  if(u<0.55)d.client.usage={ignore:false, ou:["main", "corps", "metal"][Math.floor(u/0.15)]||(u<0.5?"metal_bord":"metal_vis"), dist:+((b?b.dessous+b.ep:1)+8*h()).toFixed(1)};
  if(h()<0.25)d.client.reseau={ignore:false, place:"oui", z:[25, 35, 75, 100][Math.floor(h()*4)]};
  if(h()<0.3)d.metal=apprMetalHasard(h, motif, L, y1, !!d.client.usage);
  if(b&&d.metal)b[d.metal.cote]=Math.max(b[d.metal.cote], d.metal.h+1.5);
  const p=h();
  if(["ifa", "mifa", "monopole"].indexOf(motif)>=0){
    if(p<0.2)d.piste_min=entre(0.8, 2);
    else if(p<0.33)d.piste_max=entre(0.4, 0.8);
  }
  return d;
}
/* Une pile du catalogue (33-pieces.js) ou un blindage, à plat sur la carte, à 3–18 mm de la zone (7 au
   moins d'un monopôle, dont la ligne d'alimentation descend sur la carte) ; dessous une fois sur deux,
   sauf si la main ou le métal du client y sont déjà. null : rien ne loge. */
function apprMetalHasard(h, motif, L, y1, dessousPris){
  const entre=(a, b)=>+(a+(b-a)*h()).toFixed(1), min=motif==="monopole"?7:3, place=y1-Math.min(entre(min, 18), Math.max(min, y1-8));
  const piles=(typeof ANT_PILES!=="undefined"?Object.keys(ANT_PILES):[]).map(function(k){ const q=ANT_PILES[k], b=q.boite;
    return {pile:k, a:b?b[0]:q.axe==="z"?q.d:q.h, b:b?b[1]:q.d, h:b?b[2]:q.axe==="z"?q.h:q.d}; }).filter(q=>q.a<=L&&q.b<=place);
  const veut=h()<0.6, i=Math.floor(h()*piles.length), cote=h()<0.5&&!dessousPris?"dessous":"dessus";
  if(place<5||L<8)return null;
  const q=veut&&piles.length?piles[i]:{pile:null, a:Math.min(entre(8, 25), L), b:Math.min(entre(5, 20), place), h:entre(1.5, 4)};
  return Object.assign({}, q, {cote:cote, x:+(q.a/2+(L-q.a)*h()).toFixed(1), y:+(place-q.b/2).toFixed(2)});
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
   même si la fabrique s'arrête tôt — parmi ceux dont le modèle n'est pas actif (trop peu de
   simulations ou de cartes, ou examen raté : le F inversé, 72 exemples de 25 cartes), le moins servi dans ce lancement
   (`faits` : cartes essayées par type), l'ordre de APPR_FABRIQUE départageant. Un type qui a essayé APPR_PAR_TYPE cartes de plus que
   le moins servi cède son tour (ses cartes ne résonnent pas, ou ne logent rien). Quand plus rien
   ne manque : le moins servi de tous, et la fabrique continue d'enrichir le journal. */
function apprTypeSuivant(faits, types){
  const liste=Array.isArray(types)&&types.length?types:APPR_FABRIQUE;
  /* le modèle le moins servi du type commande : celui de la courbe part de zéro (lignes sans phase) */
  const m=k=>[APPR.modeles[k], (APPR.modeles[k]||{}).courbe, (APPR.modeles[k]||{}).choix].filter(Boolean)
    .reduce((s, q)=>({n:Math.min(s.n, q.n), cartes:Math.min(s.cartes, q.cartes)}), APPR.modeles[k]||{n:0, cartes:0}), vu=k=>faits[k]||0;
  const moins=l=>l.slice().sort((a, b)=>vu(a)-vu(b)||liste.indexOf(a)-liste.indexOf(b))[0];
  const min=Math.min.apply(null, liste.map(vu));
  const manque=liste.filter(k=>(!(APPR.modeles[k]||{}).actif||m(k).n<APPR_MIN_LIGNES||m(k).cartes<APPR_MIN_CARTES)&&vu(k)-min<APPR_PAR_TYPE);
  return moins(manque.length?manque:liste);
}

/* Charge une carte tirée au hasard et règle RECH pour la simuler sur ce seul motif, aux exigences
   d'usine et à la demande tirée avec elle (indépendantes de ce que l'utilisateur avait saisi au panneau). */
async function apprPreparerCarte(c, motif){
  await charger(new File([c.xml], c.nom+".xml", {type:"text/xml"}));
  RECH.zone=Object.assign({}, c.zone); RECH.etat=null; RECH.carte=null;
  const d=c.demande||{};
  if(d.boitier&&typeof antPieceBoitier==="function"){
    const p=antPieceBoitier(), m=antMatiere(d.boitier.matiere);
    Object.assign(p.gen, {jeu:d.boitier.jeu, dessus:d.boitier.dessus, dessous:d.boitier.dessous, ep:d.boitier.ep});
    Object.assign(p.corps[0], {matiere:m.id, er:m.er, df:m.df});
    antPieceRegenerer(p);
    ANT.pieces.push(p);
  }
  if(d.metal&&typeof antPiecePile==="function"){
    const q=d.metal, g=q.pile?null:antMaillageBoite(-q.a/2, -q.b/2, -q.h/2, q.a/2, q.b/2, q.h/2);
    const p=q.pile?antPiecePile(q.pile):antPieceNeuve("Blindage", "modèle", [antCorpsNeuf("capot", g.pos, g.idx, "metal")]);
    antPiecePoser(p, q.cote);
    /* géométrie centrée sur l'origine ; 0,3 mm d'isolant : posée à nu, elle court-circuiterait la piste */
    p.position=[q.x/antKmm(), q.y/antKmm(), p.position[2]+(q.cote==="dessus"?0.3:-0.3)/antKmm()];
    ANT.pieces.push(p);
  }
  Object.assign(RECH.spec, {s11_db:-10, rendement_db:-3, dir_max_dbi:null, gain_min_dbi:null, stricte:false, piste_min:d.piste_min||0, piste_max:d.piste_max||0,
                            f1:c.f1, f2:c.f2, protocole:"libre", budget_s:0, essais:6, finalistes:3, motifs:[motif],
                            client:typeof rechClientVide==="function"?Object.assign(rechClientVide(), JSON.parse(JSON.stringify(d.client||{}))):undefined, gain_portee:null,
                            technos:Object.keys(RECH_MOTIFS).filter(t=>RECH_MOTIFS[t].indexOf(motif)>=0)}, c.patch?{patch:c.patch}:{});
  if(typeof rechRendre==="function")rechRendre();
}

/* Un essai sur deux devient une variante du même motif (rechVariantes) ; le premier, le jeu
   classique, reste. Et des variantes complètent jusqu'aux essais demandés quand la zone ne loge
   que deux ou trois jeux types (mesuré : 1 à 4 essais au lieu de 6 pour la moitié des MIFA). */
function apprVarier(cands, carte, spec, h){
  const motif=cands.length?cands[0].motif:null, total=Math.max(cands.length, spec.essais|0);
  const v=motif?rechVariantes(carte, spec, motif, total-Math.ceil(cands.length/2), h):[];
  const out=cands.map(function(c, i){ return i%2&&v.length?Object.assign(v.shift(), {id:c.id}):c; });
  while(out.length<total&&v.length)out.push(Object.assign(v.shift(), {id:"c"+String(out.length+1).padStart(2, "0")}));
  return out;
}

/* LES RÉSONANCES SORTIES DE LA BANDE SE RESIMULENT, plus large : à partir de 0,5 fois la bande demandée
   (au lieu de 0,75), et jusqu'à 1,7 (au lieu de 1,15) si le minimum est en haut — en haut seulement, la
   maille s'affine et le calcul s'allonge. Toujours vers le bas : une fente au minimum à 2856 MHz, bord
   haut, résonnait à 1854. Une simulation par carte de la fabrique, prise
   dans le journal, donc aussi celles d'avant. Même carte, mêmes cotes, même demande du client ; la
   nouvelle ligne (`bande_large`) porte la recherche et le numéro du finaliste d'origine. Une seule
   reprise par antenne ; `vus` : celles déjà essayées dans ce lancement. Un patch dont le
   journal ne donne pas le pavé entier (les lignes d'avant ce champ, apprPaves) ne se repose pas. → la ligne reprise, ou null.
   shortcut: deux fabriques peuvent encore tomber sur la même antenne, un exemple en double ; se partager la liste si cela pèse. */
const APPR_BANDE_LARGE=[0.5, 1.7];
async function apprReprendreBord(types, vus){
  const forme=l=>JSON.stringify([l.carte, l.cotes, l.place]), sims=(APPR.lignes||[]).filter(l=>l.type==="simulation"&&l.phase==="complet"&&!l.pas&&l.cotes);
  sims.forEach(l=>{ if(l.bande_large)vus.add(forme(l)); });
  const bords=sims.filter(l=>apprBord(l)&&!l.salve&&APPR.cartes[l.carte]&&!vus.has(forme(l))&&
                       (!types||!types.length||types.indexOf(l.motif)>=0)&&(l.motif!=="patch"||l.patch&&l.patch.L>0));
  const l=bords[Math.floor(Math.random()*bords.length)];         // au hasard : deux fabriques ensemble prendraient sinon la même
  if(!l)return null;
  vus.add(forme(l));
  const cote=apprBord(l), cand={id:l.id, nom:apprNom(l.motif), techno:l.techno, motif:l.motif, cotes:l.cotes, place:l.place, depart:l.depart, vise:l.vise, bande_large:true};
  RECH.carte=APPR.cartes[l.carte];
  Object.assign(RECH.spec, {f1:l.f1, f2:l.f2, piste_min:0, piste_max:0, stricte:false,
                            client:Object.assign(typeof rechClientVide==="function"?rechClientVide():{}, l.client)}, l.patch?{patch:l.patch}:{});
  RECH.etat={debut:l.recherche||new Date().toISOString(), fin:null, phase:"complet", k:0, tache:null, fiche:null, reprise:null, signature:null,
             plan:null, reelle:null, reelle_raison:null, essais:[], finalistes:[{cand:cand, rapide:null, complet:null}], meilleur:-1};
  RECH_C.enCours=true;
  try{
    await rechCalcul(function(){
      rechPoserEssai(cand, "complet");
      ANT.bande.f1=l.f1*APPR_BANDE_LARGE[0];
      if(cote>0)ANT.bande.f2=l.f2*APPR_BANDE_LARGE[1];
    }, "complet", false, cand);
  }finally{ RECH_C.enCours=false; RECH.etat.phase="fini"; RECH.etat.tache=null; }
  return l;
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
  const types=apprTypesValides(opts.types), h=apprAlea(opts.graine), pauseMs=opts.pause_ms!=null?opts.pause_ms:30000, repris=new Set();
  let fait=0, arret="";
  APPR.arretMsg="";
  if(typeof RECH_UI!=="undefined")RECH_UI.msg="";
  if(typeof RECH_C!=="undefined")RECH_C.stop=false;
  APPR.fabrique={fait:0, total:n, motif:"", lignes:0, graine:opts.graine!=null?opts.graine:null, types:types, alea:h};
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
      if(fait<n)try{ await apprCharger(); await apprReprendreBord(types, repris); }catch(_){}      // une reprise ratée ne coûte qu'elle
      if(RECH_C.stop){ arret="stop"; break; }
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
