// A rotina que apaga o documento da correção 30 dias depois da resposta (LGPD; plano PLANO-igreja-correcao.md, item 3):
// a lógica da Edge Function apagar-anexos (o que apagar do Storage e o que marcar no banco) e as travas do script que a
// liga (scripts/ligar-apagar-anexos.mjs). Rodar: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { emLotes, planoDeApagar } from '../../supabase/functions/apagar-anexos/regras.ts'
import { AGENDA, conferirArgumentos, lerArgumentos, REF_PRODUCAO } from '../../scripts/ligar-apagar-anexos-regras.mjs'

const PESSOA = '0b9c1f6e-3a1d-4c55-9e0a-5d7b8c9d0e1f'
const TESTE = 'abcdefghij0123456789'

describe('apagar-anexos: o que apagar e o que marcar', () => {
  it('o documento do prazo é apagado e marcado; o arquivo solto só é apagado (não tem linha no banco)', () => {
    const plano = planoDeApagar([
      { caminho: `${PESSOA}/cnh.jpg`, motivo: 'prazo' },
      { caminho: `${PESSOA}/rg-trocado.pdf`, motivo: 'solto' },
    ])
    assert.deepEqual(plano, {
      apagar: [`${PESSOA}/cnh.jpg`, `${PESSOA}/rg-trocado.pdf`],
      marcar: [`${PESSOA}/cnh.jpg`],
      recusados: 0,
    })
  })

  it('o caminho fora do formato do balde não é apagado (nem a pasta inteira, nem outro balde, nem subir de pasta)', () => {
    const plano = planoDeApagar([
      { caminho: `${PESSOA}/`, motivo: 'prazo' },
      { caminho: `${PESSOA}`, motivo: 'solto' },
      { caminho: `${PESSOA}/../outra/cnh.jpg`, motivo: 'prazo' },
      { caminho: `${PESSOA}/sub/cnh.jpg`, motivo: 'prazo' },
      { caminho: 'igrejas/cartao.pdf', motivo: 'prazo' },
      { caminho: `${PESSOA}/.oculto`, motivo: 'solto' },
      { caminho: `${PESSOA}/ok.pdf`, motivo: 'qualquer' },
    ])
    assert.deepEqual(plano, { apagar: [], marcar: [], recusados: 7 })
  })

  it('o mesmo caminho repetido (a lista do prazo e a do solto) vai uma vez só', () => {
    const plano = planoDeApagar([
      { caminho: `${PESSOA}/cnh.jpg`, motivo: 'prazo' },
      { caminho: `${PESSOA}/cnh.jpg`, motivo: 'solto' },
      { caminho: `${PESSOA}/cnh.jpg`, motivo: 'prazo' },
    ])
    assert.deepEqual(plano, { apagar: [`${PESSOA}/cnh.jpg`], marcar: [`${PESSOA}/cnh.jpg`], recusados: 0 })
  })

  it('a lista vazia (ou que não é lista) não apaga nada', () => {
    assert.deepEqual(planoDeApagar([]), { apagar: [], marcar: [], recusados: 0 })
    assert.deepEqual(planoDeApagar(null), { apagar: [], marcar: [], recusados: 0 })
  })

  it('os lotes do Storage têm no máximo o tamanho pedido', () => {
    assert.deepEqual(emLotes(['a', 'b', 'c', 'd', 'e'], 2), [['a', 'b'], ['c', 'd'], ['e']])
    assert.deepEqual(emLotes([], 100), [])
    assert.throws(() => emLotes(['a'], 0))
  })
})

describe('ligar a rotina de apagar: as travas', () => {
  it('sem o projeto, ou com um projeto mal escrito, não faz nada', () => {
    assert.match(conferirArgumentos(lerArgumentos([])) ?? '', /Diga o projeto/)
    assert.match(conferirArgumentos(lerArgumentos(['--remote=curto'])) ?? '', /Diga o projeto/)
    assert.equal(conferirArgumentos(lerArgumentos([`--remote=${TESTE}`])), null)
  })

  it('a produção só com --e-o-lancamento (a confirmação digitada vem depois)', () => {
    const semAviso = lerArgumentos([`--remote=${REF_PRODUCAO}`])
    assert.equal(semAviso.producao, true)
    assert.match(conferirArgumentos(semAviso) ?? '', /produção só no lançamento/)
    assert.equal(conferirArgumentos(lerArgumentos([`--remote=${REF_PRODUCAO}`, '--e-o-lancamento'])), null)
    assert.equal(lerArgumentos([`--remote=${TESTE}`]).producao, false)
  })

  it('roda uma vez por dia, de madrugada em Parauapebas (06h30 UTC = 03h30 de Belém)', () => {
    assert.equal(AGENDA, '30 6 * * *')
  })
})
