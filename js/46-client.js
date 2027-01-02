"use strict";
/* =============================================================================
   Antenne openEMS — 46-client.js
   LE MODE CLIENT : la recherche d'antenne (40 … 45) menée en huit étapes, dans
   une page allégée. Même page, même état : `?mode=client` dans l'adresse, et
   `body.client` que css/client.css lit pour cacher les outils experts.

     1 La carte      le fichier IPC-2581 (ou la carte d'exemple)
     2 L'empilage    épaisseurs, εr, tan δ — complétés et vérifiés
     3 Le boîtier    les pièces une à une, une matière chacune, ou « pas de boîtier »
     4 La zone       où l'antenne peut aller
     5 La bande      protocole ou f1 … f2
     6 Les exigences S11, efficacité, directivité, gain, technologies
     7 Le lancement  effort, lancement, suivi
     8 Le résultat   verdict par critère, rapport, 3D, courbes

   Chaque étape a sa liste « à faire », cochée d'après l'état ; « Suivant » ne
   s'allume que quand elle est faite. RIEN N'EST REFAIT ICI : les étapes 4 à 7
   montrent le panneau #recherche de 40-cahier.js bloc par bloc, l'étape 2 ouvre
   l'assistant sur « empilage », l'étape 3 se sert de 33-pieces.js, la 8 lit
   RECH.etat. On passe d'un mode à l'autre sans rien perdre.

   Les panneaux : le mode client a sa disposition à lui, tenue en mémoire
   (wsSave ne l'écrit pas) ; celle de l'expert est rendue telle quelle au retour.
   ============================================================================= */
const CLI={etape:1, sous:null, courbes:false, fini:false, ws:null, haut:"", bas:"", empOk:false, sansBoitier:false, dit:"", autre:false};
const CLI_ETAPES=["La carte", "L'empilage", "Le boîtier", "La zone", "La bande", "Les exigences", "Le lancement", "Le résultat"];
const CLI_COURT=["Carte", "Empilage", "Boîtier", "Zone", "Bande", "Exigences", "Lancement", "Résultat"];
const CLI_DEMO="test/patch-2450.xml";

/* Les messages de rechSpecErreurs, rangés par étape d'après leurs mots.
   shortcut: rangement au texte des messages de 40-cahier.js ; à remplacer par un code par erreur si ces textes bougent souvent */
const CLI_RE={zone:/zone/i, bande:/bande/i, lim:/S11|efficacit|directivit|gain/i, tech:/technologie|CMS|piste/i,
              effort:/essais|finalistes|temps maxi/i};
const CLI_RE_ETAPE={4:[CLI_RE.zone], 5:[CLI_RE.bande], 6:[CLI_RE.lim, CLI_RE.tech], 7:[CLI_RE.effort]};

function cliActif(){ return document.body.classList.contains("client"); }

/* UNE RECHERCHE FINIE NE VAUT QUE POUR SA DEMANDE. Changer la bande, la zone, une exigence ou la carte laissait
   « ✔ Conforme » à l'écran. L'effort (essais, finalistes, temps) n'y compte pas, il se
   recalcule seul à l'étape 7 ; ni le nom du protocole, la bande est dans f1 et f2. */
function cliPerime(){
  const e=RECH.etat, d=e&&e.phase==="fini"&&e.signature?rechDemande(e):null;
  if(!d)return false;
  const s=Object.assign({}, d[1], {essais:RECH.spec.essais, finalistes:RECH.spec.finalistes, budget_s:RECH.spec.budget_s, protocole:RECH.spec.protocole});
  return CLI.autre||!rechPareil(d[0], RECH.zone)||!rechPareil(RECH.zone, d[0])||!rechPareil(s, RECH.spec);
}
/* La carte du client (empilage, boîtier) est-elle encore celle de la recherche finie ? Relu à chaque geste, et
   seulement quand c'est elle qui est à l'écran, pas l'un de nos essais. */
function cliCarteVue(){
  const e=RECH.etat, autre=e&&e.phase==="fini"?rechAutreCarte(e.carte_id):null;
  if(autre!=null)CLI.autre=autre;
}
/* Un autre fichier est ouvert (06-ouverture.js) : ce qui avait été coché l'était pour la carte d'avant. */
function cliNouvelleCarte(){ CLI.empOk=false; CLI.sansBoitier=false; cliCarteVue(); cliRendre(); }

