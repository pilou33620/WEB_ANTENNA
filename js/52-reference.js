"use strict";
/* =============================================================================
   Antenne openEMS — 52-reference.js
   LES ANTENNES DE RÉFÉRENCE : deux antennes publiées et mesurées, simulées par
   l'outil à leurs cotes exactes, pour comparer ce qu'il calcule à ce que le
   fabricant a mesuré. C'est le seul contrôle extérieur du calcul : la recherche
   et le modèle appris ne se comparent sinon qu'à leurs propres simulations.

   LA SOURCE : note d'application Cypress (Infineon) AN91445, « Antenna Design
   and RF Layout Guidelines », rév. *H. Cotes en mils (1 mil = 0,0254 mm),
   FR-4 εr 4,3, cuivre 35 µm, Bluetooth 2,40–2,48 GHz.
   - MIFA (figure 10, tableau 3) : piste de 20 mils, 7,2 × 11,1 mm. Son dernier
     brin se raccourcit avec l'épaisseur de la carte, pour résonner au même
     endroit : bout de 353, 165, 125 mils à 0,4 / 0,8 / 1,2 mm, et à 1,6 mm plus
     de bout, la dernière dent ramenée de 150 à 115 mils. Quatre cartes, une
     même résonance attendue. Bande à −10 dB : 230 MHz autour de 2,44 GHz.
   - IFA (figure 16) : bras de 748 × 65 mils à 160 mils du bord de masse,
     brins de 65 mils séparés de 20, carte de 1,6 mm. 220 MHz autour de 2,44 GHz.
   Les figures ne sont pas à l'échelle : seules les cotes écrites sont reprises.
   shortcut: ce que la note ne cote pas est choisi ici et dit en clair — la
   carte (30 mm de large, 30 mm de masse sous l'antenne, comme au milieu de sa
   figure 25), l'enfoncement de l'alimentation (40 mils) et le pas des vias de
   couture ; une masse plus grande abaisse la résonance (sa figure 25).

   Lancement : ?salve=reference (51-salve.js). Une simulation complète par cas,
   champ lointain compris (la note donne aussi le gain) ; rien n'est écrit au
   journal d'apprentissage. Le bilan reste dans REF.resultats et à l'écran.
   ============================================================================= */

const REF_MIL=0.0254;
const REF_BANDE=[2.40e9, 2.48e9];
const REF_MASSE_MM=30, REF_LARGEUR_MM=30, REF_MARGE_HAUT_MM=1;
/* Ce que la note a mesuré, et l'écart toléré : ±4 % sur la résonance (sa propre figure 25 montre
   100 à 200 MHz d'effet de la seule taille de masse), la bande à ±40 %, jugée À PART.
   SIMULÉ LE 20/12/2026 (openEMS, réglages de la phase complète, masse 30 × 30 mm) :
     MIFA 0,4 mm  2,269 GHz −7,0 %  bande 121 MHz  gain 1,6 dBi
     MIFA 0,8 mm  2,466 GHz +1,1 %  bande 188 MHz  gain 1,8 dBi   (figure 10, toutes les cotes écrites)
     MIFA 1,2 mm  2,347 GHz −3,8 %  bande 155 MHz  gain 1,5 dBi
     MIFA 1,6 mm  2,454 GHz +0,6 %  bande 179 MHz  gain 1,6 dBi
     IFA  1,6 mm  2,420 GHz −0,8 %  bande 123 MHz  gain 1,1 dBi   (figure 16, toutes les cotes écrites)
   REFAIT LE 25/12/2026, maille calée sur les bords : MIFA 2,159 / 2,355 / 2,326 / 2,436 GHz (−11,5, −3,5,
   −4,7, −0,2 %), IFA 2,408 (−1,3 %). Gains, cherchés tout autour : 1,5 / 1,7 / 1,5 / 1,6 et 1,4 dBi. Le +1,1 % du 0,8 mm n'était pas convergé (README).
   Relevé du 20/12 : la fréquence et le gain tiennent : les trois cas entièrement cotés à ±1,1 %, les gains à
   0,2 dB. L'écart ne suit pas l'épaisseur (−7, +1, −4, +1 %) : c'est le tableau 3, que la note
   dit « un guide plutôt qu'un chiffre exact », pas un biais du calcul. LA BANDE SORT 18 à 47 %
   PLUS ÉTROITE, MAIS LA NOTE SE CONTREDIT : ses cartes nues (MIFA, figure 25) n'ont que 30 à
   95 MHz de bande, contre 230 annoncés sur un support qu'elle ne dit pas (son rayonnement est relevé
   sur un module posé sur une carte Pioneer, p. 13). `verif_gabarits.py --fabricants` rejoue ces
   cartes nues ; les 230 et 220 MHz ne servent que d'ordre de grandeur. */
