// Rodada 39, tela 10.11 (aprovada pelo presidente em 08/12/2026): o recibo do pagamento confirmado. A tesouraria
// registra o pagamento em dinheiro e cai nos pagamentos do ministro com a faixa "saiu o recibo nº …"; imprime (a folha
// A4, o arquivo com o número); o ministro vê o recibo em Minhas mensalidades; a página pública confere pelo código, sem
// o nome; o estorno no Caixa cancela o recibo (a página pública diz "cancelado").
// Associado FICTÍCIO criado pelo próprio teste e arquivado no fim, mesmo se um passo falhar (comLimpeza). Vale em qualquer
// dia do ano, menos de 10 a 31 de março (aí o recém-cadastrado não tem mensalidade a pagar: a pergunta 4, em exercicio.ts).
import { expect, test, type Page } from './base'
import {
  abrirFuncao,
  arquivarAssociadoSeAberto,
  comLimpeza,
  criarAssociadoComLogin,
  mensagemNaTela,
  noCelular,
  sufixoUnico,
  trocarPara,
} from './ajuda'
import { mensalidadesDeQuemEntraHoje, SEM_MENSALIDADE_NO_FIM_DE_MARCO } from './exercicio'

/** Troca o window.print por um que só anota o título da página (o nome do arquivo do PDF) na hora de imprimir. */
async function vigiarImpressao(page: Page): Promise<void> {
  await page.evaluate(() => {
    const janela = window as unknown as { titulosImpressos: string[] }
    janela.titulosImpressos = []
    window.print = () => {
      janela.titulosImpressos.push(document.title)
    }
  })
}

const titulosImpressos = (page: Page) => page.evaluate(() => (window as unknown as { titulosImpressos: string[] }).titulosImpressos)

