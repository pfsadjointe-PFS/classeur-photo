/*
 * Page Réglages : liste de prix et grades PFS. Modification réservée à l'administrateur (vérifié par le serveur).
 */
import { ESSENCES } from './config.js';
import { GRADES } from './moteur/nhla.js';
import { dateQc } from './stats.js';
import * as porte from './porte.js';
import * as R from './reglages-client.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const EPS = [4, 5, 6, 8, 10, 12];
let admin = false, prix = new Map(), exportsG = [], internes = [], change = { prix: false, gr: false };
const cle = (e, ep, g) => `${e}|${ep}|${g}`;

/** « 1 500,50 » → 1500.5 ; vide → null ; illisible → NaN */
export const lirePrix = s => { s = String(s ?? '').replace(/[\s$ ]/g, '').replace(',', '.'); if (!s) return null; return /^\d+(\.\d+)?$/.test(s) ? +s : NaN; };
const montrerPrix = v => v == null ? '' : String(v).replace('.', ',');

$('ep').innerHTML = EPS.map(e => `<option value="${e}">${e}/4</option>`).join('');

function dessinerPrix() {
  const ep = +$('ep').value;
  $('tPrix').innerHTML = `<thead><tr><th>Essence</th>${GRADES.map(g => `<th class="n">${esc(g)}</th>`).join('')}</tr></thead><tbody>${ESSENCES.map((e, i) => `<tr><td><b>${esc(e)}</b></td>${GRADES.map((g, j) =>
    `<td><input class="px" type="text" inputmode="decimal" data-i="${i}" data-j="${j}" value="${esc(montrerPrix(prix.get(cle(e, ep, g))))}" aria-label="Prix ${esc(e)} ${ep}/4 ${esc(g)}" ${admin ? '' : 'disabled'}></td>`).join('')}</tr>`).join('')}</tbody>`;
  const n = [...prix.keys()].filter(k => k.split('|')[1] === String(ep)).length;
  $('iPrix').textContent = `${n} prix pour ${ep}/4 · ${prix.size} prix en tout.`;
}
function lireCase(inp) {
  const v = lirePrix(inp.value), k = cle(ESSENCES[+inp.dataset.i], +$('ep').value, GRADES[+inp.dataset.j]);
  inp.classList.toggle('mauvais', Number.isNaN(v));
  if (Number.isNaN(v)) return;
  if (v == null) prix.delete(k); else prix.set(k, v);
  change.prix = true; $('mPrix').textContent = 'Modifié, pas encore enregistré.';
}
$('tPrix').addEventListener('change', e => { if (e.target.matches('input.px')) lireCase(e.target); });
// Coller un bloc d'Excel : remplit à partir de la case choisie (lignes = essences, colonnes = grades).
$('tPrix').addEventListener('paste', e => {
  const inp = e.target.closest('input.px'); if (!inp || !admin) return;
  const t = (e.clipboardData || window.clipboardData).getData('text');
  if (!/[\t\n]/.test(t)) return;
  e.preventDefault();
  const i0 = +inp.dataset.i, j0 = +inp.dataset.j;
  t.replace(/\r/g, '').replace(/\n$/, '').split('\n').forEach((ligne, di) => ligne.split('\t').forEach((v, dj) => {
    const c = document.querySelector(`input.px[data-i="${i0 + di}"][data-j="${j0 + dj}"]`);
    if (c) { c.value = v.trim(); lireCase(c); }
  }));
});
$('ep').addEventListener('change', dessinerPrix);

$('sPrix').addEventListener('click', async () => {
  if (document.querySelector('input.px.mauvais')) { $('mPrix').textContent = 'Corrige les cases en rouge (chiffres seulement).'; return; }
  const liste = [...prix].map(([k, v]) => { const [essence, ep, grade] = k.split('|'); return { essence, epaisseur: +ep, grade, prix: v }; });
  $('mPrix').textContent = 'Enregistrement…';
  try { await R.enregistrer('prix', { liste }); change.prix = false; $('mPrix').textContent = 'Prix enregistrés.'; await charger(); }
  catch (e) { $('mPrix').textContent = e.message; }
});

