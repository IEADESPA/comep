// A diretoria da igreja muda sem ata nova (rodada 40, aprovada em 08/12/2026; issues #125 e #126):
//   * o cargo que faltou, acrescentado à MESMA ata (quem preside manda; a secretaria confere pela ata que já está lá);
//   * a eleição parcial (só os cargos eleitos; quem sai deixa o cargo na véspera da posse do novo);
//   * o mandato máximo pelo estatuto, que a secretaria informa (só avisa);
//   * o cargo lançado por engano: tirar, a lista dos tirados e devolver (#244, aprovada em 31/12/2026). O de Presidente está em
//     quem-preside.spec.ts.
// As regras do banco estão em testes/banco/diretoria_completar_parcial.test.ts e cargo_por_engano.test.ts; aqui, as telas de ponta a ponta.
// Dados FICTÍCIOS do banco de teste. A igreja criada aqui é arquivada no fim (nada se apaga). Na igreja fixa de quem
// preside, o cargo mandado é RECUSADO, para a diretoria dela nunca mudar (o recusado fica no histórico, como no D-10).
import { expect, test, type Page } from './base'
import {
  abrirAbaDaIgreja,
  arquivarIgrejaAberta,
  arquivoDaSessao,
  cadastrarIgreja,
  comLimpeza,
  mensagemNaTela,
  noCelular,
  pdfFicticio,
  sufixoUnico,
  trocarPara,
} from './ajuda'

test.use({ storageState: arquivoDaSessao('presidencia') })

/** A data de daqui a N dias (aaaa-mm-dd), no fuso de Parauapebas. */
const dia = (dias: number) => new Date(Date.now() + dias * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'America/Belem' })

test('pela ficha da igreja: o limite do estatuto, a ata, o cargo acrescentado à mesma ata e a eleição parcial e o cargo tirado por engano', { tag: '@so-computador' }, async ({ page }, info) => {
  test.setTimeout(240_000)
  const sufixo = sufixoUnico(info.project.name)
  const igreja = `Igreja Diretoria E2E ${sufixo}`
  await cadastrarIgreja(page, { nome: igreja })
  await comLimpeza(
    page,
    async () => {
      await abrirAbaDaIgreja(page, 'Diretoria')

      // o mandato máximo pelo estatuto (pergunta 1 da rodada 40): a secretaria informa; só avisa
      const estatuto = page.getByRole('form', { name: 'Mandato máximo pelo estatuto' })
      await estatuto.getByLabel('Mandato máximo pelo estatuto').selectOption('4')
      await estatuto.getByRole('button', { name: 'Salvar' }).click()
      await expect(mensagemNaTela(page, 'Mandato do estatuto salvo.')).toBeVisible()

      // a ata pela igreja (entra já conferida): presidente e tesoureiro, posse há 30 dias, os 4 anos do padrão
      await page.getByText('Registrar a ata nova pela igreja').click()
      const ata = page.getByRole('form', { name: 'Mandar: Ata da diretoria' })
      await ata.getByLabel('Posse (data da ata)').fill(dia(-30))
      await expect(ata.getByLabel('Fim do mandato')).not.toHaveValue('')
      await ata.getByLabel('Nome completo 1', { exact: true }).fill('Presidente Fictício da Igreja')
      await ata.getByLabel('Nome completo 4', { exact: true }).fill('Tesoureiro Fictício Antigo')
      await ata.getByLabel('Escolher os arquivos do documento').setInputFiles(pdfFicticio('ata.pdf'))
      await ata.getByRole('button', { name: 'Registrar a ata' }).click()
      await expect(mensagemNaTela(page, 'Ata registrada pela secretaria (já conferida).')).toBeVisible()
      const vigor = page.getByRole('list', { name: 'Diretoria em vigor' })
      await expect(vigor).toContainText('Tesoureiro Fictício Antigo')

      // o cargo que faltou, na MESMA ata (#125): pela secretaria, entra já conferido, com o mandato da ata
      await page.getByRole('button', { name: 'Acrescentar cargo à ata' }).click()
      const mais = page.getByRole('form', { name: 'Acrescentar cargo à ata' })
      await mais.getByLabel('Cargo 1', { exact: true }).fill('1º Vice-presidente')
      await mais.getByLabel('Nome completo 1', { exact: true }).fill('Vice Fictício da Igreja')
      await expect(mais.getByRole('status')).toContainText('A diretoria continua valendo até')
      await mais.getByRole('button', { name: 'Acrescentar à ata' }).click()
      await expect(mensagemNaTela(page, 'Cargos acrescentados à ata (já conferidos).')).toBeVisible()
      await expect(vigor).toContainText('Vice Fictício da Igreja')

      // a eleição parcial do tesoureiro, com a posse hoje (#126): quem sai deixa o cargo ontem, a véspera da posse
      await page.getByRole('button', { name: 'Registrar a eleição parcial' }).click()
      const cargos = page.getByRole('form', { name: 'Eleição parcial: os cargos eleitos' })
      await cargos.getByLabel('Data da posse').fill(dia(0))
      await cargos.getByLabel('Escolher a ata da eleição parcial').setInputFiles(pdfFicticio('eleicao-parcial.pdf'))
      await cargos.getByRole('checkbox', { name: /Tesoureiro/ }).check()
      await cargos.getByLabel(/^Nome completo \d+$/).fill('Tesoureiro Fictício Novo')
      await cargos.getByRole('button', { name: 'Continuar' }).click()
      const confira = page.getByRole('form', { name: 'Eleição parcial: confira e mande' })
      await expect(confira).toContainText('Tesoureiro Fictício Novo')
      await expect(confira.getByRole('status')).toContainText('A diretoria continua valendo até')
      await confira.getByRole('button', { name: 'Registrar a eleição parcial' }).click()
      await expect(mensagemNaTela(page, 'Eleição parcial registrada (já conferida).')).toBeVisible()
      await expect(vigor).toContainText('Tesoureiro Fictício Novo')
      await expect(vigor).not.toContainText('Tesoureiro Fictício Antigo')
      await expect(vigor).toContainText('Vice Fictício da Igreja')

      // o eleito da parcial era engano (#244): antes de confirmar, a tela diz quem volta; tirado, o antigo está no cargo de novo
      await page.getByRole('button', { name: 'Tirar cargo lançado por engano' }).click()
      const tirar = page.getByRole('form', { name: 'Tirar cargo lançado por engano' })
      await expect(tirar.getByRole('button', { name: 'Tirar da diretoria' })).toBeDisabled()
      await tirar.getByRole('radio', { name: /Tesoureiro Fictício Novo/ }).check()
      await expect(tirar).toContainText('Tesoureiro Fictício Antigo volta para o cargo de')
      await tirar.getByLabel('Por que foi engano').fill('Nome de outra igreja (teste automático)')
      await tirar.getByRole('button', { name: 'Tirar da diretoria' }).click()
      await expect(mensagemNaTela(page, 'Cargo tirado da diretoria.')).toBeVisible()
      await expect(vigor).not.toContainText('Tesoureiro Fictício Novo')
      await expect(vigor).toContainText('Tesoureiro Fictício Antigo')

      // os tirados ficam no pé da diretoria, com o motivo; devolver pede o porquê, e a diretoria fica como estava
      const tirados = page.getByRole('list', { name: 'Cargos tirados por engano' })
      await expect(tirados).toContainText('Tesoureiro Fictício Novo')
      await expect(tirados).toContainText('“Nome de outra igreja (teste automático)”')
      await tirados.getByRole('button', { name: 'Devolver à diretoria' }).click()
      const janela = page.getByRole('dialog', { name: 'Devolver Tesoureiro Fictício Novo à diretoria?' })
      await janela.getByRole('button', { name: 'Sim, devolver' }).click()
      await expect(janela).toContainText('Escreva por que devolver')
      await janela.getByLabel('Por que devolver').fill('O nome está na ata (teste automático)')
      await janela.getByRole('button', { name: 'Sim, devolver' }).click()
      await expect(mensagemNaTela(page, 'Cargo devolvido à diretoria.')).toBeVisible()
      await expect(vigor).toContainText('Tesoureiro Fictício Novo')
      await expect(vigor).not.toContainText('Tesoureiro Fictício Antigo')
      await expect(tirados).toHaveCount(0)
    },
    () => arquivarIgrejaAberta(page),
  )
})

