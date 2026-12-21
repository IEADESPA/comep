// A eleição parcial esperando a conferência, na aba Documentos da ficha da igreja (issue #177): o "Conferir" leva à
// página Conferir a diretoria, que diz antes do aceite o que acontece com o acesso de presidente da igreja (passa, sai
// ou fica na dúvida; N16 da #147). Na própria linha, a parcial não se confere nem se recusa. Os outros documentos
// (alvará, estatuto, a ata nova da diretoria toda) continuam conferidos ali mesmo, como antes.
// A linha é a de verdade (testes/unidade/apoio/montar.ts), desenhada no servidor. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import type { DocumentoIgreja } from '../../src/dados/igrejas.ts'
import type { Concluir } from '../../src/telas/igrejas/componentes.tsx'
import { montar } from './apoio/montar.ts'

type Pecas = { LinhaDocumento: ComponentType<{ d: DocumentoIgreja; podeConferir: boolean; aoConcluir: Concluir }> }

const PAGINA = '/igrejas/conferir/documentos/diretoria/'

const documento = (campos: Partial<DocumentoIgreja>): DocumentoIgreja => ({
  id: 'doc-ficticio',
  igreja_id: 'igreja-ficticia',
  tipo: 'ata_diretoria',
  descricao: null,
  arquivo_caminho: 'igreja-ficticia/ata.pdf',
  situacao: 'pendente',
  motivo_recusa: null,
  criado_em: '2026-12-20T13:00:00Z',
  conferido_em: null,
  valido_de: '2026-12-20',
  valido_ate: '2028-12-31',
  natureza: null,
  muda_natureza: false,
  enviado_por: 'pessoa-ficticia',
  recompoe_id: null,
  partes: [],
  ...campos,
})

const PARCIAL = documento({ id: 'parcial-ficticia', recompoe_id: 'ata-principal-ficticia' })
const ALVARA = documento({ id: 'alvara-ficticio', tipo: 'alvara', valido_de: '2026-01-01', valido_ate: '2026-12-31' })
const ATA_NOVA = documento({ id: 'ata-nova-ficticia', valido_de: '2026-12-01', valido_ate: '2030-11-30' })

/** Os botões da linha, pelo texto (sem os comentários que o React põe entre os pedaços). */
const botoes = (html: string) => [...html.matchAll(/<button[^>]*>(.*?)<\/button>/g)].map((b) => b[1].replaceAll('<!-- -->', ''))
/** Os links que levam à página Conferir a diretoria: o endereço e o texto. */
const paraAPagina = (html: string) =>
  [...html.matchAll(/<a[^>]*href="([^"]*)"[^>]*>(.*?)<\/a>/g)].filter((a) => a[1].startsWith(PAGINA)).map((a) => ({ para: a[1], texto: a[2] }))

describe('a eleição parcial pela aba Documentos (#177)', () => {
  let pecas: Pecas
  before(async () => {
    pecas = await montar<Pecas>(
      'parcial-pelos-documentos',
      `export { LinhaDocumento } from './src/telas/igrejas/componentes'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
    )
  })

  const linha = (d: DocumentoIgreja, podeConferir = true) =>
    renderToStaticMarkup(h(MemoryRouter, null, h(pecas.LinhaDocumento, { d, podeConferir, aoConcluir: () => {} })))

  it('a parcial esperando: o "Conferir" leva à página Conferir a diretoria, e a linha não confere nem recusa', () => {
    const html = linha(PARCIAL)
    assert.deepEqual(paraAPagina(html), [{ para: `${PAGINA}parcial-ficticia`, texto: 'Conferir' }])
    assert.deepEqual(botoes(html), [])
    assert.match(html, /Esperando a conferência/)
  })

  it('os outros documentos esperando continuam conferidos na própria aba (Recusar e Conferir)', () => {
    for (const d of [ALVARA, ATA_NOVA]) {
      const html = linha(d)
      assert.deepEqual(botoes(html), ['Recusar', 'Conferir'], d.id)
      assert.deepEqual(paraAPagina(html), [], d.id)
    }
  })

  it('quem não confere (Minha igreja) não ganha o "Conferir" da parcial', () => {
    const html = linha(PARCIAL, false)
    assert.deepEqual(paraAPagina(html), [])
    assert.deepEqual(botoes(html), [])
  })

  it('a parcial já conferida ou recusada fica só com o selo', () => {
    for (const situacao of ['conferido', 'recusado'] as const) {
      const html = linha({ ...PARCIAL, situacao, conferido_em: '2026-12-21T12:00:00Z', motivo_recusa: situacao === 'recusado' ? 'Teste fictício' : null })
      assert.deepEqual(paraAPagina(html), [], situacao)
      assert.deepEqual(botoes(html), [], situacao)
    }
  })
})
