// Lançamento de 03/12 (revisão do módulo 6, S6-05): a troca de igreja não vale antes da data. A troca registrada
// encerra o vínculo de hoje e abre o novo na hora; por isso ela não aceita data futura (nem pela ficha, nem pela
// aprovação do pedido do ministro). O pedido "a partir de" uma data futura fica pendente até o dia.
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const BLOQUEADO_PELO_BANCO = 'P0001'

describe('S6-05 — a troca de igreja com data futura não vale hoje', () => {
  let db: PGlite
  let secretaria: string
  let igrejaA: string
  let igrejaB: string
  let titulo: string

  const pessoaDe = async (usuario: string) =>
    (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).rows[0].id
  const igrejaDeHoje = async (pessoa: string) =>
    (
      await db.query<{ igreja_id: string }>(
        'select igreja_id from public.vinculos_igreja where pessoa_id = $1 and fim is null and arquivado_em is null',
        [pessoa],
      )
    ).rows.map((r) => r.igreja_id)
  const perfisAtivos = async (pessoa: string) =>
    (
      await db.query<{ perfil: string }>(
        'select perfil::text as perfil from public.perfis_acesso where pessoa_id = $1 and arquivado_em is null order by 1',
        [pessoa],
      )
    ).rows.map((r) => r.perfil)

  /** Um ministro com login, associado e ligado à igreja A (presidente ou não). */
  async function ministro(apelido: string, presidente = false) {
    const usuario = await criarUsuario(db, `${apelido}@teste.local`, `Ministro ${apelido}`)
    const pessoa = await pessoaDe(usuario)
    await db.query("insert into public.associados (pessoa_id, forma_admissao) values ($1, 'cadastro_inicial')", [pessoa])
    await db.query('insert into public.titulos_pessoa (pessoa_id, titulo_id) values ($1, $2)', [pessoa, titulo])
    await db.query('insert into public.vinculos_igreja (pessoa_id, igreja_id, funcao, pastor_presidente) values ($1, $2, $3, $4)', [
      pessoa,
      igrejaA,
      presidente ? 'Pastor presidente' : 'Pastor auxiliar',
      presidente,
    ])
    return { usuario, pessoa }
  }

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretária de Teste')
    await darPerfil(db, secretaria, 'secretaria')
    const i = await db.query<{ id: string }>("insert into public.igrejas (nome) values ('Igreja A'), ('Igreja B') returning id")
    ;[igrejaA, igrejaB] = i.rows.map((r) => r.id)
    titulo = (await db.query<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Pastor(a)'")).rows[0].id
  })

  it('pela ficha: a troca com data futura é barrada e o ministro continua na igreja de hoje', async () => {
    const m = await ministro('ficha')
    await assert.rejects(
      como(db, secretaria, () =>
        db.query("select public.mudar_igreja($1, $2, 'Pastor auxiliar', current_date + 30, false)", [m.pessoa, igrejaB]),
      ),
      erroComCodigo(BLOQUEADO_PELO_BANCO),
    )
    assert.deepEqual(await igrejaDeHoje(m.pessoa), [igrejaA])
  })

  it('pela ficha: hoje e uma data passada continuam valendo', async () => {
    const m = await ministro('ficha-hoje')
    await como(db, secretaria, () => db.query("select public.mudar_igreja($1, $2, null, current_date - 10, false)", [m.pessoa, igrejaB]))
    assert.deepEqual(await igrejaDeHoje(m.pessoa), [igrejaB])
    await como(db, secretaria, () => db.query('select public.mudar_igreja($1, $2, null, current_date, false)', [m.pessoa, igrejaA]))
    assert.deepEqual(await igrejaDeHoje(m.pessoa), [igrejaA])
  })

  it('o pedido do ministro "a partir de" uma data futura fica pendente até o dia; o presidente não perde o perfil hoje', async () => {
    const m = await ministro('pedido-futuro', true)
    assert.ok((await perfisAtivos(m.pessoa)).includes('presidente_igreja'))
    const r = await como(db, m.usuario, () =>
      db.query<{ id: string }>(
        "insert into public.pedidos_troca_igreja (pessoa_id, igreja_id, funcao, a_partir_de) values ($1, $2, 'Pastor auxiliar', current_date + 40) returning id",
        [m.pessoa, igrejaB],
      ),
    )
    const pedido = r.rows[0].id
    // aprovar sem data usa a data pedida (futura): barra
    await assert.rejects(
      como(db, secretaria, () => db.query('select public.aprovar_troca_igreja($1, null, null)', [pedido])),
      erroComCodigo(BLOQUEADO_PELO_BANCO),
    )
    // e a data futura escolhida na aprovação também
    await assert.rejects(
      como(db, secretaria, () => db.query('select public.aprovar_troca_igreja($1, null, current_date + 5)', [pedido])),
      erroComCodigo(BLOQUEADO_PELO_BANCO),
    )
    const s = await db.query<{ situacao: string }>('select situacao from public.pedidos_troca_igreja where id = $1', [pedido])
    assert.equal(s.rows[0].situacao, 'pendente')
    assert.deepEqual(await igrejaDeHoje(m.pessoa), [igrejaA])
    assert.ok((await perfisAtivos(m.pessoa)).includes('presidente_igreja'))
    // no dia (aqui, aprovado com a data de hoje), a troca vale
    await como(db, secretaria, () => db.query('select public.aprovar_troca_igreja($1, null, current_date)', [pedido]))
    assert.deepEqual(await igrejaDeHoje(m.pessoa), [igrejaB])
  })
})
