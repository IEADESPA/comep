// O mural na tela (#236): a presidência também tira o aviso do ar, com a mesma confirmação da secretaria, e nada mais:
// não publica, não altera. Os outros perfis só leem. O que a presidência tirou, a secretaria lê e copia, sem devolver. A tela é a de verdade, com um servidor e um React de mentira
// (apoio/reactDeMentira.ts). Quem pode, no banco: testes/banco/mural_quem_tira.test.ts. Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { Perfil } from '../../src/dados/perfis.ts'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = { MuralDeAvisos: ComponentType; ContextoSessao: { valor: ValorSessao | null }; montarTela: typeof montarTela }

const TIRAR = 'Tirar do mural'
const CONFIRMAR = 'Confirmar — tirar do mural'
const AVISO = { id: 'aviso-ficticio', titulo: 'Reunião de oração', texto: 'Quinta, às 19h, na sede.', no_site: true, fixado: false, valido_ate: null, criado_em: '2026-12-20T12:00:00Z' }

describe('Mural: quem tira um aviso do ar, na tela (#236)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  let gravou: [string, unknown][]
  let noMural: (typeof AVISO)[]
  let recusa: boolean
  let tirados: { id: string; titulo: string; texto: string; tirado_em: string }[]
  let pediuTirados: number
  let semTirados: boolean
  let copiado: string[]
  let copiaFalha: boolean
  const fetchDeVerdade = globalThis.fetch

  before(async () => {
    m = await montar<Modulo>(
      'mural-quem-tira',
      `export { MuralDeAvisos } from './src/telas/avisos/Avisos'
       export { ContextoSessao } from './src/estado/contexto'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/semEndereco.ts' },
    )
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      const caminho = new URL(String(endereco)).pathname.replace('/rest/v1/', '')
      const json = (corpo: unknown, status = 200) => new Response(JSON.stringify(corpo), { status, headers: { 'content-type': 'application/json' } })
      if (caminho === 'avisos') return json(noMural)
      if (caminho === 'rpc/avisos_tirados') {
        pediuTirados += 1
        return semTirados ? json({ code: 'XX000', message: 'falha de mentira' }, 500) : json(tirados)
      }
      gravou.push([caminho, JSON.parse(String(init?.body))])
      if (recusa) return json({ code: 'P0001', message: 'Aviso não encontrado.' }, 400)
      noMural = []
      return json(null)
    }) as typeof fetch
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: async (texto: string) => {
          if (copiaFalha) throw new Error('sem permissão')
          copiado.push(texto)
        },
      },
    })
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
    Reflect.deleteProperty(navigator, 'clipboard')
  })
  beforeEach(() => {
    gravou = []
    noMural = [AVISO]
    recusa = false
    tirados = []
    pediuTirados = 0
    semTirados = false
    copiado = []
    copiaFalha = false
  })
  afterEach(() => tela.desmontar())

  const andar = async () => {
    for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  async function abrir(...perfis: Perfil[]) {
    m.ContextoSessao.valor = {
      estado: { situacao: 'logado', sessao: { usuarioId: 'u-ficticio', email: 'pessoa@exemplo.invalido' } as never, conta: { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Pessoa Fictícia', perfis } } },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => {},
    }
    tela = m.montarTela(h(m.MuralDeAvisos))
    await andar()
    assert.match(tela.texto(), /Reunião de oração/)
  }
  const publica = () => tela.achar((n) => n.tipo === 'form').length === 1

  for (const perfil of ['secretaria', 'presidencia'] as const) {
    it(`${perfil}: tira só depois de confirmar, e "Não" desiste`, async () => {
      await abrir(perfil)
      tela.clicar(tela.botao(TIRAR))
      await andar()
      assert.deepEqual(gravou, [], 'o primeiro toque só pergunta')
      assert.equal(tela.foco, 'Não')
      tela.clicar(tela.botao('Não'))
      await andar()
      assert.deepEqual(gravou, [])
      tela.clicar(tela.botao(TIRAR))
      await andar()
      tela.clicar(tela.botao(CONFIRMAR))
      await andar()
      assert.deepEqual(gravou, [['rpc/arquivar_aviso', { p_id: AVISO.id }]])
      assert.match(tela.texto(), /Aviso tirado do mural \(fica guardado\)\./)
      assert.match(tela.texto(), /Nenhum aviso no mural\./)
    })
  }

  it('a presidência não publica nem altera; a secretaria, sim', async () => {
    await abrir('presidencia')
    assert.equal(publica(), false)
    assert.equal(tela.botoes('Alterar').length, 0)
    tela.desmontar()
    await abrir('secretaria')
    assert.equal(publica(), true)
    assert.equal(tela.botoes('Alterar').length, 1)
  })

  it('quem tem os dois perfis vê um botão de cada', async () => {
    await abrir('presidencia', 'secretaria')
    assert.equal(publica(), true)
    assert.equal(tela.botoes('Alterar').length, 1)
    assert.equal(tela.botoes(TIRAR).length, 1)
  })

  it('os outros perfis só leem', async () => {
    for (const perfil of ['ministro', 'presidente_igreja', 'secretario_igreja', 'tesouraria_igreja', 'tesouraria', 'conselho_fiscal', 'admin_tecnico'] as const) {
      await abrir(perfil)
      assert.equal(publica(), false, perfil)
      assert.equal(tela.botoes('Alterar').length + tela.botoes(TIRAR).length, 0, perfil)
      tela.desmontar()
    }
  })

  it('a secretaria lê e copia o que a presidência tirou, sem botão de devolver', async () => {
    tirados = [{ id: 'tirado-ficticio', titulo: 'Reunião de janeiro', texto: 'Sábado, às 9h, na sede.', tirado_em: '2026-12-31T01:30:00Z' }]
    await abrir('secretaria')
    const [caixa] = tela.achar((n) => n.tipo === 'details' && n.props['aria-label'] === 'Tirados pela presidência')
    assert.ok(caixa, 'a caixa aparece')
    assert.match(tela.texto(), /Tirados pela presidência \(1\)/)
    assert.match(tela.texto(), /Reunião de janeiro/)
    assert.match(tela.texto(), /Sábado, às 9h, na sede\./)
    // 1h30 do dia 31 em Londres ainda é dia 30 em Parauapebas
    assert.match(tela.texto(), /Tirado em 30\/12\/2026/)
    // os botões do que saiu: só copiar (os outros são os do aviso que está no mural)
    assert.equal(tela.botoes('Alterar').length, 1)
    assert.equal(tela.botoes(TIRAR).length, 1)
    tela.clicar(tela.botao('Copiar o texto'))
    await andar()
    assert.deepEqual(copiado, ['Sábado, às 9h, na sede.'])
    assert.equal(tela.botoes('Texto copiado').length, 1)
    assert.deepEqual(gravou, [], 'ler e copiar não grava nada')
  })

  it('o navegador não deixa copiar: a tela diz o que fazer', async () => {
    tirados = [{ id: 'tirado-ficticio', titulo: 'Reunião de janeiro', texto: 'Sábado, às 9h, na sede.', tirado_em: '2026-12-31T01:30:00Z' }]
    copiaFalha = true
    await abrir('secretaria')
    tela.clicar(tela.botao('Copiar o texto'))
    await andar()
    assert.match(tela.texto(), /Não deu para copiar\. Selecione o texto e copie\./)
  })

  it('nada foi tirado: a caixa não aparece; não deu para ler: a tela diz, e o mural continua', async () => {
    await abrir('secretaria')
    assert.equal(pediuTirados, 1)
    assert.doesNotMatch(tela.texto(), /Tirados pela presidência/)
    tela.desmontar()
    semTirados = true
    await abrir('secretaria')
    assert.match(tela.texto(), /Tirados pela presidência/)
    assert.equal(tela.botoes('Tentar de novo').length, 1)
  })

  it('só a secretaria pede o que saiu do mural', async () => {
    tirados = [{ id: 'tirado-ficticio', titulo: 'Reunião de janeiro', texto: 'Sábado, às 9h, na sede.', tirado_em: '2026-12-31T01:30:00Z' }]
    for (const perfil of ['presidencia', 'ministro', 'presidente_igreja', 'secretario_igreja', 'tesouraria_igreja', 'tesouraria', 'conselho_fiscal', 'admin_tecnico'] as const) {
      await abrir(perfil)
      assert.doesNotMatch(tela.texto(), /Tirados pela presidência/, perfil)
      tela.desmontar()
    }
    assert.equal(pediuTirados, 0)
  })

  it('outra pessoa já tirou: a presidência lê o motivo, e a lista não muda', async () => {
    recusa = true
    await abrir('presidencia')
    tela.clicar(tela.botao(TIRAR))
    await andar()
    tela.clicar(tela.botao(CONFIRMAR))
    await andar()
    assert.match(tela.texto(), /Aviso não encontrado\./)
    assert.match(tela.texto(), /Reunião de oração/)
  })
})
