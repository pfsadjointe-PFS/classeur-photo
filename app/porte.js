/*
 * « Porte » commune aux pages : connexion Microsoft 365, nom en haut, déconnexion.
 * La page n'apparaît (#app) que pour un compte PFS.
 */
import * as auth from './auth.js';

const $ = id => document.getElementById(id);

/** Ouvre la page si la personne est connectée. Renvoie le compte (ou null en mode essai / non connecté). */
export async function ouvrir() {
  $('login').addEventListener('click', () => {
    if (!navigator.onLine) { $('porte-msg').textContent = 'Pas d\'Internet. La première connexion demande le réseau.'; return; }
    auth.connecter().catch(e => { $('porte-msg').textContent = 'Connexion impossible (' + (e.errorCode || e.message) + ').'; });
  });
  $('deco').addEventListener('click', () => auth.deconnecter());
  $('reco').addEventListener('click', () => auth.reconnecter());

  let c = null;
  try { c = await auth.demarrer(); } catch (e) { $('porte-msg').textContent = e.message; }
  if (!auth.configuree()) {
    $('app').hidden = false; $('nom').textContent = 'Essai sans connexion';
  } else if (c) {
    $('app').hidden = false; $('nom').textContent = c.name || c.username; $('deco').hidden = false;
  } else {
    $('porte').hidden = false; $('mode').hidden = true;
    const nav = document.querySelector('.onglets'); if (nav) nav.hidden = true;
  }
  return { ouvert: !$('app').hidden, compte: c };
}

/** Appel au serveur avec le jeton. */
export async function appel(url, options = {}) {
  const tk = await auth.jeton();
  return fetch(url, { ...options, headers: { ...(options.headers || {}), ...(tk ? { authorization: 'Bearer ' + tk } : {}) } });
}
