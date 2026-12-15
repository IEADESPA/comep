// Os avisos NESTE aparelho ao sair do sistema (issue #101) e ao parar de receber (issue #159).
// Sair desliga os avisos deste aparelho: quem sai no computador da sede ou num celular
// emprestado não recebe mais ali os próprios avisos; os outros aparelhos da pessoa continuam. Sair nunca fica preso:
// sem internet, sem resposta do banco ou com o navegador dando erro, a pessoa sai do mesmo jeito. Parar de receber é uma
// escolha da pessoa naquele aparelho, e dura até ela ativar de novo: abrir o sistema não a desfaz. O teste roda o
// ProvedorSessao e o cliente do Supabase de verdade, com um servidor, um relógio e um navegador de mentira.
// Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import type * as AvisosNoAparelho from '../../src/estado/avisosNoAparelho.ts'
import type { entrarComEmail } from '../../src/dados/autenticacao.ts'
import { montar } from './apoio/montar.ts'
import type { montarGancho } from './apoio/reactDeMentira.ts'

type Modulo = typeof AvisosNoAparelho & {
  ProvedorSessao: (props: { children: null }) => { props: { value: ValorSessao } }
  MinhaSeguranca: (props: { trocarSenha: null }) => Elemento
  AtivarAvisos: (props: { pessoaId: string }) => Elemento | null
  PreferenciasDeAvisos: (props: { pessoaId: string; pastor: boolean }) => Elemento
  entrarComEmail: typeof entrarComEmail
  montarGancho: typeof montarGancho
}
/** Um elemento da tela, como o React o recebe. */
type Elemento = { type: unknown; props: Record<string, unknown> & { children?: unknown } }
type Pedido = { caminho: string; corpo: Record<string, unknown>; token: string | null }
type Resposta = { status: number; corpo: unknown } | 'sem internet' | 'sem resposta'

const DIA = 86_400
const CANCELAR = '/rest/v1/rpc/cancelar_inscricao_push'
const REGISTRAR = '/rest/v1/rpc/registrar_inscricao_push'
const PREFERENCIAS = '/rest/v1/rpc/minhas_preferencias_avisos'
const SAIR = '/auth/v1/logout'
const RENOVAR = '/auth/v1/token?refresh_token'
const ENDERECO = 'https://aparelho.invalid/este'

const base64 = (valor: unknown) => Buffer.from(JSON.stringify(valor)).toString('base64url')

