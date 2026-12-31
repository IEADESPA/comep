// A impressão das credenciais (Fase 5.5, parte 8; rodadas 8 a 11, aprovadas): só lado a lado, para dobrar (a frente e
// o verso juntos); 4 por folha A4, 5 mm de espaço entre as credenciais e 2 mm de sangria em volta; as marcas de corte
// fora da sangria. A impressão começa SEMPRE no alto da folha; as vagas que sobram saem em branco (sem a palavra
// "livre" e sem marcas). Com um pedaço de folha já cortado, a pessoa diz quantas cabem nele (meia folha, A5, cabe 2):
// as primeiras vão no pedaço e o resto em folhas inteiras. O cartão mais alto cabe menos: do crachá em pé vão 3 por folha,
// e o pedaço é de um ou de dois terços dela (#243).

/** Espaço entre uma credencial e a outra, fora da sangria (mm). */
export const ESPACO_MM = 5
/** A sangria em volta de cada credencial (o fundo passa do corte, porque a guilhotina não é perfeita). */
export const SANGRIA_MM = 2
/** A margem de cima e de baixo da folha (mm): o lugar das marcas de corte da primeira e da última. */
export const MARGEM_MM = 8
export const A4 = { largura: 210, altura: 297 } as const
/** O máximo por folha A4: as credenciais no tamanho de cartão de crédito. */
export const POR_FOLHA_A4 = 4
/** O que a folha tem para as credenciais (mm), fora as margens. */
const UTIL_MM = A4.altura - MARGEM_MM * 2

export type Folha<T> = {
  tipo: 'pedaco' | 'folha'
  /** mm */
  altura: number
  /** mm em cima da primeira credencial */
  margem: number
  itens: T[]
  /** quantas ainda cabem no que sobra desta folha (da mais alta das que se imprimem) */
  cabemMais: number
}

/** A altura (mm) que um par ocupa na folha: o cartão e a sangria em cima e embaixo. */
export const alturaDoPar = (alturaCartao: number) => alturaCartao + SANGRIA_MM * 2

/** Quantas ainda cabem, com `usado` mm (e `quantas` credenciais) já na folha. */
const cabemEm = (usado: number, quantas: number, alturaCartao: number) =>
  Math.max(0, Math.min(POR_FOLHA_A4 - quantas, Math.floor((UTIL_MM - usado + (quantas > 0 ? 0 : ESPACO_MM) + 0.01) / (alturaDoPar(alturaCartao) + ESPACO_MM))))

/** Quantas credenciais desta altura cabem na folha A4: 4 no cartão de crédito, 3 no crachá em pé. */
export const porFolhaA4 = (alturaCartao: number) => Math.max(1, cabemEm(0, 0, alturaCartao))

/** O pedaço já cortado: a altura (mm) de quem tem lugar para N credenciais (a folha A4 em partes iguais: 2 de 4 = meia folha, A5). */
export function alturaDoPedaco(cabem: number, porFolha: number = POR_FOLHA_A4): number {
  return Math.round(((A4.altura * cabem) / porFolha) * 100) / 100
}

/** O nome do papel do pedaço, para a janela de impressão. */
export function papelDoPedaco(cabem: number, porFolha: number = POR_FOLHA_A4): string {
  if (cabem * 2 === porFolha) return 'A5, deitado (meia folha A4)'
  return `personalizado: 210 × ${String(alturaDoPedaco(cabem, porFolha)).replace('.', ',')} mm`
}

/**
 * Monta as folhas: no pedaço (se houver), as primeiras `pedaco` credenciais; depois, folhas A4 inteiras, sempre a
 * partir do alto, com quantas couberem pela altura (4 no tamanho de cartão de crédito). Cada item diz a altura do
 * cartão dele (mm): modelos de tamanhos diferentes podem sair na mesma folha, e no pedaço vale o mais alto.
 */
export function montarFolhas<T>(itens: readonly T[], alturaCartao: (t: T) => number, pedaco: number | null): Folha<T>[] {
  const folhas: Folha<T>[] = []
  let resto = [...itens]
  const maisAlto = Math.max(0, ...itens.map(alturaCartao))
  const ocupado = (lista: T[]) => lista.reduce((soma, t) => soma + alturaDoPar(alturaCartao(t)), 0) + ESPACO_MM * Math.max(0, lista.length - 1)
  const porFolha = porFolhaA4(maisAlto)
  const noPedaco = Math.min(pedaco ?? 0, porFolha - 1)
  if (noPedaco > 0 && resto.length > 0) {
    const altura = alturaDoPedaco(noPedaco, porFolha)
    const doPedaco = resto.slice(0, noPedaco)
    const margem = Math.min(MARGEM_MM, (altura - ocupado(doPedaco)) / 2)
    folhas.push({ tipo: 'pedaco', altura, margem, itens: doPedaco, cabemMais: noPedaco - doPedaco.length })
    resto = resto.slice(noPedaco)
  }
  while (resto.length > 0) {
    const daFolha: T[] = []
    for (const item of resto) {
      if (daFolha.length > 0 && (ocupado([...daFolha, item]) > UTIL_MM + 0.01 || daFolha.length >= POR_FOLHA_A4)) break
      daFolha.push(item)
    }
    folhas.push({ tipo: 'folha', altura: A4.altura, margem: MARGEM_MM, itens: daFolha, cabemMais: cabemEm(ocupado(daFolha), daFolha.length, maisAlto) })
    resto = resto.slice(daFolha.length)
  }
  return folhas
}

/** O resumo para a tela: "1, com 2 no alto", "2 (a última com 1 no alto)". */
export function resumoDasFolhas<T>(folhas: readonly Folha<T>[]): string {
  const inteiras = folhas.filter((f) => f.tipo === 'folha')
  if (inteiras.length === 0) return 'nenhuma'
  const { itens, cabemMais } = inteiras[inteiras.length - 1]
  const ultima = itens.length
  const completa = cabemMais === 0
  if (inteiras.length === 1) return completa ? '1' : `1, com ${ultima} no alto`
  return completa ? String(inteiras.length) : `${inteiras.length} (a última com ${ultima} no alto)`
}

/** As pendências (a conta é do banco, vw_pendencias_credencial) que não deixam imprimir; as outras só avisam. */
export const IGREJA_SEM_SIGLA = 'Igreja sem sigla'
const IMPEDEM_A_IMPRESSAO = ['Sem foto', 'Sem CPF', IGREJA_SEM_SIGLA]

/** O que falta no cadastro para a credencial poder ser impressa (decisões de 16/12 e, a sigla, de 31/12/2026); vazio = pode. */
export const faltasParaImprimir = (c: { pendencias: string[] }): string[] => c.pendencias.filter((p) => IMPEDEM_A_IMPRESSAO.includes(p))

/** A imagem da foto chegou inteira? Nula = o endereço dela ainda não veio; largura zero = deu erro ao carregar. */
export const fotoCarregou = (img: Pick<HTMLImageElement, 'complete' | 'naturalWidth'> | null): boolean =>
  img !== null && img.complete && img.naturalWidth > 0
