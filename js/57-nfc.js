"use strict";
/* =============================================================================
   Antenne openEMS — 57-nfc.js
   L'ANTENNE NFC D'UNE ÉTIQUETTE (13,56 MHz) : une bobine plate, pas une antenne
   qui rayonne. Rien n'est simulé : l'inductance d'un circuit imprimé se calcule,
   et la réponse est immédiate.

   LA PUCE N'EST PAS DEMANDÉE. La bobine est tenue sous NFC_L_MAX : la capacité qui
   l'accorde dépasse alors les 50 pF des étiquettes courantes, et un condensateur
   en parallèle fait le reste. Le résultat donne cette capacité, puce comprise.

   LE CHOIX : parmi les bobines qui tiennent dans la zone, la plus grande puissance
   recueillie dans un champ donné, (Σ aires)² / R.

   VÉRIFIÉ contre FastHenry (chiffres dans test/banc-nfc.js et README.md).
   ============================================================================= */
const NFC_F=13.56e6, NFC_L_MAX=2.45e-6, NFC_L_MIN=1.8e-6;
const NFC_BORD=0.5;                    // mm, du bord de la zone à la piste (le détourage)
const NFC_VIA=0.6, NFC_VIA_PERCE=0.3;  // mm
function nfcOui(s){ return !!s&&s.protocole==="nfc"; }

/* Deux fils parallèles : la mutuelle (H), a1…a2 et b1…b2 le long de l'axe, à d mm. Neumann, exact pour des fils. */
function nfcMutuelle(a1, a2, b1, b2, d){
  const F=u=>u*Math.asinh(u/d)-Math.hypot(u, d);
  return 1e-10*(F(b2-a1)-F(b2-a2)-F(b1-a1)+F(b1-a2));
}
/* L'inductance (H) d'un chemin à angles droits [[x, y]…] en mm, piste de w × t : la méthode de Greenhouse. Chaque segment est pris
   à sa distance moyenne géométrique de lui-même ; seuls les segments parallèles se couplent. */
function nfcInductance(pts, w, t){
  const g=0.2235*(w+t), s=[];
  for(let i=0; i+1<pts.length; i++){
    const [x1, y1]=pts[i], [x2, y2]=pts[i+1], h=Math.abs(x2-x1)>Math.abs(y2-y1);
    s.push(h?{h:h, k:y1, a:Math.min(x1, x2), b:Math.max(x1, x2), s:Math.sign(x2-x1)}:{h:h, k:x1, a:Math.min(y1, y2), b:Math.max(y1, y2), s:Math.sign(y2-y1)});
  }
  let L=0;
  for(let i=0; i<s.length; i++){
    L+=nfcMutuelle(s[i].a, s[i].b, s[i].a, s[i].b, g);
    for(let j=i+1; j<s.length; j++)
      if(s[i].h===s[j].h)L+=2*s[i].s*s[j].s*nfcMutuelle(s[i].a, s[i].b, s[j].a, s[j].b, Math.max(Math.abs(s[i].k-s[j].k), g));
  }
  return L;
}
/* L'axe de la piste, de l'extérieur vers l'intérieur : n tours dans un rectangle A × B (hors tout), au pas p. */
function nfcSpirale(A, B, n, w, p){
  const q=[[w/2, w/2]];
  for(let k=0; k<n; k++){
    const a=w/2+k*p, x2=A-a, y2=B-a;
    q.push([x2, a], [x2, y2], [a, y2], [a, a+p]);
  }
  return q;
}
/* La résistance de la piste à 13,56 MHz (Ω) : le cuivre conduit sur ses deux faces, 18 µm chacune, et se serre sur les bords des
   pistes. Calé sur huit bobines FastHenry (0,2 à 1 mm de large, 35 µm), à 5 % près. */
function nfcResistance(l, w, t){ return 1.724e-5*l/(w*Math.min(t, 0.036))*(1.72+0.3*Math.log(w/0.5)); }

/* LA BOBINE d'une place U × V mm (U : du côté des bornes vers le fond), dans son repère, u = 0 côté bornes. Ses deux bornes sont côte à côte
   sur ce côté : le départ de la piste, et la fin ramenée par un pont sur l'autre face.
   o : {t (cuivre, mm), ecart, min, max (largeur de piste, 0 : libre)} → {L, R, Q, C, n, w, s, A, B, pts, pont, bornes} ou null : trop petit. */
