/* Banc de l'antenne NFC (js/57-nfc.js) : l'inductance contre FastHenry, et la bobine choisie.
     node test/banc-nfc.js */
const fs=require("fs"), path=require("path"), assert=require("assert");
const lire=f=>fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8");
(0, eval)(lire("57-nfc.js").replace('"use strict";', "").replace(/^const /gm, "var "));
(0, eval)(lire("42-recherche.js").match(/^const RECH_E24=.*$/m)[0].replace("const", "var"));
let n=0; const ok=(c, nom)=>{ assert(c, nom); n++; };

/* [A, B, tours, piste, écart, L FastHenry (µH), R FastHenry (Ω)], cuivre de 35 µm, 13,56 MHz, 30/12/2026 */
for(const [A, B, t, w, s, L, R] of [[40,30,6,.5,.3,2.272,1.272], [20,20,10,.3,.2,2.322,1.636], [80,50,4,1,.5,2.275,.902],
                                    [50,15,7,.4,.3,2.227,null], [12,12,11,.2,.15,1.289,1.366], [30,30,3,1,.3,.502,.299]]){
  const p=nfcSpirale(A, B, t, w, w+s), l=p.slice(1).reduce((x, q, i)=>x+Math.hypot(q[0]-p[i][0], q[1]-p[i][1]), 0), c=nfcInductance(p, w, 0.035)*1e6;
  ok(Math.abs(c/L-1)<0.02, A+"×"+B+" : "+c.toFixed(3)+" µH pour "+L);
  if(R)ok(Math.abs(nfcResistance(l, w, 0.035)/R-1)<0.06, A+"×"+B+" : "+nfcResistance(l, w, 0.035).toFixed(3)+" Ω pour "+R);
}
/* La bobine tient dans sa place, s'accorde au-dessus de 50 pF, et rien ne se touche. */
const seg=(p, i)=>[p[i], p[i+1]], dist=(a, b)=>{                 // deux segments à angles droits : l'écart de leurs boîtes
  const g=(k)=>Math.max(0, Math.min(...a.map(q=>q[k]))-Math.max(...b.map(q=>q[k])), Math.min(...b.map(q=>q[k]))-Math.max(...a.map(q=>q[k]))); return Math.hypot(g(0), g(1)); };
for(const [U, V] of [[12, 12], [20, 20], [30, 40], [50, 15], [80, 50], [150, 100]])for(const o of [{}, {ecart:0.4}, {min:0.5}, {max:0.25}]){
  const b=nfcBobine(U, V, Object.assign({t:0.035}, o)), nom=U+"×"+V+" "+JSON.stringify(o);
  ok(b, nom+" : une bobine");
  ok(b.L<=2.45e-6&&b.C*1e12>50, nom+" : "+(b.C*1e12).toFixed(0)+" pF");
  if(U>=20&&!o.min)ok(b.L>=1.3e-6, nom+" : "+(b.L*1e6).toFixed(2)+" µH");
  ok(b.pts.concat(b.pont).every(q=>q[0]>=0.5+b.w/2-0.31&&q[0]<=U-0.5&&q[1]>=0.5&&q[1]<=V-0.5), nom+" : dans la place");
  ok((!o.min||b.w>=o.min)&&(!o.max||b.w<=o.max)&&(!o.ecart||b.s>=o.ecart), nom+" : règles de gravure");
  let jeu=9;
  for(let i=0; i+1<b.pts.length; i++)for(let j=i+2; j+1<b.pts.length; j++)jeu=Math.min(jeu, dist(seg(b.pts, i), seg(b.pts, j))-b.w);
  /* les vias : contre tous les segments, sauf ceux de leur propre bout */
  const v=b.pont[0], w2=b.pont[1];
  for(let i=0; i+4<b.pts.length; i++)jeu=Math.min(jeu, dist([v, v], seg(b.pts, i))-b.w/2-NFC_VIA/2);
  for(let i=0; i+1<b.pts.length; i++)jeu=Math.min(jeu, dist([w2, w2], seg(b.pts, i))-b.w/2-NFC_VIA/2);
  ok(jeu>=b.s-1e-6||jeu>=0.2-1e-6, nom+" : écart mini "+jeu.toFixed(3)+" pour "+b.s);
}
/* La mutuelle de deux boucles lointaines : celle de deux dipôles, µ0·S1·S2/(2πz³). */
{ const c=a=>nfcSegments([[-a/2, -a/2], [a/2, -a/2], [a/2, a/2], [-a/2, a/2], [-a/2, -a/2]]); let m=0;
  for(const p of c(20))for(const q of c(30))if(p.h===q.h)m+=p.s*q.s*nfcMutuelle(p.a, p.b, q.a, q.b, Math.hypot(p.k-q.k, 400));
  const d=4e-7*Math.PI*4e-4*9e-4/(2*Math.PI*0.064); ok(Math.abs(m/d-1)<0.02, "mutuelle lointaine : "+m+" H pour "+d); }
/* La distance de lecture : les distances publiées, dont les deux dernières (Seritag, NTAG213) n'ont pas servi au calage. [U, V, de, à] mm */
for(const [U, V, a, b] of [[85, 54, 65, 65], [20, 12, 18, 18], [80, 50, 60, 100], [25, 20, 30, 50], [30.2, 30.2, 50, 60], [19, 12, 20, 20]]){
  const p=nfcPortee(nfcBobine(U, V, {t:0.035}));
  ok(p[0]<=b+1&&p[1]>=a-1&&p[0]>=0.75*a, U+"×"+V+" : "+p+" mm pour "+a+"-"+b);
}
global.rechNb=v=>String(+(+v).toFixed(2)).replace(".", ",");
ok(nfcPorteeDit([44, 58])==="4,5 à 6 cm"&&nfcPorteeDit([0, 18])==="18 mm au plus"&&nfcPorteeDit([0, 3])==="au contact"&&nfcPorteeDit([41, 42])==="4 cm", "distance dite");
ok(nfcBobine(5, 5, {t:0.035})===null, "5 × 5 mm : trop petit");
ok(nfcE24(3.2)===3.3&&nfcE24(24.7)===24&&nfcE24(97)===100&&nfcE24(130)===130, "valeurs du commerce");
console.log(n+" vérifications, 0 échec");
for(const [U,V] of [[12,12],[20,20],[30,40],[50,15],[80,50],[150,100]]){ const b=nfcBobine(U,V,{t:0.035}); console.log("  "+U+" × "+V+" : "+b.n+" tours, piste "+b.w+", écart "+b.s+", "+(b.L*1e6).toFixed(2)+" µH, "+(b.C*1e12).toFixed(0)+" pF, "+b.R.toFixed(2)+" Ω, Q "+b.Q.toFixed(0)); }
