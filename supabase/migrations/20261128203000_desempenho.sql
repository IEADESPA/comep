-- =====================================================================
-- Desempenho (28/11/2026, com olho na reunião de 03/12, quando 30 a 60 ministros se cadastram ao vivo)
--
-- Medido no comep-teste: as chamadas lentas ocupam as conexões do PostgREST, e as consultas simples esperam na fila
-- (o GET dos títulos executa em 1 ms, mas chegou a levar 6,5 s). O resultado de cada função continua o MESMO.
--
--   1. O sino (interno.minhas_notificacoes) é pedido em TODA página de quem tem login. Ele chamava sempre
--      interno.gerar_avisos_do_dia(), que pega uma trava do banco inteiro (pg_advisory_xact_lock) ANTES de ver se os
--      avisos do dia já foram gerados: os sinos de todos passavam um de cada vez, e, enquanto alguém gerava, todos
--      esperavam. Agora o sino só tenta gerar quando o dia ainda não foi gerado, e sem esperar a trava: se outro já
--      está gerando, o sino devolve o que já existe (os avisos novos aparecem na próxima vez que o sino buscar). A
--      geração em si é a mesma, e confere de novo o dia com a trava. O resto da função é igual ao de 20261120230000.
--   2. A situação das igrejas (interno.situacao_das_igrejas, na lista das igrejas, na Central e no número de
--      suspensas do menu): a contagem dos ministros em dia chamava interno.esta_em_dia para CADA vínculo atual, antes
--      de saber se o associado estava ativo (no comep-teste, 2433 chamadas em vez de 154: 263 ms dos 780 ms). Agora as
--      duas contagens saem da mesma junção, e o "em dia" é contado só de quem passou por ela (count ... filter). As
--      mesmas linhas, os mesmos números.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. O sino não espera a trava dos avisos do dia
-- ---------------------------------------------------------------------
create or replace function interno.minhas_notificacoes(p_limite integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
begin
  if v_eu is null then
    return jsonb_build_object('itens', '[]'::jsonb, 'nao_lidas', 0);
  end if;
  -- os avisos do dia: só quando o dia ainda não foi gerado, e só se ninguém estiver gerando agora (a trava é a mesma
  -- da geração; quem a pega aqui gera, e a geração a pega de novo na mesma transação, sem esperar)
  if not exists (select 1 from public.config_notificacoes where id and ultimo_dia_gerado = current_date)
     and pg_try_advisory_xact_lock(hashtext('comep: avisos do dia')) then
    perform interno.gerar_avisos_do_dia();
  end if;
  return jsonb_build_object(
    'itens', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', n.id, 'tipo', n.tipo, 'titulo', n.titulo, 'texto', n.texto, 'link', n.link, 'urgente', n.urgente,
        'quando', n.quando, 'lida_em', n.lida_em,
        'enviada_por', (select nome from public.pessoas where id = n.enviada_por)
      ) order by n.quando desc, n.criado_em desc)
      from (
        select * from public.notificacoes
        where pessoa_id = v_eu and arquivado_em is null
        order by quando desc, criado_em desc
        limit greatest(1, least(coalesce(p_limite, 30), 100))
      ) n
    ), '[]'::jsonb),
    'nao_lidas', (select count(*) from public.notificacoes where pessoa_id = v_eu and arquivado_em is null and lida_em is null)
  );
end;
$$;


-- ---------------------------------------------------------------------
-- 2. A situação das igrejas: o "em dia" só de quem é ministro ativo da igreja
-- ---------------------------------------------------------------------
create or replace function interno.situacao_das_igrejas()
returns table (
  igreja_id            uuid,
  situacao             jsonb,
  ministros            integer,
  ministros_em_dia     integer,
  filiais              integer,
  documentos_pendentes integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência veem a situação das igrejas.' using errcode = '42501';
  end if;
  return query
  select g.id,
         interno.situacao_igreja(g.id),
         m.ministros,
         m.em_dia,
         (select count(*)::integer from public.igreja_filiais f where f.igreja_id = g.id and f.arquivado_em is null),
         (select count(*)::integer from public.igreja_documentos d
          where d.igreja_id = g.id and d.arquivado_em is null and d.situacao = 'pendente')
  from public.igrejas g
  cross join lateral (
    select count(*)::integer as ministros,
           (count(*) filter (where interno.esta_em_dia(v.pessoa_id)))::integer as em_dia
    from public.vinculos_igreja v
    join public.associados a on a.pessoa_id = v.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
    where v.igreja_id = g.id and v.fim is null and v.arquivado_em is null
  ) m
  where g.arquivado_em is null;
end;
$$;
