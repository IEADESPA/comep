// Administração › Perfis de acesso (rodada 38, perfis-2, 32.1, aprovada em 27/11/2026).
// Com data desde a tela 32.3 (aprovada em 22/12/2026, issue #102): a presidência dá um perfil até um dia (com o motivo, que
// fica na auditoria), muda a data e tira; a lista mostra quem deu, quando e até quando; o "Administrador técnico" não está no seletor (S9-06) e, na lista, não tem o "Tirar" (decisão de
// 28/11/2026); quem não é associado ativo com acesso ao sistema não aparece no "Para quem". No computador, "Dar um
// perfil" é uma janela; no celular, uma tela própria.
// Usa só os usuários FICTÍCIOS do banco de teste. O que o teste dá, ele mesmo tira no fim.
import { expect, test, type Page } from './base'
import { arquivoDaSessao, mensagemNaTela, noCelular } from './ajuda'

const MINISTRO = 'Ministro de Teste'
const EMAIL_DO_MINISTRO = 'e2e.ministro@example.com'
const EMAIL_SEM_CADASTRO = 'e2e.semperfil@example.com'

test.use({ storageState: arquivoDaSessao('presidencia') })

const lista = (page: Page) => page.getByRole('list', { name: 'Perfis dados à mão' })
const linhaDoMinistro = (page: Page) => lista(page).getByRole('listitem', { name: `${MINISTRO}, Secretaria` })

const janelaDaData = (page: Page) => page.getByRole('dialog', { name: `Até quando vai o perfil Secretaria de ${MINISTRO}?` })

/** O dia de Parauapebas, daqui a tantos dias: o do campo (aaaa-mm-dd) e o da tela (dd/mm/aaaa). */
function daquiA(dias: number) {
  const iso = new Date(Date.now() + dias * 86_400_000).toLocaleDateString('en-CA', { timeZone: 'America/Belem' })
  return { iso, br: iso.split('-').reverse().join('/') }
}

/** Abre o "Tirar": no computador, na linha; no celular, a pessoa abre a janela da data, com o "Tirar o perfil" embaixo. */
async function abrirTirar(page: Page) {
  if (noCelular(page)) {
    await linhaDoMinistro(page).getByRole('button', { name: `Mudar a data do perfil Secretaria de ${MINISTRO}` }).click()
    await janelaDaData(page).getByRole('button', { name: 'Tirar o perfil' }).click()
  } else await linhaDoMinistro(page).getByRole('button', { name: `Tirar o perfil Secretaria de ${MINISTRO}` }).click()
}

async function tirarSecretariaDoMinistro(page: Page, motivo: string) {
  await abrirTirar(page)
  const janela = page.getByRole('dialog', { name: `Tirar o perfil Secretaria de ${MINISTRO}?` })
  await expect(janela).toBeVisible()
  await expect(janela).toContainText('na hora')
  await janela.getByLabel('O motivo').fill(motivo)
  await janela.getByRole('button', { name: 'Tirar o perfil' }).click()
  await expect(janela).toBeHidden()
}

/** Abre o "Dar um perfil" e devolve onde ele está: a janela no computador; no celular, a tela própria. */
async function abrirDar(page: Page) {
  await page.getByRole('button', { name: 'Dar um perfil' }).click()
  if (noCelular(page)) {
    // no celular, uma tela própria (o "voltar" do telefone fecha)
    await expect(page).toHaveURL(/\/acessos\?dar=1$/)
    // o foco vai para o título: o leitor de tela anuncia a tela nova
    await expect(page.getByRole('heading', { name: 'Dar um perfil', level: 1 })).toBeFocused()
    return page.getByRole('main')
  }
  const janela = page.getByRole('dialog', { name: 'Dar um perfil' })
  await expect(janela).toBeVisible()
  return janela
}

