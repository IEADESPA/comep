// Sem a foto ou o CPF no cadastro, a credencial não se imprime (decisão de 16/12/2026, issue #163; PROJETO.md, 4.5), em
// nenhum caminho: a própria, a de um ministro e o lote. Quem está completo imprime; quem não está fica de fora, com o nome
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
import { DADOS_EXEMPLO } from '../../src/utilitarios/modeloCredencial.ts'
import { montar } from './apoio/montar.ts'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'

/** Todas as pendências que o banco conta hoje (vw_pendencias_credencial), fora a foto e o CPF. */
const SO_AVISAM = ['Sem o nome da mãe', 'Sem título', 'Sem igreja', 'Sem a função na igreja', 'Igreja sem sigla', 'Igreja sem CNPJ']

describe('o que impede a impressão', () => {
  it('só a falta da foto e a do CPF, tiradas da lista de pendências que o banco já conta', () => {
    const faltas = (pendencias: string[]) => faltasParaImprimir({ pendencias })
    assert.deepEqual(faltas([]), [])
    assert.deepEqual(faltas(SO_AVISAM), [])
    assert.deepEqual(faltas(['Sem foto']), ['Sem foto'])
    assert.deepEqual(faltas(['Sem CPF']), ['Sem CPF'])
    assert.deepEqual(faltas(['Sem foto', 'Sem CPF', ...SO_AVISAM]), ['Sem foto', 'Sem CPF'])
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
}

const PESSOA = DADOS_EXEMPLO.pessoa_id

describe('as telas de impressão', () => {
  let telas: Telas

  before(async () => {
    telas = await montar<Telas>(
      'credencial-trava-da-impressao',
      `export { MinhaCredencial, ImprimirMinhaCredencial, CredencialDe, ImprimirCredenciais } from './src/telas/credencial/Credenciais'
       export { ContextoSessao } from './src/estado/contexto'
       export { cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia', BASE_URL: '/' },
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts' },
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

  function desenhar(tela: keyof Omit<Telas, 'cargaPronta' | 'ContextoSessao'>, credenciais: DadosCredencial[]): string {
    const pacote: PacoteCredenciais = { fim_mandato: '2029-12-31', texto_verso: 'Credencial pessoal.', modelo: null, modelos: {}, credenciais }
    telas.cargaPronta.atual = { situacao: 'ok', dados: pacote }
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
        const html = desenhar(tela, [pessoa(1, 'Ana Fictícia', { pendencias: [...faltas, 'Igreja sem sigla'] })])
        assert.deepEqual(naFolha(html), [], tela)
        assert.ok(!html.includes('folha-a4'), `${tela}: nenhuma folha`)
        assert.deepEqual(botoesDeImprimir(html), [], tela)
        // só o que impede: a sigla não barra ninguém
        assert.ok(texto(html).includes(`Ana Fictícia (${faltas.join(', ')})`), tela)
        // para o próprio ministro, o caminho para resolver
        assert.equal(html.includes('href="/meu-perfil"'), tela === 'ImprimirMinhaCredencial', tela)
        // para a secretaria, os dois caminhos: ele, no perfil, ou ela, na ficha (a foto também, desde 16/12/2026, #170)
        assert.equal(html.includes('ou a secretaria, na ficha do ministro'), tela === 'ImprimirCredenciais', tela)
        assert.ok(!html.includes('só o próprio associado envia'), tela)
      }
    })
  }

  it('no lote, quem está completo imprime; quem não está fica de fora, com o nome e o que falta', () => {
    const html = desenhar('ImprimirCredenciais', [
      pessoa(1, 'Ana Fictícia'),
      pessoa(2, 'Bento Fictício', { pendencias: ['Sem foto'], foto_caminho: null }),
      pessoa(3, 'Célia Fictícia', { pendencias: ['Igreja sem sigla'] }),
      pessoa(4, 'Davi Fictício', { pendencias: ['Sem CPF', 'Sem título'], cpf: null }),
    ])
    assert.deepEqual(naFolha(html), ['Ana Fictícia', 'Célia Fictícia'])
    assert.deepEqual(botoesDeImprimir(html), ['Imprimir 1 folha'])
    const t = texto(html)
    assert.match(t, /2 credenciais ainda não podem ser impressas/)
    assert.match(t, /Bento Fictício \(Sem foto\)/)
    assert.match(t, /Davi Fictício \(Sem CPF\)/)
    // as contas do lado: as 4 marcadas, 2 de fora, 2 na folha
    assert.match(t, /Marcadas 4 credenciais Ficam de fora 2 Folhas 1, com 2 no alto/)
    // a outra pendência continua só com aviso, e quem ficou de fora não entra nele
    assert.match(t, /Sairão incompletas \(com "—"\): Célia Fictícia \(Igreja sem sigla\)\./)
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

  it('a credencial na tela continua aparecendo; sem a foto ou o CPF, só não vai para o papel (a impressão do navegador)', () => {
    for (const tela of ['MinhaCredencial', 'CredencialDe'] as const) {
      const cartao = (pendencias: string[]) => /<div class="([^"]*)" aria-label="Credencial de Ana Fictícia">/.exec(desenhar(tela, [pessoa(1, 'Ana Fictícia', { pendencias })]))?.[1].split(' ')
      for (const falta of ['Sem foto', 'Sem CPF']) assert.ok(cartao([falta])?.includes('nao-imprimir'), `${tela}: ${falta}`)
      for (const pendencias of [[], SO_AVISAM]) assert.equal(cartao(pendencias)?.includes('nao-imprimir'), false, `${tela}: ${pendencias.join(', ')}`)
    }
  })
})
