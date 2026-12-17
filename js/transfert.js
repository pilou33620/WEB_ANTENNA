"use strict";
/* ==========================================================================
   WEB·SUITE — transfert.js : envoyer le projet d'un outil vers un autre
   --------------------------------------------------------------------------
   Source : web_suite/lanceur/transfert.js. Copie identique dans
   WEB_CAO/commun/, WEB_ANTENNA/js/ et WEB_3D/js/ (la CI de web_suite compare).

   Le geste : l'outil source ouvre l'outil cible dans un nouvel onglet, avec
   l'ancre #websuite-recevoir. La cible, une fois prête, le dit à son ouvreur
   (« websuite-pret ») ; la source lui poste alors le fichier
   (« websuite-fichier » : nom, contenu texte ou ArrayBuffer, type, rôle).
   Le fichier passe d'onglet à onglet : aucun serveur ne le voit, rien n'est
   écrit sur le disque avant que l'utilisateur n'enregistre dans la cible.

   Les outils servent chacun sur leur port, sur le même hôte : la cible
   n'accepte qu'un message de l'onglet qui l'a ouverte, venu du même hôte et
   du même protocole, et un seul fichier.

     WebSuiteTransfert.envoyer(cible, fabriquer, dire)
        cible : "pcb" | "antenna" | "3d" ; fabriquer : () => {nom, contenu,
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
    antenna:{nom:"WEB_ANTENNA",           id:"web_antenna", port:8732, chemin:""},
    "3d":   {nom:"WEB_3D (conception)",   id:"web_3d",      port:8139, chemin:"conception.html"}
  };
  const ANCRE="#websuite-recevoir";
  const MAXI=200*1024*1024;      // 200 Mo : un STEP de carte avec ses modèles tient large
  const DELAI=30000;             // ms pour que la cible réponde « prête »

  function adresse(cle,loc){
    const c=CIBLES[cle];
    // Ouvert par le relais du lanceur (Tailscale Funnel) : seuls les chemins /o/<id>/ sont joignables.
    if(loc.pathname.indexOf("/o/")===0)return loc.protocol+"//"+loc.host+"/o/"+c.id+"/"+c.chemin+ANCRE;
    /* shortcut: le port par défaut du catalogue de web_suite ; si le lanceur a dû en prendre un
       autre (port occupé), la cible ne répond pas et on le dit. Demander le port au lanceur le jour
       où cela gêne. */
    return loc.protocol+"//"+loc.hostname+":"+c.port+"/"+c.chemin+ANCRE;
  }

  function memeHote(origine,loc){
    try{ const u=new URL(origine); return u.hostname===loc.hostname&&u.protocol===loc.protocol; }
    catch(_){ return false; }
  }

  function envoyer(cle,fabriquer,dire){
    const c=CIBLES[cle];
    dire=dire||function(t){ racine.alert(t); };
    if(!c){ dire("Outil inconnu : "+cle); return Promise.resolve(false); }
    const url=adresse(cle,racine.location);
    const attendu=new URL(url).origin;
    const w=racine.open(url,"_blank");
    if(!w){ dire("Le navigateur a bloqué l'ouverture de "+c.nom+" : autorisez les fenêtres pour cette page, puis recommencez."); return Promise.resolve(false); }
    return new Promise(function(resolve){
      let pret=false, fichier=null, fini=false;
      const fermer=function(){ try{ w.close(); }catch(_){} };
      const finir=function(ok,msg){
        if(fini)return;
        fini=true; racine.removeEventListener("message",ecoute); clearTimeout(minuteur);
        if(msg)dire(msg);
        resolve(ok);
      };
      const livrer=function(){
        if(!pret||!fichier)return;
        const contenu=fichier.contenu;
        w.postMessage({t:"websuite-fichier", nom:String(fichier.nom||"projet"), contenu:contenu,
                       type:fichier.type||"", role:fichier.role||"", source:String(racine.document&&racine.document.title||"")},
                      attendu, contenu instanceof ArrayBuffer?[contenu]:[]);
        finir(true,"« "+fichier.nom+" » envoyé à "+c.nom+" (nouvel onglet).");
      };
      const ecoute=function(e){
        if(e.source!==w||e.origin!==attendu||!e.data||e.data.t!=="websuite-pret")return;
        pret=true; clearTimeout(minuteur); livrer();
      };
      racine.addEventListener("message",ecoute);
      const minuteur=setTimeout(function(){
        fermer();
        finir(false,c.nom+" ne répond pas ("+url.replace(ANCRE,"")+") : lancez-le depuis WEB·SUITE, puis recommencez.");
      },DELAI);
      Promise.resolve().then(fabriquer).then(function(f){
        if(!f){ fermer(); finir(false); return; }
        fichier=f; livrer();
      },function(err){
        fermer();
        finir(false,"Envoi vers "+c.nom+" impossible : "+((err&&err.message)||err));
      });
    });
  }

  function recevoir(traiter){
    const loc=racine.location, ouvreur=racine.opener;
    if(loc.hash!==ANCRE||!ouvreur)return false;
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
    ouvreur.postMessage({t:"websuite-pret"},"*");     // ne porte rien : n'importe qui peut l'entendre
    return true;
  }

  racine.WebSuiteTransfert={envoyer:envoyer, recevoir:recevoir, adresse:adresse, CIBLES:CIBLES};
})(typeof window!=="undefined"?window:globalThis);
