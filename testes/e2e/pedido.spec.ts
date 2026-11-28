// Fase 1.2 (parte 2): código de primeiro acesso, senha esquecida e pedido de associação completo.
// Tudo com dados FICTÍCIOS no banco de teste (e-mails @example.com). Os associados criados são arquivados no fim.
import { expect, test, type Page } from '@playwright/test'
import {
  abrirAbaDaFicha,
  abrirFichaDoMinistro,
  aceitarTermoSeAparecer,
  arquivarAssociadoSeAberto,
  arquivarCadastroAberto,
  cadastrarMinistro,
  comLimpeza,
  cpfAleatorio,
  guardarSessao,
  mensagemNaTela,
  saudacao,
  sufixoUnico,
  telefoneAleatorio,
  trocarPara,
} from './ajuda'

const mensagem = (page: Page, texto: string | RegExp) => page.getByRole('status').filter({ hasText: texto })

// Arquivos fictícios: uma imagem PNG de 1×1 e um PDF mínimo
const FOTO = {
  name: 'foto.png',
  mimeType: 'image/png',
  buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64',
  ),
}
const COMPROVANTE = {
  name: 'credencial.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'),
}

test('associado antigo: primeiro acesso com código e, depois, senha esquecida com outro código', async ({ page }, info) => {
  const sufixo = sufixoUnico(info.project.name)
  const nome = `Acesso E2E ${sufixo}`
  const email = `e2e.acesso.${sufixo}@example.com`
  // Telefone da rodada: com o fixo "(94) 90000-0000", os cadastros das rodadas antigas faziam o "Já existe no cadastro"
  const telefone = telefoneAleatorio()

  // Limpeza (arquivar o cadastro de teste) também quando o teste para no meio
  await comLimpeza(
    page,
    async () => {
      // 1. A presidência cadastra o associado (sem login) e gera o código
      await trocarPara(page, 'presidencia')
      await cadastrarMinistro(page, { nome, telefone, igreja: 'Igreja Fictícia A (teste)' })
      await abrirAbaDaFicha(page, 'Acesso')
      await page.getByRole('button', { name: 'Gerar código de primeiro acesso' }).click()
      const codigo = (await page.locator('.codigo').textContent())?.trim() ?? ''
      expect(codigo).toMatch(/^[2-9A-Z]{4}-[2-9A-Z]{4}-[2-9A-Z]{4}$/)
      await expect(page.getByRole('link', { name: 'Enviar pelo WhatsApp' })).toHaveAttribute(
        'href',
        new RegExp(`wa\\.me/55${telefone.replace(/\D/g, '')}`),
      )

      // 2. O associado cria o login com o código (sem e-mail nenhum)
      await trocarPara(page, null)
      await page.goto('entrar')
      await page.getByRole('link', { name: /^Primeiro acesso/ }).click()
      await page.getByLabel('Código de acesso').fill(codigo.toLowerCase())
      await page.getByLabel('E-mail').fill(email)
      // Senha só com letras é recusada (precisa de letras e números)
      await page.getByLabel('Senha nova').fill('somenteletras')
      await page.getByLabel('Repita a senha').fill('somenteletras')
      await page.getByRole('button', { name: 'Criar a minha senha' }).click()
      await expect(page.getByRole('alert')).toContainText('pelo menos 8 caracteres, com letras e números')
      await page.getByLabel('Senha nova').fill('SenhaE2e123')
      await page.getByLabel('Repita a senha').fill('SenhaE2e123')
      await page.getByRole('button', { name: 'Criar a minha senha' }).click()
      await expect(page).toHaveURL(/\/painel$/)
      // parte 13: logo depois de entrar, o termo de uso de dados
      await aceitarTermoSeAparecer(page)
      await expect(page.getByRole('heading', { name: saudacao('Acesso'), level: 1 })).toBeVisible()
      await expect(page.getByRole('list', { name: 'Seus perfis' })).toContainText('Ministro')

      // 3. Esqueceu a senha: a presidência gera o código de nova senha
      await trocarPara(page, 'presidencia')
      await abrirFichaDoMinistro(page, nome)
      await abrirAbaDaFicha(page, 'Acesso')
      await expect(page.getByText('Tem acesso', { exact: true })).toBeVisible()
      await page.getByRole('button', { name: 'Gerar código para nova senha' }).click()
      const codigoSenha = (await page.locator('.codigo').textContent())?.trim() ?? ''

      // 4. O associado troca a senha com o código e já entra
      await trocarPara(page, null)
      await page.goto('entrar')
      await page.getByRole('link', { name: 'Esqueci a senha' }).click()
      await page.getByLabel('Código para nova senha').fill(codigoSenha)
      await page.getByLabel('E-mail').fill(email)
      await page.getByLabel('Senha nova').fill('OutraSenha456')
      await page.getByLabel('Repita a senha').fill('OutraSenha456')
      await page.getByRole('button', { name: 'Trocar a senha' }).click()
      await expect(page).toHaveURL(/\/painel$/)
      await expect(page.getByRole('heading', { name: saudacao('Acesso'), level: 1 })).toBeVisible()
    },
    () => arquivarAssociadoSeAberto(page, nome),
  )
})

