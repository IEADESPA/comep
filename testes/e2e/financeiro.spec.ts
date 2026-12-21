// Fase 2.1: contribuições — a tesouraria gera, o associado escolhe o plano e informa o pagamento, a tesouraria confirma.
// Associado FICTÍCIO criado pelo próprio teste (e arquivado no fim). Vale em qualquer dia do ano, menos de 10 a 31 de março
// (aí o recém-cadastrado não tem mensalidade nenhuma no exercício: a pergunta 4, em exercicio.ts).
// D-16: os planos em "Valores e planos" contam só quem paga hoje.
import { expect, test, type Page } from './base'
import { abrirFuncao, arquivarAssociadoDeTeste, criarAssociadoComLogin, mensagemNaTela, sufixoUnico, trocarPara } from './ajuda'
import { anuidadeDeQuemEntraHoje, exercicioAtual, mensalidadesDeQuemEntraHoje, SEM_MENSALIDADE_NO_FIM_DE_MARCO } from './exercicio'

const COMPROVANTE = {
  name: 'pix.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'),
}

const PREFIXO = 'Contribuinte E2E'

/**
 * Arquiva os associados "Contribuinte E2E …" que sobraram de uma rodada cortada no meio (antes do arquivamento do fim).
 * Os testes rodam um de cada vez (workers: 1), então nenhum outro teste está usando esses cadastros. Os pagamentos
 * deles continuam no caixa (arquivar o cadastro não desfaz o que foi pago).
 */
async function arquivarSobrasDeRodadasAnteriores(page: Page) {
  await trocarPara(page, 'presidencia')
  await page.goto(`ministros?busca=${encodeURIComponent(PREFIXO)}`)
  const lista = page.getByRole('list', { name: 'Ministros' })
  await expect(lista.or(page.getByText('Nenhum ministro encontrado.')).first()).toBeVisible()
  const sobras = (await lista.locator('strong').allTextContents()).filter((n) => n.startsWith(PREFIXO)).slice(0, 10)
  for (const sobra of sobras) await arquivarAssociadoDeTeste(page, sobra)
}

