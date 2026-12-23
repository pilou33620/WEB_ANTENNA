"use strict";
/* =============================================================================
   Antenne openEMS — 55-port-points.js
   Définir un port en piquant deux points, et le port coplanaire en un clic.

   DEUX POINTS. Le premier sur l'antenne, le second sur la masse, sur la carte
   2D, dans la « Coupe » ou sur la vue 3D ; la flèche va du premier au second.
   Rien de neuf ne part au solveur pour autant : deux points au même endroit
   sur deux couches sont le port vertical, deux points sur une couche le port
   dans le plan, et une masse derrière d'autres masses le port à via traversant
   isolé (`_port_via`, modele/src/modele/structure.rs).

   LE PORT RESTE LA SEULE VÉRITÉ. Les deux points se RELISENT dans ses champs
   (`antPts`) : une pose par le radar, un motif ou un balayage les déplace donc
   aussi. `pts` n'existe que pour une paire que ces champs ne savent pas dire :
   un point manquant, une paire en biais, un court-circuit. Le port n'est alors
   pas « posé », et le serveur refuse de lancer.

   LA DÉCISION EST UNE FONCTION PURE (`antPtsLire`), comme `antPortChercher` :
   elle lit la carte par la fonction `nature` qu'on lui passe, et
   test/banc-port-points.js l'éprouve sur des cartes faites à la main.
   ============================================================================= */

/* Perçage, pastille, isolement, en mm. Le second jeu sert quand le premier ne
   tient pas : une ligne d'alimentation étroite, au bord d'une réserve. */
const ANT_VIA_COTES=[[0.3,0.6,1.2],[0.2,0.45,1.0]];

/* Le point qu'on attend (0 ou 1), et s'il est repiqué seul. */
const PTS={i:0, seul:false, retour:"pres"};

/* --------------------------------------------------------------------------
   Lire et écrire les deux points d'un port
   -------------------------------------------------------------------------- */
/* Comment ce port se saisit : « points », « cpw » ou « localise ». */
function antSaisie(p){
  if(p.dir!=="z"&&p.cpw===true)return p.saisie==="localise"?"localise":"cpw";
  if(p.dir==="z"&&p.nappe)return "localise";
  return p.saisie||"localise";
}

/* Changer de genre. Un port coplanaire est mesuré au clic : l'ancien point ne
   l'a pas été, il n'est plus « posé ». */
function antGenrePoser(p,g){
  const cpw=p.cpw===true&&p.dir!=="z";
  p.saisie=g;
  antPtsFinir();
  antPortSimple(p); p.nappe="";
  if(g==="cpw"||cpw){ p.pose=false; p.cpw=g==="cpw"; p.dir=p.cpw?"x":"z"; }
}

/* Les deux points {c, x, y}, relus dans le port ; null pour un point manquant. */
function antPts(p){
  if(p.pts)return p.pts;
  if(!p.pose||!p.de||!p.a)return [null,null];
  let d, f;                       // départ et arrivée quand le port n'est pas inversé
  if(p.dir==="z"){
    d={c:p.de,x:p.x,y:p.y}; f={c:p.a,x:p.x,y:p.y};
    /* un fil vertical va du bas vers le haut ; un via, de l'antenne à la masse */
    const rang=n=>LT.cu.findIndex(e=>e.nom===n);
    if(!p.via&&rang(p.de)<rang(p.a))[d,f]=[f,d];
  }else{
    const e=(p.ecart>0?p.ecart:0.2/antKmm())/2, ux=p.dir==="x"?e:0, uy=p.dir==="y"?e:0;
    d={c:p.de,x:p.x-ux,y:p.y-uy}; f={c:p.de,x:p.x+ux,y:p.y+uy};
  }
  return p.inverse?[f,d]:[d,f];
}

/* q = {couches, nature, k, connue, via} : l'empilage, ce qu'il y a en un point,
   les unités par millimètre, si la masse est connue, si le via est demandé.
   Rend {champs} — ce qu'il faut écrire dans le port — ou {refus, biais}. */
function antPtsLire(A,B,q){
  const tol=1e-4*q.k, rang=c=>q.couches.findIndex(e=>e.nom===c);
  const dx=B.x-A.x, dy=B.y-A.y, ex=Math.abs(dx)>tol, ey=Math.abs(dy)>tol, ez=A.c!==B.c;
  if(!ex&&!ey&&!ez)return {refus:"Les deux points sont au même endroit."};
  const n=[A,B].map(t=>q.nature(t.c,t.x,t.y));
  for(const i of [0,1])
    if(!n[i])return {refus:"Le point "+(i+1)+" est dans le vide : pas de cuivre retenu ici sur « "+[A,B][i].c+" »."};
  if((ez&&(ex||ey))||(ex&&ey))
    return {biais:true, refus:"Port en biais : openEMS ne prend ici qu'un port parallèle à X, Y ou Z."};

  if(!ez){
    /* DANS LE PLAN, LE PORT NE COUVRE QUE LA FENTE. Un bout de source posé sur
       le cuivre y serait court-circuité, et sa résistance ne vaudrait plus R :
       les deux points sont ramenés aux bords. */
    const L=Math.hypot(dx,dy), N=Math.min(20000,Math.max(100,Math.ceil(L/(0.01*q.k))));
    const en=t=>q.nature(A.c,A.x+dx*t,A.y+dy*t);
    let i=0; while(i<=N&&en(i/N))i++;
    let j=i; while(j<=N&&!en(j/N))j++;
    if(i>N||j>N)return {refus:n[0]===n[1]
      ?"Les deux points touchent le même conducteur : port en court-circuit."
      :"Il n'y a pas de fente entre les deux points : les deux cuivres se touchent."};
    /* le bord exact, par dichotomie entre deux échantillons */
    const bord=(a,b)=>{ for(let m=0;m<20;m++){ const t=(a+b)/2; if(!!en(t)===!!en(a))a=t; else b=t; } return (a+b)/2; };
    const t1=bord((i-1)/N,i/N), t2=bord((j-1)/N,j/N);
    for(let m=j;m<=N;m++)if(!en(m/N)||en(m/N)!==n[1])
      return {refus:"Le port traverse un autre cuivre entre les deux points : piquez les deux bords d'une même fente."};
    for(let m=0;m<i;m++)if(en(m/N)!==n[0])
      return {refus:"Le port traverse un autre cuivre entre les deux points : piquez les deux bords d'une même fente."};
    const v=q.couches[rang(A.c)+1]||q.couches[rang(A.c)-1], t=(t1+t2)/2;
    return {champs:{dir:ex?"x":"y", de:A.c, a:v?v.nom:A.c, x:A.x+dx*t, y:A.y+dy*t, ecart:(t2-t1)*L,
                    inverse:(ex?dx:dy)<0, via:false}, ramene:L-(t2-t1)*L};
  }

  if(q.connue&&n[0]===n[1])
    return {refus:"Les deux points touchent le même conducteur ("+(n[0]==="masse"?"la masse":"l'antenne")+
                  ") : port en court-circuit."};
  /* « de » est l'antenne, « vers » la masse, quel que soit l'ordre des clics. */
  const ant=n[0]==="masse"?B:A, mas=ant===A?B:A;
  const entre=antPortEntre(q.couches,ant.c,mas.c);
  /* DU MÉTAL EN CHEMIN : un fil vertical y serait court-circuité. */
  const via=!!q.via||entre.some(c=>!antPortFranc(q.nature,c.nom,A.x,A.y,ANT_PORT_MARGE_MM*q.k,""));
  return {champs:{dir:"z", de:ant.c, a:mas.c, x:A.x, y:A.y, via:via,
                  inverse:via?ant!==A:rang(B.c)>rang(A.c)}};
}

