// O botão de sair (no menu do computador e na tela do termo) enquanto a sessão termina: diz "Saindo…" e não aceita outro
// toque. Antes de sair, o sistema desliga os avisos do aparelho e pode esperar até 3 segundos. As telas são as de verdade,
// desenhadas pelo React. O do menu do celular só aparece com o menu aberto, o que este desenho não faz. Rodar: npm test

import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { createElement as h, type ComponentType, type Context } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import type { Termo } from '../../src/dados/privacidade.ts'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { montar } from './apoio/montar.ts'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'

type Telas = {
  ContextoSessao: Context<ValorSessao | null>
  Layout: ComponentType
  PortaoDoTermo: ComponentType
  cargaPronta: typeof cargaPronta
}

describe('o botão de sair enquanto a sessão termina', () => {
  const globais = globalThis as unknown as Record<string, unknown>
  let telas: Telas
  before(async () => {
    globais.window = {}
    telas = await montar<Telas>(
      'saindo',
      `export { ContextoSessao } from './src/estado/contexto'
       export { Layout } from './src/componentes/Layout'
       export { PortaoDoTermo } from './src/telas/privacidade/Termo'
       export { cargaPronta } from './src/estado/useCarregar'`,
      {},
      {
        'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts',
        'src/componentes/AvisoVersaoNova.tsx': 'testes/unidade/apoio/semAvisoDaVersao.ts',
      },
    )
    // a tela do termo depois dos 7 dias do "Agora não": só aceitar ou sair
    const termo: Termo = { id: 't-ficticio', versao: 1, resumo: [], partes: [], mudancas: [], minuta: false, vale_a_partir: '2026-12-01', publicado_em: null }
    telas.cargaPronta.atual = { situacao: 'ok', dados: { do_comep: true, atual: termo, proxima: null, pedir: termo, pode_adiar: false } }
  })
  after(() => delete globais.window)

  /** O botão de sair da tela, como o navegador o recebe. */
  function botao(tela: 'Layout' | 'PortaoDoTermo', saindo: boolean): string {
    const valor: ValorSessao = {
      estado: {
        situacao: 'logado',
        sessao: { usuarioId: 'u-ficticia', email: null },
        conta: { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Irmã Fictícia', perfis: ['ministro'], igrejasEmQueSouParte: [] } },
      },
      sair: async () => {},
      saindo,
      recarregarConta: () => {},
    }
    const html = renderToStaticMarkup(h(MemoryRouter, null, h(telas.ContextoSessao.Provider, { value: valor }, h(telas[tela]))))
    const achados = (html.match(/<button.*?<\/button>/g) ?? []).filter((b) => /(Sair|Saindo…|Sair do sistema)<\/button>$/.test(b))
    assert.equal(achados.length, 1, tela)
    return achados[0]
  }

  for (const [tela, texto] of [['Layout', 'Sair'], ['PortaoDoTermo', 'Sair do sistema']] as const) {
    it(`"${texto}" vira "Saindo…" e não aceita outro toque`, () => {
      assert.ok(botao(tela, false).endsWith(`${texto}</button>`))
      assert.doesNotMatch(botao(tela, false), /disabled/)
      assert.ok(botao(tela, true).endsWith('Saindo…</button>'))
      assert.match(botao(tela, true), /disabled=""/)
    })
  }
})
