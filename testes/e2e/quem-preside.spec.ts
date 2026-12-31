// Quem preside a igreja? (#160; telas 9.31 e 9.32 da rodada 160, aprovadas em 21/12/2026): a eleição parcial conferida que
// não deixa claro se quem preside a igreja mudou vira pendência, com o prazo de 7 dias da posse. O caminho inteiro, pela
// presidência do COMEP (a pendência é dela e da secretaria, com o mesmo item no Início e o mesmo bloco na ficha): a parcial
// que elege "<presidente> Filho" só pelo nome, o item em "Precisa de você", o selo e o bloco da ficha da igreja e o
// "Continua com ...", com "Como você conferiu".
// E o cargo de Presidente lançado por engano (#244): tirado, a pendência diz o motivo, e ela some com o cargo certo lançado.
// As regras do banco (quando abre, quem acerta, o prazo) estão em testes/banco/quem_preside.test.ts e cargo_por_engano.test.ts.
// Roda só depois que as migrações 20261221160000_quem_preside e 20261231200000_cargo_por_engano estiverem no comep-teste.
// Dados FICTÍCIOS do banco de teste, com o nome próprio de cada rodada: a sobra de uma rodada que parou no meio não
// atrapalha a seguinte. O ministro e a igreja criados aqui são arquivados no fim (nada se apaga); a igreja arquivada também
// tira a pendência da lista, se o teste parar antes do "Continua com ...".
import { expect, test, type Locator, type Page } from './base'
import {
  arquivarAssociadoSeAberto,
  arquivarIgrejaAberta,
  arquivoDaSessao,
  cadastrarIgreja,
  cadastrarMinistro,
  comLimpeza,
  dataBr,
  esperarNaTela,
  mensagemNaTela,
  pdfFicticio,
  sufixoUnico,
} from './ajuda'

test.use({ storageState: arquivoDaSessao('presidencia') })

/** A data de daqui a N dias (aaaa-mm-dd), no fuso de Parauapebas. */
const dia = (dias: number) => new Date(Date.now() + dias * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'America/Belem' })

/** Abre o Início, espera o "Precisa de você" carregar e devolve o item da dúvida desta igreja (que pode não existir). */
async function itemNoInicio(page: Page, igreja: string): Promise<Locator> {
  await page.goto('painel')
  const lista = page.getByRole('list', { name: 'Precisa de você' })
  await esperarNaTela(page, lista.or(page.getByText('Nada esperando por você agora.', { exact: true })), 'o "Precisa de você" do Início')
  return lista.getByRole('link').filter({ hasText: `Quem preside a ${igreja}?` })
}

test('a eleição parcial em dúvida vira item no Início e bloco na ficha da igreja, e o "Continua com ..." acerta', async ({ page }, info) => {
  test.setTimeout(240_000)
  const sufixo = sufixoUnico(info.project.name)
  const igreja = `Igreja Quem Preside E2E ${sufixo}`
  const presidente = `Ministro Quem Preside E2E ${sufixo}`
  const eleito = `${presidente} Filho`
  const posse = dia(0)
  const prazo = dataBr(dia(7))
  let endereco = ''

  await comLimpeza(
    page,
    async () => {
      // a igreja, com quem tem o acesso de presidente dela
      endereco = await cadastrarIgreja(page, { nome: igreja })
      await cadastrarMinistro(page, { nome: presidente, igreja, pastorPresidente: true })

      // a ata da diretoria e a eleição parcial, lançadas pela ficha (entram já conferidas)
      await page.goto(`${endereco}/diretoria`)
      await page.getByText('Registrar a ata nova pela igreja').click()
      const ata = page.getByRole('form', { name: 'Mandar: Ata da diretoria' })
      await ata.getByLabel('Posse (data da ata)').fill(dia(-30))
      await expect(ata.getByLabel('Fim do mandato')).not.toHaveValue('')
      await ata.getByLabel('Nome completo 1', { exact: true }).fill(presidente)
      await ata.getByLabel('Escolher os arquivos do documento').setInputFiles(pdfFicticio('ata.pdf'))
      await ata.getByRole('button', { name: 'Registrar a ata' }).click()
      await expect(mensagemNaTela(page, 'Ata registrada pela secretaria (já conferida).')).toBeVisible()
      const duvida = page.getByRole('region', { name: 'Quem preside a igreja?' })
      await expect(duvida).toHaveCount(0)

      await page.getByRole('button', { name: 'Registrar a eleição parcial' }).click()
      const cargos = page.getByRole('form', { name: 'Eleição parcial: os cargos eleitos' })
      await cargos.getByLabel('Data da posse').fill(posse)
      await cargos.getByLabel('Escolher a ata da eleição parcial').setInputFiles(pdfFicticio('eleicao-parcial.pdf'))
      await cargos.getByRole('checkbox', { name: /Presidente/ }).check()
      await cargos.getByLabel(/^Nome completo \d+$/).fill(eleito)
      await cargos.getByRole('button', { name: 'Continuar' }).click()
      await page.getByRole('form', { name: 'Eleição parcial: confira e mande' }).getByRole('button', { name: 'Registrar a eleição parcial' }).click()
      await expect(mensagemNaTela(page, 'Eleição parcial registrada (já conferida).')).toBeVisible()

      // o item no Início, no prazo (7 dias da posse), leva à ficha da igreja › Diretoria
      const item = await itemNoInicio(page, igreja)
      await expect(item).toContainText(`não deixa claro · acertar até ${prazo}`)
      await item.click()
      await expect(page).toHaveURL(`${endereco}/diretoria`)

      // a ficha: o selo no cabeçalho e o bloco, com quem foi eleito e quem tem o acesso
      const cabecalho = page.getByRole('region', { name: 'A igreja', exact: true })
      await expect(cabecalho).toContainText(`Quem preside: acertar até ${prazo.slice(0, 5)}`)
      await expect(duvida).toContainText(`O acesso continua com ${presidente} até alguém acertar`)
      await expect(duvida.getByText(eleito, { exact: true }).filter({ visible: true })).toBeVisible()

      // "Continua com ...": a janela pede como a pessoa conferiu; a pendência sai da ficha e do Início
      await duvida.getByRole('button', { name: `Continua com ${presidente}` }).click()
      const janela = page.getByRole('dialog', { name: `${presidente} continua presidindo a igreja?` })
      await janela.getByLabel('Como você conferiu').fill('Conferi com a igreja (teste automático)')
      await janela.getByRole('button', { name: `Sim, continua com ${presidente}` }).click()
      await expect(mensagemNaTela(page, `Quem preside a igreja: acertado. O acesso continua com ${presidente}.`)).toBeVisible()
      await expect(duvida).toHaveCount(0)
      await expect(cabecalho).not.toContainText('Quem preside:')
      await expect(await itemNoInicio(page, igreja)).toHaveCount(0)
    },
    async () => {
      await arquivarAssociadoSeAberto(page, presidente)
      if (!endereco) return
      await page.goto(endereco)
      await arquivarIgrejaAberta(page)
    },
  )
})

