import { expect, test, type Locator, type Page, type Request } from '@playwright/test'

// Usuários FICTÍCIOS que existem só no banco de teste (comep-teste).
export const USUARIOS = {
  presidencia: { email: 'e2e.presidencia@example.com', senhaVar: 'E2E_SENHA_PRESIDENCIA' },
  ministro: { email: 'e2e.ministro@example.com', senhaVar: 'E2E_SENHA_MINISTRO' },
  semPerfil: { email: 'e2e.semperfil@example.com', senhaVar: 'E2E_SENHA_SEM_PERFIL' },
  tesouraria: { email: 'e2e.tesouraria@example.com', senhaVar: 'E2E_SENHA_TESOURARIA' },
  conselho: { email: 'e2e.conselho@example.com', senhaVar: 'E2E_SENHA_CONSELHO' },
  // quem preside uma igreja fictícia (regular, em dia): a conta foi criada pelos caminhos do sistema em 22/11/2026
  presidenteIgreja: { email: 'e2e.presidente.igreja@example.com', senhaVar: 'E2E_SENHA_PRESIDENTE_IGREJA' },
} as const

export type Usuario = (typeof USUARIOS)[keyof typeof USUARIOS]

export function senhaDe(usuario: Usuario): string {
  const senha = process.env[usuario.senhaVar]
  if (!senha) throw new Error(`Falta a variável ${usuario.senhaVar} (arquivo .env.e2e.local ou Secret do GitHub).`)
  return senha
}

export async function preencherLogin(page: Page, email: string, senha: string) {
  await page.goto('entrar')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(senha)
  await page.getByRole('button', { name: 'Entrar' }).click()
}

export async function entrar(page: Page, usuario: Usuario) {
  await preencherLogin(page, usuario.email, senhaDe(usuario))
  await expect(page).toHaveURL(/\/painel$/)
  await aceitarTermoSeAparecer(page)
}

/**
 * O termo de uso de dados (parte 13): logo depois de entrar, quem é do COMEP e ainda não aceitou a versão que vale vê o
 * termo na tela inteira. Os usuários fictícios aceitam (fica guardado no banco de teste; a cada versão nova, de novo).
 */
export async function aceitarTermoSeAparecer(page: Page): Promise<void> {
  const termo = page.getByRole('heading', { name: /o termo de uso dos seus dados$/i, level: 1 })
  const sistema = page.locator('.estrutura')
  await expect(termo.or(sistema).first()).toBeVisible()
  if (await termo.isVisible()) {
    await page.getByRole('checkbox', { name: /^Li e aceito o termo de uso de dados/ }).check()
    await page.getByRole('button', { name: 'Aceitar e continuar' }).click()
    await expect(sistema).toBeVisible()
  }
}

/**
 * O menu CURTO (telas novas, Fase 5.5): Início, a tela aberta e Meu perfil (e o "Sair").
 * No celular ele fica atrás do botão "Menu", na barra de cima; no computador é a coluna vermelha da esquerda.
 */
export async function abrirMenu(page: Page): Promise<Locator> {
  const botao = page.getByRole('button', { name: 'Menu', exact: true })
  if (await botao.isVisible()) await botao.click()
  const menu = page.getByRole('navigation', { name: 'Menu principal' })
  await expect(menu).toBeVisible()
  return menu
}

/** Os módulos ficam na página inicial; /modulos mostra todos (no celular, é a aba "Módulos"). */
export async function abrirModulos(page: Page): Promise<Locator> {
  await page.goto('modulos')
  const modulos = page.getByRole('region', { name: 'Módulos' })
  await expect(modulos).toBeVisible()
  return modulos
}

/** O "Sair" fica no menu (no computador, embaixo da coluna vermelha; no celular, no fim do Menu). */
export async function sair(page: Page): Promise<void> {
  const menu = await abrirMenu(page)
  await menu.getByRole('button', { name: 'Sair' }).click()
}

/** A saudação do Início: "Bom dia, Fulano" (ou boa tarde, boa noite). */
export function saudacao(nome: string): RegExp {
  return new RegExp(`^(Bom dia|Boa tarde|Boa noite), ${nome}$`)
}

/** Sufixo único por execução e por tamanho de tela (computador/celular), para não misturar dados. */
export function sufixoUnico(projeto: string): string {
  return `${Date.now().toString(36)}-${projeto}`
}

/** CNPJ numérico válido e aleatório (fictício), para não repetir entre execuções. */
export function cnpjAleatorio(): string {
  const base = Array.from({ length: 8 }, () => Math.floor(Math.random() * 10)).concat([0, 0, 0, 1])
  const digito = (numeros: number[]) => {
    const pesos = numeros.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    const soma = numeros.reduce((total, n, i) => total + n * pesos[i], 0)
    return soma % 11 < 2 ? 0 : 11 - (soma % 11)
  }
  const d1 = digito(base)
  const d2 = digito([...base, d1])
  return [...base, d1, d2].join('')
}

