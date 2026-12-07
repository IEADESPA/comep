// A frase de cada mudança (rodada 36, desenho correcao-igreja-3): o "Quem mexeu nos meus dados" do ministro, a tabela
// "Mudanças feitas pelas igrejas" da secretaria e o motivo de quem não pode receber o acesso. Rodar: npm test
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  fraseDoHistorico,
  historicoParaMostrar,
  MOTIVO_SEM_ACESSO,
  oQueMudou,
  quemMudouNaTabela,
  resumoDoMinistro,
} from '../../src/utilitarios/historicoDosDados.ts'

const EM = '2026-11-25T13:12:00.000Z'

describe('o "Quem mexeu nos meus dados"', () => {
  it('a mudança da igreja, com quem, como e o antes e o depois', () => {
    assert.deepEqual(
      fraseDoHistorico({
        tipo: 'igreja',
        em: EM,
        quem: 'Pr. André Fictício',
        como: 'preside',
        igreja: 'Igreja Fictícia Vida Nova',
        campo: 'titulo',
        antes: 'Presbítero',
        depois: 'Evangelista',
        desfeita: false,
        desfeita_em: null,
      }),
      { quem: 'Pr. André Fictício', papel: 'preside a Igreja Fictícia Vida Nova', acao: 'mudou o seu título', antes: 'Presbítero', depois: 'Evangelista', nota: null },
    )
    const doSecretario = fraseDoHistorico({
      tipo: 'igreja',
      em: EM,
      quem: 'Pb. Daniel Fictício',
      como: 'secretario',
      igreja: 'Igreja Fictícia Vida Nova',
      campo: 'suspensao',
      antes: 'Evangelista',
      depois: 'suspenso pela igreja',
      desfeita: true,
      desfeita_em: '2026-11-26T12:00:00.000Z',
    })
    assert.equal(doSecretario.papel, 'secretário da Igreja Fictícia Vida Nova, com acesso')
    assert.equal(doSecretario.acao, 'suspendeu o seu título')
    assert.equal(doSecretario.nota, 'A secretaria do COMEP desfez esta mudança em 26/11/2026.')
  })

  it('saiu da igreja, a consagração e a função', () => {
    const base = { tipo: 'igreja', em: EM, quem: 'Pr. André', como: 'preside', igreja: 'Igreja X', desfeita: false, desfeita_em: null } as const
    assert.equal(fraseDoHistorico({ ...base, campo: 'desvinculo', antes: 'Igreja X', depois: 'Saiu em 25/11/2026' }).acao, 'informou que você saiu da igreja')
    assert.equal(fraseDoHistorico({ ...base, campo: 'consagracao', antes: '—', depois: '15/03/2015' }).acao, 'mudou a data da sua consagração')
    assert.equal(fraseDoHistorico({ ...base, campo: 'funcao', antes: '—', depois: 'Dirigente' }).acao, 'mudou a sua função')
    assert.equal(fraseDoHistorico({ ...base, campo: 'devolucao', antes: 'suspenso pela igreja', depois: 'Pastor(a)' }).acao, 'devolveu o seu título')
  })

  it('a correção conferida pela secretaria, com o documento', () => {
    assert.deepEqual(
      fraseDoHistorico({ tipo: 'correcao', em: EM, quem: 'Ir. Rute Fictícia', campo: 'cpf', documento: 'cnh', pedido_por_mim: true }),
      { quem: 'Ir. Rute Fictícia', papel: 'secretaria do COMEP', acao: 'conferiu e corrigiu o seu CPF, com a CNH', antes: null, depois: null, nota: null },
    )
    assert.equal(
      fraseDoHistorico({ tipo: 'correcao', em: EM, quem: 'Ir. Rute Fictícia', campo: 'telefone', documento: null, pedido_por_mim: false }).acao,
      'corrigiu o seu telefone',
    )
  })

  it('o que o próprio ministro fez aparece como "Você"; o valor nunca aparece, só o nome do dado', () => {
    assert.deepEqual(fraseDoHistorico({ tipo: 'cadastro', em: EM, quem: 'Pb. Natan', proprio: true, operacao: 'UPDATE', campos: ['telefone'] }), {
      quem: 'Você',
      papel: null,
      acao: 'mudou o seu telefone',
      antes: null,
      depois: null,
      nota: null,
    })
    assert.equal(
      fraseDoHistorico({ tipo: 'cadastro', em: EM, quem: 'Pb. Natan', proprio: true, operacao: 'UPDATE', campos: ['email', 'telefone'] }).acao,
      'mudou o seu e-mail e o seu telefone',
    )
    assert.equal(
      fraseDoHistorico({ tipo: 'cadastro', em: EM, quem: 'Ir. Rute', proprio: false, operacao: 'UPDATE', campos: ['coluna_que_nao_conheco'] }).acao,
      'mudou o seu cadastro',
    )
    assert.equal(fraseDoHistorico({ tipo: 'outro', em: EM, quem: 'O sistema', proprio: false, o_que: 'cobrancas', operacao: 'INSERT' }).acao, 'registrou as suas mensalidades')
  })

  it('as escolhas de avisos e aparições: a volta do WhatsApp a "não" (07/12/2026) e o que a própria pessoa muda', () => {
    const doSistema = fraseDoHistorico({ tipo: 'outro', em: EM, quem: 'O sistema', proprio: false, o_que: 'privacidade_escolhas', operacao: 'UPDATE' })
    assert.deepEqual([doSistema.quem, doSistema.acao], ['O sistema', 'mudou as suas escolhas de avisos e aparições'])
    const dela = fraseDoHistorico({ tipo: 'outro', em: EM, quem: 'Pr. Fictício', proprio: true, o_que: 'privacidade_escolhas', operacao: 'UPDATE' })
    assert.deepEqual([dela.quem, dela.acao], ['Você', 'mudou as suas escolhas de avisos e aparições'])
  })
})

