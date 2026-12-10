# Classeur photo NHLA — Produits Forestiers St-Armand

L'application prend la photo d'une planche, trouve les défauts avec l'IA et calcule le grade NHLA.
Elle montre **pourquoi** : les défauts en rouge, les coupes en couleur, les unités par coupe.
Le classeur a toujours le dernier mot.

## Comment c'est fait

```
Téléphone (application, GitHub Pages)  ──►  Serveur PFS (Cloudflare)  ──►  IA (Anthropic)
   photos réduites, calcul du grade         clé API cachée ici            analyse la photo
   marche sans Internet                     registre des planches (D1)
                                            photos (R2), réglages
```

- **Le calcul du grade** se fait sur le téléphone (`app/moteur/nhla.js`). Mêmes défauts = même grade, toujours.
- **La clé API** est seulement chez Cloudflare. Elle n'est jamais dans le code ni sur GitHub.
- **Connexion** : compte Microsoft 365 de PFS (@pfstarmand.com) seulement.

## Le dossier

| Dossier / fichier | Contenu |
|---|---|
| `app/` | L'application (ce qui est publié sur GitHub Pages) |
| `app/moteur/` | Les règles NHLA (repris tel quel du prototype) |
| `app/config.js` | Adresse du serveur, numéros Microsoft 365, liste des essences |
| `serveur/` | Le serveur Cloudflare (IA, registre, réglages) |
| `serveur/wrangler.toml` | Réglages du serveur (aucun secret) |
| `serveur/schema.sql` | Tables de la base de données |
| `tests/` | Les tests (moteur, serveur, résultats, réglages, hors ligne) |
| `docs/inscription-microsoft365.md` | Guide pour l'administrateur Microsoft 365 |
| `docs/Guide_classeur.pdf` | Le guide d'une page pour les classeurs |
| `.github/workflows/publier-app.yml` | Publie `app/` sur GitHub Pages, après les tests |
| `PFS_Classeur_Photo_NHLA.html` | Le prototype d'origine (gardé pour comparer) |

---

## 1. Installer sur l'ordinateur

