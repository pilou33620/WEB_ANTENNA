/* Banc des antennes de référence (js/52-reference.js) : le dessin repris de la note AN91445,
   la carte, la lecture de la bande et le verdict. Sans solveur : node test/banc-reference.js */
"use strict";
const fs=require("fs"), path=require("path");
const js=f=>fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8");
const extrait=(src, debut)=>{ const i=src.indexOf(debut); let n=0, j=src.indexOf("{", i);
  for(; j<src.length; j++){ if(src[j]==="{")n++; else if(src[j]==="}"&&!--n)break; } return src.slice(i, j+1); };
const a22=js("22-antennes.js"), a50=js("50-apprentissage.js");
(0,eval)([extrait(a22, "function gRect("), extrait(a22, "function gVia("), extrait(a50, "function apprCarteXml(")].join("\n"));
(0,eval)(js("52-reference.js").replace(/^"use strict";/, "").replace(/^(const|let) /gm, "var "));

let ok=0, rate=0;
function verifie(nom, cond, detail){
  if(cond){ ok++; console.log("  ok "+nom); }
  else{ rate++; console.log("  RATE "+nom+(detail!==undefined?"   "+JSON.stringify(detail):"")); }
}
const proche=(a, b, t)=>Math.abs(a-b)<=t;
const cas=id=>REF_CAS.find(c=>c.id===id);
const boite=rs=>rs.reduce((b, r)=>[Math.min(b[0], r[0]), Math.min(b[1], r[1]), Math.max(b[2], r[2]), Math.max(b[3], r[3])], [1e9, 1e9, -1e9, -1e9]);

console.log("1. Le dessin de la note");
{
  const m=refDessin(cas("mifa-0,8")), bm=boite(m.haut.filter(r=>r[1]>=0||r[3]>0));
  verifie("MIFA (bout de 165 mils, figure 10) : 290 + 145 = 435 mils de large, 280 de haut — 11,05 × 7,11 mm pour 11,1 × 7,2 annoncés",
          bm[2]-bm[0]===435&&bm[3]===280&&proche(435*REF_MIL, 11.1, 0.1)&&proche(280*REF_MIL, 7.2, 0.15), bm);
  verifie("… trois dents de 65 mils au pas de 90, piste de 20 mils, court-circuit de 273 mils à 30 mils de la masse",
          m.haut.filter(r=>r[3]-r[1]===20&&r[2]-r[0]===65).length===6&&m.haut.filter(r=>r[2]-r[0]===20&&r[1]===110).length===6&&m.haut.some(r=>r[0]===20&&r[1]===30&&r[2]===293&&r[3]===50));
  const L=c=>refDessin(cas(c)).haut.reduce((s, r)=>s+(r[2]-r[0])*(r[3]-r[1]), 0);
  verifie("tableau 3 : plus la carte est épaisse, moins il y a de cuivre au bout (0,4 > 0,8 > 1,2 > 1,6 mm)",
          L("mifa-0,4")>L("mifa-0,8")&&L("mifa-0,8")>L("mifa-1,2")&&L("mifa-1,2")>L("mifa-1,6"));
  const m16=refDessin(cas("mifa-1,6"));
  verifie("… à 1,6 mm, plus de bout et la dernière dent à 115 mils au lieu de 150",
          m16.haut.some(r=>r[0]===270&&r[1]===110&&r[3]===225)&&!m16.haut.some(r=>r[0]===270&&r[1]===260));
  const v=m.vias[0], st=m.marche;
  verifie("le via du court-circuit tombe sur la marche de masse du dos (60 mils)", v[0]>st[0]&&v[0]<st[2]&&v[1]<st[3]);
  const i=refDessin(cas("ifa-1,6")), bi=boite(i.haut);
  verifie("IFA (figure 16) : bras de 748 mils, 160 de haut (19,0 × 4,06 mm pour 20,5 × 4 hors-tout)", bi[2]-bi[0]===748&&bi[3]===160&&proche(160*REF_MIL, 4, 0.1), bi);
  verifie("… brins de 65 mils séparés de 20", i.haut.some(r=>r[0]===0&&r[2]===65)&&i.haut.some(r=>r[0]===85&&r[2]===150));
}

