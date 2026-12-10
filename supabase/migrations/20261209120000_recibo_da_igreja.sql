-- =====================================================================
-- ONDA 1 — O RECIBO PARA A IGREJA (issue #141; rodada 43, telas 10.14 e 10.15, aprovadas pelo presidente em 09/12/2026)
--
-- A decisão do presidente de 08/12/2026 (pergunta 1 do PR #140): a igreja presta contas internamente e precisa lançar a
-- saída nos relatórios dela. Então o pagamento que a IGREJA faz ao COMEP e a tesouraria confirma (hoje, o modelo
-- exclusivo da credencial) ganha um recibo EM NOME DA IGREJA, como um "cupom" entre duas entidades (não é nota fiscal):
--   * o mesmo recibo do ministro (20261208150100), na MESMA numeração do ano (0001/2027), com o mesmo código do QR, a
--     mesma porta (só o sistema grava) e a mesma proteção (não muda; só o estorno cancela; nada se apaga). Muda o
--     titular: o nome e o CNPJ da igreja, guardados no dia (a foto), e a origem (o modelo exclusivo);
--   * sai ao "Receber o pagamento" (Financeiro › Caixa › Modelos exclusivos) ou ao ligar uma entrada que já estava no
--     Caixa (Credenciais › Modelos). Ligar de novo um modelo já pago passa a ser recusado, como o "Receber": nunca dois
--     recibos do mesmo pagamento;
--   * "Desfazer o pagamento" é o estorno: cancela o recibo, com o motivo de quem desfez; o estorno direto no Caixa também;
--   * R1: quem preside a igreja dá o acesso "Recibos" a um ministro da igreja (associado, com vínculo nela), até uma
--     data que vai no máximo ao fim do mandato (a ata da diretoria conferida), no máximo 2 pessoas; tira quando quiser.
--     Quem tem o acesso vê só os recibos da igreja. Fica na auditoria, como o acesso do secretário (20261126170000);
--   * R2: o aviso no sino (saiu o recibo; foi cancelado) vai para quem preside a igreja e para quem tem o acesso;
--   * R3: a mensalidade paga pela igreja continua com o recibo em nome do ministro (nada muda aqui);
--   * R4: a página pública "Conferir recibo" do recibo de igreja mostra o nome da igreja (nunca o CNPJ); a do ministro
--     continua sem o nome.
-- Quem lê o recibo da igreja: quem preside a igreja, quem tem o acesso, a tesouraria e a presidência do COMEP.
-- Decisões do presidente de 10/12/2026 (o portão do revisor):
--   * o recibo traz o nome e o CNPJ das DUAS partes e o valor pago (o endereço da igreja não entra). Sem o CNPJ da igreja
--     ou do COMEP, o recibo não sai: o "Receber" e o ligar recusam e dizem onde preencher;
--   * ligar uma entrada de valor diferente do modelo é recusado, como no "Receber" (o recibo é sempre o valor do modelo);
--   * a igreja suspensa: quem preside continua vendo os recibos e quem vê, e tira o acesso; dar o acesso a outra pessoa
--     espera a igreja voltar a ser regular. Quem tem o acesso continua vendo.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. O recibo pode ser da igreja
-- ---------------------------------------------------------------------
alter table public.recibos
  add column origem      text not null default 'contribuicao' check (origem in ('contribuicao', 'modelo_exclusivo')),
  add column igreja_id   uuid references public.igrejas (id),
  add column igreja_cnpj text,
  add column modelo_id   uuid references public.credencial_modelos (id);
alter table public.recibos
  alter column cobranca_id drop not null,
  alter column pessoa_id   drop not null,
  alter column tipo        drop not null,
  alter column competencia drop not null,
  alter column exercicio   drop not null;
alter table public.recibos add constraint recibos_titular check (
  (origem = 'contribuicao'
   and cobranca_id is not null and pessoa_id is not null and tipo is not null and competencia is not null and exercicio is not null
   and igreja_id is null and igreja_cnpj is null and modelo_id is null)
  or
  (origem = 'modelo_exclusivo'
   and igreja_id is not null and igreja_cnpj is not null and modelo_id is not null
   and cobranca_id is null and pessoa_id is null and numero_registro is null and tipo is null and competencia is null and exercicio is null)
);
comment on table public.recibos is
  'O recibo de cada pagamento confirmado ao COMEP: do ministro (tela 10.11) ou da igreja (10.14). Nº por ano (0001/2027), '
  'uma ordem só para os dois, sem buraco e sem repetir. Só o sistema grava; não muda (só o cancelamento pelo estorno); nunca se apaga.';
comment on column public.recibos.origem is 'O que foi pago: a contribuição do ministro ou o modelo exclusivo da credencial (pago pela igreja).';
comment on column public.recibos.nome is 'O nome do titular no dia do recibo, o ministro ou a igreja (a foto: não muda se o cadastro mudar).';
comment on column public.recibos.igreja_cnpj is 'O CNPJ da igreja no dia do recibo (só no recibo da igreja; nunca na página pública).';
create index recibos_igreja on public.recibos (igreja_id, ano desc, numero desc);
create index recibos_modelo on public.recibos (modelo_id);

-- A proteção de sempre, com as colunas novas: gravado, não muda; só o sistema cancela, uma vez, com o motivo.
create or replace function interno.proteger_recibo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('comep.recibo_pelo_sistema', true), '') <> 'sim' then
    raise exception 'O recibo não muda. Para corrigir, cancele o pagamento pelo estorno no Caixa e registre o certo.'
      using errcode = 'P0001';
  end if;
  if old.situacao <> 'valido' or new.situacao <> 'cancelado'
     or (new.ano, new.numero, new.codigo, new.lancamento_id, new.cobranca_id, new.pessoa_id, new.nome, new.numero_registro,
         new.valor, new.tipo, new.competencia, new.exercicio, new.forma, new.pago_em, new.confirmado_em, new.recebido_por,
         new.recebido_por_nome, new.recebido_por_papel, new.criado_por, new.criado_em, new.origem, new.igreja_id,
         new.igreja_cnpj, new.modelo_id)
        is distinct from
        (old.ano, old.numero, old.codigo, old.lancamento_id, old.cobranca_id, old.pessoa_id, old.nome, old.numero_registro,
         old.valor, old.tipo, old.competencia, old.exercicio, old.forma, old.pago_em, old.confirmado_em, old.recebido_por,
         old.recebido_por_nome, old.recebido_por_papel, old.criado_por, old.criado_em, old.origem, old.igreja_id,
         old.igreja_cnpj, old.modelo_id) then
    raise exception 'O recibo não muda: só pode ser cancelado, uma vez, pelo estorno no Caixa.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;


-- ---------------------------------------------------------------------
-- 2. O acesso "Recibos" (R1): quem preside dá a um ministro da igreja
-- ---------------------------------------------------------------------
create table public.igreja_acessos_recibos (
  id            uuid primary key default gen_random_uuid(),
  igreja_id     uuid not null references public.igrejas (id),
  pessoa_id     uuid not null references public.pessoas (id),
  ate           date not null,
  dado_por      uuid not null references public.pessoas (id),
  retirado_em   timestamptz,
  retirado_por  uuid references public.pessoas (id),
  arquivado_em  timestamptz,
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint igreja_acessos_recibos_retirada check ((retirado_em is null) = (retirado_por is null))
);
comment on table public.igreja_acessos_recibos is
  'O acesso "Recibos" que quem preside a igreja dá a até 2 ministros dela (rodada 43, R1): veem só os recibos da igreja. '
  'Vale até a data escolhida (no máximo o fim do mandato, da ata conferida); acaba antes se quem preside tirar, se a '
  'pessoa sair da igreja ou deixar de ser associada. Nada se apaga.';
create index igreja_acessos_recibos_igreja on public.igreja_acessos_recibos (igreja_id);
create index igreja_acessos_recibos_pessoa on public.igreja_acessos_recibos (pessoa_id);
create index igreja_acessos_recibos_dado_por on public.igreja_acessos_recibos (dado_por);
create index igreja_acessos_recibos_retirado_por on public.igreja_acessos_recibos (retirado_por);
select interno.aplicar_padroes('public.igreja_acessos_recibos');
alter table public.igreja_acessos_recibos enable row level security;
-- sem leitura direta: tudo pelas funções

-- O acesso que vale hoje (não tirado, dentro da data, a pessoa associada e ainda na igreja)
create function interno.acesso_recibos_vale(p_acesso public.igreja_acessos_recibos)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_acesso.retirado_em is null
     and p_acesso.arquivado_em is null
     and p_acesso.ate >= current_date
     and interno.associado_ativo(p_acesso.pessoa_id)
     and interno.tem_vinculo_atual(p_acesso.pessoa_id, p_acesso.igreja_id);
$$;

-- Quem preside a igreja hoje (o vínculo de pastor presidente, associado ativo)
create function interno.quem_preside_a_igreja(p_igreja_id uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select v.pessoa_id
  from public.vinculos_igreja v
  join public.associados a on a.pessoa_id = v.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
  where v.igreja_id = p_igreja_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null;
$$;

-- As igrejas cujos recibos eu vejo: a que presido e a em que tenho o acesso (a regra de leitura e o aviso usam esta)
create function interno.igrejas_dos_meus_recibos()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select v.igreja_id
  from public.vinculos_igreja v
  join public.associados a on a.pessoa_id = v.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
  where v.pessoa_id = (select interno.minha_pessoa_id()) and v.pastor_presidente and v.fim is null and v.arquivado_em is null
  union
  select e.igreja_id
  from public.igreja_acessos_recibos e
  where e.pessoa_id = (select interno.minha_pessoa_id()) and interno.acesso_recibos_vale(e);
$$;

-- Quem recebe o aviso do recibo da igreja (R2): quem preside e quem tem o acesso
create function interno.quem_recebe_os_avisos_dos_recibos(p_igreja_id uuid)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct x.pessoa_id), '{}')
  from (
    select q as pessoa_id from interno.quem_preside_a_igreja(p_igreja_id) q
    union
    select e.pessoa_id from public.igreja_acessos_recibos e where e.igreja_id = p_igreja_id and interno.acesso_recibos_vale(e)
  ) x;
