// Quem vê e quem faz, nas telas (decisões da coordenação do projeto de 22/12/2026; no banco: testes/banco/quem_ve_quem_faz.test.ts).
//   * Auditoria: o administrador técnico vê que houve uma mudança, onde e quando, sem quem, sem o que mudou e sem o painel.
//   * A ficha do ministro: na própria, a frase fica no lugar do "Arquivar cadastro".
//   * Contribuições: o Conselho Fiscal abre os pagamentos e os recibos de um ministro, sem o cartão que ensina a registrar.
// Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { Perfil } from '../../src/dados/perfis.ts'
import type { ContextoSessao, ValorSessao } from '../../src/estado/contexto.ts'
import { montar } from './apoio/montar.ts'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'
import type { listaPronta } from './apoio/useEmPartesDeMentira.ts'

const EU = '11111111-1111-4111-8111-111111111111'
const OUTRO = '22222222-2222-4222-8222-222222222222'

type Telas = {
  Auditoria: ComponentType
  DetalheMinistro: ComponentType
  PagamentosDoMinistro: ComponentType
  ContextoSessao: typeof ContextoSessao
  NINGUEM_ARQUIVA_A_PROPRIA_FICHA: string
  cargaPronta: typeof cargaPronta
  listaPronta: typeof listaPronta
}

