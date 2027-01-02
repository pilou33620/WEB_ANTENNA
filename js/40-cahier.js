"use strict";
/* =============================================================================
   Antenne openEMS — 40-cahier.js
   La recherche automatique d'antenne, première partie : LE CAHIER DES CHARGES
   et LA ZONE où l'antenne a le droit d'aller.

   Ce fichier ne lance rien et ne pose rien. Il porte l'état partagé `RECH`,
   ce que l'utilisateur demande (S11, efficacité, directivité, technologies,
   bande) et le rectangle qu'il tire sur la vue 2D. Les candidats viennent de
   41-candidats.js, l'enchaînement des simulations de 42-recherche.js, le
   rapport de 43-rapport-recherche.js : leurs fonctions ne sont appelées qu'au
   clic, et seulement si elles existent.

   LA ZONE EST EN MILLIMÈTRES, dans le repère de la carte affichée (V.bbox ×
   antKmm()). Elle doit toucher un bord de la carte : une antenne au milieu
   d'un plan de masse n'en est pas une. Elle se dessine en 2D, puis s'ÉTIRE EN
   VOLUME pour les antennes qui montent (fil, hélice, film collé au
   boîtier) : `h` mm au-dessus de la face du dessus. Rien ne se pose sous la
   carte : l'ancienne profondeur `hb` est retirée, une zone relue avec l'ignore.

   CE QUI SURVIT À UN RECHARGEMENT : le cahier des charges et la zone, dans le
   stockage du navigateur, et dans le projet ouvert (js/28-projet.js).
   ============================================================================= */

/* Les bandes courantes. Bornes en Hz : la bande À TENIR, pas la porteuse. */
const RECH_PROTOCOLES=[
  {id:"ble",     nom:"Bluetooth LE / WiFi 2,4 GHz",        f1:2.4e9,     f2:2.4835e9},
  {id:"zigbee",  nom:"Zigbee / Thread 2,4 GHz",            f1:2.405e9,   f2:2.48e9},
  {id:"wifi5",   nom:"WiFi 5 GHz",                         f1:5.15e9,    f2:5.85e9},
  {id:"lora868", nom:"LoRa / Sigfox 868 MHz (Europe)",     f1:863e6,     f2:870e6},
  {id:"ism915",  nom:"LoRa / ISM 915 MHz (Amériques)",     f1:902e6,     f2:928e6},
  {id:"ism433",  nom:"ISM 433 MHz",                        f1:433.05e6,  f2:434.79e6},
  {id:"gnss-l1", nom:"GNSS L1 (GPS, Galileo, GLONASS)",    f1:1.559e9,   f2:1.61e9},
  {id:"lte-b20", nom:"LTE-M / NB-IoT bande 20 (800 MHz)",  f1:791e6,     f2:862e6},
  {id:"lte-b8",  nom:"LTE-M / NB-IoT bande 8 (900 MHz)",   f1:880e6,     f2:960e6},
  {id:"lte-b28", nom:"LTE-M / NB-IoT bande 28 (700 MHz)",  f1:703e6,     f2:803e6},
  {id:"lte-b3",  nom:"LTE-M / NB-IoT bande 3 (1800 MHz)",  f1:1.71e9,    f2:1.88e9},
  {id:"uwb5",    nom:"UWB canal 5 (6,5 GHz)",              f1:6.24e9,    f2:6.7392e9},
  {id:"uwb9",    nom:"UWB canal 9 (8 GHz)",                f1:7.7376e9,  f2:8.2368e9}
];

const RECH_TECHNOS=[
  {id:"pcb",   nom:"Antenne imprimée sur la carte (monopôle, IFA, MIFA)"},
  {id:"fil",   nom:"Fil ou métal embouti (brin coudé, hélice)"},
  {id:"cms",   nom:"Antenne CMS céramique (puce du commerce, à l'empreinte de sa fiche)"},
  {id:"fpc",   nom:"Film souple collé au boîtier (FPC)"},
  {id:"lds",   nom:"Métallisation du boîtier (LDS)"},
  {id:"fente", nom:"Fente dans le plan de masse"}
];

/* LE BUT DU CLIENT, facultatif. Il ne change aucun calcul : il est tenu hors du cahier des charges, pour qu'en changer
   ne périme pas un résultat. Ce que le résultat en dit : rechNiveau (43-rapport-recherche.js). */
const RECH_BUTS=[
  {id:"possible", nom:"Savoir si c'est possible"},
  {id:"proto",    nom:"Fabriquer un prototype"},
  {id:"serie",    nom:"Aller jusqu'à la série"}
];

const RECH={
  but:"",                // id de RECH_BUTS, "" : non dit
  spec:{
    s11_db:-10,          // S11 à tenir sur TOUTE la bande [f1,f2] (dB, négatif)
    rendement_db:-3,     // efficacité mini, 10·log10(Prad/Pacc) (dB, ≤ 0)
    dir_max_dbi:null,    // directivité maximale permise (dBi) ; null = sans limite
    gain_min_dbi:null,   // gain réalisé mini (dBi) ; null = sans limite
    technos:["pcb","fil","cms"],
    protocole:"ble",     // id de RECH_PROTOCOLES, ou "libre"
    f1:2.4e9, f2:2.4835e9,   // Hz
    stricte:false,       // zone stricte : tout le cuivre de l'antenne, pied d'alimentation compris, dans la zone
    piste_min:0, piste_max:0,   // largeur des pistes d'une antenne imprimée (mm) ; 0 = libre
    essais:20, finalistes:5,
    budget_s:900,        // temps maxi de toute la recherche (s) ; 0 = sans limite
    cms:{L:3.2, W:1.6, H:1.1, er:20,   // mm, le corps de la puce
         degL:5, degW:3,               // dégagement de masse de la fiche (mm, le long du bord × profondeur)
         pastille:0.5},                // largeur de la pastille d'alimentation (mm)
    client:rechClientVide(),           // les cinq questions sur le produit, chacune ignorable
    gain_portee:null                   // le gain mini que la portée a calculé (rechClientAppliquer), null : aucun
  },
  zone:null,             // {x1,y1,x2,y2,h} en mm, x1<x2, y1<y2, repère de la carte affichée ;
                         // h ≥ 0 au-dessus de la face du dessus (0 : zone plane) ;
                         // ligne : {x1,y1,x2,y2} | null, la zone imposée à la ligne d'excitation ;
                         // pts : [[x,y]…], absent pour un rectangle — le contour dessiné point par
                         // point, x1…y2 est alors sa boîte (rechUtile dit le rectangle où l'antenne va)
  carte:null,            // rendu par rechCarteCapturer() (41), figé au lancement
  etat:null              // l'avancement de la recherche (42)
};

const RECH_CLE="antenne.recherche.spec";

/* LES CINQ QUESTIONS SUR LE PRODUIT (note Cypress AN91445 et ce que la recherche ne demandait pas),
   chacune IGNORÉE tant que le client n'y répond pas. Ce qui s'en sert :
   - regles  : les vias de l'antenne sont posés à `via` mm au moins, un motif aux cuivres plus proches
               que `ecart` est refusé (rechTracer, rechEcartMin) ;
   - reseau  : `place` "non" → aucun réseau d'adaptation, l'antenne est jugée nue (42-recherche.js) ;
               `z`, la résistance de sortie de la puce, est celle du port simulé (rechRPort) ;
               shortcut: une sortie complexe n'est pas prise, reprendre si une puce la demande ;
   - usage   : la main, le corps ou le métal sont posés sous la carte, à `dist` mm (rechClientPrims),
               et la tenue est jugée sur la courbe glissée de ± 5 % (± 3 % pour le métal) au lieu de ± 2 % (rechTol) ;
   - liaison : la portée donne le gain réalisé mini (rechGainPortee) ;
   - voisines: dites au rapport, non simulées (un seul port). */
function rechClientVide(){
  return {regles:{ignore:true, ecart:0.15, via:0.3},
          reseau:{ignore:true, place:"oui", z:50},
          usage:{ignore:true, ou:"main", dist:3},
          liaison:{ignore:true, portee_m:10, pe_dbm:0, sens_dbm:-90, gain_face_dbi:0, marge_db:10},
          voisines:{ignore:true, quoi:"", isol_db:20}};
}
/* La réponse du client à la question `k`, ou null s'il l'a ignorée. */
function rechClient(s, k){ const b=s&&s.client&&s.client[k]; return b&&!b.ignore?b:null; }
const RECH_USAGES={table:"posé sur une table, loin du corps", main:"tenu en main", corps:"porté sur le corps", metal:"posé ou fixé sur du métal",
                   metal_bord:"fixé sur du métal, l'antenne dépassant du métal",
                   metal_vis:"vissé sur du métal, l'antenne dépassant du métal, deux vis de masse à ses côtés"};
/* Le gain réalisé mini que la portée demande, au centre de la bande (Friis, espace libre) :
   sensibilité + marge − puissance émise − gain de l'antenne d'en face + affaiblissement de parcours. */