/* La liste « à faire » de chaque étape : [libellé, fait, facultatif]. */
function cliFaire(){
  const carte=!!(typeof V!=="undefined"&&V&&V.modele), err=carte?rechSpecErreurs():[];
  const sans=re=>carte&&!err.some(m=>re.test(m));
  const e=RECH.etat, fini=!!(e&&e.phase==="fini")&&!cliPerime(), cours=rechEnCours();
  const man=carte?ltManques():null, z=RECH.zone, pieces=ANT.pieces||[];
  const contour=carte&&V.modele.contour&&V.modele.contour.o;
  return [
    [["Fichier de la carte ouvert", carte],
     ["Contour de la carte lu (sinon : le rectangle de son cuivre)", !!(contour&&contour.length>=6), true]],
    [["Épaisseurs, permittivités et pertes toutes renseignées", !!man&&!man.total&&!man.aucunPlan],
     ["Valeurs vérifiées sur la fiche du fabricant de circuits", carte&&CLI.empOk]],
    [["Au moins une pièce, ou « pas de boîtier » coché", carte&&(pieces.length>0||CLI.sansBoitier)],
     ["Chaque pièce a une matière simulée (pas « ignorée »)", pieces.every(p=>p.corps.some(c=>c.matiere!=="ignore"))]],
    [["Zone dessinée sur la carte", carte&&!!z],
     ["Elle tient dans la carte et touche un bord, avec de la masse en face", !!z&&sans(CLI_RE.zone)],
     ["Hauteur donnée, pour une antenne en volume", !!z&&z.h>0, true],
     ["Zone de la ligne d'excitation dessinée, si le routage l'impose", !!z&&!!z.ligne, true]],
    [["Bande donnée : f1 < f2, en MHz", sans(CLI_RE.bande)]],
    [["Limites valides : S11, efficacité, directivité, gain", sans(CLI_RE.lim)],
     ["Au moins une technologie permise, avec ses cotes", sans(CLI_RE.tech)]],
    [["Effort réglé : essais, finalistes, temps maxi", sans(CLI_RE.effort)],
     ["Recherche lancée", cours||fini], ["Recherche finie", fini]],
    [["Résultat disponible", fini]]
  ];
}

/* L'état des huit étapes : "faite", "cours", "vide", ou "perime" (un résultat, mais d'une autre demande). */
function cliEtats(){
  const cours=rechEnCours(), perime=cliPerime();
  return cliFaire().map((l, i)=>i===6&&cours?"cours":i>5&&perime?"perime":l.every(x=>x[1]||x[2])?"faite":"vide");
}

/* Une étape s'ouvre quand celles d'avant sont faites ; une recherche finie ouvre tout. */
function cliOuverte(n, et){ return et[7]!=="vide"||et.slice(0, n-1).every(s=>s==="faite"); }

/* Le verdict d'une recherche finie : le retenu, jugé sur la carte réelle quand
   elle a été simulée, sinon sur la carte équivalente. null tant que rien n'est fini.
   Feu : vert tenu, orange manqué de moins de 1 dB, rouge manqué ou non mesuré,
   gris sans limite demandée. */
function cliVerdict(e){
  if(!e||e.phase!=="fini")return null;
  const m=e.finalistes[e.meilleur];
  if(!m||!m.complet)return {nom:null, conforme:false, reelle:false, lignes:[]};
  const v=e.reelle&&!e.reelle.erreur&&e.reelle.ecarts?e.reelle:null, f=v||m.complet, taille=rechTailleEnCause(f, rechSpecDe(e), RECH.carte);
  return {nom:m.cand.nom||m.cand.id, techno:m.cand.techno||"", conforme:!!f.conforme, reelle:!!v, fins:(v&&v.resume&&v.resume.fins)||0,
          alerte:(f.resume&&f.resume.alerte)||"", monter:v?rechMonter(e):"", raccord:rechRaccordDit(m.cand),
          taille:taille, niveau:rechNiveau(f, !!v, rechSpecDe(e), e, m.cand, taille),
          petite:f.resume&&f.resume.correction_f?rechPetiteDit(f.resume):"",
          compacte:m.cand.cotes&&m.cand.cotes.cc>0&&m.cand.cotes.wb<=0.5?m.cand.cotes.wb:0,      // méandres serrés d'une petite zone (41-candidats.js)
          lignes:(f.ecarts||[]).map(x=>({critere:x.critere, voulu:x.voulu, obtenu:x.obtenu,
            feu:x.voulu==null?"gris":x.ok?"vert":x.obtenu!=null&&x.marge_db>=-1?"orange":"rouge"}))};
}

const cliNb=v=>v==null?"–":(+v).toFixed(1).replace(".", ",");

