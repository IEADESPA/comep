// Administração › Termo de uso de dados (issue #204): a lista "Pedidos de exclusão" aparece só para quem responde os
// pedidos, a secretaria e a presidência. O administrador técnico vê as versões e quem aceitou, sem a lista.
// O teste monta a tela de verdade (apoio/montar.ts), com a carga já respondida (apoio/useCarregarDeMentira.ts), e a
// desenha com o React. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import type { VersoesDoTermo } from '../../src/dados/privacidade.ts'
import type { Perfil } from '../../src/dados/perfis.ts'
import type { ContextoSessao, ValorSessao } from '../../src/estado/contexto.ts'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'
import { montar } from './apoio/montar.ts'

type Telas = {
  TermoSecretaria: ComponentType
  ContextoSessao: typeof ContextoSessao
  cargaPronta: typeof cargaPronta
}

const SECAO = 'Pedidos de exclusão'

const VERSOES: VersoesDoTermo = {
  pessoas: 3,
  versoes: [
    {
      id: 'v1',
      versao: 1,
      resumo: [],
      partes: [],
      mudancas: [],
      minuta: true,
      vale_a_partir: '2026-11-21',
      publicado_em: '2026-11-21T10:00:00-03:00',
      aceites: 2,
      faltam: 1,
    } as unknown as VersoesDoTermo['versoes'][number],
  ],
  pedidos: [],
}

describe('Termo de uso de dados: a lista de pedidos só para quem responde (#204)', () => {
  let telas: Telas

  before(async () => {
    telas = await montar<Telas>(
      'termo-pedidos',
      `export { TermoSecretaria } from './src/telas/privacidade/TermoSecretaria'
       export { ContextoSessao } from './src/estado/contexto'
       export { cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts' },
    )
  })

  function desenhar(perfis: Perfil[]): string {
    const sessao: ValorSessao = {
      estado: {
        situacao: 'logado',
        sessao: { usuarioId: 'u-ficticio', email: 'pessoa@exemplo.invalido' } as never,
        conta: { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Pessoa Fictícia', perfis, igrejasEmQueSouParte: [] } },
      },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => {},
    }
    telas.cargaPronta.atual = { situacao: 'ok', dados: VERSOES }
    return renderToStaticMarkup(
      h(MemoryRouter, { initialEntries: ['/configuracoes/termo'] }, h(telas.ContextoSessao.Provider, { value: sessao }, h(telas.TermoSecretaria))),
    )
  }

  it('a secretaria e a presidência veem a lista', () => {
    for (const perfil of ['secretaria', 'presidencia'] as const) {
      const html = desenhar([perfil])
      assert.ok(html.includes(SECAO), `${perfil}: a lista aparece`)
      assert.ok(html.includes('Nenhum pedido.'), `${perfil}: a lista vazia diz que não há pedido`)
    }
  })

  it('o administrador técnico vê as versões e quem aceitou, sem a lista de pedidos', () => {
    const html = desenhar(['admin_tecnico'])
    assert.ok(html.includes('Versão 1'), 'as versões aparecem')
    assert.ok(html.includes('Aceitaram a versão 1'), 'quem aceitou aparece')
    assert.ok(!html.includes(SECAO), 'sem a lista de pedidos')
    assert.ok(!html.includes('Nenhum pedido.'), 'sem o "Nenhum pedido." de engano')
  })
})