test('o pagamento em dinheiro dá o recibo; a tesouraria imprime, o ministro baixa, a página pública confere e o estorno cancela', async ({
  page,
}, info) => {
  test.skip(mensalidadesDeQuemEntraHoje() === 0, SEM_MENSALIDADE_NO_FIM_DE_MARCO)
  test.setTimeout(240_000)
  const sufixo = sufixoUnico(info.project.name)
  const nome = `Recibo E2E ${sufixo}`
  const celular = noCelular(page)

  await comLimpeza(
    page,
    async () => {
      const associado = await criarAssociadoComLogin(page, {
        nome,
        email: `e2e.recibo.${sufixo}@example.com`,
        senha: 'SenhaE2e123',
        igreja: 'Igreja Fictícia A (teste)',
      })

      // 1. As cobranças do exercício (a presidência gera agora, sem esperar a rotina da madrugada; quem já tem não ganha
      //    outra). No comep-teste, a cobrança vem liberada (a migração 20261208090000, de_teste)
      await trocarPara(page, 'presidencia')
      await page.goto('financeiro')
      await abrirFuncao(page, 'Cobranças do ano', 'Contribuições')
      // o "Gerar agora" fica só no computador (decisão de 10/12/2026): no celular, gera com a janela do computador e volta
      const janelaDoCelular = celular ? page.viewportSize() : null
      if (janelaDoCelular) await page.setViewportSize({ width: 1280, height: 800 })
      await page.getByRole('button', { name: 'Gerar agora' }).click()
      await expect(mensagemNaTela(page, /cobrança\(s\) gerada\(s\)/)).toBeVisible()
      if (janelaDoCelular) await page.setViewportSize(janelaDoCelular)

      // 2. A tesouraria registra o pagamento recebido em dinheiro
      await trocarPara(page, 'tesouraria')
      await page.goto('financeiro/contribuicoes')
      await page.getByRole('searchbox', { name: 'Buscar ministro ou igreja', exact: true }).fill(nome)
      const linha = page.getByRole('list', { name: 'Situação dos ministros' }).getByRole('listitem', { name: nome })
      await linha.getByRole('button', { name: 'Registrar pagamento recebido' }).click()
      const registrar = linha.getByRole('form', { name: `Registrar pagamento de ${nome}` })
      const contribuicao = registrar.getByLabel('Contribuição')
      await contribuicao.selectOption({ index: 1 })
      const oQue = ((await contribuicao.locator('option:checked').textContent()) ?? '').split(' — ')[0]
      await registrar.getByLabel('Forma').selectOption('Dinheiro')
      await registrar.getByRole('button', { name: 'Registrar' }).click()

      // 3. Cai nos pagamentos e recibos do ministro, com a faixa do recibo que saiu
      await expect(page).toHaveURL(/\/financeiro\/contribuicoes\/ministros\/[0-9a-f-]{36}$/)
      const pagamentosDoMinistro = page.url()
      const faixa = page.getByRole('status').filter({ hasText: 'Pagamento registrado: saiu o recibo nº' })
      await expect(faixa).toContainText(nome)
      await expect(faixa).toContainText('em dinheiro')
      const numero = /saiu o recibo nº (\d{4,}\/\d{4})/.exec((await faixa.textContent()) ?? '')?.[1] ?? ''
      expect(numero, 'o número do recibo na faixa').toMatch(/^\d{4,}\/\d{4}$/)
      await expect(page.getByRole('heading', { name: 'Pagamentos e recibos' })).toBeVisible()
      await expect(page.getByRole('link', { name: `Imprimir o recibo nº ${numero}` })).toBeVisible()

      // 4. Imprimir: a prévia da folha A4 e o arquivo com o número antes do ano ("recibo-0001-2026")
      await page.getByRole('link', { name: 'Imprimir o recibo', exact: true }).click()
      await expect(page).toHaveURL(/\/financeiro\/recibos\/[0-9a-f-]{36}$/)
      await expect(page.getByRole('heading', { name: celular ? `Recibo nº ${numero}` : `Imprimir o recibo nº ${numero}`, level: 1 })).toBeVisible()
      // no computador, a trilha do alto e o menu ficam em Contribuições
      if (!celular) await expect(page.locator('.topo-trilha')).toHaveText(`Início › Financeiro › Contribuições › ${nome} › Recibo`)
      const previa = page.getByRole('img', { name: `Prévia da folha A4 do recibo nº ${numero}` })
      await expect(previa).toContainText(`Recebemos de ${nome}`)
      await expect(previa).toContainText(oQue.toLowerCase().startsWith('anuidade') ? 'anuidade do exercício' : 'mensalidade de')
      await expect(previa).toContainText('Dinheiro')
      const codigo = /confira: ([2-9A-HJ-NP-Z]{3}-[2-9A-HJ-NP-Z]{3})/.exec((await previa.textContent()) ?? '')?.[1] ?? ''
      expect(codigo, 'o código embaixo do QR').not.toBe('')
      const arquivo = `recibo-${numero.replace('/', '-')}`
      await expect(page.getByText(`${arquivo}.pdf`)).toBeVisible()
      await vigiarImpressao(page)
      await page.getByRole('button', { name: 'Imprimir', exact: true }).click()
      await expect.poll(() => titulosImpressos(page)).toEqual([arquivo])
      // no papel, só o recibo: a folha A4 pega o leiaute do celular, e o seletor de função não pode sair junto
      await page.emulateMedia({ media: 'print' })
      await expect(page.locator('.seletor-funcao')).toBeHidden()
      await expect(page.getByRole('button', { name: 'Imprimir', exact: true })).toBeHidden()
      await page.emulateMedia({ media: 'screen' })
      if (!celular) {
        // a tesouraria chegou pela página do ministro: Situação dos ministros fica acesa no menu
        await expect(page.getByRole('link', { name: 'Situação dos ministros' })).toHaveAttribute('aria-current', 'page')
      }

      // 5. O ministro vê o recibo em Minhas mensalidades e baixa o PDF
      await trocarPara(page, associado)
      await page.goto('minhas-mensalidades')
      await expect(page.getByRole('region', { name: 'Recibos', exact: true })).toContainText('1')
      await page.getByRole('link', { name: `Ver o recibo nº ${numero}` }).click()
      await expect(page.getByRole('heading', { name: `Recibo nº ${numero}`, level: 1 })).toBeVisible()
      const folha = page.getByRole('article', { name: `Recibo nº ${numero}` })
      await expect(folha).toContainText(`Recebemos de ${nome}`)
      await expect(folha).toContainText(`confira: ${codigo}`)
      await vigiarImpressao(page)
      await page.getByRole('button', { name: 'Baixar PDF' }).click()
      await expect.poll(() => titulosImpressos(page)).toEqual([arquivo])

      // 6. A página pública confere pelo código (sem login): o número, a data e o valor, nunca o nome
      await trocarPara(page, null)
      await page.goto(`conferir-recibo/${codigo}`)
      const conferido = page.getByRole('region', { name: 'Recibo verdadeiro' })
      await expect(conferido).toContainText(`nº ${numero}`)
      await expect(page.locator('body')).not.toContainText(nome)
      // o código digitado com letras minúsculas e sem o traço também vale
      await page.getByLabel('Conferir outro código').fill(codigo.replace('-', '').toLowerCase())
      await page.getByRole('button', { name: 'Conferir' }).click()
      await expect(page.getByRole('region', { name: 'Recibo verdadeiro' })).toContainText(`nº ${numero}`)
      await page.goto('conferir-recibo/ZZZ-ZZZ')
      await expect(page.getByRole('region', { name: 'Recibo não encontrado' })).toBeVisible()

      // 7. O estorno no Caixa cancela o recibo; o número não volta a ser usado
      await trocarPara(page, 'tesouraria')
      await page.goto('financeiro')
      await abrirFuncao(page, 'Caixa')
      const noCaixa = page.getByRole('listitem', { name: new RegExp(`^Contribuição de ${nome}`) }).first()
      await noCaixa.getByText('Cancelar lançamento').click()
      await noCaixa.getByLabel('Motivo *').fill('Registrado no ministro errado (teste)')
      await noCaixa.getByRole('button', { name: 'Cancelar', exact: true }).click()
      await expect(mensagemNaTela(page, /^Lançamento cancelado\./)).toBeVisible()
      await page.goto(pagamentosDoMinistro)
      await page.getByRole('link', { name: `Recibo nº ${numero}, cancelado` }).click()
      const cancelado = page.getByRole('region', { name: 'Recibo cancelado' })
      await expect(cancelado).toContainText('Motivo: Registrado no ministro errado (teste).')
      await expect(page.getByRole('article', { name: `Recibo nº ${numero}, cancelado` })).toBeVisible()

      // 8. A página pública diz que o recibo foi cancelado
      await trocarPara(page, null)
      await page.goto(`conferir-recibo/${codigo}`)
      await expect(page.getByRole('region', { name: 'Recibo cancelado' })).toContainText('ele não vale mais')
    },
    () => arquivarAssociadoSeAberto(page, nome),
  )
})
