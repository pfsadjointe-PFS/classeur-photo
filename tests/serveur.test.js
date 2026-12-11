// Tests du serveur IA. Aucun appel réel à l'IA : un faux client répond à sa place.
// La base D1 est remplacée par une vraie base SQLite en mémoire (même SQL).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { traiter } from '../serveur/src/index.js';
import { enFractions, SCHEMA } from '../serveur/src/analyse.js';
import { jourQuebec, compterAppel } from '../serveur/src/limite.js';

const SQL = readFileSync(new URL('../serveur/schema.sql', import.meta.url), 'utf8');
function fausseD1() {
  const db = new DatabaseSync(':memory:'); db.exec(SQL);
  return { prepare: sql => ({ bind: (...a) => ({ first: async () => db.prepare(sql).get(...a) ?? null }) }) };
}

const REPONSE_IA = {
  planche: { x0: 100, y0: 300, x1: 1500, y1: 500 },
  defauts: [{ type: 'nœud', x0: 800, y0: 350, x1: 850, y1: 420 }, { type: 'fente', x0: 1400, y0: 480, x1: 1380, y1: 460 }],
  largeur_po: 6.25, longueur_pi: 9, echelle: 'ruban', essence: 'Plaine', confiance_essence: 'moyenne',
  couleur: 'aubier pâle', epaisseur: '4/4', remarque: 'Planche propre.',
};
function fauxClient(rep = { stop_reason: 'end_turn', model: 'claude-sonnet-5-5', content: [{ type: 'text', text: JSON.stringify(REPONSE_IA) }] }) {
  const c = { appels: [], beta: { messages: { create: async p => { c.appels.push(p); if (rep instanceof Error) throw rep; return rep; } } } };
  return c;
}
const ENV = () => ({ DB: fausseD1(), ANTHROPIC_API_KEY: 'sk-ant-test-secret', AUTH_DESACTIVEE: '1', MODELE: 'claude-sonnet-5-5', LIMITE_JOUR: '5', ORIGINE_APP: 'https://pfs.github.io' });
const IMG = 'A'.repeat(400);
const post = (corps, origin = 'https://pfs.github.io') => new Request('http://localhost:8787/analyser', {
  method: 'POST', headers: { 'content-type': 'application/json', origin }, body: typeof corps === 'string' ? corps : JSON.stringify(corps),
});

test('/sante répond', async () => {
  const r = await traiter(new Request('http://localhost:8787/sante'), ENV(), { creerClient: fauxClient });
  assert.equal(r.status, 200);
  assert.deepEqual(await r.json(), { ok: true });
});

test('sans connexion → 401, et l\'IA n\'est pas appelée', async () => {
  const env = ENV(); delete env.AUTH_DESACTIVEE;
  const c = fauxClient();
  const r = await traiter(post({ image: IMG, largeur: 1600, hauteur: 800 }), env, { creerClient: () => c });
  assert.equal(r.status, 401);
  assert.equal(c.appels.length, 0);
});

test('demande invalide → 400', async () => {
  const d = { creerClient: fauxClient };
  assert.equal((await traiter(post('pas du json'), ENV(), d)).status, 400);
  assert.equal((await traiter(post({ largeur: 1600, hauteur: 800 }), ENV(), d)).status, 400);
  assert.equal((await traiter(post({ image: 'abc<script>' + IMG, largeur: 1600, hauteur: 800 }), ENV(), d)).status, 400);
  assert.equal((await traiter(post({ image: IMG, largeur: 0, hauteur: 800 }), ENV(), d)).status, 400);
  assert.equal((await traiter(post({ image: 'A'.repeat(3_000_001), largeur: 1600, hauteur: 800 }), ENV(), d)).status, 400);
});

