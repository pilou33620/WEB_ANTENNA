"use strict";
/* =============================================================================
   Antenne openEMS — 35-fils.js
   Les fils de calcul d'openEMS, et le banc de vitesse qui dit combien en mettre.

     POST /api/openems/fils?n=N      règle le poste (0 : auto — le meilleur au banc)
     POST /api/openems/moteur?cpu=1  demande le moteur rapide d'openEMS (0 : l'habituel)
     POST /api/openems/banc/lancer   la même antenne d'essai, un essai par nombre de fils

   POURQUOI CE RÉGLAGE EXISTE. Laissé à lui-même, openEMS part d'UN fil et en
   ajoute un tant que la vitesse monte ; le tâtonnement s'arrête souvent à deux
   ou trois, quel que soit le nombre de cœurs. Une carte de 10,8 millions de
   cellules a ainsi tourné à 7 % du processeur pendant des heures.

   POURQUOI UN BANC ET NON « TOUS LES CŒURS ». Le FDTD est borné par la
   mémoire : chaque pas relit tout le maillage pour très peu de calcul. Passé
   quelques fils, un de plus ne fait que disputer la bande passante aux autres
   — sur un poste à dix cœurs, huit fils allaient plus vite que douze. Le bon
   nombre dépend de la machine ; il se mesure en une à deux minutes.

   LE BANC PASSE TOUT SEUL AU DÉMARRAGE DU SERVEUR, et « Auto » vaut son
   meilleur nombre : exemples, conception et balayages partent avec les bons
   fils sans qu'on ait rien choisi. La page ne l'a pas lancé, mais elle le
   suit dès qu'elle le voit dans l'état du serveur (`antFilsReprendre`). Une
   simulation lancée pendant qu'il tourne l'interrompt ; le banc précédent
   reste alors en vigueur.

   LE RÉGLAGE APPARTIENT AU POSTE, pas à l'antenne : le serveur le range dans
   ses réglages, comme le débit mesuré, et il vaut pour tous les projets.

   LE BANC N'EMPRUNTE PAS ANT.tache. Il la remplacerait, et avec elle le
   dernier calcul, son journal et ses résultats : on perdrait l'antenne pour
   avoir chronométré la machine. Il a donc son suivi à lui, ici.
   ============================================================================= */

const ANT_FILS={tache:null, suivi:0};

function antFilsEtat(){
  return (ANT.etatServeur&&ANT.etatServeur.fils)||null;
}

/* Les mesures du banc, en nombres : celles du banc qui tourne si c'est le
   cas — la table se remplit sous les yeux —, sinon celles du dernier banc
   rangé sur ce poste. */
function antFilsMesures(){
  const t=ANT_FILS.tache;
  const brut=(t&&t.banc&&Object.keys(t.banc.mesures||{}).length)
    ? t.banc.mesures
    : ((antFilsEtat()||{}).banc||{});
  const out=[];
  for(const k in brut){
    const f=parseInt(k,10), v=Number(brut[k]);
    if(f>0&&isFinite(v))out.push({fils:f, mcps:v});
  }
  return out.sort((a,b)=>a.fils-b.fils);
}

/* Même règle que openems_modele.banc_meilleur : à 3 % près, le plus petit
   nombre gagne — l'écart est dans le bruit, et un fil de moins laisse un
   cœur au reste du poste. */
function antFilsMeilleur(mes){
  if(!mes.length)return 0;
  const top=Math.max.apply(null,mes.map(m=>m.mcps));
  return Math.min.apply(null,mes.filter(m=>m.mcps>=0.97*top).map(m=>m.fils));
}

function antFilsEnCours(){
  const t=ANT_FILS.tache;
  return !!(t&&(t.etat==="calcule"||t.etat==="prepare"));
}

