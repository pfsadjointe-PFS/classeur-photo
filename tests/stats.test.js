// Tests de la page Résultats : statistiques et fichier Excel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inflateRawSync } from 'node:zlib';
import { calculer, filtrer, ecart } from '../app/stats.js';
import { fichierResultats } from '../app/export-excel.js';
import { classeur } from '../app/xlsx.js';

let n = 0;
const P = (essence, app, cl, x = {}) => ({
  id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, classee_le: `2026-12-0${1 + (n % 9)}T15:00:00.000Z`,
  courriel: 'a@pfstarmand.com', nom: 'Classeur A', no_planche: String(n), essence, epaisseur: 4, largeur_po: 6.25, longueur_pi: 10,
  surface_pi2: 5, unites: 60, grade_app: app, grade_classeur: cl, pmp: 5.21, prix: 1500, valeur: 7.81, ia: true,
  coupes: { grade: app, requis: 40, total: 59.74, liste: [{ largeur_po: 6.25, longueur_pi: 4.78, unites: 29.87 }] },
  faces: [{ box: [0, 0, 1, 1], defs: [] }], photos: ['face1'], ...x,
});
const JEU = [
  P('Plaine', 'FAS', 'FAS'), P('Plaine', 'F1F', 'FAS'), P('Plaine', 'No. 1 Common', 'No. 1 Common'),
  P('Frêne', 'No. 2A Common', 'No. 1 Common'), P('Frêne', 'FAS', 'FAS'),
  P('Merisier', 'Selects', null), P('Merisier', 'FAS / Selects ?', 'Selects', { courriel: 'b@pfstarmand.com', nom: 'Classeur B' }),
];

test('écart : pareil, application plus haute, plus basse', () => {
  assert.equal(ecart('FAS', 'FAS'), 'pareil');
  assert.equal(ecart('FAS', 'F1F'), 'plus_haut');
  assert.equal(ecart('No. 2A Common', 'No. 1 Common'), 'plus_bas');
  assert.equal(ecart('FAS / Selects ?', 'Selects'), 'autre');
});

test('% global : seules les planches avec grade du classeur comptent', () => {
  const s = calculer(JEU);
  assert.equal(s.total, 7);
  assert.equal(s.tests, 6);
  assert.equal(s.pareils, 3);
  assert.equal(s.pct, 0.5);
  assert.equal(s.plus_bas, 2);   // F1F < FAS ; No. 2A < No. 1
  assert.equal(s.plus_haut, 0);
  assert.equal(s.autre, 1);
});

test('par essence et par grade du classeur', () => {
  const s = calculer(JEU);
  const e = Object.fromEntries(s.parEssence.map(g => [g.cle, g]));
  assert.deepEqual([e.Plaine.n, e.Plaine.pareils], [3, 2]);
  assert.deepEqual([e['Frêne'].n, e['Frêne'].pareils, e['Frêne'].pct], [2, 1, 0.5]);
  assert.deepEqual([e.Merisier.n, e.Merisier.pareils], [1, 0]);
  assert.deepEqual(s.parGrade.map(g => g.cle), ['FAS', 'Selects', 'No. 1 Common'], 'ordre des grades NHLA');
  const g = Object.fromEntries(s.parGrade.map(x => [x.cle, x]));
  assert.deepEqual([g.FAS.n, g.FAS.pareils], [3, 2]);
});

test('tableau croisé et liste des désaccords', () => {
  const s = calculer(JEU);
  assert.equal(s.matrice.n.FAS.FAS, 2);
  assert.equal(s.matrice.n.FAS.F1F, 1);
  assert.equal(s.matrice.n['No. 1 Common']['No. 2A Common'], 1);
  assert.equal(s.desaccords.length, 3);
  assert.ok(s.desaccords.every(p => p.grade_app !== p.grade_classeur));
});

test('filtres essence et personne', () => {
  assert.equal(filtrer(JEU, { essence: 'Frêne' }).length, 2);
  assert.equal(filtrer(JEU, { personne: 'b@pfstarmand.com' }).length, 1);
  assert.equal(calculer([]).pct, null);
});

/* ---- Lecture du .xlsx (zip) pour vérifier son contenu ---- */
function lireZip(octets) {
  const b = Buffer.from(octets), fichiers = {};
  let fin = b.length - 22; while (b.readUInt32LE(fin) !== 0x06054b50) fin--;
  let p = b.readUInt32LE(fin + 16);
  for (let i = 0; i < b.readUInt16LE(fin + 10); i++) {
    const meth = b.readUInt16LE(p + 10), taille = b.readUInt32LE(p + 20), ln = b.readUInt16LE(p + 28), le = b.readUInt16LE(p + 30), lc = b.readUInt16LE(p + 32), off = b.readUInt32LE(p + 42);
    const nom = b.toString('utf8', p + 46, p + 46 + ln);
    const deb = off + 30 + b.readUInt16LE(off + 26) + b.readUInt16LE(off + 28), d = b.subarray(deb, deb + taille);
    fichiers[nom] = (meth === 8 ? inflateRawSync(d) : d).toString('utf8');
    p += 46 + ln + le + lc;
  }
  return fichiers;
}

test('fichier Excel : 3 onglets, couleurs PFS, données', () => {
  const s = calculer(JEU);
  const z = lireZip(fichierResultats(JEU, s, { periode: '30 derniers jours', ecart, genere: new Date('2026-12-09T15:00:00Z') }));
  for (const f of ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet1.xml', 'xl/worksheets/sheet2.xml', 'xl/worksheets/sheet3.xml']) assert.ok(z[f], f);
  assert.match(z['xl/workbook.xml'], /name="Résumé".*name="Planches".*name="Désaccords"/);
  for (const c of ['FF6B3A1C', 'FFEAF2EB', 'FFF5EDE4', 'FF1A5C2A']) assert.ok(z['xl/styles.xml'].includes(c), c);
  assert.match(z['xl/worksheets/sheet1.xml'], /% de grades pareils<\/t><\/is><\/c><c r="B\d+" s="\d+"><v>0.5<\/v>/);
  const lignes = s => (z[`xl/worksheets/sheet${s}.xml`].match(/<row /g) || []).length;
  assert.equal(lignes(2), 1 + JEU.length);
  assert.equal(lignes(3), 1 + 3);
  assert.match(z['xl/worksheets/sheet2.xml'], /Plaine/);
  assert.match(z['xl/worksheets/sheet2.xml'], /<autoFilter ref="A1:V8"\/>/);
});

test('fichier Excel : caractères spéciaux et cellules vides', () => {
  const z = lireZip(classeur([{ nom: 'Test: [1]/2', lignes: [{ entete: ['a & b', '<c>'] }, { valeurs: ['é "q"', null, NaN] }] }]));
  assert.match(z['xl/workbook.xml'], /name="Test   1  2"/);
  assert.match(z['xl/worksheets/sheet1.xml'], /a &amp; b/);
  assert.match(z['xl/worksheets/sheet1.xml'], /&lt;c&gt;/);
  assert.match(z['xl/worksheets/sheet1.xml'], /é &quot;q&quot;/);
});
