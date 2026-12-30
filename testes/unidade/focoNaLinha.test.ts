// O foco do teclado na confirmação feita na própria linha (issue #259, 30/12/2026): o "Confirmar" sai da tela ao ser tocado, e
// o botão que abriu a pergunta volta desligado, enquanto o sistema responde; o foco ia para o começo da página. Agora, se o
// banco recusa e a pessoa está no teclado, ele vai para o botão que abriu a pergunta, com as mesmas regras da #258: nunca
// depois do que deu certo, com o mouse ou o toque, nem atrás de quem já saiu dali. O teste monta as telas de verdade com um
// servidor que recusa e um React de mentira (apoio/reactDeMentira.ts). Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { after, afterEach, before, beforeEach, describe, it } from 'node:test'
import { createElement as h, type ComponentType } from 'react'
import type { ValorSessao } from '../../src/estado/contexto.ts'
import { hojeIso } from '../../src/utilitarios/formatos.ts'
import { montar } from './apoio/montar.ts'
import type { montarTela } from './apoio/reactDeMentira.ts'

type Tela = ComponentType<Record<string, unknown>>
type Modulo = Record<
  'Linha' | 'MuralDeAvisos' | 'DetalheComissao' | 'DetalheEvento' | 'OrcamentoPorCategoria' | 'PlanoAnual' | 'Denominacoes' | 'FiliaisDaIgreja' | 'DetalheEmprestimo' | 'CredencialDe' | 'ValidadeEVerso',
  Tela
> & { montarTela: typeof montarTela; ContextoSessao: { valor: ValorSessao | null } }

const hoje = hojeIso()
const agora = `${hoje}T12:00:00Z`
const inscricao = (dados: object) => ({ id: 'n1', evento_id: '', numero: 1, nome: 'Pr. Fictício', telefone: null, igreja: null, pessoa_id: null, situacao: 'confirmada', valor: 0, pago_em: null, criado_em: agora, ...dados })
const orcamento = (dados: object) => ({ id: 'o1', exercicio: 2026, plano_trabalho: null, aprovado_em_assembleia: null, ata: null, enviado_em: null, enviado_por: null, encontro: null, itens: [], atividades: [], ...dados })

/** O que o servidor de mentira devolve; o endereço de mentira não traz o id, que fica em branco. */
const LEITURAS: Record<string, unknown> = {
  avisos: [{ id: 'a1', titulo: 'Aviso fictício', texto: 'Texto', no_site: false, fixado: false, valido_ate: null, criado_em: agora }],
  comissoes: { id: '', nome: 'Comissão Fictícia', tipo: 'permanente', area: null, finalidade: null, inicio: '2026-01-01', fim: null, encerrada_em: null, motivo_encerramento: null },
  vw_comissao_membros: [{ id: 'm1', comissao_id: '', pessoa_id: 'p-outra', nome: 'Pr. Fictício', coordenador: true, desde: '2026-01-01', ate: null }],
  comissao_registros: [{ id: 'r1', tipo: 'reuniao', data: hoje, titulo: 'Reunião fictícia', texto: null, autor_id: null }],
  eventos: { id: '', tipo: 'evento', titulo: 'Evento fictício', situacao: 'publicado', inicio: '2027-01-10T19:00:00Z', fim: null, inscricao: true, orcamento: null },
  'rpc/financas_do_evento': { receitas: 0, despesas: 0, aguardando: 0 },
  'rpc/resumo_exercicio': { entradas: [], saidas: [], total_entradas: 0, total_saidas: 0 },
  denominacoes: [{ id: 'd1', nome: 'Denominação Fictícia', sigla: null, tradicao: null }],
  igreja_filiais: [{ id: 'f1', igreja_id: 'i1', tipo: 'congregacao', nome: 'Congregação Fictícia', bairro_id: null, responsavel_id: null, latitude: null, longitude: null, bairro: null }],
  emprestimos: { id: '', igreja_id: 'i1', evento_id: null, solicitante_id: 'p-ficticia', retirada: '2027-01-10', devolucao: '2027-01-12', finalidade: 'Culto', situacao: 'aprovado', criado_em: agora, igreja: { nome: 'Igreja Fictícia' }, evento: null, solicitante: { nome: 'Pr. Fictício' }, itens: [] },
  'rpc/dados_credenciais': { fim_mandato: '2027-04-30', texto_verso: '', credenciais: [{ pessoa_id: 'p-ficticia', codigo: 'c0digo', nome: 'Pr. Fictício', numero_registro: 1, valida_ate: '2027-04-30', em_dia: true, jubilado: false, pendencias: [] }] },
  config_credencial: { fim_mandato: '2027-04-30', texto_verso: '' },
}
/** Só estas gravam, e o banco recusa todas. */
const GRAVAM = /^rpc\/(arquivar_aviso|retirar_membro_comissao|arquivar_registro_comissao|cancelar_inscricao|voltar_orcamento|arquivar_atividade_plano|arquivar_filial|cancelar_emprestimo|substituir_credencial|registrar_novo_mandato)$/

