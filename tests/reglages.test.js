// Tests des réglages (prix et grades PFS) : vérification, droits d'administrateur, historique.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { traiter } from '../serveur/src/index.js';
import { verifierPrix, verifierGrades, ecrire, lire, estAdmin } from '../serveur/src/reglages.js';
import { prixPour } from '../app/reglages-client.js';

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
const env = (x = {}) => ({ DB: fausseD1(), AUTH_DESACTIVEE: '1', ORIGINE_APP: 'http://localhost:8080', ADMINS: 'chef@pfstarmand.com, Autre@PFStarmand.com', ...x });
const CHEF = { courriel: 'chef@pfstarmand.com' }, EMPLOYE = { courriel: 'employe@pfstarmand.com' };
const req = (m, chemin, corps) => new Request('http://localhost:8787' + chemin, { method: m, headers: { 'content-type': 'application/json' }, body: corps ? JSON.stringify(corps) : undefined });
const PRIX = { liste: [{ essence: 'Plaine', epaisseur: 4, grade: 'FAS', prix: 1500 }, { essence: 'Frêne', epaisseur: 5, grade: 'No. 1 Common', prix: 1234.567 }] };

test('administrateurs : liste ADMINS, sans tenir compte des majuscules', () => {
  const e = env();
  assert.ok(estAdmin(e, CHEF));
  assert.ok(estAdmin(e, { courriel: 'autre@pfstarmand.com' }));
  assert.ok(!estAdmin(e, EMPLOYE));
  assert.ok(!estAdmin(env({ ADMINS: '' }), EMPLOYE));
  assert.ok(estAdmin(env({ ADMINS: '*' }), EMPLOYE), '« * » = tous les comptes PFS connectés');
});

test('prix : valeurs acceptées et refusées', () => {
  assert.equal(verifierPrix(PRIX).valeur.liste[1].prix, 1234.57, 'arrondi au cent');
  assert.match(verifierPrix({ liste: [{ essence: 'Érable mou', epaisseur: 4, grade: 'FAS', prix: 1 }] }).erreur, /Essence inconnue/);
  assert.match(verifierPrix({ liste: [{ essence: 'Plaine', epaisseur: 7, grade: 'FAS', prix: 1 }] }).erreur, /Épaisseur/);
  assert.match(verifierPrix({ liste: [{ essence: 'Plaine', epaisseur: 4, grade: 'Prime', prix: 1 }] }).erreur, /Grade invalide/);
  assert.match(verifierPrix({ liste: [{ essence: 'Plaine', epaisseur: 4, grade: 'FAS', prix: -5 }] }).erreur, /Prix invalide/);
  assert.match(verifierPrix({ liste: [{ essence: 'Plaine', epaisseur: 4, grade: 'FAS', prix: '1500' }] }).erreur, /Prix invalide/);
  assert.match(verifierPrix({ liste: [PRIX.liste[0], PRIX.liste[0]] }).erreur, /double/);
  assert.match(verifierPrix({}).erreur, /invalide/);
});

test('grades : export, interne relié à un export, doubles refusés', () => {
  const ok = verifierGrades({ exports: [{ code: ' EXP-A ', nom: 'Export A', grade_nhla: 'FAS' }], internes: [{ code: 'I1', nom: '', grade_nhla: '', export: 'EXP-A' }] });
  assert.deepEqual(ok.valeur.exports[0], { code: 'EXP-A', nom: 'Export A', grade_nhla: 'FAS' });
  assert.equal(ok.valeur.internes[0].export, 'EXP-A');
  assert.match(verifierGrades({ exports: [], internes: [{ code: 'I1', export: 'X' }] }).erreur, /n'existe pas/);
  assert.match(verifierGrades({ exports: [{ code: 'A' }, { code: 'A' }], internes: [] }).erreur, /double/);
  assert.match(verifierGrades({ exports: [{ code: '' }], internes: [] }).erreur, /manquant/);
  assert.match(verifierGrades({ exports: [{ code: 'A', grade_nhla: 'Super' }], internes: [] }).erreur, /NHLA invalide/);
  assert.deepEqual(verifierGrades({ exports: [], internes: [] }).valeur, { exports: [], internes: [] }, 'listes vides acceptées (à remplir plus tard)');
});

test('seul un administrateur peut changer les réglages ; tout le monde peut les lire', async () => {
  const e = env();
  assert.equal((await ecrire(e, EMPLOYE, 'prix', PRIX)).statut, 403);
  const vide = await lire(e, EMPLOYE);
  assert.deepEqual(vide.prix.liste, [], 'rien d\'inventé au départ');
  assert.equal(vide.admin, false);
  assert.equal((await ecrire(e, CHEF, 'prix', PRIX)).statut, 200);
  const l = await lire(e, EMPLOYE);
  assert.equal(l.prix.liste.length, 2);
  assert.equal(l.modifie.prix.par, 'chef@pfstarmand.com');
  assert.equal((await lire(e, CHEF)).admin, true);
});

test('historique : chaque changement est noté avec l\'ancienne valeur', async () => {
  const e = env();
  await ecrire(e, CHEF, 'prix', PRIX);
  await ecrire(e, CHEF, 'prix', { liste: [PRIX.liste[0]] });
  const h = await lire(e, CHEF);
  assert.equal(h.historique.length, 2);
  assert.equal(h.historique[0].resume, '1 prix');
  assert.equal(h.prix.liste.length, 1);
  const avant = await e.DB.prepare('SELECT avant FROM reglages_historique ORDER BY id DESC LIMIT 1').bind().first();
  assert.equal(JSON.parse(avant.avant).liste.length, 2);
});

test('routes /reglages par le serveur', async () => {
  const e = env(), d = { creerClient: () => null };
  const g = await traiter(req('GET', '/reglages'), e, d);
  assert.equal(g.status, 200);
  assert.equal((await g.json()).admin, true, 'mode essai local = administrateur');
  assert.equal((await traiter(req('PUT', '/reglages/prix', PRIX), e, d)).status, 200);
  assert.equal((await traiter(req('PUT', '/reglages/grades', { exports: [], internes: [] }), e, d)).status, 200);
  assert.equal((await traiter(req('PUT', '/reglages/prix', { liste: [{ essence: 'X' }] }), e, d)).status, 400);
  assert.equal((await traiter(req('PUT', '/reglages/autre', {}), e, d)).status, 404);
  assert.equal((await traiter(req('POST', '/reglages/prix', PRIX), e, d)).status, 405);
  const sans = { ...e, AUTH_DESACTIVEE: undefined };
  assert.equal((await traiter(req('GET', '/reglages'), sans, d)).status, 401);
  assert.equal((await traiter(req('PUT', '/reglages/prix', PRIX), sans, d)).status, 401);
});

test('application : prix trouvé selon essence, épaisseur et grade', () => {
  assert.equal(prixPour(PRIX, 'Plaine', 4, 'FAS'), 1500);
  assert.equal(prixPour(PRIX, 'Plaine', '4', 'FAS'), 1500);
  assert.equal(prixPour(PRIX, 'Plaine', 5, 'FAS'), 0);
  assert.equal(prixPour(PRIX, 'Merisier', 4, 'FAS'), 0);
  assert.equal(prixPour(undefined, 'Plaine', 4, 'FAS'), 0);
});
