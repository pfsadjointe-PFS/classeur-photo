/*
 * Réglages de l'application (aucun secret ici : ce fichier est public).
 * API_URL : adresse du serveur IA (étape 3). Vide = mode manuel seulement.
 */
export const CONFIG = {
  API_URL: 'https://classeur-pfs.classeur-pfs-serveur.workers.dev',
  // Connexion Microsoft 365 (numéros de l'inscription dans Microsoft Entra ; publics, pas des secrets).
  // Vides = mode essai sans connexion (ordinateur seulement ; le serveur refuse alors l'IA).
  AUTH: {
    CLIENT_ID: '4ba81854-36a5-45d3-a55c-e4220d834b45',
    TENANT_ID: 'f53e8ea6-ea62-460f-b0df-b8cbcb7b8cf7',
    DOMAINE: 'pfstarmand.com',
  },
  // Taille max (en pixels, côté le plus long) des photos gardées et envoyées.
  PHOTO_MAX: 1600,
  PHOTO_QUALITE: 0.82,
};

/* Essences sciées par PFS. Soft Maple = Plaine. Yellow Birch = Merisier. */
export const ESSENCES = ['Frêne', 'Merisier', 'Érable dur', 'Plaine', 'Chêne rouge', 'Peuplier', 'Hickory'];
