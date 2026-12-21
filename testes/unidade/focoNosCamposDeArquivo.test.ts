// O foco do teclado não sai dos outros campos de arquivo durante o envio (issue #198, 21/12/2026), do mesmo jeito da foto e
// da ata oficial (#195, focoNoEnvio.test.ts): o campo fica `aria-disabled` (a peça enquantoEnvia), nunca desligado, que
// tira o foco dele; o toque no meio do envio não abre a escolha do arquivo; e um segundo arquivo no meio do envio (o
// arrastado até o campo não passa pelo clique) não vai. Cada campo: as imagens do modelo da credencial (três lugares do
// editor), o logotipo de uma denominação, os documentos das igrejas, o documento ou a foto do pedido que voltou e o anexo
// do pedido de correção da igreja. O teste monta cada um com o React de mentira (apoio/reactDeMentira.ts) e segura o
// arquivo na "porta" (o armazenamento, ou o aparelho que prepara a foto) até o teste soltar. Dados fictícios.
// Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h } from 'react'
import type { AnexoDoPedido } from '../../src/componentes/AnexoDoPedido.tsx'
import type { Pedido } from '../../src/dados/pedidos.ts'
import type { GavetaFundo, GavetaImagens, PropriedadesImagem } from '../../src/telas/credencial/EditorModelo.tsx'
import type { LinhaLogotipo } from '../../src/telas/credencial/Simbolos.tsx'
import type { EscolherArquivos } from '../../src/telas/igrejas/componentes.tsx'
import type { CorrigirOPedido } from '../../src/telas/pedido/FormularioPedido.tsx'
import { MODELO_PADRAO } from '../../src/utilitarios/modeloCredencial.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela, No } from './apoio/reactDeMentira.ts'

type Modulo = {
  GavetaImagens: typeof GavetaImagens
  GavetaFundo: typeof GavetaFundo
  PropriedadesImagem: typeof PropriedadesImagem
  LinhaLogotipo: typeof LinhaLogotipo
  EscolherArquivos: typeof EscolherArquivos
  CorrigirOPedido: typeof CorrigirOPedido
  AnexoDoPedido: typeof AnexoDoPedido
  montarTela: typeof montarTela
}

