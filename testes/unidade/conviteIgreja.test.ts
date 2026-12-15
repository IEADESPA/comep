// O convite "A igreja que você preside ainda não está no COMEP?", no Início do ministro (issue #156, 15/12/2026): quem já
// está ligado a uma igreja do COMEP não o vê (a igreja já está cadastrada); quem não tem igreja ligada continua vendo.
// O teste monta a tela e o cliente de verdade (testes/unidade/apoio/montar.ts), faz a busca que a tela pede num servidor
// de mentira, que filtra os vínculos como o banco, e desenha a tela com a resposta. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import { proximaCarga } from '../../src/utilitarios/carga.ts'
import type { buscaPedida, cargaPronta } from './apoio/useCarregarDeMentira.ts'
import { montar } from './apoio/montar.ts'

type Telas = {
  ConviteIgreja: ComponentType<{ pessoaId: string }>
  buscaPedida: typeof buscaPedida
  cargaPronta: typeof cargaPronta
}

type Vinculo = { id: string; pessoa_id: string; igreja_id: string; pastor_presidente: boolean; fim: string | null; arquivado_em: string | null }

const CONVITE = 'A igreja que você preside ainda não está no COMEP?'
const EU = 'p-ministro'
const emVigor: Vinculo = { id: 'v-1', pessoa_id: EU, igreja_id: 'i-ficticia', pastor_presidente: false, fim: null, arquivado_em: null }

describe('o convite para cadastrar a igreja, no Início do ministro', () => {
  let telas: Telas
  const fetchDeVerdade = globalThis.fetch
  /** Os vínculos que a RLS deixa a pessoa ler (os dela; a secretaria e a presidência leem os de todos). */
  let vinculos: Vinculo[]
  /** O que a função minha_igreja() devolve: a igreja que a pessoa preside ou a que cadastrou e está em análise. */
  let minhaIgreja: unknown
  /** O caminho que responde com erro. */
  let comErro: string | null

  const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } })

  before(async () => {
    telas = await montar<Telas>(
      'convite-igreja',
      `export { ConviteIgreja } from './src/telas/inicio/Inicio'
       export { buscaPedida, cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts' },
    )
    globalThis.fetch = (async (endereco: RequestInfo | URL) => {
      const { pathname, searchParams } = new URL(String(endereco))
      if (pathname === comErro) return json({ code: 'XX000', message: 'falha de mentira' }, 500)
      if (pathname === '/rest/v1/rpc/minha_igreja') return json(minhaIgreja)
      if (pathname === '/rest/v1/vinculos_igreja') {
        // os filtros do pedido (fim=is.null, pessoa_id=eq.…), como o banco os aplica
        const passa = (v: Vinculo) =>
          Object.entries(v).every(([campo, valor]) => searchParams.getAll(campo).every((filtro) => filtro === (valor === null ? 'is.null' : `eq.${valor}`)))
        return json(vinculos.filter(passa))
      }
      return json({ code: 'PGRST000', message: `não previsto no teste: ${pathname}` }, 404)
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(() => {
    vinculos = []
    minhaIgreja = null
    comErro = null
    telas.cargaPronta.atual = { situacao: 'carregando' }
  })

  const desenhar = () => renderToStaticMarkup(h(MemoryRouter, null, h(telas.ConviteIgreja, { pessoaId: EU })))
  /** Abre o Início: a tela pede a busca, o servidor de mentira responde e a tela se desenha de novo. */
  async function abrir(): Promise<string> {
    desenhar()
    telas.cargaPronta.atual = proximaCarga({ situacao: 'carregando' }, await telas.buscaPedida.atual())
    return desenhar()
  }

  it('quem está ligado a uma igreja do COMEP não vê o convite', async () => {
    vinculos = [emVigor]
    assert.equal(await abrir(), '')
  })

  it('quem não tem igreja ligada (ou só a escreveu no pedido, que não cria vínculo) vê o convite, com o link do cadastro', async () => {
    const html = await abrir()
    assert.ok(html.includes(CONVITE))
    assert.match(html, /<a[^>]*href="\/cadastrar-minha-igreja"/)
  })

  it('o vínculo que terminou, o arquivado e o de outra pessoa (que a secretaria também lê) não escondem o convite', async () => {
    vinculos = [
      { ...emVigor, id: 'v-2', fim: '2026-12-01' },
      { ...emVigor, id: 'v-3', arquivado_em: '2026-12-01T12:00:00Z' },
      { ...emVigor, id: 'v-4', pessoa_id: 'p-outra' },
    ]
    assert.ok((await abrir()).includes(CONVITE))
  })

  it('quem já mandou o cadastro da igreja (em análise) não vê o convite', async () => {
    minhaIgreja = { igreja_id: 'i-nova', nome: 'Igreja Fictícia Nova', cadastro: 'em_analise', situacao: {} }
    assert.equal(await abrir(), '')
  })

  it('enquanto carrega, ou se uma das consultas falha, o convite não aparece', async () => {
    assert.equal(desenhar(), '', 'carregando')
    for (const caminho of ['/rest/v1/vinculos_igreja', '/rest/v1/rpc/minha_igreja']) {
      comErro = caminho
      telas.cargaPronta.atual = { situacao: 'carregando' }
      assert.equal(await abrir(), '', `${caminho} com erro`)
      assert.equal(telas.cargaPronta.atual.situacao, 'erro', `${caminho}: a tela consultou e recebeu o erro`)
    }
  })
})
