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

Les factures enregistrées par l’interface actuelle ont une seule ligne de montant et une TVA de 0 % ; les PDF, la gestion des abonnements et la validation des règles de facturation marocaines restent à réaliser avant une exploitation commerciale complète. Faire valider les taux de TVA et les obligations comptables par un professionnel local.
