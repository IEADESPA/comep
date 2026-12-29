// Portal do membro: login e "cada um vê só o que lhe cabe", com usuários fictícios do banco de teste.
// A proteção real dos dados está no banco (testes/banco/); aqui se confere o que cada perfil enxerga.
import { expect, test } from './base'
import { USUARIOS, abrirMenu, abrirModulos, arquivoDaSessao, entrar, nomeDaFuncao, preencherLogin, saudacao, sair } from './ajuda'
import { emBreve } from '../../src/componentes/menu'

test('senha errada mostra uma mensagem clara', async ({ page }) => {
  await preencherLogin(page, USUARIOS.presidencia.email, 'senha-errada-de-proposito')
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha incorretos.')
  await expect(page).toHaveURL(/\/entrar$/)
})

test.describe('presidência', () => {
  test('entra, vê todos os módulos, abre um módulo (a coluna vira o menu dele) e sai', async ({ page }, info) => {
    await entrar(page, USUARIOS.presidencia)
    await expect(page.getByRole('heading', { name: saudacao('Presidência'), level: 1 })).toBeVisible()
    await expect(page.getByRole('list', { name: 'Seus perfis' })).toContainText('Presidência')
    await expect(page.getByRole('heading', { name: 'Precisa de você' })).toBeVisible()

    const modulos = await abrirModulos(page)
    for (const item of ['Inscrições', 'Ministros', 'Igrejas', 'Financeiro', 'Perfis de acesso', 'Auditoria']) {
      await expect(modulos.getByRole('link', { name: item, exact: true })).toBeVisible()
    }

    await modulos.getByRole('link', { name: 'Ministros', exact: true }).click()
    await expect(page).toHaveURL(/\/ministros$/)
    await expect(page.getByRole('heading', { name: 'Ministros', level: 1 })).toBeVisible()
    // o menu do módulo: Início para voltar, as funções do módulo e Meu perfil
    // (no celular, o Menu de cima continua curto: Início, Módulos, Avisos e Meu perfil)
    const menu = await abrirMenu(page)
    const doMenu =
      info.project.name === 'celular'
        ? ['Início', 'Módulos', 'Meu perfil']
        : ['Início', 'Ministros', 'Pedidos de associação', 'Correções pedidas', 'Cadastrar ministro', 'Meu perfil']
    for (const item of doMenu) {
      await expect(menu.getByRole('link', { name: nomeDaFuncao(item) })).toBeVisible()
    }
    await page.keyboard.press('Escape')
    await expect(menu.getByRole('link', { name: 'Financeiro', exact: true })).toHaveCount(0)

    // A Fase 5 completou os módulos: eventos, comissões, mural e o painel da presidência
    const completo = await abrirModulos(page)
    for (const item of ['Eventos e projetos', 'Comissões', 'Mural de avisos', 'Painel da presidência']) {
      await expect(completo.getByRole('link', { name: item, exact: true })).toBeVisible()
    }
    await completo.getByRole('link', { name: 'Eventos e projetos', exact: true }).click()
    // enquanto o módulo não entrou no sistema, o clique abre a página "Em breve" (em-breve-2)
    await expect(page.getByRole('heading', { name: emBreve('/eventos') ? 'Em breve' : 'Eventos e projetos', level: 1 })).toBeVisible()

    await sair(page)
    await expect(page).toHaveURL(/\/entrar$/)
  })
})

test.describe('presidência, com uma busca que falha', () => {
  test.use({ storageState: arquivoDaSessao('presidencia') })

  test('o Início diz o que não carregou e mostra o resto; o "Tentar de novo" completa (#179)', { tag: '@so-computador' }, async ({ page }) => {
    const trocas = '**/rest/v1/pedidos_troca_igreja*'
    await page.route(trocas, (rota) => rota.fulfill({ status: 400, json: { code: 'P0001', message: 'Falha simulada no teste.' } }))
    await page.goto('painel')
    const bloco = page.getByRole('region', { name: 'Precisa de você' })
    await expect(bloco.getByRole('alert')).toContainText('Não carregou: os pedidos de troca de igreja. Falha simulada no teste.')
    await expect(bloco).not.toContainText('Nada esperando por você agora.')
    await page.unroute(trocas)
    await bloco.getByRole('button', { name: 'Tentar de novo' }).click()
    await expect(bloco.getByRole('alert')).toHaveCount(0)
  })
})