function cliListe(items){
  return '<div class="cliFaire"><b>À faire</b><ul>'+items.map(x=>'<li class="'+(x[1]?"ok":"")+'"><i>'+(x[1]?"✓":"")+"</i>"+
    rechEsc(x[0])+(x[2]?" <small>(facultatif)</small>":"")+"</li>").join("")+"</ul></div>";
}

function cliAide(html){ return '<div class="cliAide">'+html+"</div>"; }

/* La matière commune des corps fermés d'une pièce, "" quand ils diffèrent. */
function cliMatiere(p){
  const m=[...new Set(p.corps.filter(c=>!c.bords).map(c=>c.matiere))];
  return m.length===1?m[0]:"";
}

function cliPieces(carte){
  const pieces=ANT.pieces, off=carte?"":" disabled";
  const piles=Object.keys(ANT_PILES).map(t=>'<button class="tb mini" data-cli-act="pile" data-pile="'+t+'"'+off+">+ "+
    rechEsc(ANT_PILES[t].nom)+"</button>").join("");
  return cliAide("<b>Formats acceptés</b> : STEP (.step, .stp), IGES (.iges, .igs), BREP (.brep) ou STL (.stl), "+
      "exportés depuis la mécanique (SolidWorks, Fusion 360, FreeCAD…), un fichier par pièce ou un assemblage.")+
    '<ol class="cliPieces">'+(pieces.length?pieces.map((p, i)=>{
      const m=cliMatiere(p);
      return '<li><span title="'+rechEsc(p.source||"")+'">'+rechEsc(p.nom)+"</span>"+
        '<select data-cli-mat="'+i+'" aria-label="Matière de '+rechEsc(p.nom)+'">'+(m?"":'<option value="" selected>(plusieurs)</option>')+
        antPiecesListeMatieres(m)+"</select>"+
        '<button class="tb mini" data-cli-act="suppr" data-i="'+i+'" title="Retirer cette pièce">✕</button></li>';
    }).join(""):'<li class="rien">Aucune pièce pour l\'instant.</li>')+"</ol>"+
    '<div class="cliActions"><button class="tb on" data-cli-act="importer"'+off+">+ Importer une pièce…</button>"+
      '<button class="tb" data-cli-act="boitier"'+off+' title="Une coque ABS de principe, à 2 mm de la carte">+ Boîtier de principe</button></div>'+
    '<div class="cliActions">'+piles+"</div>"+
    '<p class="note" id="antPiecesEtat"'+(CLI.dit?"":" hidden")+">"+CLI.dit+"</p>"+
    '<label class="cliCk"><input type="checkbox" data-cli-act="sansboitier"'+(CLI.sansBoitier?" checked":"")+
      (pieces.length||!carte?" disabled":"")+"> Pas de boîtier : le produit est une carte nue</label>"+
    "<small>Pour placer une pièce au dixième de millimètre : la vue 3D, ou le mode expert, étape « Les objets ».</small>";
}

/* Ce que la recherche fera de l'empilage : combien de couches, où l'antenne, où sa masse et à quelle
   distance — et ce qu'elle suppose faute de mieux (rechPileDeCarte). */
function cliPileLue(carte){
  if(!carte)return "";
  try{
    const lu=rechPileDeCarte(), cu=lu.pile.filter(e=>e.k==="cu");
    return '<p class="'+(lu.hyp?"cliManque":"cliOk")+'">'+LT.cu.length+" couches de cuivre : l'antenne sur « "+rechEsc(cu[0].nom)+
      " », sa masse sur « "+rechEsc(lu.ref)+" », "+rechNb(lu.pile[1].ep)+" mm dessous."+(lu.hyp?" "+rechEsc(lu.hyp):"")+"</p>";
  }catch(e){ return '<p class="cliManque">'+rechEsc(e.message||e)+"</p>"; }
}

/* « Carte trop petite » ou « carte juste », dès la bande choisie : avant de passer un quart d'heure à le découvrir. */
function cliTaille(t){ return t?'<div class="cliVerdict '+(t.juste?"att":"ko")+'"><b>⚠ '+rechEsc(t.titre)+"</b><span>"+rechEsc(t.texte)+"</span></div>":""; }
function cliTailleVue(){
  try{ return cliTaille(rechTropPetite(RECH.spec, rechCarteCapturer())); }catch(_){ return ""; }      // zone ou carte incomplète : l'étape le dit déjà
}

