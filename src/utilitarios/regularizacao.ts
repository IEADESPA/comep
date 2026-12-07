// A regularização das igrejas (Fase 5.5, parte 5): contas de datas e textos que as telas usam.
// As regras valem no banco (interno.situacao_igreja); aqui é só o que a tela mostra e calcula antes de mandar.
import type { NaturezaJuridica, SituacaoIgreja, TipoDocumentoIgreja } from '../dados/igrejas'
import { formatarData } from './formatos.ts'
import { semInvisiveis } from './textoLimpo.ts'

/** Os itens que deixam a igreja regular (e o que suspende quando vence). */
export type ItemRegularidade = 'estatuto' | 'cartao_cnpj' | 'natureza_juridica' | 'ata_diretoria' | 'alvara'

export const NOME_DO_ITEM: Record<ItemRegularidade, string> = {
  estatuto: 'Estatuto',
  cartao_cnpj: 'Cartão CNPJ',
  natureza_juridica: 'Natureza jurídica (organização religiosa)',
  ata_diretoria: 'Ata da diretoria',
  alvara: 'Alvará de licenciamento',
}

/** O nome curto, no meio da frase ("falta o estatuto e o alvará"). */
export const NOME_CURTO: Record<ItemRegularidade, string> = {
  estatuto: 'o estatuto',
  cartao_cnpj: 'o Cartão CNPJ',
  natureza_juridica: 'a natureza jurídica',
  ata_diretoria: 'a ata da diretoria',
  alvara: 'o alvará',
}

/** "o estatuto", "o estatuto e o alvará", "5 itens". */
export function listaCurta(itens: readonly ItemRegularidade[]): string {
  if (itens.length <= 2) return itens.map((i) => NOME_CURTO[i]).join(' e ')
  return `${itens.length} itens`
}

/** "o alvará", "o estatuto e o alvará", "o estatuto, a ata da diretoria e o alvará": todos os nomes, no meio da frase. */
export function listaPorExtenso(itens: readonly ItemRegularidade[]): string {
  const nomes = itens.map((i) => NOME_CURTO[i])
  return nomes.length <= 1 ? (nomes[0] ?? '') : `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}`
}

/** "Mande aqui…": o documento que resolve cada item vencido. */
export const MANDE_AQUI: Record<ItemRegularidade, string> = {
  estatuto: 'o estatuto',
  cartao_cnpj: 'o Cartão CNPJ',
  natureza_juridica: 'o Cartão CNPJ novo, como organização religiosa',
  ata_diretoria: 'a ata nova',
  alvara: 'o alvará',
}

const UM_DIA = 86_400_000

/** Dias de `de` até `ate` (datas aaaa-mm-dd; negativo se `ate` vem antes). */
export function diasEntre(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / UM_DIA)
}

/** Soma dias a uma data aaaa-mm-dd. */
export function somarDias(data: string, dias: number): string {
  return new Date(Date.parse(`${data}T12:00:00Z`) + dias * UM_DIA).toISOString().slice(0, 10)
}

/** O fim do mandato: a posse mais N anos, menos um dia (posse 01/01/2025, 4 anos → 31/12/2028). */
export function fimDoMandato(posse: string, anos: number): string {
  const [a, m, d] = posse.split('-').map(Number)
  const fim = new Date(Date.UTC(a + anos, m - 1, d, 12))
  // 29/02 + N anos em ano comum: o JavaScript passa para 01/03; o dia anterior fica certo
  return new Date(fim.getTime() - UM_DIA).toISOString().slice(0, 10)
}

export type CargoComMandato = { inicio: string; fim: string }

/** A diretoria vale até o MENOR mandato (null se algum cargo está sem as datas). */
export function menorMandato(cargos: readonly CargoComMandato[]): string | null {
  if (cargos.length === 0 || cargos.some((c) => !c.inicio || !c.fim)) return null
  return cargos.reduce((menor, c) => (c.fim < menor ? c.fim : menor), cargos[0].fim)
}

/** "faltam 43 dias", "vence hoje", "venceu há 3 dias". */
export function textoDoPrazo(hoje: string, ate: string): string {
  const dias = diasEntre(hoje, ate)
  if (dias > 1) return `faltam ${dias} dias`
  if (dias === 1) return 'falta 1 dia'
  if (dias === 0) return 'vence hoje'
  return dias === -1 ? 'venceu ontem' : `venceu há ${-dias} dias`
}

