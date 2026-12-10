/*
 * Registre commun des planches classées.
 *   PUT /planches/{id}           enregistre (ou met à jour) une planche — seulement celle de la personne
 *   GET /planches?depuis&jusqua  liste les planches (tout PFS)
 *   GET /photos/{id}/{nom}       photo réduite (face1, face2 ou bout)
 * Les données vont dans D1 (env.DB), les photos dans R2 (env.PHOTOS).
 */
import { GRADES } from '../../app/moteur/nhla.js';

export const GRADES_APP = [...GRADES, 'Hors normes', 'FAS / Selects ?'];
export const NOMS_PHOTOS = ['face1', 'face2', 'bout'];
const PHOTO_MAX = 600_000;   // caractères base64 par photo réduite (≈ 450 Ko)
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const nombre = (v, min, max) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const texte = (v, max) => v == null || v === '' || (typeof v === 'string' && v.length <= max);
const fraction = b => Array.isArray(b) && b.length === 4 && b.every(x => nombre(x, 0, 1));

/** Vérifie une planche envoyée par l'application. Renvoie un message d'erreur, ou null si tout est bon. */
export function verifierPlanche(id, p) {
  if (!UUID.test(id)) return 'Identifiant invalide.';
  if (!p || typeof p !== 'object') return 'Planche manquante.';
  if (typeof p.classee_le !== 'string' || Number.isNaN(Date.parse(p.classee_le))) return 'Date invalide.';
  if (!texte(p.no_planche, 40) || !texte(p.essence, 60)) return 'Numéro ou essence invalide.';
  if (![4, 5, 6, 8, 10, 12].includes(p.epaisseur)) return 'Épaisseur invalide.';
  if (!nombre(p.largeur_po, 0.5, 40) || !nombre(p.longueur_pi, 1, 30)) return 'Dimensions invalides.';
  if (!nombre(p.surface_pi2, 1, 200) || !nombre(p.unites, 12, 2400)) return 'Surface invalide.';
  if (!GRADES_APP.includes(p.grade_app)) return 'Grade de l\'application invalide.';
  if (p.grade_classeur && !GRADES.includes(p.grade_classeur)) return 'Grade du classeur invalide.';
  if (!nombre(p.pmp, 0, 1000) || !nombre(p.prix ?? 0, 0, 100000) || !nombre(p.valeur ?? 0, 0, 100000)) return 'Volume ou valeur invalide.';
  const c = p.coupes;
  if (!c || !Array.isArray(c.liste) || c.liste.length > 12 || !c.liste.every(x => nombre(x.largeur_po, 0, 40) && nombre(x.longueur_pi, 0, 30) && nombre(x.unites, 0, 2400))) return 'Coupes invalides.';
  if (!Array.isArray(p.faces) || p.faces.length < 1 || p.faces.length > 2) return 'Faces invalides.';
  for (const f of p.faces) if (!fraction(f.box) || !Array.isArray(f.defs) || f.defs.length > 200 || !f.defs.every(fraction)) return 'Défauts invalides.';
  const ph = p.photos || {};
  for (const [k, v] of Object.entries(ph)) {
    if (!NOMS_PHOTOS.includes(k)) return 'Photo inconnue.';
    if (typeof v !== 'string' || v.length > PHOTO_MAX || !/^[A-Za-z0-9+/=]+$/.test(v)) return 'Photo trop grosse ou illisible.';
  }
  return null;
}

