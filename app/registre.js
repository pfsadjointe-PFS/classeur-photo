/*
 * Registre côté téléphone.
 * Chaque planche enregistrée est d'abord gardée sur le téléphone (IndexedDB), puis envoyée au serveur.
 * Sans réseau, elle attend et part dès que le réseau revient. Renvoyer ne crée pas de doublon (même identifiant).
 */
import { CONFIG } from './config.js';
import * as auth from './auth.js';

const BASE = 'classeur-pfs', MAG = 'planches', BROUILLON = 'brouillon';
let db = null;
function ouvrir() {
  if (db) return Promise.resolve(db);
  return new Promise((ok, ko) => {
    const r = indexedDB.open(BASE, 2);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains(MAG)) d.createObjectStore(MAG, { keyPath: 'id' });
      if (!d.objectStoreNames.contains(BROUILLON)) d.createObjectStore(BROUILLON);   // version 2 : planche en cours
    };
    r.onsuccess = () => { db = r.result; db.onversionchange = () => { db.close(); db = null; }; ok(db); };
    r.onerror = () => ko(r.error);
  });
}
async function action(mode, fn, mag = MAG) {
  const d = await ouvrir();
  return new Promise((ok, ko) => {
    const t = d.transaction(mag, mode), req = fn(t.objectStore(mag));
    t.oncomplete = () => ok(req && req.result); t.onerror = () => ko(t.error);
  });
}

/* ---- Planche en cours (une seule), gardée pour survivre à une fermeture de l'application ---- */
export const brouillonLire = () => action('readonly', s => s.get('courant'), BROUILLON);
export const brouillonGarder = b => action('readwrite', s => b ? s.put(b, 'courant') : s.delete('courant'), BROUILLON);
const lire = id => action('readonly', s => s.get(id));
const ecrire = e => action('readwrite', s => s.put(e));

export const serveurConfigure = () => !!CONFIG.API_URL;

/** Garde une planche sur le téléphone, prête à partir. resume = ce qu'on montre dans la liste. */
export async function garder(id, planche, resume) {
  await ecrire({ id, planche, resume, etat: 'attente', msg: '', modifiee_le: new Date().toISOString() });
}

/** Toutes les planches de cet appareil, les plus récentes d'abord. */
export async function liste() {
  const t = await action('readonly', s => s.getAll());
  return (t || []).sort((a, b) => b.modifiee_le.localeCompare(a.modifiee_le));
}

/** Efface de la liste les planches déjà envoyées (rien n'est effacé sur le serveur). */
export async function effacerEnvoyees() {
  for (const e of await liste()) if (e.etat === 'envoyee') await action('readwrite', s => s.delete(e.id));
}

let enCours = null;
/** Envoie tout ce qui attend. Renvoie { envoyees, restantes, erreur }. */
export function envoyerTout() {
  if (!enCours) enCours = envoyer().finally(() => { enCours = null; });
  return enCours;
}
async function envoyer() {
  const bilan = { envoyees: 0, restantes: 0, erreur: '' };
  if (!serveurConfigure()) { bilan.restantes = (await liste()).filter(e => e.etat === 'attente').length; return bilan; }
  for (const e of (await liste()).filter(e => e.etat === 'attente').reverse()) {
    if (!navigator.onLine) { bilan.restantes++; continue; }
    let r;
    try {
      const tk = await auth.jeton();
      r = await fetch(CONFIG.API_URL.replace(/\/$/, '') + '/planches/' + e.id, {
        method: 'PUT',
        headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) },
        body: JSON.stringify(e.planche),
      });
    } catch (err) {
      // Pas de réseau, serveur injoignable ou connexion expirée : on réessaiera.
      bilan.restantes++; bilan.erreur = err instanceof auth.ErreurConnexion ? err.message : 'Envoi impossible pour l\'instant.';
      continue;
    }
    const actuelle = await lire(e.id);
    if (!actuelle || actuelle.modifiee_le !== e.modifiee_le) { bilan.restantes++; continue; }   // modifiée pendant l'envoi
    if (r.ok) {
      delete actuelle.planche.photos;   // les photos sont sur le serveur : on libère le téléphone
      actuelle.etat = 'envoyee'; actuelle.msg = '';
      bilan.envoyees++;
    } else if (r.status === 400 || r.status === 403 || r.status === 413) {
      let m = ''; try { m = (await r.json()).erreur || ''; } catch {}
      actuelle.etat = 'erreur'; actuelle.msg = m || ('Refusée (' + r.status + ')');
    } else {
      bilan.restantes++; bilan.erreur = r.status === 401 ? 'Connexion refusée. Touche « Se reconnecter ».' : 'Serveur indisponible (' + r.status + ').';
      continue;
    }
    await ecrire(actuelle);
  }
  return bilan;
}

/** Photo réduite pour le registre (800 px, JPEG) en base64. */
export function photoReduite(cv, max = 800, q = 0.7) {
  const k = Math.min(1, max / Math.max(cv.width, cv.height)), c = document.createElement('canvas');
  c.width = Math.round(cv.width * k); c.height = Math.round(cv.height * k);
  c.getContext('2d').drawImage(cv, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', q).split(',')[1];
}
