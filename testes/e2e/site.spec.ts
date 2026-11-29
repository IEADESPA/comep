// Site institucional (público): o que qualquer visitante vê.
import { expect, test } from '@playwright/test'

test('página inicial mostra o COMEP e os botões de entrada', async ({ page }) => {
  await page.goto('./')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Conselho de Ministros Evangélicos de Parauapebas' }),
  ).toBeVisible()
  await expect(page.getByRole('link', { name: 'Portal do membro' }).first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Quero me associar' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'O que fazemos' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Fale com o COMEP' })).toBeVisible()
  await expect(page.getByRole('contentinfo')).toContainText('CNPJ:')
})

test('o ambiente de teste mostra a faixa de aviso', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByText('Versão de teste: não cadastre dados reais.')).toBeVisible()
})

test('"Quero me associar" leva ao "Como se associar", que abre o passo 1 do pedido (13.9)', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('link', { name: 'Quero me associar' }).click()
  await expect(page).toHaveURL(/\/associar$/)
  await expect(page.getByRole('heading', { name: 'Faça parte do COMEP', level: 1 })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Como funciona' })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Como funciona o pedido' })).toContainText('A secretaria confere')
  await page.getByRole('link', { name: 'Fazer o meu pedido' }).click()
  await expect(page).toHaveURL(/\/associar\/pedido$/)
  await expect(page.getByRole('heading', { name: 'Crie o seu acesso', level: 1 })).toBeVisible()
})

test('o cartaz do telão tem o código que abre o "Como se associar" (13.9)', async ({ page }) => {
  await page.goto('associar/cartaz')
  await expect(page.getByRole('heading', { name: 'Associe-se agora, pelo seu celular', level: 1 })).toBeVisible()
  await expect(page.getByRole('img', { name: /^Código para abrir .+\/associar$/ })).toBeVisible()
  await expect(page.getByText('Tenha à mão', { exact: true })).toBeVisible()
})

test('portal do membro sem login leva para a tela de entrar', async ({ page }) => {
  await page.goto('painel')
  await expect(page).toHaveURL(/\/entrar$/)
  await expect(page.getByRole('button', { name: 'Entrar' })).toBeVisible()
})

test('endereço que não existe mostra "Página não encontrada"', async ({ page }) => {
  await page.goto('endereco-que-nao-existe')
  await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible()
})

test('nenhuma página pública fica mais larga que a tela', async ({ page }) => {
  for (const caminho of ['./', 'associar', 'associar/pedido', 'associar/cartaz', 'entrar', 'primeiro-acesso', 'nova-senha', 'agenda', 'diretoria-do-comep', 'igrejas-do-comep']) {
    await page.goto(caminho)
    await page.waitForLoadState('networkidle')
    const sobra = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(sobra, `a página "${caminho}" passou ${sobra}px da largura da tela`).toBeLessThanOrEqual(0)
  }
})
