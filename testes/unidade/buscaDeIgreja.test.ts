// A busca da igreja (rodada 39, tela 9.26): o pedaço achado aparece marcado no nome (com ou sem acento), e cada
// resultado diz por onde foi achado. Rodar: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { comoFoiAchada, partesMarcadas, pareceCnpj, vaiProcurar } from '../../src/utilitarios/buscaDeIgreja.ts'

const marcado = (texto: string, busca: string, palavraInteira = false) =>
  partesMarcadas(texto, busca, { palavraInteira })
    .map((p) => (p.marcado ? `[${p.texto}]` : p.texto))
    .join('')

describe('o pedaço achado, marcado no nome', () => {
  it('marca o trecho igual, com ou sem acento e maiúscula, sem mudar as letras do nome', () => {
    assert.equal(marcado('Igreja Batista Fonte de Água Viva', 'água viva'), 'Igreja Batista Fonte de [Água Viva]')
    assert.equal(marcado('Igreja Batista Fonte de Água Viva', 'AGUA VIVA'), 'Igreja Batista Fonte de [Água Viva]')
  })

  it('o pedaço: marca o começo de cada palavra que bateu', () => {
    assert.equal(marcado('Comunidade Cristã Águas Vivas', 'água viva'), 'Comunidade Cristã [Água]s [Viva]s')
  })

  it('o parecido (achada pelo nome, parecido): marca as palavras inteiras, como no desenho', () => {
    assert.equal(marcado('Comunidade Cristã Águas Vivas', 'água viva', true), 'Comunidade Cristã [Águas Vivas]')
    assert.equal(marcado('Igreja Batista Fonte de Água Viva', 'água viva', true), 'Igreja Batista Fonte de [Água Viva]')
    // no meio de uma palavra (sem começo que bata), só o pedaço
    assert.equal(marcado('IBFAV', 'fav', true), 'IB[FAV]')
  })

  it('as palavras que não distinguem ("igreja", "de") não se marcam sozinhas', () => {
    assert.equal(marcado('Comunidade Cristã Águas Vivas', 'igreja de águas vivas'), 'Comunidade Cristã [Águas Vivas]')
  })

  it('a sigla e o pedaço dela', () => {
    assert.equal(marcado('IEADMAV', 'ieadmav'), '[IEADMAV]')
    assert.equal(marcado('IBFAV', 'ibfa'), '[IBFA]V')
  })

  it('com várias palavras, só o começo das palavras (o "ad" de "AD Água Viva" não marca "Comunid[ad]e")', () => {
    // a secretaria abre a ligação com o que o ministro escreveu: "AD Água Viva Cidade Nova"
    const escrito = 'AD Água Viva Cidade Nova'
    assert.equal(marcado('Comunidade Cristã Águas Vivas', escrito, true), 'Comunidade Cristã [Águas Vivas]')
    assert.equal(marcado('IEADMAV', escrito), 'IEADMAV')
    assert.equal(marcado('Igreja Batista Fonte de Água Viva', escrito), 'Igreja Batista Fonte de [Água Viva]')
  })

  it('nada a marcar: o texto inteiro, sem marca', () => {
    assert.deepEqual(partesMarcadas('Igreja Fictícia', 'zzz'), [{ texto: 'Igreja Fictícia', marcado: false }])
    assert.deepEqual(partesMarcadas('Igreja Fictícia', ''), [{ texto: 'Igreja Fictícia', marcado: false }])
  })
})

describe('por onde foi achada', () => {
  it('diz o jeito, e o nome conhecido entre aspas', () => {
    assert.equal(comoFoiAchada({ achada_por: 'nome', parecido: false, nome_conhecido: null }), 'pelo nome')
    assert.equal(comoFoiAchada({ achada_por: 'nome', parecido: true, nome_conhecido: null }), 'pelo nome, parecido')
    assert.equal(comoFoiAchada({ achada_por: 'sigla', parecido: false, nome_conhecido: null }), 'pela sigla')
    assert.equal(comoFoiAchada({ achada_por: 'cnpj', parecido: false, nome_conhecido: null }), 'pelo CNPJ que você digitou')
    assert.equal(
      comoFoiAchada({ achada_por: 'nome_conhecido', parecido: false, nome_conhecido: 'Ministério Água Viva' }),
      'pelo nome conhecido "Ministério Água Viva"',
    )
  })
})

describe('o texto parece um CNPJ inteiro', () => {
  it('com ou sem pontos, e o CNPJ com letras', () => {
    assert.equal(pareceCnpj('12.345.678/0001-90'), true)
    assert.equal(pareceCnpj('12345678000190'), true)
    assert.equal(pareceCnpj('12.ABC.345/01DE-35'), true)
  })
  it('o pedaço e o nome não', () => {
    assert.equal(pareceCnpj('12.345.678'), false)
    assert.equal(pareceCnpj('água viva'), false)
  })
})

describe('quando a tela procura (o servidor confere de novo)', () => {
  it('a partir de 2 letras ou números, sem contar o espaço e o sinal', () => {
    assert.equal(vaiProcurar('ág'), true)
    assert.equal(vaiProcurar('  a-d  '), true)
    assert.equal(vaiProcurar('12'), true)
  })
  it('vazio, 1 letra ou só sinais: não procura', () => {
    assert.equal(vaiProcurar(''), false)
    assert.equal(vaiProcurar(' á '), false)
    assert.equal(vaiProcurar('--- ./ '), false)
  })
})
