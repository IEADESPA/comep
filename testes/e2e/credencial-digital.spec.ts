// Fase 3.2/3.3: credencial digital, impressão no tamanho real (85,6 mm, frente e verso juntos para dobrar) e
// validação pública pelo QR Code; a nova credencial (perda) invalida a antiga. Nome bem comprido: tudo precisa caber
// (nada cortado nem empurrado). Associado FICTÍCIO criado pelo próprio teste e arquivado no fim, mesmo se um passo falhar.
import { expect, test } from './base'
import type { BrowserContext } from '@playwright/test'
import {
  abrirAbaDaFicha,
  abrirFichaDoMinistro,
  arquivarAssociadoSeAberto,
  comLimpeza,
  cpfAleatorio,
  criarAssociadoComLogin,
  mensagemNaTela,
  sufixoUnico,
  trocarPara,
} from './ajuda'
import { emBreve } from '../../src/componentes/menu'

// o módulo ainda não entrou no sistema: abre a página "Em breve" (em-breve-2). Volta sozinho quando o item do menu
// ficar `pronto: true` (src/componentes/menu.ts).
test.skip(emBreve('/minha-credencial') || emBreve('/credenciais'), 'Credenciais: "Em breve" no lançamento')

const FOTO = {
  name: 'foto.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  ),
}

/** 85,6 mm em pixels de CSS (96 por polegada) */
const LARGURA_CR80 = (85.6 / 25.4) * 96

/** Quantos textos não couberam (deve ser zero: a letra diminui e o nome é abreviado) — inclui os cortados com "…" */
function textosQueTransbordam(cartao: Element) {
  return [...cartao.querySelectorAll<HTMLElement>('[data-ajustar]')].filter((caixa) => {
    const texto = caixa.firstElementChild as HTMLElement
    const r = texto.getBoundingClientRect()
    const limite = caixa.getBoundingClientRect()
    return (
      caixa.classList.contains('cr-cortar') ||
      texto.scrollWidth > texto.clientWidth + 1 ||
      r.width > limite.width + 1 ||
      r.height > limite.height + 1
    )
  }).length
}