Il faut **Node.js 24** (https://nodejs.org) et **Git** :

```powershell
winget install --id Git.Git -e
```

Puis, dans le dossier du projet :

```powershell
npm install
```

```powershell
npm install --prefix serveur
```

### Essayer l'application

```powershell
npm start
```

Ouvre http://localhost:8080. Sans serveur configuré, c'est le **mode manuel** : photos, cadre au doigt, grade.

### Essayer le serveur sur l'ordinateur (optionnel)

1. Copie `serveur/.dev.vars.exemple` en `serveur/.dev.vars` et mets ta clé dedans. Ce fichier n'est **jamais** envoyé sur GitHub.
2. Lance :
   ```powershell
   npm run dev --prefix serveur
   ```
3. Dans `app/config.js`, mets `API_URL: 'http://localhost:8787'` (remets `''` après l'essai).

### Lancer les tests

```powershell
npm test
```

Tous les tests doivent passer avant de publier. GitHub les relance aussi à chaque envoi : s'ils échouent, rien n'est publié.

---

## 2. Mettre en ligne (la première fois)

Il faut : un compte **GitHub** pour PFS, un compte **Cloudflare** (le plan gratuit suffit pour commencer), une **clé API Anthropic**, et l'administrateur Microsoft 365.

### A. Choisir l'adresse GitHub

1. Sur GitHub, crée un dépôt, par exemple `classeur-photo`.
   - Un dépôt **public** est gratuit avec GitHub Pages. Le code est alors visible, mais il ne contient **aucun secret**.
   - Un dépôt **privé** avec GitHub Pages demande un forfait GitHub payant.
2. L'adresse de l'application sera : `https://pfsadjointe-pfs.github.io/classeur-photo/`

### B. Microsoft 365

Donne `docs/inscription-microsoft365.md` à l'administrateur, avec l'adresse de redirection :
`https://pfsadjointe-pfs.github.io/classeur-photo/redirect.html`

Il te renvoie deux numéros : **ID d'application (client)** et **ID de l'annuaire (locataire)**.

### C. Le serveur Cloudflare

Dans le dossier `serveur` :

```powershell
cd serveur
```

1. Se connecter à Cloudflare (ouvre le navigateur) :
   ```powershell
   npx wrangler login
   ```
2. Créer la base de données. Copie le `database_id` affiché dans `wrangler.toml` :
   ```powershell
   npx wrangler d1 create classeur-pfs
   ```
3. Créer les tables :
   ```powershell
   npx wrangler d1 execute classeur-pfs --remote --file=schema.sql
   ```
4. Créer l'espace des photos :
   ```powershell
   npx wrangler r2 bucket create classeur-pfs-photos
   ```
5. Remplir `wrangler.toml` :
   - `ORIGINE_APP = "https://pfsadjointe-pfs.github.io"` (sans le `/classeur-photo`)
   - `TENANT_ID` et `CLIENT_ID` : les deux numéros de Microsoft 365
   - `ADMINS` : les courriels qui peuvent changer les prix et les grades, séparés par des virgules, ou `"*"` pour tous les comptes PFS (choix actuel)
6. Mettre la clé API (elle est demandée à l'écran, colle-la, elle n'est écrite dans aucun fichier) :
   ```powershell
   npx wrangler secret put ANTHROPIC_API_KEY
   ```
7. Publier le serveur. Note l'adresse affichée (`https://classeur-pfs.….workers.dev`) :
   ```powershell
   npx wrangler deploy
   ```
8. Vérifier : ouvre `https://classeur-pfs.….workers.dev/sante` → `{"ok":true}`.

### D. L'application

1. Dans `app/config.js`, remplis :
   - `API_URL` : l'adresse du serveur (étape C.7)
   - `AUTH.CLIENT_ID` et `AUTH.TENANT_ID` : les deux numéros de Microsoft 365
2. Envoie le projet sur GitHub :
   ```powershell
   git init -b main
   ```
   ```powershell
   git add .
   ```
   ```powershell
   git commit -m "Classeur photo NHLA"
   ```
   ```powershell
   git remote add origin https://github.com/pfsadjointe-PFS/classeur-photo.git
   ```
   ```powershell
   git push -u origin main
   ```
   Avant `git commit`, vérifie avec `git status` qu'aucun fichier `.dev.vars` ou `.env` n'est dans la liste.
3. Sur GitHub : **Settings** → **Pages** → **Source** : **GitHub Actions**.
4. Onglet **Actions** : attends le crochet vert (tests, puis publication).

### E. Essayer pour vrai

1. Ouvre `https://pfsadjointe-pfs.github.io/classeur-photo/` sur un téléphone.
2. Connecte-toi avec ton compte PFS.
3. Prends une planche connue, fais les photos, compare avec ton grade.
4. Coupe le Wi-Fi et les données : l'étiquette « Hors ligne » apparaît, le mode manuel marche.

---

## 3. Changer la clé API

Par exemple si elle a été vue par quelqu'un, ou une fois par année.

1. Dans la Claude Console d'Anthropic (console.anthropic.com) : **API Keys** → crée une nouvelle clé.
2. Dans le dossier `serveur` :
   ```powershell
   npx wrangler secret put ANTHROPIC_API_KEY
   ```
   Colle la nouvelle clé. Elle sert tout de suite, sans republier.
3. Dans la Console, **désactive l'ancienne clé**.

Jamais de clé dans un fichier du projet, dans un courriel ou dans Teams.

---

## 4. Ajouter un prix ou un grade

### Un prix ($ / 1000 pmp)

1. Ouvre l'application → onglet **Réglages** (il faut être dans `ADMINS`).
2. Choisis l'épaisseur (4/4, 5/4…).
3. Tape le prix dans la case essence × grade. Case vide = pas de prix.
   Astuce : copie un bloc de prix dans Excel (essences en lignes, grades en colonnes, dans le même ordre que l'écran) et colle-le dans la première case.
4. **Enregistrer les prix**.

L'application met le prix tout seul quand elle trouve l'essence, l'épaisseur et le grade dans la liste. Le classeur peut toujours le changer à la main.

### Un grade interne ou export de PFS

1. Onglet **Réglages** → **Grades de PFS**.
2. **+ Ajouter un grade export** ou **+ Ajouter un grade interne** : code, nom, équivalent NHLA. Un grade interne peut pointer vers un grade export.
3. **Enregistrer les grades**.

Chaque changement est noté (qui, quand, ancienne valeur) dans **Dernières modifications**.

### Un administrateur

Ajoute son courriel à `ADMINS` dans `serveur/wrangler.toml`, puis dans `serveur` :

```powershell
npx wrangler deploy
```

### Une essence

1. Ajoute-la à `ESSENCES` dans `app/config.js` (rappel : Soft Maple = **Plaine**, Yellow Birch = **Merisier**).
2. `npm test`, puis republie **les deux** : `npx wrangler deploy` (dans `serveur`) et `git push` (l'application).

### Les grades NHLA eux-mêmes

Ils sont dans `app/moteur/nhla.js`. **N'y touche pas** sans refaire les tests : un changement là change le grade de toutes les planches.

---

## 5. Autres réglages du serveur (`serveur/wrangler.toml`)

| Réglage | Rôle |
|---|---|
| `LIMITE_JOUR` | Nombre d'analyses IA par personne par jour (200 au départ). Au-delà, le mode manuel marche toujours. |
| `MODELE` | Le modèle d'IA utilisé. |
| `ORIGINE_APP` | Les adresses qui ont le droit d'appeler le serveur. |

Après un changement : `npx wrangler deploy` dans `serveur`.

---

## 6. Problèmes courants

| Problème | Solution |
|---|---|
| « Connexion refusée » | Touche **Se reconnecter**. Sinon, vérifie que la personne est ajoutée dans Microsoft 365 (guide, étape 5). |
| « Limite de 200 analyses par jour atteinte » | Le mode manuel marche. La limite revient à minuit (heure du Québec). |
| Les planches restent « en attente » | Pas de réseau, ou serveur arrêté. Elles partent seules au retour. Vérifie `…/sante`. |
| L'application ne se met pas à jour | Ferme-la complètement et rouvre-la (deux fois au besoin). |
| Le serveur refuse l'application (erreur de réseau partout) | `ORIGINE_APP` ne correspond pas à l'adresse GitHub Pages. |

## 7. Règles de sécurité

- Aucune clé ni mot de passe dans le code ou sur GitHub. `.gitignore` bloque `.env`, `.dev.vars` et `*.key`.
- Le serveur revérifie chaque demande : compte PFS, permission « classeur », limite du jour.
- Les numéros Microsoft 365 (client, locataire) ne sont **pas** des secrets.
