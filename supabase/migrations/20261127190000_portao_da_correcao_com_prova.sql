-- O portão da entrega 5.5.19 (a correção com o documento e a igreja muda os ministros), 27/11/2026, antes do lançamento
-- de 03/12/2026. As migrações 20261126160000 e 20261126170000 já estão no comep-teste: o que muda vem aqui.
--
-- 1. I-1: aceitar a correção do título com o título suspenso pela igreja é recusado. Aceitar criava a linha nova do
--    título sem a suspensão: ela sumia sem a igreja saber, e "Mudanças das igrejas" continuava mostrando a suspensão.
--    É a mesma regra que a igreja já segue ("devolva o título antes de mudar"). O próprio ministro também não pede a
--    correção do título enquanto durar a suspensão, e a conferência da secretaria mostra se o título está suspenso.
-- 2. O nome do arquivo com ".." não entra no balde `correcoes` (a rotina de apagar recusa esse caminho para sempre, e o
--    arquivo nunca sairia), nem no registro do anexo.
-- 3. LGPD, minimização: o nome que o arquivo do documento pessoal tinha no aparelho (pode trazer o nome ou o CPF) não é
--    guardado: fica o nome do documento com a extensão ("cnh.jpg"). O nome original não chega à tabela nem à
--    auditoria. O cartão CNPJ e a ata da igreja continuam com o nome do arquivo (vão para Documentos da igreja, como os
--    outros documentos dela).
-- 4. A rotina de apagar marca `apagado_em` só no que o Storage confirmou (o arquivo não está mais em storage.objects), e
--    quem cuida fica sabendo quando ela falha (o administrador técnico e a secretaria, só com os números).
-- 5. I-3: o painel "No sino" da Minha igreja › Dados (rodada 33) lê os avisos de resposta das correções da igreja.
-- 6. O e-mail pedido por quem preside: com um pedido esperando, o palpite certo e o errado recebem a mesma resposta
--    (no item 1, junto da `pedir_correcao_dado` de 5 argumentos).

-- ---------------------------------------------------------------------
-- 1. O título suspenso não muda pela correção (o resto igual a 20261123150000)
-- ---------------------------------------------------------------------
create or replace function interno.aplicar_correcao(p_pedido public.pedidos_correcao)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_funcao text;
begin
  case p_pedido.campo
    when 'nome' then
      update public.pessoas set nome = p_pedido.valor_pedido where id = p_pedido.pessoa_id;
    when 'telefone' then
      update public.pessoas set telefone = p_pedido.valor_pedido where id = p_pedido.pessoa_id;
    when 'email' then
      if exists (select 1 from public.pessoas where id = p_pedido.pessoa_id and usuario_id is not null) then
        raise exception 'O ministro já entra no sistema: o e-mail é o do login. Recuse o pedido com esse motivo.' using errcode = 'P0001';
      end if;
      update public.pessoas set email = p_pedido.valor_pedido where id = p_pedido.pessoa_id;
    when 'cpf', 'nome_mae', 'nome_pai' then
      if interno.gravar_identidade(p_pedido.pessoa_id, jsonb_build_object(p_pedido.campo, p_pedido.valor_pedido)) = 'cpf_repetido' then
        raise exception 'Este CPF já está no cadastro de outra pessoa. Recuse o pedido com esse motivo.' using errcode = 'P0001';
      end if;
    when 'titulo' then
      -- a linha nova do título viria sem a suspensão, e ela sumiria sem a igreja saber
      if interno.titulo_suspenso(p_pedido.pessoa_id) then
        raise exception 'O título dele está suspenso pela igreja: o título não muda enquanto durar a suspensão. Recuse o pedido com esse motivo.'
          using errcode = 'P0001';
      end if;
      insert into public.titulos_pessoa (pessoa_id, titulo_id) values (p_pedido.pessoa_id, p_pedido.titulo_pedido_id);
    when 'funcao' then
      update public.vinculos_igreja set funcao = p_pedido.valor_pedido
      where pessoa_id = p_pedido.pessoa_id and fim is null and arquivado_em is null;
      if not found then
        raise exception 'O ministro está sem igreja no cadastro: corrija a igreja antes.' using errcode = 'P0001';
      end if;
    when 'igreja' then
      select v.funcao into v_funcao from public.vinculos_igreja v
      where v.pessoa_id = p_pedido.pessoa_id and v.fim is null and v.arquivado_em is null
      limit 1;
      -- cadastro errado: a igreja certa entra hoje e a anterior fica no histórico (como na troca de igreja)
      perform public.mudar_igreja(p_pedido.pessoa_id, p_pedido.igreja_pedida_id, v_funcao, current_date, false);
    when 'igreja_nome' then
      update public.igrejas set nome = p_pedido.valor_pedido where id = p_pedido.igreja_id and arquivado_em is null;
      if not found then
        raise exception 'A igreja não está mais no cadastro. Recuse o pedido com esse motivo.' using errcode = 'P0001';
      end if;
    when 'igreja_cnpj' then
      -- outra igreja pode ter passado a usar o CNPJ depois do pedido
      if exists (
        select 1 from public.igrejas g
        where g.cnpj = p_pedido.valor_pedido and g.id <> p_pedido.igreja_id and g.arquivado_em is null
      ) then
        raise exception 'Este CNPJ já está no cadastro de outra igreja. Recuse o pedido com esse motivo.' using errcode = 'P0001';
      end if;
      update public.igrejas set cnpj = p_pedido.valor_pedido where id = p_pedido.igreja_id and arquivado_em is null;
      if not found then
        raise exception 'A igreja não está mais no cadastro. Recuse o pedido com esse motivo.' using errcode = 'P0001';
      end if;
    else
      raise exception 'Dado desconhecido.' using errcode = 'P0001';
  end case;