function rechGainPortee(s){
  const l=rechClient(s, "liaison");
  if(!l||!(l.portee_m>0)||!(s.f1>0)||!(s.f2>0))return null;
  const fspl=20*Math.log10(4*Math.PI*l.portee_m*(s.f1+s.f2)/2/299792458);
  return +(l.sens_dbm+l.marge_db-l.pe_dbm-l.gain_face_dbi+fspl).toFixed(1);
}
/* La portée remplit le gain mini ; ignorée, elle rend le champ tel qu'avant (vide) s'il n'a pas été retouché. */
function rechClientAppliquer(){
  const s=RECH.spec, g=rechGainPortee(s);
  if(g!=null){ s.gain_min_dbi=g; s.gain_portee=g; }
  else if(s.gain_portee!=null){ if(s.gain_min_dbi===s.gain_portee)s.gain_min_dbi=null; s.gain_portee=null; }
}
/* Ce qui ne concerne que le panneau : le tracé en cours, le devis, le dernier message. */
const RECH_UI={trace:null, devis:"", msg:"", utile:{cle:"", z:null}, plan:null};   // plan : {cle, texte}, le plan recalculé à la saisie

function rechGarder(){
  try{ localStorage.setItem(RECH_CLE, JSON.stringify({spec:RECH.spec, zone:RECH.zone, but:RECH.but})); }catch(_){}
}
/* Ce qui est relu complète les valeurs d'usine : une clé ajoutée depuis ne manque pas. */
function rechLire(){
  let d=null;
  try{ d=JSON.parse(localStorage.getItem(RECH_CLE)||"null"); }catch(_){}
  return rechReposer(d);
}
/* Reposer un cahier des charges et sa zone venus d'ailleurs (stockage, projet). */
function rechReposer(d){
  if(!d||typeof d!=="object")return false;
  if(d.spec&&typeof d.spec==="object"){
    const cms=Object.assign({}, RECH.spec.cms, d.spec.cms);
    const vide=rechClientVide(), dc=d.spec.client||{};
    const client=Object.fromEntries(Object.keys(vide).map(k=>[k, Object.assign(vide[k], dc[k])]));
    Object.assign(RECH.spec, d.spec, {cms, client});
    // une technologie retirée de l'outil (le patch céramique) n'est pas reprise d'un ancien cahier
    RECH.spec.technos=(Array.isArray(RECH.spec.technos)?RECH.spec.technos:[]).filter(t=>RECH_TECHNOS.some(x=>x.id===t));
  }
  RECH.but=RECH_BUTS.some(b=>b.id===d.but)?d.but:"";
  const z=d.zone;
  // une zone gardée avant le volume n'a pas de h : elle est plane ; un ancien hb est laissé là
  RECH.zone=z&&[z.x1, z.y1, z.x2, z.y2].every(Number.isFinite)?
    Object.assign({x1:z.x1, y1:z.y1, x2:z.x2, y2:z.y2, h:rechHaut(z.h), ligne:rechLigneLue(z.ligne)},
      Array.isArray(z.pts)&&!rechContourErreur(z.pts)?{pts:z.pts.map(p=>[p[0], p[1]])}:{}):null;
  return true;
}

function rechLigneLue(l){
  return l&&[l.x1, l.y1, l.x2, l.y2].every(Number.isFinite)?
    Object.assign({x1:l.x1, y1:l.y1, x2:l.x2, y2:l.y2, bout:["gauche", "droite", "bas", "haut"].includes(l.bout)?l.bout:"auto"}, l.w>0?{w:+l.w}:{}):null;
}

/* Une recherche tourne : le cahier des charges ne se retouche plus. */
function rechEnCours(){
  const e=RECH.etat;
  return !!e&&["rapide", "accord", "complet", "reelle"].includes(e.phase);
}

/* L'efficacité se saisit en dB ; le pourcentage est ce qu'on lit sur une fiche. */
function rechPct(db){ return 100*Math.pow(10, db/10); }

/* Choisir un protocole remplit la bande ; "libre" la laisse telle quelle. */
function rechProtocoleChoisir(id){
  const p=RECH_PROTOCOLES.find(q=>q.id===id);
  RECH.spec.protocole=p?p.id:"libre";
  if(p){ RECH.spec.f1=p.f1; RECH.spec.f2=p.f2; }
}

/* ==========================================================================
   La zone
   ========================================================================== */
const rechArr=v=>+v.toFixed(2);
/* Une hauteur de zone : un nombre positif, 0 à défaut. */
const rechHaut=v=>Number.isFinite(+v)&&+v>0?rechArr(+v):0;

/* L'emprise de la carte affichée, en mm ; null sans carte. */
function rechCarteBoite(){
  const b=typeof V!=="undefined"&&V.bbox;
  if(!b||!(b.x2>b.x1)||!(b.y2>b.y1))return null;
  const k=antKmm();
  return {x1:b.x1*k, y1:b.y1*k, x2:b.x2*k, y2:b.y2*k};
}

/* Les bords de la carte que la zone touche (à 0,02 mm près). */
function rechZoneBords(z, b){
  const t=0.02, out=[];
  if(Math.abs(z.x1-b.x1)<=t)out.push("gauche");
  if(Math.abs(z.x2-b.x2)<=t)out.push("droite");
  if(Math.abs(z.y1-b.y1)<=t)out.push("bas");
  if(Math.abs(z.y2-b.y2)<=t)out.push("haut");
  return out;
}

/* Ramené dans [lo, hi], et collé à celui des deux qui est à moins de `tol`. */
function rechColle(v, lo, hi, tol){
  v=Math.min(hi, Math.max(lo, v));
  return v-lo<=tol?lo:hi-v<=tol?hi:v;
}

/* Pourquoi ce contour ne fait pas une zone ; "" s'il en fait une. */
function rechContourErreur(pts){
  if(!(pts.length>=3)||!pts.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1])))return "Il faut au moins trois points.";
  const n=pts.length, cote=(p, q, r)=>Math.sign((q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]));
  for(let i=0; i<n; i++)for(let j=i+2; j<n; j++){
    if(i===0&&j===n-1)continue;               // voisins par la fermeture
    const a=pts[i], b=pts[i+1], c=pts[j], d=pts[(j+1)%n];
    if(cote(a, b, c)*cote(a, b, d)<0&&cote(c, d, a)*cote(c, d, b)<0)return "Le contour se croise lui-même.";
  }
  const aire=Math.abs(pts.reduce((s, p, i)=>{ const q=pts[(i+1)%n]; return s+p[0]*q[1]-q[0]*p[1]; }, 0))/2;
  return aire<0.25?"Zone trop petite.":"";
}
/* La zone rendue par un contour : sa boîte, et le contour. */
function rechContourZone(pts, h){
  const xs=pts.map(p=>p[0]), ys=pts.map(p=>p[1]);
  return {x1:Math.min(...xs), y1:Math.min(...ys), x2:Math.max(...xs), y2:Math.max(...ys), h:rechHaut(h), pts:pts};
}
/* La zone telle que la recherche s'en sert : d'un contour, le plus grand rectangle qui y tient
   contre un bord de la carte (rechZoneUtile, 41) ; null s'il n'y en a pas. Un rectangle passe tel quel. */
function rechUtile(z){
  const b=rechCarteBoite();
  if(!z||!z.pts||!b)return z;
  const cle=JSON.stringify([z, b]);           // appelée à chaque image par le suivi
  if(RECH_UI.utile.cle!==cle){
    const u=rechZoneUtile(z.pts.map(p=>[p[0]-b.x1, p[1]-b.y1]), b.x2-b.x1, b.y2-b.y1);
    RECH_UI.utile={cle:cle, z:u&&Object.assign({}, z, {x1:rechArr(u.x1+b.x1), y1:rechArr(u.y1+b.y1), x2:rechArr(u.x2+b.x1), y2:rechArr(u.y2+b.y1)})};
  }
  return RECH_UI.utile.z;
}

/* Le rectangle tiré à la souris : remis dans l'ordre, rogné à la carte, et
   collé au bord s'il en passe à moins de `tol` mm — on ne vise pas un bord
   au centième à la main. La hauteur h passe telle quelle. */
function rechZoneAjuster(z, b, tol){
  const colle=(v, lo, hi)=>rechColle(v, lo, hi, tol);
  return {x1:rechArr(colle(Math.min(z.x1, z.x2), b.x1, b.x2)), y1:rechArr(colle(Math.min(z.y1, z.y2), b.y1, b.y2)),
          x2:rechArr(colle(Math.max(z.x1, z.x2), b.x1, b.x2)), y2:rechArr(colle(Math.max(z.y1, z.y2), b.y1, b.y2)),
          h:rechHaut(z.h)};
}

