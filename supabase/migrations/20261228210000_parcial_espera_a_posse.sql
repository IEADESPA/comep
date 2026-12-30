-- =====================================================================
-- QUEM PRESIDE A IGREJA: A ELEIÇÃO PARCIAL MANDADA ANTES DA POSSE ESPERA O DIA DELA (issue #261)
--
-- Decisão da coordenação do projeto de 29/12/2026 (item 5 da #254): como a ata da diretoria toda. Até aqui, a parcial conferida em
-- dúvida abria a pergunta "Quem preside a igreja?" na hora, também com a posse por vir, e um "Continua com ..." dado antes da posse a
-- fechava, sem ninguém voltar a ela no dia.
--
-- Agora, com a posse por vir, a conferência só marca o dia em igreja_documentos.conferir_quem_preside_em (a coluna da #254), e a rotina
-- da #254 (02h40 de Parauapebas) abre a pergunta nesse dia, com os 7 dias inteiros e com quem tem o acesso NESSE dia.
-- O acesso de presidente NUNCA muda pela rotina: o que na conferência passaria ou tiraria o acesso, nela vira pergunta.
--
-- No dia, só não abre em cinco casos: a parcial arquivada; a ata que ela recompõe arquivada ou vencida; outra ata da diretoria toda já em
-- vigor; a igreja sem ninguém com o acesso (R4a da #160); quem tomou posse já com o acesso. Na dúvida, pergunta.
-- Não fica esperando a parcial que não deixou dúvida ao ser conferida, nem a que não abriria a pergunta na hora (R5 da #160: "Filho").
-- A que troca o eleito de outra que ainda espera (a posse corrigida, por exemplo) também espera, o dia dela.
-- Não muda: a parcial com a posse de hoje ou já passada; a que passa ou tira o acesso (interno.efeitos_da_parcial já recusa conferir antes
-- da posse). Nenhum dado existente muda: a pergunta que já estava aberta segue com o prazo e as respostas dela.
-- A volta está no plano de volta do PR. O teste: testes/banco/quem_preside.test.ts.
-- =====================================================================

-- Com uma das tabelas ocupada, desiste em 5 s sem mudar nada, em vez de esperar segurando as outras pessoas; é só repetir
set local lock_timeout = '5s';


-- ---------------------------------------------------------------------
-- 1. No dia da posse: a pergunta da parcial que esperava
-- ---------------------------------------------------------------------
create function interno.conferir_parcial_na_posse(p_doc public.igreja_documentos)
returns void
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_principal public.igreja_documentos;
  v_atual uuid;                         -- quem tem o acesso de presidente da igreja hoje
  v_mudanca jsonb;
begin
  update public.igreja_documentos set conferir_quem_preside_em = null where id = p_doc.id;
  select * into v_principal from public.igreja_documentos where id = p_doc.recompoe_id;
  -- a ata que ela recompõe já não vale, ou a de uma diretoria mais nova já está em vigor: esta não diz quem preside hoje
  if v_principal.situacao <> 'conferido' or v_principal.arquivado_em is not null or v_principal.valido_ate < current_date
     or exists (select 1 from public.igreja_documentos o
                where o.igreja_id = p_doc.igreja_id and o.tipo = 'ata_diretoria' and o.recompoe_id is null
                  and o.situacao = 'conferido' and o.arquivado_em is null
                  and o.valido_de > v_principal.valido_de and current_date between o.valido_de and o.valido_ate) then
    return;
  end if;
  -- nunca junto com a troca do presidente na ficha do ministro: quem chega depois espera e lê o que ficou
  perform 1 from public.vinculos_igreja v
  where v.igreja_id = p_doc.igreja_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null
  for no key update;
  select v.pessoa_id into v_atual
  from public.vinculos_igreja v
  where v.igreja_id = p_doc.igreja_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null
  limit 1;
  -- a igreja sem ninguém com o acesso não abre (R4a)
  if v_atual is null then
    return;
  end if;
  v_mudanca := interno.acesso_na_parcial(p_doc, false);
  -- Se o acesso passou a outro no intervalo, a conta de hoje pode não achar o cargo que deixou a dúvida ("Pastor titular", de quem tinha
  -- o acesso): a pergunta é sobre o eleito que toma posse no dia esperado. Com mais de um, o do cargo com o nome de presidente; depois, o
  -- do cargo de quem é ou foi ligado à igreja; por fim, a ordem da ata.
  if (v_mudanca ->> 'posse')::date is distinct from p_doc.conferir_quem_preside_em then
    select jsonb_build_object('de_id', v_atual, 'para_id', e.pessoa_id, 'para', e.nome, 'posse', e.inicio, 'cargo', e.cargo) into v_mudanca
    from public.igreja_diretoria e join public.igreja_diretoria s on s.id = e.substitui_id
    where e.documento_id = p_doc.id and e.arquivado_em is null
    order by (e.inicio = p_doc.conferir_quem_preside_em) desc,
      interno.cargo_de_presidente(s.cargo) desc,
      exists (select 1 from public.vinculos_igreja v join public.pessoas p on p.id = v.pessoa_id
              where v.igreja_id = p_doc.igreja_id and interno.linha_pode_ser_de(s.pessoa_id, s.nome, v.pessoa_id, p.nome, false)) desc,
      e.ordem
    limit 1;
  end if;
  -- o eleito já tem o acesso, e a parcial não traz outro presidente: não há o que perguntar
  if (v_mudanca ->> 'para_id')::uuid = v_atual and not exists (
       select 1 from public.igreja_diretoria e join public.igreja_diretoria s on s.id = e.substitui_id
       where e.documento_id = p_doc.id and e.arquivado_em is null and interno.cargo_de_presidente(s.cargo)
         and e.pessoa_id is distinct from v_atual) then
    return;
  end if;
  -- a dúvida já foi decidida na conferência: sem recompoe_id, interno.abrir_duvida_quem_preside não refaz a conta da parcial, que hoje
  -- pode dizer que nada muda
  p_doc.recompoe_id := null;
  perform interno.abrir_duvida_quem_preside(p_doc, v_mudanca || '{"efeito": "duvida"}');
end;
$$;
comment on function interno.conferir_parcial_na_posse(public.igreja_documentos) is
  'No dia da posse, abre a pendência "Quem preside a igreja?" da eleição parcial conferida em dúvida antes dela (#261), com quem tem o acesso nesse dia. O acesso não muda. Chamada pela rotina interno.conferir_quem_preside_na_posse.';
revoke all on function interno.conferir_parcial_na_posse(public.igreja_documentos) from public;


-- ---------------------------------------------------------------------
-- 2. A rotina da madrugada confere também a parcial
-- ---------------------------------------------------------------------
-- A de 20261228150000, igual, com uma diferença: a eleição parcial vai para interno.conferir_parcial_na_posse. O agendamento é o mesmo.
create or replace function interno.conferir_quem_preside_na_posse()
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
      if v_doc.recompoe_id is null then
        perform interno.conferir_quem_preside(v_doc);
      else
        perform interno.conferir_parcial_na_posse(v_doc);
      end if;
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
  'A rotina diária que confere, no dia da posse, quem preside pela ata conferida antes dela, a da diretoria toda (#254) ou a da eleição parcial em dúvida (#261). Devolve quantas atas conferiu; a falha avisa.';
comment on column public.igreja_documentos.conferir_quem_preside_em is
  'O dia da posse, em que a rotina interno.conferir_quem_preside_na_posse confere quem preside pela ata conferida antes dela: a da diretoria toda (#254; sem presidente nela, o começo do mandato) ou a da eleição parcial em dúvida (#261). Nulo: nada a esperar.';


-- ---------------------------------------------------------------------
-- 3. O que a conferência decide, com a dúvida da parcial que ainda espera
-- ---------------------------------------------------------------------
-- A decisão de interno.acesso_na_parcial. Só quando ela não acha nada: a parcial que troca o eleito de outra que ainda espera a posse (a
-- data corrigida, por exemplo) herda a dúvida daquela, no dia dela. Sem isto, responder no dia da primeira escondia a segunda.
create function interno.acesso_ao_conferir_parcial(p_doc public.igreja_documentos)
returns jsonb
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select coalesce(interno.acesso_na_parcial(p_doc, false), (
    select jsonb_build_object('efeito', 'duvida', 'de_id', v.pessoa_id, 'de', p.nome, 'para_id', e.pessoa_id, 'para', e.nome,
                              'posse', e.inicio, 'cargo', e.cargo, 'herdada', true)
    from public.igreja_diretoria e
    join public.igreja_diretoria s on s.id = e.substitui_id
    join public.igreja_documentos d on d.id = s.documento_id and d.recompoe_id is not null and d.arquivado_em is null
                                   and d.conferir_quem_preside_em = s.inicio
    join public.vinculos_igreja v on v.igreja_id = p_doc.igreja_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null
    join public.pessoas p on p.id = v.pessoa_id
    where e.documento_id = p_doc.id and e.arquivado_em is null and e.inicio > current_date
    order by e.ordem
    limit 1));
$$;
comment on function interno.acesso_ao_conferir_parcial(public.igreja_documentos) is
  'O que a conferência da eleição parcial faz com o acesso de presidente da igreja: interno.acesso_na_parcial ou, sem ela, a dúvida da parcial que ainda espera a posse e tem o eleito trocado (#261).';
revoke all on function interno.acesso_ao_conferir_parcial(public.igreja_documentos) from public;

-- A de 20261214120000, igual, com uma diferença: na dúvida com a posse por vir, o dia que a conferência vai esperar. A parcial pode ter
-- mais de uma posse, e a página de conferir mostrava a primeira delas.
create or replace function interno.acesso_ao_aceitar_parcial(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_doc public.igreja_documentos;
  v_mudanca jsonb;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência conferem a eleição parcial.' using errcode = '42501';
  end if;
  select * into v_doc from public.igreja_documentos
  where id = p_id and recompoe_id is not null and situacao = 'pendente' and arquivado_em is null;
  if not found then
    return '[]'::jsonb;
  end if;
  v_mudanca := interno.acesso_ao_conferir_parcial(v_doc);
  if v_mudanca is null then
    return '[]'::jsonb;
  end if;
  return jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('posse_por_vir',
      case when v_mudanca ->> 'efeito' = 'duvida' and (v_mudanca ->> 'posse')::date > current_date then v_mudanca -> 'posse' end))
    || (v_mudanca - 'de_id' - 'para_id' - 'posse' - 'cargo' - 'herdada'));
end;
$$;


-- ---------------------------------------------------------------------
-- 4. A conferência da parcial em dúvida, com a posse por vir, marca o dia em vez de abrir a pergunta
-- ---------------------------------------------------------------------
-- A de 20261221160000 (com o fuso de 20261228200000), igual, com duas diferenças: a dúvida da parcial que ainda espera, e a dúvida com a
-- posse por vir, com a frase dela no aviso.
create or replace function interno.efeitos_da_parcial(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_doc public.igreja_documentos;
  v_principal public.igreja_documentos;
  v_igreja public.igrejas;
  v_eleito public.igreja_diretoria;
  v_mudanca jsonb;
  v_acesso text := '';
  v_quem uuid[];
  v_cargos text;
begin
  select * into v_doc from public.igreja_documentos where id = p_id;
  if not found or v_doc.recompoe_id is null or v_doc.situacao <> 'conferido' then
    return;
  end if;
  select * into v_principal from public.igreja_documentos where id = v_doc.recompoe_id for update;
  if v_principal.situacao <> 'conferido' or v_principal.arquivado_em is not null or v_principal.valido_ate < current_date then
    raise exception 'A diretoria que esta eleição parcial recompõe já não vale (a ata dela terminou ou saiu). Recuse e peça a ata nova da diretoria toda.' using errcode = 'P0001';
  end if;
  select * into v_igreja from public.igrejas where id = v_doc.igreja_id;
  v_quem := interno.pastores_da_igreja(v_doc.igreja_id) || array_remove(array[v_doc.enviado_por], null);

  for v_eleito in
    select * from public.igreja_diretoria where documento_id = p_id and arquivado_em is null order by ordem
  loop
    if v_eleito.substitui_id is null then
      continue;
    end if;
    -- quem sai deixa o cargo na véspera da posse do eleito
    update public.igreja_diretoria set encerrado_em = v_eleito.inicio - 1
    where id = v_eleito.substitui_id and encerrado_em is null;
    if not found then
      raise exception 'O cargo de % já foi substituído por outra eleição parcial. Recuse esta ata.', v_eleito.cargo using errcode = 'P0001';
    end if;
  end loop;

  -- o acesso de presidente da igreja: uma decisão para a parcial inteira, a mesma que a página de conferir mostrou
  v_mudanca := interno.acesso_ao_conferir_parcial(v_doc);
  if v_mudanca ->> 'efeito' in ('passa', 'sai') and (v_mudanca ->> 'posse')::date > current_date then
    raise exception 'A posse do novo presidente da igreja é em %: confira esta ata a partir desse dia, quando o acesso passa para ele.',
      to_char((v_mudanca ->> 'posse')::date, 'DD/MM/YYYY') using errcode = 'P0001';
  end if;
  if v_mudanca ->> 'efeito' = 'passa' then
    update public.vinculos_igreja set pastor_presidente = false
    where igreja_id = v_doc.igreja_id and pastor_presidente and fim is null and arquivado_em is null;
    perform interno.tornar_pastor_presidente((v_mudanca ->> 'para_id')::uuid, v_doc.igreja_id);
    v_acesso := ' O acesso de presidente da igreja passou '
      || coalesce('de ' || (v_mudanca ->> 'de') || ' ', '') || 'para ' || (v_mudanca ->> 'para') || '.';
  elsif v_mudanca ->> 'efeito' = 'sai' then
    -- o eleito ainda não é associado: quem presidia perde o acesso, e a igreja fica sem ele até o eleito se associar
    update public.vinculos_igreja set pastor_presidente = false
    where igreja_id = v_doc.igreja_id and pessoa_id = (v_mudanca ->> 'de_id')::uuid and pastor_presidente
      and fim is null and arquivado_em is null;
    v_acesso := ' ' || (v_mudanca ->> 'de') || ' deixou o acesso de presidente da igreja, e a igreja fica sem esse acesso até '
      || (v_mudanca ->> 'para') || ' se associar ao COMEP.';
  elsif v_mudanca ->> 'efeito' = 'duvida' and (v_mudanca ->> 'posse')::date > current_date then
    -- #261: a pergunta espera o dia da posse; interno.conferir_quem_preside_na_posse a abre. A que não abriria hoje (R5) não espera
    v_acesso := ' O acesso de presidente da igreja continua com ' || (v_mudanca ->> 'de')
      || ': pela ata, não dá para saber se quem preside a igreja vai mudar na posse, em ' || to_char((v_mudanca ->> 'posse')::date, 'DD/MM/YYYY')
      || '. Se mudar, peça à secretaria do COMEP que passe o acesso a partir desse dia.';
    update public.igreja_documentos set conferir_quem_preside_em = (v_mudanca ->> 'posse')::date
    where id = p_id and (v_mudanca ? 'herdada' or interno.acesso_na_parcial(v_doc, true) is not null);
  elsif v_mudanca ->> 'efeito' = 'duvida' then
    v_acesso := ' O acesso de presidente da igreja continua com ' || (v_mudanca ->> 'de')
      || ': pela ata, não dá para saber se quem preside a igreja mudou. Se mudou, peça à secretaria do COMEP que passe o acesso.';
    -- #160: a dúvida vira pendência da secretaria e da presidência, com o prazo de 7 dias da posse
    perform interno.abrir_duvida_quem_preside(v_doc, v_mudanca);
  end if;

  perform interno.recalcular_validade_da_ata(v_principal.id);
  select valido_ate into v_principal.valido_ate from public.igreja_documentos where id = v_principal.id;

  select string_agg(g.cargo || ': ' || g.nome, '; ' order by g.ordem) into v_cargos
  from public.igreja_diretoria g where g.documento_id = p_id and g.arquivado_em is null;
  v_quem := v_quem || interno.pastores_da_igreja(v_doc.igreja_id);
  perform interno.notificar(
    v_quem, 'documentos', 'Eleição parcial conferida',
    v_igreja.nome || ': a eleição parcial com posse em ' || to_char(v_doc.valido_de, 'DD/MM/YYYY') || ' foi conferida ('
      || coalesce(v_cargos, '') || ').' || v_acesso || ' A diretoria vale até ' || to_char(v_principal.valido_ate, 'DD/MM/YYYY') || '.',
    '/minha-igreja/diretoria', 'igreja-dir:' || p_id || ':conferida', false, now());
end;
$$;
