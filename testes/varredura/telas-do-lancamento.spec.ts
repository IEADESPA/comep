// A varredura das telas do lançamento nos aparelhos do presidente (07/12/2026): o iPhone 12 (WebKit), o notebook com o
// Firefox (1366×768 e 1280×720) e o Android (Pixel 7 e 360×640). Só à mão, pelo playwright.navegadores.config.ts (a
// verificação do GitHub não roda esta pasta). Só LÊ o banco de teste: abre cada tela, espera carregar e confere:
//   * nenhuma exceção na página;
//   * a página não rola (quem rola é o conteúdo, dentro da moldura) e a moldura cobre a janela;
//   * nada visível sai da tela pelos lados (o que está numa faixa que rola de lado, como as abas, não conta);
//   * nenhum texto espremido a ponto de quebrar a palavra no meio;
//   * na lista em linhas, o que desce para a linha de baixo (o valor, o selo) fica à direita;
// e guarda duas fotos de cada tela: a janela (o que se vê ao abrir) e o conteúdo inteiro, para olhar uma a uma.
// As fotos vão para a pasta de E2E_FOTOS (fora do repositório); sem ela, para test-results/varredura.
import { mkdirSync } from 'node:fs'
import { expect, test, type Page } from '../e2e/base'
import { arquivoDaSessao, type NomeUsuario } from '../e2e/ajuda'

const PASTA = process.env.E2E_FOTOS ?? 'test-results/varredura'

type Achados = {
  excecoes: string[]
  paginaSobrando: number
  paginaRolada: number
  molduraFaltando: number
  ladoPagina: number
  /** o conteúdo (dentro da moldura) mais largo que a área dele: a tela rola de lado */
  ladoConteudo: number
  foraDaTela: string[]
  /** o texto numa faixa tão estreita que a palavra quebra no meio */
  espremidos: string[]
  /** na lista em linhas, o que desceu para a linha de baixo e não ficou à direita */
  desalinhados: string[]
}