$$;

-- As minhas igrejas dos recibos, para o menu e a tela: "preside" ou "recibos" (com a data e quem deu), com a
-- denominação e a situação da igreja (o alto da tela da tesouraria da igreja)
create function interno.minhas_igrejas_dos_recibos()
returns table (igreja_id uuid, nome text, cnpj text, bairro text, denominacao text, situacao text, papel text, ate date, dado_por_nome text)
language sql
stable
security definer
set search_path = ''
as $$
  with presido as (
    select v.igreja_id
    from public.vinculos_igreja v
    join public.associados a on a.pessoa_id = v.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
    where v.pessoa_id = (select interno.minha_pessoa_id()) and v.pastor_presidente and v.fim is null and v.arquivado_em is null
  ),
  acessos as (
    select distinct on (e.igreja_id) e.igreja_id, e.ate, e.dado_por
    from public.igreja_acessos_recibos e
    where e.pessoa_id = (select interno.minha_pessoa_id()) and interno.acesso_recibos_vale(e)
      and e.igreja_id not in (select p.igreja_id from presido p)
    order by e.igreja_id, e.ate desc
  )
  select g.id, g.nome, g.cnpj, coalesce((select b.nome from public.bairros b where b.id = g.bairro_id), g.bairro),
         (select d.nome from public.denominacoes d where d.id = g.denominacao_id),
         interno.situacao_igreja(g.id)->>'situacao',
         x.papel, x.ate, (select p.nome from public.pessoas p where p.id = x.dado_por)
  from (
    select p.igreja_id, 'preside'::text as papel, null::date as ate, null::uuid as dado_por from presido p
    union all
    select a.igreja_id, 'recibos'::text, a.ate, a.dado_por from acessos a
  ) x
  join public.igrejas g on g.id = x.igreja_id
  order by x.papel, g.nome;
