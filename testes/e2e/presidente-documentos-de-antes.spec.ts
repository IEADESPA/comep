// Antes da reunião (decisão do presidente de 07/12/2026; portão do ramo fase-5.5/antes-da-reuniao, achado A1): o caso
// real do presidente. Ele é ministro, preside a igreja dele e tem o perfil Presidência; lançou os 4 documentos da igreja
// pela ficha, na tela de antes (sem dizer o caminho), e eles ficaram esperando a conferência: ninguém conferia o que ele
// mesmo mandou. Com a migração 20261207120000, o documento sem o caminho gravado pode ser conferido por quem o lançou,
// se ele é da secretaria ou da presidência: ele confere os 4 sozinho, a diretoria da ata passa a valer e a igreja volta
// a ser regular, sem pendências.
// A igreja nova sem os documentos NÃO fica suspensa (tem os 30 dias: PROJETO.md, 4.3, e cadastros.spec.ts). Para provar a
// volta, a presidência a deixa suspensa de fato antes: lança pela ficha o alvará que venceu ontem (o histórico, como na
// regularizacao.spec.ts). A mesma conta foi provada no banco (PGlite), depois da migração: cadastrada, "regular"; com o
// alvará vencido, "suspensa"; depois dos 4 conferidos por ele, "regular", sem pendências nem vencidos.
// A "tela de antes" é simulada aqui: a rota tira do pedido o `pela_secretaria`, como o site antigo mandava.
// Com os 4 na fila, confere também que a igreja arquivada sai da fila e do número do menu (defeito de 07/12/2026).
// Roda só depois que a migração 20261207120000_antes_da_reuniao estiver no comep-teste.
// Dados FICTÍCIOS do banco de teste; o perfil dado aqui é tirado e o pastor e a igreja são arquivados no fim.
import { expect, test, type Locator, type Page } from './base'
import {
  abrirAbaDaIgreja,
  arquivarAssociadoSeAberto,
  arquivarIgrejaDoPastorDeTeste,
  arquivoDaSessao,
  cadastrarIgreja,
  comLimpeza,
  criarAssociadoComLogin,
  funcoesDoModulo,
  mensagemNaTela,
  nomeDaFuncao,
  pdfFicticio,
  sufixoUnico,
  trocarPara,
} from './ajuda'

test.use({ storageState: arquivoDaSessao('presidencia') })

const ENVIAR_DOCUMENTO = '**/rest/v1/rpc/enviar_documento_igreja*'
const FICHAS = '**/rest/v1/rpc/fichas_das_igrejas*'

/** Igrejas › Para conferir › Documentos: o número do título ("Documentos das igrejas (N)"), depois de a lista carregar. */
async function documentosNaFila(page: Page): Promise<number> {
  const titulo = page.getByRole('heading', { name: /^Documentos das igrejas \(\d+\)$/ })
  await expect(titulo).toBeVisible()
  return Number(/\((\d+)\)/.exec((await titulo.textContent()) ?? '')?.[1])
}

/** O número ao lado da subfunção Documentos no menu do módulo (", N pendentes"; sem número, 0). */
async function documentosNoMenu(page: Page): Promise<number> {
  const link = (await funcoesDoModulo(page)).getByRole('link', { name: nomeDaFuncao('Documentos') })
  await expect(link).toBeVisible()
  return Number(/, (\d+) pendentes?/.exec((await link.textContent()) ?? '')?.[1] ?? 0)
}

/** A data de daqui a N dias (aaaa-mm-dd), no fuso de Parauapebas. */
const dia = (dias: number) => new Date(Date.now() + dias * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'America/Belem' })
const br = (iso: string) => iso.split('-').reverse().join('/')
/** O último dia do alvará vencido: ontem (se ontem foi 31/12, anteontem, porque o alvará de 31/12 tem a tolerância de janeiro). */
const ontemSemTolerancia = () => (dia(-1).endsWith('-12-31') ? dia(-2) : dia(-1))

const listaDePerfis = (page: Page) => page.getByRole('list', { name: 'Perfis dados à mão' })

/**
 * Na ficha da igreja (aba Documentos), manda um documento e confere o selo dele na lista: "Conferido" (a presidência,
 * pela ficha) ou "Esperando a conferência" (o presidente, com a rota da tela de antes).
 */
async function mandarPelaFicha(page: Page, documento: string, selo: 'Conferido' | 'Esperando a conferência', preencher?: (form: Locator) => Promise<void>) {
  if (!(await page.getByRole('form', { name: 'Mandar um documento' }).isVisible())) await page.getByText('Mandar um documento pela igreja').click()
  const form = page.getByRole('form', { name: 'Mandar um documento' })
  await form.getByRole('combobox', { name: 'Documento' }).selectOption({ label: documento })
  if (preencher) await preencher(form)
  await form.getByLabel('Escolher os arquivos do documento').setInputFiles(pdfFicticio(`${documento}.pdf`))
  await form.getByRole('button', { name: 'Mandar o documento' }).click()
  await expect(mensagemNaTela(page, `${documento}: enviado.`)).toBeVisible()
  await expect(page.getByRole('listitem', { name: documento }).filter({ hasText: selo })).toBeVisible()
}

