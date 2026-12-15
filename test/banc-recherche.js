/* =============================================================================
   Banc d'essai de l'enchaînement de la recherche automatique (js/42-recherche.js).

     node test/banc-recherche.js

   Il n'ouvre ni navigateur ni solveur : le serveur (oeLancer, oeSuivre,
   oePreparer, oeArreter) et les fichiers des autres agents (RECH, rechPoser,
   rechCandidats, rechAccorder, rechCarteCapturer) sont des DOUBLURES conformes
   au contrat, qui rendent des résultats fabriqués. Ce qui est éprouvé, c'est
   le déroulé : 20 essais → 5 finalistes → le meilleur, l'erreur qui n'arrête
   rien, l'arrêt, la reprise, la note sur des cas chiffrés à la main.
   ============================================================================= */
const fs=require("fs");
const path=require("path");
const assert=require("assert");
const JS=path.join(__dirname,"..","js");

let ok=0; const ko=[];
function verifie(nom,cond,detail){
  if(cond){ ok++; console.log("  ok   "+nom); }
  else { ko.push(nom); console.log("  RATE "+nom+"   "+(detail===undefined?"":detail)); }
}
const proche=(a,b,eps)=>Math.abs(a-b)<(eps||1e-9);

/* -- les appuis ----------------------------------------------------------- */
const ECOUTE={};
let CONFIRME=true, nConfirm=0;
global.window={addEventListener(t,f){ (ECOUTE[t]=ECOUTE[t]||[]).push(f); },
               confirm(){ nConfirm++; return CONFIRME; }};
const SUIVI={innerHTML:""};
global.document={getElementById(id){ return id==="rechSuivi"?SUIVI:null; }};
const STOCK={}; let QUOTA=Infinity;
global.localStorage={getItem(k){ return k in STOCK?STOCK[k]:null; },
                     setItem(k,v){ if(v.length>QUOTA)throw new Error("QuotaExceededError"); STOCK[k]=String(v); }};
global.V={unite:"mm", modele:null, fichier:"client.xml"};
global.antKmm=()=>1;
global.ANT={arret:{energie:-40,nmax:7}, maillage:{res_air:0,res_die:0,tiers:true}, nf2ff:{actif:true},
            bande:{f1:2.4e9,f2:2.5e9,n:401,fcible:2.45e9}, tache:null, resultat:null, ports:[{x:1,y:2}]};
global.CON={actif:false, elements:[], pile:[{nom:"cuivre"},{nom:"FR-4",er:4.4,ep:1.5},{nom:"cuivre"}]};
global.conEtatDessin=()=>JSON.stringify({el:CON.elements, pile:CON.pile, ports:ANT.ports});

function charger(nom){
  (0,eval)(fs.readFileSync(path.join(JS,nom),"utf8").replace(/^"use strict";/,"").replace(/^(const|let) /gm,"var "));
}

/* -- l'agent A : l'état partagé ------------------------------------------- */
const SPEC={s11_db:-10, rendement_db:-3, dir_max_dbi:null, gain_min_dbi:null, technos:["pcb","fil","cms"],
            protocole:"ble", f1:2.4e9, f2:2.4835e9, essais:20, finalistes:5, cms:{L:3.2,W:1.6,H:1.1,er:20}};
global.RECH={spec:JSON.parse(JSON.stringify(SPEC)), zone:{x1:0,y1:30,x2:20,y2:40}, carte:null, etat:null};
global.rechSpecErreurs=()=>[];
global.rechEnCours=()=>!!RECH.etat&&["rapide","accord","complet"].includes(RECH.etat.phase);   // celle de A
let nRendre=0;
global.rechRendre=()=>{ nRendre++; };

