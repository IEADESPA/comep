// Fase 1.2 (parte 2): código de primeiro acesso e senha esquecida. Rodada 38 (13.9, 13.10 e 13.11, aprovadas em
// 27/11/2026): o pedido de associação ao vivo, do "Como se associar" às boas-vindas, durante a carga inicial (a secretaria
// aprova na hora, e a igreja escrita deixa o ministro em regularização) e depois da data (o caminho do estatuto, com a
// assembleia). Tudo com dados FICTÍCIOS no banco de teste (e-mails @example.com). Os associados criados são arquivados no fim.
import { expect, test, type Locator, type Page } from './base'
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
  noCelular,
  saudacao,
  sufixoUnico,
  telefoneAleatorio,
  trocarPara,
} from './ajuda'

// Arquivo fictício: um PDF mínimo, no lugar da foto do documento do título
const COMPROVANTE = {
  name: 'credencial.pdf',
  mimeType: 'application/pdf',
  buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n'),
}

// Uma ação presa (clicar, preencher) falha em 20 s, e não no fim do tempo do teste: assim a limpeza do teste ainda roda
// (revisão do portão, I-2)
test.use({ actionTimeout: 20_000 })

// ---------- A data da carga inicial (Configurações) ----------

/** Hoje (aaaa-mm-dd), no fuso de Parauapebas, como o banco. */
function hojeEmParauapebas(): string {
  return new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Belem' })
}

/** Um dia antes de hoje (aaaa-mm-dd), no fuso de Parauapebas, como o banco. */
function ontemEmParauapebas(): string {
  return new Date(Date.now() - 24 * 60 * 60 * 1000).toLocaleDateString('sv-SE', { timeZone: 'America/Belem' })
}

function diasDepois(dia: string, dias: number): string {
  const data = new Date(`${dia}T12:00:00Z`)
  data.setUTCDate(data.getUTCDate() + dias)
  return data.toISOString().slice(0, 10)
}

const dataBr = (iso: string) => iso.split('-').reverse().join('/')

/**
 * A data que deixa a carga aberta para os outros testes: a de antes, se ainda não passou; senão, daqui a 30 dias.
 * Revisão do delta, M-4: uma rodada que caiu no meio deixava "ontem" gravado, e a seguinte lia e devolvia essa data.
 */
function fimSeguroDaCarga(fimDeAntes: string): string {
  const hoje = hojeEmParauapebas()
  return fimDeAntes >= hoje ? fimDeAntes : diasDepois(hoje, 30)
}

/** Configurações › Carga inicial dos associados (a presidência; o cartão tem endereço próprio desde configuracoes-2). */
async function secaoDaCarga(page: Page) {
  await page.goto('configuracoes/carga-inicial')
  const secao = page.getByRole('form', { name: 'Carga inicial dos associados' })
  const campo = secao.getByLabel(/^A carga inicial vai até/)
  await expect(campo).not.toHaveValue('')
  return { secao, campo }
}

async function mudarFimDaCarga(page: Page, dia: string): Promise<void> {
  const { secao, campo } = await secaoDaCarga(page)
  await campo.fill(dia)
  await secao.getByRole('button', { name: 'Salvar a data' }).click()
  await expect(mensagemNaTela(page, `A carga inicial vai até ${dataBr(dia)}.`)).toBeVisible()
}

/** O teste da reunião precisa da carga aberta: se a data do banco de teste já passou, a presidência estende. */
async function garantirCargaAberta(page: Page): Promise<void> {
  await trocarPara(page, 'presidencia')
  const { campo } = await secaoDaCarga(page)
  const fim = await campo.inputValue()
  if (fim < hojeEmParauapebas()) await mudarFimDaCarga(page, fimSeguroDaCarga(fim))
}

// ---------- O caminho do candidato (13.9) ----------

