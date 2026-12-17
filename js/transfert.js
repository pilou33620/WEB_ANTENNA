"use strict";
/* ==========================================================================
   WEB·SUITE — transfert.js : envoyer le projet d'un outil vers un autre
   --------------------------------------------------------------------------
   Source : web_suite/lanceur/transfert.js. Copie identique dans
   WEB_CAO/commun/, WEB_ANTENNA/js/ et WEB_3D/js/ (la CI de web_suite compare).
   Chaque page qui reçoit le charge avec son nom d'outil, dans l'attribut
   data-outil de sa balise : "pcb", "antenna" ou "3d".

   Le geste : l'outil source ouvre l'outil cible dans un nouvel onglet, avec
   l'ancre #websuite-recevoir. La cible s'annonce dès le chargement de ce
   fichier (« websuite-ici »), puis, une fois prête à recevoir, le redit
   (« websuite-pret ») ; la source lui poste alors le fichier
   (« websuite-fichier » : nom, contenu texte ou ArrayBuffer, type, rôle).
   Le fichier passe d'onglet à onglet : aucun serveur ne le voit, rien n'est
   écrit sur le disque avant que l'utilisateur n'enregistre dans la cible.

   LE PORT. Chaque outil a son port dans le catalogue de web_suite ; s'il est
   occupé, le lanceur prend l'un des 19 suivants. Quand rien ne s'annonce sur
   le port habituel, la source sonde donc ces 19 ports et y conduit l'onglet,
   un par un, jusqu'à ce que l'outil attendu s'annonce. Les plages des outils
   ne se recouvrent pas, et l'annonce porte le nom de l'outil.

   Les outils servent chacun sur leur port, sur le même hôte : la cible
   n'accepte qu'un message de l'onglet qui l'a ouverte, venu du même hôte et
   du même protocole, et un seul fichier.

     WebSuiteTransfert.envoyer(cible, fabriquer, dire)
        cible : "pcb" | "antenna" | "antenna-client" | "3d" ; fabriquer : () => {nom, contenu,
        type?, role?} (ou une promesse ; null = rien à envoyer) ; dire(texte).
        L'onglet s'ouvre tout de suite (le geste de l'utilisateur l'autorise),
        le fichier se fabrique pendant que la cible démarre.
     WebSuiteTransfert.recevoir(traiter)
        À l'ouverture d'un outil : si l'onglet a été ouvert pour un transfert,
        traiter(File, {role, source}) recevra le fichier. Renvoie false sinon.
   ========================================================================== */
