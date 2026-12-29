-- A saída de quem é da diretoria (decisão da coordenação do projeto de 22/12/2026, pergunta 6): a regra continua a mesma,
-- e a frase de quem tenta registrar a própria saída, ou responder a própria retirada do consentimento, passa a dizer
-- "peça à presidência", que é quem registra e responde. No pedido de exclusão dos dados, que a secretaria também responde,
-- a frase continua "peça a outra pessoa da diretoria".
--
-- O resto de cada função é o da versão mais nova: interno.registrar_desligamento, da 20261114160000;
-- interno.responder_pedido_titular, da 20261221170000. O create or replace guarda as permissões.

create or replace function interno.registrar_desligamento(p_pessoa_id uuid, p_inciso text, p_data date, p_observacao text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_associado public.associados;
  v_config public.config_assembleias;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência registram o desligamento.' using errcode = '42501';
  end if;
  if interno.tem_poder_de_direcao(p_pessoa_id) and not (select interno.tenho_perfil('presidencia')) then
    raise exception 'Esta pessoa tem cargo ou perfil da diretoria: o registro é da presidência.' using errcode = '42501';
  end if;
  if p_pessoa_id = (select interno.minha_pessoa_id()) then
    raise exception 'Ninguém registra o próprio desligamento: peça à presidência.' using errcode = '42501';
  end if;
  if p_inciso is null or p_inciso not in ('I', 'III', 'IV', 'V') then
    raise exception 'A conduta (II) vai à votação da Assembleia Ordinária, por 3/5. Aqui se registram os incisos I, III, IV e V.'
      using errcode = 'P0001';
  end if;
  select * into v_associado from public.associados
  where pessoa_id = p_pessoa_id and arquivado_em is null and situacao = 'ativo' for update;
  if not found then
    raise exception 'Associado ativo não encontrado.' using errcode = 'P0001';
  end if;
  if p_data is null or p_data > current_date then
    raise exception 'Informe a data (não pode ser no futuro).' using errcode = 'P0001';
  end if;
  if p_inciso in ('I', 'III') and coalesce(trim(p_observacao), '') = '' then
    raise exception 'Informe o documento (a carta do associado ou o ofício da denominação).' using errcode = 'P0001';
  end if;
  if p_inciso = 'IV' then
    select * into v_config from public.config_assembleias where id;
    if interno.faltas_seguidas(p_pessoa_id) < v_config.faltas_pauta then
      raise exception 'Pelo inciso IV, o associado precisa ter % faltas seguidas às assembleias, sem justificativa aceita.',
        v_config.faltas_pauta using errcode = 'P0001';
    end if;
  end if;
  insert into public.desligamentos (associado_id, inciso, data, observacao)
  values (v_associado.id, p_inciso, p_data, nullif(trim(p_observacao), ''));
  update public.associados set situacao = case when p_inciso = 'V' then 'falecido' else 'desligado' end::public.situacao_associado
  where id = v_associado.id;
end;
$$;

create or replace function interno.responder_pedido_titular(p_id uuid, p_atendido boolean, p_resposta text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_pedido public.pedidos_titular;
  v_situacao text;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência respondem os pedidos de exclusão.' using errcode = '42501';
  end if;
  if length(trim(coalesce(p_resposta, ''))) < 3 then
    raise exception 'Escreva a resposta (o que foi feito, ou por que a lei manda guardar).' using errcode = 'P0001';
  end if;
  select * into v_pedido from public.pedidos_titular
  where id = p_id and situacao = 'pendente' and arquivado_em is null for update;
  if not found then
    raise exception 'Pedido não encontrado ou já respondido.' using errcode = 'P0001';
  end if;
  -- em todos os tipos de pedido
  if v_pedido.pessoa_id = v_eu then
    raise exception 'Ninguém responde o próprio pedido: %.',
      case when v_pedido.tipo = 'retirada' then 'peça à presidência' else 'peça a outra pessoa da diretoria' end using errcode = '42501';
  end if;
  v_situacao := case when coalesce(p_atendido, false) then 'atendido' else 'recusado' end;
  if v_pedido.tipo = 'retirada' then
    -- as mesmas regras do desligamento registrado pela diretoria
    if interno.tem_poder_de_direcao(v_pedido.pessoa_id) and not (select interno.tenho_perfil('presidencia')) then
      raise exception 'Esta pessoa tem cargo ou perfil da diretoria: a resposta é da presidência.' using errcode = '42501';
    end if;
    if coalesce(p_atendido, false) then
      -- os perfis de acesso saem primeiro, com o motivo da retirada (menos o Administrador técnico)
      update public.perfis_acesso
      set arquivado_em = now(),
          motivo_retirada = 'Retirada do consentimento (LGPD, art. 8º, § 5º): pedido atendido em '
                            || to_char(current_date, 'DD/MM/YYYY') || '.'
      where pessoa_id = v_pedido.pessoa_id and arquivado_em is null and perfil <> 'admin_tecnico';
      if exists (
        select 1 from public.associados a where a.pessoa_id = v_pedido.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
      ) then
        perform interno.registrar_desligamento(
          v_pedido.pessoa_id, 'I', current_date,
          'Pedido pelo sistema em ' || to_char(v_pedido.criado_em, 'DD/MM/YYYY') || ': retirada do consentimento (LGPD, art. 8º, § 5º).');
      end if;
    else
      v_situacao := 'desistiu';
    end if;
  end if;
  update public.pedidos_titular
  set situacao = v_situacao, resposta = trim(p_resposta), respondido_por = v_eu, respondido_em = now()
  where id = v_pedido.id;
end;
$$;
