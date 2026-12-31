// Telas novas, parte 11 (Fase 5.5): as notificações. O sino lê a tabela de notificações (o lido fica no banco), o
// recado da secretaria pelo aplicativo e o botão do WhatsApp na ficha do ministro, o "Lembrar todos" das
// Contribuições, Meu perfil › Avisos e Administração › Avisos e notificações.
// A notificação no celular (push) depende das chaves do envio (docs/avisos-no-celular.md). O teste vale com a chave
// pública no build (a variável TESTE_VAPID_PUBLICA do GitHub, ligada em 21/11/2026) e sem ela (a tela diz que o envio
// ainda vai ser ligado). O Chrome sem tela não tem o serviço de push do navegador: uma inscrição FALSA faz o papel
// dele, e no fim o teste para de receber (a inscrição é arquivada no banco, e o job enviar-avisos não manda para ela).
import { expect, test, type Page, type Route } from './base'

/** O endereço da inscrição falsa (sempre o mesmo: a sobra de uma rodada cortada é reaproveitada e arquivada no fim). */
const ENDERECO_FALSO = 'https://e2e.invalid/comep/inscricao-falsa'

/**
 * Troca o serviço de push do navegador por uma inscrição falsa, guardada no localStorage (vale depois de recarregar).
 * Só entra em ação com a chave do envio no build: sem ela, o sistema nem chama o serviço.
 */
function inscricaoFalsa(endereco: string) {
  const marca = 'comep-e2e-inscricao-push'
  const falsa = () => ({
    endpoint: endereco,
    expirationTime: null,
    options: { userVisibleOnly: true, applicationServerKey: null },
    getKey: () => null,
    toJSON: () => ({ endpoint: endereco, expirationTime: null, keys: { p256dh: `B${'A'.repeat(86)}`, auth: 'A'.repeat(22) } }),
    unsubscribe: async () => {
      localStorage.removeItem(marca)
      return true
    },
  })
  if (!('PushManager' in window)) return
  PushManager.prototype.getSubscription = async function () {
    return (localStorage.getItem(marca) === '1' ? falsa() : null) as unknown as PushSubscription
  }
  PushManager.prototype.subscribe = async function () {
    localStorage.setItem(marca, '1')
    return falsa() as unknown as PushSubscription
  }
}
import { abrirFichaDoMinistro, arquivoDaSessao, mensagemNaTela, sufixoUnico } from './ajuda'
import { esperarACarga } from './carga'

const MINISTRO = 'Ministro de Teste'
/** A escolha do WhatsApp da pessoa, que a ficha do ministro lê (privacidade_de). */
const PRIVACIDADE_DE = '**/rest/v1/rpc/privacidade_de*'

async function abrirSino(page: Page) {
  await page.getByRole('button', { name: /^Avisos/ }).click()
  const lista = page.getByRole('region', { name: 'Avisos', exact: true })
  await expect(lista).toBeVisible()
  return lista
}

/** Carrega o Início, abre o sino (que lê os avisos de novo) e devolve o painel e os avisos da lista que o banco disse não lidos. */
async function abrirOSinoELer(page: Page) {
  await page.goto('painel')
  const leitura = page.waitForResponse((r) => r.url().includes('/rpc/minhas_notificacoes') && r.ok())
  const sino = await abrirSino(page)
  const { itens } = (await (await leitura).json()) as { itens: { id: string; lida_em: string | null }[] }
  return { sino, naoLidos: itens.filter((n) => n.lida_em === null).map((n) => n.id) }
}

/**
 * A presidência manda um recado ao ministro de teste, pela ficha dele. No teto de 30 recados do dia, falha dizendo o
 * motivo: sem o recado não há aviso não lido, e quem chama não teria o que provar.
 */
async function mandarRecadoAoMinistro(page: Page, texto: string) {
  await abrirFichaDoMinistro(page, MINISTRO)
  await page.getByRole('button', { name: 'Falar pelo WhatsApp' }).click()
  const conversa = page.getByRole('region', { name: 'Falar com o ministro' })
  await conversa.getByLabel('Mensagem pronta').selectOption('livre')
  await conversa.getByLabel('A mensagem (pode mudar antes de mandar)').fill(texto)
  await conversa.getByRole('button', { name: 'Mandar pelo aplicativo' }).click()
  const teto = page.getByRole('alert').filter({ hasText: /recados para esta pessoa hoje/ })
  await expect(mensagemNaTela(page, /^Mandado:/).or(teto).first()).toBeVisible()
  expect(await teto.count(), 'o teto de 30 recados do dia chegou (não é defeito do código): rodar de novo amanhã').toBe(0)
}

