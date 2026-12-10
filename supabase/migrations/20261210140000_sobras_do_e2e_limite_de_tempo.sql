-- =====================================================================
-- AS SOBRAS DO PONTA A PONTA: UM LIMITE DE TEMPO POR CHAMADA (issue #131, 10/12/2026; reconferência, m1)
-- A 20261209140000 já está no comep-teste: a correção vem nesta migração.
-- O e2e chama public.arquivar_sobras_e2e() como quem tem login, e o Supabase dá a esse papel 8 s por comando. A
-- primeira chamada no comep-teste (10/12/2026, 14h14) levou 6,7 s para 103 pessoas; um dia lento ou mais sobras
-- estourariam o limite, a chamada cairia inteira, e o acúmulo voltaria sem ninguém ver (o setup só avisa no log).
--
-- interno.arquivar_sobras_e2e(corte) continua com a mesma regra (a da 20261209140000) e passa a trabalhar no máximo
-- 3 s por chamada: entre uma pessoa e outra, se o tempo passou, para; as pessoas que ficaram para a próxima chamada
-- entram na conta "faltam" (sem os pulados, que uma regra do banco não deixa arquivar). As igrejas seguem num
-- comando só. O e2e chama a cada rodada, e o roteiro à mão (testes/dados/arquivar-sobras-e2e.sql) roda de novo até
-- "faltam" dar 0. A assinatura não muda: as permissões da 20261209140000 continuam.
-- =====================================================================

create or replace function interno.arquivar_sobras_e2e(p_corte timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_e2e constant text := '\mE2E\M'; -- a palavra inteira, maiúscula
  c_limite constant interval := interval '3 seconds'; -- o tempo de trabalho por chamada (o e2e tem 8 s)
  v_inicio constant timestamptz := clock_timestamp();
  v_pessoa uuid;
  v_cobrancas_dela integer;
  v_avisos_dela integer;
  v_associados_dela integer;
  v_cobrancas integer := 0;
  v_avisos integer := 0;
  v_associados integer := 0;
  v_pessoas integer := 0;
  v_pulados integer := 0;
  v_faltam integer;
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
    exit when clock_timestamp() - v_inicio >= c_limite;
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

  -- o que ficou para a próxima chamada (os pulados ficam abertos de propósito: não contam)
  select count(*) - v_pulados into v_faltam
  from public.pessoas
  where arquivado_em is null and nome ~ c_e2e and criado_em < p_corte;

  update public.igrejas set arquivado_em = now()
  where arquivado_em is null and nome ~ c_e2e and criado_em < p_corte;
  get diagnostics v_igrejas = row_count;

  return jsonb_build_object(
    'cobrancas', v_cobrancas, 'avisos', v_avisos, 'associados', v_associados,
    'pessoas', v_pessoas, 'igrejas', v_igrejas, 'pulados', v_pulados, 'faltam', v_faltam
  );
end;
$$;
comment on function interno.arquivar_sobras_e2e(timestamptz) is
  'Arquiva (só arquivado_em) as sobras do e2e criadas antes do corte, pulando quem uma regra do banco não deixa arquivar, no máximo 3 s por chamada ("faltam" diz quantas ficaram para a próxima); só no banco marcado como de teste (interno.ambiente). Issue #131.';
