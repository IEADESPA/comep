// Telas novas, parte 13 (Fase 5.5): o termo de uso de dados (LGPD). O primeiro acesso de um associado fictício: logo
// depois de criar a senha, o termo aparece na tela inteira (o resumo em 9 pontos, o dado sensível, o opcional e o
// aceite); "Agora não" deixa entrar por 7 dias e pergunta de novo no próximo acesso; depois do prazo (simulado na
// resposta do banco), só "Aceitar" ou "Sair do sistema"; aceito, fica em Meu perfil › Privacidade. Rodada 38
// (termo-lgpd-3): retirar o consentimento é o pedido de desligamento e exclusão, que a secretaria (aqui, a presidência
// fictícia) vê com o prazo de 15 dias. Portão de 28/11/2026: ela primeiro escolhe (atender ou "a pessoa desistiu");
// atender mostra o que acontece, sem volta, e pede a confirmação. Aqui ela olha a confirmação sem confirmar e fecha o
// pedido como "A pessoa desistiu", para não deixar pedido aberto nem desligar ninguém no banco de teste. A secretaria vê
// as versões e quem aceitou. Também: "Baixar os meus dados (PDF)" (#98) e Meu perfil › Segurança.
import { expect, test, type Page } from './base'
import { arquivarAssociadoDeTeste, arquivoDaSessao, cadastrarMinistro, abrirAbaDaFicha, mensagemNaTela, sufixoUnico, trocarPara } from './ajuda'

test.use({ storageState: arquivoDaSessao('presidencia') })

const PREFIXO = 'Associado Termo E2E'

/**
 * Arquiva os associados "Associado Termo E2E …" que sobraram de uma rodada cortada no meio (antes do `finally`). Os
 * testes rodam um de cada vez (workers: 1), então nenhum outro teste está usando esses cadastros.
 */
async function arquivarSobrasDeRodadasAnteriores(page: Page) {
  await page.goto(`ministros?busca=${encodeURIComponent(PREFIXO)}`)
  const lista = page.getByRole('list', { name: 'Ministros' })
  await expect(lista.or(page.getByText('Nenhum ministro encontrado.')).first()).toBeVisible()
  const sobras = (await lista.locator('strong').allTextContents()).filter((n) => n.startsWith(PREFIXO)).slice(0, 10)
  for (const sobra of sobras) await arquivarAssociadoDeTeste(page, sobra)
}

/**
 * "Baixar os meus dados (PDF)" (#98): abre a janela de imprimir (aqui, trocada por uma que só anota o nome do arquivo), e no
 * papel sai só a folha dos dados, com o que a pessoa tem guardado. O que entra e o que fica de fora: testes/banco/meus_dados.test.ts.
 */
async function baixarOsMeusDados(page: Page, nome: string, email: string) {
  const arquivos = () => page.evaluate(() => (window as unknown as { arquivos?: string[] }).arquivos ?? [])
  await page.evaluate(() => {
    const janela = window as unknown as { arquivos: string[] }
    janela.arquivos = []
    window.print = () => {
      janela.arquivos.push(document.title)
    }
  })
  await page.getByRole('button', { name: 'Baixar os meus dados (PDF)' }).click()
  await expect(page.getByText('O arquivo está pronto: na janela de imprimir, escolha "Salvar como PDF".')).toBeVisible()
  await expect.poll(arquivos).toEqual([expect.stringMatching(/^meus-dados-comep-\d{4}-\d\d-\d\d$/)])
  const folha = page.locator('.folha-dados')
  await expect(folha).toBeHidden()
  await page.emulateMedia({ media: 'print' })
  await expect(folha.getByRole('heading', { name: 'Os meus dados no COMEP', level: 1 })).toBeVisible()
  for (const texto of [nome, email, 'Igreja Fictícia A (teste)', 'A sua associação', 'Os seus acessos ao sistema', 'Quem mexeu nos seus dados']) await expect(folha).toContainText(texto)
  await expect(page.locator('.estrutura')).toBeHidden()
  await page.emulateMedia({ media: 'screen' })
}

