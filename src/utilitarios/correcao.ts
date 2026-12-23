// A correção com o documento anexo (rodada 35, aprovada em 25/11/2026): que documento cada dado pede e como a tela
// fala dele. A regra vale no banco (interno.documentos_do_campo, que recusa o pedido sem o documento certo); a lista
// daqui é a que a tela mostra, e o teste do banco (testes/banco/correcao_anexo.test.ts) confere que as duas batem.
import type { CampoCorrecao, CampoCorrecaoIgreja } from '../dados/igrejas'
import { formatarCnpj, formatarCpf } from './formatos.ts'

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

/** Os tipos que o balde `igrejas` aceita (o cartão CNPJ e a ata da igreja; o mesmo balde dos documentos dela). */
export const TIPOS_DA_IGREJA: Record<string, string> = {
  'application/pdf': 'pdf',
  'image/jpeg': 'jpg',
  'image/png': 'png',
}

/** O tamanho máximo do arquivo da igreja (o do balde `igrejas`): 5 MB. */
export const TAMANHO_MAXIMO_DA_IGREJA = 5 * 1024 * 1024

/** O cartão CNPJ e a ata do pedido da igreja: na pasta da igreja, com um nome sorteado. */
export function nomeDoArquivoDaIgreja(igrejaId: string, tipo: string): string {
  const extensao = TIPOS_DA_IGREJA[tipo]
  if (!extensao) throw new Error('Mande o documento da igreja em PDF, JPG ou PNG.')
  if (!UUID.test(igrejaId)) throw new Error('Pasta inválida.')
  return `${igrejaId}/correcao-${crypto.randomUUID()}.${extensao}`
}

/** O que impede o arquivo de subir (a mensagem), ou null. O balde confere de novo. */
export function problemaNoArquivo(arquivo: { type: string; size: number }, balde: 'correcoes' | 'igrejas'): string | null {
  const daIgreja = balde === 'igrejas'
  if (!(daIgreja ? TIPOS_DA_IGREJA : TIPOS_DA_PROVA)[arquivo.type]) {
    return daIgreja ? 'Mande o documento da igreja em PDF, JPG ou PNG.' : 'Mande o documento em PDF ou foto (JPG, PNG ou WebP).'
  }
  if (arquivo.size <= 0) return 'O arquivo está vazio. Escolha o documento de novo.'
  if (arquivo.size > (daIgreja ? TAMANHO_MAXIMO_DA_IGREJA : TAMANHO_MAXIMO_DA_PROVA)) {
    return daIgreja ? 'O arquivo passa de 5 MB. Mande uma foto menor ou o PDF.' : 'O arquivo passa de 10 MB. Mande uma foto menor ou o PDF.'
  }
  return null
}

