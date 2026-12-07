// A base comum dos testes de ponta a ponta: o `test` do Playwright com o diagnóstico em TODA falha.
// No GitHub não há rastro nem relatório, só as fotos das falhas (o repositório é público; ver o playwright.config.ts e o
// workflow). Por isso, desde o começo
// de cada teste, a aba anota os pedidos ao Supabase que falham, voltam com erro ou demoram (vigiarPedidos) e, se o
// teste falhar, o registro mostra o que a tela tinha e quais pedidos ainda esperavam resposta (descreverTela).
// Antes, isso só saía nos passos com o esperarNaTela (29/11/2026: as quedas do #66 não passaram por nenhum).
import { test as base } from '@playwright/test'
import { descreverTela, vigiarPedidos } from './ajuda'

export { expect, type Locator, type Page, type Route } from '@playwright/test'

export const test = base.extend({
  // o 2º parâmetro é o "use" do Playwright; com outro nome, a regra dos hooks do React (oxlint) não o confunde
  page: async ({ page }, usar, info) => {
    vigiarPedidos(page)
    await usar(page)
    if (info.status === info.expectedStatus) return
    try {
      // no log, inteiro (o anexo de texto sai cortado no resumo do "list")
      const tentativa = info.retry > 0 ? `, repetição ${info.retry}` : ''
      console.log(`A tela quando o teste falhou (${info.project.name}${tentativa}): ${info.title}\n${await descreverTela(page)}`)
    } catch {
      // o diagnóstico nunca derruba o teste (por exemplo, a aba já fechada)
    }
  },
})
