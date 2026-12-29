/* Banc du modèle appris (js/50-apprentissage.js) : node test/banc-apprentissage.js
   Sans navigateur ni solveur : un journal fabriqué, qui obéit à une loi de puissance connue. */
"use strict";
const fs=require("fs"), path=require("path");
let ok=0; const ko=[];
function verifie(nom, cond, detail){
  if(cond){ ok++; console.log("  ok   "+nom); }
  else{ ko.push(nom); console.log("  RATE "+nom+"   "+(detail===undefined?"":detail)); }
}
const proche=(a, b, eps)=>Math.abs(a-b)<(eps||1e-9);

global.window={confirm:()=>true};
global.rechRepere=c=>({a:c.zone.x2-c.zone.x1, p:c.zone.y2-c.zone.y1, masse:c.zone.y1});
global.rechNb=v=>String(+(+v).toFixed(2)).replace(".", ",");
global.rechAccorder=(c, f0, f)=>c.id==="refuse"?null:Object.assign({}, c, {id:c.id+"r", cotes:Object.assign({}, c.cotes, {[c.accord]:c.cotes[c.accord]*f0/f})});
global.antKmm=()=>1;
global.PRJ_ROUTE="/api/projet";
let JOURNAL=[];
global.prjAppel=async()=>({lignes:JOURNAL.map(l=>Object.assign({v:APPR_MAILLE}, l))});      // de la maille actuelle, sauf mention
(0, eval)(fs.readFileSync(path.join(__dirname, "..", "js", "50-apprentissage.js"), "utf8").replace(/^"use strict";/, "").replace(/^(const|let) /gm, "var "));

/* un tirage reproductible */
let graine=12345;
const h=()=>(graine=(graine*1103515245+12345)%2147483648)/2147483648;
const entre=(a, b)=>a+(b-a)*h();

/* LA VÉRITÉ du banc : f ∝ La^−0,67 · d^0,32 · εr^−0,3 · h^−0,05, R ∝ La^−1 · ha^0,4 — et, par
   carte, ± 2 % que rien dans les traits n'explique (`inconnu`) : le plancher d'erreur du modèle. */
const loiF=(c, q)=>3.4e10*c.inconnu*Math.pow(q.La, -0.67)*Math.pow(q.d, 0.32)*Math.pow(c.pile[1].er, -0.3)*Math.pow(c.pile[1].ep, -0.05);
const loiR=q=>50*20/q.La*Math.pow(q.ha/5, 0.4);
function journal(nCartes, parCarte, biais, auHasard, creux){
  const l=[];
  for(let i=0; i<nCartes; i++){
    const L=entre(30, 80), W=entre(30, 80), p=entre(6, 14);
    const c={L:L, W:W, pile:[{k:"cu", ep:0.035}, {k:"die", ep:[0.8, 1, 1.6][i%3], er:entre(4.1, 4.6)}, {k:"cu", ep:0.035}],
             zone:{x1:0, y1:W-p, x2:entre(15, 30), y2:W, h:0}, bord:"haut", origine:[0, 0], masse:null, inconnu:entre(0.98, 1.02)};
    l.push({type:"carte", id:"k"+i, carte:c});
    const fc=[2.44e9, 5.5e9, 1.58e9][i%3];
    /* LE BIAIS DE L'ESSAI RAPIDE sur cette carte : lié à l'épaisseur (−biais, 0, +biais), ou de signe tiré au hasard
       (`auHasard` : rien dans les traits ne l'explique), à ± 0,5 % près */
    /* `creux` : l'épaisseur du milieu biaise d'un côté, les deux autres de l'autre — aucune droite ne le suit */
    const bc=auHasard?biais*(h()<0.5?-1:1):creux?biais*(i%3===1?1:-1):biais*(i%3-1);
    for(let j=0; j<parCarte; j++){
      const q={d:entre(2, 6), ha:entre(3, 8), wb:1, masseTop:0};
      /* les trois premiers calculs de chaque carte sont des finalistes tout juste réaccordés ; les autres, des retouches */
      const vise=fc*(j<3?Math.exp(bc+entre(-0.005, 0.005)):entre(0.9, 1.1));
      q.La=Math.pow(vise/loiF(c, Object.assign({La:1}, q)), -1/0.67);
      l.push({type:"simulation", phase:"complet", carte:"k"+i, motif:"ifa", f1:fc*0.98, f2:fc*1.02, cotes:q, place:{pos:["debut", "centre", "fin"][j%3]},
              pas:j>=3?[0.01*j, 0]:null, f0:loiF(c, q), z:[loiR(q), 0], sans_resonance:false});
    }
  }
  return l;
}

