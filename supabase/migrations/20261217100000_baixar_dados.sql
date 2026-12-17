-- "Baixar os meus dados (PDF)" (#98): o arquivo traz tudo o que o sistema guarda da pessoa que pede (LGPD, art. 18, II).
--
-- Só esta função muda (a da API, public.meus_dados(), e as permissões continuam as mesmas). O que ela devolve é o tipo
-- MeusDados de src/dados/privacidade.ts; quem escreve a folha é src/telas/privacidade/conteudoDosMeusDados.ts.
--   * entra tudo o que é da pessoa, também o que está arquivado (nada se apaga), com a data em que saiu de uso;
--   * sem identificador, caminho de arquivo nem chave: só o que uma pessoa entende;
--   * de outra pessoa, nunca o nome: no máximo o papel dela ("o COMEP", a igreja, "Tesoureiro do COMEP");
--   * o que a tela não mostra à pessoa (as anotações da secretaria) continua de fora.
-- A lista do que fica de fora, com o motivo de cada um, está em testes/banco/meus_dados.test.ts, que lê o catálogo do banco
-- e falha quando aparece uma tabela ou uma coluna nova com dado da pessoa.
create or replace function interno.meus_dados()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_eu      uuid := (select interno.minha_pessoa_id());
  v_usuario uuid := (select auth.uid());
begin
  if v_eu is null then
    raise exception 'Entre no sistema para baixar os seus dados.' using errcode = '42501';
  end if;

  return jsonb_build_object(
    'gerado_em', now(),

    -- ---------- o cadastro e a conta ----------
    'cadastro', (
      select to_jsonb(x) from (
        select p.nome, p.email, p.telefone, p.cpf, p.nome_mae, p.nome_pai, p.foto_caminho is not null as tem_foto, p.criado_em
        from public.pessoas p where p.id = v_eu
      ) x),
    'conta', (
      select to_jsonb(x) from (
        select u.email, u.created_at as criada_em, u.last_sign_in_at as ultimo_acesso from auth.users u where u.id = v_usuario
      ) x),
    'sessoes', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        -- o refreshed_at do Supabase é sem fuso, em UTC
        select s.created_at as entrou_em, s.refreshed_at at time zone 'UTC' as usada_em, s.user_agent as navegador, host(s.ip) as ip
        from auth.sessions s where s.user_id = v_usuario order by s.created_at desc
      ) x),
    'codigos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select c.finalidade, c.criado_em, c.expira_em, c.usado_em, c.arquivado_em
        from public.codigos_acesso c where c.pessoa_id = v_eu order by c.criado_em desc
      ) x),
    'tentativas_cpf', (
      select coalesce(jsonb_agg(t.criado_em order by t.criado_em desc), '[]'::jsonb) from public.tentativas_cpf t where t.pessoa_id = v_eu),
    'perfis', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select a.perfil, a.criado_em as desde, a.arquivado_em from public.perfis_acesso a where a.pessoa_id = v_eu order by a.criado_em desc
      ) x),

    -- ---------- a associação, os títulos e a igreja ----------
    'associacao', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select a.numero_registro as numero, a.situacao, a.forma_admissao, a.admitido_em, a.assembleia_data, a.assembleia_ata, a.jubilado, a.arquivado_em,
               (select coalesce(jsonb_agg(d), '[]'::jsonb) from (
                  select g.inciso, g.data, g.arquivado_em from public.desligamentos g where g.associado_id = a.id order by g.data desc
                ) d) as desligamentos
        from public.associados a where a.pessoa_id = v_eu order by a.criado_em desc
      ) x),
    'pedidos_associacao', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select p.situacao, p.enviado_em, t.nome as titulo, p.titulo_desde, g.nome as igreja, p.igreja_informada, p.igreja_bairro,
               p.denominacao_informada, p.funcao, p.pastor_presidente as preside, p.observacoes, p.foto_caminho is not null as tem_foto,
               p.comprovante_caminho is not null as tem_comprovante, p.declara_principios_fe, p.declara_estatuto, p.consente_lgpd,
               p.declaracoes_em, p.mensagem_pendencia, p.aceite_diretor_em as aceite_em, p.assembleia_data, p.assembleia_ata,
               p.motivo_recusa, p.decisao_em, p.arquivado_em,
               (select coalesce(jsonb_agg(i), '[]'::jsonb) from (
                  select n.item, n.situacao, n.motivo, n.conferido_em, n.arquivado_em
                  from public.pedidos_associacao_itens n where n.pedido_id = p.id order by n.arquivado_em desc nulls first, n.criado_em
                ) i) as itens
        from public.pedidos_associacao p
        left join public.titulos_ministeriais t on t.id = p.titulo_id
        left join public.igrejas g on g.id = p.igreja_id
        where p.pessoa_id = v_eu order by p.criado_em desc
      ) x),
    -- a anotação da secretaria não é para a pessoa (a regra de leitura da tabela é a mesma)
    'recados', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select n.texto, n.criado_em, n.arquivado_em
        from public.notas_da_secretaria n where n.pessoa_id = v_eu and n.tipo = 'recado' order by n.criado_em desc
      ) x),
    'titulos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select t.nome as titulo, p.desde, p.criado_em as registrado_em, p.suspenso_em, p.arquivado_em
        from public.titulos_pessoa p join public.titulos_ministeriais t on t.id = p.titulo_id
        where p.pessoa_id = v_eu order by p.arquivado_em desc nulls first, p.criado_em desc
      ) x),
    'igrejas', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select g.nome as igreja, v.funcao, v.inicio, v.fim, v.pastor_presidente as preside, f.nome as ponto, v.arquivado_em
        from public.vinculos_igreja v
        join public.igrejas g on g.id = v.igreja_id
        left join public.igreja_filiais f on f.id = v.filial_id
        where v.pessoa_id = v_eu order by v.arquivado_em desc nulls first, v.criado_em desc
      ) x),
    'igrejas_a_ligar', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select m.igreja_informada, m.funcao, m.pastor_presidente as preside, g.nome as igreja, m.ligado_em, m.arquivado_em
        from public.ministros_a_ligar m left join public.igrejas g on g.id = m.igreja_id
        where m.pessoa_id = v_eu order by m.criado_em desc
      ) x),
    'trocas_de_igreja', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select g.nome as igreja, t.igreja_informada, t.funcao, t.pastor_presidente as preside, t.a_partir_de, t.observacao, t.situacao,
               t.motivo_recusa, t.criado_em as pedido_em, t.decidido_em, t.arquivado_em
        from public.pedidos_troca_igreja t left join public.igrejas g on g.id = t.igreja_id
        where t.pessoa_id = v_eu order by t.criado_em desc
      ) x),
    -- a ata que a igreja mandou de novo antes da conferência (interno.enviar_documento_igreja) foi trocada pela nova: os
    -- cargos dela não entram. A que espera a conferência, ou não foi aceita, entra dizendo isso
    'diretorias', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select g.nome as igreja, d.cargo, d.nome, d.inicio, d.fim, d.encerrado_em,
               coalesce(nullif(a.situacao::text, 'conferido'), d.conferencia) as conferencia, d.arquivado_em
        from public.igreja_diretoria d
        join public.igrejas g on g.id = d.igreja_id
        left join public.igreja_documentos a on a.id = d.documento_id
        where d.pessoa_id = v_eu and (a.arquivado_em is null or a.situacao = 'conferido')
        order by d.inicio desc nulls last, d.criado_em desc
      ) x),
    'acessos_da_igreja', (
      select coalesce(jsonb_agg(x order by x.desde desc), '[]'::jsonb) from (
        select g.nome as igreja, 'ministros' as acesso, e.cargo, e.criado_em as desde, e.ate, e.retirado_em, e.arquivado_em
        from public.igreja_editores e join public.igrejas g on g.id = e.igreja_id where e.pessoa_id = v_eu
        union all
        select g.nome, 'recibos', null, r.criado_em, r.ate, r.retirado_em, r.arquivado_em
        from public.igreja_acessos_recibos r join public.igrejas g on g.id = r.igreja_id where r.pessoa_id = v_eu
      ) x),
    'pontos_de_encontro', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select g.nome as igreja, f.tipo, f.nome, f.arquivado_em
        from public.igreja_filiais f join public.igrejas g on g.id = f.igreja_id where f.responsavel_id = v_eu order by f.nome
      ) x),
    'igrejas_cadastradas', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select g.nome as igreja, g.criado_em as em from public.igrejas g where g.cadastrada_por = v_eu order by g.criado_em desc
      ) x)
  )

  -- ---------- os cargos no COMEP ----------
  || jsonb_build_object(
    'mandatos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select m.cargo, m.inicio, m.fim, e.titulo as encontro, m.documento, m.encerrado_em, m.motivo_encerramento, m.arquivado_em
        from public.mandatos m left join public.encontros e on e.id = m.encontro_id
        where m.pessoa_id = v_eu order by m.inicio desc
      ) x),
    'comissoes', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select c.nome as comissao, m.coordenador, m.desde, m.ate, m.arquivado_em
        from public.comissao_membros m join public.comissoes c on c.id = m.comissao_id
        where m.pessoa_id = v_eu order by m.desde desc
      ) x),
    -- o evento em rascunho ainda não é de ninguém ver
    'eventos_responsavel', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select e.titulo, e.tipo, e.inicio from public.eventos e
        where e.responsavel_id = v_eu and e.publicado_em is not null order by e.inicio desc nulls last
      ) x),
    'assinaturas', (
      select coalesce(jsonb_agg(x order by x.em desc), '[]'::jsonb) from (
        select a.assinada_secretario_em as em, e.titulo as ata, a.assinada_secretario_cargo as como, null::date as mes, null::integer as exercicio, a.arquivado_em
        from public.atas a join public.encontros e on e.id = a.encontro_id where a.assinada_secretario_por = v_eu
        union all
        select a.assinada_presidente_em, e.titulo, a.assinada_presidente_cargo, null, null, a.arquivado_em
        from public.atas a join public.encontros e on e.id = a.encontro_id where a.assinada_presidente_por = v_eu
        union all
        select s.assinado_em, null, null, m.competencia, b.exercicio, s.arquivado_em
        from public.conselho_assinaturas s
        left join public.conselho_meses m on m.id = s.mes_id
        left join public.balancos b on b.id = s.balanco_id
        where s.pessoa_id = v_eu
      ) x),

    -- ---------- as contribuições, os recibos e a credencial ----------
    'planos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select p.exercicio, p.tipo, p.arquivado_em from public.planos_contribuicao p where p.pessoa_id = v_eu order by p.exercicio desc, p.criado_em desc
      ) x),
    'contribuicoes', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select c.tipo, c.competencia, c.exercicio, c.categoria, c.vencimento, c.valor, c.situacao, c.cancelada_como, c.pago_em, c.valor_pago,
               c.forma_pagamento, c.confirmado_em, c.meses_do_anual, c.arquivado_em,
               -- a única observação que a tela mostra a quem paga (src/telas/Contribuicoes.tsx)
               case when c.observacao like 'Pagamento estornado:%' then c.observacao end as estorno,
               (select coalesce(jsonb_agg(r), '[]'::jsonb) from (
                  select j.criado_em as em, j.valor_antes as antes, j.valor_depois as depois, j.arquivado_em
                  from public.cobrancas_reajustadas j where j.cobranca_id = c.id order by j.criado_em
                ) r) as reajustes
        from public.cobrancas c where c.pessoa_id = v_eu order by c.vencimento desc, c.criado_em desc
      ) x),
    'pagamentos_informados', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select c.tipo, c.competencia, c.exercicio, i.criado_em as enviado_em, i.data_pagamento, i.valor, i.forma,
               i.comprovante_caminho is not null as tem_comprovante, i.observacao, i.situacao, i.motivo_recusa, i.analisado_em, i.arquivado_em
        from public.informes_pagamento i join public.cobrancas c on c.id = i.cobranca_id
        where i.pessoa_id = v_eu order by i.criado_em desc
      ) x),
    'recibos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select r.tipo, r.competencia, r.exercicio, r.ano, r.numero, r.codigo, r.nome, r.numero_registro, r.valor, r.forma, r.pago_em,
               r.confirmado_em, r.recebido_por_papel as recebido_por, r.situacao, r.motivo_cancelamento, r.cancelado_em
        from public.recibos r where r.pessoa_id = v_eu order by r.ano desc, r.numero desc
      ) x),
    'credenciais', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select c.codigo, c.foto_publica is not null as foto_publica, c.criado_em as emitida_em, c.valida_ate, c.renovada_em, c.substituida_em, c.arquivado_em
        from public.credenciais c where c.pessoa_id = v_eu order by c.criado_em desc
      ) x),

    -- ---------- as assembleias, os votos e os pedidos de assembleia ----------
    'presencas', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select e.titulo as encontro, e.inicio, p.confirmou_em, p.presente_em, p.forma, p.arquivado_em
        from public.encontro_presencas p join public.encontros e on e.id = p.encontro_id
        where p.pessoa_id = v_eu order by e.inicio desc
      ) x),
    'justificativas', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select e.titulo as encontro, e.inicio, j.texto, j.enviada_em, j.situacao, j.decidida_em, j.motivo_decisao, j.arquivado_em
        from public.justificativas_falta j join public.encontros e on e.id = j.encontro_id
        where j.pessoa_id = v_eu order by e.inicio desc
      ) x),
    -- a pauta de um encontro em preparo ainda é rascunho: entra depois da convocação, como na tela. O item arquivado é o
    -- rascunho que a secretaria trocou ou tirou antes de convocar (interno.salvar_encontro regrava a pauta): não entra
    'pauta_sobre_mim', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select e.titulo as encontro, e.inicio, case when i.desligamento_pessoa_id = v_eu then 'desligamento' else 'jubilacao' end as sobre,
               i.titulo as item, i.descricao
        from public.encontro_pauta i join public.encontros e on e.id = i.encontro_id
        where v_eu in (i.desligamento_pessoa_id, i.jubilacao_pessoa_id)
          and i.arquivado_em is null
          and e.convocado_em is not null and e.situacao <> 'agendado' and e.arquivado_em is null
        order by e.inicio desc
      ) x),
    -- a votação, só para quem já pode ler os documentos daquela assembleia (a mesma regra da tela). A arquivada é o placar
    -- errado, que interno.registrar_votacao trocou pelo certo: não entra
    'deliberacoes_sobre_mim', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select e.titulo as encontro, e.inicio, d.desligamento_inciso as inciso, d.maioria, d.votantes, d.a_favor, d.contra, d.abstencoes,
               d.aprovada
        from public.deliberacoes d join public.encontros e on e.id = d.encontro_id
        where d.desligamento_pessoa_id = v_eu and d.arquivado_em is null and interno.leio_documentos_da_assembleia(d.encontro_id)
        order by e.inicio desc
      ) x),
    -- no voto secreto, o banco não guarda em quem a pessoa votou
    'votos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select t.titulo as votacao, v.votou_em, t.secreta, v.arquivado_em,
               case when t.secreta then '[]'::jsonb else (
                 select coalesce(jsonb_agg(o.texto order by o.ordem), '[]'::jsonb) from public.votacao_opcoes o where o.id = any (v.opcoes)
               ) end as escolhas
        from public.votacao_votantes v join public.votacoes t on t.id = v.votacao_id
        where v.pessoa_id = v_eu order by v.votou_em desc
      ) x),
    'pedidos_age', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select p.titulo, p.justificativa, p.pauta, p.prazo, p.situacao, p.criado_em, p.atingido_em, p.cancelado_em, p.motivo_cancelamento, p.arquivado_em
        from public.pedidos_age p where p.autor_id = v_eu order by p.criado_em desc
      ) x),
    'assinaturas_age', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select p.titulo as pedido, a.assinado_em, a.retirada_em, a.arquivado_em
        from public.pedido_age_assinaturas a join public.pedidos_age p on p.id = a.pedido_id
        where a.pessoa_id = v_eu order by a.assinado_em desc
      ) x),

    -- ---------- os eventos e os empréstimos ----------
    -- com a conta aberta, a pessoa pode inscrever outra (o nome e o telefone são digitados): dessa, só o evento e a data. É a
    -- inscrição dela quando o nome ou o telefone é o do cadastro; e o nome só vem se for o dela
    'inscricoes', (
      select coalesce(jsonb_agg(
               case when x.de_outra then jsonb_build_object('de_outra', true, 'evento', x.evento, 'inicio', x.inicio, 'inscrito_em', x.inscrito_em)
                    else to_jsonb(x) end), '[]'::jsonb)
      from (
        select not (n.meu or t.meu) as de_outra, e.titulo as evento, e.inicio, i.numero, case when n.meu then i.nome end as nome, i.telefone,
               i.igreja, i.situacao, i.valor, i.pago_em, i.cancelada_em, i.aceite_em, i.criado_em as inscrito_em, i.arquivado_em
        from public.evento_inscricoes i
        join public.eventos e on e.id = i.evento_id
        join public.pessoas p on p.id = i.pessoa_id
        cross join lateral (select coalesce(interno.nome_para_comparar(i.nome) = interno.nome_para_comparar(p.nome), false) as meu) n
        cross join lateral (select coalesce(interno.telefone_para_comparar(i.telefone) = interno.telefone_para_comparar(p.telefone), false) as meu) t
        where i.pessoa_id = v_eu order by i.criado_em desc
      ) x),
    'emprestimos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select g.nome as igreja, v.titulo as evento, e.finalidade, e.retirada, e.devolucao, e.situacao, e.motivo, e.termo_aceito_em,
               e.criado_em as pedido_em, e.decidido_em, e.retirado_em, e.devolvido_em, e.observacao_devolucao, e.arquivado_em,
               (select coalesce(jsonb_agg(i), '[]'::jsonb) from (
                  select p.nome, t.quantidade, t.devolvida, t.arquivado_em
                  from public.emprestimo_itens t join public.patrimonio_itens p on p.id = t.item_id where t.emprestimo_id = e.id order by p.nome
                ) i) as itens
        from public.emprestimos e
        left join public.igrejas g on g.id = e.igreja_id
        left join public.eventos v on v.id = e.evento_id
        where e.solicitante_id = v_eu order by e.criado_em desc
      ) x)
  )

  -- ---------- os pedidos, o termo, os avisos, os arquivos e o histórico ----------
  || jsonb_build_object(
    -- o pedido que a pessoa fez pelo cadastro de outra (quem preside a igreja): só o dado pedido e a situação
    'correcoes', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select c.de, c.pedido_por = v_eu as pedi_eu, c.campo,
               case when c.de <> 'outra_pessoa' then c.valor_atual end as valor_atual,
               case when c.de <> 'outra_pessoa' then c.valor_pedido end as valor_pedido,
               case when c.de <> 'outra_pessoa' then c.texto end as texto,
               case when c.de <> 'outra_pessoa' then (select g.nome from public.igrejas g where g.id = c.igreja_id) end as igreja,
               c.situacao,
               case when c.de <> 'outra_pessoa' then c.resposta end as resposta,
               c.criado_em as pedido_em, c.respondido_em, c.arquivado_em,
               case when c.de = 'outra_pessoa' then '[]'::jsonb else (
                 select coalesce(jsonb_agg(a), '[]'::jsonb) from (
                   select n.documento, n.nome_arquivo, n.criado_em as enviado_em, n.apagar_em, n.apagado_em, n.arquivado_em
                   from public.pedidos_correcao_anexos n where n.pedido_id = c.id order by n.criado_em
                 ) a) end as anexos
        from (
          select k.*, case when k.pessoa_id = v_eu then 'mim' when k.pessoa_id is null then 'igreja' else 'outra_pessoa' end as de
          from public.pedidos_correcao k where k.pessoa_id = v_eu or k.pedido_por = v_eu
        ) c order by c.criado_em desc
      ) x),
    'pedidos_titular', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select p.tipo, p.texto, p.situacao, p.resposta, p.criado_em as pedido_em, p.responder_ate, p.respondido_em, p.arquivado_em
        from public.pedidos_titular p where p.pessoa_id = v_eu order by p.criado_em desc
      ) x),
    'termos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select t.versao, a.aceito_em, a.aparelho, a.dado_sensivel, a.arquivado_em
        from public.termo_aceites a join public.termos_uso t on t.id = a.termo_id where a.pessoa_id = v_eu order by t.versao desc
      ) x),
    'termos_adiados', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select t.versao, a.primeiro_em, a.arquivado_em
        from public.termo_adiamentos a join public.termos_uso t on t.id = a.termo_id where a.pessoa_id = v_eu order by t.versao desc
      ) x),
    'escolhas', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select e.receber_whatsapp, e.aparecer_aniversariantes, e.arquivado_em
        from public.privacidade_escolhas e where e.pessoa_id = v_eu order by e.arquivado_em desc nulls first
      ) x),
    'preferencias', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select p.ativou_em, p.recusou_em, p.tipos_desligados, p.silencio_noite, p.arquivado_em
        from public.notificacao_preferencias p where p.pessoa_id = v_eu order by p.arquivado_em desc nulls first
      ) x),
    'aparelhos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select i.aparelho, i.criado_em as desde, i.ultimo_envio_em as ultimo_aviso_em, i.arquivado_em
        from public.inscricoes_push i where i.pessoa_id = v_eu order by i.criado_em desc
      ) x),
    -- o texto do aviso automático pode citar outra pessoa ("Pr. Fulano pediu…"): dele, só o título. O recado que alguém do
    -- COMEP escreveu para a pessoa (enviada_por, sem a chave dos automáticos) vem inteiro
    'avisos', (
      select coalesce(jsonb_agg(x), '[]'::jsonb) from (
        select n.titulo, case when n.enviada_por is not null and n.chave is null then n.texto end as texto, n.quando, n.lida_em, n.arquivado_em
        from public.notificacoes n where n.pessoa_id = v_eu order by n.quando desc
      ) x),
    -- os arquivos, pelo tipo e pela data: os da pasta da pessoa, a cópia pública da foto e os da igreja que ela mesma mandou
    'arquivos', (
      select coalesce(jsonb_agg(x order by x.em desc), '[]'::jsonb) from (
        select case
                 when o.bucket_id = 'correcoes' then 'correcao'
                 when o.bucket_id = 'credenciais' then 'credencial'
                 when o.bucket_id = 'igrejas' then 'igreja'
                 else coalesce(substring(o.name from '^pessoas/[^/]+/(foto|comprovante|pagamento)-'), 'outro')
               end as tipo,
               o.created_at as em
        from storage.objects o
        where (o.bucket_id = 'documentos' and starts_with(o.name, 'pessoas/' || v_eu || '/'))
           or (o.bucket_id = 'correcoes' and starts_with(o.name, v_eu || '/'))
           or (o.bucket_id = 'credenciais' and split_part(o.name, '/', 1) in (select c.codigo from public.credenciais c where c.pessoa_id = v_eu))
           or (o.bucket_id = 'igrejas' and o.owner = v_usuario)
      ) x),
    -- o "Quem mexeu nos meus dados" desde o começo (a tela mostra os últimos 90 dias), com o papel no lugar do nome
    'historico', (
      with da_igreja as (
        select m.criado_em as em, jsonb_build_object(
          'tipo', 'igreja', 'em', m.criado_em, 'quem', g.nome, 'como', m.papel, 'igreja', g.nome, 'campo', m.campo,
          'antes', m.antes, 'depois', m.depois, 'desfeita', m.desfeita_em is not null, 'desfeita_em', m.desfeita_em
        ) as item
        from public.mudancas_igreja m join public.igrejas g on g.id = m.igreja_id where m.pessoa_id = v_eu
      ),
      -- o que a igreja mudou já vem ali em cima, com o antes e o depois
      ja_contados as (
        select m.criado_em as em from public.mudancas_igreja m where m.pessoa_id = v_eu
        union
        select m.desfeita_em from public.mudancas_igreja m where m.pessoa_id = v_eu and m.desfeita_em is not null
      ),
      registros as (
        select a.tabela, a.operacao, a.usuario_id, a.ocorrido_em, a.dados_antes, a.dados_depois
        from public.auditoria a where a.tabela = 'pessoas' and a.registro_id = v_eu::text
        union all
        select a.tabela, a.operacao, a.usuario_id, a.ocorrido_em, null, null
        from public.auditoria a
        where coalesce(a.dados_depois ->> 'pessoa_id', a.dados_antes ->> 'pessoa_id') = v_eu::text
          and a.tabela in ('associados', 'vinculos_igreja', 'titulos_pessoa', 'cobrancas', 'informes_pagamento',
                           'pedidos_correcao', 'pedidos_associacao', 'perfis_acesso', 'privacidade_escolhas')
      ),
      da_auditoria as (
        select r.ocorrido_em as em, jsonb_build_object(
          'tipo', case when r.tabela = 'pessoas' then 'cadastro' else 'outro' end,
          'em', r.ocorrido_em,
          'quem', case
            when r.usuario_id is null then 'O sistema'
            -- era do COMEP naquele dia
            when exists (
              select 1 from public.perfis_acesso f join public.pessoas q on q.id = f.pessoa_id
              where q.usuario_id = r.usuario_id and f.perfil in ('secretaria', 'tesouraria', 'presidencia', 'admin_tecnico')
                and f.criado_em <= r.ocorrido_em and (f.arquivado_em is null or f.arquivado_em >= r.ocorrido_em)
            ) then 'O COMEP'
            else 'Outra pessoa com acesso'
          end,
          'proprio', coalesce(r.usuario_id = v_usuario, false),
          'operacao', r.operacao
        ) || case when r.tabela = 'pessoas' then jsonb_build_object('campos', (
            -- só o nome do dado que mudou, nunca o valor
            select coalesce(jsonb_agg(k order by k), '[]'::jsonb)
            from jsonb_object_keys(coalesce(r.dados_depois, '{}'::jsonb)) k
            where r.operacao = 'UPDATE' and k not in ('atualizado_em', 'criado_em', 'criado_por')
              and (r.dados_antes -> k) is distinct from (r.dados_depois -> k)
          )) else jsonb_build_object('o_que', r.tabela) end as item
        from registros r where r.ocorrido_em not in (select j.em from ja_contados j)
      )
      select coalesce(jsonb_agg(t.item order by t.em desc), '[]'::jsonb)
      from (select em, item from da_igreja union all select em, item from da_auditoria) t)
  );
end;
$$;

comment on function interno.meus_dados() is
  'Meu perfil › Privacidade, "Baixar os meus dados (PDF)": tudo o que o sistema guarda da própria pessoa, sem o nome de outra. O que fica de fora, e por quê, está em testes/banco/meus_dados.test.ts.';
