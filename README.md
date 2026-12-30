# Quotidien

Quotidien est une application responsive de gestion quotidienne préparée avec Next.js, TypeScript et Tailwind CSS. Elle comprend un tableau de bord, les opérations en MAD, le suivi des factures, un planning de tâches, un planning hebdomadaire modifiable et les rendez-vous. Les clients peuvent ajouter, modifier et supprimer leurs opérations, factures, tâches, créneaux et rendez-vous.

## Développement local

```bash
npm install
npm run dev
```

Ouvrir [http://localhost:3000](http://localhost:3000).

Sans variables Supabase, `npm run dev` active automatiquement un mode de test local : aucune clé ni aucun compte Supabase ne sont requis.

| Profil de test | E-mail | Mot de passe |
| --- | --- | --- |
| Administrateur | `admin@quotidien.test` | `AdminDemo2026!` |
| Client | `client@quotidien.test` | `ClientDemo2026!` |

L’administrateur peut créer et modifier des profils clients, photos comprises. Les deux profils peuvent modifier leurs informations et leur mot de passe. En mode de démonstration, les comptes sont conservés dans `.local-demo/` (ignoré par Git) et les données métier dans le navigateur, séparément par compte. Ce mode est réservé à `next dev` et ne peut pas servir en production. Avec Supabase configuré, les opérations, factures, tâches, créneaux et rendez-vous sont chargés et enregistrés dans PostgreSQL pour le compte connecté.

## Configuration Supabase

1. Créer un projet Supabase et copier `.env.example` vers `.env.local`.
2. Renseigner `NEXT_PUBLIC_SUPABASE_URL` et `NEXT_PUBLIC_SUPABASE_ANON_KEY` depuis les paramètres API du projet.
3. Renseigner `SUPABASE_SERVICE_ROLE_KEY` avec la clé serveur secrète du projet. Ne jamais l’exposer dans le navigateur, la committer ou la préfixer avec `NEXT_PUBLIC_`.
4. Exécuter dans l’éditeur SQL Supabase, dans cet ordre :
   - `supabase/migrations/202612290001_initial_schema.sql`
   - `supabase/migrations/202612290002_time_planning.sql`
   - `supabase/migrations/202612290003_saas_accounts.sql`
   - `supabase/migrations/202612290004_workspace_invoices.sql`
5. Redémarrer le serveur de développement après avoir modifié `.env.local`. La présence de l’URL Supabase désactive le mode de test local et fait utiliser Supabase Auth.

### Créer le premier administrateur

Après les migrations, créer un utilisateur dans **Supabase → Authentication → Users** avec une adresse e-mail que vous contrôlez. La migration crée son profil. Dans l’éditeur SQL, promouvoir ce compte en remplaçant l’adresse ci-dessous :

```sql
update public.utilisateurs
set role = 'admin'
where email = lower('admin@example.com');
```

Vérifier que la requête a modifié exactement le compte voulu, puis se connecter sur `/login`. Les comptes clients se créent depuis **Admin → Clients SaaS**. Le mot de passe provisoire est fourni par l’administrateur et doit être transmis au client par un canal privé ; le client peut le changer dans **Mon profil**. Les profils peuvent modifier leurs coordonnées et téléverser une photo JPEG, PNG ou WebP de 2 Mo maximum.

## Mise en ligne sur Vercel

Créer un dépôt GitHub et importer ce dépôt dans Vercel. Configurer les trois variables Supabase ci-dessus dans les paramètres d’environnement **avant** le build, puis exécuter les migrations dans Supabase. Ajouter l’URL de production aux URL de redirection autorisées dans les paramètres d’authentification Supabase. Ne pas utiliser la clé service-role comme variable publique.

## Installer l’application

Quotidien reste une application en ligne : l’application mobile installable et le programme Windows se connectent au même site et nécessitent Internet. Les données restent dans Supabase ; aucune donnée client n’est stockée dans l’installateur.

- **Téléphone (Android/iPhone)** : ouvrez `https://quotidient.vercel.app` dans Chrome (Android) ou Safari (iPhone), connectez-vous, puis utilisez **Installer l’app** ou le menu de partage du navigateur → **Sur l’écran d’accueil**. L’application Web progressive (PWA) reçoit les mises à jour du site automatiquement.
- **Windows** : dans le dépôt, exécutez `npm install`, puis `npm run desktop:build`. L’installateur NSIS est généré dans `release/`. Il ouvre le site en ligne dans une fenêtre Quotidien et utilise la session enregistrée par Electron.
- Pour tester la fenêtre de bureau en développement, exécutez `npm run desktop:dev`. Elle utilise le site de production, pas le serveur local Next.js.

L’installateur Windows contient une coquille Electron pour le service en ligne ; il ne s’agit pas d’une installation du serveur ou de la base chez le client. Le site doit être disponible pour que l’application fonctionne.

Les factures enregistrées par l’interface actuelle ont une seule ligne de montant et une TVA de 0 % ; les PDF, la gestion des abonnements et la validation des règles de facturation marocaines restent à réaliser avant une exploitation commerciale complète. Faire valider les taux de TVA et les obligations comptables par un professionnel local.
