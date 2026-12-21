// Meu perfil › Avisos: o interruptor mostra o que está gravado (issue #179, 17/12/2026). Se a gravação falha, ele volta, e
// a tela diz o erro; antes, ficava do jeito tocado, e o banco continuava do outro. Vale também com dois toques seguidos e
// com a resposta que chega fora de hora. O teste monta a aba e o cliente de verdade, com um servidor que responde quando
// o teste manda e um React de mentira (apoio/reactDeMentira.ts). Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { NAO_FOI_POSSIVEL } from '../../src/utilitarios/mensagemDeErro.ts'
import { montar } from './apoio/montar.ts'
import { gravarPreferencias, type GravacaoDePreferencias } from './apoio/preferenciasDeMentira.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = { PreferenciasDeAvisos: ComponentType<{ pessoaId: string; pastor: boolean }>; montarTela: typeof montarTela }
type Escolhas = { tipos_desligados: string[]; silencio_noite: boolean }
/** Um pedido parado no servidor de mentira: o banco grava (ou não) e responde quando o teste manda. */
type Parado = { nome: string; mudanca: GravacaoDePreferencias; responder: (status?: number) => Promise<void>; lido: Escolhas }

const LER = 'minhas_preferencias_avisos'
const MURAL = 'Avisos novos no mural'
const VOTACOES = 'Votações e enquetes abertas'
const SILENCIO = 'Silêncio à noite'

