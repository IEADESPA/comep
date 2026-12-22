// Meu perfil (issue #181, 17/12/2026): o resultado aparece junto do botão tocado; a falha de uma busca avisa só na parte que
// depende dela, com o "Tentar de novo"; e o interruptor da Privacidade mostra o que está gravado, também com dois toques
// rápidos, e diz quando a escolha não mudou. O teste monta a tela e o cliente de verdade, com um servidor de mentira e um
// React de mentira (apoio/reactDeMentira.ts). Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { Perfil } from '../../src/dados/perfis.ts'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { NAO_FOI_POSSIVEL } from '../../src/utilitarios/mensagemDeErro.ts'
import type { endereco } from './apoio/abaDeMentira.ts'
import { montar } from './apoio/montar.ts'
import { gravarPreferencias, type PreferenciasNoBanco } from './apoio/preferenciasDeMentira.ts'
import type { montarTela, No } from './apoio/reactDeMentira.ts'

type Modulo = {
  MeuPerfil: ComponentType
  ComoFuncionaADigital: ComponentType
  ContextoSessao: { valor: ValorSessao }
  endereco: typeof endereco
  montarTela: typeof montarTela
}

const REST = '/rest/v1'
const PESSOAS = `${REST}/pessoas`
const FICHA = `${REST}/vw_associados`
const TROCAS = `${REST}/pedidos_troca_igreja`
const VALORES = `${REST}/vw_valores_vigentes`
const TITULOS = `${REST}/titulos_ministeriais`
const SITUACAO = `${REST}/rpc/situacao_contribuicao_de`
const A_LIGAR = `${REST}/vw_ministros_a_ligar`
const VALIDADE = `${REST}/config_credencial`
const IGREJAS = `${REST}/rpc/igrejas_para_escolher`
const FALTAS = `${REST}/rpc/minhas_faltas`
const IDENTIDADE = `${REST}/rpc/identidade_pessoa`
const GRAVAR_IDENTIDADE = `${REST}/rpc/gravar_identidade`
const PRIVACIDADE = `${REST}/rpc/minha_privacidade`
const ESCOLHER = `${REST}/rpc/salvar_privacidade`
const AVISOS = `${REST}/rpc/minhas_preferencias_avisos`
const PREFERIR = `${REST}/rpc/salvar_preferencias_avisos`
const TIRAR = `${REST}/rpc/cancelar_inscricao_push`
const SAIR = '/auth/v1/logout'
const ENTRAR = '/auth/v1/token'
const CONTA = '/auth/v1/user'
/** O login de mentira que a conferência da senha atual devolve (#207). */
const USUARIO = { id: 'u-ficticia', email: 'ministro@exemplo.invalido', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '2026-12-01T12:00:00Z' }
function sessaoDeMentira() {
  const base64 = (valor: unknown) => Buffer.from(JSON.stringify(valor)).toString('base64url')
  const agora = Math.floor(Date.now() / 1000)
  return {
    access_token: `${base64({ alg: 'HS256', typ: 'JWT' })}.${base64({ sub: USUARIO.id, exp: agora + 3600, amr: [{ method: 'password', timestamp: agora }] })}.assinatura`,
    refresh_token: 'renova-ficticio',
    token_type: 'bearer',
    expires_in: 3600,
    expires_at: agora + 3600,
    user: USUARIO,
  }
}

const WHATSAPP = 'Receber avisos pelo WhatsApp'
const ANIVERSARIO = 'Aparecer na lista de aniversariantes'
const NAO_MUDOU = 'A sua escolha não mudou.'
const SALVOU = 'Seus dados foram salvos.'
const VELHO = '(94) 90000-0000'
const NOVO = '(94) 91111-1111'

const andar = async () => {
  for (let i = 0; i < 30; i++) await new Promise<void>((pronto) => setImmediate(pronto))
}

