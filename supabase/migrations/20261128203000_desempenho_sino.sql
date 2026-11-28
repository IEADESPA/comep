-- =====================================================================
-- Desempenho (28/11/2026, com olho na reunião de 03/12, quando 30 a 60 ministros se cadastram ao vivo)
--
--   1. O sino (interno.minhas_notificacoes) é pedido em TODA página de quem tem login. Ele chamava sempre
--      interno.gerar_avisos_do_dia(), que pega uma trava do banco inteiro (pg_advisory_xact_lock) ANTES de ver se os
--      avisos do dia já foram gerados: os sinos de todos passavam um de cada vez, até o fim da transação de cada um.
--      Agora o sino só chama a geração quando o dia ainda não foi gerado (a própria geração confere de novo, com a
--      trava, como antes). O resultado é o mesmo: se o dia já foi gerado, a geração não fazia nada além da trava.
--      O resto da função é igual ao de 20261120230000.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. O sino sem a trava dos avisos do dia, quando o dia já foi gerado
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
  -- os avisos do dia: só a primeira chamada do dia gera (e pega a trava); as outras não esperam ninguém
  if not exists (select 1 from public.config_notificacoes where id and ultimo_dia_gerado = current_date) then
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
