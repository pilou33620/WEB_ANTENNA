"use strict";
/* =============================================================================
   Antenne openEMS — 46-client.js
   LE MODE CLIENT : la recherche d'antenne (40 … 45) menée en cinq étapes, dans
   une page allégée. Même page, même état : `?mode=client` dans l'adresse, et
   `body.client` que css/client.css lit pour cacher les outils experts.

     1 Le produit   la carte, son empilage, le boîtier et la pile
     2 La zone      où l'antenne peut aller
     3 Le besoin    bande, S11, efficacité, directivité, technologies
     4 La recherche effort, lancement, suivi
     5 Le résultat  verdict par critère, rapport, 3D, courbes

   RIEN N'EST REFAIT ICI. Les étapes 2 à 4 montrent le panneau #recherche de
   40-cahier.js, bloc par bloc ; l'étape 1 ouvre l'assistant sur ses étapes
   « empilage » et « objets » ; l'étape 5 lit RECH.etat. On passe d'un mode à
   l'autre sans rien perdre : le client saisit, l'expert reprend.

   Les panneaux : le mode client a sa disposition à lui, tenue en mémoire
   (wsSave ne l'écrit pas) ; celle de l'expert est rendue telle quelle au retour.
   ============================================================================= */
const CLI={etape:1, sous:null, courbes:false, fini:false, ws:null, haut:"", bas:""};
const CLI_ETAPES=["Le produit", "La zone", "Le besoin", "La recherche", "Le résultat"];

function cliActif(){ return document.body.classList.contains("client"); }

/* L'état des cinq étapes : "faite", "cours" ou "vide". Un repère, pas un verrou. */
function cliEtats(){
  const carte=!!(typeof V!=="undefined"&&V&&V.modele), zone=carte&&!!RECH.zone;
  const e=RECH.etat, fini=!!(e&&e.phase==="fini");
  return [carte?"faite":"vide", zone?"faite":"vide", zone&&!rechSpecErreurs().length?"faite":"vide",
          rechEnCours()?"cours":fini?"faite":"vide", fini?"faite":"vide"];
}

/* Le verdict d'une recherche finie : le retenu, jugé sur la carte réelle quand
   elle a été simulée, sinon sur la carte équivalente. null tant que rien n'est fini.
   Feu : vert tenu, orange manqué de moins de 1 dB, rouge manqué ou non mesuré,
   gris sans limite demandée. */
function cliVerdict(e){
  if(!e||e.phase!=="fini")return null;
  const m=e.finalistes[e.meilleur];
  if(!m||!m.complet)return {nom:null, conforme:false, reelle:false, lignes:[]};
  const v=e.reelle&&!e.reelle.erreur&&e.reelle.ecarts?e.reelle:null, f=v||m.complet;
  return {nom:m.cand.nom||m.cand.id, techno:m.cand.techno||"", conforme:!!f.conforme, reelle:!!v,
          lignes:(f.ecarts||[]).map(x=>({critere:x.critere, voulu:x.voulu, obtenu:x.obtenu,
            feu:x.voulu==null?"gris":x.ok?"vert":x.obtenu!=null&&x.marge_db>=-1?"orange":"rouge"}))};
}

const cliNb=v=>v==null?"–":(+v).toFixed(1).replace(".", ",");

function cliLigne(feu, titre, etat, act, libelle, bloque){
  return '<div class="cliLigne"><i class="cliFeu '+feu+'"></i><div><b>'+titre+"</b><small>"+rechEsc(etat)+"</small></div>"+
         '<button class="tb'+(CLI.sous===act?" on":"")+'" data-cli-act="'+act+'"'+(bloque?" disabled":"")+">"+libelle+"</button></div>";
}