/* -- l'agent B : la carte, les candidats, la pose ------------------------- */
const FC=(SPEC.f1+SPEC.f2)/2;
let nCapture=0, POSE=null, ACCORDS=[];
global.rechCarteCapturer=()=>{ nCapture++; return {L:20,W:40,pile:CON.pile,zone:{x1:0,y1:30,x2:20,y2:40},bord:"haut",pieces:[],origine:[0,0]}; };
global.rechCandidats=(carte,spec)=>Array.from({length:spec.essais},(_,j)=>{
  const i=j+1, id="c"+String(i).padStart(2,"0");
  return {id, techno:["pcb","fil","cms"][j%3], motif:"m"+(j%4), nom:"Candidat "+id, cotes:{L:20+i}, accord:"L",
          note:"essai "+i, f0:FC*(1+(i-10)*0.01), profondeur:25-0.1*i};
});
global.rechPoser=(carte,cand,spec)=>{
  if(!carte||!carte.zone)throw new Error("carte absente");
  if(cand.id==="c03")throw new Error("le motif sort de la zone\nconseil");
  CON.actif=true; CON.elements=[{id:cand.id}];
  ANT.bande.f1=spec.f1*0.85; ANT.bande.f2=spec.f2*1.15; ANT.bande.fcible=FC;
  POSE=cand;
};
global.rechAccorder=(cand,f0,fcible)=>{
  ACCORDS.push([cand.id,f0,fcible]);
  if(cand.id==="c11")return null;                       // la retouche sortirait de la zone
  return Object.assign({},cand,{id:cand.id+"r", cotes:{L:cand.cotes.L*f0/fcible}, f0:cand.f0*fcible/f0});
};

/* -- le serveur ----------------------------------------------------------- */
const RENDEMENT={c10r:0.4, c09r:0.7, c08r:0.9, c12r:0.6, c11:0.65};
function resultat(cand,complet){
  const f=[], s=[];
  for(let k=0;k<=180;k++){ const x=2.0e9+k*5e6; f.push(x); s.push(-cand.profondeur/(1+Math.pow((x-cand.f0)/60e6,2))); }
  let i0=0; s.forEach((v,k)=>{ if(v<s[i0])i0=k; });
  const r={f, s11_db:s, f0:f[i0], s11_min_db:s[i0]};
  if(complet){
    const rend=RENDEMENT[cand.id]||0.5;
    r.nf2ff={rendement:rend, dmax_dbi:2.1, gain_dbi:2.1+10*Math.log10(rend), gain_realise_dbi:2.0+10*Math.log10(rend), e_norm:[[1,0.5]]};
  }
  return r;
}
let LANCES=[], SUIVIS=[], COURANT=null, nTache=0, surSuivi=null, nArrets=0;
global.oeLancer=async()=>{
  COURANT={cand:POSE, complet:ANT.nf2ff.actif, reglages:JSON.parse(JSON.stringify({a:ANT.arret,m:ANT.maillage,n:ANT.nf2ff}))};
  LANCES.push(COURANT);
  ANT.tache={id:"t"+(++nTache), etat:"en cours", lignes:[]}; ANT.resultat=null;
  return ANT.tache;
};
global.oeSuivre=async(surAvance)=>{
  if(!ANT.tache)return null;
  SUIVIS.push(ANT.tache.id);
  const special=surSuivi&&await surSuivi(SUIVIS.length);
  if(special==="mort")return null;
  if(special==="arrete"){ ANT.tache.etat="arrete"; ANT.resultat=null; return ANT.tache; }
  surAvance&&surAvance(ANT.tache);
  if(COURANT.cand.id==="c07"){ ANT.tache.etat="echoue"; ANT.tache.detail="le solveur a divergé\nvoir le journal"; ANT.resultat=null; return ANT.tache; }
  ANT.tache.etat="fini";
  ANT.resultat=resultat(COURANT.cand,COURANT.complet);
  return ANT.tache;
};
global.oeArreter=async()=>{ nArrets++; };
let DUREE={rapide:30, complet:200};
global.oePreparer=async()=>({estimation:{duree_s:ANT.nf2ff.actif?DUREE.complet:DUREE.rapide}});
let nResRendus=0;
global.antResultatsRendre=()=>{ nResRendus++; };

charger("39-campagne.js");          // campEsc
charger("42-recherche.js");

const raz=()=>{ LANCES=[]; SUIVIS=[]; ACCORDS=[]; surSuivi=null; nConfirm=0; };
const attendre=async()=>{ for(let i=0;i<10000&&rechEnCours();i++)await new Promise(r=>setImmediate(r)); };
const ids=l=>l.map(x=>x.cand.id).join(" ");

