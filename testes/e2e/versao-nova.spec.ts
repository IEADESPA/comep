// O app guardado no aparelho e a versão nova (rodada 40, tela 13.12, aprovada em 08/12/2026; issue #132). Corrige o
// que o portão de 08/12 barrou no 878edd3:
//   - M1: a recarga sozinha apagava o que estava nos passos anteriores de um cadastro. Agora a versão nova nunca
//     recarrega sozinha no meio de um cadastro (nem em entrar e senha, com algo digitado): só o aviso;
//   - M2: o aviso ficava embaixo e cobria o botão de enviar no celular. Agora é uma faixa no ALTO, que empurra a tela,
//     com "Depois" (fecha) e "Atualizar", de 44 px;
//   - B1: na primeira publicação, a página que já é a nova não recarrega nem avisa;
//   - B3: /comep/teste, sem a barra final, não abre o app oficial guardado.
// Fora de um cadastro, a versão nova entra sozinha quando a pessoa muda de tela (sem aviso).
// A causa de fundo do app que não abria sem internet: o manifest.webmanifest ia duas vezes na lista do service worker,
// e o Workbox recusava a lista inteira. O globPatterns deixou de pedir o webmanifest.
// Não usa o banco: um servidor local serve uma cópia do build (dist/) em /comep/, e "publicar" muda o index.html (uma
// marca da versão) e o sw.js (a revisão do index.html), como faz um build novo. Precisa do build local (npm run build;
// VERSAO_NOVA_DIST aponta outro build, para ver o teste falhar com o código de antes). Rodar sem o login do comep-teste:
//   npx playwright test versao-nova --project=computador --project=celular --no-deps
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { extname, join, normalize, resolve } from 'node:path'
import { expect, test, type Page } from './base'

const DIST = resolve(process.env.VERSAO_NOVA_DIST ?? join(import.meta.dirname, '..', '..', 'dist'))
const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}
const PAGINA_DO_AMBIENTE_DE_TESTE = '<!doctype html><title>teste</title><p>O ambiente de teste</p>'

test.skip(!existsSync(join(DIST, 'sw.js')), 'precisa do build local (npm run build)')

