// Modelo (desenho) da credencial: o que vai em cada lado, onde fica e como aparece.
// Medidas em MILÍMETROS no cartão (o padrão é o CR80, 85,6 × 53,98 mm, o de cartão de crédito; o tamanho vem no
// próprio modelo e muda no editor); letras em PONTOS (pt), como nos editores de texto.
// O mesmo modelo desenha a credencial digital (tela) e a impressa (tamanho real).
// Cada item tem a sua caixa fixa: um texto comprido diminui a letra para caber, nunca empurra nem corta os outros.
// Fase 3.4: a secretaria muda o modelo no editor; sem modelo salvo, vale o MODELO_PADRAO.
// Fase 5.5 (parte 7): vários modelos (um por grupo); o do ministro em readequação tem a faixa de aviso.
import type { DadosCredencial, PacoteCredenciais } from '../dados/credencial'
import { formatarCnpj, formatarCpf, formatarData, formatarDataDeInstante, tituloNaCredencial } from './formatos.ts'
import { ehSimbolo, SIMBOLOS, type ChaveSimbolo } from './simbolos.ts'

export const LARGURA_MM = 85.6
export const ALTURA_MM = 53.98
/** 1 pt = 1/72 polegada */
export const PT_EM_MM = 25.4 / 72
export const MAXIMO_ELEMENTOS = 60

export type Lado = 'frente' | 'verso'
export type Alinhamento = 'esquerda' | 'centro' | 'direita'
export type Peso = 400 | 600 | 700 | 800
export type Fonte = 'sans' | 'serif' | 'inter' | 'jakarta'

/** O cartão: tamanho (mm), cantos (0 = retos, para a guilhotina), sangria e área segura (as guias do editor). */
export type Cartao = { largura: number; altura: number; cantos: number; sangria: number; seguranca: number }

export const CARTAO_PADRAO: Cartao = { largura: LARGURA_MM, altura: ALTURA_MM, cantos: 0, sangria: 2, seguranca: 3 }

/** Os tamanhos prontos do editor (rodada 8). */
export const TAMANHOS = [
  { chave: 'cr80', nome: 'Cartão de crédito (CR80)', detalhe: '85,6 × 54 mm · o padrão', largura: LARGURA_MM, altura: ALTURA_MM },
  { chave: 'cracha', nome: 'Crachá em pé', detalhe: '54 × 85,6 mm', largura: ALTURA_MM, altura: LARGURA_MM },
  { chave: 'maior', nome: 'Carteirinha maior', detalhe: '100 × 70 mm', largura: 100, altura: 70 },
] as const

type Caixa = {
  id: string
  x: number
  y: number
  w: number
  h: number
  /** graus */
  rotacao: number
}

export type ElementoTexto = Caixa & {
  tipo: 'texto'
  /** Texto fixo e/ou dados do associado entre chaves: {nome}, {cpf}… (lista em CAMPOS) */
  texto: string
  /** pt */
  tamanho: number
  peso: Peso
  cor: string
  alinhamento: Alinhamento
  maiusculas: boolean
  italico: boolean
  /** espaço entre as letras (em) */
  espacamento: number
  /** várias linhas; senão, uma linha só (a letra diminui para caber) */
  quebrar: boolean
  fonte: Fonte
  opacidade: number
  /** texto comprido: diminuir a letra para caber (senão, corta com "…") */
  encolher: boolean
  /** a menor letra (pt) ao diminuir; vazio = 45% do tamanho */
  minimo: number | null
}

export type ElementoForma = Caixa & {
  tipo: 'forma'
  forma: 'retangulo' | 'elipse'
  cor: string
  /** segunda cor (degradê); null = cor única */
  cor2: string | null
  /** direção do degradê, em graus */
  angulo: number
  /** cantos arredondados (mm) */
  raio: number
  /** espessura da borda (mm); 0 = sem borda */
  borda: number
  corBorda: string
  opacidade: number
}

export type ElementoFoto = Caixa & { tipo: 'foto'; raio: number; borda: number; corBorda: string }

export type ElementoQr = Caixa & { tipo: 'qr'; cor: string }

export type ElementoImagem = Caixa & {
  tipo: 'imagem'
  /** 'logo' (o logo do sistema), 'denominacao' (o logotipo da denominação de cada pessoa) ou o arquivo enviado no editor */
  arquivo: string
  ajuste: 'conter' | 'cobrir'
  raio: number
  borda: number
  corBorda: string
  opacidade: number
}

/** A faixa de aviso (a credencial do ministro em readequação): listrada, com o texto no meio; vai num lado do cartão. */
export type ElementoFaixa = Caixa & {
  tipo: 'faixa'
  texto: string
  /** as listras: as duas cores */
  cor: string
  cor2: string
  corTexto: string
  /** pt */
  tamanho: number
}

/** Um símbolo da biblioteca (desenho próprio em SVG, nunca emoji): utilitarios/simbolos.ts. */
export type ElementoSimbolo = Caixa & {
  tipo: 'simbolo'
  simbolo: ChaveSimbolo
  cor: string
  /** espessura do traço (na grade de 24) */
  traco: number
  opacidade: number
}

export type Elemento = ElementoTexto | ElementoForma | ElementoFoto | ElementoQr | ElementoImagem | ElementoFaixa | ElementoSimbolo
export type TipoElemento = Elemento['tipo']
/** A marca d'água: o símbolo do COMEP ou um da biblioteca, bem claro no meio do lado. */
export type MarcaDagua = { simbolo: 'comep' | ChaveSimbolo; opacidade: number; cor: string }
export type Face = {
  fundo: string
  /** segunda cor do fundo (degradê); vazio = cor única */
  fundo2: string | null
  anguloFundo: number
  /** imagem de fundo enviada no editor (cobre o lado) */
  imagem: string | null
  marca: MarcaDagua | null
  elementos: Elemento[]
}
export type ModeloCredencial = { versao: 1; cartao: Cartao; frente: Face; verso: Face }

/** O tipo do modelo no banco (credencial_modelos.tipo). */
export type TipoModelo = 'padrao' | 'grupo' | 'exclusivo' | 'readequacao'

// ---------------------------------------------------------------------
// Dados que podem ir na credencial
// ---------------------------------------------------------------------

export const CAMPOS = [
  { chave: 'nome', rotulo: 'Nome' },
  { chave: 'titulo_funcao', rotulo: 'Título e função' },
  { chave: 'titulo', rotulo: 'Título' },
  { chave: 'funcao', rotulo: 'Função na igreja' },
  { chave: 'cpf', rotulo: 'CPF' },
  { chave: 'numero', rotulo: 'Nº de registro' },
  { chave: 'desde', rotulo: 'Associado desde' },
  { chave: 'validade', rotulo: 'Válida até' },
  { chave: 'emissao', rotulo: 'Emitida em' },
  { chave: 'igreja', rotulo: 'Igreja (sigla)' },
  { chave: 'igreja_nome', rotulo: 'Igreja (nome completo)' },
  { chave: 'cnpj', rotulo: 'CNPJ da igreja' },
  { chave: 'mae', rotulo: 'Nome da mãe' },
  { chave: 'pai', rotulo: 'Nome do pai' },
  { chave: 'texto_verso', rotulo: 'Texto do verso (Validade e verso)' },
  { chave: 'cargo', rotulo: 'Cargo na diretoria' },
  { chave: 'anos', rotulo: 'Anos de COMEP' },
  { chave: 'prazo', rotulo: 'Prazo da readequação' },
] as const

const NOME_DO_CARGO: Record<string, string> = {
  presidente: 'Presidente do COMEP',
  vice_presidente: 'Vice-presidente do COMEP',
  primeiro_secretario: '1º secretário do COMEP',
  segundo_secretario: '2º secretário do COMEP',
  primeiro_tesoureiro: '1º tesoureiro do COMEP',
  segundo_tesoureiro: '2º tesoureiro do COMEP',
  secretario_executivo: 'Secretário executivo do COMEP',
  conselheiro_fiscal: 'Conselho Fiscal do COMEP',
}

/** Anos completos de COMEP no dia (para o modelo "10 anos de COMEP"). */
export function anosDeComep(admitido: string | null, hoje: string): string {
  if (!admitido) return ''
  const [a, m, d] = admitido.split('-').map(Number)
  const [ha, hm, hd] = hoje.split('-').map(Number)
  const anos = ha - a - (hm < m || (hm === m && hd < d) ? 1 : 0)
  return anos >= 1 ? `${anos} ${anos === 1 ? 'ano' : 'anos'} de COMEP` : ''
}

export type ChaveCampo = (typeof CAMPOS)[number]['chave']
export type ValoresCredencial = Record<ChaveCampo, string>

/** A validade sem a data do fim do mandato (#163): no cartão, "Válida enquanto associado ativo". */
export const VALIDADE_SEM_DATA = 'enquanto associado ativo'

