/* =============================================================================
   Banc d'essai de l'enchaînement de la recherche automatique (js/42-recherche.js).

     node test/banc-recherche.js

   Il n'ouvre ni navigateur ni solveur : le serveur (oeLancer, oeSuivre,
   oePreparer, oeArreter) et les fichiers des autres agents (RECH, rechPoser,
   rechCandidats, rechAccorder, rechCarteCapturer) sont des DOUBLURES conformes
   au contrat, qui rendent des résultats fabriqués. Ce qui est éprouvé, c'est
   le déroulé : 20 essais → 5 finalistes → le meilleur, l'erreur qui n'arrête
   rien, l'arrêt, la reprise, la note sur des cas chiffrés à la main ; puis le
   lot 2 : le réseau d'adaptation contre le calcul analytique, le budget, la
   vérification sur la carte réelle (doublures de 45-carte-reelle.js), l'appel
   de rechProjetGarder.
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
const PART1=JSON.stringify({rapide:1, complet:1, reelle:1});      // tout le devis : les durées des plans se comptent de tête
const STOCK={"antenne.recherche.part":PART1}; let QUOTA=Infinity;
global.localStorage={getItem(k){ return k in STOCK?STOCK[k]:null; },
                     setItem(k,v){ if(v.length>QUOTA)throw new Error("QuotaExceededError"); STOCK[k]=String(v); }};
global.V={unite:"mm", modele:null, fichier:"client.xml"};
global.antKmm=()=>1;
global.ANT={arret:{energie:-40,nmax:7}, maillage:{res_air:0,res_die:0,tiers:true}, nf2ff:{actif:true},
            bande:{f1:2.4e9,f2:2.5e9,n:401,fcible:2.45e9}, tache:null, resultat:null, ports:[{x:1,y:2}]};
global.RECH_NET_ANTENNE="ANTENNE_RECH"; global.CON={actif:false, elements:[], pile:[{nom:"cuivre"},{nom:"FR-4",er:4.4,ep:1.5},{nom:"cuivre"}]};
global.conEtatDessin=()=>JSON.stringify({el:CON.elements, pile:CON.pile, ports:ANT.ports});

function charger(nom){
  (0,eval)(fs.readFileSync(path.join(JS,nom),"utf8").replace(/^"use strict";/,"").replace(/^(const|let) /gm,"var "));
}

/* -- l'agent A : l'état partagé ------------------------------------------- */
const SPEC={s11_db:-10, rendement_db:-3, dir_max_dbi:null, gain_min_dbi:null, technos:["pcb","fil","cms"],
            protocole:"ble", f1:2.4e9, f2:2.4835e9, essais:20, finalistes:5, budget_s:0, cms:{L:3.2,W:1.6,H:1.1,er:20}};
global.RECH={spec:JSON.parse(JSON.stringify(SPEC)), zone:{x1:0,y1:30,x2:20,y2:40}, carte:null, etat:null};
global.rechSpecErreurs=()=>[];
global.rechEnCours=()=>!!RECH.etat&&["rapide","accord","complet","reelle"].includes(RECH.etat.phase);   // celle de A
let nRendre=0;
global.rechRendre=()=>{ nRendre++; };

/* -- l'agent B : la carte, les candidats, la pose ------------------------- */
const FC=(SPEC.f1+SPEC.f2)/2;
let nCapture=0, POSE=null, ACCORDS=[], DEMANDES=[], ADAPTE=false, ORDRE=[];
global.rechCarteCapturer=()=>{ nCapture++; ORDRE.push("carte"); return {L:20,W:40,pile:CON.pile,zone:{x1:0,y1:30,x2:20,y2:40},bord:"haut",pieces:[],origine:[0,0]}; };
global.rechCandidats=(carte,spec)=>Array.from({length:(DEMANDES.push(spec.essais),spec.essais)},(_,j)=>{
  const i=j+1, id="c"+String(i).padStart(2,"0");
  return {id, ...(ADAPTE&&j%3===2?{adapte:true}:{}), techno:["pcb","fil","cms"][j%3], motif:"m"+(j%4), nom:"Candidat "+id, cotes:{L:20+i}, accord:"L",
          note:"essai "+i, f0:FC*(1+(i-10)*0.01), profondeur:25-0.1*i};
});
global.rechPoser=(carte,cand,spec)=>{
  if(!carte||!carte.zone)throw new Error("carte absente");
  if(cand.id==="c03")throw new Error("le motif sort de la zone\nconseil");
  CON.actif=true; CON.elements=[{id:cand.id}];
  ANT.bande.f1=spec.f1*0.75; ANT.bande.f2=spec.f2*1.15; ANT.bande.fcible=FC;
  POSE=cand;
};
global.rechAccorder=(cand,f0,fcible)=>{
  ACCORDS.push([cand.id,f0,fcible]);
  if(cand.id==="c11")return null;                       // la retouche sortirait de la zone
  return Object.assign({},cand,{id:cand.id+"r", cotes:{L:cand.cotes.L*f0/fcible}, f0:cand.f0*fcible/f0});
};

