-- =====================================================================
-- Rodada 38, termo-lgpd-3 (aprovada em 27/11/2026): o "Agora não" do termo por 7 dias, e retirar o consentimento.
-- Decisões do presidente de 26/11/2026 (questionário, LGPD) e de 27/11/2026 (a voz na aprovação):
--
--   * o "Agora não" adia por 7 dias, contados do primeiro "Agora não" daquela versão (a versão publicada para depois
--     só começa a contar quando passa a valer). No 7º dia ainda pode; depois, o sistema só abre com o termo aceito.
--     O adiamento fica no banco (antes era só no navegador), para valer em qualquer aparelho;
--   * "Retirar o consentimento" é pedir o desligamento e a exclusão. A secretaria responde em até 15 dias (vale para
--     todo pedido do titular) e, se precisar de mais tempo, avisa o motivo e o novo prazo;
--   * quem tem mensalidade em aberto é orientado a procurar a secretaria, que tenta negociar a dívida, mas o pedido
--     NÃO é barrado por ela: a revogação é gratuita e facilitada (LGPD, art. 8º, § 5º). A retirada atendida registra
--     o desligamento a pedido (Estatuto, Art. 8º, I); a dívida continua registrada pelo prazo da lei e, se a pessoa
--     voltar, volta com ela;
--   * a anonimização em etapas, 30 dias depois da saída, é o "lote LGPD da exclusão" (depois do lançamento): esta
--     migração só registra o pedido, a resposta e o desligamento.
--
-- A auditoria passa a mascarar o texto e a resposta dos pedidos do titular (o motivo pode revelar dado pessoal ou
-- sensível). A função do gatilho é a do ramo do bloco 14 (20261127170000) mais esta tabela: ela entra depois dele.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. O "Agora não" por 7 dias
-- ---------------------------------------------------------------------
create table public.termo_adiamentos (
  id            uuid primary key default gen_random_uuid(),
  termo_id      uuid not null references public.termos_uso (id),
  pessoa_id     uuid not null references public.pessoas (id),
  -- o primeiro "Agora não" desta versão: os 7 dias contam daqui (interno.prazo_para_adiar)
  primeiro_em   timestamptz not null default now(),
  arquivado_em  timestamptz,
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
comment on table public.termo_adiamentos is
  'O primeiro "Agora não" de cada pessoa em cada versão do termo: o prazo para adiar é de 7 dias (termo-lgpd-3, 27/11/2026).';
create unique index termo_adiamentos_um on public.termo_adiamentos (termo_id, pessoa_id) where arquivado_em is null;
create index termo_adiamentos_pessoa on public.termo_adiamentos (pessoa_id);
select interno.aplicar_padroes('public.termo_adiamentos');

-- O primeiro adiamento fica como foi: é dele que contam os 7 dias
create function interno.proteger_adiamento()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'O primeiro "Agora não" fica como foi dado: é dele que contam os 7 dias.' using errcode = 'P0001';
end;
$$;
create trigger proteger_adiamento
  before update on public.termo_adiamentos
  for each row execute function interno.proteger_adiamento();

-- O último dia em que ainda dá para adiar: o dia do primeiro "Agora não" (ou hoje, se ainda não adiou) mais 7,
-- nunca antes do dia em que a versão passa a valer mais 7
create function interno.prazo_para_adiar(p_termo_id uuid, p_vale_a_partir date, p_pessoa uuid)
returns date
language sql
stable
security definer
set search_path = ''
as $$
  select greatest(
    coalesce((select a.primeiro_em::date from public.termo_adiamentos a
              where a.termo_id = p_termo_id and a.pessoa_id = p_pessoa and a.arquivado_em is null), current_date),
    p_vale_a_partir
  ) + 7;
$$;

-- O meu termo: o mesmo de antes, com o prazo para adiar a versão que o sistema pede
create or replace function interno.meu_termo()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_atual public.termos_uso;
  v_proxima public.termos_uso;
  v_j_atual jsonb;
  v_j_proxima jsonb;
  v_pedir jsonb;
  v_adiar_ate date;
begin
  if v_eu is null then
    raise exception 'Entre no sistema para ver o termo.' using errcode = '42501';
  end if;
  select * into v_atual from public.termos_uso
  where publicado_em is not null and arquivado_em is null and vale_a_partir <= current_date
  order by versao desc limit 1;
  select * into v_proxima from public.termos_uso
  where publicado_em is not null and arquivado_em is null and vale_a_partir > current_date
  order by versao desc limit 1;
  v_j_atual := interno.termo_json(v_atual, v_eu);
  v_j_proxima := interno.termo_json(v_proxima, v_eu);
  -- a versão a aceitar agora: a que vale (obrigatória) ou a próxima (já dá para aceitar antes de valer)
  v_pedir := case
    when (select interno.sou_do_comep()) and v_j_atual is not null and v_j_atual -> 'aceite' = 'null'::jsonb then v_j_atual
    when (select interno.sou_do_comep()) and v_j_proxima is not null and v_j_proxima -> 'aceite' = 'null'::jsonb then v_j_proxima
  end;
  if v_pedir is not null then
    v_adiar_ate := interno.prazo_para_adiar((v_pedir ->> 'id')::uuid, (v_pedir ->> 'vale_a_partir')::date, v_eu);
  end if;
  return jsonb_build_object(
    'do_comep', (select interno.sou_do_comep()),
    'atual', v_j_atual,
    'proxima', v_j_proxima,
    'pedir', v_pedir,
    -- o último dia do "Agora não" e se ainda dá (null: nada a adiar)
    'adiar_ate', v_adiar_ate,
    'pode_adiar', case when v_adiar_ate is null then null else current_date <= v_adiar_ate end
  );
end;
$$;

-- "Agora não": guarda o primeiro adiamento e devolve o último dia; depois do prazo, recusa
create function interno.adiar_termo(p_termo_id uuid)
returns date
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_termo public.termos_uso;
  v_prazo date;
begin
  if v_eu is null then
    raise exception 'Entre no sistema para adiar o termo.' using errcode = '42501';
  end if;
  select * into v_termo from public.termos_uso where id = p_termo_id and publicado_em is not null and arquivado_em is null;
  -- a mesma resposta para a versão que não existe e para a que já foi aceita
  if not found or exists (select 1 from public.termo_aceites a where a.termo_id = p_termo_id and a.pessoa_id = v_eu and a.arquivado_em is null) then
    raise exception 'Não há termo a adiar.' using errcode = 'P0001';
  end if;
  v_prazo := interno.prazo_para_adiar(v_termo.id, v_termo.vale_a_partir, v_eu);
  if current_date > v_prazo then
    raise exception 'O prazo para adiar terminou em %. Para continuar usando o sistema, aceite o termo.', to_char(v_prazo, 'DD/MM/YYYY')
      using errcode = 'P0001';
  end if;
  insert into public.termo_adiamentos (termo_id, pessoa_id) values (v_termo.id, v_eu)
  on conflict (termo_id, pessoa_id) where arquivado_em is null do nothing;
  return interno.prazo_para_adiar(v_termo.id, v_termo.vale_a_partir, v_eu);
end;
$$;


-- ---------------------------------------------------------------------
-- 2. Os pedidos do titular: a retirada do consentimento e o prazo de 15 dias
-- ---------------------------------------------------------------------
alter table public.pedidos_titular drop constraint pedidos_titular_tipo_check;
alter table public.pedidos_titular add constraint pedidos_titular_tipo_check check (tipo in ('exclusao', 'retirada'));
-- o motivo da retirada é opcional; o pedido de exclusão continua dizendo o que excluir
alter table public.pedidos_titular alter column texto drop not null;
alter table public.pedidos_titular drop constraint pedidos_titular_texto_check;
alter table public.pedidos_titular add constraint pedidos_titular_texto_check check (
  case tipo
    when 'exclusao' then texto is not null and length(trim(texto)) between 3 and 2000
    else texto is null or length(trim(texto)) between 1 and 2000
  end
);
comment on column public.pedidos_titular.tipo is
  'exclusao: o que excluir (o pedido antigo); retirada: retirar o consentimento = pedir o desligamento e a exclusão (27/11/2026).';
comment on column public.pedidos_titular.texto is 'O que excluir (exclusão) ou o motivo, opcional (retirada). Mascarado na auditoria.';

alter table public.pedidos_titular add column responder_ate date;
update public.pedidos_titular set responder_ate = criado_em::date + 15 where responder_ate is null;
alter table public.pedidos_titular alter column responder_ate set default (current_date + 15);
alter table public.pedidos_titular alter column responder_ate set not null;
comment on column public.pedidos_titular.responder_ate is
  'O prazo da resposta ao titular: 15 dias do pedido (26/11/2026). Precisando de mais tempo, a secretaria avisa o motivo e o novo prazo.';

-- O que já venceu e não foi pago (o pagamento informado no prazo conta como em dia, como em interno.em_dia_ate)
create function interno.valor_em_aberto(p_pessoa uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(c.valor), 0)
  from public.cobrancas c
  where c.pessoa_id = p_pessoa and c.situacao = 'aberta' and c.arquivado_em is null
    and c.vencimento < current_date and not interno.coberta_por_informe(c.id, c.vencimento);
$$;

-- Quem responde os pedidos do titular: a secretaria e a presidência (o perfil dado à mão ou o do cargo de hoje)
create function interno.quem_responde_ao_titular()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct x.pessoa_id), '{}')
  from (
    select pa.pessoa_id
    from public.perfis_acesso pa
    join public.pessoas p on p.id = pa.pessoa_id and p.arquivado_em is null
    where pa.arquivado_em is null and pa.perfil in ('secretaria', 'presidencia') and not interno.saiu_do_comep(pa.pessoa_id)
    union all
    select m.pessoa_id
    from public.mandatos m
    join public.pessoas p on p.id = m.pessoa_id and p.arquivado_em is null
    join public.associados a on a.pessoa_id = m.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
    where m.arquivado_em is null and current_date between m.inicio and interno.fim_efetivo(m)
      and interno.perfis_do_cargo(m.cargo) && array['secretaria', 'presidencia']::public.perfil_acesso[]
  ) x;