/** O que cada dado mostra. Falta de dado obrigatório aparece como "—" (é pendência); o pai é opcional. */
export function valoresDaCredencial(c: DadosCredencial, textoVerso: string): ValoresCredencial {
  const titulo = tituloNaCredencial(c.titulo, c.titulo_suspenso)
  const funcao = c.funcao ?? ''
  return {
    nome: c.nome,
    titulo_funcao: [titulo, funcao].filter(Boolean).join(' · ') || '—',
    titulo: titulo || '—',
    funcao,
    cpf: c.cpf ? formatarCpf(c.cpf) : '—',
    numero: String(c.numero_registro).padStart(4, '0'),
    desde: c.admitido_em ? formatarData(c.admitido_em) : '—',
    validade: c.valida_ate ? formatarData(c.valida_ate) : VALIDADE_SEM_DATA,
    emissao: c.emitida_em ? formatarDataDeInstante(c.emitida_em) : '—',
    igreja: c.igreja_sigla || c.igreja || '—',
    igreja_nome: c.igreja || '—',
    cnpj: c.igreja_cnpj ? formatarCnpj(c.igreja_cnpj) : '—',
    mae: c.nome_mae || '—',
    pai: c.nome_pai || '',
    texto_verso: textoVerso,
    cargo: c.cargo ? (NOME_DO_CARGO[c.cargo] ?? '') : '',
    anos: anosDeComep(c.admitido_em, new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Belem' })),
    prazo: c.prazo_readequacao ? formatarData(c.prazo_readequacao) : '—',
  }
}

// Partículas que ficam por extenso (e somem só no último passo) e finais que andam junto com o último nome
const PARTICULAS = new Set(['de', 'da', 'das', 'do', 'dos', 'e', "d'"])
const FINAIS = new Set(['filho', 'filha', 'júnior', 'junior', 'jr.', 'neto', 'neta', 'sobrinho', 'sobrinha', 'segundo', 'terceiro'])

/**
 * Formas do nome, da completa para a mais curta, como nos documentos brasileiros: os nomes do meio viram
 * iniciais, do último para o primeiro ("Antonio Carlos F. das C. N. de Oliveira" … "Antonio C. F. C. N. Oliveira").
 * O primeiro e o último nome (com Filho, Júnior, Neto…) ficam sempre por extenso.
 */
export function abreviacoesDoNome(nome: string): string[] {
  const partes = nome.trim().split(/\s+/).filter(Boolean)
  if (partes.length <= 2) return [partes.join(' ')]
  let fim = partes.length - 1
  if (fim > 1 && FINAIS.has(partes[fim].toLowerCase())) fim--
  const meio = partes.slice(1, fim)
  const formas = [partes.join(' ')]
  const atual = [...meio]
  for (let i = meio.length - 1; i >= 0; i--) {
    if (PARTICULAS.has(meio[i].toLowerCase())) continue
    atual[i] = `${meio[i].charAt(0).toUpperCase()}.`
    formas.push([partes[0], ...atual, ...partes.slice(fim)].join(' '))
  }
  const semParticulas = atual.filter((p) => !PARTICULAS.has(p.toLowerCase()))
  if (semParticulas.length !== atual.length) formas.push([partes[0], ...semParticulas, ...partes.slice(fim)].join(' '))
  return [...new Set(formas)]
}

/** O "até" da validade: antes de {validade} no mesmo texto, ou no fim do rótulo que fica por cima dela. */
const ATE_DA_VALIDADE = /(v[áa]lid[ao]s?|validade|vale)\s+at[ée](?:\s*:)?(?=\s*(?:\{validade\}|$))/gi

/**
 * Troca {chave} pelo dado. Chave desconhecida fica como está (assim o erro de digitação aparece). Sem a data do fim do
 * mandato, o "até" sai junto: o desenho gravado diz "Válida até {validade}", e a versão gravada não muda.
 */
export function preencher(texto: string, valores: ValoresCredencial): string {
  const semAte = valores.validade === VALIDADE_SEM_DATA ? texto.replace(ATE_DA_VALIDADE, '$1') : texto
  return semAte.replace(/\{([a-z_]+)\}/g, (inteiro, chave: string) =>
    Object.hasOwn(valores, chave) ? valores[chave as ChaveCampo] : inteiro,
  )
}

/** Os dados que são nome de pessoa: o comprido abrevia os do meio (o da mãe e o do pai, decisão de 31/12/2026, #243). */
const NOMES_DE_PESSOA = ['nome', 'mae', 'pai'] as const

/** O texto do item com os dados, da forma completa para a mais curta; sem nome de pessoa, só a completa. */
export function formasDoTexto(texto: string, valores: ValoresCredencial): string[] {
  const nomes = NOMES_DE_PESSOA.filter((chave) => texto.includes(`{${chave}}`)).map((chave) => ({ chave, formas: abreviacoesDoNome(valores[chave]) }))
  return Array.from({ length: Math.max(1, ...nomes.map((n) => n.formas.length)) }, (_, i) =>
    preencher(texto, { ...valores, ...Object.fromEntries(nomes.map((n) => [n.chave, n.formas[Math.min(i, n.formas.length - 1)]])) }),
  )
}

/** Dados FICTÍCIOS para a prévia do editor — com nome bem comprido, para conferir se tudo cabe. */
export const DADOS_EXEMPLO: DadosCredencial = {
  pessoa_id: '00000000-0000-0000-0000-000000000000',
  codigo: '0123456789abcdef0123456789abcdef',
  nome: 'Maria Aparecida dos Santos Oliveira Ferreira de Souza',
  cpf: '12345678909',
  nome_pai: 'José Raimundo de Souza Oliveira Ferreira',
  nome_mae: 'Francisca das Chagas dos Santos Oliveira',
  numero_registro: 1234,
  admitido_em: '2021-06-01',
  titulo: 'Pastor(a)',
  funcao: 'Presidente da igreja',
  igreja: 'Igreja Evangélica Assembleia de Deus Ministério de Exemplo em Parauapebas',
  igreja_sigla: 'IEADMEP',
  igreja_cnpj: 'ZZZZZZZZ000100',
  foto_caminho: null,
  foto_publica: null,
  valida_ate: '2029-12-31',
  emitida_em: '2026-11-13T12:00:00-03:00',
  em_dia: true,
  jubilado: false,
  pendencias: [],
  cargo: 'vice_presidente',
  prazo_readequacao: '2027-04-02', // exemplo: 120 dias da ativação em 03/12/2026
}

// ---------------------------------------------------------------------
// Modelo padrão
// ---------------------------------------------------------------------

const VERMELHO_ESCURO = '#7f1d1d'
const VERMELHO = '#b91c1c'
const VERMELHO_CLARO = '#dc2626'
const ROSA = '#fecaca'
const TINTA = '#18181b'
const CINZA = '#71717a'
const CINZA_ESCURO = '#52525b'
const BRANCO = '#ffffff'

const TEXTO: Omit<ElementoTexto, 'id' | 'x' | 'y' | 'w' | 'h' | 'texto'> = {
  tipo: 'texto',
  rotacao: 0,
  tamanho: 7,
  peso: 400,
  cor: TINTA,
  alinhamento: 'esquerda',
  maiusculas: false,
  italico: false,
  espacamento: 0,
  quebrar: false,
  fonte: 'sans',
  opacidade: 1,
  encolher: true,
  minimo: null,
}

const FORMA: Omit<ElementoForma, 'id' | 'x' | 'y' | 'w' | 'h' | 'cor'> = {
  tipo: 'forma',
  rotacao: 0,
  forma: 'retangulo',
  cor2: null,
  angulo: 90,
  raio: 0,
  borda: 0,
  corBorda: TINTA,
  opacidade: 1,
}

function texto(id: string, x: number, y: number, w: number, h: number, conteudo: string, estilo: Partial<ElementoTexto> = {}): ElementoTexto {
  return { ...TEXTO, ...estilo, id, x, y, w, h, texto: conteudo }
}

function forma(id: string, x: number, y: number, w: number, h: number, cor: string, estilo: Partial<ElementoForma> = {}): ElementoForma {
  return { ...FORMA, ...estilo, id, x, y, w, h, cor }
}

const rotulo = (id: string, x: number, y: number, w: number, conteudo: string) =>
  texto(id, x, y, w, 2.3, conteudo, { tamanho: 5, peso: 600, cor: CINZA, maiusculas: true, espacamento: 0.05 })

const dado = (id: string, x: number, y: number, w: number, conteudo: string) =>
  texto(id, x, y, w, 3.4, conteudo, { tamanho: 7.5, peso: 700 })

/** O nome da mãe e o do pai: o comprido é abreviado; se nem assim couber, diminui até 3 pt antes de sair cortado. */
const FILIACAO: Partial<ElementoTexto> = { tamanho: 7, peso: 700, minimo: 3 }

// Colunas dos dados na frente
const COL_A = 26.2
const COL_B = 55.6
const LARG_A = 27.4
const LARG_B = 26.6

/** Lado com fundo de cor única, sem imagem e sem marca d'água. */
function lado(fundo: string, elementos: Elemento[]): Face {
  return { fundo, fundo2: null, anguloFundo: 90, imagem: null, marca: null, elementos }
}

export const MODELO_PADRAO: ModeloCredencial = {
  versao: 1,
  cartao: { ...CARTAO_PADRAO },
  frente: lado(BRANCO, [
      forma('faixa-topo', 0, 0, LARGURA_MM, 12.8, VERMELHO_ESCURO, { cor2: VERMELHO_CLARO, angulo: 115 }),
      { id: 'logo', tipo: 'imagem', x: 3.4, y: 1.9, w: 9, h: 9, rotacao: 0, arquivo: 'logo', ajuste: 'conter', raio: 1.6, borda: 0.35, corBorda: ROSA, opacidade: 1 },
      texto('conselho', 14.4, 2.2, 48.4, 2.7, 'Conselho de Ministros Evangélicos de Parauapebas', {
        tamanho: 4.8,
        peso: 600,
        cor: BRANCO,
        maiusculas: true,
        espacamento: 0.03,
      }),
      texto('sigla', 14.4, 4.8, 40, 6.4, 'COMEP', { tamanho: 15, peso: 800, cor: BRANCO, espacamento: 0.14 }),
      forma('divisoria', 63.6, 3, 0.3, 6.8, ROSA),
      texto('tipo', 64.8, 3, 18, 6.8, 'Credencial de associado', {
        tamanho: 5.2,
        peso: 700,
        cor: BRANCO,
        alinhamento: 'direita',
        maiusculas: true,
        espacamento: 0.08,
        quebrar: true,
      }),
      { id: 'foto', tipo: 'foto', x: 3.6, y: 15.4, w: 19.5, h: 26, rotacao: 0, raio: 1.2, borda: 0.35, corBorda: VERMELHO },
      texto('nome', COL_A, 14.8, 56, 4.6, '{nome}', { tamanho: 10, peso: 800, maiusculas: true }),
      texto('titulo', COL_A, 19.4, 56, 3.4, '{titulo_funcao}', { tamanho: 7, peso: 700, cor: VERMELHO }),
      rotulo('rotulo-cpf', COL_A, 24.2, LARG_A, 'CPF'),
      dado('cpf', COL_A, 26.4, LARG_A, '{cpf}'),
      rotulo('rotulo-numero', COL_B, 24.2, LARG_B, 'Nº de registro'),
      dado('numero', COL_B, 26.4, LARG_B, '{numero}'),
      rotulo('rotulo-desde', COL_A, 30.8, LARG_A, 'Associado desde'),
      dado('desde', COL_A, 33, LARG_A, '{desde}'),
      rotulo('rotulo-validade', COL_B, 30.8, LARG_B, 'Válida até'),
      dado('validade', COL_B, 33, LARG_B, '{validade}'),
      rotulo('rotulo-igreja', COL_A, 37.4, LARG_A, 'Igreja'),
      dado('igreja', COL_A, 39.6, LARG_A, '{igreja}'),
      rotulo('rotulo-cnpj', COL_B, 37.4, LARG_B, 'CNPJ da igreja'),
      dado('cnpj', COL_B, 39.6, LARG_B, '{cnpj}'),
      forma('rodape', 0, 48.4, LARGURA_MM, 5.58, '#f4f4f5'),
      forma('rodape-linha', 0, 48.4, LARGURA_MM, 0.25, '#e4e4e7'),
      texto('rodape-texto', 3, 49.1, 79.6, 4.2, 'Situação atual: confira pelo QR Code no verso', {
        tamanho: 5.2,
        cor: CINZA_ESCURO,
        alinhamento: 'centro',
      }),
  ]),
  verso: lado(BRANCO, [
      forma('faixa-topo', 0, 0, LARGURA_MM, 2.4, VERMELHO_ESCURO, { cor2: VERMELHO_CLARO, angulo: 90 }),
      { id: 'qr', tipo: 'qr', x: 4.2, y: 5.6, w: 25, h: 25, rotacao: 0, cor: '#000000' },
      texto('qr-legenda', 3.2, 31.2, 27, 5.8, 'Aponte a câmera do celular para conferir a situação atual', {
        tamanho: 4.8,
        cor: CINZA_ESCURO,
        alinhamento: 'centro',
        quebrar: true,
      }),
      rotulo('rotulo-filiacao', 33.6, 5.4, 49, 'Filiação'),
      texto('mae', 33.6, 7.7, 49, 3.3, '{mae}', FILIACAO),
      texto('pai', 33.6, 11, 49, 3.3, '{pai}', FILIACAO),
      texto('texto-verso', 33.6, 15.4, 49, 18.4, '{texto_verso}', { tamanho: 5.4, cor: '#3f3f46', quebrar: true }),
      forma('assinatura-linha', 40, 39.6, 35, 0.25, CINZA_ESCURO),
      texto('assinatura', 33.6, 40.2, 49, 2.9, 'Presidente do COMEP', { tamanho: 5.2, cor: CINZA_ESCURO, alinhamento: 'centro' }),
      forma('rodape', 0, 48.4, LARGURA_MM, 5.58, VERMELHO_ESCURO, { cor2: VERMELHO, angulo: 90 }),
      texto('rodape-texto', 3, 49.1, 79.6, 4.2, 'COMEP · Parauapebas/PA · Nº {numero} · Emitida em {emissao}', {
        tamanho: 5.2,
        peso: 600,
        cor: BRANCO,
        alinhamento: 'centro',
        espacamento: 0.02,
      }),
  ]),
}

// ---------------------------------------------------------------------
// Conferência do modelo (vindo do banco ou do editor): o que não presta é corrigido ou descartado
// ---------------------------------------------------------------------

const COR = /^#[0-9a-f]{6}$/i
const ID = /^[a-z0-9-]{1,40}$/i
/** Logo do sistema, logotipo da denominação de cada pessoa ou imagem enviada no editor (pasta pública "credencial-modelo") */
const ARQUIVO = /^(logo|denominacao|[0-9a-f-]{36}\.(png|jpg|webp))$/
/** Imagem de fundo: só a enviada no editor */
const ARQUIVO_FUNDO = /^[0-9a-f-]{36}\.(png|jpg|webp)$/

type Bruto = Record<string, unknown>

const ehObjeto = (v: unknown): v is Bruto => typeof v === 'object' && v !== null && !Array.isArray(v)

function num(v: unknown, min: number, max: number, padrao: number): number {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : padrao
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100))
}

