"use strict";
/* =============================================================================
   Antenne openEMS — 10-etat.js
   Ce que l'utilisateur a décidé, et rien d'autre.

   LA SÉPARATION QUI COMPTE ICI. `V` (02-modele.js) porte la CARTE : ce que le
   fichier IPC-2581 déclare, ce qu'on ne choisit pas. `ANT`, ci-dessous, porte
   la SIMULATION : ce que l'utilisateur désigne, saisit et pose. Les deux ne se
   mélangent jamais — ouvrir une autre carte remet `ANT` à neuf sans toucher à
   ce que la visionneuse sait faire, et changer un réglage de simulation ne
   peut pas altérer la lecture du fichier.

   Une exception assumée : l'empilage. Les épaisseurs et permittivités que le
   fichier ne déclare pas se saisissent dans `V.sur`, parce que c'est déjà là
   que la visionneuse les range et que `ltPreparer()` sait les relire. Les
   dupliquer ici aurait fait deux vérités pour une seule grandeur.
   ============================================================================= */

/* Les sept étapes, dans l'ordre où les décisions se prennent. Cet ordre n'est
   pas décoratif : on ne peut pas poser un port avant de savoir entre quelles
   couches il va, ni dimensionner une boîte d'air avant de connaître la bande
   — c'est la longueur d'onde la plus basse qui donne la marge. */
const ANT_ETAPES=[
  {id:"cuivre",   titre:"Le cuivre",    sous:"quel métal part au solveur"},
  {id:"empilage", titre:"L'empilage",   sous:"épaisseurs, permittivités, pertes"},
  {id:"objets",   titre:"Autour",       sous:"boîtier, piles, pièces STEP — ce qui n'est pas sur la carte"},
  {id:"bande",    titre:"La bande",     sous:"ce qu'on veut mesurer, et où"},
  {id:"port",     titre:"Les ports",    sous:"par où l'onde entre, et ce qui en ressort"},
  {id:"boite",    titre:"La boîte",     sous:"air, PML, maillage"},
  {id:"calcul",   titre:"Le calcul",    sous:"arrêt, champ lointain, lancement"}
];

