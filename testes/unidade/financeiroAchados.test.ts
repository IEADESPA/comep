// Os achados IMPORTANTES do Financeiro nas telas (S4-02 e S4-07, 29/11/2026):
// - a ficha do evento só oferece para ligar o que foi lançado no Caixa (avulso), efetivado ou esperando a autorização;
// - "Minhas mensalidades" mostra o estorno da tesouraria, com o motivo, na linha da mensalidade;
// - M-6 (menor do portão): o campo "Motivo" do cancelamento no Caixa avisa quando o motivo vai para quem pagou.
// Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { avisoDoMotivo, avisosDaMensalidade } from '../../src/utilitarios/avisosDaMensalidade.ts'
import { podeLigarAoEvento } from '../../src/utilitarios/ligarAoEvento.ts'

describe('S4-02: o que a ficha do evento oferece para ligar', () => {
  const base = { evento_id: null, origem: 'avulso', situacao: 'efetivado' } as const

  it('o lançado no Caixa, sem evento, efetivado ou esperando a autorização', () => {
    assert.equal(podeLigarAoEvento(base), true)
    assert.equal(podeLigarAoEvento({ ...base, situacao: 'aguardando_autorizacao' }), true)
  })

  it('não oferece a contribuição, a transferência, o modelo exclusivo, o patrimônio nem a inscrição', () => {
    for (const origem of ['contribuicao', 'taxa_inscricao', 'transferencia', 'modelo_exclusivo', 'patrimonio', 'inscricao_evento']) {
      assert.equal(podeLigarAoEvento({ ...base, origem }), false, origem)
    }
  })

  it('não oferece o recusado, o cancelado nem o que já está num evento', () => {
    assert.equal(podeLigarAoEvento({ ...base, situacao: 'recusado' }), false)
    assert.equal(podeLigarAoEvento({ ...base, situacao: 'cancelado' }), false)
    assert.equal(podeLigarAoEvento({ ...base, evento_id: 'evento-ficticio', origem: 'evento' }), false)
  })
})

describe('S4-07: o aviso na linha da mensalidade', () => {
  const recusado = { situacao: 'recusado', motivo_recusa: 'Comprovante ilegível', criado_em: '2025-06-05T10:00:00Z' }
  const estornado = {
    situacao: 'cancelado',
    motivo_recusa: 'Pagamento estornado pela tesouraria: PIX devolvido pelo banco',
    criado_em: '2025-06-07T10:00:00Z',
  }

  it('o estorno mostra o motivo, também sem comprovante (pago direto na tesouraria)', () => {
    assert.deepEqual(avisosDaMensalidade({ observacao: 'Pagamento estornado: PIX devolvido pelo banco', informes: [] }), [
      'Pagamento estornado pela tesouraria: PIX devolvido pelo banco',
    ])
    assert.deepEqual(avisosDaMensalidade({ observacao: 'Pagamento estornado: ', informes: [] }), ['Pagamento estornado pela tesouraria'])
  })

  it('o comprovante recusado continua aparecendo, como antes', () => {
    assert.deepEqual(avisosDaMensalidade({ observacao: null, informes: [recusado] }), ['Pagamento informado recusado pela tesouraria: Comprovante ilegível'])
  })

  it('a recusa antiga, de antes do pagamento estornado, não volta a aparecer; a recusa nova, sim', () => {
    const obs = 'Pagamento estornado: PIX devolvido pelo banco'
    assert.deepEqual(avisosDaMensalidade({ observacao: obs, informes: [recusado, estornado] }), ['Pagamento estornado pela tesouraria: PIX devolvido pelo banco'])
    const novo = { ...recusado, motivo_recusa: 'Valor diferente', criado_em: '2025-06-09T10:00:00Z' }
    assert.deepEqual(avisosDaMensalidade({ observacao: obs, informes: [recusado, estornado, novo] }), [
      'Pagamento estornado pela tesouraria: PIX devolvido pelo banco',
      'Pagamento informado recusado pela tesouraria: Valor diferente',
    ])
  })

  it('outra observação (a do pagamento) não vira aviso', () => {
    assert.deepEqual(avisosDaMensalidade({ observacao: 'Pago no culto de domingo', informes: [] }), [])
  })
})

describe('M-6: o aviso do campo "Motivo" ao cancelar o lançamento no Caixa', () => {
  it('a contribuição e a taxa de inscrição avisam que o motivo vai para quem pagou', () => {
    for (const origem of ['contribuicao', 'taxa_inscricao']) {
      assert.match(avisoDoMotivo(origem) ?? '', /vai para o associado .*no sino e em "Minhas mensalidades"/, origem)
    }
  })

  it('o modelo exclusivo avisa que o motivo vai para a igreja que pagou, no sino e no recibo (#141)', () => {
    assert.match(avisoDoMotivo('modelo_exclusivo') ?? '', /vai para quem preside a igreja que pagou e a tesouraria dela, no sino e no recibo/)
  })

  it('o resto não avisa ninguém: o motivo fica na tesouraria', () => {
    for (const origem of [null, 'avulso', 'transferencia', 'inscricao_evento', 'patrimonio']) {
      assert.equal(avisoDoMotivo(origem), null, String(origem))
    }
  })
})
