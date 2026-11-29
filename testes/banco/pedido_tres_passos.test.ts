// O pedido em 3 passos (rodada 38, 13.9, aprovada em 27/11/2026; as respostas do coordenador de 28/11/2026):
//   - o bairro da igreja escrita (opcional): um texto curto, sem caractere invisível, guardado na auditoria;
//   - o nome da mãe saiu do pedido (vai no perfil, quando a credencial vier): o pedido sem ele, e sem a foto, é aprovado
//     na carga inicial e dá o número;
//   - o "Desde" é um ano, gravado como 01/01 daquele ano.
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const CHECAGEM = '23514'
const SEM_PERMISSAO = '42501'

describe('O pedido em 3 passos: o bairro da igreja escrita e o pedido sem o nome da mãe', () => {
  let db: PGlite
  let secretaria: string
  let evangelista: string

  const chamar = (quem: string | null, sql: string, params: unknown[] = []) => como(db, quem, () => db.query(sql, params))
  const pessoaDe = async (usuario: string) =>
    (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).rows[0].id

  /** O candidato manda o pedido com a igreja escrita (sem a foto, com o documento do título). */
  async function enviar(apelido: string, bairro: string | null) {
    const usuario = await criarUsuario(db, `${apelido}@teste.local`, `Candidato ${apelido}`)
    const pessoa = await pessoaDe(usuario)
    const r = await chamar(
      usuario,
      `insert into public.pedidos_associacao (pessoa_id, titulo_id, titulo_desde, igreja_informada, igreja_bairro, funcao,
         pastor_presidente, comprovante_caminho, declara_principios_fe, declara_estatuto, consente_lgpd)
       values ($1, $2, '2016-01-01', 'Igreja Fictícia do Bairro', $3, null, false, $4, true, true, true)
       returning id, situacao, igreja_bairro`,
      [pessoa, evangelista, bairro, `pessoas/${pessoa}/comprovante-1.jpg`],
    )
    return { usuario, pessoa, ...(r.rows[0] as { id: string; situacao: string; igreja_bairro: string | null }) }
  }

  before(async () => {
    db = await criarBanco()
    secretaria = await criarUsuario(db, 'secretaria@teste.local', 'Secretária de Teste')
    await darPerfil(db, secretaria, 'secretaria')
    evangelista = (await db.query<{ id: string }>("select id from public.titulos_ministeriais where nome = 'Evangelista'")).rows[0].id
  })

  it('o candidato escreve o bairro da igreja que não está no sistema, e a auditoria guarda', async () => {
    const p = await enviar('bairro-ok', 'Rio Verde')
    assert.equal(p.igreja_bairro, 'Rio Verde')
    assert.equal(p.situacao, 'enviado', 'com o documento do título, sem a foto: o pedido vai para a secretaria')
    const auditoria = await db.query<{ bairro: string }>(
      "select dados_depois->>'igreja_bairro' as bairro from public.auditoria where tabela = 'pedidos_associacao' and registro_id = $1",
      [p.id],
    )
    assert.equal(auditoria.rows[0]?.bairro, 'Rio Verde')
  })

  it('o bairro é opcional', async () => {
    const p = await enviar('bairro-vazio', null)
    assert.equal(p.igreja_bairro, null)
  })

  it('o bairro não passa de 80 letras nem aceita caractere invisível', async () => {
    await assert.rejects(enviar('bairro-grande', 'B'.repeat(81)), erroComCodigo(CHECAGEM))
    await assert.rejects(enviar('bairro-invisivel', 'Rio​Verde'), erroComCodigo(CHECAGEM))
    await assert.rejects(enviar('bairro-inverte', 'Rio ‮Verde'), erroComCodigo(CHECAGEM))
    const p = await enviar('bairro-80', 'B'.repeat(80))
    assert.equal(p.igreja_bairro?.length, 80)
  })

  it('o candidato corrige o bairro na pendência; quem não é dono do pedido não muda', async () => {
    const p = await enviar('bairro-pendencia', 'Centro')
    await chamar(secretaria, "update public.pedidos_associacao set situacao = 'pendencia', mensagem_pendencia = 'Confira a igreja.' where id = $1", [p.id])
    await chamar(p.usuario, "update public.pedidos_associacao set igreja_bairro = 'Cidade Nova', situacao = 'enviado' where id = $1", [p.id])
    const depois = await db.query<{ b: string }>('select igreja_bairro as b from public.pedidos_associacao where id = $1', [p.id])
    assert.equal(depois.rows[0].b, 'Cidade Nova')

    const outro = await criarUsuario(db, 'outro-candidato@teste.local', 'Outro Candidato')
    const mudou = await chamar(outro, "update public.pedidos_associacao set igreja_bairro = 'Invadido' where id = $1 returning 1", [p.id])
    assert.equal(mudou.rows.length, 0, 'a RLS não mostra o pedido de outra pessoa')
    await assert.rejects(chamar(null, "update public.pedidos_associacao set igreja_bairro = 'Anônimo' where id = $1", [p.id]), erroComCodigo(SEM_PERMISSAO))
  })

  it('sem o nome da mãe e sem a foto, a aprovação da carga inicial dá o número; o "Desde" fica 01/01 do ano', async () => {
    const p = await enviar('sem-mae', 'Rio Verde')
    const pessoa = await db.query<{ mae: string | null; foto: string | null }>(
      'select nome_mae as mae, foto_caminho as foto from public.pessoas where id = $1',
      [p.pessoa],
    )
    assert.deepEqual(pessoa.rows[0], { mae: null, foto: null })
    const r = await chamar(secretaria, 'select public.aprovar_na_carga_inicial($1, null) as numero', [p.id])
    assert.ok((r.rows[0] as { numero: number }).numero > 0)
    const titulo = await db.query<{ desde: string }>('select desde::text from public.titulos_pessoa where pessoa_id = $1', [p.pessoa])
    assert.equal(titulo.rows[0].desde, '2016-01-01')
  })
})
