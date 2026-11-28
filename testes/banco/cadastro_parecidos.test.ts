// Lançamento de 03/12 (decisão do presidente de 25/11/2026): ao cadastrar um ministro, se já existe alguém com o mesmo
// nome, e-mail ou telefone, a tela mostra "já existe" e pede confirmação antes de salvar. O banco procura os parecidos
// (sem acento, sem maiúscula, o telefone só pelos números); só a secretaria e a presidência perguntam.
// O CPF não entra no cadastro (vai na ficha): o CPF repetido o banco já barra (pessoas_cpf_unico).
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const SEM_PERMISSAO = '42501'

type Parecido = { pessoa_id: string; nome: string; numero_registro: number | null; situacao: string; mesmo: string[] }

describe('o aviso de ministro já cadastrado', () => {
  let db: PGlite
  let secretaria: string
  let presidente: string
  let tesoureiro: string
  let ministro: string
  let jose: string // associado ativo
  let maria: string // só criou o login (sem cadastro de associado)
  let pedro: string // desligado

  const procurar = (quem: string | null, nome: string, email: string, telefone: string) =>
    como(db, quem, () =>
      db.query<Parecido>('select * from public.parecidos_no_cadastro($1, $2, $3) order by nome', [nome, email, telefone]),
    ).then((r) => r.rows)

  async function associado(nome: string, email: string, telefone: string, situacao = 'ativo') {
    const p = (
      await db.query<{ id: string }>('insert into public.pessoas (nome, email, telefone) values ($1, $2, $3) returning id', [nome, email, telefone])
    ).rows[0].id
    await db.query("insert into public.associados (pessoa_id, forma_admissao) values ($1, 'cadastro_inicial')", [p])
    if (situacao !== 'ativo') await db.query('update public.associados set situacao = $2 where pessoa_id = $1', [p, situacao])
    return p
  }

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretária de Teste')
    presidente = await criarUsuario(db, 'presidente@teste.local', 'Presidente de Teste')
    tesoureiro = await criarUsuario(db, 'tesoureiro@teste.local', 'Tesoureiro de Teste')
    ministro = await criarUsuario(db, 'ministro@teste.local', 'Ministro de Teste')
    await darPerfil(db, secretaria, 'secretaria')
    await darPerfil(db, presidente, 'presidencia')
    await darPerfil(db, tesoureiro, 'tesouraria')
    jose = await associado('José da Silva Araújo', 'Jose.Silva@Exemplo.test', '(94) 98888-1111')
    pedro = await associado('Pedro Desligado de Teste', 'pedro@exemplo.test', '94 97777-2222', 'desligado')
    const usuarioMaria = await criarUsuario(db, 'maria.login@exemplo.test', 'Maria Só com Login')
    maria = (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuarioMaria])).rows[0].id
  })

  it('acha o mesmo nome sem acento, sem maiúscula e com espaços a mais', async () => {
    const r = await procurar(secretaria, '  jose  da silva ARAUJO ', '', '')
    assert.equal(r.length, 1)
    assert.equal(r[0].pessoa_id, jose)
    assert.equal(r[0].nome, 'José da Silva Araújo')
    assert.equal(r[0].situacao, 'ativo')
    assert.ok(Number(r[0].numero_registro) > 0)
    assert.deepEqual(r[0].mesmo, ['nome'])
  })

  it('acha o mesmo e-mail (sem maiúscula) e o mesmo telefone (só os números)', async () => {
    assert.deepEqual(
      (await procurar(secretaria, 'Outro Nome', 'jose.silva@exemplo.TEST', '')).map((p) => [p.pessoa_id, p.mesmo]),
      [[jose, ['email']]],
    )
    for (const telefone of ['94988881111', '+55 (94) 98888-1111', '988881111']) {
      assert.deepEqual(
        (await procurar(secretaria, 'Outro Nome', '', telefone)).map((p) => [p.pessoa_id, p.mesmo]),
        [[jose, ['telefone']]],
        telefone,
      )
    }
  })

  it('diz tudo o que bate numa linha só, e mostra também quem não está ativo', async () => {
    assert.deepEqual(
      (await procurar(presidente, 'José da Silva Araújo', 'jose.silva@exemplo.test', '(94) 98888-1111')).map((p) => p.mesmo),
      [['nome', 'email', 'telefone']],
    )
    const d = await procurar(secretaria, 'Pedro Desligado de Teste', '', '')
    assert.deepEqual(
      d.map((p) => [p.pessoa_id, p.situacao]),
      [[pedro, 'desligado']],
    )
    const m = await procurar(secretaria, 'Maria Só com Login', '', '')
    assert.deepEqual(
      m.map((p) => [p.pessoa_id, p.situacao, p.numero_registro]),
      [[maria, 'sem_associacao', null]],
    )
  })

  it('campo vazio, telefone curto e nome diferente não contam', async () => {
    assert.deepEqual(await procurar(secretaria, 'Ninguém Parecido', '', ''), [])
    assert.deepEqual(await procurar(secretaria, 'Ninguém Parecido', '   ', ' - '), [])
    assert.deepEqual(await procurar(secretaria, 'José da Silva', '', '1111'), [])
  })

  it('só a secretaria e a presidência perguntam (o resto, nem o que existe nem o que não existe)', async () => {
    for (const quem of [tesoureiro, ministro]) {
      await assert.rejects(procurar(quem, 'José da Silva Araújo', '', ''), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(procurar(quem, 'Ninguém Parecido', '', ''), erroComCodigo(SEM_PERMISSAO))
    }
    await assert.rejects(procurar(null, 'José da Silva Araújo', '', ''), erroComCodigo(SEM_PERMISSAO))
  })

  it('o texto muito grande não passa', async () => {
    await assert.rejects(procurar(secretaria, 'x'.repeat(5000), '', ''), erroComCodigo('P0001'))
    await assert.rejects(procurar(secretaria, 'Nome', '', '9'.repeat(500)), erroComCodigo('P0001'))
  })
})
