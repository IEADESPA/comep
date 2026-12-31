-- =====================================================================
-- A DIRETORIA DA IGREJA: TIRAR O CARGO LANÇADO POR ENGANO (issue #244; as telas aprovadas em 31/12/2026)
--
-- O cargo que nunca deveria ter entrado na diretoria (a pessoa errada, o cargo de outra igreja) sai como se nunca tivesse valido. Quem
-- saiu do cargo (renúncia, falecimento) continua sendo eleição parcial. Nada se apaga:
--   * tirar arquiva a linha de igreja_diretoria, que todas as leituras da diretoria já pulam, e guarda em igreja_cargos_tirados quem
--     tirou, quando e o motivo; devolver desarquiva a mesma linha e guarda a devolução. A ata não muda;
--   * a validade da diretoria é refeita: o menor mandato de quem fica;
--   * o cargo que veio de uma eleição parcial: quem tinha saído volta ao cargo;
--   * o de Presidente (ou o único cargo de quem tem o acesso): o acesso de presidente da igreja NÃO muda, e abre a pendência "Quem
--     preside a igreja?", com 7 dias a contar da retirada. Ela some quando o cargo certo é lançado para quem já tem o acesso;
--   * só a secretaria e a presidência do COMEP, menos no próprio cargo. Quem preside a igreja é avisado; a pessoa do cargo, só se com
--     ele perdeu o acesso aos ministros da igreja;
--   * devolver, enquanto a diretoria daquela ata valer, com o cargo vago e o ministro ainda associado.
-- As funções que já existem não mudam, menos a lista das pendências, que diz quando a pergunta veio de um cargo tirado.
-- A volta está no plano de volta do PR. O teste: testes/banco/cargo_por_engano.test.ts.
-- =====================================================================

-- Com uma das tabelas ocupada, desiste em 5 s sem mudar nada, em vez de esperar segurando as outras pessoas; é só repetir
set local lock_timeout = '5s';


-- ---------------------------------------------------------------------
-- 1. O registro de cada retirada
-- ---------------------------------------------------------------------
create table public.igreja_cargos_tirados (
  id               uuid primary key default gen_random_uuid(),
  igreja_id        uuid not null references public.igrejas (id),
  diretoria_id     uuid not null references public.igreja_diretoria (id),
  motivo           text not null check (char_length(motivo) between 3 and 500),
  tirado_por       uuid not null references public.pessoas (id),
  tirado_em        timestamptz not null default now(),
  motivo_devolucao text check (char_length(motivo_devolucao) between 3 and 500),
  devolvido_por    uuid references public.pessoas (id),
  devolvido_em     timestamptz,
  criado_em        timestamptz not null default now(),
  atualizado_em    timestamptz not null default now(),
  constraint igreja_cargos_tirados_devolucao check (
    (devolvido_em is null) = (devolvido_por is null) and (devolvido_em is null) = (motivo_devolucao is null))
);
comment on table public.igreja_cargos_tirados is
  'Os cargos da diretoria das igrejas tirados por terem sido lançados por engano (#244): quem tirou, quando e por quê, e a devolução. A linha do cargo fica arquivada em igreja_diretoria.';
comment on column public.igreja_cargos_tirados.motivo is 'Por que foi engano. A igreja não vê: só a secretaria e a presidência do COMEP.';
create index igreja_cargos_tirados_igreja on public.igreja_cargos_tirados (igreja_id);
create unique index igreja_cargos_tirados_um_aberto on public.igreja_cargos_tirados (diretoria_id) where devolvido_em is null;
create index igreja_cargos_tirados_tirado_por on public.igreja_cargos_tirados (tirado_por);
create index igreja_cargos_tirados_devolvido_por on public.igreja_cargos_tirados (devolvido_por) where devolvido_por is not null;
select interno.aplicar_padroes('public.igreja_cargos_tirados');
alter table public.igreja_cargos_tirados enable row level security;
-- sem leitura direta: tudo pelas funções
revoke all on public.igreja_cargos_tirados from anon, authenticated;

alter table public.duvidas_quem_preside
  add column cargo_tirado_id uuid references public.igreja_cargos_tirados (id);
comment on column public.duvidas_quem_preside.cargo_tirado_id is
  'A pergunta nasceu de um cargo tirado por engano no lançamento (#244): eleito e cargo são os da linha tirada, e a posse é o dia da retirada. Vazio: nasceu de uma ata.';
create index duvidas_quem_preside_cargo_tirado on public.duvidas_quem_preside (cargo_tirado_id) where cargo_tirado_id is not null;

-- a ata que chega depois e troca os dados da pergunta aberta: ela passa a ser sobre a ata
create function interno.duvida_deixa_o_cargo_tirado()
returns trigger
language plpgsql
set search_path = ''
set timezone to 'America/Belem'
as $$
begin
  if new.cargo_tirado_id = old.cargo_tirado_id
     and (new.documento_id, new.eleito_nome, new.cargo, new.posse) is distinct from (old.documento_id, old.eleito_nome, old.cargo, old.posse) then
    new.cargo_tirado_id := null;
  end if;
  return new;
end;
$$;
create trigger duvida_deixa_o_cargo_tirado
  before update on public.duvidas_quem_preside
  for each row when (old.cargo_tirado_id is not null) execute function interno.duvida_deixa_o_cargo_tirado();


-- ---------------------------------------------------------------------
-- 2. As contas, as mesmas para o que a tela mostra antes e para o que a ação faz
-- ---------------------------------------------------------------------
-- A ata da diretoria toda que vale hoje (com duas, a de mandato mais novo: a mesma escolha da tela)
create function interno.ata_da_diretoria_de_hoje(p_igreja_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select d.id from public.igreja_documentos d
  where d.igreja_id = p_igreja_id and d.tipo = 'ata_diretoria' and d.recompoe_id is null
    and d.situacao = 'conferido' and d.arquivado_em is null and current_date between d.valido_de and d.valido_ate
  order by d.valido_de desc, d.conferido_em desc, d.id
  limit 1;
$$;

-- As linhas conferidas da ata e das eleições parciais conferidas dela, também as de quem já saiu; as tiradas, não
create function interno.linhas_da_ata(p_ata_id uuid)
returns setof public.igreja_diretoria
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select g.*
  from public.igreja_diretoria g join public.igreja_documentos d on d.id = g.documento_id
  where (d.id = p_ata_id or (d.recompoe_id = p_ata_id and d.situacao = 'conferido' and d.arquivado_em is null))
    and g.arquivado_em is null and coalesce(g.conferencia, 'conferido') = 'conferido';
$$;

-- A linha é da pessoa: a ligada ao cadastro dela, ou a escrita só pelo nome, igual ao do cadastro
create function interno.linha_e_de(p_linha public.igreja_diretoria, p_pessoa_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select coalesce(p_linha.pessoa_id = p_pessoa_id, interno.partes_do_nome(p_linha.nome) =
    (select interno.partes_do_nome(p.nome) from public.pessoas p where p.id = p_pessoa_id), false);
$$;

-- O cargo para comparar: "2ª Tesoureira", "2º tesoureiro" e "Segundo Tesoureiro(a)" são o mesmo cargo
create function interno.cargo_para_comparar(p_cargo text)
returns text
language sql
immutable
set search_path = ''
set timezone to 'America/Belem'
as $$
  select case when interno.cargo_de_presidente(p_cargo) then 'presidente' else (
    select btrim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(x.t,
             '\mprimeir[oa]\M', '1', 'g'), '\msegund[oa]\M', '2', 'g'), '\mterceir[oa]\M', '3', 'g'), '\m([0-9]+) ?[oa]\M', '\1', 'g'))
    from (select regexp_replace(regexp_replace(
            regexp_replace(lower(regexp_replace(normalize(replace(replace(p_cargo, '(a)', ''), '(o)', ''), NFKD), '[\u0300-\u036f]', '', 'g')), '[^a-z0-9]+', ' ', 'g'),
            'ora\M', 'or', 'g'), '([a-z]{3})a\M', '\1o', 'g') as t) x) end;
