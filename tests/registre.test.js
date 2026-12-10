// Tests du registre commun : D1 remplacée par une vraie base SQLite en mémoire (même SQL),
// R2 (photos) remplacé par une simple table en mémoire.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { traiter } from '../serveur/src/index.js';
import { enregistrer, lister, verifierPlanche } from '../serveur/src/registre.js';

const SQL = readFileSync(new URL('../serveur/schema.sql', import.meta.url), 'utf8');
function fausseD1() {
  const db = new DatabaseSync(':memory:'); db.exec(SQL);
  return {
    prepare: sql => ({
      bind: (...a) => ({
        first: async () => db.prepare(sql).get(...a) ?? null,
        run: async () => { const r = db.prepare(sql).run(...a); return { meta: { changes: r.changes } }; },
        all: async () => ({ results: db.prepare(sql).all(...a) }),
      }),
    }),
  };
}
function fauxR2() {
  const m = new Map();
  return { m, put: async (k, v) => { m.set(k, v); }, get: async k => m.has(k) ? { body: m.get(k) } : null };
}
const env = () => ({ DB: fausseD1(), PHOTOS: fauxR2(), AUTH_DESACTIVEE: '1', ORIGINE_APP: 'http://localhost:8080' });
const ID = '0b6c2d1e-8f4a-4c3b-9a7e-1d2c3b4a5f60', ID2 = '1b6c2d1e-8f4a-4c3b-9a7e-1d2c3b4a5f61';
const PHOTO = Buffer.from('faux jpeg').toString('base64');
const planche = (x = {}) => ({
  classee_le: '2026-12-09T15:30:00.000Z', no_planche: '12', essence: 'Plaine', epaisseur: 4,
  largeur_po: 6.25, longueur_pi: 9, surface_pi2: 5, unites: 60, grade_app: 'FAS', grade_classeur: 'F1F',
  coupes: { grade: 'FAS', requis: 50, total: 56.25, liste: [{ largeur_po: 6.25, longueur_pi: 9, unites: 56.25 }] },
  pmp: 4.6875, prix: 1500, valeur: 7.03,
  faces: [{ n: 'Face 1', box: [0.1, 0.4, 0.9, 0.6], defs: [[0.5, 0.45, 0.52, 0.5]] }, { n: 'Face 2', box: [0.1, 0.4, 0.9, 0.6], defs: [] }],
  ia: true, version_moteur: '1', photos: { face1: PHOTO, face2: PHOTO }, ...x,
});
const A = { courriel: 'a@pfstarmand.com', nom: 'A' }, B = { courriel: 'b@pfstarmand.com', nom: 'B' };
const req = (methode, chemin, corps) => new Request('http://localhost:8787' + chemin, {
  method: methode, headers: { 'content-type': 'application/json', origin: 'http://localhost:8080' }, body: corps ? JSON.stringify(corps) : undefined,
});

test('enregistrer puis relire : tous les champs du registre', async () => {
  const e = env();
  assert.equal((await enregistrer(e, A, ID, planche())).statut, 200);
  const [p] = await lister(e, new URLSearchParams());
  assert.equal(p.id, ID); assert.equal(p.courriel, 'a@pfstarmand.com'); assert.equal(p.nom, 'A');
  assert.equal(p.no_planche, '12'); assert.equal(p.essence, 'Plaine'); assert.equal(p.epaisseur, 4);
  assert.equal(p.largeur_po, 6.25); assert.equal(p.longueur_pi, 9); assert.equal(p.surface_pi2, 5); assert.equal(p.unites, 60);
  assert.equal(p.grade_app, 'FAS'); assert.equal(p.grade_classeur, 'F1F');
  assert.equal(p.coupes.liste.length, 1); assert.equal(p.coupes.total, 56.25);
  assert.equal(p.pmp, 4.6875); assert.equal(p.prix, 1500); assert.equal(p.valeur, 7.03);
  assert.deepEqual(p.faces[0].defs, [[0.5, 0.45, 0.52, 0.5]]);
  assert.equal(p.ia, true); assert.deepEqual(p.photos, ['face1', 'face2']);
  assert.equal(p.classee_le, '2026-12-09T15:30:00.000Z');
  assert.ok(p.recue_le);
  assert.ok(e.PHOTOS.m.has(`planches/${ID}/face1.jpg`) && e.PHOTOS.m.has(`planches/${ID}/face2.jpg`));
});

test('renvoyer la même planche (réseau revenu) : pas de doublon, mise à jour', async () => {
  const e = env();
  await enregistrer(e, A, ID, planche());
  await enregistrer(e, A, ID, planche({ grade_classeur: 'FAS', photos: {} }));
  const t = await lister(e, new URLSearchParams());
  assert.equal(t.length, 1);
  assert.equal(t[0].grade_classeur, 'FAS');
  assert.deepEqual(t[0].photos, ['face1', 'face2'], 'les photos déjà reçues sont gardées');
});