const BANCO = 'https://exemplo.invalido'
const ENV = { VITE_SUPABASE_URL: BANCO, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia', BASE_URL: '/' }

const PEDIDO = {
  id: 'pedido-ficticio',
  pessoa_id: 'p-ficticia',
  situacao: 'pendente',
  titulo_id: 't-ficticio',
  titulo_desde: '2010-01-01',
  // sem a igreja escrita: a busca da igreja, que só abre quando a igreja volta para corrigir, não procura nada
  igreja_id: null,
  igreja_informada: null,
  igreja_bairro: null,
  denominacao_informada: null,
  funcao: '',
  pastor_presidente: false,
  foto_caminho: 'pessoas/p-ficticia/foto-1.jpg',
  comprovante_caminho: null,
  observacoes: null,
  declara_principios_fe: true,
  declara_estatuto: true,
  consente_lgpd: true,
} as unknown as Pedido

const andar = async (ate: () => boolean = () => false) => {
  for (let i = 0; i < 500 && !ate(); i++) await new Promise<void>((pronto) => setImmediate(pronto))
  for (let i = 0; i < 20; i++) await new Promise<void>((pronto) => setImmediate(pronto))
}

const imagem = (nome: string) => new File(['imagem fictícia'], nome, { type: 'image/png' })
const pdf = (nome: string) => new File(['%PDF-1.4 fictício'], nome, { type: 'application/pdf' })

describe('o foco do teclado nos outros campos de arquivo durante o envio (#198)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela> | undefined
  const globais = globalThis as unknown as Record<string, unknown>
  const deAntes = { fetch: globalThis.fetch, createImageBitmap: globais.createImageBitmap, window: globais.window }
  /** onde o arquivo fica esperando o teste soltar: no armazenamento, ou no aparelho, que prepara a foto */
  let porta: 'armazenamento' | 'aparelho'
  /** quantos arquivos chegaram à porta */
  let chegadas: number
  let soltar: (deuCerto: boolean) => void
  /** o que o campo devolveu à tela de fora: 'ok' (o arquivo chegou) ou 'erro' */
  let resultados: string[]
  const deuCerto = () => void resultados.push('ok')
  const deuErro = () => void resultados.push('erro')
  /** o pedido que voltou para corrigir não vai de novo (a falha do banco) */
  let pedidoFalha: boolean

  const esperarNaPorta = () => {
    chegadas += 1
    return new Promise<boolean>((pronto) => (soltar = pronto))
  }

  before(async () => {
    globais.createImageBitmap = async () => {
      if (porta === 'aparelho' && !(await esperarNaPorta())) throw new Error('imagem de mentira que não se lê')
      return { width: 1200, height: 1600, close() {} }
    }
    // sem `window`, o cliente do Supabase não se acha num navegador
    delete globais.window
    globalThis.fetch = async (entrada, opcoes) => {
      const url = new URL(new Request(entrada as string, opcoes as RequestInit).url)
      if (/^\/storage\/v1\/object\/(documentos|credencial-modelo)\//.test(url.pathname)) {
        // com a porta no aparelho, o armazenamento recebe na hora
        const deuCerto = porta === 'armazenamento' ? await esperarNaPorta() : true
        return deuCerto ? Response.json({ Key: 'x', path: 'x', id: 'x' }) : Response.json({ statusCode: '500', error: 'x', message: 'falha de mentira' }, { status: 500 })
      }
      if (url.pathname === '/rest/v1/pedidos_associacao' && pedidoFalha) return Response.json({ message: 'falha de mentira', code: 'P0001' }, { status: 400 })
      return new Response(null, { status: 204 })
    }
    m = await montar<Modulo>(
      'foco-nos-campos-de-arquivo',
      `export { GavetaImagens, GavetaFundo, PropriedadesImagem } from './src/telas/credencial/EditorModelo'
       export { LinhaLogotipo } from './src/telas/credencial/Simbolos'
       export { EscolherArquivos } from './src/telas/igrejas/componentes'
       export { CorrigirOPedido } from './src/telas/pedido/FormularioPedido'
       export { AnexoDoPedido } from './src/componentes/AnexoDoPedido'
       export { montarTela } from 'react'`,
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
    chegadas = 0
    soltar = () => {}
    resultados = []
    pedidoFalha = false
  })
  afterEach(() => {
    tela?.desmontar()
    tela = undefined
  })

  const aTela = () => tela as ReturnType<typeof montarTela>
  const campo = () => aTela().achar((n) => n.tipo === 'input' && n.props.type === 'file')[0]
  /** Um toque no campo abriria a escolha do arquivo? (desligado, ou o clique impedido, não abre) */
  function abreAEscolha(n: No): boolean {
    if (n.props.disabled) return false
    let impedido = false
    ;(n.props.onClick as ((e: object) => void) | undefined)?.({ preventDefault: () => void (impedido = true) })
    return !impedido
  }
  const escolher = (arquivo: File) => (campo().props.onChange as (e: unknown) => void)({ target: { files: [arquivo], value: arquivo.name } })

  type Caso = {
    porta: 'armazenamento' | 'aparelho'
    montar: () => unknown
    arquivo: (nome: string) => File
    /** o nome do campo, para quem usa o teclado, antes e durante o envio (o começo do texto) */
    antes: string
    durante: string
    /** o que a tela diz enquanto o arquivo vai (sem isto, o mesmo do `durante`) */
    ocupado?: string
    /** onde a pessoa toca para escolher o arquivo; sem isto, o próprio campo (dentro do rótulo, ou ligado a ele) */
    botao?: () => No
  }

  /** O pedido de associação que voltou para corrigir só o arquivo, ou o arquivo e outro item. */
  const pedidoQueVoltou = (aCorrigir: Parameters<typeof CorrigirOPedido>[0]['aCorrigir']) =>
    h(m.CorrigirOPedido, {
      pessoaId: 'p-ficticia',
      pedido: PEDIDO,
      titulos: [],
      igrejas: [],
      dadosPessoa: { nome: 'Ministro Fictício', telefone: null, cpf: null, nome_pai: null, nome_mae: null },
      aCorrigir,
      aoEnviar: deuCerto,
    })
  /** Monta a tela e o canvas que reduz a imagem, no documento de mentira dela. */
  function montarNaTela(elemento: unknown, onde: 'armazenamento' | 'aparelho') {
    porta = onde
    tela = m.montarTela(elemento)
    Object.assign(document, {
      createElement: () => ({
        getContext: () => ({ fillRect() {}, drawImage() {} }),
        toBlob: (pronto: (b: Blob) => void) => pronto(new Blob(['imagem fictícia'], { type: 'image/png' })),
      }),
    })
  }

  const CASOS: Record<string, Caso> = {
    'a imagem do modelo da credencial (editor, gaveta Imagens)': {
      porta: 'armazenamento',
      montar: () => h(m.GavetaImagens, { adicionar: deuCerto, aoErro: deuErro }),
      arquivo: imagem,
      antes: 'Enviar uma imagem',
      durante: 'Enviando…',
    },
    'a imagem de fundo do cartão (editor, gaveta Fundo)': {
      porta: 'armazenamento',
      montar: () =>
        h(m.GavetaFundo, { modelo: MODELO_PADRAO, face: { ...MODELO_PADRAO.frente, imagem: null, marca: null }, mudarFace: deuCerto, lado: 'frente', aoErro: deuErro }),
      arquivo: imagem,
      antes: 'Enviar uma imagem de fundo',
      durante: 'Enviando…',
    },
    'a troca da imagem escolhida no editor': {
      porta: 'armazenamento',
      montar: () => {
        const logo = MODELO_PADRAO.frente.elementos.find((e) => e.tipo === 'imagem')
        return h(m.PropriedadesImagem, { e: logo as Parameters<typeof PropriedadesImagem>[0]['e'], alterar: deuCerto, aoErro: deuErro })
      },
      arquivo: imagem,
      antes: 'Trocar a imagem',
      durante: 'Enviando…',
    },
    'o logotipo de uma denominação': {
      porta: 'armazenamento',
      montar: () => h(m.LinhaLogotipo, { d: { id: 'd-ficticia', nome: 'Denominação Fictícia', tradicao: null, logotipo: null, logotipo_em: null }, aoMudar: (r: object) => void resultados.push('erro' in r ? 'erro' : 'ok') }),
      arquivo: imagem,
      antes: 'Enviar',
      durante: 'Enviando…',
    },
    'os documentos da igreja (a foto é preparada no aparelho)': {
      porta: 'aparelho',
      montar: () => h(m.EscolherArquivos, { arquivos: [], aoMudar: deuCerto, rotulo: 'o estatuto' }),
      arquivo: (nome) => new File(['foto fictícia'], nome, { type: 'image/jpeg' }),
      antes: 'Escolher o estatuto',
      durante: 'Preparando…',
    },
    'o documento do pedido de associação que voltou': {
      porta: 'armazenamento',
      montar: () => pedidoQueVoltou(['comprovante']),
      arquivo: pdf,
      antes: 'Fotografar o documento',
      durante: 'Enviando o documento…',
      // depois do arquivo, o pedido vai de novo ("Enviando de novo…")
      ocupado: 'Enviando',
    },
    'o anexo do pedido de correção da igreja (o botão "Anexar" abre o campo escondido)': {
      porta: 'armazenamento',
      montar: () =>
        h(m.AnexoDoPedido, {
          rotulo: 'o cartão CNPJ',
          textoVazio: 'Anexe o cartão CNPJ (PDF ou foto)',
          aceita: 'application/pdf,image/*',
          arquivo: null,
          enviar: async () => ((await esperarNaPorta()) ? { dados: { caminho: 'x', nome: 'cnpj.pdf', tamanho: 1000, tipo: 'application/pdf' }, erro: null } : { dados: null, erro: 'Falha de mentira.' }),
          aoMudar: deuCerto,
        } as Parameters<typeof AnexoDoPedido>[0]),
      arquivo: pdf,
      antes: 'Anexar o cartão CNPJ',
      durante: 'Anexar o cartão CNPJ',
      ocupado: 'Mandando o arquivo…',
      botao: () => aTela().achar((n) => n.tipo === 'button' && n.props['aria-label'] === 'Anexar o cartão CNPJ')[0],
    },
  }

  for (const [nome, caso] of Object.entries(CASOS)) {
    describe(nome, () => {
      const montarOCaso = () => montarNaTela(caso.montar(), caso.porta)
      /** O foco está no campo com este nome (o começo dele)? */
      function focoEm(texto: string) {
        const foco = aTela().foco
        assert.ok(foco?.startsWith(texto), `o foco devia estar em "${texto}", está em ${JSON.stringify(foco)}`)
      }
      /** O toque abre a escolha do arquivo? No botão que abre o campo escondido, conta se a escolha abriu. */
      function abre(): boolean {
        if (!caso.botao) return abreAEscolha(campo())
        const botao = caso.botao()
        if (botao.props.disabled) return false
        const antes = aTela().escolhas
        aTela().clicar(botao)
        return aTela().escolhas > antes
      }
      const indisponivel = () => (caso.botao ? caso.botao() : campo()).props['aria-disabled']
      const terminou = () => !aTela().texto().includes(caso.ocupado ?? caso.durante)

      it('o foco fica no campo durante o envio, e o toque no meio dele não abre a escolha', async () => {
        montarOCaso()
        aTela().clicar(caso.botao?.() ?? campo())
        focoEm(caso.antes)
        escolher(caso.arquivo('primeiro'))
        await andar(() => chegadas > 0)
        assert.equal(chegadas, 1, 'o arquivo não chegou à porta')
        focoEm(caso.durante)
        assert.equal(campo().props.disabled, undefined, 'o campo ficou desligado (o navegador tira o foco dele)')
        assert.equal(indisponivel(), true, 'o leitor de tela não sabe que está indisponível')
        assert.equal(abre(), false, 'o toque no meio do envio abriu a escolha do arquivo')
        soltar(true)
        await andar(terminou)
      })

      it('o envio que não foi: o foco continua no campo, para tentar de novo', async () => {
        montarOCaso()
        aTela().clicar(caso.botao?.() ?? campo())
        escolher(caso.arquivo('primeiro'))
        await andar(() => chegadas > 0)
        soltar(false)
        await andar(terminou)
        assert.ok(terminou(), 'o envio não terminou')
        assert.ok(!resultados.includes('ok'), 'o envio que não foi chegou à tela como se tivesse ido')
        focoEm(caso.antes)
        assert.equal(indisponivel(), false)
        assert.equal(abre(), true, 'depois do envio, o toque não abre a escolha do arquivo')
      })

      it('o envio que deu certo: o arquivo chega à tela, e a trava solta (para trocar o arquivo)', async () => {
        montarOCaso()
        escolher(caso.arquivo('primeiro'))
        await andar(() => chegadas > 0)
        soltar(true)
        await andar(terminou)
        assert.ok(terminou(), 'o envio não terminou')
        assert.deepEqual(resultados, ['ok'])
        assert.equal(indisponivel(), false)
        assert.equal(abre(), true, 'depois do envio, o toque não abre a escolha do arquivo')
      })

      it('um segundo arquivo no meio do envio (arrastado até o campo, sem o clique) não vai', async () => {
        montarOCaso()
        escolher(caso.arquivo('primeiro'))
        await andar(() => chegadas > 0)
        const daPrimeira = soltar
        escolher(caso.arquivo('segundo'))
        await andar()
        assert.equal(chegadas, 1, 'o segundo arquivo foi com o primeiro ainda no caminho')
        daPrimeira(true)
        await andar(terminou)
        assert.ok(terminou(), 'o envio não terminou')
        assert.equal(chegadas, 1)
      })
    })
  }

  describe('o pedido que voltou para corrigir: o envio do arquivo não fica preso (#200)', () => {
    const rotulo = () => aTela().achar((n) => n.tipo === 'label' && n.props.htmlFor === campo().props.id)[0]
    /** o rótulo (indisponível e apagado, sem receber o toque) e o campo, ocupados? */
    const ocupados = () => ({
      rotulo: rotulo().props['aria-disabled'],
      apagado: String(rotulo().props.className).includes('botao-ocupado'),
      campo: campo().props['aria-disabled'],
    })
    const LIVRES = { rotulo: false, apagado: false, campo: false }

    it('falta um dado do outro item que voltou (o CPF): o aviso vem antes de o arquivo subir, e nada fica preso', async () => {
      montarNaTela(pedidoQueVoltou(['comprovante', 'dados_pessoais']), 'armazenamento')
      escolher(pdf('documento'))
      await andar()
      assert.equal(chegadas, 0, 'o arquivo subiu sem uso: faltava um dado')
      assert.ok(aTela().texto().includes('Informe o seu CPF.'), aTela().texto())
      assert.ok(aTela().texto().includes('Fotografar o documento'), 'o rótulo ficou preso no "Enviando…"')
      assert.deepEqual(ocupados(), LIVRES)
      assert.deepEqual(resultados, [])
    })

    it('o arquivo subiu, mas o pedido não foi de novo (a falha do banco): o rótulo e o campo voltam, com o aviso', async () => {
      pedidoFalha = true
      montarNaTela(pedidoQueVoltou(['comprovante']), 'armazenamento')
      escolher(pdf('documento'))
      await andar(() => chegadas > 0)
      soltar(true)
      await andar(() => !aTela().texto().includes('Enviando'))
      assert.ok(aTela().texto().includes('Fotografar o documento'), aTela().texto())
      assert.deepEqual(ocupados(), LIVRES)
      assert.equal(aTela().achar((n) => n.props.role === 'alert').length, 1, 'o aviso da falha não apareceu')
      assert.deepEqual(resultados, [])
    })

    it('a foto ainda sendo preparada no aparelho: o rótulo já diz que está enviando, como o campo', async () => {
      montarNaTela(pedidoQueVoltou(['foto']), 'aparelho')
      escolher(new File(['foto fictícia'], 'rosto.jpg', { type: 'image/jpeg' }))
      await andar(() => chegadas > 0)
      assert.ok(aTela().texto().includes('Enviando a foto…'), aTela().texto())
      assert.deepEqual(ocupados(), { rotulo: true, apagado: true, campo: true })
      soltar(true)
      await andar(() => !aTela().texto().includes('Enviando'))
      assert.deepEqual(resultados, ['ok'])
      assert.deepEqual(ocupados(), LIVRES)
    })
  })
})
