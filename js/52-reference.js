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
   La fréquence et le gain tiennent : les trois cas entièrement cotés à ±1,1 %, les gains à
   0,2 dB. L'écart ne suit pas l'épaisseur (−7, +1, −4, +1 %) : c'est le tableau 3, que la note
   dit « un guide plutôt qu'un chiffre exact », pas un biais du calcul. LA BANDE SORT 18 à 47 %
   PLUS ÉTROITE, partout : la note ne dit ni la taille de sa carte ni son banc de mesure (un câble
   de mesure élargit la bande d'une petite antenne) ; aucun réglage du simulateur n'est retouché
   pour la rattraper sans savoir lequel en est cause. */
const REF_DOC={mifa:{f0:2.44e9, bp:230e6, gain:1.6}, ifa:{f0:2.44e9, bp:220e6, gain:1.1}};
const REF_TOL_F0=0.04, REF_TOL_BP=0.4;
const REF_CAS=[
  {id:"mifa-0,4", motif:"mifa", ep_mil:16, bout:353},
  {id:"mifa-0,8", motif:"mifa", ep_mil:31, bout:165},
  {id:"mifa-1,2", motif:"mifa", ep_mil:47, bout:125},
  {id:"mifa-1,6", motif:"mifa", ep_mil:62, dent:115},
  {id:"ifa-1,6",  motif:"ifa",  ep_mil:62}
];
const REF={resultats:[], enCours:null};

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
         (o.gain_dbi!=null?", gain "+o.gain_dbi.toFixed(1)+" dBi (note : "+o.doc.gain+")":"")+(o.ok?" — résonance CONFORME à la note":" — résonance HORS tolérance")+(o.bp&&!o.bande_ok?", bande hors tolérance":"")+(o.alerte?" ["+o.alerte+"]":"");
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

/* LA SALVE DE RÉFÉRENCE : chaque cas posé, simulé (phase complète), jugé, son dossier de calcul
   effacé. `ids` : une partie des cas (tous sinon). → REF.resultats */
async function refSalve(ids){
  if(REF.enCours||(typeof RECH_C!=="undefined"&&RECH_C.enCours))return null;
  const cas=REF_CAS.filter(c=>!ids||!ids.length||ids.indexOf(c.id)>=0);
  REF.resultats=[];
  RECH_C.stop=false;
  try{ if(typeof prjFermer==="function")await prjFermer(); }catch(_){}
  for(const c of cas){
    if(RECH_C.stop)break;
    REF.enCours=c.id;
    const cr=refCarte(c);
    await charger(new File([cr.xml], cr.nom+".xml", {type:"text/xml"}));
    RECH.zone=Object.assign({}, cr.zone); RECH.carte=null;
    RECH.etat={phase:"reference", essais:[], finalistes:[]};        // ce que le suivi de la recherche sait afficher
    Object.assign(RECH.spec, {f1:REF_BANDE[0], f2:REF_BANDE[1], s11_db:-10});
    const carte=rechCarte();
    const poser=async function(){ refPoser(cr, carte); };
    const fiche=await rechCalcul(poser, "complet", false, null);

    /* le dossier de calcul (champ lointain compris, des centaines de Mo) n'a plus d'usage */
    if(ANT.tache&&ANT.tache.id&&typeof oePost==="function")oePost(OE_ROUTE+"/effacer?id="+encodeURIComponent(ANT.tache.id), {}).catch(()=>{});
    const o=refJuger(c, fiche&&fiche.resultat||null);
    if(fiche&&fiche.erreur)o.erreur=fiche.erreur;
    if(fiche&&fiche.resume&&fiche.resume.alerte)o.alerte=fiche.resume.alerte;      // port ouvert, court-circuit…
    REF.resultats.push(o);
    try{ localStorage.setItem("antenne.reference", JSON.stringify(REF.resultats)); }catch(_){}
    if(typeof RECH_UI!=="undefined"){ RECH_UI.msg="Référence AN91445 — "+REF.resultats.map(refTexte).join(" ; "); if(typeof rechRendre==="function")rechRendre(); }
    if(typeof console!=="undefined")console.log("[reference] "+refTexte(o)+(o.erreur?" ("+o.erreur+")":""));
  }
  REF.enCours=null;
  RECH.etat=null;
  if(typeof rechEtatGarder==="function")rechEtatGarder();
  return REF.resultats;
}
