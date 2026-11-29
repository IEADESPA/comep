// As contas da tela Configurações em cartões (configuracoes-2, 32.2, rodada 38, aprovada em 27/11/2026): o resumo de
// cada cartão do início, o aviso do que falta, quantos usam cada item de As listas e as linhas do rodapé do site, que
// a prévia "Como aparece no site" mostra igual. Sem banco: testado em testes/unidade/configuracoesInicio.test.ts.
import type { TabelaLista, ValorContribuicao } from '../dados/configuracoes'
import type { DadosComep } from '../dados/site'
import { formatarCnpj, formatarData } from './formatos.ts'

/** "a", "a e b", "a, b e c" */
export function juntarComE(itens: readonly string[]): string {
  if (itens.length <= 1) return itens.join('')
  return `${itens.slice(0, -1).join(', ')} e ${itens[itens.length - 1]}`
}

const preenchido = (valor: string | null | undefined): valor is string => Boolean(valor?.trim())

/** O que falta nos Dados do COMEP, na ordem da tela (o nome e a sigla nunca ficam vazios: o banco não deixa). */
export function faltasDosDados(d: Pick<DadosComep, 'cnpj' | 'endereco_sede' | 'whatsapp' | 'email'>): string[] {
  const campos: [string | null, string][] = [
    [d.cnpj, 'o CNPJ'],
    [d.endereco_sede, 'a sede'],
    [d.whatsapp, 'o WhatsApp'],
    [d.email, 'o e-mail'],
  ]
  return campos.filter(([valor]) => !preenchido(valor)).map(([, nome]) => nome)
}

/** O resumo do cartão Dados do COMEP: "Falta o CNPJ e a sede", ou o que há quando está tudo preenchido. */
export function resumoDosDados(faltas: readonly string[]): string {
  return faltas.length > 0 ? `Falta ${juntarComE(faltas)}` : 'O nome, o contato e as redes'
}

/** O aviso laranja do alto ("Faltam 2 coisas: ..."); null quando não falta nada. */
export function textoDoAviso(coisas: readonly string[]): { inicio: string; resto: string } | null {
  if (coisas.length === 0) return null
  return {
    inicio: coisas.length === 1 ? 'Falta 1 coisa:' : `Faltam ${coisas.length} coisas:`,
    resto: `${juntarComE(coisas)}.`,
  }
}

/** O cartão da carga inicial: até quando vai e se está aberta hoje (o mesmo critério de cargaInicialAberta). */
export function resumoDaCarga(fim: string | null, hoje: string): { texto: string; aberta: boolean } {
  const quem = 'só a presidência muda'
  if (!fim) return { texto: `Fechada · ${quem}`, aberta: false }
  if (hoje <= fim) return { texto: `Até ${formatarData(fim)} · ${quem}`, aberta: true }
  return { texto: `Terminou em ${formatarData(fim)} · ${quem}`, aberta: false }
}

export function resumoDasListas(titulos: number, bairros: number): string {
  return `Títulos de ministro (${titulos}) e bairros (${bairros})`
}

const reais = (valor: number | string) => Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

/**
 * O cartão Mensalidade e vencimentos: a mensalidade de quem não preside igreja (a de quase todos), o dia do vencimento e
 * a taxa de inscrição. A que vale hoje; se nenhuma vale ainda (de 03/12 a 31/12/2026), a próxima, com "desde".
 */
export function resumoDaMensalidade(valores: readonly ValorContribuicao[], dia: number | null, hoje: string): string {
  const mensais = valores
    .filter((v) => v.categoria === 'nao_presidente' && v.tipo === 'mensal')
    .sort((a, b) => b.vigente_desde.localeCompare(a.vigente_desde))
  const vale = mensais.find((v) => v.vigente_desde <= hoje)
  const proxima = mensais.filter((v) => v.vigente_desde > hoje).at(-1)
  const valor = vale ? reais(vale.valor) : proxima ? `${reais(proxima.valor)} desde ${formatarData(proxima.vigente_desde)}` : null
  return [valor, dia ? `dia ${dia}` : null, 'taxa de inscrição'].filter(Boolean).join(' · ')
}

/** "14 ministros", "1 igreja", "nenhum ministro" */
export function textoDeUsos(n: number, lista: Exclude<TabelaLista, 'denominacoes'>): string {
  const [um, varios, nenhum] = lista === 'bairros' ? ['igreja', 'igrejas', 'nenhuma igreja'] : ['ministro', 'ministros', 'nenhum ministro']
  if (n === 0) return nenhum
  return `${n} ${n === 1 ? um : varios}`
}

/** As listas: o mais usado primeiro (os 6 que aparecem antes do "Ver os N"); no empate, pelo nome. */
export function ordenarPorUso<T extends { id: string; nome: string }>(itens: readonly T[], usos: ReadonlyMap<string, number>): T[] {
  return [...itens].sort((a, b) => (usos.get(b.id) ?? 0) - (usos.get(a.id) ?? 0) || a.nome.localeCompare(b.nome, 'pt-BR'))
}

export const FRASE_INSTITUCIONAL = 'Associação civil de natureza religiosa, sem fins lucrativos · Parauapebas, Pará'

/**
 * O rodapé do site: a sigla em cima e, embaixo, só o que está preenchido. A prévia "Como aparece no site" (Configurações
 * › Dados do COMEP) usa as mesmas linhas.
 */
export function linhasDoRodape(d: DadosComep): { titulo: string; linhas: string[] } {
  const whatsapp = preenchido(d.whatsapp) ? `WhatsApp ${d.whatsapp.trim()}` : null
  const email = preenchido(d.email) ? d.email.trim() : null
  const contato = [whatsapp, email].filter(Boolean).join(' · ')
  return {
    titulo: d.sigla,
    linhas: [
      d.nome,
      FRASE_INSTITUCIONAL,
      contato,
      preenchido(d.reunioes_mensais) ? d.reunioes_mensais.trim() : '',
      preenchido(d.cnpj) ? `CNPJ ${formatarCnpj(d.cnpj)}` : '',
    ].filter(Boolean),
  }
}
