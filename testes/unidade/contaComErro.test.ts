// O cadastro de quem entrou que não chega (sem internet, ou o servidor não respondeu a tempo: o tempo limite de
// src/utilitarios/tempoLimite.ts). As telas mostram "Algo deu errado", a mensagem e o "Tentar de novo", e nunca a
// tela aberta, o "Sem acesso" de engano nem o "Carregando…" sem fim (portão do tempo limite, I-1, I-2 e m-6,
// 29/11/2026). Os testes montam as telas e o cliente de verdade (testes/unidade/apoio/montar.ts) e as desenham com o
// React, ou chamam o banco por um servidor de mentira. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import { createElement as h, type ComponentType, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { ITENS_MENU, podeVer } from '../../src/componentes/menu.ts'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import type { entrarComEmail } from '../../src/dados/autenticacao.ts'
import type { ResultadoConta } from '../../src/dados/perfis.ts'
import type { useEscolhas } from '../../src/estado/useEscolhas.ts'
import { mensagemDeErro, NAO_FOI_POSSIVEL } from '../../src/utilitarios/mensagemDeErro.ts'
import { tempoEsgotadoEm } from '../../src/utilitarios/tempoLimite.ts'
import { montar } from './apoio/montar.ts'
import type { montarGancho } from './apoio/reactDeMentira.ts'

const MENSAGEM = 'Não foi possível carregar o seu cadastro. Tente de novo em instantes.'

type Telas = {
  ContextoSessao: React.Context<ValorSessao | null>
  ExigePerfil: ComponentType<{ item: { caminho: string; perfis: readonly string[] }; children: ReactNode }>
  ExigeFuncao: ComponentType<{ caminho: string; children: ReactNode }>
  Inicio: ComponentType
  Modulos: ComponentType
  MeuPedido: ComponentType
  MeuPerfil: ComponentType
}