const ANT={
  etape:0,

  /* -- 1. le cuivre ------------------------------------------------------ */
  /* Les nets retenus, par index. Un Set et non un tableau : on ajoute et on
     retire au clic, et l'ordre n'a aucun sens. */
  nets:new Set(),

  /* Les formes retenues UNE À UNE, quand le net ne répond pas de la question.

     UN FICHIER NE DÉCLARE PAS TOUJOURS SA CONNECTIVITÉ. Un IPC-2581 exporté
     sans netlist range tout son cuivre dans un fourre-tout que le parseur
     nomme « Non-Net » : désigner ce net-là, c'est prendre la carte entière,
     antenne et masse confondues, et le port n'excite plus rien. Le net n'est
     qu'un index de confort ; ce qui part au solveur, ce sont des polygones.
     On garde donc aussi la liste des objets cliqués — piste, versement,
     pastille, perçage —, et elle marche quelle que soit la qualité du
     fichier.

     Elle sert aussi quand le net existe mais qu'il est plus gros que
     l'antenne : une antenne coupée par un condensateur d'accord n'est pas un
     net, c'est deux morceaux d'un net, et on les prend à la main.

     Chaque entrée : {k, c, o} — genre, index de couche, OBJET DU MODÈLE. On
     garde la référence et non une copie : `antRaz` vide tout à l'ouverture
     d'un autre fichier, donc aucune entrée ne peut survivre à la carte qui
     l'a produite. */
  formes:[],
  netMasse:-1,                 // index du net de masse, -1 = aucun
  couches:new Set(),           // index des couches de cuivre à modéliser
  avecVias:true,               // les perçages métallisés des nets retenus
  avecPastilles:true,          // les pastilles des nets retenus
  /* Garder la masse que le plan de référence cache à l'antenne. Non par
     défaut : un plan plein est opaque à ces fréquences, et cette masse-là
     coûte du maillage sans rien changer de visible (voir `_masse_cachee`). */
  masseCachee:false,

  /* -- 2. l'empilage ----------------------------------------------------- */
  /* « feuille » : surface sans épaisseur qui porte quand même la résistance
     du cuivre réel. C'est le bon réglage dans l'immense majorité des cas —
     voir le commentaire de python/openems_modele.py. */
  modeleCuivre:"feuille",

  /* Ce qu'on a décidé des REVÊTEMENTS EXTÉRIEURS de l'empilage — le vernis
     épargne, un coverlay, un radôme collé : tout ce qui n'est pas du cuivre
     et qui n'est pas ENTRE deux cuivres. Par nom de couche -> vrai/faux.

     POURQUOI CETTE TABLE EST VIDE PAR DÉFAUT, ET NON REMPLIE DU DÉFAUT. Le
     serveur écarte de lui-même un revêtement plus fin que 50 µm : ses deux
     faces portent deux lignes de maillage obligatoires, et la cellule de
     15 µm d'un vernis ordinaire commande alors le pas de temps de TOUTE la
     simulation — 21 h au lieu de 2 h 30 sur une carte d'essai qui reprend
     l'empilage d'antenna4c, pour une permittivité ajoutée sur un
     vingt-cinquième de la hauteur du substrat. Recopier ce défaut
     ici rendrait un choix de l'utilisateur indistinguable d'un silence, et la
     page ne saurait plus quoi afficher à côté de la case. Une entrée ici
     signifie donc « quelqu'un a tranché », rien de moins. */
  revetements:{},

  /* Le modèle de pertes du diélectrique. « kappa » : une conductivité
     équivalente, juste à UNE seule fréquence. « debye » : un jeu de pôles de
     relaxation qui tient tanδ plat sur toute la bande — ce que fait un
     stratifié réel. `f_kappa` à zéro veut dire « le centre de la bande ». */
  pertes:{mode:"kappa", f_kappa:0},

  /* -- 3. ce qui n'est pas sur la carte ----------------------------------- */
  /* Fil, cylindre, boîte, sphère : un monopole, une vis, un boîtier métallique,
     un radôme. Saisis à la main, en coordonnées, dans l'unité du fichier. */
  primitives:[],

  /* -- 4. la bande ------------------------------------------------------- */
  bande:{f1:2.4e9, f2:2.5e9, n:401, fcible:2.45e9},
  /* L'unité de saisie des fréquences. Elle n'existe pas par confort : écrire
     « 868 » dans un champ étiqueté GHz est une faute qui ne se voit pas, et
     elle ne produit ni refus ni champ vide — seulement une bande cent mille
     fois trop haute et un résultat qui a l'air d'en être un. */
  uniteF:"GHz",

  /* -- 5. les ports ------------------------------------------------------ */
  /* UN TABLEAU, ET NON UN PORT. Un seul port donne le S₁₁ ; deux donnent en
     plus le S₂₁, c'est-à-dire la seule grandeur qui dise si deux antennes se
     gênent. Elle ne se déduit d'aucun S₁₁, et c'est elle qui décide du sort
     d'un produit à deux antennes.

     UN SEUL EXCITE À LA FOIS, et ce n'est pas un réglage mais une définition :
     S(j,i) vaut « ce qui sort de j QUAND SEUL i excite ». Les autres sont
     posés en charge — ils mesurent, ils n'émettent pas. La colonne du tableau
     S qu'on obtient est celle du port excité ; l'autre colonne demande une
     seconde simulation, l'excitation déplacée. */
  ports:[antPortNeuf()],
  /* Celui que le clic pose et que les champs règlent. Ce n'est pas forcément
     l'excité : on peut vouloir déplacer le port 2 pendant que le 1 excite. */
  portActif:0,
  /* Vrai pendant qu'on attend le clic qui posera le port. Déclaré ici plutôt
     que créé au vol : un état qui change le sens d'un clic sur la carte doit
     se lire dans la liste des états, pas se découvrir dans un gestionnaire. */
  posePort:false,
  /* Vrai entre le clic sur « Lancer » et la réponse du serveur. Il prépare
     tout le maillage avant de répondre — plus d'une minute sur P01x274PCB-C
     —, et sans cet état le bouton restait allumé et muet : on recliquait, ou
     l'on lançait « Vérifier le port » par-dessus, et l'un des deux calculs
     se faisait refuser ou perdait son suivi. */
  envoi:false,
  /* Combien de vias sont entrés dans le modèle avec une portée SUPPOSÉE
     traversante faute de déclaration. Rempli par `antVias`, affiché à
     l'étape 1 : « vide » ne veut pas dire « traversant ». */
  viasSupposes:0,

  /* -- 6. la boîte ------------------------------------------------------- */
  /* Les pièces importées : un boîtier STEP, des piles, un modèle posé d'un
     clic. Chacune porte ses corps, chaque corps sa matière et ses triangles
     (en base64 : voir 33-pieces.js, qui dit aussi pourquoi les tableaux
     décodés ne vivent pas ici). */
  pieces:[],
  /* Le substrat suit le contour de la carte entière, et non l'emprise du
     cuivre retenu. Vrai par défaut : un stratifié tronqué est une faute de
     modèle qui ne se voit dans aucun résultat. Voir `_carte` dans
     python/openems_modele.py. */
  substratCarte:true,
  /* La place de la carte dans l'ASSEMBLAGE (unité du fichier, degrés, autour
     de son centre). Rien de ce que le serveur reçoit n'en dépend, sauf la
     position relative des pièces : voir `antPieceRelative` (33-pieces.js). */
  carte3d:{position:[0,0,0], rotation:[0,0,0]},
  /* Zéro veut dire « laisse l'assistant décider » : le serveur remplace alors
     par le quart de la longueur d'onde basse et le dit. */
  boite:{mx:0, my:0, mz_haut:0, mz_bas:0, pml:8},
  maillage:{res_air:0, res_die:0, tiers:true},

  /* -- 7. le calcul ------------------------------------------------------ */
  /* ZÉRO VEUT DIRE « QUE LE MODÈLE LE CALCULE », comme pour le maillage juste
     en dessous. Le bon nombre de pas ne se devine pas : l'impulsion dure un
     temps FIXE, mais le nombre de pas qu'elle occupe dépend du pas de temps,
     donc de la plus petite cellule, donc de la géométrie. Trente mille était
     de trop pour un monopôle et trois fois trop peu pour un F inversé
     finement maillé — et rien, dans le nombre, ne le disait. */
  arret:{energie:-40, nmax:0},
  /* Le balayage parametrique : une cote, une plage, une simulation par
     valeur. `source` designe la cote dans la liste que 24-balayage.js dresse
     a partir de ce qui est a l'ecran. */
  /* Le balayage. `croise` ouvre un SECOND axe : les deux cotes varient
     ensemble, et l'on obtient N×M simulations au lieu de N. C'est le couple
     qui décide d'un patch alimenté par ligne encastrée — la longueur pose la
     résonance, l'encastrement pose l'adaptation, et les lire l'un après
     l'autre fait tourner en rond. Le prix est un PRODUIT, pas une somme :
     6×6 font 36 simulations, et le garde-fou porte sur ce produit. */
  balayage:{actif:false, source:"", nom:"", min:0, max:0, pas:0,
            croise:false, source2:"", min2:0, max2:0, pas2:0,
            points:[], devis:null},
  nf2ff:{actif:true},
  /* L'enregistrement des champs. Le mode fréquentiel rend UN champ complexe
     par fréquence ; le temporel, un fichier PAR PAS DE TEMPS — des dizaines
     de milliers. Le premier suffit pour voir où passe le courant. */
  dumps:{actif:false, types:["J"], mode:"frequentiel", region:"plan_z",
         z:0, x:0, y:0, sous_ech:2},

  /* -- ce qui revient du serveur ----------------------------------------- */
  etatServeur:null,            // /api/openems : ce que ce poste sait faire
  modele:null,                 // dernier modèle normalisé, ou null
  refus:null,                  // {message, conseil} quand il n'y en a pas
  tache:null,                  // {id, etat, avancement, …} pendant le calcul
  resultat:null,               // S11, Z, ROE, champ lointain
  verif:null,                  // le calcul court du bouton « Vérifier le port » (13-assistant.js)
  vue:"2d",
  vueMaillage:false
};

