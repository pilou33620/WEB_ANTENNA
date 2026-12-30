/* =============================================================================
   Banc d'essai du cahier des charges de la recherche d'antenne (js/40-cahier.js).

     node test/banc-cahier.js

   Il n'ouvre aucun navigateur : il éprouve ce qui DÉCIDE — les refus du cahier
   des charges, la zone (ordre, rognage, collage au bord, volume), la saisie
   (MHz, dB, protocole), la garde et la relecture. Le panneau et le tracé à la
   souris restent hors de sa portée.
   ============================================================================= */
const fs=require("fs");
const path=require("path");
const JS=path.join(__dirname,"..","js");

let ok=0; const ko=[];
function verifie(nom,cond,detail){
  if(cond){ ok++; console.log("  ok   "+nom); }
  else { ko.push(nom); console.log("  RATE "+nom+"   "+(detail||"")); }
}

const ECOUTE={};
global.window={addEventListener(t,f){ (ECOUTE[t]=ECOUTE[t]||[]).push(f); }};
global.document={getElementById(){ return null; }};
const STOCK={};
global.localStorage={getItem(k){ return k in STOCK?STOCK[k]:null; }, setItem(k,v){ STOCK[k]=String(v); }};
global.V={unite:"mm", bbox:{x1:0,y1:0,x2:40,y2:25}, vue:{scale:10,ox:0,oy:0,flip:false}};
global.ANT={pieces:[]};
global.antKmm=()=>V.unite==="in"?25.4:V.unite==="um"?1e-3:1;

for(const f of ["57-nfc.js","40-cahier.js"])(0,eval)(fs.readFileSync(path.join(JS,f),"utf8")
  .replace(/^"use strict";/,"").replace(/^(const|let) /gm,"var "));

const USINE=JSON.stringify(RECH.spec);
const raz=()=>{ RECH.spec=JSON.parse(USINE); RECH.zone={x1:30,y1:0,x2:40,y2:25,h:0}; RECH.etat=null; };
const a=(re)=>rechSpecErreurs().some(e=>re.test(e));

console.log("1. L'état et les protocoles");
verifie("les valeurs d'usine du contrat",
        RECH.spec.s11_db===-10&&RECH.spec.rendement_db===-3&&RECH.spec.dir_max_dbi===null&&
        RECH.spec.gain_min_dbi===null&&RECH.spec.protocole==="ble"&&RECH.spec.f1===2.4e9&&
        RECH.spec.f2===2.4835e9&&RECH.spec.essais===20&&RECH.spec.finalistes===5&&
        RECH.spec.cms.er===20&&RECH.spec.stricte===false&&RECH.spec.budget_s===900&&
        RECH.spec.cms.degL===5&&RECH.spec.cms.degW===3&&RECH.spec.cms.pastille===0.5&&
        !("patch" in RECH.spec)&&RECH.zone===null&&RECH.carte===null&&RECH.etat===null);
verifie("les sept technologies, chacune avec son libellé",
        RECH_TECHNOS.map(t=>t.id).join()==="pcb,fil,cms,fpc,lds,fente"&&RECH_TECHNOS.every(t=>t.nom.length>10));
verifie("chaque protocole a un id unique et une bande à l'endroit",
        new Set(RECH_PROTOCOLES.map(p=>p.id)).size===RECH_PROTOCOLES.length&&
        RECH_PROTOCOLES.every(p=>p.nom&&p.f1>0&&p.f1<p.f2));
verifie("les bandes annoncées y sont",
        ["ble","wifi5","lora868","ism915","gnss-l1","uwb5","uwb9","zigbee","ism433"]
          .every(id=>RECH_PROTOCOLES.some(p=>p.id===id))&&RECH_PROTOCOLES.some(p=>/^lte/.test(p.id)));
verifie("GPS L1 (1575,42 MHz) est dans la bande GNSS L1",
        (p=>p.f1<1575.42e6&&1575.42e6<p.f2)(RECH_PROTOCOLES.find(p=>p.id==="gnss-l1")));

