"use strict";
/* ============================================================================
   LA COURBE EN PÔLES — « vector fitting » (Gustavsen et Semlyen, 1999)
   ============================================================================
   Une antenne vue de son port est une poignée de résonances : S11(f) se résume, au millième, par
   une à trois fractions r / (jx − p) et une constante, x = f / fréquence de référence. Un pôle dit
   tout d'une résonance : sa fréquence (partie imaginaire), son amortissement (partie réelle, donc
   la largeur de bande), et son résidu, le couplage au port (donc la profondeur du creux).

   MAIS UN PÔLE LIBRE NE S'APPREND PAS : mesuré sur des courbes simulées presque identiques, les
   pôles sautent d'une place à l'autre (deux résonances larges se décrivent de plusieurs façons),
   et un modèle appris n'y verrait que du hasard. L'ajustement libre sert donc à lire et prolonger
   une courbe ; ce que le modèle apprend, ce sont les coefficients sur des pôles FIXES, communs à
   toutes les antennes (POL_BASE) — portés par la valeur du S11 à quatre fréquences (POL_NOEUDS),
   ce qui revient au même et se lit. Mesuré sur 159 simulations : quatre valeurs complexes redonnent
   toute la courbe, de 0,9 à 1,1 fois la résonance, à 0,0004 près (médiane ; 0,0013 au neuvième décile).

   Pôles des fréquences POSITIVES seulement : sur une bande de ± 30 %, le conjugué, loin, est une
   constante que le terme `d` porte. Tout est calculé dans la page, sans bibliothèque.
   ============================================================================ */
const VF_PAIRES=3, VF_TOURS=12, VF_ERREUR=0.005;    // pôles au plus ; tours ; l'écart moyen qui suffit (|ΔS11|)

/* Les complexes : [re, im]. */
const cxA=(a, b)=>[a[0]+b[0], a[1]+b[1]], cxS=(a, b)=>[a[0]-b[0], a[1]-b[1]];
const cxM=(a, b)=>[a[0]*b[0]-a[1]*b[1], a[0]*b[1]+a[1]*b[0]];
const cxD=(a, b)=>{ const m=b[0]*b[0]+b[1]*b[1]; return [(a[0]*b[0]+a[1]*b[1])/m, (a[1]*b[0]-a[0]*b[1])/m]; };

/* Moindres carrés complexes : `A` lignes de [re, im], `y`. Équations normales, pivot partiel. */
function vfMoindres(A, y){
  const n=A[0].length, M=[];
  for(let i=0; i<n; i++){
    const l=[];
    for(let j=0; j<=n; j++){
      let re=0, im=0;
      for(let k=0; k<A.length; k++){
        const a=A[k][i], b=j<n?A[k][j]:y[k];             // conj(a)·b
        re+=a[0]*b[0]+a[1]*b[1]; im+=a[0]*b[1]-a[1]*b[0];
      }
      l.push([re, im]);
    }
    l[i][0]*=1+1e-12;
    M.push(l);
  }
  for(let i=0; i<n; i++){
    let p=i;
    for(let r=i+1; r<n; r++)if(Math.hypot(M[r][i][0], M[r][i][1])>Math.hypot(M[p][i][0], M[p][i][1]))p=r;
    [M[i], M[p]]=[M[p], M[i]];
    if(!(Math.hypot(M[i][i][0], M[i][i][1])>0))return null;
    for(let r=0; r<n; r++){
      if(r===i)continue;
      const k=cxD(M[r][i], M[i][i]);
      for(let c=i; c<=n; c++)M[r][c]=cxS(M[r][c], cxM(k, M[i][c]));
    }
  }
  return M.map((l, i)=>cxD(l[n], l[i]));
}

/* Les racines d'un polynôme unitaire, coefficients du plus haut degré au plus bas (Durand-Kerner). */
function vfRacines(c){
  const n=c.length-1, z=[];
  for(let i=0; i<n; i++)z.push([0.4*Math.cos(2.1*i+0.7), 1+0.4*Math.sin(2.1*i+0.7)]);      // autour de j, où sont les pôles
  for(let t=0; t<80; t++){
    let bouge=0;
    for(let i=0; i<n; i++){
      let v=[1, 0], q=[1, 0];
      for(let k=1; k<=n; k++)v=cxA(cxM(v, z[i]), c[k]);
      for(let k=0; k<n; k++)if(k!==i)q=cxM(q, cxS(z[i], z[k]));
      const d=cxD(v, q);
      if(!isFinite(d[0])||!isFinite(d[1]))return null;
      z[i]=cxS(z[i], d); bouge=Math.max(bouge, Math.hypot(d[0], d[1]));
    }
    if(bouge<1e-13)break;
  }
  return z;
}

