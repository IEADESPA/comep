// Privacidade e Avisos com duas abas do navegador abertas (issue #194, 21/12/2026). Em Avisos, o toque numa aba não
// desfaz o tipo que a outra acabou de mudar; a aba aberta antes mostra a escolha nova quando a pessoa volta a ela; e, com o
// servidor sem responder, o "Carregando…" não passa de 30 s, e depois vem o aviso com o "Tentar de novo". O teste monta as
// abas e o cliente de verdade, com um servidor de mentira que grava como o banco (apoio/preferenciasDeMentira.ts) e um
// React de mentira (apoio/reactDeMentira.ts); a "outra aba" é o banco que muda por fora. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it, mock } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { NAO_FOI_POSSIVEL } from '../../src/utilitarios/mensagemDeErro.ts'
import { montar } from './apoio/montar.ts'
import { gravarPreferencias, type PreferenciasNoBanco } from './apoio/preferenciasDeMentira.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = {
  PreferenciasDeAvisos: ComponentType<{ pessoaId: string; pastor: boolean }>
  MinhaPrivacidadeAba: ComponentType
  esquecerEscolhas: () => void
  montarTela: typeof montarTela
}

const MURAL = 'Avisos novos no mural'
const VOTACOES = 'Votações e enquetes abertas'
const SILENCIO = 'Silêncio à noite'
const WHATSAPP = 'Receber avisos pelo WhatsApp'
const ANIVERSARIO = 'Aparecer na lista de aniversariantes'
const CARREGANDO = 'Carregando…'

const andar = async () => {
  for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
}