function antPtsContexte(){
  const cu=antCuivreDuModele();
  return {couches:antCouchesEnZ(), nature:antCuivreRetenuEn, k:1/antKmm(), via:PTS.retour==="via",
          connue:!!(cu&&cu.blocs.some(b=>b.polys.some(q=>q.m)))};
}

/* Écrit une paire de points dans le port, ou la garde en attente. */
function antPtsEcrire(p,pts){
  const r=pts[0]&&pts[1]?antPtsLire(pts[0],pts[1],antPtsContexte()):null;
  if(typeof antPortAutoOublier==="function")antPortAutoOublier(p);
  if(!r||r.refus){ p.pts=pts; p.pose=false; return r; }
  const c=r.champs, via=c.via;
  delete c.via;
  Object.assign(p,c,{x:+c.x.toFixed(4), y:+c.y.toFixed(4), pts:null, pose:true, cpw:false, nappe:"", ecart2:0});
  if(c.ecart)p.ecart=+c.ecart.toFixed(4);
  p.via=via?(p.via||antViaChoisir(p)):null;
  const t=typeof antPisteSous==="function"?antPisteSous(p.x,p.y):null;
  if(t&&t.w>0){ p.w=+Math.max(t.w,0.05).toFixed(4); p.l=p.w; }
  if(c.dir!=="z"&&r.ramene>0.02/antKmm())
    ANT_PORT_AUTO.set(p,{ok:true,texte:"Points ramenés aux bords de la fente, large de "+aL(p.ecart)+"."});
  return r;
}

/* Les cotes du via : celles qu'on a réglées, sinon les premières qui tiennent ici. */
function antViaChoisir(p){
  if(ANT.viaCotes)return Object.assign({},ANT.viaCotes);
  const jeux=ANT_VIA_COTES.map(t=>({percage:t[0]/antKmm(),pastille:t[1]/antKmm(),isolement:t[2]/antKmm()}));
  return jeux.find(v=>!antPortVerdictVia(Object.assign({},p,{via:v})).some(d=>d.ok===false))||jeux[0];
}

/* --------------------------------------------------------------------------
   Ce que désigne un clic
   -------------------------------------------------------------------------- */
/* Le cuivre attendu en (x, y) : l'antenne, puis la masse — la plus proche de
   l'antenne, ou la plus lointaine si l'on a demandé un via. `vue` : la couche
   que la vue 3D a touchée, prise si elle porte le bon cuivre. */
function antPtsCouche(x,y,autre,vue){
  const q=antPtsContexte(), z=c=>q.couches.find(e=>e.nom===c).z;
  const vis=q.couches.filter(e=>{ const c=V.couches.find(k=>k.nom===e.nom); return !c||c.visible!==false; }).map(e=>e.nom);
  const na=autre&&q.nature(autre.c,autre.x,autre.y);
  const veut=na?(na==="antenne"&&q.connue?"masse":"antenne"):(PTS.i&&q.connue?"masse":"antenne");
  const la=c=>!autre||c!==autre.c||Math.hypot(x-autre.x,y-autre.y)>1e-4*q.k;    // pas le même point deux fois
  if(vue&&la(vue)&&q.nature(vue,x,y)===veut)return vue;
  const loin=autre&&PTS.retour==="via"&&x===autre.x&&y===autre.y?-1:1;
  const l=vis.filter(la);
  if(autre)l.sort((a,b)=>loin*(Math.abs(z(a)-z(autre.c))-Math.abs(z(b)-z(autre.c))));
  return l.find(c=>q.nature(c,x,y)===veut)||l.find(c=>q.nature(c,x,y))||(autre?autre.c:vis[0])||"";
}

/* Un clic en (x, y), à `tol` près : aimanté à l'aplomb de l'autre point. */
function antPtsViser(x,y,tol,vue){
  const o=PTS.i||PTS.seul?antPts(ANT.port)[1-PTS.i]:null;
  if(o){ if(Math.abs(o.x-x)<tol)x=o.x; if(Math.abs(o.y-y)<tol)y=o.y; }
  x=+x.toFixed(4); y=+y.toFixed(4);
  return {c:antPtsCouche(x,y,o,vue),x:x,y:y};
}

/* Le point désigné entre dans le port, et l'on passe au suivant. */
function antPtsRecevoir(t){
  const p=ANT.port;
  if(!t||!t.c)return;
  const pts=PTS.seul||PTS.i?antPts(p).slice():[null,null];
  pts[PTS.i]=t;
  antPtsEcrire(p,pts);
  COUPE.x=t.x; COUPE.y=t.y;
  if(p.pose)COUPE.axe=p.dir==="y"?"y":"x";
  if(!pts[1-PTS.i]){ PTS.i=1-PTS.i; PTS.seul=false; }
  else antPtsFinir();
  antMaj(true);
}
/* Une autre carte : rien de la précédente ne reste (`antRaz`). */
function antPtsRaz(){ PTS.i=0; PTS.seul=false; PTS.retour="pres"; COUPE.x=COUPE.y=null; COUPE.zoom=1; }
function antPtsFinir(){ ANT.posePort=false; PTS.i=0; PTS.seul=false; document.body.classList.remove("pose-port"); }

