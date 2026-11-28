// O título suspenso pela igreja não some pela ficha do ministro (I-A do portão da integração, 28/11/2026). A igreja
// suspende o título; a secretaria (ou a presidência) do COMEP, na ficha, usava "Registrar novo título": a linha nova
// entrava sem a suspensão, e ela sumia sem motivo e sem a igreja saber (a credencial, a devolução e o mandato passavam
// a ver o título sem suspensão). Agora a tabela recusa o título novo, e o arquivamento da linha suspensa, enquanto
// durar a suspensão. Ela só acaba pelo caminho próprio: a igreja devolve o título, ou a secretaria do COMEP desfaz a
// suspensão em Ministros › Mudanças das igrejas, com o motivo (PROJETO.md, "A igreja muda direto os dados dos
// ministros dela"). A ficha mostra a suspensão (quando, quem e o motivo, que só o COMEP lê). Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const BLOQUEADO_PELO_BANCO = 'P0001'
const NAO_EXISTE = '00000000-0000-4000-8000-000000000000'

describe('O título suspenso pela igreja não some pela ficha do ministro (I-A, 28/11/2026)', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let tesouraria: string
  let pastorA: string
  let ministro1: string
  let ministro2: string
  let ministro3: string
  let ministro4: string
  const pessoa: Record<string, string> = {}
  let igrejaA: string
  const titulo: Record<string, string> = {}

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const valor = async <T>(quem: string | null, sql: string, params: unknown[] = []) =>
    ((await chamar(quem, sql, params)).rows[0] as { v: T }).v
  const mensagemDoErro = (p: Promise<unknown>) =>
    p.then(
      () => assert.fail('devia recusar'),
      (e: { code?: string; message?: string }) => `${e.code}: ${e.message}`,
    )

  const suspender = (quem: string, de: string, motivo: string) =>
    valor<string>(quem, 'select public.igreja_suspender_titulo($1, $2) as v', [de, motivo])
  const devolver = (quem: string, de: string) => valor<string>(quem, 'select public.igreja_devolver_titulo($1, null) as v', [de])
  const desfazer = (quem: string, id: string, motivo: string) =>
    chamar(quem, 'select public.desfazer_mudanca_igreja($1, $2)', [id, motivo])
  /** O que a ficha faz em "Registrar novo título" (src/dados/associados.ts, registrarTitulo): o INSERT direto, pela RLS. */
  const registrarPelaFicha = (quem: string, de: string, t: string, desde: string | null = '2026-11-20') =>
    chamar(quem, 'insert into public.titulos_pessoa (pessoa_id, titulo_id, desde) values ($1, $2, $3)', [de, t, desde])
  const suspensaoNaFicha = (quem: string | null, de: string | null) =>
    valor<{ em: string; quem: string; motivo: string | null } | null>(quem, 'select public.suspensao_do_titulo($1) as v', [de])

  const suspenso = async (de: string) => (await um<{ v: boolean }>('select interno.titulo_suspenso($1) as v', [de])).v
  const linhaAtual = (de: string) =>
    um<{ id: string; nome: string; suspenso: boolean }>(
      `select tp.id, tm.nome, tp.suspenso_em is not null as suspenso
       from public.titulos_pessoa tp join public.titulos_ministeriais tm on tm.id = tp.titulo_id
       where tp.pessoa_id = $1 and tp.arquivado_em is null order by tp.criado_em desc limit 1`,
      [de],
    )
  const quantasLinhas = async (de: string) =>
    (await um<{ n: number }>('select count(*)::int as n from public.titulos_pessoa where pessoa_id = $1', [de])).n

  async function usuarioAssociado(email: string, nome: string, presidente: boolean, tituloInicial = 'Presbítero') {
    const u = await criarUsuario(db, email, nome)
    pessoa[u] = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [u])).id
    await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa[u]])
    await db.query("insert into public.vinculos_igreja (pessoa_id, igreja_id, pastor_presidente, funcao, inicio) values ($1, $2, $3, $4, '2020-01-01')", [
      pessoa[u],
      igrejaA,
      presidente,
      presidente ? null : 'Dirigente de congregação',
    ])
    await db.query('insert into public.titulos_pessoa (pessoa_id, titulo_id) values ($1, $2)', [pessoa[u], titulo[tituloInicial]])
    return u
  }

  before(async () => {
    db = await criarBanco()
    for (const nome of ['Presbítero', 'Evangelista', 'Pastor(a)']) {
      titulo[nome] = (await um<{ id: string }>('select id from public.titulos_ministeriais where nome = $1', [nome])).id
    }
    igrejaA = (await um<{ id: string }>("insert into public.igrejas (nome) values ('Igreja Fictícia Vida Nova') returning id")).id
    pastorA = await usuarioAssociado('pa@teste.local', 'Pr. André Fictício', true, 'Pastor(a)')
    ministro1 = await usuarioAssociado('m1@teste.local', 'Pb. Natan Fictício', false)
    ministro2 = await usuarioAssociado('m2@teste.local', 'Ev. Caleb Fictício', false, 'Evangelista')
    ministro3 = await usuarioAssociado('m3@teste.local', 'Pb. Lucas Fictício', false)
    ministro4 = await usuarioAssociado('m4@teste.local', 'Pb. Simão Fictício', false)
    secretaria = await criarUsuario(db, 'sec@teste.local', 'Ir. Rute Fictícia')
    await darPerfil(db, secretaria, 'secretaria')
    presidencia = await criarUsuario(db, 'pres@teste.local', 'Presidência Fictícia')
    await darPerfil(db, presidencia, 'presidencia')
    tesouraria = await criarUsuario(db, 'tes@teste.local', 'Tesouraria Fictícia')
    await darPerfil(db, tesouraria, 'tesouraria')
  })

  it('a secretaria e a presidência não registram título novo pela ficha enquanto ele está suspenso: a suspensão fica', async () => {
    await suspender(pastorA, pessoa[ministro1], 'Disciplina aplicada pela igreja em 20/11.')
    assert.equal(await suspenso(pessoa[ministro1]), true)
    const antes = await quantasLinhas(pessoa[ministro1])

    const daSecretaria = await mensagemDoErro(registrarPelaFicha(secretaria, pessoa[ministro1], titulo.Evangelista))
    assert.ok(daSecretaria.startsWith(`${BLOQUEADO_PELO_BANCO}:`), daSecretaria)
    assert.match(daSecretaria, /suspenso pela igreja/)
    assert.match(daSecretaria, /Mudanças das igrejas/)
    await assert.rejects(registrarPelaFicha(presidencia, pessoa[ministro1], titulo['Pastor(a)']), erroComCodigo(BLOQUEADO_PELO_BANCO))

    // nada entrou: o título é o mesmo, suspenso; a credencial e o mandato continuam vendo a suspensão
    assert.equal(await quantasLinhas(pessoa[ministro1]), antes)
    assert.deepEqual(await linhaAtual(pessoa[ministro1]).then(({ nome, suspenso }) => ({ nome, suspenso })), {
      nome: 'Presbítero',
      suspenso: true,
    })
    assert.equal(await suspenso(pessoa[ministro1]), true)
  })

  it('arquivar a linha do título suspenso também é recusado (a suspensão sumiria do mesmo jeito); corrigir a data, não', async () => {
    const { id } = await linhaAtual(pessoa[ministro1])
    await assert.rejects(
      chamar(secretaria, 'update public.titulos_pessoa set arquivado_em = now() where id = $1', [id]),
      erroComCodigo(BLOQUEADO_PELO_BANCO),
    )
    assert.equal(await suspenso(pessoa[ministro1]), true)
    // a data da consagração não mexe na suspensão: continua como antes
    await chamar(secretaria, "update public.titulos_pessoa set desde = '2019-05-10' where id = $1", [id])
    assert.equal(await suspenso(pessoa[ministro1]), true)
  })

  it('pelo caminho próprio: a secretaria desfaz a suspensão, com o motivo, e então registra o título novo', async () => {
    const mudanca = (await um<{ id: string }>(
      "select id from public.mudancas_igreja where pessoa_id = $1 and campo = 'suspensao' and desfeita_em is null",
      [pessoa[ministro1]],
    )).id
    await desfazer(secretaria, mudanca, 'A disciplina foi revista pela diretoria do COMEP.')
    assert.equal(await suspenso(pessoa[ministro1]), false)
    await registrarPelaFicha(secretaria, pessoa[ministro1], titulo.Evangelista)
    assert.deepEqual(await linhaAtual(pessoa[ministro1]).then(({ nome, suspenso }) => ({ nome, suspenso })), {
      nome: 'Evangelista',
      suspenso: false,
    })
  })

  it('pelo caminho próprio: a igreja devolve o título, e então a ficha registra o título novo', async () => {
    await suspender(pastorA, pessoa[ministro2], 'Afastado por decisão do ministério local.')
    await assert.rejects(registrarPelaFicha(secretaria, pessoa[ministro2], titulo['Pastor(a)']), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await devolver(pastorA, pessoa[ministro2])
    await registrarPelaFicha(secretaria, pessoa[ministro2], titulo['Pastor(a)'])
    assert.equal((await linhaAtual(pessoa[ministro2])).nome, 'Pastor(a)')
  })

  it('quem não está suspenso troca de título pela ficha como sempre, e a pessoa sem título recebe o primeiro', async () => {
    await registrarPelaFicha(presidencia, pessoa[ministro3], titulo.Evangelista)
    assert.equal((await linhaAtual(pessoa[ministro3])).nome, 'Evangelista')
    const semTitulo = await criarUsuario(db, 'st@teste.local', 'Ir. Sem Título Fictício')
    const semTituloPessoa = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [semTitulo])).id
    await registrarPelaFicha(secretaria, semTituloPessoa, titulo.Presbítero)
    assert.equal((await linhaAtual(semTituloPessoa)).nome, 'Presbítero')
  })

  it('a ficha lê a suspensão: quando, quem suspendeu e o motivo (que só o COMEP lê); sem suspensão, nada', async () => {
    await suspender(pastorA, pessoa[ministro4], 'Motivo fictício, só para o COMEP.')
    const { suspenso_em } = await um<{ suspenso_em: string }>(
      'select suspenso_em::text from public.titulos_pessoa where pessoa_id = $1 and arquivado_em is null order by criado_em desc limit 1',
      [pessoa[ministro4]],
    )
    for (const quem of [secretaria, presidencia]) {
      const s = await suspensaoNaFicha(quem, pessoa[ministro4])
      assert.ok(s, 'devia mostrar a suspensão')
      assert.equal(new Date(s.em).getTime(), new Date(suspenso_em).getTime())
      assert.equal(s.quem, 'Pr. André Fictício (preside a Igreja Fictícia Vida Nova)')
      assert.equal(s.motivo, 'Motivo fictício, só para o COMEP.')
    }
    assert.equal(await suspensaoNaFicha(secretaria, pessoa[ministro3]), null)
    assert.equal(await suspensaoNaFicha(secretaria, NAO_EXISTE), null)
    assert.equal(await suspensaoNaFicha(secretaria, null), null)
  })

  it('quem não pode ler a suspensão na ficha recebe o mesmo erro, exista ou não o ministro: o próprio, quem preside, a tesouraria e o visitante', async () => {
    const doProprio = await mensagemDoErro(suspensaoNaFicha(ministro4, pessoa[ministro4]))
    assert.ok(doProprio.startsWith(`${SEM_PERMISSAO}:`), doProprio)
    assert.equal(await mensagemDoErro(suspensaoNaFicha(ministro4, NAO_EXISTE)), doProprio)
    assert.equal(await mensagemDoErro(suspensaoNaFicha(pastorA, pessoa[ministro4])), doProprio)
    assert.equal(await mensagemDoErro(suspensaoNaFicha(pastorA, NAO_EXISTE)), doProprio)
    assert.equal(await mensagemDoErro(suspensaoNaFicha(tesouraria, pessoa[ministro4])), doProprio)
    await assert.rejects(suspensaoNaFicha(null, pessoa[ministro4]), erroComCodigo(SEM_PERMISSAO))
  })
})
