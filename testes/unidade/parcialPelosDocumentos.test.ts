// A eleição parcial esperando a conferência, na aba Documentos da ficha da igreja (issue #177): o "Conferir" leva à
// página Conferir a diretoria, que diz antes do aceite o que acontece com o acesso de presidente da igreja (passa, sai
// ou fica na dúvida; N16 da #147). Na própria linha, a parcial não se confere nem se recusa. Os outros documentos
// (alvará, estatuto, a ata nova da diretoria toda) continuam conferidos ali mesmo, como antes.
// Decidida na página (aceita ou recusada), a pessoa volta para a ficha de onde veio (aba Documentos ou Diretoria); da
// fila, ou de um link, volta para a fila (M1 do portão da #177).
// A linha e a página são as de verdade (testes/unidade/apoio/montar.ts): a linha desenhada no servidor; a página no React
// de mentira (apoio/reactDeMentira.ts), com o roteador de mentira (apoio/origemDeMentira.ts) e o servidor de mentira.
// Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter } from 'react-router'
import type { DocumentoIgreja, MembroDiretoriaIgreja } from '../../src/dados/igrejas.ts'
import type { Concluir } from '../../src/telas/igrejas/componentes.tsx'
import type { montarTela } from './apoio/reactDeMentira.ts'
import type { endereco, navegou } from './apoio/origemDeMentira.ts'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'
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
    // R6 da rodada 160: "Conferir na página", que deixa claro que abre outra página (os outros documentos conferem ali mesmo)
    assert.deepEqual(paraAPagina(html), [{ para: `${PAGINA}parcial-ficticia`, texto: 'Conferir na página' }])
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

// ---------------------------------------------------------------------
// Decidida na página, a pessoa volta para onde estava (M1 do portão da #177)
// ---------------------------------------------------------------------

type Pagina = {
  ConferirDiretoria: ComponentType
  LinhaDocumento: Pecas['LinhaDocumento']
  ConferirNaPagina: ComponentType<{ id: string }>
  montarTela: typeof montarTela
  endereco: typeof endereco
  navegou: typeof navegou
  cargaPronta: typeof cargaPronta
}

const FICHA_DOCUMENTOS = '/igrejas/igreja-ficticia/documentos'
const FICHA_DIRETORIA = '/igrejas/igreja-ficticia/diretoria'
const FILA = '/igrejas/conferir/documentos'

const membro = (campos: Partial<MembroDiretoriaIgreja>): MembroDiretoriaIgreja => ({
  id: 'membro-ficticio', documento_id: 'ata-principal-ficticia', ordem: 1, cargo: 'Tesoureiro', pessoa_id: null, nome: 'Tesoureira Fictícia Antiga',
  inicio: '2025-01-05', fim: '2028-12-31', substitui_id: null, encerrado_em: null, acrescentado_em: null, acrescentado_por: null, conferencia: null,
  conferido_em: null, motivo_recusa: null, ...campos,
})
const PRINCIPAL = documento({ id: 'ata-principal-ficticia', situacao: 'conferido', criado_em: '2025-01-10T13:00:00Z', conferido_em: '2025-01-12T13:00:00Z', valido_de: '2025-01-05' })
const DIRETORIA = [
  membro({ id: 'tesoureira-antiga' }),
  membro({ id: 'tesoureira-nova', documento_id: 'parcial-ficticia', nome: 'Tesoureira Fictícia Nova', inicio: '2026-12-20', substitui_id: 'tesoureira-antiga' }),
]
/** O que a página confere: a eleição parcial ou o cargo acrescentado depois à mesma ata. */
const CASOS = {
  parcial: { doc: PARCIAL, documentos: [PARCIAL, PRINCIPAL], diretoria: DIRETORIA, grava: 'rpc/conferir_documento_igreja' },
  acrescentado: {
    doc: PRINCIPAL,
    documentos: [PRINCIPAL],
    diretoria: [
      membro({ id: 'tesoureira-antiga' }),
      membro({ id: 'secretario-novo', ordem: 2, cargo: 'Secretário', nome: 'Secretário Fictício', acrescentado_em: '2026-12-18T12:00:00Z', acrescentado_por: 'pessoa-ficticia', conferencia: 'pendente' }),
    ],
    grava: 'rpc/conferir_cargos_acrescentados',
  },
}

