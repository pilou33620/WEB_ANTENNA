/* Banc des salves de fabrication et de test (js/50-apprentissage.js + js/51-salve.js + js/42-recherche.js)
   Exécution : node test/banc-salve.js (sans navigateur ni openEMS). */
"use strict";
const fs=require("fs"), path=require("path");
let ok=0; const ko=[];
function verifie(nom, cond, detail){
  if(cond){ ok++; console.log("  ok   "+nom); }
  else{ ko.push(nom); console.log("  RATE "+nom+"   "+(detail===undefined?"":detail)); }
}
const proche=(a, b, eps)=>Math.abs(a-b)<(eps||1e-6);

/* --- Environnement minimal commun aux modules 42, 50 et 51 --- */
const STOCK={};
global.localStorage={
  getItem:k=>Object.prototype.hasOwnProperty.call(STOCK, k)?STOCK[k]:null,
  setItem:(k, v)=>{ STOCK[k]=String(v); }
};
const ECOUTE={};
global.window={
  confirm:()=>{ CONFIRMS++; return true; },
  addEventListener:(ev, fn)=>{ (ECOUTE[ev]=ECOUTE[ev]||[]).push(fn); }
};
global.document={getElementById:()=>null};
global.location={search:""};
if(typeof global.File==="undefined"){
  global.File=class File{
    constructor(parts, name, opts){ this.name=name; this.type=(opts&&opts.type)||""; this._txt=parts.join(""); }
    async text(){ return this._txt; }
  };
}

let CONFIRMS=0, OUVERT=0, DISQUE=20*1024*1024*1024;
let JOURNAL=[], EFFACES=[], RAPPORTS=[], CARTES_CHARGEES=[];
global.PRJ_ROUTE="/api/projet";
global.PRJ={dispo:true};
global.OE_ROUTE="/api/openems";
global.RECH_MOTIFS={pcb:["ifa", "mifa", "monopole"], fil:["brin", "helice"], cms:["cms"], fente:["fente"], patch:["patch"]};
global.RECH_NOMS={ifa:"F inversé (IFA)", mifa:"F inversé à méandres (MIFA)", monopole:"Monopôle imprimé",
                  fente:"Fente quart d'onde dans la masse", brin:"Brin coudé (fil)", helice:"Hélice (fil)", patch:"Patch céramique"};
global.RECH={
  spec:{s11_db:-10, rendement_db:-3, dir_max_dbi:null, gain_min_dbi:null, technos:["pcb"], protocole:"ble",
        f1:2.4e9, f2:2.4835e9, stricte:false, piste_min:0, piste_max:0, essais:20, finalistes:5, budget_s:900,
        patch:{L:25, W:25, H:4, er:20}},
  zone:{x1:0, y1:30, x2:20, y2:40, h:0},
  carte:null, etat:null
};
global.RECH_UI={msg:"", devis:""};
global.ANT={bande:{f1:2e9, f2:3e9}, arret:{energie:-40, nmax:0}, nf2ff:{actif:true}, maillage:{res_air:0, res_die:0},
            primitives:[], port:{R:50}, modele:{estimation:{duree_s:10, cellules:50000}}, resultat:null, tache:null, netMasse:-1};
global.CON={actif:false, elements:[], pile:[{k:"cu", ep:0.035}, {k:"die", ep:1.6, er:4.3}, {k:"cu", ep:0.035}]};
global.V={modele:{nets:["GND"]}, fichier:""};
global.antKmm=()=>1;
global.conEtatDessin=()=>JSON.stringify({el:[], pile:CON.pile});
global.rechRepere=c=>({a:c.zone.x2-c.zone.x1, p:c.zone.y2-c.zone.y1, masse:c.zone.y1});
global.rechNb=v=>String(+(+v).toFixed(2)).replace(".", ",");
global.rechClone=o=>JSON.parse(JSON.stringify(o));
global.rechAccorder=(c, f0, f)=>{
  if(!c||!c.accord||!c.cotes||!(f0>0)||!(f>0))return null;
  const n=rechClone(c);
  n.id=c.id+"r";
  n.cotes[c.accord]=+(c.cotes[c.accord]*f0/f).toFixed(3);
  return n;
};
global.rechRendre=()=>{};
global.rechGarder=()=>{};
global.rechOuvrir=()=>{ OUVERT++; };
global.rechReellePossible=()=>true;
global.rechReellePoser=async()=>{};
global.apiConnecter=async()=>({dispo:true});
global.prjSonder=async()=>{ PRJ.dispo=true; return PRJ; };
global.oeEtat=async()=>({dispo:true, lancer:true, disque_libre_octets:DISQUE});
global.oeAppel=async route=>{
  if(route===OE_ROUTE)return {dispo:true, lancer:true, disque_libre_octets:DISQUE};
  throw new Error("route inattendue "+route);
};
global.oePost=async route=>{
  if(route.startsWith(OE_ROUTE+"/effacer?id=")){ EFFACES.push(decodeURIComponent(route.split("id=")[1])); return {efface:true}; }
  return {};
};
global.oePreparer=async()=>ANT.modele;
global.oeArreter=async()=>({arrete:true});
global.prjFermer=async()=>({ouvert:null});
global.prjAppel=async route=>{
  if(route===PRJ_ROUTE+"/journal")return {lignes:JOURNAL.map(l=>Object.assign({v:APPR_MAILLE}, l))};
  return {};
};
global.prjPost=async(route, doc)=>{
  if(route===PRJ_ROUTE+"/journal"){ JOURNAL.push.apply(JOURNAL, JSON.parse(JSON.stringify(doc.lignes))); return {lignes:doc.lignes.length}; }
  if(route===PRJ_ROUTE+"/rapport-salve"){ RAPPORTS.push(JSON.parse(JSON.stringify(doc))); return {dossier:"/projets", html:"rapport-salve-test-"+doc.date+".html", json:"rapport-salve-test-"+doc.date+".json"}; }
  return {};
};