/* Le clic de la carte, de la coupe ou de la 3D quand la pose est armée. `false`
   si le port se pose à l'ancienne (`antPortEn`). */
function antPtsClic(x,y,tol,vue,exact){
  const s=antSaisie(ANT.port);
  if(s!=="points"&&s!=="cpw")return false;
  if(typeof antAntenneSousPort==="function")antAntenneSousPort(x,y);
  if(s==="cpw")antCpwPoser(x,y,vue);
  else antPtsRecevoir(exact&&vue?{c:vue,x:x,y:y}:antPtsViser(x,y,tol,vue));
  return true;
}

/* Les couches en 3D, [{nom, z0, z1}] en mm. Sans modèle — le port n'est pas
   encore posé —, elles se répartissent dans l'épaisseur dessinée. */
function antPtsCouches3d(m){
  if(m.conducteurs)return m.conducteurs;
  const l=antCouchesEnZ(), T=l.length?-l[l.length-1].z||1:1;
  return l.map(c=>{ const z=m.z_haut*(1+c.z/T); return {nom:c.nom,z0:z,z1:z}; });
}
/* Les points piqués d'un port pas encore posé : une boule rouge chacun. */
function antPoints3d(m,T){
  const k=antKmm(), l=antPtsCouches3d(m);
  for(const p of ANT.ports)for(const t of p.pts||[]){
    const c=t&&l.find(e=>e.nom===t.c);
    if(!c)continue;
    const b=new THREE.Mesh(new THREE.SphereGeometry(Math.max(0.15,ANT3D.rayon*0.012),14,10),new THREE.MeshLambertMaterial({color:0xe8443a}));
    const q=T(t.x*k,t.y*k,(c.z0+c.z1)/2);
    b.position.set(q[0],q[1],q[2]);
    ANT3D.racine.add(b);
  }
}

/* La vue 3D : le point touché, ramené dans le repère de la carte. TOUCHER LE
   MÉTAL D'UNE ANTENNE EN VOLUME désigne son pied : c'est là que le port la
   nourrit, pas là où l'on a cliqué. */
function antPtsClic3d(e){
  const s=antSaisie(ANT.port);
  if(!ANT.posePort||(s!=="points"&&s!=="cpw")||!ANT3D.pret||!ANT3D.centre)return false;
  const h=plViser(e,()=>true)[0];
  if(!h)return true;
  const carte=v=>{ const w=ANT3D.racine.worldToLocal(v.clone()), c=ANT3D.centre; return [w.x+c.x,w.y+c.y,w.z+c.z]; };
  const m=ANT.modele||antPlaceModeleLocal(), k=1/antKmm(); let q=carte(h.point), vue="";
  const zc=antPtsCouches3d(m), haut=m.z_haut, hors=q[2]>haut+0.1||q[2]<-0.1;
  if(hors){
    const fil=(m.primitives||[]).filter(o=>o.type==="fil").find(o=>o.pts.some((a,i)=>i&&
      antPtsDistSeg(q,o.pts[i-1],a)<o.r+0.05));
    if(fil)q=fil.pts[0];
    else{
      /* le milieu des sommets du corps posés sur la carte */
      const g=h.object.geometry.attributes.position, bas=[];
      for(let i=0;i<g.count;i++){
        const v=carte(new THREE.Vector3(g.getX(i),g.getY(i),g.getZ(i)).applyMatrix4(h.object.matrixWorld));
        if(Math.abs(v[2]-haut)<0.15||Math.abs(v[2])<0.15)bas.push(v);
      }
      if(!bas.length){ wsHint("Ce métal ne touche pas la carte : cliquez son pied, ou la pastille."); return true; }
      q=[0,1,2].map(i=>bas.reduce((t,v)=>t+v[i],0)/bas.length);
    }
  }
  let d=Infinity;
  for(const c of zc){ const t=Math.abs((c.z0+c.z1)/2-q[2]); if(t<d){ d=t; vue=c.nom; } }
  const px=2*Math.tan(ANT3D.cam.fov*Math.PI/360)*ANT3D.cam.position.distanceTo(h.point)/(document.getElementById("vue3d").clientHeight||1);
  antPtsClic(q[0]*k,q[1]*k,8*px*k,vue);
  return true;
}
function antPtsDistSeg(p,a,b){
  const u=[0,1,2].map(i=>b[i]-a[i]), v=[0,1,2].map(i=>p[i]-a[i]);
  const t=Math.max(0,Math.min(1,(u[0]*v[0]+u[1]*v[1]+u[2]*v[2])/(u[0]*u[0]+u[1]*u[1]+u[2]*u[2]||1)));
  return Math.hypot(v[0]-t*u[0],v[1]-t*u[1],v[2]-t*u[2]);
}

/* --------------------------------------------------------------------------
   Le port coplanaire : un clic sur le ruban
   -------------------------------------------------------------------------- */
/* Le ruban sous le point : {dir, w, g, g2, x, y, le_long, vers, reste} — le port
   en son milieu, ses deux fentes (g vers +, g2 vers −), de quel côté part
   l'antenne, et ce qui reste de ruban derrière le port. null sans masse des
   deux côtés. */
function antCpwMesurer(nature,c,x,y,k){
  if(nature(c,x,y)!=="antenne")return null;
  const pas=0.01*k, max=5*k;
  for(const dir of ["x","y"]){
    const en=(a,l)=>dir==="x"?nature(c,x+a,y+l):nature(c,x+l,y+a);
    const bord=(a,b)=>{ const n=en(a,0); for(let i=0;i<16;i++){ const t=(a+b)/2; if(en(t,0)===n)a=t; else b=t; } return Math.abs(a+b)/2; };
    const cote=function(s){
      let d=0; while(d<max&&en(s*d,0)==="antenne")d+=pas;
      if(d>=max)return null;
      const e=bord(s*(d-pas),s*d);
      while(d<e+2*k&&!en(s*d,0))d+=pas;
      return en(s*d,0)==="masse"?[e,bord(s*(d-pas),s*d)-e]:null;
    };
    const p=cote(1), n=cote(-1);
    if(!p||!n)continue;
    const m=(p[0]-n[0])/2, w=p[0]+n[0], loin=w/2+Math.max(p[1],n[1])+0.05*k;
    /* le ruban s'arrête (bout ouvert), ou quitte ses deux masses : c'est l'antenne */
    const long=function(s){
      for(let l=0.05*k;l<100*k;l+=0.05*k){
        if(en(m,s*l)!=="antenne")return {l:l-0.05*k,libre:false};
        if(en(m-loin,s*l)!=="masse"||en(m+loin,s*l)!=="masse")return {l:l,libre:true};
      }
      return {l:100*k,libre:false};
    };
    const a=long(1), b=long(-1), vers=b.libre&&!a.libre?-1:1;
    return {dir:dir,w:w,g:p[1],g2:n[1],x:dir==="x"?x+m:x,y:dir==="x"?y:y+m,vers:vers,reste:(vers>0?b:a).l};
  }
  return null;
}

