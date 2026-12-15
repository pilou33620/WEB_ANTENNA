"use strict";
/* =============================================================================
   Antenne openEMS — 42-recherche.js
   La recherche automatique d'antenne : l'enchaînement. Le cahier des charges et
   la zone viennent de 40-cahier.js (RECH), les candidats et leur pose de
   41-candidats.js, le rapport de 43-rapport-recherche.js.

   LE DÉROULÉ, jumeau de la campagne (39-campagne.js) :
     1. « rapide »  : chaque candidat est posé, simulé en réglages rapides
                      (rechReglages), noté sur son S11 seul (rechNote) ;
     2. « accord »  : les `spec.finalistes` mieux notés sont réaccordés une fois
                      (rechAccorder : cote de résonance × f0 mesurée / f cible) ;
     3. « complet » : chaque finaliste est resimulé aux réglages d'usine, champ
                      lointain compris, et jugé sur tout le cahier des charges ;
     4. « fini »    : le meilleur (conforme d'abord, puis la note) est reposé à
                      l'écran avec son résultat : les onglets de résultats le
                      montrent comme une simulation faite au clic.

   CE FICHIER N'INVENTE AUCUN GESTE : la simulation part par oeLancer et se suit
   par oeSuivre (12-api-openems.js), comme au bouton « Lancer ».

   CE QUI SURVIT À UN RECHARGEMENT : RECH.etat (phase, essai k, tâche en cours,
   notes déjà faites) et la carte équivalente, dans le stockage du navigateur.
   Le calcul tourne dans son propre processus : rouvrir la page le reprend au
   suivi. Une étape refusée ou échouée est notée et la recherche continue.
   ============================================================================= */

const RECH_CLE_ETAT="antenne.recherche.etat";

/* LA NOTE D'UN ESSAI SANS RÉSULTAT (erreur, refus, pas de résonance lue). Ce
   serait −Infinity, mais JSON ne le garde pas (il écrit null) et l'état est
   relu après un rechargement : −1e9, qu'aucune note réelle n'approche. */
const RECH_NOTE_NULLE=-1e9;

/* Les réglages de la phase rapide. Le maillage « grossier » est un pas SAISI :
   λ/12 à la fréquence haute de la bande simulée, au lieu du λ/20 du mailleur.
   Le serveur prend un pas saisi tel quel (modele/src/modele/mod.rs : « une
   valeur saisie reste une valeur saisie ») et continue d'affiner EN TRAVERS
   des pistes étroites (_mailler) : il commente, il ne refuse pas. */
const RECH_RAPIDE={energie:-25, cellules_par_lambda:12};
/* Ce qu'un dB de marge pèse dans la note complète, critère par critère. */
const RECH_ECHELLE={s11:10, rendement:3, directivite:3, gain:3};
/* Phase rapide : dB de note perdus par unité d'écart relatif |f0−fc|/fc
   (1 % de désaccord coûte 1 dB de marge). */
const RECH_POIDS_F0=100;
const RECH_BUDGET_S=900;         // les 15 minutes que vise l'utilisateur

/* L'état de CE fichier, qui ne se garde pas : la boucle tourne-t-elle.
   rechEnCours() (40-cahier.js) lit la PHASE : la boucle ne sort donc jamais
   en laissant une phase active — elle la range en « arrete » + `reprise`. */
const RECH_C={enCours:false, stop:false, zoneCle:null, nous:null};
const RECH_ACTIVES=["rapide", "accord", "complet"];

/* ==========================================================================
   Les réglages de chaque phase
   ========================================================================== */
