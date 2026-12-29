create extension if not exists pgcrypto;

create table public.utilisateurs (
  id uuid primary key references auth.users (id) on delete cascade,
  nom text not null default '',
  email text not null default '',
  created_at timestamptz not null default now()
);

create table public.operations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('income', 'expense')),
  montant numeric(12, 2) not null check (montant > 0),
  categorie text not null default 'Autre',
  libelle text not null,
  date date not null default current_date,
  created_at timestamptz not null default now()
);

create table public.a_payer (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  libelle text not null,
  montant numeric(12, 2) not null check (montant > 0),
  echeance date not null,
  date_paiement date,
  created_at timestamptz not null default now()
);

create table public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  nom text not null,
  telephone text,
  email text,
  ice text,
  adresse text,
  created_at timestamptz not null default now()
);

create table public.factures (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  client_id uuid not null references public.clients (id) on delete restrict,
  numero text not null,
  date date not null default current_date,
  echeance date,
  tva numeric(5, 2) not null default 0 check (tva >= 0 and tva <= 100),
  statut text not null default 'draft' check (statut in ('draft', 'sent', 'paid', 'overdue', 'cancelled')),
  date_paiement date,
  created_at timestamptz not null default now(),
  unique (user_id, numero),
  unique (id, user_id)
);

create table public.lignes_facture (
  id uuid primary key default gen_random_uuid(),
  facture_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  description text not null,
  quantite numeric(10, 2) not null default 1 check (quantite > 0),
  prix numeric(12, 2) not null check (prix >= 0),
  created_at timestamptz not null default now(),
  foreign key (facture_id, user_id) references public.factures (id, user_id) on delete cascade
);

create table public.taches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  titre text not null,
  date date,
  heure time,
  fait boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.rendez_vous (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  objet text not null,
  date date not null,
  heure time,
  lieu text,
  contact text,
  created_at timestamptz not null default now()
);

create index operations_user_date_idx on public.operations (user_id, date desc);
create index a_payer_user_echeance_idx on public.a_payer (user_id, echeance);
create index clients_user_nom_idx on public.clients (user_id, nom);
create index factures_user_date_idx on public.factures (user_id, date desc);
create index lignes_facture_user_facture_idx on public.lignes_facture (user_id, facture_id);
create index taches_user_date_idx on public.taches (user_id, date);
create index rendez_vous_user_date_idx on public.rendez_vous (user_id, date);

create or replace function public.creer_profil_utilisateur()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.utilisateurs (id, nom, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'nom', ''),
    coalesce(new.email, '')
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.creer_profil_utilisateur();

alter table public.utilisateurs enable row level security;
alter table public.operations enable row level security;
alter table public.a_payer enable row level security;
alter table public.clients enable row level security;
alter table public.factures enable row level security;
alter table public.lignes_facture enable row level security;
alter table public.taches enable row level security;
alter table public.rendez_vous enable row level security;

create policy "Chaque utilisateur gère son profil"
  on public.utilisateurs for all
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

create policy "Chaque utilisateur gère ses opérations"
  on public.operations for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Chaque utilisateur gère ses paiements"
  on public.a_payer for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Chaque utilisateur gère ses clients"
  on public.clients for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Chaque utilisateur gère ses factures"
  on public.factures for all
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.clients
      where clients.id = factures.client_id
        and clients.user_id = (select auth.uid())
    )
  );

create policy "Chaque utilisateur gère les lignes de ses factures"
  on public.lignes_facture for all
  using (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.factures
      where factures.id = lignes_facture.facture_id
        and factures.user_id = (select auth.uid())
    )
  )
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.factures
      where factures.id = lignes_facture.facture_id
        and factures.user_id = (select auth.uid())
    )
  );

create policy "Chaque utilisateur gère ses tâches"
  on public.taches for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

create policy "Chaque utilisateur gère ses rendez-vous"
  on public.rendez_vous for all
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