const REF_DOC={mifa:{f0:2.44e9, bp:230e6, gain:1.6}, ifa:{f0:2.44e9, bp:220e6, gain:1.1}};
const REF_TOL_F0=0.04, REF_TOL_BP=0.4;
const REF_CAS=[
  {id:"mifa-0,4", motif:"mifa", ep_mil:16, bout:353},
  {id:"mifa-0,8", motif:"mifa", ep_mil:31, bout:165},
  {id:"mifa-1,2", motif:"mifa", ep_mil:47, bout:125},
  {id:"mifa-1,6", motif:"mifa", ep_mil:62, dent:115},
  {id:"ifa-1,6",  motif:"ifa",  ep_mil:62}
];
const REF={resultats:[], maillage:[], enCours:null};

/* LE DESSIN, en mils, origine au bord gauche du premier brin et au bord de la masse du dessus.
   → {haut:[[x1,y1,x2,y2]…] cuivre de l'antenne, vias:[[x,y,d]], encoche:[x1,y1,x2,y2] dans la
   masse du dessus autour de l'alimentation, marche:[x1,y1,x2,y2]|null masse du dos qui avance
   sous le court-circuit, alim:{x, w}, largeur, hauteur} (l'encombrement de l'antenne). */
const REF_ENFONCE=40;          // mils : l'alimentation entre dans la masse, le port est au bout
function refDessin(cas){
  const E=REF_ENFONCE;
  if(cas.motif==="ifa"){
    const hBras=65, haut=160, w=65, ecart=20, xa=w+ecart;
    return {haut:[[0, haut-hBras, 748, haut], [0, -10, w, haut-hBras+1], [xa, -E, xa+w, haut-hBras+1]],
            vias:[[w/2, -20, 15]], encoche:[xa-12, -E-12, xa+w+12, 0], marche:null,
            alim:{x:xa+w/2, w:w}, largeur:748, hauteur:haut};
  }
  /* MIFA (figure 10) : le brin d'alimentation monte à 280 ; trois dents de 65 de large, pas de
     90, pendent du haut (y 260–280) jusqu'au bas (y 110–130) ; le court-circuit est un bras à
     30 mils de la masse, de 273 mils, qui finit sur un via vers la masse du dos. */
  const t=20, H=280, bas=110, R=[[0, -E, t, H]];
  for(let i=0; i<3; i++){
    const x=90*i;
    R.push([x, H-t, x+65, H]);                   // le haut d'une dent
    R.push([x+45, bas, x+65, H]);                // la descente
    R.push([x+45, bas, x+110, bas+t]);           // le bas
    if(i<2)R.push([x+90, bas, x+110, H]);        // la remontée vers la dent suivante
  }
  const dernier=cas.dent!=null?bas+cas.dent:H;   // la dernière remontée (brin de 270 à 290)
  R.push([270, bas, 290, dernier]);
  if(cas.bout)R.push([270, H-t, 270+cas.bout, H]);
  R.push([t, 30, t+273, 50]);                    // le court-circuit
  return {haut:R, vias:[[t+273-10, 40, 15]], encoche:[-12, -E-12, t+12, 0],
          marche:[60, 0, Math.max(290, 270+(cas.bout||0))+20, 60],
          alim:{x:t/2, w:t}, largeur:Math.max(290, 270+(cas.bout||0)), hauteur:H};
}

