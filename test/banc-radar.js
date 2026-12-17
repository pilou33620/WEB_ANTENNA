/* Banc du repérage des points d'alimentation (js/48-radar.js, radarChercher).
     node test/banc-radar.js */
const fs=require("fs"), path=require("path"), assert=require("assert");
global.window={addEventListener(){}};
(0, eval)(fs.readFileSync(path.join(__dirname, "..", "js", "48-radar.js"), "utf8").replace('"use strict";', "").replace(/^(const|let) /gm, "var "));
let n=0; const ok=(a, b, nom)=>{ assert.deepStrictEqual(a, b, nom); n++; };

// nets : 0 GND, 1 RF_IN (J1 → C1), 2 ANT (C1 seul, avec une piste), 3 VCC, 4 SIG (entre R1 et U1), 5 TP
const net=(pads, pistes)=>({pads:new Array(pads).fill(0), pistes:new Array(pistes||0).fill(0), plans:[]});
const nets=[net(40), net(2, 1), net(1, 3), net(12), net(2, 1), net(1, 1)];
const masse=i=>i===0;
const pad=(n, x, y)=>({n:n, x:x, y:y, c:0});
const comps=[
  {ref:"U1", type:"QFN32", pads:[pad(0, 0, 0), pad(3, 1, 0), pad(4, 2, 0), pad(1, 3, 0)]},
  {ref:"J1", type:"U.FL-R-SMT", pads:[pad(1, 10, 10), pad(0, 11, 10), pad(0, 9, 10)]},
  {ref:"C1", val:"1pF", pads:[pad(1, 20, 10), pad(2, 21, 10)]},
  {ref:"R1", val:"10k", pads:[pad(3, 30, 0), pad(4, 31, 0)]},
  {ref:"C7", val:"100nF", pads:[pad(3, 40, 0), pad(0, 41, 0)]},
  {ref:"TP3", pads:[pad(5, 50, 0)]},
  {ref:"J2", type:"HDR-2x10", pads:Array.from({length:20}, (_, k)=>pad(k%2?0:3, k, 60))},
  {ref:"H1", pads:[pad(-1, 0, 0)]}
];
const r=radarChercher(comps, nets, masse);
ok(r.map(q=>q.ref+":"+q.genre), ["J1:connecteur", "C1:passif", "TP3:test"], "les trois candidats, dans l'ordre");
ok([r[0].x, r[0].y, r[0].net], [10, 10, 1], "le port va sur la pastille de signal du connecteur");
ok([r[1].x, r[1].net], [21, 2], "le passif désigne sa pastille côté antenne");
ok(radarChercher([{ref:"J5", type:"SMA", pads:[pad(0, 0, 0), pad(0, 1, 0)]}], nets, masse), [], "un connecteur tout à la masse ne propose rien");
ok(radarChercher([{ref:"X1", pads:[pad(1, 5, 5), pad(0, 6, 5)]}], nets, masse).map(q=>q.genre), ["connecteur"], "un J/X à une pastille de signal et de la masse");
ok(radarChercher([{ref:"L2", pads:[pad(4, 0, 0), pad(1, 1, 0)]}], nets, masse), [], "un passif entre deux nets ordinaires n'est pas un candidat");
ok(radarChercher(Array.from({length:9}, (_, k)=>({ref:"TP"+k, pads:[pad(5, k, 0)]})), nets, masse).length, 6, "six au plus");
ok(radarChercher(null, nets, masse), [], "sans composants");
console.log(n+" vérifications, 0 échec");