/* Pourquoi la recherche ne peut pas partir. Vide = cahier des charges lançable. */
function rechSpecErreurs(){
  const s=RECH.spec, out=[], fini=Number.isFinite, t=0.02;
  const b=rechCarteBoite();
  let z=RECH.zone;
  if(!b)out.push("Aucune carte affichée : ouvrez la carte du produit, ou entrez en conception.");
  if(!z)out.push("La zone d'antenne n'est pas dessinée.");
  else if(![z.x1, z.y1, z.x2, z.y2].every(fini)||!(z.x2-z.x1>=0.5)||!(z.y2-z.y1>=0.5))
    out.push("La zone d'antenne est vide ou à l'envers (il faut x1 < x2 et y1 < y2, 0,5 mm au moins).");
  else if(b){
    if(z.x1<b.x1-t||z.y1<b.y1-t||z.x2>b.x2+t||z.y2>b.y2+t)
      out.push("La zone d'antenne sort de la carte ("+rechArr(b.x1)+" … "+rechArr(b.x2)+" × "+
               rechArr(b.y1)+" … "+rechArr(b.y2)+" mm).");
    else if(z.pts){
      const u=rechUtile(z);
      if(u&&u.x2-u.x1>=0.5&&u.y2-u.y1>=0.5)z=u;
      else out.push("La zone d'antenne dessinée point par point ne loge aucun rectangle contre un bord de la carte, avec de la "+
                    "masse en face : un de ses côtés doit suivre un bord.");
    }else{
      const bords=rechZoneBords(z, b);
      if(!bords.length)out.push("La zone d'antenne ne touche aucun bord de la carte : une antenne "+
                                "entourée de masse ne rayonne pas.");
      if(bords.length===4)out.push("La zone d'antenne couvre toute la carte : il ne reste pas de masse.");
      else if(bords.length&&bords.every(x=>bords.includes({haut:"bas", bas:"haut", gauche:"droite", droite:"gauche"}[x])))
        out.push("La zone d'antenne va d'un bord à l'autre de la carte : il ne reste pas de masse en face. Laissez du cuivre de masse d'un côté.");
    }
  }
  const l=z&&z.ligne;
  if(l){
    if(![l.x1, l.y1, l.x2, l.y2].every(fini)||!(l.x2-l.x1>=0.3)||!(l.y2-l.y1>=0.3))
      out.push("La zone de la ligne d'excitation est vide ou à l'envers (il faut x1 < x2 et y1 < y2, 0,3 mm au moins).");
    else if(l.w<0)out.push("Dans la zone de la ligne, la largeur ne peut pas être négative (0 : celle de l'antenne).");
    else if(b&&(l.x1<b.x1-t||l.y1<b.y1-t||l.x2>b.x2+t||l.y2>b.y2+t))
      out.push("La zone de la ligne d'excitation sort de la carte.");
    else if(l.x1>z.x2+0.5||l.x2<z.x1-0.5||l.y1>z.y2+0.5||l.y2<z.y1-0.5)
      out.push("La zone de la ligne d'excitation ne touche pas la zone d'antenne : la ligne doit rejoindre le pied de l'antenne.");
    else if(l.x1>=z.x1&&l.x2<=z.x2&&l.y1>=z.y1&&l.y2<=z.y2)
      out.push("La zone de la ligne d'excitation est tout entière dans la zone d'antenne : elle doit en sortir, vers la puce radio.");
  }
  if(z&&(!(z.h>=0)||!fini(z.h)))
    out.push("La hauteur de la zone au-dessus de la carte doit être un nombre positif ou nul.");
  if(!(s.f1>0)||!(s.f2>0)||!fini(s.f1)||!fini(s.f2))out.push("La bande n'est pas renseignée (f1 et f2, en MHz).");
  else if(s.f1>=s.f2)out.push("La bande est à l'envers : f1 doit être inférieure à f2.");
  else if(s.f1<20e6||s.f2>100e9)out.push("La bande sort de ce que l'outil sait traiter (20 MHz à 100 GHz) : f1 et f2 se donnent en MHz, 2400 pour 2,4 GHz.");
  if(!(s.s11_db<0))out.push("Le S11 à tenir doit être négatif (−10 dB par exemple).");
  if(!(s.rendement_db<=0))out.push("L'efficacité mini se donne en dB, 0 au plus (−3 dB = 50 %).");
  if(s.dir_max_dbi!=null&&!fini(s.dir_max_dbi))out.push("La directivité maximale n'est pas un nombre.");
  if(s.gain_min_dbi!=null&&!fini(s.gain_min_dbi))out.push("Le gain réalisé mini n'est pas un nombre.");
  const tech=(s.technos||[]).filter(x=>RECH_TECHNOS.some(q=>q.id===x));
  if(!tech.length)out.push("Aucune technologie d'antenne n'est permise.");
  const pmin=+s.piste_min||0, pmax=+s.piste_max||0;
  if(pmin<0||pmax<0)out.push("La largeur de piste mini ou maxi ne peut pas être négative (0 : libre).");
  else if(pmax>0&&pmax<pmin)out.push("La largeur de piste maxi est plus petite que la mini.");
  if(!Number.isInteger(s.essais)||s.essais<1)out.push("Le nombre d'essais doit être un entier, 1 au moins.");
  else if(!Number.isInteger(s.finalistes)||s.finalistes<1||s.finalistes>s.essais)
    out.push("Le nombre de finalistes doit être un entier entre 1 et le nombre d'essais.");
  if(!(s.budget_s>=0)||!fini(s.budget_s))out.push("Le temps maxi se donne en minutes, 0 pour ne pas le limiter.");
  const pave=c=>c&&c.L>0&&c.W>0&&c.H>0&&c.er>=1;
  if(tech.includes("cms")&&!(pave(s.cms)&&s.cms.degL>0&&s.cms.degW>0&&s.cms.pastille>0))
    out.push("L'antenne CMS demande L, W, H positifs, un εr d'au moins 1, et le dégagement de masse et la "+
             "pastille de la fiche du fabricant (positifs).");
  return out;
}

/* Ce qui n'empêche pas de lancer, mais qu'il vaut mieux savoir avant. */
function rechSpecAvis(){
  const z=rechUtile(RECH.zone), tech=RECH.spec.technos||[], out=[];
  if(z&&tech.includes("fil")&&!(z.h>0))
    out.push("La zone est plane (hauteur 0 au-dessus) : les antennes en fil n'auront pas "+
             "la place de monter. Étirez la zone en hauteur, ou décochez « fil ».");
  if(z&&(tech.includes("fpc")||tech.includes("lds"))&&!(z.h>0))
    out.push("La zone est plane (hauteur 0 au-dessus) : un film collé ou une métallisation du boîtier se "+
             "tient AU-DESSUS de la carte. Étirez la zone jusqu'au boîtier, ou décochez « FPC » et « LDS ».");
  if(z&&tech.includes("cms")&&RECH.spec.cms.H>(z.h||0))
    out.push("La puce CMS fait "+rechArr(RECH.spec.cms.H)+" mm de haut, la zone "+rechArr(z.h||0)+" mm : aucune antenne CMS ne sera essayée. "+
             "Donnez au moins cette hauteur à la zone, ou décochez « CMS ».");
  if(tech.includes("lds")&&!(typeof ANT!=="undefined"&&ANT.pieces&&ANT.pieces.length))
    out.push("« LDS » est coché mais aucune pièce n'est posée : sans boîtier à métalliser, cette "+
             "technologie ne donnera aucun candidat. Posez le boîtier, ou décochez « LDS ».");
  if(z&&z.ligne&&tech.some(x=>x!=="pcb"&&x!=="fil"&&x!=="fente"))
    out.push("La zone de la ligne d'excitation ne vaut que pour les antennes imprimées, en fil et les fentes : les autres "+
             "technologies cochées gardent leur alimentation d'origine.");
  return out;
}

/* --------------------------------------------------------------------------
   La surimpression. Un cadre à nous, posé sur la vue 2D et replacé d'après
   V.vue à chaque image tant que le panneau est ouvert : ni dessiner() ni
   15-overlay2d.js ne sont touchés, et le cadre suit le zoom et le glissé
   d'où qu'ils viennent.
   -------------------------------------------------------------------------- */