function cor(v: unknown, padrao: string): string {
  return typeof v === 'string' && COR.test(v) ? v.toLowerCase() : padrao
}

function opcao<T extends string | number>(v: unknown, opcoes: readonly T[], padrao: T): T {
  return opcoes.includes(v as T) ? (v as T) : padrao
}

const sim = (v: unknown, padrao: boolean) => (typeof v === 'boolean' ? v : padrao)

/**
 * A credencial não fala de votar nem de ser votado (decisão de 15/12/2026). A versão gravada não muda nem se apaga: a
 * frase que a faixa de aviso trazia sai aqui, ao desenhar, em qualquer modelo e também na versão antiga que voltar a uso.
 */
const FRASE_DE_VOTO = /(\s*[·–-]\s*)?sem direito a voto/gi

const textoDoDesenho = (v: unknown, maximo: number) => (typeof v === 'string' ? v.replace(FRASE_DE_VOTO, '').slice(0, maximo) : '')

/** O cartão de um modelo (o modelo antigo, sem o tamanho, é o CR80). */
export function cartaoDe(m: { cartao?: Cartao }): Cartao {
  return m.cartao ?? CARTAO_PADRAO
}

/** Limites de posição e tamanho (mm) para um tamanho de cartão: os mesmos no editor e na conferência. */
export function limitesDo(c: Cartao) {
  return {
    x: [-20, c.largura],
    y: [-20, c.altura],
    w: [0.2, Math.max(120, c.largura * 1.4)],
    h: [0.2, Math.max(80, c.altura * 1.4)],
  } as const
}

/** Limites do cartão padrão (CR80). */
export const LIMITES = limitesDo(CARTAO_PADRAO)

/** Arredonda para o passo (mm). */
export const arredondar = (valor: number, passo: number) => Math.round(Math.round(valor / passo) * passo * 100) / 100

/** Põe a posição e o tamanho dentro dos limites (o editor usa ao arrastar). */
export function limitarCaixa<T extends { x: number; y: number; w: number; h: number }>(e: T, c: Cartao = CARTAO_PADRAO): T {
  const l = limitesDo(c)
  return {
    ...e,
    x: num(e.x, l.x[0], l.x[1], 0),
    y: num(e.y, l.y[0], l.y[1], 0),
    w: num(e.w, l.w[0], l.w[1], 10),
    h: num(e.h, l.h[0], l.h[1], 5),
  }
}

function caixa(b: Bruto, id: string, c: Cartao): Caixa {
  return {
    ...limitarCaixa({ id, x: b.x as number, y: b.y as number, w: b.w as number, h: b.h as number }, c),
    rotacao: num(b.rotacao, -180, 180, 0),
  }
}

function elemento(b: Bruto, id: string, c: Cartao): Elemento | null {
  const base = caixa(b, id, c)
  switch (b.tipo) {
    case 'texto':
      return {
        ...base,
        tipo: 'texto',
        texto: textoDoDesenho(b.texto, 400),
        tamanho: num(b.tamanho, 3, 40, TEXTO.tamanho),
        peso: opcao(b.peso, [400, 600, 700, 800] as const, 400),
        cor: cor(b.cor, TINTA),
        alinhamento: opcao(b.alinhamento, ['esquerda', 'centro', 'direita'] as const, 'esquerda'),
        maiusculas: sim(b.maiusculas, false),
        italico: sim(b.italico, false),
        espacamento: num(b.espacamento, -0.1, 0.6, 0),
        quebrar: sim(b.quebrar, false),
        fonte: opcao(b.fonte, ['sans', 'serif', 'inter', 'jakarta'] as const, 'sans'),
        opacidade: num(b.opacidade, 0, 1, 1),
        encolher: sim(b.encolher, true),
        minimo: b.minimo === null || b.minimo === undefined ? null : num(b.minimo, 2, 40, 3),
      }
    case 'forma':
      return {
        ...base,
        tipo: 'forma',
        forma: opcao(b.forma, ['retangulo', 'elipse'] as const, 'retangulo'),
        cor: cor(b.cor, TINTA),
        cor2: b.cor2 === null || b.cor2 === undefined ? null : cor(b.cor2, TINTA),
        angulo: num(b.angulo, -360, 360, 90),
        raio: num(b.raio, 0, 30, 0),
        borda: num(b.borda, 0, 5, 0),
        corBorda: cor(b.corBorda, TINTA),
        opacidade: num(b.opacidade, 0, 1, 1),
      }
    case 'foto':
      return { ...base, tipo: 'foto', raio: num(b.raio, 0, 30, 0), borda: num(b.borda, 0, 5, 0), corBorda: cor(b.corBorda, TINTA) }
    case 'qr':
      return { ...base, tipo: 'qr', cor: cor(b.cor, '#000000') }
    case 'imagem':
      return {
        ...base,
        tipo: 'imagem',
        arquivo: typeof b.arquivo === 'string' && ARQUIVO.test(b.arquivo) ? b.arquivo : 'logo',
        ajuste: opcao(b.ajuste, ['conter', 'cobrir'] as const, 'conter'),
        raio: num(b.raio, 0, 30, 0),
        borda: num(b.borda, 0, 5, 0),
        corBorda: cor(b.corBorda, TINTA),
        opacidade: num(b.opacidade, 0, 1, 1),
      }
    case 'simbolo':
      return {
        ...base,
        tipo: 'simbolo',
        simbolo: ehSimbolo(b.simbolo) ? b.simbolo : 'cruz',
        cor: cor(b.cor, TINTA),
        traco: num(b.traco, 0.5, 4, 1.8),
        opacidade: num(b.opacidade, 0, 1, 1),
      }
    case 'faixa':
      return {
        ...base,
        tipo: 'faixa',
        texto: textoDoDesenho(b.texto, 120),
        cor: cor(b.cor, FAIXA.cor),
        cor2: cor(b.cor2, FAIXA.cor2),
        corTexto: cor(b.corTexto, FAIXA.corTexto),
        tamanho: num(b.tamanho, 3, 20, FAIXA.tamanho),
      }
    default:
      return null
  }
}

