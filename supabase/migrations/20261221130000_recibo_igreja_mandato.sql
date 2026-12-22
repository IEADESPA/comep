-- =====================================================================
-- ONDA 1 — O RECIBO DA IGREJA: O ACESSO ACOMPANHA O MANDATO E O CNPJ DO COMEP FICA NO RECIBO (issue #149)
--
-- Os dois pontos menores do recibo da igreja (#141, 20261209120000) que ficaram para depois da produção:
--   * B1, o acesso "Recibos" acompanha o mandato. Até aqui ele valia até a data escolhida, mesmo que uma ata conferida
--     depois encurtasse o mandato (a eleição parcial). Agora vale até a data escolhida OU até o fim do mandato em que
--     foi dado, o que vier antes (a data efetiva, interno.fim_do_acesso_recibos). O mandato é o da ata conferida em vigor
--     no dia em que o acesso foi dado, sem juntar a ata seguinte (interno.fim_do_mandato_no_dia). Se esse mandato acaba,
--     o acesso acaba de vez: a ata do mandato seguinte, mesmo a que começa no dia seguinte, não o traz de volta (quem
--     preside dá de novo). O teto da data escolhida (interno.fim_do_mandato_da_igreja) passa a ser o fim do mandato de
--     hoje, também sem juntar a ata seguinte, para a data escolhida não passar da efetiva. A data efetiva entra nos
--     cinco lugares que olhavam só a data escolhida: interno.acesso_recibos_vale, interno.minhas_igrejas_dos_recibos (a
--     data que quem tem o acesso vê), interno.quem_ve_os_recibos (a lista e os candidatos), interno.dar_acesso_recibos
--     (o "já tem o acesso" e o limite de 2) e interno.igrejas_em_que_sou_parte (#173).
--     Quando muda quem preside sem mudar o mandato, o acesso dado pelo anterior continua até a data efetiva, e o novo
--     presidente o vê e tira no "Quem vê", como antes.
--   * R3, o CNPJ do COMEP guardado no recibo da igreja, como o da igreja (decisão do presidente de 10/12/2026: o recibo
--     traz o nome e o CNPJ das duas partes). Os recibos da igreja de antes desta migração ficam como estão, sem o CNPJ do
--     COMEP guardado: a folha deles continua mostrando o dos Dados do COMEP. Recibo emitido não muda.
-- Cada função redefinida parte da última definição dela: 20261208150100 (a porta do recibo), 20261209120000 (o recibo da
-- igreja e o acesso) e 20261216130000 (o pagamento do modelo exclusivo, #173).
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. R3: o CNPJ do COMEP no recibo da igreja
-- ---------------------------------------------------------------------
alter table public.recibos add column comep_cnpj text;
comment on column public.recibos.comep_cnpj is
  'O CNPJ do COMEP no dia do recibo da igreja (#149; nunca na página pública). Os recibos da igreja de antes não têm: '
  'a folha deles mostra o dos Dados do COMEP.';

-- A porta: só o sistema grava o recibo; e o recibo da igreja novo leva o CNPJ do COMEP (os de antes, sem ele, só se
-- cancelam, e o cancelamento não passa por aqui)
create or replace function interno.exigir_recibo_pelo_sistema()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('comep.recibo_pelo_sistema', true), '') <> 'sim' then
    raise exception 'O recibo só sai do pagamento confirmado pela tesouraria: ninguém grava recibo direto.'
      using errcode = '42501';
  end if;
  if new.origem = 'modelo_exclusivo' and nullif(trim(new.comep_cnpj), '') is null then
    raise exception 'O recibo da igreja leva o CNPJ das duas partes: falta o do COMEP.' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- A proteção de sempre, com a coluna nova: gravado, não muda; só o sistema cancela, uma vez, com o motivo.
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
         new.igreja_cnpj, new.modelo_id, new.comep_cnpj)
        is distinct from
        (old.ano, old.numero, old.codigo, old.lancamento_id, old.cobranca_id, old.pessoa_id, old.nome, old.numero_registro,
         old.valor, old.tipo, old.competencia, old.exercicio, old.forma, old.pago_em, old.confirmado_em, old.recebido_por,
         old.recebido_por_nome, old.recebido_por_papel, old.criado_por, old.criado_em, old.origem, old.igreja_id,
         old.igreja_cnpj, old.modelo_id, old.comep_cnpj) then
    raise exception 'O recibo não muda: só pode ser cancelado, uma vez, pelo estorno no Caixa.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- Grava o recibo em nome da igreja (o nome e o CNPJ do cadastro, no dia, e o CNPJ do COMEP, no dia), com o número
-- seguinte do ano, e avisa quem preside e quem tem o acesso (R2). Só as funções do pagamento chamam, na mesma transação
-- da entrada no caixa.
create or replace function interno.recibo_da_igreja(p_modelo_id uuid, p_lancamento_id uuid, p_forma text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_modelo     public.credencial_modelos;
  v_lancamento public.lancamentos;
  v_igreja     public.igrejas;
  v_comep_cnpj text;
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
  -- o CNPJ do COMEP do dia fica guardado no recibo (#149), como o da igreja
  v_comep_cnpj := (select nullif(trim(d.cnpj), '') from public.dados_comep d where d.id);
  if v_comep_cnpj is null then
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
  insert into public.recibos (ano, numero, codigo, lancamento_id, origem, igreja_id, igreja_cnpj, comep_cnpj, modelo_id, nome,
                              valor, forma, pago_em, confirmado_em, recebido_por, recebido_por_nome, recebido_por_papel)
  values (v_ano, v_numero, v_codigo, v_lancamento.id, 'modelo_exclusivo', v_igreja.id, v_igreja.cnpj, v_comep_cnpj, v_modelo.id,
          v_igreja.nome, v_lancamento.valor, left(coalesce(nullif(trim(p_forma), ''), 'Não informada'), 40),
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


-- ---------------------------------------------------------------------
-- 2. B1: o acesso "Recibos" vai até a data efetiva
-- ---------------------------------------------------------------------
comment on table public.igreja_acessos_recibos is
  'O acesso "Recibos" que quem preside a igreja dá a até 2 ministros dela (rodada 43, R1): veem só os recibos da igreja. '
  'Vale até a data escolhida ou até o fim do mandato em que foi dado (da ata conferida), o que vier antes (#149); acaba '
  'antes se quem preside tirar, se a pessoa sair da igreja ou deixar de ser associada. Nada se apaga.';

-- O fim do mandato em vigor num dia: o da ata da diretoria conferida (e não arquivada) que cobre o dia, já com o
-- encurtamento da eleição parcial (interno.recalcular_validade_da_ata). Não junta a ata do mandato seguinte, nem a que
-- começa no dia seguinte (interno.cobertura_documento junta, porque mede se a igreja está em dia; aqui é o mandato).
-- Sem ata que cubra o dia, não há data.
create function interno.fim_do_mandato_no_dia(p_igreja_id uuid, p_dia date)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select max(d.valido_ate)
  from public.igreja_documentos d
  where d.igreja_id = p_igreja_id and d.tipo = 'ata_diretoria' and d.situacao = 'conferido' and d.arquivado_em is null
    and d.valido_ate is not null and coalesce(d.valido_de, '-infinity'::date) <= p_dia and d.valido_ate >= p_dia;
$$;
comment on function interno.fim_do_mandato_no_dia(uuid, date) is
  'O fim do mandato da igreja em vigor no dia (a ata da diretoria conferida que o cobre), sem juntar a ata seguinte (#149).';

-- O teto da data do acesso (o "até" de quem preside e o fim que o "Quem vê" mostra): o fim do mandato de hoje, sem juntar
-- a ata seguinte, para a data escolhida nunca passar da data efetiva. Só com a igreja em dia com a ata, como antes.
create or replace function interno.fim_do_mandato_da_igreja(p_igreja_id uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select interno.fim_do_mandato_no_dia(p_igreja_id, current_date)
  where interno.situacao_igreja(p_igreja_id) ->> 'mandato_ate' is not null;
$$;

-- O último dia do acesso (a data efetiva): a data escolhida ou o fim do mandato em que ele foi dado, o que vier antes.
-- O fim do mandato é o da ata da diretoria conferida em vigor no dia em que o acesso foi dado, sem juntar a ata seguinte
-- (interno.fim_do_mandato_no_dia): a ata que encurta o mandato encurta o acesso, e o mandato que acabou não volta com a
-- ata do mandato seguinte, nem com a que começa no dia seguinte. Sem a ata daquele dia, não há data (o acesso não vale).
create function interno.fim_do_acesso_recibos(p_acesso public.igreja_acessos_recibos)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select least(p_acesso.ate, m.fim)
  from (select interno.fim_do_mandato_no_dia(p_acesso.igreja_id, p_acesso.criado_em::date) as fim) m
  where m.fim is not null;
$$;
comment on function interno.fim_do_acesso_recibos(public.igreja_acessos_recibos) is
  'O último dia do acesso "Recibos": a data escolhida ou o fim do mandato em que foi dado, o que vier antes (#149).';

-- O acesso que vale hoje (não tirado, até a data efetiva, a pessoa associada e ainda na igreja)
create or replace function interno.acesso_recibos_vale(p_acesso public.igreja_acessos_recibos)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_acesso.retirado_em is null
     and p_acesso.arquivado_em is null
     and coalesce(interno.fim_do_acesso_recibos(p_acesso) >= current_date, false)
     and interno.associado_ativo(p_acesso.pessoa_id)
     and interno.tem_vinculo_atual(p_acesso.pessoa_id, p_acesso.igreja_id);
$$;

-- As minhas igrejas dos recibos, para o menu e a tela: "preside" ou "recibos" (com a data efetiva e quem deu), com a
-- denominação e a situação da igreja (o alto da tela da tesouraria da igreja)
create or replace function interno.minhas_igrejas_dos_recibos()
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
    select distinct on (e.igreja_id) e.igreja_id, interno.fim_do_acesso_recibos(e) as ate, e.dado_por
    from public.igreja_acessos_recibos e
    where e.pessoa_id = (select interno.minha_pessoa_id()) and interno.acesso_recibos_vale(e)
      and e.igreja_id not in (select p.igreja_id from presido p)
    order by e.igreja_id, interno.fim_do_acesso_recibos(e) desc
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

create or replace function interno.quem_ve_os_recibos(p_igreja_id uuid)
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
        'ate', interno.fim_do_acesso_recibos(e),
        'dado_em', e.criado_em,
        -- parado (saiu da igreja, deixou de ser associado): continua contando no limite até quem preside tirar
        'vale', interno.acesso_recibos_vale(e)
      ) order by e.criado_em)
      from public.igreja_acessos_recibos e
      join public.pessoas p on p.id = e.pessoa_id
      where e.igreja_id = p_igreja_id and e.retirado_em is null and e.arquivado_em is null
        and interno.fim_do_acesso_recibos(e) >= current_date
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
                            and e.arquivado_em is null and interno.fim_do_acesso_recibos(e) >= current_date)
      ) c
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function interno.dar_acesso_recibos(p_igreja_id uuid, p_pessoa_id uuid, p_ate date)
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
               and e.arquivado_em is null and interno.fim_do_acesso_recibos(e) >= current_date) then
    raise exception 'Esta pessoa já tem o acesso.' using errcode = 'P0001';
  end if;
  select count(*) into v_ativos from public.igreja_acessos_recibos e
  where e.igreja_id = p_igreja_id and e.retirado_em is null and e.arquivado_em is null
    and interno.fim_do_acesso_recibos(e) >= current_date;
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

-- A conta de quem é parte no pagamento do modelo exclusivo (#173): o acesso "Recibos" conta até a data efetiva
create or replace function interno.igrejas_em_que_sou_parte()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select v.igreja_id
  from public.vinculos_igreja v
  where v.pessoa_id = (select interno.minha_pessoa_id())
    and ((v.pastor_presidente and v.fim is null and v.arquivado_em is null) or not interno.associado_ativo(v.pessoa_id))
  union
  select e.igreja_id
  from public.igreja_acessos_recibos e
  where e.pessoa_id = (select interno.minha_pessoa_id())
    and e.retirado_em is null and e.arquivado_em is null and interno.fim_do_acesso_recibos(e) >= current_date;
$$;


-- ---------------------------------------------------------------------
-- Permissões (as das funções redefinidas ficam como estavam: o "create or replace" as mantém)
-- ---------------------------------------------------------------------
revoke all on function interno.fim_do_mandato_no_dia(uuid, date) from public, anon, authenticated;
revoke all on function interno.fim_do_acesso_recibos(public.igreja_acessos_recibos) from public, anon, authenticated;
