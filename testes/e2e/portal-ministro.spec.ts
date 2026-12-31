// Fase 1.3: portal do ministro (meu perfil, troca de igreja, senha) e painel do presidente de igreja.
// Dados FICTÍCIOS do banco de teste; os associados e igrejas criados aqui são arquivados no fim.
import { expect, test, type Page } from './base'
import {
  abrirFichaDoMinistro,
  arquivarAssociadoDeTeste,
  arquivarAssociadoSeAberto,
  arquivarIgrejaAberta,
  arquivoDaSessao,
  cadastrarIgreja,
  cadastrarMinistro,
  comLimpeza,
  criarAssociadoComLogin,
  guardarSessao,
  mensagemNaTela,
  noCelular,
  pdfFicticio,
  preencherLogin,
  sufixoUnico,
  trocarPara,
} from './ajuda'

const FOTO = {
  name: 'foto.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  ),
}

/** A troca de igreja: procura a igreja nova pelo nome (tela 9.26) e a escolhe na lista. */
async function escolherAIgrejaNova(page: Page, igreja: string): Promise<void> {
  await page.getByLabel('Igreja nova', { exact: true }).fill(igreja.replace(/ \(teste\)$/, ''))
  await page.getByRole('button', { name: `Escolher ${igreja}` }).click()
}

test.describe('ministro fictício (sessão guardada)', () => {
  test.use({ storageState: arquivoDaSessao('ministro') })

  test('vê os próprios dados e corrige o telefone', async ({ page }) => {
    // a ficha com abas (telas novas, Fase 5.5): cada aba tem endereço próprio
    await page.goto('meu-perfil/comep')
    await expect(page.getByRole('heading', { name: 'Meu perfil', level: 1 })).toBeAttached()
    const noComep = page.locator('section', { has: page.getByRole('heading', { name: 'A sua situação no COMEP' }) })
    await expect(noComep).toContainText('Nº de registro')
    await expect(noComep).toContainText('Não presidente de igreja — R$ 20,00 por mês ou R$ 200,00 por ano')
    await expect(page.getByLabel('Seus dados principais')).toContainText('Igreja Fictícia A (teste)')

    await page.getByRole('navigation', { name: 'Partes do meu perfil' }).getByRole('link', { name: 'Meus dados' }).click()
    await expect(page).toHaveURL(/\/meu-perfil$/)

    // o nome vai na credencial: o associado não muda sozinho (a secretaria corrige)
    await expect(page.getByLabel(/^Nome completo/)).toBeDisabled()
    const telefone = `(94) 9${Math.floor(1000 + Math.random() * 8999)}-0000`
    await page.getByLabel('Telefone (WhatsApp)').fill(telefone)
    await page.getByRole('button', { name: 'Salvar meus dados' }).click()
    await expect(mensagemNaTela(page, 'Seus dados foram salvos.')).toBeVisible()
    // a troca da foto fica no teste de baixo, com um ministro novo a cada rodada: a própria pessoa troca a foto
    // até 10 vezes por dia, e este ministro fictício é o mesmo em todas as rodadas
  })

  test('uma busca que falha avisa só na aba que usa, e as outras abrem (#181)', { tag: '@so-computador' }, async ({ page }) => {
    const valores = '**/rest/v1/vw_valores_vigentes*'
    await page.route(valores, (rota) => rota.fulfill({ status: 500, json: { code: 'XX000', message: 'Falha simulada no teste.' } }))
    await page.goto('meu-perfil/comep')
    const aviso = page.getByRole('alert').filter({ hasText: 'Não carregou: os valores da contribuição.' })
    await expect(aviso).toBeVisible()
    await expect(page.getByRole('heading', { name: 'A sua situação no COMEP' })).toBeVisible()
    await page.getByRole('navigation', { name: 'Partes do meu perfil' }).getByRole('link', { name: 'Privacidade' }).click()
    await expect(page.getByRole('switch', { name: 'Receber avisos pelo WhatsApp' })).toBeVisible()
    await expect(aviso).toHaveCount(0)
    await page.goto('meu-perfil/comep')
    await expect(aviso).toBeVisible()
    await page.unroute(valores)
    await aviso.getByRole('button', { name: 'Tentar de novo' }).click()
    await expect(aviso).toHaveCount(0)
    await expect(page.getByText('R$ 20,00 por mês')).toBeVisible()
  })

  test('Privacidade: a escolha que não foi gravada volta, e a tela diz que não mudou (#181)', { tag: '@so-computador' }, async ({ page }) => {
    await page.route('**/rest/v1/rpc/salvar_privacidade*', (rota) => rota.fulfill({ status: 400, json: { code: 'P0001', message: 'Falha simulada no teste.' } }))
    await page.goto('meu-perfil/privacidade')
    for (const nome of ['Receber avisos pelo WhatsApp', /aniversariantes/]) {
      const escolha = page.getByRole('switch', { name: nome })
      await expect(escolha).toBeVisible()
      const gravado = String(await escolha.getAttribute('aria-checked'))
      await escolha.click()
      await expect(page.getByRole('alert')).toHaveText('Falha simulada no teste. A sua escolha não mudou.')
      await expect(escolha).toHaveAttribute('aria-checked', gravado)
    }
  })
})

