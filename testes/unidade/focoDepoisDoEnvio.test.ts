// O foco do teclado depois de um envio de arquivo que deu certo (issue #199, 21/12/2026): o botão do arquivo dá lugar a
// outra coisa, e o foco vai para ela, e não para o começo da página, como na ata anexada (#195, focoNoEnvio.test.ts). O
// "Anexar" do anexo do pedido de correção da igreja vira o cartão com "Trocar"; a imagem de fundo do editor da credencial
// vira "Tirar a imagem de fundo"; a ata escolhida vira a caixa com "Trocar"; e a imagem nova do editor abre as
// propriedades dela (o foco vai para o título). O foco vai uma vez, pelo envio feito ali e logo depois dele: o que já
// estava na tela, ou aparece mais tarde (a troca de lado no meio do envio, o item escolhido pela lista), não o puxa; e o
// envio que não foi deixa o foco onde estava. O teste monta cada um com o React de mentira (apoio/reactDeMentira.ts), que
// só foca o que o navegador foca (o botão, o campo, o link, e o resto só com `tabIndex`). Dados fictícios.
// Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h } from 'react'
import type { AnexoDoPedido } from '../../src/componentes/AnexoDoPedido.tsx'
import type { ArquivoEnviado } from '../../src/dados/correcoes.ts'
import type { ModeloGrupo } from '../../src/dados/credencial.ts'
import type { Editor, GavetaFundo } from '../../src/telas/credencial/EditorModelo.tsx'
import type { AtaEscolhida, ArquivoEscolhido } from '../../src/telas/igrejas/componentes.tsx'
import { MODELO_PADRAO, type Face, type ModeloCredencial } from '../../src/utilitarios/modeloCredencial.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela, useState } from './apoio/reactDeMentira.ts'

type Modulo = {
  AnexoDoPedido: typeof AnexoDoPedido
  GavetaFundo: typeof GavetaFundo
  Editor: typeof Editor
  AtaEscolhida: typeof AtaEscolhida
  montarTela: typeof montarTela
  useState: typeof useState
}

