// O recibo do pagamento (rodada 39, tela 10.11): o que a folha escreve, igual no celular, no papel e no PDF.
// O número vem antes do ano (o ajuste do presidente em 08/12/2026): 0012/2027. As datas são as de Parauapebas.

const FUSO = 'America/Belem'

/** O dia de hoje em Parauapebas (aaaa-mm-dd). */
const hojeEmBelem = () => new Date().toLocaleDateString('sv-SE', { timeZone: FUSO })

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']

type Numerado = { numero: number; ano: number }

/** 0012/2027: o número com quatro algarismos, antes do ano. */
export function numeroDoRecibo(r: Numerado): string {
  return `${String(r.numero).padStart(4, '0')}/${r.ano}`
}

/** recibo-0012-2027: o nome do arquivo do PDF (o navegador põe o .pdf). */
export function arquivoDoRecibo(r: Numerado): string {
  return `recibo-${String(r.numero).padStart(4, '0')}-${r.ano}`
}

// ---------- O valor por extenso ----------

const UNIDADES = [
  'zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'catorze',
  'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove',
]
const DEZENAS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa']
const CENTENAS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos']

/** De 1 a 999: "cem", "cento e um", "duzentos e vinte". */
function ate999(n: number): string {
  if (n === 100) return 'cem'
  const partes: string[] = []
  const c = Math.floor(n / 100)
  const resto = n % 100
  if (c > 0) partes.push(CENTENAS[c])
  if (resto > 0 && resto < 20) partes.push(UNIDADES[resto])
  else if (resto >= 20) {
    partes.push(DEZENAS[Math.floor(resto / 10)])
    if (resto % 10 > 0) partes.push(UNIDADES[resto % 10])
  }
  return partes.join(' e ')
}

/** O número inteiro por extenso (até 999.999.999): "mil duzentos e vinte", "dois mil e quinhentos". */
function inteiroPorExtenso(n: number): string {
  if (n === 0) return 'zero'
  const milhoes = Math.floor(n / 1_000_000)
  const milhares = Math.floor((n % 1_000_000) / 1000)
  const resto = n % 1000
  const grupos: string[] = []
  if (milhoes > 0) grupos.push(milhoes === 1 ? 'um milhão' : `${ate999(milhoes)} milhões`)
  if (milhares > 0) grupos.push(milhares === 1 ? 'mil' : `${ate999(milhares)} mil`)
  if (resto > 0) {
    // "mil e cem", "mil e cinco", mas "mil duzentos e vinte"
    const comE = grupos.length > 0 && (resto < 100 || resto % 100 === 0)
    grupos.push(`${comE ? 'e ' : ''}${ate999(resto)}`)
  }
  return grupos.join(' ')
}

/** "vinte reais", "um real e noventa e nove centavos", "duzentos e vinte reais". */
export function valorPorExtenso(valor: number | string): string {
  const centavosTotal = Math.round(Number(valor) * 100)
  const reais = Math.floor(centavosTotal / 100)
  const centavos = centavosTotal % 100
  const partes: string[] = []
  if (reais > 0) {
    const exatoEmMilhoes = reais >= 1_000_000 && reais % 1_000_000 === 0
    partes.push(`${inteiroPorExtenso(reais)} ${reais === 1 ? 'real' : exatoEmMilhoes ? 'de reais' : 'reais'}`)
  }
  if (centavos > 0) partes.push(`${inteiroPorExtenso(centavos)} ${centavos === 1 ? 'centavo' : 'centavos'}`)
  return partes.length > 0 ? partes.join(' e ') : 'zero real'
}

// ---------- O que foi pago ----------

type Referencia = { tipo: 'mensal' | 'anual' | 'inscricao'; competencia: string; exercicio: number }

export function mesEAno(dataIso: string): string {
  const [ano, mes] = dataIso.split('-').map(Number)
  return `${MESES[mes - 1]} de ${ano}`
}

/** A frase depois de "referente à", em três pedaços: o do meio vai em negrito na folha. */
export function partesDaReferencia(r: Referencia): [string, string, string] {
  const exercicio = `${r.exercicio}/${r.exercicio + 1}`
  if (r.tipo === 'inscricao') return ['', 'taxa de inscrição no COMEP', '']
  if (r.tipo === 'anual') return ['', `anuidade do exercício ${exercicio}`, ` (${mesEAno(r.competencia)} a março de ${r.exercicio + 1})`]
  return ['mensalidade de ', mesEAno(r.competencia), ` (exercício ${exercicio})`]
}

/** A frase depois de "referente à": "mensalidade de abril de 2027 (exercício 2027/2028)". */
export function referenciaDoRecibo(r: Referencia): string {
  return partesDaReferencia(r).join('')
}

/** O mês pago, curto, para as listas: "Abril de 2027", "Anuidade 2027/2028", "Taxa de inscrição". */
export function oQuePagou(r: Referencia): string {
  if (r.tipo === 'inscricao') return 'Taxa de inscrição'
  if (r.tipo === 'anual') return `Anuidade ${r.exercicio}/${r.exercicio + 1}`
  const texto = mesEAno(r.competencia)
  return texto.charAt(0).toUpperCase() + texto.slice(1)
}

/** O começo do nome, com o título abreviado na frente, se houver: comeco('Pr. Mateus Oliveira da Silva', 1) → 'Pr. Mateus'. */
export function comeco(nome: string, palavras: number): string {
  const partes = nome.trim().split(/\s+/)
  const comTitulo = /^(pr|pra|ir|ev|pb|dc|miss|bp|rev)\.?$/i.test(partes[0] ?? '') ? 1 : 0
  return partes.slice(0, comTitulo + palavras).join(' ')
}

