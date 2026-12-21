// O clique duplo não responde à pergunta (issue #186, 17/12/2026): o "Confirmar" aparece no lugar do botão que abriu a
// pergunta, e o segundo clique caía nele. Vale para os botões comuns e para as perguntas feitas na própria tela. O teste
// monta os componentes de verdade com um React de mentira (apoio/reactDeMentira.ts). Rodar: npm test

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = {
  BotaoArquivar: ComponentType<{ rotulo: string; aoConfirmar: () => void }>
  BotaoConfirmarNaLinha: ComponentType<{ texto: string; confirmar: string; aoConfirmar: () => void }>
  montarTela: typeof montarTela
}

describe('o clique duplo não responde à pergunta (#186)', () => {
  let m: Modulo
  let confirmadas: number
  before(async () => {
    m = await montar<Modulo>(
      'clique-duplo',
      `export { BotaoArquivar, BotaoConfirmarNaLinha } from './src/componentes/Basicos'
       export { montarTela } from 'react'`,
      {},
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
  })
  beforeEach(() => {
    confirmadas = 0
  })
  const andar = () => new Promise<void>((pronto) => setImmediate(pronto))
  const aoConfirmar = () => void confirmadas++
  const botoes = [
    { nome: 'BotaoArquivar', abre: 'Arquivar Centro', confirma: 'Confirmar — Arquivar Centro', desenho: () => h(m.BotaoArquivar, { rotulo: 'Arquivar Centro', aoConfirmar }) },
    { nome: 'BotaoConfirmarNaLinha', abre: 'Tirar', confirma: 'Confirmar — tirar', desenho: () => h(m.BotaoConfirmarNaLinha, { texto: 'Tirar', confirmar: 'Confirmar — tirar', aoConfirmar }) },
  ]

  for (const { nome, abre, confirma, desenho } of botoes) {
    it(`${nome}: o segundo clique não confirma nem desiste, e a pergunta fica`, async (t) => {
      const tela = m.montarTela(desenho())
      t.after(() => tela.desmontar())
      for (const resposta of [confirma, 'Não']) {
        tela.clicar(tela.botao(abre))
        await andar()
        const foco = tela.foco
        tela.clicar(tela.botao(resposta), { vez: 2 })
        await andar()
        assert.equal(confirmadas, 0)
        assert.equal(tela.botoes(confirma).length, 1, `o segundo clique em "${resposta}" fechou a pergunta`)
        assert.equal(tela.foco, foco, 'o segundo clique não leva o foco')
        tela.clicar(tela.botao('Não'))
        await andar()
      }
    })

    it(`${nome}: um clique confirma, mesmo logo depois do clique duplo`, async (t) => {
      const tela = m.montarTela(desenho())
      t.after(() => tela.desmontar())
      tela.clicar(tela.botao(abre))
      await andar()
      tela.clicar(tela.botao(confirma), { vez: 2 })
      tela.clicar(tela.botao(confirma))
      await andar()
      assert.equal(confirmadas, 1)
      assert.equal(tela.botoes(confirma).length, 0)
    })

    it(`${nome}: no toque, o segundo toque seguido não confirma; um toque depois, sim`, async (t) => {
      let relogio = 1000
      t.mock.method(performance, 'now', () => relogio)
      const tela = m.montarTela(desenho())
      t.after(() => tela.desmontar())
      tela.clicar(tela.botao(abre), { toque: true })
      await andar()
      relogio += 250
      tela.clicar(tela.botao(confirma), { toque: true })
      await andar()
      assert.equal(confirmadas, 0)
      relogio += 250
      tela.clicar(tela.botao(confirma), { toque: true })
      await andar()
      assert.equal(confirmadas, 1)
    })
  }

  /** Os .tsx de src/ cujo código serve. */
  const telas = (serve: (codigo: string) => boolean) => {
    const src = new URL('../../src/', import.meta.url)
    return readdirSync(src, { recursive: true, encoding: 'utf8' })
      .map((arquivo) => arquivo.replaceAll('\\', '/'))
      .filter((arquivo) => arquivo.endsWith('.tsx') && serve(readFileSync(new URL(arquivo, src), 'utf8')))
      .sort()
  }

  it('nenhuma tela monta a linha da pergunta à mão: ela vem da peça Respostas, que barra o clique duplo', () => {
    assert.deepEqual(telas((codigo) => codigo.includes('"confirmar-linha"')), ['componentes/Basicos.tsx'])
  })

  // Os limites: a tela é achada pelo nome do estado (`perguntando` ou `confirmando`, os que o sistema usa). Não aparecem aqui
  // a pergunta guardada com outro nome nem a segunda pergunta, feita à mão, numa tela que já usa a peça.
  it('a tela que pergunta sem a peça Respostas é uma das conferidas: nelas, o "Confirmar" não fica no lugar de quem abriu', () => {
    assert.deepEqual(telas((codigo) => /\[(perguntando|confirmando), /.test(codigo) && !codigo.includes('<Respostas')), [
      'telas/inscricoes/Inscricoes.tsx',
      'telas/ministros/DetalheMinistro.tsx',
      'telas/votacoes/Votacoes.tsx',
    ])
  })
})