function antFilsHtml(){
  const e=ANT.etatServeur;
  const f=antFilsEtat();
  if(!e||!e.lancer||!f)return "";
  const mes=antFilsMesures();
  const best=antFilsMeilleur(mes);
  const parFils={};
  mes.forEach(m=>{ parFils[m.fils]=m.mcps; });

  /* Le menu va jusqu'au nombre de cœurs logiques, et pas plus loin : au-delà,
     deux fils se partagent un cœur, et la mesure l'a déjà dit. Un réglage
     rangé plus haut (poste changé depuis) reste proposé, pour qu'on le voie. */
  const n=Math.max(f.coeurs||1, f.regle||0);
  const auto=f.effectif&&!f.regle
    ? "Auto — "+f.effectif+" fil"+(f.effectif>1?"s":"")+", le meilleur au banc"
    : (f.effectif ? "Auto — le meilleur au banc ("+f.meilleur+" fils)"
                  : "Auto — openEMS tâtonne (banc pas encore passé)");
  let opts='<option value="0"'+(f.regle===0?" selected":"")+'>'+auto+'</option>';
  for(let i=1;i<=n;i++){
    const v=parFils[i];
    opts+='<option value="'+i+'"'+(f.regle===i?" selected":"")+'>'+i+' fil'+(i>1?"s":"")+
      (v!=null?" — "+aNb(v,0)+" MC/s au banc":"")+(i===best?"  ★ le plus rapide":"")+
      '</option>';
  }

  const encours=antFilsEnCours();
  const t=ANT_FILS.tache;
  const calcul=ANT.tache&&(ANT.tache.etat==="calcule"||ANT.tache.etat==="prepare");
  const essais=(t&&t.banc&&t.banc.essais)||f.essais||[];

  return `
<div class="champ" id="antFilsBloc">
  <label>Fils de calcul
    <small>Combien de cœurs openEMS emploie. En « Auto », c'est le nombre le
    plus rapide au banc de vitesse, qui passe tout seul au démarrage du
    serveur. Ce poste a <b>${f.coeurs}</b> cœurs logiques ; le calcul étant
    borné par la mémoire, le plus rapide est rarement « tous ».</small></label>
  <div class="champ ligne">
    <span><select id="antFils">${opts}</select></span>
    <button class="tb" id="bBanc"${encours||calcul?" disabled":""}
      title="${calcul?"Un calcul tourne : le banc le mesurerait en même temps que le poste.":
               "Un patch 2,45 GHz de 600 000 cellules, un essai par nombre de fils."}">
      ${encours?"⏳ Banc en cours…":"⏱ Mesurer la vitesse du poste"}</button>
    ${best&&best!==(f.regle||f.effectif)&&!encours?'<button class="tb on" id="bFilsBest">Appliquer '+best+' fils</button>':""}
  </div>
  ${antFilsTableHtml(mes,best,essais,f.regle)}
  ${t&&t.etat==="arrete"?'<p class="note">Banc interrompu : '+aEsc(t.detail||"arrêté")+'</p>':""}
  ${t&&t.etat==="echoue"?'<p class="note alerte">Le banc a échoué : '+aEsc(t.detail||"voir le journal du serveur")+'</p>':""}
  <p class="note">${antFilsNote(mes,best)}</p>
  <label class="rd"><input type="checkbox" id="antMoteurCpu"${f.moteur_cpu?" checked":""}${f.moteur_cpu_dispo&&!encours?"":" disabled"}>
    Moteur rapide d'openEMS (expérimental)
    <small>${f.moteur_cpu_dispo
      ? "Plusieurs fois plus rapide. Le banc repasse quand on le change : le bon nombre de fils n'est pas le même."
      : "Votre openEMS ("+aEsc((e.solveur||{}).version||"?")+") ne le propose pas. Pour l'installer, outil fermé : sous Windows, double-clic sur scripts\\openems_windows.cmd ; sur Mac, ./scripts/openems_mac.sh installer."}</small></label>
</div>`;
}

/* LA TABLE DIT LE RAPPORT, PAS SEULEMENT LA VITESSE. Le banc est une vraie
   antenne, mais pas la vôtre : une autre carte, un champ lointain, et le
   chiffre absolu change. Ce qui se transporte, c'est le gain d'un réglage
   sur l'autre : c'est lui qu'on écrit en gros. */
