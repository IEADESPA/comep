-- =====================================================================
-- A DIRETORIA DAS IGREJAS: O NOME ESCRITO À MÃO NA ATA DEIXA O ACESSO COMO ESTÁ, COM O AVISO (issues #171 e #176; depois
-- da 20261214120000 e da 20261216110000, que já foram aplicadas no banco de teste e por isso não mudam no lugar)
--
-- A regra aprovada em 15/12/2026: na dúvida, o acesso de presidente da igreja continua com quem tem, com o aviso. Na
-- eleição parcial, ela passa a valer também em dois casos em que só o nome escrito na ata diz quem é:
--   #171. Sai um cargo de outro nome ("Pastor titular") que pode ser de quem tem o acesso, e o cargo de presidente que
--         fica na diretoria parece dele. Ligado ao cadastro dele, ele continua presidente: nada muda, e não há o que
--         avisar. Escrito só pelo nome, pode ser outra pessoa: é a dúvida.
--   #176. O eleito vem escrito só pelo nome e pode ser quem já tem o acesso (o reeleito): é a dúvida. O eleito que não
--         pode ser ele, ou que está ligado ao cadastro, continua como era.
--
-- Só muda interno.acesso_na_parcial, com a mesma assinatura e as mesmas permissões, e só nesses dois pontos; o resto é o
-- texto da 20261214120000. Quem a usa (a conferência e a página de conferir) continua igual, com os textos de antes.
-- Ninguém passa a receber o acesso: as respostas novas são sempre a dúvida, em que ele continua com quem tem. Nenhum
-- dado, tabela ou função public muda; o site de antes funciona com o banco novo.
-- O teste: testes/banco/diretoria_reconferencia.test.ts (#171 e #176). A volta: trabalho/construcao/volta-diretoria-aviso.sql,
-- na bancada.
-- =====================================================================

-- Para a eleição parcial inteira: null (o acesso não muda e o aviso não fala dele) ou
--   {"efeito": "passa" | "sai" | "duvida", "de_id", "de" (quem tem o acesso hoje), "para_id", "para" (o eleito),
--    "posse" (a do eleito)}. O que cada efeito quer dizer está na 20261214120000.
-- O nome escrito na ata só serve para ficar na dúvida (interno.linha_pode_ser_de): nem passa o acesso, nem o tira de quem
-- pode ter sido reeleito, nem diz sozinho que nada mudou.
create or replace function interno.acesso_na_parcial(p_doc public.igreja_documentos)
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

  select coalesce(bool_or(interno.cargo_de_presidente(w.cargo) and interno.linha_pode_ser_de(w.pessoa_id, w.nome, v_atual, v_nome)), false),
         coalesce(bool_or(interno.cargo_de_presidente(w.cargo) and w.pessoa_id = v_atual), false),
         coalesce(bool_or(interno.linha_pode_ser_de(w.pessoa_id, w.nome, v_atual, v_nome)), false),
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
  where interno.linha_pode_ser_de(g.pessoa_id, g.nome, v_atual, v_nome)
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
    where e.documento_id = p_doc.id and e.arquivado_em is null and interno.linha_pode_ser_de(s.pessoa_id, s.nome, v_atual, v_nome);
    if v_trocados = 0 then
      return null;
    end if;
    select e.* into v_eleito
    from public.igreja_diretoria e join public.igreja_diretoria s on s.id = e.substitui_id
    where e.documento_id = p_doc.id and e.arquivado_em is null and interno.linha_pode_ser_de(s.pessoa_id, s.nome, v_atual, v_nome)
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
                  when v_eleito.pessoa_id is null and interno.linha_pode_ser_de(null, v_eleito.nome, v_atual, v_nome) then 'duvida'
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
    'posse', v_eleito.inicio);
end;
$$;

revoke all on function interno.acesso_na_parcial(public.igreja_documentos) from public;
