"use strict";
/* ==========================================================================
   Espace de travail modulaire — module commun aux deux éditeurs
   Les panneaux latéraux sont détachables : on les glisse par leur en-tête
   vers un dock (gauche, droite, bas), on les fait flotter au-dessus du
   canevas, on les replie ou on les ferme. Tailles et positions sont
   conservées dans le profil de l'utilisateur courant (commun/profils.js),
   donc dans profils/<nom>.json : deux personnes sur le même poste ne se
   défont plus mutuellement leur disposition.

   Ce fichier ne connaît rien de l'éditeur qui l'héberge : tout ce qui diffère
   entre le PCB et le schématique est déclaré dans un objet global WS_CONFIG,
   défini par un script chargé AVANT celui-ci — voir, dans chaque éditeur,
   js/00-espace-config.js :

     const WS_CONFIG = {
       key: "pcb.espace-travail.v1",        // clé de stockage local
       layout: {                            // disposition d'usine
         docks : {dockL:212, dockR:278, dockB:200},
         order : {dockL:["stack","rules"], dockR:["props","list"], dockB:[]},
         panels: { stack:{grow:1, collapsed:false, x:90, y:150,
                          w:250, h:300, last:"dockL"}, ... }
       }
     };

   Les identifiants de panneau doivent correspondre aux attributs data-pnl
   des sections .pnl de la page.
   ========================================================================== */

