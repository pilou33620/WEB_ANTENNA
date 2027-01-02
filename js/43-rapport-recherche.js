"use strict";
/* =============================================================================
   Antenne openEMS — 43-rapport-recherche.js
   Le rapport de la recherche automatique d'antenne, et ses exports.

   CE QUE CE FICHIER REND. Un document HTML AUTONOME : une fois ouvert dans son
   onglet, enregistré ou envoyé par courriel, il ne doit plus rien à la page —
   styles, courbes (SVG) et données des exports voyagent dedans. C'est ce qu'on
   remet au client avec le motif retenu.

   IL DIT CE QU'IL NE SAIT PAS. Une recherche arrêtée avant la phase complète
   n'a qu'un S11 grossier ; un finaliste sans champ lointain n'a pas de
   rendement. Chaque nombre absent s'écrit « — » ou « non mesuré », jamais zéro,
   et le verdict en tête ne s'écrit « Conforme » que si la simulation COMPLÈTE
   du motif retenu tient TOUS les critères — et « sur la carte réelle » que si
   la vérification finale (etat.reelle, js/42 et js/45) a eu lieu et les tient.

   IL LIT AUSSI UN ÉTAT ANCIEN. Sans `plan`, sans `reelle`, sans `reseau`, avec
   une zone qui porte encore `hb` : chaque rubrique nouvelle se tait ou dit
   « non vérifié », rien ne lève.

   Ce qui vient d'ailleurs : rapEscHtml, rapGainRealise (31-rapport.js),
   conContour (20-conception.js), antMatiere (33-pieces.js), telecharger
   (06-ouverture.js), RECH et RECH_PROTOCOLES (40-cahier.js), rechAdapter
   (42-recherche.js) quand la courbe adaptée n'est pas dans l'état.
   ============================================================================= */

/* ---------- Écrire un nombre, une fréquence, une date ---------- */
/* À la française, et SANS dépendre de l'unité d'affichage de la page (aF écrit
   dans ANT.uniteF) : le rapport se lit hors de l'outil. */
function rrNb(v,dec){
  if(v==null||v===""||!isFinite(v))return "—";
  return Number(v).toFixed(dec==null?2:dec).replace(".",",").replace("-","−");
}
/* Le même, sans zéros de queue : une cote « 12,5 » et non « 12,500 ». */
function rrNbc(v,dec){
  const t=rrNb(v,dec==null?3:dec);
  return t.indexOf(",")<0?t:t.replace(/0+$/,"").replace(/,$/,"");
}
function rrHz(f){
  if(f==null||!isFinite(f)||f<=0)return "—";
  return f>=1e9?rrNbc(f/1e9,4)+" GHz":rrNbc(f/1e6,2)+" MHz";
}
function rrDb(v,u){ return v==null||!isFinite(v)?"—":rrNb(v,1)+" "+(u||"dB"); }
function rrDate(d){
  const t=d==null?null:new Date(d);
  if(!t||isNaN(t))return "—";
  return t.toLocaleString("fr-FR",{dateStyle:"long", timeStyle:"short"});
}
function rrDuree(a,b){
  const s=(new Date(b)-new Date(a))/1000;
  if(!isFinite(s)||s<0)return "—";
  return s>=3600?Math.floor(s/3600)+" h "+Math.round(s%3600/60)+" min"
       :s>=60?Math.round(s/60)+" min":Math.round(s)+" s";
}
/* Le rendement : le cahier des charges le demande en dB, le solveur le rend en
   fraction. Les deux écritures côte à côte, pour qu'aucune ne soit à refaire. */
function rrRendDb(r){ return r>0&&isFinite(r)?10*Math.log10(r):null; }
function rrRend(r){
  const d=rrRendDb(r);
  return d==null?"non mesuré":rrNb(d,1)+" dB ("+rrNb(100*r,0)+" %)";
}
function rrValeur(v){
  if(v==null||v==="")return "non mesuré";
  if(typeof v==="number")return isFinite(v)?rrNbc(v,2):"non mesuré";
  if(typeof v==="boolean")return v?"oui":"non";
  return rapEscHtml(String(v));
}

const RR_TECHNOS={pcb:"Circuit imprimé", fil:"Fil ou métal embouti",
                  cms:"Composant CMS (empreinte du fabricant)",
                  fpc:"Film souple collé au boîtier (FPC)",
                  lds:"Métallisation du boîtier (LDS)",
                  fente:"Fente dans le plan de masse"};
function rrTechno(t){ return RR_TECHNOS[t]||String(t||"—"); }

/* ---------- Lire l'état ---------- */
/* Le dessin d'un finaliste : conEtatDessin() rend une CHAÎNE, mais l'état relu
   de localStorage peut l'avoir déjà dépliée. */
function rrDessin(fin){
  let d=fin&&fin.complet&&fin.complet.dessin;
  if(typeof d==="string"){ try{ d=JSON.parse(d); }catch(_){ d=null; } }
  return d&&Array.isArray(d.el)?d:null;
}
/* Le résultat que porte une simulation notée (un `complet`, ou `etat.reelle`). */
function rrRes(x){
  const r=x&&x.resultat;
  return r&&Array.isArray(r.f)&&Array.isArray(r.s11_db)&&r.f.length?r:null;
}
function rrResultat(fin){ return rrRes(fin&&fin.complet); }
/* Ce que « sur la carte réelle » ne dit pas : écrit sous le verdict, ici et en mode client (46-client.js). */
const RR_REELLE_LIMITE="Simulés : l'antenne, la masse de la carte et les pièces déclarées (boîtier, piles). Ses autres pistes, ses alimentations et ses composants ne le sont pas.";
/* La vérification sur la carte réelle, quand elle a abouti. */
function rrReelle(etat){
  const r=etat&&etat.reelle;
  return r&&!r.erreur&&typeof r.conforme==="boolean"?r:null;
}
/* Le S11 JUGÉ quand un réseau d'adaptation l'a corrigé : la courbe que l'état
   porte, sinon celle que rechAdapter recalcule. null = pas de réseau, ou courbe
   adaptée introuvable (le graphe ne montre alors que la brute, et le dit). */
function rrAdapte(x,spec){
  const r=rrRes(x), rs=rrResume(x).reseau;
  if(!r||!rs)return null;
  let a=rs.s11_db;
  if(!Array.isArray(a)&&typeof rechAdapter==="function"){
    try{ a=(rechAdapter(r,spec.f1,spec.f2)||{}).s11_db; }catch(_){ a=null; }
  }
  return Array.isArray(a)&&a.length===r.s11_db.length?a:null;
}
function rrResume(x){ return (x&&x.resume)||{}; }
function rrNote(x){ return x&&!x.erreur&&isFinite(x.note)?x.note:-Infinity; }

/* Le retenu. `meilleur` est l'index que la recherche a arrêté ; sans lui (−1 :
   aucun conforme, ou recherche interrompue), on montre le mieux noté parmi
   ceux qui ont une simulation complète — « le moins éloigné », pas « le bon ». */
function rrRetenu(etat){
  const fs=(etat&&etat.finalistes)||[];
  if(fs[etat&&etat.meilleur])return fs[etat.meilleur];
  let m=null;
  for(const f of fs)if(f.complet&&!f.complet.erreur&&(!m||rrNote(f.complet)>rrNote(m.complet)))m=f;
  return m;
}
/* Le critère manqué le plus loin du compte. Tous se comptent en dB ou en dBi :
   les écarts se comparent tels quels. */
function rrPireEcart(ecarts){
  let pire=null, d=-1;
  for(const e of ecarts||[]){
    if(e.ok||e.voulu==null)continue;
    const g=typeof e.voulu==="number"&&typeof e.obtenu==="number"&&isFinite(e.obtenu)
          ?Math.abs(e.obtenu-e.voulu):0;
    if(!pire||g>d){ pire=e; d=g; }
  }
  return pire&&{e:pire, ecart:d};
}

/* ---------- Le cuivre : contours fermés ---------- */
/* Une piste devient son contour. shortcut: bouts droits et angles en onglet
   (plafonnés à 2 largeurs) ; à reprendre si l'on exporte un jour des pistes à
   bouts ronds. */
function rrPisteContour(pts,w){
  const p=(pts||[]).filter((q,i,t)=>!i||q[0]!==t[i-1][0]||q[1]!==t[i-1][1]);
  if(p.length<2||!(w>0))return null;
  const n=[];
  for(let i=0;i+1<p.length;i++){
    const dx=p[i+1][0]-p[i][0], dy=p[i+1][1]-p[i][1], l=Math.hypot(dx,dy);
    n.push([-dy/l, dx/l]);
  }
  const g=[], d=[];
  for(let i=0;i<p.length;i++){
    const a=n[Math.max(i-1,0)], b=n[Math.min(i,n.length-1)];
    let mx=a[0]+b[0], my=a[1]+b[1];
    const l=Math.hypot(mx,my);
    if(l<1e-9){ mx=a[0]; my=a[1]; }else{ mx/=l; my/=l; }
    const k=w/2/Math.max(mx*a[0]+my*a[1],0.25);
    g.push([p[i][0]+mx*k, p[i][1]+my*k]);
    d.unshift([p[i][0]-mx*k, p[i][1]-my*k]);
  }
  return [].concat.apply([],g.concat(d));
}
function rrContour(el){
  if(!el)return null;
  if(el.type==="piste")return rrPisteContour(el.pts,el.w);
  if(el.type==="via")return el.d>0?conContour({type:"disque", cx:el.x, cy:el.y, r:el.d/2}):null;
  return conContour(el);
}
/* Les formes du dessin, chacune avec son contour et le nom de sa couche. */
function rrFormes(d){
  const noms={};
  for(const c of (d&&d.pile)||[])if(c.k==="cu")noms[c.uid]=c.nom;
  const cuivres=Object.keys(noms);
  const out=[];
  for(const el of (d&&d.el)||[]){
    const p=rrContour(el);
    if(!p||p.length<6||p.some(v=>!isFinite(v)))continue;
    out.push({el:el, p:p, via:el.type==="via", trou:!!el.trou&&el.type!=="via",
              couche:el.type==="via"?"Vias":(noms[el.cu]||String(el.cu==null?"Cuivre":el.cu)),
              dessus:el.type==="via"||!cuivres.length||String(el.cu)===cuivres[0]});
  }
  return out;
}
function rrBoite(p){
  const b={x1:Infinity, y1:Infinity, x2:-Infinity, y2:-Infinity};
  for(let i=0;i+1<p.length;i+=2){
    b.x1=Math.min(b.x1,p[i]); b.x2=Math.max(b.x2,p[i]);
    b.y1=Math.min(b.y1,p[i+1]); b.y2=Math.max(b.y2,p[i+1]);
  }
  return b;
}

/* =============================================================================
   Les exports — chacun rend {nom, contenu, mime}, ou null s'il n'a rien à écrire
   ============================================================================= */
function rrNomFichier(fin,ext){
  const c=(fin&&fin.cand)||{};
  return ("recherche-"+(c.id||"antenne")+"-"+(c.motif||"motif"))
    .replace(/[^0-9a-zA-Z_.-]/g,"_")+ext;
}
function rrFinDefaut(fin){
  return fin||(typeof RECH!=="undefined"&&RECH.etat?rrRetenu(RECH.etat):null);
}

/* Ce qu'on exporte du retenu : sa vérification sur la carte réelle quand elle
   existe, sinon sa simulation complète sur carte équivalente. `reelle` non
   donné = celle de RECH.etat, si `fin` en est bien le retenu. */
function rrSource(fin,reelle){
  if(reelle===undefined)
    reelle=typeof RECH!=="undefined"&&RECH.etat&&rrRetenu(RECH.etat)===fin?RECH.etat.reelle:null;
  const r=reelle&&!reelle.erreur?rrRes(reelle):null;
  return r?{r:r, reel:true, reseau:rrResume(reelle).reseau}
          :{r:rrResultat(fin), reel:false, reseau:rrResume(fin&&fin.complet).reseau};
}
const RR_SOURCE=["simulation complete sur la carte equivalente (masse de la carte hors zone)",
                 "verification finale sur la carte reelle (motif injecte dans la carte importee)"];

/* Touchstone à un port, dans la convention d'antExportS1p (16-resultats.js) :
   « # HZ S RI R <R du port> ». */
function rechExportS1p(fin,reelle){
  fin=rrFinDefaut(fin);
  const src=rrSource(fin,reelle), r=src.r, d=rrDessin(fin);
  if(!r||!r.s11_re||!r.s11_im)return null;
  const port=((d&&d.ports)||[]).find(p=>p.excite)||{};
  const R=port.R>0?port.R:50;
  const l=["! Antenne openEMS — recherche automatique — "+(fin.cand.nom||fin.cand.id||""),
           "! "+new Date().toISOString(),
           "! "+RR_SOURCE[+src.reel]]
    .concat(src.reseau?["! S11 brut de l'antenne, SANS le reseau d'adaptation"]:[],
            r.correction_f?["! Tres petite carte : frequences relevees de "+rrNbc(100*(r.correction_f-1),1)+" % par rapport au calcul"]:[],["# HZ S RI R "+R]);
  for(let i=0;i<r.f.length;i++)l.push([r.f[i],r.s11_re[i],r.s11_im[i]].join("  "));
  return {nom:rrNomFichier(fin,(src.reel?"-carte-reelle":"")+".s1p"), contenu:l.join("\r\n"), mime:"text/plain;charset=utf-8"};
}

