/*
 * Réglages de PFS : liste de prix et grades internes / export.
 *   GET /reglages         tout PFS peut lire (l'application a besoin des prix)
 *   PUT /reglages/prix    administrateur seulement
 *   PUT /reglages/grades  administrateur seulement
 * Administrateurs : variable ADMINS (courriels séparés par des virgules) dans wrangler.toml.
 * Rien n'est rempli d'avance : aucun prix ni grade n'est inventé.
 */
import { ESSENCES } from '../../app/config.js';
import { GRADES } from '../../app/moteur/nhla.js';

export const EPAISSEURS = [4, 5, 6, 8, 10, 12];
const VIDE = { prix: { liste: [] }, grades: { internes: [], exports: [] } };

// ADMINS = "*" : tout compte PFS connecté (le serveur a déjà vérifié qu'il finit par @pfstarmand.com).
export const estAdmin = (env, qui) => {
  const liste = String(env.ADMINS || '').toLowerCase().split(',').map(s => s.trim()).filter(Boolean);
  return liste.includes('*') || liste.includes(qui.courriel) || qui.courriel === 'essai@local';
};   // mode essai : seulement possible sur localhost (voir auth.js)

const nombre = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const texte = (v, min, max) => typeof v === 'string' && v.trim().length >= min && v.length <= max;

/** Vérifie et nettoie la liste de prix. Renvoie { erreur } ou { valeur }. */
export function verifierPrix(corps) {
  const l = corps && corps.liste;
  if (!Array.isArray(l) || l.length > ESSENCES.length * EPAISSEURS.length * GRADES.length) return { erreur: 'Liste de prix invalide.' };
  const vus = new Set(), propre = [];
  for (const p of l) {
    if (!ESSENCES.includes(p.essence)) return { erreur: `Essence inconnue : ${p.essence}` };
    if (!EPAISSEURS.includes(p.epaisseur)) return { erreur: `Épaisseur invalide : ${p.epaisseur}` };
    if (!GRADES.includes(p.grade)) return { erreur: `Grade invalide : ${p.grade}` };
    if (!nombre(p.prix, 0, 100000)) return { erreur: `Prix invalide pour ${p.essence} ${p.epaisseur}/4 ${p.grade}.` };
    const k = `${p.essence}|${p.epaisseur}|${p.grade}`;
    if (vus.has(k)) return { erreur: `Prix en double : ${p.essence} ${p.epaisseur}/4 ${p.grade}.` };
    vus.add(k); propre.push({ essence: p.essence, epaisseur: p.epaisseur, grade: p.grade, prix: Math.round(p.prix * 100) / 100 });
  }
  return { valeur: { liste: propre } };
}

/** Vérifie et nettoie les grades internes et export de PFS. */
export function verifierGrades(corps) {
  const { internes, exports } = corps || {};
  if (!Array.isArray(internes) || !Array.isArray(exports) || internes.length > 100 || exports.length > 100) return { erreur: 'Listes de grades invalides.' };
  const nettoyer = (g, type) => {
    if (!texte(g.code, 1, 20)) return `Code de grade ${type} manquant ou trop long.`;
    if (g.nom != null && !texte(g.nom, 0, 80)) return `Nom trop long : ${g.code}.`;
    if (g.grade_nhla && !GRADES.includes(g.grade_nhla)) return `Grade NHLA invalide pour ${g.code}.`;
    return null;
  };
  const codesExport = new Set();
  for (const g of exports) {
    const e = nettoyer(g, 'export'); if (e) return { erreur: e };
    const c = g.code.trim(); if (codesExport.has(c)) return { erreur: `Code export en double : ${c}.` }; codesExport.add(c);
  }
  const codesInt = new Set();
  for (const g of internes) {
    const e = nettoyer(g, 'interne'); if (e) return { erreur: e };
    const c = g.code.trim(); if (codesInt.has(c)) return { erreur: `Code interne en double : ${c}.` }; codesInt.add(c);
    if (g.export && !codesExport.has(String(g.export).trim())) return { erreur: `Le grade interne ${c} renvoie au grade export ${g.export}, qui n'existe pas.` };
  }
  const base = g => ({ code: g.code.trim(), nom: (g.nom || '').trim(), grade_nhla: g.grade_nhla || '' });
  return { valeur: { exports: exports.map(base), internes: internes.map(g => ({ ...base(g), export: (g.export || '').trim() })) } };
}

/** GET /reglages */
export async function lire(env, qui) {
  const { results } = await env.DB.prepare('SELECT cle, valeur, modifie_le, modifie_par FROM reglages').bind().all();
  const r = { ...structuredClone(VIDE), modifie: {} };
  for (const x of results) { try { r[x.cle] = JSON.parse(x.valeur); r.modifie[x.cle] = { le: x.modifie_le, par: x.modifie_par }; } catch {} }
  const h = await env.DB.prepare('SELECT quand, courriel, cle, resume FROM reglages_historique ORDER BY id DESC LIMIT 20').bind().all();
  return { prix: r.prix, grades: r.grades, modifie: r.modifie, historique: h.results, admin: estAdmin(env, qui) };
}

/** PUT /reglages/{prix|grades} */
export async function ecrire(env, qui, cle, corps) {
  if (!estAdmin(env, qui)) return { statut: 403, corps: { erreur: 'Réservé à l\'administrateur.' } };
  const v = cle === 'prix' ? verifierPrix(corps) : cle === 'grades' ? verifierGrades(corps) : { erreur: 'Réglage inconnu.' };
  if (v.erreur) return { statut: 400, corps: { erreur: v.erreur } };
  const avant = await env.DB.prepare('SELECT valeur FROM reglages WHERE cle = ?1').bind(cle).first();
  const quand = new Date().toISOString(), json = JSON.stringify(v.valeur);
  const resume = cle === 'prix' ? `${v.valeur.liste.length} prix` : `${v.valeur.internes.length} grade(s) interne(s), ${v.valeur.exports.length} grade(s) export`;
  await env.DB.prepare(
    `INSERT INTO reglages (cle, valeur, modifie_le, modifie_par) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur, modifie_le = excluded.modifie_le, modifie_par = excluded.modifie_par`
  ).bind(cle, json, quand, qui.courriel).run();
  await env.DB.prepare('INSERT INTO reglages_historique (quand, courriel, cle, resume, avant) VALUES (?1, ?2, ?3, ?4, ?5)')
    .bind(quand, qui.courriel, cle, resume, avant ? avant.valeur : null).run();
  return { statut: 200, corps: { ok: true, [cle]: v.valeur } };
}
