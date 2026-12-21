// A credencial não fala de votar nem de ser votado (decisão de 15/12/2026, issue #163; PROJETO.md, 4.5): nem as telas,
// nem os modelos, nem a versão que já estava gravada no banco com a faixa antiga. Ficam a situação e a contribuição (em
// dia, em atraso, isento). E o título suspenso pela igreja aparece nela, sem o motivo (PROJETO.md, 4.2).
// O teste varre o código da credencial e também desenha as telas de verdade (testes/unidade/apoio/montar.ts), com a busca
// já respondida (apoio/useCarregarDeMentira.ts), para cada situação do ministro. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { before, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { MemoryRouter, Route, Routes } from 'react-router'
import type { DadosCredencial, LinhaCredencial, PacoteCredenciais, PainelModelos, Validacao } from '../../src/dados/credencial.ts'
import type { ContextoSessao } from '../../src/estado/contexto.ts'
import {
  DADOS_EXEMPLO,
  desenhoDoModelo,
  MODELO_EM_BRANCO,
  MODELO_PADRAO,
  MODELO_READEQUACAO,
  novoElemento,
  PRONTOS,
  valoresDaCredencial,
  type ModeloCredencial,
} from '../../src/utilitarios/modeloCredencial.ts'
import type { cargaPronta } from './apoio/useCarregarDeMentira.ts'
import { montar } from './apoio/montar.ts'

/** Votar, voto, votado, votação, eleito, eleição, elegível, apto e inapto. */
const FALA_DE_VOTO = /(?<![\p{L}_])(vot|elei|eleg|inelej|inelegí|apt[oa]s?(?!\p{L})|inapt)/iu
const SUSPENSO = 'título suspenso pela igreja'

const FAIXA_ANTIGA = 'Em readequação · sem direito a voto'

/** O desenho de readequação como ficou gravado antes de 15/12/2026: a faixa com a frase antiga. */
function gravadoAntes(): ModeloCredencial {
  const m = structuredClone(MODELO_READEQUACAO)
  m.frente.elementos = m.frente.elementos.map((e) => (e.tipo === 'faixa' ? { ...e, texto: FAIXA_ANTIGA } : e))
  return m
}

describe('a credencial sem frases de voto: o código e os modelos', () => {
  it('o que conta como frase de voto (e o que não conta)', () => {
    for (const frase of ['sem direito a voto', 'apto a votar', 'não é votado', 'inapto', 'Votação', 'eleito', 'inelegível']) assert.match(frase, FALA_DE_VOTO)
    for (const frase of ['Em dia', 'adaptado', 'devoto', 'Contribuição em atraso', 'aptidão']) assert.doesNotMatch(frase, FALA_DE_VOTO)
  })

  it('nenhum arquivo da credencial tem frase de voto (fora os comentários)', () => {
    const src = new URL('../../src/', import.meta.url)
    const arquivos = [
      ...readdirSync(new URL('telas/credencial/', src)).map((a) => `telas/credencial/${a}`),
      'componentes/CartaoCredencial.tsx',
      'componentes/PendenciasCredencial.tsx',
      'dados/credencial.ts',
      'utilitarios/modeloCredencial.ts',
    ]
    const achados = arquivos.flatMap((arquivo) =>
      readFileSync(new URL(arquivo, src), 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, ' ')
        .replace(/(^|[^:])\/\/.*$/gm, '$1')
        .split('\n')
        // a única linha que pode citar a frase é a que a tira do desenho gravado
        .filter((linha) => FALA_DE_VOTO.test(linha) && !linha.startsWith('const FRASE_DE_VOTO = '))
        .map((linha) => `${arquivo}: ${linha.trim()}`),
    )
    assert.deepEqual(achados, [])
  })

  it('os modelos do sistema, os prontos e a faixa nova do editor não falam de voto; a faixa diz "Em readequação"', () => {
    for (const [nome, modelo] of Object.entries({ MODELO_PADRAO, MODELO_READEQUACAO, MODELO_EM_BRANCO, PRONTOS, faixa: novoElemento('faixa', 'f') })) {
      assert.doesNotMatch(JSON.stringify(modelo), FALA_DE_VOTO, nome)
    }
    const faixa = MODELO_READEQUACAO.frente.elementos.find((e) => e.tipo === 'faixa')
    assert.equal(faixa?.tipo === 'faixa' && faixa.texto, 'Em readequação')
  })

  it('a versão gravada no banco com a faixa antiga perde a frase ao desenhar, em qualquer modelo, e só ela', () => {
    const gravado = gravadoAntes()
    const copia = structuredClone(gravado)
    // sem a frase, o desenho é o de readequação de hoje: nada mais mudou nele
    assert.deepEqual(desenhoDoModelo('readequacao', gravado), MODELO_READEQUACAO)
    assert.deepEqual(desenhoDoModelo('grupo', gravado), MODELO_READEQUACAO)
    // a versão gravada não muda (o banco também não deixa)
    assert.deepEqual(gravado, copia)
  })

  it('a frase sai também do texto livre e do meio do texto, e o resto do texto fica', () => {
    const comTexto = (texto: string, tipo: 'texto' | 'faixa') => {
      const m = structuredClone(MODELO_EM_BRANCO)
      m.frente.elementos = [tipo === 'faixa' ? { ...novoElemento('faixa', 'a'), texto } : { ...novoElemento('texto', 'a'), texto }] as typeof m.frente.elementos
      const e = desenhoDoModelo('grupo', m).frente.elementos[0]
      return 'texto' in e ? e.texto : null
    }
    for (const tipo of ['texto', 'faixa'] as const) {
      assert.equal(comTexto('EM READEQUAÇÃO · SEM DIREITO A VOTO · prazo até {prazo}', tipo), 'EM READEQUAÇÃO · prazo até {prazo}')
      assert.equal(comTexto('Em readequação - sem direito a voto', tipo), 'Em readequação')
      assert.equal(comTexto('Sem direito a voto', tipo), '')
      assert.equal(comTexto('Jesus é o Senhor · João 3.16', tipo), 'Jesus é o Senhor · João 3.16')
    }
  })
})