test.describe('a presidência fala com o ministro', () => {
  test.use({ storageState: arquivoDaSessao('presidencia') })

  test('na ficha: a mensagem pronta, o WhatsApp com o texto e o "Mandar pelo aplicativo"', async ({ page }, info) => {
    const marca = sufixoUnico(info.project.name)
    // o WhatsApp só abre para quem ligou os avisos (S4, 07/12/2026); aqui o banco responde que o ministro ligou
    await page.route(PRIVACIDADE_DE, (rota) => rota.fulfill({ json: { receber_whatsapp: true } }))
    await abrirFichaDoMinistro(page, MINISTRO)
    await page.getByRole('button', { name: 'Falar pelo WhatsApp' }).click()
    const conversa = page.getByRole('region', { name: 'Falar com o ministro' })
    await expect(conversa).toBeVisible()
    // o ministro fictício está em atraso de propósito: a mensagem pronta é o lembrete da contribuição
    await expect(conversa.getByLabel('Mensagem pronta')).toHaveValue('mensalidade')
    const texto = conversa.getByLabel('A mensagem (pode mudar antes de mandar)')
    await expect(texto).toHaveValue(/^Olá, .+! Aqui é a secretaria do COMEP\. A sua contribuição está em aberto/)
    await conversa.getByLabel('Mensagem pronta').selectOption('livre')
    await texto.fill(`Olá! Recado de teste ${marca}.`)
    const whatsapp = conversa.getByRole('link', { name: 'Abrir no WhatsApp' })
    await expect(whatsapp).toHaveAttribute('href', /^https:\/\/wa\.me\/\d*\?text=/)
    expect(decodeURIComponent((await whatsapp.getAttribute('href')) ?? '')).toContain(`Recado de teste ${marca}`)
    await conversa.getByRole('button', { name: 'Mandar pelo aplicativo' }).click()
    // Cada rodada manda um recado por projeto para o mesmo ministro; com muitas rodadas no mesmo dia, chega o teto de
    // 30 recados de quem manda para a mesma pessoa. A mensagem do teto também prova o caminho (e a regra): o teste
    // aceita as duas e anota quando foi o teto. O sino do ministro, no teste dele, mostra um recado anterior do dia.
    const mandado = mensagemNaTela(page, /^Mandado:/)
    const teto = page.getByRole('alert').filter({ hasText: /recados para esta pessoa hoje/ })
    await expect(mandado.or(teto).first()).toBeVisible()
    if (await teto.isVisible()) {
      info.annotations.push({ type: 'teto', description: 'o teto de 30 recados do dia chegou: o recado desta rodada não foi mandado' })
    }
  })

  test('na ficha: sem os avisos ligados, ou sem saber a escolha, o WhatsApp fica fechado (S4, 07/12/2026)', async ({ page }) => {
    const NAO_LIGOU = 'Esta pessoa não ligou os avisos pelo WhatsApp (Meu perfil › Privacidade). Mande pelo aplicativo.'
    const SEM_RESPOSTA = 'Não deu para saber se esta pessoa ligou os avisos pelo WhatsApp. Mande pelo aplicativo.'
    // enquanto a escolha carrega: fechado (o pedido fica parado na rota até o teste soltar; o que chegar depois de
    // solto já recebe a resposta)
    const parados: Route[] = []
    let resposta: boolean | null = null
    await page.route(PRIVACIDADE_DE, (rota) =>
      resposta === null ? void parados.push(rota) : rota.fulfill({ json: { receber_whatsapp: resposta } }),
    )
    await abrirFichaDoMinistro(page, MINISTRO)
    await page.getByRole('button', { name: 'Falar pelo WhatsApp' }).click()
    const conversa = page.getByRole('region', { name: 'Falar com o ministro' })
    const abrir = conversa.getByRole('link', { name: 'Abrir no WhatsApp' })
    await expect(conversa.getByText('Conferindo se esta pessoa ligou os avisos pelo WhatsApp…')).toBeVisible()
    await expect(abrir).toHaveCount(0)
    // a pessoa não ligou: fechado, e a tela diz por quê; o "Mandar pelo aplicativo" continua. Só solta depois de o
    // pedido chegar à rota (a nota "Conferindo…" aparece antes de o pedido sair)
    await expect.poll(() => parados.length, { message: 'o pedido da escolha do WhatsApp chegou à rota' }).toBeGreaterThan(0)
    resposta = false
    for (const rota of parados.splice(0)) await rota.fulfill({ json: { receber_whatsapp: false } })
    await expect(conversa.getByText(NAO_LIGOU)).toBeVisible()
    await expect(abrir).toHaveCount(0)
    await expect(conversa.getByRole('button', { name: 'Mandar pelo aplicativo' })).toBeVisible()
    // a leitura falhou: fechado também
    await page.unroute(PRIVACIDADE_DE)
    await page.route(PRIVACIDADE_DE, (rota) => rota.fulfill({ status: 400, json: { code: 'P0001', message: 'Falha simulada no teste.' } }))
    await page.reload()
    await page.getByRole('button', { name: 'Falar pelo WhatsApp' }).click()
    await expect(conversa.getByText(SEM_RESPOSTA)).toBeVisible()
    await expect(abrir).toHaveCount(0)
  })

  test('Administração › Avisos e notificações mostra quantos ativaram e o envio', async ({ page }) => {
    await page.goto('configuracoes/avisos')
    await expect(page.getByRole('heading', { name: 'Avisos e notificações', level: 1 })).toBeVisible()
    // a situacao_dos_avisos conta as notificações de todos: com o comep-teste lento, ela já voltou com o 57014 (14/12)
    await esperarACarga(page, page.getByText('Ativaram os avisos'))
    await expect(page.getByRole('heading', { name: 'O envio para o celular', level: 2 })).toBeVisible()
    await expect(page.getByRole('list', { name: 'O que o sistema avisa' })).toContainText('Assembleia ou reunião convocada')
  })
})