function cliCorps(et){
  const carte=et[0]==="faite";
  if(CLI.etape===1){
    const b=rechCarteBoite(), n=ANT.pieces.length;
    return "<p>Donnez le produit : la carte d'abord, puis ce qui l'entoure.</p>"+
      cliLigne(carte?"vert":"gris", "La carte électronique", carte?(V.fichier||"carte chargée")+(b?" — "+rechArr(b.x2-b.x1)+" × "+rechArr(b.y2-b.y1)+" mm":""):
               "Fichier IPC-2581 (.xml, .cvg, .zip)", "ouvrir", carte?"Changer…":"Ouvrir…")+
      cliLigne(carte?"vert":"gris", "L'empilage (stack-up)", carte?"Lu dans le fichier : épaisseurs, permittivités et pertes à vérifier":
               "Après la carte", "empilage", "Vérifier", !carte)+
      cliLigne(n?"vert":"gris", "Le boîtier et la pile", n?n+" pièce(s) : "+ANT.pieces.map(p=>p.nom).join(", "):
               "Facultatif — STEP ou STL, une matière par pièce", "objets", n?"Modifier":"Ajouter", !carte);
  }
  if(CLI.etape===2)return "<p>Dessinez sur la carte le rectangle où l'antenne peut aller : il doit toucher un bord. "+
    "Pour une antenne en volume (fil, FPC, patch…), donnez une hauteur, ou tirez la face du dessus dans la vue 3D.</p>";
  if(CLI.etape===3)return "<p>Choisissez le protocole, ce que l'antenne doit tenir, et les technologies permises.</p>";
  if(CLI.etape===4)return "<p>Réglez l'effort, puis lancez : essais rapides, simulations complètes des meilleurs, "+
    "vérification sur la carte réelle.</p>";
  const v=cliVerdict(RECH.etat);
  if(!v)return "<p>Pas encore de résultat : lancez la recherche à l'étape 4.</p>";
  if(!v.nom)return '<div class="cliVerdict ko"><b>Aucune antenne trouvée</b><span>Aucun candidat n\'a rendu de résultat exploitable : '+
    "agrandissez la zone ou permettez d'autres technologies.</span></div>";
  return '<div class="cliVerdict '+(v.conforme?"ok":"ko")+'"><b>Antenne retenue : '+rechEsc(v.nom)+"</b><span>"+
      (v.conforme?"✔ Conforme au cahier des charges":"✘ La plus proche du cahier des charges — elle ne le tient pas en entier")+
      "</span><small>Jugée sur la carte "+(v.reelle?"réelle":"équivalente (vérification sur la carte réelle non faite)")+"</small></div>"+
    '<ul class="cliCriteres">'+v.lignes.map(l=>'<li><i class="cliFeu '+l.feu+'"></i><span>'+rechEsc(l.critere)+"</span><b>"+
      (l.obtenu==null?"non mesuré":cliNb(l.obtenu))+"</b><small>"+(l.voulu==null?"sans limite":"demandé "+cliNb(l.voulu))+"</small></li>").join("")+"</ul>"+
    '<div class="cliActions"><button class="tb on" data-cli-act="rapport">📄 Rapport complet</button>'+
      '<button class="tb" data-cli-act="v3d">🧊 Vue 3D du produit</button>'+
      '<button class="tb'+(CLI.courbes?" on":"")+'" data-cli-act="courbes">📈 Courbes détaillées</button></div>';
}

function cliRendre(){
  const box=document.getElementById("client");
  if(!box||!cliActif())return;
  const et=cliEtats(), fini=et[4]==="faite";
  // la recherche vient de finir sous les yeux : on passe au résultat
  if(fini&&!CLI.fini&&CLI.etape===4){ CLI.etape=5; cliPanneaux(); }
  CLI.fini=fini;
  document.body.dataset.cli=CLI.etape;
  // la carte équivalente d'un essai rouvre le panneau de dessin : pas ici
  cliPanneau("conception", false);
  const haut='<div class="cliTete"><b>Recherche d\'antenne</b><button class="tb mini" data-cli-act="expert" '+
      'title="Retrouver tous les outils ; rien n\'est perdu">Mode expert</button></div><ol class="cliPas">'+
    CLI_ETAPES.map((t, i)=>'<li><button class="'+et[i]+(i+1===CLI.etape?" on":"")+'" data-cli-pas="'+(i+1)+'"><i>'+
      (et[i]==="faite"?"✓":et[i]==="cours"?"…":i+1)+"</i>"+t+"</button></li>").join("")+"</ol>"+
    '<div class="cliCorps"><h3>'+CLI.etape+". "+CLI_ETAPES[CLI.etape-1]+"</h3>"+cliCorps(et)+"</div>";
  const bas='<button class="tb" data-cli-act="prec"'+(CLI.etape===1?" disabled":"")+">← Précédent</button>"+
    '<button class="tb on" data-cli-act="suiv"'+(CLI.etape===5?" disabled":"")+">Suivant →</button>";
  // refait seulement quand il change : un bouton ne disparaît pas sous le clic
  if(haut!==CLI.haut)box.querySelector("#cliHaut").innerHTML=CLI.haut=haut;
  if(bas!==CLI.bas)box.querySelector("#cliBas").innerHTML=CLI.bas=bas;
}