/* La carte et sa pose, en mm. L'antenne au coin haut gauche, la zone dégagée sur toute la largeur
   au-dessus de la masse. → {nom, L, W, ep, zone, xml, poser(carte)} */
function refCarte(cas){
  const d=refDessin(cas), k=REF_MIL, x0=cas.motif==="ifa"?2:50*k, yg=REF_MASSE_MM;
  const ep=+(cas.ep_mil*k).toFixed(3), L=REF_LARGEUR_MM, W=+(yg+d.hauteur*k+REF_MARGE_HAUT_MM).toFixed(3);
  const P=(x, y)=>[+(x0+x*k).toFixed(4), +(yg+y*k).toFixed(4)];
  const rect=(r)=>{ const a=P(r[0], r[1]), b=P(r[2], r[3]); return {x1:a[0], y1:a[1], x2:b[0], y2:b[1]}; };
  const zone={x1:0, y1:yg, x2:L, y2:W, h:0};
  /* la masse du dos découpée sur la zone, sauf la marche sous le court-circuit du MIFA */
  const trous=d.marche?[{x1:0, y1:yg, x2:rect(d.marche).x1, y2:W}, {x1:rect(d.marche).x1, y1:rect(d.marche).y2, x2:L, y2:W},
                        {x1:rect(d.marche).x2, y1:yg, x2:L, y2:rect(d.marche).y2}]:[zone];
  const nom="REFERENCE-"+cas.id.replace(",", "-").toUpperCase();
  const masse=[[0, 0], [L, 0], [L, yg], [0, yg]];
  return {nom:nom, L:L, W:W, ep:ep, zone:zone, trous:trous, dessin:d,
    xml:apprCarteXml(nom, L, W, ep, 4.3, masse, []),
    elements:function(uidHaut){
      const els=d.haut.map(r=>{ const q=rect(r); return gRect(uidHaut, "ANTENNE", q.x1, q.y1, q.x2, q.y2); });
      /* LA MASSE DU DESSUS, EN TROIS MORCEAUX AUTOUR DE L'ENCOCHE, sans découpe : une découpe ôte le
         cuivre de TOUTES les surfaces de sa couche (conDecoupesPour), l'alimentation comprise — le
         port ne touchait plus rien (mesuré : Z = 21 − 1 752j Ω). Les gabarits y échappent parce
         que leur alimentation est une piste, que les découpes ne touchent pas. */
      const e=rect(d.encoche);
      els.push(gRect(uidHaut, "GND", 0, 0, e.x1, yg), gRect(uidHaut, "GND", e.x2, 0, L, yg), gRect(uidHaut, "GND", e.x1, 0, e.x2, e.y1));
      d.vias.forEach(v=>{ const p=P(v[0], v[1]); els.push(gVia("ANTENNE", p[0], p[1], +(v[2]*k).toFixed(3))); });
      /* la couture des deux masses, tous les 3 mm le long du bord, hors de l'encoche */
      for(let x=1; x<L-0.5; x+=3)if(x<e.x1-0.6||x>e.x2+0.6)els.push(gVia("GND", x, +(yg-0.6).toFixed(3), 0.381));
      return els;
    },
    marche:d.marche?rect(d.marche):null,
    /* LE PORT EST UN FIL VERTICAL, recalé sur la ligne de maille la plus proche : posé au bord du
       bout de la piste, il tombait dans le vide de l'encoche et ne touchait rien (mesuré :
       Z = 24 − 1 184j Ω, S11 à 0 dB). Il est posé à une demi-largeur de piste à l'intérieur — là
       où l'arrondi de bout des pistes des gabarits le met. */
    port:{x:P(d.alim.x, 0)[0], y:+(yg-(REF_ENFONCE-d.alim.w/2)*k).toFixed(4), w:+(d.alim.w*k).toFixed(4), l:+Math.min(REF_ENFONCE*k, 0.6).toFixed(4)},
    ligne:{d:+((REF_ENFONCE-d.alim.w/2)*k).toFixed(4), w:+(d.alim.w*k).toFixed(4)}};
}

