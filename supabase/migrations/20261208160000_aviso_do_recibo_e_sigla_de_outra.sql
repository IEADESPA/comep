-- =====================================================================
-- ONDA 1 — AS RESPOSTAS DO PRESIDENTE ÀS PERGUNTAS DO PR #140 (rodada 39, 08/12/2026)
--
-- As migrações 20261208150000 (a busca da igreja) e 20261208150100 (o recibo) já estão no banco de teste e não mudam no
-- lugar: os dois ajustes que o presidente pediu vêm aqui.
--   * Um aviso só pelo PIX confirmado: o ministro recebe o "Recibo nº 0001/2027" (do gatilho do recibo) e não mais o
--     "Comprovante conferido" junto. Em dinheiro já era só o do recibo. O "Comprovante conferido" continua quando a
--     confirmação não dá recibo (a contribuição de R$ 0,00, que não entra no caixa), e o recusado continua avisando
--     ("Comprovante não confirmado"), como o estorno ("Pagamento estornado"). Para isso, o aviso do comprovante sai no
--     fim da transação (como a conferência do pago com lançamento, de 21/11/2026): a confirmação marca o comprovante
--     ANTES de pagar a cobrança, e o recibo só existe depois.
--   * O nome conhecido ("Também conhecida como") igual à SIGLA de outra igreja é proibido: quem procurar a sigla acharia
--     as duas. A mensagem não diz qual igreja. A comparação é a da busca (sem acento, maiúscula, ponto nem espaço:
--     "I.B.F.A.V." é "IBFAV"), contra as igrejas não arquivadas, também a que está em análise (a sigla dela já está
--     guardada pelo índice único). Igual ao NOME de outra igreja pode: há três "Ministério do Céu" na cidade, de
--     convenções diferentes. A própria sigla também pode.
-- Nada se apaga.
-- =====================================================================


-- ---------------------------------------------------------------------
-- 1. O aviso do comprovante conferido: só quando a confirmação não deu recibo
-- ---------------------------------------------------------------------
create or replace function interno.notificar_informe()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_valor text := interno.em_reais(new.valor);
begin
  if old.situacao <> 'pendente' or new.situacao not in ('confirmado', 'recusado') then
    return null;
  end if;
  if new.situacao = 'confirmado' then
    -- a confirmação que pagou a cobrança deu o recibo, e ele já avisou ("Recibo nº …"): um aviso só (o presidente,
    -- 08/12/2026). Com o comprovante pendente, a cobrança estava em aberto, então o recibo que vale é o desta confirmação
    if exists (select 1 from public.recibos r where r.cobranca_id = new.cobranca_id and r.situacao = 'valido') then
      return null;
    end if;
    perform interno.notificar(
      array[new.pessoa_id], 'mensalidade', 'Comprovante conferido',
      'O pagamento de ' || v_valor || ' (' || to_char(new.data_pagamento, 'DD/MM/YYYY') || ') foi confirmado pela tesouraria.',
      '/minhas-mensalidades', 'informe:' || new.id || ':confirmado', false, now());
  else
    perform interno.notificar(
      array[new.pessoa_id], 'mensalidade', 'Comprovante não confirmado',
      'A tesouraria não confirmou o pagamento de ' || v_valor || coalesce(': ' || nullif(trim(new.motivo_recusa), ''), '') || '.',
      '/minhas-mensalidades', 'informe:' || new.id || ':recusado', false, now());
  end if;
  return null;
end;
$$;
comment on function interno.notificar_informe() is
  'O aviso do comprovante conferido (no fim da transação): o recusado sempre; o confirmado só quando não saiu o recibo, '
  'que já avisa com o número (um aviso só, decisão do presidente de 08/12/2026).';

-- no fim da transação: a confirmação (analisar_informe) marca o comprovante e só depois paga a cobrança, que lança no
-- caixa e dá o recibo
drop trigger notificar_informe on public.informes_pagamento;
create constraint trigger notificar_informe
  after update of situacao on public.informes_pagamento
  deferrable initially deferred
  for each row execute function interno.notificar_informe();