/**
 * A igreja suspensa: os dias que ainda tem para mandar o documento, contando hoje (D-12, 22/11/2026). O documento venceu
 * no dia D; a suspensão começa em D+1 e o prazo vai até D+30 (`prazo_ate`); o bloqueio começa em D+31. Então: 30 no dia
 * da suspensão, 1 no dia do prazo (o último dia) e 0 depois. Todas as telas usam esta conta.
 */
export function diasParaMandar(hoje: string, prazoAte: string): number {
  return Math.max(0, diasEntre(hoje, prazoAte) + 1)
}

/** "faltam 30 dias", "último dia" ou "prazo encerrado" (o texto curto, entre parênteses ou no selo). */
export function textoDosDiasParaMandar(hoje: string, prazoAte: string): string {
  const dias = diasParaMandar(hoje, prazoAte)
  if (dias > 1) return `faltam ${dias} dias`
  return dias === 1 ? 'último dia' : 'prazo encerrado'
}

/** "faltam 30 dias para mandar o estatuto", "último dia para mandar o estatuto" ou "acabou o prazo para mandar o estatuto". */
export function fraseParaMandar(hoje: string, prazoAte: string, oQue = ''): string {
  const dias = diasParaMandar(hoje, prazoAte)
  const resto = oQue ? ` ${oQue}` : ''
  if (dias > 1) return `faltam ${dias} dias para mandar${resto}`
  return dias === 1 ? `último dia para mandar${resto}` : `acabou o prazo para mandar${resto}`
}

/** O que suspendeu a igreja, em duas listas: o que venceu e o que nunca veio (faltava na ativação). */
export function separarVencidos(s: Pick<SituacaoIgreja, 'vencidos' | 'nunca_vieram'>): { venceram: ItemRegularidade[]; nuncaVieram: ItemRegularidade[] } {
  return {
    venceram: s.vencidos.filter((v) => !s.nunca_vieram?.includes(v)),
    nuncaVieram: s.vencidos.filter((v) => s.nunca_vieram?.includes(v)),
  }
}

/** Para a secretaria, com os nomes: ["Venceu: Alvará de licenciamento", "Não veio: Estatuto"]. */
export function oQueSuspendeu(s: Pick<SituacaoIgreja, 'vencidos' | 'nunca_vieram'>): string[] {
  const { venceram, nuncaVieram } = separarVencidos(s)
  const nomes = (itens: ItemRegularidade[]) => itens.map((v) => NOME_DO_ITEM[v]).join(', ')
  return [...(venceram.length > 0 ? [`Venceu: ${nomes(venceram)}`] : []), ...(nuncaVieram.length > 0 ? [`Não veio: ${nomes(nuncaVieram)}`] : [])]
}

/**
 * Por que a igreja está suspensa, separando o que venceu do que nunca veio (o que faltava na ativação; regras de
 * 26/11/2026): "o alvará venceu", "4 itens não vieram", "o alvará venceu e o estatuto não veio".
 */
export function porqueSuspensa(s: Pick<SituacaoIgreja, 'vencidos' | 'nunca_vieram'>): string {
  const { venceram, nuncaVieram: nunca } = separarVencidos(s)
  const partes: string[] = []
  if (venceram.length > 0) partes.push(`${listaCurta(venceram)} ${venceram.length === 1 ? 'venceu' : 'venceram'}`)
  if (nunca.length > 0) partes.push(`${listaCurta(nunca)} ${nunca.length === 1 ? 'não veio' : 'não vieram'}`)
  return partes.join(' e ')
}

/**
 * A igreja em regularização (a regra 1, confirmada em 27/11/2026): o que nunca veio e ainda está nos dias para mandar,
 * contados da ativação, com a igreja regular. Null se não há nada assim (o alvará na tolerância de janeiro venceu; o
 * novo que espera a conferência não tem data).
 */
export function pendenciaDaAtivacao(
  s: Pick<SituacaoIgreja, 'situacao' | 'pendencias' | 'pendencias_ate' | 'nunca_vieram'>,
): { itens: ItemRegularidade[]; ate: string } | null {
  if (s.situacao !== 'regular' || !s.pendencias_ate) return null
  const itens = s.pendencias.filter((p) => s.nunca_vieram?.includes(p))
  return itens.length > 0 ? { itens, ate: s.pendencias_ate } : null
}

