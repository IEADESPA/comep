import { defineConfig, devices } from '@playwright/test'
import { existsSync, readFileSync } from 'node:fs'
import { ESPERA_DA_TELA } from './testes/e2e/carga'

// Testes de ponta a ponta (trava 3 — PROJETO.md, seção 14): um navegador de verdade abre o app
// ligado ao banco de TESTE e entra com usuários FICTÍCIOS de cada perfil.
// As senhas desses usuários vêm de .env.e2e.local (no computador, fora do repositório)
// ou dos Secrets do GitHub (no GitHub Actions).
if (existsSync('.env.e2e.local')) {
  for (const linha of readFileSync('.env.e2e.local', 'utf8').split('\n')) {
    const par = linha.match(/^([A-Z0-9_]+)=(.*)$/)
    if (par && !process.env[par[1]]) process.env[par[1]] = par[2]
  }
}

// E2E_URL permite testar o site publicado: o oficial (https://ieadespa.github.io/comep/, antes do lançamento)
// ou o ambiente de teste (https://ieadespa.github.io/comep/teste/). Os testes valem nos dois endereços.
// Sem ela, os testes sobem o build local em http://localhost:4173/comep/.
const urlExterna = process.env.E2E_URL
// Navegador: Edge no Windows, Chrome no GitHub; "chromium" usa o navegador do próprio Playwright.
const canalPedido = process.env.E2E_CANAL ?? (process.platform === 'win32' ? 'msedge' : 'chrome')
const canal = canalPedido === 'chromium' ? undefined : canalPedido

export default defineConfig({
  testDir: 'testes/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  // Só o log na tela: nenhum relatório em arquivo, que poderia levar o rastro com a sessão (e o relatório HTML mostra
  // cada "Fill" com o valor digitado, inclusive a senha das contas de teste)
  reporter: 'list',
  // Rede de verdade: o login no Supabase às vezes passa de 5 s (padrão do Playwright)
  timeout: 60_000,
  // No GitHub, a rodada para sozinha antes do limite do job (40 min, no workflow): assim saem o resumo do que falhou e as
  // fotos. Cortada pelo GitHub (22/12/2026), a rodada perdeu os dois.
  globalTimeout: process.env.CI ? 35 * 60_000 : 0,
  // Mais que o tempo limite da leitura do app (testes/e2e/carga.ts): com 15 s, o teste desistia da tela antes do app
  // (o comep-teste lento, 14/12/2026)
  expect: { timeout: ESPERA_DA_TELA },
  use: {
    baseURL: urlExterna ?? 'http://localhost:4173/comep/',
    locale: 'pt-BR',
    // O clique ou o preenchimento que não acha o alvo falha em 30 s. Sem limite, ele esperava até o fim do teste: em
    // 22/12/2026, a repetição da regularizacao gastou 4 minutos parada num "Tentar de novo".
    actionTimeout: ESPERA_DA_TELA,
    navigationTimeout: ESPERA_DA_TELA,
    // No GitHub (repositório público), nada de rastro: ele guarda a senha digitada no login e a sessão. A foto da tela
    // que falhou, sim: os dados do comep-teste são fictícios e o campo de senha sai com bolinhas. O workflow sobe SÓ as
    // fotos (.png), por poucos dias; o error-context.md fica de fora, porque o resumo da tela dele mostra o texto
    // digitado num campo de senha. O que a tela tinha e os pedidos sem resposta saem no log (testes/e2e/base.ts).
    // No computador, tudo fica na pasta local test-results (fora do Git), para achar o defeito.
    trace: process.env.CI ? 'off' : 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Sem a placa de vídeo: num dos notebooks da equipe, o navegador sem tela com a GPU dá tela azul (regra da bancada)
    launchOptions: { args: ['--disable-gpu'] },
  },
  projects: [
    // Cada usuário fictício entra UMA vez; os testes reaproveitam a sessão (o Supabase limita logins por minuto)
    { name: 'preparar', testMatch: /.*\.setup\.ts/, use: { ...devices['Desktop Chrome'], channel: canal } },
    { name: 'computador', use: { ...devices['Desktop Chrome'], channel: canal }, dependencies: ['preparar'] },
    // Todo teste novo roda nos dois tamanhos. Só no computador, com a etiqueta @so-computador: o teste que não confere nada
    // próprio do celular (regra, acesso ou falha simulada) e cujas telas outro teste já abre no celular.
    { name: 'celular', grepInvert: /@so-computador/, use: { ...devices['Pixel 7'], channel: canal }, dependencies: ['preparar'] },
  ],
  webServer: urlExterna
    ? undefined
    : {
        command: 'npm run preview -- --port 4173 --strictPort',
        url: 'http://localhost:4173/comep/',
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
      },
})
