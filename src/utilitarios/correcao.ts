// A correção com o documento anexo (rodada 35, aprovada em 25/11/2026): que documento cada dado pede e como a tela
// fala dele. A regra vale no banco (interno.documentos_do_campo, que recusa o pedido sem o documento certo); a lista
// daqui é a que a tela mostra, e o teste do banco (testes/banco/correcao_anexo.test.ts) confere que as duas batem.
import type { CampoCorrecao, CampoCorrecaoIgreja } from '../dados/igrejas'

/** Os documentos que se anexam ao pedido de correção (lista fechada, a mesma do banco). */
export type DocumentoDaProva =
  | 'rg'
  | 'cnh'
  | 'cpf_receita'
  | 'certidao_nascimento'
  | 'certidao_casamento'
  | 'certificado_consagracao'
  | 'ata_consagracao'
  | 'cartao_cnpj'
  | 'ata_estatuto'

export const NOME_DO_DOCUMENTO: Record<DocumentoDaProva, string> = {
  rg: 'RG',
  cnh: 'CNH',
  cpf_receita: 'Comprovante do CPF, da Receita',
  certidao_nascimento: 'Certidão de nascimento',
  certidao_casamento: 'Certidão de casamento',
  certificado_consagracao: 'Certificado de consagração',
  ata_consagracao: 'Ata da igreja que consagrou',
  cartao_cnpj: 'Cartão CNPJ',
  ata_estatuto: 'Ata que mudou o estatuto',
}

/** No meio da frase: "conferido com a CNH, em 25/11/2026". */
export const COM_O_DOCUMENTO: Record<DocumentoDaProva, string> = {
  rg: 'com o RG',
  cnh: 'com a CNH',
  cpf_receita: 'com o comprovante do CPF',
  certidao_nascimento: 'com a certidão de nascimento',
  certidao_casamento: 'com a certidão de casamento',
  certificado_consagracao: 'com o certificado de consagração',
  ata_consagracao: 'com a ata da consagração',
  cartao_cnpj: 'com o cartão CNPJ',
  ata_estatuto: 'com a ata do estatuto',
}

/**
 * O documento que cada dado pede (vazio = o dado não pede documento). Na igreja, a prova é o cartão CNPJ; a ata que
 * mudou o estatuto vai à parte, opcional, só no pedido do nome.
 */
export const DOCUMENTOS_DA_PROVA: Record<CampoCorrecao | CampoCorrecaoIgreja, readonly DocumentoDaProva[]> = {
  nome: ['rg', 'cnh', 'certidao_casamento'],
  telefone: [],
  email: [],
  cpf: ['rg', 'cnh', 'cpf_receita'],
  nome_mae: ['rg', 'certidao_nascimento'],
  nome_pai: ['rg', 'certidao_nascimento'],
  titulo: ['certificado_consagracao', 'ata_consagracao'],
  funcao: [],
  igreja: [],
  igreja_nome: ['cartao_cnpj'],
  igreja_cnpj: ['cartao_cnpj'],
}

export function exigeProva(campo: CampoCorrecao | CampoCorrecaoIgreja): boolean {
  return DOCUMENTOS_DA_PROVA[campo].length > 0
}

/** Os tipos de arquivo que o balde `correcoes` aceita (o banco tem a mesma lista) e a extensão de cada um. */
export const TIPOS_DA_PROVA: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
}

/** O tamanho máximo do arquivo da prova (o do balde `correcoes`): 10 MB. */
export const TAMANHO_MAXIMO_DA_PROVA = 10 * 1024 * 1024

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/

/**
 * O caminho do arquivo no balde: a pasta de quem manda (a pessoa, ou a igreja no balde `igrejas`) e um nome sorteado.
 * O nome original não vai para o caminho (pode ter o nome da pessoa); ele vai à parte, no registro do anexo.
 */
export function nomeDoArquivoDaProva(pasta: string, tipo: string): string {
  const extensao = TIPOS_DA_PROVA[tipo]
  if (!extensao) throw new Error('Mande o documento em PDF ou foto (JPG, PNG ou WebP).')
  if (!UUID.test(pasta)) throw new Error('Pasta inválida.')
  return `${pasta}/${crypto.randomUUID()}.${extensao}`
}
