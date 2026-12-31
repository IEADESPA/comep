// A Q5 da rodada 38 (decisão do presidente de 27/11/2026): para ativar a igreja bastam os dados, o endereço, quem
// preside e o Cartão CNPJ conferido; o estatuto, a ata e o alvará podem vir nos 30 dias depois da ativação. Aqui o
// pastor cadastra a igreja dele só com o Cartão CNPJ (sem a ata, sem o estatuto, sem o alvará): o aviso do cadastro e
// o acompanhamento dizem a regra nova, e a presidência vê o que falta ao lado do botão, aprova, confere o Cartão e ativa.
// Dados FICTÍCIOS do banco de teste; o pastor e a igreja criados aqui são arquivados no fim (nada se apaga), também
// quando o teste para no meio.
import { expect, test, type Page } from './base'
import {
  arquivarCadastroAberto,
  arquivarIgrejaAberta,
  arquivoDaSessao,
  cnpjAleatorio,
  criarAssociadoComLogin,
  DENOMINACAO_DE_TESTE,
  mensagemNaTela,
  pdfFicticio,
  sufixoUnico,
  trocarPara,
} from './ajuda'

// cada ação espera no máximo 20 s: o passo que não vem falha logo, e sobra tempo para a limpeza
test.use({ storageState: arquivoDaSessao('presidencia'), actionTimeout: 20_000, navigationTimeout: 30_000 })

/** A data de daqui a N dias (aaaa-mm-dd), no fuso de Parauapebas, e no jeito brasileiro. */
const dia = (dias: number) => new Date(Date.now() + dias * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'America/Belem' })
const br = (iso: string) => iso.split('-').reverse().join('/')
const exato = (texto: string) => new RegExp(texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))

/** Limpeza que não trava: a presidência arquiva o pastor de teste, se ele chegou a ser cadastrado. */
async function arquivarPastorSeCadastrado(page: Page, nome: string) {
  await trocarPara(page, 'presidencia')
  await page.goto('ministros')
  await page.getByLabel('Buscar ministro', { exact: true }).fill(nome)
  const dele = page.getByRole('list', { name: 'Ministros' }).getByRole('link', { name: exato(nome) })
  const nenhum = page.getByText('Nenhum ministro encontrado.', { exact: true })
  await expect(dele.or(nenhum).first()).toBeVisible()
  if (await nenhum.isVisible()) return
  await dele.first().click()
  await expect(page.getByRole('heading', { name: nome, level: 1 })).toBeVisible()
  await arquivarCadastroAberto(page)
}

/**
 * Limpeza que não trava da igreja do pastor de teste: ativada (com o endereço da ficha), a presidência arquiva; ainda
 * na conferência, recusa o cadastro (que arquiva); se nem chegou à conferência, nada.
 */
async function arquivarIgrejaDaRodada(page: Page, nome: string, enderecoDaFicha: string) {
  await trocarPara(page, 'presidencia')
  if (enderecoDaFicha) {
    await page.goto(enderecoDaFicha)
    await arquivarIgrejaAberta(page)
    return
  }
  await page.goto('igrejas/conferir')
  const lista = page.getByRole('list', { name: 'Igrejas novas' })
  const nenhuma = page.getByText('Nenhuma igreja nova esperando a conferência.', { exact: true })
  await expect(lista.or(nenhuma)).toBeVisible()
  const daRodada = lista.getByRole('link', { name: exato(nome) })
  if ((await daRodada.count()) === 0) return
  await daRodada.click()
  await expect(page.getByRole('heading', { name: nome, level: 1 })).toBeVisible()
  await page.locator('summary', { hasText: 'Recusar o cadastro' }).click()
  await page.getByRole('button', { name: 'Confirmar: recusar e arquivar' }).click()
  await expect(mensagemNaTela(page, `Cadastro de "${nome}" recusado e arquivado.`)).toBeVisible()
}

