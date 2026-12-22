// Administração › Perfis de acesso › "Dar um perfil" (issue #179, 17/12/2026): se as pessoas não chegam, o erro vem com o
// "Tentar de novo", sem perder o que já foi escrito; e escolher a pessoa não perde o lugar do teclado. O teste monta o
// formulário e o cliente de verdade, com um servidor e um React de mentira (apoio/reactDeMentira.ts). Dados fictícios.
// Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { Carga } from '../../src/utilitarios/carga.ts'
import { NAO_FOI_POSSIVEL } from '../../src/utilitarios/mensagemDeErro.ts'
import type { PrazosDosPerfis } from '../../src/utilitarios/perfisAMao.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = {
  FormularioDar: ComponentType<{
    eu: string | null
    larga: boolean
    prazos: Carga<PrazosDosPerfis>
    recarregarPrazos: () => void
    aoFechar: () => void
    aoDar: (mensagem: string) => void
  }>
  montarTela: typeof montarTela
}

const PRAZOS: PrazosDosPerfis = {
  hoje: '2027-01-15',
  marcar_ate: '2027-01-31',
  fim_do_mandato: '2027-05-01',
  data_maxima: '2027-05-01',
  sem_data_ate: '2027-05-01',
  sem_data_no_mandato: true,
  perfis: [],
}
const MOTIVO = 'Cuida do cadastro a partir de hoje.'
const ACHADO = (nome: string) => (n: { tipo: unknown; props: Record<string, unknown> }) => n.tipo === 'ul' && n.props['aria-label'] === nome

describe('Dar um perfil: a busca que falha e o teclado (F1 e F2)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  let falhar: boolean
  /** O que foi pedido ao banco para dar o perfil, e a mensagem que voltou para a lista. */
  let dado: Record<string, unknown> | null
  let mensagem: string | null
  const fetchDeVerdade = globalThis.fetch

  before(async () => {
    m = await montar<Modulo>(
      'dar-perfil',
      `export { FormularioDar } from './src/telas/administracao/Acessos'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      if (String(endereco).includes('/rpc/dar_perfil')) {
        dado = JSON.parse(String(init?.body)) as Record<string, unknown>
        return Response.json('perfil-novo')
      }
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
    dado = null
    mensagem = null
  })
  afterEach(() => tela.desmontar())

  const andar = async () => {
    for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  const campo = (tipo: 'input' | 'textarea') => tela.achar((n) => n.tipo === tipo && n.props.type !== 'radio' && n.props.type !== 'date')[0]
  const campoData = () => tela.achar((n) => n.tipo === 'input' && n.props.type === 'date')[0]
  /** Os botões das pessoas encontradas. */
  const achados = () => tela.achar((n) => n.tipo === 'button' && tela.achar(ACHADO('Pessoas encontradas')).some((lista) => n.lugar.startsWith(lista.lugar)))
  async function abrirEBuscar(termo: string, prazos: Carga<PrazosDosPerfis> = { situacao: 'ok', dados: PRAZOS }) {
    tela = m.montarTela(
      h(m.FormularioDar, { eu: 'p-ficticia', larga: true, prazos, recarregarPrazos: () => {}, aoFechar: () => {}, aoDar: (texto: string) => (mensagem = texto) }),
    )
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

  describe('até quando (#102)', () => {
    /** Escolhe a Antônia e a Secretaria; a data e o "Dar o perfil" ficam com o teste. */
    async function escolher(prazos?: Carga<PrazosDosPerfis>) {
      await abrirEBuscar('antônia', prazos)
      tela.tocar(achados()[0])
      await andar()
      const secretaria = tela.achar((n) => n.tipo === 'input' && n.props.type === 'radio' && n.props.value === 'secretaria')[0]
      ;(secretaria.props.onChange as () => void)()
      await andar()
    }
    async function dar() {
      const formulario = tela.achar((n) => n.tipo === 'form')[0]
      ;(formulario.props.onSubmit as (e: { preventDefault: () => void }) => void)({ preventDefault: () => {} })
      await andar()
    }

    it('sem tocar em nada, vai até o fim do mandato, e a mensagem diz a data', async () => {
      await escolher()
      assert.equal(campoData(), undefined)
      await dar()
      assert.deepEqual(dado, { p_pessoa_id: 'p0', p_perfil: 'secretaria', p_motivo: MOTIVO, p_ate: '2027-05-01' })
      assert.equal(mensagem, 'Perfil Secretaria dado a Antônia Fictícia, até 01/05/2027. A pessoa recebe o aviso no sino.')
    })

    it('"Outra data": sem a data, ou depois do fim do mandato, não vai; o erro fica no campo', async () => {
      await escolher()
      tela.tocar(tela.botao('Outra data'))
      await andar()
      await dar()
      assert.ok(tela.texto().includes('Escolha a data.'), tela.texto())
      tela.escrever(campoData(), '2027-05-02')
      await andar()
      await dar()
      assert.ok(tela.texto().includes('Escolha uma data de hoje até 01/05/2027.'), tela.texto())
      assert.equal(campoData().props['aria-invalid'], true)
      assert.equal(dado, null)
      tela.escrever(campoData(), '2027-02-28')
      await andar()
      await dar()
      assert.equal((dado as Record<string, unknown> | null)?.p_ate, '2027-02-28')
    })

    it('sem o fim do mandato registrado: só o campo da data, com a máxima', async () => {
      await escolher({ situacao: 'ok', dados: { ...PRAZOS, fim_do_mandato: null, data_maxima: '2028-01-15' } })
      assert.equal(tela.botoes('Outra data').length, 0)
      assert.ok(tela.texto().includes('no máximo, 15/01/2028'), tela.texto())
      await dar()
      assert.equal(dado, null)
      assert.ok(tela.texto().includes('Escolha a data.'), tela.texto())
    })

    it('enquanto a data do mandato não chega, o "Dar o perfil" espera', async () => {
      await escolher({ situacao: 'erro', erro: NAO_FOI_POSSIVEL })
      assert.equal(tela.botao('Dar o perfil').props.disabled, true)
      await dar()
      assert.equal(dado, null)
    })
  })
})