function rechReglages(phase){
  ANT.arret.nmax=0;                               // le garde-fou reste au modèle
  if(phase==="rapide"){
    ANT.arret.energie=RECH_RAPIDE.energie;
    ANT.nf2ff.actif=false;
    const er=Math.max.apply(null, [1].concat((typeof CON!=="undefined"&&CON.pile||[])
                                               .map(c=>+c.er).filter(x=>x>0)));
    const lam=299792458/ANT.bande.f2*1000/RECH_RAPIDE.cellules_par_lambda;      // mm
    const k=typeof antKmm==="function"?antKmm():1;                 // le document est dans l'unité affichée
    ANT.maillage.res_air=+(lam/k).toFixed(4);
    ANT.maillage.res_die=+(lam/Math.sqrt(er)/k).toFixed(4);
  }else{
    ANT.arret.energie=-40;
    ANT.nf2ff.actif=true;
    ANT.maillage.res_air=0; ANT.maillage.res_die=0;                // zéro : au mailleur
  }
}

/* ==========================================================================
   La note
   ========================================================================== */
/* Le PIRE S11 (le plus haut, en dB) dans [f1,f2], bords interpolés : la bande
   tombe rarement sur deux points de la courbe. null si la courbe manque ou ne
   couvre pas la bande. */
function rechPireS11(r, f1, f2){
  const f=r&&r.f, s=r&&r.s11_db;
  if(!Array.isArray(f)||!Array.isArray(s)||f.length<2||!(f[0]<=f1)||!(f[f.length-1]>=f2))return null;
  const en=x=>{
    let i=1;
    while(i<f.length-1&&f[i]<x)i++;
    const t=(x-f[i-1])/((f[i]-f[i-1])||1);
    return s[i-1]+(s[i]-s[i-1])*t;
  };
  let pire=Math.max(en(f1), en(f2));
  for(let i=0;i<f.length;i++)if(f[i]>f1&&f[i]<f2&&s[i]>pire)pire=s[i];
  return isFinite(pire)?pire:null;
}

function rechResume(r, spec){
  const nf=(r&&r.nf2ff)||{}, n=v=>(typeof v==="number"&&isFinite(v))?v:null;
  return {f0:n(r&&r.f0), s11_min_db:n(r&&r.s11_min_db),
          s11_pire_db:r?rechPireS11(r, spec.f1, spec.f2):null,
          bp_f1:n(r&&r.bp_f1), bp_f2:n(r&&r.bp_f2),
          rendement:n(nf.rendement), dmax_dbi:n(nf.dmax_dbi),
          gain_dbi:n(nf.gain_dbi), gain_realise_dbi:n(nf.gain_realise_dbi)};
}

/* → {note, conforme, ecarts}. Plus grande = meilleure.
   RAPIDE  : note = (spec.s11_db − pire S11) − 100·|f0−fc|/fc, en dB ; seul le
             S11 est mesuré, `conforme` ne dit que lui.
   COMPLET : pour chaque critère RENSEIGNÉ, marge normalisée m = marge en dB /
             RECH_ECHELLE ; un critère demandé mais non mesuré vaut m = −1.
             conforme ⇔ tous les m ≥ 0. note = Σ m si conforme (≥ 0), sinon
             Σ min(m, 0) (< 0) : un conforme bat toujours un non conforme, et
             une marge en trop ne rachète pas un critère manqué. */
