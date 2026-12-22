// "Tenho um código" (#112, telas 13.13 a 13.17): a secretaria acha a conta que a pessoa abriu pelo site, confere e manda o
// código; a pessoa digita, e a conta passa a abrir a ficha. O mesmo código usado ao mesmo tempo na tela e pela API, no banco
// de verdade, é o que o PGlite não prova (uma conexão só). As regras, uma por uma, estão em testes/banco/codigo_ligado.test.ts,
// e os estados de cada tela em testes/unidade/tenhoUmCodigo.test.ts.
import { expect, test, type Page } from '@playwright/test'
import {
  abrirAbaDaFicha,
  abrirFichaDoMinistro,
  aceitarTermoSeAparecer,
  arquivarAssociadoSeAberto,
  arquivoDaSessao,
  cadastrarMinistro,
  comLimpeza,
  guardarSessao,
  sufixoUnico,
  telefoneAleatorio,
  trocarPara,
} from './ajuda'

test.use({ storageState: arquivoDaSessao('presidencia') })

/** Chama uma função do banco com o login que está nesta aba. */
async function comoQuemEstaNaAba(page: Page) {
  const [pedido] = await Promise.all([page.waitForRequest(/\/rest\/v1\//), page.goto('painel')])
  const { apikey, authorization } = await pedido.allHeaders()
  const base = pedido.url().replace(/\/rest\/v1\/.*$/, '/rest/v1/rpc/')
  return async (funcao: string, dados: Record<string, unknown>) => {
    const r = await page.request.post(base + funcao, { headers: { apikey, authorization }, data: dados })
    expect(r.ok(), `${funcao}: ${r.status()}`).toBe(true)
    return r.json()
  }
}

test('a secretaria liga a conta e manda o código; ele só vale nela, e a conta passa a abrir a ficha', async ({ page }, info) => {
  test.setTimeout(300_000)
  const nome = `Associado Código E2E ${sufixoUnico(info.project.name)}`
  const telefone = telefoneAleatorio()

  async function abrirConta(quem: string, email: string) {
    await trocarPara(page, null)
    await page.goto('associar')
    await page.getByRole('link', { name: 'Fazer meu pedido' }).click()
    await page.getByLabel('Nome completo').fill(quem)
    await page.getByLabel('E-mail').fill(email)
    await page.getByLabel('Crie uma senha').fill('SenhaCodigo2026')
    await page.getByLabel('Repita a senha').fill('SenhaCodigo2026')
    await page.getByRole('button', { name: 'Criar acesso e continuar' }).click()
    await expect(page).toHaveURL(/\/meu-pedido$/)
    return guardarSessao(page)
  }
  /** A secretaria confere e recebe o código: a conta só tem o nome igual ao da ficha. */
  async function gerarCodigo(email: string): Promise<string> {
    await trocarPara(page, 'presidencia')
    await abrirFichaDoMinistro(page, nome)
    await abrirAbaDaFicha(page, 'Acesso')
    await page.getByRole('link', { name: `Conferir os dados da conta ${email}` }).click()
    await expect(page.getByRole('heading', { name: 'É a mesma pessoa?', level: 1 })).toBeVisible()
    await expect(page.getByRole('heading', { name: /^Só o nome é igual/ })).toBeVisible()
    // sem a confirmação, não sai código (P8)
    await expect(page.getByRole('button', { name: 'Ligar e gerar o código · falta confirmar' })).toBeDisabled()
    await page.getByRole('checkbox', { name: /^Falei com Associado/ }).check()
    await page.getByRole('button', { name: 'Ligar e gerar o código', exact: true }).click()
    // o código vai para o telefone da ficha
    await expect(page.getByRole('link', { name: 'Enviar pelo WhatsApp' })).toHaveAttribute('href', new RegExp(`wa\\.me/55${telefone.replace(/\D/g, '')}`))
    const codigo = (await page.locator('.codigo').textContent())?.trim() ?? ''
    expect(codigo).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/)
    return codigo
  }
  async function digitar(codigo: string) {
    await page.goto('tenho-um-codigo')
    await page.getByLabel('O seu código').fill(codigo)
    await page.getByRole('button', { name: 'Usar o código' }).click()
  }

  await comLimpeza(
    page,
    async () => {
      await cadastrarMinistro(page, { nome, telefone, igreja: 'Igreja Fictícia A (teste)' })
      const marca = sufixoUnico(info.project.name)
      const outra = await abrirConta(`Outra Conta ${marca}`, `outra.${marca}@example.com`)
      const email = `codigo.${marca}@example.com`
      const dona = await abrirConta(nome, email)

      // 1. A secretaria liga, vê a linha do tempo "Esperando" e desiste: o código não vale mais, nem na conta certa
      const cancelado = await gerarCodigo(email)
      await page.getByRole('link', { name: /Acesso$/ }).first().click()
      await expect(page.getByText('Esperando', { exact: true })).toBeVisible()
      await expect(page.getByText(/^Falta Associado digitar o código$/)).toBeVisible()
      await page.getByRole('link', { name: 'Desistir desta ligação' }).click()
      await page.getByRole('button', { name: 'Sim, desistir' }).click()
      await expect(page.getByText(/^Você desistiu desta ligação\./)).toBeVisible()
      await trocarPara(page, dona)
      await digitar(cancelado)
      await expect(page.getByText('Este código não vale.')).toBeVisible()

      // 2. Liga de novo. O código repassado não serve na conta de outra pessoa: a mesma resposta
      const codigo = await gerarCodigo(email)
      await trocarPara(page, outra)
      await digitar(codigo)
      await expect(page.getByText('Este código não vale.')).toBeVisible()

      // 3. A dona entra pelo cartão do Início. Ao mesmo tempo, outra aba usa o mesmo código: as duas recebem a mesma resposta
      await trocarPara(page, dona)
      const outraAba = await comoQuemEstaNaAba(page)
      await page.getByRole('link', { name: 'Tenho um código' }).click()
      await page.getByLabel('O seu código').fill(codigo.toLowerCase().replaceAll('-', ''))
      await expect(page.getByLabel('O seu código')).toHaveValue(codigo)
      const [resposta] = await Promise.all([outraAba('usar_codigo_ligado', { p_codigo: codigo }), page.getByRole('button', { name: 'Usar o código' }).click()])
      expect(resposta).toMatchObject({ situacao: 'ligada', nome, pedido: false })
      await expect(page).toHaveURL(/\/painel$/)
      await aceitarTermoSeAparecer(page)
      await expect(page.getByText(/^Pronto, Associado! Esta conta agora abre a sua ficha, nº \d+\.$/)).toBeVisible()
      await expect(page.getByRole('list', { name: 'Seus perfis' })).toContainText('Ministro')

      // 4. A ficha mostra a conta ligada e o cadastro arquivado, só para consulta
      await trocarPara(page, 'presidencia')
      await abrirFichaDoMinistro(page, nome)
      await abrirAbaDaFicha(page, 'Acesso')
      await expect(page.getByText('Ligada', { exact: true })).toBeVisible()
      await page.getByRole('link', { name: 'Ver o cadastro arquivado' }).click()
      await expect(page.getByText('Só para consulta.')).toBeVisible()
      await expect(page.getByText(`${email} (passou para a ficha)`)).toBeVisible()
    },
    () => arquivarAssociadoSeAberto(page, nome),
  )
})