test('o Presidente lançado por engano: tirar não muda o acesso, a pendência diz por quê, e o cargo certo a fecha', { tag: '@so-computador' }, async ({ page }, info) => {
  test.setTimeout(240_000)
  const sufixo = sufixoUnico(info.project.name)
  const igreja = `Igreja Cargo Errado E2E ${sufixo}`
  const presidente = `Ministro Cargo Errado E2E ${sufixo}`
  const errado = `Outro Fictício ${sufixo}`
  let endereco = ''

  await comLimpeza(
    page,
    async () => {
      endereco = await cadastrarIgreja(page, { nome: igreja })
      await cadastrarMinistro(page, { nome: presidente, igreja, pastorPresidente: true })

      // a ata lançada com o nome errado no cargo de Presidente, e um tesoureiro
      await page.goto(`${endereco}/diretoria`)
      await page.getByText('Registrar a ata nova pela igreja').click()
      const ata = page.getByRole('form', { name: 'Mandar: Ata da diretoria' })
      await ata.getByLabel('Posse (data da ata)').fill(dia(-30))
      await expect(ata.getByLabel('Fim do mandato')).not.toHaveValue('')
      await ata.getByLabel('Quem ocupa o cargo 1').selectOption('')
      await ata.getByLabel('Nome completo 1', { exact: true }).fill(errado)
      await ata.getByLabel('Nome completo 4', { exact: true }).fill('Tesoureiro Fictício da Igreja')
      await ata.getByLabel('Escolher os arquivos do documento').setInputFiles(pdfFicticio('ata.pdf'))
      await ata.getByRole('button', { name: 'Registrar a ata' }).click()
      await expect(mensagemNaTela(page, 'Ata registrada pela secretaria (já conferida).')).toBeVisible()

      // tirar o Presidente: a tela diz antes que o acesso não muda e que a pendência abre
      await page.getByRole('button', { name: 'Tirar cargo lançado por engano' }).click()
      const tirar = page.getByRole('form', { name: 'Tirar cargo lançado por engano' })
      await tirar.getByRole('radio', { name: new RegExp(errado) }).check()
      await expect(tirar.getByRole('status')).toContainText('A diretoria fica sem Presidente')
      await expect(tirar).toContainText(`O acesso de presidente da igreja continua com ${presidente}. Nada muda sozinho.`)
      await tirar.getByLabel('Por que foi engano').fill('Nome errado na lista (teste automático)')
      await tirar.getByRole('button', { name: 'Tirar da diretoria' }).click()
      await expect(mensagemNaTela(page, 'Cargo tirado da diretoria. Falta acertar quem preside a igreja.')).toBeVisible()

      // a pendência, com o motivo novo, na ficha e no Início
      const duvida = page.getByRole('region', { name: 'Quem preside a igreja?' })
      await expect(duvida).toContainText('tinha sido lançado por engano')
      await expect(duvida).toContainText(`O acesso continua com ${presidente} até alguém acertar`)
      const item = await itemNoInicio(page, igreja)
      await expect(item).toContainText('por engano no lançamento · acertar até')
      await item.click()

      // o cargo certo, na mesma ata, para quem já tem o acesso: a pendência some
      await page.getByRole('button', { name: 'Acrescentar cargo à ata' }).click()
      const mais = page.getByRole('form', { name: 'Acrescentar cargo à ata' })
      await mais.getByLabel('Cargo 1', { exact: true }).fill('Presidente')
      const certo = await mais.getByLabel('Quem ocupa 1').getByRole('option', { name: new RegExp(presidente) }).getAttribute('value')
      await mais.getByLabel('Quem ocupa 1').selectOption(certo)
      await mais.getByRole('button', { name: 'Acrescentar à ata' }).click()
      await expect(mensagemNaTela(page, 'Cargos acrescentados à ata (já conferidos).')).toBeVisible()
      await expect(page.getByRole('list', { name: 'Diretoria em vigor' })).toContainText(presidente)
      await expect(duvida).toHaveCount(0)
      await expect(page.getByRole('list', { name: 'Cargos tirados por engano' })).toContainText(`o cargo de Presidente já é de ${presidente}`)
    },
    async () => {
      await arquivarAssociadoSeAberto(page, presidente)
      if (!endereco) return
      await page.goto(endereco)
      await arquivarIgrejaAberta(page)
    },
  )
})
