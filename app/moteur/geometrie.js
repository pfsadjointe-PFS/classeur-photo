/*
 * Photo → planche redressée — logique copiée du prototype (fonctions vert et toBoard).
 * Seule différence : on passe la largeur et la hauteur de l'image au lieu de l'objet image,
 * pour que le calcul marche aussi sans navigateur (tests, serveur).
 *
 * box et defs sont en fractions de l'image : [x0,y0,x1,y1].
 */

/** Vrai si la planche est debout sur la photo. */
export const vert=(box,imgW,imgH)=>{const [x0,y0,x1,y1]=box;return (y1-y0)*imgH>(x1-x0)*imgW};

/** Convertit les défauts de la photo en défauts de planche {a0,a1,c0,c1}. */
export function toBoard(box,defs,imgW,imgH){
 const [bx0,by0,bx1,by1]=box,bw=bx1-bx0,bh=by1-by0,v=vert(box,imgW,imgH),cl=x=>Math.max(0,Math.min(1,x));
 return defs.map(d=>{const [x0,y0,x1,y1]=d;return v?{a0:cl((y0-by0)/bh),a1:cl((y1-by0)/bh),c0:cl((bx1-x1)/bw),c1:cl((bx1-x0)/bw)}:{a0:cl((x0-bx0)/bw),a1:cl((x1-bx0)/bw),c0:cl((y0-by0)/bh),c1:cl((y1-by0)/bh)}}).filter(d=>d.a1>d.a0&&d.c1>d.c0)}