/* LE BUT, demandé dès la carte. Sans réponse, l'étape 8 dit où en est le projet. */
function cliBut(){
  return "<p>Que voulez-vous obtenir ? <small>(facultatif : sinon, l'outil vous dira à la fin où en est le projet)</small></p>"+
    '<div class="cliActions">'+RECH_BUTS.map(b=>'<button class="tb'+(b.id===RECH.but?" on":"")+'" data-cli-act="but" data-but="'+b.id+'" aria-pressed="'+(b.id===RECH.but)+'">'+rechEsc(b.nom)+"</button>").join("")+"</div>";
}
function cliProjet(v){
  return "<p><b>Où en est votre projet</b></p>"+'<ul class="cliCriteres">'+v.etapes.map(x=>'<li><i class="cliFeu '+(x.ok?"vert":"gris")+'"></i><span><b>'+
    (x.ok?"✔ ":"")+x.nom+"</b>"+(x.but===RECH.but?" (votre but)":"")+"<br>"+rechEsc(x.dit)+"</span></li>").join("")+"</ul>";
}
/* Une antenne fragile ou non conforme : ce que le client peut changer, ou une recherche plus longue avec la même demande. */
function cliSolutions(v){
  return '<div class="cliAide"><b>Pour gagner de la marge</b>, au choix, puis relancez la recherche :<ul>'+v.solutions.map(x=>"<li>"+rechEsc(x)+"</li>").join("")+"</ul>"+
    "Ou gardez la même demande et cherchez plus longtemps, sans garantie de trouver mieux. Le nouveau résultat remplacera celui-ci : gardez d'abord le rapport."+
    '<div class="cliActions"><button class="tb" data-cli-act="longue" title="Deux fois plus d\'essais et de finalistes ; la durée est dite avant de lancer">🔁 Chercher plus longtemps…</button></div></div>';
}
/* Deux fois plus d'essais, de finalistes et de temps ; l'étape 7 en dit la durée, et le client lance lui-même. */
function cliPlusLongue(){
  const s=RECH.spec, d=rechSpecDe(RECH.etat);      // le double de la recherche faite : un second clic ne redouble pas
  s.essais=Math.max(d.essais, Math.min(RECH_EFFORT_ESSAIS, 2*d.essais)); s.finalistes=Math.min(s.essais, 2*d.finalistes); s.budget_s=2*rechBudget(d);
  CLI.etape=7; CLI.fini=true; rechEffortSaisi("essais");
}