/* L'impédance d'une ligne coplanaire, avec un plan à la distance h dessous ou
   sans plan sur un substrat d'épaisseur h (formules quasi statiques usuelles,
   cuivre sans épaisseur ; les rapports d'intégrales elliptiques par la moyenne
   arithmético-géométrique). */
function antCpwZ0(w,g,h,er,plan){
  const agm=k=>{ let a=1,b=Math.sqrt(1-k*k); for(let i=0;i<20;i++)[a,b]=[(a+b)/2,Math.sqrt(a*b)]; return 1/a; };
  const rap=k=>agm(k)/agm(Math.sqrt(1-k*k)), b=w+2*g, q=rap(w/b), u=Math.PI*w/4/h, v=Math.PI*b/4/h;
  if(plan){
    const q1=rap(Math.tanh(u)/Math.tanh(v));
    return 60*Math.PI/Math.sqrt((q+er*q1)/(q+q1))/(q+q1);
  }
  /* sinh(u)/sinh(v), sans débordement sur un substrat mince */
  const q1=rap(Math.exp(u-v)*(1-Math.exp(-2*u))/(1-Math.exp(-2*v)));
  return 30*Math.PI/Math.sqrt(1+(er-1)/2*q1/q)/q;
}

/* La ligne sous le port actif : ses cotes, le plan dessous, son impédance. */
const ANT_CPW_VU=new WeakMap();
function antCpwDe(p){
  if(!p.pose||!V.modele)return null;
  const cle=[ANT_AGE,p.de,p.x,p.y].join("|"), vu=ANT_CPW_VU.get(p);
  if(vu&&vu.cle===cle)return vu.m;
  const m=antCpwMesurer(antCuivreRetenuEn,p.de,p.x,p.y,1/antKmm());
  if(m){
    /* le plan de masse le plus proche, de part et d'autre, et ce qu'il y a entre */
    const i=LT.cu.findIndex(e=>e.nom===p.de), entre=(a,b)=>LT.gap.slice(Math.min(a,b),Math.max(a,b));
    const h=l=>l.reduce((s,g)=>s+(g.t>0?g.t:0),0);
    const er=l=>h(l)>0?l.reduce((s,g)=>s+(g.t>0?g.t*(g.er||4.3):0),0)/h(l):4.3;
    const plans=LT.cu.map((e,j)=>j).filter(j=>j!==i&&antCuivreRetenuEn(LT.cu[j].nom,p.x,p.y)==="masse")
      .sort((a,b)=>h(entre(a,i))-h(entre(b,i)));
    const l=plans.length?entre(plans[0],i):LT.gap, k=antKmm();
    m.plan=plans.length?LT.cu[plans[0]].nom:"";
    m.z0=h(l)>0?antCpwZ0(m.w*k,(m.g+m.g2)/2*k,h(l),er(l),!!m.plan):0;
  }
  ANT_CPW_VU.set(p,{cle:cle,m:m});
  return m;
}

function antCpwPoser(x,y,vue){
  const p=ANT.port, k=1/antKmm();
  const c=[vue].concat(antCouchesEnZ().map(e=>e.nom)).find(n=>n&&antCuivreRetenuEn(n,x,y)==="antenne");
  const m=c&&antCpwMesurer(antCuivreRetenuEn,c,x,y,k);
  if(m){
    antPortSimple(p);
    const i=LT.cu.findIndex(e=>e.nom===c), v=LT.cu[i+1]||LT.cu[i-1];
    Object.assign(p,{pose:true,cpw:true,nappe:"",dir:m.dir,de:c,a:v?v.nom:c,x:+m.x.toFixed(4),y:+m.y.toFixed(4),
                     w:+m.w.toFixed(4),ecart:+m.g.toFixed(4),ecart2:+m.g2.toFixed(4)});
    antPortAutoOublier(p);
    COUPE.axe=m.dir;
    antPtsFinir();
  }else{
    p.pose=false;
    ANT_PORT_AUTO.set(p,{ok:false,texte:c?"Pas de masse des deux côtés du ruban, sur « "+c+" » : un port coplanaire en demande une de chaque côté, à moins de 2 mm."
                                         :"Ce point n'est pas sur le ruban de l'antenne : cliquez le ruban central, entre ses deux masses."});
  }
  COUPE.x=x; COUPE.y=y;
  antMaj(true);
}

/* Le port au bout du ruban : rien ne pend derrière lui. */
function antCpwAuDebut(){
  const p=ANT.port, m=antCpwDe(p);
  if(!m)return;
  p[m.dir==="x"?"y":"x"]=+(p[m.dir==="x"?"y":"x"]-m.vers*(m.reste-0.02/antKmm())).toFixed(4);
  antMaj(true);
}

/* Ce que la mesure de la ligne ajoute au verdict (36-port-verdict.js). */
function antCpwAvis(p){
  const m=antCpwDe(p), out=[];
  if(!m)return out;
  if(m.reste>0.3/antKmm())
    out.push({ok:null,t:aL(m.reste)+" de ruban restent derrière le port : un bout de ligne ouvert, qui fausse la mesure."});
  if(m.z0>0&&p.R>0&&Math.abs(m.z0-p.R)/p.R>0.05)
    out.push({ok:null,t:"La ligne fait environ "+aNb(m.z0,1)+" Ω et le port "+aNb(p.R,1)+" Ω : cet écart se lira dans le S₁₁."});
  return out;
}

/* --------------------------------------------------------------------------
   Le formulaire
   -------------------------------------------------------------------------- */
