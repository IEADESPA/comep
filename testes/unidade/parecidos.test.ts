// O aviso de ministro já cadastrado (decisão de 25/11/2026): o que a tela diz de cada parecido. Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { oQueBate, situacaoDoParecido, temFicha } from '../../src/utilitarios/parecidos.ts'

describe('o aviso de ministro já cadastrado', () => {
  it('diz o que bate, em português', () => {
    assert.equal(oQueBate(['nome']), 'mesmo nome')
    assert.equal(oQueBate(['email']), 'mesmo e-mail')
    assert.equal(oQueBate(['nome', 'telefone']), 'mesmo nome e telefone')
    assert.equal(oQueBate(['nome', 'email', 'telefone']), 'mesmo nome, e-mail e telefone')
  })

  it('diz a situação de cada um no COMEP', () => {
    assert.equal(situacaoDoParecido('ativo'), 'associado ativo')
    assert.equal(situacaoDoParecido('desligado'), 'desligado do COMEP')
    assert.equal(situacaoDoParecido('falecido'), 'falecido')
    assert.equal(situacaoDoParecido('arquivado'), 'cadastro de associado arquivado')
    assert.equal(situacaoDoParecido('sem_associacao'), 'não é associado (fez o pedido de associação ou só criou o login)')
  })

  it('só quem tem cadastro de associado tem a ficha para abrir', () => {
    assert.ok(temFicha('ativo'))
    assert.ok(temFicha('desligado'))
    assert.ok(temFicha('falecido'))
    assert.ok(!temFicha('arquivado'))
    assert.ok(!temFicha('sem_associacao'))
  })
})