describe('o título suspenso pela igreja, na linha do título do cartão', () => {
  it('os dois dados do título levam a suspensão; sem ela, ficam como eram', () => {
    const suspenso = valoresDaCredencial({ ...DADOS_EXEMPLO, titulo: 'Evangelista', funcao: 'Dirigente', titulo_suspenso: true }, '')
    assert.equal(suspenso.titulo, `Evangelista · ${SUSPENSO}`)
    assert.equal(suspenso.titulo_funcao, `Evangelista · ${SUSPENSO} · Dirigente`)
    for (const titulo_suspenso of [false, undefined]) {
      const normal = valoresDaCredencial({ ...DADOS_EXEMPLO, titulo: 'Evangelista', funcao: 'Dirigente', titulo_suspenso }, '')
      assert.equal(normal.titulo, 'Evangelista')
      assert.equal(normal.titulo_funcao, 'Evangelista · Dirigente')
    }
  })
})

// ---------------------------------------------------------------------
// As telas, desenhadas com cada situação do ministro
// ---------------------------------------------------------------------

type Telas = Record<
  | 'MinhaCredencial'
  | 'ImprimirMinhaCredencial'
  | 'ListaCredenciais'
  | 'CredencialDe'
  | 'ImprimirCredenciais'
  | 'ValidarCredencial'
  | 'GaleriaModelos'
  | 'PaginaOrdem'
  | 'QuemRecebe'
  | 'EditorTelaInteira',
  ComponentType
> & { cargaPronta: typeof cargaPronta; ContextoSessao: typeof ContextoSessao }

const PESSOA = DADOS_EXEMPLO.pessoa_id

const SITUACOES: Record<string, Partial<DadosCredencial>> = {
  'em dia': {},
  'jubilado (isento)': { jubilado: true },
  'em atraso': { em_dia: false },
  'em readequação': { readequacao: true, modelo_id: 'readequacao' },
  'em readequação e em atraso': { readequacao: true, modelo_id: 'readequacao', em_dia: false },
  'com o título suspenso': { titulo_suspenso: true },
  'vencida': { valida_ate: '2020-12-31' },
}