/** CPF numérico válido e aleatório (fictício), para não repetir entre execuções. */
export function cpfAleatorio(): string {
  for (;;) {
    const base = Array.from({ length: 9 }, () => Math.floor(Math.random() * 10))
    if (base.every((n) => n === base[0])) continue
    const digito = (numeros: number[]) =>
      ((numeros.reduce((total, n, i) => total + n * (numeros.length + 1 - i), 0) * 10) % 11) % 10
    const d1 = digito(base)
    return [...base, d1, digito([...base, d1])].join('')
  }
}

/**
 * Celular fictício e aleatório, (94) 90xxx-xxxx (o "90" não é de celular de verdade), para não repetir entre execuções:
 * com um telefone fixo, os cadastros das rodadas antigas faziam o aviso "Já existe no cadastro" aparecer.
 */
export function telefoneAleatorio(): string {
  const numeros = String(Math.floor(Math.random() * 1e7)).padStart(7, '0')
  return `(94) 90${numeros.slice(0, 3)}-${numeros.slice(3)}`
}

// ---------- Sessões reaproveitadas (ver autenticacao.setup.ts) ----------

export type NomeUsuario = keyof typeof USUARIOS

/** Arquivo com a sessão guardada de cada usuário fictício. */
export function arquivoDaSessao(nome: NomeUsuario): string {
  return `playwright/.auth/${nome}.json`
}

type ItemArmazenado = { name: string; value: string }

/** Guarda a sessão de quem está logado nesta aba (ex.: um candidato recém-criado). */
export async function guardarSessao(page: Page): Promise<ItemArmazenado[]> {
  return page.evaluate(() => Object.entries(localStorage).map(([name, value]) => ({ name, value })))
}

/**
 * Troca quem está logado nesta aba, sem fazer login de novo:
 * um usuário fictício (sessão guardada), uma sessão guardada por guardarSessao, ou ninguém (null).
 */
export async function trocarPara(page: Page, quem: NomeUsuario | ItemArmazenado[] | null): Promise<void> {
  let itens: ItemArmazenado[] = []
  if (typeof quem === 'string') {
    const { readFileSync } = await import('node:fs')
    const estado = JSON.parse(readFileSync(arquivoDaSessao(quem), 'utf8')) as {
      origins: { origin: string; localStorage: ItemArmazenado[] }[]
    }
    itens = estado.origins.flatMap((o) => o.localStorage)
  } else if (quem) {
    itens = quem
  }
  vigiarPedidos(page)
  if (!page.url().startsWith('http')) await page.goto('./')
  await page.evaluate((lista) => {
    localStorage.clear()
    for (const item of lista) localStorage.setItem(item.name, item.value)
  }, itens)
}

// ---------- Diagnóstico: o que a tela mostrava quando o passo não veio ----------
// No GitHub não há foto nem rastro (o repositório é público, ver o playwright.config.ts). Quando um passo não vem, o
// erro diz o que a tela mostrava e quais pedidos ao Supabase falharam, voltaram com erro, demoraram ou ainda esperavam
// resposta. Do pedido, só o método e o caminho: nada de cabeçalho nem do corpo enviado (lá vão a chave e a senha).

type Vigia = { pendentes: Map<Request, number>; problemas: string[] }
const vigias = new WeakMap<Page, Vigia>()

/** A partir de quanto tempo um pedido ao Supabase que deu certo entra no diagnóstico. */
const DEMORA_QUE_CONTA_MS = 3_000

const doSupabase = (pedido: Request) => /\/(rest|auth|storage|functions)\/v1\//.test(pedido.url())

