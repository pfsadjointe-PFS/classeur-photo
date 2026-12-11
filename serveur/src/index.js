/*
 * Serveur IA du Classeur photo PFS (Cloudflare Worker).
 * La clé Anthropic reste ici, dans le secret ANTHROPIC_API_KEY. Les téléphones ne la voient jamais.
 *
 * Routes (toutes, sauf /sante, demandent une connexion PFS) :
 *   GET  /sante              → { ok: true }
 *   POST /analyser           → { image, largeur, hauteur, bout? }  (images en base64 JPEG)
 *   PUT  /planches/{id}      → enregistre une planche dans le registre
 *   GET  /planches           → liste du registre (?depuis=AAAA-MM-JJ&jusqua=…&courriel=…&limite=…)
 *   GET  /photos/{id}/{nom}  → photo réduite d'une planche
 *   GET  /reglages           → prix et grades PFS (+ « admin » : la personne peut-elle les changer ?)
 *   PUT  /reglages/prix      → liste de prix (administrateur)
 *   PUT  /reglages/grades    → grades internes et export (administrateur)
 */
import Anthropic from '@anthropic-ai/sdk';
import { analyserPhoto, ErreurAnalyse } from './analyse.js';
import { compterAppel } from './limite.js';
import { identifier } from './auth.js';
import { enregistrer, lister, photo } from './registre.js';
import { lire as lireReglages, ecrire as ecrireReglage } from './reglages.js';

const MODELE_DEFAUT = 'claude-sonnet-5-5';   // même modèle que le prototype
const LIMITE_DEFAUT = 200;                     // appels IA par personne et par jour
const TAILLE_MAX = 3_000_000;                  // caractères base64 par image (≈ 2,2 Mo)

export default {
  fetch: (request, env) => traiter(request, env, {
    creerClient: () => new Anthropic({ apiKey: env.ANTHROPIC_API_KEY }),
  }),
};

/** Logique du serveur. Dans les tests, deps.creerClient (faux client IA) et deps.jwks (fausses clés) sont remplacés. */
export async function traiter(request, env, deps) {
  const cors = entetesCors(request, env);
  const json = (corps, statut = 200) =>
    new Response(JSON.stringify(corps), { status: statut, headers: { 'content-type': 'application/json; charset=utf-8', ...cors } });
  const erreur = (message, statut) => json({ erreur: message }, statut);

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  const { pathname } = new URL(request.url);

  if (pathname === '/sante' && request.method === 'GET') return json({ ok: true });
  const mP = pathname.match(/^\/planches\/([^/]+)$/), mF = pathname.match(/^\/photos\/([^/]+)\/([^/]+)$/), mR = pathname.match(/^\/reglages\/(prix|grades)$/);
  const route = pathname === '/analyser' ? 'analyser' : pathname === '/planches' ? 'liste' : mP ? 'planche' : mF ? 'photo'
    : pathname === '/reglages' ? 'reglages' : mR ? 'reglage' : null;
  if (!route) return erreur('Introuvable.', 404);
  const methode = { analyser: 'POST', liste: 'GET', planche: 'PUT', photo: 'GET', reglages: 'GET', reglage: 'PUT' }[route];
  if (request.method !== methode) return erreur('Méthode non permise.', 405);

  const qui = await identifier(request, env, deps.jwks);
  if (!qui) return erreur('Connexion requise.', 401);

  if (route === 'liste') return json({ planches: await lister(env, new URL(request.url).searchParams) });
  if (route === 'reglages') return json(await lireReglages(env, qui));
  if (route === 'reglage') {
    let c; try { c = await request.json(); } catch { return erreur('Demande illisible.', 400); }
    const r = await ecrireReglage(env, qui, mR[1], c);
    return json(r.corps, r.statut);
  }
  if (route === 'photo') {
    const o = await photo(env, mF[1], mF[2]);
    if (!o) return erreur('Photo introuvable.', 404);
    return new Response(o.body, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'private, max-age=86400', ...cors } });
  }
  if (route === 'planche') {
    if (+request.headers.get('content-length') > TAILLE_MAX) return erreur('Envoi trop gros.', 413);
    let p; try { p = await request.json(); } catch { return erreur('Demande illisible.', 400); }
    const r = await enregistrer(env, qui, mP[1], p);
    return json(r.corps, r.statut);
  }

  let corps;
  try { corps = await request.json(); } catch { return erreur('Demande illisible.', 400); }
  const { image, bout = null } = corps || {};
  const essence = typeof corps?.essence === 'string' ? corps.essence.slice(0, 40) : '';
  const largeurPo = +corps?.largeur_po || 0;
  const largeur = Math.round(+corps?.largeur), hauteur = Math.round(+corps?.hauteur);
  const b64 = s => typeof s === 'string' && s.length > 100 && s.length <= TAILLE_MAX && /^[A-Za-z0-9+/=]+$/.test(s);
  if (!b64(image)) return erreur('Photo manquante ou trop grosse.', 400);
  if (bout != null && !b64(bout)) return erreur('Photo du bout trop grosse.', 400);
  if (!(largeur > 0 && largeur <= 4000 && hauteur > 0 && hauteur <= 4000)) return erreur('Taille de photo invalide.', 400);

  const max = +env.LIMITE_JOUR > 0 ? +env.LIMITE_JOUR : LIMITE_DEFAUT;
  const lim = await compterAppel(env.DB, qui.courriel, max);
  if (!lim.ok) return erreur(`Limite de ${max} analyses par jour atteinte. Le mode manuel marche toujours.`, 429);

  try {
    const r = await analyserPhoto(deps.creerClient(), { modele: env.MODELE || MODELE_DEFAUT, image, largeur, hauteur, bout, essence, largeurPo });
    return json({ ...r, restant: max - lim.n });
  } catch (e) {
    if (e instanceof ErreurAnalyse) return erreur(e.message, e.statut);
    if (e instanceof Anthropic.RateLimitError) return erreur('L\'IA est occupée. Réessaie dans une minute.', 503);
    if (e instanceof Anthropic.AuthenticationError) { console.error('Clé API Anthropic refusée'); return erreur('Problème de configuration du serveur. Avertis l\'administrateur.', 500); }
    if (e instanceof Anthropic.APIConnectionError) return erreur('L\'IA ne répond pas. Réessaie.', 503);
    console.error('Erreur analyse', e && e.status, e && e.message);
    return erreur('Erreur IA. Réessaie.', 502);
  }
}

/** Seule l'adresse de l'application (ORIGINE_APP) peut appeler le serveur depuis un navigateur. */
function entetesCors(request, env) {
  const origine = request.headers.get('origin') || '';
  const permises = String(env.ORIGINE_APP || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!permises.includes(origine)) return { vary: 'origin' };
  return {
    'access-control-allow-origin': origine,
    'access-control-allow-methods': 'GET, POST, PUT, OPTIONS',
    'access-control-allow-headers': 'content-type, authorization',
    'access-control-max-age': '86400',
    vary: 'origin',
  };
}