/** O que está errado na tela aberta (vazio: nada). */
async function medir(page: Page, excecoes: string[]): Promise<Achados> {
  const r = await page.evaluate(() => {
    const largura = window.innerWidth
    const raiz = document.getElementById('root')!.getBoundingClientRect()
    const naMoldura = document.querySelector('#root > .estrutura') !== null
    const descrever = (el: Element) => {
      const texto = (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40)
      const classe = typeof el.className === 'string' && el.className ? `.${el.className.trim().split(/\s+/).join('.')}` : ''
      return `${el.tagName.toLowerCase()}${classe} "${texto}"`
    }
    // a moldura: quem rola de lado aqui é a tela inteira, e isso é defeito (no celular, a tela "dança" para o lado)
    const MOLDURA = '#root, .estrutura, .coluna, .area-conteudo, .lateral'
    /** Dentro de uma faixa feita para rolar ou cortar de lado (as abas, a tabela larga): o usuário alcança, não conta. */
    const dentroDeFaixa = (el: Element) => {
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
        if (getComputedStyle(p).overflowX !== 'visible') return !p.matches(MOLDURA)
      }
      return false
    }
    const conteudo = document.querySelector('.area-conteudo')
    const fora: string[] = []
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const caixa = el.getBoundingClientRect()
      if (caixa.width === 0 || caixa.height === 0) continue
      const estilo = getComputedStyle(el)
      if (estilo.visibility === 'hidden' || estilo.position === 'fixed') continue
      if (el.closest('.somente-leitor, .titulo-so-computador, svg')) continue
      if (caixa.right <= largura + 1 && caixa.left >= -1) continue
      if (dentroDeFaixa(el)) continue
      // só o mais de fora: o filho de quem já saiu não repete
      if (el.parentElement && fora.some((f) => f === descrever(el.parentElement!))) continue
      fora.push(descrever(el))
    }
    // espremido: o texto que pode quebrar no meio da palavra (overflow-wrap: anywhere) ficou numa faixa tão estreita que
    // uma palavra comum não cabe ("Pres / iden / te"): os vizinhos tomaram a largura dele
    const espremidos: string[] = []
    for (const el of Array.from(document.querySelectorAll('body *'))) {
      const estilo = getComputedStyle(el)
      if (estilo.overflowWrap !== 'anywhere' && estilo.wordBreak !== 'break-all') continue
      const proprio = Array.from(el.childNodes)
        .filter((n) => n.nodeType === Node.TEXT_NODE)
        .map((n) => n.textContent ?? '')
        .join(' ')
      // só as palavras de letras (o CNPJ e os nomes inventados das contas de teste, como "mwcimi5u-computador", não
      // são palavras: podem quebrar); a letra mais estreita (0,5 do tamanho da fonte) para não acusar o que cabe
      const palavra = proprio.split(/[^\p{L}]+/u).reduce((maior, p) => (p.length > maior.length ? p : maior), '')
      if (palavra.length < 8) continue
      const caixa = el.getBoundingClientRect()
      const letra = parseFloat(estilo.fontSize) * 0.5
      if (caixa.width > 0 && caixa.width < palavra.length * letra) espremidos.push(descrever(el))
    }
    // desalinhado: na linha da lista com o texto (.linha-corpo), o que desceu para a linha de baixo (o valor, o selo, a
    // data) fica encostado à direita, como estava ao lado do texto (portão de 07/12/2026: os valores do Financeiro)
    // (as linhas que já quebravam com desenho próprio, como as do Financeiro com o recuo à esquerda, ficam de fora)
    const desalinhados: string[] = []
    const DESENHO_PROPRIO = '.fin-linha-pessoa, .fin-informe, .fin-linha-extrato, .linha-modelo-exclusivo'
    for (const li of Array.from(document.querySelectorAll('.lista-linhas > li')).filter((l) => !l.matches(DESENHO_PROPRIO))) {
      const corpo = li.querySelector(':scope > .linha-corpo')
      if (!corpo) continue
      const rc = corpo.getBoundingClientRect()
      if (rc.width === 0) continue
      const embaixo = Array.from(li.children).filter((f) => {
        const c = f.getBoundingClientRect()
        return f !== corpo && c.width > 0 && c.top >= rc.bottom - 1 && getComputedStyle(f).position !== 'absolute'
      })
      if (embaixo.length === 0) continue
      const fimDaLinha = li.getBoundingClientRect().right - parseFloat(getComputedStyle(li).paddingRight)
      const direita = Math.max(...embaixo.map((f) => f.getBoundingClientRect().right))
      if (fimDaLinha - direita > 2) desalinhados.push(descrever(li))
    }
    return {
      paginaSobrando: naMoldura ? Math.max(0, document.documentElement.scrollHeight - window.innerHeight) : 0,
      paginaRolada: naMoldura ? Math.round(window.scrollY) : 0,
      molduraFaltando: naMoldura ? Math.round(Math.abs(raiz.top) + Math.abs(window.innerHeight - raiz.bottom)) : 0,
      ladoPagina: Math.max(0, document.documentElement.scrollWidth - largura),
      ladoConteudo: conteudo ? Math.max(0, conteudo.scrollWidth - conteudo.clientWidth) : 0,
      foraDaTela: fora.slice(0, 8),
      espremidos: espremidos.slice(0, 8),
      desalinhados: desalinhados.slice(0, 8),
    }
  })
  return { excecoes: [...excecoes], ...r }
}

const NADA: Achados = { excecoes: [], paginaSobrando: 0, paginaRolada: 0, molduraFaltando: 0, ladoPagina: 0, ladoConteudo: 0, foraDaTela: [], espremidos: [], desalinhados: [] }

/** Abre a tela, espera carregar, mede e tira as duas fotos. */
async function conferir(page: Page, nome: string, projeto: string, excecoes: string[]) {
  await expect(page.getByRole('status').filter({ hasText: /^Carregando…$/ })).toHaveCount(0, { timeout: 30_000 })
  await page.waitForTimeout(400)
  const achados = await medir(page, excecoes)
  mkdirSync(PASTA, { recursive: true })
  await page.screenshot({ path: `${PASTA}/${projeto}--${nome}--janela.png` })
  // o conteúdo inteiro: a moldura solta só para a foto (a página passa a ter a altura do conteúdo)
  const solta = await page.addStyleTag({
    content: '#root:has(> .estrutura){height:auto!important;overflow:visible!important}.estrutura,.coluna,.area-conteudo{overflow:visible!important;min-height:0!important}',
  })
  // em pixels da tela (scale css): a lista longa no iPhone (3 pixels por ponto) passaria do limite de 32767 da foto
  await page.screenshot({ path: `${PASTA}/${projeto}--${nome}--inteira.png`, fullPage: true, scale: 'css' })
  await solta.evaluate((el) => (el as Element).remove())
  expect.soft(achados, `a tela "${nome}" no ${projeto}`).toEqual(NADA)
  excecoes.length = 0
}

type Tela = { nome: string; abrir: (page: Page) => Promise<void> }

const ir = (endereco: string) => async (page: Page) => {
  await page.goto(endereco)
}