$$;

-- Eu presido a igreja hoje (regular ou suspensa: os recibos são documentos da igreja, e ver e tirar o acesso continuam
-- valendo com ela suspensa; dar o acesso confere também a igreja regular, em dar_acesso_recibos)
create function interno.presido_a_igreja(p_igreja_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from interno.quem_preside_a_igreja(p_igreja_id) q where q = (select interno.minha_pessoa_id()));
$$;

-- O fim do mandato: até quando vale a ata da diretoria conferida (o teto do acesso)
create function interno.fim_do_mandato_da_igreja(p_igreja_id uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select (interno.situacao_igreja(p_igreja_id) ->> 'mandato_ate')::date;
$$;

create function interno.quem_ve_os_recibos(p_igreja_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
begin
  if p_igreja_id is null or not interno.presido_a_igreja(p_igreja_id) then
    raise exception 'Só quem preside a igreja vê e dá o acesso aos recibos dela.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'maximo', 2,
    'ate_maximo', interno.fim_do_mandato_da_igreja(p_igreja_id),
    'acessos', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', e.id,
        'pessoa_id', e.pessoa_id,
        'nome', p.nome,
        'numero_registro', (select a.numero_registro from public.associados a where a.pessoa_id = e.pessoa_id
                             order by a.arquivado_em nulls first limit 1),
        'ate', e.ate,
        'dado_em', e.criado_em,
        -- parado (saiu da igreja, deixou de ser associado): continua contando no limite até quem preside tirar
        'vale', interno.acesso_recibos_vale(e)
      ) order by e.criado_em)
      from public.igreja_acessos_recibos e
      join public.pessoas p on p.id = e.pessoa_id
      where e.igreja_id = p_igreja_id and e.retirado_em is null and e.arquivado_em is null and e.ate >= current_date
    ), '[]'::jsonb),
    -- os ministros da igreja (associados, com o vínculo), menos quem preside e quem já tem o acesso
    'candidatos', coalesce((
      select jsonb_agg(jsonb_build_object('pessoa_id', c.pessoa_id, 'nome', c.nome, 'numero_registro', c.numero_registro)
                       order by c.nome)
      from (
        select distinct p.id as pessoa_id, p.nome, a.numero_registro
        from public.vinculos_igreja v
        join public.pessoas p on p.id = v.pessoa_id and p.arquivado_em is null
        join public.associados a on a.pessoa_id = v.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
        where v.igreja_id = p_igreja_id and v.fim is null and v.arquivado_em is null
          and v.pessoa_id is distinct from v_eu
          and not exists (select 1 from public.igreja_acessos_recibos e
                          where e.igreja_id = p_igreja_id and e.pessoa_id = v.pessoa_id and e.retirado_em is null
                            and e.arquivado_em is null and e.ate >= current_date)
      ) c
    ), '[]'::jsonb)
  );
