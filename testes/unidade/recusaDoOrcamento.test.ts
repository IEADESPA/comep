// A recusa ao salvar o orçamento (issue #263): no celular, a mensagem aparecia só no alto da página, fora da tela de quem tocou no
// botão, no fim dos cartões. Agora ela fica logo acima do botão, como em Conferir a diretoria, uma vez só (um alerta), e o alto não
// guarda a mensagem de antes. O que dá certo continua no alto. O teste monta a tela de verdade no React de mentira
// (apoio/reactDeMentira.ts), com o alto da página como no Financeiro. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

const RECUSA = 'O banco recusou (de mentira).'

describe('#263: a recusa ao salvar o orçamento aparece junto do botão', () => {
  let m: { Pagina: ComponentType; montarTela: typeof montarTela }
  let tela: ReturnType<typeof montarTela>
  let recusar: boolean
  const fetchDeVerdade = globalThis.fetch

  before(async () => {
    m = await montar(
      'recusa-do-orcamento',
      // o alto da página e o `concluir` são os do TelaDoFinanceiro (Financeiro.tsx)
      `import { useState } from 'react'
       import { Mensagem } from './src/componentes/Basicos'
       import { OrcamentoPorCategoria } from './src/telas/financeiro/Orcamento'
       export { montarTela } from 'react'
       export function Pagina() {
         const [retorno, setRetorno] = useState({})
         const concluir = (r, sucesso) => {
           setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso })
           return r.erro === null
         }
         return (
           <div>
             <div aria-label="alto"><Mensagem sucesso={retorno.sucesso} erro={retorno.erro} /></div>
             <OrcamentoPorCategoria perfis={['presidencia']} concluir={concluir} />
           </div>
         )
       }`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/semEndereco.ts' },
    )
    globalThis.fetch = (async (endereco: RequestInfo | URL) => {
      const caminho = new URL(String(endereco)).pathname.replace('/rest/v1/', '')
      if (/^rpc\/(salvar|mandar)_orcamento$/.test(caminho)) return recusar ? Response.json({ code: 'P0001', message: RECUSA }, { status: 400 }) : Response.json(null)
      if (caminho === 'orcamentos')
        return Response.json({ id: 'o1', exercicio: 2026, plano_trabalho: null, aprovado_em_assembleia: null, ata: null, enviado_em: null, enviado_por: null, encontro: null, itens: [], atividades: [] })
      if (caminho === 'categorias_financeiras') return Response.json([{ id: 'c1', nome: 'Energia', tipo: 'saida', ordem: 1, sistema: null }])
      if (caminho === 'rpc/resumo_exercicio') return Response.json({ entradas: [], saidas: [], total_entradas: 0, total_saidas: 0 })
      return Response.json([])
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
  })

  const esperar = async () => {
    for (let i = 0; i < 40; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  beforeEach(async () => {
    recusar = true
    tela = m.montarTela(h(m.Pagina))
    await esperar()
  })
  afterEach(() => tela.desmontar())
  const tocar = async (botao: string) => {
    tela.clicar(tela.botao(botao), { toque: true })
    await esperar()
  }
  type No = ReturnType<typeof tela.achar>[number]
  const dizer = (n: No | string): string => (typeof n === 'string' ? n : n.filhos.map(dizer).join(''))
  const alertas = () => tela.achar((n) => n.props.role === 'alert').map(dizer)
  const alto = () => tela.achar((n) => n.props['aria-label'] === 'alto').map(dizer)[0]
  /** O que vem logo antes do bloco do botão "Salvar o orçamento", na mesma altura da página. */
  const acimaDoBotao = () => {
    const pai = tela.achar((n) => n.filhos.some((f) => typeof f !== 'string' && f.props.className === 'acoes'))[0]
    const antes = pai.filhos[pai.filhos.findIndex((f) => typeof f !== 'string' && f.props.className === 'acoes') - 1]
    return typeof antes !== 'string' && antes.props.role === 'alert' ? dizer(antes) : null
  }

  it('recusado pelo banco: a mensagem fica logo acima do botão, uma vez só, e não no alto', async () => {
    await tocar('Salvar o orçamento')
    assert.deepEqual([acimaDoBotao(), alertas(), alto()], [RECUSA, [RECUSA], ''])
  })

  it('a cada recusa, e só nela, o botão vem para a parte visível, com a mensagem logo acima: ela empurra o botão', async () => {
    recusar = false
    await tocar('Salvar o orçamento')
    assert.deepEqual(tela.trazidos, [])
    recusar = true
    await tocar('Salvar o orçamento')
    assert.deepEqual(tela.trazidos, ['Salvar o orçamento'])
    await tocar('Salvar o orçamento')
    assert.deepEqual(tela.trazidos, ['Salvar o orçamento', 'Salvar o orçamento'])
  })

  it('salvo e depois recusado: o alto não continua dizendo que salvou, também com um valor inválido', async () => {
    for (const valor of ['10,00', 'dez reais']) {
      recusar = false
      tela.escrever(tela.achar((n) => n.tipo === 'input')[0], '10,00')
      await esperar()
      await tocar('Salvar o orçamento')
      assert.match(alto(), /^Orçamento .+ salvo\.$/)
      recusar = true
      tela.escrever(tela.achar((n) => n.tipo === 'input')[0], valor)
      await esperar()
      await tocar('Salvar o orçamento')
      assert.deepEqual([alto(), alertas().length], ['', 1], valor)
      assert.match(acimaDoBotao() ?? '', valor === '10,00' ? /O banco recusou/ : /^Valor inválido em "Energia"/)
    }
  })

  it('recusado e depois salvo: a mensagem do botão some, e o que deu certo aparece no alto, como antes', async () => {
    await tocar('Salvar o orçamento')
    recusar = false
    await tocar('Salvar o orçamento')
    assert.deepEqual([alertas(), acimaDoBotao()], [[], null])
    assert.match(alto(), /^Orçamento .+ salvo\.$/)
  })

  it('a recusa de "Confirmar e mandar", no alto, tira a do botão de salvar: um alerta só', async () => {
    await tocar('Salvar o orçamento')
    await tocar('Mandar para a assembleia')
    await tocar('Confirmar e mandar')
    assert.deepEqual([alertas(), alto(), acimaDoBotao()], [[RECUSA], RECUSA, null])
  })
})
