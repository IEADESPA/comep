// A tela que carrega do banco, com o comep-teste lento (plano grátis, sob a rodada inteira). A leitura pode levar até o
// tempo limite do aplicativo (20 s, src/utilitarios/tempoLimite.ts) ou voltar com o erro do banco (o 57014, "statement
// timeout", em ~10 s); a tela, então, mostra o erro com o "Tentar de novo" (MostrarCarga, src/componentes/Basicos.tsx).
// O expect comum espera 15 s e não aperta nada: o teste caía com a tela fazendo o certo (14/12/2026, PR #153:
// notificacoes.spec.ts, igrejas.spec.ts e regularizacao.spec.ts). Aqui o teste faz o que a pessoa faz: espera o tempo
// limite e, se vier o erro, aperta o "Tentar de novo" UMA vez. O erro que se repete continua derrubando o teste.
import { LIMITE_DA_LEITURA } from '../../src/utilitarios/tempoLimite'
import { expect, test, type Locator, type Page } from './base'

/** O tempo limite da leitura, com folga para o que a tela pede antes (a sessão, a conta, o menu do módulo). */
const ESPERA_DA_CARGA = LIMITE_DA_LEITURA + 10_000

/** Espera o alvo de uma tela que carrega do banco; com o erro da carga na tela, aperta o "Tentar de novo" uma vez. */
export async function esperarACarga(page: Page, alvo: Locator): Promise<void> {
  // as duas esperas cabem no tempo do teste (como no comLimpeza, em ajuda.ts)
  test.info().setTimeout(test.info().timeout + 2 * ESPERA_DA_CARGA)
  const tentarDeNovo = page.getByRole('alert').getByRole('button', { name: 'Tentar de novo' })
  await expect(alvo.or(tentarDeNovo).first()).toBeVisible({ timeout: ESPERA_DA_CARGA })
  if (!(await alvo.first().isVisible())) await tentarDeNovo.first().click()
  await expect(alvo).toBeVisible({ timeout: ESPERA_DA_CARGA })
}