describe('Meu perfil (#181)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela> | undefined
  const globais = globalThis as unknown as Record<string, unknown>
  const deVerdade = { fetch: globalThis.fetch, window: globais.window, navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator') }
  /** O que o banco responde em cada caminho (o resto: nenhuma linha). */
  let banco: Record<string, unknown>
  let escolhas: { receber_whatsapp: boolean; aparecer_aniversariantes: boolean }
  /** Os caminhos que falham, com o método na frente ou não ("GET /rest/v1/pessoas"); 'sem resposta': o tempo acabou. */
  let falhas: Map<string, 'erro' | 'sem resposta' | 'gravou sem responder'>
  /** O caminho que o teste segura, e os pedidos parados nele. */
  let segurar: string | null
  let parados: (() => void)[]
  let chegaram: string[]
  let contaRecarregada: number
  /** O que foi ao banco pelo "Salvar meus dados". */
  let salvos: Record<string, unknown>[]
  /** De onde cada saída pediu para sair (#207: 'others' = todos os outros aparelhos, este continua). */
  let escopos: (string | null)[]
  /** Os aparelhos que deixaram de receber os avisos (o id na lista). */
  let tirados: unknown[]

  function responder(metodo: string, caminho: string, corpo: Record<string, unknown>, umSo: boolean): Response {
    const falha = falhas.get(`${metodo} ${caminho}`) ?? falhas.get(caminho)
    if (caminho === ESCOLHER && (!falha || falha === 'gravou sem responder')) escolhas = { ...escolhas, ...(corpo.p_dados as object) }
    const grava = !falha || falha === 'gravou sem responder'
    if (caminho === PREFERIR && grava) Object.assign(banco[AVISOS] as object, gravarPreferencias(banco[AVISOS] as PreferenciasNoBanco, corpo.p_dados as object))
    if (caminho === GRAVAR_IDENTIDADE || metodo === 'PATCH') salvos.push((corpo.p_dados as Record<string, unknown>) ?? corpo)
    if (caminho === GRAVAR_IDENTIDADE && grava) banco[IDENTIDADE] = { ...(banco[IDENTIDADE] as object), ...(corpo.p_dados as object) }
    if (caminho === PESSOAS && metodo === 'PATCH' && grava) banco[PESSOAS] = [{ ...(banco[PESSOAS] as object[])[0], ...corpo }]
    if (falha === 'sem resposta' || falha === 'gravou sem responder') throw new DOMException('[tempo esgotado: gravação]', 'AbortError')
    const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'content-type': 'application/json' } })
    if (falha) return json({ code: 'XX000', message: 'falha de mentira' }, 500)
    if (caminho === TIRAR) tirados.push(corpo.p_id)
    if (caminho === ENTRAR) return json(sessaoDeMentira())
    if (caminho === CONTA) return json(USUARIO)
    if (metodo === 'PATCH' || (metodo === 'POST' && caminho === TROCAS) || [ESCOLHER, PREFERIR, TIRAR, SAIR].includes(caminho)) return new Response(null, { status: 204 })
    if (caminho === PRIVACIDADE) return json({ ...escolhas, aceites: [], pedidos: [], quem_mexeu: [] })
    const dados = banco[caminho] ?? []
    return json(umSo && Array.isArray(dados) ? dados[0] : dados)
  }

  before(async () => {
    m = await montar<Modulo>(
      'meu-perfil',
      `export { MeuPerfil } from './src/telas/portal/MeuPerfil'
       export { ComoFuncionaADigital } from './src/telas/privacidade/Privacidade'
       export { ContextoSessao } from './src/estado/contexto'
       export { endereco } from './testes/unidade/apoio/abaDeMentira'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/abaDeMentira.ts' },
    )
    globais.window = { setTimeout, clearTimeout }
    globalThis.fetch = (async (pedido: RequestInfo | URL, init?: RequestInit) => {
      const endereco = new URL(String(pedido))
      const caminho = endereco.pathname
      chegaram.push(caminho)
      if (caminho === SAIR) escopos.push(endereco.searchParams.get('scope'))
      if (segurar === caminho) await new Promise<void>((solta) => parados.push(solta))
      const corpo = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {}
      return responder(init?.method ?? 'GET', caminho, corpo, Boolean(new Headers(init?.headers).get('accept')?.includes('pgrst.object')))
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = deVerdade.fetch
    globais.window = deVerdade.window
  })
  beforeEach(() => {
    falhas = new Map()
    segurar = null
    parados = []
    chegaram = []
    contaRecarregada = 0
    salvos = []
    escopos = []
    tirados = []
    escolhas = { receber_whatsapp: true, aparecer_aniversariantes: false }
    banco = {
      [PESSOAS]: [{ id: 'p-ficticia', nome: 'Pb. Fictício da Silva', email: 'ministro@exemplo.invalido', telefone: '(94) 90000-0000', foto_caminho: null }],
      [FICHA]: [
        {
          id: 'a-ficticio',
          pessoa_id: 'p-ficticia',
          numero_registro: 42,
          situacao: 'ativo',
          forma_admissao: 'cadastro_inicial',
          admitido_em: '2026-01-10',
          titulo: 'Presbítero(a)',
          jubilado: false,
          categoria_contribuicao: 'nao_presidente',
        },
      ],
      [`${REST}/vinculos_igreja`]: [
        { id: 'v-1', igreja_id: 'i-1', funcao: 'Auxiliar', inicio: '2026-01-10', fim: null, pastor_presidente: false, igreja: { nome: 'Igreja Fictícia A' } },
      ],
      [VALORES]: [
        { id: 'm', categoria: 'nao_presidente', tipo: 'mensal', valor: 20 },
        { id: 'a', categoria: 'nao_presidente', tipo: 'anual', valor: 200 },
      ],
      [SITUACAO]: [{ pessoa_id: 'p-ficticia', em_dia: false, cobrancas_vencidas: 2, valor_vencido: 40, jubilado: false }],
      [VALIDADE]: [{ fim_mandato: '2027-12-31', texto_verso: '' }],
      [IGREJAS]: [{ id: 'i-1', nome: 'Igreja Fictícia A', sigla: 'IFA', bairro: 'Bairro Fictício' }],
      [TITULOS]: [{ id: 't-1', nome: 'Evangelista', ordem: 1 }],
      [FALTAS]: { faltas_seguidas: 0, faltas_aviso: 2, faltas_pauta: 3 },
      [IDENTIDADE]: { cpf: null, nome_pai: null, nome_mae: null },
      [AVISOS]: {
        ativou_em: null,
        recusou_em: null,
        tipos_desligados: [],
        silencio_noite: true,
        aparelhos: [{ id: 'ap-1', endpoint: 'https://aparelho.invalid/outro', aparelho: 'Celular · Chrome', criado_em: '2026-12-01T12:00:00Z', ultimo_envio_em: null }],
      },
    }
  })
  afterEach(() => {
    tela?.desmontar()
    tela = undefined
    if (deVerdade.navigator) Object.defineProperty(globalThis, 'navigator', deVerdade.navigator)
  })

  const aTela = () => tela as ReturnType<typeof montarTela>
  async function abrir(aba?: string, perfis: Perfil[] = ['ministro']) {
    tela?.desmontar()
    m.endereco.aba = aba
    m.ContextoSessao.valor = {
      estado: {
        situacao: 'logado',
        sessao: { usuarioId: 'u-ficticia', email: 'ministro@exemplo.invalido' },
        conta: { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Pb. Fictício', perfis, igrejasEmQueSouParte: [] } },
      },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => void (contaRecarregada += 1),
    }
    tela = m.montarTela(h(m.MeuPerfil))
    await andar()
  }
  /** Vai a outra aba de Meu perfil (undefined: "Meus dados"), sem sair dele. */
  async function irPara(aba?: string) {
    m.endereco.aba = aba
    aTela().redesenhar()
    await andar()
  }
  /** O banco responde o pedido parado há mais tempo. */
  const soltar = async () => {
    parados.shift()?.()
    await andar()
  }
  const campoDoCpf = () => aTela().achar((n) => n.props.placeholder === '000.000.000-00')[0]
  const campoDoTelefone = () => aTela().achar((n) => n.props.type === 'tel')[0]
  async function escrever(campo: No, valor: string) {
    aTela().escrever(campo, valor)
    await andar()
  }
  async function tocar(botao: string) {
    aTela().tocar(aTela().botao(botao))
    await andar()
  }
  const texto = (n: No | string): string => (typeof n === 'string' ? n : n.filhos.map(texto).join(''))
  const tem = (n: No, quem: No): boolean => n === quem || n.filhos.some((f) => typeof f !== 'string' && tem(f, quem))
  /** O texto do cartão (a <section> mais de dentro) em que está o botão. */
  function cartaoDo(botao: string): string {
    const alvo = aTela().botao(botao)
    return texto(aTela().achar((n) => n.tipo === 'section' && tem(n, alvo)).at(-1) as No)
  }
  /** A mensagem aparece uma vez só, no cartão do botão, e o leitor de tela a lê (status ou alert). */
  function juntoDo(botao: string, mensagem: string) {
    const lidas = aTela().achar((n) => (n.props.role === 'status' || n.props.role === 'alert') && texto(n).includes(mensagem))
    assert.equal(lidas.length, 1, `"${mensagem}": ${lidas.length} vezes em ${aTela().texto()}`)
    assert.ok(cartaoDo(botao).includes(mensagem), `"${mensagem}" não está junto de "${botao}": ${cartaoDo(botao)}`)
  }
  const alertas = () => aTela().achar((n) => n.props.role === 'alert').map(texto)
  const ligado = (rotulo: string) => aTela().botao(rotulo).props['aria-checked']
  const mostra = (...textos: string[]) => {
    for (const t of textos) assert.ok(aTela().texto().includes(t), `falta "${t}": ${aTela().texto()}`)
  }
  const naoMostra = (...textos: string[]) => {
    for (const t of textos) assert.ok(!aTela().texto().includes(t), `não pode ter "${t}": ${aTela().texto()}`)
  }

  describe('P1: os interruptores da Privacidade', () => {
    const confere = () =>
      assert.deepEqual({ receber_whatsapp: ligado(WHATSAPP), aparecer_aniversariantes: ligado(ANIVERSARIO) }, escolhas, 'a tela e o banco não dizem a mesma coisa')

    it('a gravação deu certo: fica como a pessoa tocou, e a mensagem sai junto', async () => {
      await abrir('privacidade')
      confere()
      await tocar(WHATSAPP)
      assert.equal(escolhas.receber_whatsapp, false)
      confere()
      juntoDo(WHATSAPP, 'Escolha guardada.')
    })

    it('a gravação falhou: volta ao que está gravado e diz que não mudou', async () => {
      await abrir('privacidade')
      falhas.set(ESCOLHER, 'erro')
      for (const rotulo of [WHATSAPP, ANIVERSARIO]) {
        await tocar(rotulo)
        assert.deepEqual(escolhas, { receber_whatsapp: true, aparecer_aniversariantes: false })
        confere()
        juntoDo(rotulo, `${NAO_FOI_POSSIVEL} ${NAO_MUDOU}`)
      }
    })

    it('sem internet também na recarga: a aba continua, com o que está gravado e a mensagem', async () => {
      await abrir('privacidade')
      falhas.set(ESCOLHER, 'erro')
      falhas.set(PRIVACIDADE, 'erro')
      await tocar(WHATSAPP)
      mostra('A tela não se atualizou.', 'Os seus dados')
      confere()
      juntoDo(WHATSAPP, NAO_MUDOU)
    })

    it('a resposta se perdeu, mas o banco gravou: a recarga mostra a escolha nova, e a tela não diz que não mudou', async () => {
      await abrir('privacidade')
      falhas.set(ESCOLHER, 'gravou sem responder')
      await tocar(WHATSAPP)
      assert.equal(escolhas.receber_whatsapp, false)
      confere()
      juntoDo(WHATSAPP, 'Escolha guardada.')
      naoMostra(NAO_MUDOU)
    })

    it('sem resposta a tempo: enquanto não confere, a tela não afirma nada; conferido, diz que não mudou', async () => {
      await abrir('privacidade')
      falhas.set(ESCOLHER, 'sem resposta')
      segurar = PRIVACIDADE
      await tocar(WHATSAPP)
      juntoDo(WHATSAPP, 'Não tivemos resposta a tempo')
      naoMostra(NAO_MUDOU, 'Escolha guardada.', 'confira na lista')
      await soltar()
      confere()
      juntoDo(WHATSAPP, NAO_MUDOU)
    })

    it('dois toques rápidos: a segunda gravação só sai depois da primeira, e o banco fica com o último toque', async () => {
      await abrir('privacidade')
      segurar = ESCOLHER
      const gravacoes = () => chegaram.filter((c) => c === ESCOLHER).length
      await tocar(WHATSAPP)
      await tocar(WHATSAPP)
      assert.equal(gravacoes(), 1, 'duas gravações ao mesmo tempo podem chegar trocadas ao banco')
      await soltar()
      assert.equal(gravacoes(), 2)
      assert.equal(ligado(WHATSAPP), true, 'a resposta do primeiro toque não desfaz o segundo')
      await soltar()
      assert.equal(escolhas.receber_whatsapp, true)
      confere()
    })

    it('dois toques seguidos, e só o primeiro falhou: o aviso da falha não some com o acerto do outro', async () => {
      await abrir('privacidade')
      segurar = ESCOLHER
      falhas.set(ESCOLHER, 'erro')
      await tocar(WHATSAPP)
      await tocar(ANIVERSARIO)
      await soltar()
      falhas.clear()
      await soltar()
      assert.deepEqual(escolhas, { receber_whatsapp: true, aparecer_aniversariantes: true })
      confere()
      juntoDo(WHATSAPP, NAO_MUDOU)
    })
  })

  describe('P2: o resultado junto do botão', () => {
    it('"Salvar meus dados": o acerto e o erro, no formulário', async () => {
      await abrir()
      await escrever(campoDoTelefone(), NOVO)
      await tocar('Salvar meus dados')
      juntoDo('Salvar meus dados', SALVOU)
      falhas.set(`PATCH ${PESSOAS}`, 'erro')
      await escrever(campoDoTelefone(), VELHO)
      await tocar('Salvar meus dados')
      juntoDo('Salvar meus dados', NAO_FOI_POSSIVEL)
      naoMostra(SALVOU)
    })

    it('o CPF errado também é dito junto do botão', async () => {
      await abrir()
      await escrever(campoDoCpf(), '123.456.789-00')
      await tocar('Salvar meus dados')
      juntoDo('Salvar meus dados', 'CPF inválido.')
    })

    /** Procura a igreja nova, que não está no sistema, e envia o pedido com o nome escrito. */
    async function pedirATroca() {
      aTela().escrever(aTela().achar((n) => n.props.enterKeyHint === 'search')[0], 'Igreja Nova Fictícia')
      await new Promise((pronto) => setTimeout(pronto, 600))
      await andar()
      await tocar('Enviar pedido de troca')
    }

    it('"Enviar pedido de troca": a falha do banco e o acerto, no cartão da troca', async () => {
      await abrir('igreja')
      falhas.set(`POST ${TROCAS}`, 'erro')
      await pedirATroca()
      juntoDo('Enviar pedido de troca', NAO_FOI_POSSIVEL)
      falhas.clear()
      await tocar('Enviar pedido de troca')
      juntoDo('Enviar pedido de troca', 'Pedido de troca de igreja enviado à secretaria.')
      naoMostra(NAO_FOI_POSSIVEL)
    })

    it('o pedido saiu e a lista dos pedidos não se atualizou: continua dizendo que foi enviado', async () => {
      await abrir('igreja')
      falhas.set(`GET ${TROCAS}`, 'erro')
      await pedirATroca()
      juntoDo('Enviar pedido de troca', 'Pedido de troca de igreja enviado à secretaria.')
      assert.ok(cartaoDo('Enviar pedido de troca').includes('A tela não se atualizou.'))
    })

    it('"Confirmar cancelamento" do pedido de troca: no mesmo cartão', async () => {
      banco[TROCAS] = [{ id: 'tr-1', situacao: 'pendente', igreja: null, igreja_informada: 'Igreja Nova Fictícia' }]
      await abrir('igreja')
      await tocar('Confirmar cancelamento')
      juntoDo('Confirmar cancelamento', 'Pedido de troca cancelado.')
    })

    it('"Tirar" aparelho: no cartão dos aparelhos', async () => {
      await abrir('avisos')
      await tocar('Tirar')
      juntoDo('Tirar', 'O aparelho saiu da lista dos que recebem os avisos.')
      falhas.set(TIRAR, 'erro')
      await tocar('Tirar')
      juntoDo('Tirar', NAO_FOI_POSSIVEL)
    })

    it('os interruptores dos Avisos: no cartão deles, dizendo quando não mudou', async () => {
      await abrir('avisos')
      await tocar('Silêncio à noite')
      juntoDo('Silêncio à noite', 'Preferência guardada.')
      falhas.set(PREFERIR, 'erro')
      await tocar('Silêncio à noite')
      juntoDo('Silêncio à noite', NAO_MUDOU)
    })

    it('"Trocar a senha" e "Baixar os meus dados": cada um no seu cartão', async () => {
      await abrir('seguranca')
      const senhas = { 'Senha atual': 'SenhaFicticia1', 'Senha nova': 'SenhaFicticia2', 'Repita a senha nova': 'SenhaFicticia2' }
      for (const [campo, senha] of Object.entries(senhas)) {
        aTela().escrever(aTela().campo(campo), senha)
        await andar()
      }
      falhas.set('/auth/v1/token', 'erro')
      await tocar('Trocar a senha')
      juntoDo('Trocar a senha', 'A senha atual não confere.')

      await abrir('privacidade')
      falhas.set(`${REST}/rpc/meus_dados`, 'erro')
      await tocar('Baixar os meus dados (PDF)')
      juntoDo('Baixar os meus dados (PDF)', NAO_FOI_POSSIVEL)
    })
  })

  describe('P3: uma falha não derruba as abas', () => {
    /** O que cada aba mostra, mesmo sem as buscas que só completam a tela. */
    const DA_ABA: Record<string, string[]> = {
      dados: ['Salvar meus dados'],
      comep: ['A sua situação no COMEP'],
      igreja: ['Igreja Fictícia A', 'Pedir troca de igreja'],
      seguranca: ['Os aparelhos em que você entrou', 'Trocar a senha'],
      privacidade: ['Avisos e aparições (opcional)'],
      avisos: ['O que chega no celular'],
      correcoes: ['Qual dado', 'Os meus pedidos'],
    }
    const ABAS = Object.keys(DA_ABA)
    const abrirAba = (aba: string) => abrir(aba === 'dados' ? undefined : aba)

    it('sem nenhuma das buscas que só completam a tela, as sete abas abrem', async () => {
      for (const caminho of [TROCAS, VALORES, TITULOS, SITUACAO, A_LIGAR, VALIDADE, IGREJAS, FALTAS]) falhas.set(caminho, 'erro')
      for (const aba of ABAS) {
        await abrirAba(aba)
        mostra(...DA_ABA[aba], 'Pb. Fictício da Silva')
      }
    })

    // a busca, o que a tela diz que faltou e a aba em que isso aparece
    const PARTES: [string, string, string][] = [
      [VALORES, 'os valores da contribuição', 'comep'],
      [FALTAS, 'as faltas às assembleias', 'comep'],
      [VALIDADE, 'a validade da credencial', 'comep'],
      [IGREJAS, 'a sigla e o bairro da igreja', 'igreja'],
      [IGREJAS, 'a lista de igrejas', 'correcoes'],
      [TITULOS, 'a lista de títulos', 'correcoes'],
    ]
    for (const [caminho, oQue, aba] of PARTES) {
      it(`sem ${oQue}: o aviso só na aba que usa, e o "Tentar de novo" completa`, async () => {
        falhas.set(caminho, 'erro')
        for (const outra of ABAS) {
          await abrirAba(outra)
          const deve = PARTES.filter(([c, , a]) => c === caminho && a === outra).map(([, o]) => `Não carregou: ${o}.`)
          assert.deepEqual(alertas().map((t) => /Não carregou: [^.]+\./.exec(t)?.[0] ?? t), deve, outra)
        }
        await abrirAba(aba)
        falhas.clear()
        await tocar('Tentar de novo')
        assert.deepEqual(alertas(), [])
      })
    }

    it('os pedidos de troca não chegaram: o aviso no lugar do formulário, e a igreja de hoje continua', async () => {
      falhas.set(TROCAS, 'erro')
      await abrir('igreja')
      mostra('Igreja Fictícia A', NAO_FOI_POSSIVEL)
      assert.equal(aTela().botoes('Enviar pedido de troca').length, 0, 'pode já haver um pedido esperando')
      falhas.clear()
      await tocar('Tentar de novo')
      assert.equal(aTela().botoes('Enviar pedido de troca').length, 1)
    })

    it('a situação e a regularização, que ficam no alto: a tela diz o que faltou', async () => {
      falhas.set(SITUACAO, 'erro')
      falhas.set(A_LIGAR, 'erro')
      await abrir()
      mostra('Não carregou: a situação da contribuição e a regularização da igreja.')
      naoMostra('Em dia', 'Em atraso')
      falhas.clear()
      await tocar('Tentar de novo')
      mostra('Em atraso')
      assert.deepEqual(alertas(), [])
    })

    it('o cadastro não chegou: Segurança, Privacidade e Avisos abrem do mesmo jeito, com as abas; o resto espera', async () => {
      for (const caminho of [PESSOAS, FICHA]) {
        falhas = new Map([[caminho, 'erro']])
        for (const aba of ABAS) {
          await abrirAba(aba)
          assert.equal(alertas().length, 1, aba)
          mostra(NAO_FOI_POSSIVEL, 'Privacidade', 'Correções')
          naoMostra('Você ainda não é associado')
          if (['seguranca', 'privacidade', 'avisos'].includes(aba)) mostra(...DA_ABA[aba])
          else naoMostra(...DA_ABA[aba])
        }
      }
    })

    it('o "Tentar de novo" do cadastro não apaga o que está na aba (a senha que a pessoa estava escrevendo)', async () => {
      falhas.set(PESSOAS, 'erro')
      await abrir('seguranca')
      aTela().escrever(aTela().campo('Senha atual'), 'SenhaFicticia1')
      await andar()
      falhas.clear()
      await tocar('Tentar de novo')
      mostra('Pb. Fictício da Silva')
      assert.equal(aTela().campo('Senha atual').props.value, 'SenhaFicticia1')
    })

    it('salvou, e a recarga falhou: o "salvos" continua, com o aviso de que a tela não se atualizou', async () => {
      await abrir()
      falhas.set(`GET ${PESSOAS}`, 'erro')
      await escrever(campoDoTelefone(), NOVO)
      await tocar('Salvar meus dados')
      assert.equal(contaRecarregada, 1)
      juntoDo('Salvar meus dados', SALVOU)
      mostra('A tela não se atualizou.', 'Pb. Fictício da Silva')
    })

    it('quem ainda não é associado continua com as três abas e o convite', async () => {
      banco[FICHA] = []
      await abrir(undefined, [])
      mostra('Você ainda não é associado', 'Tenho um código')
      naoMostra('Correções', 'No COMEP', 'Salvar meus dados')
      await tocar('Mudar os meus dados')
      mostra('Você ainda não é associado', 'Salvar meus dados')
    })
  })

  describe('I-2 do portão: sair da aba com a escolha a caminho e voltar', () => {
    const SILENCIO = 'Silêncio à noite'
    const naTela = () => [ligado(WHATSAPP), ligado(ANIVERSARIO)]
    const noBanco = () => [escolhas.receber_whatsapp, escolhas.aparecer_aniversariantes]

    it('um toque, ou dois seguidos: ao voltar, a tela espera as gravações e mostra o que ficou no banco', async () => {
      for (const toques of [[WHATSAPP], [WHATSAPP, ANIVERSARIO], [WHATSAPP, WHATSAPP]]) {
        escolhas = { receber_whatsapp: true, aparecer_aniversariantes: false }
        await abrir('privacidade')
        segurar = ESCOLHER
        for (const rotulo of toques) await tocar(rotulo)
        await irPara('avisos')
        await irPara('privacidade')
        for (const _ of toques) {
          mostra('Carregando…')
          await soltar()
        }
        assert.deepEqual(noBanco(), [toques.length === 2 && toques[1] === WHATSAPP, toques[1] === ANIVERSARIO])
        assert.deepEqual(naTela(), noBanco(), toques.join(' e '))
        segurar = null
      }
    })

    it('a falha com a pessoa fora da aba aparece quando ela volta, uma vez', async () => {
      await abrir('privacidade')
      segurar = ESCOLHER
      falhas.set(ESCOLHER, 'erro')
      await tocar(WHATSAPP)
      await irPara('avisos')
      await soltar()
      await irPara('privacidade')
      assert.deepEqual(naTela(), noBanco())
      juntoDo(WHATSAPP, `${NAO_FOI_POSSIVEL} ${NAO_MUDOU}`)
      await irPara('avisos')
      await irPara('privacidade')
      assert.deepEqual(alertas(), [])
    })

    it('em Avisos também: a escolha a caminho e a falha', async () => {
      const gravado = () => (banco[AVISOS] as { silencio_noite: boolean }).silencio_noite
      await abrir('avisos')
      segurar = PREFERIR
      await tocar(SILENCIO)
      await irPara('privacidade')
      await irPara('avisos')
      await soltar()
      assert.deepEqual([ligado(SILENCIO), gravado()], [false, false])
      falhas.set(PREFERIR, 'erro')
      await tocar(SILENCIO)
      await irPara('privacidade')
      await soltar()
      await irPara('avisos')
      assert.deepEqual([ligado(SILENCIO), gravado()], [false, false])
      juntoDo(SILENCIO, NAO_MUDOU)
    })

    it('a outra aba do navegador mudou a escolha: a recarga mostra o que está no banco (M-1)', async () => {
      await abrir('avisos')
      await tocar(SILENCIO)
      Object.assign(banco[AVISOS] as object, { silencio_noite: true })
      await tocar('Tirar')
      assert.equal(ligado(SILENCIO), true)
    })

    it('a leitura que cruza com um toque novo não desfaz o que ele gravou', async () => {
      await abrir('avisos')
      segurar = AVISOS
      await tocar('Tirar')
      await tocar(SILENCIO)
      // a resposta que saiu do banco antes do toque
      const gravado = banco[AVISOS] as { silencio_noite: boolean }
      assert.equal(gravado.silencio_noite, false)
      banco[AVISOS] = { ...gravado, silencio_noite: true }
      await soltar()
      assert.equal(ligado(SILENCIO), false)
      banco[AVISOS] = gravado
      await soltar()
      assert.equal(ligado(SILENCIO), false)
    })
  })

  describe('I-1 do portão: sair de "Meus dados" e voltar não traz de volta o dado velho', () => {
    const CPF = '529.982.247-25'
    const desligado = () => aTela().botao('Salvar meus dados').props.disabled

    it('salvou, e a recarga falhou: ao voltar, o que foi salvo; depois do "Tentar de novo" também, e o velho não vai mais ao banco', async () => {
      await abrir()
      falhas.set(`GET ${PESSOAS}`, 'erro')
      await escrever(campoDoTelefone(), NOVO)
      await escrever(campoDoCpf(), CPF)
      await tocar('Salvar meus dados')
      for (const depois of ['de voltar', 'do "Tentar de novo"']) {
        if (depois === 'de voltar') {
          await irPara('comep')
          await irPara()
        } else {
          falhas.clear()
          await tocar('Tentar de novo')
          naoMostra('A tela não se atualizou.')
        }
        assert.equal(campoDoTelefone().props.value, NOVO, `depois ${depois}`)
        assert.deepEqual([campoDoCpf().props.value, campoDoCpf().props.disabled], [CPF, true], `depois ${depois}`)
      }
      salvos = []
      await tocar('Salvar meus dados')
      assert.deepEqual(salvos, [])
      naoMostra(SALVOU)
      mostra('Você não mudou nada')
    })

    it('salvou, e voltou antes de a recarga chegar: o que foi salvo', async () => {
      await abrir()
      await escrever(campoDoTelefone(), NOVO)
      segurar = FICHA
      await tocar('Salvar meus dados')
      await irPara('comep')
      await irPara()
      assert.equal(campoDoTelefone().props.value, NOVO)
      segurar = null
      await soltar()
      assert.equal(campoDoTelefone().props.value, NOVO)
    })

    it('voltou com a gravação a caminho: o que está indo, sem salvar de novo, e a resposta aparece', async () => {
      for (const falhou of [false, true]) {
        await abrir()
        await escrever(campoDoTelefone(), falhou ? VELHO : NOVO)
        if (falhou) falhas.set(`PATCH ${PESSOAS}`, 'erro')
        segurar = PESSOAS
        await tocar('Salvar meus dados')
        await irPara('avisos')
        await irPara()
        assert.deepEqual([campoDoTelefone().props.value, desligado()], [falhou ? VELHO : NOVO, true])
        segurar = null
        await soltar()
        assert.equal(desligado(), false)
        juntoDo('Salvar meus dados', falhou ? NAO_FOI_POSSIVEL : SALVOU)
      }
      // vista a falha, sair da aba deixa o que está gravado
      await irPara('avisos')
      await irPara()
      assert.equal(campoDoTelefone().props.value, NOVO)
      assert.deepEqual(alertas(), [])
    })

    it('a gravação que chegou depois de sair da aba: a falha espera a pessoa voltar', async () => {
      await abrir()
      await escrever(campoDoTelefone(), NOVO)
      falhas.set(`PATCH ${PESSOAS}`, 'erro')
      segurar = PESSOAS
      await tocar('Salvar meus dados')
      await irPara('avisos')
      segurar = null
      await soltar()
      await irPara()
      juntoDo('Salvar meus dados', NAO_FOI_POSSIVEL)
      assert.equal(campoDoTelefone().props.value, NOVO, 'o que a pessoa escreveu não se perde')
    })

    it('sem resposta a tempo, e o banco gravou: a tela confere; sem conseguir, avisa, e o velho não vai por cima', async () => {
      await abrir()
      falhas.set(`PATCH ${PESSOAS}`, 'gravou sem responder')
      falhas.set(`GET ${PESSOAS}`, 'erro')
      await escrever(campoDoTelefone(), NOVO)
      await tocar('Salvar meus dados')
      await irPara('comep')
      await irPara()
      mostra('A tela não se atualizou.')
      falhas.clear()
      salvos = []
      await tocar('Salvar meus dados')
      assert.deepEqual(salvos, [])
      await tocar('Tentar de novo')
      assert.equal(campoDoTelefone().props.value, NOVO)
    })

    it('só o que a pessoa mudou vai ao banco, e a recarga não apaga o que ela está escrevendo', async () => {
      await abrir()
      await escrever(campoDoTelefone(), NOVO)
      segurar = FICHA
      await tocar('Salvar meus dados')
      assert.deepEqual(salvos, [{ telefone: NOVO }])
      await escrever(campoDoCpf(), CPF)
      segurar = null
      await soltar()
      assert.deepEqual([campoDoTelefone().props.value, campoDoCpf().props.value, campoDoCpf().props.disabled], [NOVO, CPF, false])
    })
  })

  describe('P4: o CPF e a filiação travados', () => {
    const correcoes = () =>
      aTela()
        .achar((n) => n.tipo === 'a' && texto(n).trim() === 'Pedir correção')
        .map((n) => [n.props['aria-label'], n.props.href])

    it('cada dado travado tem o "Pedir correção", que leva à aba Correções; o que está vazio, não', async () => {
      banco[IDENTIDADE] = { cpf: '12345678909', nome_pai: null, nome_mae: 'Mãe Fictícia' }
      await abrir()
      const para = '/meu-perfil/correcoes'
      assert.deepEqual(correcoes(), [
        ['Pedir correção: Nome completo', para],
        ['Pedir correção: CPF', para],
        ['Pedir correção: Nome da mãe', para],
      ])
      naoMostra('Fale com a secretaria')
    })

    it('sem cadastro de ministro não há a aba Correções: continua "Fale com a secretaria"', async () => {
      banco[FICHA] = []
      banco[IDENTIDADE] = { cpf: '12345678909', nome_pai: null, nome_mae: null }
      await abrir(undefined, [])
      await tocar('Mudar os meus dados')
      assert.deepEqual(correcoes(), [])
      mostra('Fale com a secretaria')
    })
  })

  describe('P6: o nome do aparelho', () => {
    const CHROME = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0'
    const SAFARI = 'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0'
    const APARELHOS: [string, string, number, string][] = [
      ['o computador', `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36`, 0, 'Este computador'],
      ['o notebook com tela de toque', `Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${CHROME} Safari/537.36`, 10, 'Este computador'],
      ['o celular Android', `Mozilla/5.0 (Linux; Android 10; K) ${CHROME} Mobile Safari/537.36`, 5, 'Este celular'],
      ['o tablet Android', `Mozilla/5.0 (Linux; Android 10; K) ${CHROME} Safari/537.36`, 5, 'Este tablet'],
      ['o iPhone', `Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) ${SAFARI} Mobile/15E148 Safari/604.1`, 5, 'Este celular'],
      ['o iPad, que se apresenta como um Mac', `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${SAFARI} Safari/605.1.15`, 5, 'Este tablet'],
      ['o Mac', `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${SAFARI} Safari/605.1.15`, 0, 'Este computador'],
    ]
    for (const [qual, userAgent, maxTouchPoints, nome] of APARELHOS) {
      it(`${qual}: "${nome}", em qualquer largura de tela`, async () => {
        Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { userAgent, maxTouchPoints } })
        await abrir('seguranca')
        assert.deepEqual(aTela().texto().match(/Este (computador|celular|tablet)/g), [nome])
      })
    }
  })

  describe('P7 e P8: os textos', () => {
    it('"Como funciona a digital" começa dizendo que ela ainda não existe, e não fala do servidor', () => {
      tela = m.montarTela(h(m.ComoFuncionaADigital))
      mostra('Em breve', 'Por enquanto, entre com o seu e-mail e a sua senha.', 'vai ser obrigatória')
      naoMostra('servidor')
    })

    it('"No COMEP": uma contribuição vencida, duas contribuições vencidas', async () => {
      await abrir('comep')
      mostra('Em atraso: 2 contribuições vencidas')
      banco[SITUACAO] = [{ pessoa_id: 'p-ficticia', em_dia: false, cobrancas_vencidas: 1, valor_vencido: 20, jubilado: false }]
      await abrir('comep')
      mostra('Em atraso: 1 contribuição vencida')
      naoMostra('vencida(s)')
    })

    it('a troca da senha tem o título à vista', async () => {
      await abrir('seguranca')
      const [titulo] = aTela().achar((n) => n.tipo === 'h2' && texto(n).trim() === 'Trocar a senha')
      assert.ok(titulo && !String(titulo.props.className ?? '').includes('somente-leitor'), 'o título só aparece para o leitor de tela')
    })
  })

  // #207: quem troca a senha sai dos outros aparelhos em que estava conectado (este continua), e os avisos deles param
  // (#101), como no "Sair de todos os outros aparelhos". Se a saída falhar, a senha nova vale do mesmo jeito.
  describe('#207: trocar a senha tira os outros aparelhos', () => {
    const TROCOU = 'Senha trocada. Os outros aparelhos saíram e vão pedir a senha nova. Este continua conectado.'
    const SEM_SAIR =
      'Senha trocada, mas não deu para confirmar a saída dos outros aparelhos agora. Toque em "Sair de todos os outros aparelhos", aqui na Segurança.'
    const SEM_DESLIGAR =
      'Senha trocada e os outros aparelhos saíram, mas não deu para desligar os avisos deles agora. Toque em "Sair de todos os outros aparelhos" para tentar de novo.'

    async function trocarASenha() {
      await abrir('seguranca')
      const senhas = { 'Senha atual': 'SenhaFicticia1', 'Senha nova': 'SenhaFicticia2', 'Repita a senha nova': 'SenhaFicticia2' }
      for (const [campo, senha] of Object.entries(senhas)) {
        aTela().escrever(aTela().campo(campo), senha)
        await andar()
      }
      chegaram = []
      await tocar('Trocar a senha')
      await andar()
    }
    const daConta = () => chegaram.filter((c) => c.startsWith('/auth/'))
    const camposVazios = () => assert.deepEqual(['Senha atual', 'Senha nova', 'Repita a senha nova'].map((c) => aTela().campo(c).props.value), ['', '', ''])

    it('a troca deu certo: os outros aparelhos saem (este continua), os avisos deles param, e a tela diz', async () => {
      await trocarASenha()
      assert.deepEqual(daConta(), [ENTRAR, CONTA, SAIR], 'a saída dos outros vem depois da senha nova gravada')
      assert.deepEqual(escopos, ['others'], 'só os outros aparelhos: este continua conectado')
      assert.deepEqual(tirados, ['ap-1'])
      juntoDo('Trocar a senha', TROCOU)
      camposVazios()
    })

    it('a senha atual não confere, ou a nova não foi gravada: ninguém sai, e os avisos ficam como estavam', async () => {
      for (const [caminho, mensagem] of [
        [ENTRAR, 'A senha atual não confere.'],
        [CONTA, 'Não foi possível trocar a senha agora. Tente de novo em instantes.'],
      ]) {
        falhas.clear()
        falhas.set(caminho, 'erro')
        await trocarASenha()
        assert.ok(!chegaram.includes(SAIR), `${caminho}: ninguém sai sem a senha nova`)
        assert.deepEqual(tirados, [])
        juntoDo('Trocar a senha', mensagem)
      }
    })

    it('a senha trocou, mas os outros não saíram: a troca vale, e a tela diz como tirá-los', async () => {
      falhas.set(SAIR, 'erro')
      await trocarASenha()
      assert.deepEqual(daConta(), [ENTRAR, CONTA, SAIR])
      assert.deepEqual(tirados, [], 'sem a saída, os avisos dos outros ficam como estavam')
      juntoDo('Trocar a senha', SEM_SAIR)
      naoMostra(TROCOU)
      camposVazios()
    })

    it('os outros saíram, mas os avisos deles não desligaram: a tela não diz que deu tudo certo', async () => {
      falhas.set(TIRAR, 'erro')
      await trocarASenha()
      assert.deepEqual(escopos, ['others'])
      juntoDo('Trocar a senha', SEM_DESLIGAR)
      naoMostra(TROCOU)
      camposVazios()
    })
  })
})
