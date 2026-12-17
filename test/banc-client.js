/* Banc du mode client (js/46-client.js) : l'état des étapes et le verdict.
     node test/banc-client.js
   Sans navigateur : la mise en page se vérifie à l'œil, pas ici. */
const fs=require("fs"), path=require("path"), assert=require("assert");
global.window={addEventListener(){}};
global.document={body:{classList:{contains:()=>false}}};
global.V={modele:null};
global.RECH={zone:null, etat:null};
let erreurs=[], enCours=false;
global.rechSpecErreurs=()=>erreurs;
global.rechEnCours=()=>enCours;
// sans « use strict » et avec des `var` : l'évaluation indirecte rend alors tout global
(0, eval)(fs.readFileSync(path.join(__dirname, "..", "js", "46-client.js"), "utf8").replace('"use strict";', "").replace(/^const /gm, "var "));

let n=0; const ok=(a, b, nom)=>{ assert.deepStrictEqual(a, b, nom); n++; };

ok(cliEtats(), ["vide", "vide", "vide", "vide", "vide"], "rien");
V.modele={}; RECH.zone={x1:0, y1:0, x2:1, y2:1, h:0}; erreurs=["bande vide"];
ok(cliEtats(), ["faite", "faite", "vide", "vide", "vide"], "carte et zone, besoin en erreur");
erreurs=[]; enCours=true; RECH.etat={phase:"rapide"};
ok(cliEtats(), ["faite", "faite", "faite", "cours", "vide"], "recherche en cours");
V.modele=null;
ok(cliEtats()[1], "vide", "une zone sans carte ne compte pas");

const ecart=(voulu, obtenu, ok_, marge)=>({critere:"c", voulu:voulu, obtenu:obtenu, ok:ok_, marge_db:marge});
const complet={conforme:false, ecarts:[ecart(-10, -14, true, 4), ecart(-10, -9.4, false, -0.6), ecart(-3, -5.3, false, -2.3),
                                       ecart(-3, null, null, null), ecart(null, 7.5, null, null)]};
ok(cliVerdict(null), null, "pas d'état");
ok(cliVerdict({phase:"complet"}), null, "pas fini");
ok(cliVerdict({phase:"fini", meilleur:-1, finalistes:[]}).nom, null, "aucun retenu");
let v=cliVerdict({phase:"fini", meilleur:0, finalistes:[{cand:{id:"ifa", nom:"IFA"}, complet:complet}]});
ok(v.lignes.map(l=>l.feu), ["vert", "orange", "rouge", "rouge", "gris"], "les feux");
ok([v.nom, v.conforme, v.reelle], ["IFA", false, false], "jugé sur la carte équivalente");
v=cliVerdict({phase:"fini", meilleur:0, finalistes:[{cand:{id:"ifa"}, complet:complet}],
              reelle:{conforme:true, ecarts:[ecart(-10, -12, true, 2)]}});
ok([v.nom, v.conforme, v.reelle, v.lignes.length], ["ifa", true, true, 1], "la carte réelle l'emporte");
v=cliVerdict({phase:"fini", meilleur:0, finalistes:[{cand:{id:"ifa"}, complet:complet}], reelle:{erreur:"solveur", ecarts:[]}});
ok(v.reelle, false, "une vérification en erreur ne juge pas");
console.log(n+" vérifications, 0 échec");
