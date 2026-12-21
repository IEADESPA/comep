-- =====================================================================
-- OS DADOS PARA PAGAR (issue #182; Configurações › Pagamentos e "Como pagar", as telas 10.10 e 10.9 da rodada 38,
-- aprovadas em 27/11/2026)
--
-- A chave PIX, em nome de quem ela está, o banco, a agência e a conta do COMEP, numa tabela própria de uma linha:
--   * lê quem é do COMEP (interno.sou_do_comep, a mesma regra da diretoria e das assembleias). O visitante do site não: por
--     isso ela não fica na dados_comep, que é pública;
--   * só a tesouraria e a presidência mudam, e só por salvar_dados_pagamento, que recusa quando os dados mudaram depois de a
--     tela abrir. Toda mudança fica na auditoria, com o antes e o depois, e avisa a presidência no sino, inclusive quem mudou.
--     O aviso diz o que mudou, nunca a chave nem a conta;
--   * a chave é da conta do COMEP: o CNPJ, um e-mail, um telefone ou a aleatória. A do CPF de uma pessoa não entra. Cada tipo
--     tem o formato do PIX (o manual do Banco Central), que o código "copia e cola" leva igual (src/utilitarios/pix.ts).
--
-- Quem é a presidência de hoje, com o perfil dado à mão ou o do mandato, já estava em quem_responde_ao_titular: a regra sai dele
-- para uma função que recebe os perfis (interno.pessoas_com_perfil_ou_cargo), e ele passa a chamá-la, com o mesmo resultado.
--
-- A linha nasce vazia: quem informa a chave e a conta é a tesouraria, pela tela. Nenhum outro dado muda, e o site de antes
-- funciona com o banco novo. A volta está no plano de volta do PR. O teste: testes/banco/dados_pagamento.test.ts.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. A tabela
-- ---------------------------------------------------------------------
create table public.dados_pagamento (
  id            boolean primary key default true check (id),
  pix_tipo      text check (pix_tipo in ('cnpj', 'email', 'telefone', 'aleatoria')),
  pix_chave     text,
  pix_nome      text check (char_length(pix_nome) <= 120),
  banco         text check (char_length(banco) <= 60),
  agencia       text check (agencia ~ '^[0-9][0-9-]{0,8}[0-9X]$'),
  conta         text check (conta ~ '^[0-9][0-9 ./-]{0,28}[0-9X]$'),
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  constraint dados_pagamento_pix_inteiro check (num_nulls(pix_tipo, pix_chave, pix_nome) in (0, 3)),
  constraint dados_pagamento_conta_inteira check (num_nulls(banco, agencia, conta) in (0, 3)),
  constraint dados_pagamento_chave_do_tipo check (
    case pix_tipo
      when 'cnpj' then pix_chave ~ '^[0-9A-Z]{14}$' and interno.cnpj_valido(pix_chave)
      when 'email' then char_length(pix_chave) <= 77 and pix_chave ~ '^[a-z0-9.!#$%&''*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$'
      -- o DDD que existe; depois, o celular (o 9 e mais 8 números) ou o fixo (8 números, de 2 a 5 no começo)
      when 'telefone' then pix_chave ~ ('^\+55(1[1-9]|2[12478]|3[1-578]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])'
                                        || '(9[0-9]{8}|[2-5][0-9]{7})$')
      when 'aleatoria' then pix_chave ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
      else true
    end
  )
);
comment on table public.dados_pagamento is
  'Os dados para pagar ao COMEP (uma linha só): a chave PIX, o banco, a agência e a conta. Lê quem é do COMEP; mudam a tesouraria e a presidência.';
comment on column public.dados_pagamento.pix_chave is
  'A chave como o PIX a guarda: o CNPJ só com os 14 caracteres, o telefone com +55, o e-mail e a aleatória em minúsculas.';
comment on column public.dados_pagamento.pix_nome is 'Em nome de quem a chave está (o COMEP).';
select interno.aplicar_padroes('public.dados_pagamento');
insert into public.dados_pagamento (id) values (true);


-- ---------------------------------------------------------------------
-- 2. O texto limpo (o mesmo do nome das pessoas); o campo em branco é vazio
-- ---------------------------------------------------------------------
create function interno.limpar_dados_pagamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.pix_tipo  := nullif(interno.sem_invisiveis(new.pix_tipo), '');
  new.pix_chave := nullif(interno.sem_invisiveis(new.pix_chave), '');
  new.pix_nome  := nullif(interno.sem_invisiveis(new.pix_nome), '');
  new.banco     := nullif(interno.sem_invisiveis(new.banco), '');
  new.agencia   := nullif(interno.sem_invisiveis(new.agencia), '');
  new.conta     := nullif(interno.sem_invisiveis(new.conta), '');
  return new;
end;
$$;
comment on function interno.limpar_dados_pagamento() is 'Limpa os dados para pagar em toda gravação (como o nome das pessoas).';
create trigger limpar_dados_pagamento
  before insert or update on public.dados_pagamento
  for each row execute function interno.limpar_dados_pagamento();


