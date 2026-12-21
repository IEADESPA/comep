// O foco do teclado não sai do botão do arquivo durante e depois do envio (issue #195, 21/12/2026): a foto (Meu perfil e a
// ficha do ministro, `BotaoFoto`) e a ata oficial do Fechamento. Antes, o campo ficava desligado no envio, e o navegador
// tirava o foco dele (ia para o começo da página). O teste monta o botão com o React de mentira (apoio/reactDeMentira.ts),
// que segue as regras do foco do navegador, e um armazenamento que só responde quando o teste solta. Dados fictícios.
// Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { BotaoFoto } from '../../src/componentes/FotoDaPessoa.tsx'
import type { Ata, EncontroCompleto } from '../../src/dados/encontros.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela, No } from './apoio/reactDeMentira.ts'

type Modulo = {
  BotaoFoto: typeof BotaoFoto
  AtaOficial: ComponentType<{ e: EncontroCompleto; ata: Ata | null; aoConcluir: (r: { erro: string | null }, sucesso: string) => void }>
  montarTela: typeof montarTela
}

const BANCO = 'https://exemplo.invalido'
const ENV = { VITE_SUPABASE_URL: BANCO, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia', BASE_URL: '/' }

const ENCONTRO = { id: 'e-ficticio', tipo: 'ago', titulo: 'AGO fictícia', inicio: '2026-03-10T22:00:00Z', pauta: [] } as unknown as EncontroCompleto
const ATA_ASSINADA = {
  id: 'ata-ficticia',
  texto: 'Ata fictícia.',
  arquivo_caminho: null,
  assinada_secretario_em: '2026-03-11T12:00:00Z',
  assinada_presidente_em: '2026-03-11T13:00:00Z',
  assinada_secretario_cargo: null,
  assinada_presidente_cargo: null,
  secretario: { nome: 'Secretário Fictício' },
  presidente: { nome: 'Presidente Fictício' },
} satisfies Ata

const andar = async (ate: () => boolean = () => false) => {
  for (let i = 0; i < 500 && !ate(); i++) await new Promise<void>((pronto) => setImmediate(pronto))
  for (let i = 0; i < 20; i++) await new Promise<void>((pronto) => setImmediate(pronto))
}

describe('o foco do teclado no envio do arquivo (#195)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela> | undefined
  const globais = globalThis as unknown as Record<string, unknown>
  const deAntes = { fetch: globalThis.fetch, createImageBitmap: globais.createImageBitmap, window: globais.window }
  /** o armazenamento recebeu o arquivo e só responde quando o teste solta (true: deu certo) */
  let chegou: boolean
  let soltar: (deuCerto: boolean) => void
  let concluidos: { erro: string | null }[]

  before(async () => {
    // o aparelho reduz a foto (a imagem de mentira); sem `window`, o cliente do Supabase não se acha num navegador
    globais.createImageBitmap = async () => ({ width: 1200, height: 1600, close() {} })
    delete globais.window
    globalThis.fetch = async (entrada, opcoes) => {
      const url = new URL(new Request(entrada as string, opcoes as RequestInit).url)
      if (/^\/storage\/v1\/object\/(documentos|atas)\//.test(url.pathname)) {
        chegou = true
        const deuCerto = await new Promise<boolean>((pronto) => (soltar = pronto))
        return deuCerto ? Response.json({ Key: 'x', path: 'x', id: 'x' }) : Response.json({ statusCode: '500', error: 'x', message: 'falha de mentira' }, { status: 500 })
      }
      if (url.pathname === '/rest/v1/credenciais') return Response.json([])
      // o link de 10 minutos para abrir o arquivo da ata anexada
      if (url.pathname.startsWith('/storage/v1/object/sign/')) return Response.json({ signedURL: `${url.pathname.replace('/storage/v1', '')}?token=x` })
      return new Response(null, { status: 204 })
    }
    m = await montar<Modulo>(
      'foco-no-envio',
      `export { BotaoFoto } from './src/componentes/FotoDaPessoa'
       export { AtaOficial } from './src/telas/assembleias/Fechamento'
       export { montarTela } from 'react'`,
      ENV,
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/abaDeMentira.ts' },
    )
  })
  after(() => {
    globalThis.fetch = deAntes.fetch
    for (const [nome, valor] of Object.entries(deAntes)) {
      if (nome === 'fetch') continue
      if (valor === undefined) delete globais[nome]
      else globais[nome] = valor
    }
  })
  beforeEach(() => {
    chegou = false
    soltar = () => {}
    concluidos = []
  })
  afterEach(() => {
    tela?.desmontar()
    tela = undefined
  })

  function montarNaTela(elemento: unknown) {
    tela = m.montarTela(elemento)
    // o canvas que reduz a foto, no documento de mentira da tela
    Object.assign(document, {
      createElement: () => ({
        getContext: () => ({ fillRect() {}, drawImage() {} }),
        toBlob: (pronto: (b: Blob) => void) => pronto(new Blob(['foto fictícia'], { type: 'image/jpeg' })),
      }),
    })
    return tela
  }
  const aTela = () => tela as ReturnType<typeof montarTela>
  const campo = () => aTela().achar((n) => n.tipo === 'input' && n.props.type === 'file')[0]
  /** Um toque no campo abriria a escolha do arquivo? (desligado, ou o clique impedido, não abre) */
  function abreAEscolha(n: No): boolean {
    if (n.props.disabled) return false
    let impedido = false
    ;(n.props.onClick as ((e: object) => void) | undefined)?.({ preventDefault: () => void (impedido = true) })
    return !impedido
  }

  /** Põe o foco no botão, escolhe o arquivo e devolve onde estava o foco antes, durante e depois do envio. */
  async function enviar(arquivo: File, deuCerto: boolean) {
    aTela().clicar(campo())
    const antes = { foco: aTela().foco, abre: abreAEscolha(campo()) }
    ;(campo().props.onChange as (e: unknown) => void)({ target: { files: [arquivo], value: arquivo.name } })
    await andar(() => chegou)
    assert.ok(chegou, 'o arquivo não chegou ao armazenamento')
    const durante = { foco: aTela().foco, abre: abreAEscolha(campo()), indisponivel: campo().props['aria-disabled'] }
    soltar(deuCerto)
    await andar(() => concluidos.length > 0)
    assert.equal(concluidos.length, 1, 'o envio não terminou')
    const depois = { foco: aTela().foco, abre: abreAEscolha(campo()), indisponivel: campo().props['aria-disabled'] }
    return { antes, durante, depois }
  }

  it('a foto: o foco fica no botão durante e depois do envio, e o toque no meio do envio não abre a escolha', async () => {
    montarNaTela(h(m.BotaoFoto, { pessoaId: 'p-ficticia', propria: true, temFoto: true, concluir: (r) => void concluidos.push(r) }))
    const r = await enviar(new File(['foto fictícia'], 'foto.jpg', { type: 'image/jpeg' }), true)
    assert.deepEqual(r.antes, { foco: 'Trocar foto', abre: true })
    assert.deepEqual(r.durante, { foco: 'Enviando…', abre: false, indisponivel: true })
    assert.deepEqual(r.depois, { foco: 'Trocar foto', abre: true, indisponivel: false })
  })

  it('a foto: um segundo arquivo no meio do envio (arrastado até o campo, que não passa pelo clique) não vai', async () => {
    montarNaTela(h(m.BotaoFoto, { pessoaId: 'p-ficticia', propria: true, temFoto: true, concluir: (r) => void concluidos.push(r) }))
    const escolher = (nome: string) =>
      (campo().props.onChange as (e: unknown) => void)({ target: { files: [new File(['foto fictícia'], nome, { type: 'image/jpeg' })], value: nome } })
    escolher('primeira.jpg')
    await andar(() => chegou)
    const daPrimeira = soltar
    chegou = false
    escolher('segunda.jpg')
    await andar(() => chegou)
    assert.equal(chegou, false, 'o segundo arquivo foi enviado com o primeiro ainda subindo')
    daPrimeira(true)
    await andar(() => concluidos.length > 0)
    assert.deepEqual(concluidos.map((r) => r.erro), [null], 'um envio só, o primeiro, e deu certo')
  })

  it('a foto que não foi: o foco continua no botão, para tentar de novo', async () => {
    montarNaTela(h(m.BotaoFoto, { pessoaId: 'p-ficticia', propria: false, temFoto: false, concluir: (r) => void concluidos.push(r) }))
    const r = await enviar(new File(['foto fictícia'], 'foto.jpg', { type: 'image/jpeg' }), false)
    assert.notEqual(concluidos[0].erro, null)
    assert.equal(r.durante.foco, 'Enviando…')
    assert.deepEqual(r.depois, { foco: 'Enviar foto', abre: true, indisponivel: false })
  })

  it('a ata oficial: o foco fica no botão durante o envio e, se não foi, depois dele', async () => {
    montarNaTela(h(m.AtaOficial, { e: ENCONTRO, ata: ATA_ASSINADA, aoConcluir: (r) => void concluidos.push(r) }))
    const r = await enviar(new File(['%PDF-1.4 fictício'], 'ata.pdf', { type: 'application/pdf' }), false)
    assert.deepEqual(r.antes, { foco: 'Anexar a ata oficial em PDF', abre: true })
    assert.deepEqual(r.durante, { foco: 'Enviando…', abre: false, indisponivel: true })
    assert.deepEqual(r.depois, { foco: 'Anexar a ata oficial em PDF', abre: true, indisponivel: false })
  })

  /** A ata como o Fechamento a mostra, com outro botão na tela: a leitura de novo, depois do envio, traz a ata anexada. */
  let ata: Ata
  function Fechamento() {
    const aoConcluir = (r: { erro: string | null }) => {
      concluidos.push(r)
      if (r.erro === null) anexada()
    }
    return h('div', null, h('button', { type: 'button' }, 'Outro botão'), h(m.AtaOficial, { e: ENCONTRO, ata, aoConcluir }))
  }
  function anexada() {
    ata = { ...ATA_ASSINADA, arquivo_caminho: 'e-ficticio/ata-1.pdf' }
    aTela().redesenhar()
  }

  it('a ata oficial que foi (decisão de 21/12/2026): o foco vai para o arquivo anexado, que toma o lugar do botão', async () => {
    ata = ATA_ASSINADA
    montarNaTela(h(Fechamento))
    aTela().clicar(campo())
    ;(campo().props.onChange as (e: unknown) => void)({ target: { files: [new File(['%PDF-1.4 fictício'], 'ata.pdf', { type: 'application/pdf' })], value: 'ata.pdf' } })
    await andar(() => chegou)
    soltar(true)
    await andar(() => concluidos.length > 0)
    await andar()
    assert.deepEqual(concluidos.map((r) => r.erro), [null])
    assert.equal(aTela().foco, 'Abrir a ata assinada (arquivo)')
  })

  it('a ata que chega anexada sem o envio daqui (a tela lida de novo, ou aberta assim) não leva o foco', async () => {
    ata = ATA_ASSINADA
    montarNaTela(h(Fechamento))
    aTela().clicar(aTela().botao('Outro botão'))
    anexada()
    await andar()
    assert.ok(aTela().texto().includes('Abrir a ata assinada (arquivo)'), aTela().texto())
    assert.equal(aTela().foco, 'Outro botão')
    aTela().desmontar()
    montarNaTela(h(Fechamento))
    await andar()
    assert.equal(aTela().foco, null)
  })
})