test('credencial digital, impressão no tamanho real e validação pelo QR Code; a nova invalida a antiga', async ({
  page,
  browser,
}, info) => {
  test.setTimeout(180_000)
  const sufixo = sufixoUnico(info.project.name)
  const nome = `Maria Aparecida Credencial Digital E2E Nome Comprido ${sufixo}`
  let visitante: BrowserContext | null = null

  await comLimpeza(
    page,
    async () => {
      const associado = await criarAssociadoComLogin(page, {
        nome,
        email: `e2e.credencialdigital.${sufixo}@example.com`,
        senha: 'SenhaE2e123',
        igreja: 'Igreja Fictícia A (teste)',
      })

      // 1. Sem a foto e o CPF, a credencial não se imprime (16/12/2026); o associado completa CPF, mãe e foto no perfil
      await trocarPara(page, associado)
      await page.goto('minha-credencial/imprimir')
      const travada = page.getByRole('note').filter({ hasText: 'A sua credencial ainda não pode ser impressa' })
      await expect(travada).toContainText(`${nome} (Sem foto, Sem CPF)`)
      await expect(page.getByRole('region', { name: 'Folha 1' })).toHaveCount(0)
      await travada.getByRole('link', { name: 'Meu perfil' }).click()
      await page.getByLabel(/^CPF/).fill(cpfAleatorio())
      await page.getByLabel(/^Nome da mãe/).fill('Mãe Fictícia')
      await page.getByRole('button', { name: 'Salvar meus dados' }).click()
      await expect(mensagemNaTela(page, 'Seus dados foram salvos.')).toBeVisible()
      await page.getByLabel('Enviar foto').setInputFiles(FOTO)
      await expect(mensagemNaTela(page, 'Foto atualizada.')).toBeVisible()

      // 2. Minha credencial: frente com os dados e verso com o QR Code
      await page.getByRole('link', { name: 'Ver a credencial (digital e impressão)' }).click()
      await expect(page).toHaveURL(/\/minha-credencial$/)
      const frente = page.getByRole('article', { name: `Credencial de ${nome} — frente` })
      // nome comprido demais para uma linha: sai abreviado como nos documentos (primeiro e último nome por extenso)
      await expect(frente.locator('[data-item="nome"]')).toHaveText(new RegExp(`^Maria .+ ${sufixo}$`))
      await expect(frente).toContainText('Associado desde')
      // com a data do fim do mandato, ou sem ela (#163): "Válida até" e a data, ou "Válida enquanto associado ativo"
      await expect(frente).toContainText(/Válida\s*(até\s*\d{2}\/\d{2}\/\d{4}|enquanto associado ativo)/)
      expect(await frente.evaluate(textosQueTransbordam)).toBe(0)
      // no celular aparece só a frente; o verso fica num botão (telas novas, Fase 5.5)
      const verVerso = page.getByRole('button', { name: 'Ver o verso' })
      if (await verVerso.isVisible()) await verVerso.click()
      expect(await page.getByRole('article', { name: `Credencial de ${nome} — verso` }).evaluate(textosQueTransbordam)).toBe(0)
      await expect(page.getByRole('img', { name: `QR Code de validação da credencial de ${nome}` })).toBeVisible()
      const verFrente = page.getByRole('button', { name: 'Ver a frente' })
      if (await verFrente.isVisible()) await verFrente.click()
      await expect(page.getByRole('img', { name: `Foto de ${nome}` }).first()).toBeVisible()
      const link = await page.getByRole('link', { name: /Abrir a página de validação/ }).getAttribute('href')
      expect(link).toMatch(/\/validar\/[0-9a-f]{32}$/)

      // 3. Impressão: cada lado tem 85,6 mm; frente e verso JUNTOS (sem espaço), para dobrar ao meio
      await page.getByRole('link', { name: 'Imprimir', exact: true }).click()
      await expect(page.getByRole('region', { name: 'Folha 1' })).toBeVisible()
      await page.emulateMedia({ media: 'print' })
      const par = page.getByRole('group', { name: `Credencial de ${nome} para dobrar` })
      const medidas = await par.evaluate((el) => {
        const [f, v] = [...el.querySelectorAll('.credencial')].map((c) => c.getBoundingClientRect())
        return { largura: f.width, alturas: Math.abs(f.height - v.height), espaco: v.left - f.right, topo: v.top - f.top }
      })
      expect(Math.abs(medidas.largura - LARGURA_CR80)).toBeLessThan(1)
      expect(Math.abs(medidas.espaco)).toBeLessThan(0.5)
      expect(medidas.alturas).toBeLessThan(0.5)
      expect(Math.abs(medidas.topo)).toBeLessThan(0.5)
      expect(await par.locator('.credencial').nth(0).evaluate(textosQueTransbordam)).toBe(0)
      expect(await par.locator('.credencial').nth(1).evaluate(textosQueTransbordam)).toBe(0)
      await page.emulateMedia({ media: 'screen' })

      // a foto que não carrega: o botão diz de quem é e não imprime; com a foto na folha, imprime
      await page.evaluate(() => {
        window.print = () => document.body.setAttribute('data-imprimiu', 'sim')
      })
      const imagem = par.getByRole('img', { name: `Foto de ${nome}` })
      await expect(imagem).toBeVisible()
      const endereco = (await imagem.getAttribute('src'))!
      await imagem.evaluate((img: HTMLImageElement) => {
        img.src = 'data:image/png;base64,AAAA'
      })
      await page.getByRole('button', { name: 'Imprimir 1 folha' }).click()
      await expect(page.getByRole('alert').filter({ hasText: 'a foto ainda não carregou' })).toContainText(nome)
      await expect(page.locator('body[data-imprimiu]')).toHaveCount(0)
      await imagem.evaluate((img: HTMLImageElement, src) => {
        img.src = src
        return img.decode()
      }, endereco)
      await page.getByRole('button', { name: 'Imprimir 1 folha' }).click()
      await expect(page.locator('body[data-imprimiu]')).toHaveCount(1)

      // 4. Validação pública, sem login: válida, com a foto publicada e sem CPF
      visitante = await browser.newContext()
      const v = await visitante.newPage()
      await v.goto(link!)
      const resultado = v.getByLabel('Resultado da validação')
      await expect(resultado).toContainText('Credencial válida')
      await expect(resultado).toContainText(nome)
      await expect(resultado).not.toContainText('CPF')
      await expect(async () => {
        await v.reload()
        await expect(v.getByRole('img', { name: `Foto de ${nome}` })).toBeVisible({ timeout: 2_000 })
      }).toPass({ timeout: 30_000 })

      // 5. Perda: a secretaria (aqui, a presidência) emite outra; o QR antigo passa a dizer "substituída"
      await trocarPara(page, 'presidencia')
      await page.goto('credenciais')
      await page.getByLabel('Buscar associado').fill(nome)
      await page.getByRole('listitem', { name: nome }).getByRole('link', { name: 'Ver a credencial' }).click()
      await page.getByLabel('Motivo *').fill('Perda (teste automático)')
      await page.getByRole('button', { name: 'Emitir nova credencial' }).click()
      await page.getByRole('button', { name: 'Confirmar — as antigas deixam de valer' }).click()
      await expect(mensagemNaTela(page, 'Nova credencial emitida.')).toBeVisible()
      await v.reload()
      await expect(v.getByLabel('Resultado da validação')).toContainText('Credencial substituída')

      // 6. A aba Credencial da ficha, que também estava "Em breve", mostra a mesma credencial
      await abrirFichaDoMinistro(page, nome)
      await abrirAbaDaFicha(page, 'Credencial')
      await expect(page.getByRole('article', { name: `Credencial de ${nome} — frente` })).toBeVisible()
    },
    async () => {
      await visitante?.close()
      await arquivarAssociadoSeAberto(page, nome)
    },
  )
})

test('o ministro não abre a lista de credenciais (só a secretaria e a presidência)', async ({ page }) => {
  await trocarPara(page, 'ministro')
  await page.goto('credenciais')
  await expect(page.getByRole('list', { name: 'Credenciais' })).toHaveCount(0)
})
