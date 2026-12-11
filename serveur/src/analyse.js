/*
 * Analyse d'une photo de planche par l'IA (API Anthropic).
 * Repris du prototype, avec deux changements :
 *  - l'IA donne les boîtes en PIXELS (plus précis), le serveur les convertit en fractions 0–1
 *    pour que l'application reçoive exactement le même format qu'avant ;
 *  - la réponse est forcée en JSON valide (sortie structurée), avec la liste des essences PFS.
 */
import { ESSENCES } from '../../app/config.js';

export const EPAISSEURS = ['4/4', '5/4', '6/4', '8/4', '10/4', '12/4', 'inconnue'];

const boite = {
  type: 'object', additionalProperties: false, required: ['x0', 'y0', 'x1', 'y1'],
  properties: { x0: { type: 'number' }, y0: { type: 'number' }, x1: { type: 'number' }, y1: { type: 'number' } },
};

export const SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['planche', 'defauts', 'largeur_po', 'longueur_pi', 'echelle', 'essence', 'confiance_essence', 'couleur', 'epaisseur', 'remarque'],
  properties: {
    planche: boite,
    defauts: {
      type: 'array',
      items: {
        type: 'object', additionalProperties: false, required: ['type', 'x0', 'y0', 'x1', 'y1'],
        properties: { type: { type: 'string' }, ...boite.properties },
      },
    },
    largeur_po: { type: 'number' },
    longueur_pi: { type: 'number' },
    echelle: { type: 'string', enum: ['ruban', 'feuille', 'objet', 'aucune'] },
    essence: { type: 'string', enum: [...ESSENCES, 'Inconnue'] },
    confiance_essence: { type: 'string', enum: ['haute', 'moyenne', 'basse'] },
    couleur: { type: 'string' },
    epaisseur: { type: 'string', enum: EPAISSEURS },
    remarque: { type: 'string' },
  },
};