describe('depois de decidir na página Conferir a diretoria, a volta (M1 do portão da #177)', () => {
  let m: Pagina
  let tela: ReturnType<typeof montarTela> | null = null
  let gravou: string[] = []
  /** O banco não aceita a conferência. */
  let recusa = false
  const fetchDeVerdade = globalThis.fetch

  before(async () => {
    m = await montar<Pagina>(
      'parcial-volta-a-origem',
      `export { ConferirDiretoria } from './src/telas/igrejas/ConferirDiretoria'
       export { LinhaDocumento, ConferirNaPagina } from './src/telas/igrejas/componentes'
       export { montarTela } from 'react'
       export { endereco, navegou } from 'react-router'
       export { cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      {
        react: 'testes/unidade/apoio/reactDeMentira.ts',
        'react-router': 'testes/unidade/apoio/origemDeMentira.ts',
        'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts',
      },
    )
    // o link do arquivo da ata se renova sozinho (window.setInterval); aqui, ele não precisa andar
    Object.assign(globalThis, { window: { setInterval: () => 0, clearInterval: () => {}, addEventListener() {}, removeEventListener() {} } })
    globalThis.fetch = (async (endereco: RequestInfo | URL) => {
      const caminho = new URL(String(endereco)).pathname.replace('/rest/v1/', '')
      // o link temporário do arquivo (o storage) só é lido; a conferência é a única gravação da página
      if (caminho.startsWith('/storage/')) return Response.json({ signedURL: '/object/sign/igrejas/ficticio.pdf?token=ficticio' })
      gravou.push(caminho)
      if (recusa) return Response.json({ code: 'P0001', message: 'O banco recusou (de mentira).' }, { status: 400 })
      return Response.json(null)
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
    Reflect.deleteProperty(globalThis, 'window')
  })
  beforeEach(() => {
    tela?.desmontar()
    tela = null
    gravou = []
    recusa = false
    m.navegou.length = 0
  })

  const andar = async () => {
    for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }

  /** Abre a página (sem dizer, a da parcial), chegando com este estado de navegação (null: da fila ou de um link). */
  function abrirAPagina(estado: unknown, { doc, documentos, diretoria } = CASOS.parcial) {
    Object.assign(m.endereco, { pathname: `${PAGINA}${doc.id}`, params: { id: doc.id }, state: estado })
    m.cargaPronta.atual = {
      situacao: 'ok',
      dados: {
        doc,
        igreja: { id: 'igreja-ficticia', nome: 'Igreja Fictícia Monte Sião' },
        documentos,
        diretoria,
        numeros: new Map(),
        nomes: new Map(),
        maxAnos: null,
        acesso: [],
      },
    }
    tela = m.montarTela(h(m.ConferirDiretoria))
    return tela
  }

  async function aceitar(estado: unknown) {
    const t = abrirAPagina(estado)
    t.tocar(t.botao('Conferir e aceitar'))
    await andar()
    assert.deepEqual(gravou, ['rpc/conferir_documento_igreja'])
    return m.navegou
  }

  it('vinda da aba Documentos da ficha, aceita, volta para a aba Documentos, com a mensagem', async () => {
    assert.deepEqual(await aceitar({ voltarPara: FICHA_DOCUMENTOS }), [{ para: FICHA_DOCUMENTOS, estado: { mensagem: 'Eleição parcial: conferido e aceito.' } }])
  })

  it('vinda da aba Diretoria da ficha, recusada com o motivo, volta para a aba Diretoria, com a mensagem', async () => {
    const t = abrirAPagina({ voltarPara: FICHA_DIRETORIA })
    t.tocar(t.botao('Recusar'))
    await andar()
    t.escrever(t.campo('Motivo'), 'O nome não está na ata.')
    await andar()
    t.enviar()
    await andar()
    assert.deepEqual(gravou, ['rpc/conferir_documento_igreja'])
    assert.deepEqual(m.navegou, [{ para: FICHA_DIRETORIA, estado: { mensagem: 'Eleição parcial: recusado. Quem preside recebe o motivo no sino.' } }])
  })

  it('vinda da fila ou de um link (sem estado), volta para a fila, como antes', async () => {
    assert.deepEqual(await aceitar(null), [{ para: FILA, estado: { mensagem: 'Eleição parcial: conferido e aceito.' } }])
  })

  it('um estado que não é uma tela das igrejas não serve de volta: vai para a fila', async () => {
    for (const voltarPara of ['https://exemplo.invalido/igrejas/x', '//exemplo.invalido/igrejas', '/financeiro', 42]) {
      m.navegou.length = 0
      gravou = []
      assert.deepEqual(await aceitar({ voltarPara }), [{ para: FILA, estado: { mensagem: 'Eleição parcial: conferido e aceito.' } }], String(voltarPara))
      tela?.desmontar()
      tela = null
    }
  })

  it('o "Conferir" da parcial na aba Documentos leva à página e diz de onde a pessoa veio', () => {
    Object.assign(m.endereco, { pathname: FICHA_DOCUMENTOS, params: { id: 'igreja-ficticia' }, state: null })
    tela = m.montarTela(h(m.LinhaDocumento, { d: PARCIAL, podeConferir: true, aoConcluir: () => {} }))
    const links = tela.achar((n) => n.tipo === 'a' && String(n.props.href).startsWith(PAGINA))
    assert.deepEqual(
      links.map((n) => ({ para: n.props.href, estado: n.props['data-estado'] })),
      [{ para: `${PAGINA}parcial-ficticia`, estado: { voltarPara: FICHA_DOCUMENTOS } }],
    )
  })

  it('R7 da rodada 160: no celular, a seta do alto volta à ficha de onde a pessoa veio ("Voltar à igreja"); da fila, "Voltar à fila"', () => {
    const seta = () => {
      const [link] = tela!.achar((n) => n.tipo === 'a' && n.props.className === 'voltar-celular')
      return { para: link.props.href, nome: link.props['aria-label'] }
    }
    abrirAPagina({ voltarPara: FICHA_DIRETORIA })
    assert.deepEqual(seta(), { para: FICHA_DIRETORIA, nome: 'Voltar à igreja' })
    tela!.desmontar()
    abrirAPagina({ voltarPara: FICHA_DOCUMENTOS })
    assert.deepEqual(seta(), { para: FICHA_DOCUMENTOS, nome: 'Voltar à igreja' })
    for (const estado of [null, { voltarPara: '/financeiro' }, { voltarPara: '//exemplo.invalido/igrejas' }]) {
      tela!.desmontar()
      abrirAPagina(estado)
      assert.deepEqual(seta(), { para: FILA, nome: 'Voltar à fila' }, JSON.stringify(estado))
    }
  })

  it('na aba Diretoria da ficha, os dois "Conferir" (cargo acrescentado e parcial) usam o mesmo, que leva a origem', () => {
    Object.assign(m.endereco, { pathname: FICHA_DIRETORIA, params: { id: 'igreja-ficticia' }, state: null })
    tela = m.montarTela(h(m.ConferirNaPagina, { id: 'ata-principal-ficticia' }))
    const [link] = tela.achar((n) => n.tipo === 'a')
    assert.deepEqual({ para: link.props.href, estado: link.props['data-estado'], texto: tela.texto().trim() }, {
      para: `${PAGINA}ata-principal-ficticia`,
      estado: { voltarPara: FICHA_DIRETORIA },
      texto: 'Conferir',
    })
    // a ficha não monta à mão outro link para a página (sem a origem): todos passam pelo ConferirNaPagina
    const ficha = readFileSync(new URL('../../src/telas/igrejas/FichaIgreja.tsx', import.meta.url), 'utf8')
    assert.equal(ficha.includes('/igrejas/conferir/documentos/diretoria/'), false)
    assert.equal((ficha.match(/<ConferirNaPagina /g) ?? []).length, 2)
  })

  // ---------- O "Recusar": o foco do teclado e o motivo em branco (#252) ----------
  const DIGA = 'Para recusar, diga o motivo (de 3 a 500 letras).'
  const alertas = () => tela!.achar((n) => n.props.role === 'alert').map((n) => n.filhos.join(''))
  for (const [nome, caso] of Object.entries(CASOS)) {
    it(`${nome}: ao abrir "Recusar", o foco vai para o Motivo; ao cancelar, volta ao "Recusar", com o motivo guardado; ao chegar, ninguém o puxa`, async () => {
      const t = abrirAPagina(null, caso)
      assert.equal(t.foco, null)
      t.tocar(t.botao('Recusar'))
      await andar()
      assert.equal(t.foco, 'Motivo *')
      t.escrever(t.campo('Motivo'), 'O nome não está na ata.')
      await andar()
      t.tocar(t.botao('Cancelar'))
      await andar()
      assert.equal(t.foco, 'Recusar')
      assert.equal(t.botoes('Conferir e aceitar').length, 1)
      t.tocar(t.botao('Recusar'))
      await andar()
      assert.equal(t.campo('Motivo').props.value, 'O nome não está na ata.')
      assert.deepEqual(gravou, [])
    })

    it(`${nome}: recusado pelo banco, o foco do teclado volta ao botão que enviou, no "Recusar" e no "Conferir e aceitar" (#258)`, async () => {
      recusa = true
      const t = abrirAPagina(null, caso)
      t.tocar(t.botao('Conferir e aceitar'))
      await andar()
      assert.deepEqual(alertas(), ['O banco recusou (de mentira).'])
      assert.equal(t.foco, 'Conferir e aceitar')
      t.tocar(t.botao('Recusar'))
      await andar()
      t.escrever(t.campo('Motivo'), 'O nome não está na ata.')
      await andar()
      t.tocar(t.botao('Recusar'))
      await andar()
      assert.equal(t.foco, 'Recusar')
      assert.equal(gravou.length, 2)
    })

    it(`${nome}: o motivo só com espaços não é enviado, e a tela e o campo dizem o que falta; com o motivo, envia uma vez`, async () => {
      const t = abrirAPagina(null, caso)
      t.tocar(t.botao('Recusar'))
      await andar()
      assert.equal(t.campo('Motivo').props['aria-invalid'], undefined)
      t.escrever(t.campo('Motivo'), '     ')
      await andar()
      t.enter(t.campo('Motivo'))
      await andar()
      assert.deepEqual(gravou, [])
      assert.deepEqual(alertas(), [DIGA])
      assert.equal(t.foco, 'Motivo *')
      const { 'aria-invalid': invalido, 'aria-describedby': descrito } = t.campo('Motivo').props
      assert.equal(invalido, true)
      assert.deepEqual(t.achar((n) => n.props.id === descrito).map((n) => n.props.role), ['alert'])
      // cancelado, o aviso sai junto com o formulário
      t.tocar(t.botao('Cancelar'))
      await andar()
      assert.deepEqual(alertas(), [])
      t.tocar(t.botao('Recusar'))
      await andar()
      t.escrever(t.campo('Motivo'), ' O nome não está na ata. ')
      await andar()
      t.enter(t.campo('Motivo'))
      await andar()
      assert.deepEqual(gravou, [caso.grava])
    })

    it(`${nome}: o aviso do motivo sai quando a pessoa corrige; com 2 letras, fica`, async () => {
      const t = abrirAPagina(null, caso)
      t.tocar(t.botao('Recusar'))
      await andar()
      const digitado: [string, string[]][] = []
      t.escrever(t.campo('Motivo'), '   ')
      await andar()
      t.enter(t.campo('Motivo'))
      await andar()
      for (const texto of ['  Na', '  Nada', '']) {
        t.escrever(t.campo('Motivo'), texto)
        await andar()
        digitado.push([texto, alertas()])
      }
      assert.deepEqual(digitado, [['  Na', [DIGA]], ['  Nada', []], ['', []]])
      assert.equal(t.campo('Motivo').props['aria-invalid'], undefined)
      assert.deepEqual(gravou, [])
    })

    it(`${nome}: o Enter segurado no "Cancelar" fecha o formulário e não o reabre`, async () => {
      const t = abrirAPagina(null, caso)
      t.tocar(t.botao('Recusar'))
      await andar()
      t.enter(t.botao('Cancelar'))
      await andar()
      for (let i = 0; i < 5; i++) {
        t.enter(t.botoes('Conferir e aceitar').length ? t.botao('Recusar') : t.campo('Motivo'), { segurada: true })
        await andar()
      }
      assert.equal(t.foco, 'Recusar')
      assert.equal(t.botoes('Conferir e aceitar').length, 1, 'o formulário continua fechado')
      t.enter(t.botao('Recusar'))
      await andar()
      assert.equal(t.foco, 'Motivo *', 'apertado de novo, abre')
      assert.deepEqual(gravou, [])
    })

    it(`${nome}: com o motivo guardado, o Enter segurado no "Recusar" abre o formulário e não envia (#191)`, async () => {
      const t = abrirAPagina(null, caso)
      t.tocar(t.botao('Recusar'))
      await andar()
      t.escrever(t.campo('Motivo'), 'O nome não está na ata.')
      await andar()
      t.tocar(t.botao('Cancelar'))
      await andar()
      t.enter(t.botao('Recusar'))
      await andar()
      for (let i = 0; i < 5; i++) {
        t.enter(t.campo('Motivo'), { segurada: true })
        await andar()
      }
      assert.deepEqual(gravou, [])
      t.enter(t.campo('Motivo'))
      await andar()
      assert.deepEqual(gravou, [caso.grava])
    })
  }
})