/* ==========================================================================
   L'âge de l'état
   --------------------------------------------------------------------------
   UN SEUL NOMBRE, QUI NE SERT QU'À DIRE « QUELQUE CHOSE A CHANGÉ ». Il est là
   pour `antCuivreDuModele()` (11-geometrie.js), qui épaissit chaque polyligne
   de l'antenne en rectangles et en octogones : c'est le calcul le plus lourd
   de la page, et il était refait À CHAQUE IMAGE de déplacement ou de zoom,
   parce que la surimpression de la carte l'appelle (15-overlay2d.js).

   POURQUOI UN COMPTEUR ET NON UNE EMPREINTE DE L'ÉTAT. Ce qui commande le
   résultat, ce sont deux `Set` et un tableau d'objets du modèle : `ANT.nets`,
   `ANT.couches`, `ANT.formes`. Les trois se modifient EN PLACE — `add`,
   `delete`, `splice` —, si bien qu'aucune comparaison d'identité ne les
   verrait bouger, et qu'en faire une empreinte coûterait le prix qu'on essaie
   d'éviter. Le compteur, lui, ne suppose rien de leur forme.

   OÙ IL EST INCRÉMENTÉ, ET POURQUOI C'EST SUFFISANT. Dans `antMaj()`, qui est
   le passage obligé après CHAQUE modification acceptée — c'est l'invariant que
   `conAppliquer` énonce déjà, et il vaut ici pour la même raison : un geste
   ajouté demain passera par là sans qu'on ait rien à écrire. Et dans
   `antRaz()`, qui vide tout.

   CE QU'IL NE COUVRE PAS, ET CE QUI S'EN CHARGE : la carte elle-même. Le
   balayage recharge un modèle par point sans passer par `antMaj` — c'est tout
   l'intérêt de `balDocumentPour`. La mise en cache compare donc AUSSI
   l'identité de `V.modele`, que `mdlCharger` remplace à chaque appel.
   ========================================================================== */
let ANT_AGE=0;
function antVieillir(){ ANT_AGE++; }

/* ==========================================================================
   Les ports
   --------------------------------------------------------------------------
   `ANT.port` DÉSIGNE LE PORT COURANT, et c'est un accesseur, pas un champ.
   Tout ce qui ne parle que d'UN port — la pose au clic, les gabarits, le
   récapitulatif, l'export Touchstone — continue d'écrire `ANT.port.x` sans
   rien savoir de la liste, et écrit dans celui qu'on est en train de régler.
   Un tableau visible ET un nom simple pour le cas courant : les deux, plutôt
   que de choisir.
   ========================================================================== */

/* Les valeurs d'un port neuf. Une fonction et non une constante : deux ports
   partageraient sinon le même objet, et déplacer l'un déplacerait l'autre. */
function antPortNeuf(exc){
  return {pose:false, type:"localise", x:0, y:0, de:"", a:"", dir:"z",
          w:0.5, l:0.5, ecart:0.2, R:50, excite:exc!==false,
          /* La phase d'excitation, en degrés, à la fréquence visée. Elle ne
             compte que dans un réseau — plusieurs ports excités ensemble. */
          phase:0,
          /* Le connecteur, quand `type` vaut « coaxial ». Ce sont les cotes
             d'une SMA ordinaire : âme de 1,27 mm de diamètre, diélectrique
             PTFE de 4,1 mm, ce qui donne 49 Ω — un coaxial n'est à 50 Ω que
             par le rapport de ses deux rayons. */
          ra:0.635, rb:2.05, er:2.05, ep_gaine:0.3, longueur:3,
          /* La ligne d'alimentation DÉCLARÉE entre le port et le pied de
             l'antenne. Zéro veut dire « non déclarée », et c'est le défaut :
             l'impédance est alors lue là où le port est posé, sans rien
             ajouter. Voir `_ligne_alim` dans python/openems_modele.py. */
          ligne_d:0, ligne_w:0,
          /* Le port MICRORUBAN d'openEMS (MSLPort), posé sur cette même
             ligne : le solveur mesure alors son Z₀ et sa propagation au lieu
             de les calculer. Faux par défaut. */
          msl:false,
          /* La façon de le saisir (55-port-points.js), le sens de sa flèche,
             la seconde fente d'un port coplanaire et le via isolé. `pts` : une
             paire de points piquée que le port ne sait pas dire. */
          saisie:"points", inverse:false, ecart2:0, via:null, pts:null};
}
/* Un port reposé autrement qu'en deux points : ni via, ni sens, ni attente. */
function antPortSimple(p){ p.inverse=false; p.ecart2=0; p.via=null; p.pts=null; }

Object.defineProperty(ANT,"port",{
  get:function(){ return ANT.ports[ANT.portActif]||ANT.ports[0]; },
  set:function(v){ ANT.ports[ANT.portActif]=v; }
});

/* Le port excité, celui qui donne le S₁₁. */
function antPortExcite(){
  return ANT.ports.find(p=>p.excite)||ANT.ports[0];
}

/* Exciter celui-ci, et lui seul. Deux excitations simultanées superposeraient
   leurs ondes, et aucun paramètre S ne se déduirait du mélange : c'est alors
   un réseau, qui se demande par `antExcPoser`. */
function antPortExciter(i){
  ANT.ports.forEach(function(p,k){ p.excite=(k===i); });
}

/* LE MODE D'EXCITATION SE LIT DANS LES PORTS, il ne s'enregistre pas à côté :
   un seul excité, c'est une colonne du tableau S ; deux excités en opposition
   de phase, une alimentation différentielle ; tout le reste, un réseau. Le
   serveur fait la même lecture (`_ports`, `_retards` de structure.rs). */
function antExcMode(){
  const ex=ANT.ports.filter(p=>p.excite);
  if(ex.length<2)return "un";
  const d=(((+ex[0].phase||0)-(+ex[1].phase||0))%360+360)%360;
  return ex.length===2&&Math.abs(d-180)<1e-6?"diff":"reseau";
}

/* Passer d'un mode à l'autre, depuis le port actif. Le différentiel prend le
   port actif (0°) et le premier autre (180°) ; le réseau allume tout le monde
   et garde les phases saisies. */
function antExcPoser(mode){
  const i=ANT.portActif;
  if(mode==="diff"&&ANT.ports.length>1){
    const j=ANT.ports.findIndex((p,k)=>k!==i);
    ANT.ports.forEach(function(p,k){ p.excite=(k===i||k===j); if(p.excite)p.phase=(k===i)?0:180; });
  }else if(mode==="reseau"&&ANT.ports.length>1){
    const etait=antExcMode()==="diff";
    ANT.ports.forEach(function(p){ p.excite=true; if(etait)p.phase=0; });
  }else antPortExciter(i);
}

function antPortAjouter(){
  if(ANT.ports.length>=9)return false;   // MAX_PORTS, openems_modele.py
  const modele=ANT.port;
  const p=antPortNeuf(false);
  /* Les couches et l'impédance du port courant : un second port relie presque
     toujours les mêmes deux couches que le premier, et le retaper serait une
     punition. La POSITION, elle, n'est pas reprise — deux ports au même
     endroit sont un court-circuit, pas un couplage. */
  p.de=modele.de; p.a=modele.a; p.R=modele.R; p.dir=modele.dir;
  p.w=modele.w; p.l=modele.l; p.saisie=modele.saisie; p.cpw=modele.cpw;
  ANT.ports.push(p);
  ANT.portActif=ANT.ports.length-1;
  return true;
}

