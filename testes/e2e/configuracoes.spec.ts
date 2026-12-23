// Fase 1.2 (parte 1): configurações, pastor presidente/jubilado e as duas colunas independentes.
// Dados FICTÍCIOS no banco de teste; o que o teste cria, ele mesmo arquiva no fim (nada se apaga).
import { expect, test } from './base'
import {
  abrirAbaDaFicha,
  arquivarCadastroAberto,
  arquivarIgrejaAberta,
  arquivoDaSessao,
  cadastrarIgreja,
  cadastrarMinistro,
  noCelular,
  sufixoUnico,
} from './ajuda'
import { emBreve } from '../../src/componentes/menu'

const mensagem = (page: import('@playwright/test').Page, texto: string) =>
  page.getByRole('status').filter({ hasText: texto })

// Sessão da presidência fictícia, guardada em autenticacao.setup.ts (sem novo login a cada teste)
test.use({ storageState: arquivoDaSessao('presidencia') })

test('a presidência adiciona, muda e arquiva um bairro (Configurações › As listas)', async ({ page }, info) => {
  const nome = `Bairro E2E ${sufixoUnico(info.project.name)}`
  const bairros = page.getByRole('region', { name: 'Bairros', exact: true })
  const lista = bairros.getByRole('list', { name: 'Bairros' })
  // aparecem os 6 mais usados; o bairro novo (ninguém usa) pode ficar no "Ver os N"
  const verTodos = async () => {
    const botao = bairros.getByRole('button', { name: /^Ver os \d+$/ })
    await expect(botao.or(lista.getByRole('listitem').filter({ hasText: nome })).first()).toBeVisible()
    if (await botao.isVisible()) await botao.click()
  }

  await page.goto('configuracoes/listas')
  // no celular, uma lista de cada vez
  if (noCelular(page)) await page.getByRole('group', { name: 'Qual lista' }).getByRole('button', { name: 'Bairros' }).click()
  // o foco acompanha o botão que troca (issue #179): quem usa o teclado não volta ao começo da página
  await bairros.getByRole('button', { name: 'Novo em Bairros' }).click()
  await expect(bairros.getByLabel('Nome do bairro')).toBeFocused()
  await bairros.getByLabel('Nome do bairro').fill(nome)
  await bairros.getByRole('button', { name: 'Adicionar' }).click()
  await expect(mensagem(page, `"${nome}" adicionado.`)).toBeVisible()
  await expect(bairros.getByRole('button', { name: 'Novo em Bairros' })).toBeFocused()
  await verTodos()
  await expect(lista.getByRole('listitem').filter({ hasText: nome })).toContainText('nenhuma igreja')
  // no computador, o "Arquivar" fica na linha: com a pergunta aberta, o nome cabe inteiro no lugar dele, sem "nenhuma igreja" por cima (#190)
  if (!noCelular(page)) {
    await bairros.getByRole('button', { name: `Arquivar ${nome}` }).click()
    await expect(bairros.getByRole('button', { name: `Confirmar — Arquivar ${nome}` })).toBeVisible()
    expect(await bairros.getByRole('button', { name: `Mudar ${nome}` }).evaluate((b) => b.scrollWidth - b.clientWidth)).toBe(0)
    await bairros.getByRole('button', { name: 'Não', exact: true }).click()
  }

  // Nome repetido é recusado
  await bairros.getByRole('button', { name: 'Novo em Bairros' }).click()
  await bairros.getByLabel('Nome do bairro').fill(nome.toUpperCase())
  await bairros.getByRole('button', { name: 'Adicionar' }).click()
  await expect(bairros.getByRole('alert')).toContainText('Já existe')
  await expect(bairros.getByRole('button', { name: 'Adicionar' })).toBeFocused()
  await bairros.getByRole('button', { name: 'Cancelar' }).click()
  await expect(bairros.getByRole('button', { name: 'Novo em Bairros' })).toBeFocused()

  await bairros.getByRole('button', { name: `Mudar ${nome}` }).click()
  await expect(bairros.getByLabel('Nome', { exact: true })).toBeFocused()
  await bairros.getByLabel('Nome', { exact: true }).fill(`${nome} alterado`)
  await bairros.getByRole('button', { name: 'Salvar' }).click()
  await expect(mensagem(page, 'Alteração salva.')).toBeVisible()
  await expect(lista).toContainText(`${nome} alterado`)
  await expect(bairros.getByRole('button', { name: `Mudar ${nome} alterado` })).toBeFocused()

  // arquivar pergunta antes (no celular, o "Arquivar" fica dentro do "Mudar")
  await bairros.getByRole('button', { name: `Mudar ${nome} alterado` }).click()
  await bairros.getByRole('button', { name: `Arquivar ${nome} alterado` }).click()
  await expect(bairros.getByRole('button', { name: 'Não', exact: true })).toBeFocused()
  // o segundo clique do clique duplo cai no "Confirmar" e não responde (#186)
  const confirmar = bairros.getByRole('button', { name: `Confirmar — Arquivar ${nome} alterado` })
  await confirmar.dispatchEvent('click', { detail: 2 })
  await expect(confirmar).toBeVisible()
  await confirmar.click()
  await expect(mensagem(page, `"${nome} alterado" arquivado.`)).toBeVisible()
  await expect(lista).not.toContainText(nome)
  await expect(bairros.getByRole('heading', { name: 'Bairros' })).toBeFocused()
})

