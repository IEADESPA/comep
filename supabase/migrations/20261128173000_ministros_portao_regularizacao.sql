-- =====================================================================
-- O ministro "em regularização": as correções do portão (28/11/2026)
--
-- 1. (I-1) O aviso do sino quando a secretaria liga a igreja diz só o que existe: o selo "Em regularização" (na
--    ficha, na lista de Ministros e no Meu perfil) sai. Antes dizia "A pendência da igreja saiu do seu perfil", e não
--    havia pendência no perfil. A função é a mesma de 20261127140000; muda só o texto do aviso.
-- 2. (M-1) Arquivar o associado (o cadastro feito por engano) fecha a regularização dele: a linha aberta de
--    ministros_a_ligar é arquivada (nada se apaga). Antes, ela ficava na lista sem número e travava, com o erro cru do
--    índice ministros_a_ligar_aberto (23505), um pedido novo da mesma pessoa com a igreja escrita. A visão só mostra
--    quem ainda é associado, e as sobras de antes são arquivadas aqui.
-- 3. (M-2, LGPD) A anotação interna da secretaria ("só a secretaria e a presidência veem") vai mascarada para a
--    auditoria, que o administrador técnico também lê. O recado, que o ministro vê, fica como está. Um gatilho na
--    própria auditoria, antes de gravar, para não recriar interno.registrar_auditoria, que outros ramos mudam ao
--    mesmo tempo.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. O aviso do sino ao ligar a igreja
-- ---------------------------------------------------------------------
create or replace function interno.ligar_ministro_a_igreja(p_pessoa_id uuid, p_igreja_id uuid, p_confirmar_presidente boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_eu         uuid := (select interno.minha_pessoa_id());
  v_linha      public.ministros_a_ligar;
  v_igreja     public.igrejas;
  v_presidente boolean;
  v_nome       text;
  v_quem       uuid[];
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência ligam o ministro a uma igreja.' using errcode = '42501';
  end if;
  if p_pessoa_id = v_eu then
    raise exception 'Ninguém liga o próprio cadastro: outra pessoa da secretaria ou da presidência precisa fazer isso.'
      using errcode = '42501';
  end if;

  select * into v_linha
  from public.ministros_a_ligar
  where pessoa_id = p_pessoa_id and ligado_em is null and arquivado_em is null
  for update;
  if not found then
    raise exception 'Este ministro não está esperando a ligação a uma igreja.' using errcode = 'P0001';
  end if;
  select * into v_igreja from public.igrejas where id = p_igreja_id and arquivado_em is null;
  if not found then
    raise exception 'Igreja não encontrada.' using errcode = 'P0001';
  end if;
  if v_igreja.cadastro = 'em_analise' then
    raise exception 'A igreja ainda está em análise pela secretaria: confira a igreja antes de ligar o ministro.' using errcode = 'P0001';
  end if;

  -- a marca "Eu presido esta igreja", guardada no pedido, confirmada agora pelas regras de hoje
  v_presidente := v_linha.pastor_presidente and coalesce(p_confirmar_presidente, false);
  if v_presidente then
    if v_igreja.cadastro = 'sem_registro' then
      raise exception 'Igreja sem registro não tem pastor presidente no COMEP. Ligue sem a marca de pastor presidente.'
        using errcode = 'P0001';
    end if;
    if exists (
      select 1
      from public.vinculos_igreja v
      where v.igreja_id = p_igreja_id
        and v.pastor_presidente
        and v.fim is null
        and v.arquivado_em is null
        and v.pessoa_id <> p_pessoa_id
    ) then
      raise exception 'A igreja já tem um pastor presidente no COMEP. Ligue sem a marca de pastor presidente (se a presidência da igreja mudou, acerte na ficha do ministro depois).'
        using errcode = 'P0001';
    end if;
  end if;

  -- o vínculo; o gatilho fechar_ministro_a_ligar tira a pendência e registra quem ligou
  insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao, pastor_presidente)
  values (p_pessoa_id, p_igreja_id, v_linha.funcao, v_presidente);

  -- o aviso no sino: o ministro, e quem preside a igreja
  select p.nome into v_nome from public.pessoas p where p.id = p_pessoa_id;
  perform interno.notificar(
    array[p_pessoa_id], 'pedido', 'A sua igreja foi ligada ao seu cadastro',
    'A secretaria do COMEP ligou o seu cadastro à igreja ' || v_igreja.nome || '. Você não está mais em regularização.',
    '/meu-perfil', 'igreja-ligada:' || v_linha.id, false, now());
  select coalesce(array_agg(v.pessoa_id), '{}') into v_quem
  from public.vinculos_igreja v
  where v.igreja_id = p_igreja_id and v.pastor_presidente and v.fim is null and v.arquivado_em is null
    and v.pessoa_id <> p_pessoa_id;
  if cardinality(v_quem) > 0 then
    perform interno.notificar(
      v_quem, 'pedido', 'Um ministro foi ligado à sua igreja',
      v_nome || ' foi ligado à igreja ' || v_igreja.nome || ' pela secretaria do COMEP.',
      '/minha-igreja', 'igreja-ligada:' || v_linha.id || ':presidente', false, now());
  end if;
