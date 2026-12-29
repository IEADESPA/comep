// As votações e a presença na tela, com as decisões de 22/12/2026 (issue #109): no voto secreto com menos de 5 votos, só
// "Aprovado" ou "Não aprovado", sem nenhum número dos votos; no voto aberto, ninguém vê a parcial; com o prazo vencido, a
// tela não oferece mais o Cancelar; e a credencial vencida marca a presença, com o aviso. O teste desenha as telas de
// verdade, com a busca já respondida. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { Deliberacao, EncontroCompleto } from '../../src/dados/encontros.ts'
import type { ResultadoVotacao, Votacao } from '../../src/dados/votacoes.ts'
import type { ContextoSessao, ValorSessao } from '../../src/estado/contexto.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'

const FRASE = 'Voto secreto com menos de 5 votos: o placar não aparece, para ninguém descobrir o voto de ninguém.'
const ENV = { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia', BASE_URL: '/' }

const encontro: EncontroCompleto = {
  id: 'e1',
  tipo: 'age',
  titulo: 'AGE fictícia',
  inicio: '2026-12-29T15:00:00Z',
  local: 'Sede fictícia',
  edital: null,
  fundamento: null,
  situacao: 'convocado',
  convocado_em: '2026-11-20T15:00:00Z',
  cancelado_em: null,
  motivo_cancelamento: null,
  criado_em: '2026-11-19T15:00:00Z',
  presenca_encerrada_em: null,
  instalada_em: '2026-12-29T15:05:00Z',
  chamada: 'primeira',
  aptos_na_instalacao: 6,
  presentes_aptos_na_instalacao: 5,
  presentes_na_instalacao: 5,
  segunda_chamada_minutos: 30,
  roteiro_abertura: 'Abertura',
  roteiro_atual: 'item-p1',
  pauta: [
    { id: 'p1', ordem: 1, titulo: 'Item fictício', descricao: null, deliberativo: true, maioria: 'simples', desligamento_pessoa_id: null, jubilacao_pessoa_id: null, origem: 'secretaria' },
  ],
} as unknown as EncontroCompleto

/** 7, 6 e 9 não aparecem em mais nada da tela: se um deles sair, é o placar. */
const decisao = (reservado: boolean, aprovada = true): Deliberacao => ({
  id: 'd1',
  pauta_id: 'p1',
  maioria: 'simples',
  votantes: reservado ? 4 : 22,
  aprovada,
  desligamento_pessoa_id: null,
  desligamento_inciso: null,
  observacao: null,
  criado_em: '2026-12-29T15:30:00Z',
  ...(reservado ? { a_favor: null, contra: null, abstencoes: null } : { a_favor: 7, contra: 6, abstencoes: 9 }),
})

const votacao = (mudancas: Partial<Votacao>): Votacao =>
  ({
    id: 'v1', tipo: 'votacao', titulo: 'Votação fictícia', descricao: null, encontro_id: null, pauta_id: null, quem_vota: 'associados', secreta: true,
    max_escolhas: 1, maioria: 'simples', fecha_em: null, situacao: 'encerrada', aberta_em: '2026-12-29T15:00:00Z', encerrada_em: null, deliberacao_id: null,
    motivo_cancelamento: null, encontro: null,
    opcoes: [{ id: 'o1', ordem: 1, texto: 'A favor' }, { id: 'o2', ordem: 2, texto: 'Contra' }, { id: 'o3', ordem: 3, texto: 'Abstenção' }],
    ...mudancas,
  }) as Votacao

const resultado = (mudancas: Partial<ResultadoVotacao>, votos: number | null = null): ResultadoVotacao =>
  ({
    fechada: true, votantes: 4, aptos: 5, eu_votei: false, posso_votar: false, minhas_opcoes: null, mostra_contagem: votos !== null, placar_reservado: false,
    opcoes: [{ id: 'o1', texto: 'A favor', papel: 'a_favor', votos }, { id: 'o2', texto: 'Contra', papel: 'contra', votos }, { id: 'o3', texto: 'Abstenção', papel: 'abstencao', votos }],
    aprovada: true, nominal: null,
    ...mudancas,
  }) as ResultadoVotacao

const sessao = (perfis: string[]) =>
  ({
    estado: { situacao: 'logado', sessao: { usuarioId: 'u1', email: 'ficticia@exemplo.invalido' }, conta: { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Irmã Fictícia', perfis } } },
    sair: async () => {}, saindo: false, recarregarConta: () => {},
  }) as unknown as ValorSessao

type Telas = {
  DetalheVotacao: ComponentType
  TelaoDoEncontro: ComponentType
  FechamentoDoEncontro: ComponentType
  ConducaoDoEncontro: ComponentType
  ResultadoDaAssembleia: ComponentType<{ e: EncontroCompleto }>
  cargaPronta: typeof cargaPronta
  ContextoSessao: typeof ContextoSessao
}

describe('as votações na tela (#109)', () => {
  let telas: Telas
  before(async () => {
    telas = await montar<Telas>(
      'votacoes-na-tela',
      `export { DetalheVotacao } from './src/telas/votacoes/Votacoes'
       export { TelaoDoEncontro } from './src/telas/assembleias/Telao'
       export { FechamentoDoEncontro } from './src/telas/assembleias/Fechamento'
       export { ConducaoDoEncontro, ResultadoDaAssembleia } from './src/telas/assembleias/Conducao'
       export { ContextoSessao } from './src/estado/contexto'
       export { cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      ENV,
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts' },
    )
  })

  /** O texto da tela (com os nomes acessíveis no fim). */
  function desenhar(tela: ComponentType, dados: unknown, perfis = ['secretaria']): string {
    telas.cargaPronta.atual = { situacao: 'ok', dados }
    const html = renderToStaticMarkup(
      h(telas.ContextoSessao.Provider, { value: sessao(perfis) }, h(MemoryRouter, { initialEntries: ['/x/e1'] }, h(Routes, null, h(Route, { path: '/x/:id', element: h(tela) })))),
    )
    return html.replace(/<[^>]+>/g, ' ').replaceAll('\u00a0', ' ').replace(/\s+/g, ' ').concat(' ', [...html.matchAll(/aria-label="([^"]*)"/g)].map((x) => x[1]).join(' '))
  }
  const detalhe = (v: Partial<Votacao>, r: ResultadoVotacao, perfis?: string[]) => desenhar(telas.DetalheVotacao, { v: votacao(v), r }, perfis)

  describe('o voto secreto com menos de 5 votos', () => {
    it('na página da votação: o resultado e a explicação, sem a lista da contagem', () => {
      for (const [aprovada, palavra] of [[true, 'Aprovado'], [false, 'Não aprovado']] as const) {
        const texto = detalhe({}, resultado({ placar_reservado: true, aprovada }))
        assert.match(texto, new RegExp(`Resultado ${palavra} `))
        assert.ok(texto.includes(FRASE), texto)
        assert.ok(!texto.includes('Contagem') && !texto.includes('%'), texto)
      }
      // a enquete não tem aprovado nem rejeitado: fica só a explicação
      const enquete = detalhe({ tipo: 'enquete', maioria: null }, resultado({ placar_reservado: true, aprovada: null }))
      assert.ok(enquete.includes(`Resultado ${FRASE}`), enquete)
    })

    it('com o placar, nada muda: "Aprovado" ou "Rejeitado" e a contagem', () => {
      const texto = detalhe({}, resultado({ aprovada: false, votantes: 21 }, 7))
      assert.match(texto, /Resultado Rejeitado /)
      assert.ok(texto.includes('Contagem') && !texto.includes(FRASE), texto)
    })

    it('no telão', () => {
      const telao = (votos: Deliberacao) =>
        desenhar(telas.TelaoDoEncontro, {
          e: encontro, quorum: { aptos: 6, presentes: 5, presentes_aptos: 5 }, votos: [votos], votacao: null, parcial: null,
          atual: { chave: 'item-p1', titulo: 'Item fictício', pauta: encontro.pauta[0] },
        })
      const reservado = telao(decisao(true, false))
      assert.ok(reservado.includes(`Não aprovado ${FRASE}`), reservado)
      assert.ok(!reservado.includes('A favor'), reservado)
      const inteiro = telao(decisao(false, false))
      assert.match(inteiro, /Rejeitado A favor 7 .*Contra 6 .*Abstenções 9 /)
    })

    it('na página do encontro, para todos com login', () => {
      const pagina = (d: Deliberacao) => desenhar(() => h(telas.ResultadoDaAssembleia, { e: encontro }), { votos: [d], ata: null }, ['ministro'])
      assert.match(pagina(decisao(true)), /1\. Item fictício: aprovado \(voto secreto, sem o placar\)/)
      assert.match(pagina(decisao(true, false)), /1\. Item fictício: não aprovado \(voto secreto, sem o placar\)/)
      assert.match(pagina(decisao(false)), /1\. Item fictício: aprovado \(7 a favor, 6 contra, 9 abstenções\)/)
    })

    it('no fechamento: nas resoluções, sem o placar; no texto da ata, com ele (como era)', () => {
      const texto = desenhar(telas.FechamentoDoEncontro, {
        encontro: { ...encontro, situacao: 'realizado', presenca_encerrada_em: '2026-12-29T17:00:00Z' },
        lista: [], quorum: { aptos: 6, presentes: 5, presentes_aptos: 5 }, votos: [decisao(true)], votosDaAta: [{ ...decisao(false), votantes: 4 }],
        resolucoes: [{ id: 'r1', numero: 1, ano: 2026, texto: 'Resolução fictícia', pauta_id: 'p1', protocolada_em: null, protocolo: null }], ata: null, convidados: [], todos: [],
      })
      assert.match(texto, /aprovada \(voto secreto, sem o placar\)/)
      assert.match(texto, /Item fictício: APROVADO, com 7 votos a favor, 6 contra e 9 abstenções/, 'a ata continua com os votos')
    })
  })

  describe('a votação aberta: ninguém vê os votos antes do fim', () => {
    it('no telão, no voto aberto e no secreto: só quantos já votaram', () => {
      for (const secreta of [false, true]) {
        const texto = desenhar(telas.TelaoDoEncontro, {
          e: encontro, quorum: { aptos: 6, presentes: 5, presentes_aptos: 5 }, votos: [], votacao: votacao({ situacao: 'aberta', secreta }),
          // mesmo que o banco mandasse os votos
          parcial: resultado({ fechada: false, aprovada: null, votantes: 3 }, 7),
          atual: { chave: 'item-p1', titulo: 'Item fictício', pauta: encontro.pauta[0] },
        })
        assert.ok(texto.includes(`Voto ${secreta ? 'secreto' : 'aberto'}: o resultado aparece quando a votação for apurada. 3 de 5 votantes em dia já votaram.`), texto)
        assert.ok(!texto.includes('A favor'), texto)
      }
    })
  })

  describe('a condução: "Contar à mão" só aparece quando o banco aceita (29/12/2026)', () => {
    const conducao = (votacoes: { situacao: Votacao['situacao']; votantes: { id: string }[]; pauta_id?: string }[], votos: Deliberacao[] = []) =>
      desenhar(telas.ConducaoDoEncontro, {
        encontro: { ...encontro, roteiro_abertura: ['Abertura'], roteiro_atual: 'pauta:p1' }, quorum: { aptos: 6, presentes: 5, presentes_aptos: 5 },
        votos, ata: null, todos: [], convidados: [],
        votacoes: votacoes.map((v, i) => ({ id: `v${i}`, pauta_id: 'p1', titulo: 'Item fictício', secreta: true, aberta_em: '2026-12-29T15:10:00Z', ...v })),
      })
    const VOTOU = [{ id: 'x' }]

    it('some no item votado pelo celular, e "Votar de novo pelo celular" fica', () => {
      for (const votacoes of [
        [{ situacao: 'encerrada', votantes: VOTOU }],
        [{ situacao: 'encerrada', votantes: VOTOU }, { situacao: 'cancelada', votantes: [] }],
        [{ situacao: 'encerrada', votantes: VOTOU }, { situacao: 'encerrada', votantes: [] }],
      ] as const) {
        const texto = conducao([...votacoes].map((v) => ({ ...v, votantes: [...v.votantes] })), [decisao(true)])
        assert.ok(texto.includes('Votar de novo pelo celular') && !texto.includes('Contar à mão'), texto)
      }
    })

    it('fica sem votação no sistema, com ela cancelada, sem nenhum voto ou de outro item', () => {
      for (const votacoes of [
        [],
        [{ situacao: 'cancelada' as const, votantes: VOTOU }],
        [{ situacao: 'encerrada' as const, votantes: [] }],
        [{ situacao: 'encerrada' as const, votantes: VOTOU, pauta_id: 'p2' }],
      ]) {
        const texto = conducao(votacoes)
        assert.ok(texto.includes('Contar à mão'), texto)
      }
    })
  })

  describe('o Cancelar da votação', () => {
    it('some quando o prazo vence, e o Encerrar fica', () => {
      const noPrazo = detalhe({ situacao: 'aberta' }, resultado({ fechada: false, aprovada: null }))
      assert.ok(noPrazo.includes('Cancelar a votação') && noPrazo.includes('Encerrar'), noPrazo)
      const vencida = detalhe({ situacao: 'aberta', fecha_em: '2026-12-29T15:10:00Z' }, resultado({ placar_reservado: true }))
      assert.ok(!vencida.includes('Cancelar') && vencida.includes('Encerrar'), vencida)
    })
  })
})

describe('a credencial lida na tela Presença (#109)', () => {
  type Modulo = { PresencaDoEncontro: ComponentType; ContextoSessao: { valor: ValorSessao | null }; montarTela: typeof montarTela }

  it('vencida: a presença é registrada do mesmo jeito, com o aviso; em dia, sem o aviso', async (t) => {
    const m = await montar<Modulo>(
      'presenca-credencial',
      `export { PresencaDoEncontro } from './src/telas/assembleias/Presenca'
       export { ContextoSessao } from './src/estado/contexto'
       export { montarTela } from 'react'`,
      ENV,
      {
        react: 'testes/unidade/apoio/reactDeMentira.ts',
        'react-router': 'testes/unidade/apoio/rotasDeMentira.ts',
        'src/telas/assembleias/LeitorQr.tsx': 'testes/unidade/apoio/leitorQrDeMentira.ts',
      },
    )
    m.ContextoSessao.valor = sessao(['secretaria'])
    let vencida = true
    let resultadoDaLeitura = 'registrada'
    const fetchDeVerdade = globalThis.fetch
    globalThis.fetch = (async (endereco: RequestInfo | URL) => {
      const { pathname } = new URL(String(endereco))
      const dados = pathname.endsWith('/registrar_presenca_por_codigo')
        ? { resultado: resultadoDaLeitura, pessoa_id: 'p2', nome: 'Pastor Fictício', em_dia: true, credencial_vencida: vencida }
        : pathname.endsWith('/encontros')
          ? { ...encontro, inicio: new Date().toISOString(), pauta: undefined }
          : pathname.endsWith('/contagem_quorum')
            ? { aptos: 6, presentes: 1, presentes_aptos: 1 }
            : []
      return new Response(JSON.stringify(dados), { status: 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    const janela = Object.getOwnPropertyDescriptor(globalThis, 'window')
    Object.defineProperty(globalThis, 'window', { configurable: true, value: globalThis })
    const tela = m.montarTela(h(m.PresencaDoEncontro))
    t.after(() => {
      tela.desmontar()
      globalThis.fetch = fetchDeVerdade
      if (janela) Object.defineProperty(globalThis, 'window', janela)
      else Reflect.deleteProperty(globalThis, 'window')
    })
    const andar = async () => {
      for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
    }
    await andar()
    const ler = async () => {
      tela.tocar(tela.botao('Ler a credencial do ministro'))
      await andar()
    }
    const AVISO = 'A credencial de Pastor Fictício está vencida. A presença vale do mesmo jeito.'
    await ler()
    assert.ok(tela.texto().includes('Presença registrada: Pastor Fictício.'), tela.texto())
    assert.ok(tela.texto().includes(AVISO), tela.texto())
    resultadoDaLeitura = 'ja_presente'
    await ler()
    assert.ok(tela.texto().includes('Pastor Fictício já estava presente.') && tela.texto().includes(AVISO), tela.texto())
    vencida = false
    await ler()
    assert.ok(!tela.texto().includes('vencida'), tela.texto())
  })
})
