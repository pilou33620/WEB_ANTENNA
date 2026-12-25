/* Banc des modèles de la courbe et du choix des essais (js/53-poles.js, js/54-bayes.js) :
   node test/banc-modeles.js — sans navigateur ni solveur, sur un journal dont on connaît la vérité. */
"use strict";
const fs=require("fs"), path=require("path");
let ok=0; const ko=[];
function verifie(nom, cond, detail){
  if(cond){ ok++; console.log("  ok   "+nom); }
  else{ ko.push(nom); console.log("  RATE "+nom+"   "+(detail===undefined?"":typeof detail==="string"?detail:JSON.stringify(detail))); }
}
const proche=(a, b, eps)=>Math.abs(a-b)<=eps;
const js=f=>fs.readFileSync(path.join(__dirname, "..", "js", f), "utf8").replace(/^"use strict";/, "").replace(/^(const|let) /gm, "var ");
global.window={confirm:()=>true}; global.antKmm=()=>1; global.PRJ_ROUTE="/api/projet";
global.rechRepere=c=>({a:c.zone.x2-c.zone.x1, p:c.zone.y2-c.zone.y1, masse:c.zone.y1});
global.rechNb=v=>String(+(+v).toFixed(2)).replace(".", ",");
let JOURNAL=[];
global.prjAppel=async()=>({lignes:JOURNAL.map(l=>Object.assign({v:APPR_MAILLE}, l))});
(0, eval)(js("50-apprentissage.js")); (0, eval)(js("53-poles.js")); (0, eval)(js("54-bayes.js"));
const a42=js("42-recherche.js"), bloc=n=>{ const i=a42.indexOf("function "+n+"("); return a42.slice(i, a42.indexOf("\n}\n", i)+2); };
(0, eval)(bloc("rechPireS11")+"\nvar RECH_JOURNAL_PTS_S=201;\n"+bloc("rechJournalS"));

let graine=4242;
const h=()=>(graine=(graine*1103515245+12345)%2147483648)/2147483648, entre=(a, b)=>a+(b-a)*h();

/* le S11 (50 Ω) d'un circuit résonant parallèle derrière une self : u = f / f de résonance */
function circuit(f, f0, Q, R, L){
  return f.map(function(v){
    const w=v/f0, z=cxD([1, 0], [1/R, Q/R*(w-1/w)]);
    return cxD([z[0]+2-50, z[1]+L*w], [z[0]+2+50, z[1]+L*w]);
  });
}
const axe=(a, b, n)=>Array.from({length:n}, (_, i)=>a+(b-a)*i/(n-1));
const resultat=function(f, S){ const db=S.map(s=>20*Math.log10(Math.hypot(s[0], s[1])));
  return {f:f, s11_re:S.map(s=>s[0]), s11_im:S.map(s=>s[1]), s11_db:db, f0:f[db.indexOf(Math.min.apply(null, db))]}; };