end;
$$;


-- ---------------------------------------------------------------------
-- 2. Arquivar o associado fecha a regularização
-- ---------------------------------------------------------------------
create function interno.arquivar_ministro_a_ligar()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.ministros_a_ligar
  set arquivado_em = now()
  where pessoa_id = new.pessoa_id and ligado_em is null and arquivado_em is null;
  return null;
end;
$$;
comment on function interno.arquivar_ministro_a_ligar() is
  'Quando o associado é arquivado, a regularização dele (ministros_a_ligar aberta) é arquivada junto (28/11/2026, M-1 do portão).';
revoke all on function interno.arquivar_ministro_a_ligar() from public;

create trigger arquivar_ministro_a_ligar
  after update of arquivado_em on public.associados
  for each row
  when (old.arquivado_em is null and new.arquivado_em is not null)
  execute function interno.arquivar_ministro_a_ligar();

-- a visão: só quem ainda é associado (as mesmas colunas, na mesma ordem)
create or replace view public.vw_ministros_a_ligar
with (security_invoker = true)
as
select l.pessoa_id, p.nome, a.numero_registro, l.igreja_informada, l.pastor_presidente, l.funcao,
       l.criado_em as desde, interno.prazo_ligar_igreja() as prazo, current_date > interno.prazo_ligar_igreja() as prazo_vencido
from public.ministros_a_ligar l
join public.pessoas p on p.id = l.pessoa_id
join public.associados a on a.pessoa_id = l.pessoa_id and a.arquivado_em is null
where l.ligado_em is null and l.arquivado_em is null;

-- as sobras de antes: a regularização aberta de quem já não é associado
update public.ministros_a_ligar l
set arquivado_em = now()
where l.ligado_em is null and l.arquivado_em is null
  and not exists (select 1 from public.associados a where a.pessoa_id = l.pessoa_id and a.arquivado_em is null);


-- ---------------------------------------------------------------------
-- 3. A anotação interna vai mascarada para a auditoria
-- ---------------------------------------------------------------------
create function interno.mascarar_anotacao_na_auditoria()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.dados_depois ->> 'tipo' = 'anotacao' and new.dados_depois ? 'texto' then
    new.dados_depois := jsonb_set(new.dados_depois, '{texto}', to_jsonb('(protegido)'::text));
  end if;
  if new.dados_antes ->> 'tipo' = 'anotacao' and new.dados_antes ? 'texto' then
    new.dados_antes := jsonb_set(new.dados_antes, '{texto}', to_jsonb('(protegido)'::text));
  end if;
  return new;
end;
$$;
comment on function interno.mascarar_anotacao_na_auditoria() is
  'A anotação interna da secretaria (notas_da_secretaria, tipo anotacao) vai para a auditoria sem o texto (28/11/2026, M-2 do portão).';
revoke all on function interno.mascarar_anotacao_na_auditoria() from public;

create trigger mascarar_anotacao_na_auditoria
  before insert on public.auditoria
  for each row
  when (new.tabela = 'notas_da_secretaria')
  execute function interno.mascarar_anotacao_na_auditoria();
