/*
 * Classeur photo NHLA — écran principal.
 * Repris du prototype PFS_Classeur_Photo_NHLA.html. Le calcul du grade vient de moteur/nhla.js.
 */
import { classer, volumePmp, valeur, GRADES } from './moteur/nhla.js';
import { num, frac, fr } from './moteur/format.js';
import { toBoard, vert } from './moteur/geometrie.js';
import { CONFIG, ESSENCES } from './config.js';
import * as auth from './auth.js';
import * as registre from './registre.js';
import * as porte from './porte.js';
import * as R from './reglages-client.js';
import { prixPour } from './reglages-client.js';
import * as B from './brouillon.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const COL = ['#f5c400', '#2fb8d6', '#9b6cff', '#ff8a3d', '#3ddc84', '#ff5fa2'];
const ls = {
  get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} },
};
const ICO_CAM = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg>';

const faces = [
  { n: 'Face 1', img: null, box: null, defs: [], tool: 'box', ia: null },   // ia : null | 'attente' | 'faite'
  { n: 'Face 2', img: null, box: null, defs: [], tool: 'box', ia: null },
];
const bout = { img: null };
let hist = [];
const iaDispo = () => !!CONFIG.API_URL;

/* ---- Listes ---- */
$('es').innerHTML = '<option value="">—</option>' + ESSENCES.map(e => `<option>${esc(e)}</option>`).join('');
$('tcl').innerHTML = '<option value="">—</option>' + GRADES.map(g => `<option>${esc(g)}</option>`).join('');
for (const id of ['ep', 'es']) { const v = ls.get('pfs-nhla-' + id); if (v) $(id).value = v; }
let reglagesPFS = R.enCache(), pxManuel = false;   // liste de prix : copie gardée, mise à jour au démarrage

const modeTxt = () => {
  const hors = !navigator.onLine, n = B.nbEnAttente(faces);
  $('mode').textContent = (hors ? 'Hors ligne · mode manuel' : iaDispo() ? 'Mode IA + manuel' : 'Mode manuel') + (n ? ` · ${n} photo${n > 1 ? 's' : ''} en attente d'IA` : '');
  $('mode').classList.toggle('hors', hors);
  $('ia').hidden = !iaDispo() || hors || !faces.some(f => f.img);
};
addEventListener('online', modeTxt); addEventListener('offline', modeTxt);
modeTxt();

/* ---- Photo : lecture et réduction sur le téléphone ---- */
async function prep(file) {
  let src;
  try { src = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
  catch (e) { src = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = URL.createObjectURL(file); }); }
  const k = Math.min(1, CONFIG.PHOTO_MAX / Math.max(src.width, src.height)), c = document.createElement('canvas');
  c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
  c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
  if (src.close) src.close();
  return c;
}
const jpeg64 = cv => cv.toDataURL('image/jpeg', CONFIG.PHOTO_QUALITE).split(',')[1];

/* Bouton appareil photo + lien « choisir une photo ». */
const camBtn = (txt, cible, petit) =>
  `<label class="cam${petit ? ' petit' : ''}">${ICO_CAM}<span>${esc(txt)}</span><input type="file" accept="image/*" capture="environment" data-c="${cible}"></label>` +
  `<label class="alt">ou choisir une photo déjà prise<input type="file" accept="image/*" data-c="${cible}"></label>`;