/* l'encoche, en mm : le vide entre les trois morceaux de la masse du dessus */
const refEnc=cr=>{ const g=cr.elements(1).filter(el=>el.net==="GND"&&el.type==="rect");
  return {x1:g[0].x2, x2:g[1].x1, y1:g[2].y2}; };
/* LE CUIVRE D'UN SEUL TENANT : des rectangles qui se touchent ou se chevauchent forment un morceau ;
   l'antenne entière, alimentation, dents, bout et court-circuit, doit n'en faire qu'un. */
function morceaux(rs){
  const p=rs.map((_, i)=>i), r=i=>p[i]===i?i:(p[i]=r(p[i]));
  const touche=(a, b)=>a[0]<=b[2]&&b[0]<=a[2]&&a[1]<=b[3]&&b[1]<=a[3]&&
    ((a[0]<b[2]&&b[0]<a[2])||(a[1]<b[3]&&b[1]<a[3]));                      // un côté commun, pas un coin
  rs.forEach((a, i)=>rs.forEach((b, j)=>{ if(j>i&&touche(a, b))p[r(i)]=r(j); }));
  return new Set(rs.map((_, i)=>r(i))).size;
}
REF_CAS.forEach(function(c){
  const d=refDessin(c);
  verifie(c.id+" : le cuivre de l'antenne est d'un seul tenant", morceaux(d.haut)===1, morceaux(d.haut));
  const v=d.vias[0];
  verifie(c.id+" : le via du court-circuit est dans le cuivre de l'antenne (IFA : dans la masse du dessus, où son brin de court-circuit plonge)",
          d.haut.some(r=>v[0]>r[0]&&v[0]<r[2]&&v[1]>r[1]&&v[1]<r[3])||(c.motif==="ifa"&&v[1]<0&&d.haut.some(r=>r[1]<0&&v[0]>r[0]&&v[0]<r[2])));
});
console.log("2. La carte");
REF_CAS.forEach(function(c){
  const cr=refCarte(c), e=cr.dessin.encoche, k=REF_MIL;
  const dansEncoche=cr.port.x>refEnc(cr).x1&&cr.port.x<refEnc(cr).x2;
  verifie(c.id+" : carte de "+cr.ep+" mm (FR-4 εr 4,3), port au bout de l'alimentation dans son encoche, sous le bord de masse",
          proche(cr.ep, c.ep_mil*k, 0.001)&&dansEncoche&&cr.port.y<REF_MASSE_MM&&cr.xml.indexOf('value="4.30"')>0&&cr.xml.indexOf('thickness="'+cr.ep.toFixed(3)+'"')>0);
});
{
  const cr=refCarte(cas("mifa-1,6")), m=cr.marche;
  const couvre=(x, y)=>cr.trous.some(t=>x>t.x1&&x<t.x2&&y>t.y1&&y<t.y2);
  verifie("MIFA : la masse du dos est découpée sur la zone, sauf sous la marche", !couvre((m.x1+m.x2)/2, (m.y1+m.y2)/2)&&couvre(0.5, REF_MASSE_MM+0.5)&&couvre(m.x1+1, m.y2+0.5));
  const vias=cr.elements(1).filter(el=>el.type==="via"&&el.net==="GND");
  verifie("vias de couture le long du bord de masse, aucun dans l'encoche", vias.length>=8&&vias.every(v=>v.x<refEnc(cr).x1||v.x>refEnc(cr).x2));
}

REF_CAS.forEach(function(c){
  const cr=refCarte(c), d=cr.dessin, alim=d.haut.find(r=>r[1]<0&&r[0]<=d.alim.x&&r[2]>=d.alim.x&&!(r[0]===0&&r[1]===-10&&c.motif==="ifa"));
  const bas=REF_MASSE_MM+alim[1]*REF_MIL;
  verifie(c.id+" : le fil du port est DANS le cuivre de l'alimentation, à une demi-largeur au moins du bout (le recalage sur la maille ne l'en sort pas)",
          cr.port.y-bas>=d.alim.w*REF_MIL/2-1e-6&&cr.port.y<REF_MASSE_MM, [cr.port.y, bas]);
});

REF_CAS.forEach(function(c){
  const els=refCarte(c).elements(1);
  verifie(c.id+" : aucune découpe sur la couche de l'antenne (elle couperait aussi l'alimentation)", !els.some(el=>el.trou));
});

