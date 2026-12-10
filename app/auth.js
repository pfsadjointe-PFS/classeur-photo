/*
 * Connexion Microsoft 365 (MSAL v5, fichier vendor/msal-browser.min.js).
 * Seuls les comptes @pfstarmand.com du locataire PFS peuvent se connecter.
 * Le serveur revérifie le jeton à chaque appel : c'est lui qui protège l'IA et les données.
 */
import { CONFIG } from './config.js';

const A = CONFIG.AUTH;
const SCOPE = () => `api://${A.CLIENT_ID}/classeur`;
let pca = null, compte = null;

export const configuree = () => !!(A.CLIENT_ID && A.TENANT_ID);
export const utilisateur = () => compte;
const domaineOk = c => { const u = String(c?.username || '').toLowerCase(); return u.endsWith('@' + A.DOMAINE) && !u.includes('#ext#'); };

export class ErreurConnexion extends Error {}

/** À appeler au démarrage. Renvoie le compte connecté, ou null. */
export async function demarrer() {
  if (!configuree()) return null;
  if (!window.msal) throw new ErreurConnexion('Module de connexion introuvable.');
  const base = new URL('./', location.href).href;
  pca = new msal.PublicClientApplication({
    auth: {
      clientId: A.CLIENT_ID,
      authority: `https://login.microsoftonline.com/${A.TENANT_ID}`,
      redirectUri: base + 'redirect.html',
      postLogoutRedirectUri: base,
    },
    cache: { cacheLocation: 'localStorage' },   // reste connecté, même sans réseau
  });
  await pca.initialize();
  let r = null;
  try { r = await pca.handleRedirectPromise({ hash: location.hash, navigateToLoginRequestUrl: true }); }
  catch (e) { console.warn('Retour de connexion :', e && e.errorCode); }
  compte = r?.account || pca.getActiveAccount() || pca.getAllAccounts().find(domaineOk) || null;
  if (compte && !domaineOk(compte)) { compte = null; throw new ErreurConnexion('Ce compte n\'est pas un compte PFS. Connecte-toi avec ton adresse @' + A.DOMAINE + '.'); }
  if (compte) pca.setActiveAccount(compte);
  return compte;
}

export const connecter = () => pca.loginRedirect({ scopes: [SCOPE()], prompt: 'select_account', domainHint: A.DOMAINE });
export const deconnecter = () => pca.logoutRedirect({ account: compte });

/** Jeton à envoyer au serveur (null en mode essai). */
export async function jeton() {
  if (!configuree()) return null;
  if (!compte) throw new ErreurConnexion('Connexion requise.');
  try {
    return (await pca.acquireTokenSilent({ scopes: [SCOPE()], account: compte })).accessToken;
  } catch (e) {
    if (e instanceof msal.InteractionRequiredAuthError) throw new ErreurConnexion('Ta connexion a expiré. Touche « Se reconnecter » en haut. Tes photos restent là.');
    throw e;
  }
}
/** Reconnexion demandée par le classeur (après expiration). */
export const reconnecter = () => pca.acquireTokenRedirect({ scopes: [SCOPE()], account: compte });