test.describe('a tesouraria lembra quem está em atraso', () => {
  test.use({ storageState: arquivoDaSessao('tesouraria') })

  test('"Lembrar todos" manda o lembrete (uma vez por dia)', async ({ page }) => {
    await page.goto('financeiro/contribuicoes')
    const atencao = page.getByRole('region', { name: 'Precisam de atenção', exact: true })
    await atencao.getByRole('button', { name: 'Lembrar todos' }).click()
    await expect(mensagemNaTela(page, /^(Lembrete mandado para \d+ ministros?|Ninguém para lembrar agora)/)).toBeVisible()
  })

  test('Administração › Avisos e Termo, pelo endereço: "Sem acesso", sem o "Tentar de novo" (D-11)', { tag: '@so-computador' }, async ({ page }) => {
    for (const area of ['configuracoes/avisos', 'configuracoes/termo']) {
      await page.goto(area)
      await expect(page.getByRole('heading', { name: 'Sem acesso' }), area).toBeVisible()
      await expect(page.getByRole('button', { name: 'Tentar de novo' }), area).toHaveCount(0)
    }
    // as Configurações (os valores e as contas do caixa) continuam abrindo
    await page.goto('configuracoes')
    await expect(page.getByRole('heading', { name: 'Sem acesso' })).toHaveCount(0)
  })
})

