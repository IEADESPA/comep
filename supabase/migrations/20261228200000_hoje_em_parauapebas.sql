-- O "hoje" das regras é sempre o dia de Parauapebas (issue #209).
-- O banco já roda no fuso de Parauapebas desde a 20261112210000. Faltava a regra não depender da sessão de quem chama: o prazo, o mandato,
-- a cobrança e o aviso viram à meia-noite daqui, para todos.
--   1. Toda função de public e interno leva o fuso junto dela, como já leva o search_path. O corpo, o dono e as permissões não mudam.
--   2. Fora do corpo delas (dois padrões de argumento, uma política, três visões, cinco padrões de coluna e um gatilho), o dia passa a ser
--      interno.hoje_comep(). O resto de cada um fica igual, letra por letra.
-- Nenhum dado muda. Dali em diante, função nova ou recriada leva `set search_path = ''` e `set timezone to 'America/Belem'`: o
-- `create or replace` sem o fuso o apaga. O teste hoje_em_parauapebas.test.ts confere. A volta (o plano de volta do PR) é uma migração nova.

-- A parte 2 pede as tabelas dela por um instante, e por isso vem no fim. Se alguma estiver ocupada, a migração desiste em 5 s, sem mudar
-- nada, e é só repetir.
set local lock_timeout = '5s';


-- ---------------------------------------------------------------------
-- 1. As funções
-- ---------------------------------------------------------------------
-- Os dois padrões de argumento: o dia de quem chama sem dizer o dia (as de 20261126150000 e 20261119170000)
create or replace function interno.situacao_igreja(p_igreja_id uuid, p_dia date default interno.hoje_comep())
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
begin
  return interno.situacao_igreja_com(p_igreja_id, p_dia, (select c from public.config_igrejas c where c.id));
end;
$$;

create or replace function interno.modelo_da_pessoa(p_pessoa_id uuid, p_dia date default interno.hoje_comep())
returns uuid
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select interno.escolher_modelo(interno.contexto_credencial(p_pessoa_id, p_dia), interno.modelos_ativos(), p_dia);
$$;

-- O fuso em cada uma
do $$
declare
  v_funcao regprocedure;
begin
  for v_funcao in
    select p.oid::regprocedure from pg_catalog.pg_proc p
    where p.pronamespace in ('public'::regnamespace, 'interno'::regnamespace)
      and p.prokind in ('f', 'p') -- o agregado não aceita ajuste
      -- as de extensão são de quem fez a extensão
      and not exists (select 1 from pg_catalog.pg_depend d
                      where d.classid = 'pg_catalog.pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
    order by p.oid
  loop
    execute format('alter routine %s set timezone to %L', v_funcao, 'America/Belem');
  end loop;
end;
$$;


-- ---------------------------------------------------------------------
-- 2. Fora das funções
-- ---------------------------------------------------------------------
-- A política e as visões rodam como quem lê. A função só diz o dia de um instante: não lê tabela nenhuma.
grant execute on function interno.hoje_comep(timestamptz) to authenticated;

-- O mural de dentro (a de 20261114233000)
alter policy "avisos: quem é do COMEP lê os que valem; a secretaria, todos" on public.avisos
  using (
    arquivado_em is null
    and (
      (select interno.tenho_perfil('secretaria'))
      or ((select interno.sou_do_comep()) and (valido_ate is null or valido_ate >= (select interno.hoje_comep())))
    )
  );

-- Os mandatos (a de 20261215120000)
create or replace view public.vw_mandatos
with (security_invoker = true)
as
select
  m.id,
  m.pessoa_id,
  interno.nome_de_mandatario(m.pessoa_id) as nome,
  m.cargo,
  case when m.cargo = 'conselheiro_fiscal' then 'conselho_fiscal' else 'conselho_diretor' end as orgao,
  m.inicio,
  m.fim,
  m.encerrado_em,
  mo.motivo as motivo_encerramento,
  m.encontro_id,
  e.titulo as encontro_titulo,
  ((select interno.hoje_comep()) between m.inicio and coalesce(m.encerrado_em - 1, m.fim) and not interno.saiu_do_comep(m.pessoa_id)) as vigente
from public.mandatos m
left join public.encontros e on e.id = m.encontro_id
left join interno.motivos_do_encerramento() mo on mo.mandato_id = m.id
where m.arquivado_em is null;

-- Os valores em vigor (a de 20261215140000)
create or replace view public.vw_valores_vigentes
with (security_invoker = true)
as
select distinct on (categoria, tipo)
  id, categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata, observacao
from public.valores_contribuicao
where arquivado_em is null
  and vigente_desde <= (select interno.hoje_comep())
  and interno.valor_conta(categoria, tipo, aprovado_em_assembleia, ata)
order by categoria, tipo, vigente_desde desc, criado_em desc;

-- Os ministros a ligar (a de 20261128173000)
create or replace view public.vw_ministros_a_ligar
with (security_invoker = true)
as
select l.pessoa_id, p.nome, a.numero_registro, l.igreja_informada, l.pastor_presidente, l.funcao,
       l.criado_em as desde, interno.prazo_ligar_igreja() as prazo, (select interno.hoje_comep()) > interno.prazo_ligar_igreja() as prazo_vencido
from public.ministros_a_ligar l
join public.pessoas p on p.id = l.pessoa_id
join public.associados a on a.pessoa_id = l.pessoa_id and a.arquivado_em is null
where l.ligado_em is null and l.arquivado_em is null;

-- Os padrões das colunas
alter table public.contas_financeiras alter column saldo_inicial_em set default interno.hoje_comep();
alter table public.comissoes          alter column inicio           set default interno.hoje_comep();
alter table public.comissao_membros   alter column desde            set default interno.hoje_comep();
alter table public.patrimonio_baixas  alter column data             set default interno.hoje_comep();
alter table public.pedidos_titular    alter column responder_ate    set default interno.hoje_comep() + 15;

-- O mandato em vigor (ou futuro) arquiva os códigos de acesso pendentes (o de 20261127113100)
create or replace trigger arquivar_codigos_ao_registrar_mandato
  after insert on public.mandatos
  for each row
  when (new.arquivado_em is null and coalesce(new.encerrado_em - 1, new.fim) >= interno.hoje_comep())
  execute function interno.arquivar_codigos_de_quem_passa_a_dirigir();
