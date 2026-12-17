// Os textos do reajuste das cobranças em aberto (issue #136; a 10.13 da rodada 42, aprovada em 09/12/2026). O banco diz
// o que muda (testes/banco/reajuste_cobrancas.test.ts); aqui, como a tela conta, com os números do desenho aprovado.
// Dados de mentira. Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { Trecho } from '../../src/utilitarios/liberacaoDaCobranca.ts'
import {
  algumasReajustadas,
  comecoNoExercicio,
  efeitosDoReajuste,
  eraDaCobranca,
  faixaDoAssociado,
  ficamDeFora,
  grupoDoAviso,
  grupoEscolhido,
  linhasDaPrevia,
  linhasDoAviso,
  mesDaReajustada,
  mesesDoAnualCurto,
  mesesParaComecar,
  notaDoAnual,
  notaDoComeco,
  opcaoDoGrupo,
  opcoesDoValorNovo,
  primeiroMes,
  quemFez,
  reajusteQueVale,
  subtituloDaConfirmacao,
  textoDoAviso,
  textoDoFeito,
  textoDoQueFicou,
  tituloDasLinhasDoAviso,
  tituloDoAviso,
  valoresDoGrupo,
  type GrupoDoReajuste,
  type PreviaDoReajuste,
  type ReajusteFeito,
  type SituacaoDosReajustes,
} from '../../src/utilitarios/reajusteDasCobrancas.ts'

const sem = (t: string) => t.replace(/ /g, ' ')
const texto = (trechos: Trecho[]) => sem(trechos.map((t) => (typeof t === 'string' ? t : t.forte)).join(''))
const negritos = (trechos: Trecho[]) => trechos.filter((t) => typeof t !== 'string').map((t) => (t as { forte: string }).forte)

const grupoDeAbril: GrupoDoReajuste = {
  vigente_desde: '2027-04-01',
  primeiro_mes: '2027-04-01',
  a_partir_de: '2027-04-01',
  aprovado_em_assembleia: '2027-04-24',
  ata: '02/2027',
  assembleia: 'AGO',
  sem_assembleia: false,
  lancado_por: 'Carlos Souza',
  lancado_em: '2027-04-26T13:00:00Z',
  valor_de_hoje: true,
  valores: [
    { categoria: 'presidente_igreja', tipo: 'mensal', valor: 30 },
    { categoria: 'presidente_igreja', tipo: 'anual', valor: 330 },
    { categoria: 'nao_presidente', tipo: 'mensal', valor: 20 },
    { categoria: 'nao_presidente', tipo: 'anual', valor: 220 },
  ],
  pendentes: 0,
  a_conferir: 0,
  associados: 0,
  linhas: [],
}

const grupoDeOutubro: GrupoDoReajuste = {
  vigente_desde: '2027-10-01',
  primeiro_mes: '2027-10-01',
  a_partir_de: '2027-10-01',
  aprovado_em_assembleia: '2027-09-28',
  ata: '05/2027',
  assembleia: 'AGE',
  sem_assembleia: false,
  lancado_por: 'Carlos Souza',
  lancado_em: '2027-09-30T18:30:00Z',
  valor_de_hoje: false,
  valores: [
    { categoria: 'presidente_igreja', tipo: 'mensal', valor: 35 },
    { categoria: 'presidente_igreja', tipo: 'anual', valor: 385 },
    { categoria: 'nao_presidente', tipo: 'mensal', valor: 25 },
    { categoria: 'nao_presidente', tipo: 'anual', valor: 275 },
  ],
  pendentes: 173,
  a_conferir: 2,
  associados: 32,
  linhas: [
    { categoria: 'presidente_igreja', tipo: 'mensal', cobrancas: 68 },
    { categoria: 'nao_presidente', tipo: 'mensal', cobrancas: 103 },
    { categoria: 'presidente_igreja', tipo: 'anual', cobrancas: 1 },
    { categoria: 'nao_presidente', tipo: 'anual', cobrancas: 1 },
  ],
}

const situacao = (grupos: GrupoDoReajuste[]): SituacaoDosReajustes => ({ hoje: '2027-09-30', exercicio: 2027, grupos, reajustes: [], reajustadas: [] })

