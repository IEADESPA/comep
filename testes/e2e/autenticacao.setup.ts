// Entra uma vez com cada usuário fictício e guarda a sessão (playwright/.auth, fora do repositório).
import type { Page } from '@playwright/test'
import { expect, test as preparar } from './base'
import { USUARIOS, arquivoDaSessao, entrar, garantirCargaAberta, type NomeUsuario } from './ajuda'

type PedidoDoApp = { url: string; apikey: string; autorizacao: string }

/**
 * As sobras das rodadas cortadas no meio (issue #131): no começo da rodada, a presidência fictícia arquiva (só
 * arquivado_em) o que o e2e deixou aberto há mais de 1 hora (public.arquivar_sobras_e2e, migração 20261209140000).
 * Usa o endereço e a chave pública que o próprio app manda ao banco. A limpeza ajuda, mas não decide a rodada: se ela
 * falhar, o aviso sai no log e os testes seguem.
 */
async function arquivarSobrasDoE2e(page: Page, pedidoDoApp: PedidoDoApp | null): Promise<void> {
  if (!pedidoDoApp) {
    console.warn('[sobras do e2e] o app não falou com o banco depois do login: a limpeza fica para a próxima rodada.')
    return
  }
  const inicio = Date.now()
  const resposta = await page.request
    .post(`${new URL(pedidoDoApp.url).origin}/rest/v1/rpc/arquivar_sobras_e2e`, {
      headers: { apikey: pedidoDoApp.apikey, authorization: pedidoDoApp.autorizacao, 'content-type': 'application/json' },
      data: {},
      // o Supabase corta a chamada em 8 s; esperar mais que isso só gastaria os 60 s deste teste, que segura todos os specs
      timeout: 10_000,
    })
    .catch((erro: unknown) => (erro instanceof Error ? erro : new Error(String(erro))))
  // o tempo vai no log: a chamada roda com o limite de tempo de quem tem login no Supabase (8 s)
  const tempo = `${((Date.now() - inicio) / 1000).toFixed(1).replace('.', ',')} s`
  if (resposta instanceof Error) console.warn(`[sobras do e2e] a limpeza não respondeu (${tempo}): ${resposta.message}`)
  else if (!resposta.ok()) console.warn(`[sobras do e2e] a limpeza respondeu ${resposta.status()} (${tempo}): ${await resposta.text()}`)
  else console.log(`[sobras do e2e] arquivadas em ${tempo}: ${await resposta.text()}`)
}

for (const nome of Object.keys(USUARIOS) as NomeUsuario[]) {
  preparar(`sessão de ${nome}`, async ({ page }) => {
    let pedidoDoApp: PedidoDoApp | null = null
    if (nome === 'presidencia') {
      // o primeiro pedido do app ao banco já com a sessão (o token do usuário, não a chave pública sozinha)
      page.on('request', (pedido) => {
        const cabecalhos = pedido.headers()
        if (!pedidoDoApp && pedido.url().includes('/rest/v1/') && cabecalhos.apikey && cabecalhos.authorization?.startsWith('Bearer ey')) {
          pedidoDoApp = { url: pedido.url(), apikey: cabecalhos.apikey, autorizacao: cabecalhos.authorization }
        }
      })
    }
    await entrar(page, USUARIOS[nome])
    await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible()
    await page.context().storageState({ path: arquivoDaSessao(nome) })
    if (nome === 'presidencia') await arquivarSobrasDoE2e(page, pedidoDoApp)
  })
}

// A carga inicial do banco de teste aberta antes de qualquer spec (com a sessão da presidência, guardada acima): os
// specs que cadastram ministro param se ela terminou. Em 14/12/2026 ela tinha vencido em 10/12, e seis specs caíram
// antes de o pedido.spec (o último, na ordem alfabética) estendê-la.
preparar('a carga inicial do banco de teste aberta', async ({ page }) => {
  await garantirCargaAberta(page)
})