/* ---- Éditeur des faces ---- */
function buildFaces() {
  $('faces').innerHTML = faces.map((f, i) => `<div class="face" data-i="${i}">${f.img
    ? `<h3>${f.n}<span class="tools"><button class="btn ${f.tool === 'box' ? 'on' : ''}" data-t="box" type="button">Planche</button><button class="btn ${f.tool === 'def' ? 'on' : ''}" data-t="def" type="button">Défaut</button><button class="btn" data-t="undo" type="button">Annuler</button><button class="btn" data-t="del" type="button" aria-label="Retirer la photo ${f.n}">✕</button></span></h3><canvas class="ed" data-i="${i}" aria-label="Photo ${f.n} : encadrer au doigt"></canvas><p class="hint">${f.box ? f.defs.length + ' défaut(s) marqué(s)' : 'Encadre la planche avec le doigt.'}</p>`
    : camBtn(f.n, i)}</div>`).join('');
  $('bout').innerHTML = bout.img
    ? `<h3>Photo du bout <span class="tools"><button class="btn" data-t="delbout" type="button" aria-label="Retirer la photo du bout">✕</button></span></h3><img alt="Bout de la planche" src="${bout.img.toDataURL('image/jpeg', .7)}"><p class="hint">Aide l'IA à trouver l'essence et l'épaisseur.</p>`
    : camBtn('Photo du bout (optionnel)', 'bout', true);
  drawEd(); modeTxt();
}
function drawEd() {
  document.querySelectorAll('canvas.ed').forEach(cv => {
    const f = faces[+cv.dataset.i], W = f.img.width, H = f.img.height; cv.width = W; cv.height = H;
    const x = cv.getContext('2d'); x.drawImage(f.img, 0, 0); const lw = Math.max(2, W / 300);
    if (f.box) { x.setLineDash([lw * 4, lw * 3]); x.lineWidth = lw * 1.5; x.strokeStyle = '#f5c400'; const [a, b, c, d] = f.box; x.strokeRect(a * W, b * H, (c - a) * W, (d - b) * H); x.setLineDash([]); }
    x.lineWidth = lw;
    for (const d of f.defs) { x.strokeStyle = '#d6342c'; x.fillStyle = 'rgba(214,52,44,.25)'; x.fillRect(d[0] * W, d[1] * H, (d[2] - d[0]) * W, (d[3] - d[1]) * H); x.strokeRect(d[0] * W, d[1] * H, (d[2] - d[0]) * W, (d[3] - d[1]) * H); }
    if (f.tmp) { x.strokeStyle = f.tool === 'box' ? '#f5c400' : '#d6342c'; x.lineWidth = lw * 1.5; const t = f.tmp; x.strokeRect(Math.min(t[0], t[2]) * W, Math.min(t[1], t[3]) * H, Math.abs(t[2] - t[0]) * W, Math.abs(t[3] - t[1]) * H); }
  });
}

document.querySelector('main').addEventListener('change', async e => {
  const inp = e.target.closest('input[type=file]'); if (!inp || !inp.files[0]) return;
  const s = $('status'); s.className = ''; s.textContent = 'Préparation de la photo…';
  try {
    const img = await prep(inp.files[0]);
    if (inp.dataset.c === 'bout') { bout.img = img; s.textContent = 'Photo du bout prête.'; buildFaces(); return; }
    const i = +inp.dataset.c, f = faces[i];
    f.img = img; f.box = null; f.defs = []; f.tool = 'box'; f.ia = null; hist = []; buildFaces(); render();
    if (iaDispo() && navigator.onLine) runAI(B.aAnalyser(faces).concat(i).filter((x, k, a) => a.indexOf(x) === k));
    else if (iaDispo()) { B.mettreEnAttente(faces, [i]); modeTxt(); garderBrouillon(); s.textContent = MSG_ATTENTE; }
    else s.textContent = 'Photo prête. Encadre la planche, puis les défauts.';
  } catch (err) { s.className = 'err'; s.textContent = 'Photo illisible. Réessaie.'; }
});

document.querySelector('main').addEventListener('click', e => {
  const b = e.target.closest('button[data-t]'); if (!b) return;
  const t = b.dataset.t;
  if (t === 'delbout') { bout.img = null; buildFaces(); return; }
  const i = +b.closest('.face').dataset.i, f = faces[i];
  if (t === 'box' || t === 'def') f.tool = t;
  if (t === 'undo') { const h = hist.filter(h => h.i === i).pop(); if (h) { hist.splice(hist.lastIndexOf(h), 1); f.box = h.box; f.defs = h.defs; } }
  if (t === 'del') { f.img = null; f.box = null; f.defs = []; f.ia = null; modeTxt(); }
  buildFaces(); render();
});