$$;

-- Retirar o consentimento: o pedido do desligamento e da exclusão. A dívida não barra (LGPD, art. 8º, § 5º).
create function interno.pedir_retirada(p_motivo text, p_entendi boolean)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_motivo text := nullif(trim(coalesce(p_motivo, '')), '');
  v_pendente public.pedidos_titular;
  v_id uuid;
  v_prazo date;
begin
  if v_eu is null then
    raise exception 'Entre no sistema para fazer o pedido.' using errcode = '42501';
  end if;
  if not coalesce(p_entendi, false) then
    raise exception 'Marque o "Entendi" para mandar o pedido.' using errcode = 'P0001';
  end if;
  if length(v_motivo) > 2000 then
    raise exception 'O motivo pode ter até 2.000 letras.' using errcode = 'P0001';
  end if;
  select * into v_pendente from public.pedidos_titular
  where pessoa_id = v_eu and tipo = 'retirada' and situacao = 'pendente' and arquivado_em is null;
  if found then
    raise exception 'Você já pediu o desligamento e a exclusão: a secretaria responde até %.', to_char(v_pendente.responder_ate, 'DD/MM/YYYY')
      using errcode = 'P0001';
  end if;
  insert into public.pedidos_titular (pessoa_id, tipo, texto) values (v_eu, 'retirada', v_motivo)
  returning id, responder_ate into v_id, v_prazo;
  -- o aviso no sino da secretaria e da presidência, sem o motivo (quem atende lê o pedido na tela)
  perform interno.notificar(
    array(select x from unnest(interno.quem_responde_ao_titular()) x where x <> v_eu),
    'pedido', 'Retirada do consentimento',
    (select p.nome from public.pessoas p where p.id = v_eu)
      || ' retirou o consentimento (LGPD) e pediu o desligamento e a exclusão dos dados. Responder até '
      || to_char(v_prazo, 'DD/MM/YYYY') || '.',
    '/configuracoes/termo', 'retirada:' || v_id, false, now());
  return v_id;