function nfcBobine(U, V, o){
  const col=NFC_VIA+0.2, u0=NFC_BORD+col, A=U-NFC_BORD-u0, B=V-2*NFC_BORD, wo=2*Math.PI*NFC_F;      // col : la colonne des bornes
  let mieux=null;
  const passe=(a, b)=>{                     // a mieux que b : dans la fourchette d'abord, puis la puissance recueillie ; hors d'elle, la plus grande L
    if(!b)return true;
    const da=a.L>=NFC_L_MIN, db=b.L>=NFC_L_MIN;
    return da!==db?da:da?a.P>b.P:a.L>b.L;
  };
  const larg=[0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.8, 1].concat(o.min>0?[o.min]:[], o.max>0?[o.max]:[])
    .filter(w=>!(o.min>0&&w<o.min-1e-9)&&!(o.max>0&&w>o.max+1e-9));
  for(const w of larg)for(const s of [0.2, 0.3, 0.5].map(x=>Math.max(x, o.ecart||0)))for(let n=1; n<=30; n++){
    const p=w+s, a=w/2+(n-1)*p, dedans=Math.min(A, B)-2*n*p+2*s;
    if(dedans<Math.max(3, 0.3*Math.min(A, B)))break;                                            // un centre vide : le champ y passe
    const q=nfcSpirale(A, B, n, w, p);
    /* la fin : le via, à s du dernier tour des deux côtés */
    q[q.length-1]=[a, a+Math.max(p, w/2+s+NFC_VIA/2)];
    if(NFC_VIA>w)q.push([a+(NFC_VIA-w)/2, q[q.length-1][1]]);
    const L=nfcInductance(q, w, o.t);
    if(L>NFC_L_MAX)break;
    let l=col, aire=0;
    for(let i=0; i+1<q.length; i++)l+=Math.hypot(q[i+1][0]-q[i][0], q[i+1][1]-q[i][1]);
    for(let k=0; k<n; k++)aire+=(A-w-2*k*p)*(B-w-2*k*p);
    const R=nfcResistance(l+a, w, o.t), x={L:L, R:R, P:aire*aire/R, n:n, w:w, s:s, A:A, B:B, q:q, via:q[q.length-1]};
    if(passe(x, mieux))mieux=x;
  }
  if(!mieux)return null;
  const d=pt=>[+(pt[0]+u0).toFixed(4), +(pt[1]+NFC_BORD).toFixed(4)], ub=NFC_BORD+NFC_VIA/2, v=d(mieux.via), dep=d(mieux.q[0]);
  return {L:mieux.L, R:mieux.R, Q:wo*mieux.L/mieux.R, C:1/(wo*wo*mieux.L), n:mieux.n, w:mieux.w, s:mieux.s, A:mieux.A, B:mieux.B,
          pts:[[ub, dep[1]]].concat(mieux.q.map(d)), pont:[v, [ub, v[1]]], bornes:[[ub, dep[1]], [ub, v[1]]]};
}
/* La valeur du commerce (E24) la plus proche de c pF. */
function nfcE24(c){
  const d=Math.pow(10, Math.floor(Math.log10(c)));
  return +RECH_E24.concat(10).map(x=>x*d).sort((a, b)=>Math.abs(a-c)-Math.abs(b-c))[0].toPrecision(3);
}

/* LA BOBINE DE LA ZONE DESSINÉE, posée dans la carte. → {b, el, pile, L, W, zone, avis} ou {err}. Calculée une fois par demande. */
const NFC={cle:"", r:null};
function nfcCalculer(){
  const s=RECH.spec, z=rechUtile(RECH.zone), c=rechCarteBoite(), regles=rechClient(s, "regles");
  if(!z||!c)return {err:"Dessinez la zone de la bobine sur la carte."};
  const pile=CON.actif?CON.pile:LT.cu.map((x, i)=>({k:"cu", uid:i+1, nom:x.nom, ep:x.ep})), cu=pile.filter(x=>x.k==="cu");
  const metal=(ANT.pieces||[]).some(p=>p.corps.some(x=>x.matiere==="metal"));
  const cle=JSON.stringify([z, c, cu, metal, s.piste_min, s.piste_max, regles]);
  if(NFC.cle===cle)return NFC.r;
  NFC.cle=cle;
  if(cu.length<2)return NFC.r={err:"Il faut deux couches de cuivre : la fin de la bobine ressort par l'autre face."};
  const L=c.x2-c.x1, W=c.y2-c.y1, r={x1:z.x1-c.x1, y1:z.y1-c.y1, x2:z.x2-c.x1, y2:z.y2-c.y1};
  /* les bornes du côté le plus loin d'un bord de carte : c'est là qu'est l'électronique */
  const loin={gauche:r.x1, droite:L-r.x2, bas:r.y1, haut:W-r.y2}, cote=Object.keys(loin).sort((a, b)=>loin[b]-loin[a])[0];
  const h=cote==="gauche"||cote==="droite", dx=r.x2-r.x1, dy=r.y2-r.y1;
  const b=nfcBobine(h?dx:dy, h?dy:dx, {t:cu[0].ep>0?cu[0].ep:0.035, ecart:regles?+regles.ecart:0, min:+s.piste_min, max:+s.piste_max});
  if(!b)return NFC.r={err:"La zone est trop petite pour une bobine NFC : il faut au moins 8 × 8 mm environ, et 20 × 20 mm pour une lecture confortable."};
  const pose=([u, v])=>(cote==="gauche"?[r.x1+u, r.y1+v]:cote==="droite"?[r.x2-u, r.y1+v]:cote==="bas"?[r.x1+v, r.y1+u]:[r.x1+v, r.y2-u]).map(x=>+x.toFixed(4));
  const el=[gPiste(cu[0].uid, "NFC", b.pts.map(pose), b.w), gPiste(cu[cu.length-1].uid, "NFC", b.pont.map(pose), Math.max(b.w, 0.3))]
    .concat(b.pont.map(q=>gVia("NFC", ...pose(q), NFC_VIA)), [gRect(cu[0].uid, "NFC", ...nfcPastille(pose(b.bornes[0])))]);
  const avis=[];
  if(Math.min(...Object.values(loin))>0.5)avis.push("La zone ne touche aucun bord de la carte : si la masse en fait tout le tour, elle affaiblit la bobine de 10 à 30 %. Coupez cet anneau de masse d'une fente, ou étendez la zone jusqu'à un bord.");
  if(metal)avis.push("Une pièce en métal est déclarée : à moins de 5 mm de la bobine, il faut une feuille de ferrite entre les deux. Ce calcul n'en tient pas compte.");
  if(b.L<NFC_L_MIN)avis.push("Petite bobine : la lecture sera courte. Une zone plus grande est le meilleur remède.");
  return NFC.r={b:b, el:el, bornes:b.bornes.map(pose), pile:pile, L:L, W:W, zone:r, avis:avis};
}
function nfcPastille(p){ const a=NFC_VIA/2; return [p[0]-a, p[1]-a, p[0]+a, p[1]+a]; }
/* Ce que les exports et le dessin du rapport attendent d'un retenu. */
function nfcFin(r){ return {cand:{id:"nfc", motif:"bobine"}, complet:{dessin:{L:r.L, W:r.W, pile:r.pile, el:r.el}}}; }

