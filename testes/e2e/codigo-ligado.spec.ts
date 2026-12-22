// "Tenho um código" (#112): a secretaria liga ANTES a conta que a pessoa abriu pelo site ao cadastro que já existe, e a
// pessoa só digita o código. As telas ainda esperam o desenho: aqui as três funções são chamadas pela API, com o login de
// cada um, no banco de verdade. É o que o PGlite não prova (uma conexão só): o mesmo código usado por duas abas ao mesmo
// tempo. As regras, uma por uma, estão em testes/banco/codigo_ligado.test.ts.
import { expect, test, type Page } from '@playwright/test'
import {
  arquivarAssociadoSeAberto,
  arquivoDaSessao,
  cadastrarMinistro,
  comLimpeza,
  sufixoUnico,
  trocarPara,
} from './ajuda'

test.use({ storageState: arquivoDaSessao('presidencia') })

/** Chama uma função do banco com o login que está nesta aba. */
async function comoQuemEstaNaAba(page: Page) {
  const [pedido] = await Promise.all([page.waitForRequest(/\/rest\/v1\//), page.goto('painel')])
  const { apikey, authorization } = await pedido.allHeaders()
  const base = pedido.url().replace(/\/rest\/v1\/.*$/, '/rest/v1/rpc/')
  return async (funcao: string, dados: Record<string, unknown>) => {
    const r = await page.request.post(base + funcao, { headers: { apikey, authorization }, data: dados })
    expect(r.ok(), `${funcao}: ${r.status()}`).toBe(true)
    return r.json()
  }
}

test('a secretaria liga a conta antes; o código só vale nela, e as duas abas recebem a mesma resposta', async ({ page }, info) => {
  test.setTimeout(240_000)
  const nome = `Associado Código E2E ${sufixoUnico(info.project.name)}`

  async function abrirConta(quem: string, email: string) {
    await trocarPara(page, null)
    await page.goto('associar')
    await page.getByRole('link', { name: 'Fazer meu pedido' }).click()
    await page.getByLabel('Nome completo').fill(quem)
    await page.getByLabel('E-mail').fill(email)
    await page.getByLabel('Crie uma senha').fill('SenhaCodigo2026')
    await page.getByLabel('Repita a senha').fill('SenhaCodigo2026')
    await page.getByRole('button', { name: 'Criar acesso e continuar' }).click()
    await expect(page).toHaveURL(/\/meu-pedido$/)
    return comoQuemEstaNaAba(page)
  }

  await comLimpeza(
    page,
    async () => {
      await cadastrarMinistro(page, { nome, igreja: 'Igreja Fictícia A (teste)' })
      const cadastro = /\/ministros\/([0-9a-f-]{36})/.exec(page.url())?.[1]
      expect(cadastro, 'a ficha do ministro cadastrado').toBeTruthy()
      const marca = sufixoUnico(info.project.name)
      const outra = await abrirConta(`Outra Conta ${marca}`, `outra.${marca}@example.com`)
      const dona = await abrirConta(nome, `codigo.${marca}@example.com`)

      await trocarPara(page, 'presidencia')
      const presidencia = await comoQuemEstaNaAba(page)
      const contas = await presidencia('contas_para_ligar', { p_pessoa_id: cadastro })
      expect(contas).toHaveLength(1)
      expect(contas[0]).toMatchObject({ nome, impedimentos: [], dados: { nome: 'igual' } })
      const ligar = { p_pessoa_id: cadastro, p_conta_id: contas[0].conta_id }
      // só o nome bate: sem a confirmação, não sai código
      const antes = await presidencia('preparar_ligacao', { ...ligar, p_conferidas: [] })
      expect(antes).toMatchObject({ situacao: 'confirmar', so_o_nome: true })
      const preparo = await presidencia('preparar_ligacao', { ...ligar, p_conferidas: antes.campos, p_confirmo_so_o_nome: true })
      expect(preparo.situacao).toBe('pronta')

      // repassado, não serve
      expect(await outra('usar_codigo_ligado', { p_codigo: preparo.codigo })).toEqual({ situacao: 'invalido' })
      // as duas abas ao mesmo tempo
      const [a, b] = await Promise.all([1, 2].map(() => dona('usar_codigo_ligado', { p_codigo: preparo.codigo })))
      expect(a).toMatchObject({ situacao: 'ligada', nome, pedido: false })
      expect(b).toEqual(a)
      // e, depois de usado, também não
      expect(await outra('usar_codigo_ligado', { p_codigo: preparo.codigo })).toEqual({ situacao: 'invalido' })
    },
    () => arquivarAssociadoSeAberto(page, nome),
  )
})
