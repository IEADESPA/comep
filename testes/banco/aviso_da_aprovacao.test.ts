// O aviso da decisão do pedido de associação (issue #154, achado P1-01 do revisor permanente, 14/12/2026): a aprovação
// (na carga inicial e pela Assembleia Ordinária), a recusa e o "Mandar para a AGO" avisam quem pediu, no sino (e no
// celular), como a pendência já avisava. A aprovação da carga inicial passa por "esperando a AGO" e "aprovado" na mesma
// transação: sai um aviso só, o da aprovação. A desistência e o reenvio são do próprio candidato: não avisam. Portão de
// 14/12/2026: a recusa vai SEM o motivo (texto livre da secretaria, que aparece na tela do celular; ele fica no Meu
// pedido), como o I-1 do bloco 14 (20261127170000); e o "vai para a AGO" não promete a convocação no sino, que só vai
// aos associados ativos (20261120230000).
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, hojeEmBelem } from './ambiente.ts'

type Aviso = { tipo: string; titulo: string; texto: string; link: string | null; urgente: boolean }

const TEXTO_AGO =
  'A secretaria conferiu o seu pedido. Quem decide é a Assembleia Ordinária (Art. 7º): a data aparece no Meu pedido quando for marcada, e a resposta chega no sino.'
const RECUSA = { tipo: 'pedido', titulo: 'O seu pedido foi recusado', texto: 'O motivo está no Meu pedido.', link: '/meu-pedido', urgente: false }