const pt = (cv, e) => { const r = cv.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)), Math.max(0, Math.min(1, (e.clientY - r.top) / r.height))]; };
let drag = null;
$('faces').addEventListener('pointerdown', e => { const cv = e.target.closest('canvas.ed'); if (!cv) return; e.preventDefault(); try { cv.setPointerCapture(e.pointerId); } catch {} drag = { cv, f: faces[+cv.dataset.i], i: +cv.dataset.i, p: pt(cv, e) }; });
$('faces').addEventListener('pointermove', e => { if (!drag) return; drag.f.tmp = [...drag.p, ...pt(drag.cv, e)]; drawEd(); });
const finDrag = e => {
  if (!drag) return; const { f, i, p: s, cv } = drag, p = pt(cv, e); drag = null; f.tmp = null;
  const r = [Math.min(s[0], p[0]), Math.min(s[1], p[1]), Math.max(s[0], p[0]), Math.max(s[1], p[1])], small = (r[2] - r[0]) * cv.clientWidth < 10 && (r[3] - r[1]) * cv.clientHeight < 10;
  hist.push({ i, box: f.box, defs: f.defs.slice() });
  if (small) { const k = f.defs.findIndex(d => p[0] >= d[0] - .01 && p[0] <= d[2] + .01 && p[1] >= d[1] - .01 && p[1] <= d[3] + .01); if (k >= 0) f.defs.splice(k, 1); else hist.pop(); }
  else if (f.tool === 'box') { f.box = r; f.tool = 'def'; } else f.defs.push(r);
  buildFaces(); render();
};
$('faces').addEventListener('pointerup', finDrag);
$('faces').addEventListener('pointercancel', () => { if (drag) { drag.f.tmp = null; drag = null; drawEd(); } });

/* ---- IA : passe par le serveur PFS (la clé n'est jamais sur le téléphone) ---- */
const ALIAS = { 'érable mou': 'Plaine', 'erable mou': 'Plaine', 'soft maple': 'Plaine', 'érable plane': 'Plaine', 'yellow birch': 'Merisier', 'bouleau jaune': 'Merisier', 'hard maple': 'Érable dur', 'érable à sucre': 'Érable dur', 'ash': 'Frêne', 'red oak': 'Chêne rouge', 'poplar': 'Peuplier', 'tremble': 'Peuplier' };
const essenceConnue = v => { const t = String(v || '').trim().toLowerCase(); return ESSENCES.find(e => e.toLowerCase() === t) || ALIAS[t] || ''; };

