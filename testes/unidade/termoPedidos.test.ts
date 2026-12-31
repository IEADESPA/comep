// Administração › Termo de uso de dados (issue #204): a lista "Pedidos de exclusão" aparece só para quem responde os
// pedidos, a secretaria e a presidência. O administrador técnico vê as versões e quem aceitou, sem a lista. No próprio
// pedido, em todos os tipos, o aviso fica no lugar da resposta (issue #215): a recusa é do banco, e a tela só a mostra.
// O teste monta a tela de verdade (apoio/montar.ts), com a carga já respondida (apoio/useCarregarDeMentira.ts), e a
// desenha com o React. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import type { NINGUEM_RESPONDE_O_PROPRIO_PEDIDO, PedidoDeExclusao, VersoesDoTermo } from '../../src/dados/privacidade.ts'
import type { Perfil } from '../../src/dados/perfis.ts'
import type { ContextoSessao, ValorSessao } from '../../src/estado/contexto.ts'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'
import { montar } from './apoio/montar.ts'

type Telas = {
  TermoSecretaria: ComponentType
  ContextoSessao: typeof ContextoSessao
  cargaPronta: typeof cargaPronta
  NINGUEM_RESPONDE_O_PROPRIO_PEDIDO: typeof NINGUEM_RESPONDE_O_PROPRIO_PEDIDO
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
}

const EU = 'p-ficticia'

const pedido = (mudancas: Partial<PedidoDeExclusao>): PedidoDeExclusao => ({
  id: 'pedido-1',
  nome: 'Pessoa Fictícia',
  pessoa_id: EU,
  tipo: 'exclusao',
  texto: 'Quero que apaguem a foto antiga (fictícia).',
  etapa: 'pendente',
  resposta: null,
  numero: null,
  respondido_em: null,
  do_pedido: false,
  tem_pedido: false,
  voltar_ate: null,
  sai_em: null,
  limpeza_ligada: false,
  falta: null,
  apagado_em: null,
  desistiu_em: null,
  pode_confirmar: false,
  volta_confirmada_em: null,
  pode_parar: false,
  tem_desligamento: false,
  criado_em: '2026-12-20T10:00:00-03:00',
  responder_ate: '2027-01-04',
  em_aberto: 0,
  ...mudancas,
})

describe('Termo de uso de dados: os pedidos para quem responde (#204) e o próprio pedido (#215)', () => {
  let telas: Telas

  before(async () => {
    telas = await montar<Telas>(
      'termo-pedidos',
      `export { TermoSecretaria } from './src/telas/privacidade/TermoSecretaria'
       export { ContextoSessao } from './src/estado/contexto'
       export { NINGUEM_RESPONDE_O_PROPRIO_PEDIDO } from './src/dados/privacidade'
       export { cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts' },
    )
  })

  function desenhar(perfis: Perfil[], pedidos: PedidoDeExclusao[] = []): string {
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
    telas.cargaPronta.atual = { situacao: 'ok', dados: { ...VERSOES, exclusoes: pedidos } }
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

  // o que só aparece para quem pode responder: o botão que abre a resposta (23.9)
  const FORMULARIO = /<(input|button|fieldset)\b/
  const linhaDe = (html: string, nome: string) =>
    html.split('<li ').map((l) => l.split('</li>')[0]).find((l) => l.includes(`aria-label="Pedido de ${nome}"`)) ?? ''

  for (const tipo of ['exclusao', 'retirada'] as const) {
    it(`no próprio pedido (${tipo}), o aviso fica no lugar da resposta, para a secretaria e a presidência (#215)`, () => {
      for (const perfil of ['secretaria', 'presidencia'] as const) {
        const linha = linhaDe(desenhar([perfil], [pedido({ tipo })]), 'Pessoa Fictícia')
        assert.ok(linha.includes(telas.NINGUEM_RESPONDE_O_PROPRIO_PEDIDO[tipo]), `${perfil}: o aviso`)
        assert.doesNotMatch(linha, FORMULARIO, `${perfil}: nada para preencher nem para tocar`)
        assert.ok(linha.includes('Responder até 04/01/2027'), `${perfil}: o prazo continua`)
        assert.ok(linha.includes('Esperando'), `${perfil}: a situação continua`)
      }
    })

    it(`no pedido de outra pessoa (${tipo}), mesmo com o nome igual, o "Responder" continua, sem o aviso (#215)`, () => {
      const html = desenhar(['secretaria'], [
        pedido({ id: 'pedido-1', tipo }),
        pedido({ id: 'pedido-2', tipo, pessoa_id: 'p-outra' }),
      ])
      const linhas = html.split('<li ').map((l) => l.split('</li>')[0]).filter((l) => l.includes('aria-label="Pedido de Pessoa Fictícia"'))
      assert.equal(linhas.length, 2)
      const linha = linhas[1]
      assert.match(linha, />Responder<\/button>/, 'o botão que abre a resposta')
      assert.ok(!linha.includes(telas.NINGUEM_RESPONDE_O_PROPRIO_PEDIDO[tipo]), 'sem o aviso')
    })

    it(`o próprio pedido (${tipo}) já respondido mostra a resposta, sem o aviso (#215)`, () => {
      const linha = linhaDe(desenhar(['secretaria'], [pedido({ tipo, etapa: 'atendido', respondido_em: '2026-12-21T10:00:00-03:00', resposta: 'Feito (fictício).' })]), 'Pessoa Fictícia')
      assert.ok(linha.includes('Resposta: Feito (fictício).'))
      assert.ok(!linha.includes(telas.NINGUEM_RESPONDE_O_PROPRIO_PEDIDO[tipo]), 'sem o aviso')
      assert.doesNotMatch(linha, FORMULARIO)
    })
  }
})
