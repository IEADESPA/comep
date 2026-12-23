// O recado da ficha do ministro se apresenta igual para todos (coordenação, 22/12/2026): o título "Recado do COMEP" e a
// saudação "Aqui é <nome de quem manda>, do COMEP", seja a secretaria, a tesouraria ou a presidência quem manda. O teste
// monta a tela e o cliente de verdade, com um servidor e um React de mentira. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { FichaAssociado } from '../../src/dados/associados.ts'
import type { Perfil } from '../../src/dados/perfis.ts'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = {
  FalarPeloWhatsApp: ComponentType<{ ficha: FichaAssociado; situacao: null }>
  ContextoSessao: { valor: ValorSessao | null }
  montarTela: typeof montarTela
}

const MANDAR = '/rest/v1/rpc/mandar_recado'
const ficha = {
  associado: { pessoa_id: 'p-destino', nome: 'Destino Fictício', titulo: null, telefone: '(94) 90000-0000', tem_login: true },
  pendencias: [],
} as unknown as FichaAssociado

describe('o recado da ficha do ministro', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  const fetchDeVerdade = globalThis.fetch
  let mandados: Record<string, string>[] = []

  before(async () => {
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      const { pathname: caminho } = new URL(String(endereco))
      if (caminho === MANDAR) mandados.push(JSON.parse(String(init?.body)))
      return new Response(caminho === MANDAR ? '"aviso-ficticio"' : '[]', { headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    m = await montar<Modulo>(
      'recado-do-comep',
      `export { FalarPeloWhatsApp } from './src/telas/ministros/FalarPeloWhatsApp'
       export { ContextoSessao } from './src/estado/contexto'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  afterEach(() => {
    tela.desmontar()
    mandados = []
  })

  const andar = async () => {
    for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }

  for (const [perfil, nome] of [
    ['secretaria', 'Rute Fictícia'],
    ['tesouraria', 'Davi Fictício'],
    ['presidencia', 'Pr. Natan Fictício'],
  ] as [Perfil, string][]) {
    it(`mandado pela ${perfil}: o nome de quem manda na saudação, e o título "Recado do COMEP"`, async () => {
      m.ContextoSessao.valor = {
        estado: { situacao: 'logado', sessao: { usuarioId: 'u-ficticio', email: 'quem@exemplo.invalido' } as never, conta: { tipo: 'ok', conta: { pessoaId: 'p-quem', nome, perfis: [perfil] } } },
        sair: async () => {},
        saindo: false,
        recarregarConta: () => {},
      }
      tela = m.montarTela(h(m.FalarPeloWhatsApp, { ficha, situacao: null }))
      await andar()
      const texto = String(tela.achar((n) => n.tipo === 'textarea')[0].props.value)
      assert.match(texto, new RegExp(`^Olá, .+! Aqui é ${nome.replace('.', '\\.')}, do COMEP\\. $`))
      tela.tocar(tela.botao('Mandar pelo aplicativo'))
      await andar()
      assert.equal(mandados.length, 1)
      assert.deepEqual([mandados[0].p_titulo, mandados[0].p_texto], ['Recado do COMEP', texto])
    })
  }
})
