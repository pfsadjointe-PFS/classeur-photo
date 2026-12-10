/*
 * Limite d'appels à l'IA par personne et par jour (heure du Québec).
 * Compteur gardé dans la base D1 (table appels_ia, voir serveur/schema.sql).
 */

/** Date du jour au Québec, format AAAA-MM-JJ. */
export const jourQuebec = (d = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);

/**
 * Ajoute 1 au compteur du jour et dit si la personne a encore droit à un appel.
 * L'ajout et la lecture se font en une seule requête SQL : deux appels en même temps ne peuvent pas passer à côté.
 * @returns {{ ok: boolean, n: number, max: number }}
 */
export async function compterAppel(db, courriel, max, jour = jourQuebec()) {
  const r = await db.prepare(
    `INSERT INTO appels_ia (courriel, jour, n) VALUES (?1, ?2, 1)
     ON CONFLICT(courriel, jour) DO UPDATE SET n = n + 1
     RETURNING n`
  ).bind(courriel, jour).first();
  const n = r ? Number(r.n) : 1;
  return { ok: n <= max, n, max };
}