test('o ministro troca a foto e pede troca de igreja, a secretaria aprova; o ministro troca a própria senha', async ({ page }, info) => {
  test.setTimeout(120_000)
  const sufixo = sufixoUnico(info.project.name)
  const nome = `Troca E2E ${sufixo}`
  const email = `e2e.troca.${sufixo}@example.com`
  const ministro = await criarAssociadoComLogin(page, {
    nome,
    email,
    senha: 'SenhaE2e123',
    igreja: 'Igreja Fictícia A (teste)',
  })

  // O ministro troca a própria foto (aba "Meus dados")
  await page.goto('meu-perfil')
  await page.locator('.botao-arquivo input[type=file]').setInputFiles(FOTO)
  await expect(mensagemNaTela(page, 'Foto atualizada.')).toBeVisible()
  await expect(page.getByRole('img', { name: 'Sua foto' })).toBeVisible()

  // O ministro pede a troca para a Igreja B (aba "Minha igreja" do perfil)
  await page.goto('meu-perfil/igreja')
  await expect(page.getByRole('heading', { name: 'Pedir troca de igreja' })).toBeVisible()
  // no computador, a trilha do alto diz a aba (rodada 39)
  if (!noCelular(page)) await expect(page.locator('.topo-trilha')).toHaveText('Meu perfil › Minha igreja')
  await escolherAIgrejaNova(page, 'Igreja Fictícia B (teste)')
  await page.getByLabel('Função na igreja nova').fill('Pastor auxiliar')
  // Troca marcada para daqui a 10 dias
  const daqui10Dias = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10)
  await page.getByLabel('A partir de').fill(daqui10Dias)
  await page.getByRole('button', { name: 'Enviar pedido de troca' }).click()
  await expect(mensagemNaTela(page, 'Pedido de troca de igreja enviado à secretaria.')).toBeVisible()
  await expect(page.getByText(/Pedido de troca para Igreja Fictícia B \(teste\)/)).toBeVisible()

  // ...e troca a própria senha (aba "Senha")
  await page.goto('meu-perfil/senha')
  await page.getByLabel('Senha atual').fill('SenhaE2e123')
  await page.getByLabel('Senha nova', { exact: true }).fill('NovaSenha789')
  await page.getByLabel('Repita a senha nova').fill('NovaSenha789')
  await page.getByRole('button', { name: 'Trocar a senha' }).click()
  // #207: os outros aparelhos saem (este continua conectado, e a sessão guardada abaixo é a dele)
  await expect(mensagemNaTela(page, 'Senha trocada. Os outros aparelhos saíram')).toBeVisible()
  const sessaoDoMinistro = await guardarSessao(page)

  // S6-05: a troca vale na data da aprovação. A pedida para daqui a 10 dias espera o dia: a presidência vê o pedido
  // em Ministros e inscrições › Correções pedidas, sem o "Aprovar troca"
  await trocarPara(page, 'presidencia')
  await page.goto('ministros/correcoes')
  const pedido = page.getByRole('listitem', { name: `Troca de ${nome}` })
  await expect(pedido).toContainText('Igreja Fictícia B (teste)')
  await expect(pedido).toContainText(`Pedida para valer a partir de ${daqui10Dias.split('-').reverse().join('/')}`)
  await expect(pedido.getByRole('button', { name: 'Aprovar troca' })).toHaveCount(0)

  // O ministro cancela e pede de novo, para hoje (a data que o formulário já traz)
  await trocarPara(page, sessaoDoMinistro)
  await page.goto('meu-perfil/igreja')
  await page.locator('summary', { hasText: 'Cancelar o pedido de troca' }).click()
  await page.getByRole('button', { name: 'Confirmar cancelamento' }).click()
  await expect(mensagemNaTela(page, 'Pedido de troca cancelado.')).toBeVisible()
  await escolherAIgrejaNova(page, 'Igreja Fictícia B (teste)')
  await page.getByLabel('Função na igreja nova').fill('Pastor auxiliar')
  await page.getByRole('button', { name: 'Enviar pedido de troca' }).click()
  await expect(mensagemNaTela(page, 'Pedido de troca de igreja enviado à secretaria.')).toBeVisible()

  // A presidência aprova
  await trocarPara(page, 'presidencia')
  await page.goto('ministros/correcoes')
  await expect(pedido).toContainText('Igreja Fictícia B (teste)')
  await pedido.getByRole('button', { name: 'Aprovar troca' }).click()
  await expect(mensagemNaTela(page, `Troca de igreja de ${nome} aprovada.`)).toBeVisible()

  // O ministro entra com a senha nova e vê a igreja nova, com o histórico
  await trocarPara(page, null)
  await preencherLogin(page, email, 'NovaSenha789')
  await expect(page).toHaveURL(/\/painel$/)
  await page.goto('meu-perfil/igreja')
  // a igreja de hoje no alto; as anteriores, com as datas, embaixo (tela 9.26)
  await expect(page.getByRole('region', { name: 'A igreja de hoje' })).toContainText('Igreja Fictícia B (teste)')
  const historico = page.getByRole('list', { name: 'Histórico de igrejas' })
  await expect(historico).toContainText('Igreja Fictícia A (teste)')
  await expect(historico).not.toContainText('Igreja Fictícia B (teste)')
  void ministro

  await arquivarAssociadoDeTeste(page, nome)
})