/** A sessão que o servidor de mentira dá: o token vale por `validade` segundos, e a pessoa digitou a senha há `dias`. */
function sessao(validade: number, dias = 0, usuario = 'u-ficticio') {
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
  let pedidos: Pedido[] = []
  let respostas: Record<string, Resposta> = {}
  /** O navegador: a inscrição deste aparelho (null = não recebe), a permissão e o que cada passo faz. */
  let inscrito: string | null = null
  let permissao = 'granted'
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
    pushManager: {
      getSubscription: async () => (inscrito ? inscricao(inscrito) : null),
      subscribe: async () => inscricao((inscrito = `${ENDERECO}-de-novo`)),
    },
  }

  before(() => {
    const notificacao = { get permission() { return permissao } }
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
      pedidos.push({
        caminho,
        corpo: typeof init?.body === 'string' ? JSON.parse(init.body) : {},
        token: new Headers(init?.headers).get('authorization'),
      })
      const resposta = respostas[caminho] ?? { status: 404, corpo: { code: 'PGRST000', message: 'não previsto no teste' } }
      if (resposta === 'sem internet') return Promise.reject(new TypeError('Failed to fetch'))
      if (resposta === 'sem resposta') {
        return new Promise<Response>((_r, desistir) => init?.signal?.addEventListener('abort', () => desistir(init.signal?.reason)))
      }
      const semCorpo = resposta.status === 204
      return Promise.resolve(
        new Response(semCorpo ? null : JSON.stringify(resposta.corpo), { status: resposta.status, headers: { 'content-type': 'application/json' } }),
      )
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
    delete globais.Notification
    delete globais.window
    if (navegadorDeVerdade) Object.defineProperty(globalThis, 'navigator', navegadorDeVerdade)
    if (guardadoDeVerdade) Object.defineProperty(globalThis, 'localStorage', guardadoDeVerdade)
    else delete globais.localStorage
  })

  beforeEach(async () => {
    pedidos = []
    inscrito = ENDERECO
    permissao = 'granted'
    guardado = new Map()
    cancelarNoNavegador = async () => {
      inscrito = null
      return true
    }
    respostas = {
      '/auth/v1/token?password': { status: 200, corpo: sessao(3600) },
      '/rest/v1/pessoas': { status: 200, corpo: [] },
      [CANCELAR]: { status: 204, corpo: null },
      [REGISTRAR]: { status: 200, corpo: 'i-ficticia' },
      [SAIR]: { status: 204, corpo: null },
      [PREFERENCIAS]: aparelhos(),
    }
    // cada teste com o seu cliente (a sessão fica na memória dele)
    m = await montar<Modulo>(
      'sair-avisos',
      `export { ProvedorSessao } from './src/estado/ProvedorSessao'
       export * from './src/estado/avisosNoAparelho'
       export { MinhaSeguranca } from './src/telas/privacidade/Privacidade'
       export { AtivarAvisos, PreferenciasDeAvisos } from './src/telas/avisos/AvisosNoCelular'
       export { entrarComEmail } from './src/dados/autenticacao'
       export { montarGancho } from 'react'`,
      {
        VITE_SUPABASE_URL: 'https://exemplo.invalido',
        VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia',
        VITE_VAPID_PUBLICA: 'QUJD',
      },
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
  })
  afterEach(() => {
    tela?.desmontar()
    tela = null
    mock.timers.reset()
  })

  const andar = async () => {
    for (let i = 0; i < 20; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  const situacao = () => tela?.atual.props.value.estado.situacao
  const nomes = () => pedidos.map((p) => p.caminho)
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
  /** Abre o Início de quem ativou os avisos na conta (o AtivarAvisos dele): este aparelho foi inscrito de novo? */
  async function abrirOInicio(pessoaId = 'p-ficticia'): Promise<boolean> {
    pedidos = []
    const inicio = m.montarGancho(m.AtivarAvisos, { pessoaId })
    await andar()
    inicio.desmontar()
    assert.ok(nomes().includes(PREFERENCIAS))
    return nomes().includes(REGISTRAR)
  }
  /** Meu perfil › Avisos: toca no botão e devolve a mensagem que a tela mostra. */
  async function tocar(texto: string, pessoaId = 'p-ficticia') {
    const carregada = m.montarGancho(m.PreferenciasDeAvisos, { pessoaId, pastor: false })
    await andar()
    const { carga, children } = carregada.atual.props as { carga: { dados: unknown }; children: (dados: unknown) => Elemento }
    const dentro = children(carga.dados)
    const avisos = m.montarGancho(dentro.type as (props: unknown) => Elemento, dentro.props)
    await andar()
    const [botao] = achar(avisos.atual, (e) => e.type === 'button' && e.props.children === texto)
    assert.ok(botao, `a tela não mostra o botão "${texto}"`)
    ;(botao.props.onClick as () => void)()
    await andar()
    const [mensagem] = achar(avisos.atual, (e) => 'sucesso' in e.props && 'erro' in e.props)
    avisos.desmontar()
    carregada.desmontar()
    return { sucesso: mensagem.props.sucesso, erro: mensagem.props.erro }
  }
  /** Sai e entra com outro login no mesmo aparelho. */
  async function trocarDePessoa(usuario: string) {
    await tela?.atual.props.value.sair()
    await andar()
    respostas['/auth/v1/token?password'] = { status: 200, corpo: sessao(3600, 0, usuario) }
    assert.equal((await m.entrarComEmail('outro@exemplo.invalido', 'senha-ficticia')).erro, null)
    await andar()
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
  })

  it('a sessão encerrada em outro lugar (o login não se renova mais): o navegador cancela a inscrição, sem chamar o banco', async () => {
    respostas[RENOVAR] = { status: 400, corpo: { code: 'refresh_token_not_found', error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' } }
    await entrar(sessao(-10))
    await andar()
    assert.equal(situacao(), 'deslogado')
    assert.equal(inscrito, null)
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

  it('ao entrar de novo, quem tinha os avisos ligados volta a receber neste aparelho ao abrir o Início', async () => {
    await entrarESair()
    assert.equal((await m.entrarComEmail('ministro@exemplo.invalido', 'senha-ficticia')).erro, null)
    await andar()
    assert.equal(await abrirOInicio(), true)
    assert.equal(situacao(), 'logado')
    assert.equal(pedidos.find((p) => p.caminho === REGISTRAR)?.corpo.p_endpoint, `${ENDERECO}-de-novo`)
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
    const olhar = registro.pushManager.getSubscription
    registro.pushManager.getSubscription = () => Promise.reject(new Error('o navegador recusou'))
    pedidos = []
    try {
      assert.deepEqual(await sairDosOutros(), { sucesso: undefined, erro: SO_A_SAIDA })
    } finally {
      registro.pushManager.getSubscription = olhar
    }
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
    assert.equal(inscrito, null)
    assert.equal((await tocar('Receber os avisos neste aparelho')).sucesso, 'Pronto: os avisos chegam neste aparelho, mesmo com o aplicativo fechado.')
    assert.ok(nomes().includes(REGISTRAR))
    // e a escolha de receber também dura: se o navegador perder a inscrição, abrir o sistema a refaz
    inscrito = null
    assert.equal(await abrirOInicio(), true)
  })

  it('parar sem internet: a tela mostra o erro, e a escolha vale do mesmo jeito (#159)', async () => {
    await entrar()
    respostas[CANCELAR] = 'sem internet'
    const mensagem = await tocar('Parar de receber neste aparelho')
    assert.ok(mensagem.erro && !mensagem.sucesso)
    assert.equal(inscrito, null)
    assert.equal(await abrirOInicio(), false)
  })

  it('quem parou e sai continua parado ao entrar de novo; outra pessoa no mesmo aparelho recebe os dela (#101 e #159)', async () => {
    await entrar()
    await tocar('Parar de receber neste aparelho')
    await trocarDePessoa('u-outra')
    assert.equal(await abrirOInicio('p-outra'), true)
    // a outra sai sem ter parado: ao voltar, recebe; quem parou, não
    await trocarDePessoa('u-ficticio')
    assert.equal(inscrito, null)
    assert.equal(await abrirOInicio(), false)
    await trocarDePessoa('u-outra')
    assert.equal(await abrirOInicio('p-outra'), true)
  })

  it('"Tirar" da lista: se é este aparelho, é o mesmo que parar de receber nele; se é outro, este continua (#159)', async () => {
    const SAIU = 'O aparelho saiu da lista: ele não recebe mais os avisos.'
    await entrar()
    respostas[PREFERENCIAS] = aparelhos(['i-celular', 'https://aparelho.invalid/celular'])
    assert.equal((await tocar('Tirar')).sucesso, SAIU)
    assert.deepEqual(pedidos.filter((p) => p.caminho === CANCELAR).map((p) => p.corpo), [{ p_endpoint: null, p_id: 'i-celular' }])
    assert.equal(inscrito, ENDERECO)
    assert.equal(await abrirOInicio(), true)
    // o navegador que não diz qual é este aparelho: o outro sai da lista do mesmo jeito
    const olhar = registro.pushManager.getSubscription
    registro.pushManager.getSubscription = () => Promise.reject(new Error('o navegador recusou'))
    try {
      assert.equal(await m.tirarAparelho('p-ficticia', { id: 'i-celular', endpoint: 'https://aparelho.invalid/celular' }), null)
    } finally {
      registro.pushManager.getSubscription = olhar
    }
    respostas[PREFERENCIAS] = aparelhos(['i-este', ENDERECO])
    assert.equal((await tocar('Tirar')).sucesso, SAIU)
    assert.equal(inscrito, null)
    assert.equal(await abrirOInicio(), false)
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