$$;

-- O menor mandato da diretoria, a conta de interno.recalcular_validade_da_ata, sem uma linha (p_sem) e com outra (p_com)
create function interno.validade_da_ata_se(p_ata_id uuid, p_sem uuid, p_com uuid)
returns date
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select min(g.fim) from (
    select l.id, l.fim from interno.linhas_da_ata(p_ata_id) l where l.documento_id = p_ata_id or l.encerrado_em is null
    union all
    select c.id, c.fim from public.igreja_diretoria c where c.id = p_com
  ) g where g.id is distinct from p_sem;
$$;

-- Quem tem o acesso de presidente da igreja
create function interno.quem_tem_o_acesso(p_igreja_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select v.pessoa_id from public.vinculos_igreja v
  where v.igreja_id = p_igreja_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null
  limit 1;
$$;

-- Quem a tela diz que tem o acesso, e quem é avisado no sino (os dois nomes, ou nulo)
create function interno.quem_preside_para_a_tela(p_igreja_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select jsonb_build_object(
    'acesso', (select p.nome from public.pessoas p where p.id = interno.quem_tem_o_acesso(p_igreja_id)),
    'avisado', (select string_agg(p.nome, ', ' order by p.nome) from public.pessoas p where p.id = any (interno.pastores_da_igreja(p_igreja_id))));
$$;

-- O que acontece se o cargo sair: `impede` (a frase de quando não dá), até quando a diretoria passa a valer, quem volta ao cargo, se
-- abre a pergunta e se a diretoria fica sem ninguém como presidente
create function interno.se_tirar_o_cargo(p_linha public.igreja_diretoria)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_ata uuid;
  v_volta public.igreja_diretoria;      -- a linha de quem tinha saído pela eleição parcial
  v_atual uuid := interno.quem_tem_o_acesso(p_linha.igreja_id);
  v_ate date;
  v_preside boolean := interno.pode_ser_cargo_de_presidente(p_linha.cargo);
  v_ha_presidente boolean;              -- fica alguém como presidente
  v_ele_preside boolean;                -- fica um cargo de presidente de quem tem o acesso
  v_ele_fica boolean;                   -- quem tem o acesso fica na diretoria, em qualquer cargo
  v_impede text;
begin
  select coalesce(d.recompoe_id, d.id) into v_ata from public.igreja_documentos d where d.id = p_linha.documento_id;
  select * into v_volta from interno.linhas_da_ata(v_ata) l where l.id = p_linha.substitui_id;
  v_ate := interno.validade_da_ata_se(v_ata, p_linha.id, v_volta.id);

  select coalesce(bool_or(interno.pode_ser_cargo_de_presidente(l.cargo)), false),
         coalesce(bool_or(interno.pode_ser_cargo_de_presidente(l.cargo) and interno.linha_e_de(l, v_atual)), false),
         coalesce(bool_or(interno.linha_e_de(l, v_atual)), false)
    into v_ha_presidente, v_ele_preside, v_ele_fica
  from interno.linhas_da_ata(v_ata) l
  where l.id <> p_linha.id
    and current_date between l.inicio and least(l.fim, case when l.id = v_volta.id then l.fim else coalesce(l.encerrado_em, l.fim) end);

  v_impede := case
    when interno.linha_e_de(p_linha, v_eu) or (v_volta.id is not null and interno.linha_e_de(v_volta, v_eu)) then
      'É o seu cargo: outra pessoa da secretaria ou da presidência precisa fazer isso.'
    when p_linha.documento_id = v_ata and not exists (
           select 1 from interno.linhas_da_ata(v_ata) l where l.documento_id = v_ata and l.id <> p_linha.id) then
      'Este é o único cargo da ata. Se a ata inteira está errada, registre a ata certa.'
    when p_linha.encerrado_em is not null then
      'O cargo de ' || p_linha.cargo || ' já foi substituído por outra eleição parcial.'
    when exists (select 1 from public.igreja_diretoria e join public.igreja_documentos d on d.id = e.documento_id
                 where e.substitui_id = p_linha.id and e.arquivado_em is null and d.situacao = 'pendente' and d.arquivado_em is null) then
      'Uma eleição parcial que troca este cargo espera a conferência. Confira ou recuse essa ata primeiro.'
    when v_ate < current_date then
      'Sem este cargo, a diretoria teria terminado em ' || to_char(v_ate, 'DD/MM/YYYY') || '. Registre a ata da diretoria que está valendo.'
  end;
  return interno.quem_preside_para_a_tela(p_linha.igreja_id) || jsonb_build_object(
    'impede', v_impede,
    'valido_ate', v_ate,
    'volta_id', v_volta.id,
    'pergunta', v_atual is not null and ((v_preside and not v_ele_preside) or (interno.linha_e_de(p_linha, v_atual) and not v_ele_fica)),
    'fica_sem_presidente', v_preside and not v_ha_presidente);
end;
$$;

-- O que acontece se o cargo voltar: `impede`, até quando a diretoria passa a valer, quem deixa o cargo de novo e se abre a pergunta
create function interno.se_devolver_o_cargo(p_tirado public.igreja_cargos_tirados)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_linha public.igreja_diretoria;
  v_ata public.igreja_documentos;
  v_sai public.igreja_diretoria;        -- quem voltou ao cargo com a retirada, e deixa o cargo de novo
  v_de_quem text;                       -- quem entrou no cargo depois da retirada
  v_atual uuid := interno.quem_tem_o_acesso(p_tirado.igreja_id);
  v_impede text;
begin
  select * into v_linha from public.igreja_diretoria g where g.id = p_tirado.diretoria_id;
  select a.* into v_ata from public.igreja_documentos d join public.igreja_documentos a on a.id = coalesce(d.recompoe_id, d.id)
  where d.id = v_linha.documento_id;
  select * into v_sai from interno.linhas_da_ata(v_ata.id) l where l.id = v_linha.substitui_id;

  select l.nome into v_de_quem
  from interno.linhas_da_ata(v_ata.id) l join public.igreja_documentos d on d.id = l.documento_id
  where l.encerrado_em is null and l.id is distinct from v_sai.id
    and (l.substitui_id = v_sai.id or interno.cargo_para_comparar(l.cargo) = interno.cargo_para_comparar(v_linha.cargo))
    and greatest(coalesce(l.conferido_em, d.conferido_em, l.criado_em),
                 (select max(t.devolvido_em) from public.igreja_cargos_tirados t where t.diretoria_id = l.id)) > p_tirado.tirado_em
  order by l.criado_em desc limit 1;

  v_impede := case
    when v_ata.arquivado_em is not null or v_ata.valido_ate < current_date then
      'O mandato desta ata terminou em ' || to_char(v_ata.valido_ate, 'DD/MM/YYYY') || '. Aqui fica só o registro.'
    when v_ata.id is distinct from interno.ata_da_diretoria_de_hoje(p_tirado.igreja_id) then
      'Outra diretoria já está em vigor. Aqui fica só o registro.'
    when v_linha.fim < current_date then
      'O mandato deste cargo terminou em ' || to_char(v_linha.fim, 'DD/MM/YYYY') || '. Aqui fica só o registro.'
    when interno.linha_e_de(v_linha, v_eu) or (v_sai.id is not null and interno.linha_e_de(v_sai, v_eu)) then
      'É o seu cargo: outra pessoa da secretaria ou da presidência precisa fazer isso.'
    when v_de_quem is not null then
      'Não dá para devolver: o cargo de ' || v_linha.cargo || ' já é de ' || v_de_quem || '.'
    when v_linha.pessoa_id is not null and not interno.associado_ativo(v_linha.pessoa_id) then
      'Não dá para devolver: ' || v_linha.nome || ' não é mais associado ao COMEP.'
  end;
  return interno.quem_preside_para_a_tela(p_tirado.igreja_id) || jsonb_build_object(
    'impede', v_impede,
    'valido_ate', interno.validade_da_ata_se(v_ata.id, case when v_sai.documento_id <> v_ata.id then v_sai.id end, v_linha.id),
    'sai_id', v_sai.id,
    'pergunta', v_atual is not null and interno.pode_ser_cargo_de_presidente(v_linha.cargo) and not interno.linha_e_de(v_linha, v_atual));
end;
$$;


-- ---------------------------------------------------------------------
-- 3. O cargo certo lançado para quem já tem o acesso: a pergunta some
-- ---------------------------------------------------------------------
-- Só a pergunta que nasceu de um cargo tirado, e nunca pela mão de quem tem o acesso (ninguém confirma o próprio): nem quem está lançando
-- agora, nem quem conferiu o cargo. As outras perguntas seguem a regra delas (interno.conferir_quem_preside).
create function interno.cargo_certo_responde_a_duvida()
returns trigger
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_duvida public.duvidas_quem_preside;
  v_ata uuid;
begin
  select * into v_duvida from public.duvidas_quem_preside d
  where d.igreja_id = new.igreja_id and d.acertada_em is null and d.cargo_tirado_id is not null;
  if not found or v_eu is null or v_eu = v_duvida.quem_tem_id then
    return null;
  end if;
  v_ata := interno.ata_da_diretoria_de_hoje(new.igreja_id);
  if exists (select 1 from interno.linhas_da_ata(v_ata) l join public.igreja_documentos d on d.id = l.documento_id
             where interno.cargo_de_presidente(l.cargo) and l.pessoa_id = v_duvida.quem_tem_id
               and current_date between l.inicio and least(l.fim, coalesce(l.encerrado_em, l.fim))
               and coalesce(l.conferido_por, d.conferido_por) is distinct from v_duvida.quem_tem_id)
     and not exists (select 1 from interno.linhas_da_ata(v_ata) l
                     where interno.pode_ser_cargo_de_presidente(l.cargo) and not interno.linha_e_de(l, v_duvida.quem_tem_id)
                       and l.encerrado_em is null) then
    update public.duvidas_quem_preside
    set acerto = 'continua', acertada_em = now(), acertada_por = v_eu,
        motivo_acerto = 'O cargo de presidente foi lançado na diretoria para quem já tinha o acesso.'
    where id = v_duvida.id and acertada_em is null;
  end if;
  return null;
end;
$$;
create trigger cargo_certo_responde_a_duvida
  after insert or update of conferencia, encerrado_em, arquivado_em on public.igreja_diretoria
  for each row execute function interno.cargo_certo_responde_a_duvida();
create trigger cargo_certo_responde_a_duvida
  after update of situacao on public.igreja_documentos
  for each row when (new.tipo = 'ata_diretoria' and new.situacao = 'conferido') execute function interno.cargo_certo_responde_a_duvida();

-- A eleição parcial mandada ao mesmo tempo que a retirada do cargo que ela troca: quem chega depois espera e lê o que ficou
create function interno.cargo_que_muda_existe()
returns trigger
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
begin
  perform 1 from public.igreja_diretoria g where g.id = new.substitui_id and g.arquivado_em is null for key share;
  if not found then
    raise exception 'O cargo que muda tem de ser da diretoria em vigor desta igreja.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger cargo_que_muda_existe
  before insert on public.igreja_diretoria
  for each row when (new.substitui_id is not null) execute function interno.cargo_que_muda_existe();


-- ---------------------------------------------------------------------
-- 4. O que a tela mostra
-- ---------------------------------------------------------------------
-- Os cargos da diretoria de hoje, com o que acontece se cada um sair; e quem é avisado
create function interno.cargos_para_tirar(p_igreja_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência do COMEP tiram um cargo da diretoria.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', l.id) || interno.se_tirar_o_cargo(l) order by l.ordem, l.id)
    from interno.linhas_da_ata(interno.ata_da_diretoria_de_hoje(p_igreja_id)) l
    where current_date between l.inicio and least(l.fim, coalesce(l.encerrado_em, l.fim))), '[]'::jsonb);
end;
$$;

-- Os tirados. Para a secretaria e a presidência, tudo; para quem cuida da igreja, o que o histórico dela mostra (nunca o motivo)
create function interno.cargos_tirados(p_igreja_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_comep boolean := (select interno.tenho_perfil('secretaria', 'presidencia'));
begin
  if not v_comep and not coalesce(interno.cuido_da_igreja(p_igreja_id), false) then
    raise exception 'Só quem preside a igreja, a secretaria ou a presidência do COMEP veem a diretoria dela.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
        'id', t.id, 'tirado_em', t.tirado_em, 'devolvido_em', t.devolvido_em,
        'linha', (select jsonb_object_agg(c.key, c.value) from jsonb_each(to_jsonb(g)) c
                  where c.key in ('id', 'documento_id', 'ordem', 'cargo', 'pessoa_id', 'nome', 'inicio', 'fim', 'substitui_id', 'encerrado_em',
                                  'acrescentado_em', 'acrescentado_por', 'conferencia', 'conferido_em', 'motivo_recusa')))
      || case when v_comep then jsonb_build_object('tirado_por', p.nome, 'motivo', t.motivo) else '{}'::jsonb end
      || case when v_comep and t.devolvido_em is null then interno.se_devolver_o_cargo(t) else '{}'::jsonb end
      order by t.tirado_em desc, t.id)
    from public.igreja_cargos_tirados t
    join public.igreja_diretoria g on g.id = t.diretoria_id
    join public.pessoas p on p.id = t.tirado_por
    where t.igreja_id = p_igreja_id), '[]'::jsonb);
