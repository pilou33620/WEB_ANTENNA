"use strict";
/* =============================================================================
   Antenne openEMS — 56-interface.js
   L'INTERFACE SIMPLE du mode expert : des menus en haut, les réglages en
   sections à gauche, la vue et « Lancer » au centre, l'essentiel des résultats
   à droite.

   RIEN N'EST REFAIT NI SUPPRIMÉ. Les boutons, les étapes et les panneaux sont
   ceux de la page : ils sont DÉPLACÉS (uiDeplacer), et une marque garde leur
   place. « Interface classique » (menu Outils) remet tout à l'endroit d'avant ;
   le mode client et le téléphone le font d'eux-mêmes (uiSuivre).

   La disposition des panneaux est enregistrée à part : celle de l'interface
   classique n'est jamais touchée. test/banc-interface-simple.js vérifie que
   chaque bouton, chaque étape et chaque panneau garde un chemin.
   ============================================================================= */
const UI_CLE="openems-antenne.interface.v1";
const UI_WS_CLE="openems-antenne.espace-travail.simple.v1";

/* Où vont les boutons de la barre d'outils. */
const UI_MENUS={
  Fichier:["bOuvrir","bJson","bPng","bScript","bEnvCao","bEnv3d"],
  Exemples:["bExemple","bExempleIfa","bExempleReseau","bExemplePorts"],
  Outils:["bConcevoir","bRecherche","bCampagne","bRapport","bAssistant","bModeClient","bInterface"]
};
const UI_AFFICHAGE=["bFit","bFlip","bRefs","bTrous","bPlans"];
const UI_BARRE=["simProgression","bArreter","bLancer"];
const UI_RESTENT=["bProjet","bSaveGit","bWs"];          // toujours visibles en haut

/* Les sections de gauche, et les étapes de l'assistant (ANT_ETAPES) qu'elles montrent.
   Leurs noms restent ceux que citent les messages de l'outil (« étape Autour »…).
   « dessin » est le panneau « Conception », « reseau » le bloc de 29-tableau-s.js. */
const UI_SECTIONS=[
  {id:"antenne",   titre:"Antenne",            onglets:[["dessin","Dessin"],["cuivre","Le cuivre"]]},
  {id:"reseau",    titre:"Réseau d'antennes",  onglets:[["reseau","Ports ensemble"]]},
  {id:"frequence", titre:"Fréquence et port",  onglets:[["bande","La bande"],["port","Les ports"]]},
  {id:"carte",     titre:"Carte et boîtier",   onglets:[["empilage","L'empilage"],["objets","Autour : boîtier…"]]},
  {id:"calcul",    titre:"Calcul",             onglets:[["calcul","Le calcul"],["boite","La boîte, le maillage"]]}
];

/* Ce qui attend derrière « Réglages avancés ». Un bloc qui porte une alerte se montre toujours. */
const UI_AVANCE={
  cuivre:["[data-cch]","#antVias"],
  empilage:["#ltRaz","#antFk","input[name=antCu]"],
  port:["#antRetour","#antPlgd","#antPR"],
  calcul:["#antBalOn:not(:checked)","#antFilsBloc","#bCalcListe"]
};

const UI={on:false, sec:"antenne", onglet:"dessin", etape:-1, modele:null, places:[], plein:null, pret:false,
          pref:Object.assign({classique:false, aide:false, avance:{}}, (function(){
            try{ return JSON.parse(localStorage.getItem(UI_CLE))||{}; }catch(e){ return {}; }
          })())};
function uiGarder(){ try{ localStorage.setItem(UI_CLE,JSON.stringify(UI.pref)); }catch(e){} }

/* La disposition d'usine de l'interface simple, tirée de la classique : tout panneau y est. */
function uiDisposition(usine){
  const L=JSON.parse(JSON.stringify(usine)), vus=["assistant","resultats"];
  L.docks={dockL:350,dockR:310,dockB:220};
  L.order={dockL:["assistant"],dockR:["resultats"],dockB:[]};
  L.hidden=Object.keys(L.panels).filter(id=>vus.indexOf(id)<0);
  L.panels.assistant.last="dockL";
  L.panels.resultats.last="dockR";
  L.panels.journal.collapsed=false;      // on ne l'ouvre ici que pour le lire
  return L;
}

