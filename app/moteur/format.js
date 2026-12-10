/* Lecture et affichage des mesures — copié tel quel du prototype. */

/** Lit « 6 1/4 », « 6,25 », « 6.25 », « 1/2 ». Renvoie NaN si illisible ou ≤ 0. */
export function num(v){v=String(v||'').trim().replace(',','.');if(!v)return NaN;const m=v.match(/^(\d+(?:\.\d+)?)?\s*(?:(\d+)\s*\/\s*(\d+))?$/);if(!m)return NaN;let n=m[1]?+m[1]:0;if(m[2])n+=m[2]/m[3];return n>0?n:NaN}

/** Pouces en fractions de 1/8 : 6.25 → « 6¼ ». */
export function frac(x){const w=Math.floor(x+1e-9),r=Math.round((x-w)*8)/8;if(r>=1)return String(w+1);const f={0.125:'⅛',0.25:'¼',0.375:'⅜',0.5:'½',0.625:'⅝',0.75:'¾',0.875:'⅞'}[r];return f?(w?w:'')+f:String(w)}

/** Nombre à 2 décimales max, virgule décimale : 4.6875 → « 4,69 ». */
export const fr=x=>String(Math.round(x*100)/100).replace('.',',');
