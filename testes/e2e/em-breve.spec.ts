// O "Em breve" do lançamento de 03/12/2026 (em-breve-2, rodada 38, aprovada pelo presidente em 27/11/2026).
//   * o menu e o Início mostram todos os módulos, sem marca; o módulo que ainda não entrou abre só a página "Em breve"
//     (o ícone e o nome do módulo, "Em breve", a frase e a volta ao Início), também para quem digita o endereço;
//   * a parte de uma tela pronta que ainda não chegou: a digital, em Meu perfil › Segurança;
//   * o site: a diretoria ainda não registrada no sistema.
// Só lê o banco de teste (nada se grava). Quem decide o que está pronto é o campo `pronto` de src/componentes/menu.ts.
import { expect, test } from './base'
import { emBreve } from '../../src/componentes/menu'
import { abrirMenu, abrirModulos, arquivoDaSessao, noCelular } from './ajuda'

const FRASE = 'Esta parte do sistema está sendo preparada e chega numa próxima atualização.'

test.describe('ministro', () => {
  test.use({ storageState: arquivoDaSessao('ministro') })

  test('o módulo que ainda não entrou: o menu normal, a página "Em breve" e a volta ao Início', async ({ page }) => {
    test.skip(!emBreve('/assembleias'), 'as Assembleias já entraram: troque por um módulo que ainda está "Em breve"')
    const modulos = await abrirModulos(page)
    // no menu, igual aos outros: sem rótulo nenhum
    await expect(modulos).not.toContainText(/em breve/i)
    await modulos.getByRole('link', { name: 'Assembleias', exact: true }).click()
    await expect(page).toHaveURL(/\/assembleias$/)

    const pagina = page.getByRole('region', { name: 'Assembleias: em breve' })
    await expect(pagina.getByRole('heading', { name: 'Em breve', level: 1 })).toBeVisible()
    await expect(pagina).toContainText('Assembleias')
    await expect(pagina).toContainText(FRASE)

    // o menu continua o curto (Início, o módulo e Meu perfil), sem as funções do módulo
    if (noCelular(page)) {
      await expect(page.getByRole('button', { name: /^Funções do módulo/ })).toHaveCount(0)
    } else {
      const menu = await abrirMenu(page)
      for (const item of ['Início', 'Assembleias', 'Meu perfil']) await expect(menu.getByRole('link', { name: item, exact: true })).toBeVisible()
      await expect(menu.getByRole('link', { name: /^Pedidos de AGE/ })).toHaveCount(0)
      await expect(page.locator('.topo-trilha')).toHaveText('Início › Assembleias')
    }

    await pagina.getByRole('link', { name: 'Voltar ao Início' }).click()
    await expect(page).toHaveURL(/\/painel$/)
  })

  test('quem digita o endereço de uma tela de dentro também cai no "Em breve"', { tag: '@so-computador' }, async ({ page }) => {
    const enderecos = [
      ['assembleias/pedidos', 'Assembleias'],
      ['minha-credencial?qr=1', 'Minha credencial'],
      ['educacao', 'Educação'],
    ].filter(([endereco]) => emBreve(`/${endereco}`))
    test.skip(enderecos.length === 0, 'esses módulos já entraram')
    for (const [endereco, modulo] of enderecos) {
      await page.goto(endereco)
      await expect(page.getByRole('region', { name: `${modulo}: em breve` }).getByRole('heading', { name: 'Em breve', level: 1 }), endereco).toBeVisible()
    }
  })

  test('o módulo "em breve" de outro perfil continua "Sem acesso"', { tag: '@so-computador' }, async ({ page }) => {
    for (const endereco of ['painel-presidencia', 'relatorios', 'credenciais']) {
      await page.goto(endereco)
      await expect(page.getByRole('heading', { name: 'Sem acesso' }), endereco).toBeVisible()
      await expect(page.getByRole('heading', { name: 'Em breve' }), endereco).toHaveCount(0)
    }
  })

  test('Meu perfil › Segurança: a digital "Em breve" e os aparelhos em que entrou', async ({ page }) => {
    await page.goto('meu-perfil/seguranca')
    const digital = page.getByRole('region', { name: 'A digital: em breve' })
    await expect(digital.getByRole('heading', { name: 'Em breve', level: 2 })).toBeVisible()
    await expect(digital).toContainText('Entrar com a digital chega numa próxima atualização. Por enquanto, entre com o seu e-mail e a sua senha.')
    const aparelhos = page.getByRole('region', { name: 'Os aparelhos em que você entrou' })
    await expect(aparelhos).toContainText(noCelular(page) ? 'Este celular' : 'Este computador')
    await expect(aparelhos).toContainText(/entrou em \d\d\/\d\d\/\d{4}, às \d{1,2}h/)
    const sair = aparelhos.getByRole('button', { name: 'Sair de todos os outros aparelhos' })
    await expect(sair).toBeVisible()
    // como no desenho: o botão do tamanho do texto, à esquerda (não a largura inteira do cartão)
    const [botao, cartao] = [await sair.boundingBox(), await aparelhos.boundingBox()]
    expect(botao !== null && cartao !== null && botao.width < cartao.width - 60, 'o botão "Sair de todos" ocupa o cartão inteiro').toBe(true)
    // a troca da senha continua na aba
    await expect(page.getByLabel('Senha atual')).toBeVisible()
  })
})

test.describe('presidência', () => {
  test.use({ storageState: arquivoDaSessao('presidencia') })

  test('Relatórios, Comunicação, Educação e Assessoria aparecem nos módulos e abrem o "Em breve"', async ({ page }) => {
    const modulos = await abrirModulos(page)
    for (const nome of ['Relatórios', 'Comunicação', 'Educação', 'Assessoria']) {
      await expect(modulos.getByRole('link', { name: nome, exact: true })).toBeVisible()
    }
    await modulos.getByRole('link', { name: 'Relatórios', exact: true }).click()
    await expect(page).toHaveURL(/\/relatorios$/)
    await expect(page.getByRole('region', { name: 'Relatórios: em breve' })).toContainText(FRASE)
  })
})

test('o site: a diretoria ainda não registrada aparece "Em breve", com o WhatsApp da secretaria', async ({ page }) => {
  // a diretoria fictícia do banco de teste fica de fora (como no lançamento, antes de alguém registrar os mandatos), e o
  // WhatsApp do COMEP é um número fictício
  await page.route('**/rest/v1/rpc/diretoria_publica*', (rota) => rota.fulfill({ json: [] }))
  await page.route('**/rest/v1/dados_comep*', async (rota) => {
    const resposta = await rota.fetch()
    const dados = (await resposta.json()) as Record<string, unknown>
    await rota.fulfill({ response: resposta, json: { ...dados, whatsapp: '(94) 99999-0000' } })
  })
  await page.goto('diretoria-do-comep')
  await expect(page.getByRole('heading', { name: 'Diretoria e Conselho Fiscal', level: 1 })).toBeVisible()
  await expect(page.getByText('Quem conduz o COMEP no mandato atual.')).toBeVisible()
  const cartao = page.getByRole('region', { name: 'A diretoria do COMEP: em breve' })
  await expect(cartao.getByRole('heading', { name: 'Em breve', level: 2 })).toBeVisible()
  await expect(cartao).toContainText('Os nomes da diretoria e do Conselho Fiscal aparecem aqui em breve.')
  await expect(cartao.getByRole('link', { name: 'Falar com a secretaria pelo WhatsApp' })).toHaveAttribute('href', 'https://wa.me/5594999990000')
})
