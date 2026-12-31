// A moldura do sistema fica no lugar (defeitos do presidente na produção, 07/12/2026, no iPhone, no notebook com o
// Firefox e no Android). A moldura tem a altura da janela e quem rola é o conteúdo, dentro dela; a PÁGINA nunca rola.
// Antes, o campo de arquivo escondido (".somente-leitor", position: absolute) não tinha onde se apoiar dentro do conteúdo
// e esticava a página para baixo. Ao escolher o arquivo, o navegador rolava a página até ele e a moldura subia:
//   * defeito 1: a tela cortada pela metade, que o "atualizar" não resolvia (o navegador devolve a rolagem da página);
//   * defeito 2: com os cargos da diretoria, o formulário cresce e a moldura saía inteira da tela (toda branca);
//   * defeito 3: com o teclado, o navegador rolava a página para mostrar o campo; o teclado sumia e a faixa ficava branca.
// E o 2º pedido do presidente: uma exceção ao desenhar uma tela nunca mais deixa a página toda branca (limite de erro).
// Nada aqui grava no banco: os formulários não são mandados.
import { expect, test, type Page } from './base'
import { arquivoDaSessao, cnpjAleatorio, DENOMINACAO_DE_TESTE, noCelular, pdfFicticio } from './ajuda'

/** Onde a moldura está: a página não rola (nem tem para onde rolar) e a moldura cobre a janela, de cima a baixo. */
async function moldura(page: Page) {
  return page.evaluate(() => {
    const raiz = document.getElementById('root')!.getBoundingClientRect()
    return {
      paginaRolada: Math.round(window.scrollY),
      paginaSobrando: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
      topo: Math.round(raiz.top),
      faltaEmbaixo: Math.round(window.innerHeight - raiz.bottom),
    }
  })
}

const NO_LUGAR = { paginaRolada: 0, paginaSobrando: 0, topo: 0, faltaEmbaixo: 0 }

/** A foto da tela como o usuário a vê, para o "antes e depois" do PR: só à mão, com E2E_FOTOS (a pasta, fora do Git). */
async function foto(page: Page, nome: string) {
  const pasta = process.env.E2E_FOTOS
  if (pasta) await page.screenshot({ path: `${pasta}/depois-${test.info().project.name}-${nome}.png` })
}

/** As exceções da página (uma exceção ao desenhar derrubava o app inteiro). */
function anotarExcecoes(page: Page): string[] {
  const excecoes: string[] = []
  page.on('pageerror', (e) => excecoes.push(e.message))
  return excecoes
}

/** Clica no "Escolher…" (o rótulo abre a janela do sistema) e escolhe o PDF fictício; depois, o foco no campo (o Tab). */
async function escolherArquivo(page: Page, rotulo: string, nome: string, { ataDaDiretoria = false } = {}) {
  const janela = page.waitForEvent('filechooser')
  await page.locator('label.zona-envio', { hasText: rotulo }).click()
  await (await janela).setFiles(pdfFicticio(nome))
  expect(await moldura(page), 'depois de escolher o arquivo, a moldura continua na tela').toEqual(NO_LUGAR)
  if (ataDaDiretoria) {
    // a ata da diretoria (rodada 40, 9.29): a escolhida vira a caixa no alto, com o "Trocar", no lugar do campo
    await expect(page.locator('.caixa-ata').filter({ hasText: '1 parte · escolhida' })).toBeInViewport()
    await expect(page.getByLabel(rotulo, { exact: true })).toHaveCount(0)
    return
  }
  await expect(page.getByRole('list', { name: 'Partes escolhidas' }).getByText(nome)).toBeInViewport()
  // o campo escondido também recebe o foco pelo teclado (Tab) e pelo leitor de tela: a página não rola
  await page.getByLabel(rotulo, { exact: true }).focus()
  expect(await moldura(page), 'com o foco no campo escondido, a moldura continua na tela').toEqual(NO_LUGAR)
}