/* Les panneaux de l'étape : l'assistant à l'étape 1 (empilage, pièces), les courbes à la 5. */
function cliPanneau(id, voir){
  const la=wsPlaceOf(id)!=="hidden";
  if(voir&&!la)wsReveler(id);
  else if(!voir&&la)wsMove(id, "hidden");
}
function cliPanneaux(){
  cliPanneau("assistant", CLI.etape===1&&!!CLI.sous);
  cliPanneau("resultats", CLI.etape===5&&CLI.courbes);
}

function cliClic(ev){
  const b=ev.target.closest("[data-cli-pas],[data-cli-act]");
  if(!b||b.disabled)return;
  const a=b.dataset.cliAct;
  if(b.dataset.cliPas)CLI.etape=+b.dataset.cliPas;
  else if(a==="prec"||a==="suiv")CLI.etape=Math.min(5, Math.max(1, CLI.etape+(a==="suiv"?1:-1)));
  else if(a==="expert"){ cliMode("expert"); return; }
  else if(a==="ouvrir")document.getElementById("bOuvrir").click();
  else if(a==="empilage"||a==="objets"){
    CLI.sous=CLI.sous===a?null:a;
    if(CLI.sous){ ANT.etape=ANT_ETAPES.findIndex(e=>e.id===a); antAssistantRendre(true); }
  }
  else if(a==="rapport")try{ rechRapportOuvrir(); }catch(err){ wsHint(String(err&&err.message||err)); }
  else if(a==="v3d")document.getElementById("bVue3d").click();
  else if(a==="courbes")CLI.courbes=!CLI.courbes;
  cliPanneaux();
  cliRendre();
  rechRendre();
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
        col.innerHTML='<div id="cliHaut"></div><div id="cliRech"></div><div id="cliBas"></div>';
        col.onclick=cliClic;
        document.querySelector("header").after(col);
      }
      CLI.ws=WS;
      WS=wsDefault();
      WS.hidden=Object.keys(WS.panels); WS.floats=[];
      WS_DOCKS.forEach(k=>WS.order[k]=[]);
      document.body.classList.add("client");
      rechOuvrir();
      col.querySelector("#cliRech").appendChild(document.getElementById("recherche"));
      const et=cliEtats();
      CLI.etape=et[4]==="faite"?5:et[3]==="cours"?4:et.indexOf("vide")+1;
      CLI.sous=null; CLI.courbes=false; CLI.fini=et[4]==="faite";
    }else{
      WS=CLI.ws; CLI.ws=null;
      document.body.classList.remove("client");
      delete document.body.dataset.cli;
      const r=document.getElementById("recherche");
      document.body.appendChild(r);
      r.querySelector("[data-rech-fermer]").click();
    }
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
    '<button data-m="client"><b>🎯 Trouver une antenne pour un produit</b><span>Mode client — cinq étapes guidées : '+
      "le produit, la zone d'antenne, le besoin, la recherche, le résultat.</span></button>"+
    '<button data-m="expert"><b>🛠 Concevoir et simuler une antenne</b><span>Mode expert — tous les outils : '+
      "dessin, réglages du solveur, maillage, campagnes.</span></button>"+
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
  else if(m!=="expert"&&!/[?&]tuto\b/.test(location.search)&&!rechEnCours())cliChoix();
  // shortcut: l'état (carte ouverte, pièce ajoutée, recherche finie) est relu chaque seconde, faute d'événements communs ; à brancher sur eux si la page en gagne
  setInterval(cliRendre, 1000);
});