test('mostra os valores da contribuição; a presidência lança e arquiva um valor', async ({ page }) => {
  await page.goto('configuracoes/mensalidade')
  const vigentes = page.getByRole('list', { name: 'Valores em vigor' })
  await expect(vigentes.getByRole('listitem', { name: 'Presidente de igreja', exact: true })).toContainText('Mensal: R$ 40,00')
  await expect(vigentes.getByRole('listitem', { name: 'Presidente de igreja', exact: true })).toContainText(
    'Anual (pago em abril): R$ 400,00',
  )
  await expect(vigentes.getByRole('listitem', { name: 'Não presidente de igreja' })).toContainText('Mensal: R$ 20,00')
  await expect(vigentes.getByRole('listitem', { name: 'Jubilado', exact: true })).toContainText('Mensal: R$ 0,00')

  // Valor futuro, de teste: não entra em vigor e é arquivado no fim
  const ano = 2090 + Math.floor(Math.random() * 9)
  const dia = String(1 + Math.floor(Math.random() * 28)).padStart(2, '0')
  const data = `${ano}-01-${dia}`
  const dataBr = `${dia}/01/${ano}`

  const secao = page.locator('#valores')
  await secao.getByText('Lançar novo valor').click()
  await secao.getByLabel('Categoria').selectOption({ label: 'Jubilado' })
  await secao.getByLabel('Tipo').selectOption({ label: 'Taxa de inscrição' })
  await secao.getByLabel('Valor (R$)').fill('0')
  await secao.getByLabel('Vale a partir de').fill(data)
  await secao.getByLabel('Observação').fill('Valor de teste automático')
  await secao.getByRole('button', { name: 'Lançar valor' }).click()
  await expect(mensagem(page, `a partir de ${dataBr}`)).toBeVisible()

  // Ainda não vale (data futura): a inscrição do jubilado continua isenta
  await expect(vigentes.getByRole('listitem', { name: 'Jubilado', exact: true })).toContainText('Taxa de inscrição: Isenta')

  await secao.getByText(/^Histórico de valores/).click()
  await secao.getByRole('button', { name: `Arquivar o valor Jubilado Taxa de inscrição de ${dataBr}` }).click()
  await secao.getByRole('button', { name: `Confirmar — Arquivar o valor Jubilado Taxa de inscrição de ${dataBr}` }).click()
  await expect(mensagem(page, 'Valor arquivado.')).toBeVisible()
})

