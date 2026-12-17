/* Banc de la combinaison du tableau S après calcul (js/29-tableau-s.js, antTsCombiner).
     node test/banc-combinaison.js */
const fs=require("fs"), path=require("path"), assert=require("assert");
global.ANT={bande:{fcible:1}};
(0, eval)(fs.readFileSync(path.join(__dirname, "..", "js", "29-tableau-s.js"), "utf8").replace('"use strict";', "").replace(/^(const|let) /gm, "var "));
let n=0; const pres=(a, b, nom)=>{ assert.ok(Math.abs(a-b)<1e-6, nom+" : "+a+" au lieu de "+b); n++; };
const c=(re, im)=>({re:[re], im:[im]});
// deux ports : S11 = S22 = 0,1 ; S12 = S21 = 0,3
const ts={ports:[{n:1}, {n:2}], f:[1], s:[[c(0.1, 0), c(0.3, 0)], [c(0.3, 0), c(0.1, 0)]]};
const db=m=>20*Math.log10(m);
let r=antTsCombiner(ts, 0, [0, 0]);
pres(r.actif[0], db(0.4), "en phase : la réflexion et le couplage s'ajoutent");
pres(r.retour, 0.16, "en phase : 16 % de la puissance revient");
pres(r.isolation, db(0.3), "le pire couplage");
pres(r.cc, db(0.4), "le mode commun est le cas en phase");
r=antTsCombiner(ts, 0, [0, 180]);
pres(r.actif[0], db(0.2), "en opposition : ils se retranchent");
pres(r.actif[1], db(0.2), "des deux côtés");
pres(r.dd, db(0.2), "le mode différentiel est le cas en opposition");
r=antTsCombiner(ts, 0, [0, 90]);
pres(r.actif[0], db(Math.hypot(0.1, 0.3)), "en quadrature : somme quadratique");
// un couplage complexe : S12 = 0,3j annule la réflexion du port 1 quand le port 2 est à +90° et S11 = 0,3
const t2={ports:[{n:1}, {n:2}], f:[1], s:[[c(0.3, 0), c(0, 0.3)], [c(0, 0.3), c(0.3, 0)]]};
pres(antTsCombiner(t2, 0, [0, 90]).actif[0], db(1e-12), "une phase bien choisie annule la réflexion active");
assert.strictEqual(antTsComplet(ts), true); n++;
console.log(n+" vérifications, 0 échec");
