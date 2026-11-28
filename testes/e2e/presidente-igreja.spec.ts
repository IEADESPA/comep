// A conta fixa de quem preside uma igreja (e2e.presidente.igreja, criada em 22/11/2026 pelos caminhos do próprio
// sistema: a presidência cadastrou a igreja fictícia, com os documentos conferidos, e o ministro; ele criou o login
// com o código de primeiro acesso). A igreja é regular e ele está em dia. O primeiro teste só lê. O do D-10 pede a
// correção do nome da igreja, com um cartão CNPJ fictício (uma foto de 1 ponto), e a presidência fictícia RECUSA,
// para o nome da igreja fictícia nunca mudar (o pedido recusado fica no histórico: nada se apaga).
import { expect, test, type Page } from '@playwright/test'
import { arquivoDaSessao, mensagemNaTela, sufixoUnico, trocarPara } from './ajuda'

test.use({ storageState: arquivoDaSessao('presidenteIgreja') })

const IGREJA = 'Igreja Fictícia do Presidente (teste)'
const NOME = 'Presidente de Igreja de Teste'

/** O cartão CNPJ fictício: uma foto PNG de 1 ponto (o visor desenha a foto; o conteúdo não importa). */
const CARTAO = {
  name: 'cartao-cnpj-ficticio.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'),
}

test('quem preside uma igreja vê o perfil e abre a Minha igreja, regular, com os ministros', async ({ page }) => {
  await page.goto('painel')
  await expect(page.getByRole('list', { name: 'Seus perfis' })).toContainText('Presidente de igreja')

  await page.goto('minha-igreja/ministros')
  await expect(page.getByRole('heading', { name: IGREJA, level: 2 })).toBeVisible()
  await expect(page.getByText('Regular', { exact: true }).first()).toBeVisible()
  // rodada 36: a lista dos ministros; quem preside se vê como "você · preside a igreja"
  const eu = page.getByRole('navigation', { name: 'Os ministros da igreja' }).getByRole('link').filter({ hasText: NOME })
  await expect(eu).toContainText('você · preside a igreja')
  // D-09: o "preside" uma vez só, mesmo com a função "Pastor presidente"
  expect(((await eu.innerText()).replace(NOME, '').match(/presid/gi) ?? []).length).toBe(1)

  // os documentos estão em dia (mandados pela presidência, já conferidos)
  await page.goto('minha-igreja/documentos')
  const cartoes = page.getByRole('list', { name: 'Documentos da igreja' })
  await expect(cartoes.getByRole('link', { name: 'Estatuto da igreja' })).toBeVisible()
  await expect(cartoes).not.toContainText('Falta mandar')
})

/** O sino, no alto da tela (no computador e no celular). */
async function abrirSino(page: Page) {
  await page.getByRole('button', { name: /^Avisos/ }).click()
  const painel = page.getByRole('region', { name: 'Avisos', exact: true })
  await expect(painel).toBeVisible()
  return painel
}

/**
 * Se uma rodada anterior parou no meio, um pedido da igreja fictícia pode ter ficado pendente (o banco aceita um só
 * por dado): a presidência fictícia recusa o que sobrou, antes de começar, em Igrejas › Para conferir › Correções.
 */
async function recusarSobras(page: Page) {
  await trocarPara(page, 'presidencia')
  await page.goto('igrejas/conferir/correcoes')
  await expect(
    page.getByRole('list', { name: 'Correções da igreja' }).or(page.getByText('Nenhuma correção de igreja esperando a conferência.')),
  ).toBeVisible()
  const sobras = page.getByRole('listitem', { name: `Correção da igreja: ${IGREJA}` })
  for (let n = await sobras.count(); n > 0; n--) {
    await sobras.first().getByRole('button', { name: 'Recusar', exact: true }).click()
    const recusa = page.getByRole('form', { name: `Recusar a correção de ${IGREJA}` })
    await recusa.getByLabel(/^Por que recusar/).fill('Sobra de um teste automático.')
    await recusa.getByRole('button', { name: 'Recusar a correção' }).click()
    await expect(mensagemNaTela(page, `Correção de ${IGREJA}: recusada.`)).toBeVisible()
    await expect(sobras).toHaveCount(n - 1)
  }
}

