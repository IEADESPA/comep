// O opcional do termo (S4, 07/12/2026): a tela mostra o que a pessoa já escolheu e, ao aceitar a versão nova, manda
// só o que ela mexeu. Sem escolha gravada, o interruptor nasce desligado.
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ligadoNoTermo, opcionalParaAceitar } from '../../src/utilitarios/opcionalDoTermo.ts'

describe('o opcional do termo', () => {
  const ligouTudo = { receber_whatsapp: true, aparecer_aniversariantes: true }

  it('sem escolha gravada (ou ainda carregando), os interruptores nascem desligados', () => {
    assert.equal(ligadoNoTermo('receber_whatsapp', {}, null), false)
    assert.equal(ligadoNoTermo('aparecer_aniversariantes', {}, null), false)
  })

  it('na versão nova, o interruptor mostra o que a pessoa já tinha escolhido', () => {
    assert.equal(ligadoNoTermo('receber_whatsapp', {}, ligouTudo), true)
    assert.equal(ligadoNoTermo('aparecer_aniversariantes', {}, { receber_whatsapp: false, aparecer_aniversariantes: true }), true)
  })

  it('o que a pessoa mexe agora vale mais que o gravado', () => {
    assert.equal(ligadoNoTermo('receber_whatsapp', { receber_whatsapp: false }, ligouTudo), false)
    assert.equal(ligadoNoTermo('receber_whatsapp', { receber_whatsapp: true }, null), true)
  })

  it('o aceite manda só o que a pessoa mexeu; o resto vai vazio e o banco fica com a escolha que já tinha', () => {
    assert.deepEqual(opcionalParaAceitar({}), { receberWhatsapp: null, aparecerAniversariantes: null })
    assert.deepEqual(opcionalParaAceitar({ receber_whatsapp: true }), { receberWhatsapp: true, aparecerAniversariantes: null })
    assert.deepEqual(opcionalParaAceitar({ receber_whatsapp: false, aparecer_aniversariantes: true }), {
      receberWhatsapp: false,
      aparecerAniversariantes: true,
    })
  })
})