/* L'ajustement à K pôles. `x` : fréquences réduites, `S` : [[re, im]…]. → {p, r, d, err} | null */
function vfAjusterK(x, S, K){
  const a0=x[0], a1=x[x.length-1];
  let p=[];
  for(let k=0; k<K; k++)p.push([-0.03, a0+(a1-a0)*(k+0.5)/K]);
  const phi=()=>x.map(v=>p.map(q=>cxD([1, 0], [-q[0], v-q[1]])));
  for(let t=0; t<VF_TOURS; t++){
    const F=phi(), sol=vfMoindres(F.map((l, i)=>l.concat([[1, 0]], l.map(e=>cxM([-S[i][0], -S[i][1]], e)))), S);
    if(!sol)return null;
    /* les zéros de σ = 1 + Σ c/(s − p) sont les pôles du tour suivant */
    const c=sol.slice(K+1), prod=l=>l.reduce((P, q)=>P.concat([[0, 0]]).map((v, i)=>i?cxS(v, cxM(q, P[i-1])):v), [[1, 0]]);
    const N=prod(p);
    c.forEach(function(ck, k){ prod(p.filter((_, i)=>i!==k)).forEach((v, i)=>{ N[i+1]=cxA(N[i+1], cxM(ck, v)); }); });
    const z=vfRacines(N);
    if(!z)return null;
    p=z.map(q=>[-Math.max(1e-5, Math.abs(q[0])), q[1]]);           // un pôle stable
  }
  const F=phi(), sol=vfMoindres(F.map(l=>l.concat([[1, 0]])), S);
  if(!sol||sol.some(v=>!isFinite(v[0])||!isFinite(v[1])))return null;
  const m={p:p, r:sol.slice(0, K), d:sol[K]};
  m.err=Math.sqrt(x.reduce((s, v, i)=>{ const e=cxS(vfEvaluer(m, v), S[i]); return s+e[0]*e[0]+e[1]*e[1]; }, 0)/x.length);
  return isFinite(m.err)?m:null;
}
function vfEvaluer(m, x){
  return m.p.reduce((s, q, k)=>cxA(s, cxD(m.r[k], [-q[0], x-q[1]])), m.d);
}

/* L'ajustement : le moins de pôles qui suffit (VF_ERREUR), sinon le meilleur. */
function vfAjuster(x, S){
  let mieux=null;
  for(let K=1; K<=VF_PAIRES; K++){
    const m=vfAjusterK(x, S, K);
    if(m&&(!mieux||m.err<0.8*mieux.err))mieux=m;
    if(mieux&&mieux.err<VF_ERREUR)break;
  }
  return mieux;
}

/* ============================================================================
   LE MODÈLE DE LA COURBE — ce que l'essai rapide deviendra en simulation complète
   ============================================================================
   Le modèle de 50-apprentissage.js ne prédit que la FRÉQUENCE du creux. Celui-ci prédit la courbe
   entière : l'essai rapide de ce candidat, réduit à quatre valeurs autour de sa résonance, plus la
   correction qu'un processus gaussien a apprise des couples (essai rapide, simulation complète)
   du journal. On en lit le pire S11 dans la bande AVANT de payer la simulation complète, et la
   recherche envoie en finale ceux qui promettent le mieux (rechFinalistes, 42-recherche.js).
   Même règle que les autres : inactif tant que l'examen, sur des cartes qu'il n'a pas vues, ne le
   montre pas au moins 20 % meilleur que l'essai rapide pris tel quel.
   ============================================================================ */
const POL_BASE=[[-0.25, 0.7], [-0.25, 1], [-0.25, 1.3]], POL_NOEUDS=[0.9, 0.9+0.2/3, 0.9+0.4/3, 1.1];
const POL_PLANCHER=-25;        // dB : sous ce niveau, une différence de S11 ne dit plus rien d'utile

/* La courbe du journal (l.s) ou d'un résultat du solveur → {x, S} en fréquence réduite par `fref`. */
function polCourbe(r, fref){
  if(r&&r.f&&r.re&&r.f.length===2&&r.re.length>8)
    return {x:r.re.map((_, i)=>(r.f[0]+i*r.f[1])*1e6/fref), S:r.re.map((v, i)=>[v, r.im[i]])};
  if(r&&Array.isArray(r.s11_re)&&Array.isArray(r.s11_im)&&r.f&&r.f.length>8){
    const pas=Math.max(1, Math.ceil((r.f.length-1)/200)), g=(_, i)=>i%pas===0;
    return {x:r.f.filter(g).map(v=>v/fref), S:r.s11_re.map((v, i)=>[v, r.s11_im[i]]).filter(g)};
  }
  return null;
}
/* Les quatre valeurs du S11 autour de `fref`, lues sur l'ajustement (qui prolonge une courbe trop
   courte) et ramenées dans le disque unité. → [re, im, re, im…] | null si l'ajustement est mauvais. */
