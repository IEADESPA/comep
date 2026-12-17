-- =====================================================================
-- A DIRETORIA DAS IGREJAS: O NOME ESCRITO À MÃO NA ATA (issue #161; depois da 20261214120000, que já foi aplicada no
-- banco de teste e por isso não muda no lugar)
--
-- Na eleição parcial, a linha da diretoria escrita só pelo nome pode ser de quem tem o acesso de presidente da igreja
-- mesmo quando o nome não é igual ao do cadastro: falta o "Filho", o "Júnior" ou o "Neto", falta o último nome, um nome
-- saiu com a letra trocada, ou a ata diz só "Pr. João". Nesses casos também fica a dúvida: o acesso não muda, e a página
-- de conferir e o aviso dizem isso.
--
-- Só muda interno.linha_pode_ser_de, com a mesma assinatura e as mesmas permissões: quem a usa
-- (interno.acesso_na_parcial) continua igual, e o nome continua servindo só para a dúvida. Nenhum dado, tabela ou função
-- public muda; o site de antes funciona com o banco novo.
-- O teste: testes/banco/diretoria_reconferencia.test.ts (#161). A volta: trabalho/construcao/volta-diretoria-nome.sql,
-- na bancada.
-- =====================================================================

-- A linha da diretoria pode ser desta pessoa? Ligada a ela; ou, escrita só pelo nome, com o primeiro nome dela e mais
-- qualquer outro nome do cadastro ("da", "de", "do", "das", "dos" e "e" não contam), ou acabando no primeiro nome
-- ("Pr. João"). Sem acento, maiúscula nem pontuação, palavra por palavra. Não pode ser quem só tem em comum o primeiro
-- nome ("João Pereira" e "João Batista da Silva") ou os sobrenomes (os parentes). O cadastro com um nome só: basta ele.
create or replace function interno.linha_pode_ser_de(p_linha_pessoa uuid, p_linha_nome text, p_pessoa uuid, p_nome text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case
           when p_linha_pessoa is not null then p_linha_pessoa = p_pessoa
           else x.cadastro[1] = any (x.linha)
                and (x.linha[cardinality(x.linha)] = x.cadastro[1] or y.outros = '{}' or x.linha && y.outros)
         end
  from (select regexp_split_to_array(btrim(regexp_replace(coalesce(interno.nome_para_comparar(normalize(p_linha_nome, NFC)), ''), '[^a-z0-9]+', ' ', 'g')), ' ') as linha,
               regexp_split_to_array(btrim(regexp_replace(coalesce(interno.nome_para_comparar(normalize(p_nome, NFC)), ''), '[^a-z0-9]+', ' ', 'g')), ' ') as cadastro) x,
       lateral (select array(select t from unnest(x.cadastro[2:]) t where t <> all ('{da,de,do,das,dos,e}'::text[])) as outros) y;
$$;

revoke all on function interno.linha_pode_ser_de(uuid, text, uuid, text) from public;
