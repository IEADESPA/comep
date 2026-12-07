// "Falar pelo WhatsApp" na ficha do ministro (S4 e o portão de 07/12/2026, M2): o botão "Abrir no WhatsApp" só aparece
// com a escolha da pessoa lida e ligada. Enquanto carrega, ou se a leitura falhar, fica fechado (vale "não").
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { whatsAppNaFicha } from '../../src/utilitarios/whatsapp.ts'

describe('o WhatsApp na ficha do ministro', () => {
  it('abre só para quem ligou os avisos', () => {
    assert.equal(whatsAppNaFicha({ situacao: 'ok', dados: { receber_whatsapp: true } }), 'ligado')
  })

  it('quem não ligou: fechado', () => {
    assert.equal(whatsAppNaFicha({ situacao: 'ok', dados: { receber_whatsapp: false } }), 'desligado')
  })

  it('enquanto a escolha carrega: fechado', () => {
    assert.equal(whatsAppNaFicha({ situacao: 'carregando' }), 'conferindo')
  })

  it('se a leitura falhar: fechado', () => {
    assert.equal(whatsAppNaFicha({ situacao: 'erro', erro: 'Sem conexão.' }), 'sem_resposta')
  })
})