function rechZoneVisible(){
  if(RECH_UI.trace&&!RECH_UI.trace.ligne)return RECH_UI.trace.zone;
  // pendant la recherche, la carte affichée est la carte équivalente : sa zone est dans RECH.carte
  if(rechEnCours()&&RECH.carte&&RECH.carte.zone&&typeof CON!=="undefined"&&CON.actif)return RECH.carte.zone;
  return RECH.zone;
}
function rechZonePlacer(){
  const zv=rechZoneVisible();
  rechCadrePlacer("rechZone", zv, "zone d'antenne ");
  rechCadrePlacer("rechLigne", RECH_UI.trace&&RECH_UI.trace.ligne?RECH_UI.trace.zone:zv&&zv.ligne||null, "ligne ");
}
function rechCadrePlacer(id, z, nom){
  const cv=document.getElementById("carte"), box=document.getElementById("recherche");
  if(!cv||!cv.parentElement)return;
  let el=document.getElementById(id);
  const montre=!!z&&!cv.hidden&&!!V.bbox&&(RECH_UI.trace||(box&&!box.hidden));
  if(!montre){ if(el)el.hidden=true; return; }
  if(!el){
    el=document.createElement("div");
    el.id=id;
    cv.parentElement.appendChild(el);
  }
  const k=1/antKmm(), c=z.pts?rechContourZone(z.pts):z, a=w2s(c.x1*k, c.y1*k), b=w2s(c.x2*k, c.y2*k);
  const css="left:"+(cv.offsetLeft+Math.min(a.x, b.x)).toFixed(1)+"px;top:"+(cv.offsetTop+Math.min(a.y, b.y)).toFixed(1)+
            "px;width:"+Math.abs(b.x-a.x).toFixed(1)+"px;height:"+Math.abs(b.y-a.y).toFixed(1)+"px";
  if(el.dataset.css!==css){ el.dataset.css=css; el.style.cssText=css; }
  let txt=nom+rechArr(c.x2-c.x1)+" × "+rechArr(c.y2-c.y1)+" mm";
  el.classList.toggle("contour", !!z.pts);
  if(z.pts){
    /* Le contour, et en pointillé fin le rectangle où l'antenne ira (pas pendant le tracé : il n'est pas fermé). */
    const ici=p=>{ const q=w2s(p[0]*k, p[1]*k); return (q.x-Math.min(a.x, b.x)).toFixed(1)+","+(q.y-Math.min(a.y, b.y)).toFixed(1); };
    const u=RECH_UI.trace?null:rechUtile(z);
    txt='<svg><polygon points="'+z.pts.map(ici).join(" ")+'"/>'+
        (u?'<polygon class="utile" points="'+[[u.x1, u.y1], [u.x2, u.y1], [u.x2, u.y2], [u.x1, u.y2]].map(ici).join(" ")+'"/>':"")+"</svg><span>"+
        (u?nom+rechArr(u.x2-u.x1)+" × "+rechArr(u.y2-u.y1)+" mm utiles":txt)+"</span>";
  }
  if(el.dataset.txt!==txt){ el.dataset.txt=txt; if(z.pts)el.innerHTML=txt; else el.textContent=txt; }
  el.hidden=false;
}
function rechZoneSuivre(){
  if(RECH_UI.suivi)return;
  const tour=()=>{
    rechZonePlacer();
    rechZone3d();
    const box=document.getElementById("recherche");
    RECH_UI.suivi=(RECH_UI.trace||(box&&!box.hidden))?requestAnimationFrame(tour):0;
  };
  RECH_UI.suivi=requestAnimationFrame(tour);
}

/* --------------------------------------------------------------------------
   Le volume, dans l'aperçu 3D. Une boîte translucide et ses arêtes, à nous,
   accrochées au groupe de la carte (ANT3D.racine, 14-apercu3d.js) : elle suit
   donc la carte dans l'assemblage. ant3dMaj() jette ce groupe à chaque
   reconstruction ; la boucle de suivi s'en aperçoit (la boîte n'a plus le bon
   parent) et la refait — sans rien modifier là-bas.
   -------------------------------------------------------------------------- */
const RECH_3D={groupe:null, clef:"", z:null, tire:null};

/* Les faces de la carte en z (mm), d'après le modèle que la 3D vient de dessiner. */
function rechCarteZ(){
  const m=ANT.modele||(typeof antPlaceModeleLocal==="function"?antPlaceModeleLocal():null);
  if(!m)return null;
  const d=m.dielectriques||[], c=typeof antCarteMm==="function"?antCarteMm():{z1:0, z2:0};
  return {bas:d.length?Math.min.apply(null, d.map(q=>q.z0)):c.z1,
          haut:Number.isFinite(m.z_haut)?m.z_haut:d.length?Math.max.apply(null, d.map(q=>q.z1)):c.z2};
}

function rechZone3d(){
  if(typeof THREE==="undefined"||typeof ANT3D==="undefined"||!ANT3D.pret||!ANT3D.racine||!ANT3D.centre)return;
  const cv=document.getElementById("vue3d"), box=document.getElementById("recherche"), G=RECH_3D;
  const z=rechZoneVisible();
  const montre=!!z&&cv&&!cv.hidden&&box&&!box.hidden;
  const clef=montre?JSON.stringify(z)+ANT3D.clef:"";
  if(clef===G.clef&&(!G.groupe||G.groupe.parent===ANT3D.racine))return;
  if(G.groupe){
    if(G.groupe.parent)G.groupe.parent.remove(G.groupe);
    G.groupe.traverse(o=>{ if(o.geometry)o.geometry.dispose(); if(o.material)o.material.dispose(); });
    G.groupe=null;
  }
  G.clef=clef;
  const cz=montre?rechCarteZ():null;
  if(cz){
    const c=ANT3D.centre, z1=cz.bas, z2=cz.haut+(z.h||0);
    const ep=Math.max(1e-3, z2-z1), mx=(z.x1+z.x2)/2, my=(z.y1+z.y2)/2;
    const geo=z.pts?new THREE.ExtrudeGeometry(new THREE.Shape(z.pts.map(p=>new THREE.Vector2(p[0]-mx, p[1]-my))), {depth:ep, bevelEnabled:false}).translate(0, 0, -ep/2)
      :new THREE.BoxGeometry(z.x2-z.x1, z.y2-z.y1, ep);
    const boite=new THREE.Mesh(geo, new THREE.MeshBasicMaterial({color:0xf2c744, transparent:true, opacity:0.16,
                                                                depthWrite:false, side:THREE.DoubleSide}));
    // la boîte ne répond à aucun rayon de la visionneuse : ni pivot, ni choix de pièce (seul rechZone3dVise la vise)
    boite.raycast=function(){};
    boite.userData.carte="zone";
    const g=G.groupe=new THREE.Group();
    g.add(boite);
    g.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({color:0xf2c744})));
    g.position.set((z.x1+z.x2)/2-c.x, (z.y1+z.y2)/2-c.y, (z1+z2)/2-c.z);
    ANT3D.racine.add(g);
    G.z={z1, z2};
  }
  if(typeof ant3dDessiner==="function")ant3dDessiner();
}

/* La face du dessus du volume, si elle est sous le curseur ; null sinon. */
function rechZone3dVise(e){
  const G=RECH_3D, cv=document.getElementById("vue3d");
  if(!G.groupe||G.groupe.parent!==ANT3D.racine)return null;
  const r=cv.getBoundingClientRect(), rc=new THREE.Raycaster(), hits=[];
  ANT3D.scene.updateMatrixWorld();
  rc.setFromCamera({x:((e.clientX-r.left)/r.width)*2-1, y:-((e.clientY-r.top)/r.height)*2+1}, ANT3D.cam);
  const boite=G.groupe.children[0];
  THREE.Mesh.prototype.raycast.call(boite, rc, hits);
  hits.sort((a, b)=>a.distance-b.distance);
  const n=hits.length&&hits[0].face?hits[0].face.normal.z:0;
  if(n<0.5)return null;
  /* Un millimètre le long de Z, en pixels d'écran : c'est lui qui change le glissé en hauteur. */
  const ecran=p=>{ const q=p.clone().applyMatrix4(boite.matrixWorld).project(ANT3D.cam);
                   return {x:q.x*r.width/2, y:-q.y*r.height/2}; };
  const o=ecran(new THREE.Vector3(0, 0, 0)), az=ecran(new THREE.Vector3(0, 0, 1)), ax=ecran(new THREE.Vector3(1, 0, 0)),
        ay=ecran(new THREE.Vector3(0, 1, 0));
  const dz={x:az.x-o.x, y:az.y-o.y}, lz=Math.hypot(dz.x, dz.y);
  // vue trop plongeante : Z fuit vers l'œil, un pixel vaudrait des mètres
  if(lz<0.25*Math.max(Math.hypot(ax.x-o.x, ax.y-o.y), Math.hypot(ay.x-o.x, ay.y-o.y)))return null;
  return {dz, lz2:lz*lz};
}

/* Étirer le volume à la souris : glisser sa face du dessus le long de Z. Écouteurs sur la FENÊTRE en phase de capture, comme le tracé :
   la navigation 3D (14-apercu3d.js) ne voit pas ce geste-là, et garde tous
   les autres — un clic à côté du volume tourne la vue comme avant. */
