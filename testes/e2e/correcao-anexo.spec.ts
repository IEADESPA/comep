// Rodada 35: a correção com o documento. O ministro fictício (a conta fixa e2e.ministro) pede a correção do CPF com a
// CNH (uma foto fictícia de 1 ponto); a presidência fictícia abre a conferência, com o documento ao lado e os itens
// "Confira no documento", não consegue aceitar sem marcar os itens e RECUSA, para o CPF do ministro fictício nunca
// mudar (o pedido recusado fica no histórico: nada se apaga; o documento é apagado 30 dias depois da resposta).
import { expect, test, type Page } from '@playwright/test'
import { arquivoDaSessao, cpfAleatorio, mensagemNaTela, sufixoUnico, trocarPara } from './ajuda'

test.use({ storageState: arquivoDaSessao('ministro') })

/** A CNH fictícia: uma foto PNG de 1 ponto (o visor desenha a foto; o conteúdo não importa). */
const CNH = {
  name: 'cnh-ficticia.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
}

/**
 * Se uma rodada anterior parou no meio, um pedido do CPF do ministro fictício pode ter ficado pendente (o banco aceita
 * um só por dado): a presidência fictícia recusa o que sobrou, antes de começar, em Ministros › Correções pedidas.
 */
async function recusarSobras(page: Page, nome: string) {
  await trocarPara(page, 'presidencia')
  await page.goto('ministros/correcoes')
  await expect(page.getByRole('heading', { name: /^Correções no cadastro \(\d+\)$/, level: 2 })).toBeVisible()
  const sobras = page.getByRole('listitem', { name: `Correção: ${nome}` }).filter({ hasText: 'CPF:' })
  for (let n = await sobras.count(); n > 0; n--) {
    await sobras.first().getByRole('button', { name: 'Recusar', exact: true }).click()
    const recusa = page.getByRole('form', { name: `Recusar a correção de ${nome}` })
    await recusa.getByLabel(/^Motivo/).fill('Sobra de um teste automático.')
    await recusa.getByRole('button', { name: 'Recusar a correção' }).click()
    await expect(mensagemNaTela(page, `Correção de ${nome}: recusada.`)).toBeVisible()
    await expect(sobras).toHaveCount(n - 1)
  }
}

