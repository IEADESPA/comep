// O pedido de correção de quem deixou de presidir a igreja (coordenação, 22/12/2026): a página de conferir avisa logo ao
// abrir, no pedido da igreja e no do ministro, e as duas filas também (o telefone e o e-mail se aceitam direto na fila). Quem
// ainda preside não ganha aviso; e, se a consulta falhar, a página abre como antes (o banco recusa do mesmo jeito). O teste
// monta as telas e o cliente de verdade, com um servidor e um React de mentira. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = {
  ConferirCorrecao: ComponentType<{ daIgreja: boolean }>
  CorrecoesDaIgreja: ComponentType
  CorrecoesPendentes: ComponentType
  ContextoSessao: { valor: ValorSessao | null }
  montarTela: typeof montarTela
}

const PEDIDOS = '/rest/v1/pedidos_correcao'
const NAO_PRESIDEM = '/rest/v1/rpc/correcoes_de_quem_nao_preside'
const ESTA = 'Quem pediu não preside mais esta igreja'
const A = 'Quem pediu não preside mais a igreja'
const RECUSE = 'Recuse o pedido com esse motivo.'

const pedido = (muda: object) => ({
  id: 'pedido-ficticio', pedido_por: 'p-autor', igreja_id: 'i-ficticia', texto: '', situacao: 'pendente', resposta: null,
  criado_em: '2026-12-20T12:00:00Z', respondido_em: null, autor: { nome: 'Pr. Autor Fictício' }, igreja: { nome: 'Igreja Fictícia' }, ...muda,
})
const DA_IGREJA = pedido({ pessoa_id: null, pessoa: null, campo: 'igreja_nome', valor_atual: 'Igreja Ficticia', valor_pedido: 'Igreja Fictícia' })
const DO_MINISTRO = pedido({ pessoa_id: 'p-ministro', pessoa: { nome: 'Ministro Fictício' }, campo: 'telefone', valor_atual: null, valor_pedido: '(94) 90000-0000' })

describe('o pedido de correção de quem não preside mais', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  const fetchDeVerdade = globalThis.fetch
  let linha: object
  let naoPresidem: string[] | 'falha'

  before(async () => {
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      const { pathname: caminho } = new URL(String(endereco))
      const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'content-type': 'application/json' } })
      const umSo = new Headers(init?.headers).get('accept')?.includes('vnd.pgrst.object')
      if (caminho === PEDIDOS) return json(umSo ? linha : [linha])
      if (caminho === NAO_PRESIDEM) return naoPresidem === 'falha' ? json({ code: 'XX000', message: 'falha de mentira' }, 500) : json(naoPresidem)
      if (caminho.endsWith('/conferencia_da_correcao')) return json({ exige_prova: false, anexo: false, digitos_ok: null, unico: null })
      return json([])
    }) as typeof fetch
    m = await montar<Modulo>(
      'correcao-de-quem-nao-preside',
      `export { ConferirCorrecao } from './src/telas/correcoes/ConferirCorrecao'
       export { CorrecoesDaIgreja } from './src/telas/igrejas/CorrecoesDaIgreja'
       export { CorrecoesPendentes } from './src/telas/portal/PedidosCorrecao'
       export { ContextoSessao } from './src/estado/contexto'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      {
        react: 'testes/unidade/apoio/reactDeMentira.ts',
        'react-router': 'testes/unidade/apoio/rotasDeMentira.ts',
        'src/componentes/leitorPdf.ts': 'testes/unidade/apoio/leitorPdfDeMentira.ts',
      },
    )
    m.ContextoSessao.valor = {
      estado: { situacao: 'logado', sessao: { usuarioId: 'u', email: 'rute@exemplo.invalido' } as never, conta: { tipo: 'ok', conta: { pessoaId: 'p-rute', nome: 'Rute Fictícia', perfis: ['secretaria'] } } },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => {},
    }
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(() => {
    naoPresidem = []
  })
  afterEach(() => tela.desmontar())

  async function abrir(qual: Parameters<typeof m.montarTela>[0]) {
    tela = m.montarTela(qual)
    for (let i = 0; i < 40; i++) await new Promise<void>((pronto) => setImmediate(pronto))
    return tela.texto()
  }
  const TELAS: [string, object, () => Parameters<typeof m.montarTela>[0], string][] = [
    ['a página do pedido da igreja', DA_IGREJA, () => h(m.ConferirCorrecao, { daIgreja: true }), ESTA],
    ['a fila da igreja', DA_IGREJA, () => h(m.CorrecoesDaIgreja), ESTA],
    ['a página do pedido do ministro', DO_MINISTRO, () => h(m.ConferirCorrecao, { daIgreja: false }), A],
    ['a fila dos ministros', DO_MINISTRO, () => h(m.CorrecoesPendentes), A],
  ]
  for (const [nome, qual, montada, aviso] of TELAS) {
    it(`${nome}: avisa logo, e não diz que ele preside`, async () => {
      linha = qual
      naoPresidem = ['pedido-ficticio']
      const texto = await abrir(montada())
      assert.ok(texto.includes(aviso) && texto.includes(RECUSE), texto)
      assert.ok(texto.includes('Pr. Autor Fictício') && !texto.includes('que preside a igreja'), texto)
    })
    it(`${nome}: sem aviso quando ele preside, ou quando a consulta falha`, async () => {
      linha = qual
      for (const resposta of [['outro-pedido'], 'falha'] as const) {
        naoPresidem = resposta === 'falha' ? resposta : [...resposta]
        const texto = await abrir(montada())
        assert.ok(texto.includes('Pr. Autor Fictício') && !texto.includes('não preside mais'), texto)
        tela.desmontar()
      }
    })
  }
})
