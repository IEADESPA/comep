// "Tenho um código" (#112), pelas telas 13.13 a 13.17 e as oito respostas de 22/12/2026: a secretaria acha a conta, confere e
// manda o código; a pessoa digita. As telas e o cliente são os de verdade, com um servidor e um React de mentira. As regras
// valem no banco (testes/banco/codigo_ligado.test.ts); aqui, o que a tela mostra, o que ela manda e o que ela não deixa fazer.
// Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { Perfil } from '../../src/dados/perfis.ts'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { comTracos, lerCodigo, linhaDoTempo, mensagemDoCodigo, motivosQueImpedem, semConferir } from '../../src/utilitarios/ligacaoDeConta.ts'
import type { endereco } from './apoio/abaDeMentira.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Tela = 'DetalheMinistro' | 'ConferirConta' | 'DesistirDaLigacao' | 'CadastroArquivado' | 'TenhoUmCodigo' | 'Inicio' | 'MeuPerfil'
type Modulo = Record<Tela, ComponentType> & { ContextoSessao: { valor: ValorSessao }; endereco: typeof endereco; montarTela: typeof montarTela }

const CODIGO = 'K7PM-2QXR-9TWH'
const RPC = '/rest/v1/rpc'
const DADOS = { nome: 'igual', cpf: 'so_na_conta', nome_mae: 'difere', nome_pai: 'igual', telefone: 'difere', email: 'so_na_conta' }
const VALORES = {
  nome: { ficha: 'João Batista Fictício', conta: 'João Batista Fictício' },
  cpf: { ficha: null, conta: '•••.456.789-••' },
  nome_mae: { ficha: 'Maria Batista Fictícia', conta: 'Maria B. Fictícia' },
  nome_pai: { ficha: 'José Fictício', conta: 'José Fictício' },
  telefone: { ficha: '94900003344', conta: '94900001122' },
  email: { ficha: null, conta: 'joao@exemplo.invalid' },
}
const CONTA = {
  conta_id: 'c-1', nome: 'João Batista Fictício', numero: null, email: 'joao@exemplo.invalid', criada_em: '2027-01-10T12:00:00Z',
  dados: DADOS, impedimentos: [] as string[], pedido: 'enviado' as string | null,
}
const ESPERANDO = {
  id: 'l-1', estado: 'esperando', conta_id: 'c-1', conta_email: 'joao@exemplo.invalid', conta_criada_em: '2027-01-10T12:00:00Z',
  preparada_em: '2027-01-15T13:12:00Z', preparada_por: 'Rute Fictícia', conferidos: ['nome_mae', 'telefone'], em_maos: false, tem_pedido: true,
  expira_em: '2027-01-22T13:12:00Z', ligado_em: null as string | null, encerrada_em: null as string | null, encerrada_por: null as string | null,
}
const LIGADA = { ...ESPERANDO, estado: 'ligada', ligado_em: '2027-01-16T22:41:00Z' }