/** O "Como se associar" do site, sem login. */
async function abrirComoSeAssociar(page: Page): Promise<void> {
  await trocarPara(page, null)
  await page.goto('associar')
  await expect(page.getByRole('heading', { name: 'Faça parte do COMEP', level: 1 })).toBeVisible()
}

/** Passo 1 de 3: "Fazer o meu pedido" e "Crie o seu acesso"; termina no Meu pedido, no passo 2. */
async function criarOAcesso(page: Page, nome: string, email: string): Promise<void> {
  await page.getByRole('link', { name: 'Fazer o meu pedido' }).click()
  await expect(page).toHaveURL(/\/associar\/pedido$/)
  await expect(page.getByRole('heading', { name: 'Crie o seu acesso', level: 1 })).toBeVisible()
  await page.getByLabel('Nome completo').fill(nome)
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel(/^Crie uma senha/).fill('SenhaE2e123')
  await page.getByRole('button', { name: 'Continuar' }).click()
  await expect(page).toHaveURL(/\/meu-pedido$/)
}

type VoceEAIgreja = { celular: string; igreja: string; bairro?: string; presido?: boolean; achada?: boolean }

/** Passo 2 de 3: você (CPF, celular, título e o ano do "Desde") e a sua igreja. */
async function preencherOPasso2(page: Page, dados: VoceEAIgreja): Promise<void> {
  const passo = page.getByRole('form', { name: 'Passo 2 de 3: você e a sua igreja' })
  await expect(passo.getByRole('heading', { name: 'Você e a sua igreja', level: 1 })).toBeVisible()
  await passo.getByLabel('CPF').fill(cpfAleatorio())
  await passo.getByLabel('Celular (WhatsApp)').fill(dados.celular)
  await passo.getByLabel('Título ministerial').selectOption({ label: 'Evangelista' })
  await passo.getByLabel('Desde').fill('2016')
  await passo.getByLabel('Procure a sua igreja').fill(dados.igreja)
  if (dados.achada) {
    await passo.getByRole('button', { name: `Escolher ${dados.igreja}` }).click()
  } else {
    // a igreja que não está no sistema segue com o nome escrito (tela 9.26)
    await expect(passo.getByText(`Nenhuma igreja encontrada com "${dados.igreja}"`)).toBeVisible()
    await expect(passo.getByLabel('Nome da igreja')).toHaveValue(dados.igreja)
  }
  // o bairro só aparece no computador, e só para a igreja escrita (13.9, passo 2)
  if (dados.bairro) await passo.getByLabel('Bairro').fill(dados.bairro)
  if (dados.presido) await passo.getByLabel('Eu presido esta igreja').check()
  await passo.getByRole('button', { name: 'Continuar' }).click()
}

/** Passo 3 de 3: só o documento do título (a foto do rosto pode vir depois) e as três declarações. */
async function enviarOPasso3(page: Page): Promise<void> {
  const passo = page.getByRole('form', { name: 'Passo 3 de 3: a foto e o seu título' })
  await expect(passo.getByRole('heading', { name: 'A foto e o seu título', level: 1 })).toBeVisible()
  await expect(passo.getByText(/^Sem o documento do título, o pedido vai com pendência/)).toBeVisible()
  await passo.getByLabel('Fotografar o título').setInputFiles(COMPROVANTE)
  await expect(passo.getByText('Pronto para enviar')).toBeVisible()
  await expect(passo.getByText(/^Sem o documento do título/)).toHaveCount(0)
  // sem as declarações, não vai
  await passo.getByRole('button', { name: 'Enviar o pedido' }).click()
  await expect(passo.getByLabel(/^Professo os princípios de fé do COMEP/)).toBeFocused()
  await passo.getByLabel(/^Professo os princípios de fé do COMEP/).check()
  await passo.getByLabel('Li e aceito o estatuto do COMEP').check()
  await passo.getByLabel(/^Aceito o termo de uso dos meus dados/).check()
  await passo.getByRole('button', { name: 'Enviar o pedido' }).click()
  await expect(page.getByRole('heading', { name: 'Pedido enviado!', level: 1 })).toBeVisible()
}

