"use strict";
/* =============================================================================
   Antenne openEMS — 47-smith.js
   L'ABAQUE DE SMITH ET LE BANC D'ADAPTATION de l'onglet « Smith » des résultats.

   La courbe Z(f) du calcul (au port, ou ramenée au pied de l'antenne) est tracée
   sur l'abaque, et un réseau d'adaptation en L, en Pi ou en T lui est appliqué
   SANS RELANCER openEMS : c'est de l'algèbre sur la courbe déjà rendue.

   Le réseau va DE L'ANTENNE VERS LA SOURCE, comme celui de rechAdapter
   (42-recherche.js), dont le réseau en L est repris tel quel. Le Pi et le T sont
   synthétisés à la fréquence centrale par résistance virtuelle (Q = 2), dans
   leurs deux versions passe-bas et passe-haut ; la meilleure sur la bande reste.

   Les composants ont des pertes : une bobine de facteur Q_L (35 par défaut), un
   condensateur de facteur Q_C (150). La « perte du réseau » est ce que ces
   pertes mangent, hors désadaptation.
   ============================================================================= */
const SMITH={topo:"aucun", el:[], e24:true, pied:false, QL:35, QC:150, f1:0, f2:0, cle:"", survol:null};
const SMITH_E24=[1, 1.1, 1.2, 1.3, 1.5, 1.6, 1.8, 2, 2.2, 2.4, 2.7, 3, 3.3, 3.6, 3.9, 4.3, 4.7, 5.1, 5.6, 6.2, 6.8, 7.5, 8.2, 9.1];
const SMITH_Q=2;   // le Q de la résistance virtuelle du Pi et du T

/* La valeur E24 la plus proche (en rapport, pas en écart). */
function smithE24(v){
  if(!(v>0)||!isFinite(v))return v;
  const d=Math.pow(10, Math.floor(Math.log10(v))), m=v/d;
  let mieux=10;
  for(const e of SMITH_E24.concat(10))if(Math.abs(Math.log(e/m))<Math.abs(Math.log(mieux/m)))mieux=e;
  return +(mieux*d).toPrecision(3);
}

/* Un élément depuis sa réactance série x (Ω) ou sa susceptance parallèle b (S), à la pulsation w. */
function smithElement(pos, v, w){
  const bobine=pos==="serie"?v>0:v<0;
  const val=bobine?(pos==="serie"?v/w:-1/(w*v)):(pos==="serie"?-1/(w*v):v/w);
  return {pos:pos, type:bobine?"L":"C", v:val*(bobine?1e9:1e12)};   // nH ou pF
}

/* Le réseau appliqué à la courbe. → {gr, gi (Γ vu de la source), eff (puissance
   rendue à l'antenne / puissance entrée dans le réseau)}, un point par fréquence. */
function smithChaine(f, zr, zi, el, R0, QL, QC){
  const gr=[], gi=[], eff=[];
  for(let k=0;k<f.length;k++){
    // tension et courant à l'antenne, pour un courant unité
    let vr=zr[k], vi=zi[k], ir=1, ii=0;
    const pAnt=vr*ir+vi*ii, w=2*Math.PI*f[k];
    for(const e of el){
      // l'impédance de l'élément, pertes comprises
      let er, ei;
      if(e.type==="L"){ const x=w*e.v*1e-9; er=x/QL; ei=x; }
      else{ const b=w*e.v*1e-12, g=b/QC, m=g*g+b*b; er=g/m; ei=-b/m; }
      if(e.pos==="serie"){ const a=er*ir-ei*ii, b=er*ii+ei*ir; vr+=a; vi+=b; }
      else{ const m=er*er+ei*ei, a=(vr*er+vi*ei)/m, b=(vi*er-vr*ei)/m; ir+=a; ii+=b; }
    }
    const m=ir*ir+ii*ii, zR=(vr*ir+vi*ii)/m, zI=(vi*ir-vr*ii)/m;
    const d=(zR+R0)*(zR+R0)+zI*zI;
    gr.push(((zR-R0)*(zR+R0)+zI*zI)/d); gi.push(2*zI*R0/d);
    const pIn=vr*ir+vi*ii;
    eff.push(pIn>0?Math.max(0, Math.min(1, pAnt/pIn)):0);
  }
  return {gr:gr, gi:gi, eff:eff};
}