(async function(){
  console.log("1. L'ajustement");
  {
    const X=[], y=[];
    for(let i=0; i<40; i++){ const a=entre(1, 3), b=entre(0, 2); X.push({a:a, b:b, c:7}); y.push(2-0.67*a+0.32*b); }
    const m=apprAjuster(X, y);
    verifie("une loi linéaire sans bruit est retrouvée (à l'amortissement près) ; un trait constant ne pèse rien",
            proche(apprEvaluer(m, {a:2, b:1, c:7}), 2-0.67*2+0.32, 0.02)&&m.w[m.noms.indexOf("c")]===0, apprEvaluer(m, {a:2, b:1, c:7}));
    verifie("un trait absent d'un exemple vaut zéro, sans casser", isFinite(apprEvaluer(m, {a:2})));
  }

  console.log("2. Le modèle d'un motif et sa validation");
  JOURNAL=journal(4, 6, 0.1);
  await apprCharger();
  let m=APPR.modeles.ifa;
  verifie("trop peu de données (12 finalistes de 4 cartes ; les retouches ne comptent pas) : inactif, et la raison le dit",
          m&&!m.actif&&m.n===12&&m.cartes===4&&/il faut 60 finalistes simulés de 20 cartes, il y en a 12 de 4/.test(m.raison), m&&m.raison);
  const accordeur=function(cand, vus){ return v=>{ vus.push(v); return Object.assign({}, cand, {id:cand.id+"r"}); }; };
  verifie("… rien n'est prédit, et le réaccord reste celui de l'essai rapide", apprBiais(APPR.cartes.k0, JOURNAL[1])===null&&
          apprAccorder({id:"a", motif:"ifa", cotes:JOURNAL[1].cotes, note:""}, APPR.cartes.k0, {f1:2.4e9, f2:2.48e9}, accordeur({id:"a"}, []))===null);
  JOURNAL=journal(20, 4, 0.1).flatMap(l=>l.type==="simulation"?[l, Object.assign({}, l, {date:"2026-12-18T21:37:06Z", duree_s:7})]:[l, l]);
  JOURNAL.push(Object.assign({}, JOURNAL[2], {place:{pos:"coin"}}));
  await apprCharger();
  verifie("une simulation refaite à l'identique (heure et durée à part) ne compte qu'une fois ; posée ailleurs, elle compte",
          APPR.lignes.length===JOURNAL.length/2+0.5&&APPR.modeles.ifa.n===61, APPR.lignes.length+" / "+JOURNAL.length);
  JOURNAL=journal(20, 4, 0.1);
  await apprCharger();
  m=APPR.modeles.ifa;
  verifie("60 finalistes de 20 cartes, essai rapide biaisé de ± 10 % selon l'épaisseur : corrigé, une carte jamais vue ne garde que l'inexpliqué ; ACTIF",
          m.actif&&m.n===60&&m.cartes===20&&proche(m.base, 8.2, 0.5)&&m.erreur<2, JSON.stringify([m.erreur, m.base]));
  const c0=APPR.cartes.k0, sim=JOURNAL[2], spec={f1:sim.f1, f2:sim.f2}, fc=(spec.f1+spec.f2)/2;
  verifie("le biais prédit pour la carte la plus mince est le sien (−10 %)", proche(apprBiais(c0, sim), -0.1, 0.01), apprBiais(c0, sim));

  console.log("3. La visée d'un finaliste");
  {
    const cand={id:"c1", motif:"ifa", accord:"La", place:{pos:"debut"}, note:"bras", cotes:sim.cotes}, vus=[];
    const n=apprAccorder(cand, c0, spec, accordeur(cand, vus));
    verifie("réaccordé d'abord au centre de la bande, puis visé 10 % plus haut pour que la simulation complète tombe au centre",
            n&&vus.length===2&&vus[0]===fc&&proche(vus[1]/fc, Math.exp(0.1), 0.01)&&n.vise===vus[1]&&n.depart==="modele"&&
            /visée à \d+ MHz par le modèle appris \(l'essai rapide manque de -(9|10)\.\d % ici, d'après 60 finalistes\)/.test(n.note), n&&[vus, n.note]);
    verifie("le réaccord refusé (la zone ne loge pas), un motif sans modèle, ou l'interrupteur `sansModele` : null, la recherche garde l'essai rapide",
            apprAccorder(cand, c0, spec, ()=>null)===null&&(c=>apprAccorder(c, c0, spec, accordeur(c, []))===null)(Object.assign({}, cand, {motif:"mifa"}))&&
            (APPR.sansModele=true, apprAccorder(cand, c0, spec, accordeur(cand, []))===null)&&!(APPR.sansModele=false));
    verifie("le biais d'un finaliste visé par le modèle se mesure contre SA visée, pas contre le centre de la bande",
            proche(apprExemples([Object.assign({}, sim, {vise:sim.f0*1.05})], APPR.cartes, "ifa")[0].b, Math.log(1/1.05), 1e-12));
  }
  console.log("3 ter. Les creux peu profonds");
  {
    const v=(d, i)=>[...Array(9)].map((_, k)=>[2000+100*k, k===i?-0.4-d:-0.4]);
    const l=(phase, f0, courbe, plus)=>Object.assign({}, sim, {phase:phase, f0:f0, vise:null, sans_resonance:true, s11_min_db:Math.min(...courbe.map(p=>p[1])), courbe:courbe}, plus);
    verifie("un creux net de 1,5 dB compte ; une courbe plate, un minimum au bord ou du cuivre ignoré, non",
            apprCreux(l("complet", 2.4e9, v(1.5, 4)))&&!apprCreux(l("complet", 2.4e9, v(0.2, 4)))&&!apprCreux(l("complet", 2e9, v(1.5, 0)))&&
            !apprCreux(l("complet", 2.4e9, v(1.5, 4), {cuivre_ignore:3}))&&!apprCreux(l("complet", 2.4e9, v(8, 4)))&&!apprCreux(l("complet", 2.4e9, [])));
    const rap=l("rapide", 2.3e9, v(1.5, 3)), plein=l("complet", 2.38e9, v(1.5, 4)), ex=q=>apprExemples(q, APPR.cartes, "ifa");
    verifie("non réaccordé (mêmes cotes que son essai rapide) : le biais se mesure contre cet essai, pas contre la bande",
            proche(ex([rap, plein])[0].b, Math.log(2.38/2.3), 1e-12));
    verifie("… et si l'essai rapide n'a rien lu, l'exemple est écarté, réaccordé ou non",
            ex([l("rapide", 2e9, v(0, 0)), plein]).length===0&&
            ex([l("rapide", 2e9, v(0, 0), {recherche:"r", id:"c03", cotes:{La:1}}), Object.assign({}, plein, {recherche:"r", id:"c03r"})]).length===0);
    verifie("un minimum au bord de la bande simulée n'est pas la résonance, même profond : l'exemple attend sa reprise",
            apprBord(l("complet", 2e9, v(8, 0)))===-1&&apprBord(l("complet", 2.8e9, v(8, 8)))===1&&apprBord(l("complet", 2.4e9, v(8, 4)))===0&&
            ex([l("complet", 2e9, v(8, 0), {sans_resonance:false}), l("complet", 2.4e9, v(8, 4), {sans_resonance:false, bande_large:true})]).length===1);
  }
  {
    const garde=JOURNAL, l=(motif, plus)=>Object.assign({}, sim, {motif:motif}, plus);
    const rust=fs.readFileSync(path.join(__dirname, "..", "modele", "src", "modele", "maillage.rs"), "utf8");
    verifie("la page et le moteur nomment la même maille", +/pub const MAILLE: i64 = (\d+);/.exec(rust)[1]===APPR_MAILLE);
    JOURNAL=[l("ifa", {v:3, id:"a"}), l("ifa", {v:APPR_MAILLE, id:"b"}), l("ifa", {v:APPR_MAILLE, id:"c", vias_perdus:1}), l("brin", {v:2, id:"d"}), l("brin", {v:APPR_MAILLE, id:"e"}),
             {type:"carte", v:1, id:"vieille", carte:{}}, l("fente", {v:APPR_MAILLE_AUTRES, id:"f"}), l("fente", {v:APPR_MAILLE, id:"g"}), l("patch", {v:APPR_MAILLE_AUTRES, id:"h"})];
    await apprCharger();
    verifie("n'apprennent ni une ligne d'une ancienne maille, ni une antenne à qui il manque un via ; la maille 7 ne périme que les fentes",
            APPR.lignes.map(q=>q.id).join()==="b,e,g,h", APPR.lignes.map(q=>q.id).join());
    JOURNAL=garde; await apprCharger();
  }
  console.log("3 ter bis. La page de suivi");
  {
    const page=fs.readFileSync(path.join(__dirname, "..", "suivi.html"), "utf8");
    const prendre=nom=>{ const i=page.indexOf("function "+nom+"("), une=page.slice(i, page.indexOf("\n", i)); return (0, eval)("("+(une.endsWith("}")?une:page.slice(i, page.indexOf("\n}\n", i)+2))+")"); };
    const part=prendre("part"), evenement=prendre("evenement");
    verifie("le pourcentage suit le seuil le plus en retard et s'arrête à 100 %", part({cartes:10, n:60})===0.5&&part({cartes:20, n:15})===0.25&&part({cartes:99, n:999})===1&&part(null)===0);
    const c=[[2000, -0.5], [2200, -1], [2400, -9], [2600, -1], [2800, -0.5]], l={type:"simulation", phase:"complet", motif:"ifa", s11_min_db:-9, duree_s:125, courbe:c};
    verifie("le journal dit une résonance, un bord de bande, une absence et une reprise",
            /^✓ .*simulation complète · résonance à 2400 MHz, −9,0 dB · 2 min 05$/.test(evenement(Object.assign({f0:2.4e9}, l)).texte)&&
            evenement(Object.assign({f0:2e9}, l)).genre==="alerte"&&evenement(Object.assign({f0:0}, l)).genre==="rien"&&
            /reprise, bande élargie/.test(evenement(Object.assign({f0:2.4e9, bande_large:true}, l)).texte), evenement(Object.assign({f0:2.4e9}, l)).texte);
  }
  console.log("3 quater. Le pavé céramique d'un patch");
  {
    const a41=fs.readFileSync(path.join(__dirname, "..", "js", "41-candidats.js"), "utf8"), i=a41.indexOf("function rechPatchCote(");
    global.rechPatchCote=(0, eval)("("+a41.slice(i, a41.indexOf("\n}\n", i)+2)+")");
    const bandes=[[1.559e9, 1.61e9], [2.4e9, 2.4835e9], [5.15e9, 5.85e9]], faux=[];
    const lignes=(b, H, er)=>[1, 0.95, 1.05].map(v=>({type:"simulation", phase:"rapide", motif:"patch", carte:"k0", f1:b[0], f2:b[1], cotes:{a:+(rechPatchCote((b[0]+b[1])/2, H, er)*v).toFixed(3), ds:1}, place:{pos:"centre"}}))
      .concat({type:"simulation", phase:"complet", motif:"patch", carte:"k0", f1:b[0], f2:b[1], cotes:{a:9.876, ds:1}, place:{pos:"centre"}, f0:2.4e9, sans_resonance:false});
    bandes.forEach(b=>APPR_PAVES.er.forEach(er=>APPR_PAVES.H.forEach(H=>{ const l=lignes(b, H, er); apprPaves(l); if(!l.every(q=>q.patch&&q.patch.H===H&&q.patch.er===er))faux.push([b[0], H, er]); })));
    verifie("le pavé d'un ancien patch se retrouve par ses essais rapides, finaliste compris : les 27 cas, sans une erreur", faux.length===0, JSON.stringify(faux));
    const l=lignes(bandes[1], 3, 30), x=(apprPaves(l), apprExemples(l, APPR.cartes, "patch"));
    verifie("… et les modèles l'apprennent (épaisseur et permittivité)", x.length===1&&proche(x[0].x["ln H pave"], Math.log(3))&&proche(x[0].x["ln er pave"], Math.log(30)));
    const n=lignes(bandes[1], 3, 30); n[0].cotes.a=8;
    apprPaves(n);
    verifie("un pavé introuvable n'est pas deviné : l'exemple ne sert pas", !n[0].patch&&apprExemples(n, APPR.cartes, "patch").length===0);
  }
  JOURNAL=journal(20, 4, 0.8);
  await apprCharger();
  verifie("un biais de 80 % est borné à × 1,6, comme une retouche", proche(apprBiais(APPR.cartes.k0, JOURNAL[2]), -Math.log(1.6), 1e-12), apprBiais(APPR.cartes.k0, JOURNAL[2]));

  console.log("3 bis. Le processus gaussien, second modèle");
  {
    /* un biais en U selon la longueur de la carte : aucune loi de puissance ne le suit */
    JOURNAL=journal(20, 3, 0.1);
    const enU=c=>0.1*(2*((c.L-55)/25)**2-1);
    JOURNAL.forEach(l=>{ if(l.type==="simulation"&&!l.pas)l.vise=l.f0/Math.exp(enU(JOURNAL.find(c=>c.id===l.carte).carte)); });
    await apprCharger();
    const m=APPR.modeles.ifa, c1=APPR.cartes.k1, s1=JOURNAL.find(l=>l.carte==="k1"&&l.type==="simulation");
    verifie("biais en U selon la longueur de la carte : la loi de puissance ne le suit pas, le processus gaussien si ; l'examen le retient, ACTIF",
            m.actif&&m.genre==="gp"&&m.erreur_gp<2&&m.erreur_loi>0.8*m.base, JSON.stringify([m.genre, m.erreur_loi, m.erreur_gp, m.base]));
    verifie("… il a trouvé seul que la longueur de la carte compte : son poids est le plus fort",
            m.gp.w[m.gp.R.noms.indexOf("ln carte L")]===Math.max.apply(null, m.gp.w), JSON.stringify(m.gp.R.noms.map((k, i)=>k+":"+m.gp.w[i])));
    verifie("… et il prédit le biais d'une carte à quelques dixièmes de pour cent", proche(apprBiais(c1, s1), enU(c1), 0.01), [apprBiais(c1, s1), enU(c1)]);
    const loin=Object.assign({}, c1, {L:400});
    verifie("une carte loin de toutes celles vues (400 mm) : trop incertain, il laisse la visée de l'essai rapide (null)",
            apprBiais(loin, s1)===null&&apprGPPredire(m.gp, apprTraits(loin, s1)).sd>apprGPPredire(m.gp, apprTraits(c1, s1)).sd);
  }
  JOURNAL=journal(20, 4, 0.1);
  await apprCharger();
  verifie("biais qui suit l'épaisseur pas à pas : les deux modèles le trouvent, et l'examen garde le meilleur",
          APPR.modeles.ifa.actif&&APPR.modeles.ifa.erreur===Math.min(APPR.modeles.ifa.erreur_loi, APPR.modeles.ifa.erreur_gp), JSON.stringify([APPR.modeles.ifa.erreur_loi, APPR.modeles.ifa.erreur_gp]));

  {
    /* 3 % trop haut partout, ± 1 % ; une carte sur 20 a pris une autre résonance, à −30 % */
    const decale=b=>{ JOURNAL=journal(20, 3, 0); let i=0; JOURNAL.forEach(l=>{ if(l.type==="simulation")l.vise=l.f0/Math.exp(b(i++)); }); return apprCharger().then(()=>APPR.modeles.ifa); };
    let q=await decale(i=>i===7?-0.3:0.03+entre(-0.01, 0.01));
    verifie("un décalage constant, un cas aberrant compris : le décalage fixe passe l'examen et prédit la médiane, pas la moyenne",
            q.actif&&q.genre==="decalage"&&proche(apprBiais(APPR.cartes.k3, JOURNAL.find(l=>l.carte==="k3")), 0.03, 0.003)&&/ifa : ACTIF, décalage fixe/.test(apprEtat()), JSON.stringify([q.genre, q.decalage, q.erreur, q.base]));
    q=await decale(i=>i%60<33?0.2:-0.2);
    verifie("± 20 % de signes mêlés : les écarts bornés ne suffisent pas à l'activer", !(q.actif&&q.genre==="decalage"), JSON.stringify([q.genre, q.erreur, q.base]));
  }

  console.log("4. Le garde-fou : le modèle doit corriger l'essai rapide");
  JOURNAL=journal(30, 3, 0.1, true);
  await apprCharger();
  m=APPR.modeles.ifa;
  verifie("biais de signe tiré au hasard, que rien n'explique : corrigé, il ne fait pas mieux, il reste INACTIF et le dit",
          !m.actif&&/pas 20 % de moins que l'essai rapide seul/.test(m.raison), JSON.stringify([m.erreur, m.base, m.raison]));
  verifie("l'état, pour le panneau : le compte du journal, la règle, et chaque type d'antenne — même sans donnée",
          /^Modèle appris : 90 simulation\(s\) au journal\. Un type d'antenne s'active à 60 finalistes simulés de 20 cartes, s'il corrige l'essai rapide\. ifa : inactif — corrigé, il reste.* ; mifa : 0 de 0 carte\(s\) ; monopole : 0 de 0 .* ; patch : 0 de 0 carte\(s\)\.$/.test(apprEtat()), apprEtat());
  m.actif=true;                                          // un F inversé qui a réussi son examen
  verifie("le type de la prochaine carte : à tour de rôle parmi ceux dont le modèle n'est pas actif (ici le F inversé l'est), le moins servi d'abord",
          apprTypeSuivant({})==="mifa"&&apprTypeSuivant({mifa:1})==="monopole"&&apprTypeSuivant({mifa:1, monopole:1, fente:1, brin:1, helice:1, patch:1})==="mifa"&&
          apprTypeSuivant({mifa:2, monopole:2, fente:1, brin:2, helice:2, patch:2})==="fente", apprTypeSuivant({mifa:1}));
  verifie("… un type qui a 12 cartes d'avance sans s'activer cède son tour ; quand plus rien ne manque, le moins servi de tous",
          apprTypeSuivant({mifa:0, monopole:12, fente:12, brin:12, helice:12, patch:12, ifa:0})==="mifa"&&
          apprTypeSuivant({ifa:3, mifa:15, monopole:15, fente:15, brin:15, helice:15, patch:3})==="patch"&&
          apprTypeSuivant({ifa:3, mifa:15, monopole:15, fente:15, brin:15, helice:15, patch:15})==="ifa", apprTypeSuivant({ifa:3, mifa:15, monopole:15, fente:15, brin:15, helice:15, patch:15}));
  global.prjAppel=async()=>{ throw new Error("pas de serveur"); };
  await apprCharger();
  verifie("journal injoignable : aucun modèle, rien ne casse", APPR.lignes.length===0&&Object.keys(APPR.modeles).length===0&&/0 simulation/.test(apprEtat()));

  console.log("5. La fabrique : une carte au hasard");
  {
    graine=7;
    let bon=true, bandes=new Set(), fentes=0, detail="";
    for(let i=0; i<200; i++){
      const c=apprCarteHasard(h), z=c.zone, d=(c.xml.match(/<Profile>.*?<\/Profile>/)||[""])[0];
      const xs=[...d.matchAll(/x="([\d.]+)" y="([\d.]+)"/g)].map(a=>[+a[1], +a[2]]), L=Math.max(...xs.map(a=>a[0])), W=Math.max(...xs.map(a=>a[1]));
      bandes.add(c.f1); if(/<Cutout>/.test(c.xml))fentes++;
      if(!(L===c.L&&W===c.W&&z.x1>=0&&z.x2<=L+1e-9&&z.x2-z.x1>=7.99&&z.y2===W&&z.y2-z.y1>=4.99&&z.y1>0&&z.h===0&&c.f2>c.f1&&L>=20&&W>=24&&L<=110&&W<=110&&c.motif==="ifa"&&/netClass="GROUND"/.test(c.xml))){ bon=false; detail=JSON.stringify([z, L, W]); }
    }
    verifie("200 tirages : la zone touche le bord du haut et tient dans la carte, la masse est désignée, les quatre bandes et les masses fendues sortent",
            bon&&bandes.size===4&&fentes>10&&fentes<90, detail+" "+bandes.size+" "+fentes);
    /* une carte taillée pour chaque type : la zone qu'il lui faut */
    bon=true; detail="";
    APPR_FABRIQUE.forEach(function(motif){
      for(let i=0; i<100; i++){
        const c=apprCarteHasard(h, motif), z=c.zone, lam=299792458/((c.f1+c.f2)/2)*1000, p=z.y2-z.y1, Z=APPR_ZONES[motif];
        const ok=c.motif===motif&&z.x1>=0&&z.x2<=c.L+1e-9&&z.y2===c.W&&z.y1>0&&c.L<=110&&c.W<=110&&c.f1>=(Z.fmin||0)&&
          (motif==="patch"?c.patch.L<=z.x2-z.x1&&c.patch.W+0.4<=p&&z.h>c.patch.H&&c.patch.L>=lam/(2*Math.sqrt(c.patch.er)):
                           !c.patch&&(Z.h?z.h>=Z.h[0]:z.h===0)&&(Z.p[0]<=0.14||p>=Math.min(Z.p[0]*lam, 0.6*c.W)-0.11));
        if(!ok){ bon=false; detail=motif+" "+JSON.stringify([z, c.L, c.W, c.patch, c.f1]); }
      }
    });
    verifie("une carte taillée par type : zone profonde pour un monopôle, haute pour un fil, à la taille du pavé pour un patch (tiré avec elle), pas de bande trop basse",
            bon, detail);
    /* la demande du client tirée avec la carte : chaque réponse sort assez pour être apprise, et reste possible */
    {
      const n={main:0, corps:0, metal:0, metal_bord:0, metal_vis:0, boitier:0, puce:0, mini:0, maxi:0, dessus:0, dessous:0}; bon=true;
      for(let i=0; i<1000; i++){
        const c=apprCarteHasard(h, i%2?"ifa":"brin"), d=c.demande, u=d.client.usage, b=d.boitier, q=d.metal;
        if(u)n[u.ou]++; if(b)n.boitier++; if(d.client.reseau)n.puce++; if(d.piste_min)n.mini++; if(d.piste_max)n.maxi++;
        if(q){ n[q.cote]++; if(!(q.x-q.a/2>=-0.06&&q.x+q.a/2<=c.L+0.06&&q.y-q.b/2>=-0.06&&q.y+q.b/2<=c.zone.y1-2.9)||(b&&b[q.cote]<q.h+1)||(u&&q.cote==="dessous"))bon=false; }
        if((b&&(b.dessus<=c.zone.h||u&&u.dist<b.dessous+b.ep-1e-9))||(d.piste_min&&d.piste_max)||(c.motif==="brin"&&(d.piste_min||d.piste_max)))bon=false;
      }
      verifie("1000 demandes tirées : main, corps, métal, boîtier, pile ou blindage, puce hors 50 Ω et largeurs de piste sortent toutes ; la pile tient sur la carte à 3 mm au moins de la zone, le boîtier la loge avec l'antenne, la main reste dehors",
              bon&&Math.min(n.main, n.corps, n.metal)>100&&Math.min(n.metal_bord, n.metal_vis)>30&&n.boitier>200&&n.puce>180&&n.mini>60&&n.maxi>30&&n.dessus>120&&n.dessous>40, JSON.stringify(n));
      const x=apprTraitsDemande({pieces:[{corps:[{matiere:"abs"}, {matiere:"metal"}]}], zone:{ligne:{}}}, {client:{usage:{ignore:false, ou:"metal", dist:0}, reseau:{ignore:false, z:25}}});
      verifie("les traits de la demande : métal au contact 1, puce ln(25/50), boîtier, pièce métallique, ligne tracée ; rien de demandé, rien que des zéros",
              x.metal===1&&x.main===0&&proche(x["ln R port"], Math.log(0.5))&&x.boitier===1&&x["piece metal"]===1&&x.ligne===1&&Object.values(apprTraitsDemande({zone:{}}, {})).every(v=>v===0), JSON.stringify(x));
    }
    {
      /* une pile de 20 mm, sommet à 5 mm sous la zone, posée sur une carte de 1 mm ; la même tournée d'un quart de tour */
      const cz={pile:[{k:"die", ep:1}], zone:{x1:0, y1:30, x2:40, y2:40, h:0}}, pose=(pos, rot, boite)=>apprMetal(Object.assign({}, cz, {pieces:[{position:pos, rotation:rot||[0, 0, 0], corps:[{matiere:"metal", boite:boite||[-10, -10, -1.5, 10, 10, 1.5]}]}]}));
      global.antRotation=()=>[[0, -1, 0], [1, 0, 0], [0, 0, 1]];
      const p=pose([20, 15, 2.5]), l=pose([20, 15, 2.5], [0, 0, 90], [-10, -2, -1.5, 10, 2, 1.5]), e=pose([20, 20, 1], null, [-30, -30, -10, 30, 30, 10]);
      delete global.antRotation;
      verifie("pièce métallique : sa distance à la zone et sa taille ; tournée, sa boîte tourne ; autour de la zone (boîtier métallique), 1",
              proche(p[0], 0.5, 1e-6)&&proche(p[1], 0.4, 1e-6)&&proche(l[0], 0.5, 1e-6)&&proche(l[1], 0.4, 1e-6)&&e[0]===1&&apprMetal(cz)[0]===0, JSON.stringify([p, l, e]));
    }
    graine=7; const a=apprCarteHasard(h); graine=7;
    verifie("même tirage, même carte", apprCarteHasard(h).xml===a.xml);
    /* les empilages du catalogue du mode conception, comme dans la page */
    const a20=fs.readFileSync(path.join(__dirname, "..", "js", "20-conception.js"), "utf8");
    const bloc=(debut, fin)=>{ const i=a20.indexOf(debut); return a20.slice(i, a20.indexOf(fin, i)+fin.length); };
    (0, eval)([bloc("const CON_DIELECTRIQUES=[", "\n];"), bloc("const CON_MODELES=[", "\n];"), bloc("function conModeleEmpilage(", "\n}"),
               bloc("function conDielectrique(", "\n}")].join("\n").replace(/^const /gm, "var "));
    graine=11; const vus={}; bon=true; detail="";
    for(let i=0; i<300; i++){
      const c=apprCarteHasard(h), n=(c.xml.match(/side="(TOP|INTERNAL|BOTTOM)" polarity/g)||[]).length;
      const somme=[...c.xml.matchAll(/layerOrGroupRef="DIE\d+" thickness="([\d.]+)"/g)].reduce((s, m)=>s+(+m[1]), 0);
      vus[c.empilage]=(vus[c.empilage]||0)+1;
      if(!(n===c.couches&&Math.abs(somme-c.ep)<0.002&&new RegExp('LayerFeature layerRef="'+(c.couches===2?"BOTTOM":"L2")+'"').test(c.xml))){ bon=false; detail=c.empilage+" "+n+" "+somme+" "+c.ep; }
    }
    verifie("300 tirages : moitié deux couches, les 4, 6 et 8 couches du catalogue sortent ; autant de cuivres que de couches, l'épaisseur des diélectriques, la masse en couche 2",
            bon&&vus["2c"]>120&&vus["2c"]<180&&APPR_EMPILAGES.every(e=>vus[e[0]]>5), detail+" "+JSON.stringify(vus));
    const pile4=[{k:"cu"}, {k:"die", ep:0.21, er:4.3}, {k:"cu"}, {k:"die", ep:1.075, er:4.3}, {k:"cu"}, {k:"die", ep:0.21, er:4.3}, {k:"cu"}];
    const t4=apprTraitsCarte({L:40, W:40, pile:pile4, zone:{x1:0, y1:30, x2:20, y2:40}}, null);
    verifie("le modèle voit la distance antenne–masse : 0,21 mm sur une 4 couches de 1,5 mm",
            Math.abs(t4["ln h masse"]-Math.log(0.21))<1e-9&&Math.abs(t4["ln h"]-Math.log(1.495))<1e-9, JSON.stringify(t4));
  }

  console.log("6. La carte du cuivre autour de la zone");
  {
    const carte={L:40, W:30, zone:{x1:10, y1:22, x2:30, y2:30, h:0}, bord:"haut", origine:[100, 200]};
    global.ANT={netMasse:1}; global.CON={actif:false};
    /* le document est décalé de l'origine : un plan de masse sur toute la carte, fendu, et un second sur une moitié */
    global.V={modele:{plans:[{c:1, n:1, g:[{o:[100,200, 140,200, 140,230, 100,230], t:[[115,215, 125,215, 125,217, 115,217]]}]},
                             {c:0, n:1, g:[{o:[100,200, 120,200, 120,230, 100,230], t:[]}]}, {c:0, n:2, g:[{o:[100,200, 140,200, 140,230, 100,230], t:[]}]}]}};
    const g=apprCuivre(carte), en=(x, y)=>+g.lignes[Math.floor((y-g.y0)/g.pas)][Math.floor((x-g.x0)/g.pas)];
    verifie("grille de 24 × 24 sur la zone élargie de sa profondeur, dans le repère de la carte", g.lignes.length===24&&g.lignes.every(l=>l.length===24)&&g.x0===2&&g.y0===14&&proche(g.pas, 36/24, 1e-3), JSON.stringify([g.x0, g.y0, g.pas]));
    verifie("chaque case compte les versements de MASSE dessous : deux à gauche, un à droite, aucun dans la fente ni hors de la carte ; un autre net ne compte pas",
            en(12, 20)===2&&en(30, 20)===1&&en(18, 16)===1&&en(22, 16)===0&&en(36, 49)===0&&en(3, 20)===2&&en(37, 31)===0, JSON.stringify(g.lignes));
    global.ANT.netMasse=-1;
    verifie("masse non désignée, ou carte dessinée dans l'outil : rien", apprCuivre(carte)===null&&(global.ANT.netMasse=1, global.CON.actif=true, apprCuivre(carte))===null);
  }

  console.log("7. Graine reproductible, interrupteur sansModele, gel et garde-fou disque");
  {
    const h1=apprAlea(7), h2=apprAlea(7), h3=apprAlea(8), h0=apprAlea(0);
    const s1=Array.from({length:10}, ()=>h1()), s2=Array.from({length:10}, ()=>h2()), s3=Array.from({length:10}, ()=>h3());
    verifie("mulberry32 : même graine -> même suite dans [0, 1[, graine différente -> suite différente, graine 0 valide",
            s1.every((v, i)=>v===s2[i]&&v>=0&&v<1)&&s1.some((v, i)=>v!==s3[i])&&h0()!==Math.random&&apprAlea(null)===Math.random&&apprAlea("")===Math.random);
    verifie("apprTypesValides : filtre APPR_FABRIQUE, dédoublonne, replie sur tous si vide",
            apprTypesValides("ifa, patch, ifa, inconnu").join()==="ifa,patch"&&apprTypesValides("").join()===APPR_FABRIQUE.join());

    /* Interrupteur sansModele et gel (APPR.gele) */
    JOURNAL=journal(20, 4, 0.1);
    global.prjAppel=async()=>({lignes:JOURNAL.map(l=>Object.assign({v:APPR_MAILLE}, l))});
    APPR.gele=false; APPR.sansModele=false;
    await apprCharger();
    const nDepart=APPR.modeles.ifa.n, c0=APPR.cartes.k0, sim=JOURNAL[2], spec={f1:sim.f1, f2:sim.f2};
    const cand={id:"c1", motif:"ifa", accord:"La", place:{pos:"debut"}, note:"bras", cotes:Object.assign({}, sim.cotes, {La:sim.cotes.La*1.2})};
    APPR.sansModele=true;
    const sans=apprAccorder(cand, c0, spec, v=>Object.assign({}, cand, {id:"c1r"}));
    APPR.sansModele=false;
    const avec=apprAccorder(cand, c0, spec, v=>Object.assign({}, cand, {id:"c1r"}));
    verifie("interrupteur APPR.sansModele : vrai -> apprAccorder rend null ; faux -> rend le candidat accordé",
            sans===null&&avec!==null&&avec.depart==="modele");

    APPR.gele=true;
    JOURNAL=journal(24, 4, 0.1);
    let appels=0;
    global.prjAppel=async()=>{ appels++; return {lignes:JOURNAL.map(l=>Object.assign({v:APPR_MAILLE}, l))}; };
    await apprCharger();
    verifie("gel APPR.gele : apprCharger ne relit pas le journal et garde le même nombre de simulations",
            appels===0&&APPR.modeles.ifa.n===nDepart);
    APPR.gele=false;
    await apprCharger();
    verifie("dégelé : apprCharger relit le journal et met à jour le modèle", appels===1&&APPR.modeles.ifa.n===72);

    /* apprTypeSuivant restreint à une liste de types */
    verifie("apprTypeSuivant avec sous-ensemble de types : ne sort pas de la liste",
            apprTypeSuivant({}, ["fente", "patch"])==="fente"&&apprTypeSuivant({fente:1}, ["fente", "patch"])==="patch");

    { const garde=APPR.modeles, plein={n:99, cartes:99};
      APPR.modeles={ifa:Object.assign({actif:false}, plein), mifa:Object.assign({actif:true}, plein)};
      verifie("un type qui a assez d'exemples mais rate l'examen reçoit encore des cartes ; un type actif saute son tour",
              apprTypeSuivant({}, ["mifa", "ifa"])==="ifa"&&apprTypeSuivant({ifa:3}, ["mifa", "ifa"])==="ifa");
      APPR.modeles=garde; }

    /* Garde-fou disque */
    global.OE_ROUTE="/api/openems";
    global.oeAppel=async()=>({disque_libre_octets:4*1024*1024*1024});
    const dBas=await apprDisqueVerifier();
    global.oeAppel=async()=>({disque_libre_octets:10*1024*1024*1024});
    const dOk=await apprDisqueVerifier();
    global.oeAppel=async()=>{ throw new Error("réseau coupé"); };
    const dErr=await apprDisqueVerifier();
    verifie("garde-fou disque : refuse sous 5 Go avec message, passe au-dessus, tolère un raté réseau",
            !dBas.ok&&/5 Go/.test(dBas.message)&&dOk.ok&&dErr.ok, JSON.stringify([dBas, dOk, dErr]));
  }

  console.log("\n"+ok+" ok, "+ko.length+" RATE"+(ko.length?" : "+ko.join(" | "):""));
  process.exit(ko.length?1:0);
})().catch(err=>{ console.log("  RATE le banc a planté : "+(err&&err.stack||err)); process.exit(1); });
