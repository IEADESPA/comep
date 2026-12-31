// As telas da digital (#99, tela 23.10): desligada no banco, nenhuma muda; ligada, o portão, a Segurança e os Perfis de
// acesso dizem o que foi aprovado. O teste monta as telas e o cliente de verdade, com um servidor e um React de mentira.
// Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { cadastrarDigital, MinhaDigital } from '../../src/dados/digital.ts'
import type { cliente } from '../../src/dados/cliente.ts'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Modulo = {
  PortaoDaDigitalRota: ComponentType
  TelaDaDigital: ComponentType<{ digital: MinhaDigital; portao: string; aoAdiar: () => void }>
  MinhaSeguranca: ComponentType<{ trocarSenha: null }>
  Acessos: ComponentType
  AbaAcesso: ComponentType<{ ficha: { associado: object }; naDiretoria: boolean }>
  Entrar: ComponentType
  cadastrarDigital: typeof cadastrarDigital
  cliente: typeof cliente
  ContextoSessao: { valor: ValorSessao | null }
  endereco: { foi?: { para: unknown }[] }
  montarTela: typeof montarTela
}

const ligada = { ligada: true, prazo_ate: '2027-02-14', dias: 30, venceu: false, obrigatoria: true, confirmada: false, perfis: ['secretaria'], aparelhos: [] } satisfies MinhaDigital
/** Até quando vão os dois perfis da lista (#102): o de Rute (l1) e o de Lucas (l2). */
const prazos = (rute: object, lucas: object) => ({
  hoje: '2027-01-15',
  marcar_ate: '2027-01-31',
  fim_do_mandato: '2027-05-01',
  data_maxima: '2027-05-01',
  sem_data_ate: '2027-05-01',
  sem_data_no_mandato: true,
  perfis: [
    { id: 'l1', pessoa_id: 'p1', nome: 'Rute Fictícia', perfil: 'secretaria', nao_sai: false, guardada: false, deixou: null, ...rute },
    { id: 'l2', pessoa_id: 'p2', nome: 'Lucas Inventado', perfil: 'tesouraria', nao_sai: false, guardada: false, deixou: null, ...lucas },
  ],
})
const aparelho = { id: 'd1', aparelho: 'Celular · Chrome', cadastrada_em: '2027-01-15T12:00:00Z', usada_em: null }

