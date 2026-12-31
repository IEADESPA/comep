// Administração › Configurações em cartões (configuracoes-2, 32.2, rodada 38, aprovada em 27/11/2026).
// O início com um cartão por assunto, cada cartão abre a sua página; os Dados do COMEP com a prévia do rodapé do site
// (no computador); As listas com quantos usam cada item (no celular, uma lista de cada vez); o Pagamentos (#182).
// Quem não muda vê sem os botões (a tesouraria, nos dados do COMEP e nas listas). Este spec NÃO grava nada no banco:
// o que grava (os bairros, os valores, os dados do site) está em configuracoes.spec.ts.
// Usa só os usuários FICTÍCIOS do banco de teste.
import { expect, test, type Locator, type Page } from './base'
import { arquivoDaSessao, noCelular } from './ajuda'

const CARTOES = [
  { titulo: 'Dados do COMEP', caminho: '/configuracoes/dados' },
  { titulo: 'Pagamentos', caminho: '/configuracoes/pagamentos' },
  { titulo: 'Carga inicial dos associados', caminho: '/configuracoes/carga-inicial' },
  { titulo: 'As listas', caminho: '/configuracoes/listas' },
  { titulo: 'Mensalidade e vencimentos', caminho: '/configuracoes/mensalidade' },
  { titulo: 'Regras do estatuto', caminho: '/configuracoes/regras' },
  { titulo: 'Assembleias e reuniões', caminho: '/configuracoes/assembleias' },
  { titulo: 'Contas e categorias do caixa', caminho: '/configuracoes/caixa' },
] as const

const cartoes = (page: Page) => page.getByRole('list', { name: 'Partes das configurações' })

/** Volta ao início das Configurações: no computador, pela trilha do alto não dá (é texto); vai pelo endereço. */
async function voltarAoInicio(page: Page) {
  if (noCelular(page)) await page.getByRole('link', { name: 'Voltar para Configurações' }).click()
  else await page.goto('configuracoes')
  await expect(page.getByRole('heading', { level: 1, name: 'Configurações', exact: true })).toBeVisible()
}

