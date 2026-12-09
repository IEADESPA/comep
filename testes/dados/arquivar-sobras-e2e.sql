-- =====================================================================
-- AS SOBRAS DO PONTA A PONTA — SÓ PARA O BANCO DE TESTE (comep-teste)
-- Issue #131 (09/12/2026). Uma rodada de e2e cortada no meio (tempo limite, falha, cancelamento) não chega à
-- limpeza do fim e deixa abertos as igrejas, as pessoas e os associados "E2E …", com as cobranças e os avisos deles.
-- Eles se acumulam e deixam o banco de teste lento (o gerar_cobrancas passa por cada associado aberto).
--
-- Este roteiro ARQUIVA (só arquivado_em; nada se apaga) o que é claramente do e2e:
--   * o nome com a PALAVRA "E2E" (como os testes escrevem: "Igreja E2E <marca>", "Troca E2E <marca>");
--   * criado há mais de 3 horas (uma rodada inteira leva uns 30 minutos: a que está em curso não é tocada);
--   * da pessoa arquivada: o associado, as cobranças ABERTAS e os avisos. A cobrança paga fica (é histórico do caixa).
-- As contas fixas do e2e ("Ministro de Teste", "Presidente de Igreja de Teste"...) e as sementes não têm a palavra.
-- Rodar de novo não muda nada. Conferido em testes/banco/sobras_e2e.test.ts.
--
-- Rodar SÓ com a trava do comep-teste (C:\MCP\travas\comep-teste), pela pasta ligada ao TESTE:
--   npx supabase db query --remote=<ref do comep-teste> -f testes/dados/arquivar-sobras-e2e.sql
-- =====================================================================
do $$
declare
  c_corte constant timestamptz := now() - interval '3 hours';
  c_e2e constant text := '\mE2E\M'; -- a palavra inteira, maiúscula
  v_pessoas uuid[];
  v_n integer;
begin
  if not exists (select 1 from public.igrejas where nome = 'Igreja Fictícia A (teste)') then
    raise exception 'Este roteiro só roda no banco de TESTE (comep-teste).';
  end if;

  select coalesce(array_agg(id), '{}') into v_pessoas
  from public.pessoas
  where arquivado_em is null and nome ~ c_e2e and criado_em < c_corte;

  update public.cobrancas set arquivado_em = now()
  where arquivado_em is null and situacao = 'aberta' and pessoa_id = any (v_pessoas);
  get diagnostics v_n = row_count;
  raise notice 'Cobranças abertas arquivadas: %', v_n;

  update public.notificacoes set arquivado_em = now()
  where arquivado_em is null and pessoa_id = any (v_pessoas);
  get diagnostics v_n = row_count;
  raise notice 'Avisos arquivados: %', v_n;

  update public.associados set arquivado_em = now()
  where arquivado_em is null and pessoa_id = any (v_pessoas);
  get diagnostics v_n = row_count;
  raise notice 'Associados arquivados: %', v_n;

  update public.pessoas set arquivado_em = now()
  where arquivado_em is null and id = any (v_pessoas);
  get diagnostics v_n = row_count;
  raise notice 'Pessoas arquivadas: %', v_n;

  update public.igrejas set arquivado_em = now()
  where arquivado_em is null and nome ~ c_e2e and criado_em < c_corte;
  get diagnostics v_n = row_count;
  raise notice 'Igrejas arquivadas: %', v_n;
end;
$$;