/* ---------- adaptation à la page hôte ---------- */
function wsQ(id){return document.getElementById(id);}
/* message d'état : la fonction hint() de l'éditeur si elle existe, sinon #fHint */
function wsHint(t){
  const h=(typeof hint==="function")?hint:null;
  if(h){h(t);return;}
  const el=wsQ("fHint");
  if(el)el.textContent=t;
}
function wsEsc(s){
  return String(s).replace(/[&<>"'`]/g,ch=>
    ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;","`":"&#96;"}[ch]));
}
if(typeof WS_CONFIG!=="object"||!WS_CONFIG||!WS_CONFIG.key||!WS_CONFIG.layout)
  throw new Error("workspace.js : WS_CONFIG manquant ou incomplet "+
                  "(clés attendues : key, layout).");

let WS_KEY=WS_CONFIG.key;                     /* js/56-interface.js en a une par interface */
const WS_DOCKS=["dockL","dockR","dockB"];
const WS_MIN_DOCK=150, WS_MIN_PNL=64, WS_MIN_FW=210, WS_MIN_FH=130, WS_EDGE=74;

/* disposition d'usine : copie fraîche de la config, jamais l'objet lui-même —
   wsDefault() sert de gabarit à chaque réinitialisation. */
function wsDefault(){
  const L=WS_CONFIG.layout, out={docks:{},order:{},floats:[],hidden:[],panels:{}};
  for(const k of WS_DOCKS){
    out.docks[k]=L.docks[k];
    out.order[k]=(L.order[k]||[]).slice();
  }
  /* `hidden` d'usine : un panneau qui existe mais qui n'encombre pas le dock
     tant qu'on ne l'a pas demandé. La simulation EM est le premier — on
     l'ouvre la piste posée, pas en routant —, et son bouton de barre d'outils
     est ce qui la rend trouvable. Sans cette liste, la règle « un panneau
     absent du fichier retrouve sa place d'usine » plus bas l'aurait poussé
     dans le dock chez ceux qui ont déjà un profil, et laissé masqué chez les
     autres : deux comportements pour une même version. */
  out.floats=(L.floats||[]).slice();
  out.hidden=(L.hidden||[]).slice();
  for(const id in L.panels)out.panels[id]=Object.assign({maximized:false},L.panels[id]);
  return out;
}
let WS=wsDefault();

/* ==========================================================================
   Stockage
   ========================================================================== */
/* La disposition appartient à quelqu'un : elle est rangée dans le profil de
   l'utilisateur courant (commun/profils.js), sous une section nommée d'après
   la clé de l'éditeur. Sans ce module — page ouverte seule, essai isolé — on
   retombe sur le stockage local nu, comme avant les profils. */
function wsSave(){
  // le mode client (js/46-client.js) a sa disposition à lui, tenue en mémoire : celle de l'expert n'est pas écrasée
  if(document.body.classList.contains("client"))return;
  // un panneau que Claude a seulement montré (pilote-antenna.js) s'enregistre tel qu'il était
  const d=typeof piloteAntennaDisposition==="function"?piloteAntennaDisposition(WS):WS;
  if(typeof profEcrire==="function"){profEcrire("espace:"+WS_KEY,d);return;}
  try{localStorage.setItem(WS_KEY,JSON.stringify(d));}catch(e){}
}
function wsLoad(){
  let d=null;
  if(typeof profLire==="function")d=profLire("espace:"+WS_KEY);
  if(!d){
    /* Héritage : la disposition d'avant les profils. Elle sert une dernière
       fois — au premier enregistrement, elle sera écrite dans le profil. */
    let raw=null;
    try{raw=localStorage.getItem(WS_KEY);}catch(e){}
    if(!raw)return;
    try{d=JSON.parse(raw);}catch(e){return;}
  }
  if(!d||typeof d!=="object")return;
  const def=wsDefault(), out=wsDefault();
  for(const k of WS_DOCKS)
    if(d.docks&&isFinite(d.docks[k]))out.docks[k]=Math.max(WS_MIN_DOCK,+d.docks[k]);
  const known=Object.keys(def.panels), seen=new Set();
  for(const k of WS_DOCKS){
    out.order[k]=[];
    const src=(d.order&&Array.isArray(d.order[k]))?d.order[k]:[];
    for(const id of src)
      if(known.includes(id)&&!seen.has(id)){seen.add(id);out.order[k].push(id);}
  }
  out.floats=[];out.hidden=[];
  for(const id of (Array.isArray(d.floats)?d.floats:[]))
    if(known.includes(id)&&!seen.has(id)){seen.add(id);out.floats.push(id);}
  for(const id of (Array.isArray(d.hidden)?d.hidden:[]))
    if(known.includes(id)&&!seen.has(id)){seen.add(id);out.hidden.push(id);}
  /* un panneau absent du fichier retrouve sa place d'usine -- son dock, ou la
     réserve quand la disposition d'usine l'y range */
  for(const id of known)
    if(!seen.has(id)){
      if(def.hidden.indexOf(id)>=0)out.hidden.push(id);
      else out.order[def.panels[id].last].push(id);
    }
  for(const id of known){
    const s=(d.panels&&d.panels[id])||{}, t=out.panels[id];
    if(isFinite(s.grow)&&s.grow>0)t.grow=+s.grow;
    t.collapsed=!!s.collapsed;
    t.maximized=!!s.maximized;
    /* un plein écran pris depuis un dock garde l'adresse de son retour */
    t.retour=!!s.retour;
    if(isFinite(s.retourIdx))t.retourIdx=+s.retourIdx;
    for(const pair of [["x",-100000],["y",0],["w",WS_MIN_FW],["h",WS_MIN_FH]])
      if(isFinite(s[pair[0]]))t[pair[0]]=Math.max(pair[1],+s[pair[0]]);
    if(WS_DOCKS.indexOf(s.last)>=0)t.last=s.last;
  }
  WS=out;
}

/* ==========================================================================
   Accès
   ========================================================================== */
const wsEl={};                                 /* id de panneau -> <section> */
function wsPlaceOf(id){
  for(const k of WS_DOCKS)if(WS.order[k].indexOf(id)>=0)return k;
  if(WS.floats.indexOf(id)>=0)return "float";
  return "hidden";
}
function wsPluck(id){
  for(const k of WS_DOCKS){
    const i=WS.order[k].indexOf(id);
    if(i>=0){WS.order[k].splice(i,1);WS.panels[id].last=k;}
  }
  let i=WS.floats.indexOf(id);if(i>=0)WS.floats.splice(i,1);
  i=WS.hidden.indexOf(id);if(i>=0)WS.hidden.splice(i,1);
}
/* déplace un panneau ; cible = dockL | dockR | dockB | float | hidden */
function wsMove(id,target,index){
  wsPluck(id);
  if(WS_DOCKS.indexOf(target)>=0){
    const arr=WS.order[target];
    const at=(index==null||index<0||index>arr.length)?arr.length:index;
    arr.splice(at,0,id);
  }else if(target==="float"){
    WS.floats.push(id);
  }else{
    WS.hidden.push(id);
  }
  wsApply();
}
function wsLabel(id){
  const p=wsPlaceOf(id);
  return p==="dockL"?"gauche":p==="dockR"?"droite":p==="dockB"?"bas":
         p==="float"?"flottant":"masqué";
}

/* ==========================================================================
   Rendu de la disposition
   ========================================================================== */
let wsRaf=0;
function wsCanvasSync(){
  if(wsRaf)return;
  wsRaf=requestAnimationFrame(function(){wsRaf=0;if(typeof resize==="function")resize();});
}
function wsApply(save){
  const store=wsQ("pnlStore"), fl=wsQ("floatLayer");
  /* --- docks --- */
  for(const k of WS_DOCKS){
    const dk=wsQ(k), ids=WS.order[k];
    /* ON NE DÉPLACE QUE CE QUI N'EST PAS À SA PLACE. Sortir un panneau du
       document et l'y remettre lui fait perdre son défilement et le champ
       qui avait le focus : vider le dock à chaque appel ramenait tous les
       panneaux en haut au moindre clic sur un en-tête. */
    for(const ch of Array.prototype.slice.call(dk.children)){
      if(ch.classList.contains("psplit"))ch.remove();
      else if(ids.indexOf(ch.dataset.pnl)<0)store.appendChild(ch);
    }
    dk.classList.toggle("empty",!ids.length);
    if(k==="dockB")dk.style.height=WS.docks[k]+"px";
    else dk.style.width=WS.docks[k]+"px";
    let rang=0;
    ids.forEach(function(id,i){
      const el=wsEl[id];
      if(!el)return;
      if(dk.children[rang]!==el)dk.insertBefore(el,dk.children[rang]||null);
      rang++;
      if(i){
        const sp=document.createElement("div");
        sp.className="psplit";sp.dataset.dock=k;sp.dataset.i=String(i-1);
        sp.addEventListener("pointerdown",wsSplitDown);
        dk.insertBefore(sp,el);
        rang++;
      }
      el.classList.remove("floating","maximized");
      el.style.left=el.style.top=el.style.width=el.style.height="";
      el.style.zIndex="";
      el.style.flexGrow=String(WS.panels[id].grow);
      wsHandles(el,false);
      const bMax=el.querySelector('.pnl-btn[data-act="maximize"]');
      if(bMax){bMax.textContent="□";bMax.title="Plein écran";}
    });
  }
  /* --- panneaux flottants --- */
  WS.floats.forEach(function(id,i){
    const el=wsEl[id], p=WS.panels[id];
    if(!el)return;
    el.classList.add("floating");
    el.style.flexGrow="";
    const bMax=el.querySelector('.pnl-btn[data-act="maximize"]');
    if(p.maximized){
      el.classList.add("maximized");
      const ws=wsQ("ws").getBoundingClientRect();
      el.style.left=Math.round(ws.left)+"px";
      el.style.top=Math.round(ws.top)+"px";
      el.style.width=Math.round(ws.width)+"px";
      el.style.height=p.collapsed?"":Math.round(ws.height)+"px";
      el.style.zIndex=String(25+i);
      wsHandles(el,false);
      if(bMax){bMax.textContent="⧉";bMax.title="Restaurer (Échap)";}
    }else{
      el.classList.remove("maximized");
      p.x=Math.min(Math.max(0,p.x),Math.max(0,innerWidth-120));
      p.y=Math.min(Math.max(0,p.y),Math.max(0,innerHeight-40));
      el.style.left=Math.round(p.x)+"px";el.style.top=Math.round(p.y)+"px";
      el.style.width=Math.round(p.w)+"px";
      el.style.height=p.collapsed?"":Math.round(p.h)+"px";
      el.style.zIndex=String(10+i);
      wsHandles(el,true);
      if(bMax){bMax.textContent="□";bMax.title="Plein écran";}
    }
    if(el.parentNode!==fl)fl.appendChild(el);   // l'empilement vient du zIndex
  });
  /* --- panneaux masqués --- */
  for(const id of WS.hidden){
    const el=wsEl[id];
    if(!el)continue;
    el.classList.remove("floating","maximized");
    el.style.left=el.style.top=el.style.width=el.style.height="";
    el.style.zIndex="";
    wsHandles(el,false);
    const bMax=el.querySelector('.pnl-btn[data-act="maximize"]');
    if(bMax){bMax.textContent="□";bMax.title="Plein écran";}
    if(el.parentNode!==store)store.appendChild(el);
  }
  /* --- replié + poignées de dock --- */
  for(const id in WS.panels)
    if(wsEl[id])wsEl[id].classList.toggle("collapsed",!!WS.panels[id].collapsed);
  document.querySelectorAll(".gut[data-dock]").forEach(function(g){
    g.classList.toggle("off",!WS.order[g.dataset.dock].length);
  });
  if(save!==false)wsSave();
  wsMenuSync();
  wsCanvasSync();
}
/* poignées de redimensionnement des fenêtres flottantes */
function wsHandles(el,on){
  const has=!!el.querySelector(":scope > .fres");
  if(on&&!has){
    for(const d of ["n","s","e","w","ne","nw","se","sw"]){
      const h=document.createElement("div");
      h.className="fres "+d;h.dataset.dir=d;
      h.addEventListener("pointerdown",wsFloatResizeDown);
      el.appendChild(h);
    }
  }else if(!on&&has){
    el.querySelectorAll(":scope > .fres").forEach(function(h){h.remove();});
  }
}

/* ==========================================================================
   Glisser-déposer d'un panneau
   ========================================================================== */
const wsDrag={id:null,on:false,x0:0,y0:0,dx:0,dy:0,target:null,index:-1};
/* SUIVRE UN GLISSEMENT JUSQU'À SA FIN, QUELLE QU'ELLE SOIT. Le pointeur est
   capturé, et l'annulation (tactile, perte de focus) termine le geste comme un
   relâchement : sans cela, un `pointerup` perdu laissait le panneau ou la
   poignée collé au curseur jusqu'au clic suivant. */
function wsSuivre(e,mv,up){
  try{e.currentTarget.setPointerCapture(e.pointerId);}catch(_){}
  const fin=function(ev){
    window.removeEventListener("pointermove",mv);
    window.removeEventListener("pointerup",fin);
    window.removeEventListener("pointercancel",fin);
    up(ev);
  };
  window.addEventListener("pointermove",mv);
  window.addEventListener("pointerup",fin);
  window.addEventListener("pointercancel",fin);
}
function wsHeadDown(e){
  if(e.button!==0)return;
  if(e.target.closest("button,select,input,label,textarea"))return;
  const el=e.currentTarget.closest(".pnl"), id=el.dataset.pnl;
  wsDrag.id=id;wsDrag.on=false;wsDrag.x0=e.clientX;wsDrag.y0=e.clientY;
  wsDrag.target=null;wsDrag.index=-1;
  const r=el.getBoundingClientRect();
  wsDrag.dx=e.clientX-r.left;wsDrag.dy=e.clientY-r.top;
  if(wsPlaceOf(id)==="float")wsRaise(id);
  wsSuivre(e,wsHeadMove,wsHeadUp);
}
function wsHeadMove(e){
  const id=wsDrag.id;if(!id)return;
  if(!wsDrag.on){
    if(Math.abs(e.clientX-wsDrag.x0)+Math.abs(e.clientY-wsDrag.y0)<5)return;
    wsDrag.on=true;
    document.body.classList.add("ws-drag");
    wsEl[id].classList.add("dragging");
    if(wsPlaceOf(id)!=="float"){
      const g=wsQ("dragGhost");
      g.textContent=wsEl[id].dataset.title;g.classList.add("on");
      wsEl[id].classList.add("drop-src");
    }
  }
  if(wsPlaceOf(id)==="float"){
    const p=WS.panels[id];
    if(p.maximized){
      /* arraché au plein écran, il devient un vrai panneau flottant : il n'a
         plus de place de dock à retrouver */
      p.maximized=false;p.retour=false;
      wsEl[id].classList.remove("maximized");
      wsHandles(wsEl[id],true);
      const bMax=wsEl[id].querySelector('.pnl-btn[data-act="maximize"]');
      if(bMax){bMax.textContent="□";bMax.title="Plein écran";}
      p.x=Math.max(0,Math.min(innerWidth-p.w,e.clientX-p.w/2));
      p.y=Math.max(0,e.clientY-14);
      wsDrag.dx=e.clientX-p.x;
      wsDrag.dy=e.clientY-p.y;
      wsEl[id].style.width=Math.round(p.w)+"px";
      wsEl[id].style.height=p.collapsed?"":Math.round(p.h)+"px";
    }
    p.x=e.clientX-wsDrag.dx;p.y=e.clientY-wsDrag.dy;
    wsEl[id].style.left=Math.round(p.x)+"px";
    wsEl[id].style.top=Math.round(p.y)+"px";
  }else{
    const g=wsQ("dragGhost");
    g.style.left=(e.clientX+14)+"px";g.style.top=(e.clientY+12)+"px";
  }
  const hit=wsHit(e.clientX,e.clientY);
  wsDrag.target=hit.target;wsDrag.index=hit.index;
  wsShowZone(hit);
}
function wsHeadUp(e){
  const id=wsDrag.id;wsDrag.id=null;
  /* Un geste annulé ne dépose rien : le panneau reprend sa place. */
  if(e.type==="pointercancel")wsDrag.on=false;
  wsQ("dragGhost").classList.remove("on");
  wsQ("dropZone").classList.remove("on","line");
  document.body.classList.remove("ws-drag");
  if(!id)return;
  wsEl[id].classList.remove("dragging","drop-src");
  if(!wsDrag.on){wsApply();return;}
  wsDrag.on=false;
  const t=wsDrag.target;
  if(t==="float"){
    if(wsPlaceOf(id)==="float"){wsSave();wsApply();}
    else{
      const p=WS.panels[id], el=wsEl[id], r=el.getBoundingClientRect();
      p.w=Math.max(WS_MIN_FW,Math.round(r.width));
      p.h=Math.max(WS_MIN_FH,Math.round(r.height));
      p.x=e.clientX-Math.min(wsDrag.dx,p.w-40);p.y=e.clientY-wsDrag.dy;
      wsMove(id,"float");
      wsHint("Panneau « "+el.dataset.title+" » détaché : glissez-le vers un bord pour le rattacher.");
    }
  }else if(WS_DOCKS.indexOf(t)>=0){
    wsMove(id,t,wsDrag.index);
    wsHint("Panneau « "+wsEl[id].dataset.title+" » placé à "+wsLabel(id)+".");
  }else{
    wsApply();
  }
}
/* zone visée par le curseur */
function wsHit(x,y){
  const ws=wsQ("ws").getBoundingClientRect();
  if(x<ws.left-40||x>ws.right+40||y<ws.top-40||y>ws.bottom+40)return {target:"float"};
  /* dock déjà occupé sous le curseur */
  for(const k of WS_DOCKS){
    if(!WS.order[k].length)continue;
    const r=wsQ(k).getBoundingClientRect();
    if(x>=r.left-3&&x<=r.right+3&&y>=r.top-3&&y<=r.bottom+3)
      return {target:k,index:wsIndexIn(k,x,y)};
  }
  /* bandes de bord : le dock vide se recrée */
  if(y>ws.bottom-WS_EDGE&&!WS.order.dockB.length)return {target:"dockB",index:0};
  if(x<ws.left+WS_EDGE&&!WS.order.dockL.length)return {target:"dockL",index:0};
  if(x>ws.right-WS_EDGE&&!WS.order.dockR.length)return {target:"dockR",index:0};
  return {target:"float"};
}
function wsIndexIn(dock,x,y){
  const ids=WS.order[dock], horiz=dock==="dockB";
  let i=0;
  for(const pid of ids){
    const r=wsEl[pid].getBoundingClientRect();
    const mid=horiz?(r.left+r.width/2):(r.top+r.height/2);
    if((horiz?x:y)>mid)i++;else break;
  }
  return i;
}
/* aperçu de la cible */
function wsShowZone(hit){
  const z=wsQ("dropZone");
  if(!hit||hit.target==="float"){z.classList.remove("on","line");return;}
  const dock=hit.target, ws=wsQ("ws").getBoundingClientRect();
  if(WS.order[dock].length){
    const r=wsQ(dock).getBoundingClientRect();
    const ids=WS.order[dock], horiz=dock==="dockB", i=Math.min(hit.index,ids.length);
    let pos;
    if(i>=ids.length){
      const q=wsEl[ids[ids.length-1]].getBoundingClientRect();
      pos=horiz?q.right:q.bottom;
    }else{
      const q=wsEl[ids[i]].getBoundingClientRect();
      pos=horiz?q.left:q.top;
    }
    z.classList.add("on","line");
    if(horiz){
      z.style.left=(pos-2)+"px";z.style.top=r.top+"px";
      z.style.width="4px";z.style.height=r.height+"px";
    }else{
      z.style.left=r.left+"px";z.style.top=(pos-2)+"px";
      z.style.width=r.width+"px";z.style.height="4px";
    }
    return;
  }
  /* dock vide : on montre la bande qu'il occuperait */
  const sz=WS.docks[dock];
  let r;
  if(dock==="dockL")r={left:ws.left,top:ws.top,width:sz,height:ws.height};
  else if(dock==="dockR")r={left:ws.right-sz,top:ws.top,width:sz,height:ws.height};
  else{
    const c=wsQ("ctr").getBoundingClientRect();
    r={left:c.left,top:ws.bottom-sz,width:c.width,height:sz};
  }
  z.classList.add("on");z.classList.remove("line");
  z.style.left=r.left+"px";z.style.top=r.top+"px";
  z.style.width=r.width+"px";z.style.height=r.height+"px";
}
function wsRaise(id){
  const i=WS.floats.indexOf(id);
  if(i<0||i===WS.floats.length-1)return;
  WS.floats.splice(i,1);WS.floats.push(id);
  WS.floats.forEach(function(pid,j){wsEl[pid].style.zIndex=String(10+j);});
  wsSave();
}

/* ==========================================================================
   Redimensionnement
   ========================================================================== */
/* largeur (gauche/droite) ou hauteur (bas) d'un dock */
function wsGutDown(e){
  if(e.button!==0)return;
  const g=e.currentTarget, dock=g.dataset.dock;
  if(!WS.order[dock].length)return;
  const vert=dock!=="dockB", start=vert?e.clientX:e.clientY, base=WS.docks[dock];
  const sign=dock==="dockL"?1:-1;
  const ws=wsQ("ws").getBoundingClientRect();
  const max=vert?Math.max(WS_MIN_DOCK,ws.width-320):Math.max(WS_MIN_DOCK,ws.height-200);
  g.classList.add("act");
  document.body.classList.add(vert?"ws-resize-v":"ws-resize-h");
  const mv=function(ev){
    const d=((vert?ev.clientX:ev.clientY)-start)*sign;
    WS.docks[dock]=Math.min(max,Math.max(WS_MIN_DOCK,Math.round(base+d)));
    const dk=wsQ(dock);
    if(vert)dk.style.width=WS.docks[dock]+"px";else dk.style.height=WS.docks[dock]+"px";
    wsCanvasSync();
  };
  const up=function(){
    g.classList.remove("act");
    document.body.classList.remove("ws-resize-v","ws-resize-h");
    wsSave();wsCanvasSync();
  };
  wsSuivre(e,mv,up);
  e.preventDefault();
}
/* partage entre deux panneaux d'un même dock */
function wsSplitDown(e){
  if(e.button!==0)return;
  const sp=e.currentTarget, dock=sp.dataset.dock, i=+sp.dataset.i;
  const ids=WS.order[dock];
  let a=-1,b=-1;
  for(let k=i;k>=0;k--)if(!WS.panels[ids[k]].collapsed){a=k;break;}
  for(let k=i+1;k<ids.length;k++)if(!WS.panels[ids[k]].collapsed){b=k;break;}
  if(a<0||b<0)return;
  const ida=ids[a], idb=ids[b], horiz=dock==="dockB";
  const ra=wsEl[ida].getBoundingClientRect(), rb=wsEl[idb].getBoundingClientRect();
  const sa=horiz?ra.width:ra.height, sb=horiz?rb.width:rb.height;
  const tot=sa+sb, gtot=WS.panels[ida].grow+WS.panels[idb].grow;
  if(tot<=WS_MIN_PNL*2)return;
  const start=horiz?e.clientX:e.clientY;
  sp.classList.add("act");
  document.body.classList.add(horiz?"ws-resize-v":"ws-resize-h");
  const mv=function(ev){
    const d=(horiz?ev.clientX:ev.clientY)-start;
    const na=Math.min(tot-WS_MIN_PNL,Math.max(WS_MIN_PNL,sa+d));
    WS.panels[ida].grow=gtot*na/tot;
    WS.panels[idb].grow=gtot-WS.panels[ida].grow;
    wsEl[ida].style.flexGrow=String(WS.panels[ida].grow);
    wsEl[idb].style.flexGrow=String(WS.panels[idb].grow);
  };
  const up=function(){
    sp.classList.remove("act");
    document.body.classList.remove("ws-resize-v","ws-resize-h");
    wsSave();
  };
  wsSuivre(e,mv,up);
  e.preventDefault();
}
/* fenêtre flottante : huit poignées */
function wsFloatResizeDown(e){
  if(e.button!==0)return;
  const h=e.currentTarget, dir=h.dataset.dir, el=h.closest(".pnl"), id=el.dataset.pnl;
  const p=WS.panels[id], b={x:p.x,y:p.y,w:p.w,h:p.h};
  const sx=e.clientX, sy=e.clientY;
  wsRaise(id);
  const mv=function(ev){
    const dx=ev.clientX-sx, dy=ev.clientY-sy;
    if(dir.indexOf("e")>=0)p.w=Math.max(WS_MIN_FW,b.w+dx);
    if(dir.indexOf("s")>=0)p.h=Math.max(WS_MIN_FH,b.h+dy);
    if(dir.indexOf("w")>=0){
      const w=Math.max(WS_MIN_FW,b.w-dx);
      p.x=b.x+(b.w-w);p.w=w;
    }
    if(dir.indexOf("n")>=0){
      const hh=Math.max(WS_MIN_FH,b.h-dy);
      p.y=b.y+(b.h-hh);p.h=hh;
    }
    el.style.left=Math.round(p.x)+"px";el.style.top=Math.round(p.y)+"px";
    el.style.width=Math.round(p.w)+"px";el.style.height=Math.round(p.h)+"px";
  };
  wsSuivre(e,mv,wsSave);
  e.preventDefault();e.stopPropagation();
}

/* ==========================================================================
   Actions d'en-tête
   ========================================================================== */
function wsToggleCollapse(id){
  WS.panels[id].collapsed=!WS.panels[id].collapsed;
  wsApply();
}
/* PLEIN ÉCRAN DEPUIS N'IMPORTE OÙ. Un panneau docké y passe aussi : il est
   détaché le temps du plein écran, et restaurer le remet à la place exacte
   qu'il occupait — même dock, même rang. `retour` le distingue d'un panneau
   qui flottait déjà, et qui redevient simplement flottant. Le dock quitté est
   `last`, que wsPluck vient de noter. */
function wsToggleMaximize(id){
  const place=wsPlaceOf(id), p=WS.panels[id];
  if(place==="hidden")return;
  if(place!=="float"){
    p.retour=true;
    p.retourIdx=WS.order[place].indexOf(id);
    p.maximized=true;
    wsMove(id,"float");
  }else if(p.maximized){
    p.maximized=false;
    if(p.retour){
      const dock=WS_DOCKS.indexOf(p.last)>=0?p.last:"dockR", idx=p.retourIdx;
      p.retour=false;delete p.retourIdx;
      wsMove(id,dock,idx);
    }else wsApply();
  }else{
    p.maximized=true;
    wsApply();
  }
  if(p.maximized)wsHint("Panneau « "+wsEl[id].dataset.title+" » en plein écran — Échap ou ⧉ pour revenir.");
  else wsHint("Panneau « "+wsEl[id].dataset.title+" » restauré.");
}
/* le panneau en plein écran le plus haut, s'il y en a un */
function wsMaximise(){
  for(let i=WS.floats.length-1;i>=0;i--)
    if(WS.panels[WS.floats[i]].maximized)return WS.floats[i];
  return null;
}
function wsToggleFloat(id){
  if(wsPlaceOf(id)==="float"){
    const p=WS.panels[id], idx=p.retour?p.retourIdx:undefined;
    p.maximized=false;p.retour=false;delete p.retourIdx;
    const t=WS_DOCKS.indexOf(p.last)>=0?p.last:"dockR";
    wsMove(id,t,idx);
    wsHint("Panneau « "+wsEl[id].dataset.title+" » rattaché à "+wsLabel(id)+".");
  }else{
    const r=wsEl[id].getBoundingClientRect(), p=WS.panels[id];
    p.maximized=false;
    if(r.width>40){
      p.w=Math.max(WS_MIN_FW,Math.round(r.width));
      p.h=Math.max(WS_MIN_FH,Math.round(r.height));
      p.x=Math.round(r.left+26);p.y=Math.round(r.top+26);
    }
    wsMove(id,"float");
    wsHint("Panneau « "+wsEl[id].dataset.title+" » détaché.");
  }
}
function wsClose(id){
  WS.panels[id].maximized=false;WS.panels[id].retour=false;
  wsMove(id,"hidden");
  wsHint("Panneau « "+wsEl[id].dataset.title+" » fermé — le menu « Espace de travail » le rouvre.");
}
function wsShow(id){
  const t=WS_DOCKS.indexOf(WS.panels[id].last)>=0?WS.panels[id].last:"dockR";
  wsMove(id,t);
}
/* UN PANNEAU QUI A QUELQUE CHOSE À DIRE — typiquement, un calcul vient de se
   terminer. Il reparaît s'il était fermé, se déplie s'il était replié, passe
   devant s'il flotte, et son en-tête s'allume un instant. Il NE CHANGE PAS DE
   PLACE : c'est l'utilisateur qui l'a mis là. */
function wsReveler(id){
  const el=wsEl[id], p=WS.panels[id];
  if(!el||!p)return false;
  if(wsPlaceOf(id)==="hidden")wsShow(id);
  if(p.collapsed){p.collapsed=false;wsApply();}
  if(wsPlaceOf(id)==="float")wsRaise(id);
  el.classList.remove("ws-signal");
  void el.offsetWidth;                 /* relance l'animation */
  el.classList.add("ws-signal");
  return true;
}

/* ==========================================================================
   Menu « espace de travail »
   ========================================================================== */
function wsMenuBuild(){
  let m=wsQ("wsMenu");
  if(!m){m=document.createElement("div");m.id="wsMenu";document.body.appendChild(m);}
  let h='<div class="mtitle">Panneaux</div>';
  for(const id in WS.panels){
    const el=wsEl[id];
    if(!el)continue;
    const vis=wsPlaceOf(id)!=="hidden";
    h+='<button class="mi'+(vis?"":" off")+'" data-tgl="'+id+'">'+
       '<span class="ck">'+(vis?"✓":"")+'</span>'+wsEsc(el.dataset.title)+
       '<span class="st">'+wsLabel(id)+'</span></button>';
  }
  h+='<div class="msep"></div>'+
     '<button class="mi" data-cmd="all"><span class="ck"></span>Tout afficher</button>'+
     '<button class="mi" data-cmd="cols"><span class="ck"></span>Disposition en colonnes</button>'+
     '<button class="mi" data-cmd="reset"><span class="ck"></span>Réinitialiser la disposition</button>';
  /* L'interrupteur du tuto vit sur l'accueil, masqué dès qu'une carte est ouverte :
     sans cette entrée, finir la visite laissait les « ? » sans moyen de les couper. */
  const tuto=document.querySelector(".tuto-interrupteur");
  if(tuto)h+='<div class="msep"></div><button class="mi" data-cmd="tuto"><span class="ck">'+
    (tuto.classList.contains("on")?"✓":"")+'</span>🎓 Mode tuto</button>';
  m.innerHTML=h;
  m.querySelectorAll("[data-tgl]").forEach(function(b){
    b.onclick=function(){
      const id=b.dataset.tgl;
      if(wsPlaceOf(id)==="hidden")wsShow(id);else wsClose(id);
      wsMenuBuild().classList.add("on");
    };
  });
  m.querySelectorAll("[data-cmd]").forEach(function(b){
    b.onclick=function(){
      const c=b.dataset.cmd;
      if(c==="all"){
        for(const id of WS.hidden.slice())wsShow(id);
      }else if(c==="cols"){
        const d=wsDefault();
        WS.order=d.order;WS.floats=d.floats;WS.hidden=d.hidden;WS.docks=d.docks;
        for(const id in WS.panels){
          WS.panels[id].collapsed=false;
          WS.panels[id].grow=d.panels[id].grow;
        }
        wsApply();wsHint("Disposition remise en colonnes.");
      }else if(c==="reset"){
        WS=wsDefault();wsApply();wsHint("Espace de travail réinitialisé.");
      }else if(c==="tuto"&&tuto){
        tuto.click();
      }
      wsMenuClose();
    };
  });
  return m;
}
function wsMenuSync(){
  const m=wsQ("wsMenu");
  if(m&&m.classList.contains("on"))wsMenuBuild().classList.add("on");
}
function wsMenuClose(){
  const m=wsQ("wsMenu");if(m)m.classList.remove("on");
  wsQ("bWs").classList.remove("on");
}
function wsMenuOpen(){
  const m=wsMenuBuild(), b=wsQ("bWs"), r=b.getBoundingClientRect();
  m.classList.add("on");
  const w=m.offsetWidth||220, hg=m.offsetHeight||200;
  m.style.left=Math.max(6,Math.min(innerWidth-w-6,r.left))+"px";
  m.style.top=Math.max(6,Math.min(innerHeight-hg-6,r.bottom+5))+"px";
  b.classList.add("on");
}

/* ==========================================================================
   Démarrage
   ========================================================================== */
(function wsInit(){
  document.querySelectorAll("#pnlStore .pnl, .dock .pnl").forEach(function(el){
    const id=el.dataset.pnl;
    wsEl[id]=el;
    const head=el.querySelector(".pnl-head");
    if(head){
      head.addEventListener("pointerdown",wsHeadDown);
      head.addEventListener("dblclick",function(ev){
        if(ev.target.closest("button,select,input,label"))return;
        wsToggleCollapse(id);
      });
      const acts=head.querySelector(".pnl-acts");
      if(acts&&!acts.querySelector('[data-act="maximize"]')){
        const btn=document.createElement("button");
        btn.className="pnl-btn";btn.dataset.act="maximize";
        btn.title="Plein écran";btn.textContent="□";
        const bFloat=acts.querySelector('[data-act="float"]');
        if(bFloat)acts.insertBefore(btn,bFloat);
        else acts.appendChild(btn);
      }
    }
    el.querySelectorAll(".pnl-btn").forEach(function(b){
      b.onclick=function(ev){
        ev.stopPropagation();
        const a=b.dataset.act;
        if(a==="collapse")wsToggleCollapse(id);
        else if(a==="maximize")wsToggleMaximize(id);
        else if(a==="float")wsToggleFloat(id);
        else if(a==="close")wsClose(id);
      };
    });
    el.addEventListener("pointerdown",function(){
      if(wsPlaceOf(id)==="float")wsRaise(id);
    },true);
  });
  document.querySelectorAll(".gut[data-dock]").forEach(function(g){
    g.addEventListener("pointerdown",wsGutDown);
  });

  wsQ("bWs").onclick=function(e){
    e.stopPropagation();
    const m=wsQ("wsMenu");
    if(m&&m.classList.contains("on"))wsMenuClose();else wsMenuOpen();
  };
  document.addEventListener("pointerdown",function(e){
    const m=wsQ("wsMenu");
    if(m&&m.classList.contains("on")&&!m.contains(e.target)&&e.target!==wsQ("bWs")&&!e.target.closest(".pilote"))
      wsMenuClose();
  });
  document.addEventListener("keydown",function(e){
    if(e.key!=="Escape")return;
    const m=wsQ("wsMenu");
    if(m&&m.classList.contains("on")){wsMenuClose();e.stopPropagation();return;}
    /* Échap sort du plein écran — sauf dans un champ, où il appartient à la
       saisie. Arrêté ici, en capture : le canevas est caché, l'éditeur n'a pas
       à interpréter la touche en plus. */
    const t=e.target;
    if(t&&t.closest&&t.closest("input,textarea,select,[contenteditable]"))return;
    const id=wsMaximise();
    if(id){wsToggleMaximize(id);e.stopPropagation();e.preventDefault();}
  },true);
  window.addEventListener("resize",function(){if(WS.floats.length)wsApply(false);});

  wsLoad();
  wsApply(false);
  /* Changer d'utilisateur, ou voir arriver son fichier de profil après coup,
     change la disposition sous nos pieds : on la relit et on la réapplique,
     sans réécrire (elle vient justement d'être lue). */
  if(typeof profSurChangement==="function")
    profSurChangement(function(){WS=wsDefault();wsLoad();wsApply(false);});
  if(typeof resize==="function")resize();
  if(typeof fit==="function")fit();
})();