(async function(){
console.log("1. L'ajustement en pôles");
{
  const x=axe(0.75, 1.3, 201), S=circuit(x, 0.97, 12, 70, 30), m=vfAjuster(x, S);
  verifie("la courbe d'un circuit connu est redonnée au dix-millième, à deux pôles", m.p.length===2&&m.err<1e-4, m&&[m.p.length, m.err]);
  const p=m.p.reduce((a, b)=>Math.abs(b[1]-0.97)<Math.abs(a[1]-0.97)?b:a);
  verifie("… et l'un d'eux est sa résonance (0,97 à 3 % près), amorti (partie réelle négative)", proche(p[1], 0.97, 0.03)&&m.p.every(q=>q[0]<0), m.p);
  const loin=vfEvaluer(m, 1.4), vrai=circuit([1.4], 0.97, 12, 70, 30)[0];
  verifie("elle se prolonge un peu hors de la bande simulée", proche(loin[0], vrai[0], 0.01)&&proche(loin[1], vrai[1], 0.01), [loin, vrai]);
  verifie("du bruit de mesure (1 %) ne fait pas diverger", (q=>q&&q.err<0.02)(vfAjuster(x, S.map(s=>[s[0]+entre(-0.01, 0.01), s[1]+entre(-0.01, 0.01)]))));
  verifie("une courbe plate (S = 0,9) ne casse rien", (q=>!q||q.err<1e-3)(vfAjuster(x, x.map(()=>[0.9, 0]))));
}
console.log("2. La courbe en quatre valeurs");
{
  const f=axe(2.0e9, 2.9e9, 401), r=resultat(f, circuit(f, 2.4e9, 14, 60, 25)), n=polNoeuds(r, r.f0);
  const s=rechJournalS(r), n2=polNoeuds(s, r.f0);
  verifie("journal : 201 points complexes au plus, la même courbe", s.re.length===201&&proche(s.f[0], 2000, 1e-6)&&n.every((v, i)=>proche(v, n2[i], 2e-3)), [s.re.length, s.f, n, n2]);
  verifie("sans phase, le journal le dit (null)", rechJournalS({f:f, s11_db:r.s11_db})===null&&polNoeuds(null, 2.4e9)===null);
  const f1=0.98*r.f0, f2=1.02*r.f0, vrai=rechPireS11(r, f1, f2);
  verifie("le pire S11 dans la bande se lit sur les quatre valeurs, à 0,3 dB près", proche(polPire(n, 0.98, 1.02), vrai, 0.3), [polPire(n, 0.98, 1.02), vrai]);
}

/* LE JOURNAL DU BANC : par carte, trois finalistes. La simulation complète a la résonance décalée et le
   Q changé selon l'épaisseur de la carte (`loi`), ou au hasard (rien à apprendre). */
/* `main` : une carte sur trois est tenue en main, qui tire la résonance d'autant vers le bas, en plus de `loi`. */
function journal(nCartes, loi, main){
  const l=[];
  for(let i=0; i<nCartes; i++){
    const ep=[0.4, 0.8, 1.2, 1.6][i%4], L=entre(30, 80), W=entre(30, 80), p=entre(6, 14);
    const c={L:L, W:W, pile:[{k:"cu", ep:0.035}, {k:"die", ep:ep, er:4.3}, {k:"cu", ep:0.035}], zone:{x1:0, y1:W-p, x2:20, y2:W, h:0}, masse:null};
    l.push({type:"carte", id:"k"+i, carte:c});
    const f1=2.4e9, f2=2.4835e9, fc=(f1+f2)/2, t=loi?(ep-1)/0.6:entre(-1, 1), tenue=main&&i%3===0, dec=0.04*t-(tenue?main:0), qk=Math.exp(0.35*t);
    for(let j=0; j<3; j++){
      const q={La:entre(15, 20), ha:entre(3, 8), d:entre(2, 6), wb:1}, Q=entre(9, 14), R=entre(45, 80);
      const fr=axe(0.75*f1, 1.3*f2, 401), fast=resultat(fr, circuit(fr, fc*entre(0.93, 1.07), Q, R, 25));
      const fs_=axe(0.85*f1, 1.15*f2, 401), k=fc/fast.f0, x0=fast.f0;
      /* réaccordé au centre : la même antenne, glissée de k, plus la correction du maillage fin */
      const base=resultat(fr, circuit(fr, x0*1.0, Q, R, 25)), r0=base.f0/x0;
      const plein=resultat(fs_, circuit(fs_, fc/r0*(1+dec), Q*qk, R, 25));
      const commun={type:"simulation", recherche:"r"+i, carte:"k"+i, motif:"ifa", techno:"pcb", f1:f1, f2:f2, cotes:q, place:{pos:"debut"}, sans_resonance:false,
                    client:tenue?{usage:{ignore:false, ou:"main", dist:3}}:undefined};
      l.push(Object.assign({}, commun, {phase:"rapide", id:"c0"+(j+1), date:i+"a"+j, pas:null, f0:fast.f0, s:rechJournalS(fast),
        s11_pire_db:rechPireS11(fast, f1, f2), courbe:fast.f.filter((_, u)=>u%10===0).map((v, u)=>[v/1e6, fast.s11_db[u*10]])}));
      l.push(Object.assign({}, commun, {phase:"complet", id:"c0"+(j+1)+"r", cotes:Object.assign({}, q, {La:q.La*x0/fc}), date:i+"b"+j, pas:null, vise:null, f0:plein.f0, s:rechJournalS(plein), s11_pire_db:rechPireS11(plein, f1, f2)}));
    }
  }
  return l;
}
console.log("3. Le modèle de la courbe");
{
  JOURNAL=journal(28, true); await apprCharger();
  let m=APPR.modeles.ifa.courbe;
  verifie("les couples essai rapide / simulation complète sont retrouvés (84 de 28 cartes)", m.n===84&&m.cartes===28, [m.n, m.cartes]);
  verifie("un écart qui suit l'épaisseur est appris : actif, et le pire S11 annoncé bien mieux que par l'essai rapide", m.actif&&m.erreur<0.6*m.base, [m.base, m.erreur]);
  {
    /* un finaliste non réaccordé : mêmes cotes, la simulation complète est celle de l'essai rapide — aucune correction */
    const q=JOURNAL.find(l=>l.phase==="rapide"), e=polExemples([q, Object.assign({}, q, {phase:"complet", id:q.id+"r"})], APPR.cartes, "ifa")[0];
    verifie("un finaliste non réaccordé se compare à la fréquence de son essai rapide : même courbe, correction nulle",
            e&&e.b.every(v=>proche(v, 0, 1e-9))&&proche(e.x1, q.f1/q.f0, 1e-12), e);
  }
  const c=JOURNAL.find(l=>l.phase==="complet"&&l.carte==="k3"), q=JOURNAL.find(l=>l.phase==="rapide"&&l.carte==="k3"&&c.id===l.id+"r");
  const resume={f0:q.f0, noeuds:polNoeuds(q.s, q.f0)}, prevu=polPrevoir(APPR.cartes.k3, Object.assign({}, c, {vise:null}), resume, c);
  verifie("polPrevoir annonce le S11 de la simulation complète à 1,5 dB près", proche(prevu, c.s11_pire_db, 1.5), [prevu, c.s11_pire_db]);
  verifie("il se tait : sans résonance, sans courbe complexe, ou interrupteur sansModele mis",
          polPrevoir(APPR.cartes.k3, c, Object.assign({sans_resonance:true}, resume), c)===null&&polPrevoir(APPR.cartes.k3, c, {f0:q.f0}, c)===null&&
          (APPR.sansModele=true, polPrevoir(APPR.cartes.k3, c, resume, c)===null)&&!(APPR.sansModele=false));
  verifie("apprEtat le dit", /courbe prédite ACTIF/.test(apprEtat()), apprEtat());
  /* LA DEMANDE DU CLIENT : jamais simulée, les modèles se taisent ; simulée assez, ils en tiennent compte */
  {
    const main=d=>({f1:c.f1, f2:c.f2, client:{usage:{ignore:false, ou:"main", dist:d}}}), cn=Object.assign({}, c, {vise:null});
    const dit=s=>polPrevoir(APPR.cartes.k3, cn, resume, s);
    verifie("produit tenu en main, jamais simulé : le modèle se tait ; question ignorée : il répond",
            dit(main(3))===null&&dit({f1:c.f1, f2:c.f2, client:{usage:{ignore:true, ou:"main", dist:3}}})!==null);
    const boite=Object.assign({}, APPR.cartes.k3, {pieces:[{corps:[{matiere:"abs"}]}]});
    verifie("boîtier jamais simulé : il se tait ; une pièce ignorée ne compte pas",
            polPrevoir(boite, cn, resume, c)===null&&polPrevoir(Object.assign({}, boite, {pieces:[{corps:[{matiere:"ignore"}]}]}), cn, resume, c)!==null);
    /* la main, sur une carte sur trois, tire la résonance de 4 % vers le bas */
    const garde=JOURNAL; JOURNAL=journal(36, true, 0.04); POL_CACHE.clear(); await apprCharger(); const mm=APPR.modeles.ifa;      // mêmes numéros que le journal d'avant
    verifie("la main simulée sur 12 cartes : son effet est appris, par le modèle de la fréquence et celui de la courbe",
            mm.vus.main.cartes===12&&mm.actif&&mm.courbe.actif&&proche(apprBiais(APPR.cartes.k1, cn, main(3))-apprBiais(APPR.cartes.k1, cn, c), -0.04, 0.01),
            [mm.vus.main, mm.base, mm.erreur, mm.courbe.base, mm.courbe.erreur, apprBiais(APPR.cartes.k1, cn, main(3)), apprBiais(APPR.cartes.k1, cn, c)]);
    verifie("… et le métal, lui, reste inconnu", apprBiais(APPR.cartes.k1, cn, {f1:c.f1, f2:c.f2, client:{usage:{ignore:false, ou:"metal", dist:3}}})===null);
    JOURNAL=JOURNAL.map(l=>Object.assign({}, l, {client:undefined})); APPR.memo={}; await apprCharger();
    verifie("la même main, non dite au journal, fausse les deux modèles : la réponse du client doit y être",
            APPR.modeles.ifa.erreur>4*mm.erreur&&APPR.modeles.ifa.courbe.erreur>2*mm.courbe.erreur, [APPR.modeles.ifa.erreur, mm.erreur, APPR.modeles.ifa.courbe.erreur, mm.courbe.erreur]);
    JOURNAL=garde; POL_CACHE.clear();
  }
  JOURNAL=journal(28, false); await apprCharger(); m=APPR.modeles.ifa.courbe;
  verifie("un écart au hasard ne s'apprend pas : inactif, et la raison est dite", !m.actif&&/pas 20 % de moins/.test(m.raison), [m.base, m.erreur, m.raison]);
  JOURNAL=journal(28, true).map(l=>l.type==="simulation"?Object.assign({}, l, {s:undefined, recherche:undefined, id:undefined}):l); await apprCharger();
  verifie("les anciennes lignes, sans phase, ne servent pas à ce modèle — et ne le cassent pas", APPR.modeles.ifa.courbe.manque&&APPR.modeles.ifa.courbe.n===0&&APPR.modeles.ifa.n===84);
  verifie("la fabrique continue tant qu'un seul des trois modèles manque de données",
          (JOURNAL.length>0)&&(APPR.modeles.mifa={actif:true, n:99, cartes:99, courbe:{n:99, cartes:99}, choix:{n:99, cartes:99}}, apprTypeSuivant({}, ["mifa", "ifa"])==="ifa"));
}
console.log("4. Le choix des essais");
{
  verifie("gain espéré : nul quand c'est sûr et moins bon, l'écart quand c'est sûr et meilleur", bayGain(-10, -5, 0)===0&&bayGain(-10, -14, 0)===4&&bayGain(-10, 0, 0.5)<1e-9);
  verifie("… et une forme inconnue vaut plus qu'une forme connue de même moyenne (0,399 × l'écart-type)", proche(bayGain(-10, -10, 3), 3*0.39894, 1e-4)&&bayGain(-10, -10, 3)>bayGain(-10, -10, 1));
  const f=axe(1.8e9, 3.2e9, 281), S=circuit(f, 2.7e9, 8, 60, 20), r=resultat(f, S), sp={f1:2.4e9, f2:2.4835e9}, k=r.f0/((sp.f1+sp.f2)/2);
  verifie("le potentiel d'un essai mal accordé est son pire S11 une fois glissé dans la bande", proche(rechPotentiel(r, sp), Math.max(-25, rechPireS11(r, sp.f1*k, sp.f2*k)), 1.5)&&rechPotentiel(r, sp)<rechPireS11(r, sp.f1, sp.f2)-3,
          [rechPotentiel(r, sp), rechPireS11(r, sp.f1, sp.f2)]);

  /* la vérité : le potentiel dépend de l'écart d'alimentation, le meilleur vers d = 4 mm ; chaque carte ajoute son niveau */
  const vrai=(d, niveau)=>-18+14*Math.min(1, Math.abs(Math.log(d/4)))+niveau;
  const faire=function(nCartes, loi){
    const l=[];
    for(let i=0; i<nCartes; i++){
      const c={L:entre(30, 80), W:entre(30, 80), pile:[{k:"cu", ep:0.035}, {k:"die", ep:1, er:4.3}, {k:"cu", ep:0.035}], zone:{x1:0, y1:30, x2:20, y2:40, h:0}, masse:null}, niveau=entre(-2, 2);
      l.push({type:"carte", id:"k"+i, carte:c});
      for(let j=0; j<5; j++){
        const d=entre(1.6, 9), y=loi?vrai(d, niveau)+entre(-0.5, 0.5):entre(-18, -4);
        l.push({type:"simulation", phase:"rapide", carte:"k"+i, motif:"ifa", f1:2.4e9, f2:2.4835e9, cotes:{La:entre(15, 20), ha:5, d:d, wb:1}, place:{pos:"debut"}, f0:2.4e9, s11_pire_db:y,
                courbe:axe(1800, 3200, 41).map(v=>[v, y])});
      }
    }
    return l;
  };
  JOURNAL=faire(24, true); await apprCharger();
  let m=APPR.modeles.ifa.choix;
  verifie("sur des cartes jamais vues, il sait quelle forme vaut mieux : actif", m.actif&&m.n===120&&m.erreur<0.5*m.base, [m.base, m.erreur]);
  const carte=APPR.cartes.k0, spec={f1:2.4e9, f2:2.4835e9}, cand=(id, d)=>({id:id, motif:"ifa", techno:"pcb", cotes:{La:17, ha:5, d:d, wb:1}, place:{pos:"debut"}, note:"essai "+id});
  const fait=(id, d)=>({cand:cand(id, d), rapide:{resume:{potentiel_db:vrai(d, 0)}}});
  global.rechVariantes=()=>[1.7, 2.5, 3.9, 6, 8.5].map(d=>cand(undefined, d));
  const etat=()=>({k:2, essais:[fait("c01", 2), fait("c02", 8), {cand:cand("c03", 8.2), rapide:null}]});
  let e=etat();
  verifie("après deux essais, il lance la variante la plus prometteuse (d = 3,9 mm, la vérité est à 4), sous le même numéro, et le dit",
          bayChoisir(e, carte, spec)&&e.essais[2].cand.cotes.d===3.9&&e.essais[2].cand.id==="c03"&&/optimisation bayésienne/.test(e.essais[2].cand.note), e.essais[2].cand);
  e=etat(); e.k=1;
  verifie("les deux premiers essais restent les jeux types", bayChoisir(e, carte, spec)===false);
  e=etat(); APPR.sansModele=true; const sans=bayChoisir(e, carte, spec); APPR.sansModele=false; APPR.fabrique={}; const fab=bayChoisir(e, carte, spec); APPR.fabrique=null;
  verifie("jamais dans la fabrique (elle cherche la variété), ni avec sansModele", sans===false&&fab===false&&e.essais[2].cand.cotes.d===8.2);
  JOURNAL=faire(24, false); await apprCharger(); m=APPR.modeles.ifa.choix; e=etat();
  verifie("quand rien n'est à apprendre : inactif, la liste écrite d'avance sert", !m.actif&&bayChoisir(e, carte, spec)===false, [m.base, m.erreur]);
}
console.log("\n"+ok+" ok, "+ko.length+" RATE");
if(ko.length){ console.log(ko.join("\n")); process.exit(1); }
})().catch(e=>{ console.log(e); process.exit(1); });