/* L'étape 8 du mode client. */
function nfcHtml(r){
  if(r.err)return '<div class="cliVerdict ko"><b>Pas de bobine</b><span>'+rechEsc(r.err)+"</span></div>";
  const b=r.b, pF=1e12*b.C, z=r.zone, m=3, ligne=(k, v, d)=>'<li><i class="cliFeu gris"></i><span>'+k+"</span><b>"+v+"</b><small>"+(d||"")+"</small></li>";
  const formes=rrFormes(nfcFin(r).complet.dessin), ajout=puce=>"puce de "+rechNb(puce)+" pF → "+(pF-puce-3>=1?"ajoutez "+rechNb(nfcE24(pF-puce-3))+" pF":"rien à ajouter");
  return '<div class="cliVerdict ok"><b>Bobine NFC : '+b.n+" tour"+(b.n>1?"s":"")+", "+rechNb(b.A)+" × "+rechNb(b.B)+" mm</b><span>Calculée, pas simulée. L'accord final se règle sur la carte fabriquée.</span></div>"+
    r.avis.map(a=>'<div class="cliVerdict ko"><b>⚠ À vérifier</b><span>'+rechEsc(a)+"</span></div>").join("")+
    '<ul class="cliCriteres">'+ligne("Largeur de piste", rechNb(b.w)+" mm")+ligne("Écart entre pistes", rechNb(b.s)+" mm")+
      ligne("Inductance", rechNb(1e6*b.L)+" µH", "à 3 % près")+ligne("Capacité d'accord", Math.round(pF)+" pF", "puce comprise")+
      ligne("Qualité Q", Math.round(b.Q), "bobine seule")+"</ul>"+
    '<div class="nfcDessin">'+rrSvgDessin(formes, {L:r.L, W:r.W}, z, r.bornes.map(p=>({x:p[0], y:p[1]})),
      {x1:Math.max(0, z.x1-m), y1:Math.max(0, z.y1-m), x2:Math.min(r.L, z.x2+m), y2:Math.min(r.W, z.y2+m)}, [{b:rrBoite(formes[0].p), c:"#b45309", nom:"bobine et bornes"}], "La bobine vue de dessus")+"</div>"+
    "<p><b>Le condensateur</b>, en parallèle sur les deux bornes : "+ajout(50)+" ; "+ajout(28.5)+". La capacité de la vôtre est dans sa fiche technique. "+
      "Les pistes en ajoutent environ 3 pF, comptés ici.</p>"+
    "<p><b>Sur la carte</b> : aucun cuivre dans la zone, sur aucune couche, à part la bobine et son pont : une piste sur l'autre face, avec deux vias de 0,6 mm percés à 0,3. Une masse sous la bobine lui ôterait la moitié de son inductance.</p>"+
    '<div class="cliActions"><button class="tb on" data-cli-act="nfcdxf">⤓ Bobine .dxf</button></div>';
}