/** A forma no meio da frase: "pelo PIX", "em dinheiro", "por depósito", "por depósito ou PIX". */
export function comoPagou(forma: string): string {
  if (forma.toUpperCase() === 'PIX') return 'pelo PIX'
  if (forma.toLowerCase() === 'dinheiro') return 'em dinheiro'
  return `por ${forma.toLowerCase().replace(/\bpix\b/g, 'PIX')}`
}

// ---------- O recibo da igreja (rodada 43, tela 10.14) ----------

const semAcento = (texto: string) => texto.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Os começos de nome de igreja que pedem "da" ou "do" ("da Igreja …", "do Ministério …"); o resto leva "de". */
const FEMININOS = new Set(['igreja', 'primeira', 'segunda', 'terceira', 'assembleia', 'comunidade', 'congregacao', 'missao', 'catedral', 'casa', 'obra', 'convencao', 'associacao', 'sociedade', 'uniao', 'alianca', 'familia', 'nova', 'santa'])
const MASCULINOS = new Set(['ministerio', 'templo', 'tabernaculo', 'centro', 'santuario', 'movimento', 'instituto', 'conselho', 'evangelho', 'reino', 'avivamento'])

/** "Recebemos da Igreja …", "do Ministério …" ou "de IBFAV": pela primeira palavra do nome da igreja. */
export function daIgreja(nome: string): 'da' | 'do' | 'de' {
  const primeira = semAcento(nome.trim().split(/\s+/)[0] ?? '')
  if (FEMININOS.has(primeira)) return 'da'
  if (MASCULINOS.has(primeira)) return 'do'
  return 'de'
}

type OQueFoiPago = { origem: 'modelo_exclusivo' } | ({ origem: 'contribuicao' } & Referencia)

/** A frase depois de "referente", em três pedaços (o do meio em negrito): "ao modelo exclusivo…" ou "à mensalidade…". */
export function referenteNoRecibo(r: OQueFoiPago): [string, string, string] {
  if (r.origem === 'modelo_exclusivo') return ['ao ', 'modelo exclusivo da credencial', ' dos ministros da igreja']
  const [antes, destaque, depois] = partesDaReferencia(r)
  return [`à ${antes}`, destaque, depois]
}

/** O que a igreja pagou, para as listas: "Modelo exclusivo da credencial". */
export function oQueAIgrejaPagou(_r: { origem: 'modelo_exclusivo' }): string {
  return 'Modelo exclusivo da credencial'
}

/** Os anos do "Ano" da lista dos recibos da igreja: os que têm recibo, do mais novo; sem nenhum, o ano de hoje. */
export function anosParaEscolher(recibos: { ano: number }[], anoDeHoje: number = Number(hojeEmBelem().slice(0, 4))): number[] {
  const anos = [...new Set(recibos.map((r) => r.ano))].sort((a, b) => b - a)
  return anos.length > 0 ? anos : [anoDeHoje]
}

const ddmmaaaa = (iso: string) => iso.split('-').reverse().join('/')

/**
 * "Até quando" vai o acesso aos recibos da igreja (rodada 43, R1): o fim do mandato (o padrão, e o máximo) e o fim de
 * cada ano antes dele, a partir de hoje. As datas em aaaa-mm-dd.
 */
export function opcoesDoAte(fimDoMandato: string, hoje: string = hojeEmBelem()): { data: string; texto: string }[] {
  const opcoes = [{ data: fimDoMandato, texto: `${ddmmaaaa(fimDoMandato)} (o fim do mandato)` }]
  for (let ano = Number(fimDoMandato.slice(0, 4)); ano >= Number(hoje.slice(0, 4)); ano--) {
    const fimDoAno = `${ano}-12-31`
    if (fimDoAno < fimDoMandato && fimDoAno >= hoje) opcoes.push({ data: fimDoAno, texto: ddmmaaaa(fimDoAno) })
  }
  return opcoes
}

// ---------- As datas, no fuso de Parauapebas ----------

/** "Parauapebas, 9 de abril de 2027.": o dia em que a tesouraria confirmou. */
export function dataDoRecibo(instante: string): string {
  const dia = new Date(instante).toLocaleDateString('pt-BR', { timeZone: FUSO, day: 'numeric', month: 'long', year: 'numeric' })
  return `Parauapebas, ${dia}.`
}

/** "09/04/2027 às 19h42" */
export function confirmadoNoRecibo(instante: string): string {
  const data = new Date(instante)
  const dia = data.toLocaleDateString('pt-BR', { timeZone: FUSO })
  const hora = data.toLocaleTimeString('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return `${dia} às ${hora.replace(':', 'h')}`
}

// ---------- Minha igreja › Recibos ----------

/** A aba Recibos de Minha igreja (rodada 43): a lista, o "Quem vê" (/quem-ve) e o recibo aberto (/<id>). */
export const CAMINHO_DOS_RECIBOS = '/minha-igreja/recibos'

/** O endereço é da aba Recibos (a lista, o "Quem vê" ou um recibo)? */
export const naParteDosRecibos = (caminho: string): boolean =>
  caminho === CAMINHO_DOS_RECIBOS || caminho.startsWith(`${CAMINHO_DOS_RECIBOS}/`)

/**
 * O que Minha igreja mostra a quem preside a igreja suspensa: o caminho de volta (rodada 12), menos os recibos, que são
 * documentos da igreja: a aba Recibos, o "Quem vê" (ver e tirar o acesso) e o recibo do aviso do sino continuam
 * abrindo (o portão de 10/12/2026, A5; o banco também deixa).
 */
export function telaDaIgrejaSuspensa(caminho: string): 'caminho-de-volta' | 'recibos' {
  return naParteDosRecibos(caminho) ? 'recibos' : 'caminho-de-volta'
}
