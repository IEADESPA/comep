// A função gravada no vínculo e a marca de presidente da igreja (decisão de 04/12/2026): desde que a função
// "Pastor presidente" passou a "Presidente da igreja", a tela não pode mostrar "Presidente da igreja · presidente da
// igreja" na mesma linha. Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { funcaoSemRepetir } from '../../src/utilitarios/funcaoNoVinculo.ts'

describe('a função do vínculo sem repetir a marca de presidente da igreja', () => {
  it('esconde a função que só repete a marca', () => {
    assert.equal(funcaoSemRepetir('Presidente da igreja', true), null)
    assert.equal(funcaoSemRepetir('  presidente DA igreja ', true), null)
  })

  it('mostra a função quando não há marca, mesmo que diga presidente da igreja', () => {
    assert.equal(funcaoSemRepetir('Presidente da igreja', false), 'Presidente da igreja')
  })

  it('mostra as outras funções, com ou sem a marca', () => {
    assert.equal(funcaoSemRepetir('Dirigente congregacional', true), 'Dirigente congregacional')
    assert.equal(funcaoSemRepetir('Pastor auxiliar', false), 'Pastor auxiliar')
  })

  it('a função vazia continua vazia', () => {
    assert.equal(funcaoSemRepetir(null, true), null)
    assert.equal(funcaoSemRepetir('', false), null)
    assert.equal(funcaoSemRepetir('   ', false), null)
  })
})