describe('Meu perfil › Avisos: o interruptor e o que está gravado (P1)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  const globais = globalThis as unknown as Record<string, unknown>
  const fetchDeVerdade = globalThis.fetch
  const janelaDeVerdade = globais.window
  /** O que o banco tem. */
  let banco: Escolhas
  let fila: Parado[]

  const andar = async () => {
    for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }

  before(async () => {
    m = await montar<Modulo>(
      'avisos-interruptor',
      `export { PreferenciasDeAvisos } from './src/telas/avisos/AvisosNoCelular'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
    globais.window = {}
    globalThis.fetch = ((endereco: RequestInfo | URL, init?: RequestInit) => {
      const nome = new URL(String(endereco)).pathname.replace('/rest/v1/rpc/', '')
      const mudanca = init?.body ? ((JSON.parse(String(init.body)) as { p_dados?: GravacaoDePreferencias }).p_dados ?? {}) : {}
      return new Promise<Response>((chegou) => {
        // a leitura mostra o banco como estava quando o pedido chegou nele
        const lido = { ...banco }
        fila.push({
          nome,
          mudanca,
          lido,
          responder: async (status = 200) => {
            if (status === 200) banco = gravarPreferencias(banco, mudanca)
            const corpo = status !== 200 ? { code: 'XX000', message: 'falha de mentira' } : nome === LER ? { ativou_em: null, recusou_em: null, aparelhos: [], ...lido } : null
            chegou(new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } }))
            await andar()
          },
        })
      })
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
    globais.window = janelaDeVerdade
  })
  beforeEach(async () => {
    banco = { tipos_desligados: [], silencio_noite: true }
    fila = []
    tela = m.montarTela(h(m.PreferenciasDeAvisos, { pessoaId: 'p-ficticia', pastor: false }))
    await andar()
    await proximo(LER).responder()
  })
  afterEach(() => tela.desmontar())

  /** O primeiro pedido da fila, que tem de ser este. */
  function proximo(nome: string): Parado {
    const pedido = fila.shift()
    assert.equal(pedido?.nome, nome)
    return pedido as Parado
  }
  const gravacao = () => proximo('salvar_preferencias_avisos')
  const ligado = (rotulo: string) => tela.botao(rotulo).props['aria-checked']
  async function tocar(rotulo: string) {
    tela.tocar(tela.botao(rotulo))
    await andar()
  }
  /** Os interruptores e o banco dizem a mesma coisa. */
  function confere() {
    assert.deepEqual(
      { mural: ligado(MURAL), votacoes: ligado(VOTACOES), silencio: ligado(SILENCIO) },
      { mural: !banco.tipos_desligados.includes('mural'), votacoes: !banco.tipos_desligados.includes('votacoes'), silencio: banco.silencio_noite },
    )
  }

  it('a gravação deu certo: o interruptor fica como a pessoa tocou', async () => {
    await tocar(MURAL)
    assert.equal(ligado(MURAL), false, 'muda na hora, sem esperar o banco')
    await gravacao().responder()
    assert.equal(ligado(MURAL), false)
    assert.ok(tela.texto().includes('Preferência guardada.'))
    confere()
  })

  it('a gravação falhou: o interruptor volta na hora, com o erro, e continua certo depois da recarga', async () => {
    for (const rotulo of [MURAL, SILENCIO]) {
      await tocar(rotulo)
      await gravacao().responder(500)
      assert.ok(tela.texto().includes(NAO_FOI_POSSIVEL), tela.texto())
      confere()
      await proximo(LER).responder()
      confere()
    }
  })

  it('sem internet também na recarga: a aba continua na tela, com o que está gravado', async () => {
    await tocar(SILENCIO)
    await gravacao().responder(500)
    await proximo(LER).responder(500)
    assert.ok(tela.texto().includes('A tela não se atualizou.'), tela.texto())
    confere()
  })

  it('a segunda escolha falhou: volta ao que a primeira gravou, e não ao que a tela abriu mostrando', async () => {
    await tocar(MURAL)
    await gravacao().responder()
    await tocar(VOTACOES)
    await gravacao().responder(500)
    assert.deepEqual(banco.tipos_desligados, ['mural'])
    confere()
  })

  it('dois toques seguidos: a resposta do primeiro não desfaz o segundo na tela', async () => {
    await tocar(MURAL)
    await tocar(VOTACOES)
    await gravacao().responder()
    assert.equal(ligado(VOTACOES), false, 'o segundo toque ainda está a caminho')
    await gravacao().responder()
    confere()
  })

  it('dois toques seguidos, e só o primeiro falhou: cada interruptor mostra o que ficou gravado', async () => {
    await tocar(SILENCIO)
    await tocar(MURAL)
    await gravacao().responder(500)
    await gravacao().responder()
    assert.deepEqual(banco, { tipos_desligados: ['mural'], silencio_noite: true })
    confere()
    // a conferência sai uma vez só, depois do último toque, e o aviso da falha continua
    await proximo(LER).responder()
    assert.deepEqual(fila, [])
    confere()
    assert.ok(tela.texto().includes('A sua escolha não mudou.'), tela.texto())
  })

  it('a conferência da falha que chega atrasada não desfaz o toque gravado depois dela', async () => {
    await tocar(SILENCIO)
    await gravacao().responder(500)
    const recarga = proximo(LER)
    await tocar(MURAL)
    await gravacao().responder()
    assert.deepEqual(recarga.lido.tipos_desligados, [])
    await recarga.responder()
    assert.deepEqual(banco.tipos_desligados, ['mural'])
    confere()
  })

  it('dois toques rápidos no mesmo interruptor: uma gravação por vez, e o banco fica com o último toque (#181)', async () => {
    await tocar(SILENCIO)
    await tocar(SILENCIO)
    assert.equal(fila.length, 1, 'duas gravações ao mesmo tempo podem chegar trocadas ao banco')
    await gravacao().responder()
    assert.equal(ligado(SILENCIO), true, 'a resposta do primeiro toque não desfaz o segundo')
    await gravacao().responder()
    assert.equal(banco.silencio_noite, true)
    confere()
  })

  it('a gravação sem resposta que o banco fez: a recarga mostra o que está gravado', async () => {
    await tocar(MURAL)
    await gravacao().responder()
    await tocar(VOTACOES)
    const perdida = gravacao()
    banco = gravarPreferencias(banco, perdida.mudanca)
    await perdida.responder(500)
    await proximo(LER).responder()
    assert.deepEqual(banco.tipos_desligados, ['mural', 'votacoes'])
    confere()
    assert.ok(tela.texto().includes('Preferência guardada.'), tela.texto())
    assert.ok(!tela.texto().includes('não mudou'), tela.texto())
  })
})
