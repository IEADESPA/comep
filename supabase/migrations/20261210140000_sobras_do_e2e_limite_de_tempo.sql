-- =====================================================================
-- AS SOBRAS DO PONTA A PONTA: UM LIMITE DE TEMPO POR CHAMADA (issue #131, 10/12/2026; reconferência, m1)
-- A 20261209140000 já está no comep-teste: a correção vem nesta migração.
-- O e2e chama public.arquivar_sobras_e2e() como quem tem login, e o Supabase dá a esse papel 8 s por comando. A
-- primeira chamada no comep-teste (10/12/2026, 14h14) levou 6,7 s para 103 pessoas; um dia lento ou mais sobras
-- estourariam o limite, a chamada cairia inteira, e o acúmulo voltaria sem ninguém ver (o setup só avisa no log).
--
-- interno.arquivar_sobras_e2e(corte) continua com a mesma regra (a da 20261209140000) e passa a trabalhar no máximo
-- 3 s por chamada: entre uma pessoa e outra, se o tempo passou, para (a pessoa fica inteira: arquivada com tudo ou
-- aberta com tudo). As igrejas seguem num comando só, na mesma chamada, mesmo com o tempo estourado.
--
-- Quem a regra de interno.proteger_associado não deixa arquivar (o associado desligado ou falecido; o mandato em curso)
-- vem na frente da fila e sai sem ser tentado: entra em "pulados" sem gastar o tempo da chamada (senão, uns 46
-- barrados na frente da fila, no ritmo do comep-teste, gastariam os 3 s toda vez, e a limpeza não andaria mais). O
-- critério repete o do gatilho; se um dia o gatilho mudar, o que ele barrar a mais ainda é pulado pelo P0001, só que
-- gastando o tempo da tentativa.
--
-- "faltam": as pessoas que ficaram para a próxima chamada, sem os pulados. Os barrados pelo critério acima já saíram;
-- quem outra regra barre (um P0001 que a fila não conhece) só entra em "pulados" quando a chamada chega nele, e até lá
-- conta em "faltam". O e2e chama a cada rodada, e o roteiro à mão (testes/dados/arquivar-sobras-e2e.sql) roda de novo
-- até "faltam" dar 0. A assinatura não muda: as permissões da 20261209140000 continuam.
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
  v_barrada boolean;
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

  -- a fila: quem interno.proteger_associado barra vem na frente e só é contado
  for v_pessoa, v_barrada in
    select p.id,
           exists (
             select 1 from public.associados a
             where a.pessoa_id = p.id and a.arquivado_em is null
               and (a.situacao <> 'ativo'
                    or exists (select 1 from public.mandatos m
                               where m.pessoa_id = p.id and m.arquivado_em is null
                                 and interno.fim_efetivo(m) >= current_date))
           ) as barrada
    from public.pessoas p
    where p.arquivado_em is null and p.nome ~ c_e2e and p.criado_em < p_corte
    order by barrada desc, p.criado_em, p.id
  loop
    if v_barrada then
      v_pulados := v_pulados + 1;
      continue;
    end if;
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
      -- outra regra do banco não deixa: tudo o que é desta pessoa volta como estava
      v_pulados := v_pulados + 1;
    end;
  end loop;

  -- o que ficou para a próxima chamada (os pulados ficam abertos de propósito: não contam; ver o cabeçalho)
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
  'Arquiva (só arquivado_em) as sobras do e2e criadas antes do corte, pulando quem uma regra do banco não deixa arquivar (os barrados por interno.proteger_associado sem tentar), no máximo 3 s por chamada ("faltam" diz quantas ficaram para a próxima); só no banco marcado como de teste (interno.ambiente). Issue #131.';