/* LES CONNECTEURS COURANTS, en millimètres. Ce sont des coaxiaux à 49 – 50 Ω
   de même âme que le connecteur, diélectrique PTFE : la vraie pièce a ses
   propres cotes et sa propre matière, ce modèle n'en garde que l'âme et
   l'impédance — ce que la carte voit. */
const ANT_COAX_TYPES=[
  {id:"sma",  nom:"SMA traversant — âme 1,27 mm", ra:0.635, rb:2.05,  er:2.05},
  {id:"mmcx", nom:"MMCX — âme 0,8 mm",            ra:0.4,   rb:1.3,   er:2.05},
  {id:"ufl",  nom:"U.FL / MHF1 — âme 0,5 mm",     ra:0.25,  rb:0.81,  er:2.05},
  {id:"sonde",nom:"Via ou sonde de test — 0,3 mm",ra:0.15,  rb:0.49,  er:2.05}
];
function antCoaxType(p){
  const k=antKmm();
  const t=ANT_COAX_TYPES.find(t=>Math.abs(p.ra*k-t.ra)<1e-3&&Math.abs(p.rb*k-t.rb)<1e-3&&Math.abs(p.er-t.er)<1e-3);
  return t?t.id:"";
}
function antCoaxPoser(p,id){
  const t=ANT_COAX_TYPES.find(t=>t.id===id), k=antKmm();
  if(!t)return;
  p.ra=+(t.ra/k).toFixed(5); p.rb=+(t.rb/k).toFixed(5); p.er=t.er;
}

/* UN COAXIAL S'ENFILE DANS UNE PASTILLE OU UN PERÇAGE : le clic se recale sur
   le centre le plus proche, à moins d'un millimètre. Au-delà, on garde le
   point cliqué — c'est qu'il n'y a pas de pastille, et on ne devine pas. */
function antCoaxAccrocher(wx,wy){
  const r=1/antKmm();
  let mieux=null;
  const voir=function(x,y){ const d=Math.hypot(x-wx,y-wy); if(d<=r&&(!mieux||d<mieux.d))mieux={x:x,y:y,d:d}; };
  for(const t of (V.modele&&V.modele.percages)||[])voir(t.x,t.y);
  for(const c of V.couches||[])if(c.cuivre)for(const q of c.pads)voir(q.x,q.y);
  return mieux;
}

function antPortRetirer(i){
  if(ANT.ports.length<2)return false;
  const partait=ANT.ports[i].excite;
  ANT.ports.splice(i,1);
  if(partait)ANT.ports[0].excite=true;
  ANT.portActif=Math.min(ANT.portActif,ANT.ports.length-1);
  return true;
}

/* Le document décrit un port. Les champs du coaxial n'y sont que s'il en est
   un : un document qui porterait un rayon d'âme sur un port localisé
   laisserait croire qu'il compte pour quelque chose. */
function antPortDoc(p,i){
  const d={type:p.type||"localise", nom:"port "+(i+1),
           dir:p.dir, x:p.x, y:p.y, w:p.w, l:p.l, ecart:p.ecart,
           R:p.R, de:p.de, a:p.a, excite:!!p.excite, pose:!!p.pose,
           phase:+p.phase||0};
  if(p.type==="coaxial"){
    d.ra=p.ra; d.rb=p.rb; d.er=p.er;
    d.ep_gaine=p.ep_gaine; d.longueur=p.longueur;
  }else if(p.via&&p.dir==="z"){
    /* pas de ligne déclarée : la source est au bout du via, sur une autre couche */
    d.via={percage:p.via.percage, pastille:p.via.pastille, isolement:p.via.isolement};
  }else if(p.ligne_d>0&&p.ligne_w>0){
    /* UN COAXIAL N'EN DÉCLARE PAS : il porte déjà son propre déport de plan
       de référence, ramené à la surface de la carte, et en empiler un second
       reviendrait à compter deux fois. */
    d.ligne={longueur:p.ligne_d, largeur:p.ligne_w};
    // le MSLPort seul : l'essai « maillage » est devenu le défaut, « grossier » n'a servi qu'à la campagne
    if(p.msl===true)d.msl=true;
  }
  /* Deux formes de source expérimentales : la nappe (port vertical étalé
     en travers de la piste) et le port coplanaire à deux bras. Elles ne
     dépendent pas de la ligne déclarée. */
  if(p.type!=="coaxial"){
    if(p.dir==="z"&&(p.nappe==="x"||p.nappe==="y"))d.nappe=p.nappe;
    if(p.dir!=="z"&&p.cpw===true){ d.cpw=true; if(p.ecart2>0)d.ecart2=p.ecart2; }
    if(p.inverse)d.inverse=true;
  }
  return d;
}

/* L'impédance caractéristique d'un coaxial : 60/√εr · ln(b/a). Calculée aussi
   côté page, et pas seulement au serveur, parce qu'elle doit s'afficher
   PENDANT qu'on tape les rayons — un connecteur qui ne fait pas 50 Ω ajoute sa
   désadaptation à celle de l'antenne, et on croit alors corriger l'antenne
   alors qu'on corrige le câble. */
function antCoaxZ0(p){
  if(!(p.ra>0)||!(p.rb>p.ra)||!(p.er>0))return 0;
  return 59.9585/Math.sqrt(p.er)*Math.log(p.rb/p.ra);
}

/* LA DURÉE D'UN CALCUL, CELLE DU SERVEUR (`duree_estimee`,
   python/openems_modele.py). La page en refaisait une à elle — vingt périodes
   à f0 au lieu du garde-fou `nmax` — et le bandeau disait « 87 min » juste
   au-dessus d'un avis qui disait « 3 h 06 ». Le calcul local ne sert plus
   qu'aux modèles d'avant `duree_s` (un projet relu), avec la même formule. */
function antDureeModele(m){
  const e=m&&m.estimation;
  if(!e)return 0;
  if(isFinite(e.duree_s))return e.duree_s;
  return e.cellules*m.arret.nmax/(e.mcps_suppose*1e6);
}

/* Multiplicateur de l'unité de fréquence affichée. */
const ANT_UNITES_F={"Hz":1, "kHz":1e3, "MHz":1e6, "GHz":1e9};
function antKf(){ return ANT_UNITES_F[ANT.uniteF]||1e9; }

/* Millimètres par unité du fichier. Tout ce qui est envoyé au serveur reste
   dans l'unité du fichier — c'est le serveur qui convertit, une fois, et le
   document porte l'unité. */
