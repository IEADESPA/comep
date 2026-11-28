-- Rodada 35 (desenho correcao-igreja-2, aprovado pelo presidente em 25/11/2026): o dado que exige prova só sai com o
-- documento ANEXO no pedido, e a secretaria confere com o documento aberto ao lado.
--
-- 1. O que exige prova (interno.documentos_do_campo, a mesma lista de src/utilitarios/correcao.ts):
--    nome completo (RG, CNH, certidão de casamento), CPF (RG, CNH, comprovante do CPF da Receita), nome da mãe e do pai
--    (RG, certidão de nascimento), título pedido pelo próprio ministro (certificado de consagração, ata da igreja que
--    consagrou) e, da igreja, o CNPJ e o nome (cartão CNPJ; no nome, a ata que mudou o estatuto vai à parte, opcional).
--    Telefone, e-mail, função e igreja não pedem documento (e o anexo é recusado: não se guarda o que não precisa).
-- 2. O documento do ministro vai para o balde novo `correcoes` (privado, 10 MB, PDF e foto), na pasta de quem pede.
--    Só a secretaria e a presidência abrem, e só até o dia de apagar. O cartão e a ata da igreja vão para o balde
--    `igrejas`, que já existe (a pasta da igreja).
-- 3. LGPD (exceção ao "nada se apaga", decidida pelo presidente na rodada 35): o arquivo do documento do ministro é
--    apagado 30 dias depois da resposta, aceita ou recusada. A regra do balde já não deixa abrir a partir do dia; a
--    rotina `apagar-anexos` (Edge Function, uma vez por dia) apaga o arquivo pela API do Storage e marca `apagado_em`.
--    A linha do anexo FICA: é o registro "conferido com a CNH, em 25/11/2026, por Ir. Rute Almeida".
-- 4. Aceito o pedido da igreja, o cartão entra em Documentos como o Cartão CNPJ novo, conferido (o anterior fica no
--    histórico), e a ata entra como "outro" documento. O cartão é dado da igreja: não se apaga.
-- 5. Quem preside pede pelo ministro só o nome (com o documento), o telefone e o e-mail. O título, a função e a igreja
--    ele passa a mudar direto (rodada 36, migração seguinte); o CPF e a filiação continuam só com o próprio ministro.
-- 6. As versões sem o anexo saem da API (ficam só para o banco): `pedir_correcao_dado` de 4 argumentos e
--    `pedir_correcao_da_igreja` de 3.