const BANCO = 'https://exemplo.invalido'
const ENV = { VITE_SUPABASE_URL: BANCO, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia', BASE_URL: '/' }

const MODELO = { id: 'modelo-ficticio', nome: 'Modelo fictício', tipo: 'padrao', desenho: null, salvo_em: null } as unknown as ModeloGrupo

const andar = async (ate: () => boolean = () => false) => {
  for (let i = 0; i < 500 && !ate(); i++) await new Promise<void>((pronto) => setImmediate(pronto))
  for (let i = 0; i < 20; i++) await new Promise<void>((pronto) => setImmediate(pronto))
}

const imagem = (nome: string) => new File(['imagem fictícia'], nome, { type: 'image/png' })
const pdf = (nome: string) => new File(['%PDF-1.4 fictício'], nome, { type: 'application/pdf' })

describe('o foco do teclado depois de um envio de arquivo que deu certo (#199)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela> | undefined
  const globais = globalThis as unknown as Record<string, unknown>
  const deAntes = { fetch: globalThis.fetch, createImageBitmap: globais.createImageBitmap, window: globais.window, ResizeObserver: globais.ResizeObserver }
  let erros: string[]
  /** o armazenamento das imagens do modelo: recebe, falha, ou segura o arquivo até o teste soltar */
  let envio: 'ok' | 'falha' | 'segurar'
  let soltar: (() => void) | null

  before(async () => {
    globais.createImageBitmap = async () => ({ width: 1200, height: 1600, close() {} })
    // sem `window`, o cliente do Supabase não se acha num navegador
    delete globais.window
    globalThis.fetch = async (entrada, opcoes) => {
      const url = new URL(new Request(entrada as string, opcoes as RequestInit).url)
      if (/^\/storage\/v1\/object\/credencial-modelo\//.test(url.pathname)) {
        if (envio === 'falha') return Response.json({ statusCode: '500', error: 'x', message: 'falha de mentira' }, { status: 500 })
        if (envio === 'segurar') await new Promise<void>((pronto) => (soltar = pronto))
        return Response.json({ Key: 'x', path: 'x', id: 'x' })
      }
      // as leituras do editor (a lista para a prévia) voltam vazias
      return Response.json([])
    }
    m = await montar<Modulo>(
      'foco-depois-do-envio',
      `export { AnexoDoPedido } from './src/componentes/AnexoDoPedido'
       export { GavetaFundo, Editor } from './src/telas/credencial/EditorModelo'
       export { AtaEscolhida } from './src/telas/igrejas/componentes'
       export { montarTela, useState } from 'react'`,
      ENV,
      {
        react: 'testes/unidade/apoio/reactDeMentira.ts',
        'react-router': 'testes/unidade/apoio/abaDeMentira.ts',
        'src/componentes/CartaoCredencial.tsx': 'testes/unidade/apoio/semCartaoCredencial.ts',
      },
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
    erros = []
    envio = 'ok'
    soltar = null
  })
  afterEach(() => {
    tela?.desmontar()
    tela = undefined
  })

  function montarNaTela(elemento: unknown) {
    tela = m.montarTela(elemento)
    // o canvas que reduz a imagem, no documento de mentira da tela
    Object.assign(document, {
      createElement: () => ({
        getContext: () => ({ fillRect() {}, drawImage() {} }),
        toBlob: (pronto: (b: Blob) => void) => pronto(new Blob(['imagem fictícia'], { type: 'image/png' })),
      }),
    })
  }
  const aTela = () => tela as ReturnType<typeof montarTela>
  const campo = () => aTela().achar((n) => n.tipo === 'input' && n.props.type === 'file')[0]
  const escolher = (arquivo: File) => (campo().props.onChange as (e: unknown) => void)({ target: { files: [arquivo], value: arquivo.name } })
  /** O foco está no que começa com este texto? */
  function focoEm(texto: string) {
    const foco = aTela().foco
    assert.ok(foco?.startsWith(texto), `o foco devia estar em "${texto}", está em ${JSON.stringify(foco)}`)
  }

  describe('o anexo do pedido de correção da igreja: o "Anexar" vira o cartão com "Trocar"', () => {
    let inicial: ArquivoEnviado | null
    let falhar: boolean
    /** O pedido de correção, que guarda o arquivo anexado (como a tela de verdade). */
    function Pedido() {
      const [arquivo, setArquivo] = m.useState<ArquivoEnviado | null>(inicial)
      return h(
        'div',
        null,
        h('button', { type: 'button' }, 'Outro botão'),
        h(m.AnexoDoPedido, {
          rotulo: 'o cartão CNPJ',
          textoVazio: 'Anexe o cartão CNPJ (PDF ou foto)',
          aceita: 'application/pdf,image/*',
          arquivo,
          enviar: async (f: File) =>
            falhar ? { dados: null, erro: 'Falha de mentira.' } : { dados: { caminho: `x/${f.name}`, nome: f.name, tamanho: 1000, tipo: 'application/pdf' }, erro: null },
          aoMudar: setArquivo,
        } as Parameters<typeof AnexoDoPedido>[0]),
      )
    }
    const anexar = () => aTela().botao('Anexar o cartão CNPJ')
    beforeEach(() => {
      inicial = null
      falhar = false
    })

    it('o arquivo anexado: o foco vai para o cartão (com o nome do arquivo); na troca, para o cartão com o arquivo novo', async () => {
      montarNaTela(h(Pedido))
      aTela().clicar(anexar())
      focoEm('Anexar o cartão CNPJ')
      escolher(pdf('cnpj.pdf'))
      await andar(() => aTela().texto().includes('anexado agora'))
      assert.equal(aTela().foco, 'Anexado: cnpj.pdf (o cartão CNPJ)')
      const [cartao] = aTela().achar((n) => n.props.className === 'anexo-pronto')
      assert.equal(cartao.props.role, 'group', 'o cartão focado sem papel para o leitor de tela')
      aTela().clicar(aTela().botao('Trocar o cartão CNPJ'))
      escolher(pdf('cnpj-novo.pdf'))
      await andar(() => aTela().texto().includes('cnpj-novo.pdf'))
      assert.equal(aTela().foco, 'Anexado: cnpj-novo.pdf (o cartão CNPJ)')
    })

    it('o envio que não foi: o foco fica no "Anexar", para tentar de novo', async () => {
      falhar = true
      montarNaTela(h(Pedido))
      aTela().clicar(anexar())
      escolher(pdf('cnpj.pdf'))
      await andar(() => aTela().texto().includes('Falha de mentira.'))
      focoEm('Anexar o cartão CNPJ')
    })

    it('o arquivo que já estava anexado (o pedido aberto de novo) não puxa o foco', async () => {
      inicial = { caminho: 'x/cnpj.pdf', nome: 'cnpj.pdf', tamanho: 1000, tipo: 'application/pdf' } as ArquivoEnviado
      montarNaTela(h(Pedido))
      aTela().clicar(aTela().botao('Outro botão'))
      aTela().redesenhar()
      await andar()
      focoEm('Outro botão')
    })
  })

  describe('a imagem de fundo do editor da credencial: vira "Tirar a imagem de fundo"', () => {
    /** A gaveta Fundo, com a frente sem imagem e o verso com uma, e a troca de lado (como o editor). */
    function Fundo() {
      const [modelo, setModelo] = m.useState<ModeloCredencial>({
        ...MODELO_PADRAO,
        frente: { ...MODELO_PADRAO.frente, imagem: null },
        verso: { ...MODELO_PADRAO.verso, imagem: 'credencial-modelo/verso-ficticio.png' },
      })
      const [lado, setLado] = m.useState<'frente' | 'verso'>('frente')
      return h(
        'div',
        null,
        h('button', { type: 'button', onClick: () => setLado(lado === 'frente' ? 'verso' : 'frente') }, 'Trocar de lado'),
        h(m.GavetaFundo, {
          modelo,
          face: modelo[lado],
          lado,
          mudarFace: (fn: (f: Face) => Face) => setModelo((antes) => ({ ...antes, [lado]: fn(antes[lado]) })),
          aoErro: (erro: string) => void erros.push(erro),
        }),
      )
    }

    it('a imagem enviada: o foco vai para "Tirar a imagem de fundo"', async () => {
      montarNaTela(h(Fundo))
      aTela().clicar(campo())
      focoEm('Enviar uma imagem de fundo')
      escolher(imagem('fundo.png'))
      await andar(() => aTela().texto().includes('Tirar a imagem de fundo'))
      assert.deepEqual(erros, [])
      assert.equal(aTela().foco, 'Tirar a imagem de fundo')
    })

    it('a imagem de fundo que já estava (o outro lado) não puxa o foco', async () => {
      montarNaTela(h(Fundo))
      aTela().tocar(aTela().botao('Trocar de lado'))
      await andar()
      assert.ok(aTela().texto().includes('Tirar a imagem de fundo'), aTela().texto())
      assert.equal(aTela().foco, 'Trocar de lado')
    })

    it('o envio que não foi: o foco fica no campo, para tentar de novo', async () => {
      envio = 'falha'
      montarNaTela(h(Fundo))
      aTela().clicar(campo())
      escolher(imagem('fundo.png'))
      await andar(() => erros.length > 0)
      assert.equal(erros.length, 1)
      focoEm('Enviar uma imagem de fundo')
    })

    it('a troca de lado no meio do envio: nem o outro lado nem a volta puxam o foco', async () => {
      envio = 'segurar'
      montarNaTela(h(Fundo))
      aTela().clicar(campo())
      escolher(imagem('fundo.png'))
      await andar(() => soltar !== null)
      // vai ao verso (que já tem imagem) enquanto a da frente sobe
      aTela().tocar(aTela().botao('Trocar de lado'))
      await andar()
      soltar?.()
      await andar()
      assert.equal(aTela().foco, 'Trocar de lado', 'o "Tirar" do verso puxou o foco')
      // volta à frente, que agora tem a imagem enviada
      aTela().tocar(aTela().botao('Trocar de lado'))
      await andar()
      assert.ok(aTela().texto().includes('Tirar a imagem de fundo'), aTela().texto())
      assert.equal(aTela().foco, 'Trocar de lado', 'a volta à frente puxou o foco')
    })
  })

  describe('a ata escolhida: vira a caixa com "Trocar"', () => {
    /** O formulário da ata, que guarda as partes escolhidas (como a tela de verdade). */
    function Ata() {
      const [arquivos, setArquivos] = m.useState<ArquivoEscolhido[]>([])
      return h(m.AtaEscolhida, { arquivos, aoMudar: setArquivos, titulo: 'Ata da eleição de 10/03/2026', rotulo: 'a ata da eleição' })
    }

    it('a ata escolhida: o foco vai para a caixa; trocada, para a caixa de novo', async () => {
      montarNaTela(h(Ata))
      aTela().clicar(campo())
      focoEm('Escolher a ata da eleição')
      escolher(pdf('ata.pdf'))
      await andar(() => aTela().texto().includes('escolhida'))
      focoEm('Ata da eleição de 10/03/2026')
      aTela().tocar(aTela().botao('Trocar'))
      await andar()
      aTela().clicar(campo())
      escolher(pdf('ata-assinada.pdf'))
      await andar(() => aTela().texto().includes('escolhida'))
      assert.equal(aTela().foco, 'Ata da eleição de 10/03/2026')
      const [caixa] = aTela().achar((n) => n.props.className === 'caixa-ata')
      assert.equal(caixa.props.role, 'group', 'a caixa focada sem papel para o leitor de tela')
    })

    it('o arquivo que não serve: o foco fica no "Escolher", com o aviso', async () => {
      montarNaTela(h(Ata))
      aTela().clicar(campo())
      escolher(new File(['texto fictício'], 'nota.txt', { type: 'text/plain' }))
      await andar(() => aTela().achar((n) => n.props.role === 'alert').length > 0)
      assert.ok(!aTela().texto().includes('escolhida'), aTela().texto())
      focoEm('Escolher a ata da eleição')
    })
  })

  describe('a imagem nova no editor da credencial: abre as propriedades dela', () => {
    beforeEach(() => {
      // o editor escuta as teclas e a saída da página, e o palco mede o espaço dele
      globais.window = { addEventListener() {}, removeEventListener() {}, confirm: () => true, location: { origin: BANCO } }
      globais.ResizeObserver = class {
        observe() {}
        disconnect() {}
      }
    })
    afterEach(() => {
      // o editor sai da tela (e para de escutar a janela) antes de a janela de mentira sair
      tela?.desmontar()
      tela = undefined
      delete globais.window
      delete globais.ResizeObserver
    })
    const abrirImagens = () => aTela().tocar(aTela().botao('Imagens'))

    it('a imagem enviada: o foco vai para o título das propriedades', async () => {
      montarNaTela(h(m.Editor, { m: MODELO, aoMudar: () => {} }))
      abrirImagens()
      await andar()
      aTela().clicar(campo())
      focoEm('Enviar uma imagem')
      escolher(imagem('selo.png'))
      await andar(() => aTela().texto().includes('Imagem enviada'))
      assert.equal(aTela().foco, 'Imagem enviada')
      // as abas Cartão e Item: o título que já foi focado não puxa o foco de novo
      aTela().tocar(aTela().botao('Cartão'))
      await andar()
      aTela().tocar(aTela().botao('Item'))
      await andar()
      assert.ok(aTela().texto().includes('Imagem enviada'), aTela().texto())
      assert.equal(aTela().foco, 'Item')
    })

    it('o envio que não foi: o foco fica no campo, e nenhum item novo abre', async () => {
      envio = 'falha'
      montarNaTela(h(m.Editor, { m: MODELO, aoMudar: () => {} }))
      abrirImagens()
      await andar()
      aTela().clicar(campo())
      escolher(imagem('selo.png'))
      await andar(() => aTela().achar((n) => n.props.role === 'alert').length > 0)
      assert.ok(!aTela().texto().includes('Imagem enviada'), aTela().texto())
      focoEm('Enviar uma imagem')
    })

    it('a troca de lado no meio do envio: o item escolhido depois pela lista de Camadas não puxa o foco', async () => {
      envio = 'segurar'
      montarNaTela(h(m.Editor, { m: MODELO, aoMudar: () => {} }))
      abrirImagens()
      await andar()
      aTela().clicar(campo())
      escolher(imagem('selo.png'))
      await andar(() => soltar !== null)
      aTela().tocar(aTela().botao('Verso'))
      await andar()
      soltar?.()
      await andar()
      assert.equal(aTela().foco, 'Verso')
      aTela().tocar(aTela().botao('Camadas'))
      await andar()
      const [item] = aTela().achar((n) => n.tipo === 'button' && String(n.props.className ?? '').startsWith('editor-item'))
      aTela().tocar(item)
      const naLista = aTela().foco
      await andar()
      assert.ok(aTela().achar((n) => n.tipo === 'h2' && n.props.tabIndex === -1).length > 0, 'as propriedades do item não abriram')
      assert.equal(aTela().foco, naLista, 'o título das propriedades puxou o foco da lista')
    })

    it('o logo do sistema (sem envio de arquivo): o foco fica no botão', async () => {
      montarNaTela(h(m.Editor, { m: MODELO, aoMudar: () => {} }))
      abrirImagens()
      await andar()
      aTela().tocar(aTela().botao('+ Logo do sistema'))
      await andar()
      assert.ok(aTela().texto().includes('Logo do sistema'), aTela().texto())
      assert.equal(aTela().foco, '+ Logo do sistema')
    })
  })
})