describe('as telas com o cadastro que não chegou', () => {
  let telas: Telas
  before(async () => {
    telas = await montar<Telas>(
      'telas-conta',
      `export { ContextoSessao } from './src/estado/contexto'
       export { ExigePerfil, ExigeFuncao } from './src/componentes/Rotas'
       export { Inicio } from './src/telas/inicio/Inicio'
       export { Modulos } from './src/telas/inicio/Modulos'
       export { MeuPedido } from './src/telas/pedido/MeuPedido'
       export { MeuPerfil } from './src/telas/portal/MeuPerfil'`,
    )
  })

  /** Desenha a tela com a sessão de quem entrou e a conta dada. */
  function desenhar(tela: ReactNode, conta: ResultadoConta | null): string {
    const valor: ValorSessao = {
      estado: { situacao: 'logado', sessao: { usuarioId: 'u-ficticio', email: 'secretaria@exemplo.invalido' } as never, conta },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => {},
    }
    return renderToStaticMarkup(h(MemoryRouter, null, h(telas.ContextoSessao.Provider, { value: valor }, tela)))
  }

  const comErro: ResultadoConta = { tipo: 'erro', mensagem: MENSAGEM }
  const secretaria: ResultadoConta = { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Irmã Fictícia', perfis: ['secretaria'], igrejasEmQueSouParte: [] } }
  const ministro: ResultadoConta = { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Pb. Fictício', perfis: ['ministro'], igrejasEmQueSouParte: [] } }

  /** O aviso com o "Tentar de novo", sem a tela, o "Sem acesso" nem o "Carregando…". */
  function mostraOErro(html: string, nome: string) {
    assert.match(html, /<h2>Algo deu errado<\/h2>/, `${nome}: o aviso`)
    assert.ok(html.includes(MENSAGEM), `${nome}: a mensagem`)
    assert.match(html, /<button[^>]*>Tentar de novo<\/button>/, `${nome}: o botão`)
    for (const errado of ['TELA ABERTA', 'Sem acesso', 'Carregando', 'Cadastro não encontrado']) {
      assert.ok(!html.includes(errado), `${nome}: não pode mostrar "${errado}"`)
    }
  }

  it('as telas dos módulos (ExigePerfil e ExigeFuncao): o erro, e não a tela nem o "Sem acesso"', () => {
    const item = { caminho: '/ministros', perfis: ['secretaria'] }
    mostraOErro(desenhar(h(telas.ExigePerfil, { item }, 'TELA ABERTA'), comErro), 'ExigePerfil')
    mostraOErro(desenhar(h(telas.ExigeFuncao, { caminho: '/configuracoes/termo' }, 'TELA ABERTA'), comErro), 'ExigeFuncao')
  })

  it('a aba Módulos, o Meu pedido e o Meu perfil: o erro com o "Tentar de novo"', () => {
    mostraOErro(desenhar(h(telas.Modulos), comErro), 'Modulos')
    mostraOErro(desenhar(h(telas.MeuPedido), comErro), 'MeuPedido')
    mostraOErro(desenhar(h(telas.MeuPerfil), comErro), 'MeuPerfil')
  })

  it('o resto continua como era: quem tem o perfil vê a tela; quem não tem, o "Sem acesso"; sem a conta ainda, o "Carregando…"', () => {
    const item = { caminho: '/ministros', perfis: ['secretaria'] }
    assert.equal(desenhar(h(telas.ExigePerfil, { item }, 'TELA ABERTA'), secretaria), 'TELA ABERTA')
    assert.match(desenhar(h(telas.ExigePerfil, { item }, 'TELA ABERTA'), ministro), /Sem acesso/)
    assert.match(desenhar(h(telas.ExigePerfil, { item }, 'TELA ABERTA'), { tipo: 'sem_cadastro' }), /Sem acesso/)
    assert.match(desenhar(h(telas.ExigePerfil, { item }, 'TELA ABERTA'), null), /Carregando/)
    assert.equal(desenhar(h(telas.ExigeFuncao, { caminho: '/configuracoes/termo' }, 'TELA ABERTA'), secretaria), 'TELA ABERTA')
    assert.match(desenhar(h(telas.ExigeFuncao, { caminho: '/configuracoes/termo' }, 'TELA ABERTA'), ministro), /Sem acesso/)
    // sem cadastro no Conselho, o Meu pedido e o Meu perfil continuam com o aviso de antes
    assert.match(desenhar(h(telas.MeuPedido), { tipo: 'sem_cadastro' }), /Cadastro não encontrado/)
    assert.match(desenhar(h(telas.MeuPerfil), { tipo: 'sem_cadastro' }), /Cadastro não encontrado/)
  })

  it('a aba Módulos do login sem cadastro: "Cadastro não encontrado", como no Início, e não o "Carregando…" sem fim (issue #179)', () => {
    const semCadastro: ResultadoConta = { tipo: 'sem_cadastro' }
    const html = desenhar(h(telas.Modulos), semCadastro)
    assert.ok(!html.includes('Carregando'), html)
    assert.ok(html.includes('Cadastro não encontrado') && html.includes('secretaria@exemplo.invalido'), html)
    assert.equal(html, desenhar(h(telas.Inicio), semCadastro))
    // enquanto a conta não chega, o "Carregando…" continua
    assert.match(desenhar(h(telas.Modulos), null), /Carregando/)
  })
})

describe('o cadastro de novo, com a pessoa já na tela: a busca que falha (issue #181)', () => {
  const fetchDeVerdade = globalThis.fetch
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })

  const montarASessao = () =>
    montar<{
      ProvedorSessao: (props: { children: null }) => { props: { value: ValorSessao } }
      entrarComEmail: typeof entrarComEmail
      useEscolhas: typeof useEscolhas
      montarGancho: typeof montarGancho
    }>(
      'conta-de-novo',
      `export { ProvedorSessao } from './src/estado/ProvedorSessao'
       export { entrarComEmail } from './src/dados/autenticacao'
       export { useEscolhas } from './src/estado/useEscolhas'
       export { montarGancho } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
  const loginDe = (id: string) => ({
    access_token: 'a.e30.a',
    refresh_token: 'r',
    token_type: 'bearer',
    expires_in: 3600,
    user: { id, email: 'ministro@exemplo.invalido', aud: 'authenticated', app_metadata: {}, user_metadata: {} },
  })
  const andar = async () => {
    for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }

  it('entrou outra pessoa no mesmo aparelho: a escolha que esperava a vez não vai com o login dela (#181)', async () => {
    const m = await montarASessao()
    let quem = 'u-ficticio'
    globalThis.fetch = (async (endereco: RequestInfo | URL) =>
      Response.json(new URL(String(endereco)).pathname === '/auth/v1/token' ? loginDe(quem) : [])) as typeof fetch
    const tela = m.montarGancho(m.ProvedorSessao, { children: null })
    await m.entrarComEmail('ministro@exemplo.invalido', 'senha-ficticia')
    await andar()
    const enviadas: object[] = []
    const responder: (() => void)[] = []
    const gravar = (mudanca: object) => {
      enviadas.push(mudanca)
      return new Promise<{ dados: null; erro: null }>((chegou) => responder.push(() => chegou({ dados: null, erro: null })))
    }
    const escolhas = m.montarGancho(m.useEscolhas, 'privacidade', { whatsapp: true, aniversario: true }, { gravar, recarregar: () => {}, guardou: 'Escolha guardada.' })
    void escolhas.atual.escolher({ whatsapp: false })
    void escolhas.atual.escolher({ aniversario: false })
    await andar()
    assert.deepEqual(enviadas, [{ whatsapp: false }], 'uma por vez')
    escolhas.desmontar()
    quem = 'u-outra'
    await m.entrarComEmail('outra@exemplo.invalido', 'senha-ficticia')
    await andar()
    responder[0]()
    await andar()
    assert.deepEqual(enviadas, [{ whatsapp: false }])
    tela.desmontar()
  })

  it('depois de salvar em Meu perfil, a tela fica como estava; no pedido aprovado, vira o erro com o "Tentar de novo"', async () => {
    const m = await montarASessao()
    let nome = 'Pb. Fictício'
    let falhando = false
    let falhas = 0
    globalThis.fetch = (async (endereco: RequestInfo | URL) => {
      const caminho = new URL(String(endereco)).pathname
      if (caminho === '/auth/v1/token') return Response.json(loginDe('u-ficticio'))
      if (falhando) {
        falhas += 1
        return Response.json({ code: 'XX000', message: 'falha de mentira' }, { status: 500 })
      }
      return Response.json(caminho === '/rest/v1/pessoas' ? [{ id: 'p-ficticia', nome, perfis_acesso: [] }] : [])
    }) as typeof fetch

    const tela = m.montarGancho(m.ProvedorSessao, { children: null })
    const naTela = () => tela.atual.props.value
    const conta = () => {
      const { estado } = naTela()
      const resultado = estado.situacao === 'logado' ? estado.conta : null
      return resultado?.tipo === 'ok' ? resultado.conta.nome : resultado?.tipo
    }
    await m.entrarComEmail('ministro@exemplo.invalido', 'senha-ficticia')
    await andar()
    assert.equal(conta(), 'Pb. Fictício')

    falhando = true
    naTela().recarregarConta({ manterNaFalha: true })
    await andar()
    assert.ok(falhas > 0, 'a busca de novo saiu, e falhou')
    assert.equal(conta(), 'Pb. Fictício', 'a mensagem de "salvo" sumiria com a tela')
    naTela().recarregarConta()
    await andar()
    assert.equal(conta(), 'erro', 'quem acabou de ser aprovado precisa do "Tentar de novo"')

    falhando = false
    nome = 'Pr. Fictício'
    naTela().recarregarConta({ manterNaFalha: true })
    await andar()
    assert.equal(conta(), 'Pr. Fictício')
    tela.desmontar()
  })
})

/** O pedaço do cliente do aplicativo que o teste usa (o tipo do Supabase só se importa em src/dados). */
type ClienteDoAplicativo = {
  auth: { getSession: () => Promise<unknown> }
  from: (tabela: string) => { select: (colunas: string) => PromiseLike<{ error: { message: string } | null }> }
  rpc: (funcao: string) => PromiseLike<{ error: { code?: string; message: string } | null }>
}

type Dados = {
  buscarMinhaConta: (usuarioId: string) => Promise<ResultadoConta>
  cliente: () => ClienteDoAplicativo
  criarLogin: (email: string, senha: string, extras: { nome?: string; codigoAcesso?: string }) => Promise<{ dados: null; erro: string | null }>
  redefinirSenha: (email: string, codigo: string, senha: string) => Promise<{ dados: null; erro: string | null }>
  aceitarTermo: (dados: {
    termoId: string
    aparelho: string
    dadoSensivel: boolean
    receberWhatsapp: boolean | null
    aparecerAniversariantes: boolean | null
  }) => Promise<{ dados: null; erro: string | null }>
  adiarTermo: (termoId: string) => Promise<{ dados: string | null; erro: string | null }>
}

/** O que o servidor de mentira faz com cada pedido: responde (status e corpo), falha (sem internet) ou fica sem resposta. */
type Resposta = { status: number; corpo: unknown } | { falha: Error } | 'sem resposta'

describe('com o cliente do aplicativo e um servidor de mentira: a conta de quem entrou, as leituras e o login', () => {
  let dados: Dados
  const fetchDeVerdade = globalThis.fetch
  let respostas: Record<string, Resposta> = {}
  /** Os caminhos que chegaram ao servidor de mentira, na ordem. */
  let pedidos: string[] = []

  before(async () => {
    dados = await montar<Dados>(
      'dados-conta',
      `export { buscarMinhaConta } from './src/dados/perfis'
       export { cliente } from './src/dados/cliente'
       export { criarLogin, redefinirSenha } from './src/dados/codigos'
       export { aceitarTermo, adiarTermo } from './src/dados/privacidade'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
    )
    // o servidor de mentira: o cliente do aplicativo chama o fetch global a cada pedido
    globalThis.fetch = ((endereco: RequestInfo | URL, init?: RequestInit) => {
      const caminho = new URL(String(endereco)).pathname
      pedidos.push(caminho)
      const resposta = respostas[caminho] ?? { status: 404, corpo: { code: 'PGRST000', message: 'não previsto no teste' } }
      if (resposta === 'sem resposta') {
        return new Promise<Response>((_r, desistir) => init?.signal?.addEventListener('abort', () => desistir(init.signal?.reason)))
      }
      if ('falha' in resposta) return Promise.reject(resposta.falha)
      return Promise.resolve(new Response(JSON.stringify(resposta.corpo), { status: resposta.status, headers: { 'content-type': 'application/json' } }))
    }) as typeof fetch
    // a entrada termina de se preparar antes do relógio de mentira (sem sessão guardada: nenhum pedido)
    await dados.cliente().auth.getSession()
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(() => {
    pedidos = []
    respostas = {
      '/rest/v1/pessoas': { status: 200, corpo: [{ id: 'p-ficticia', nome: 'Irmã Fictícia', perfis_acesso: [{ perfil: 'secretaria' }] }] },
      // a função já soma os dados à mão e os do cargo
      '/rest/v1/rpc/meus_perfis': { status: 200, corpo: ['presidencia', 'secretaria'] },
      '/rest/v1/rpc/minhas_igrejas_para_editar': { status: 200, corpo: [{ papel: 'secretario' }] },
      // a tesouraria da igreja (rodada 43, R1): o acesso "Recibos" que quem preside deu
      '/rest/v1/rpc/minhas_igrejas_dos_recibos': { status: 200, corpo: [{ papel: 'recibos' }] },
      '/rest/v1/rpc/igrejas_em_que_sou_parte': { status: 200, corpo: [] },
      '/rest/v1/rpc/minha_digital': { status: 200, corpo: { ligada: false } },
    }
    mock.timers.enable({ apis: ['setTimeout'] })
  })
  afterEach(() => mock.timers.reset())

  const andar = () => new Promise<void>((pronto) => setImmediate(pronto))
  async function passar(ms: number) {
    for (let i = 0; i < 5; i++) await andar()
    mock.timers.tick(ms)
    for (let i = 0; i < 5; i++) await andar()
  }
  /**
   * Espera o pedido chegar ao servidor de mentira antes de o relógio andar: o login (PKCE) calcula o código no
   * `crypto.subtle`, fora da fila de promessas, e na máquina carregada o pedido sai mais tarde.
   */
  async function chegou(caminho: string) {
    for (let i = 0; i < 10_000 && !pedidos.includes(caminho); i++) await andar()
    assert.ok(pedidos.includes(caminho), `o pedido ${caminho} não saiu`)
  }

  it('tudo chegou: os perfis à mão, os do mandato e o da igreja', async () => {
    const conta = await dados.buscarMinhaConta('u-ficticio')
    assert.equal(conta.tipo, 'ok')
    assert.deepEqual(conta.tipo === 'ok' && [...conta.conta.perfis].sort(), ['presidencia', 'secretaria', 'secretario_igreja', 'tesouraria_igreja'])
  })

  it('o perfil que venceu some da conta na hora: valem os que o banco diz, e não os da tabela (#102)', async () => {
    respostas['/rest/v1/rpc/meus_perfis'] = { status: 200, corpo: ['ministro'] }
    const conta = await dados.buscarMinhaConta('u-ficticio')
    assert.deepEqual(conta.tipo === 'ok' && [...conta.conta.perfis].sort(), ['ministro', 'secretario_igreja', 'tesouraria_igreja'])
  })

  it('quem preside igreja suspensa há mais de 30 dias continua a ver "Minha igreja" e os recibos: o banco não dá o perfil, a tabela tem', async () => {
    respostas['/rest/v1/pessoas'] = { status: 200, corpo: [{ id: 'p-ficticia', nome: 'Pr. Fictício', perfis_acesso: [{ perfil: 'ministro' }, { perfil: 'presidente_igreja' }, { perfil: 'secretaria' }] }] }
    respostas['/rest/v1/rpc/meus_perfis'] = { status: 200, corpo: ['ministro'] }
    respostas['/rest/v1/rpc/minhas_igrejas_para_editar'] = { status: 200, corpo: [] }
    respostas['/rest/v1/rpc/minhas_igrejas_dos_recibos'] = { status: 200, corpo: [{ papel: 'preside' }] }
    const conta = await dados.buscarMinhaConta('u-ficticio')
    const perfis = conta.tipo === 'ok' ? conta.conta.perfis : []
    assert.deepEqual([...perfis].sort(), ['ministro', 'presidente_igreja'])
    assert.ok(podeVer(ITENS_MENU.find((i) => i.caminho === '/minha-igreja')!, perfis))
  })

  it('quem preside a igreja não ganha o perfil da tesouraria da igreja (ele já é presidente de igreja)', async () => {
    respostas['/rest/v1/rpc/minhas_igrejas_dos_recibos'] = { status: 200, corpo: [{ papel: 'preside' }] }
    const conta = await dados.buscarMinhaConta('u-ficticio')
    assert.deepEqual(conta.tipo === 'ok' && [...conta.conta.perfis].sort(), ['presidencia', 'secretaria', 'secretario_igreja'])
  })

  it('as igrejas em que a pessoa é parte no pagamento vão na conta (#173); se a busca falha, a conta fica em erro', async () => {
    respostas['/rest/v1/rpc/igrejas_em_que_sou_parte'] = { status: 200, corpo: ['i-presido', 'i-recibos'] }
    const conta = await dados.buscarMinhaConta('u-ficticio')
    assert.deepEqual(conta.tipo === 'ok' && conta.conta.igrejasEmQueSouParte, ['i-presido', 'i-recibos'])
    respostas['/rest/v1/rpc/igrejas_em_que_sou_parte'] = { status: 500, corpo: { code: 'XX000', message: 'falha de mentira' } }
    assert.deepEqual(await dados.buscarMinhaConta('u-ficticio'), { tipo: 'erro', mensagem: MENSAGEM })
  })

  it('as igrejas dos recibos falharam: a conta fica em erro', async () => {
    respostas['/rest/v1/rpc/minhas_igrejas_dos_recibos'] = { status: 500, corpo: { code: 'XX000', message: 'falha de mentira' } }
    assert.deepEqual(await dados.buscarMinhaConta('u-ficticio'), { tipo: 'erro', mensagem: MENSAGEM })
  })

  it('os perfis do mandato não chegaram a tempo (20 s: a função só lê): a conta fica em erro, e não "ok" com perfis a menos', async () => {
    respostas['/rest/v1/rpc/meus_perfis'] = 'sem resposta'
    let conta: ResultadoConta | null = null
    void dados.buscarMinhaConta('u-ficticio').then((c) => (conta = c))
    await chegou('/rest/v1/rpc/meus_perfis')
    await passar(19_999)
    assert.equal(conta, null)
    await passar(1)
    assert.deepEqual(conta, { tipo: 'erro', mensagem: MENSAGEM })
  })

  it('as igrejas para editar falharam: a conta fica em erro', async () => {
    respostas['/rest/v1/rpc/minhas_igrejas_para_editar'] = { status: 500, corpo: { code: 'XX000', message: 'falha de mentira' } }
    assert.deepEqual(await dados.buscarMinhaConta('u-ficticio'), { tipo: 'erro', mensagem: MENSAGEM })
  })

  it('o banco antigo, sem as funções: ficam os perfis à mão (como antes)', async () => {
    const semFuncao = { status: 404, corpo: { code: 'PGRST202', message: 'Could not find the function' } }
    respostas['/rest/v1/rpc/meus_perfis'] = semFuncao
    respostas['/rest/v1/rpc/minhas_igrejas_para_editar'] = semFuncao
    respostas['/rest/v1/rpc/minhas_igrejas_dos_recibos'] = semFuncao
    respostas['/rest/v1/rpc/igrejas_em_que_sou_parte'] = semFuncao
    respostas['/rest/v1/rpc/minha_digital'] = semFuncao
    const conta = await dados.buscarMinhaConta('u-ficticio')
    assert.deepEqual(conta.tipo === 'ok' && conta.conta.perfis, ['secretaria'])
    assert.deepEqual(conta.tipo === 'ok' && conta.conta.igrejasEmQueSouParte, [])
  })

  it('a leitura por função do banco num botão (baixar os meus dados) desiste em 20 s com o "Tente de novo", e não com o "Pode ter sido gravado"', async () => {
    respostas['/rest/v1/rpc/meus_dados'] = 'sem resposta'
    let erro: { code?: string; message: string } | null | undefined
    void Promise.resolve(dados.cliente().rpc('meus_dados')).then((r) => (erro = r.error))
    await chegou('/rest/v1/rpc/meus_dados')
    await passar(19_999)
    assert.equal(erro, undefined)
    await passar(1)
    assert.ok(erro, 'desistiu aos 20 s')
    assert.equal(mensagemDeErro(erro), NAO_FOI_POSSIVEL)
  })

  it('o primeiro acesso: o código que não foi conferido a tempo pede para tentar de novo (nada foi gravado)', async () => {
    respostas['/rest/v1/rpc/conferir_codigo_acesso'] = 'sem resposta'
    let erro: string | null | undefined
    void dados.criarLogin('ministro@exemplo.invalido', 'senhaFicticia1', { codigoAcesso: 'ABC-123' }).then((r) => (erro = r.erro))
    await chegou('/rest/v1/rpc/conferir_codigo_acesso')
    await passar(20_000)
    assert.equal(erro, NAO_FOI_POSSIVEL)
  })

  it('a criação do login que não respondeu a tempo avisa que o login pode ter sido criado (R-2)', async () => {
    respostas['/rest/v1/rpc/conferir_codigo_acesso'] = { status: 200, corpo: true }
    respostas['/auth/v1/signup'] = 'sem resposta'
    let erro: string | null | undefined
    void dados.criarLogin('ministro@exemplo.invalido', 'senhaFicticia1', { codigoAcesso: 'ABC-123' }).then((r) => (erro = r.erro))
    await chegou('/auth/v1/signup')
    await passar(29_999)
    assert.equal(erro, undefined)
    await passar(1)
    assert.match(erro ?? '', /O login pode ter sido criado: tente entrar com o e-mail e a senha antes de pedir um código novo/)
  })

  it('o login do pedido de associação (sem código) que não respondeu a tempo: o mesmo aviso, sem falar em código', async () => {
    respostas['/auth/v1/signup'] = 'sem resposta'
    let erro: string | null | undefined
    void dados.criarLogin('visitante@exemplo.invalido', 'senhaFicticia1', { nome: 'Pr. Fictício' }).then((r) => (erro = r.erro))
    await chegou('/auth/v1/signup')
    await passar(30_000)
    assert.equal(erro, 'Não tivemos resposta a tempo. O login pode ter sido criado: tente entrar com o e-mail e a senha antes de criar de novo.')
  })

  it('a criação do login: o Safari antigo (o cancelado sem a marca) avisa o mesmo; sem internet e o e-mail repetido, como antes', async () => {
    const criar = async () => (await dados.criarLogin('visitante@exemplo.invalido', 'senhaFicticia1', {})).erro
    respostas['/auth/v1/signup'] = { falha: new DOMException('The operation was aborted.', 'AbortError') }
    assert.match((await criar()) ?? '', /O login pode ter sido criado/)
    respostas['/auth/v1/signup'] = { falha: new TypeError('Failed to fetch') }
    assert.equal(await criar(), 'Não foi possível criar o login agora. Verifique a internet e tente de novo.')
    respostas['/auth/v1/signup'] = { status: 422, corpo: { error_code: 'user_already_exists', msg: 'User already registered' } }
    assert.equal(await criar(), 'Este e-mail já tem login. Use "Entrar" ou, se esqueceu a senha, peça um código à secretaria.')
  })

  it('a troca da senha com o código que não respondeu a tempo avisa que a senha pode ter sido trocada', async () => {
    const TROCADA = 'Não tivemos resposta a tempo. A senha pode ter sido trocada: tente entrar com a senha nova antes de pedir um código novo.'
    respostas['/rest/v1/rpc/redefinir_senha_com_codigo'] = 'sem resposta'
    let erro: string | null | undefined
    void dados.redefinirSenha('ministro@exemplo.invalido', 'ABC-123', 'senhaFicticia2').then((r) => (erro = r.erro))
    await chegou('/rest/v1/rpc/redefinir_senha_com_codigo')
    await passar(29_999)
    assert.equal(erro, undefined)
    await passar(1)
    assert.equal(erro, TROCADA)
    // o Safari antigo (o cancelado sem a marca): o mesmo aviso
    const trocar = async () => (await dados.redefinirSenha('ministro@exemplo.invalido', 'ABC-123', 'senhaFicticia2')).erro
    respostas['/rest/v1/rpc/redefinir_senha_com_codigo'] = { falha: new DOMException('The operation was aborted.', 'AbortError') }
    assert.equal(await trocar(), TROCADA)
    // a recusa do banco e o sem internet continuam como antes
    respostas['/rest/v1/rpc/redefinir_senha_com_codigo'] = { status: 400, corpo: { code: 'P0001', message: 'Código inválido, vencido ou já usado.' } }
    assert.equal(await trocar(), 'Código inválido, vencido ou já usado.')
    respostas['/rest/v1/rpc/redefinir_senha_com_codigo'] = { falha: new TypeError('Failed to fetch') }
    assert.doesNotMatch((await trocar()) ?? '', /pode ter sido trocada/)
  })

  // O Termo na reunião de 14/12 (reconferência do tempo limite, M-1, 08/12/2026): o aceite que não respondeu a tempo
  // pode ter sido gravado. A tela do Termo não tem lista para conferir; o segundo toque, com o aceite já gravado, ouve
  // do banco "Você já aceitou esta versão do termo." (20261121120000_termo_privacidade.sql), e isso é o aceite.
  const ACEITE = { termoId: 't-ficticio', aparelho: 'Celular · Chrome', dadoSensivel: true, receberWhatsapp: null, aparecerAniversariantes: null }
  const ACEITE_SEM_RESPOSTA = 'Não tivemos resposta a tempo. Toque em "Aceitar e continuar" de novo: se o aceite já tiver sido gravado, você entra.'

  it('o aceite do Termo que não respondeu a tempo pede o toque de novo, e não o "confira na lista" (na tela do Termo não há lista)', async () => {
    respostas['/rest/v1/rpc/aceitar_termo'] = 'sem resposta'
    let erro: string | null | undefined
    void dados.aceitarTermo(ACEITE).then((r) => (erro = r.erro))
    await chegou('/rest/v1/rpc/aceitar_termo')
    await passar(29_999)
    assert.equal(erro, undefined)
    await passar(1)
    assert.equal(erro, ACEITE_SEM_RESPOSTA)
    // o Safari antigo (o cancelado sem a marca): o mesmo aviso
    respostas['/rest/v1/rpc/aceitar_termo'] = { falha: new DOMException('The operation was aborted.', 'AbortError') }
    assert.equal((await dados.aceitarTermo(ACEITE)).erro, ACEITE_SEM_RESPOSTA)
  })

  it('o segundo toque com o aceite já gravado ("Você já aceitou esta versão do termo.") é o aceite: a pessoa entra', async () => {
    respostas['/rest/v1/rpc/aceitar_termo'] = { status: 400, corpo: { code: 'P0001', message: 'Você já aceitou esta versão do termo.' } }
    assert.deepEqual(await dados.aceitarTermo(ACEITE), { dados: null, erro: null })
    // as outras recusas do banco e o sem internet continuam como antes
    const recusa = 'Para aceitar, marque também o uso do dado sensível sobre a sua fé (LGPD, art. 11, I).'
    respostas['/rest/v1/rpc/aceitar_termo'] = { status: 400, corpo: { code: 'P0001', message: recusa } }
    assert.equal((await dados.aceitarTermo({ ...ACEITE, dadoSensivel: false })).erro, recusa)
    respostas['/rest/v1/rpc/aceitar_termo'] = { status: 400, corpo: { code: 'P0001', message: 'Versão do termo não encontrada.' } }
    assert.equal((await dados.aceitarTermo(ACEITE)).erro, 'Versão do termo não encontrada.')
    respostas['/rest/v1/rpc/aceitar_termo'] = { falha: new TypeError('Failed to fetch') }
    const semInternet = (await dados.aceitarTermo(ACEITE)).erro
    assert.ok(semInternet)
    assert.notEqual(semInternet, ACEITE_SEM_RESPOSTA)
  })

  it('o "Agora não" do Termo que não respondeu a tempo pede o toque de novo (o adiamento não se repete no banco)', async () => {
    const ADIAMENTO_SEM_RESPOSTA = 'Não tivemos resposta a tempo. Toque em "Agora não" de novo.'
    respostas['/rest/v1/rpc/adiar_termo'] = 'sem resposta'
    let erro: string | null | undefined
    void dados.adiarTermo('t-ficticio').then((r) => (erro = r.erro))
    await chegou('/rest/v1/rpc/adiar_termo')
    await passar(29_999)
    assert.equal(erro, undefined)
    await passar(1)
    assert.equal(erro, ADIAMENTO_SEM_RESPOSTA)
    // a recusa do banco continua como antes
    respostas['/rest/v1/rpc/adiar_termo'] = { status: 400, corpo: { code: 'P0001', message: 'Não há termo a adiar.' } }
    assert.equal((await dados.adiarTermo('t-ficticio')).erro, 'Não há termo a adiar.')
  })

  it('o cliente do aplicativo tem o tempo limite: a lista que não responde desiste em 20 s', async () => {
    respostas['/rest/v1/igrejas'] = 'sem resposta'
    let erro: { message: string } | null | undefined
    void Promise.resolve(dados.cliente().from('igrejas').select('id')).then((r) => (erro = r.error))
    await chegou('/rest/v1/igrejas')
    await passar(19_999)
    assert.equal(erro, undefined)
    await passar(1)
    assert.equal(tempoEsgotadoEm(erro?.message ?? ''), 'leitura')
  })
})