export function consigne(largeur, hauteur, avecBout, essenceDonnee = '', largeurDonnee = 0) {
  return `Tu es un classeur de bois franc NHLA. Sur la première photo, il y a UNE planche de bois scié (une face). Trouve la planche et tous ses défauts visibles qui empêchent une coupe claire : nœuds, fentes, gerces, flache, pourriture, trous, moelle, taches fortes, et les nœuds du chant visibles depuis cette face.
LA PLANCHE SEULEMENT : la planche est souvent posée sur un tapis (souvent noir ou foncé), une table, un convoyeur, le plancher ou d'autres planches. Le fond n'est JAMAIS la planche. La boîte "planche" couvre uniquement le bois de cette planche : ses bords sont les arêtes où le bois s'arrête et où le fond commence. N'inclus pas le tapis, son contour, ses motifs ni son ombre. S'il y a plusieurs planches, prends la plus grande et la plus centrée. Les défauts sont toujours À L'INTÉRIEUR de la boîte "planche" : ne marque jamais une tache, un trou ou une marque du fond.
COORDONNÉES : la première photo fait ${largeur} × ${hauteur} pixels. Donne chaque boîte en pixels de cette photo (x0,y0 = coin en haut à gauche ; x1,y1 = coin en bas à droite ; x vers la droite, y vers le bas). Encadre chaque défaut serré. La boîte "planche" suit la planche au plus près.
${largeurDonnee
    ? `MESURES : le classeur a mesuré la largeur au ruban : ${largeurDonnee} po. Mets largeur_po = ${largeurDonnee}. Sers-toi de cette largeur comme échelle : mesure la largeur de la planche en pixels, puis la longueur en pixels, et calcule la longueur en pieds par proportion (arrondie au pied entier inférieur, règle NHLA). Mets echelle = "objet".`
    : `MESURES : trouve une référence d'échelle dans la photo. D'abord un ruban à mesurer ou une règle (lis les graduations). Sinon une feuille de papier lettre 8½ × 11 po posée sur ou à côté de la planche. Sinon un objet de taille connue (bloc de béton 16 po, tuile de plancher 12 po). Avec cette échelle, mesure la largeur de la planche en pouces (au 1/4 po près) et la longueur en pieds (arrondie au pied entier inférieur, règle NHLA). Si aucune échelle n'est visible, donne ta meilleure estimation et mets echelle = "aucune".`}
${essenceDonnee
    ? `ESSENCE : le classeur a confirmé que c'est du ${essenceDonnee}. Mets essence = "${essenceDonnee}" et confiance_essence = "haute". Tiens-en compte pour les défauts : la couleur normale du cœur et du bois décoloré de cette essence n'est pas un défaut à elle seule.`
    : `ESSENCE : choisis parmi ${ESSENCES.join(', ')}. (Plaine = soft maple ; Merisier = yellow birch.) Regarde le grain, les pores, les rayons, la couleur du cœur et de l'aubier. L'éclairage peut tromper : l'érable et le merisier se ressemblent, regarde surtout le grain et les pores. Si tu hésites, mets confiance_essence = "basse". Si ce n'est aucune de ces essences, mets "Inconnue".`}
${avecBout
    ? "ÉPAISSEUR : la deuxième photo montre le bout de la même planche. Sers-t'en pour l'essence (cernes, pores) et pour l'épaisseur en quarts de pouce (4/4 = 1 po, 5/4, 6/4, 8/4, 10/4, 12/4)."
    : 'ÉPAISSEUR : mets "inconnue" sauf si elle se lit clairement sur la photo.'}
REMARQUE : une phrase courte en français.`;
}

const borne = x => Math.max(0, Math.min(1, x));
/** Boîte en pixels → [x0,y0,x1,y1] en fractions 0–1, coins remis dans l'ordre. */
export function enFractions(b, largeur, hauteur) {
  const xs = [b.x0 / largeur, b.x1 / largeur].map(borne), ys = [b.y0 / hauteur, b.y1 / hauteur].map(borne);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

export class ErreurAnalyse extends Error {
  constructor(message, statut) { super(message); this.statut = statut; }
}

/**
 * Appelle l'IA et renvoie le résultat au format de l'application.
 * @param client client Anthropic (ou un faux client dans les tests)
 * @param p { modele, image (base64 JPEG), largeur, hauteur, bout (base64 JPEG ou null) }
 */
export async function analyserPhoto(client, { modele, image, largeur, hauteur, bout, essence = '', largeurPo = 0 }) {
  const essenceDonnee = ESSENCES.includes(essence) ? essence : '';
  const largeurDonnee = +largeurPo > 0 && +largeurPo <= 48 ? Math.round(+largeurPo * 8) / 8 : 0;
  const contenu = [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: image } }];
  if (bout) contenu.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: bout } });
  contenu.push({ type: 'text', text: consigne(largeur, hauteur, !!bout, essenceDonnee, largeurDonnee) });

  const rep = await client.beta.messages.create({
    model: modele,
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { format: { type: 'json_schema', schema: SCHEMA } },
    messages: [{ role: 'user', content: contenu }],
  });

  if (rep.stop_reason === 'refusal') throw new ErreurAnalyse('L\'IA a refusé cette photo. Encadre à la main.', 422);
  if (rep.stop_reason === 'max_tokens') throw new ErreurAnalyse('Réponse de l\'IA incomplète. Réessaie.', 502);
  const texte = (rep.content || []).filter(c => c.type === 'text').map(c => c.text).join('');
  let v;
  try { v = JSON.parse(texte); } catch { throw new ErreurAnalyse('Réponse de l\'IA illisible. Réessaie.', 502); }
  if (!v || !v.planche) throw new ErreurAnalyse('L\'IA n\'a pas trouvé la planche. Encadre-la à la main.', 422);

  const planche = enFractions(v.planche, largeur, hauteur);
  // Un défaut dont le centre est hors de la planche est sur le fond (tapis, table) : on l'ignore.
  const dansPlanche = b => { const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2; return cx >= planche[0] && cx <= planche[2] && cy >= planche[1] && cy <= planche[3]; };
  return {
    planche,
    defauts: (v.defauts || []).map(d => ({ type: d.type, box: enFractions(d, largeur, hauteur) }))
      .filter(d => d.box[2] > d.box[0] && d.box[3] > d.box[1] && dansPlanche(d.box)),
    largeur_po: v.largeur_po,
    longueur_pi: v.longueur_pi,
    echelle: v.echelle,
    essence: v.essence === 'Inconnue' ? '' : v.essence,
    confiance_essence: v.confiance_essence,
    couleur: v.couleur,
    epaisseur: v.epaisseur,
    remarque: v.remarque,
    modele: rep.model,
  };
}