/* Envoie une face au serveur. La photo du bout part seulement avec la première face (une fois suffit). */
async function askAI(f, k) {
  const tk = await auth.jeton();
  const r = await fetch(CONFIG.API_URL.replace(/\/$/, '') + '/analyser', {
    method: 'POST', headers: { 'content-type': 'application/json', ...(tk ? { authorization: 'Bearer ' + tk } : {}) },
    body: JSON.stringify({ image: jpeg64(f.img), largeur: f.img.width, hauteur: f.img.height, bout: bout.img && k === 0 ? jpeg64(bout.img) : null,
      // Essence choisie par le classeur (pas celle devinée par l'IA) : l'IA la prend comme vraie.
      essence: !esAuto ? $('es').value : '',
      // Largeur mesurée au ruban par le classeur : sert d'échelle pour la longueur.
      largeur_po: !wAuto ? num($('w').value) || 0 : 0 }),
  });
  if (!r.ok) {
    let m = ''; try { m = (await r.json()).erreur || ''; } catch (e) {}
    if (r.status === 401 || r.status === 403) { $('reco').hidden = !auth.configuree(); throw new Error('Connexion refusée par le serveur. Touche « Se reconnecter » en haut.'); }
    throw new Error(m || 'Erreur IA (' + r.status + ').');
  }
  const v = await r.json();
  if (!Array.isArray(v.planche) || v.planche.length !== 4) throw new Error('L\'IA n\'a pas trouvé la planche. Encadre-la à la main.');
  f.box = v.planche.map(Number); f.defs = (v.defauts || []).filter(d => Array.isArray(d.box) && d.box.length === 4).map(d => d.box.map(Number)); f.tool = 'def';
  return v;
}
let aiEs = '', aiRem = '', wAuto = false, lAuto = false, esAuto = false, iaUtilisee = false;
const MSG_ATTENTE = 'Pas d\'Internet : photo gardée. L\'IA l\'analysera au retour du réseau. En attendant, encadre au doigt : le mode manuel marche.';
const reseauKO = e => !navigator.onLine || e instanceof TypeError || /fetch|network|load failed|no_network/i.test((e && (e.errorCode || e.message)) || '');
let iaEnCours = false;
/* indices : les faces à analyser. Par défaut (bouton « Analyser ») : toutes les faces avec une photo. */
async function runAI(indices) {
  if (!Array.isArray(indices)) indices = faces.map((f, i) => i).filter(i => faces[i].img);
  const s = $('status'), todo = indices.map(i => faces[i]).filter(f => f.img); s.className = '';
  if (!todo.length) { s.className = 'err'; s.textContent = 'Ajoute d\'abord une photo.'; return; }
  if (iaEnCours) return;
  iaEnCours = true; $('ia').disabled = true; s.textContent = 'L\'IA examine ' + (todo.length > 1 ? 'les deux faces' : 'la face') + ' : mesures, essence, défauts…';
  try {
    const out = await Promise.all(todo.map((f, k) => askAI(f, k))); hist = []; iaUtilisee = true;
    for (const f of todo) f.ia = 'faite';
    const pick = k => { const vs = out.map(o => +o[k]).filter(x => x > 0); return vs.length ? vs.reduce((a, b) => a + b) / vs.length : 0; };
    const lw = pick('largeur_po'), ll = pick('longueur_pi'), sc = out.map(o => o.echelle).find(e => e && e !== 'aucune'), est = [];
    if (lw && (!$('w').value || wAuto)) { $('w').value = (q => { const i = Math.floor(q), r = Math.round((q - i) * 4); return r === 0 ? String(i) : r === 4 ? String(i + 1) : (i ? i + ' ' : '') + (r === 2 ? '1/2' : r + '/4'); })(lw); wAuto = true; est.push('largeur'); }
    if (ll && (!$('l').value || lAuto)) { $('l').value = String(Math.floor(ll)); lAuto = true; est.push('longueur'); }
    const v = out.find(o => o.essence) || out[0];
    if (v.essence && (!$('es').value || esAuto)) { const e = essenceConnue(v.essence); if (e) { $('es').value = e; esAuto = true; aiEs = ''; } else aiEs = v.essence; }
    const epIA = out.map(o => o.epaisseur).find(x => x && x !== 'inconnue');
    if (epIA && bout.img) { const o = [...$('ep').options].find(o => o.text === epIA); if (o) { $('ep').value = o.value; est.push('épaisseur'); } }
    aiRem = [est.length ? 'Mesures lues par l\'IA (' + (sc ? 'échelle : ' + sc : 'sans échelle, estimation') + ') — vérifie au ruban.' : '', v.essence ? 'Essence : ' + v.essence + (v.confiance_essence ? ' (confiance ' + v.confiance_essence + ')' : '') + '.' : '', v.couleur ? 'Couleur : ' + v.couleur + '.' : '', ...out.map(o => o.remarque)].filter(Boolean).join(' ');
    s.textContent = 'Fait. Vérifie : ajoute un défaut oublié, touche un faux défaut pour l\'enlever.'; buildFaces(); render();
    if (innerWidth < 860) $('res').scrollIntoView({ behavior: 'smooth' });
  } catch (e) {
    if (reseauKO(e)) {   // réseau coupé en route : les photos attendent le retour du réseau
      B.mettreEnAttente(faces, indices.filter(i => !faces[i].box)); s.className = '';
      s.textContent = B.nbEnAttente(faces) ? MSG_ATTENTE : 'Pas d\'Internet. Le mode manuel marche toujours.';
    } else {
      s.className = 'err';
      if (e instanceof auth.ErreurConnexion) $('reco').hidden = false;
      s.textContent = e.message;
    }
  } finally { iaEnCours = false; $('ia').disabled = false; modeTxt(); garderBrouillon(); }
}
$('ia').addEventListener('click', () => runAI());

