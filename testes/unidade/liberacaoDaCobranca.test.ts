// Os textos da tela "Liberar a cobrança automática" (issue #135; a 10.12 revista da rodada 42, aprovada em 09/12/2026).
// O banco diz o que nasce (testes/banco/liberar_cobranca_tela.test.ts); aqui, como a tela conta. Dados de mentira.
// Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  avisoSemAssembleia,
  avisosDosValores,
  linhasDaAssembleia,
  linhasDosValores,
  mesesDoExercicio,
  oQueVaiNascer,
  passosDaEspera,
  passosDesdeALiberacao,
  porQueNaoLibera,
  quemLiberou,
  somarMeses,
  textoDasMensalidades,
  textoDoAnual,
  textoDosAssociados,
  valoresDeDepois,
  type SituacaoDaLiberacao,
  type Trecho,
  type ValorDaLiberacao,
} from '../../src/utilitarios/liberacaoDaCobranca.ts'

/** O texto corrido (o espaço que não quebra, do "R$", vira espaço comum). */
const texto = (trechos: Trecho[]) =>
  trechos
    .map((t) => (typeof t === 'string' ? t : t.forte))
    .join('')
    .replace(/\u00a0/g, ' ')

const valor = (categoria: ValorDaLiberacao['categoria'], tipo: 'mensal' | 'anual', v: number, extra: Partial<ValorDaLiberacao> = {}): ValorDaLiberacao => ({
  id: `${categoria}-${tipo}`,
  categoria,
  tipo,
  valor: v,
  vigente_desde: '2027-04-01',
  aprovado_em_assembleia: '2027-04-24',
  ata: '02/2027',
  assembleia: 'AGO',
  lancado_por: 'Carlos Souza (de mentira)',
  lancado_em: '2027-04-26T13:12:00Z',
  depois: false,
  sem_assembleia: false,
  ...extra,
})

const VALORES = [
  valor('presidente_igreja', 'mensal', 30),
  valor('presidente_igreja', 'anual', 330),
  valor('nao_presidente', 'mensal', 20),
  valor('nao_presidente', 'anual', 220),
]

/** Liberada em 26/04/2027 (abril já venceu em 10/04): 11 mensalidades, o anual 11/12. */
function situacao(extra: Partial<SituacaoDaLiberacao> = {}, nasce: Partial<SituacaoDaLiberacao['nasce']> = {}): SituacaoDaLiberacao {
  return {
    hoje: '2027-04-26',
    exercicio: 2027,
    dia_vencimento: 10,
    liberada_em: null,
    liberada_primeira_competencia: null,
    liberada_as: null,
    liberada_por: null,
    liberada_por_papel: null,
    geradas_na_liberacao: null,
    pode_liberar: true,
    categorias_sem_mensalidade: [],
    ativos: 41,
    jubilados: 3,
    exercicio_dos_valores: 2027,
    valores: VALORES,
    nasce: {
      exercicio: 2027,
      primeira_competencia: '2027-05-01',
      mensalidades: 11,
      primeiro_vencimento: '2027-05-10',
      meses_do_anual: 11,
      vencimento_anual: '2027-05-10',
      anual: [
        { categoria: 'presidente_igreja', inteiro: 330, valor: 302.5, mes_a_mes: false },
        { categoria: 'nao_presidente', inteiro: 220, valor: 201.67, mes_a_mes: false },
      ],
      ...nasce,
    },
    ...extra,
  }
}

const dia = (instante: string) => new Date(instante).toLocaleDateString('pt-BR', { timeZone: 'America/Belem' })