function rechNote(resultat, spec, phase){
  const q=rechResume(resultat, spec), complet=phase==="complet";
  const rend=q.rendement>0?10*Math.log10(q.rendement):null;
  // sens +1 : l'obtenu doit être ≥ au voulu ; −1 : ≤
  const lignes=[["s11", "S11 sur la bande, pire point (dB)", spec.s11_db, q.s11_pire_db, -1, true],
                ["rendement", "Efficacité (dB)", spec.rendement_db, rend, 1, complet],
                ["directivite", "Directivité maximale (dBi)", spec.dir_max_dbi, q.dmax_dbi, -1, complet],
                ["gain", "Gain réalisé (dBi)", spec.gain_min_dbi, q.gain_realise_dbi, 1, complet]];
  let conforme=true, somme=0, deficit=0;
  const ecarts=lignes.map(function(l){
    const voulu=l[2]==null?null:+l[2], obtenu=l[5]?l[3]:null;
    // `critere` est le libellé que le rapport affiche ; `id` est la clé
    const e={critere:l[1], id:l[0], voulu:voulu, obtenu:obtenu, ok:null, marge_db:null};
    if(voulu==null||!l[5])return e;                    // sans limite, ou pas jugé dans cette phase
    let m=-1;                                          // demandé mais non mesuré
    if(obtenu!=null){
      e.marge_db=l[4]*(obtenu-voulu);
      e.ok=e.marge_db>=0;
      m=e.marge_db/RECH_ECHELLE[l[0]];
    }
    if(!(m>=0))conforme=false;
    somme+=m; deficit+=Math.min(m, 0);
    return e;
  });
  if(q.f0==null||q.s11_pire_db==null)return {note:RECH_NOTE_NULLE, conforme:false, ecarts:ecarts};
  if(!complet){
    const fc=(spec.f1+spec.f2)/2;
    return {note:ecarts[0].marge_db-RECH_POIDS_F0*Math.abs(q.f0-fc)/fc, conforme:conforme, ecarts:ecarts};
  }
  return {note:conforme?somme:deficit, conforme:conforme, ecarts:ecarts};
}

/* Les rangs d'une liste de fiches {note, conforme, erreur} (ou null), du
   meilleur au moins bon ; les essais en erreur ou pas encore faits n'y sont pas. */
function rechClasser(fiches, parConformite){
  return fiches.map((x, i)=>i).filter(i=>fiches[i]&&!fiches[i].erreur&&fiches[i].note>RECH_NOTE_NULLE)
    .sort((a, b)=>(parConformite?(fiches[b].conforme?1:0)-(fiches[a].conforme?1:0):0)||
                  fiches[b].note-fiches[a].note||a-b);
}

/* ==========================================================================
   Ce qui se garde
   ========================================================================== */
/* La carte équivalente voyage AVEC l'état (champ `carte` du texte gardé) : la
   reprise après rechargement en a besoin pour poser les essais suivants. */
function rechEtatGarder(){
  const ecrire=function(sansLourd){
    const e=Object.assign({}, RECH.etat, {carte:RECH.carte});
    if(sansLourd)e.finalistes=(e.finalistes||[]).map(x=>Object.assign({}, x, {complet:x.complet&&
      Object.assign({}, x.complet, {resultat:undefined, dessin:undefined})}));
    if(sansLourd&&e.fiche)e.fiche=null;
    localStorage.setItem(RECH_CLE_ETAT, JSON.stringify(e));
  };
  // le stockage déborde : les notes d'abord, les courbes restent en mémoire
  try{ ecrire(false); }catch(_){ try{ ecrire(true); }catch(_2){} }
}
function rechEtatLire(){
  try{
    const e=JSON.parse(localStorage.getItem(RECH_CLE_ETAT)||"null");
    if(!e||!Array.isArray(e.essais))return null;
    if(e.carte)RECH.carte=e.carte;
    delete e.carte;
    return e;
  }catch(_){ return null; }
}

/* ==========================================================================
   La carte, la confirmation
   ========================================================================== */
/* Ce qui fait qu'une recherche arrêtée est encore LA MÊME : le cahier des charges et la zone. */
function rechSignature(){ return JSON.stringify([RECH.zone, RECH.spec]); }
function rechZoneCle(){ return JSON.stringify([RECH.zone, typeof V!=="undefined"&&V?V.fichier||"":""]); }

/* La carte équivalente. Reprise telle quelle si l'écran montre déjà l'un de
   nos essais et que la zone n'a pas bougé : la recapturer là lirait la zone
   dans le mauvais repère (celui de la carte du client, qui n'est plus à l'écran). */
function rechCarte(){
  if(RECH.carte&&CON.actif&&RECH_C.zoneCle===rechZoneCle())return RECH.carte;
  RECH.carte=rechCarteCapturer();
  RECH_C.zoneCle=rechZoneCle();
  return RECH.carte;
}

