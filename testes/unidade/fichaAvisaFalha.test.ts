// A ficha do ministro quando a situação da contribuição não carrega (issue #231): a tela avisa, como Meu perfil, com o "Tentar
// de novo", e não diz "Sem cobrança" de quem pode estar devendo. O teste monta a tela e o cliente de verdade, com um servidor
// e um React de mentira. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import type { endereco } from './apoio/abaDeMentira.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = { DetalheMinistro: ComponentType; ContextoSessao: { valor: ValorSessao | null }; endereco: typeof endereco; montarTela: typeof montarTela }

const SITUACAO = '/rest/v1/rpc/situacao_contribuicao_de'
const NAO_CARREGOU = 'Não carregou: a situação da contribuição.'
const associado = {
  id: 'a-1', pessoa_id: 'p-ficticia', numero_registro: 7, situacao: 'ativo', forma_admissao: 'cadastro_inicial', admitido_em: '2021-06-01', assembleia_data: null, assembleia_ata: null,
  observacoes: null, nome: 'Irmão Fictício', email: null, telefone: null, tem_login: false, titulo_id: null, titulo: null, igreja_id: null, igreja: null, funcao: null,
  jubilado: false, pastor_presidente: false, categoria_contribuicao: 'nao_presidente',
}
const deve = { pessoa_id: 'p-ficticia', em_dia: false, jubilado: false, cobrancas_vencidas: 2, valor_vencido: 40 }

describe('a ficha do ministro quando a situação não carrega (#231)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  const fetchDeVerdade = globalThis.fetch
  let situacao: object[]
  let falha: boolean
  let cadastro: object

  before(async () => {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: { setTimeout, clearTimeout, location: { origin: 'https://exemplo.invalido', hash: '' } } })
    globalThis.fetch = (async (endereco: RequestInfo | URL) => {
      const { pathname: caminho } = new URL(String(endereco))
      const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'content-type': 'application/json' } })
      if (caminho === SITUACAO) return falha ? json({ code: 'XX000', message: 'falha de mentira' }, 500) : json(situacao)
      return json(caminho === '/rest/v1/vw_associados' ? [cadastro] : caminho.includes('/rpc/') ? null : [])
    }) as typeof fetch
    m = await montar<Modulo>(
      'ficha-avisa-falha',
      `export { DetalheMinistro } from './src/telas/ministros/DetalheMinistro'
       export { ContextoSessao } from './src/estado/contexto'
       export { endereco } from './testes/unidade/apoio/abaDeMentira'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/abaDeMentira.ts' },
    )
    m.ContextoSessao.valor = {
      estado: { situacao: 'logado', sessao: { usuarioId: 'u-ficticio', email: 'secretaria@exemplo.invalido' } as never, conta: { tipo: 'ok', conta: { pessoaId: 'p-secretaria', nome: 'Secretária Fictícia', perfis: ['secretaria'] } } },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => {},
    }
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
    Reflect.deleteProperty(globalThis, 'window')
  })
  beforeEach(() => {
    falha = false
    situacao = [deve]
    cadastro = associado
  })
  afterEach(() => tela.desmontar())

  const andar = async () => {
    for (let i = 0; i < 60; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  async function abrir(aba?: string) {
    m.endereco.aba = aba
    tela = m.montarTela(h(m.DetalheMinistro))
    await andar()
    assert.ok(tela.texto().includes('Irmão Fictício'), tela.texto())
  }

  it('o alto da ficha e a aba Contribuição avisam, com o "Tentar de novo", e ninguém diz "Sem cobrança"', async () => {
    falha = true
    for (const aba of [undefined, 'contribuicao']) {
      await abrir(aba)
      assert.ok(tela.texto().includes(NAO_CARREGOU), tela.texto())
      assert.equal(tela.botoes('Tentar de novo').length, 1)
      for (const errado of ['Sem cobrança', 'Em dia', 'Em atraso']) assert.ok(!tela.texto().includes(errado), errado)
      if (aba) assert.ok(tela.texto().includes('Situação—'), tela.texto())
      else tela.desmontar()
    }
  })

  it('o "Tentar de novo" traz a situação, e o aviso some', async () => {
    falha = true
    await abrir('contribuicao')
    falha = false
    tela.tocar(tela.botao('Tentar de novo'))
    await andar()
    assert.ok(tela.texto().includes('Em atraso: 2 vencida(s), R$ 40,00'), tela.texto())
    assert.ok(!tela.texto().includes('Não carregou'), tela.texto())
  })

  it('quem não está na lista das contribuições continua com "Sem cobrança", sem aviso', async () => {
    situacao = []
    cadastro = { ...associado, situacao: 'desligado' }
    await abrir('contribuicao')
    assert.ok(tela.texto().includes('Sem cobrança') && !tela.texto().includes('Não carregou'), tela.texto())
  })

  it('o jubilado continua "Isento (jubilado)" na aba, mesmo sem a situação', async () => {
    falha = true
    cadastro = { ...associado, jubilado: true, categoria_contribuicao: 'jubilado' }
    await abrir('contribuicao')
    assert.ok(tela.texto().includes('Isento (jubilado)') && tela.texto().includes(NAO_CARREGOU), tela.texto())
  })
})