end;
$$;


-- ---------------------------------------------------------------------
-- 5. Tirar e devolver
-- ---------------------------------------------------------------------
-- Quem preside a igreja é avisado das duas coisas
create function interno.avisar_quem_preside_do_cargo(p_linha public.igreja_diretoria, p_titulo text, p_o_que text, p_chave text)
returns void
language sql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
  select interno.notificar(interno.pastores_da_igreja(p_linha.igreja_id), 'documentos', p_titulo,
    (select i.nome from public.igrejas i where i.id = p_linha.igreja_id) || ': '
      || case when interno.tenho_perfil('secretaria') then 'a secretaria' else 'a presidência do COMEP' end || ' '
      || (select format(p_o_que, p_linha.cargo, p_linha.nome, to_char(d.valido_de, 'DD/MM/YYYY')) || ' A diretoria vale até '
             || (select to_char(a.valido_ate, 'DD/MM/YYYY') from public.igreja_documentos a where a.id = coalesce(d.recompoe_id, d.id)) || '.'
          from public.igreja_documentos d where d.id = p_linha.documento_id),
    '/minha-igreja/diretoria', p_chave, false, now());
$$;

create function interno.tirar_cargo_por_engano(p_id uuid, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_motivo text := nullif(interno.sem_invisiveis(p_motivo), '');
  v_linha public.igreja_diretoria;
  v_ata uuid;
  v_atual uuid;
  v_conta jsonb;
  v_tirado uuid;
  v_perde_acesso boolean;
begin
  if v_eu is null or not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência do COMEP tiram um cargo da diretoria.' using errcode = '42501';
  end if;
  if v_motivo is null or char_length(v_motivo) not between 3 and 500 then
    raise exception 'Escreva por que foi engano (de 3 a 500 letras): fica na auditoria.' using errcode = 'P0001';
  end if;
  select coalesce(d.recompoe_id, d.id) into v_ata
  from public.igreja_diretoria g join public.igreja_documentos d on d.id = g.documento_id where g.id = p_id;
  -- a ata, a linha e quem tem o acesso, nesta ordem, a das outras funções da diretoria: quem chega depois espera e lê o que ficou
  perform 1 from public.igreja_documentos d where d.id = v_ata for update;
  select * into v_linha from public.igreja_diretoria g where g.id = p_id for update;
  if exists (select 1 from public.igreja_cargos_tirados t where t.diretoria_id = p_id and t.devolvido_em is null) then
    raise exception 'Este cargo já foi tirado. Atualize a página.' using errcode = 'P0001';
  end if;
  if v_ata is null or v_ata is distinct from interno.ata_da_diretoria_de_hoje(v_linha.igreja_id)
     or not exists (select 1 from interno.linhas_da_ata(v_ata) l
                    where l.id = p_id and current_date between l.inicio and least(l.fim, coalesce(l.encerrado_em, l.fim))) then
    raise exception 'Só sai por aqui o cargo da diretoria em vigor. Atualize a página.' using errcode = 'P0001';
  end if;
  perform 1 from public.vinculos_igreja v
  where v.igreja_id = v_linha.igreja_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null
  for no key update;
  v_atual := interno.quem_tem_o_acesso(v_linha.igreja_id);
  v_conta := interno.se_tirar_o_cargo(v_linha);
  if v_conta ->> 'impede' is not null then
    raise exception '%', v_conta ->> 'impede' using errcode = 'P0001';
  end if;
  -- o acesso aos ministros que quem preside deu a esta pessoa, por este cargo
  v_perde_acesso := exists (select 1 from public.igreja_editores e
    where e.diretoria_id = p_id and e.retirado_em is null and e.arquivado_em is null and e.ate >= current_date);

  insert into public.igreja_cargos_tirados (igreja_id, diretoria_id, motivo, tirado_por)
  values (v_linha.igreja_id, p_id, v_motivo, v_eu) returning id into v_tirado;
  update public.igreja_diretoria set arquivado_em = now() where id = p_id;
  update public.igreja_diretoria set encerrado_em = null where id = (v_conta ->> 'volta_id')::uuid;
  perform interno.recalcular_validade_da_ata(v_ata);

  if (v_conta ->> 'pergunta')::boolean then
    -- 7 dias a contar de hoje; a pergunta aberta sobre outra coisa não ganha prazo
    insert into public.duvidas_quem_preside as d
      (igreja_id, documento_id, quem_tem_id, eleito_nome, eleito_id, cargo, posse, prazo, cargo_tirado_id)
    values (v_linha.igreja_id, v_linha.documento_id, v_atual, v_linha.nome, v_linha.pessoa_id, v_linha.cargo, current_date, current_date + 7, v_tirado)
    on conflict (igreja_id) where acertada_em is null do update
    set documento_id = excluded.documento_id, quem_tem_id = excluded.quem_tem_id, eleito_nome = excluded.eleito_nome, eleito_id = excluded.eleito_id,
        cargo = excluded.cargo, posse = excluded.posse, cargo_tirado_id = excluded.cargo_tirado_id,
        prazo = case when d.cargo_tirado_id is null and (d.documento_id, d.eleito_nome, d.cargo) = (excluded.documento_id, excluded.eleito_nome, excluded.cargo)
                     then excluded.prazo else least(d.prazo, excluded.prazo) end;
  elsif v_eu is distinct from v_atual then
    -- a pergunta era sobre o cargo que saiu, e quem tem o acesso continua como presidente na diretoria
    update public.duvidas_quem_preside
    set acerto = 'continua', acertada_em = now(), acertada_por = v_eu,
        motivo_acerto = 'O cargo que deixava a dúvida foi tirado da diretoria: tinha sido lançado por engano.'
    where igreja_id = v_linha.igreja_id and acertada_em is null
      and (documento_id, eleito_nome, cargo) = (v_linha.documento_id, v_linha.nome, v_linha.cargo)
      and interno.pode_ser_cargo_de_presidente(v_linha.cargo);
  end if;

  if v_perde_acesso then
    perform interno.notificar(array[v_linha.pessoa_id], 'recado', 'O seu acesso aos ministros da igreja terminou',
      'O seu cargo de ' || v_linha.cargo || ' saiu da diretoria da igreja: tinha sido lançado por engano. Com ele, acabou o seu acesso para mudar os dados dos ministros da igreja.',
      null, 'cargo-tirado-acesso:' || v_tirado);
  end if;
  perform interno.avisar_quem_preside_do_cargo(v_linha, 'Cargo tirado da diretoria',
    'tirou o cargo de %s (%s), lançado por engano na ata de %s.', 'cargo-tirado:' || v_tirado);
  return jsonb_build_object('pergunta', v_conta -> 'pergunta', 'avisado', v_conta -> 'avisado');
end;
$$;

create function interno.devolver_cargo(p_id uuid, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
set timezone to 'America/Belem'
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_motivo text := nullif(interno.sem_invisiveis(p_motivo), '');
  v_tirado public.igreja_cargos_tirados;
  v_linha public.igreja_diretoria;
  v_doc public.igreja_documentos;
  v_conta jsonb;
begin
  if v_eu is null or not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência do COMEP devolvem um cargo à diretoria.' using errcode = '42501';
  end if;
  if v_motivo is null or char_length(v_motivo) not between 3 and 500 then
    raise exception 'Escreva por que devolver (de 3 a 500 letras): fica na auditoria.' using errcode = 'P0001';
  end if;
  select d.* into v_doc
  from public.igreja_cargos_tirados t join public.igreja_diretoria g on g.id = t.diretoria_id join public.igreja_documentos d on d.id = g.documento_id
  where t.id = p_id;
  perform 1 from public.igreja_documentos d where d.id = coalesce(v_doc.recompoe_id, v_doc.id) for update;
  select * into v_tirado from public.igreja_cargos_tirados t where t.id = p_id for update;
  if v_tirado.id is null or v_tirado.devolvido_em is not null then
    raise exception 'Este cargo já foi devolvido, ou não foi tirado. Atualize a página.' using errcode = 'P0001';
  end if;
  select * into v_linha from public.igreja_diretoria g where g.id = v_tirado.diretoria_id for update;
  perform 1 from public.vinculos_igreja v
  where v.igreja_id = v_linha.igreja_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null
  for no key update;
  v_conta := interno.se_devolver_o_cargo(v_tirado);
  if v_conta ->> 'impede' is not null then
    raise exception '%', v_conta ->> 'impede' using errcode = 'P0001';
  end if;

  update public.igreja_cargos_tirados set devolvido_em = now(), devolvido_por = v_eu, motivo_devolucao = v_motivo where id = p_id;
  update public.igreja_diretoria set encerrado_em = v_linha.inicio - 1 where id = (v_conta ->> 'sai_id')::uuid;
  update public.igreja_diretoria set arquivado_em = null where id = v_linha.id;
  perform interno.recalcular_validade_da_ata(coalesce(v_doc.recompoe_id, v_doc.id));

  if (v_conta ->> 'pergunta')::boolean then
    -- volta a ser a pergunta da ata: outra pessoa como presidente, com os 7 dias da posse escrita nela
    update public.duvidas_quem_preside
    set documento_id = v_linha.documento_id, eleito_nome = v_linha.nome, eleito_id = v_linha.pessoa_id, cargo = v_linha.cargo,
        posse = v_linha.inicio, prazo = least(prazo, v_linha.inicio + 7), cargo_tirado_id = null
    where igreja_id = v_linha.igreja_id and acertada_em is null and cargo_tirado_id = p_id;
    if not found then
      v_doc.recompoe_id := null;   -- a dúvida já está decidida: a conta da eleição parcial não se refaz
      perform interno.abrir_duvida_quem_preside(v_doc, jsonb_build_object('efeito', 'duvida', 'de_id', interno.quem_tem_o_acesso(v_linha.igreja_id),
        'para', v_linha.nome, 'para_id', v_linha.pessoa_id, 'cargo', v_linha.cargo, 'posse', v_linha.inicio));
    end if;
  else
    update public.duvidas_quem_preside
    set acerto = 'continua', acertada_em = now(), acertada_por = v_eu, motivo_acerto = 'O cargo que tinha sido tirado foi devolvido à diretoria.'
    where igreja_id = v_linha.igreja_id and acertada_em is null and cargo_tirado_id = p_id;
  end if;

  perform interno.avisar_quem_preside_do_cargo(v_linha, 'Cargo devolvido à diretoria',
    'devolveu o cargo de %s (%s), da ata de %s.', 'cargo-devolvido:' || p_id);
  return jsonb_build_object('pergunta', v_conta -> 'pergunta', 'avisado', v_conta -> 'avisado');
end;
$$;


-- ---------------------------------------------------------------------
-- 6. A lista das pendências diz quando a pergunta veio de um cargo tirado
-- ---------------------------------------------------------------------
-- A de 20261228150000, igual, com a coluna `cargo_tirado` no fim: nela, `posse` é o dia da retirada
drop function public.listar_duvidas_quem_preside(uuid);
drop function interno.listar_duvidas_quem_preside(uuid);

create function interno.listar_duvidas_quem_preside(p_igreja_id uuid)
returns table (id uuid, documento_id uuid, igreja_id uuid, igreja text, cargo text, eleito text, eleito_ligado boolean, posse date, prazo date,
               conferida_em date, quem_tem_id uuid, quem_tem text, quem_tem_numero integer, parcial boolean, cargo_tirado boolean)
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
         d.quem_tem_id, p.nome, a.numero_registro, doc.recompoe_id is not null, d.cargo_tirado_id is not null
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
               conferida_em date, quem_tem_id uuid, quem_tem text, quem_tem_numero integer, parcial boolean, cargo_tirado boolean)
language sql stable security invoker set search_path = '' set timezone to 'America/Belem' as $$
  select * from interno.listar_duvidas_quem_preside(p_igreja_id);
$$;


-- ---------------------------------------------------------------------
-- 7. Quem executa
-- ---------------------------------------------------------------------
create function public.cargos_para_tirar(p_igreja_id uuid)
returns jsonb language sql stable security invoker set search_path = '' set timezone to 'America/Belem' as $$
  select interno.cargos_para_tirar(p_igreja_id);
$$;
create function public.cargos_tirados(p_igreja_id uuid)
returns jsonb language sql stable security invoker set search_path = '' set timezone to 'America/Belem' as $$
  select interno.cargos_tirados(p_igreja_id);
$$;
create function public.tirar_cargo_por_engano(p_id uuid, p_motivo text)
returns jsonb language sql security invoker set search_path = '' set timezone to 'America/Belem' as $$
  select interno.tirar_cargo_por_engano(p_id, p_motivo);
$$;
create function public.devolver_cargo(p_id uuid, p_motivo text)
returns jsonb language sql security invoker set search_path = '' set timezone to 'America/Belem' as $$
  select interno.devolver_cargo(p_id, p_motivo);
$$;

-- os ajudantes só as outras funções do banco chamam (como dono)
revoke all on function interno.duvida_deixa_o_cargo_tirado(), interno.ata_da_diretoria_de_hoje(uuid), interno.linhas_da_ata(uuid),
  interno.linha_e_de(public.igreja_diretoria, uuid), interno.cargo_para_comparar(text), interno.validade_da_ata_se(uuid, uuid, uuid),
  interno.quem_tem_o_acesso(uuid), interno.quem_preside_para_a_tela(uuid), interno.se_tirar_o_cargo(public.igreja_diretoria), interno.se_devolver_o_cargo(public.igreja_cargos_tirados),
  interno.cargo_certo_responde_a_duvida(), interno.cargo_que_muda_existe(),
  interno.avisar_quem_preside_do_cargo(public.igreja_diretoria, text, text, text) from public;
revoke all on function interno.cargos_para_tirar(uuid), interno.cargos_tirados(uuid), interno.tirar_cargo_por_engano(uuid, text),
  interno.devolver_cargo(uuid, text), interno.listar_duvidas_quem_preside(uuid) from public;
grant execute on function interno.cargos_para_tirar(uuid), interno.cargos_tirados(uuid), interno.tirar_cargo_por_engano(uuid, text),
  interno.devolver_cargo(uuid, text), interno.listar_duvidas_quem_preside(uuid) to authenticated;
revoke all on function public.cargos_para_tirar(uuid), public.cargos_tirados(uuid), public.tirar_cargo_por_engano(uuid, text),
  public.devolver_cargo(uuid, text), public.listar_duvidas_quem_preside(uuid) from public, anon;
grant execute on function public.cargos_para_tirar(uuid), public.cargos_tirados(uuid), public.tirar_cargo_por_engano(uuid, text),
  public.devolver_cargo(uuid, text), public.listar_duvidas_quem_preside(uuid) to authenticated;