function antUnite(){ return V.unite==="in"||V.unite==="um" ? V.unite : "mm"; }
function antKmm(){ return V.unite==="in" ? 25.4 : V.unite==="um" ? 1e-3 : 1; }

/* ==========================================================================
   Remise à neuf
   ========================================================================== */
/* Appelée à chaque ouverture de fichier. Elle ne laisse RIEN de la carte
   précédente : garder une sélection de nets d'une autre carte produirait une
   simulation sur des index qui ne désignent plus le même cuivre — une faute
   silencieuse, et la pire espèce. */
function antRaz(){
  /* Le calcul d'avant continue sur le serveur, mais son suivi écrirait ses
     résultats dans la carte qu'on ouvre. */
  if(typeof oeSuiviStop==="function")oeSuiviStop();
  antVieillir();
  ANT.etape=0;
  ANT.nets=new Set();
  ANT.formes=[];
  ANT.netMasse=-1;
  ANT.couches=new Set();
  ANT.ports=[antPortNeuf()]; ANT.portActif=0;
  ANT.posePort=false; ANT.viasSupposes=0; ANT.viaCotes=null;
  if(typeof antPtsRaz==="function")antPtsRaz();
  /* Les revêtements sont désignés par NOM de couche, et un nom ne veut rien
     dire d'une carte à l'autre : « Resist-A » peut être un vernis de 15 µm
     ici et un coverlay de 50 sur la suivante. */
  ANT.revetements={};
  /* LES CHAMPS DU SECOND AXE SONT REMIS AUSSI, et les oublier ne se voyait
     pas : `croise` repartait à `undefined`, donc faux, donc le bloc croisé ne
     s'affichait pas — et le jour où l'on cochait « Croiser » après avoir
     ouvert un second fichier, trois champs de saisie naissaient à
     « undefined ». Un état partiellement remis à neuf est pire qu'un état
     gardé : on ne sait plus lequel des deux on lit. */
  ANT.balayage={actif:false, source:"", nom:"", min:0, max:0, pas:0,
                croise:false, source2:"", min2:0, max2:0, pas2:0,
                points:[], devis:null};
  document.body.classList.remove("pose-port");
  /* LE PANNEAU EST PÉRIMÉ DÈS QUE L'ÉTAT L'EST. `antAssistantRendre` ne
     reconstruit une étape que si elle CHANGE : après une remise à neuf,
     l'étape affichée peut être la même, et ses champs montreraient alors la
     carte d'avant — position du port comprise. Effacer le repère force la
     reconstruction au prochain rendu, quel qu'il soit. */
  /* `dataset` est testé : le banc d'essai (test/banc-interface.js) charge ces
     modules sans navigateur, avec un document en trompe-l'œil. */
  const corpsAssistant=document.getElementById("assistantCorps");
  if(corpsAssistant&&corpsAssistant.dataset)corpsAssistant.dataset.etape="";
  ANT.boite={mx:0,my:0,mz_haut:0,mz_bas:0,pml:8};
  ANT.maillage={res_air:0,res_die:0,tiers:true};
  /* LE GARDE-FOU AUSSI : c'est le septième des champs calculés (`ANT_AUTO`,
     13-assistant.js). Imposé sur une carte, il partait tel quel sur la
     suivante — 5 000 pas demandés pour antenna4c.xml, où ils suffisaient,
     restaient sur P01x274PCB-C.xml, qui en réclame 575 886. Le critère
     d'énergie, lui, est une exigence de précision et non une valeur de la
     carte : il reste. */
  ANT.arret.nmax=0;
  ANT.primitives=[];
  /* Les pièces partent avec la carte, comme les objets d'« Autour » : leur
     position est comptée dans le repère de CETTE carte, et un boîtier posé
     autour d'elle tomberait n'importe où autour de la suivante. */
  ANT.pieces=[];
  ANT.carte3d={position:[0,0,0], rotation:[0,0,0]};
  ANT.dumps.actif=false;
  ANT.modele=null; ANT.refus=null; ANT.tache=null; ANT.resultat=null; ANT.verif=null;

  /* Ce qu'on peut deviner sans rien demander : les couches de cuivre qui
     portent du cuivre, et le net de masse le plus probable. Deviner n'est pas
     décider — tout reste modifiable, et l'assistant dit ce qu'il a supposé. */
  antDevinerCouches();
  antDevinerMasse();
}

/* Les couches de cuivre qui portent quelque chose. Une couche vide dans le
   modèle FDTD ne coûte rien de faux, mais elle encombre la liste. */
function antDevinerCouches(){
  for(const c of V.couches)
    if(c.cuivre && (c.pistes.length||c.plans.length||c.pads.length||c.arcs.length))
      ANT.couches.add(c.i);
}

/* Le net de masse : celui que `ltPreparer` a désigné comme tel sur la plus
   grande couche de plan, à défaut celui dont le nom le dit. */
function antDevinerMasse(){
  let meilleur=-1, aire=0;
  for(const n of V.parNet){
    if(!n||!n.plans.length)continue;
    if(!/^(GND|AGND|DGND|MASSE|VSS|0V|GROUND)/i.test(n.nom))continue;
    let a=0;
    for(const g of n.plans)a+=mdlAirePlan(g);
    if(a>aire){aire=a;meilleur=n.i;}
  }
  if(meilleur<0){
    /* Aucun nom ne le dit : on prend le net qui couvre le plus de surface en
       versements, quel que soit son nom. Sur une carte dont les nets sont
       numérotés, c'est la seule piste qui reste.

       SAUF UN FOURRE-TOUT. Sur un fichier sans connectivité, le plus grand
       versement est dans le sac commun, et le retenir comme masse ferait
       rentrer la carte entière par la porte de derrière — antenne comprise,
       ce qui court-circuite le port. Mieux vaut ne rien deviner : la masse se
       désigne alors au clic, comme le reste. */
    for(const n of V.parNet){
      if(!n||!n.plans.length||antNetFourreTout(n.i))continue;
      let a=0;
      for(const g of n.plans)a+=mdlAirePlan(g);
      if(a>aire){aire=a;meilleur=n.i;}
    }
  }
  ANT.netMasse=meilleur;
}

/* ==========================================================================
   L'antenne, tirée de la sélection de la visionneuse
   ========================================================================== */
/* Un clic sur la carte désigne du cuivre ; `V.sel` le sait déjà. Ce qui suit
   fait le pont : ce que l'utilisateur vient de cliquer devient l'antenne,
   sans qu'il ait à la retrouver dans une liste de trois cents noms. Ctrl+clic
   empile — une antenne coupée par un condensateur d'accord n'est pas un net
   mais deux morceaux. */
