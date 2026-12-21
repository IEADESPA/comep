// "Valores e planos": quantos escolheram o ano inteiro e quantos pagam por mês contam só quem paga hoje (D-16).
// Rodar: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { avisoDaTroca, contarPlanos, explicacaoDaTroca, isencaoDoPlano, isentosPeloValor, vencidasQueFicam } from '../../src/telas/financeiro/planos.ts'

// Pessoas fictícias (só os ids importam aqui)
const ANA = 'a0000000-0000-4000-8000-000000000001'
const BRUNO = 'a0000000-0000-4000-8000-000000000002'
const CARLOS = 'a0000000-0000-4000-8000-000000000003'
const DAVI = 'a0000000-0000-4000-8000-000000000004'
const QUEM_SAIU = 'a0000000-0000-4000-8000-000000000005'

describe('Os planos em "Valores e planos" (D-16)', () => {
  it('o plano de quem não é mais associado não conta (a homologação viu "268 escolheram o ano inteiro; os outros 0")', () => {
    const planos = [
      { pessoa_id: QUEM_SAIU, tipo: 'anual' as const },
      { pessoa_id: 'a0000000-0000-4000-8000-000000000006', tipo: 'anual' as const },
      { pessoa_id: ANA, tipo: 'anual' as const },
    ]
    const associados = [
      { pessoa_id: ANA, jubilado: false },
      { pessoa_id: BRUNO, jubilado: false },
      { pessoa_id: CARLOS, jubilado: false },
    ]
    assert.deepEqual(contarPlanos(planos, associados), { anual: 1, mensal: 2, pagantes: 3 })
  })

  it('o jubilado é isento: nem o plano dele nem ele entram na conta', () => {
    const planos = [
      { pessoa_id: DAVI, tipo: 'anual' as const },
      { pessoa_id: ANA, tipo: 'anual' as const },
    ]
    const associados = [
      { pessoa_id: ANA, jubilado: false },
      { pessoa_id: BRUNO, jubilado: false },
      { pessoa_id: DAVI, jubilado: true },
    ]
    assert.deepEqual(contarPlanos(planos, associados), { anual: 1, mensal: 1, pagantes: 2 })
  })

  it('quem não escolheu, ou escolheu o mês, paga por mês', () => {
    const planos = [{ pessoa_id: BRUNO, tipo: 'mensal' as const }]
    const associados = [
      { pessoa_id: ANA, jubilado: false },
      { pessoa_id: BRUNO, jubilado: false },
    ]
    assert.deepEqual(contarPlanos(planos, associados), { anual: 0, mensal: 2, pagantes: 2 })
  })

  it('o ano inteiro e o mês somam sempre os que pagam, mesmo com o plano repetido', () => {
    const planos = [
      { pessoa_id: ANA, tipo: 'anual' as const },
      { pessoa_id: ANA, tipo: 'anual' as const },
      { pessoa_id: CARLOS, tipo: 'anual' as const },
    ]
    const associados = [
      { pessoa_id: ANA, jubilado: false },
      { pessoa_id: CARLOS, jubilado: false },
    ]
    const r = contarPlanos(planos, associados)
    assert.deepEqual(r, { anual: 2, mensal: 0, pagantes: 2 })
    assert.equal(r.anual + r.mensal, r.pagantes)
  })

  it('sem associados, tudo zero', () => {
    assert.deepEqual(contarPlanos([{ pessoa_id: QUEM_SAIU, tipo: 'anual' }], []), { anual: 0, mensal: 0, pagantes: 0 })
  })
})

describe('A isenção pelo valor do plano (R$ 0,00, issue #172)', () => {
  it('a isenção é do valor do plano da pessoa', () => {
    assert.equal(isencaoDoPlano('mensal', 0, 240), 'mensalidade')
    assert.equal(isencaoDoPlano('anual', 0, 240), null)
    assert.equal(isencaoDoPlano('mensal', 20, 0), null)
    assert.equal(isencaoDoPlano('anual', 20, 0), 'anuidade')
  })

  it('sem valor anual em vigor, quem escolheu o ano é cobrado por mês; sem valor nenhum, não é isenção', () => {
    assert.equal(isencaoDoPlano('anual', 0, undefined), 'mensalidade')
    assert.equal(isencaoDoPlano('anual', 20, undefined), null)
    assert.equal(isencaoDoPlano('mensal', undefined, undefined), null)
  })

  it('a tesouraria separa o isento de quem paga, pela categoria e pelo plano', () => {
    const valor = (categoria: string, tipo: string, v: number) => ({ categoria, tipo, valor: v })
    const vigentes = [valor('nao_presidente', 'mensal', 0), valor('nao_presidente', 'anual', 240), valor('presidente_igreja', 'mensal', 40), valor('presidente_igreja', 'anual', 0)]
    const de = (pessoa_id: string, categoria_contribuicao: string) => ({ pessoa_id, categoria_contribuicao })
    const pessoas = [de('por-mes', 'nao_presidente'), de('por-ano', 'nao_presidente'), de('preside', 'presidente_igreja'), de('preside-por-ano', 'presidente_igreja'), de('jubilado', 'jubilado')]
    const planos = [{ pessoa_id: 'por-ano', tipo: 'anual' as const }, { pessoa_id: 'preside-por-ano', tipo: 'anual' as const }]
    assert.deepEqual([...isentosPeloValor(pessoas, planos, vigentes)], ['por-mes', 'preside-por-ano'])
    assert.equal(isentosPeloValor(pessoas, planos, []).size, 0)
  })
})