console.log("2. Les refus du cahier des charges");
raz();
verifie("zone au bord droit, valeurs d'usine : lançable", rechSpecErreurs().length===0, rechSpecErreurs().join(" | "));
RECH.zone=null;
verifie("zone absente : refus", a(/pas dessinée/));
raz(); RECH.zone={x1:10,y1:5,x2:20,y2:15,h:0};
verifie("zone au milieu de la carte : refus, avec la raison", a(/ne touche aucun bord/));
raz(); RECH.zone={x1:30,y1:0,x2:45,y2:25,h:0};
verifie("zone qui sort de la carte : refus", a(/sort de la carte/));
raz(); const sansLigne=rechSpecErreurs().length; RECH.zone.ligne={x1:24,y1:5,x2:30,y2:9};
verifie("zone de la ligne collée à la zone d'antenne : acceptée", rechSpecErreurs().length===sansLigne, rechSpecErreurs().join(" | "));
RECH.zone.ligne={x1:10,y1:5,x2:20,y2:9};
verifie("zone de la ligne loin de la zone d'antenne : refus", a(/ligne d'excitation ne touche pas/));
RECH.zone.ligne={x1:32,y1:5,x2:36,y2:9};
verifie("zone de la ligne toute dans la zone d'antenne : refus", a(/tout entière dans la zone d'antenne/));
raz(); RECH.zone={x1:0,y1:0,x2:40,y2:25,h:0};
verifie("zone qui couvre toute la carte : refus", a(/toute la carte/));
raz(); RECH.zone={x1:40,y1:0,x2:30,y2:25,h:0};
verifie("zone à l'envers : refus", a(/à l'envers/));
raz(); RECH.zone.h=-2;
verifie("hauteur négative : refus", a(/hauteur/));
raz(); V.bbox=null;
verifie("pas de carte : refus", a(/Aucune carte/));
V.bbox={x1:0,y1:0,x2:40,y2:25};
raz(); RECH.spec.f1=2.5e9;
verifie("f1 ≥ f2 : refus", a(/f1 doit être inférieure/));
raz(); RECH.spec.technos=[];
verifie("aucune techno : refus", a(/Aucune technologie/));
raz(); RECH.spec.s11_db=3;
verifie("S11 positif : refus", a(/S11/));
raz(); RECH.spec.rendement_db=2;
verifie("efficacité au-dessus de 0 dB : refus", a(/efficacité/i));
raz(); RECH.spec.finalistes=30;
verifie("plus de finalistes que d'essais : refus", a(/finalistes/));
raz(); RECH.spec.cms.er=0;
verifie("bloc CMS sans εr : refus", a(/CMS/));
RECH.spec.technos=["pcb"];
verifie("… mais pas si le CMS n'est pas permis", !a(/CMS/));
raz(); RECH.spec.cms.degW=0;
verifie("CMS sans dégagement de masse : refus", a(/CMS/));
raz(); RECH.spec.cms.pastille=NaN;
verifie("CMS sans pastille : refus", a(/CMS/));
raz(); RECH.spec.technos=["fpc","lds","fente"];
verifie("les technologies nouvelles seules suffisent à lancer", rechSpecErreurs().length===0, rechSpecErreurs().join(" | "));
raz(); RECH.spec.budget_s=-60;
verifie("temps maxi négatif : refus", a(/temps maxi/));
RECH.spec.budget_s=0;
verifie("temps maxi 0 (sans limite) : admis", !a(/temps maxi/));
raz(); V.unite="in"; V.bbox={x1:0,y1:0,x2:40/25.4,y2:25/25.4};
verifie("carte en pouces : la zone reste jugée en mm", rechSpecErreurs().length===0, rechSpecErreurs().join(" | "));
V.unite="mm"; V.bbox={x1:0,y1:0,x2:40,y2:25};

console.log("3. La zone");
verifie("contour : trois points au moins, sans se croiser, pas minuscule",
        rechContourErreur([[0, 0], [5, 0]])!==""&&/croise/.test(rechContourErreur([[0, 0], [10, 10], [10, 0], [0, 10]]))&&
        /petite/.test(rechContourErreur([[0, 0], [0.1, 0], [0, 0.1]]))&&rechContourErreur([[0, 0], [10, 0], [10, 5], [4, 5], [4, 12], [0, 12]])==="");
{ const p=[[30, 0], [40, 0], [40, 25], [35, 25], [35, 8], [30, 8]];
  rechReposer({zone:Object.assign(rechContourZone(p, 2), {ligne:null})});
  verifie("un contour gardé est relu avec ses points", JSON.stringify(RECH.zone.pts)===JSON.stringify(p)&&RECH.zone.x1===30&&RECH.zone.y2===25&&RECH.zone.h===2);
  rechReposer({zone:{x1:30, y1:0, x2:40, y2:25, pts:[[1, 2], "x"]}});
  verifie("un contour illisible : la boîte reste, en rectangle", RECH.zone.x1===30&&!("pts" in RECH.zone)); }
{ /* le tracé point par point, sans navigateur : 10 pixels par mm */
  global.RECH_BORD_PRES=1.5; window.removeEventListener=()=>{};
  const cv={}, t={h:0}, E=rechPointsEcoute(t, cv, e=>({x:e.x, y:e.y}), ()=>{});
  const clic=(x, y)=>{ E.pointerdown({target:cv, button:0, x:x, y:y}); E.pointerup({button:0, x:x, y:y}); };
  RECH.zone=null;
  clic(20, 24); clic(39, 24.2); clic(39, 10); clic(5, 5); E.keydown({key:"Backspace", target:{}}); clic(30.5, 10.3); clic(30, 18);
  verifie("tracé point par point : collé aux bords, aligné sur le point d'avant, retour arrière ôte le dernier",
          JSON.stringify(t.pts)==="[[20,25],[40,25],[40,10],[30.5,10],[30.5,18]]"&&RECH.zone===null, JSON.stringify(t.pts));
  clic(20.3, 24);
  verifie("… et le premier point, collé au bord à 1 mm du curseur, ferme le contour", !!RECH.zone&&RECH.zone.pts.length===5&&RECH.zone.x1===20&&RECH.zone.y2===25, JSON.stringify(RECH.zone));
  delete ECOUTE.dblclick; }
const B=rechCarteBoite();
let z=rechZoneAjuster({x1:39.7,y1:20,x2:31.234,y2:-3}, B, 0.5);
verifie("remise dans l'ordre, rognée à la carte, collée au bord proche",
        z.x1===31.23&&z.x2===40&&z.y1===0&&z.y2===20, JSON.stringify(z));
verifie("un tracé sans hauteur est plan", z.h===0);
z=rechZoneAjuster({x1:1,y1:1,x2:5,y2:5,h:7.5,hb:2}, B, 0);
verifie("sans tolérance, pas de collage ; la hauteur passe, hb n'existe plus", z.x1===1&&z.y1===1&&z.h===7.5&&!("hb" in z));
verifie("les bords touchés", rechZoneBords({x1:30,y1:0,x2:40,y2:25}, B).join()==="droite,bas,haut"&&
        rechZoneBords({x1:5,y1:5,x2:6,y2:6}, B).length===0);

console.log("4. Le volume et les avertissements");
raz(); RECH.spec.technos=["pcb","fil"];
verifie("fil permis sur une zone plane : un avertissement, pas un refus",
        rechSpecAvis().length===1&&/plane/.test(rechSpecAvis()[0])&&rechSpecErreurs().length===0);
RECH.zone.h=8;
verifie("zone étirée au-dessus : plus d'avertissement", rechSpecAvis().length===0);
raz(); RECH.spec.technos=["pcb"];
verifie("sans le fil, une zone plane ne dit rien", rechSpecAvis().length===0);
raz(); RECH.spec.technos=["pcb","cms"];
verifie("puce CMS plus haute que la zone : averti, pas refusé", rechSpecAvis().length===1&&/puce CMS/.test(rechSpecAvis()[0])&&rechSpecErreurs().length===0);
RECH.zone.h=RECH.spec.cms.H;
verifie("… plus à sa hauteur", rechSpecAvis().length===0);
{ const refus=re=>rechSpecErreurs().some(e=>re.test(e));
  raz(); RECH.spec.f1=2.4; RECH.spec.f2=2.5;
  verifie("une bande tapée en GHz est refusée", refus(/en MHz/));
  raz(); verifie("… pas celle en MHz", !refus(/en MHz/));
  RECH.zone={x1:15, y1:0, x2:25, y2:25, h:0};
  verifie("une zone d'un bord à l'autre est refusée", refus(/d'un bord à l'autre/));
  RECH.zone={x1:15, y1:0, x2:40, y2:25, h:0};
  verifie("… pas celle qui laisse de la masse d'un côté", !refus(/d'un bord à l'autre/), rechSpecErreurs().join(" | ")); }
raz(); rechChampLire("zone.h","6.5");
const h65=RECH.zone.h; rechChampLire("zone.h","-4");
verifie("le champ de hauteur : 6,5 gardé, un négatif ramené à 0", h65===6.5&&RECH.zone.h===0);
const av=(re)=>rechSpecAvis().some(e=>re.test(e));
raz(); RECH.spec.technos=["fpc"];
verifie("FPC sur une zone plane : averti", av(/film collé/)&&rechSpecErreurs().length===0);
RECH.zone.h=5;
verifie("… plus une fois la zone étirée", rechSpecAvis().length===0);
raz(); RECH.spec.technos=["lds"]; RECH.zone.h=5;
verifie("LDS sans pièce posée : averti", rechSpecAvis().length===1&&av(/aucune pièce/));
ANT.pieces=[{id:"boitier"}];
verifie("… plus avec un boîtier", rechSpecAvis().length===0);
RECH.zone.h=0;
verifie("LDS avec boîtier mais zone plane : averti", av(/film collé/));
ANT.pieces=[];

console.log("5. La saisie");
raz();
rechChampLire("protocole","lora868");
verifie("choisir un protocole remplit f1 et f2", RECH.spec.protocole==="lora868"&&RECH.spec.f1===863e6&&RECH.spec.f2===870e6);
verifie("les fréquences s'affichent en MHz", rechChampValeur("f1")==="863"&&rechChampValeur("f2")==="870");
rechChampLire("f2","875");
verifie("retoucher une fréquence passe le protocole à « libre »", RECH.spec.protocole==="libre"&&RECH.spec.f2===875e6);
rechChampLire("f1","abc");
verifie("une saisie illisible ne change rien", RECH.spec.f1===863e6);
rechChampLire("dir_max_dbi","4"); rechChampLire("gain_min_dbi","-2,5");
verifie("directivité et gain chiffrés (virgule admise)", RECH.spec.dir_max_dbi===4&&RECH.spec.gain_min_dbi===-2.5);
rechChampLire("dir_max_dbi","");
verifie("un champ vidé rend « sans limite »", RECH.spec.dir_max_dbi===null&&rechChampValeur("dir_max_dbi")==="");
rechChampLire("essais","12.4"); rechChampLire("cms.er","38");
verifie("essais entier, cote du bloc CMS", RECH.spec.essais===12&&RECH.spec.cms.er===38);
rechChampLire("cms.degL","6,5"); rechChampLire("cms.pastille","0.8");
verifie("dégagement et pastille se saisissent et se relisent",
        RECH.spec.cms.degL===6.5&&RECH.spec.cms.pastille===0.8&&
        rechChampValeur("cms.degL")==="6.5");
rechChampLire("piste_min","0,8"); rechChampLire("piste_max","0,3");
verifie("piste maxi plus petite que la mini : refusé", RECH.spec.piste_min===0.8&&a(/piste maxi/));
rechChampLire("piste_max","1");
verifie("piste de 0,8 à 1 mm : accepté", !a(/piste/));
rechChampLire("piste_min","0"); rechChampLire("piste_max","0");
verifie("le temps maxi s'affiche en minutes", rechChampValeur("budget_min")==="15");
rechChampLire("budget_min","2,5");
verifie("… et se garde en secondes", RECH.spec.budget_s===150&&rechChampValeur("budget_min")==="2.5");
verifie("−3 dB = 50 %, −1 dB = 79 %, 0 dB = 100 %",
        Math.round(rechPct(-3))===50&&Math.round(rechPct(-1))===79&&rechPct(0)===100);
RECH.zone=null; rechChampLire("zone.x1","32");
verifie("un champ de zone crée la zone à partir de l'emprise de la carte",
        RECH.zone&&RECH.zone.x1===32&&RECH.zone.x2===40&&RECH.zone.y2===25&&RECH.zone.h===0);

console.log("6. La garde et la relecture");
raz(); RECH.spec.s11_db=-6; RECH.spec.technos=["fil","fente"]; RECH.spec.cms.er=9.8; RECH.zone.h=12;
RECH.spec.stricte=true; RECH.spec.budget_s=300; RECH.spec.cms.degL=7;
RECH.zone.ligne={x1:26,y1:5,x2:30,y2:9,bout:"gauche"};
rechGarder();
verifie("gardé sous la clé du contrat", "antenne.recherche.spec" in STOCK);
const garde=JSON.stringify({spec:RECH.spec, zone:RECH.zone});
raz(); RECH.zone=null;
verifie("relu à l'identique", rechLire()===true&&JSON.stringify({spec:RECH.spec, zone:RECH.zone})===garde);
STOCK["antenne.recherche.spec"]=JSON.stringify({spec:{s11_db:-15, technos:["pcb","cms","patch"], cms:{er:30}}, zone:{x1:30,y1:0,x2:40,y2:25,hb:3}});
raz(); rechLire();
verifie("un cahier ancien est complété des valeurs d'usine",
        RECH.spec.s11_db===-15&&RECH.spec.essais===20&&RECH.spec.cms.er===30&&RECH.spec.cms.L===3.2);
verifie("… des champs du lot 2 aussi (zone stricte, temps maxi, dégagement, pastille), et le patch céramique retiré n'est pas repris",
        RECH.spec.stricte===false&&RECH.spec.budget_s===900&&RECH.spec.cms.degL===5&&RECH.spec.cms.degW===3&&
        RECH.spec.cms.pastille===0.5&&RECH.spec.technos.join()==="pcb,cms");
verifie("une zone relue sans h est plane, son ancien hb est ignoré", RECH.zone.h===0&&!("hb" in RECH.zone));
verifie("rechReposer : le même chemin pour un cahier venu du projet",
        rechReposer({spec:{budget_s:0}, zone:null})===true&&RECH.spec.budget_s===0&&RECH.zone===null&&
        rechReposer(null)===false);
{ /* la portée voulue (question du client) : le gain réalisé mini, par Friis */
  Object.assign(RECH.spec, {f1:2.4e9, f2:2.48e9, gain_min_dbi:null, gain_portee:null});
  verifie("portée ignorée : pas de gain mini calculé", rechGainPortee(RECH.spec)===null);
  RECH.spec.client.liaison.ignore=false; rechClientAppliquer();
  /* affaiblissement sur 10 m à 2,44 GHz : 60,2 dB → −90 + 10 − 0 − 0 + 60,2 */
  verifie("10 m à 2,44 GHz, 0 dBm émis, −90 dBm de sensibilité, 10 dB de marge : gain réalisé ≥ −19,8 dBi, reporté au cahier",
          RECH.spec.gain_min_dbi===-19.8&&RECH.spec.gain_portee===-19.8, RECH.spec.gain_min_dbi);
  RECH.spec.client.liaison.ignore=true; rechClientAppliquer();
  verifie("portée de nouveau ignorée : le gain mini redevient vide", RECH.spec.gain_min_dbi===null&&RECH.spec.gain_portee===null);
  verifie("un cahier gardé avant les questions : elles reviennent ignorées ; une réponse gardée est reprise, le reste complété",
          rechReposer({spec:{budget_s:0}})&&RECH.spec.client.usage.ignore===true&&
          rechReposer({spec:{client:{usage:{ignore:false, ou:"corps"}}}})&&RECH.spec.client.usage.ou==="corps"&&RECH.spec.client.regles.via===0.3);
}
STOCK["antenne.recherche.spec"]="{pas du json";
raz();
verifie("un stockage abîmé ne plante pas et ne change rien", rechLire()===false&&RECH.spec.s11_db===-10);

console.log("7. Pendant une recherche");
verifie("pas d'état : rien ne tourne", rechEnCours()===false);
RECH.etat={phase:"rapide"};  const r1=rechEnCours();
RECH.etat={phase:"accord"};  const r2=rechEnCours();
RECH.etat={phase:"reelle"};  const r5=rechEnCours();
RECH.etat={phase:"fini"};    const r3=rechEnCours();
RECH.etat={phase:"arrete"};  const r4=rechEnCours();
verifie("en cours en rapide/accord/complet/reelle, plus après « fini » ou « arrete »", r1&&r2&&r5&&!r3&&!r4);
verifie("le fichier ne fait rien au chargement qu'attendre DOMContentLoaded",
        (ECOUTE.DOMContentLoaded||[]).length===1&&Object.keys(ECOUTE).length===1);

/* LE NFC : une bobine n'a besoin ni d'un bord, ni de masse en face, ni de technologies. */
{ raz(); global.cliActif=()=>true; global.CON={actif:false}; global.LT={cu:[{nom:"TOP", ep:0.035}, {nom:"BOT", ep:0.035}]};
  for(const f of ["42-recherche.js","22-antennes.js"]){ const t=fs.readFileSync(path.join(JS,f),"utf8");
    if(f[0]==="4")(0,eval)(t.match(/^const RECH_E24=.*$/m)[0].replace("const","var"));
    else for(const n of ["gRect","gPiste","gVia"]){ const k=t.indexOf("function "+n+"("); (0,eval)(t.slice(k,t.indexOf("\n}",k)+2)); } }
  rechProtocoleChoisir("nfc"); RECH.zone={x1:8, y1:3, x2:32, y2:22, h:0}; RECH.spec.technos=[];
  verifie("NFC : une zone au milieu de la carte, sans technologie, convient", rechSpecErreurs().length===0&&rechSpecAvis().length===0, rechSpecErreurs().join());
  let q=nfcCalculer();
  verifie("NFC : bobine posée dans sa zone, sur deux faces", !q.err&&q.el[0].pts.every(p=>p[0]>8&&p[0]<32&&p[1]>3&&p[1]<22)&&q.el[1].cu===2, JSON.stringify(q.err||q.el[0].pts));
  verifie("NFC : l'anneau de masse possible est dit", /anneau de masse/.test(q.avis.join()), q.avis.join());
  RECH.zone={x1:15, y1:0, x2:40, y2:25, h:0}; q=nfcCalculer();
  verifie("NFC : au bord, rien à dire, et les bornes côté carte", q.avis.length===0&&q.bornes.every(p=>p[0]<16.5), JSON.stringify([q.avis,q.bornes]));
  ANT.pieces=[{corps:[{matiere:"metal"}]}]; verifie("NFC : une pièce en métal prévient", /ferrite/.test(nfcCalculer().avis.join())); ANT.pieces=[];
  LT.cu.pop(); verifie("NFC : une seule couche refusée", /deux couches/.test(nfcCalculer().err));
  RECH.zone={x1:0, y1:0, x2:41, y2:25, h:0}; verifie("NFC : hors de la carte refusé", /sort de la carte/.test(rechSpecErreurs().join()));
  RECH.zone={x1:15, y1:0, x2:40, y2:25, h:0}; global.cliActif=()=>false; verifie("NFC : le mode expert renvoie au mode client", /mode client/.test(rechSpecErreurs().join()));
  rechProtocoleChoisir("ble"); raz(); }

console.log("\n"+ok+" ok, "+ko.length+" RATE"+(ko.length?" : "+ko.join(" ; "):""));
process.exit(ko.length?1:0);
