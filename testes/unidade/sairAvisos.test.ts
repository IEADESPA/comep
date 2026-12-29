// Os avisos NESTE aparelho ao sair do sistema (issue #101) e ao parar de receber (issue #159).
// Sair desliga os avisos deste aparelho: quem sai no computador da sede ou num celular
// emprestado não recebe mais ali os próprios avisos; os outros aparelhos da pessoa continuam. Sair nunca fica preso:
// sem internet, sem resposta do banco ou com o navegador dando erro, a pessoa sai do mesmo jeito. Parar de receber é uma
// escolha da pessoa naquele aparelho, e dura até ela ativar de novo: abrir o sistema não a desfaz. Quem sai sem ter parado
// volta a receber ao entrar de novo, em qualquer tela em que caia. O teste roda o ProvedorSessao e o cliente do Supabase de
// verdade, com um servidor, um relógio e um navegador de mentira.
// Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import type * as AvisosNoAparelho from '../../src/estado/avisosNoAparelho.ts'
import type { aoMudarSessao, entrarComEmail } from '../../src/dados/autenticacao.ts'
import type { cliente } from '../../src/dados/cliente.ts'
import { montar } from './apoio/montar.ts'
import { caixasDeMentira, serviceWorkerDeMentira } from './apoio/serviceWorkerDeMentira.ts'
import type { montarGancho, montarTela } from './apoio/reactDeMentira.ts'

type Modulo = typeof AvisosNoAparelho & {
  ProvedorSessao: (props: { children: null }) => { props: { value: ValorSessao } }
  ContextoSessao: { valor: ValorSessao | null }
  MinhaSeguranca: (props: { trocarSenha: null }) => Elemento
  AtivarAvisos: (props: { pessoaId: string }) => Elemento | null
  PreferenciasDeAvisos: (props: { pessoaId: string; pastor: boolean }) => Elemento
  entrarComEmail: typeof entrarComEmail
  aoMudarSessao: typeof aoMudarSessao
  cliente: typeof cliente
  montarGancho: typeof montarGancho
  montarTela: typeof montarTela
}
/** Um elemento da tela, como o React o recebe. */
type Elemento = { type: unknown; props: Record<string, unknown> & { children?: unknown } }
type Pedido = { caminho: string; corpo: Record<string, unknown>; token: string | null }
type Resposta = { status: number; corpo: unknown; depoisDe?: Promise<void> } | 'sem internet' | 'sem resposta'

const DIA = 86_400
const CANCELAR = '/rest/v1/rpc/cancelar_inscricao_push'
const REGISTRAR = '/rest/v1/rpc/registrar_inscricao_push'
const PREFERENCIAS = '/rest/v1/rpc/minhas_preferencias_avisos'
const PESSOAS = '/rest/v1/pessoas'
const SAIR = '/auth/v1/logout'
const RENOVAR = '/auth/v1/token?refresh_token'
const ENDERECO = 'https://aparelho.invalid/este'
/** O que a tela já diz quando o banco não responde (src/utilitarios/mensagemDeErro.ts). */
const NAO_CONCLUIU = 'Não foi possível concluir agora. Tente de novo em instantes.'
const NAO_ATIVOU = 'Não foi possível ativar os avisos neste aparelho agora. Tente de novo em instantes.'

const base64 = (valor: unknown) => Buffer.from(JSON.stringify(valor)).toString('base64url')

