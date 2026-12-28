-- =====================================================================
-- QUEM PRESIDE A IGREJA: A MESMA PENDÊNCIA NA ATA DA DIRETORIA TODA (issue #254)
--
-- Até aqui só a eleição parcial abria a pendência "Quem preside a igreja?" (#160, 20261221160000). Decisão da coordenação do
-- projeto de 22/12/2026: a ata da diretoria toda também. Quando ela é conferida (pela página ou lançada já conferida):
--   * traz outro presidente: a pendência abre, com o prazo de 7 dias da posse, ou atualiza a que já está aberta;
--   * traz como presidente, ligado ao cadastro, quem já tem o acesso: a pendência aberta fecha como "continua", se quem
--     conferiu a ata é outra pessoa (ninguém confirma o próprio acesso).
-- O acesso de presidente NUNCA muda aqui: só a secretaria ou a presidência o passam, como antes. As respostas são as da #160.
--
-- O que a decisão não diz fica como estava, sem abrir nem fechar: a ata sem cargo de presidente; a que traz o nome igual ao do
-- cadastro escrito à mão, sem a ligação; a igreja sem ninguém com o acesso (R4a da #160); a ata vencida ou mais antiga que
-- outra em vigor. O mandato que ainda não começou abre, mas não fecha a pendência de hoje.
--
-- A eleição parcial não muda: interno.efeitos_da_parcial e interno.acesso_na_parcial são as mesmas. Nenhum dado existente muda.
-- As funções daqui já levam o fuso de Parauapebas junto do caminho (issue #209). A volta está no plano de volta do PR.
-- O teste: testes/banco/quem_preside.test.ts.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. Abrir a pendência: a conta do "Filho", "Júnior" e "Neto" pela parcial é só da parcial
-- ---------------------------------------------------------------------
-- A de 20261221160000, igual, com uma diferença: interno.acesso_na_parcial só é consultada na eleição parcial.
create or replace function interno.abrir_duvida_quem_preside(p_doc public.igreja_documentos, p_mudanca jsonb)
returns void
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_posse date := coalesce((p_mudanca ->> 'posse')::date, p_doc.valido_de);
begin
  if p_mudanca ->> 'efeito' is distinct from 'duvida'
     or (p_doc.recompoe_id is not null and interno.acesso_na_parcial(p_doc, true) is null) then
    return;
  end if;
  insert into public.duvidas_quem_preside as d (igreja_id, documento_id, quem_tem_id, eleito_nome, eleito_id, cargo, posse, prazo)
  values (p_doc.igreja_id, p_doc.id, (p_mudanca ->> 'de_id')::uuid, p_mudanca ->> 'para', (p_mudanca ->> 'para_id')::uuid,
          p_mudanca ->> 'cargo', v_posse, v_posse + 7)
  on conflict (igreja_id) where acertada_em is null do update
  -- a mesma igreja com outra ata em dúvida: quem acerta confere a de posse mais nova, no prazo que vence antes
  set (documento_id, quem_tem_id, eleito_nome, eleito_id, cargo, posse) = (
        select n.documento_id, n.quem_tem_id, n.eleito_nome, n.eleito_id, n.cargo, n.posse
        from (values (excluded.documento_id, excluded.quem_tem_id, excluded.eleito_nome, excluded.eleito_id, excluded.cargo, excluded.posse, 1),
                     (d.documento_id, d.quem_tem_id, d.eleito_nome, d.eleito_id, d.cargo, d.posse, 2))
             as n(documento_id, quem_tem_id, eleito_nome, eleito_id, cargo, posse, vez)
        order by n.posse desc, n.vez limit 1),
      prazo = least(d.prazo, excluded.prazo);
end;
$$;
comment on function interno.abrir_duvida_quem_preside(public.igreja_documentos, jsonb) is
  'Abre a pendência "Quem preside a igreja?" da ata conferida em dúvida, a parcial (#160) ou a da diretoria toda (#254): prazo de 7 dias da posse; uma por igreja (a seguinte atualiza a aberta).';


-- ---------------------------------------------------------------------
-- 2. O que a ata da diretoria toda diz de quem preside
-- ---------------------------------------------------------------------
create function interno.conferir_quem_preside(p_doc public.igreja_documentos)
returns void
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_atual uuid;                         -- quem tem o acesso de presidente da igreja
  v_nome text;
  v_outro public.igreja_diretoria;      -- o primeiro cargo de presidente que não é dele
  v_posse date;                         -- a posse dele como presidente nesta ata
begin
  if p_doc.tipo <> 'ata_diretoria' or p_doc.recompoe_id is not null or p_doc.situacao <> 'conferido'
     or p_doc.valido_ate < current_date then
    return;
  end if;

  -- Uma ata por vez em cada igreja, e nunca junto com a troca do presidente na ficha do ministro: quem chega depois espera
  -- e lê o que ficou (cada consulta daqui para baixo vê o que já foi gravado).
  perform 1 from public.vinculos_igreja v
  where v.igreja_id = p_doc.igreja_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null
  for no key update;
  select v.pessoa_id, p.nome into v_atual, v_nome
  from public.vinculos_igreja v join public.pessoas p on p.id = v.pessoa_id
  where v.igreja_id = p_doc.igreja_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null
  limit 1;
  if v_atual is null then
    return;
  end if;

  -- a ata de uma diretoria mais nova já está em vigor: esta não diz quem preside hoje
  if exists (select 1 from public.igreja_documentos o
             where o.igreja_id = p_doc.igreja_id and o.tipo = 'ata_diretoria' and o.recompoe_id is null
               and o.situacao = 'conferido' and o.arquivado_em is null
               and o.valido_de > p_doc.valido_de and current_date between o.valido_de and o.valido_ate) then
    return;
  end if;

  select g.* into v_outro
  from public.igreja_diretoria g
  where g.documento_id = p_doc.id and g.arquivado_em is null and coalesce(g.conferencia, 'conferido') = 'conferido'
    and interno.cargo_de_presidente(g.cargo)
    and g.pessoa_id is distinct from v_atual
    -- o nome igual ao do cadastro, só sem a ligação, não é outro presidente (nem confirma que é ele)
    and (g.pessoa_id is not null or interno.partes_do_nome(g.nome) <> interno.partes_do_nome(v_nome))
  order by g.ordem limit 1;
  if found then
    perform interno.abrir_duvida_quem_preside(p_doc, jsonb_build_object(
      'efeito', 'duvida', 'de_id', v_atual, 'para', v_outro.nome, 'para_id', v_outro.pessoa_id, 'cargo', v_outro.cargo, 'posse', v_outro.inicio));
    return;
  end if;

  select max(g.inicio) into v_posse
  from public.igreja_diretoria g
  where g.documento_id = p_doc.id and g.arquivado_em is null and coalesce(g.conferencia, 'conferido') = 'conferido'
    and interno.cargo_de_presidente(g.cargo) and g.pessoa_id = v_atual;
  -- ninguém confirma o próprio acesso; e a ata só responde a dúvida de uma posse que não é mais nova que a dela
  if v_posse <= current_date and p_doc.conferido_por <> v_atual then
    update public.duvidas_quem_preside
    set acerto = 'continua', acertada_em = now(), acertada_por = p_doc.conferido_por,
        motivo_acerto = 'Pela ata nova da diretoria, conferida em ' || to_char(p_doc.conferido_em, 'DD/MM/YYYY') || '.'
    where igreja_id = p_doc.igreja_id and acertada_em is null and quem_tem_id = v_atual and posse <= v_posse;
  end if;
end;
$$;
comment on function interno.conferir_quem_preside(public.igreja_documentos) is
  'A ata da diretoria toda conferida (#254): com outro presidente, abre a pendência "Quem preside a igreja?"; com quem já tem o acesso, ligado ao cadastro e conferida por outra pessoa, fecha a aberta. O acesso não muda.';
revoke all on function interno.conferir_quem_preside(public.igreja_documentos) from public;

-- A de 20261126150000, igual, com a chamada no fim. Conferir e lançar já conferido passam por ela.
create or replace function interno.efeitos_do_documento(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_doc public.igreja_documentos;
begin
  select * into v_doc from public.igreja_documentos where id = p_id;
  if not found or v_doc.situacao <> 'conferido' then
    return;
  end if;
  if v_doc.tipo = 'cartao_cnpj' and v_doc.natureza is not null then
    update public.igrejas set natureza_juridica = v_doc.natureza
    where id = v_doc.igreja_id and cadastro <> 'sem_registro' and natureza_juridica is distinct from v_doc.natureza;
  end if;
  perform interno.conferir_quem_preside(v_doc);
end;
$$;


-- ---------------------------------------------------------------------
-- 3. A lista diz de que ata é a dúvida
-- ---------------------------------------------------------------------
-- A de 20261221160000, igual, com a coluna `parcial` no fim (o Início e a ficha dizem "a eleição parcial" ou "a ata da
-- diretoria"). A coluna nova pede apagar e criar de novo; as permissões são as mesmas.
drop function public.listar_duvidas_quem_preside(uuid);
drop function interno.listar_duvidas_quem_preside(uuid);

create function interno.listar_duvidas_quem_preside(p_igreja_id uuid)
returns table (id uuid, documento_id uuid, igreja_id uuid, igreja text, cargo text, eleito text, eleito_ligado boolean, posse date, prazo date,
               conferida_em date, quem_tem_id uuid, quem_tem text, quem_tem_numero integer, parcial boolean)
language plpgsql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
#variable_conflict use_column
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência do COMEP veem quem preside as igrejas.' using errcode = '42501';
  end if;
  return query
  select d.id, d.documento_id, d.igreja_id, i.nome, d.cargo, d.eleito_nome, d.eleito_id is not null, d.posse, d.prazo,
         (coalesce(doc.conferido_em, d.criado_em) at time zone 'America/Belem')::date,
         d.quem_tem_id, p.nome, a.numero_registro, doc.recompoe_id is not null
  from public.duvidas_quem_preside d
  join public.igrejas i on i.id = d.igreja_id
  join public.igreja_documentos doc on doc.id = d.documento_id
  join public.pessoas p on p.id = d.quem_tem_id
  left join public.associados a on a.pessoa_id = d.quem_tem_id
  where d.acertada_em is null and i.arquivado_em is null and (p_igreja_id is null or d.igreja_id = p_igreja_id)
  order by d.prazo, i.nome;
end;
$$;
comment on function interno.listar_duvidas_quem_preside(uuid) is
  'As pendências "Quem preside a igreja?" abertas (de uma igreja, ou de todas), em ordem de prazo: secretaria e presidência.';

create function public.listar_duvidas_quem_preside(p_igreja_id uuid default null)
returns table (id uuid, documento_id uuid, igreja_id uuid, igreja text, cargo text, eleito text, eleito_ligado boolean, posse date, prazo date,
               conferida_em date, quem_tem_id uuid, quem_tem text, quem_tem_numero integer, parcial boolean)
language sql stable security invoker set search_path = '' set timezone to 'America/Belem' as $$
  select * from interno.listar_duvidas_quem_preside(p_igreja_id);
$$;

revoke all on function interno.listar_duvidas_quem_preside(uuid) from public;
grant execute on function interno.listar_duvidas_quem_preside(uuid) to authenticated;
revoke all on function public.listar_duvidas_quem_preside(uuid) from public, anon;
grant execute on function public.listar_duvidas_quem_preside(uuid) to authenticated;


-- ---------------------------------------------------------------------
-- 4. O que a tabela guarda agora
-- ---------------------------------------------------------------------
comment on table public.duvidas_quem_preside is
  'A dúvida sobre quem preside a igreja (a ata conferida, da eleição parcial ou da diretoria toda, não deixa claro): a pendência da secretaria e da presidência (#160 e #254).';
comment on column public.duvidas_quem_preside.cargo is 'O cargo do eleito, como a ata escreve.';
comment on column public.duvidas_quem_preside.prazo is 'Acertar até: 7 dias depois da posse (R2); com mais de uma ata em dúvida, o que vence antes. Passado o prazo, nada muda sozinho (R1).';