/* Retour du réseau : l'IA analyse les photos gardées (pas celles déjà encadrées à la main). */
function repriseIA() {
  if (!navigator.onLine || !iaDispo() || $('app').hidden) return;
  const manuelles = B.retirerEncadrees(faces), idx = B.aAnalyser(faces);
  if (idx.length) { runAI(idx); return; }
  if (manuelles) { $('status').className = ''; $('status').textContent = 'Réseau revenu. Tu as encadré à la main : touche « Relancer l\'IA » si tu veux son avis.'; }
  modeTxt(); garderBrouillon();
}
addEventListener('online', repriseIA);

/* ---- Planche en cours gardée sur l'appareil (survit à une fermeture de l'application) ---- */
let brouillonPret = false, minuterie = 0;
const versBlob = cv => new Promise(ok => cv.toBlob(ok, 'image/jpeg', 0.92));
async function versImage(blob) {
  const bm = await createImageBitmap(blob), c = document.createElement('canvas');
  c.width = bm.width; c.height = bm.height; c.getContext('2d').drawImage(bm, 0, 0); bm.close?.();
  return c;
}
function garderBrouillon() {
  if (!brouillonPret) return;
  clearTimeout(minuterie);
  minuterie = setTimeout(async () => {
    try {
      const champs = Object.fromEntries(B.CHAMPS.map(k => [k, $(k).value]));
      const b = await B.instantane({ id: idCourant, faces, bout, champs, drapeaux: { aiEs, aiRem, wAuto, lAuto, esAuto, iaUtilisee, pxManuel } }, versBlob);
      await registre.brouillonGarder(b);
    } catch (e) { /* mémoire pleine ou privée : on continue sans brouillon */ }
  }, 400);
}
async function reprendreBrouillon() {
  let b = null; try { b = await registre.brouillonLire(); } catch (e) {}
  if (b) {
    const r = await B.restaurer(b, faces, bout, versImage);
    if (r.id) idCourant = r.id;
    for (const k of B.CHAMPS) if (r.champs[k] != null && r.champs[k] !== '') $(k).value = r.champs[k];
    ({ aiEs = '', aiRem = '', wAuto = false, lAuto = false, esAuto = false, iaUtilisee = false, pxManuel = false } = r.drapeaux);
    if (faces.some(f => f.img)) { $('status').className = ''; $('status').textContent = 'Planche en cours retrouvée.' + (B.nbEnAttente(faces) && !navigator.onLine ? ' ' + MSG_ATTENTE : ''); }
  }
  brouillonPret = true;
}

