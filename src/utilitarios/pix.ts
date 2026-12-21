// O PIX do COMEP (issue #182; Configurações › Pagamentos e "Como pagar"): a chave no formato que o PIX guarda e o código
// do QR. Sem serviço de fora e sem biblioteca. As mesmas regras de formato estão no banco (dados_pagamento_chave_do_tipo,
// migração 20261217140000). Testado em testes/unidade/pix.test.ts.
import { cnpjValido, cpfValido, formatarCnpj, limparCnpj } from './formatos.ts'

/** A chave do CPF de uma pessoa não entra: a conta é do COMEP. */
export type TipoDeChave = 'cnpj' | 'email' | 'telefone' | 'aleatoria'

export const NOME_DO_TIPO: Record<TipoDeChave, string> = { cnpj: 'CNPJ', email: 'E-mail', telefone: 'Telefone', aleatoria: 'Aleatória' }

/** O DDD que existe; depois, o celular (o 9 e mais 8 números) ou o fixo (8 números, de 2 a 5 no começo). */
const TELEFONE = /^(1[1-9]|2[12478]|3[1-578]|4[1-9]|5[1345]|6[1-9]|7[134579]|8[1-9]|9[1-9])(9\d{8}|[2-5]\d{7})$/

/** A chave escrita na tela, no formato que o PIX guarda; null quando não é uma chave desse tipo. */
export function chaveNoPadrao(tipo: TipoDeChave, escrita: string): string | null {
  if (tipo === 'cnpj') return cnpjValido(escrita) ? limparCnpj(escrita) : null
  if (tipo === 'telefone') {
    const deOutroPais = /^\s*\+(?!\s*55)/.test(escrita)
    const numeros = escrita.replace(/\D/g, '').replace(/^55(?=\d{10,11}$)/, '')
    return !deOutroPais && TELEFONE.test(numeros) ? `+55${numeros}` : null
  }
  const chave = escrita.trim().toLowerCase()
  const formato = tipo === 'email' ? /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/ : /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/
  return formato.test(chave) && chave.length <= 77 ? chave : null
}

/** Alguns celulares (um em cada cem) também passam na conta do CPF: a tela pergunta antes de gravar. */
export const telefoneQueTambemECpf = (tipo: TipoDeChave, chave: string | null): boolean => tipo === 'telefone' && chave !== null && cpfValido(chave.slice(3))

/** A chave para a pessoa ler: 11222333000181 → 11.222.333/0001-81; +5594900000000 → (94) 90000-0000. */
export function escreverChave(tipo: TipoDeChave, chave: string): string {
  if (tipo === 'cnpj') return formatarCnpj(chave)
  if (tipo === 'telefone') return chave.replace(/^\+55(\d\d)(\d{4,5})(\d{4})$/, '($1) $2-$3')
  return chave
}

/** O CRC-16 que fecha o código (polinômio 1021, começando em FFFF), com 4 letras. */
export function crcDoPix(texto: string): string {
  let crc = 0xffff
  for (const letra of texto) {
    crc ^= letra.charCodeAt(0) << 8
    for (let i = 0; i < 8; i++) crc = ((crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff) >>> 0
  }
  return crc.toString(16).toUpperCase().padStart(4, '0')
}

/** Só as letras que todo banco lê: sem acento nem sinal, até o tamanho do campo. */
const simples = (texto: string, maximo: number) =>
  texto
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9 ]+/g, ' ')
    .replace(/ +/g, ' ')
    .trim()
    .slice(0, maximo)
    .trim()

const campo = (numero: string, valor: string) => `${numero}${String(valor.length).padStart(2, '0')}${valor}`

/**
 * O código "copia e cola" do PIX estático (o manual do BR Code, do Banco Central): serve para todos e não traz o valor, que
 * quem paga escreve. O QR de "Como pagar" é este texto.
 */
export function codigoPix(chave: string, nome: string, cidade = 'PARAUAPEBAS'): string {
  const inicio = [
    campo('00', '01'),
    campo('26', campo('00', 'br.gov.bcb.pix') + campo('01', chave)),
    campo('52', '0000'),
    campo('53', '986'), // real
    campo('58', 'BR'),
    campo('59', simples(nome, 25) || 'COMEP'), // o campo não pode ficar vazio
    campo('60', simples(cidade, 15)),
    campo('62', campo('05', '***')),
    '6304', // o CRC conta também o número e o tamanho dele
  ].join('')
  return inicio + crcDoPix(inicio)
}
