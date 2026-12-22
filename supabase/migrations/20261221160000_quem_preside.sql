-- =====================================================================
-- QUEM PRESIDE A IGREJA: A DÚVIDA VIRA PENDÊNCIA DA SECRETARIA (issue #160; as telas 9.31 e 9.32 da rodada 160,
-- aprovadas pela coordenação do projeto em 21/12/2026, com as respostas R1 a R7)
--
-- Quando a eleição parcial conferida não deixa claro se quem preside a igreja mudou, o acesso de presidente continua com
-- quem tem (#147, #171, #176) e só o sino dizia isso. Agora a dúvida fica gravada como uma pendência da secretaria e da
-- presidência do COMEP, que alguém acerta:
--   * a pendência nasce na conferência da parcial (pela página de conferir ou lançada pela secretaria na ficha: as duas
--     passam por interno.efeitos_da_parcial, R4b), com o prazo de 7 dias contados da POSSE escrita na ata (R2: a posse
--     antiga já nasce em atraso). Nada muda sozinho no prazo (R1): o acesso continua com quem tem, e o Início mostra o
--     atraso;
--   * a igreja sem ninguém com o acesso não tem dúvida (já era assim, R4a); uma igreja = uma pendência aberta: a dúvida
--     seguinte da mesma igreja atualiza a que está aberta (os dados da posse mais nova, o prazo que vence antes);
--   * R5: os nomes que só diferem por "Filho", "Júnior" ("Jr.") ou "Neto" são de pessoas diferentes. A decisão do acesso e o
--     aviso continuam os mesmos de antes (a dúvida no sino): só a pendência confere de novo a parcial, contando o nome com
--     esse sufixo como outra pessoa (interno.acesso_na_parcial com p_sufixo_separa). Se assim nada muda em quem preside (o
--     cargo que mudou era o do filho), não abre; se quem preside muda (o filho eleito presidente), abre (decisão da
--     coordenação de 22/12/2026);
--   * "Continua com ..." (R3) acerta, com "como você conferiu" (de 3 a 500 letras), que fica na auditoria com quem
--     confirmou e quando. Ninguém confirma o próprio acesso (decisão da coordenação de 22/12/2026). Marcar ou desmarcar o
--     presidente na ficha do ministro (ou qualquer mudança em quem preside: o vínculo que termina, o associado que sai, a
--     parcial seguinte que passa o acesso) acerta como "mudou".
--
-- A regra de quem fica com o acesso não muda: interno.acesso_na_parcial(p_doc) devolve o mesmo de antes (agora pela versão
-- de dois argumentos, com p_sufixo_separa = false). Nenhum dado existente muda. A volta está no plano de volta do PR.
-- O teste: testes/banco/quem_preside.test.ts.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. R5: o nome que só difere por "Filho", "Júnior" ou "Neto"
-- ---------------------------------------------------------------------
-- As partes do nome, do jeito que interno.linha_pode_ser_de compara (sem acento, minúsculas, só letras e números), sem as
-- ligações (da, de, do, das, dos, e) e os títulos (Pr., Pra., Pastor, Pastora); "Jr." conta como "Júnior".
create function interno.partes_do_nome(p_nome text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select array(
    select case t when 'jr' then 'junior' else t end
    from unnest(regexp_split_to_array(
           btrim(regexp_replace(coalesce(interno.nome_para_comparar(normalize(p_nome, NFC)), ''), '[^a-z0-9]+', ' ', 'g')), ' '))
         with ordinality as u(t, i)
    where t <> '' and t !~ '^(da|de|do|das|dos|e|pra?|pastora?)$'
    order by i);
$$;
comment on function interno.partes_do_nome(text) is
  'As partes do nome para comparar: sem acento, em minúsculas, sem as ligações (da, de, do...) e os títulos (Pr., Pastor...); "Jr." vira "junior".';

create function interno.so_difere_pelo_sufixo(p_um text, p_outro text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select x.um <> x.outro and cardinality(y.um) > 0 and y.um = y.outro
  from (select interno.partes_do_nome(p_um) as um, interno.partes_do_nome(p_outro) as outro) x
  -- o sufixo é só a última palavra: em "Antônio Neto Souza", "Neto" é sobrenome
  cross join lateral (
    select case when x.um[cardinality(x.um)] in ('filho', 'junior', 'neto') then trim_array(x.um, 1) else x.um end as um,
           case when x.outro[cardinality(x.outro)] in ('filho', 'junior', 'neto') then trim_array(x.outro, 1) else x.outro end as outro
  ) y;
$$;
comment on function interno.so_difere_pelo_sufixo(text, text) is
  'Os dois nomes só diferem por "Filho", "Júnior" ("Jr.") ou "Neto" no fim (pai e filho com o mesmo nome): R5 da #160.';

-- A linha da diretoria pode ser da pessoa (a regra de 20261216110000); com p_sufixo_separa, a linha só pelo nome que só
-- difere do nome dela pelo sufixo é de outra pessoa.
create function interno.linha_pode_ser_de(p_linha_pessoa uuid, p_linha_nome text, p_pessoa uuid, p_nome text, p_sufixo_separa boolean)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select interno.linha_pode_ser_de(p_linha_pessoa, p_linha_nome, p_pessoa, p_nome)
         and not (p_sufixo_separa and p_linha_pessoa is null and interno.so_difere_pelo_sufixo(p_linha_nome, p_nome));
$$;
comment on function interno.linha_pode_ser_de(uuid, text, uuid, text, boolean) is
  'A linha pode ser da pessoa; com p_sufixo_separa, o nome que só difere pelo "Filho", "Júnior" ou "Neto" é de outra pessoa (#160, R5).';


-- ---------------------------------------------------------------------
-- 2. O acesso na eleição parcial: a regra de 20261216140000, com p_sufixo_separa e o cargo do eleito
-- ---------------------------------------------------------------------
-- O corpo é o de 20261216140000_diretoria_aviso.sql, igual, com duas diferenças: cada interno.linha_pode_ser_de passa
-- p_sufixo_separa, e o resultado leva o cargo do eleito ('cargo', para a tela 9.32 dizer "elegeu X para Presidente").
create function interno.acesso_na_parcial(p_doc public.igreja_documentos, p_sufixo_separa boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_atual uuid;
  v_nome text;                  -- o nome dele, para as linhas escritas só pelo nome
  v_atual_preside boolean;      -- quem tem o acesso fica noutro cargo com o nome de presidente (ligado ou só pelo nome)
  v_preside_ligado boolean;     -- o mesmo, só pela ligação com o cadastro
  v_atual_fica boolean;         -- quem tem o acesso fica na diretoria, em qualquer cargo
  v_outro_presidente boolean;   -- algum cargo que fica tem o nome de presidente
  v_de_outro boolean;           -- algum cargo de presidente que sai não era ligado a quem tem o acesso
  v_eleitos int;                -- quantas pessoas diferentes recebem os cargos que decidem
  v_trocados int;               -- os cargos de quem tem o acesso que esta parcial troca
  v_pelo_nome int;              -- desses, os que são dele só pelo nome
  v_meus_cargos int;            -- os cargos que ele teve nesta diretoria (a ata e as parciais conferidas dela)
  v_outro_nome boolean;         -- algum desses tem outro nome que não o de presidente ("Pastor titular")
  v_eleito public.igreja_diretoria;
  v_efeito text;
begin
  select v.pessoa_id, p.nome into v_atual, v_nome
  from public.vinculos_igreja v join public.pessoas p on p.id = v.pessoa_id
  where v.igreja_id = p_doc.igreja_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null
  limit 1;

  select coalesce(bool_or(interno.cargo_de_presidente(w.cargo) and interno.linha_pode_ser_de(w.pessoa_id, w.nome, v_atual, v_nome, p_sufixo_separa)), false),
         coalesce(bool_or(interno.cargo_de_presidente(w.cargo) and w.pessoa_id = v_atual), false),
         coalesce(bool_or(interno.linha_pode_ser_de(w.pessoa_id, w.nome, v_atual, v_nome, p_sufixo_separa)), false),
         coalesce(bool_or(interno.cargo_de_presidente(w.cargo)), false)
    into v_atual_preside, v_preside_ligado, v_atual_fica, v_outro_presidente
  from interno.diretoria_que_vale(p_doc.igreja_id) w
  where w.documento_id <> p_doc.id
    and not exists (select 1 from public.igreja_diretoria g
                    where g.documento_id = p_doc.id and g.substitui_id = w.id and g.arquivado_em is null);

  -- os cargos dele nesta diretoria: os da ata principal e das parciais conferidas dela (também os que esta troca)
  select count(*), coalesce(bool_or(not interno.cargo_de_presidente(g.cargo)), false)
    into v_meus_cargos, v_outro_nome
  from public.igreja_diretoria g join public.igreja_documentos d on d.id = g.documento_id
  where interno.linha_pode_ser_de(g.pessoa_id, g.nome, v_atual, v_nome, p_sufixo_separa)
    and g.arquivado_em is null and coalesce(g.conferencia, 'conferido') = 'conferido'
    and g.documento_id <> p_doc.id and d.arquivado_em is null
    and (d.id = p_doc.recompoe_id or (d.recompoe_id = p_doc.recompoe_id and d.situacao = 'conferido'));

  -- 1. os cargos com o nome de presidente que esta parcial troca
  select count(distinct coalesce(e.pessoa_id::text, lower(btrim(e.nome)))), coalesce(bool_or(s.pessoa_id is distinct from v_atual), false)
    into v_eleitos, v_de_outro
  from public.igreja_diretoria e join public.igreja_diretoria s on s.id = e.substitui_id
  where e.documento_id = p_doc.id and e.arquivado_em is null and interno.cargo_de_presidente(s.cargo);

  if v_eleitos > 0 then
    select e.* into v_eleito
    from public.igreja_diretoria e join public.igreja_diretoria s on s.id = e.substitui_id
    where e.documento_id = p_doc.id and e.arquivado_em is null and interno.cargo_de_presidente(s.cargo)
    order by e.ordem limit 1;
    v_efeito := case
                  when v_eleitos > 1 then 'duvida'                -- dois cargos de presidente para pessoas diferentes
                  when v_atual_preside then 'duvida'              -- ele continua noutro cargo com esse nome
                  when v_de_outro and (v_atual_fica or v_outro_nome) then 'duvida'
                                                                  -- o cargo era de outra pessoa, e ele continua na
                                                                  --   diretoria (I2) ou é ou foi "Pastor titular" nela,
                                                                  --   trocado junto, antes ou só pelo nome (R-I1)
                  else 'passa'
                end;
  elsif v_atual is not null then
    -- 2. quem sai é quem tem o acesso, num cargo de outro nome ("Pastor titular")
    select count(*), count(*) filter (where s.pessoa_id is null), count(distinct coalesce(e.pessoa_id::text, lower(btrim(e.nome))))
      into v_trocados, v_pelo_nome, v_eleitos
    from public.igreja_diretoria e join public.igreja_diretoria s on s.id = e.substitui_id
    where e.documento_id = p_doc.id and e.arquivado_em is null and interno.linha_pode_ser_de(s.pessoa_id, s.nome, v_atual, v_nome, p_sufixo_separa);
    if v_trocados = 0 then
      return null;
    end if;
    select e.* into v_eleito
    from public.igreja_diretoria e join public.igreja_diretoria s on s.id = e.substitui_id
    where e.documento_id = p_doc.id and e.arquivado_em is null and interno.linha_pode_ser_de(s.pessoa_id, s.nome, v_atual, v_nome, p_sufixo_separa)
    order by e.ordem limit 1;
    v_efeito := case
                  when v_preside_ligado then null                         -- continua presidente pelo outro cargo (N1)
                  when v_atual_fica or v_outro_presidente then 'duvida'   -- ele continua noutro cargo; ou o N11; ou só o
                                                                          --   nome diz que continua presidente (#171)
                  when v_pelo_nome > 0 then 'duvida'                      -- R-B1: a linha dele que sai é só pelo nome
                  when v_eleitos > 1 then 'duvida'                        -- B1: os cargos dele vão para pessoas diferentes
                  when v_meus_cargos > v_trocados then 'duvida'           -- I1: outro cargo dele saiu antes
                  else 'passa'                                            -- N14 e N12
                end;
  end if;

  if v_efeito = 'passa' and not (v_eleito.pessoa_id is not null and interno.associado_ativo(v_eleito.pessoa_id)) then
    v_efeito := case
                  when v_eleito.pessoa_id is null and interno.linha_pode_ser_de(null, v_eleito.nome, v_atual, v_nome, p_sufixo_separa) then 'duvida'
                                                                  -- #176: o eleito só pelo nome pode ser ele, reeleito
                  else 'sai'
                end;
  end if;
  -- nada muda: o eleito já tem o acesso, ou ninguém o tinha (nem o eleito recebe, nem há de quem tirar)
  if v_efeito is null or (v_efeito = 'passa' and v_atual = v_eleito.pessoa_id) or (v_efeito in ('sai', 'duvida') and v_atual is null) then
    return null;
  end if;
  return jsonb_build_object(
    'efeito', v_efeito,
    'de_id', v_atual,
    'de', v_nome,
    'para_id', v_eleito.pessoa_id,
    'para', v_eleito.nome,
    'posse', v_eleito.inicio,
    'cargo', v_eleito.cargo);
end;
$$;
comment on function interno.acesso_na_parcial(public.igreja_documentos, boolean) is
  'O que a eleição parcial faz com o acesso de presidente da igreja (passa, sai ou duvida); p_sufixo_separa: o R5 da #160.';

-- A de um argumento, que a página de conferir usa (interno.acesso_ao_aceitar_parcial), devolve o mesmo de antes.
create or replace function interno.acesso_na_parcial(p_doc public.igreja_documentos)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select interno.acesso_na_parcial(p_doc, false) - 'cargo';
$$;


-- ---------------------------------------------------------------------
-- 3. A tabela das dúvidas
-- ---------------------------------------------------------------------
create table public.duvidas_quem_preside (
  id            uuid primary key default gen_random_uuid(),
  igreja_id     uuid not null references public.igrejas (id),
  documento_id  uuid not null references public.igreja_documentos (id),
  quem_tem_id   uuid not null references public.pessoas (id),
  eleito_nome   text not null,
  eleito_id     uuid references public.pessoas (id),
  cargo         text not null,
  posse         date not null,
  prazo         date not null,
  acerto        text check (acerto in ('continua', 'mudou')),
  motivo_acerto text,
  acertada_por  uuid references public.pessoas (id),
  acertada_em   timestamptz,
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint duvidas_quem_preside_prazo check (prazo <= posse + 7),
  constraint duvidas_quem_preside_acerto check ((acerto is null) = (acertada_em is null)),
  constraint duvidas_quem_preside_como check (
    case acerto when 'continua' then char_length(motivo_acerto) between 3 and 500 else motivo_acerto is null end)
);
comment on table public.duvidas_quem_preside is
  'A dúvida sobre quem preside a igreja (a eleição parcial conferida não deixa claro): a pendência da secretaria e da presidência (#160).';
comment on column public.duvidas_quem_preside.quem_tem_id is 'Quem tinha o acesso de presidente da igreja quando a dúvida nasceu (e continua com ele).';
comment on column public.duvidas_quem_preside.eleito_nome is 'O eleito, como a ata escreve.';
comment on column public.duvidas_quem_preside.eleito_id is 'O eleito, quando a linha da ata é ligada ao cadastro.';
comment on column public.duvidas_quem_preside.cargo is 'O cargo do eleito na eleição parcial.';
comment on column public.duvidas_quem_preside.posse is 'A posse do eleito, escrita na ata.';
comment on column public.duvidas_quem_preside.prazo is 'Acertar até: 7 dias depois da posse (R2); com mais de uma parcial em dúvida, o que vence antes. Passado o prazo, nada muda sozinho (R1).';
comment on column public.duvidas_quem_preside.acerto is 'continua: alguém confirmou que quem tem o acesso continua; mudou: quem preside a igreja mudou na ficha do ministro.';
comment on column public.duvidas_quem_preside.motivo_acerto is 'Como quem confirmou "Continua com ..." conferiu (fica na auditoria).';
create index duvidas_quem_preside_igreja on public.duvidas_quem_preside (igreja_id);
-- uma igreja = uma pendência aberta (a dúvida seguinte da mesma igreja atualiza a aberta)
create unique index duvidas_quem_preside_uma_aberta on public.duvidas_quem_preside (igreja_id) where acertada_em is null;
select interno.aplicar_padroes('public.duvidas_quem_preside');

revoke all on public.duvidas_quem_preside from anon, authenticated;
grant select on public.duvidas_quem_preside to authenticated;
alter table public.duvidas_quem_preside enable row level security;
create policy "dúvidas de quem preside: a secretaria e a presidência veem"
  on public.duvidas_quem_preside for select to authenticated
  using ((select interno.tenho_perfil('secretaria', 'presidencia')));


-- ---------------------------------------------------------------------
-- 4. A pendência nasce na conferência da parcial em dúvida
-- ---------------------------------------------------------------------
-- p_mudanca: o que interno.acesso_na_parcial(p_doc, false) decidiu (o que vale para o acesso). Na dúvida, só não abre quando,
-- contando o nome com "Filho", "Júnior" ou "Neto" como outra pessoa, nada muda em quem preside (R5: o cargo era do filho).
create function interno.abrir_duvida_quem_preside(p_doc public.igreja_documentos, p_mudanca jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_posse date := coalesce((p_mudanca ->> 'posse')::date, p_doc.valido_de);
begin
  if p_mudanca ->> 'efeito' is distinct from 'duvida'
     or interno.acesso_na_parcial(p_doc, true) is null then
    return;
  end if;
  insert into public.duvidas_quem_preside as d (igreja_id, documento_id, quem_tem_id, eleito_nome, eleito_id, cargo, posse, prazo)
  values (p_doc.igreja_id, p_doc.id, (p_mudanca ->> 'de_id')::uuid, p_mudanca ->> 'para', (p_mudanca ->> 'para_id')::uuid,
          p_mudanca ->> 'cargo', v_posse, v_posse + 7)
  on conflict (igreja_id) where acertada_em is null do update
  -- a mesma igreja com outra parcial em dúvida: quem acerta confere a de posse mais nova, no prazo que vence antes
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
  'Abre a pendência "Quem preside a igreja?" da parcial conferida em dúvida (#160): prazo de 7 dias da posse; uma por igreja (a seguinte atualiza a aberta).';

-- A versão de 20261214120000_diretoria_menores.sql, igual, com duas diferenças: o acesso pela versão de dois argumentos e,
-- na dúvida, a pendência.
create or replace function interno.efeitos_da_parcial(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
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
  v_mudanca := interno.acesso_na_parcial(v_doc, false);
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

-- ---------------------------------------------------------------------
-- 5. Mudou quem preside a igreja: a pendência dela está acertada
-- ---------------------------------------------------------------------
-- Marcar ou desmarcar na ficha do ministro, o vínculo que termina ou sai, o associado que deixa de estar ativo (o gatilho
-- dele desmarca) e a parcial seguinte que passa o acesso: tudo passa por vinculos_igreja.
create function interno.acertar_quem_preside()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_preside_agora boolean := new.pastor_presidente and new.fim is null and new.arquivado_em is null;
  v_presidia boolean := false;
  v_igreja_antes uuid;
begin
  if tg_op = 'UPDATE' then
    v_presidia := old.pastor_presidente and old.fim is null and old.arquivado_em is null;
    v_igreja_antes := old.igreja_id;
  end if;
  if v_preside_agora is distinct from v_presidia or (v_presidia and v_igreja_antes is distinct from new.igreja_id) then
    update public.duvidas_quem_preside
    set acerto = 'mudou', acertada_em = now(), acertada_por = (select interno.minha_pessoa_id())
    where acertada_em is null and igreja_id in (new.igreja_id, v_igreja_antes);
  end if;
  return null;
end;
$$;
comment on function interno.acertar_quem_preside() is
  'Mudou quem preside a igreja (marcar, desmarcar, o vínculo que termina): a pendência "Quem preside" dela fica acertada (#160).';
create trigger acertar_quem_preside
  after insert or update of igreja_id, pastor_presidente, fim, arquivado_em on public.vinculos_igreja
  for each row execute function interno.acertar_quem_preside();


-- ---------------------------------------------------------------------
-- 6. A lista (o Início e a ficha da igreja) e o "Continua com ..."
-- ---------------------------------------------------------------------
-- Só a secretaria e a presidência do COMEP; para os outros, a mesma recusa, exista a pendência ou não.
create function interno.listar_duvidas_quem_preside(p_igreja_id uuid)
returns table (id uuid, documento_id uuid, igreja_id uuid, igreja text, cargo text, eleito text, eleito_ligado boolean, posse date, prazo date,
               conferida_em date, quem_tem_id uuid, quem_tem text, quem_tem_numero integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência do COMEP veem quem preside as igrejas.' using errcode = '42501';
  end if;
  return query
  select d.id, d.documento_id, d.igreja_id, i.nome, d.cargo, d.eleito_nome, d.eleito_id is not null, d.posse, d.prazo,
         (coalesce(doc.conferido_em, d.criado_em) at time zone 'America/Belem')::date,
         d.quem_tem_id, p.nome, a.numero_registro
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

-- R3: quem tem o acesso continua presidindo a igreja. "Como você conferiu" fica na auditoria, com quem e quando. Quem
-- confirma é sempre outra pessoa: ninguém confirma o próprio acesso. p_documento_id: a parcial que a tela mostrou; se a
-- pendência já é de outra (chegou uma mais nova), recusa: ninguém acerta a que não viu.
create function interno.continua_quem_preside(p_id uuid, p_documento_id uuid, p_como text)
returns void
language plpgsql
security definer
set search_path = ''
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
      raise exception 'Chegou outra eleição parcial desta igreja, e esta pendência mudou. Confira de novo.' using errcode = 'P0001';
    end if;
    raise exception 'Esta pendência já foi acertada. Atualize a página.' using errcode = 'P0001';
  end if;
end;
$$;
comment on function interno.continua_quem_preside(uuid, uuid, text) is
  '"Continua com ...": quem tem o acesso continua presidindo a igreja; "como você conferiu" fica na auditoria (#160, R3).';

create function public.listar_duvidas_quem_preside(p_igreja_id uuid default null)
returns table (id uuid, documento_id uuid, igreja_id uuid, igreja text, cargo text, eleito text, eleito_ligado boolean, posse date, prazo date,
               conferida_em date, quem_tem_id uuid, quem_tem text, quem_tem_numero integer)
language sql stable security invoker set search_path = '' as $$
  select * from interno.listar_duvidas_quem_preside(p_igreja_id);
$$;

create function public.continua_quem_preside(p_id uuid, p_documento_id uuid, p_como text)
returns void language sql security invoker set search_path = '' as $$
  select interno.continua_quem_preside(p_id, p_documento_id, p_como);
$$;


-- ---------------------------------------------------------------------
-- 7. Quem executa
-- ---------------------------------------------------------------------
revoke all on function interno.partes_do_nome(text), interno.so_difere_pelo_sufixo(text, text),
  interno.linha_pode_ser_de(uuid, text, uuid, text, boolean), interno.acesso_na_parcial(public.igreja_documentos, boolean),
  interno.abrir_duvida_quem_preside(public.igreja_documentos, jsonb), interno.acertar_quem_preside(),
  interno.listar_duvidas_quem_preside(uuid), interno.continua_quem_preside(uuid, uuid, text) from public;
grant execute on function interno.listar_duvidas_quem_preside(uuid), interno.continua_quem_preside(uuid, uuid, text) to authenticated;
revoke all on function public.listar_duvidas_quem_preside(uuid), public.continua_quem_preside(uuid, uuid, text) from public, anon;
grant execute on function public.listar_duvidas_quem_preside(uuid), public.continua_quem_preside(uuid, uuid, text) to authenticated;
