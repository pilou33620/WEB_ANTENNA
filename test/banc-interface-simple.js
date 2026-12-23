/* Banc de l'interface simple (js/56-interface.js) : rien de l'interface classique ne perd son chemin.
     node test/banc-interface-simple.js */
const fs=require("fs"), path=require("path"), assert=require("assert");
const lire=f=>fs.readFileSync(path.join(__dirname, "..", f), "utf8");
const page=lire("index.html"), source=lire("js/56-interface.js");
const {MENUS, AFFICHAGE, BARRE, RESTENT, SECTIONS, AVANCE, disposition}=new Function("localStorage", "window",
  source+
  "\nreturn {MENUS:UI_MENUS, AFFICHAGE:UI_AFFICHAGE, BARRE:UI_BARRE, RESTENT:UI_RESTENT, SECTIONS:UI_SECTIONS, AVANCE:UI_AVANCE, disposition:uiDisposition};")(
  {getItem:()=>null, setItem(){}}, {addEventListener(){}});
let n=0; const memes=(a, b, nom)=>{ assert.deepStrictEqual([...a].sort(), [...b].sort(), nom); n+=b.length; };

// chaque bouton de la barre d'outils a une place, et une seule
const debut=page.indexOf('<div class="tools">'), barre=page.slice(debut, page.indexOf("</header>", debut));
const boutons=[...barre.matchAll(/<button\b[^>]*\bid="([^"]+)"/g)].map(m=>m[1]);
assert.ok(boutons.length>20, "la barre d'outils a été lue");
const ranges=[...Object.values(MENUS).flat(), ...AFFICHAGE, ...BARRE, ...RESTENT];
memes(ranges.filter(id=>id!=="simProgression"), boutons, "les boutons de la barre d'outils");
assert.ok(barre.includes('id="simProgression"')); n++;

// chaque étape de l'assistant est dans une section, et une seule
const bloc=lire("js/10-etat.js").match(/const ANT_ETAPES=\[([\s\S]*?)\n\];/)[1];
const etapes=[...bloc.matchAll(/\{id:"([^"]+)"/g)].map(m=>m[1]);
const onglets=SECTIONS.flatMap(s=>s.onglets.map(o=>o[0]));
memes(onglets, [...etapes, "dessin", "reseau"], "les étapes de l'assistant");
Object.keys(AVANCE).forEach(k=>{ assert.ok(etapes.includes(k), "réglages avancés d'une étape inconnue : "+k); n++; });

// chaque panneau est visible, ou dans « Espace de travail »
const panneaux=[...new Set([...page.matchAll(/data-pnl="([^"]+)"/g)].map(m=>m[1]))];
const usine={docks:{}, order:{dockL:panneaux, dockR:[], dockB:[]}, hidden:[], panels:Object.fromEntries(panneaux.map(p=>[p, {}]))};
const d=disposition(usine);
memes([...Object.values(d.order).flat(), ...d.hidden], panneaux, "les panneaux");
assert.deepStrictEqual(usine.order.dockL, panneaux, "la disposition classique n'est pas touchée"); n++;

console.log(n+" verifications, toutes passees.");
