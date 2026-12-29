// O foco do teclado depois de uma gravação mandada pelo botão (issue #258; menor 2 do portão da #252, 28/12/2026): enquanto envia, o
// botão fica desligado, e o navegador tira o foco dele. Se ele continua na tela (o banco recusou, por exemplo), o foco volta
// para ele, em toda tela que envia pelo useUmaVez, e não fica no começo da página. O teste monta um formulário com o gancho
// de verdade no React de mentira (apoio/reactDeMentira.ts). Rodar: npm test

import assert from 'node:assert/strict'
import { afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Props = { enviar: () => Promise<boolean> }
type Modulo = { Formulario: ComponentType<Props>; montarTela: typeof montarTela }

describe('o foco volta ao botão depois do envio (#258)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  let envios: number
  let responder: (certo: boolean) => void

  before(async () => {
    m = await montar<Modulo>(
      'foco-depois-da-recusa',
      `import { useState } from 'react'
       import { useUmaVez } from './src/estado/useUmaVez'
       export { montarTela } from 'react'
       export function Formulario({ enviar }) {
         const [pronto, setPronto] = useState(false)
         const [enviando, umaVez] = useUmaVez()
         if (pronto) return <p>Pronto</p>
         return (
           <form onSubmit={() => void umaVez(async () => setPronto(await enviar()))}>
             <label>Motivo <input /></label>
             <button type="submit" disabled={enviando}>Recusar</button>
             <button type="button">Cancelar</button>
           </form>
         )
       }`,
      {},
      { react: 'testes/unidade/apoio/reactDeMentira.ts' },
    )
  })
  beforeEach(() => {
    envios = 0
    tela = m.montarTela(
      h(m.Formulario, {
        enviar: () => {
          envios++
          return new Promise<boolean>((pronto) => (responder = pronto))
        },
      }),
    )
  })
  afterEach(() => tela.desmontar())
  const andar = () => new Promise<void>((pronto) => setImmediate(pronto))

  async function enviarPeloBotao() {
    tela.tocar(tela.botao('Recusar'))
    await andar()
    assert.equal(tela.foco, null, 'no meio do envio, o botão está desligado')
  }

  it('recusado, o foco volta ao botão, e a tecla Enter segurada não envia de novo', async () => {
    await enviarPeloBotao()
    responder(false)
    await andar()
    assert.equal(tela.foco, 'Recusar')
    tela.enter(tela.botao('Recusar'), { segurada: true })
    assert.equal(envios, 1)
    tela.enter(tela.botao('Recusar'))
    assert.equal(envios, 2, 'apertada de novo, envia')
  })

  it('se a pessoa foi para outro lugar no meio do envio, o foco fica com ela', async () => {
    await enviarPeloBotao()
    tela.clicar(tela.botao('Cancelar'))
    responder(false)
    await andar()
    assert.equal(tela.foco, 'Cancelar')
  })

  it('enviado pelo campo, o foco continua no campo; e, se o botão sai da tela, nada recebe o foco', async () => {
    tela.clicar(tela.campo('Motivo'))
    tela.enter(tela.campo('Motivo'))
    await andar()
    responder(false)
    await andar()
    assert.equal(tela.foco, 'Motivo')
    await enviarPeloBotao()
    responder(true)
    await andar()
    assert.match(tela.texto(), /Pronto/)
    assert.equal(tela.foco, null)
  })
})