const PLANO = { perfis: ['presidencia', 'tesouraria'], concluir: (r: { erro: string | null }) => r.erro === null }
/** As 13 confirmações da issue: a tela, o botão que abre a pergunta e o que confirma. */
const LUGARES: { onde: string; tela: keyof Modulo; props?: object; leituras?: object; abre: string; confirma: string }[] = [
  { onde: 'Mural, tirar o aviso', tela: 'MuralDeAvisos', abre: 'Tirar do mural', confirma: 'Confirmar — tirar do mural' },
  { onde: 'Comissão, tirar o membro', tela: 'DetalheComissao', abre: 'Tirar da comissão', confirma: 'Confirmar — tirar Pr. Fictício' },
  { onde: 'Comissão, tirar o registro', tela: 'DetalheComissao', abre: 'Tirar (registrado por engano)', confirma: 'Confirmar — tirar o registro' },
  { onde: 'Evento, a minha inscrição', tela: 'DetalheEvento', leituras: { evento_inscricoes: [inscricao({ pessoa_id: 'p-ficticia' })] }, abre: 'Cancelar a minha inscrição', confirma: 'Confirmar — cancelar (a vaga fica livre)' },
  { onde: 'Evento, a inscrição que espera o pagamento', tela: 'DetalheEvento', leituras: { evento_inscricoes: [inscricao({ situacao: 'aguardando_pagamento', valor: 10 })] }, abre: 'Cancelar a inscrição', confirma: 'Confirmar — cancelar (a vaga fica livre)' },
  { onde: 'Evento, a inscrição confirmada', tela: 'DetalheEvento', leituras: { evento_inscricoes: [inscricao({})] }, abre: 'Cancelar a inscrição', confirma: 'Confirmar — cancelar (a vaga fica livre)' },
  { onde: 'Orçamento, voltar para o rascunho', tela: 'OrcamentoPorCategoria', props: PLANO, leituras: { orcamentos: orcamento({ enviado_em: agora }) }, abre: 'Voltar para o rascunho', confirma: 'Confirmar — voltar para o rascunho' },
  { onde: 'Plano anual, tirar a atividade', tela: 'PlanoAnual', props: PLANO, leituras: { orcamentos: orcamento({ atividades: [{ id: 't1', titulo: 'Atividade fictícia', mes: null, descricao: null, responsavel: null, categoria_id: null, valor: null, criado_em: agora, arquivado_em: null }] }) }, abre: 'Tirar do plano', confirma: 'Confirmar — tirar do plano' },
  { onde: 'Denominações, arquivar', tela: 'Denominacoes', abre: 'Arquivar', confirma: 'Confirmar: arquivar Denominação Fictícia' },
  { onde: 'Filiais, arquivar', tela: 'FiliaisDaIgreja', props: { igrejaId: 'i1', ministros: [], bairros: [], podeMudar: true }, abre: 'Arquivar', confirma: 'Confirmar: arquivar Congregação Fictícia' },
  { onde: 'Patrimônio, cancelar o pedido', tela: 'DetalheEmprestimo', abre: 'Cancelar o pedido', confirma: 'Confirmar — cancelar o pedido' },
  { onde: 'Credencial, emitir outra', tela: 'CredencialDe', abre: 'Emitir nova credencial', confirma: 'Confirmar — as antigas deixam de valer' },
  { onde: 'Credenciais, o novo mandato', tela: 'ValidadeEVerso', abre: 'Registrar o novo mandato', confirma: 'Confirmar — renovar todas as credenciais' },
]

