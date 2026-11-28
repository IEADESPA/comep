-- =====================================================================
-- Lançamento de 03/12/2026 — Ministros e inscrições (revisão do módulo 6, S6-01)
--
-- O que a secretaria já conferiu no pedido de associação não muda sem voltar para a análise.
--
-- 1. Com o pedido devolvido ("pendência"), o candidato pode alterar o pedido sem reenviar. A troca do que estava
--    aprovado (a igreja e o título, a foto, o comprovante) volta o item para a análise NA HORA da alteração, e não só
--    na atualização do reenvio. O recusado continua voltando para a análise no reenvio.
--    Vale só para o que o próprio candidato muda: a secretaria acertando o pedido (por exemplo, escolhendo a igreja
--    cadastrada ao mandar para a AGO) não desfaz a conferência dela.
-- 2. O nome e o telefone ficam em "pessoas", fora do pedido. Mudados pela própria pessoa com o pedido aberto, o item
--    "Dados pessoais" volta para a análise. Com o pedido já na assembleia, a pessoa não os muda por conta própria
--    (a secretaria muda): a assembleia decide sobre os dados que a secretaria conferiu.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. O pedido: a comparação vale em toda alteração do candidato com o pedido devolvido
-- ---------------------------------------------------------------------
create or replace function interno.itens_voltam_para_analise()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_do_candidato boolean := new.pessoa_id = (select interno.minha_pessoa_id());
  v_reenvio      boolean := new.situacao = 'enviado' and old.situacao = 'pendencia';
begin
  if old.situacao = 'pendencia' and (v_do_candidato or v_reenvio) then
    update public.pedidos_associacao_itens
    set situacao = 'analise', motivo = null, conferido_por = null, conferido_em = null
    where pedido_id = new.id
      and situacao <> 'analise'
      and (
        (v_reenvio and situacao = 'recusado')
        or (item = 'foto' and new.foto_caminho is distinct from old.foto_caminho)
        or (item = 'comprovante' and new.comprovante_caminho is distinct from old.comprovante_caminho)
        or (item = 'igreja_titulo' and (
              new.titulo_id, new.titulo_desde, new.igreja_id, new.igreja_informada, new.denominacao_informada,
              new.funcao, new.pastor_presidente
            ) is distinct from (
              old.titulo_id, old.titulo_desde, old.igreja_id, old.igreja_informada, old.denominacao_informada,
              old.funcao, old.pastor_presidente
            ))
      );
  end if;
  return new;
end;
$$;
comment on function interno.itens_voltam_para_analise() is
  'Pedido devolvido: o que o candidato muda volta para a análise na hora; no reenvio, o recusado também (S6-01).';


-- ---------------------------------------------------------------------
-- 2. O nome e o telefone, mudados pela própria pessoa com o pedido aberto
-- ---------------------------------------------------------------------
create function interno.dados_pessoais_voltam_para_analise()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pedido_id uuid;
  v_situacao  public.situacao_pedido;
begin
  if (new.nome, new.telefone) is not distinct from (old.nome, old.telefone) then
    return new;
  end if;
  -- só a mudança feita pela própria pessoa (a secretaria e a presidência corrigem sem desfazer a conferência)
  if new.usuario_id is null or new.usuario_id is distinct from (select auth.uid()) then
    return new;
  end if;

  select p.id, p.situacao into v_pedido_id, v_situacao
  from public.pedidos_associacao p
  where p.pessoa_id = new.id
    and p.arquivado_em is null
    and p.situacao in ('enviado', 'pendencia', 'aguardando_assembleia')
  limit 1;
  if v_pedido_id is null then
    return new;
  end if;

  if v_situacao = 'aguardando_assembleia' then
    raise exception 'O seu pedido de associação já foi para a assembleia: para mudar o nome ou o telefone agora, fale com a secretaria.'
      using errcode = 'P0001';
  end if;

  update public.pedidos_associacao_itens
  set situacao = 'analise', motivo = null, conferido_por = null, conferido_em = null
  where pedido_id = v_pedido_id and item = 'dados_pessoais' and situacao = 'aprovado';
  return new;
end;
$$;
comment on function interno.dados_pessoais_voltam_para_analise() is
  'O nome ou o telefone mudados pela própria pessoa com o pedido aberto: "Dados pessoais" volta para a análise; na assembleia, não muda (S6-01).';

create trigger dados_pessoais_voltam_para_analise
  after update of nome, telefone on public.pessoas
  for each row execute function interno.dados_pessoais_voltam_para_analise();

revoke all on function interno.dados_pessoais_voltam_para_analise() from public;