describe('os textos e o código', () => {
  it('o código sai da mensagem inteira, de qualquer jeito que a pessoa escreva', () => {
    const limpo = CODIGO.replaceAll('-', '')
    for (const escrito of [CODIGO, CODIGO.toLowerCase(), limpo, ' k7pm 2qxr 9twh ', mensagemDoCodigo(CODIGO, '2027-01-22T13:12:00Z')]) assert.equal(lerCodigo(escrito), limpo, escrito)
    assert.equal(lerCodigo(`${limpo}XXXX`), limpo, 'nunca passa de 12')
    assert.equal(lerCodigo('k7pm-2'), 'K7PM2')
    assert.deepEqual(['', 'K7PM', 'K7PM2', limpo].map(comTracos), ['', 'K7PM', 'K7PM-2', CODIGO])
  })

  it('a mensagem é a aprovada', () => {
    assert.equal(
      mensagemDoCodigo(CODIGO, '2027-01-22T13:12:00Z'),
      'COMEP: o seu código é K7PM-2QXR-9TWH. Vale até 22/01/2027. Entre no sistema com o e-mail e a senha que você já criou, toque em "Tenho um código" e cole o código. Não passe este código a ninguém.',
    )
  })

  it('o que não deu para conferir, em português', () => {
    assert.equal(semConferir({ ...DADOS } as never, true), 'o CPF e o e-mail')
    assert.equal(semConferir({ nome: 'igual', cpf: 'so_na_conta', nome_mae: 'so_na_conta', nome_pai: 'vazio', telefone: 'so_no_cadastro', email: 'so_na_conta' }, true), 'o CPF, os nomes da mãe e do pai, o telefone e o e-mail')
    assert.equal(semConferir({ ...DADOS } as never, false), 'CPF e e-mail')
    assert.equal(semConferir({ nome: 'igual', cpf: 'igual', nome_mae: 'igual', nome_pai: 'difere', telefone: 'igual', email: 'igual' }, true), '')
  })

  it('cada motivo com o que fazer; o de quem já tem vida no COMEP só aparece para quem tem', () => {
    const ditos = (...motivos: string[]) => motivosQueImpedem(motivos, null, false).map((m) => `${m.forte} ${m.texto}`)
    assert.match(ditos('evento_inscricoes')[0], /^A conta tem uma inscrição em evento\. Combine com a pessoa, cancele a inscrição em Eventos e volte aqui\./)
    assert.deepEqual(ditos('emprestimos'), ['A conta tem um pedido de empréstimo. Avise a coordenação do sistema.'])
    assert.deepEqual(ditos('pedidos_age'), ['A conta tem um pedido de assembleia. Avise a coordenação do sistema.'])
    assert.deepEqual(ditos('mandatos'), ['Esta conta não pode ser ligada. Ela já tem cargo, perfil, cobrança ou credencial no COMEP.'])
    assert.deepEqual(ditos('tabela_nova'), ['Esta conta não pode ser ligada. Ela já tem outros registros no COMEP. Avise a coordenação do sistema.'])
    // a ficha: um motivo só, seja o que for que a conta tenha
    assert.match(ditos('ficha_desligado', 'evento_inscricoes').join(), /^Esta ficha é de quem foi desligado do COMEP\. .*a assembleia decide\. O pedido que já estiver em análise continua\.$/)
    assert.deepEqual(ditos('ficha_falecido'), ['Esta ficha é de um associado falecido. Nenhuma conta se liga a ela. Confira se abriu a ficha certa.'])
  })

  it('a linha do tempo diz quem ligou, o que conferiu, quem desistiu e o que venceu, da mais antiga para a mais nova', () => {
    const desistida = { ...ESPERANDO, id: 'l-0', estado: 'desistida', preparada_em: '2027-01-12T13:00:00Z', conferidos: [], encerrada_em: '2027-01-13T13:00:00Z', encerrada_por: 'Rute Fictícia' }
    const passos = linhaDoTempo([ESPERANDO, desistida] as never, 'João')
    assert.deepEqual(passos.map((p) => p.titulo), [
      '10/01/2027 · João abriu a conta no site',
      '12/01/2027, 10h00 · Rute Fictícia ligou a conta e gerou o código',
      '13/01/2027, 10h00 · Rute Fictícia desistiu desta ligação',
      '15/01/2027, 10h12 · Rute Fictícia ligou a conta e gerou o código',
      'Falta João digitar o código',
    ])
    assert.equal(passos[1].detalhe, 'confirmou com João')
    assert.equal(passos[3].detalhe, 'conferiu o nome da mãe e o telefone, que eram diferentes, e confirmou com João')
    assert.deepEqual([passos[4].detalhe, passos[4].estado], ['vale até 22/01/2027; depois disso, gere outro', 'agora'])
    // a ficha que não se liga a nenhuma conta: não manda gerar outro
    assert.equal(linhaDoTempo([ESPERANDO] as never, 'João', false).at(-1)?.detalhe, 'vale até 22/01/2027')
    const fim = linhaDoTempo([LIGADA] as never, 'João').at(-1)
    assert.deepEqual([fim?.titulo, fim?.detalhe], ['16/01/2027, 19h41 · João digitou o código', 'a conta passou para esta ficha, e o cadastro dela foi arquivado'])
  })
})