test('primeiro acesso: o termo na tela inteira, "Agora não" por 7 dias, o aceite, Privacidade e retirar o consentimento', async ({ page }, info) => {
  test.setTimeout(300_000)
  await arquivarSobrasDeRodadasAnteriores(page)
  const marca = sufixoUnico(info.project.name)
  const nome = `${PREFIXO} ${marca}`
  const email = `termo.${marca}@example.com`
  const senha = 'SenhaTermo2026'

  // a presidência cadastra e gera o código de primeiro acesso
  await cadastrarMinistro(page, { nome, igreja: 'Igreja Fictícia A (teste)' })
  await abrirAbaDaFicha(page, 'Acesso')
  await page.getByRole('button', { name: 'Gerar código de primeiro acesso' }).click()
  const codigo = (await page.locator('.codigo').textContent())?.trim() ?? ''

  try {
    // o associado cria a senha: o termo aparece na tela inteira
    await trocarPara(page, null)
    await page.goto('primeiro-acesso')
    await page.getByLabel('Código de acesso').fill(codigo)
    await page.getByLabel('E-mail').fill(email)
    await page.getByLabel('Senha nova').fill(senha)
    await page.getByLabel('Repita a senha').fill(senha)
    await page.getByRole('button', { name: 'Criar a minha senha' }).click()
    const titulo = page.getByRole('heading', { name: 'O termo de uso dos seus dados', level: 1 })
    await expect(titulo).toBeVisible()
    await expect(page.getByRole('list', { name: 'O resumo do termo' }).getByRole('listitem')).toHaveCount(9)
    await expect(page.getByText('Um dado sensível: a sua fé')).toBeVisible()
    // o opcional nasce desmarcado (S4, 07/12/2026)
    await expect(page.getByRole('switch', { name: 'Receber avisos pelo WhatsApp' })).toHaveAttribute('aria-checked', 'false')
    // sem marcar o aceite (com o dado sensível), não continua
    await expect(page.getByRole('button', { name: 'Aceitar e continuar' })).toBeDisabled()

    // o termo completo abre sem sair do sistema
    await page.getByRole('link', { name: 'Ler o termo completo ›' }).click()
    await expect(page.getByRole('navigation', { name: 'As partes do termo' }).getByRole('link')).toHaveCount(10)
    await expect(page.getByText('Minuta.', { exact: true })).toBeVisible()
    await page.goBack()

    // "Agora não": diz até quando adia (7 dias, a data vem do banco) e entra no sistema
    await expect(page.locator('.termo-nota-adiar')).toContainText(/"Agora não" adia (por 7 dias: )?até \d\d\/\d\d\/\d{4}/)
    await page.getByRole('button', { name: 'Agora não' }).click()
    await expect(titulo).toHaveCount(0)
    await expect(page.locator('.estrutura')).toBeVisible()

    // depois dos 7 dias (simulado: o banco responde que o prazo terminou), o "Agora não" vira "Sair do sistema"
    const nova = await page.context().newPage()
    const meuTermo = '**/rest/v1/rpc/meu_termo*'
    await nova.route(meuTermo, async (rota) => {
      const resposta = await rota.fetch()
      const termo = (await resposta.json()) as Record<string, unknown>
      await rota.fulfill({ response: resposta, json: { ...termo, pode_adiar: false, adiar_ate: '2026-11-20' } })
    })
    // e a leitura das escolhas falha (simulado): a tela não mostra "desligado" no lugar do que está gravado (portão, B2)
    const minhaPrivacidade = '**/rest/v1/rpc/minha_privacidade*'
    await nova.route(minhaPrivacidade, (rota) => rota.fulfill({ status: 400, json: { code: 'P0001', message: 'Falha simulada no teste.' } }))
    await nova.goto('painel')
    await expect(nova.getByRole('heading', { name: 'O termo de uso dos seus dados', level: 1 })).toBeVisible()
    await expect(nova.getByRole('button', { name: 'Agora não' })).toHaveCount(0)
    await expect(nova.getByRole('button', { name: 'Sair do sistema' })).toBeVisible()
    await expect(nova.getByRole('alert').filter({ hasText: 'O prazo para adiar terminou em 20/11/2026.' })).toContainText(
      'Não quer aceitar? Fale com a secretaria: é o pedido de desligamento.',
    )
    await expect(nova.getByText('Não deu para ler as suas escolhas agora: elas ficam como estão.', { exact: false })).toBeVisible()
    await expect(nova.getByRole('switch', { name: 'Receber avisos pelo WhatsApp' })).toHaveCount(0)
    await nova.unroute(meuTermo)
    await nova.unroute(minhaPrivacidade)

    // no próximo acesso (dentro dos 7 dias), pergunta de novo; aceita sem mexer no WhatsApp, que fica desligado
    await nova.reload()
    await expect(nova.getByRole('button', { name: 'Agora não' })).toBeVisible()
    await expect(nova.getByRole('switch', { name: 'Receber avisos pelo WhatsApp' })).toHaveAttribute('aria-checked', 'false')
    await nova.getByRole('checkbox', { name: /^Li e aceito o termo de uso de dados \(versão \d+\), inclusive o uso do dado sensível/ }).check()
    await nova.getByRole('button', { name: 'Aceitar e continuar' }).click()
    await expect(nova.locator('.estrutura')).toBeVisible()

    // Meu perfil › Privacidade: o termo aceito, o aparelho e a escolha do WhatsApp
    await nova.goto('meu-perfil/privacidade')
    const aceito = nova.getByRole('region', { name: 'O termo que você aceitou' })
    await expect(aceito).toContainText(/Versão \d+, aceita em \d\d\/\d\d\/\d{4}, às \d{1,2}h/)
    await expect(nova.getByRole('switch', { name: 'Receber avisos pelo WhatsApp' })).toHaveAttribute('aria-checked', 'false')
    await baixarOsMeusDados(nova, nome, email)
    // Meu perfil › Segurança: a digital "Em breve" (em-breve-2) e o aparelho em que a pessoa entrou
    await nova.goto('meu-perfil/seguranca')
    await expect(nova.getByRole('region', { name: 'A digital: em breve' })).toContainText('Por enquanto, entre com o seu e-mail e a sua senha.')
    await expect(nova.getByRole('region', { name: 'Os aparelhos em que você entrou' })).toContainText(/entrou em \d\d\/\d\d\/\d{4}, às \d{1,2}h/)

    // retirar o consentimento (termo-lgpd-3): o pedido, sem barrar quem tem mensalidade em aberto
    await nova.goto('meu-perfil/privacidade')
    // a frase do botão diz que a retirada também pede a exclusão dos dados, como o termo promete (portão de 28/11/2026)
    await expect(
      nova.getByText('é pedir para sair do COMEP e, junto, pedir a exclusão dos seus dados: o que a lei não manda guardar é apagado.'),
    ).toBeVisible()
    await nova.getByRole('link', { name: 'Retirar o consentimento' }).click()
    await expect(nova.getByRole('heading', { name: 'Retirar o consentimento', level: 1 })).toBeVisible()
    await expect(nova.getByRole('region', { name: 'O que acontece' }).getByRole('listitem')).toHaveCount(5)
    await expect(nova.getByText('Você está em dia.').or(nova.getByText(/^Você tem R\$/)).first()).toBeVisible()
    const pedirRetirada = nova.getByRole('button', { name: 'Pedir o desligamento e a exclusão' })
    await expect(pedirRetirada).toBeDisabled()
    await nova.getByLabel('Quer dizer o motivo?').fill('Teste de ponta a ponta')
    await nova.getByRole('checkbox', { name: /^Entendi: vou sair do COMEP/ }).check()
    await pedirRetirada.click()
    await expect(nova.getByRole('status').filter({ hasText: 'Pedido mandado em' })).toContainText(/A secretaria responde até \d\d\/\d\d\/\d{4}/)
    await nova.goto('meu-perfil/privacidade')
    const pedidos = nova.getByRole('list', { name: 'Os seus pedidos' })
    await expect(pedidos).toContainText('Esperando a secretaria')
    await expect(pedidos).toContainText(/A secretaria responde até \d\d\/\d\d\/\d{4}\./)
    // a sessão do associado, para ele ver a resposta depois
    const sessaoDoAssociado = await nova.evaluate(() =>
      Object.keys(localStorage).map((name) => ({ name, value: localStorage.getItem(name) ?? '' })),
    )
    await nova.close()

    // a presidência vê o pedido com o prazo e a situação das mensalidades, e fecha como "A pessoa desistiu"
    await trocarPara(page, 'presidencia')
    await page.goto('configuracoes/termo')
    const pedido = page.getByRole('listitem', { name: `Pedido de ${nome}` })
    await expect(pedido).toContainText('Retirada do consentimento · pediu em')
    await expect(pedido).toContainText(/Responder até \d\d\/\d\d\/\d{4}/)
    await expect(pedido).toContainText('mensalidades')
    await pedido.getByRole('button', { name: 'Responder' }).click()
    await expect(pedido).toContainText('O que a pessoa escreveu: Teste de ponta a ponta')
    // primeiro a escolha: antes dela não há botão de resposta (a resposta escrita não liga nada sozinha)
    const confirmar = pedido.getByRole('button', { name: 'Confirmar o desligamento' })
    const fecharDesistiu = pedido.getByRole('button', { name: 'Fechar o pedido: a pessoa desistiu' })
    await expect(confirmar).toHaveCount(0)
    await expect(fecharDesistiu).toHaveCount(0)
    // atender mostra o que vai acontecer, com os 30 dias para voltar atrás, e o botão de perigo só liga com a resposta
    await pedido.getByRole('radio', { name: /^Atender: registrar o desligamento/ }).check()
    const semVolta = pedido.locator('.retirada-sem-volta')
    await expect(semVolta).toContainText(`${nome} sai do COMEP`)
    await expect(semVolta).toContainText('menos o de Administrador técnico')
    await expect(semVolta).toContainText('por 30 dias, ela pode mudar de ideia')
    await expect(confirmar).toBeDisabled()
    await pedido.getByLabel('Resposta').fill('Teste de ponta a ponta: fechado sem desligar.')
    await expect(confirmar).toBeEnabled()
    await expect(fecharDesistiu).toHaveCount(0)
    // a pessoa desistiu: some a confirmação, e só o botão desta escolha fica
    await pedido.getByRole('radio', { name: /^A pessoa desistiu/ }).check()
    await expect(semVolta).toHaveCount(0)
    await expect(confirmar).toHaveCount(0)
    await fecharDesistiu.click()
    await expect(mensagemNaTela(page, 'Pedido fechado: a pessoa desistiu')).toBeVisible()
    await expect(pedido).toContainText('Desistiu')

    // a pessoa vê "Você desistiu do pedido" em Meu perfil › Privacidade
    await trocarPara(page, sessaoDoAssociado)
    await page.goto('meu-perfil/privacidade')
    await expect(page.getByRole('list', { name: 'Os seus pedidos' })).toContainText('Você desistiu do pedido')
    await trocarPara(page, 'presidencia')
  } finally {
    await arquivarAssociadoDeTeste(page, nome)
  }
})

test('a secretaria vê as versões do termo e quem aceitou', async ({ page }) => {
  await page.goto('configuracoes/termo')
  await expect(page.getByRole('heading', { name: 'Termo de uso de dados', level: 1 })).toBeVisible()
  await expect(page.getByRole('table')).toContainText('Versão 1')
  await expect(page.getByRole('heading', { name: /^Aceitaram a versão \d+$/ })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Pedidos de exclusão' })).toBeVisible()
})
