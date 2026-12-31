-- O aviso de falha da rotina das isenções diz o que conferir (issue #249).
--   1. O código do erro (o SQLSTATE, sem a mensagem, o detalhe nem quem falhou) vai no aviso do administrador técnico, e só no dele. A
--      auditoria, que a presidência lê, guarda sem o texto o aviso que leva o código. O código fica também no registro do servidor.
--   2. Se alguma mensalidade pode ter vencido enquanto a rotina falhava, o aviso diz os meses que a tesouraria confere.
--   3. Com todos falhando, o aviso não diz que os outros foram conferidos.
--   4. O erro ao mandar o aviso não desfaz mais as isenções da noite.
--   5. O aviso abre "Situação dos ministros", onde está quem está em atraso (coordenação, 31/12/2026), e não mais "Cobranças do ano".
-- A rotina é a da 20261223122000; o resto igual, letra por letra. Quem fica isento não muda, e nenhuma cobrança muda aqui. A volta (o plano
-- de volta do PR): a rotina na versão de antes. A máscara da auditoria fica: sem ela, o aviso já mandado iria inteiro para a auditoria ao
-- ser lido.

-- O gatilho novo pede a tabela da auditoria por um instante. Se ela estiver ocupada, a migração desiste em 5 s, sem mudar nada, e é só repetir.
set local lock_timeout = '5s';


-- ---------------------------------------------------------------------
-- 1. A auditoria sem o texto do aviso
-- ---------------------------------------------------------------------
create function interno.mascarar_falha_das_isencoes_na_auditoria()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.dados_antes ? 'texto' then
    new.dados_antes := jsonb_set(new.dados_antes, '{texto}', to_jsonb('(protegido)'::text));
  end if;
  if new.dados_depois ? 'texto' then
    new.dados_depois := jsonb_set(new.dados_depois, '{texto}', to_jsonb('(protegido)'::text));
  end if;
  return new;
end;
$$;
comment on function interno.mascarar_falha_das_isencoes_na_auditoria() is
  'O aviso de falha da rotina das isenções que leva o código do erro vai para a auditoria sem o texto: o código é só do administrador '
  'técnico (#249).';
revoke all on function interno.mascarar_falha_das_isencoes_na_auditoria() from public, anon, authenticated;

create trigger mascarar_falha_das_isencoes_na_auditoria
  before insert on public.auditoria
  for each row
  when (new.tabela = 'notificacoes' and coalesce(new.dados_depois, new.dados_antes) ->> 'chave' like 'isencoes-falhou:%'
        and coalesce(new.dados_depois, new.dados_antes) ->> 'texto' like '%Código do erro: %')
  execute function interno.mascarar_falha_das_isencoes_na_auditoria();


-- ---------------------------------------------------------------------
-- 2. A rotina
-- ---------------------------------------------------------------------
create or replace function interno.isentar_meses_seguintes(p_agora timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hoje     date := interno.hoje_comep(p_agora);
  v_pessoa   uuid;
  v_lista    uuid[];
  v_todos    boolean := false;
  v_n        integer;
  v_isentas  integer := 0;
  v_falharam uuid[] := '{}';
  v_codigos  text[] := '{}'; -- só o SQLSTATE de cada erro: a mensagem e o detalhe podem trazer dado
  v_meses    text;
  v_aviso    text;
begin
  -- a mesma trava da geração, da liberação e do reajuste: um espera o outro terminar
  perform pg_advisory_xact_lock(hashtext('comep: gerar cobranças'));
  if not interno.cobranca_liberada(v_hoje) then
    return 0;
  end if;
  begin
    perform interno.anotar_isencoes(v_hoje);
  exception when others then
    v_codigos := v_codigos || sqlstate::text;
    -- alguém falhou: de novo, um a um, como na rotina que gera. Quem falhar fica sem a anotação nova até a próxima madrugada
    for v_pessoa in
      select a.pessoa_id from public.associados a
      where a.arquivado_em is null and a.situacao = 'ativo' and not a.jubilado order by a.numero_registro
    loop
      begin
        perform interno.anotar_isencoes(v_hoje, v_pessoa);
      exception when others then
        v_falharam := v_falharam || v_pessoa;
        v_codigos := v_codigos || sqlstate::text;
      end;
    end loop;
  end;

  begin
    select array_agg(x.pessoa_id) into v_lista
    from (select i.pessoa_id from interno.mensalidades_a_isentar(v_hoje) i
          union select q.pessoa_id from interno.mensalidades_que_voltam(v_hoje) q) x;
  exception when others then
    v_codigos := v_codigos || sqlstate::text;
    v_todos := true; -- a conta de alguém falhou: a noite passa por todos, um a um, e só ele fica para trás
  end;

  for v_pessoa in
    select a.pessoa_id from public.associados a
    where a.arquivado_em is null and (v_todos or a.pessoa_id = any (v_lista))
    order by a.numero_registro
  loop
    -- cada um na sua subtransação: a falha de um não desfaz nem para os outros
    begin
      -- a trava da troca de plano e, depois, as cobranças (o comprovante novo também prende a sua). A conta é refeita com tudo
      -- preso: o que foi pago ou informado no meio fica de fora
      perform pg_advisory_xact_lock(hashtext('comep: plano ' || v_pessoa::text));
      perform 1 from public.cobrancas c
      where c.pessoa_id = v_pessoa and c.situacao = 'aberta' and c.arquivado_em is null order by c.id for update;

      update public.cobrancas c
      set situacao = 'cancelada', cancelada_como = 'isenta', isenta_por = i.valor_id, observacao = i.motivo
      from interno.mensalidades_a_isentar(v_hoje, v_pessoa) i
      where c.id = i.id;
      get diagnostics v_n = row_count;

      insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
      select q.pessoa_id, q.exercicio, 'mensal', q.competencia, q.vencimento, q.categoria, q.valor
      from interno.mensalidades_que_voltam(v_hoje, v_pessoa) q;
      v_isentas := v_isentas + v_n;
    exception when others then
      v_falharam := array_remove(v_falharam, v_pessoa) || v_pessoa; -- cada um conta uma vez
      v_codigos := v_codigos || sqlstate::text;
    end;
  end loop;

  select array_agg(distinct x order by x) into v_codigos from unnest(v_codigos) x;
  if v_codigos is not null then
    -- no registro do servidor, também o erro que passou na segunda tentativa (0 para trás)
    raise warning 'comep: a rotina das isenções teve erro (SQLSTATE %); % associado(s) para trás',
      array_to_string(v_codigos, ', '), cardinality(v_falharam);
  end if;

  -- a falha: só o número, como na rotina que gera (nenhum nome nem a mensagem do erro, que pode trazer dado)
  if cardinality(v_falharam) > 0 then
    begin
      -- os meses que a rotina não alcança mais: em aberto, de quem falhou hoje, com uma falha também na noite do vencimento, a última
      -- em que podiam sair. Quem falhou não fica guardado, e naquela noite pode ter sido outra pessoa: por isso, "pode ter vencido". O mês
      -- em que a pessoa deixou de pagar é devido; sem a anotação do dia, não se sabe, e ele entra
      select string_agg(to_char(m.competencia, 'MM/YYYY'), ', ' order by m.competencia) into v_meses
      from (select distinct c.competencia
            from public.cobrancas c
            left join interno.isencoes i on i.pessoa_id = c.pessoa_id and i.ate is null
            where c.pessoa_id = any (v_falharam) and c.tipo = 'mensal' and c.situacao = 'aberta' and c.arquivado_em is null
              and c.competencia > coalesce(i.desde, '-infinity')
              and (c.vencimento = v_hoje
                   or c.vencimento < v_hoje and 'isencoes-falhou:' || to_char(c.vencimento, 'YYYY-MM-DD') in (
                        select n.chave from public.notificacoes n where n.chave like 'isencoes-falhou:%'))) m;

      v_aviso := 'A rotina que isenta quem deixou de pagar teve um erro '
        || case when exists (select 1 from public.associados a
                             where a.arquivado_em is null and a.situacao = 'ativo' and not a.jubilado and a.pessoa_id <> all (v_falharam))
                then 'com ' || cardinality(v_falharam) || case when cardinality(v_falharam) = 1 then ' associado' else ' associados' end
                  || ' hoje: pode ter ficado mensalidade sem conferir. As dos outros foram conferidas.'
                else 'hoje com todos os associados que ela confere (' || cardinality(v_falharam) || '): pode ter ficado mensalidade sem conferir.' end
        || coalesce(' Nestes meses, alguma mensalidade pode ter vencido (ou vencer hoje) sem essa conferência: ' || v_meses || '. A tesouraria confere quem já '
          || 'tinha deixado de pagar antes de o mês começar: a rotina não muda o que já venceu.', '')
        || ' Ela tenta de novo na próxima madrugada; o administrador técnico confere o erro.';

      -- primeiro o administrador técnico, com o código. Quem também cuida das cobranças fica só com esse (a chave é a mesma)
      perform interno.notificar(
        interno.pessoas_com_perfil(array['admin_tecnico']::public.perfil_acesso[]), 'recado', 'A rotina das isenções falhou',
        v_aviso || ' Código do erro: ' || array_to_string(v_codigos, ', ') || '.',
        '/financeiro/contribuicoes', 'isencoes-falhou:' || to_char(v_hoje, 'YYYY-MM-DD'));
      perform interno.notificar(
        interno.quem_cuida_das_cobrancas(), 'recado', 'A rotina das isenções falhou', v_aviso,
        '/financeiro/contribuicoes', 'isencoes-falhou:' || to_char(v_hoje, 'YYYY-MM-DD'));
    exception when others then
      -- as isenções da noite ficam: só o aviso se perde, com o código no registro do servidor
      raise warning 'comep: o aviso da falha das isenções não saiu (SQLSTATE %)', sqlstate;
    end;
  end if;
  return v_isentas;
end;
$$;