function face(bruto: unknown, padrao: Face, c: Cartao): Face {
  if (!ehObjeto(bruto) || !Array.isArray(bruto.elementos)) return structuredClone(padrao)
  const usados = new Set<string>()
  const elementos: Elemento[] = []
  for (const [i, item] of bruto.elementos.entries()) {
    if (elementos.length >= MAXIMO_ELEMENTOS) break
    if (!ehObjeto(item)) continue
    let id = typeof item.id === 'string' && ID.test(item.id) ? item.id : `item-${i + 1}`
    // repetido: ganha outro nome; o contador sempre cresce, então o laço sempre termina
    for (let n = 1; usados.has(id); n++) id = `item-${i + 1}-${n}`
    const e = elemento(item, id, c)
    if (e) {
      usados.add(id)
      elementos.push(e)
    }
  }
  const marca: MarcaDagua | null = ehObjeto(bruto.marca)
    ? {
        simbolo: ehSimbolo(bruto.marca.simbolo) ? bruto.marca.simbolo : 'comep',
        opacidade: num(bruto.marca.opacidade, 0.02, 0.5, 0.08),
        cor: cor(bruto.marca.cor, TINTA),
      }
    : null
  return {
    fundo: cor(bruto.fundo, BRANCO),
    fundo2: bruto.fundo2 === null || bruto.fundo2 === undefined ? null : cor(bruto.fundo2, BRANCO),
    anguloFundo: num(bruto.anguloFundo, -360, 360, 90),
    imagem: typeof bruto.imagem === 'string' && ARQUIVO_FUNDO.test(bruto.imagem) ? bruto.imagem : null,
    marca,
    elementos,
  }
}

function cartao(bruto: unknown): Cartao {
  if (!ehObjeto(bruto)) return { ...CARTAO_PADRAO }
  return {
    largura: num(bruto.largura, 30, 150, LARGURA_MM),
    altura: num(bruto.altura, 30, 150, ALTURA_MM),
    cantos: num(bruto.cantos, 0, 6, 0),
    sangria: num(bruto.sangria, 0, 5, 2),
    seguranca: num(bruto.seguranca, 0, 10, 3),
  }
}

/**
 * Modelo pronto para desenhar: confere tudo e põe limites. Sem modelo (ou inválido): o de partida
 * (o padrão do sistema, ou o da readequação para o modelo de readequação).
 */
export function normalizarModelo(bruto: unknown, padrao: ModeloCredencial = MODELO_PADRAO): ModeloCredencial {
  if (!ehObjeto(bruto) || bruto.versao !== 1) return structuredClone(padrao)
  const c = cartao(bruto.cartao)
  return { versao: 1, cartao: c, frente: face(bruto.frente, padrao.frente, c), verso: face(bruto.verso, padrao.verso, c) }
}

/** O desenho de um modelo do banco: o salvo, ou (vazio) o do sistema para o tipo. */
export function desenhoDoModelo(tipo: TipoModelo | undefined, desenho: unknown): ModeloCredencial {
  return normalizarModelo(desenho, tipo === 'readequacao' ? MODELO_READEQUACAO : MODELO_PADRAO)
}

/** O desenho da credencial de uma pessoa: o do modelo dela (vazio = o do sistema para o tipo do modelo). */
export function modeloDaCredencial(pacote: Pick<PacoteCredenciais, 'modelo' | 'modelos'>, c: Pick<DadosCredencial, 'modelo_id'>): ModeloCredencial {
  const m = c.modelo_id ? pacote.modelos?.[c.modelo_id] : undefined
  return m ? desenhoDoModelo(m.tipo, m.desenho) : normalizarModelo(pacote.modelo)
}

// ---------------------------------------------------------------------
// Unidades para a tela: tudo proporcional à largura do cartão ("cqi" = 1% da largura)
// ---------------------------------------------------------------------

/** mm do cartão → unidade CSS proporcional à largura do cartão */
export function cqi(mm: number, largura: number = LARGURA_MM): string {
  return `${Math.round((mm * 100_000) / largura) / 1000}cqi`
}

/** tamanho da letra (pt) → unidade CSS proporcional */
export function cqiDaLetra(pt: number, largura: number = LARGURA_MM): string {
  return cqi(pt * PT_EM_MM, largura)
}

// ---------------------------------------------------------------------
// Editor (Fase 3.4; tela inteira na Fase 5.5): itens novos, nomes para a lista e a conferência antes de salvar
// ---------------------------------------------------------------------

export type ItemNovo = 'texto' | 'dado' | 'foto' | 'qr' | 'imagem' | 'retangulo' | 'circulo' | 'linha' | 'faixa' | 'simbolo'

export const ITENS_NOVOS: readonly { tipo: ItemNovo; rotulo: string }[] = [
  { tipo: 'texto', rotulo: 'Texto' },
  { tipo: 'dado', rotulo: 'Dado do associado' },
  { tipo: 'foto', rotulo: 'Foto' },
  { tipo: 'qr', rotulo: 'QR Code' },
  { tipo: 'imagem', rotulo: 'Imagem ou logo' },
  { tipo: 'retangulo', rotulo: 'Retângulo' },
  { tipo: 'circulo', rotulo: 'Círculo' },
  { tipo: 'linha', rotulo: 'Linha' },
  { tipo: 'faixa', rotulo: 'Faixa de aviso' },
  { tipo: 'simbolo', rotulo: 'Símbolo' },
]

/** Item novo, no meio do cartão de crédito, pronto para mover (noutro tamanho de cartão, `novoNoCartao`). */
export function novoElemento(tipo: ItemNovo, id: string): Elemento {
  switch (tipo) {
    case 'texto':
      return texto(id, 30, 24, 30, 4, 'Texto novo', { tamanho: 7 })
    case 'dado':
      return texto(id, 30, 24, 30, 4, '{nome}', { tamanho: 7.5, peso: 700 })
    case 'foto':
      return { id, tipo: 'foto', x: 33, y: 14, w: 19.5, h: 26, rotacao: 0, raio: 1.2, borda: 0.35, corBorda: VERMELHO }
    case 'qr':
      return { id, tipo: 'qr', x: 31, y: 14, w: 24, h: 24, rotacao: 0, cor: '#000000' }
    case 'imagem':
      return { id, tipo: 'imagem', x: 36, y: 20, w: 14, h: 14, rotacao: 0, arquivo: 'logo', ajuste: 'conter', raio: 0, borda: 0, corBorda: TINTA, opacidade: 1 }
    case 'retangulo':
      return forma(id, 30, 20, 26, 14, VERMELHO)
    case 'circulo':
      return forma(id, 36, 20, 14, 14, VERMELHO, { forma: 'elipse' })
    case 'linha':
      return forma(id, 25, 27, 36, 0.3, CINZA_ESCURO)
    case 'faixa':
      return { ...FAIXA, id, x: 0, y: 23, w: LARGURA_MM, h: 7 }
    case 'simbolo':
      return { id, tipo: 'simbolo', x: 37, y: 21, w: 12, h: 12, rotacao: 0, simbolo: 'chama', cor: VERMELHO, traco: 1.8, opacidade: 1 }
  }
}

export type PosicaoFaixa = 'rodape' | 'topo' | 'esquerda' | 'direita'

/** Leva a faixa para um lado do cartão (no editor, "onde vai a faixa"), com a espessura dada (mm). */
export function posicionarFaixa<T extends Caixa>(e: T, posicao: PosicaoFaixa, c: Cartao, espessura = 7): T {
  switch (posicao) {
    case 'rodape':
      return { ...e, x: 0, y: Math.round((c.altura - espessura) * 100) / 100, w: c.largura, h: espessura, rotacao: 0 }
    case 'topo':
      return { ...e, x: 0, y: 0, w: c.largura, h: espessura, rotacao: 0 }
    case 'esquerda':
      return { ...e, x: 0, y: 0, w: espessura, h: c.altura, rotacao: 0 }
    case 'direita':
      return { ...e, x: Math.round((c.largura - espessura) * 100) / 100, y: 0, w: espessura, h: c.altura, rotacao: 0 }
  }
}

/** Onde a faixa está (para marcar o botão no editor); null = solta no meio. */
export function posicaoDaFaixa(e: Caixa, c: Cartao): PosicaoFaixa | null {
  const perto = (a: number, b: number) => Math.abs(a - b) < 0.3
  if (e.w >= c.largura - 0.3 && perto(e.x, 0)) {
    if (perto(e.y, 0)) return 'topo'
    if (perto(e.y + e.h, c.altura)) return 'rodape'
  }
  if (e.h >= c.altura - 0.3 && perto(e.y, 0)) {
    if (perto(e.x, 0)) return 'esquerda'
    if (perto(e.x + e.w, c.largura)) return 'direita'
  }
  return null
}

/** Nome do item na lista do editor. */
export function nomeDoElemento(e: Elemento): string {
  switch (e.tipo) {
    case 'texto': {
      // os dados aparecem pelo nome: {cnpj} → [CNPJ da igreja]
      const t = e.texto
        .replace(/\{([a-z_]+)\}/g, (inteiro, chave: string) => {
          const campo = CAMPOS.find((c) => c.chave === chave)
          return campo ? `[${campo.rotulo}]` : inteiro
        })
        .replace(/\s+/g, ' ')
        .trim()
      return t ? `“${t.length > 40 ? `${t.slice(0, 39)}…` : t}”` : 'Texto vazio'
    }
    case 'forma':
      if (e.forma === 'elipse') return 'Círculo'
      return e.h <= 0.6 || e.w <= 0.6 ? 'Linha' : 'Retângulo'
    case 'foto':
      return 'Foto do associado'
    case 'qr':
      return 'QR Code'
    case 'imagem':
      return e.arquivo === 'logo' ? 'Logo do sistema' : e.arquivo === 'denominacao' ? 'Logotipo da denominação' : 'Imagem enviada'
    case 'faixa':
      return 'Faixa de aviso'
    case 'simbolo':
      return `Símbolo: ${SIMBOLOS[e.simbolo].nome}`
  }
}

// ---------------------------------------------------------------------
// As regras do modelo (rodada 11): o que é obrigatório (não sai), o que é padrão (vem pronto, muda de lugar e de cor)
// e o que é opcional (à vontade). O verso é onde se personaliza à vontade.
// ---------------------------------------------------------------------

export type Papel = 'obrigatorio' | 'padrao' | 'opcional'

