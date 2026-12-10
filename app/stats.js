/*
 * Statistiques du mode test : grade de l'application comparé au grade du classeur.
 * Fonctions pures (aucun accès au réseau ni à l'écran) : testées dans tests/stats.test.js.
 */
import { GRADES } from './moteur/nhla.js';

const rang = g => GRADES.indexOf(g);   // 0 = FAS (meilleur) … 6 = 3B ou moins ; -1 = non comparable
const pct = (ok, n) => n ? ok / n : null;

/** Écart entre l'application et le classeur : 'pareil', 'plus_haut' (app trop généreuse), 'plus_bas', 'autre'. */
export function ecart(app, cl) {
  if (app === cl) return 'pareil';
  const a = rang(app), c = rang(cl);
  if (a < 0 || c < 0) return 'autre';
  return a < c ? 'plus_haut' : 'plus_bas';
}

function grouper(tests, cle, ordre) {
  const m = new Map();
  for (const p of tests) {
    const k = cle(p) || '—';
    const g = m.get(k) || { cle: k, n: 0, pareils: 0, plus_haut: 0, plus_bas: 0, autre: 0 };
    g.n++; g[ecart(p.grade_app, p.grade_classeur) === 'pareil' ? 'pareils' : ecart(p.grade_app, p.grade_classeur)]++;
    m.set(k, g);
  }
  const t = [...m.values()].map(g => ({ ...g, pct: pct(g.pareils, g.n) }));
  return ordre ? t.sort((a, b) => ordre(a.cle) - ordre(b.cle)) : t.sort((a, b) => b.n - a.n || a.cle.localeCompare(b.cle, 'fr'));
}

/**
 * @param planches liste reçue du serveur (GET /planches)
 * @returns { total, tests, pareils, pct, plus_haut, plus_bas, parEssence, parGrade, matrice, desaccords }
 */
export function calculer(planches) {
  const tests = planches.filter(p => p.grade_classeur);
  const pareils = tests.filter(p => p.grade_app === p.grade_classeur).length;
  const compte = k => tests.filter(p => ecart(p.grade_app, p.grade_classeur) === k).length;
  const ordreGrade = g => { const r = rang(g); return r < 0 ? 99 : r; };

  // Matrice : lignes = grade du classeur, colonnes = grade de l'application.
  const colonnes = [...new Set([...GRADES, ...tests.map(p => p.grade_app)])].filter(g => tests.some(p => p.grade_app === g) || GRADES.includes(g));
  const lignes = GRADES.filter(g => tests.some(p => p.grade_classeur === g));
  const matrice = {
    lignes, colonnes: colonnes.filter(g => tests.some(p => p.grade_app === g)),
    n: Object.fromEntries(lignes.map(l => [l, Object.fromEntries(colonnes.map(c => [c, tests.filter(p => p.grade_classeur === l && p.grade_app === c).length]))])),
  };

  return {
    total: planches.length, tests: tests.length, pareils, pct: pct(pareils, tests.length),
    plus_haut: compte('plus_haut'), plus_bas: compte('plus_bas'), autre: compte('autre'),
    parEssence: grouper(tests, p => p.essence),
    parGrade: grouper(tests, p => p.grade_classeur, ordreGrade),
    parPersonne: grouper(tests, p => p.nom || p.courriel),
    matrice,
    desaccords: tests.filter(p => p.grade_app !== p.grade_classeur).sort((a, b) => b.classee_le.localeCompare(a.classee_le)),
  };
}

/** Filtre côté écran (essence, personne). Les dates sont filtrées par le serveur. */
export function filtrer(planches, { essence = '', personne = '' } = {}) {
  return planches.filter(p => (!essence || p.essence === essence) && (!personne || p.courriel === personne));
}

/** Date et heure du Québec, lisibles : « 2026-12-09 10:30 ». */
export const dateQc = iso => new Intl.DateTimeFormat('fr-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)).replace(',', '').replace(' h ', ':');