const previa: PreviaDoReajuste = {
  vigente_desde: '2027-10-01',
  a_partir_de: '2027-10-01',
  exercicio: 2027,
  linhas: [
    { categoria: 'presidente_igreja', tipo: 'mensal', valor_antes: 30, valor_depois: 35, cobrancas: 68, diferenca: 340 },
    { categoria: 'nao_presidente', tipo: 'mensal', valor_antes: 20, valor_depois: 25, cobrancas: 103, diferenca: 515 },
    { categoria: null, tipo: 'anual', valor_antes: null, valor_depois: null, cobrancas: 2, diferenca: 55 },
  ],
  anuais: [
    { valor_antes: 302.5, valor_depois: 330, meses_antigos: 5, meses_novos: 6 },
    { valor_antes: 201.67, valor_depois: 229.17, meses_antigos: 5, meses_novos: 6 },
  ],
  cobrancas: 173,
  associados: 32,
  diferenca: 910,
  ficam_de_fora: { anuais_pagos: 6, mensais_pagas: 7, a_conferir: 2 },
}

const dia = (instante: string) => new Date(instante).toLocaleDateString('pt-BR', { timeZone: 'America/Belem' })
const hora = (instante: string) =>
  new Date(instante).toLocaleTimeString('pt-BR', { timeZone: 'America/Belem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).replace(':', 'h')

describe('Os textos do reajuste (#136, a 10.13 da rodada 42)', () => {
  it('o aviso amarelo, como no desenho', () => {
    const s = situacao([grupoDeAbril, grupoDeOutubro])
    const g = grupoDoAviso(s)
    assert.equal(g?.vigente_desde, '2027-10-01')
    assert.equal(tituloDoAviso(grupoDeOutubro), 'Há um valor novo desde 01/10/2027')
    assert.equal(
      texto(textoDoAviso(grupoDeOutubro, false)),
      'A AGE de 28/09/2027 mudou as mensalidades e a anuidade. 173 cobranças em aberto, de outubro em diante, ainda estão no valor antigo.',
    )
    assert.deepEqual(negritos(textoDoAviso(grupoDeOutubro, false)), ['173 cobranças em aberto'])
    assert.match(texto(textoDoAviso(grupoDeOutubro, true)), /no valor antigo\. Quem reajusta: a tesouraria ou a presidência\.$/)
    // uma só, e só o mensal
    const umaSo = { ...grupoDeOutubro, pendentes: 1, valores: grupoDeOutubro.valores.filter((v) => v.tipo === 'mensal') }
    assert.equal(
      texto(textoDoAviso(umaSo, false)),
      'A AGE de 28/09/2027 mudou as mensalidades. 1 cobrança em aberto, de outubro em diante, ainda está no valor antigo.',
    )
    // sem nada pendente, não há aviso
    assert.equal(grupoDoAviso(situacao([grupoDeAbril])), null)
  })

  it('as linhas de "No valor antigo, de outubro em diante"', () => {
    assert.equal(tituloDasLinhasDoAviso(grupoDeOutubro), 'No valor antigo, de outubro em diante')
    assert.deepEqual(linhasDoAviso(grupoDeOutubro), [
      { rotulo: 'Presidente da igreja · mensal', quantas: 68 },
      { rotulo: 'Os demais · mensal', quantas: 103 },
      { rotulo: 'Plano anual em aberto', quantas: 2 },
      { rotulo: 'Com comprovante a conferir (ficam de fora)', quantas: 2, fora: true },
    ])
  })

  it('as opções do valor novo e os meses para começar', () => {
    assert.equal(
      sem(valoresDoGrupo(grupoDeOutubro)),
      'presidente da igreja R$ 35,00 por mês e R$ 385,00 por ano; os demais R$ 25,00 e R$ 275,00',
    )
    const o = opcaoDoGrupo(grupoDeOutubro, false, dia)
    assert.equal(o.titulo, 'AGE de 28/09/2027 · vale desde 01/10/2027')
    assert.equal(
      sem(o.detalhe),
      'ata nº 05/2027 · lançado por Carlos Souza em 30/09/2027 · presidente da igreja R$ 35,00 por mês e R$ 385,00 por ano; os demais R$ 25,00 e R$ 275,00',
    )
    assert.deepEqual(opcaoDoGrupo(grupoDeOutubro, true, dia), { titulo: 'AGE de 28/09/2027', detalhe: 'vale desde 01/10/2027 · ata nº 05/2027' })
    assert.deepEqual(opcaoDoGrupo(grupoDeAbril, false, dia), {
      titulo: 'AGO de 24/04/2027 · vale desde 01/04/2027',
      detalhe: 'é o valor de hoje: já está nas cobranças',
    })
    assert.match(opcaoDoGrupo({ ...grupoDeOutubro, sem_assembleia: true }, false, dia).detalhe, /sem a assembleia/)
    // como no desenho: o valor mais novo primeiro (o de outubro, depois o de hoje); no celular, só os que dá para escolher
    assert.deepEqual(opcoesDoValorNovo([grupoDeAbril, grupoDeOutubro], false).map((g) => g.vigente_desde), ['2027-10-01', '2027-04-01'])
    assert.deepEqual(opcoesDoValorNovo([grupoDeAbril, grupoDeOutubro], true).map((g) => g.vigente_desde), ['2027-10-01'])
    // o do endereço, se pode; senão, o primeiro que pode
    assert.equal(grupoEscolhido(situacao([grupoDeAbril, grupoDeOutubro]), '2027-04-01')?.vigente_desde, '2027-10-01')
    assert.equal(grupoEscolhido(situacao([grupoDeAbril]), null), null)

    const meses = mesesParaComecar(grupoDeOutubro, 2027, false)
    assert.equal(meses.length, 6)
    assert.deepEqual(meses[0], { valor: '2027-10-01', rotulo: 'outubro de 2027 (a vigência)' })
    assert.deepEqual(meses.at(-1), { valor: '2028-03-01', rotulo: 'março de 2028' })
    assert.equal(mesesParaComecar(grupoDeOutubro, 2027, true)[0].rotulo, 'outubro de 2027')
    assert.equal(notaDoComeco(grupoDeOutubro, 2027), 'Não pode ser antes de outubro: até setembro valia o valor antigo. Pode ser depois, se a assembleia decidir assim.')
    assert.equal(primeiroMes('2027-10-01'), '2027-10-01')
    assert.equal(primeiroMes('2027-10-15'), '2027-11-01')
  })

  it('o valor de antes do exercício (o I4 do portão): o reajuste nele começa em abril', () => {
    // a AGE de fevereiro mudou o valor desde 01/03/2028, lançado depois de o exercício 2028 nascer
    const grupoDeMarco: GrupoDoReajuste = { ...grupoDeOutubro, vigente_desde: '2028-03-01', primeiro_mes: '2028-03-01', a_partir_de: '2028-04-01' }
    assert.equal(comecoNoExercicio(grupoDeMarco, 2028), '2028-04-01')
    assert.equal(comecoNoExercicio(grupoDeOutubro, 2027), '2027-10-01')
    const meses = mesesParaComecar(grupoDeMarco, 2028, false)
    assert.equal(meses.length, 12)
    assert.deepEqual(meses[0], { valor: '2028-04-01', rotulo: 'abril de 2028' })
    assert.deepEqual(meses.at(-1), { valor: '2029-03-01', rotulo: 'março de 2029' })
    assert.equal(
      notaDoComeco(grupoDeMarco, 2028),
      'O valor vale desde março de 2028: neste exercício, o reajuste começa em abril. Pode ser depois, se a assembleia decidir assim.',
    )
  })

  it('a prévia, a nota do anual (R3) e quem fica de fora', () => {
    assert.deepEqual(
      linhasDaPrevia(previa).map((l) => [l.rotulo, l.cobrancas, l.de, l.para, l.diferenca]),
      [
        ['Presidente da igreja · mensal', 68, 30, 35, 340],
        ['Os demais · mensal', 103, 20, 25, 515],
        ['Plano anual em aberto', 2, null, null, 55],
      ],
    )
    assert.equal(
      sem(notaDoAnual(previa, 'previa') ?? ''),
      '* O plano anual em aberto fica proporcional: 5 meses no valor antigo e 6 no novo (R$ 302,50 → R$ 330,00; R$ 201,67 → R$ 229,17).',
    )
    assert.equal(
      sem(notaDoAnual(previa, 'confirmacao') ?? ''),
      '* 5 meses no valor antigo e 6 no novo: R$ 302,50 → R$ 330,00 e R$ 201,67 → R$ 229,17.',
    )
    assert.equal(mesesDoAnualCurto(previa), '(5 meses antigos, 6 novos)')
    assert.equal(notaDoAnual({ ...previa, anuais: [] }, 'previa'), null)

    assert.deepEqual(ficamDeFora(previa, false), [
      { cor: 'verde', forte: '6 planos anuais pagos', resto: 'mantêm o valor até 31/03/2028' },
      { cor: 'verde', forte: '7 mensalidades já pagas', resto: 'de outubro em diante, pagas adiantado' },
      { cor: 'ambar', forte: '2 com comprovante a conferir', resto: 'a tesouraria confere antes; se recusar, voltam para o reajuste' },
      { cor: 'cinza', forte: 'abril a setembro', resto: 'antes da vigência: não mudam' },
    ])
    assert.deepEqual(ficamDeFora(previa, true), [
      { cor: 'verde', forte: '6 anuais pagos', resto: 'mantêm até 31/03/2028' },
      { cor: 'verde', forte: '7 já pagas', resto: 'pagas adiantado' },
      { cor: 'ambar', forte: '2 a conferir', resto: 'se recusadas, voltam ao reajuste' },
      { cor: 'cinza', forte: 'abril a setembro', resto: 'antes da vigência' },
    ])
    // começando depois da vigência (dezembro)
    const emDezembro = ficamDeFora({ ...previa, a_partir_de: '2027-12-01', ficam_de_fora: { anuais_pagos: 0, mensais_pagas: 0, a_conferir: 0 } }, false)
    assert.deepEqual(emDezembro, [{ cor: 'cinza', forte: 'abril a novembro', resto: 'antes do mês escolhido: não mudam' }])
  })

  it('a confirmação: o subtítulo e o que acontece', () => {
    assert.equal(texto(subtituloDaConfirmacao(grupoDeOutubro, '2027-10-01', 2027)), 'AGE de 28/09/2027 · ata nº 05/2027 · de outubro de 2027 a março de 2028')
    assert.deepEqual(efeitosDoReajuste(previa).map(texto), [
      '32 associados recebem um aviso no sino com o valor novo, desde quando e a assembleia.',
      'Não se desfaz por aqui. O valor antigo fica no histórico de cada cobrança, e o reajuste fica na auditoria com o seu nome.',
      'Os pagos e os 2 comprovantes a conferir não mudam.',
    ])
    // o reajuste para R$ 0,00 (issue #172): a mensalidade ou a anuidade inteira
    const aviso =
      'Os pagos e os 2 comprovantes a conferir não mudam. As que passam a R$ 0,00 são canceladas: quem é isento não fica com nada em aberto. Se o R$ 0,00 foi engano, arquive o valor em Valores e planos: na geração seguinte elas voltam, também as vencidas. Quem trocar de plano antes disso só as recupera se voltar ao plano de antes.'
    const [linha, ...outras] = previa.linhas
    assert.equal(efeitosDoReajuste({ ...previa, linhas: [{ ...linha, valor_depois: 0 }, ...outras] }).map(texto)[2], aviso)
    assert.equal(efeitosDoReajuste({ ...previa, anuais: [{ valor_antes: 220, valor_depois: 0, meses_antigos: 0, meses_novos: 12 }] }).map(texto)[2], aviso)
  })

  it('depois: a faixa verde, quem fez e o que ainda ficou no valor antigo', () => {
    const r: ReajusteFeito = {
      id: 'r1',
      feito_em: '2027-09-30T18:40:00Z',
      feito_por: 'Carlos Souza',
      papel: 'tesouraria',
      vigente_desde: '2027-10-01',
      a_partir_de: '2027-10-01',
      aprovado_em_assembleia: '2027-09-28',
      ata: '05/2027',
      assembleia: 'AGE',
      cobrancas: 173,
      associados: 32,
      avisados: 32,
      diferenca: 910,
    }
    assert.equal(
      texto(textoDoFeito(r, dia, hora)),
      'em 30/09/2027, às 15h40, por Carlos Souza (tesouraria) · AGE de 28/09/2027 · 32 associados avisados · na auditoria',
    )
    assert.equal(quemFez([r]), 'Quem fez: Carlos Souza (tesouraria). Fica também em Administração › Auditoria.')
    assert.deepEqual(textoDoQueFicou(2), {
      titulo: 'Ainda no valor antigo: 2',
      texto: 'As 2 com comprovante a conferir. Se a tesouraria recusar o comprovante, a cobrança volta a ficar em aberto e o aviso amarelo aparece de novo, só com ela.',
    })
    assert.equal(textoDoQueFicou(0), null)
    assert.equal(mesDaReajustada({ nome: 'Rafael Nunes', tipo: 'mensal', competencia: '2027-10-01', valor_antes: 20, valor_depois: 25 }), 'outubro/2027')
    assert.equal(mesDaReajustada({ nome: 'Elias Prado', tipo: 'anual', competencia: '2027-05-01', valor_antes: 201.67, valor_depois: 229.17 }), 'plano anual')

    // "Algumas cobranças reajustadas": um exemplo de cada mudança, na ordem do banco (os mensais primeiro), até 3
    const mensal = (nome: string, antes: number, depois: number, competencia = '2027-10-01') =>
      ({ nome, tipo: 'mensal' as const, competencia, valor_antes: antes, valor_depois: depois })
    const anual = (nome: string, antes: number, depois: number) => ({ nome, tipo: 'anual' as const, competencia: '2027-05-01', valor_antes: antes, valor_depois: depois })
    const lista = [
      mensal('Ana Lima', 20, 25),
      mensal('Bruno Alves', 20, 25),
      mensal('Débora Castro', 30, 35),
      mensal('Ana Lima', 20, 25, '2027-11-01'),
      anual('Elias Prado', 201.67, 229.17),
      anual('Josué Ribeiro', 302.5, 330),
    ]
    assert.deepEqual(
      algumasReajustadas(lista).map((c) => c.nome),
      ['Ana Lima', 'Débora Castro', 'Elias Prado'],
    )
    // com uma mudança só, os primeiros da lista
    assert.deepEqual(
      algumasReajustadas(lista.slice(0, 2).concat(lista[3])).map((c) => `${c.nome} ${c.competencia}`),
      ['Ana Lima 2027-10-01', 'Bruno Alves 2027-10-01', 'Ana Lima 2027-11-01'],
    )
    // duas mudanças: a 2ª de cada vem depois, para completar 3
    assert.deepEqual(algumasReajustadas([lista[0], lista[1], lista[2]]).map((c) => c.nome), ['Ana Lima', 'Débora Castro', 'Bruno Alves'])
    assert.deepEqual(algumasReajustadas([]), [])
  })

  it('o associado: a faixa e o "era"', () => {
    const meus = {
      cobrancas: { c1: 20 },
      ultimo: {
        tipo: 'mensal' as const,
        valor: 25,
        a_partir_de: '2027-10-01',
        aprovado_em_assembleia: '2027-09-28',
        assembleia: 'AGE',
        aviso: 'Sua mensalidade passou a R$ 25,00 a partir de outubro de 2027, pela AGE de 28/09/2027. O que já foi pago não muda.',
        avisado_em: '2027-09-30T18:40:00Z',
      },
    }
    assert.equal(texto(faixaDoAssociado(meus.ultimo)), 'A AGE de 28/09/2027 reajustou a mensalidade para R$ 25,00 a partir de outubro. O que você já pagou não muda.')
    assert.deepEqual(negritos(faixaDoAssociado(meus.ultimo)), ['A AGE de 28/09/2027 reajustou a mensalidade'])
    assert.equal(sem(eraDaCobranca(meus, 'c1') ?? ''), 'era R$ 20,00')
    assert.equal(eraDaCobranca(meus, 'outra'), null)
    assert.equal(eraDaCobranca(null, 'c1'), null)
  })

  it('o reajuste para R$ 0,00 desfeito (o valor arquivado) some da tela do associado; os outros ficam (#172)', () => {
    const ultimo = {
      tipo: 'mensal' as const,
      valor: 0,
      a_partir_de: '2027-10-01',
      aprovado_em_assembleia: '2027-09-28',
      assembleia: 'AGE',
      aviso: null,
      avisado_em: null,
    }
    const antigo = { vigente_desde: '2026-04-01', valor: 20 }
    const zero = { vigente_desde: '2027-09-01', valor: 0 }
    assert.equal(reajusteQueVale(ultimo, [antigo, zero]), ultimo)
    const desdeAVigencia = { ...ultimo, a_partir_de: zero.vigente_desde }
    assert.equal(reajusteQueVale(desdeAVigencia, [zero, antigo]), desdeAVigencia)
    // arquivado o zero, o valor antigo volta a valer: a faixa não pode dizer que a mensalidade é de R$ 0,00
    assert.equal(reajusteQueVale(ultimo, [antigo]), null)
    assert.equal(reajusteQueVale(ultimo, []), null)
    // o valor certo lançado no lugar, na mesma vigência
    assert.equal(reajusteQueVale(ultimo, [{ vigente_desde: '2027-09-01', valor: 25 }, antigo]), null)
    // a isenção de verdade que acaba depois continua contando a do mês em que o reajuste começou
    assert.equal(reajusteQueVale(ultimo, [{ vigente_desde: '2028-01-01', valor: 30 }, zero, antigo]), ultimo)
    // o reajuste para um valor que se cobra não muda de regra
    const paraVinte = { ...ultimo, valor: 20 }
    assert.equal(reajusteQueVale(paraVinte, []), paraVinte)
    assert.equal(reajusteQueVale(null, [zero]), null)
  })
})
