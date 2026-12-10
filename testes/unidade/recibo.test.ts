// O recibo do pagamento (rodada 39, tela 10.11): o que a folha escreve. Rodar: npm test
//   * o número antes do ano (o ajuste do presidente em 08/12/2026): 0012/2027;
//   * o valor por extenso ("vinte reais", "duzentos e vinte reais", "vinte reais e cinquenta centavos");
//   * o que foi pago ("mensalidade de abril de 2027 (exercício 2027/2028)", a anuidade com os meses, a taxa de inscrição);
//   * as datas no fuso de Parauapebas ("Parauapebas, 9 de abril de 2027." e "09/04/2027 às 19h42").
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  anosParaEscolher,
  arquivoDoRecibo,
  comoPagou,
  comeco,
  confirmadoNoRecibo,
  daIgreja,
  dataDoRecibo,
  numeroDoRecibo,
  oQueAIgrejaPagou,
  opcoesDoAte,
  oQuePagou,
  partesDaReferencia,
  telaDaIgrejaSuspensa,
  referenciaDoRecibo,
  referenteNoRecibo,
  valorPorExtenso,
} from '../../src/utilitarios/recibo.ts'

describe('o número do recibo', () => {
  it('o número com quatro algarismos, antes do ano', () => {
    assert.equal(numeroDoRecibo({ numero: 12, ano: 2027 }), '0012/2027')
    assert.equal(numeroDoRecibo({ numero: 1, ano: 2028 }), '0001/2028')
    assert.equal(numeroDoRecibo({ numero: 12345, ano: 2027 }), '12345/2027')
  })

  it('o nome do arquivo do PDF segue a mesma ordem', () => {
    assert.equal(arquivoDoRecibo({ numero: 61, ano: 2027 }), 'recibo-0061-2027')
  })
})

describe('o valor por extenso', () => {
  it('os reais', () => {
    assert.equal(valorPorExtenso(1), 'um real')
    assert.equal(valorPorExtenso(20), 'vinte reais')
    assert.equal(valorPorExtenso(21), 'vinte e um reais')
    assert.equal(valorPorExtenso(100), 'cem reais')
    assert.equal(valorPorExtenso(101), 'cento e um reais')
    assert.equal(valorPorExtenso(220), 'duzentos e vinte reais')
    assert.equal(valorPorExtenso(1000), 'mil reais')
    assert.equal(valorPorExtenso(1220), 'mil duzentos e vinte reais')
    assert.equal(valorPorExtenso(2500), 'dois mil e quinhentos reais')
    assert.equal(valorPorExtenso(15), 'quinze reais')
  })

  it('os centavos', () => {
    assert.equal(valorPorExtenso(20.5), 'vinte reais e cinquenta centavos')
    assert.equal(valorPorExtenso(0.01), 'um centavo')
    assert.equal(valorPorExtenso(1.99), 'um real e noventa e nove centavos')
    assert.equal(valorPorExtenso('220.00'), 'duzentos e vinte reais')
  })
})

describe('o que foi pago', () => {
  it('a mensalidade, com o mês e o exercício', () => {
    assert.equal(referenciaDoRecibo({ tipo: 'mensal', competencia: '2027-04-01', exercicio: 2027 }), 'mensalidade de abril de 2027 (exercício 2027/2028)')
    assert.equal(referenciaDoRecibo({ tipo: 'mensal', competencia: '2028-01-01', exercicio: 2027 }), 'mensalidade de janeiro de 2028 (exercício 2027/2028)')
  })

  it('a anuidade, com os meses do exercício; a taxa de inscrição', () => {
    assert.equal(
      referenciaDoRecibo({ tipo: 'anual', competencia: '2027-04-01', exercicio: 2027 }),
      'anuidade do exercício 2027/2028 (abril de 2027 a março de 2028)',
    )
    assert.equal(referenciaDoRecibo({ tipo: 'inscricao', competencia: '2027-05-01', exercicio: 2027 }), 'taxa de inscrição no COMEP')
  })

  it('a parte em negrito na folha: o mês, a anuidade ou a taxa', () => {
    assert.deepEqual(partesDaReferencia({ tipo: 'mensal', competencia: '2027-04-01', exercicio: 2027 }), ['mensalidade de ', 'abril de 2027', ' (exercício 2027/2028)'])
    assert.deepEqual(partesDaReferencia({ tipo: 'anual', competencia: '2027-04-01', exercicio: 2027 }), ['', 'anuidade do exercício 2027/2028', ' (abril de 2027 a março de 2028)'])
    assert.deepEqual(partesDaReferencia({ tipo: 'inscricao', competencia: '2027-05-01', exercicio: 2027 }), ['', 'taxa de inscrição no COMEP', ''])
  })
})