describe('a confirmação (o desenho aprovado: liberada em 26/04/2027)', () => {
  it('os 12 meses: abril riscado ("não nasce"), maio é a 1ª, os outros com o ano', () => {
    const meses = mesesDoExercicio(situacao())
    assert.equal(meses.length, 12)
    assert.deepEqual(meses[0], { sigla: 'ABR', rotulo: 'não nasce', estado: 'nao-nasce' })
    assert.deepEqual(meses[1], { sigla: 'MAI', rotulo: '1ª', estado: 'primeira' })
    assert.deepEqual(meses[8], { sigla: 'DEZ', rotulo: '2027', estado: 'nasce' })
    assert.deepEqual(meses[11], { sigla: 'MAR', rotulo: '2028', estado: 'nasce' })
  })

  it('o texto das mensalidades, com o mês que não nasce e o dia que passou', () => {
    assert.equal(
      texto(textoDasMensalidades(situacao())),
      '11 mensalidades, de maio de 2027 a março de 2028; a 1ª vence em 10/05/2027. Abril não nasce: o dia 10/04 já passou.',
    )
    // liberada até o dia 10: as 12, nada riscado
    const em05 = situacao({ hoje: '2027-04-05' }, { primeira_competencia: '2027-04-01', mensalidades: 12, primeiro_vencimento: '2027-04-10' })
    assert.equal(texto(textoDasMensalidades(em05)), '12 mensalidades, de abril de 2027 a março de 2028; a 1ª vence em 10/04/2027.')
    assert.ok(mesesDoExercicio(em05).every((m) => m.estado !== 'nao-nasce'))
    // dois meses que não nascem
    const em15deMaio = situacao({ hoje: '2027-05-15' }, { primeira_competencia: '2027-06-01', mensalidades: 10, primeiro_vencimento: '2027-06-10' })
    assert.match(texto(textoDasMensalidades(em15deMaio)), /Abril e maio não nascem: o dia 10\/05 já passou\.$/)
  })

  it('liberada em março, nada nasce no exercício que acaba: a rotina gera em 01/04', () => {
    const marco = situacao({ hoje: '2027-03-05', exercicio: 2026 }, { exercicio: 2026, primeira_competencia: null, mensalidades: 0, primeiro_vencimento: null, anual: [] })
    assert.equal(texto(textoDasMensalidades(marco)), 'Nada nasce em 2026/2027: as cobranças de 2027/2028 nascem em 01/04/2027, pela rotina.')
    assert.ok(mesesDoExercicio(marco).every((m) => m.estado === 'nao-nasce'))
    assert.equal(textoDoAnual(marco, false), null)
  })

  it('o plano anual proporcional (R1), com os dois valores, e o curto do celular', () => {
    assert.equal(
      texto(textoDoAnual(situacao(), false) ?? []),
      'Plano anual: cobre de maio a março, 11/12 do valor (R$ 302,50 e R$ 201,67), e vence em 10/05/2027.',
    )
    assert.equal(texto(textoDoAnual(situacao(), true) ?? []), 'Plano anual: 11/12 do valor, vence em 10/05/2027.')
    const inteiro = situacao({}, { meses_do_anual: 12, vencimento_anual: '2027-04-30', anual: [{ categoria: 'presidente_igreja', inteiro: 330, valor: 330, mes_a_mes: false }] })
    assert.equal(texto(textoDoAnual(inteiro, false) ?? []), 'Plano anual: o valor inteiro (R$ 330,00), vence em 30/04/2027.')
  })

  it('com um valor novo já lançado no meio do exercício, os meses têm valores diferentes: "cada mês pelo valor em vigor nele" (N2)', () => {
    const mesAMes = situacao({}, {
      anual: [
        { categoria: 'presidente_igreja', inteiro: 330, valor: 330, mes_a_mes: true },
        { categoria: 'nao_presidente', inteiro: 220, valor: 229.17, mes_a_mes: true },
      ],
    })
    assert.equal(
      texto(textoDoAnual(mesAMes, false) ?? []),
      'Plano anual: cobre de maio a março, cada mês pelo valor em vigor nele (R$ 330,00 e R$ 229,17), e vence em 10/05/2027.',
    )
    assert.equal(texto(textoDoAnual(mesAMes, true) ?? []), 'Plano anual: cada mês pelo valor em vigor nele, vence em 10/05/2027.')
    // os 12 meses também: não é "o valor inteiro"; basta uma categoria com o valor novo
    const doze = situacao(
      {},
      {
        meses_do_anual: 12,
        primeira_competencia: '2027-04-01',
        vencimento_anual: '2027-04-30',
        anual: [
          { categoria: 'presidente_igreja', inteiro: 330, valor: 357.5, mes_a_mes: true },
          { categoria: 'nao_presidente', inteiro: 220, valor: 220, mes_a_mes: false },
        ],
      },
    )
    assert.equal(
      texto(textoDoAnual(doze, false) ?? []),
      'Plano anual: cobre de abril a março, cada mês pelo valor em vigor nele (R$ 357,50 e R$ 220,00), e vence em 30/04/2027.',
    )
  })

  it('quem recebe: os ativos menos os jubilados; gera na hora (a pergunta 3)', () => {
    assert.equal(texto(textoDosAssociados(situacao(), false)), '41 associados ativos: 38 recebem a cobrança; os 3 jubilados, não. Gera na hora, ao liberar.')
    assert.equal(texto(textoDosAssociados(situacao(), true)), '38 associados recebem; os 3 jubilados, não. Gera na hora.')
    assert.equal(texto(textoDosAssociados(situacao({ ativos: 5, jubilados: 0 }), true)), '5 associados recebem. Gera na hora.')
    assert.equal(texto(textoDosAssociados(situacao({ ativos: 2, jubilados: 1 }), false)), '2 associados ativos: 1 recebe a cobrança; o jubilado, não. Gera na hora, ao liberar.')
  })

  describe('a mensalidade de R$ 0,00 isenta (issue #172)', () => {
    const zero = (tipo: 'mensal' | 'anual', v = 0) => (['presidente_igreja', 'nao_presidente'] as const).map((c) => valor(c, tipo, v))
    const nadaPorMes = { primeira_competencia: null, mensalidades: 0, primeiro_vencimento: null }

    it('os isentos não entram em quem recebe a cobrança', () => {
      assert.equal(
        texto(textoDosAssociados(situacao({ isentos: 12 }), false)),
        '41 associados ativos: 26 recebem a cobrança; os 3 jubilados e os 12 isentos (R$ 0,00), não. Gera na hora, ao liberar.',
      )
      assert.equal(texto(textoDosAssociados(situacao({ jubilados: 0, isentos: 1 }), true)), '40 associados recebem; o isento (R$ 0,00), não. Gera na hora.')
    })

    it('com todas as mensalidades em R$ 0,00, nada nasce por causa do valor, e não porque o exercício acaba', () => {
      const isentos = situacao({ valores: [...zero('mensal'), ...zero('anual')], isentos: 38 }, { ...nadaPorMes, vencimento_anual: null, anual: [] })
      const nada = 'Nenhuma mensalidade nasce: as lançadas são de R$ 0,00 (isentas).'
      assert.equal(texto(textoDasMensalidades(isentos)), nada)
      assert.deepEqual(oQueVaiNascer(isentos).map(texto), [nada])
      assert.equal(textoDoAnual(isentos, false), null)
      assert.ok(mesesDoExercicio(isentos).every((m) => m.estado === 'nao-nasce'))
    })

    it('a isenção só da mensalidade: o plano anual nasce, e a tela diz', () => {
      const soOAno = situacao({ valores: [...zero('mensal'), ...zero('anual', 240)] }, nadaPorMes)
      assert.equal(
        texto(textoDoAnual(soOAno, false) ?? []),
        'Plano anual: cobre de maio a março, 11/12 do valor (R$ 302,50 e R$ 201,67), e vence em 10/05/2027.',
      )
      assert.deepEqual(oQueVaiNascer(soOAno).map(texto), [
        'Nenhuma mensalidade nasce: as lançadas são de R$ 0,00 (isentas).',
        'Plano anual: 11/12 do valor, vence em 10/05/2027.',
      ])
    })

    it('a anuidade de uma categoria já vale e a da outra só deixa de ser zero em outubro: os dois vencimentos', () => {
      const anual = [
        { categoria: 'presidente_igreja' as const, inteiro: 480, valor: 440, mes_a_mes: false, vencimento: '2027-05-10' },
        { categoria: 'nao_presidente' as const, inteiro: 0, valor: 120, mes_a_mes: true, vencimento: '2027-10-10' },
      ]
      assert.equal(
        texto(textoDoAnual(situacao({}, { anual }), false) ?? []),
        'Plano anual: cobre de maio a março, cada mês pelo valor em vigor nele (R$ 440,00 e R$ 120,00), e vence em 10/05/2027 ou 10/10/2027, conforme a categoria.',
      )
      assert.equal(
        texto(textoDoAnual(situacao({}, { anual }), true) ?? []),
        'Plano anual: cada mês pelo valor em vigor nele, vence em 10/05/2027 ou 10/10/2027, conforme a categoria.',
      )
      // o mesmo dia nas duas: diz uma vez só
      const juntas = anual.map((a) => ({ ...a, vencimento: '2027-05-10' }))
      assert.match(texto(textoDoAnual(situacao({}, { anual: juntas }), false) ?? []), /, e vence em 10\/05\/2027\.$/)
    })

    it('quando o exercício acaba, com uma categoria só isenta ou sem mensalidade nenhuma, o motivo é o fim do exercício', () => {
      const umaPaga = [valor('presidente_igreja', 'mensal', 30), valor('nao_presidente', 'mensal', 0)]
      for (const valores of [umaPaga, []]) {
        assert.equal(
          texto(textoDasMensalidades(situacao({ hoje: '2028-03-20', valores }, { ...nadaPorMes, vencimento_anual: null, anual: [] }))),
          'Nada nasce em 2027/2028: as cobranças de 2028/2029 nascem em 01/04/2028, pela rotina.',
        )
      }
    })

    it('os meses do começo sem mensalidade a cobrar (R$ 0,00, ou nenhum valor ainda) não nascem por isso, e não porque o dia passou', () => {
      const desdeOutubro = situacao({ hoje: '2027-04-05' }, { primeira_competencia: '2027-10-01', mensalidades: 6, primeiro_vencimento: '2027-10-10' })
      assert.equal(
        texto(textoDasMensalidades(desdeOutubro)),
        '6 mensalidades, de outubro de 2027 a março de 2028; a 1ª vence em 10/10/2027. De abril a setembro não nascem: nenhuma categoria tem mensalidade a cobrar até lá.',
      )
    })
  })
})