-- ---------------------------------------------------------------------
-- 1. O balde do documento do ministro
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('correcoes', 'correcoes', false, 10485760, array['application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- ---------------------------------------------------------------------
-- 2. O anexo de cada pedido
-- ---------------------------------------------------------------------
create table public.pedidos_correcao_anexos (
  id            uuid primary key default gen_random_uuid(),
  pedido_id     uuid not null references public.pedidos_correcao (id),
  papel         text not null default 'prova' check (papel in ('prova', 'ata')),
  balde         text not null check (balde in ('correcoes', 'igrejas')),
  caminho       text not null check (length(caminho) <= 200),
  documento     text not null check (documento in ('rg', 'cnh', 'cpf_receita', 'certidao_nascimento', 'certidao_casamento',
                                                   'certificado_consagracao', 'ata_consagracao', 'cartao_cnpj', 'ata_estatuto')),
  nome_arquivo  text check (nome_arquivo is null or length(nome_arquivo) <= 200),
  tamanho       bigint check (tamanho is null or tamanho between 1 and 26214400),
  apagar_em     timestamptz,
  apagado_em    timestamptz,
  arquivado_em  timestamptz,
  criado_por    uuid default auth.uid(),
  criado_em     timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  -- o documento da pessoa vai para `correcoes`; o da igreja (cartão e ata), para `igrejas`
  constraint pedidos_correcao_anexos_balde check ((balde = 'igrejas') = (documento in ('cartao_cnpj', 'ata_estatuto'))),
  constraint pedidos_correcao_anexos_papel check ((papel = 'ata') = (documento = 'ata_estatuto')),
  constraint pedidos_correcao_anexos_apagado check (apagado_em is null or apagar_em is not null)
);
comment on table public.pedidos_correcao_anexos is
  'O documento anexo ao pedido de correção (rodada 35, 25/11/2026). O arquivo do ministro é apagado 30 dias depois da '
  'resposta (LGPD); a linha fica como registro de com que documento o dado foi conferido. Nada se apaga daqui.';
comment on column public.pedidos_correcao_anexos.papel is 'prova = o documento que o dado exige; ata = a ata que mudou o estatuto (só no nome da igreja).';
comment on column public.pedidos_correcao_anexos.documento is 'Que documento é, escolhido por quem pediu na lista do dado (rodada 35, pergunta 1).';
comment on column public.pedidos_correcao_anexos.nome_arquivo is 'O nome do arquivo no aparelho de quem mandou (só para ler; o caminho é sorteado).';
comment on column public.pedidos_correcao_anexos.apagar_em is
  'O documento do ministro: a resposta + 30 dias. A partir daí ninguém abre (regra do balde) e a rotina apaga o arquivo.';
comment on column public.pedidos_correcao_anexos.apagado_em is 'Quando a rotina apagou o arquivo do Storage (a linha fica).';

create unique index pedidos_correcao_anexos_caminho on public.pedidos_correcao_anexos (balde, caminho);
create unique index pedidos_correcao_anexos_um_por_papel on public.pedidos_correcao_anexos (pedido_id, papel) where arquivado_em is null;
create index pedidos_correcao_anexos_para_apagar on public.pedidos_correcao_anexos (apagar_em)
  where balde = 'correcoes' and apagado_em is null;
select interno.aplicar_padroes('public.pedidos_correcao_anexos');

alter table public.pedidos_correcao_anexos enable row level security;
-- quem lê o pedido lê o anexo (o documento e o nome do arquivo; abrir o arquivo é a regra do balde)
create policy "anexos da correção: quem lê o pedido"
  on public.pedidos_correcao_anexos for select to authenticated
  using (exists (select 1 from public.pedidos_correcao p where p.id = pedido_id));
grant select on public.pedidos_correcao_anexos to authenticated;

-- ---------------------------------------------------------------------
-- 3. O que cada dado pede
-- ---------------------------------------------------------------------
create function interno.documentos_do_campo(p_campo text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_campo
    when 'nome' then array['rg', 'cnh', 'certidao_casamento']
    when 'cpf' then array['rg', 'cnh', 'cpf_receita']
    when 'nome_mae' then array['rg', 'certidao_nascimento']
    when 'nome_pai' then array['rg', 'certidao_nascimento']
    when 'titulo' then array['certificado_consagracao', 'ata_consagracao']
    when 'igreja_nome' then array['cartao_cnpj']
    when 'igreja_cnpj' then array['cartao_cnpj']
    else array[]::text[]
  end;
$$;

-- ---------------------------------------------------------------------
-- 4. As regras do balde `correcoes`
-- ---------------------------------------------------------------------
-- Envia: o associado ativo, na própria pasta, até 10 arquivos por dia (o arquivo solto é apagado pela rotina).
create function interno.posso_enviar_prova()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select interno.associado_ativo((select interno.minha_pessoa_id()))
     and (select count(*) from storage.objects o
          where o.bucket_id = 'correcoes'
            and split_part(o.name, '/', 1) = (select interno.minha_pessoa_id())::text
            and o.created_at > now() - interval '1 day') < 10;
$$;

-- Abre: a secretaria e a presidência, o documento ligado a um pedido, até o dia de apagar
create function interno.provas_abertas()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select a.caminho
  from public.pedidos_correcao_anexos a
  where (select interno.tenho_perfil('secretaria', 'presidencia'))
    and a.balde = 'correcoes' and a.apagado_em is null and a.arquivado_em is null
    and (a.apagar_em is null or a.apagar_em > now());
$$;

-- Os meus arquivos que já foram ao pedido (o envio do aplicativo lê o que acabou de gravar; depois, só a secretaria)
create function interno.minhas_provas_ligadas()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select a.caminho
  from public.pedidos_correcao_anexos a
  where a.balde = 'correcoes' and split_part(a.caminho, '/', 1) = (select interno.minha_pessoa_id())::text;
$$;

create policy "correções: cada um envia para a própria pasta"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'correcoes'
    and name ~ '^[0-9a-f-]{36}/[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$'
    and split_part(name, '/', 1) = (select interno.minha_pessoa_id())::text
    and (select interno.posso_enviar_prova())
  );
create policy "correções: a secretaria abre até o dia de apagar"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'correcoes'
    and (
      name in (select interno.provas_abertas())
      or (split_part(name, '/', 1) = (select interno.minha_pessoa_id())::text
          and name not in (select interno.minhas_provas_ligadas()))
    )
  );
-- Ninguém troca nem apaga o arquivo pelo aplicativo (sem regra de update e delete): só a rotina, com a chave do servidor.

-- ---------------------------------------------------------------------
-- 5. Ligar o anexo ao pedido (as duas funções de pedir chamam)
-- ---------------------------------------------------------------------
-- p_anexos: [{papel, documento, caminho, nome, tamanho}]; p_pasta: a pasta de quem pede (a pessoa, ou a igreja)
create function interno.ligar_anexos(p_pedido uuid, p_campo text, p_balde text, p_pasta text, p_anexos jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_documentos text[] := interno.documentos_do_campo(p_campo);
  v_anexo      jsonb;
  v_papel      text;
  v_documento  text;
  v_caminho    text;
  v_tamanho    bigint;
begin
  if p_anexos is null or jsonb_typeof(p_anexos) <> 'array'
     or exists (select 1 from jsonb_array_elements(p_anexos) x where jsonb_typeof(x) <> 'object') then
    raise exception 'O anexo veio num formato inválido. Anexe o documento de novo.' using errcode = 'P0001';
  end if;
  if cardinality(v_documentos) = 0 then
    if jsonb_array_length(p_anexos) > 0 then
      raise exception 'Este dado não pede documento: mande o pedido sem anexo.' using errcode = 'P0001';
    end if;
    return;
  end if;

  if (select count(*) from jsonb_array_elements(p_anexos) x where coalesce(x ->> 'papel', 'prova') = 'prova') = 0 then
    raise exception 'Este dado exige prova: anexe o documento.' using errcode = 'P0001';
  end if;
  if (select count(*) from jsonb_array_elements(p_anexos) x where coalesce(x ->> 'papel', 'prova') = 'prova') > 1
     or (select count(*) from jsonb_array_elements(p_anexos) x where x ->> 'papel' = 'ata') > 1
     or exists (select 1 from jsonb_array_elements(p_anexos) x where coalesce(x ->> 'papel', 'prova') not in ('prova', 'ata')) then
    raise exception 'Mande um documento só (no nome da igreja, o cartão e, se houver, a ata).' using errcode = 'P0001';
  end if;
  if p_campo <> 'igreja_nome' and exists (select 1 from jsonb_array_elements(p_anexos) x where x ->> 'papel' = 'ata') then
    raise exception 'A ata que mudou o estatuto só vai no pedido do nome da igreja.' using errcode = 'P0001';
  end if;

  for v_anexo in select * from jsonb_array_elements(p_anexos) loop
    v_papel := coalesce(v_anexo ->> 'papel', 'prova');
    v_documento := v_anexo ->> 'documento';
    v_caminho := v_anexo ->> 'caminho';
    if (v_papel = 'prova' and (v_documento is null or not v_documento = any (v_documentos)))
       or (v_papel = 'ata' and v_documento is distinct from 'ata_estatuto') then
      raise exception 'Este documento não serve para este dado. Escolha um da lista.' using errcode = 'P0001';
    end if;
    -- o arquivo de outra pessoa, o que não existe e o caminho torto recebem o mesmo erro
    if v_caminho is null
       or v_caminho !~ ('^' || p_pasta || '/[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$')
       or not exists (select 1 from storage.objects o where o.bucket_id = p_balde and o.name = v_caminho) then
      raise exception 'O arquivo do documento não foi encontrado. Anexe de novo.' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.pedidos_correcao_anexos a where a.balde = p_balde and a.caminho = v_caminho)
       or (p_balde = 'igrejas' and (
             exists (select 1 from public.igreja_documentos d where d.arquivo_caminho = v_caminho)
             or exists (select 1 from public.igreja_documento_partes x where x.arquivo_caminho = v_caminho))) then
      raise exception 'Este arquivo já foi usado em outro pedido. Anexe de novo.' using errcode = 'P0001';
    end if;
    begin
      v_tamanho := nullif(v_anexo ->> 'tamanho', '')::bigint;
    exception when others then
      v_tamanho := null;
    end;
    if v_tamanho is not null and (v_tamanho < 1 or v_tamanho > 26214400) then
      v_tamanho := null;
    end if;
    insert into public.pedidos_correcao_anexos (pedido_id, papel, balde, caminho, documento, nome_arquivo, tamanho)
    values (p_pedido, v_papel, p_balde, v_caminho, v_documento,
            left(nullif(trim(regexp_replace(coalesce(v_anexo ->> 'nome', ''), '[[:cntrl:]]', '', 'g')), ''), 200), v_tamanho);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Pedir, com o anexo
-- ---------------------------------------------------------------------
-- O pedido do dado da pessoa: a função de hoje (quem pode, a lista fechada, o valor) e, na mesma transação, o anexo.
create function interno.pedir_correcao_dado(p_pessoa_id uuid, p_campo text, p_valor text, p_referencia uuid, p_anexo jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_id uuid;
begin
  v_id := interno.pedir_correcao_dado(p_pessoa_id, p_campo, p_valor, p_referencia);

  -- quem preside pede pelo ministro só o nome, o telefone e o e-mail (rodada 36: o resto ele muda direto)
  if p_pessoa_id <> v_eu and p_campo in ('titulo', 'funcao', 'igreja') then
    raise exception 'O título, a função e a igreja do ministro, quem preside muda direto em Minha igreja › Ministros.'
      using errcode = '42501';
  end if;
  -- o CPF: os dígitos precisam bater (a conferência da secretaria mostra "Os dígitos do CPF novo conferem")
  if p_campo = 'cpf' and not interno.cpf_valido((select p.valor_pedido from public.pedidos_correcao p where p.id = v_id)) then
    raise exception 'Confira o CPF: os dois últimos números (os dígitos) não batem.' using errcode = 'P0001';
  end if;
  if p_anexo is not null and jsonb_typeof(p_anexo) not in ('object', 'null') then
    raise exception 'O anexo veio num formato inválido. Anexe o documento de novo.' using errcode = 'P0001';
  end if;
  perform interno.ligar_anexos(
    v_id, p_campo, 'correcoes', v_eu::text,
    case when p_anexo is null or jsonb_typeof(p_anexo) = 'null' then '[]'::jsonb else jsonb_build_array(p_anexo) end
  );
  return v_id;
end;
$$;

-- O pedido do nome ou do CNPJ da igreja (quem preside): com o cartão CNPJ e, no nome, a ata (opcional)
create function interno.pedir_correcao_da_igreja(p_igreja_id uuid, p_campo text, p_valor text, p_anexos jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  v_id := interno.pedir_correcao_da_igreja(p_igreja_id, p_campo, p_valor);
  perform interno.ligar_anexos(v_id, p_campo, 'igrejas', p_igreja_id::text, p_anexos);
  return v_id;
end;
$$;

create function public.pedir_correcao_dado(p_pessoa_id uuid, p_campo text, p_valor text, p_referencia uuid, p_anexo jsonb)
returns uuid language sql security invoker set search_path = '' as $$
  select interno.pedir_correcao_dado(p_pessoa_id, p_campo, p_valor, p_referencia, p_anexo);
$$;
create function public.pedir_correcao_da_igreja(p_igreja_id uuid, p_campo text, p_valor text, p_anexos jsonb)
returns uuid language sql security invoker set search_path = '' as $$
  select interno.pedir_correcao_da_igreja(p_igreja_id, p_campo, p_valor, p_anexos);
$$;

-- ---------------------------------------------------------------------
-- 7. Responder: exige o anexo, marca o dia de apagar e põe o cartão da igreja em Documentos
-- ---------------------------------------------------------------------
-- O cartão CNPJ (e a ata) do pedido da igreja aceito vão para Documentos, já conferidos por quem aceitou. A natureza
-- do cartão é a que a igreja já tem (a correção é do número ou do nome; a natureza se muda pelo documento, em Documentos).
create function interno.guardar_documentos_da_correcao(p_pedido public.pedidos_correcao, p_quem uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_anexo public.pedidos_correcao_anexos;
  v_doc   uuid;
begin
  for v_anexo in
    select * from public.pedidos_correcao_anexos a
    where a.pedido_id = p_pedido.id and a.balde = 'igrejas' and a.arquivado_em is null
    order by a.papel desc
  loop
    insert into public.igreja_documentos (igreja_id, tipo, descricao, arquivo_caminho, enviado_por, natureza, situacao,
                                          conferido_por, conferido_em)
    values (
      p_pedido.igreja_id,
      (case when v_anexo.papel = 'prova' then 'cartao_cnpj' else 'outro' end)::public.tipo_documento_igreja,
      case when v_anexo.papel = 'ata' then 'A ata que mudou o estatuto (o nome da igreja), do pedido de correção.'
           when p_pedido.campo = 'igreja_cnpj' then 'Veio com o pedido de correção do CNPJ da igreja.'
           else 'Veio com o pedido de correção do nome da igreja.' end,
      v_anexo.caminho,
      p_pedido.pedido_por,
      case when v_anexo.papel = 'prova' then (select g.natureza_juridica from public.igrejas g where g.id = p_pedido.igreja_id) end,
      'conferido',
      p_quem,
      now()
    )
    returning id into v_doc;
    insert into public.igreja_documento_partes (documento_id, ordem, arquivo_caminho, nome_arquivo, tamanho)
    values (v_doc, 1, v_anexo.caminho, v_anexo.nome_arquivo, v_anexo.tamanho);
  end loop;
end;
$$;

-- A mesma de 23/11 (D-10), com três acréscimos: aceitar o dado que exige prova pede o anexo (o pedido antigo, sem ele,
-- se recusa); a resposta marca o dia de apagar o documento do ministro; e o aceito da igreja guarda o cartão.
create or replace function interno.responder_correcao(p_id uuid, p_atendido boolean, p_resposta text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pedido public.pedidos_correcao;
  v_eu     uuid := (select interno.minha_pessoa_id());
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência respondem os pedidos de correção.' using errcode = '42501';
  end if;
  select * into v_pedido from public.pedidos_correcao where id = p_id and arquivado_em is null for update;
  if not found then
    raise exception 'Pedido não encontrado.' using errcode = 'P0001';
  end if;
  if v_pedido.situacao <> 'pendente' then
    raise exception 'Este pedido já foi respondido.' using errcode = 'P0001';
  end if;
  if p_atendido is null then
    raise exception 'Diga se o pedido foi atendido.' using errcode = 'P0001';
  end if;
  if not p_atendido and coalesce(trim(p_resposta), '') = '' then
    raise exception 'Para recusar, diga o motivo.' using errcode = 'P0001';
  end if;
  if p_atendido and v_pedido.campo is not null then
    if v_pedido.pessoa_id = v_eu then
      raise exception 'Ninguém aceita a correção do próprio cadastro: outra pessoa da secretaria ou da presidência precisa fazer isso.'
        using errcode = '42501';
    end if;
    -- o pedido da igreja: quem pediu (quem preside) não aceita o próprio pedido
    if v_pedido.pessoa_id is null and v_pedido.pedido_por = v_eu then
      raise exception 'Ninguém aceita o próprio pedido: outra pessoa da secretaria ou da presidência precisa fazer isso.'
        using errcode = '42501';
    end if;
    -- rodada 35: o dado que exige prova só se aceita com o documento (o pedido antigo, sem ele, se recusa)
    if cardinality(interno.documentos_do_campo(v_pedido.campo)) > 0
       and not exists (select 1 from public.pedidos_correcao_anexos a
                       where a.pedido_id = p_id and a.papel = 'prova' and a.arquivado_em is null) then
      raise exception 'Este pedido não tem o documento que o dado exige. Recuse e peça de novo, com o documento anexo.'
        using errcode = 'P0001';
    end if;
    perform interno.aplicar_correcao(v_pedido);
  end if;
  update public.pedidos_correcao
  set situacao = case when p_atendido then 'atendido' else 'recusado' end,
      resposta = nullif(trim(p_resposta), ''),
      respondido_por = v_eu, respondido_em = now()
  where id = p_id;

  -- rodada 35 (LGPD): o documento do ministro é apagado 30 dias depois da resposta, aceita ou recusada
  update public.pedidos_correcao_anexos
  set apagar_em = now() + interval '30 days'
  where pedido_id = p_id and balde = 'correcoes' and apagado_em is null and arquivado_em is null;
  -- o cartão CNPJ (e a ata) do pedido da igreja aceito vão para Documentos
  if p_atendido and v_pedido.campo in ('igreja_cnpj', 'igreja_nome') then
    perform interno.guardar_documentos_da_correcao(v_pedido, v_eu);
  end if;

  -- D-10: a resposta vai para o sino de quem pediu
  if v_pedido.pessoa_id is null then
    -- o pedido da igreja: o nome e o CNPJ da igreja são públicos e vão no aviso
    perform interno.notificar(
      array[v_pedido.pedido_por],
      'recado',
      case when p_atendido then 'Pedido de correção atendido' else 'Pedido de correção recusado' end,
      interno.nome_do_campo(v_pedido.campo) || ': ' || coalesce(v_pedido.valor_pedido, '')
        || case when p_atendido then '. A correção já está no cadastro da igreja.'
                else '. Motivo: ' || trim(p_resposta) end,
      '/minha-igreja',
      'correcao:' || p_id
    );
  else
    -- o pedido da pessoa: SEM o dado pedido no aviso (o aviso pode aparecer na tela do celular, e o dado pode ser o
    -- CPF ou a filiação). Quem pediu pode ser o próprio ministro (Meu perfil › Correções) ou quem preside a igreja dele.
    perform interno.notificar(
      array[v_pedido.pedido_por],
      'recado',
      case when p_atendido then 'Pedido de correção atendido' else 'Pedido de correção recusado' end,
      coalesce(interno.nome_do_campo(v_pedido.campo), 'A correção no cadastro')
        || case when v_pedido.pedido_por = v_pedido.pessoa_id then ''
                else ' de ' || (select p.nome from public.pessoas p where p.id = v_pedido.pessoa_id) end
        || ': '
        || case when not p_atendido then 'o pedido foi recusado. Motivo: ' || trim(p_resposta)
                when v_pedido.campo is null then 'a secretaria atendeu o pedido.'
                when v_pedido.pedido_por = v_pedido.pessoa_id then 'a correção já está no seu cadastro.'
                else 'a correção já está no cadastro.' end,
      case when v_pedido.pedido_por = v_pedido.pessoa_id then '/meu-perfil/correcoes' else '/minha-igreja/ministros' end,
      'correcao:' || p_id
    );
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. A conferência: o que o sistema já conferiu (a tela de conferir da secretaria)
-- ---------------------------------------------------------------------
create function interno.conferencia_da_correcao(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_pedido public.pedidos_correcao;
begin
  -- quem não é da secretaria recebe o mesmo erro para o pedido que existe e o que não existe
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência conferem os pedidos de correção.' using errcode = '42501';
  end if;
  select * into v_pedido from public.pedidos_correcao where id = p_id and arquivado_em is null;
  if not found then
    raise exception 'Pedido não encontrado.' using errcode = 'P0001';
  end if;
  return jsonb_build_object(
    'exige_prova', cardinality(interno.documentos_do_campo(v_pedido.campo)) > 0,
    'anexo', exists (select 1 from public.pedidos_correcao_anexos a
                     where a.pedido_id = p_id and a.papel = 'prova' and a.arquivado_em is null),
    'digitos_ok', case v_pedido.campo
                    when 'cpf' then interno.cpf_valido(v_pedido.valor_pedido)
                    when 'igreja_cnpj' then interno.cnpj_valido(v_pedido.valor_pedido) end,
    'unico', case v_pedido.campo
               when 'cpf' then not exists (select 1 from public.pessoas x
                                           where x.cpf = v_pedido.valor_pedido and x.id <> v_pedido.pessoa_id and x.arquivado_em is null)
               when 'igreja_cnpj' then not exists (select 1 from public.igrejas g
                                                   where g.cnpj = v_pedido.valor_pedido and g.id <> v_pedido.igreja_id and g.arquivado_em is null) end
  );
end;
$$;

create function public.conferencia_da_correcao(p_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select interno.conferencia_da_correcao(p_id);
$$;

-- ---------------------------------------------------------------------
-- 9. A rotina de apagar (Edge Function apagar-anexos, com a chave do servidor)
-- ---------------------------------------------------------------------
-- O que apagar do balde `correcoes`: o documento cujo dia chegou (prazo) e o arquivo mandado e nunca ligado a um pedido,
-- há mais de um dia (solto: o pedido que não saiu, o anexo trocado). Depois de uma restauração do banco, a lista volta a
-- trazer o que já foi apagado; a rotina apaga de novo (o Storage responde sem erro) e marca de novo.
create function interno.anexos_para_apagar(p_limite integer)
returns table (caminho text, motivo text)
language sql
stable
security definer
set search_path = ''
as $$
  (select a.caminho, 'prazo'::text
   from public.pedidos_correcao_anexos a
   where a.balde = 'correcoes' and a.apagado_em is null and a.apagar_em <= now()
   order by a.apagar_em
   limit greatest(least(coalesce(p_limite, 100), 1000), 1))
  union all
  (select o.name, 'solto'::text
   from storage.objects o
   where o.bucket_id = 'correcoes' and o.created_at < now() - interval '1 day'
     and not exists (select 1 from public.pedidos_correcao_anexos a where a.balde = 'correcoes' and a.caminho = o.name)
   order by o.created_at
   limit greatest(least(coalesce(p_limite, 100), 1000), 1));
$$;

-- Marca o que a rotina apagou do Storage (só o que já passou do dia). Devolve quantos marcou.
create function interno.anexos_apagados(p_caminhos text[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_marcados integer;
begin
  if cardinality(p_caminhos) > 1000 then
    raise exception 'No máximo 1000 arquivos por vez.' using errcode = 'P0001';
  end if;
  update public.pedidos_correcao_anexos
  set apagado_em = now()
  where balde = 'correcoes' and caminho = any (p_caminhos) and apagado_em is null and apagar_em <= now();
  get diagnostics v_marcados = row_count;
  return v_marcados;
end;
$$;

create function public.anexos_para_apagar(p_limite integer)
returns table (caminho text, motivo text) language sql stable security invoker set search_path = '' as $$
  select * from interno.anexos_para_apagar(p_limite);
$$;
create function public.anexos_apagados(p_caminhos text[])
returns integer language sql security invoker set search_path = '' as $$
  select interno.anexos_apagados(p_caminhos);
$$;

-- ---------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------
revoke all on function interno.documentos_do_campo(text) from public;
revoke all on function interno.posso_enviar_prova() from public;
revoke all on function interno.provas_abertas() from public;
revoke all on function interno.minhas_provas_ligadas() from public;
revoke all on function interno.ligar_anexos(uuid, text, text, text, jsonb) from public;
revoke all on function interno.pedir_correcao_dado(uuid, text, text, uuid, jsonb) from public;
revoke all on function interno.pedir_correcao_da_igreja(uuid, text, text, jsonb) from public;
revoke all on function interno.guardar_documentos_da_correcao(public.pedidos_correcao, uuid) from public;
revoke all on function interno.conferencia_da_correcao(uuid) from public;
revoke all on function interno.anexos_para_apagar(integer) from public;
revoke all on function interno.anexos_apagados(text[]) from public;
-- as regras do balde rodam como quem está logado
grant execute on function interno.posso_enviar_prova() to authenticated;
grant execute on function interno.provas_abertas() to authenticated;
grant execute on function interno.minhas_provas_ligadas() to authenticated;
grant execute on function interno.pedir_correcao_dado(uuid, text, text, uuid, jsonb) to authenticated;
grant execute on function interno.pedir_correcao_da_igreja(uuid, text, text, jsonb) to authenticated;
grant execute on function interno.conferencia_da_correcao(uuid) to authenticated;
grant execute on function interno.anexos_para_apagar(integer) to service_role;
grant execute on function interno.anexos_apagados(text[]) to service_role;

revoke all on function public.pedir_correcao_dado(uuid, text, text, uuid, jsonb) from public, anon;
revoke all on function public.pedir_correcao_da_igreja(uuid, text, text, jsonb) from public, anon;
revoke all on function public.conferencia_da_correcao(uuid) from public, anon;
revoke all on function public.anexos_para_apagar(integer) from public, anon, authenticated;
revoke all on function public.anexos_apagados(text[]) from public, anon, authenticated;
grant execute on function public.pedir_correcao_dado(uuid, text, text, uuid, jsonb) to authenticated;
grant execute on function public.pedir_correcao_da_igreja(uuid, text, text, jsonb) to authenticated;
grant execute on function public.conferencia_da_correcao(uuid) to authenticated;
grant execute on function public.anexos_para_apagar(integer) to service_role;
grant execute on function public.anexos_apagados(text[]) to service_role;

-- as versões sem o anexo saem da API (ficam só para o banco)
revoke execute on function public.pedir_correcao_dado(uuid, text, text, uuid) from authenticated;
revoke execute on function interno.pedir_correcao_dado(uuid, text, text, uuid) from authenticated;
revoke execute on function public.pedir_correcao_da_igreja(uuid, text, text) from authenticated;
revoke execute on function interno.pedir_correcao_da_igreja(uuid, text, text) from authenticated;