// ---------------------------------------------------------------------
// Quem preside manda o cargo que faltou; a secretaria confere na página própria e recusa (a igreja fixa não muda)
// ---------------------------------------------------------------------

const IGREJA_FIXA = 'Igreja Fictícia do Presidente (teste)'

/** A fila da secretaria: os cargos acrescentados da igreja fixa que ainda esperam (de uma rodada que parou no meio). */
const esperandoNaFila = (page: Page) =>
  page.getByRole('list', { name: 'Documentos para conferir' }).getByRole('listitem', { name: `${IGREJA_FIXA}: Cargo acrescentado` })

async function recusarNaPagina(page: Page, motivo: string) {
  await page.getByRole('button', { name: 'Recusar', exact: true }).click()
  const recusa = page.getByRole('form', { name: 'Recusar a mudança da diretoria' })
  await recusa.getByLabel('Motivo *').fill(motivo)
  await recusa.getByRole('button', { name: 'Recusar', exact: true }).click()
  await expect(mensagemNaTela(page, 'Cargo acrescentado: recusado. Quem preside recebe o motivo no sino.')).toBeVisible()
}

/** O mandato máximo do estatuto na ficha da igreja: muda e devolve o de antes ('' = não informado). */
async function mudarEstatuto(page: Page, igrejaId: string, anos: string): Promise<string> {
  await page.goto(`igrejas/${igrejaId}/diretoria`)
  const form = page.getByRole('form', { name: 'Mandato máximo pelo estatuto' })
  await expect(form).toBeVisible()
  const campo = form.getByLabel('Mandato máximo pelo estatuto')
  const antes = await campo.inputValue()
  if (antes !== anos) {
    await campo.selectOption(anos)
    await form.getByRole('button', { name: 'Salvar' }).click()
    await expect(mensagemNaTela(page, 'Mandato do estatuto salvo.')).toBeVisible()
  }
  return antes
}