/** A sessão que o servidor de mentira dá: o token vale por `validade` segundos, e a pessoa digitou a senha há `dias`. */
function sessao(validade: number, dias = 0, usuario = 'u-ficticia') {
  const agora = Math.floor(Date.now() / 1000)
  const exp = agora + validade
  return {
    access_token: `${base64({ alg: 'HS256', typ: 'JWT' })}.${base64({ sub: usuario, exp, amr: [{ method: 'password', timestamp: agora - dias * DIA }] })}.assinatura`,
    refresh_token: 'renova-ficticio',
    token_type: 'bearer',
    expires_in: validade,
    expires_at: exp,
    user: { id: usuario, email: 'ministro@exemplo.invalido', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T12:00:00Z' },
  }
}

describe('os avisos deste aparelho: ao sair do sistema (#101) e ao parar de receber (#159)', () => {
  const globais = globalThis as unknown as Record<string, unknown>
  const fetchDeVerdade = globalThis.fetch
  const navegadorDeVerdade = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  const guardadoDeVerdade = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  let m: Modulo
  let tela: { readonly atual: { props: { value: ValorSessao } }; desmontar: () => void } | null = null
  /** Os pedidos da página que o teste abriu por último: cada uma tem a sua chave pública. */
  let pedidos: Pedido[] = []
  let chaveDaPagina = ''
  let paginas = 0
  /** Quantos pedidos vieram de páginas já fechadas: não contam em `pedidos` e ficam sem o servidor (#242). */
  let atrasados = 0
  let respostas: Record<string, Resposta> = {}
  /** O navegador: a inscrição deste aparelho (null = não recebe), a permissão e o que cada passo faz. */
  let inscrito: string | null = null
  let permissao = 'granted'
  let pedidosDePermissao = 0
  let olhadas = 0
  let cancelarNoNavegador: () => Promise<boolean>
  /** O que fica guardado no aparelho (o localStorage); null = bloqueado, e só olhar já dá erro. */
  let guardado: Map<string, string> | null = new Map()

  const inscricao = (endpoint: string) => ({
    endpoint,
    toJSON: () => ({ endpoint, keys: { p256dh: 'chave-ficticia', auth: 'segredo-ficticio' } }),
    unsubscribe: () => cancelarNoNavegador(),
  })
  const registro = {
    scope: 'https://exemplo.invalido/comep/',
    pushManager: {
      getSubscription: async () => (inscrito ? inscricao(inscrito) : null),
      subscribe: async (): Promise<ReturnType<typeof inscricao>> => inscricao((inscrito = `${ENDERECO}-de-novo`)),
    },
  }

  before(() => {
    const notificacao = {
      get permission() {
        return permissao
      },
      requestPermission: async () => {
        pedidosDePermissao++
        return permissao
      },
    }
    globais.Notification = notificacao
    globais.window = { Notification: notificacao, PushManager: class {} }
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: {
        userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/140.0',
        serviceWorker: {
          getRegistration: async () => {
            olhadas++
            return registro
          },
        },
      },
    })
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      get: () => {
        const g = guardado
        if (!g) throw new DOMException('O armazenamento está bloqueado.', 'SecurityError')
        return { getItem: (c: string) => g.get(c) ?? null, setItem: (c: string, v: string) => void g.set(c, v), removeItem: (c: string) => void g.delete(c) }
      },
    })
    globalThis.fetch = ((endereco: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(String(endereco))
      const tipo = url.searchParams.get('grant_type')
      const caminho = tipo ? `${url.pathname}?${tipo}` : url.pathname
      if (new Headers(init?.headers).get('apikey') !== chaveDaPagina) {
        atrasados++
        return Promise.reject(new TypeError('Failed to fetch'))
      }
      pedidos.push({
        caminho,
        corpo: typeof init?.body === 'string' ? JSON.parse(init.body) : {},
        token: new Headers(init?.headers).get('authorization'),
      })
      // o cadastro de cada login: 'u-outra' é a pessoa 'p-outra'
      const usuario = url.searchParams.get('usuario_id')?.replace('eq.u-', '')
      const cadastro = { status: 200, corpo: [{ id: `p-${usuario}`, nome: 'Pessoa Fictícia', perfis_acesso: [] }] }
      const resposta = respostas[caminho] ?? (caminho === PESSOAS ? cadastro : null) ?? { status: 404, corpo: { code: 'PGRST000', message: 'não previsto no teste' } }
      if (resposta === 'sem internet') return Promise.reject(new TypeError('Failed to fetch'))
      if (resposta === 'sem resposta') {
        return new Promise<Response>((_r, desistir) => init?.signal?.addEventListener('abort', () => desistir(init.signal?.reason)))
      }
      const semCorpo = resposta.status === 204
      return Promise.resolve(resposta.depoisDe).then(
        () => new Response(semCorpo ? null : JSON.stringify(resposta.corpo), { status: resposta.status, headers: { 'content-type': 'application/json' } }),
      )
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
    delete globais.Notification
    delete globais.window
    delete globais.caches
    if (navegadorDeVerdade) Object.defineProperty(globalThis, 'navigator', navegadorDeVerdade)
    if (guardadoDeVerdade) Object.defineProperty(globalThis, 'localStorage', guardadoDeVerdade)
    else delete globais.localStorage
  })

  beforeEach(async () => {
    pedidos = []
    atrasados = 0
    inscrito = ENDERECO
    permissao = 'granted'
    pedidosDePermissao = 0
    guardado = new Map()
    // o armazenamento de arquivos do navegador, que o service worker também lê (#210)
    globais.caches = caixasDeMentira()
    cancelarNoNavegador = async () => {
      inscrito = null
      return true
    }
    respostas = {
      '/auth/v1/token?password': { status: 200, corpo: sessao(3600) },
      '/rest/v1/rpc/meus_perfis': { status: 200, corpo: [] },
      '/rest/v1/rpc/minhas_igrejas_para_editar': { status: 200, corpo: [] },
      '/rest/v1/rpc/minhas_igrejas_dos_recibos': { status: 200, corpo: [] },
      '/rest/v1/rpc/igrejas_em_que_sou_parte': { status: 200, corpo: [] },
      '/rest/v1/rpc/minha_digital': { status: 200, corpo: { ligada: false } },
      // sem perfil nenhum: o banco responde que não é quem saiu do COMEP (23.8)
      '/rest/v1/rpc/minha_exclusao': { status: 200, corpo: { situacao: 'nenhuma', so_esta_pagina: false } },
      [CANCELAR]: { status: 204, corpo: null },
      [REGISTRAR]: { status: 200, corpo: 'i-ficticia' },
      [SAIR]: { status: 204, corpo: null },
      [PREFERENCIAS]: aparelhos(['i-este', ENDERECO]),
    }
    m = await carregar()
  })
  afterEach(() => {
    tela?.desmontar()
    tela = null
    mock.timers.reset()
  })

  /** O aplicativo acabado de carregar, com o seu cliente (a sessão fica na memória dele). */
  const carregar = () => {
    chaveDaPagina = `sb_publishable_ficticia_${++paginas}`
    return montar<Modulo>(
      'sair-avisos',
      `export { ProvedorSessao } from './src/estado/ProvedorSessao'
       export * from './src/estado/avisosNoAparelho'
       export { ContextoSessao } from './src/estado/contexto'
       export { MinhaSeguranca } from './src/telas/privacidade/Privacidade'
       export { AtivarAvisos, PreferenciasDeAvisos } from './src/telas/avisos/AvisosNoCelular'
       export { aoMudarSessao, entrarComEmail } from './src/dados/autenticacao'
       export { cliente } from './src/dados/cliente'
       export { montarGancho, montarTela } from 'react'`,
      {
        VITE_SUPABASE_URL: 'https://exemplo.invalido',
        VITE_SUPABASE_PUBLISHABLE_KEY: chaveDaPagina,
        VITE_VAPID_PUBLICA: 'QUJD',
      },
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
  }

  const andar = async () => {
    for (let i = 0; i < 20; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  const situacao = () => tela?.atual.props.value.estado.situacao
  const nomes = () => pedidos.map((p) => p.caminho)
  const registros = () => pedidos.filter((p) => p.caminho === REGISTRAR)
  /** Anda com o relógio de mentira, de 100 em 100 ms. */
  async function passar(ms: number) {
    for (let i = 0; i < ms; i += 100) {
      mock.timers.tick(100)
      await andar()
    }
  }

  async function entrar(corpo = sessao(3600)) {
    respostas['/auth/v1/token?password'] = { status: 200, corpo }
    tela = m.montarGancho(m.ProvedorSessao, { children: null })
    await andar()
    assert.equal((await m.entrarComEmail('ministro@exemplo.invalido', 'senha-ficticia')).erro, null)
    await andar()
  }
  /** Os elementos da tela que servem (a tela de mentira não desenha os componentes de dentro). */
  function achar(no: unknown, serve: (e: Elemento) => boolean): Elemento[] {
    if (Array.isArray(no)) return no.flatMap((n) => achar(n, serve))
    if (typeof no !== 'object' || no === null || !('props' in no)) return []
    const e = no as Elemento
    return [...(serve(e) ? [e] : []), ...achar(e.props.children, serve)]
  }
  /** Meu perfil › Segurança: toca em "Sair de todos os outros aparelhos" e devolve a mensagem que a tela mostra. */
  async function sairDosOutros() {
    m.ContextoSessao.valor = { estado: { situacao: 'carregando' }, sair: async () => {}, saindo: false, recarregarConta: () => {} }
    const seguranca = m.montarGancho(m.MinhaSeguranca, { trocarSenha: null })
    const [botao] = achar(seguranca.atual, (e) => e.type === 'button' && [e.props.children].flat().includes('Sair de todos os outros aparelhos'))
    await (botao.props.onClick as () => Promise<void>)()
    await andar()
    const [mensagem] = achar(seguranca.atual, (e) => 'sucesso' in e.props && 'erro' in e.props)
    seguranca.desmontar()
    return { sucesso: mensagem.props.sucesso, erro: mensagem.props.erro }
  }
  const aparelhos = (...lista: [string, string][]) => ({
    status: 200,
    corpo: { ativou_em: '2026-12-01T12:00:00Z', recusou_em: null, tipos_desligados: [], silencio_noite: true, aparelhos: lista.map(([id, endpoint]) => ({ id, endpoint, aparelho: 'Celular · Chrome', criado_em: '2026-12-01T12:00:00Z', ultimo_envio_em: null })) },
  })
  /** Entra de novo na mesma página, sem abrir o Início nem outra tela: este aparelho voltou a ser inscrito? */
  async function entrarDeNovo(usuario = 'u-ficticia'): Promise<boolean> {
    pedidos = []
    respostas['/auth/v1/token?password'] = { status: 200, corpo: sessao(3600, 0, usuario) }
    assert.equal((await m.entrarComEmail('outro@exemplo.invalido', 'senha-ficticia')).erro, null)
    await andar()
    assert.equal(situacao(), 'logado')
    return registros().length > 0
  }
  /** Abre o sistema de novo (a página carregada do zero), sem abrir o Início: este aparelho foi inscrito? */
  async function abrirOSistema(usuario = 'u-ficticia'): Promise<boolean> {
    tela?.desmontar()
    m = await carregar()
    pedidos = []
    await entrar(sessao(3600, 0, usuario))
    return registros().length > 0
  }
  /** O navegador demora para inscrever: `soltar` faz a inscrição chegar. */
  function segurarAInscricao() {
    const deVerdade = registro.pushManager.subscribe
    const segurada = { vezes: 0, soltar: () => {} }
    registro.pushManager.subscribe = () => {
      segurada.vezes++
      return new Promise((chegou) => (segurada.soltar = () => chegou(inscricao((inscrito = `${ENDERECO}-tardia`)))))
    }
    return { segurada, devolver: () => void (registro.pushManager.subscribe = deVerdade) }
  }
  /** Abre o Início de quem ativou os avisos na conta (o AtivarAvisos dele): este aparelho foi inscrito de novo? */
  async function abrirOInicio(pessoaId = 'p-ficticia'): Promise<boolean> {
    pedidos = []
    const inicio = m.montarGancho(m.AtivarAvisos, { pessoaId })
    await andar()
    inicio.desmontar()
    assert.ok(nomes().includes(PREFERENCIAS))
    return nomes().includes(REGISTRAR)
  }
  /** Abre Meu perfil › Avisos. */
  async function abrirMeusAvisos(pessoaId = 'p-ficticia') {
    // a aba ouve a volta da pessoa à aba do navegador (#194): o documento de mentira, só enquanto ela está montada
    Object.defineProperty(globalThis, 'document', { configurable: true, value: Object.assign(new EventTarget(), { visibilityState: 'visible' }) })
    const carregada = m.montarGancho(m.PreferenciasDeAvisos, { pessoaId, pastor: false })
    const aTela = () => carregada.atual.props as { carga: { situacao: string; dados: unknown }; children: (dados: unknown) => Elemento }
    try {
      for (let i = 0; i < 500 && aTela().carga.situacao === 'carregando'; i++) await andar()
    } finally {
      carregada.desmontar()
      delete globais.document
    }
    const dentro = aTela().children(aTela().carga.dados)
    const avisos = m.montarGancho(dentro.type as (props: unknown) => Elemento, dentro.props)
    await andar()
    return avisos
  }
  /** O que o bloco "Neste aparelho" diz (vazio enquanto a tela ainda não sabe). */
  const textosDoAparelho = (no: Elemento) => achar(no, (e) => e.type === 'p' && e.props.className === 'texto-bloco').map((e) => e.props.children)
  /** Meu perfil › Avisos: toca no botão e devolve a mensagem que a tela mostra. */
  async function tocar(texto: string) {
    const avisos = await abrirMeusAvisos()
    const [botao] = achar(avisos.atual, (e) => e.type === 'button' && e.props.children === texto)
    assert.ok(botao, `a tela não mostra o botão "${texto}"`)
    ;(botao.props.onClick as () => void)()
    await andar()
    // cada cartão tem a sua mensagem (#181): vale a que diz algo
    const [mensagem] = achar(avisos.atual, (e) => Boolean(e.props.sucesso ?? e.props.erro))
    avisos.desmontar()
    return { sucesso: mensagem?.props.sucesso, erro: mensagem?.props.erro }
  }
  /** Sai e entra com outro login no mesmo aparelho: ele foi inscrito para quem entrou? */
  async function trocarDePessoa(usuario: string): Promise<boolean> {
    await tela?.atual.props.value.sair()
    await andar()
    return entrarDeNovo(usuario)
  }
  /** Faz algo enquanto o navegador dá erro ao olhar a inscrição. */
  async function semOlhar(fazer: () => Promise<void>) {
    const deVerdade = registro.pushManager.getSubscription
    registro.pushManager.getSubscription = () => Promise.reject(new Error('o navegador recusou'))
    try {
      await fazer()
    } finally {
      registro.pushManager.getSubscription = deVerdade
    }
  }
  /** O que o cliente do Supabase faz com o aviso que chega de outra aba: repassa, sem mexer na sessão guardada. */
  async function avisarDeOutraAba(evento: string, sessao: unknown) {
    const auth = m.cliente().auth as unknown as { _notifyAllSubscribers: (e: string, s: unknown, repassar: boolean) => Promise<void> }
    await auth._notifyAllSubscribers(evento, sessao, false)
    await andar()
  }
  /** Chega um aviso a este aparelho, pelo service worker de verdade: quantos ele mostrou? */
  async function chegaUmAviso(): Promise<number> {
    const sw = serviceWorkerDeMentira(registro, globais.caches)
    await sw.receber({ titulo: 'Recado da secretaria', texto: 'Texto fictício do recado.', link: '/painel', id: 'n-ficticia', urgente: false })
    return sw.mostrados.length
  }
  const recusar = () => Promise.reject(new Error('o navegador recusou'))
  const semResposta = () => new Promise<never>(() => {})
  /** As próximas `vezes` em que o sistema olha a inscrição falham (erro ou silêncio), enquanto faz algo. */
  async function falharAoOlhar(falha: () => Promise<never>, vezes: number, fazer: () => Promise<unknown>) {
    const deVerdade = registro.pushManager.getSubscription
    registro.pushManager.getSubscription = () => (vezes-- > 0 ? falha() : deVerdade())
    try {
      await fazer()
    } finally {
      registro.pushManager.getSubscription = deVerdade
    }
  }
  /** Meu perfil › Avisos inteiro, de quem está conectado e recebe aqui, com o relógio de mentira; nenhum erro pode ficar solto. */
  async function comATela(fazer: (avisos: ReturnType<typeof montarTela>) => Promise<void>, aoAbrir: (abrir: () => Promise<void>) => Promise<unknown> = (abrir) => abrir()) {
    inscrito = ENDERECO
    const soltos: unknown[] = []
    const anotar = (motivo: unknown) => void soltos.push(motivo)
    process.on('unhandledRejection', anotar)
    await entrar()
    mock.timers.enable({ apis: ['setTimeout'] })
    let avisos: ReturnType<typeof montarTela> | null = null
    try {
      await aoAbrir(async () => {
        avisos = m.montarTela({ type: m.PreferenciasDeAvisos, props: { pessoaId: 'p-ficticia', pastor: false } })
        await passar(3100)
      })
      await fazer(avisos as unknown as ReturnType<typeof montarTela>)
      assert.deepEqual(soltos, [])
    } finally {
      process.off('unhandledRejection', anotar)
      ;(avisos as unknown as ReturnType<typeof montarTela> | null)?.desmontar()
      mock.timers.reset()
      tela?.desmontar()
      m = await carregar()
    }
  }
  const aceitar = async () => {
    inscrito = null
    return true
  }
  /** Sai sem internet, com o navegador sem cancelar a inscrição na hora; depois a internet volta. */
  async function sairSemInternet(navegador: () => Promise<boolean> = recusar) {
    respostas[CANCELAR] = respostas[SAIR] = 'sem internet'
    cancelarNoNavegador = navegador
    mock.timers.enable({ apis: ['setTimeout'] })
    void tela?.atual.props.value.sair()
    await passar(3000)
    mock.timers.reset()
    assert.equal(situacao(), 'deslogado')
    assert.equal(inscrito, ENDERECO)
    respostas[CANCELAR] = respostas[SAIR] = { status: 204, corpo: null }
  }
  async function entrarESair() {
    await entrar()
    assert.equal(situacao(), 'logado')
    pedidos = []
    olhadas = 0
    await tela?.atual.props.value.sair()
    await andar()
  }

  it('o "Sair": o banco tira este aparelho da lista, com o login da pessoa, antes de a sessão terminar, e o navegador cancela a inscrição', async () => {
    await entrarESair()
    assert.equal(situacao(), 'deslogado')
    assert.equal(inscrito, null)
    assert.deepEqual(nomes(), [CANCELAR, SAIR])
    // só este aparelho (pelo endereço dele): os outros da pessoa continuam
    assert.deepEqual(pedidos[0].corpo, { p_endpoint: ENDERECO, p_id: null })
    assert.equal(pedidos[0].token, pedidos[1].token)
    assert.match(pedidos[0].token ?? '', /^Bearer .+\.assinatura$/)
  })

  it('sem internet: a pessoa sai do mesmo jeito, e o navegador cancela a inscrição', async () => {
    await entrar()
    respostas[CANCELAR] = respostas[SAIR] = 'sem internet'
    await tela?.atual.props.value.sair()
    await andar()
    assert.equal(situacao(), 'deslogado')
    assert.equal(inscrito, null)
  })

  it('o banco que não responde: a inscrição já sai do navegador, e a pessoa espera no máximo 3 segundos', async () => {
    await entrar()
    respostas[CANCELAR] = 'sem resposta'
    mock.timers.enable({ apis: ['setTimeout'] })
    void tela?.atual.props.value.sair()
    await andar()
    assert.equal(inscrito, null)
    await passar(3000)
    assert.equal(situacao(), 'deslogado')
  })

  it('o navegador que recusa ou não responde: a pessoa sai do mesmo jeito', async () => {
    await entrar()
    cancelarNoNavegador = () => Promise.reject(new Error('o navegador recusou'))
    await tela?.atual.props.value.sair()
    await andar()
    assert.equal(situacao(), 'deslogado')
    tela?.desmontar()

    await entrar()
    cancelarNoNavegador = () => new Promise(() => {})
    mock.timers.enable({ apis: ['setTimeout'] })
    void tela?.atual.props.value.sair()
    await passar(3000)
    assert.equal(situacao(), 'deslogado')
    tela?.desmontar()
    mock.timers.reset()

    // nem olhar a inscrição o navegador deixa
    await entrar()
    await semOlhar(async () => void (await tela?.atual.props.value.sair()))
    await andar()
    assert.equal(situacao(), 'deslogado')
  })

  it('sem internet e com o navegador sem cancelar na hora: o aviso que ainda chega não aparece, e a inscrição é cancelada no aparelho (#210)', async () => {
    for (const navegador of [recusar, () => new Promise<boolean>(() => {})]) {
      inscrito = ENDERECO
      globais.caches = caixasDeMentira()
      await entrar()
      await sairSemInternet(navegador)
      cancelarNoNavegador = aceitar
      assert.equal(await chegaUmAviso(), 0)
      assert.equal(inscrito, null)
      tela?.desmontar()
    }
  })

  it('a sessão encerrada em outro lugar, com o navegador sem cancelar na hora: o mesmo (#210)', async () => {
    respostas[RENOVAR] = { status: 400, corpo: { code: 'refresh_token_not_found', error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' } }
    cancelarNoNavegador = recusar
    await entrar(sessao(-10))
    await andar()
    assert.equal(situacao(), 'deslogado')
    assert.equal(inscrito, ENDERECO)
    cancelarNoNavegador = aceitar
    assert.equal(await chegaUmAviso(), 0)
    assert.equal(inscrito, null)
  })

  it('quem entra depois: o cancelamento que ficou por fazer termina antes, e os avisos de quem entrou aparecem (#210)', async () => {
    await entrar()
    await sairSemInternet()
    cancelarNoNavegador = aceitar
    // outra pessoa, que não ligou os avisos, entra neste aparelho
    respostas[PREFERENCIAS] = { status: 200, corpo: { ...aparelhos().corpo, ativou_em: null } }
    assert.equal(await entrarDeNovo('u-outra'), false)
    assert.equal(inscrito, null)
    // ela sai, e quem tinha ligado os avisos entra de novo: volta a receber, e o aviso aparece
    respostas[PREFERENCIAS] = aparelhos(['i-este', ENDERECO])
    assert.equal(await trocarDePessoa('u-ficticia'), true)
    assert.equal(inscrito, `${ENDERECO}-de-novo`)
    assert.equal(await chegaUmAviso(), 1)
  })

  // Até 22/12, este teste fixava que o aviso de quem entrou também não aparecia, até o cancelamento dar certo. Era um defeito: com
  // o navegador sempre recusando, ela ficava sem avisos, e a tela dizia que o aparelho recebia. Ao registrar o aparelho para ela, o
  // banco já arquiva a inscrição de quem saiu: só daí em diante os avisos aparecem
  it('quem entra com o navegador ainda sem cancelar: nada aparece até o banco registrar o aparelho para ela, e depois os avisos aparecem (#210)', async () => {
    await entrar()
    await sairSemInternet()
    respostas[REGISTRAR] = { status: 500, corpo: { code: 'XX000', message: 'fora do ar' } }
    await entrarDeNovo('u-outra')
    assert.equal(inscrito, ENDERECO)
    assert.equal(await chegaUmAviso(), 0)
    respostas[REGISTRAR] = { status: 200, corpo: 'i-ficticia' }
    assert.equal(await abrirOInicio('p-outra'), true)
    assert.equal(inscrito, ENDERECO)
    for (let i = 0; i < 3; i++) assert.equal(await chegaUmAviso(), 1)
    assert.equal(inscrito, ENDERECO)
  })

  it('quem entra com o navegador ainda sem cancelar e toca em ativar: os avisos aparecem desde o primeiro (#210)', async () => {
    await entrar()
    await sairSemInternet()
    respostas[PREFERENCIAS] = { status: 200, corpo: { ...aparelhos().corpo, ativou_em: null } }
    assert.equal(await entrarDeNovo('u-outra'), false)
    assert.equal(await chegaUmAviso(), 0)
    assert.equal((await m.ativarNoAparelho('p-outra')).estado, 'ativo')
    cancelarNoNavegador = aceitar
    assert.equal(await chegaUmAviso(), 1)
    assert.equal(inscrito, ENDERECO)
  })

  it('o registro que só responde depois de a pessoa sair não desfaz a saída dela: o aviso não aparece (#210)', async () => {
    // a volta sozinha, ao entrar, e o toque em ativar; o "Sair", ainda esperando o banco, e a sessão encerrada de fora
    for (const [tocouEmAtivar, deFora] of [[false, false], [true, false], [false, true], [true, true]]) {
      inscrito = ENDERECO
      globais.caches = caixasDeMentira()
      cancelarNoNavegador = recusar
      let registrou = () => {}
      let cancelou = () => {}
      respostas[PREFERENCIAS] = tocouEmAtivar ? { status: 200, corpo: { ...aparelhos().corpo, ativou_em: null } } : aparelhos(['i-este', ENDERECO])
      respostas[REGISTRAR] = { status: 200, corpo: 'i-ficticia', depoisDe: new Promise<void>((r) => (registrou = r)) }
      respostas[CANCELAR] = { status: 204, corpo: null, depoisDe: new Promise<void>((r) => (cancelou = r)) }
      pedidos = []
      await entrar()
      if (tocouEmAtivar) void m.ativarNoAparelho('p-ficticia')
      await andar()
      assert.equal(registros().length, 1)
      if (deFora) await m.cliente().auth.signOut({ scope: 'local' })
      else void tela?.atual.props.value.sair()
      await andar()
      registrou()
      await andar()
      assert.equal(await chegaUmAviso(), 0)
      cancelou()
      await andar()
      assert.equal(situacao(), 'deslogado')
      assert.equal(await chegaUmAviso(), 0)
      tela?.desmontar()
      m = await carregar()
    }
  })

  it('com o armazenamento do navegador sem responder, ativar e sair terminam em até 3 segundos (#210)', async () => {
    globais.caches = { open: () => new Promise(() => {}) }
    respostas[PREFERENCIAS] = { status: 200, corpo: { ...aparelhos().corpo, ativou_em: null } }
    await entrar()
    mock.timers.enable({ apis: ['setTimeout'] })
    let estado = ''
    void m.ativarNoAparelho('p-ficticia').then((r) => (estado = r.estado))
    // o teto conta a partir da resposta do banco
    await andar()
    assert.equal(registros().length, 1)
    await passar(3000)
    assert.equal(estado, 'ativo')
    void tela?.atual.props.value.sair()
    await passar(3000)
    assert.equal(situacao(), 'deslogado')
  })

  it('o navegador que dá erro ao olhar a inscrição na saída: o aviso não aparece, e quem entra depois recebe (#210)', async () => {
    const outraAba = { status: 400, corpo: { code: 'refresh_token_not_found', error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' } }
    for (const encerradaDeFora of [false, true]) {
      inscrito = ENDERECO
      globais.caches = caixasDeMentira()
      if (encerradaDeFora) respostas[RENOVAR] = outraAba
      else respostas[CANCELAR] = respostas[SAIR] = 'sem internet'
      await semOlhar(async () => {
        await entrar(encerradaDeFora ? sessao(-10) : sessao(3600))
        if (!encerradaDeFora) await tela?.atual.props.value.sair()
        await andar()
      })
      assert.equal(situacao(), 'deslogado')
      assert.equal(inscrito, ENDERECO)
      respostas[CANCELAR] = respostas[SAIR] = { status: 204, corpo: null }
      // um aviso chega: não aparece, e a inscrição é cancelada ali mesmo
      assert.equal(await chegaUmAviso(), 0)
      assert.equal(inscrito, null)
      // quem entra depois encontra a inscrição de quem saiu, se nenhum aviso chegou antes: ela é cancelada, e a nova recebe
      inscrito = ENDERECO
      assert.equal(await entrarDeNovo('u-outra'), true)
      assert.equal(inscrito, `${ENDERECO}-de-novo`)
      assert.equal(await chegaUmAviso(), 1)
      tela?.desmontar()
      m = await carregar()
    }
  })

  it('o navegador que dá erro ao olhar a inscrição no toque do "Sair", com a sessão demorando a terminar: o aviso já não aparece (#210)', async () => {
    // o login por renovar e o servidor sem responder: a biblioteca do Supabase espera a renovação antes de sair
    let responder = () => {}
    respostas[RENOVAR] = { status: 200, corpo: sessao(3600), depoisDe: new Promise<void>((r) => (responder = r)) }
    await entrar(sessao(30))
    await semOlhar(async () => {
      void tela?.atual.props.value.sair()
      await andar()
    })
    cancelarNoNavegador = recusar
    assert.equal(situacao(), 'logado')
    assert.equal(await chegaUmAviso(), 0)
    responder()
    await andar()
    assert.equal(situacao(), 'deslogado')
  })

  it('com o armazenamento do navegador indisponível, o "Sair" ainda espera o banco tirar o aparelho da lista (#210)', async () => {
    globais.caches = { open: () => Promise.reject(new DOMException('O armazenamento está bloqueado.', 'SecurityError')) }
    let responder = () => {}
    await entrar()
    pedidos = []
    respostas[CANCELAR] = { status: 204, corpo: null, depoisDe: new Promise<void>((r) => (responder = r)) }
    void tela?.atual.props.value.sair()
    await andar()
    assert.deepEqual(nomes(), [CANCELAR])
    assert.equal(situacao(), 'logado')
    responder()
    await andar()
    assert.deepEqual(nomes(), [CANCELAR, SAIR])
    assert.equal(situacao(), 'deslogado')
    // e quem entra volta a receber, também pelo botão
    assert.equal(await entrarDeNovo(), true)
    assert.equal(await chegaUmAviso(), 1)
    assert.deepEqual(await m.ativarNoAparelho('p-ficticia'), { estado: 'ativo', erro: null })
  })

  it('quem entra e tinha parado de receber aqui: a inscrição de quem saiu é cancelada do mesmo jeito (#210)', async () => {
    await entrar()
    await sairSemInternet()
    cancelarNoNavegador = aceitar
    guardado?.set('comep-avisos-parados:p-outra', 'sim')
    assert.equal(await entrarDeNovo('u-outra'), false)
    assert.equal(inscrito, null)
  })

  it('a saída no site de teste não esconde os avisos do site oficial, que divide o armazenamento do navegador (#210)', async () => {
    const oficial = registro.scope
    registro.scope = `${oficial}teste/`
    try {
      await entrar()
      await sairSemInternet()
      assert.equal(await chegaUmAviso(), 0)
      registro.scope = oficial
      assert.equal(await chegaUmAviso(), 1)
    } finally {
      registro.scope = oficial
    }
  })

  it('a inscrição nova que o banco ainda não registrou não é cancelada no lugar da de quem saiu (#210)', async () => {
    await entrar()
    await sairSemInternet()
    let cancelamentos = 0
    cancelarNoNavegador = () => {
      cancelamentos++
      return aceitar()
    }
    respostas[REGISTRAR] = { status: 500, corpo: { code: 'XX000', message: 'fora do ar' } }
    await entrarDeNovo('u-outra')
    assert.equal(inscrito, `${ENDERECO}-de-novo`)
    assert.equal(cancelamentos, 1)
    respostas[REGISTRAR] = { status: 200, corpo: 'i-ficticia' }
    assert.equal(await abrirOInicio('p-outra'), true)
    assert.equal(cancelamentos, 1)
    assert.equal(await chegaUmAviso(), 1)
  })

  it('o Início aberto enquanto o banco ainda registra quem entrou, com o navegador lento para cancelar: a inscrição dela continua (#210)', async () => {
    // a saída guardada sem o endereço (o navegador não deixou olhar a inscrição) e com ele (não a cancelou na hora)
    for (const semEndereco of [true, false]) {
      inscrito = ENDERECO
      globais.caches = caixasDeMentira()
      respostas[REGISTRAR] = { status: 200, corpo: 'i-ficticia' }
      await entrar()
      if (semEndereco) await semOlhar(async () => void (await tela?.atual.props.value.sair()))
      else await sairSemInternet()
      await andar()
      assert.equal(inscrito, ENDERECO)
      if (semEndereco) cancelarNoNavegador = aceitar
      let responder = () => {}
      respostas[REGISTRAR] = { status: 200, corpo: 'i-ficticia', depoisDe: new Promise<void>((r) => (responder = r)) }
      await entrarDeNovo('u-outra')
      const registrada = registros()[0].corpo.p_endpoint
      cancelarNoNavegador = async () => {
        for (let i = 0; i < 2; i++) await andar()
        return aceitar()
      }
      const inicio = m.montarGancho(m.AtivarAvisos, { pessoaId: 'p-outra' })
      await andar()
      responder()
      for (let i = 0; i < 8; i++) await andar()
      inicio.desmontar()
      assert.equal(inscrito, registrada)
      assert.equal(registros().length, 1)
      assert.equal(await chegaUmAviso(), 1)
      tela?.desmontar()
      m = await carregar()
    }
  })

  it('a saída vale desde o toque no "Sair": o aviso que chega enquanto o banco não responde não aparece (#210)', async () => {
    await entrar()
    respostas[CANCELAR] = 'sem resposta'
    cancelarNoNavegador = recusar
    mock.timers.enable({ apis: ['setTimeout'] })
    void tela?.atual.props.value.sair()
    await andar()
    assert.equal(situacao(), 'logado')
    assert.equal(await chegaUmAviso(), 0)
    await passar(3000)
    assert.equal(situacao(), 'deslogado')
  })

  it('quem entra com o navegador lento para cancelar: volta a receber só depois do cancelamento, com a inscrição nova (#210)', async () => {
    await entrar()
    await sairSemInternet()
    cancelarNoNavegador = async () => {
      await andar()
      return aceitar()
    }
    await entrarDeNovo()
    for (let i = 0; i < 5; i++) await andar()
    assert.deepEqual(registros().map((p) => p.corpo.p_endpoint), [`${ENDERECO}-de-novo`])
    assert.equal(inscrito, `${ENDERECO}-de-novo`)
    assert.equal(await chegaUmAviso(), 1)
  })

  it('quem entra com o navegador que não responde ao cancelamento: a volta dos avisos espera no máximo 3 segundos (#210)', async () => {
    await entrar()
    const semResposta = () => new Promise<boolean>(() => {})
    await sairSemInternet(semResposta)
    mock.timers.enable({ apis: ['setTimeout'] })
    assert.equal(await entrarDeNovo(), false)
    await passar(3000)
    assert.equal(registros().length, 1)
  })

  it('quem entra de novo e o navegador devolve o mesmo endereço de antes: os avisos aparecem (#210)', async () => {
    const deVerdade = registro.pushManager.subscribe
    registro.pushManager.subscribe = async () => inscricao((inscrito = ENDERECO))
    try {
      await entrarESair()
      assert.equal(inscrito, null)
      assert.equal(await entrarDeNovo(), true)
      assert.equal(inscrito, ENDERECO)
      assert.equal(await chegaUmAviso(), 1)
    } finally {
      registro.pushManager.subscribe = deVerdade
    }
  })

  it('"Parar de receber" não é sair: quem para com o navegador recusando e ativa de novo vê os avisos (#210)', async () => {
    await entrar()
    cancelarNoNavegador = recusar
    await tocar('Parar de receber neste aparelho')
    assert.equal(inscrito, ENDERECO)
    assert.equal((await m.ativarNoAparelho('p-ficticia')).estado, 'ativo')
    assert.equal(await chegaUmAviso(), 1)
  })

  it('"Parar de receber" que falhou no banco e no navegador: a tela diz que não deu certo, e os avisos seguem aparecendo (#210)', async () => {
    await entrar()
    cancelarNoNavegador = recusar
    respostas[CANCELAR] = { status: 500, corpo: { code: 'XX000', message: 'fora do ar' } }
    assert.ok((await tocar('Parar de receber neste aparelho')).erro)
    assert.equal(await chegaUmAviso(), 1)
  })

  it('"Parar de receber" com o navegador dando erro ao olhar a inscrição: nada mudou, e os avisos seguem aparecendo (#210)', async () => {
    await entrar()
    await semOlhar(async () => assert.equal(await m.desativarNoAparelho('p-ficticia'), NAO_CONCLUIU))
    assert.equal(inscrito, ENDERECO)
    assert.equal(await chegaUmAviso(), 1)
  })

  it('Meu perfil › Avisos com o navegador dando erro ou sem responder: a tela diz que não deu certo, e o botão volta (#210)', async () => {
    for (const [texto, falha, mensagem] of [
      ['Parar de receber neste aparelho', recusar, NAO_CONCLUIU],
      ['Parar de receber neste aparelho', semResposta, NAO_CONCLUIU],
      ['Tirar', recusar, NAO_CONCLUIU],
      ['Tirar', semResposta, NAO_CONCLUIU],
      ['Receber os avisos neste aparelho', recusar, NAO_ATIVOU],
      ['Receber os avisos neste aparelho', semResposta, NAO_ATIVOU],
    ] as const) {
      const caso = `${texto} (${falha === recusar ? 'erro' : 'sem resposta'})`
      respostas[PREFERENCIAS] = texto.startsWith('Receber') ? aparelhos() : aparelhos(['i-este', ENDERECO])
      await comATela(async (avisos) => {
        pedidos = []
        await falharAoOlhar(falha, 1, async () => {
          avisos.tocar(avisos.botao(texto))
          await passar(3100)
        })
        assert.ok(avisos.texto().includes(mensagem), caso)
        assert.ok(!avisos.botao(texto).props.disabled, caso)
        // nada mudou: nem no navegador, nem no banco
        assert.equal(inscrito, ENDERECO, caso)
        assert.ok(!nomes().includes(CANCELAR), caso)
      })
    }
  })

  it('"Parar de receber" com o navegador sem responder ao cancelamento: vale a resposta do banco, e o botão volta (#210)', async () => {
    await comATela(async (avisos) => {
      cancelarNoNavegador = semResposta
      respostas[CANCELAR] = { status: 500, corpo: { code: 'XX000', message: 'fora do ar' } }
      avisos.tocar(avisos.botao('Parar de receber neste aparelho'))
      await passar(3100)
      assert.ok(avisos.texto().includes(NAO_CONCLUIU))
      respostas[CANCELAR] = { status: 204, corpo: null }
      avisos.tocar(avisos.botao('Parar de receber neste aparelho'))
      await passar(3100)
      assert.ok(avisos.texto().includes('Este aparelho parou de receber os avisos.'))
    })
  })

  it('o cartão "Neste aparelho" com o navegador dando erro ou sem responder: diz que não deu certo, com o "Tentar de novo" (#210)', async () => {
    for (const falha of [recusar, semResposta]) {
      const mostraOErro = async (avisos: ReturnType<typeof montarTela>) => {
        assert.ok(!avisos.texto().includes('Carregando'))
        assert.equal(avisos.texto().split(NAO_CONCLUIU).length, 2, 'a mensagem, uma vez só')
        assert.deepEqual(avisos.botoes('Parar de receber neste aparelho'), [])
      }
      await comATela(
        async (avisos) => {
          await mostraOErro(avisos)
          // tentou, e o navegador ainda não deixa: continua dizendo; na outra vez, mostra como está
          await falharAoOlhar(falha, 1, async () => {
            avisos.tocar(avisos.botao('Tentar de novo'))
            await passar(3100)
          })
          await mostraOErro(avisos)
          avisos.tocar(avisos.botao('Tentar de novo'))
          await passar(100)
          assert.ok(!avisos.texto().includes(NAO_CONCLUIU))
          // parar com o navegador falhando também na recarga: a mensagem aparece uma vez só
          await falharAoOlhar(falha, 2, async () => {
            avisos.tocar(avisos.botao('Parar de receber neste aparelho'))
            await passar(6200)
          })
          await mostraOErro(avisos)
          // deu certo: a mensagem do "Parar" não volta
          avisos.tocar(avisos.botao('Tentar de novo'))
          await passar(100)
          assert.ok(!avisos.texto().includes(NAO_CONCLUIU))
          assert.ok(avisos.botao('Parar de receber neste aparelho'))
        },
        (abrir) => falharAoOlhar(falha, 1, abrir),
      )
    }
  })

  it('o Início com o navegador dando erro ao conferir a inscrição: nada quebra, e a abertura seguinte a refaz (#101)', async () => {
    await entrar()
    await semOlhar(() => m.conferirInscricao('p-ficticia'))
    inscrito = null
    assert.equal(await abrirOInicio(), true)
    assert.equal(await chegaUmAviso(), 1)
  })

  it('o navegador que não responde ao olhar a inscrição no "Sair": a pessoa sai em até 3 segundos, e o aviso não aparece (#210)', async () => {
    await entrar()
    mock.timers.enable({ apis: ['setTimeout'] })
    await falharAoOlhar(semResposta, 9, async () => {
      void tela?.atual.props.value.sair()
      await passar(3100)
      assert.equal(situacao(), 'deslogado')
    })
    assert.equal(inscrito, ENDERECO)
    assert.equal(await chegaUmAviso(), 0)
  })

  it('sair com o registro ainda a caminho e o navegador sem responder: o registro que chega depois não desfaz a saída (#210)', async () => {
    let registrou = () => {}
    respostas[REGISTRAR] = { status: 200, corpo: 'i-ficticia', depoisDe: new Promise<void>((r) => (registrou = r)) }
    await entrar()
    assert.equal(registros().length, 1)
    mock.timers.enable({ apis: ['setTimeout'] })
    await falharAoOlhar(semResposta, 9, async () => {
      void tela?.atual.props.value.sair()
      await passar(1000)
      registrou()
      await passar(2100)
      assert.equal(situacao(), 'deslogado')
    })
    assert.equal(inscrito, ENDERECO)
    assert.equal(await chegaUmAviso(), 0)
  })

  it('outra pessoa entra logo depois da saída com o navegador sem responder: a saída atrasada não esconde os avisos dela (#210)', async () => {
    // o navegador não responde nunca, ou responde depois de o banco registrar quem entrou
    for (const respondeTarde of [false, true]) {
      inscrito = ENDERECO
      await entrar()
      mock.timers.enable({ apis: ['setTimeout'] })
      const deVerdade = registro.pushManager.getSubscription
      const responder: (() => void)[] = []
      registro.pushManager.getSubscription = () => new Promise((r) => responder.push(() => r(inscricao(ENDERECO))))
      try {
        void tela?.atual.props.value.sair()
        await passar(3100)
        assert.equal(situacao(), 'deslogado')
      } finally {
        registro.pushManager.getSubscription = deVerdade
      }
      await entrarDeNovo('u-outra')
      await passar(500)
      assert.equal(registros().length, 1)
      assert.ok(inscrito)
      if (respondeTarde) for (const r of responder) r()
      await passar(4000)
      assert.ok(inscrito, 'a inscrição de quem entrou continua')
      assert.equal(await chegaUmAviso(), 1)
      mock.timers.reset()
      tela?.desmontar()
      m = await carregar()
    }
  })

  it('o navegador que nem diz qual é o service worker: parar, tirar e o cartão respondem (#210)', async () => {
    await entrar()
    const { serviceWorker } = navigator as unknown as { serviceWorker: { getRegistration: () => Promise<unknown> } }
    const deVerdade = serviceWorker.getRegistration
    mock.timers.enable({ apis: ['setTimeout'] })
    const disse: Record<string, unknown> = {}
    serviceWorker.getRegistration = semResposta
    try {
      void m.desativarNoAparelho('p-ficticia').then((r) => (disse.parar = r))
      void m.tirarAparelho('p-ficticia', { id: 'i-este', endpoint: ENDERECO }).then((r) => (disse.tirar = r))
      void m.estadoNoAparelho([]).catch(() => (disse.cartao = 'erro'))
      await passar(3100)
    } finally {
      serviceWorker.getRegistration = deVerdade
    }
    assert.deepEqual(disse, { parar: NAO_CONCLUIU, tirar: NAO_CONCLUIU, cartao: 'erro' })
  })

  it('"Receber" enquanto o navegador ainda termina o "Parar": diz que não deu certo e nada muda; depois, volta a receber (#210)', async () => {
    await entrar()
    let terminar = () => {}
    cancelarNoNavegador = () => new Promise((r) => (terminar = () => void aceitar().then(r)))
    mock.timers.enable({ apis: ['setTimeout'] })
    let parou: string | null | undefined
    void m.desativarNoAparelho('p-ficticia').then((r) => (parou = r))
    await passar(3100)
    assert.equal(parou, null)
    pedidos = []
    assert.deepEqual(await m.ativarNoAparelho('p-ficticia'), { estado: 'parado', erro: NAO_ATIVOU })
    assert.deepEqual(nomes(), [])
    assert.equal(await abrirOInicio(), false)
    terminar()
    await andar()
    assert.equal(inscrito, null)
    assert.equal((await m.ativarNoAparelho('p-ficticia')).estado, 'ativo')
    assert.equal(inscrito, `${ENDERECO}-de-novo`)
    assert.equal(await chegaUmAviso(), 1)
  })

  it('quem nunca ligou os avisos neste aparelho sai na hora, sem pedido a mais ao banco', async () => {
    permissao = 'default'
    inscrito = null
    await entrarESair()
    assert.equal(situacao(), 'deslogado')
    assert.deepEqual(nomes(), [SAIR])
    assert.equal(olhadas, 0)
  })

  it('os 30 dias neste aparelho acabaram: sai sozinho e desliga os avisos, como no "Sair"', async () => {
    await entrar(sessao(3600, 31))
    await andar()
    assert.equal(situacao(), 'deslogado')
    assert.equal(inscrito, null)
    assert.ok(nomes().indexOf(CANCELAR) >= 0 && nomes().indexOf(CANCELAR) < nomes().indexOf(SAIR), nomes().join(' → '))
    assert.ok(!nomes().includes(REGISTRAR), nomes().join(' → '))
    assert.equal(await entrarDeNovo(), true)
  })

  it('a sessão encerrada em outro lugar (o login não se renova mais): o navegador cancela a inscrição, sem chamar o banco', async () => {
    respostas[RENOVAR] = { status: 400, corpo: { code: 'refresh_token_not_found', error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' } }
    await entrar(sessao(-10))
    await andar()
    assert.equal(situacao(), 'deslogado')
    assert.equal(inscrito, null)
    assert.ok(!nomes().includes(CANCELAR))
    assert.equal(await entrarDeNovo(), true)
  })

  // o pior erro: a pessoa deixar de receber sem ter pedido (o login se renova sozinho de hora em hora)
  it('renovar o login, trocar a senha ou entrar em outra aba não é sair: os avisos continuam', async () => {
    respostas[RENOVAR] = { status: 200, corpo: sessao(3600) }
    await entrar(sessao(-10))
    assert.ok(nomes().includes(RENOVAR))
    assert.equal(situacao(), 'logado')
    assert.equal(inscrito, ENDERECO)

    const encerraram: string[] = []
    let evento = ''
    const parar = m.aoMudarSessao((_s, encerrou) => void (encerrou && encerraram.push(evento)))
    await andar()
    const { data } = await m.cliente().auth.getSession()
    for (evento of ['INITIAL_SESSION', 'SIGNED_IN', 'TOKEN_REFRESHED', 'USER_UPDATED', 'PASSWORD_RECOVERY', 'MFA_CHALLENGE_VERIFIED']) {
      await avisarDeOutraAba(evento, data.session)
      assert.equal(inscrito, ENDERECO, evento)
    }
    assert.deepEqual(encerraram, [])
    evento = 'SIGNED_OUT'
    await avisarDeOutraAba(evento, null)
    assert.deepEqual(encerraram, ['SIGNED_OUT'])
    parar()
  })

  it('a saída de outra aba avisada com atraso, com a pessoa já de volta: os avisos continuam', async () => {
    await entrar()
    const { data } = await m.cliente().auth.getSession()
    pedidos = []
    await avisarDeOutraAba('SIGNED_OUT', null)
    await avisarDeOutraAba('SIGNED_IN', data.session)
    assert.equal(situacao(), 'logado')
    assert.equal(inscrito, ENDERECO)
    assert.ok(!nomes().includes(CANCELAR))
  })

  it('abrir sem internet com o login por renovar não é sair: os avisos continuam', async () => {
    respostas[RENOVAR] = 'sem internet'
    mock.timers.enable({ apis: ['setTimeout', 'Date'], now: Date.now() })
    await entrar(sessao(-10))
    await passar(40_000)
    assert.ok(nomes().includes(RENOVAR))
    assert.equal(inscrito, ENDERECO)
  })

  it('sair e entrar de novo: quem não tinha parado volta a receber na hora, em qualquer tela, sem abrir o Início', async () => {
    await entrarESair()
    assert.equal(inscrito, null)
    assert.equal(await entrarDeNovo(), true)
    assert.equal(inscrito, `${ENDERECO}-de-novo`)
    assert.deepEqual(registros().map((p) => p.corpo.p_endpoint), [`${ENDERECO}-de-novo`])
    assert.match(registros()[0].token ?? '', /^Bearer .+\.assinatura$/)
    assert.equal(pedidosDePermissao, 0)
    // e quem abre o sistema já conectado também é conferido (a inscrição pode ter mudado)
    inscrito = null
    assert.equal(await abrirOSistema(), true)
  })

  // a conferência espera até 3 segundos o navegador terminar a saída de antes, e só então pede as preferências: a página de um
  // teste pedia no meio de outro, conforme a velocidade da máquina (#242)
  it('o pedido atrasado de uma página já fechada não entra na conta da que o teste abriu', async () => {
    globais.caches = { open: semResposta }
    mock.timers.enable({ apis: ['setTimeout'] })
    await entrar()
    assert.ok(!nomes().includes(PREFERENCIAS), 'a conferência espera')
    permissao = 'default'
    assert.equal(await abrirOSistema(), false)
    await passar(3000)
    // pode vir mais de um: o de um teste anterior também chega quando quer
    assert.ok(atrasados > 0, 'o pedido da página fechada chegou')
    assert.ok(!nomes().includes(PREFERENCIAS), nomes().join(' → '))
  })

  it('entrar nunca pede a permissão do navegador, nem inscreve quem não ligou os avisos', async () => {
    inscrito = null
    for (permissao of ['default', 'denied']) {
      assert.equal(await abrirOSistema(), false)
      assert.ok(!nomes().includes(PREFERENCIAS), 'sem pedido a mais ao banco')
    }
    // o navegador já deixa (outra pessoa usa este aparelho), mas esta nunca ligou os avisos dela
    permissao = 'granted'
    respostas[PREFERENCIAS] = { status: 200, corpo: { ...aparelhos().corpo, ativou_em: null } }
    assert.equal(await abrirOSistema(), false)
    assert.equal(inscrito, null)
    assert.equal(pedidosDePermissao, 0)
  })

  it('o Início não repete o pedido de quem acabou de entrar; se ele falhou, ou o navegador perdeu a inscrição, tenta de novo', async () => {
    inscrito = null
    const { segurada, devolver } = segurarAInscricao()
    try {
      await entrar()
      assert.equal(await abrirOInicio(), false)
      segurada.soltar()
      await andar()
      assert.equal(segurada.vezes, 1)
      assert.equal(registros().length, 1)
    } finally {
      devolver()
    }
    assert.equal(await abrirOInicio(), false)
    assert.deepEqual(nomes(), [PREFERENCIAS])
    inscrito = null
    assert.equal(await abrirOInicio(), true)

    for (const falhou of [PREFERENCIAS, REGISTRAR]) {
      const certa = respostas[falhou]
      respostas[falhou] = 'sem internet'
      await abrirOSistema()
      respostas[falhou] = certa
      assert.equal(await abrirOInicio(), true, falhou)
    }
  })

  it('outra pessoa entra por outra aba, sem o "Sair" passar por aqui: o aparelho passa a receber os avisos dela', async () => {
    await entrar()
    pedidos = []
    await avisarDeOutraAba('SIGNED_IN', sessao(3600, 0, 'u-outra'))
    assert.equal(registros().length, 1)
  })

  it('o navegador que dá erro quando a pessoa entra: nada quebra, e o Início tenta de novo', async () => {
    await semOlhar(entrar)
    assert.equal(situacao(), 'logado')
    assert.equal(registros().length, 0)
    assert.equal(await abrirOInicio(), true)
  })

  it('Meu perfil › Avisos logo depois de entrar espera o aparelho voltar a receber: não diz que ele está parado nem mostra a lista sem ele', async () => {
    inscrito = null
    const { segurada, devolver } = segurarAInscricao()
    try {
      await entrar()
      pedidos = []
      respostas[PREFERENCIAS] = aparelhos(['i-este', `${ENDERECO}-tardia`])
      const abrindo = abrirMeusAvisos()
      await andar()
      segurada.soltar()
      const avisos = await abrindo
      // a lista é lida depois de o banco guardar este aparelho
      assert.deepEqual(nomes(), [REGISTRAR, PREFERENCIAS])
      assert.deepEqual(textosDoAparelho(avisos.atual), ['Os avisos chegam neste aparelho, mesmo com o aplicativo fechado.'])
      avisos.desmontar()

      // o navegador que não responde: a tela espera no máximo 3 segundos, e mostra o botão de ligar
      inscrito = null
      await abrirOSistema()
      mock.timers.enable({ apis: ['setTimeout'] })
      const demorada = abrirMeusAvisos()
      await andar()
      await passar(3000)
      const outra = await demorada
      assert.deepEqual(textosDoAparelho(outra.atual), ['Os avisos estão ligados, mas este aparelho não está recebendo.'])
      outra.desmontar()
    } finally {
      devolver()
    }
  })

  it('o banco não aceita este aparelho: ninguém vê erro ao entrar; Meu perfil › Avisos diz que ele não recebe, e o botão diz o que fazer (#166)', async () => {
    const ENTRE_DE_NOVO = 'Entre de novo no sistema para receber os avisos neste aparelho.'
    const aceita = respostas[REGISTRAR]
    // a lista do banco, sem este aparelho
    respostas[PREFERENCIAS] = aparelhos(['i-celular', 'https://aparelho.invalid/celular'])
    respostas[REGISTRAR] = { status: 403, corpo: { code: '42501', message: ENTRE_DE_NOVO, details: null, hint: null } }
    await entrar()
    assert.equal(situacao(), 'logado')
    const avisos = await abrirMeusAvisos()
    const [mensagem] = achar(avisos.atual, (e) => 'sucesso' in e.props && 'erro' in e.props)
    assert.deepEqual([mensagem.props.sucesso, mensagem.props.erro], [undefined, undefined])
    assert.deepEqual(textosDoAparelho(avisos.atual), ['Os avisos estão ligados, mas este aparelho não está recebendo.'])
    avisos.desmontar()
    assert.equal((await tocar('Receber os avisos neste aparelho')).erro, ENTRE_DE_NOVO)

    // saiu e entrou de novo: volta a receber, e a tela mostra
    respostas[REGISTRAR] = aceita
    await tela?.atual.props.value.sair()
    await andar()
    assert.equal(await entrarDeNovo(), true)
    respostas[PREFERENCIAS] = aparelhos(['i-este', `${ENDERECO}-de-novo`])
    const depois = await abrirMeusAvisos()
    assert.deepEqual(textosDoAparelho(depois.atual), ['Os avisos chegam neste aparelho, mesmo com o aplicativo fechado.'])
    depois.desmontar()
  })

  it('a inscrição que o navegador demora a dar não fica com quem entrou depois', async () => {
    guardado?.set('comep-avisos-parados:p-outra', 'sim')
    inscrito = null
    const { segurada, devolver } = segurarAInscricao()
    try {
      await entrar()
      await abrirOInicio()
      assert.equal(segurada.vezes, 1)
      await trocarDePessoa('u-outra')
      segurada.soltar()
      await andar()
      assert.equal(situacao(), 'logado')
      assert.deepEqual(registros(), [])

      // o mesmo, com a sessão encerrada por fora do "Sair"
      inscrito = null
      await abrirOSistema()
      await m.cliente().auth.signOut({ scope: 'local' })
      await andar()
      await entrarDeNovo('u-outra')
      segurada.soltar()
      await andar()
      assert.deepEqual(registros(), [])

      // quem para de receber no meio do caminho continua parado
      inscrito = null
      await abrirOSistema()
      await m.desativarNoAparelho('p-ficticia')
      segurada.soltar()
      await andar()
      assert.deepEqual(registros(), [])
    } finally {
      devolver()
    }
  })

  it('a pessoa sai antes de o banco dizer se ela ligou os avisos: o navegador não é inscrito depois da saída', async () => {
    inscrito = null
    let responder = () => {}
    respostas[PREFERENCIAS] = { ...aparelhos(), depoisDe: new Promise((pronto) => (responder = pronto)) }
    await entrar()
    await tela?.atual.props.value.sair()
    responder()
    await andar()
    assert.equal(situacao(), 'deslogado')
    assert.equal(inscrito, null)
  })

  it('enquanto a pessoa sai, as telas sabem (o botão diz "Saindo…"), e só até a sessão terminar, mesmo sem resposta do servidor', async () => {
    await entrar()
    const saindo = () => tela?.atual.props.value.saindo
    assert.equal(saindo(), false)
    respostas[CANCELAR] = respostas[SAIR] = 'sem resposta'
    mock.timers.enable({ apis: ['setTimeout'] })
    void tela?.atual.props.value.sair()
    await andar()
    assert.equal(saindo(), true)
    await passar(3000)
    assert.deepEqual([situacao(), saindo()], ['deslogado', false])
    assert.equal(await entrarDeNovo(), true)
    assert.equal(saindo(), false)
  })

  it('a resposta atrasada do "Sair" não mexe em quem já entrou de novo: nem na conta, nem no "Saindo…" da saída seguinte (#164)', async () => {
    const nomeNaTela = () => {
      const estado = tela?.atual.props.value.estado
      return estado?.situacao === 'logado' && estado.conta?.tipo === 'ok' ? estado.conta.conta.pessoaId : null
    }
    await entrar()
    for (const usuario of ['u-ficticia', 'u-outra']) {
      let responder = () => {}
      respostas[SAIR] = { status: 204, corpo: null, depoisDe: new Promise((pronto) => (responder = pronto)) }
      const saida = tela?.atual.props.value.sair()
      await andar()
      assert.equal(situacao(), 'deslogado')
      await entrarDeNovo(usuario)
      responder()
      await saida
      await andar()
      assert.equal(nomeNaTela(), usuario.replace('u-', 'p-'))
    }

    // sai de novo, com a resposta da saída de antes ainda por chegar
    let responder = () => {}
    respostas[SAIR] = { status: 204, corpo: null, depoisDe: new Promise((pronto) => (responder = pronto)) }
    const primeira = tela?.atual.props.value.sair()
    await andar()
    await entrarDeNovo()
    respostas[CANCELAR] = 'sem resposta'
    mock.timers.enable({ apis: ['setTimeout'] })
    const segunda = tela?.atual.props.value.sair()
    await andar()
    responder()
    await primeira
    await andar()
    assert.equal(tela?.atual.props.value.saindo, true)
    await passar(3000)
    await segunda
    assert.deepEqual([situacao(), tela?.atual.props.value.saindo], ['deslogado', false])
  })

  it('quem sai e entra de novo vê a conta que o banco diz agora, e não a de antes de sair', async () => {
    await entrarESair()
    let responder = () => {}
    respostas[PESSOAS] = { status: 200, corpo: [{ id: 'p-ficticia', nome: 'Nome Novo', perfis_acesso: [] }], depoisDe: new Promise((pronto) => (responder = pronto)) }
    await m.entrarComEmail('ministro@exemplo.invalido', 'senha-ficticia')
    await andar()
    const conta = () => {
      const estado = tela?.atual.props.value.estado
      return estado?.situacao === 'logado' ? estado.conta : undefined
    }
    assert.equal(conta(), null)
    responder()
    await andar()
    assert.equal(conta()?.tipo, 'ok')
  })

  it('a saída que dá erro no aparelho: o botão volta, e a pessoa pode tentar de novo', async () => {
    await entrar()
    const auth = m.cliente().auth
    const deVerdade = auth.signOut
    auth.signOut = () => Promise.reject(new Error('o armazenamento falhou'))
    await assert.rejects(async () => tela?.atual.props.value.sair(), /o armazenamento falhou/)
    auth.signOut = deVerdade
    await andar()
    assert.deepEqual([situacao(), tela?.atual.props.value.saindo], ['logado', false])
    await tela?.atual.props.value.sair()
    await andar()
    assert.equal(situacao(), 'deslogado')
  })

  it('"Sair de todos os outros aparelhos": o banco tira os outros da lista na hora, e este continua recebendo', async () => {
    await entrar()
    respostas[PREFERENCIAS] = aparelhos(['i-celular', 'https://aparelho.invalid/celular'], ['i-este', ENDERECO], ['i-tablet', 'https://aparelho.invalid/tablet'])
    pedidos = []
    const tela = await sairDosOutros()
    assert.deepEqual(pedidos.filter((p) => p.caminho === CANCELAR).map((p) => p.corpo), [
      { p_endpoint: null, p_id: 'i-celular' },
      { p_endpoint: null, p_id: 'i-tablet' },
    ])
    assert.equal(nomes()[0], SAIR)
    assert.equal(inscrito, ENDERECO)
    assert.equal(situacao(), 'logado')
    assert.equal(tela.sucesso, 'Pronto: os outros aparelhos saíram. Este continua conectado.')
  })

  it('"Sair de todos os outros aparelhos" num aparelho que não recebe avisos: os da lista são todos dos outros', async () => {
    await entrar()
    inscrito = null
    respostas[PREFERENCIAS] = aparelhos(['i-celular', 'https://aparelho.invalid/celular'])
    pedidos = []
    await sairDosOutros()
    assert.deepEqual(pedidos.filter((p) => p.caminho === CANCELAR).map((p) => p.corpo.p_id), ['i-celular'])
  })

  it('os outros saíram, mas desligar os avisos deles falhou: a tela não diz que deu tudo certo', async () => {
    const SO_A_SAIDA = 'Os outros aparelhos saíram, mas não deu para desligar os avisos deles agora. Tente de novo em instantes.'
    await entrar()
    const outro = aparelhos(['i-celular', 'https://aparelho.invalid/celular'])
    // a lista não chega; a lista chega, mas o banco não desliga
    for (const [lista, cancelar] of [['sem internet', { status: 204, corpo: null }], [outro, 'sem internet']] as [Resposta, Resposta][]) {
      respostas[PREFERENCIAS] = lista
      respostas[CANCELAR] = cancelar
      assert.deepEqual(await sairDosOutros(), { sucesso: undefined, erro: SO_A_SAIDA })
    }
    // o navegador não diz qual é este aparelho: nenhum é desligado (este continua)
    respostas[PREFERENCIAS] = outro
    pedidos = []
    await semOlhar(async () => assert.deepEqual(await sairDosOutros(), { sucesso: undefined, erro: SO_A_SAIDA }))
    assert.ok(!nomes().includes(CANCELAR))
  })

  it('os outros aparelhos não saíram: a tela diz isso, e os avisos deles ficam como estavam', async () => {
    await entrar()
    respostas[PREFERENCIAS] = aparelhos(['i-celular', 'https://aparelho.invalid/celular'])
    respostas[SAIR] = 'sem internet'
    pedidos = []
    assert.equal((await sairDosOutros()).erro, 'Não foi possível sair dos outros aparelhos agora. Tente de novo em instantes.')
    assert.ok(!nomes().includes(CANCELAR))
  })

  it('"Parar de receber neste aparelho" dura: abrir o sistema não inscreve de novo; ativar volta a inscrever (#159)', async () => {
    await entrar()
    pedidos = []
    assert.equal((await tocar('Parar de receber neste aparelho')).sucesso, 'Este aparelho parou de receber os avisos. Eles continuam no sino.')
    // só este aparelho (pelo endereço dele): os outros da pessoa continuam
    assert.deepEqual(pedidos.filter((p) => p.caminho === CANCELAR).map((p) => p.corpo), [{ p_endpoint: ENDERECO, p_id: null }])
    assert.equal(await abrirOInicio(), false)
    assert.equal(await abrirOSistema(), false)
    assert.equal(inscrito, null)
    assert.equal((await tocar('Receber os avisos neste aparelho')).sucesso, 'Pronto: os avisos chegam neste aparelho, mesmo com o aplicativo fechado.')
    assert.ok(nomes().includes(REGISTRAR))
    // e a escolha de receber também dura: se o navegador perder a inscrição, abrir o sistema a refaz
    inscrito = null
    assert.equal(await abrirOSistema(), true)
  })

  it('parar com o navegador dando erro: a tela não fica travada, e a escolha vale (#159)', async () => {
    await entrar()
    cancelarNoNavegador = () => Promise.reject(new Error('o navegador recusou'))
    assert.ok((await tocar('Parar de receber neste aparelho')).sucesso)
    assert.equal(await abrirOSistema(), false)
  })

  it('parar sem internet: a tela mostra o erro, e a escolha vale do mesmo jeito (#159)', async () => {
    await entrar()
    respostas[CANCELAR] = 'sem internet'
    const mensagem = await tocar('Parar de receber neste aparelho')
    assert.ok(mensagem.erro && !mensagem.sucesso)
    assert.equal(inscrito, null)
    assert.equal(await abrirOInicio(), false)
    assert.equal(await abrirOSistema(), false)
  })

  it('quem parou e sai continua parado ao entrar de novo; outra pessoa no mesmo aparelho recebe os dela (#101 e #159)', async () => {
    await entrar()
    await tocar('Parar de receber neste aparelho')
    assert.equal(await trocarDePessoa('u-outra'), true)
    // a outra sai sem ter parado: ao voltar, recebe; quem parou, não
    assert.equal(await trocarDePessoa('u-ficticia'), false)
    assert.equal(await abrirOInicio(), false)
    assert.equal(inscrito, null)
    assert.equal(await trocarDePessoa('u-outra'), true)
  })

  it('"Tirar" da lista: se é este aparelho, é o mesmo que parar de receber nele; se é outro, este continua (#159)', async () => {
    const SAIU = 'O aparelho saiu da lista dos que recebem os avisos.'
    await entrar()
    respostas[PREFERENCIAS] = aparelhos(['i-celular', 'https://aparelho.invalid/celular'])
    assert.equal((await tocar('Tirar')).sucesso, SAIU)
    assert.deepEqual(pedidos.filter((p) => p.caminho === CANCELAR).map((p) => p.corpo), [{ p_endpoint: null, p_id: 'i-celular' }])
    assert.equal(inscrito, ENDERECO)
    assert.equal(await abrirOSistema(), true)
    // o navegador que não diz qual é este aparelho: até 22/12, o da lista saía só do banco, e a tela dizia que deu certo; se era
    // este, ele voltava sozinho ao abrir o sistema. Agora nada muda, e a tela diz que não deu certo
    pedidos = []
    for (const aparelho of [{ id: 'i-este', endpoint: ENDERECO }, { id: 'i-celular', endpoint: 'https://aparelho.invalid/celular' }]) {
      await semOlhar(async () => assert.equal(await m.tirarAparelho('p-ficticia', aparelho), NAO_CONCLUIU))
    }
    assert.ok(!nomes().includes(CANCELAR))
    respostas[PREFERENCIAS] = aparelhos(['i-este', ENDERECO])
    assert.equal((await tocar('Tirar')).sucesso, SAIU)
    assert.equal(inscrito, null)
    assert.equal(await abrirOInicio(), false)
    assert.equal(await abrirOSistema(), false)
  })

  it('com o armazenamento do aparelho bloqueado, parar, abrir o sistema e ativar continuam funcionando (#159)', async () => {
    await entrar()
    guardado = null
    assert.ok((await tocar('Parar de receber neste aparelho')).sucesso)
    assert.equal(inscrito, null)
    assert.equal(await abrirOInicio(), true)
    inscrito = null
    assert.ok((await tocar('Receber os avisos neste aparelho')).sucesso)
    assert.ok(inscrito)
  })
})
