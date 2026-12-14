// A tela que carrega do banco, com o comep-teste lento (plano grátis, sob a rodada inteira). A leitura pode levar até o
// tempo limite do aplicativo (20 s, src/utilitarios/tempoLimite.ts) ou voltar com o erro do banco (o 57014, "statement
// timeout", em ~10 s); a tela, então, mostra o erro com o "Tentar de novo" (MostrarCarga, src/componentes/Basicos.tsx).
// Antes, o expect esperava 15 s, menos que o próprio app, e não apertava nada: o teste caía com a tela fazendo o certo
// (14/12/2026, PR #153: notificacoes, igrejas, regularizacao, portal-ministro e outros, cada rodada num diferente).
import { expect, test, type Locator, type Page } from '@playwright/test'
import { LIMITE_DA_LEITURA } from '../../src/utilitarios/tempoLimite'

/**
 * Quanto o teste espera uma tela (o expect.timeout de todos, no playwright.config.ts): mais que o tempo limite da leitura
 * do app, que garante que a tela sai do "Carregando…" (com os dados ou com o erro). Quem passa não espera mais por isso.
 */
export const ESPERA_DA_TELA = LIMITE_DA_LEITURA + 10_000

/**
 * Espera o alvo de uma tela que carrega do banco; com o erro da carga na tela, aperta o "Tentar de novo" UMA vez (o que
 * a pessoa faz) e espera de novo. O erro que se repete continua derrubando o teste.
 */
export async function esperarACarga(page: Page, alvo: Locator): Promise<void> {
  const tentarDeNovo = page.getByRole('alert').getByRole('button', { name: 'Tentar de novo' })
  await expect(alvo.or(tentarDeNovo).first()).toBeVisible()
  if (await alvo.first().isVisible()) return
  // a segunda carga ganha o seu tempo (como no comLimpeza, em ajuda.ts)
  test.info().setTimeout(test.info().timeout + ESPERA_DA_TELA)
  await tentarDeNovo.first().click()
  await expect(alvo).toBeVisible()
}