end;
$$;

-- O próprio ministro não pede a correção do título enquanto durar a suspensão (o resto igual a 20261126160000)
create or replace function interno.pedir_correcao_dado(p_pessoa_id uuid, p_campo text, p_valor text, p_referencia uuid, p_anexo jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu uuid := (select interno.minha_pessoa_id());
  v_id uuid;
begin
  -- O e-mail pedido por quem preside (o ministro ainda sem login): com um pedido esperando, o "já há pedido" vem antes
  -- de comparar com o cadastro. Senão o palpite certo ouvia "O dado já está assim no cadastro" e o errado, "Já há um
  -- pedido": quem preside descobria o e-mail de hoje (portão de 27/11/2026, menor 1). Só para quem preside a igreja do
  -- ministro: os outros continuam recebendo a recusa da de 4 argumentos, igual para o pedido que existe e o que não existe.
  if p_campo = 'email' and v_eu is not null and p_pessoa_id is distinct from v_eu
     and exists (select 1 from public.vinculos_igreja v
                 where v.pessoa_id = p_pessoa_id and v.fim is null and v.arquivado_em is null
                   and v.igreja_id in (select interno.igrejas_que_presido()))
     and exists (select 1 from public.pedidos_correcao c
                 where c.pessoa_id = p_pessoa_id and c.campo = 'email' and c.situacao = 'pendente' and c.arquivado_em is null) then
    raise exception 'Já há um pedido de correção deste dado esperando a secretaria.' using errcode = 'P0001';
  end if;

  v_id := interno.pedir_correcao_dado(p_pessoa_id, p_campo, p_valor, p_referencia);

  -- quem preside pede pelo ministro só o nome, o telefone e o e-mail (rodada 36: o resto ele muda direto)
  if p_pessoa_id <> v_eu and p_campo in ('titulo', 'funcao', 'igreja') then
    raise exception 'O título, a função e a igreja do ministro, quem preside muda direto em Minha igreja › Ministros.'
      using errcode = '42501';
  end if;
  if p_campo = 'titulo' and interno.titulo_suspenso(p_pessoa_id) then
    raise exception 'O seu título está suspenso pela igreja: peça a correção do título depois que a igreja devolver o título.'
      using errcode = 'P0001';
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

-- A conferência mostra se o título está suspenso (só no pedido do título; o resto igual a 20261126160000)
create or replace function interno.conferencia_da_correcao(p_id uuid)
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
                                                   where g.cnpj = v_pedido.valor_pedido and g.id <> v_pedido.igreja_id and g.arquivado_em is null) end,
    'titulo_suspenso', case when v_pedido.campo = 'titulo' then interno.titulo_suspenso(v_pedido.pessoa_id) end
  );
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Sem ".." no nome do arquivo
-- ---------------------------------------------------------------------
drop policy "correções: cada um envia para a própria pasta" on storage.objects;
create policy "correções: cada um envia para a própria pasta"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'correcoes'
    and name ~ '^[0-9a-f-]{36}/[A-Za-z0-9_-][A-Za-z0-9._-]{0,99}$'
    and name !~ '[.][.]'
    and split_part(name, '/', 1) = (select interno.minha_pessoa_id())::text
    and (select interno.posso_enviar_prova())
  );
-- NOT VALID: vale para o que entra daqui em diante, sem travar a migração por um arquivo de teste antigo
alter table public.pedidos_correcao_anexos
  add constraint pedidos_correcao_anexos_caminho_sem_pontos check (caminho !~ '[.][.]') not valid;

-- ---------------------------------------------------------------------
-- 3. O nome do arquivo do documento pessoal: o do documento, não o do aparelho
-- ---------------------------------------------------------------------
create function interno.nome_neutro_do_anexo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.balde = 'correcoes' then
    new.nome_arquivo := replace(new.documento, '_', '-')
      || coalesce('.' || lower(substring(new.caminho from '[.]([A-Za-z0-9]{1,10})$')), '');
  end if;
  return new;