function antNetDe(s){
  if(!s)return -1;
  if(typeof s.net==="number"&&s.net>=0)return s.net;
  if(s.o&&typeof s.o.n==="number"&&s.o.n>=0)return s.o.n;
  return -1;
}

/* ==========================================================================
   Les formes désignées, quand le net ne dit rien
   ========================================================================== */
/* LES NOMS QUI NE SONT PAS DES NETS. IPC-2581 n'oblige pas à porter `net` sur
   un `<Set>` ; quand l'attribut manque, le parseur pose « Non-Net »
   (python/ipc2581_parser.py) parce qu'il faut bien ranger le cuivre quelque
   part. Ce n'est pas une connectivité, c'est un fourre-tout : il tient
   l'antenne, la masse et les alimentations dans le même sac. Le retenir comme
   « net de l'antenne » donnerait un modèle où les deux bornes du port sont le
   même conducteur — un S11 propre, et faux. On le reconnaît donc, et on
   retombe sur la forme cliquée, qui elle désigne quelque chose.

   La liste est courte et le restera : un net numéroté (« 12 », « $3 ») EST
   un net — un outil qui numérote sa netlist en déclare quand même une, et le
   prendre pour un fourre-tout casserait la sélection sur les cartes qui vont
   bien. On ne reconnaît que ce qui dit explicitement « pas de net ». */
const ANT_FOURRETOUT=/^(non[-_ ]?net|no[-_ ]?net|nonet|unnamed|noname|none|nc|n\/c)$/i;

function antNetFourreTout(i){
  const n=V.parNet[i];
  return !!n&&ANT_FOURRETOUT.test((n.nom||"").trim());
}

/* La forme du modèle que désigne une entrée de sélection, s'il y en a une.
   Les arcs n'y sont pas : `designer` ne les teste pas non plus — un arc se
   prend par son net, ou par la piste qui le prolonge. */
function antFormeDe(s){
  if(!s)return null;
  if(s.type==="piste"&&s.piste)  return {k:"piste",c:s.piste.c,o:s.piste};
  if(s.type==="plan"&&s.plan)    return {k:"plan", c:s.plan.c, o:s.plan};
  if(s.type==="pad"&&s.pastille) return {k:"pad",  c:s.pastille.c,o:s.pastille};
  if(s.type==="percage"&&s.trou) return {k:"via",  c:-1,o:s.trou};
  return null;
}

function antFormeMeme(a,b){ return !!a&&!!b&&a.k===b.k&&a.o===b.o; }

/* Le libellé d'un jeton. Il dit le genre et la couche, pas un identifiant :
   une piste n'a pas de nom dans le fichier, et en inventer un ne se
   retrouverait nulle part sur la carte. */
function antFormeNom(f){
  const c=(f.c>=0&&V.couches[f.c])?V.couches[f.c].nom:"";
  const ou=c?" · "+c:"";
  if(f.k==="piste")return "piste"+ou;
  if(f.k==="plan") return "versement"+ou;
  if(f.k==="pad")  return "pastille"+(f.o.hote&&f.o.hote.ref?" "+f.o.hote.ref:"")+ou;
  if(f.k==="via")  return "via";
  return "forme";
}

/* Ce que la sélection désigne, rangé en deux tas : les nets quand il y en a
   de vrais, les formes sinon.

   LE TRI SE FAIT ENTRÉE PAR ENTRÉE et non sur l'ensemble. Un clic sur une
   piste nettée suivi d'un Ctrl+clic sur du cuivre sans net doit donner un net
   ET une forme : c'est exactement ce qui a été montré du doigt, et rien
   d'autre. */
function antPriseDeLaSelection(){
  const nets=new Set(), formes=[];
  for(const e of (V.sel||[])){
    const s=e&&e.s;
    if(!s)continue;
    const n=antNetDe(s), f=antFormeDe(s);
    if(n>=0&&!antNetFourreTout(n))nets.add(n);
    else if(f)formes.push(f);
    else if(n>=0)nets.add(n);        // un fourre-tout sans forme vaut mieux que rien
  }
  if(!nets.size&&!formes.length&&V.net>=0)nets.add(V.net);
  return {nets:nets,formes:formes};
}

/* LE CLIC AJOUTE À L'ANTENNE, à l'étape « Le cuivre » : c'est le geste qu'on
   fait naturellement, et l'oubli du bouton « Prendre la sélection » laissait
   un modèle sans antenne. La masse n'entre pas par ce chemin — cliquer le
   plan de masse pour le regarder ne doit pas le souder à l'antenne — et la
   case de l'étape coupe ce raccourci. Rend vrai si quelque chose est entré. */
let ANT_PRISE_DIRECTE=true;
function antPriseDirecte(s){
  if(!ANT_PRISE_DIRECTE||!s||s.type==="composant"||(ANT_ETAPES[ANT.etape]||{}).id!=="cuivre")return false;
  if(typeof CON!=="undefined"&&CON.actif)return false;
  if(typeof wsPlaceOf==="function"&&wsPlaceOf("assistant")==="hidden")return false;
  const n=antNetDe(s), f=antFormeDe(s);
  let pris=false;
  if(n>=0&&n===ANT.netMasse){
    typeof wsHint==="function"&&wsHint("C'est le net de masse : il n'entre pas dans l'antenne.");
    return false;
  }
  if(n>=0&&!antNetFourreTout(n)){ pris=!ANT.nets.has(n); ANT.nets.add(n); }
  else if(f)pris=antAjouterFormes([f])>0;
  if(pris)antMaj(true);
  return pris;
}

/* Ajouter sans doubler : cliquer deux fois la même piste ne doit pas la faire
   entrer deux fois dans le modèle. Renvoie ce qui a réellement été ajouté. */
function antAjouterFormes(liste){
  let n=0;
  for(const f of liste){
    if(ANT.formes.some(g=>antFormeMeme(g,f)))continue;
    ANT.formes.push(f); n++;
  }
  return n;
}

/* ==========================================================================
   Le document envoyé au serveur
   ========================================================================== */
/* C'est LE point de contact avec python/openems_modele.py, et il est décrit
   là-bas clé par clé. Tout y est dans l'unité du fichier ; les fréquences
   sont en hertz, toujours — l'unité choisie dans l'interface est convertie
   ici, une fois, et n'existe plus au-delà. */
