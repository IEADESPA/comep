// O service worker dos avisos (public/avisos-sw.js) rodado de verdade, num contexto à parte (node:vm), com o armazenamento
// de arquivos do navegador (o Cache Storage) e o registro que o teste der. O mesmo armazenamento pode ser dado ao aplicativo
// (globalThis.caches) e ao service worker, como no navegador. `receber` entrega um aviso, como o serviço de push, e espera o
// service worker terminar; `mostrados` são as notificações que ele mostrou.

import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

/** Uma notificação que o service worker mostrou. */
export type Mostrado = { titulo: string; opcoes: { body?: string; tag?: string; data?: { link?: string } } }

/** A inscrição, como o navegador a dá (só o que o service worker usa). */
type Inscricao = { endpoint: string; unsubscribe: () => Promise<boolean> }

/** O Cache Storage do navegador, só na memória: cada caixa guarda o texto de cada endereço. */
export function caixasDeMentira() {
  const caixas = new Map<string, Map<string, string>>()
  return {
    caixas,
    async open(nome: string) {
      const caixa = caixas.get(nome) ?? new Map<string, string>()
      caixas.set(nome, caixa)
      return {
        put: async (endereco: string, resposta: Response) => void caixa.set(String(endereco), await resposta.text()),
        match: async (endereco: string) => (caixa.has(String(endereco)) ? new Response(caixa.get(String(endereco))) : undefined),
        delete: async (endereco: string) => caixa.delete(String(endereco)),
      }
    },
    delete: async (nome: string) => caixas.delete(nome),
  }
}

/** Carrega o service worker com o registro (`scope` e `pushManager`) e o armazenamento dados. */
export function serviceWorkerDeMentira(registro: { scope: string; pushManager: { getSubscription: () => Promise<Inscricao | null> } }, caches: unknown) {
  const ouvintes = new Map<string, (evento: unknown) => void>()
  const mostrados: Mostrado[] = []
  const self = {
    addEventListener: (tipo: string, ouvinte: (evento: unknown) => void) => void ouvintes.set(tipo, ouvinte),
    registration: {
      scope: registro.scope,
      // o mesmo pushManager do teste: o que ele trocar no meio vale aqui também
      get pushManager() {
        return registro.pushManager
      },
      showNotification: async (titulo: string, opcoes: Mostrado['opcoes']) => void mostrados.push({ titulo, opcoes }),
    },
  }
  const codigo = readFileSync(new URL('../../../public/avisos-sw.js', import.meta.url), 'utf8')
  runInNewContext(codigo, { self, caches, URL, Response, console }, { filename: 'public/avisos-sw.js' })
  return {
    mostrados,
    /** O serviço de push entrega o aviso (o conteúdo que a função enviar-avisos manda). */
    async receber(dados: Record<string, unknown>) {
      const esperas: Promise<unknown>[] = []
      ouvintes.get('push')?.({
        data: { json: () => dados, text: () => JSON.stringify(dados) },
        waitUntil: (p: Promise<unknown>) => void esperas.push(p),
      })
      await Promise.all(esperas)
    },
  }
}