function cliCorps(et, faire){
  const n=CLI.etape, carte=et[0]==="faite", l=cliListe(faire[n-1]);
  const err=n in CLI_RE_ETAPE&&carte?rechSpecErreurs().filter(m=>CLI_RE_ETAPE[n].some(re=>re.test(m))):[];
  const corriger=err.length?'<ul class="cliErreurs">'+err.map(m=>"<li>"+rechEsc(m)+"</li>").join("")+"</ul>":"";
  if(n===1){
    const b=rechCarteBoite();
    return "<p>Commencez par la carte électronique du produit, telle que la CAO l'exporte pour la fabrication.</p>"+
      cliAide("<b>Formats acceptés</b> : IPC-2581 (.xml, .cvg, .ipc, .ipc2581, ou un .zip qui le contient), "+
        "ou un modèle .json enregistré par cet outil.<br><b>Exporter</b> : KiCad → Fichier › Sorties de fabrication › IPC-2581 ; "+
        "Altium → File › Fabrication Outputs › IPC-2581 Files ; Allegro / OrCAD → File › Export › IPC 2581.")+
      (carte?'<p class="cliOk">✔ '+rechEsc(V.fichier||"carte ouverte")+(b?" — "+rechArr(b.x2-b.x1)+" × "+rechArr(b.y2-b.y1)+" mm":"")+"</p>":"")+
      '<div class="cliActions"><button class="tb on" data-cli-act="ouvrir">'+(carte?"Changer de carte…":"📂 Ouvrir la carte…")+"</button>"+
        '<button class="tb" data-cli-act="exemple" title="Une carte 2,45 GHz de démonstration">Essayer avec la carte d\'exemple</button></div>'+cliBut()+l;
  }
  if(n===2){
    const man=carte?ltManques():null, complet=!!man&&!man.total&&!man.aucunPlan;
    return "<p>L'empilage dit l'épaisseur de chaque couche de cuivre et d'isolant, sa permittivité εr et ses pertes tan δ. "+
      "Il est lu dans le fichier ; une valeur absente ou fausse déplace la fréquence de l'antenne de plusieurs pour cent.</p>"+
      cliAide("<b>Exemple</b> : carte 2 couches, FR-4 de 1,6 mm, εr 4,3, tan δ 0,02, cuivre 35 µm. "+
        "Les vraies valeurs sont sur la fiche du fabricant de circuits.")+
      (man&&(man.total||man.aucunPlan)?'<p class="cliManque">'+(man.total?man.total+" valeur(s) absente(s)":"Aucun plan de masse repéré")+
        " : ouvrez l'empilage pour compléter.</p>":"")+
      cliPileLue(carte)+
      '<div class="cliActions"><button class="tb'+(CLI.sous==="empilage"?" on":"")+'" data-cli-act="empilage"'+(carte?"":" disabled")+
        ">"+(CLI.sous==="empilage"?"Fermer l'empilage":"Ouvrir l'empilage")+"</button>"+
        '<button class="tb'+(CLI.empOk?" on":"")+'" data-cli-act="empok"'+(complet?"":" disabled")+">"+
        (CLI.empOk?"✔ Vérifié":"C'est vérifié")+"</button></div>"+l;
  }
  if(n===3)return "<p>Ajoutez ce qui entoure la carte, pièce par pièce, et donnez à chacune sa matière : un boîtier plastique "+
    "désaccorde l'antenne, une pile métallique lui coupe une part de son rayonnement.</p>"+cliPieces(carte)+
    '<div class="cliActions"><button class="tb" data-cli-act="v3d">🧊 Voir en 3D</button></div>'+l;
  if(n===4)return "<p>Dessinez sur la carte, à la souris ou au doigt, le rectangle où l'antenne peut aller : il doit toucher un bord. "+
    "Si la place n'est pas un rectangle, prenez <b>Point par point</b> et cliquez chaque coin. "+
    "Pour une antenne en volume (fil, FPC, LDS…), donnez une hauteur, ou tirez la face du dessus dans la vue 3D.</p>"+
    cliAide("<b>Exemple</b> : 15 × 6 mm dans un coin de la carte, sans composant ni piste ; hauteur 0 pour une antenne imprimée, "+
      "5 mm pour un fil.")+
    "<p>Facultatif : dessinez aussi la <b>zone de la ligne d'excitation</b>, le rectangle où la piste qui amène le signal doit passer. "+
    "Elle touche la zone d'antenne et finit à la puce radio ; l'outil y trace la ligne et pose le port au bout.</p>"+
    cliAide("<b>Exemple</b> : un couloir de 3 × 10 mm entre la sortie RF de la puce et le bas de la zone d'antenne.")+l+corriger;
  if(n===5)return "<p>Choisissez le protocole : la bande se remplit seule. Sinon, donnez f1 et f2.</p>"+
    cliAide("<b>Exemples</b> : Bluetooth / BLE 2400 – 2483,5 MHz ; Wi-Fi 2,4 GHz 2400 – 2500 MHz ; LoRa Europe 863 – 870 MHz.")+l+corriger+(corriger?"":cliTailleVue());
  if(n===6)return "<p>Dites ce que l'antenne doit tenir, et les technologies permises dans le produit. "+
    "Pour aller plus loin, dépliez <b>Client expert</b> en bas : rien n'y est obligatoire.</p>"+
    cliAide("<b>Exemple</b> : S11 ≤ −10 dB sur toute la bande, efficacité ≥ −3 dB (50 %), sans limite de directivité ; "+
      "technologies : piste imprimée et antenne CMS ; pistes de 0,2 à 1 mm (0 : libre) — une piste fine se replie mieux dans une petite zone.")+l+corriger;
  if(n===7)return "<p>Réglez l'effort, puis lancez : essais rapides, simulations complètes des meilleurs, "+
    "vérification sur la carte réelle. La page passe seule au résultat.</p>"+
    cliAide("<b>Exemple</b> : 12 essais et 3 finalistes pour un premier tour ; le devis dit la durée attendue.")+l+corriger;
  const v=cliVerdict(RECH.etat), m=v&&RECH.etat.mesure?rechMesureDire(RECH.etat.mesure, RECH.etat, rechSpecDe(RECH.etat)):null;
  if(!v)return "<p>Pas encore de résultat : lancez la recherche à l'étape 7.</p>";
  if(!v.nom)return '<div class="cliVerdict ko"><b>Aucune antenne trouvée</b><span>Aucun candidat n\'a rendu de résultat exploitable : '+
    "agrandissez la zone ou permettez d'autres technologies.</span></div>";
  return (cliPerime()?'<div class="cliVerdict ko"><b>⚠ Résultat d\'une autre demande</b><span>La carte, la zone, la bande ou les exigences ont changé depuis ce calcul : '+
      "relancez la recherche à l'étape 7.</span></div>":"")+
    '<div class="cliVerdict '+v.niveau.cls+'"><b>Antenne retenue : '+rechEsc(v.nom)+"</b><b>"+({ok:"✔ ", att:"⚠ ", ko:"✘ "})[v.niveau.cls]+v.niveau.titre+
      "</b><span>"+rechEsc(v.niveau.texte)+"</span><small>Jugée sur la carte "+(v.reelle?"réelle":"équivalente (vérification sur la carte réelle non faite)")+(v.fins?", au pire de "+(v.fins+1)+" finesses de calcul":v.reelle?", sans contrôle en calcul fin":"")+"</small>"+
      (v.reelle?"<small>"+RR_REELLE_LIMITE+"</small>":"")+"</div>"+
    (v.niveau.id==="valide"?"":cliTaille(v.taille))+
    (v.niveau.solutions.length&&!v.taille?cliSolutions(v.niveau):"")+
    (v.alerte?'<div class="cliVerdict ko"><b>⚠ Résultat à ne pas croire tel quel</b><span>'+rechEsc(v.alerte)+".</span></div>":"")+
    (v.monter?"<p><b>À monter sur la carte :</b> "+rechEsc(v.monter)+".</p>":"")+
    (v.raccord?"<p>"+(v.raccord.ko?"<b>⚠ ":"<b>")+rechEsc(v.raccord.titre)+"</b> "+rechEsc(v.raccord.texte)+"</p>":"")+
    (v.petite?"<p><b>Très petite carte.</b> "+rechEsc(v.petite)+".</p>":"")+
    (v.compacte?"<p>Zone petite pour cette fréquence : l'antenne est repliée en piste fine de "+rechNb(v.compacte)+" mm. "+
      "Sa bande et son efficacité sont plus faibles que celles d'une antenne plus grande, et la gravure doit être précise ; une zone plus grande donnerait de la marge.</p>":"")+
    '<ul class="cliCriteres">'+v.lignes.map(x=>'<li><i class="cliFeu '+x.feu+'"></i><span>'+rechEsc(x.critere)+"</span><b>"+
      (x.obtenu==null?"non mesuré":cliNb(x.obtenu))+"</b><small>"+(x.voulu==null?"sans limite":"demandé "+cliNb(x.voulu))+"</small></li>").join("")+"</ul>"+
    (m?'<div class="cliVerdict '+(m.ok?"ok":"ko")+'"><b>Votre mesure : '+rechEsc(RECH.etat.mesure.nom)+"</b>"+m.lignes.map(x=>"<span>"+rechEsc(x)+"</span>").join("")+"</div>":"")+
    cliProjet(v.niveau)+
    '<div class="cliActions"><button class="tb on" data-cli-act="rapport">📄 Rapport complet</button>'+
      '<button class="tb" data-cli-act="mesure" title="Le fichier .s1p de votre analyseur (NanoVNA…), mesuré sur la carte fabriquée">📏 Comparer à ma mesure</button>'+
      '<button class="tb" data-cli-act="v3d">🧊 Vue 3D du produit</button>'+
      '<button class="tb'+(CLI.courbes?" on":"")+'" data-cli-act="courbes">📈 Courbes détaillées</button></div>';
}

