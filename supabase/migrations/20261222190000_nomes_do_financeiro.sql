-- =====================================================================
-- OS NOMES DO FINANCEIRO E DO CONSELHO FISCAL: SÓ OS PEDIDOS (issue #222)
--
-- Para mostrar dois ou três nomes, o Financeiro montava a lista de todas as pessoas que aparecem nele, e o Conselho Fiscal
-- lia o cadastro inteiro para achar os membros. Agora cada leitura parte de quem interessa. Quem vê o quê é o MESMO.
--
--   1. public.nomes_no_financeiro(ids): dos ids pedidos, o nome de quem a visão public.vw_pessoas_financeiro mostra a quem
--      chama (S6-04, LGPD: 20261126130300). O id de quem não aparece no financeiro e o que não existe dão a mesma resposta:
--      não vêm. Quem não tem perfil recebe a lista vazia, como na visão, e não um erro: o ministro abre telas que a chamam.
--   2. public.vw_lancamentos é a de 20261126130300: só muda de onde vêm os nomes de quem lançou e de quem autorizou.
--   3. interno.membros_conselho_fiscal é a de 20261120100000, a partir dos perfis e dos mandatos.
--
-- A visão public.vw_pessoas_financeiro e a função interno.pessoas_no_financeiro ficam como estão: o site de antes usa. A regra de
-- quem aparece no financeiro está nela e no item 1: a tabela nova do financeiro entra nas duas (o teste compara as duas, com uma
-- pessoa para cada coluna). O teste: testes/banco/nomes_do_financeiro.test.ts.
-- =====================================================================

-- Os dois índices que faltavam para as perguntas abaixo: quem lançou no caixa, e quem tem plano (o índice único dos planos só tem
-- os não arquivados, e a regra conta todos). A criação segura as gravações dessas duas tabelas por um instante; a leitura não espera.
create index lancamentos_criado_por on public.lancamentos (criado_por);
create index planos_contribuicao_pessoa on public.planos_contribuicao (pessoa_id);


-- ---------------------------------------------------------------------
-- 1. Os nomes dos ids pedidos
-- ---------------------------------------------------------------------
-- Cada pergunta tem o seu índice, e enable_seqscan = off faz o Postgres usá-lo. Sem isso, como poucas pessoas conferem e lançam
-- quase tudo, ele supõe que vai achar logo e lê a tabela inteira para cada id que não está nela. A tabela nova que entrar aqui
-- precisa do índice: sem ele, a leitura é inteira assim mesmo, e o custo estimado vai a 10 bilhões, o que liga o JIT à toa.
create function interno.nomes_no_financeiro(p_ids uuid[])
returns table (id uuid, nome text)
language sql
stable
security definer
set search_path = ''
set enable_seqscan = off
as $$
  select p.id, p.nome
  from public.pessoas p
  where p.id = any (p_ids)
    and (
      (select auth.uid()) is null
      or (select interno.tenho_perfil('secretaria', 'tesouraria', 'presidencia', 'conselho_fiscal'))
    )
    and (
      exists (select 1 from public.cobrancas x where x.pessoa_id = p.id)
      or exists (select 1 from public.cobrancas x where x.confirmado_por = p.id)
      or exists (select 1 from public.informes_pagamento x where x.pessoa_id = p.id)
      or exists (select 1 from public.informes_pagamento x where x.analisado_por = p.id)
      or exists (select 1 from public.planos_contribuicao x where x.pessoa_id = p.id)
      or exists (select 1 from public.lancamentos x where x.autorizado_por = p.id)
      or exists (select 1 from public.lancamentos x where x.criado_por = p.usuario_id)
      or exists (select 1 from public.balancos x where p.id in (x.fechado_por, x.analisado_por, x.parecer_por, x.assembleia_registrada_por))
      or exists (select 1 from public.balanco_eventos x where x.pessoa_id = p.id)
      or exists (select 1 from public.orcamentos x where p.id in (x.enviado_por, x.aprovacao_registrada_por))
      or exists (select 1 from public.conselho_meses x where x.decidido_por = p.id)
      or exists (select 1 from public.conselho_assinaturas x where x.pessoa_id = p.id)
      or exists (select 1 from public.esclarecimentos x where p.id in (x.perguntado_por, x.respondido_por))
    );
$$;
comment on function interno.nomes_no_financeiro(uuid[]) is
  'Dos ids pedidos, o nome de quem aparece no financeiro: a mesma regra de interno.pessoas_no_financeiro (S6-04), sem montar a lista de todos.';

create function public.nomes_no_financeiro(p_ids uuid[])
returns table (id uuid, nome text)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from interno.nomes_no_financeiro(p_ids);
$$;
comment on function public.nomes_no_financeiro(uuid[]) is
  'Os nomes que as telas do Financeiro e do Conselho Fiscal mostram, só dos ids pedidos e só de quem vw_pessoas_financeiro mostra a quem chama.';


-- ---------------------------------------------------------------------
-- 2. O caixa: só quem lançou e quem autorizou
-- ---------------------------------------------------------------------
create function interno.pessoas_do_caixa()
returns table (id uuid, usuario_id uuid, nome text)
language sql
stable
security definer
set search_path = ''
as $$
  with quem as (
    select p.id, p.usuario_id, p.nome
    from public.pessoas p
    where p.id in (select l.autorizado_por from public.lancamentos l where l.autorizado_por is not null)
    union
    select p.id, p.usuario_id, p.nome
    from public.pessoas p
    where p.usuario_id in (select l.criado_por from public.lancamentos l)
  )
  select q.id, q.usuario_id, q.nome
  from quem q
  where (select auth.uid()) is null
     or (select interno.tenho_perfil('secretaria', 'tesouraria', 'presidencia', 'conselho_fiscal'));
$$;
comment on function interno.pessoas_do_caixa() is
  'Quem lançou ou autorizou no caixa, para vw_lancamentos: os nomes que interno.pessoas_no_financeiro (S6-04) daria a quem chama.';

create or replace view public.vw_lancamentos
with (security_invoker = true)
as
select
  l.id,
  l.conta_id,
  l.tipo,
  l.data,
  l.valor,
  l.descricao,
  l.comprovante_caminho,
  l.cobranca_id,
  l.transferencia_id,
  l.evento_id,
  l.situacao,
  l.motivo,
  l.autorizado_em,
  l.criado_em,
  c.nome as conta_nome,
  c.tipo as conta_tipo,
  c.saldo_inicial_em as conta_desde,
  cat.id as categoria_id,
  cat.nome as categoria_nome,
  cat.sistema as categoria_sistema,
  pa.id as autorizado_por_id,
  pa.nome as autorizado_por_nome,
  pl.id as lancado_por_id,
  pl.nome as lancado_por_nome,
  (l.situacao = 'efetivado' and l.data >= c.saldo_inicial_em) as no_saldo,
  o.origem ->> 'tipo' as origem,
  o.origem ->> 'texto' as origem_texto,
  o.origem ->> 'link' as origem_link
from public.lancamentos l
join public.contas_financeiras c on c.id = l.conta_id
join public.categorias_financeiras cat on cat.id = l.categoria_id
left join interno.pessoas_do_caixa() pa on pa.id = l.autorizado_por
left join interno.pessoas_do_caixa() pl on pl.usuario_id = l.criado_por
cross join lateral (select interno.origem_do_lancamento(l.id) as origem) o
where l.arquivado_em is null;


-- ---------------------------------------------------------------------
-- 3. Os membros do Conselho Fiscal, a partir dos perfis e dos mandatos
-- ---------------------------------------------------------------------
create or replace function interno.membros_conselho_fiscal()
returns table (pessoa_id uuid, nome text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select interno.tenho_perfil('conselho_fiscal', 'tesouraria', 'presidencia')) then
    raise exception 'Sem permissão para ver os membros do Conselho Fiscal.' using errcode = '42501';
  end if;
  return query
  select p.id, p.nome
  from public.pessoas p
  where p.arquivado_em is null and p.id in (
    select pa.pessoa_id
    from public.perfis_acesso pa
    where pa.perfil = 'conselho_fiscal' and pa.arquivado_em is null and not interno.saiu_do_comep(pa.pessoa_id)
    union
    select m.pessoa_id
    from public.mandatos m
    join public.associados a on a.pessoa_id = m.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
    where m.cargo = 'conselheiro_fiscal' and m.arquivado_em is null
      and current_date between m.inicio and interno.fim_efetivo(m)
  )
  order by p.nome, p.id;
end;
$$;


-- ---------------------------------------------------------------------
-- Permissões: as funções novas, só para quem tem login (a visão e a do Conselho guardam as que tinham)
-- ---------------------------------------------------------------------
revoke all on function interno.nomes_no_financeiro(uuid[]) from public;
revoke all on function interno.pessoas_do_caixa() from public;
revoke all on function public.nomes_no_financeiro(uuid[]) from public, anon;
grant execute on function interno.nomes_no_financeiro(uuid[]) to authenticated;
grant execute on function interno.pessoas_do_caixa() to authenticated;
grant execute on function public.nomes_no_financeiro(uuid[]) to authenticated;