function antDocument(){
  const cuivre=antCuivreDuModele();
  return {
    nom:V.fichier||"antenne",
    unite:antUnite(),
    modele_cuivre:ANT.modeleCuivre,
    empilage:antEmpilage(),
    cuivre:cuivre.blocs,
    vias:cuivre.vias,
    ports:ANT.ports.map(antPortDoc),
    bande:{f1:ANT.bande.f1, f2:ANT.bande.f2, n:ANT.bande.n,
           fcible:ANT.bande.fcible},
    boite:{mx:ANT.boite.mx, my:ANT.boite.my,
           mz_haut:ANT.boite.mz_haut, mz_bas:ANT.boite.mz_bas,
           pml:ANT.boite.pml},
    maillage:{res_air:ANT.maillage.res_air, res_die:ANT.maillage.res_die,
              tiers:ANT.maillage.tiers, facteur:ANT.maillage.facteur||0},      // 0 : la maille d'usine (étude de convergence, 52-reference.js)
    arret:{energie:ANT.arret.energie, nmax:ANT.arret.nmax},
    /* LE LOBE COMPLET : douze plans de coupe au lieu de deux, tous les 5°.
       De quoi tendre une surface en 3D autour du produit (14-apercu3d.js). */
    nf2ff:ANT.nf2ff.complet
      ? {actif:ANT.nf2ff.actif, phi:Array.from({length:12},(_,i)=>15*i),
         theta:Array.from({length:73},(_,i)=>-180+5*i)}
      : {actif:ANT.nf2ff.actif},
    pertes:{mode:ANT.pertes.mode, f_kappa:ANT.pertes.f_kappa},
    masse:{cachee:!!ANT.masseCachee},
    primitives:ANT.primitives,
    pieces:(typeof antPiecesDoc==="function")?antPiecesDoc():[],
    carte:{substrat:!!ANT.substratCarte,
           contour:(V.modele&&V.modele.contour&&V.modele.contour.o)||[]},
    dumps:{actif:ANT.dumps.actif, types:ANT.dumps.types.slice(),
           mode:ANT.dumps.mode, region:ANT.dumps.region,
           z:ANT.dumps.z, x:ANT.dumps.x, y:ANT.dumps.y,
           sous_ech:ANT.dumps.sous_ech, f:[ANT.bande.fcible]}
  };
}

/* L'empilage tel que le serveur l'attend : un tableau à plat, conducteurs et
   diélectriques mêlés, dans l'ordre de séquence du fichier. `LT.pile` le
   porte déjà — c'est `ltPreparer()` qui l'a dressé, en tenant compte des
   valeurs saisies à la main dans `V.sur`. On n'a plus qu'à le traduire. */
/* La conductivité que le document DE LA CARTE déclare pour ce conducteur, ou
   zéro. Elle est relue ici, sur `V.modele.empilage`, et non portée par `LT` :
   `ltPreparer()` appartient à la visionneuse, qui évoluera de son côté, et
   cette grandeur ne sert qu'à la simulation. Un fichier IPC-2581 ne la
   déclare jamais — il ne dit pas de quel métal est sa couche —, mais le mode
   conception, lui, la choisit : une antenne sérigraphiée à l'encre argent est
   dix fois plus résistive que du cuivre, et ça se voit sur le rendement. */
function antSigmaDe(nom){
  const t=(V.modele&&V.modele.empilage)||[];
  for(const e of t)
    if(e&&e.nom===nom&&isFinite(e.sigma)&&e.sigma>0)return +e.sigma;
  return 0;
}

/* Les revêtements EXTÉRIEURS de l'empilage, et ce qu'il advient de chacun.

   CE QUI EST « EXTÉRIEUR » SE LIT SUR L'EMPILAGE ET NON SUR LE NOM : est
   extérieur ce qui n'est pas du cuivre et qui n'est pas entre les deux cuivres
   extrêmes. Un fichier qui nomme son masque « L9 » est traité comme celui qui
   le nomme « Resist-A », et un diélectrique intérieur n'est jamais candidat —
   c'est un substrat, il porte le champ.

   LE SERVEUR EST L'AUTORITÉ, ET ON LE RELIT DÈS QU'IL A PARLÉ : `ANT.modele`
   porte la liste qu'il a vraiment appliquée, épaisseurs comprises. Le calcul
   local ci-dessous ne sert qu'avant la première normalisation — sinon la case
   naîtrait vide sur une carte qui a pourtant un vernis. */
const ANT_EP_REVETEMENT=0.05;        /* mm — miroir de EP_REVETEMENT_MM */
/* UNE CARTE DESSINÉE N'A RIEN D'ACCIDENTEL DANS SON EMPILAGE, et c'est toute
   la différence avec une carte importée. Le mode conception ne pose PAS de
   masque d'usine : il le propose, écrit ce qu'il coûte (une fois et demie le
   temps de calcul sur le patch de l'exemple, pour le dernier pour cent de
   résonance) et laisse cocher. Un masque présent là est donc un masque
   demandé, et l'écarter du maillage au motif qu'il est mince reviendrait à
   défaire le choix qu'on vient de faire deux panneaux plus loin. La borne des
   50 µm ne vaut que pour ce qui ARRIVE dans le fichier sans qu'on l'ait
   demandé. */
function antRevetementVoulu(){
  return !!(typeof CON!=="undefined"&&CON.actif);
}
function antRevetementsLocaux(){
  const rangs=[];
  LT.pile.forEach(function(e,i){ if(e.cuivre)rangs.push(i); });
  if(!rangs.length)return [];
  const voulu=antRevetementVoulu();
  const out=[];
  LT.pile.forEach(function(e,i){
    if(e.cuivre||(i>rangs[0]&&i<rangs[rangs.length-1]))return;
    out.push({nom:e.nom, ep:e.ep, er:e.er||0, df:e.df||0,
              garde:voulu||e.ep>ANT_EP_REVETEMENT, choisi:false});
  });
  return out;
}
/* Ce que la page doit DIRE au serveur d'un revêtement : rien quand sa borne
   tombe juste — elle est l'autorité —, un booléen quand la page en sait plus
   qu'elle : une case cochée ici, ou un masque posé exprès en conception. */
