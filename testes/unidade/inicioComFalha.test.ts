// O Início diz a verdade quando a busca falha (issue #179, 17/12/2026): sem internet, ou com uma parte da busca falhando,
// a tela avisa o que não chegou, com o "Tentar de novo", e não "Nada esperando por você agora." nem "Fazer o meu pedido"
// para quem já pediu. E o Início não consulta os módulos "Em breve": quem decide é o `pronto` do menu. O teste monta as
// telas e o cliente de verdade (testes/unidade/apoio/montar.ts), com um servidor de mentira. Rodar: npm test

import assert from 'node:assert/strict'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType, type ReactNode } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import type { ITENS_MENU } from '../../src/componentes/menu.ts'
import type { MinhaConta } from '../../src/dados/perfis.ts'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import type { agendaProxima, BlocosDoInicio, leiturasDoInicio, paraVoce } from '../../src/estado/resumos.ts'
import { proximaCarga } from '../../src/utilitarios/carga.ts'
import { NAO_FOI_POSSIVEL, SEM_CONEXAO } from '../../src/utilitarios/mensagemDeErro.ts'
import { montar } from './apoio/montar.ts'
import type { buscaPedida, cargaPronta } from './apoio/useCarregarDeMentira.ts'

type Modulo = {
  ParaVoce: ComponentType<{ conta: MinhaConta; titulo: string; juntos: BlocosDoInicio }>
  Agenda: ComponentType<{ conta: MinhaConta; juntos: BlocosDoInicio }>
  Inicio: ComponentType
  InicioSemPerfil: ComponentType<{ pessoaId: string }>
  ContextoSessao: React.Context<ValorSessao | null>
  ITENS_MENU: typeof ITENS_MENU
  paraVoce: typeof paraVoce
  agendaProxima: typeof agendaProxima
  leiturasDoInicio: typeof leiturasDoInicio
  buscaPedida: typeof buscaPedida
  cargaPronta: typeof cargaPronta
}

const conta = (...perfis: MinhaConta['perfis']): MinhaConta => ({ pessoaId: 'p-ficticia', nome: 'Pb. Fictício', perfis })
const presidencia = conta('presidencia')
const ministro = conta('ministro')

const VAZIO = 'Nada esperando por você agora.'
const DE_NOVO = /<button[^>]*>Tentar de novo<\/button>/

/** As consultas dos módulos que hoje estão em "Em breve", e o módulo de cada uma (o mesmo caminho do menu). */
const DOS_FECHADOS: Record<string, string> = {
  '/rest/v1/rpc/listar_votacoes': '/votacoes',
  '/rest/v1/rpc/listar_pedidos_age': '/assembleias',
  '/rest/v1/rpc/minhas_faltas': '/assembleias',
  '/rest/v1/encontros': '/assembleias',
  '/rest/v1/justificativas_falta': '/assembleias',
  '/rest/v1/eventos': '/eventos',
  '/rest/v1/emprestimos': '/patrimonio',
}

const TODAS = [
  ...Object.keys(DOS_FECHADOS),
  '/rest/v1/pedidos_associacao',
  '/rest/v1/pedidos_troca_igreja',
  '/rest/v1/pedidos_correcao',
  '/rest/v1/lancamentos',
  '/rest/v1/informes_pagamento',
  '/rest/v1/esclarecimentos',
  '/rest/v1/rpc/situacao_contribuicao_de',
  '/rest/v1/cobrancas',
  '/rest/v1/rpc/minha_igreja',
  '/rest/v1/rpc/listar_duvidas_quem_preside',
  '/rest/v1/rpc/prazos_dos_perfis',
]

