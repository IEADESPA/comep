// O service worker dos avisos no celular (public/avisos-sw.js): mostra o aviso que chega, e, depois de a pessoa sair do
// sistema neste aparelho, não o mostra mais (issue #210). A marca da saída é posta pelo aplicativo
// (src/estado/avisosNoAparelho.ts); aqui ela é posta à mão, no mesmo lugar. O "Sair" de verdade, com o aplicativo e o service
// worker juntos, está em sairAvisos.test.ts.
// Rodar: node --test testes/unidade/avisosSw.test.ts

import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'
import { caixasDeMentira, serviceWorkerDeMentira } from './apoio/serviceWorkerDeMentira.ts'

const OFICIAL = 'https://exemplo.invalido/comep/'
const TESTE = 'https://exemplo.invalido/comep/teste/'
const ESTE = 'https://aparelho.invalid/este'
const AVISO = { titulo: 'Recado da secretaria', texto: 'Texto fictício do recado.', link: '/painel', id: 'n-ficticia', urgente: false }

describe('o service worker dos avisos no celular', () => {
  let caixas: ReturnType<typeof caixasDeMentira>
  /** A inscrição deste aparelho no navegador (null = não recebe) e se o navegador aceita cancelá-la. */
  let inscrito: string | null
  let cancelarFunciona: boolean
  let olharFunciona: boolean
  const registro = (scope = OFICIAL) => ({
    scope,
    pushManager: {
      getSubscription: async () => {
        if (!olharFunciona) throw new Error('o navegador recusou')
        const endpoint = inscrito
        return endpoint
          ? {
              endpoint,
              unsubscribe: async () => {
                if (!cancelarFunciona) throw new Error('o navegador recusou')
                inscrito = null
                return true
              },
            }
          : null
      },
    },
  })
  /** A marca da saída, como o aplicativo a põe: o endereço da inscrição de quem saiu, uma por endereço do sistema. */
  async function marcarASaida(endpoint: string, scope = OFICIAL) {
    await (await caixas.open('comep-avisos-saida')).put(`${scope}avisos-saiu`, new Response(endpoint))
  }

  beforeEach(() => {
    caixas = caixasDeMentira()
    inscrito = ESTE
    cancelarFunciona = true
    olharFunciona = true
  })

  it('mostra o aviso que chega: o título, o texto e, ao tocar, o lugar certo', async () => {
    const sw = serviceWorkerDeMentira(registro(), caixas)
    await sw.receber(AVISO)
    assert.equal(sw.mostrados.length, 1)
    const [{ titulo, opcoes }] = sw.mostrados
    assert.equal(titulo, 'Recado da secretaria')
    assert.equal(opcoes.body, 'Texto fictício do recado.')
    assert.equal(opcoes.tag, 'n-ficticia')
    assert.equal(opcoes.data?.link, '/painel')
    assert.equal(inscrito, ESTE)
  })

  it('depois de a pessoa sair neste aparelho: o aviso não aparece, e a inscrição é cancelada ali mesmo, sem internet', async () => {
    await marcarASaida(ESTE)
    const sw = serviceWorkerDeMentira(registro(), caixas)
    await sw.receber(AVISO)
    assert.deepEqual(sw.mostrados, [])
    assert.equal(inscrito, null)
  })

  it('depois da saída, mesmo com o navegador recusando o cancelamento ou dando erro ao olhar a inscrição: o aviso não aparece', async () => {
    await marcarASaida(ESTE)
    cancelarFunciona = false
    const sw = serviceWorkerDeMentira(registro(), caixas)
    await sw.receber(AVISO)
    assert.deepEqual(sw.mostrados, [])
    assert.equal(inscrito, ESTE)
    olharFunciona = false
    await sw.receber(AVISO)
    assert.deepEqual(sw.mostrados, [])
  })

  it('a saída no site de teste não muda o site oficial, que divide o armazenamento do navegador', async () => {
    await marcarASaida(ESTE, TESTE)
    const sw = serviceWorkerDeMentira(registro(OFICIAL), caixas)
    await sw.receber(AVISO)
    assert.equal(sw.mostrados.length, 1)
    assert.equal(inscrito, ESTE)
    // no próprio site de teste, ela vale
    const swDeTeste = serviceWorkerDeMentira(registro(TESTE), caixas)
    await swDeTeste.receber(AVISO)
    assert.deepEqual(swDeTeste.mostrados, [])
  })

  it('a saída guardada sem o endereço (o navegador não deixou olhar a inscrição): o aviso não aparece, e a inscrição é cancelada', async () => {
    await marcarASaida('')
    const sw = serviceWorkerDeMentira(registro(), caixas)
    await sw.receber(AVISO)
    assert.deepEqual(sw.mostrados, [])
    assert.equal(inscrito, null)
  })

  it('a inscrição nova, de quem entrou depois, recebe normalmente', async () => {
    await marcarASaida('https://aparelho.invalid/antiga')
    const sw = serviceWorkerDeMentira(registro(), caixas)
    await sw.receber(AVISO)
    assert.equal(sw.mostrados.length, 1)
    assert.equal(inscrito, ESTE)
  })

  it('o armazenamento do navegador indisponível: o aviso aparece, como antes', async () => {
    const quebrado = { open: () => Promise.reject(new DOMException('O armazenamento está bloqueado.', 'SecurityError')) }
    const sw = serviceWorkerDeMentira(registro(), quebrado)
    await sw.receber(AVISO)
    assert.equal(sw.mostrados.length, 1)
  })
})
