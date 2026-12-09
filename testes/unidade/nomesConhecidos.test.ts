// "Também conhecida como" (rodada 39, tela 9.26, parte 6): a tela confere o nome antes de acrescentar (o banco confere
// de novo em salvar_nomes_conhecidos). Rodar: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { nomesMudaram, problemaNoNome } from '../../src/utilitarios/nomesConhecidos.ts'

describe('o nome conhecido que entra', () => {
  it('de 2 a 80 letras', () => {
    assert.equal(problemaNoNome('A', []), 'O nome tem pelo menos 2 letras.')
    assert.equal(problemaNoNome('x'.repeat(81), []), 'O nome tem no máximo 80 letras.')
    assert.equal(problemaNoNome('AD', []), null)
  })
  it('sem repetir, nem com outro acento, maiúscula ou "Igreja" na frente', () => {
    const nomes = ['Ministério Água Viva']
    assert.equal(problemaNoNome('ministerio agua viva', nomes), 'Este nome já está na lista.')
    assert.equal(problemaNoNome('Igreja Ministério Água Viva', nomes), 'Este nome já está na lista.')
    assert.equal(problemaNoNome('AD Água Viva', nomes), null)
  })
  it('até 20 nomes', () => {
    const vinte = Array.from({ length: 20 }, (_, i) => `Nome Fictício ${i + 1}`)
    assert.equal(problemaNoNome('Mais Um', vinte), 'Até 20 nomes por igreja.')
    assert.equal(problemaNoNome('Mais Um', vinte.slice(1)), null)
  })
})

describe('os nomes mudaram', () => {
  it('acrescentou, tirou ou mudou a ordem', () => {
    assert.equal(nomesMudaram(['A1', 'B2'], ['A1', 'B2']), false)
    assert.equal(nomesMudaram(['A1'], ['A1', 'B2']), true)
    assert.equal(nomesMudaram(['A1', 'B2'], ['B2']), true)
    assert.equal(nomesMudaram(['A1', 'B2'], ['B2', 'A1']), true)
  })
})