/* Charge 42-recherche.js, 50-apprentissage.js et 51-salve.js dans l'ordre d'index.html */
for(const nom of ["42-recherche.js", "50-apprentissage.js", "51-salve.js"]){
  const src=fs.readFileSync(path.join(__dirname, "..", "js", nom), "utf8")
    .replace(/^"use strict";/, "").replace(/^(const|let) /gm, "var ");
  (0, eval)(src);
}

/* --- Loi physique déterministe pour le banc (IFA : f ∝ La^-0.67 * d^0.32 * er^-0.3 * h^-0.05) --- */
const loiF=(c, q)=>3.4e10*Math.pow(q.La, -0.67)*Math.pow(q.d, 0.32)*Math.pow(c.pile[1].er, -0.3)*Math.pow(c.pile[1].ep, -0.05);
const loiR=q=>50*(20/q.La)*Math.pow(q.ha/5, 0.4);

function courbeS11(f1, f2, f0, R, minDb){
  const N=41, fs=[], s11=[], zr=[], zi=[];
  const fmin=f1*0.7, fmax=f2*1.35;
  for(let i=0; i<N; i++){
    const f=fmin+(fmax-fmin)*i/(N-1);
    const dx=(f-f0)/(f0*0.035);
    const db=minDb/(1+dx*dx);
    fs.push(f); s11.push(+db.toFixed(2)); zr.push(R); zi.push(dx*25);
  }
  return {f:fs, s11_db:s11, z_re:zr, z_im:zi, f0:f0, s11_min_db:minDb, z0_re:R, z0_im:0,
          bp_f1:f0*0.97, bp_f2:f0*1.03, nf2ff:{rendement:0.8, dmax_dbi:2.5, gain_dbi:1.5, gain_realise_dbi:1.2}};
}

/* Fabrique un journal d'entraînement qui active le modèle `ifa` (20 cartes, 3 finalistes et une retouche chacune) :
   le finaliste réaccordé d'après l'essai rapide tombe 1,14 fois trop bas, comme dans le faux solveur plus bas. */
function journalActifIfa(){
  const h=apprAlea(42), entre=(a, b)=>a+(b-a)*h(), l=[];
  for(let i=0; i<20; i++){
    const L=entre(35, 80), W=entre(35, 80), p=entre(6, 14);
    const c={L:L, W:W, pile:[{k:"cu", ep:0.035}, {k:"die", ep:[0.8, 1, 1.6][i%3], er:entre(4.1, 4.6)}, {k:"cu", ep:0.035}],
             zone:{x1:0, y1:W-p, x2:entre(15, 30), y2:W, h:0}, bord:"haut", origine:[0, 0], masse:null};
    l.push({type:"carte", id:"k"+i, carte:c});
    const fc=[2.44e9, 5.5e9, 1.58e9][i%3];
    for(let j=0; j<4; j++){
      const q={d:entre(2, 6), ha:entre(3, 8), wb:1, masseTop:0};
      const vise=fc*(j<3?entre(0.995, 1.005)/1.14:entre(0.9, 1.1));
      q.La=Math.pow(vise/loiF(c, Object.assign({La:1}, q)), -1/0.67);
      l.push({type:"simulation", phase:"complet", carte:"k"+i, motif:"ifa", f1:fc*0.98, f2:fc*1.02, cotes:q, place:{pos:["debut", "centre", "fin"][j%3]},
              pas:j>=3?[0.01*j, 0]:null, f0:loiF(c, q), z:[loiR(q), 0], sans_resonance:false, duree_s:40});
    }
  }
  return l;
}