describe('o Início quando a busca falha', () => {
  let m: Modulo
  const fetchDeVerdade = globalThis.fetch
  /** Os caminhos que chegaram ao servidor de mentira. */
  let pedidos: string[]
  /** Os caminhos que respondem com erro ('tudo': nenhum responde, sem internet). */
  let comErro: readonly string[] | 'tudo'
  /** O que o servidor responde em cada caminho (o resto: nenhuma linha). */
  let respostas: Record<string, unknown>

  before(async () => {
    m = await montar<Modulo>(
      'inicio-com-falha',
      `export { ParaVoce, Agenda, Inicio, InicioSemPerfil } from './src/telas/inicio/Inicio'
       export { ContextoSessao } from './src/estado/contexto'
       export { ITENS_MENU } from './src/componentes/menu'
       export { paraVoce, agendaProxima, leiturasDoInicio } from './src/estado/resumos'
       export { buscaPedida, cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts' },
    )
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      const caminho = new URL(String(endereco)).pathname
      pedidos.push(caminho)
      if (comErro === 'tudo') throw new TypeError('Failed to fetch')
      if (comErro.includes(`interrompida ${caminho}`)) throw new DOMException('Fetch is aborted', 'AbortError')
      if (comErro.includes(caminho)) return new Response('{"code":"XX000","message":"falha de mentira"}', { status: 500, headers: { 'content-type': 'application/json' } })
      const corpo = respostas[caminho] ?? (caminho.includes('/rpc/') ? null : [])
      const linhas = Array.isArray(corpo) ? corpo.length : 1
      return new Response(init?.method === 'HEAD' ? null : JSON.stringify(corpo), {
        headers: { 'content-type': 'application/json', 'content-range': `0-0/${linhas}` },
      })
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(() => {
    pedidos = []
    comErro = []
    respostas = {}
    m.cargaPronta.atual = { situacao: 'carregando' }
  })

  const sessao: ValorSessao = {
    estado: { situacao: 'logado', sessao: { usuarioId: 'u-ficticio', email: 'pastor@exemplo.invalido' } as never, conta: null },
    sair: async () => {},
    saindo: false,
    recarregarConta: () => {},
  }
  const desenhar = (tela: ReactNode) =>
    renderToStaticMarkup(h(MemoryRouter, null, h(m.ContextoSessao.Provider, { value: sessao }, tela))).replaceAll('\u00a0', ' ')
  /** Abre o bloco: a tela pede a busca, o servidor de mentira responde e a tela se desenha de novo. */
  async function abrir(tela: ReactNode): Promise<string> {
    desenhar(tela)
    m.cargaPronta.atual = proximaCarga({ situacao: 'carregando' }, await m.buscaPedida.atual())
    return desenhar(tela)
  }
  const juntos = (c: MinhaConta): BlocosDoInicio => ({ leituras: m.leiturasDoInicio(c.pessoaId), versao: 0, recarregar: () => {} })
  const paraVoceDe = (c: MinhaConta) => h(m.ParaVoce, { conta: c, titulo: 'Precisa de você', juntos: juntos(c) })

  describe('"Precisa de você" e "Para você" (I1)', () => {
    it('nada chegou: só o erro com o "Tentar de novo", e não "Nada esperando por você agora." nem a lista do que faltou', async () => {
      // o Conselho Fiscal tem uma busca só, que o cliente do banco não repete sozinho (nas leituras das tabelas, ele
      // tenta de novo por uns 7 s quando a internet cai): aqui, sem internet; nos outros, o servidor com erro
      comErro = 'tudo'
      const semInternet = await abrir(paraVoceDe(conta('conselho_fiscal')))
      comErro = TODAS
      const telas = [[semInternet, SEM_CONEXAO], [await abrir(paraVoceDe(presidencia)), NAO_FOI_POSSIVEL], [await abrir(paraVoceDe(ministro)), NAO_FOI_POSSIVEL]]
      for (const [html, mensagem] of telas) {
        for (const errado of [VAZIO, 'Carregando', 'Não carregou']) assert.ok(!html.includes(errado), `${errado}: ${html}`)
        assert.ok(html.includes(mensagem), html)
        assert.match(html, DE_NOVO)
      }
    })

    it('com uma parte falhando: mostra o que chegou e diz o que não chegou', async () => {
      comErro = ['/rest/v1/informes_pagamento', '/rest/v1/pedidos_troca_igreja']
      respostas = { '/rest/v1/pedidos_associacao': [{}, {}] }
      const html = await abrir(paraVoceDe(presidencia))
      assert.match(html, /<strong>2<\/strong> <span[^>]*>pedidos de associação para analisar/)
      assert.ok(html.includes('Não carregou: os pedidos de troca de igreja e os comprovantes de pagamento.'), html)
      assert.match(html, DE_NOVO)
    })

    it('com uma parte falhando e nada no resto: não afirma que não há nada', async () => {
      comErro = ['/rest/v1/informes_pagamento']
      const html = await abrir(paraVoceDe(presidencia))
      assert.ok(!html.includes(VAZIO), html)
      assert.ok(html.includes('Não carregou: os comprovantes de pagamento.'), html)
    })

    it('tudo chegou e não há nada: "Nada esperando por você agora.", sem aviso', async () => {
      const html = await abrir(paraVoceDe(presidencia))
      assert.ok(html.includes(VAZIO), html)
      assert.doesNotMatch(html, DE_NOVO)
    })

    it('os perfis com data (#102): quem deixou o cargo e quem vence em 7 dias, só para a presidência', async () => {
      const perfil = { pessoa_id: 'p-outra', nome: 'Carlos Fictício', perfil: 'tesouraria', valido_ate: '2027-01-17', nao_sai: false, guardada: false, deixou: { cargo: '1º tesoureiro', em: '2027-01-10' } }
      const vence = { id: 'v', pessoa_id: 'p-lucas', nome: 'Lucas Fictício', perfil: 'secretaria', valido_ate: '2027-01-22', nao_sai: false, guardada: false, deixou: null }
      respostas = { '/rest/v1/rpc/prazos_dos_perfis': { hoje: '2027-01-15', perfis: [vence, { id: 'c', ...perfil }] } }
      const html = await abrir(paraVoceDe(presidencia))
      assert.match(html, /href="\/acessos\?perfil=c".*Carlos Fictício deixou o cargo de 1º tesoureiro\..*Rever.*href="\/acessos\?perfil=v".*O perfil de Lucas Fictício vence em 7 dias\..*Mudar a data/)
      pedidos = []
      await abrir(paraVoceDe(conta('secretaria')))
      assert.ok(!pedidos.includes('/rest/v1/rpc/prazos_dos_perfis'))
      comErro = ['/rest/v1/rpc/prazos_dos_perfis']
      const faltou = await abrir(paraVoceDe(presidencia))
      assert.ok(faltou.includes('Não carregou: as datas dos perfis de acesso.'), faltou)
    })

    it('a igreja do pastor que não chegou também entra no aviso', async () => {
      comErro = ['/rest/v1/rpc/minha_igreja']
      const html = await abrir(paraVoceDe(ministro))
      assert.ok(html.includes('Não carregou: a situação da sua igreja.'), html)
    })

    it('a busca interrompida pelo navegador diz "tente de novo", e não "pode ter sido gravado"', async () => {
      comErro = ['interrompida /rest/v1/rpc/minha_igreja']
      const html = await abrir(paraVoceDe(ministro))
      assert.ok(html.includes(`Não carregou: a situação da sua igreja.</strong> ${NAO_FOI_POSSIVEL}`), html)
    })

    it('o ministro em dia, com as cobranças que não chegaram: não afirma "Nenhuma contribuição em aberto"', async () => {
      respostas = { '/rest/v1/rpc/situacao_contribuicao_de': [{ em_dia: true, jubilado: false, cobrancas_vencidas: 0 }] }
      const certo = await abrir(paraVoceDe(ministro))
      assert.ok(certo.includes('Você está em dia.') && certo.includes('Nenhuma contribuição em aberto'), certo)
      comErro = ['/rest/v1/cobrancas']
      const html = await abrir(paraVoceDe(ministro))
      assert.ok(html.includes('Você está em dia.'), html)
      assert.ok(!html.includes('Nenhuma contribuição em aberto'), html)
      assert.ok(html.includes('Não carregou: a sua próxima contribuição.'), html)
    })
  })

  describe('os módulos "Em breve" (I3)', () => {
    /** Abre os módulos por um momento, como no dia em que o `pronto` virar `true`. */
    async function comAbertos(caminhos: readonly string[], acao: () => Promise<void>) {
      const itens = m.ITENS_MENU.filter((i) => caminhos.includes(i.caminho))
      assert.equal(itens.length, caminhos.length)
      const antes = itens.map((i) => i.pronto)
      itens.forEach((i) => (i.pronto = true))
      try {
        await acao()
      } finally {
        itens.forEach((i, n) => (i.pronto = antes[n]))
      }
    }
    const abertosAgora = () => m.ITENS_MENU.filter((i) => i.pronto).map((i) => i.caminho)

    it('o Início não consulta o módulo que ainda não abriu', async () => {
      for (const c of [ministro, presidencia, conta('presidencia', 'ministro'), conta('secretaria'), conta('presidente_igreja')]) {
        pedidos = []
        await m.paraVoce(c)
        await m.agendaProxima(c.perfis)
        const indevidos = pedidos.filter((p) => p in DOS_FECHADOS && !abertosAgora().includes(DOS_FECHADOS[p]))
        assert.deepEqual(indevidos, [], `${c.perfis}`)
        assert.ok(pedidos.length > 0, `${c.perfis}: o que está aberto continua`)
      }
    })

    it('quando o módulo abre, a consulta volta sozinha', async () => {
      const ambos = conta('presidencia', 'ministro')
      for (const modulo of new Set(Object.values(DOS_FECHADOS))) {
        await comAbertos([modulo], async () => {
          pedidos = []
          await m.paraVoce(ambos)
          for (const [caminho, dele] of Object.entries(DOS_FECHADOS)) {
            if (dele === modulo) assert.ok(pedidos.includes(caminho), `${modulo} aberto: faltou ${caminho}`)
          }
        })
      }
      await comAbertos(['/assembleias', '/eventos'], async () => {
        pedidos = []
        await m.agendaProxima(ambos.perfis)
        assert.deepEqual([...pedidos].sort(), ['/rest/v1/encontros', '/rest/v1/eventos'])
      })
    })

    it('a agenda que não chegou não vira "Nada marcado para os próximos dias."', async () => {
      await comAbertos(['/assembleias', '/eventos'], async () => {
        const tela = h(m.Agenda, { conta: presidencia, juntos: juntos(presidencia) })
        comErro = ['/rest/v1/eventos']
        const parte = await abrir(tela)
        assert.ok(!parte.includes('Nada marcado'), parte)
        assert.ok(parte.includes('Não carregou: os eventos.'), parte)
        comErro = TODAS
        const nada = await abrir(tela)
        assert.ok(!nada.includes('Nada marcado') && nada.includes(NAO_FOI_POSSIVEL), nada)
        assert.match(nada, DE_NOVO)
      })
    })

    it('"Hoje e próximos dias" só aparece no Início da diretoria quando as assembleias ou os eventos abrirem (22/12/2026)', async () => {
      const inicio = (de: MinhaConta) =>
        renderToStaticMarkup(
          h(MemoryRouter, null, h(m.ContextoSessao.Provider, { value: { ...sessao, estado: { ...sessao.estado, conta: { tipo: 'ok', conta: de } } as never } }, h(m.Inicio))),
        )
      const tem = (de: MinhaConta) => inicio(de).includes('Hoje e próximos dias')
      const fechados = () => assert.deepEqual([presidencia, conta('secretaria'), conta('tesouraria', 'ministro')].map(tem), [false, false, false])
      fechados()
      assert.ok(inicio(presidencia).includes('Precisa de você'), 'o resto do Início continua')
      await comAbertos(['/assembleias'], async () => assert.equal(tem(presidencia), true))
      await comAbertos(['/eventos'], async () => assert.equal(tem(presidencia), true))
      fechados()
    })

    it('a presença na assembleia que não chegou não vira "Confirme a presença"', async () => {
      await comAbertos(['/assembleias'], async () => {
        respostas = {
          '/rest/v1/encontros': [{ id: 'e-ficticio', tipo: 'ago', titulo: 'AGO fictícia', situacao: 'convocado', inicio: '2099-04-28T22:30:00Z', local: null }],
        }
        assert.ok((await abrir(paraVoceDe(ministro))).includes('Confirme a presença'))
        comErro = ['/rest/v1/encontro_presencas']
        const html = await abrir(paraVoceDe(ministro))
        assert.ok(!html.includes('Confirme a presença'), html)
        assert.ok(html.includes('Não carregou: a sua presença na assembleia.'), html)
      })
    })
  })

  describe('quem ainda não tem perfil (I2)', () => {
    const tela = () => h(m.InicioSemPerfil, { pessoaId: 'p-ficticia' })

    it('o pedido que não chegou: o erro com o "Tentar de novo", e não "Fazer o meu pedido"', () => {
      m.cargaPronta.atual = { situacao: 'erro', erro: SEM_CONEXAO }
      const html = desenhar(tela())
      assert.ok(!html.includes('Fazer o meu pedido'), html)
      assert.ok(html.includes('O seu pedido de associação') && html.includes(SEM_CONEXAO), html)
      assert.match(html, DE_NOVO)
      assert.ok(html.includes('Enquanto isso'), 'o resto da tela fica')
    })

    it('quem não pediu continua com os passos e o "Fazer o meu pedido"', () => {
      m.cargaPronta.atual = { situacao: 'ok', dados: null }
      const html = desenhar(tela())
      assert.ok(html.includes('Os passos do pedido') && html.includes('Fazer o meu pedido'), html)
    })
  })
})
