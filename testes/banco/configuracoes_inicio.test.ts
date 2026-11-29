// Configurações em cartões (configuracoes-2, 32.2, rodada 38, aprovada em 27/11/2026): o nome e a sigla do COMEP nos
// Dados do COMEP, e quantos usam cada item de As listas (os títulos de ministro e os bairros).
// Migração: supabase/migrations/20261128210000_configuracoes_nome_e_listas.sql. Dados fictícios.
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const RECUSADO = 'P0001'

describe('Configurações › Dados do COMEP: o nome e a sigla', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let tesouraria: string
  let ministro: string

  const linha = async () =>
    (await db.query<{ nome: string; sigla: string }>('select nome, sigla from public.dados_comep')).rows[0]

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Ir. Rute Fictícia')
    presidencia = await criarUsuario(db, 'presidencia@teste.local', 'Pr. Paulo Fictício')
    tesouraria = await criarUsuario(db, 'tesouraria@teste.local', 'Ir. Marta Fictícia')
    ministro = await criarUsuario(db, 'ministro@teste.local', 'Ev. Tiago Fictício')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, presidencia, 'presidencia')
    await darPerfil(db, tesouraria, 'tesouraria')
    await darPerfil(db, ministro, 'ministro')
  })

  it('começa com o nome e a sigla de hoje, que o visitante lê', async () => {
    const r = await como(db, null, () =>
      db.query<{ nome: string; sigla: string }>('select nome, sigla from public.dados_comep'),
    )
    assert.deepEqual(r.rows, [{ nome: 'Conselho de Ministros Evangélicos de Parauapebas', sigla: 'COMEP' }])
  })

  it('a secretaria e a presidência mudam; a tesouraria, o ministro e o visitante, não', async () => {
    for (const [quem, nome] of [
      [secretaria, 'Conselho de Ministros Evangélicos de Parauapebas (fictício)'],
      [presidencia, 'Conselho de Ministros Evangélicos de Parauapebas'],
    ]) {
      const r = await como(db, quem, () => db.query('update public.dados_comep set nome = $1', [nome]))
      assert.equal(r.affectedRows, 1)
    }
    for (const quem of [tesouraria, ministro]) {
      const r = await como(db, quem, () => db.query("update public.dados_comep set sigla = 'XYZ'"))
      assert.equal(r.affectedRows, 0)
    }
    await assert.rejects(
      como(db, null, () => db.query("update public.dados_comep set sigla = 'XYZ'")),
      erroComCodigo(SEM_PERMISSAO),
    )
    assert.equal((await linha()).sigla, 'COMEP')
  })

  it('guarda o nome e a sigla limpos: sem o que não aparece e sem os espaços sobrando', async () => {
    await como(db, secretaria, () =>
      db.query('update public.dados_comep set nome = $1, sigla = $2', [
        '  Conselho​ de  Ministros Evangélicos de Parauapebas⁠ ',
        '﻿CO‍MEP ',
      ]),
    )
    assert.deepEqual(await linha(), { nome: 'Conselho de Ministros Evangélicos de Parauapebas', sigla: 'COMEP' })
  })

  it('não aceita o nome nem a sigla vazios (nem só com o que não aparece), curtos ou compridos demais', async () => {
    for (const [campo, valor] of [
      ['nome', ''],
      ['nome', '​​​​'],
      ['nome', 'CM'],
      ['nome', 'C'.repeat(121)],
      ['sigla', ' '],
      ['sigla', '⁠​'],
      ['sigla', 'C'],
      ['sigla', 'C'.repeat(21)],
    ]) {
      await assert.rejects(
        como(db, secretaria, () => db.query(`update public.dados_comep set ${campo} = $1`, [valor])),
        erroComCodigo(RECUSADO),
        `${campo} = ${JSON.stringify(valor)} devia ser recusado`,
      )
    }
    await assert.rejects(
      como(db, secretaria, () => db.query('update public.dados_comep set nome = null')),
      erroComCodigo(RECUSADO),
    )
    assert.deepEqual(await linha(), { nome: 'Conselho de Ministros Evangélicos de Parauapebas', sigla: 'COMEP' })
  })

  it('a mudança do nome fica na auditoria', async () => {
    await como(db, presidencia, () =>
      db.query("update public.dados_comep set nome = 'Conselho de Ministros Evangélicos de Parauapebas - PA'"),
    )
    const r = await db.query<{ antes: string; depois: string }>(
      `select dados_antes ->> 'nome' as antes, dados_depois ->> 'nome' as depois
       from public.auditoria where tabela = 'dados_comep' order by id desc limit 1`,
    )
    assert.deepEqual(r.rows[0], {
      antes: 'Conselho de Ministros Evangélicos de Parauapebas',
      depois: 'Conselho de Ministros Evangélicos de Parauapebas - PA',
    })
  })
})