describe('a digital nas telas (#99)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela> | null = null
  let pedidos: string[]
  let respostas: Record<string, unknown>
  let recargas: number
  let larga: boolean
  const fetchDeVerdade = globalThis.fetch
  const janela = { location: { hash: '' }, matchMedia: () => ({ matches: larga, addEventListener() {}, removeEventListener() {} }), addEventListener() {}, removeEventListener() {}, setTimeout, clearTimeout }

  before(async () => {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: janela })
    globalThis.fetch = (async (endereco: RequestInfo | URL) => {
      const caminho = new URL(String(endereco)).pathname.split('/').at(-1)!
      pedidos.push(caminho)
      const r = respostas[caminho] ?? null
      const falhou = r instanceof Error
      return new Response(JSON.stringify(falhou ? { code: 'P0001', message: r.message } : r), { status: falhou ? 400 : 200, headers: { 'content-type': 'application/json' } })
    }) as typeof fetch
    m = await montar<Modulo>(
      'digital-telas',
      `export { PortaoDaDigitalRota, TelaDaDigital } from './src/telas/acesso/Digital'
       export { MinhaSeguranca } from './src/telas/privacidade/Privacidade'
       export { Acessos } from './src/telas/administracao/Acessos'
       export { AbaAcesso } from './src/telas/ministros/AcessoDoMinistro'
       export { Entrar } from './src/telas/Entrar'
       export { cadastrarDigital } from './src/dados/digital'
       export { cliente } from './src/dados/cliente'
       export { ContextoSessao } from './src/estado/contexto'
       export { endereco } from 'react-router'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/abaDeMentira.ts' },
    )
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
    Reflect.deleteProperty(globalThis, 'window')
  })
  beforeEach(() => {
    pedidos = []
    recargas = 0
    larga = true
    respostas = {
      perfis_acesso: [
        { id: 'l1', perfil: 'secretaria', criado_em: '2026-12-01T12:00:00Z', criado_por: null, pessoas: { id: 'p1', nome: 'Rute Fictícia', associados: [{ situacao: 'ativo' }] } },
        { id: 'l2', perfil: 'tesouraria', criado_em: '2026-12-01T12:00:00Z', criado_por: null, pessoas: { id: 'p2', nome: 'Lucas Inventado', associados: [{ situacao: 'ativo' }] } },
      ],
      situacao_das_digitais: [
        { pessoa_id: 'p1', cadastrada: true, obrigatoria: true, posso_liberar: true },
        { pessoa_id: 'p2', cadastrada: false, obrigatoria: true, posso_liberar: false },
      ],
      prazos_dos_perfis: prazos({ valido_ate: '2027-01-22' }, { valido_ate: null }),
    }
  })
  afterEach(() => {
    tela?.desmontar()
    tela = null
  })

  const andar = async () => {
    for (let i = 0; i < 40; i++) await new Promise<void>((pronto) => setImmediate(pronto))
  }
  async function abrir(digital: MinhaDigital | undefined, desenho: ReturnType<typeof h>) {
    m.ContextoSessao.valor = {
      estado: { situacao: 'logado', sessao: { usuarioId: 'u-ficticio', email: 'a@exemplo.invalido' }, conta: { tipo: 'ok', conta: { pessoaId: 'p-eu', nome: 'Paulo Fictício', perfis: ['presidencia'], igrejasEmQueSouParte: [], digital } } },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => void recargas++,
    }
    tela = m.montarTela(desenho)
    await andar()
    return tela.texto().replace(/\s+/g, ' ')
  }
  const portao = (d: MinhaDigital, qual: string, aoAdiar = () => {}) => abrir(d, h(m.TelaDaDigital, { digital: d, portao: qual, aoAdiar }))

  it('o portão: abre desligado e para quem não precisa; "Entrar só como ministro" abre o sistema', async () => {
    const rota = () => h(m.PortaoDaDigitalRota)
    for (const d of [undefined, { ligada: false } as const, { ...ligada, obrigatoria: false }, { ...ligada, confirmada: true, venceu: true }]) {
      assert.match(await abrir(d, rota()), /o sistema aberto/)
      tela!.desmontar()
    }
    assert.doesNotMatch(await abrir({ ...ligada, venceu: true, dias: 0 }, rota()), /o sistema aberto/)
    tela!.tocar(tela!.botao('Entrar só como ministro'))
    await andar()
    assert.match(tela!.texto(), /o sistema aberto/)
  })

  it('o convite, no prazo: o prazo, os dias e o "Agora não"', async () => {
    let adiou = 0
    const texto = await portao(ligada, 'convite', () => adiou++)
    for (const t of ['Perfil: Secretaria', 'Cadastre a sua digital', 'Até 14/02/2027 , você ainda entra só com a senha. Faltam 30 dias.', 'A sua digital não sai do aparelho'])
      assert.ok(texto.replaceAll(' ,', ',').includes(t.replaceAll(' ,', ',')), `${t} em: ${texto}`)
    tela!.tocar(tela!.botao('Agora não'))
    assert.equal(adiou, 1)
  })

  it('o prazo terminado: entra só como ministro, e o perfil não foi tirado', async () => {
    const texto = await portao({ ...ligada, venceu: true, dias: 0 }, 'prazo')
    for (const t of ['Falta a sua digital', 'O prazo terminou em 14/02/2027', 'sem a Secretaria', 'Entrar só como ministro', 'O seu perfil não foi tirado:', 'a Secretaria volta na hora'])
      assert.ok(texto.includes(t), `${t} em: ${texto}`)
  })

  it('a confirmação, de quem entrou com a senha: a frase aprovada e com quem falar quando perde o celular', async () => {
    for (const [perfil, quem] of [['presidente_igreja', 'a secretaria'], ['secretaria', 'a presidência'], ['tesouraria', 'a presidência'], ['presidencia', 'outra pessoa da presidência']] as const) {
      const texto = await portao({ ...ligada, venceu: true, dias: 0, perfis: [perfil], aparelhos: [aparelho] }, 'confirmar')
      for (const t of ['Confirme que é você', 'Você entrou com a senha. Confirme com a digital ou o rosto.', `Fale com ${quem} : ela libera um cadastro novo.`])
        assert.ok(texto.replaceAll(' :', ':').includes(t.replaceAll(' :', ':')), `${t} em: ${texto}`)
      assert.ok(!texto.includes('primeira vez') && !/confiar|aplicativo/i.test(texto), texto)
      tela!.desmontar()
    }
  })

  it('o aparelho não confirmou: o erro aparece, a conta não é lida de novo e o botão volta', async () => {
    await portao(ligada, 'convite')
    m.cliente().auth.registerPasskey = (async () => ({ data: null, error: Object.assign(new Error('x'), { code: 'ERROR_CEREMONY_ABORTED' }) })) as never
    tela!.tocar(tela!.botao('Cadastrar a digital ou o rosto'))
    await andar()
    assert.match(tela!.texto(), /não confirmou a digital/)
    assert.ok(!pedidos.includes('cadastrar_digital'))
    assert.equal(recargas, 0)
    assert.ok(tela!.botao('Cadastrar a digital ou o rosto'))
  })

  it('cadastrou: o banco recebe a chave do aparelho e a conta é lida de novo', async () => {
    await portao(ligada, 'convite')
    m.cliente().auth.registerPasskey = (async () => ({ data: { id: 'k1' }, error: null })) as never
    tela!.tocar(tela!.botao('Cadastrar a digital ou o rosto'))
    await andar()
    assert.deepEqual(pedidos.filter((p) => p.includes('digital')), ['preparar_digital', 'cadastrar_digital'])
    assert.equal(recargas, 1)
  })

  it('o banco recusou antes: o aparelho nem pede a digital', async () => {
    let pediu = 0
    m.cliente().auth.registerPasskey = (async () => (pediu++, { data: null, error: null })) as never
    respostas.preparar_digital = new Error('Você já tem a digital cadastrada: confirme com ela antes de cadastrar em outro aparelho.')
    assert.match((await m.cadastrarDigital('Celular · Chrome')).erro ?? '', /Você já tem a digital cadastrada/)
    assert.equal(pediu, 0)
  })

  it('Segurança: desligada, o "Em breve"; ligada, os aparelhos, e o "Tirar" só na sessão confirmada', async () => {
    assert.match(await abrir({ ligada: false }, h(m.MinhaSeguranca, { trocarSenha: null })), /Em breve/)
    tela!.desmontar()
    assert.match(await abrir(undefined, h(m.MinhaSeguranca, { trocarSenha: null })), /Em breve/)
    tela!.desmontar()
    const soSenha = await abrir({ ...ligada, aparelhos: [aparelho] }, h(m.MinhaSeguranca, { trocarSenha: null }))
    assert.ok(!soSenha.includes('Em breve') && !soSenha.includes('Tirar') && !soSenha.includes('Cadastrar em outro aparelho'), soSenha)
    assert.ok(soSenha.includes('Confirmar com a digital ou o rosto'), soSenha)
    tela!.desmontar()
    const confirmada = await abrir({ ...ligada, confirmada: true, aparelhos: [aparelho] }, h(m.MinhaSeguranca, { trocarSenha: null }))
    for (const t of ['Obrigatória para o seu perfil: Secretaria.', 'cadastrada em 15/01/2027', 'Tirar', 'Cadastrar em outro aparelho', 'Cadastre em dois aparelhos']) assert.ok(confirmada.includes(t), `${t} em: ${confirmada}`)
  })

  it('Segurança: tirar a única digital avisa antes de confirmar; com duas, não', async () => {
    const AVISO = 'Esta é a sua única digital. Se você tirar, cadastre outra em seguida, entrando com o e-mail e a senha.'
    const SO_MINISTRO = 'Depois do prazo, sem a digital, você entra só como ministro.'
    const tocarEmTirar = async (d: MinhaDigital) => {
      const antes = await abrir(d, h(m.MinhaSeguranca, { trocarSenha: null }))
      assert.ok(!antes.includes('única digital'), antes)
      tela!.tocar(tela!.achar((n) => n.tipo === 'button' && n.filhos.join('') === 'Tirar')[0])
      await andar()
      const texto = tela!.texto().replace(/\s+/g, ' ')
      assert.ok(texto.includes('Confirmar — tirar') && !pedidos.includes('tirar_digital'), texto)
      return texto
    }
    const confirmada = { ...ligada, confirmada: true, aparelhos: [aparelho] }
    assert.ok((await tocarEmTirar(confirmada)).includes(`${AVISO} ${SO_MINISTRO}`))
    // quem usa o leitor de tela ouve o aviso: o foco começa no "Não", que aponta para ele
    const [aviso] = tela!.achar((n) => n.tipo === 'p' && n.props.className === 'confirmar-aviso')
    assert.equal(tela!.botao('Não').props['aria-describedby'], aviso.props.id)
    tela!.desmontar()
    const doMinistro = await tocarEmTirar({ ...confirmada, obrigatoria: false, perfis: [] })
    assert.ok(doMinistro.includes(AVISO) && !doMinistro.includes(SO_MINISTRO), doMinistro)
    tela!.desmontar()
    assert.ok(!(await tocarEmTirar({ ...confirmada, aparelhos: [aparelho, { ...aparelho, id: 'd2' }] })).includes('única digital'))
  })

  it('Segurança: o desenho de "Este computador" só muda com a digital ligada', async () => {
    const icone = async (digital: MinhaDigital) => {
      await abrir(digital, h(m.MinhaSeguranca, { trocarSenha: null }))
      const [linha] = tela!.achar((n) => n.props.className === 'aparelho-linha')
      const desenho = tela!.achar((n) => n.tipo === 'svg').filter((n) => n.lugar.startsWith(linha.lugar)).map((n) => JSON.stringify(n.filhos))
      tela!.desmontar()
      assert.equal(desenho.length, 1)
      return desenho[0]
    }
    const [desligada, comEla] = [await icone({ ligada: false }), await icone(ligada)]
    assert.ok(desligada.includes('M11 18h2'), desligada)
    assert.notEqual(desligada, comEla)
  })

  it('Perfis de acesso, desligada: a tela de hoje, sem perguntar das digitais', async () => {
    const texto = await abrir({ ligada: false }, h(m.Acessos))
    for (const t of ['Quem deu', 'Todo perfil tem data', '1 perfil ainda está sem data: Lucas Inventado', 'até 22/01/2027', 'vence em 7 dias']) assert.ok(texto.includes(t), `${t} em: ${texto}`)
    assert.ok(!texto.includes('A digital') && !texto.includes('Perdeu o celular?'), texto)
    assert.deepEqual(acoes(), [
      'Mudar a data do perfil Secretaria de Rute Fictícia',
      'Tirar o perfil Secretaria de Rute Fictícia',
      'Mudar a data do perfil Tesouraria de Lucas Inventado',
      'Tirar o perfil Tesouraria de Lucas Inventado',
    ])
    assert.ok(!pedidos.includes('situacao_das_digitais'))
  })

  /** Os botões das linhas, pelo nome que o leitor de tela diz. */
  const acoes = () => tela!.achar((n) => n.tipo === 'button' && n.props.className === 'linha-perfil-tirar').map((b) => b.props['aria-label'])
  const tocar = async (nome: string) => {
    tela!.tocar(tela!.achar((n) => n.tipo === 'button' && n.props['aria-label'] === nome)[0])
    await andar()
  }

  it('Perfis de acesso, ligada, no computador: a digital e a data (#102) na mesma linha, com todos os botões', async () => {
    const texto = await abrir({ ...ligada, confirmada: true }, h(m.Acessos))
    for (const t of ['1 perfil ainda está sem data', '1 de 2 ainda sem a digital.', 'até 22/01/2027', 'vence em 7 dias', 'marque a data']) assert.ok(texto.includes(t), `${t} em: ${texto}`)
    assert.deepEqual(acoes(), [
      'Perdeu o celular? Liberar a digital de Rute Fictícia',
      'Mudar a data do perfil Secretaria de Rute Fictícia',
      'Tirar o perfil Secretaria de Rute Fictícia',
      'Mudar a data do perfil Tesouraria de Lucas Inventado',
      'Tirar o perfil Tesouraria de Lucas Inventado',
    ])
    await tocar('Perdeu o celular? Liberar a digital de Rute Fictícia')
    assert.match(tela!.texto(), /Liberar um cadastro novo da digital para Rute Fictícia\?/)
  })

  it('Perfis de acesso, ligada, no celular: um toque só por linha, e a pessoa escolhe a data, o "Tirar" ou o celular perdido', async () => {
    larga = false
    const confirmada = { ...ligada, confirmada: true }
    const texto = await abrir(confirmada, h(m.Acessos))
    assert.ok(texto.includes('Toque na pessoa para mudar a data, tirar o perfil ou liberar um cadastro novo da digital.'), texto)
    assert.deepEqual(acoes(), ['Mexer no acesso de Rute Fictícia', 'Mudar a data do perfil Tesouraria de Lucas Inventado'])
    const escolher = async (botao: string) => {
      await tocar('Mexer no acesso de Rute Fictícia')
      tela!.tocar(tela!.botao(botao))
      await andar()
      assert.equal(tela!.achar((n) => n.props.id === 'mexer-perfil-titulo').length, 0, 'a escolha se fecha')
    }
    m.endereco.foi = []
    await escolher('Mudar a data')
    assert.deepEqual(m.endereco.foi.map((f) => f.para), [{ search: '?perfil=l1' }])
    delete m.endereco.foi
    await escolher('Tirar o perfil Secretaria')
    assert.match(tela!.texto(), /Tirar o perfil Secretaria de Rute Fictícia\?/)
    tela!.desmontar()
    await abrir(confirmada, h(m.Acessos))
    await escolher('Perdeu o celular?')
    assert.match(tela!.texto(), /Liberar um cadastro novo da digital para Rute Fictícia\?/)
  })

  it('Perfis de acesso, ligada, no celular: de quem deixou o cargo, "Rever"; a Presidência guardada só se tira', async () => {
    larga = false
    for (const [prazo, tem, naoTem] of [
      [{ valido_ate: '2027-01-17', deixou: { cargo: '1ª secretária', em: '2027-01-10' } }, 'Rever o perfil Secretaria', ['Mudar a data', 'Tirar o perfil Secretaria']],
      [{ valido_ate: '2027-01-10', guardada: true }, 'Tirar o perfil Secretaria', ['Mudar a data', 'Rever o perfil Secretaria']],
    ] as const) {
      respostas.prazos_dos_perfis = prazos(prazo, { valido_ate: null })
      await abrir({ ...ligada, confirmada: true }, h(m.Acessos))
      await tocar('Mexer no acesso de Rute Fictícia')
      const botoes = tela!.achar((n) => n.tipo === 'button' && n.props.className === 'botao botao-secundario').map((b) => b.filhos.join(''))
      assert.ok(botoes.includes(tem) && botoes.includes('Perdeu o celular?') && !naoTem.some((n) => botoes.includes(n)), botoes.join(' | '))
      tela!.desmontar()
    }
  })

  it('Perfis de acesso, ligada: a faixa, quem falta e o "Perdeu o celular?" só de quem dá para liberar', async () => {
    const texto = await abrir({ ...ligada, confirmada: true }, h(m.Acessos))
    for (const t of ['1 de 2 ainda sem a digital.', 'O prazo vai até 14/02/2027.', 'Cadastrada', 'Falta', 'fica na ficha do ministro']) assert.ok(texto.includes(t), `${t} em: ${texto}`)
    assert.ok(!texto.includes('Quem deu'), texto)
    const liberar = tela!.achar((n) => n.tipo === 'button' && String(n.props['aria-label']).startsWith('Perdeu o celular?'))
    assert.deepEqual(liberar.map((b) => b.props['aria-label']), ['Perdeu o celular? Liberar a digital de Rute Fictícia'])
  })

  it('a ficha: "Perdeu o celular?" só para quem pode liberar; os outros leem que é com a presidência', async () => {
    respostas.ligacoes_da_ficha = { so_presidencia: false, ficha_impede: [], ligacoes: [] }
    const ficha = { associado: { pessoa_id: 'p2', nome: 'Lucas Inventado', tem_login: true, telefone: null, email: 'b@exemplo.invalido', pastor_presidente: false } }
    const SO_A_PRESIDENCIA = 'Perdeu o celular? A digital desta pessoa, só a presidência libera.'
    for (const posso of [true, false]) {
      respostas.situacao_das_digitais = [{ pessoa_id: 'p2', cadastrada: true, obrigatoria: true, posso_liberar: posso }]
      const texto = await abrir({ ...ligada, confirmada: true }, h(m.AbaAcesso, { ficha, naDiretoria: false }))
      assert.equal(texto.includes(SO_A_PRESIDENCIA), !posso, texto)
      assert.equal(tela!.achar((n) => n.tipo === 'button' && n.filhos.join('') === 'Perdeu o celular?').length, posso ? 1 : 0)
      tela!.desmontar()
    }
  })

  it('Entrar: o botão da digital só com ela ligada no banco', async () => {
    const deslogado = () => {
      m.ContextoSessao.valor = { estado: { situacao: 'deslogado' }, sair: async () => {}, saindo: false, recarregarConta: () => {} }
    }
    for (const [resposta, aparece] of [[true, true], [false, false], [new Error('sem a função'), false]] as const) {
      respostas.digital_ligada = resposta
      deslogado()
      tela = m.montarTela(h(m.Entrar))
      await andar()
      assert.equal(tela.texto().includes('Entrar com a digital ou o rosto'), aparece)
      tela.desmontar()
    }
  })
})
