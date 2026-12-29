create or replace function public.save_workspace_invoice(
  p_invoice_id uuid,
  p_client_name text,
  p_invoice_number text,
  p_invoice_date date,
  p_due_date date,
  p_status text,
  p_amount numeric
)
returns table (id uuid, numero text)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := auth.uid();
  v_client_id uuid;
  v_invoice_id uuid;
begin
  if v_user_id is null then
    raise exception 'Connexion requise.';
  end if;
  if p_client_name is null
    or p_invoice_number is null
    or p_amount is null
    or p_status is null
    or length(trim(p_client_name)) not between 1 and 160
    or length(trim(p_invoice_number)) not between 1 and 24
    or p_invoice_date is null
    or p_due_date is null
    or p_amount <= 0
    or p_status not in ('sent', 'paid', 'overdue') then
    raise exception 'Les informations de la facture sont invalides.';
  end if;

  select clients.id
    into v_client_id
    from public.clients
    where clients.user_id = v_user_id
      and lower(clients.nom) = lower(trim(p_client_name))
    order by clients.created_at
    limit 1;

  if v_client_id is null then
    insert into public.clients (user_id, nom)
    values (v_user_id, trim(p_client_name))
    returning id into v_client_id;
  end if;

  if p_invoice_id is null then
    insert into public.factures (user_id, client_id, numero, date, echeance, tva, statut, date_paiement)
    values (
      v_user_id, v_client_id, trim(p_invoice_number), p_invoice_date, p_due_date, 0,
      p_status, case when p_status = 'paid' then current_date else null end
    )
    returning id into v_invoice_id;
  else
    update public.factures
      set client_id = v_client_id,
          numero = trim(p_invoice_number),
          date = p_invoice_date,
          echeance = p_due_date,
          statut = p_status,
          date_paiement = case when p_status = 'paid' then current_date else null end
      where factures.id = p_invoice_id
        and factures.user_id = v_user_id
      returning id into v_invoice_id;
    if v_invoice_id is null then
      raise exception 'Cette facture n’existe plus.';
    end if;

    delete from public.lignes_facture
      where lignes_facture.facture_id = v_invoice_id
        and lignes_facture.user_id = v_user_id;
  end if;

  insert into public.lignes_facture (facture_id, user_id, description, quantite, prix)
  values (v_invoice_id, v_user_id, 'Montant de la facture', 1, p_amount);

  return query select v_invoice_id, trim(p_invoice_number);
end;
$$;

revoke all on function public.save_workspace_invoice(uuid, text, text, date, date, text, numeric) from public;
grant execute on function public.save_workspace_invoice(uuid, text, text, date, date, text, numeric) to authenticated;