/* -- le serveur ----------------------------------------------------------- */
const RENDEMENT={c10r:0.4, c09r:0.7, c08r:0.9, c12r:0.6, c11:0.65};
/* Une charge constante Z = R + jX vue d'un port R0 : la courbe entière, z et S11 complexes. */
function charge(R,X,R0,sansS){
  const f=[], r={f, s11_db:[], z_re:[], z_im:[], s11_re:[], s11_im:[], f0:FC};
  for(let k=-40;k<=40;k++){
    f.push(FC+k*5e6);
    const d=(R+R0)*(R+R0)+X*X, re=((R-R0)*(R+R0)+X*X)/d, im=(X*(R+R0)-X*(R-R0))/d;
    r.z_re.push(R); r.z_im.push(X); r.s11_re.push(re); r.s11_im.push(im); r.s11_db.push(20*Math.log10(Math.hypot(re,im)));
  }
  r.s11_min_db=r.s11_db[0];
  if(sansS){ delete r.s11_re; delete r.s11_im; }
  return r;
}
let ZCHARGE=null;                    // [R,X] : le serveur rend cette charge au lieu d'une résonance
let ZPORT=0;                         // Ω : la résistance que le port voit au creux (0 : le résultat n'en dit rien)
function resultat(cand,complet){
  const f=[], s=[];
  for(let k=0;k<=180;k++){ const x=2.0e9+k*5e6; f.push(x); s.push(-cand.profondeur/(1+Math.pow((x-cand.f0)/60e6,2))); }
  let i0=0; s.forEach((v,k)=>{ if(v<s[i0])i0=k; });
  const r=ZCHARGE?charge(ZCHARGE[0],ZCHARGE[1],50):{f, s11_db:s, f0:f[i0], s11_min_db:s[i0]};
  if(ZPORT&&!ZCHARGE){ r.z0_re=ZPORT; r.z0_im=0; }
  if(complet||ANT.nf2ff.actif){
    const rend=RENDEMENT[cand.id]||0.5;
    r.nf2ff={rendement:rend, dmax_dbi:2.1, gain_dbi:2.1+10*Math.log10(rend), gain_realise_dbi:2.0+10*Math.log10(rend), e_norm:[[1,0.5]]};
  }
  return r;
}
let LANCES=[], FINES=[], SUIVIS=[], COURANT=null, nTache=0, surSuivi=null, nArrets=0;
global.oeLancer=async()=>{
  COURANT={cand:POSE, complet:ANT.arret.energie===-40, reglages:JSON.parse(JSON.stringify({a:ANT.arret,m:ANT.maillage,n:ANT.nf2ff}))};
  (ANT.maillage.facteur?FINES:LANCES).push(COURANT);      // les deux calculs fins à part (rechAffiner)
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
let nPrepare=0;
/* nPrepare compte le CHIFFRAGE, pas le contrôle d'avant chaque essai (rechControler, doublé plus bas). */
let enControle=false;
global.oePreparer=async()=>({estimation:(enControle||nPrepare++,0)||{duree_s:ANT.arret.energie===-40?DUREE.complet:DUREE.rapide}});
let nResRendus=0;
global.antResultatsRendre=()=>{ nResRendus++; };
global.rechSpecDe=()=>RECH.spec;     // 43-rapport-recherche.js, absent de ce banc
global.rechEsc=String;               // 40-cahier.js, absent de ce banc

charger("42-recherche.js");
{ const ctl=rechControler; global.rechControler=async()=>{ enControle=true; try{ return await ctl(); }finally{ enControle=false; } }; }

const raz=()=>{ LANCES=[]; FINES=[]; SUIVIS=[]; ACCORDS=[]; DEMANDES=[]; ORDRE=[]; surSuivi=null; nConfirm=0; nPrepare=0; };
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
  rechReglages("rapide");
  verifie("rapide : bande élargie à 0,75–1,3 fois la bande visée", proche(ANT.bande.f1, RECH.spec.f1*0.75, 1)&&proche(ANT.bande.f2, RECH.spec.f2*1.3, 1));
  { const g=RECH.spec.f1; RECH.spec.f1=0; ANT.bande.f2=2.85e9; rechReglages("rapide"); RECH.spec.f1=g; }   // le pas, à une bande connue
  verifie("rapide : arrêt −25 dB, champ lointain allumé (efficacité demandée), garde-fou au modèle", ANT.arret.energie===-25&&ANT.arret.nmax===0&&ANT.nf2ff.actif===true);
  verifie("rapide : pas d'air λ/12 à f2 (8,766 mm), fond λ/12/√4,4 (4,179 mm)", proche(ANT.maillage.res_air,8.7659,1e-3)&&
          proche(ANT.maillage.res_die,4.179,1e-3)&&ANT.maillage.tiers===true, JSON.stringify(ANT.maillage));
  { const g=RECH.spec.rendement_db; RECH.spec.rendement_db=null; rechReglages("rapide"); RECH.spec.rendement_db=g; }
  verifie("rapide : pas d'efficacité demandée, champ lointain éteint", ANT.nf2ff.actif===false);
  rechReglages("complet");
  verifie("complet : l'efficacité est lue dans la bande demandée ; rapide : à la résonance", ANT.nf2ff.cible===true&&(rechReglages("rapide"), ANT.nf2ff.cible===false)&&(rechReglages("complet"), true));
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
  verifie("sans 45-carte-reelle.js : pas de vérification réelle, et la raison est dite", e.reelle===null&&/pas installée/.test(e.reelle_raison)&&
          /Vérification sur la carte réelle : NON faite — .*pas installée/.test(SUIVI.innerHTML), e.reelle_raison);
  verifie("budget_s = 0 : rien n'est chiffré au lancement, rien n'est réduit", nPrepare===0&&e.plan.essais===20&&e.plan.finalistes===5&&
          e.plan.reduit===false&&e.plan.demandes.essais===20&&e.plan.demandes.finalistes===5&&/^Sans limite de temps/.test(e.plan.texte), e.plan.texte);
  verifie("20 essais rapides, tous notés", e.essais.length===20&&e.essais.every(x=>x.rapide));
  verifie("19 lancés en rapide (c03 refusé à la pose), 5 en complet", LANCES.filter(l=>!l.complet).length===19&&
          LANCES.filter(l=>l.complet).length===5, LANCES.length);
  verifie("un essai refusé à la pose est noté et n'arrête rien", e.essais[2].rapide.erreur==="le motif sort de la zone"&&
          e.essais[2].rapide.note===RECH_NOTE_NULLE&&e.essais[3].rapide.erreur===null);
  verifie("un calcul échoué est noté et n'arrête rien", /^echoue — le solveur a divergé$/.test(e.essais[6].rapide.erreur)&&e.essais[7].rapide.resume.f0>0);
  verifie("phase rapide lancée aux réglages rapides", LANCES.filter(l=>!l.complet).every(l=>l.reglages.a.energie===-25&&l.reglages.n.actif&&l.reglages.m.res_air>0));
  verifie("phase complète lancée aux réglages d'usine", LANCES.filter(l=>l.complet).every(l=>l.reglages.a.energie===-40&&l.reglages.n.actif&&l.reglages.m.res_air===0));
  const notes=e.essais.map(x=>x.rapide.note);
  const attendu=e.essais.map((x,i)=>i).filter(i=>!e.essais[i].rapide.erreur).sort((a,b)=>notes[b]-notes[a]).slice(0,5).map(i=>e.essais[i].cand.id);
  verifie("le mieux noté en rapide est le candidat centré (c10)", attendu[0]==="c10", attendu.join(" "));
  verifie("les 5 finalistes sont les 5 mieux notés, dans l'ordre", e.finalistes.length===5&&
          e.finalistes.map(x=>x.cand.id.replace("r","")).join()===attendu.join(), ids(e.finalistes));
  verifie("les finalistes sont c06, c08, c09, c10, c12 : c11, que la zone ne laisse pas réaccorder, n'en est pas", e.finalistes.map(x=>x.cand.id.slice(0,3)).sort().join()==="c06,c08,c09,c10,c12", ids(e.finalistes));
  verifie("un essai réaccordable est jugé sur le creux de son S11 : (voulu − creux) − 25·|f0−fc|/fc",
          proche(e.essais[5].rapide.note, (SPEC.s11_db-e.essais[5].rapide.resume.s11_min_db)-25*Math.abs(e.essais[5].rapide.resume.f0-FC)/FC, 1e-9), e.essais[5].rapide.note);
  { /* 4,4–5 GHz, mesuré : le creux de −55 dB ne tenait que −9,5 dB sur la bande, celui de −23 en tenait −11,9 */
    const f=(creux, pot)=>{ const x={cand:{id:"c", cotes:{cc:1}}, rapide:{note:-7, resume:{f0:FC, s11_min_db:creux, potentiel_db:pot}}}; rechJugerCreux(x); return x.rapide.note; };
    verifie("finalistes : la bande tenue une fois recentrée passe devant la profondeur du creux", f(-23.5, -11.9)>f(-55.1, -9.5), f(-23.5, -11.9)+" / "+f(-55.1, -9.5)); }
  { const x={cand:{id:"c01"}, rapide:{note:-7, resume:{f0:FC*1.1, s11_min_db:-5}}}; rechJugerCreux(x);
    verifie("… un creux qui ne tient pas le S11 demandé (−5 dB) ne change pas la note", x.rapide.note===-7); }
  verifie("… un essai non réaccordable (c11) garde sa note sur la bande, plus basse", e.essais[10].rapide.note<0&&e.essais[10].rapide.note<e.essais[19].rapide.note, e.essais[10].rapide.note);
  verifie("chaque réaccord avec f0 mesurée et f cible ; les 5 finalistes réaccordés", ACCORDS.every(a=>a[2]===FC&&a[1]>2e9)&&
          e.finalistes.filter(x=>/r$/.test(x.cand.id)).length===5, ACCORDS.length);
  verifie("chaque finaliste garde son essai rapide, son résultat et son dessin", e.finalistes.every(x=>x.rapide&&x.complet&&
          x.complet.resultat&&x.complet.resultat.nf2ff&&x.complet.dessin&&x.complet.dessin.el[0].id===x.cand.id&&x.complet.dessin.ports));
  verifie("le résumé porte les neuf grandeurs du contrat", Object.keys(e.finalistes[0].complet.resume).join()===
          "f0,s11_min_db,s11_pire_db,bp_f1,bp_f2,rendement,dmax_dbi,gain_dbi,gain_realise_dbi,recentre,tolerance,diag");
  verifie("… et le carnet de débogage du calcul", Array.isArray(e.finalistes[0].complet.resume.diag.lignes)&&e.finalistes[0].complet.resume.diag.cuivre_ignore===0);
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
  console.log("5 bis. Un grand réaccord se revérifie par un second essai rapide");
  {
    const cands=global.rechCandidats, accorder=global.rechAccorder, spec=Object.assign({}, RECH.spec);
    /* 20 % trop bas ; la loi du réaccord sort de sa plage : l'antenne bouge moitié plus que prévu */
    let depart=0.8;
    global.rechCandidats=()=>[{id:"c01", techno:"fil", motif:"m1", nom:"Candidat c01", cotes:{L:20}, accord:"L", note:"", f0:FC*depart, profondeur:25}];
    global.rechAccorder=(cand, f0, fcible)=>Object.assign({}, cand, {id:cand.id+"r", cotes:{L:cand.cotes.L*f0/fcible}, f0:cand.f0*Math.pow(fcible/f0, 1.5)});
    Object.assign(RECH.spec, {essais:1, finalistes:1});
    const liste=()=>LANCES.slice(0, 3).map(l=>l.cand.id+(l.complet?" complet":" rapide")).join();
    raz(); await rechLancer(true);
    let x=RECH.etat.finalistes[0];
    verifie("réaccordé de 25 % : mesuré une seconde fois, réaccordé depuis cette mesure, PUIS simulé en entier",
            liste()==="c01 rapide,c01v rapide,c01r complet"&&Math.abs(LANCES[2].cand.f0/FC-1)<Math.abs(LANCES[1].cand.f0/FC-1)&&x.revoir===undefined, liste());
    depart=0.95; raz(); await rechLancer(true);
    verifie("réaccordé de 5 % : pas de second essai", liste().startsWith("c01 rapide,c01r complet"), liste());
    depart=0.8; raz(); surSuivi=async k=>{ if(k===2){ photo=STOCK["antenne.recherche.etat"]; return "mort"; } };
    await rechLancer(true);
    const suivie=JSON.parse(photo).tache;
    COURANT={cand:LANCES[1].cand, complet:false}; STOCK["antenne.recherche.etat"]=photo;
    RECH.etat=null; RECH.carte=null; CON.elements=[]; raz();
    (ECOUTE.DOMContentLoaded||[]).forEach(f=>f());
    await attendre();
    verifie("coupée pendant le second essai : repris sans être relancé, ni pris pour la simulation complète",
            SUIVIS[0]===suivie&&LANCES[0].complet&&LANCES[0].cand.id==="c01r"&&RECH.etat.phase==="fini", JSON.stringify([SUIVIS[0], suivie, liste()]));
    global.rechCandidats=cands; global.rechAccorder=accorder; Object.assign(RECH.spec, spec);
  }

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
  { /* Un port en court-circuit : l'essai est REFAIT une fois, maille du diélectrique divisée par deux. */
    const src=fs.readFileSync(path.join(JS, "16-resultats.js"), "utf8");
    (0, eval)(src.slice(src.indexOf("const ANT_SEUIL_RESONANCE_DB"), src.indexOf("/* Ce que l'avis dit quand rien ne résonne")).replace(/^const /gm, "var "));
    const suivre=global.oeSuivre, preparer=global.oePreparer, court=r=>Object.assign(r, {s11_db:r.f.map(()=>-0.01), f0:r.f[r.f.length-1], s11_min_db:-0.01, z0_re:0.02, z0_im:3.4});
    global.oePreparer=async()=>({estimation:{duree_s:30}, resolution:{die:0.7}});
    for(const [nom, tenace] of [["levé", false], ["non levé", true]]){
      RECH.etat={phase:"rapide", essais:[], finalistes:[], k:0, tache:null}; LANCES=[];
      global.oeSuivre=async()=>{ ANT.tache.etat="fini";
                                 ANT.resultat={f:[2.3e9, 2.4e9, 2.44e9, 2.48e9, 2.6e9], s11_db:[-1, -8, -15, -8, -1], f0:2.44e9, s11_min_db:-15, z0_re:45, z0_im:5};
                                 if(tenace||LANCES.length===1)court(ANT.resultat); return ANT.tache; };
      const f=await rechCalcul(async()=>{ POSE={id:"c01"}; ANT.maillage.res_die=0; }, "rapide");
      verifie("court-circuit au port : essai refait une fois, maille 0,35 mm ("+nom+")",
              LANCES.length===2&&LANCES[1].reglages.m.res_die===0.35&&/0,35 mm/.test(f.resume.repris)&&
              (tenace?f.resume.panne==="court"&&/sans le lever/.test(f.resume.repris):!f.resume.alerte&&/levé$/.test(f.resume.repris)), JSON.stringify(f.resume));
    }
    { const carte0=RECH.carte, cible0=ANT.nf2ff.cible; RECH.carte={L:20, W:20}; ANT.nf2ff.cible=true;
      RECH.etat={phase:"rapide", essais:[], finalistes:[], k:0, tache:null}; LANCES=[];
      global.oeSuivre=async()=>{ ANT.tache.etat="fini"; ANT.resultat={f:[2.2e9, 2.35e9, 2.5e9], s11_db:[-1, -15, -1], f0:2.35e9, s11_min_db:-15, z0_re:45, z0_im:5}; return ANT.tache; };
      const fp=await rechCalcul(async()=>{ POSE={id:"c01"}; }, "complet");
      verifie("très petite carte : le calcul rend ses fréquences relevées de 4 %, le rayonnement demandé 4 % plus bas",
              proche(fp.resume.f0, 2.444e9, 1e3)&&fp.resume.correction_f===1.04&&proche(ANT.nf2ff.cible, 1/1.04, 1e-9), JSON.stringify([fp.erreur, fp.resume&&fp.resume.f0]));
      RECH.carte=carte0; ANT.nf2ff.cible=cible0; }
    /* Le contrôle AVANT le calcul : la maille s'affine tant que le modèle annonce des ponts, les avis graves sont gardés. */
    let ponts=2;
    global.oePreparer=async()=>({estimation:{duree_s:30}, resolution:{die:ANT.maillage.res_die||0.8},
                                 ponts_maille:ANT.maillage.res_die&&ANT.maillage.res_die<=0.25?[]:new Array(ponts).fill({}),
                                 avis:[{rang:"grave", titre:"Le port 1 est court-circuite par le cuivre qu'il traverse"}, {rang:"info", titre:"rien"}]});
    global.oeSuivre=async()=>{ ANT.tache.etat="fini"; ANT.resultat={f:[2.3e9, 2.4e9, 2.44e9, 2.48e9, 2.6e9], s11_db:[-1, -8, -15, -8, -1], f0:2.44e9, s11_min_db:-15, z0_re:45, z0_im:5}; return ANT.tache; };
    RECH.etat={phase:"rapide", essais:[], finalistes:[], k:0, tache:null}; LANCES=[];
    const fc=await rechCalcul(async()=>{ POSE={id:"c01"}; ANT.maillage.res_die=0; }, "rapide");
    verifie("contrôle avant calcul : maille affinée deux fois (0,8 → 0,2 mm), un seul calcul lancé, avis grave gardé",
            LANCES.length===1&&LANCES[0].reglages.m.res_die===0.2&&/affinée à 0,2 mm/.test(fc.resume.controle)&&
            !/restent soudés/.test(fc.resume.controle)&&/court-circuite par le cuivre/.test(fc.resume.controle), fc.resume.controle);
    /* Un via à 0,9 mm de la ligne la plus proche (rayon 0,3) : la maille se resserre jusqu'à ce qu'une ligne tombe à moins de deux rayons. */
    const grille=pas=>({x:[0, 1, 2, 3, 4].map(i=>i*pas), y:[0, 1]}), via={x:3.9, y:0, r:0.3};
    let dessin=[via];
    global.oePreparer=async()=>(ANT.modele={estimation:{duree_s:30}, resolution:{die:ANT.maillage.res_die||3}, maillage:grille(ANT.maillage.res_die||3), vias:dessin});
    ANT.maillage.res_die=0;
    const cv=await rechControler();
    verifie("contrôle avant calcul : un via oublié entre deux lignes resserre la maille, par pas de 10 %, et c'est dit",
            ANT.maillage.res_die===2.1&&rechViasPerdus(ANT.modele)===0&&/resserrée à 2,1 mm/.test(cv)&&!/restent ignorés/.test(cv), [ANT.maillage.res_die, cv]);
    dessin=[Object.assign({}, via, {x:50})]; ANT.maillage.res_die=0;
    const cw=await rechControler();
    RECH.carte=RECH.carte||{}; const lv=rechJournalLigne("rapide", {id:"c", motif:"ifa"}, {resume:{}}, {f:[], s11_db:[]});
    verifie("… un via qui résiste est dit, et la ligne du journal le porte", /1 via\(s\) restent ignorés/.test(cw)&&lv.vias_perdus===1&&lv.v===3, [cw, lv.vias_perdus]);
    ANT.modele.maille=7;
    verifie("… la ligne porte la maille que le MOTEUR annonce, et reste en v 3 (ignorée) quand un exécutable plus ancien n'en dit rien",
            rechJournalLigne("rapide", {id:"c", motif:"ifa"}, {resume:{}}, {f:[], s11_db:[]}).v===7&&lv.v===3);
    dessin=Array(41).fill(Object.assign({}, via, {x:50})); ANT.maillage.res_die=0;
    await rechControler();
    verifie("… et une carte aux nombreux vias garde sa maille", ANT.maillage.res_die===0);
    /* la ligne 50 Ω à 0,21 mm d'une masse « mixte » (elle porte le pied de l'antenne) : une seule ligne de grille dans l'écart les soude */
    (0, eval)(/function mdlDansPoly[\s\S]*?\n}/.exec(require("fs").readFileSync(require("path").join(__dirname, "..", "js", "02-modele.js"), "utf8"))[0]);
    const pave=(x1, y1, x2, y2)=>[[x1, y1], [x2, y1], [x2, y2], [x1, y2]], cu=[{couche:"Top", polys:[{o:pave(29.5, 3.7, 30.5, 23.5)}, {o:pave(11, 23.2, 11.25, 32)}, {o:pave(0.3, 0.3, 59.7, 24), t:[pave(29.29, 3.5, 30.71, 24)], mixte:true}]}];
    const gx=die=>die>1.5?[11.1, 29.205, 29.345, 29.672, 30, 30.28, 30.423, 30.655, 30.795]:[11.1, 29.287, 29.495, 29.649, 30, 30.28, 30.423, 30.655, 30.795];
    global.oePreparer=async()=>{ const die=(ANT.maillage.res_die||1.8)*(ANT.maillage.facteur||1); return ANT.modele={estimation:{duree_s:30}, resolution:{die:die}, maillage:{x:gx(die), y:[5, 10, 15, 20, 23.4, 28]}, cuivre:cu}; };
    ANT.maillage.res_die=0;
    const cs=await rechControler();
    verifie("contrôle avant calcul : la ligne soudée à la masse par la grille est vue, la maille se resserre juste assez, le pied posé sur la masse ne compte pas",
            /resserrée à 1,44 mm.*soudant la ligne à la masse$/.test(cs)&&rechSoudures(ANT.modele)===0&&ANT.maillage.res_die===1.44, [cs, ANT.maillage.res_die]);
    ANT.maillage.res_die=3.6; ANT.maillage.facteur=0.5;
    await rechControler();
    verifie("… en calcul fin, le facteur n'est pas compté deux fois", ANT.modele.resolution.die===1.44, ANT.modele.resolution.die);
    ANT.maillage.res_die=0; ANT.maillage.facteur=0;
    delete ANT.modele;
    global.oeSuivre=suivre; global.oePreparer=preparer; delete global.antResonance; LANCES=[];
  }
  RECH.spec.s11_db=-12;                                  // le cahier des charges a changé depuis l'arrêt
  raz(); surSuivi=async k=>{ if(k===3){ await rechArreter(); return "arrete"; } };
  await rechLancer(true);
  surSuivi=null; RECH.spec.s11_db=-10; raz();
  await rechLancer();
  verifie("cahier des charges changé après un arrêt : recherche neuve, pas une reprise", RECH.etat.phase==="fini"&&LANCES.filter(l=>!l.complet).length===19);
  { /* la page rechargée relit la zone avec un `ligne:null` de plus et ses clés dans un autre ordre (rechReposer) */
    const etat0=RECH.etat, zone0=RECH.zone, V0=global.V, actif0=CON.actif, revenue0=RECH_C.revenue, carte0=RECH.carte;
    const la={h:0, x1:1, y1:2, x2:3, y2:4};
    RECH.etat={phase:"arrete", signature:JSON.stringify([la, RECH.spec]), carte_id:"id0"}; RECH.carte=RECH.carte||{};
    RECH.zone={x1:1, y1:2, x2:3, y2:4, h:0, ligne:null}; RECH_C.revenue=null; CON.actif=false; global.V={modele:null};
    verifie("zone relue du stockage, clés rangées autrement : la recherche arrêtée se reprend", rechInachevee()===true);
    global.V={modele:{nets:[]}};
    verifie("… pas si la carte rouverte est une autre", rechInachevee()===false);
    RECH.etat.carte_id=rechEmpreinte(rechCarteCapturer());
    verifie("… et oui si c'est la même", rechInachevee()===true);
    { const derouler=global.rechDerouler, capturer=global.rechReelleCapturer; let mis=0;
      global.rechDerouler=async()=>{}; global.rechReelleCapturer=()=>{ mis++; return true; }; RECH_C.deReelle=null;
      await rechLancer();
      verifie("… la carte rouverte est remise de côté pour la vérification réelle", mis===1&&RECH_C.deReelle===true);
      global.rechDerouler=derouler; global.rechReelleCapturer=capturer; }
    RECH.zone.x2=5;
    verifie("… plus si la zone a bougé", rechInachevee()===false);
    RECH.etat=etat0; RECH.zone=zone0; RECH.carte=carte0; global.V=V0; CON.actif=actif0; RECH_C.revenue=revenue0; }

  /* ----------------------------------------------------------------------- */
  console.log("7. Le devis");
  let d=await rechChiffrer();
  verifie("20×30 s + 5×200 s = 1600 s", d.rapide_s===600&&d.complet_s===1000&&d.total_s===1600, JSON.stringify([d.rapide_s,d.complet_s]));
  verifie("dit comme une estimation ; sans limite de temps, pas d'avertissement", /estimation/.test(d.texte)&&/Sans limite de temps/.test(d.texte)&&
          d.plan.reduit===false&&d.plan.essais===20, d.texte);
  RECH.spec.budget_s=900;
  d=await rechChiffrer();
  verifie("900 s pour 1600 s : le devis rend le plan réduit (5 essais, 3 finalistes, 750 s)", d.plan.essais===5&&d.plan.finalistes===3&&d.plan.reduit&&
          d.total_s===750&&d.rapide_s===150&&d.complet_s===600&&/réduit à 5 essai/.test(d.texte), d.texte);
  DUREE={rapide:40, complet:60};
  d=await rechChiffrer();
  verifie("20×40 + 5×60 = 1100 s > 15 min : 15 essais, les 5 finalistes gardés", d.total_s===900&&d.plan.essais===15&&d.plan.finalistes===5, d.texte);
  DUREE={rapide:30, complet:60};
  d=await rechChiffrer();
  verifie("900 s tout juste : rien n'est réduit", d.total_s===900&&d.plan.reduit===false&&/suffit/.test(d.texte)&&!/ATTENTION/.test(d.texte), d.texte);
  RECH.spec.budget_s=0;
  raz(); await rechChiffrer();
  verifie("le chiffrage ne lance rien", LANCES.length===0&&SUIVIS.length===0);
  { /* ESSAIS, FINALISTES, TEMPS : 30 s l'essai rapide, 60 s le complet, chiffrés juste au-dessus */
    const s=RECH.spec, n0=nPrepare, vu=()=>[s.essais, s.finalistes, s.budget_s].join();
    s.budget_s=900; s.essais=10; let t=await rechEffortSuivre("essais");
    verifie("20 → 10 essais : le temps descend à 10 min, rien n'est réduit", vu()==="10,5,600"&&/suffit : 10 essai/.test(t)&&/essais rapides ≈ 5 min, finalistes ≈ 5 min\.$/.test(t), vu()+" "+t);
    s.finalistes=8; await rechEffortSuivre("finalistes");
    verifie("5 → 8 finalistes : 13 min", vu()==="10,8,780", vu());
    s.budget_s=1800; await rechEffortSuivre("budget_min");
    verifie("30 min : 44 essais, les 8 finalistes gardés", vu()==="44,8,1800", vu());
    s.budget_s=300; await rechEffortSuivre("budget_min");
    verifie("5 min : essais et finalistes descendent, et cela tient", s.essais*30+s.finalistes*60<=300&&s.essais>=3&&s.finalistes<8, vu());
    s.budget_s=500; await rechEffortSuivre("budget_min");
    verifie("500 s : le temps qui reste va aux essais (moins d'un essai perdu)", s.essais*30+s.finalistes*60<=500&&s.essais*30+s.finalistes*60>470, vu());
    s.budget_s=1800; await rechEffortSuivre("budget_min");
    verifie("… et remontent avec le temps", vu()==="44,8,1800", vu());
    s.essais=2; await rechEffortSuivre("essais");
    verifie("moins d'essais que de finalistes : ils descendent avec, 3 min", vu()==="2,2,180", vu());
    s.essais=20; s.budget_s=0; t=await rechEffortSuivre("essais");
    verifie("sans limite de temps : le temps reste à 0, la durée est dite", vu()==="20,8,0"&&/Sans limite de temps.*18 min/.test(t), vu()+" "+t);
    s.budget_s=900; s.essais=10; const a=rechEffortSuivre("essais"); s.budget_s=1800; await rechEffortSuivre("budget_min");
    verifie("deux saisies de suite : la dernière décide", await a===null&&vu()==="44,8,1800", vu());
    s.f1-=1e6; t=await rechEffortSuivre("essais"); s.f1+=1e6;
    verifie("bande changée, écran à perdre : rien n'est posé d'office, « Chiffrer » est demandé", /Chiffrer/.test(t)&&nPrepare===n0&&vu()==="44,8,1800", t);
    Object.assign(s, {essais:20, finalistes:5, budget_s:300}); RECH_C.menant=null; await rechEffortSuivre();
    verifie("ouverture, 20 essais en 5 min : ils ne vont pas ensemble, le temps suit (15 min)", vu()==="20,5,900", vu());
    s.budget_s=3600; await rechEffortSuivre();
    verifie("ouverture, temps large : rien ne bouge", vu()==="20,5,3600", vu());
    Object.assign(s, {essais:20, finalistes:5, budget_s:0});
  }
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

  /* ----------------------------------------------------------------------- */
  console.log("8. Le réseau d'adaptation, contre le calcul analytique");
  const W=2*Math.PI*FC, cinv=z=>{ const m=z[0]*z[0]+z[1]*z[1]; return [z[0]/m,-z[1]/m]; };
  /* Le S11 (dB) d'une charge R+jX derrière les éléments RENDUS (valeurs arrondies), de l'antenne
     vers la source, recalculé ici sans rien reprendre de 42-recherche.js. */
  function s11Avec(els,R,X,R0,w){
    let z=[R,X];
    els.forEach(el=>{
      const x=el.type==="L"?(w||W)*el.valeur*1e-9:-1/((w||W)*el.valeur*1e-12);       // la réactance de l'élément
      if(el.pos==="serie")z=[z[0],z[1]+x];
      else{ const y=cinv(z); z=cinv([y[0],y[1]-1/x]); }
    });
    return 20*Math.log10(Math.hypot(z[0]-R0,z[1])/Math.hypot(z[0]+R0,z[1]));
  }
  const E24=v=>[1, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2, 2.2, 2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1].some(m=>[0.1, 1, 10, 100].some(d=>proche(v, m*d, 1e-6)));
  const val=(el,type,v)=>el.type===type&&Math.abs(Math.log(el.valeur/v))<0.12&&E24(el.valeur)&&el.unite===(type==="L"?"nH":"pF");
  // 20 + j0 Ω sous 50 Ω : R < R0, série côté antenne ; |x| = √(20·30) = 24,4949 Ω, |b| = √(30/20)/50 = 24,4949 mS
  let a=rechAdapter(charge(20,0,50),SPEC.f1,SPEC.f2), el=a.reseau.elements;
  const x20=Math.sqrt(600), b20=Math.sqrt(1.5)/50;
  verifie("20 Ω : deux éléments, série côté antenne puis parallèle côté source", el.length===2&&el[0].pos==="serie"&&el[1].pos==="parallele"&&
          /^[LC] série \+ [LC] parallèle$/.test(a.reseau.topologie)&&el[0].type!==el[1].type, a.reseau.topologie);
  verifie("20 Ω : L et C sont ceux du calcul, en valeurs E24 (1,597 nH + 1,597 pF, ou 2,661 pF + 2,661 nH)", el[0].type==="L"?
          val(el[0],"L",x20/W*1e9)&&val(el[1],"C",b20/W*1e12):
          val(el[0],"C",1/(W*x20)*1e12)&&val(el[1],"L",1/(W*b20)*1e9), JSON.stringify(el));
  verifie("20 Ω : S11 adapté sous −24 dB au centre de bande (rendu, et recalculé ici avec les valeurs arrondies)",
          a.s11_db.length===81&&a.s11_db[40]<-24&&s11Avec(el,20,0,50)<-24, a.s11_db[40]+" / "+s11Avec(el,20,0,50));
  verifie("20 Ω : pire S11 brut −7,36 dB, l'adapté est celui de la courbe rendue et bien meilleur", proche(a.reseau.s11_pire_db_brut,20*Math.log10(30/70),1e-9)&&
          a.s11_pire_db===rechPireS11({f:charge(20,0,50).f,s11_db:a.s11_db},SPEC.f1,SPEC.f2)&&a.s11_pire_db<-25, a.s11_pire_db);
  verifie("les éléments varient avec f : à −200 MHz le S11 adapté remonte, et vaut celui du réseau à cette fréquence", a.s11_db[0]>a.s11_db[40]+20&&
          proche(a.s11_db[0],s11Avec(el,20,0,50,2*Math.PI*(FC-200e6)),0.05), a.s11_db[0]+" / "+s11Avec(el,20,0,50,2*Math.PI*(FC-200e6)));
  verifie("R0 retiré du résultat lui-même (50 Ω), Z et f de calcul dits", proche(a.reseau.z0,50,1e-9)&&a.reseau.f===FC&&a.reseau.z[0]===20&&a.reseau.z[1]===0);
  // 100 − j50 Ω : R > R0, parallèle côté antenne. G = 8 mS, B = +4 mS ; b = ±√(G(G0−G)) − B = +5,798 / −13,798 mS ; x = ±50·√1,5 = ±61,237 Ω
  a=rechAdapter(charge(100,-50,50),SPEC.f1,SPEC.f2); el=a.reseau.elements;
  const q100=Math.sqrt(0.008*0.012), x100=50*Math.sqrt(1.5);
  verifie("100 − j50 Ω : parallèle côté antenne puis série côté source", el.length===2&&el[0].pos==="parallele"&&el[1].pos==="serie"&&
          /^[LC] parallèle \+ [LC] série$/.test(a.reseau.topologie), a.reseau.topologie);
  verifie("100 − j50 Ω : L et C sont ceux du calcul, en valeurs E24 (0,378 pF + 3,991 nH, ou 4,724 nH + 1,064 pF)", el[0].type==="C"?
          val(el[0],"C",(q100-0.004)/W*1e12)&&val(el[1],"L",x100/W*1e9):
          val(el[0],"L",1/(W*(q100+0.004))*1e9)&&val(el[1],"C",1/(W*x100)*1e12), JSON.stringify(el));
  verifie("100 − j50 Ω : S11 adapté sous −24 dB au centre (rendu et recalculé), brut −6,99 dB", a.s11_db[40]<-24&&s11Avec(el,100,-50,50)<-24&&
          proche(a.reseau.s11_pire_db_brut,20*Math.log10(Math.hypot(50,50)/Math.hypot(150,50)),1e-9), a.s11_db[40]+" / "+s11Avec(el,100,-50,50));
  a=rechAdapter(charge(50,0,50),SPEC.f1,SPEC.f2);
  verifie("50 Ω déjà adaptée : aucun élément, et c'est dit ; S11 sous −24 dB partout", a.reseau.elements.length===0&&/déjà adaptée/.test(a.reseau.topologie)&&
          a.s11_db.every(v=>v<-24)&&a.s11_pire_db<-24, JSON.stringify(a.reseau));
  a=rechAdapter(charge(50,30,50),SPEC.f1,SPEC.f2); el=a.reseau.elements;
  verifie("50 + j30 Ω : un seul élément, une capacité série de 1/(ω·30) = 2,173 pF", el.length===1&&el[0].pos==="serie"&&val(el[0],"C",1/(W*30)*1e12)&&
          a.s11_db[40]<-24, JSON.stringify(el));
  a=rechAdapter(charge(30,10,75),SPEC.f1,SPEC.f2);
  verifie("port à 75 Ω : la référence est lue dans le résultat, l'adaptation se fait sur 75 Ω", proche(a.reseau.z0,75,1e-9)&&
          s11Avec(a.reseau.elements,30,10,75)<-24&&s11Avec(a.reseau.elements,30,10,50)>-20, a.reseau.z0);
  /* antenne qui ne tient pas la bande : 20 Ω et une réactance qui file avec la fréquence */
  { const f=[], zr=[], zi=[], re=[], im=[], db=[], fc=(SPEC.f1+SPEC.f2)/2, B=SPEC.f2-SPEC.f1;
    for(let i=0;i<=80;i++){ const x=SPEC.f1-B/2+i*B/40, X=30*(x-fc)/(B/2), d=70*70+X*X, a=((20-50)*70+X*X)/d, b=(X*70-X*(20-50))/d; f.push(x); zr.push(20); zi.push(X); re.push(a); im.push(b); db.push(10*Math.log10(a*a+b*b)); }
    const w=rechAdapter({f:f, z_re:zr, z_im:zi, s11_re:re, s11_im:im, s11_db:db}, SPEC.f1, SPEC.f2), s=w.s11_db, k=x=>f.reduce((m, v, i)=>Math.abs(v-x)<Math.abs(f[m]-x)?i:m, 0);
    /* accord exact au centre : 20 + jX devient 50 Ω, |Γ| = 30/√(40²+30²) au bord, −4,4 dB */
    verifie("réseau réglé sur toute la bande, non au centre : le pire S11 y gagne, le centre y perd", w.s11_pire_db<-5.2&&s[k(fc)]>-30&&w.reseau.elements.length===2, w.s11_pire_db+" / "+s[k(fc)]); }
  /* la carte de 20 × 20 mm : l'idéal y posait 9,99 pF et 0,01 pF pour 0,4 dB */
  { const v=[]; for(const R of [8, 20, 35, 60, 200])for(const X of [-60, -5, 0, 20, 90])v.push(...rechAdapter(charge(R,X,50),SPEC.f1,SPEC.f2).reseau.elements);
    verifie("tous les composants proposés s'achètent : série E24, 0,2 à 100 pF et 0,6 à 120 nH", v.length>20&&v.every(e=>E24(e.valeur)&&(e.type==="C"?e.valeur>=0.2&&e.valeur<=100:e.valeur>=0.6&&e.valeur<=120)), JSON.stringify(v)); }
  global.rechNb=v=>String(+(+v).toFixed(2)).replace(".", ",");
  { /* LE RÉSEAU AUX EMPLACEMENTS : une antenne de 15 + j20 Ω vue au bout de 15 mm de ligne, trois composants en chemin. */
    const Z0=54, E=2.9, eeff=Math.sqrt(E), t=(f, l)=>Math.tan(2*Math.PI*f*eeff*l*1e-3/299792458), mul=(a, b)=>[a[0]*b[0]-a[1]*b[1], a[0]*b[1]+a[1]*b[0]];
    const lig=(z, f, l)=>{ const n=[z[0], z[1]+Z0*t(f, l)], d=cinv([Z0-z[1]*t(f, l), z[0]*t(f, l)]); return mul(mul([Z0, 0], n), d); };
    const f=[], zr=[], zi=[], db=[], places=[{ref:"C1", pos:"parallele", d:5}, {ref:"R1", pos:"serie", d:8}, {ref:"C2", pos:"parallele", d:11}], lieu={places:places, z0:Z0, eeff:E, r0:50};
    const S=z=>20*Math.log10(Math.hypot(z[0]-50, z[1])/Math.hypot(z[0]+50, z[1])), ant=x=>[15, 20+40*(x-FC)/FC];
    for(let i=0; i<=80; i++){ const x=FC-200e6+i*5e6, z=lig(ant(x), x, 15); f.push(x); zr.push(z[0]); zi.push(z[1]); db.push(S(z)); }
    const r={f:f, z_re:zr, z_im:zi, s11_db:db}, b=rechAdapterPlaces(r, SPEC.f1, SPEC.f2, lieu, -10), els=b.reseau.elements, de=n=>els.find(e=>e.ref===n);
    /* la même chaîne, refaite ici : antenne, 4 mm, C2, 3 mm, R1, 3 mm, C1, 5 mm, port */
    const chaine=function(x, esl){
      const w=2*Math.PI*x, el=n=>{ const e=de(n); return !e?null:e.type==="R"?[0, w*esl]:e.type==="L"?[w*e.valeur*1e-9/40, w*(e.valeur*1e-9+esl)]:[0.3, w*esl-1/(w*e.valeur*1e-12)]; };
      const par=(z, e)=>{ if(!e)return z; const a=cinv(z), c=cinv(e); return cinv([a[0]+c[0], a[1]+c[1]]); };
      let z=par(lig(ant(x), x, 4), el("C2")); z=lig(z, x, 3); const s=el("R1"); z=[z[0]+s[0], z[1]+s[1]];
      return S(lig(par(lig(z, x, 3), el("C1")), x, 5));
    };
    verifie("réseau aux emplacements : la courbe rendue est la pire des trois selfs parasites, recalculée ici", [20, 40, 60].every(i=>proche(b.s11_db[i], Math.max(...[0, 0.3e-9, 0.5e-9].map(e=>chaine(f[i], e))), 0.02)),
            [20, 40, 60].map(i=>b.s11_db[i]+" / "+Math.max(...[0, 0.3e-9, 0.5e-9].map(e=>chaine(f[i], e)))).join(" ; "));
    verifie("réseau aux emplacements : il tient la demande que l'antenne seule ne tient pas, chaque composant à son repère", b.s11_pire_db<-10&&b.reseau.s11_pire_db_brut>-10&&!!de("R1")&&
            els.length+b.reseau.vides.length===3&&els.filter(e=>e.type!=="R").every(e=>E24(e.valeur))&&b.reseau.pertes_db>0, JSON.stringify(b.reseau.elements));
    verifie("… et se lit comme une liste de courses", /^(C2 = .*, )?R1 = [\d,]+ (Ω|nH|pF)/.test(rechReseauDit(b.reseau))&&(!b.reseau.vides.length||/ne rien monter/.test(rechReseauDit(b.reseau))), rechReseauDit(b.reseau));
    const n=rechResume(Object.assign({nf2ff:{rendement:0.8}, f0:FC, s11_min_db:-5}, r), SPEC, lieu);
    verifie("jugé avec ses pertes : le rendement les compte", n.s11_pire_db===rechAdapterPlaces(r, SPEC.f1, SPEC.f2, lieu, SPEC.s11_db).s11_pire_db&&n.rendement<0.8&&n.rendement>0.7, n.rendement);
    { /* conforme seule, au plus juste : une vraie 0 Ω la fait sortir, sauf si l'emplacement n'est pas là */
      const juste=function(X){ const o=[], p=[], q=[], g=[], R=typeof X==="function"?X:()=>[50, X]; f.forEach(x=>{ const z=lig(lig(R(x), x, 4), x, 11); o.push(z[0]); p.push(z[1]); q.push(S(z)); g.push(x); }); return {f:g, z_re:o, z_im:p, s11_db:q, f0:FC, s11_min_db:-12, nf2ff:{rendement:0.9}}; };
      const fiche=function(X){ const m=juste(X); return Object.assign({resultat:m, resume:rechResume(m, SPEC)}, rechNote(m, SPEC, "complet")); }, vieux=RECH.spec; RECH.spec=SPEC;
      const a=fiche(30), b=fiche(30), d=fiche(0), avant=a.conforme;
      verifie("conforme de peu : avec une vraie 0 Ω elle ne tient plus, le réseau la juge et la rattrape", avant&&rechAdapterFiche({}, a, lieu)&&a.resume.reseau.s11_pire_db_zero>SPEC.s11_db&&a.conforme&&a.resume.s11_pire_db<=SPEC.s11_db,
              [avant, b.resume.s11_pire_db, a.resume.reseau&&a.resume.reseau.s11_pire_db_zero, a.resume.s11_pire_db].join(" / "));
      verifie("… sans emplacement, ou avec de la marge : rien ne change", !rechAdapterFiche({}, b)&&!b.resume.reseau&&!rechAdapterFiche({}, d, lieu)&&!d.resume.reseau, d.resume.s11_pire_db);
      const pente=x=>[38, -10+700*(x-FC)/FC], c=fiche(pente), c0=fiche(pente), g=fiche(pente);
      verifie("conforme mais pas à ± 2 % en fréquence : le réseau qui y rapporte 1 dB est monté, sans perdre la conformité", c0.conforme&&rechFragile(c0)&&rechAdapterFiche({}, c, lieu)&&c.conforme&&c.resume.reseau.s11_pire_db_zero<=SPEC.s11_db&&
              c.resume.tolerance.s11_pire_db<=c0.resume.tolerance.s11_pire_db-1, JSON.stringify([c0.conforme, c0.resume.s11_pire_db, c0.resume.tolerance, c.resume.s11_pire_db, c.resume.tolerance, c.resume.reseau&&c.resume.reseau.s11_pire_db_zero]));
      verifie("… sans emplacement sur la carte : elle reste telle quelle", !rechAdapterFiche({}, g)&&!g.resume.reseau);
      RECH.spec=vieux; }
    verifie("antenne bonne telle quelle : R1 = 0 Ω, le reste vide", rechMonter({reelle:{resume:{}}, lieu:lieu})==="R1 = 0 Ω, C1 : ne rien monter, C2 : ne rien monter"&&rechMonter({reelle:{resume:{}}})==="");
    { /* la même antenne en maille plus fine : le pire des calculs, et un réseau qui les tient tous */
      const plus=x=>Object.assign({}, x, {z_im:x.z_im.map(v=>v+12), s11_db:x.s11_db.map(v=>v+2)}), d=Object.assign({}, r, {fins:[plus(r)]}), q=rechAdapterPlaces(d, SPEC.f1, SPEC.f2, lieu, SPEC.s11_db), seul=rechAdapterPlaces(r, SPEC.f1, SPEC.f2, lieu, SPEC.s11_db);
      verifie("`fins` : le S11 jugé est le pire des calculs", proche(rechPireS11(d, SPEC.f1, SPEC.f2), rechPireS11(r, SPEC.f1, SPEC.f2)+2, 1e-9));
      verifie("`fins` : le réseau est jugé sur tous les calculs, et choisi pour eux", q.s11_pire_db>=seul.s11_pire_db-1e-6&&q.s11_pire_db<=SPEC.s11_db&&JSON.stringify(q.reseau.elements)!==JSON.stringify(seul.reseau.elements), JSON.stringify([q.s11_pire_db, seul.s11_pire_db, q.reseau.elements, seul.reseau.elements]));
      const p1=rechAdapter(r, SPEC.f1, SPEC.f2), p2=rechAdapter(d, SPEC.f1, SPEC.f2);
      verifie("`fins` : de même pour un réseau posé au port", p2.s11_pire_db>=p1.s11_pire_db-1e-6&&p2.s11_db.length===r.f.length, [p1.s11_pire_db, p2.s11_pire_db].join()); }
    { /* 15 Ω, −60 Ω au centre : un composant à la fois, la recherche s'arrêtait à −12,9 dB à ± 2 % ; deux à la fois, −15,3 */
      const l3={places:[{ref:"C1", pos:"parallele", d:4}, {ref:"R1", pos:"serie", d:7}, {ref:"C2", pos:"parallele", d:11}], z0:50, eeff:3}, g=[], a=[], b=[];
      for(let x=1.8e9; x<=3.1e9; x+=1e7){ g.push(x); a.push(15); b.push(-60+60*(x/2.44e9-2.44e9/x)); }
      const q=rechAdapterPlaces({f:g, z_re:a, z_im:b, s11_db:a.map((R, k)=>10*Math.log10(((R-50)**2+b[k]**2)/((R+50)**2+b[k]**2)))}, 2.4e9, 2.4835e9, l3, -10), t=rechTolerance({f:g, s11_db:q.s11_db}, {f1:2.4e9, f2:2.4835e9});
      verifie("trois emplacements : les composants sont aussi cherchés deux à la fois", t.s11_pire_db<-15, JSON.stringify([t, q.reseau.elements])); }
    verifie("sans impédance ou sans emplacement : null", rechAdapterPlaces(r1, SPEC.f1, SPEC.f2, lieu)===null&&rechAdapterPlaces(r, SPEC.f1, SPEC.f2, {places:[]})===null); }
  verifie("sans S11 complexe dans le résultat : 50 Ω par défaut", rechAdapter(charge(30,10,75,true),SPEC.f1,SPEC.f2).reseau.z0===50);
  verifie("sans impédance, R ≤ 0 ou bande non couverte : null", rechAdapter(r1,SPEC.f1,SPEC.f2)===null&&rechAdapter(null,1,2)===null&&
          rechAdapter(charge(0,10,50),SPEC.f1,SPEC.f2)===null&&rechAdapter(charge(20,0,50),1.0e9,2.4e9)===null);

  /* ----------------------------------------------------------------------- */
  console.log("9. Un candidat adapte:true est jugé sur son S11 adapté");
  const rc=charge(20,0,50), brut=20*Math.log10(30/70);
  n=rechNote(rc,SPEC,"rapide");
  verifie("sans adapte : jugé sur le brut (−7,36 dB), non conforme", proche(n.ecarts[0].obtenu,brut,1e-9)&&n.conforme===false&&rechResume(rc,SPEC).reseau===undefined);
  n=rechNote(rc,SPEC,"rapide",true);
  a=rechAdapter(rc,SPEC.f1,SPEC.f2);
  { const g=rechResume(Object.assign({}, rc, {nf2ff:{f:FC, rendement:0.8, gain_dbi:2, gain_realise_dbi:0.5}}),SPEC,true);
    verifie("gain réalisé derrière le réseau, comme le S11 : la désadaptation brute n'y est plus", g.gain_realise_dbi>0.5&&g.gain_realise_dbi<=2, g.gain_realise_dbi); }
  let q=rechResume(rc,SPEC,true);
  verifie("adapte : jugé sur le pire S11 adapté, conforme ; la note est sa marge", n.ecarts[0].obtenu===a.s11_pire_db&&n.conforme===true&&
          proche(n.note,SPEC.s11_db-a.s11_pire_db,1e-9), n.note);
  verifie("adapte : resume.reseau dit la topologie, les éléments et le pire S11 brut ; f0 reste celle de l'antenne nue", q.s11_pire_db===a.s11_pire_db&&
          q.reseau.elements.length===2&&proche(q.reseau.s11_pire_db_brut,brut,1e-9)&&q.reseau.topologie===a.reseau.topologie&&q.f0===FC);
  { /* les réponses du client (40-cahier.js) : pas de place pour un réseau, produit tenu en main */
    const s40=fs.readFileSync(path.join(JS, "40-cahier.js"), "utf8"), i=s40.indexOf("function rechClient(");
    (0, eval)(s40.slice(i, s40.indexOf("\n", i)));
    const S=Object.assign({}, SPEC, {client:{reseau:{ignore:false, place:"non", z:50}, usage:{ignore:false, ou:"main"}}});
    verifie("pas de place pour un réseau (réponse du client) : l'antenne est jugée nue, même « adapte »",
            rechResume(rc,S,true).reseau===undefined&&rechResume(rc,SPEC,true).reseau!==undefined);
    verifie("tenu en main : tenue jugée à ± 5 % ; ± 3 % près du métal ; ± 2 % sans réponse ou sur une table",
            rechTol(S)===0.05&&rechTol(SPEC)===0.02&&rechTol(Object.assign({}, S, {client:{usage:{ignore:false, ou:"table"}}}))===0.02&&
            ["metal", "metal_vis"].every(ou=>rechTol(Object.assign({}, S, {client:{usage:{ignore:false, ou:ou}}}))===0.03));
  }
  n=rechNote(r1,SPEC,"rapide",true);
  { /* Le port en court-circuit se dit, pour tout projet : relevé du calcul qui l'a fait écrire. */
    const src=fs.readFileSync(path.join(JS, "16-resultats.js"), "utf8");
    (0, eval)(src.slice(src.indexOf("const ANT_SEUIL_RESONANCE_DB"), src.indexOf("/* Ce que l'avis dit quand rien ne résonne")).replace(/^const /gm, "var "));
    const fb=[733e6, 800e6, 867e6, 934e6, 1000.5e6];
    const court=rechResume({f:fb, s11_db:fb.map(()=>-0.01), z_re:fb.map(()=>0.02), z_im:fb.map(()=>3.4), f0:1000.5e6, s11_min_db:-0.01, z0_re:0.02, z0_im:3.4}, SPEC);
    verifie("port en court-circuit : dit en clair, avec l'impédance", court.panne==="court"&&court.sans_resonance===true&&/COURT-CIRCUIT.*3,4j Ω/.test(court.alerte), court.alerte);
    /* Relevé d'un essai openEMS réel (MIFA trop court, 868 MHz visés) : la self monte plus vite que f. */
    const fm=[733.6e6, 867e6, 1000.5e6];
    const haut=rechResume({f:fm, s11_db:[-0.13, -0.13, -0.45], z_re:[0.47, 0.54, 2.68], z_im:[24.72, 33.88, 52.04], f0:1000.5e6, s11_min_db:-0.45, z0_re:2.68, z0_im:52.04}, SPEC);
    verifie("self qui monte : résonance estimée au-dessus de la bande (≈ 1,36 GHz), et ce n'est pas un court-circuit",
            haut.panne===""&&haut.sans_resonance===true&&proche(haut.f_estimee, 1361e6, 5e6)&&/self qui monte.*AU-DESSUS.*136\d MHz.*trop court/.test(haut.alerte), haut.alerte+" "+haut.f_estimee);
    { /* Hors bande dans les deux sens, lu selon la nature du motif (courbes RLC de f0 connue). */
      const F=[650e6, 760e6, 870e6, 980e6, 1130e6], fait=(zf)=>{ const z=F.map(zf); return {f:F, s11_db:F.map(()=>-0.3), z_re:z.map(q=>q[0]), z_im:z.map(q=>q[1]), f0:F[4], s11_min_db:-0.3, z0_re:z[4][0], z0_im:z[4][1]}; };
      const par=(f0)=>f=>{ const b=30/1000*(f/f0-f0/f), g=1/1000, d=g*g+b*b; return [g/d, -b/d]; }, ser=(f0)=>f=>[20, 300*(f/f0-f0/f)];
      const long=rechResume(fait(par(520e6)), SPEC), court2=rechResume(fait(ser(1734e6)), SPEC), mlong=rechResume(fait(ser(520e6)), SPEC);
      verifie("F inversé trop long : résonance parallèle estimée à 520 MHz, creux d'adaptation 1,32 fois plus haut", proche(rechHorsBande({motif:"mifa"}, long), 520e6*RECH_CREUX_F, 7e6)&&long.panne===""&&/hors bande/.test(long.alerte), long.alerte);
      verifie("monopôle trop court : estimée au-dessus (1 734 MHz) ; trop long : en dessous (520 MHz)",
              proche(rechHorsBande({motif:"monopole"}, court2), 1734e6, 5e6)&&proche(rechHorsBande({motif:"brin"}, mlong), 520e6, 5e6));
      verifie("la lecture suit le motif, et une puce CMS n'en reçoit aucune", rechHorsBande({motif:"mifa"}, mlong)>1.3e9&&rechHorsBande({motif:"cms"}, mlong)===null);
    }
    verifie("self droite (vrai court-circuit) : aucune résonance estimée", antResonanceAuDessus({f:fm, z_im:[2.49, 2.94, 3.4]})===null&&court.f_estimee===undefined);
    const bord=rechResume({f:fb, s11_db:fb.map(()=>-0.4), f0:1000.5e6, s11_min_db:-0.41, z0_re:40, z0_im:-159}, SPEC);
    verifie("minimum au bord de bande : pas une résonance, et c'est dit", bord.sans_resonance===true&&bord.panne===""&&/au bord de la bande/.test(bord.alerte), bord.alerte);
    const bon=rechResume({f:fb, s11_db:[-1, -3, -15, -3, -1], f0:867e6, s11_min_db:-15, z0_re:45, z0_im:5}, SPEC);
    verifie("résonance vraie : aucune alerte", bon.alerte===undefined&&!bon.sans_resonance);
    /* LE CREUX SUIVI : deux creux, le plus profond loin de la bande — celui qu'on peut amener est lu */
    { const F=[], S=[], creux=(f, f0, p)=>-p/(1+Math.pow((f-f0)/40e6, 2)), Z=[];
      for(let f=1.8e9; f<=3.2e9; f+=1e7){ F.push(f); S.push(creux(f, 2.3e9, 11)+creux(f, 3.1e9, 30)-0.1); Z.push(f/1e8); }
      const brut={f:F, s11_db:S, z_re:Z, z_im:Z.map(z=>-z), f0:3.1e9, s11_min_db:Math.min(...S), z0_re:31, z0_im:-31};
      const q=rechResume(brut, SPEC), d=rechDiag(null, rechSuivre(brut, SPEC));
      verifie("deux creux : celui de 2,3 GHz est suivi, pas le plus profond à 3,1 ; profondeur, bande et impédance avec lui",
              proche(q.f0, 2.3e9, 1e6)&&q.s11_min_db>-12&&q.bp_f1<=2.3e9&&q.bp_f2<2.4e9&&proche(d.z_re, 23, 0.1)&&brut.f0===3.1e9, JSON.stringify([q.f0, q.s11_min_db, q.bp_f1, q.bp_f2, d.z_re]));
      const faible=p=>rechSuivre(Object.assign({}, brut, {s11_db:F.map(f=>creux(f, 2.3e9, p)+creux(f, 3.1e9, 30))}), SPEC).f0;
      verifie("un creux de 1 ou 4 dB près de la bande ne détrône pas une vraie résonance", proche(faible(1), 3.1e9, 1e6)&&proche(faible(4), 3.1e9, 1e6), faible(4));
      const bord=F.map((f, i)=>-20*Math.pow(i/(F.length-1), 8)+creux(f, 2.2e9, 5));
      verifie("le minimum au bord de la bande cède à un vrai creux", proche(rechSuivre(Object.assign({}, brut, {s11_db:bord, f0:F[F.length-1]}), SPEC).f0, 2.2e9, 1e6));
      const seul={f:F, s11_db:F.map(f=>creux(f, 2.9e9, 15)), f0:2.9e9, s11_min_db:-15};
      verifie("un seul creux : le résultat du serveur, tel quel", rechSuivre(seul, SPEC)===seul);
    }
    const troue=rechResume({f:fb, s11_db:[-1, -3, -15, -3, -1], f0:867e6, s11_min_db:-15, z0_re:45, z0_im:5, cuivre_ignore:26}, SPEC);
    verifie("cuivre ignoré par openEMS : dit, et pas de réaccord", /ignoré 26/.test(troue.alerte)&&troue.sans_resonance===true);
    delete global.antResonance;
  }
  { /* Résonance estimée au-dessus de la bande : réaccord quand même, par paliers si la zone refuse. */
    const g=[RECH.etat, global.rechAccorder, RECH.spec.finalistes], vus=[];
    const fc=(RECH.spec.f1+RECH.spec.f2)/2;
    global.rechAccorder=(c, f0)=>{ vus.push(f0/fc); return f0/fc>1.3?null:Object.assign({}, c, {id:c.id+"r"}); };
    RECH.spec.finalistes=1;
    RECH.etat={essais:[{cand:{id:"m1", motif:"mifa"}, rapide:{note:-5, resume:{sans_resonance:true, f_estimee:fc*1.5/RECH_CREUX_F}}}], plan:null};
    rechFinalistes();
    verifie("résonance estimée à 1,5 × la cible : essais à 1,5 puis 1,375 puis 1,25, et le motif est allongé",
            vus.length===3&&proche(vus[0],1.5,1e-9)&&proche(vus[1],1.375,1e-9)&&proche(vus[2],1.25,1e-9)&&RECH.etat.finalistes[0].cand.id==="m1r", JSON.stringify(vus));
    vus.length=0;
    RECH.etat={essais:[{cand:{id:"p1", motif:"monopole"}, rapide:{note:-5, resume:{sans_resonance:true, f_estimee:fc*1.5}}}], plan:null};
    rechFinalistes();
    verifie("la même self sur un monopôle (trop LONG, lui) : pas de réaccord par extrapolation", vus.length===0&&RECH.etat.finalistes[0].cand.id==="p1");
    vus.length=0;
    RECH.etat={essais:[{cand:{id:"k1", motif:"mifa", cotes:{cc:4.6, kd:78}}, rapide:{note:-5, resume:{f0:fc*1.15, s11_min_db:-13}}}], plan:null};
    rechFinalistes();
    verifie("méandre à court-circuit couché : pas de réaccord sur l'essai rapide, qui le lit trop haut", vus.length===0&&RECH.etat.finalistes[0].cand.id==="k1");
    { global.rechClone=global.rechClone||(o=>JSON.parse(JSON.stringify(o)));
      const cc={id:"k1", motif:"mifa", cotes:{cc:4.6, ha:2.4, kd:78}}, pris=[];
      global.rechAccorder=(c, k)=>{ pris.push(c.cotes); return Object.assign({}, c, {id:"k1r"}); };
      rechRetoucher(cc, {f0:fc, s11_min_db:-9, diag:{z_re:28}}, {}, RECH.spec, [{p:[0, 0], m:[Math.log(fc), Math.log(28)], re:0}], 2);
      verifie("  et sa résistance, trop basse, se règle en raccourcissant ce court-circuit, pas par la hauteur", pris.length>0&&pris[0].cc<4.6&&pris[0].ha===2.4, JSON.stringify(pris));
      /* 912 MHz à kd, 824 à 1,04 kd (−2,6, simulé) : la suite s'appuie sur cette mesure au lieu de rejouer le pas de 1,04 */
      const S8=Object.assign({}, RECH.spec, {f1:863e6, f2:870e6}), pt=(l, f, R)=>({p:[Math.log(l), 0], m:[Math.log(f), Math.log(R)], re:0});
      pris.length=0;
      const n8=rechRetoucher(cc, {f0:912e6, s11_min_db:-9.7, diag:{z_re:26}}, {}, S8, [pt(1, 912e6, 26), pt(1.04, 824e6, 21)], 2);
      verifie("  sensibilité de −2,6 mesurée sur un méandre serré : retenue, la retouche ne rejoue pas le même pas", !!n8&&!rechDejaVu([pt(1, 1, 1), pt(1.04, 1, 1)], n8.pas), n8&&JSON.stringify([n8.pas, n8.retouche])); }
    RECH.etat=g[0]; global.rechAccorder=g[1]; RECH.spec.finalistes=g[2]; }
  { /* La retouche mesurée d'un finaliste : relevé d'une simulation complète réelle (MIFA, 868 MHz). */
    const src=fs.readFileSync(path.join(JS, "16-resultats.js"), "utf8");
    (0, eval)(src.slice(src.indexOf("const ANT_SEUIL_RESONANCE_DB"), src.indexOf("/* Ce que l'avis dit quand rien ne résonne")).replace(/^const /gm, "var "));
    const fm=[920.4e6, 947.1e6, 973.8e6, 1000.5e6];
    const q=rechResume({f:fm, s11_db:[-0.32, -0.41, -0.51, -0.63], z_re:[39.77, 131.37, 1108.53, 334.43], z_im:[319.98, 507.56, 819.59, -592], f0:1000.5e6, s11_min_db:-0.63, z0_re:334.43, z0_im:-592}, SPEC);
    verifie("résonance parallèle mesurée : ≈ 989 MHz, 1 109 Ω, et le creux d'adaptation annoncé 1,32 fois plus haut",
            q.anti&&proche(q.anti.f, 989.3e6, 1e6)&&proche(q.anti.r, 1108.53, 1e-6)&&q.panne===""&&/989 MHz.*1109 Ω.*creux d'adaptation.*1306 MHz/.test(q.alerte), q.alerte);
    const g=[global.rechAccorder, global.rechClone, global.rechTracer], fc=(SPEC.f1+SPEC.f2)/2;
    global.rechAccorder=(c, f0, f)=>Object.assign({}, c, {id:c.id+"r", cotes:Object.assign({}, c.cotes, {kd:c.cotes.kd*f0/f})});
    global.rechClone=c=>JSON.parse(JSON.stringify(c)); global.rechTracer=()=>({});
    const n=rechRetoucher({id:"m1", motif:"mifa", techno:"pcb", cotes:{kd:129, d:4.65, wb:0.4}}, q, {}, SPEC);
    verifie("retouche : longueur × creux estimé (parallèle × 1,32) / f visée, écart d'alimentation intact",
            n&&n.id==="m1s"&&proche(n.cotes.kd, 129*q.anti.f*RECH_CREUX_F/fc, 1e-6)&&n.cotes.d===4.65&&/^longueur × /.test(n.retouche), n&&n.retouche);
    verifie("retouche : rien à changer → null ; un monopôle sans creux mesuré n'est pas retouché",
            rechRetoucher({id:"x", motif:"mifa", cotes:{d:1}}, {f0:fc, s11_min_db:-20}, {}, SPEC)===null&&
            rechRetoucher({id:"y", motif:"monopole", cotes:{Lm:30, d:4}}, q, {}, SPEC)===null);
    /* LA RETOUCHE PAR SENSIBILITÉS MESURÉES, sur un motif qui obéit à la loi mesurée du F inversé
       droit (f ∝ bras^−0,67 · écart^0,32, R ∝ 1/bras) — que la retouche NE CONNAÎT PAS : elle doit
       la retrouver par ses propres mesures, et finir sur la cible. */
    global.rechAccorder=(c, f0, f)=>{ rechTracer(); return Object.assign({}, c, {id:c.id+"r", cotes:Object.assign({}, c.cotes, {[c.accord||"kd"]:c.cotes[c.accord||"kd"]*f0/f})}); };
    const ifa={id:"i1", motif:"ifa", techno:"pcb", accord:"La", cotes:{La:16.6, d:5.5, ha:6.14, wb:1.2, wf:1.2}};
    const mes=(f0, R, rc)=>Object.assign({f0:f0, s11_min_db:-12, diag:{z_re:R, z_im:-20}}, rc?{recentre:rc}:{});
    const loi=c=>mes(2397e6*Math.pow(c.cotes.La/16.6, -0.67)*Math.pow(c.cotes.d/5.5, 0.32), 70*16.6/c.cotes.La);
    let cand=ifa, q0=loi(cand), pts=[rechPoint(cand, q0)], dits=[];
    for(let passe=0; passe<RECH_RETOUCHES; passe++){
      const n2=rechRetoucher(cand, q0, {}, SPEC, pts, RECH_RETOUCHES-1-passe);
      if(!n2)break;
      dits.push(n2.retouche);
      const q2=loi(n2);
      pts.push(rechPoint(n2, q2));
      if(!n2.sonde){ cand=n2; q0=q2; }
    }
    verifie("70 Ω à 2397 MHz : la longueur d'abord (f ∝ 1/L supposé), puis un essai de l'écart d'alimentation, puis le pas calculé, borné à × 1,6 — et c'est fini",
            dits.length===3&&/^longueur × 0,98 \(résonance mesurée à 2397 MHz, 70 Ω\)$/.test(dits[0])&&
            /^écart d'alimentation × 1,3 .*essai de sensibilité\)$/.test(dits[1])&&/^longueur × 1,25 et écart d'alimentation × 1,6 .*pas calculé sur les sensibilités mesurées\)$/.test(dits[2]), dits.join(" | "));
    const J=rechSensibilite(pts.slice(0, 3), [0, 0]);
    verifie("… les sensibilités retrouvées sont celles de la loi : f ∝ L^−0,67 · d^0,32, R ∝ 1/L, l'écart sans effet sur R",
            proche(J.a[0], -0.67, 1e-6)&&proche(J.a[1], -1, 1e-6)&&proche(J.b[0], 0.32, 1e-6)&&proche(J.b[1], 0, 1e-6), JSON.stringify(J));
    verifie("… le creux est resté au centre de la bande et la résistance est passée de 70 à 57 Ω, à moins de 15 % de 50 : plus rien à retoucher",
            proche(q0.f0/fc, 1, 0.01)&&proche(q0.diag.z_re, 57, 0.5)&&proche(cand.cotes.La/16.6, 0.982*1.25, 0.01)&&proche(cand.cotes.d, 5.5*1.6, 1e-6)&&
            proche(cand.pas[0], Math.log(cand.cotes.La/16.6), 1e-9)&&cand.cotes.ha===6.14&&!cand.sonde, JSON.stringify([q0.f0, q0.diag.z_re, cand.cotes]));
    verifie("creux dans la bande et résistance à 15 % près : rien à retoucher", rechRetoucher(ifa, mes(fc, 55), {}, SPEC, [], 2)===null);
    verifie("un essai de sensibilité n'est pas lancé à la dernière retouche : personne ne s'en servirait", rechRetoucher(ifa, mes(fc, 70), {}, SPEC, [], 0)===null&&
            rechRetoucher(ifa, mes(fc, 70), {}, SPEC, [], 1).sonde===true);
    let ri=rechRetoucher(ifa, mes(2700e6, 18), {}, SPEC, [], 2);
    verifie("creux hors bande, rien de mesuré encore : la longueur seule, quelle que soit la résistance", ri&&ri.cotes.d===5.5&&proche(ri.cotes.La, 16.6*2700e6/fc, 1e-6)&&/^longueur × 1,11 /.test(ri.retouche), ri&&ri.retouche);
    /* LA BANDE SE CENTRE : creux dans la bande, mais la courbe gagnerait à glisser de −1,5 % */
    ri=rechRetoucher(ifa, mes(2460e6, 50, {k:0.985, gain_db:1.2}), {}, SPEC, [], 2);
    verifie("bande à recentrer (−1,5 %, 1,2 dB à gagner) : la longueur × 1/0,985, et c'est dit", ri&&proche(ri.cotes.La, 16.6/0.985, 1e-6)&&/bande recentrée/.test(ri.retouche), ri&&ri.retouche);
    verifie("… un gain attendu sous 0,3 dB ne vaut pas un calcul", rechRetoucher(ifa, mes(2460e6, 50, {k:0.985, gain_db:0.2}), {}, SPEC, [], 2)===null);
    /* une cote d'adaptation SOURDE (le F à méandres et son écart, mesuré) : essayée, sans effet → plus rien à tenter */
    const sourds=[{p:[0, 0], m:[Math.log(fc), Math.log(70)], re:0}, {p:[0, Math.log(1.3)], m:[Math.log(fc*1.004), Math.log(71)], re:0}];
    verifie("cote d'adaptation essayée sans effet : elle est écartée, le motif n'a que sa longueur", rechRetoucher(ifa, mes(fc, 70), {}, SPEC, sourds, 2)===null);
    /* la résistance est à reprendre : l'essai passe AVANT une seconde retouche de longueur, dès que la longueur est mesurée */
    const unPas=[{p:[0, 0], m:[Math.log(2342e6), Math.log(85)], re:0}, {p:[-0.042, 0], m:[Math.log(2417e6), Math.log(77)], re:0}];
    ri=rechRetoucher(Object.assign({}, ifa, {pas:[-0.042, 0]}), mes(2417e6, 77, {k:1.01, gain_db:0.4}), {}, SPEC, unPas, 2);
    verifie("77 Ω, bande encore à recentrer, longueur déjà mesurée : l'essai de sensibilité d'abord, pas une seconde retouche de longueur",
            ri&&ri.sonde===true&&proche(ri.cotes.d, 5.5*1.3, 1e-6)&&proche(ri.pas[1], Math.log(1.3), 1e-9)&&ri.pas[0]===-0.042, ri&&ri.retouche);
    verifie("un réglage déjà simulé sur cette carte n'est pas recalculé ; le même réglage sur l'autre carte, si",
            rechDejaVu(unPas, [-0.0425, 0])&&!rechDejaVu(unPas, [-0.042, 0], true)&&!rechDejaVu(unPas, [-0.06, 0])&&!rechDejaVu(unPas, undefined));
    verifie("un motif sans cote d'adaptation déclarée n'est jamais sondé", rechRetoucher({id:"b", motif:"brin", accord:"L", cotes:{L:30}}, mes(fc, 70), {}, SPEC, [], 2)===null);
    /* la carte réelle décale tout : ses points ne se comparent qu'entre eux, mais les sensibilités de l'équivalente servent */
    const Jre=rechSensibilite(pts.slice(0, 3).concat([{p:[0, 0], m:[Math.log(2.2e9), Math.log(30)], re:1}]), [0, 0]);
    verifie("un point de la carte réelle ne fausse pas les sensibilités mesurées sur l'équivalente", proche(Jre.a[0], -0.67, 1e-6)&&proche(Jre.b[0], 0.32, 1e-6));
    ri=rechRetoucher(ifa, mes(fc*0.93, 62), {}, SPEC, pts.slice(0, 3), 1);
    verifie("sur la carte réelle (creux 7 % trop bas, 62 Ω), sensibilités déjà mesurées : le pas à deux cotes d'emblée", ri&&!ri.sonde&&ri.cotes.La>16.6&&ri.cotes.d>5.5&&/pas calculé/.test(ri.retouche), ri&&ri.retouche);
    let refus=1;
    global.rechTracer=()=>{ if(refus-->0)throw new Error("déborde"); return {}; };
    const plein=ri; ri=rechRetoucher(ifa, mes(fc*0.93, 62), {}, SPEC, pts.slice(0, 3), 1);
    verifie("la zone refuse le pas entier : la moitié du pas, sur les deux cotes", ri&&proche(ri.pas[0], plein.pas[0]/2, 1e-9)&&proche(ri.pas[1], plein.pas[1]/2, 1e-9)&&
            proche(ri.cotes.La, 16.6*Math.exp(plein.pas[0]/2), 1e-6));
    global.rechTracer=()=>{ throw new Error("déborde"); };
    verifie("la zone refuse tout : rien à retoucher", rechRetoucher(ifa, mes(fc*0.93, 62), {}, SPEC, pts.slice(0, 3), 1)===null);
    global.rechTracer=()=>({});
    ri=rechRetoucher(Object.assign({}, ifa, {cotes:Object.assign({}, ifa.cotes, {d:1.3})}), mes(fc, 30), {}, SPEC,
                     [{p:[0, 0], m:[Math.log(fc), Math.log(30)], re:0}, {p:[0, 0.3], m:[Math.log(fc), Math.log(20)], re:0}], 2);
    verifie("un écart d'alimentation qui passerait sous la largeur de piste est refusé (demi-pas, sinon rien)", ri===null||ri.cotes.d>=1.2, ri&&JSON.stringify(ri.cotes));
    /* LE RECENTRAGE ET LA TENUE AUX TOLÉRANCES, lus sur la courbe : un V de 0,1 dB/MHz, creux à −30 dB, 0,6 % au-dessus du centre */
    const fv=[], sv=[], f0v=fc*1.006;
    for(let x=2.0e9; x<=2.9e9; x+=1e6){ fv.push(x); sv.push(-30+Math.abs(x-f0v)/1e7); }
    const rv={f:fv, s11_db:sv, f0:f0v, s11_min_db:-30}, rcv=rechRecentre(rv, SPEC), tv=rechTolerance(rv, SPEC);
    const pireV=k=>-30+Math.max(Math.abs(SPEC.f1/k-f0v), Math.abs(SPEC.f2/k-f0v))/1e7;
    verifie("recentrage : le glissement qui égalise les deux bords de la bande (−0,5 % au pas de 0,25 %), et ce qu'il gagne",
            proche(rcv.k, 0.995, 1e-9)&&proche(rcv.gain_db, pireV(1)-pireV(0.995), 0.02)&&rcv.gain_db>1, JSON.stringify(rcv));
    verifie("tolérance : le pire S11 de la courbe glissée de ± 2 %, le pire des deux sens", tv.pct===2&&proche(tv.s11_pire_db, Math.max(pireV(0.98), pireV(1.02)), 0.01), JSON.stringify(tv));
    verifie("… null quand la bande simulée ne couvre pas le glissement", rechTolerance({f:[2.39e9, 2.5e9], s11_db:[-20, -20]}, SPEC)===null);
    verifie("très petite carte : + 4 % jusqu'à 21 mm, la moitié à 23, rien dès 25 mm ni sans carte",
            [[{L:20, W:19}, 1.04], [{L:15, W:23}, 1.02], [{L:20, W:25}, 1], [null, 1]].every(([c, k])=>proche(rechPetiteK(c), k, 1e-9)));
    { /* les creux simulés des trois cartes mesurées tombent à 1,5 % de la mesure */
      const cc=[[2325, 2450], [2320, 2440], [2362, 2435]].map(([s, m])=>rechCorriger({f:[s], f0:s, nf2ff:{f:s, gain_dbi:1}}, 1.04).f0/m-1);
      const deux=rechCorriger(rechCorriger(rv, 1.04), 1.04);
      verifie("… les trois cartes mesurées à 1,5 % près, jamais corrigé deux fois, et le résultat le dit",
              cc.every(x=>Math.abs(x)<0.015)&&proche(deux.f0, f0v*1.04, 1)&&proche(deux.f[0], fv[0]*1.04, 1)&&/4 %/.test(rechPetiteDit(rechResume(deux, SPEC)))&&
              rechResume(rv, SPEC).correction_f===undefined, cc.join()); }
    const fic=(conforme, tol, reseau)=>({resultat:{}, conforme:conforme, note:1, resume:Object.assign({tolerance:tol==null?undefined:{pct:2, s11_pire_db:tol}}, reseau?{reseau:{}}:{})});
    { /* un creux en V, centré à k × le milieu de la bande : `l` le fait plus ou moins large */
      const fs=Array.from({length:401}, (_, i)=>2e9+i*2.5e6), fc=(SPEC.f1+SPEC.f2)/2, creux=(k, l)=>({f:fs, s11_db:fs.map(f=>Math.min(-1, -25+Math.abs(f/(k*fc)-1)/l*15))});
      const demi=(SPEC.f2-SPEC.f1)/2/fc, h=(a, b, l)=>rechHesite({resultat:Object.assign(creux(a, l), {fins:[creux(b, l)]})}, SPEC);
      verifie("le calcul hésite : chaque finesse tient une fois recentrée, mais pas les deux ensemble ; rien si elles s'accordent ou si l'antenne est trop étroite",
              Math.abs(h(1.015, 0.985, demi+0.025)-3)<0.6&&h(1.015, 1.015, demi+0.025)===0&&h(1.015, 0.985, demi+0.005)===0&&rechHesite({resultat:creux(1, demi)}, SPEC)===0,
              [h(1.015, 0.985, demi+0.025), h(1.015, 1.015, demi+0.025), h(1.015, 0.985, demi+0.005)].join()); }
    verifie("fragile : conforme, mais plus sur la courbe glissée ; le rang le met derrière celui qui tient, seul ou avec réseau",
            rechFragile(fic(true, -9), SPEC)&&!rechFragile(fic(true, -11), SPEC)&&!rechFragile(fic(false, -5), SPEC)&&!rechFragile(fic(true, null), SPEC)&&
            [fic(true, -11), fic(true, -9), fic(true, -11, true), fic(true, -9, true), fic(false, -5)].map(rechRangFiche).join()==="3,1,2,1,0");
    verifie("sur la carte réelle, un recentrage qui promet 3 dB ou plus vaut un calcul, même conforme et solide",
            rechARecentrer(Object.assign(fic(true, -11), {resume:{recentre:{k:0.97, gain_db:7.2}}}))&&!rechARecentrer(Object.assign(fic(true, -11), {resume:{recentre:{k:0.99, gain_db:1.5}}}))&&!rechARecentrer(fic(true, -11)));
    verifie("à retoucher encore : non conforme, ou conforme mais fragile ; « mieux » = le rang d'abord, puis la note",
            rechInsuffisant(fic(false, -5))&&rechInsuffisant(fic(true, -9))&&!rechInsuffisant(fic(true, -11))&&
            rechMieux(fic(true, -11), Object.assign(fic(true, -9), {note:5}))&&!rechMieux(fic(true, -9), fic(true, -9))&&rechMieux(Object.assign(fic(true, -9), {note:2}), fic(true, -9)));
    verifie("entre deux fragiles, celle qui tient mieux ± 2 % passe devant, même moins bien notée, seule ou avec réseau ; solides, la note",
            rechMieux(fic(true, -8), Object.assign(fic(true, -6.8), {note:5}))&&rechClasser([Object.assign(fic(true, -6.8), {note:5}), fic(true, -8)], true).join()==="1,0"&&
            !rechMieux(fic(true, -14), Object.assign(fic(true, -11), {note:5}))&&rechMieux(fic(true, -8.5, true), Object.assign(fic(true, -6), {note:5}))&&!rechMieux(fic(true, -6, true), Object.assign(fic(true, -8.5), {note:0})));
    delete global.antResonance; delete global.antAntiResonance; delete global.antResonanceAuDessus; delete global.antResonanceHorsBande;
    global.rechAccorder=g[0]; global.rechClone=g[1]; global.rechTracer=g[2]; }
  verifie("adapte mais résultat sans impédance : jugé sur le brut, sans réseau", n.ecarts[0].obtenu===-12&&rechResume(r1,SPEC,true).reseau===undefined);
  ADAPTE=true; ZCHARGE=[20,0];
  Object.assign(RECH.spec,{essais:9, finalistes:3, rendement_db:-4});
  raz(); await rechLancer(true);
  e=RECH.etat;
  verifie("dans la boucle : même charge pour tous, seuls les adapte:true (c06, c09) tiennent le S11", e.phase==="fini"&&
          e.essais[5].rapide.conforme===true&&e.essais[5].rapide.resume.reseau.elements.length===2&&e.essais[8].rapide.conforme===true&&
          e.essais[0].rapide.conforme===false&&e.essais[0].rapide.resume.reseau===undefined, JSON.stringify(e.essais.map(x=>x.rapide.conforme)));
  let m=e.finalistes[e.meilleur];
  verifie("le retenu est un candidat adapté (c09r), conforme, son résumé complet porte le réseau", m.cand.id==="c09r"&&m.cand.adapte===true&&m.complet.conforme===true&&
          m.complet.resume.reseau.elements.length===2&&m.complet.resume.s11_pire_db<-10&&proche(m.complet.resume.reseau.s11_pire_db_brut,brut,1e-9), m.cand.id);
  verifie("le résultat gardé reste le BRUT (la courbe adaptée se recalcule par rechAdapter)", proche(m.complet.resultat.s11_db[40],brut,1e-9));
  verifie("le suivi montre le réseau d'adaptation et marque les S11 adaptés", /Réseau d'adaptation de « Candidat c09 », de l'antenne vers la source : [LC] série [\d,]+ (nH|pF) \+ [LC] parallèle [\d,]+ (nH|pF) — S11 pire −?-?[\d,]+ dB adapté, -7,4 dB brut/.test(SUIVI.innerHTML)&&
          / \*<\/td>/.test(SUIVI.innerHTML)&&/\* S11 derrière un réseau/.test(SUIVI.innerHTML), SUIVI.innerHTML.replace(/<table[\s\S]*<\/table>/,""));
  ADAPTE=false; ZCHARGE=null;
  Object.assign(RECH.spec,{essais:20, finalistes:5, rendement_db:-3});

  /* ----------------------------------------------------------------------- */
  console.log("10. Le budget");
  const B=(budget_s,essais,finalistes)=>Object.assign({},SPEC,{budget_s,essais:essais||20,finalistes:finalistes||5});
  let p=rechPlan(B(900),20,30,200,false);
  verifie("900 s, 20×30 + 5×200 = 1600 s : les essais d'abord (20 → 5, plancher = finalistes), puis les finalistes (5 → 3) : 750 s", p.essais===5&&p.finalistes===3&&
          p.reduit===true&&p.depasse===false&&p.total_s===750&&p.demandes.essais===20&&p.demandes.finalistes===5&&/réduit à 5 essai\(s\) rapide\(s\), 3 finaliste/.test(p.texte), p.texte);
  p=rechPlan(B(900),20,40,60,false);
  verifie("900 s, 20×40 + 5×60 = 1100 s : 15 essais suffisent, les finalistes ne bougent pas", p.essais===15&&p.finalistes===5&&p.total_s===900&&p.reduit);
  p=rechPlan(B(900),20,30,60,true);
  verifie("la vérification réelle compte pour une simulation complète : 600+300+60 = 960 s → 18 essais, 900 s", p.essais===18&&p.finalistes===5&&p.reelle_s===60&&
          p.total_s===900&&/1 vérification sur la carte réelle/.test(p.texte), p.texte);
  p=rechPlan(B(900),20,30,60,240);
  verifie("la vérification réelle donnée en secondes (devis complet non corrigé) : 240 s → 12 essais, 900 s", p.essais===12&&p.finalistes===5&&p.reelle_s===240&&p.total_s===900, p.texte);
  delete STOCK["antenne.recherche.part"];
  verifie("part du devis consommée, rien de mesuré : 0,7 l'essai rapide, 0,4 le complet et la carte réelle",
          rechPart("rapide")===0.7&&rechPart("complet")===0.4&&rechPart("reelle")===0.4);
  verifie("… elle redescend lentement (0,7·0,4 + 0,3·0,2 = 0,34), monte de moitié (0,34 → 0,6 : 0,47), et un calcul hors norme compte pour 1 (0,735)",
          rechPart("complet",0.2)===0.34&&rechPart("complet",0.6)===0.47&&rechPart("complet",3)===0.735&&rechPart("rapide")===0.7);
  verifie("la carte réelle prend la part des simulations complètes tant qu'aucune vérification n'a tourné, puis la sienne",
          rechPart("reelle")===0.735&&rechPart("reelle",0.2)===0.575&&rechPart("reelle")===0.575&&rechPart("complet")===0.735);
  STOCK["antenne.recherche.part"]=PART1;
  p=rechPlan(B(900),20,30,60,false);
  verifie("900 s tout juste : rien n'est réduit, et c'est dit", p.essais===20&&p.finalistes===5&&p.reduit===false&&/suffit/.test(p.texte));
  p=rechPlan(B(400),20,30,200,false);
  verifie("400 s : essais 20 → 5, finalistes 5 → 1, et cela tient (350 s) : les essais ne redescendent pas", p.essais===5&&p.finalistes===1&&p.total_s===350&&!p.depasse);
  p=rechPlan(B(300),20,30,200,false);
  verifie("300 s : essais 20 → 5, finalistes 5 → 1, puis essais encore 5 → 3 (3×30 + 200 = 290 s)", p.essais===3&&p.finalistes===1&&p.total_s===290&&!p.depasse, JSON.stringify([p.essais,p.finalistes]));
  p=rechPlan(B(100),20,30,200,true);
  verifie("100 s : le minimum (3 essais, 1 finaliste, la réelle) dépasse — gardé, et dit", p.essais===3&&p.finalistes===1&&p.depasse===true&&p.reduit===true&&
          p.total_s===490&&/ATTENTION : même le minimum/.test(p.texte)&&/lancé quand même/.test(p.texte), p.texte);
  p=rechPlan(B(1),2,30,200,false);
  verifie("planchers : 2 candidats seulement → 2 essais, 1 finaliste ; jamais plus de finalistes que d'essais", p.essais===2&&p.finalistes===1&&
          rechPlan(B(0,2,5),2,30,200,false).finalistes===2&&/ne donne que 2 candidat/.test(p.texte), p.texte);
  p=rechPlan(B(0),20,30,200,true);
  verifie("budget_s = 0 : rien n'est réduit, quelle que soit la durée", p.essais===20&&p.finalistes===5&&p.reduit===false&&p.depasse===false&&p.total_s===1800&&/^Sans limite/.test(p.texte));
  p=rechPlan(B(900),20,0,0,false);
  verifie("rien de chiffré : le budget n'est pas appliqué, et c'est dit", p.essais===20&&p.reduit===false&&/NON appliqué/.test(p.texte));
  verifie("budget_s absent (ancien cahier des charges) : 900 s", rechPlan(Object.assign(B(0),{budget_s:undefined}),20,30,200,false).budget_s===900);
  DUREE={rapide:30, complet:200};
  RECH.spec.budget_s=900;
  raz(); await rechLancer(true);
  e=RECH.etat;
  verifie("au lancement : chiffré (pcb et fil ; cms refusé à la pose), candidats redemandés à 5", nPrepare===4&&DEMANDES.join()==="20,5"&&e.essais.length===5, DEMANDES.join()+" / "+nPrepare);
  verifie("RECH.etat.plan : 5 essais, 3 finalistes, contre 20 et 5 demandés ; la recherche les suit", e.phase==="fini"&&e.plan.essais===5&&e.plan.finalistes===3&&
          e.plan.reduit&&e.plan.demandes.essais===20&&e.plan.demandes.finalistes===5&&e.finalistes.length===3&&
          LANCES.filter(l=>!l.complet).length===4&&LANCES.filter(l=>l.complet).length===3, JSON.stringify(e.plan));
  verifie("le suivi montre le plan réduit", /Temps maxi de 15 min : le plan demandé .* réduit à 5 essai/.test(SUIVI.innerHTML));
  d=await rechChiffrer();
  let memePlan=true; try{ assert.deepStrictEqual(d.plan,e.plan); }catch(_){ memePlan=false; }
  verifie("rechChiffrer rend le même plan", memePlan&&d.total_s===750, JSON.stringify(d.plan));
  RECH.spec.budget_s=100;
  raz(); await rechLancer(true);
  e=RECH.etat;
  verifie("le minimum dépasse : 3 essais et 1 finaliste sont lancés quand même, et le plan le dit", e.phase==="fini"&&e.essais.length===3&&e.finalistes.length===1&&
          e.plan.depasse===true&&/ATTENTION/.test(e.plan.texte)&&/ATTENTION : même le minimum/.test(SUIVI.innerHTML)&&e.meilleur===0, e.plan.texte);
  RECH.spec.budget_s=0;

  /* ----------------------------------------------------------------------- */
  console.log("11. La vérification sur la carte réelle, et le projet");
  let POSES_R=[], reellePossible=true, reelleErreur=null, PROJET=[];
  global.rechReelleCapturer=()=>{ ORDRE.push("reelle"); };
  global.rechReellePossible=()=>reellePossible;
  global.rechReellePoser=fin=>{
    if(reelleErreur)throw new Error(reelleErreur);
    RECH.etat.reelle_fin||POSES_R.push(fin.cand.id);
    CON.actif=false; CON.elements=[];                    // on sort de conception : la carte importée, augmentée du motif
    POSE=Object.assign({},fin.cand,{profondeur:fin.cand.profondeur-2});
  };
  global.rechProjetGarder=()=>{ PROJET.push(RECH.etat.phase); };
  CON.actif=false; CON.elements=[]; V.modele={};         // une carte importée est à l'écran
  raz(); await rechLancer(true);
  e=RECH.etat; m=e.finalistes[e.meilleur];
  verifie("la carte importée est mise de côté AVANT la capture de la carte équivalente", nConfirm===1&&ORDRE.join()==="reelle,carte", ORDRE.join());
  verifie("faite : le retenu (c08r) est posé sur la carte réelle et simulé une fois, aux réglages d'usine", POSES_R.join()==="c08r"&&LANCES.length===19+5+1&&
          LANCES[24].complet&&LANCES[24].reglages.a.energie===-40&&LANCES[24].reglages.m.res_air===0, POSES_R.join()+" "+LANCES.length);
  verifie("puis le calcul fin : deux mailles, × 0,7 et × 0,5, sans rayonnement ; rien ne reste resserré, et c'est dit", FINES.map(x=>x.cand.id+x.reglages.m.facteur+x.reglages.n.actif).join()==="c08r0.7false,c08r0.5false"&&
          !ANT.maillage.facteur&&ANT.nf2ff.actif===true&&e.reelle_fin===null&&e.reelle.resultat.fins.length===2&&e.reelle.resume.fins===2&&/refait avec une maille plus fine \(× 0,7 puis × 0,5\) : antenne seule à/.test(e.reelle.resume.controle), JSON.stringify([FINES.length, e.reelle.resume]));
  verifie("faite : RECH.etat.reelle est noté comme une phase complète", e.phase==="fini"&&e.reelle&&e.reelle.erreur===null&&e.reelle.conforme===true&&
          e.reelle.note>0&&e.reelle.ecarts.length===4&&e.reelle.ecarts[1].ok===true&&e.reelle.resume.rendement===0.9&&e.reelle.resultat.nf2ff&&
          e.reelle_raison===null, JSON.stringify(e.reelle&&[e.reelle.erreur,e.reelle.conforme,e.reelle.note]));
  verifie("faite : son résultat est le sien (S11 moins creusé), pas celui de la carte équivalente", e.reelle.resultat!==m.complet.resultat&&
          e.reelle.resume.s11_min_db>m.complet.resume.s11_min_db+1, e.reelle.resume.s11_min_db+" / "+m.complet.resume.s11_min_db);
  verifie("à la fin, l'écran est reposé sur la carte équivalente avec le résultat du retenu", CON.actif===true&&POSE.id==="c08r"&&ANT.resultat===m.complet.resultat);
  verifie("le suivi dit la vérification réelle", /Vérification sur la carte réelle : conforme \(f₀ \d+ MHz, S11 pire -[\d,]+ dB, efficacité -0,5 dB\)/.test(SUIVI.innerHTML),
          SUIVI.innerHTML.replace(/<table[\s\S]*<\/table>/,""));
  verifie("rechProjetGarder est appelé à chaque changement de phase et à la fin", PROJET.join()==="rapide,complet,reelle,fini", PROJET.join());
  egal=true; try{ assert.deepStrictEqual(JSON.parse(JSON.stringify(e)),e); }catch(_){ egal=false; }
  verifie("l'état avec `reelle` et `plan` fait l'aller-retour JSON, et il est gardé", egal&&JSON.parse(STOCK["antenne.recherche.etat"]).reelle.conforme===true);
  RECH.spec.budget_s=900; DUREE={rapide:30, complet:60};
  d=await rechChiffrer();
  verifie("le devis compte la vérification réelle quand elle aura lieu (18 essais au lieu de 20)", d.plan.essais===18&&d.reelle_s===60&&d.total_s===900, d.texte);
  {
    const prep=global.oePreparer;                         // la vraie carte : maille plus fine, 5 fois le devis
    global.oePreparer=async()=>(ANT.modele={estimation:{duree_s:CON.actif?(await prep()).estimation.duree_s:300}});
    d=await rechChiffrer();
    verifie("elle est comptée au devis de la VRAIE carte, pas de l'équivalente (300 s, donc 10 essais)", d.reelle_s===300&&d.plan.essais===10&&d.total_s===900, d.texte);
    reelleErreur="refusée";
    d=await rechChiffrer();
    verifie("vraie carte refusée au devis : une simulation complète, comme avant", d.reelle_s===60&&d.plan.essais===18, d.texte);
    reelleErreur=null; ANT.modele=null; global.oePreparer=prep;
  }
  RECH.spec.budget_s=0;

  reelleErreur="le net de masse est introuvable\ndétail";
  raz(); PROJET=[]; await rechLancer(true);
  e=RECH.etat;
  verifie("pose refusée : notée dans reelle.erreur, la recherche finit quand même avec son retenu", e.phase==="fini"&&e.reelle.erreur==="le net de masse est introuvable"&&
          e.reelle.resultat===null&&e.reelle.conforme===false&&e.finalistes[e.meilleur].cand.id==="c08r"&&LANCES.length===24&&
          /Vérification sur la carte réelle : en erreur — le net de masse est introuvable/.test(SUIVI.innerHTML)&&PROJET[PROJET.length-1]==="fini", JSON.stringify(e.reelle));
  reelleErreur=null;
  raz(); surSuivi=async k=>k===25?"arrete":null;         // le solveur s'arrête sur la carte réelle
  await rechLancer(true);
  e=RECH.etat;
  verifie("calcul échoué sur la carte réelle : noté, la recherche finit", e.phase==="fini"&&e.reelle.erreur==="arrete"&&e.meilleur>=0&&POSE.id==="c08r"&&CON.actif===true);

  reellePossible=false; POSES_R=[];
  raz(); await rechLancer(true);
  e=RECH.etat;
  verifie("carte importée plus en mémoire : reelle null, la raison est dite", e.phase==="fini"&&e.reelle===null&&/plus en mémoire/.test(e.reelle_raison)&&
          POSES_R.length===0&&LANCES.length===24&&/NON faite — la carte importée n'est plus en mémoire/.test(SUIVI.innerHTML), e.reelle_raison);
  reellePossible=true;
  V.fichier="dessin.xml"; CON.elements=[{type:"rect", x1:0, y1:0, x2:1, y2:1}];   // une autre carte, DESSINÉE : l'écran est en conception à la capture, et ce n'est pas l'un de nos essais
  raz(); await rechLancer(true);
  e=RECH.etat;
  verifie("partie d'une carte dessinée : pas de vérification réelle, même si une carte importée traîne en mémoire", e.phase==="fini"&&e.reelle===null&&
          /pas de carte importée : la recherche est partie d'une carte dessinée/.test(e.reelle_raison)&&POSES_R.length===0, e.reelle_raison);
  V.fichier="client.xml"; CON.actif=false; CON.elements=[];

  /* « Chiffrer » pose un essai : l'écran passe en conception et son fichier est renommé. « Lancer » ensuite ne doit pas recapturer. */
  raz(); await rechChiffrer();
  V.fichier="conception";
  await rechLancer(true);
  e=RECH.etat;
  verifie("Chiffrer puis Lancer : la carte importée n'est pas oubliée, la vérification réelle se fait", e.phase==="fini"&&!!e.reelle&&!e.reelle_raison, e.phase+" "+e.reelle_raison);
  V.fichier="client.xml"; CON.actif=false; CON.elements=[];

  raz();
  surSuivi=async k=>{ if(k===25){ photo=STOCK["antenne.recherche.etat"]; return "mort"; } };
  await rechLancer(true);
  e=RECH.etat;
  const p3=JSON.parse(photo);
  verifie("coupée pendant la vérification réelle : phase « reelle », tâche et retenu gardés", p3.phase==="reelle"&&p3.tache&&p3.finalistes[p3.meilleur].cand.id==="c08r"&&
          e.phase==="arrete"&&e.reprise==="reelle"&&!rechEnCours(), JSON.stringify([p3.phase,p3.tache,e.phase]));
  COURANT={cand:Object.assign({},e.finalistes[e.meilleur].cand,{profondeur:22.2}), complet:true};
  STOCK["antenne.recherche.etat"]=photo;
  RECH.etat=null; RECH.carte=null; ANT.tache=null; ANT.resultat=null; POSES_R=[]; reellePossible=false;   // la mémoire de 45 est perdue
  raz();
  (ECOUTE.DOMContentLoaded||[]).forEach(f=>f());
  await attendre();
  e=RECH.etat;
  verifie("reprise après rechargement : le suivi de la tâche reprend, sans reposer ni relancer, et la vérification est notée", e.phase==="fini"&&SUIVIS[0]===p3.tache&&
          LANCES.length===0&&POSES_R.length===0&&e.reelle&&e.reelle.erreur===null&&e.reelle.conforme===true&&e.reelle.resultat.nf2ff&&
          e.finalistes[e.meilleur].cand.id==="c08r", JSON.stringify([e.phase,e.reelle&&e.reelle.erreur]));
  STOCK["antenne.recherche.etat"]=JSON.stringify(Object.assign({},p3,{tache:null}));
  RECH.etat=null; RECH.carte=null; raz();
  (ECOUTE.DOMContentLoaded||[]).forEach(f=>f());
  verifie("relue en phase « reelle » sans tâche : rangée « arrete », rien ne repart seul", RECH.etat.phase==="arrete"&&RECH.etat.reprise==="reelle"&&LANCES.length===0);
  await rechLancer();
  e=RECH.etat;
  verifie("« Lancer » la finit : la carte importée n'étant plus en mémoire, la raison est dite", e.phase==="fini"&&e.reelle===null&&/rechargée/.test(e.reelle_raison)&&
          LANCES.length===0&&e.finalistes[e.meilleur].cand.id==="c08r", e.reelle_raison);
  reellePossible=true;
  raz(); surSuivi=async k=>{ if(k===25){ await rechArreter(); return "arrete"; } };
  await rechLancer(true);
  e=RECH.etat;
  verifie("« Arrêter » pendant la vérification réelle : arrêtée, rien n'est noté", e.phase==="arrete"&&e.reprise==="reelle"&&e.reelle===null&&e.tache===null&&
          /Vérification du retenu sur la carte réelle — arrêtée/.test(SUIVI.innerHTML), e.phase);
  surSuivi=null; POSES_R=[];
  await rechLancer();
  e=RECH.etat;
  verifie("« Lancer » refait la vérification réelle seule", e.phase==="fini"&&POSES_R.join()==="c08r"&&LANCES.length===26&&e.reelle.conforme===true, LANCES.length);

  { /* La retouche mesurée est SIMULÉE : un calcul lancé pour le motif retouché, pas le suivi du calcul fini. */
    const vraie=rechRetoucher;
    global.rechRetoucher=cand=>/s$/.test(cand.id)?null:Object.assign({},cand,{id:cand.id+"s", retouche:"longueur × 0,9"});
    raz(); await rechLancer(true);
    /* le temps maxi passé : plus de retouche dès qu'un finaliste est conforme, toujours sinon */
    const lances=LANCES, reste=global.rechTempsReste, seuil=RECH.spec.s11_db;
    const suite=async()=>{ raz(); await rechLancer(true); return LANCES.map(l=>l.cand.id).filter(id=>/s$/.test(id)).join(); };
    RECH.spec.s11_db=-10;                // c06r manque l'efficacité, c09r est conforme avant lui
    const libre=await suite(); global.rechTempsReste=()=>false;
    const passe=await suite(); RECH.spec.s11_db=-60;
    const aucun=await suite();
    global.rechTempsReste=reste; RECH.spec.s11_db=seuil; LANCES=lances;
    verifie("temps maxi passé : un raté est retouché tant qu'aucun finaliste n'est conforme, plus ensuite",
            /c06rs/.test(libre)&&!/c06rs/.test(passe)&&/s$/.test(aucun), libre+" / "+passe+" / "+aucun);
    global.rechRetoucher=vraie;
    verifie("retouche mesurée : le motif retouché est bien lancé au solveur", LANCES.some(l=>/s$/.test(l.cand.id)&&l.complet), LANCES.map(l=>l.cand.id).join());
  }

  /* ----------------------------------------------------------------------- */
  console.log("11 bis. L'efficacité cherchée avec le S11");
  { const fin0=RECH.spec.finalistes, reelle0=reellePossible; RECH.spec.finalistes=1; reellePossible=false;
    verifie("efficacité manquante : 38 % pour −3 dB demandés, 0,9 dB au-delà du jeu ; tenue ou pas demandée, 0",
            proche(rechManqueEff({rendement:0.38}, SPEC), 0.902, 1e-3)&&rechManqueEff({rendement:0.6}, SPEC)===0&&rechManqueEff({rendement:0.1}, {rendement_db:null})===0);
    raz(); await rechLancer(true);
    let e=RECH.etat;
    verifie("finaliste au S11 tenu mais à 40 % : pas retouché, la relève prend le suivant qui tient l'efficacité",
            ids(e.finalistes)==="c10r c09r"&&e.releves===1&&e.finalistes[e.meilleur].cand.id==="c09r"&&e.finalistes[e.meilleur].complet.conforme===true&&
            LANCES.filter(l=>l.complet).length===2, ids(e.finalistes)+" "+LANCES.filter(l=>l.complet).length);
    RENDEMENT.c10=0.3; raz(); await rechLancer(true); delete RENDEMENT.c10;
    e=RECH.etat;
    verifie("mesurée à 30 % dès l'essai rapide : elle ne passe plus en simulation complète", e.finalistes[0].cand.id==="c09r"&&!e.releves, ids(e.finalistes));
    e.essais.forEach(x=>{ if(x.rapide.resume)x.rapide.resume.rendement=0.3; }); e.releves=0; e.finalistes=[{cand:{id:"c10r"}, complet:{conforme:false, ecarts:[{id:"s11", ok:true}], resume:{rendement:0.4}}}];
    verifie("aucun essai ne tient l'efficacité : pas de relève", rechReleve()===false&&e.finalistes.length===1);
    RECH.spec.finalistes=fin0; reellePossible=reelle0; }

  /* ----------------------------------------------------------------------- */
  console.log("12. La recorrection sur la carte réelle");
  {
    /* La carte réelle déplace la résonance : `decale` multiplie le f0 du motif posé. `sourde` : elle
       ne répond pas à la retouche (résonance fixée par autre chose que la longueur). */
    let decale=0.95, sourde=false;
    const poserReelle=global.rechReellePoser;
    global.rechReellePoser=fin=>{
      RECH.etat.reelle_fin||POSES_R.push(fin.cand.id);
      CON.actif=false; CON.elements=[];
      POSE=Object.assign({},fin.cand,{profondeur:fin.cand.profondeur-2, f0:sourde?FC*decale:fin.cand.f0*decale});
    };
    RENDEMENT.c08rs=0.9;
    const dessinDe=fin=>(typeof fin.complet.dessin==="string"?JSON.parse(fin.complet.dessin):fin.complet.dessin).el[0].id;
    CON.actif=false; CON.elements=[]; V.modele={}; V.fichier="client.xml"; reellePossible=true; POSES_R=[];
    raz(); await rechLancer(true);
    let e=RECH.etat, fin=e.finalistes[e.meilleur];
    verifie("non conforme sur la carte réelle : le retenu est retouché d'après SA mesure, reposé et resimulé une fois", POSES_R.join()==="c08r,c08rs"&&
            LANCES.length===26&&LANCES[25].cand.id==="c08rs"&&LANCES[25].complet&&proche(ACCORDS[ACCORDS.length-1][1]/ACCORDS[ACCORDS.length-1][2],0.95,0.01)&&fin.points.filter(x=>x.re===1).length===0, POSES_R.join()+" "+LANCES.length);
    verifie("la retouche fait mieux : elle est gardée, conforme, et le retenu EST le motif retouché (candidat et dessin)", e.phase==="fini"&&e.reelle.conforme===true&&
            fin.cand.id==="c08rs"&&dessinDe(fin)==="c08rs"&&e.reelle_essai===null&&/sur la carte réelle — mieux, gardé$/.test(e.reelle.resume.retouche),
            JSON.stringify([e.reelle.conforme,fin.cand.id,e.reelle.resume.retouche]));
    verifie("`premiere` garde ce que le motif d'avant mesurait sur la carte réelle", e.reelle.premiere.conforme===false&&
            proche(e.reelle.premiere.f0/FC,0.95,0.01)&&e.reelle.premiere.s11_pire_db>-10, JSON.stringify(e.reelle.premiere));
    verifie("le suivi dit la retouche, et l'écran ne montre pas un résultat d'un autre cuivre", /Retouche mesurée : .*sur la carte réelle — mieux, gardé/.test(SUIVI.innerHTML)&&
            POSE.id==="c08rs"&&ANT.resultat!==fin.complet.resultat);

    sourde=true; POSES_R=[];
    raz(); await rechLancer(true);
    e=RECH.etat; fin=e.finalistes[e.meilleur];
    verifie("la retouche ne fait pas mieux : motif précédent gardé, reposé sur la carte réelle, et c'est dit", e.phase==="fini"&&POSES_R.join()==="c08r,c08rs,c08r"&&
            LANCES.length===26&&fin.cand.id==="c08r"&&dessinDe(fin)==="c08r"&&e.reelle.conforme===false&&!e.reelle.premiere&&e.reelle_essai===null&&
            /pas mieux : motif précédent gardé$/.test(e.reelle.resume.retouche), POSES_R.join()+" "+e.reelle.resume.retouche);
    sourde=false;

    decale=1; POSES_R=[];
    raz(); await rechLancer(true);
    verifie("conforme d'emblée sur la carte réelle : aucune retouche, une seule simulation", POSES_R.join()==="c08r"&&LANCES.length===25&&!RECH.etat.reelle.resume.retouche);
    decale=0.95;

    /* le calcul fin : raté, il est dit et ne compte pas ; arrêté, il reprend où il en était sans refaire la vérification */
    decale=1;
    raz(); surSuivi=async k=>{ if(k===26){ ANT.tache.etat="echoue"; ANT.tache.detail="mémoire pleine"; ANT.resultat=null; const c=COURANT; COURANT={cand:{id:"c07"}}; setImmediate(()=>{ COURANT=c; }); } };
    await rechLancer(true); surSuivi=null;
    verifie("calcul fin raté : dit, pas compté, l'autre est fait", RECH.etat.phase==="fini"&&RECH.etat.reelle.resultat.fins.length===1&&/calcul fin NON fait — maille × 0,7 :/.test(RECH.etat.reelle.resume.controle), RECH.etat.reelle.resume.controle);
    raz(); surSuivi=async k=>{ if(k===27){ RECH_C.stop=true; return "arrete"; } };
    await rechLancer(true); surSuivi=null;
    const pf=RECH.etat.phase+RECH.etat.reprise+(RECH.etat.reelle_fin||{}).n;
    raz(); await rechLancer();
    verifie("arrêté au deuxième calcul fin : « Lancer » ne refait que lui", pf==="arretereelle1"&&LANCES.length===0&&FINES.length===1&&RECH.etat.phase==="fini"&&RECH.etat.reelle.resultat.fins.length===2, JSON.stringify([pf, LANCES.length, FINES.length, RECH.etat.phase]));
    decale=0.95;

    /* coupée pendant le calcul de la retouche : l'état garde la première vérification ET la retouche en cours */
    let photo=null;
    raz(); surSuivi=async k=>{ if(k===26){ photo=STOCK["antenne.recherche.etat"]; return "mort"; } };
    await rechLancer(true);
    const p4=JSON.parse(photo);
    verifie("coupée pendant la retouche : première vérification, retouche en cours et tâche sont gardées", p4.phase==="reelle"&&p4.tache&&p4.reelle.conforme===false&&
            p4.reelle_essai.cand.id==="c08rs"&&p4.reelle_essai.passe===1&&p4.finalistes[p4.meilleur].cand.id==="c08r", JSON.stringify([p4.phase,p4.tache,p4.reelle_essai&&p4.reelle_essai.cand.id]));
    COURANT={cand:Object.assign({},p4.reelle_essai.cand,{profondeur:p4.reelle_essai.cand.profondeur-2, f0:p4.reelle_essai.cand.f0*decale}), complet:true};
    STOCK["antenne.recherche.etat"]=photo;
    RECH.etat=null; RECH.carte=null; ANT.tache=null; ANT.resultat=null; POSES_R=[]; reellePossible=false;
    raz();
    (ECOUTE.DOMContentLoaded||[]).forEach(f=>f());
    await attendre();
    e=RECH.etat; fin=e.finalistes[e.meilleur];
    verifie("reprise après rechargement : le calcul suivi est celui de la RETOUCHE, pas confondu avec la première vérification", e.phase==="fini"&&SUIVIS[0]===p4.tache&&
            LANCES.length===0&&POSES_R.length===0&&e.reelle.conforme===true&&e.reelle.premiere.conforme===false&&fin.cand.id==="c08rs"&&dessinDe(fin)==="c08rs",
            JSON.stringify([e.phase,e.reelle&&e.reelle.conforme,fin.cand.id]));
    reellePossible=true;

    /* LE CUIVRE D'ABORD */
    const fi=(conforme,note,reseau)=>({conforme, note, erreur:null, resume:reseau?{reseau:{}}:{}});
    verifie("classement des finalistes : conforme SEULE, puis conforme derrière un réseau (même mieux notée), puis non conforme",
            rechClasser([fi(false,-0.5), fi(true,4.2,true), fi(true,1.3), fi(true,0.4)], true).join()==="2,3,1,0"&&
            rechClasser([fi(false,-0.5), fi(true,4.2,true), fi(true,1.3)]).join()==="1,2,0");
    const rz=charge(20,0,50); rz.nf2ff={rendement:0.9, dmax_dbi:2, gain_dbi:1.5, gain_realise_dbi:1.4};
    const fr=Object.assign({resultat:rz}, rechNote(rz,RECH.spec,"complet",false), {resume:rechResume(rz,RECH.spec,false)});
    const dejaAdapte={id:"x", techno:"pcb", adapte:true};      // retenu derrière un réseau sur la carte équivalente
    const helice={id:"f", techno:"fil", motif:"helice"}, fh=Object.assign({}, fr);
    verifie("une hélice qui ne tient pas seule est jugée derrière le réseau, comme une imprimée",
            fh.conforme===false&&rechAdapterFiche(helice, fh)===true&&fh.conforme===true&&helice.adapte===true&&fh.resume.reseau.elements.length===2, JSON.stringify([fh.conforme, fh.note]));
    verifie("le réseau en dernier recours vaut pour une fiche de carte réelle jugée nue, une seule fois",
            fr.conforme===false&&rechAdapterFiche(dejaAdapte, fr)===true&&fr.conforme===true&&
            fr.resume.reseau.elements.length===2&&fr.resume.s11_pire_db<-10&&rechAdapterFiche(dejaAdapte, fr)===false, JSON.stringify([fr.conforme, fr.note]));

    /* une antenne imprimée dont la carte réelle fait une charge de 20 Ω, sans creux à déplacer */
    const cands0=global.rechCandidats;
    global.rechCandidats=(c,sp)=>cands0(c,sp).map(x=>Object.assign(x,{techno:"pcb"}));
    global.rechReellePoser=fin=>{ RECH.etat.reelle_fin||POSES_R.push(fin.cand.id); CON.actif=false; CON.elements=[]; POSE=fin.cand; ZCHARGE=[20,0]; };
    POSES_R=[];
    raz(); await rechLancer(true);
    ZCHARGE=null;
    e=RECH.etat; fin=e.finalistes[e.meilleur];
    verifie("imprimée, non conforme nue sur la carte réelle, rien à retoucher : jugée derrière le réseau en dernier recours, sans calcul de plus",
            e.phase==="fini"&&POSES_R.length===1&&LANCES.length===25&&e.reelle.conforme===true&&e.reelle.resume.reseau.elements.length===2&&
            e.reelle.resume.reseau.s11_pire_db_brut>-10&&fin.cand.adapte===true&&!fin.complet.resume.reseau,
            JSON.stringify([e.reelle.conforme, POSES_R, LANCES.length, e.reelle.resume.reseau&&e.reelle.resume.reseau.s11_pire_db_brut]));
    global.rechCandidats=cands0;
    global.rechReellePoser=poserReelle;
  }

  /* ----------------------------------------------------------------------- */
  console.log("13. L'essai de sensibilité dans la boucle, le temps maxi, le journal des simulations");
  {
    /* chaque finaliste : un essai de sensibilité (il ne fait pas mieux, mais il mesure), puis le pas qui s'en sert */
    const vraie=rechRetoucher, vus=[], JOURNAL=[];
    global.rechRetoucher=(cand, q, c, sp, points, reste)=>{
      vus.push([cand.id, (points||[]).length, reste]);
      if(/s$/.test(cand.id))return null;
      return points.length<2?Object.assign({}, cand, {id:cand.id+"s", sonde:true, pas:[0, 0.26], f0:cand.f0*1.05, retouche:"écart × 1,3 (essai de sensibilité)"})
                            :Object.assign({}, cand, {id:cand.id+"s", pas:[0.1, 0.3], profondeur:cand.profondeur+8, retouche:"pas calculé"});
    };
    global.PRJ={dispo:true}; global.PRJ_ROUTE="/api/projet";
    global.prjPost=(route, doc)=>{ JOURNAL.push([route, JSON.parse(JSON.stringify(doc))]); return Promise.resolve({}); };
    reellePossible=false; ZPORT=60;
    RENDEMENT.c10r=0.47;          // à peine sous les 50 % : à 0,4, seule l'efficacité manque et il n'est plus retouché
    raz(); await rechLancer(true);
    global.rechRetoucher=vraie; ZPORT=0; RENDEMENT.c10r=0.4;
    const e=RECH.etat, x=e.finalistes[0], id0=x.cand.id.replace(/s$/, "");
    verifie("un essai de sensibilité qui ne fait pas mieux n'arrête pas la retouche : il laisse son point, et le pas suivant s'en sert",
            vus.slice(0, 3).map(v=>v.join(":")).join()===[id0+":1:3", id0+":2:2", id0+"s:3:1"].join()&&x.cand.id===id0+"s"&&!x.cand.sonde&&
            x.points.length===3&&x.points[1].p[1]===0.26&&x.points[2].p[0]===0.1&&
            /essai de sensibilité\) — mesuré, motif précédent gardé ; puis pas calculé — mieux, gardé$/.test(x.complet.resume.retouche), JSON.stringify(vus.slice(0, 3))+" "+x.complet.resume.retouche);
    const jl=JOURNAL.filter(j=>j[0]==="/api/projet/journal").map(j=>j[1].lignes[0]), sims=jl.filter(l=>l.type==="simulation");
    const lc=sims.find(l=>l.phase==="complet"&&l.pas);
    verifie("journal : la carte une fois, sous son empreinte, puis une ligne par calcul fini — essais rapides, simulations complètes, essais de sensibilité compris",
            jl[0].type==="carte"&&jl[0].id===rechEmpreinte(RECH.carte)&&jl[0].carte.L===20&&jl.filter(l=>l.type==="carte").length===1&&
            sims.length===LANCES.filter(l=>l.cand.id!=="c07").length&&sims.every(l=>l.carte===jl[0].id)&&sims.some(l=>l.phase==="rapide")&&
            sims.filter(l=>l.phase==="complet").length===LANCES.filter(l=>l.complet).length, jl.length+" ligne(s) pour "+LANCES.length+" calcul(s)");
    verifie("… chaque ligne dit le motif, ses cotes, son réglage, ce que le port a mesuré et la courbe réduite (MHz, dB)",
            lc&&lc.motif&&lc.techno&&lc.cotes&&lc.pas.length===2&&lc.f0>2e9&&lc.z[0]===60&&lc.f1===SPEC.f1&&lc.s11_pire_db<0&&lc.rendement>0&&
            lc.courbe.length>20&&lc.courbe.length<=RECH_JOURNAL_PTS&&lc.courbe[0][0]===2000&&lc.courbe[0][1]<0, lc&&JSON.stringify(lc).slice(0, 300));
    const lr=sims.find(l=>l.phase==="rapide"&&lc.id.replace(/[rs]+$/, "")===l.id);
    verifie("… et relie chaque finaliste à son essai rapide : même recherche, même numéro", lr&&lr.recherche===lc.recherche&&lc.recherche===RECH.etat.debut&&sims.every(l=>l.recherche&&l.id), JSON.stringify([lr&&lr.id, lc.id, lc.recherche]));
    const fc=Array.from({length:401}, (_, i)=>2e9+i*1e6), js11=rechJournalS({f:fc, s11_re:fc.map((_, i)=>Math.cos(i/50)), s11_im:fc.map((_, i)=>Math.sin(i/50))});
    verifie("… avec le S11 complexe, un point sur deux des 401 du solveur, bords compris", js11.re.length===201&&js11.im.length===201&&js11.f[0]===2000&&js11.f[1]===2&&js11.re[200]===+Math.cos(8).toFixed(4));
    {
      const sauve=RECH.spec.client; RECH.spec.client={usage:{ignore:false, ou:"main", dist:3}, reseau:{ignore:true, z:35}, regles:{ignore:false, ecart:0.2, via:0.3}};
      const lu=rechJournalLigne("rapide", x.cand, x.complet, null); RECH.spec.client=undefined;
      const nu=rechJournalLigne("rapide", x.cand, x.complet, null); RECH.spec.client=sauve;
      verifie("… et ce que le client a répondu qui change la physique : l'usage ; une question ignorée n'y est pas, ni un champ vide", JSON.stringify(lu.client)==='{"usage":{"ignore":false,"ou":"main","dist":3}}'&&!("client" in nu), JSON.stringify([lu.client, nu.client]));
    }
    PRJ.dispo=false; JOURNAL.length=0;
    rechJournal("complet", x.cand, x.complet);
    verifie("sans dossier de projets joignable : rien n'est envoyé, et rien ne casse", JOURNAL.length===0);
    delete global.PRJ; delete global.PRJ_ROUTE; delete global.prjPost;
    /* LES MODÈLES DU CHOIX ET DE LA COURBE (54-bayes.js, 53-poles.js), branchés dans la recherche */
    {
      raz(); await rechLancer(true);
      global.rechNb=v=>String(+(+v).toFixed(2)).replace(".", ",");      // 41-candidats.js, absent de ce banc
      const seuls=RECH.etat.finalistes.map(x=>x.cand.id), nEssais=RECH.etat.essais.length, tours=[];
      const rangs=rechClasser(RECH.etat.essais.map(x=>x.rapide)), dernier=RECH.etat.essais[rangs[rangs.length-1]].cand.id;
      global.bayChoisir=e=>{ tours.push([e.phase, e.k, !!e.essais[e.k].rapide]); return false; };
      global.polPrevoir=(carte, cand)=>cand.id.indexOf(dernier)===0?-22:-5;
      raz(); await rechLancer(true);
      verifie("le choix d'essai est demandé avant chaque essai rapide, une fois, jamais en phase complète",
              tours.length===nEssais&&tours.every((x, i)=>x[0]==="rapide"&&x[1]===i&&!x[2]), JSON.stringify(tours));
      const f=RECH.etat.finalistes;
      verifie("le modèle de la courbe actif : le finaliste qu'il promet passe devant, même dernier de l'essai rapide, et la note le dit",
              f[0].cand.id.indexOf(dernier)===0&&f[0].cand.prevu_db===-22&&/dB prévus au pire de la bande/.test(f[0].cand.note)&&f.length===seuls.length&&seuls[0].indexOf(dernier)!==0, JSON.stringify([seuls, f.map(x=>x.cand.id), dernier]));
      global.polPrevoir=()=>null;
      raz(); await rechLancer(true);
      verifie("le modèle inactif : les mêmes finalistes qu'avant, dans le même ordre", RECH.etat.finalistes.map(x=>x.cand.id).join()===seuls.join(), RECH.etat.finalistes.map(x=>x.cand.id).join()+" / "+seuls.join());
      delete global.polPrevoir; delete global.bayChoisir;
    }
    /* le temps maxi ne borne que la retouche d'un finaliste déjà conforme */
    const garde=RECH.etat, il_y_a=sec=>new Date(Date.now()-sec*1000).toISOString();
    RECH.etat={debut:il_y_a(600), plan:{budget_s:900, complet_s:400, finalistes:2}};
    const reste600=rechTempsReste();
    RECH.etat.debut=il_y_a(800);
    const reste800=rechTempsReste();
    RECH.etat.plan.budget_s=0;
    verifie("temps maxi : une simulation complète de plus doit y tenir (600 + 200 ≤ 900, pas 800 + 200) ; sans limite, toujours", reste600===true&&reste800===false&&rechTempsReste()===true);
    RECH.etat=garde;
  }

  console.log("\n"+ok+" vérification(s) réussie(s), "+ko.length+" ratée(s)");
  if(ko.length){ ko.forEach(n=>console.log("  RATE "+n)); process.exit(1); }
})().catch(err=>{ console.log("  RATE le banc a planté : "+(err&&err.stack||err)); process.exit(1); });
