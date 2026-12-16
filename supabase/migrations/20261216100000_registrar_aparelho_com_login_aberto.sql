-- Os avisos no aparelho (issue #166): registrar o aparelho pede o login aberto. Quem já saiu entra de novo, e o aparelho
-- volta a receber. O resto da função é o da 20261125132435.

create or replace function interno.registrar_inscricao_push(p_endpoint text, p_p256dh text, p_auth text, p_aparelho text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- quantos aparelhos ativos cada pessoa pode ter (celular, computador, tablet... com folga)
  c_max_aparelhos constant integer := 10;
  v_eu uuid := (select interno.minha_pessoa_id());
  v_id uuid;
begin
  if v_eu is null then
    raise exception 'Entre no sistema para receber os avisos neste aparelho.' using errcode = '42501';
  end if;
  if p_endpoint is null or p_endpoint !~ '^https://' then
    raise exception 'O navegador não deu um endereço válido para os avisos.' using errcode = 'P0001';
  end if;
  if not interno.endereco_de_push_aceito(p_endpoint) then
    raise exception 'Este navegador usa um serviço de avisos que o COMEP não reconhece. Use o Chrome, o Edge, o Firefox ou o Safari.'
      using errcode = 'P0001';
  end if;
  -- uma inscrição por vez para a mesma pessoa (duas ao mesmo tempo não passam do limite)
  perform pg_advisory_xact_lock(hashtextextended('comep: aparelhos de ' || v_eu::text, 0));
  -- só com o login aberto: o token diz qual é a sessão, e a lista das abertas é a da Auth
  if not exists (select 1 from auth.sessions s where s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = auth.uid()) then
    raise exception 'Entre de novo no sistema para receber os avisos neste aparelho.' using errcode = '42501';
  end if;

  select id into v_id from public.inscricoes_push where endpoint = p_endpoint and pessoa_id = v_eu and arquivado_em is null;
  if found then
    update public.inscricoes_push
    set p256dh = p_p256dh, auth = p_auth, aparelho = left(nullif(trim(p_aparelho), ''), 120), falhas = 0
    where id = v_id;
  else
    update public.inscricoes_push set arquivado_em = now(), motivo_arquivo = 'outra_pessoa'
    where endpoint = p_endpoint and arquivado_em is null;
    insert into public.inscricoes_push (pessoa_id, endpoint, p256dh, auth, aparelho)
    values (v_eu, p_endpoint, p_p256dh, p_auth, left(nullif(trim(p_aparelho), ''), 120))
    returning id into v_id;
    -- passou do limite: sai o mais antigo (o que acabou de entrar fica)
    update public.inscricoes_push
    set arquivado_em = now(), motivo_arquivo = 'limite'
    where id in (
      select i.id from public.inscricoes_push i
      where i.pessoa_id = v_eu and i.arquivado_em is null
      order by (i.id = v_id) desc, i.criado_em desc, i.id desc
      offset c_max_aparelhos
    );
  end if;
  perform interno.salvar_preferencias_avisos('{"resposta": "ativar"}'::jsonb);
  return v_id;
end;
$$;

-- Permissões (create or replace mantém as de antes; repetida aqui para ficar claro)
revoke all on function interno.registrar_inscricao_push(text, text, text, text) from public;
grant execute on function interno.registrar_inscricao_push(text, text, text, text) to authenticated;