/** Os obrigatórios: cada um precisa aparecer pelo menos uma vez (na frente ou no verso). */
export const OBRIGATORIOS = [
  { chave: 'nome', nome: 'Nome' },
  { chave: 'numero', nome: 'Nº de registro' },
  { chave: 'validade', nome: 'Validade' },
  { chave: 'qr', nome: 'QR Code de conferência' },
  { chave: 'foto', nome: 'Foto 3×4' },
  { chave: 'comep', nome: 'Nome e símbolo do COMEP' },
] as const

export const PADRAO_ITENS = ['Faixa do alto', 'Título ou cargo', 'Igreja', 'Assinatura do presidente', 'Texto do verso'] as const
export const OPCIONAIS_ITENS = ['Símbolos', 'Logotipo da denominação', "Fundo e marca d'água", 'Textos livres e versículo', 'Faixa de aviso'] as const

/** Na lista de regras, o nome e o símbolo do COMEP são uma linha só; a faixa é do modelo de readequação. */
export type ChaveObrigatorio = (typeof OBRIGATORIOS)[number]['chave'] | 'simbolo' | 'faixa'

/**
 * O mínimo para o obrigatório contar como "na credencial" (PROJETO.md, 4.5: não sai). Escolha técnica, a confirmar com o
 * presidente. O banco confere os mesmos números (interno.exigir_obrigatorios): mudou aqui, mude lá.
 */
export const MINIMO = {
  /** mm, no lado menor: abaixo disso o editor já avisava que a câmera pode não ler */
  qr: 15,
  /** mm: a menor foto dos modelos aprovados (a da readequação) */
  foto: { largura: 18, altura: 24 },
  /** mm, no lado menor */
  simbolo: 5,
  /** pt: a menor letra de um obrigatório nos modelos aprovados (o nº no rodapé do verso) */
  letra: 5.2,
  /** até aqui é marca d'água, não item */
  opacidade: 0.5,
  /** a norma de acessibilidade (WCAG 2.2, 1.4.3) para letra pequena; só o editor confere a cor e o que está por cima */
  contraste: 4.5,
} as const

/** Antes de a letra do nome de uma pessoa ficar menor que 60% do tamanho, ou que a menor letra legível, vale mais abreviar. */
export const escalaConfortavel = (tamanho: number): number => Math.min(1, Math.max(0.6, MINIMO.letra / tamanho))

const NOME_DO_LADO: Record<Lado, string> = { frente: 'Frente', verso: 'Verso' }

/** De quais obrigatórios o item é (um texto pode levar mais de um dado). */
function obrigatoriosDo(e: Elemento, tipo?: TipoModelo): ChaveObrigatorio[] {
  if (e.tipo === 'qr' || e.tipo === 'foto') return [e.tipo]
  if (e.tipo === 'imagem') return e.arquivo === 'logo' ? ['simbolo'] : []
  if (e.tipo === 'faixa') return tipo === 'readequacao' && /readequa[cç][aã]o/i.test(e.texto) ? ['faixa'] : []
  if (e.tipo !== 'texto') return []
  const dados = (['nome', 'numero', 'validade'] as const).filter((chave) => e.texto.includes(`{${chave}}`))
  // o nome do COMEP é o texto só dele; a linha da assinatura ("Presidente do COMEP") não é o cabeçalho
  return !e.texto.includes('{') && /\bCOMEP\b/.test(e.texto.replaceAll('Presidente do COMEP', '')) ? ['comep'] : dados
}

/** O papel do item nas regras do modelo. */
export function papelDoItem(e: Elemento, tipo?: TipoModelo): Papel {
  if (obrigatoriosDo(e, tipo).length > 0) return 'obrigatorio'
  if (e.tipo === 'forma' && (e.id === 'faixa-topo' || e.id === 'rodape' || e.id.startsWith('assinatura'))) return 'padrao'
  if (e.tipo === 'texto' && /\{(titulo|titulo_funcao|funcao|cargo|igreja|igreja_nome|cnpj|texto_verso)\}|Presidente do COMEP/.test(e.texto)) return 'padrao'
  return 'opcional'
}

/** O espaço que o item ocupa no cartão, com o giro. */
function ocupa(e: Caixa) {
  const giro = (e.rotacao * Math.PI) / 180
  const meiaLargura = (e.w * Math.abs(Math.cos(giro)) + e.h * Math.abs(Math.sin(giro))) / 2
  const meiaAltura = (e.w * Math.abs(Math.sin(giro)) + e.h * Math.abs(Math.cos(giro))) / 2
  const [x, y] = [e.x + e.w / 2, e.y + e.h / 2]
  return { esquerda: x - meiaLargura, direita: x + meiaLargura, topo: y - meiaAltura, base: y + meiaAltura }
}

function passaDaBorda(e: Caixa, c: Cartao): boolean {
  const o = ocupa(e)
  return o.esquerda < -0.05 || o.topo < -0.05 || o.direita > c.largura + 0.05 || o.base > c.altura + 0.05
}

function avisoDaBorda(lado: Lado, e: Elemento, c: Cartao): string | null {
  return passaDaBorda(e, c)
    ? `${NOME_DO_LADO[lado]}: ${nomeDoElemento(e)} passa da borda do cartão (a parte de fora não aparece).`
    : null
}

const avisoDoQr = (lado: Lado, e: Elemento) =>
  e.tipo === 'qr' && Math.min(e.w, e.h) < MINIMO.qr
    ? `${NOME_DO_LADO[lado]}: o QR Code tem menos de ${MINIMO.qr} mm e pode não ser lido pela câmera.`
    : null

/**
 * O texto cabe na caixa com a menor letra que ele pode ter? Conta aproximada: cada letra tem meia altura de largura, e o
 * dado ocupa o de costume (um nome de 20 letras, um nº de 4, uma data de 10).
 */
function textoCabe(e: ElementoTexto | ElementoFaixa): boolean {
  const letras = e.texto.replaceAll('{nome}', 'n'.repeat(20)).replaceAll('{numero}', 'n'.repeat(4)).replace(/\{[a-z_]+\}/g, 'n'.repeat(10)).length
  // sem mínimo escolhido, a letra diminui até 45% (CartaoCredencial.tsx)
  const pt = e.tipo === 'texto' && e.encolher ? Math.min(e.tamanho, Math.max(MINIMO.letra, e.minimo ?? e.tamanho * 0.45)) : e.tamanho
  const letra = pt * PT_EM_MM
  // a faixa em pé leva o texto em pé
  const [comprimento, altura] = e.tipo === 'faixa' ? [Math.max(e.w, e.h), Math.min(e.w, e.h)] : [e.w, e.h]
  const linhas = e.tipo === 'texto' && e.quebrar ? Math.max(1, Math.floor(altura / (letra * 1.15))) : 1
  return altura >= letra && comprimento * linhas >= letras * letra * 0.5
}

