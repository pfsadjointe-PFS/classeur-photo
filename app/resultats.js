/*
 * Page Résultats : % de grades pareils (application contre classeur), par essence et par grade,
 * désaccords avec leurs photos, export Excel.
 */
import { CONFIG, ESSENCES } from './config.js';
import { calculer, filtrer, ecart, dateQc } from './stats.js';
import { fichierResultats } from './export-excel.js';
import { frac, fr } from './moteur/format.js';
import * as porte from './porte.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const P = x => x == null ? '—' : Math.round(x * 100) + ' %';
const api = () => CONFIG.API_URL.replace(/\/$/, '');
let brutes = [], parPage = 24, montrees = 0, desaccords = [];

const jourIl = n => { const d = new Date(Date.now() - n * 864e5); return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(d); };
const libellePeriode = () => $('periode').selectedOptions[0].text;

async function charger() {
  const e = $('etat'); e.className = 'note';
  if (!CONFIG.API_URL) { e.textContent = 'Pas de serveur configuré : aucun résultat à montrer.'; return; }
  if (!navigator.onLine) { e.textContent = 'Pas d\'Internet. Les résultats demandent le réseau.'; return; }
  e.textContent = 'Chargement…';
  const q = new URLSearchParams({ limite: '5000' });
  if ($('periode').value) q.set('depuis', jourIl(+$('periode').value));
  try {
    const r = await porte.appel(api() + '/planches?' + q);
    if (r.status === 401) { $('reco').hidden = false; throw new Error('Connexion refusée. Touche « Se reconnecter ».'); }
    if (!r.ok) throw new Error('Serveur indisponible (' + r.status + ').');
    brutes = (await r.json()).planches || [];
    e.textContent = brutes.length >= 5000 ? 'Attention : seulement les 5 000 planches les plus récentes.' : '';
  } catch (err) { e.className = 'no'; e.textContent = err.message || 'Chargement impossible.'; brutes = []; }
  remplirFiltres(); afficher();
}

function remplirFiltres() {
  const garder = (sel, options) => { const v = sel.value; sel.innerHTML = sel.options[0].outerHTML + options; if ([...sel.options].some(o => o.value === v)) sel.value = v; };
  const ess = [...new Set([...ESSENCES, ...brutes.map(p => p.essence).filter(Boolean)])];
  garder($('fes'), ess.map(e => `<option>${esc(e)}</option>`).join(''));
  const gens = new Map(brutes.map(p => [p.courriel, p.nom || p.courriel]));
  garder($('fqui'), [...gens].sort((a, b) => a[1].localeCompare(b[1], 'fr')).map(([c, n]) => `<option value="${esc(c)}">${esc(n)}</option>`).join(''));
}

let courant = { planches: [], s: null };
function afficher() {
  const planches = filtrer(brutes, { essence: $('fes').value, personne: $('fqui').value });
  const s = calculer(planches); courant = { planches, s };
  $('pct').textContent = P(s.pct);
  $('pctTxt').textContent = s.tests ? `${s.pareils} sur ${s.tests} planches en mode test` : 'Aucune planche en mode test pour ce choix.';
  $('sens').textContent = `${s.total} planche(s) enregistrée(s). Quand ils diffèrent : application plus haute ${s.plus_haut} fois, plus basse ${s.plus_bas} fois.`;
  const lignes = t => t.length ? t.map(g => `<tr><td>${esc(g.cle)}</td><td class="n">${g.n}</td><td class="n">${g.pareils}</td><td class="n"><b>${P(g.pct)}</b></td><td class="n">${g.plus_haut}</td><td class="n">${g.plus_bas}</td></tr>`).join('') : '<tr><td colspan="6">—</td></tr>';
  $('tEss').innerHTML = lignes(s.parEssence);
  $('tGr').innerHTML = lignes(s.parGrade);
  const m = s.matrice;
  $('tMat').innerHTML = m.lignes.length
    ? `<thead><tr><th>Classeur ↓ / App. →</th>${m.colonnes.map(c => `<th class="n">${esc(c)}</th>`).join('')}</tr></thead><tbody>${m.lignes.map(l => `<tr><td>${esc(l)}</td>${m.colonnes.map(c => { const n = m.n[l][c] || 0; return `<td class="n${l === c ? ' diag' : ''}${n ? '' : ' zero'}">${n}</td>`; }).join('')}</tr>`).join('')}</tbody>`
    : '<tbody><tr><td>—</td></tr></tbody>';
  desaccords = s.desaccords; montrees = 0; $('cartes').innerHTML = '';
  $('nDes').textContent = `(${desaccords.length})`;
  plus();
}