test.describe('a presidência cadastra uma igreja', () => {
  test.use({ storageState: arquivoDaSessao('presidencia') })

  /** Cadastrar igreja até o passo 3 (Pastor e diretoria), com seis cargos: o formulário fica bem comprido. */
  async function ateOsCargos(page: Page) {
    await page.goto('igrejas/nova')
    await page.getByLabel(/^Nome da igreja/).fill('Igreja Fictícia da Moldura (teste, não é mandada)')
    await page.getByLabel(/^Denominação/).selectOption({ label: DENOMINACAO_DE_TESTE })
    await page.getByLabel(/^CNPJ/).fill(cnpjAleatorio())
    await page.getByRole('radio', { name: /^Organização religiosa/ }).check()
    await page.getByRole('button', { name: /^Continuar/ }).click()
    await page.getByRole('button', { name: /^Continuar/ }).click()
    await page.getByLabel(/^Posse \(data da ata\)/).fill('2026-01-10')
    const cargos = page.getByRole('list', { name: 'Cargos da diretoria' })
    for (const [i, nome] of ['Pessoa Fictícia Um', 'Pessoa Fictícia Dois', 'Pessoa Fictícia Três', 'Pessoa Fictícia Quatro'].entries()) {
      await cargos.getByRole('textbox', { name: `Nome completo ${i + 1}`, exact: true }).fill(nome)
    }
    for (const [i, cargo] of [['1º Vogal', 'Pessoa Fictícia Cinco'], ['2º Vogal', 'Pessoa Fictícia Seis']].entries()) {
      await page.getByRole('button', { name: '+ Adicionar cargo' }).click()
      await cargos.getByRole('textbox', { name: `Cargo ${i + 5}`, exact: true }).fill(cargo[0])
      await cargos.getByRole('textbox', { name: `Nome completo ${i + 5}`, exact: true }).fill(cargo[1])
    }
    await expect(page.getByText(/^A diretoria vale até \d{2}\/\d{2}\/\d{4}$/)).toBeVisible()
  }

  test('defeitos 1 e 2: depois dos cargos, escolher o documento não corta nem apaga a tela', async ({ page }) => {
    const excecoes = anotarExcecoes(page)
    await ateOsCargos(page)
    await page.getByRole('button', { name: /^Continuar/ }).click()
    await expect(page.getByRole('heading', { name: /Documentos$/, level: 2 })).toBeVisible()
    await escolherArquivo(page, 'Escolher o estatuto', 'estatuto-ficticio.pdf')
    // a ata vem por último: o campo dela fica bem embaixo, longe da janela
    await escolherArquivo(page, 'Escolher a ata', 'ata-ficticia.pdf')
    await foto(page, 'cadastrar-igreja-ata-depois-dos-cargos')
    expect(excecoes, 'nenhuma exceção na página').toEqual([])
  })

  test('defeito 3: o teclado aparece e some, e a moldura volta a ocupar a tela, sem faixa branca', async ({ page }) => {
    const excecoes = anotarExcecoes(page)
    await ateOsCargos(page)
    await page.getByRole('button', { name: /^Continuar/ }).click()
    await expect(page.getByRole('heading', { name: /Documentos$/, level: 2 })).toBeVisible()
    const janela = page.viewportSize()!
    // o teclado aparece: a janela fica mais baixa, o campo de baixo ("Que documento é?") recebe o foco e o navegador
    // rola a página para deixá-lo acima do teclado (é o que o Android e o iPhone fazem quando a página pode rolar)
    const teclado = Math.round(janela.height * 0.45)
    await page.setViewportSize({ width: janela.width, height: janela.height - teclado })
    await page.getByRole('textbox', { name: 'Que documento é?' }).focus()
    await page.evaluate((altura) => window.scrollBy(0, altura), teclado)
    // o teclado some
    await page.setViewportSize(janela)
    await expect.poll(() => moldura(page), { message: 'a moldura volta a ocupar a janela inteira' }).toEqual(NO_LUGAR)
    expect(await page.evaluate(() => Math.round(document.getElementById('root')!.getBoundingClientRect().height)), 'a moldura tem a altura da janela').toBe(janela.height)
    await foto(page, 'teclado-depois-que-some')
    expect(excecoes, 'nenhuma exceção na página').toEqual([])
  })
})

