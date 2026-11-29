// A carga inicial (decisão do presidente de 26/11/2026): até a data da configuração (inclusive), quem se cadastra
// entra como associado anterior ao sistema, sem a AGO. A tela segue a mesma conta do banco. Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { aprovadoNaCargaInicial, cargaInicialAberta, erroDaAprovacaoNaCarga } from '../../src/utilitarios/cargaInicial.ts'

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

  it('a aprovação que correu junto com outra (23505) vira a mensagem com a saída (revisão do delta, M-4)', () => {
    const presidente = erroDaAprovacaoNaCarga({ code: '23505', message: 'duplicate key value violates unique constraint "vinculos_igreja_presidente_unico"' })
    assert.match(presidente ?? '', /já tem um pastor presidente.*Tirar a marca de pastor presidente/)
    const associado = erroDaAprovacaoNaCarga({ code: '23505', message: 'duplicate key value violates unique constraint "associados_pessoa_unico"' })
    assert.match(associado ?? '', /já é associada do COMEP.*Já é associado/)
    // os outros erros seguem a mensagem de sempre
    assert.equal(erroDaAprovacaoNaCarga({ code: '23505', message: 'duplicate key value violates unique constraint "outra_coisa"' }), null)
    assert.equal(erroDaAprovacaoNaCarga({ code: 'P0001', message: 'A igreja já tem um pastor presidente no COMEP.' }), null)
  })
})