/**
 * A nota dos prazos na Minha igreja › Documentos (as regras de 26/11/2026): nos dias depois da ativação, a mesma frase e
 * a mesma data do Início do pastor; sempre, a regra de que, passado o prazo, a igreja fica suspensa no dia seguinte
 * (o vencimento, a tolerância do alvará do ano ou os dias contados da ativação). A tela 9.25, com a data de cada
 * documento, vem depois.
 */
export function notaDosPrazosDaIgreja(s: Pick<SituacaoIgreja, 'situacao' | 'pendencias' | 'pendencias_ate' | 'nunca_vieram'>): string {
  const avisos =
    'Os avisos dos vencimentos chegam a você, presidente da igreja, pelo sino: 60 e 30 dias antes. A responsabilidade é sua; a secretaria não acompanha os prazos.'
  const emRegularizacao = pendenciaDaAtivacao(s)
  const agora = emRegularizacao
    ? ` A igreja está em regularização: mande ${listaCurta(emRegularizacao.itens)} até ${formatarData(emRegularizacao.ate)}; depois, ela fica suspensa.`
    : ''
  return `${avisos}${agora} Passou do prazo sem o documento, a igreja fica suspensa no dia seguinte.`
}

/** O que ainda falta para a secretaria ativar a igreja nova (a Q5). */
export type FaltaParaAtivar = 'dados' | 'endereco' | 'diretoria_recusada' | 'quem_preside' | 'cartao_cnpj' | 'cartao_na_fila'

/**
 * A Q5 (decisão do presidente de 27/11/2026), a mesma conta do banco (interno.ativar_igreja): os dados e o endereço
 * aprovados, a diretoria não recusada (29/11/2026; em análise, sem a ata, não barra), quem preside informado (com a
 * limpeza do banco, interno.sem_invisiveis) e o Cartão CNPJ conferido, sem outro Cartão esperando a conferência. O
 * estatuto, a ata e o alvará podem vir nos dias depois da ativação. Vazio: o botão se libera.
 */
export function oQueFaltaParaAtivar(
  itens: readonly { item: string; situacao: string }[],
  documentos: readonly { tipo: TipoDocumentoIgreja; situacao: string }[],
  presidenteNome: string | null | undefined,
): FaltaParaAtivar[] {
  const falta: FaltaParaAtivar[] = []
  for (const nome of ['dados', 'endereco'] as const) {
    if (itens.some((i) => i.item === nome && i.situacao !== 'aprovado')) falta.push(nome)
  }
  if (itens.some((i) => i.item === 'diretoria' && i.situacao === 'recusado')) falta.push('diretoria_recusada')
  if (!semInvisiveis(presidenteNome ?? '')) falta.push('quem_preside')
  const cartoes = documentos.filter((d) => d.tipo === 'cartao_cnpj')
  if (!cartoes.some((d) => d.situacao === 'conferido')) falta.push('cartao_cnpj')
  if (cartoes.some((d) => d.situacao === 'pendente')) falta.push('cartao_na_fila')
  return falta
}

const NOME_DA_FALTA: Record<FaltaParaAtivar, string> = {
  dados: 'os dados aprovados',
  endereco: 'o endereço aprovado',
  diretoria_recusada: 'a ata nova da diretoria (o item foi recusado)',
  quem_preside: 'quem preside',
  cartao_cnpj: 'o Cartão CNPJ conferido',
  cartao_na_fila: 'conferir o Cartão CNPJ que chegou',
}

/**
 * "Falta o endereço aprovado.", "Faltam os dados aprovados.", "Faltam: os dados aprovados e o Cartão CNPJ conferido.";
 * vazio quando nada falta.
 */
export function faltaParaAtivarEmTexto(falta: readonly FaltaParaAtivar[]): string {
  // com o Cartão na fila, o que falta é conferir o que chegou (não repete que falta o conferido)
  const itens = falta.filter((f) => f !== 'cartao_cnpj' || !falta.includes('cartao_na_fila'))
  const nomes = itens.map((f) => NOME_DA_FALTA[f])
  if (nomes.length === 0) return ''
  // um só: o verbo concorda com ele ("os dados", no plural)
  if (nomes.length === 1) return `${itens[0] === 'dados' ? 'Faltam' : 'Falta'} ${nomes[0]}.`
  return `Faltam: ${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}.`
}