end;
$$;

-- A página "Retirar o consentimento": o nome, o número, o que está em aberto e o pedido que espera a resposta
create function interno.minha_retirada()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
begin
  if v_eu is null then
    raise exception 'Entre no sistema para ver o pedido.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'nome', (select p.nome from public.pessoas p where p.id = v_eu),
    'numero', (select a.numero_registro from public.associados a
               where a.pessoa_id = v_eu and a.arquivado_em is null order by a.criado_em desc limit 1),
    'em_aberto', interno.valor_em_aberto(v_eu),
    'pedido', (select jsonb_build_object('id', t.id, 'criado_em', t.criado_em, 'responder_ate', t.responder_ate)
               from public.pedidos_titular t
               where t.pessoa_id = v_eu and t.tipo = 'retirada' and t.situacao = 'pendente' and t.arquivado_em is null
               order by t.criado_em desc limit 1)
  );
end;
$$;

-- Meu perfil › Privacidade: o mesmo de antes, com o prazo da resposta de cada pedido
create or replace function interno.minha_privacidade()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_esc public.privacidade_escolhas;
begin
  if v_eu is null then
    raise exception 'Entre no sistema para ver a sua privacidade.' using errcode = '42501';
  end if;
  select * into v_esc from public.privacidade_escolhas where pessoa_id = v_eu and arquivado_em is null;
  return jsonb_build_object(
    'receber_whatsapp', coalesce(v_esc.receber_whatsapp, true),
    'aparecer_aniversariantes', coalesce(v_esc.aparecer_aniversariantes, false),
    'aceites', coalesce((
      select jsonb_agg(jsonb_build_object('termo_id', t.id, 'versao', t.versao, 'aceito_em', a.aceito_em, 'aparelho', a.aparelho) order by t.versao desc)
      from public.termo_aceites a join public.termos_uso t on t.id = a.termo_id
      where a.pessoa_id = v_eu and a.arquivado_em is null
    ), '[]'::jsonb),
    'pedidos', coalesce((
      select jsonb_agg(jsonb_build_object('id', id, 'tipo', tipo, 'texto', texto, 'situacao', situacao, 'resposta', resposta,
                                          'criado_em', criado_em, 'respondido_em', respondido_em, 'responder_ate', responder_ate)
                       order by criado_em desc)
      from public.pedidos_titular where pessoa_id = v_eu and arquivado_em is null
    ), '[]'::jsonb),
    'quem_mexeu', interno.quem_mexeu_nos_dados(v_eu, 90)
  );