function caminhoDoPedido(pedido: Request): string {
  const url = new URL(pedido.url())
  // A consulta só no banco (diz a tabela e o filtro); no login e nos arquivos ela pode levar um código de acesso
  const doBanco = url.pathname.includes('/rest/v1/')
  let caminho = `${url.pathname}${doBanco ? url.search : ''}`
  try {
    caminho = decodeURIComponent(caminho)
  } catch {
    // fica como veio
  }
  caminho = caminho.replace(/^.*?\/(rest|auth|storage|functions)\/v1\//, '/$1/')
  return caminho.length > 140 ? `${caminho.slice(0, 140)}…` : caminho
}

const segundos = (ms: number) => `${(ms / 1000).toFixed(1).replace('.', ',')} s`

/** Passa a anotar, nesta aba, os pedidos ao Supabase que falham, voltam com erro ou demoram (para o descreverTela). */
export function vigiarPedidos(page: Page): void {
  if (vigias.has(page)) return
  const vigia: Vigia = { pendentes: new Map(), problemas: [] }
  vigias.set(page, vigia)
  const anotar = (pedido: Request, situacao: string) => {
    const inicio = vigia.pendentes.get(pedido)
    vigia.pendentes.delete(pedido)
    const ms = inicio === undefined ? 0 : Date.now() - inicio
    if (situacao === 'ok' && ms < DEMORA_QUE_CONTA_MS) return
    const hora = new Date().toISOString().slice(11, 19)
    vigia.problemas.push(`${hora} UTC ${pedido.method()} ${caminhoDoPedido(pedido)} → ${situacao}, em ${segundos(ms)}`)
    if (vigia.problemas.length > 12) vigia.problemas.shift()
  }
  page.on('request', (pedido) => {
    if (doSupabase(pedido)) vigia.pendentes.set(pedido, Date.now())
  })
  page.on('requestfailed', (pedido) => {
    if (!doSupabase(pedido)) return
    const motivo = pedido.failure()?.errorText ?? 'sem motivo'
    // o ERR_ABORTED é o pedido da página que ficou para trás ao navegar (não diz nada do banco)
    if (motivo === 'net::ERR_ABORTED') return void vigia.pendentes.delete(pedido)
    anotar(pedido, `falhou (${motivo})`)
  })
  page.on('requestfinished', (pedido) => {
    if (!doSupabase(pedido)) return
    void (async () => {
      const resposta = await pedido.response()
      const codigo = resposta?.status() ?? 0
      if (codigo > 0 && codigo < 400) return anotar(pedido, 'ok')
      // O erro do banco (PostgREST): só o código e a mensagem (o "details" pode trazer os valores gravados)
      let erroDoBanco = ''
      if (resposta && /\/rest\/v1\//.test(pedido.url())) {
        const corpo = (await resposta.json().catch(() => null)) as { code?: string; message?: string } | null
        if (corpo?.code || corpo?.message) erroDoBanco = ` ${corpo.code ?? ''} "${(corpo.message ?? '').slice(0, 120)}"`
      }
      anotar(pedido, `HTTP ${codigo}${erroDoBanco}`)
    })().catch(() => anotar(pedido, 'sem resposta legível'))
  })
}

/** O que a tela mostra agora, em poucas linhas, e os pedidos ao Supabase anotados pelo vigiarPedidos. */
export async function descreverTela(page: Page): Promise<string> {
  const linhas = [`Endereço: ${page.url()}`]
  try {
    const textos = async (alvo: Locator) =>
      (await alvo.allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 5).join(' | ')
    linhas.push(`Título (h1): ${(await textos(page.getByRole('heading', { level: 1 }))) || '(nenhum)'}`)
    linhas.push(`Erro na tela (alert): ${(await textos(page.getByRole('alert'))) || '(nenhum)'}`)
    linhas.push(`Mensagem na tela (status, inclui o "Carregando…"): ${(await textos(page.getByRole('status'))) || '(nenhuma)'}`)
    const principal = page.locator('main').first()
    if ((await principal.count()) > 0) {
      const resumo = await principal.ariaSnapshot({ timeout: 2_000 })
      linhas.push(`A parte principal (resumo):\n${resumo.length > 900 ? `${resumo.slice(0, 900)}…` : resumo}`)
    }
  } catch (erro) {
    linhas.push(`(não deu para ler a tela: ${erro instanceof Error ? erro.message.split('\n')[0] : String(erro)})`)
  }
  const vigia = vigias.get(page)
  if (vigia) {
    const agora = Date.now()
    const esperando = [...vigia.pendentes]
      .filter(([, inicio]) => agora - inicio >= 1_000)
      .map(([pedido, inicio]) => `${pedido.method()} ${caminhoDoPedido(pedido)}, há ${segundos(agora - inicio)}`)
    linhas.push(`Pedidos ao Supabase ainda sem resposta:${esperando.length ? `\n  ${esperando.join('\n  ')}` : ' nenhum'}`)
    linhas.push(
      `Pedidos ao Supabase com erro ou demora (os últimos):${vigia.problemas.length ? `\n  ${vigia.problemas.join('\n  ')}` : ' nenhum'}`,
    )
  }
  return esconderSenhas(linhas.join('\n'))
}

/**
 * O resumo da tela mostra o que foi digitado, inclusive num campo de senha. As senhas das contas de teste (os Secrets
 * E2E_SENHA_*) saem como "***" também fora do GitHub (que só as esconde no próprio log). O resumo da tela escreve
 * as aspas e a barra invertida com escape (\" e \\): a senha é procurada também nessa forma.
 */
function esconderSenhas(texto: string): string {
  let limpo = texto
  for (const [nome, valor] of Object.entries(process.env)) {
    if (!nome.startsWith('E2E_SENHA') || !valor || valor.length < 4) continue
    const comEscape = JSON.stringify(valor).slice(1, -1)
    for (const forma of new Set([comEscape, valor])) limpo = limpo.split(forma).join('***')
  }
  return limpo
}

/** Espera o alvo aparecer; se não vier, o erro diz o que a tela mostrava (ver descreverTela). O erro do expect vai como "cause". */
export async function esperarNaTela(page: Page, alvo: Locator, oQueEsperava: string): Promise<void> {
  try {
    await expect(alvo).toBeVisible()
  } catch (erro) {
    throw new Error(`Não apareceu na tela: ${oQueEsperava}.\n${await descreverTela(page)}`, { cause: erro })
  }
}

// ---------- Associados de teste criados pela própria bateria ----------

/** Mensagem de sucesso (role=status) com o texto pedido. */
export function mensagemNaTela(page: Page, texto: string | RegExp): Locator {
  return page.getByRole('status').filter({ hasText: texto })
}

// ---------- O menu do módulo (aprovado em 18/11/2026: "o módulo toma a coluna") ----------

/**
 * Abre uma função do módulo aberto: no computador, na coluna vermelha da esquerda; no celular, pelo botão
 * "Funções do módulo" logo abaixo da barra vermelha. `nome` é o nome da função; numa subfunção, passe também
 * a função dela (no computador, a subfunção só aparece embaixo da função aberta).
 */
export async function abrirFuncao(page: Page, nome: string, funcao?: string): Promise<void> {
  const menu = await funcoesDoModulo(page)
  if (funcao && !noCelular(page)) await menu.getByRole('link', { name: nomeDaFuncao(funcao) }).click()
  await menu.getByRole('link', { name: nomeDaFuncao(nome) }).click()
}

/** O nome exato da função, ou seguido da contagem (", 3 pendentes"). */
export function nomeDaFuncao(nome: string): RegExp {
  return new RegExp('^' + nome.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&') + '\\s*(,|$)')
}

/** Celular = a mesma divisa da moldura (900px). */
export function noCelular(page: Page): boolean {
  return (page.viewportSize()?.width ?? 1280) < 900
}

/**
 * A lista das funções do módulo aberto: no computador, a coluna vermelha ("Menu principal"); no celular, a lista
 * que abre no botão "Funções do módulo".
 */
export async function funcoesDoModulo(page: Page): Promise<Locator> {
  if (!noCelular(page)) return page.getByRole('navigation', { name: 'Menu principal' })
  const botao = page.getByRole('button', { name: /^Funções do módulo/ })
  await expect(botao).toBeVisible()
  if ((await botao.getAttribute('aria-expanded')) !== 'true') await botao.click()
  return page.getByRole('navigation', { name: 'Funções do módulo' })
}

// ---------- Ministros e inscrições ----------

export type MinistroDeTeste = {
  nome: string
  igreja: string
  telefone?: string
  titulo?: string
  funcao?: string
  pastorPresidente?: boolean
}

// ---------- A data da carga inicial (Configurações) ----------

/** Hoje (aaaa-mm-dd), no fuso de Parauapebas, como o banco. */
export function hojeEmParauapebas(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Belem' })
}

function diasDepois(dia: string, dias: number): string {
  const data = new Date(`${dia}T12:00:00Z`)
  data.setUTCDate(data.getUTCDate() + dias)
  return data.toISOString().slice(0, 10)
}

export const dataBr = (iso: string) => iso.split('-').reverse().join('/')

/**
 * A data que deixa a carga aberta para os testes: a de antes, se ela ainda passa de hoje (a rodada que começa à noite
 * termina de madrugada); senão, daqui a um ano. Revisão do delta, M-4: uma rodada que caiu no meio deixava "ontem"
 * gravado, e a seguinte lia e devolvia essa data. 14/12/2026: com "daqui a 30 dias", a data do comep-teste venceu entre
 * as rodadas (10/12) e os specs que cadastram ministro caíram antes de o pedido.spec estendê-la.
 */
export function fimSeguroDaCarga(fimDeAntes: string): string {
  const hoje = hojeEmParauapebas()
  return fimDeAntes > hoje ? fimDeAntes : diasDepois(hoje, 365)
}

/** Configurações › Carga inicial dos associados (a presidência; o cartão tem endereço próprio desde configuracoes-2). */
export async function secaoDaCarga(page: Page) {
  await page.goto('configuracoes/carga-inicial')
  const secao = page.getByRole('form', { name: 'Carga inicial dos associados' })
  const campo = secao.getByLabel(/^A carga inicial vai até/)
  await expect(campo).not.toHaveValue('')
  return { secao, campo }
}

export async function mudarFimDaCarga(page: Page, dia: string): Promise<void> {
  const { secao, campo } = await secaoDaCarga(page)
  await campo.fill(dia)
  await secao.getByRole('button', { name: 'Salvar a data' }).click()
  await expect(mensagemNaTela(page, `A carga inicial vai até ${dataBr(dia)}.`)).toBeVisible()
}

/**
 * A carga aberta no banco de teste: se a data não passa de hoje, a presidência a estende. Roda no preparo
 * (autenticacao.setup.ts), antes de qualquer spec, e no teste da reunião (pedido.spec.ts).
 */
export async function garantirCargaAberta(page: Page): Promise<void> {
  await trocarPara(page, 'presidencia')
  const { campo } = await secaoDaCarga(page)
  const fim = await campo.inputValue()
  const seguro = fimSeguroDaCarga(fim)
  if (seguro !== fim) await mudarFimDaCarga(page, seguro)
}

/** Cadastrar ministro, passo a passo (1 Dados pessoais, 2 Igreja e ministério, 3 No COMEP). Termina na ficha. */
export async function cadastrarMinistro(page: Page, dados: MinistroDeTeste): Promise<void> {
  vigiarPedidos(page)
  await page.goto('ministros/novo')
  // A carga inicial (26/11/2026) fecha o "Cadastrar ministro" depois da data das Configurações: no banco de teste, o
  // preparo (autenticacao.setup.ts) a deixa aberta antes de qualquer spec (garantirCargaAberta)
  const fechada = page.getByRole('heading', { name: 'A carga inicial terminou' })
  const formulario = page.getByLabel(/^Nome completo/).or(fechada)
  // No PR #64 e no #65 (28/11/2026), no celular (a segunda metade da rodada completa), nem o formulário nem o aviso vieram
  // em 15 s: o comep-teste, no plano grátis, às vezes para alguns segundos sob a carga da rodada (consultas simples
  // chegaram a 7 s, e o limite do banco é 8 s). Aqui o cadastro é só o preparo do teste: como a pessoa faria, a página
  // recarrega UMA vez (o registro diz o que a tela mostrava); se não vier de novo, o erro diz o que veio.
  try {
    await expect(formulario).toBeVisible()
  } catch {
    console.warn(`cadastrarMinistro: o formulário não veio em 15 s; a página recarrega uma vez.\n${await descreverTela(page)}`)
    await page.reload()
    await esperarNaTela(page, formulario, 'o formulário "Cadastrar ministro" (ou o aviso da carga inicial), depois de recarregar')
  }
  if (await fechada.isVisible()) {
    throw new Error(
      'A carga inicial do banco de teste terminou, e o preparo (autenticacao.setup.ts) não a estendeu: confira a data em Configurações › Carga inicial dos associados.',
    )
  }
  await page.getByLabel(/^Nome completo/).fill(dados.nome)
  if (dados.telefone) await page.getByLabel(/^Telefone/).fill(dados.telefone)
  await page.getByRole('button', { name: /^Continuar/ }).click()
  await page.getByLabel(/^Igreja \*/).selectOption({ label: dados.igreja })
  if (dados.funcao) await page.getByLabel(/^Função na igreja/).fill(dados.funcao)
  if (dados.pastorPresidente) await page.getByLabel(/É o presidente desta igreja/).check()
  await page.getByLabel(/^Título ministerial/).selectOption({ label: dados.titulo ?? 'Pastor(a)' })
  await page.getByRole('button', { name: /^Continuar/ }).click()
  await page.getByRole('button', { name: 'Cadastrar o ministro' }).click()
  // O banco de teste guarda os cadastros das rodadas antigas, com os mesmos telefones fictícios: o aviso "Já existe no
  // cadastro" (decisão de 25/11/2026) pode aparecer, e aqui o cadastro segue (o aviso tem o teste dele no cadastros.spec)
  const cadastrado = mensagemNaTela(page, 'Ministro cadastrado.')
  const aviso = page.getByRole('region', { name: 'Já existe no cadastro' })
  await esperarNaTela(page, cadastrado.or(aviso), 'o "Ministro cadastrado." (ou o aviso "Já existe no cadastro")')
  if (await aviso.isVisible()) await aviso.getByRole('button', { name: 'Cadastrar mesmo assim' }).click()
  await esperarNaTela(page, cadastrado, 'o "Ministro cadastrado."')
  await expect(page.getByRole('heading', { name: dados.nome, level: 1 })).toBeVisible()
}

// ---------- Igrejas (Fase 5.5, parte 5: o cadastro completo em 5 passos e a ficha em abas) ----------

/** A denominação fictícia do banco de teste. */
export const DENOMINACAO_DE_TESTE = 'Denominação Fictícia (teste) (DFT)'

/**
 * Igrejas › Cadastrar igreja: o cadastro completo (com o CNPJ e a natureza), passando os 5 passos sem os documentos
 * (dá para mandar depois: a igreja fica regular, com a pendência e os 30 dias contados da ativação, e só depois é
 * suspensa; regras de 26/11/2026, PROJETO.md 4.3). Termina na ficha e devolve o endereço dela.
 */
export async function cadastrarIgreja(page: Page, dados: { nome: string; sigla?: string; cnpj?: string }): Promise<string> {
  await page.goto('igrejas/nova')
  await page.getByLabel(/^Nome da igreja/).fill(dados.nome)
  await page.getByLabel(/^Denominação/).selectOption({ label: DENOMINACAO_DE_TESTE })
  await page.getByLabel(/^CNPJ/).fill(dados.cnpj ?? cnpjAleatorio())
  // S7-02 (a): a natureza não vem marcada; a escolha é obrigatória
  await page.getByRole('radio', { name: /^Organização religiosa/ }).check()
  if (dados.sigla) await page.getByLabel(/^Sigla/).fill(dados.sigla)
  for (let passo = 0; passo < 4; passo++) await page.getByRole('button', { name: /^Continuar/ }).click()
  await page.getByRole('button', { name: 'Cadastrar a igreja' }).click()
  await expect(mensagemNaTela(page, 'Igreja cadastrada.')).toBeVisible()
  await expect(page.getByRole('heading', { name: dados.nome, level: 1 })).toBeVisible()
  return page.url()
}

/** As abas da igreja aberta pela secretaria: Dados, Documentos, Diretoria, Ministros, Filiais, Agenda e Situação. */
export async function abrirAbaDaIgreja(page: Page, aba: string): Promise<void> {
  await page.getByRole('navigation', { name: 'Partes da igreja' }).getByRole('link', { name: aba, exact: true }).click()
}

/**
 * Limpeza da igreja aberta: recusa o que ainda espera a conferência (aba Documentos) e arquiva a igreja (aba Situação;
 * nada se apaga; antes, os ministros saem dela). Sem a recusa, o documento de teste ficava pendente para sempre: em
 * 07/12/2026 o comep-teste tinha 41 deles, de rodadas que pararam no meio.
 */
export async function arquivarIgrejaAberta(page: Page): Promise<void> {
  await recusarDocumentosEsperando(page)
  await abrirAbaDaIgreja(page, 'Situação')
  await page.getByText('Arquivar a igreja', { exact: true }).last().click()
  await page.getByRole('button', { name: 'Confirmar o arquivamento' }).click()
  await expect(page).toHaveURL(/\/igrejas\/lista$/)
}

/**
 * Na igreja aberta (aba Documentos), a presidência recusa, um por um, os documentos que esperam a conferência, com o
 * motivo da limpeza: é o único caminho das telas para tirar o documento da fila (nada se apaga; o histórico fica).
 */
export async function recusarDocumentosEsperando(page: Page): Promise<void> {
  await abrirAbaDaIgreja(page, 'Documentos')
  const lista = page.getByRole('list', { name: 'Documentos da igreja' })
  await esperarNaTela(page, lista.or(page.getByText('Nenhum documento enviado.', { exact: true })), 'a aba Documentos da igreja')
  const esperando = lista.getByRole('listitem').filter({ hasText: 'Esperando a conferência' })
  for (let faltam = await esperando.count(); faltam > 0; faltam--) {
    const documento = esperando.first()
    const nome = (await documento.getAttribute('aria-label')) ?? ''
    await documento.getByRole('button', { name: 'Recusar', exact: true }).click()
    const recusa = documento.getByRole('form', { name: `Recusar: ${nome}` })
    await recusa.getByLabel('Motivo *').fill('Fim do teste automático (limpeza)')
    await recusa.getByRole('button', { name: 'Recusar o documento' }).click()
    await expect(esperando).toHaveCount(faltam - 1)
  }
}

/** Escolhe na lista a opção que tem o texto (o nome do ministro vem com o nº de registro). */
export async function escolherOpcaoCom(lista: Locator, texto: string): Promise<void> {
  await lista.selectOption((await lista.locator('option', { hasText: texto }).first().getAttribute('value')) ?? '')
}

/** Um PDF fictício (o conteúdo não importa: o banco guarda o arquivo como veio). */
export function pdfFicticio(nome: string) {
  return { name: nome, mimeType: 'application/pdf', buffer: Buffer.from(`%PDF-1.4 documento fictício do teste automático: ${nome}`) }
}

/** As abas da ficha do ministro: Dados, Igreja, Título, Contribuição, Credencial, Acesso e Situação. */
export async function abrirAbaDaFicha(page: Page, aba: string): Promise<void> {
  await page.getByRole('navigation', { name: 'Partes da ficha' }).getByRole('link', { name: aba, exact: true }).click()
}

/** Na lista dos ministros, busca pelo nome e abre a ficha. */
export async function abrirFichaDoMinistro(page: Page, nome: string): Promise<void> {
  await page.goto('ministros')
  await page.getByLabel('Buscar ministro', { exact: true }).fill(nome)
  await page.getByRole('list', { name: 'Ministros' }).getByRole('link').first().click()
  await expect(page.getByRole('heading', { name: nome, level: 1 })).toBeVisible()
}

/** Limpeza da ficha aberta: aba Situação → Arquivar cadastro (nada se apaga). */
export async function arquivarCadastroAberto(page: Page): Promise<void> {
  await abrirAbaDaFicha(page, 'Situação')
  await page.getByText('Arquivar cadastro', { exact: true }).last().click()
  await page.getByRole('button', { name: 'Confirmar arquivamento' }).click()
  await expect(page).toHaveURL(/\/ministros$/)
}

/**
 * A presidência cadastra um associado fictício e gera o código; o associado cria o login (primeiro acesso).
 * Devolve a sessão do associado (para usar com trocarPara).
 */
export async function criarAssociadoComLogin(
  page: Page,
  dados: { nome: string; email: string; senha: string; igreja: string; pastorPresidente?: boolean },
): Promise<ItemArmazenado[]> {
  await trocarPara(page, 'presidencia')
  await cadastrarMinistro(page, { nome: dados.nome, igreja: dados.igreja, pastorPresidente: dados.pastorPresidente })
  await abrirAbaDaFicha(page, 'Acesso')
  await page.getByRole('button', { name: 'Gerar código de primeiro acesso' }).click()
  const codigo = (await page.locator('.codigo').textContent())?.trim() ?? ''

  await trocarPara(page, null)
  await page.goto('primeiro-acesso')
  await page.getByLabel('Código de acesso').fill(codigo)
  await page.getByLabel('E-mail').fill(dados.email)
  await page.getByLabel('Senha nova').fill(dados.senha)
  await page.getByLabel('Repita a senha').fill(dados.senha)
  await page.getByRole('button', { name: 'Criar a minha senha' }).click()
  await expect(page).toHaveURL(/\/painel$/)
  await aceitarTermoSeAparecer(page)
  return guardarSessao(page)
}

/** Limpeza: a presidência arquiva o cadastro de um associado de teste (nada se apaga). */
export async function arquivarAssociadoDeTeste(page: Page, nome: string): Promise<void> {
  await trocarPara(page, 'presidencia')
  await abrirFichaDoMinistro(page, nome)
  await arquivarCadastroAberto(page)
}

// ---------- A limpeza que roda mesmo quando o teste para no meio ----------

/**
 * Roda os passos do teste e, depois, a limpeza, MESMO quando um passo falha (28/11/2026: as rodadas que caíram no meio
 * deixavam associados e igrejas de teste abertos no comep-teste). Cada ação da página espera no máximo 20 s (o passo
 * que não vem falha logo, com a página ainda aberta), e a limpeza ganha mais 60 s. Se a limpeza também falhar depois
 * de um passo que falhou, o erro que aparece é o do passo (o da limpeza vai para o registro).
 */
export async function comLimpeza(page: Page, passos: () => Promise<void>, limpeza: () => Promise<void>): Promise<void> {
  page.setDefaultTimeout(20_000)
  let erroDoPasso: unknown = null
  try {
    await passos()
  } catch (erro) {
    erroDoPasso = erro
  }
  test.info().setTimeout(test.info().timeout + 60_000)
  try {
    await limpeza()
  } catch (erro) {
    if (erroDoPasso === null) throw erro
    console.warn('A limpeza também falhou, depois do passo que falhou:', erro instanceof Error ? erro.message.split('\n')[0] : erro)
  }
  if (erroDoPasso !== null) throw erroDoPasso
}

/** Limpeza que não trava: a presidência arquiva o associado de teste se ele estiver aberto (se não chegou a ser feito, nada). */
export async function arquivarAssociadoSeAberto(page: Page, nome: string): Promise<void> {
  await trocarPara(page, 'presidencia')
  await page.goto('ministros')
  await page.getByLabel('Buscar ministro', { exact: true }).fill(nome)
  const lista = page.getByRole('list', { name: 'Ministros' })
  const nenhum = page.getByText('Nenhum ministro encontrado.', { exact: true })
  await esperarNaTela(page, lista.or(nenhum), `a busca por "${nome}" na lista de Ministros`)
  if (await nenhum.isVisible()) return
  await lista.getByRole('link').first().click()
  await expect(page.getByRole('heading', { name: nome, level: 1 })).toBeVisible()
  await arquivarCadastroAberto(page)
}

/**
 * Limpeza que não trava da igreja que um pastor de teste mandou: ativada (com o endereço da ficha), a presidência
 * arquiva; ainda na conferência, recusa o cadastro (que arquiva); se nem chegou à conferência, nada.
 */
export async function arquivarIgrejaDoPastorDeTeste(page: Page, nome: string, enderecoDaFicha: string): Promise<void> {
  await trocarPara(page, 'presidencia')
  if (enderecoDaFicha) {
    await page.goto(enderecoDaFicha)
    await arquivarIgrejaAberta(page)
    return
  }
  await page.goto('igrejas/conferir')
  const lista = page.getByRole('list', { name: 'Igrejas novas' })
  const nenhuma = page.getByText('Nenhuma igreja nova esperando a conferência.', { exact: true })
  await esperarNaTela(page, lista.or(nenhuma), 'a lista "Igrejas novas" da conferência')
  const daRodada = lista.getByRole('link', { name: new RegExp(nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) })
  if ((await daRodada.count()) === 0) return
  await daRodada.click()
  await expect(page.getByRole('heading', { name: nome, level: 1 })).toBeVisible()
  await page.locator('summary', { hasText: 'Recusar o cadastro' }).click()
  await page.getByRole('button', { name: 'Confirmar: recusar e arquivar' }).click()
  await expect(mensagemNaTela(page, `Cadastro de "${nome}" recusado e arquivado.`)).toBeVisible()
}

// ---------- Assembleias ----------

/** Campo data e hora (hora de Parauapebas) daqui a N horas. */
export function campoDaquiHoras(horas: number): string {
  const d = new Date(Date.now() + horas * 3_600_000)
  const dia = d.toLocaleDateString('sv-SE', { timeZone: 'America/Belem' })
  const hora = d.toLocaleTimeString('pt-BR', { timeZone: 'America/Belem', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  return `${dia}T${hora}`
}

/** Uma reunião mensal FICTÍCIA publicada, daqui a N horas (a reunião mensal não depende das regras das assembleias). */
export async function reuniaoMensalPublicada(page: Page, titulo: string, horas: number, pauta = 'Oração'): Promise<string> {
  await page.goto('assembleias/novo')
  await page.getByLabel('Tipo *').selectOption({ label: 'Reunião mensal' })
  await page.getByLabel('Data e hora (1ª chamada) *').fill(campoDaquiHoras(horas))
  await page.getByLabel(/^Título/).fill(titulo)
  await page.getByLabel('Local *').fill('Local do teste automático (E2E)')
  await page.getByLabel('Item 1 da pauta').fill(pauta)
  await page.getByRole('button', { name: 'Salvar (ainda sem convocar)' }).click()
  await expect(mensagemNaTela(page, 'Encontro preparado. Confira e convoque.')).toBeVisible()
  await page.getByRole('button', { name: 'Publicar a reunião' }).click()
  await page.getByRole('button', { name: 'Confirmar — publicar' }).click()
  await expect(mensagemNaTela(page, 'Reunião publicada.')).toBeVisible()
  return page.url()
}

/** Limpeza: cancela (se ainda dá) e arquiva o encontro de teste (nada se apaga). */
export async function cancelarEArquivarEncontro(page: Page, endereco: string, titulo: string): Promise<void> {
  await page.goto(endereco)
  await expect(page.getByRole('heading', { name: titulo })).toBeVisible()
  if (await page.getByText('Cancelar este encontro').count()) {
    await page.getByText('Cancelar este encontro').click()
    await page.getByRole('form', { name: 'Cancelar o encontro' }).getByLabel('Motivo *').fill('Teste automático')
    await page.getByRole('button', { name: 'Cancelar o encontro' }).click()
    await expect(mensagemNaTela(page, 'Encontro cancelado.')).toBeVisible()
  }
  await page.getByRole('button', { name: `Arquivar ${titulo}` }).click()
  await page.getByRole('button', { name: `Confirmar — Arquivar ${titulo}` }).click()
  await expect(page).toHaveURL(/\/assembleias$/)
}