(async function(){
  /* ----------------------------------------------------------------------- */
  console.log("1. La note, chiffrée à la main");
  const F=[2.3e9,2.4e9,2.45e9,2.5e9,2.6e9];
  const r1={f:F, s11_db:[-3,-12,-25,-14,-4], f0:2.45e9, s11_min_db:-25};
  verifie("pire S11 dans la bande : le bord bas (−12), pas le creux (−25)", rechPireS11(r1,2.4e9,2.4835e9)===-12);
  const r2={f:F, s11_db:[-3,-20,-25,-8,-4], f0:2.45e9, s11_min_db:-25};
  verifie("pire S11 au bord haut, interpolé entre deux points (−13,61)", proche(rechPireS11(r2,2.4e9,2.4835e9),-25+17*0.67,1e-9));
  verifie("une courbe qui ne couvre pas la bande : null", rechPireS11({f:[2.42e9,2.5e9],s11_db:[-20,-20]},2.4e9,2.4835e9)===null);
  let n=rechNote(r1,SPEC,"rapide");
  verifie("rapide : note = marge − 100·|f0−fc|/fc = 2 − 0,33787", proche(n.note,2-100*(2.45e9-2.44175e9)/2.44175e9)&&proche(n.note,1.66213,1e-5), n.note);
  verifie("rapide : S11 tenu, rendement non mesuré (ok:null)", n.conforme===true&&n.ecarts.length===4&&n.ecarts[0].ok===true&&
          n.ecarts[0].voulu===-10&&n.ecarts[0].obtenu===-12&&n.ecarts[1].id==="rendement"&&/Efficacité/.test(n.ecarts[1].critere)&&n.ecarts[1].ok===null&&
          n.ecarts[1].voulu===-3&&n.ecarts[1].obtenu===null);
  n=rechNote({f:F, s11_db:[-3,-6,-25,-14,-4], f0:2.45e9},SPEC,"rapide");
  verifie("rapide : S11 manqué de 4 dB → non conforme, note négative", n.conforme===false&&n.ecarts[0].ok===false&&proche(n.note,-4-0.337872,1e-5));
  verifie("sans f0 : la sentinelle, pas −Infinity", rechNote({f:F,s11_db:r1.s11_db},SPEC,"rapide").note===RECH_NOTE_NULLE&&
          rechNote(null,SPEC,"complet").note===RECH_NOTE_NULLE&&JSON.parse(JSON.stringify({n:RECH_NOTE_NULLE})).n===RECH_NOTE_NULLE);
  const avec=nf=>Object.assign({},r1,{nf2ff:nf});
  n=rechNote(avec({rendement:Math.pow(10,-0.2), dmax_dbi:2, gain_realise_dbi:-1.2}),SPEC,"complet");
  verifie("complet conforme : note = 2/10 + 1/3", n.conforme===true&&proche(n.note,0.2+1/3,1e-9), n.note);
  verifie("complet : critères null listés, ok:null, obtenu gardé", n.ecarts[2].id==="directivite"&&n.ecarts[2].voulu===null&&
          n.ecarts[2].ok===null&&n.ecarts[2].obtenu===2&&n.ecarts[3].id==="gain"&&n.ecarts[3].ok===null);
  const nc=rechNote(avec({rendement:0.5, dmax_dbi:2, gain_realise_dbi:-1.2}),SPEC,"complet");
  verifie("complet : rendement 0,5 = −3,0103 dB < −3 → non conforme, note = −0,0103/3", nc.conforme===false&&nc.ecarts[1].ok===false&&
          proche(nc.note,(10*Math.log10(0.5)+3)/3,1e-12)&&nc.note<0, nc.note);
  verifie("un conforme bat un non conforme, même mieux adapté", n.note>rechNote(avec({rendement:0.5}),
          Object.assign({},SPEC,{s11_db:-6}),"complet").note);
  const s2=Object.assign({},SPEC,{dir_max_dbi:1.5, gain_min_dbi:-2});
  n=rechNote(avec({rendement:Math.pow(10,-0.2), dmax_dbi:2, gain_realise_dbi:-1.2}),s2,"complet");
  verifie("directivité 2 > 1,5 permis → non conforme, note = −0,5/3 ; gain tenu", n.conforme===false&&n.ecarts[2].ok===false&&
          n.ecarts[3].ok===true&&proche(n.ecarts[3].marge_db,0.8)&&proche(n.note,-0.5/3,1e-9), n.note);
  n=rechNote(avec({rendement:Math.pow(10,-0.2), dmax_dbi:1.2, gain_realise_dbi:-1.2}),s2,"complet");
  verifie("les quatre critères tenus : note = 0,2 + 1/3 + 0,1 + 0,8/3", n.conforme===true&&proche(n.note,0.2+1/3+0.1+0.8/3,1e-9), n.note);
  n=rechNote(r1,SPEC,"complet");
  verifie("complet sans champ lointain : rendement demandé non mesuré → non conforme, ok:null, note −1", n.conforme===false&&
          n.ecarts[1].ok===null&&n.note===-1);
  verifie("rechClasser : conforme d'abord, puis la note ; les erreurs dehors", rechClasser([{note:5,conforme:false},{note:1,conforme:true},
          null,{note:9,erreur:"x"},{note:RECH_NOTE_NULLE},{note:2,conforme:true}],true).join()==="5,1,0"&&
          rechClasser([{note:5},{note:1},{note:7}]).join()==="2,0,1");

  /* ----------------------------------------------------------------------- */
  console.log("2. Les réglages de chaque phase");
  ANT.bande.f2=2.85e9;
  rechReglages("rapide");
  verifie("rapide : arrêt −25 dB, champ lointain éteint, garde-fou au modèle", ANT.arret.energie===-25&&ANT.arret.nmax===0&&ANT.nf2ff.actif===false);
  verifie("rapide : pas d'air λ/12 à f2 (8,766 mm), fond λ/12/√4,4 (4,179 mm)", proche(ANT.maillage.res_air,8.7659,1e-3)&&
          proche(ANT.maillage.res_die,4.179,1e-3)&&ANT.maillage.tiers===true, JSON.stringify(ANT.maillage));
  rechReglages("complet");
  verifie("complet : les réglages d'usine", ANT.arret.energie===-40&&ANT.arret.nmax===0&&ANT.nf2ff.actif===true&&
          ANT.maillage.res_air===0&&ANT.maillage.res_die===0);

  /* ----------------------------------------------------------------------- */
  console.log("3. Le déroulé entier : 20 essais → 5 finalistes → le meilleur");
  CON.elements=[{id:"dessin de l'utilisateur"}]; CON.actif=true;
  CONFIRME=false; raz();
  await rechLancer();
  verifie("un dessin en cours : confirmation demandée, refus = rien n'est lancé", nConfirm===1&&RECH.etat===null&&LANCES.length===0);
  CONFIRME=true; raz();
  await rechLancer();
  let e=RECH.etat;
  verifie("la recherche va au bout", e.phase==="fini"&&!rechEnCours()&&e.fin&&e.tache===null, e.phase);
  verifie("20 essais rapides, tous notés", e.essais.length===20&&e.essais.every(x=>x.rapide));
  verifie("19 lancés en rapide (c03 refusé à la pose), 5 en complet", LANCES.filter(l=>!l.complet).length===19&&
          LANCES.filter(l=>l.complet).length===5, LANCES.length);
  verifie("un essai refusé à la pose est noté et n'arrête rien", e.essais[2].rapide.erreur==="le motif sort de la zone"&&
          e.essais[2].rapide.note===RECH_NOTE_NULLE&&e.essais[3].rapide.erreur===null);
  verifie("un calcul échoué est noté et n'arrête rien", /^echoue — le solveur a divergé$/.test(e.essais[6].rapide.erreur)&&e.essais[7].rapide.resume.f0>0);
  verifie("phase rapide lancée aux réglages rapides", LANCES.filter(l=>!l.complet).every(l=>l.reglages.a.energie===-25&&!l.reglages.n.actif&&l.reglages.m.res_air>0));
  verifie("phase complète lancée aux réglages d'usine", LANCES.filter(l=>l.complet).every(l=>l.reglages.a.energie===-40&&l.reglages.n.actif&&l.reglages.m.res_air===0));
  const notes=e.essais.map(x=>x.rapide.note);
  const attendu=e.essais.map((x,i)=>i).filter(i=>!e.essais[i].rapide.erreur).sort((a,b)=>notes[b]-notes[a]).slice(0,5).map(i=>e.essais[i].cand.id);
  verifie("le mieux noté en rapide est le candidat centré (c10)", attendu[0]==="c10", attendu.join(" "));
  verifie("les 5 finalistes sont les 5 mieux notés, dans l'ordre", e.finalistes.length===5&&
          e.finalistes.map(x=>x.cand.id.replace("r","")).join()===attendu.join(), ids(e.finalistes));
  verifie("les finalistes sont c08 à c12", e.finalistes.map(x=>x.cand.id.slice(0,3)).sort().join()==="c08,c09,c10,c11,c12");
  verifie("chacun réaccordé une fois, avec f0 mesurée et f cible", ACCORDS.length===5&&ACCORDS.every(a=>a[2]===FC&&a[1]>2e9));
  verifie("réaccord refusé (null) : le candidat est gardé tel quel", e.finalistes.some(x=>x.cand.id==="c11")&&
          e.finalistes.filter(x=>/r$/.test(x.cand.id)).length===4);
  verifie("chaque finaliste garde son essai rapide, son résultat et son dessin", e.finalistes.every(x=>x.rapide&&x.complet&&
          x.complet.resultat&&x.complet.resultat.nf2ff&&x.complet.dessin&&x.complet.dessin.el[0].id===x.cand.id&&x.complet.dessin.ports));
  verifie("le résumé porte les neuf grandeurs du contrat", Object.keys(e.finalistes[0].complet.resume).join()===
          "f0,s11_min_db,s11_pire_db,bp_f1,bp_f2,rendement,dmax_dbi,gain_dbi,gain_realise_dbi");
  const c10=e.finalistes.find(x=>x.cand.id==="c10r");
  verifie("c10r (rendement 0,4) est non conforme", c10.complet.conforme===false&&c10.complet.note<0);
  verifie("le meilleur est c08r : conforme, la plus grande note", e.meilleur>=0&&e.finalistes[e.meilleur].cand.id==="c08r"&&
          e.finalistes[e.meilleur].complet.conforme===true, e.meilleur>=0&&e.finalistes[e.meilleur].cand.id);
  verifie("aucun non conforme ne passe devant un conforme", e.finalistes.every(x=>x.complet.conforme||
          x.complet.note<Math.min.apply(null,e.finalistes.filter(y=>y.complet.conforme).map(y=>y.complet.note))));
  verifie("le meilleur est reposé à l'écran avec son résultat", POSE.id==="c08r"&&ANT.resultat===e.finalistes[e.meilleur].complet.resultat&&
          nResRendus===1&&ANT.nf2ff.actif===true&&ANT.arret.energie===-40);
  verifie("la carte est capturée une fois et figée", nCapture===1&&RECH.carte&&RECH.carte.bord==="haut");
  verifie("le panneau et le suivi sont rendus pendant l'avancement", nRendre>25&&/Recherche terminée : « Candidat c08 » est retenu, conforme/.test(SUIVI.innerHTML)&&
          /rechMeilleur/.test(SUIVI.innerHTML), SUIVI.innerHTML.slice(0,200));
  const mem=JSON.parse(JSON.stringify(e));
  let egal=true; try{ assert.deepStrictEqual(mem,e); }catch(_){ egal=false; }
  verifie("RECH.etat fait l'aller-retour JSON sans rien perdre", egal);
  const lu=JSON.parse(STOCK["antenne.recherche.etat"]);
  verifie("l'état gardé porte la carte, et toutes les notes sont des nombres", lu.carte.bord==="haut"&&lu.phase==="fini"&&
          lu.essais.every(x=>typeof x.rapide.note==="number")&&lu.finalistes.every(x=>typeof x.complet.note==="number"));
  const final1=ids(e.finalistes), meilleur1=e.finalistes[e.meilleur].cand.id;

  /* ----------------------------------------------------------------------- */
  console.log("4. L'arrêt en cours de route, puis la reprise");
  raz();
  surSuivi=async k=>{ if(k===6){ await rechArreter(); return "arrete"; } };
  await rechLancer();
  e=RECH.etat;
  verifie("relancer une recherche finie en démarre une neuve, sans confirmation (l'écran est le nôtre)", nConfirm===0&&e.debut&&e.essais.length===20);
  // c03 ne lance rien : le 6e suivi est celui de c07
  verifie("arrêt au 6e calcul : phase « arrete », l'essai en cours n'est pas noté", e.phase==="arrete"&&e.reprise==="rapide"&&
          e.k===6&&e.tache===null&&e.essais[6].rapide===null&&e.essais[5].rapide&&nArrets===1&&!rechEnCours(), JSON.stringify([e.phase,e.k]));
  verifie("le suivi dit que la recherche est arrêtée", /Essai rapide 7 \/ 20 — arrêtée/.test(SUIVI.innerHTML), SUIVI.innerHTML.slice(0,120));
  surSuivi=null;
  const avant=LANCES.length;
  await rechLancer();
  e=RECH.etat;
  verifie("« Lancer » reprend à l'essai arrêté, sans refaire les précédents", e.phase==="fini"&&LANCES[avant].cand.id==="c07"&&
          LANCES.length===avant+14+5, LANCES.length-avant);
  verifie("la reprise rend les mêmes finalistes et le même meilleur", ids(e.finalistes)===final1&&e.finalistes[e.meilleur].cand.id===meilleur1);

  /* ----------------------------------------------------------------------- */
  console.log("5. La reprise depuis un état relu (rechargement de la page)");
  raz();
  // la page meurt pendant le 9e suivi : le stockage reste tel qu'il était à cet instant
  let photo=null;
  surSuivi=async k=>{ if(k===9){ photo=STOCK["antenne.recherche.etat"]; return "mort"; } };
  await rechLancer(true);
  e=RECH.etat;
  verifie("suivi perdu sans rechargement : rangée « arrete », k et la tâche gardés pour la reprise", e.phase==="arrete"&&e.reprise==="rapide"&&
          e.k===9&&e.tache&&e.essais[9].rapide===null&&!rechEnCours(), JSON.stringify([e.phase,e.k,e.tache]));
  const tache=e.tache;
  verifie("le stockage, à la mort de la page, porte la phase, k et la tâche", JSON.parse(photo).phase==="rapide"&&JSON.parse(photo).k===9&&JSON.parse(photo).tache===tache);
  STOCK["antenne.recherche.etat"]=photo;
  RECH.etat=null; RECH.carte=null; ANT.tache=null; ANT.resultat=null; raz();
  COURANT={cand:e.essais[9].cand, complet:false};      // le calcul, lui, tourne toujours chez le serveur
  (ECOUTE.DOMContentLoaded||[]).forEach(f=>f());
  verifie("au chargement, l'état et la carte sont relus et la boucle repart", RECH.etat&&RECH.etat.k===9&&RECH.carte&&rechEnCours());
  await attendre();
  e=RECH.etat;
  verifie("le suivi reprend la tâche gardée, sans relancer l'essai", SUIVIS[0]===tache&&LANCES[0].cand.id==="c11", SUIVIS[0]+" "+(LANCES[0]&&LANCES[0].cand.id));
  verifie("l'essai repris est noté, et la recherche va au bout", e.essais[9].rapide&&e.essais[9].rapide.resume.f0>0&&e.phase==="fini"&&
          LANCES.length===10+5, LANCES.length);
  verifie("même classement qu'une recherche d'une traite", ids(e.finalistes)===final1&&e.finalistes[e.meilleur].cand.id===meilleur1);

  raz();
  surSuivi=async k=>{ if(k===22){ photo=STOCK["antenne.recherche.etat"]; return "mort"; } };   // 19 rapides + 2 complets
  await rechLancer(true);
  const p2=JSON.parse(photo);
  verifie("coupée en phase complète : phase, k, tâche et dessin gardés", p2.phase==="complet"&&p2.k===2&&p2.tache&&
          p2.fiche.dessin.el[0].id===p2.finalistes[2].cand.id, JSON.stringify([p2.phase,p2.k]));
  COURANT={cand:RECH.etat.finalistes[2].cand, complet:true};
  STOCK["antenne.recherche.etat"]=photo;
  RECH.etat=null; RECH.carte=null; CON.elements=[]; raz();
  (ECOUTE.DOMContentLoaded||[]).forEach(f=>f());
  await attendre();
  e=RECH.etat;
  verifie("reprise en phase complète : le finaliste repris garde le dessin d'avant le rechargement", e.phase==="fini"&&LANCES.length===2&&SUIVIS[0]===p2.tache&&
          e.finalistes[2].complet.dessin.el[0].id===e.finalistes[2].cand.id&&e.finalistes[e.meilleur].cand.id===meilleur1);

  /* ----------------------------------------------------------------------- */
  console.log("6. Les bords");
  raz(); QUOTA=40000;
  await rechLancer(true);
  e=RECH.etat;
  const leger=JSON.parse(STOCK["antenne.recherche.etat"]);
  verifie("stockage plein : la recherche finit, les courbes restent en mémoire, les notes sont gardées", e.phase==="fini"&&
          e.finalistes.every(x=>x.complet.resultat)&&leger.phase==="fini"&&leger.finalistes.every(x=>!x.complet.resultat&&typeof x.complet.note==="number"));
  QUOTA=Infinity;
  raz();
  const perdants=global.oeSuivre;
  global.oeSuivre=async()=>{ ANT.tache.etat="echoue"; ANT.resultat=null; return ANT.tache; };
  await rechLancer(true);
  verifie("tous les essais en erreur : fini, sans meilleur, sans plantage", RECH.etat.phase==="fini"&&RECH.etat.meilleur===-1&&
          RECH.etat.finalistes.length===0&&/aucun candidat/.test(SUIVI.innerHTML));
  global.oeSuivre=perdants;
  RECH.spec.s11_db=-12;                                  // le cahier des charges a changé depuis l'arrêt
  raz(); surSuivi=async k=>{ if(k===3){ await rechArreter(); return "arrete"; } };
  await rechLancer(true);
  surSuivi=null; RECH.spec.s11_db=-10; raz();
  await rechLancer();
  verifie("cahier des charges changé après un arrêt : recherche neuve, pas une reprise", RECH.etat.phase==="fini"&&LANCES.filter(l=>!l.complet).length===19);

  /* ----------------------------------------------------------------------- */
  console.log("7. Le devis");
  let d=await rechChiffrer();
  verifie("20×30 s + 5×200 s = 1600 s", d.rapide_s===600&&d.complet_s===1000&&d.total_s===1600, JSON.stringify([d.rapide_s,d.complet_s]));
  verifie("dit comme une estimation, avec l'avertissement des 15 min", /estimation/.test(d.texte)&&/ATTENTION/.test(d.texte)&&
          /finalistes/.test(d.texte.split("ATTENTION")[1]), d.texte);
  DUREE={rapide:40, complet:60};
  d=await rechChiffrer();
  verifie("20×40 + 5×60 = 1100 s > 15 min : 15 essais y tiendraient", d.total_s===1100&&/Avec 15 essais au lieu de 20/.test(d.texte), d.texte);
  DUREE={rapide:30, complet:60};
  d=await rechChiffrer();
  verifie("900 s tout juste : pas d'avertissement", d.total_s===900&&!/ATTENTION/.test(d.texte));
  raz(); await rechChiffrer();
  verifie("le chiffrage ne lance rien", LANCES.length===0&&SUIVIS.length===0);
  global.rechSpecErreurs=()=>["la zone ne touche aucun bord"];
  d=await rechChiffrer();
  raz(); const etatAvant=RECH.etat;
  let refus="";
  try{ await rechLancer(true); }catch(err){ refus=err.message; }
  verifie("cahier des charges refusé : ni devis ni lancement, la raison est dite", d.total_s===0&&/zone ne touche/.test(d.texte)&&
          LANCES.length===0&&RECH.etat===etatAvant&&/zone ne touche/.test(refus));
  global.rechSpecErreurs=()=>[];
  STOCK["antenne.recherche.etat"]=JSON.stringify(Object.assign({},RECH.etat,{phase:"rapide",k:3,tache:null,carte:RECH.carte}));
  RECH.etat=null; raz();
  (ECOUTE.DOMContentLoaded||[]).forEach(f=>f());
  verifie("relue en phase active mais sans tâche : rangée « arrete », rien ne repart seul", RECH.etat.phase==="arrete"&&RECH.etat.reprise==="rapide"&&
          RECH.etat.k===3&&LANCES.length===0&&!rechEnCours());

  console.log("\n"+ok+" vérification(s) réussie(s), "+ko.length+" ratée(s)");
  if(ko.length){ ko.forEach(n=>console.log("  RATE "+n)); process.exit(1); }
})().catch(err=>{ console.log("  RATE le banc a planté : "+(err&&err.stack||err)); process.exit(1); });
