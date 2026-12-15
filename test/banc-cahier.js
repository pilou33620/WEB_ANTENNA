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
global.antKmm=()=>V.unite==="in"?25.4:V.unite==="um"?1e-3:1;

(0,eval)(fs.readFileSync(path.join(JS,"40-cahier.js"),"utf8")
  .replace(/^"use strict";/,"").replace(/^(const|let) /gm,"var "));

const USINE=JSON.stringify(RECH.spec);
const raz=()=>{ RECH.spec=JSON.parse(USINE); RECH.zone={x1:30,y1:0,x2:40,y2:25,h:0,hb:0}; RECH.etat=null; };
const a=(re)=>rechSpecErreurs().some(e=>re.test(e));

console.log("1. L'état et les protocoles");
verifie("les valeurs d'usine du contrat",
        RECH.spec.s11_db===-10&&RECH.spec.rendement_db===-3&&RECH.spec.dir_max_dbi===null&&
        RECH.spec.gain_min_dbi===null&&RECH.spec.protocole==="ble"&&RECH.spec.f1===2.4e9&&
        RECH.spec.f2===2.4835e9&&RECH.spec.essais===20&&RECH.spec.finalistes===5&&
        RECH.spec.cms.er===20&&RECH.zone===null&&RECH.carte===null&&RECH.etat===null);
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
raz(); RECH.zone={x1:10,y1:5,x2:20,y2:15,h:0,hb:0};
verifie("zone au milieu de la carte : refus, avec la raison", a(/ne touche aucun bord/));
raz(); RECH.zone={x1:30,y1:0,x2:45,y2:25,h:0,hb:0};
verifie("zone qui sort de la carte : refus", a(/sort de la carte/));
raz(); RECH.zone={x1:0,y1:0,x2:40,y2:25,h:0,hb:0};
verifie("zone qui couvre toute la carte : refus", a(/toute la carte/));
raz(); RECH.zone={x1:40,y1:0,x2:30,y2:25,h:0,hb:0};
verifie("zone à l'envers : refus", a(/à l'envers/));
raz(); RECH.zone.h=-2;
verifie("hauteur négative : refus", a(/hauteurs/));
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
raz(); V.unite="in"; V.bbox={x1:0,y1:0,x2:40/25.4,y2:25/25.4};
verifie("carte en pouces : la zone reste jugée en mm", rechSpecErreurs().length===0, rechSpecErreurs().join(" | "));
V.unite="mm"; V.bbox={x1:0,y1:0,x2:40,y2:25};

console.log("3. La zone");
const B=rechCarteBoite();
let z=rechZoneAjuster({x1:39.7,y1:20,x2:31.234,y2:-3}, B, 0.5);
verifie("remise dans l'ordre, rognée à la carte, collée au bord proche",
        z.x1===31.23&&z.x2===40&&z.y1===0&&z.y2===20, JSON.stringify(z));
verifie("un tracé sans hauteur est plan", z.h===0&&z.hb===0);
z=rechZoneAjuster({x1:1,y1:1,x2:5,y2:5,h:7.5,hb:2}, B, 0);
verifie("sans tolérance, pas de collage ; les hauteurs passent", z.x1===1&&z.y1===1&&z.h===7.5&&z.hb===2);
verifie("les bords touchés", rechZoneBords({x1:30,y1:0,x2:40,y2:25}, B).join()==="droite,bas,haut"&&
        rechZoneBords({x1:5,y1:5,x2:6,y2:6}, B).length===0);

console.log("4. Le volume et les avertissements");
raz();
verifie("fil permis sur une zone plane : un avertissement, pas un refus",
        rechSpecAvis().length===1&&/plane/.test(rechSpecAvis()[0])&&rechSpecErreurs().length===0);
RECH.zone.h=8;
verifie("zone étirée au-dessus : plus d'avertissement", rechSpecAvis().length===0);
RECH.zone.h=0; RECH.zone.hb=3;
verifie("zone étirée dessous : plus d'avertissement", rechSpecAvis().length===0);
raz(); RECH.spec.technos=["pcb","cms"];
verifie("sans le fil, une zone plane ne dit rien", rechSpecAvis().length===0);
raz(); rechChampLire("zone.h","6.5"); rechChampLire("zone.hb","-4");
verifie("les champs de hauteur : 6,5 gardé, un négatif ramené à 0", RECH.zone.h===6.5&&RECH.zone.hb===0);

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
verifie("−3 dB = 50 %, −1 dB = 79 %, 0 dB = 100 %",
        Math.round(rechPct(-3))===50&&Math.round(rechPct(-1))===79&&rechPct(0)===100);
RECH.zone=null; rechChampLire("zone.x1","32");
verifie("un champ de zone crée la zone à partir de l'emprise de la carte",
        RECH.zone&&RECH.zone.x1===32&&RECH.zone.x2===40&&RECH.zone.y2===25&&RECH.zone.h===0);

console.log("6. La garde et la relecture");
raz(); RECH.spec.s11_db=-6; RECH.spec.technos=["fil"]; RECH.spec.cms.er=9.8; RECH.zone.h=12;
rechGarder();
verifie("gardé sous la clé du contrat", "antenne.recherche.spec" in STOCK);
const garde=JSON.stringify({spec:RECH.spec, zone:RECH.zone});
raz(); RECH.zone=null;
verifie("relu à l'identique", rechLire()===true&&JSON.stringify({spec:RECH.spec, zone:RECH.zone})===garde);
STOCK["antenne.recherche.spec"]=JSON.stringify({spec:{s11_db:-15, cms:{er:30}}, zone:{x1:30,y1:0,x2:40,y2:25}});
raz(); rechLire();
verifie("un cahier ancien est complété des valeurs d'usine",
        RECH.spec.s11_db===-15&&RECH.spec.essais===20&&RECH.spec.cms.er===30&&RECH.spec.cms.L===3.2);
verifie("une zone relue sans h ni hb est plane", RECH.zone.h===0&&RECH.zone.hb===0);
STOCK["antenne.recherche.spec"]="{pas du json";
raz();
verifie("un stockage abîmé ne plante pas et ne change rien", rechLire()===false&&RECH.spec.s11_db===-10);

console.log("7. Pendant une recherche");
verifie("pas d'état : rien ne tourne", rechEnCours()===false);
RECH.etat={phase:"rapide"};  const r1=rechEnCours();
RECH.etat={phase:"accord"};  const r2=rechEnCours();
RECH.etat={phase:"fini"};    const r3=rechEnCours();
RECH.etat={phase:"arrete"};  const r4=rechEnCours();
verifie("en cours en rapide/accord/complet, plus après « fini » ou « arrete »", r1&&r2&&!r3&&!r4);
verifie("le fichier ne fait rien au chargement qu'attendre DOMContentLoaded",
        (ECOUTE.DOMContentLoaded||[]).length===1&&Object.keys(ECOUTE).length===1);

console.log("\n"+ok+" ok, "+ko.length+" RATE"+(ko.length?" : "+ko.join(" ; "):""));
process.exit(ko.length?1:0);