(async function(){
  console.log("1. Lecture des paramètres d'adresse (salveParametres)");
  {
    verifie("sans paramètre salve : null", salveParametres("")===null&&salveParametres("?mode=expert")===null&&salveParametres("?salve=autre")===null);
    const fDef=salveParametres("?salve=fabrique");
    verifie("fabrique par défaut : 300 cartes, graine null (Math.random), tous les types",
            fDef&&fDef.nom==="fabrique"&&fDef.cartes===300&&fDef.graine===null&&fDef.types.join()===APPR_FABRIQUE.join());
    const fArg=salveParametres("?salve=fabrique&cartes=150&graine=1&types=ifa,mifa,inconnu");
    verifie("fabrique paramétrée : cartes=150, graine=1, types filtrés",
            fArg&&fArg.cartes===150&&fArg.graine===1&&fArg.types.join()==="ifa,mifa");
    const f0=salveParametres("?salve=fabrique&cartes=3&graine=0");
    verifie("graine=0 reconnue comme entier (pas Math.random)", f0&&f0.graine===0&&f0.cartes===3);
    const tDef=salveParametres("?salve=test");
    verifie("test par défaut : par_type=5, graine=900001",
            tDef&&tDef.nom==="test"&&tDef.par_type===5&&tDef.graine===900001&&tDef.types.join()===APPR_FABRIQUE.join());
    const mArg=salveParametres("?salve=maillage&cas=mifa-0,8|ifa-1,6");
    verifie("étude de maillage : ses cas", mArg.nom==="maillage"&&mArg.cas.join()==="mifa-0,8,ifa-1,6", JSON.stringify(mArg));
    const tArg=salveParametres("?salve=test&par_type=2&graine=1234&types=ifa");
    verifie("test paramétré : par_type=2, graine=1234, types=[ifa]",
            tArg&&tArg.par_type===2&&tArg.graine===1234&&tArg.types.join()==="ifa");
  }

  console.log("2. Salve de fabrication pilotable, reproductible, nettoyage temporaire et garde-fou disque");
  {
    /* Simule le cycle charger -> rechLancer sans openEMS */
    let carteCourante=null, tacheSeq=0, modeSimu="ok", arreterApres=0, nbAppels=0;
    const vraieRechLancer=rechLancer;
    const cartesVues=[];
    global.charger=async f=>{
      const xml=await f.text();
      carteCourante={nom:f.name, xml:xml};
      V.modele={nets:["GND"]}; V.fichier=f.name; CON.actif=false;
      cartesVues.push({nom:f.name, xml:xml});
    };
    let etatPendantFabrique="";
    global.rechLancer=async()=>{
      nbAppels++;
      const tId="tache-"+(++tacheSeq);
      if(modeSimu==="perdu"){
        modeSimu="ok";
        RECH.etat={phase:"arrete", reprise:"rapide"};
        return;
      }
      if(modeSimu==="stop"&&nbAppels>=arreterApres){
        await rechArreter();
        RECH.etat={phase:"arrete", reprise:"rapide"};
        return;
      }
      const c={L:50, W:40, pile:CON.pile, zone:RECH.zone, bord:"haut", origine:[0, 0], masse:null};
      RECH.carte=c;
      RECH.etat={phase:"fini", debut:new Date().toISOString(), essais:[], finalistes:[], meilleur:-1};
      const lCarte={type:"carte", v:APPR_MAILLE, date:RECH.etat.debut, id:rechEmpreinte(c), carte:c};
      rechJournalEcrire([lCarte]);
      rechJournalEcrire([{type:"simulation", phase:"complet", carte:lCarte.id, motif:RECH.spec.motifs[0], duree_s:10}]);
      oePost(OE_ROUTE+"/effacer?id="+tId, {});
      etatPendantFabrique=apprEtat();
    };

    /* 2a. ?salve=fabrique&cartes=3&graine=7 : 3 cartes, sans confirmation, progression avec lignes */
    JOURNAL=[]; EFFACES=[]; CONFIRMS=0; OUVERT=0; cartesVues.length=0; DISQUE=20*1024*1024*1024;
    const r1=await salveDemarrerUrl("?salve=fabrique&cartes=3&graine=7");
    const run1=cartesVues.map(x=>({nom:x.nom, xml:x.xml}));
    verifie("?salve=fabrique&cartes=3&graine=7 : 3 cartes lancées sans window.confirm, panneau ouvert",
            r1&&r1.fait===3&&run1.length===3&&CONFIRMS===0&&OUVERT===1, JSON.stringify([r1, CONFIRMS, OUVERT]));
    verifie("apprEtat() affiche la carte, le type et le nombre de lignes journalisées",
            /Fabrique de données : carte 3 \/ 3/.test(etatPendantFabrique)&&/6 ligne\(s\) journalisée\(s\)/.test(etatPendantFabrique), etatPendantFabrique);

    /* 2b. Relancé avec la même graine : mêmes cartes (même nom IPC-2581, mêmes zones) */
    JOURNAL=[]; cartesVues.length=0;
    const r2=await salveDemarrerUrl("?salve=fabrique&cartes=3&graine=7");
    const run2=cartesVues.map(x=>({nom:x.nom, xml:x.xml}));
    verifie("même graine -> mêmes 3 cartes (même nom IPC-2581 et même XML/zones)",
            r2&&r2.fait===3&&run1.every((c, i)=>c.nom===run2[i].nom&&c.xml===run2[i].xml));

    /* 2c. Sous 5 Go libres : s'arrête avant la carte et le panneau le dit */
    const specAvant=JSON.stringify(RECH.spec), zoneAvant=JSON.stringify(RECH.zone);
    DISQUE=4.2*1024*1024*1024; cartesVues.length=0;
    const rDisque=await apprFabriquer(5, {graine:7, confirmer:false});
    verifie("sous 5 Go libres : la fabrique s'arrête sans lancer de carte, le panneau le dit et rend le cahier des charges",
            rDisque&&rDisque.fait===0&&rDisque.arret==="disque"&&cartesVues.length===0&&
            /5 Go/.test(RECH_UI.msg)&&/5 Go/.test(apprEtat())&&
            JSON.stringify(RECH.spec)===specAvant&&JSON.stringify(RECH.zone)===zoneAvant, RECH_UI.msg);

    /* 2d. Serveur muet sans RECH_C.stop : passe à la carte suivante sans la compter */
    DISQUE=20*1024*1024*1024; JOURNAL=[]; cartesVues.length=0; modeSimu="perdu";
    const rMuet=await apprFabriquer(2, {graine:9, types:["ifa"], confirmer:false, pause_ms:0});
    verifie("recherche arrêtée sans RECH_C.stop : la salve ne s'arrête pas et ne compte pas la carte perdue",
            rMuet&&rMuet.fait===2&&cartesVues.length===3, JSON.stringify([rMuet, cartesVues.length]));

    /* 2e. « Arrêter » (rechArreter) arrête la salve et rend le cahier des charges */
    JOURNAL=[]; cartesVues.length=0; modeSimu="stop"; nbAppels=0; arreterApres=2;
    const rStop=await apprFabriquer(5, {graine:9, types:["ifa"], confirmer:false, pause_ms:0});
    verifie("« Arrêter » interrompt la salve et restitue RECH.spec et RECH.zone intacts",
            rStop&&rStop.fait===1&&rStop.arret==="stop"&&
            JSON.stringify(RECH.spec)===specAvant&&JSON.stringify(RECH.zone)===zoneAvant, JSON.stringify(rStop));

    /* 2f. Les résonances sorties de la bande sont resimulées plus large, une par carte, une seule fois chacune */
    {
      const calcul=rechCalcul, poserEssai=rechPoserEssai, vues=[];
      const c0={L:50, W:40, pile:CON.pile, zone:RECH.zone, bord:"haut", origine:[0, 0], masse:null};
      const ligne=(id, motif, f0, plus)=>Object.assign({type:"simulation", phase:"complet", carte:"k0", recherche:"2026-12-21T10:00:00.000Z", id:id, motif:motif, techno:"pcb", f1:2.4e9, f2:2.4835e9,
        cotes:{La:f0/1e8}, place:{pos:"debut"}, pas:null, f0:f0, s11_min_db:-9, courbe:[1800, 1900, 2000, 2400, 2856].map(f=>[f, f===f0/1e6?-9:-2]), client:{usage:{ignore:false, ou:"main", dist:4}}}, plus);
      global.rechPoserEssai=()=>{ ANT.bande.f1=1800; ANT.bande.f2=2856; };
      global.rechCalcul=async function(poser, phase, adapte, cand){
        poser(); vues.push({id:cand.id, bande:[ANT.bande.f1, ANT.bande.f2], carte:RECH.carte.L, main:RECH.spec.client.usage.dist, debut:RECH.etat.debut});
        rechJournalEcrire([ligne(cand.id, cand.motif, 1.9e9, {cotes:cand.cotes, bande_large:true})]);
        return {};
      };
      JOURNAL=[{type:"carte", id:"k0", carte:c0}, ligne("c01r", "ifa", 1.8e9), ligne("c02r", "ifa", 2e9), ligne("c03r", "ifa", 2.856e9), ligne("c04r", "patch", 1.8e9), ligne("c05r", "helice", 1.8e9)];
      modeSimu="ok"; cartesVues.length=0;
      const r=await apprFabriquer(5, {graine:9, types:["ifa", "patch"], confirmer:false, pause_ms:0});
      vues.sort((x, y)=>x.id<y.id?-1:1);                          // tirées au hasard parmi celles au bord
      verifie("résonance au bord : resimulée plus bas, et plus haut aussi si elle est partie par là, sur sa carte et avec la demande de son client ; ni le creux vu, ni un autre type, ni un patch sans pavé",
              r.fait===5&&vues.map(q=>q.id).join()==="c01r,c03r"&&vues[0].bande.join()===[1.2e9, 2856].join()&&vues[1].bande[0]===1.2e9&&proche(vues[1].bande[1], 1.7*2.4835e9)&&
              vues.every(q=>q.carte===50&&q.main===4&&q.debut==="2026-12-21T10:00:00.000Z"), JSON.stringify([r, vues]));
      verifie("… et la fabrique rend toujours le cahier des charges", JSON.stringify(RECH.spec)===specAvant&&!RECH_C.enCours);
      global.rechCalcul=calcul; global.rechPoserEssai=poserEssai;
    }

    global.rechLancer=vraieRechLancer;
  }

  console.log("3. Calcul pur des 5 mesures A/B, règle des 5 cartes et rapport HTML/SVG");
  {
    /* Fabrique un lot de 5 cartes appariées A (sans modèle) vs B (avec modèle) */
    const mkCarte=(idx, motif, errA, retA, tA, confA, s11A, errB, retB, tB, confB, s11B, reseauA)=>{
      const f1=2.4e9, f2=2.48e9, fc=(f1+f2)/2;
      const mkLignes=(passe, errPct, nSims, tTot, depart)=>{
        const l=[{type:"simulation", phase:"rapide", motif:motif, f1:f1, f2:f2, duree_s:tTot*0.2, pas:null, depart:null, salve:{nom:"test", passe:passe, carte_test:idx}}];
        const f0=fc*Math.exp(errPct/100);
        l.push({type:"simulation", phase:"complet", motif:motif, f1:f1, f2:f2, f0:f0, cotes:{La:20}, place:{pos:"debut"}, pas:null, depart:depart, sans_resonance:false, duree_s:tTot*0.8/nSims, salve:{nom:"test", passe:passe, carte_test:idx}});
        for(let k=1; k<nSims; k++)
          l.push({type:"simulation", phase:"complet", motif:motif, f1:f1, f2:f2, f0:fc, cotes:{La:20+k}, place:{pos:"debut"}, pas:[0.05*k, 0], depart:depart, sans_resonance:false, duree_s:tTot*0.8/nSims, salve:{nom:"test", passe:passe, carte_test:idx}});
        return l;
      };
      const mkEtat=(conf, s11, reseau)=>({
        phase:"fini", meilleur:0,
        finalistes:[{cand:{id:"c1", motif:motif}, complet:{conforme:conf, erreur:null, ecarts:[{id:"s11", ok:conf||!!reseau}],
          resume:reseau?{s11_pire_db:-14, reseau:{s11_pire_db_brut:s11}}:{s11_pire_db:s11}}}]
      });
      return {carte_test:idx, motif:motif, nom:"HASARD-"+idx, f1:f1, f2:f2, spec:{s11_db:-10},
              A:{lignes:mkLignes("A", errA, retA, tA, null), etat:mkEtat(confA, s11A, reseauA)},
              B:{lignes:mkLignes("B", errB, retB, tB, "modele"), etat:mkEtat(confB, s11B, false)}};
    };

    /* 5 cartes IFA : le modèle réduit l'erreur de 10% -> 2%, les retouches de 3 -> 1, le temps de 100s -> 60s */
    const lot5=[
      mkCarte(1, "ifa", 10, 3, 100, true,  -12, 2, 1, 60, true, -14, false),
      mkCarte(2, "ifa",  8, 3, 100, false,  -8, 2, 1, 60, true, -13, true),   // A adapté par réseau : NON conforme nu, S11 brut -8
      mkCarte(3, "ifa", 12, 4, 120, true,  -11, 3, 2, 70, true, -15, false),
      mkCarte(4, "ifa",  9, 3,  90, true,  -10, 1, 1, 50, true, -12, false),
      mkCarte(5, "ifa", 11, 2,  90, false,  -7, 2, 1, 60, true, -11, false)
    ];
    const mA=salveMesurerPasse(lot5, "A"), mB=salveMesurerPasse(lot5, "B");
    verifie("erreur de départ : moyenne et médiane exactes en %",
            proche(mA.erreur.moy, 10, 1e-6)&&proche(mA.erreur.med, 10, 1e-6)&&proche(mB.erreur.moy, 2, 1e-6)&&proche(mB.erreur.med, 2, 1e-6));
    verifie("retouches : moyenne des simulations complètes par finaliste",
            proche(mA.retouches.moy, 3, 1e-6)&&proche(mB.retouches.moy, 1.2, 1e-6));
    verifie("temps : somme des duree_s par carte (moyenne 100 s vs 60 s)",
            proche(mA.temps.moy, 100, 1e-6)&&proche(mB.temps.moy, 60, 1e-6));
    verifie("conformité S11 sans réseau d'adaptation : une carte adaptée par réseau ne compte pas conforme",
            mA.conformite.nb===3&&mA.conformite.total===5&&proche(mA.conformite.part, 0.6)&&mB.conformite.nb===5&&mB.conformite.part===1);
    verifie("S11 au pire du retenu (antenne nue) : médiane exacte (-10 dB vs -13 dB)",
            proche(mA.s11_pire_db.med, -10)&&proche(mB.s11_pire_db.med, -13));
    verifie("départ modèle : 0 en passe A, 5/5 en passe B",
            mA.depart_modele.nb===0&&mB.depart_modele.nb===5);

    /* Règle des 5 cartes pour la conclusion */
    const c4=salveConclure(4, mA, mB);
    const c5=salveConclure(5, mA, mB);
    const cNeutre=salveConclure(5, mA, mA);
    const cPire=salveConclure(5, mB, mA);
    verifie("conclusion : sous 5 cartes -> pas d'effet mesurable ; à 5 cartes -> gain / neutre / pire",
            c4.verdict==="insuffisant"&&/au moins 5/.test(c4.texte)&&
            c5.verdict==="gain"&&/40,0 % de temps \/ 1,80 retouche/.test(c5.texte)&&
            cNeutre.verdict==="neutre"&&/Pas d'effet mesurable/.test(cNeutre.texte)&&
            cPire.verdict==="pire"&&/Le modèle fait pire/.test(cPire.texte),
            JSON.stringify([c4, c5, cNeutre, cPire]));

    /* Ligne sans_resonance (ex. brin) : exclue de l'erreur de départ et signalée dans le rapport */
    lot5[0].A.lignes.push({type:"simulation", phase:"complet", motif:"ifa", f1:2.4e9, f2:2.48e9, f0:2.4e9, cotes:{La:99}, place:{pos:"fin"}, pas:null, depart:null, sans_resonance:true, duree_s:10});
    const mAvecSR=salveMesurerPasse(lot5, "A");
    verifie("sans_resonance:true : exclue de l'erreur de départ et comptée pour le rapport",
            mAvecSR.erreur.n===5&&mAvecSR.sans_resonance.complet===1);

    /* Reprise court-circuit sur le premier calcul d'un finaliste : regroupée dans le même finaliste */
    const gr=salveGrouperFinalistes([
      {cotes:{La:20}, place:{pos:"debut"}, pas:null},
      {cotes:{La:20}, place:{pos:"debut"}, pas:null},
      {cotes:{La:21}, place:{pos:"debut"}, pas:[0.05, 0]},
      {cotes:{La:25}, place:{pos:"centre"}, pas:null}
    ]);
    verifie("salveGrouperFinalistes : une reprise court-circuit (mêmes cotes et place, pas:null) reste dans le même finaliste",
            gr.length===2&&gr[0].length===3&&gr[1].length===1, JSON.stringify(gr.map(g=>g.length)));

    /* Bilan complet et HTML autonome avec SVG */
    const depart={ifa:{n:96, cartes:12, actif:true, erreur:2.3, base:10.1, raison:""},
                  mifa:{n:12, cartes:2, actif:false, erreur:null, base:null, raison:"il faut 60 simulations complètes de 8 cartes, il y en a 12 de 2"}};
    const bilan=salveAnalyser({graine:900001, par_type:5}, lot5, depart, [{carte_test:99, motif:"ifa", nom:"HASARD-KO", raison:"aucun candidat ne tient"}]);
    const html=salveRapportHtml(bilan);
    verifie("rapport HTML autonome : tableau A/B, SVG écrit à la main, modèles au départ, types non testés, cartes refusées, JSON embarqué",
            html.startsWith("<!DOCTYPE html>")&&/<svg /.test(html)&&/Le modèle fait gagner/.test(html)&&
            /non testé/.test(html)&&/il faut 60 simulations/.test(html)&&/HASARD-KO/.test(html)&&
            /sans_resonance: true/.test(html)&&/id="salveJson"/.test(html));
  }

  console.log("4. Salve de test de bout en bout (avec le vrai moteur 42-recherche.js)");
  {
    /* Branche un faux solveur réaliste sous le VRAI rechLancer de 42-recherche.js */
    JOURNAL=journalActifIfa();
    EFFACES=[]; RAPPORTS=[]; CONFIRMS=0; DISQUE=20*1024*1024*1024;
    let simId=0, candPose=null, phasePose=null, tacheCourante=null;

    global.charger=async f=>{
      const xml=await f.text();
      const epM=xml.match(/layerOrGroupRef="CORE" thickness="([\d.]+)"/);
      const erM=xml.match(/DIELECTRIC_CONSTANT"><Property value="([\d.]+)"/);
      const ep=epM?+epM[1]:1.6, er=erM?+erM[1]:4.3;
      CON.pile=[{k:"cu", ep:0.035}, {k:"die", ep:ep, er:er}, {k:"cu", ep:0.035}];
      V.modele={nets:["GND"]}; V.fichier=f.name; CON.actif=false;
    };
    global.rechCarteCapturer=()=>({L:50, W:40, pile:JSON.parse(JSON.stringify(CON.pile)), zone:Object.assign({}, RECH.zone), bord:"haut", origine:[0, 0], masse:null});
    global.rechCandidats=(carte, spec)=>{
      const fc=(spec.f1+spec.f2)/2, cands=[];
      for(let i=0; i<(spec.essais||6); i++){
        const d=2.5+i*0.4, ha=5+i*0.3;
        const LaExact=Math.pow(fc/loiF(carte, {La:1, d:d, ha:ha}), -1/0.67);
        cands.push({id:"c"+i, nom:"IFA "+i, techno:"pcb", motif:"ifa", accord:"La", place:{pos:"debut"}, note:"essai "+i,
                    cotes:{La:+(LaExact*1.15).toFixed(3), d:d, ha:ha, wb:1, masseTop:0}});
      }
      return cands;
    };
    global.rechPoser=(carte, cand)=>{ candPose=cand; CON.actif=true; };
    global.oeLancer=async()=>{
      phasePose=ANT.arret.energie===-40?"complet":"rapide";
      tacheCourante={id:"sim-"+(++simId), etat:"calcule", lignes:[]};
      ANT.tache=tacheCourante; ANT.resultat=null;
      return tacheCourante;
    };
    global.oeSuivre=async()=>{
      const fc=(RECH.spec.f1+RECH.spec.f2)/2;
      /* En essai rapide, biais systématique de +14 % (comme le maillage grossier observé) ;
         en complet, la vraie loi physique loiF ! Le modèle appris doit donc battre la passe A. */
      const fVrai=loiF(RECH.carte, candPose.cotes);
      const fMes=phasePose==="rapide"?fVrai*1.14:fVrai;
      const R=loiR(candPose.cotes);
      const ecart=Math.abs(fMes-fc)/fc;
      const minDb=ecart<0.02?-16:-13;
      const res=courbeS11(RECH.spec.f1, RECH.spec.f2, fMes, R, minDb);
      ANT.resultat=res;
      tacheCourante.etat="fini";
      tacheCourante.duree=phasePose==="rapide"?10:50;
      tacheCourante.resultat=res;
      return tacheCourante;
    };
    global.antResonance=r=>({reelle:true});

    const specOrig=JSON.stringify(RECH.spec), zoneOrig=JSON.stringify(RECH.zone);
    const nAvant=60;
    let nPendantMin=Infinity, nPendantMax=0;
    const surApp=apprAccorder;
    global.apprAccorder=function(){
      if(APPR.test&&APPR.modeles.ifa){
        nPendantMin=Math.min(nPendantMin, APPR.modeles.ifa.n);
        nPendantMax=Math.max(nPendantMax, APPR.modeles.ifa.n);
      }
      return surApp.apply(this, arguments);
    };

    const out=await salveDemarrerUrl("?salve=test&par_type=2&graine=900001");
    global.apprAccorder=surApp;

    const lignesTest=JOURNAL.filter(l=>l.type==="simulation"&&l.salve&&l.salve.nom==="test");
    const lA=lignesTest.filter(l=>l.salve.passe==="A"), lB=lignesTest.filter(l=>l.salve.passe==="B");
    const lBCompPrem=lB.filter(l=>l.phase==="complet"&&!l.pas);
    verifie("?salve=test&par_type=2 : 2 cartes testées sur le seul type actif (ifa), 6 types non testés listés avec leur raison",
            out&&out.bilan&&out.bilan.par_type.length===1&&out.bilan.par_type[0].motif==="ifa"&&out.bilan.par_type[0].cartes===2&&
            out.bilan.non_testes.length===6&&out.bilan.non_testes.every(t=>t.raison&&t.raison.length>0),
            out&&JSON.stringify([out.bilan.par_type.length, out.bilan.non_testes.length]));
    verifie("modèle FIGÉ pendant toute la salve de test : n reste exactement 60 malgré les nouvelles simulations",
            nPendantMin===nAvant&&nPendantMax===nAvant&&APPR.gele===false, JSON.stringify([nPendantMin, nPendantMax, APPR.gele]));
    verifie("passe A : aucune ligne n'a depart=\"modele\" ; passe B : chaque premier calcul de finaliste l'a",
            lA.length>0&&lA.every(l=>l.depart!=="modele")&&lBCompPrem.length===6&&lBCompPrem.every(l=>l.depart==="modele"),
            JSON.stringify([lA.length, lBCompPrem.length, lBCompPrem.map(l=>l.depart)]));
    verifie("le modèle bat l'essai rapide biaisé en erreur de départ et en retouches (B < A)",
            out.bilan.par_type[0].B.erreur.moy<out.bilan.par_type[0].A.erreur.moy&&
            out.bilan.par_type[0].B.retouches.moy<=out.bilan.par_type[0].A.retouches.moy,
            JSON.stringify([out.bilan.par_type[0].A.erreur.moy, out.bilan.par_type[0].B.erreur.moy, out.bilan.par_type[0].A.retouches.moy, out.bilan.par_type[0].B.retouches.moy]));
    verifie("sur 2 cartes (< 5), la conclusion reste prudente (« Pas d'effet mesurable »)",
            out.bilan.par_type[0].conclusion.verdict==="insuffisant"&&/au moins 5/.test(out.bilan.par_type[0].conclusion.texte));
    verifie("chaque calcul de la salve de test efface son dossier temporaire (/api/openems/effacer)",
            EFFACES.length===lignesTest.length&&EFFACES.length>0, EFFACES.length+" / "+lignesTest.length);
    verifie("rapport HTML et JSON écrits via /api/projet/rapport-salve, sans boîte de dialogue",
            RAPPORTS.length===1&&/^<!DOCTYPE html>/.test(RAPPORTS[0].html)&&RAPPORTS[0].json.par_type.length===1&&CONFIRMS===0);
    verifie("état utilisateur restauré en fin de salve (RECH.spec, RECH.zone, APPR.sansModele, APPR.gele, APPR.salve)",
            JSON.stringify(RECH.spec)===specOrig&&JSON.stringify(RECH.zone)===zoneOrig&&
            APPR.sansModele===false&&APPR.gele===false&&APPR.salve===null&&APPR.test===null);

    /* Garde-fou disque en salve de test */
    DISQUE=2*1024*1024*1024; RAPPORTS=[];
    const outDisque=await salveTest({par_type:2, graine:900001});
    verifie("salve de test sous 5 Go libres : s'arrête d'elle-même, le dit au panneau et écrit le rapport avec la raison",
            outDisque&&outDisque.bilan.total.cartes===0&&/5 Go/.test(outDisque.bilan.meta.arret_raison)&&
            /5 Go/.test(RECH_UI.msg)&&RAPPORTS.length===1, outDisque&&outDisque.bilan.meta.arret_raison);

    /* Un calcul échoué en salve efface quand même son dossier temporaire, et un suivi « perdu »
       suspend la recherche sans arrêter la salve (carte suivante) */
    DISQUE=20*1024*1024*1024; JOURNAL=journalActifIfa(); EFFACES=[]; RAPPORTS=[];
    let simCompte=0;
    const vraiSuivre=global.oeSuivre;
    global.oeSuivre=async()=>{
      simCompte++;
      if(simCompte===1){ tacheCourante.etat="echoue"; tacheCourante.detail="divergence"; ANT.resultat=null; return tacheCourante; }
      if(simCompte===2){ tacheCourante.etat="perdu"; tacheCourante.detail="muet"; ANT.resultat=null; return tacheCourante; }
      return vraiSuivre();
    };
    const outResil=await salveTest({par_type:1, graine:900002, pause_ms:0});
    global.oeSuivre=vraiSuivre;
    verifie("calcul échoué effacé et serveur muet > 2 min sauté sans arrêter la salve de test",
            EFFACES.includes("sim-"+(simId-simCompte+1))&&outResil&&outResil.bilan.total.cartes===1&&
            outResil.bilan.refusees.length===1&&/interrompue/.test(outResil.bilan.refusees[0].raison),
            JSON.stringify([EFFACES.slice(0, 3), outResil&&outResil.bilan.total.cartes, outResil&&outResil.bilan.refusees]));

    /* « Arrêter » en pleine salve de test : stoppe proprement, écrit le rapport partiel et restaure l'état */
    JOURNAL=journalActifIfa(); RAPPORTS=[];
    let stopDeclenche=false;
    global.oeSuivre=async()=>{
      if(!stopDeclenche){ stopDeclenche=true; await rechArreter(); tacheCourante.etat="arrete"; ANT.resultat=null; return tacheCourante; }
      return vraiSuivre();
    };
    const outStop=await salveTest({par_type:2, graine:900003, pause_ms:0});
    global.oeSuivre=vraiSuivre;
    verifie("« Arrêter » pendant la salve de test : arrête, écrit le rapport et restitue le cahier des charges",
            outStop&&/utilisateur/.test(outStop.bilan.meta.arret_raison)&&RAPPORTS.length===1&&
            JSON.stringify(RECH.spec)===specOrig&&JSON.stringify(RECH.zone)===zoneOrig&&
            APPR.gele===false&&APPR.sansModele===false&&APPR.salve===null);
    {
      /* la fabrique ne retouche pas : le modèle n'apprend que du premier calcul de chaque finaliste */
      const avant=JOURNAL.length;
      APPR.fabrique={fait:0, total:1};
      await apprPreparerCarte(apprCarteHasard(apprAlea(5), "ifa"), "ifa");
      await rechLancer(true);
      APPR.fabrique=null;
      const neuves=JOURNAL.slice(avant).filter(l=>l.type==="simulation");
      APPR.fabrique={fait:0, total:1}; rechReglages("complet"); const sansRay=ANT.nf2ff.actif===false;
      APPR.fabrique=null; rechReglages("complet");
      verifie("fabrique : simulation complète sans boîte de rayonnement ; une recherche ordinaire la garde", sansRay&&ANT.nf2ff.actif===true);
      verifie("fabrique : des simulations complètes, aucune retouche",
              neuves.some(l=>l.phase==="complet")&&neuves.every(l=>!l.pas),
              JSON.stringify([neuves.length, neuves.filter(l=>l.pas).length]));
    }
  }

  console.log("\n"+ok+" ok, "+ko.length+" RATE"+(ko.length?" : "+ko.join(" | "):""));
  process.exit(ko.length?1:0);
})().catch(err=>{ console.log("  RATE le banc a planté : "+(err&&err.stack||err)); process.exit(1); });
