// O recibo para a igreja (issue #141; rodada 43, tela 10.14): quem preside a igreja dá o acesso "Recibos" a um ministro
// da igreja (R1), que passa a ver só a aba Recibos de Minha igreja (a tesouraria da igreja), com o aviso no sino; quem
// preside tira o acesso e ele deixa de ver. Contas: a fixa de quem preside (e2e.presidente.igreja, da Igreja Fictícia
// do Presidente) e um associado FICTÍCIO desta rodada, que a presidência cadastra na mesma igreja e, no fim, arquiva
// (nada se apaga). O recibo em si (sai ao receber o pagamento do modelo exclusivo) está no modelo-exclusivo.spec.ts,
// pulado enquanto Credenciais estiver "Em breve"; as regras do banco, em testes/banco/recibo_da_igreja.test.ts.
import { expect, test, type Page } from './base'
import {
  arquivarAssociadoSeAberto,
  arquivoDaSessao,
  comLimpeza,
  criarAssociadoComLogin,
  escolherOpcaoCom,
  mensagemNaTela,
  sufixoUnico,
  trocarPara,
} from './ajuda'

test.use({ storageState: arquivoDaSessao('presidenteIgreja') })

const IGREJA = 'Igreja Fictícia do Presidente (teste)'
const QUEM_PRESIDE = 'Presidente de Igreja de Teste'
const PREFIXO = 'Tesouraria Recibos E2E'

/** Como quem preside: tira o acesso aos recibos de quem tem o nome (as sobras de uma rodada que parou no meio). */
async function tirarOsAcessos(page: Page, nome: RegExp) {
  await trocarPara(page, 'presidenteIgreja')
  await page.goto('minha-igreja/recibos/quem-ve')
  await expect(page.getByRole('region', { name: 'Quem vê os recibos da igreja', exact: true })).toBeVisible()
  const tirar = page.getByRole('button', { name: nome })
  for (let n = await tirar.count(); n > 0; n--) {
    const rotulo = (await tirar.first().getAttribute('aria-label')) ?? ''
    await tirar.first().click()
    await expect(mensagemNaTela(page, /já não vê os recibos da igreja\.$/)).toBeVisible()
    await expect(page.getByRole('button', { name: rotulo, exact: true })).toHaveCount(0)
  }
}

/** O sino, no alto da tela (no computador e no celular). */
async function abrirSino(page: Page) {
  await page.getByRole('button', { name: /^Avisos/ }).click()
  const painel = page.getByRole('region', { name: 'Avisos', exact: true })
  await expect(painel).toBeVisible()
  return painel
}

test('R1 (rodada 43): quem preside dá o acesso "Recibos" a um ministro da igreja, que vê só os recibos; tirado, deixa de ver', async ({
  page,
}, info) => {
  test.setTimeout(240_000)
  const marca = sufixoUnico(info.project.name)
  const nome = `${PREFIXO} ${marca}`
  await tirarOsAcessos(page, new RegExp(`^Tirar o acesso de ${PREFIXO} `))

  await comLimpeza(
    page,
    async () => {
      // a presidência cadastra o ministro desta rodada na igreja de quem preside; ele cria o login
      const ministro = await criarAssociadoComLogin(page, {
        nome,
        email: `e2e.recibos.${marca}@example.com`,
        senha: 'SenhaE2e123',
        igreja: IGREJA,
      })
      // sem o acesso, ele não tem a Minha igreja ("Sem acesso", pelo endereço)
      await page.goto('minha-igreja/recibos')
      await expect(page.getByText('Sem acesso', { exact: true })).toBeVisible()

      // 1. Quem preside abre Minha igreja › Recibos: a lista do ano e "Quem vê", com ele mesmo, sempre
      await trocarPara(page, 'presidenteIgreja')
      await page.goto('minha-igreja/recibos')
      await expect(page.getByRole('region', { name: 'Recibos da igreja', exact: true })).toBeVisible()
      const quemVe = page.getByRole('region', { name: 'Quem vê', exact: true })
      await expect(quemVe).toContainText('presidente da igreja (você) · sempre')
      await quemVe.getByRole('link', { name: 'Mudar quem vê os recibos da igreja' }).click()
      await expect(page).toHaveURL(/\/minha-igreja\/recibos\/quem-ve$/)

      // 2. Dá o acesso ao ministro, até o fim do mandato (a primeira opção)
      const dar = page.getByRole('form', { name: 'Dar o acesso aos recibos' })
      await escolherOpcaoCom(dar.getByLabel('Ministro desta igreja'), nome)
      const ate = /^(\d{2}\/\d{2}\/\d{4}) \(o fim do mandato\)$/.exec(
        (await dar.getByLabel('Até quando').locator('option:checked').innerText()).trim(),
      )?.[1]
      expect(ate, 'a primeira opção de "Até quando" é o fim do mandato').toBeTruthy()
      await dar.getByRole('button', { name: 'Dar o acesso' }).click()
      await expect(mensagemNaTela(page, `${nome} recebeu o acesso aos recibos da igreja, até ${ate}.`)).toBeVisible()
      const lista = page.getByRole('region', { name: 'Quem vê os recibos da igreja', exact: true })
      await expect(lista).toContainText(nome)
      await expect(lista).toContainText(`tesouraria da igreja · até ${ate}`)

      // 3. O ministro, a tesouraria da igreja: só a aba Recibos, com quem deu e até quando; o aviso no sino
      await trocarPara(page, ministro)
      await page.goto('minha-igreja/recibos')
      await expect(page.getByText(`Você vê os recibos desta igreja porque ${QUEM_PRESIDE}, presidente da igreja, deu o acesso até ${ate}.`)).toBeVisible()
      await expect(page.getByRole('region', { name: 'Recibos da igreja', exact: true })).toBeVisible()
      for (const aba of ['Dados', 'Documentos', 'Diretoria', 'Filiais']) {
        await expect(page.getByRole('link', { name: aba, exact: true })).toHaveCount(0)
      }
      await expect(page.getByRole('link', { name: 'Mudar quem vê os recibos da igreja' })).toHaveCount(0)
      // quem vê é só de quem preside, também pelo endereço
      await page.goto('minha-igreja/recibos/quem-ve')
      await expect(page.getByText('Só quem preside a igreja', { exact: true })).toBeVisible()
      await expect(page.getByRole('form', { name: 'Dar o acesso aos recibos' })).toHaveCount(0)
      const sino = await abrirSino(page)
      await expect(sino).toContainText('Você recebeu o acesso aos recibos da igreja')

      // 4. Quem preside tira o acesso; o ministro deixa de ver os recibos
      await tirarOsAcessos(page, new RegExp(`^Tirar o acesso de ${nome} aos recibos$`))
      await trocarPara(page, ministro)
      await page.goto('minha-igreja/recibos')
      await expect(page.getByText('Sem acesso', { exact: true })).toBeVisible()
      await expect(page.getByRole('region', { name: 'Recibos da igreja', exact: true })).toHaveCount(0)
    },
    async () => {
      await tirarOsAcessos(page, new RegExp(`^Tirar o acesso de ${nome} aos recibos$`))
      await arquivarAssociadoSeAberto(page, nome)
    },
  )
})