/* L'écran porte-t-il autre chose que l'un de nos essais ? */
function rechEcranAPerdre(){
  if(CON.actif&&RECH_C.nous!=null&&RECH_C.nous===conEtatDessin())return false;
  return !!(CON.elements.length||(!CON.actif&&typeof V!=="undefined"&&V&&V.modele));
}
function rechConfirmer(quoi){
  return !rechEcranAPerdre()||window.confirm(quoi+" remplace le dessin en cours (une carte importée "+
    "est remplacée par sa carte équivalente : rectangle, empilage, masse pleine hors de la zone). Continuer ?");
}

function rechPoserEssai(cand, phase){
  rechPoser(RECH.carte, cand, RECH.spec);
  rechReglages(phase);
  RECH_C.nous=conEtatDessin();
}

/* ==========================================================================
   Le devis
   ========================================================================== */
/* Le premier candidat de chaque techno est posé et chiffré par le serveur
   (oePreparer().estimation.duree_s), en rapide puis en complet ; le reste est
   une règle de trois. C'est une ESTIMATION, et le texte le dit. */
async function rechChiffrer(){
  const rien=t=>({rapide_s:0, complet_s:0, total_s:0, texte:t});
  if(RECH_C.enCours)return rien("Une recherche est en cours.");
  const err=typeof rechSpecErreurs==="function"?rechSpecErreurs():[];
  if(err.length)return rien("Cahier des charges incomplet : "+err.join(" ; "));
  if(!rechConfirmer("Le chiffrage pose des candidats : il"))return rien("Chiffrage annulé.");
  const spec=RECH.spec, lignes=[];
  let cands;
  try{ cands=rechCandidats(rechCarte(), spec); }
  catch(e){ return rien("REFUSÉ — "+String(e.message||e).split("\n")[0]); }
  let rapide=0, nRapide=0, sommeC=0, nC=0;
  for(const techno of [...new Set(cands.map(c=>c.techno))]){
    const groupe=cands.filter(c=>c.techno===techno);
    try{
      rechPoserEssai(groupe[0], "rapide");
      const r=(await oePreparer()).estimation.duree_s;
      rechReglages("complet");
      const c=(await oePreparer()).estimation.duree_s;
      if(!(r>0)||!(c>0))throw new Error("le serveur n'a pas rendu de durée");
      rapide+=r*groupe.length; nRapide+=groupe.length; sommeC+=c; nC++;
      lignes.push(techno+" ("+groupe.length+" essai(s)) : ≈ "+rechDuree(r)+" l'essai rapide, ≈ "+
                  rechDuree(c)+" la simulation complète");
    }catch(e){ lignes.push(techno+" : REFUSÉ — "+String(e.message||e).split("\n")[0]); }
  }
  if(!nC)return rien(lignes.concat("Aucune technologie n'a pu être chiffrée.").join("\n"));
  const moyR=rapide/nRapide, moyC=sommeC/nC;
  const nFin=Math.min(spec.finalistes, cands.length);
  const d={rapide_s:moyR*cands.length, complet_s:moyC*nFin};
  d.total_s=d.rapide_s+d.complet_s;
  lignes.push(cands.length+" essais rapides : ≈ "+rechDuree(d.rapide_s),
              nFin+" finaliste(s) en complet : ≈ "+rechDuree(d.complet_s),
              "En tout : ≈ "+rechDuree(d.total_s)+" — une estimation, extrapolée du premier candidat "+
              "de chaque technologie au débit supposé du poste.");
  if(d.total_s>RECH_BUDGET_S){
    const n=Math.floor((RECH_BUDGET_S-d.complet_s)/moyR);
    lignes.push("ATTENTION : plus que les "+rechDuree(RECH_BUDGET_S)+" visées. "+(n>=nFin&&n>=1?
      "Avec "+n+" essais au lieu de "+cands.length+", la recherche y tiendrait.":
      "Les "+nFin+" simulations complètes y tiennent à peine ou pas : réduisez le nombre de finalistes."));
  }
  d.texte=lignes.join("\n");
  return d;
}

