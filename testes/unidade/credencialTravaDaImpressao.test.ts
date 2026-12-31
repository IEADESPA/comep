// Sem a foto, o CPF (decisão de 16/12/2026, issue #163) ou a sigla da igreja (decisão de 31/12/2026, issue #243) no
// cadastro, a credencial não se imprime (PROJETO.md, 4.5), em nenhum caminho: a própria, a de um ministro e o lote. Quem está completo imprime; quem não está fica de fora, com o nome
// e o que falta à vista. As outras pendências só avisam, e a credencial na tela continua igual. A trava olha o cadastro, e
// não a imagem: a foto que não carregou na hora é outra conferência, no botão. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { DadosCredencial, PacoteCredenciais } from '../../src/dados/credencial.ts'
import type { ContextoSessao } from '../../src/estado/contexto.ts'
import { faltasParaImprimir, fotoCarregou } from '../../src/utilitarios/impressao.ts'
import { DADOS_EXEMPLO, MODELO_PADRAO, valoresDaCredencial } from '../../src/utilitarios/modeloCredencial.ts'
import type { FaceCredencial } from '../../src/componentes/CartaoCredencial.tsx'
import type { desenhados } from './apoio/jsxDeMentira.ts'
import { montar } from './apoio/montar.ts'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'

/** Todas as pendências que o banco conta hoje (vw_pendencias_credencial), fora a foto, o CPF e a sigla da igreja. */
const SO_AVISAM = ['Sem o nome da mãe', 'Sem título', 'Sem igreja', 'Sem a função na igreja', 'Igreja sem CNPJ']

describe('o que impede a impressão', () => {
  it('só a falta da foto, a do CPF e a da sigla da igreja, tiradas da lista de pendências que o banco já conta', () => {
    const faltas = (pendencias: string[]) => faltasParaImprimir({ pendencias })
    assert.deepEqual(faltas([]), [])
    assert.deepEqual(faltas(SO_AVISAM), [])
    assert.deepEqual(faltas(['Sem foto']), ['Sem foto'])
    assert.deepEqual(faltas(['Sem CPF']), ['Sem CPF'])
    assert.deepEqual(faltas(['Igreja sem sigla']), ['Igreja sem sigla'])
    assert.deepEqual(faltas(['Sem foto', 'Sem CPF', ...SO_AVISAM, 'Igreja sem sigla']), ['Sem foto', 'Sem CPF', 'Igreja sem sigla'])
  })

  it('a foto só conta como carregada quando a imagem chegou inteira', () => {
    assert.equal(fotoCarregou({ complete: true, naturalWidth: 300 }), true)
    assert.equal(fotoCarregou({ complete: false, naturalWidth: 0 }), false, 'ainda carregando')
    assert.equal(fotoCarregou({ complete: false, naturalWidth: 300 }), false, 'chegou só um pedaço')
    assert.equal(fotoCarregou({ complete: true, naturalWidth: 0 }), false, 'deu erro ao carregar')
    assert.equal(fotoCarregou(null), false, 'o endereço da foto não chegou')
  })
})

type Telas = Record<'MinhaCredencial' | 'ImprimirMinhaCredencial' | 'CredencialDe' | 'ImprimirCredenciais', ComponentType> & {
  cargaPronta: typeof cargaPronta
  ContextoSessao: typeof ContextoSessao
  FaceCredencial: typeof FaceCredencial
  desenhados: typeof desenhados
}

const PESSOA = DADOS_EXEMPLO.pessoa_id