function rechZone3dSouris(){
  if(RECH_UI.souris3d)return;
  RECH_UI.souris3d=true;
  const G=RECH_3D, pris=e=>{ e.stopPropagation(); e.preventDefault(); };
  window.addEventListener("pointerdown", function(e){
    const cv=document.getElementById("vue3d");
    if(e.target!==cv||e.button!==0||e.shiftKey||e.ctrlKey||e.metaKey||!RECH.zone||rechEnCours()||RECH_UI.trace)return;
    const v=rechZone3dVise(e);
    if(!v)return;
    pris(e);
    try{ cv.setPointerCapture(e.pointerId); }catch(_){}
    G.tire=Object.assign(v, {x:e.clientX, y:e.clientY, v0:RECH.zone.h||0});
  }, true);
  window.addEventListener("pointermove", function(e){
    const t=G.tire;
    if(!t)return;
    pris(e);
    const mm=((e.clientX-t.x)*t.dz.x+(e.clientY-t.y)*t.dz.y)/t.lz2;
    RECH.zone.h=rechHaut(Math.round((t.v0+mm)*10)/10);        // au dixième de mm : une cote qu'on peut relire
    rechRendre();
  }, true);
  const fin=function(e){
    if(!G.tire)return;
    pris(e);
    G.tire=null;
    rechGarder(); rechRendre();
  };
  window.addEventListener("pointerup", fin, true);
  window.addEventListener("pointercancel", fin, true);
}

/* --------------------------------------------------------------------------
   Le tracé. Les écouteurs sont posés sur la FENÊTRE en phase de capture, le
   temps d'un rectangle : ils passent avant ceux de la visionneuse et du mode
   conception (04-interaction.js, 21-dessin.js), qui ne voient donc pas le
   geste. La molette et le clic droit restent à la visionneuse : on peut
   zoomer avant de tirer.
   `quoi` : rien, le rectangle de la zone ; true, celui de la ligne d'excitation ; "points", le
   contour de la zone, un clic par sommet.
   -------------------------------------------------------------------------- */
function rechZoneTracer(quoi){
  const ligne=quoi===true, points=quoi==="points";
  if(RECH_UI.trace){ rechZoneTraceFin(); return; }
  if(typeof rechReelleRevenir==="function")rechReelleRevenir();     // l'essai affiché n'a pas le repère de la carte du client
  const cv=document.getElementById("carte");
  if(!cv||cv.hidden||!rechCarteBoite()){
    RECH_UI.msg=rechCarteBoite()?"Passez en vue 2D pour dessiner la zone.":"Aucune carte affichée : rien sur quoi dessiner la zone.";
    rechRendre(); return;
  }
  const mm=e=>{
    const r=cv.getBoundingClientRect(), k=antKmm(), w=s2w(e.clientX-r.left, e.clientY-r.top);
    return {x:w.x*k, y:w.y*k};
  };
  const pris=e=>{ e.stopPropagation(); e.preventDefault(); };
  // redessiner l'emprise ne défait pas la hauteur déjà donnée
  const t=RECH_UI.trace={a:null, zone:null, ligne:ligne, points:points, h:RECH.zone?RECH.zone.h:0};
  t.ecoute=points?rechPointsEcoute(t, cv, mm, pris):{
    pointerdown(e){
      if(e.target!==cv||e.button!==0)return;
      pris(e);
      try{ cv.setPointerCapture(e.pointerId); }catch(_){}
      t.a=mm(e);
    },
    pointermove(e){
      if(!t.a)return;
      pris(e);
      const p=mm(e);
      t.zone=rechZoneAjuster({x1:t.a.x, y1:t.a.y, x2:p.x, y2:p.y, h:t.h}, rechCarteBoite(), 0);
    },
    pointerup(e){
      if(!t.a)return;
      pris(e);
      const p=mm(e), b=rechCarteBoite();
      // la portée du collage au bord : 8 pixels d'écran, RECH_BORD_PRES mm au moins (carte affichée en grand)
      const z=rechZoneAjuster({x1:t.a.x, y1:t.a.y, x2:p.x, y2:p.y, h:t.h}, b, Math.max(RECH_BORD_PRES, 8/V.vue.scale*antKmm()));
      rechZoneTraceFin();
      if(z.x2-z.x1<0.5||z.y2-z.y1<0.5)RECH_UI.msg="Zone trop petite : tirez un rectangle d'au moins 0,5 mm de côté.";
      else if(ligne){ if(RECH.zone)RECH.zone.ligne=rechLigneLue(Object.assign(z, {bout:RECH.zone.ligne&&RECH.zone.ligne.bout, w:RECH.zone.ligne&&RECH.zone.ligne.w})); RECH_UI.msg=""; rechGarder(); }
      else{ RECH.zone=Object.assign(z, {ligne:RECH.zone&&RECH.zone.ligne||null}); RECH_UI.msg=""; rechGarder(); }
      rechRendre();
    },
    pointercancel(){ rechZoneTraceFin(); rechRendre(); },
    keydown(e){ if(e.key==="Escape"){ pris(e); rechZoneTraceFin(); rechRendre(); } }
  };
  for(const k of Object.keys(t.ecoute))window.addEventListener(k, t.ecoute[k], true);
  cv.classList.add("rechTrace");
  RECH_UI.msg=points?RECH_AIDE_POINTS:ligne?"Tirez le rectangle où la ligne d'excitation doit passer, de la zone d'antenne jusqu'à la puce radio (Échap pour renoncer)."
    :"Tirez un rectangle sur la carte, en partant d'un bord (Échap pour renoncer).";
  rechZoneSuivre();
  rechRendre();
}
const RECH_AIDE_POINTS="Cliquez les coins de la zone l'un après l'autre ; double-clic, Entrée ou clic sur le premier point pour fermer. "+
  "Retour arrière ôte le dernier point, Échap renonce. Un point proche d'un bord s'y colle, et s'aligne sur le précédent ou le premier.";
/* Le tracé point par point. Le sommet est posé au RELÂCHER ; molette, clic droit et clic du milieu
   restent à la visionneuse. `t.pts` : les sommets posés ; `t.zone` : eux et le curseur, à l'écran. */
function rechPointsEcoute(t, cv, mm, pris){
  t.pts=[];
  const lire=function(e){
    const b=rechCarteBoite(), px=8/V.vue.scale*antKmm(), tol=Math.max(RECH_BORD_PRES, px), p=mm(e), q=[p.x, p.y];
    const ref=t.pts.length?[t.pts[t.pts.length-1], t.pts[0]]:[];
    [0, 1].forEach(function(i){ const r=ref.find(s=>Math.abs(s[i]-q[i])<=px); if(r)q[i]=r[i]; });
    const c=[rechArr(rechColle(q[0], b.x1, b.x2, tol)), rechArr(rechColle(q[1], b.y1, b.y2, tol))];
    /* sur un sommet : sous le curseur, ou une fois collé — le second clic d'un double-clic près d'un bord */
    return {q:c, sur:s=>[[p.x, p.y], c].some(a=>Math.hypot(s[0]-a[0], s[1]-a[1])<=px)};
  };
  const voir=q=>{ const l=q?t.pts.concat([q]):t.pts; t.zone=l.length?rechContourZone(l, t.h):null; };
  const fermer=function(){
    const err=rechContourErreur(t.pts);
    if(err){ RECH_UI.msg="Cliquez encore, ou retour arrière pour corriger. "+err; rechRendre(); return; }
    RECH.zone=Object.assign(rechContourZone(t.pts, t.h), {ligne:RECH.zone&&RECH.zone.ligne||null});
    /* le `dblclick` arrive après la fermeture : la visionneuse ne doit pas le prendre pour elle */
    window.addEventListener("dblclick", pris, {capture:true, once:true});
    setTimeout(()=>window.removeEventListener("dblclick", pris, true), 500);
    rechZoneTraceFin(); rechGarder(); rechRendre();
  };
  return {
    pointerdown(e){ if(e.target===cv&&e.button===0){ pris(e); t.a=true; } },
    pointermove(e){
      if(e.target!==cv||(e.buttons&~1))return;
      pris(e);
      voir(lire(e).q);
    },
    pointerup(e){
      if(!t.a||e.button!==0)return;
      pris(e);
      t.a=null;
      const l=lire(e), n=t.pts.length;
      if(n&&(l.sur(t.pts[n-1])||(n>2&&l.sur(t.pts[0])))){ if(n>2)fermer(); return; }
      t.pts.push(l.q);
      voir();
    },
    dblclick(e){ if(e.target===cv)pris(e); },
    keydown(e){
      if(/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName||""))return;
      if(e.key==="Escape"){ pris(e); rechZoneTraceFin(); rechRendre(); }
      else if(e.key==="Enter"){ pris(e); fermer(); }
      else if(e.key==="Backspace"){ pris(e); t.pts.pop(); voir(); }
    }
  };
}
function rechZoneTraceFin(){
  const t=RECH_UI.trace, cv=document.getElementById("carte");
  if(!t)return;
  for(const k of Object.keys(t.ecoute))window.removeEventListener(k, t.ecoute[k], true);
  if(cv)cv.classList.remove("rechTrace");
  RECH_UI.trace=null;
  if(/^(Tirez|Cliquez)/.test(RECH_UI.msg))RECH_UI.msg="";
}

/* ==========================================================================
   Le panneau
   --------------------------------------------------------------------------
   Il est bâti UNE fois, puis seulement remis à jour : 42-recherche.js appelle
   rechRendre() pendant l'avancement, et refaire les champs à chaque appel
   ferait perdre le curseur de celui qu'on est en train de remplir.
   ========================================================================== */
