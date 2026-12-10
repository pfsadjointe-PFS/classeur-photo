-- Base de données du serveur (Cloudflare D1).
-- Créer ou mettre à jour : npx wrangler d1 execute classeur-pfs --remote --file=schema.sql
-- (Sans danger à relancer : rien n'est effacé.)

-- Nombre d'appels à l'IA par personne et par jour (limite quotidienne).
CREATE TABLE IF NOT EXISTS appels_ia (
  courriel TEXT NOT NULL,
  jour     TEXT NOT NULL,           -- AAAA-MM-JJ, heure du Québec
  n        INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (courriel, jour)
);

-- Registre commun : une ligne par planche classée.
CREATE TABLE IF NOT EXISTS planches (
  id             TEXT PRIMARY KEY,  -- créé sur le téléphone (permet de renvoyer sans doublon)
  classee_le     TEXT NOT NULL,     -- moment du classement (UTC, ISO)
  recue_le       TEXT NOT NULL,     -- moment de l'arrivée au serveur (UTC, ISO)
  courriel       TEXT NOT NULL,     -- qui a classé
  nom            TEXT,
  no_planche     TEXT,
  essence        TEXT,
  epaisseur      INTEGER,           -- en quarts : 4 = 4/4
  largeur_po     REAL NOT NULL,
  longueur_pi    REAL NOT NULL,
  surface_pi2    INTEGER,           -- surface mesurée NHLA
  unites         INTEGER,           -- surface mesurée × 12
  grade_app      TEXT NOT NULL,     -- grade calculé par l'application
  grade_classeur TEXT,              -- grade du classeur (mode test), sinon vide
  coupes         TEXT,              -- JSON : grade visé, coupes (largeur, longueur, unités), total
  pmp            REAL,
  prix           REAL,              -- $ / 1000 pmp utilisé
  valeur         REAL,              -- $
  faces          TEXT,              -- JSON : boîte de la planche et défauts de chaque face (fractions de la photo)
  ia             INTEGER NOT NULL DEFAULT 0,  -- 1 si l'IA a servi
  photos         TEXT,              -- JSON : noms des photos gardées (face1, face2, bout)
  version_moteur TEXT
);
CREATE INDEX IF NOT EXISTS planches_date ON planches (classee_le);
CREATE INDEX IF NOT EXISTS planches_courriel ON planches (courriel);

-- Réglages de l'administrateur : une ligne par sujet ('prix', 'grades'), valeur en JSON.
CREATE TABLE IF NOT EXISTS reglages (
  cle         TEXT PRIMARY KEY,
  valeur      TEXT NOT NULL,
  modifie_le  TEXT NOT NULL,
  modifie_par TEXT NOT NULL
);

-- Qui a changé quoi, et quand.
CREATE TABLE IF NOT EXISTS reglages_historique (
  id       INTEGER PRIMARY KEY AUTOINCREMENT,
  quand    TEXT NOT NULL,
  courriel TEXT NOT NULL,
  cle      TEXT NOT NULL,
  resume   TEXT NOT NULL,
  avant    TEXT                    -- ancienne valeur (JSON), pour revenir en arrière au besoin
);
