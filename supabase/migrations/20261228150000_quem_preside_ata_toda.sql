-- =====================================================================
-- QUEM PRESIDE A IGREJA: A MESMA PENDÊNCIA NA ATA DA DIRETORIA TODA (issue #254)
--
-- Até aqui só a eleição parcial abria a pendência "Quem preside a igreja?" (#160, 20261221160000). Decisão da coordenação do
-- projeto de 22/12/2026: a ata da diretoria toda também. Quando ela é conferida (pela página ou lançada já conferida):
--   * traz outro presidente: a pendência abre, com o prazo de 7 dias da posse, ou atualiza a que já está aberta;
--   * traz como presidente, ligado ao cadastro, quem já tem o acesso: a pendência aberta fecha como "continua", se quem
--     conferiu a ata é outra pessoa (ninguém confirma o próprio acesso);
--   * não traz ninguém como presidente, e quem tem o acesso não aparece nela em cargo nenhum: a pendência abre também, sem nome
--     de eleito (decisão da coordenação de 29/12/2026).
-- O acesso de presidente NUNCA muda aqui: só a secretaria ou a presidência o passam, como antes. As respostas são as da #160.
--
-- Abrir nunca muda acesso; não abrir pode esconder uma troca. Por isso (portão de 28/12/2026):
--   * o cargo escrito de outro jeito ("Presidente e Pastor Titular", "Presidente em exercício") também abre, mas não fecha
--     (interno.pode_ser_cargo_de_presidente; interno.cargo_de_presidente, que decide o acesso e a validade, não muda);
--   * a ata do mandato que ainda vai começar é conferida no dia da posse, com quem tem o acesso nesse dia, por uma rotina da
--     madrugada: antes da posse não há pergunta, e nenhuma resposta dada cedo esconde a troca;
--   * a ata não fecha a dúvida que chegou depois de ela ser conferida (reconferência de 29/12/2026): fica para a secretaria.
--
-- Não abrem nem fecham (as duas primeiras, decisões da coordenação de 29/12/2026): a ata que traz como presidente o nome igual ao
-- do cadastro escrito à mão, sem a ligação; a igreja sem ninguém com o acesso (R4a da #160); a ata vencida ou mais antiga que
-- outra em vigor.
--
-- A eleição parcial não muda: interno.efeitos_da_parcial e interno.acesso_na_parcial são as mesmas. Nenhum dado existente muda.
-- As funções daqui já levam o fuso de Parauapebas junto do caminho (issue #209). A volta está no plano de volta do PR.
-- O teste: testes/banco/quem_preside.test.ts.
-- =====================================================================

-- Com uma das tabelas ocupada, desiste em 5 s sem mudar nada, em vez de esperar segurando as outras pessoas; é só repetir
set local lock_timeout = '5s';


-- ---------------------------------------------------------------------
-- 1. Abrir a pendência: a conta do "Filho", "Júnior" e "Neto" pela parcial é só da parcial
-- ---------------------------------------------------------------------
-- A ata sem ninguém como presidente não tem eleito: o nome e o cargo ficam vazios, os dois juntos
alter table public.duvidas_quem_preside
  alter column eleito_nome drop not null,
  alter column cargo drop not null,
  add constraint duvidas_quem_preside_eleito check ((eleito_nome is null) = (cargo is null) and (eleito_nome is not null or eleito_id is null));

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
-- O cargo pode ser o de presidente, escrito de outro jeito? Só para ABRIR a pergunta. Sai do texto o "presidente" que não é o da
-- igreja (os cinco casos abaixo); se ainda sobra um, pode ser. O engano só abre uma pergunta a mais.
create function interno.pode_ser_cargo_de_presidente(p_cargo text)
returns boolean
language sql
immutable
set search_path = ''
set timezone to 'America/Belem'
as $$
  select coalesce(interno.cargo_de_presidente(p_cargo) or
    regexp_replace(
      regexp_replace(lower(regexp_replace(normalize(p_cargo, NFD), '[\u0300-\u036f]', '', 'g')), '[^a-z0-9]+', ' ', 'g'),
      -- o vice, o ex-presidente e quem trabalha para o presidente
      '\m(vice|ex|antig[oa]|(suplente|assessora?|auxiliar|assistente|secretari[oa]) d[aeo]) ((pastora?|pra?|diretora?) )?pres(id(ent[ea])?)?\M'
      -- o título de honra e o suplente
      || '|\mpres(id(ent[ea])?)? (de honra|honorari[oa]|emerit[oa]|jubilad[oa]|suplente)\M'
      -- o conselho fiscal
      || '|\mpres(id(ent[ea])?)? (d[aeo] )?cons(elho)? fiscal\M|\mcons(elho)? fiscal (d[aeo] )?pres(id(ent[ea])?)?\M'
      -- a comissão eleitoral e a comissão de alguma coisa (a "Comissão Executiva" pode ser a diretoria)
      || '|\mpres(id(ent[ea])?)? (d[aeo] )?comissao (eleitoral|de|d[ao]s?)\M'
      -- o grupo da igreja: a mocidade, as senhoras, o departamento, o círculo de oração, o coral
      || '|\mpres(id(ent[ea])?)? (d[aeo]s? )?(departamento|circulo de oracao|coral)\M'
      || '|\mpres(id(ent[ea])?)? (d[aeo]s? )?((associacao|uniao|grupo|ministerio|sociedade) (d[aeo]s? )?)?'
      || '(mocidade|juventude|jovens|adolescentes|criancas|senhoras|mulheres|irmas|varoes|homens|casais|feminin[oa]|masculin[oa])\M',
      ' ', 'g') ~ '\mpres(id(ent[ea])?)?\M',
    false);
$$;
comment on function interno.pode_ser_cargo_de_presidente(text) is
  'O cargo da ata pode ser o de presidente da igreja, também de nome composto (#254). Só serve para abrir a pergunta "Quem preside a igreja?"; quem decide acesso, validade e o fechar é interno.cargo_de_presidente.';
revoke all on function interno.pode_ser_cargo_de_presidente(text) from public;

-- A ata do mandato que ainda vai começar espera o dia da posse
alter table public.igreja_documentos add column conferir_quem_preside_em date;
comment on column public.igreja_documentos.conferir_quem_preside_em is
  'A ata da diretoria toda conferida antes da posse do presidente (sem presidente nela, do começo do mandato): o dia da posse, em que a rotina interno.conferir_quem_preside_na_posse confere quem preside (#254). Nulo: nada a esperar.';
create index igreja_documentos_posse_a_conferir on public.igreja_documentos (conferir_quem_preside_em) where conferir_quem_preside_em is not null;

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
  v_espera date;                        -- a próxima posse de presidente desta ata, ainda por vir
  v_ninguem boolean;                    -- a ata não traz ninguém como presidente, nem com a posse por vir
  v_outro public.igreja_diretoria;      -- o cargo de presidente que não é dele
  v_posse date;                         -- a posse dele como presidente nesta ata
begin
  if p_doc.tipo <> 'ata_diretoria' or p_doc.recompoe_id is not null or p_doc.situacao <> 'conferido' then
    return;
  end if;
  -- a posse que ainda vem fica para o dia dela; hoje, valem só os cargos já empossados
  select min(coalesce(g.inicio, p_doc.valido_de)) filter (where coalesce(g.inicio, p_doc.valido_de) > current_date), count(*) = 0
    into v_espera, v_ninguem
  from public.igreja_diretoria g
  where g.documento_id = p_doc.id and g.arquivado_em is null and coalesce(g.conferencia, 'conferido') = 'conferido'
    and interno.pode_ser_cargo_de_presidente(g.cargo);
  -- sem ninguém como presidente, o dia é o do começo do mandato
  if v_ninguem and p_doc.valido_de > current_date then
    v_espera := p_doc.valido_de;
  end if;
  update public.igreja_documentos set conferir_quem_preside_em = v_espera
  where id = p_doc.id and conferir_quem_preside_em is distinct from v_espera;
  if p_doc.valido_ate < current_date then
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

  -- Ninguém como presidente: a dúvida é só quando quem tem o acesso não está na ata em cargo nenhum. Só dão certeza de que é ele a
  -- ligação com o cadastro e o nome igual ao do cadastro; o nome abreviado, ou o igual ligado a outra pessoa, não: abre.
  if v_ninguem then
    if v_espera is null and not exists (
         select 1 from public.igreja_diretoria g
         where g.documento_id = p_doc.id and g.arquivado_em is null and coalesce(g.conferencia, 'conferido') = 'conferido'
           and (g.pessoa_id = v_atual or (g.pessoa_id is null and interno.partes_do_nome(g.nome) = interno.partes_do_nome(v_nome)))) then
      perform interno.abrir_duvida_quem_preside(p_doc, jsonb_build_object('efeito', 'duvida', 'de_id', v_atual));
    end if;
    return;
  end if;

  select g.* into v_outro
  from public.igreja_diretoria g
  where g.documento_id = p_doc.id and g.arquivado_em is null and coalesce(g.conferencia, 'conferido') = 'conferido'
    and coalesce(g.inicio, p_doc.valido_de) <= current_date
    and interno.pode_ser_cargo_de_presidente(g.cargo)
    and g.pessoa_id is distinct from v_atual
    -- o nome igual ao do cadastro, só sem a ligação, não é outro presidente (nem confirma que é ele)
    and (g.pessoa_id is not null or interno.partes_do_nome(g.nome) <> interno.partes_do_nome(v_nome))
  -- o cargo escrito como presidente antes do de nome composto; com dois, quem tomou posse por último
  order by interno.cargo_de_presidente(g.cargo) desc, coalesce(g.inicio, p_doc.valido_de) desc, g.ordem limit 1;
  if found then
    perform interno.abrir_duvida_quem_preside(p_doc, jsonb_build_object(
      'efeito', 'duvida', 'de_id', v_atual, 'para', v_outro.nome, 'para_id', v_outro.pessoa_id, 'cargo', v_outro.cargo, 'posse', v_outro.inicio));
    return;
  end if;

  select max(g.inicio) into v_posse
  from public.igreja_diretoria g
  where g.documento_id = p_doc.id and g.arquivado_em is null and coalesce(g.conferencia, 'conferido') = 'conferido'
    and g.inicio <= current_date and interno.cargo_de_presidente(g.cargo) and g.pessoa_id = v_atual;
  -- Ninguém confirma o próprio acesso. E a ata só responde a dúvida de uma posse que não é mais nova que a dela, e que já estava assim
  -- quando a ata foi conferida: a que nasceu ou mudou depois, enquanto a ata esperava a posse, fica para a secretaria. Pela rotina,
  -- ninguém respondeu no dia: acertada_por fica vazio, e o motivo diz de que ata veio.
  if v_posse is not null and p_doc.conferido_por <> v_atual then
    update public.duvidas_quem_preside
    set acerto = 'continua', acertada_em = now(),
        acertada_por = case when p_doc.conferir_quem_preside_em is null then p_doc.conferido_por end,
        motivo_acerto = case when p_doc.conferir_quem_preside_em is null
          then 'Pela ata nova da diretoria, conferida em ' || to_char(p_doc.conferido_em, 'DD/MM/YYYY') || '.'
          else 'Pela rotina do dia da posse: a ata da diretoria conferida em ' || to_char(p_doc.conferido_em, 'DD/MM/YYYY')
            || ', com posse em ' || to_char(v_posse, 'DD/MM/YYYY') || ', confirma quem já tinha o acesso.' end
    where igreja_id = p_doc.igreja_id and acertada_em is null and quem_tem_id = v_atual and posse <= v_posse
      and atualizado_em <= p_doc.conferido_em;
  end if;
end;
$$;
comment on function interno.conferir_quem_preside(public.igreja_documentos) is
  'A ata da diretoria toda conferida (#254): com outro presidente, ou sem presidente e sem quem tem o acesso, abre a pendência "Quem preside a igreja?"; com quem já tem o acesso, ligado ao cadastro e conferida por outra pessoa, fecha a que já estava aberta. O acesso não muda.';
revoke all on function interno.conferir_quem_preside(public.igreja_documentos) from public;

-- A rotina da madrugada: a ata que esperava a posse. Uma igreja por subtransação: a falha de uma não para as outras, e a ata dela
-- continua esperando a noite seguinte. Conferida, a ata deixa de esperar (interno.conferir_quem_preside). A falha avisa o
-- administrador técnico e a secretaria, uma vez por dia, só com o número, como nas rotinas das cobranças e das isenções.
create function interno.conferir_quem_preside_na_posse()
returns integer
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_doc public.igreja_documentos;
  v_conferidas integer := 0;
  v_falharam   integer := 0;
begin
  for v_doc in
    select * from public.igreja_documentos d
    where d.conferir_quem_preside_em <= current_date and d.arquivado_em is null
    order by d.conferido_em, d.id
  loop
    begin
      perform interno.conferir_quem_preside(v_doc);
      v_conferidas := v_conferidas + 1;
    exception when others then
      -- só o código e a ata, no registro do servidor: a mensagem do erro pode trazer dado
      raise warning 'comep: quem preside, na posse, falhou na ata % (SQLSTATE %)', v_doc.id, sqlstate;
      v_falharam := v_falharam + 1;
    end;
  end loop;
  if v_falharam > 0 then
    begin
      perform interno.notificar(
        interno.pessoas_com_perfil(array['admin_tecnico']::public.perfil_acesso[])
          || interno.pessoas_com_perfil_ou_cargo(array['secretaria']::public.perfil_acesso[]),
        'recado', 'A conferência de quem preside falhou',
        'No dia da posse, o sistema confere pela ata da diretoria quem preside a igreja. Hoje, isso falhou com '
          || v_falharam || case when v_falharam = 1 then ' ata' else ' atas' end
          || '. Ele tenta de novo na próxima madrugada. O administrador técnico confere o erro; enquanto isso, a pergunta '
          || '"Quem preside a igreja?" pode não ter aparecido.',
        '/igrejas/lista', 'quem-preside-falhou:' || to_char(current_date, 'YYYY-MM-DD'));
    exception when others then
      -- o que a rotina conferiu fica: só o aviso se perde
      raise warning 'comep: o aviso da falha de quem preside não saiu (SQLSTATE %)', sqlstate;
    end;
  end if;
  return v_conferidas;
end;
$$;
comment on function interno.conferir_quem_preside_na_posse() is
  'A rotina diária que confere, no dia da posse, quem preside pela ata da diretoria toda conferida antes dela (#254). Devolve quantas atas conferiu; a falha avisa.';
revoke all on function interno.conferir_quem_preside_na_posse() from public;
-- Todo dia às 02h40 de Parauapebas (05h40 UTC). Desligar na hora: select cron.unschedule('quem-preside-na-posse');
select interno.agendar_rotina('quem-preside-na-posse', '40 5 * * *', 'select interno.conferir_quem_preside_na_posse()');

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
-- 4. A recusa de quem confirma o que não viu fala das duas atas
-- ---------------------------------------------------------------------
-- A de 20261221160000, igual, com uma diferença: "Chegou outra ata" no lugar de "Chegou outra eleição parcial".
create or replace function interno.continua_quem_preside(p_id uuid, p_documento_id uuid, p_como text)
returns void
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_como text := nullif(interno.sem_invisiveis(p_como), '');
begin
  if (select interno.minha_pessoa_id()) is null or not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência do COMEP acertam quem preside a igreja.' using errcode = '42501';
  end if;
  if exists (select 1 from public.duvidas_quem_preside
             where id = p_id and acertada_em is null and quem_tem_id = (select interno.minha_pessoa_id())) then
    raise exception 'Ninguém confirma o próprio acesso: outra pessoa da secretaria ou da presidência precisa fazer isso.' using errcode = '42501';
  end if;
  if v_como is null or char_length(v_como) not between 3 and 500 then
    raise exception 'Escreva como você conferiu (de 3 a 500 letras): fica na auditoria.' using errcode = 'P0001';
  end if;
  update public.duvidas_quem_preside
  set acerto = 'continua', motivo_acerto = v_como, acertada_em = now(), acertada_por = (select interno.minha_pessoa_id())
  where id = p_id and documento_id = p_documento_id and acertada_em is null;
  if not found then
    if exists (select 1 from public.duvidas_quem_preside where id = p_id and acertada_em is null) then
      raise exception 'Chegou outra ata desta igreja, e esta pendência mudou. Confira de novo.' using errcode = 'P0001';
    end if;
    raise exception 'Esta pendência já foi acertada. Atualize a página.' using errcode = 'P0001';
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 5. O que a tabela guarda agora
-- ---------------------------------------------------------------------
comment on table public.duvidas_quem_preside is
  'A dúvida sobre quem preside a igreja (a ata conferida, da eleição parcial ou da diretoria toda, não deixa claro): a pendência da secretaria e da presidência (#160 e #254).';
comment on column public.duvidas_quem_preside.eleito_nome is 'O eleito, como a ata escreve. Vazio, com o cargo: a ata da diretoria toda não traz ninguém como presidente.';
comment on column public.duvidas_quem_preside.cargo is 'O cargo do eleito, como a ata escreve. Vazio, com o nome: a ata não traz ninguém como presidente.';
comment on column public.duvidas_quem_preside.posse is 'A posse do eleito, escrita na ata; sem eleito, o começo do mandato da ata.';
comment on column public.duvidas_quem_preside.prazo is 'Acertar até: 7 dias depois da posse (R2); com mais de uma ata em dúvida, o que vence antes. Passado o prazo, nada muda sozinho (R1).';
