// O Meu pedido que espera a resposta (src/estado/useRespostaDoPedido.ts; issue #154, 14/12/2026): a tela "Pedido
// enviado!" diz "Pode guardar o celular. A resposta aparece aqui e no sino", e antes só mudava fechando e abrindo de novo.
// Agora, enquanto o pedido espera (enviado, ou mandado para a AGO), a tela confere a situação quando volta a ficar à vista
// (o celular desbloqueado, a aba de volta) e a cada 5 minutos com ela à vista, como o sino (useSino.ts); mudou, carrega a
// tela de novo. O teste
// roda o gancho de verdade, montado com o React de mentira só de ganchos (apoio/reactDeMentira.ts), com o relógio e a
// aba de mentira, e as conferências paradas numa fila até o teste responder. Os casos contam as conferências, porque
// cada uma vai ao banco: nenhuma com a tela escondida nem com o pedido já respondido. E a tela: o Meu pedido liga o
// gancho com a situação do pedido carregado, a recarga dela e a leitura do pedido de quem entrou (portão de 14/12/2026,
// M3); e, esperando a AGO, promete no sino só o que chega lá (I2). Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType, type Context } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import type { Resultado } from '../../src/dados/cliente.ts'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import type { useRespostaDoPedido } from '../../src/estado/useRespostaDoPedido.ts'
import type { meuPedidoDeMentira, ParouNoGancho } from './apoio/meuPedidoDeMentira.ts'
import { montar } from './apoio/montar.ts'
import type { montarGancho } from './apoio/reactDeMentira.ts'

type Modulo = { useRespostaDoPedido: typeof useRespostaDoPedido; montarGancho: typeof montarGancho }
type Resposta = Resultado<{ situacao: string } | null>
type Conferencia = { responder: (r: Resposta) => void; falhar: (e: Error) => void }

const andar = async () => {
  for (let i = 0; i < 5; i++) await new Promise<void>((pronto) => setImmediate(pronto))
}