describe('as telas de impressão', () => {
  let telas: Telas

  before(async () => {
    telas = await montar<Telas>(
      'credencial-trava-da-impressao',
      `export { MinhaCredencial, ImprimirMinhaCredencial, CredencialDe, ImprimirCredenciais } from './src/telas/credencial/Credenciais'
       export { FaceCredencial } from './src/componentes/CartaoCredencial'
       export { ContextoSessao } from './src/estado/contexto'
       export { desenhados } from './testes/unidade/apoio/jsxDeMentira'
       export { cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia', BASE_URL: '/' },
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts', 'react/jsx-runtime': 'testes/unidade/apoio/jsxDeMentira.ts' },
    )
    // o endereço do QR Code sai do navegador
    Object.assign(globalThis, { window: { location: { origin: 'https://exemplo.invalido' } } })
  })

  const pessoa = (n: number, nome: string, mudancas: Partial<DadosCredencial> = {}): DadosCredencial => ({
    ...DADOS_EXEMPLO,
    pessoa_id: `00000000-0000-0000-0000-00000000000${n}`,
    nome,
    // com a foto no cadastro; a imagem nunca chega neste desenho (os efeitos não rodam no servidor)
    foto_caminho: `pasta/foto-${n}.jpg`,
    ...mudancas,
  })

  type Tela = 'MinhaCredencial' | 'ImprimirMinhaCredencial' | 'CredencialDe' | 'ImprimirCredenciais'
  function desenhar(tela: Tela, credenciais: DadosCredencial[]): string {
    const pacote: PacoteCredenciais = { fim_mandato: '2029-12-31', texto_verso: 'Credencial pessoal.', modelo: null, modelos: {}, credenciais }
    telas.cargaPronta.atual = { situacao: 'ok', dados: pacote }
    telas.desenhados.length = 0
    const sessao = { estado: { situacao: 'logado', sessao: {}, conta: { tipo: 'ok', conta: { pessoaId: PESSOA, nome: DADOS_EXEMPLO.nome, perfis: ['ministro'] } } }, sair: async () => {}, recarregarConta: () => {} }
    return renderToStaticMarkup(
      h(
        telas.ContextoSessao.Provider,
        { value: sessao as never },
        h(MemoryRouter, { initialEntries: [`/x?p=${credenciais.map((c) => c.pessoa_id).join(',')}`] }, h(Routes, null, h(Route, { path: '/x', element: h(telas[tela]) }))),
      ),
    )
  }

  const texto = (html: string) => html.replace(/<[^>]+>/g, ' ').replaceAll('&quot;', '"').replace(/\s+/g, ' ')
  /** Os nomes que estão nas folhas (o que sai no papel). */
  const naFolha = (html: string) => [...html.matchAll(/aria-label="Credencial de ([^"]*) para dobrar"/g)].map((m) => m[1])
  const botoesDeImprimir = (html: string) => [...html.matchAll(/<button[^>]*>([^<]*)<\/button>/g)].map((m) => m[1]).filter((t) => t.startsWith('Imprimir'))

  for (const faltas of [['Sem foto'], ['Sem CPF'], ['Sem foto', 'Sem CPF']]) {
    it(`${faltas.join(' e ')}: uma só, a própria ou a de um ministro, não tem folha nem botão, e a tela diz o que falta`, () => {
      for (const tela of ['ImprimirMinhaCredencial', 'ImprimirCredenciais'] as const) {
        const html = desenhar(tela, [pessoa(1, 'Ana Fictícia', { pendencias: [...faltas, 'Igreja sem CNPJ'] })])
        assert.deepEqual(naFolha(html), [], tela)
        assert.ok(!html.includes('folha-a4'), `${tela}: nenhuma folha`)
        assert.deepEqual(botoesDeImprimir(html), [], tela)
        // só o que impede: o CNPJ da igreja não barra ninguém
        assert.ok(texto(html).includes(`Ana Fictícia (${faltas.join(', ')})`), tela)
        // para o próprio ministro, o caminho para resolver
        assert.equal(html.includes('href="/meu-perfil"'), tela === 'ImprimirMinhaCredencial', tela)
        // para a secretaria, os dois caminhos: ele, no perfil, ou ela, na ficha (a foto também, desde 16/12/2026, #170)
        assert.equal(html.includes('ou a secretaria, na ficha do ministro'), tela === 'ImprimirCredenciais', tela)
        assert.ok(!html.includes('só o próprio associado envia'), tela)
        // a igreja tem a sigla: a tela não manda cadastrar
        assert.doesNotMatch(texto(html), /A sigla/, tela)
      }
    })
  }

  it('a igreja sem sigla: não tem folha nem botão, e a tela diz onde a sigla se cadastra', () => {
    const semSigla = pessoa(1, 'Ana Fictícia', { pendencias: ['Igreja sem sigla'], igreja: 'Igreja Fictícia & Nova Esperança', igreja_sigla: null })
    for (const tela of ['ImprimirMinhaCredencial', 'ImprimirCredenciais'] as const) {
      const html = desenhar(tela, [semSigla])
      assert.deepEqual(naFolha(html), [], tela)
      assert.ok(!html.includes('folha-a4'), `${tela}: nenhuma folha`)
      assert.deepEqual(botoesDeImprimir(html), [], tela)
      assert.match(texto(html), /Sem a foto, o CPF ou a sigla da igreja no cadastro, a credencial não pode ser impressa/, tela)
      assert.ok(texto(html).includes('Ana Fictícia (Igreja sem sigla)'), tela)
      // a foto e o CPF estão no cadastro: a tela não manda preencher
      assert.ok(!html.includes('href="/meu-perfil"') && !html.includes('na ficha do ministro'), tela)
    }
    // a secretaria e a presidência cadastram: a lista das igrejas já abre nela
    const daSecretaria = desenhar('ImprimirCredenciais', [semSigla])
    assert.ok(daSecretaria.includes(`href="/igrejas/lista?busca=${encodeURIComponent('Igreja Fictícia & Nova Esperança')}"`))
    // o ministro comum não cadastra: a tela diz a quem pedir, sem um caminho que ele não abre
    const daPropria = desenhar('ImprimirMinhaCredencial', [semSigla])
    assert.ok(!daPropria.includes('/igrejas'))
    assert.match(texto(daPropria), /o presidente da igreja cadastra .* ou a secretaria do COMEP/)
  })

  it('no lote, duas pessoas da mesma igreja sem sigla: a igreja aparece uma vez só', () => {
    const da = (igreja: string) => ({ pendencias: ['Igreja sem sigla'], igreja, igreja_sigla: null })
    const html = desenhar('ImprimirCredenciais', [pessoa(1, 'Ana Fictícia', da('Igreja A')), pessoa(2, 'Bento Fictício', da('Igreja A')), pessoa(3, 'Célia Fictícia', da('Igreja B'))])
    assert.deepEqual([...html.matchAll(/href="\/igrejas\/lista\?busca=([^"]*)"/g)].map((m) => decodeURIComponent(m[1])), ['Igreja A', 'Igreja B'])
  })

  it('no lote, quem está completo imprime; quem não está fica de fora, com o nome e o que falta', () => {
    const html = desenhar('ImprimirCredenciais', [
      pessoa(1, 'Ana Fictícia'),
      pessoa(2, 'Bento Fictício', { pendencias: ['Sem foto'], foto_caminho: null }),
      pessoa(3, 'Célia Fictícia', { pendencias: ['Igreja sem CNPJ'] }),
      pessoa(4, 'Davi Fictício', { pendencias: ['Sem CPF', 'Sem título'], cpf: null }),
      pessoa(5, 'Eva Fictícia', { pendencias: ['Igreja sem sigla'], igreja_sigla: null }),
    ])
    assert.deepEqual(naFolha(html), ['Ana Fictícia', 'Célia Fictícia'])
    assert.deepEqual(botoesDeImprimir(html), ['Imprimir 1 folha'])
    const t = texto(html)
    assert.match(t, /3 credenciais ainda não podem ser impressas/)
    assert.match(t, /Bento Fictício \(Sem foto\)/)
    assert.match(t, /Davi Fictício \(Sem CPF\)/)
    assert.match(t, /Eva Fictícia \(Igreja sem sigla\)/)
    // as contas do lado: as 5 marcadas, 3 de fora, 2 na folha
    assert.match(t, /Marcadas 5 credenciais Ficam de fora 3 Folhas 1, com 2 no alto/)
    // a outra pendência continua só com aviso, e quem ficou de fora não entra nele
    assert.match(t, /Sairão incompletas \(com "—"\): Célia Fictícia \(Igreja sem CNPJ\)\./)
  })

  it('com todos completos, nada muda: nem aviso de quem fica de fora, nem a linha na conta', () => {
    const html = desenhar('ImprimirCredenciais', [pessoa(1, 'Ana Fictícia'), pessoa(2, 'Bento Fictício')])
    assert.deepEqual(naFolha(html), ['Ana Fictícia', 'Bento Fictício'])
    assert.doesNotMatch(texto(html), /de fora|não pode/i)
  })

  it('quem tem a foto no cadastro não é barrado enquanto a imagem carrega (a trava olha o cadastro)', () => {
    for (const tela of ['ImprimirMinhaCredencial', 'ImprimirCredenciais'] as const) {
      const html = desenhar(tela, [pessoa(1, 'Ana Fictícia')])
      assert.ok(html.includes('<span>sem foto</span>'), 'a imagem ainda não chegou')
      assert.deepEqual(naFolha(html), ['Ana Fictícia'], tela)
      assert.deepEqual(botoesDeImprimir(html), ['Imprimir 1 folha'], tela)
    }
  })

  it('o botão só imprime com todas as imagens das fotos inteiras na folha', () => {
    const inteira = { complete: true, naturalWidth: 300 }
    const casos: [string, (typeof inteira | null)[], number][] = [
      ['todas inteiras', [inteira, inteira], 1],
      ['uma com erro', [inteira, { complete: true, naturalWidth: 0 }], 0],
      ['uma ainda carregando', [{ complete: false, naturalWidth: 0 }, inteira], 0],
      ['uma sem endereço', [inteira, null], 0],
    ]
    for (const tela of ['ImprimirMinhaCredencial', 'ImprimirCredenciais'] as const) {
      for (const [caso, imagens, vezes] of casos) {
        desenhar(tela, [pessoa(1, 'Ana Fictícia'), pessoa(2, 'Bento Fictício')])
        const botao = telas.desenhados.find((e) => e.tipo === 'button' && String(e.props.children).startsWith('Imprimir'))
        let impressoes = 0
        // a folha, como o navegador a teria: um par por credencial, com a caixa da foto e a imagem
        const folha = imagens.map((img) => ({ querySelectorAll: () => [{ querySelector: () => img }], getAttribute: () => 'Credencial de Fictício para dobrar' }))
        Object.assign(globalThis, { document: { querySelectorAll: () => folha } })
        Object.assign(globalThis.window, { print: () => impressoes++ })
        try {
          ;(botao!.props.onClick as () => void)()
        } finally {
          Reflect.deleteProperty(globalThis, 'document')
        }
        assert.equal(impressoes, vezes, `${tela}: ${caso}`)
      }
    }
  })

  it('a caixa da foto só fica "pronta" quando a imagem chega inteira (é o que deixa o cartão ir para o papel no Ctrl+P)', () => {
    const face = (foto: string | null) => {
      telas.desenhados.length = 0
      const html = renderToStaticMarkup(
        h(telas.FaceCredencial, { lado: 'frente', modelo: MODELO_PADRAO, valores: valoresDaCredencial(DADOS_EXEMPLO, ''), nome: 'Ana Fictícia', foto, urlQr: 'https://exemplo.invalido/v' }),
      )
      const caixa = telas.desenhados.find((e) => String(e.props.className).split(' ').includes('cr-foto'))!
      const imagem = telas.desenhados.find((e) => e.tipo === 'img' && e.props.alt === 'Foto de Ana Fictícia')
      return { html, caixa, imagem }
    }
    // antes de a imagem chegar (ou sem o endereço dela), não está pronta
    for (const foto of [null, 'https://exemplo.invalido/foto-1.jpg']) {
      const { html } = face(foto)
      assert.ok(html.includes('class="cr-el cr-foto"') && !html.includes('cr-foto-pronta'), String(foto))
    }
    // chegou: a caixa ganha a classe; a imagem que dá erro não chama o onLoad
    const { imagem } = face('https://exemplo.invalido/foto-1.jpg')
    const ganhou: string[] = []
    ;(imagem!.props.onLoad as (e: unknown) => void)({ currentTarget: { parentElement: { classList: { add: (c: string) => ganhou.push(c) } } } })
    assert.deepEqual(ganhou, ['cr-foto-pronta'])
    assert.equal(imagem!.props.onError, undefined)
  })

  it('a foto trocada começa de novo: a caixa é outra, sem a classe da foto de antes', () => {
    const chaveDaFoto = (foto: string | null) => {
      const item = telas.desenhados
      item.length = 0
      renderToStaticMarkup(h(telas.FaceCredencial, { lado: 'frente', modelo: MODELO_PADRAO, valores: valoresDaCredencial(DADOS_EXEMPLO, ''), nome: 'Ana Fictícia', foto, urlQr: 'x' }))
      return item.find((e) => String(e.props.className).split(' ').includes('cr-foto'))!.chave
    }
    assert.notEqual(chaveDaFoto('https://exemplo.invalido/foto-1.jpg'), chaveDaFoto('https://exemplo.invalido/foto-2.jpg'))
    assert.notEqual(chaveDaFoto(null), chaveDaFoto('https://exemplo.invalido/foto-1.jpg'))
  })

  it('a credencial na tela continua aparecendo; sem a foto, o CPF ou a sigla da igreja, só não vai para o papel (a impressão do navegador)', () => {
    for (const tela of ['MinhaCredencial', 'CredencialDe'] as const) {
      const cartao = (pendencias: string[]) => /<div class="([^"]*)" aria-label="Credencial de Ana Fictícia">/.exec(desenhar(tela, [pessoa(1, 'Ana Fictícia', { pendencias })]))?.[1].split(' ')
      for (const falta of ['Sem foto', 'Sem CPF', 'Igreja sem sigla']) assert.ok(cartao([falta])?.includes('nao-imprimir'), `${tela}: ${falta}`)
      for (const pendencias of [[], SO_AVISAM]) assert.equal(cartao(pendencias)?.includes('nao-imprimir'), false, `${tela}: ${pendencias.join(', ')}`)
    }
  })
})
