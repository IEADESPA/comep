// S6-04 (LGPD): os nomes do Financeiro e do Conselho Fiscal vêm da visão própria (vw_pessoas_financeiro), numa
// consulta à parte, e voltam para cada linha no mesmo formato que a tela já usa ({ nome } ou null). Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { emLotes, idsDasLinhas, pessoaDoMapa } from '../../src/utilitarios/nomes.ts'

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
