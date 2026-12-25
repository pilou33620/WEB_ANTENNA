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

// LES CHAMPS COMPLEXES : une rangée de quatre sources à une demi-onde (moitié moins de champ derrière), le long de x, polarisées en θ
const theta=[], phi=[0, 90]; for(let t=-180; t<=180; t+=2)theta.push(t);
const zeros=()=>phi.map(()=>theta.map(()=>0));
const source=k=>{ const e={et_re:zeros(), et_im:zeros(), ep_re:zeros(), ep_im:zeros()};
  phi.forEach((p, ip)=>theta.forEach((t, i)=>{ const a=Math.PI*k*Math.sin(t*Math.PI/180)*Math.cos(p*Math.PI/180);
    const m=Math.abs(t)<=90?1:0.5;
    e.et_re[ip][i]=m*Math.cos(a); e.et_im[ip][i]=m*Math.sin(a); })); return e; };
const S4=[0, 1, 2, 3].map(i=>[0, 1, 2, 3].map(()=>c(0, 0)));
const t4={ports:[1, 2, 3, 4].map(k=>({n:k})), f:[1], s:S4, colonnes:[0, 1, 2, 3].map(k=>({resultat:{nf2ff:{f:1, theta, phi, champ:source(k)}}}))};
const ch=antTsChamps(t4);
let q=antTsSommer(ch, [0, 0, 0, 0]);
pres(q.max.dbi, 10*Math.log10(4), "en phase : quatre fois le gain d'une source");
pres(antTsSommer(ch, [0, 0, 0, 0]).e_norm[0][90], 1, "au zénith");
q=antTsSommer(ch, [0, -90, -180, -270]);
pres(q.max.theta, 30, "−90° par demi-onde : le faisceau part à +30°, du côté des ports en retard");
const vise=antTsViser(ch, 0, 30);
assert.deepStrictEqual(vise.map(d=>(d+360)%360), [0, 270, 180, 90]); n++;
pres(antTsSommer(ch, antTsViser(ch, 0, -40)).max.theta, -40, "viser −40° met le faisceau à −40°");
// le maximum se cherche tout autour : un plan de plus, hors des coupes tracées, deux fois plus fort en champ
const tour=JSON.parse(JSON.stringify(t4));
tour.colonnes.forEach(k=>{ const c=k.resultat.nf2ff.champ; c.phi=[0, 90, 45];
  ["et_re", "et_im", "ep_re", "ep_im"].forEach(x=>c[x].push(c[x][1].map(v=>2*v))); });
q=antTsSommer(antTsChamps(tour), [0, 0, 0, 0]);
pres(q.max.dbi, 10*Math.log10(16), "le lobe hors des coupes est vu");
pres(q.max.phi, 45, "et sa direction");
assert.strictEqual(q.e_norm.length, 2); pres(q.e_norm[0][90], 0.5, "les coupes restent relatives à ce maximum"); n++;
// une simulation qui rend exactement la somme : écart nul ; 1 dB plus fort : 1 dB
const somme=(deg, k)=>{ const e={et_re:zeros(), et_im:zeros(), ep_re:zeros(), ep_im:zeros()};
  phi.forEach((p, ip)=>theta.forEach((t, i)=>ch.e.forEach((x, j)=>{ const d=deg[j]*Math.PI/180;
    e.et_re[ip][i]+=k*(x.et_re[ip][i]*Math.cos(d)-x.et_im[ip][i]*Math.sin(d))/2;
    e.et_im[ip][i]+=k*(x.et_re[ip][i]*Math.sin(d)+x.et_im[ip][i]*Math.cos(d))/2; }))); return {f:1, theta, phi, champ:e}; };
const d30=[0, -90, -180, -270];
pres(antTsEcart(antTsSommer(ch, d30), somme(d30, 1)).db, 0, "la somme et la simulation coïncident");
pres(antTsEcart(antTsSommer(ch, d30), somme(d30, Math.pow(10, 1/20))).db, 1, "un écart de 1 dB se lit 1 dB");
// ce qui empêche la somme est dit, pas calculé
t4.colonnes[2].resultat.nf2ff.f=2;
assert.ok(/fréquence/.test(antTsChamps(t4).manque)); n++;
delete t4.colonnes[1].resultat.nf2ff.champ;
assert.ok(/relancez/.test(antTsChamps(t4).manque)); n++;
console.log(n+" vérifications, 0 échec");
