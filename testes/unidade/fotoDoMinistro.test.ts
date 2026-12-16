// A secretaria envia e troca a foto do ministro pela ficha (decisão de 16/12/2026, issue #170), com o mesmo botão e o
// mesmo envio de Meu perfil: o alto da ficha, o atalho no aviso do que falta para a credencial e o que a troca faz na
// rede (o arquivo, o cadastro e a cópia da página do QR Code). Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { FichaAssociado } from '../../src/dados/associados.ts'
import type { trocarFoto } from '../../src/dados/portal.ts'
import type { ContextoSessao } from '../../src/estado/contexto.ts'
import { DADOS_EXEMPLO } from '../../src/utilitarios/modeloCredencial.ts'
import type { desenhados } from './apoio/jsxDeMentira.ts'
import { montar } from './apoio/montar.ts'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'

const PESSOA = DADOS_EXEMPLO.pessoa_id
const BANCO = 'https://exemplo.invalido'
const ENV = { VITE_SUPABASE_URL: BANCO, VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia', BASE_URL: '/' }

describe('o alto da ficha do ministro', () => {
  let telas: { DetalheMinistro: ComponentType; ITENS_MENU: { caminho: string; pronto: boolean }[]; cargaPronta: typeof cargaPronta; desenhados: typeof desenhados }

  before(async () => {
    telas = await montar(
      'foto-na-ficha',
      `export { DetalheMinistro } from './src/telas/ministros/DetalheMinistro'
       export { ITENS_MENU } from './src/componentes/menu'
       export { cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'
       export { desenhados } from './testes/unidade/apoio/jsxDeMentira'`,
      ENV,
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts', 'react/jsx-runtime': 'testes/unidade/apoio/jsxDeMentira.ts' },
    )
    Object.assign(globalThis, { window: { location: { origin: BANCO } } })
  })

  function desenhar(foto: string | null, pendencias: string[], aba = '', situacao: FichaAssociado['associado']['situacao'] = 'ativo'): string {
    const ficha: FichaAssociado = {
      associado: {
        id: 'a1', pessoa_id: PESSOA, numero_registro: 1234, situacao, forma_admissao: 'cadastro_inicial', admitido_em: '2021-06-01', assembleia_data: null,
        assembleia_ata: null, observacoes: null, nome: DADOS_EXEMPLO.nome, email: null, telefone: null, tem_login: false, titulo_id: null, titulo: 'Evangelista',
        igreja_id: null, igreja: null, funcao: null, jubilado: false, pastor_presidente: false, categoria_contribuicao: 'nao_presidente',
      },
      titulos: [],
      vinculos: [],
      identidade: { cpf: null, nome_pai: null, nome_mae: null },
      pendencias,
    }
    const pacote = { fim_mandato: null, texto_verso: '', modelo: null, modelos: {}, credenciais: [{ ...DADOS_EXEMPLO, pendencias }] }
    telas.desenhados.length = 0
    telas.cargaPronta.atual = { situacao: 'ok', dados: { ficha, foto, titulos: [], igrejas: [], valores: [], situacao: null, aLigar: null, suspensao: null, ...pacote } }
    return renderToStaticMarkup(
      h(
        MemoryRouter,
        { initialEntries: [`/ministros/${PESSOA}${aba}`] },
        h(Routes, null, h(Route, { path: '/ministros/:pessoaId', element: h(telas.DetalheMinistro) }), h(Route, { path: '/ministros/:pessoaId/:aba', element: h(telas.DetalheMinistro) })),
      ),
    )
  }
  const alto = (html: string) => /<section class="bloco cabecalho-ficha"[\s\S]*?<\/section>/.exec(html)![0]
  const botoes = (html: string) => [...html.matchAll(/<label class="[^"]*botao-arquivo[^"]*">[\s\S]*?<\/label>/g)].map((m) => m[0])

  it('tem o botão de Meu perfil: "Enviar foto" para quem não tem, "Trocar foto" para quem tem, em qualquer aba', () => {
    for (const aba of ['', '/igreja', '/acesso']) {
      for (const [foto, texto] of [[null, 'Enviar foto'], [`pessoas/${PESSOA}/foto-1.jpg`, 'Trocar foto']] as const) {
        const achados = botoes(alto(desenhar(foto, [], aba)))
        assert.equal(achados.length, 1, aba)
        assert.ok(achados[0].replace(/<[^>]+>/g, '').includes(texto), `${aba}: ${achados[0]}`)
        assert.match(achados[0], /<input[^>]*type="file"[^>]*accept="image\/\*"/)
      }
    }
  })

  it('só o associado ativo tem o botão: na ficha do desligado e na do falecido, ele não aparece, com ou sem foto', () => {
    for (const situacao of ['desligado', 'falecido'] as const) {
      for (const foto of [null, `pessoas/${PESSOA}/foto-1.jpg`]) {
        for (const aba of ['', '/igreja', '/acesso']) assert.deepEqual(botoes(desenhar(foto, [], aba, situacao)), [], `${situacao}, ${foto}, ${aba}`)
      }
    }
  })

  it('o botão da ficha diz que a foto é de outra pessoa (a recusa fala com a secretaria, e não com o candidato)', () => {
    desenhar(null, [])
    const achados = telas.desenhados.filter((e) => 'temFoto' in e.props)
    assert.deepEqual(achados.map((e) => e.props.propria), [false])
  })

  it('o aviso do que falta para a credencial leva ao botão, na aba Dados e na aba Credencial', () => {
    telas.ITENS_MENU.find((i) => i.caminho === '/credenciais')!.pronto = true
    for (const aba of ['', '/credencial']) {
      assert.ok(desenhar(null, ['Sem foto', 'Sem CPF'], aba).includes(`href="/ministros/${PESSOA}#foto"`), `aba "${aba}"`)
      // com a foto, o atalho some (o resto da lista continua)
      assert.ok(!desenhar(`pessoas/${PESSOA}/foto-1.jpg`, ['Sem CPF'], aba).includes('#foto'), `aba "${aba}"`)
    }
  })
})

describe('o alto de Meu perfil', () => {
  it('o botão diz que a foto é da própria pessoa (a recusa fala com ela, e não com a secretaria)', async () => {
    const t = await montar<{ MeuPerfil: ComponentType; ContextoSessao: typeof ContextoSessao; cargaPronta: typeof cargaPronta; desenhados: typeof desenhados }>(
      'foto-em-meu-perfil',
      `export { MeuPerfil } from './src/telas/portal/MeuPerfil'
       export { ContextoSessao } from './src/estado/contexto'
       export { cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'
       export { desenhados } from './testes/unidade/apoio/jsxDeMentira'`,
      ENV,
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts', 'react/jsx-runtime': 'testes/unidade/apoio/jsxDeMentira.ts' },
    )
    const dados = { id: PESSOA, nome: DADOS_EXEMPLO.nome, email: null, telefone: null, foto_caminho: null, cpf: null, nome_pai: null, nome_mae: null }
    t.cargaPronta.atual = { situacao: 'ok', dados: { dados, ficha: null, trocas: [], igrejas: [], titulos: [], valores: [], situacao: null, faltas: null, fimMandato: null, aLigar: null } }
    const conta = { tipo: 'ok', conta: { pessoaId: PESSOA, nome: DADOS_EXEMPLO.nome, perfis: ['ministro'] } }
    const sessao = { estado: { situacao: 'logado', sessao: { email: null }, conta }, sair: async () => {}, recarregarConta: () => {} }
    renderToStaticMarkup(h(t.ContextoSessao.Provider, { value: sessao as never }, h(MemoryRouter, null, h(t.MeuPerfil))))
    const botao = t.desenhados.filter((e) => 'temFoto' in e.props)
    assert.deepEqual(botao.map((e) => [e.props.pessoaId, e.props.propria]), [[PESSOA, true]])
  })
})

describe('a troca da foto', () => {
  let trocar: typeof trocarFoto
  const CODIGO = 'a'.repeat(32)
  /** O que o Supabase de mentira responde: a credencial atual da pessoa e o que falha. */
  let credencial: { codigo: string; foto_publica: string | null } | null
  let falha: RegExp | null
  /** a resposta do armazenamento quando a política recusa */
  let recusado: boolean
  let pedidos: string[]
  let gravado: unknown

  before(async () => {
    const original = globalThis.fetch
    globalThis.fetch = async (entrada, opcoes) => {
      const pedido = new Request(entrada as string, opcoes as RequestInit)
      const url = new URL(pedido.url)
      if (url.origin !== BANCO) return original(entrada, opcoes)
      const linha = `${pedido.method} ${decodeURIComponent(url.pathname)}`.replace(/foto-\d+/, 'foto-N')
      pedidos.push(linha)
      if (recusado && linha.includes('/object/documentos/')) return Response.json({ statusCode: '403', error: 'Unauthorized', message: 'new row violates row-level security policy' }, { status: 400 })
      if (falha?.test(linha)) return Response.json({ message: 'falhou de propósito', error: 'x', statusCode: '500' }, { status: 500 })
      if (url.pathname === '/rest/v1/pessoas') gravado = await pedido.json()
      if (url.pathname === '/rest/v1/credenciais') {
        for (const fim of ['substituida_em', 'renovada_em', 'arquivado_em']) assert.equal(url.searchParams.get(fim), 'is.null', 'só a credencial atual')
        assert.equal(url.searchParams.get('pessoa_id'), `eq.${PESSOA}`)
        return Response.json(credencial ? [credencial] : [])
      }
      if (url.pathname.startsWith('/storage/v1/object/sign/') && pedido.method === 'POST') return Response.json({ signedURL: `${url.pathname.replace('/storage/v1', '')}?token=x` })
      if (pedido.method === 'GET') return new Response(new Blob(['foto fictícia'], { type: 'image/jpeg' }))
      if (url.pathname.startsWith('/storage/')) return Response.json({ Key: 'x', path: 'x', id: 'x' })
      return new Response(null, { status: 204 })
    }
    ;({ trocarFoto: trocar } = await montar<{ trocarFoto: typeof trocarFoto }>('troca-da-foto', `export { trocarFoto } from './src/dados/portal'`, ENV))
  })

  beforeEach(() => {
    credencial = { codigo: CODIGO, foto_publica: `${CODIGO}/foto-velha.jpg` }
    falha = null
    recusado = false
    pedidos = []
    gravado = null
  })

  const foto = new Blob(['foto fictícia'], { type: 'image/jpeg' })
  const ENVIO = `POST /storage/v1/object/documentos/pessoas/${PESSOA}/foto-N.jpg`
  const COPIA = `POST /storage/v1/object/credenciais/${CODIGO}/foto-N.jpg`

  it('envia para a pasta do ministro, grava no cadastro e põe a foto nova na página do QR Code', async () => {
    const r = await trocar(PESSOA, foto, 'jpg', false)
    assert.equal(r.erro, null)
    assert.deepEqual(gravado, { foto_caminho: r.dados })
    assert.match(r.dados!, new RegExp(`^pessoas/${PESSOA}/foto-\\d+\\.jpg$`))
    assert.deepEqual(pedidos.slice(0, 3), [ENVIO, 'PATCH /rest/v1/pessoas', 'GET /rest/v1/credenciais'])
    assert.deepEqual(pedidos.slice(-2), [COPIA, 'POST /rest/v1/rpc/registrar_foto_publica'])
  })

  it('quem ainda não tem credencial: a troca não cria uma', async () => {
    credencial = null
    assert.equal((await trocar(PESSOA, foto, 'jpg', false)).erro, null)
    assert.deepEqual(pedidos, [ENVIO, 'PATCH /rest/v1/pessoas', 'GET /rest/v1/credenciais'])
  })

  it('se a cópia do QR Code falhar, a troca continua valendo (a cópia vai quando a credencial abrir)', async () => {
    for (const onde of [/GET \/rest\/v1\/credenciais/, /object\/sign/, /object\/credenciais/, /registrar_foto_publica/]) {
      falha = onde
      assert.equal((await trocar(PESSOA, foto, 'jpg', false)).erro, null, String(onde))
    }
  })

  it('o armazenamento recusou: a secretaria lê o motivo dela; o próprio, o de sempre', async () => {
    recusado = true
    const daSecretaria = await trocar(PESSOA, foto, 'jpg', false)
    assert.match(daSecretaria.erro!, /só a secretaria e a presidência enviam a foto de um ministro, e só de associado ativo/)
    assert.doesNotMatch(daSecretaria.erro!, /Procure a secretaria|ainda não é associado/)
    const doProprio = await trocar(PESSOA, foto, 'jpg', true)
    assert.equal(doProprio.erro, 'O envio foi recusado: limite de arquivos atingido para quem ainda não é associado. Procure a secretaria.')
    assert.deepEqual(pedidos, [ENVIO, ENVIO], 'sem o arquivo, o cadastro não muda')
  })

  it('se o envio ou o cadastro falharem, diz o erro e não mexe na foto do QR Code', async () => {
    for (const onde of [/object\/documentos/, /PATCH/]) {
      falha = onde
      pedidos = []
      assert.notEqual((await trocar(PESSOA, foto, 'jpg', false)).erro, null, String(onde))
      assert.ok(!pedidos.some((p) => p.includes('credenciais') || p.includes('registrar_foto_publica')), String(onde))
    }
  })
})
