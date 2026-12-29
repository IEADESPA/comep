// "Como pagar" e Configurações › Pagamentos (issue #182, telas 10.9 e 10.10 da rodada 38): a tesouraria cadastra a chave e a
// conta, o ministro as vê com o QR e o "Copiar", a presidência recebe o aviso no sino e quem não abre as
// Configurações não chega à tela. No fim, os dados voltam ao que eram. Usa só os usuários e os dados FICTÍCIOS do banco de teste.
import { expect, test, type Page } from './base'
import { mensagemNaTela, noCelular, trocarPara } from './ajuda'

const CAMPOS = ['A chave', 'Em nome de', 'Banco', 'Agência', 'Conta corrente'] as const
const FICTICIOS = ['11.222.333/0001-81', 'COMEP fictício', 'Banco Exemplo (000)', '0000', '00000-0'] as const

const form = (page: Page) => page.getByRole('form', { name: 'Os dados para pagar' })
const campo = (page: Page, rotulo: string) => form(page).getByLabel(rotulo, { exact: true })

async function salvar(page: Page, tipo: string, valores: readonly string[]) {
  await trocarPara(page, 'tesouraria')
  await page.goto('configuracoes/pagamentos')
  await form(page).getByRole('button', { name: tipo, exact: true }).click()
  for (const [i, rotulo] of CAMPOS.entries()) await campo(page, rotulo).fill(valores[i])
  await form(page).getByRole('button', { name: 'Salvar' }).click()
  await expect(mensagemNaTela(page, 'Dados para pagar salvos.')).toBeVisible()
}

test('a tesouraria cadastra a chave e a conta; o ministro vê em Como pagar; a presidência é avisada', async ({ page, context }) => {
  test.setTimeout(120_000)
  await trocarPara(page, 'tesouraria')
  await page.goto('configuracoes/pagamentos')
  await expect(campo(page, 'A chave')).toBeVisible()
  const tipoDeAntes = (await form(page).locator('button[aria-pressed="true"]').textContent()) ?? 'CNPJ'
  const antes: string[] = []
  for (const rotulo of CAMPOS) antes.push(await campo(page, rotulo).inputValue())

  try {
    // um nome diferente a cada rodada: a mudança existe, e o aviso é novo
    const nome = `COMEP fictício ${Date.now() % 100_000}`
    await salvar(page, 'CNPJ', [FICTICIOS[0], nome, ...FICTICIOS.slice(2)])

    await trocarPara(page, 'ministro')
    await page.goto('minhas-mensalidades')
    await page.getByRole('link', { name: /^Como pagar/ }).click()
    await expect(page).toHaveURL(/\/minhas-mensalidades\/como-pagar$/)
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(noCelular(page) ? /Como pagar$/ : /^Minhas mensalidades/)
    const pix = page.getByRole('region', { name: 'PIX', exact: true })
    await expect(pix).toContainText(FICTICIOS[0])
    await expect(pix).toContainText(`Em nome de ${nome}.`)
    // o QR é só do computador: no celular, a pessoa copia o código do PIX ou a chave
    const qr = page.getByRole('img', { name: 'QR Code do PIX do COMEP' })
    await context.grantPermissions(['clipboard-read', 'clipboard-write'])
    const copiarCodigo = pix.getByRole('button', { name: 'Copiar o código do PIX' })
    if (noCelular(page)) {
      await expect(qr).toBeHidden()
      await copiarCodigo.click()
      await expect(pix.getByRole('button', { name: 'Código do PIX copiado' })).toBeVisible()
      expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('11222333000181')
    } else {
      await expect(qr).toBeVisible()
      await expect(copiarCodigo).toBeHidden()
    }
    await pix.getByRole('button', { name: 'Copiar A chave (CNPJ)' }).click()
    await expect(pix.getByRole('button', { name: 'Copiado A chave (CNPJ)' })).toBeVisible()
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe('11222333000181')
    await expect(page.getByRole('region', { name: 'Depósito ou transferência' })).toContainText('Banco Exemplo (000)')
    // com contribuição em aberto, o caminho do formulário; sem nenhuma, a página diz que não há nada a pagar
    await expect(page.getByRole('link', { name: 'Informar pagamento' }).or(page.getByText('Nada a pagar agora.'))).toBeVisible()

    // a presidência: o aviso no sino, sem a chave nem a conta
    await trocarPara(page, 'presidencia')
    await page.goto('painel')
    await page.getByRole('button', { name: /^Avisos/ }).click()
    const sino = page.getByRole('region', { name: 'Avisos', exact: true })
    const aviso = sino.getByRole('listitem').filter({ hasText: 'Os dados para pagar mudaram' }).first()
    await expect(aviso).toContainText('a chave PIX')
    await expect(aviso).not.toContainText('11222333000181')
  } finally {
    await salvar(page, tipoDeAntes, antes)
  }
})

test('quem não abre as Configurações não chega aos Pagamentos', async ({ page }) => {
  await trocarPara(page, 'conselho')
  await page.goto('configuracoes/pagamentos')
  await expect(page.getByRole('heading', { name: 'Sem acesso' })).toBeVisible()
})
