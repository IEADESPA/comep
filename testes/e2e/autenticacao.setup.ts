// Entra uma vez com cada usuário fictício e guarda a sessão (playwright/.auth, fora do repositório).
import { expect, test as preparar } from './base'
import { USUARIOS, arquivoDaSessao, entrar, garantirCargaAberta, type NomeUsuario } from './ajuda'

for (const nome of Object.keys(USUARIOS) as NomeUsuario[]) {
  preparar(`sessão de ${nome}`, async ({ page }) => {
    await entrar(page, USUARIOS[nome])
    await expect(page.getByRole('button', { name: 'Sair' })).toBeVisible()
    await page.context().storageState({ path: arquivoDaSessao(nome) })
  })
}

// A carga inicial do banco de teste aberta antes de qualquer spec (com a sessão da presidência, guardada acima): os
// specs que cadastram ministro param se ela terminou. Em 14/12/2026 ela tinha vencido em 10/12, e seis specs caíram
// antes de o pedido.spec (o último, na ordem alfabética) estendê-la.
preparar('a carga inicial do banco de teste aberta', async ({ page }) => {
  await garantirCargaAberta(page)
})