describe('o Meu pedido esperando a resposta confere sozinho e carrega de novo quando ela chega (#154)', () => {
  let m: Modulo
  const globais = globalThis as unknown as Record<string, unknown>
  /** os relógios ligados (setInterval) e os ouvintes da aba (visibilitychange) */
  const relogios = new Map<number, { funcao: () => void; ms: number }>()
  const ouvintes = new Set<() => void>()
  let proximoRelogio = 1
  const aba = { visibilityState: 'visible' }
  /** as conferências que foram ao banco e esperam a resposta */
  const conferencias: Conferencia[] = []
  let recargas = 0
  let gancho: { desmontar: () => void } | null = null

  before(async () => {
    m = await montar<Modulo>(
      'respostaDoPedido',
      `export { useRespostaDoPedido } from './src/estado/useRespostaDoPedido'
       export { montarGancho } from 'react'`,
      {},
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
    globais.window = {
      setInterval: (funcao: () => void, ms: number) => {
        relogios.set(proximoRelogio, { funcao, ms })
        return proximoRelogio++
      },
      clearInterval: (id: number) => {
        relogios.delete(id)
      },
    }
    globais.document = {
      get visibilityState() {
        return aba.visibilityState
      },
      addEventListener: (evento: string, funcao: () => void) => {
        if (evento === 'visibilitychange') ouvintes.add(funcao)
      },
      removeEventListener: (evento: string, funcao: () => void) => {
        if (evento === 'visibilitychange') ouvintes.delete(funcao)
      },
    }
  })
  after(() => {
    delete globais.window
    delete globais.document
  })
  beforeEach(() => {
    relogios.clear()
    ouvintes.clear()
    conferencias.splice(0)
    recargas = 0
    aba.visibilityState = 'visible'
  })
  afterEach(() => {
    gancho?.desmontar()
    gancho = null
  })

  /** A conferência vai ao banco e fica parada até o teste responder. */
  const buscarPedido = () =>
    new Promise<Resposta>((responder, falhar) => {
      conferencias.push({ responder, falhar })
    })
  const recarregar = () => {
    recargas += 1
  }

  async function abrir(situacao: string | undefined) {
    gancho = m.montarGancho(m.useRespostaDoPedido, situacao, buscarPedido, recarregar)
    await andar()
  }
  async function passarOTempo() {
    assert.equal(relogios.size, 1, 'um relógio ligado')
    for (const { funcao } of relogios.values()) funcao()
    await andar()
  }
  async function voltarATela() {
    aba.visibilityState = 'visible'
    for (const funcao of ouvintes) funcao()
    await andar()
  }
  async function esconderATela() {
    aba.visibilityState = 'hidden'
    for (const funcao of ouvintes) funcao()
    await andar()
  }
  async function responder(r: Resposta) {
    const conferencia = conferencias.shift()
    assert.ok(conferencia, 'havia uma conferência esperando a resposta')
    conferencia.responder(r)
    await andar()
  }
  const situacao = (s: string): Resposta => ({ dados: { situacao: s }, erro: null })

  it('enviado: a cada 5 minutos com a tela à vista confere; enquanto nada muda, não carrega de novo; aprovado, carrega', async () => {
    await abrir('enviado')
    assert.equal(conferencias.length, 0, 'ao abrir, a tela já carregou: não confere de novo')
    // como o sino: cada conferência é a leitura inteira do pedido; uma aba esquecida à vista não pesa no banco
    assert.equal([...relogios.values()][0].ms, 5 * 60_000)
    await passarOTempo()
    assert.equal(conferencias.length, 1)
    await responder(situacao('enviado'))
    assert.equal(recargas, 0, 'a mesma situação: a tela fica como está')
    await passarOTempo()
    await responder(situacao('aprovado'))
    assert.equal(recargas, 1, 'a resposta chegou: a tela carrega de novo')
  })

  it('o celular guardado não confere; ao voltar à tela, confere na hora', async () => {
    await abrir('enviado')
    await esconderATela()
    await passarOTempo()
    assert.equal(conferencias.length, 0, 'com a tela escondida, nada vai ao banco')
    await voltarATela()
    assert.equal(conferencias.length, 1, 'de volta à tela, confere')
    await responder(situacao('pendencia'))
    assert.equal(recargas, 1)
  })

  it('mandado para a AGO também espera a resposta', async () => {
    await abrir('aguardando_assembleia')
    await voltarATela()
    await responder(situacao('recusado'))
    assert.equal(recargas, 1)
  })

  it('o pedido que sumiu (a leitura volta sem pedido) também carrega a tela de novo', async () => {
    await abrir('enviado')
    await voltarATela()
    await responder({ dados: null, erro: null })
    assert.equal(recargas, 1)
  })

  it('o pedido que não espera resposta (com pendência, aprovado, recusado, desistiu, sem pedido) não confere', async () => {
    for (const s of ['pendencia', 'aprovado', 'recusado', 'desistiu', undefined]) {
      await abrir(s)
      assert.equal(relogios.size, 0, `${s}: sem relógio`)
      assert.equal(ouvintes.size, 0, `${s}: sem ouvir a aba`)
      gancho?.desmontar()
      gancho = null
    }
  })

  it('a conferência que falha (sem internet ao desbloquear) não carrega de novo nem quebra; a próxima tenta de novo', async () => {
    await abrir('enviado')
    await voltarATela()
    await responder({ dados: null, erro: 'Não foi possível concluir agora.' })
    await passarOTempo()
    const conferencia = conferencias.shift()
    assert.ok(conferencia)
    conferencia.falhar(new Error('Failed to fetch'))
    await andar()
    assert.equal(recargas, 0)
    await passarOTempo()
    await responder(situacao('aprovado'))
    assert.equal(recargas, 1)
  })

  it('ao sair da tela, desliga o relógio e a aba; a resposta que chega depois não carrega nada', async () => {
    await abrir('enviado')
    await passarOTempo()
    gancho?.desmontar()
    gancho = null
    assert.equal(relogios.size, 0)
    assert.equal(ouvintes.size, 0)
    await responder(situacao('aprovado'))
    assert.equal(recargas, 0)
  })
})

describe('o Meu pedido liga o gancho: a situação do pedido carregado, a recarga da tela e o pedido de quem entrou', () => {
  type Tela = {
    ContextoSessao: Context<ValorSessao | null>
    MeuPedido: ComponentType
    meuPedidoDeMentira: typeof meuPedidoDeMentira
    ParouNoGancho: typeof ParouNoGancho
  }
  let t: Tela
  const fetchDeVerdade = globalThis.fetch
  /** os endereços que chegaram ao servidor de mentira */
  let enderecos: URL[] = []

  before(async () => {
    // o arquivo de apoio fica no lugar do useCarregar e do gancho; o resto da tela é o de verdade, com o React de verdade
    const apoio = 'testes/unidade/apoio/meuPedidoDeMentira.ts'
    t = await montar<Tela>(
      'meuPedidoLigaOGancho',
      `export { ContextoSessao } from './src/estado/contexto'
       export { MeuPedido } from './src/telas/pedido/MeuPedido'
       export { meuPedidoDeMentira, ParouNoGancho } from './testes/unidade/apoio/meuPedidoDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { 'src/estado/useCarregar.ts': apoio, 'src/estado/useRespostaDoPedido.ts': apoio },
    )
    // o servidor de mentira: nenhum pedido
    globalThis.fetch = ((endereco: RequestInfo | URL) => {
      enderecos.push(new URL(String(endereco)))
      return Promise.resolve(new Response('[]', { status: 200, headers: { 'content-type': 'application/json' } }))
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })

  const sessao: ValorSessao = {
    estado: {
      situacao: 'logado',
      sessao: { usuarioId: 'u-ficticio', email: 'candidato@exemplo.invalido' } as never,
      conta: { tipo: 'ok', conta: { pessoaId: 'p-candidato-ficticio', nome: 'Candidato Fictício', perfis: [], igrejasEmQueSouParte: [] } },
    },
    sair: async () => {},
    recarregarConta: () => {},
  }
  const tela = () => renderToStaticMarkup(h(MemoryRouter, null, h(t.ContextoSessao.Provider, { value: sessao }, h(t.MeuPedido))))

  /** Desenha o Meu pedido de um candidato com o pedido carregado nesta situação, até o gancho; devolve a chamada. */
  function desenhar(situacao: string) {
    t.meuPedidoDeMentira.dados = { pedido: { situacao } }
    t.meuPedidoDeMentira.chamada = null
    assert.throws(tela, t.ParouNoGancho)
    const chamada = t.meuPedidoDeMentira.chamada
    assert.ok(chamada, 'a tela chamou o gancho')
    return chamada
  }

  it('o gancho recebe a situação do pedido carregado e a recarga da tela', () => {
    for (const s of ['enviado', 'aguardando_assembleia']) {
      const chamada = desenhar(s)
      assert.equal(chamada.situacao, s)
      assert.equal(chamada.recarregar, t.meuPedidoDeMentira.recarregar)
    }
  })

  it('a conferência lê o pedido de quem entrou', async () => {
    const chamada = desenhar('enviado')
    enderecos = []
    const r = await chamada.buscarPedido()
    assert.equal(r.erro, null)
    assert.equal(r.dados, null)
    const lidos = enderecos.filter((u) => u.pathname === '/rest/v1/pedidos_associacao')
    assert.equal(lidos.length, 1)
    assert.equal(lidos[0].searchParams.get('pessoa_id'), 'eq.p-candidato-ficticio')
  })

  it('esperando a AGO, a tela promete no sino só o que chega lá: a resposta, não a convocação (portão, I2)', () => {
    // o pedido mandado para a AGO, depois da carga inicial (só os campos que a tela lê)
    const pedido = {
      id: 'pedido-ficticio',
      pessoa_id: 'p-candidato-ficticio',
      situacao: 'aguardando_assembleia',
      enviado_em: '2027-05-03T13:00:00Z',
      criado_em: '2027-05-03T12:50:00Z',
      aceite_diretor_em: '2027-05-04T14:00:00Z',
      assembleia_data: null,
      itens: [],
    }
    t.meuPedidoDeMentira.dados = { pedido, pessoa: null, titulos: [], igrejas: [], recado: null, proximaAgo: null }
    t.meuPedidoDeMentira.parar = false
    let html: string
    try {
      html = tela()
    } finally {
      t.meuPedidoDeMentira.parar = true
    }
    assert.equal(t.meuPedidoDeMentira.chamada?.situacao, 'aguardando_assembleia')
    assert.match(html, /Esperando a assembleia/)
    assert.ok(html.includes('Você recebe no sino a resposta da secretaria e a da assembleia.'), 'o que chega no sino')
    assert.doesNotMatch(html, /convoca/i, 'a convocação só vai aos associados ativos')
  })
})
