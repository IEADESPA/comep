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
  let ministro5: string
  let ministro6: string
  let ministro7: string
  let ministro8: string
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

  /** A mudança da igreja; a seguinte é sempre depois: no mesmo milissegundo (o relógio do PGlite), não haveria a mais nova (#256). */
  const mudar = async (quem: string, sql: string, params: unknown[]) => {
    const id = await valor<string>(quem, sql, params)
    await db.exec('do $$ begin while clock_timestamp() <= now() loop null; end loop; end $$')
    return id
  }
  const suspender = (quem: string, de: string, motivo: string) => mudar(quem, 'select public.igreja_suspender_titulo($1, $2) as v', [de, motivo])
  const devolver = (quem: string, de: string) => mudar(quem, 'select public.igreja_devolver_titulo($1, null) as v', [de])
  const desfazer = (quem: string, id: string, motivo: string) =>
    chamar(quem, 'select public.desfazer_mudanca_igreja($1, $2)', [id, motivo])
  /** A igreja muda o título (Minha igreja › Ministros): a linha nova entra, e a antiga fica (não se arquiva). */
  const mudarTitulo = (quem: string, de: string, t: string) =>
    mudar(quem, "select public.igreja_mudar_titulo($1, $2, '2025-03-01', null) as v", [de, t])
  /** Desarquivar (ou arquivar) uma linha de título pela API, como a ficha poderia mandar. */
  const arquivarLinha = (quem: string, id: string, arquivar: boolean) =>
    chamar(quem, `update public.titulos_pessoa set arquivado_em = ${arquivar ? 'now()' : 'null'} where id = $1`, [id])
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
  const linhaDoTitulo = async (de: string, t: string) =>
    (await um<{ id: string }>('select id from public.titulos_pessoa where pessoa_id = $1 and titulo_id = $2', [de, titulo[t]])).id
  const vigentes = async (de: string) =>
    (await um<{ n: number }>('select count(*)::int as n from public.titulos_pessoa where pessoa_id = $1 and arquivado_em is null', [de])).n
  const quantasLinhas = async (de: string) =>
    (await um<{ n: number }>('select count(*)::int as n from public.titulos_pessoa where pessoa_id = $1', [de])).n

  let titulosDeAntes = 0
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
    // O título de antes do sistema, com a data de criação dele (um minuto depois do ministro anterior): no PGlite o
    // relógio anda de milissegundo em milissegundo, e uma linha nova gravada no comando seguinte poderia nascer no
    // mesmo instante que esta (e o banco a recusaria, porque o mesmo ministro não tem duas linhas vivas no mesmo
    // instante). Os instantes dos testes ficam só os que cada teste escolhe.
    titulosDeAntes += 1
    await db.query(
      "insert into public.titulos_pessoa (pessoa_id, titulo_id, criado_em) values ($1, $2, timestamptz '2021-06-01 09:00-03' + $3 * interval '1 minute')",
      [pessoa[u], titulo[tituloInicial], titulosDeAntes],
    )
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
    ministro5 = await usuarioAssociado('m5@teste.local', 'Pb. Tiago Fictício', false)
    ministro6 = await usuarioAssociado('m6@teste.local', 'Pb. Elias Fictício', false)
    ministro7 = await usuarioAssociado('m7@teste.local', 'Pb. Josué Fictício', false)
    ministro8 = await usuarioAssociado('m8@teste.local', 'Pb. Gideão Fictício', false)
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

  // O ministro com mais de uma linha de título (portão do ramo, I-1 e I-2, 28/11/2026): quando a igreja muda o título,
  // a linha antiga fica sem arquivar; quando a secretaria desfaz a mudança, a linha nova fica arquivada. O título que
  // vale é sempre a linha mais nova sem arquivar, e a suspensão é a dela.

  it('com duas linhas sem arquivar e a mais nova suspensa: a ficha não registra outro título, não arquiva a antiga e mostra a suspensão', async () => {
    await mudarTitulo(pastorA, pessoa[ministro5], titulo.Evangelista)
    await suspender(pastorA, pessoa[ministro5], 'Motivo fictício da linha nova.')
    assert.equal(await vigentes(pessoa[ministro5]), 2)
    assert.deepEqual(await linhaAtual(pessoa[ministro5]).then(({ nome, suspenso }) => ({ nome, suspenso })), {
      nome: 'Evangelista',
      suspenso: true,
    })

    await assert.rejects(registrarPelaFicha(secretaria, pessoa[ministro5], titulo['Pastor(a)']), erroComCodigo(BLOQUEADO_PELO_BANCO))
    // a linha antiga também não se arquiva enquanto durar a suspensão (o Desfazer do título depende dela)
    await assert.rejects(arquivarLinha(secretaria, await linhaDoTitulo(pessoa[ministro5], 'Presbítero'), true), erroComCodigo(BLOQUEADO_PELO_BANCO))
    assert.equal(await vigentes(pessoa[ministro5]), 2)
    assert.equal(await suspenso(pessoa[ministro5]), true)

    const s = await suspensaoNaFicha(secretaria, pessoa[ministro5])
    assert.equal(s?.motivo, 'Motivo fictício da linha nova.')
  })

  it('desarquivar pela API a linha mais nova não tira a suspensão da linha que vale; o título novo também não entra', async () => {
    // Presbítero → Evangelista pela igreja; a secretaria desfaz (a linha do Evangelista fica arquivada); a igreja
    // suspende o Presbítero, que voltou a valer
    const mudanca = await mudarTitulo(pastorA, pessoa[ministro6], titulo.Evangelista)
    await desfazer(secretaria, mudanca, 'O título não foi aprovado pela diretoria do COMEP.')
    await suspender(pastorA, pessoa[ministro6], 'Motivo fictício da linha antiga.')
    const evangelista = await linhaDoTitulo(pessoa[ministro6], 'Evangelista')
    const presbitero = await linhaDoTitulo(pessoa[ministro6], 'Presbítero')
    assert.deepEqual(await linhaAtual(pessoa[ministro6]), { id: presbitero, nome: 'Presbítero', suspenso: true })

    for (const quem of [secretaria, presidencia]) {
      await assert.rejects(arquivarLinha(quem, evangelista, false), erroComCodigo(BLOQUEADO_PELO_BANCO))
      await assert.rejects(registrarPelaFicha(quem, pessoa[ministro6], titulo['Pastor(a)']), erroComCodigo(BLOQUEADO_PELO_BANCO))
      await assert.rejects(arquivarLinha(quem, presbitero, true), erroComCodigo(BLOQUEADO_PELO_BANCO))
    }
    // as colunas que mudariam o título que vale nem chegam à API
    await assert.rejects(chamar(secretaria, 'update public.titulos_pessoa set titulo_id = $2 where id = $1', [presbitero, titulo['Pastor(a)']]), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(chamar(secretaria, "update public.titulos_pessoa set criado_em = now() + interval '1 day' where id = $1", [evangelista]), erroComCodigo(SEM_PERMISSAO))
    await assert.rejects(chamar(secretaria, 'update public.titulos_pessoa set suspenso_em = null, suspenso_por = null where id = $1', [presbitero]), erroComCodigo(SEM_PERMISSAO))
    // e nem o dono das tabelas (uma função nova, um script) muda a pessoa, o título ou a data de criação de uma linha dele
    await assert.rejects(db.query('update public.titulos_pessoa set pessoa_id = $2 where id = $1', [evangelista, pessoa[ministro3]]), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(db.query('update public.titulos_pessoa set titulo_id = $2 where id = $1', [evangelista, titulo['Pastor(a)']]), erroComCodigo(BLOQUEADO_PELO_BANCO))
    await assert.rejects(db.query("update public.titulos_pessoa set criado_em = now() + interval '1 day' where id = $1", [evangelista]), erroComCodigo(BLOQUEADO_PELO_BANCO))

    assert.deepEqual(await linhaAtual(pessoa[ministro6]), { id: presbitero, nome: 'Presbítero', suspenso: true })
    assert.equal(await suspenso(pessoa[ministro6]), true)
    assert.equal((await suspensaoNaFicha(secretaria, pessoa[ministro6]))?.motivo, 'Motivo fictício da linha antiga.')

    // devolvido o título pela igreja, a secretaria volta a mexer nas linhas como sempre
    await devolver(pastorA, pessoa[ministro6])
    await arquivarLinha(secretaria, evangelista, false)
    assert.equal((await linhaAtual(pessoa[ministro6])).nome, 'Evangelista')
  })

  it('a ficha mostra o motivo da suspensão que vale: a devolução desfeita traz de volta a primeira suspensão, com o motivo dela', async () => {
    await suspender(pastorA, pessoa[ministro7], 'Primeiro motivo fictício.')
    const devolucao = await devolver(pastorA, pessoa[ministro7])
    const segunda = await suspender(pastorA, pessoa[ministro7], 'Segundo motivo fictício.')
    await desfazer(secretaria, segunda, 'A segunda suspensão foi lançada por engano.')
    await desfazer(secretaria, devolucao, 'A igreja não tinha devolvido o título.')
    assert.equal(await suspenso(pessoa[ministro7]), true)

    const s = await suspensaoNaFicha(presidencia, pessoa[ministro7])
    assert.equal(s?.motivo, 'Primeiro motivo fictício.')
    assert.equal(s?.quem, 'Pr. André Fictício (preside a Igreja Fictícia Vida Nova)')
  })

  it('a suspensão só se põe no título que vale: na linha que já não vale, o banco recusa', async () => {
    const antiga = (await linhaAtual(pessoa[ministro8])).id
    await registrarPelaFicha(secretaria, pessoa[ministro8], titulo.Evangelista)
    // o mesmo UPDATE que a igreja faz ao suspender (a função da igreja roda como o dono das tabelas)
    const msg = await mensagemDoErro(
      db.query('update public.titulos_pessoa set suspenso_em = now(), suspenso_por = $2 where id = $1', [antiga, pessoa[pastorA]]),
    )
    assert.ok(msg.startsWith(`${BLOQUEADO_PELO_BANCO}:`), msg)
    assert.match(msg, /acabou de mudar/)
    assert.equal(await suspenso(pessoa[ministro8]), false)
  })

  it('as permissões ficam presas: o visitante não lê a suspensão, e nenhuma função dela fica aberta a todos', async () => {
    const pode = async (papel: string, funcao: string) =>
      (await um<{ v: boolean }>("select has_function_privilege($1, $2, 'execute') as v", [papel, funcao])).v
    assert.equal(await pode('anon', 'public.suspensao_do_titulo(uuid)'), false)
    assert.equal(await pode('anon', 'interno.suspensao_do_titulo(uuid)'), false)
    assert.equal(await pode('anon', 'interno.titulo_suspenso_nao_muda()'), false)
    assert.equal(await pode('authenticated', 'interno.titulo_suspenso_nao_muda()'), false)
    // a ficha (quem tem login) chama a pública, que chama a interna: as duas abertas só para quem tem login
    assert.equal(await pode('authenticated', 'public.suspensao_do_titulo(uuid)'), true)
    assert.equal(await pode('authenticated', 'interno.suspensao_do_titulo(uuid)'), true)
    const abertasATodos = await db.query(
      `select p.oid::regprocedure::text as funcao
       from pg_proc p cross join lateral aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
       where p.oid in ('public.suspensao_do_titulo(uuid)'::regprocedure, 'interno.suspensao_do_titulo(uuid)'::regprocedure,
                       'interno.titulo_suspenso_nao_muda()'::regprocedure)
         and a.grantee = 0 and a.privilege_type = 'EXECUTE'`,
    )
    assert.deepEqual(abertasATodos.rows, [])
    // o gatilho e a leitura da ficha rodam como o dono das tabelas (enxergam todas as linhas do ministro, mesmo de quem
    // não as vê), com o caminho de busca vazio
    const comoDono = await db.query<{ funcao: string; dono: boolean; caminho: string[] | null }>(
      `select p.oid::regprocedure::text as funcao, p.prosecdef as dono, p.proconfig as caminho
       from pg_proc p
       where p.oid in ('interno.titulo_suspenso_nao_muda()'::regprocedure, 'interno.suspensao_do_titulo(uuid)'::regprocedure)
       order by 1`,
    )
    assert.deepEqual(comoDono.rows, [
      { funcao: 'interno.suspensao_do_titulo(uuid)', dono: true, caminho: ['search_path=""'] },
      { funcao: 'interno.titulo_suspenso_nao_muda()', dono: true, caminho: ['search_path=""'] },
    ])
  })

  // A linha que vale é a mais nova sem arquivar (`order by criado_em desc`, em todo lugar). A `criado_em` é a hora da
  // transação: duas linhas gravadas juntas empatariam, e a escolha entre elas mudaria de uma consulta para a outra (a
  // suspensão cairia numa e a outra passaria a valer). Por isso duas linhas vivas do mesmo ministro não nascem juntas
  // (reconferência do ramo, R-2, 28/11/2026).

  it('duas linhas de título vivas do mesmo ministro não nascem no mesmo instante, nas duas ordens: a linha que vale é uma só, e a suspensão pega nela', async () => {
    let n = 0
    for (const [primeiro, segundo] of [['Evangelista', 'Pastor(a)'], ['Pastor(a)', 'Evangelista']]) {
      n += 1
      const m = await usuarioAssociado(`gemeo${n}@teste.local`, `Pb. Gêmeo ${n} Fictício`, false)
      const de = pessoa[m]
      // a secretaria manda as duas linhas num só pedido à API (a tela manda uma por vez)
      await assert.rejects(
        chamar(secretaria, 'insert into public.titulos_pessoa (pessoa_id, titulo_id) values ($1, $2), ($1, $3)', [de, titulo[primeiro], titulo[segundo]]),
        erroComCodigo('23505'),
      )
      // nem o dono das tabelas, em dois INSERTs da mesma transação
      await assert.rejects(
        db.transaction(async (tx) => {
          await tx.query('insert into public.titulos_pessoa (pessoa_id, titulo_id) values ($1, $2)', [de, titulo[primeiro]])
          await tx.query('insert into public.titulos_pessoa (pessoa_id, titulo_id) values ($1, $2)', [de, titulo[segundo]])
        }),
        erroComCodigo('23505'),
      )
      assert.equal(await vigentes(de), 1)
      // uma por vez, como a tela faz, entra; e a suspensão da igreja pega na linha que vale
      await registrarPelaFicha(secretaria, de, titulo[segundo])
      await suspender(pastorA, de, 'Motivo fictício do gêmeo.')
      assert.equal(await suspenso(de), true)
      assert.equal((await linhaAtual(de)).nome, segundo)
      assert.equal((await suspensaoNaFicha(secretaria, de))?.motivo, 'Motivo fictício do gêmeo.')
      await devolver(pastorA, de)
      assert.equal(await suspenso(de), false)
    }
  })

  it('a linha arquivada que nasceu junto com a que vale não volta a valer: desarquivar a gêmea é recusado', async () => {
    const m = await usuarioAssociado('gemeo3@teste.local', 'Pb. Gêmeo 3 Fictício', false)
    const de = pessoa[m]
    // o dono das tabelas grava as duas juntas (no mesmo comando: o mesmo instante), uma já arquivada. Só uma nasce
    // viva no instante (a inicial, Presbítero, é de antes): entra
    await db.query(
      'insert into public.titulos_pessoa (pessoa_id, titulo_id, arquivado_em) values ($1, $2, null), ($1, $3, now())',
      [de, titulo.Evangelista, titulo['Pastor(a)']],
    )
    assert.equal((await linhaAtual(de)).nome, 'Evangelista')
    await assert.rejects(arquivarLinha(secretaria, await linhaDoTitulo(de, 'Pastor(a)'), false), erroComCodigo('23505'))
    assert.equal(await vigentes(de), 2) // a inicial (Presbítero, de antes) e o Evangelista

    // a regra é por ministro: dois ministros diferentes recebem o título no mesmo comando (o mesmo instante), como sempre
    const umGemeo = await usuarioAssociado('gemeo4@teste.local', 'Pb. Gêmeo 4 Fictício', false)
    const outro = await usuarioAssociado('gemeo5@teste.local', 'Pb. Gêmeo 5 Fictício', false)
    await db.query('insert into public.titulos_pessoa (pessoa_id, titulo_id) values ($1, $3), ($2, $3)', [pessoa[umGemeo], pessoa[outro], titulo['Pastor(a)']])
    assert.equal((await linhaAtual(pessoa[umGemeo])).nome, 'Pastor(a)')
    assert.equal((await linhaAtual(pessoa[outro])).nome, 'Pastor(a)')
  })

  it('o dono das tabelas não suspende e arquiva a linha no mesmo comando, nem leva uma linha para quem está suspenso', async () => {
    const livre = await usuarioAssociado('livre@teste.local', 'Pb. Livre Fictício', false)
    const preso = await usuarioAssociado('preso@teste.local', 'Pb. Preso Fictício', false)
    await suspender(pastorA, pessoa[preso], 'Motivo fictício.')
    const daLivre = (await linhaAtual(pessoa[livre])).id

    // suspender e arquivar juntos: a suspensão ficaria numa linha que não vale
    const msg = await mensagemDoErro(
      db.query('update public.titulos_pessoa set suspenso_em = now(), suspenso_por = $2, arquivado_em = now() where id = $1', [daLivre, pessoa[pastorA]]),
    )
    assert.ok(msg.startsWith(`${BLOQUEADO_PELO_BANCO}:`), msg)
    assert.match(msg, /acabou de mudar/)
    assert.equal(await suspenso(pessoa[livre]), false)

    // levar a linha de quem está livre para quem está suspenso: a linha nova passaria a valer, sem a suspensão
    await assert.rejects(
      db.query('update public.titulos_pessoa set pessoa_id = $2 where id = $1', [daLivre, pessoa[preso]]),
      erroComCodigo(BLOQUEADO_PELO_BANCO),
    )
    assert.equal(await suspenso(pessoa[preso]), true)
  })
})