/* campDuree arrondit à la minute : un essai rapide dure moins. */
function rechDuree(s){
  if(!(s>0))return "?";
  if(s<90)return Math.round(s)+" s";
  const h=Math.floor(s/3600), m=Math.round((s%3600)/60);
  return h?h+" h "+String(m).padStart(2, "0"):m+" min";
}

/* ==========================================================================
   Le lancement, la boucle, l'arrêt
   ========================================================================== */
function rechInachevee(){
  const e=RECH.etat;
  return !!e&&e.phase!=="fini"&&e.signature===rechSignature()&&!!RECH.carte;
}

/* Lance une recherche neuve, ou REPREND celle qui a été arrêtée ou coupée si
   le cahier des charges et la zone n'ont pas changé. `neuve` force la première.
   Un refus (cahier des charges, zone, aucun candidat) est une Error : le
   panneau l'affiche. */
async function rechLancer(neuve){
  if(RECH_C.enCours)return;
  if(!neuve&&rechInachevee()){
    if(RECH.etat.phase==="arrete"){ RECH.etat.phase=RECH.etat.reprise||"rapide"; RECH.etat.reprise=null; }
    return rechDerouler();
  }
  const err=typeof rechSpecErreurs==="function"?rechSpecErreurs():[];
  if(err.length)throw new Error("Cahier des charges incomplet : "+err.join(" ; "));
  if(!rechConfirmer("La recherche"))return;
  const cands=rechCandidats(rechCarte(), RECH.spec);
  if(!cands.length)throw new Error("Aucun candidat ne tient dans la zone.");
  RECH.etat={debut:new Date().toISOString(), fin:null, phase:"rapide", k:0, tache:null, fiche:null,
             reprise:null, signature:rechSignature(),
             essais:cands.map(c=>({cand:c, rapide:null})), finalistes:[], meilleur:-1};
  rechEtatGarder();
  return rechDerouler();
}

/* Les finalistes : les `spec.finalistes` meilleurs essais rapides, chacun
   réaccordé une fois. Un réaccord refusé (null : il sortirait de la zone)
   garde le candidat tel quel. */
function rechFinalistes(){
  const e=RECH.etat, spec=RECH.spec, fc=(spec.f1+spec.f2)/2;
  e.phase="accord";
  e.finalistes=rechClasser(e.essais.map(x=>x.rapide)).slice(0, Math.max(1, spec.finalistes|0)).map(function(i){
    const x=e.essais[i];
    let cand=null;
    try{ cand=rechAccorder(x.cand, x.rapide.resume.f0, fc); }catch(_){}
    return {cand:cand||x.cand, rapide:x.rapide, complet:null};
  });
  e.k=0;
  e.phase="complet";
}

/* Le meilleur : conforme d'abord, puis la note. Il est reposé à l'écran avec
   son résultat, que les onglets de résultats montrent alors tels quels. */
function rechConclure(){
  const e=RECH.etat;
  const rangs=rechClasser(e.finalistes.map(x=>x.complet), true);
  e.meilleur=rangs.length?rangs[0]:-1;
  e.phase="fini"; e.fin=new Date().toISOString(); e.tache=null; e.fiche=null;
  rechEtatGarder();
  if(e.meilleur<0)return;
  const m=e.finalistes[e.meilleur];
  try{
    rechPoserEssai(m.cand, "complet");
    if(m.complet.resultat){
      ANT.resultat=m.complet.resultat;
      if(typeof antResultatsRendre==="function")antResultatsRendre();
      if(typeof antResultatsReveler==="function")antResultatsReveler();
    }
  }catch(_){}                    // le classement est fait : une repose refusée ne le défait pas
}