/* LA MESURE DE LA CARTE FABRIQUÉE : le .s1p d'un analyseur de réseau (NanoVNA…) → {f, s11_re, s11_im, s11_db, z_re, z_im}.
   L'inverse de rechExportS1p. Lève une phrase claire si le fichier ne se lit pas. */
function rechLireS1p(texte){
  let u=1e9, fmt="MA", R=50;                                   // les défauts du format Touchstone
  const pts=[];
  for(const brute of String(texte).split(/\r?\n/)){
    const l=brute.split("!")[0].trim();
    if(!l)continue;
    if(l[0]==="#"){
      const m=l.slice(1).trim().toUpperCase().split(/\s+/), i=m.indexOf("R");
      u={HZ:1, KHZ:1e3, MHZ:1e6, GHZ:1e9}[m.find(x=>/HZ$/.test(x))]||u;
      fmt=m.find(x=>/^(RI|MA|DB)$/.test(x))||fmt;
      if(m.some(x=>/^[YZHG]$/.test(x)))throw new Error("Ce fichier ne contient pas des paramètres S.");
      if(i>=0)R=+m[i+1];
      continue;
    }
    const v=l.split(/\s+/).map(Number);
    if(v.length!==3||!v.every(isFinite))throw new Error("Ligne illisible : « "+l.slice(0, 40)+" ». Il faut un fichier .s1p (un seul port).");
    const t=v[2]*Math.PI/180, a=fmt==="DB"?Math.pow(10, v[1]/20):v[1];
    pts.push([v[0]*u].concat(fmt==="RI"?[v[1], v[2]]:[a*Math.cos(t), a*Math.sin(t)]));
  }
  if(R!==50)throw new Error("Mesure faite sur "+R+" Ω : il faut 50 Ω.");
  if(pts.length<20)throw new Error("Le fichier ne contient que "+pts.length+" point(s) de mesure.");
  pts.sort((a, b)=>a[0]-b[0]);
  const m={f:[], s11_re:[], s11_im:[], s11_db:[], z_re:[], z_im:[]};
  pts.forEach(function([f, a, b]){
    const d=(1-a)*(1-a)+b*b||1e-12;
    m.f.push(f); m.s11_re.push(a); m.s11_im.push(b); m.s11_db.push(20*Math.log10(Math.max(Math.hypot(a, b), 1e-6)));
    m.z_re.push(50*(1-a*a-b*b)/d); m.z_im.push(100*b/d);
  });
  return m;
}
/* CE QUE LA MESURE DIT, ET QUOI CORRIGER : la bande tient-elle, l'écart au calcul, la longueur à reprendre (f ∝ 1/L), et le
   réseau d'adaptation si la longueur ne suffit pas. → {ok, lignes, long (facteur de longueur ou null)} */
function rechMesureDire(m, etat, spec){
  const pire=rechPireS11(m, spec.f1, spec.f2), fc=(spec.f1+spec.f2)/2, dB=v=>rrNb(v, 1)+" dB", hz=v=>rrNb(v/1e6, 0)+" MHz";
  if(pire==null)return {ok:false, long:null, lignes:["La mesure va de "+hz(m.f[0])+" à "+hz(m.f[m.f.length-1])+
    " : elle ne couvre pas la bande. Mesurez de "+hz(0.75*spec.f1)+" à "+hz(1.25*spec.f2)+"."]};
  let k=-1;
  m.f.forEach((f, i)=>{ if(f>0.7*fc&&f<1.4*fc&&(k<0||m.s11_db[i]<m.s11_db[k]))k=i; });
  const f0=m.f[k], ok=pire<=spec.s11_db, fin=rrRetenu(etat), reel=rrReelle(etat), q=rrResume(reel||fin&&fin.complet);
  const l=["Mesuré : creux à "+hz(f0)+" ("+dB(m.s11_db[k])+"), "+dB(pire)+" au pire dans la bande pour "+dB(spec.s11_db)+" demandés : "+
    (ok?"la carte tient la bande.":"la carte ne tient pas la bande.")];
  if(q.f0>0)l.push("Calculé : creux à "+hz(q.f0)+", "+dB(q.s11_pire_db)+" au pire. La mesure est "+rrNbc(Math.abs(100*(f0/q.f0-1)), 1)+" % plus "+(f0<q.f0?"bas":"haut")+"."+
    (q.reseau?" Ce calcul compte le réseau d'adaptation : il faut l'avoir monté sur la carte.":""));
  if(ok)return {ok:true, long:null, lignes:l};
  /* la bande recentrée si elle est à moins de 10 % ; au-delà (butée de rechRecentre), le creux au centre */
  const rc=rechRecentre(m, spec), long=rc&&rc.gain_db>=0.5&&Math.abs(rc.k-1)<0.099?1/rc.k:Math.abs(f0/fc-1)>0.05?f0/fc:1;
  const mieux=rechPireS11(m, spec.f1*long, spec.f2*long);
  if(Math.abs(long-1)>=0.0025)l.push("À faire : "+(long<1?"raccourcir":"allonger")+" l'antenne de "+rrNbc(100*Math.abs(long-1), 1)+" % (longueur × "+rrNbc(long, 3)+")"+
    (mieux!=null?" : la bande tiendrait alors "+dB(mieux)+" au pire.":"."));
  if(!q.reseau&&!(mieux<=spec.s11_db)){
    const a=etat&&etat.lieu?rechAdapterPlaces(m, spec.f1, spec.f2, etat.lieu, spec.s11_db):rechAdapter(m, spec.f1, spec.f2), e=a&&a.reseau.elements;
    l.push("La longueur seule ne suffit pas : l'impédance est à reprendre. "+(e&&e.length?"Sans toucher au cuivre, ce réseau la corrige, de l'antenne vers la radio : "+
      e.map(x=>(x.ref?x.ref+" : ":"")+(x.type==="R"?"pont ":x.type==="L"?"bobine ":"condensateur ")+rrNbc(x.valeur, 2)+" "+x.unite+" en "+(x.pos==="serie"?"série":"parallèle")).join(", puis ")+
      " ("+dB(a.s11_pire_db)+" au pire"+(etat&&etat.lieu?"":", composants supposés parfaits")+").":"Aucun réseau simple n'y suffit : relancez la recherche avec plus de place."));
  }
  return {ok:false, long:long, lignes:l};
}
/* CE QU'UN RÉSULTAT AUTORISE À DIRE. « Conforme » tout court se lisait comme une promesse, même pour une antenne que 2 % d'écart
   de fabrication font sortir. La mesure, quand elle couvre la bande, l'emporte sur le calcul ; elle ne juge que le S11.
   `f` : la fiche jugée ; `reel` : elle l'a été sur la carte réelle ; `cand` : l'antenne retenue ; `taille` : la carte est en cause (rechTailleEnCause).
   → {id, cls ("ok", "att", "ko"), titre, texte, etapes:[{but, nom, ok, dit}], solutions:[texte]} */
