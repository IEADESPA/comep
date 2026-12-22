-- =====================================================================
-- AS SOBRAS DO PONTA A PONTA (issue #131, 09/12/2026; correções do portão em 10/12/2026) — SÓ NO BANCO DE TESTE
-- Uma rodada de e2e cortada no meio (tempo limite, falha, cancelamento) não chega à limpeza do fim e deixa abertos as
-- igrejas, as pessoas e os associados "E2E …", com as cobranças e os avisos deles. No comep-teste eles se acumularam
-- (em 09/12: 97 associados, 3.415 pessoas e 62 igrejas abertas, desde 11/11) e deixam o banco lento: o gerar_cobrancas
-- passa por cada associado aberto, e a verificação dos PRs caía por tempo.
--
-- interno.arquivar_sobras_e2e(corte) ARQUIVA (só arquivado_em; nada se apaga) o que é claramente do e2e:
--   * o nome com a PALAVRA "E2E", em maiúsculas (como os testes escrevem: "Igreja E2E <marca>", "Troca E2E <marca>");
--   * criado antes do corte (no mínimo 1 hora atrás: a rodada em curso não é tocada; só uma roda por vez);
--   * da pessoa arquivada: o associado, as cobranças ABERTAS e os avisos. A paga e a cancelada ficam como estão;
--   * a pessoa que uma regra do banco não deixa arquivar (o associado desligado ou falecido, o mandato em curso:
--     interno.proteger_associado) é PULADA inteira (ela, o associado, as cobranças e os avisos ficam como estão) e
--     entra na conta "pulados"; as outras seguem.
-- Só age no banco MARCADO como de teste: interno.ambiente.de_teste (migração 20261125190430), que nasce "não", fica
-- fora da API e só o dono do banco muda. Como guarda a mais, a igreja das sementes ('Igreja Fictícia A (teste)') tem
-- de existir. Sem as duas, para sem mexer em nada.
--
-- public.arquivar_sobras_e2e() é o que o e2e chama no começo da rodada (testes/e2e/autenticacao.setup.ts), com o
-- corte de 1 hora: só o login com o e-mail da presidência fictícia do e2e (e2e.presidencia@example.com) E com o perfil
-- de presidência. Qualquer outro recebe o mesmo "Sem permissão."; e a regra de dentro confere a marca do banco.
-- =====================================================================

create function interno.arquivar_sobras_e2e(p_corte timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_e2e constant text := '\mE2E\M'; -- a palavra inteira, maiúscula
  v_pessoa uuid;
  v_cobrancas_dela integer;
  v_avisos_dela integer;
  v_associados_dela integer;
  v_cobrancas integer := 0;
  v_avisos integer := 0;
  v_associados integer := 0;
  v_pessoas integer := 0;
  v_pulados integer := 0;
  v_igrejas integer;
begin
  if not coalesce((select a.de_teste from interno.ambiente a where a.id), false)
     or not exists (select 1 from public.igrejas where nome = 'Igreja Fictícia A (teste)') then
    raise exception 'As sobras do e2e só se arquivam no banco de TESTE (comep-teste).' using errcode = '42501';
  end if;
  if p_corte is null or p_corte > now() - interval '1 hour' then
    raise exception 'O corte das sobras do e2e tem de ser de 1 hora atrás ou antes.' using errcode = '22023';
  end if;

  for v_pessoa in
    select p.id from public.pessoas p
    where p.arquivado_em is null and p.nome ~ c_e2e and p.criado_em < p_corte
    order by p.criado_em, p.id
  loop
    begin
      update public.cobrancas set arquivado_em = now()
      where arquivado_em is null and situacao = 'aberta' and pessoa_id = v_pessoa;
      get diagnostics v_cobrancas_dela = row_count;

      update public.notificacoes set arquivado_em = now()
      where arquivado_em is null and pessoa_id = v_pessoa;
      get diagnostics v_avisos_dela = row_count;

      update public.associados set arquivado_em = now()
      where arquivado_em is null and pessoa_id = v_pessoa;
      get diagnostics v_associados_dela = row_count;

      -- a pessoa sem login pode já ter saído junto com o associado (interno.arquivar_pessoa_sem_login)
      update public.pessoas set arquivado_em = now()
      where arquivado_em is null and id = v_pessoa;

      v_cobrancas := v_cobrancas + v_cobrancas_dela;
      v_avisos := v_avisos + v_avisos_dela;
      v_associados := v_associados + v_associados_dela;
      v_pessoas := v_pessoas + 1;
    exception when sqlstate 'P0001' then
      -- uma regra do banco não deixa: tudo o que é desta pessoa volta como estava
      v_pulados := v_pulados + 1;
    end;
  end loop;

  update public.igrejas set arquivado_em = now()
  where arquivado_em is null and nome ~ c_e2e and criado_em < p_corte;
  get diagnostics v_igrejas = row_count;

  return jsonb_build_object(
    'cobrancas', v_cobrancas, 'avisos', v_avisos, 'associados', v_associados,
    'pessoas', v_pessoas, 'igrejas', v_igrejas, 'pulados', v_pulados
  );
end;
$$;
comment on function interno.arquivar_sobras_e2e(timestamptz) is
  'Arquiva (só arquivado_em) as sobras do e2e criadas antes do corte, pulando quem uma regra do banco não deixa arquivar; só no banco marcado como de teste (interno.ambiente). Issue #131.';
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
  'O e2e chama no começo da rodada: só a presidência fictícia do e2e (o e-mail e o perfil); a regra de dentro só age no banco marcado como de teste. Issue #131.';
revoke all on function public.arquivar_sobras_e2e() from public, anon;
grant execute on function public.arquivar_sobras_e2e() to authenticated;
