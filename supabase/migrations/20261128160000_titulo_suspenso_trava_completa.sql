-- O título suspenso pela igreja: a trava da tabela passa a valer para toda mudança de linha (portão do ramo
-- fase-5.5/titulo-suspenso, 28/11/2026, antes do lançamento de 02/12/2026).
--
-- A 20261128140000 travou o título novo e o arquivamento da linha suspensa. O título que vale é a linha mais nova sem
-- arquivar (`interno.titulo_suspenso`), e o ministro pode ter mais de uma linha (a igreja muda o título sem arquivar a
-- antiga; o Desfazer da secretaria arquiva a nova). A regra, agora inteira: enquanto durar a suspensão, nenhuma mudança
-- em `titulos_pessoa` muda qual é o título que vale nem a suspensão, fora o caminho próprio (a igreja devolve o título,
-- ou a secretaria do COMEP desfaz a suspensão em Ministros › Mudanças das igrejas, com o motivo).
--
-- O gatilho da 140000 continua, com o mesmo nome, e passa a olhar todo INSERT e todo UPDATE:
-- 1. A suspensão só se põe na linha que vale (a da igreja, a do Desfazer da devolução): se o título mudou no meio do
--    caminho, o banco recusa, e quem suspendia abre a página de novo.
-- 2. O UPDATE que só mexe na data da consagração, na observação ou na própria suspensão passa como sempre (a suspensão
--    só muda pelas funções da igreja e da secretaria: a API nem tem a coluna).
-- 3. O resto (o título novo; arquivar ou desarquivar qualquer linha; mudar a pessoa, o título ou a data de criação de
--    uma linha) confere o título que vale da pessoa, de antes e de depois, e recusa se ele estiver suspenso. A linha que
--    vale fica travada até o fim da transação, para a igreja e a secretaria não se cruzarem.
-- A função `suspensao_do_titulo` (a ficha) fica como está na 140000.

create or replace function interno.titulo_suspenso_nao_muda()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_vale    public.titulos_pessoa;
  v_pessoa  uuid;
  v_pessoas uuid[];
begin
  -- 1. a suspensão só se põe na linha que vale
  if tg_op = 'UPDATE' and old.suspenso_em is null and new.suspenso_em is not null then
    select tp.* into v_vale from public.titulos_pessoa tp
    where tp.pessoa_id = old.pessoa_id and tp.arquivado_em is null
    order by tp.criado_em desc
    limit 1;
    if v_vale.id is distinct from old.id or new.arquivado_em is not null then
      raise exception 'O título dele acabou de mudar: abra a página de novo e confira.' using errcode = 'P0001';
    end if;
  end if;

  -- 2. a data, a observação e a suspensão não mudam qual é o título que vale
  if tg_op = 'UPDATE'
     and new.arquivado_em is not distinct from old.arquivado_em
     and new.pessoa_id = old.pessoa_id
     and new.titulo_id = old.titulo_id
     and new.criado_em = old.criado_em then
    return new;
  end if;

  -- 3. o resto confere a suspensão de quem tinha e de quem passa a ter a linha
  v_pessoas := case when tg_op = 'UPDATE' and old.pessoa_id is distinct from new.pessoa_id
                    then array[old.pessoa_id, new.pessoa_id]
                    else array[new.pessoa_id] end;
  foreach v_pessoa in array v_pessoas loop
    select tp.* into v_vale from public.titulos_pessoa tp
    where tp.pessoa_id = v_pessoa and tp.arquivado_em is null
    order by tp.criado_em desc
    limit 1
    for update;
    if v_vale.suspenso_em is not null then
      raise exception 'O título dele está suspenso pela igreja: o título não muda enquanto durar a suspensão. A suspensão acaba quando a igreja devolve o título, ou quando a secretaria do COMEP a desfaz, com o motivo, em Ministros › Mudanças das igrejas.'
        using errcode = 'P0001';
    end if;
  end loop;
  return new;
end;
$$;
comment on function interno.titulo_suspenso_nao_muda() is
  'O título suspenso pela igreja não muda pela tabela (I-A, 28/11/2026; inteira desde a 20261128160000): enquanto '
  'durar a suspensão, nenhuma linha entra, se arquiva, se desarquiva ou muda de pessoa, de título ou de data de '
  'criação; e a suspensão só se põe na linha que vale. Ela só acaba pela devolução da igreja ou pelo Desfazer da '
  'secretaria do COMEP, com o motivo.';

drop trigger titulo_suspenso_nao_muda on public.titulos_pessoa;
create trigger titulo_suspenso_nao_muda
  before insert or update on public.titulos_pessoa
  for each row execute function interno.titulo_suspenso_nao_muda();

revoke all on function interno.titulo_suspenso_nao_muda() from public;