test('pedido de associação: envia, recebe pendência, corrige, a diretoria encaminha e a assembleia aprova', async ({
  page,
}, info) => {
  test.setTimeout(120_000)
  const sufixo = sufixoUnico(info.project.name)
  const nome = `Candidato E2E ${sufixo}`
  const email = `e2e.candidato.${sufixo}@example.com`

  // 1. O candidato cria o acesso pelo site
  await trocarPara(page, null)
  await page.goto('associar')
  await page.getByRole('link', { name: 'Fazer meu pedido' }).click()
  await page.getByLabel('Nome completo').fill(nome)
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Crie uma senha').fill('SenhaE2e123')
  await page.getByLabel('Repita a senha').fill('SenhaE2e123')
  await page.getByRole('button', { name: 'Criar acesso e continuar' }).click()
  await expect(page).toHaveURL(/\/meu-pedido$/)

  // 2. Preenche e envia o pedido, com foto e comprovante
  await page.getByLabel(/^Telefone/).fill('(94) 91111-1111')
  await page.getByLabel(/^CPF/).fill(cpfAleatorio())
  await page.getByLabel(/^Nome da mãe/).fill('Mãe Fictícia do Candidato')
  await page.getByLabel(/^Título ministerial/).selectOption({ label: 'Evangelista' })
  await page.getByLabel(/^Sua igreja/).selectOption({ label: 'Minha igreja não está na lista' })
  await page.getByLabel(/^Nome da sua igreja/).fill('Igreja Informada E2E')
  // S6-03: ele se diz pastor presidente; a igreja informada (não cadastrada) ainda não tem como ser conferida
  await page.getByLabel('Sou o pastor presidente desta igreja').check()
  await page.getByLabel(/^Sua foto/).setInputFiles(FOTO)
  await expect(page.getByAltText('Prévia da sua foto')).toBeVisible()
  await page.getByLabel(/^Comprovante do título/).setInputFiles(COMPROVANTE)
  await page.getByLabel(/princípios do Art\. 7º/).check()
  await page.getByLabel(/Concordo com o estatuto/).check()
  await page.getByLabel(/Autorizo o COMEP/).check()
  await page.getByRole('button', { name: 'Enviar pedido' }).click()
  await expect(mensagem(page, 'Pedido enviado!')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Em análise pela secretaria' })).toBeVisible()
  const candidato = await guardarSessao(page)

  // 3. A presidência confere item por item: aprova os dados, recusa a foto (com o motivo) e devolve
  await trocarPara(page, 'presidencia')
  await page.goto('inscricoes')
  await page.getByRole('list', { name: 'Pedidos' }).getByRole('link', { name: new RegExp(nome) }).click()
  const itens = page.getByRole('list', { name: 'Confira item por item' })
  await expect(itens.getByRole('listitem', { name: 'Igreja e título' })).toContainText('Igreja Informada E2E (não cadastrada)')
  await expect(page.getByRole('img', { name: `Foto de ${nome}` })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Abrir comprovante do título' })).toBeVisible()
  await expect(page.getByText('0 de 4 conferidos')).toBeVisible()
  // sem nada recusado, não há o que devolver; sem tudo aprovado, não vai para a AGO
  await expect(page.getByRole('button', { name: 'Devolver ao candidato' })).toBeDisabled()
  await expect(page.getByRole('button', { name: 'Mandar para a AGO' })).toBeDisabled()
  await itens.getByRole('listitem', { name: 'Dados pessoais' }).getByRole('button', { name: 'Aprovar' }).click()
  await expect(mensagem(page, 'Dados pessoais: aprovado.')).toBeVisible()
  const foto = itens.getByRole('listitem', { name: 'Foto 3×4' })
  await foto.getByRole('button', { name: 'Recusar' }).click()
  await foto.getByLabel('Motivo *').fill('Envie uma foto mais nítida.')
  await foto.getByRole('button', { name: 'Recusar o item' }).click()
  await expect(mensagem(page, 'Foto 3×4: recusado.')).toBeVisible()
  await expect(foto).toContainText('Recusado: Envie uma foto mais nítida.')
  await page.getByRole('button', { name: 'Devolver ao candidato' }).click()
  await expect(mensagem(page, 'Pedido devolvido ao candidato.')).toBeVisible()
  const enderecoPedido = page.url()

  // 4. O candidato vê o selo em cada item e envia de novo só a foto (o resto do formulário não aparece)
  await trocarPara(page, candidato)
  await page.goto('meu-pedido')
  await expect(page.getByText('Recusado: Envie uma foto mais nítida.')).toBeVisible()
  await expect(page.getByText('Aprovado pela secretaria')).toBeVisible()
  await expect(page.getByLabel(/^Título ministerial/)).toHaveCount(0)
  await page.getByLabel(/^Sua foto/).setInputFiles(FOTO)
  await page.getByLabel(/princípios do Art\. 7º/).check()
  await page.getByLabel(/Concordo com o estatuto/).check()
  await page.getByLabel(/Autorizo o COMEP/).check()
  await page.getByRole('button', { name: 'Corrigir e reenviar' }).click()
  await expect(mensagem(page, 'Correção enviada.')).toBeVisible()

  // 5. A presidência aprova o que faltava, escolhe a igreja cadastrada, manda para a AGO e registra a aprovação
  await trocarPara(page, 'presidencia')
  await page.goto(enderecoPedido)
  const conferir = page.getByRole('list', { name: 'Confira item por item' })
  await expect(conferir.getByRole('listitem', { name: 'Dados pessoais' })).toContainText('Aprovado')
  for (const item of ['Igreja e título', 'Foto 3×4', 'Comprovante do título']) {
    await conferir.getByRole('listitem', { name: item }).getByRole('button', { name: 'Aprovar' }).click()
    await expect(mensagem(page, `${item}: aprovado.`)).toBeVisible()
  }
  await expect(page.getByText('4 de 4 conferidos')).toBeVisible()
  // S6-03: a marca de pastor presidente é conferida ao mandar para a AGO. A igreja que já tem presidente barra, e a
  // própria análise tem a saída: tirar a marca (com a confirmação)
  const igrejaTitulo = conferir.getByRole('listitem', { name: 'Igreja e título' })
  await expect(igrejaTitulo).toContainText('· pastor presidente')
  await page.getByLabel(/^Igreja cadastrada do candidato/).selectOption({ label: 'Igreja Fictícia do Presidente (teste)' })
  await page.getByRole('button', { name: 'Mandar para a AGO' }).click()
  await expect(page.getByRole('alert')).toContainText('A igreja já tem um pastor presidente no COMEP')
  await igrejaTitulo.getByRole('button', { name: 'Tirar a marca de pastor presidente' }).click()
  await igrejaTitulo.getByRole('button', { name: 'Tirar a marca', exact: true }).click()
  await expect(mensagem(page, 'Marca de pastor presidente tirada do pedido.')).toBeVisible()
  await expect(igrejaTitulo).not.toContainText('pastor presidente')
  await expect(igrejaTitulo).toContainText('Aprovado')
  await page.getByLabel(/^Igreja cadastrada do candidato/).selectOption({ label: 'Igreja Fictícia B (teste)' })
  await page.getByRole('button', { name: 'Mandar para a AGO' }).click()
  await expect(mensagem(page, 'Ficha aceita e pedido encaminhado à Assembleia Ordinária.')).toBeVisible()
  await expect(page.getByText(/Aceite do diretor/)).toBeVisible()
  await page.getByLabel('Ata', { exact: true }).fill('Ata E2E')
  await page.getByRole('button', { name: 'Registrar aprovação' }).click()
  await expect(mensagem(page, 'Aprovado!')).toBeVisible()
  await page.getByRole('link', { name: 'Abrir a ficha do associado' }).click()
  await expect(page.getByText(/^Nº \d{4,}$/)).toBeVisible()
  await abrirAbaDaFicha(page, 'Situação')
  await expect(page.getByText('Aprovado em Assembleia Ordinária')).toBeVisible()

  // 6. O candidato agora é associado
  await trocarPara(page, candidato)
  await page.goto('meu-pedido')
  // parte 13: agora associado, ele vê o termo de uso de dados antes do sistema
  await aceitarTermoSeAparecer(page)
  await expect(page.getByText(/Aprovado na Assembleia Ordinária de/)).toBeVisible()
  await page.goto('painel')
  await expect(page.getByRole('list', { name: 'Seus perfis' })).toContainText('Ministro')

  // Limpeza: arquiva o associado de teste (o pedido aprovado fica no histórico)
  await trocarPara(page, 'presidencia')
  await abrirFichaDoMinistro(page, nome)
  await arquivarCadastroAberto(page)
})

/** Um dia antes de hoje (aaaa-mm-dd), no fuso de Parauapebas, como o banco. */
function ontemEmParauapebas(): string {
  return new Date(Date.now() - 24 * 60 * 60 * 1000).toLocaleDateString('sv-SE', { timeZone: 'America/Belem' })
}

const dataBr = (iso: string) => iso.split('-').reverse().join('/')

/**
 * Limpeza: a presidência recusa o pedido de associação que o teste criou e não chegou a aprovar. Abre pela análise
 * (quando o teste chegou a ela) ou pelo nome único na lista; sem o pedido (o teste parou antes de mandar), não faz nada.
 */
async function recusarPedidoDeTeste(page: Page, analise: string, nome: string, motivo: string): Promise<void> {
  if (analise) await page.goto(analise)
  else {
    await page.goto('inscricoes')
    const pedidos = page.getByRole('list', { name: 'Pedidos' })
    await pedidos.or(page.getByText('Nenhum pedido aqui.')).first().waitFor()
    const link = pedidos.getByRole('link', { name: new RegExp(nome) })
    if ((await link.count()) === 0) return
    await link.click()
  }
  const oCandidato = page.getByRole('region', { name: 'O candidato' })
  await expect(oCandidato.getByRole('heading', { name: nome, level: 1 })).toBeVisible()
  const recusa = page.locator('details').filter({ has: page.locator('summary', { hasText: 'Recusar o pedido' }) })
  if ((await recusa.count()) === 0) return // já encerrado
  await recusa.locator('summary').click()
  await recusa.getByLabel(/^Motivo/).fill(motivo)
  await recusa.getByRole('button', { name: 'Recusar', exact: true }).click()
  await expect(mensagem(page, 'Pedido recusado.')).toBeVisible()
}

test('carga inicial: a presidência aprova o pedido como associado num passo só; depois da data, o cadastro direto fecha', async ({
  page,
}, info) => {
  test.setTimeout(150_000)
  const sufixo = sufixoUnico(info.project.name)
  const nome = `Candidato Carga E2E ${sufixo}`
  const email = `e2e.carga.${sufixo}@example.com`
  // Já cadastrado pela secretaria com o mesmo telefone do candidato: o aviso de repetido na aprovação (revisão do portão).
  // O aviso mostra até 10, pelo nome: "Abel" vem antes dos candidatos das rodadas antigas, que têm o mesmo telefone
  const gemeo = `Abel Gêmeo Carga E2E ${sufixo}`

  // Limpeza, também quando o teste para no meio: o pedido que não foi aprovado é recusado (senão fica "em análise"
  // para as próximas rodadas), e os associados de teste são arquivados (o pedido aprovado fica no histórico)
  let analise = ''
  let aprovado = false
  let gemeoCadastrado = false
  let erroDoPasso: unknown = null
  try {
    // 1. O candidato cria o acesso e manda o pedido, com a igreja escolhida da lista
    await trocarPara(page, null)
    await page.goto('associar')
    await page.getByRole('link', { name: 'Fazer meu pedido' }).click()
    await page.getByLabel('Nome completo').fill(nome)
    await page.getByLabel('E-mail').fill(email)
    await page.getByLabel('Crie uma senha').fill('SenhaE2e123')
    await page.getByLabel('Repita a senha').fill('SenhaE2e123')
    await page.getByRole('button', { name: 'Criar acesso e continuar' }).click()
    await expect(page).toHaveURL(/\/meu-pedido$/)
    await page.getByLabel(/^Telefone/).fill('(94) 92222-2222')
    await page.getByLabel(/^CPF/).fill(cpfAleatorio())
    await page.getByLabel(/^Nome da mãe/).fill('Mãe Fictícia da Carga')
    await page.getByLabel(/^Título ministerial/).selectOption({ label: 'Evangelista' })
    await page.getByLabel(/^Sua igreja/).selectOption({ label: 'Igreja Fictícia B (teste)' })
    await page.getByLabel(/^Sua foto/).setInputFiles(FOTO)
    await expect(page.getByAltText('Prévia da sua foto')).toBeVisible()
    await page.getByLabel(/^Comprovante do título/).setInputFiles(COMPROVANTE)
    await page.getByLabel(/princípios do Art\. 7º/).check()
    await page.getByLabel(/Concordo com o estatuto/).check()
    await page.getByLabel(/Autorizo o COMEP/).check()
    await page.getByRole('button', { name: 'Enviar pedido' }).click()
    await expect(mensagem(page, 'Pedido enviado!')).toBeVisible()
    const candidato = await guardarSessao(page)

    // 2. Com a carga inicial aberta, a presidência aprova como associado: os itens, o aceite e o nº num passo só. Antes,
    // alguém com o mesmo telefone já está no cadastro: a confirmação avisa e só segue com "Aprovar mesmo assim"
    await trocarPara(page, 'presidencia')
    await cadastrarMinistro(page, { nome: gemeo, telefone: '(94) 92222-2222', igreja: 'Igreja Fictícia A (teste)' })
    gemeoCadastrado = true
    await page.goto('inscricoes')
    await page.getByRole('list', { name: 'Pedidos' }).getByRole('link', { name: new RegExp(nome) }).click()
    // a análise do pedido deste teste: a lista ao lado tem os pedidos de outras rodadas, também com "0 de 4 conferidos"
    await expect(page).toHaveURL(/\/inscricoes\/[0-9a-f-]{36}$/)
    analise = page.url()
    const oCandidato = page.getByRole('region', { name: 'O candidato' })
    await expect(oCandidato.getByRole('heading', { name: nome, level: 1 })).toBeVisible()
    await expect(oCandidato.getByText('0 de 4 conferidos')).toBeVisible()
    const carga = page.getByRole('group', { name: /^Carga inicial, até \d{2}\/\d{2}\/\d{4}$/ })
    await carga.getByRole('button', { name: 'Aprovar como associado' }).click()
    const confirmar = carga.getByRole('group', { name: 'Confirmar a aprovação como associado' })
    await expect(confirmar).toContainText('Os 4 itens ainda em análise ficam aprovados por você.')
    const repetido = confirmar.getByRole('region', { name: 'Já existe no cadastro' })
    await expect(repetido.getByRole('listitem').filter({ hasText: gemeo })).toContainText(/nº \d+ · associado ativo — mesmo telefone · Abrir a ficha$/)
    await expect(repetido).not.toContainText(nome)
    await expect(confirmar.getByRole('button', { name: 'Confirmar a aprovação' })).toHaveCount(0)
    // "Cancelar" não grava nada
    await confirmar.getByRole('button', { name: 'Cancelar' }).click()
    await expect(confirmar).toHaveCount(0)
    await expect(oCandidato.getByText('0 de 4 conferidos')).toBeVisible()
    await carga.getByRole('button', { name: 'Aprovar como associado' }).click()
    await confirmar.getByRole('button', { name: 'Aprovar mesmo assim' }).click()
    await expect(mensagem(page, /entrou como associado anterior ao sistema, nº \d{4,}\.$/)).toBeVisible()
    aprovado = true
    await expect(page.getByText(/^Aprovado como associado anterior ao sistema, na carga inicial \(Art\. 7º, a\), em /)).toBeVisible()
    await expect(page.getByText('Aprovado na carga inicial').first()).toBeVisible()
    await page.getByRole('link', { name: 'Abrir a ficha do associado' }).click()
    await expect(page.getByText(/^Nº \d{4,}$/)).toBeVisible()
    await abrirAbaDaFicha(page, 'Situação')
    await expect(page.getByText('Associado anterior ao sistema (Art. 7º, a)')).toBeVisible()

    // 3. O candidato agora é associado, sem a AGO
    await trocarPara(page, candidato)
    await page.goto('meu-pedido')
    await aceitarTermoSeAparecer(page)
    await expect(page.getByText(/^Aprovado como associado anterior ao sistema/)).toBeVisible()
    await page.goto('painel')
    await expect(page.getByRole('list', { name: 'Seus perfis' })).toContainText('Ministro')

    // 4. Depois da data, o "Cadastrar ministro" fecha. A presidência muda a data nas Configurações e, no fim, volta a de
    // antes (o banco de teste segue com a carga aberta para os outros testes)
    await trocarPara(page, 'presidencia')
    await page.goto('configuracoes#carga-inicial')
    const secao = page.getByRole('form', { name: 'Carga inicial dos associados' })
    const campo = secao.getByLabel(/^A carga inicial vai até/)
    await expect(campo).not.toHaveValue('')
    const fimDeAntes = await campo.inputValue()
    const ontem = ontemEmParauapebas()
    try {
      await campo.fill(ontem)
      await secao.getByRole('button', { name: 'Salvar a data' }).click()
      await expect(mensagemNaTela(page, `A carga inicial vai até ${dataBr(ontem)}.`)).toBeVisible()
      await expect(secao).toContainText(`Terminou em ${dataBr(ontem)}.`)
      await page.goto('ministros/novo')
      await expect(page.getByRole('heading', { name: 'A carga inicial terminou' })).toBeVisible()
      await expect(page.getByText(`O cadastro direto de associado anterior ao sistema foi até ${dataBr(ontem)}.`, { exact: false })).toBeVisible()
      await expect(page.getByLabel(/^Nome completo/)).toHaveCount(0)
    } finally {
      await page.goto('configuracoes#carga-inicial')
      await campo.fill(fimDeAntes)
      await secao.getByRole('button', { name: 'Salvar a data' }).click()
      await expect(mensagemNaTela(page, `A carga inicial vai até ${dataBr(fimDeAntes)}.`)).toBeVisible()
    }
  } catch (erro) {
    erroDoPasso = erro
  }
  try {
    await trocarPara(page, 'presidencia')
    if (!aprovado) await recusarPedidoDeTeste(page, analise, nome, `Teste automático ${sufixo}: o teste parou antes de aprovar.`)
    for (const quem of [...(aprovado ? [nome] : []), ...(gemeoCadastrado ? [gemeo] : [])]) {
      await abrirFichaDoMinistro(page, quem)
      await arquivarCadastroAberto(page)
    }
  } catch (erro) {
    // a limpeza que falha depois de um passo que falhou não esconde o erro do passo
    if (erroDoPasso === null) throw erro
    console.warn('A limpeza do teste da carga inicial também falhou:', erro)
  }
  if (erroDoPasso !== null) throw erroDoPasso
})
