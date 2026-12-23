// Administração › Perfis de acesso (tela 32.3, issue #102): as janelas "Mudar a data" e a de quem deixou o cargo, com um servidor
// e um React de mentira (apoio/reactDeMentira.ts). Nomes fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { LinhaPerfil, PrazoDoPerfil, PrazosDosPerfis } from '../../src/utilitarios/perfisAMao.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type DaJanela = {
  linha: LinhaPerfil
  prazo: PrazoDoPerfil
  prazos: PrazosDosPerfis
  larga: boolean
  aoFechar: () => void
  aoGuardar: (mensagem: string) => void
  aoTirar: () => void
}
type Modulo = { JanelaMudarData: ComponentType<DaJanela>; JanelaDeixouOCargo: ComponentType<DaJanela>; montarTela: typeof montarTela }

const PRAZOS: PrazosDosPerfis = {
  hoje: '2027-01-15',
  marcar_ate: '2027-01-31',
  fim_do_mandato: '2027-05-01',
  data_maxima: '2027-05-01',
  sem_data_ate: '2027-05-01',
  sem_data_no_mandato: true,
  perfis: [],
}
const LUCAS: PrazoDoPerfil = { id: 'perfil-l', pessoa_id: 'l', nome: 'Lucas Fictício', perfil: 'secretaria', valido_ate: '2027-01-22', nao_sai: false, guardada: false, deixou: null }
const CARLOS: PrazoDoPerfil = {
  id: 'perfil-c',
  pessoa_id: 'c',
  nome: 'Carlos Fictício',
  perfil: 'tesouraria',
  valido_ate: '2027-01-17',
  nao_sai: false,
  guardada: false,
  deixou: { cargo: '1º tesoureiro', em: '2027-01-10' },
}

describe('a data do perfil (#102)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  let pedidos: { funcao: string; corpo: unknown }[]
  let mensagem: string | null
  const fetchDeVerdade = globalThis.fetch

  before(async () => {
    m = await montar<Modulo>(
      'data-do-perfil',
      `export { JanelaMudarData, JanelaDeixouOCargo } from './src/telas/administracao/DataDoPerfil'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      pedidos.push({ funcao: new URL(String(endereco)).pathname.split('/').pop()!, corpo: JSON.parse(String(init?.body)) })
      return new Response(null, { status: 204 })
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })
  beforeEach(() => {
    pedidos = []
    mensagem = null
  })
  afterEach(() => tela.desmontar())

  const andar = async () => {
    for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  const campo = (tipo: string) => tela.achar((n) => (n.tipo === 'textarea' ? 'motivo' : n.props.type) === tipo)
  function abrir(qual: 'JanelaMudarData' | 'JanelaDeixouOCargo', prazo: PrazoDoPerfil, larga = true) {
    const linha: LinhaPerfil = { id: prazo.id, perfil: prazo.perfil, criado_em: '2026-12-01T12:00:00Z', quemDeu: null, pessoa: { id: prazo.pessoa_id, nome: prazo.nome, associadoAtivo: true }, prazo }
    tela = m.montarTela(h(m[qual], { linha, prazo, prazos: PRAZOS, larga, aoFechar: () => {}, aoGuardar: (texto) => (mensagem = texto), aoTirar: () => (mensagem = 'tirar') }))
  }
  async function guardar(motivo: string) {
    tela.escrever(campo('motivo')[0], motivo)
    await andar()
    ;(tela.achar((n) => n.tipo === 'form')[0].props.onSubmit as (e: object) => void)({ preventDefault() {} })
    await andar()
  }

  it('mudar a data: diz a de hoje, abre em "Outra data" com ela, e pede o motivo', async () => {
    abrir('JanelaMudarData', LUCAS)
    assert.ok(tela.texto().includes('Até quando vai o perfil Secretaria de Lucas Fictício?Hoje: até 22/01/2027.'), tela.texto())
    assert.equal(tela.botao('Outra data').props['aria-pressed'], true)
    assert.equal(campo('date')[0].props.value, '2027-01-22')
    tela.escrever(campo('date')[0], '2027-02-28')
    await guardar(' ')
    assert.ok(tela.texto().includes('Escreva o motivo'), tela.texto())
    assert.deepEqual(pedidos, [])
    await guardar('Continua ajudando')
    assert.deepEqual(pedidos, [{ funcao: 'mudar_data_do_perfil', corpo: { p_perfil_id: 'perfil-l', p_ate: '2027-02-28', p_motivo: 'Continua ajudando' } }])
    assert.equal(mensagem, 'Agora o perfil Secretaria de Lucas Fictício vai até 28/02/2027.')
  })

  it('quem está sem data abre em "Fim do mandato": é só o motivo', async () => {
    abrir('JanelaMudarData', { ...LUCAS, valido_ate: null })
    assert.ok(tela.texto().includes('Hoje: sem data.'), tela.texto())
    assert.equal(tela.botao('Fim do mandato: 01/05/2027').props['aria-pressed'], true)
    await guardar('Fica até a eleição')
    assert.equal((pedidos[0].corpo as { p_ate: string }).p_ate, '2027-05-01')
  })

  it('no celular, a mesma janela também leva ao "Tirar o perfil"', () => {
    abrir('JanelaMudarData', LUCAS, false)
    tela.tocar(tela.botao('Tirar o perfil'))
    assert.equal(mensagem, 'tirar')
  })

  it('quem deixou o cargo: "Tirar agora" já vem marcado', async () => {
    abrir('JanelaDeixouOCargo', CARLOS)
    const texto = tela.texto()
    assert.ok(texto.includes('Carlos Fictício deixou o cargo de 1º tesoureiro'), texto)
    assert.ok(texto.includes('O cargo terminou em 10/01/2027. O perfil Tesouraria foi dado à mão e não sai com o cargo: vai até 17/01/2027 e sai sozinho.'), texto)
    assert.ok(texto.includes('Perde o acesso da tesouraria na hora; continua como ministro.'), texto)
    await guardar('O novo tesoureiro já assumiu.')
    assert.deepEqual(pedidos, [{ funcao: 'tirar_perfil', corpo: { p_perfil_id: 'perfil-c', p_motivo: 'O novo tesoureiro já assumiu.' } }])
    assert.equal(mensagem, 'Perfil Tesouraria tirado de Carlos Fictício.')
  })

  it('quem deixou o cargo e ainda ajuda: pede a data, e só ela muda', async () => {
    abrir('JanelaDeixouOCargo', CARLOS)
    ;(campo('radio')[1].props.onChange as () => void)()
    await andar()
    await guardar('Passa o serviço até fevereiro')
    assert.ok(tela.texto().includes('Escolha a data.'), tela.texto())
    assert.deepEqual(pedidos, [])
    tela.escrever(campo('date')[0], '2027-02-10')
    await guardar('Passa o serviço até fevereiro')
    assert.equal(pedidos[0].funcao, 'mudar_data_do_perfil')
    assert.equal(mensagem, 'Agora o perfil Tesouraria de Carlos Fictício vai até 10/02/2027.')
  })
})