/* La bande à −10 dB qui contient le creux le plus profond, bords interpolés. → [f1, f2] | null */
function refBande(f, s){
  if(!f||!s||!f.length)return null;
  let i0=0;
  s.forEach((v, i)=>{ if(v<s[i0])i0=i; });
  if(!(s[i0]<-10))return null;
  const x=(i, j)=>f[i]+(f[j]-f[i])*(-10-s[i])/(s[j]-s[i]);
  let a=i0, b=i0;
  while(a>0&&s[a-1]<-10)a--;
  while(b<s.length-1&&s[b+1]<-10)b++;
  return [a>0?x(a-1, a):f[0], b<s.length-1?x(b, b+1):f[s.length-1]];
}

/* Le verdict d'un cas, de ce que l'outil a calculé (`r` : ANT.resultat). */
function refJuger(cas, r){
  const doc=REF_DOC[cas.motif], bp=r?refBande(r.f, r.s11_db):null;
  let fmin=null;
  if(r&&r.f&&r.f.length){ let i0=0; r.s11_db.forEach((v, i)=>{ if(v<r.s11_db[i0])i0=i; }); fmin=r.f[i0]; }
  const nf=(r&&r.nf2ff)||{};
  const o={id:cas.id, motif:cas.motif, ep_mm:+(cas.ep_mil*REF_MIL).toFixed(2), f0:fmin, s11_min_db:r?r.s11_min_db:null,
           bp:bp?bp[1]-bp[0]:null, bp_f1:bp?bp[0]:null, bp_f2:bp?bp[1]:null,
           gain_dbi:nf.gain_dbi!=null?nf.gain_dbi:null, rendement:nf.rendement!=null?nf.rendement:null,
           doc:doc};
  o.ecart_f0=o.f0?o.f0/doc.f0-1:null;
  o.ecart_bp=o.bp?o.bp/doc.bp-1:null;
  o.ok=o.ecart_f0!=null&&Math.abs(o.ecart_f0)<=REF_TOL_F0;
  o.bande_ok=o.ecart_bp!=null&&Math.abs(o.ecart_bp)<=REF_TOL_BP;
  return o;
}

function refTexte(o){
  const pc=v=>v==null?"—":(v>=0?"+":"")+(100*v).toFixed(1).replace(".", ",")+" %";
  const ghz=v=>v==null?"—":(v/1e9).toFixed(3).replace(".", ",")+" GHz";
  return o.id+" : résonance "+ghz(o.f0)+" ("+pc(o.ecart_f0)+"), bande "+(o.bp?Math.round(o.bp/1e6)+" MHz":"—")+
         " ("+pc(o.ecart_bp)+"), S11 min "+(o.s11_min_db!=null?o.s11_min_db.toFixed(1):"—")+" dB"+
         (o.gain_dbi!=null?", gain "+o.gain_dbi.toFixed(1)+" dBi (note : "+o.doc.gain+")":"")+(o.ok?" — résonance CONFORME à la note":" — résonance HORS tolérance")+(o.bp&&!o.bande_ok?", bande hors tolérance (la note ne dit pas sur quel support elle a mesuré la sienne)":"")+(o.alerte?" ["+o.alerte+"]":"");
}