end;
$$;

-- A secretaria: o mesmo de antes, com o tipo, o prazo e o que está em aberto (só para a secretaria e a presidência)
create or replace function interno.versoes_do_termo()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_pessoas uuid[] := interno.pessoas_do_comep_termo();
  v_ve_financeiro boolean := (select interno.tenho_perfil('secretaria', 'presidencia'));
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia', 'admin_tecnico')) then
    raise exception 'Só a secretaria, a presidência e o administrador técnico veem as versões do termo.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'pessoas', cardinality(v_pessoas),
    'versoes', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', t.id, 'versao', t.versao, 'resumo', t.resumo, 'partes', t.partes, 'mudancas', to_jsonb(t.mudancas), 'minuta', t.minuta,
        'vale_a_partir', t.vale_a_partir, 'publicado_em', t.publicado_em,
        'aceites', (select count(*) from public.termo_aceites a where a.termo_id = t.id and a.arquivado_em is null and a.pessoa_id = any (v_pessoas)),
        'faltam', (select count(*) from unnest(v_pessoas) x where not exists (
                     select 1 from public.termo_aceites a where a.termo_id = t.id and a.pessoa_id = x and a.arquivado_em is null))
      ) order by t.versao desc)
      from public.termos_uso t where t.arquivado_em is null
    ), '[]'::jsonb),
    'pedidos', coalesce((
      select jsonb_agg(jsonb_build_object('id', pt.id, 'nome', p.nome, 'pessoa_id', p.id, 'tipo', pt.tipo, 'texto', pt.texto,
                                          'situacao', pt.situacao, 'resposta', pt.resposta, 'criado_em', pt.criado_em,
                                          'responder_ate', pt.responder_ate,
                                          'em_aberto', case when v_ve_financeiro then interno.valor_em_aberto(p.id) end)
                       order by pt.criado_em desc)
      from public.pedidos_titular pt join public.pessoas p on p.id = pt.pessoa_id
      where pt.arquivado_em is null
    ), '[]'::jsonb)
  );