/* Le pire |Γ| en dB sur [f1,f2], et la pire perte du réseau en dB. */
function smithBilan(f, ch, f1, f2){
  let pire=-Infinity, perte=0, n=0;
  for(let k=0;k<f.length;k++){
    if(f[k]<f1||f[k]>f2)continue;
    n++;
    pire=Math.max(pire, 20*Math.log10(Math.max(1e-6, Math.hypot(ch.gr[k], ch.gi[k]))));
    perte=Math.max(perte, -10*Math.log10(Math.max(1e-6, ch.eff[k])));
  }
  return n?{s11:pire, perte:perte}:null;
}

/* Z de la courbe à la fréquence fc, par interpolation. */
function smithZa(f, zr, zi, fc){
  let i=1;
  while(i<f.length-1&&f[i]<fc)i++;
  const t=(fc-f[i-1])/((f[i]-f[i-1])||1);
  return [zr[i-1]+(zr[i]-zr[i-1])*t, zi[i-1]+(zi[i]-zi[i-1])*t];
}

/* La synthèse. "L" : rechAdapter. "pi" et "t" : résistance virtuelle, deux
   signes essayés. → liste d'éléments, de l'antenne vers la source ; [] si rien. */
function smithSynth(topo, f, zr, zi, R0, f1, f2){
  const fc=(f1+f2)/2, w=2*Math.PI*fc;
  if(topo==="L"){
    // sans s11_re/s11_im : rechAdapter prend alors la résistance du port excité, celle de smithR0
    const a=rechAdapter({f:f, z_re:zr, z_im:zi}, f1, f2);
    return a?a.reseau.elements.map(e=>({pos:e.pos==="serie"?"serie":"par", type:e.type, v:e.valeur})):[];
  }
  const [R, X]=smithZa(f, zr, zi, fc);
  if(!(R>0)||!isFinite(R)||!isFinite(X))return [];
  const cand=[];
  for(const s of [1, -1]){
    if(topo==="pi"){
      const D=R*R+X*X, Rp=D/R, B=-X/D, Rv=Math.min(R0, Rp)/(SMITH_Q*SMITH_Q+1);
      const q1=Math.sqrt(R0/Rv-1), q2=Math.sqrt(Rp/Rv-1);
      cand.push([smithElement("par", s*q2/Rp-B, w), smithElement("serie", s*(q1+q2)*Rv, w), smithElement("par", s*q1/R0, w)]);
    }else{
      const Rv=Math.max(R0, R)*(SMITH_Q*SMITH_Q+1), q1=Math.sqrt(Rv/R0-1), q2=Math.sqrt(Rv/R-1);
      cand.push([smithElement("serie", s*q2*R-X, w), smithElement("par", s*(q1+q2)/Rv, w), smithElement("serie", s*q1*R0, w)]);
    }
  }
  let mieux=null;
  for(const el of cand){
    if(el.some(e=>!(e.v>0)||!isFinite(e.v)))continue;
    const b=smithBilan(f, smithChaine(f, zr, zi, el, R0, 1e9, 1e9), f1, f2);
    if(b&&(!mieux||b.s11<mieux.s11))mieux={el:el, s11:b.s11};
  }
  return mieux?mieux.el:[];
}

/* --------------------------------------------------------------------------
   Ce que la page montre
   -------------------------------------------------------------------------- */
function smithR0(){
  const p=typeof antPortExcite==="function"?antPortExcite():null;
  return p&&+p.R>0?+p.R:50;
}

/* La courbe du plan choisi, et la bande d'adaptation (par défaut ±1,5 % autour de la résonance). */
function smithSource(r){
  const pied=SMITH.pied&&Array.isArray(r.z_pied_re);
  const cle=(r.f||[]).length+"|"+r.f0;
  if(SMITH.cle!==cle){
    SMITH.cle=cle; SMITH.topo="aucun"; SMITH.el=[];
    const f0=r.f0||(r.f[0]+r.f[r.f.length-1])/2;
    SMITH.f1=Math.max(r.f[0], f0*0.985); SMITH.f2=Math.min(r.f[r.f.length-1], f0*1.015);
  }
  return {f:r.f, zr:pied?r.z_pied_re:r.z_re, zi:pied?r.z_pied_im:r.z_im, pied:pied};
}

function smithPoser(r){
  const s=smithSource(r);
  SMITH.el=SMITH.topo==="aucun"?[]:smithSynth(SMITH.topo, s.f, s.zr, s.zi, smithR0(), SMITH.f1, SMITH.f2);
  SMITH.el.forEach(function(e){ if(SMITH.e24)e.v=smithE24(e.v); e.v0=e.v; });
}

const smithNom=e=>(e.type==="L"?"Bobine":"Condensateur")+" "+(e.pos==="serie"?"série":"parallèle");
const smithVal=e=>aNb(e.v, e.v<10?2:1)+" "+(e.type==="L"?"nH":"pF");