/* Tous les ports s'en vont ; l'impédance, la méthode et les cotes du via restent. */
function antPtsEffacer(){
  const p=antPortNeuf();
  p.R=ANT.port.R; p.saisie=ANT.port.saisie;
  if(antSaisie(ANT.port)==="cpw"){ p.cpw=true; p.dir="x"; }
  ANT.ports=[p]; ANT.portActif=0;
  antPtsFinir();
  antMaj(true);
}

function antPtsHtml(p,ligne){
  const cpw=antSaisie(p)==="cpw", pts=antPts(p), arme=ANT.posePort, u=antUnite();
  const dit=cpw?"Cliquez le ruban, entre ses deux masses…":"Cliquez le point "+(PTS.i+1)+(PTS.i?", sur la masse…":", sur l'antenne…");
  const nb=v=>v==null?"":mdlNb(v);
  const point=function(i){
    const t=pts[i];
    return `<div class="champ pt">
  <span><label for="antPt${i}c">Point ${i+1}</label><select id="antPt${i}c" data-pt="${i}"><option value="">— couche —</option>${
    LT.cu.map(e=>'<option value="'+aEsc(e.nom)+'"'+(t&&t.c===e.nom?" selected":"")+">"+aEsc(e.nom)+"</option>").join("")}</select></span>
  <span><label for="antPt${i}x">X</label><input type="text" inputmode="decimal" spellcheck="false" id="antPt${i}x" data-pt="${i}" value="${t?nb(t.x):""}"></span>
  <span><label for="antPt${i}y">Y</label><input type="text" inputmode="decimal" spellcheck="false" id="antPt${i}y" data-pt="${i}" value="${t?nb(t.y):""}"></span>
  <span class="unite">${u}</span>
  <button class="tb mini" data-repiquer="${i}" title="Repiquer ce point, en gardant l'autre" aria-label="Repiquer le point ${i+1}">⌖</button>
</div>`;
  };
  const r=p.pts&&p.pts[0]&&p.pts[1]?antPtsLire(p.pts[0],p.pts[1],antPtsContexte()):null;
  const vert=p.pose&&p.dir==="z", m=cpw?antCpwDe(p):null;
  const via=p.via&&p.dir==="z"?p.via:null;
  if(vert&&!via)PTS.retour="pres";             // le port a été reposé autrement : motif, radar, projet
  const retour=via?"via":PTS.retour;
  return `
<div class="champ">
  <div class="actions">
    <button class="tb ${arme?"on":""}" id="bPosePort">${arme?"◉ "+dit:cpw?"⌖ Cliquer le ruban":"⌖ Piquer les deux points"}</button>
    ${p.pose&&!cpw?'<button class="tb" id="bPtsInverser" title="La flèche va du point 1 au point 2">⇄ Inverser le sens</button>':""}
    <button class="tb" id="bPtsClear" title="Enlève tous les ports">✕ Clear</button>
  </div>
  <p class="note">${cpw?"Un clic suffit : le port se cale au milieu du ruban et mesure sa largeur et ses deux fentes."
    :"Point 1 sur l'antenne, point 2 sur la masse : sur la carte, dans la « Coupe » ou en 3D. Deux points au même endroit font un port vertical."}</p>
</div>
${cpw?(m?`<div class="recap">
  <span>ruban <b>${aL(m.w)}</b></span><span>fentes <b>${aL(m.g)}</b> et <b>${aL(m.g2)}</b></span>
  <span>antenne vers <b>${(m.vers>0?"+":"−")+(m.dir==="x"?"Y":"X")}</b></span><span>plan dessous : <b>${aEsc(m.plan||"aucun")}</b></span>
  ${m.z0>0?"<span>Z₀ ≈ <b>"+aNb(m.z0,1)+" Ω</b></span>":""}
</div>${m.reste>0.3/antKmm()?'<button class="tb mini" id="bCpwDebut">Mettre le port au début du ruban</button>':""}`:""):point(0)+point(1)}
${r&&r.refus?`<div class="avis"><div class="av ${r.biais?"attention":"grave"}"><span>✗ ${aEsc(r.refus)}</span></div></div>
${r.biais?'<button class="tb mini" id="bPtsAligner">Aligner le point 2 sur le point 1</button>':""}`:""}
${cpw?"":`<div class="champ ligne">
  <span><label for="antRetour">Masse</label><select id="antRetour">
    <option value="pres"${retour==="pres"?" selected":""}>juste dessous</option>
    <option value="via"${retour==="via"?" selected":""}>face arrière, par un via traversant isolé</option></select></span>
</div>`}
${via?`<div class="champ pt">
  <span><label for="antVia0">Perçage</label><input type="text" inputmode="decimal" spellcheck="false" id="antVia0" value="${mdlNb(via.percage)}"></span>
  <span><label for="antVia1">Pastille</label><input type="text" inputmode="decimal" spellcheck="false" id="antVia1" value="${mdlNb(via.pastille)}"></span>
  <span><label for="antVia2">Isolement</label><input type="text" inputmode="decimal" spellcheck="false" id="antVia2" value="${mdlNb(via.isolement)}"></span>
  <span class="unite">${u}, diamètres</span>
</div>
<p class="note">Un via traverse toute la carte, isolé des autres couches. La source est dans son
   isolement, sur « ${aEsc(p.a)} », de la pastille vers la masse.</p>`:""}
${vert&&!via&&ligne?'<details'+(p.ligne_d>0?" open":"")+'><summary>Ligne d\'alimentation jusqu\'au pied de l\'antenne</summary>'+ligne+"</details>":""}`;
}

/* La masse la plus proche, ou la face arrière : reposer le port déjà piqué. */
function antPtsRetour(v){
  const p=ANT.port;
  PTS.retour=v;
  const pts=antPts(p);
  if(!pts[0]||!pts[1]||pts[0].x!==pts[1].x||pts[0].y!==pts[1].y)return;
  const i=antCuivreRetenuEn(pts[0].c,pts[0].x,pts[0].y)==="masse"?1:0, garde=pts[i];
  PTS.i=1-i;
  const n=pts.slice(); n[1-i]={c:antPtsCouche(garde.x,garde.y,garde),x:garde.x,y:garde.y};
  PTS.i=0;
  antPtsEcrire(p,n);
}

