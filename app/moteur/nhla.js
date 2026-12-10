/*
 * Moteur de règles NHLA — Produits Forestiers St-Armand
 *
 * Copié TEL QUEL du prototype PFS_Classeur_Photo_NHLA.html (section « Règles NHLA »).
 * Ne pas réécrire : le test tests/non-regression.test.js compare ce module au prototype.
 *
 * Unités :
 *   W  = largeur de la planche en pouces
 *   L  = longueur de la planche en pieds
 *   Défauts d'une face : {a0,a1,c0,c1} en fractions 0–1
 *     a = le long de la planche (longueur), c = en travers (largeur)
 *   Coupes : {x0,x1,y0,y1} en pouces (x = longueur, y = largeur), u = unités
 */

/** Marge gardée autour de chaque défaut, en pouces. */
export const MARGIN = 0.25;

/** Règles par grade pour une surface mesurée sm (pi²). */
export function rules(sm){const c=(v,a,b)=>Math.max(a,Math.min(b,v));return[
 {g:'FAS',need:sm*10,max:c(Math.floor(sm/4),1,4),min:[[4,5],[3,7]]},
 {g:'No. 1 Common',need:sm===1?12:sm===2?18:sm*8,max:sm<=2?1:c(Math.floor((sm+1)/3),1,5),min:[[4,2],[3,3]]},
 {g:'No. 2A Common',need:sm===1?8:sm*6,max:c(Math.floor(sm/2),1,7),min:[[3,2]]},
 {g:'No. 3A Common',need:sm*4,max:12,min:[[3,2]]}]}

/** Toutes les coupes claires possibles, triées de la plus grande à la plus petite. */
export function cands(W,Lin,obs,min){
 const xs=[0,Lin],ys=[0,W];for(const o of obs){xs.push(o.x0,o.x1);ys.push(o.y0,o.y1)}
 const X=[...new Set(xs.map(v=>Math.max(0,Math.min(Lin,v))))].sort((a,b)=>a-b),Y=[...new Set(ys.map(v=>Math.max(0,Math.min(W,v))))].sort((a,b)=>a-b);
 const out=[];
 for(let i=0;i<X.length;i++)for(let j=i+1;j<X.length;j++){const lf=(X[j]-X[i])/12;
  for(let k=0;k<Y.length;k++)for(let m=k+1;m<Y.length;m++){const w=Y[m]-Y[k];
   if(!min.some(([mw,ml])=>w>=mw-1e-6&&lf>=ml-1e-6))continue;
   const r={x0:X[i],x1:X[j],y0:Y[k],y1:Y[m]};
   if(obs.some(o=>o.x0<r.x1-1e-6&&o.x1>r.x0+1e-6&&o.y0<r.y1-1e-6&&o.y1>r.y0+1e-6))continue;
   r.u=w*lf;out.push(r)}}
 return out.sort((a,b)=>b.u-a.u)}

/** Meilleure combinaison de coupes pour un grade (recherche limitée). */
export function bestCuts(W,Lin,obs,rule){
 const go=(o,d)=>{if(!d)return{u:0,cuts:[]};const cs=cands(W,Lin,o,rule.min);if(!cs.length)return{u:0,cuts:[]};
  const B=rule.max-d<2?5:1;let best={u:0,cuts:[]};
  for(const c of cs.slice(0,B)){const r=go(o.concat([c]),d-1);if(c.u+r.u>best.u)best={u:c.u+r.u,cuts:[c,...r.cuts]}}
  return best};
 return go(obs,rule.max)}

/**
 * Classe une face.
 * @param bd défauts de la face {a0,a1,c0,c1}
 * @param W largeur (po) @param L longueur (pi)
 * @returns {sm, res, rank} — rank : 0 FAS, 1 No. 1 C, 2 No. 2A, 3 No. 3A, 4 moins
 */
export function gradeFace(bd,W,L){
 const Lin=L*12,sm=Math.max(1,Math.floor(W*L/12+0.5));
 const obs=bd.map(d=>({x0:d.a0*Lin-MARGIN,x1:d.a1*Lin+MARGIN,y0:d.c0*W-MARGIN,y1:d.c1*W+MARGIN}));
 const res=rules(sm).map(r=>{const b=bestCuts(W,Lin,obs,r);return{...r,u:b.u,cuts:b.cuts,ok:b.u>=r.need-1e-6}});
 const rank=res.findIndex(r=>r.ok);return{sm,res,rank:rank<0?4:rank}}

/** Grade de la planche à partir des faces classées (gradeFace). */
export function boardGrade(W,L,fs){
 if(L<4||W<3)return{g:'Hors normes',why:'Moins de 3 po × 4 pi.'};
 const rk=fs.map(f=>f.rank),best=Math.min(...rk),worst=Math.max(...rk),two=fs.length>1;
 if(W>=6&&L>=8&&best===0&&worst===0&&two)return{g:'FAS'};
 if(W>=6&&L>=8&&best===0&&worst<=1&&two)return{g:'F1F'};
 if(W>=4&&L>=6&&best===0&&worst<=1&&two)return{g:'Selects'};
 if(!two&&W>=4&&L>=6&&best===0)return{g:'FAS / Selects ?',why:'Une seule face. Ajoute la face 2.'};
 return{g:['No. 1 Common','No. 1 Common','No. 2A Common','No. 3A Common','3B ou moins'][worst]}}

/* ---- Ajouts (mêmes formules que le prototype, regroupées ici) ---- */

/** Volume en pmp. ep = épaisseur en quarts (4 = 4/4), W en po, L en pi. */
export const volumePmp=(ep,W,L)=>ep/4*W*L/12;

/** Valeur en $ à partir d'un prix en $ / 1000 pmp. */
export const valeur=(pmp,px)=>pmp*px/1000;

/** Liste ordonnée des grades, du meilleur au moins bon. */
export const GRADES=['FAS','F1F','Selects','No. 1 Common','No. 2A Common','No. 3A Common','3B ou moins'];

/**
 * Raccourci : classe une planche complète comme le fait l'écran du prototype.
 * @param faces tableau de 1 ou 2 listes de défauts
 */
export function classer(W,L,faces){
 const fs=faces.map(bd=>gradeFace(bd,W,L)),bg=boardGrade(W,L,fs);
 const pi=fs.reduce((a,f,i)=>f.rank>=fs[a].rank?i:a,0),poor=fs[pi];
 const gi=['No. 1 Common','No. 2A Common','No. 3A Common'].includes(bg.g)?poor.res.findIndex(r=>r.g===bg.g):bg.g==='3B ou moins'?3:Math.min(poor.rank,3);
 const show=poor.res[Math.max(0,gi)],nxt=gi>0?poor.res[gi-1]:null;
 return{grade:bg.g,why:bg.why,faces:fs,pire:pi,sm:poor.sm,unites:poor.sm*12,coupes:show,suivant:nxt}}