test('a tesouraria gera as cobranças; o associado escolhe a anuidade e informa o pagamento; a tesouraria confirma', async ({
  page,
}, info) => {
  test.skip(mensalidadesDeQuemEntraHoje() === 0, SEM_MENSALIDADE_NO_FIM_DE_MARCO)
  test.setTimeout(240_000)
  await arquivarSobrasDeRodadasAnteriores(page)
  const sufixo = sufixoUnico(info.project.name)
  const nome = `${PREFIXO} ${sufixo}`
  const anuidade = `Anuidade ${exercicioAtual()}`
  const meses = mensalidadesDeQuemEntraHoje()
  const valorDaAnuidade = anuidadeDeQuemEntraHoje()
  const associado = await criarAssociadoComLogin(page, {
    nome,
    email: `e2e.contribuinte.${sufixo}@example.com`,
    senha: 'SenhaE2e123',
    igreja: 'Igreja Fictícia A (teste)',
  })

  // 1. A tesouraria (aqui, a presidência) gera as cobranças do exercício
  await trocarPara(page, 'presidencia')
  await page.goto('financeiro')
  await abrirFuncao(page, 'Cobranças do ano', 'Contribuições')
  // A tela da liberação (a 10.12 revista, rodada 42): no banco de teste (de_teste), a migração 20261208090000 já libera
  // a cobrança (sem quem liberou), então ela mostra a liberada, o que nasceu desde então e o "Gerar agora", que gera. A
  // verificação do GitHub não aplica migração: as do ramo têm de estar no comep-teste antes.
  await expect(page.getByRole('region', { name: 'Cobrança automática liberada' })).toContainText(/em \d{2}\/\d{2}\/\d{4}.* · na auditoria/)
  await expect(page.getByRole('region', { name: 'Desde a liberação' })).toContainText('Todo dia, às 3 h')
  await expect(page.getByRole('button', { name: 'Liberar a cobrança' })).toHaveCount(0)
  // O selo "Liberada em" e o "Gerar agora" ficam na barra do computador: no celular, o desenho da 10.12 liberada não os
  // tem (a rotina das 3 h gera sozinha). O associado de hoje precisa das cobranças já, então, no celular, o teste confere
  // que não estão lá e gera com a janela do computador, voltando depois ao celular
  const selo = page.getByText(/^Liberada em \d{2}\/\d{2}\/\d{4}$/)
  const gerarAgora = page.getByRole('button', { name: 'Gerar agora' })
  const janelaDoCelular = info.project.name === 'celular' ? page.viewportSize() : null
  if (janelaDoCelular) {
    await expect(selo).toBeHidden()
    await expect(gerarAgora).toHaveCount(0)
    await page.setViewportSize({ width: 1280, height: 800 })
  }
  await expect(selo).toBeVisible()
  await gerarAgora.click()
  await expect(mensagemNaTela(page, /cobrança\(s\) gerada\(s\)/)).toBeVisible()
  if (janelaDoCelular) await page.setViewportSize(janelaDoCelular)
  // O reajuste das cobranças em aberto (a 10.13, rodada 42) abre para quem opera. A rodada não lança valor novo nem
  // reajusta: o comep-teste é de todos, e as cobranças dos outros testes mudariam. Sem valor novo no exercício, a tela
  // diz que não há nada a reajustar (com um, mostra a prévia, que não muda nada)
  await page.goto('financeiro/contribuicoes/cobrancas/reajustar')
  await expect(page.getByRole('heading', { level: 1, name: /^Reajustar( as cobranças em aberto)?$/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: /^(Nada a reajustar|3\. A prévia)$/ })).toBeVisible()

  // 2. O associado vê as mensalidades, escolhe a anuidade e informa o pagamento. Ele foi cadastrado hoje: só as que
  // vencem depois de hoje (a pergunta 4), e nenhuma vencida
  await trocarPara(page, associado)
  await page.goto('minhas-mensalidades')
  await expect(page.getByRole('list', { name: 'Contribuições do exercício' }).getByRole('listitem')).toHaveCount(meses)
  // a troca pergunta antes (#182), e a mensalidade marcada antes dela não vai no informe
  await page.getByRole('button', { name: 'Pagar', exact: true }).first().click()
  await expect(page.getByRole('heading', { name: 'Informar pagamento' })).toBeFocused()
  await page.getByRole('button', { name: 'Prefiro pagar o ano inteiro (anuidade)' }).click()
  await page.getByRole('button', { name: 'Confirmar — mudar para o plano anual' }).click()
  await expect(mensagemNaTela(page, 'Plano anual escolhido')).toBeVisible()
  const lista = page.getByRole('list', { name: 'Contribuições do exercício' })
  await expect(lista.getByRole('listitem')).toHaveCount(1)
  await expect(lista).toContainText(`${anuidade} — ${valorDaAnuidade}`)

  // Sem comprovante, o PIX é recusado na própria tela
  await page.getByRole('checkbox', { name: new RegExp(`^${anuidade}`) }).check()
  await page.getByRole('button', { name: 'Informar pagamento' }).click()
  await expect(page.getByRole('alert')).toContainText('Envie o comprovante')
  await page.getByLabel(/^Comprovante/).setInputFiles(COMPROVANTE)
  await page.getByRole('button', { name: 'Informar pagamento' }).click()
  await expect(page.getByRole('region', { name: 'Informar pagamento' }).getByRole('status')).toHaveText('Pagamento informado. A tesouraria vai conferir.')
  await expect(lista).toContainText('Aguardando a tesouraria')

  // 3. A tesouraria confere o comprovante e confirma (o Financeiro abre nos comprovantes)
  await trocarPara(page, 'presidencia')
  await page.goto('financeiro')
  await expect(page).toHaveURL(/\/financeiro\/comprovantes$/)
  const pagamento = page.getByRole('listitem', { name: `Pagamento de ${nome}` })
  await expect(pagamento).toContainText(`${anuidade} · ${valorDaAnuidade}`)
  await expect(pagamento.getByRole('link', { name: 'Ver comprovante' })).toBeVisible()
  await pagamento.getByRole('button', { name: 'Confirmar', exact: true }).click()
  await expect(mensagemNaTela(page, `Pagamento de ${nome} confirmado`)).toBeVisible()

  // A situação do associado aparece certa para a tesouraria
  await abrirFuncao(page, 'Situação dos ministros', 'Contribuições')
  await page.getByRole('searchbox', { name: 'Buscar ministro ou igreja', exact: true }).fill(nome)
  await expect(page.getByRole('list', { name: 'Situação dos ministros' }).getByRole('listitem', { name: nome })).toContainText('Em dia')

  // O pagamento confirmado entrou sozinho no caixa (PIX → conta bancária)
  await abrirFuncao(page, 'Caixa')
  const noCaixa = page.getByRole('listitem', { name: `Contribuição de ${nome} — ${anuidade.toLowerCase()}` })
  await expect(noCaixa).toContainText(valorDaAnuidade)

  // D-05: o "De onde veio" leva cada um a uma tela que abre. A presidência vai à ficha do ministro…
  const origem = noCaixa.getByRole('link', { name: `${anuidade} de ${nome}`, exact: true })
  await expect(origem).toHaveAttribute('href', /\/ministros\/[0-9a-f-]{36}\/contribuicao$/)
  // …e a tesouraria, que não abre Ministros, à pessoa em Financeiro › Contribuições (antes: "Sem acesso")
  await trocarPara(page, 'tesouraria')
  await page.goto('financeiro/caixa')
  await origem.click()
  await expect(page).toHaveURL(/\/financeiro\/contribuicoes\?ministro=[0-9a-f-]{36}$/)
  await expect(page.getByRole('heading', { name: 'Sem acesso' })).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'Do lançamento do Caixa' }).getByRole('listitem', { name: nome })).toContainText('Em dia')

  // S6-04: a tesouraria não lê mais o cadastro, mas vê de quem é o pagamento e quem conferiu (pela visão do financeiro)
  await page.goto('financeiro/comprovantes/conferidos')
  const conferido = page.getByRole('list', { name: 'Pagamentos conferidos' }).getByRole('listitem', { name: `Pagamento de ${nome}` })
  await expect(conferido).toContainText(/Confirmado por \S/)

  // 4. O associado está em dia (pode votar e ser votado)
  await trocarPara(page, associado)
  await page.goto('minhas-mensalidades')
  await expect(page.getByText('Em dia', { exact: true })).toBeVisible()
  await expect(lista).toContainText('Paga')

  await arquivarAssociadoDeTeste(page, nome)
})