function cliRendre(){
  const box=document.getElementById("client");
  if(!box||!cliActif())return;
  if(rechEnCours())CLI.autre=false;
  const faire=cliFaire(), et=cliEtats(), fini=et[7]!=="vide";
  // la recherche vient de finir sous les yeux : on passe au résultat
  if(fini&&!CLI.fini&&CLI.etape===7){ CLI.etape=8; cliPanneaux(); }
  CLI.fini=fini;
  document.body.dataset.cli=CLI.etape;
  // à l'étape 7, les essais, les finalistes et le temps affichés vont déjà ensemble ; ceux d'une
  // recherche arrêtée restent les siens, sans quoi « Lancer » ne la reprendrait pas
  if(CLI.etape===7&&!rechEnCours()&&!RECH_C.enCours&&et[5]==="faite"&&(!RECH_UI.plan||RECH_UI.plan.cle!==rechSignature())&&!rechInachevee())rechEffortSaisi();
  // la carte équivalente d'un essai rouvre le panneau de dessin : pas ici
  cliPanneau("conception", false);
  const haut='<div class="cliTete"><b>Recherche d\'antenne</b><button class="tb mini" data-cli-act="expert" '+
      'title="Retrouver tous les outils ; rien n\'est perdu">Mode expert</button></div><ol class="cliPas">'+
    CLI_COURT.map((t, i)=>'<li><button class="'+et[i]+(i+1===CLI.etape?" on":"")+'" data-cli-pas="'+(i+1)+'"'+
      (cliOuverte(i+1, et)?"":" disabled")+' title="'+CLI_ETAPES[i]+'"><i>'+(et[i]==="faite"?"✓":et[i]==="cours"?"…":et[i]==="perime"?"!":i+1)+"</i>"+t+
      "</button></li>").join("")+"</ol>"+
    '<div class="cliCorps"><h3>Étape '+CLI.etape+" sur 8 — "+CLI_ETAPES[CLI.etape-1]+"</h3>"+cliCorps(et, faire)+"</div>";
  const suite=CLI.etape<8&&et[CLI.etape-1]==="faite";
  const bas='<button class="tb" data-cli-act="prec"'+(CLI.etape===1?" disabled":"")+">← Précédent</button>"+
    (CLI.etape<8&&!suite?"<small>Terminez la liste « à faire » pour continuer.</small>":"")+
    '<button class="tb on" data-cli-act="suiv"'+(suite?"":" disabled")+">Suivant →</button>";
  // refait seulement quand il change : un bouton ne disparaît pas sous le clic
  if(haut!==CLI.haut)box.querySelector("#cliHaut").innerHTML=CLI.haut=haut;
  if(bas!==CLI.bas)box.querySelector("#cliBas").innerHTML=CLI.bas=bas;
}