function antFilsTableHtml(mes,best,essais,regle){
  if(!mes.length&&!antFilsEnCours())return "";
  const top=Math.max(1,...mes.map(m=>m.mcps));
  const un=(mes.find(m=>m.fils===1)||{}).mcps||0;
  const faits={};
  mes.forEach(m=>{ faits[m.fils]=m; });
  const lignes=(antFilsEnCours()?essais:mes.map(m=>m.fils)).map(fl=>{
    const m=faits[fl];
    if(!m)return '<div class="fils-l attente"><span class="fils-n">'+fl+'</span>'+
                 '<span class="fils-barre"><i style="width:0"></i></span>'+
                 '<span class="fils-v">…</span><span class="fils-g"></span></div>';
    return '<div class="fils-l'+(fl===best?" best":"")+(fl===regle?" regle":"")+'">'+
      '<span class="fils-n">'+fl+'</span>'+
      '<span class="fils-barre"><i style="width:'+(100*m.mcps/top).toFixed(1)+'%"></i></span>'+
      '<span class="fils-v">'+aNb(m.mcps,0)+' MC/s</span>'+
      '<span class="fils-g">'+(un?"×"+aNb(m.mcps/un,2):"")+'</span></div>';
  }).join("");
  return '<div class="fils-banc">'+
    '<div class="fils-l tete"><span class="fils-n">fils</span><span class="fils-barre"></span>'+
    '<span class="fils-v">antenne d\'essai</span><span class="fils-g">vs 1 fil</span></div>'+
    lignes+'</div>';
}

function antFilsNote(mes,best){
  const f=antFilsEtat()||{};
  if(antFilsEnCours())
    return ((ANT_FILS.tache.banc||{}).auto
             ? "Le banc du démarrage tourne : une antenne d'essai, un nombre de fils "+
               "différent à chaque essai, une à deux minutes. Lancer une simulation "+
               "l'interrompt — le banc précédent sert alors."
             : "Le banc tourne : une antenne d'essai, le même nombre de pas, un nombre de fils "+
               "différent à chaque essai. Une à deux minutes ; ne lancez rien d'autre "+
               "entre-temps, cela fausserait les mesures.");
  if(!mes.length)
    return "Jamais mesuré sur ce poste. Le banc dure une à deux minutes et dit "+
           "quel nombre de fils va le plus vite <b>ici</b> — ce n'est pas le même "+
           "sur un portable et sur une station.";
  let t="Les valeurs sont celles d'une antenne d'essai (patch 2,45 GHz, sans champ lointain) : "+
        "c'est le <b>rapport</b> entre deux réglages qui vaut pour vos calculs. "+
        "La durée annoncée plus haut est ramenée au réglage choisi.";
  if(f.regle===0&&f.effectif)
    t+=" En « Auto », les calculs partent avec <b>"+f.effectif+" fils</b>, le "+
       "meilleur au banc ; choisir un nombre à la main passe devant.";
  t+=" Un poste occupé à autre chose mesure mal : si un résultat paraît "+
     "incohérent, relancez le banc.";
  return t;
}

function antFilsLier(box){
  const s=box.querySelector("#antFils");
  if(s)s.onchange=function(){ antFilsRegler(parseInt(this.value,10)||0); };
  const b=box.querySelector("#bBanc");
  if(b&&!b.disabled)b.onclick=antFilsBanc;
  const a=box.querySelector("#bFilsBest");
  if(a)a.onclick=function(){ antFilsRegler(antFilsMeilleur(antFilsMesures())); };
  const m=box.querySelector("#antMoteurCpu");
  if(m)m.onchange=function(){ antMoteurRegler(this.checked); };
}

/* Le moteur change le bon nombre de fils : le banc repasse aussitôt. */
async function antMoteurRegler(oui){
  try{
    const f=await oePost(OE_ROUTE+"/moteur?cpu="+(oui?1:0),{});
    if(ANT.etatServeur)ANT.etatServeur.fils=f;
  }catch(e){
    typeof wsHint==="function"&&wsHint("Réglage refusé : "+(e.message||e));
    antFilsRafraichir();
    return;
  }
  await antFilsBanc();
  antFilsRafraichir();
}

/* Le réglage part au serveur, qui le range ; le modèle est ensuite revérifié
   pour que la durée annoncée suive le nouveau nombre de fils. */