/** Até quando vai a tolerância do alvará que vence em 31/12 ("31/01" com 31 dias); null sem tolerância. */
export function fimDaTolerancia(dias: number): string | null {
  if (dias <= 0) return null
  const fim = new Date(Date.UTC(2001, 11, 31 + dias, 12)) // a conta num ano comum
  return `${String(fim.getUTCDate()).padStart(2, '0')}/${String(fim.getUTCMonth() + 1).padStart(2, '0')}`
}

/** "2 anos e 1 mês", "5 meses", "43 dias": o tempo que falta, do jeito de falar. */
export function tempoQueFalta(hoje: string, ate: string): string {
  const dias = diasEntre(hoje, ate)
  if (dias < 60) return dias === 1 ? '1 dia' : `${Math.max(dias, 0)} dias`
  const meses = Math.floor(dias / 30.44)
  const anos = Math.floor(meses / 12)
  const resto = meses % 12
  const textoMeses = (n: number) => (n === 1 ? '1 mês' : `${n} meses`)
  if (anos === 0) return textoMeses(meses)
  const textoAnos = anos === 1 ? '1 ano' : `${anos} anos`
  return resto === 0 ? textoAnos : `${textoAnos} e ${textoMeses(resto)}`
}

/**
 * A localização tirada do link do Google Maps (ou das coordenadas coladas): "@-6.0679,-49.9022",
 * "?q=-6.0679,-49.9022", "!3d-6.0679!4d-49.9022" ou "-6.0679, -49.9022". Null se não achar.
 */
export function coordenadasDoLink(texto: string): { latitude: number; longitude: number } | null {
  const t = decodeURIComponent(texto.trim())
  const formas = [
    /!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/,
    /@(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/,
    /[?&](?:q|query|ll|destination)=(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/,
    /^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/,
  ]
  for (const forma of formas) {
    const achado = t.match(forma)
    if (!achado) continue
    const latitude = Number(achado[1])
    const longitude = Number(achado[2])
    if (Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180) {
      return { latitude: Math.round(latitude * 1e6) / 1e6, longitude: Math.round(longitude * 1e6) / 1e6 }
    }
  }
  return null
}

/** O tamanho do arquivo do jeito brasileiro: "2,1 MB", "180 KB". */
export function tamanhoDoArquivo(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
  return `${Math.max(1, Math.round(bytes / 1024))} KB`
}

/** O limite de cada arquivo (parte) de um documento da igreja. */
export const LIMITE_DA_PARTE = 25 * 1024 * 1024

/** O que vence primeiro na igreja regular (para os avisos de 60 e 30 dias). */
export function vencimentoMaisProximo(s: SituacaoIgreja): { item: ItemRegularidade; ate: string } | null {
  if (s.situacao !== 'regular' || !s.proximo_vencimento) return null
  const ate = s.proximo_vencimento
  const item: ItemRegularidade | undefined =
    s.alvara_ate === ate ? 'alvara' : s.mandato_ate === ate ? 'ata_diretoria' : s.natureza_prazo === ate ? 'natureza_juridica' : s.pendencias[0]
  return item ? { item, ate } : null
}

/** O documento que resolve o item (a natureza se resolve com o Cartão CNPJ novo). */
export const documentoDoItem = (item: ItemRegularidade): TipoDocumentoIgreja => (item === 'natureza_juridica' ? 'cartao_cnpj' : item)

/**
 * A natureza jurídica que o formulário traz marcada (S7-02 a, revisão de 26/11/2026): a da igreja. Sem a natureza no
 * cadastro (a igreja nova, a sem registro), nenhuma: quem manda escolhe, olhando o Cartão CNPJ. Antes, tudo começava em
 * "organização religiosa", e o Cartão da associação privada mandado sem mexer nos botões trocava a natureza da igreja.
 */
export function naturezaInicial(daIgreja: NaturezaJuridica | null | undefined | ''): NaturezaJuridica | null {
  return daIgreja === 'organizacao_religiosa' || daIgreja === 'associacao_privada' ? daIgreja : null
}

/** O Cartão CNPJ só sai com a natureza marcada (os outros documentos não pedem). */
export function problemaNaNatureza(tipo: TipoDocumentoIgreja, natureza: NaturezaJuridica | null): string | null {
  return tipo === 'cartao_cnpj' && natureza === null ? 'Marque a natureza jurídica como está no Cartão CNPJ.' : null
}
