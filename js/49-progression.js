"use strict";
/* =============================================================================
   Antenne openEMS — 49-progression.js
   Où en est-on : la simulation en cours, ET l'ensemble quand il y en a plusieurs.

   CE QUI MANQUAIT. Une simulation seule avait sa barre et son temps restant.
   Mais une recherche automatique en enchaîne des dizaines, un balayage ou un
   tableau S plusieurs, une campagne toute une nuit — et là on ne lisait que
   « 3 / 12 », sans barre d'ensemble ni heure de fin. Et tant que le solveur
   n'a pas rendu assez de lignes pour estimer sa fin, la barre restait à 0 %
   sans dire pourquoi : on la croyait bloquée.

   DEUX NIVEAUX, TOUJOURS LES MÊMES. « Ensemble » : la file entière. « Cette
   simulation » : celle qui tourne. Une simulation seule n'a que le second.

   LE TEMPS RESTANT DE L'ENSEMBLE EST MESURÉ, PAS PROMIS : c'est le temps déjà
   passé, rapporté à la part faite. Avant d'avoir assez avancé pour mesurer, on
   prend le devis (recherche) ou la durée de la simulation en cours.
   ============================================================================= */

/* Ce qu'on a vu passer : le début de la file, et la dernière nouvelle du solveur. */
const PROG={cle:"", t0:0, f0:0, signe:"", vu:0};
const PROG_SILENCE_S=90;          // au-delà, on dit depuis quand le solveur se tait

/* LA FILE : {nom, k, n, poids, libelle, secondes, imbrique} quand le travail
   en cours enchaîne plusieurs simulations, null sinon. `poids` pèse chaque
   étape (en secondes quand un devis les a chiffrées : `secondes`). */
function progFile(){
  const t=ANT.tache;
  if(typeof RECH_C!=="undefined"&&RECH_C.enCours&&RECH.etat&&RECH.etat.essais){
    const e=RECH.etat, ph=e.phase==="arrete"?e.reprise:e.phase, p=e.plan||{};
    const nR=e.essais.length, nF=(e.finalistes&&e.finalistes.length)||p.finalistes||1;
    const chiffre=p.rapide_s>0&&p.complet_s>0&&p.essais>0&&p.finalistes>0;
    const wR=chiffre?p.rapide_s/p.essais:1, wF=chiffre?p.complet_s/p.finalistes:1;
    const reelle=ph==="reelle"||p.reelle_s>0;
    const poids=new Array(nR).fill(wR).concat(new Array(nF).fill(wF), reelle?[wF]:[]);
    const k=ph==="rapide"?Math.min(e.k, nR):ph==="accord"?nR:ph==="complet"?nR+Math.min(e.k, nF):ph==="reelle"?nR+nF:poids.length;
    return {nom:"Recherche automatique", k:k, n:poids.length, poids:poids, secondes:chiffre, imbrique:false,
      libelle:ph==="rapide"?"essai rapide "+Math.min(e.k+1, nR)+" / "+nR:ph==="accord"?"choix des finalistes":
              ph==="complet"?"simulation complète "+Math.min(e.k+1, nF)+" / "+nF:
              ph==="reelle"?"vérification sur la carte réelle":"terminée"};
  }
  if(typeof CAMP!=="undefined"&&CAMP.enCours&&CAMP.etat){
    const et=campEtapes(), k=Math.min(CAMP.etat.k, et.length), c=et[k];
    return {nom:"Campagne", k:k, n:et.length, poids:new Array(et.length).fill(1), secondes:false, imbrique:true,
      libelle:c?(c.e.nom||c.plan.titre):"terminée"};
  }
  const b=t&&t.balayage;
  if(b&&b.total>1&&(t.etat==="calcule"||t.etat==="prepare")){
    const pt=b.points&&b.points[b.courant-1];
    return {nom:b.nom||"Balayage", k:Math.max(0, b.courant-1), n:b.total, poids:new Array(b.total).fill(1),
      secondes:false, imbrique:false, libelle:pt?pt.etiquette+" "+(b.unite||""):""};
  }
  return null;
}

/* CE QUE FAIT LE SOLVEUR EN CE MOMENT, en une phrase. C'est ce qui manque quand
   la barre est à 0 % : elle n'est pas bloquée, elle n'a encore rien à mesurer. */
function progActivite(t, maintenant){
  if(!t)return "";
  const a=t.avancement||{};
  const signe=(a.pas||0)+"|"+(t.lignes||[]).length+"|"+t.etat+"|"+t.id;
  if(signe!==PROG.signe){ PROG.signe=signe; PROG.vu=maintenant; }
  const muet=maintenant-PROG.vu;
  const silence=muet>PROG_SILENCE_S?" Aucune nouvelle ligne du solveur depuis "+antDuree(muet)+
    " — sur un gros maillage c'est normal, sinon regardez le journal du solveur.":"";
  if(t.etat==="prepare")return "Préparation : le serveur écrit le modèle et son maillage."+silence;
  if(t.etat!=="calcule")return "";
  if(!(a.pas>0))return "openEMS démarre : il monte son maillage et ses opérateurs. Aucun pas de temps n'est encore calculé, "+
    "la barre n'a donc rien à mesurer."+silence;
  if(a.restant_s==null)return "Le calcul tourne (pas "+aEnt(a.pas)+(a.vitesse?", "+aNb(a.vitesse, 1)+" MC/s":"")+
    ") : l'impulsion entre encore dans la structure. Le temps restant s'affiche dès que l'énergie redescend."+silence;
  return silence.trim();
}

