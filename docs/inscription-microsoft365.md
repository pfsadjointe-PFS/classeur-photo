# Inscrire le Classeur photo dans Microsoft 365

**Pour :** l'administrateur Microsoft 365 de PFS.
**Durée :** environ 15 minutes.
**Résultat :** deux numéros à donner au développeur. Ils ne sont pas secrets. Aucun mot de passe ni clé n'est créé ici.

Les noms des menus peuvent varier un peu selon la langue et la version du portail.

---

## 1. Créer l'inscription

1. Va sur **https://entra.microsoft.com** et connecte-toi avec un compte administrateur de PFS.
2. Menu **Identité** → **Applications** → **Inscriptions d'applications** → **Nouvelle inscription**.
3. Remplis :
   - **Nom** : `Classeur photo PFS`
   - **Types de comptes pris en charge** : *Comptes dans cet annuaire d'organisation uniquement (PFS uniquement – locataire unique)*
   - **URI de redirection** : plateforme **Application monopage (SPA)**, adresse :
     `https://ADRESSE-GITHUB-PAGES/redirect.html`
     (le développeur te donnera l'adresse exacte, par exemple `https://pfs-st-armand.github.io/classeur-photo/redirect.html`)
4. Clique sur **Inscrire**.

## 2. Noter les deux numéros

Sur la page **Vue d'ensemble** de l'application, copie :

- **ID d'application (client)**
- **ID de l'annuaire (locataire)**

## 3. Créer la permission « classeur »

1. Dans l'application, menu **Exposer une API**.
2. À côté de **URI d'ID d'application**, clique **Ajouter**, puis garde la valeur proposée (`api://` suivi de l'ID d'application). **Enregistrer**.
3. **Ajouter une étendue** :
   - **Nom de l'étendue** : `classeur` (exactement ce mot, en minuscules)
   - **Qui peut donner son consentement** : *Administrateurs uniquement*
   - **Nom d'affichage** : `Utiliser le classeur photo`
   - **Description** : `Permet d'utiliser le Classeur photo NHLA de PFS.`
   - **État** : Activé
4. **Ajouter l'étendue**.

## 4. Donner l'accord pour tout PFS

1. Menu **Autorisations d'API** → **Ajouter une autorisation** → onglet **Mes API** → **Classeur photo PFS** → coche **classeur** → **Ajouter des autorisations**.
2. Clique **Accorder un consentement d'administrateur pour PFS** → **Oui**.

Les employés n'auront donc pas de fenêtre « Accepter » à leur première connexion.

## 5. (Recommandé) Choisir qui peut entrer

Par défaut, tous les comptes @pfstarmand.com peuvent se connecter. Pour limiter l'accès aux classeurs :

1. Menu **Identité** → **Applications** → **Applications d'entreprise** → **Classeur photo PFS**.
2. **Propriétés** → **Affectation requise ?** → **Oui** → **Enregistrer**.
3. **Utilisateurs et groupes** → **Ajouter** : choisis les classeurs (ou un groupe, par exemple « Classeurs »).

## 6. Envoyer au développeur

- l'ID d'application (client) ;
- l'ID de l'annuaire (locataire).

---

### Ce qui protège l'application

- Seuls les comptes du locataire PFS peuvent se connecter (inscription « locataire unique »).
- Le serveur revérifie **chaque** demande : signature Microsoft, locataire PFS, permission « classeur », adresse se terminant par @pfstarmand.com. Les invités externes sont refusés.
- Pour couper l'accès à quelqu'un : désactive son compte Microsoft 365, ou retire-le de la liste à l'étape 5. Son accès tombe au plus tard après 1 heure, quand son jeton expire.