test('a Q5: a igreja do pastor ativa só com o Cartão CNPJ; o estatuto, a ata e o alvará vêm depois', { tag: '@so-computador' }, async ({ page }, info) => {
  test.setTimeout(240_000)
  const sufixo = sufixoUnico(info.project.name)
  const pastor = `Pastor Q5 E2E ${sufixo}`
  const igreja = `Igreja da Q5 E2E ${sufixo}`
  // o endereço da ficha da igreja, depois de ativada (para a limpeza)
  let enderecoDaFicha = ''
  let passou = false
  let erroDaLimpeza: unknown = null

  try {
    const sessao = await criarAssociadoComLogin(page, {
      nome: pastor,
      email: `e2e.ativar.q5.${sufixo}@example.com`,
      senha: 'SenhaE2e123',
      igreja: 'Igreja Fictícia A (teste)',
    })
    await page.goto('cadastrar-minha-igreja')

    // os 5 passos, sem a posse da diretoria e só com o Cartão CNPJ
    const form = page.getByRole('form', { name: 'Cadastrar a minha igreja' })
    await form.getByLabel(/^Nome da igreja/).fill(igreja)
    await form.getByLabel(/^Denominação/).selectOption({ label: DENOMINACAO_DE_TESTE })
    await form.getByLabel(/^CNPJ/).fill(cnpjAleatorio())
    await form.getByRole('radio', { name: /^Organização religiosa/ }).check()
    await form.getByRole('button', { name: /^Continuar/ }).click()
    await form.getByRole('button', { name: /^Continuar/ }).click()
    await expect(form.getByText(`Você: ${pastor}`)).toBeVisible()
    await form.getByRole('button', { name: /^Continuar/ }).click()
    // os documentos: só o Cartão é obrigatório; o estatuto e a ata podem ir depois
    await expect(form.getByRole('region', { name: 'Cartão CNPJ' })).toContainText('obrigatório')
    await expect(form.getByRole('region', { name: 'Estatuto da igreja' })).toContainText('pode ir depois')
    await expect(form.getByRole('region', { name: 'Ata da eleição da diretoria' })).toContainText('pode ir depois')
    await form.getByLabel('Escolher o Cartão CNPJ').setInputFiles(pdfFicticio('cartao.pdf'))
    await form.getByRole('button', { name: /^Continuar/ }).click()
    // o aviso do passo de revisar: o Cartão foi; o resto entra nos dias depois da ativação
    const aviso = form.locator('.aviso-texto')
    await expect(aviso).toContainText(
      'Sem o estatuto, a ata da diretoria e o alvará, a igreja entra em regularização: você terá 30 dias, da ativação, para mandar; depois, ela fica suspensa.',
    )
    await expect(aviso).not.toContainText('só ativa a igreja com')
    await form.getByRole('button', { name: 'Enviar para a secretaria' }).click()
    await expect(mensagemNaTela(page, 'Cadastro enviado para a secretaria conferir.')).toBeVisible()

    // o acompanhamento do pastor diz a regra nova
    const item = (nome: string) => page.getByRole('listitem', { name: nome, exact: true })
    await expect(page.getByRole('region', { name: 'A conferência' })).toContainText('A secretaria está conferindo')
    await expect(page.getByText('com os dados, o endereço e o Cartão CNPJ aprovados; o resto pode ir depois')).toBeVisible()
    await expect(item('Estatuto da igreja')).toContainText('Ainda não veio (pode ir depois)')
    await expect(item('Ata da diretoria')).toContainText('Ainda não veio (pode ir depois)')
    await expect(item('Presidente e diretoria')).toContainText('a ata com a diretoria ainda não veio (pode ir depois da ativação)')
    await expect(item('Cartão CNPJ')).toContainText('Em análise')

    // a presidência abre a conferência: o texto ao lado do botão e o que falta
    await trocarPara(page, 'presidencia')
    await page.goto('igrejas/conferir')
    await page.getByRole('list', { name: 'Igrejas novas' }).getByRole('link', { name: exato(igreja) }).click()
    await expect(page.getByRole('heading', { name: igreja, level: 1 })).toBeVisible()
    const analise = page.url()
    await expect(page.getByText('Libera com os dados, o endereço, quem preside e o Cartão CNPJ conferidos. O que ainda faltar ganha prazo, contado do dia')).toBeVisible()
    const depois = 'ainda não veio: a igreja pode entrar e mandar depois (30 dias, da ativação, ou fica suspensa)'
    await expect(item('Estatuto da igreja')).toContainText(depois)
    await expect(item('Ata da diretoria')).toContainText(depois)
    await expect(item('Alvará de licenciamento')).toContainText(depois)
    await expect(item('Presidente e diretoria')).toContainText('a ata com a diretoria ainda não veio: pode vir depois (30 dias, da ativação)')
    const ativar = page.getByRole('button', { name: 'Ativar a igreja' })
    await expect(ativar).toBeDisabled()
    await expect(page.getByText('Faltam: os dados aprovados, o endereço aprovado e conferir o Cartão CNPJ que chegou.')).toBeVisible()

    // aprova os dados e o endereço (a diretoria fica em análise, sem a ata) e confere o Cartão
    for (const nome of ['Dados da igreja', 'Endereço e contato']) {
      await item(nome).getByRole('button', { name: 'Aprovar' }).click()
      await expect(mensagemNaTela(page, `${nome}: aprovado.`)).toBeVisible()
    }
    await expect(ativar).toBeDisabled()
    await expect(page.getByText('Falta conferir o Cartão CNPJ que chegou.')).toBeVisible()
    await item('Cartão CNPJ').getByRole('button', { name: 'Conferir' }).click()
    await expect(mensagemNaTela(page, 'Cartão CNPJ: conferido.')).toBeVisible()
    await expect(ativar).toBeEnabled()

    // o pastor vê que a igreja está pronta para ativar, com o que fica para depois
    await trocarPara(page, sessao)
    await page.goto('cadastrar-minha-igreja')
    const conferencia = page.getByRole('region', { name: 'A conferência' })
    await expect(conferencia).toContainText('Pronta para ativar: falta a secretaria ativar a igreja')
    await expect(conferencia).toContainText('O que ainda faltar vai depois da ativação: 30 dias, contados dela; depois, a igreja fica suspensa.')

    // a presidência ativa sem a ata: a igreja fica regular, em regularização pelos 3 documentos
    await trocarPara(page, 'presidencia')
    await page.goto(analise)
    await page.getByRole('button', { name: 'Ativar a igreja' }).click()
    await expect(mensagemNaTela(page, `${igreja}: igreja ativada no COMEP.`)).toBeVisible()
    enderecoDaFicha = page.url()
    await expect(page.getByRole('region', { name: 'A igreja', exact: true })).toContainText('Regular')

    // o pastor presidente: no Início, a igreja em regularização, com a data dos 30 dias
    await trocarPara(page, sessao)
    await page.goto('painel')
    await expect(page.getByText('A igreja está em regularização:')).toBeVisible()
    await expect(page.getByText(`mande 3 itens até ${br(dia(29))}; depois, ela fica suspensa`)).toBeVisible()

    // a Minha igreja › Documentos diz o mesmo prazo do Início (as regras de 26/11/2026), e não a regra antiga
    await page.goto('minha-igreja/documentos')
    const nota = page.getByText(/^Os avisos dos vencimentos chegam a você/)
    await expect(nota).toContainText(`A igreja está em regularização: mande 3 itens até ${br(dia(29))}; depois, ela fica suspensa.`)
    await expect(nota).toContainText('Passou do prazo sem o documento, a igreja fica suspensa no dia seguinte.')
    await expect(nota).not.toContainText('no mesmo dia')
    passou = true
  } finally {
    // a limpeza roda também quando um passo cai no meio: o pastor e a igreja de teste não ficam no banco de teste.
    // Se ela falhar depois de um passo que caiu, o erro que aparece é o do passo.
    test.info().setTimeout(test.info().timeout + 60_000)
    for (const limpar of [() => arquivarPastorSeCadastrado(page, pastor), () => arquivarIgrejaDaRodada(page, igreja, enderecoDaFicha)]) {
      try {
        await limpar()
      } catch (erro) {
        erroDaLimpeza ??= erro
        console.warn('A limpeza falhou:', erro instanceof Error ? erro.message.split('\n')[0] : erro)
      }
    }
  }
  // chega aqui só quando os passos passaram: aí a limpeza que falhou também falha o teste
  if (passou && erroDaLimpeza !== null) throw erroDaLimpeza
})