function rechEsc(t){ return String(t).replace(/[&<>"]/g, c=>({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;"}[c])); }

/* Un champ numérique : `cle` dit où il s'écrit (voir rechChampLire). */
/* Une question sur le produit, avec sa case « ignorer ». */
function rechQuestion(k, titre, champs){
  return '<div class="rechBloc" data-rech-question="'+k+'"><label class="rechTechno"><input type="checkbox" data-rech-ignore="'+k+'"> Ignorer</label> <b>'+
         titre+'</b><div class="rechLigne">'+champs+"</div></div>";
}
function rechChamp(cle, libelle, unite, titre, extra){
  return '<label class="rechChamp" title="'+rechEsc(titre||"")+'"><span>'+libelle+"</span>"+
         '<input type="number" step="any" data-rech="'+cle+'"'+(extra||"")+"> <i>"+(unite||"")+"</i></label>";
}

function rechBatir(box){
  box.innerHTML='<h3>Recherche d\'antenne</h3><p class="rechNote">Dessinez la zone où l\'antenne peut aller, '+
    "donnez ce qu'elle doit tenir : l'outil essaie les motifs en simulation rapide, puis resimule les "+
    "meilleurs en complet. La recherche se fait sur une carte équivalente (emprise, empilage, contour de la masse "+
    "hors zone) ; le dessin en cours est remplacé.</p>"+
    '<fieldset data-rech-bloc="zone"><legend>La zone d\'antenne (mm)</legend>'+
      '<div class="rechLigne"><button class="tb" data-rech-tracer>Dessiner la zone</button>'+
      '<button class="tb" data-rech-tracer-points title="Pour une zone qui n\'est pas un rectangle : un clic par coin">Point par point</button>'+
      '<span class="rechCarte" data-rech-carte></span></div><div class="rechLigne">'+
      ["x1", "y1", "x2", "y2"].map(c=>rechChamp("zone."+c, c, "", "Coin de la zone, en mm, dans le repère de la carte affichée")).join("")+
    '</div><p class="rechNote" data-rech-contour></p><div class="rechLigne">'+
      rechChamp("zone.h", "Hauteur au-dessus", "", "Hauteur de la zone au-dessus de la face du dessus de la carte, en mm (0 : zone plane). Se tire aussi à la souris dans la vue 3D, par la face du dessus du volume.", ' min="0"')+
    '</div><label class="rechTechno" title="Cochée : tout le cuivre de l\'antenne, pied d\'alimentation compris, tient dans la zone. Décochée : le pied peut entrer de quelques millimètres dans la masse."><input type="checkbox" data-rech-case="stricte"> Zone stricte (pied d\'alimentation compris)</label>'+
      '<div class="rechBloc"><b>Zone de la ligne d\'excitation (facultatif)</b>'+
      '<p class="rechNote">Le rectangle où la ligne doit passer : elle part du pied de l\'antenne, droite ou avec un coude, et arrive au bout le plus loin de l\'antenne, où est posé le port. Il doit toucher la zone d\'antenne.</p>'+
      '<div class="rechLigne"><button class="tb" data-rech-tracer-ligne>Dessiner la zone de la ligne</button>'+
      '<button class="tb" data-rech-oter-ligne>Supprimer</button></div><div class="rechLigne">'+
      ["x1", "y1", "x2", "y2"].map(c=>rechChamp("ligne."+c, c, "", "Coin de la zone de la ligne d'excitation, en mm, dans le repère de la carte affichée")).join("")+
      rechChamp("ligne.w", "Largeur de la ligne", "mm (0 : celle de l'antenne)", "Votre ligne 50 Ω : elle garde cette largeur, quelle que soit celle des pistes de l'antenne. L'antenne est réglée seule, à son pied ; la ligne est posée sur la carte réelle, à 0,2 mm de la masse.", ' min="0" step="0.05"')+
      '</div><label class="rechChamp large" title="Le côté de cette zone où la ligne arrive et où le port est posé (côté puce radio), vu sur la carte affichée. Automatique : le fond d\'une zone profonde, le bout le plus loin du pied pour une zone large."><span>Arrivée de la ligne</span>'+
      '<select data-rech="ligne.bout"><option value="auto">Automatique</option><option value="gauche">Côté gauche</option>'+
      '<option value="droite">Côté droit</option><option value="bas">Côté bas</option><option value="haut">Côté haut</option></select></label>'+
      '</div></fieldset>'+
    '<fieldset data-rech-bloc="bande"><legend>La bande</legend>'+
      '<label class="rechChamp large"><span>Protocole</span><select data-rech="protocole">'+
        RECH_PROTOCOLES.map(p=>'<option value="'+p.id+'">'+rechEsc(p.nom)+"</option>").join("")+
        '<option value="libre">Libre (bande saisie)</option></select></label><div class="rechLigne">'+
      rechChamp("f1", "f1", "MHz", "Bas de la bande à tenir")+rechChamp("f2", "f2", "MHz", "Haut de la bande à tenir")+
    "</div></fieldset>"+
    '<fieldset data-rech-bloc="tenir"><legend>Ce que l\'antenne doit tenir</legend>'+
      rechChamp("s11_db", "S11", "dB sur toute la bande", "Adaptation à tenir sur toute la bande [f1, f2] : c'est le pire point qui compte", ' max="0"')+
      rechChamp("rendement_db", "Efficacité mini", 'dB <em data-rech-pct></em>', "10·log10(Prad/Pacc) : −3 dB = 50 %", ' max="0"')+
      rechChamp("dir_max_dbi", "Directivité maxi", "dBi (vide : sans limite)", "Directivité maximale permise : une antenne d'objet se veut peu directive")+
      rechChamp("gain_min_dbi", "Gain réalisé mini", "dBi (vide : sans limite)", "Gain réalisé minimal, pertes et désadaptation comprises")+
    "</fieldset>"+
    '<fieldset data-rech-bloc="technos"><legend>Technologies permises</legend>'+
      RECH_TECHNOS.map(t=>'<label class="rechTechno"><input type="checkbox" data-rech-techno="'+t.id+'"> '+rechEsc(t.nom)+"</label>").join("")+
      '<div class="rechLigne">'+
        rechChamp("piste_min", "Piste mini", "mm (0 : libre)", "Largeur minimale des pistes d'une antenne imprimée : la classe de gravure du fabricant de circuits", ' min="0" step="0.05"')+
        rechChamp("piste_max", "Piste maxi", "mm (0 : libre)", "Largeur maximale des pistes d'une antenne imprimée : plus fine, l'antenne se replie mieux dans une petite zone", ' min="0" step="0.05"')+
      '</div>'+
      '<div class="rechBloc" data-rech-cms><b>Antenne CMS : l\'empreinte de la fiche du fabricant</b><div class="rechLigne">'+
        rechChamp("cms.L", "L", "mm", "Longueur du corps de la puce", ' min="0"')+rechChamp("cms.W", "W", "mm", "Largeur du corps", ' min="0"')+
        rechChamp("cms.H", "H", "mm", "Hauteur du corps", ' min="0"')+rechChamp("cms.er", "εr", "", "Permittivité de la céramique (fiche du fabricant)", ' min="1"')+
      '</div><div class="rechLigne">'+
        rechChamp("cms.degL", "Dégagement", "×", "Dégagement de masse demandé par la fiche, le long du bord de carte (mm). La recherche l'élargit par essais.", ' min="0"')+
        rechChamp("cms.degW", "", "mm", "Dégagement de masse demandé par la fiche, en profondeur depuis le bord (mm)", ' min="0"')+
        rechChamp("cms.pastille", "Pastille", "mm", "Largeur de la pastille d'alimentation de l'empreinte", ' min="0"')+
      '</div><p class="rechNote">Le rayonnant reste un modèle générique ; un réseau d\'adaptation est calculé.</p></div>'+
    "</fieldset>"+
    '<details data-rech-bloc="client" open><summary>Client expert : options du produit (facultatif)<b data-rech-actives></b></summary>'+
      '<p class="rechNote">Cinq questions de plus sur le produit. Chacune peut être ignorée : la recherche fait alors comme avant.</p>'+
      rechQuestion("regles", "Les règles du fabricant de circuits",
        rechChamp("client.regles.ecart", "Écart mini", "mm", "Écart minimal entre deux cuivres que le fabricant grave", ' min="0" step="0.05"')+
        rechChamp("client.regles.via", "Via mini", "mm de diamètre", "Diamètre de perçage minimal des vias", ' min="0" step="0.05"'))+
      rechQuestion("reseau", "Le réseau d'adaptation (3 composants entre la puce et l'antenne)",
        '<label class="rechChamp"><span>Place prévue</span><select data-rech="client.reseau.place"><option value="oui">oui</option><option value="non">non</option></select></label>'+
        rechChamp("client.reseau.z", "Sortie RF de la puce", "Ω", "Résistance de sortie RF de la puce (50 Ω avec son balun) : le port de la simulation prend cette valeur", ' min="1"'))+
      rechQuestion("usage", "L'usage du produit",
        '<label class="rechChamp large"><span>Le produit est</span><select data-rech="client.usage.ou">'+
          Object.keys(RECH_USAGES).map(k=>'<option value="'+k+'">'+rechEsc(RECH_USAGES[k])+"</option>").join("")+"</select></label>"+
        rechChamp("client.usage.dist", "À", "mm sous la carte", "Distance entre le dessous de la carte et la main, le corps ou le métal (le boîtier entre les deux)", ' min="0"'))+
      rechQuestion("liaison", "La portée voulue",
        rechChamp("client.liaison.portee_m", "Portée", "m", "Distance à tenir avec l'autre appareil", ' min="0"')+
        rechChamp("client.liaison.pe_dbm", "Puissance émise", "dBm", "Puissance de sortie de la puce")+
        rechChamp("client.liaison.sens_dbm", "Sensibilité", "dBm", "Sensibilité du récepteur d'en face")+
        rechChamp("client.liaison.gain_face_dbi", "Antenne d'en face", "dBi", "Gain de l'antenne de l'autre appareil (0 si inconnu)")+
        rechChamp("client.liaison.marge_db", "Marge", "dB", "Murs, corps, évanouissements : 10 à 20 dB en intérieur", ' min="0"')+
        '<p class="rechNote" data-rech-portee></p>')+
      rechQuestion("voisines", "Les autres antennes de la carte",
        '<label class="rechChamp large"><span>Lesquelles</span><input type="text" data-rech="client.voisines.quoi" placeholder="Wi-Fi 2,4 GHz, GPS…"></label>'+
        rechChamp("client.voisines.isol_db", "Isolation voulue", "dB", "Isolation voulue entre les antennes", ' min="0"'))+
    "</details>"+
    '<fieldset data-rech-bloc="effort"><legend>L\'effort</legend><div class="rechLigne">'+
      rechChamp("essais", "Essais rapides", "", "Nombre de motifs essayés en simulation rapide", ' min="1" step="1"')+
      rechChamp("finalistes", "Finalistes", "", "Nombre de motifs resimulés en complet", ' min="1" step="1"')+
      rechChamp("budget_min", "Temps maxi", "min (0 : sans limite)", "Durée maximale de toute la recherche : l'outil réduit seul les essais et les finalistes pour la tenir, et le dit", ' min="0"')+
    '</div><p class="rechPlan" data-rech-plan></p></fieldset>'+
    '<p class="rechNote" data-rech-appr></p>'+
    '<ul class="rechErreurs" data-rech-erreurs></ul><ul class="rechAvis" data-rech-avis></ul><p class="rechMsg" data-rech-msg></p>'+
    '<pre class="rechDevis" data-rech-devis hidden></pre><div id="rechSuivi"></div>'+
    '<div class="rechBoutons">'+
      '<button class="tb" data-rech-chiffrer>Chiffrer</button>'+
      '<button class="tb on" data-rech-lancer>Lancer la recherche</button>'+
      '<button class="tb" data-rech-arreter>Arrêter</button>'+
      '<button class="tb" data-rech-rapport>Rapport</button>'+
      '<button class="tb" data-rech-mesure title="Le .s1p mesuré sur la carte fabriquée ; la comparaison est dans le rapport">Ma mesure…</button>'+
      '<button class="tb" data-rech-fabriquer title="Des cartes tirées au hasard, chacune taillée pour un type d\'antenne, une recherche entière sur chacune : chaque simulation rejoint le journal dont le modèle appris se nourrit. À lancer la nuit.">Fabriquer des données…</button>'+
      '<button class="tb" data-rech-fermer>Fermer</button></div>';

  box.querySelectorAll("[data-rech]").forEach(c=>c.onchange=()=>{ rechChampLire(c.dataset.rech, c.value); rechClientAppliquer(); rechGarder(); rechRendre(); rechEffortSaisi(c.dataset.rech); });
  // au clavier, sans attendre Entrée ; le délai laisse finir le nombre
  let frappe=0;
  box.querySelectorAll('[data-rech="essais"],[data-rech="finalistes"],[data-rech="budget_min"]').forEach(c=>c.oninput=()=>{
    clearTimeout(frappe);
    frappe=setTimeout(()=>{ if(c.value!==""&&!c.disabled)c.onchange(); }, 500);
  });
  box.querySelectorAll("[data-rech-ignore]").forEach(c=>c.onchange=()=>{
    RECH.spec.client[c.dataset.rechIgnore].ignore=c.checked; rechClientAppliquer(); rechGarder(); rechRendre();
  });
  box.querySelector("[data-rech-case]").onchange=e=>{ RECH.spec.stricte=e.target.checked; rechGarder(); rechRendre(); };
  box.querySelectorAll("[data-rech-techno]").forEach(c=>c.onchange=()=>{
    RECH.spec.technos=[...box.querySelectorAll("[data-rech-techno]")].filter(q=>q.checked).map(q=>q.dataset.rechTechno);
    rechGarder(); rechRendre();
  });
  box.querySelector("[data-rech-tracer]").onclick=()=>rechZoneTracer();
  box.querySelector("[data-rech-tracer-points]").onclick=()=>rechZoneTracer("points");
  box.querySelector("[data-rech-tracer-ligne]").onclick=()=>rechZoneTracer(true);
  box.querySelector("[data-rech-oter-ligne]").onclick=()=>{ if(RECH.zone)RECH.zone.ligne=null; rechGarder(); rechRendre(); };
  /* Les fonctions des autres fichiers : appelées si elles sont là, et leur refus affiché. */
  const appel=async(nom, apres)=>{
    try{
      if(typeof window[nom]!=="function")throw new Error("fonction "+nom+"() absente : module de recherche non chargé");
      const r=await window[nom]();
      RECH_UI.msg="";
      apres&&apres(r);
    }catch(err){ RECH_UI.msg=String(err&&err.message||err).split("\n")[0]; }
    rechRendre();
  };
  box.querySelector("[data-rech-chiffrer]").onclick=()=>{
    RECH_UI.devis="Chiffrage…"; rechRendre();
    appel("rechChiffrer", d=>{ RECH_UI.devis=d&&d.texte||""; }).then(()=>{
      if(RECH_UI.devis==="Chiffrage…"){ RECH_UI.devis=""; rechRendre(); }
    });
  };
  box.querySelector("[data-rech-lancer]").onclick=()=>{ rechGarder(); appel("rechLancer"); };
  box.querySelector("[data-rech-arreter]").onclick=()=>appel("rechArreter");
  box.querySelector("[data-rech-rapport]").onclick=()=>appel("rechRapportOuvrir");
  box.querySelector("[data-rech-mesure]").onclick=()=>appel("rechMesureOuvrir", ()=>{
    const m=RECH.etat&&RECH.etat.mesure; if(m)RECH_UI.msg=rechMesureDire(m, RECH.etat, rechSpecDe(RECH.etat)).lignes.join(" ");
  });
  box.querySelector("[data-rech-fabriquer]").onclick=function(){
    const n=parseInt(window.prompt("Combien de cartes au hasard ? (5 à 20 minutes chacune ; il en faut au moins 20 par type d'antenne)", "300"), 10);
    if(n>0&&typeof apprFabriquer==="function")apprFabriquer(n).catch(err=>{ RECH_UI.msg=String(err&&err.message||err).split("\n")[0]; rechRendre(); });
  };
  /* ce que le journal contient et ce que le modèle vaut : relu à l'ouverture du panneau */
  if(typeof apprCharger==="function"&&!APPR.lignes)apprCharger().then(()=>rechRendre(), ()=>{});
  box.querySelector("[data-rech-fermer]").onclick=()=>{ rechZoneTraceFin(); box.hidden=true; rechZonePlacer(); rechZone3d(); };
}