end;
$$;

-- Responder: o mesmo de antes; a retirada atendida registra o desligamento a pedido (Estatuto, Art. 8º, I)
create or replace function interno.responder_pedido_titular(p_id uuid, p_atendido boolean, p_resposta text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_pedido public.pedidos_titular;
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
  if v_pedido.tipo = 'retirada' then
    -- as mesmas regras do desligamento registrado pela diretoria
    if v_pedido.pessoa_id = v_eu then
      raise exception 'Ninguém responde o próprio pedido: peça a outra pessoa da diretoria.' using errcode = '42501';
    end if;
    if interno.tem_poder_de_direcao(v_pedido.pessoa_id) and not (select interno.tenho_perfil('presidencia')) then
      raise exception 'Esta pessoa tem cargo ou perfil da diretoria: a resposta é da presidência.' using errcode = '42501';
    end if;
    if coalesce(p_atendido, false) and exists (
      select 1 from public.associados a where a.pessoa_id = v_pedido.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
    ) then
      perform interno.registrar_desligamento(
        v_pedido.pessoa_id, 'I', current_date,
        'Pedido pelo sistema em ' || to_char(v_pedido.criado_em, 'DD/MM/YYYY') || ': retirada do consentimento (LGPD, art. 8º, § 5º).');
    end if;
  end if;
  update public.pedidos_titular
  set situacao = case when p_atendido then 'atendido' else 'recusado' end, resposta = trim(p_resposta),
      respondido_por = v_eu, respondido_em = now()
  where id = v_pedido.id;
end;
$$;


-- ---------------------------------------------------------------------
-- 3. A auditoria: o texto e a resposta dos pedidos do titular vão mascarados
--    (o resto igual a 20261127170000_recusa_sem_o_dado_e_anual_so_com_valor.sql, do ramo do bloco 14)
-- ---------------------------------------------------------------------
create or replace function interno.registrar_auditoria()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_antes   jsonb;
  v_depois  jsonb;
  v_campo   text;
  v_campos  text[];
begin
  if tg_op in ('UPDATE', 'DELETE') then
    v_antes := to_jsonb(old);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    v_depois := to_jsonb(new);
  end if;

  -- Não registra UPDATE que não mudou nada (além do carimbo atualizado_em)
  if tg_op = 'UPDATE' and (v_antes - 'atualizado_em') = (v_depois - 'atualizado_em') then
    return null;
  end if;

  -- Dado pessoal e segredo não vão em claro: a auditoria mostra que mudou, não o valor
  v_campos := case tg_table_name
    -- o CPF e a filiação (revisão da Fase 3)
    when 'pessoas' then array['cpf', 'nome_pai', 'nome_mae']
    -- o pedido de correção do CPF e da filiação: o dado de hoje, o pedido, a frase com os dois (S9-03) e o motivo da
    -- recusa, que pode repetir o dado (I-1 do portão)
    when 'pedidos_correcao' then
      case when coalesce(v_depois ->> 'campo', '') in ('cpf', 'nome_mae', 'nome_pai')
             or coalesce(v_antes ->> 'campo', '') in ('cpf', 'nome_mae', 'nome_pai')
           then array['valor_atual', 'valor_pedido', 'texto', 'resposta'] end
    -- o endereço e as duas chaves do aviso no aparelho (S9-13)
    when 'inscricoes_push' then array['endpoint', 'p256dh', 'auth']
    -- os pedidos do titular: o que excluir, o motivo da retirada e a resposta (termo-lgpd-3)
    when 'pedidos_titular' then array['texto', 'resposta']
  end;
  if v_campos is not null then
    foreach v_campo in array v_campos loop
      if v_depois ->> v_campo is not null then
        v_depois := jsonb_set(v_depois, array[v_campo], to_jsonb(
          case when tg_op = 'UPDATE' and (v_antes ->> v_campo) is distinct from (v_depois ->> v_campo)
               then '(protegido — alterado)' else '(protegido)' end));
      end if;
      if v_antes ->> v_campo is not null then
        v_antes := jsonb_set(v_antes, array[v_campo], to_jsonb('(protegido)'::text));
      end if;
    end loop;
  end if;

  -- O segredo da portaria nunca vai para a auditoria: com ele, refaz-se o código de qualquer minuto
  if tg_table_name = 'encontro_portarias' then
    if v_depois ? 'segredo' then
      v_depois := jsonb_set(v_depois, '{segredo}', to_jsonb('(protegido)'::text));
    end if;
    if v_antes ? 'segredo' then
      v_antes := jsonb_set(v_antes, '{segredo}', to_jsonb('(protegido)'::text));
    end if;
  end if;

  insert into public.auditoria (tabela, registro_id, operacao, dados_antes, dados_depois, usuario_id)
  values (tg_table_name, coalesce(v_depois ->> 'id', v_antes ->> 'id'), tg_op, v_antes, v_depois, auth.uid());

  return null;
end;
$$;

comment on function interno.registrar_auditoria() is
  'Gatilho da auditoria (toda tabela, por interno.aplicar_padroes). Mascara o CPF e a filiação (pessoas e os pedidos de '
  'correção desses campos, com o motivo da recusa), as chaves do aviso no aparelho (inscricoes_push), o segredo da '
  'portaria e o texto e a resposta dos pedidos do titular (28/11/2026).';


-- ---------------------------------------------------------------------
-- 4. Funções pela API e permissões
-- ---------------------------------------------------------------------
create function public.adiar_termo(p_termo_id uuid)
returns date language sql security invoker set search_path = '' as $$ select interno.adiar_termo(p_termo_id); $$;
create function public.pedir_retirada(p_motivo text, p_entendi boolean)
returns uuid language sql security invoker set search_path = '' as $$ select interno.pedir_retirada(p_motivo, p_entendi); $$;
create function public.minha_retirada()
returns jsonb language sql stable security invoker set search_path = '' as $$ select interno.minha_retirada(); $$;

revoke all on function interno.proteger_adiamento() from public;
revoke all on function interno.prazo_para_adiar(uuid, date, uuid) from public;
revoke all on function interno.valor_em_aberto(uuid) from public;
revoke all on function interno.quem_responde_ao_titular() from public;
revoke all on function interno.adiar_termo(uuid) from public;
revoke all on function interno.pedir_retirada(text, boolean) from public;
revoke all on function interno.minha_retirada() from public;
grant execute on function interno.adiar_termo(uuid) to authenticated;
grant execute on function interno.pedir_retirada(text, boolean) to authenticated;
grant execute on function interno.minha_retirada() to authenticated;

revoke all on function public.adiar_termo(uuid) from public, anon;
revoke all on function public.pedir_retirada(text, boolean) from public, anon;
revoke all on function public.minha_retirada() from public, anon;
grant execute on function public.adiar_termo(uuid) to authenticated;
grant execute on function public.pedir_retirada(text, boolean) to authenticated;
grant execute on function public.minha_retirada() to authenticated;

-- O adiamento: cada um lê o seu (e a secretaria e a presidência, todos); gravar, só pela função
revoke all on public.termo_adiamentos from anon, authenticated;
grant select on public.termo_adiamentos to authenticated;
alter table public.termo_adiamentos enable row level security;
create policy "adiamentos do termo: cada um os seus; a secretaria e a presidência, todos"
  on public.termo_adiamentos for select to authenticated
  using (pessoa_id = (select interno.minha_pessoa_id()) or (select interno.tenho_perfil('secretaria', 'presidencia')));