describe('"Tenho um código" nas telas', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  const globais = globalThis as unknown as Record<string, unknown>
  const deVerdade = { fetch: globalThis.fetch, navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator') }
  let banco: Record<string, unknown>
  let mandou: { funcao: string; corpo: Record<string, unknown> }[]
  let associado: Record<string, unknown>
  let colado: string | null
  let recarregou: number

  before(async () => {
    m = await montar<Modulo>(
      'tenho-um-codigo',
      `export { DetalheMinistro } from './src/telas/ministros/DetalheMinistro'
       export { ConferirConta } from './src/telas/ministros/ConferirConta'
       export { DesistirDaLigacao, CadastroArquivado } from './src/telas/ministros/LigacaoDaFicha'
       export { TenhoUmCodigo } from './src/telas/pedido/TenhoUmCodigo'
       export { Inicio } from './src/telas/inicio/Inicio'
       export { MeuPerfil } from './src/telas/portal/MeuPerfil'
       export { ContextoSessao } from './src/estado/contexto'
       export { endereco } from './testes/unidade/apoio/abaDeMentira'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia', BASE_URL: '/' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/abaDeMentira.ts' },
    )
    globais.window = { setTimeout, clearTimeout, setInterval, clearInterval, addEventListener() {}, removeEventListener() {}, location: { origin: 'https://exemplo.invalido', hash: '' } }
    Object.defineProperty(globalThis, 'navigator', {
      configurable: true,
      value: { userAgent: 'mentira', clipboard: { readText: async () => (colado === null ? Promise.reject(new Error('negado')) : colado), writeText: async () => {} } },
    })
    globalThis.fetch = (async (pedido: RequestInfo | URL, init?: RequestInit) => {
      const { pathname: caminho } = new URL(String(pedido))
      const json = (dados: unknown, status = 200) => new Response(JSON.stringify(dados), { status, headers: { 'content-type': 'application/json' } })
      const corpo = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : {}
      if (caminho.startsWith(RPC)) mandou.push({ funcao: caminho.slice(RPC.length + 1), corpo })
      const dados = banco[caminho]
      if (dados instanceof Error) return json({ code: '42501', message: dados.message }, 403)
      const valor = await (typeof dados === 'function' ? (dados as (c: object) => unknown)(corpo) : dados)
      if (valor !== undefined) {
        const umSo = new Headers(init?.headers).get('accept')?.includes('object')
        return json(umSo && Array.isArray(valor) ? (valor[0] ?? null) : valor)
      }
      if (caminho === '/rest/v1/vw_associados') return json(associado.id ? [associado] : [])
      return json(caminho.startsWith(RPC) ? null : [])
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = deVerdade.fetch
    Reflect.deleteProperty(globalThis, 'window')
    if (deVerdade.navigator) Object.defineProperty(globalThis, 'navigator', deVerdade.navigator)
  })
  beforeEach(() => {
    mandou = []
    colado = null
    recarregou = 0
    associado = {
      id: 'a-1', pessoa_id: 'p-1', numero_registro: 63, situacao: 'ativo', nome: 'João Batista Fictício', email: null, telefone: '94900003344',
      tem_login: false, titulo: null, jubilado: false, pastor_presidente: false, categoria_contribuicao: 'nao_presidente',
    }
    banco = {
      [`${RPC}/ligacoes_da_ficha`]: { so_presidencia: false, ficha_impede: [], ligacoes: [] },
      [`${RPC}/contas_para_ligar`]: [CONTA],
      [`${RPC}/preparar_ligacao`]: { situacao: 'confirmar', campos: ['nome_mae', 'telefone'], dados: DADOS, valores: VALORES },
      [`${RPC}/minhas_preferencias_avisos`]: { ativou_em: '2026-12-01T12:00:00Z', recusou_em: null, tipos_desligados: [], silencio_noite: true, aparelhos: [] },
      '/rest/v1/dados_comep': [{ nome: 'COMEP', sigla: 'COMEP', whatsapp: '94900009999' }],
    }
    Object.assign(m.endereco, { aba: undefined, pessoaId: 'p-1', contaId: 'c-1', estado: undefined, foi: [] })
    entrar(['secretaria'])
  })
  afterEach(() => tela?.desmontar())

  const entrar = (perfis: Perfil[], pessoaId = 'p-eu') => {
    m.ContextoSessao.valor = {
      estado: { situacao: 'logado', sessao: { usuarioId: 'u-1', email: 'joao@exemplo.invalid' } as never, conta: { tipo: 'ok', conta: { pessoaId, nome: 'João Batista Fictício', perfis } } },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => void recarregou++,
    }
  }
  const andar = async () => {
    for (let i = 0; i < 60; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  async function abrir(qual: Tela, aba?: string) {
    m.endereco.aba = aba
    tela = m.montarTela(h(m[qual]))
    await andar()
  }
  const mostra = (...textos: string[]) => textos.forEach((t) => assert.ok(tela.texto().includes(t), `falta "${t}" em: ${tela.texto()}`))
  const naoMostra = (...textos: string[]) => textos.forEach((t) => assert.ok(!tela.texto().includes(t), `sobra "${t}" em: ${tela.texto()}`))
  const tocar = async (nome: string) => {
    tela.tocar(tela.botao(nome))
    await andar()
  }
  const marcar = async (rotulo: string) => {
    const campo = tela.campo(rotulo)
    ;(campo.props.onChange as (e: object) => void)({ target: { checked: true } })
    await andar()
  }
  const links = () => tela.achar((n) => n.tipo === 'a').map((n) => String(n.props.href))
  const ultimo = (funcao: string) => mandou.filter((x) => x.funcao === funcao).at(-1)?.corpo
  const CONFIRMO = 'Falei com João, pelo telefone da ficha ou pessoalmente, e ele confirmou'
  const CONFIRMO_CPF = 'Falei com João, pelo telefone da ficha ou pessoalmente: conferi o CPF'

  describe('13.13: a secretaria acha a conta, na aba Acesso', () => {
    it('achou: a conta, as contagens e o "Conferir os dados"; ao lado, o código de sempre para quem nunca abriu uma', async () => {
      await abrir('DetalheMinistro', 'acesso')
      mostra('Já abriu uma conta no site?', 'Achou 1:', 'joao@exemplo.invalid', 'Conta aberta em 10/01/2027 · pedido de associação em análise')
      mostra('2 iguais', '2 diferentes', '2 sem comparação', 'O que está na conta foi escrito por quem a abriu.', 'Nunca abriu uma conta?')
      assert.ok(links().includes('/ministros/p-1/acesso/conta/c-1'))
      assert.equal(tela.botoes('Gerar código de primeiro acesso').length, 1)
    })

    it('nenhuma: os três passos, e o "Procurar de novo" procura', async () => {
      banco[`${RPC}/contas_para_ligar`] = []
      await abrir('DetalheMinistro', 'acesso')
      mostra('Nenhuma conta achada.', 'Anote esse e-mail na ficha, na aba Dados', 'não troque o telefone')
      banco[`${RPC}/contas_para_ligar`] = [CONTA]
      await tocar('Procurar de novo')
      mostra('Achou 1:')
    })

    it('o que impede: cada conta diz o motivo, sem botão; e o código de sempre continua (pode ser outra pessoa com o mesmo nome)', async () => {
      banco[`${RPC}/contas_para_ligar`] = [
        { ...CONTA, pedido: 'aguardando_assembleia', impedimentos: ['pedido_na_assembleia'] },
        { ...CONTA, conta_id: 'c-2', numero: 71, pedido: null, impedimentos: ['associados', 'perfis_acesso'] },
      ]
      await abrir('DetalheMinistro', 'acesso')
      mostra('Achou 2, mas nenhuma pode ser ligada agora:', 'O pedido de associação está na pauta da assembleia.', 'Já é de outro associado (nº 0071),', 'O que impede ligar')
      naoMostra('Conferir os dados')
      assert.equal(tela.botoes('Gerar código de primeiro acesso').length, 1)
    })

    it('quem dirige, para a secretaria: nenhum botão de ligar nem de gerar código', async () => {
      banco[`${RPC}/ligacoes_da_ficha`] = { so_presidencia: true, ficha_impede: [], ligacoes: [] }
      banco['/rest/v1/vw_mandatos'] = [{ cargo: 'segundo_tesoureiro' }]
      await abrir('DetalheMinistro', 'acesso')
      mostra('2º tesoureiro', 'João tem cargo na diretoria: só a presidência liga a conta e gera o código.', 'também só a presidência gera')
      naoMostra('Gerar código')
      assert.ok(!links().some((l) => l.includes('/acesso/conta/')))
    })

    it('enquanto a resposta não chega, o botão do código não aparece: quem dirige, só a presidência atende', async () => {
      let responder = () => {}
      const espera = new Promise<void>((pronto) => (responder = pronto))
      banco[`${RPC}/ligacoes_da_ficha`] = espera.then(() => ({ so_presidencia: true, ficha_impede: [], ligacoes: [] }))
      await abrir('DetalheMinistro', 'acesso')
      mostra('Login no sistema', 'Carregando…')
      naoMostra('Gerar código')
      responder()
      await andar()
      mostra('também só a presidência gera')
      naoMostra('Gerar código', 'Carregando…')
    })

    it('a ficha de quem foi desligado: o motivo no lugar da procura, sem procurar nem ligar', async () => {
      associado.situacao = 'desligado'
      banco[`${RPC}/ligacoes_da_ficha`] = { so_presidencia: false, ficha_impede: ['ficha_desligado'], ligacoes: [] }
      await abrir('DetalheMinistro', 'acesso')
      mostra('Já abriu uma conta no site?', 'Esta ficha é de quem foi desligado do COMEP.', 'a assembleia decide')
      naoMostra('Nenhuma conta achada', 'Achou', 'recebe conta')
      assert.equal(ultimo('contas_para_ligar'), undefined)
      // o de primeiro acesso também não sai: quem saiu volta pela assembleia (coordenação, 31/12/2026)
      mostra('Ainda sem login')
      naoMostra('Nunca abriu uma conta?', 'ficha antiga', 'Gerar código')
      tela.desmontar()
      // quem já tinha login continua com o código de nova senha: entra só para ver e baixar os próprios dados
      associado.tem_login = true
      await abrir('DetalheMinistro', 'acesso')
      assert.equal(tela.botoes('Gerar código para nova senha').length, 1)
      associado.tem_login = false
      tela.desmontar()
      associado.situacao = 'falecido'
      banco[`${RPC}/ligacoes_da_ficha`] = { so_presidencia: false, ficha_impede: ['ficha_falecido'], ligacoes: [] }
      await abrir('DetalheMinistro', 'acesso')
      mostra('Nenhuma conta se liga a ela.')
      naoMostra('Nunca abriu uma conta?', 'ficha antiga', 'Gerar código')
      tela.desmontar()
      // desligado com o código já mandado: só dá para desistir
      banco[`${RPC}/ligacoes_da_ficha`] = { so_presidencia: false, ficha_impede: ['ficha_desligado'], ligacoes: [ESPERANDO] }
      await abrir('DetalheMinistro', 'acesso')
      mostra('Esta ficha é de quem foi desligado do COMEP.', 'Desistir desta ligação')
      naoMostra('Gerar outro código', 'gere outro')
      tela.desmontar()
      banco[`${RPC}/preparar_ligacao`] = { situacao: 'impedida', motivos: ['ficha_desligado'] }
      await abrir('ConferirConta')
      mostra('Esta conta não pode ser ligada agora', 'Esta ficha é de quem foi desligado do COMEP.')
    })

    it('a procura que falha não tira o código de sempre, e avisa', async () => {
      banco[`${RPC}/ligacoes_da_ficha`] = new Error('falha de mentira')
      await abrir('DetalheMinistro', 'acesso')
      assert.equal(tela.botoes('Tentar de novo').length, 1)
      assert.equal(tela.botoes('Gerar código de primeiro acesso').length, 1)
    })
  })

  describe('13.14: conferir e mandar o código', () => {
    const GERAR = 'Ligar e gerar o código'
    const pronta = (corpo: Record<string, unknown>) =>
      corpo.p_confirmo_a_pessoa ? { situacao: 'pronta', codigo: CODIGO, expira_em: '2027-01-22T13:12:00Z' } : { situacao: 'confirmar', campos: ['nome_mae', 'telefone'], dados: DADOS, valores: VALORES }

    it('nada vem marcado; o botão só acende com cada dado diferente e a confirmação, e o código vai para o telefone da ficha', async () => {
      banco[`${RPC}/preparar_ligacao`] = pronta
      await abrir('ConferirConta')
      mostra('Depois que ele digitar o código, você pode anotar na ficha o que está só na conta. O CPF, peça a ele.')
      mostra('É a mesma pessoa?', 'Confira os 2 dados diferentes e confirme com João. Só depois o código sai.', '•••.456.789-••', 'O CPF e o e-mail não deu para conferir')
      assert.deepEqual(ultimo('preparar_ligacao'), { p_pessoa_id: 'p-1', p_conta_id: 'c-1', p_conferidas: [], p_confirmo_a_pessoa: false, p_em_maos: false })
      assert.ok(tela.botao(`${GERAR} · faltam 3 marcas`).props.disabled)
      await marcar(CONFIRMO)
      assert.ok(tela.botao(`${GERAR} · faltam 2 marcas`).props.disabled, 'a confirmação sozinha não basta')
      await marcar('Marque ao conferir')
      await marcar('Marque ao conferir')
      await tocar(GERAR)
      assert.deepEqual(ultimo('preparar_ligacao'), { p_pessoa_id: 'p-1', p_conta_id: 'c-1', p_conferidas: ['nome_mae', 'telefone'], p_confirmo_a_pessoa: true, p_em_maos: false })
      mostra('Mande o código para João', CODIGO, 'Vale até 22/01/2027', 'Não mande para o telefone da conta', '(94) 90000-1122')
      const [zap] = links().filter((l) => l.startsWith('https://wa.me/'))
      assert.ok(zap.startsWith('https://wa.me/5594900003344?'), zap)
      assert.ok(decodeURIComponent(zap).includes(mensagemDoCodigo(CODIGO, '2027-01-22T13:12:00Z')))
    })

    it('com tudo igual, a confirmação continua sendo pedida (P8)', async () => {
      const iguais = Object.fromEntries(Object.keys(DADOS).map((c) => [c, 'igual']))
      banco[`${RPC}/preparar_ligacao`] = { situacao: 'confirmar', campos: [], dados: iguais, valores: VALORES }
      await abrir('ConferirConta')
      assert.ok(tela.botao(`${GERAR} · falta confirmar`).props.disabled)
      naoMostra('não deu para conferir')
    })

    it('só o nome é igual: o aviso mais forte', async () => {
      banco[`${RPC}/preparar_ligacao`] = { situacao: 'confirmar', campos: [], dados: { ...DADOS, nome_mae: 'so_na_conta', nome_pai: 'vazio', telefone: 'so_no_cadastro' }, valores: VALORES }
      await abrir('ConferirConta')
      mostra('Só o nome é igual. Isso não prova que é João.', 'o CPF, os nomes da mãe e do pai, o telefone e o e-mail', 'Tem de ser joao@exemplo.invalid')
      assert.ok(tela.botao(`${GERAR} · falta confirmar`).props.disabled)
    })

    it('o CPF diferente: o aviso forte, e a marca dele é que manda o CPF como conferido (P3)', async () => {
      const dados = { ...DADOS, cpf: 'difere', nome_mae: 'igual', telefone: 'igual' }
      banco[`${RPC}/preparar_ligacao`] = (corpo: Record<string, unknown>) =>
        corpo.p_confirmo_a_pessoa ? pronta(corpo) : { situacao: 'confirmar', campos: ['cpf'], dados, valores: { ...VALORES, cpf: { ficha: '•••.222.333-••', conta: '•••.456.789-••' } } }
      await abrir('ConferirConta')
      mostra('O CPF é diferente. Quase sempre é outra pessoa.', '•••.222.333-••', 'corrija a ficha só depois que ele digitar o código')
      naoMostra('antes de ligar')
      assert.ok(tela.botao(`${GERAR} · falta o CPF`).props.disabled)
      await marcar(CONFIRMO_CPF)
      await tocar(GERAR)
      assert.deepEqual(ultimo('preparar_ligacao')?.p_conferidas, ['cpf'])
      mostra(CODIGO)
    })

    it('a ficha sem telefone: o código só sai em mãos, e sem o WhatsApp (P4)', async () => {
      associado.telefone = null
      banco[`${RPC}/preparar_ligacao`] = (corpo: Record<string, unknown>) =>
        corpo.p_confirmo_a_pessoa && !corpo.p_em_maos ? { situacao: 'em_maos' } : pronta(corpo)
      await abrir('ConferirConta')
      await marcar('Marque ao conferir')
      await marcar('Marque ao conferir')
      await marcar(CONFIRMO)
      await tocar(GERAR)
      mostra('Falta o telefone da ficha', 'A ficha de João está sem telefone.', 'Confira um documento com foto', 'Ele não prova que é João.')
      naoMostra(CODIGO)
      await tocar('Estou com João: gerar o código')
      assert.equal(ultimo('preparar_ligacao')?.p_em_maos, true)
      mostra(CODIGO)
      assert.ok(!links().some((l) => l.startsWith('https://wa.me/')))
    })

    it('o telefone antigo: a secretaria escolhe entregar em mãos, depois das mesmas marcas', async () => {
      banco[`${RPC}/preparar_ligacao`] = pronta
      await abrir('ConferirConta')
      const ANTIGO = 'O telefone da ficha é antigo: entregar em mãos'
      assert.equal(tela.botoes(ANTIGO).length, 0)
      await marcar('Marque ao conferir')
      await marcar('Marque ao conferir')
      await marcar(CONFIRMO)
      await tocar(ANTIGO)
      naoMostra(CODIGO)
      await tocar('Estou com João: gerar o código')
      assert.equal(ultimo('preparar_ligacao')?.p_em_maos, true)
      mostra(CODIGO)
    })

    it('um dado mudou no meio: as marcas caem, e a secretaria confere de novo', async () => {
      await abrir('ConferirConta')
      await marcar('Marque ao conferir')
      await marcar('Marque ao conferir')
      await marcar(CONFIRMO)
      await tocar(GERAR)
      mostra('Algum dado mudou')
      assert.ok(tela.botao(`${GERAR} · faltam 3 marcas`).props.disabled)
    })

    it('a conta que deixou de poder ser ligada, e a recusa do banco: a tela diz, sem código', async () => {
      banco[`${RPC}/preparar_ligacao`] = { situacao: 'impedida', motivos: ['pedido_na_assembleia'] }
      await abrir('ConferirConta')
      mostra('O pedido de associação está na pauta da assembleia.')
      tela.desmontar()
      banco[`${RPC}/preparar_ligacao`] = new Error('só a presidência liga a conta dela.')
      await abrir('ConferirConta')
      naoMostra('É a mesma pessoa?')
      assert.equal(tela.botoes('Tentar de novo').length, 1)
    })
  })

  describe('13.17: a linha do tempo, a desistência e o cadastro arquivado', () => {
    it('esperando: o prazo, o "Gerar outro código" e o "Desistir"; o de primeiro acesso não aparece', async () => {
      banco[`${RPC}/ligacoes_da_ficha`] = { so_presidencia: false, ficha_impede: [], ligacoes: [ESPERANDO] }
      await abrir('DetalheMinistro', 'acesso')
      mostra('A conta e o código', 'Esperando', 'Falta João digitar o código', 'Até ele digitar, a ficha e a conta continuam separadas.')
      assert.ok(links().includes('/ministros/p-1/acesso/conta/c-1') && links().includes('/ministros/p-1/acesso/desistir'))
      naoMostra('Gerar código de primeiro acesso')
    })

    it('desistir: manda a ligação que espera e volta para a ficha; se a pessoa já digitou, diz', async () => {
      banco[`${RPC}/ligacoes_da_ficha`] = { so_presidencia: false, ficha_impede: [], ligacoes: [ESPERANDO] }
      banco[`${RPC}/desistir_ligacao`] = { situacao: 'desistida' }
      await abrir('DesistirDaLigacao')
      mostra('Desistir de ligar esta conta?', 'Rute Fictícia, em 15/01/2027')
      await tocar('Sim, desistir')
      assert.deepEqual(ultimo('desistir_ligacao'), { p_ligacao_id: 'l-1' })
      assert.equal(m.endereco.foi?.at(-1)?.para, '/ministros/p-1/acesso')
      tela.desmontar()
      m.endereco.foi = []
      banco[`${RPC}/desistir_ligacao`] = { situacao: 'usada' }
      await abrir('DesistirDaLigacao')
      await tocar('Sim, desistir')
      mostra('João já digitou o código')
      assert.deepEqual(m.endereco.foi, [])
    })

    it('sem ligação esperando, a página de desistir não tem o botão', async () => {
      banco[`${RPC}/ligacoes_da_ficha`] = { so_presidencia: false, ficha_impede: [], ligacoes: [LIGADA] }
      await abrir('DesistirDaLigacao')
      naoMostra('Sim, desistir')
    })

    it('ligada: a linha do tempo, o código de nova senha e o "Ver o cadastro arquivado", que é só de consulta', async () => {
      associado.tem_login = true
      banco[`${RPC}/ligacoes_da_ficha`] = { so_presidencia: false, ficha_impede: [], ligacoes: [LIGADA] }
      await abrir('DetalheMinistro', 'acesso')
      mostra('Ligada', 'João digitou o código', 'Arquivado nesta ligação', 'O cadastro que nasceu com a conta e o pedido de associação. Nada foi apagado.')
      assert.ok(links().includes('/ministros/p-1/acesso/arquivado'))
      assert.equal(tela.botoes('Gerar código para nova senha').length, 1)
      tela.desmontar()
      banco[`${RPC}/cadastro_arquivado`] = {
        ficha: { nome: 'João Batista Fictício', numero: 63 }, aberto_em: '2027-01-10T12:00:00Z', arquivado_em: '2027-01-16T22:41:00Z',
        dados: { nome: 'João Batista Fictício', cpf: '•••.456.789-••', nome_mae: 'Maria B. Fictícia', nome_pai: null, telefone: '94900001122', email: 'joao@exemplo.invalid' },
        pedido: { id: 'ped-1', situacao: 'desistiu', enviado_em: '2027-01-10T13:00:00Z', decisao_em: '2027-01-16T22:41:00Z' }, tem_foto: true, tem_documento: true, termo_em: '2027-01-10T12:00:00Z',
      }
      await abrir('CadastroArquivado')
      mostra('Só para consulta.', 'nº 0063', '•••.456.789-••', 'encerrado em 16/01/2027 como desistência', 'A foto e o documento do título que ele mandou.', 'aceito em 10/01/2027')
      assert.equal(tela.achar((n) => ['input', 'button', 'form'].includes(String(n.tipo))).length, 0)
    })

    it('ligada, sem pedido de associação: o arquivado não fala dele', async () => {
      associado.tem_login = true
      banco[`${RPC}/ligacoes_da_ficha`] = { so_presidencia: false, ficha_impede: [], ligacoes: [{ ...LIGADA, tem_pedido: false }] }
      await abrir('DetalheMinistro', 'acesso')
      mostra('O cadastro que nasceu com a conta. Nada foi apagado.')
      naoMostra('pedido de associação')
    })

    it('quem tem login e nunca foi ligado vê a aba como antes', async () => {
      associado.tem_login = true
      await abrir('DetalheMinistro', 'acesso')
      naoMostra('A conta e o código', 'Já abriu uma conta no site?')
      mostra('Tem acesso', 'Perfis de acesso')
    })
  })

  describe('13.15 e 13.16: a pessoa', () => {
    const digitar = async (texto: string) => {
      tela.escrever(tela.campo('O seu código'), texto)
      await andar()
    }
    const usar = async (resposta: unknown) => {
      banco[`${RPC}/usar_codigo_ligado`] = resposta
      await abrir('TenhoUmCodigo')
      await digitar(CODIGO)
      await tocar('Usar o código')
    }
    beforeEach(() => entrar([], 'p-conta'))

    it('os traços entram sozinhos, o botão só acende com 12, e o "Colar" tira o código da mensagem', async () => {
      await abrir('TenhoUmCodigo')
      mostra('Digite o código da secretaria, e esta conta passa a abrir a sua ficha.', 'Onde está o código?')
      await digitar('k7pm2q')
      assert.equal(tela.campo('O seu código').props.value, 'K7PM-2Q')
      assert.ok(tela.botao('Usar o código').props.disabled)
      mostra('••-••••') // o lugar do que falta
      colado = mensagemDoCodigo(CODIGO, '2027-01-22T13:12:00Z')
      await tocar('Colar o código')
      assert.equal(tela.campo('O seu código').props.value, CODIGO)
      assert.ok(!tela.botao('Usar o código').props.disabled)
      colado = null
      await tocar('Colar o código')
      mostra('Não deu para colar')
      assert.equal(tela.campo('O seu código').props.value, CODIGO, 'o que já estava escrito fica')
    })

    it('código errado: a mesma resposta sempre, e pode tentar de novo', async () => {
      await usar({ situacao: 'invalido' })
      mostra('Este código não vale.', 'peça outro à secretaria', 'Depois de 5 erros, é preciso esperar 15 minutos.')
      assert.ok(!tela.botao('Usar o código').props.disabled)
      await digitar('K7PM')
      naoMostra('Este código não vale.')
    })

    it('cinco erros: o campo e o botão param, com o WhatsApp do COMEP', async () => {
      await usar({ situacao: 'espera' })
      mostra('Você errou o código 5 vezes.', 'Espere 15 minutos', 'Só o código fica parado.')
      assert.ok(tela.botao('Usar o código').props.disabled && tela.campo('O seu código').props.disabled)
      assert.ok(links().some((l) => l.startsWith('https://wa.me/5594900009999')))
    })

    it('certo, mas algum dado mudou: fale com a secretaria, com a mensagem escrita; nada muda na conta', async () => {
      await usar({ situacao: 'conferir', pedido: true, ficha_fora: false })
      mostra('O código está certo, mas falta a secretaria conferir.', '"Sou João Batista Fictício. Usei o código, e o sistema pediu para a secretaria conferir de novo."', 'O seu pedido de associação continua como estava.')
      assert.ok(links().some((l) => l.startsWith('https://wa.me/5594900009999') && decodeURIComponent(l).includes('Usei o código')))
      assert.equal(recarregou, 0)
      tela.desmontar()
      await usar({ situacao: 'conferir', pedido: false, ficha_fora: false })
      naoMostra('O seu pedido de associação')
    })

    it('certo, mas a ficha não está mais ativa: o motivo, e o pedido continua', async () => {
      await usar({ situacao: 'conferir', pedido: true, ficha_fora: true })
      mostra('O código está certo, mas a sua ficha não está ativa no COMEP.', 'O seu pedido de associação continua como estava.')
      mostra('"Sou João Batista Fictício. Usei o código, e o sistema disse que a minha ficha não está ativa."')
      naoMostra('Algum dado mudou', 'manda outro')
      assert.equal(recarregou, 0)
    })

    it('ligada: vai para o Início com a resposta e busca o cadastro de novo', async () => {
      await usar({ situacao: 'ligada', pessoa_id: 'p-1', nome: 'João Batista Fictício', numero: 63, pedido: true })
      assert.equal(recarregou, 1)
      assert.equal(m.endereco.foi?.at(-1)?.para, '/painel')
      const estado = m.endereco.foi?.at(-1)?.estado
      tela.desmontar()
      m.endereco.estado = estado
      // enquanto o cadastro novo não chega, nada do antigo aparece
      await abrir('Inicio')
      naoMostra('O seu pedido de associação', 'Pronto')
      tela.desmontar()
      entrar(['ministro'], 'p-1')
      await abrir('Inicio')
      mostra('Pronto, João! Esta conta agora abre a sua ficha, nº 0063.', 'O que mudou', 'O pedido de associação que estava em análise foi encerrado.', 'a conta saiu dos outros aparelhos')
      tela.desmontar()
      // outra pessoa, no mesmo endereço: nada do aviso
      entrar(['ministro'], 'p-outra')
      await abrir('Inicio')
      naoMostra('Pronto')
    })

    it('sem internet: a mensagem, e o código continua escrito', async () => {
      await usar(new Error('falha de mentira'))
      assert.equal(tela.campo('O seu código').props.value, CODIGO)
      assert.equal(tela.achar((n) => n.props.role === 'alert').length, 1)
    })

    it('quem já é associado não usa o campo', async () => {
      entrar(['ministro'], 'p-1')
      await abrir('TenhoUmCodigo')
      naoMostra('Usar o código')
      mostra('Esta conta já abre a sua ficha')
    })

    it('a porta: no Início e em Meu perfil, só para quem ainda não tem ficha (P5)', async () => {
      associado = {}
      banco['/rest/v1/pessoas'] = [{ id: 'p-conta', nome: 'João Batista Fictício', telefone: '94900001122', foto_caminho: null, cpf: null, nome_mae: null, nome_pai: null }]
      await abrir('Inicio')
      mostra('Já é associado do COMEP?', 'esta conta passa a abrir a sua ficha')
      assert.ok(links().includes('/tenho-um-codigo'))
      tela.desmontar()
      await abrir('MeuPerfil')
      mostra('Você ainda não é associado', 'Já é associado, e a sua ficha não aparece aqui?')
      assert.ok(links().includes('/tenho-um-codigo') && links().includes('/meu-pedido'))
      naoMostra('Salvar meus dados')
      await tocar('Mudar os meus dados')
      assert.equal(tela.botoes('Salvar meus dados').length, 1)
      tela.desmontar()
      associado = { id: 'a-1', pessoa_id: 'p-1', numero_registro: 63, situacao: 'ativo', nome: 'João Batista Fictício', tem_login: true }
      entrar(['ministro'], 'p-1')
      for (const qual of ['Inicio', 'MeuPerfil'] as const) {
        await abrir(qual)
        naoMostra('Já é associado')
        assert.ok(!links().includes('/tenho-um-codigo'), qual)
        tela.desmontar()
      }
      await abrir('MeuPerfil')
    })
  })
})
