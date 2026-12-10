// Vérifie que le module app/moteur/nhla.js donne EXACTEMENT les mêmes résultats
// que le moteur du prototype PFS_Classeur_Photo_NHLA.html, sur des centaines de planches.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as M from '../app/moteur/nhla.js';
import * as F from '../app/moteur/format.js';

const html = readFileSync(new URL('../PFS_Classeur_Photo_NHLA.html', import.meta.url), 'utf8');

function moteurDuPrototype() {
  const debut = html.indexOf('/* ---- Règles NHLA ---- */');
  const fin = html.indexOf('/* ---- Photo -> planche redressée ---- */');
  assert.ok(debut > 0 && fin > debut, 'Section « Règles NHLA » introuvable dans le prototype');
  const code = html.slice(debut, fin);
  const marge = html.match(/const MARGIN=([\d.]+);/)[1];
  const fmt = ['function num', 'function frac', 'const fr='].map(k => {
    const i = html.indexOf(k); return html.slice(i, html.indexOf('\n', i));
  }).join('\n');
  return new Function(`const MARGIN=${marge};\n${fmt}\n${code}\nreturn{rules,cands,bestCuts,gradeFace,boardGrade,num,frac,fr};`)();
}
const P = moteurDuPrototype();

// Générateur pseudo-aléatoire fixe : les mêmes planches à chaque fois.
function rng(seed) { return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32); }

function planche(r) {
  const W = 3 + Math.round(r() * 36) / 4;          // 3 à 12 po, au ¼
  const L = 4 + Math.floor(r() * 13);               // 4 à 16 pi
  const face = () => Array.from({ length: Math.floor(r() * 5) }, () => {
    const a0 = r() * 0.95, c0 = r() * 0.9;
    return { a0, a1: Math.min(1, a0 + 0.005 + r() * 0.08), c0, c1: Math.min(1, c0 + 0.05 + r() * 0.5) };
  });
  return { W, L, faces: r() < 0.15 ? [face()] : [face(), face()] };
}

test('mêmes grades et mêmes coupes que le prototype (300 planches)', () => {
  const r = rng(413);
  for (let n = 0; n < 300; n++) {
    const { W, L, faces } = planche(r);
    const a = faces.map(b => M.gradeFace(b, W, L)), b = faces.map(x => P.gradeFace(x, W, L));
    assert.deepEqual(a, b, `faces différentes : planche ${n} (${W} po × ${L} pi)`);
    assert.deepEqual(M.boardGrade(W, L, a), P.boardGrade(W, L, b), `grade différent : planche ${n}`);
  }
});

test('mêmes règles que le prototype, de 1 à 40 pi²', () => {
  for (let sm = 1; sm <= 40; sm++) assert.deepEqual(M.rules(sm), P.rules(sm));
});

test('même lecture des mesures que le prototype', () => {
  for (const v of ['6 1/4', '6,25', '7.5', '1/2', '', 'x', '10', '3 3/8'])
    assert.ok(Object.is(F.num(v), P.num(v)), v);
  for (let x = 0; x < 13; x += 0.0625) {
    assert.equal(F.frac(x), P.frac(x));
    assert.equal(F.fr(x), P.fr(x));
  }
});