/** Abre o primeiro item de uma lista (a ficha da igreja, o ministro). */
const primeiroDa = (endereco: string, lista: RegExp, depois = '') => async (page: Page) => {
  await page.goto(endereco)
  const link = page.getByRole('list', { name: lista }).getByRole('link').first()
  await expect(link).toBeVisible({ timeout: 30_000 })
  const href = await link.getAttribute('href')
  await page.goto(`${(href ?? '').replace(/^\/comep\//, '')}${depois}`)
}

const TELAS: Record<NomeUsuario | 'publico', Tela[]> = {
  presidenteIgreja: [
    { nome: 'inicio-presidente-igreja', abrir: ir('painel') },
    { nome: 'meu-perfil', abrir: ir('meu-perfil') },
    { nome: 'meu-perfil-igreja', abrir: ir('meu-perfil/igreja') },
    { nome: 'minha-igreja-dados', abrir: ir('minha-igreja') },
    { nome: 'minha-igreja-documentos', abrir: ir('minha-igreja/documentos') },
    { nome: 'minha-igreja-documento-ata', abrir: ir('minha-igreja/documentos/ata_diretoria') },
    { nome: 'minha-igreja-documento-ata-atualizar', abrir: ir('minha-igreja/documentos/ata_diretoria/atualizar') },
    { nome: 'minha-igreja-diretoria', abrir: ir('minha-igreja/diretoria') },
    { nome: 'minha-igreja-ministros', abrir: ir('minha-igreja/ministros') },
  ],
  presidencia: [
    { nome: 'inicio-presidencia', abrir: ir('painel') },
    { nome: 'igrejas-painel', abrir: ir('igrejas') },
    { nome: 'igrejas-lista', abrir: ir('igrejas/lista') },
    { nome: 'igreja-ficha', abrir: primeiroDa('igrejas/lista', /^Igrejas$/) },
    { nome: 'igreja-ficha-documentos', abrir: primeiroDa('igrejas/lista', /^Igrejas$/, '/documentos') },
    { nome: 'igreja-ficha-diretoria', abrir: primeiroDa('igrejas/lista', /^Igrejas$/, '/diretoria') },
    { nome: 'igrejas-cadastrar', abrir: ir('igrejas/nova') },
    { nome: 'igrejas-novas', abrir: ir('igrejas/conferir') },
    { nome: 'igrejas-regularizacao', abrir: ir('igrejas/regularizacao') },
    { nome: 'igrejas-denominacoes', abrir: ir('igrejas/denominacoes') },
    { nome: 'ministros-lista', abrir: ir('ministros') },
    { nome: 'ministro-ficha', abrir: primeiroDa('ministros', /^Ministros$/) },
    { nome: 'financeiro', abrir: ir('financeiro') },
    { nome: 'financeiro-contribuicoes', abrir: ir('financeiro/contribuicoes') },
    { nome: 'financeiro-caixa', abrir: ir('financeiro/caixa') },
    { nome: 'financeiro-comprovantes', abrir: ir('financeiro/comprovantes') },
    { nome: 'financeiro-caixa-transferencias', abrir: ir('financeiro/caixa/transferencias') },
    { nome: 'financeiro-despesas', abrir: ir('financeiro/despesas') },
    { nome: 'financeiro-despesas-autorizadas', abrir: ir('financeiro/despesas/autorizadas') },
    { nome: 'financeiro-prestacao-mes-a-mes', abrir: ir('financeiro/prestacao/mes-a-mes') },
    { nome: 'configuracoes', abrir: ir('configuracoes') },
    { nome: 'configuracoes-dados', abrir: ir('configuracoes/dados') },
  ],
  ministro: [{ nome: 'cadastrar-minha-igreja', abrir: ir('cadastrar-minha-igreja') }],
  semPerfil: [{ nome: 'meu-pedido', abrir: ir('meu-pedido') }],
  publico: [
    { nome: 'site-quero-me-associar', abrir: ir('associar') },
    { nome: 'site-associar-pedido', abrir: ir('associar/pedido') },
  ],
  tesouraria: [],
  conselho: [],
}

for (const [quem, telas] of Object.entries(TELAS)) {
  if (telas.length === 0) continue
  test.describe(`as telas de ${quem}`, () => {
    test.use({ storageState: quem === 'publico' ? { cookies: [], origins: [] } : arquivoDaSessao(quem as NomeUsuario) })
    test(`varredura: ${telas.map((t) => t.nome).join(', ')}`, async ({ page }, info) => {
      test.setTimeout(60_000 + telas.length * 30_000)
      const excecoes: string[] = []
      page.on('pageerror', (e) => excecoes.push(e.message))
      for (const tela of telas) {
        await test.step(tela.nome, async () => {
          await tela.abrir(page)
          await conferir(page, tela.nome, info.project.name, excecoes)
        })
      }
    })
  })
}