/* ---------- déplacer, et remettre ---------- */
function uiDeplacer(el,cible,avant){
  if(!el)return;
  const marque=document.createComment("place de "+(el.id||el.className));
  el.replaceWith(marque);
  cible.insertBefore(el,avant||null);
  UI.places.push([el,marque]);
}
function uiRemettre(){
  while(UI.places.length){ const p=UI.places.pop(); p[1].replaceWith(p[0]); }
}

/* ---------- les menus ---------- */
function uiMenu(nom,ids,ou){
  const m=document.createElement("div"), b=document.createElement("button"), l=document.createElement("div");
  m.className="uiMenu"; l.className="uiListe"; l.hidden=true;
  b.type="button"; b.className="tb"; b.textContent=nom+" ▾"; b.setAttribute("aria-expanded","false");
  b.onclick=function(){ const o=l.hidden; uiMenusFermer(); l.hidden=!o; b.setAttribute("aria-expanded",String(o)); };
  l.onclick=uiMenusFermer;
  m.append(b,l); ou.appendChild(m);
  ids.forEach(id=>uiDeplacer(aE(id),l));
}
function uiMenusFermer(){
  document.querySelectorAll(".uiMenu").forEach(function(m){
    m.lastChild.hidden=true; m.firstChild.setAttribute("aria-expanded","false");
  });
}

/* ---------- la page ---------- */
function uiMonter(){
  const tools=document.querySelector("body>header .tools");
  const haut=document.createElement("div"); haut.id="uiHaut";
  tools.prepend(haut);
  Object.keys(UI_MENUS).forEach(nom=>uiMenu(nom,UI_MENUS[nom],haut));
  const e=document.createElement("button");
  e.type="button"; e.className="tb"; e.id="uiEnregistrer"; e.textContent="Enregistrer"; e.title="Enregistrer le projet (Ctrl+S)";
  e.onclick=function(){ if(PRJ.dispo&&PRJ.nom)prjEnregistrerGeste(PRJ.nom); else aE("bProjet").click(); };
  aE("bProjet").after(e);

  /* le centre : les vues, l'affichage, et le lancement */
  const barre=document.createElement("div"); barre.id="uiBarre";
  aE("ctr").prepend(barre);
  uiDeplacer(aE("vueHint"),aE("canvasWrap"));
  uiDeplacer(document.querySelector(".vues"),barre);
  const ch=document.createElement("button");
  ch.type="button"; ch.className="vb"; ch.id="uiChamps"; ch.textContent="Champs E / H";
  ch.title="Champ électrique, champ magnétique et courant du dernier calcul, animés"; 
  ch.onclick=()=>wsPlaceOf("champs")==="hidden"?chpOuvrir(true):wsClose("champs");
  aE("bVueMaillage").after(ch);
  uiMenu("Affichage",UI_AFFICHAGE,barre);
  barre.insertAdjacentHTML("beforeend",'<div id="uiLancer"><span id="uiDuree"></span></div>');
  UI_BARRE.forEach(id=>uiDeplacer(aE(id),aE("uiLancer")));

  /* à gauche : les sections */
  const pnl=wsEl.assistant, corps=pnl.querySelector(".pnl-body"), r=document.createElement("div");
  r.id="uiReglages"; r.className="scroll";
  r.innerHTML='<label class="ck uiAide"><input type="checkbox" id="uiAide"'+(UI.pref.aide?" checked":"")+'> Afficher les explications</label>'+
    UI_SECTIONS.map(s=>'<section class="uiSec" data-sec="'+s.id+'"><button type="button" class="uiTete" aria-expanded="false">'+
      '<b>'+s.titre+'</b><span class="uiDit"></span></button><div class="uiFond" hidden>'+
      (s.onglets.length>1?'<div class="uiOnglets">'+s.onglets.map(o=>'<button type="button" class="tb" data-ui="'+o[0]+'">'+o[1]+'</button>').join("")+'</div>':"")+
      '<div class="uiPlace"></div><button type="button" class="tb uiPlus" hidden></button></div></section>').join("");
  corps.prepend(r);
  const dessin=document.createElement("div"); dessin.id="uiDessin";
  uiSec("antenne").querySelector(".uiPlace").appendChild(dessin);
  uiDeplacer(aE("conceptionCorps"),dessin); uiDeplacer(aE("conceptionBarre"),dessin);
  uiDeplacer(aE("assistantCorps"),uiSec("antenne").querySelector(".uiPlace"));
  uiSec("reseau").querySelector(".uiPlace").innerHTML='<div id="uiReseau"><p id="uiReseauDit"></p>'+
    '<button type="button" class="tb on" id="uiTsLancer"></button><div id="uiCombi"></div></div>';
  aE("uiTsLancer").onclick=antLancerTableauS;
  aE("uiAide").onchange=function(){ UI.pref.aide=this.checked; uiGarder(); uiMontrer(); };
  r.addEventListener("click",function(ev){
    const t=ev.target.closest(".uiTete,[data-ui],.uiPlus"); if(!t)return;
    const s=UI_SECTIONS.find(x=>x.id===t.closest(".uiSec").dataset.sec);
    if(t.dataset.ui)uiOuvrir(s.id,t.dataset.ui);
    else if(t.classList.contains("uiPlus")){ UI.pref.avance[UI.onglet]=!UI.pref.avance[UI.onglet]; uiGarder(); uiMontrer(); }
    else uiOuvrir(UI.sec===s.id?null:s.id);
  });

  /* à droite : l'essentiel, au-dessus des résultats complets */
  const res=document.createElement("div"); res.id="uiResume"; res.className="scroll";
  aE("resultats").before(res);
  res.insertAdjacentHTML("beforebegin",'<button type="button" class="tb" id="uiRetour">← Retour à l\'antenne</button>');
  aE("uiRetour").onclick=()=>uiTout(false);
  UI.ro=new ResizeObserver(uiMinis); UI.ro.observe(res);
  UI.mo=new MutationObserver(uiRanger);
  ["assistantCorps","conceptionCorps"].forEach(id=>UI.mo.observe(aE(id),{childList:true}));
}
function uiDemonter(){
  UI.mo.disconnect(); UI.ro.disconnect();
  uiRemettre();
  ["uiHaut","uiEnregistrer","uiBarre","uiChamps","uiReglages","uiResume","uiRetour"].forEach(id=>aE(id).remove());
  aE("assistantCorps").hidden=false;
  document.querySelectorAll(".uiAv,.avOuvert").forEach(e=>e.classList.remove("uiAv","avOuvert"));
}

