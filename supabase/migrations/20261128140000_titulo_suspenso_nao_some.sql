-- O título suspenso pela igreja não some pela ficha do ministro (I-A do portão da integração, 28/11/2026, antes do
-- lançamento de 02/12/2026).
--
-- A igreja suspende o título de um ministro (20261126170000): o título continua o mesmo, com `suspenso_em`, e
-- `interno.titulo_suspenso` olha a linha mais nova de `titulos_pessoa`. Na ficha do ministro, a secretaria ou a
-- presidência do COMEP registrava um título novo (o INSERT direto, pela política "secretaria e presidência
-- registram"), e a linha nova entrava sem a suspensão: ela sumia sem motivo e sem a igreja saber (a credencial, a
-- devolução e o mandato passavam a ver o título sem suspensão). Arquivar a linha suspensa tinha o mesmo efeito.
--
-- 1. A trava fica na tabela, para todo caminho: enquanto durar a suspensão, o título novo não entra e a linha suspensa
--    não se arquiva. É a mesma regra que a igreja já segue ("devolva o título antes de mudar") e que a 20261127190000
--    pôs na correção pedida pelo ministro. A suspensão só acaba pelo caminho próprio, que já existe: a igreja devolve
--    o título, ou a secretaria do COMEP desfaz a suspensão em Ministros › Mudanças das igrejas, com o motivo
--    (PROJETO.md, "A igreja muda direto os dados dos ministros dela").
-- 2. A ficha do ministro mostra a suspensão (quando, quem suspendeu e o motivo, que só o COMEP lê): a função
--    `suspensao_do_titulo`, só para a secretaria e a presidência do COMEP.

-- ---------------------------------------------------------------------
-- 1. A trava na tabela
-- ---------------------------------------------------------------------
create function interno.titulo_suspenso_nao_muda()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_suspenso boolean;
begin
  if tg_op = 'INSERT' then
    -- a linha mais nova, travada: se a igreja está suspendendo agora, espera e vê a suspensão gravada
    select tp.suspenso_em is not null into v_suspenso
    from public.titulos_pessoa tp
    where tp.pessoa_id = new.pessoa_id and tp.arquivado_em is null
    order by tp.criado_em desc
    limit 1
    for update;
  else
    v_suspenso := old.suspenso_em is not null and old.arquivado_em is null and new.arquivado_em is not null;
  end if;
  if coalesce(v_suspenso, false) then
    raise exception 'O título dele está suspenso pela igreja: o título não muda enquanto durar a suspensão. A suspensão acaba quando a igreja devolve o título, ou quando a secretaria do COMEP a desfaz, com o motivo, em Ministros › Mudanças das igrejas.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
comment on function interno.titulo_suspenso_nao_muda() is
  'O título suspenso pela igreja não muda pela tabela (I-A, 28/11/2026): o título novo não entra e a linha suspensa não '
  'se arquiva. A suspensão só acaba pela devolução da igreja ou pelo Desfazer da secretaria do COMEP, com o motivo.';

create trigger titulo_suspenso_nao_muda
  before insert or update of arquivado_em on public.titulos_pessoa
  for each row execute function interno.titulo_suspenso_nao_muda();


-- ---------------------------------------------------------------------
-- 2. A suspensão na ficha do ministro (secretaria e presidência do COMEP)
-- ---------------------------------------------------------------------
-- Sem suspensão (ou o ministro que não existe), null. Quem não é da secretaria nem da presidência recebe sempre o
-- mesmo erro, exista ou não o ministro.
create function interno.suspensao_do_titulo(p_pessoa_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tp public.titulos_pessoa;
  v_m  public.mudancas_igreja;
begin
  if not (select interno.tenho_perfil('secretaria', 'presidencia')) then
    raise exception 'Só a secretaria ou a presidência do COMEP veem a suspensão do título.' using errcode = '42501';
  end if;
  select tp.* into v_tp from public.titulos_pessoa tp
  where tp.pessoa_id = p_pessoa_id and tp.arquivado_em is null
  order by tp.criado_em desc
  limit 1;
  if v_tp.suspenso_em is null then
    return null;
  end if;
  -- a mudança que suspendeu (a que a secretaria desfaz); o motivo está nela
  select m.* into v_m from public.mudancas_igreja m
  where m.titulo_pessoa_id = v_tp.id and m.campo = 'suspensao' and m.desfeita_em is null and m.arquivado_em is null
  order by m.criado_em desc, m.id desc
  limit 1;
  return jsonb_build_object(
    'em', v_tp.suspenso_em,
    -- "Pr. André (preside a Igreja Vida Nova)" ou "Pb. Daniel (secretário da Igreja Vida Nova, com acesso)"
    'quem', case
              when v_m.id is not null then interno.quem_mudou(v_m.feito_por, v_m.igreja_id, v_m.papel)
              else coalesce((select p.nome from public.pessoas p where p.id = v_tp.suspenso_por), 'A igreja')
            end,
    'motivo', v_m.observacao
  );
end;
$$;

create function public.suspensao_do_titulo(p_pessoa_id uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select interno.suspensao_do_titulo(p_pessoa_id);
$$;


-- ---------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------
revoke all on function interno.titulo_suspenso_nao_muda() from public;
revoke all on function interno.suspensao_do_titulo(uuid) from public;
-- a função pública roda como quem está logado
grant execute on function interno.suspensao_do_titulo(uuid) to authenticated;

revoke all on function public.suspensao_do_titulo(uuid) from public, anon;
grant execute on function public.suspensao_do_titulo(uuid) to authenticated;
