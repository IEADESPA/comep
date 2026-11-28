// O título suspenso pela igreja na ficha do ministro (I-A do portão da integração, 28/11/2026). A presidência fictícia
// abre a ficha › Título de um ministro de teste; quem preside a igreja fictícia (a conta fixa e2e.presidente.igreja),
// noutra janela, suspende o título dele. A presidência, com a ficha ainda aberta de antes, tenta registrar um título
// novo: o banco recusa (testes/banco/titulo_suspenso.test.ts), e a ficha recarrega e mostra a suspensão (quando, quem e
// o motivo, que só o COMEP lê). O "Registrar novo título" dá lugar ao caminho próprio (a igreja devolve, ou a secretaria
// desfaz em Mudanças das igrejas). Dados FICTÍCIOS; o ministro é arquivado no fim, também quando um passo falha.
import { expect, test } from '@playwright/test'
import {
  abrirAbaDaFicha,
  abrirFichaDoMinistro,
  arquivarAssociadoDeTeste,
  arquivoDaSessao,
  cadastrarMinistro,
  mensagemNaTela,
  sufixoUnico,
  trocarPara,
} from './ajuda'

const IGREJA = 'Igreja Fictícia do Presidente (teste)'
const QUEM_PRESIDE = 'Presidente de Igreja de Teste'

// Um passo que não acha o que procura falha logo, sem esgotar o tempo do teste: a limpeza do fim precisa da página
// aberta para arquivar o ministro de teste.
test.use({ actionTimeout: 20_000, navigationTimeout: 30_000 })

test('a igreja suspende o título; a ficha do ministro recusa o título novo, recarrega e mostra a suspensão', async ({ page, browser }, info) => {
  test.setTimeout(180_000)
  const ministro = `Suspenso E2E ${sufixoUnico(info.project.name)}`
  const motivo = 'Motivo fictício do teste automático.'
  const igreja = await browser.newContext({ storageState: arquivoDaSessao('presidenteIgreja') })
  let cadastrado = false

  try {
    await trocarPara(page, 'presidencia')
    await cadastrarMinistro(page, { nome: ministro, titulo: 'Evangelista', igreja: IGREJA, funcao: 'Evangelista dirigente' })
    cadastrado = true

    // a presidência do COMEP abre a ficha › Título: ainda sem suspensão, com o formulário do título novo
    await abrirFichaDoMinistro(page, ministro)
    await abrirAbaDaFicha(page, 'Título')
    const novo = page.getByRole('region', { name: 'Registrar novo título' })
    await expect(novo.getByRole('button', { name: 'Registrar o título' })).toBeVisible()

    // noutra janela, quem preside a igreja suspende o título, com o motivo (só o COMEP lê)
    const p = await igreja.newPage()
    await p.goto('minha-igreja/ministros')
    await p.getByRole('navigation', { name: 'Os ministros da igreja' }).getByRole('link', { name: new RegExp(ministro) }).click()
    await p.getByRole('button', { name: 'Suspender o título' }).click()
    const suspender = p.getByRole('form', { name: 'Suspender o título' })
    await suspender.getByLabel(/^Motivo da suspensão/).fill(motivo)
    await suspender.getByRole('button', { name: 'Suspender o título' }).click()
    await expect(mensagemNaTela(p, `${ministro}: título suspenso. Ele recebe no sino, sem o motivo.`)).toBeVisible()

    // a ficha aberta de antes: o banco recusa o título novo, e a ficha recarrega com a suspensão
    await novo.getByLabel(/^Título/).selectOption({ label: 'Pastor(a)' })
    await novo.getByRole('button', { name: 'Registrar o título' }).click()
    await expect(page.getByRole('alert').filter({ hasText: 'O título dele está suspenso pela igreja' })).toBeVisible()
    const suspensao = page.getByRole('note', { name: 'Título suspenso pela igreja' })
    await expect(suspensao).toContainText(`por ${QUEM_PRESIDE} (preside a ${IGREJA}).`)
    await expect(suspensao).toContainText(`Motivo (só o COMEP vê): ${motivo}`)
    await expect(page.getByRole('region', { name: 'Título ministerial' })).toContainText(/Evangelista( · desde [\d/]+)? · suspenso pela igreja/)

    // o título novo espera: sem o formulário, com o caminho próprio
    await expect(novo).toContainText('O título não muda enquanto durar a suspensão.')
    await expect(novo.getByRole('button', { name: 'Registrar o título' })).toHaveCount(0)
    await novo.getByRole('link', { name: 'Abrir Mudanças das igrejas' }).click()
    await expect(page).toHaveURL(/\/ministros\/mudancas$/)
  } finally {
    await igreja.close()
    // limpeza, também quando um passo falha: arquiva o ministro de teste (nada se apaga)
    if (cadastrado) await arquivarAssociadoDeTeste(page, ministro)
  }
})