/* ---------- les sections ---------- */
function uiSec(id){ return document.querySelector('.uiSec[data-sec="'+id+'"]'); }
function uiOuvrir(sec,onglet){
  const s=UI_SECTIONS.find(x=>x.id===sec);
  UI.sec=s?sec:null;
  if(s){
    /* une carte ouverte depuis un fichier n'a pas de dessin : on montre son cuivre */
    UI.onglet=onglet||(sec==="antenne"&&!CON.actif&&V.modele?"cuivre":s.onglets[0][0]);
    const i=ANT_ETAPES.findIndex(e=>e.id===UI.onglet);
    if(i>=0){
      ANT.etape=UI.etape=i;
      if(typeof piloteAntennaEtapeOublier==="function")piloteAntennaEtapeOublier();
      uiMontrer();
      antAssistantRendre(true);
      return;
    }
    if(UI.onglet==="dessin")conPanneauRendre();
  }
  uiMontrer();
}
/* L'étape a changé ailleurs (exemple, projet ouvert, port, Claude) : sa section s'ouvre. */
function uiEtape(){
  UI.etape=ANT.etape; UI.onglet=ANT_ETAPES[ANT.etape].id;
  UI.sec=UI_SECTIONS.find(s=>s.onglets.some(o=>o[0]===UI.onglet)).id;
  uiMontrer();
}
function uiMontrer(){
  const etape=ANT_ETAPES.some(e=>e.id===UI.onglet), corps=aE("assistantCorps");
  UI_SECTIONS.forEach(function(s){
    const el=uiSec(s.id), o=s.id===UI.sec;
    el.classList.toggle("on",o);
    el.querySelector(".uiTete").setAttribute("aria-expanded",String(o));
    el.querySelector(".uiFond").hidden=!o;
    el.querySelectorAll("[data-ui]").forEach(b=>b.classList.toggle("on",o&&b.dataset.ui===UI.onglet));
    if(o&&etape){ const p=el.querySelector(".uiPlace"); if(corps.parentNode!==p)p.appendChild(corps); }
  });
  corps.hidden=!etape;
  aE("uiDessin").hidden=UI.onglet!=="dessin";
  wsEl.assistant.classList.toggle("sansAide",!UI.pref.aide);
  uiRanger();
}

