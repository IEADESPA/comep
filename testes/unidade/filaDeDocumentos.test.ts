// Igrejas › Para conferir › Documentos (e o número do menu, que conta a mesma lista): o documento da igreja arquivada
// não entra (defeito achado em 07/12/2026: a igreja que a secretaria arquiva, ou o cadastro recusado, deixava os
// documentos pendentes dela na fila). Desarquivada a igreja, eles voltam sozinhos (não são arquivados junto).
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { filaDeDocumentos, type FichaNaFila } from '../../src/utilitarios/filaDeDocumentos.ts'

const doc = (id: string, igreja_id: string, nome: string | null) => ({ id, igreja_id, igreja: nome === null ? null : { nome } })

describe('a fila dos documentos para conferir', () => {
  const fichas: FichaNaFila[] = [
    { id: 'aberta', cadastro: 'completo', arquivado_em: null },
    { id: 'em-analise', cadastro: 'em_analise', arquivado_em: null },
    { id: 'arquivada', cadastro: 'completo', arquivado_em: '2026-12-07T15:00:00+00:00' },
  ]

  it('cada documento vem com o nome e o cadastro da igreja dele', () => {
    const fila = filaDeDocumentos([doc('d1', 'aberta', 'Igreja Fictícia Aberta'), doc('d2', 'em-analise', 'Igreja Fictícia Nova')], fichas)
    assert.deepEqual(fila, [
      { id: 'd1', igreja_id: 'aberta', igreja: { nome: 'Igreja Fictícia Aberta', cadastro: 'completo' } },
      { id: 'd2', igreja_id: 'em-analise', igreja: { nome: 'Igreja Fictícia Nova', cadastro: 'em_analise' } },
    ])
  })

  it('o documento da igreja arquivada não entra na fila (nem no número do menu)', () => {
    const fila = filaDeDocumentos(
      [doc('d1', 'aberta', 'Igreja Fictícia Aberta'), doc('d2', 'arquivada', 'Igreja Fictícia Arquivada'), doc('d3', 'aberta', 'Igreja Fictícia Aberta')],
      fichas,
    )
    assert.deepEqual(
      fila.map((d) => d.id),
      ['d1', 'd3'],
    )
  })

  it('sem a ficha da igreja (quem lê não a vê), o documento fica com a igreja vazia, como antes', () => {
    assert.deepEqual(filaDeDocumentos([doc('d1', 'outra', 'Igreja Fictícia Outra')], fichas), [{ id: 'd1', igreja_id: 'outra', igreja: null }])
  })
})