function smithLecture(r){
  const s=smithSource(r), R0=smithR0();
  const brut=smithBilan(s.f, smithChaine(s.f, s.zr, s.zi, [], R0, 1, 1), SMITH.f1, SMITH.f2);
  if(!brut)return "La bande choisie ne contient aucun point du calcul.";
  const a=SMITH.el.length?smithBilan(s.f, smithChaine(s.f, s.zr, s.zi, SMITH.el, R0, SMITH.QL, SMITH.QC), SMITH.f1, SMITH.f2):null;
  return "Pire S₁₁ dans la bande : <b>"+aNb(brut.s11, 1)+" dB</b> sans réseau"+
    (a?", <b class=\""+(a.s11<=-10?"ok":"ko")+"\">"+aNb(a.s11, 1)+" dB</b> avec — perte du réseau "+aNb(a.perte, 2)+" dB au pire":"")+
    " (référence "+aNb(R0, 0)+" Ω).";
}

function smithBancHtml(r){
  const s=smithSource(r), o=(v, t)=>'<option value="'+v+'"'+(SMITH.topo===v?" selected":"")+">"+t+"</option>";
  return '<div class="smithBanc" id="smithBanc">'+
    '<div class="smithLigne"><label>Réseau d\'adaptation <select data-smith="topo">'+o("aucun", "aucun")+o("L", "en L (2 composants)")+
      o("pi", "en Pi (3)")+o("t", "en T (3)")+"</select></label>"+
      '<label>Bande <input type="text" inputmode="decimal" data-smith="f1" value="'+aNb(SMITH.f1/1e6, 1)+'"> à '+
      '<input type="text" inputmode="decimal" data-smith="f2" value="'+aNb(SMITH.f2/1e6, 1)+'"> MHz</label>'+
      '<label class="ck"><input type="checkbox" data-smith="e24"'+(SMITH.e24?" checked":"")+"> valeurs E24</label>"+
      (Array.isArray(r.z_pied_re)?'<label class="ck"><input type="checkbox" data-smith="pied"'+(s.pied?" checked":"")+
        "> au pied de l'antenne</label>":"")+
      '<label>Q bobine <input type="text" inputmode="numeric" data-smith="QL" value="'+SMITH.QL+'"></label>'+
      '<label>Q condensateur <input type="text" inputmode="numeric" data-smith="QC" value="'+SMITH.QC+'"></label></div>'+
    (SMITH.topo!=="aucun"&&!SMITH.el.length?'<p class="note alerte">Pas de réseau de ce type pour cette impédance et cette bande.</p>':"")+
    SMITH.el.map((e, i)=>'<div class="smithLigne"><span class="smithEl">'+(i+1)+". "+smithNom(e)+' : <b data-smith-val="'+i+'">'+smithVal(e)+
      '</b></span><input type="range" min="-100" max="100" value="'+Math.round(100*Math.log10(e.v/e.v0))+'" data-smith-el="'+i+
      '" aria-label="'+smithNom(e)+'"></div>').join("")+
    (SMITH.el.length?"<small>Du côté de l'antenne (1) vers la source. Les curseurs vont d'un dixième à dix fois la valeur de départ.</small>":"")+
    '<p class="smithLecture" id="smithLecture">'+smithLecture(r)+"</p></div>";
}

function smithLier(box){
  const banc=box.querySelector("#smithBanc");
  if(!banc)return;
  const maj=function(){ const l=box.querySelector("#smithLecture"); if(l)l.innerHTML=smithLecture(antRes()); antCourbeDessiner(); };
  banc.onchange=function(ev){
    const t=ev.target, k=t.dataset.smith;
    if(!k)return;
    const nb=parseFloat(String(t.value).replace(",", "."));
    if(k==="topo")SMITH.topo=t.value;
    else if(k==="e24"||k==="pied")SMITH[k]=t.checked;
    else if(k==="f1"||k==="f2"){ if(nb>0)SMITH[k]=nb*1e6; }
    else if(nb>0)SMITH[k]=nb;
    if(k!=="QL"&&k!=="QC")smithPoser(antRes());
    antResultatsRendre();
  };
  banc.oninput=function(ev){
    const t=ev.target, i=t.dataset.smithEl;
    if(i==null)return;
    const e=SMITH.el[+i];
    e.v=e.v0*Math.pow(10, +t.value/100);
    if(SMITH.e24)e.v=smithE24(e.v);
    banc.querySelector('[data-smith-val="'+i+'"]').textContent=smithVal(e);
    maj();
  };
}