test.describe('quem preside a igreja, na Minha igreja', () => {
  test.use({ storageState: arquivoDaSessao('presidenteIgreja') })

  test('defeitos 1 e 2: a diretoria com os cargos novos e, depois, a ata: a tela continua no lugar', async ({ page }) => {
    const excecoes = anotarExcecoes(page)
    // a ata nova tem página própria (rodada 40, 9.29)
    await page.goto('minha-igreja/diretoria/ata-nova')
    const cargos = page.getByRole('list', { name: 'Cargos da diretoria' })
    await expect(cargos).toBeVisible()
    const antes = await cargos.getByRole('listitem').count()
    for (const [i, cargo] of [['1º Vogal', 'Pessoa Fictícia Cinco'], ['2º Vogal', 'Pessoa Fictícia Seis']].entries()) {
      await page.getByRole('button', { name: '+ Adicionar cargo' }).click()
      await cargos.getByRole('textbox', { name: `Cargo ${antes + i + 1}`, exact: true }).fill(cargo[0])
      await cargos.getByRole('textbox', { name: `Nome completo ${antes + i + 1}`, exact: true }).fill(cargo[1])
    }
    await escolherArquivo(page, 'Escolher os arquivos do documento', 'ata-ficticia.pdf', { ataDaDiretoria: true })
    await foto(page, 'minha-igreja-ata-depois-dos-cargos')
    expect(excecoes, 'nenhuma exceção na página').toEqual([])
  })

  test('o limite de erro de cada rota não recarrega a tela ao trocar de aba (a Minha igreja não busca tudo de novo)', { tag: '@so-computador' }, async ({ page }) => {
    await page.goto('minha-igreja/documentos')
    await expect(page.getByRole('heading', { name: 'Documentos da igreja', level: 3 })).toBeVisible()
    await page.waitForLoadState('networkidle')
    const buscas: string[] = []
    page.on('request', (pedido) => {
      if (pedido.url().includes('/rest/v1/rpc/minha_igreja')) buscas.push(pedido.url())
    })
    await page.getByRole('navigation', { name: 'Partes da minha igreja' }).getByRole('link', { name: 'Diretoria', exact: true }).click()
    await expect(page).toHaveURL(/\/minha-igreja\/diretoria$/)
    await page.waitForLoadState('networkidle')
    expect(buscas, 'a troca de aba usa o que a tela já tinha').toEqual([])
  })

  test.describe('com o banco respondendo com defeito', () => {
    // O app instalado (o service worker do workbox) assume a página logo que abre; no Safari (WebKit), os pedidos que
    // passam por ele não chegam ao page.route, e a resposta com defeito não seria entregue. Sem ele, o pedido vai
    // direto ao banco e o page.route o pega em todos os navegadores.
    test.use({ serviceWorkers: 'block' })

    /**
     * A resposta do banco vem com um defeito (a situação da igreja sem a lista do que venceu) e a tela não consegue se
     * desenhar. Antes, o React tirava o app inteiro da página e ela ficava toda branca. (Se um dia a Minha igreja
     * aceitar esse nulo, troque o defeito por outro que derrube a tela: o que se testa aqui é o limite de erro.)
     */
    async function derrubarAMinhaIgreja(page: Page) {
      await page.route('**/rest/v1/rpc/minha_igreja*', async (rota) => {
        const resposta = await rota.fetch()
        const dados = await resposta.json()
        await rota.fulfill({ response: resposta, json: { ...dados, situacao: { ...dados.situacao, situacao: 'suspensa', vencidos: null } } })
      })
      await page.goto('minha-igreja/documentos')
      const aviso = page.getByRole('alert').filter({ hasText: 'Algo deu errado nesta tela' })
      await expect(aviso).toBeVisible()
      return aviso
    }

    test('uma exceção ao desenhar a tela mostra o aviso, com o menu e o Recarregar, e não deixa a página branca', async ({ page }) => {
      const aviso = await derrubarAMinhaIgreja(page)
      await expect(aviso.getByRole('button', { name: 'Recarregar a tela' })).toBeVisible()
      // o título do aviso é o da tela (a que caiu levou o dela) e recebe o foco: o teclado e o leitor de tela começam dele
      await expect(aviso.getByRole('heading', { name: 'Algo deu errado nesta tela', level: 1 })).toBeFocused()
      await foto(page, 'excecao-aviso-com-o-menu')
      // só a tela caiu: a moldura, com a navegação, continua
      await expect(page.locator('.estrutura')).toBeVisible()
      const inicio = page.getByRole('link', { name: 'Início', exact: true }).filter({ visible: true }).first()
      await expect(inicio).toBeVisible()
      // outra tela abre normalmente (o limite é de cada rota)
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      await inicio.click()
      await expect(page).toHaveURL(/\/painel$/)
      await expect(aviso).toHaveCount(0)
    })

    test('o aviso sai quando muda só a consulta do endereço (o filtro), e a tela tenta de novo', { tag: '@so-computador' }, async ({ page }) => {
      const aviso = await derrubarAMinhaIgreja(page)
      await page.unrouteAll({ behavior: 'ignoreErrors' })
      // a mesma tela com outra consulta (como um filtro "?mes=" do Financeiro), pela navegação do próprio app
      await page.evaluate(() => {
        window.history.pushState(null, '', `${window.location.pathname}?de-novo=1`)
        window.dispatchEvent(new PopStateEvent('popstate'))
      })
      await expect(aviso).toHaveCount(0)
      await expect(page.getByRole('heading', { name: 'Documentos da igreja', level: 3 })).toBeVisible()
    })
  })
})