/** O contraste entre duas cores (WCAG): de 1 (iguais) a 21 (preto no branco). */
function contraste(a: string, b: string): number {
  const luz = (c: string) =>
    [1, 3, 5]
      .map((i) => Number.parseInt(c.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      .reduce((soma, v, i) => soma + v * [0.2126, 0.7152, 0.0722][i], 0)
  const [x, y] = [luz(a), luz(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

/** O que tapa o que está por baixo. */
const tapa = (e: Elemento) => e.tipo === 'foto' || e.tipo === 'qr' || e.tipo === 'faixa' || ((e.tipo === 'forma' || e.tipo === 'imagem') && e.opacidade > MINIMO.opacidade)

/** As cores por trás do meio do texto; vazio = imagem (a cor não se confere). */
function coresDeTras(f: Face, e: Elemento): string[] {
  const [x, y] = [e.x + e.w / 2, e.y + e.h / 2]
  const tras = f.elementos.slice(0, f.elementos.indexOf(e)).findLast((b) => {
    const o = ocupa(b)
    return tapa(b) && o.esquerda <= x && x <= o.direita && o.topo <= y && y <= o.base
  })
  if (tras) return tras.tipo === 'forma' ? [tras.cor, tras.cor2 ?? tras.cor] : []
  return f.imagem ? [] : [f.fundo, f.fundo2 ?? f.fundo]
}

/** Só recusa a cor que some em todo o fundo (no degradê, basta uma das pontas dar para ler). */
function corSome(f: Face, e: Elemento): boolean {
  const [cor, fundos] =
    e.tipo === 'texto' ? [e.cor, coresDeTras(f, e)] : e.tipo === 'faixa' ? [e.corTexto, [e.cor2]] : e.tipo === 'qr' ? [e.cor, [BRANCO]] : ['', []]
  return fundos.length > 0 && fundos.every((fundo) => contraste(cor, fundo) < MINIMO.contraste)
}

/** Outro item cobre mais de um décimo dele. */
function coberto(f: Face, e: Elemento): boolean {
  const o = ocupa(e)
  const area = (o.direita - o.esquerda) * (o.base - o.topo)
  return f.elementos.slice(f.elementos.indexOf(e) + 1).some((c) => {
    const p = ocupa(c)
    const largura = Math.min(o.direita, p.direita) - Math.max(o.esquerda, p.esquerda)
    const altura = Math.min(o.base, p.base) - Math.max(o.topo, p.topo)
    return tapa(c) && largura > 0 && altura > 0 && largura * altura > area / 10
  })
}

/** O item que não pode ficar misturado com outro: a forma, a imagem que cobre e a marca d'água são fundo. */
const ehConteudo = (e: Elemento) => e.tipo !== 'forma' && !(e.tipo === 'imagem' && e.ajuste === 'cobrir') && !('opacidade' in e && e.opacidade <= MINIMO.opacidade)

/** O espaço que o conteúdo ocupa: no texto de uma linha, a letra, no meio da caixa (a caixa tem folga em cima e embaixo). */
function ocupaDeVerdade(e: Elemento) {
  if (e.tipo !== 'texto' || e.quebrar) return ocupa(e)
  const h = Math.min(e.h, e.tamanho * PT_EM_MM * 0.8)
  return ocupa({ ...e, y: e.y + (e.h - h) / 2, h })
}

/** Os itens que ficam um por cima do outro, por exemplo depois de trocar o tamanho do cartão (só avisa). */
function avisosDeSobreposicao(m: ModeloCredencial, lado: Lado): string[] {
  const itens = m[lado].elementos.filter(ehConteudo).map((e) => ({ e, o: ocupaDeVerdade(e) }))
  return itens.flatMap(({ e, o }, i) => {
    const juntos = itens.slice(i + 1).filter(({ o: p }) => {
      const largura = Math.min(o.direita, p.direita) - Math.max(o.esquerda, p.esquerda)
      const altura = Math.min(o.base, p.base) - Math.max(o.topo, p.topo)
      // a imagem com o outro item inteiro em cima dela é fundo
      const fundo = e.tipo === 'imagem' && p.esquerda >= o.esquerda && p.direita <= o.direita && p.topo >= o.topo && p.base <= o.base
      return !fundo && largura > 0.3 && altura > 0.3
    })
    if (juntos.length === 0) return []
    const nomes = juntos.slice(0, 2).map((j) => nomeDoElemento(j.e))
    const lista = juntos.length > 2 ? `${nomes.join(', ')} e mais ${juntos.length - 2}` : nomes.join(' e ')
    return [`${NOME_DO_LADO[lado]}: ${nomeDoElemento(e)} está no mesmo lugar de ${lista}. Afaste, para um não ficar por cima do outro.`]
  })
}

/** Por que este item, sendo obrigatório, não conta (null = conta). */
function problemaDoItem(m: ModeloCredencial, lado: Lado, e: Elemento): string | null {
  const daBorda = avisoDaBorda(lado, e, cartaoDe(m)) ?? avisoDoQr(lado, e)
  if (daBorda) return daBorda
  const item = `${NOME_DO_LADO[lado]}: ${nomeDoElemento(e)}`
  if (e.tipo === 'foto' && (e.w < MINIMO.foto.largura || e.h < MINIMO.foto.altura)) {
    return `${NOME_DO_LADO[lado]}: a foto tem menos de ${MINIMO.foto.largura} × ${MINIMO.foto.altura} mm.`
  }
  if (e.tipo === 'imagem' && Math.min(e.w, e.h) < MINIMO.simbolo) return `${item} tem menos de ${MINIMO.simbolo} mm.`
  if ('opacidade' in e && e.opacidade <= MINIMO.opacidade) return `${item} está transparente demais.`
  if (e.tipo === 'texto' || e.tipo === 'faixa') {
    if (e.tamanho < MINIMO.letra) return `${item} tem a letra menor que ${String(MINIMO.letra).replace('.', ',')} pt.`
    if (!textoCabe(e)) return `${item} não cabe na caixa dele: aumente a largura ou a altura.`
  }
  if (corSome(m[lado], e)) return `${item} tem quase a cor do fundo: não dá para ler.`
  if (coberto(m[lado], e)) return `${item} está por baixo de outro item.`
  return null
}

const FALTA: Record<ChaveObrigatorio, string> = {
  nome: 'O nome do associado não aparece.',
  numero: 'O nº de registro não aparece.',
  validade: 'A validade ("Válida até") não aparece: a credencial impressa precisa dela.',
  qr: 'Nenhum lado tem o QR Code: não dá para conferir a credencial.',
  foto: 'A foto do associado não aparece.',
  comep: 'O nome do COMEP não aparece.',
  simbolo: 'O símbolo do COMEP (o logo do sistema) não aparece.',
  faixa: 'A faixa “Em readequação” não aparece.',
}

/** Cada obrigatório precisa aparecer inteiro e legível pelo menos uma vez (na frente ou no verso): os que faltam, com o porquê. */
function conferirObrigatorios(m: ModeloCredencial, tipo?: TipoModelo): { chave: ChaveObrigatorio; aviso: string }[] {
  const chaves: ChaveObrigatorio[] = [...OBRIGATORIOS.map((o) => o.chave), 'simbolo', ...(tipo === 'readequacao' ? (['faixa'] as const) : [])]
  return chaves.flatMap((chave) => {
    const problemas = (['frente', 'verso'] as const).flatMap((lado) =>
      m[lado].elementos.filter((e) => obrigatoriosDo(e, tipo).includes(chave)).map((e) => problemaDoItem(m, lado, e)),
    )
    return problemas.includes(null) ? [] : [{ chave, aviso: problemas[0] ?? FALTA[chave] }]
  })
}

/** Os obrigatórios que faltam no modelo. */
export function obrigatoriosQueFaltam(m: ModeloCredencial, tipo?: TipoModelo): ChaveObrigatorio[] {
  return conferirObrigatorios(m, tipo).map((f) => f.chave)
}

/** O que impede salvar: cada obrigatório que falta, ou que não dá para ler. */
export function faltasDoModelo(m: ModeloCredencial, tipo?: TipoModelo): string[] {
  return [...new Set(conferirObrigatorios(m, tipo).map((f) => f.aviso))]
}

/** O item pode sair? O obrigatório só sai se houver outro que conte (na frente ou no verso). */
export function podeTirar(m: ModeloCredencial, e: Elemento, tipo?: TipoModelo): boolean {
  const sem = (f: Face): Face => ({ ...f, elementos: f.elementos.filter((x) => x !== e) })
  const faltam = obrigatoriosQueFaltam({ ...m, frente: sem(m.frente), verso: sem(m.verso) }, tipo)
  return !obrigatoriosDo(e, tipo).some((chave) => faltam.includes(chave))
}

const CHAVES = new Set<string>(CAMPOS.map((c) => c.chave))
/** Id novo, que ainda não existe na lista (dois cliques no mesmo instante não repetem). */
export function novoId(existentes: readonly { id: string }[]): string {
  const usados = new Set(existentes.map((e) => e.id))
  let id = ''
  do id = `item-${Math.random().toString(36).slice(2, 10)}`
  while (usados.has(id))
  return id
}

/** O que pode dar problema na credencial com este modelo: o obrigatório que falta (impede salvar) e o resto (só avisa). */
export function conferirModelo(m: ModeloCredencial, tipo?: TipoModelo): string[] {
  const avisos: string[] = []
  for (const lado of ['frente', 'verso'] as const) {
    for (const e of m[lado].elementos) {
      for (const aviso of [avisoDaBorda(lado, e, cartaoDe(m)), avisoDoQr(lado, e)]) if (aviso) avisos.push(aviso)
      if (e.tipo === 'texto') {
        for (const [, chave] of e.texto.matchAll(/\{([a-z_]+)\}/g)) {
          if (!CHAVES.has(chave)) avisos.push(`${NOME_DO_LADO[lado]}: o texto tem {${chave}}, que não é um dado conhecido.`)
        }
      }
    }
    avisos.push(...avisosDeSobreposicao(m, lado))
  }
  return [...new Set([...faltasDoModelo(m, tipo), ...avisos])]
}

// ---------------------------------------------------------------------
// O modelo do ministro em readequação (rodada 12, opção 1): cinza, com a faixa de aviso no rodapé.
// Categoria mais baixa: mostra a igreja sem registro e o prazo. NUNCA a frase "não representa o COMEP"
// (o estatuto deixa a diretoria escolher um ministro para representar o conselho).
// ---------------------------------------------------------------------

const CINZA_TOPO = '#52525b'
const CINZA_TOPO_2 = '#3f3f46'

/** A faixa de aviso: listras pretas e amarelas, com o texto no meio. */
const FAIXA: Omit<ElementoFaixa, 'id' | 'x' | 'y' | 'w' | 'h'> = {
  tipo: 'faixa',
  rotacao: 0,
  texto: 'Em readequação',
  cor: '#18181b',
  cor2: '#f59e0b',
  corTexto: '#18181b',
  tamanho: 5.6,
}

export const MODELO_READEQUACAO: ModeloCredencial = {
  versao: 1,
  cartao: { ...CARTAO_PADRAO },
  frente: lado(BRANCO, [
    forma('faixa-topo', 0, 0, LARGURA_MM, 11.4, CINZA_TOPO_2, { cor2: CINZA_TOPO, angulo: 115 }),
    { id: 'logo', tipo: 'imagem', x: 3.4, y: 1.6, w: 8.2, h: 8.2, rotacao: 0, arquivo: 'logo', ajuste: 'conter', raio: 1.4, borda: 0.3, corBorda: '#d4d4d8', opacidade: 1 },
    texto('sigla', 13.6, 1.6, 40, 5, 'COMEP', { tamanho: 11, peso: 800, cor: BRANCO, espacamento: 0.12 }),
    texto('conselho', 13.6, 6.4, 50, 2.8, 'Conselho de Ministros Evangélicos de Parauapebas', { tamanho: 4.6, peso: 600, cor: BRANCO }),
    { id: 'foto', tipo: 'foto', x: 3.6, y: 14.4, w: 18, h: 24, rotacao: 0, raio: 1.2, borda: 0.35, corBorda: '#a1a1aa' },
    texto('nome', 24.6, 15, 39, 4.6, '{nome}', { tamanho: 9.5, peso: 800 }),
    texto('categoria', 24.6, 20.2, 39, 3.4, 'Ministro em readequação', { tamanho: 6.6, peso: 700, cor: '#3f3f46' }),
    texto('igreja', 24.6, 24, 39, 3, '{igreja} · sem registro', { tamanho: 5.6, cor: CINZA_ESCURO }),
    texto('numero', 24.6, 27.4, 39, 3, 'Nº {numero} · prazo até {prazo}', { tamanho: 5.6, cor: CINZA_ESCURO }),
    texto('validade', 24.6, 30.8, 39, 3, 'Válida até {validade}', { tamanho: 5.6, cor: CINZA_ESCURO }),
    { id: 'qr', tipo: 'qr', x: 66, y: 15, w: 16.4, h: 16.4, rotacao: 0, cor: '#000000' },
    { ...FAIXA, id: 'faixa', x: 0, y: 46.98, w: LARGURA_MM, h: 7 },
  ]),
  verso: lado(BRANCO, [
    forma('faixa-topo', 0, 0, LARGURA_MM, 2.4, CINZA_TOPO_2, { cor2: CINZA_TOPO, angulo: 90 }),
    rotulo('rotulo-cpf', 4, 5.4, 36, 'CPF'),
    dado('cpf', 4, 7.6, 36, '{cpf}'),
    rotulo('rotulo-filiacao', 4, 12, 78, 'Filiação'),
    texto('mae', 4, 14.3, 78, 3.3, '{mae}', FILIACAO),
    texto('pai', 4, 17.6, 78, 3.3, '{pai}', FILIACAO),
    texto('texto-verso', 4, 22.4, 78, 14, '{texto_verso}', { tamanho: 5.4, cor: '#3f3f46', quebrar: true }),
    forma('assinatura-linha', 25, 41.2, 35, 0.25, CINZA_ESCURO),
    texto('assinatura', 4, 41.8, 78, 2.9, 'Presidente do COMEP', { tamanho: 5.2, cor: CINZA_ESCURO, alinhamento: 'centro' }),
    forma('rodape', 0, 48.4, LARGURA_MM, 5.58, CINZA_TOPO_2, { cor2: CINZA_TOPO, angulo: 90 }),
    texto('rodape-texto', 3, 49.1, 79.6, 4.2, 'COMEP · Parauapebas/PA · Nº {numero} · Emitida em {emissao}', {
      tamanho: 5.2,
      peso: 600,
      cor: BRANCO,
      alinhamento: 'centro',
    }),
  ]),
}

// ---------------------------------------------------------------------
// Modelos prontos (rodada 8, "Começar de um modelo pronto"): o desenho padrão com outras cores, e o "em branco"
// ---------------------------------------------------------------------

type Paleta = { escuro: string; claro: string; destaque: string; suave: string; marca?: boolean }

function recolorir(base: ModeloCredencial, p: Paleta): ModeloCredencial {
  const m = structuredClone(base)
  const pintar = (e: Elemento): Elemento => {
    if (e.id === 'faixa-topo' && e.tipo === 'forma') return { ...e, cor: p.escuro, cor2: p.claro }
    if (e.id === 'rodape' && e.tipo === 'forma' && e.cor2 !== null) return { ...e, cor: p.escuro, cor2: p.destaque }
    if (e.id === 'logo' && e.tipo === 'imagem') return { ...e, corBorda: p.suave }
    if (e.id === 'divisoria' && e.tipo === 'forma') return { ...e, cor: p.suave }
    if (e.id === 'foto' && e.tipo === 'foto') return { ...e, corBorda: p.destaque }
    if (e.id === 'titulo' && e.tipo === 'texto') return { ...e, cor: p.destaque }
    return e
  }
  m.frente.elementos = m.frente.elementos.map(pintar)
  m.verso.elementos = m.verso.elementos.map(pintar)
  if (p.marca) m.frente.marca = { simbolo: 'comep', opacidade: 0.06, cor: p.escuro }
  return m
}

/** Em branco: só o que não pode faltar (o nome e o símbolo do COMEP, a foto, o nome, o nº, a validade e o QR Code). */
export const MODELO_EM_BRANCO: ModeloCredencial = {
  versao: 1,
  cartao: { ...CARTAO_PADRAO },
  frente: lado(BRANCO, [
    { id: 'logo', tipo: 'imagem', x: 4, y: 3.6, w: 7, h: 7, rotacao: 0, arquivo: 'logo', ajuste: 'conter', raio: 0, borda: 0, corBorda: TINTA, opacidade: 1 },
    texto('sigla', 12.6, 4.4, 40, 5, 'COMEP', { tamanho: 10, peso: 800, espacamento: 0.1 }),
    { id: 'foto', tipo: 'foto', x: 4, y: 15, w: 19.5, h: 26, rotacao: 0, raio: 1, borda: 0.3, corBorda: '#a1a1aa' },
    texto('nome', 27, 17, 55, 4.6, '{nome}', { tamanho: 10, peso: 800 }),
    texto('numero', 27, 23, 55, 3.4, 'Nº {numero}', { tamanho: 7 }),
    texto('validade', 27, 27, 55, 3.4, 'Válida até {validade}', { tamanho: 7 }),
  ]),
  verso: lado(BRANCO, [{ id: 'qr', tipo: 'qr', x: 30.3, y: 14.5, w: 25, h: 25, rotacao: 0, cor: '#000000' }]),
}

export const PRONTOS: readonly { chave: string; nome: string; modelo: ModeloCredencial }[] = [
  { chave: 'vermelho', nome: 'Clássico vermelho', modelo: MODELO_PADRAO },
  { chave: 'grafite', nome: 'Grafite e dourado', modelo: recolorir(MODELO_PADRAO, { escuro: '#18181b', claro: '#3f3f46', destaque: '#b45309', suave: '#fbbf24' }) },
  { chave: 'azul', nome: 'Azul institucional', modelo: recolorir(MODELO_PADRAO, { escuro: '#1e3a8a', claro: '#2563eb', destaque: '#1d4ed8', suave: '#bfdbfe' }) },
  {
    chave: 'vinho',
    nome: 'Vinho com selo',
    modelo: recolorir(MODELO_PADRAO, { escuro: '#4c0519', claro: '#9f1239', destaque: '#881337', suave: '#fecdd3', marca: true }),
  },
  { chave: 'branco', nome: 'Em branco', modelo: MODELO_EM_BRANCO },
]

// ---------------------------------------------------------------------
// Trocar o tamanho do cartão (no editor)
// ---------------------------------------------------------------------

/** O lugar de um item no crachá em pé: a posição, o tamanho e, se for outro, o lado do texto. */
type Lugar = Partial<Pick<ElementoTexto, 'x' | 'y' | 'w' | 'h' | 'alinhamento'>>

const em = (x: number, y: number, w: number, h: number, alinhamento?: Alinhamento): Lugar => ({ x, y, w, h, ...(alinhamento && { alinhamento }) })

// O crachá em pé: 53,98 × 85,6 mm, com 3 mm de área segura
const CRACHA = TAMANHOS[1]
const MEIO = CRACHA.largura / 2
const UTIL = 48
const COL_1 = 3
const COL_2 = 27.8
const LARG_COL = 23.2
const RODAPE = CRACHA.altura - 5.58
const FILETE_TOPO = em(0, 0, CRACHA.largura, 2.4)
const RODAPE_EM_PE = { rodape: em(0, RODAPE, CRACHA.largura, 5.58), 'rodape-texto': em(3, RODAPE + 0.7, UTIL, 4.2) }
const ASSINATURA_EM_PE = { 'assinatura-linha': em(MEIO - 17.5, 73.6, 35, 0.25), assinatura: em(3, 74.2, UTIL, 2.9) }

/**
 * O lugar de cada item dos desenhos do sistema no crachá em pé (#243): deitado, os dados ficam ao lado da foto; em pé, por
 * baixo dela. A foto, o logo e o QR Code têm o mesmo tamanho nos dois. Os prontos coloridos são o padrão com outras cores.
 */
const EM_PE: readonly { deitado: ModeloCredencial; frente: Record<string, Lugar>; verso: Record<string, Lugar> }[] = [
  {
    deitado: MODELO_PADRAO,
    frente: {
      'faixa-topo': em(0, 0, CRACHA.largura, 17.2),
      logo: em(3, 2.2, 9, 9),
      sigla: em(14, 2.2, 37, 6.4),
      tipo: em(14, 8.6, 37, 2.8, 'esquerda'),
      divisoria: em(3, 12.6, UTIL, 0.25),
      conselho: em(3, 13.4, UTIL, 2.7),
      foto: em(MEIO - 9.75, 19.6, 19.5, 26),
      nome: em(3, 47, UTIL, 4.6, 'centro'),
      titulo: em(3, 51.6, UTIL, 3.4, 'centro'),
      'rotulo-cpf': em(COL_1, 57, LARG_COL, 2.3),
      cpf: em(COL_1, 59.2, LARG_COL, 3.4),
      'rotulo-numero': em(COL_2, 57, LARG_COL, 2.3),
      numero: em(COL_2, 59.2, LARG_COL, 3.4),
      'rotulo-desde': em(COL_1, 64, LARG_COL, 2.3),
      desde: em(COL_1, 66.2, LARG_COL, 3.4),
      'rotulo-validade': em(COL_2, 64, LARG_COL, 2.3),
      validade: em(COL_2, 66.2, LARG_COL, 3.4),
      'rotulo-igreja': em(COL_1, 71, LARG_COL, 2.3),
      igreja: em(COL_1, 73.2, LARG_COL, 3.4),
      'rotulo-cnpj': em(COL_2, 71, LARG_COL, 2.3),
      cnpj: em(COL_2, 73.2, LARG_COL, 3.4),
      'rodape-linha': em(0, RODAPE, CRACHA.largura, 0.25),
      ...RODAPE_EM_PE,
    },
    verso: {
      'faixa-topo': FILETE_TOPO,
      qr: em(MEIO - 12.5, 5.6, 25, 25),
      'qr-legenda': em(MEIO - 18, 31.4, 36, 5),
      'rotulo-filiacao': em(3, 38.6, UTIL, 2.3),
      mae: em(3, 40.9, UTIL, 3.3),
      pai: em(3, 44.2, UTIL, 3.3),
      'texto-verso': em(3, 49.4, UTIL, 18.8),
      ...ASSINATURA_EM_PE,
      ...RODAPE_EM_PE,
    },
  },
  {
    deitado: MODELO_READEQUACAO,
    frente: {
      'faixa-topo': em(0, 0, CRACHA.largura, 11.4),
      logo: em(3, 1.6, 8.2, 8.2),
      sigla: em(13, 1.6, 38, 5),
      conselho: em(13, 6.4, 38, 2.8),
      foto: em(MEIO - 9, 14, 18, 24),
      nome: em(3, 39.6, UTIL, 4.6, 'centro'),
      categoria: em(3, 44.4, UTIL, 3.4, 'centro'),
      igreja: em(3, 48.4, UTIL, 3, 'centro'),
      numero: em(3, 51.6, UTIL, 3, 'centro'),
      validade: em(3, 54.8, UTIL, 3, 'centro'),
      qr: em(MEIO - 8.2, 60, 16.4, 16.4),
      faixa: em(0, CRACHA.altura - 7, CRACHA.largura, 7),
    },
    verso: {
      'faixa-topo': FILETE_TOPO,
      'rotulo-cpf': em(3, 7, 36, 2.3),
      cpf: em(3, 9.2, 36, 3.4),
      'rotulo-filiacao': em(3, 16, UTIL, 2.3),
      mae: em(3, 18.3, UTIL, 3.3),
      pai: em(3, 21.6, UTIL, 3.3),
      'texto-verso': em(3, 29.4, UTIL, 22.8),
      ...ASSINATURA_EM_PE,
      ...RODAPE_EM_PE,
    },
  },
  {
    deitado: MODELO_EM_BRANCO,
    frente: {
      logo: em(4, 3.6, 7, 7),
      sigla: em(12.6, 4.4, 38, 5),
      foto: em(MEIO - 9.75, 16, 19.5, 26),
      nome: em(3, 46, UTIL, 4.6, 'centro'),
      numero: em(3, 52, UTIL, 3.4, 'centro'),
      validade: em(3, 56, UTIL, 3.4, 'centro'),
    },
    verso: { qr: em(MEIO - 12.5, 30.3, 25, 25) },
  },
]

/** O que o arredondamento muda (mm): menos que isto, o item está no lugar. */
const FOLGA = 0.1

/** O item está neste lugar? */
function noLugar(e: Elemento, l: Lugar): boolean {
  const item = e as Lugar
  return (Object.keys(l) as (keyof Lugar)[]).every((k) => (k === 'alinhamento' ? item[k] === l[k] : Math.abs(item[k]! - l[k]!) < FOLGA))
}

/** De onde o item sai e para onde vai. */
type Mudanca = { de: Lugar; para: Lugar }

/** O desenho do sistema com mais itens no lugar de saída: diz a mudança de cada item que é dele. */
function mudancaDeLugar(faces: Record<Lado, Elemento[]>, paraEmPe: boolean): (lado: Lado, e: Elemento) => Mudanca | null {
  const mudancas = EM_PE.map((d) => (lado: Lado, e: Elemento): Mudanca | null => {
    const emPe = d[lado][e.id]
    const original = d.deitado[lado].elementos.find((o) => o.id === e.id && o.tipo === e.tipo)
    if (!emPe || !original) return null
    const deitado = Object.fromEntries(Object.keys(emPe).map((k) => [k, (original as Record<string, unknown>)[k]])) as Lugar
    return paraEmPe ? { de: deitado, para: emPe } : { de: emPe, para: deitado }
  })
  const contar = (serve: (lado: Lado, e: Elemento) => boolean) => (['frente', 'verso'] as const).flatMap((l) => faces[l].filter((e) => serve(l, e))).length
  const quantos = mudancas.map((mudanca) => contar((l, e) => noLugar(e, mudanca(l, e)?.de ?? { x: Number.NaN })))
  const melhor = mudancas[quantos.indexOf(Math.max(...quantos))]
  // o crachá com a maioria dos itens noutro lugar não segue o arranjo do sistema: volta na proporção
  return !paraEmPe && Math.max(...quantos) * 2 < contar((l, e) => melhor(l, e) !== null) ? () => null : melhor
}

/** A foto, o QR Code, o símbolo, o círculo e a imagem inteira esticam se a largura e a altura mudam cada uma por si. */
const esticaria = (e: Elemento) =>
  e.tipo === 'foto' || e.tipo === 'qr' || e.tipo === 'simbolo' || (e.tipo === 'imagem' && e.ajuste === 'conter') || (e.tipo === 'forma' && e.forma === 'elipse')

const mesmoTamanho = (a: { largura: number; altura: number }, b: { largura: number; altura: number }) =>
  Math.abs(a.largura - b.largura) < 0.05 && Math.abs(a.altura - b.altura) < 0.05

/** Traz o item para dentro do cartão; maior que o cartão, diminui (sem esticar o que não pode). */
function dentroDoCartao(e: Elemento, c: Cartao): Elemento {
  const [ew, eh] = [Math.min(1, c.largura / e.w), Math.min(1, c.altura / e.h)]
  const menor = esticaria(e) ? { ...e, w: e.w * Math.min(ew, eh), h: e.h * Math.min(ew, eh) } : { ...e, w: e.w * ew, h: e.h * eh }
  const o = ocupa(menor)
  const mover = (inicio: number, fim: number, limite: number) => (inicio < 0 ? -inicio : Math.min(0, limite - fim))
  return limitarCaixa({ ...menor, x: menor.x + mover(o.esquerda, o.direita, c.largura), y: menor.y + mover(o.topo, o.base, c.altura) }, c)
}

/**
 * O item no lugar novo, com o que a pessoa tinha mudado em cima: o deslocamento, o lado do texto e o tamanho, que muda na mesma
 * razão e não fica menor do que ela deixou.
 */
function levar(e: Elemento, { de, para }: Mudanca, folga: number): Elemento {
  const [item, antes, depois] = [e, de, para] as Required<Lugar>[]
  const mudou = (k: 'x' | 'y' | 'w' | 'h') => Math.abs(item[k] - antes[k]) >= folga
  const posicao = (k: 'x' | 'y') => depois[k] + (mudou(k) ? item[k] - antes[k] : 0)
  const tamanho = (k: 'w' | 'h') => (mudou(k) ? Math.max((depois[k] * item[k]) / antes[k], Math.min(item[k], depois[k])) : depois[k])
  return {
    ...e,
    x: posicao('x'),
    y: posicao('y'),
    w: tamanho('w'),
    h: tamanho('h'),
    ...('alinhamento' in para && { alinhamento: item.alinhamento === antes.alinhamento ? depois.alinhamento : item.alinhamento }),
  } as Elemento
}

/** O item do mesmo tamanho noutro cartão, com o meio dele na mesma proporção. */
function semEsticar(e: Elemento, de: Cartao, ate: Cartao): Elemento {
  const centro = (inicio: number, tamanho: number, antes: number, depois: number) => ((inicio + tamanho / 2) * depois) / antes - tamanho / 2
  return dentroDoCartao({ ...e, x: centro(e.x, e.w, de.largura, ate.largura), y: centro(e.y, e.h, de.altura, ate.altura) }, ate)
}

/** O item novo (feito para o cartão de crédito) dentro do cartão que está no editor. */
export const novoNoCartao = (e: Elemento, c: Cartao): Elemento => semEsticar(e, CARTAO_PADRAO, c)

/** A última troca de tamanho no editor: o desenho de antes e o que saiu dela. */
export type Troca = { de: ModeloCredencial; para: ModeloCredencial }

/**
 * Novo tamanho: os itens acompanham na mesma proporção (a faixa continua no lado dela). Do cartão deitado para o crachá em
 * pé, e de volta, os itens do sistema vão para o lugar do outro desenho, com o ajuste que a pessoa fez em cima, e os outros que
 * esticariam ficam do mesmo tamanho (#243). Com a última troca, a volta ao tamanho de antes devolve cada item como estava, mais
 * o que mudou no meio. O que ficar por cima de outro item aparece em `conferirModelo`.
 */
export function trocarTamanho(m: ModeloCredencial, novo: Cartao, troca?: Troca): ModeloCredencial {
  const antes = cartaoDe(m)
  // 54 digitado é o 53,98 do cartão de crédito: nada sai do lugar
  if (mesmoTamanho(antes, novo)) return { ...m, cartao: novo }
  const paraEmPe = mesmoTamanho(novo, CRACHA) && antes.largura >= antes.altura
  const viraDeLado = paraEmPe || (mesmoTamanho(antes, CRACHA) && novo.largura >= novo.altura)
  const proporcao = (e: Elemento, de: Cartao, ate: Cartao): Elemento => {
    const fx = ate.largura / de.largura
    const fy = ate.altura / de.altura
    return limitarCaixa(
      { ...e, x: arredondar(e.x * fx, 0.1), y: arredondar(e.y * fy, 0.1), w: arredondar(e.w * fx, 0.1), h: arredondar(e.h * fy, 0.1) },
      ate,
    )
  }
  // o lugar de cada item é o do cartão padrão: o de outro tamanho deitado passa por ele
  const noPadrao = (e: Elemento) => (paraEmPe && !mesmoTamanho(antes, CARTAO_PADRAO) ? proporcao(e, antes, CARTAO_PADRAO) : e)
  const doSistema = viraDeLado
    ? mudancaDeLugar({ frente: m.frente.elementos.map(noPadrao), verso: m.verso.elementos.map(noPadrao) }, paraEmPe)
    : () => null
  const volta = troca && mesmoTamanho(cartaoDe(troca.para), antes) && mesmoTamanho(cartaoDe(troca.de), novo) ? troca : null
  const daTroca = (lado: Lado, e: Elemento): { de: Elemento; para: Elemento } | null => {
    const [de, para] = [volta?.para, volta?.de].map((d) => d?.[lado].elementos.find((x) => x.id === e.id && x.tipo === e.tipo))
    return de && para ? { de, para } : null
  }
  const ajustar = (lado: Lado): Face => ({
    ...m[lado],
    elementos: m[lado].elementos.map((e) => {
      const posicao = e.tipo === 'faixa' ? posicaoDaFaixa(e, antes) : null
      if (posicao) return posicionarFaixa(e, posicao, novo, posicao === 'rodape' || posicao === 'topo' ? e.h : e.w)
      // o que já passava da borda continua passando: foi a pessoa que pôs
      const guardada = daTroca(lado, e)
      const passava = passaDaBorda(e, antes) || (guardada !== null && passaDaBorda(guardada.para, novo))
      const caber = (levado: Elemento, c: Cartao) => (passava ? limitarCaixa(levado, c) : dentroDoCartao(levado, c))
      if (guardada) return caber(levar(e, guardada, 0.005), novo)
      const mudanca = doSistema(lado, noPadrao(e))
      if (mudanca) {
        const ate = paraEmPe ? novo : CARTAO_PADRAO
        const levado = caber(levar(noPadrao(e), mudanca, FOLGA), ate)
        return paraEmPe || mesmoTamanho(novo, CARTAO_PADRAO) ? levado : proporcao(levado, CARTAO_PADRAO, novo)
      }
      return viraDeLado && esticaria(e) ? semEsticar(e, antes, novo) : proporcao(e, antes, novo)
    }),
  })
  return { ...m, cartao: novo, frente: ajustar('frente'), verso: ajustar('verso') }
}

/** Um desenho pronto aberto no cartão que está no editor: no crachá em pé, já com os itens no lugar (#243). */
export const prontoNoCartao = (pronto: ModeloCredencial, c: Cartao): ModeloCredencial => (mesmoTamanho(c, CRACHA) ? trocarTamanho(pronto, c) : { ...pronto, cartao: c })