/* Les panneaux de l'étape : l'assistant à l'étape 2 (empilage), les courbes à la 8. */
function cliPanneau(id, voir){
  const la=wsPlaceOf(id)!=="hidden";
  if(voir&&!la)wsReveler(id);
  else if(!voir&&la)wsMove(id, "hidden");
}
function cliPanneaux(){
  cliPanneau("assistant", CLI.etape===2&&CLI.sous==="empilage");
  cliPanneau("resultats", CLI.etape===8&&CLI.courbes);
}

/* Une pièce de plus ou de moins : le bloc expert et la 3D suivent. */
function cliPiecesMaj(){ antPiecesRafraichir(); antMaj(true); }

async function cliExemple(){
  try{
    const r=await fetch(CLI_DEMO);
    if(!r.ok)throw new Error("la carte d'exemple n'est pas servie ("+r.status+")");
    await charger(new File([await r.blob()], "patch-2450.xml"));
  }catch(err){ wsHint(String(err&&err.message||err)); }
  cliRendre();
}

function cliClic(ev){
  const b=ev.target.closest("[data-cli-pas],[data-cli-act]");
  if(!b||b.disabled)return;
  const a=b.dataset.cliAct;
  if(b.dataset.cliPas)CLI.etape=+b.dataset.cliPas;
  else if(a==="prec"||a==="suiv")CLI.etape=Math.min(8, Math.max(1, CLI.etape+(a==="suiv"?1:-1)));
  else if(a==="expert"){ cliMode("expert"); return; }
  if(["empilage", "importer", "boitier", "pile", "suppr"].includes(a))rechReelleRevenir();      // on change la carte du client, pas l'essai affiché
  if(a==="ouvrir")document.getElementById("bOuvrir").click();
  else if(a==="exemple")cliExemple();
  else if(a==="empilage"){
    CLI.sous=CLI.sous===a?null:a;
    if(CLI.sous){ ANT.etape=ANT_ETAPES.findIndex(e=>e.id===a); antAssistantRendre(true); }
  }
  else if(a==="empok")CLI.empOk=!CLI.empOk;
  else if(a==="but"){ RECH.but=RECH.but===b.dataset.but?"":b.dataset.but; rechGarder(); }
  else if(a==="longue")cliPlusLongue();
  else if(a==="sansboitier")CLI.sansBoitier=b.checked;
  else if(a==="importer"){ CLI.dit=""; const f=document.getElementById("cliPieceFichier"); f.value=""; f.click(); }
  else if(a==="boitier"){ ANT.pieces.push(antPieceBoitier()); cliPiecesMaj(); }
  else if(a==="pile"){ ANT.pieces.push(antPiecePile(b.dataset.pile)); cliPiecesMaj(); }
  else if(a==="suppr"){ ANT.pieces.splice(+b.dataset.i, 1); cliPiecesMaj(); }
  else if(a==="rapport")try{ rechRapportOuvrir(); }catch(err){ wsHint(String(err&&err.message||err)); }
  else if(a==="mesure")rechMesureOuvrir().then(cliRendre, err=>wsHint(String(err&&err.message||err)));
  else if(a==="v3d")document.getElementById("bVue3d").click();
  else if(a==="courbes")CLI.courbes=!CLI.courbes;
  if(CLI.etape!==2)CLI.sous=null;
  cliCarteVue();
  cliPanneaux();
  cliRendre();
  rechRendre();
}