/* L'abaque : grille, cercle ROE = 2, courbe brute et courbe adaptée, la bande en gras. */
function smithDessiner(c, W, H, r){
  const s=smithSource(r), R0=smithR0(), cx=W/2, cy=H/2, R=Math.min(W, H)/2-12;
  const px=(gr, gi)=>[cx+gr*R, cy-gi*R];
  c.save();
  c.beginPath(); c.arc(cx, cy, R, 0, 2*Math.PI); c.fillStyle="#10151c"; c.fill();
  c.strokeStyle="#5a6675"; c.lineWidth=1; c.stroke();
  c.save(); c.clip();
  c.strokeStyle="#2c3644";
  for(const v of [0.2, 0.5, 1, 2, 5]){
    c.beginPath(); c.arc(cx+v/(1+v)*R, cy, R/(1+v), 0, 2*Math.PI); c.stroke();
    for(const sg of [1, -1]){ c.beginPath(); c.arc(cx+R, cy-sg*R/v, R/v, 0, 2*Math.PI); c.stroke(); }
  }
  c.beginPath(); c.moveTo(cx-R, cy); c.lineTo(cx+R, cy); c.stroke();
  c.restore();
  c.setLineDash([4, 3]); c.strokeStyle="#f2c744";
  c.beginPath(); c.arc(cx, cy, R/3, 0, 2*Math.PI); c.stroke(); c.setLineDash([]);
  c.fillStyle="#f2c744"; c.font="10px sans-serif"; c.fillText("ROE 2", cx+R/3+3, cy-3);
  c.fillStyle="#8a96a6";
  for(const v of [0.2, 0.5, 1, 2, 5]){ const p=px((v-1)/(v+1), 0); c.fillText(aNb(v*R0, 0), p[0]+2, p[1]+11); }

  const courbes=[{ch:smithChaine(s.f, s.zr, s.zi, [], R0, 1, 1), couleur:"#3fa0ea", nom:"sans réseau"+(s.pied?" (au pied)":"")}];
  if(SMITH.el.length)courbes.push({ch:smithChaine(s.f, s.zr, s.zi, SMITH.el, R0, SMITH.QL, SMITH.QC), couleur:"#4cc38a", nom:"avec le réseau"});
  let pres=null;
  for(const q of courbes){
    for(const gras of [false, true]){
      c.beginPath(); c.strokeStyle=q.couleur; c.lineWidth=gras?2.6:1; c.globalAlpha=gras?1:0.55;
      let leve=true;
      for(let k=0;k<s.f.length;k++){
        const dedans=s.f[k]>=SMITH.f1&&s.f[k]<=SMITH.f2;
        if(gras&&!dedans){ leve=true; continue; }
        const p=px(q.ch.gr[k], q.ch.gi[k]);
        if(leve)c.moveTo(p[0], p[1]); else c.lineTo(p[0], p[1]);
        leve=false;
        if(!gras&&SMITH.survol){
          const d=Math.hypot(p[0]-SMITH.survol[0], p[1]-SMITH.survol[1]);
          if(d<16&&(!pres||d<pres.d))pres={d:d, p:p, k:k, q:q};
        }
      }
      c.stroke();
    }
    c.globalAlpha=1;
  }
  if(pres){
    const g=[pres.q.ch.gr[pres.k], pres.q.ch.gi[pres.k]], d=(1-g[0])*(1-g[0])+g[1]*g[1];
    const zr=R0*(1-g[0]*g[0]-g[1]*g[1])/d, zi=R0*2*g[1]/d;
    c.fillStyle=pres.q.couleur; c.beginPath(); c.arc(pres.p[0], pres.p[1], 4, 0, 2*Math.PI); c.fill();
    const t=aNb(s.f[pres.k]/1e6, 1)+" MHz   Z = "+aNb(zr, 1)+(zi>=0?" + ":" − ")+aNb(Math.abs(zi), 1)+"j Ω   S₁₁ "+
      aNb(20*Math.log10(Math.max(1e-6, Math.hypot(g[0], g[1]))), 1)+" dB";
    c.font="12px sans-serif"; c.fillStyle="#e6edf3"; c.fillText(t, 8, 14);
  }
  c.restore();
  const lg=document.getElementById("legende");
  if(lg)lg.innerHTML=courbes.map(q=>'<span><i style="background:'+q.couleur+'"></i>'+q.nom+"</span>").join("")+
    "<span>en gras : la bande choisie · tirets jaunes : ROE = 2 (−9,5 dB)</span>";
}