describe('as telas da credencial, em cada situação do ministro', () => {
  let telas: Telas

  before(async () => {
    telas = await montar<Telas>(
      'credencial-sem-voto',
      `export { MinhaCredencial, ImprimirMinhaCredencial, ListaCredenciais, CredencialDe, ImprimirCredenciais } from './src/telas/credencial/Credenciais'
       export { ValidarCredencial } from './src/telas/credencial/ValidarCredencial'
       export { GaleriaModelos, PaginaOrdem, QuemRecebe } from './src/telas/credencial/Modelos'
       export { EditorTelaInteira } from './src/telas/credencial/EditorModelo'
       export { ContextoSessao } from './src/estado/contexto'
       export { cargaPronta } from './testes/unidade/apoio/useCarregarDeMentira'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia', BASE_URL: '/' },
      { 'src/estado/useCarregar.ts': 'testes/unidade/apoio/useCarregarDeMentira.ts' },
    )
    // o endereço do QR Code sai do navegador
    Object.assign(globalThis, { window: { location: { origin: 'https://exemplo.invalido' } } })
  })

  /** A tela, no endereço dela, com os dados já respondidos (o texto, sem as marcas do HTML). */
  function desenhar(tela: keyof Omit<Telas, 'cargaPronta' | 'ContextoSessao'>, dados: unknown, rota = '/', endereco = '/'): string {
    telas.cargaPronta.atual = { situacao: 'ok', dados }
    const sessao = { estado: { situacao: 'logado', sessao: {}, conta: { tipo: 'ok', conta: { pessoaId: PESSOA, nome: DADOS_EXEMPLO.nome, perfis: ['ministro'] } } }, sair: async () => {}, recarregarConta: () => {} }
    const html = renderToStaticMarkup(
      h(
        telas.ContextoSessao.Provider,
        { value: sessao as never },
        h(MemoryRouter, { initialEntries: [endereco] }, h(Routes, null, h(Route, { path: rota, element: h(telas[tela]) }))),
      ),
    )
    return html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').concat(' ', [...html.matchAll(/(?:title|aria-label|alt)="([^"]*)"/g)].map((m) => m[1]).join(' '))
  }

  const pacote = (mudancas: Partial<DadosCredencial>): PacoteCredenciais => ({
    fim_mandato: '2029-12-31',
    texto_verso: 'Credencial pessoal e intransferível.',
    modelo: null,
    // o banco devolve a versão gravada como ela está: com a frase antiga
    modelos: { readequacao: { nome: 'Ministro em readequação', tipo: 'readequacao', desenho: gravadoAntes() } },
    credenciais: [{ ...DADOS_EXEMPLO, titulo: 'Evangelista', ...mudancas }],
  })

  const publica = (d: Partial<DadosCredencial>): Validacao => ({
    situacao: d.valida_ate ? 'vencida' : 'valida',
    consultado_em: '2026-12-15T12:00:00Z',
    nome: DADOS_EXEMPLO.nome,
    titulo: 'Evangelista',
    numero_registro: 1234,
    igreja: 'IEADMEP',
    foto_publica: null,
    em_dia: d.em_dia ?? true,
    valida_ate: d.valida_ate ?? '2029-12-31',
    readequacao: d.readequacao ?? false,
    prazo_readequacao: d.readequacao ? '2027-04-02' : null,
    titulo_suspenso: d.titulo_suspenso ?? false,
  })

  const linha = (d: Partial<DadosCredencial>, mudancas: Partial<LinhaCredencial> = {}): LinhaCredencial => ({
    pessoa_id: PESSOA,
    numero_registro: 1234,
    nome: DADOS_EXEMPLO.nome,
    igreja_id: null,
    igreja: 'Igreja Fictícia',
    pendencias: [],
    em_dia: d.em_dia ?? true,
    readequacao: d.readequacao ?? false,
    prazo_readequacao: null,
    modelo_id: null,
    modelo: null,
    valida_ate: '2029-12-31',
    titulo_suspenso: d.titulo_suspenso,
    ...mudancas,
  })
  const lista = (l: LinhaCredencial) => ({ fim_mandato: '2029-12-31', dias_readequacao: 120, credenciais: [l] })

  const DO_CARTAO = [
    ['MinhaCredencial', '/', '/'],
    ['ImprimirMinhaCredencial', '/', '/'],
    ['CredencialDe', '/credenciais/:pessoaId', `/credenciais/${PESSOA}`],
    ['ImprimirCredenciais', '/credenciais/imprimir', `/credenciais/imprimir?p=${PESSOA}`],
  ] as const

  for (const [situacao, mudancas] of Object.entries(SITUACOES)) {
    it(`ministro ${situacao}: nenhuma tela fala de voto`, () => {
      for (const [tela, rota, endereco] of DO_CARTAO) {
        const texto = desenhar(tela, pacote(mudancas), rota, endereco)
        assert.ok(texto.includes('Credencial de '), `${tela} desenhou o cartão`)
        assert.doesNotMatch(texto, FALA_DE_VOTO, tela)
        assert.equal(texto.includes('Em readequação'), mudancas.readequacao === true, `${tela}: a faixa "Em readequação"`)
      }
      const conferencia = desenhar('ValidarCredencial', publica(mudancas), '/validar/:codigo', `/validar/${DADOS_EXEMPLO.codigo}`)
      assert.ok(conferencia.includes(DADOS_EXEMPLO.nome))
      assert.doesNotMatch(conferencia, FALA_DE_VOTO, 'a consulta pública')
      const naLista = desenhar('ListaCredenciais', lista(linha(mudancas)))
      assert.ok(naLista.includes(DADOS_EXEMPLO.nome))
      assert.doesNotMatch(naLista, FALA_DE_VOTO, 'a lista')
    })
  }

  it('os modelos (a galeria, a ordem, quem recebe e o editor), com a versão gravada com a frase antiga', () => {
    const readequacao = {
      id: 'readequacao', nome: 'Ministro em readequação', descricao: null, tipo: 'readequacao', prioridade: 100000, em_uso: true,
      regra: { modo: 'todas', condicoes: [] }, versao_id: 'v1', desenho: gravadoAntes(), salvo_em: null, igreja_id: null, igreja_nome: null,
      valor: null, pedido_por: null, pedido_por_nome: null, pago_em: null, lancamento_id: null, pessoas: 3,
    } as const
    const modelos: PainelModelos = { fim_mandato: '2029-12-31', dias_readequacao: 120, associados: 41, modelos: [{ ...readequacao, regra: { modo: 'todas', condicoes: [] } }] }
    // o editor busca também a lista de pessoas do "Ver com": a mesma resposta serve às duas buscas (uma lista vazia, com o painel)
    const painel = Object.assign([], modelos)
    for (const [tela, rota, endereco] of [
      ['GaleriaModelos', '/', '/'],
      ['PaginaOrdem', '/', '/'],
      ['QuemRecebe', '/credenciais/modelos/:id/quem-recebe', '/credenciais/modelos/readequacao/quem-recebe'],
      ['EditorTelaInteira', '/credenciais/modelos/:id/editar', '/credenciais/modelos/readequacao/editar'],
    ] as const) {
      const texto = desenhar(tela, painel, rota, endereco)
      assert.ok(texto.includes('Em readequação'), `${tela} desenhou o modelo`)
      assert.doesNotMatch(texto, FALA_DE_VOTO, tela)
    }
  })

  it('a contribuição continua, sem dizer o que isso dá de direito', () => {
    const agora = (mudancas: Partial<DadosCredencial>) => desenhar('CredencialDe', pacote(mudancas), '/credenciais/:pessoaId', `/credenciais/${PESSOA}`)
    assert.match(agora({}), /Credencial ativa Em dia Válida até /)
    assert.match(agora({ jubilado: true }), /Credencial ativa Isento \(jubilado\) Válida até /)
    assert.match(agora({ em_dia: false }), /Credencial ativa Contribuição em atraso Válida até /)
    assert.match(agora({ readequacao: true, modelo_id: 'readequacao' }), /Credencial ativa Ministro em readequação \(prazo até 02\/04\/2027\) /)
    const conferencia = (mudancas: Partial<DadosCredencial>) => desenhar('ValidarCredencial', publica(mudancas), '/validar/:codigo', `/validar/${DADOS_EXEMPLO.codigo}`)
    assert.match(conferencia({}), /Situação Ativo · em dia Validade/)
    assert.match(conferencia({ em_dia: false }), /Situação Ativo · contribuição em atraso Validade/)
    assert.match(conferencia({ readequacao: true }), /Em readequação · prazo até 02\/04\/2027 .*Situação Ministro em readequação Prazo/)
    assert.match(conferencia({ readequacao: true, em_dia: false }), /Situação Ministro em readequação · contribuição em atraso Prazo/)
  })

  it('o título suspenso aparece na Minha credencial, na ficha, na impressão, na lista e na consulta pública; sem ele, nada muda', () => {
    for (const suspenso of [true, false]) {
      for (const [tela, rota, endereco] of DO_CARTAO) {
        const texto = desenhar(tela, pacote({ titulo_suspenso: suspenso }), rota, endereco)
        assert.equal(texto.includes(`Evangelista · ${SUSPENSO}`), suspenso, `${tela}: a linha do título do cartão`)
        if (tela === 'MinhaCredencial' || tela === 'CredencialDe') assert.equal(texto.includes('Título suspenso pela igreja'), suspenso, `${tela}: ao lado da situação`)
      }
      const conferencia = desenhar('ValidarCredencial', publica({ titulo_suspenso: suspenso }), '/validar/:codigo', `/validar/${DADOS_EXEMPLO.codigo}`)
      // no cartão e nos dados ao lado
      assert.equal(conferencia.split(`Evangelista · ${SUSPENSO}`).length - 1, suspenso ? 2 : 0, 'a consulta pública')
      for (const mudancas of [{}, { em_dia: false }, { readequacao: true }, { pendencias: ['Sem foto'] }]) {
        const naLista = desenhar('ListaCredenciais', lista(linha({}, { ...mudancas, titulo_suspenso: suspenso })))
        assert.equal(naLista.includes('Título suspenso'), suspenso, `a lista, com ${JSON.stringify(mudancas)}`)
      }
    }
  })

  it('a lista de antes da migração (sem o campo) continua abrindo', () => {
    assert.ok(!desenhar('ListaCredenciais', lista(linha({}))).includes('suspenso'))
  })
})
