-- =====================================================================
-- Retirar o consentimento: o "desistiu" e os perfis de acesso (decisões de 28/11/2026, sobre a rodada 38, termo-lgpd-3)
--
--   1. "A pessoa desistiu" passa a ser a situação própria `desistiu`, só da retirada: a pessoa vê "Você desistiu do
--      pedido", e não "Não atendido". A exclusão que não dá para atender continua `recusado`. As retiradas fechadas
--      antes como `recusado` (só no banco de teste) passam a `desistiu`.
--   2. A retirada atendida tira os perfis de acesso da pessoa, associada ou não (uma funcionária da secretaria, por
--      exemplo), com o motivo na própria linha (`motivo_retirada`) e, por ela, na auditoria. Os perfis saem ANTES do
--      desligamento, para levar este motivo (e não o da saída do COMEP). O Administrador técnico fica: só a IEADESPA,
--      que cuida do banco, tira esse perfil (20261128101500, do ramo dos Perfis de acesso).
--
-- A coluna `motivo_retirada` é da 20261127160000 (Perfis de acesso dados à mão), que também a esconde da API. Aqui
-- ela é criada só se ainda não existir, com a mesma regra, para este ramo valer sozinho. Com as duas na main, a de
-- 20261127160000 roda antes e esta não faz nada.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. A situação `desistiu`, só da retirada
-- ---------------------------------------------------------------------
alter table public.pedidos_titular drop constraint pedidos_titular_situacao_check;
alter table public.pedidos_titular add constraint pedidos_titular_situacao_check
  check (situacao in ('pendente', 'atendido', 'recusado', 'desistiu'));
alter table public.pedidos_titular add constraint pedidos_titular_desistiu_so_na_retirada
  check (situacao <> 'desistiu' or tipo = 'retirada');

update public.pedidos_titular
set situacao = 'desistiu'
where tipo = 'retirada' and situacao = 'recusado';


-- ---------------------------------------------------------------------
-- 2. O motivo de tirar o perfil (se a 20261127160000 ainda não criou)
-- ---------------------------------------------------------------------
alter table public.perfis_acesso
  add column if not exists motivo_retirada text check (motivo_retirada is null or length(trim(motivo_retirada)) between 3 and 500);


-- ---------------------------------------------------------------------
-- 3. Responder o pedido do titular
--    (igual a 20261128090000_termo_adiar_e_retirar.sql, com o `desistiu` e os perfis)
-- ---------------------------------------------------------------------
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
  v_situacao := case when coalesce(p_atendido, false) then 'atendido' else 'recusado' end;
  if v_pedido.tipo = 'retirada' then
    -- as mesmas regras do desligamento registrado pela diretoria
    if v_pedido.pessoa_id = v_eu then
      raise exception 'Ninguém responde o próprio pedido: peça a outra pessoa da diretoria.' using errcode = '42501';
    end if;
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