test('personne ne peut écraser la planche de quelqu\'un d\'autre', async () => {
  const e = env();
  await enregistrer(e, A, ID, planche());
  const r = await enregistrer(e, B, ID, planche({ grade_app: 'No. 3A Common', photos: { face1: Buffer.from('autre').toString('base64') } }));
  assert.equal(r.statut, 403);
  const [p] = await lister(e, new URLSearchParams());
  assert.equal(p.grade_app, 'FAS'); assert.equal(p.courriel, 'a@pfstarmand.com');
  assert.equal(Buffer.from(e.PHOTOS.m.get(`planches/${ID}/face1.jpg`)).toString(), 'faux jpeg', 'la photo n\'est pas remplacée');
});

test('données invalides refusées', () => {
  const v = (x, id = ID) => verifierPlanche(id, planche(x));
  assert.equal(v({}), null);
  assert.ok(v({}, 'pas-un-uuid'));
  assert.ok(v({ grade_app: 'Super' }));
  assert.ok(v({ grade_classeur: 'Hors normes' }));
  assert.ok(v({ epaisseur: 7 }));
  assert.ok(v({ largeur_po: -1 }));
  assert.ok(v({ longueur_pi: 'neuf' }));
  assert.ok(v({ classee_le: 'hier' }));
  assert.ok(v({ faces: [] }));
  assert.ok(v({ faces: [{ box: [0, 0, 2, 1], defs: [] }] }));
  assert.ok(v({ photos: { autre: PHOTO } }));
  assert.ok(v({ photos: { face1: 'A'.repeat(600_001) } }));
  assert.ok(v({ essence: 'x'.repeat(61) }));
  assert.equal(v({ grade_classeur: '' }), null);
  assert.equal(v({ grade_app: 'FAS / Selects ?', photos: undefined }), null);
});

test('liste : filtre par dates et par personne, plus récentes d\'abord', async () => {
  const e = env();
  await enregistrer(e, A, ID, planche({ classee_le: '2026-12-08T14:00:00Z' }));
  await enregistrer(e, B, ID2, planche({ classee_le: '2026-12-09T14:00:00Z' }));
  assert.deepEqual((await lister(e, new URLSearchParams())).map(p => p.id), [ID2, ID]);
  assert.deepEqual((await lister(e, new URLSearchParams('depuis=2026-12-09'))).map(p => p.id), [ID2]);
  assert.deepEqual((await lister(e, new URLSearchParams('jusqua=2026-12-08'))).map(p => p.id), [ID]);
  assert.deepEqual((await lister(e, new URLSearchParams('courriel=A@pfstarmand.com'))).map(p => p.id), [ID]);
  assert.equal((await lister(e, new URLSearchParams('limite=1'))).length, 1);
});

test('par le serveur : PUT, GET liste, GET photo', async () => {
  const e = env(), d = { creerClient: () => null };
  const r = await traiter(req('PUT', '/planches/' + ID, planche()), e, d);
  assert.equal(r.status, 200);
  const l = await (await traiter(req('GET', '/planches?depuis=2026-12-01'), e, d)).json();
  assert.equal(l.planches.length, 1); assert.equal(l.planches[0].courriel, 'essai@local');
  const ph = await traiter(req('GET', `/photos/${ID}/face1`), e, d);
  assert.equal(ph.status, 200); assert.equal(ph.headers.get('content-type'), 'image/jpeg');
  assert.equal(Buffer.from(await ph.arrayBuffer()).toString(), 'faux jpeg');
  assert.equal((await traiter(req('GET', `/photos/${ID}/bout`), e, d)).status, 404);
  assert.equal((await traiter(req('GET', `/photos/${ID}/../../secret`), e, d)).status, 404);
  assert.equal((await traiter(req('POST', '/planches/' + ID, planche()), e, d)).status, 405);
  assert.equal((await traiter(req('PUT', '/planches/' + ID, { ...planche(), grade_app: 'X' }), e, d)).status, 400);
});

test('registre fermé sans connexion', async () => {
  const e = { ...env(), AUTH_DESACTIVEE: undefined }, d = { creerClient: () => null };
  assert.equal((await traiter(req('GET', '/planches'), e, d)).status, 401);
  assert.equal((await traiter(req('PUT', '/planches/' + ID, planche()), e, d)).status, 401);
  assert.equal((await traiter(req('GET', `/photos/${ID}/face1`), e, d)).status, 401);
});