/* Essais, finalistes ou temps changés : les deux autres suivent (rechEffortSuivre, 42-recherche.js).
   Sans `cle` : l'étape s'ouvre (46-client.js). */
function rechEffortSaisi(cle){
  if((cle&&!/^(essais|finalistes|budget_min)$/.test(cle))||typeof rechEffortSuivre!=="function")return;
  RECH_UI.plan={cle:rechSignature(), texte:"Calcul du temps…"}; rechRendre();
  rechEffortSuivre(cle).then(t=>{
    if(t==null)return;
    RECH_UI.plan={cle:rechSignature(), texte:t}; rechGarder(); rechRendre();
  });
}

/* Une saisie rejoint RECH. Un champ illisible ne change rien : le rendu remet la valeur tenue. */
function rechChampLire(cle, texte){
  const s=RECH.spec, vide=String(texte).trim()==="", v=vide?NaN:Number(String(texte).replace(",", "."));
  if(cle==="protocole"){ rechProtocoleChoisir(texte); return; }
  if(cle==="ligne.bout"){ if(RECH.zone&&RECH.zone.ligne)RECH.zone.ligne.bout=texte; return; }
  if(cle==="dir_max_dbi"||cle==="gain_min_dbi"){ if(vide)s[cle]=null; else if(Number.isFinite(v))s[cle]=v; return; }
  if(/^client\.(reseau\.place|usage\.ou|voisines\.quoi)$/.test(cle)){ const c=cle.split("."); s.client[c[1]][c[2]]=String(texte); return; }
  if(!Number.isFinite(v))return;
  if(cle==="f1"||cle==="f2"){
    s[cle]=v*1e6;
    // retoucher la bande, c'est quitter le protocole
    const p=RECH_PROTOCOLES.find(q=>q.id===s.protocole);
    if(!p||p.f1!==s.f1||p.f2!==s.f2)s.protocole="libre";
  }
  else if(cle==="essais"||cle==="finalistes")s[cle]=Math.round(v);
  else if(cle==="budget_min")s.budget_s=Math.round(v*60);
  else if(cle.startsWith("cms.")){ const c=cle.split("."); s[c[0]][c[1]]=v; }
  else if(cle.startsWith("client.")){ const c=cle.split("."); s.client[c[1]][c[2]]=v; }
  else if(cle.startsWith("ligne.")){
    if(RECH.zone)RECH.zone.ligne=Object.assign({x1:0, y1:0, x2:0, y2:0, bout:"auto"}, RECH.zone.ligne, {[cle.slice(6)]:v});
  }
  else if(cle.startsWith("zone.")){
    // les quatre champs en secours du tracé : la zone existe dès qu'on en remplit un
    const b=rechCarteBoite()||{x1:0, y1:0, x2:0, y2:0}, c=cle.slice(5);
    RECH.zone=Object.assign({h:0}, RECH.zone||b, {[c]:c==="h"?rechHaut(v):v});
  }
  else s[cle]=v;
}
function rechChampValeur(cle){
  const s=RECH.spec;
  const v=cle==="f1"||cle==="f2"?+(s[cle]/1e6).toFixed(4):cle==="budget_min"?+(s.budget_s/60).toFixed(2):
          cle.startsWith("cms.")?s[cle.split(".")[0]][cle.split(".")[1]]:
          cle.startsWith("client.")?s.client[cle.split(".")[1]][cle.split(".")[2]]:
          cle==="ligne.bout"?(RECH.zone&&RECH.zone.ligne&&RECH.zone.ligne.bout||"auto"):
          cle.startsWith("ligne.")?(RECH.zone&&RECH.zone.ligne?RECH.zone.ligne[cle.slice(6)]:null):
          cle.startsWith("zone.")?(RECH.zone?RECH.zone[cle.slice(5)]:null):s[cle];
  return v==null||(typeof v==="number"&&!Number.isFinite(v))?"":String(v);
}