/* Pose la carte de référence `cr` (refCarte) en conception, prête à simuler en phase complète. */
function refPoser(cr, carte){
  rechPoserBase(carte, RECH.spec, cr.trous);
  const cu=conCuivres(), haut=cu[0].e.uid, bas=cu[1].e.uid;
  cr.elements(haut).forEach(el=>{ if(el.type==="via")el.cu=haut; CON.elements.push(conArrondir(el)); });
  if(cr.marche)CON.elements.push(conArrondir(gRect(bas, "GND", cr.marche.x1, cr.marche.y1, cr.marche.x2, cr.marche.y2)));
  conPoser(cr.port, cr.ligne, null, []);
  ANT.ports.forEach(p=>{ p.msl=false; });
  conAppliquer(true);
  rechReglages("complet");
}

/* Un cas posé et simulé (phase complète) ; `facteur` : la maille, 1 à défaut. → la fiche de rechCalcul. */
async function refSimuler(c, facteur){
  const cr=refCarte(c);
  await charger(new File([cr.xml], cr.nom+".xml", {type:"text/xml"}));
  RECH.zone=Object.assign({}, cr.zone); RECH.carte=null;
  RECH.etat={phase:"reference", essais:[], finalistes:[]};        // ce que le suivi de la recherche sait afficher
  Object.assign(RECH.spec, {f1:REF_BANDE[0], f2:REF_BANDE[1], s11_db:-10});
  const carte=rechCarte();
  const fiche=await rechCalcul(async function(){
    refPoser(cr, carte);
    if(facteur&&facteur!==1){ ANT.maillage.facteur=facteur; ANT.nf2ff.actif=false; }
    else if(facteur)ANT.nf2ff.actif=false;                         // l'étude de maillage ne lit que le S11
  }, "complet", false, null);
  delete ANT.maillage.facteur;
  /* le dossier de calcul (champ lointain compris, des centaines de Mo) n'a plus d'usage */
  if(ANT.tache&&ANT.tache.id&&typeof oePost==="function")oePost(OE_ROUTE+"/effacer?id="+encodeURIComponent(ANT.tache.id), {}).catch(()=>{});
  return fiche;
}
function refDire(texte, message){
  if(typeof RECH_UI!=="undefined"){ RECH_UI.msg=message; if(typeof rechRendre==="function")rechRendre(); }
  if(typeof console!=="undefined")console.log("[reference] "+texte);
}
/* Le tour de garde des deux salves : rien ne tourne déjà, le projet ouvert est fermé, l'état rendu à la fin. */
async function refTour(ids, faire){
  if(REF.enCours||(typeof RECH_C!=="undefined"&&RECH_C.enCours))return false;
  RECH_C.stop=false;
  try{ if(typeof prjFermer==="function")await prjFermer(); }catch(_){}
  try{
    for(const c of REF_CAS.filter(c=>!ids||!ids.length||ids.indexOf(c.id)>=0)){
      if(RECH_C.stop)break;
      REF.enCours=c.id;
      await faire(c);
    }
  }finally{
    REF.enCours=null;
    RECH.etat=null;
    if(typeof rechEtatGarder==="function")rechEtatGarder();
  }
  return true;
}

/* LA SALVE DE RÉFÉRENCE : chaque cas posé, simulé (phase complète), jugé, son dossier de calcul
   effacé. `ids` : une partie des cas (tous sinon). → REF.resultats */
async function refSalve(ids){
  if(!REF.enCours)REF.resultats=[];
  return await refTour(ids, async function(c){
    const fiche=await refSimuler(c), o=refJuger(c, fiche&&fiche.resultat||null);
    if(fiche&&fiche.erreur)o.erreur=fiche.erreur;
    if(fiche&&fiche.resume&&fiche.resume.alerte)o.alerte=fiche.resume.alerte;      // port ouvert, court-circuit…
    REF.resultats.push(o);
    try{ localStorage.setItem("antenne.reference", JSON.stringify(REF.resultats)); }catch(_){}
    refDire(refTexte(o)+(o.erreur?" ("+o.erreur+")":""), "Référence AN91445 — "+REF.resultats.map(refTexte).join(" ; "));
  })?REF.resultats:null;
}

