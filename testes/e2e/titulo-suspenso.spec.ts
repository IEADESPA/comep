// O título suspenso pela igreja na ficha do ministro (I-A do portão da integração, 28/11/2026). Quem preside a igreja
// fictícia (a conta fixa e2e.presidente.igreja) suspende o título de um ministro de teste; a presidência fictícia abre a
// ficha › Título e vê a suspensão (quando, quem e o motivo, que só o COMEP lê). O "Registrar novo título" dá lugar ao
// caminho próprio (a igreja devolve, ou a secretaria desfaz em Mudanças das igrejas): o banco recusa o título novo
// enquanto durar a suspensão (testes/banco/titulo_suspenso.test.ts). Dados FICTÍCIOS; o ministro é arquivado no fim.
import { expect, test } from '@playwright/test'
import { abrirAbaDaFicha, abrirFichaDoMinistro, arquivarAssociadoDeTeste, cadastrarMinistro, mensagemNaTela, sufixoUnico, trocarPara } from './ajuda'

const IGREJA = 'Igreja Fictícia do Presidente (teste)'
const QUEM_PRESIDE = 'Presidente de Igreja de Teste'

test('a igreja suspende o título; a ficha do ministro mostra a suspensão, e o título novo espera o caminho próprio', async ({ page }, info) => {
  test.setTimeout(120_000)
  const ministro = `Suspenso E2E ${sufixoUnico(info.project.name)}`
  const motivo = 'Motivo fictício do teste automático.'

  await trocarPara(page, 'presidencia')
  await cadastrarMinistro(page, { nome: ministro, titulo: 'Evangelista', igreja: IGREJA, funcao: 'Evangelista dirigente' })

  // quem preside a igreja suspende o título, com o motivo (só o COMEP lê)
  await trocarPara(page, 'presidenteIgreja')
  await page.goto('minha-igreja/ministros')
  await page.getByRole('navigation', { name: 'Os ministros da igreja' }).getByRole('link', { name: new RegExp(ministro) }).click()
  await page.getByRole('button', { name: 'Suspender o título' }).click()
  const suspender = page.getByRole('form', { name: 'Suspender o título' })
  await suspender.getByLabel(/^Motivo da suspensão/).fill(motivo)
  await suspender.getByRole('button', { name: 'Suspender o título' }).click()
  await expect(mensagemNaTela(page, `${ministro}: título suspenso. Ele recebe no sino, sem o motivo.`)).toBeVisible()

  // a presidência do COMEP abre a ficha › Título
  await trocarPara(page, 'presidencia')
  await abrirFichaDoMinistro(page, ministro)
  await abrirAbaDaFicha(page, 'Título')
  const suspensao = page.getByRole('note', { name: 'Título suspenso pela igreja' })
  await expect(suspensao).toContainText(`por ${QUEM_PRESIDE} (preside a ${IGREJA}).`)
  await expect(suspensao).toContainText(`Motivo (só o COMEP vê): ${motivo}`)
  await expect(page.getByRole('region', { name: 'Título ministerial' })).toContainText(/Evangelista( · desde [\d/]+)? · suspenso pela igreja/)
  // o título novo espera: sem o formulário, com o caminho próprio
  const novo = page.getByRole('region', { name: 'Registrar novo título' })
  await expect(novo).toContainText('O título não muda enquanto durar a suspensão.')
  await expect(novo.getByRole('button', { name: 'Registrar o título' })).toHaveCount(0)
  await novo.getByRole('link', { name: 'Abrir Mudanças das igrejas' }).click()
  await expect(page).toHaveURL(/\/ministros\/mudancas$/)

  // Limpeza: arquiva o ministro de teste (nada se apaga)
  await arquivarAssociadoDeTeste(page, ministro)
})