function rechRendre(){
  const box=document.getElementById("recherche");
  if(!box||box.hidden)return;
  if(!box.querySelector("[data-rech-lancer]"))rechBatir(box);
  const s=RECH.spec, court=rechEnCours(), err=rechSpecErreurs(), b=rechCarteBoite();
  box.querySelectorAll("[data-rech]").forEach(c=>{
    // le champ en cours de saisie n'est pas réécrit sous les doigts
    if(c!==document.activeElement||court)c.value=rechChampValeur(c.dataset.rech);
    c.disabled=court||(!!(RECH.zone&&RECH.zone.pts)&&/^zone\.[xy]/.test(c.dataset.rech));     // la boîte d'un contour ne se saisit pas
  });
  box.querySelectorAll("[data-rech-techno]").forEach(c=>{ c.checked=s.technos.includes(c.dataset.rechTechno); c.disabled=court; });
  box.querySelectorAll("[data-rech-question]").forEach(function(q){
    const ig=!rechClient(s, q.dataset.rechQuestion), c=q.querySelector("[data-rech-ignore]");
    c.checked=ig; c.disabled=court;
    q.querySelectorAll("[data-rech]").forEach(i=>{ i.disabled=court||ig; });
  });
  // replié, le bloc dit quand même ce qui compte dans la recherche
  const actives=box.querySelectorAll("[data-rech-ignore]:not(:checked)").length;
  box.querySelector("[data-rech-actives]").textContent=actives?" — "+actives+(actives>1?" options actives":" option active"):"";
  const gp=rechGainPortee(s);
  box.querySelector("[data-rech-portee]").textContent=gp==null?"":"Gain réalisé mini qu'il faut : "+String(gp).replace(".", ",")+" dBi (Friis, espace libre, au centre de la bande) — reporté dans « Ce que l'antenne doit tenir ».";
  const st=box.querySelector("[data-rech-case]");
  st.checked=!!s.stricte; st.disabled=court;
  box.querySelector("[data-rech-cms]").hidden=!s.technos.includes("cms");
  // ce que le budget a laissé (42-recherche.js l'écrit dans RECH.etat.plan)
  box.querySelector("[data-rech-plan]").textContent=!court&&RECH_UI.plan&&RECH_UI.plan.cle===rechSignature()&&RECH_UI.plan.texte||RECH.etat&&RECH.etat.plan&&RECH.etat.plan.texte||"";
  box.querySelector("[data-rech-appr]").textContent=typeof apprEtat==="function"?apprEtat():"";
  box.querySelector("[data-rech-pct]").textContent=Number.isFinite(s.rendement_db)?"= "+rechPct(s.rendement_db).toFixed(0)+" %":"";
  box.querySelector("[data-rech-carte]").textContent=b?"carte : "+rechArr(b.x1)+" … "+rechArr(b.x2)+" × "+rechArr(b.y1)+" … "+rechArr(b.y2)+" mm":"pas de carte";
  const tr=box.querySelector("[data-rech-tracer]");
  const tl=RECH_UI.trace&&RECH_UI.trace.ligne, tp=RECH_UI.trace&&RECH_UI.trace.points, zl=RECH.zone&&RECH.zone.ligne;
  tr.textContent=RECH_UI.trace&&!tl&&!tp?"Renoncer au tracé":RECH.zone?"Redessiner la zone":"Dessiner la zone";
  tr.classList.toggle("on", !!RECH_UI.trace&&!tl&&!tp);
  tr.disabled=court;
  const trp=box.querySelector("[data-rech-tracer-points]"), zu=RECH.zone&&RECH.zone.pts?rechUtile(RECH.zone):null;
  trp.textContent=tp?"Renoncer au tracé":"Point par point";
  trp.classList.toggle("on", !!tp);
  trp.disabled=court;
  box.querySelector("[data-rech-contour]").textContent=tp?RECH_UI.msg:zu?"Contour de "+RECH.zone.pts.length+" points. L'antenne ira dans le plus grand rectangle qui y tient "+
    "contre un bord de la carte, en pointillé fin : "+rechArr(zu.x2-zu.x1)+" × "+rechArr(zu.y2-zu.y1)+" mm.":"";
  const trl=box.querySelector("[data-rech-tracer-ligne]");
  trl.textContent=tl?"Renoncer au tracé":zl?"Redessiner la zone de la ligne":"Dessiner la zone de la ligne";
  trl.classList.toggle("on", !!tl);
  trl.disabled=court||!RECH.zone;
  box.querySelector("[data-rech-oter-ligne]").disabled=court||!zl;
  box.querySelector("[data-rech-erreurs]").innerHTML=court?"":err.map(e=>"<li>"+rechEsc(e)+"</li>").join("");
  box.querySelector("[data-rech-avis]").innerHTML=court?"":rechSpecAvis().map(e=>"<li>"+rechEsc(e)+"</li>").join("");
  box.querySelector("[data-rech-msg]").textContent=tp?"":RECH_UI.msg;
  const dv=box.querySelector("[data-rech-devis]");
  dv.hidden=!RECH_UI.devis; dv.textContent=RECH_UI.devis;
  const enSalve=typeof APPR!=="undefined"&&!!(APPR.fabrique||APPR.test);
  box.querySelector("[data-rech-chiffrer]").disabled=court||enSalve||err.length>0;
  box.querySelector("[data-rech-lancer]").disabled=court||enSalve||err.length>0;
  box.querySelector("[data-rech-arreter]").disabled=!court&&!enSalve;
  box.querySelector("[data-rech-rapport]").disabled=box.querySelector("[data-rech-mesure]").disabled=!RECH.etat;
  if(typeof rechSuiviRendre==="function")rechSuiviRendre();
  rechZoneSuivre();
}

function rechOuvrir(){
  let box=document.getElementById("recherche");
  if(!box){
    box=document.createElement("div");
    box.id="recherche";
    document.body.appendChild(box);
  }
  box.hidden=false;
  rechZone3dSouris();
  rechRendre();
}

window.addEventListener("DOMContentLoaded", function(){
  rechLire();
  const b=document.getElementById("bRecherche");
  if(b)b.onclick=rechOuvrir;
});