/* =============================================================================
   LA MAILLE EST-ELLE ASSEZ FINE ? — trois maillages et l'extrapolation de Richardson
   =============================================================================
   Le même cas, simulé à trois mailles : 1,5 fois la nôtre, la nôtre, 0,75 fois. Toute la grille
   suit le facteur (`maillage.facteur` du modèle : air, diélectrique, pistes, cellules sous une
   piste). Si l'erreur décroît comme une puissance p de la maille, v(h) = v0 + C·h^p, les trois
   valeurs donnent p, C et v0 : ce que rendrait une maille infiniment fine, donc l'erreur que
   porte la maille d'usine — sans payer cette maille-là. Méthode ASME (Celik, 2008), avec sa
   marge d'incertitude (GCI, facteur 1,25). Quand les trois valeurs ne se rangent pas (elles
   oscillent, ou p sort de 0,5 – 4), aucune extrapolation n'est donnée : seulement l'étendue.
   SIMULÉ LE 21/12/2026, mailles × 1,5 / × 1 / × 0,75 :
     IFA  1,6 mm  2,494 / 2,420 / 2,394 GHz : ordre 2,0, 2,362 GHz à maille infiniment fine — la nôtre
                  lit 2,4 % trop haut (incertitude 1,7 %) ; bande 142 / 123 / 125 MHz
     MIFA 0,8 mm  2,485 / 2,466 / 2,440 GHz : pas encore convergé, pas d'extrapolation, 1,8 % entre
                  les trois ; bande 188 / 188 / 173 MHz
   DEUX CONCLUSIONS : la fréquence simulée est trop haute de l'ordre de 2 % ; et affiner n'élargit pas
   la bande — la maille n'explique pas l'écart à la note Cypress. La maille d'usine n'est pas changée :
   × 0,75 demande 1,4 fois plus de cellules et plus de pas de temps.
   Lancement : ?salve=maillage&cas=mifa-0,8 (un cas : un quart d'heure à une demi-heure). */
const REF_MAILLES=[1.5, 1, 0.75];

/* `h` : trois mailles ; `v` : les valeurs. → {p, v0, erreur (de la maille 1, relative), gci, etendue} */
function refRichardson(h, v){
  const o=[0, 1, 2].sort((a, b)=>h[a]-h[b]), [h1, h2, h3]=o.map(i=>h[i]), [v1, v2, v3]=o.map(i=>v[i]);
  const r={p:null, v0:null, erreur:null, gci:null, etendue:(Math.max(v1, v2, v3)-Math.min(v1, v2, v3))/Math.abs(v1)};
  const e21=v2-v1, e32=v3-v2, r21=h2/h1, r32=h3/h2;
  if(![v1, v2, v3].every(isFinite))return Object.assign(r, {etendue:null, raison:"une des trois simulations n'a pas donné cette valeur"});
  if(Math.abs(e21)<1e-12*Math.abs(v1)||Math.abs(e32)<1e-12*Math.abs(v1))return Object.assign(r, {raison:"deux mailles donnent la même valeur"});
  if(e32/e21<0)return Object.assign(r, {raison:"la valeur oscille d'une maille à l'autre"});
  let p=2;
  for(let i=0; i<200; i++){
    const n=Math.abs(Math.log(Math.abs(e32/e21))+Math.log((Math.pow(r21, p)-1)/(Math.pow(r32, p)-1)))/Math.log(r21);
    if(!isFinite(n)||!(n>0)){ p=NaN; break; }
    if(Math.abs(n-p)<1e-9){ p=n; break; }
    p=0.5*(p+n);
  }
  /* LA LOI TROUVÉE DOIT REPASSER PAR LA TROISIÈME MAILLE. La formule d'usage prend une valeur absolue
     qui rend un ordre même quand l'écart GRANDIT en affinant : le MIFA de 0,8 mm (2,485, 2,466 puis
     2,440 GHz) donnait « ordre 3,2 », loi qui annonce 2,58 GHz à la maille grossière. */
  const k=Math.pow(r21, p)-1, usine=v[h.indexOf(1)], v3loi=v1-e21/k+e21/k*Math.pow(h3/h1, p);
  if(!(p>=0.5&&p<=4)||!(Math.abs(v3loi-v3)<0.01*Math.abs(e32)))return Object.assign(r, {raison:"l'écart d'une maille à l'autre ne diminue pas comme une puissance de la maille"});
  r.p=p; r.v0=v1-e21/k;
  r.gci=1.25*Math.abs(e21/v1)/k;
  if(usine!=null)r.erreur=usine/r.v0-1;
  return r;
}
/* Le creux du S11 entre deux points de la grille (parabole sur trois points, en dB) : la grille
   des fréquences, 2 MHz, est plus grossière que ce qu'on cherche à voir. */