test.describe('o ministro', () => {
  test.use({ storageState: arquivoDaSessao('ministro'), permissions: ['notifications'] })

  test('o recado chega no sino, com quem mandou; tocar marca como lido (no banco, vale em qualquer aparelho)', async ({ page }) => {
    await page.goto('painel')
    const sino = await abrirSino(page)
    const lista = sino.getByRole('list', { name: 'Avisos para você' })
    const recado = lista.getByRole('listitem').filter({ hasText: 'Recado de teste' }).first()
    await expect(recado).toContainText('Mandado por')
    if ((await recado.getByRole('img', { name: 'não lido' }).count()) > 0) {
      // espera o banco gravar o lido antes de recarregar (recarregar antes cortaria o pedido no meio)
      const gravou = page.waitForResponse((r) => r.url().includes('/rpc/marcar_notificacoes_lidas') && r.ok())
      await recado.getByRole('button').click()
      await expect(recado.getByRole('img', { name: 'não lido' })).toHaveCount(0)
      await gravou
    }
    // o lido ficou no banco: recarregando, continua lido
    await page.reload()
    const denovo = (await abrirSino(page)).getByRole('list', { name: 'Avisos para você' }).getByRole('listitem').filter({ hasText: 'Recado de teste' }).first()
    await expect(denovo).toBeVisible()
    await expect(denovo.getByRole('img', { name: 'não lido' })).toHaveCount(0)
  })

  test('o aviso tocado continua lido quando a leitura do sino chega depois do toque (#142)', { tag: '@so-computador' }, async ({ page }) => {
    // O sino de mentira (nada vai ao banco): um aviso não lido. A leitura que sai ao abrir o sino fica parada na rota
    // até o toque ser gravado e só então chega, com o que o banco dizia antes do toque (ainda não lido), como no
    // celular lento. As leituras depois do toque gravado já trazem o lido.
    const aviso = {
      id: '00000000-0000-4000-8000-000000000142',
      tipo: 'recado',
      titulo: 'Aviso de teste do sino',
      texto: 'Tocar marca como lido.',
      link: null,
      urgente: false,
      quando: new Date().toISOString(),
      lida_em: null as string | null,
      enviada_por: null,
    }
    const antesDoToque = { itens: [aviso], nao_lidas: 1 }
    const depoisDoToque = { itens: [{ ...aviso, lida_em: new Date().toISOString() }], nao_lidas: 0 }
    let segurar = false
    let gravado = false
    const paradas: Route[] = []
    await page.route('**/rest/v1/rpc/minhas_notificacoes*', (rota) =>
      gravado ? rota.fulfill({ json: depoisDoToque }) : segurar ? void paradas.push(rota) : rota.fulfill({ json: antesDoToque }),
    )
    await page.route('**/rest/v1/rpc/marcar_notificacoes_lidas*', (rota) => {
      gravado = true
      return rota.fulfill({ json: 1 })
    })
    await page.goto('painel')
    await expect(page.getByRole('button', { name: 'Avisos (1 novo)' })).toBeVisible()
    segurar = true
    const sino = await abrirSino(page)
    await expect.poll(() => paradas.length, { message: 'a leitura de quando o sino abriu chegou à rota' }).toBeGreaterThan(0)
    const item = sino.getByRole('list', { name: 'Avisos para você' }).getByRole('listitem').filter({ hasText: 'Aviso de teste do sino' })
    const naoLido = item.getByRole('img', { name: 'não lido' })
    await expect(naoLido).toHaveCount(1)
    const gravou = page.waitForResponse((r) => r.url().includes('/rpc/marcar_notificacoes_lidas'))
    await item.getByRole('button').click()
    await gravou
    await expect(naoLido).toHaveCount(0)
    // a leitura atrasada chega agora, ainda com o aviso não lido; a bolinha voltaria logo depois: confere por um tempo
    for (const rota of paradas.splice(0)) await rota.fulfill({ json: antesDoToque })
    for (let i = 0; i < 10; i++) {
      expect(await naoLido.count(), 'a bolinha do aviso não volta').toBe(0)
      expect(await page.getByRole('button', { name: /^Avisos \(\d+ novos?\)$/ }).count(), 'o sino não volta a contar o aviso').toBe(0)
      await page.waitForTimeout(150)
    }
  })

  test('o toque que falha volta o aviso a não lido, com a mensagem; o "Marcar todos" vai só até a leitura que o sino mostrou (#143)', { tag: '@so-computador' }, async ({ page }) => {
    // O sino de mentira (nada vai ao banco): dois avisos não lidos e até onde a leitura chegou (o texto do banco, com
    // os microssegundos). O toque num aviso falha; o "Marcar todos" grava.
    const aviso = (n: number) => ({
      id: `00000000-0000-4000-8000-00000000143${n}`,
      tipo: 'recado',
      titulo: `Aviso ${n} de teste do sino`,
      texto: 'Texto de mentira.',
      link: null,
      urgente: false,
      quando: new Date().toISOString(),
      lida_em: null,
      enviada_por: null,
    })
    const chegada = '2026-12-14T10:00:00.123456-03:00'
    await page.route('**/rest/v1/rpc/minhas_notificacoes*', (rota) =>
      rota.fulfill({ json: { itens: [aviso(1), aviso(2)], nao_lidas: 2, ultima_chegada: chegada } }),
    )
    await page.route('**/rest/v1/rpc/marcar_notificacoes_lidas*', (rota) =>
      rota.fulfill({ status: 400, json: { code: 'P0001', message: 'Falha simulada no teste.' } }),
    )
    const pedidos: unknown[] = []
    await page.route('**/rest/v1/rpc/marcar_todas_notificacoes_lidas*', (rota) => {
      pedidos.push(rota.request().postDataJSON())
      return rota.fulfill({ json: 2 })
    })
    await page.goto('painel')
    await expect(page.getByRole('button', { name: 'Avisos (2 novos)' })).toBeVisible()
    const sino = await abrirSino(page)
    const item = sino.getByRole('list', { name: 'Avisos para você' }).getByRole('listitem').filter({ hasText: 'Aviso 1 de teste do sino' })
    const falhou = page.waitForResponse((r) => r.url().includes('/rpc/marcar_notificacoes_lidas'))
    await item.getByRole('button').click()
    await falhou
    await expect(sino.getByRole('alert')).toHaveText('Não foi possível marcar como lido. Tente de novo.')
    await expect(item.getByRole('img', { name: 'não lido' })).toHaveCount(1)
    await expect(page.getByRole('button', { name: 'Avisos (2 novos)' })).toBeVisible()
    const gravou = page.waitForResponse((r) => r.url().includes('/rpc/marcar_todas_notificacoes_lidas'))
    await sino.getByRole('button', { name: 'Marcar todos como lidos' }).click()
    await gravou
    expect(pedidos).toEqual([{ p_ate: chegada }])
    await expect(sino.getByRole('alert')).toHaveCount(0)
    await expect(sino.getByRole('img', { name: 'não lido' })).toHaveCount(0)
  })

  test('"Marcar todos" grava no banco de verdade, e os avisos continuam lidos depois de recarregar (#143)', { tag: '@so-computador' }, async ({ page, browser }, info) => {
    // SEM rota de mentira: é o único caso em que a marcar_todas_notificacoes_lidas passa pelo PostgREST (os testes do
    // banco rodam no PGlite, que não passa por ele). Sem a 20261214130000 no banco, ou com outro nome de parâmetro no
    // site, o PostgREST responde 404, e o teste cai.
    test.setTimeout(120_000)
    let antes = await abrirOSinoELer(page)
    if (antes.naoLidos.length === 0) {
      // nenhum aviso novo desde a última rodada: a presidência manda um recado
      const presidencia = await browser.newContext({ storageState: arquivoDaSessao('presidencia') })
      try {
        await mandarRecadoAoMinistro(await presidencia.newPage(), `Recado de teste ${sufixoUnico(info.project.name)}.`)
      } finally {
        await presidencia.close()
      }
      antes = await abrirOSinoELer(page)
    }
    expect(antes.naoLidos.length, 'há aviso não lido na lista').toBeGreaterThan(0)

    const pedido = page.waitForResponse((r) => r.url().includes('/rpc/marcar_todas_notificacoes_lidas') && r.request().method() === 'POST')
    await antes.sino.getByRole('button', { name: 'Marcar todos como lidos' }).click()
    const resposta = await pedido
    expect(resposta.status(), 'o banco tem a função, com o p_ate').toBe(200)
    expect(await resposta.json(), 'quantos avisos o banco marcou').toBeGreaterThanOrEqual(antes.naoLidos.length)
    await expect(antes.sino.getByRole('alert')).toHaveCount(0)

    // o lido ficou no banco: recarregando, os mesmos avisos continuam lidos
    const depois = await abrirOSinoELer(page)
    expect(antes.naoLidos.filter((id) => depois.naoLidos.includes(id)), 'os avisos marcados que voltaram não lidos').toEqual([])
    await expect(depois.sino.getByRole('listitem').first()).toBeVisible()
    await expect(depois.sino.getByRole('img', { name: 'não lido' })).toHaveCount(0)
  })

  test('Meu perfil › Avisos: a escolha que não foi gravada volta, com o erro (#179)', async ({ page }) => {
    await page.route('**/rest/v1/rpc/salvar_preferencias_avisos*', (rota) =>
      rota.fulfill({ status: 400, json: { code: 'P0001', message: 'Falha simulada no teste.' } }),
    )
    await page.goto('meu-perfil/avisos')
    const silencio = page.getByRole('switch', { name: 'Silêncio à noite' })
    await expect(silencio).toBeVisible()
    const gravado = String(await silencio.getAttribute('aria-checked'))
    await silencio.click()
    // a mensagem no cartão dos interruptores, e não no alto da tela (#181)
    await expect(page.getByRole('region', { name: 'O que chega no celular' }).getByRole('alert')).toHaveText('Falha simulada no teste. A sua escolha não mudou.')
    await expect(silencio).toHaveAttribute('aria-checked', gravado)
    // à vista junto do interruptor tocado, sem cobrir (no celular, o fim do cartão pode estar fora da janela)
    const mensagem = page.getByText('Falha simulada no teste. A sua escolha não mudou.')
    await expect(mensagem).toBeInViewport({ ratio: 1 })
    const [caixa, tocado] = [await mensagem.boundingBox(), await silencio.boundingBox()]
    expect(caixa !== null && tocado !== null && caixa.y >= tocado.y + tocado.height - 1, 'a mensagem cobre o interruptor').toBe(true)
  })

  test('Meu perfil › Avisos: ativar neste aparelho, o que chega e o silêncio à noite', async ({ page }) => {
    await page.addInitScript(inscricaoFalsa, ENDERECO_FALSO)
    await page.goto('meu-perfil/avisos')
    const aparelho = page.getByRole('region', { name: 'Neste aparelho' })
    await expect(aparelho).toBeVisible()
    const ativar = aparelho.getByRole('button', { name: 'Receber os avisos neste aparelho' })
    const parar = aparelho.getByRole('button', { name: 'Parar de receber neste aparelho' })
    // espera a tela saber como está o aparelho (o botão de ativar, o de parar ou o texto do estado)
    await expect(aparelho.getByText(/^(Este aparelho|Os avisos|Pronto)/).first()).toBeVisible()
    // quem já tinha ativado (numa rodada anterior) volta a receber ao entrar (#101): para, e ativa de novo
    if (await parar.isVisible()) {
      await parar.click()
      await expect(ativar).toBeVisible()
    }
    if (await ativar.isVisible()) await ativar.click()
    // sem a chave do envio no build: os avisos ficam ligados e a tela diz que o celular vem depois;
    // com a chave: este aparelho (a inscrição falsa) passa a receber
    const pronto = page.getByText(/^Pronto: os avisos (ficam ligados\.|chegam neste aparelho)/).first()
    await expect(pronto).toBeVisible()
    const comEnvio = /chegam neste aparelho/.test((await pronto.textContent()) ?? '')
    test.info().annotations.push({ type: 'envio', description: comEnvio ? 'build com a chave do envio' : 'build sem a chave do envio' })
    if (comEnvio) await expect(parar).toBeVisible()

    const mural = () => page.getByRole('region', { name: 'O que chega no celular' }).getByRole('switch', { name: 'Avisos novos no mural' })
    const tocar = async (ligado: 'true' | 'false') => {
      const gravou = page.waitForResponse((r) => r.url().includes('/rpc/salvar_preferencias_avisos') && r.ok())
      await mural().click()
      await expect(mural()).toHaveAttribute('aria-checked', ligado)
      await gravou
      await expect(mensagemNaTela(page, 'Preferência guardada.')).toBeVisible()
    }
    // sobra de uma rodada cortada no meio: o mural pode ter ficado desligado; o teste começa com ele ligado
    await expect(mural()).toBeVisible()
    if ((await mural().getAttribute('aria-checked')) === 'false') await tocar('true')

    await tocar('false')
    await page.reload()
    await expect(mural()).toHaveAttribute('aria-checked', 'false')
    // volta como estava (ligado)
    await tocar('true')
    await expect(page.getByRole('switch', { name: 'Silêncio à noite' })).toBeVisible()

    if (comEnvio) {
      // a inscrição falsa não pode ficar valendo no banco: o envio tentaria mandar para ela a cada 5 minutos
      await expect(parar).toBeVisible()
      const cancelou = page.waitForResponse((r) => r.url().includes('/rpc/cancelar_inscricao_push') && r.ok())
      await parar.click()
      await cancelou
      await expect(mensagemNaTela(page, 'Este aparelho parou de receber os avisos. Eles continuam no sino.')).toBeVisible()
    }
  })
})