test.describe('a presidência', () => {
  test.use({ storageState: arquivoDaSessao('presidencia') })

  test('o início em cartões: cada cartão abre a sua página, com o nome no alto e no fim da trilha', async ({ page }) => {
    await page.goto('configuracoes')
    await expect(page.getByRole('heading', { level: 1, name: 'Configurações', exact: true })).toBeVisible()
    await expect(cartoes(page).getByRole('link')).toHaveCount(CARTOES.length)

    for (const { titulo, caminho } of CARTOES) {
      await cartoes(page).getByRole('link', { name: new RegExp(`^${titulo}`) }).click()
      await expect(page).toHaveURL(new RegExp(`${caminho}$`))
      // só o Pagamentos tem um complemento, e só no computador ("Pagamentos: os dados para pagar")
      await expect(page.getByRole('heading', { level: 1, name: new RegExp(`^${titulo}(: os dados para pagar)?$`) })).toBeVisible()
      if (!noCelular(page)) {
        await expect(page.locator('.topo-trilha')).toHaveText(`Início › Administração › Configurações › ${titulo}`)
      }
      await voltarAoInicio(page)
      // a trilha volta a acabar em "Configurações" (a página tira o seu nome ao sair)
      if (!noCelular(page)) await expect(page.locator('.topo-trilha')).toHaveText('Início › Administração › Configurações')
    }
  })

  test('Pagamentos: a prévia acompanha o que se escreve, e a chave errada não é gravada (#182)', async ({ page }) => {
    const gravacoes: string[] = []
    page.on('request', (r) => {
      if (r.url().includes('/rest/v1/dados_pagamento') && r.method() !== 'GET') gravacoes.push(r.method())
    })
    await page.goto('configuracoes/pagamentos')
    const form = page.getByRole('form', { name: 'Os dados para pagar' })
    await form.getByRole('button', { name: 'CNPJ' }).click()
    await form.getByLabel('A chave', { exact: true }).fill('11222333000181')
    await form.getByLabel('Em nome de').fill('COMEP fictício')
    const previa = page.getByRole('region', { name: 'Como o ministro vê' })
    if (noCelular(page)) await expect(previa).toBeHidden()
    else await expect(previa).toContainText('A chave (CNPJ)11.222.333/0001-81')
    await form.getByLabel('A chave', { exact: true }).fill('11222333000182')
    await form.getByRole('button', { name: 'Salvar' }).click()
    await expect(form.getByRole('alert')).toContainText('Esta chave não é um CNPJ válido.')
    expect(gravacoes).toEqual([])
  })

  test('Dados do COMEP: o nome e a sigla; no computador, a prévia do rodapé muda enquanto escreve (sem salvar)', async ({
    page,
  }) => {
    await page.goto('configuracoes/dados')
    const form = page.getByRole('form', { name: 'Dados do COMEP' })
    await expect(form.getByLabel('Nome', { exact: true })).not.toHaveValue('')
    await expect(form.getByLabel('Sigla')).not.toHaveValue('')
    await expect(form.getByText('O logotipo')).toBeVisible()
    await expect(form.getByText('Em breve', { exact: true })).toBeVisible()
    // o telefone e o Facebook saíram da tela (as colunas ficam no banco)
    await expect(form.getByLabel('Telefone')).toHaveCount(0)
    await expect(form.getByLabel('Facebook')).toHaveCount(0)

    const previa = page.getByRole('group', { name: 'Como aparece no rodapé do site' })
    if (noCelular(page)) {
      await expect(previa).toBeHidden()
      // a ordem do desenho do celular: os campos, o logotipo e, no fim, o Salvar; sem a nota
      await expect(form.getByText(/^O que estiver vazio não aparece no site/)).toBeHidden()
      const topo = async (l: Locator) => (await l.boundingBox())?.y ?? Number.NaN
      const reuniao = await topo(form.getByLabel('A reunião mensal'))
      const logotipo = await topo(form.getByText('O logotipo', { exact: true }))
      const salvar = await topo(form.getByRole('button', { name: 'Salvar', exact: true }))
      expect(reuniao, 'o logotipo vem depois dos campos').toBeLessThan(logotipo)
      expect(logotipo, 'o Salvar vem depois do logotipo').toBeLessThan(salvar)
      // os campos sozinhos na linha ocupam a largura toda, como no desenho (antes, o Nome ficava cortado, com meia largura)
      const largura = async (l: Locator) => (await l.boundingBox())?.width ?? Number.NaN
      const doFormulario = await largura(form)
      for (const rotulo of ['Nome', 'Endereço da sede', 'A reunião mensal']) {
        const campo = await largura(form.getByLabel(rotulo, { exact: true }))
        expect(Math.abs(doFormulario - campo), `o campo "${rotulo}" tem ${campo}px; o formulário, ${doFormulario}px`).toBeLessThanOrEqual(2)
      }
      return
    }
    await form.getByLabel('Sigla').fill('PREVIA')
    await expect(previa).toContainText('PREVIA')
    await form.getByLabel('A reunião mensal').fill('Toda quinta de teste, às 19h')
    await expect(previa).toContainText('Toda quinta de teste, às 19h')
    // nada foi salvo: ao abrir de novo, volta o que estava no banco
    await page.reload()
    await expect(form.getByLabel('Sigla')).not.toHaveValue('PREVIA')
  })

  test('As listas: quantos usam cada item; no celular, uma lista de cada vez', async ({ page }) => {
    await page.goto('configuracoes/listas')
    const titulos = page.getByRole('region', { name: 'Títulos de ministro', exact: true })
    const bairros = page.getByRole('region', { name: 'Bairros', exact: true })
    await expect(titulos.getByRole('list', { name: 'Títulos de ministro' }).getByRole('listitem').first()).toContainText(
      /\d+ ministros?|nenhum ministro/,
    )
    if (!noCelular(page)) {
      await expect(bairros).toBeVisible()
      await expect(page.getByRole('region', { name: 'Para que servem' })).toBeVisible()
      return
    }
    await expect(bairros).toBeHidden()
    const qual = page.getByRole('group', { name: 'Qual lista' })
    await qual.getByRole('button', { name: 'Bairros' }).click()
    await expect(qual.getByRole('button', { name: 'Bairros' })).toHaveAttribute('aria-pressed', 'true')
    await expect(bairros).toBeVisible()
    await expect(titulos).toBeHidden()
    await expect(bairros.getByRole('list', { name: 'Bairros' }).getByRole('listitem').first()).toContainText(
      /\d+ igrejas?|nenhuma igreja/,
    )
  })

  test('os dados do COMEP não chegam: o início e a reunião mensal avisam, com o "Tentar de novo" (#179)', { tag: '@so-computador' }, async ({ page }) => {
    const dados = '**/rest/v1/dados_comep*'
    const main = page.getByRole('main')
    for (const [caminho, aviso] of [
      ['configuracoes', 'Não carregou: os dados do COMEP. Falha simulada no teste.'],
      ['configuracoes/assembleias', 'Falha simulada no teste.'],
    ]) {
      await page.route(dados, (rota) => rota.fulfill({ status: 400, json: { code: 'P0001', message: 'Falha simulada no teste.' } }))
      await page.goto(caminho)
      await expect(main.getByRole('alert')).toContainText(aviso)
      if (caminho === 'configuracoes') await expect(cartoes(page).getByRole('link')).toHaveCount(CARTOES.length)
      else await expect(main).not.toContainText('Ainda não escrita.')
      await page.unroute(dados)
      await main.getByRole('button', { name: 'Tentar de novo' }).click()
      await expect(main.getByRole('alert')).toHaveCount(0)
    }
    await expect(main).toContainText('O dia e o horário aparecem no site')
  })

  test('Regras do estatuto: o número apagado fica vazio e não é gravado (#179)', { tag: '@so-computador' }, async ({ page }) => {
    const gravacoes: string[] = []
    page.on('request', (r) => {
      if (r.url().includes('/rest/v1/config_assembleias') && r.method() !== 'GET') gravacoes.push(r.method())
    })
    await page.goto('configuracoes/regras')
    const mandato = page.getByLabel(/^Mandato da diretoria/)
    await mandato.fill('')
    await expect(mandato).toHaveValue('')
    await page.getByRole('button', { name: 'Salvar as regras' }).click()
    // o navegador pede para preencher, no próprio campo
    await expect(mandato).toBeFocused()
    expect(gravacoes).toEqual([])
  })

  test('no celular, nenhuma página das Configurações passa da largura da tela', async ({ page }) => {
    test.skip(!noCelular(page), 'só no celular')
    for (const caminho of ['/configuracoes', ...CARTOES.map((c) => c.caminho)]) {
      await page.goto(caminho.slice(1))
      await page.waitForLoadState('networkidle')
      const sobra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)
      expect(sobra, `a tela "${caminho}" passou ${sobra}px da largura`).toBeLessThanOrEqual(0)
    }
  })
})

test.describe('a tesouraria', () => {
  test.use({ storageState: arquivoDaSessao('tesouraria') })

  test('vê os dados do COMEP e as listas sem os botões de mudar; o caixa abre', { tag: '@so-computador' }, async ({ page }) => {
    await page.goto('configuracoes')
    await expect(cartoes(page).getByRole('link', { name: /^Contas e categorias do caixa/ })).toBeVisible()

    await page.goto('configuracoes/dados')
    const form = page.getByRole('form', { name: 'Dados do COMEP' })
    await expect(form.getByLabel('Nome', { exact: true })).toBeDisabled()
    await expect(form.getByRole('button', { name: 'Salvar' })).toHaveCount(0)
    await expect(form).toContainText('Só a secretaria, a presidência e o administrador técnico mudam estes dados.')

    await page.goto('configuracoes/listas')
    await expect(page.getByRole('button', { name: /^Novo em / })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Mudar / })).toHaveCount(0)

    await page.goto('configuracoes/caixa')
    await expect(page.getByRole('heading', { name: 'Sem acesso' })).toHaveCount(0)
    await expect(page.getByRole('heading', { level: 1, name: 'Contas e categorias do caixa' })).toBeVisible()
  })
})