console.log("3. La bande et le verdict");
{
  const f=[], s=[];
  for(let x=2.0e9; x<=2.9e9+1; x+=5e6){ f.push(x); s.push(-20+10*Math.abs(x-2.44e9)/115e6); }
  const b=refBande(f, s);
  verifie("creux à −20 dB, −10 dB à ±115 MHz : bande de 230 MHz", b&&proche(b[1]-b[0], 230e6, 1e6), b);
  verifie("pas de passage sous −10 dB : pas de bande", refBande(f, s.map(v=>v+15))===null);
  const juge=refJuger(cas("mifa-1,6"), {f:f, s11_db:s, s11_min_db:-20, nf2ff:{gain_dbi:1.5}});
  verifie("à 2,44 GHz et 230 MHz : conforme à la note", juge.ok&&proche(juge.ecart_f0, 0, 0.003)&&proche(juge.ecart_bp, 0, 0.01), juge);
  const decale=refJuger(cas("ifa-1,6"), {f:f.map(x=>x*1.06), s11_db:s, s11_min_db:-20});
  verifie("6 % trop haut : hors tolérance, et le texte le dit", !decale.ok&&/HORS/.test(refTexte(decale)), refTexte(decale));
  const etroite=refJuger(cas("ifa-1,6"), {f:f, s11_db:s.map(v=>2*v+20), s11_min_db:-20});
  verifie("bonne résonance, bande deux fois trop étroite : la résonance est conforme, la bande est dite à part",
          etroite.ok&&!etroite.bande_ok&&/CONFORME.*bande hors tolérance/.test(refTexte(etroite)), refTexte(etroite));
}

console.log("4. L'étude de maillage (Richardson)");
{
  const h=[1.5, 1, 0.75], loi=p=>h.map(x=>2.45e9*(1-0.03*Math.pow(x, p)));
  verifie("trois mailles qui suivent v0 + C·h^p : l'ordre, la valeur limite et l'erreur de notre maille sont retrouvés (p = 1, 2, 3)",
          [1, 2, 3].every(p=>{ const r=refRichardson(h, loi(p)); return proche(r.p, p, 1e-3)&&proche(r.v0, 2.45e9, 1e4)&&proche(r.erreur, -0.03, 1e-5)&&r.gci>0; }));
  const osc=refRichardson(h, [2.40e9, 2.50e9, 2.45e9]);
  verifie("des valeurs qui oscillent : pas d'extrapolation inventée, l'étendue seule", osc.v0===null&&/oscille/.test(osc.raison)&&proche(osc.etendue, 0.0408, 1e-3), osc);
  { const vrai=refRichardson(h, [2484.95e6, 2466.45e6, 2440.01e6]);      // le MIFA de 0,8 mm, simulé le 21/12/2026
    verifie("les vraies valeurs du MIFA, dont l'écart grandit à la maille la plus fine : aucune extrapolation, seulement l'étendue", vrai.v0===null&&proche(vrai.etendue, 0.0184, 2e-4), JSON.stringify(vrai)); }
  verifie("… ni quand l'écart grandit en raffinant, ni quand une simulation manque", refRichardson(h, [2.44e9, 2.45e9, 2.50e9]).v0===null&&refRichardson(h, [2.44e9, NaN, 2.5e9]).v0===null);
  const f=[], s=[];
  for(let x=2.3e9; x<=2.6e9; x+=2e6){ f.push(x); s.push(-20+Math.pow((x-2.4413e9)/1e7, 2)); }
  verifie("le creux se lit entre deux points de la grille", proche(refCreux(f, s).f, 2.4413e9, 1e4)&&proche(refCreux(f, s).db, -20, 1e-6), refCreux(f, s));
  verifie("le texte dit l'écart de notre maille, ou pourquoi il n'est pas chiffré",
          /2,450 GHz à maille infiniment fine \(ordre 2,0\), la nôtre s'en écarte de −3,0 %.*pas d'extrapolation, la valeur oscille/.test(refMaillageTexte({id:"x", f0:refRichardson(h, loi(2)), bp:osc})), refMaillageTexte({id:"x", f0:refRichardson(h, loi(2)), bp:osc}));
}

console.log("\n"+ok+" ok, "+rate+" RATE");
process.exit(rate?1:0);