// Nada sai do computador: o navegador não acha nenhum endereço além do servidor local (o Supabase do comep-teste fica de
// fora). Não dá para barrar com o page.route: com ele, a navegação passa por fora do service worker (o Chromium entrega
// a página pela rede) e o teste não veria a versão guardada. Sem a placa de vídeo, como em todos os testes.
test.use({ launchOptions: { args: ['--disable-gpu', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1'] } })

let servidor: Server
let origem = ''
// a pasta que o servidor serve agora (uma cópia do dist por teste)
let pasta = ''

test.beforeAll(async () => {
  servidor = createServer((pedido, resposta) => {
    const caminho = decodeURIComponent(new URL(pedido.url ?? '/', 'http://x').pathname)
    if (!caminho.startsWith('/comep/')) {
      resposta.writeHead(404).end()
      return
    }
    // o ambiente de teste é outro site, no mesmo endereço (o GitHub Pages publica os dois juntos)
    if (/^\/comep\/teste(\/|$)/.test(caminho)) {
      resposta.writeHead(200, { 'Content-Type': TIPOS['.html'], 'Cache-Control': 'no-cache' }).end(PAGINA_DO_AMBIENTE_DE_TESTE)
      return
    }
    let arquivo = normalize(join(pasta, caminho.slice('/comep/'.length)))
    // o endereço de uma tela (sem extensão) abre o app, como o GitHub Pages faz com o 404.html
    if (!arquivo.startsWith(pasta) || !existsSync(arquivo) || statSync(arquivo).isDirectory()) {
      if (extname(caminho) !== '') {
        resposta.writeHead(404).end()
        return
      }
      arquivo = join(pasta, 'index.html')
    }
    resposta.writeHead(200, { 'Content-Type': TIPOS[extname(arquivo)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' })
    resposta.end(readFileSync(arquivo))
  })
  await new Promise<void>((pronto) => servidor.listen(0, '127.0.0.1', pronto))
  origem = `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`
})

test.afterAll(async () => {
  await new Promise((fim) => servidor.close(fim))
})

test.beforeEach(() => {
  pasta = mkdtempSync(join(tmpdir(), 'comep-versao-nova-'))
  cpSync(DIST, pasta, { recursive: true })
})

test.afterEach(() => {
  rmSync(pasta, { recursive: true, force: true })
})

/** "Publica" a versão: o index.html ganha a marca dela e o sw.js, a revisão nova do index.html (o que muda num build novo). */
function publicar(versao: string) {
  const index = join(pasta, 'index.html')
  const html = readFileSync(index, 'utf8').replace(/<meta name="versao-de-teste"[^>]*>/, '')
  writeFileSync(index, html.replace('</head>', `<meta name="versao-de-teste" content="${versao}"></head>`))
  const sw = join(pasta, 'sw.js')
  const codigo = readFileSync(sw, 'utf8')
  const revisao = /\{url:"index\.html",revision:"[^"]*"\}/
  expect(codigo).toMatch(revisao)
  writeFileSync(sw, codigo.replace(revisao, `{url:"index.html",revision:"versao-de-teste-${versao}"}`))
  // a marca do build novo (vite.config.ts): a página compara com a dela
  writeFileSync(join(pasta, 'versao.json'), JSON.stringify({ versao: `versao-de-teste-${versao}` }))
}

const marca = (page: Page, versao: string) => page.locator(`meta[name="versao-de-teste"][content="${versao}"]`)
const aviso = (page: Page) => page.getByRole('status').filter({ hasText: 'versão nova do sistema' })

/** A página na tela veio do app guardado (o service worker entregou), não da rede. */
const veioDoAppGuardado = (page: Page) =>
  page.evaluate(() => (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming).workerStart > 0)

/** Conta as cargas da página (a primeira e cada recarga). */
function contarCargas(page: Page) {
  const contagem = { cargas: 0 }
  page.on('load', () => void contagem.cargas++)
  return contagem
}

/** Abre a tela de entrar e espera o app ficar guardado no aparelho (o service worker no comando da página). */
async function abrirOAppGuardado(page: Page) {
  await page.goto(`${origem}/comep/entrar`)
  await expect(page.getByLabel('E-mail')).toBeVisible()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
}

/**
 * Da tela de entrar para o primeiro acesso, pelo link, e espera a tela nova. O endereço muda na hora do clique, mas a
 * tela vem depois, numa transição do roteador (o BrowserRouter do react-router troca a tela com o startTransition): logo
 * depois do toHaveURL, o "primeiro campo" ainda podia ser o E-mail da tela de entrar, e o texto sumia com ela (14/12/2026,
 * PR #153). O primeiro campo do primeiro acesso é o código; o teste escreve no E-mail, pelo nome.
 */
async function irParaOPrimeiroAcesso(page: Page) {
  await page.getByRole('link', { name: /primeiro acesso/i }).first().click()
  await expect(page).toHaveURL(/primeiro-acesso/)
  await expect(page.getByRole('heading', { name: 'Primeiro acesso', level: 1 })).toBeVisible()
}

/** O service worker novo assumiu a página (a versão nova chegou), sem esperar recarga. */
async function procurarAVersaoNova(page: Page) {
  await page.evaluate(
    () =>
      new Promise<void>((pronto, falhou) => {
        navigator.serviceWorker.addEventListener('controllerchange', () => pronto(), { once: true })
        navigator.serviceWorker
          .getRegistration()
          .then((r) => r?.update())
          .catch(falhou)
      }),
  )
}

test('o app guardado abre sem internet', async ({ page, context }) => {
  await abrirOAppGuardado(page)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByLabel('E-mail')).toBeVisible()
  expect(await veioDoAppGuardado(page)).toBe(true)
  await context.setOffline(false)
})

test('B1: na primeira abertura, a página que já é a nova não recarrega nem avisa', async ({ page }) => {
  const contagem = contarCargas(page)
  // o primeiro service worker assume a página (clientsClaim): a versão publicada é a mesma desta página
  await abrirOAppGuardado(page)
  await page.waitForTimeout(1_000)
  // nem a troca de tela recarrega (não há versão nova esperando), nem o digitado faz aparecer o aviso
  await irParaOPrimeiroAcesso(page)
  const email = page.getByLabel('E-mail', { exact: true })
  await email.fill('pessoa.ficticia@example.com')
  await page.waitForTimeout(1_500)
  expect(contagem.cargas).toBe(1)
  await expect(aviso(page)).toHaveCount(0)
  await expect(email).toHaveValue('pessoa.ficticia@example.com')
})

test('fora de um cadastro, a versão nova não recarrega a tela que a pessoa lê: entra quando ela muda de tela', async ({ page }) => {
  await abrirOAppGuardado(page)
  await page.goto(`${origem}/comep/associar`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  const contagem = contarCargas(page)
  publicar('2')
  await procurarAVersaoNova(page)
  await page.waitForTimeout(1_500)
  expect(contagem.cargas).toBe(0)
  await expect(marca(page, '2')).toHaveCount(0)
  await expect(aviso(page)).toHaveCount(0)
  // a troca de tela pelo próprio app (sem abrir de novo): a versão nova entra, sem aviso
  await page.evaluate(() => {
    window.history.pushState(null, '', '/comep/entrar')
    window.dispatchEvent(new PopStateEvent('popstate'))
  })
  await expect(marca(page, '2')).toHaveCount(1, { timeout: 15_000 })
  await expect(page.getByLabel('E-mail')).toBeVisible()
  expect(await veioDoAppGuardado(page)).toBe(true)
  await expect(aviso(page)).toHaveCount(0)
})

test('M1/M2: com o e-mail digitado e a pessoa já no primeiro acesso, nada recarrega; o aviso fica no alto e "Depois" fecha', async ({ page }) => {
  await abrirOAppGuardado(page)
  const contagem = contarCargas(page)
  await page.getByLabel('E-mail').fill('pessoa.ficticia@example.com')
  // segue para o primeiro acesso: o campo do e-mail sai da tela (o C4 do portão)
  await irParaOPrimeiroAcesso(page)
  const campo = page.getByLabel('E-mail', { exact: true })
  await campo.fill('pessoa.ficticia@example.com')
  publicar('3')
  await procurarAVersaoNova(page)
  await expect(aviso(page)).toBeVisible()
  await expect(aviso(page)).toContainText('Ao atualizar, o que você digitou nesta tela se apaga.')
  expect(contagem.cargas).toBe(0)
  await expect(marca(page, '3')).toHaveCount(0)
  await expect(campo).toHaveValue('pessoa.ficticia@example.com')
  // no alto: acima do formulário, sem cobrir o botão de mandar; os dois botões com 44 px
  const faixa = (await aviso(page).boundingBox())!
  const enviar = (await page.locator('form button[type="submit"]').first().boundingBox())!
  expect(faixa.y + faixa.height).toBeLessThanOrEqual(enviar.y)
  for (const nome of ['Depois', 'Atualizar']) {
    expect((await aviso(page).getByRole('button', { name: nome }).boundingBox())!.height).toBeGreaterThanOrEqual(44)
  }
  await aviso(page).getByRole('button', { name: 'Depois' }).click()
  await expect(aviso(page)).toHaveCount(0)
  await expect(campo).toHaveValue('pessoa.ficticia@example.com')
  expect(contagem.cargas).toBe(0)
})

test('com algo digitado, "Atualizar" traz a versão nova', async ({ page }) => {
  await abrirOAppGuardado(page)
  await page.getByLabel('E-mail').fill('pessoa.ficticia@example.com')
  publicar('4')
  await procurarAVersaoNova(page)
  await expect(aviso(page)).toBeVisible()
  await expect(marca(page, '4')).toHaveCount(0)
  await aviso(page).getByRole('button', { name: 'Atualizar' }).click()
  await expect(marca(page, '4')).toHaveCount(1)
  expect(await veioDoAppGuardado(page)).toBe(true)
  await expect(aviso(page)).toHaveCount(0)
})

test('ao voltar para o app que estava em segundo plano, ele procura a versão nova (e ela entra na troca de tela)', async ({ page }) => {
  await abrirOAppGuardado(page)
  publicar('5')
  const assumiu = page.evaluate(
    () => new Promise<void>((pronto) => navigator.serviceWorker.addEventListener('controllerchange', () => pronto(), { once: true })),
  )
  // a volta para o app (a aba ou o app instalado de novo à vista)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await assumiu
  await page.getByRole('link', { name: /primeiro acesso/i }).first().click()
  await expect(marca(page, '5')).toHaveCount(1, { timeout: 15_000 })
})

test('B3: com o app oficial guardado, /comep/teste (com e sem a barra final) abre o ambiente de teste', async ({ page }) => {
  await abrirOAppGuardado(page)
  for (const endereco of ['teste', 'teste/', 'teste/entrar']) {
    await page.goto(`${origem}/comep/${endereco}`)
    await expect(page.getByText('O ambiente de teste')).toBeVisible()
  }
})
