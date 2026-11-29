// Site institucional (público): o que qualquer visitante vê.
import { expect, test, type Page } from '@playwright/test'

/** Os dados do COMEP como começa a produção: só o nome e a sigla de partida, o resto vazio. */
const DADOS_VAZIOS = {
  nome: 'Conselho de Ministros Evangélicos de Parauapebas',
  sigla: 'COMEP',
  cnpj: null,
  endereco_sede: null,
  telefone: null,
  whatsapp: null,
  email: null,
  instagram: null,
  facebook: null,
  youtube: null,
  reunioes_mensais: null,
}

/**
 * O site recebe estes dados do COMEP no lugar dos do banco de teste: nada se grava, e o teste não depende do que a
 * secretaria preencheu lá (o que está vazio não aparece no site, desde a configuracoes-2).
 */
async function comDadosDoComep(page: Page, dados: Record<string, string | null>) {
  await page.route('**/rest/v1/dados_comep*', (rota) => rota.fulfill({ json: dados }))
}

test('página inicial mostra o COMEP e os botões de entrada', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Portal do membro' }).first()).toBeVisible()
  await expect(page.getByRole('link', { name: 'Quero me associar' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'O que fazemos' })).toBeVisible()
  // a frase de sempre fica no rodapé; o contato e o CNPJ, só quando preenchidos (os dois testes abaixo)
  await expect(page.getByRole('contentinfo')).toContainText('Associação civil de natureza religiosa, sem fins lucrativos')
})

test('com os dados do COMEP vazios (como começa a produção), o site não mostra o contato nem o CNPJ', async ({ page }) => {
  await comDadosDoComep(page, DADOS_VAZIOS)
  await page.goto('./')
  await expect(page.getByRole('link', { name: 'COMEP, página inicial' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Conselho de Ministros Evangélicos de Parauapebas' })).toBeVisible()
  const rodape = page.getByRole('contentinfo')
  await expect(rodape).toContainText('COMEP — Conselho de Ministros Evangélicos de Parauapebas')
  await expect(rodape).toContainText('Associação civil de natureza religiosa, sem fins lucrativos')
  await expect(rodape).not.toContainText('CNPJ')
  await expect(page.getByRole('heading', { name: 'Fale com o COMEP' })).toHaveCount(0)
})

test('com os dados preenchidos, o site mostra o nome, a sigla, o contato e o CNPJ (e não o que ficou vazio)', async ({
  page,
}) => {
  await comDadosDoComep(page, {
    ...DADOS_VAZIOS,
    nome: 'Conselho Fictício de Ministros de Teste',
    sigla: 'CFMT',
    cnpj: '11222333000181',
    whatsapp: '(94) 9 0000-0000',
    email: 'secretaria@comep.exemplo',
    reunioes_mensais: 'Toda quinta-feira de teste, às 19h',
  })
  await page.goto('./')
  await expect(page.getByRole('link', { name: 'CFMT, página inicial' })).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: 'Conselho Fictício de Ministros de Teste' })).toBeVisible()

  const contato = page.getByRole('region', { name: 'Fale com o COMEP' })
  await expect(contato).toContainText('Toda quinta-feira de teste, às 19h')
  await expect(contato.getByRole('link', { name: 'secretaria@comep.exemplo' })).toHaveAttribute('href', 'mailto:secretaria@comep.exemplo')
  await expect(contato.getByText('Sede', { exact: true })).toHaveCount(0)
  await expect(contato.getByText('Telefone', { exact: true })).toHaveCount(0)

  const rodape = page.getByRole('contentinfo')
  await expect(rodape).toContainText('CFMT — Conselho Fictício de Ministros de Teste')
  await expect(rodape).toContainText('WhatsApp (94) 9 0000-0000 · secretaria@comep.exemplo')
  await expect(rodape).toContainText('CNPJ 11.222.333/0001-81')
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