/* ---- Résultat ---- */
let last = null;
function render() {
  garderBrouillon();
  const W = num($('w').value), L = num($('l').value), ready = faces.filter(f => f.img && f.box);
  if (!(W > 0) || !(L > 0) || !ready.length) {
    $('grade').textContent = '—'; $('facts').innerHTML = ''; $('boards').innerHTML = ''; $('req').innerHTML = ''; $('cuts').innerHTML = '';
    $('msg').textContent = !(W > 0) || !(L > 0) ? 'Entre la largeur et la longueur mesurées.' : 'Ajoute une photo et encadre la planche.'; last = null; return;
  }
  const bds = ready.map(f => toBoard(f.box, f.defs, f.img.width, f.img.height));
  const r = classer(W, L, bds), show = r.coupes, nxt = r.suivant, pi = r.pire;
  const ep = +$('ep').value, pmp = volumePmp(ep, W, L), es = $('es').value || (aiEs ? aiEs + ' (IA)' : '—');
  // Prix : celui de la liste PFS (Réglages) si elle en a un, sauf si la personne l'a entré à la main.
  if (!pxManuel) {
    const p = prixPour(reglagesPFS.prix, $('es').value, ep, r.grade);
    $('px').value = p > 0 ? p : '';
    $('pxsrc').textContent = p > 0 ? 'Liste PFS' : (reglagesPFS.prix.liste.length ? 'Pas dans la liste PFS' : '');
  } else $('pxsrc').textContent = 'Entré à la main';
  const px = +$('px').value;
  $('grade').textContent = r.grade;
  const F = [['Dimensions', frac(W) + ' po × ' + fr(L) + ' pi'], ['Surface mesurée', r.sm + ' pi²'], ['Unités totales', r.unites], ['Volume', fr(pmp) + ' pmp'], ['Essence', es]];
  if (px > 0) F.push(['Valeur', fr(valeur(pmp, px)) + ' $']);
  $('facts').innerHTML = F.map(([a, b]) => `<div><dt>${esc(a)}</dt><dd>${esc(b)}</dd></div>`).join('');
  $('msg').textContent = [r.why, aiRem, nxt ? 'Manque ' + fr(nxt.need - nxt.u) + ' unités pour ' + nxt.g + '.' : ''].filter(Boolean).join(' ');
  $('boards').innerHTML = ready.map((f, i) => `<div><b>${esc(f.n)}</b>${ready.length > 1 && i === pi ? ' <span class="note">(moins bonne)</span>' : ''}<canvas class="board" data-k="${i}"></canvas></div>`).join('');
  $('req').innerHTML = r.faces[pi].res.map(x => `<tr><td>${esc(x.g)}</td><td class="n">${x.need}</td><td class="n">${fr(x.u)}</td><td class="n">${x.max}</td><td class="${x.ok ? 'yes' : 'no'}">${x.ok ? 'Oui' : 'Manque ' + fr(x.need - x.u)}</td></tr>`).join('');
  $('cuts').innerHTML = show.cuts.length
    ? show.cuts.map((c, k) => `<tr><td><span style="color:${COL[k % 6]};font-weight:700">■</span> ${String.fromCharCode(65 + k)}</td><td class="n">${frac(c.y1 - c.y0)} po</td><td class="n">${fr((c.x1 - c.x0) / 12)} pi</td><td class="n">${fr(c.u)}</td></tr>`).join('') + `<tr><td><b>Total</b> (${esc(show.g)})</td><td></td><td></td><td class="n"><b>${fr(show.u)}</b> / ${show.need}</td></tr>`
    : '<tr><td colspan="4">Aucune coupe claire assez grande.</td></tr>';
  last = { W, L, g: r.grade, show, pi, nxt, pmp, px, es, ready, bds, r }; drawBoards();
}
function drawBoards() {
  if (!last) return; const { W, L, show, pi, ready, bds } = last, Lin = L * 12;
  document.querySelectorAll('canvas.board').forEach(cv => {
    const k = +cv.dataset.k, f = ready[k], cw = cv.clientWidth || 600, H = Math.round(Math.max(80, Math.min(190, cw * W / Lin * 3))), dpr = devicePixelRatio || 1;
    cv.style.height = H + 'px'; cv.width = Math.round(cw * dpr); cv.height = Math.round(H * dpr); const x = cv.getContext('2d'); x.setTransform(dpr, 0, 0, dpr, 0, 0);
    const [bx0, by0, bx1, by1] = f.box, iw = f.img.width, ih = f.img.height;
    if (!vert(f.box, iw, ih)) x.drawImage(f.img, bx0 * iw, by0 * ih, (bx1 - bx0) * iw, (by1 - by0) * ih, 0, 0, cw, H);
    else { x.save(); x.translate(0, H); x.rotate(-Math.PI / 2); x.drawImage(f.img, bx0 * iw, by0 * ih, (bx1 - bx0) * iw, (by1 - by0) * ih, 0, 0, H, cw); x.restore(); }
    x.lineWidth = 2;
    for (const d of bds[k]) { x.strokeStyle = '#d6342c'; x.fillStyle = 'rgba(214,52,44,.25)'; const r = [d.a0 * cw, d.c0 * H, (d.a1 - d.a0) * cw, (d.c1 - d.c0) * H]; x.fillRect(...r); x.strokeRect(...r); }
    if (k === pi) {
      const sx = cw / Lin, sy = H / W;
      show.cuts.forEach((c, n) => {
        const col = COL[n % 6]; x.lineWidth = 3; x.strokeStyle = col; x.strokeRect(c.x0 * sx + 1.5, c.y0 * sy + 1.5, (c.x1 - c.x0) * sx - 3, (c.y1 - c.y0) * sy - 3);
        x.fillStyle = col; x.fillRect(c.x0 * sx + 4, c.y0 * sy + 4, 14, 17); x.fillStyle = '#1b1d1f'; x.font = '700 14px system-ui,sans-serif'; x.fillText(String.fromCharCode(65 + n), c.x0 * sx + 7, c.y0 * sy + 17);
      });
    }
  });
}

