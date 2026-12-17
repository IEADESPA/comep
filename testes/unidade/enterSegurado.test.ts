// A tecla Enter segurada abre a pergunta e não a confirma sozinha (issue #191, 17/12/2026): nos formulários que perguntam
// antes de gravar, a repetição da tecla enviava de novo. O foco só vai para o "Confirmar" quando a pergunta foi aberta com
// o teclado: aberta com o mouse ou o toque, um Espaço para rolar a tela gravava. O teste monta os três formulários que
// trocam de botão, com um servidor e um React de mentira (apoio/reactDeMentira.ts); o "Votar", que não troca, fica na
// conferência do código. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = {
  ValidadeEVerso: ComponentType
  CentralRegularizacao: ComponentType
  CredencialDe: ComponentType
  ContextoSessao: { valor: ValorSessao | null }
  montarTela: typeof montarTela
}

const CREDENCIAL = { pessoa_id: 'p-ficticia', codigo: 'ABC123', nome: 'Pr. Fictício', valida_ate: '2027-04-28', emitida_em: '2026-12-01', em_dia: true, pendencias: [] }
const REGRAS = { dias_para_mandar: 30, dias_tolerancia_alvara: 31, dias_apos_recusa: 7, dias_natureza: 120, dias_readequacao: 120 }