function refCreux(f, s){
  let i=0;
  s.forEach((v, k)=>{ if(v<s[i])i=k; });
  if(i===0||i===s.length-1)return {f:f[i], db:s[i]};
  const a=s[i-1], b=s[i], c=s[i+1], d=(a-c)/(2*(a-2*b+c));
  return {f:f[i]+d*(f[i+1]-f[i]), db:b-(a-c)*d/4};
}
/* → REF.maillage : [{id, passes:[{facteur, f0, bp, s11_min_db, cellules, duree_s, note}], f0, bp}] */
async function refMaillage(ids){
  if(!REF.enCours)REF.maillage=[];
  return await refTour(ids&&ids.length?ids:["mifa-0,8"], async function(c){
    const o={id:c.id, passes:[]};
    REF.maillage.push(o);
    for(const k of REF_MAILLES){
      if(RECH_C.stop)return;
      const fiche=await refSimuler(c, k), r=fiche&&fiche.resultat, b=r&&refBande(r.f, r.s11_db), m=r&&refCreux(r.f, r.s11_db), q=fiche&&fiche.resume||{}, d=q.diag||{};
      o.passes.push({facteur:k, f0:m?m.f:NaN, bp:b?b[1]-b[0]:NaN, s11_min_db:m?m.db:null, cellules:d.cellules||null, duree_s:d.duree_s||null,
                     note:[q.controle, q.alerte, q.repris, fiche&&fiche.erreur].filter(Boolean).join(" ; ")});
      const pc=o.passes[o.passes.length-1];
      refDire(c.id+" maille × "+k+" : "+(pc.f0/1e9).toFixed(4)+" GHz, bande "+(pc.bp/1e6).toFixed(1)+" MHz, "+pc.cellules+" cellules, "+Math.round(pc.duree_s||0)+" s"+(pc.note?" ["+pc.note+"]":""),
              "Étude de maillage "+c.id+" — "+o.passes.length+" maille(s) sur "+REF_MAILLES.length);
    }
    ["f0", "bp"].forEach(q=>{ o[q]=refRichardson(REF_MAILLES, o.passes.map(x=>x[q])); });
    try{ localStorage.setItem("antenne.maillage", JSON.stringify(REF.maillage)); }catch(_){}
    refDire(refMaillageTexte(o), REF.maillage.map(refMaillageTexte).join(" ; "));
  })?REF.maillage:null;
}
function refMaillageTexte(o){
  const pc=v=>(v>=0?"+":"−")+(100*Math.abs(v)).toFixed(1).replace(".", ",")+" %";
  const un=(nom, r, u, k)=>nom+(r.v0!=null?" : "+(r.v0/k).toFixed(u==="GHz"?3:0).replace(".", ",")+" "+u+" à maille infiniment fine (ordre "+r.p.toFixed(1).replace(".", ",")+"), la nôtre s'en écarte de "+pc(r.erreur):
    " : pas d'extrapolation, "+r.raison+(r.etendue!=null?" ; "+pc(r.etendue).slice(1)+" entre les trois mailles":""));
  return "Étude de maillage "+o.id+" — "+un("résonance", o.f0, "GHz", 1e9)+" ; "+un("bande", o.bp, "MHz", 1e6);
}