describe('Privacidade e Avisos com duas abas do navegador abertas (#194)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela> | undefined
  const globais = globalThis as unknown as Record<string, unknown>
  const deVerdade = { fetch: globalThis.fetch, window: globais.window }
  /** O que o banco tem. */
  let avisos: PreferenciasNoBanco
  let privacidade: { receber_whatsapp: boolean; aparecer_aniversariantes: boolean }
  /** As funções do banco que não respondem: o pedido fica parado até o aplicativo desistir dele (o tempo limite). */
  let caladas: Set<string>

  before(async () => {
    m = await montar<Modulo>(
      'escolhas-duas-abas',
      `export { PreferenciasDeAvisos } from './src/telas/avisos/AvisosNoCelular'
       export { MinhaPrivacidadeAba } from './src/telas/privacidade/Privacidade'
       export { esquecerEscolhas } from './src/estado/useEscolhas'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/abaDeMentira.ts' },
    )
    globais.window = {}
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      const nome = new URL(String(endereco)).pathname.replace('/rest/v1/rpc/', '')
      const dados = (init?.body ? (JSON.parse(String(init.body)) as { p_dados?: object }).p_dados : undefined) ?? {}
      const sinal = init?.signal
      // como o fetch do navegador: o pedido sem resposta termina quando o aplicativo desiste dele
      if (caladas.has(nome)) return new Promise<Response>((_, desistiu) => sinal?.addEventListener('abort', () => desistiu(sinal.reason)))
      if (nome === 'salvar_preferencias_avisos') avisos = gravarPreferencias(avisos, dados)
      if (nome === 'salvar_privacidade') privacidade = { ...privacidade, ...dados }
      if (nome.startsWith('salvar_')) return new Response(null, { status: 204 })
      const corpo =
        nome === 'minhas_preferencias_avisos'
          ? { ativou_em: null, recusou_em: null, aparelhos: [], ...avisos }
          : nome === 'minha_privacidade'
            ? { ...privacidade, aceites: [], pedidos: [], quem_mexeu: [] }
            : []
      return new Response(JSON.stringify(corpo), { status: 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = deVerdade.fetch
    globais.window = deVerdade.window
  })
  beforeEach(() => {
    // as gravações que ficaram presas no teste anterior não seguram este
    m.esquecerEscolhas()
    avisos = { tipos_desligados: [], silencio_noite: true }
    privacidade = { receber_whatsapp: true, aparecer_aniversariantes: false }
    caladas = new Set()
  })
  afterEach(() => {
    tela?.desmontar()
    tela = undefined
    mock.timers.reset()
  })

  const aTela = () => tela as ReturnType<typeof montarTela>
  /** Abre a aba de Meu perfil (ou sai dela e volta: a aba se desenha de novo, do começo). */
  async function abrir(aba: 'avisos' | 'privacidade') {
    tela?.desmontar()
    tela = m.montarTela(aba === 'avisos' ? h(m.PreferenciasDeAvisos, { pessoaId: 'p-ficticia', pastor: false }) : h(m.MinhaPrivacidadeAba))
    await andar()
  }
  async function tocar(rotulo: string) {
    aTela().tocar(aTela().botao(rotulo))
    await andar()
  }
  /** A pessoa volta a esta aba do navegador (o navegador avisa a página que ela ficou à vista). */
  async function voltarAAba() {
    document.dispatchEvent(new Event('visibilitychange'))
    await andar()
  }
  const ligado = (rotulo: string) => aTela().botao(rotulo).props['aria-checked']
  /** O relógio anda, de 100 em 100 ms (o tempo limite dos pedidos e o da espera; o que vem depois de cada um acontece na hora). */
  async function passar(ms: number) {
    for (let feito = 0; feito < ms; feito += 100) {
      mock.timers.tick(Math.min(100, ms - feito))
      await andar()
    }
  }

  describe('Avisos: o toque numa aba não desfaz o tipo que a outra acabou de mudar', () => {
    it('a outra aba desligou um tipo: desligar outro nesta não religa o dela', async () => {
      await abrir('avisos')
      avisos = { ...avisos, tipos_desligados: ['mural'] }
      await tocar(VOTACOES)
      assert.deepEqual(avisos.tipos_desligados, ['mural', 'votacoes'])
    })

    it('a outra aba religou um tipo: desligar outro nesta não o desliga de novo', async () => {
      avisos = { ...avisos, tipos_desligados: ['mural'] }
      await abrir('avisos')
      avisos = { ...avisos, tipos_desligados: [] }
      await tocar(VOTACOES)
      assert.deepEqual(avisos.tipos_desligados, ['votacoes'])
    })

    it('religar o tipo nesta aba não mexe no que a outra desligou', async () => {
      avisos = { ...avisos, tipos_desligados: ['votacoes'] }
      await abrir('avisos')
      avisos = { ...avisos, tipos_desligados: ['mural', 'votacoes'] }
      await tocar(VOTACOES)
      assert.deepEqual(avisos.tipos_desligados, ['mural'])
    })
  })

  describe('a aba aberta antes mostra a escolha nova quando a pessoa volta a ela', () => {
    it('Privacidade', async () => {
      await abrir('privacidade')
      assert.deepEqual([ligado(WHATSAPP), ligado(ANIVERSARIO)], [true, false])
      privacidade = { receber_whatsapp: false, aparecer_aniversariantes: true }
      await voltarAAba()
      assert.deepEqual([ligado(WHATSAPP), ligado(ANIVERSARIO)], [false, true])
      assert.ok(!aTela().texto().includes(CARREGANDO), 'a leitura de novo não apaga a tela')
    })

    it('Avisos, também depois de um toque nesta aba', async () => {
      await abrir('avisos')
      avisos = { tipos_desligados: ['mural'], silencio_noite: false }
      await tocar(VOTACOES)
      await voltarAAba()
      assert.deepEqual([ligado(MURAL), ligado(VOTACOES), ligado(SILENCIO)], [false, false, false])
    })
  })

  describe('com o servidor sem responder, o "Carregando…" não passa de 30 s', () => {
    it('Privacidade: dois toques sem resposta, e a pessoa sai da aba e volta', async () => {
      await abrir('privacidade')
      mock.timers.enable({ apis: ['setTimeout'] })
      caladas.add('salvar_privacidade')
      await tocar(WHATSAPP)
      await tocar(ANIVERSARIO)
      await passar(5_000)
      caladas.add('minha_privacidade')
      await abrir('privacidade')
      assert.ok(aTela().texto().includes(CARREGANDO))
      await passar(29_999)
      assert.ok(aTela().texto().includes(CARREGANDO), aTela().texto())
      await passar(1)
      assert.ok(!aTela().texto().includes(CARREGANDO), `passou de 30 s: ${aTela().texto()}`)
      assert.ok(aTela().texto().includes(NAO_FOI_POSSIVEL), aTela().texto())
      // o servidor voltou: o "Tentar de novo" espera a segunda gravação desistir (aos 60 s) e mostra o que está no banco
      // (as duas gravações não chegaram)
      caladas.clear()
      await tocar('Tentar de novo')
      await passar(25_000)
      assert.deepEqual([ligado(WHATSAPP), ligado(ANIVERSARIO)], [true, false])
    })

    it('Avisos: um toque sem resposta, e a leitura também não responde', async () => {
      await abrir('avisos')
      mock.timers.enable({ apis: ['setTimeout'] })
      caladas.add('salvar_preferencias_avisos')
      caladas.add('minhas_preferencias_avisos')
      await tocar(SILENCIO)
      await abrir('avisos')
      await passar(29_999)
      assert.ok(aTela().texto().includes(CARREGANDO), aTela().texto())
      await passar(1)
      assert.ok(!aTela().texto().includes(CARREGANDO), `passou de 30 s: ${aTela().texto()}`)
      assert.equal(aTela().botoes('Tentar de novo').length, 1, aTela().texto())
    })
  })
})