end;
$$;
create trigger nome_neutro_do_anexo
  before insert or update of nome_arquivo on public.pedidos_correcao_anexos
  for each row execute function interno.nome_neutro_do_anexo();
comment on column public.pedidos_correcao_anexos.nome_arquivo is
  'No documento pessoal (balde correcoes), o nome do documento com a extensão ("cnh.jpg"): o nome que o arquivo tinha '
  'no aparelho não é guardado (LGPD, minimização; portão de 27/11/2026). No cartão CNPJ e na ata da igreja, o nome do arquivo.';

-- ---------------------------------------------------------------------
-- 4. A rotina de apagar: marca só o que o Storage confirmou, e avisa quando falha
-- ---------------------------------------------------------------------
-- Marca o que a rotina apagou: só o que já passou do dia E não está mais no Storage. Devolve quantos marcou.
create or replace function interno.anexos_apagados(p_caminhos text[])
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
  update public.pedidos_correcao_anexos a
  set apagado_em = now()
  where a.balde = 'correcoes' and a.caminho = any (p_caminhos) and a.apagado_em is null and a.apagar_em <= now()
    and not exists (select 1 from storage.objects o where o.bucket_id = 'correcoes' and o.name = a.caminho);
  get diagnostics v_marcados = row_count;
  return v_marcados;
end;
$$;

-- A rotina falhou: avisa o administrador técnico e a secretaria, só com os números (nenhum caminho, que leva o número
-- da pessoa). Um aviso por dia.
create function interno.rotina_de_apagar_falhou(p_nao_apagados integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quantos integer := greatest(coalesce(p_nao_apagados, 0), 0);
begin
  return interno.notificar(
    (select coalesce(array_agg(distinct pa.pessoa_id), '{}')
     from public.perfis_acesso pa
     join public.pessoas p on p.id = pa.pessoa_id and p.arquivado_em is null
     where pa.arquivado_em is null and pa.perfil in ('admin_tecnico', 'secretaria')),
    'recado',
    'A rotina que apaga os documentos falhou',
    case when v_quantos = 0 then 'A rotina que apaga os documentos das correções não terminou hoje.'
         when v_quantos = 1 then 'A rotina que apaga os documentos das correções não conseguiu apagar 1 arquivo hoje.'
         else 'A rotina que apaga os documentos das correções não conseguiu apagar ' || v_quantos || ' arquivos hoje.' end
      || ' Ninguém abre o documento depois do dia de apagar, mas o arquivo continua guardado: o administrador técnico'
      || ' confere a função apagar-anexos.',
    null,
    'apagar-anexos-falhou:' || to_char(now() at time zone 'America/Belem', 'YYYY-MM-DD')
  );
end;
$$;

create function public.rotina_de_apagar_falhou(p_nao_apagados integer)
returns integer language sql security invoker set search_path = '' as $$
  select interno.rotina_de_apagar_falhou(p_nao_apagados);
$$;

-- ---------------------------------------------------------------------
-- 5. O "No sino" da Minha igreja › Dados (rodada 33; portão, I-3)
-- ---------------------------------------------------------------------
-- Os avisos de resposta das correções desta igreja que EU recebi (a chave é 'correcao:<pedido>', de
-- responder_correcao), dos últimos 30 dias, do mais novo para o mais velho. Só lê o meu sino: quem não recebeu não vê nada.
create function interno.avisos_das_correcoes_da_igreja(p_igreja_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('titulo', n.titulo, 'texto', n.texto, 'quando', n.quando, 'lida', n.lida_em is not null)
                            order by n.quando desc, n.criado_em desc), '[]'::jsonb)
  from (
    select x.* from public.notificacoes x
    where x.pessoa_id = (select interno.minha_pessoa_id())
      and x.arquivado_em is null
      and x.quando > now() - interval '30 days'
      and x.chave in (select 'correcao:' || p.id from public.pedidos_correcao p
                      where p.igreja_id = p_igreja_id and p.pessoa_id is null and p.arquivado_em is null)
    order by x.quando desc, x.criado_em desc
    limit 5
  ) n;
$$;

create function public.avisos_das_correcoes_da_igreja(p_igreja_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select interno.avisos_das_correcoes_da_igreja(p_igreja_id);
$$;

revoke all on function interno.avisos_das_correcoes_da_igreja(uuid) from public;
revoke all on function public.avisos_das_correcoes_da_igreja(uuid) from public, anon;
grant execute on function interno.avisos_das_correcoes_da_igreja(uuid) to authenticated;
grant execute on function public.avisos_das_correcoes_da_igreja(uuid) to authenticated;

revoke all on function interno.nome_neutro_do_anexo() from public;
revoke all on function interno.rotina_de_apagar_falhou(integer) from public;
revoke all on function public.rotina_de_apagar_falhou(integer) from public, anon, authenticated;
grant execute on function interno.rotina_de_apagar_falhou(integer) to service_role;
grant execute on function public.rotina_de_apagar_falhou(integer) to service_role;