function antPtsLier(box){
  const p=ANT.port, b=(id,fn)=>{ const e=box.querySelector(id); if(e)e.onclick=fn; };
  const refaire=()=>{ antMaj(true); antAssistantRendre(true); };
  b("#bPosePort",function(){
    PTS.i=0; PTS.seul=false; ANT.posePort=!ANT.posePort;
    document.body.classList.toggle("pose-port",ANT.posePort);
    antAssistantRendre(true); antCoupeDessiner();
  });
  b("#bPtsInverser",function(){ p.inverse=!p.inverse; refaire(); });
  b("#bPtsClear",antPtsEffacer);
  b("#bCpwDebut",antCpwAuDebut);
  b("#bPtsAligner",function(){
    const [A,B]=p.pts, t=Object.assign({},B);
    /* sur une couche, on garde le plus grand des deux écarts ; d'une couche à l'autre, l'aplomb */
    if(A.c!==B.c||Math.abs(A.x-B.x)<Math.abs(A.y-B.y))t.x=A.x;
    if(A.c!==B.c||t.x!==A.x)t.y=A.y;
    antPtsEcrire(p,[A,t]); refaire();
  });
  box.querySelectorAll("[data-repiquer]").forEach(function(e){
    e.onclick=function(){
      PTS.i=+e.dataset.repiquer; PTS.seul=true; ANT.posePort=true;
      document.body.classList.add("pose-port"); antAssistantRendre(true); antCoupeDessiner();
    };
  });
  box.querySelectorAll("[data-pt]").forEach(function(e){
    e.onchange=function(){
      const i=+e.dataset.pt, lu=q=>{ const v=box.querySelector("#antPt"+i+q).value.trim().replace(/\s/g,"").replace(",","."); return v===""?NaN:+v; };
      const t={c:box.querySelector("#antPt"+i+"c").value,x:lu("x"),y:lu("y")};
      if(!t.c||!isFinite(t.x)||!isFinite(t.y))return;         // la saisie n'est pas finie
      const pts=antPts(p).slice(); pts[i]=t;
      antPtsEcrire(p,pts);
      COUPE.x=t.x; COUPE.y=t.y;
      refaire();
    };
  });
  const s=box.querySelector("#antRetour");
  if(s)s.onchange=function(){ antPtsRetour(s.value); s.blur(); refaire(); };
  if(p.via)["percage","pastille","isolement"].forEach(function(c,i){
    antLierNombre(box.querySelector("#antVia"+i),p.via,c,{min:0,apres:()=>{ if(!antPortVerdictVia(p).some(d=>/^Cotes/.test(d.t)))ANT.viaCotes=Object.assign({},p.via); }});
  });
}

/* Un port que la page sait faux ne se lance pas : le message, ou "". */
function antPortBloque(){
  if(ANT.netMasse<0)return "";                 // masse inconnue : le verdict ne peut pas trancher
  for(let i=0;i<ANT.ports.length;i++){
    const p=ANT.ports[i];
    if(!((p.via&&p.dir==="z")||antSaisie(p)==="cpw"))continue;
    const d=antPortVerdict(p).find(v=>v.ok===false);
    if(d)return "Port "+(i+1)+" : "+d.t;
  }
  return "";
}

/* Vrai — et l'étape du port s'ouvre — si l'on ne lance pas. */
function antPortArrete(){
  const t=antPortBloque();
  if(!t)return false;
  wsHint("Lancement refusé. "+t);
  ANT.etape=ANT_ETAPES.findIndex(e=>e.id==="port");
  antAssistantRendre(true);
  return true;
}

/* --------------------------------------------------------------------------
   La flèche, du point 1 au point 2
   -------------------------------------------------------------------------- */
function antFleche(c,x1,y1,x2,y2){
  const L=Math.hypot(x2-x1,y2-y1)||1, u=(x2-x1)/L, v=(y2-y1)/L, t=7;
  c.beginPath(); c.moveTo(x1,y1); c.lineTo(x2-u*t,y2-v*t); c.stroke();
  c.beginPath(); c.moveTo(x2,y2); c.lineTo(x2-u*t-v*t*0.6,y2-v*t+u*t*0.6); c.lineTo(x2-u*t+v*t*0.6,y2-v*t-u*t*0.6); c.closePath(); c.fill();
}

/* Sur la carte (appelée par `antPeindrePort`, 15-overlay2d.js), en pixels CSS. */
function antPeindrePoints(c,p){
  const pts=antPts(p), teinte=p.excite?"#f2c744":"#8fb8d8";
  c.save(); c.setLineDash([]); c.strokeStyle=c.fillStyle=teinte; c.lineWidth=2;
  c.font='bold 11px "JetBrains Mono","SF Mono",Consolas,monospace'; c.textBaseline="middle"; c.textAlign="center";
  if(!p.pose){
    pts.forEach(function(t,i){
      if(!t)return;
      const s=w2s(t.x,t.y);
      c.fillStyle="#e8443a"; c.beginPath(); c.arc(s.x,s.y,8,0,2*Math.PI); c.fill();
      c.fillStyle="#fff"; c.fillText(String(i+1),s.x,s.y);
    });
    if(pts[0]&&pts[1]){ const a=w2s(pts[0].x,pts[0].y), b=w2s(pts[1].x,pts[1].y);
      if(Math.hypot(a.x-b.x,a.y-b.y)>20){ c.strokeStyle=c.fillStyle="#e8443a"; antFleche(c,a.x,a.y,b.x,b.y); } }
    c.restore(); return;
  }
  const s=w2s(p.x,p.y);
  if(p.dir==="z"&&p.via){
    const rond=(d,t)=>{ c.setLineDash(t); c.beginPath(); c.arc(s.x,s.y,Math.max(2,d/2*V.vue.scale),0,2*Math.PI); c.stroke(); };
    c.lineWidth=1.3; rond(p.via.percage,[]); rond(p.via.pastille,[]); rond(p.via.isolement,[3,3]); c.setLineDash([]); c.lineWidth=2;
    let a=w2s(p.x+p.via.pastille/2,p.y), b=w2s(p.x+p.via.isolement/2,p.y);
    if(p.inverse)[a,b]=[b,a];
    antFleche(c,a.x,a.y,b.x,b.y);
  }else if(p.dir==="z"){
    /* vers le fond de l'écran : une croix ; vers nous : un point */
    const plonge=LT.cu.findIndex(e=>e.nom===pts[1].c)>LT.cu.findIndex(e=>e.nom===pts[0].c);
    c.fillStyle="rgba(15,16,18,.85)"; c.beginPath(); c.arc(s.x,s.y,6,0,2*Math.PI); c.fill(); c.stroke();
    c.fillStyle=teinte;
    if(plonge!==!!V.vue.flip){ c.beginPath(); c.moveTo(s.x-3.5,s.y-3.5); c.lineTo(s.x+3.5,s.y+3.5); c.moveTo(s.x+3.5,s.y-3.5); c.lineTo(s.x-3.5,s.y+3.5); c.stroke(); }
    else{ c.beginPath(); c.arc(s.x,s.y,2.4,0,2*Math.PI); c.fill(); }
  }else{
    const bras=p.cpw===true?antPortBornesPlan(p).map((b,i)=>{ const u=(i?1:-1)*p.w/2; return [w2s(p.x+(p.dir==="x"?u:0),p.y+(p.dir==="y"?u:0)),w2s(b.x,b.y)]; })
                           :[[w2s(pts[0].x,pts[0].y),w2s(pts[1].x,pts[1].y)]];
    for(let [a,b] of bras){
      /* une fente de deux pixels ne montre pas de sens : la flèche passe à côté, à sa taille */
      const L=Math.hypot(b.x-a.x,b.y-a.y)||1, u=(b.x-a.x)/L, v=(b.y-a.y)/L;
      if(L<18){ const mx=(a.x+b.x)/2+Math.abs(v)*24, my=(a.y+b.y)/2+Math.abs(u)*24; a={x:mx-u*11,y:my-v*11}; b={x:mx+u*11,y:my+v*11}; }
      antFleche(c,a.x,a.y,b.x,b.y);
    }
  }
  c.restore();
}