/** 1258291 → "1,2 MB"; 184320 → "180 KB" (o mínimo é 1 KB). */
export function tamanhoParaLer(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** O quadro "Que dado pede documento" (rodada 35, tela 2) e "Que documento cada dado pede" (tela 1). */
export const COMO_PROVAR: Partial<Record<CampoCorrecao | CampoCorrecaoIgreja, string>> = {
  nome: 'RG ou CNH; se mudou pelo casamento, a certidão de casamento',
  cpf: 'Um documento com o número do CPF: RG novo, CNH ou o comprovante do CPF da Receita',
  nome_mae: 'RG ou certidão de nascimento',
  nome_pai: 'RG ou certidão de nascimento',
  titulo: 'O certificado de consagração ou a ata da igreja que consagrou',
  igreja_cnpj: 'O cartão CNPJ, tirado no site da Receita',
  igreja_nome: 'O cartão CNPJ com o nome novo e, se o nome mudou de verdade, a ata que mudou o estatuto',
}

/** O aviso "Este dado exige prova" no pedido (rodada 35, telas 1 e 2). */
export const AVISO_DA_PROVA: Partial<Record<CampoCorrecao | CampoCorrecaoIgreja, string>> = {
  nome:
    'Anexe um documento com o nome completo: RG ou CNH; se o nome mudou pelo casamento, a certidão de casamento. ' +
    'Sem o anexo, o pedido não sai.',
  cpf:
    'Anexe um documento em que apareça o número do CPF: RG novo, CNH ou o comprovante do CPF, tirado no site da Receita. ' +
    'Sem o anexo, o pedido não sai. Mande só a frente do documento, onde está o CPF.',
  nome_mae: 'Anexe o RG ou a certidão de nascimento, onde aparece o nome da mãe. Sem o anexo, o pedido não sai.',
  nome_pai: 'Anexe o RG ou a certidão de nascimento, onde aparece o nome do pai. Sem o anexo, o pedido não sai.',
  titulo: 'Anexe o certificado de consagração ou a ata da igreja que consagrou. Sem o anexo, o pedido não sai.',
  igreja_cnpj:
    'Anexe o cartão CNPJ (o comprovante de inscrição, tirado no site da Receita), em PDF ou foto. Sem o anexo, o pedido não sai.',
  igreja_nome:
    'Anexe o cartão CNPJ com o nome novo (o comprovante de inscrição, tirado no site da Receita), em PDF ou foto. ' +
    'Sem o anexo, o pedido não sai.',
}

/** "Confira no documento" (rodada 35): obrigatórios para aceitar (pergunta 2); sem todos, "Confira os itens do documento". */
export const CONFIRA_NO_DOCUMENTO: Partial<Record<CampoCorrecao | CampoCorrecaoIgreja, readonly string[]>> = {
  nome: ['O nome no documento é o do pedido', 'O documento é do ministro (confira a foto, a filiação ou o CPF)'],
  cpf: ['O CPF no documento é o do pedido', 'O nome no documento é o do ministro'],
  nome_mae: ['O nome da mãe no documento é o do pedido', 'O nome no documento é o do ministro'],
  nome_pai: ['O nome do pai no documento é o do pedido', 'O nome no documento é o do ministro'],
  titulo: ['O título no documento é o do pedido', 'O nome no documento é o do ministro'],
  igreja_cnpj: ['O número do cartão é o do pedido', 'O nome no cartão é o desta igreja', 'A situação no cartão está "Ativa"'],
  igreja_nome: ['O nome no cartão é o do pedido', 'O CNPJ no cartão é o desta igreja', 'A situação no cartão está "Ativa"'],
}

/** O pedido de quem deixou de presidir a igreja (o da igreja, #212; o do ministro, 22/12/2026), nas palavras do banco. */
export const NAO_PRESIDE_MAIS = {
  igreja: 'Quem pediu não preside mais esta igreja',
  ministro: 'Quem pediu não preside mais a igreja',
  recuse: 'Recuse o pedido com esse motivo.',
} as const

/** "O sistema já conferiu": o que veio de public.conferencia_da_correcao, na frase do desenho. */
export function oSistemaConferiu(
  campo: CampoCorrecao | CampoCorrecaoIgreja,
  c: { exige_prova?: boolean; anexo: boolean; digitos_ok: boolean | null; unico: boolean | null; titulo_suspenso?: boolean | null },
): { texto: string; ok: boolean }[] {
  const itens: { texto: string; ok: boolean }[] = []
  // o título suspenso pela igreja não muda pela correção (o banco recusa o aceite; portão de 27/11/2026, I-1)
  if (campo === 'titulo' && typeof c.titulo_suspenso === 'boolean') {
    itens.push(
      c.titulo_suspenso
        ? { texto: 'O título está suspenso pela igreja: recuse o pedido', ok: false }
        : { texto: 'O título não está suspenso pela igreja', ok: true },
    )
  }
  if (campo === 'cpf') {
    itens.push({ texto: 'Os dígitos do CPF novo conferem', ok: c.digitos_ok === true })
    itens.push({ texto: 'Nenhum outro ministro tem este CPF', ok: c.unico === true })
  }
  if (campo === 'igreja_cnpj') {
    itens.push({ texto: 'Os dígitos do CNPJ novo conferem', ok: c.digitos_ok === true })
    itens.push({ texto: 'Nenhuma outra igreja tem este CNPJ', ok: c.unico === true })
  }
  // o dado que não pede prova (telefone, e-mail, função, igreja) não fala de documento
  if (c.exige_prova === false && !c.anexo) return itens
  const daIgreja = campo === 'igreja_cnpj' || campo === 'igreja_nome'
  itens.push({ texto: daIgreja ? 'O cartão CNPJ veio anexo' : 'O documento veio anexo', ok: c.anexo })
  return itens
}

/** O visor do documento desenha no máximo estas páginas do PDF (o resto não aparece). */
export const PAGINAS_NO_VISOR = 20

/** A legenda do visor ("3 páginas") e, no PDF que passa do limite, o aviso de que nem todas aparecem. */
export function paginasDoVisor(total: number): { legenda: string; aviso: string | null } {
  if (total <= PAGINAS_NO_VISOR) return { legenda: `${total} ${total === 1 ? 'página' : 'páginas'}`, aviso: null }
  return {
    legenda: `mostrando ${PAGINAS_NO_VISOR} de ${total} páginas`,
    aviso:
      `Este PDF tem ${total} páginas e aqui aparecem só as ${PAGINAS_NO_VISOR} primeiras. Se o dado não estiver nelas, ` +
      'recuse e peça o documento só com as páginas que mostram o dado.',
  }
}

const semAcento = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '')