describe('O aviso da decisão do pedido de associação (#154)', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let evangelista: string
  let igreja: string

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const pessoaDe = async (usuario: string) =>
    (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).rows[0].id
  const dataBr = (iso: string) => iso.split('-').reverse().join('/')

  /** Os avisos da pessoa, na ordem em que nasceram. */
  const avisosDe = async (pessoa: string) =>
    (
      await db.query<Aviso>(
        'select tipo, titulo, texto, link, urgente from public.notificacoes where pessoa_id = $1 order by criado_em, quando, chave',
        [pessoa],
      )
    ).rows
  /** As chaves dos avisos da pessoa, com a mesma ordem (a chave diz de qual pedido é o aviso). */
  const chavesDe = async (pessoa: string) =>
    (await db.query<{ chave: string }>('select chave from public.notificacoes where pessoa_id = $1 order by criado_em, quando, chave', [pessoa])).rows.map(
      (r) => r.chave,
    )
  const numeroDe = async (pessoa: string) =>
    (await db.query<{ n: number }>('select numero_registro as n from public.associados where pessoa_id = $1', [pessoa])).rows[0].n

  /** Um candidato novo e o pedido dele (título Evangelista), enviado com a foto e o documento. */
  async function pedidoEnviado(apelido: string) {
    const usuario = await criarUsuario(db, `${apelido}@aviso.local`, `Candidato Fictício ${apelido}`)
    const pessoa = await pessoaDe(usuario)
    const r = await chamar(
      usuario,
      `insert into public.pedidos_associacao (pessoa_id, titulo_id, igreja_id, funcao, pastor_presidente,
         foto_caminho, comprovante_caminho, declara_principios_fe, declara_estatuto, consente_lgpd)
       values ($1, $2, $3, 'Pastor auxiliar', false, $4, $5, true, true, true) returning id`,
      [pessoa, evangelista, igreja, `pessoas/${pessoa}/foto-1.jpg`, `pessoas/${pessoa}/comprovante-1.pdf`],
    )
    return { usuario, pessoa, pedido: (r.rows[0] as { id: string }).id }
  }
  const conferirTudo = async (pedido: string) => {
    for (const item of ['dados_pessoais', 'igreja_titulo', 'foto', 'comprovante']) {
      await chamar(secretaria, 'select public.conferir_item_pedido($1, $2, true, null)', [pedido, item])
    }
  }
  /** "Mandar para a AGO": os itens conferidos e a ficha aceita (Art. 7º), depois da carga inicial. */
  const mandarParaAgo = async (pedido: string) => {
    await conferirTudo(pedido)
    await chamar(secretaria, "update public.pedidos_associacao set situacao = 'aguardando_assembleia', igreja_id = $2 where id = $1", [pedido, igreja])
  }
  const aprovarNaCarga = (pedido: string) => chamar(secretaria, 'select public.aprovar_na_carga_inicial($1, null)', [pedido])

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@aviso.local', 'Secretária Fictícia')
    presidencia = await criarUsuario(db, 'presidencia@aviso.local', 'Presidência Fictícia')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, presidencia, 'presidencia')
    evangelista = (await db.query<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Evangelista'")).rows[0].id
    igreja = (await db.query<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia dos Avisos') returning id")).rows[0].id
  })

  it('na carga inicial, a aprovação avisa uma vez só, com o número, e o link leva ao Início (sem o aviso da AGO no meio)', async () => {
    const c = await pedidoEnviado('carga')
    await aprovarNaCarga(c.pedido)
    const numero = String(await numeroDe(c.pessoa)).padStart(4, '0')
    assert.deepEqual(await avisosDe(c.pessoa), [
      {
        tipo: 'pedido',
        titulo: 'Pedido aprovado: bem-vindo ao COMEP!',
        texto: `Você é o associado nº ${numero}. O sistema se abriu para você: Meu perfil, Minhas mensalidades e os módulos do COMEP.`,
        link: '/painel',
        urgente: false,
      },
    ])
    // quem aprovou não recebe nada
    assert.deepEqual(await avisosDe(await pessoaDe(secretaria)), [])
  })

  it('a aprovação da carga que falha não avisa (o aviso só sai com a decisão gravada)', async () => {
    const c = await pedidoEnviado('falha')
    await chamar(secretaria, "select public.conferir_item_pedido($1, 'foto', false, 'A foto ficou escura (teste).')", [c.pedido])
    await assert.rejects(aprovarNaCarga(c.pedido), /item recusado/)
    assert.deepEqual(await avisosDe(c.pessoa), [])
  })

  it('o pedido que voltou com pendência e é aprovado na carga: o aviso da pendência e o da aprovação, sem o da AGO', async () => {
    const c = await pedidoEnviado('pendente')
    // a secretaria devolve só com a mensagem (sem item recusado) e depois aprova direto, na reunião
    await chamar(secretaria, "update public.pedidos_associacao set situacao = 'pendencia', mensagem_pendencia = 'Confira o ano do título (teste).' where id = $1", [
      c.pedido,
    ])
    await aprovarNaCarga(c.pedido)
    assert.deepEqual(
      (await avisosDe(c.pessoa)).map((a) => [a.titulo, a.link]),
      [
        ['O seu pedido tem pendência', '/meu-pedido'],
        ['Pedido aprovado: bem-vindo ao COMEP!', '/painel'],
      ],
    )
  })

  it('"Mandar para a AGO" avisa; a aprovação da Assembleia Ordinária avisa de novo, com a data dela', async () => {
    const c = await pedidoEnviado('ago')
    await mandarParaAgo(c.pedido)
    assert.deepEqual(await avisosDe(c.pessoa), [
      { tipo: 'pedido', titulo: 'O seu pedido vai para a Assembleia Ordinária', texto: TEXTO_AGO, link: '/meu-pedido', urgente: false },
    ])
    // quem aceitou a ficha não recebe nada
    assert.deepEqual(await avisosDe(await pessoaDe(secretaria)), [])
    const hoje = hojeEmBelem()
    await chamar(presidencia, "select public.aprovar_pedido($1, $2::date, 'Ata fictícia 1')", [c.pedido, hoje])
    const numero = String(await numeroDe(c.pessoa)).padStart(4, '0')
    const avisos = await avisosDe(c.pessoa)
    assert.equal(avisos.length, 2)
    assert.deepEqual(avisos[1], {
      tipo: 'pedido',
      titulo: 'Pedido aprovado: bem-vindo ao COMEP!',
      texto: `Aprovado na Assembleia Ordinária de ${dataBr(hoje)}: você é o associado nº ${numero}. O sistema se abriu para você: Meu perfil, Minhas mensalidades e os módulos do COMEP.`,
      link: '/painel',
      urgente: false,
    })
  })

  it('a recusa avisa sem o motivo, que fica no Meu pedido (na análise e na assembleia); quem recusou não recebe nada', async () => {
    const a = await pedidoEnviado('recusa')
    await chamar(secretaria, "update public.pedidos_associacao set situacao = 'recusado', motivo_recusa = 'Já é associado.' where id = $1", [a.pedido])
    assert.deepEqual(await avisosDe(a.pessoa), [RECUSA])
    assert.deepEqual(await avisosDe(await pessoaDe(secretaria)), [])

    const b = await pedidoEnviado('recusa-ago')
    await mandarParaAgo(b.pedido)
    await chamar(
      presidencia,
      "update public.pedidos_associacao set situacao = 'recusado', motivo_recusa = 'A assembleia não aprovou (teste).', assembleia_data = $2::date where id = $1",
      [b.pedido, hojeEmBelem()],
    )
    assert.deepEqual(
      (await avisosDe(b.pessoa)).map((x) => [x.titulo, x.texto]),
      [
        ['O seu pedido vai para a Assembleia Ordinária', TEXTO_AGO],
        [RECUSA.titulo, RECUSA.texto],
      ],
    )
    assert.deepEqual(await avisosDe(await pessoaDe(presidencia)), [])
    assert.deepEqual(await avisosDe(await pessoaDe(secretaria)), [])
  })

  it('um item volta: o aviso da pendência continua um só; o reenvio e a desistência (do próprio candidato) não avisam', async () => {
    const c = await pedidoEnviado('item')
    // "Voltar este item" (src/dados/pedidos.ts, voltarItemDoPedido): recusa o item e devolve o pedido com a mensagem
    await chamar(secretaria, "select public.conferir_item_pedido($1, 'comprovante', false, 'A foto do documento ficou tremida.')", [c.pedido])
    await chamar(
      secretaria,
      "update public.pedidos_associacao set situacao = 'pendencia', mensagem_pendencia = 'Corrija e envie de novo: o documento do título: A foto do documento ficou tremida.' where id = $1",
      [c.pedido],
    )
    assert.deepEqual(await avisosDe(c.pessoa), [
      {
        tipo: 'pedido',
        titulo: 'O seu pedido tem pendência',
        texto: 'Corrija e envie de novo: o documento do título: A foto do documento ficou tremida.',
        link: '/meu-pedido',
        urgente: false,
      },
    ])
    await chamar(c.usuario, "update public.pedidos_associacao set situacao = 'enviado', comprovante_caminho = $2 where id = $1", [
      c.pedido,
      `pessoas/${c.pessoa}/comprovante-2.pdf`,
    ])
    await chamar(c.usuario, "update public.pedidos_associacao set situacao = 'desistiu' where id = $1", [c.pedido])
    assert.equal((await avisosDe(c.pessoa)).length, 1)
  })

  it('a pendência gravada de novo (o pedido já estava com pendência) não avisa outra vez, como antes', async () => {
    const c = await pedidoEnviado('mesma')
    await chamar(secretaria, "update public.pedidos_associacao set situacao = 'pendencia', mensagem_pendencia = 'Confira o nome da igreja (teste).' where id = $1", [
      c.pedido,
    ])
    await chamar(secretaria, "update public.pedidos_associacao set situacao = 'pendencia', mensagem_pendencia = 'Confira também o ano (teste).' where id = $1", [
      c.pedido,
    ])
    assert.deepEqual(
      (await avisosDe(c.pessoa)).map((a) => a.texto),
      ['Confira o nome da igreja (teste).'],
    )
  })

  it('quem foi recusado e fez outro pedido recebe de novo os avisos do pedido novo (a chave é do pedido, não da pessoa)', async () => {
    const c = await pedidoEnviado('de-novo')
    await mandarParaAgo(c.pedido)
    await chamar(
      presidencia,
      "update public.pedidos_associacao set situacao = 'recusado', motivo_recusa = 'Faltou a carta (teste).', assembleia_data = $2::date where id = $1",
      [c.pedido, hojeEmBelem()],
    )
    const novo = await chamar(
      c.usuario,
      `insert into public.pedidos_associacao (pessoa_id, titulo_id, igreja_id, funcao, pastor_presidente,
         foto_caminho, comprovante_caminho, declara_principios_fe, declara_estatuto, consente_lgpd)
       values ($1, $2, $3, 'Pastor auxiliar', false, $4, $5, true, true, true) returning id`,
      [c.pessoa, evangelista, igreja, `pessoas/${c.pessoa}/foto-2.jpg`, `pessoas/${c.pessoa}/comprovante-3.pdf`],
    )
    const pedidoNovo = (novo.rows[0] as { id: string }).id
    await mandarParaAgo(pedidoNovo)
    await chamar(presidencia, "select public.aprovar_pedido($1, $2::date, 'Ata fictícia 2')", [pedidoNovo, hojeEmBelem()])
    assert.deepEqual(
      (await avisosDe(c.pessoa)).map((a) => a.titulo),
      [
        'O seu pedido vai para a Assembleia Ordinária',
        'O seu pedido foi recusado',
        'O seu pedido vai para a Assembleia Ordinária',
        'Pedido aprovado: bem-vindo ao COMEP!',
      ],
    )
    assert.deepEqual(await chavesDe(c.pessoa), [
      `pedido:${c.pedido}:assembleia`,
      `pedido:${c.pedido}:recusado`,
      `pedido:${pedidoNovo}:assembleia`,
      `pedido:${pedidoNovo}:aprovado`,
    ])
  })

  it('o número acima de 9999 sai inteiro, como na tela', async () => {
    await db.query('update interno.numeracao_associados set ultimo = 12344 where id')
    const c = await pedidoEnviado('grande')
    await aprovarNaCarga(c.pedido)
    assert.equal(await numeroDe(c.pessoa), 12345)
    assert.match((await avisosDe(c.pessoa))[0].texto, /^Você é o associado nº 12345\. /)
  })

  it('a função do aviso segue as convenções: definer, search_path vazio, o fuso de Parauapebas, ninguém de fora executa; o gatilho é adiado', async () => {
    const f = await db.query<{ definer: boolean; config: string[]; anon: boolean; autenticado: boolean; acl: string }>(
      `select p.prosecdef as definer, p.proconfig as config, p.proacl::text as acl,
              has_function_privilege('anon', p.oid, 'execute') as anon,
              has_function_privilege('authenticated', p.oid, 'execute') as autenticado
         from pg_proc p where p.oid = 'interno.notificar_pedido_associacao()'::regprocedure`,
    )
    assert.deepEqual(
      { definer: f.rows[0].definer, config: f.rows[0].config, anon: f.rows[0].anon, autenticado: f.rows[0].autenticado },
      { definer: true, config: ['search_path=""', 'TimeZone=America/Belem'], anon: false, autenticado: false },
    )
    assert.doesNotMatch(f.rows[0].acl, /(^|[{,])=X/, 'o PUBLIC não executa')
    const g = await db.query<{ adiado: boolean; inicio: boolean }>(
      `select tgdeferrable as adiado, tginitdeferred as inicio from pg_trigger
        where tgname = 'notificar_pedido_associacao' and tgrelid = 'public.pedidos_associacao'::regclass`,
    )
    assert.deepEqual(g.rows, [{ adiado: true, inicio: true }])
  })

  it('cada um lê só os próprios avisos da decisão', async () => {
    const a = await pedidoEnviado('meu')
    const b = await pedidoEnviado('outro')
    await aprovarNaCarga(a.pedido)
    const lidosPorB = await chamar(b.usuario, 'select titulo from public.notificacoes')
    assert.deepEqual(lidosPorB.rows, [])
    const lidosPorA = await chamar(a.usuario, 'select titulo from public.notificacoes')
    assert.deepEqual(lidosPorA.rows, [{ titulo: 'Pedido aprovado: bem-vindo ao COMEP!' }])
  })
})