for (const id of ['w', 'l', 'ep', 'px', 'es']) $(id).addEventListener('input', () => {
  if (id === 'w') wAuto = false; if (id === 'l') lAuto = false; if (id === 'es') esAuto = false;
  if (id === 'px') pxManuel = $('px').value !== '';   // vider la case redonne le prix de la liste
  if (['ep', 'es'].includes(id)) ls.set('pfs-nhla-' + id, $(id).value);
  render();
});
$('nx').addEventListener('click', () => {
  for (const f of faces) { f.img = null; f.box = null; f.defs = []; f.tool = 'box'; f.ia = null; }
  bout.img = null; hist = []; aiEs = ''; aiRem = ''; wAuto = lAuto = esAuto = iaUtilisee = pxManuel = false;
  idCourant = crypto.randomUUID();
  $('w').value = ''; $('l').value = ''; $('status').textContent = ''; $('cpmsg').textContent = '';
  $('tno').value = ''; $('tcl').value = ''; $('tmsg').textContent = '';
  buildFaces(); render(); scrollTo({ top: 0, behavior: 'smooth' });
});
$('cp').addEventListener('click', async () => {
  if (!last) return; const { W, L, g, show, pmp, px, es, nxt } = last;
  const t = `Planche ${frac(W)} po × ${fr(L)} pi, ${$('ep').selectedOptions[0].text}, ${es}. Grade NHLA : ${g}. ${fr(show.u)} unités claires sur ${show.need} requises (${show.g}), ${show.cuts.length} coupe(s). ${fr(pmp)} pmp${px > 0 ? ', valeur ≈ ' + fr(valeur(pmp, px)) + ' $' : ''}.${nxt ? ' Manque ' + fr(nxt.need - nxt.u) + ' unités pour ' + nxt.g + '.' : ''}`;
  try { await navigator.clipboard.writeText(t); $('cpmsg').textContent = 'Copié.'; } catch (e) { $('cpmsg').textContent = t; }
});