describe('A troca para a anuidade de R$ 0,00 não apaga o que já venceu (#172)', () => {
  const mes = (competencia: string) => ({ competencia, vencimento: competencia.replace(/01$/, '10') })
  const anuidade = (vigente_desde: string, valor: number) => ({ vigente_desde, valor })
  const meses = ['2027-08-01', '2027-09-01', '2027-10-01', '2027-11-01', '2027-12-01'].map(mes)
  const quais = (anuidades: { vigente_desde: string; valor: number }[], hoje: string) => vencidasQueFicam(meses, anuidades, hoje).map((c) => c.competencia.slice(0, 7))

  it('ficam as vencidas dos meses em que a anuidade é de R$ 0,00; a que vence hoje ainda sai', () => {
    assert.deepEqual(quais([anuidade('2027-04-01', 0)], '2027-10-10'), ['2027-08', '2027-09'])
    assert.deepEqual(quais([anuidade('2027-04-01', 0)], '2027-10-11'), ['2027-08', '2027-09', '2027-10'])
  })

  it('cada mês pela anuidade em vigor nele, venham os valores em que ordem vierem', () => {
    const ateSetembro = [anuidade('2027-04-01', 0), anuidade('2027-10-01', 240)]
    assert.deepEqual(quais(ateSetembro, '2027-12-31'), ['2027-08', '2027-09'])
    assert.deepEqual(quais([...ateSetembro].reverse(), '2027-12-31'), ['2027-08', '2027-09'])
    assert.deepEqual(quais([anuidade('2027-10-01', 0), anuidade('2027-04-01', 240)], '2027-11-15'), ['2027-10', '2027-11'])
    // sem anuidade de R$ 0,00, ou sem anuidade nenhuma, nada fica por causa dela
    assert.deepEqual(quais([anuidade('2027-04-01', 240)], '2027-12-31'), [])
    assert.deepEqual(quais([], '2027-12-31'), [])
  })

  it('o aviso depois da troca vale também quando nasce uma anuidade dos meses que se pagam', () => {
    assert.equal(avisoDaTroca('anual', 'anuidade', false), 'Plano anual escolhido: ficam isentos os meses por vencer em que a anuidade é de R$ 0,00.')
    assert.equal(avisoDaTroca('mensal', 'mensalidade', true), 'Plano mensal escolhido: ficam isentos os meses por vencer em que a mensalidade é de R$ 0,00.')
    assert.equal(avisoDaTroca('mensal', null, false), 'Plano mensal escolhido.')
    // sem data: com menos de 12 meses em aberto, a anuidade é proporcional e vence antes da AGO
    assert.equal(avisoDaTroca('anual', null, false), 'Plano anual escolhido: uma anuidade só, no lugar das mensalidades.')
    assert.equal(avisoDaTroca('anual', null, true), 'Plano anual escolhido: as mensalidades deste mês até março viraram uma anuidade proporcional.')
  })

  it('o que a troca faz, à vista antes de confirmar (#182)', () => {
    assert.equal(explicacaoDaTroca('anual', null, false), 'No plano anual, as mensalidades em aberto viram uma anuidade só. A do exercício inteiro vence na data da AGO de abril.')
    assert.equal(explicacaoDaTroca('anual', null, true), 'No plano anual, as mensalidades em aberto deste mês até março viram uma anuidade proporcional.')
    assert.equal(explicacaoDaTroca('mensal', null, false), 'No plano mensal, a anuidade em aberto dá lugar às mensalidades do exercício, também as que já venceram.')
    assert.equal(explicacaoDaTroca('anual', 'anuidade', false), 'No plano anual, ficam isentos os meses por vencer em que a anuidade é de R$ 0,00.')
  })
})
