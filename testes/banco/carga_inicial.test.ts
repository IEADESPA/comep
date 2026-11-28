// A carga inicial (decisão do presidente de 26/11/2026): o COMEP recomeça do zero, sem lista prévia. Quem se cadastra
// na reunião de 03/12 ou até a data da configuração (padrão 10/12/2026; só a presidência muda) entra como associado
// anterior ao sistema (Art. 7º, a), sem a AGO. A secretaria aprova o pedido num passo só: os itens, o aceite do diretor
// na ficha (Art. 7º), o associado e o número, na ordem. Depois da data, a aprovação direta e o "Cadastrar ministro"
// travam; o pedido segue pela AGO. A numeração começa do 1.
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const BLOQUEADO_PELO_BANCO = 'P0001'
const SEM_PERMISSAO = '42501'
const CARGA_FECHADA = /carga inicial terminou/

describe('A carga inicial dos associados (26/11/2026)', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let tesouraria: string
  let evangelista: string
  let igreja: string
  let igrejaEmAnalise: string

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const pessoaDe = async (usuario: string) =>
    (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).rows[0].id
  // a igreja em análise é a que um pastor cadastrou (cadastrada_por) e a secretaria ainda confere
  const novaIgreja = async (nome: string, cadastro = 'completo', cadastradaPor: string | null = null) =>
    (
      await db.query<{ id: string }>('insert into public.igrejas (nome, cadastro, cadastrada_por) values ($1, $2, $3) returning id', [
        nome,
        cadastro,
        cadastradaPor,
      ])
    ).rows[0].id
  const rejeitaCom = (codigo: string, texto: RegExp) => (e: unknown) => erroComCodigo(codigo)(e) && texto.test((e as Error).message)
  const mudarFim = (data: string) => db.query('update public.config_carga_inicial set termina_em = $1::date', [data])
  const fimRelativo = (dias: number) => db.query(`update public.config_carga_inicial set termina_em = current_date + ${dias}`)

  /** Um candidato novo e o pedido dele (título Evangelista), já enviado. */
  async function pedidoEnviado(apelido: string, igrejaDoPedido: string | null = igreja) {
    const usuario = await criarUsuario(db, `${apelido}@teste.local`, `Candidato ${apelido}`)
    const pessoa = await pessoaDe(usuario)
    const r = await chamar(
      usuario,
      `insert into public.pedidos_associacao (pessoa_id, titulo_id, igreja_id, igreja_informada, funcao, pastor_presidente,
         foto_caminho, comprovante_caminho, declara_principios_fe, declara_estatuto, consente_lgpd)
       values ($1, $2, $3, $4, 'Pastor auxiliar', false, $5, $6, true, true, true) returning id`,
      [pessoa, evangelista, igrejaDoPedido, igrejaDoPedido ? null : 'Igreja Informada Fictícia', `pessoas/${pessoa}/foto-1.jpg`, `pessoas/${pessoa}/comprovante-1.pdf`],
    )
    return { usuario, pessoa, pedido: (r.rows[0] as { id: string }).id }
  }
  const aprovarNaCarga = async (quem: string | null, pedido: string, igrejaEscolhida: string | null = null) =>
    (await chamar(quem, 'select public.aprovar_na_carga_inicial($1, $2) as numero', [pedido, igrejaEscolhida])).rows[0] as { numero: number }
  const numeroDe = async (pessoa: string) =>
    (await db.query<{ numero_registro: number }>('select numero_registro from public.associados where pessoa_id = $1', [pessoa])).rows[0]
      ?.numero_registro

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretária de Teste')
    presidencia = await criarUsuario(db, 'presidencia@teste.local', 'Presidência de Teste')
    tesouraria = await criarUsuario(db, 'tesouraria@teste.local', 'Tesouraria de Teste')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, presidencia, 'presidencia')
    await darPerfil(db, tesouraria, 'tesouraria')
    evangelista = (await db.query<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Evangelista'")).rows[0].id
    igreja = await novaIgreja('Igreja Fictícia da Carga')
    igrejaEmAnalise = await novaIgreja('Igreja Fictícia em Análise', 'em_analise', await pessoaDe(secretaria))
  })

  it('a numeração começa do 1: o banco novo não tem associado, e a falha não gasta número', async () => {
    const antes = await db.query<{ n: number }>('select count(*)::int as n from public.associados')
    assert.equal(antes.rows[0].n, 0, 'nenhuma lista antiga nas migrações')

    // o candidato só informou a igreja; a secretaria escolhe uma que ainda está em análise: trava antes de criar o associado
    const a = await pedidoEnviado('primeiro', null)
    await assert.rejects(aprovarNaCarga(secretaria, a.pedido, igrejaEmAnalise), rejeitaCom(BLOQUEADO_PELO_BANCO, /em análise/))
    assert.equal(await numeroDe(a.pessoa), undefined)

    // com a igreja cadastrada, o primeiro aprovado leva o nº 1, e o seguinte o 2
    assert.equal((await aprovarNaCarga(secretaria, a.pedido, igreja)).numero, 1)
    const b = await pedidoEnviado('segundo')
    assert.equal((await aprovarNaCarga(presidencia, b.pedido)).numero, 2)
    assert.equal(await numeroDe(b.pessoa), 2)
  })

  it('a data nasce em 10/12/2026; quem é do COMEP lê; só a presidência muda', async () => {
    const padrao = await db.query<{ padrao: string }>(
      `select column_default as padrao from information_schema.columns
       where table_schema = 'public' and table_name = 'config_carga_inicial' and column_name = 'termina_em'`,
    )
    assert.match(padrao.rows[0].padrao, /2026-12-10/)

    const lida = await chamar(tesouraria, 'select termina_em from public.config_carga_inicial')
    assert.equal(lida.rows.length, 1)
    await assert.rejects(chamar(null, 'select termina_em from public.config_carga_inicial'), erroComCodigo(SEM_PERMISSAO))

    const valor = async () => (await db.query<{ d: string }>("select to_char(termina_em, 'YYYY-MM-DD') as d from public.config_carga_inicial")).rows[0].d
    const antes = await valor()
    await chamar(secretaria, "update public.config_carga_inicial set termina_em = '2026-12-31'")
    await chamar(tesouraria, "update public.config_carga_inicial set termina_em = '2026-12-31'")
    assert.equal(await valor(), antes, 'a secretaria e a tesouraria não mudam a data')
    await chamar(presidencia, "update public.config_carga_inicial set termina_em = '2026-12-31'")
    assert.equal(await valor(), '2026-12-31')
    await mudarFim('2999-12-31')
  })

  it('um passo só: os itens aprovados, o aceite do diretor, o associado anterior ao sistema e o pedido fechado', async () => {
    const c = await pedidoEnviado('completo')
    const sec = await pessoaDe(secretaria)
    // um item já aprovado antes continua; os outros a aprovação confere de uma vez
    await chamar(presidencia, "select public.conferir_item_pedido($1, 'foto', true, null)", [c.pedido])
    const { numero } = await aprovarNaCarga(secretaria, c.pedido)
    assert.ok(numero > 0)

    const itens = await db.query<{ item: string; situacao: string; conferido_por: string }>(
      'select item, situacao, conferido_por from public.pedidos_associacao_itens where pedido_id = $1 order by item',
      [c.pedido],
    )
    assert.deepEqual(
      itens.rows.map((i) => [i.item, i.situacao, i.conferido_por === sec]),
      [
        ['comprovante', 'aprovado', true],
        ['dados_pessoais', 'aprovado', true],
        ['foto', 'aprovado', false],
        ['igreja_titulo', 'aprovado', true],
      ],
    )

    const pedido = await db.query<{ situacao: string; assembleia_data: string | null; aceite: boolean; decisao: boolean; associado_id: string }>(
      `select situacao, assembleia_data, aceite_diretor_por = $2 as aceite, decisao_por = $2 as decisao, associado_id
       from public.pedidos_associacao where id = $1`,
      [c.pedido, sec],
    )
    assert.deepEqual(
      { ...pedido.rows[0], associado_id: Boolean(pedido.rows[0].associado_id) },
      { situacao: 'aprovado', assembleia_data: null, aceite: true, decisao: true, associado_id: true },
    )

    const associado = await db.query<{ forma_admissao: string; hoje: boolean; situacao: string; numero_registro: number }>(
      `select forma_admissao, admitido_em = current_date as hoje, situacao, numero_registro
       from public.associados where pessoa_id = $1`,
      [c.pessoa],
    )
    assert.deepEqual(associado.rows[0], { forma_admissao: 'cadastro_inicial', hoje: true, situacao: 'ativo', numero_registro: numero })

    const vinculo = await db.query('select 1 from public.vinculos_igreja where pessoa_id = $1 and igreja_id = $2 and fim is null', [c.pessoa, igreja])
    assert.equal(vinculo.rows.length, 1)
    const titulo = await db.query('select 1 from public.titulos_pessoa where pessoa_id = $1 and titulo_id = $2', [c.pessoa, evangelista])
    assert.equal(titulo.rows.length, 1)
    const perfil = await db.query("select 1 from public.perfis_acesso where pessoa_id = $1 and perfil = 'ministro' and arquivado_em is null", [c.pessoa])
    assert.equal(perfil.rows.length, 1, 'ganha o perfil de ministro')
    const taxa = await db.query("select 1 from public.cobrancas where pessoa_id = $1 and tipo = 'inscricao'", [c.pessoa])
    assert.equal(taxa.rows.length, 0, 'o associado anterior ao sistema não paga a taxa de inscrição')
  })

  it('o pedido que já esperava a AGO também entra pela carga inicial, dentro da janela', async () => {
    const c = await pedidoEnviado('na-ago')
    for (const item of ['dados_pessoais', 'igreja_titulo', 'foto', 'comprovante'])
      await chamar(secretaria, 'select public.conferir_item_pedido($1, $2, true, null)', [c.pedido, item])
    await chamar(secretaria, "update public.pedidos_associacao set situacao = 'aguardando_assembleia' where id = $1", [c.pedido])
    await aprovarNaCarga(presidencia, c.pedido)
    const r = await db.query<{ forma_admissao: string }>('select forma_admissao from public.associados where pessoa_id = $1', [c.pessoa])
    assert.equal(r.rows[0].forma_admissao, 'cadastro_inicial')
  })

  it('o dia do fim ainda vale; no dia seguinte travam a aprovação direta e o "Cadastrar ministro", e a AGO continua', async () => {
    await fimRelativo(0)
    const noDia = await pedidoEnviado('no-dia')
    await aprovarNaCarga(secretaria, noDia.pedido)

    await fimRelativo(-1)
    const depois = await pedidoEnviado('depois')
    await assert.rejects(aprovarNaCarga(secretaria, depois.pedido), rejeitaCom(BLOQUEADO_PELO_BANCO, CARGA_FECHADA))
    await assert.rejects(
      chamar(secretaria, 'select public.cadastrar_associado($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)', [
        'Ministro Depois da Carga', null, '(94) 98888-1111', evangelista, null, igreja, null, null, null, null, false, false,
      ]),
      rejeitaCom(BLOQUEADO_PELO_BANCO, CARGA_FECHADA),
    )
    // nem pela tabela, com a forma do cadastro inicial
    await assert.rejects(
      chamar(secretaria, "insert into public.associados (pessoa_id, forma_admissao) values ($1, 'cadastro_inicial')", [depois.pessoa]),
      rejeitaCom(BLOQUEADO_PELO_BANCO, CARGA_FECHADA),
    )
    // o pedido segue pela AGO, como sempre
    for (const item of ['dados_pessoais', 'igreja_titulo', 'foto', 'comprovante'])
      await chamar(secretaria, 'select public.conferir_item_pedido($1, $2, true, null)', [depois.pedido, item])
    await chamar(secretaria, "update public.pedidos_associacao set situacao = 'aguardando_assembleia' where id = $1", [depois.pedido])
    await chamar(presidencia, "select public.aprovar_pedido($1, current_date, 'Ata fictícia')", [depois.pedido])
    const r = await db.query<{ forma_admissao: string }>('select forma_admissao from public.associados where pessoa_id = $1', [depois.pessoa])
    assert.equal(r.rows[0].forma_admissao, 'assembleia')
    await mudarFim('2999-12-31')
  })

  it('o pedido não fecha como aprovado sem a AGO, a não ser pela carga inicial', async () => {
    const c = await pedidoEnviado('sem-ago')
    for (const item of ['dados_pessoais', 'igreja_titulo', 'foto', 'comprovante'])
      await chamar(secretaria, 'select public.conferir_item_pedido($1, $2, true, null)', [c.pedido, item])
    await chamar(secretaria, "update public.pedidos_associacao set situacao = 'aguardando_assembleia' where id = $1", [c.pedido])
    await assert.rejects(
      chamar(secretaria, "update public.pedidos_associacao set situacao = 'aprovado' where id = $1", [c.pedido]),
      erroComCodigo(BLOQUEADO_PELO_BANCO),
    )
  })

  it('só a secretaria e a presidência; ninguém aprova o próprio pedido; item recusado trava', async () => {
    const c = await pedidoEnviado('outros')
    await assert.rejects(aprovarNaCarga(tesouraria, c.pedido), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(aprovarNaCarga(c.usuario, c.pedido), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(aprovarNaCarga(null, c.pedido), erroComCodigo(SEM_PERMISSAO))

    // a secretária que também fez pedido não aprova o dela
    const propria = await pedidoEnviado('propria')
    await darPerfil(db, propria.usuario, 'secretaria')
    await assert.rejects(aprovarNaCarga(propria.usuario, propria.pedido), rejeitaCom(SEM_PERMISSAO, /próprio pedido/))

    await chamar(secretaria, "select public.conferir_item_pedido($1, 'comprovante', false, 'Comprovante ilegível')", [c.pedido])
    await assert.rejects(aprovarNaCarga(secretaria, c.pedido), rejeitaCom(BLOQUEADO_PELO_BANCO, /recusado/))

    await assert.rejects(
      aprovarNaCarga(secretaria, '00000000-0000-4000-8000-000000000000'),
      rejeitaCom(BLOQUEADO_PELO_BANCO, /não encontrado/),
    )
    const aprovado = await pedidoEnviado('ja-aprovado')
    await aprovarNaCarga(secretaria, aprovado.pedido)
    await assert.rejects(aprovarNaCarga(secretaria, aprovado.pedido), rejeitaCom(BLOQUEADO_PELO_BANCO, /não está mais em análise/))
  })
})