describe('confirmar na própria linha: recusado, o foco vai para o botão que abriu a pergunta (#259)', () => {
  let m: Modulo
  let tela: ReturnType<typeof montarTela>
  let leituras: Record<string, unknown>
  /** quantas gravações chegaram ao servidor */
  let envios: number
  const fetchDeVerdade = globalThis.fetch
  const andar = () => new Promise<void>((pronto) => setImmediate(pronto))
  const esperar = async () => {
    for (let i = 0; i < 60; i++) await andar()
  }
  /** O meio do envio. No navegador, o autoFocus não pega o botão desligado; a tela de mentira só tira o foco dele no desenho seguinte. */
  const desligar = async () => {
    await andar()
    tela.redesenhar()
    await andar()
    assert.equal(tela.foco, null, 'no meio do envio, o botão está desligado')
  }

  before(async () => {
    m = await montar<Modulo>(
      'foco-na-linha',
      `import { BotaoConfirmarNaLinha } from './src/componentes/Basicos'
       import { useUmaVez } from './src/estado/useUmaVez'
       export function Linha({ enviar, outro }) {
         const [enviando, umaVez] = useUmaVez()
         return (
           <>
             <BotaoConfirmarNaLinha texto="Tirar" confirmar="Confirmar — tirar" desabilitado={enviando} aoConfirmar={() => umaVez(enviar)} />
             <button type="button" ref={outro}>Outro</button>
           </>
         )
       }
       export { MuralDeAvisos } from './src/telas/avisos/Avisos'
       export { DetalheComissao } from './src/telas/comissoes/Comissoes'
       export { DetalheEvento } from './src/telas/eventos/Eventos'
       export { OrcamentoPorCategoria, PlanoAnual } from './src/telas/financeiro/Orcamento'
       export { Denominacoes } from './src/telas/igrejas/Denominacoes'
       export { FiliaisDaIgreja } from './src/telas/igrejas/Filiais'
       export { DetalheEmprestimo } from './src/telas/patrimonio/Patrimonio'
       export { CredencialDe } from './src/telas/credencial/Credenciais'
       export { ValidadeEVerso } from './src/telas/credencial/ValidadeEVerso'
       export { ContextoSessao } from './src/estado/contexto'
       export { montarTela } from 'react'`,
      { VITE_SUPABASE_URL: 'https://exemplo.invalido', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_ficticia' },
      { react: 'testes/unidade/apoio/reactDeMentira.ts', 'react-router': 'testes/unidade/apoio/semEndereco.ts', 'src/componentes/CartaoCredencial.tsx': 'testes/unidade/apoio/semCartaoCredencial.ts' },
    )
    m.ContextoSessao.valor = {
      estado: { situacao: 'logado', sessao: { usuarioId: 'u-ficticio', email: 'secretaria@exemplo.invalido' } as never, conta: { tipo: 'ok', conta: { pessoaId: 'p-ficticia', nome: 'Pr. Secretário Fictício', perfis: ['secretaria', 'presidencia', 'ministro'], igrejasEmQueSouParte: [] } } },
      sair: async () => {},
      saindo: false,
      recarregarConta: () => {},
    }
    Object.assign(globalThis, { window: { setTimeout, clearTimeout, location: { origin: 'https://exemplo.invalido', search: '' }, scrollTo() {}, matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }) } })
    globalThis.fetch = (async (endereco: RequestInfo | URL, init?: RequestInit) => {
      const caminho = new URL(String(endereco)).pathname.replace('/rest/v1/', '')
      if (GRAVAM.test(caminho) || init?.method === 'PATCH') {
        envios++
        for (let i = 0; i < 5; i++) await andar()
        return Response.json({ code: 'P0001', message: 'O banco recusou (de mentira).' }, { status: 400 })
      }
      return Response.json(leituras[caminho] ?? [])
    }) as typeof fetch
  })
  after(() => {
    globalThis.fetch = fetchDeVerdade
    delete (globalThis as { window?: unknown }).window
  })
  beforeEach(() => {
    envios = 0
  })
  afterEach(() => tela?.desmontar())

  for (const { onde, tela: qual, props = {}, leituras: suas = {}, abre, confirma } of LUGARES) {
    it(`${onde}: "${abre}"`, async () => {
      leituras = { ...LEITURAS, ...suas }
      tela = m.montarTela(h(m[qual] as Tela, props as Record<string, unknown>))
      await esperar()
      tela.tocar(tela.botao(abre))
      await andar()
      tela.tocar(tela.botao(confirma))
      await desligar()
      await esperar()
      assert.equal(envios, 1)
      assert.equal(tela.foco, abre)
    })
  }

  describe('as regras do foco', () => {
    let responder: (certo: boolean) => void
    const outro: { current: HTMLButtonElement | null } = { current: null }
    beforeEach(() => {
      tela = m.montarTela(
        h(m.Linha, {
          outro,
          enviar: () => {
            envios++
            return new Promise<boolean>((pronto) => (responder = pronto))
          },
        }),
      )
    })
    async function confirmar(comoTocar: (botao: ReturnType<typeof tela.botao>) => void = (b) => tela.tocar(b)) {
      comoTocar(tela.botao('Tirar'))
      await andar()
      comoTocar(tela.botao('Confirmar — tirar'))
      await desligar()
    }
    async function banco(resposta: 'aceita' | 'recusa') {
      responder(resposta === 'aceita')
      await andar()
    }

    it('recusado, o foco volta; a tecla Enter ainda segurada não abre a pergunta, e apertada de novo abre', async () => {
      await confirmar()
      await banco('recusa')
      assert.equal(tela.foco, 'Tirar')
      assert.deepEqual(tela.rolagens, [])
      tela.enter(tela.botao('Tirar'), { segurada: true })
      await andar()
      assert.equal(tela.botoes('Confirmar — tirar').length, 0)
      tela.enter(tela.botao('Tirar'))
      await andar()
      assert.equal(tela.foco, 'Não')
      assert.equal(envios, 1)
    })

    it('deu certo, o foco não volta, nem depois de uma recusa', async () => {
      await confirmar()
      await banco('recusa')
      await confirmar()
      await banco('aceita')
      assert.equal(tela.foco, null)
    })

    it('com o mouse ou o toque, o foco não se mexe', async (t) => {
      let relogio = 1000
      t.mock.method(performance, 'now', () => (relogio += 1000))
      for (const toque of [false, true]) {
        await confirmar((b) => tela.clicar(b, { toque }))
        await banco('recusa')
        assert.equal(tela.foco, null)
      }
      assert.equal(envios, 2)
    })

    it('se a pessoa saiu dali no meio do envio, o foco não vai atrás dela', async () => {
      await confirmar()
      tela.clicar(tela.botao('Outro'))
      await banco('recusa')
      assert.equal(tela.foco, 'Outro')
      for (const sair of [() => tela.clicarFora(), () => tela.apertar('ArrowDown')]) {
        await confirmar()
        sair()
        await banco('recusa')
        assert.equal(tela.foco, null)
      }
    })

    it('se o foco já está em outro lugar, sem tecla nem toque (o leitor de tela o leva), ele não é puxado', async () => {
      await confirmar()
      outro.current?.focus()
      assert.equal(tela.foco, 'Outro')
      await banco('recusa')
      assert.equal(tela.foco, 'Outro')
    })
  })
})
