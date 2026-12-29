-- Corrigir só a data do R$ 0,00 não traz como dívida o mês que continua isento (issue #246). A mensalidade que o reajuste para
-- R$ 0,00 cancelou volta quando esse valor é arquivado, porque ele foi engano (#172). Mas, se outro R$ 0,00 ficou no lugar dele e
-- ainda cobre o mês (a data ou a ata corrigida), o mês foi isento de verdade: quem tinha passado a pagar depois recebia esses
-- meses de volta, já vencidos. Agora volta só o mês que deixou de ser isento, como na rotina diária das isenções.
-- A última versão é a da 20261216150000; o resto igual, letra por letra. Nenhuma cobrança muda aqui. A volta: a versão de antes.

create or replace function interno.ja_tinha_o_mes(p_pessoa_id uuid, p_mes date, p_no_anual boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.cobrancas c
    where c.pessoa_id = p_pessoa_id and c.exercicio = interno.exercicio_de(p_mes) and c.arquivado_em is null
      and c.situacao = 'cancelada'
      and case c.tipo when 'mensal' then c.competencia = p_mes
                      when 'anual' then p_mes = any (interno.meses_do_anual(c))
                      else false end
      and case c.cancelada_como
            when 'jubilado' then true
            when 'plano' then c.tipo = 'anual' or not p_no_anual
            when 'isenta' then exists (
              select 1
              from public.cobrancas_reajustadas h
              join public.reajustes_cobrancas r on r.id = h.reajuste_id
              where h.cobranca_id = c.id and h.valor_depois = 0
                and not exists (
                  select 1 from public.valores_contribuicao v
                  where v.categoria = c.categoria and v.tipo = c.tipo and v.vigente_desde = r.vigente_desde
                    and v.valor = 0 and v.arquivado_em is null
                )
            )
            -- só a data ou a ata foi corrigida: o mês continua isento
            and interno.valor_vigente(c.categoria, c.tipo, p_mes) is distinct from 0
            else false end
  );
$$;
comment on function interno.ja_tinha_o_mes(uuid, date, boolean) is
  'A pessoa já tinha este mês (a mensalidade dele ou um anual que o cobria), cancelado pela troca de plano, pela jubilação ou '
  'pelo reajuste para um R$ 0,00 que depois foi arquivado, se o mês não é mais isento? Ele não nasce: volta, mesmo já vencido. '
  'No plano anual, sem contar a mensalidade que a troca tirou.';