end;
$$;

create function interno.dar_acesso_recibos(p_igreja_id uuid, p_pessoa_id uuid, p_ate date)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu     uuid := (select interno.minha_pessoa_id());
  v_teto   date;
  v_ate    date;
  v_ativos integer;
  v_id     uuid;
begin
  if p_igreja_id is null or not interno.presido_a_igreja(p_igreja_id) then
    raise exception 'Só quem preside a igreja vê e dá o acesso aos recibos dela.' using errcode = '42501';
  end if;
  if p_igreja_id not in (select x from interno.igrejas_que_presido() x) then
    raise exception 'Com a igreja suspensa, quem preside vê os recibos e tira o acesso; dar o acesso a outra pessoa espera a igreja voltar a ser regular.'
      using errcode = 'P0001';
  end if;
  -- um pedido por vez na mesma igreja (o limite de 2 não se fura com dois cliques)
  perform 1 from public.igrejas where id = p_igreja_id for update;
  if p_pessoa_id = v_eu then
    raise exception 'Quem preside já vê os recibos: o acesso é para outra pessoa da igreja.' using errcode = 'P0001';
  end if;
  if p_pessoa_id is null or not interno.associado_ativo(p_pessoa_id) or not interno.tem_vinculo_atual(p_pessoa_id, p_igreja_id) then
    raise exception 'Escolha um ministro desta igreja, associado ao COMEP.' using errcode = 'P0001';
  end if;
  v_teto := interno.fim_do_mandato_da_igreja(p_igreja_id);
  if v_teto is null then
    raise exception 'O acesso vai até o fim do mandato, que vem da ata da diretoria conferida pelo COMEP: mande a ata antes.'
      using errcode = 'P0001';
  end if;
  v_ate := coalesce(p_ate, v_teto);
  if v_ate < current_date then
    raise exception 'A data do fim do acesso já passou.' using errcode = 'P0001';
  end if;
  if v_ate > v_teto then
    raise exception 'O acesso vai no máximo até o fim do mandato (%).', to_char(v_teto, 'DD/MM/YYYY') using errcode = 'P0001';
  end if;
  if exists (select 1 from public.igreja_acessos_recibos e
             where e.igreja_id = p_igreja_id and e.pessoa_id = p_pessoa_id and e.retirado_em is null
               and e.arquivado_em is null and e.ate >= current_date) then
    raise exception 'Esta pessoa já tem o acesso.' using errcode = 'P0001';
  end if;
  select count(*) into v_ativos from public.igreja_acessos_recibos e
  where e.igreja_id = p_igreja_id and e.retirado_em is null and e.arquivado_em is null and e.ate >= current_date;
  if v_ativos >= 2 then
    raise exception 'A igreja dá o acesso aos recibos a no máximo 2 pessoas. Tire o acesso de uma antes de dar a outra.'
      using errcode = 'P0001';
  end if;

  insert into public.igreja_acessos_recibos (igreja_id, pessoa_id, ate, dado_por)
  values (p_igreja_id, p_pessoa_id, v_ate, v_eu)
  returning id into v_id;
  perform interno.notificar(
    array[p_pessoa_id], 'recado', 'Você recebeu o acesso aos recibos da igreja',
    interno.quem_mudou(v_eu, p_igreja_id, 'preside') || ' deu a você o acesso aos recibos da igreja, até '
      || to_char(v_ate, 'DD/MM/YYYY') || '.',
    '/minha-igreja/recibos', 'acesso-recibos:' || v_id);
  return v_id;
end;
$$;

