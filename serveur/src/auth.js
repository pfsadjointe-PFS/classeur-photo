/*
 * Qui fait la demande ? Vérifie le jeton Microsoft 365 envoyé par l'application.
 *
 * Le jeton est accepté seulement si :
 *  - il est signé par Microsoft (clés publiques du locataire PFS) et pas expiré ;
 *  - il vient du locataire PFS (TENANT_ID) et il est fait pour cette application (CLIENT_ID) ;
 *  - c'est un jeton d'accès avec la permission « classeur » ;
 *  - le compte finit par @pfstarmand.com (les invités externes sont refusés).
 *
 * Essai sur l'ordinateur : AUTH_DESACTIVEE = "1" laisse passer, mais SEULEMENT sur localhost.
 */
import { createRemoteJWKSet, jwtVerify } from 'jose';

let clesMicrosoft = null;
const local = request => ['localhost', '127.0.0.1', '[::1]'].includes(new URL(request.url).hostname);

/**
 * @param jwks clés de signature (remplacées dans les tests) ; sinon celles de Microsoft.
 * @returns {{courriel, nom, oid}|null}
 */
export async function identifier(request, env, jwks) {
  if (env.AUTH_DESACTIVEE === '1' && local(request)) return { courriel: 'essai@local', nom: 'Essai local', oid: 'essai' };

  const m = (request.headers.get('authorization') || '').match(/^Bearer\s+([\w-]+\.[\w-]+\.[\w-]+)$/);
  if (!m || !env.TENANT_ID || !env.CLIENT_ID) return null;
  const t = env.TENANT_ID;
  const cles = jwks || (clesMicrosoft ??= createRemoteJWKSet(new URL(`https://login.microsoftonline.com/${t}/discovery/v2.0/keys`)));

  let p;
  try {
    ({ payload: p } = await jwtVerify(m[1], cles, {
      algorithms: ['RS256'],
      issuer: [`https://login.microsoftonline.com/${t}/v2.0`, `https://sts.windows.net/${t}/`],
      audience: [env.CLIENT_ID, `api://${env.CLIENT_ID}`],
      clockTolerance: 60,
    }));
  } catch { return null; }

  if (p.tid !== t) return null;
  if (!String(p.scp || '').toLowerCase().split(' ').includes('classeur')) return null;
  const courriel = String(p.preferred_username || p.upn || p.email || '').toLowerCase();
  const domaine = String(env.DOMAINE || 'pfstarmand.com').toLowerCase();
  if (!courriel.endsWith('@' + domaine) || courriel.includes('#ext#')) return null;
  return { courriel, nom: p.name || courriel, oid: p.oid || '' };
}