/* Les blocs avancés sont marqués après chaque rendu ; leur bouton dit ce qu'il garde. */
function uiRanger(){
  if(!UI.on)return;
  const noms={};
  [["assistantCorps",aE("assistantCorps").dataset.etape],["conceptionCorps","dessin"]].forEach(function(p){
    const corps=aE(p[0]), id=p[1];
    noms[id]=[];
    corps.classList.toggle("avOuvert",!!UI.pref.avance[id]);
    for(const b of corps.children){
      const av=(id==="dessin"?CON.actif&&!CON.demarrage&&!b.querySelector("[data-con-gabarit]")
                             :(UI_AVANCE[id]||[]).some(q=>b.matches(q)||b.querySelector(q)))
               &&!b.querySelector(".alerte,.av,.manque");
      b.classList.toggle("uiAv",av);
      const l=av&&b.querySelector("label,summary");
      if(l)noms[id].push(l.textContent===""?"":[...l.childNodes].find(n=>n.textContent.trim()).textContent.trim().toLowerCase());
    }
    corps.querySelectorAll("label>small").forEach(s=>{ if(!s.parentNode.title)s.parentNode.title=s.textContent.replace(/\s+/g," ").trim(); });
  });
  if(!UI.sec)return;
  const plus=uiSec(UI.sec).querySelector(".uiPlus"), n=noms[UI.onglet]||[];
  plus.hidden=!n.length;
  plus.textContent=UI.pref.avance[UI.onglet]?"− Masquer les réglages avancés":"+ Réglages avancés : "+n.filter(Boolean).join(", ");
}

/* Une ligne par section : on lit ses réglages sans l'ouvrir. */
function uiDits(){
  const poses=ANT.ports.filter(p=>p.pose).length, n=ANT.ports.length, objets=ANT.primitives.length+ANT.pieces.length;
  const ep=LT.gap.reduce((s,g)=>s+(+g.t||0),0);
  const dits=!V.modele?{}:{
    antenne:CON.actif?(CON.calcul?CON.calcul.titre:CON.elements.length+" forme(s) dessinée(s)")
                     :(ANT.nets.size+ANT.formes.length||"aucun")+" net(s) ou morceau(x) de cuivre",
    reseau:n+" ports",
    frequence:aF(ANT.bande.f1)+" à "+aF(ANT.bande.f2)+" · "+(poses?poses+" port"+(poses>1?"s":""):"port à poser"),
    carte:LT.cu.length+" couches"+(ep>0?", "+aNb(ep,2)+" mm":"")+(objets?" · "+objets+" objet(s) autour":""),
    calcul:"arrêt à "+aNb(ANT.arret.energie,0)+" dB"+(ANT.nf2ff&&ANT.nf2ff.actif?" · rayonnement":"")+(ANT.dumps.actif?" · champs E / H":"")
  };
  UI_SECTIONS.forEach(function(s){
    const el=uiSec(s.id);
    el.querySelector(".uiDit").textContent=dits[s.id]||"";
    /* « Autour » et les étapes du calcul n'ont rien d'obligatoire (antEtapeEtat) */
    el.classList.toggle("aFaire",!!V.modele&&s.onglets.some(o=>["cuivre","empilage","bande","port"].indexOf(o[0])>=0&&
      antEtapeEtat(ANT_ETAPES.findIndex(e=>e.id===o[0]))==="vide"));
  });
  const res=uiSec("reseau");
  res.hidden=n<2&&!antTs();
  aE("uiReseauDit").textContent=n+" ports. Un calcul par port donne tout le tableau S ; ensuite, les phases et la direction du faisceau se règlent ici sans relancer.";
  aE("uiTsLancer").textContent="▶ Lancer les "+n+" calculs";
  if(res.hidden&&UI.sec==="reseau")uiOuvrir("antenne");
}