/* --------------------------------------------------------------------------
   La coupe de l'empilage, au droit du port
   -------------------------------------------------------------------------- */
/* Une tranche verticale à l'échelle, le long de X ou de Y, lue dans le cuivre
   RETENU — celui du verdict et du solveur. On y pique les points sur la couche
   qu'on voit, ce que la vue de dessus ne permet pas. */
const COUPE={axe:"x", x:null, y:null, zoom:1, glisse:null};

function antCoupeEchelle(cv){
  const H=cv.clientHeight, W=cv.clientWidth, bas=16;
  let z=0; const l=LT.cu.map(function(e,i){
    if(i)z+=(LT.gap[i-1].t>0?LT.gap[i-1].t:0.2);
    const o={nom:e.nom,z:z,ep:e.ep>0?e.ep:0.035}; z+=o.ep; return o;
  });
  const E=Math.max(4,Math.min(400,(H-2*bas)/Math.max(z,0.1)*COUPE.zoom));    // pixels par mm
  return {l:l,E:E,Ex:E*antKmm(),x0:112,W:W,H:H,z0:H/2-z*E/2};
}
/* Le centre : le dernier point piqué, sinon le port, sinon le milieu de la carte affichée. */
function antCoupeCentre(){
  if(COUPE.x!=null)return {x:COUPE.x,y:COUPE.y};
  const p=ANT.port;
  if(p&&p.pose)return {x:p.x,y:p.y};
  const c=document.getElementById("carte");
  return s2w((c.clientWidth||0)/2,(c.clientHeight||0)/2);
}

function antCoupeDessiner(){
  const cv=document.getElementById("coupe");
  if(!cv||!cv.clientWidth||!cv.clientHeight)return;
  const dpr=Math.min(2,window.devicePixelRatio||1), c=cv.getContext("2d");
  cv.width=Math.round(cv.clientWidth*dpr); cv.height=Math.round(cv.clientHeight*dpr);
  c.setTransform(dpr,0,0,dpr,0,0);
  const txt=document.getElementById("coupeTxt");
  if(!V.modele||!LT.cu.length){ if(txt)txt.textContent="ouvrez une carte"; return; }
  const g=antCoupeEchelle(cv), o=antCoupeCentre(), enX=COUPE.axe==="x", milieu=(g.x0+g.W)/2;
  const px=t=>milieu+(t-(enX?o.x:o.y))*g.Ex, t0=(enX?o.x:o.y)-(milieu-g.x0)/g.Ex;
  if(txt)txt.textContent="le long de "+(enX?"X, à Y = "+aL(o.y):"Y, à X = "+aL(o.x));
  const boutons=[["bCoupeX","x"],["bCoupeY","y"]];
  boutons.forEach(b=>{ const e=document.getElementById(b[0]); if(e)e.classList.toggle("on",COUPE.axe===b[1]); });
  const mono='"JetBrains Mono","SF Mono",Consolas,monospace', fin=g.l[g.l.length-1];
  c.fillStyle="rgba(120,150,110,.16)"; c.fillRect(g.x0,g.z0,g.W-g.x0,(fin.z+fin.ep)*g.E);
  c.textBaseline="middle"; c.font="10.5px "+mono;
  g.l.forEach(function(e){
    const y=g.z0+e.z*g.E, h=Math.max(4,e.ep*g.E), k=V.couches.find(q=>q.nom===e.nom), teinte=(k&&k.couleur)||"#c8a24a";
    c.fillStyle=teinte; c.fillText(e.nom.slice(0,15),6,y+h/2);
    let av="", d=g.x0;
    for(let q=g.x0;q<=g.W;q++){
      const t=t0+(q+0.5-g.x0)/g.Ex, n=q<g.W?antCuivreRetenuEn(e.nom,enX?t:o.x,enX?o.y:t):"";
      if(n===av)continue;
      if(av){ c.globalAlpha=av==="antenne"?1:0.45; c.fillStyle=teinte; c.fillRect(d,y-(h-e.ep*g.E)/2,q-d,h); c.globalAlpha=1; }
      av=n; d=q;
    }
  });
  /* les trous métallisés que la tranche coupe */
  const cote=nom=>{ const e=g.l.find(q=>q.nom===nom); return e?g.z0+(e.z+e.ep/2)*g.E:null; };
  c.fillStyle="rgba(200,206,214,.75)";
  for(const v of (antCuivreDuModele()||{}).vias||[]){
    const ecart=Math.abs(enX?v.y-o.y:v.x-o.x), r=(v.d||0)/2;
    if(ecart>=r)continue;
    const l=Math.sqrt(r*r-ecart*ecart), a=cote(v.de)??cote(g.l[0].nom), b=cote(v.a)??cote(fin.nom), x=px((enX?v.x:v.y)-l);
    if(x<g.W&&x+2*l*g.Ex>g.x0)c.fillRect(Math.max(g.x0,x),Math.min(a,b),2*l*g.Ex,Math.abs(b-a));
  }
  ANT.ports.forEach(function(p){
    const pts=antPts(p), teinte=p.pose?(p.excite?"#f2c744":"#8fb8d8"):"#e8443a";
    const la=t=>Math.abs(enX?t.y-o.y:t.x-o.x)<0.05/antKmm(), ou=t=>({x:px(enX?t.x:t.y),y:cote(t.c)});
    c.strokeStyle=c.fillStyle=teinte; c.lineWidth=2;
    if(p.pose&&p.dir==="z"&&p.via&&la(p)){
      const v=p.via, m=px(enX?p.x:p.y), de=(d,y,h,f)=>{ c.fillStyle=f; c.fillRect(m-d/2*g.Ex,y,d*g.Ex,h); };
      g.l.forEach(function(e,i){
        const y=g.z0+e.z*g.E, h=Math.max(4,e.ep*g.E);
        if(e.nom!==p.de)de(v.isolement,y-1,h+2,"#20241f");
        if(e.nom===p.de||e.nom===p.a||!i||i===g.l.length-1)de(v.pastille,y,h,"#d5dae2");
      });
      de(v.percage,g.z0,(fin.z+fin.ep)*g.E,"#d5dae2");
      if(enX){ let a=px(p.x+v.pastille/2), b=px(p.x+v.isolement/2); if(p.inverse)[a,b]=[b,a]; c.fillStyle=teinte; antFleche(c,a,cote(p.a),b,cote(p.a)); }
      return;
    }
    if(p.pose&&p.cpw===true&&p.dir!=="z"){
      if(la(p)&&p.dir===COUPE.axe)antPortBornesPlan(p).forEach(function(b,i){
        const y=cote(p.de)-9; antFleche(c,px((enX?p.x:p.y)+(i?1:-1)*p.w/2),y,px(enX?b.x:b.y),y); });
      return;
    }
    const A=pts[0]&&la(pts[0])&&ou(pts[0]), B=pts[1]&&la(pts[1])&&ou(pts[1]);
    if(A&&B&&Math.hypot(A.x-B.x,A.y-B.y)>4)antFleche(c,A.x,A.y,B.x,B.y);
    if(!p.pose||p===ANT.port)[A,B].forEach(function(t,i){
      if(!t)return;
      const x=t.x-12;
      c.fillStyle=teinte; c.beginPath(); c.arc(x,t.y,7,0,2*Math.PI); c.fill();
      c.fillStyle="#111"; c.textAlign="center"; c.fillText(String(i+1),x,t.y+0.5); c.textAlign="left";
    });
  });
}

