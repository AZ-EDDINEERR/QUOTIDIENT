alter table public.utilisateurs
  add column role text not null default 'client'
    check (role in ('client', 'admin')),
  add column telephone text,
  add column entreprise text,
  add column ice text,
  add column photo_url text;

drop policy "Chaque utilisateur gère son profil" on public.utilisateurs;

create policy "Chaque utilisateur consulte son profil"
  on public.utilisateurs for select
  using (id = (select auth.uid()));

create policy "Chaque utilisateur modifie son profil"
  on public.utilisateurs for update
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

revoke all on public.utilisateurs from authenticated;
grant select on public.utilisateurs to authenticated;
grant update (nom, telephone, entreprise, ice, photo_url)
  on public.utilisateurs to authenticated;

create or replace function public.creer_profil_utilisateur()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.utilisateurs (id, nom, email, telephone, entreprise, ice)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'nom', ''),
    coalesce(new.email, ''),
    nullif(new.raw_user_meta_data ->> 'telephone', ''),
    nullif(new.raw_user_meta_data ->> 'entreprise', ''),
    nullif(new.raw_user_meta_data ->> 'ice', '')
  );
  return new;
end;
$$;

create or replace function public.synchroniser_profil_utilisateur()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.utilisateurs
  set email = coalesce(new.email, ''),
      nom = coalesce(new.raw_user_meta_data ->> 'nom', ''),
      telephone = nullif(new.raw_user_meta_data ->> 'telephone', ''),
      entreprise = nullif(new.raw_user_meta_data ->> 'entreprise', ''),
      ice = nullif(new.raw_user_meta_data ->> 'ice', '')
  where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_updated_profile
  after update of email, raw_user_meta_data on auth.users
  for each row execute procedure public.synchroniser_profil_utilisateur();

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-photos',
  'profile-photos',
  true,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create policy "Utilisateurs ajoutent leurs photos de profil"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Utilisateurs consultent leurs photos de profil"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Utilisateurs remplacent leurs photos de profil"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

create policy "Utilisateurs suppriment leurs photos de profil"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'profile-photos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