describe('quem vê e quem faz, nas telas (22/12/2026)', () => {
  let telas: Telas

  before(async () => {
    telas = await montar<Telas>(
      'quem-ve-quem-faz',
      `export { Auditoria } from './src/telas/administracao/Auditoria'
       export { DetalheMinistro } from './src/telas/ministros/DetalheMinistro'
       export { PagamentosDoMinistro } from './src/telas/financeiro/PagamentosDoMinistro'
       export { ContextoSessao } from './src/estado/contexto'
       export { NINGUEM_ARQUIVA_A_PROPRIA_FICHA } from './src/dados/associados'
       export { cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'
       export { listaPronta } from './testes/unidade/apoio/useEmPartesDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia', BASE_URL: '/' },
      {
        'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts',
        'src/estado/useEmPartes.ts': 'testes/unidade/apoio/useEmPartesDeMentira.ts',
      },
    )
  })

  function desenhar(perfis: Perfil[], endereco: string): string {
    const sessao: ValorSessao = {
      estado: {
        situacao: 'logado',
        sessao: { usuarioId: 'u-ficticio', email: 'pessoa@exemplo.invalido' } as never,
        conta: { tipo: 'ok', conta: { pessoaId: EU, nome: 'Pessoa Fictícia', perfis, igrejasEmQueSouParte: [] } },
      },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => {},
    }
    return renderToStaticMarkup(
      h(
        MemoryRouter,
        { initialEntries: [endereco] },
        h(
          telas.ContextoSessao.Provider,
          { value: sessao },
          h(
            Routes,
            null,
            h(Route, { path: '/auditoria', element: h(telas.Auditoria) }),
            h(Route, { path: '/ministros/:pessoaId/:aba', element: h(telas.DetalheMinistro) }),
            h(Route, { path: '/financeiro/contribuicoes/ministros/:pessoaId', element: h(telas.PagamentosDoMinistro) }),
          ),
        ),
      ),
    )
  }

  describe('Administração › Auditoria', () => {
    const resumido = { id: 7, tabela: 'mandatos', ocorrido_em: '2026-12-18T13:42:00Z' }
    const inteiro = { ...resumido, operacao: 'INSERT', registro_id: null, dados_antes: null, dados_depois: { pessoa_id: OUTRO }, usuario_id: 'u', quem: 'Rute Fictícia', nomes: { [OUTRO]: 'Lucas Fictício' } }

    it('o administrador técnico: só o Quando e o Onde, sem registro para abrir', () => {
      telas.listaPronta.itens = [resumido]
      const html = desenhar(['admin_tecnico'], '/auditoria')
      const lista = html.slice(html.indexOf('<ol '), html.indexOf('</ol>'))
      assert.match(lista, /18\/12 · 10:42/)
      assert.match(lista, /class="chip/)
      assert.doesNotMatch(lista, /<button|<strong/)
      assert.ok(html.includes('<span>Quando</span><span>Onde</span></div>'), 'o cabeçalho tem as duas colunas')
      assert.doesNotMatch(html, /O antes e o depois|O que fez|<span>Quem<\/span>|por pessoa/)
      assert.ok(html.includes('placeholder="Buscar por assunto"'))
    })

    it('a presidência, também quem soma os dois perfis: tudo como antes', () => {
      telas.listaPronta.itens = [inteiro]
      for (const perfis of [['presidencia'], ['admin_tecnico', 'presidencia']] as Perfil[][]) {
        const html = desenhar(perfis, '/auditoria')
        assert.ok(html.includes('Rute Fictícia') && html.includes('O antes e o depois') && html.includes('<span>O que fez</span>'))
        assert.ok(html.includes('placeholder="Buscar por pessoa ou assunto"'))
      }
    })
  })

  describe('Ministros › a ficha › Situação', () => {
    const situacao = (pessoaId: string) => {
      const associado = {
        id: 'a1', pessoa_id: pessoaId, numero_registro: 1234, situacao: 'ativo', forma_admissao: 'cadastro_inicial', admitido_em: '2021-06-01', assembleia_data: null,
        assembleia_ata: null, observacoes: null, nome: 'Pessoa Fictícia', email: null, telefone: null, tem_login: false, titulo_id: null, titulo: 'Evangelista',
        igreja_id: null, igreja: null, funcao: null, jubilado: false, pastor_presidente: false, categoria_contribuicao: 'nao_presidente',
      }
      const ficha = { associado, titulos: [], vinculos: [], identidade: { cpf: null, nome_pai: null, nome_mae: null }, pendencias: [] }
      // a mesma resposta serve à ficha e à lista (vazia) das notas da secretaria
      const dados = Object.assign([], { ficha, titulos: [], igrejas: [], valores: [], situacao: null, aLigar: null, suspensao: null, falta: { faltou: [], erro: '' } })
      telas.cargaPronta.atual = { situacao: 'ok', dados }
      return desenhar(['secretaria'], `/ministros/${pessoaId}/situacao`)
    }

    it('na própria ficha, a frase do banco no lugar do botão; na de outra pessoa, o botão', () => {
      // o mesmo texto do banco (testes/banco/quem_ve_quem_faz.test.ts)
      assert.equal(telas.NINGUEM_ARQUIVA_A_PROPRIA_FICHA, 'Ninguém arquiva a própria ficha: outra pessoa da secretaria ou da presidência precisa fazer isso.')
      const minha = situacao(EU)
      assert.ok(minha.includes(telas.NINGUEM_ARQUIVA_A_PROPRIA_FICHA))
      assert.doesNotMatch(minha, />Arquivar cadastro<\/summary>/)
      const deOutro = situacao(OUTRO)
      assert.ok(!deOutro.includes(telas.NINGUEM_ARQUIVA_A_PROPRIA_FICHA))
      assert.match(deOutro, />Arquivar cadastro<\/summary>/)
    })
  })

  describe('Financeiro › Contribuições › um ministro', () => {
    it('o Conselho Fiscal vê os recibos; o cartão que ensina a registrar é de quem registra', () => {
      const recibo = {
        id: 'r-1', ano: 2026, numero: 58, origem: 'contribuicao', nome: 'Ev. Fictício', valor: 20, forma: 'PIX', confirmado_em: '2026-12-10T12:00:00Z', situacao: 'valido',
        tipo: 'mensal', competencia: '2026-12-01', exercicio: 2026,
      }
      telas.cargaPronta.atual = {
        situacao: 'ok',
        dados: { situacao: { nome: 'Ev. Fictício', numero_registro: 12, jubilado: false, em_dia: true }, plano: 'mensal', recibos: [recibo] },
      }
      const endereco = `/financeiro/contribuicoes/ministros/${OUTRO}`
      for (const perfil of ['conselho_fiscal', 'tesouraria'] as const) {
        const html = desenhar([perfil], endereco)
        assert.ok(html.includes('href="/financeiro/recibos/r-1"') && html.includes('0058/2026'), perfil)
        assert.equal(html.includes('De onde sai o recibo'), perfil === 'tesouraria', perfil)
      }
    })
  })
})
