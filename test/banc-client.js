/* Banc du mode client (js/46-client.js) : l'état des étapes et le verdict.
     node test/banc-client.js
   Sans navigateur : la mise en page se vérifie à l'œil, pas ici. */
const fs=require("fs"), path=require("path"), assert=require("assert");
global.window={addEventListener(){}};
global.document={body:{classList:{contains:()=>false}}};
global.V={modele:null};
global.RECH={zone:null, etat:null};
global.ANT={pieces:[]};
let erreurs=[], enCours=false, manques={total:0, aucunPlan:false};
global.ltManques=()=>manques;
global.rechSpecErreurs=()=>erreurs;
global.rechEnCours=()=>enCours;
// sans « use strict » et avec des `var` : l'évaluation indirecte rend alors tout global
(0, eval)(fs.readFileSync(path.join(__dirname, "..", "js", "46-client.js"), "utf8").replace('"use strict";', "").replace(/^const /gm, "var "));

let n=0; const ok=(a, b, nom)=>{ assert.deepStrictEqual(a, b, nom); n++; };

const E=(...l)=>l;
ok(cliEtats(), E("vide", "vide", "vide", "vide", "vide", "vide", "vide", "vide"), "rien");
ok(cliOuverte(1, cliEtats()), true, "la première étape est toujours ouverte");
ok(cliOuverte(2, cliEtats()), false, "sans carte, l'empilage reste fermé");
V.modele={}; manques={total:2, aucunPlan:false};
erreurs=["La zone d'antenne n'est pas dessinée.", "La bande n'est pas renseignée (f1 et f2, en MHz).", "Aucune technologie d'antenne n'est permise."];
ok(cliEtats().slice(0, 3), E("faite", "vide", "vide"), "carte ouverte, empilage incomplet");
manques={total:0, aucunPlan:false};
ok(cliEtats()[1], "vide", "complet mais pas vérifié");
CLI.empOk=true;
ok(cliEtats()[1], "faite", "vérifié");
ok(cliEtats()[2], "vide", "ni pièce ni « pas de boîtier »");
CLI.sansBoitier=true;
ok(cliEtats()[2], "faite", "carte nue");
CLI.sansBoitier=false; ANT.pieces=[{corps:[{matiere:"ignore"}]}];
ok(cliEtats()[2], "vide", "une pièce toute ignorée");
ANT.pieces[0].corps.push({matiere:"abs"});
ok(cliEtats()[2], "faite", "une pièce simulée");
ok(cliEtats().slice(3), E("vide", "vide", "vide", "vide", "vide"), "zone, bande, technos en erreur");
RECH.zone={x1:0, y1:0, x2:1, y2:1, h:0}; erreurs=erreurs.slice(1);
ok(cliEtats().slice(3, 6), E("faite", "vide", "vide"), "zone faite, la hauteur est facultative");
ok(cliFaire()[3][2], ["Hauteur donnée, pour une antenne en volume", false, true], "la hauteur, facultative");
erreurs=["Aucune technologie d'antenne n'est permise."];
ok(cliEtats().slice(4, 6), E("faite", "vide"), "bande faite, technos en erreur");
erreurs=["Le nombre d'essais doit être un entier, 1 au moins."];
ok(cliEtats().slice(5, 7), E("faite", "vide"), "exigences faites, effort en erreur");
erreurs=[]; enCours=true; RECH.etat={phase:"rapide"};
ok(cliEtats().slice(6), E("cours", "vide"), "recherche en cours");
ok(cliOuverte(8, cliEtats()), false, "le résultat attend la fin");
enCours=false; RECH.etat={phase:"fini"}; CLI.empOk=false;
ok(cliEtats().slice(6), E("faite", "faite"), "recherche finie");
ok(cliOuverte(8, cliEtats()), true, "une recherche finie ouvre tout, même un empilage non revu");
V.modele=null;
ok(cliEtats()[3], "vide", "une zone sans carte ne compte pas");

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
global.rechEsc=x=>String(x); global.RR_REELLE_LIMITE="LIMITE";
CLI.etape=8; RECH.etat={phase:"fini", meilleur:0, finalistes:[{cand:{id:"ifa"}, complet:complet}], reelle:{conforme:true, ecarts:[]}};
ok(/Jugée sur la carte réelle<.*LIMITE/.test(cliCorps(cliEtats(), cliFaire())), true, "étape 8 : ce qui n'est pas simulé est dit");
RECH.etat.reelle=null;
ok(/LIMITE/.test(cliCorps(cliEtats(), cliFaire())), false, "étape 8 : rien à dire sur la carte équivalente");
v=cliVerdict({phase:"fini", meilleur:0, finalistes:[{cand:{id:"ifa"}, complet:complet}], reelle:{erreur:"solveur", ecarts:[]}});
ok(v.reelle, false, "une vérification en erreur ne juge pas");
ok([v.compacte, cliVerdict({phase:"fini", meilleur:0, finalistes:[{cand:{id:"m", cotes:{cc:4.6, wb:0.5}}, complet:complet}]}).compacte], [0, 0.5], "méandres serrés d'une petite zone : signalés, avec leur largeur de piste");
// Chaque message de rechSpecErreurs tombe dans un seul bac d'étape : un message
// reformulé qui n'y tomberait plus ferait cocher une étape à tort.
const src=fs.readFileSync(path.join(__dirname, "..", "js", "40-cahier.js"), "utf8");
const corps=src.slice(src.indexOf("function rechSpecErreurs"), src.indexOf("\n}\n", src.indexOf("function rechSpecErreurs")));
const msgs=[...corps.matchAll(/out\.push\(\s*"([^"]+)"/g)].map(m=>m[1]).filter(m=>!/^Aucune carte/.test(m));
assert(msgs.length>=15, "messages trouvés : "+msgs.length);
for(const m of msgs){
  const bacs=Object.keys(CLI_RE).filter(k=>CLI_RE[k].test(m));
  ok(bacs.length, 1, "« "+m+" » → "+bacs.join(","));
}
console.log(n+" vérifications, 0 échec");
