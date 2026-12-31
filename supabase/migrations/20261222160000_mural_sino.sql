-- Mural: ao corrigir ou tirar um aviso, atualizar também o sino e o celular (issue #225).
--
-- O aviso publicado vira uma notificação para cada pessoa (interno.notificar_aviso_mural), ligada a ele pela chave
-- 'aviso:<id do aviso>'. A partir daqui, a notificação acompanha o aviso:
--   . título corrigido: o texto muda no sino e no que ainda vai ao celular. O lido continua lido, e o que já foi ao
--     celular não vai de novo;
--   . aviso tirado: a notificação é arquivada, sai do sino e não vai mais ao celular. Nada se apaga.
-- O que já apareceu no celular não volta.
--
--   1. O gatilho novo em public.avisos (as funções interno.salvar_aviso e interno.arquivar_aviso não mudam).
--   2. interno.push_conferir, para o envio (supabase/functions/enviar-avisos): ele pega a lista e manda em grupos, por até
--      um minuto; antes de cada grupo, confere o que ainda vale. Só o service_role a chama. A função de envio de antes
--      continua funcionando com este banco; a nova precisa dele: primeiro o banco, depois a função.
--   3. interno.push_resultado pega as linhas na mesma ordem do gatilho.
--   4. As notificações dos avisos corrigidos ou tirados antes desta migração são acertadas, só pela chave.
--   5. public.avisos entrega pela API só as colunas da tela, como public.mandatos (20261215120000).


-- ---------------------------------------------------------------------
-- 1. As notificações acompanham o aviso
-- ---------------------------------------------------------------------
create function interno.acompanhar_aviso_mural()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- as linhas sempre na mesma ordem (a de interno.push_resultado)
  perform 1 from public.notificacoes n
  where n.tipo = 'mural' and n.chave = 'aviso:' || new.id and n.arquivado_em is null
  order by n.id for update;
  -- aviso corrigido: arquivado_em continua nulo, e só o texto muda
  update public.notificacoes n
  set texto = new.titulo, arquivado_em = new.arquivado_em
  where n.tipo = 'mural' and n.chave = 'aviso:' || new.id and n.arquivado_em is null;
  return null;
end;
$$;
comment on function interno.acompanhar_aviso_mural() is
  'O aviso do mural corrigido ou tirado (#225): as notificações dele levam o título novo ou são arquivadas.';
revoke all on function interno.acompanhar_aviso_mural() from public;

create trigger acompanhar_aviso_mural
  after update of titulo, arquivado_em on public.avisos
  for each row
  when (old.titulo is distinct from new.titulo or (old.arquivado_em is null and new.arquivado_em is not null))
  execute function interno.acompanhar_aviso_mural();


-- ---------------------------------------------------------------------
-- 2. O envio confere antes de cada grupo
-- ---------------------------------------------------------------------
-- Dos avisos da lista, os que ainda valem (não arquivado, não lido, ainda não enviado), com o título e o texto de agora.
-- O texto é montado como em interno.push_pendentes (mural_sino.test.ts confere que os dois dão no mesmo).
create function interno.push_conferir(p_ids uuid[])
returns table (notificacao_id uuid, titulo text, texto text)
language sql
stable
security definer
set search_path = ''
as $$
  select n.id, n.titulo,
         case when quem.nome is null then n.texto else 'Mandado por ' || quem.nome || E'\n' || n.texto end
  from public.notificacoes n
  left join public.pessoas quem on quem.id = n.enviada_por
  where n.id = any (p_ids) and n.arquivado_em is null and n.push_enviado_em is null and n.lida_em is null;
$$;
create function public.push_conferir(p_ids uuid[])
returns table (notificacao_id uuid, titulo text, texto text)
language sql stable security invoker set search_path = '' as $$ select * from interno.push_conferir(p_ids); $$;
revoke all on function interno.push_conferir(uuid[]) from public;
grant execute on function interno.push_conferir(uuid[]) to service_role;
revoke all on function public.push_conferir(uuid[]) from public, anon, authenticated;
grant execute on function public.push_conferir(uuid[]) to service_role;


-- ---------------------------------------------------------------------
-- 3. O resultado do envio pega as linhas na mesma ordem
-- ---------------------------------------------------------------------
-- interno.push_resultado: a versão de 20261125132435_seguranca_avisos_no_celular.sql, com só o "perform ... for update"
create or replace function interno.push_resultado(p_resultados jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_r jsonb;
begin
  if jsonb_typeof(p_resultados) <> 'array' then
    raise exception 'Resultado do envio em formato inválido.' using errcode = 'P0001';
  end if;

  -- as linhas dos avisos, sempre na mesma ordem: a troca das cópias do mural (interno.acompanhar_aviso_mural) mexe nas
  -- mesmas, e em ordens diferentes uma travaria a outra
  perform 1 from public.notificacoes n
  where n.id in (select (x ->> 'notificacao_id')::uuid from jsonb_array_elements(p_resultados) x)
  order by n.id for update;

  -- os avisos: enviado se algum aparelho recebeu; senão, uma tentativa a mais
  with r as (
    select (x ->> 'notificacao_id')::uuid as aviso, coalesce((x ->> 'ok')::boolean, false) as ok
    from jsonb_array_elements(p_resultados) x
  ),
  por_aviso as (
    select r.aviso, bool_or(r.ok) as algum_ok from r group by r.aviso
  )
  update public.notificacoes n
  set push_enviado_em = case when p.algum_ok then coalesce(n.push_enviado_em, now()) else n.push_enviado_em end,
      push_tentativas = case when p.algum_ok then n.push_tentativas else n.push_tentativas + 1 end
  from por_aviso p
  where n.id = p.aviso and (p.algum_ok or n.push_enviado_em is null);

  -- os aparelhos
  for v_r in select * from jsonb_array_elements(p_resultados) loop
    if coalesce((v_r ->> 'ok')::boolean, false) then
      update public.inscricoes_push set ultimo_envio_em = now(), falhas = 0
      where id = (v_r ->> 'inscricao_id')::uuid;
    elsif coalesce((v_r ->> 'status')::integer, 0) in (404, 410) then
      update public.inscricoes_push set arquivado_em = now(), motivo_arquivo = 'expirou'
      where id = (v_r ->> 'inscricao_id')::uuid and arquivado_em is null;
    elsif coalesce((v_r ->> 'status')::integer, 0) <> 0 then
      update public.inscricoes_push
      set falhas = falhas + 1,
          arquivado_em = case when falhas + 1 >= 20 then now() end,
          motivo_arquivo = case when falhas + 1 >= 20 then 'falhou' end
      where id = (v_r ->> 'inscricao_id')::uuid and arquivado_em is null;
    end if;
  end loop;
end;
$$;


-- ---------------------------------------------------------------------
-- 4. As notificações dos avisos corrigidos ou tirados antes daqui
-- ---------------------------------------------------------------------
update public.notificacoes n
set texto = a.titulo, arquivado_em = case when a.arquivado_em is not null then now() end
from public.avisos a
where n.tipo = 'mural' and n.chave = 'aviso:' || a.id and n.arquivado_em is null
  and (a.arquivado_em is not null or n.texto is distinct from a.titulo);


-- ---------------------------------------------------------------------
-- 5. As colunas do aviso que a API entrega
-- ---------------------------------------------------------------------
revoke select on public.avisos from authenticated;
grant select (id, titulo, texto, no_site, fixado, valido_ate, criado_em, arquivado_em) on public.avisos to authenticated;