/* ---- Registre : enregistrer la planche (gardée sur le téléphone, puis envoyée au serveur) ---- */
let idCourant = crypto.randomUUID();   // même planche → même identifiant : la renvoyer la met à jour
const ETAT = { attente: '⏳ en attente', envoyee: '✓ envoyée', erreur: '✖ refusée' };
async function tdraw() {
  let t = []; try { t = await registre.liste(); } catch (e) { $('envoi').textContent = 'Mémoire du téléphone inaccessible.'; return; }
  $('tlist').innerHTML = t.map(({ resume: r, etat, msg }) => `<tr><td>${esc(r.no)}</td><td>${esc(r.es)}</td><td>${esc(r.dim)}</td><td>${esc(r.app)}</td><td>${esc(r.cl || '—')}</td><td class="${!r.cl ? '' : r.app === r.cl ? 'yes' : 'no'}">${!r.cl ? '' : r.app === r.cl ? 'Oui' : 'Non'}</td><td${etat === 'erreur' ? ' class="no"' : ''} title="${esc(msg)}">${ETAT[etat] || ''}${etat === 'erreur' && msg ? ' : ' + esc(msg) : ''}</td></tr>`).join('');
  const tests = t.filter(e => e.resume.cl), ok = tests.filter(e => e.resume.app === e.resume.cl).length, n = tests.length;
  $('tscore').textContent = n ? `Mode test : ${ok} sur ${n} pareils, ${Math.round(ok / n * 100)} %` : '';
  const att = t.filter(e => e.etat === 'attente').length;
  $('envoi').textContent = !registre.serveurConfigure() ? 'Pas de serveur configuré : les planches restent sur cet appareil.'
    : att ? `${att} planche(s) en attente d'envoi.${navigator.onLine ? '' : ' Pas de réseau : envoi au retour du réseau.'}` : t.length ? 'Tout est envoyé au registre commun.' : '';
}
async function envoyerEtAfficher() {
  const b = await registre.envoyerTout();
  await tdraw();
  if (b.erreur && b.restantes) $('envoi').textContent += ' ' + b.erreur;
}
$('tsave').addEventListener('click', async () => {
  const m = $('tmsg'); m.className = 'note';
  if (!last) { m.textContent = 'Classe d\'abord une planche.'; return; }
  const { W, L, g, show, pmp, px, ready, r } = last, ep = +$('ep').value, cl = $('tcl').value;
  const essence = $('es').value || aiEs || '';
  const photos = {};
  faces.forEach((f, i) => { if (f.img && f.box) photos['face' + (i + 1)] = registre.photoReduite(f.img); });
  if (bout.img) photos.bout = registre.photoReduite(bout.img);
  const planche = {
    classee_le: new Date().toISOString(), no_planche: $('tno').value.trim(), essence, epaisseur: ep,
    largeur_po: W, longueur_pi: L, surface_pi2: r.sm, unites: r.unites, grade_app: g, grade_classeur: cl,
    coupes: { grade: show.g, requis: show.need, total: show.u, liste: show.cuts.map(c => ({ largeur_po: c.y1 - c.y0, longueur_pi: (c.x1 - c.x0) / 12, unites: c.u })) },
    pmp, prix: px > 0 ? px : 0, valeur: px > 0 ? valeur(pmp, px) : 0,
    faces: ready.map(f => ({ n: f.n, box: f.box, defs: f.defs })), ia: iaUtilisee, version_moteur: '1', photos,
  };
  const resume = { no: planche.no_planche || '—', es: essence || '—', dim: frac(W) + ' po × ' + fr(L) + ' pi', app: g, cl };
  try { await registre.garder(idCourant, planche, resume); }
  catch (e) { m.className = 'no'; m.textContent = 'Impossible de garder la planche sur le téléphone.'; return; }
  m.textContent = 'Planche gardée. Envoi…';
  await envoyerEtAfficher();
  const e = (await registre.liste()).find(x => x.id === idCourant);
  m.textContent = e?.etat === 'envoyee' ? 'Planche enregistrée dans le registre.' : e?.etat === 'erreur' ? 'Refusée par le serveur : ' + e.msg
    : 'Planche gardée sur le téléphone. Elle partira dès que possible.';
});
$('tcopy').addEventListener('click', async () => {
  const t = await registre.liste();
  const txt = ['No\tEssence\tDimensions\tApplication\tClasseur\tPareil\tEnvoi', ...t.map(({ resume: r, etat }) => [r.no, r.es, r.dim, r.app, r.cl || '', r.cl ? (r.app === r.cl ? 'Oui' : 'Non') : '', etat].join('\t'))].join('\n');
  try { await navigator.clipboard.writeText(txt); $('envoi').textContent = 'Copié. Colle dans Excel.'; } catch (e) { $('envoi').textContent = 'Copie impossible sur cet appareil.'; }
});
$('tclear').addEventListener('click', async () => {
  const b = $('tclear');
  if (b.dataset.sure) { await registre.effacerEnvoyees(); b.textContent = 'Effacer les planches envoyées'; delete b.dataset.sure; await tdraw(); }
  else { b.dataset.sure = '1'; b.textContent = 'Confirmer (le registre commun garde tout)'; }
});
addEventListener('online', envoyerEtAfficher);
for (const id of ['tno', 'tcl']) $(id).addEventListener('input', garderBrouillon);

new ResizeObserver(() => drawBoards()).observe($('res'));
buildFaces(); render();

/* ---- Connexion Microsoft 365 : l'écran s'ouvre seulement pour un compte PFS ---- */
(async () => {
  const { ouvert } = await porte.ouvrir();
  if (ouvert) await reprendreBrouillon();   // la planche en cours, si l'application a été fermée
  buildFaces(); render(); modeTxt();
  if (ouvert) {
    repriseIA();           // photos prises hors ligne : l'IA les analyse si le réseau est là
    envoyerEtAfficher();   // renvoie ce qui attendait depuis la dernière fois
    R.charger().then(v => { reglagesPFS = { ...R.enCache(), ...v }; render(); }).catch(() => {});   // sans réseau : on garde la copie
  }
})();

/* ---- Application installable : service worker ---- */
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
