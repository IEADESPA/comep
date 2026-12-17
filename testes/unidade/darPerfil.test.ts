// Administração › Perfis de acesso › "Dar um perfil" (issue #179, 17/12/2026): se as pessoas não chegam, o erro vem com o
// "Tentar de novo", sem perder o que já foi escrito; e escolher a pessoa não perde o lugar do teclado. O teste monta o
// formulário e o cliente de verdade, com um servidor e um React de mentira (apoio/reactDeMentira.ts). Dados fictícios.
// Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { NAO_FOI_POSSIVEL } from '../../src/utilitarios/mensagemDeErro.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = {
  FormularioDar: ComponentType<{ eu: string | null; larga: boolean; aoFechar: () => void; aoDar: (mensagem: string) => void }>
  montarTela: typeof montarTela
}

const MOTIVO = 'Cuida do cadastro a partir de hoje.'
const ACHADO = (nome: string) => (n: { tipo: unknown; props: Record<string, unknown> }) => n.tipo === 'ul' && n.props['aria-label'] === nome

describe('Dar um perfil: a busca que falha e o teclado (F1 e F2)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  let falhar: boolean
  const fetchDeVerdade = globalThis.fetch

  before(async () => {
    m = await montar<Modulo>(
      'dar-perfil',
      `export { FormularioDar } from './src/telas/administracao/Acessos'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
    globalThis.fetch = (async () => {
      const corpo = falhar
        ? { code: 'XX000', message: 'falha de mentira' }
        : ['Antônia Fictícia', 'Antero Inventado'].map((nome, i) => ({ id: `p${i}`, nome, email: null, associados: [{ numero_registro: 900 + i }] }))
      return new Response(JSON.stringify(corpo), { status: falhar ? 500 : 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(() => {
    falhar = false
  })
  afterEach(() => tela.desmontar())

  const andar = async () => {
    for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  const campo = (tipo: 'input' | 'textarea') => tela.achar((n) => n.tipo === tipo && n.props.type !== 'radio')[0]
  /** Os botões das pessoas encontradas. */
  const achados = () => tela.achar((n) => n.tipo === 'button' && tela.achar(ACHADO('Pessoas encontradas')).some((lista) => n.lugar.startsWith(lista.lugar)))
  async function abrirEBuscar(termo: string) {
    tela = m.montarTela(h(m.FormularioDar, { eu: 'p-ficticia', larga: true, aoFechar: () => {}, aoDar: () => {} }))
    tela.escrever(campo('textarea'), MOTIVO)
    await andar()
    tela.escrever(campo('input'), termo)
    await andar()
  }

  it('as pessoas não chegaram: o erro vem com o "Tentar de novo"; ao tocar, nada do que foi escrito se perde e o foco vai para a busca', async () => {
    falhar = true
    await abrirEBuscar('ant')
    assert.ok(tela.texto().includes(NAO_FOI_POSSIVEL), tela.texto())
    falhar = false
    tela.tocar(tela.botao('Tentar de novo'))
    await andar()
    assert.equal(achados().length, 2)
    assert.equal(campo('input').props.value, 'ant')
    assert.equal(campo('textarea').props.value, MOTIVO)
    assert.equal(tela.foco, 'Para quem')
  })

  it('continua sem chegar: o "Tentar de novo" continua lá, com o foco no "Para quem"', async () => {
    falhar = true
    await abrirEBuscar('ant')
    tela.tocar(tela.botao('Tentar de novo'))
    await andar()
    assert.equal(tela.botoes('Tentar de novo').length, 1)
    assert.equal(tela.foco, 'Para quem')
  })

  it('escolher a pessoa: o foco vai para o "Trocar a pessoa", que diz quem foi escolhido; trocar volta à busca', async () => {
    await abrirEBuscar('antônia')
    tela.tocar(achados()[0])
    await andar()
    assert.equal(tela.foco, 'Trocar a pessoa (agora: Antônia Fictícia)')
    tela.tocar(tela.botao('Trocar a pessoa (agora: Antônia Fictícia)'))
    await andar()
    assert.equal(tela.foco, 'Para quem')
  })

  it('ao abrir, o "Para quem" não rouba o foco (na janela é do navegador; no celular, do título)', async () => {
    await abrirEBuscar('antônia')
    assert.equal(tela.foco, null)
  })
})
