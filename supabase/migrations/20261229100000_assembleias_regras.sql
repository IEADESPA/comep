-- As regras das votações e da presença, antes de abrir o módulo Assembleias (issue #109; a revisão de 29/12/2026).
--   2. Encerrar a votação não trava quando quem já votou deixa de estar entre os presentes em dia.
-- O módulo continua em "Em breve". Cada função parte da versão que vale hoje e já leva o fuso de Parauapebas (a regra da #209).
-- Nenhum voto muda. A volta (o plano de volta do PR) é uma migração nova.

-- Pede as tabelas por um instante. Se alguma estiver ocupada, a migração desiste em 5 s, sem mudar nada, e é só repetir.
set local lock_timeout = '5s';


-- ---------------------------------------------------------------------
-- 2. Encerrar não trava, e nenhum voto se perde
-- ---------------------------------------------------------------------
-- O voto foi conferido na hora em que foi dado. Quem votou conta entre os aptos daquela votação, mesmo que depois a presença seja
-- desfeita, o pagamento informado seja recusado ou a pessoa seja desligada.
create or replace function interno.aptos_da_votacao(p_votacao_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select count(*)::integer
  from (
    select a.pessoa_id from public.associados a
    where a.arquivado_em is null and a.situacao = 'ativo' and interno.pode_votar(p_votacao_id, a.pessoa_id)
    union
    select vv.pessoa_id from public.votacao_votantes vv
    where vv.votacao_id = p_votacao_id and vv.arquivado_em is null
  ) x;
$$;

-- Registra a decisão do item. Com a votação pelo sistema (p_votacao_id), os votantes são os aptos dela; na contagem à mão, os
-- presentes em dia de agora.
create function interno.registrar_votacao_do_item(
  p_pauta_id uuid,
  p_a_favor integer,
  p_contra integer,
  p_abstencoes integer,
  p_desligamento_pessoa_id uuid,
  p_desligamento_inciso text,
  p_observacao text,
  p_votacao_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_item public.encontro_pauta;
  v_encontro public.encontros;
  v_anterior public.deliberacoes;
  v_votantes integer;
  v_aprovada boolean;
  v_id uuid;
  v_associado public.associados;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência registram a votação.' using errcode = '42501';
  end if;
  select * into v_item from public.encontro_pauta where id = p_pauta_id and arquivado_em is null;
  if not found or not v_item.deliberativo then
    raise exception 'Este item da pauta não vai a votação.' using errcode = 'P0001';
  end if;
  select * into v_encontro from public.encontros where id = v_item.encontro_id and arquivado_em is null for update;
  if v_encontro.instalada_em is null then
    raise exception 'Instale a assembleia (quórum) antes de registrar as votações.' using errcode = 'P0001';
  end if;
  if v_encontro.situacao = 'cancelado' or interno.ata_em_assinatura(v_encontro.id) then
    raise exception 'A ata já começou a ser assinada: as votações não mudam mais.' using errcode = 'P0001';
  end if;
  if p_a_favor is null or p_contra is null or p_abstencoes is null or least(p_a_favor, p_contra, p_abstencoes) < 0 then
    raise exception 'Informe os votos (a favor, contra e abstenções).' using errcode = 'P0001';
  end if;

  select * into v_anterior from public.deliberacoes where pauta_id = p_pauta_id and arquivado_em is null for update;
  if found and v_anterior.aprovada and (v_anterior.desligamento_pessoa_id is not null or v_item.jubilacao_pessoa_id is not null) then
    raise exception 'Esta votação já desligou ou jubilou um associado e não pode ser refeita aqui.' using errcode = 'P0001';
  end if;

  v_votantes := case when p_votacao_id is null then (interno.contagem_quorum(v_encontro.id) ->> 'presentes_aptos')::integer
                     else interno.aptos_da_votacao(p_votacao_id) end;
  if p_a_favor + p_contra + p_abstencoes > v_votantes then
    raise exception 'São % votos, mas só % presentes em dia podem votar.', p_a_favor + p_contra + p_abstencoes, v_votantes
      using errcode = 'P0001';
  end if;

  -- o desligamento é o do associado indicado no item da pauta (desde a convocação), só pela conduta (II)
  if p_desligamento_pessoa_id is distinct from v_item.desligamento_pessoa_id then
    raise exception 'O desligamento é o do associado indicado na pauta da convocação.' using errcode = 'P0001';
  end if;
  if v_item.desligamento_pessoa_id is not null then
    if p_desligamento_inciso is distinct from 'II' then
      raise exception 'Só a conduta (Art. 8º, II) vai à votação. Os incisos I, III, IV e V são homologados pela diretoria, na ficha do associado.'
        using errcode = 'P0001';
    end if;
    select * into v_associado from public.associados
    where pessoa_id = v_item.desligamento_pessoa_id and arquivado_em is null and situacao = 'ativo';
    if not found then
      raise exception 'Associado ativo não encontrado.' using errcode = 'P0001';
    end if;
  elsif p_desligamento_inciso is not null then
    raise exception 'Este item não é de desligamento.' using errcode = 'P0001';
  end if;
  if v_item.jubilacao_pessoa_id is not null and not interno.associado_ativo(v_item.jubilacao_pessoa_id) then
    raise exception 'A jubilação é de um associado ativo.' using errcode = 'P0001';
  end if;

  if v_anterior.id is not null then
    update public.deliberacoes set arquivado_em = now() where id = v_anterior.id;
  end if;
  v_aprovada := interno.aprovada(v_item.maioria, v_votantes, p_a_favor, p_contra);
  insert into public.deliberacoes (encontro_id, pauta_id, maioria, votantes, a_favor, contra, abstencoes, aprovada,
                                   desligamento_pessoa_id, desligamento_inciso, observacao)
  values (v_encontro.id, p_pauta_id, v_item.maioria, v_votantes, p_a_favor, p_contra, p_abstencoes, v_aprovada,
          v_item.desligamento_pessoa_id, p_desligamento_inciso, nullif(trim(p_observacao), ''))
  returning id into v_id;

  if v_item.desligamento_pessoa_id is not null and v_aprovada then
    insert into public.desligamentos (associado_id, inciso, data, deliberacao_id, observacao)
    values (v_associado.id, p_desligamento_inciso, (v_encontro.inicio at time zone 'America/Belem')::date, v_id, nullif(trim(p_observacao), ''));
    update public.associados set situacao = 'desligado' where id = v_associado.id;
  end if;
  if v_item.jubilacao_pessoa_id is not null and v_aprovada then
    update public.associados set jubilado = true
    where pessoa_id = v_item.jubilacao_pessoa_id and arquivado_em is null and situacao = 'ativo';
  end if;

  return jsonb_build_object('id', v_id, 'aprovada', v_aprovada, 'votantes', v_votantes);
end;
$$;
revoke all on function interno.registrar_votacao_do_item(uuid, integer, integer, integer, uuid, text, text, uuid) from public, anon, authenticated;

-- A contagem à mão
create or replace function interno.registrar_votacao(
  p_pauta_id uuid,
  p_a_favor integer,
  p_contra integer,
  p_abstencoes integer,
  p_desligamento_pessoa_id uuid,
  p_desligamento_inciso text,
  p_observacao text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
begin
  return interno.registrar_votacao_do_item(
    p_pauta_id, p_a_favor, p_contra, p_abstencoes, p_desligamento_pessoa_id, p_desligamento_inciso, p_observacao, null);
end;
$$;

create or replace function interno.encerrar_votacao(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v public.votacoes;
  v_item public.encontro_pauta;
  v_favor integer;
  v_contra integer;
  v_abst integer;
  v_registro jsonb;
begin
  if not interno.organizo_votacoes() then
    raise exception 'Só a secretaria ou a presidência encerram as votações.' using errcode = '42501';
  end if;
  select * into v from public.votacoes where id = p_id and arquivado_em is null for update;
  if not found or v.situacao <> 'aberta' then
    raise exception 'Só se encerra uma votação aberta.' using errcode = 'P0001';
  end if;
  update public.votacoes set situacao = 'encerrada', encerrada_em = now(), aptos = interno.aptos_da_votacao(p_id)
  where id = p_id;
  if v.pauta_id is not null then
    select
      coalesce(sum(a.votos) filter (where o.papel = 'a_favor'), 0),
      coalesce(sum(a.votos) filter (where o.papel = 'contra'), 0),
      coalesce(sum(a.votos) filter (where o.papel = 'abstencao'), 0)
    into v_favor, v_contra, v_abst
    from public.votacao_apuracao a join public.votacao_opcoes o on o.id = a.opcao_id
    where a.votacao_id = p_id;
    select * into v_item from public.encontro_pauta where id = v.pauta_id;
    -- a mesma regra da contagem à mão (desligamento só por conduta, jubilação, ata); quem votou é votante
    v_registro := interno.registrar_votacao_do_item(
      v.pauta_id, v_favor, v_contra, v_abst, v_item.desligamento_pessoa_id,
      case when v_item.desligamento_pessoa_id is not null then 'II' end,
      case when v.secreta then 'Votação secreta pelo sistema (on-line).' else 'Votação aberta pelo sistema (on-line).' end,
      p_id
    );
    update public.votacoes set deliberacao_id = (v_registro ->> 'id')::uuid where id = p_id;
  end if;
  return interno.resultado_votacao(p_id);
end;
$$;