(function(racine){
  const CIBLES={
    pcb:    {nom:"WEB_CAO (éditeur PCB)", id:"web_cao",     port:8000, chemin:"editeur-pcb/editeur-pcb.html"},
    antenna:{nom:"WEB_ANTENNA",           id:"web_antenna", port:8732, chemin:"?mode=expert"},   // le mode dit : pas de « Que voulez-vous faire ? » sur la carte reçue
    // la même page en mode client (huit étapes guidées) ; elle s'annonce comme "antenna"
    "antenna-client":{nom:"WEB_ANTENNA (mode client)", id:"web_antenna", port:8732, chemin:"?mode=client", outil:"antenna"},
    "3d":   {nom:"WEB_3D (conception)",   id:"web_3d",      port:8139, chemin:"conception.html"}
  };
  const ANCRE="#websuite-recevoir";
  const MAXI=200*1024*1024;      // 200 Mo : un STEP de carte avec ses modèles tient large
  const DELAI=60000;             // ms entre l'annonce de la cible et « prête » (noyau 3D, carte lue)
  const ESSAI=8000;              // ms pour qu'une page s'annonce sur un port
  const PLAGE=20;                // le lanceur essaie le port du catalogue et les 19 suivants
  const doc=racine.document, script=doc&&doc.currentScript;
  const ICI=(script&&script.dataset&&script.dataset.outil)||"";

  function adresse(cle,loc,port){
    const c=CIBLES[cle];
    // Ouvert par le relais du lanceur (Tailscale Funnel) : seuls les chemins /o/<id>/ sont joignables.
    if(loc.pathname.indexOf("/o/")===0)return loc.protocol+"//"+loc.host+"/o/"+c.id+"/"+c.chemin+ANCRE;
    return loc.protocol+"//"+loc.hostname+":"+(port||c.port)+"/"+c.chemin+ANCRE;
  }

  function memeHote(origine,loc){
    try{ const u=new URL(origine); return u.hostname===loc.hostname&&u.protocol===loc.protocol; }
    catch(_){ return false; }
  }

  /* Les ports de la plage où quelque chose écoute, dans l'ordre. Une requête « no-cors » ne lit
     rien de la réponse : elle aboutit si un serveur répond, échoue si le port est fermé. */
  function ecoutants(c,loc){
    const essais=[];
    for(let p=c.port+1;p<c.port+PLAGE;p++){
      const url=loc.protocol+"//"+loc.hostname+":"+p+"/";
      const arret=typeof AbortController==="function"?new AbortController():null;
      const t=arret&&setTimeout(function(){ arret.abort(); },1500);
      essais.push(racine.fetch(url,{mode:"no-cors",cache:"no-store",signal:arret&&arret.signal})
        .then(function(){ return p; },function(){ return 0; })
        .then(function(r){ clearTimeout(t); return r; }));
    }
    return Promise.all(essais).then(function(l){ return l.filter(Boolean); });
  }

  function envoyer(cle,fabriquer,dire){
    const c=CIBLES[cle], loc=racine.location;
    dire=dire||function(t){ racine.alert(t); };
    if(!c){ dire("Outil inconnu : "+cle); return Promise.resolve(false); }
    let url=adresse(cle,loc), attendu=new URL(url).origin;
    const w=racine.open(url,"_blank");
    if(!w){ dire("Le navigateur a bloqué l'ouverture de "+c.nom+" : autorisez les fenêtres pour cette page, puis recommencez."); return Promise.resolve(false); }
    return new Promise(function(resolve){
      let ici=false, pret=false, fichier=null, fini=false, minuteur=null, suite=null;
      const fermer=function(){ try{ w.close(); }catch(_){} };
      const armer=function(ms,f){ clearTimeout(minuteur); minuteur=setTimeout(f,ms); };
      const finir=function(ok,msg){
        if(fini)return;
        fini=true; racine.removeEventListener("message",ecoute); clearTimeout(minuteur);
        if(!ok)fermer();
        if(msg)dire(msg);
        resolve(ok);
      };
      const muet=function(){
        finir(false,c.nom+" ne répond pas ("+url.replace(ANCRE,"")+", ni sur les ports suivants) : lancez-le depuis WEB·SUITE, puis recommencez.");
      };
      /* Rien ne s'est annoncé : le port suivant où un serveur écoute, s'il en reste. */
      const autrePort=function(){
        if(ici||fini)return;
        if(loc.pathname.indexOf("/o/")===0){ muet(); return; }
        (suite?Promise.resolve(suite):ecoutants(c,loc).then(function(l){ return (suite=l); })).then(function(l){
          if(ici||fini)return;
          if(!l.length){ muet(); return; }
          url=adresse(cle,loc,l.shift()); attendu=new URL(url).origin;
          try{ w.location.href=url; }catch(_){ muet(); return; }
          armer(ESSAI,autrePort);
        });
      };
      const livrer=function(){
        if(!pret||!fichier)return;
        const contenu=fichier.contenu;
        w.postMessage({t:"websuite-fichier", nom:String(fichier.nom||"projet"), contenu:contenu,
                       type:fichier.type||"", role:fichier.role||"", source:String(doc&&doc.title||"")},
                      attendu, contenu instanceof ArrayBuffer?[contenu]:[]);
        finir(true,"« "+fichier.nom+" » envoyé à "+c.nom+" (nouvel onglet).");
      };
      const ecoute=function(e){
        const d=e.data;
        if(e.source!==w||e.origin!==attendu||!d||d.cible!==(c.outil||cle))return;
        if(d.t==="websuite-ici"&&!ici){
          ici=true;
          armer(DELAI,function(){ finir(false,c.nom+" s'est ouvert mais n'est pas prêt à recevoir : recommencez."); });
        }else if(d.t==="websuite-pret"){
          ici=pret=true; clearTimeout(minuteur); livrer();
        }
      };
      racine.addEventListener("message",ecoute);
      armer(ESSAI,autrePort);
      Promise.resolve().then(fabriquer).then(function(f){
        if(!f){ finir(false); return; }
        fichier=f; livrer();
      },function(err){
        finir(false,"Envoi vers "+c.nom+" impossible : "+((err&&err.message)||err));
      });
    });
  }

  function recevoir(traiter){
    const loc=racine.location, ouvreur=racine.opener;
    if(loc.hash!==ANCRE||!ouvreur||!ICI)return false;
    racine.history.replaceState(null,"",loc.pathname+loc.search);   // un rechargement ne réattend pas
    let recu=false;
    racine.addEventListener("message",function(e){
      const d=e.data;
      if(recu||e.source!==ouvreur||!memeHote(e.origin,loc)||!d||d.t!=="websuite-fichier")return;
      const texte=typeof d.contenu==="string";
      if(typeof d.nom!=="string"||!(texte||d.contenu instanceof ArrayBuffer))return;
      if((texte?d.contenu.length:d.contenu.byteLength)>MAXI)return;
      recu=true;
      const nom=d.nom.replace(/[\\/:*?"<>|\u0000-\u001f]/g,"_").slice(0,120)||"projet";
      const f=new File([d.contenu],nom,{type:typeof d.type==="string"?d.type:""});
      Promise.resolve().then(function(){
        return traiter(f,{role:typeof d.role==="string"?d.role:"", source:String(d.source||"").slice(0,80)});
      }).catch(function(err){ racine.alert("Fichier reçu « "+nom+" » : "+((err&&err.message)||err)); });
    });
    ouvreur.postMessage({t:"websuite-pret",cible:ICI},"*");     // ne porte que le nom de l'outil
    return true;
  }

  /* Dès le chargement : l'outil attendu est bien là, même si recevoir() n'est appelé qu'après
     un démarrage long (noyau 3D, carte du projet). */
  if(racine.location&&racine.location.hash===ANCRE&&racine.opener&&ICI){
    try{ racine.opener.postMessage({t:"websuite-ici",cible:ICI},"*"); }catch(_){}
  }

  /* L'icône de l'outil de destination, celle du catalogue du lanceur (lanceur/index.html),
     posée sur chaque bouton marqué data-vers="<cible>" ; le mode client y ajoute une personne. */
  const DESSINS={
    web_cao:'<path d="M7 36h12l10-12h18"/><path d="M7 20h9l7-9h9"/><path d="M29 44l8-8h10"/><g fill="C" stroke="none"><circle cx="7" cy="36" r="2.6"/><circle cx="47" cy="24" r="2.6"/><circle cx="7" cy="20" r="2.6"/><circle cx="32" cy="11" r="2.6"/><circle cx="47" cy="36" r="2.6"/></g>',
    web_antenna:'<path d="M27 30v18"/><circle cx="27" cy="30" r="2.6" fill="C"/><path d="M19 22a11 11 0 0 1 16 0" opacity=".95"/><path d="M13 16a20 20 0 0 1 28 0" opacity=".7"/><path d="M7 10a29 29 0 0 1 40 0" opacity=".45"/>',
    web_3d:'<path d="M27 6l18 10v22L27 48 9 38V16z"/><path d="M9 16l18 10 18-10M27 26v22"/><path d="M18 11l18 10v6" opacity=".4"/>'
  };
  const PERSONNE='<circle cx="44" cy="38" r="4" fill="C" stroke="none"/><path d="M36 52a8 8 0 0 1 16 0"/>';
  function icone(cle,couleur){
    const c=CIBLES[cle];
    if(!c)return "";
    return ('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 54 54" fill="none" stroke="C" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">'+
      DESSINS[c.id]+(cle==="antenna-client"?PERSONNE:"")+"</svg>").replace(/"C"/g,'"'+couleur+'"');
  }
  function decorer(){
    doc.querySelectorAll("[data-vers]").forEach(function(b){
      if(b.dataset.versIcone)return;
      b.dataset.versIcone="1";
      // ruban de WEB_CAO : ses icônes sont le fond --ri de ::before (commun/menus.css), d'un gris fixe
      if(b.closest(".rg-cmds"))b.style.setProperty("--ri",'url("data:image/svg+xml,'+encodeURIComponent(icone(b.dataset.vers,"#c9ced6"))+'")');
      else b.insertAdjacentHTML("afterbegin",icone(b.dataset.vers,"currentColor").replace("<svg ",
        '<svg aria-hidden="true" style="width:1.2em;height:1.2em;flex:none;vertical-align:-.25em;margin-right:.35em" '));
    });
  }
  if(doc&&doc.querySelectorAll){
    if(doc.readyState==="loading")doc.addEventListener("DOMContentLoaded",decorer);
    else decorer();
  }

  racine.WebSuiteTransfert={envoyer:envoyer, recevoir:recevoir, adresse:adresse, CIBLES:CIBLES, icone:icone};
})(typeof window!=="undefined"?window:globalThis);
