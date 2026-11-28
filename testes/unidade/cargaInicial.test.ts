// A carga inicial (decisão do presidente de 26/11/2026): até a data da configuração (inclusive), quem se cadastra
// entra como associado anterior ao sistema, sem a AGO. A tela segue a mesma conta do banco. Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { aprovadoNaCargaInicial, cargaInicialAberta } from '../../src/utilitarios/cargaInicial.ts'

describe('a carga inicial na tela', () => {
  it('fica aberta até o dia do fim, inclusive; sem a data, fechada', () => {
    assert.equal(cargaInicialAberta('2026-12-10', '2026-12-03'), true)
    assert.equal(cargaInicialAberta('2026-12-10', '2026-12-10'), true)
    assert.equal(cargaInicialAberta('2026-12-10', '2026-12-11'), false)
    assert.equal(cargaInicialAberta('2026-12-10', '2027-01-01'), false)
    assert.equal(cargaInicialAberta(null, '2026-12-03'), false)
    assert.equal(cargaInicialAberta('', '2026-12-03'), false)
  })

  it('o pedido aprovado sem a data da assembleia foi aprovado na carga inicial', () => {
    assert.equal(aprovadoNaCargaInicial({ situacao: 'aprovado', assembleia_data: null }), true)
    assert.equal(aprovadoNaCargaInicial({ situacao: 'aprovado', assembleia_data: '2027-04-24' }), false)
    assert.equal(aprovadoNaCargaInicial({ situacao: 'aguardando_assembleia', assembleia_data: null }), false)
  })
})