async function antFilsRegler(n){
  try{
    const f=await oePost(OE_ROUTE+"/fils?n="+encodeURIComponent(n),{});
    if(ANT.etatServeur)ANT.etatServeur.fils=f;
    typeof wsHint==="function"&&wsHint(n
      ? "Fils de calcul : "+n+". Les prochains calculs les emploieront."
      : "Fils de calcul : au choix d'openEMS.");
  }catch(e){
    typeof wsHint==="function"&&wsHint("Réglage refusé : "+(e.message||e));
  }
  antFilsRafraichir();
  antMaj(true);
}

async function antFilsBanc(){
  try{
    ANT_FILS.tache=await oePost(OE_ROUTE+"/banc/lancer",{});
  }catch(e){
    typeof wsHint==="function"&&wsHint("Banc refusé : "+(e.message||e));
    return;
  }
  typeof wsHint==="function"&&wsHint("Banc de vitesse lancé : une à deux minutes.");
  await antFilsSuivre();
}

/* LE BANC DU DÉMARRAGE, que la page n'a pas lancé : le serveur le signale
   dans son état, et on le suit comme le nôtre. Appelée à chaque relecture de
   l'état (`oeEtat`) ; sans effet quand un suivi est déjà en cours. */
function antFilsReprendre(){
  const b=(antFilsEtat()||{}).banc_tache;
  if(!b||antFilsEnCours())return;
  ANT_FILS.tache=b;
  antFilsSuivre();
}

async function antFilsSuivre(){
  antFilsRafraichir();
  const mien=++ANT_FILS.suivi;
  let vues=0;
  while(mien===ANT_FILS.suivi&&antFilsEnCours()){
    await new Promise(r=>setTimeout(r,OE_SONDAGE));
    try{
      const j=await oeAppel(OE_ROUTE+"/journal?id="+encodeURIComponent(ANT_FILS.tache.id)+
                            "&depuis="+vues);
      vues=j.n;
      ANT_FILS.tache=j;
    }catch(e){
      ANT_FILS.tache.etat="echoue";
      ANT_FILS.tache.detail="Le serveur ne répond plus : "+(e.message||e);
    }
    antFilsRafraichir();
  }
  /* LA TABLE RANGÉE EST CELLE DU SERVEUR : on la relit plutôt que de garder
     celle du suivi, pour que ce qu'on voit soit ce qui servira aux durées. */
  try{ await oeEtat(); }catch(e){}
  const t=ANT_FILS.tache;
  if(t&&t.etat==="fini"){
    const best=(antFilsEtat()||{}).meilleur;
    typeof wsHint==="function"&&wsHint("Banc terminé"+(best?" : le plus rapide ici est "+best+" fils.":"."));
    ANT_FILS.tache=null;
  }
  /* Le banc du démarrage cède sa place à un calcul : pas une erreur, et le
     banc précédent reste en vigueur. On le dit une fois, puis on l'oublie. */
  if(t&&t.etat==="arrete"&&(t.banc||{}).auto){
    typeof wsHint==="function"&&wsHint("Banc de vitesse interrompu par la simulation : "+
      "les fils du banc précédent restent en vigueur.");
    ANT_FILS.tache=null;
  }
  antFilsRafraichir();
  /* La durée annoncée dépend du banc dès qu'un nombre de fils est réglé. */
  antMaj(true);
}

/* SEUL LE BLOC DES FILS EST RÉÉCRIT : l'assistant ne se redessine en entier
   qu'en changeant d'étape, et le réécrire toutes les deux secondes pendant le
   banc ferait perdre la saisie en cours ailleurs dans l'étape. Un menu
   déroulant ouvert n'est pas remplacé sous le pointeur non plus. */
function antFilsRafraichir(){
  const bloc=aE("antFilsBloc");
  if(!bloc){ return; }
  const actif=document.activeElement;
  if(actif&&actif.tagName==="SELECT"&&bloc.contains(actif))return;
  const tmp=document.createElement("div");
  tmp.innerHTML=antFilsHtml();
  const neuf=tmp.firstElementChild;
  if(!neuf)return;
  bloc.replaceWith(neuf);
  antFilsLier(neuf);
}