describe('antes da liberação', () => {
  it('os passos: sem a assembleia, o 1º é o de agora; com ela, falta liberar', () => {
    const sem = passosDaEspera(situacao({ pode_liberar: false }), 'tesouraria')
    assert.deepEqual(
      sem.map((p) => p.estado),
      ['agora', 'depois', 'depois', 'depois'],
    )
    assert.equal(sem[2].detalhe, 'você ou a presidência, uma vez só')
    assert.equal(sem[3].titulo, 'Na hora, ao liberar')
    assert.deepEqual(
      passosDaEspera(situacao(), 'presidencia').map((p) => p.estado),
      ['feito', 'feito', 'agora', 'depois'],
    )
    assert.equal(passosDaEspera(situacao(), 'presidencia')[2].detalhe, 'você ou a tesouraria, uma vez só')
    assert.equal(passosDaEspera(situacao(), 'so-ver')[2].detalhe, 'a tesouraria ou a presidência, uma vez só')
  })

  it('por que não libera: sem a assembleia, ou sem nenhum valor', () => {
    assert.equal(
      texto(porQueNaoLibera(situacao({ pode_liberar: false }))),
      'Os valores de 2027/2028 ainda não têm a assembleia que os aprovou. Lance a data e a ata em Valores e planos; se a assembleia manteve os valores, é só informar as duas.',
    )
    assert.match(texto(porQueNaoLibera(situacao({ pode_liberar: false, valores: [] }))), /^Ainda não há valor de mensalidade e de anuidade lançado para 2027\/2028/)
  })

  // a coordenação do projeto, em 16/12/2026 (issue #144)
  it('a categoria que paga e está sem a mensalidade em vigor: o nome no porquê, e na lista o que falta e o caminho', () => {
    const falta = situacao({ pode_liberar: false, categorias_sem_mensalidade: [{ categoria: 'nao_presidente', comeca_em: null, lancar_desde: '2027-05-01', liberar_em: null }] })
    assert.equal(
      texto(porQueNaoLibera(falta)),
      'Para liberar, toda categoria que paga precisa da mensalidade já em vigor. Falta a de Os demais ministros. Lance em Valores e planos, com a data da assembleia e a ata.',
    )
    const semMensalidade = 'Os demais ministros: sem a mensalidade. Lance a que vale desde 01/05/2027 em Valores e planos, com a data da assembleia e a ata.'
    assert.deepEqual(avisosDosValores(falta), [semMensalidade])
    // as duas categorias, uma delas com a mensalidade só para depois (esperar não resolve a outra: só se fala em lançar), e a
    // assembleia faltando nos valores lançados
    const tudo = situacao({
      pode_liberar: false,
      valores: VALORES.map((v) => ({ ...v, sem_assembleia: true, aprovado_em_assembleia: null, ata: null })),
      categorias_sem_mensalidade: [
        { categoria: 'presidente_igreja', comeca_em: '2027-10-01', lancar_desde: '2027-05-01', liberar_em: '2027-09-11' },
        { categoria: 'nao_presidente', comeca_em: null, lancar_desde: '2027-05-01', liberar_em: null },
      ],
    })
    assert.equal(
      texto(porQueNaoLibera(tudo)),
      'Para liberar, toda categoria que paga precisa da mensalidade já em vigor. Falta a de Presidente da igreja e a de Os demais ministros. Lance em Valores e planos, com a data da assembleia e a ata. Há valores já lançados sem a assembleia: lance também a data e a ata.',
    )
    assert.deepEqual(avisosDosValores(tudo), [
      'Presidente da igreja: a mensalidade só começa em 01/10/2027. Lance a que vale desde 01/05/2027 em Valores e planos, com a data da assembleia e a ata.',
      semMensalidade,
      'Sem a assembleia que os aprovou: são os valores lançados na transição.',
    ])
  })

  // issue #175: a assembleia pode não ter aprovado a mensalidade desse mês; aí, a saída é esperar
  it('a mensalidade que só começa depois: as duas saídas, lançar a do mês ou esperar, com o dia em que dá para liberar', () => {
    const so = (...categorias: NonNullable<SituacaoDaLiberacao['categorias_sem_mensalidade']>) =>
      situacao({ hoje: '2027-03-05', pode_liberar: false, categorias_sem_mensalidade: categorias })
    const demais = { categoria: 'nao_presidente', comeca_em: '2027-04-01', lancar_desde: '2027-03-01', liberar_em: '2027-03-11' } as const
    assert.equal(
      texto(porQueNaoLibera(so(demais))),
      'Para liberar, toda categoria que paga precisa da mensalidade já em vigor. Falta a de Os demais ministros. Lance em Valores e planos, com a data da assembleia e a ata, ou espere para liberar a partir de 11/03/2027.',
    )
    assert.deepEqual(avisosDosValores(so(demais)), [
      'Os demais ministros: a mensalidade só começa em 01/04/2027. Lance a que vale desde 01/03/2027 em Valores e planos, com a data da assembleia e a ata.',
      'Ou espere para liberar a partir de 11/03/2027.',
    ])
    // as duas: o dia é um só, o da que demora mais, dito uma vez
    const presidente = { categoria: 'presidente_igreja', comeca_em: '2027-05-01', lancar_desde: '2027-03-01', liberar_em: '2027-04-11' } as const
    assert.match(texto(porQueNaoLibera(so(presidente, demais))), /e a ata, ou espere para liberar a partir de 11\/04\/2027\.$/)
    assert.deepEqual(avisosDosValores(so(presidente, demais)), [
      'Presidente da igreja: a mensalidade só começa em 01/05/2027. Lance a que vale desde 01/03/2027 em Valores e planos, com a data da assembleia e a ata.',
      'Os demais ministros: a mensalidade só começa em 01/04/2027. Lance a que vale desde 01/03/2027 em Valores e planos, com a data da assembleia e a ata.',
      'Ou espere para liberar a partir de 11/04/2027.',
    ])
  })

  it('sem falta nenhuma, a lista do que falta fica vazia (também com o banco de antes, que não manda as categorias)', () => {
    assert.deepEqual(avisosDosValores(situacao()), [])
    assert.deepEqual(avisosDosValores(situacao({ categorias_sem_mensalidade: undefined })), [])
  })

  it('o que vai nascer: liberada até o 1º vencimento, e depois dele', () => {
    const em05 = situacao({ hoje: '2027-04-05' }, { primeira_competencia: '2027-04-01', mensalidades: 12, primeiro_vencimento: '2027-04-10' })
    assert.deepEqual(oQueVaiNascer(em05).map(texto), [
      'Liberada até 10/04/2027: abril a março, 12 mensalidades, a 1ª vence em 10/04.',
      'Liberada depois de 10/04: abril não nasce, porque já teria vencido. São 11 mensalidades, de maio a março.',
    ])
    // em março, antes do dia 10: só março; depois dele, nada
    const marco = situacao({}, { exercicio: 2026, primeira_competencia: '2027-03-01', mensalidades: 1, primeiro_vencimento: '2027-03-10' })
    assert.deepEqual(oQueVaiNascer(marco).map(texto), ['Liberada até 10/03/2027: março, 1 mensalidade, que vence em 10/03.'])
  })

  it('a tabela dos valores: por mês e por ano de cada categoria; o jubilado não paga; o de depois fica fora da tabela', () => {
    const comDepois = [...VALORES, valor('nao_presidente', 'mensal', 25, { id: 'outubro', vigente_desde: '2027-10-01', depois: true, sem_assembleia: true })]
    assert.deepEqual(linhasDosValores(comDepois), [
      { categoria: 'presidente_igreja', mes: 30, ano: 330 },
      { categoria: 'nao_presidente', mes: 20, ano: 220 },
      { categoria: 'jubilado', mes: null, ano: null },
    ])
    assert.deepEqual(valoresDeDepois(comDepois).map((t) => texto([t])), ['Os demais ministros, por mês: R$ 25,00 desde 01/10/2027 (sem a assembleia)'])
  })

  it('a assembleia que aprovou: uma linha por assembleia, com a ata e quem lançou', () => {
    assert.deepEqual(linhasDaAssembleia(VALORES, dia).map(texto), [
      'Aprovados na AGO de 24/04/2027 (ata nº 02/2027) · lançados por Carlos Souza (de mentira) em 26/04/2027.',
    ])
    const semEncontro = [valor('nao_presidente', 'mensal', 20, { assembleia: null, ata: 'Livro 3, fl. 12', lancado_por: null })]
    assert.deepEqual(linhasDaAssembleia(semEncontro, dia).map(texto), ['Aprovado na assembleia de 24/04/2027 (ata Livro 3, fl. 12) · lançado em 26/04/2027.'])
  })

  it('o aviso: todos sem a assembleia (a transição) ou só alguns', () => {
    assert.equal(avisoSemAssembleia(VALORES), null)
    const todos = VALORES.map((v) => ({ ...v, sem_assembleia: true, aprovado_em_assembleia: null, ata: null }))
    assert.equal(avisoSemAssembleia(todos), 'Sem a assembleia que os aprovou: são os valores lançados na transição.')
    assert.equal(avisoSemAssembleia([...VALORES, { ...VALORES[0], id: 'x', sem_assembleia: true }]), 'Falta a assembleia em 1 dos 5 valores: lance a data e a ata em Valores e planos.')
    assert.deepEqual(linhasDaAssembleia(todos, dia), [])
  })
})