/* ---------- les résultats ---------- */
/* Rangé sur un côté, le panneau montre l'essentiel ; ailleurs (plein écran, détaché, en bas), tout. */
function uiPlein(){ return !!wsEl.resultats.closest("#floatLayer,#dockB"); }
function uiCombi(){                       // les commandes du réseau : à gauche, sauf en vue complète
  const c=uiPlein()?null:aE("resultats").querySelector(".tsCombi");
  aE("uiCombi").replaceChildren(...(c?[c]:[]));
}
function uiResume(){
  const box=aE("uiResume"), r=antRes();
  const actes='<div class="uiActes"><button type="button" class="tb'+(r?" on":"")+'" data-ui-act="tout"'+(r?"":" disabled")+'>Toutes les courbes</button>'+
    '<button type="button" class="tb" data-ui-act="champs">Champs E / H</button>'+
    '<button type="button" class="tb" data-ui-act="rapport">Rapport</button>'+
    '<button type="button" class="tb" data-ui-act="journal">Journal du calcul</button></div>';
  if(!r)box.innerHTML='<p class="uiNote">Pas encore de résultat. Réglez l\'antenne à gauche, puis « Lancer le calcul ».</p>'+actes;
  else{
    const reso=antResonance(r), ok=reso.reelle||r.f0==null, bp=antBandePassante(r), nf=r.nf2ff, vu=antNfVu(r), bal=antBal(), ts=antTs();
    const l=(nom,v)=>'<div><span>'+nom+'</span><b>'+v+'</b></div>';
    box.innerHTML='<div class="uiGros'+(ok?"":" ko")+'">'+(ok?aF(r.f0):"Pas de résonance")+'</div>'+
      '<p class="uiNote">'+(ok?"fréquence de résonance · visée : "+aF(ANT.bande.fcible):"le S₁₁ ne descend pas assez")+
        (bal?"<br>balayage : point "+(ANT_BAL_POINT+1)+" sur "+bal.points.length:"")+
        (ts?"<br>tableau S : port "+ts.ports[antTsColonne(ts)].n+" alimenté":"")+'</p>'+
      antVerdictTexte(r,bp,nf)+
      '<button type="button" class="uiMini" data-ui-ong="s11" title="Ouvrir la courbe S₁₁"><span>S₁₁</span><canvas id="uiS11"></canvas></button>'+
      (vu&&vu.e_norm&&vu.e_norm.length?'<button type="button" class="uiMini" data-ui-ong="ff" title="Ouvrir le diagramme de rayonnement"><span>Rayonnement</span><canvas id="uiFf"></canvas></button>':"")+
      '<div class="uiCles">'+l("S₁₁ au creux",aNb(r.s11_min_db,1)+" dB")+
        l("Bande à −10 dB",bp.existe?aNb(bp.largeur/1e6,0)+" MHz":"aucune")+
        l("Impédance",aNb(r.z0_re,0)+(r.z0_im>=0?" + ":" − ")+aNb(Math.abs(r.z0_im),0)+"j Ω")+
        (nf&&nf.dmax_dbi!=null?l("Directivité",aNb(nf.dmax_dbi,1)+" dBi"):"")+
        (ok&&nf&&nf.gain_dbi!=null?l("Gain",aNb(nf.gain_dbi,1)+" dBi"):"")+
        (ok&&nf&&nf.rendement!=null?l("Rendement",aNb(100*nf.rendement,0)+" %"):"")+
      '</div>'+actes;
  }
  const act={tout:()=>uiTout(), champs:()=>chpOuvrir(true), rapport:()=>aE("bRapport").click(), journal:()=>wsReveler("journal")};
  box.querySelectorAll("[data-ui-act]").forEach(b=>b.onclick=act[b.dataset.uiAct]);
  box.querySelectorAll("[data-ui-ong]").forEach(b=>b.onclick=function(){ ANT_ONGLET=b.dataset.uiOng; antResultatsRendre(); uiTout(); });
  uiMinis();
}
function uiTout(voir){ if((voir!==false)!==uiPlein())wsToggleMaximize("resultats"); }
function uiMinis(){
  const r=UI.on&&antRes();
  if(!r)return;
  const trace=function(id,H,f){
    const cv=aE(id), W=cv?cv.parentNode.clientWidth-2:0;
    if(W<60)return;
    const dpr=Math.min(2,window.devicePixelRatio||1);
    cv.style.width=W+"px"; cv.style.height=H+"px"; cv.width=Math.round(W*dpr); cv.height=Math.round(H*dpr);
    const c=cv.getContext("2d"); c.setTransform(dpr,0,0,dpr,0,0); f(c,W,H);
  };
  /* le tracé lit l'onglet, le zoom et la sonde de la vue complète : la vignette a les siens */
  const o=ANT_ONGLET, etat=ANT_COURBE_ETAT;
  try{
    ANT_COURBE_ETAT=Object.assign({},etat,{vignette:true,survol:false,m1:null,m2:null,zoom:null});
    ANT_ONGLET="s11";
    trace("uiS11",130,(c,W,H)=>antCartesien(c,W,H,r.f,antSeries(r)));
    trace("uiFf",220,(c,W,H)=>antFfDessiner(c,W,H,antNfVu(r)));
  }finally{ ANT_ONGLET=o; ANT_COURBE_ETAT=etat; }
}

