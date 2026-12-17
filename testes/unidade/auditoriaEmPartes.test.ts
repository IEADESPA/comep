// A lista da Auditoria vem em partes (#180): o "Carregar mais" continua do último registro lido, e não de uma posição.
// Assim, a parte que falhou é a mesma que se pede de novo, e o registro que entra no meio não repete linha. O teste roda
// o gancho e a busca de verdade (o cliente do Supabase inclusive), com um React só de ganchos (apoio/reactDeMentira.ts)
// e um servidor de mentira no lugar do fetch, que entende o filtro, a ordem e o limite do endereço.
// Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import type { RegistroLido, listarAuditoria } from '../../src/dados/auditoria.ts'
import type { EmPartes, useEmPartes } from '../../src/estado/useEmPartes.ts'
import { montar } from './apoio/montar.ts'
import type { montarGancho } from './apoio/reactDeMentira.ts'

type Modulo = { useEmPartes: typeof useEmPartes; montarGancho: typeof montarGancho; listarAuditoria: typeof listarAuditoria }

const ENDERECO = 'https://aaaaaaaaaaaaaaaaaaaa.supabase.co'

describe('a lista da Auditoria, em partes', () => {
  let m: Modulo
  const fetchDeVerdade = globalThis.fetch
  /** os registros do banco de mentira, do mais novo para o mais antigo não: na ordem em que entraram */
  let banco: { id: number; tabela: string }[]
  let pedidos: URL[]
  /** quantos pedidos à auditoria ainda vão falhar, e se a próxima resposta espera */
  let falhas = 0
  let lista: { readonly atual: EmPartes<RegistroLido>; desmontar: () => void } | null = null

  before(async () => {
    globalThis.fetch = (async (alvo: string | URL | Request) => {
      const url = new URL(typeof alvo === 'string' || alvo instanceof URL ? alvo : alvo.url)
      if (!url.pathname.endsWith('/auditoria')) return Response.json([])
      pedidos.push(url)
      if (falhas > 0) {
        falhas -= 1
        return Response.json({ message: 'fora do ar', code: 'XX000' }, { status: 500 })
      }
      const antesDe = /^lt\.(\d+)$/.exec(url.searchParams.get('id') ?? '')?.[1]
      const pular = Number(url.searchParams.get('offset') ?? 0)
      const linhas = banco
        .filter((r) => antesDe === undefined || r.id < Number(antesDe))
        .sort((a, b) => b.id - a.id)
        .slice(pular, pular + Number(url.searchParams.get('limit') ?? 1000))
      return Response.json(
        linhas.map((r) => ({ ...r, registro_id: null, operacao: 'INSERT', dados_antes: null, dados_depois: {}, usuario_id: null, ocorrido_em: '2026-12-17T12:00:00Z' })),
      )
    }) as typeof fetch
    m = await montar<Modulo>(
      'auditoria-em-partes',
      `export { useEmPartes } from './src/estado/useEmPartes'
       export { listarAuditoria } from './src/dados/auditoria'
       export { montarGancho } from 'react'`,
      { VITE_SUPABASE_URL: ENDERECO, VITE_SUPABASE_PUBLISHABLE_KEY: 'chave-de-mentira' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(() => {
    banco = Array.from({ length: 70 }, (_, i) => ({ id: i + 1, tabela: 'igrejas' }))
    pedidos = []
    falhas = 0
  })
  afterEach(() => lista?.desmontar())

  const abrir = async () => {
    lista = m.montarGancho(m.useEmPartes<RegistroLido>, m.listarAuditoria({ texto: '', desde: null, vePessoas: true }))
    await responder()
    return lista
  }
  const responder = async () => {
    for (let i = 0; i < 400 && (i < 5 || lista?.atual.carregando); i++) await new Promise<void>((pronto) => setTimeout(pronto, 5))
  }
  const ids = () => lista?.atual.itens.map((r) => r.id)
  const de = (maior: number, menor: number) => Array.from({ length: maior - menor + 1 }, (_, i) => maior - i)

  it('traz tudo, do mais novo ao mais antigo, sem pular nem repetir', async () => {
    const l = await abrir()
    assert.deepEqual(ids(), de(70, 41))
    assert.equal(l.atual.temMais, true)
    l.atual.carregarMais()
    await responder()
    assert.deepEqual(ids(), de(70, 11))
    l.atual.carregarMais()
    await responder()
    assert.deepEqual(ids(), de(70, 1))
    assert.equal(l.atual.temMais, false)
    assert.equal(pedidos.length, 3)
  })

  it('a parte que falhou é a mesma que se pede de novo: nenhum registro se perde', async () => {
    const l = await abrir()
    falhas = 1
    l.atual.carregarMais()
    await responder()
    assert.ok(l.atual.erro)
    assert.deepEqual(ids(), de(70, 41), 'o que já estava na tela continua')
    l.atual.carregarMais()
    await responder()
    assert.equal(l.atual.erro, null)
    assert.deepEqual(ids(), de(70, 11))
  })

  it('o registro que entra no meio não repete linha', async () => {
    const l = await abrir()
    banco.push({ id: 71, tabela: 'igrejas' }, { id: 72, tabela: 'igrejas' })
    l.atual.carregarMais()
    await responder()
    assert.deepEqual(ids(), de(70, 11))
  })

  it('a primeira busca que falha dá o erro, sem dizer que não há registro, e tenta de novo', async () => {
    falhas = 1
    const l = await abrir()
    assert.ok(l.atual.erro)
    assert.deepEqual(ids(), [])
    l.atual.carregarMais()
    assert.equal(l.atual.erro !== null && !l.atual.carregando, true, 'o desenho novo vem depois do toque')
    await responder()
    assert.deepEqual(ids(), de(70, 41))
  })

  it('o segundo toque, com a parte ainda a caminho, não pede outra vez', async () => {
    const l = await abrir()
    l.atual.carregarMais()
    await Promise.resolve()
    l.atual.carregarMais()
    await responder()
    assert.deepEqual(ids(), de(70, 11))
    assert.equal(pedidos.length, 2)
  })
})
