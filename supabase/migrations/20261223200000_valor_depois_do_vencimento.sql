-- O valor lançado depois do vencimento não cobra o mês de quem já estava isento (issue #247). Corrigida a data ou a ata de um
-- R$ 0,00 (o de antes é arquivado e o certo, lançado), um valor maior que zero que só chegava depois trazia de volta, já vencido,
-- o mês que o R$ 0,00 certo cobria. A regra é a de sempre (PROJETO.md): o valor lançado depois não cobra o mês que já venceu.
--   * o mês segue isento enquanto houver um R$ 0,00 em vigor para ele que nenhum valor maior que zero, lançado antes do vencimento
--     do mês, tenha substituído;
--   * vale nos dois caminhos em que o mês isento volta: o da rotina diária (interno.mensalidades_que_voltam) e o do reajuste
--     (interno.ja_tinha_o_mes, também na anuidade);
--   * o R$ 0,00 que era engano continua com a volta de sempre: arquivado, sem outro R$ 0,00 no lugar, os meses dele voltam.
-- As duas funções são as da 20261223122000 e da 20261223122100, com a condição a mais; o resto igual, letra por letra. Nenhuma cobrança
-- muda aqui, e antes da liberação nada é gerado. A volta (o plano de volta do PR): as duas na versão de antes, e a nova sai.

create function interno.segue_isento(p_categoria public.categoria_contribuicao, p_tipo public.tipo_valor, p_mes date, p_vencimento date)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.valores_contribuicao z
    where z.categoria = p_categoria and z.tipo = p_tipo and z.vigente_desde <= p_mes and z.valor = 0 and z.arquivado_em is null
      and interno.valor_conta(z.categoria, z.tipo, z.aprovado_em_assembleia, z.ata)
      and not exists (
        select 1 from public.valores_contribuicao v
        where v.categoria = z.categoria and v.tipo = z.tipo and v.vigente_desde <= p_mes and v.valor > 0
          and (v.vigente_desde, v.criado_em) > (z.vigente_desde, z.criado_em)
          and interno.valor_conta(v.categoria, v.tipo, v.aprovado_em_assembleia, v.ata)
          -- lançado, e com a assembleia, antes do dia do vencimento: a geração da madrugada dele já o via
          and interno.hoje_comep(greatest(v.criado_em, v.assembleia_informada_em)) < p_vencimento
          -- o valor trocado só depois do vencimento (pela ata, por exemplo) valia no dia: o R$ 0,00 que já existia não cobria o mês
          and (v.arquivado_em is null
               or (interno.hoje_comep(z.criado_em) < p_vencimento and interno.hoje_comep(v.arquivado_em) >= p_vencimento))
      )
  );
$$;
comment on function interno.segue_isento(public.categoria_contribuicao, public.tipo_valor, date, date) is
  'O mês, já vencido, segue isento? Sim, se um R$ 0,00 em vigor o cobre e o valor maior que zero só foi lançado (ou aprovado) do '
  'vencimento dele em diante: o valor lançado depois não cobra o mês que já venceu.';
revoke all on function interno.segue_isento(public.categoria_contribuicao, public.tipo_valor, date, date) from public, anon, authenticated;

create or replace function interno.mensalidades_que_voltam(p_hoje date, p_pessoa_id uuid default null)
returns table (pessoa_id uuid, exercicio integer, competencia date, vencimento date, categoria public.categoria_contribuicao, valor numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select u.pessoa_id, u.exercicio, u.competencia, u.vencimento, z.categoria, m.valor
  from (
    -- a última isenção de cada mês é a que vale
    select distinct on (c.pessoa_id, c.competencia) c.pessoa_id, c.exercicio, c.competencia, c.vencimento, c.isenta_por
    from public.cobrancas c
    where c.exercicio = interno.exercicio_de(p_hoje) and c.isenta_por is not null and c.situacao = 'cancelada' and c.arquivado_em is null
      and c.vencimento < p_hoje and (p_pessoa_id is null or c.pessoa_id = p_pessoa_id)
    order by c.pessoa_id, c.competencia, c.atualizado_em desc
  ) u
  join public.associados a on a.pessoa_id = u.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo' and not a.jubilado
  join public.vw_associados v on v.id = a.id
  join public.valores_contribuicao z on z.id = u.isenta_por and z.arquivado_em is not null
  -- o mês continua isento por outro R$ 0,00? Então não volta
  cross join lateral (
    select interno.valor_vigente(z.categoria, z.tipo, u.competencia) as do_plano,
           interno.valor_vigente(z.categoria, 'mensal', u.competencia) as valor
  ) m
  where m.do_plano <> 0 and m.valor <> 0
    -- nem o valor lançado depois do vencimento cobra o mês que já estava isento (#247)
    and not interno.segue_isento(z.categoria, z.tipo, u.competencia, u.vencimento)
    and not interno.segue_isento(z.categoria, 'mensal', u.competencia, u.vencimento)
    -- quem passou ao anual só recupera o mês quando volta ao mensal, como na geração (PROJETO.md)
    and (interno.valor_do_plano(u.pessoa_id, v.categoria_contribuicao, u.competencia)).tipo is distinct from 'anual'
    and not exists (
      select 1 from public.cobrancas x
      where x.pessoa_id = u.pessoa_id and x.exercicio = u.exercicio and x.arquivado_em is null
        and (x.situacao <> 'cancelada' or x.cancelada_como = 'manual')
        and case x.tipo when 'mensal' then x.competencia = u.competencia
                        when 'anual' then u.competencia = any (interno.meses_do_anual(x))
                        else false end
    );
$$;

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
            -- e o valor lançado depois do vencimento não cobra o mês que já estava isento (#247). O mês do anual vence como a mensalidade
            and not interno.segue_isento(c.categoria, c.tipo, p_mes,
                                         case c.tipo when 'mensal' then c.vencimento else interno.vencimento_da_mensalidade(p_mes, null) end)
            else false end
  );
$$;
