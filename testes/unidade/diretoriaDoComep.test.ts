// Diretoria e Conselho Fiscal (issue #157): o motivo do encerramento de um mandato só aparece para quem o recebe do
// banco (a secretaria, a presidência e a própria pessoa); os outros veem que o mandato acabou e quando. A tela é a de
// verdade, com a carga pronta (apoio/useCarregarDeMentira.ts). Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { createElement as h, type ComponentType, type Context } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import type { Mandato } from '../../src/dados/diretoria.ts'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'
import { montar } from './apoio/montar.ts'

type Telas = { Diretoria: ComponentType; ContextoSessao: Context<ValorSessao | null>; cargaPronta: typeof cargaPronta }

const mandato = (motivo: string | null): Mandato => ({
  id: 'mandato-1', pessoa_id: 'p-1', nome: 'Pb. Simão Fictício', cargo: 'segundo_tesoureiro', orgao: 'conselho_diretor',
  inicio: '2025-01-01', fim: '2028-12-31', encerrado_em: '2026-11-20', motivo_encerramento: motivo, encontro_id: null, encontro_titulo: null, vigente: false,
})

describe('Diretoria e Conselho Fiscal: o histórico', () => {
  let telas: Telas
  before(async () => {
    telas = await montar<Telas>(
      'diretoria-do-comep',
      `export { Diretoria } from './src/telas/diretoria/Diretoria'
       export { ContextoSessao } from './src/estado/contexto'
       export { cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts' },
    )
  })

  const historico = (motivo: string | null) => {
    telas.cargaPronta.atual = { situacao: 'ok', dados: { mandatos: [mandato(motivo)], fimCredencial: null, anos: 4, conselheiros: 3, assembleias: [] } }
    const sessao = { estado: { situacao: 'visitante' } } as unknown as ValorSessao
    const html = renderToStaticMarkup(h(telas.ContextoSessao.Provider, { value: sessao }, h(MemoryRouter, null, h(telas.Diretoria))))
    const linha = /2º tesoureiro: Pb\. Simão Fictício<\/strong><span>(.*?)<\/span>/.exec(html)
    assert.ok(linha, 'a linha do mandato')
    return linha[1].replaceAll('<!-- -->', '')
  }

  it('com o motivo (quem cuida da diretoria, e a própria pessoa): a data e o motivo', () => {
    assert.equal(historico('Renúncia'), '01/01/2025 a 31/12/2028 · encerrado em 20/11/2026 (Renúncia)')
  })

  it('sem o motivo (os outros associados): só a data', () => {
    assert.equal(historico(null), '01/01/2025 a 31/12/2028 · encerrado em 20/11/2026')
  })
})