/** A presidência abre o pedido pela fila ao vivo (13.11). */
async function abrirOPedidoNaFila(page: Page, nome: string): Promise<void> {
  await page.goto('inscricoes')
  await page.getByRole('list', { name: 'Pedidos' }).getByRole('link', { name: new RegExp(nome) }).click()
  await expect(page.getByRole('region', { name: 'Quem pediu' }).getByText(nome, { exact: true })).toBeVisible()
}

/** Confere a ordem na tela: `deCima` aparece acima de `deBaixo` (os dois visíveis). */
async function esperarAcima(deCima: Locator, deBaixo: Locator): Promise<void> {
  await expect(deCima).toBeVisible()
  await expect(deBaixo).toBeVisible()
  const [deA, deB] = await Promise.all([deCima.boundingBox(), deBaixo.boundingBox()])
  expect(deA !== null && deB !== null && deA.y < deB.y, 'a ordem na tela').toBe(true)
}

/** No computador, o botão tem o tamanho do texto, como o desenho (no celular, a largura toda). */
async function esperarBotaoCompacto(botao: Locator): Promise<void> {
  await expect(botao).toBeVisible()
  const caixa = await botao.boundingBox()
  expect(caixa?.width, 'a largura do botão no computador').toBeLessThan(320)
}

/**
 * Limpeza: a presidência recusa o pedido de associação que o teste criou e não chegou a aprovar. Abre pela análise
 * (quando o teste chegou a ela) ou pelo nome único na lista; sem o pedido (o teste parou antes de mandar), não faz nada.
 * O mesmo da main, para a tela ao vivo (13.11): o "Recusar o pedido" está duas vezes (uma no computador, outra no
 * celular), e vale o que está à vista.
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
  await expect(page.getByText(nome, { exact: true }).first()).toBeVisible()
  const recusa = page
    .locator('details')
    .filter({ has: page.locator('summary', { hasText: 'Recusar o pedido' }) })
    .filter({ visible: true })
  if ((await recusa.count()) === 0) return // já encerrado
  await recusa.locator('summary').click()
  await recusa.getByLabel(/^Motivo/).fill(motivo)
  await recusa.getByRole('button', { name: 'Recusar', exact: true }).click()
  await expect(mensagemNaTela(page, 'Pedido recusado.')).toBeVisible()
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

test('na reunião (carga inicial): o pedido em 3 passos, um item volta, ele fotografa de novo e entra em regularização, com o recado', async ({
  page,
}, info) => {
  test.setTimeout(180_000)
  const sufixo = sufixoUnico(info.project.name)
  const nome = `Candidato Carga E2E ${sufixo}`
  const email = `e2e.carga.${sufixo}@example.com`
  // sem o "E2E": para a secretaria, o texto de três palavras ou mais acha a igreja com duas delas (M1 do portão), e as
  // igrejas de outros testes ("Igreja E2E <hora>-computador") dividiriam o "E2E" e o nome do projeto
  const igrejaEscrita = `Igreja Escrita ${sufixo}`
  const motivo = 'A foto do documento ficou tremida.'
  const recado = 'Bem-vindo, irmão! Traga a credencial na próxima reunião (teste).'
  // Já cadastrado pela secretaria com o mesmo telefone do candidato: o aviso de repetido na aprovação (revisão do portão).
  // O aviso mostra até 10, quem tem número primeiro e pelo nome: "Abel" vem antes dos candidatos das rodadas antigas
  const gemeo = `Abel Gêmeo Carga E2E ${sufixo}`
  const computador = !noCelular(page)
  let analise = ''
  let gemeoCadastrado = false
  let aprovado = false
  let erroDoPasso: unknown = null

  try {
    await garantirCargaAberta(page)

    // 1. O "Como se associar" (13.9): o caminho curto da reunião, com a faixa da fundação
    await abrirComoSeAssociar(page)
    await expect(page.getByText(/quem se cadastra entra como associado anterior ao sistema/)).toBeVisible()
    await expect(page.getByRole('list', { name: 'Como funciona o pedido' })).not.toContainText('Assembleia Ordinária aprova')
    await criarOAcesso(page, nome, email)

    // 2. Os passos 2 e 3: a igreja escrita (ainda não está no sistema), com o bairro no computador, e sem a foto
    await preencherOPasso2(page, { celular: '(94) 92222-2222', igreja: igrejaEscrita, bairro: computador ? 'Bairro Fictício' : undefined })
    await enviarOPasso3(page)
    await expect(page.getByText(/^Pode guardar o celular\. A resposta aparece aqui e no sino\s*, ainda hoje\.$/)).toBeVisible()
    await expect(page.getByRole('list', { name: 'Os passos do pedido' })).toContainText('aqui na reunião, em poucos minutos')
    // O Início de quem pediu (13.10): o pedido vem antes do "Receber os avisos no celular?" (o cartão da parte 11)
    await page.goto('painel')
    const avisosNoCelular = page.getByRole('heading', { name: 'Receber os avisos no celular?' })
    await esperarAcima(page.getByRole('heading', { name: 'O seu pedido de associação' }), avisosNoCelular)
    const candidato = await guardarSessao(page)

    // 3. A secretaria abre o pedido pela fila (13.11): o título com o ano, a igreja escrita e a foto que vem depois
    await trocarPara(page, 'presidencia')
    await cadastrarMinistro(page, { nome: gemeo, telefone: '(94) 92222-2222', igreja: 'Igreja Fictícia A (teste)' })
    gemeoCadastrado = true
    await abrirOPedidoNaFila(page, nome)
    analise = page.url()
    await expect(page.getByRole('region', { name: 'Quem pediu' })).toContainText('Evangelista desde 2016')
    const itens = page.getByRole('list', { name: 'O que ele mandou' })
    const igreja = itens.getByRole('listitem', { name: 'A igreja' })
    await expect(igreja).toContainText(`${igrejaEscrita}${computador ? ' · bairro Bairro Fictício' : ''}`)
    await expect(igreja).toContainText('escrita por ele: ainda não está no sistema')
    await expect(itens.getByRole('listitem', { name: 'Foto do rosto' })).toContainText('não mandou: ele manda depois, pelo Meu perfil')

    // 4. O documento do título volta, com o motivo (no celular, "Voltar este item" fica embaixo e pergunta qual)
    const documento = itens.getByRole('listitem', { name: 'O documento do título' })
    if (computador) {
      await documento.getByRole('button', { name: 'Voltar este item' }).click()
      const voltar = documento.getByRole('form', { name: 'Voltar: O documento do título' })
      await voltar.getByLabel(/^O motivo \(ele vê\)/).fill(motivo)
      await voltar.getByRole('button', { name: 'Voltar o item' }).click()
    } else {
      await page.getByRole('button', { name: 'Voltar este item' }).click()
      const voltar = page.getByRole('form', { name: 'Voltar um item' })
      await voltar.getByLabel(/^Qual item volta/).selectOption({ label: 'O documento do título' })
      await voltar.getByLabel(/^O motivo \(ele vê\)/).fill(motivo)
      await voltar.getByRole('button', { name: 'Voltar o item' }).click()
    }
    await expect(mensagemNaTela(page, 'O documento do título: voltou para ele corrigir.')).toBeVisible()
    await expect(documento).toContainText(`Voltou: ${motivo}`)

    // 5. O candidato vê só o que voltou (13.10) e fotografa de novo, sem preencher nada outra vez
    await trocarPara(page, candidato)
    await page.goto('meu-pedido')
    await expect(page.getByText(`o documento do título. ${motivo} Mande de novo: só este item.`)).toBeVisible()
    const conferido = page.getByRole('region', { name: 'O que a secretaria conferiu' })
    const linhaDoDocumento = conferido.getByRole('listitem').filter({ hasText: 'O documento do título' })
    await expect(linhaDoDocumento).toContainText(motivo)
    await expect(linhaDoDocumento.getByText('Voltou', { exact: true })).toBeVisible()
    const linhaDaFoto = conferido.getByRole('listitem').filter({ hasText: 'Foto do rosto' })
    await expect(linhaDaFoto).toContainText('ainda não mandou: pode mandar depois')
    await expect(linhaDaFoto.getByText('Depois', { exact: true })).toBeVisible()
    await expect(conferido.getByRole('listitem').filter({ hasText: 'Igreja e título' })).toContainText(`Evangelista desde 2016 · ${igrejaEscrita} (escrita por você)`)
    await expect(page.getByLabel('Título ministerial')).toHaveCount(0)
    if (computador) await esperarBotaoCompacto(page.locator('label.botao', { hasText: 'Fotografar de novo' }))
    await page.getByLabel('Fotografar de novo').setInputFiles(COMPROVANTE)
    await expect(mensagemNaTela(page, 'Enviado de novo. A secretaria confere só o que voltou.')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Os passos' })).toBeVisible()

    // 6. A secretaria aprova como associado, com a igreja escrita: ele fica em regularização (decisão de 28/11/2026). Antes,
    // o aviso de quem já está no cadastro com o mesmo telefone, e só segue com "Aprovar mesmo assim"
    await trocarPara(page, 'presidencia')
    await page.goto(analise)
    const aprovar = page.getByRole('region', { name: 'Aprovar como associado' })
    await aprovar.getByLabel('Recado para ele').fill(recado)
    if (computador) await aprovar.getByLabel('Anotação interna').fill('Conferido na reunião (teste).')
    await aprovar.getByRole('button', { name: 'Aprovar como associado' }).click()
    const confirmar = aprovar.getByRole('group', { name: 'Confirmar a aprovação como associado' })
    await expect(confirmar).toContainText('A igreja fica "a ligar": ele fica em regularização')
    const prazo = (await confirmar.textContent())?.match(/ele fica em regularização até (\d{2}\/\d{2}\/\d{4})/)?.[1] ?? ''
    expect(prazo, 'o prazo na confirmação').not.toBe('')
    const repetido = confirmar.getByRole('region', { name: 'Já existe no cadastro' })
    await expect(repetido.getByRole('listitem').filter({ hasText: gemeo })).toContainText(/nº \d+ · associado ativo — mesmo telefone · Abrir a ficha$/)
    await expect(repetido).not.toContainText(nome)
    await expect(confirmar.getByRole('button', { name: 'Confirmar a aprovação' })).toHaveCount(0)
    // "Cancelar" não grava nada
    await confirmar.getByRole('button', { name: 'Cancelar' }).click()
    await expect(confirmar).toHaveCount(0)
    await aprovar.getByRole('button', { name: 'Aprovar como associado' }).click()
    await confirmar.getByRole('button', { name: 'Aprovar mesmo assim' }).click()
    aprovado = true
    // a faixa "Aprovado: associado nº" já diz o mesmo: a mensagem fica só para o leitor de tela (13.11)
    const aprovouNaTela = mensagemNaTela(page, /entrou como associado anterior ao sistema, nº \d{4,}\.$/)
    await expect(aprovouNaTela).toBeAttached()
    await expect(aprovouNaTela).toHaveClass(/somente-leitor/)
    await expect(page.getByRole('heading', { name: /^Aprovado: associado nº \d{4,}$/ })).toBeVisible()
    await expect(page.getByRole('region', { name: 'Recado ao ministro' })).toContainText(`"${recado}"`)
    if (computador) await expect(page.getByRole('region', { name: 'Na ficha dele' })).toContainText(`Igreja: a ligar (escreveu "${igrejaEscrita}")`)
    // Em regularização (I-1 do portão): o selo na ficha, com o prazo e a igreja escrita, e na lista de Ministros
    await abrirFichaDoMinistro(page, nome)
    await expect(page.getByText('Em regularização', { exact: true })).toBeVisible()
    await expect(page.getByText(`Em regularização até ${prazo}: escreveu "${igrejaEscrita}", que ainda não está no sistema.`)).toBeVisible()
    await abrirAbaDaFicha(page, 'Situação')
    await expect(page.getByText('Associado anterior ao sistema (Art. 7º, a)')).toBeVisible()
    await page.goto('ministros')
    await page.getByLabel('Buscar ministro', { exact: true }).fill(igrejaEscrita)
    const linha = page.getByRole('list', { name: 'Ministros' }).getByRole('link', { name: new RegExp(nome) })
    await expect(linha).toContainText('Em regularização')
    await expect(linha).toContainText(`${igrejaEscrita} (a ligar)`)

    // 7. O candidato agora é associado: as boas-vindas com o número e o recado, no Meu pedido e no Início
    await trocarPara(page, candidato)
    await page.goto('meu-pedido')
    await aceitarTermoSeAparecer(page)
    await page.goto('meu-pedido')
    await expect(page.getByRole('heading', { name: 'Bem-vindo ao COMEP!', level: 1 })).toBeVisible()
    await expect(page.getByText(/^Você é o associado nº \d{4,}, associado anterior ao sistema \(Estatuto, Art\. 7º, a\), desde \d{2}\/\d{2}\/\d{4}\.$/)).toBeVisible()
    await expect(page.getByRole('region', { name: 'Recado da secretaria' })).toContainText(`"${recado}"`)
    // No Início, nos 7 dias, as boas-vindas tomam o lugar da saudação (13.10) e vêm antes do "Receber os avisos"
    await page.goto('painel')
    await esperarAcima(page.getByRole('heading', { name: 'Bem-vindo ao COMEP!', level: 1 }), avisosNoCelular)
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
    await expect(page.getByRole('heading', { name: 'O que muda agora' })).toBeVisible()
    await expect(page.getByRole('heading', { name: 'O seu pedido de associação' })).toHaveCount(0)
    // No Meu perfil, o selo e a faixa com o prazo e a igreja que ele escreveu (I-1 do portão)
    await page.goto('meu-perfil')
    await expect(page.getByRole('region', { name: 'Seus dados principais' }).getByText('Em regularização', { exact: true })).toBeVisible()
    await expect(page.getByText(`Você está em regularização até ${prazo}: a igreja que você escreveu ("${igrejaEscrita}") ainda não está no sistema.`, { exact: false })).toBeVisible()

    // 8. A secretaria liga o ministro a uma igreja (tela 9.26): a busca já vem com o que ele escreveu (e não acha); ela
    // procura de novo, escolhe a igreja (com o CNPJ e a situação) e liga. A ficha deixa de dizer "em regularização"
    await trocarPara(page, 'presidencia')
    await abrirFichaDoMinistro(page, nome)
    await page.getByRole('link', { name: 'Ligar a uma igreja' }).click()
    await expect(page.getByText(`No pedido ele escreveu "${igrejaEscrita}"`)).toBeVisible()
    const procure = page.getByLabel('Procure a igreja', { exact: true })
    await expect(procure).toHaveValue(igrejaEscrita)
    await expect(page.getByText(`Nenhuma igreja encontrada com "${igrejaEscrita}"`)).toBeVisible()
    await expect(page.getByRole('button', { name: 'Ligar à igreja' })).toBeDisabled()
    await procure.fill('Igreja Fictícia B')
    const achadas = page.getByRole('radiogroup', { name: 'As igrejas achadas' })
    await achadas.getByRole('radio', { name: /^Igreja Fictícia B \(teste\)/ }).click()
    await expect(achadas.getByRole('radio', { name: /^Igreja Fictícia B \(teste\)/ })).toHaveAttribute('aria-checked', 'true')
    await page.getByRole('button', { name: /^Ligar à / }).click()
    await expect(mensagemNaTela(page, `${nome} foi ligado à Igreja Fictícia B (teste).`)).toBeVisible()
    await expect(page.getByRole('heading', { name: nome, level: 1 })).toBeVisible()
    await expect(page.getByText('Em regularização', { exact: true })).toHaveCount(0)
  } catch (erro) {
    erroDoPasso = erro
  }

  // Limpeza, sempre (revisão do portão, I-2): o pedido que não chegou a ser aprovado é recusado, e os associados de
  // teste são arquivados (o pedido aprovado fica no histórico). Com mais 60 s, para não morrer junto com o teste
  test.info().setTimeout(test.info().timeout + 60_000)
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
    console.warn('A limpeza do teste da reunião também falhou:', erro)
  }
  if (erroDoPasso !== null) throw erroDoPasso
})

test('depois da data: o "Cadastrar ministro" fecha e o pedido segue o estatuto (4 passos, a assembleia aprova)', async ({ page }, info) => {
  test.setTimeout(180_000)
  const sufixo = sufixoUnico(info.project.name)
  const nome = `Candidato AGO E2E ${sufixo}`
  const email = `e2e.ago.${sufixo}@example.com`
  const igrejaEscrita = `Igreja Presidida E2E ${sufixo}`
  const presidida = 'Igreja Fictícia do Presidente (teste)'

  // A presidência muda a data nas Configurações e, no fim, devolve uma data que deixa a carga aberta (M-4)
  await trocarPara(page, 'presidencia')
  const { campo } = await secaoDaCarga(page)
  const fimDeVolta = fimSeguroDaCarga(await campo.inputValue())
  const ontem = ontemEmParauapebas()
  try {
    await mudarFimDaCarga(page, ontem)
    await expect(page.getByRole('form', { name: 'Carga inicial dos associados' })).toContainText(`Terminou em ${dataBr(ontem)}.`)
    await page.goto('ministros/novo')
    await expect(page.getByRole('heading', { name: 'A carga inicial terminou' })).toBeVisible()
    await expect(page.getByText(`O cadastro direto de associado anterior ao sistema foi até ${dataBr(ontem)}.`, { exact: false })).toBeVisible()
    await expect(page.getByLabel(/^Nome completo/)).toHaveCount(0)

    // 1. O candidato: o "Como se associar" já mostra a assembleia; ele escreve a igreja (ainda não está no sistema) e
    // diz que a preside
    await abrirComoSeAssociar(page)
    await expect(page.getByText(/quem se cadastra entra como associado anterior ao sistema/)).toHaveCount(0)
    await expect(page.getByRole('list', { name: 'Como funciona o pedido' })).toContainText('A Assembleia Ordinária aprova')
    await criarOAcesso(page, nome, email)
    await preencherOPasso2(page, { celular: '(94) 93333-3333', igreja: igrejaEscrita, presido: true })
    await enviarOPasso3(page)
    await expect(page.getByText(/^Pode guardar o celular\. A resposta aparece aqui e no sino\s*\.$/)).toBeVisible()
    const candidato = await guardarSessao(page)

    // 2. No Meu pedido, o caminho do estatuto em 4 passos (M-3)
    await page.goto('meu-pedido')
    await expect(page.getByText(`O cadastro de fundação terminou em ${dataBr(ontem)}.`, { exact: false })).toBeVisible()
    const passos = page.getByRole('list', { name: 'Os passos do pedido' })
    await expect(passos.getByRole('listitem')).toHaveCount(4)
    await expect(passos).toContainText('A Assembleia Ordinária aprova')
    await expect(passos).toContainText('o número sai na aprovação')

    // 3. Depois da data, a assembleia só recebe o pedido com uma igreja do sistema: a secretaria liga a igreja escrita a
    // uma que já está lá. S6-03: essa igreja já tem pastor presidente, e a conferência tem a saída (tirar a marca, com a
    // confirmação)
    await trocarPara(page, 'presidencia')
    await abrirOPedidoNaFila(page, nome)
    const mandar = page.getByRole('region', { name: 'Mandar para a assembleia' })
    await expect(mandar).toContainText(`A carga inicial terminou em ${dataBr(ontem)}`)
    await expect(mandar).toContainText('Para a assembleia, o pedido precisa de uma igreja que já está no sistema')
    await expect(mandar.getByRole('button', { name: 'Mandar para a assembleia' })).toBeDisabled()
    const igreja = page.getByRole('list', { name: 'O que ele mandou' }).getByRole('listitem', { name: 'A igreja' })
    await igreja.getByRole('button', { name: 'Ligar a uma igreja' }).click()
    const daIgreja = page.getByRole('region', { name: 'A igreja deste pedido' })
    await expect(daIgreja).toContainText(igrejaEscrita)
    await daIgreja.getByRole('radio', { name: /^Ligar a uma igreja que já está no sistema/ }).check()
    await daIgreja.getByLabel('Buscar a igreja').fill('Presidente (teste)')
    await daIgreja.getByRole('list', { name: 'Igrejas no sistema' }).getByRole('radio', { name: presidida }).check()
    const continuar = page.getByRole('button', { name: 'Continuar a conferência' })
    if (!noCelular(page)) await esperarBotaoCompacto(continuar)
    await continuar.click()
    await expect(igreja).toContainText(`${presidida} · diz que é o presidente da igreja · ligada por você (ele escreveu "${igrejaEscrita}")`)
    await mandar.getByRole('button', { name: 'Mandar para a assembleia' }).click()
    await expect(page.getByRole('alert')).toContainText('A igreja já tem um presidente no COMEP')
    await igreja.getByRole('button', { name: 'Tirar a marca de presidente da igreja' }).click()
    await igreja.getByRole('group', { name: 'Tirar a marca de presidente da igreja' }).getByRole('button', { name: 'Tirar a marca', exact: true }).click()
    await expect(mensagemNaTela(page, 'Marca de presidente da igreja tirada do pedido.')).toBeVisible()
    await expect(igreja).not.toContainText('diz que é o presidente da igreja')
    await mandar.getByRole('button', { name: 'Mandar para a assembleia' }).click()
    await expect(mensagemNaTela(page, 'Ficha aceita e pedido encaminhado à Assembleia Ordinária.')).toBeVisible()

    // 4. Depois da assembleia, a secretaria registra a aprovação: nasce o associado, com o número
    const registrar = page.getByRole('region', { name: 'Registrar a aprovação' })
    await registrar.getByLabel(/^A ata/).fill('Ata E2E')
    await registrar.getByRole('button', { name: 'Registrar a aprovação' }).click()
    await expect(mensagemNaTela(page, 'Aprovado! O candidato agora é associado (perfil Ministro e nº de registro).')).toBeAttached()
    await expect(page.getByRole('heading', { name: /^Aprovado: associado nº \d{4,}$/ })).toBeVisible()
    await abrirFichaDoMinistro(page, nome)
    await abrirAbaDaFicha(page, 'Situação')
    await expect(page.getByText('Aprovado em Assembleia Ordinária')).toBeVisible()

    // 5. O candidato agora é associado, aprovado na assembleia
    await trocarPara(page, candidato)
    await page.goto('meu-pedido')
    await aceitarTermoSeAparecer(page)
    await page.goto('meu-pedido')
    await expect(page.getByRole('heading', { name: 'Bem-vindo ao COMEP!', level: 1 })).toBeVisible()
    await expect(page.getByText(/^Você é o associado nº \d{4,}, aprovado na Assembleia Ordinária de \d{2}\/\d{2}\/\d{4}\.$/)).toBeVisible()
  } finally {
    await trocarPara(page, 'presidencia')
    await mudarFimDaCarga(page, fimDeVolta)
  }

  // Limpeza: arquiva o associado de teste (o pedido aprovado fica no histórico)
  await abrirFichaDoMinistro(page, nome)
  await arquivarCadastroAberto(page)
})