describe('as frases curtas das listas e dos avisos', () => {
  it('o que pagou, com a letra grande', () => {
    assert.equal(oQuePagou({ tipo: 'mensal', competencia: '2027-05-01', exercicio: 2027 }), 'Maio de 2027')
    assert.equal(oQuePagou({ tipo: 'anual', competencia: '2027-04-01', exercicio: 2027 }), 'Anuidade 2027/2028')
    assert.equal(oQuePagou({ tipo: 'inscricao', competencia: '2027-04-01', exercicio: 2027 }), 'Taxa de inscrição')
  })

  it('o começo do nome, com o título ("Pr. Mateus vê o recibo…"; "Pr. Mateus Oliveira" no alto do celular)', () => {
    assert.equal(comeco('Pr. Mateus Oliveira da Silva', 1), 'Pr. Mateus')
    assert.equal(comeco('Pr. Mateus Oliveira da Silva', 2), 'Pr. Mateus Oliveira')
    assert.equal(comeco('Mateus Oliveira da Silva', 1), 'Mateus')
    assert.equal(comeco('Ev.  Samuel Araújo Pinto', 2), 'Ev. Samuel Araújo')
  })

  it('como pagou, no meio da frase', () => {
    assert.equal(comoPagou('PIX'), 'pelo PIX')
    assert.equal(comoPagou('Dinheiro'), 'em dinheiro')
    assert.equal(comoPagou('Depósito'), 'por depósito')
    assert.equal(comoPagou('Transferência'), 'por transferência')
    assert.equal(comoPagou('Cheque'), 'por cheque')
    // a entrada ligada pela conta do banco (o recibo da igreja, rodada 43): o PIX continua em maiúsculas
    assert.equal(comoPagou('Depósito ou PIX'), 'por depósito ou PIX')
  })
})

