// O foco do teclado depois de um envio pelo botão (issue #258; menor 2 do portão da #252, 28/12/2026): enquanto envia, o botão
// fica desligado, e o navegador tira o foco dele. Nas telas que pedem (useUmaVezComFoco), o foco volta ao botão se o banco
// recusou e a pessoa está no teclado; nunca depois do que deu certo, que outro Enter gravaria de novo (portão de 29/12/2026).
// As outras telas (useUmaVez) não mexem no foco. O teste monta um formulário com os ganchos de verdade no React de mentira
// (apoio/reactDeMentira.ts). Rodar: npm test

import assert from 'node:assert/strict'
import { afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Props = { enviar: () => Promise<boolean> }
type Modulo = Record<'ComFoco' | 'SemFoco', ComponentType<Props>> & {
  OrcamentoPorCategoria: ComponentType<{ perfis: string[]; concluir: (r: { erro: string | null }) => boolean }>
  montarTela: typeof montarTela
}

describe('o foco volta ao botão só depois de um envio recusado (#258)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  let envios: number
  let responder: (certo: boolean) => void

  before(async () => {
    m = await montar<Modulo>(
      'foco-depois-da-recusa',
      // o formulário continua na tela depois de gravar, e o botão troca de papel no mesmo lugar (como o da presença)
      `import { useState } from 'react'
       import { useUmaVez, useUmaVezComFoco } from './src/estado/useUmaVez'
       export { montarTela } from 'react'
       const formulario = (useEnviar) => function Formulario({ enviar }) {
         const [marcado, setMarcado] = useState(false)
         const [enviando, umaVez] = useEnviar()
         return (
           <form onSubmit={() => void umaVez(async () => {
             const certo = await enviar()
             if (certo) setMarcado(!marcado)
             return certo
           })}>
             <label>Motivo <input /></label>
             <button type="submit" disabled={enviando}>{marcado ? 'Desfazer' : 'Marcar'}</button>
             <button type="button">Cancelar</button>
           </form>
         )
       }
       export const ComFoco = formulario(useUmaVezComFoco)
       export const SemFoco = formulario(useUmaVez)
       export { OrcamentoPorCategoria } from './src/telas/financeiro/Orcamento'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/semEndereco.ts' },
    )
  })
  const abrir = (qual: ComponentType<Props>) => {
    tela = m.montarTela(
      h(qual, {
        enviar: () => {
          envios++
          return new Promise<boolean>((pronto) => (responder = pronto))
        },
      }),
    )
  }
  beforeEach(() => {
    envios = 0
  })
  afterEach(() => tela.desmontar())
  const andar = () => new Promise<void>((pronto) => setImmediate(pronto))
  const banco = async (resposta: 'aceita' | 'recusa') => {
    responder(resposta === 'aceita')
    await andar()
  }
  async function enviarPeloTeclado(botao = 'Marcar') {
    tela.tocar(tela.botao(botao))
    await andar()
    assert.equal(tela.foco, null, 'no meio do envio, o botão está desligado')
  }

  describe('a tela que pede o foco de volta', () => {
    beforeEach(() => abrir(m.ComFoco))

    it('recusado, o foco volta ao botão; a tecla Enter segurada não envia de novo, e apertada de novo envia', async () => {
      await enviarPeloTeclado()
      await banco('recusa')
      assert.equal(tela.foco, 'Marcar')
      tela.enter(tela.botao('Marcar'), { segurada: true })
      assert.equal(envios, 1)
      tela.enter(tela.botao('Marcar'))
      assert.equal(envios, 2)
    })

    it('deu certo, o foco não volta, mesmo com o botão na tela e depois de uma recusa', async () => {
      await enviarPeloTeclado()
      await banco('aceita')
      assert.equal(tela.botoes('Desfazer').length, 1)
      assert.equal(tela.foco, null, 'outro Enter não tem em quem cair')
      await enviarPeloTeclado('Desfazer')
      await banco('recusa')
      assert.equal(tela.foco, 'Desfazer')
      await enviarPeloTeclado('Desfazer')
      await banco('aceita')
      assert.equal(tela.foco, null)
    })

    it('com o mouse ou o toque, o foco não volta: um Espaço para rolar a página enviaria de novo', async () => {
      for (const toque of [false, true]) {
        tela.clicar(tela.botao('Marcar'), { toque })
        await andar()
        await banco('recusa')
        assert.equal(tela.foco, null)
      }
      assert.equal(envios, 2)
    })

    it('se a pessoa saiu dali no meio do envio, o foco não vai atrás dela', async () => {
      await enviarPeloTeclado()
      tela.clicar(tela.botao('Cancelar'))
      await banco('recusa')
      assert.equal(tela.foco, 'Cancelar')
      for (const sair of [() => tela.clicarFora(), () => tela.apertar('ArrowDown')]) {
        await enviarPeloTeclado()
        sair()
        await banco('recusa')
        assert.equal(tela.foco, null)
      }
    })

    it('uma tecla só modificadora no meio do envio não conta como sair: o leitor de tela usa o Control para calar a fala', async () => {
      for (const tecla of ['Control', 'Shift', 'Alt', 'AltGraph', 'Meta', 'CapsLock']) {
        await enviarPeloTeclado()
        tela.apertar(tecla)
        await banco('recusa')
        assert.equal(tela.foco, 'Marcar', tecla)
      }
    })

    it('enviado pelo campo, o foco continua no campo', async () => {
      tela.clicar(tela.campo('Motivo'))
      tela.enter(tela.campo('Motivo'))
      await andar()
      await banco('recusa')
      assert.equal(tela.foco, 'Motivo')
    })
  })

  it('a tela que não pede: recusado ou gravado, o foco não se mexe', async () => {
    abrir(m.SemFoco)
    await enviarPeloTeclado()
    await banco('recusa')
    assert.equal(tela.foco, null)
    await enviarPeloTeclado()
    await banco('aceita')
    assert.equal(tela.foco, null)
  })
  it('no Orçamento, "Confirmar e mandar" e "Registrar a aprovação" recusados pelo banco: o foco volta a cada um', async () => {
    const orcamento = { id: 'o1', exercicio: 2026, plano_trabalho: null, aprovado_em_assembleia: null, ata: null, enviado_em: null as string | null, enviado_por: null, encontro: null, itens: [], atividades: [] }
    const fetchDeVerdade = globalThis.fetch
    globalThis.fetch = (async (endereco: RequestInfo | URL) => {
      const caminho = new URL(String(endereco)).pathname.replace('/rest/v1/', '')
      if (/^rpc\/(mandar|aprovar)_orcamento$/.test(caminho)) return Response.json({ code: 'P0001', message: 'O banco recusou (de mentira).' }, { status: 400 })
      if (caminho === 'orcamentos') return Response.json(orcamento)
      if (caminho === 'rpc/resumo_exercicio') return Response.json({ entradas: [], saidas: [], total_entradas: 0, total_saidas: 0 })
      return Response.json([])
    }) as typeof fetch
    const esperar = async () => {
      for (let i = 0; i < 40; i++) await andar()
    }
    try {
      for (const [enviadoEm, abre, envia] of [
        [null, 'Mandar para a assembleia', 'Confirmar e mandar'],
        ['2026-12-20T12:00:00Z', 'Registrar a aprovação da assembleia', 'Registrar a aprovação'],
      ] as const) {
        orcamento.enviado_em = enviadoEm
        tela = m.montarTela(h(m.OrcamentoPorCategoria, { perfis: ['presidencia'], concluir: (r) => r.erro === null }))
        await esperar()
        tela.tocar(tela.botao(abre))
        await andar()
        tela.tocar(tela.botao(envia))
        await esperar()
        assert.equal(tela.foco, envia)
        tela.desmontar()
      }
    } finally {
      globalThis.fetch = fetchDeVerdade
    }
  })
})