/** "a", "a e b", "a, b e c" */
function emLista(itens: string[]): string {
  return itens.length < 2 ? (itens[0] ?? '') : `${itens.slice(0, -1).join(', ')} e ${itens.at(-1)}`
}

/**
 * A nota do sistema no cartão do pedido do nome da igreja (rodada 35, a fila: 'Só a grafia: o acento de "Cristã".'):
 * quando o nome pedido muda só os acentos ou as letras maiúsculas, palavra por palavra. O nome que muda de verdade não
 * tem nota (quem confere lê o cartão CNPJ).
 */
export function soAGrafia(antes: string | null, depois: string | null): string | null {
  if (!antes || !depois) return null
  const a = antes.trim().split(/\s+/)
  const d = depois.trim().split(/\s+/)
  if (a.length !== d.length) return null
  const acentos: string[] = []
  let maiusculas = false
  for (let i = 0; i < a.length; i++) {
    if (a[i] === d[i]) continue
    if (semAcento(a[i]).toLowerCase() !== semAcento(d[i]).toLowerCase()) return null
    if (a[i].toLowerCase() !== d[i].toLowerCase()) acentos.push(`"${d[i]}"`)
    if (semAcento(a[i]) !== semAcento(d[i])) maiusculas = true
  }
  const deAcento = acentos.length === 0 ? null : `${acentos.length === 1 ? 'o acento' : 'os acentos'} de ${emLista(acentos)}`
  if (maiusculas && deAcento) return `Só a grafia: as letras maiúsculas e ${deAcento}.`
  if (maiusculas) return 'Só a grafia: as letras maiúsculas e minúsculas.'
  return deAcento ? `Só a grafia: ${deAcento}.` : null
}

/** "o CPF", "o nome da mãe": o dado no título do pedido no celular ("Corrigir o CPF"). */
export const O_DADO: Record<CampoCorrecao, string> = {
  nome: 'o nome',
  cpf: 'o CPF',
  nome_mae: 'o nome da mãe',
  nome_pai: 'o nome do pai',
  titulo: 'o título',
  telefone: 'o telefone',
  email: 'o e-mail',
  funcao: 'a função',
  igreja: 'a igreja',
}

/** Como mostrar um valor do pedido: o CPF e o CNPJ com a pontuação; vazio vira "(vazio)". */
export function valorParaLer(campo: CampoCorrecao | CampoCorrecaoIgreja | null, valor: string | null): string {
  // S5-05: o pedido do e-mail não guarda o de hoje (quem preside não pode ler o e-mail do ministro)
  if (!valor) return campo === 'email' ? '(o de hoje não aparece aqui)' : '(vazio)'
  if (campo === 'cpf') return formatarCpf(valor)
  return campo === 'igreja_cnpj' ? formatarCnpj(valor) : valor
}