/* La boucle : un essai après l'autre, reprise à `k` dans la phase gardée. */
async function rechDerouler(){
  if(RECH_C.enCours||!RECH.etat||!RECH.carte)return;
  RECH_C.enCours=true; RECH_C.stop=false;
  const e=RECH.etat;
  try{
    while(!RECH_C.stop&&RECH_ACTIVES.includes(e.phase)){
      if(e.phase==="accord"){ e.phase="rapide"; e.k=e.essais.length; }  // coupée pendant l'accord : on le refait
      const complet=e.phase==="complet", liste=complet?e.finalistes:e.essais;
      if(e.k>=liste.length){
        if(complet){ rechConclure(); break; }
        rechFinalistes();
        if(!e.finalistes.length){ rechConclure(); break; }              // rien n'a résonné : fini, sans meilleur
        rechEtatGarder(); rechAvance(true);
        continue;
      }
      const x=liste[e.k], fiche={resume:null, note:RECH_NOTE_NULLE, conforme:false, ecarts:[], erreur:null};
      try{
        if(e.tache){
          ANT.tache={id:e.tache, etat:"en cours", lignes:[]};           // rechargement : on reprend le suivi
        }else{
          rechPoserEssai(x.cand, e.phase);
          e.fiche=complet?{dessin:JSON.parse(conEtatDessin())}:null;
          await oeLancer();
          e.tache=ANT.tache.id;
          rechEtatGarder();
        }
        rechAvance(true);
        const t=await oeSuivre(()=>rechAvance(false));
        if(!t)break;                 // suivi arrêté (autre projet ouvert) : la tâche est gardée, « Lancer » reprend son suivi
        if(RECH_C.stop&&t.etat!=="fini"){ e.tache=null; break; }        // la reprise refera cet essai
        if(t.etat==="fini"&&ANT.resultat){
          Object.assign(fiche, rechNote(ANT.resultat, RECH.spec, e.phase),
                        {resume:rechResume(ANT.resultat, RECH.spec)});
          if(complet)Object.assign(fiche, {resultat:ANT.resultat, dessin:e.fiche?e.fiche.dessin:null});
          if(fiche.note<=RECH_NOTE_NULLE)fiche.erreur="pas de résonance lisible sur la bande simulée";
        }else fiche.erreur=t.etat+(t.detail?" — "+String(t.detail).split("\n")[0]:"");
      }catch(err){
        fiche.erreur=String(err.message||err).split("\n")[0];
      }
      x[e.phase]=fiche;
      e.tache=null; e.fiche=null; e.k++;
      rechEtatGarder();
      rechAvance(true);
    }
  }finally{
    rechSuspendre();
    RECH_C.enCours=false;
    rechAvance(true);
  }
}

/* La boucle ne tourne plus mais la recherche n'est pas finie : « arrete », et
   `reprise` dit où « Lancer » la reprendra. */
function rechSuspendre(){
  const e=RECH.etat;
  if(!e||!RECH_ACTIVES.includes(e.phase))return;
  e.reprise=e.phase; e.phase="arrete";
  rechEtatGarder();
}

async function rechArreter(){
  if(!RECH_C.enCours)return;
  RECH_C.stop=true;
  try{ await oeArreter(); }catch(_){}
}

/* ==========================================================================
   Le suivi : #rechSuivi, dans le panneau de 40-cahier.js
   ========================================================================== */
/* `tout` : le panneau entier est refait (une étape a changé) ; sinon le suivi
   seul, pour ne pas refaire toutes les deux secondes un champ en cours de saisie. */
function rechAvance(tout){
  if(tout&&typeof rechRendre==="function")try{ rechRendre(); }catch(_){}
  rechSuiviRendre();
}