test('a taxa de inscrição hoje é isenta; a presidência programa um valor futuro (e arquiva no fim)', { tag: '@so-computador' }, async ({ page }) => {
  await page.goto('configuracoes/mensalidade')
  const taxa = page.locator('#inscricao')
  await expect(taxa.getByText(/^Hoje:/)).toHaveText(/^Hoje: Isenta/)
  const vigentes = page.getByRole('list', { name: 'Valores em vigor' })
  await expect(vigentes.getByRole('listitem', { name: 'Não presidente de igreja' })).toContainText('Taxa de inscrição: Isenta')

  // Valor futuro, de teste (como se a assembleia tivesse decidido): não vale hoje
  const ano = 2090 + Math.floor(Math.random() * 9)
  const dia = String(1 + Math.floor(Math.random() * 28)).padStart(2, '0')
  const dataBr = `${dia}/02/${ano}`
  await taxa.getByText('Personalizar a taxa de inscrição').click()
  await taxa.getByLabel('Valor da taxa (R$)').fill('50')
  await taxa.getByLabel('Vale para quem for admitido a partir de').fill(`${ano}-02-${dia}`)
  await taxa.getByLabel('Ata da assembleia').fill('Teste automático')
  await taxa.getByLabel('Prazo para pagar (dias depois da admissão)').fill('30')
  await taxa.getByRole('button', { name: 'Salvar taxa de inscrição' }).click()
  await expect(mensagem(page, `Taxa de inscrição: R$ 50,00 a partir de ${dataBr}.`)).toBeVisible()

  const programada = taxa.getByRole('list', { name: 'Taxa de inscrição programada' })
  await expect(programada).toContainText(`A partir de ${dataBr}: R$ 50,00 (presidente de igreja)`)
  await expect(programada).toContainText(`A partir de ${dataBr}: R$ 50,00 (não presidente de igreja)`)
  await expect(taxa.getByText(/^Hoje:/)).toHaveText(/^Hoje: Isenta/)

  // Limpa: arquiva os dois valores de teste (o histórico guarda tudo)
  const valores = page.locator('#valores')
  await valores.getByText(/^Histórico de valores/).click()
  for (const categoria of ['Presidente de igreja', 'Não presidente de igreja']) {
    await valores.getByRole('button', { name: `Arquivar o valor ${categoria} Taxa de inscrição de ${dataBr}` }).click()
    await valores.getByRole('button', { name: `Confirmar — Arquivar o valor ${categoria} Taxa de inscrição de ${dataBr}` }).click()
    await expect(mensagem(page, 'Valor arquivado.')).toBeVisible()
  }
  await expect(valores.getByRole('button', { name: new RegExp(`Taxa de inscrição de ${dataBr}$`) })).toHaveCount(0)
  await expect(taxa.getByRole('list', { name: 'Taxa de inscrição programada' })).toHaveCount(0)
})

test('pastor presidente paga como presidente de igreja; a jubilação é da assembleia', async ({ page }, info) => {
  const sufixo = sufixoUnico(info.project.name)
  const igreja = `Igreja E2E ${sufixo}`
  const nome = `Pastor E2E ${sufixo}`

  // Igreja só deste teste (assim a vaga de pastor presidente está livre)
  const enderecoIgreja = await cadastrarIgreja(page, { nome: igreja })

  await cadastrarMinistro(page, { nome, igreja, pastorPresidente: true })

  // a ficha em abas: a contribuição na aba Contribuição; o pastor presidente na aba Igreja
  const contribuicao = page.locator('section', { has: page.getByRole('heading', { name: 'Contribuição' }) })
  await abrirAbaDaFicha(page, 'Contribuição')
  await expect(contribuicao).toContainText('Categoria: Presidente de igreja — R$ 40,00 por mês ou R$ 400,00 por ano')

  await abrirAbaDaFicha(page, 'Igreja')
  await page.getByRole('button', { name: 'Desmarcar presidente da igreja' }).click()
  await expect(mensagem(page, 'Desmarcado como presidente da igreja.')).toBeVisible()
  await abrirAbaDaFicha(page, 'Contribuição')
  await expect(contribuicao).toContainText('Categoria: Não presidente de igreja — R$ 20,00 por mês')

  // a secretaria não marca o jubilado na ficha: a jubilação é aprovada pela assembleia (14/11/2026)
  await expect(page.getByRole('button', { name: 'Marcar como jubilado' })).toHaveCount(0)
  await expect(contribuicao).toContainText('a assembleia aprova')

  // Limpeza: arquiva o associado e a igreja de teste
  await arquivarCadastroAberto(page)
  await page.goto(enderecoIgreja)
  await arquivarIgrejaAberta(page)
})

test('no computador, o menu não rola junto com o conteúdo', async ({ page }, info) => {
  test.skip(info.project.name === 'celular', 'no celular o menu abre pelo botão "Menu"')
  await page.goto('auditoria')
  await page.getByRole('button', { name: 'Este mês' }).click()
  await expect(page.getByRole('list', { name: 'Registros da auditoria' })).toBeVisible()

  const conteudo = page.locator('main.area-conteudo')
  const rolou = await conteudo.evaluate((el) => {
    el.scrollTo(0, el.scrollHeight)
    return el.scrollTop
  })
  expect(rolou, 'a auditoria deveria ser mais comprida que a tela').toBeGreaterThan(0)

  // A página em si não rolou: só a coluna da direita
  expect(await page.evaluate(() => window.scrollY)).toBe(0)
  const menu = page.getByRole('navigation', { name: 'Menu principal' })
  await expect(menu.getByRole('link', { name: 'Início', exact: true })).toBeInViewport()
  await expect(page.getByRole('button', { name: 'Sair' })).toBeInViewport()
})

