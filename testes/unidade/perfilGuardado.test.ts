// Administração › Perfis de acesso: a Presidência guardada (#102). Ela aparece na lista de quem preside, com o "Tirar" e sem a
// "Data" (o banco não muda a data dela); no celular, a linha abre direto o "Tirar", que não diz que a pessoa perde um acesso
// que hoje ela não tem. O teste desenha as peças de verdade. Nomes fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { createElement as h, type ComponentType, type ReactNode } from 'react'
import type { LinhaPerfil } from '../../src/utilitarios/perfisAMao.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = {
  ListaDePerfis: ComponentType<{
    linhas: LinhaPerfil[]
    termo: string
    eu: string
    hoje: string
    larga: boolean
    aoMexer: (l: LinhaPerfil) => void
    aoTirar: (l: LinhaPerfil) => void
  }>
  OQueMudaAoTirar: (p: { linha: LinhaPerfil }) => ReactNode
  montarTela: typeof montarTela
}

const linha = (guardada: boolean): LinhaPerfil => ({
  id: 'g',
  perfil: 'presidencia',
  criado_em: '2026-12-01T12:00:00Z',
  quemDeu: null,
  pessoa: { id: 'p-paulo', nome: 'Paulo Fictício', associadoAtivo: true },
  prazo: { id: 'g', pessoa_id: 'p-paulo', nome: 'Paulo Fictício', perfil: 'presidencia', valido_ate: '2027-01-10', nao_sai: false, guardada, deixou: guardada ? { cargo: 'presidente', em: '2027-01-02' } : null },
})

describe('a Presidência guardada, na lista', () => {
  let m: Modulo
  before(async () => {
    m = await montar<Modulo>(
      'perfil-guardado',
      `export { ListaDePerfis, OQueMudaAoTirar } from './src/telas/administracao/Acessos'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
  })

  const lista = (guardada: boolean, larga: boolean, eu = 'p-eu') => {
    const feito: string[] = []
    const tela = m.montarTela(
      h(m.ListaDePerfis, { linhas: [linha(guardada)], termo: '', eu, hoje: '2027-01-08', larga, aoMexer: () => feito.push('data'), aoTirar: () => feito.push('tirar') }),
    )
    const botoes = tela.achar((n) => n.tipo === 'button')
    return { tela, feito, botoes, nomes: botoes.map((b) => b.props['aria-label']) }
  }

  it('no computador: o porquê e só o "Tirar"', () => {
    const { tela, feito, botoes, nomes } = lista(true, true)
    assert.ok(tela.texto().includes('só vale se ninguém presidir'), tela.texto())
    assert.deepEqual(nomes, ['Tirar o perfil Presidência de Paulo Fictício'])
    tela.tocar(botoes[0])
    assert.deepEqual(feito, ['tirar'])
    tela.desmontar()
  })

  it('no celular: a linha abre direto o "Tirar"; a que está valendo continua abrindo a data', () => {
    for (const [guardada, abre] of [[true, 'tirar'], [false, 'data']] as const) {
      const { tela, feito, botoes } = lista(guardada, false)
      assert.equal(botoes.length, 1)
      tela.tocar(botoes[0])
      assert.deepEqual(feito, [abre])
      tela.desmontar()
    }
  })

  it('a própria não tem botão', () => {
    const { tela, nomes } = lista(true, true, 'p-paulo')
    assert.deepEqual(nomes, [])
    tela.desmontar()
  })

  it('o "Tirar" da guardada não diz que a pessoa perde o acesso na hora', () => {
    const diz = (guardada: boolean) => {
      const tela = m.montarTela(h(m.OQueMudaAoTirar, { linha: linha(guardada) }))
      const texto = tela.texto()
      tela.desmontar()
      return texto
    }
    assert.match(diz(true), /Hoje este perfil não vale\. Sem ele, .*Paulo.* não volta à Presidência se ninguém presidir\./)
    assert.doesNotMatch(diz(true), /na hora/)
    assert.match(diz(false), /perde o acesso da presidência.*na hora/)
  })
})
