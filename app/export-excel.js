/*
 * Contenu du fichier Excel de la page Résultats : 3 onglets.
 *   Résumé     — % de grades pareils, par essence, par grade du classeur, par personne, tableau croisé
 *   Planches   — toutes les planches de la période, une ligne chacune
 *   Désaccords — les planches où l'application et le classeur ne sont pas d'accord
 */
import { classeur } from './xlsx.js';
import { dateQc } from './stats.js';

const EP = q => q ? q + '/4' : '';
const coupesTxt = c => c && c.liste ? c.liste.map((x, i) => `${String.fromCharCode(65 + i)} ${+x.largeur_po.toFixed(2)} po × ${+x.longueur_pi.toFixed(2)} pi = ${+x.unites.toFixed(2)} u`).join(' ; ') : '';
const ECART = { pareil: 'Pareil', plus_haut: 'Application plus haute', plus_bas: 'Application plus basse', autre: 'Différent' };

function blocGroupe(titre, colonne, groupes) {
  return [
    { titre }, { entete: [colonne, 'Tests', 'Pareils', '% pareils', 'App. plus haute', 'App. plus basse'] },
    ...groupes.map(g => ({ valeurs: [g.cle, g.n, g.pareils, g.pct, g.plus_haut, g.plus_bas], formats: ['', 'entier', 'entier', 'pct', 'entier', 'entier'] })),
    {},
  ];
}

const ENTETE_PLANCHE = ['Date (heure du Québec)', 'Personne', 'No planche', 'Essence', 'Épaisseur', 'Largeur (po)', 'Longueur (pi)',
  'Surface mesurée (pi²)', 'Unités', 'Grade application', 'Grade classeur', 'Écart', 'Grade visé par les coupes', 'Unités claires', 'Unités requises', 'Coupes',
  'Volume (pmp)', 'Prix ($/1000 pmp)', 'Valeur ($)', 'IA utilisée', 'Photos', 'Identifiant'];
const FORMATS_PLANCHE = ['', '', '', '', '', 'decimal', 'decimal', 'entier', 'entier', '', '', '', '', 'decimal', 'entier', '', 'decimal', 'entier', 'decimal', '', '', ''];
const lignePlanche = (p, ecart) => ({
  valeurs: [dateQc(p.classee_le), p.nom || p.courriel, p.no_planche || '', p.essence || '', EP(p.epaisseur), p.largeur_po, p.longueur_pi,
    p.surface_pi2, p.unites, p.grade_app, p.grade_classeur || '', p.grade_classeur ? ECART[ecart(p.grade_app, p.grade_classeur)] : '',
    p.coupes?.grade || '', p.coupes?.total, p.coupes?.requis, coupesTxt(p.coupes), p.pmp, p.prix || null, p.valeur || null,
    p.ia ? 'Oui' : 'Non', (p.photos || []).join(', '), p.id],
  formats: FORMATS_PLANCHE,
});
const LARGEURS_PLANCHE = [20, 24, 10, 13, 10, 11, 12, 11, 8, 17, 17, 22, 17, 11, 11, 50, 11, 12, 10, 9, 18, 38];

/** @returns Uint8Array du fichier .xlsx */
export function fichierResultats(planches, s, { periode = '', genere = new Date(), ecart }) {
  const resume = [
    { titre: 'Classeur photo NHLA — Résultats du mode test' },
    { valeurs: ['Période', periode] },
    { valeurs: ['Fichier créé le', dateQc(genere.toISOString())] },
    { valeurs: ['Planches enregistrées', s.total], formats: ['', 'entier'] },
    { valeurs: ['Planches en mode test (grade du classeur entré)', s.tests], formats: ['', 'entier'] },
    { valeurs: ['Grades pareils', s.pareils], formats: ['', 'entier'] },
    { valeurs: ['% de grades pareils', s.pct], formats: ['', 'pct'] },
    { valeurs: ['Application plus haute que le classeur', s.plus_haut], formats: ['', 'entier'] },
    { valeurs: ['Application plus basse que le classeur', s.plus_bas], formats: ['', 'entier'] },
    {},
    ...blocGroupe('Par essence', 'Essence', s.parEssence),
    ...blocGroupe('Par grade du classeur', 'Grade du classeur', s.parGrade),
    ...blocGroupe('Par personne', 'Personne', s.parPersonne),
    { titre: 'Tableau croisé (lignes : classeur ; colonnes : application)' },
    { entete: ['Classeur \\ Application', ...s.matrice.colonnes] },
    ...s.matrice.lignes.map(l => ({ valeurs: [l, ...s.matrice.colonnes.map(c => s.matrice.n[l][c] || 0)], formats: ['', ...s.matrice.colonnes.map(() => 'entier')] })),
  ];
  return classeur([
    { nom: 'Résumé', largeurs: [46, 12, 12, 12, 16, 16, 14, 14, 14], lignes: resume },
    { nom: 'Planches', largeurs: LARGEURS_PLANCHE, filtre: true, lignes: [{ entete: ENTETE_PLANCHE }, ...planches.map(p => lignePlanche(p, ecart))] },
    { nom: 'Désaccords', largeurs: LARGEURS_PLANCHE, filtre: true, lignes: [{ entete: ENTETE_PLANCHE }, ...s.desaccords.map(p => lignePlanche(p, ecart))] },
  ]);
}