const optNhla = v => `<option value="">—</option>${GRADES.map(g => `<option${g === v ? ' selected' : ''}>${esc(g)}</option>`).join('')}`;
function dessinerGrades() {
  const dis = admin ? '' : 'disabled';
  $('tExp').innerHTML = exportsG.map((g, i) => `<tr data-t="exp" data-i="${i}"><td><input data-c="code" value="${esc(g.code)}" maxlength="20" aria-label="Code" ${dis}></td><td><input data-c="nom" value="${esc(g.nom)}" maxlength="80" aria-label="Nom" ${dis}></td><td><select data-c="grade_nhla" aria-label="Équivalent NHLA" ${dis}>${optNhla(g.grade_nhla)}</select></td><td class="admin"><button class="btn" data-x type="button" aria-label="Retirer">✕</button></td></tr>`).join('')
    || '<tr><td colspan="4" class="note">Aucun grade export pour l\'instant.</td></tr>';
  const optExp = v => `<option value="">—</option>${exportsG.filter(g => g.code.trim()).map(g => `<option${g.code === v ? ' selected' : ''}>${esc(g.code)}</option>`).join('')}`;
  $('tInt').innerHTML = internes.map((g, i) => `<tr data-t="int" data-i="${i}"><td><input data-c="code" value="${esc(g.code)}" maxlength="20" aria-label="Code" ${dis}></td><td><input data-c="nom" value="${esc(g.nom)}" maxlength="80" aria-label="Nom" ${dis}></td><td><select data-c="grade_nhla" aria-label="Équivalent NHLA" ${dis}>${optNhla(g.grade_nhla)}</select></td><td><select data-c="export" aria-label="Grade export" ${dis}>${optExp(g.export)}</select></td><td class="admin"><button class="btn" data-x type="button" aria-label="Retirer">✕</button></td></tr>`).join('')
    || '<tr><td colspan="5" class="note">Aucun grade interne pour l\'instant (à ajouter plus tard).</td></tr>';
  $('iGr').textContent = `${exportsG.length} grade(s) export · ${internes.length} grade(s) interne(s).`;
  document.querySelectorAll('.admin').forEach(e => { e.hidden = !admin; });
}
const liste = t => t === 'exp' ? exportsG : internes;
for (const id of ['tExp', 'tInt']) {
  $(id).addEventListener('input', e => { const tr = e.target.closest('tr[data-t]'); if (!tr) return; liste(tr.dataset.t)[+tr.dataset.i][e.target.dataset.c] = e.target.value; change.gr = true; $('mGr').textContent = 'Modifié, pas encore enregistré.'; });
  $(id).addEventListener('change', e => { if (e.target.dataset.c === 'code' && e.target.closest('tr[data-t="exp"]')) dessinerGrades(); });
  $(id).addEventListener('click', e => { const tr = e.target.closest('tr[data-t]'); if (!tr || !e.target.closest('[data-x]')) return; liste(tr.dataset.t).splice(+tr.dataset.i, 1); change.gr = true; dessinerGrades(); });
}
$('aExp').addEventListener('click', () => { exportsG.push({ code: '', nom: '', grade_nhla: '' }); dessinerGrades(); $('tExp').querySelector('tr:last-child input')?.focus(); });
$('aInt').addEventListener('click', () => { internes.push({ code: '', nom: '', grade_nhla: '', export: '' }); dessinerGrades(); $('tInt').querySelector('tr:last-child input')?.focus(); });
$('sGr').addEventListener('click', async () => {
  const propre = l => l.filter(g => g.code.trim() || g.nom.trim());
  $('mGr').textContent = 'Enregistrement…';
  try { await R.enregistrer('grades', { exports: propre(exportsG), internes: propre(internes) }); change.gr = false; $('mGr').textContent = 'Grades enregistrés.'; await charger(); }
  catch (e) { $('mGr').textContent = e.message; }
});

addEventListener('beforeunload', e => { if (change.prix || change.gr) { e.preventDefault(); e.returnValue = ''; } });

async function charger() {
  let v;
  try { v = await R.charger(); }
  catch (e) { $('etat').className = 'no'; $('etat').textContent = e.message; v = R.enCache(); }
  admin = !!v.admin && !v.horsLigne;
  prix = new Map((v.prix?.liste || []).map(p => [cle(p.essence, p.epaisseur, p.grade), p.prix]));
  exportsG = structuredClone(v.grades?.exports || []); internes = structuredClone(v.grades?.internes || []);
  if (v.horsLigne) { $('etat').className = 'note'; $('etat').textContent = 'Hors ligne ou sans serveur : dernière copie gardée, lecture seulement.'; }
  else if (!admin) { $('etat').className = 'note'; $('etat').textContent = 'Lecture seulement : les changements sont réservés à l\'administrateur.'; }
  else { $('etat').textContent = ''; }
  $('tHist').innerHTML = (v.historique || []).map(h => `<tr><td>${esc(dateQc(h.quand))}</td><td>${esc(h.courriel)}</td><td>${esc(h.cle === 'prix' ? 'Prix' : 'Grades')} : ${esc(h.resume)}</td></tr>`).join('') || '<tr><td colspan="3" class="note">Aucune modification.</td></tr>';
  dessinerPrix(); dessinerGrades();
}

(async () => { const { ouvert } = await porte.ouvrir(); if (ouvert) charger(); })();