function antCoupeInstaller(){
  const cv=document.getElementById("coupe");
  if(!cv)return;
  const b=(id,fn)=>{ const e=document.getElementById(id); if(e)e.onclick=fn; };
  b("bCoupeX",()=>{ COUPE.axe="x"; antCoupeDessiner(); });
  b("bCoupeY",()=>{ COUPE.axe="y"; antCoupeDessiner(); });
  b("bVueCoupe",function(){ if(wsPlaceOf("coupe")==="hidden")wsReveler("coupe"); else wsClose("coupe"); });
  /* « Coupe » et « Champs E / H » ouvrent un panneau : allumés tant qu'il est là, d'où qu'on le ferme. */
  const base=wsApply;
  wsApply=function(save){
    base(save);
    [["bVueCoupe","coupe"],["uiChamps","champs"]].forEach(function(q){
      const e=document.getElementById(q[0]);
      if(e)e.classList.toggle("on",wsPlaceOf(q[1])!=="hidden");
    });
  };
  const lieu=function(e){
    const r=cv.getBoundingClientRect(), g=antCoupeEchelle(cv), o=antCoupeCentre(), x=e.clientX-r.left, y=e.clientY-r.top;
    const t=(COUPE.axe==="x"?o.x:o.y)+(x-(g.x0+g.W)/2)/g.Ex;
    const l=g.l.map(q=>[Math.abs(g.z0+(q.z+q.ep/2)*g.E-y),q.nom]).sort((a,c)=>a[0]-c[0])[0];
    return {t:t,c:l[1],tol:8/g.Ex,o:o};
  };
  cv.addEventListener("pointerdown",function(e){
    if(e.button!==0||!V.modele||!LT.cu.length)return;
    try{ cv.setPointerCapture(e.pointerId); }catch(_){}
    COUPE.glisse={x:e.clientX,bouge:false,o:antCoupeCentre()};
  });
  cv.addEventListener("pointermove",function(e){
    const d=COUPE.glisse;
    if(!d||(!d.bouge&&Math.abs(e.clientX-d.x)<4))return;
    d.bouge=true;
    const k=(e.clientX-d.x)/antCoupeEchelle(cv).Ex;
    COUPE.x=d.o.x-(COUPE.axe==="x"?k:0); COUPE.y=d.o.y-(COUPE.axe==="y"?k:0);
    antCoupeDessiner();
  });
  cv.addEventListener("pointercancel",()=>{ COUPE.glisse=null; });
  cv.addEventListener("pointerup",function(e){
    const d=COUPE.glisse; COUPE.glisse=null;
    if(!d||d.bouge||!ANT.posePort)return;
    const q=lieu(e), enX=COUPE.axe==="x", a=PTS.i||PTS.seul?antPts(ANT.port)[1-PTS.i]:null;
    let t=q.t;
    if(a&&Math.abs((enX?a.x:a.y)-t)<q.tol)t=enX?a.x:a.y;
    const x=+(enX?t:q.o.x).toFixed(4), y=+(enX?q.o.y:t).toFixed(4);
    if(!antPtsClic(x,y,q.tol,q.c,true))antPortEn(x,y);
  });
  cv.addEventListener("wheel",function(e){
    e.preventDefault();
    COUPE.zoom=Math.max(0.2,Math.min(8,COUPE.zoom*Math.pow(0.999,e.deltaY)));
    antCoupeDessiner();
  },{passive:false});
  if(window.ResizeObserver)new ResizeObserver(antCoupeDessiner).observe(cv);
}
window.addEventListener("DOMContentLoaded",antCoupeInstaller);
