-- Os avisos de quem deixou de pagar e a leitura do que saiu do mural (coordenação, 31/12/2026).
--   1. A rotina das isenções avisa a pessoa, uma vez só, e a tesouraria, uma vez por dia e só no dia em que houve alguém: quantos passaram a
--      isentos e quantos deles têm a anuidade em aberto, sem nomes. Quem fica isento não muda, e nenhuma cobrança muda aqui.
--   2. A secretaria abre, só para ler e copiar, o texto do aviso que a presidência tirou do mural.
-- A rotina é a da 20261228100000, com o fuso junto dela; o resto igual, letra por letra. O erro ao mandar um aviso não desfaz as isenções.
-- Vem depois da 20261229100000 (#109). A volta (o plano de volta do PR): a rotina na versão de antes, e a leitura do mural sai.

-- ---------------------------------------------------------------------
-- 1. A rotina das isenções
-- ---------------------------------------------------------------------
create or replace function interno.isentar_meses_seguintes(p_agora timestamptz default now())
returns integer
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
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
  v_desde    date;        -- o primeiro mês isento agora
  v_nasceu   timestamptz; -- a mais nova das que saíram agora
  v_passaram uuid[] := '{}'; -- quem deixou de pagar, para o aviso à tesouraria
  v_anuais   integer;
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

      with sairam as (
        update public.cobrancas c
        set situacao = 'cancelada', cancelada_como = 'isenta', isenta_por = i.valor_id, observacao = i.motivo
        from interno.mensalidades_a_isentar(v_hoje, v_pessoa) i
        where c.id = i.id
        returning c.competencia, c.criado_em
      )
      select count(*), min(s.competencia), max(s.criado_em) into v_n, v_desde, v_nasceu from sairam s;

      insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
      select q.pessoa_id, q.exercicio, 'mensal', q.competencia, q.vencimento, q.categoria, q.valor
      from interno.mensalidades_que_voltam(v_hoje, v_pessoa) q;
      v_isentas := v_isentas + v_n;
    exception when others then
      v_falharam := array_remove(v_falharam, v_pessoa) || v_pessoa; -- cada um conta uma vez
      v_codigos := v_codigos || sqlstate::text;
      continue;
    end;

    -- a pessoa, um aviso só: a mensalidade que sai depois (o comprovante recusado, o estorno) não repete. Outro, só se ela voltou a
    -- pagar: aí as mensalidades dela nasceram depois do último aviso
    if v_n > 0 and not exists (
      select 1 from public.notificacoes n where n.pessoa_id = v_pessoa and n.chave like 'mensalidades-isentas:%' and n.criado_em >= v_nasceu
    ) then
      v_passaram := v_passaram || v_pessoa;
      begin
        perform interno.notificar(
          array[v_pessoa], 'mensalidade', 'Mensalidades isentas',
          'Suas mensalidades de ' || split_part(interno.mes_por_extenso(v_desde), ' ', 1) || ' em diante foram isentas.',
          '/minhas-mensalidades', 'mensalidades-isentas:' || to_char(v_hoje, 'YYYY-MM-DD'));
      exception when others then
        raise warning 'comep: o aviso da isenção a um associado não saiu (SQLSTATE %)', sqlstate;
      end;
    end if;
  end loop;

  -- a tesouraria, um aviso por dia, só com os números. Além de quem perdeu mensalidade agora, quem deixou de pagar (anotado nesta noite)
  -- e não tinha mensalidade a cancelar: o que paga por ano. Quem nunca teve cobrança no exercício não conta
  begin
    select array_agg(x.pessoa_id), count(*) filter (where exists (
             select 1 from public.cobrancas c
             where c.pessoa_id = x.pessoa_id and c.exercicio = interno.exercicio_de(v_hoje) and c.tipo = 'anual' and c.situacao = 'aberta' and c.arquivado_em is null))
    into v_passaram, v_anuais
    from (select unnest(v_passaram) as pessoa_id
          union
          select i.pessoa_id from interno.isencoes i
          where i.criado_em = now() and i.ate is null and i.pessoa_id <> all (v_falharam)
            and exists (select 1 from public.cobrancas c
                        where c.pessoa_id = i.pessoa_id and c.exercicio = interno.exercicio_de(v_hoje) and c.tipo in ('mensal', 'anual')
                          and c.situacao <> 'cancelada' and c.arquivado_em is null)
            -- a que a assembleia isentou de um mês adiante já foi contada quando as mensalidades saíram
            and not exists (select 1 from public.cobrancas c
                            where c.pessoa_id = i.pessoa_id and c.exercicio = interno.exercicio_de(v_hoje) and c.situacao = 'cancelada'
                              and c.cancelada_como = 'isenta' and c.arquivado_em is null)) x;
    if cardinality(v_passaram) > 0 then
      perform interno.notificar(
        interno.quem_cuida_das_cobrancas(), 'mensalidade', 'Associados que passaram a isentos',
        'Hoje, ' || case when cardinality(v_passaram) = 1 then '1 associado passou a isento.' else cardinality(v_passaram) || ' associados passaram a isentos.' end
          || case when v_anuais = 0 then ''
                  when cardinality(v_passaram) = 1 then ' Ele tem a anuidade em aberto: confira.'
                  when v_anuais = 1 then ' 1 deles tem a anuidade em aberto: confira.'
                  else ' ' || v_anuais || ' deles têm a anuidade em aberto: confira.' end,
        '/financeiro/contribuicoes', 'isentos:' || to_char(v_hoje, 'YYYY-MM-DD'));
    end if;
  exception when others then
    raise warning 'comep: o aviso à tesouraria, de quem passou a isento, não saiu (SQLSTATE %)', sqlstate;
  end;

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


-- ---------------------------------------------------------------------
-- 2. O que a presidência tirou do mural
-- ---------------------------------------------------------------------
-- Quem tem o perfil da secretaria tira como secretaria (sem recado): o que a presidência tirou é o que deixou o recado no sino (#237).
create function interno.avisos_tirados()
returns table (id uuid, titulo text, texto text, tirado_em timestamptz)
language plpgsql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
begin
  if not (select interno.tenho_perfil('secretaria')) then
    raise exception 'Só a secretaria abre os avisos tirados do mural.' using errcode = '42501';
  end if;
  return query
    select a.id, a.titulo, a.texto, a.arquivado_em
    from public.avisos a
    where a.arquivado_em is not null and 'aviso-tirado:' || a.id in (select n.chave from public.notificacoes n where n.chave like 'aviso-tirado:%')
    order by a.arquivado_em desc
    limit 100;
end;
$$;
comment on function interno.avisos_tirados() is
  'Os avisos que a presidência tirou do mural, para a secretaria ler e copiar. O tirado não volta.';

create function public.avisos_tirados()
returns table (id uuid, titulo text, texto text, tirado_em timestamptz)
language sql
stable
set search_path = ''
set timezone to 'America/Belem'
as $$ select * from interno.avisos_tirados(); $$;

revoke all on function interno.avisos_tirados() from public, anon;
revoke all on function public.avisos_tirados() from public, anon;
grant execute on function interno.avisos_tirados() to authenticated;
grant execute on function public.avisos_tirados() to authenticated;
