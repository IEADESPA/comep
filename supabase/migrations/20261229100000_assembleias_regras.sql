-- As regras das votações e da presença, antes de abrir o módulo Assembleias (issue #109; a revisão de 29/12/2026).
--   1. No voto aberto, ninguém vê os votos antes do fim (regra 2 de 22/12/2026, docs/gestao/MUDANCAS.md).
--   2. Encerrar a votação não trava quando quem já votou deixa de estar entre os presentes em dia.
--   3. No voto secreto com menos de 5 votos, aparece só "aprovado" ou "não aprovado" (regra 1 de 22/12/2026).
--   4. O resultado que já pode ser visto não se cancela.
--   5. A credencial vencida marca a presença, com o aviso a quem está na entrada (regra 3 de 22/12/2026).
--   6. Cancelar a assembleia já convocada avisa quem recebeu a convocação.
--   7. "Em dia na assembleia" é o que foi pago antes de ela começar (decisão 19, PROJETO.md, seção 11).
--   8. O item votado pelo sistema não recebe a contagem à mão (29/12/2026, a confirmar com a coordenação).
-- O módulo continua em "Em breve". Cada função parte da versão que vale hoje e já leva o fuso de Parauapebas (a regra da #209).
-- Nenhum voto muda. A volta (o plano de volta do PR) é uma migração nova.

-- Pede as tabelas por um instante. Se alguma estiver ocupada, a migração desiste em 5 s, sem mudar nada, e é só repetir.
set local lock_timeout = '5s';


-- ---------------------------------------------------------------------
-- 1. No voto aberto, ninguém vê os votos antes do fim
-- ---------------------------------------------------------------------
-- A tabela diz a quem organiza QUEM votou. EM QUÊ, só o resultado diz: o próprio voto na hora, e o de todos depois do fim.
revoke select on public.votacao_votantes from authenticated;
grant select (id, votacao_id, pessoa_id, votou_em, arquivado_em, criado_por, criado_em, atualizado_em) on public.votacao_votantes to authenticated;
comment on column public.votacao_votantes.opcoes is
  'Só no voto aberto. No secreto fica vazio: o voto vai direto para a contagem, sem o nome. Ninguém lê direto: só pelo resultado, depois do fim.';
comment on column public.votacoes.parcial_visivel is
  'Sem efeito desde 29/12/2026: ninguém vê a parcial, nem no voto aberto (regra de 22/12/2026).';

-- A auditoria, que a presidência lê, guarda que a pessoa votou, sem o voto. No voto secreto, ele já não chega aqui.
create function interno.mascarar_votos_na_auditoria()
returns trigger
language plpgsql
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_campo text;
begin
  foreach v_campo in array array['opcoes', 'a_favor', 'contra', 'abstencoes'] loop
    if new.dados_antes ->> v_campo is not null then
      new.dados_antes := jsonb_set(new.dados_antes, array[v_campo], to_jsonb('(protegido)'::text));
    end if;
    if new.dados_depois ->> v_campo is not null then
      new.dados_depois := jsonb_set(new.dados_depois, array[v_campo], to_jsonb('(protegido)'::text));
    end if;
  end loop;
  return new;
end;
$$;
comment on function interno.mascarar_votos_na_auditoria() is
  'O voto de cada um (votacao_votantes) e o placar que deixou de aparecer (deliberacoes) vão para a auditoria sem o valor (#109).';
revoke all on function interno.mascarar_votos_na_auditoria() from public, anon, authenticated;

create trigger mascarar_votos_na_auditoria
  before insert on public.auditoria
  for each row
  -- a decisão, só quando o placar sai dela (a parte 3): o das outras continua na auditoria
  when (new.tabela = 'votacao_votantes' or (new.tabela = 'deliberacoes' and new.dados_depois ->> 'a_favor' is null))
  execute function interno.mascarar_votos_na_auditoria();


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


-- ---------------------------------------------------------------------
-- 3. No voto secreto com menos de 5 votos, só "aprovado" ou "não aprovado"
-- ---------------------------------------------------------------------
create function interno.placar_reservado(p_votacao_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select v.secreta and (
    select count(*) from public.votacao_votantes vv where vv.votacao_id = v.id and vv.arquivado_em is null
  ) < 5
  from public.votacoes v
  where v.id = p_votacao_id;
$$;
comment on function interno.placar_reservado(uuid) is
  'No voto secreto com menos de 5 votos, o placar não aparece: daria para descobrir o voto de cada um (decisão de 22/12/2026).';
revoke all on function interno.placar_reservado(uuid) from public, anon, authenticated;

-- A decisão do item não guarda o placar reservado: assim não há o que vazar por ela, nem pela auditoria. O número fica só na
-- contagem (votacao_apuracao), que ninguém lê.
alter table public.deliberacoes
  alter column a_favor drop not null,
  alter column contra drop not null,
  alter column abstencoes drop not null,
  add constraint deliberacoes_placar_inteiro check (num_nulls(a_favor, contra, abstencoes) in (0, 3));
comment on table public.deliberacoes is
  'Votação de cada item da pauta: votos, maioria exigida, votantes (presentes em dia) e o resultado. Sem os votos: placar reservado '
  '(voto secreto com menos de 5 votos).';

-- As que já existiam
update public.deliberacoes d
set a_favor = null, contra = null, abstencoes = null
from public.votacoes v
where v.deliberacao_id = d.id and interno.placar_reservado(v.id);

-- Registra a decisão do item. Com a votação pelo sistema (p_votacao_id), os votantes são os aptos dela; na contagem à mão, os
-- presentes em dia de agora, e só no item que não foi votado pelo sistema.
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
  v_reservado boolean := coalesce(interno.placar_reservado(p_votacao_id), false);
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
  -- o item votado pelo sistema fica com o resultado dele; a votação cancelada, em preparo ou sem nenhum voto não impede a contagem
  -- à mão (lido depois da trava do encontro: quem encerra ao mesmo tempo já terminou, ou ainda aparece como aberta)
  if p_votacao_id is null and exists (
    select 1 from public.votacoes v
    where v.pauta_id = p_pauta_id and v.arquivado_em is null
      and (v.situacao = 'aberta' or (v.situacao = 'encerrada' and exists (
        select 1 from public.votacao_votantes vv where vv.votacao_id = v.id and vv.arquivado_em is null)))
  ) then
    raise exception 'Este item tem votação pelo celular: vale o resultado dela, e a contagem à mão não é aceita.' using errcode = 'P0001';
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
  values (v_encontro.id, p_pauta_id, v_item.maioria, v_votantes, case when not v_reservado then p_a_favor end,
          case when not v_reservado then p_contra end, case when not v_reservado then p_abstencoes end, v_aprovada,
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

create or replace function interno.resultado_votacao(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v public.votacoes;
  v_eu uuid := (select interno.minha_pessoa_id());
  v_organizo boolean := interno.organizo_votacoes();
  v_fechada boolean;
  v_reservado boolean;
  v_mostra boolean;
  v_favor integer;
  v_contra integer;
begin
  if not (select interno.sou_do_comep()) then
    raise exception 'As votações são de quem é do COMEP.' using errcode = '42501';
  end if;
  select * into v from public.votacoes where id = p_id and arquivado_em is null;
  if not found or (v.situacao = 'rascunho' and not v_organizo) then
    return null;
  end if;
  v_fechada := interno.votacao_fechada(p_id);
  -- a contagem só aparece no fim, também no voto aberto; no secreto com menos de 5 votos, nem no fim
  v_reservado := v_fechada and interno.placar_reservado(p_id);
  v_mostra := v_fechada and not v_reservado;
  select coalesce(sum(a.votos) filter (where o.papel = 'a_favor'), 0), coalesce(sum(a.votos) filter (where o.papel = 'contra'), 0)
  into v_favor, v_contra
  from public.votacao_apuracao a join public.votacao_opcoes o on o.id = a.opcao_id
  where a.votacao_id = p_id;
  return jsonb_build_object(
    'id', v.id,
    'fechada', v_fechada,
    'votantes', (select count(*) from public.votacao_votantes where votacao_id = p_id and arquivado_em is null),
    'aptos', coalesce(v.aptos, interno.aptos_da_votacao(p_id)),
    'eu_votei', exists (select 1 from public.votacao_votantes where votacao_id = p_id and pessoa_id = v_eu and arquivado_em is null),
    'posso_votar', v.situacao = 'aberta' and not v_fechada and v_eu is not null and interno.pode_votar(p_id, v_eu),
    'minhas_opcoes', (select to_jsonb(opcoes) from public.votacao_votantes where votacao_id = p_id and pessoa_id = v_eu and arquivado_em is null),
    'mostra_contagem', v_mostra,
    'placar_reservado', v_reservado,
    'opcoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', o.id, 'texto', o.texto, 'papel', o.papel,
        'votos', case when v_mostra then coalesce(a.votos, 0) end
      ) order by o.ordem)
      from public.votacao_opcoes o
      left join public.votacao_apuracao a on a.votacao_id = p_id and a.opcao_id = o.id
      where o.votacao_id = p_id and o.arquivado_em is null
    ), '[]'::jsonb),
    'aprovada', case when v.tipo = 'votacao' and v_fechada then interno.aprovada(v.maioria, 0, v_favor, v_contra) end,
    -- voto aberto: depois do fim, quem votou em quê
    'nominal', case when not v.secreta and v_fechada then coalesce((
      select jsonb_agg(jsonb_build_object(
        'nome', pe.nome,
        'opcoes', (select jsonb_agg(o.texto order by o.ordem) from public.votacao_opcoes o where o.id = any (vv.opcoes))
      ) order by pe.nome)
      from public.votacao_votantes vv join public.pessoas pe on pe.id = vv.pessoa_id
      where vv.votacao_id = p_id and vv.arquivado_em is null
    ), '[]'::jsonb) end
  );
end;
$$;

-- A ata continua com os votos (a coordenação ainda vai dizer se ela também fica sem eles). Só quem a redige lê o placar reservado, e só
-- para escrevê-la.
create function interno.placares_para_a_ata(p_encontro_id uuid)
returns table (pauta_id uuid, a_favor integer, contra integer, abstencoes integer)
language plpgsql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência redigem a ata.' using errcode = '42501';
  end if;
  return query
    select d.pauta_id,
      coalesce(sum(a.votos) filter (where o.papel = 'a_favor'), 0)::integer,
      coalesce(sum(a.votos) filter (where o.papel = 'contra'), 0)::integer,
      coalesce(sum(a.votos) filter (where o.papel = 'abstencao'), 0)::integer
    from public.deliberacoes d
    join public.votacoes v on v.deliberacao_id = d.id
    join public.votacao_apuracao a on a.votacao_id = v.id
    join public.votacao_opcoes o on o.id = a.opcao_id
    where d.encontro_id = p_encontro_id and d.arquivado_em is null and d.a_favor is null
    group by d.pauta_id;
end;
$$;
create function public.placares_para_a_ata(p_encontro_id uuid)
returns table (pauta_id uuid, a_favor integer, contra integer, abstencoes integer)
language sql
stable
security invoker
set search_path = ''
set timezone to 'America/Belem'
as $$ select * from interno.placares_para_a_ata(p_encontro_id); $$;
revoke all on function interno.placares_para_a_ata(uuid) from public;
revoke all on function public.placares_para_a_ata(uuid) from public, anon;
grant execute on function interno.placares_para_a_ata(uuid), public.placares_para_a_ata(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 4. O resultado que já pode ser visto não se cancela
-- ---------------------------------------------------------------------
create or replace function interno.cancelar_votacao(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
begin
  if not interno.organizo_votacoes() then
    raise exception 'Só a secretaria ou a presidência cancelam as votações.' using errcode = '42501';
  end if;
  if coalesce(length(trim(p_motivo)), 0) < 3 then
    raise exception 'Diga o motivo do cancelamento.' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.votacoes where id = p_id and arquivado_em is null and situacao = 'aberta' and fecha_em <= now()) then
    raise exception 'O prazo para votar terminou, e o resultado já aparece: não dá mais para cancelar. Encerre a votação.' using errcode = 'P0001';
  end if;
  update public.votacoes set situacao = 'cancelada', motivo_cancelamento = trim(p_motivo)
  where id = p_id and arquivado_em is null and situacao in ('rascunho', 'aberta');
  if not found then
    raise exception 'Só se cancela uma votação em preparo ou aberta.' using errcode = 'P0001';
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 5. A credencial vencida marca a presença, com o aviso
-- ---------------------------------------------------------------------
create or replace function interno.registrar_presenca_por_codigo(p_encontro_id uuid, p_codigo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_credencial public.credenciais;
  v_nome text;
  v_resultado text;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência marcam presença.' using errcode = '42501';
  end if;
  select * into v_credencial from public.credenciais
  where codigo = p_codigo and substituida_em is null and arquivado_em is null;
  if not found then
    raise exception 'Credencial não encontrada ou substituída: marque pela lista, conferindo o documento.' using errcode = 'P0001';
  end if;
  v_resultado := interno.registrar_presenca(p_encontro_id, v_credencial.pessoa_id, 'qr_code');
  select nome into v_nome from public.pessoas where id = v_credencial.pessoa_id;
  return jsonb_build_object(
    'resultado', v_resultado,
    'pessoa_id', v_credencial.pessoa_id,
    'nome', v_nome,
    'em_dia', interno.em_dia_no_encontro(v_credencial.pessoa_id, p_encontro_id),
    -- a mesma conta da página do QR Code (interno.validar_credencial)
    'credencial_vencida', coalesce(
      coalesce(v_credencial.valida_ate, (select fim_mandato from public.config_credencial where id)) < interno.hoje_comep(), false)
  );
end;
$$;


-- ---------------------------------------------------------------------
-- 6. Cancelar a assembleia já convocada avisa quem recebeu a convocação
-- ---------------------------------------------------------------------
create or replace function interno.notificar_encontro()
returns trigger
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_titulo text;
  v_nome text;
begin
  if new.arquivado_em is not null then
    return null;
  end if;
  v_titulo := case new.tipo when 'reuniao_mensal' then 'Reunião mensal' when 'ago' then 'AGO' else 'AGE' end;
  v_nome := case new.tipo when 'reuniao_mensal' then 'Reunião mensal' when 'ago' then 'Assembleia Geral Ordinária' else 'Assembleia Geral Extraordinária' end;

  -- cancelada: enquanto ainda poderia acontecer (a lista de presença vai até 18 horas depois da hora marcada)
  if new.situacao = 'cancelado' and tg_op = 'UPDATE' and new.inicio > now() - interval '18 hours' then
    if old.situacao = 'convocado' then
      perform interno.notificar(
        array(select n.pessoa_id from public.notificacoes n
              where n.chave = 'encontro:' || new.id and n.pessoa_id = any (interno.associados_ativos())),
        'assembleias', v_titulo || ' cancelada',
        'A ' || v_nome || ' de ' || interno.dia_mes(new.inicio) || ', às ' || interno.hora_curta(new.inicio) || ', foi cancelada.'
          || coalesce(' Motivo: ' || new.motivo_cancelamento, ''),
        '/assembleias/' || new.id, 'encontro-cancelado:' || new.id, false, coalesce(new.cancelado_em, now()));
    end if;
    return null;
  end if;

  if new.situacao <> 'convocado' or new.inicio < now() or (tg_op = 'UPDATE' and old.situacao = 'convocado') then
    return null;
  end if;
  perform interno.notificar(
    interno.associados_ativos(), 'assembleias', v_titulo || ' convocada',
    v_nome || ' em ' || interno.dia_mes(new.inicio) || ', às ' || interno.hora_curta(new.inicio) || ', ' || new.local || '. Confirme a presença.',
    '/assembleias/' || new.id, 'encontro:' || new.id, false, coalesce(new.convocado_em, now()));
  return null;
end;
$$;


-- ---------------------------------------------------------------------
-- 7. Em dia na assembleia: pago antes de ela começar
-- ---------------------------------------------------------------------
create or replace function interno.em_dia_no_encontro(p_pessoa_id uuid, p_encontro_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_inicio timestamptz;
  v_dia date;
begin
  select e.inicio into v_inicio from public.encontros e where e.id = p_encontro_id;
  if not found then
    return interno.esta_em_dia(p_pessoa_id);
  end if;
  v_dia := (v_inicio at time zone 'America/Belem')::date;
  -- vencido até o dia da assembleia, inclusive (o anual vence no dia da AGO — pergunta 19)
  return not exists (
    select 1 from public.cobrancas c
    where c.pessoa_id = p_pessoa_id and c.arquivado_em is null and c.vencimento <= v_dia
      and (
        (c.situacao = 'aberta' and not exists (
          select 1 from public.informes_pagamento i
          where i.cobranca_id = c.id and i.situacao = 'pendente' and i.arquivado_em is null
            and (i.criado_em at time zone 'America/Belem')::date <= c.vencimento
            and i.criado_em <= v_inicio
        ))
        -- paga: vale a data do pagamento. No próprio dia, que não traz a hora, conta o que a tesouraria registrou ou a pessoa
        -- informou antes do começo, mesmo conferido depois (o informe que a tesouraria trocou pelo registro direto também)
        or (c.situacao = 'paga' and (c.pago_em > v_dia or (
          c.pago_em = v_dia and c.confirmado_em > v_inicio and not exists (
            select 1 from public.informes_pagamento i
            where i.cobranca_id = c.id and i.arquivado_em is null and i.criado_em <= v_inicio
              and (i.situacao = 'confirmado' or (i.situacao = 'cancelado' and i.analisado_em = c.confirmado_em))
          )
        )))
      )
  );
end;
$$;
