import { defineConfig, devices } from '@playwright/test'
import base from './playwright.config'

// A prova nos navegadores do presidente (07/12/2026): o iPhone 12 com o Safari, o notebook com o Firefox e, em terceiro,
// o Android (o Pixel 7 e um celular pequeno, 360×640). Só à mão, no computador, contra o banco de TESTE (uma rodada por
// vez, com a trava do comep-teste): a verificação do GitHub continua com o playwright.config.ts (Chrome no computador e
// no celular).
//   npx playwright install webkit firefox        (uma vez)
//   npm run build
//   npx playwright test -c playwright.navegadores.config.ts moldura-no-lugar
//   E2E_CONTAS="presidencia|presidenteIgreja|ministro|semPerfil" npx playwright test -c playwright.navegadores.config.ts varredura
// O "preparar" roda antes sozinho (é dependência), e entra só com as contas pedidas (cada login conta no limite do
// Supabase): a varredura precisa também do ministro e de quem não tem perfil.
const canal = process.platform === 'win32' ? 'msedge' : 'chrome'
const contas = process.env.E2E_CONTAS ?? 'presidencia|presidenteIgreja'
// Sem a placa de vídeo também no Firefox (a regra da bancada: num dos notebooks, o navegador sem tela com a GPU dá tela azul)
const SEM_PLACA_FIREFOX = { firefoxUserPrefs: { 'layers.acceleration.disabled': true, 'gfx.webrender.software': true } }
// a prova da moldura (testes/e2e) e a varredura das telas do lançamento (testes/varredura)
const PROVA = ['**/e2e/moldura-no-lugar.spec.ts', '**/varredura/*.spec.ts']
const SO_A_VARREDURA = '**/varredura/*.spec.ts'

export default defineConfig({
  ...base,
  testDir: 'testes',
  projects: [
    {
      name: 'preparar',
      testMatch: '**/e2e/*.setup.ts',
      grep: new RegExp(`sessão de (${contas})$`),
      use: { ...devices['Desktop Chrome'], channel: canal },
    },
    // o WebKit do Playwright no Windows desenha sem a placa de vídeo; o "--disable-gpu" é do Chrome
    { name: 'iphone', testMatch: PROVA, use: { ...devices['iPhone 12'], launchOptions: {} }, dependencies: ['preparar'] },
    {
      name: 'firefox-1366',
      testMatch: PROVA,
      use: { browserName: 'firefox', viewport: { width: 1366, height: 768 }, launchOptions: SEM_PLACA_FIREFOX },
      dependencies: ['preparar'],
    },
    {
      name: 'firefox-1280',
      testMatch: PROVA,
      use: { browserName: 'firefox', viewport: { width: 1280, height: 720 }, launchOptions: SEM_PLACA_FIREFOX },
      dependencies: ['preparar'],
    },
    { name: 'android', testMatch: PROVA, use: { ...devices['Pixel 7'], channel: canal }, dependencies: ['preparar'] },
    {
      name: 'android-360',
      testMatch: SO_A_VARREDURA,
      use: { ...devices['Pixel 7'], viewport: { width: 360, height: 640 }, channel: canal },
      dependencies: ['preparar'],
    },
  ],
})