-- ---------------------------------------------------------------------
-- 3. Salvar: só por aqui. A tela manda o instante da última mudança que ela viu (atualizado_em); se os dados mudaram depois,
--    recusa, para a tela aberta antes não devolver a chave velha (como interno.corrigir_fim_mandato)
-- ---------------------------------------------------------------------
create function interno.salvar_dados_pagamento(
  p_visto timestamptz, p_pix_tipo text, p_pix_chave text, p_pix_nome text, p_banco text, p_agencia text, p_conta text
)
returns public.dados_pagamento
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_linha public.dados_pagamento;
begin
  if not (select interno.tenho_perfil('tesouraria', 'presidencia')) then
    raise exception 'Só a tesouraria e a presidência mudam os dados para pagar.' using errcode = '42501';
  end if;
  select * into v_linha from public.dados_pagamento where id for update;
  if v_linha.atualizado_em is distinct from p_visto then
    raise exception 'Estes dados mudaram enquanto a tela estava aberta. Confira e salve de novo.' using errcode = 'P0001';
  end if;
  update public.dados_pagamento
  set pix_tipo = p_pix_tipo, pix_chave = p_pix_chave, pix_nome = p_pix_nome, banco = p_banco, agencia = p_agencia, conta = p_conta
  where id
  returning * into v_linha;
  return v_linha;
end;
$$;
comment on function interno.salvar_dados_pagamento(timestamptz, text, text, text, text, text, text) is
  'Muda os dados para pagar (só a tesouraria e a presidência) e devolve o que ficou gravado. Recusa quando eles mudaram depois de p_visto.';

create function public.salvar_dados_pagamento(
  p_visto timestamptz, p_pix_tipo text, p_pix_chave text, p_pix_nome text, p_banco text, p_agencia text, p_conta text
)
returns public.dados_pagamento
language sql
security invoker
set search_path = ''
as $$
  select * from interno.salvar_dados_pagamento(p_visto, p_pix_tipo, p_pix_chave, p_pix_nome, p_banco, p_agencia, p_conta);
$$;


-- ---------------------------------------------------------------------
-- 4. Quem tem um perfil hoje: o dado à mão ou o do cargo do mandato (a regra que era só de quem_responde_ao_titular)
-- ---------------------------------------------------------------------
create function interno.pessoas_com_perfil_ou_cargo(p_perfis public.perfil_acesso[])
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
    where pa.arquivado_em is null and pa.perfil = any (p_perfis) and not interno.saiu_do_comep(pa.pessoa_id)
    union all
    select m.pessoa_id
    from public.mandatos m
    join public.pessoas p on p.id = m.pessoa_id and p.arquivado_em is null
    join public.associados a on a.pessoa_id = m.pessoa_id and a.arquivado_em is null and a.situacao = 'ativo'
    where m.arquivado_em is null and current_date between m.inicio and interno.fim_efetivo(m)
      and interno.perfis_do_cargo(m.cargo) && p_perfis
  ) x;
$$;
comment on function interno.pessoas_com_perfil_ou_cargo(public.perfil_acesso[]) is
  'As pessoas com um dos perfis da diretoria hoje, dado à mão ou vindo do cargo do mandato vigente, sem quem saiu do COMEP.';

create or replace function interno.quem_responde_ao_titular()
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select interno.pessoas_com_perfil_ou_cargo(array['secretaria', 'presidencia']::public.perfil_acesso[]);
$$;


-- ---------------------------------------------------------------------
-- 5. Toda mudança avisa a presidência
-- ---------------------------------------------------------------------
create function interno.avisar_dados_pagamento()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pix   boolean := (old.pix_tipo, old.pix_chave, old.pix_nome) is distinct from (new.pix_tipo, new.pix_chave, new.pix_nome);
  v_conta boolean := (old.banco, old.agencia, old.conta) is distinct from (new.banco, new.agencia, new.conta);
  v_nome  text;
begin
  if not (v_pix or v_conta) then
    return null;
  end if;
  select p.nome into v_nome from public.pessoas p where p.usuario_id = auth.uid();
  -- sem a chave do aviso (o null): cada mudança é um aviso novo
  perform interno.notificar(
    interno.pessoas_com_perfil_ou_cargo(array['presidencia']::public.perfil_acesso[]), 'recado', 'Os dados para pagar mudaram',
    coalesce(v_nome || ' mudou ', 'Mudou ')
      || case when v_pix and v_conta then 'a chave PIX e a conta' when v_pix then 'a chave PIX' else 'a conta' end
      || ', em Configurações › Pagamentos. Confira se '
      || case when v_pix and v_conta then 'estão certas.' else 'está certa.' end,
    '/configuracoes/pagamentos', null);
  return null;
end;
$$;
comment on function interno.avisar_dados_pagamento() is
  'Avisa a presidência, no sino, de toda mudança na chave PIX ou na conta (inclusive quem mudou), sem dizer quais são.';
create trigger avisar_dados_pagamento
  after update on public.dados_pagamento
  for each row execute function interno.avisar_dados_pagamento();


-- ---------------------------------------------------------------------
-- 6. Quem lê e quem muda: a tabela só se lê; mudar é pela função, que confere o perfil
-- ---------------------------------------------------------------------
revoke all on function interno.limpar_dados_pagamento(), interno.avisar_dados_pagamento(),
  interno.pessoas_com_perfil_ou_cargo(public.perfil_acesso[]) from public, anon, authenticated;
revoke all on function interno.salvar_dados_pagamento(timestamptz, text, text, text, text, text, text),
  public.salvar_dados_pagamento(timestamptz, text, text, text, text, text, text) from public, anon;
grant execute on function interno.salvar_dados_pagamento(timestamptz, text, text, text, text, text, text),
  public.salvar_dados_pagamento(timestamptz, text, text, text, text, text, text) to authenticated;

revoke all on public.dados_pagamento from anon, authenticated;
grant select on public.dados_pagamento to authenticated;
alter table public.dados_pagamento enable row level security;

create policy "dados para pagar: quem é do COMEP vê"
  on public.dados_pagamento for select to authenticated using ((select interno.sou_do_comep()));