function antRevetementGarder(nom,ep){
  if(Object.prototype.hasOwnProperty.call(ANT.revetements,nom))
    return !!ANT.revetements[nom];
  if(antRevetementVoulu()&&!(ep>ANT_EP_REVETEMENT))return true;
  return null;
}
function antRevetements(){
  const m=ANT.modele;
  const par={};
  ((m&&m.revetements)||[]).forEach(function(r){ par[r.nom]=r; });
  /* L'ORDRE VIENT DE `LT.pile` ET NON DU MODÈLE, et ce n'est pas un détail
     d'affichage : le serveur range son empilage du BAS vers le HAUT — il en a
     besoin pour poser ses cotes en z — tandis que le tableau se lit du haut
     vers le bas, comme la feuille du fabricant. Prendre l'ordre du serveur
     ferait sauter les deux lignes de place dès la première réponse. */
  const loc=antRevetementsLocaux();
  const src=loc.length?loc:((m&&m.revetements)||[]);
  /* LA DÉCISION LOCALE PASSE DEVANT CELLE DU MODÈLE : entre le clic sur la
     case et la réponse du serveur il y a un aller-retour, et une case qui se
     décoche toute seule le temps d'une requête est une case qu'on ne croit
     plus. Sur tout le reste — épaisseur retenue, défaut appliqué — c'est le
     serveur qui fait foi dès qu'il a parlé. */
  return src.map(function(r){
    const v=par[r.nom]||r;
    const choisi=Object.prototype.hasOwnProperty.call(ANT.revetements,r.nom);
    return {nom:r.nom, ep:v.ep, er:v.er, df:v.df, choisi:choisi,
            garde:choisi?!!ANT.revetements[r.nom]:!!v.garde};
  });
}

function antEmpilage(){
  const k=1/antKmm();       // LT est en mm, le doc en unité fichier
  const horsCuivre={};
  antRevetementsLocaux().forEach(function(r){ horsCuivre[r.nom]=true; });
  const out=[];
  LT.pile.forEach(function(e,rang){
    if(e.cuivre){
      const cu=LT.cu.find(c=>c.rang===rang);
      const sigma=antSigmaDe(e.nom);
      out.push({nom:e.nom, cuivre:true, seq:rang,
                ep:(cu?cu.ep:e.ep)*k,
                role:cu?cu.role:"signal",
                ...(sigma?{sigma:sigma}:{})});
    }else{
      const d={nom:e.nom, cuivre:false, seq:rang, ep:e.ep*k,
               er:e.er||0, df:e.df||0};
      /* `garder` ne part QUE si la page en sait plus que la borne du serveur :
         une case cochée, ou un masque posé exprès en conception. Envoyer le
         défaut calculé ici ferait deux autorités pour une seule règle, et le
         jour où l'une des deux bouge, la page et le solveur ne modélisent plus
         la même carte. Le serveur ignore la clef sur une couche INTÉRIEURE :
         un substrat ne s'écarte pas, si mince soit-il. */
      if(horsCuivre[e.nom]){
        const g=antRevetementGarder(e.nom,e.ep);
        if(g!==null)d.garder=g;
      }
      out.push(d);
    }
  });
  /* Les intervalles saisis à la main ne sont pas dans `LT.pile` : ils vivent
     dans `LT.gap`, qui les porte entre deux conducteurs. Quand le fichier ne
     déclare aucun diélectrique entre deux cuivres — cas courant d'un empilage
     qui ne liste que ses conducteurs —, la pile n'a rien à offrir et c'est
     l'intervalle saisi qui doit prendre sa place. */
  const out2=[];
  for(let i=0;i<out.length;i++){
    out2.push(out[i]);
    if(!out[i].cuivre)continue;
    const suivant=out[i+1];
    if(!suivant||!suivant.cuivre)continue;         // il y a déjà quelque chose
    const g=LT.gap.find(g=>g.a===out[i].nom&&g.b===suivant.nom);
    if(!g||!(g.t>0))continue;
    out2.push({nom:g.cle, cuivre:false, seq:out[i].seq+0.5,
               ep:g.t*k, er:g.er||0, df:g.df||0});
  }
  return out2;
}

/* ==========================================================================
   Mémoire des réglages
   --------------------------------------------------------------------------
   Une bande, une cible, un mode de cuivre se saisissent une fois et servent
   longtemps : les reperdre à chaque ouverture de fichier serait une punition.
   La SÉLECTION, elle, n'est pas gardée — elle désigne du cuivre par index, et
   ces index ne veulent rien dire sur une autre carte.
   ========================================================================== */
const ANT_CLE="openems-antenne.reglages.v1";

function antReglagesEcrire(){
  try{
    localStorage.setItem(ANT_CLE,JSON.stringify({
      uniteF:ANT.uniteF, bande:ANT.bande, modeleCuivre:ANT.modeleCuivre,
      boite:{pml:ANT.boite.pml}, maillage:{tiers:ANT.maillage.tiers},
      substratCarte:!!ANT.substratCarte,
      arret:ANT.arret, nf2ff:ANT.nf2ff, portR:ANT.port.R,
      pertes:ANT.pertes, dumps:ANT.dumps
    }));
  }catch(e){}
}

function antReglagesLire(){
  let j=null;
  try{ j=JSON.parse(localStorage.getItem(ANT_CLE)||"null"); }catch(e){}
  if(!j||typeof j!=="object")return;
  if(ANT_UNITES_F[j.uniteF])ANT.uniteF=j.uniteF;
  if(j.bande&&j.bande.f1>0&&j.bande.f2>j.bande.f1)Object.assign(ANT.bande,j.bande);
  if(["feuille","pec","volume"].indexOf(j.modeleCuivre)>=0)
    ANT.modeleCuivre=j.modeleCuivre;
  if(j.boite&&j.boite.pml>=4&&j.boite.pml<=20)ANT.boite.pml=j.boite.pml|0;
  if(j.maillage)ANT.maillage.tiers=!!j.maillage.tiers;
  if(typeof j.substratCarte==="boolean")ANT.substratCarte=j.substratCarte;
  if(j.arret)Object.assign(ANT.arret,j.arret);
  if(j.nf2ff){ ANT.nf2ff.actif=!!j.nf2ff.actif; ANT.nf2ff.complet=!!j.nf2ff.complet; }
  if(j.portR>0)ANT.port.R=j.portR;
  if(j.pertes&&(j.pertes.mode==="kappa"||j.pertes.mode==="debye"))
    ANT.pertes={mode:j.pertes.mode, f_kappa:+j.pertes.f_kappa||0};
  if(j.dumps&&typeof j.dumps==="object"){
    /* La SÉLECTION n'est pas gardée — elle désigne du cuivre par index — mais
       les réglages d'enregistrement, si : ce sont des préférences. En
       revanche `actif` repart à faux, pour qu'une carte ouverte demain ne
       remplisse pas un disque sans qu'on l'ait demandé. */
    Object.assign(ANT.dumps, j.dumps, {actif:false});
    if(!Array.isArray(ANT.dumps.types)||!ANT.dumps.types.length)
      ANT.dumps.types=["J"];
  }
}