async function abrirAFila(page: Page) {
  await page.goto('igrejas/conferir/documentos')
  await expect(page.getByRole('heading', { name: /^Documentos das igrejas/ })).toBeVisible()
}

test('quem preside acrescenta o cargo à mesma ata; a secretaria abre pela fila, vê a ata e os nomes, e recusa com o motivo', async ({ page }, info) => {
  test.setTimeout(180_000)
  const marca = sufixoUnico(info.project.name)
  const vogal = `Vogal Fictício ${marca}`
  const motivo = `Teste automático ${marca}: o nome não está na ata.`

  // sobras de uma rodada que parou no meio: a secretaria recusa antes de começar
  await abrirAFila(page)
  for (let n = await esperandoNaFila(page).count(); n > 0; n--) {
    await esperandoNaFila(page).first().getByRole('link', { name: /^Conferir:/ }).click()
    await recusarNaPagina(page, 'Sobra de um teste automático.')
  }

  // quem preside: Minha igreja › Diretoria › "Faltou um cargo nesta ata"
  await trocarPara(page, 'presidenteIgreja')
  await page.goto('minha-igreja/diretoria')
  await page.getByRole('link', { name: /^Faltou um cargo nesta ata/ }).click()
  await expect(page).toHaveURL(/\/minha-igreja\/diretoria\/acrescentar$/)
  const form = page.getByRole('form', { name: 'Acrescentar cargo à ata' })
  await form.getByLabel('Cargo 1', { exact: true }).fill('Vogal')
  await form.getByLabel('Nome completo 1', { exact: true }).fill(vogal)
  await form.getByRole('button', { name: 'Mandar para a secretaria conferir' }).click()
  await expect(page).toHaveURL(/\/minha-igreja\/diretoria$/)
  await expect(mensagemNaTela(page, 'Cargos enviados: a secretaria vai conferir pela ata.')).toBeVisible()
  const linha = page.getByRole('list', { name: 'Diretoria da igreja' }).getByRole('listitem').filter({ hasText: vogal })
  await expect(linha).toContainText('Esperando a secretaria')
  await expect(page.getByRole('region', { name: 'E agora' })).toContainText('A secretaria confere pela ata')

  // a secretaria: a fila diz o tipo; a página de conferir mostra a ata que já está lá e o nome a procurar
  await trocarPara(page, 'presidencia')
  await abrirAFila(page)
  await expect(esperandoNaFila(page)).toHaveCount(1)
  await esperandoNaFila(page).getByRole('link', { name: /^Conferir:/ }).click()
  await expect(page).toHaveURL(/\/igrejas\/conferir\/documentos\/diretoria\//)
  const paginaDeConferir = page.url()
  await expect(page.getByRole('heading', { name: 'Conferir a diretoria', level: 1 })).toBeVisible()
  await expect(page.getByText(IGREJA_FIXA, { exact: true })).toBeVisible()
  await expect(page.getByRole('list', { name: 'Cargos para conferir' })).toContainText(`Vogal · cargo novo`)
  await expect(page.getByRole('list', { name: 'Cargos para conferir' })).toContainText(vogal)
  // no celular, como no desenho, sem o "Ao aceitar" do lado
  if (!noCelular(page)) await expect(page.getByRole('region', { name: 'Ao aceitar' })).toContainText('a validade da diretoria')
  await expect(page.getByRole('status').filter({ hasText: 'do estatuto' })).toHaveCount(0)

  // o mandato máximo do estatuto menor que o da ata: a secretaria vê o aviso ao conferir (resposta 1 da rodada 40, B1
  // do portão de 09/12/2026); depois, o limite volta a ser o de antes
  const ficha = await page.locator('.conferir-diretoria-igreja a').getAttribute('href')
  const igrejaId = /igrejas\/([0-9a-f-]{36})\/diretoria/.exec(ficha ?? '')?.[1]
  expect(igrejaId).toBeTruthy()
  let antes: string | null = null
  await comLimpeza(
    page,
    async () => {
      antes = await mudarEstatuto(page, igrejaId as string, '1')
      await page.goto(paginaDeConferir)
      await expect(page.getByRole('status').filter({ hasText: 'Passa de 1 ano do estatuto' })).toContainText('o estatuto desta igreja diz até 1 ano')
      await recusarNaPagina(page, motivo)
    },
    async () => {
      if (antes !== null && antes !== '1') await mudarEstatuto(page, igrejaId as string, antes)
    },
  )
  await abrirAFila(page)
  await expect(esperandoNaFila(page)).toHaveCount(0)

  // quem preside vê a recusa com o motivo, e a diretoria em vigor não mudou
  await trocarPara(page, 'presidenteIgreja')
  await page.goto('minha-igreja/diretoria')
  await expect(page.getByText('A secretaria recusou o cargo acrescentado')).toBeVisible()
  await expect(page.getByText(motivo)).toBeVisible()
  await expect(page.getByRole('list', { name: 'Diretoria da igreja' })).not.toContainText(vogal)
})