function rechNiveau(f, reel, spec, etat, cand, taille){
  const q=f.resume||{}, t=q.tolerance, m=etat&&etat.mesure, dB=v=>rrNb(v, 1)+" dB", veut=dB(spec.s11_db)+" demandés";
  const mesure=m?rechPireS11(m, spec.f1, spec.f2):null, tenu=mesure!=null&&mesure<=spec.s11_db;
  const autres=(f.ecarts||[]).some(e=>e.id!=="s11"&&e.voulu!=null&&e.ok!==true);
  const rac=cand&&typeof rechRaccordDit==="function"?rechRaccordDit(cand):null;
  const hesite=reel&&!taille&&!q.alerte&&!(rac&&rac.ko)&&rechFragile(f, spec)?rechHesite(f, spec):0;
  let id, cls, titre, texte, proto, serie="Pas encore : il faut d'abord mesurer un prototype.";
  if(mesure!=null&&!tenu){
    id="mesure"; cls="ko"; titre="Non conforme à la mesure";
    texte="La carte fabriquée donne "+dB(mesure)+" au pire dans la bande, pour "+veut+" : la mesure l'emporte sur le calcul.";
    proto="Fabriqué et mesuré : à corriger, puis à remesurer.";
  }else if(tenu&&!autres){
    id="valide"; cls="ok"; titre="Validé par la mesure";
    texte="Le S11 tient sur la carte fabriquée : "+dB(mesure)+" au pire mesurés dans la bande, pour "+veut+". L'efficacité, elle, vient du calcul.";
    proto="Fabriqué et mesuré.";
    serie="S11 validé. Avant de lancer la série : mesurez 3 à 5 cartes dans leur boîtier, puis faites vérifier l'efficacité et la certification radio en laboratoire.";
  }else if(!f.conforme){
    id="ko"; cls="ko"; titre="Non conforme";
    texte="La plus proche du cahier des charges : elle ne le tient pas en entier."+(tenu?" Le S11 mesuré tient, mais pas un autre critère.":"");
    proto="Pas encore : aucune antenne ne tient la demande.";
  }else if(rechFragile(f, spec)){
    id="fragile"; cls="att"; titre="Fragile";
    texte="Elle tient le cahier des charges telle que calculée, mais plus si sa fréquence bouge de "+rrNbc(t.pct, 1)+" % : "+dB(t.s11_pire_db)+" pour "+veut+". "+
      (t.pct>2?"La main, le corps ou le métal annoncés peuvent suffire.":"Un écart normal de fabrication peut suffire.")+
      (hesite?" Le calcul ne fixe sa fréquence qu'à "+rrNbc(hesite, 1)+" % près : agrandir la carte n'y changerait pas grand-chose. Elle est à régler après mesure d'un prototype.":"");
    proto=hesite?"Utile dès maintenant, pour régler l'antenne : mesurez-le, puis corrigez sa longueur.":"Pas encore : l'antenne est à améliorer avant de fabriquer.";
  }else{
    id="simule"; cls=q.alerte?"att":"ok"; titre="Conforme en simulation";
    texte=(t?"Elle tient le cahier des charges, même si sa fréquence bouge de "+rrNbc(t.pct, 1)+" % ("+dB(t.s11_pire_db)+").":
      "Elle tient le cahier des charges. Sa tenue aux écarts de fabrication n'a pas pu être calculée.")+" Ce n'est pas une garantie : il reste à la mesurer sur une carte fabriquée.";
    proto=q.alerte?"Pas encore : lisez d'abord l'alerte sur ce calcul.":!reel?"Pas encore : la vérification sur la carte réelle manque.":
      rac&&rac.ko?"Pas encore : la piste qui relie l'antenne n'est pas simulée.":"";
  }
  const pret=id==="simule"&&!proto, regler=id==="fragile"&&hesite>0, ok=id==="valide";
  return {id:id, cls:cls, titre:titre, texte:texte,
    etapes:[{but:"possible", nom:"Possible", ok:id!=="ko", dit:id==="ko"?(taille?"Pas sur cette carte, mais possible en l'agrandissant.":"Pas avec cette demande."):"Oui, une antenne tient la demande"+(mesure==null?" en simulation.":".")},
            {but:"proto", nom:"Prototype", ok:pret||ok||regler, dit:pret?"Prêt à fabriquer pour un essai : 3 à 5 cartes, à mesurer dans leur boîtier.":proto},
            {but:"serie", nom:"Série", ok:ok, dit:serie}],
    solutions:id==="fragile"||id==="ko"?rechSolutions(f, spec, regler):[]};
}
/* Ce que le client peut changer pour gagner de la marge. Rien pour une carte trop petite : rechTropPetite a déjà dit quoi faire. */
function rechSolutions(f, spec, regler){
  const l=[], u=typeof rechClient==="function"?rechClient(spec, "usage"):null, r=typeof rechClient==="function"?rechClient(spec, "reseau"):null;
  if(u&&/^(metal|corps|main)/.test(u.ou)&&u.dist>=0)l.push("Éloigner la carte "+(/^metal/.test(u.ou)?"du métal":u.ou==="main"?"de la main":"du corps")+" : "+rrNbc(u.dist, 1)+" mm aujourd'hui.");
  /* sous une demi-onde environ : 55 × 35 mm allongée à 55 × 45 à 1,6 GHz, de −8,5 à −14,0 dB à ± 2 % ; contre du métal, il prolonge déjà la masse */
  const c=typeof RECH!=="undefined"&&RECH.carte, ka=c&&typeof RECH_TAILLE_KA!=="undefined"?Math.PI*Math.hypot(c.L, c.W)*(spec.f1+spec.f2)/2/CON_C0:0;
  if(!regler&&ka>0&&ka<=RECH_TAILLE_KA&&!(u&&/^metal/.test(u.ou)))l.push("Agrandir la carte, à l'opposé de l'antenne : 10 mm de plus peuvent suffire. Sa masse est la moitié de l'antenne.");
  l.push("Agrandir la zone d'antenne, surtout en profondeur, loin de la masse.");
  if(r&&r.place==="non")l.push("Prévoir la place d'un réseau d'adaptation sur la carte.");
  const non=(typeof RECH_TECHNOS!=="undefined"?RECH_TECHNOS:[]).filter(t=>(spec.technos||[]).indexOf(t.id)<0&&!(t.id==="pcb"&&u&&/^metal/.test(u.ou))).map(t=>t.nom.replace(/ \(.*/, "").toLowerCase().replace("cms", "CMS"));
  if(non.length)l.push("Permettre une autre technologie, si le produit l'accepte : "+non.join(", ")+".");
  if(spec.piste_max>0&&spec.piste_max<1&&(spec.technos||[]).indexOf("pcb")>=0)l.push("Permettre une piste d'antenne plus large que "+rrNbc(spec.piste_max, 2)+" mm.");
  return l;
}
/* Le bouton « Comparer à ma mesure », en mode client et expert. La mesure reste avec le résultat, et part dans le rapport. */
function rechMesureOuvrir(){
  return new Promise(function(fait, rate){
    const c=document.createElement("input");
    c.type="file"; c.accept=".s1p,.txt";
    c.onchange=function(){
      const x=c.files[0];
      if(!x)return fait();
      x.text().then(function(t){
        if(!RECH.etat)throw new Error("Il n'y a plus de résultat à comparer.");
        RECH.etat.mesure=Object.assign(rechLireS1p(t), {nom:x.name});
        rechEtatGarder(); fait();
      }).catch(rate);
    };
    c.click();
  });
}

/* Le .csv : une ligne qui dit d'où viennent les nombres, les colonnes
   d'antExportCsv, puis le diagramme (une colonne par plan φ, en dB sous le
   maximum). Point-virgule et virgule décimale : c'est ce qu'un tableur français
   ouvre sans question. */
function rechExportCsv(fin,reelle){
  fin=rrFinDefaut(fin);
  const src=rrSource(fin,reelle), r=src.r;
  if(!r)return null;
  const fr=v=>v==null?"":String(v).replace(".",",");
  const col=k=>Array.isArray(r[k])?r[k]:[];
  const l=["source;"+RR_SOURCE[+src.reel]+(src.reseau?" - S11 brut, sans le reseau d'adaptation":""),
           "frequence_Hz;s11_dB;s11_reel;s11_imag;Z_reel_ohm;Z_imag_ohm;ROE"];
  for(let i=0;i<r.f.length;i++)
    l.push([r.f[i],r.s11_db[i],col("s11_re")[i],col("s11_im")[i],
            col("z_re")[i],col("z_im")[i],col("vswr")[i]].map(fr).join(";"));
  const nf=r.nf2ff;
  if(nf&&nf.theta&&nf.e_norm&&nf.e_norm.length){
    const plans=nf.e_norm.map((e,i)=>i).filter(i=>Array.isArray(nf.e_norm[i]));
    l.push("", "diagramme a "+fr(nf.f)+" Hz;dB sous le maximum"+
               (nf.dmax_dbi!=null?";directivite max "+fr(nf.dmax_dbi)+" dBi":""),
           "theta_deg"+plans.map(i=>";phi_"+fr((nf.phi||[])[i]==null?i:nf.phi[i])+"_deg_dB").join(""));
    for(let k=0;k<nf.theta.length;k++)
      l.push([nf.theta[k]].concat(plans.map(i=>
        +(20*Math.log10(Math.max(nf.e_norm[i][k]||0,1e-6))).toFixed(3))).map(fr).join(";"));
  }
  return {nom:rrNomFichier(fin,(src.reel?"-carte-reelle":"")+"-s11-diagramme.csv"), contenu:l.join("\r\n"),
          mime:"text/csv;charset=utf-8"};
}

/* DXF R12 ASCII, au plus court : une section ENTITIES, une POLYLINE fermée par
   forme, un calque par couche de cuivre. Millimètres, origine au coin bas-gauche
   de la carte, y vers le haut — le repère du dessin. Les découpes vont sur un
   calque « …_DECOUPE », les vias sur « VIAS » : rien n'est soustrait ici. */
function rrCalque(nom){
  return String(nom).normalize("NFD").replace(/[\u0300-\u036f]/g,"")
    .replace(/[^0-9a-zA-Z]+/g,"_").replace(/^_|_$/g,"").toUpperCase()||"CUIVRE";
}
function rechExportDxf(fin){
  fin=rrFinDefaut(fin);
  const formes=rrFormes(rrDessin(fin));
  if(!formes.length)return null;
  const n=v=>(+v).toFixed(4);
  const l=["999","Antenne openEMS - recherche automatique - unites : mm","0","SECTION","2","ENTITIES"];
  for(const f of formes){
    const c=rrCalque(f.couche)+(f.trou?"_DECOUPE":"");
    l.push("0","POLYLINE","8",c,"66","1","70","1");
    for(let i=0;i+1<f.p.length;i+=2)
      l.push("0","VERTEX","8",c,"10",n(f.p[i]),"20",n(f.p[i+1]),"30","0.0");
    l.push("0","SEQEND","8",c);
  }
  l.push("0","ENDSEC","0","EOF");
  return {nom:rrNomFichier(fin,".dxf"), contenu:l.join("\r\n")+"\r\n", mime:"application/dxf"};
}

/* [zone, cahier des charges] d'une recherche, tels qu'au lancement : RECH.zone et RECH.spec ont pu changer depuis. null si on ne sait pas. */
function rechDemande(e){ try{ return JSON.parse(e.signature); }catch(_){ return null; } }
function rechSpecDe(e){ return (rechDemande(e)||[])[1]||RECH.spec; }
function rrJson(etat,spec,carte){
  return {nom:"recherche-antenne.json", mime:"application/json",
          contenu:JSON.stringify({
            _note:"Recherche automatique d'antenne (js/42-recherche.js) : cahier des charges, "+
                  "carte équivalente, tous les essais rapides et les finalistes en simulation complète ; "+
                  "etat.plan = ce que le budget a laissé, etat.reelle = la vérification sur la carte réelle.",
            ecrit:new Date().toISOString(), spec:spec||null, carte:carte||null, etat:etat||null}, null, 1)};
}
/* LE RAPPORT DE DÉBOGAGE, en texte à coller : une ligne par calcul (rapide, complet, carte réelle)
   avec ce que le port a vu, le maillage et les alertes. */
function rrDiagLignes(etat){
  const L=[], un=(phase, x, nom)=>{ if(x)L.push({phase:phase, nom:nom, q:rrResume(x), erreur:x.erreur||""}); };
  ((etat&&etat.essais)||[]).forEach(x=>un("rapide", x.rapide, x.cand&&x.cand.id));
  ((etat&&etat.finalistes)||[]).forEach(x=>un("complet", x.complet, x.cand&&x.cand.id));
  if(etat&&etat.reelle)un("carte réelle", etat.reelle, "retenu");
  return L;
}
function rrDiagTexte(etat,spec){
  const v=(x, u)=>x==null?"?":rrNbc(x, 1)+(u||"");
  return {nom:"recherche-antenne-debogage.txt", mime:"text/plain;charset=utf-8", contenu:
    ["Rapport de débogage — recherche d'antenne — "+new Date().toISOString(),
     "Bande "+(spec?rrHz(spec.f1)+" – "+rrHz(spec.f2):"?")+" · phase "+((etat&&etat.phase)||"?")].concat(rrDiagLignes(etat).map(l=>{
      const q=l.q, d=q.diag||{};
      return "\n["+l.phase+"] "+(l.nom||"")+
        "\n  port : Z = "+v(d.z_re)+(d.z_im<0?" − ":" + ")+v(d.z_im==null?null:Math.abs(d.z_im))+"j Ω · f₀ "+rrHz(q.f0)+" · S11 min "+v(q.s11_min_db, " dB")+" · pire en bande "+v(q.s11_pire_db, " dB")+
        "\n  maillage : "+(d.lignes||[]).map(n=>n==null?"?":n).join(" × ")+" lignes · "+(d.cellules==null?"?":Math.round(d.cellules))+" cellules · maille diélectrique "+(d.maille_die_mm==null?"?":rrNbc(d.maille_die_mm, 3))+" mm"+
        "\n  cuivre : ignoré par openEMS "+(d.cuivre_ignore||0)+" · tenu par une ligne d'axe "+(d.cuivre_axe?d.cuivre_axe.x+" en x, "+d.cuivre_axe.y+" en y":"0")+" · ponts de maille "+(d.ponts||0)+" · écarts ouverts "+(d.ecarts_ouverts||0)+
        "\n  calcul : "+v(d.duree_s, " s")+" (devis "+v(d.devis_s, " s")+") · "+(d.fils==null?"?":d.fils)+" fil(s) · "+(d.pas==null?"?":d.pas)+" pas · énergie "+v(d.energie_db, " dB")+" · tâche "+(d.tache||"?")+
        (q.alerte?"\n  ALERTE : "+q.alerte:"")+(q.controle?"\n  contrôle : "+q.controle:"")+(q.repris?"\n  repris : "+q.repris:"")+(q.retouche?"\n  retouche mesurée : "+q.retouche:"")+(q.reseau?"\n  jugé derrière un réseau d'adaptation":"")+
        (l.erreur?"\n  erreur : "+l.erreur:"")+((d.avis||[]).length?"\n  avis : "+d.avis.join(" ; "):"")+
        (q.diag?"":"\n  (pas de carnet : calcul fait avant cette version)");
    })).join("\n")+"\n"};
}
function rechExportJson(){
  const R=typeof RECH!=="undefined"?RECH:{};
  return rrJson(R.etat,rechSpecDe(R.etat),R.carte);
}

function rechTelecharger(x){
  if(!x)return false;
  telecharger(new Blob([x.contenu],{type:x.mime}), x.nom);
  return true;
}

/* =============================================================================
   Les figures (SVG en ligne)
   ============================================================================= */
const RR_COULEURS=["#1b62c4","#c2410c","#15803d","#7e22ce"];

/* La courbe S11 du retenu, la bande à tenir et le seuil. Les autres finalistes
   en gris : on voit d'un coup d'œil de combien le retenu les devance. Avec un
   réseau d'adaptation, le trait plein est le S11 ADAPTÉ (celui qu'on juge) et
   la courbe brute passe en pointillé ; la carte réelle en orange. */
function rrSvgS11(retenu,autres,spec,reelle,mesure){
  const r=rrResultat(retenu);
  if(!r)return "";
  const W=720, H=314, g=54, dr=40, h=16, b=52;
  const f1=r.f[0], f2=r.f[r.f.length-1];
  const ad=rrAdapte(retenu.complet,spec), rs=rrResume(retenu.complet).reseau;
  const rl=reelle&&!reelle.erreur?rrRes(reelle):null, adl=rl&&rrAdapte(reelle,spec), rsl=rl&&rrResume(reelle).reseau;
  const fini=r.s11_db.concat(ad||[],rl?rl.s11_db:[],adl||[]).filter(isFinite);
  const bas=Math.min(-30, 5*Math.floor(Math.min.apply(null,fini.concat([spec.s11_db||-10]))/5));
  const X=f=>+(g+(f-f1)/(f2-f1||1)*(W-g-dr)).toFixed(1);
  const Y=v=>+(h+(0-Math.max(Math.min(v,0),bas))/(0-bas)*(H-h-b)).toFixed(1);
  const trace=(q,db)=>q.f.map((f,i)=>isFinite((db||q.s11_db)[i])?X(f)+","+Y((db||q.s11_db)[i]):"").filter(Boolean).join(" ");
  /* Une courbe et son éventuelle brute : sans courbe adaptée connue, la brute seule, en pointillé. */
  const courbe=(q,a,reseau,c)=>(reseau?'<polyline points="'+trace(q)+'" fill="none" stroke="'+c+'" stroke-width="1.4" stroke-dasharray="5 4"/>':'')+
    (a||!reseau?'<polyline points="'+trace(q,a)+'" fill="none" stroke="'+c+'" stroke-width="2.2"/>':'');
  const borne=f=>Math.min(Math.max(f,f1),f2);
  let s='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Courbe S11">';
  if(spec.f1<f2&&spec.f2>f1)
    s+='<rect x="'+X(borne(spec.f1))+'" y="'+h+'" width="'+(X(borne(spec.f2))-X(borne(spec.f1))).toFixed(1)+
       '" height="'+(H-h-b)+'" fill="#1b62c4" opacity=".1"/>';
  for(let v=0;v>=bas;v-=10)
    s+='<line x1="'+g+'" x2="'+(W-dr)+'" y1="'+Y(v)+'" y2="'+Y(v)+'" stroke="#d6d9de"/>'+
       '<text x="'+(g-6)+'" y="'+(Y(v)+4)+'" text-anchor="end">'+rrNb(v,0)+'</text>';
  for(let i=0;i<=4;i++){
    const f=f1+(f2-f1)*i/4;
    s+='<line x1="'+X(f)+'" x2="'+X(f)+'" y1="'+h+'" y2="'+(H-b)+'" stroke="#eceef1"/>'+
       '<text x="'+X(f)+'" y="'+(H-b+15)+'" text-anchor="middle">'+rrHz(f)+'</text>';
  }
  if(isFinite(spec.s11_db))
    s+='<line x1="'+g+'" x2="'+(W-dr)+'" y1="'+Y(spec.s11_db)+'" y2="'+Y(spec.s11_db)+
       '" stroke="#b42318" stroke-dasharray="6 4"/><text x="'+(W-dr-4)+'" y="'+(Y(spec.s11_db)-5)+
       '" text-anchor="end" fill="#b42318">seuil '+rrDb(spec.s11_db)+'</text>';
  for(const a of autres){
    const q=rrResultat(a);
    if(q&&a!==retenu)s+='<polyline points="'+trace(q)+'" fill="none" stroke="#9aa1ab" stroke-width="1"/>';
  }
  s+=courbe(r,ad,rs,"#1b62c4");
  if(rl)s+=courbe(rl,adl,rsl,"#c2410c");
  if(mesure){
    const i=mesure.f.map((f,k)=>f>=f1&&f<=f2?k:-1).filter(k=>k>=0);
    s+='<polyline points="'+trace({f:i.map(k=>mesure.f[k]), s11_db:i.map(k=>mesure.s11_db[k])})+'" fill="none" stroke="#15803d" stroke-width="2.2"/>';
  }
  s+='<text x="'+g+'" y="'+(H-20)+'">S11 (dB) — '+(mesure?'votre mesure en vert, ':'')+'retenu en bleu'+(rl?mesure?', carte réelle en orange':', le même sur la carte réelle en orange':'')+
     ', autres finalistes en gris, bande à tenir en bleu clair</text>';
  if(rs||rsl)
    s+='<text x="'+g+'" y="'+(H-5)+'">'+(ad||adl?'Trait plein : avec le réseau d\'adaptation. Pointillé : S11 brut de l\'antenne seule.'
       :'Pointillé : S11 brut de l\'antenne seule (la courbe adaptée n\'a pas été conservée).')+'</text>';
  return s+'</svg>';
}

/* Le diagramme polaire : les plans que le résultat porte, pas un de plus.
   e_norm est une amplitude normalisée à 1 : 20 log, comme antFfDessiner. */
function rrSvgPolaire(nf){
  if(!nf||!Array.isArray(nf.theta)||!Array.isArray(nf.e_norm))return "";
  const plans=nf.e_norm.map((e,i)=>i).filter(i=>Array.isArray(nf.e_norm[i])&&nf.e_norm[i].length);
  if(!plans.length)return "";
  const W=380, H=400, cx=W/2, cy=186, R=140, PLAGE=30;
  let s='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Diagramme de rayonnement">';
  for(let i=1;i<=3;i++)
    s+='<circle cx="'+cx+'" cy="'+cy+'" r="'+(R*i/3).toFixed(1)+'" fill="none" stroke="#d6d9de"/>'+
       '<text x="'+(cx+3)+'" y="'+(cy-R*i/3+11).toFixed(1)+'" fill="#6b7280">'+rrNb(-PLAGE+PLAGE*i/3,0)+'</text>';
  for(let a=0;a<360;a+=30){
    const t=a*Math.PI/180;
    s+='<line x1="'+cx+'" y1="'+cy+'" x2="'+(cx+R*Math.sin(t)).toFixed(1)+'" y2="'+(cy-R*Math.cos(t)).toFixed(1)+
       '" stroke="#eceef1"/><text x="'+(cx+(R+15)*Math.sin(t)).toFixed(1)+'" y="'+(cy-(R+15)*Math.cos(t)+4).toFixed(1)+
       '" text-anchor="middle">'+a+'°</text>';
  }
  plans.forEach(function(ip,k){
    const pts=[];
    for(let i=0;i<nf.theta.length;i++){
      const db=20*Math.log10(Math.max(nf.e_norm[ip][i]||0,1e-6));
      const r=R*Math.max(0,db+PLAGE)/PLAGE, t=nf.theta[i]*Math.PI/180;
      pts.push((cx+r*Math.sin(t)).toFixed(1)+","+(cy-r*Math.cos(t)).toFixed(1));
    }
    const c=RR_COULEURS[k%RR_COULEURS.length];
    s+='<polyline points="'+pts.join(" ")+'" fill="none" stroke="'+c+'" stroke-width="2"/>'+
       '<rect x="'+(14+k*92)+'" y="'+(H-22)+'" width="14" height="4" fill="'+c+'"/>'+
       '<text x="'+(33+k*92)+'" y="'+(H-16)+'">φ = '+rrNbc((nf.phi||[])[ip]==null?ip:nf.phi[ip],1)+'°</text>';
  });
  return s+'</svg>';
}

/* Le dessin coté. `vue` = la fenêtre en mm ; `cotes` = les boîtes à coter
   (largeur dessous, hauteur à gauche). y vers le haut, comme la carte. */
/* Ce qui est porté EN HAUTEUR (dessin.prims : les primitives `motif` du finaliste, z compté du
   dessous de la carte) : un fil est sa ligne brisée `pts`, tout le reste sa boîte `a`–`b`. */
function rrPrims(d){
  const out=[];
  for(const o of (d&&d.prims)||[]){
    const pts=Array.isArray(o.pts)?o.pts:(Array.isArray(o.a)&&Array.isArray(o.b)?[o.a,o.b]:null);
    if(!pts||pts.length<2||pts.some(q=>!Array.isArray(q)||q.slice(0,3).some(v=>!isFinite(v))))continue;
    out.push({fil:o.type==="fil", metal:o.type==="fil"||o.materiau==="metal", pts:pts});
  }
  return out;
}
/* Une primitive projetée sur deux axes (i, j ∈ 0,1,2) par les fonctions d'écran X et Y. */
function rrSvgPrim(o,i,j,X,Y){
  if(o.fil)return '<polyline points="'+o.pts.map(q=>X(q[i])+","+Y(q[j])).join(" ")+
                  '" fill="none" stroke="#7a2e0e" stroke-width="1.6" stroke-linejoin="round"/>';
  const a=o.pts[0], b=o.pts[1];
  const x=Math.min(X(a[i]),X(b[i])), y=Math.min(Y(a[j]),Y(b[j]));
  return '<rect x="'+x+'" y="'+y+'" width="'+Math.max(Math.abs(X(a[i])-X(b[i])),1.2).toFixed(2)+'" height="'+
         Math.max(Math.abs(Y(a[j])-Y(b[j])),1.2).toFixed(2)+'" '+
         (o.metal?'fill="#7a2e0e" fill-opacity="0.8"':'fill="#7c5cc4" fill-opacity="0.3" stroke="#7c5cc4"')+'/>';
}
/* LA VUE DE CÔTÉ : la carte en coupe, la hauteur de la zone, et ce qui monte au-dessus. L'axe
   horizontal est celui qui va du bord de carte vers la masse. */
function rrSvgProfil(prims,carte,zone,zc){
  const i=(carte.bord==="haut"||carte.bord==="bas")?1:0;
  let zant=zc;
  for(const o of prims)for(const q of o.pts)zant=Math.max(zant,q[2]);
  const zmax=Math.max(zant,zc+(zone.h||0));
  const a=i?zone.y1:zone.x1, b=i?zone.y2:zone.x2, mg=Math.max(b-a,zmax)*0.25;
  const vue={x1:a-mg, x2:b+mg, y1:-zmax*0.15, y2:zmax*1.15};
  const W=470, m=46, k=Math.min((W-2*m)/(vue.x2-vue.x1), 260/(vue.y2-vue.y1));
  const H=Math.round(2*m+(vue.y2-vue.y1)*k);
  const X=x=>+(m+(x-vue.x1)*k).toFixed(2), Y=z=>+(m+(vue.y2-z)*k).toFixed(2);
  const c0=Math.max(vue.x1,0), c1=Math.min(vue.x2,i?carte.W:carte.L);
  let s='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Vue de côté">'+
        '<rect x="'+X(c0)+'" y="'+Y(zc)+'" width="'+((c1-c0)*k).toFixed(2)+'" height="'+Math.max(zc*k,1.5).toFixed(2)+'" fill="#b9cdb4" stroke="#55705a"/>'+
        '<rect x="'+X(a)+'" y="'+Y(zc+(zone.h||0))+'" width="'+((b-a)*k).toFixed(2)+'" height="'+Math.max((zone.h||0)*k,1).toFixed(2)+
        '" fill="none" stroke="#b42318" stroke-dasharray="5 3"/>';
  for(const o of prims)s+=rrSvgPrim(o,i,2,X,Y);
  const haut=zant-zc, xl=X(b)+16;
  if(haut>0.01)
    s+='<g stroke="#8a4b12" fill="#8a4b12"><path d="M'+xl+' '+Y(zc)+'V'+Y(zant)+'M'+(xl-4)+' '+Y(zc)+'h8M'+(xl-4)+' '+Y(zant)+'h8" fill="none"/>'+
       '<text stroke="none" x="'+(xl+6)+'" y="'+((Y(zc)+Y(zant))/2+4).toFixed(1)+'">'+rrNbc(haut,2)+'</text></g>';
  return s+'<text x="'+m+'" y="16" font-weight="600">Vue de côté</text>'+
         '<text x="'+m+'" y="30" fill="#6b7280">zone en pointillé rouge · hauteur de l\'antenne sur la carte, en mm</text></svg>';
}

function rrSvgDessin(formes,carte,zone,ports,vue,cotes,titre,prims){
  /* Une zone étroite et haute ne doit pas remplir la page : hauteur plafonnée. */
  const W=470, m=46, k=Math.min((W-2*m)/Math.max(vue.x2-vue.x1,1e-6), 400/Math.max(vue.y2-vue.y1,1e-6));
  const H=Math.round(2*m+(vue.y2-vue.y1)*k);
  const X=x=>+(m+(x-vue.x1)*k).toFixed(2), Y=y=>+(m+(vue.y2-y)*k).toFixed(2);
  const id="rr"+Math.round(vue.x1*1000)+"_"+Math.round(vue.x2*1000);
  let s='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+rapEscHtml(titre)+'">'+
        '<clipPath id="'+id+'"><rect x="'+m+'" y="'+m+'" width="'+((vue.x2-vue.x1)*k).toFixed(1)+'" height="'+(H-2*m)+'"/></clipPath>'+
        '<g clip-path="url(#'+id+')">'+
        '<rect x="'+X(0)+'" y="'+Y(carte.W)+'" width="'+(carte.L*k).toFixed(2)+'" height="'+(carte.W*k).toFixed(2)+
        '" fill="#e7efe4" stroke="#55705a"/>';
  /* Le dessous, ses découpes, puis le dessus et les vias : une découpe de masse
     peinte après le dessus effacerait l'antenne qui passe au-dessus d'elle. */
  const rang=f=>f.via?3:f.trou?1:f.dessus?2:0;
  for(const f of formes.slice().sort((a,b)=>rang(a)-rang(b))){
    const pts=[];
    for(let i=0;i+1<f.p.length;i+=2)pts.push(X(f.p[i])+","+Y(f.p[i+1]));
    s+='<polygon points="'+pts.join(" ")+'" fill="'+(f.via?"#374151":f.trou?"#e7efe4":f.dessus?"#c8772a":"#5b8fd6")+
       '" fill-opacity="'+(f.via||f.trou?1:f.dessus?0.85:0.4)+'"/>';
  }
  if(zone&&zone.pts)
    s+='<polygon points="'+zone.pts.map(p=>X(p[0])+","+Y(p[1])).join(" ")+'" fill="none" stroke="#b42318" stroke-dasharray="5 3"/>';
  else if(zone)
    s+='<rect x="'+X(zone.x1)+'" y="'+Y(zone.y2)+'" width="'+((zone.x2-zone.x1)*k).toFixed(2)+'" height="'+
       ((zone.y2-zone.y1)*k).toFixed(2)+'" fill="none" stroke="#b42318" stroke-dasharray="5 3"/>';
  if(zone&&zone.ligne){
    const l=zone.ligne;
    s+='<rect x="'+X(l.x1)+'" y="'+Y(l.y2)+'" width="'+((l.x2-l.x1)*k).toFixed(2)+'" height="'+
       ((l.y2-l.y1)*k).toFixed(2)+'" fill="none" stroke="#1d6fd1" stroke-dasharray="5 3"/>';
  }
  for(const o of prims||[])s+=rrSvgPrim(o,0,1,X,Y);
  for(const p of ports||[])
    if(isFinite(p.x)&&isFinite(p.y))
      s+='<circle cx="'+X(p.x)+'" cy="'+Y(p.y)+'" r="4" fill="#fff" stroke="#111" stroke-width="1.5"/>'+
         '<circle cx="'+X(p.x)+'" cy="'+Y(p.y)+'" r="1.2" fill="#111"/>';
  s+='</g>';
  cotes.forEach(function(c,i){
    const b=c.b, d=12+15*i;
    const xa=X(Math.max(b.x1,vue.x1)), xb=X(Math.min(b.x2,vue.x2));
    const ya=Y(Math.min(b.y2,vue.y2)), yb=Y(Math.max(b.y1,vue.y1));
    const yl=H-m+d, xl=m-d;
    s+='<g stroke="'+c.c+'" fill="'+c.c+'"><path d="M'+xa+' '+yl+'H'+xb+'M'+xa+' '+(yl-4)+'v8M'+xb+' '+(yl-4)+
       'v8M'+xl+' '+ya+'V'+yb+'M'+(xl-4)+' '+ya+'h8M'+(xl-4)+' '+yb+'h8" fill="none"/>'+
       '<text stroke="none" x="'+((xa+xb)/2).toFixed(1)+'" y="'+(yl-3)+'" text-anchor="middle">'+rrNbc(b.x2-b.x1,2)+'</text>'+
       '<text stroke="none" transform="translate('+(xl-3)+' '+((ya+yb)/2).toFixed(1)+') rotate(-90)" text-anchor="middle">'+
       rrNbc(b.y2-b.y1,2)+'</text></g>';
  });
  s+='<text x="'+m+'" y="16" font-weight="600">'+rapEscHtml(titre)+'</text>'+
     '<text x="'+m+'" y="30" fill="#6b7280">'+cotes.map(c=>c.nom).join(" · ")+' — cotes en mm</text>';
  return s+'</svg>';
}

/* =============================================================================
   Le document
   ============================================================================= */
const RR_STYLE=
"*{box-sizing:border-box}body{margin:0;background:#f3f4f6;color:#1a1d21;font:14px/1.5 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif}"+
"main{max-width:1040px;margin:0 auto;padding:28px 32px 48px;background:#fff}"+
"h1{font-size:22px;margin:0 0 2px}h3{font-size:14px;margin:16px 0 4px}h2{font-size:16px;margin:30px 0 10px;padding-bottom:5px;border-bottom:2px solid #1a1d21}"+
"p{margin:6px 0}.sous{color:#6b7280;font-size:13px}"+
".verdict{margin:18px 0 6px;padding:14px 18px;border-left:8px solid;border-radius:4px}"+
".verdict b.t{display:block;font-size:24px;line-height:1.2}"+
".verdict.ok{background:#e8f5ec;border-color:#15803d}.verdict.ok b.t{color:#15803d}"+
".verdict.ko{background:#fdecea;border-color:#b42318}.verdict.ko b.t,.rouge{color:#b42318}"+
".verdict.att{background:#fff4e0;border-color:#b45309}.verdict.att b.t{color:#b45309}"+
".tab{overflow-x:auto}"+
"table{border-collapse:collapse;width:100%;font-size:13px;margin:6px 0}"+
"th,td{border:1px solid #d6d9de;padding:4px 8px;text-align:left;vertical-align:top}"+
"th{background:#f3f4f6;font-weight:600}td.n,th.n{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}"+
"tr.retenu td{background:#eef4fd;font-weight:600}tr.fin td:first-child{box-shadow:inset 3px 0 #1b62c4}"+
".oui{color:#15803d;font-weight:600}.non{color:#b42318;font-weight:600}"+
".fig{display:flex;flex-wrap:wrap;gap:18px;align-items:flex-start}.fig>div{flex:1 1 300px;min-width:0}"+
"svg{width:100%;height:auto;display:block}svg text{font:11px system-ui,sans-serif;fill:#374151}"+
".limites{background:#f8f9fb;border:1px solid #d6d9de;border-radius:4px;padding:10px 16px}.limites li{margin:5px 0}"+
"pre.schema{font:13px/1.25 ui-monospace,Menlo,Consolas,'DejaVu Sans Mono',monospace;background:#f8f9fb;border:1px solid #d6d9de;border-radius:4px;padding:10px 14px;overflow-x:auto;margin:8px 0}"+
".outils{display:flex;flex-wrap:wrap;gap:8px;margin:14px 0}"+
"button{font:inherit;padding:6px 12px;border:1px solid #1a1d21;border-radius:4px;background:#fff;cursor:pointer}"+
"button:hover{background:#1a1d21;color:#fff}"+
"@media print{body{background:#fff}main{padding:0;max-width:none}.outils{display:none}h2{break-after:avoid}table,svg,.verdict{break-inside:avoid}}";

function rrTable(tetes,lignes){
  /* Dans un cadre qui défile : un tableau large ne doit pas élargir la page d'un téléphone. */
  return '<div class="tab"><table><thead><tr>'+tetes.map(t=>'<th'+(t[0]==="#"?' class="n">'+t.slice(1):'>'+t)+'</th>').join("")+
         '</tr></thead><tbody>'+lignes.join("")+'</tbody></table></div>';
}
function rrLigne(cases,cls){
  return '<tr'+(cls?' class="'+cls+'"':'')+'>'+cases.map(c=>
    Array.isArray(c)?'<td class="n">'+c[0]+'</td>':'<td>'+c+'</td>').join("")+'</tr>';
}
/* Les cinq questions sur le produit (40-cahier.js) : la réponse, et ce que la recherche en a fait. */
function rrClientLignes(spec, esc){
  const c=spec&&spec.client, n=v=>rrNbc(+v, 2);
  if(!c)return [];
  const t={regles:"Règles du fabricant de circuits", reseau:"Réseau d'adaptation", usage:"Usage du produit",
           liaison:"Portée voulue", voisines:"Autres antennes de la carte"};
  return Object.keys(t).map(function(k){
    const b=c[k];
    if(!b||b.ignore)return rrLigne([t[k], "question ignorée"]);
    const v=k==="regles"?"écart ≥ "+n(b.ecart)+" mm, via ≥ "+n(b.via)+" mm — les vias de l'antenne sont percés à ce diamètre au moins, les motifs aux cuivres plus serrés sont refusés"
      :k==="reseau"?(b.place==="non"?"pas de place : <b>l'antenne est jugée nue</b>, sans réseau d'adaptation":"place prévue : un réseau peut être proposé")+
                     " ; sortie RF de la puce "+n(b.z)+" Ω : le port de la simulation est à cette valeur"
      :k==="usage"?esc((typeof RECH_USAGES!=="undefined"&&RECH_USAGES[b.ou])||b.ou)+(b.ou==="table"?"":", à "+n(b.dist)+" mm sous la carte — simulé ("+
                     (b.ou==="metal"?"plaque de métal":/^metal/.test(b.ou)?"plaque de métal arrêtée au ras de la zone d'antenne"+(b.ou==="metal_vis"?", et deux vis de 3 mm entre elle et la masse, aux deux bouts du bord de masse : <b>à prévoir sur la carte</b>":""):"bloc de tissu εr 40, σ 1,5 S/m, <b>approché</b> : maillé au pas de la carte")+") ; la tenue est jugée sur la courbe glissée de ± 5 %")
      :k==="liaison"?n(b.portee_m)+" m, "+n(b.pe_dbm)+" dBm émis, sensibilité "+n(b.sens_dbm)+" dBm, antenne d'en face "+n(b.gain_face_dbi)+" dBi, marge "+n(b.marge_db)+
                     " dB → gain réalisé ≥ "+(spec.gain_portee!=null?n(spec.gain_portee):"—")+" dBi (Friis, espace libre)"
      :esc(b.quoi||"non précisées")+", isolation voulue "+n(b.isol_db)+" dB — <b>non simulé</b> (un seul port)";
    return rrLigne([t[k], v]);
  });
}
function rrOuiNon(v){ return v?'<span class="oui">oui</span>':'<span class="non">non</span>'; }
function rrBande(q){
  return q.bp_f1!=null&&q.bp_f2!=null?rrHz(q.bp_f1)+" – "+rrHz(q.bp_f2):"aucune";
}

/* Les grandeurs d'un résumé, une ligne [libellé, valeur] chacune : la même
   liste sert à la carte équivalente et à la carte réelle, côte à côte. */
/* `reseau` = un réseau d'adaptation est en jeu (ici ou sur l'autre carte) : la
   ligne « brut » paraît, et f₀, le creux et la bande sont dits de l'antenne
   NUE — c'est ce que rechResume (42) garde, le réaccord en a besoin. */
function rrGrandeurs(q,reseau,spec){
  const rs=q.reseau, nue=reseau?", antenne seule":"", t=q.tolerance;
  /* la tenue aux tolérances (rechTolerance, 42) : le pire S11 de la courbe glissée, et ce qu'il en reste du S11 demandé */
  const tol=!t?"non évaluée (la bande simulée ne couvre pas ce glissement)":
    rrDb(t.s11_pire_db)+(spec&&spec.s11_db!=null?(t.s11_pire_db<=+spec.s11_db?" — tient le S11 demandé":" — ne tient plus le S11 demandé"):"");
  return [["Fréquence de résonance f₀"+nue,rrHz(q.f0)],
          ["S11 à la résonance"+nue,rrDb(q.s11_min_db)],
          ["S11 au pire dans la bande"+(reseau?", avec le réseau d'adaptation":""),rs||!reseau?rrDb(q.s11_pire_db):"sans réseau"]]
    .concat(reseau?[["S11 au pire dans la bande, antenne seule (brut)",rs?rrDb(rs.s11_pire_db_brut):rrDb(q.s11_pire_db)]]:[],
         [["S11 au pire dans la bande si la réponse glisse de ± "+rrNbc(t?t.pct:2,0)+" % (tolérances de fabrication)",tol],
          ["Bande sous −10 dB"+nue,rrBande(q)],
          ["Rendement de rayonnement",rrRend(q.rendement)],
          ["Directivité maximale",q.dmax_dbi==null?"non mesurée":rrDb(q.dmax_dbi,"dBi")],
          ["Gain (IEEE, désadaptation exclue)",q.gain_dbi==null?"non mesuré":rrDb(q.gain_dbi,"dBi")],
          ["Gain réalisé (désadaptation comprise)",q.gain_realise_dbi==null?"non mesuré":rrDb(q.gain_realise_dbi,"dBi")]]);
}
function rrElement(e){
  return (e.ref?e.ref+" = ":"")+(e.type==="L"?"L":e.type==="C"?"C":String(e.type||"?"))+" "+rrNbc(e.valeur,2)+" "+(e.unite||"");
}
/* Le schéma du réseau, en texte : les éléments en série sur la ligne, ceux en
   parallèle pendus à la masse. rechAdapter (42) range `elements` DE L'ANTENNE
   VERS LA SOURCE : on les retourne, le port se lit à gauche.
   shortcut: deux éléments en parallèle voisins se chevaucheraient ; un réseau
   en L n'en a qu'un — à reprendre si l'on passe au réseau en π. */
function rrReseauSchema(rs){
  const els=(rs.elements||[]).filter(Boolean).reverse();
  if(!els.length)return "";
  let l1="Port ──", bas=["","","",""];
  const pose=(i,col,t)=>{ bas[i]=bas[i].padEnd(Math.max(col,0))+t; };
  for(const e of els){
    if(e.pos==="parallele"){
      const t="[ "+rrElement(e)+" ]", c=l1.length;
      pose(0,c,"│"); pose(1,c-(t.length>>1),t); pose(2,c,"│"); pose(3,c-2,"masse");
      l1+="┬──";
    }else l1+="[ "+rrElement(e)+" ]──";
  }
  return [l1+" Antenne"].concat(bas.filter(Boolean)).join("\n");
}
/* Le réseau d'adaptation d'un résumé : topologie, schéma, valeurs, et ce qu'il
   gagne (pire S11 brut contre adapté). "" quand le résumé n'en porte pas. */
function rrReseauHtml(titre,q){
  const rs=q&&q.reseau;
  if(!rs)return "";
  const els=(rs.elements||[]).filter(Boolean).reverse(), sch=rrReseauSchema(rs);
  return '<h3>'+titre+'</h3><p>Topologie : <b>'+rapEscHtml(rs.topologie||"non précisée")+'</b>. '+(rs.vides&&rs.vides.length?'Ne rien monter en <b>'+rapEscHtml(rs.vides.join(", "))+'</b>. ':'')+
    'S11 au pire dans la bande : <b>'+rrDb(rs.s11_pire_db_brut)+'</b> pour l\'antenne seule, <b>'+rrDb(q.s11_pire_db)+
    '</b> avec le réseau.</p>'+(sch?'<pre class="schema">'+rapEscHtml(sch)+'</pre>':'')+
    (els.length?rrTable(["Élément","Position","#Valeur"],els.map(e=>rrLigne([
      (e.ref?rapEscHtml(e.ref)+" : ":"")+(e.type==="R"?"Résistance de 0 Ω (pont)":e.type==="L"?"Inductance":e.type==="C"?"Condensateur":rapEscHtml(String(e.type||"—"))),
      e.pos==="serie"?"en série":e.pos==="parallele"?"en parallèle, vers la masse":rapEscHtml(String(e.pos||"—")),
      [rrNbc(e.valeur,2)+" "+rapEscHtml(e.unite||"")]]))):'<p class="sous">Aucun composant à poser.</p>');
}

function rechRapportHtml(etat,spec,carte){
  const esc=rapEscHtml;
  spec=spec||{};
  const essais=(etat&&etat.essais)||[], finalistes=(etat&&etat.finalistes)||[];
  const ret=rrRetenu(etat);
  const comp=ret&&ret.complet&&!ret.complet.erreur?ret.complet:null;
  const res=rrResultat(ret), dessin=rrDessin(ret), nf=res&&res.nf2ff;
  const cand=(ret&&ret.cand)||null;
  const q=rrResume(comp);
  const C=carte||(dessin&&dessin.carte&&{L:dessin.carte.L, W:dessin.carte.W})||null;
  const proto=(typeof RECH_PROTOCOLES!=="undefined"&&RECH_PROTOCOLES.find(p=>p.id===spec.protocole))||null;
  const technos=(spec.technos||[]).map(rrTechno).join(", ")||"—";
  const inacheve=!etat||(etat.phase!=="fini"&&!comp);
  /* La vérification sur la carte réelle : aboutie (`reel`), en échec, en cours,
     ou pas faite — et alors pourquoi. */
  const reel=rrReelle(etat), qr=rrResume(reel);
  const reelKo=etat&&etat.reelle&&etat.reelle.erreur?String(etat.reelle.erreur):"";
  const reelEnCours=!!etat&&etat.phase==="reelle"&&!etat.reelle;
  const reelRaison=reelKo?"la simulation sur la carte réelle a échoué ("+reelKo+")"
    :reelEnCours?"la simulation sur la carte réelle est en cours"
    :etat&&etat.reelle_raison?String(etat.reelle_raison):"cette recherche n'a pas fait de vérification sur la carte réelle";
  const monter=reel&&typeof rechMonter==="function"?rechMonter(etat):"", raccord=cand&&typeof rechRaccordDit==="function"?rechRaccordDit(cand):null;
  const plan=etat&&etat.plan&&typeof etat.plan==="object"?etat.plan:null;
  let nSec=0;
  const h2=t=>'<h2>'+(++nSec)+'. '+t+'</h2>';

  /* ---- le verdict ---- */
  let v;
  if(!etat)
    v='<div class="verdict att"><b class="t">Aucune recherche</b>Aucune recherche n\'a été lancée : ce document ne porte que le cahier des charges.</div>';
  else if(!comp){
    const prov=essais.filter(e=>e.rapide&&!e.rapide.erreur).sort((a,b)=>rrNote(b.rapide)-rrNote(a.rapide))[0];
    v='<div class="verdict att"><b class="t">Recherche inachevée</b>'+
      (etat.phase==="arrete"?'La recherche a été arrêtée':'La recherche n\'est pas terminée')+
      ' avant qu\'un finaliste ait reçu sa simulation complète : <b>aucun verdict de conformité ne peut être rendu</b>. '+
      'Les essais rapides ci-dessous ne jugent que le S11, sur un maillage grossier, sans champ lointain.'+
      (prov?'<br>Meilleur essai rapide à ce stade : <b>'+esc(prov.cand.nom||prov.cand.id)+'</b> ('+esc(rrTechno(prov.cand.techno))+
            '), S11 au pire dans la bande '+rrDb(rrResume(prov.rapide).s11_pire_db)+'.':'')+'</div>';
  }else{
    /* Quand la carte réelle a parlé, c'est elle qui juge : c'est la carte qu'on fabrique. */
    const juge=reel||comp, qj=reel?qr:q, pire=juge.conforme?null:rrPireEcart(juge.ecarts);
    const cotes=Object.keys(cand.cotes||{}).slice(0,5).map(k=>esc(k)+" = "+rrValeur(cand.cotes[k])).join(" ; ");
    const taille=typeof rechTailleEnCause==="function"?rechTailleEnCause(juge, spec, C):null;
    const niv=rechNiveau(juge, !!reel, spec, etat, cand, taille), vu=niv.id==="valide"||niv.id==="mesure", but=typeof RECH!=="undefined"?RECH.but:"";
    const titre=vu?niv.titre:(niv.id==="fragile"?"Fragile — ":"")+(reel?(reel.conforme?"Conforme en simulation sur la carte réelle":"Non conforme sur la carte réelle")
      :!comp.conforme?"Non conforme"
      :"Conforme en simulation sur carte équivalente, "+(reelKo?"vérification sur la carte réelle en échec"
        :reelEnCours?"vérification sur la carte réelle en cours":"NON vérifié sur la carte réelle"));
    const dit=reel?(reel.conforme
        ?(comp.conforme?'Le motif retenu tient tous les critères du cahier des charges, sur la carte équivalente puis sur la carte réelle.'
          :'Le motif retenu tient tous les critères sur la carte réelle, alors qu\'il en manquait un sur la carte équivalente : c\'est la carte réelle qui fait foi.')
        :(comp.conforme?'<b class="rouge">Le motif retenu tenait tout le cahier des charges sur la carte équivalente, mais ne le tient plus une fois injecté dans la carte réelle.</b>'
          :'<b class="rouge">Aucun finaliste ne tient tout le cahier des charges, et la carte réelle le confirme.</b> Le motif ci-dessous est le moins éloigné.'))
      :(comp.conforme?'Le motif retenu tient tous les critères du cahier des charges en simulation complète sur la carte équivalente. '
        :'<b class="rouge">Aucun finaliste ne tient tout le cahier des charges.</b> Le motif ci-dessous est le moins éloigné. ')+
       '<b>Non vérifié sur la carte réelle</b> : '+esc(reelRaison)+'.';
    v='<div class="verdict '+(niv.cls==="ok"&&!reel&&!vu?"att":niv.cls)+'"><b class="t">'+titre+'</b>'+(vu||juge.conforme?'<b>'+esc(niv.texte)+'</b><br>':'')+(vu?'':dit)+(reel?'<br>'+RR_REELLE_LIMITE:'')+
      (qj.controle?'<br>Contrôle : '+esc(qj.controle)+'.':'')+(qj.repris?'<br>Calcul '+esc(qj.repris)+'.':'')+(qj.retouche?'<br>Retouche mesurée : '+esc(qj.retouche)+'.':'')+(qj.alerte?'<br><b class="rouge">⚠ '+esc(qj.alerte)+'.</b>':'')+
      (pire&&!vu?' Critère le plus loin du compte'+(reel?' sur la carte réelle':'')+' : <b class="rouge">'+esc(pire.e.critere)+'</b> — voulu '+rrValeur(pire.e.voulu)+
            ', obtenu '+rrValeur(pire.e.obtenu)+(pire.ecart>0?' (écart '+rrNbc(pire.ecart,2)+')':'')+'.':'')+
      (taille&&niv.id!=="valide"?'<br><b class="rouge">⚠ '+esc(taille.titre)+'.</b> '+esc(taille.texte):'')+
      (monter?'<br>À monter sur la carte : <b>'+esc(monter)+'</b>.':'')+
      (raccord?'<br><b'+(raccord.ko?' class="rouge">⚠ ':'>')+esc(raccord.titre)+'</b> '+esc(raccord.texte):'')+
      '<br>Motif retenu : <b>'+esc(cand.nom||cand.id)+'</b> ('+esc(cand.id)+') — technologie : <b>'+esc(rrTechno(cand.techno))+'</b>.'+
      (cotes?'<br>Cotes principales : '+cotes+'.':'')+
      '<br>'+(reel?'Sur la carte réelle : résonance ':'Résonance ')+rrHz(qj.f0)+' · S11 au pire dans la bande '+rrDb(qj.s11_pire_db)+
      (qj.reseau?' avec réseau d\'adaptation ('+rrDb(qj.reseau.s11_pire_db_brut)+' sans)':'')+' · rendement '+rrRend(qj.rendement)+
      ' · gain réalisé '+rrDb(qj.gain_realise_dbi,"dBi")+'</div>'+
      '<p><b>Où en est le projet</b></p><ul>'+niv.etapes.map(x=>'<li><b>'+x.nom+(x.but===but?' (but du client)':'')+'</b> : '+esc(x.dit)+'</li>').join("")+'</ul>'+
      (niv.solutions.length&&!taille?'<p><b>Pour gagner de la marge</b>, au choix, puis relancer la recherche :</p><ul>'+niv.solutions.map(x=>'<li>'+esc(x)+'</li>').join("")+'</ul>':'');
  }
  /* « reelle » vient après la phase complète : le classement est alors entier. */
  if(etat&&etat.phase!=="fini"&&etat.phase!=="reelle"&&comp)
    v+='<p class="rouge"><b>Recherche '+(etat.phase==="arrete"?'arrêtée':'en cours')+' avant la fin de la phase complète :</b> '+
       finalistes.filter(f=>f.complet&&!f.complet.erreur).length+' finaliste(s) sur '+finalistes.length+
       ' simulé(s) en complet. Le classement ci-dessous est partiel.</p>';
  if(plan&&plan.reduit)
    v+='<p><b>Plan d\'essais réduit pour tenir le temps maxi.</b> '+esc(plan.texte||"Moins d'essais et de finalistes que demandé ont été simulés.")+'</p>';

  /* ---- les exports, portés par le document lui-même ---- */
  const exports={json:rrJson(etat,spec,carte), diag:rrDiagTexte(etat,spec)};
  if(ret){ exports.s1p=rechExportS1p(ret,reel); exports.csv=rechExportCsv(ret,reel); exports.dxf=rechExportDxf(ret); }
  const surReel=reel&&rrRes(reel)?" (carte réelle)":"";
  const lib={s1p:"Touchstone .s1p"+surReel, csv:"S11 + diagramme .csv"+surReel, dxf:"Cuivre .dxf", json:"Toutes les données .json", diag:"Rapport de débogage .txt"};
  let h='<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
        '<title>Recherche d\'antenne — rapport</title><style>'+RR_STYLE+'</style></head><body><main>'+
        '<h1>Recherche automatique d\'antenne — rapport</h1>'+
        '<p class="sous">'+(etat?'Lancée le '+rrDate(etat.debut)+(etat.fin?' · terminée le '+rrDate(etat.fin)+' (durée '+rrDuree(etat.debut,etat.fin)+')':'')+' · ':'')+
        'Rapport écrit le '+rrDate(Date.now())+' · Antenne openEMS</p>'+v+
        '<div class="outils">'+["s1p","csv","dxf","json","diag"].filter(k=>exports[k]).map(k=>
          '<button type="button" data-export="'+k+'">'+lib[k]+'</button>').join("")+
        '<button type="button" onclick="print()">Imprimer</button></div>';

  /* ---- le cahier des charges ---- */
  const a=k=>(spec.technos||[]).indexOf(k)>=0;
  const nb=v=>Number.isFinite(v)?String(v):"—";
  const dem=(plan&&plan.demandes)||{};
  const nEss=plan&&plan.essais!=null?plan.essais:spec.essais==null?essais.length:spec.essais;
  const nFin=plan&&plan.finalistes!=null?plan.finalistes:spec.finalistes==null?finalistes.length:spec.finalistes;
  const zh=C&&C.zone&&C.zone.h>0?", "+rrNbc(C.zone.h,2)+" mm de hauteur libre au-dessus":"";
  h+=h2('Cahier des charges')+rrTable(["Exigence","Valeur"],[
    rrLigne(["Bande à tenir", rrHz(spec.f1)+" – "+rrHz(spec.f2)+(proto?" ("+esc(proto.nom)+")":spec.protocole&&spec.protocole!=="libre"?" ("+esc(spec.protocole)+")":"")]),
    rrLigne(["S11 sur toute la bande", "≤ "+rrDb(spec.s11_db)]),
    rrLigne(["Rendement minimal", spec.rendement_db==null?"sans exigence":"≥ "+rrDb(spec.rendement_db)+" ("+rrNb(100*Math.pow(10,spec.rendement_db/10),0)+" %)"]),
    rrLigne(["Directivité maximale", spec.dir_max_dbi==null?"sans limite":"≤ "+rrDb(spec.dir_max_dbi,"dBi")]),
    rrLigne(["Gain réalisé minimal", spec.gain_min_dbi==null?"sans limite":"≥ "+rrDb(spec.gain_min_dbi,"dBi")]),
    rrLigne(["Technologies permises", esc(technos)]),
    rrLigne(["Zone d'antenne", C&&C.zone?rrNbc(C.zone.x2-C.zone.x1,2)+" × "+rrNbc(C.zone.y2-C.zone.y1,2)+" mm"+(C.zone.pts?", le plus grand rectangle du contour dessiné point par point":"")+zh+", au bord "+esc(C.bord||"—")+
             " d'une carte de "+rrNbc(C.L,2)+" × "+rrNbc(C.W,2)+" mm":C?"carte de "+rrNbc(C.L,2)+" × "+rrNbc(C.W,2)+" mm":"—"]),
    rrLigne(["Zone stricte", spec.stricte?"oui : tout le cuivre de l'antenne, pied d'alimentation compris, tient dans la zone"
             :"non : le pied d'alimentation peut sortir de la zone"])]
   .concat(C&&C.zone&&C.zone.ligne?[rrLigne(["Zone de la ligne d'excitation", rrNbc(C.zone.ligne.x2-C.zone.ligne.x1,2)+" × "+
             rrNbc(C.zone.ligne.y2-C.zone.ligne.y1,2)+" mm (pointillé bleu) : la ligne part du pied de l'antenne et arrive au bout le plus loin, "+
             "où est le port — le S11 est celui vu de là"+(C.zone.ligne.w>0?". Largeur imposée : "+rrNbc(C.zone.ligne.w,2)+" mm ; la carte équivalente est jugée au pied de l'antenne, la ligne n'est posée que sur la carte réelle":"")])]:[])
   .concat(+spec.piste_min>0||+spec.piste_max>0?[rrLigne(["Largeur des pistes imprimées",
             (+spec.piste_min>0?"≥ "+rrNbc(+spec.piste_min,2)+" mm":"")+(+spec.piste_min>0&&+spec.piste_max>0?", ":"")+
             (+spec.piste_max>0?"≤ "+rrNbc(+spec.piste_max,2)+" mm":"")])]:[])
   .concat(rrClientLignes(spec, esc))
   .concat(spec.budget_s==null?[]:[rrLigne(["Temps maxi de la recherche", spec.budget_s>0?rrDuree(0,spec.budget_s*1000):"sans limite"])],
    [rrLigne([plan?"Plan d'essais exécuté":"Plan d'essais", nb(nEss)+" motifs en simulation rapide, "+nb(nFin)+" finalistes en simulation complète"+
             (plan?(plan.reduit?' — <b class="rouge">réduit</b> pour tenir le temps maxi':' — le plan demandé, sans réduction')+
                   ' (demandé : '+nb(dem.essais==null?spec.essais:dem.essais)+' motifs, '+nb(dem.finalistes==null?spec.finalistes:dem.finalistes)+' finalistes)'+
                   (plan.texte?'<br><span class="sous">'+esc(plan.texte)+'</span>':''):'')])],
    a("cms")&&spec.cms?[rrLigne(["Antenne CMS : empreinte de la fiche du fabricant",
      "corps "+rrNbc(spec.cms.L,2)+" × "+rrNbc(spec.cms.W,2)+" × "+rrNbc(spec.cms.H,2)+" mm, εr = "+rrNbc(spec.cms.er,1)+
      (spec.cms.degL>0&&spec.cms.degW>0?" ; dégagement de masse "+rrNbc(spec.cms.degL,2)+" × "+rrNbc(spec.cms.degW,2)+" mm (le long du bord × profondeur)":"")+
      (spec.cms.pastille>0?" ; pastille d'alimentation de "+rrNbc(spec.cms.pastille,2)+" mm":"")])]:[]));

  /* ---- le verdict critère par critère ---- */
  if(comp){
    h+=h2('Verdict critère par critère, sur la carte équivalente — '+esc(cand.nom||cand.id));
    h+=(comp.ecarts||[]).length?rrTable(["Critère","#Voulu","#Obtenu","Tenu"],comp.ecarts.map(e=>
        rrLigne([esc(e.critere),[e.voulu==null?"sans limite":rrValeur(e.voulu)],[rrValeur(e.obtenu)],
                 e.voulu==null?"sans objet":e.ok==null?"non mesuré":rrOuiNon(e.ok)])))
      :'<p class="sous">La notation n\'a rendu aucun détail par critère.</p>';
    h+=rrTable(["Grandeur mesurée (simulation complète)","#Valeur"],rrGrandeurs(q,!!q.reseau,spec).map(g=>rrLigne([g[0],[g[1]]])));
    if(q.rendement==null)
      h+='<p class="sous">Rendement, directivité et gain absents : ce résultat ne porte pas de champ lointain exploitable. '+
         'Les critères qui en dépendent ne sont pas tenus pour acquis.</p>';

    /* ---- la vérification sur la carte réelle : toujours dite, même absente ---- */
    h+=h2('Vérification sur la carte réelle');
    if(reel){
      const tenu=e=>!e?"—":e.voulu==null?"sans objet":e.ok==null?"non mesuré":rrOuiNon(e.ok);
      const eq={}; for(const e of comp.ecarts||[])eq[e.critere]=e;
      const lus=(reel.ecarts||[]).length?reel.ecarts:comp.ecarts||[];
      /* `premiere` : ce que le motif d'AVANT la retouche mesurait sur la carte réelle (rechReelle, 42-recherche.js). */
      const pr=reel.premiere||null;
      h+='<p>Le motif retenu a été injecté dans la carte importée (son routage, ses plans de masse, ses pièces) et resimulé'+(pr?'':' une fois')+', en réglages complets. '+
         (pr?'Il y résonnait à '+rrHz(pr.f0)+' (S11 au pire dans la bande '+rrDb(pr.s11_pire_db)+') : <b>il a été retouché d\'après cette mesure, puis resimulé sur la carte réelle</b>. '+
             'Le cuivre de ce rapport est le motif retouché ; la colonne « carte équivalente » est celle du motif d\'avant la retouche. ':'')+
         (reel.conforme?'<b class="oui">Il y tient tous les critères.</b>':'<b class="rouge">Il n\'y tient pas tous les critères.</b>')+'</p>';
      if(lus.length)
        h+=rrTable(["Critère","#Voulu","#Carte équivalente","Tenu","#Carte réelle","Tenu"],lus.map(function(e){
          const o=eq[e.critere], r=(reel.ecarts||[]).length?e:null;
          return rrLigne([esc(e.critere),[e.voulu==null?"sans limite":rrValeur(e.voulu)],
                          [o?rrValeur(o.obtenu):"—"],tenu(o),[r?rrValeur(r.obtenu):"—"],tenu(r)]);
        }));
      const rz=!!(q.reseau||qr.reseau), ge=rrGrandeurs(q,rz,spec), gr=rrGrandeurs(qr,rz,spec);
      h+=rrTable(["Grandeur mesurée","#Carte équivalente","#Carte réelle"],ge.map((g,i)=>rrLigne([g[0],[g[1]],[gr[i][1]]])));
      const fr=pr?pr.f0:qr.f0, sr=pr?pr.s11_pire_db:qr.s11_pire_db;      // le même motif sur les deux cartes
      if(isFinite(q.f0)&&isFinite(fr)&&q.f0>0)
        h+='<p class="sous">De la carte équivalente à la carte réelle, la résonance '+(pr?'du motif d\'avant la retouche ':'')+'se déplace de '+rrNb((fr-q.f0)/1e6,1)+' MHz ('+
           rrNb(100*(fr-q.f0)/q.f0,1)+' %)'+(isFinite(q.s11_pire_db)&&isFinite(sr)?' et le S11 au pire dans la bande de '+
           rrNb(sr-q.s11_pire_db,1)+' dB':'')+'. Seul le motif retenu a été vérifié ainsi.</p>';
    }else
      h+='<p><b class="rouge">Le motif retenu n\'a pas été vérifié sur la carte réelle</b> : '+esc(reelRaison)+'. '+
         'Tous les nombres de ce rapport viennent de la carte équivalente.</p>';
  }

  /* ---- 3. les finalistes ---- */
  /* le même ordre que la recherche (rechRangFiche, 42) : solide seule, solide derrière un réseau, fragile, puis la note (ou la tenue à ± 2 % entre deux fragiles) */
  const rg=f=>typeof rechRangFiche==="function"?rechRangFiche(f.complet):0;
  const classes=finalistes.slice().sort((a,b)=>rg(b)-rg(a)||(rg(a)===2?rechEcart(b.complet,a.complet):rrNote(b.complet)-rrNote(a.complet)));
  if(etat&&etat.mesure)h+=h2('Mesure de la carte fabriquée — '+esc(etat.mesure.nom))+rechMesureDire(etat.mesure,etat,spec).lignes.map(x=>'<p>'+esc(x)+'</p>').join("");
  h+=h2('Classement des finalistes (simulation complète, carte équivalente)');
  h+=classes.length?rrTable(["#Rang","Motif","Technologie","#f₀","#S11 pire","Bande −10 dB","#Rendement","#Directivité","#Gain réalisé","#Note","Conforme"],
    classes.map(function(f,i){
      const c=f.complet, s=rrResume(c);
      if(!c||c.erreur)
        return rrLigne([[i+1],esc(f.cand.nom||f.cand.id)+' <span class="sous">'+esc(f.cand.id)+'</span>',esc(rrTechno(f.cand.techno)),
          '<span class="sous">'+(c?"échec : "+esc(c.erreur):"simulation complète non faite")+'</span>',["—"],"—",["—"],["—"],["—"],["—"],"—"]);
      return rrLigne([[i+1],esc(f.cand.nom||f.cand.id)+' <span class="sous">'+esc(f.cand.id)+'</span>',esc(rrTechno(f.cand.techno)),
        [rrHz(s.f0)],[rrDb(s.s11_pire_db)],rrBande(s),[s.rendement==null?"—":rrNb(rrRendDb(s.rendement),1)+" dB"],
        [rrDb(s.dmax_dbi,"dBi")],[rrDb(s.gain_realise_dbi,"dBi")],[rrNb(c.note,2)],rrOuiNon(c.conforme)],f===ret?"retenu":"");
    }))+'<p class="sous">La ligne surlignée est le motif retenu. Chaque finaliste a été réaccordé une fois (cote de résonance × f₀ mesurée / f visée) avant sa simulation complète.</p>'
    :'<p>Aucun finaliste : la recherche n\'a pas atteint la phase complète.</p>';

  /* ---- 4. les courbes ---- */
  if(res){
    h+=h2('Adaptation et rayonnement du motif retenu')+
       rrReseauHtml("Réseau d'adaptation à câbler (calculé sur la carte réelle)",reel?qr:null)+
       rrReseauHtml("Réseau d'adaptation"+(reel&&qr.reseau?" calculé sur la carte équivalente (pour mémoire)":""),q);
    if(!qr.reseau&&monter)h+='<p>Aucun réseau à câbler. À monter sur la carte : <b>'+esc(monter)+'</b>.</p>';
    if(qr.reseau&&qr.reseau.vides)
      h+='<p class="sous">Calculé à l\'endroit de chaque composant, la ligne entre eux comprise, et jugé au plus défavorable de trois composants réels (self parasite de 0, 0,3 et 0,5 nH) ; '+
         'leurs pertes ('+rrNbc(qr.reseau.pertes_db,2)+' dB) sont comptées dans le rendement. Schéma et tableau se lisent du port vers l\'antenne.</p>';
    else if(q.reseau||qr.reseau)
      h+='<p class="sous">Réseau en L idéal, calculé sur l\'impédance simulée au centre de la bande puis appliqué à toute la courbe. '+
         'Schéma et tableau se lisent du port (la source) vers l\'antenne ; composants sans pertes ni tolérance.</p>';
    h+='<div class="fig"><div style="flex-basis:520px">'+rrSvgS11(ret,finalistes,spec,reel,etat.mesure)+'</div>';
    const pol=rrSvgPolaire(nf);
    const nPlans=nf&&Array.isArray(nf.e_norm)?nf.e_norm.filter(e=>Array.isArray(e)&&e.length).length:0;
    h+='<div style="flex-basis:300px">'+(pol||'<p class="sous">Pas de diagramme de rayonnement : ce résultat ne porte pas de champ lointain.</p>')+
       (pol?'<p class="sous">'+(reel?'Diagramme de la simulation sur carte équivalente. ':'')+'Champ normalisé à son maximum, en dB, à '+rrHz(nf.f)+' ; angle θ depuis la normale à la carte.'+
            (nPlans===1?' Un seul plan de coupe a été calculé : la directivité annoncée repose sur lui seul.':'')+'</p>':'')+'</div></div>';
  }

  /* ---- 5. le dessin coté ---- */
  if(dessin&&C){
    const formes=rrFormes(dessin), zone=C.zone||null, prims=rrPrims(dessin);
    const zc=((dessin&&dessin.pile)||[]).reduce((t,c)=>t+(c.k==="cu"?0:+c.ep||0),0);
    const tout={x1:0, y1:0, x2:C.L, y2:C.W};
    const mg=Math.max(C.L,C.W)*0.02;
    h+=h2('Dessin coté du motif retenu')+'<div class="fig"><div>'+
       rrSvgDessin(formes,C,zone,dessin.ports,{x1:-mg, y1:-mg, x2:C.L+mg, y2:C.W+mg},
                   [{b:tout, c:"#374151", nom:"carte"}].concat(zone?[{b:zone, c:"#b42318", nom:"zone d'antenne (pointillé rouge)"}]:[]),"Carte équivalente",prims)+'</div>';
    if(zone){
      /* Le motif = le cuivre contenu dans la zone ; la masse reste dehors. */
      const e=1e-6, bm={x1:Infinity, y1:Infinity, x2:-Infinity, y2:-Infinity};
      for(const f of formes){
        const b=rrBoite(f.p);
        if(f.trou||b.x1<zone.x1-e||b.x2>zone.x2+e||b.y1<zone.y1-e||b.y2>zone.y2+e)continue;
        bm.x1=Math.min(bm.x1,b.x1); bm.y1=Math.min(bm.y1,b.y1); bm.x2=Math.max(bm.x2,b.x2); bm.y2=Math.max(bm.y2,b.y2);
      }
      const z=Math.max(zone.x2-zone.x1,zone.y2-zone.y1)*0.12;
      h+='<div>'+rrSvgDessin(formes,C,zone,dessin.ports,{x1:zone.x1-z, y1:zone.y1-z, x2:zone.x2+z, y2:zone.y2+z},
           (isFinite(bm.x1)?[{b:bm, c:"#8a4b12", nom:"emprise du motif"}]:[]).concat([{b:zone, c:"#b42318", nom:"zone"}]),"Zone d'antenne",prims)+'</div>';
      if(prims.length)h+='<div>'+rrSvgProfil(prims,C,zone,zc)+'</div>';
    }
    h+='</div><p class="sous">Cuivre du dessus en orange, autres couches en bleu, port d\'alimentation au point cerclé. Origine au coin bas-gauche de la carte.'+
       (prims.length?' Ce qui est porté en hauteur est en brun (métal : fil, ruban, contact) et en violet (céramique) ; la vue de côté en donne la hauteur.':
        cand&&/^(fil|fpc|lds)$/.test(cand.techno)?' <b>Le cuivre porté en hauteur (fil, film, métallisation du boîtier) n\'est pas dessiné ici</b> : seul le cuivre de la carte l\'est.':'')+'</p>';
  }
  if(cand&&cand.cotes&&Object.keys(cand.cotes).length)
    h+=h2('Cotes du motif retenu')+rrTable(["Cote","#Valeur",""],Object.keys(cand.cotes).map(k=>
        rrLigne([esc(k),[rrValeur(cand.cotes[k])],k===cand.accord?"cote de résonance (réaccordée)":k==="cc"?"court-circuit couché : sa longueur le long de la masse":k==="hc"?"hauteur du court-circuit couché":k==="d"&&cand.cotes.cc>0?"sans effet ici : l'alimentation est au bout du méandre":""])))+
       '<p class="sous">Longueurs en millimètres ; les nombres de méandres ou de spires sont sans unité.'+
       (cand.note?' Ce qui distingue ce motif : '+esc(cand.note)+'.':'')+'</p>';

  /* ---- 7. l'empilage et les pièces ---- */
  const pile=(C&&C.pile)||(dessin&&dessin.pile)||[];
  if(pile.length)
    h+=h2('Empilage')+rrTable(["Couche","Nature","#Épaisseur","#εr","#tan δ"],pile.map(c=>
      rrLigne([esc(c.nom||"—"),c.k==="cu"?"cuivre":"diélectrique"+(c.mat?" ("+esc(c.mat)+")":""),
               [rrNbc(c.ep,3)+" mm"],[c.k==="cu"?"":rrNbc(c.er,2)],[c.k==="cu"?"":rrNbc(c.df,4)]])));
  const corps=[];
  for(const p of (C&&C.pieces)||[])
    for(const c of p.corps||[]){
      /* Deux formes possibles : celle d'antPiecesDoc (matière déjà nommée) ou
         celle d'ANT.pieces (un identifiant d'ANT_MATIERES). */
      const m=c.materiau?{nom:c.matiere, m:c.materiau}:typeof antMatiere==="function"?antMatiere(c.matiere):{nom:c.matiere};
      corps.push(rrLigne([esc(p.nom||"—"),esc(c.nom||"—"),esc(m.nom||"—"),
        [m.m==="metal"||m.m==="ignore"?"":rrNbc(c.er,2)],[m.m==="metal"||m.m==="ignore"?"":rrNbc(c.df,4)]]));
    }
  h+=h2('Pièces mécaniques reprises')+(corps.length?rrTable(["Pièce","Corps","Matière","#εr","#tan δ"],corps)
     :'<p>Aucune pièce (boîtier, pile) n\'entre dans la simulation.</p>');

  /* ---- 9. les essais rapides ---- */
  const finIds={};
  for(const f of finalistes)finIds[String(f.cand.id).replace(/[a-z]+$/,"")]=1;
  h+=h2('Essais rapides ('+essais.length+')');
  h+=essais.length?rrTable(["#N°","Motif","Technologie","Ce qui le distingue","#f₀","#S11 min","#S11 pire en bande","#Efficacité","#Note","Finaliste"],
    essais.map(function(e,i){
      const r=e.rapide, s=rrResume(r), f=finIds[e.cand.id];
      const tete=[[i+1],esc(e.cand.nom||e.cand.id)+' <span class="sous">'+esc(e.cand.id)+'</span>',esc(rrTechno(e.cand.techno)),esc(e.cand.note||"")];
      if(!r||r.erreur)
        return rrLigne(tete.concat(['<span class="sous">'+(r?"échec : "+esc(r.erreur):"non simulé")+'</span>',["—"],["—"],["—"],["—"],""]));
      return rrLigne(tete.concat([[rrHz(s.f0)],[rrDb(s.s11_min_db)],[rrDb(s.s11_pire_db)],[s.rendement>0?rrDb(10*Math.log10(s.rendement)):"—"],[rrNb(r.note,2)],f?"oui":""]),f?"fin":"");
    }))+'<p class="sous">Simulation rapide : arrêt à −25 dB, maillage grossier. La note juge le S11, moins 10 par dB d\'efficacité manquante quand elle est demandée et mesurée.</p>'
    :'<p>Aucun essai n\'a été simulé.</p>';

  /* ---- 10. les réglages ---- */
  const bande=dessin&&dessin.bande;
  h+=h2('Réglages de simulation')+rrTable(["Phase","Arrêt","Maillage","Champ lointain","Sert à"],[
    rrLigne(["Rapide","−25 dB","grossier",essais.some(e=>e.rapide&&e.rapide.resume&&e.rapide.resume.rendement>0)?"calculé (NF2FF)":"éteint","trier les "+essais.length+" motifs sur leur S11 et leur efficacité"]),
    rrLigne(["Complète","−40 dB","celui du mailleur (réglages d'usine)","calculé (NF2FF)","juger les finalistes sur tous les critères"])]
    .concat(etat&&(etat.reelle||etat.phase==="reelle")?[rrLigne(["Carte réelle","−40 dB","celui du mailleur (réglages d'usine)","calculé (NF2FF)",
      "vérifier le seul motif retenu dans la carte importée"])]:[]))+
    '<p class="sous">Solveur openEMS (FDTD), port de '+rrNbc((((dessin&&dessin.ports)||[]).find(p=>p.excite)||{}).R||50,1)+' Ω'+
    (bande&&bande.f1&&bande.f2?', bande simulée '+rrHz(bande.f1)+' – '+rrHz(bande.f2):'')+'.</p>';

  /* ---- 11. les limites : TOUJOURS ---- */
  const tk=cand&&cand.techno, aReseau=!!(q.reseau||qr.reseau);
  h+=h2('Limites de ce résultat')+'<ul class="limites">'+
     '<li><b>Carte équivalente.</b> La recherche a simulé un rectangle de l\'emprise de la carte, avec son empilage et '+(carte&&carte.masse?'le vrai contour de sa masse (versements et fentes du plan de masse, sans le routage ni les dégagements de via)':'une masse pleine partout')+' hors de la zone d\'antenne. '+(carte&&carte.hyp?'<b>'+esc(carte.hyp)+'</b> ':'')+
     (reel?'Les essais rapides et le classement des finalistes en viennent : <b>le routage réel n\'y est pas repris</b>. Seul le motif retenu a ensuite été injecté dans la carte réelle et resimulé'+(reel.premiere?', puis retouché d\'après cette mesure et resimulé':' une fois')+' ; '+
           'les autres finalistes ne l\'ont pas été, et l\'un d\'eux pourrait s\'y comporter mieux. Le motif retenu reste à mesurer sur un prototype.'
      :'<b>Le routage réel de la carte client n\'est pas repris</b> : pistes, composants et découpes proches de l\'antenne peuvent déplacer la résonance et le rendement. '+
       '<b>La vérification sur la carte réelle n\'a pas eu lieu</b> ('+esc(reelRaison)+') : le motif retenu est à resimuler sur la carte réelle, puis à mesurer.')+'</li>'+
     '<li><b>Tolérances de fabrication.</b> La tenue annoncée est lue sur la courbe simulée, glissée de ± '+(typeof rechTol==="function"?100*rechTol(spec):2)+' % en fréquence (l\'ordre de grandeur d\'un écart de permittivité ou de gravure'+(typeof rechTol==="function"&&rechTol(spec)>0.02?', et du désaccord par la main, le corps ou le métal que le client a annoncé':'')+') : '+
       'elle n\'a pas été resimulée avec un substrat ou des cotes décalés, et ne dit rien d\'un défaut qui déformerait la réponse.</li>'+
     ((reel?qr:q).correction_f?'<li><b>Très petite carte.</b> '+esc(rechPetiteDit(reel?qr:q))+'.</li>':'')+
     (tk==="cms"?'<li><b class="rouge">Antenne CMS : empreinte de la fiche, rayonnant générique.</b> L\'empreinte et le dégagement de masse sont ceux saisis d\'après la fiche du fabricant'+
       (spec.cms?' (corps de '+rrNbc(spec.cms.L,2)+' × '+rrNbc(spec.cms.W,2)+' × '+rrNbc(spec.cms.H,2)+' mm, εr = '+rrNbc(spec.cms.er,1)+')':'')+
       ', mais l\'élément rayonnant est un modèle générique (bloc céramique sur un brin court) : ce n\'est le modèle d\'aucune référence du commerce. '+
       'Fréquence, bande et rendement sont indicatifs ; les valeurs du réseau d\'adaptation sont à reprendre sur la mesure du composant réel.</li>':'')+
     (qr.reseau&&qr.reseau.vides?'<li><b>Réseau d\'adaptation.</b> La tolérance des valeurs n\'est pas comptée : prenez des composants à ± 2 % ou ± 0,1 pF / 0,1 nH, et mesurez la première carte.</li>'
     :aReseau?'<li><b>Réseau d\'adaptation idéal.</b> Le S11 jugé est celui que donne un réseau en L à un ou deux composants parfaits : sans pertes, sans tolérance, sans éléments parasites. Leurs valeurs sont du commerce (série E24). '+
       'Des composants réels (pertes des inductances, ±5 % ou plus) dégradent le S11 et le rendement annoncés.</li>':'')+
     ((tk==="fpc"||tk==="lds")?'<li><b>'+esc(rrTechno(tk))+'.</b> '+(cand.note?esc(cand.note)+(/[.!?]$/.test(cand.note)?'':'.')
       :'Le support de l\'antenne (film, paroi du boîtier) et son contact vers la carte sont modélisés de façon simplifiée.')+'</li>':'')+
     (plan&&plan.reduit?'<li><b>Plan d\'essais réduit.</b> Le temps maxi a fait simuler moins de motifs et de finalistes que demandé : un meilleur motif a pu ne pas être essayé.</li>':'')+
     (inacheve?'<li><b>Recherche inachevée.</b> Aucune simulation complète : ni rendement, ni directivité, ni gain n\'ont été calculés.</li>':'')+
     '<li>Les matières des pièces mécaniques portent des valeurs de littérature (εr, tan δ) ; la fiche du fournisseur prévaut.</li></ul>';

  /* « < » échappé : un « </script> » dans une donnée fermerait le bloc. */
  h+='<script type="application/json" id="rrExports">'+JSON.stringify(exports).replace(/</g,"\\u003c")+'</script>'+
     '<script>(function(){var x=JSON.parse(document.getElementById("rrExports").textContent);'+
     'document.querySelectorAll("[data-export]").forEach(function(b){b.onclick=function(){var e=x[b.dataset.export];if(!e)return;'+
     'var a=document.createElement("a");a.href=URL.createObjectURL(new Blob([e.contenu],{type:e.mime}));a.download=e.nom;'+
     'document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(a.href);},10000);};});})();</script>';
  return h+'</main></body></html>';
}

/* Le rapport dans son onglet. Si le navigateur refuse la fenêtre, le fichier
   part en téléchargement : on ne perd pas le rapport pour un bloqueur. */
function rechRapportOuvrir(){
  const R=typeof RECH!=="undefined"?RECH:{};
  const html=rechRapportHtml(R.etat,rechSpecDe(R.etat),R.carte);
  const url=URL.createObjectURL(new Blob([html],{type:"text/html;charset=utf-8"}));
  if(!window.open(url,"_blank"))
    rechTelecharger({nom:"recherche-antenne-rapport.html", contenu:html, mime:"text/html;charset=utf-8"});
  setTimeout(function(){ URL.revokeObjectURL(url); },60000);
}