// D-16: "Valores e planos" contava o plano de quem não é mais associado. O teste acima arquiva, a cada rodada, um
// associado que escolheu a anuidade; no comep-teste a tela chegou a dizer "268 ministros escolheram pagar o ano
// inteiro…; os outros 0 pagam por mês", com 106 que pagam. O ano inteiro e o mês têm de somar quem paga.
test('Valores e planos: os planos somam os ministros que pagam, os mesmos da Situação dos ministros (D-16)', async ({ page }) => {
  await trocarPara(page, 'tesouraria')
  await page.goto('financeiro/contribuicoes')
  const emDia = page.locator('.fin-medidor').filter({ has: page.getByText('Em dia', { exact: true }) }).locator('strong')
  await expect(emDia).toHaveText(/^\d+ de \d+$/)
  const pagantes = Number(/de (\d+)$/.exec((await emDia.textContent()) ?? '')?.[1])

  await page.goto('financeiro/contribuicoes/valores')
  // só o parágrafo: o título ("Os planos em 2026/2027") colado na frase mudaria o primeiro número
  const planos = page.getByRole('region', { name: `Os planos em ${exercicioAtual()}` }).locator('p')
  await expect(planos).toContainText('pagam por mês')
  const frase = (await planos.textContent()) ?? ''
  const anual = Number(/(\d+) ministros? escolhe(?:u|ram) pagar o ano inteiro/.exec(frase)?.[1])
  const porMes = Number(/os outros (\d+) pagam por mês/.exec(frase)?.[1])
  expect(anual).toBeLessThanOrEqual(pagantes)
  expect(anual + porMes).toBe(pagantes)
})