test('a diretoria preenche os dados do COMEP e o site mostra; o que está vazio não aparece', { tag: '@so-computador' }, async ({ page }, info) => {
  const sufixo = sufixoUnico(info.project.name)
  const form = page.getByRole('form', { name: 'Dados do COMEP' })
  const reunioes = form.getByLabel('A reunião mensal')
  const instagram = form.getByLabel('Instagram')
  const salvar = async () => {
    await form.getByRole('button', { name: 'Salvar', exact: true }).click()
    await expect(mensagem(page, 'Dados do COMEP salvos. Já aparecem no site.')).toBeVisible()
  }

  await page.goto('configuracoes/dados')
  // Guarda o que já estava preenchido, para devolver no fim
  const antes = { reunioes: await reunioes.inputValue(), instagram: await instagram.inputValue() }

  await reunioes.fill(`Teste E2E ${sufixo}`)
  await instagram.fill(`@comep_e2e_${sufixo}`)
  await salvar()

  await page.goto('./')
  const contatos = page.getByRole('region', { name: 'Fale com o COMEP' })
  await expect(contatos).toContainText(`Teste E2E ${sufixo}`)
  await expect(contatos.getByRole('link', { name: `Instagram: @comep_e2e_${sufixo}` })).toHaveAttribute(
    'href',
    `https://instagram.com/comep_e2e_${sufixo}`,
  )

  // O que está vazio não aparece (antes aparecia "—")
  await page.goto('configuracoes/dados')
  await reunioes.fill('')
  await salvar()
  await page.goto('./')
  await expect(contatos.getByRole('link', { name: `Instagram: @comep_e2e_${sufixo}` })).toBeVisible()
  await expect(contatos.getByText('Reuniões mensais', { exact: true })).toHaveCount(0)

  // Devolve os valores de antes
  await page.goto('configuracoes/dados')
  await reunioes.fill(antes.reunioes)
  await instagram.fill(antes.instagram)
  await salvar()
})

test('credencial: corrigir a data do mandato e, à parte, registrar a posse da nova diretoria (com confirmação)', async ({ page }) => {
  test.skip(emBreve('/credenciais'), 'Credenciais: "Em breve" no lançamento (src/componentes/menu.ts)')
  // saiu de Configurações para o módulo Credenciais › Validade e verso (telas novas, Fase 5.5); as Configurações em
  // cartões (configuracoes-2) não têm mais o atalho. A posse só aparece com o fim do mandato informado: aqui a resposta
  // traz uma data fictícia, seja qual for a do comep-teste (nada se grava)
  await page.route('**/rest/v1/config_credencial*', async (rota) => {
    const resposta = await rota.fetch()
    await rota.fulfill({ response: resposta, json: { ...((await resposta.json()) as object), fim_mandato: '2029-12-31' } })
  })
  await page.goto('credenciais/validade')
  await expect(page).toHaveURL(/\/credenciais\/validade$/)
  const secao = page.getByRole('region', { name: 'Validade das credenciais', exact: true })
  await expect(secao.getByLabel('Fim do mandato da diretoria em curso')).toBeVisible()
  await expect(secao).toContainText('só corrige o mandato em curso')
  await secao.getByText('Registrar a posse da nova diretoria').click()
  const novo = secao.getByRole('form', { name: 'Novo mandato' })
  await novo.getByLabel('Fim do novo mandato *').fill('2099-12-31')
  await novo.getByRole('button', { name: 'Registrar o novo mandato' }).click()
  // pede confirmação antes de renovar todas as credenciais; aqui o teste desiste
  await expect(novo.getByRole('button', { name: 'Confirmar — renovar todas as credenciais' })).toBeVisible()
  await novo.getByRole('button', { name: 'Não' }).click()
  await expect(novo.getByRole('button', { name: 'Registrar o novo mandato' })).toBeVisible()
})