test('D-10 (rodada 35): quem preside pede a correção do nome da igreja com o cartão CNPJ, a presidência confere com o cartão aberto e recusa; a resposta chega no sino', async ({
  page,
}, info) => {
  test.setTimeout(180_000)
  const marca = sufixoUnico(info.project.name)
  const nomeNovo = `${IGREJA} ${marca}`
  const motivo = `Teste automático ${marca}: o nome segue o estatuto registrado.`
  await recusarSobras(page)

  // Minha igreja › Dados: o "Pedir correção" ao lado do Nome e do CNPJ (a Denominação, não) abre a página do pedido
  await trocarPara(page, 'presidenteIgreja')
  await page.goto('minha-igreja')
  await expect(page.getByRole('heading', { name: IGREJA, level: 2 })).toBeVisible()
  await expect(page.getByRole('link', { name: /^Pedir correção/ })).toHaveCount(2)

  // o CNPJ: a máscara e a conferência dos dígitos na tela; com o CNPJ certo e sem o cartão, o pedido não sai
  await page.getByRole('link', { name: 'Pedir correção do CNPJ da igreja' }).click()
  await expect(page).toHaveURL(/\/minha-igreja\/correcao\/cnpj$/)
  const pedidoCnpj = page.getByRole('form', { name: 'Pedir a correção do CNPJ' })
  const cnpjNovo = pedidoCnpj.getByLabel('Como deve ficar')
  await cnpjNovo.fill('11222333000182')
  await expect(cnpjNovo).toHaveValue('11.222.333/0001-82')
  await expect(pedidoCnpj.getByRole('alert')).toHaveText('Confira o CNPJ: os dois últimos números (os dígitos) não batem.')
  await cnpjNovo.fill('11222333000181')
  await expect(pedidoCnpj.getByRole('alert')).toHaveCount(0)
  await page.getByRole('button', { name: 'Mandar o pedido' }).click()
  await expect(pedidoCnpj.getByRole('alert')).toHaveText('Anexe o cartão CNPJ: sem o anexo, o pedido não sai.')
  await page.getByRole('link', { name: 'Cancelar' }).click()
  await expect(page).toHaveURL(/\/minha-igreja$/)

  // o nome: "Como está", "Como deve ficar" e o cartão CNPJ anexo; depois, "Esperando a secretaria"
  await page.getByRole('link', { name: 'Pedir correção do nome da igreja' }).click()
  await expect(page).toHaveURL(/\/minha-igreja\/correcao\/nome$/)
  const pedidoNome = page.getByRole('form', { name: 'Pedir a correção do nome' })
  await expect(pedidoNome.getByLabel('Como está')).toHaveValue(IGREJA)
  await pedidoNome.getByLabel('Como deve ficar').fill(nomeNovo)
  // o campo do arquivo e o botão "Anexar" têm o mesmo nome; o primeiro campo é o do cartão (o segundo, o da ata)
  await pedidoNome.locator('input[type=file]').first().setInputFiles(CARTAO)
  await expect(pedidoNome.getByRole('button', { name: 'Trocar o cartão CNPJ' })).toBeVisible()
  await page.getByRole('button', { name: 'Mandar o pedido' }).click()
  await expect(page).toHaveURL(/\/minha-igreja$/)
  await expect(
    mensagemNaTela(page, 'Pedido de correção mandado. A secretaria confere com o cartão aberto ao lado; a resposta chega no sino.'),
  ).toBeVisible()
  await expect(page.getByRole('group', { name: 'Nome', exact: true })).toContainText('Esperando a secretaria')
  await expect(page.getByRole('link', { name: 'Pedir correção do nome da igreja' })).toHaveCount(0)
  await expect(page.getByRole('link', { name: 'Pedir correção do CNPJ da igreja' })).toBeVisible()
  const pedidos = page.getByRole('region', { name: 'Os pedidos de correção da igreja' })
  await expect(pedidos.getByRole('listitem').filter({ hasText: nomeNovo })).toContainText('Esperando a secretaria')

  // a presidência vê o pedido em Igrejas › Para conferir › Correções e abre a conferência, com o cartão ao lado
  await trocarPara(page, 'presidencia')
  await page.goto('igrejas/conferir/correcoes')
  const cartao = page.getByRole('listitem', { name: `Correção da igreja: ${IGREJA}` }).filter({ hasText: nomeNovo })
  await expect(cartao).toContainText(`Nome · pedido por ${NOME}, que preside a igreja`)
  // o nome muda de verdade (não só o acento ou as maiúsculas): sem a nota "Só a grafia"
  await expect(cartao.getByText(/^Só a grafia/)).toHaveCount(0)
  await cartao.getByRole('link', { name: 'Conferir' }).click()
  await expect(page).toHaveURL(/\/igrejas\/conferir\/correcoes\/[0-9a-f-]{36}$/)
  const oPedido = page.getByRole('region', { name: 'O pedido' })
  await expect(oPedido).toContainText(`pedido por ${NOME}, que preside a igreja`)
  await expect(oPedido).toContainText(nomeNovo)
  await expect(page.getByRole('list', { name: 'O que o sistema já conferiu' })).toContainText('O cartão CNPJ veio anexo')
  await expect(page.getByRole('group', { name: 'Confira no documento' }).getByRole('checkbox')).toHaveCount(3)
  const visor = page.getByRole('region', { name: `Documento anexo: ${CARTAO.name}` })
  await expect(visor.getByRole('img', { name: 'Página 1 de 1 do documento' })).toBeAttached()
  await expect(visor).toContainText('1 página')
  await expect(visor).toContainText('Abre só aqui, para conferir: não se baixa nem vai para o sino.')
  await expect(visor.getByRole('link')).toHaveCount(0)
  // sem marcar os itens do documento, não aceita
  await page.getByRole('button', { name: /^Aceitar( a correção)?$/ }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Confira os itens do documento: marque cada um antes de aceitar.' })).toBeVisible()
  // recusa, com o motivo (vai para o sino de quem pediu)
  await page.getByRole('button', { name: 'Recusar', exact: true }).click()
  const recusa = page.getByRole('form', { name: `Recusar a correção de ${IGREJA}` })
  await recusa.getByLabel(/^Por que recusar/).fill(motivo)
  await recusa.getByRole('button', { name: 'Recusar a correção' }).click()
  await expect(page).toHaveURL(/\/igrejas\/conferir\/correcoes$/)
  await expect(mensagemNaTela(page, `Correção do nome de ${IGREJA}: recusada. O motivo foi para o sino de quem pediu.`)).toBeVisible()
  await expect(page.getByRole('listitem', { name: `Correção da igreja: ${IGREJA}` }).filter({ hasText: nomeNovo })).toHaveCount(0)

  // quem preside vê a resposta no sino; o nome não mudou e o "Pedir correção" volta
  await trocarPara(page, 'presidenteIgreja')
  await page.goto('minha-igreja')
  await expect(page.getByRole('heading', { name: IGREJA, level: 2 })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Pedir correção do nome da igreja' })).toBeVisible()
  // o painel "No sino" da aba Dados (rodada 33): a resposta mais nova, ainda não lida, com o motivo
  const noSino = page.getByRole('region', { name: 'No sino' })
  const avisoNoPainel = noSino.getByRole('listitem').first()
  await expect(avisoNoPainel).toContainText('Pedido de correção recusado')
  await expect(avisoNoPainel).toContainText(motivo)
  await expect(avisoNoPainel).toContainText(/hoje, \d{2}:\d{2}/)
  await expect(avisoNoPainel.getByRole('img', { name: 'não lido' })).toBeVisible()
  const sino = await abrirSino(page)
  const aviso = sino.getByRole('list', { name: 'Avisos para você' }).getByRole('listitem').filter({ hasText: motivo })
  await expect(aviso).toContainText('Pedido de correção recusado')

  // e, nos pedidos de correção da igreja (Minha igreja › Dados), a situação e o motivo
  const historico = page
    .getByRole('region', { name: 'Os pedidos de correção da igreja' })
    .getByRole('listitem')
    .filter({ hasText: nomeNovo })
  await expect(historico).toContainText('Recusado em')
  await expect(historico).toContainText(`Motivo: ${motivo}`)
})
