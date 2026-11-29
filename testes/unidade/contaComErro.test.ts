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
import type { ValorSessao } from '../../src/estado/contexto.ts'
import type { ResultadoConta } from '../../src/dados/perfis.ts'
import { tempoEsgotadoEm } from '../../src/utilitarios/tempoLimite.ts'
import { montar } from './apoio/montar.ts'

const MENSAGEM = 'Não foi possível carregar o seu cadastro. Tente de novo em instantes.'

type Telas = {
  ContextoSessao: React.Context<ValorSessao | null>
  ExigePerfil: ComponentType<{ item: { caminho: string; perfis: readonly string[] }; children: ReactNode }>
  ExigeFuncao: ComponentType<{ caminho: string; children: ReactNode }>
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
      recarregarConta: () => {},
    }
    return renderToStaticMarkup(h(MemoryRouter, null, h(telas.ContextoSessao.Provider, { value: valor }, tela)))
  }

  const comErro: ResultadoConta = { tipo: 'erro', mensagem: MENSAGEM }
  const secretaria: ResultadoConta = { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Irmã Fictícia', perfis: ['secretaria'] } }
  const ministro: ResultadoConta = { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Pb. Fictício', perfis: ['ministro'] } }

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
})

/** O pedaço do cliente do aplicativo que o teste usa (o tipo do Supabase só se importa em src/dados). */
type ClienteDoAplicativo = {
  auth: { getSession: () => Promise<unknown> }
  from: (tabela: string) => { select: (colunas: string) => PromiseLike<{ error: { message: string } | null }> }
}

type Dados = {
  buscarMinhaConta: (usuarioId: string) => Promise<ResultadoConta>
  cliente: () => ClienteDoAplicativo
}

/** O que o servidor de mentira faz com cada pedido: responde (status e corpo) ou fica sem resposta. */
type Resposta = { status: number; corpo: unknown } | 'sem resposta'

describe('a conta de quem entrou (src/dados/perfis.ts), com o cliente do aplicativo', () => {
  let dados: Dados
  const fetchDeVerdade = globalThis.fetch
  let respostas: Record<string, Resposta> = {}

  before(async () => {
    dados = await montar<Dados>(
      'dados-conta',
      `export { buscarMinhaConta } from './src/dados/perfis'
       export { cliente } from './src/dados/cliente'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
    )
    // o servidor de mentira: o cliente do aplicativo chama o fetch global a cada pedido
    globalThis.fetch = ((endereco: RequestInfo | URL, init?: RequestInit) => {
      const caminho = new URL(String(endereco)).pathname
      const resposta = respostas[caminho] ?? { status: 404, corpo: { code: 'PGRST000', message: 'não previsto no teste' } }
      if (resposta === 'sem resposta') {
        return new Promise<Response>((_r, desistir) => init?.signal?.addEventListener('abort', () => desistir(init.signal?.reason)))
      }
      return Promise.resolve(new Response(JSON.stringify(resposta.corpo), { status: resposta.status, headers: { 'content-type': 'application/json' } }))
    }) as typeof fetch
    // a entrada termina de se preparar antes do relógio de mentira (sem sessão guardada: nenhum pedido)
    await dados.cliente().auth.getSession()
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(() => {
    respostas = {
      '/rest/v1/pessoas': { status: 200, corpo: [{ id: 'p-ficticia', nome: 'Irmã Fictícia', perfis_acesso: [{ perfil: 'secretaria' }] }] },
      '/rest/v1/rpc/meus_perfis': { status: 200, corpo: ['presidencia'] },
      '/rest/v1/rpc/minhas_igrejas_para_editar': { status: 200, corpo: [{ papel: 'secretario' }] },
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

  it('tudo chegou: os perfis à mão, os do mandato e o da igreja', async () => {
    const conta = await dados.buscarMinhaConta('u-ficticio')
    assert.equal(conta.tipo, 'ok')
    assert.deepEqual(conta.tipo === 'ok' && [...conta.conta.perfis].sort(), ['presidencia', 'secretaria', 'secretario_igreja'])
  })

  it('os perfis do mandato não chegaram a tempo (30 s): a conta fica em erro, e não "ok" com perfis a menos', async () => {
    respostas['/rest/v1/rpc/meus_perfis'] = 'sem resposta'
    let conta: ResultadoConta | null = null
    void dados.buscarMinhaConta('u-ficticio').then((c) => (conta = c))
    await passar(29_999)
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
    const conta = await dados.buscarMinhaConta('u-ficticio')
    assert.deepEqual(conta.tipo === 'ok' && conta.conta.perfis, ['secretaria'])
  })

  it('o cliente do aplicativo tem o tempo limite: a lista que não responde desiste em 20 s', async () => {
    respostas['/rest/v1/igrejas'] = 'sem resposta'
    let erro: { message: string } | null | undefined
    void Promise.resolve(dados.cliente().from('igrejas').select('id')).then((r) => (erro = r.error))
    await passar(19_999)
    assert.equal(erro, undefined)
    await passar(1)
    assert.equal(tempoEsgotadoEm(erro?.message ?? ''), 'leitura')
  })
})
