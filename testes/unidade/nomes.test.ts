// S6-04 (LGPD): os nomes do Financeiro e do Conselho Fiscal vêm de uma função própria (nomes_no_financeiro), numa
// consulta à parte, e voltam para cada linha no mesmo formato que a tela já usa ({ nome } ou null). Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { completarPessoa, emLotes, idsDasLinhas, idsSemPessoa, pessoaDoMapa } from '../../src/utilitarios/nomes.ts'

describe('os nomes do Financeiro (S6-04)', () => {
  it('junta os ids das colunas pedidas, sem repetir e sem os vazios', () => {
    const linhas = [
      { pessoa_id: 'a', analisado_por: 'x' },
      { pessoa_id: 'b', analisado_por: null },
      { pessoa_id: 'a', analisado_por: 'x' },
      { pessoa_id: 'x', analisado_por: undefined },
    ]
    assert.deepEqual(idsDasLinhas(linhas, ['pessoa_id', 'analisado_por']), ['a', 'x', 'b'])
    assert.deepEqual(idsDasLinhas([], ['pessoa_id']), [])
  })

  it('devolve o nome com o id, ou null quando não há id ou o nome não veio (como o embed fazia)', () => {
    const mapa = new Map([['a', 'Ministro A']])
    assert.deepEqual(pessoaDoMapa(mapa, 'a'), { id: 'a', nome: 'Ministro A' })
    assert.equal(pessoaDoMapa(mapa, 'b'), null)
    assert.equal(pessoaDoMapa(mapa, null), null)
    assert.equal(pessoaDoMapa(mapa, undefined), null)
  })

  it('divide os ids em lotes (o endereço da consulta tem tamanho limitado)', () => {
    const ids = Array.from({ length: 250 }, (_, i) => `id-${i}`)
    const lotes = emLotes(ids, 100)
    assert.deepEqual(
      lotes.map((l) => l.length),
      [100, 100, 50],
    )
    assert.deepEqual(lotes.flat(), ids)
    assert.deepEqual(emLotes([], 100), [])
  })
})

// Patrimônio: a tesouraria (da equipe que entrega e recebe os bens) e o Conselho Fiscal não leem o cadastro; o nome
// de quem pediu o empréstimo, que a consulta traz vazio para eles, vem da mesma visão do financeiro.
describe('o nome que a consulta trouxe vazio (S6-04, no Patrimônio)', () => {
  const pedidos = [
    { id: 'e1', solicitante_id: 'a', solicitante: { nome: 'Pastor A' } },
    { id: 'e2', solicitante_id: 'b', solicitante: null },
    { id: 'e3', solicitante_id: 'b', solicitante: null },
    { id: 'e4', solicitante_id: 'c', solicitante: null },
    { id: 'e5', solicitante_id: null, solicitante: null },
  ]

  it('pede à visão só os ids de quem veio sem nome, sem repetir', () => {
    assert.deepEqual(idsSemPessoa(pedidos, 'solicitante', 'solicitante_id'), ['b', 'c'])
    assert.deepEqual(idsSemPessoa(pedidos.slice(0, 1), 'solicitante', 'solicitante_id'), [])
  })

  it('completa pelo mapa; o nome que a consulta trouxe fica; quem a visão não devolve continua sem nome', () => {
    const mapa = new Map([
      ['a', 'Outro nome'],
      ['b', 'Pastor B'],
    ])
    const completos = completarPessoa(pedidos, 'solicitante', 'solicitante_id', mapa)
    assert.deepEqual(
      completos.map((p) => p.solicitante?.nome ?? null),
      ['Pastor A', 'Pastor B', 'Pastor B', null, null],
    )
    assert.deepEqual(
      completos.map((p) => p.id),
      ['e1', 'e2', 'e3', 'e4', 'e5'],
    )
  })
})
