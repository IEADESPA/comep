// A chave PIX do COMEP e o código do QR de "Como pagar" (issue #182; as telas 10.10 e 10.9 da rodada 38): a chave no formato
// que o PIX guarda, a chave escrita para ler e o código "copia e cola" estático, conferido com o exemplo do manual do Banco
// Central (o BR Code) e com o valor conhecido do CRC. A chave e os nomes são fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { chaveNoPadrao, codigoPix, crcDoPix, escreverChave, telefoneQueTambemECpf, type TipoDeChave } from '../../src/utilitarios/pix.ts'

/** Lê o código como o aplicativo do banco lê: número do campo (2), tamanho (2) e o valor. */
function campos(codigo: string): Record<string, string> {
  const lidos: Record<string, string> = {}
  for (let i = 0; i < codigo.length; ) {
    const tamanho = Number(codigo.slice(i + 2, i + 4))
    assert.ok(Number.isInteger(tamanho) && i + 4 + tamanho <= codigo.length, `o tamanho do campo ${codigo.slice(i, i + 2)}`)
    lidos[codigo.slice(i, i + 2)] = codigo.slice(i + 4, i + 4 + tamanho)
    i += 4 + tamanho
  }
  return lidos
}

describe('o código do PIX (copia e cola)', () => {
  it('o CRC é o do padrão (CRC-16/CCITT-FALSE: "123456789" dá 29B1)', () => {
    assert.equal(crcDoPix('123456789'), '29B1')
    // sempre com 4 letras, mesmo quando começa com zero
    for (let i = 0; i < 400; i++) assert.match(crcDoPix(`teste ${i}`), /^[0-9A-F]{4}$/)
  })

  it('o exemplo do manual do Banco Central sai igual, letra por letra', () => {
    assert.equal(
      codigoPix('123e4567-e12b-12d1-a456-426655440000', 'Fulano de Tal', 'BRASILIA'),
      '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D',
    )
  })

  it('o do COMEP: sem acento nem sinal, o nome até 25 letras, Parauapebas, em reais e sem valor', () => {
    const codigo = codigoPix('11222333000181', 'COMEP · Conselho de Ministros Evangélicos de Parauapebas')
    assert.match(codigo, /^[ -~]+$/, 'só letras que todo banco lê')
    const c = campos(codigo)
    assert.deepEqual({ ...c, 63: undefined }, {
      '00': '01',
      26: '0014br.gov.bcb.pix011411222333000181',
      52: '0000',
      53: '986',
      58: 'BR',
      59: 'COMEP Conselho de Ministr',
      60: 'PARAUAPEBAS',
      62: '0503***',
      63: undefined,
    })
    assert.equal(c[59].length, 25)
    assert.equal(c[54], undefined, 'quem paga escreve o valor')
    assert.equal(c[63], crcDoPix(codigo.slice(0, -4)))
  })

  it('o nome cortado não termina com espaço, e o acento vira a letra sem ele', () => {
    assert.equal(campos(codigoPix('11222333000181', 'Associação Cristã de Irmãos e Amigos'))[59], 'Associacao Crista de Irma')
    assert.equal(campos(codigoPix('11222333000181', 'Conselho de Ministros da  Cidade'))[59], 'Conselho de Ministros da')
  })

  it('a maior chave que o PIX aceita (77 letras) ainda cabe no campo', () => {
    const chave = `${'a'.repeat(60)}@exemplo.invalido`
    assert.equal(chave.length, 77)
    assert.equal(campos(codigoPix(chave, 'COMEP'))[26], `0014br.gov.bcb.pix0177${chave}`)
  })
})

describe('a chave no formato que o PIX guarda', () => {
  const casos: [TipoDeChave, string, string | null][] = [
    ['cnpj', '11.222.333/0001-81', '11222333000181'],
    ['cnpj', ' 11222333000181 ', '11222333000181'],
    ['cnpj', '11.222.333/0001-82', null],
    ['cnpj', '529.982.247-25', null],
    ['cnpj', '', null],
    ['email', ' Tesouraria@Exemplo.invalido ', 'tesouraria@exemplo.invalido'],
    ['email', 'tesouraria@exemplo', null],
    ['email', 'tesouraria exemplo.invalido', null],
    ['email', `${'a'.repeat(61)}@exemplo.invalido`, null],
    ['telefone', '(94) 9 0000-0000', '+5594900000000'],
    ['telefone', '+55 94 90000-0000', '+5594900000000'],
    ['telefone', '(55) 3300-0000', '+555533000000'],
    ['telefone', '90000-0000', null],
    ['telefone', '094 90000-0000', null],
    ['telefone', '529.982.247-25', null], // um CPF de mentira: o DDD 52 não existe
    ['telefone', '111.444.777-35', null], // outro: o celular começa com 9
    ['telefone', '(20) 90000-0000', null], // o DDD 20 não existe
    ['telefone', '(94) 00000-0000', null],
    ['telefone', '(94) 9000-0000', null], // o celular sem o 9 da frente
    ['telefone', '(94) 6300-0000', null], // o fixo começa de 2 a 5
    ['telefone', '+1 305 555 0100', null],
    ['telefone', '+1 394 900 0000', null], // sem olhar o +1, seria um celular do DDD 13
    ['aleatoria', ' 123E4567-E12B-12D1-A456-426655440000', '123e4567-e12b-12d1-a456-426655440000'],
    ['aleatoria', '123e4567e12b12d1a456426655440000', null],
  ]
  for (const [tipo, escrita, guardada] of casos) {
    it(`${tipo}: "${escrita}" ${guardada ? `vira ${guardada}` : 'não entra'}`, () => {
      assert.equal(chaveNoPadrao(tipo, escrita), guardada)
    })
  }
})

describe('o telefone que também é um CPF válido', () => {
  it('só o celular com 11 números que passa na conta do CPF', () => {
    assert.equal(telefoneQueTambemECpf('telefone', '+5594900000000'), true)
    assert.equal(telefoneQueTambemECpf('telefone', '+5594900000001'), false)
    assert.equal(telefoneQueTambemECpf('telefone', '+559433000000'), false)
    assert.equal(telefoneQueTambemECpf('cnpj', '11222333000181'), false)
    assert.equal(telefoneQueTambemECpf('telefone', null), false)
  })
})

describe('a chave escrita para a pessoa ler', () => {
  it('o CNPJ e o telefone com os sinais; o e-mail e a aleatória como são', () => {
    assert.equal(escreverChave('cnpj', '11222333000181'), '11.222.333/0001-81')
    assert.equal(escreverChave('telefone', '+5594900000000'), '(94) 90000-0000')
    assert.equal(escreverChave('telefone', '+559433000000'), '(94) 3300-0000')
    assert.equal(escreverChave('email', 'tesouraria@exemplo.invalido'), 'tesouraria@exemplo.invalido')
    assert.equal(escreverChave('aleatoria', '123e4567-e12b-12d1-a456-426655440000'), '123e4567-e12b-12d1-a456-426655440000')
  })
  it('escrita e lida de volta, a chave é a mesma', () => {
    for (const [tipo, chave] of [['cnpj', '11222333000181'], ['telefone', '+5594900000000'], ['telefone', '+555533000000']] as const) {
      assert.equal(chaveNoPadrao(tipo, escreverChave(tipo, chave)), chave)
    }
  })
})
