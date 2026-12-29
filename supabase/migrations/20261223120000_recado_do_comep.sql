-- O recado mandado sem título se chama "Recado do COMEP", e não mais "Recado da secretaria": a tesouraria e a presidência
-- também mandam recados. A tela já manda o título; este é o padrão do banco. Os recados já mandados não mudam.
--
-- interno.mandar_recado é a de 20261125132435_seguranca_avisos_no_celular.sql, letra por letra, só com o título novo. O
-- create or replace guarda as permissões.
create or replace function interno.mandar_recado(p_pessoa_id uuid, p_tipo text, p_titulo text, p_texto text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- quantos recados a mesma pessoa da diretoria manda para a mesma pessoa num dia (o recado não se desliga)
  c_recados_por_dia constant integer := 30;
  v_eu uuid := (select interno.minha_pessoa_id());
  v_id uuid;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia', 'tesouraria')) then
    raise exception 'Só a secretaria, a tesouraria e a presidência mandam recados pelo aplicativo.' using errcode = '42501';
  end if;
  if p_tipo not in ('recado', 'mensalidade', 'assembleias', 'documentos') then
    raise exception 'Assunto de recado inválido.' using errcode = 'P0001';
  end if;
  if length(trim(coalesce(p_texto, ''))) < 5 then
    raise exception 'Escreva a mensagem.' using errcode = 'P0001';
  end if;
  if length(p_texto) > 1000 then
    raise exception 'A mensagem passou de 1.000 letras: encurte um pouco.' using errcode = 'P0001';
  end if;
  if p_pessoa_id = v_eu then
    raise exception 'O recado é para outra pessoa.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.pessoas where id = p_pessoa_id and arquivado_em is null) then
    raise exception 'Pessoa não encontrada.' using errcode = 'P0001';
  end if;
  if (select count(*) from public.notificacoes
      where pessoa_id = p_pessoa_id and enviada_por = v_eu and criado_em >= current_date::timestamptz) >= c_recados_por_dia then
    raise exception 'Você já mandou % recados para esta pessoa hoje. Fale com ela pelo WhatsApp ou mande amanhã.', c_recados_por_dia
      using errcode = 'P0001';
  end if;
  insert into public.notificacoes (pessoa_id, tipo, titulo, texto, link, enviada_por)
  values (p_pessoa_id, p_tipo, left(coalesce(nullif(trim(p_titulo), ''), 'Recado do COMEP'), 120), trim(p_texto),
          case p_tipo when 'mensalidade' then '/minhas-mensalidades' when 'assembleias' then '/assembleias'
                      when 'documentos' then '/minha-igreja' else null end,
          v_eu)
  returning id into v_id;
  return v_id;
end;
$$;