test('a presidência dá um perfil com o motivo, vê quem deu e quando, e tira', async ({ page }) => {
  await page.goto('acessos')
  await expect(page.getByRole('heading', { name: 'Perfis de acesso', level: 1 })).toBeVisible()
  await expect(lista(page)).toBeVisible()

  // se uma rodada anterior parou no meio, começa do zero
  if (await linhaDoMinistro(page).isVisible()) {
    await tirarSecretariaDoMinistro(page, 'Sobra de um teste anterior')
    await expect(linhaDoMinistro(page)).toHaveCount(0)
  }

  const dar = await abrirDar(page)

  // só os 4 perfis da tela: o Administrador técnico, só a IEADESPA dá, no banco (S9-06)
  const perfis = page.getByRole('group', { name: 'O perfil' }).getByRole('radio')
  await expect(perfis).toHaveCount(4)
  await expect(page.getByRole('radio', { name: /Administrador técnico/ })).toHaveCount(0)
  // até quando: com o fim do mandato registrado no banco de teste, "Fim do mandato" ou "Outra data"; sem ele, só a data
  const outraData = dar.getByRole('button', { name: 'Outra data' })
  await expect(outraData.or(dar.getByLabel('A data', { exact: true })).first()).toBeVisible()
  if (await outraData.isVisible()) await outraData.click()

  // quem entra no sistema mas não é associado não aparece no "Para quem"
  await page.getByLabel('Para quem').fill(EMAIL_SEM_CADASTRO)
  await expect(page.getByRole('status').filter({ hasText: 'Ninguém com esse nome entre os associados ativos' })).toBeVisible()

  // o ministro fictício (associado ativo, com acesso ao sistema)
  await page.getByLabel('Para quem').fill(EMAIL_DO_MINISTRO)
  await page.getByRole('list', { name: 'Pessoas encontradas' }).getByRole('button', { name: new RegExp(`^${MINISTRO}`) }).click()
  await expect(page.getByText(`${MINISTRO} · tem acesso ao sistema`)).toBeVisible()
  // a pessoa tocada saiu da lista: o foco vai para o "Trocar a pessoa" (issue #179)
  await expect(page.getByRole('button', { name: `Trocar a pessoa (agora: ${MINISTRO})` })).toBeFocused()
  await page.getByRole('radio', { name: /^Secretaria/ }).check()

  // sem a data, não vai; ela não passa da máxima que a tela diz
  await page.getByRole('button', { name: 'Dar o perfil', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Escolha a data.')
  await expect(page.getByLabel('A data', { exact: true })).toHaveAccessibleDescription(/no máximo, \d{2}\/\d{2}\/\d{4}.*Escolha a data/)
  const ate = daquiA(10)
  await page.getByLabel('A data', { exact: true }).fill(ate.iso)

  // sem o motivo, não vai; o campo diz que é obrigatório e o leitor de tela lê o erro nele
  const motivo = page.getByLabel('O motivo')
  await expect(motivo).toHaveAttribute('aria-required', 'true')
  await page.getByRole('button', { name: 'Dar o perfil', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Escreva o motivo')
  await expect(motivo).toHaveAttribute('aria-invalid', 'true')
  await expect(motivo).toHaveAccessibleDescription(/fica na auditoria.*Escreva o motivo/)

  await page.getByLabel('O motivo').fill('Ajudar a conferir os pedidos da reunião (teste)')
  await page.getByRole('button', { name: 'Dar o perfil', exact: true }).click()
  await expect(mensagemNaTela(page, `Perfil Secretaria dado a ${MINISTRO}, até ${ate.br}. A pessoa recebe o aviso no sino.`)).toBeVisible()
  await expect(page).toHaveURL(/\/acessos$/)

  // na lista: quem deu e quando (o dia de Parauapebas; a coluna "Quem deu" só existe no computador) e até quando
  if (!noCelular(page)) {
    const hoje = new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Belem' })
    await expect(linhaDoMinistro(page)).toContainText(`, ${hoje}`)
  }
  await expect(linhaDoMinistro(page).getByText(new RegExp(`até ${ate.br}`)).filter({ visible: true })).toBeVisible()

  // mudar a data: nos 7 dias antes, a lista avisa que vence
  await linhaDoMinistro(page).getByRole('button', { name: `Mudar a data do perfil Secretaria de ${MINISTRO}` }).click()
  await expect(page).toHaveURL(/\/acessos\?perfil=/)
  await expect(janelaDaData(page)).toContainText(`Hoje: até ${ate.br}.`)
  const novaData = daquiA(5)
  await janelaDaData(page).getByLabel('A data', { exact: true }).fill(novaData.iso)
  await janelaDaData(page).getByLabel('O motivo').fill('A reunião foi antecipada (teste)')
  await janelaDaData(page).getByRole('button', { name: 'Guardar a data' }).click()
  await expect(mensagemNaTela(page, `Agora o perfil Secretaria de ${MINISTRO} vai até ${novaData.br}.`)).toBeVisible()
  await expect(page).toHaveURL(/\/acessos$/)
  await expect(linhaDoMinistro(page).getByText(/vence em 5 dias/).filter({ visible: true })).toBeVisible()

  // a mesma pessoa não recebe o mesmo perfil duas vezes
  await abrirDar(page)
  await page.getByLabel('Para quem').fill(EMAIL_DO_MINISTRO)
  await page.getByRole('list', { name: 'Pessoas encontradas' }).getByRole('button', { name: new RegExp(`^${MINISTRO}`) }).click()
  await page.getByRole('radio', { name: /^Secretaria/ }).check()
  if (await page.getByRole('button', { name: 'Outra data' }).isVisible()) await page.getByRole('button', { name: 'Outra data' }).click()
  await page.getByLabel('A data', { exact: true }).fill(ate.iso)
  await page.getByLabel('O motivo').fill('Repetido (teste)')
  await page.getByRole('button', { name: 'Dar o perfil', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('já tem o perfil Secretaria')
  if (noCelular(page)) await page.getByRole('button', { name: 'Voltar para os perfis' }).click()
  else await page.getByRole('dialog', { name: 'Dar um perfil' }).getByRole('button', { name: 'Cancelar' }).click()
  await expect(page).toHaveURL(/\/acessos$/)

  // tirar: o motivo também é obrigatório
  await abrirTirar(page)
  const janela = page.getByRole('dialog', { name: `Tirar o perfil Secretaria de ${MINISTRO}?` })
  await janela.getByRole('button', { name: 'Tirar o perfil' }).click()
  await expect(janela.getByRole('alert')).toContainText('Escreva o motivo')
  await janela.getByRole('button', { name: 'Cancelar' }).click()
  await expect(janela).toBeHidden()

  await tirarSecretariaDoMinistro(page, 'A reunião terminou (teste)')
  await expect(mensagemNaTela(page, `Perfil Secretaria tirado de ${MINISTRO}.`)).toBeVisible()
  await expect(linhaDoMinistro(page)).toHaveCount(0)
})

test('o Administrador técnico fica na lista, sem o "Tirar": só a IEADESPA o tira, pelo banco', async ({ page }) => {
  await page.goto('acessos')
  // o comep-teste tem o perfil dado na instalação, e ninguém o tira pela API (o banco barra)
  const tecnicos = lista(page).getByRole('listitem', { name: /, Administrador técnico$/ })
  await expect(tecnicos.first()).toBeVisible()
  for (const linha of await tecnicos.all()) {
    // o texto no lugar do botão (o "Quem deu" do leitor de tela também diz "Dado na instalação, ...")
    await expect(linha.getByText('Dado na instalação', { exact: true })).toBeVisible()
    await expect(linha.getByRole('button', { name: /^Tirar o perfil/ })).toHaveCount(0)
  }
})

test('"Dar um perfil": as pessoas não chegam, e o "Tentar de novo" não perde o que foi escrito (#179)', async ({ page }) => {
  // só a busca de quem pode receber um perfil (a do login também lê as pessoas)
  const quemPodeReceber = (url: URL) =>
    url.pathname.endsWith('/rest/v1/pessoas') && Boolean(url.searchParams.get('select')?.includes('numero_registro'))
  await page.route(quemPodeReceber, (rota) => rota.fulfill({ status: 400, json: { code: 'P0001', message: 'Falha simulada no teste.' } }))
  await page.goto('acessos')
  const dar = await abrirDar(page)
  await page.getByLabel('O motivo').fill('Ajudar a conferir os pedidos da reunião (teste)')
  await page.getByLabel('Para quem').fill(EMAIL_DO_MINISTRO)
  await expect(dar.getByRole('alert')).toContainText('Falha simulada no teste.')
  await page.unroute(quemPodeReceber)
  await dar.getByRole('button', { name: 'Tentar de novo' }).click()
  await expect(page.getByRole('list', { name: 'Pessoas encontradas' }).getByRole('button', { name: new RegExp(`^${MINISTRO}`) })).toBeVisible()
  await expect(page.getByLabel('Para quem')).toBeFocused()
  await expect(page.getByLabel('Para quem')).toHaveValue(EMAIL_DO_MINISTRO)
  await expect(page.getByLabel('O motivo')).toHaveValue('Ajudar a conferir os pedidos da reunião (teste)')
})

test('no celular, o "voltar" do telefone fecha o "Dar um perfil"; no computador, o Esc fecha a janela', async ({ page }) => {
  await page.goto('acessos')
  await expect(lista(page)).toBeVisible()
  await abrirDar(page)
  if (noCelular(page)) await page.goBack()
  else await page.keyboard.press('Escape')
  await expect(page).toHaveURL(/\/acessos$/)
  await expect(page.getByRole('heading', { name: 'Perfis de acesso', level: 1 })).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})
