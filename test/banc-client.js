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

const s42=fs.readFileSync(path.join(__dirname, "..", "js", "42-recherche.js"), "utf8");
for(const f of ["rechPareil", "rechAutreCarte", "rechMonter", "rechReseauDit"]){ const i=s42.indexOf("function "+f+"("); (0, eval)(s42.slice(i, s42.indexOf("\n}", i)+2)); }

const s43=fs.readFileSync(path.join(__dirname, "..", "js", "43-rapport-recherche.js"), "utf8");
for(const [s, l] of [[s42, ["rechFragile", "rechHesite", "rechPireS11", "rechBudget"]], [s43, ["rrNb", "rrNbc", "rechNiveau", "rechSolutions"]]])
  for(const f of l){ const i=s.indexOf("function "+f+"("), un=s.slice(i, s.indexOf("\n", i)); (0, eval)(/\}$/.test(un)?un:s.slice(i, s.indexOf("\n}", i)+2)); }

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
/* Un résultat ne vaut que pour sa demande : bande, zone, exigences et carte ; pas l'effort, ni l'ordre des clés. */
global.rechDemande=e=>JSON.parse(e.signature); global.rechCarteCapturer=()=>carte; global.rechEmpreinte=x=>x; global.CON={actif:false}; global.RECH_NET_ANTENNE="ANT";
let carte="A";
const zone0=RECH.zone; RECH.zone={x1:0, y1:0, x2:1, y2:1, h:0}; RECH.spec={f1:1, f2:2, essais:6, technos:["pcb"]};
RECH.etat={phase:"fini", carte_id:"A", signature:JSON.stringify([RECH.zone, {technos:["pcb"], essais:6, f2:2, f1:1, boitier:null}])};
CLI.empOk=true; cliCarteVue();
ok(cliEtats().slice(6), E("faite", "faite"), "même demande");
RECH.spec.essais=20; RECH.spec.protocole="libre";
ok(cliPerime(), false, "ni l'effort ni le nom du protocole ne périment");
RECH.spec.f2=3;
ok([cliEtats().slice(6), cliOuverte(8, cliEtats())], [E("perime", "perime"), true], "autre bande : périmé, mais lisible");
RECH.spec.f2=2; RECH.spec.technos=["pcb", "fil"]; ok(cliPerime(), true, "autre techno"); RECH.spec.technos=["pcb"];
RECH.zone.pts=[[0, 0]]; ok(cliPerime(), true, "autre contour de zone"); delete RECH.zone.pts;
carte="B"; cliCarteVue(); ok(cliPerime(), true, "autre carte");
CON.actif=true; carte="A"; cliCarteVue(); ok(cliPerime(), true, "un essai à l'écran ne juge pas la carte");
CON.actif=false; cliCarteVue(); ok(cliPerime(), false, "la carte d'avant revient");
RECH.zone=zone0;
V.modele=null;
ok(cliEtats()[3], "vide", "une zone sans carte ne compte pas");

const ecart=(voulu, obtenu, ok_, marge)=>({critere:"c", voulu:voulu, obtenu:obtenu, ok:ok_, marge_db:marge});
const complet={conforme:false, ecarts:[ecart(-10, -14, true, 4), ecart(-10, -9.4, false, -0.6), ecart(-3, -5.3, false, -2.3),
                                       ecart(-3, null, null, null), ecart(null, 7.5, null, null)]};
global.rechTailleEnCause=()=>null; global.rechSpecDe=()=>({s11_db:-10, f1:1, f2:2});
global.RECH_BUTS=[{id:"possible", nom:"Possible ?"}, {id:"proto", nom:"Prototype"}]; RECH.but="";
ok(cliVerdict(null), null, "pas d'état");
ok(cliVerdict({phase:"complet"}), null, "pas fini");
ok(cliVerdict({phase:"fini", meilleur:-1, finalistes:[]}).nom, null, "aucun retenu");
global.rechNb=x=>String(x).replace(".", ","); global.rechRaccordDit=c=>c.motif==="fente"?{ko:true, titre:"Raccord non simulé.", texte:"T"}:null;
let v=cliVerdict({phase:"fini", meilleur:0, finalistes:[{cand:{id:"ifa", nom:"IFA"}, complet:complet}]});
ok(v.lignes.map(l=>l.feu), ["vert", "orange", "rouge", "rouge", "gris"], "les feux");
ok([v.nom, v.conforme, v.reelle], ["IFA", false, false], "jugé sur la carte équivalente");
v=cliVerdict({phase:"fini", meilleur:0, finalistes:[{cand:{id:"ifa"}, complet:complet}],
              reelle:{conforme:true, ecarts:[ecart(-10, -12, true, 2)]}});