-- ---------------------------------------------------------------------
-- 2. O nome conhecido não pode ser a sigla de outra igreja
-- ---------------------------------------------------------------------
create or replace function interno.salvar_nomes_conhecidos(p_igreja_id uuid, p_nomes text[])
returns text[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limpos text[] := '{}';
  v_chaves text[] := '{}';
  v_nome   text;
  v_limpo  text;
  v_chave  text;
begin
  -- quem não é da secretaria nem da presidência recebe o mesmo "sem permissão" para a igreja que não existe
  if not ((select interno.tenho_perfil('secretaria', 'presidencia'))
          or p_igreja_id in (select x from interno.igrejas_que_cuido() x)) then
    raise exception 'Só a secretaria, a presidência ou quem preside a igreja mudam os nomes pelos quais ela é conhecida.'
      using errcode = '42501';
  end if;
  perform 1 from public.igrejas where id = p_igreja_id and arquivado_em is null for update;
  if not found then
    raise exception 'Esta igreja não está no sistema.' using errcode = 'P0001';
  end if;
  if cardinality(coalesce(p_nomes, '{}')) > 40 then
    raise exception 'Até 20 nomes por igreja.' using errcode = 'P0001';
  end if;
  foreach v_nome in array coalesce(p_nomes, '{}') loop
    if interno.tem_caractere_invisivel(v_nome) then
      raise exception 'Um dos nomes tem um caractere que não aparece. Escreva o nome de novo.' using errcode = 'P0001';
    end if;
    v_limpo := btrim(regexp_replace(coalesce(v_nome, ''), '\s+', ' ', 'g'));
    continue when v_limpo = '';
    if length(v_limpo) not between 2 and 80 then
      raise exception 'Cada nome tem de 2 a 80 letras.' using errcode = 'P0001';
    end if;
    v_chave := interno.chave_de_busca(v_limpo);
    if v_chave = '' then
      raise exception 'Escreva o nome com letras.' using errcode = 'P0001';
    end if;
    -- o mesmo nome com outro acento ou outra maiúscula fica uma vez só
    continue when v_chave = any (v_chaves);
    -- a sigla de outra igreja não (o presidente, 08/12/2026): comparada como a busca compara a sigla, e sem dizer qual
    if exists (select 1 from public.igrejas g
               where g.id <> p_igreja_id and g.arquivado_em is null and g.sigla is not null
                 and replace(interno.chave_de_busca(g.sigla), ' ', '') = replace(v_chave, ' ', '')) then
      raise exception '"%" é a sigla de outra igreja e não pode ficar em "Também conhecida como".', v_limpo
        using errcode = 'P0001';
    end if;
    v_chaves := v_chaves || v_chave;
    v_limpos := v_limpos || v_limpo;
  end loop;
  if cardinality(v_limpos) > 20 then
    raise exception 'Até 20 nomes por igreja.' using errcode = 'P0001';
  end if;
  update public.igrejas set nomes_conhecidos = v_limpos where id = p_igreja_id;
  return v_limpos;
end;
$$;
comment on function interno.salvar_nomes_conhecidos(uuid, text[]) is
  'Grava a lista inteira de nomes conhecidos da igreja (a secretaria, a presidência ou quem preside a igreja; sem conferência). '
  'Barra a sigla de outra igreja (o nome de outra pode).';


-- ---------------------------------------------------------------------
-- Permissões (create or replace mantém as de antes; repetidas aqui para ficar claro)
-- ---------------------------------------------------------------------
revoke all on function interno.notificar_informe() from public;
revoke all on function interno.salvar_nomes_conhecidos(uuid, text[]) from public;
grant execute on function interno.salvar_nomes_conhecidos(uuid, text[]) to authenticated;