function plus() {
  const lot = desaccords.slice(montrees, montrees + parPage);
  $('cartes').insertAdjacentHTML('beforeend', lot.map(p => {
    const photos = (p.photos || []).filter(n => n.startsWith('face'));
    return `<article class="carte"><div class="gr">Application : ${esc(p.grade_app)} — Classeur : <b>${esc(p.grade_classeur)}</b></div>
      <div class="note">No ${esc(p.no_planche || '—')} · ${esc(p.essence || '—')} · ${p.epaisseur}/4 · ${frac(p.largeur_po)} po × ${fr(p.longueur_pi)} pi · ${p.surface_pi2} pi²</div>
      <div class="note">${esc(dateQc(p.classee_le))} · ${esc(p.nom || p.courriel)}</div>
      ${photos.map((n, k) => `<canvas data-id="${esc(p.id)}" data-nom="${esc(n)}" data-k="${k}" height="120" aria-label="Photo ${esc(n)} de la planche ${esc(p.no_planche || '')}"></canvas>`).join('') || '<p class="note">Pas de photo.</p>'}</article>`;
  }).join(''));
  montrees += lot.length;
  $('plus').hidden = montrees >= desaccords.length;
  document.querySelectorAll('.carte canvas:not([data-vu])').forEach(cv => { cv.dataset.vu = '1'; observateur.observe(cv); });
}

/* Photos : chargées seulement quand la carte arrive à l'écran. */
const observateur = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { observateur.unobserve(e.target); dessinerPhoto(e.target); } }), { rootMargin: '200px' });
async function dessinerPhoto(cv) {
  const p = desaccords.find(x => x.id === cv.dataset.id); if (!p) return;
  try {
    const r = await porte.appel(`${api()}/photos/${p.id}/${cv.dataset.nom}`);
    if (!r.ok) throw new Error();
    const img = await createImageBitmap(await r.blob());
    const W = cv.clientWidth * (devicePixelRatio || 1), H = Math.round(W * img.height / img.width);
    cv.width = W; cv.height = H; cv.style.height = 'auto';
    const x = cv.getContext('2d'); x.drawImage(img, 0, 0, W, H);
    const f = (p.faces || [])[+cv.dataset.k]; if (!f) return;
    const lw = Math.max(2, W / 250);
    x.setLineDash([lw * 3, lw * 2]); x.lineWidth = lw; x.strokeStyle = '#f5c400';
    x.strokeRect(f.box[0] * W, f.box[1] * H, (f.box[2] - f.box[0]) * W, (f.box[3] - f.box[1]) * H); x.setLineDash([]);
    x.strokeStyle = '#d6342c'; x.fillStyle = 'rgba(214,52,44,.25)';
    for (const d of f.defs) { const r2 = [d[0] * W, d[1] * H, (d[2] - d[0]) * W, (d[3] - d[1]) * H]; x.fillRect(...r2); x.strokeRect(...r2); }
  } catch { const x = cv.getContext('2d'); x.fillStyle = '#5d6166'; x.font = '14px system-ui'; x.fillText('Photo non disponible', 10, 24); }
}

$('xls').addEventListener('click', () => {
  if (!courant.s) return;
  const octets = fichierResultats(courant.planches, courant.s, { periode: libellePeriode() + ($('fes').value ? ' · ' + $('fes').value : '') + ($('fqui').value ? ' · ' + $('fqui').selectedOptions[0].text : ''), ecart });
  const url = URL.createObjectURL(new Blob([octets], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const a = document.createElement('a'); a.href = url; a.download = `Resultats_Classeur_NHLA_${jourIl(0)}.xlsx`;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  $('etat').className = 'note'; $('etat').textContent = 'Fichier Excel créé.';
});
$('periode').addEventListener('change', charger);
$('fes').addEventListener('change', afficher);
$('fqui').addEventListener('change', afficher);
$('plus').addEventListener('click', plus);

(async () => { const { ouvert } = await porte.ouvrir(); if (ouvert) charger(); })();
