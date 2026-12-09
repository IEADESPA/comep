-- =====================================================================
-- AS SOBRAS DO PONTA A PONTA (issue #131, 09/12/2026) — SÓ AGE NO BANCO DE TESTE
-- Uma rodada de e2e cortada no meio (tempo limite, falha, cancelamento) não chega à limpeza do fim e deixa abertos as
-- igrejas, as pessoas e os associados "E2E …", com as cobranças e os avisos deles. No comep-teste eles se acumularam
-- (em 09/12: 97 associados, 3.415 pessoas e 62 igrejas abertas, desde 11/11) e deixam o banco lento: o gerar_cobrancas
-- passa por cada associado aberto, e a verificação dos PRs caía por tempo.
--
-- interno.arquivar_sobras_e2e(corte) ARQUIVA (só arquivado_em; nada se apaga) o que é claramente do e2e:
--   * o nome com a PALAVRA "E2E" (como os testes escrevem: "Igreja E2E <marca>", "Troca E2E <marca>");
--   * criado antes do corte (no mínimo 1 hora atrás: a rodada em curso não é tocada; só uma roda por vez);
--   * da pessoa arquivada: o associado, as cobranças ABERTAS e os avisos. A paga e a cancelada ficam como estão.
-- Só age onde está a marca do banco de teste (a igreja das sementes, 'Igreja Fictícia A (teste)'); fora dele, para.
--
-- public.arquivar_sobras_e2e() é o que o e2e chama no começo da rodada (testes/e2e/autenticacao.setup.ts): só a conta
-- FICTÍCIA da presidência do e2e (e2e.presidencia@example.com, que só existe no comep-teste), com o corte de 1 hora.
-- Qualquer outra pessoa recebe o mesmo "sem permissão", exista ou não o banco de teste.
-- =====================================================================

create function interno.arquivar_sobras_e2e(p_corte timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_e2e constant text := '\mE2E\M'; -- a palavra inteira, maiúscula
  v_pessoas uuid[];
  v_cobrancas integer;
  v_avisos integer;
  v_associados integer;
  v_pessoas_n integer;
  v_igrejas integer;
begin
  if p_corte is null or p_corte > now() - interval '1 hour' then
    raise exception 'O corte das sobras do e2e tem de ser de 1 hora atrás ou antes.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.igrejas where nome = 'Igreja Fictícia A (teste)') then
    raise exception 'As sobras do e2e só se arquivam no banco de TESTE (comep-teste).' using errcode = '42501';
  end if;

  select coalesce(array_agg(id), '{}') into v_pessoas
  from public.pessoas
  where arquivado_em is null and nome ~ c_e2e and criado_em < p_corte;

  update public.cobrancas set arquivado_em = now()
  where arquivado_em is null and situacao = 'aberta' and pessoa_id = any (v_pessoas);
  get diagnostics v_cobrancas = row_count;

  update public.notificacoes set arquivado_em = now()
  where arquivado_em is null and pessoa_id = any (v_pessoas);
  get diagnostics v_avisos = row_count;

  update public.associados set arquivado_em = now()
  where arquivado_em is null and pessoa_id = any (v_pessoas);
  get diagnostics v_associados = row_count;

  update public.pessoas set arquivado_em = now()
  where arquivado_em is null and id = any (v_pessoas);
  get diagnostics v_pessoas_n = row_count;

  update public.igrejas set arquivado_em = now()
  where arquivado_em is null and nome ~ c_e2e and criado_em < p_corte;
  get diagnostics v_igrejas = row_count;

  return jsonb_build_object(
    'cobrancas', v_cobrancas, 'avisos', v_avisos, 'associados', v_associados,
    'pessoas', v_pessoas_n, 'igrejas', v_igrejas
  );
end;
$$;
comment on function interno.arquivar_sobras_e2e(timestamptz) is
  'Arquiva (só arquivado_em) as sobras do e2e criadas antes do corte; só no banco de teste. Issue #131.';
revoke all on function interno.arquivar_sobras_e2e(timestamptz) from public, anon, authenticated;

create function public.arquivar_sobras_e2e()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from auth.users u where u.id = (select auth.uid()) and u.email = 'e2e.presidencia@example.com'
  ) or not (select interno.tenho_perfil('presidencia')) then
    raise exception 'Sem permissão.' using errcode = '42501';
  end if;
  return interno.arquivar_sobras_e2e(now() - interval '1 hour');
end;
$$;
comment on function public.arquivar_sobras_e2e() is
  'O e2e chama no começo da rodada: só a presidência fictícia do e2e, no banco de teste. Issue #131.';
revoke all on function public.arquivar_sobras_e2e() from public, anon;
grant execute on function public.arquivar_sobras_e2e() to authenticated;
