alter table public.taches
  add column heure_fin time,
  add column type text not null default 'task'
    check (type in ('task', 'meeting', 'break', 'remote', 'personal', 'leave'));

create index taches_user_planning_idx on public.taches (user_id, date, heure);
