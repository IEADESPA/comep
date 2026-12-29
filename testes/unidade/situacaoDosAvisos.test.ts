// Administração › Avisos e notificações (#229): quantos avisos esperam o envio ao celular e desde quando, também com o
// envio ligado; e o que está atrasado, em destaque. A tela é a de verdade, com a carga de mentira
// (apoio/useCarregarDeMentira.ts). O que conta como atraso, no banco: testes/banco/situacao_dos_avisos.test.ts.
// Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { createElement as h, type ComponentType, type Context } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import type { SituacaoDosAvisos } from '../../src/dados/notificacoes.ts'
import type { Perfil } from '../../src/dados/perfis.ts'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { montar } from './apoio/montar.ts'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'

type Modulo = { SituacaoDosAvisosPagina: ComponentType; cargaPronta: typeof cargaPronta; ContextoSessao: Context<ValorSessao | null> }

const SITUACAO: SituacaoDosAvisos = {
  pessoas: 40, ativaram: 12, recusaram: 3, aparelhos: 14, pessoas_com_aparelho: 12, ultimo_envio: '2026-12-28T17:30:00Z', notificacoes_7_dias: 25,
  esperando_envio: 0, esperando_desde: null, atrasados: 0, atrasados_desde: null, pessoas_sem_receber: 0,
}
const sessaoDe = (perfis: Perfil[]): ValorSessao => ({
  estado: { situacao: 'logado', sessao: { usuarioId: 'u-ficticio', email: 'pessoa@exemplo.invalid' } as never, conta: { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Pessoa Fictícia', perfis } } },
  sair: async () => {},
  saindo: false,
  recarregarConta: () => {},
})
const LIGADO = 'Ligado. Os avisos chegam ao celular'
const ATRASO = 'O normal é o aviso sair em poucos minutos; depois de 30, conta como atraso.'

describe('Avisos e notificações: o que espera o envio ao celular (#229)', () => {
  let comChave: Modulo
  let semChave: Modulo

  before(async () => {
    const montarCom = (nome: string, env: Record<string, string>) =>
      montar<Modulo>(
        nome,
        `export { SituacaoDosAvisosPagina } from './src/telas/avisos/SituacaoDosAvisos'
         export { cargaPronta } from './src/estado/useCarregar'
         export { ContextoSessao } from './src/estado/contexto'`,
        { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia', ...env },
        { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts' },
      )
    comChave = await montarCom('situacao-dos-avisos', { VITE_VAPID_PUBLICA: 'chave-publica-ficticia' })
    semChave = await montarCom('situacao-dos-avisos-sem-chave', {})
  })

  /** O bloco "O envio para o celular", só o texto, para quem tem estes perfis. */
  function envio(mudancas: Partial<SituacaoDosAvisos>, m: Modulo = comChave, perfis: Perfil[] = ['secretaria']) {
    m.cargaPronta.atual = { situacao: 'ok', dados: { ...SITUACAO, ...mudancas } }
    const html = renderToStaticMarkup(h(MemoryRouter, null, h(m.ContextoSessao.Provider, { value: sessaoDe(perfis) }, h(m.SituacaoDosAvisosPagina))))
    const bloco = /<section class="bloco" aria-labelledby="titulo-envio-celular">(.*?)<\/section>/s.exec(html)![1]
    return { texto: bloco.replace(/<\/(p|h2)>/g, ' ').replace(/<[^>]+>/g, '').replaceAll('&quot;', '"').replace(/\s+/g, ' ').trim(), destaque: bloco.includes('faixa-aviso') }
  }

  it('nada esperando: diz que está ligado e que nada espera', () => {
    const { texto, destaque } = envio({})
    assert.ok(texto.includes(LIGADO) && texto.includes('Nenhum aviso está esperando o envio.'), texto)
    assert.equal(destaque, false)
  })

  it('ligado e com avisos no prazo: quantos e desde quando, na hora de Parauapebas, sem destaque', () => {
    const varios = envio({ esperando_envio: 3, esperando_desde: '2026-12-29T01:32:00+00:00' })
    assert.ok(varios.texto.includes('3 avisos esperam o envio, o mais antigo desde 28/12/2026 às 22h32. O sistema manda a cada 5 minutos; quem escolheu o silêncio à noite recebe a partir das 7h.'), varios.texto)
    assert.ok(varios.texto.includes(LIGADO))
    assert.equal(varios.destaque, false)
    assert.ok(envio({ esperando_envio: 1, esperando_desde: '2026-12-28T17:32:00Z' }).texto.includes('1 aviso espera o envio, desde 28/12/2026 às 14h32.'))
  })

  it('atrasados: o destaque diz quantos, desde quando e o que fazer, e a tela não diz mais que os avisos chegam', () => {
    const { texto, destaque } = envio({ esperando_envio: 9, esperando_desde: '2026-12-28T12:00:00Z', atrasados: 4, atrasados_desde: '2026-12-28T13:05:00Z' })
    assert.equal(destaque, true)
    assert.ok(texto.includes(`4 avisos atrasados, o mais antigo desde 28/12/2026 às 10h05. ${ATRASO} O envio pode ter parado: avise a equipe técnica.`), texto)
    assert.ok(texto.includes('Ao todo, 9 avisos esperam o envio.'), texto)
    assert.ok(!texto.includes(LIGADO))
    const um = envio({ esperando_envio: 1, esperando_desde: '2026-12-28T13:00:00Z', atrasados: 1, atrasados_desde: '2026-12-28T13:00:00Z' }).texto
    assert.ok(um.includes('1 aviso atrasado, desde 28/12/2026 às 10h.') && !um.includes('Ao todo'), um)
  })

  it('os envios falhando (#253): o destaque diz para quantas pessoas, desde quando e o que fazer, no lugar do "Ligado" e do atraso', () => {
    const FALHARAM = 'Os últimos envios ao celular falharam. Nenhum deu certo desde 28/12/2026 às 10h, e os avisos de 5 pessoas ficaram só no sino.'
    const NOITE = 'À noite, quem escolheu o silêncio só recebe a partir das 7h.'
    const falha = { pessoas_sem_receber: 5, ultimo_envio: '2026-12-28T13:00:00Z' }
    const { texto, destaque } = envio(falha)
    assert.equal(destaque, true)
    assert.equal(
      texto,
      `O envio para o celular ${FALHARAM} Para saber se já estão chegando, mande um recado de teste a um ministro que ativou os avisos: na ficha dele, "Falar pelo WhatsApp" e depois "Mandar pelo aplicativo". Se chegar ao celular, este destaque some. Se não chegar em 15 minutos, avise a equipe técnica. ${NOITE}`,
    )
    assert.equal(envio(falha, comChave, ['presidencia']).texto, texto)
    assert.equal(envio(falha, comChave, ['admin_tecnico', 'secretaria']).texto, texto, 'quem tem os dois perfis manda recado')
    // o administrador técnico não manda recado, e a equipe técnica é ele
    assert.equal(
      envio(falha, comChave, ['admin_tecnico']).texto,
      `O envio para o celular ${FALHARAM} Para saber se já estão chegando, peça à secretaria que mande um recado de teste a um ministro que ativou os avisos. Se chegar ao celular, este destaque some. Se não chegar em 15 minutos, siga o roteiro em docs/avisos-no-celular.md. ${NOITE}`,
    )
    // com avisos na fila: quantos e desde quando, sem um segundo destaque
    const comFila = envio({ ...falha, esperando_envio: 3, esperando_desde: '2026-12-28T13:05:00Z', atrasados: 2, atrasados_desde: '2026-12-28T13:05:00Z' }).texto
    assert.ok(comFila.endsWith('a partir das 7h. 3 avisos esperam o envio, o mais antigo desde 28/12/2026 às 10h05.'), comFila)
    assert.ok(!comFila.includes('atrasado'), comFila)
    // nenhum envio certo até hoje: a falha explica mais que o "ainda não houve envio"
    const nunca = envio({ ...falha, ultimo_envio: null }).texto
    assert.ok(nunca.includes('Nenhum deu certo até agora, e os avisos de 5 pessoas ficaram só no sino.') && !nunca.includes('ainda não houve envio'), nunca)
  })

  it('ainda não ligado: a frase de antes, agora com desde quando', () => {
    const espera = { esperando_envio: 2, esperando_desde: '2026-12-28T13:00:00Z', atrasados: 2, atrasados_desde: '2026-12-28T13:00:00Z' }
    const semEnvio = envio({ ...espera, ultimo_envio: null })
    assert.ok(semEnvio.texto.includes('ainda não houve envio. Confira se a função de envio está publicada e agendada. 2 avisos esperam o envio, o mais antigo desde 28/12/2026 às 10h.'), semEnvio.texto)
    assert.ok(envio(espera, semChave).texto.includes('mas não chegam ao celular. 2 avisos esperam o envio, o mais antigo desde 28/12/2026 às 10h.'))
    assert.ok(!envio({}, semChave).texto.includes('esperando o envio'), 'sem nada na fila, só a frase de antes')
  })
})
