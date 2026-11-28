-- =====================================================================
-- Lançamento de 03/12/2026 — Ministros e inscrições (revisão do módulo 6, S6-03)
--
-- A marca "Sou o pastor presidente desta igreja" do pedido de associação é conferida na hora, e não só no registro
-- da aprovação da assembleia (quando a AGO já tinha aprovado e não havia mais saída na tela).
--
-- A igreja sem registro não tem pastor presidente no COMEP, e a igreja só tem um pastor presidente por vez. A marca é
-- conferida quando é feita (o pedido novo, ou a marca ou a igreja trocadas pelo candidato com o pedido devolvido) e de
-- novo em "Mandar para a AGO" (a igreja pode ter ganhado presidente no meio do caminho, ou a secretaria escolheu a
-- igreja cadastrada no lugar da informada). A mensagem diz o que fazer: tirar a marca. A secretaria tira a marca do
-- pedido na análise (a auditoria registra quem tirou e quando), e o candidato, ao marcar.
--
-- O reenvio do candidato que não mexeu na marca nem na igreja não é barrado: na correção, a tela dele só mostra os
-- itens recusados, e ele não teria como tirar a marca. Quem vê a igreja com presidente é a secretaria, ao mandar para
-- a AGO. Devolver, recusar e desistir também não esbarram na marca. A aprovação da AGO (aprovar_pedido) continua
-- conferida pela trava da própria igreja; se a igreja ganhar presidente com o pedido já na assembleia, a secretaria
-- tira a marca e a aprovação passa.
-- =====================================================================

create function interno.regras_pedido_presidente()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cadastro text;
begin
  if not new.pastor_presidente
     or new.igreja_id is null
     or new.arquivado_em is not null
     or new.situacao not in ('enviado', 'pendencia', 'aguardando_assembleia') then
    return new;
  end if;
  -- sem mudar a marca nem a igreja, só confere de novo em "Mandar para a AGO"
  if tg_op = 'UPDATE'
     and (new.pastor_presidente, new.igreja_id) is not distinct from (old.pastor_presidente, old.igreja_id)
     and not (new.situacao = 'aguardando_assembleia' and old.situacao <> 'aguardando_assembleia') then
    return new;
  end if;

  select g.cadastro into v_cadastro from public.igrejas g where g.id = new.igreja_id;
  if v_cadastro = 'sem_registro' then
    raise exception 'Igreja sem registro não tem pastor presidente no COMEP: tire a marca de pastor presidente do pedido para seguir.'
      using errcode = 'P0001';
  end if;
  if exists (
    select 1
    from public.vinculos_igreja v
    where v.igreja_id = new.igreja_id
      and v.pastor_presidente
      and v.fim is null
      and v.arquivado_em is null
      and v.pessoa_id <> new.pessoa_id
  ) then
    raise exception 'A igreja já tem um pastor presidente no COMEP: tire a marca de pastor presidente do pedido para seguir (se a presidência da igreja mudou, a secretaria acerta na ficha do ministro depois da aprovação).'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
comment on function interno.regras_pedido_presidente() is
  'A marca de pastor presidente do pedido: conferida ao marcar e em "Mandar para a AGO" (S6-03).';

-- O nome faz o gatilho rodar depois de regras_pedido e regras_pedido_itens (quem pode mexer e os itens conferidos).
create trigger regras_pedido_presidente
  before insert or update on public.pedidos_associacao
  for each row execute function interno.regras_pedido_presidente();

revoke all on function interno.regras_pedido_presidente() from public;
