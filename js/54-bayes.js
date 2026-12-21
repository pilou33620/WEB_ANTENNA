"use strict";
/* ============================================================================
   L'OPTIMISATION BAYÉSIENNE — quel essai lancer ensuite
   ============================================================================
   La recherche essayait une liste écrite d'avance. Ici, après deux essais types d'un motif, chaque
   essai suivant est CHOISI : un processus gaussien, nourri du journal et des essais déjà faits sur
   cette carte, prédit ce que vaudrait chacune des variantes possibles (rechVariantes, 41-candidats.js)
   et son incertitude ; on lance celle dont le GAIN ESPÉRÉ sur le meilleur essai est le plus grand
   (« expected improvement ») — une forme prometteuse, ou une forme mal connue qui pourrait l'être.
   Le nombre d'essais ne change pas : ils sont mieux dépensés.

   CE QU'ON OPTIMISE : le POTENTIEL d'un essai (rechPotentiel) — le pire S11 dans la bande une fois
   la courbe glissée au mieux, puisque la longueur sera réaccordée ensuite de toute façon. Il se
   lit aussi sur les anciennes lignes du journal, qui n'ont pas la phase.

   L'EXAMEN, sur des cartes non vues, porte sur ce qui sert : savoir, SUR UNE MÊME CARTE, quelle
   forme vaut mieux que l'autre. Un modèle qui devinerait seulement qu'une carte est facile ne
   passerait pas. Inactif, la liste écrite d'avance sert, comme avant. Jamais dans la fabrique :
   elle cherche la variété, pas le meilleur.
   shortcut: l'optimisation porte sur les essais rapides ; les retouches des finalistes gardent leurs
   sensibilités mesurées (rechRetoucher) — la fabrique n'en simule pas, un modèle n'aurait rien appris d'elles.
   ============================================================================ */
const BAY_DEPART=2, BAY_VARIANTES=40;       // essais types avant le premier choix ; variantes comparées
const BAY_PLANCHER=-25;

/* Le meilleur pire S11 qu'un glissement de la courbe donnerait dans la bande. `r` : {f, s11_db}. */
function rechPotentiel(r, spec){
  const f=r&&r.f;
  if(!Array.isArray(f)||f.length<3)return null;
  const k1=spec.f2/f[f.length-1], k2=spec.f1/f[0];
  let mieux=null;
  for(let i=0; i<=80; i++){
    const k=k1+(k2-k1)*i/80, p=rechPireS11(r, Math.max(f[0], spec.f1/k), Math.min(f[f.length-1], spec.f2/k));
    if(p!=null&&(mieux==null||p<mieux))mieux=p;
  }
  return mieux==null?null:Math.max(BAY_PLANCHER, Math.min(0, mieux));
}

function bayTraits(carte, cand, spec){
  return Object.assign(apprTraits(carte, cand, spec), {"ln f":Math.log((spec.f1+spec.f2)/2), "ln bande":Math.log(spec.f2/spec.f1-1)});
}
function bayExemples(lignes, cartes, motif){
  return lignes.filter(l=>l.type==="simulation"&&l.phase==="rapide"&&l.motif===motif&&l.cotes&&cartes[l.carte]&&Array.isArray(l.courbe)&&l.courbe.length>2)
    .map(function(l){
      try{
        const y=rechPotentiel({f:l.courbe.map(p=>p[0]*1e6), s11_db:l.courbe.map(p=>p[1])}, l);
        return y==null?null:{x:bayTraits(cartes[l.carte], l, l), b:y, carte:l.carte};
      }catch(_){ return null; }
    }).filter(Boolean);
}

/* → {n, cartes, actif, erreur, base, gp, moy} : en dB, l'écart type entre essais d'une même carte
   (`base`) et ce qu'il en reste une fois retirée la prédiction (`erreur`). */
function bayEntrainer(ex){
  const m=apprManque(ex);
  if(m.manque)return m;
  m.moy=ex.reduce((s, e)=>s+e.b, 0)/ex.length;
  const c=ex.map(e=>Object.assign({}, e, {b:e.b-m.moy}));
  let se=0, sb=0, n=0;
  const ok=apprGPGroupes(c, function(l, g){
    const par={};
    l.forEach(e=>(par[e.carte]=par[e.carte]||[]).push([e.b, apprGPPredire(g, e.x).b]));
    Object.values(par).forEach(function(v){
      if(v.length<2)return;
      const my=v.reduce((s, a)=>s+a[0], 0)/v.length, mp=v.reduce((s, a)=>s+a[1], 0)/v.length;
      v.forEach(a=>{ se+=(a[0]-my-a[1]+mp)**2; sb+=(a[0]-my)**2; n++; });
    });
  });
  m.gp=ok&&n?apprGP(c.map(e=>e.x), c.map(e=>e.b)):null;
  m.base=n?Math.sqrt(sb/n):0; m.erreur=m.gp?Math.sqrt(se/n):Infinity;
  return apprJuger(m, "dB");
}

/* Le gain espéré sous `mieux` (on minimise) d'une valeur prédite b ± sd. */
function bayGain(mieux, b, sd){
  if(!(sd>1e-9))return Math.max(0, mieux-b);
  const z=(mieux-b)/sd, t=1/(1+0.2316419*Math.abs(z)), d=Math.exp(-z*z/2)/Math.sqrt(2*Math.PI);
  const q=d*t*(0.31938153+t*(-0.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));     // P(X > |z|)
  return (mieux-b)*(z>=0?1-q:q)+sd*d;
}

/* L'ESSAI `e.essais[e.k]` EST CHOISI, s'il y a lieu : son candidat est remplacé par la variante au
   plus grand gain espéré. true si remplacé. Lui-même concourt : la liste garde sa chance. */
function bayChoisir(e, carte, spec, h){
  const x=e.essais[e.k], m=x&&APPR.modeles[x.cand.motif]&&APPR.modeles[x.cand.motif].choix;
  if(!m||!m.actif||APPR.sansModele||APPR.fabrique||apprInconnues(m, carte, spec).length)return false;
  const faits=e.essais.slice(0, e.k).filter(y=>y.cand.motif===x.cand.motif&&y.rapide&&y.rapide.resume&&y.rapide.resume.potentiel_db!=null);
  if(faits.length<BAY_DEPART)return false;
  const ici=apprGPAvec(m.gp, faits.map(y=>bayTraits(carte, y.cand, spec)), faits.map(y=>y.rapide.resume.potentiel_db-m.moy));
  const mieux=Math.min.apply(null, faits.map(y=>y.rapide.resume.potentiel_db))-m.moy;
  let choix=null;
  [x.cand].concat(rechVariantes(carte, spec, x.cand.motif, BAY_VARIANTES, h||Math.random)).forEach(function(c){
    const p=apprGPPredire(ici, bayTraits(carte, c, spec)), g=bayGain(mieux, p.b, p.sd);
    if(!choix||g>choix.g)choix={c:c, g:g, p:p};
  });
  if(choix.c===x.cand)return false;
  const nb=v=>v.toFixed(1).replace(".", ",").replace("-", "−");
  choix.c.id=x.cand.id;
  choix.c.note+=" — choisie par l'optimisation bayésienne ("+nb(choix.p.b+m.moy)+" ± "+nb(choix.p.sd)+" dB attendus une fois accordée, meilleur essai "+nb(mieux+m.moy)+" dB)";
  x.cand=choix.c;
  return true;
}