describe('depois da liberação', () => {
  const liberada = situacao({
    hoje: '2027-04-27',
    pode_liberar: false,
    liberada_em: '2027-04-26',
    liberada_primeira_competencia: '2027-05-01',
    liberada_as: '2027-04-26T13:12:00Z',
    liberada_por: 'Carlos Souza',
    liberada_por_papel: 'tesouraria',
    geradas_na_liberacao: 338,
  })
  const hora = (instante: string) =>
    new Date(instante).toLocaleTimeString('pt-BR', { timeZone: 'America/Belem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).replace(':', 'h')

  it('quem liberou e quando (a hora da auditoria, em Parauapebas)', () => {
    assert.equal(texto(quemLiberou(liberada, hora)), 'em 26/04/2027, às 10h12, por Carlos Souza (tesouraria) · na auditoria')
    // liberada pelo dono do banco (o comep-teste): só a data
    assert.equal(texto(quemLiberou(situacao({ liberada_em: '2000-01-01' }), hora)), 'em 01/01/2000 · na auditoria')
    assert.deepEqual(quemLiberou(situacao(), hora), [])
  })

  it('desde a liberação: liberada, as que nasceram na hora, a rotina e o 1º vencimento', () => {
    assert.deepEqual(passosDesdeALiberacao(liberada), [
      { titulo: '26/04/2027 · liberada', detalhe: 'Carlos Souza, tesouraria', estado: 'feito' },
      { titulo: '26/04/2027, na hora · 338 cobranças', detalhe: 'abril não nasceu: o dia 10/04 já tinha passado', estado: 'feito' },
      { titulo: 'Todo dia, às 3 h', detalhe: 'o sistema gera o que faltar, como para quem se associar depois', estado: 'agora' },
      { titulo: '10/05/2027 · 1º vencimento', detalhe: 'maio e o plano anual', estado: 'depois' },
    ])
    // passado o 1º vencimento, ele vem antes da rotina (a ordem do tempo)
    const depois = passosDesdeALiberacao({ ...liberada, hoje: '2027-06-01' })
    assert.deepEqual(
      depois.map((p) => p.estado),
      ['feito', 'feito', 'feito', 'agora'],
    )
    // liberada no dia 05/04: nenhuma nasceu vencida
    const cedo = passosDesdeALiberacao({ ...liberada, liberada_em: '2027-04-05', liberada_primeira_competencia: '2027-04-01' })
    assert.equal(cedo[1].detalhe, 'nenhuma nasceu vencida')
  })

  it('somar meses passa do ano', () => {
    assert.equal(somarMeses('2027-12-01', 1), '2028-01-01')
    assert.equal(somarMeses('2027-05-01', -1), '2027-04-01')
    assert.equal(somarMeses('2027-01-01', -1), '2026-12-01')
  })
})
