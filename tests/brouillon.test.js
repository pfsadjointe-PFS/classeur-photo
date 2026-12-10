// Tests du mode hors ligne : file d'attente de l'IA et planche en cours gardée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { aAnalyser, nbEnAttente, mettreEnAttente, retirerEncadrees, instantane, restaurer } from '../app/brouillon.js';

const IMG = { nom: 'photo' };
const face = (x = {}) => ({ n: 'Face', img: null, box: null, defs: [], tool: 'box', ia: null, ...x });

test('hors ligne : la photo attend l\'IA', () => {
  const f = [face({ img: IMG }), face()];
  mettreEnAttente(f, [0, 1]);
  assert.equal(f[0].ia, 'attente');
  assert.equal(f[1].ia, null, 'pas de photo, rien à attendre');
  assert.equal(nbEnAttente(f), 1);
  assert.deepEqual(aAnalyser(f), [0]);
});

test('une face déjà analysée ne retourne pas dans la file', () => {
  const f = [face({ img: IMG, ia: 'faite', box: [0, 0, 1, 1] })];
  mettreEnAttente(f, [0]);
  assert.equal(f[0].ia, 'faite');
});

test('retour du réseau : le classeur a le dernier mot sur une face encadrée à la main', () => {
  const f = [face({ img: IMG, ia: 'attente', box: [0.1, 0.4, 0.9, 0.6] }), face({ img: IMG, ia: 'attente' })];
  assert.deepEqual(aAnalyser(f), [1], 'la face encadrée à la main n\'est pas envoyée');
  assert.equal(retirerEncadrees(f), 1);
  assert.equal(f[0].ia, null);
  assert.equal(nbEnAttente(f), 1);
});

test('planche en cours : gardée puis retrouvée telle quelle', async () => {
  const faces = [face({ img: IMG, box: [0.1, 0.4, 0.9, 0.6], defs: [[0.5, 0.4, 0.52, 0.6]], tool: 'def', ia: 'faite' }), face({ img: IMG, ia: 'attente' })];
  const champs = { w: '6 1/4', l: '9', ep: '5', es: 'Plaine', px: '', tno: '12', tcl: 'FAS' };
  const b = await instantane({ id: 'abc', faces, bout: { img: IMG }, champs, drapeaux: { iaUtilisee: true, wAuto: true } }, async () => 'BLOB');
  assert.equal(b.faces[0].img, 'BLOB');
  assert.equal(b.bout, 'BLOB');
  const copie = JSON.parse(JSON.stringify(b));   // ce qui est stocké ne garde pas de lien avec l'écran

  const f2 = [face(), face()], bout2 = { img: null };
  const r = await restaurer(copie, f2, bout2, async x => ({ depuis: x }));
  assert.equal(r.id, 'abc');
  assert.deepEqual(r.champs, champs);
  assert.deepEqual(r.drapeaux, { iaUtilisee: true, wAuto: true });
  assert.deepEqual(f2[0].box, [0.1, 0.4, 0.9, 0.6]);
  assert.deepEqual(f2[0].defs, [[0.5, 0.4, 0.52, 0.6]]);
  assert.equal(f2[0].tool, 'def');
  assert.equal(f2[1].ia, 'attente', 'la file d\'attente survit à la fermeture');
  assert.deepEqual(bout2.img, { depuis: 'BLOB' });
});

test('planche vide : rien à garder (épaisseur, essence et prix seuls ne comptent pas)', async () => {
  const b = await instantane({ id: 'x', faces: [face(), face()], bout: { img: null }, champs: { ep: '4', es: 'Plaine', px: '1500', w: '', l: '', tno: '', tcl: '' }, drapeaux: {} }, async () => 'BLOB');
  assert.equal(b, null);
  const b2 = await instantane({ id: 'x', faces: [face(), face()], bout: { img: null }, champs: { w: '6' }, drapeaux: {} }, async () => 'BLOB');
  assert.ok(b2, 'une largeur entrée suffit à garder la planche');
});

test('photo illisible au retour : la face repart vide, sans planter', async () => {
  const f = [face(), face()], bout = { img: null };
  await restaurer({ id: 'y', faces: [{ img: 'BAD', box: [0, 0, 1, 1], defs: [], ia: 'attente' }, {}], bout: null }, f, bout, async () => { throw new Error('illisible'); });
  assert.equal(f[0].img, null);
  assert.equal(f[0].box, null);
  assert.equal(f[0].ia, null);
});