/* ---------- le passage d'une interface à l'autre ---------- */
function uiPoser(on){
  if(on===UI.on)return;
  UI.on=on;
  document.body.classList.toggle("simple",on);
  const p=wsEl.assistant, nom=on?"Réglages":"Assistant";
  p.dataset.title=nom; p.querySelector(".pnl-title").textContent=nom;
  aE("bInterface").textContent=on?"Interface classique":"Interface simple";
  if(on)uiMonter(); else uiDemonter();
  WS_KEY=on?UI_WS_CLE:UI.usineCle;
  WS_CONFIG.layout=on?uiDisposition(UI.usine):UI.usine;
  WS=wsDefault(); wsLoad(); wsApply(false);
  if(on&&WS.panels.resultats.maximized)uiTout(false);      // la page se rouvre sur l'antenne, pas sur les courbes
  if(on){ UI.etape=ANT.etape; if(V.modele)uiEtape(); else uiOuvrir("antenne"); }
  antResultatsRendre();
  antAssistantRendre(true);
}
/* Le mode client et le téléphone ont leur propre page : ils reprennent celle d'origine. */
function uiSuivre(){
  const c=document.body.classList;
  uiPoser(!UI.pref.classique&&!c.contains("client")&&!c.contains("tel"));
}

/* Les rendus de la page préviennent l'interface, comme 28-projet.js le fait déjà pour `wsShow`. */
function uiInit(){
  UI.usine=WS_CONFIG.layout; UI.usineCle=WS_KEY;
  const etapes=antEtapesRendre, boutons=antBoutonsEtat, res=antResultatsRendre, courbe=antCourbeDessiner,
        poser=wsApply, montrer=wsShow, mode=cliMode;
  antEtapesRendre=function(){
    etapes();
    if(!UI.on)return;
    const neuve=V.modele!==UI.modele;
    UI.modele=V.modele;
    if(ANT.etape!==UI.etape)uiEtape();
    /* un fichier vient de s'ouvrir : l'onglet « Dessin » n'a rien à montrer, le cuivre si */
    else if(neuve&&V.modele&&!CON.actif&&UI.sec==="antenne"&&UI.onglet==="dessin")uiOuvrir("antenne");
    uiDits();
  };
  antBoutonsEtat=function(){
    boutons();
    if(!UI.on)return;
    const l=aE("bLancer"), d=aE("uiDuree");
    if(l.textContent==="▶ Lancer")l.textContent="▶ Lancer le calcul";
    aE("uiTsLancer").disabled=l.disabled;
    d.className=ANT.refus?"ko":"";
    d.textContent=!V.modele||l.textContent[0]==="⏳"?"":ANT.refus?"À corriger":ANT.modele?"≈ "+antDuree(antDureeModele(ANT.modele)):"vérification…";
    d.title=ANT.refus?ANT.refus.message:"Durée estimée du calcul";
  };
  antResultatsRendre=function(){ res(); if(UI.on){ uiCombi(); uiResume(); } };
  antCourbeDessiner=function(){ courbe(); if(UI.on)uiMinis(); };
  wsApply=function(save){
    /* « Conception » vit dans la section Antenne : l'ouvrir, c'est ouvrir la section */
    if(UI.on&&wsPlaceOf("conception")!=="hidden"){
      wsPluck("conception"); WS.hidden.push("conception");
      if(wsPlaceOf("assistant")==="hidden"){ wsPluck("assistant"); WS.order.dockL.unshift("assistant"); }
      WS.panels.assistant.collapsed=false;
      uiOuvrir("antenne","dessin");
    }
    poser(save);
    if(UI.on&&UI.plein!==uiPlein()){ UI.plein=uiPlein(); antResultatsRendre(); }
  };
  wsShow=function(id){ const x=montrer.apply(this,arguments); if(UI.on&&id==="assistant")uiEtape(); return x; };
  cliMode=function(m){ if(m==="client")uiPoser(false); mode(m); };
  aE("bInterface").onclick=function(){ UI.pref.classique=UI.on; uiGarder(); uiSuivre(); };
  document.addEventListener("pointerdown",function(e){ if(!e.target.closest(".uiMenu"))uiMenusFermer(); });
  document.addEventListener("keydown",function(e){ if(e.key==="Escape")uiMenusFermer(); });
  new MutationObserver(uiSuivre).observe(document.body,{attributes:true,attributeFilter:["class"]});
  uiSuivre();
}
window.addEventListener("DOMContentLoaded",uiInit);