function polNoeuds(r, fref){
  const c=fref>0?polCourbe(r, fref):null, m=c&&vfAjuster(c.x, c.S);
  if(!m||m.err>0.05)return null;
  return POL_NOEUDS.flatMap(function(u){
    const v=vfEvaluer(m, u), k=Math.max(1, Math.hypot(v[0], v[1]));
    return [v[0]/k, v[1]/k];
  });
}
/* Le pire S11 (dB) entre deux fréquences réduites, de la courbe que portent les quatre valeurs. */
function polPire(n, x1, x2){
  const base=x=>POL_BASE.map(q=>cxD([1, 0], [-q[0], x-q[1]])).concat([[1, 0]]);
  const c=vfMoindres(POL_NOEUDS.map(base), POL_NOEUDS.map((_, i)=>[n[2*i], n[2*i+1]]));
  if(!c)return null;
  let pire=0;
  for(let i=0; i<=20; i++){
    const v=base(x1+(x2-x1)*i/20).reduce((s, b, k)=>cxA(s, cxM(b, c[k])), [0, 0]);
    pire=Math.max(pire, Math.hypot(v[0], v[1]));
  }
  return Math.max(POL_PLANCHER, Math.min(0, 20*Math.log10(Math.max(1e-6, pire))));
}

/* Les couples du journal pour un motif : premier calcul complet d'un finaliste ET son essai rapide
   (même recherche, même numéro), courbes complexes des deux. Les lignes d'avant le 21/12/2026
   n'ont ni phase ni numéro : elles ne servent pas ici. */
const POL_CACHE=new Map();     // une ligne du journal ne change jamais : son ajustement non plus
function polNoeudsLigne(l, fref){
  const cle=l.recherche+"|"+l.id+"|"+l.date+"|"+Math.round(fref);
  if(!POL_CACHE.has(cle))POL_CACHE.set(cle, polNoeuds(l.s, fref));
  return POL_CACHE.get(cle);
}
function polExemples(lignes, cartes, motif){
  const cle=l=>l.recherche+"|"+String(l.id).replace(/[rs]+$/, ""), rapides={};
  const visee=apprVisees(lignes.filter(l=>l.type==="simulation"&&l.motif===motif));
  const bon=l=>l.type==="simulation"&&l.motif===motif&&l.s&&l.recherche&&l.id&&apprCreux(l)&&l.cotes&&cartes[l.carte];
  lignes.forEach(l=>{ if(l.phase==="rapide"&&bon(l))rapides[cle(l)]=l; });
  return lignes.filter(l=>l.phase==="complet"&&!l.pas&&bon(l)&&rapides[cle(l)]).map(function(l){
    try{
      const q=rapides[cle(l)], vise=visee(l), a=polNoeudsLigne(q, q.f0), c=polNoeudsLigne(l, vise);
      if(!a||!c)return null;
      return {x:polTraits(cartes[l.carte], l, vise, l), b:c.map((v, i)=>v-a[i]), carte:l.carte, avant:a, x1:l.f1/vise, x2:l.f2/vise,
              vrai:Math.max(POL_PLANCHER, Math.min(0, l.s11_pire_db))};
    }catch(_){ return null; }
  }).filter(e=>e&&isFinite(e.vrai));
}
function polTraits(carte, cand, f, s){ return Object.assign(apprTraits(carte, cand, s), {"ln f":Math.log(f)}); }

/* → {n, cartes, actif, erreur, base, gp, raison} : l'écart type, en dB, entre le pire S11 annoncé et
   le pire S11 simulé — `base` : l'essai rapide tel quel ; `erreur` : corrigé, sur cartes non vues.
   L'ÉCART MOYEN EST ÔTÉ DES DEUX : l'essai rapide est toujours trop optimiste, et retirer cette
   moyenne ne départage pas deux finalistes. Sans cela, mesuré au banc, un modèle nourri de hasard
   passait l'examen (4,4 → 3,5 dB) sans rien savoir. */
function polEntrainer(ex){
  const m=apprManque(ex);
  if(m.manque)return m;
  const avec=[], sans=[];
  const ok=apprGPGroupes(ex, (l, g)=>l.forEach(function(e){
    const c=apprGPPredire(g, e.x).b;
    avec.push(polPire(e.avant.map((v, i)=>v+c[i]), e.x1, e.x2)-e.vrai);
    sans.push(polPire(e.avant, e.x1, e.x2)-e.vrai);
  }));
  const et=function(v){ const y=v.reduce((s, a)=>s+a, 0)/v.length; return Math.sqrt(v.reduce((s, a)=>s+(a-y)**2, 0)/v.length); };
  m.gp=ok?apprGP(ex.map(e=>e.x), ex.map(e=>e.b)):null;
  m.base=et(sans); m.erreur=m.gp?et(avec):Infinity;
  return apprJuger(m, "dB");
}

/* Le pire S11 (dB) promis à un finaliste réaccordé, d'après son essai rapide (`q.noeuds`) ;
   null si le modèle de ce motif n'est pas actif, ou n'a pas appris cette demande (apprInconnues). */
function polPrevoir(carte, cand, q, spec){
  const m=APPR.modeles[cand.motif]&&APPR.modeles[cand.motif].courbe, vise=cand.vise||(spec.f1+spec.f2)/2;
  if(APPR.sansModele||!m||!m.actif||!q||!q.noeuds||q.sans_resonance||apprInconnues(m, carte, spec).length)return null;
  const c=apprGPPredire(m.gp, polTraits(carte, cand, vise, spec)).b;
  return polPire(q.noeuds.map((v, i)=>v+c[i]), spec.f1/vise, spec.f2/vise);
}
