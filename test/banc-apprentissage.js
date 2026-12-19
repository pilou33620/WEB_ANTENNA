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
global.prjAppel=async()=>({lignes:JOURNAL});
(0, eval)(fs.readFileSync(path.join(__dirname, "..", "js", "50-apprentissage.js"), "utf8").replace(/^"use strict";/, "").replace(/^(const|let) /gm, "var "));

/* un tirage reproductible */
let graine=12345;
const h=()=>(graine=(graine*1103515245+12345)%2147483648)/2147483648;
const entre=(a, b)=>a+(b-a)*h();

/* LA VÉRITÉ du banc : f ∝ La^−0,67 · d^0,32 · εr^−0,3 · h^−0,05, R ∝ La^−1 · ha^0,4 — et, par
   carte, ± 2 % que rien dans les traits n'explique (`inconnu`) : le plancher d'erreur du modèle. */
const loiF=(c, q)=>3.4e10*c.inconnu*Math.pow(q.La, -0.67)*Math.pow(q.d, 0.32)*Math.pow(c.pile[1].er, -0.3)*Math.pow(c.pile[1].ep, -0.05);
const loiR=q=>50*20/q.La*Math.pow(q.ha/5, 0.4);
function journal(nCartes, parCarte, biais){
  const l=[];
  for(let i=0; i<nCartes; i++){
    const L=entre(30, 80), W=entre(30, 80), p=entre(6, 14);
    const c={L:L, W:W, pile:[{k:"cu", ep:0.035}, {k:"die", ep:[0.8, 1, 1.6][i%3], er:entre(4.1, 4.6)}, {k:"cu", ep:0.035}],
             zone:{x1:0, y1:W-p, x2:entre(15, 30), y2:W, h:0}, bord:"haut", origine:[0, 0], masse:null, inconnu:entre(0.98, 1.02)};
    l.push({type:"carte", id:"k"+i, carte:c});
    const fc=[2.44e9, 5.5e9, 1.58e9][i%3];
    for(let j=0; j<parCarte; j++){
      const q={d:entre(2, 6), ha:entre(3, 8), wb:1, masseTop:0};
      /* le premier calcul de chaque carte porte l'erreur du réaccord d'après l'essai rapide (`biais`) ; les autres s'éparpillent */
      const vise=fc*(j===0?1+biais*(h()<0.5?-1:1):entre(0.9, 1.1));
      q.La=Math.pow(vise/loiF(c, Object.assign({La:1}, q)), -1/0.67);
      l.push({type:"simulation", phase:"complet", carte:"k"+i, motif:"ifa", f1:fc*0.98, f2:fc*1.02, cotes:q, place:{pos:["debut", "centre", "fin"][j%3]},
              pas:j?[0.01*j, 0]:null, f0:loiF(c, q), z:[loiR(q), 0], sans_resonance:false});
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
  verifie("trop peu de données (24 simulations de 4 cartes) : inactif, et la raison le dit", m&&!m.actif&&m.n===24&&m.cartes===4&&/il faut 60 simulations complètes de 8 cartes, il y en a 24 de 4/.test(m.raison), m&&m.raison);
  verifie("… rien n'est prédit, et le réaccord reste celui de l'essai rapide", apprPredire(APPR.cartes.k0, JOURNAL[1])===null&&
          apprAccorder({id:"a", motif:"ifa", accord:"La", cotes:JOURNAL[1].cotes, note:""}, APPR.cartes.k0, {f1:2.4e9, f2:2.48e9})===null);
  JOURNAL=journal(12, 8, 0.1);
  await apprCharger();
  m=APPR.modeles.ifa;
  verifie("96 simulations de 12 cartes, essai rapide faux de 10 % : le modèle prédit une carte jamais vue bien mieux, il est ACTIF",
          m.actif&&m.n===96&&m.cartes===12&&proche(m.base, 10, 0.6)&&m.erreur<5, JSON.stringify([m.erreur, m.base]));
  const c0=APPR.cartes.k0, sim=JOURNAL[2], spec={f1:sim.f1, f2:sim.f2};
  const p=apprPredire(c0, sim);
  verifie("la fréquence et la résistance prédites sont celles de la loi, à quelques pour cent",
          proche(p.f0/sim.f0, 1, 0.03)&&proche(p.R/sim.z[0], 1, 0.06), JSON.stringify([p.f0/sim.f0, p.R/sim.z[0]]));
  const iLa=m.f.noms.indexOf("cote La"), sLa=m.f.w[iLa]/m.f.ecart[iLa];
  verifie("la sensibilité apprise à la longueur est celle de la loi (f ∝ La^−0,67) — pas « le creux est là où on le vise »", proche(sLa, -0.67, 0.05)&&m.f.noms.indexOf("ln f")<0, sLa);

  console.log("3. La longueur de départ d'un finaliste");
  {
    const fc=(spec.f1+spec.f2)/2, cand={id:"c1", motif:"ifa", accord:"La", place:{pos:"debut"}, note:"bras", cotes:Object.assign({}, sim.cotes, {La:sim.cotes.La*1.2})};
    const n=apprAccorder(cand, c0, spec);
    verifie("bras 20 % trop long : la cote du réaccord est ramenée là où le creux prédit est au centre de la bande",
            n&&n.id==="c1r"&&proche(loiF(c0, n.cotes)/fc, 1, 0.03)&&n.depart==="modele"&&/par le modèle appris \(96 simulations/.test(n.note), n&&[loiF(c0, n.cotes)/fc, n.note]);
    const loin=apprAccorder(Object.assign({}, cand, {cotes:Object.assign({}, cand.cotes, {La:cand.cotes.La*4})}), c0, spec);
    verifie("le pas est borné à × 1,6, comme une retouche", proche(loin.cotes.La/(cand.cotes.La*4), 1/1.6, 1e-6), loin.cotes.La/(cand.cotes.La*4));
    verifie("la zone refuse, ou le motif n'a pas de modèle : null, la recherche garde l'essai rapide",
            apprAccorder(Object.assign({}, cand, {id:"refuse"}), c0, spec)===null&&apprAccorder(Object.assign({}, cand, {motif:"mifa"}), c0, spec)===null);
  }

  console.log("4. Le garde-fou : le modèle doit battre l'essai rapide");
  JOURNAL=journal(12, 8, 0.001);
  await apprCharger();
  m=APPR.modeles.ifa;
  verifie("essai rapide déjà juste à 0,1 %, cartes à ± 2 % d'inexpliqué : le modèle ne fait pas mieux, il reste INACTIF et le dit", !m.actif&&m.erreur>m.base&&/n'est pas sous celle du réaccord d'après l'essai rapide/.test(m.raison), m.raison);
  JOURNAL=journal(12, 8, 0.1);
  /* les longueurs de départ données par le modèle ne comptent pas dans l'erreur de la voie sans modèle */
  JOURNAL.forEach(l=>{ if(l.type==="simulation"&&!l.pas)l.depart="modele"; });
  await apprCharger();
  verifie("aucun premier calcul fait SANS le modèle : pas de comparaison possible, inactif", !APPR.modeles.ifa.actif&&/aucun premier calcul/.test(APPR.modeles.ifa.raison), APPR.modeles.ifa.raison);
  verifie("l'état, pour le panneau : le compte du journal, la règle, et chaque type d'antenne — même sans donnée",
          /^Modèle appris : 96 simulation\(s\) au journal\. Un type d'antenne s'active à 60 simulations complètes de 8 cartes, s'il prédit mieux que l'essai rapide\. ifa : inactif — aucun premier calcul.* ; mifa : 0 de 0 carte\(s\) ; monopole : 0 de 0 .* ; patch : 0 de 0 carte\(s\)\.$/.test(apprEtat()), apprEtat());
  verifie("le type de la prochaine carte : à tour de rôle parmi ceux à qui il manque des données (ici le F inversé a les siennes), le moins servi d'abord",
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
    graine=7; const a=apprCarteHasard(h); graine=7;
    verifie("même tirage, même carte", apprCarteHasard(h).xml===a.xml);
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

  console.log("\n"+ok+" ok, "+ko.length+" RATE"+(ko.length?" : "+ko.join(" | "):""));
  process.exit(ko.length?1:0);
})().catch(err=>{ console.log("  RATE le banc a planté : "+(err&&err.stack||err)); process.exit(1); });