/** Limpeza que não trava: a presidência tira o perfil Presidência do pastor de teste, se ele ainda tiver. */
async function tirarPresidenciaSeTiver(page: Page, pastor: string) {
  await trocarPara(page, 'presidencia')
  await page.goto('acessos')
  await expect(listaDePerfis(page)).toBeVisible()
  const linha = listaDePerfis(page).getByRole('listitem', { name: `${pastor}, Presidência` })
  if ((await linha.count()) === 0) return
  await linha.getByRole('button', { name: `Tirar o perfil Presidência de ${pastor}` }).click()
  const janela = page.getByRole('dialog', { name: `Tirar o perfil Presidência de ${pastor}?` })
  await janela.getByLabel('O motivo').fill('Fim do teste do caso do presidente (teste)')
  await janela.getByRole('button', { name: 'Tirar o perfil' }).click()
  await expect(mensagemNaTela(page, `Perfil Presidência tirado de ${pastor}.`)).toBeVisible()
}

test('o presidente confere sozinho os 4 documentos que lançou pela tela de antes: a diretoria vale e a igreja suspensa volta a ser regular, sem pendências (A1)', { tag: '@so-computador' }, async ({ page }, info) => {
  test.setTimeout(240_000)
  const sufixo = sufixoUnico(info.project.name)
  const igreja = `Igreja do Presidente E2E ${sufixo}`
  const pastor = `Presidente E2E ${sufixo}`
  const email = `e2e.presidente.antes.${sufixo}@example.com`
  let endereco = ''

  await comLimpeza(
    page,
    async () => {
      // 1. A presidência cadastra a igreja (sem os documentos ela fica regular, com os 30 dias) e lança pela ficha o
      //    alvará que venceu ontem (o histórico): ele entra conferido e a igreja fica suspensa hoje
      await trocarPara(page, 'presidencia')
      endereco = await cadastrarIgreja(page, { nome: igreja })
      await abrirAbaDaIgreja(page, 'Documentos')
      await mandarPelaFicha(page, 'Alvará de licenciamento', 'Conferido', async (form) => {
        await form.getByLabel('Vale a partir de *').fill(dia(-366))
        await form.getByLabel('Vale até *').fill(ontemSemTolerancia())
      })
      await abrirAbaDaIgreja(page, 'Situação')
      await expect(page.getByRole('region', { name: 'A igreja', exact: true })).toContainText('Suspensa')
      await expect(page.getByText(`Suspensa desde ${br(dia(0))}`)).toBeVisible()

      // 2. O pastor presidente dela (ministro associado, com login) recebe também o perfil Presidência
      const sessaoDoPresidente = await criarAssociadoComLogin(page, { nome: pastor, email, senha: 'SenhaE2e123', igreja, pastorPresidente: true })
      await trocarPara(page, 'presidencia')
      await page.goto('acessos')
      await page.getByRole('button', { name: 'Dar um perfil' }).click()
      await page.getByLabel('Para quem').fill(email)
      await page.getByRole('list', { name: 'Pessoas encontradas' }).getByRole('button', { name: new RegExp(`^${pastor}`) }).click()
      await page.getByRole('radio', { name: /^Presidência/ }).check()
      await page.getByLabel('O motivo').fill('O caso do presidente que preside a própria igreja (teste)')
      await page.getByRole('button', { name: 'Dar o perfil', exact: true }).click()
      await expect(mensagemNaTela(page, `Perfil Presidência dado a ${pastor}.`)).toBeVisible()

      // 3. Ele lança os 4 documentos pela ficha da igreja, na tela de antes (sem o caminho): ficam esperando
      await trocarPara(page, sessaoDoPresidente)
      await page.route(ENVIAR_DOCUMENTO, async (rota) => {
        const corpo = rota.request().postDataJSON() as { p_dados: Record<string, unknown> }
        delete corpo.p_dados.pela_secretaria
        await rota.continue({ postData: JSON.stringify(corpo) })
      })
      await page.goto(`${endereco}/documentos`)
      await mandarPelaFicha(page, 'Estatuto da igreja', 'Esperando a conferência')
      await mandarPelaFicha(page, 'Cartão CNPJ', 'Esperando a conferência')
      await mandarPelaFicha(page, 'Alvará de licenciamento', 'Esperando a conferência', async (form) => {
        await form.getByLabel('Vale a partir de *').fill(dia(-30))
        await form.getByLabel('Vale até *').fill(dia(300))
      })
      await mandarPelaFicha(page, 'Ata da diretoria', 'Esperando a conferência', async (form) => {
        await form.getByLabel('Posse (data da ata)').fill(dia(-30))
        await form.getByLabel('Nome completo 1').fill('Presidente Fictício da Igreja')
      })
      await page.unroute(ENVIAR_DOCUMENTO)
      await expect(page.getByRole('region', { name: 'A igreja', exact: true })).toContainText('4 itens para conferir')
      // na fila de Igrejas › Para conferir › Documentos, cada documento vem com o nome da igreja dele, nunca o "Igreja"
      // genérico (o comep-teste passa de 1000 igrejas, o limite de uma leitura: a fila lê só as fichas das igrejas dos
      // documentos; e2e de 07/12/2026)
      await page.goto('igrejas/conferir/documentos')
      const fila = page.getByRole('list', { name: 'Documentos para conferir' })
      await expect(fila.getByRole('link', { name: igreja, exact: true })).toHaveCount(4)
      await expect(fila.getByRole('link', { name: 'Igreja', exact: true })).toHaveCount(0)
      // a igreja arquivada sai da fila e do número do menu (defeito de 07/12/2026: o documento pendente da igreja
      // arquivada ficava na fila). A ficha dela vem arquivada só na resposta: a de verdade fica aberta, para ele conferir
      // os 4 e a limpeza arquivar a igreja no fim
      await expect.poll(() => documentosNoMenu(page)).toBeGreaterThanOrEqual(4)
      const naFila = await documentosNaFila(page)
      const noMenu = await documentosNoMenu(page)
      const idDaIgreja = /\/igrejas\/([0-9a-f-]{36})/.exec(endereco)?.[1] ?? ''
      expect(idDaIgreja).not.toBe('')
      await page.route(FICHAS, async (rota) => {
        const resposta = await rota.fetch()
        const fichas: unknown = await resposta.json()
        const arquivada = (f: { id: string }) => (f.id === idDaIgreja ? { ...f, arquivado_em: new Date().toISOString() } : f)
        await rota.fulfill({ response: resposta, json: Array.isArray(fichas) ? fichas.map(arquivada) : fichas })
      })
      await page.reload()
      await expect.poll(() => documentosNaFila(page)).toBe(naFila - 4)
      await expect(fila.getByRole('link', { name: igreja, exact: true })).toHaveCount(0)
      await expect.poll(() => documentosNoMenu(page)).toBe(noMenu - 4)
      // Tira a rota só depois de entregar o que ela ainda segura: o menu do módulo também lê as fichas (a situação das
      // igrejas) e, com o banco lento, esse pedido ainda está no handler. O page.unroute faria o Playwright continuar
      // sozinho o pedido em andamento, e o fulfill que chega depois falharia com "Route is already handled!"
      // (verificação do GitHub de 08/12/2026). Neste ponto, é a única rota da página.
      await page.unrouteAll({ behavior: 'wait' })
      await page.goto(`${endereco}/documentos`)

      // 4. Ele mesmo confere: os 3 documentos na lista e a ata na Diretoria ("Conferir e aceitar")
      for (const documento of ['Estatuto da igreja', 'Cartão CNPJ', 'Alvará de licenciamento']) {
        await page.getByRole('listitem', { name: documento }).filter({ hasText: 'Esperando a conferência' }).getByRole('button', { name: 'Conferir' }).click()
        await expect(mensagemNaTela(page, `${documento}: conferido.`)).toBeVisible()
      }
      await abrirAbaDaIgreja(page, 'Diretoria')
      await page.getByRole('region', { name: 'Mudança da diretoria para conferir' }).getByRole('button', { name: 'Conferir e aceitar' }).click()
      await expect(mensagemNaTela(page, 'Diretoria conferida e aceita.')).toBeVisible()
      await expect(page.getByRole('list', { name: 'Diretoria em vigor' })).toContainText('Presidente Fictício da Igreja')

      // 5. A igreja, que estava suspensa, volta a ser regular, sem pendências e sem nada esperando
      await abrirAbaDaIgreja(page, 'Situação')
      const cabecalho = page.getByRole('region', { name: 'A igreja', exact: true })
      await expect(cabecalho).toContainText('Regular')
      await expect(cabecalho).not.toContainText('para conferir')
      await expect(page.getByText(/^Suspensa desde/)).toHaveCount(0)
      await expect(page.getByRole('list', { name: 'O que falta' })).toHaveCount(0)
      await abrirAbaDaIgreja(page, 'Documentos')
      await expect(page.getByRole('list', { name: 'Documentos da igreja' }).getByText('Esperando a conferência')).toHaveCount(0)
    },
    async () => {
      // Limpeza: tira o perfil, arquiva o pastor e a igreja de teste, com a recusa do que ainda esperar a conferência
      // (nada se apaga)
      // as rotas que ficaram, se o passo parou no meio: sem o erro do pedido que ainda estiver num handler
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      await tirarPresidenciaSeTiver(page, pastor)
      await arquivarAssociadoSeAberto(page, pastor)
      if (endereco) await arquivarIgrejaDoPastorDeTeste(page, igreja, endereco)
    },
  )
})