test('analyse : pixels convertis en fractions, même format que le prototype', async () => {
  const c = fauxClient();
  const r = await traiter(post({ image: IMG, largeur: 1600, hauteur: 800 }), ENV(), { creerClient: () => c });
  assert.equal(r.status, 200);
  const v = await r.json();
  assert.deepEqual(v.planche, [100 / 1600, 300 / 800, 1500 / 1600, 500 / 800]);
  assert.equal(v.defauts.length, 2);
  assert.deepEqual(v.defauts[0].box, [800 / 1600, 350 / 800, 850 / 1600, 420 / 800]);
  assert.deepEqual(v.defauts[1].box, [1380 / 1600, 460 / 800, 1400 / 1600, 480 / 800]);   // coins remis dans l'ordre
  assert.equal(v.essence, 'Plaine');
  assert.equal(v.largeur_po, 6.25);
  assert.equal(v.restant, 4);
  assert.ok(!JSON.stringify(v).includes('sk-ant'), 'la clé ne doit jamais sortir du serveur');
});

test('analyse : demande envoyée à l\'IA', async () => {
  const c = fauxClient();
  await traiter(post({ image: IMG, largeur: 1600, hauteur: 800, bout: 'B'.repeat(200) }), ENV(), { creerClient: () => c });
  const p = c.appels[0];
  assert.equal(p.model, 'claude-sonnet-5-5');
  assert.equal(p.fallbacks, 'default');
  assert.deepEqual(p.output_config.format, { type: 'json_schema', schema: SCHEMA });
  const [img, bout, txt] = p.messages[0].content;
  assert.equal(img.source.data, IMG);
  assert.equal(bout.source.data, 'B'.repeat(200));
  assert.match(txt.text, /1600 × 800 pixels/);
  assert.match(txt.text, /deuxième photo montre le bout/);
  assert.match(txt.text, /Plaine/);
  assert.doesNotMatch(txt.text, /Érable mou/);
});

test('limite par jour : le 3e appel est refusé et ne coûte rien', async () => {
  const env = { ...ENV(), LIMITE_JOUR: '2' }, c = fauxClient(), d = { creerClient: () => c };
  assert.equal((await traiter(post({ image: IMG, largeur: 1600, hauteur: 800 }), env, d)).status, 200);
  assert.equal((await traiter(post({ image: IMG, largeur: 1600, hauteur: 800 }), env, d)).status, 200);
  const r = await traiter(post({ image: IMG, largeur: 1600, hauteur: 800 }), env, d);
  assert.equal(r.status, 429);
  assert.match((await r.json()).erreur, /Limite de 2/);
  assert.equal(c.appels.length, 2);
});

test('compteur : séparé par personne et par jour', async () => {
  const db = fausseD1();
  assert.equal((await compterAppel(db, 'a@pfstarmand.com', 1, '2026-12-09')).ok, true);
  assert.equal((await compterAppel(db, 'a@pfstarmand.com', 1, '2026-12-09')).ok, false);
  assert.equal((await compterAppel(db, 'b@pfstarmand.com', 1, '2026-12-09')).ok, true);
  assert.equal((await compterAppel(db, 'a@pfstarmand.com', 1, '2026-12-10')).ok, true);
});

test('jour à l\'heure du Québec', () => {
  assert.equal(jourQuebec(new Date('2026-12-10T03:00:00Z')), '2026-12-09');   // 22 h la veille au Québec
  assert.equal(jourQuebec(new Date('2026-07-10T03:30:00Z')), '2026-07-09');   // heure d'été
});

test('IA qui refuse → 422 ; IA en panne → 502', async () => {
  const refus = fauxClient({ stop_reason: 'refusal', content: [] });
  assert.equal((await traiter(post({ image: IMG, largeur: 1600, hauteur: 800 }), ENV(), { creerClient: () => refus })).status, 422);
  const panne = fauxClient(new Error('boom'));
  const r = await traiter(post({ image: IMG, largeur: 1600, hauteur: 800 }), ENV(), { creerClient: () => panne });
  assert.equal(r.status, 502);
  assert.doesNotMatch(JSON.stringify(await r.json()), /boom/);
});