create function interno.retirar_acesso_recibos(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu     uuid := (select interno.minha_pessoa_id());
  v_acesso public.igreja_acessos_recibos;
begin
  select * into v_acesso from public.igreja_acessos_recibos where id = p_id and arquivado_em is null for update;
  if v_acesso.id is null or not interno.presido_a_igreja(v_acesso.igreja_id) then
    raise exception 'Só quem preside a igreja vê e dá o acesso aos recibos dela.' using errcode = '42501';
  end if;
  if v_acesso.retirado_em is not null then
    raise exception 'Este acesso já foi tirado.' using errcode = 'P0001';
  end if;
  update public.igreja_acessos_recibos set retirado_em = now(), retirado_por = v_eu where id = p_id;
  perform interno.notificar(
    array[v_acesso.pessoa_id], 'recado', 'O seu acesso aos recibos da igreja terminou',
    interno.quem_mudou(v_eu, v_acesso.igreja_id, 'preside') || ' tirou o seu acesso aos recibos da igreja.',
    null, 'acesso-recibos-fim:' || p_id);
end;
$$;


-- ---------------------------------------------------------------------
-- 3. O recibo da igreja nasce com o pagamento do modelo exclusivo
-- ---------------------------------------------------------------------
-- Grava o recibo em nome da igreja (o nome e o CNPJ do cadastro, no dia), com o número seguinte do ano, e avisa quem
-- preside e quem tem o acesso (R2). Só as funções do pagamento chamam, na mesma transação da entrada no caixa.
create function interno.recibo_da_igreja(p_modelo_id uuid, p_lancamento_id uuid, p_forma text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_modelo     public.credencial_modelos;
  v_lancamento public.lancamentos;
  v_igreja     public.igrejas;
  v_eu         uuid := (select interno.minha_pessoa_id());
  v_agora      timestamptz := now();
  v_ano        integer;
  v_numero     integer;
  v_codigo     text;
  v_id         uuid;
  v_num         text;
begin
  select * into v_modelo from public.credencial_modelos where id = p_modelo_id and tipo = 'exclusivo';
  select * into v_lancamento from public.lancamentos where id = p_lancamento_id;
  select * into v_igreja from public.igrejas where id = v_modelo.exclusivo_igreja_id;
  if v_modelo.id is null or v_igreja.id is null or v_lancamento.id is null or v_lancamento.situacao <> 'efetivado'
     or v_lancamento.tipo <> 'entrada' then
    raise exception 'O recibo da igreja só sai do pagamento do modelo exclusivo, com a entrada no caixa.' using errcode = 'P0001';
  end if;
  -- o recibo traz o CNPJ das duas partes (decisão do presidente, 10/12/2026): sem um deles, o pagamento não se registra
  -- (a entrada no caixa e o modelo pago voltam com a recusa, na mesma transação)
  if nullif(trim(v_igreja.cnpj), '') is null then
    raise exception 'O cadastro da igreja (%) está sem o CNPJ, e o recibo sai em nome dela, com o CNPJ. A secretaria do COMEP preenche o CNPJ na ficha da igreja, em Igrejas; depois, registre o pagamento.',
      v_igreja.nome using errcode = 'P0001';
  end if;
  if (select nullif(trim(d.cnpj), '') from public.dados_comep d where d.id) is null then
    raise exception 'O CNPJ do COMEP não está preenchido, e o recibo da igreja leva o CNPJ das duas partes. Preencha em Configurações › Dados do COMEP; depois, registre o pagamento.'
      using errcode = 'P0001';
  end if;
  -- o ano do recibo é o do dia da confirmação, em Belém (como o do ministro)
  v_ano := extract(year from (v_agora at time zone 'America/Belem'))::integer;
  v_numero := interno.proximo_numero_recibo(v_ano);
  loop
    v_codigo := interno.novo_codigo_recibo();
    exit when not exists (select 1 from public.recibos where codigo = v_codigo);
  end loop;

  perform set_config('comep.recibo_pelo_sistema', 'sim', true);
  insert into public.recibos (ano, numero, codigo, lancamento_id, origem, igreja_id, igreja_cnpj, modelo_id, nome, valor, forma,
                              pago_em, confirmado_em, recebido_por, recebido_por_nome, recebido_por_papel)
  values (v_ano, v_numero, v_codigo, v_lancamento.id, 'modelo_exclusivo', v_igreja.id, v_igreja.cnpj, v_modelo.id, v_igreja.nome,
          v_lancamento.valor, left(coalesce(nullif(trim(p_forma), ''), 'Não informada'), 40),
          coalesce(v_modelo.exclusivo_pago_em, v_lancamento.data), v_agora, v_eu,
          (select r.nome from public.pessoas r where r.id = v_eu), interno.papel_de_quem_recebe(v_eu))
  returning id into v_id;
  perform set_config('comep.recibo_pelo_sistema', '', true);

  v_num := lpad(v_numero::text, 4, '0') || '/' || v_ano;
  perform interno.notificar(
    interno.quem_recebe_os_avisos_dos_recibos(v_igreja.id), 'mensalidade',
    'Recibo nº ' || v_num || ' da igreja',
    'Saiu o recibo nº ' || v_num || ' da igreja: modelo exclusivo da credencial, ' || interno.em_reais(v_lancamento.valor) || '.',
    '/minha-igreja/recibos/' || v_id, 'recibo:' || v_id, false, v_agora);
  return v_id;
end;
$$;
comment on function interno.recibo_da_igreja(uuid, uuid, text) is
  'O recibo em nome da igreja do pagamento do modelo exclusivo (rodada 43). Só as funções do pagamento chamam.';

-- Receber o pagamento: o de sempre (20261121090000), e agora o recibo da igreja na mesma transação
create or replace function interno.receber_pagamento_exclusivo(p_id uuid, p_data date, p_forma text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_modelo public.credencial_modelos;
  v_config public.config_financeiro;
  v_conta uuid;
  v_igreja text;
  v_lancamento uuid;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia')) then
    raise exception 'Só a tesouraria ou a presidência registram o pagamento do modelo exclusivo.' using errcode = '42501';
  end if;
  select * into v_modelo from public.credencial_modelos where id = p_id and tipo = 'exclusivo' and arquivado_em is null for update;
  if not found then
    raise exception 'Modelo exclusivo não encontrado.' using errcode = 'P0001';
  end if;
  if v_modelo.exclusivo_pago_em is not null then
    raise exception 'Este modelo já está pago. Para corrigir, desfaça o pagamento (a entrada do caixa é cancelada) e registre de novo.'
      using errcode = 'P0001';
  end if;
  if p_data is null or p_data > current_date then
    raise exception 'Informe a data do pagamento (não pode ser futura).' using errcode = 'P0001';
  end if;
  if coalesce(trim(p_forma), '') = '' then
    raise exception 'Informe a forma de pagamento (PIX, dinheiro…).' using errcode = 'P0001';
  end if;
  select * into v_config from public.config_financeiro where id;
  v_conta := case when trim(p_forma) ilike 'dinheiro%' then v_config.conta_dinheiro_id else v_config.conta_banco_id end;
  if v_conta is null or not exists (select 1 from public.contas_financeiras c where c.arquivado_em is null and c.id = v_conta) then
    raise exception 'A conta do caixa para esta forma de pagamento não está definida (Financeiro → Caixa).' using errcode = 'P0001';
  end if;
  select nome into v_igreja from public.igrejas where id = v_modelo.exclusivo_igreja_id;
  v_lancamento := interno.registrar_lancamento(
    v_conta, 'entrada', (select id from public.categorias_financeiras where sistema = 'modelos_exclusivos'),
    p_data, v_modelo.exclusivo_valor,
    'Modelo exclusivo da credencial — ' || coalesce(v_igreja, v_modelo.nome) || ' (' || trim(p_forma) || ')',
    'efetivado');
  update public.credencial_modelos set exclusivo_pago_em = p_data, exclusivo_lancamento_id = v_lancamento where id = p_id;
  -- o recibo em nome da igreja (rodada 43)
  perform interno.recibo_da_igreja(p_id, v_lancamento, trim(p_forma));
  return v_lancamento;
end;
$$;

-- Ligar uma entrada que já está no caixa: o de sempre (20261121090000), recusando o modelo já pago e a entrada de valor
-- diferente do modelo (decisão do presidente, 10/12/2026: o recibo é sempre o valor do modelo, como no "Receber"), e o
-- recibo da igreja. A forma não fica no lançamento: vem da conta (o caixa é dinheiro; o banco, depósito ou PIX).
create or replace function interno.registrar_pagamento_exclusivo(p_id uuid, p_pago_em date, p_lancamento_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_modelo public.credencial_modelos;
  v_valor  numeric;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia')) then
    raise exception 'Só a tesouraria ou a presidência registram o pagamento do modelo exclusivo.' using errcode = '42501';
  end if;
  if p_pago_em is null or p_lancamento_id is null then
    raise exception 'O pagamento do modelo exclusivo tem sempre a entrada no caixa: registre o recebimento ou ligue a entrada já lançada. Para desfazer, use "Desfazer o pagamento".'
      using errcode = 'P0001';
  end if;
  if p_pago_em > current_date then
    raise exception 'O pagamento não pode ter data no futuro.' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.lancamentos l where l.id = p_lancamento_id and l.tipo = 'entrada' and l.situacao = 'efetivado' and l.arquivado_em is null
      and l.cobranca_id is null and l.transferencia_id is null and l.evento_id is null
  ) then
    raise exception 'Escolha uma entrada do caixa (o pagamento da igreja).' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.credencial_modelos where exclusivo_lancamento_id = p_lancamento_id and id <> p_id)
     or exists (select 1 from public.patrimonio_itens where lancamento_id = p_lancamento_id) then
    raise exception 'Esta entrada já está ligada a outra origem.' using errcode = 'P0001';
  end if;
  select * into v_modelo from public.credencial_modelos where id = p_id and tipo = 'exclusivo' and arquivado_em is null for update;
  if not found then
    raise exception 'Modelo exclusivo não encontrado.' using errcode = 'P0001';
  end if;
  if v_modelo.exclusivo_pago_em is not null then
    raise exception 'Este modelo já está pago. Para corrigir, desfaça o pagamento (a entrada do caixa é cancelada) e registre de novo.'
      using errcode = 'P0001';
  end if;
  select l.valor into v_valor from public.lancamentos l where l.id = p_lancamento_id;
  if v_valor is distinct from v_modelo.exclusivo_valor then
    raise exception 'A entrada é de %, e o modelo exclusivo custa %: só se liga a entrada do valor do modelo, que é o valor do recibo da igreja.',
      interno.em_reais(v_valor), interno.em_reais(v_modelo.exclusivo_valor) using errcode = 'P0001';
  end if;
  update public.credencial_modelos
  set exclusivo_pago_em = p_pago_em, exclusivo_lancamento_id = p_lancamento_id
  where id = p_id;
  -- o recibo em nome da igreja (rodada 43)
  perform interno.recibo_da_igreja(
    p_id, p_lancamento_id,
    (select case c.tipo when 'caixa' then 'Dinheiro' else 'Depósito ou PIX' end
       from public.lancamentos l join public.contas_financeiras c on c.id = l.conta_id
      where l.id = p_lancamento_id));
end;
$$;


-- ---------------------------------------------------------------------
-- 4. O estorno cancela o recibo, o do ministro e o da igreja
-- ---------------------------------------------------------------------
-- O do ministro, como antes (20261208150100). O da igreja guarda o motivo de quem desfez (sem o texto que o caixa
-- põe na frente, "Pagamento do modelo exclusivo desfeito: ") e avisa quem preside e quem tem o acesso (R2).
create or replace function interno.recibo_cancelado_pelo_estorno()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu     uuid := (select interno.minha_pessoa_id());
  v_recibo public.recibos;
  v_num     text;
begin
  perform set_config('comep.recibo_pelo_sistema', 'sim', true);
  update public.recibos r
     set situacao = 'cancelado',
         motivo_cancelamento = left(coalesce(nullif(trim(
           case when r.origem = 'modelo_exclusivo'
                then regexp_replace(coalesce(new.motivo, ''), '^Pagamento do modelo exclusivo desfeito: ', '')
                else new.motivo
           end), ''), 'Estorno no Caixa'), 500),
         cancelado_em = now(), cancelado_por = v_eu,
         cancelado_por_nome = (select p.nome from public.pessoas p where p.id = v_eu)
   where r.lancamento_id = new.id and r.situacao = 'valido'
  returning r.* into v_recibo;
  perform set_config('comep.recibo_pelo_sistema', '', true);

  if v_recibo.origem = 'modelo_exclusivo' then
    v_num := lpad(v_recibo.numero::text, 4, '0') || '/' || v_recibo.ano;
    perform interno.notificar(
      interno.quem_recebe_os_avisos_dos_recibos(v_recibo.igreja_id), 'mensalidade',
      'Recibo nº ' || v_num || ' cancelado',
      'O recibo nº ' || v_num || ' foi cancelado pela tesouraria do COMEP: '
        || rtrim(v_recibo.motivo_cancelamento, '.') || '.',
      '/minha-igreja/recibos/' || v_recibo.id, 'recibo-cancelado:' || v_recibo.id, false, now());
  end if;
  return null;
end;
$$;
-- vale para todo lançamento cancelado (antes, só o da contribuição)
drop trigger recibo_cancelado_pelo_estorno on public.lancamentos;
create trigger recibo_cancelado_pelo_estorno
  after update of situacao on public.lancamentos
  for each row when (new.situacao = 'cancelado' and old.situacao is distinct from 'cancelado')
  execute function interno.recibo_cancelado_pelo_estorno();


-- ---------------------------------------------------------------------
-- 5. Quem lê: o próprio ministro, quem preside a igreja e quem tem o acesso, a tesouraria e a presidência
-- ---------------------------------------------------------------------
drop policy recibos_quem_le on public.recibos;
create policy recibos_quem_le on public.recibos
  for select to authenticated
  using (
    pessoa_id = (select interno.minha_pessoa_id())
    or (select interno.tenho_perfil('tesouraria', 'presidencia'))
    or igreja_id in (select x from interno.igrejas_dos_meus_recibos() x)
  );


-- ---------------------------------------------------------------------
-- 6. A página pública "Conferir recibo" (R4): no recibo de igreja, também o nome dela (nunca o CNPJ)
-- ---------------------------------------------------------------------
drop function public.conferir_recibo(text);
drop function interno.conferir_recibo(text);

create function interno.conferir_recibo(p_codigo text)
returns table (numero integer, ano integer, data date, valor numeric, situacao text, em_nome_de text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_limpo text := upper(regexp_replace(left(coalesce(p_codigo, ''), 40), '[^0-9A-Za-z]', '', 'g'));
begin
  if v_limpo !~ '^[2-9A-HJ-NP-Z]{6}$' then
    return;
  end if;
  return query
    select r.numero, r.ano, (r.confirmado_em at time zone 'America/Belem')::date, r.valor, r.situacao,
           -- a igreja não é pessoa: o nome dela aparece; o do ministro, nunca (LGPD, pergunta 6 da rodada 39)
           case when r.origem = 'modelo_exclusivo' then r.nome end
      from public.recibos r
     where r.codigo = substr(v_limpo, 1, 3) || '-' || substr(v_limpo, 4, 3);
end;
$$;

create function public.conferir_recibo(p_codigo text)
returns table (numero integer, ano integer, data date, valor numeric, situacao text, em_nome_de text)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from interno.conferir_recibo(p_codigo);
$$;


-- ---------------------------------------------------------------------
-- 7. As portas da API (só quem está logado; as regras estão nas funções de dentro)
-- ---------------------------------------------------------------------
create function public.quem_ve_os_recibos(p_igreja_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$ select interno.quem_ve_os_recibos(p_igreja_id); $$;
create function public.dar_acesso_recibos(p_igreja_id uuid, p_pessoa_id uuid, p_ate date)
returns uuid language sql security invoker set search_path = '' as $$ select interno.dar_acesso_recibos(p_igreja_id, p_pessoa_id, p_ate); $$;
create function public.retirar_acesso_recibos(p_id uuid)
returns void language sql security invoker set search_path = '' as $$ select interno.retirar_acesso_recibos(p_id); $$;
create function public.minhas_igrejas_dos_recibos()
returns table (igreja_id uuid, nome text, cnpj text, bairro text, denominacao text, situacao text, papel text, ate date, dado_por_nome text)
language sql stable security invoker set search_path = '' as $$ select * from interno.minhas_igrejas_dos_recibos(); $$;


-- ---------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------
revoke all on public.igreja_acessos_recibos from public, anon, authenticated;

revoke all on function interno.acesso_recibos_vale(public.igreja_acessos_recibos) from public;
revoke all on function interno.quem_preside_a_igreja(uuid) from public;
revoke all on function interno.presido_a_igreja(uuid) from public;
revoke all on function interno.igrejas_dos_meus_recibos() from public;
revoke all on function interno.quem_recebe_os_avisos_dos_recibos(uuid) from public;
revoke all on function interno.minhas_igrejas_dos_recibos() from public;
revoke all on function interno.fim_do_mandato_da_igreja(uuid) from public;
revoke all on function interno.quem_ve_os_recibos(uuid) from public;
revoke all on function interno.dar_acesso_recibos(uuid, uuid, date) from public;
revoke all on function interno.retirar_acesso_recibos(uuid) from public;
revoke all on function interno.recibo_da_igreja(uuid, uuid, text) from public;
revoke all on function interno.conferir_recibo(text) from public;
-- a regra de leitura (RLS) roda como quem está logado
grant execute on function interno.igrejas_dos_meus_recibos() to authenticated;
grant execute on function interno.minhas_igrejas_dos_recibos() to authenticated;
grant execute on function interno.quem_ve_os_recibos(uuid) to authenticated;
grant execute on function interno.dar_acesso_recibos(uuid, uuid, date) to authenticated;
grant execute on function interno.retirar_acesso_recibos(uuid) to authenticated;
grant execute on function interno.conferir_recibo(text) to anon, authenticated;

revoke all on function public.quem_ve_os_recibos(uuid) from public, anon;
revoke all on function public.dar_acesso_recibos(uuid, uuid, date) from public, anon;
revoke all on function public.retirar_acesso_recibos(uuid) from public, anon;
revoke all on function public.minhas_igrejas_dos_recibos() from public, anon;
revoke all on function public.conferir_recibo(text) from public;
grant execute on function public.quem_ve_os_recibos(uuid) to authenticated;
grant execute on function public.dar_acesso_recibos(uuid, uuid, date) to authenticated;
grant execute on function public.retirar_acesso_recibos(uuid) to authenticated;
grant execute on function public.minhas_igrejas_dos_recibos() to authenticated;
grant execute on function public.conferir_recibo(text) to anon, authenticated;