// O recibo para a igreja (rodada 43, tela 10.14): "Recebemos da Igreja …, CNPJ …, referente ao modelo exclusivo …"
describe('o recibo da igreja', () => {
  it('"Recebemos da/do/de": pela primeira palavra do nome da igreja', () => {
    assert.equal(daIgreja('Igreja Evangélica Vida Nova'), 'da')
    assert.equal(daIgreja('Primeira Igreja Batista'), 'da')
    assert.equal(daIgreja('Assembleia de Deus Ministério Madureira'), 'da')
    assert.equal(daIgreja('Comunidade Cristã da Paz'), 'da')
    assert.equal(daIgreja('Congregação Cristã'), 'da')
    assert.equal(daIgreja('Missão Rio Verde'), 'da')
    assert.equal(daIgreja('Ministério do Céu'), 'do')
    assert.equal(daIgreja('Templo Central'), 'do')
    assert.equal(daIgreja('Tabernáculo da Fé'), 'do')
    assert.equal(daIgreja('Centro Evangélico'), 'do')
    // a sigla e o que não se sabe: "de", que sempre cabe
    assert.equal(daIgreja('IBFAV'), 'de')
    assert.equal(daIgreja('  igreja  batista'), 'da')
    assert.equal(daIgreja(''), 'de')
  })

  it('o que a igreja pagou: o modelo exclusivo da credencial, com o "ao" e a parte em negrito', () => {
    assert.deepEqual(referenteNoRecibo({ origem: 'modelo_exclusivo' }), ['ao ', 'modelo exclusivo da credencial', ' dos ministros da igreja'])
    assert.equal(oQueAIgrejaPagou({ origem: 'modelo_exclusivo' }), 'Modelo exclusivo da credencial')
  })

  it('o do ministro continua "referente à" mensalidade, anuidade ou taxa', () => {
    assert.deepEqual(referenteNoRecibo({ origem: 'contribuicao', tipo: 'mensal', competencia: '2027-04-01', exercicio: 2027 }), [
      'à mensalidade de ',
      'abril de 2027',
      ' (exercício 2027/2028)',
    ])
    assert.deepEqual(referenteNoRecibo({ origem: 'contribuicao', tipo: 'inscricao', competencia: '2027-04-01', exercicio: 2027 }), [
      'à ',
      'taxa de inscrição no COMEP',
      '',
    ])
  })

  it('o ano da lista: os anos que têm recibo, do mais novo; sem recibo, o ano de hoje', () => {
    assert.deepEqual(anosParaEscolher([{ ano: 2027 }, { ano: 2027 }, { ano: 2026 }], 2028), [2027, 2026])
    assert.deepEqual(anosParaEscolher([{ ano: 2026 }, { ano: 2028 }], 2028), [2028, 2026])
    assert.deepEqual(anosParaEscolher([], 2027), [2027])
  })

  it('"Até quando" o acesso aos recibos: o fim do mandato primeiro, e o fim de cada ano antes dele, a partir de hoje', () => {
    assert.deepEqual(opcoesDoAte('2028-12-31', '2026-12-09'), [
      { data: '2028-12-31', texto: '31/12/2028 (o fim do mandato)' },
      { data: '2027-12-31', texto: '31/12/2027' },
      { data: '2026-12-31', texto: '31/12/2026' },
    ])
    assert.deepEqual(opcoesDoAte('2027-03-15', '2026-12-09'), [
      { data: '2027-03-15', texto: '15/03/2027 (o fim do mandato)' },
      { data: '2026-12-31', texto: '31/12/2026' },
    ])
    // o mandato que acaba hoje: só ele
    assert.deepEqual(opcoesDoAte('2026-12-31', '2026-12-31'), [{ data: '2026-12-31', texto: '31/12/2026 (o fim do mandato)' }])
  })
})

describe('as datas, no fuso de Parauapebas', () => {
  it('a linha da cidade e do dia, pela confirmação', () => {
    assert.equal(dataDoRecibo('2027-04-09T22:42:00Z'), 'Parauapebas, 9 de abril de 2027.')
    // 01h30 do dia 10 no horário universal ainda é 22h30 do dia 9 em Parauapebas
    assert.equal(dataDoRecibo('2027-04-10T01:30:00Z'), 'Parauapebas, 9 de abril de 2027.')
  })

  it('a confirmação com a hora', () => {
    assert.equal(confirmadoNoRecibo('2027-04-09T22:42:00Z'), '09/04/2027 às 19h42')
    assert.equal(confirmadoNoRecibo('2027-05-10T23:05:00Z'), '10/05/2027 às 20h05')
  })
})

describe('Minha igreja com a igreja suspensa (o portão de 10/12/2026, A5)', () => {
  it('os recibos são documentos da igreja: quem preside abre a aba Recibos, o "Quem vê" e o recibo do aviso do sino', () => {
    for (const caminho of ['/minha-igreja/recibos', '/minha-igreja/recibos/quem-ve', '/minha-igreja/recibos/0d6f2a1e-6b1f-4c1d-9a51-2f7c1f0a9b3e']) {
      assert.equal(telaDaIgrejaSuspensa(caminho), 'recibos', caminho)
    }
  })

  it('o resto de Minha igreja continua só com o caminho de volta (rodada 12)', () => {
    for (const caminho of ['/minha-igreja', '/minha-igreja/documentos', '/minha-igreja/documentos/alvara', '/minha-igreja/diretoria', '/minha-igreja/recibosx']) {
      assert.equal(telaDaIgrejaSuspensa(caminho), 'caminho-de-volta', caminho)
    }
  })
})
