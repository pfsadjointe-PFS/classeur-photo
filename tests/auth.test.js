// Tests de la vérification du jeton Microsoft 365 par le serveur.
// De fausses clés remplacent celles de Microsoft ; tout le reste est le vrai code.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPair, exportJWK, createLocalJWKSet, SignJWT } from '../serveur/node_modules/jose/dist/webapi/index.js';
import { identifier } from '../serveur/src/auth.js';
import { traiter } from '../serveur/src/index.js';

const TENANT = '11111111-2222-3333-4444-555555555555', CLIENT = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const ENV = { TENANT_ID: TENANT, CLIENT_ID: CLIENT, DOMAINE: 'pfstarmand.com' };

const bonnes = await generateKeyPair('RS256'), pirates = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(bonnes.publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' };
const JWKS = createLocalJWKSet({ keys: [jwk] });

const CLAIMS = {
  iss: `https://login.microsoftonline.com/${TENANT}/v2.0`, aud: CLIENT, tid: TENANT, scp: 'classeur',
  preferred_username: 'Classeur1@pfstarmand.com', name: 'Classeur Un', oid: 'oid-1',
};
async function jeton(claims = {}, { cle = bonnes.privateKey, exp = '1h' } = {}) {
  const c = { ...CLAIMS, ...claims };
  for (const k of Object.keys(c)) if (c[k] === undefined) delete c[k];
  return new SignJWT(c).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuedAt().setExpirationTime(exp).sign(cle);
}
const req = (tk, url = 'https://classeur-pfs.workers.dev/analyser') =>
  new Request(url, { headers: tk ? { authorization: 'Bearer ' + tk } : {} });
const qui = async (tk, env = ENV) => identifier(req(tk), env, JWKS);

test('bon jeton PFS → accepté, courriel en minuscules', async () => {
  assert.deepEqual(await qui(await jeton()), { courriel: 'classeur1@pfstarmand.com', nom: 'Classeur Un', oid: 'oid-1' });
});

test('jeton v1 (sts.windows.net, aud api://…) → accepté', async () => {
  const tk = await jeton({ iss: `https://sts.windows.net/${TENANT}/`, aud: `api://${CLIENT}`, preferred_username: undefined, upn: 'chef@pfstarmand.com' });
  assert.equal((await qui(tk)).courriel, 'chef@pfstarmand.com');
});

test('sans jeton → refusé', async () => {
  assert.equal(await qui(null), null);
  assert.equal(await identifier(new Request('https://x.dev/', { headers: { authorization: 'Basic abc' } }), ENV, JWKS), null);
});

test('autre domaine → refusé', async () => {
  assert.equal(await qui(await jeton({ preferred_username: 'quelquun@gmail.com' })), null);
  assert.equal(await qui(await jeton({ preferred_username: 'faux@pfstarmand.com.pirate.ca' })), null);
});

test('invité externe dans le locataire PFS → refusé', async () => {
  assert.equal(await qui(await jeton({ preferred_username: 'bob_gmail.com#EXT#@pfstarmand.com' })), null);
});

test('autre locataire Microsoft → refusé', async () => {
  const autre = '99999999-9999-9999-9999-999999999999';
  assert.equal(await qui(await jeton({ tid: autre })), null);
  assert.equal(await qui(await jeton({ iss: `https://login.microsoftonline.com/${autre}/v2.0` })), null);
});

test('jeton fait pour une autre application → refusé', async () => {
  assert.equal(await qui(await jeton({ aud: 'https://graph.microsoft.com' })), null);
});

test('jeton sans la permission « classeur » (ex. jeton d\'identité) → refusé', async () => {
  assert.equal(await qui(await jeton({ scp: undefined })), null);
  assert.equal(await qui(await jeton({ scp: 'User.Read' })), null);
});

test('jeton expiré → refusé', async () => {
  const vieux = Math.floor(Date.now() / 1000) - 3600;
  assert.equal(await qui(await jeton({}, { exp: vieux })), null);
});

test('jeton signé avec une autre clé (falsifié) → refusé', async () => {
  assert.equal(await qui(await jeton({}, { cle: pirates.privateKey })), null);
});

test('jeton modifié après signature → refusé', async () => {
  const [h, p, s] = (await jeton()).split('.');
  const faux = Buffer.from(JSON.stringify({ ...CLAIMS, preferred_username: 'pdg@pfstarmand.com', exp: 9e9 })).toString('base64url');
  assert.equal(await qui([h, faux, s].join('.')), null);
});

test('serveur sans TENANT_ID / CLIENT_ID → refuse tout', async () => {
  assert.equal(await qui(await jeton(), {}), null);
});

test('mode essai (AUTH_DESACTIVEE) : seulement sur localhost', async () => {
  const env = { ...ENV, AUTH_DESACTIVEE: '1' };
  assert.equal(await identifier(req(null, 'https://classeur-pfs.workers.dev/analyser'), env, JWKS), null);
  assert.equal((await identifier(req(null, 'http://localhost:8787/analyser'), env, JWKS)).courriel, 'essai@local');
});

test('bout en bout : /analyser avec un bon jeton passe, sans jeton → 401', async () => {
  const client = { beta: { messages: { create: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ planche: { x0: 0, y0: 0, x1: 10, y1: 10 }, defauts: [], largeur_po: 6, longueur_pi: 8, echelle: 'ruban', essence: 'Frêne', confiance_essence: 'haute', couleur: '', epaisseur: '4/4', remarque: '' }) }] }) } } };
  const db = { prepare: () => ({ bind: () => ({ first: async () => ({ n: 1 }) }) }) };
  const env = { ...ENV, DB: db };
  const corps = JSON.stringify({ image: 'A'.repeat(400), largeur: 100, hauteur: 100 });
  const mk = tk => new Request('https://classeur-pfs.workers.dev/analyser', { method: 'POST', headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) }, body: corps });
  assert.equal((await traiter(mk(await jeton()), env, { creerClient: () => client, jwks: JWKS })).status, 200);
  assert.equal((await traiter(mk(null), env, { creerClient: () => client, jwks: JWKS })).status, 401);
});
