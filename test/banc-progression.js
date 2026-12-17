/* Banc de la progression à deux niveaux (js/49-progression.js).
     node test/banc-progression.js */
const fs=require("fs"), path=require("path"), assert=require("assert");
global.ANT={tache:null};
global.antDuree=s=>Math.round(s)+" s"; global.aEnt=v=>String(v); global.aNb=(v, d)=>v.toFixed(d); global.aEsc=s=>String(s);
(0, eval)(fs.readFileSync(path.join(__dirname, "..", "js", "49-progression.js"), "utf8").replace('"use strict";', "").replace(/^(const|let) /gm, "var "));
let n=0; const ok=(a, b, nom)=>{ assert.deepStrictEqual(a, b, nom); n++; };
const pres=(a, b, nom)=>{ assert.ok(Math.abs(a-b)<1e-6, nom+" : "+a+" au lieu de "+b); n++; };

// 1. rien ne tourne
ok(progEtat(0), {un:{pct:0, reste_s:null, encours:false, flou:false}, tout:null, activite:""}, "au repos");
ok(progHtml(true), "", "au repos, aucun bloc");

// 2. une simulation seule : le solveur démarre, puis mesure
ANT.tache={id:"a", etat:"calcule", avancement:{pas:0, pourcent:0}, lignes:[]};
let p=progEtat(100);
ok([p.un.flou, p.tout, /openEMS démarre/.test(p.activite)], [true, null, true], "à 0 % on dit que le solveur démarre, la barre est animée");
ok(/Aucune nouvelle ligne/.test(progEtat(100+200).activite), true, "un long silence se dit");
{ const garde=[ANT.modele, ANT.tache.duree];
  ANT.modele={estimation:{duree_s:60}}; ANT.tache.duree=15;
  const q=progEtat(100+200);
  ok([q.un.pct, q.un.flou, q.un.estime, q.un.reste_s], [25, false, true, 45], "rien de mesuré mais un devis : la barre avance au temps écoulé");
  ANT.tache.duree=600;
  ok(progEtat(100+200).un.pct, 90, "… plafonnée à 90 % quand le devis est dépassé");
  ANT.modele=garde[0]; ANT.tache.duree=garde[1]; }
ANT.tache.avancement={pas:500, pourcent:0.2, vitesse:12};
ok(/l'impulsion entre encore/.test(progEtat(301).activite), true, "des pas sans estimation : l'impulsion entre");
ok(/Aucune nouvelle/.test(progEtat(301).activite), false, "une nouvelle ligne efface le silence");
ANT.tache.avancement={pas:5000, pourcent:40, restant_s:120};
p=progEtat(400);
ok([p.un.pct, p.un.reste_s, p.un.flou, p.activite], [40, 120, false, ""], "une fois mesurée : le pourcentage et le reste");
ok(/Simulation<\/span><b>40 %/.test(progHtml(true)), true, "le bloc d'une simulation seule");

// 3. un balayage de 4 points, au 2e point à 50 %
ANT.tache={id:"b", etat:"calcule", duree:60, avancement:{pas:10, pourcent:50, restant_s:60},
           balayage:{nom:"Longueur", courant:2, total:4, unite:"mm", points:[{etiquette:"10"}, {etiquette:"11"}]}};
p=progEtat(1000);
ok([p.tout.k, p.tout.n, p.tout.libelle], [1, 4, "11 mm"], "la file du balayage");
pres(p.tout.pct, 37.5, "un point fait et demi sur quatre");
pres(p.tout.reste_s, 60+2*120, "sans mesure : le reste du point, plus les points à venir");
ANT.tache.balayage.courant=3; ANT.tache.avancement.pourcent=0;
p=progEtat(1100);                                   // 100 s plus tard, de 37,5 % à 50 %
pres(p.tout.reste_s, Math.max(100*0.5/0.125, 60), "avec mesure : le temps passé rapporté à la part faite");

// 4. une recherche chiffrée : 4 essais de 10 s, 2 complets de 100 s, 1 vérification
global.RECH_C={enCours:true};
global.RECH={etat:{phase:"rapide", k:2, essais:[1, 2, 3, 4], finalistes:null,
                   plan:{essais:4, finalistes:2, rapide_s:40, complet_s:200, reelle_s:100}}};
ANT.tache={id:"c", etat:"calcule", avancement:{pas:10, pourcent:50, restant_s:5}};
p=progEtat(5000);
ok([p.tout.n, p.tout.k, p.tout.libelle], [7, 2, "essai rapide 3 / 4"], "la file de la recherche");
pres(p.tout.pct, 100*25/340, "les essais rapides pèsent peu devant les simulations complètes");
pres(p.tout.reste_s, 315, "avant toute mesure : le devis");
RECH.etat.phase="complet"; RECH.etat.k=1; RECH.etat.finalistes=[1, 2];
ok(progEtat(5001).tout.libelle, "simulation complète 2 / 2", "la phase complète");
RECH.etat.phase="reelle";
ok(progEtat(5002).tout.k, 6, "la vérification est la dernière étape");
ANT.tache={id:"c", etat:"fini", avancement:{pourcent:100}};
p=progEtat(5003);
ok([p.un.encours, !!p.tout], [false, true], "entre deux simulations, l'ensemble reste affiché");
ok(/Ensemble/.test(progHtml(false)), true, "le bloc d'ensemble");
RECH_C.enCours=false;
ok(progEtat(5004).tout, null, "la recherche finie, plus de file");
console.log(n+" vérifications, 0 échec");