const b64EnOctets = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/** PUT /planches/{id} */
export async function enregistrer(env, qui, id, p) {
  const err = verifierPlanche(id, p);
  if (err) return { statut: 400, corps: { erreur: err } };

  const deja = await env.DB.prepare('SELECT courriel FROM planches WHERE id = ?1').bind(id).first();
  if (deja && deja.courriel !== qui.courriel) return { statut: 403, corps: { erreur: 'Cette planche a été enregistrée par quelqu\'un d\'autre.' } };

  const noms = Object.keys(p.photos || {});
  for (const n of noms) await env.PHOTOS.put(`planches/${id}/${n}.jpg`, b64EnOctets(p.photos[n]), { httpMetadata: { contentType: 'image/jpeg' } });

  const c = p.coupes;
  const v = [
    id, new Date(p.classee_le).toISOString(), new Date().toISOString(), qui.courriel, qui.nom || null,
    p.no_planche || null, p.essence || null, p.epaisseur, p.largeur_po, p.longueur_pi, Math.round(p.surface_pi2), Math.round(p.unites),
    p.grade_app, p.grade_classeur || null,
    JSON.stringify({ grade: String(c.grade || ''), requis: +c.requis || 0, total: +c.total || 0, liste: c.liste.map(x => ({ largeur_po: x.largeur_po, longueur_pi: x.longueur_pi, unites: x.unites })) }),
    p.pmp, p.prix || null, p.valeur || null,
    JSON.stringify(p.faces.map(f => ({ box: f.box, defs: f.defs }))),
    p.ia ? 1 : 0, noms.length ? JSON.stringify(noms) : null, String(p.version_moteur || '').slice(0, 20) || null,
  ];
  await env.DB.prepare(
    `INSERT INTO planches (id, classee_le, recue_le, courriel, nom, no_planche, essence, epaisseur, largeur_po, longueur_pi,
       surface_pi2, unites, grade_app, grade_classeur, coupes, pmp, prix, valeur, faces, ia, photos, version_moteur)
     VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?13,?14,?15,?16,?17,?18,?19,?20,?21,?22)
     ON CONFLICT(id) DO UPDATE SET
       classee_le=excluded.classee_le, recue_le=excluded.recue_le, nom=excluded.nom, no_planche=excluded.no_planche,
       essence=excluded.essence, epaisseur=excluded.epaisseur, largeur_po=excluded.largeur_po, longueur_pi=excluded.longueur_pi,
       surface_pi2=excluded.surface_pi2, unites=excluded.unites, grade_app=excluded.grade_app, grade_classeur=excluded.grade_classeur,
       coupes=excluded.coupes, pmp=excluded.pmp, prix=excluded.prix, valeur=excluded.valeur, faces=excluded.faces, ia=excluded.ia,
       photos=COALESCE(excluded.photos, planches.photos), version_moteur=excluded.version_moteur
     WHERE planches.courriel = excluded.courriel`
  ).bind(...v).run();
  return { statut: 200, corps: { ok: true, id } };
}

/** GET /planches?depuis=AAAA-MM-JJ&jusqua=AAAA-MM-JJ&courriel=&limite= */
export async function lister(env, params) {
  const jour = s => /^\d{4}-\d{2}-\d{2}$/.test(s || '') ? s : null;
  const depuis = jour(params.get('depuis')), jusqua = jour(params.get('jusqua'));
  const courriel = (params.get('courriel') || '').toLowerCase() || null;
  const limite = Math.min(5000, Math.max(1, parseInt(params.get('limite'), 10) || 1000));
  const { results } = await env.DB.prepare(
    `SELECT * FROM planches
     WHERE (?1 IS NULL OR classee_le >= ?1) AND (?2 IS NULL OR classee_le < date(?2, '+1 day'))
       AND (?3 IS NULL OR courriel = ?3)
     ORDER BY classee_le DESC LIMIT ?4`
  ).bind(depuis, jusqua, courriel, limite).all();
  const lire = s => { try { return s ? JSON.parse(s) : null; } catch { return null; } };
  return results.map(r => ({ ...r, ia: !!r.ia, coupes: lire(r.coupes), faces: lire(r.faces), photos: lire(r.photos) || [] }));
}

/** GET /photos/{id}/{nom} → objet R2 ou null */
export async function photo(env, id, nom) {
  if (!UUID.test(id) || !NOMS_PHOTOS.includes(nom)) return null;
  return env.PHOTOS.get(`planches/${id}/${nom}.jpg`);
}
