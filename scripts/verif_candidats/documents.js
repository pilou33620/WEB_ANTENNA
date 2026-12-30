/* Écrit dans ce dossier ce que la recherche propose EN PREMIER, avec les formules du jour, sur des cartes de contrôle.
     node scripts/verif_candidats/documents.js http://127.0.0.1:8733      (demande Playwright)
   Lancé tout seul par « python3 scripts/verif_gabarits.py --candidats », qui simule ensuite ces documents.
   Le nom dit le motif puis la fréquence visée (MHz) : c'est ce que lit verif_gabarits.py. */
const fs=require("fs"), path=require("path"), {chromium}=require("playwright");
/* nom, largeur et profondeur de carte, zone [x1, y1, x2, y2] (y compté vers le bord), le reste : ep (1,6 mm), h, i (rang du candidat), coude */
const CAS=[
  ["ifa-2450-coin", 60, 50, [0, 41.6, 34, 50]],
  ["ifa-5500-coin", 50, 40, [0, 35, 18, 40]],
  ["ifa-2450-mince", 60, 50, [0, 40, 60, 50], {ep:0.8}],
  ["ifa-868-coin", 120, 80, [0, 59, 84, 80]],
  ["mifa-2450-coin", 60, 50, [35.5, 41.6, 60, 50]],
  ["mifa-2450-petite", 20, 25, [0, 16, 20, 25]],
  ["mifa-5500-coin", 60, 45, [46, 39, 60, 45]],
  ["mifa-868-coin", 80, 60, [30, 45, 80, 60]],
  ["monopole-2450", 60, 70, [0, 42, 60, 70]],
  ["monopole-5500", 40, 45, [0, 32, 40, 45]],
  ["fente-2450-droite", 60, 40, [0, 12, 60, 40], {coude:0}],
  ["fente-2450-mince", 60, 40, [0, 12, 60, 40], {coude:0, ep:0.8}],
  ["fente-2450-coudee", 60, 50, [15, 38, 45, 50], {coude:1}],
  ["fpc-2450-droit", 60, 50, [20, 40, 60, 50], {h:6}],
  ["fpc-2450-replie", 60, 50, [20, 40, 60, 50], {h:6, i:1}],
  ["fpc-868-replie", 100, 80, [20, 60, 100, 80], {h:8, i:1}]
];
(async()=>{
  const b=await chromium.launch(), p=await b.newPage();
  await p.goto((process.argv[2]||"http://127.0.0.1:8733")+"/?mode=expert"); await p.waitForTimeout(1200);
  let rates=0;
  for(const [nom, L, W, z, o={}] of CAS){
    const [motif, mhz]=nom.split("-");
    const r=await p.evaluate(async ({nom, L, W, z, o, motif, f})=>{ try{
      await charger(new File([apprCarteXml(nom, L, W, o.ep||1.6, 4.3, [[0, 0], [L, 0], [L, W], [0, W]], [])], nom+".xml", {type:"text/xml"}));
      RECH.zone={x1:z[0], y1:z[1], x2:z[2], y2:z[3], h:o.h||0, ligne:null};
      const c=rechCarteCapturer(), techno=RECH_MOTIFS[motif]?motif:"pcb";
      const s=Object.assign(JSON.parse(JSON.stringify(RECH.spec)), {f1:f*0.983, f2:f*1.017, technos:[motif==="fpc"?"fpc":techno], motifs:[motif==="fpc"?"fpc-ruban":motif], essais:99});
      const l=rechCandidats(c, s), x=o.coude==null?l[o.i||0]:l.find(y=>y.cotes.coude===o.coude);
      if(!x)return {err:l.raison||"pas de candidat"};
      rechPoser(c, x, s);
      const d=antDocument();
      d.nf2ff={actif:false}; Object.assign(d.bande, {f1:0.6*f, f2:1.5*f, fcible:f});
      return {doc:d, note:x.note};
    }catch(e){ return {err:e.message}; } }, {nom, L, W, z, o, motif, f:mhz*1e6});
    if(r.err){ console.error(nom+" : "+r.err); rates++; continue; }
    fs.writeFileSync(path.join(__dirname, nom+".json"), JSON.stringify(r.doc)+"\n");
    console.log(nom+" : "+r.note);
  }
  await b.close(); process.exit(rates?1:0);
})().catch(e=>{ console.error(e.message); process.exit(1); });