ok([v.nom, v.conforme, v.reelle, v.lignes.length], ["ifa", true, true, 1], "la carte réelle l'emporte");
global.rechEsc=x=>String(x); global.RR_REELLE_LIMITE="LIMITE";
CLI.etape=8; RECH.etat={phase:"fini", meilleur:0, finalistes:[{cand:{id:"ifa"}, complet:complet}], reelle:{conforme:true, ecarts:[]}};
ok(/Jugée sur la carte réelle, sans contrôle en calcul fin<.*LIMITE/.test(cliCorps(cliEtats(), cliFaire())), true, "étape 8 : ce qui n'est pas simulé est dit");
ok(/À monter|Raccord/.test(cliCorps(cliEtats(), cliFaire())), false, "étape 8 : sans emplacement ni raccord, rien de plus");
RECH.etat.reelle.resume={fins:2};
ok(/Jugée sur la carte réelle, au pire de 3 finesses de calcul</.test(cliCorps(cliEtats(), cliFaire())), true, "étape 8 : le calcul fin est dit");
RECH.etat.reelle.resume={reseau:{elements:[{ref:"R1", type:"L", valeur:2.7, unite:"nH"}], vides:["C2"]}}; RECH.etat.finalistes[0].cand.motif="fente";
ok(/À monter sur la carte :<\/b> R1 = 2,7 nH, C2 : ne rien monter\..*⚠ Raccord non simulé/.test(cliCorps(cliEtats(), cliFaire())), true, "étape 8 : les valeurs par composant, le raccord qui manque");
delete RECH.etat.finalistes[0].cand.motif;
RECH.etat.reelle=null;
ok(/LIMITE/.test(cliCorps(cliEtats(), cliFaire())), false, "étape 8 : rien à dire sur la carte équivalente");
v=cliVerdict({phase:"fini", meilleur:0, finalistes:[{cand:{id:"ifa"}, complet:complet}], reelle:{erreur:"solveur", ecarts:[]}});
ok(v.reelle, false, "une vérification en erreur ne juge pas");
global.rechPetiteDit=q=>"PETITE "+q.correction_f;
RECH.etat={phase:"fini", meilleur:0, finalistes:[{cand:{id:"ifa"}, complet:Object.assign({}, complet, {resume:{correction_f:1.04}})}]};
ok(/Très petite carte.*PETITE 1\.04/.test(cliCorps(cliEtats(), cliFaire())), true, "étape 8 : la correction des très petites cartes est dite");
RECH.etat.finalistes[0].complet=complet;
ok(/Très petite carte/.test(cliCorps(cliEtats(), cliFaire())), false, "étape 8 : rien pour une carte plus grande");
ok([v.compacte, cliVerdict({phase:"fini", meilleur:0, finalistes:[{cand:{id:"m", cotes:{cc:4.6, wb:0.5}}, complet:complet}]}).compacte], [0, 0.5], "méandres serrés d'une petite zone : signalés, avec leur largeur de piste");
global.rechTailleEnCause=(f, s, c)=>c?{titre:"Carte trop petite", texte:"TAILLE "+c.L}:null; global.rechSpecDe=()=>({s11_db:-10});
RECH.carte={L:60};
ok(/Antenne retenue.*⚠ Carte trop petite<.*TAILLE 60/.test(cliCorps(cliEtats(), cliFaire())), true, "étape 8 : une carte trop petite est dite, juste sous le verdict");
delete RECH.carte;
ok(/trop petite/.test(cliCorps(cliEtats(), cliFaire())), false, "étape 8 : rien quand la taille n'est pas en cause");
CLI.etape=5; global.rechCarteCapturer=()=>({L:60}); global.rechTropPetite=(s, c)=>({titre:"Carte trop petite", texte:"AVANT "+c.L});
ok(/AVANT 60/.test(cliCorps(cliEtats(), cliFaire())), true, "étape 5 : dite dès la bande choisie");
global.rechCarteCapturer=()=>{ throw new Error("pas de zone"); };
ok(/AVANT/.test(cliCorps(cliEtats(), cliFaire())), false, "étape 5 : sans zone valable, rien");
CLI.etape=8;
/* Les trois verdicts, le but, la recherche plus longue. */
{ const fiche={conforme:true, resume:{tolerance:{pct:2, s11_pire_db:-8.5}}, ecarts:[ecart(-10, -11.6, true, 1.6)]}, page=()=>cliCorps(cliEtats(), cliFaire());
  RECH.etat={phase:"fini", meilleur:0, finalistes:[{cand:{id:"ifa"}, complet:fiche}], reelle:fiche};
  ok(/cliVerdict att.*⚠ Fragile.*Chercher plus longtemps/.test(page())&&!/✔ Conforme/.test(page()), true, "étape 8 : une antenne fragile n'est plus « Conforme », et on peut chercher plus longtemps");
  fiche.resume.tolerance.s11_pire_db=-11; RECH.but="proto";
  ok(/cliVerdict ok.*✔ Conforme en simulation.*✔ Prototype<\/b> \(votre but\)/.test(page())&&!/plus longtemps/.test(page()), true, "étape 8 : conforme en simulation, prête pour le prototype voulu");
  CLI.etape=1; global.rechCarteBoite=()=>null; ok(/data-but="proto" aria-pressed="true"/.test(page()), true, "étape 1 : le but, facultatif");
  global.RECH_EFFORT_ESSAIS=100; global.RECH_BUDGET_S=900; global.rechEffortSaisi=()=>{}; global.rechSpecDe=()=>({essais:12, finalistes:3, budget_s:600});
  RECH.spec={}; cliPlusLongue(); cliPlusLongue();
  ok([RECH.spec.essais, RECH.spec.finalistes, RECH.spec.budget_s, CLI.etape], [24, 6, 1200, 7], "chercher plus longtemps : le double, une seule fois, et c'est le client qui lance");
  RECH.but=""; CLI.etape=8;
}
// Chaque message de rechSpecErreurs tombe dans un seul bac d'étape : un message
// reformulé qui n'y tomberait plus ferait cocher une étape à tort.
const src=fs.readFileSync(path.join(__dirname, "..", "js", "40-cahier.js"), "utf8");
const corps=src.slice(src.indexOf("function rechSpecErreurs"), src.indexOf("\n}\n", src.indexOf("function rechSpecErreurs")));
const msgs=[...corps.matchAll(/out\.push\(\s*"([^"]+)"/g)].map(m=>m[1]).filter(m=>!/^Aucune carte/.test(m));
assert(msgs.length>=17, "messages trouvés : "+msgs.length);
for(const m of msgs){
  const bacs=Object.keys(CLI_RE).filter(k=>CLI_RE[k].test(m));
  ok(bacs.length, 1, "« "+m+" » → "+bacs.join(","));
}
console.log(n+" vérifications, 0 échec");
