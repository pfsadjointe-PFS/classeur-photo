// Tests du moteur NHLA. Lancer : npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { gradeFace, boardGrade, classer, rules, volumePmp, valeur, MARGIN } from '../app/moteur/nhla.js';
import { num, frac, fr } from '../app/moteur/format.js';
import { toBoard, vert } from '../app/moteur/geometrie.js';

// Défaut qui traverse toute la largeur, entre x0 et x1 pouces, sur une planche de Lin pouces.
const traverse = (x0, x1, Lin) => ({ a0: x0 / Lin, a1: x1 / Lin, c0: 0, c1: 1 });

test('6¼ po × 9 pi : surface mesurée 5 pi² et 60 unités', () => {
  const f = gradeFace([], 6.25, 9);
  assert.equal(f.sm, 5);
  assert.equal(f.sm * 12, 60);
});

test('surface mesurée : arrondi au pi² le plus proche, minimum 1', () => {
  assert.equal(gradeFace([], 6, 10).sm, 5);   // 5,0
  assert.equal(gradeFace([], 7, 10).sm, 6);   // 5,83
  assert.equal(gradeFace([], 3, 4).sm, 1);    // 1,0
  assert.equal(gradeFace([], 3, 2).sm, 1);    // 0,5 → minimum 1
});

test('règles : unités requises et coupes max pour 5 pi²', () => {
  const r = rules(5);
  assert.deepEqual(r.map(x => x.g), ['FAS', 'No. 1 Common', 'No. 2A Common', 'No. 3A Common']);
  assert.deepEqual(r.map(x => x.need), [50, 40, 30, 20]);
  assert.deepEqual(r.map(x => x.max), [1, 2, 2, 12]);
});

test('règles : cas spéciaux 1 et 2 pi² en No. 1 Common et No. 2A', () => {
  assert.equal(rules(1)[1].need, 12);
  assert.equal(rules(2)[1].need, 18);
  assert.equal(rules(1)[2].need, 8);
  assert.equal(rules(2)[1].max, 1);
});

test('planche claire des deux faces 6¼ × 9 → FAS', () => {
  const r = classer(6.25, 9, [[], []]);
  assert.equal(r.grade, 'FAS');
  assert.equal(r.coupes.cuts.length, 1);
  assert.equal(r.coupes.u, 6.25 * 9);   // 56,25 unités
});

test('une seule face claire → demande la face 2', () => {
  const r = classer(6.25, 9, [[]]);
  assert.equal(r.grade, 'FAS / Selects ?');
  assert.match(r.why, /face 2/);
});

test('trop petite → Hors normes', () => {
  assert.equal(classer(2.5, 8, [[], []]).grade, 'Hors normes');
  assert.equal(classer(6, 3, [[], []]).grade, 'Hors normes');
});

test('défaut au centre des deux faces, 6 × 10 → No. 1 Common', () => {
  // Défaut de 59 à 61 po. Avec la marge ¼ po : deux coupes de 58¾ po × 6 po = 29,375 u chacune.
  const d = [traverse(59, 61, 120)];
  const r = classer(6, 10, [d, d]);
  assert.equal(r.grade, 'No. 1 Common');
  assert.equal(r.coupes.cuts.length, 2);
  assert.ok(Math.abs(r.coupes.u - 58.75) < 1e-9);
  assert.equal(r.suivant.g, 'FAS');
});

test('défaut au centre d\'une face, autre face claire → F1F', () => {
  const r = classer(6, 10, [[traverse(59, 61, 120)], []]);
  assert.equal(r.grade, 'F1F');
});

test('4 × 10, défaut près du bout d\'une face, autre face claire → Selects (trop étroite pour F1F)', () => {
  // 3 pi² : No. 1 Common demande 24 u en 1 coupe. Coupe claire 99¾ po × 4 po = 33,25 u → OK.
  const r = classer(4, 10, [[traverse(100, 102, 120)], []]);
  assert.equal(r.grade, 'Selects');
});

test('4 × 10, défaut au centre d\'une face → No. 2A Common (1 seule coupe permise en No. 1)', () => {
  // 3 pi² : No. 1 Common demande 24 u en 1 coupe ; meilleure coupe 58¾ × 4 = 19,58 u → non.
  // No. 2A demande 18 u en 1 coupe → oui.
  const r = classer(4, 10, [[traverse(59, 61, 120)], []]);
  assert.equal(r.grade, 'No. 2A Common');
  assert.equal(r.sm, 3);
});

test('marge de ¼ po autour de chaque défaut', () => {
  assert.equal(MARGIN, 0.25);
  const f = gradeFace([traverse(59, 61, 120)], 6, 10);
  const c = f.res[1].cuts;
  assert.equal(Math.min(...c.map(x => x.x1)), 58.75);
  assert.equal(Math.max(...c.map(x => x.x0)), 61.25);
});

test('les mêmes défauts donnent toujours le même grade', () => {
  const d = [{ a0: 0.1, a1: 0.15, c0: 0.2, c1: 0.5 }, { a0: 0.6, a1: 0.62, c0: 0.7, c1: 0.9 }];
  const a = classer(7.5, 12, [d, d]), b = classer(7.5, 12, [d.map(x => ({ ...x })), d]);
  assert.deepEqual(a, b);
});

test('volume et valeur', () => {
  assert.equal(volumePmp(4, 6.25, 9), 4.6875);     // 4/4
  assert.equal(volumePmp(8, 6, 10), 10);           // 8/4
  assert.equal(valeur(10, 1500), 15);
});

test('lecture des mesures', () => {
  assert.equal(num('6 1/4'), 6.25);
  assert.equal(num('6,5'), 6.5);
  assert.equal(num('1/2'), 0.5);
  assert.ok(Number.isNaN(num('')));
  assert.ok(Number.isNaN(num('abc')));
  assert.equal(frac(6.25), '6¼');
  assert.equal(frac(0.5), '½');
  assert.equal(frac(7), '7');
  assert.equal(fr(4.6875), '4,69');
});

test('photo → planche : planche couchée', () => {
  const box = [0.1, 0.4, 0.9, 0.6];
  assert.equal(vert(box, 1600, 1200), false);
  const [d] = toBoard(box, [[0.5, 0.45, 0.58, 0.55]], 1600, 1200);
  assert.ok(Math.abs(d.a0 - 0.5) < 1e-9 && Math.abs(d.a1 - 0.6) < 1e-9);
  assert.ok(Math.abs(d.c0 - 0.25) < 1e-9 && Math.abs(d.c1 - 0.75) < 1e-9);
});

test('photo → planche : planche debout et défaut hors planche ignoré', () => {
  const box = [0.4, 0.1, 0.6, 0.9];
  assert.equal(vert(box, 1200, 1600), true);
  const out = toBoard(box, [[0.45, 0.5, 0.5, 0.6], [0.0, 0.0, 0.05, 0.05]], 1200, 1600);
  assert.equal(out.length, 1);
  assert.ok(Math.abs(out[0].a0 - 0.5) < 1e-9 && Math.abs(out[0].a1 - 0.625) < 1e-9);
  assert.ok(Math.abs(out[0].c0 - 0.5) < 1e-9 && Math.abs(out[0].c1 - 0.75) < 1e-9);
});