test('essence inconnue → vide (le classeur choisit)', async () => {
  const c = fauxClient({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ ...REPONSE_IA, essence: 'Inconnue' }) }] });
  const v = await (await traiter(post({ image: IMG, largeur: 1600, hauteur: 800 }), ENV(), { creerClient: () => c })).json();
  assert.equal(v.essence, '');
});

test('CORS : seule l\'adresse de l\'application est permise', async () => {
  const d = { creerClient: fauxClient };
  const ok = await traiter(post({ image: IMG, largeur: 1600, hauteur: 800 }), ENV(), d);
  assert.equal(ok.headers.get('access-control-allow-origin'), 'https://pfs.github.io');
  const autre = await traiter(post({ image: IMG, largeur: 1600, hauteur: 800 }, 'https://pirate.example'), ENV(), d);
  assert.equal(autre.headers.get('access-control-allow-origin'), null);
  const pre = await traiter(new Request('http://localhost:8787/analyser', { method: 'OPTIONS', headers: { origin: 'https://pfs.github.io' } }), ENV(), d);
  assert.equal(pre.status, 204);
  assert.match(pre.headers.get('access-control-allow-headers'), /authorization/);
});

test('enFractions : bornes 0–1', () => {
  assert.deepEqual(enFractions({ x0: -50, y0: 0, x1: 2000, y1: 400 }, 1600, 800), [0, 0, 1, 0.5]);
});

test('consigne : la planche seulement, jamais le tapis', async () => {
  const c = fauxClient();
  await traiter(post({ image: IMG, largeur: 1600, hauteur: 900 }), ENV(), { creerClient: () => c });
  const texte = c.appels[0].messages[0].content.at(-1).text;
  assert.match(texte, /tapis/);
  assert.match(texte, /À L'INTÉRIEUR de la boîte "planche"/);
});

test('essence donnée par le classeur : transmise à l\'IA ; essence inconnue ignorée', async () => {
  const c = fauxClient();
  await traiter(post({ image: IMG, largeur: 1600, hauteur: 900, essence: 'Merisier' }), ENV(), { creerClient: () => c });
  assert.match(c.appels[0].messages[0].content.at(-1).text, /le classeur a confirmé que c'est du Merisier/);
  const c2 = fauxClient();
  await traiter(post({ image: IMG, largeur: 1600, hauteur: 900, essence: 'Pin <script>' }), ENV(), { creerClient: () => c2 });
  assert.doesNotMatch(c2.appels[0].messages[0].content.at(-1).text, /a confirmé/);
});

test('défaut sur le fond (hors de la planche) : ignoré', async () => {
  const rep = { ...REPONSE_IA, defauts: [...REPONSE_IA.defauts, { type: 'tache', x0: 50, y0: 700, x1: 90, y1: 760 }] };
  const c = fauxClient({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(rep) }] });
  const v = await (await traiter(post({ image: IMG, largeur: 1600, hauteur: 900 }), ENV(), { creerClient: () => c })).json();
  assert.equal(v.defauts.length, 2);
  assert.ok(v.defauts.every(d => d.type !== 'tache'));
});

test('largeur mesurée par le classeur : sert d\'échelle ; valeur absurde ignorée', async () => {
  const c = fauxClient();
  await traiter(post({ image: IMG, largeur: 1600, hauteur: 900, largeur_po: 7.5 }), ENV(), { creerClient: () => c });
  const t1 = c.appels[0].messages[0].content.at(-1).text;
  assert.match(t1, /mesuré la largeur au ruban : 7.5 po/);
  assert.doesNotMatch(t1, /feuille de papier lettre/);
  const c2 = fauxClient();
  await traiter(post({ image: IMG, largeur: 1600, hauteur: 900, largeur_po: 999 }), ENV(), { creerClient: () => c2 });
  assert.match(c2.appels[0].messages[0].content.at(-1).text, /trouve une référence d'échelle/);
});