test('rodada 35: o ministro pede a correção do CPF com a CNH; a secretaria confere com o documento aberto ao lado, não aceita sem marcar os itens e recusa', async ({
  page,
}, info) => {
  test.setTimeout(180_000)
  const marca = sufixoUnico(info.project.name)
  const motivo = `Teste automático ${marca}: o CPF da CNH não é o do pedido.`
  const cpfNovo = cpfAleatorio()
  const cpfNaTela = cpfNovo.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4')

  // o nome do ministro fictício, como está no cadastro (para achar os pedidos dele na fila da secretaria)
  await page.goto('meu-perfil/correcoes')
  const pedido = page.getByRole('form', { name: 'Pedir a correção' })
  await expect(pedido.getByLabel('Qual dado')).toHaveValue('nome')
  const nome = await pedido.getByLabel('Como está').inputValue()
  expect(nome.length).toBeGreaterThan(2)
  await recusarSobras(page, nome)

  // Meu perfil › Correções: o CPF pede documento; quem anexa diz qual é (RG, CNH ou o comprovante da Receita)
  await trocarPara(page, 'ministro')
  await page.goto('meu-perfil/correcoes')
  await pedido.getByLabel('Qual dado').selectOption({ label: 'CPF' })
  const cpfDeHoje = await pedido.getByLabel('Como está').inputValue()
  await pedido.getByLabel('Como deve ficar').fill(cpfNovo)
  const mandar = pedido.getByRole('button', { name: 'Mandar o pedido' })
  await mandar.click()
  await expect(pedido.getByRole('alert')).toHaveText('Diga que documento é o anexo.')
  await pedido.getByLabel('Que documento é').selectOption({ label: 'CNH' })
  await mandar.click()
  await expect(pedido.getByRole('alert')).toHaveText('Anexe o documento: sem o anexo, o pedido não sai.')
  // o campo do arquivo e o botão "Anexar" têm o mesmo nome
  await pedido.locator('input[type=file]').setInputFiles(CNH)
  await expect(pedido.getByRole('button', { name: 'Trocar o documento (CNH)' })).toBeVisible()
  await expect(pedido).toContainText('só a secretaria e a presidência abrem, para conferir')
  await mandar.click()
  await expect(
    mensagemNaTela(page, 'Pedido mandado. A secretaria confere com o documento aberto ao lado; a resposta chega no sino.'),
  ).toBeVisible()
  const meus = page.getByRole('list', { name: 'Meus pedidos de correção' }).getByRole('listitem').filter({ hasText: cpfNaTela })
  await expect(meus).toContainText('Esperando a secretaria')

  // a secretaria vê o pedido na fila com o aviso do documento: não se aceita ali, só pelo "Conferir"
  await trocarPara(page, 'presidencia')
  await page.goto('ministros/correcoes')
  const naFila = page.getByRole('listitem', { name: `Correção: ${nome}` }).filter({ hasText: cpfNaTela })
  await expect(naFila).toContainText('Com o documento anexo: confira antes de aceitar')
  await expect(naFila.getByRole('button', { name: 'Aceitar' })).toHaveCount(0)
  await naFila.getByRole('link', { name: 'Conferir' }).click()
  await expect(page).toHaveURL(/\/ministros\/correcoes\/[0-9a-f-]{36}$/)

  // a conferência: o pedido, o que o sistema já conferiu, os itens para marcar e o documento ao lado
  const oPedido = page.getByRole('region', { name: 'O pedido' })
  await expect(oPedido).toContainText(nome)
  await expect(oPedido).toContainText('pedido por ele mesmo')
  await expect(oPedido).toContainText(cpfNaTela)
  const sistema = page.getByRole('list', { name: 'O que o sistema já conferiu' })
  await expect(sistema).toContainText('Os dígitos do CPF novo conferem')
  await expect(sistema).toContainText('O documento veio anexo')
  await expect(page.getByRole('group', { name: 'Confira no documento' }).getByRole('checkbox')).toHaveCount(2)
  // o nome do arquivo no aparelho não fica guardado (portão, I-2: podia trazer o CPF): o visor mostra o do documento
  const visor = page.getByRole('region', { name: 'Documento anexo: cnh.png' })
  await expect(page.getByText(CNH.name)).toHaveCount(0)
  await expect(visor).toContainText('enviado por ele')
  await expect(visor.getByRole('img', { name: 'Página 1 de 1 do documento' })).toBeAttached()
  await expect(visor).toContainText('Abre só aqui, para conferir: não se baixa nem vai para o sino.')
  await expect(visor.getByRole('link')).toHaveCount(0)

  // sem marcar os itens do documento, não aceita
  await page.getByRole('button', { name: /^Aceitar( a correção)?$/ }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Confira os itens do documento: marque cada um antes de aceitar.' })).toBeVisible()
  // recusa, com o motivo (vai para o sino dele)
  await page.getByRole('button', { name: 'Recusar', exact: true }).click()
  const recusa = page.getByRole('form', { name: `Recusar a correção de ${nome}` })
  await recusa.getByLabel(/^Por que recusar/).fill(motivo)
  await recusa.getByRole('button', { name: 'Recusar a correção' }).click()
  await expect(page).toHaveURL(/\/ministros\/correcoes$/)
  await expect(mensagemNaTela(page, `Correção do CPF de ${nome}: recusada. O motivo foi para o sino de quem pediu.`)).toBeVisible()
  await expect(naFila).toHaveCount(0)

  // o ministro vê a resposta nos pedidos dele; o CPF não mudou
  await trocarPara(page, 'ministro')
  await page.goto('meu-perfil/correcoes')
  await expect(meus).toContainText(`Recusada: ${motivo}`)
  await pedido.getByLabel('Qual dado').selectOption({ label: 'CPF' })
  await expect(pedido.getByLabel('Como está')).toHaveValue(cpfDeHoje)
})
