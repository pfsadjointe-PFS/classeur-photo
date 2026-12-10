/*
 * Hors ligne : la planche en cours (« brouillon ») et la file d'attente de l'IA.
 *
 * - Une photo prise sans réseau est marquée ia = 'attente'. Au retour du réseau, l'IA l'analyse,
 *   SAUF si le classeur l'a déjà encadrée à la main : le classeur a le dernier mot.
 * - La planche en cours est gardée sur l'appareil : si le téléphone ferme l'application
 *   (ça arrive avec l'appareil photo sur iPhone), on la retrouve en revenant.
 * Fonctions pures ici ; la mémoire du téléphone est dans registre.js.
 */

export const CHAMPS = ['w', 'l', 'ep', 'es', 'px', 'tno', 'tcl'];

/** Faces à envoyer à l'IA quand le réseau revient. */
export const aAnalyser = faces => faces.map((f, i) => i).filter(i => faces[i].img && faces[i].ia === 'attente' && !faces[i].box);

/** Nombre de photos qui attendent l'IA. */
export const nbEnAttente = faces => faces.filter(f => f.img && f.ia === 'attente').length;

/** Marque les faces en attente : celles sans box qui ne sont pas déjà analysées. */
export function mettreEnAttente(faces, indices) {
  for (const i of indices) if (faces[i] && faces[i].img && faces[i].ia !== 'faite') faces[i].ia = 'attente';
}

/** Au retour du réseau : les faces encadrées à la main sortent de la file. Renvoie combien en sont sorties. */
export function retirerEncadrees(faces) {
  let n = 0;
  for (const f of faces) if (f.ia === 'attente' && f.box) { f.ia = null; n++; }
  return n;
}

/** Copie de la planche en cours, prête à garder. versBlob : image → Blob (asynchrone). */
export async function instantane({ id, faces, bout, champs, drapeaux }, versBlob) {
  const vide = faces.every(f => !f.img) && !bout.img && CHAMPS.every(k => !champs[k] || ['ep', 'es', 'px'].includes(k));   // épaisseur, essence et prix seuls ne font pas une planche
  if (vide) return null;
  return {
    id, garde_le: new Date().toISOString(),
    faces: await Promise.all(faces.map(async f => ({ img: f.img ? await versBlob(f.img) : null, box: f.box, defs: f.defs, tool: f.tool, ia: f.ia || null }))),
    bout: bout.img ? await versBlob(bout.img) : null,
    champs: Object.fromEntries(CHAMPS.map(k => [k, champs[k] ?? ''])),
    drapeaux: { ...drapeaux },
  };
}

/** Remet la planche gardée en place. versImage : Blob → image (asynchrone). Une photo illisible est simplement oubliée. */
export async function restaurer(b, faces, bout, versImage) {
  const lireImg = async x => { if (!x) return null; try { return await versImage(x); } catch { return null; } };
  for (let i = 0; i < faces.length; i++) {
    const s = b.faces?.[i] || {}, img = await lireImg(s.img);
    Object.assign(faces[i], { img, box: img ? s.box || null : null, defs: img ? s.defs || [] : [], tool: s.tool || 'box', ia: img ? s.ia || null : null });
  }
  bout.img = await lireImg(b.bout);
  return { id: b.id, champs: b.champs || {}, drapeaux: b.drapeaux || {} };
}
