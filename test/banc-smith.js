/* Banc de l'abaque de Smith (js/47-smith.js) : la synthèse L, Pi, T contre une
   charge connue, les pertes, l'arrondi E24.
     node test/banc-smith.js */
const fs=require("fs"), path=require("path"), assert=require("assert");
const lire=n=>fs.readFileSync(path.join(__dirname, "..", "js", n), "utf8").replace('"use strict";', "").replace(/^const /gm, "var ");
global.window={addEventListener(){}};
// rechAdapter et rechPireS11 viennent de 42-recherche.js : on n'en prend que ces deux fonctions et la série E24
const src=lire("42-recherche.js");
const prendre=nom=>{ const a=src.indexOf("function "+nom+"("), b=src.indexOf("\n}\n", a); return src.slice(a, b+2); };
(0, eval)(src.slice(src.indexOf("var RECH_E24="), src.indexOf("/* LE RÉSEAU D'ADAPTATION")));
(0, eval)(prendre("rechPireS11")+prendre("rechAdapter"));
(0, eval)(lire("47-smith.js"));

let n=0; const ok=(c, nom)=>{ assert(c, nom); n++; };
const pres=(a, b, tol, nom)=>ok(Math.abs(a-b)<=tol, nom+" : "+a+" contre "+b);

// E24
pres(smithE24(2.25), 2.2, 1e-9, "2,25 → 2,2");
pres(smithE24(0.97), 1.0, 1e-9, "0,97 → 1,0");
pres(smithE24(47.9), 47, 1e-9, "47,9 → 47");
pres(smithE24(93), 91, 1e-9, "93 → 91");
pres(smithE24(97), 100, 1e-9, "97 → 100");

// Une charge R + jX constante sur une bande étroite autour de 2,45 GHz
const f=[]; for(let k=0;k<=100;k++)f.push(2.40e9+k*1e6);
const fc=2.45e9, f1=2.44e9, f2=2.46e9;
for(const [R, X] of [[20, 30], [120, -40], [50, 60], [8, -15], [300, 100]]){
  const zr=f.map(()=>R), zi=f.map(()=>X);
  const brut=smithBilan(f, smithChaine(f, zr, zi, [], 50, 1, 1), f1, f2).s11;
  for(const topo of ["L", "pi", "t"]){
    const el=smithSynth(topo, f, zr, zi, 50, f1, f2);
    ok(el.length===(topo==="L"?2:3)||(topo==="L"&&el.length>=1), topo+" pour "+R+"+"+X+"j : "+el.length+" élément(s)");
    const sans=smithChaine(f, zr, zi, el, 50, 1e9, 1e9), k=50;
    ok(20*Math.log10(Math.hypot(sans.gr[k], sans.gi[k]))<-40, topo+" "+R+"+"+X+"j : adapté à fc sans pertes");
    ok(sans.eff.every(e=>e>0.999999), topo+" : un réseau sans pertes rend tout");
    const avec=smithChaine(f, zr, zi, el, 50, 35, 150), b=smithBilan(f, avec, f1, f2);
    ok(b.s11<brut&&b.s11<-10, topo+" "+R+"+"+X+"j : la bande passe sous −10 dB avec pertes ("+b.s11.toFixed(1)+" dB)");
    ok(b.perte>0&&b.perte<3, topo+" : des pertes, et raisonnables ("+b.perte.toFixed(2)+" dB)");
  }
}
// Déjà adaptée : aucun réseau ne dégrade
{
  const zr=f.map(()=>50), zi=f.map(()=>0), ch=smithChaine(f, zr, zi, [], 50, 1, 1);
  ok(ch.gr.every(g=>Math.abs(g)<1e-12), "50 Ω est au centre de l'abaque");
}
// Hors bande : pas de bilan
ok(smithBilan(f, smithChaine(f, f.map(()=>50), f.map(()=>0), [], 50, 1, 1), 5e9, 6e9)===null, "bande hors du calcul");
console.log(n+" vérifications, 0 échec");