test('o pastor presidente vê os ministros da igreja dele e atualiza o contato da igreja', async ({ page }, info) => {
  // O percurso inteiro leva 1,1 min num dia bom; em 22/12/2026, com o comep-teste respondendo em até 8 s, passou de 2 min
  test.setTimeout(240_000)
  const sufixo = sufixoUnico(info.project.name)
  const igreja = `Igreja E2E ${sufixo}`
  const auxiliar = `Auxiliar E2E ${sufixo}`
  const presidente = `Presidente E2E ${sufixo}`
  const conhecida = `Conhecida E2E ${sufixo}`
  // o endereço da ficha da igreja (para a limpeza)
  let enderecoIgreja = ''

  // Limpeza (arquivar os dois associados e a igreja de teste) também quando o teste para no meio: em 07/12/2026 o
  // comep-teste tinha 22 "Presidente E2E" abertos, de rodadas que pararam antes da limpeza
  await comLimpeza(
    page,
    async () => {
      // A presidência cadastra a igreja e um ministro auxiliar dela
      await trocarPara(page, 'presidencia')
      enderecoIgreja = await cadastrarIgreja(page, { nome: igreja })
      await cadastrarMinistro(page, {
        nome: auxiliar,
        telefone: '(94) 92222-2222',
        titulo: 'Evangelista',
        igreja,
        funcao: 'Evangelista dirigente',
      })

      // O pastor presidente da igreja cria o login e abre "Minha igreja"
      await criarAssociadoComLogin(page, {
        nome: presidente,
        email: `e2e.presidente.${sufixo}@example.com`,
        senha: 'SenhaE2e123',
        igreja,
        pastorPresidente: true,
      })
      await expect(page.getByRole('list', { name: 'Seus perfis' })).toContainText('Presidente de igreja')
      // Minha igreja em abas (telas novas, Fase 5.5): Dados, Documentos, Diretoria, Ministros e Agenda
      // Ministros (rodada 36): a lista à esquerda; o ministro abre à direita (no celular, na tela toda)
      await page.goto('minha-igreja/ministros')
      await expect(page.getByRole('heading', { name: igreja, level: 2 })).toBeVisible()
      await expect(page.getByRole('navigation', { name: 'Partes da minha igreja' }).getByRole('link', { name: 'Ministros (2)' })).toBeVisible()
      const ministros = page.getByRole('navigation', { name: 'Os ministros da igreja' })
      await expect(ministros.getByRole('link', { name: new RegExp(`${presidente}.*você · preside a igreja`) })).toBeVisible()
      await expect(ministros.getByRole('link', { name: new RegExp(`${auxiliar}.*Evangelista · Evangelista dirigente`) })).toBeVisible()

      await page.getByRole('navigation', { name: 'Partes da minha igreja' }).getByRole('link', { name: 'Dados' }).click()
      await page.getByLabel('Endereço').fill('Rua Fictícia, 100')
      await page.getByLabel('Telefone da igreja').fill('(94) 93333-3333')
      // "Também conhecida como" (tela 9.26): quem preside acrescenta o nome pelo qual o povo chama a igreja (Enter acrescenta)
      await page.getByLabel('Também conhecida como').fill(conhecida)
      await page.getByLabel('Também conhecida como').press('Enter')
      await expect(page.getByRole('list', { name: 'Os nomes pelos quais a igreja é conhecida' })).toContainText(conhecida)
      await page.getByRole('button', { name: 'Salvar contato da igreja' }).click()
      await expect(mensagemNaTela(page, 'Contato da igreja atualizado.')).toBeVisible()

      // Fase 5.1: a igreja como instituição — o pastor presidente envia o estatuto, informa a diretoria e pede uma correção
      await expect(page.getByText(/2 ministros associados/)).toBeVisible()
      // Fase 5.5: o documento vai com as partes (até 25 MB cada); a diretoria vai com a ata, com o mandato
      // os documentos em cartões (parte 6): o cartão abre a página do documento; "Atualizar" é o passo a passo
      await page.goto('minha-igreja/documentos')
      const cartoes = page.getByRole('list', { name: 'Documentos da igreja' })
      await expect(cartoes.getByRole('link', { name: 'Estatuto da igreja' })).toContainText('Falta mandar')
      await cartoes.getByRole('link', { name: 'Estatuto da igreja' }).click()
      await page.getByRole('navigation', { name: 'Partes do documento' }).getByRole('link', { name: 'Atualizar (próximo)' }).click()
      const envio = page.getByRole('form', { name: 'Atualizar: Estatuto da igreja' })
      await envio.getByLabel('Escolher os arquivos do documento').setInputFiles([pdfFicticio('estatuto-parte-1.pdf'), pdfFicticio('estatuto-parte-2.pdf')])
      await expect(envio.getByRole('list', { name: 'Partes escolhidas' }).getByRole('listitem')).toHaveCount(2)
      await envio.getByRole('button', { name: /^Continuar/ }).click()
      await envio.getByRole('button', { name: 'Mandar para a secretaria conferir' }).click()
      await expect(mensagemNaTela(page, 'Estatuto da igreja: enviado. A secretaria vai conferir.')).toBeVisible()
      await expect(page.getByText(/esperando a conferência$/)).toBeVisible()
      await page.getByRole('navigation', { name: 'Partes do documento' }).getByRole('link', { name: 'Histórico' }).click()
      await expect(page.getByRole('list', { name: 'Histórico do documento' })).toContainText('Esperando a conferência')
      await expect(page.getByRole('list', { name: 'Histórico do documento' }).getByRole('link', { name: 'Parte 2' })).toBeVisible()

      await page.goto('minha-igreja/diretoria')
      await page.getByText('Informar a diretoria (com a ata)').click()
      const ata = page.getByRole('form', { name: 'Mandar: Ata da diretoria' })
      await ata.getByLabel('Posse (data da ata)').fill(new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Belem' }))
      // a lista mostra o nome e o nº de registro: escolhe pela opção que tem o nome
      const quemOcupa = ata.getByLabel('Quem ocupa o cargo 1')
      await quemOcupa.selectOption((await quemOcupa.locator('option', { hasText: presidente }).getAttribute('value')) ?? '')
      await ata.getByLabel('Nome completo 4').fill('Tesoureira Fictícia de Teste')
      await expect(ata.getByText(/^A diretoria vale até/)).toBeVisible()
      await ata.getByLabel('Escolher os arquivos do documento').setInputFiles(pdfFicticio('ata.pdf'))
      await ata.getByRole('button', { name: 'Mandar para a secretaria conferir' }).click()
      await expect(mensagemNaTela(page, 'Ata e diretoria enviadas: a secretaria vai conferir.')).toBeVisible()
      await expect(page.getByText('Ata nova esperando a secretaria')).toBeVisible()

      // rodada 36: quem preside muda o título direto, sem documento e sem esperar a secretaria
      await page.goto('minha-igreja/ministros')
      await page
        .getByRole('navigation', { name: 'Os ministros da igreja' })
        .getByRole('link', { name: new RegExp(auxiliar) })
        .click()
      const tituloForm = page.getByRole('form', { name: `O título ministerial de ${auxiliar}` })
      // o rótulo tem as duas formas ("Novo título" no computador, "Como deve ficar" no celular): o nome visível decide
      await tituloForm.getByRole('combobox', { name: /^(Novo título|Como deve ficar)$/ }).selectOption({ label: 'Presbítero(a)' })
      await tituloForm.getByLabel('Data da consagração').fill('2026-11-22')
      await page.getByRole('button', { name: /^Salvar( o título)?$/ }).click()
      await expect(mensagemNaTela(page, `${auxiliar}: título mudado. Ele recebe no sino.`)).toBeVisible()
      // o nome, o telefone e o e-mail vão à secretaria: o telefone, sem documento
      await page.getByRole('button', { name: /^Pedir correção do nome, do telefone ou do e-mail/ }).click()
      const correcaoForm = page.getByRole('form', { name: `Pedir correção no cadastro de ${auxiliar}` })
      await correcaoForm.getByLabel('Qual dado').selectOption({ label: 'Telefone' })
      await expect(correcaoForm.getByLabel('Como está')).toHaveValue('(94) 92222-2222')
      await correcaoForm.getByLabel(/^Como deve ficar/).fill('(94) 94444-4444')
      await correcaoForm.getByRole('button', { name: 'Mandar o pedido' }).click()
      await expect(mensagemNaTela(page, 'Pedido de correção enviado à secretaria.')).toBeVisible()
      // a lista dos pedidos de correção dos ministros já mostra o pedido, sem recarregar a página
      await page.goBack()
      await expect(page).toHaveURL(/\/minha-igreja\/ministros$/)
      await expect(
        page.getByRole('list', { name: 'Pedidos de correção' }).getByRole('listitem', { name: `Pedido de correção: ${auxiliar}` }),
      ).toContainText('Esperando a secretaria')

      // A presidência confere o estatuto e atende a correção
      await trocarPara(page, 'presidencia')
      await page.goto('igrejas/conferir/documentos')
      await expect(page.getByRole('list', { name: 'Documentos para conferir' })).toContainText(igreja)
      await page.goto(`${enderecoIgreja}/documentos`)
      await page.getByRole('listitem', { name: 'Estatuto da igreja' }).getByRole('button', { name: 'Conferir' }).click()
      await expect(mensagemNaTela(page, 'Estatuto da igreja: conferido.')).toBeVisible()
      // a mudança da diretoria: como estava e como fica; conferida, vira a diretoria em vigor
      await page.goto(`${enderecoIgreja}/diretoria`)
      await page.getByRole('region', { name: 'Mudança da diretoria para conferir' }).getByRole('button', { name: 'Conferir e aceitar' }).click()
      await expect(mensagemNaTela(page, 'Diretoria conferida e aceita.')).toBeVisible()
      await expect(page.getByRole('list', { name: 'Diretoria em vigor' })).toContainText(presidente)
      await expect(page.getByRole('list', { name: 'Diretoria em vigor' })).toContainText('Tesoureira Fictícia de Teste')
      // a mudança da igreja aparece em Ministros › Mudanças das igrejas (com o "Desfazer")
      await page.goto('ministros/mudancas')
      await page.getByLabel('Buscar ministro ou igreja').fill(auxiliar)
      const mudanca = page.getByRole('table', { name: 'Mudanças feitas pelas igrejas' }).getByRole('row', { name: `${auxiliar}: Título` })
      await expect(mudanca).toContainText('Evangelista')
      await expect(mudanca).toContainText('Presbítero(a)')
      await expect(mudanca.getByRole('button', { name: `Desfazer a mudança de ${auxiliar}` })).toBeVisible()
      // o telefone pedido: a secretaria aceita na fila (sem documento, não precisa da página de conferir)
      await page.goto('ministros/correcoes')
      const correcao = page.getByRole('listitem', { name: `Correção: ${auxiliar}` })
      await expect(correcao).toContainText('Telefone: (94) 92222-2222 → (94) 94444-4444')
      await correcao.getByRole('button', { name: 'Aceitar' }).click()
      await expect(mensagemNaTela(page, `Correção de ${auxiliar}: aceita e já no cadastro.`)).toBeVisible()
      // o título mudado pela igreja já está no cadastro
      await abrirFichaDoMinistro(page, auxiliar)
      await expect(page.getByRole('region', { name: 'O ministro' })).toContainText('Presbítero(a)')

      // o contato que ele mudou ficou na ficha da igreja
      await page.goto(enderecoIgreja)
      await expect(page.getByLabel('Telefone', { exact: true })).toHaveValue('(94) 93333-3333')
      // o nome conhecido que quem preside acrescentou chega à ficha da secretaria; no computador, a prova de que ele
      // acha a igreja na busca (a mesma do pedido e da troca)
      await expect(page.getByRole('list', { name: 'Os nomes pelos quais a igreja é conhecida' })).toContainText(conhecida)
      if (!noCelular(page)) await expect(page.getByRole('region', { name: `Quem procurar "${conhecida}" acha` })).toContainText(igreja)
    },
    async () => {
      await arquivarAssociadoSeAberto(page, auxiliar)
      await arquivarAssociadoSeAberto(page, presidente)
      if (enderecoIgreja) {
        await page.goto(enderecoIgreja)
        await arquivarIgrejaAberta(page)
      }
    },
  )
})
