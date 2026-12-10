/*
 * Réglages PFS côté application : lecture au serveur, copie gardée sur le téléphone (marche sans réseau).
 */
import { CONFIG } from './config.js';
import * as porte from './porte.js';

const CLE = 'pfs-reglages';
const VIDE = { prix: { liste: [] }, grades: { internes: [], exports: [] }, historique: [], modifie: {}, admin: false };

export function enCache() { try { return { ...VIDE, ...JSON.parse(localStorage.getItem(CLE) || '{}') }; } catch { return { ...VIDE }; } }

/** Va chercher les réglages au serveur. Sans réseau ou sans serveur : la dernière copie gardée. */
export async function charger() {
  if (!CONFIG.API_URL || !navigator.onLine) return { ...enCache(), horsLigne: true };
  const r = await porte.appel(CONFIG.API_URL.replace(/\/$/, '') + '/reglages');
  if (!r.ok) { const e = new Error(r.status === 401 ? 'Connexion refusée. Touche « Se reconnecter ».' : 'Serveur indisponible (' + r.status + ').'); e.statut = r.status; throw e; }
  const v = await r.json();
  try { localStorage.setItem(CLE, JSON.stringify({ prix: v.prix, grades: v.grades })); } catch {}
  return v;
}

/** Enregistre un réglage (administrateur). cle : 'prix' ou 'grades'. */
export async function enregistrer(cle, valeur) {
  const r = await porte.appel(CONFIG.API_URL.replace(/\/$/, '') + '/reglages/' + cle, {
    method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(valeur),
  });
  let j = {}; try { j = await r.json(); } catch {}
  if (!r.ok) throw new Error(j.erreur || 'Erreur (' + r.status + ').');
  return j;
}

/** Prix $/1000 pmp pour une planche, ou 0 si la liste n'en a pas. */
export function prixPour(prix, essence, epaisseur, grade) {
  const p = (prix?.liste || []).find(x => x.essence === essence && x.epaisseur === +epaisseur && x.grade === grade);
  return p ? p.prix : 0;
}