describe('a tecla Enter segurada não confirma sozinha (#191)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  let gravou: string[]
  const fetchDeVerdade = globalThis.fetch

  before(async () => {
    m = await montar<Modulo>(
      'enter-segurado',
      `export { ValidadeEVerso } from './src/telas/credencial/ValidadeEVerso'
       export { CentralRegularizacao } from './src/telas/igrejas/CentralRegularizacao'
       export { CredencialDe } from './src/telas/credencial/Credenciais'
       export { ContextoSessao } from './src/estado/contexto'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/semEndereco.ts', 'src/componentes/CartaoCredencial.tsx': 'testes/unidade/apoio/semCartaoCredencial.ts' },
    )
    m.ContextoSessao.valor = {
      estado: { situacao: 'logado', sessao: { usuarioId: 'u-ficticio', email: 'presidencia@exemplo.invalido' } as never, conta: { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Irmã Fictícia', perfis: ['presidencia'] } } },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => {},
    }
    // o endereço do site, no QR Code do verso
    Object.assign(globalThis, { window: { location: { origin: 'https://exemplo.invalido' } } })
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      const caminho = new URL(String(endereco)).pathname.replace('/rest/v1/', '')
      if (init?.method === 'PATCH' || ['rpc/registrar_novo_mandato', 'rpc/substituir_credencial'].includes(caminho)) gravou.push(caminho)
      const respostas: Record<string, unknown> = {
        config_credencial: { fim_mandato: '2027-04-28', texto_verso: 'Texto fictício' },
        config_igrejas: init?.method === 'PATCH' ? [{ id: true }] : [REGRAS],
        'rpc/efeito_das_regras': { igrejas: 3, mudam: [] },
        'rpc/registrar_novo_mandato': 2,
        'rpc/dados_credenciais': { fim_mandato: '2027-04-28', texto_verso: 'Texto fictício', credenciais: [CREDENCIAL] },
      }
      return new Response(JSON.stringify(respostas[caminho] ?? []), { status: 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
    Reflect.deleteProperty(globalThis, 'window')
  })
  beforeEach(() => {
    gravou = []
  })
  afterEach(() => tela.desmontar())

  const andar = async () => {
    for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  type Alvo = ReturnType<typeof tela.botao>
  /** Aperta o Enter e o segura por mais cinco repetições (a tecla vai para quem está com o foco). */
  async function segurarEnter(alvo: () => Alvo) {
    tela.enter(alvo())
    await andar()
    for (let i = 0; i < 5; i++) {
      tela.enter(alvo(), { segurada: true })
      await andar()
    }
  }

  const perguntas = [
    {
      nome: 'Registrar o novo mandato', confirma: 'Confirmar — renovar todas as credenciais', campo: 'Fim do novo mandato', grava: 'rpc/registrar_novo_mandato', pagina: () => m.ValidadeEVerso,
      antes: async () => {
        tela.escrever(tela.campo('Fim do novo mandato'), '2031-04-28')
        await andar()
      },
    },
    { nome: 'Salvar as regras', confirma: 'Confirmar e salvar as regras', campo: 'Dias para mandar o documento que falta', grava: 'config_igrejas', pagina: () => m.CentralRegularizacao, antes: async () => {} },
    {
      nome: 'Emitir nova credencial', confirma: 'Confirmar — as antigas deixam de valer', campo: 'Motivo', grava: 'rpc/substituir_credencial', pagina: () => m.CredencialDe,
      antes: async () => {
        tela.escrever(tela.campo('Motivo'), 'perda')
        await andar()
      },
    },
  ]
  for (const { nome, confirma, campo, grava, pagina, antes } of perguntas) {
    it(`${nome}: segurado no campo ou no botão, abre a pergunta e não grava; apertado de novo, grava uma vez`, async () => {
      for (const alvo of [() => tela.campo(campo), () => tela.botoes(nome)[0] ?? tela.botao(confirma)]) {
        gravou = []
        tela = m.montarTela(h(pagina()))
        await andar()
        await antes()
        await segurarEnter(alvo)
        assert.deepEqual(gravou, [])
        assert.equal(tela.botoes(confirma).length, 1, 'a pergunta está aberta')
        assert.equal(tela.foco, confirma, 'o foco vai para quem confirma: basta apertar de novo')
        tela.enter(tela.botao(confirma))
        await andar()
        assert.deepEqual(gravou, [grava])
        tela.desmontar()
      }
    })

    it(`${nome}: aberta com o mouse ou o toque, o foco não vai para quem confirma, nem depois de aberta com o teclado`, async () => {
      for (const toque of [false, true]) {
        gravou = []
        tela = m.montarTela(h(pagina()))
        await andar()
        await antes()
        tela.enter(tela.botao(nome))
        await andar()
        assert.equal(tela.foco, confirma)
        tela.clicar(tela.botoes('Não')[0] ?? tela.botao('Voltar'))
        await andar()
        tela.clicar(tela.botao(nome), { toque })
        await andar()
        assert.equal(tela.botoes(confirma).length, 1, 'a pergunta está aberta')
        assert.equal(tela.foco, null, 'uma tecla solta não tem em quem cair')
        assert.deepEqual(gravou, [])
        tela.clicar(tela.botao(confirma))
        await andar()
        assert.deepEqual(gravou, [grava])
        tela.desmontar()
      }
    })
  }

  it('todo formulário que pergunta antes de gravar para a tecla segurada', () => {
    const src = new URL('../../src/', import.meta.url)
    const formularios = readdirSync(src, { recursive: true, encoding: 'utf8' })
      .map((arquivo) => arquivo.replaceAll('\\', '/'))
      .filter((arquivo) => arquivo.endsWith('.tsx'))
      .flatMap((arquivo) =>
        // a abertura do <form>, com o onSubmit: a segunda vez que ele é enviado é a que grava
        (readFileSync(new URL(arquivo, src), 'utf8').match(/<form\r?\n[\s\S]*?\n\s*>/g) ?? [])
          .filter((form) => /if \((!perguntando|!confirmando|efeito === null)\)/.test(form))
          .map((form) => ({ arquivo, para: form.includes('onKeyDown={semEnterSegurado}') })),
      )
    assert.deepEqual(formularios.map((f) => f.arquivo.split('/').at(-1)).sort(), ['CentralRegularizacao.tsx', 'Credenciais.tsx', 'ValidadeEVerso.tsx', 'Votacoes.tsx'])
    assert.deepEqual(formularios.filter((f) => !f.para), [])
  })
})
