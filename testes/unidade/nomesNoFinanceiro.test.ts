// Os nomes do Financeiro vêm do banco só para os ids da tela (issue #222), em lotes: o servidor devolve no máximo mil linhas
// por pedido (max_rows, em supabase/config.toml). O teste usa o cliente de verdade contra um servidor de mentira. Dados
// fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import type { nomesNoFinanceiro } from '../../src/dados/nomesNoFinanceiro.ts'
import { montar } from './apoio/montar.ts'

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`

describe('a leitura dos nomes no Financeiro (#222)', () => {
  let buscar: typeof nomesNoFinanceiro
  const fetchDeVerdade = globalThis.fetch
  let pedidos: { caminho: string; ids: string[] }[]
  /** o pedido (o 1º é 1) que falha */
  let falhaNo: number | null

  before(async () => {
    buscar = (
      await montar<{ nomesNoFinanceiro: typeof nomesNoFinanceiro }>(
        'nomes-no-financeiro',
        `export { nomesNoFinanceiro } from './src/dados/nomesNoFinanceiro'`,
        { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      )
    ).nomesNoFinanceiro
    globalThis.fetch = (async (alvo: RequestInfo | URL, opcoes?: RequestInit) => {
      const { p_ids: ids } = JSON.parse(String(opcoes?.body ?? '{}')) as { p_ids: string[] }
      pedidos.push({ caminho: new URL(String(alvo)).pathname.replace('/rest/v1/', ''), ids })
      if (pedidos.length === falhaNo) return Response.json({ message: 'fora do ar', code: 'XX000' }, { status: 500 })
      // quem termina em 7 não aparece no financeiro: o banco não devolve
      const linhas = ids.filter((x) => !x.endsWith('7')).map((x) => ({ id: x, nome: `Pessoa Fictícia ${Number(x.slice(-12))}` }))
      return Response.json(linhas.slice(0, 1000))
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(() => {
    pedidos = []
    falhaNo = null
  })

  it('pede só os ids da tela, e quem o banco não mostra fica sem nome', async () => {
    const r = await buscar([id(1), id(7), id(2)])
    assert.deepEqual(pedidos, [{ caminho: 'rpc/nomes_no_financeiro', ids: [id(1), id(7), id(2)] }])
    assert.equal(r.erro, null)
    assert.deepEqual([...(r.dados ?? [])], [[id(1), 'Pessoa Fictícia 1'], [id(2), 'Pessoa Fictícia 2']])
  })

  it('sem ids, não pede nada', async () => {
    const r = await buscar([])
    assert.deepEqual([pedidos.length, r.erro, r.dados?.size], [0, null, 0])
  })

  it('com mais de mil ids, nenhum nome se perde', async () => {
    const ids = Array.from({ length: 2300 }, (_, i) => id(i))
    const r = await buscar(ids)
    assert.ok(pedidos.every((p) => p.ids.length <= 1000))
    assert.deepEqual(pedidos.flatMap((p) => p.ids), ids)
    assert.equal(r.dados?.size, ids.filter((x) => !x.endsWith('7')).length)
  })

  it('se um pedido falha, a leitura inteira falha (e não mostra só uma parte dos nomes)', async () => {
    falhaNo = 2
    const r = await buscar(Array.from({ length: 1200 }, (_, i) => id(i)))
    assert.equal(r.dados, null)
    assert.ok(r.erro)
  })
})