describe('a tabela da secretaria: "Mudanças feitas pelas igrejas"', () => {
  it('o que mudou, com o nome do dado como no desenho', () => {
    assert.equal(oQueMudou('titulo'), 'Título')
    assert.equal(oQueMudou('suspensao'), 'Título')
    assert.equal(oQueMudou('devolucao'), 'Título')
    assert.equal(oQueMudou('consagracao'), 'Data da consagração')
    assert.equal(oQueMudou('funcao'), 'Função')
    assert.equal(oQueMudou('desvinculo'), 'Igreja')
  })

  it('quem mudou: preside a igreja, ou o secretário com acesso', () => {
    assert.equal(quemMudouNaTabela('preside', null), 'preside a igreja')
    // o cargo na diretoria, como no desenho ("1º secretário, com acesso"); sem o cargo, o nome genérico
    assert.equal(quemMudouNaTabela('secretario', '1º secretário'), '1º secretário, com acesso')
    assert.equal(quemMudouNaTabela('secretario', null), 'secretário da igreja, com acesso')
  })
})

describe('o painel de quem preside', () => {
  it('a linha de cada ministro na lista', () => {
    const m = { titulo: 'Presbítero', titulo_suspenso: false, titulo_desde: '2026-11-22', funcao: null, ponto: null, preside: false, voce: false }
    assert.equal(resumoDoMinistro(m), 'Presbítero · consagrado em 22/11/2026')
    assert.equal(resumoDoMinistro({ ...m, funcao: '1º secretário' }), 'Presbítero · 1º secretário')
    assert.equal(resumoDoMinistro({ ...m, funcao: 'Dirigente', ponto: 'Ponto Jardim América' }), 'Presbítero · Dirigente · Ponto Jardim América')
    assert.equal(resumoDoMinistro({ ...m, titulo_suspenso: true, funcao: 'Dirigente' }), 'Presbítero · título suspenso')
    assert.equal(resumoDoMinistro({ ...m, preside: true, voce: true }), 'você · preside a igreja')
    assert.equal(resumoDoMinistro({ ...m, titulo: null, titulo_desde: null }), 'sem título')
  })

  it('o motivo de quem não pode receber o acesso', () => {
    assert.equal(MOTIVO_SEM_ACESSO.nao_associado, 'não é ministro associado do COMEP')
    assert.equal(MOTIVO_SEM_ACESSO.outra_igreja, 'é de outra igreja')
    assert.equal(MOTIVO_SEM_ACESSO.em_atraso, 'está com a mensalidade em atraso')
    assert.equal(MOTIVO_SEM_ACESSO.tem_acesso, 'já tem o acesso')
  })
})

describe('o "Quem mexeu nos meus dados" junta as linhas iguais do mesmo dia (D-13 de novo, na lista nova)', () => {
  const mensalidade = (em: string) =>
    ({ tipo: 'outro', em, quem: 'Ir. Rute Fictícia', proprio: false, o_que: 'cobrancas', operacao: 'INSERT' }) as const
  it('12 mensalidades registradas de uma vez viram uma linha, com a quantidade', () => {
    const doze = Array.from({ length: 12 }, (_, i) => mensalidade(`2026-11-20T14:00:${String(i).padStart(2, '0')}.000Z`))
    const linhas = historicoParaMostrar(doze)
    assert.equal(linhas.length, 1)
    assert.equal(linhas[0].vezes, 12)
    assert.equal(linhas[0].frase.acao, 'registrou as suas mensalidades')
    // o instante mostrado é o mais novo (a lista vem do mais novo para o mais antigo)
    assert.equal(linhas[0].em, '2026-11-20T14:00:00.000Z')
  })
  it('no dia seguinte (em Parauapebas) é outra linha; a mudança da igreja nunca se junta (cada uma tem o antes e o depois)', () => {
    const linhas = historicoParaMostrar([
      mensalidade('2026-11-21T02:00:00.000Z'), // 20/11, 23h em Parauapebas
      mensalidade('2026-11-20T14:00:00.000Z'),
      mensalidade('2026-11-19T14:00:00.000Z'),
    ])
    assert.deepEqual(
      linhas.map((l) => l.vezes),
      [2, 1],
    )
    const igreja = {
      tipo: 'igreja',
      em: EM,
      quem: 'Pr. André Fictício',
      como: 'preside',
      igreja: 'Igreja Fictícia Vida Nova',
      campo: 'titulo',
      antes: 'Presbítero',
      depois: 'Evangelista',
      desfeita: false,
      desfeita_em: null,
    } as const
    assert.equal(historicoParaMostrar([igreja, { ...igreja, antes: 'Evangelista', depois: 'Pastor' }]).length, 2)
  })
})