test.describe('o editor do modelo da credencial, na tela inteira (fora da moldura)', () => {
  // O editor está "Em breve" no lançamento (a rota mostra a página "Em breve"), então a prova monta o esqueleto dele
  // com as classes de verdade (EditorModelo.tsx) sobre o CSS do app publicado: o painel de propriedades comprido, com
  // os rótulos escondidos (".somente-leitor") dentro de rótulos que não se apoiam em nada. Antes, eles esticavam a
  // página (1654 px no portão de 07/12/2026), e a roda do mouse ou a tecla End levavam o editor inteiro para fora da
  // tela, como os defeitos 1 a 3 na moldura. É só de computador.
  test('o editor não sai da tela: a página não rola, nem com a roda do mouse, nem com o End, nem com o foco no fim', async ({ page }) => {
    test.skip(noCelular(page), 'o editor é feito no computador')
    await page.goto('entrar')
    await expect(page.getByRole('heading', { name: 'Entrar', level: 1 })).toBeVisible()
    await page.evaluate(() => {
      const cores = Array.from(
        { length: 40 },
        (_, i) =>
          `<div class="campo-cor-com-amostras"><span class="rotulo-pequeno">Cor ${i + 1}</span><div class="amostras-linha"><label class="campo-cor"><span class="somente-leitor">Cor ${i + 1}</span><input type="color" value="#b91c1c" id="cor-${i + 1}"></label></div></div>`,
      ).join('')
      const editor = document.createElement('div')
      editor.id = 'prova-editor'
      editor.innerHTML = `<div class="editor-cheio-pagina"><div class="editor-cheio">
        <header class="editor-cheio-topo"><span class="editor-cheio-nome"><h1>Modelo: fictício</h1></span><label class="editor-zoom"><span class="somente-leitor">Zoom</span><select><option>100%</option></select></label></header>
        <div class="editor-cheio-corpo">
          <nav class="editor-trilho" aria-label="Ferramentas do editor"><button type="button">Textos</button></nav>
          <aside class="editor-gaveta"><label class="campo-busca-pequeno"><span class="somente-leitor">Buscar símbolo</span><input type="search"></label></aside>
          <div class="editor-mesa"><div class="editor-area">a credencial</div></div>
          <aside class="editor-propriedades">${cores}</aside>
        </div></div></div>`
      document.getElementById('root')!.style.display = 'none'
      document.body.append(editor)
    })
    const posicao = () =>
      page.evaluate(() => ({
        paginaSobrando: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
        paginaRolada: Math.round(window.scrollY),
        topoDoEditor: Math.round(document.querySelector('.editor-cheio')!.getBoundingClientRect().top),
      }))
    const NO_LUGAR_EDITOR = { paginaSobrando: 0, paginaRolada: 0, topoDoEditor: 0 }
    expect(await posicao(), 'o editor tem a altura da janela, e a página não tem para onde rolar').toEqual(NO_LUGAR_EDITOR)
    // a roda do mouse sobre o painel de propriedades: rola o painel até o fim, e não a página
    const painel = page.locator('.editor-propriedades')
    const caixa = (await painel.boundingBox())!
    await page.mouse.move(caixa.x + caixa.width / 2, caixa.y + caixa.height / 2)
    for (let i = 0; i < 20; i++) await page.mouse.wheel(0, 600)
    await expect.poll(() => painel.evaluate((p) => p.scrollTop > 0), { message: 'quem rola é o painel' }).toBe(true)
    expect(await posicao(), 'com a roda do mouse').toEqual(NO_LUGAR_EDITOR)
    await page.keyboard.press('End')
    expect(await posicao(), 'com a tecla End').toEqual(NO_LUGAR_EDITOR)
    await page.locator('#cor-40').focus()
    expect(await posicao(), 'com o foco na última cor').toEqual(NO_LUGAR_EDITOR)
  })
})
