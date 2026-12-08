// As regras da regularização de 26/11/2026 (decisões do presidente) nas frases das telas: o que venceu e o que nunca
// veio (faltava na ativação) e a tolerância do alvará que vence em 31/12. Rodar: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { fimDaTolerancia, notaDosPrazosDaIgreja, oQueSuspendeu, pendenciaDaAtivacao, porqueSuspensa, separarVencidos } from '../../src/utilitarios/regularizacao.ts'

describe('as regras de 26/11/2026 nas frases', () => {
  it('o que suspendeu: o que venceu e o que nunca veio (faltava na ativação), sem dizer "venceu" do que nunca veio', () => {
    assert.equal(porqueSuspensa({ vencidos: ['alvara'], nunca_vieram: [] }), 'o alvará venceu')
    assert.equal(porqueSuspensa({ vencidos: ['ata_diretoria', 'alvara'] }), 'a ata da diretoria e o alvará venceram')
    assert.equal(porqueSuspensa({ vencidos: ['alvara'], nunca_vieram: ['alvara'] }), 'o alvará não veio')
    assert.equal(
      porqueSuspensa({ vencidos: ['estatuto', 'cartao_cnpj', 'ata_diretoria', 'alvara'], nunca_vieram: ['estatuto', 'cartao_cnpj', 'ata_diretoria', 'alvara'] }),
      '4 itens não vieram',
    )
    assert.equal(porqueSuspensa({ vencidos: ['estatuto', 'alvara'], nunca_vieram: ['estatuto'] }), 'o alvará venceu e o estatuto não veio')
  })

  it('a ficha separa, com os nomes, o que venceu do que nunca veio', () => {
    assert.deepEqual(separarVencidos({ vencidos: ['estatuto', 'alvara'], nunca_vieram: ['estatuto'] }), { venceram: ['alvara'], nuncaVieram: ['estatuto'] })
    assert.deepEqual(separarVencidos({ vencidos: ['ata_diretoria'] }), { venceram: ['ata_diretoria'], nuncaVieram: [] })
    assert.deepEqual(separarVencidos({ vencidos: [], nunca_vieram: [] }), { venceram: [], nuncaVieram: [] })
    assert.deepEqual(oQueSuspendeu({ vencidos: ['estatuto', 'alvara'], nunca_vieram: ['estatuto'] }), ['Venceu: Alvará de licenciamento', 'Não veio: Estatuto'])
    assert.deepEqual(oQueSuspendeu({ vencidos: ['ata_diretoria', 'alvara'] }), ['Venceu: Ata da diretoria, Alvará de licenciamento'])
  })

  it('a igreja em regularização (regra 1, 27/11/2026): o que nunca veio e ainda está nos dias da ativação, sem suspender', () => {
    const tudo = ['estatuto', 'cartao_cnpj', 'ata_diretoria', 'alvara'] as const
    assert.deepEqual(
      pendenciaDaAtivacao({ situacao: 'regular', pendencias: [...tudo], pendencias_ate: '2027-01-01', nunca_vieram: [...tudo] }),
      { itens: [...tudo], ate: '2027-01-01' },
    )
    // só o que nunca veio (o alvará na tolerância de janeiro "venceu")
    assert.deepEqual(
      pendenciaDaAtivacao({ situacao: 'regular', pendencias: ['estatuto', 'alvara'], pendencias_ate: '2027-01-01', nunca_vieram: ['estatuto'] }),
      { itens: ['estatuto'], ate: '2027-01-01' },
    )
    assert.equal(pendenciaDaAtivacao({ situacao: 'regular', pendencias: ['alvara'], pendencias_ate: '2027-01-31', nunca_vieram: [] }), null)
    // o novo chegou e espera a conferência (sem data), ou a igreja já está suspensa: não é isto
    assert.equal(pendenciaDaAtivacao({ situacao: 'regular', pendencias: ['alvara'], pendencias_ate: null, nunca_vieram: ['alvara'] }), null)
    assert.equal(pendenciaDaAtivacao({ situacao: 'suspensa', pendencias: [], pendencias_ate: null, nunca_vieram: [...tudo] }), null)
  })

  it('a nota dos prazos na Minha igreja › Documentos: a data da regularização, como no Início, e a suspensão no dia seguinte', () => {
    const tres = ['estatuto', 'ata_diretoria', 'alvara'] as const
    const avisos =
      'Os avisos dos vencimentos chegam a você, presidente da igreja, pelo sino: 60 e 30 dias antes. A responsabilidade é sua; a secretaria não acompanha os prazos.'
    const regra = 'Passou do prazo sem o documento, a igreja fica suspensa no dia seguinte.'
    // a igreja ativada sem 3 documentos (a Q5): a mesma frase e a mesma data do Início do pastor
    assert.equal(
      notaDosPrazosDaIgreja({ situacao: 'regular', pendencias: [...tres], pendencias_ate: '2026-12-28', nunca_vieram: [...tres] }),
      `${avisos} A igreja está em regularização: mande 3 itens até 28/12/2026; depois, ela fica suspensa. ${regra}`,
    )
    assert.equal(
      notaDosPrazosDaIgreja({ situacao: 'regular', pendencias: ['alvara'], pendencias_ate: '2026-12-28', nunca_vieram: ['alvara'] }),
      `${avisos} A igreja está em regularização: mande o alvará até 28/12/2026; depois, ela fica suspensa. ${regra}`,
    )
    // sem nada nos dias da ativação (em dia, o alvará na tolerância de janeiro ou a igreja já suspensa): só a regra
    assert.equal(notaDosPrazosDaIgreja({ situacao: 'regular', pendencias: [], pendencias_ate: null, nunca_vieram: [] }), `${avisos} ${regra}`)
    assert.equal(notaDosPrazosDaIgreja({ situacao: 'regular', pendencias: ['alvara'], pendencias_ate: '2027-01-31', nunca_vieram: [] }), `${avisos} ${regra}`)
    assert.equal(notaDosPrazosDaIgreja({ situacao: 'suspensa', pendencias: [], pendencias_ate: null, nunca_vieram: [...tres] }), `${avisos} ${regra}`)
    // a regra antiga ("suspensa no mesmo dia") não volta
    assert.doesNotMatch(notaDosPrazosDaIgreja({ situacao: 'regular', pendencias: [], pendencias_ate: null, nunca_vieram: [] }), /mesmo dia/)
  })

  it('a tolerância do alvará que vence em 31/12: o dia em que acaba', () => {
    assert.equal(fimDaTolerancia(31), '31/01')
    assert.equal(fimDaTolerancia(15), '15/01')
    assert.equal(fimDaTolerancia(45), '14/02')
    assert.equal(fimDaTolerancia(0), null)
  })
})