/* La matière d'une pièce (tous ses corps fermés, comme « toutes » dans 33-pieces.js), et l'import. */
function cliChange(ev){
  const t=ev.target;
  if(t.id==="cliPieceFichier"){
    // antPiecesDire écrit dans #antPiecesEtat, que cliRendre refait : on garde son dernier mot
    const garder=()=>{ const el=document.getElementById("antPiecesEtat"); if(el&&!el.hidden)CLI.dit=el.innerHTML; cliRendre(); };
    const tic=setInterval(garder, 300);
    antPiecesImporter(t.files).finally(()=>{ clearInterval(tic); garder(); });
    return;
  }
  if(t.dataset.cliMat==null||!t.value)return;
  rechReelleRevenir();
  const p=ANT.pieces[+t.dataset.cliMat], mat=antMatiere(t.value);
  if(!p)return;
  for(const c of p.corps){
    if(c.bords)continue;
    c.matiere=mat.id;
    if(mat.er){ c.er=mat.er; c.df=mat.df; }
  }
  cliPiecesMaj();
  cliCarteVue();
  cliRendre();
}

/* "client" ou "expert" : l'adresse le retient, un rechargement y revient. */
function cliMode(m){
  const c=m==="client";
  if(c!==cliActif()){
    let col=document.getElementById("client");
    if(c){
      if(!col){
        col=document.createElement("aside");
        col.id="client";
        // le champ de fichier hors de #cliHaut : refait à chaque changement, il perdrait son choix
        col.innerHTML='<div id="cliHaut"></div><div id="cliRech"></div><div id="cliBas"></div>'+
          '<input type="file" id="cliPieceFichier" accept=".step,.stp,.iges,.igs,.brep,.brp,.stl" multiple hidden>';
        col.onclick=cliClic;
        col.onchange=cliChange;
        document.querySelector("header").after(col);
      }
      CLI.ws=WS;
      WS=wsDefault();
      WS.hidden=Object.keys(WS.panels); WS.floats=[];
      WS_DOCKS.forEach(k=>WS.order[k]=[]);
      document.body.classList.add("client");
      rechOuvrir();
      col.querySelector("#cliRech").appendChild(document.getElementById("recherche"));
      cliCarteVue();
      const et=cliEtats();
      CLI.etape=et[7]==="faite"?8:et[6]==="cours"?7:et.findIndex(s=>s!=="faite")+1;
      CLI.sous=null; CLI.courbes=false; CLI.fini=et[7]!=="vide";
    }else{
      WS=CLI.ws; CLI.ws=null;
      document.body.classList.remove("client");
      delete document.body.dataset.cli;
      const r=document.getElementById("recherche");
      document.body.appendChild(r);
      r.querySelector("[data-rech-fermer]").click();
    }
    document.querySelector('#recherche [data-rech-bloc="client"]').open=!c;      // replié pour le client, ouvert pour l'expert
    wsApply(false);
  }
  const u=new URLSearchParams(location.search);
  u.set("mode", m);
  history.replaceState(null, "", location.pathname+"?"+u+location.hash);
  cliRendre();
}

/* Le choix au démarrage, tant que l'adresse ne dit pas le mode. */
function cliChoix(){
  const d=document.createElement("div");
  d.id="cliChoix";
  d.innerHTML='<div><h2>Que voulez-vous faire ?</h2>'+
    '<button data-m="client"><b>🎯 Trouver une antenne pour un produit</b><span>Mode client — huit étapes guidées : '+
      "la carte, l'empilage, le boîtier, la zone d'antenne, la bande, les exigences, le lancement, le résultat.</span></button>"+
    '<button data-m="expert"><b>🛠 Concevoir et simuler une antenne</b><span>Mode expert — tous les outils : '+
      "dessin, réglages du solveur, maillage.</span></button>"+
    "<small>Le mode se change à tout moment, sans rien perdre.</small></div>";
  d.onclick=function(ev){
    const b=ev.target.closest("[data-m]");
    if(!b)return;
    d.remove();
    cliMode(b.dataset.m);
  };
  document.body.appendChild(d);
}

window.addEventListener("DOMContentLoaded", function(){
  const b=document.getElementById("bModeClient");
  if(b)b.onclick=()=>cliMode("client");
  const m=new URLSearchParams(location.search).get("mode");
  if(m==="client")cliMode("client");
  else if(m!=="expert"&&!/[?&](?:tuto|salve)\b/.test(location.search)&&!rechEnCours())cliChoix();
  // shortcut: l'état (carte ouverte, pièce ajoutée, recherche finie) est relu chaque seconde, faute d'événements communs ; à brancher sur eux si la page en gagne
  setInterval(cliRendre, 1000);
});