/* L'état complet : {un, tout, activite}. `un` = la simulation en cours
   {pct, reste_s, encours, flou} ; `tout` = la file {nom, libelle, k, n, pct,
   reste_s} ou null. `flou` : rien à mesurer encore, la barre s'anime au lieu
   d'afficher 0 %. */
function progEtat(maintenant){
  maintenant=maintenant!=null?maintenant:Date.now()/1000;
  const t=ANT.tache, a=(t&&t.avancement)||{};
  const encours=!!t&&(t.etat==="calcule"||t.etat==="prepare");
  const pc=Math.max(0, Math.min(100, a.pourcent||0));
  const un={pct:pc, reste_s:encours&&a.restant_s!=null?a.restant_s:null, encours:encours,
            flou:encours&&a.restant_s==null&&pc<1};
  /* TANT QUE LE SOLVEUR N'A RIEN PUBLIÉ (openEMS ne dit son premier pas qu'après vingt secondes
     ou plus), la barre avance sur LE DEVIS du serveur et le temps écoulé, plafonnée à 90 % :
     une barre à 0 % pendant la moitié d'un essai court se lisait comme un blocage. */
  const devis=ANT.modele&&ANT.modele.estimation?+ANT.modele.estimation.duree_s:0;
  if(un.flou&&t.etat==="calcule"&&devis>0&&t.duree>0){
    un.pct=Math.min(90, 100*t.duree/devis); un.flou=false; un.estime=true;
    un.reste_s=Math.max(0, devis-t.duree);
  }
  const f=progFile();
  if(!f){ PROG.cle=""; return {un:un, tout:null, activite:encours?progActivite(t, maintenant):""}; }
  let fc=encours?pc/100:0;
  if(encours&&f.imbrique&&t.balayage&&t.balayage.total>0)fc=(Math.max(0, t.balayage.courant-1)+pc/100)/t.balayage.total;
  const somme=v=>v.reduce((x, y)=>x+y, 0);
  const total=somme(f.poids)||1;
  const frac=Math.min(1, (somme(f.poids.slice(0, f.k))+(f.k<f.n?f.poids[f.k]*fc:0))/total);
  const cle=f.nom+"|"+f.n;
  if(PROG.cle!==cle||frac<PROG.f0){ PROG.cle=cle; PROG.t0=maintenant; PROG.f0=frac; }
  const df=frac-PROG.f0, dt=maintenant-PROG.t0;
  let reste=null;
  if(df>=0.02&&dt>=30)reste=dt*(1-frac)/df;                 // mesuré
  else if(f.secondes)reste=total*(1-frac);                  // le devis
  else if(un.reste_s!=null&&!f.imbrique)reste=un.reste_s+(f.n-f.k-1)*((t.duree||0)+un.reste_s);
  if(reste!=null&&un.reste_s!=null)reste=Math.max(reste, un.reste_s);
  return {un:un, activite:encours?progActivite(t, maintenant):"",
    tout:{nom:f.nom, libelle:f.libelle, k:f.k, n:f.n, pct:100*frac, reste_s:frac<1?reste:null}};
}

function progLigne(titre, pct, reste_s, flou){
  const p=Math.round(pct);
  return '<div class="progL"><span class="progT">'+titre+'</span><b>'+(flou?"…":p+" %")+'</b>'+
    '<span class="progR">'+(reste_s!=null?"reste ≈ "+antDuree(reste_s):"")+'</span></div>'+
    '<div class="progJ'+(flou?" flou":"")+'" role="progressbar" aria-valuemin="0" aria-valuemax="100"'+
    (flou?"":' aria-valuenow="'+p+'"')+'><i style="width:'+(flou?100:Math.max(1, p))+'%"></i></div>';
}

/* Le bloc à deux niveaux. `seul` : aussi quand une simulation tourne sans file. */
function progHtml(seul){
  const p=progEtat();
  if(!p.tout&&!(seul&&p.un.encours))return "";
  return '<div class="prog">'+
    (p.tout?progLigne("<b>Ensemble</b> — "+aEsc(p.tout.nom)+" : "+aEsc(p.tout.libelle)+
       " ("+Math.min(p.tout.k+1, p.tout.n)+" / "+p.tout.n+")", p.tout.pct, p.tout.reste_s, false):"")+
    (p.un.encours?progLigne(p.tout?"Cette simulation":"Simulation", p.un.pct, p.un.reste_s, p.un.flou):"")+
    (p.activite?'<p class="progA">'+aEsc(p.activite)+'</p>':"")+'</div>';
}
