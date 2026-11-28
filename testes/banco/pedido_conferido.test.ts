// Lançamento de 03/12 (revisão do módulo 6, S6-01): o que a secretaria já conferiu no pedido de associação não muda
// sem voltar para a análise. O candidato com o pedido devolvido pode alterar o pedido sem reenviar; a troca do que
// estava aprovado (a igreja e o título, a foto, o comprovante) volta para a análise na hora, e não só no reenvio. O
// nome e o telefone ficam em "pessoas": mudados pelo candidato com o pedido aberto, o item "Dados pessoais" volta para
// a análise; com o pedido já na assembleia, ele não muda mais por conta própria (fala com a secretaria).
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const BLOQUEADO_PELO_BANCO = 'P0001'
const TODOS_APROVADOS = { comprovante: 'aprovado', dados_pessoais: 'aprovado', foto: 'aprovado', igreja_titulo: 'aprovado' }

describe('S6-01 — a troca do que já foi aprovado volta para a análise', () => {
  let db: PGlite
  let secretaria: string
  let igreja: string
  let pastor: string
  let evangelista: string

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const pessoaDe = async (usuario: string) =>
    (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).rows[0].id
  const situacoes = async (pedido: string) =>
    Object.fromEntries(
      (
        await db.query<{ item: string; situacao: string }>(
          'select item, situacao from public.pedidos_associacao_itens where pedido_id = $1 order by item',
          [pedido],
        )
      ).rows.map((r) => [r.item, r.situacao]),
    )
  const aprovarTudo = async (pedido: string) => {
    for (const item of ['dados_pessoais', 'igreja_titulo', 'foto', 'comprovante'])
      await chamar(secretaria, 'select public.conferir_item_pedido($1, $2, true, null)', [pedido, item])
  }
  const devolver = (pedido: string) =>
    chamar(secretaria, "update public.pedidos_associacao set situacao = 'pendencia', mensagem_pendencia = 'Confira a foto.' where id = $1", [pedido])

  /** Um candidato novo, com o pedido enviado (título Evangelista, igreja A) e os 4 itens aprovados. */
  async function candidatoComTudoAprovado(apelido: string) {
    const usuario = await criarUsuario(db, `${apelido}@teste.local`, `Candidato ${apelido}`)
    const pessoa = await pessoaDe(usuario)
    const r = await chamar(
      usuario,
      `insert into public.pedidos_associacao (pessoa_id, titulo_id, igreja_id, funcao, foto_caminho, comprovante_caminho,
         declara_principios_fe, declara_estatuto, consente_lgpd)
       values ($1, $2, $3, 'Evangelista da igreja', $4, $5, true, true, true) returning id`,
      [pessoa, evangelista, igreja, `pessoas/${pessoa}/foto-1.jpg`, `pessoas/${pessoa}/comprovante-1.pdf`],
    )
    const pedido = (r.rows[0] as { id: string }).id
    await aprovarTudo(pedido)
    return { usuario, pessoa, pedido }
  }

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretária de Teste')
    await darPerfil(db, secretaria, 'secretaria')
    igreja = (await db.query<{ id: string }>("insert into public.igrejas (nome) values ('Igreja A') returning id")).rows[0].id
    pastor = (await db.query<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Pastor(a)'")).rows[0].id
    evangelista = (await db.query<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Evangelista'")).rows[0].id
  })

  it('devolvido: mudar o título, a foto e o comprovante SEM reenviar já volta esses itens para a análise', async () => {
    const c = await candidatoComTudoAprovado('dois-passos')
    await devolver(c.pedido)
    // passo 1: muda, sem mexer na situação
    await chamar(c.usuario, "update public.pedidos_associacao set titulo_id = $2, funcao = 'Pastor titular', foto_caminho = $3, comprovante_caminho = $4 where id = $1", [
      c.pedido,
      pastor,
      `pessoas/${c.pessoa}/foto-2.jpg`,
      `pessoas/${c.pessoa}/comprovante-2.pdf`,
    ])
    assert.deepEqual(await situacoes(c.pedido), { comprovante: 'analise', dados_pessoais: 'aprovado', foto: 'analise', igreja_titulo: 'analise' })
    // passo 2: reenvia sem mudar mais nada; o que mudou continua em análise
    await chamar(c.usuario, "update public.pedidos_associacao set situacao = 'enviado' where id = $1", [c.pedido])
    assert.deepEqual(await situacoes(c.pedido), { comprovante: 'analise', dados_pessoais: 'aprovado', foto: 'analise', igreja_titulo: 'analise' })
    // e "Mandar para a AGO" só passa depois de a secretaria conferir de novo
    await assert.rejects(
      chamar(secretaria, "update public.pedidos_associacao set situacao = 'aguardando_assembleia' where id = $1", [c.pedido]),
      erroComCodigo(BLOQUEADO_PELO_BANCO),
    )
  })

  it('devolvido: mudar só a igreja (a marca de pastor presidente, a função) também volta "Igreja e título"', async () => {
    const c = await candidatoComTudoAprovado('so-funcao')
    await devolver(c.pedido)
    await chamar(c.usuario, "update public.pedidos_associacao set funcao = 'Dirigente de congregação' where id = $1", [c.pedido])
    assert.deepEqual(await situacoes(c.pedido), { comprovante: 'aprovado', dados_pessoais: 'aprovado', foto: 'aprovado', igreja_titulo: 'analise' })
  })

  it('devolvido: o que não mudou continua aprovado (mudar a observação não volta item nenhum)', async () => {
    const c = await candidatoComTudoAprovado('observacao')
    await devolver(c.pedido)
    await chamar(c.usuario, "update public.pedidos_associacao set observacoes = 'Uma observação' where id = $1", [c.pedido])
    assert.deepEqual(await situacoes(c.pedido), TODOS_APROVADOS)
  })

  it('a secretaria acertando o pedido (escolher a igreja ao mandar para a AGO) não volta item nenhum', async () => {
    const c = await candidatoComTudoAprovado('secretaria-acerta')
    await devolver(c.pedido)
    await chamar(secretaria, "update public.pedidos_associacao set igreja_id = $2, situacao = 'aguardando_assembleia' where id = $1", [c.pedido, igreja])
    assert.deepEqual(await situacoes(c.pedido), TODOS_APROVADOS)
  })

  it('o nome ou o telefone mudados pelo candidato com o pedido aberto voltam "Dados pessoais" para a análise', async () => {
    const c = await candidatoComTudoAprovado('muda-nome')
    await chamar(c.usuario, "update public.pessoas set nome = 'Outro Nome Depois da Conferência' where id = $1", [c.pessoa])
    assert.deepEqual(await situacoes(c.pedido), { comprovante: 'aprovado', dados_pessoais: 'analise', foto: 'aprovado', igreja_titulo: 'aprovado' })

    const d = await candidatoComTudoAprovado('muda-telefone')
    await devolver(d.pedido)
    await chamar(d.usuario, "update public.pessoas set telefone = '94900000099' where id = $1", [d.pessoa])
    assert.deepEqual(await situacoes(d.pedido), { comprovante: 'aprovado', dados_pessoais: 'analise', foto: 'aprovado', igreja_titulo: 'aprovado' })
  })

  it('com o pedido já na assembleia, o candidato não muda o nome nem o telefone (a secretaria muda)', async () => {
    const c = await candidatoComTudoAprovado('na-ago')
    await chamar(secretaria, "update public.pedidos_associacao set situacao = 'aguardando_assembleia' where id = $1", [c.pedido])
    await assert.rejects(
      chamar(c.usuario, "update public.pessoas set nome = 'Terceiro Nome' where id = $1", [c.pessoa]),
      erroComCodigo(BLOQUEADO_PELO_BANCO),
    )
    await assert.rejects(
      chamar(c.usuario, "update public.pessoas set telefone = '94900000098' where id = $1", [c.pessoa]),
      erroComCodigo(BLOQUEADO_PELO_BANCO),
    )
    await chamar(secretaria, "update public.pessoas set telefone = '94900000098' where id = $1", [c.pessoa])
    const r = await db.query<{ nome: string; telefone: string }>('select nome, telefone from public.pessoas where id = $1', [c.pessoa])
    assert.deepEqual(r.rows[0], { nome: 'Candidato na-ago', telefone: '94900000098' })
    assert.deepEqual(await situacoes(c.pedido), TODOS_APROVADOS)
  })

  it('sem pedido aberto, mudar o próprio telefone não esbarra em nada', async () => {
    const u = await criarUsuario(db, 'sem-pedido@teste.local', 'Pessoa Sem Pedido')
    const p = await pessoaDe(u)
    await chamar(u, "update public.pessoas set telefone = '94900000097' where id = $1", [p])
    const r = await db.query<{ telefone: string }>('select telefone from public.pessoas where id = $1', [p])
    assert.equal(r.rows[0].telefone, '94900000097')
  })
})