test.describe('ministro', () => {
  test.use({ storageState: arquivoDaSessao('ministro') })

  test('vê só os módulos de ministro', async ({ page }) => {
    await page.goto('painel')
    await expect(page.getByRole('heading', { name: saudacao('Ministro'), level: 1 })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Para você' })).toBeVisible()

    const menu = await abrirMenu(page)
    await expect(menu.getByRole('link', { name: 'Meu perfil', exact: true })).toBeVisible()

    const modulos = await abrirModulos(page)
    await expect(modulos.getByRole('link', { name: 'Minhas mensalidades', exact: true })).toBeVisible()
    await expect(modulos.getByRole('link', { name: 'Minha credencial', exact: true })).toBeVisible()
    for (const item of ['Inscrições', 'Ministros', 'Credenciais', 'Financeiro', 'Perfis de acesso', 'Auditoria', 'Minha igreja']) {
      await expect(modulos.getByRole('link', { name: item, exact: true })).toHaveCount(0)
    }
  })

  test('não abre as áreas da diretoria nem digitando o endereço', { tag: '@so-computador' }, async ({ page }) => {
    for (const area of [
      'auditoria',
      'acessos',
      'ministros',
      'ministros/novo',
      'igrejas',
      'igrejas/nova',
      'inscricoes',
      'configuracoes',
      'minha-igreja',
      'financeiro',
    ]) {
      await page.goto(area)
      await expect(page.getByRole('heading', { name: 'Sem acesso' }), area).toBeVisible()
    }
  })

  test('o Início abre a credencial já com o QR Code grande (D-02)', async ({ page }) => {
    test.skip(emBreve('/minha-credencial'), 'Minha credencial: "Em breve" no lançamento (src/componentes/menu.ts)')
    await page.goto('painel')
    await page.getByRole('link', { name: 'Mostrar o QR Code' }).click()
    await expect(page).toHaveURL(/\/minha-credencial\?qr=1$/)
    await expect(page.getByRole('dialog', { name: 'QR Code da credencial' })).toBeVisible()
  })

  test('Privacidade: "quem mexeu nos meus dados", com a frase completa, junta as linhas iguais do mesmo dia (D-13; rodada 36)', async ({
    page,
  }) => {
    await page.goto('meu-perfil/privacidade')
    const quemMexeu = page.getByRole('region', { name: 'Quem mexeu nos meus dados' })
    await expect(quemMexeu).toBeVisible()
    await expect(quemMexeu.getByRole('link', { name: 'Algo errado? Pedir correção' })).toHaveAttribute('href', /\/meu-perfil\/correcoes$/)
    await expect(quemMexeu).toContainText('Os últimos 90 dias. Cada mudança feita pela igreja também chega no sino.')
    // o ministro fictício tem as mensalidades registradas de uma vez (enquanto estiverem nos últimos 90 dias)
    const lista = page.getByRole('list', { name: 'Quem mexeu nos meus dados' })
    if ((await lista.count()) > 0) {
      const linhas = await lista.getByRole('listitem').allInnerTexts()
      expect(new Set(linhas).size).toBe(linhas.length)
    }
  })
})

test.describe('pessoa sem perfil', () => {
  test.use({ storageState: arquivoDaSessao('semPerfil') })

  test('entra, é avisada e vê o caminho para o pedido de associação', async ({ page }) => {
    await page.goto('painel')
    // o Início de quem pediu (rodada 38, 13.10): o cartão do pedido e, do lado, "Enquanto isso"
    await expect(page.getByRole('heading', { name: 'O seu pedido de associação' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Enquanto isso' })).toBeVisible()
    await expect(page.getByRole('link', { name: /^(Fazer|Ver) o meu pedido/ })).toBeVisible()
    const menu = await abrirMenu(page)
    await expect(menu.getByRole('link', { name: 'Financeiro', exact: true })).toHaveCount(0)
    await expect(menu.getByRole('link', { name: 'Meu pedido', exact: true })).toBeVisible()
  })

  test('Meus dados não manda pedir correção na aba Correções, que ela não tem (D-01)', { tag: '@so-computador' }, async ({ page }) => {
    await page.goto('meu-perfil')
    await page.getByRole('button', { name: 'Mudar os meus dados' }).click()
    await expect(page.getByText('Pela LGPD, você pode ver e corrigir os seus dados aqui.', { exact: true })).toBeVisible()
    await expect(page.getByRole('link', { name: 'Correções' })).toHaveCount(0)
  })
})