describe('Configurações › As listas: quantos usam cada título e cada bairro', () => {
  let db: PGlite
  let secretaria: string
  let presidencia: string
  let tesouraria: string
  let administrador: string
  let conselheiro: string
  let ministro: string
  let semPerfil: string
  let evangelista: string
  let presbitero: string
  let missionaria: string
  let centro: string
  let rioVerde: string
  let liberdade: string

  type Uso = { lista: string; id: string; usos: number }

  async function uso(quem: string): Promise<Map<string, number>> {
    const r = await como(db, quem, () => db.query<Uso>('select lista, id, usos from public.uso_das_listas()'))
    return new Map(r.rows.map((l) => [`${l.lista}:${l.id}`, l.usos]))
  }

  async function id(sql: string, valores: unknown[] = []): Promise<string> {
    return (await db.query<{ id: string }>(sql, valores)).rows[0].id
  }

  /** Um ministro fictício com o título (o atual é o último registrado). */
  async function ministroCom(nome: string, titulos: string[], situacao = 'ativo', arquivado = false): Promise<void> {
    const pessoa = await id('insert into public.pessoas (nome) values ($1) returning id', [nome])
    await db.query(
      `insert into public.associados (pessoa_id, forma_admissao, admitido_em, situacao, arquivado_em)
       values ($1, 'cadastro_inicial', '2021-06-01', $2::public.situacao_associado, $3)`,
      [pessoa, situacao, arquivado ? new Date().toISOString() : null],
    )
    for (const [i, titulo] of titulos.entries()) {
      await db.query(
        `insert into public.titulos_pessoa (pessoa_id, titulo_id, criado_em) values ($1, $2, now() + make_interval(secs => $3))`,
        [pessoa, titulo, i],
      )
    }
  }

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Ir. Rute Fictícia')
    presidencia = await criarUsuario(db, 'presidencia@teste.local', 'Pr. Paulo Fictício')
    tesouraria = await criarUsuario(db, 'tesouraria@teste.local', 'Ir. Marta Fictícia')
    administrador = await criarUsuario(db, 'admin@teste.local', 'Administrador Fictício')
    conselheiro = await criarUsuario(db, 'conselho@teste.local', 'Pb. Lucas Fictício')
    ministro = await criarUsuario(db, 'ministro@teste.local', 'Ev. Tiago Fictício')
    // quem entra no sistema e ainda não tem perfil nenhum
    semPerfil = await criarUsuario(db, 'semperfil@teste.local', 'Ir. Joana Fictícia')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, presidencia, 'presidencia')
    await darPerfil(db, tesouraria, 'tesouraria')
    await darPerfil(db, administrador, 'admin_tecnico')
    await darPerfil(db, conselheiro, 'conselho_fiscal')
    await darPerfil(db, ministro, 'ministro')

    evangelista = await id("insert into public.titulos_ministeriais (nome, ordem) values ('Evangelista Fictício', 900) returning id")
    presbitero = await id("insert into public.titulos_ministeriais (nome, ordem) values ('Presbítero Fictício', 901) returning id")
    missionaria = await id("insert into public.titulos_ministeriais (nome, ordem) values ('Missionária Fictícia', 902) returning id")
    centro = await id("insert into public.bairros (nome) values ('Centro Fictício') returning id")
    rioVerde = await id("insert into public.bairros (nome) values ('Rio Verde Fictício') returning id")
    liberdade = await id("insert into public.bairros (nome) values ('Liberdade Fictícia') returning id")

    // o título que vale é o último: o Ev. Ana passou de presbítero a evangelista
    await ministroCom('Ev. Ana Fictícia', [presbitero, evangelista])
    await ministroCom('Ev. Bruno Fictício', [evangelista])
    await ministroCom('Pb. Carlos Fictício', [presbitero])
    // quem saiu do COMEP, faleceu ou foi arquivado (cadastro por engano) não conta
    await ministroCom('Ev. Davi Fictício', [evangelista], 'desligado')
    await ministroCom('Ev. Elias Fictício', [evangelista], 'falecido')
    await ministroCom('Ev. Felipe Fictício', [evangelista], 'ativo', true)

    for (const [nome, bairro] of [
      ['Igreja Fictícia do Centro 1', centro],
      ['Igreja Fictícia do Centro 2', centro],
      ['Igreja Fictícia do Rio Verde', rioVerde],
    ]) {
      await db.query('insert into public.igrejas (nome, bairro_id) values ($1, $2)', [nome, bairro])
    }
    // a igreja arquivada não conta
    await db.query(
      "insert into public.igrejas (nome, bairro_id, arquivado_em) values ('Igreja Fictícia Arquivada', $1, now())",
      [centro],
    )
  })

  it('conta os associados ativos pelo título de hoje e as igrejas pelo bairro; o que ninguém usa dá zero', async () => {
    const u = await uso(secretaria)
    assert.equal(u.get(`titulos_ministeriais:${evangelista}`), 2)
    assert.equal(u.get(`titulos_ministeriais:${presbitero}`), 1)
    assert.equal(u.get(`titulos_ministeriais:${missionaria}`), 0)
    assert.equal(u.get(`bairros:${centro}`), 2)
    assert.equal(u.get(`bairros:${rioVerde}`), 1)
    assert.equal(u.get(`bairros:${liberdade}`), 0)
  })

  it('o título registrado por engano (a linha arquivada) não vale: vale o anterior', async () => {
    // o Pb. Gabriel ganhou o título de missionária por engano; a secretaria arquivou a linha
    await ministroCom('Pb. Gabriel Fictício', [presbitero, missionaria])
    await db.query(
      `update public.titulos_pessoa set arquivado_em = now()
       where titulo_id = $1 and pessoa_id = (select id from public.pessoas where nome = 'Pb. Gabriel Fictício')`,
      [missionaria],
    )
    const u = await uso(secretaria)
    assert.equal(u.get(`titulos_ministeriais:${presbitero}`), 2)
    assert.equal(u.get(`titulos_ministeriais:${missionaria}`), 0)
  })

  it('o item arquivado sai da contagem (ele também sai das opções): o bairro e o título', async () => {
    await db.query('update public.bairros set arquivado_em = now() where id = $1', [liberdade])
    await db.query('update public.titulos_ministeriais set arquivado_em = now() where id = $1', [missionaria])
    const u = await uso(secretaria)
    assert.equal(u.has(`bairros:${liberdade}`), false)
    assert.equal(u.has(`bairros:${centro}`), true)
    assert.equal(u.has(`titulos_ministeriais:${missionaria}`), false)
    assert.equal(u.has(`titulos_ministeriais:${evangelista}`), true)
  })

  it('quem vê as Configurações chama; os outros e o visitante, não (o mesmo erro)', async () => {
    for (const quem of [presidencia, tesouraria, administrador]) {
      const u = await uso(quem)
      assert.equal(u.get(`bairros:${centro}`), 2)
      // a tesouraria e o administrador técnico não leem os associados nem os títulos das pessoas (RLS): a contagem só
      // sai certa porque a função roda como a dona (security definer)
      assert.equal(u.get(`titulos_ministeriais:${evangelista}`), 2, 'a contagem dos títulos é a mesma para todos')
    }
    for (const quem of [conselheiro, ministro, semPerfil]) {
      await assert.rejects(uso(quem), erroComCodigo(SEM_PERMISSAO))
    }
    await assert.rejects(
      como(db, null, () => db.query('select * from public.uso_das_listas()')),
      erroComCodigo(SEM_PERMISSAO),
    )
  })

  it('só quem entra no sistema executa as funções: o visitante e quem não tem papel nenhum, não', async () => {
    await db.exec('create role papel_qualquer nologin')
    const pode = async (papel: string, funcao: string) =>
      (await db.query<{ pode: boolean }>('select has_function_privilege($1, $2, $3) as pode', [papel, funcao, 'execute']))
        .rows[0].pode
    for (const funcao of ['public.uso_das_listas()', 'interno.uso_das_listas()']) {
      assert.equal(await pode('anon', funcao), false, `o visitante executa ${funcao}`)
      assert.equal(await pode('papel_qualquer', funcao), false, `qualquer papel executa ${funcao} (falta o revoke do public)`)
      assert.equal(await pode('authenticated', funcao), true, `quem entra no sistema não executa ${funcao}`)
    }
  })
})