function rechSuiviRendre(){
  const box=document.getElementById("rechSuivi");
  if(!box)return;
  const e=RECH.etat, esc=campEsc, nb=(v, d)=>v==null?"–":v.toFixed(d).replace(".", ",");
  let h="";
  if(e){
    const phase=e.phase==="arrete"?e.reprise:e.phase, complet=phase==="complet"||phase==="fini";
    const n=complet?e.finalistes.length:e.essais.length;
    const tache=RECH_C.enCours&&ANT.tache?" — "+esc(ANT.tache.etat||"")+
                (ANT.tache.progres!=null?" "+ANT.tache.progres+" %":""):"";
    h+='<p class="rechAvance">'+(
      e.phase==="fini"?(e.meilleur<0?"Recherche terminée : aucun candidat n'a rendu de résultat exploitable.":
        "Recherche terminée : « "+esc(e.finalistes[e.meilleur].cand.nom||e.finalistes[e.meilleur].cand.id)+" » est retenu"+
        (e.finalistes[e.meilleur].complet.conforme?", conforme au cahier des charges.":
         ", le plus proche du cahier des charges — il ne le tient PAS en entier.")):
      (complet?"Simulation complète":"Essai rapide")+" "+Math.min(e.k+1, n)+" / "+n+
      (e.phase==="arrete"?" — arrêtée, « Lancer » la reprend":tache))+"</p>";
    const ligne=function(rang, cand, f, classe){
      const q=(f&&f.resume)||{};
      return '<tr class="'+classe+'"><td>'+rang+"</td><td>"+esc(cand.nom||cand.id)+"</td><td>"+esc(cand.techno||"")+
        "</td><td>"+(q.f0!=null?nb(q.f0/1e6, 0):"–")+"</td><td>"+nb(q.s11_pire_db, 1)+"</td><td>"+
        (q.rendement>0?nb(10*Math.log10(q.rendement), 1):"–")+"</td><td>"+
        (!f?"…":f.erreur?'<span title="'+esc(f.erreur)+'">erreur</span>':nb(f.note, 2)+(complet?(f.conforme?" ✓":" ✗"):""))+"</td></tr>";
    };
    const fiches=complet?e.finalistes.map(x=>x.complet):e.essais.map(x=>x.rapide);
    const liste=complet?e.finalistes:e.essais, rangs=rechClasser(fiches, complet);
    const hors=liste.map((x, i)=>i).filter(i=>!rangs.includes(i)&&(fiches[i]||complet));
    h+='<table class="rechClassement"><caption>'+(complet?(e.phase==="fini"?"Classement des finalistes":
       "Classement provisoire des finalistes"):"Classement provisoire (essais rapides)")+
       "</caption><tr><th>#</th><th>Candidat</th><th>Techno</th><th>f₀ (MHz)</th><th>S11 pire (dB)</th>"+
       "<th>Eff. (dB)</th><th>Note</th></tr>"+
       rangs.slice(0, complet?n:Math.max(5, RECH.spec.finalistes|0)).map((i, r)=>ligne(r+1, liste[i].cand, fiches[i],
         e.phase==="fini"&&i===e.meilleur?"rechMeilleur":"")).join("")+
       (complet?hors.map(i=>ligne("–", liste[i].cand, fiches[i], "rechHors")).join(""):"")+"</table>";
    const ko=e.essais.filter(x=>x.rapide&&x.rapide.erreur).length;
    if(ko)h+='<p class="rechNote">'+ko+" essai(s) rapide(s) en erreur ou sans résonance, écarté(s).</p>";
  }
  box.innerHTML=h;
}

window.addEventListener("DOMContentLoaded", function(){
  RECH.etat=rechEtatLire();
  // une recherche coupée par un rechargement reprend d'elle-même, au suivi de sa tâche
  if(RECH.etat&&RECH_ACTIVES.includes(RECH.etat.phase)){
    if(RECH.etat.tache&&RECH.carte){
      if(typeof rechOuvrir==="function")rechOuvrir();
      rechDerouler();
    }else rechSuspendre();
  }
});
