import { useMemo, useState, type ReactNode } from 'react'
import { Navigate, useParams, useSearchParams } from 'react-router'
import { Carregando, Mensagem } from '../../componentes/Basicos'
import { Chip } from '../../componentes/Telas'
import { ok, type Resultado } from '../../dados/cliente'
import { mesesDoConselho, NOME_DA_SITUACAO_MES } from '../../dados/conselhoFiscal'
import type { Perfil } from '../../dados/perfis'
import { AREA_DA_SITUACAO } from '../conselho/regras'
import { useSessao } from '../../estado/contexto'
import { useTelaLarga } from '../../estado/useTelaLarga'
import { ContasESaldos, ExtratoCaixa, Transferencias } from './Caixa'
import { CabecalhoFinanceiro } from './comum'
import { nomeDoExercicio, numerosDoFinanceiro } from '../../dados/financeiro'
import { leituraEmComum } from '../../utilitarios/leituraEmComum'
import { useExercicio, type Concluir } from './util'
import { ComprovantesConferidos, ComprovantesParaConferir } from './Comprovantes'
import { CobrancasDoAno } from './CobrancasDoAno'
import { ReajustarCobrancas } from './ReajustarCobrancas'
import { ContribuicoesPorIgreja, PainelContribuicoes, ValoresEPlanos } from './Contribuicoes'
import { DespesasDecididas, DespesasEsperando } from './Despesas'
import { ModelosExclusivosNoCaixa, RecibosDosModelosExclusivos } from './ModelosExclusivos'
import { OrcamentoPorCategoria, PlanoAnual } from './Orcamento'
import { PrestacaoBalanco, PrestacaoExercicio, PrestacaoMesAMes } from './PrestacaoContas'

// O módulo Financeiro (telas novas, Fase 5.5, parte 9; rodada 11 aprovada em 18/11/2026): as 6 funções na coluna da
// esquerda ("o módulo toma a coluna"), cada uma com as subfunções em sanfona (src/componentes/menu.ts). Cada
// subfunção tem endereço próprio: /financeiro/<função>[/<subfunção>].
// A tesouraria e a presidência operam; o Conselho Fiscal só vê (Art. 14) e não confere os comprovantes.

/** No mês a mês, a situação de cada mês no Conselho Fiscal (Fase 5.5, parte 10). */
const COLUNA_DO_CONSELHO = {
  titulo: 'Conselho Fiscal',
  valor: async (exercicio: number): Promise<Resultado<Record<string, ReactNode>>> => {
    const r = await mesesDoConselho(exercicio)
    if (r.erro !== null) return r
    return ok(
      Object.fromEntries(
        r.dados.map((m) => {
          const area = AREA_DA_SITUACAO[m.situacao]
          return [m.competencia.slice(0, 7), area ? <Chip key={m.competencia} area={area}>{NOME_DA_SITUACAO_MES[m.situacao]}</Chip> : '—']
        }),
      ),
    )
  },
}

type Contexto = {
  pessoaId: string
  perfis: Perfil[]
  igrejasEmQueSouParte: string[]
  opera: boolean
  concluir: Concluir
  lerNumeros: typeof numerosDoFinanceiro
  renovarNumeros: () => void
}

type Tela = {
  funcao: string
  titulo: string
  sub?: string
  conteudo: (c: Contexto) => ReactNode
  soQuemOpera?: boolean
  /**
   * O alto como no desenho da rodada 42 (Cobranças do ano): o exercício escolhido junto da função, sem os três números
   * do Financeiro e sem o aviso do Conselho Fiscal (a tela diz "Você só vê esta tela").
   */
  altoDoExercicio?: boolean
  /**
   * No celular, com este parâmetro no endereço, o conteúdo toma a tela (sem o alto): a confirmação vira uma tela própria.
   * Com `true`, sempre (a tela tem o título próprio, com o voltar).
   */
  cheiaNoCelular?: string | true
}

const TELAS: Record<string, Tela> = {
  contribuicoes: {
    funcao: 'Contribuições',
    titulo: 'Situação dos ministros',
    conteudo: (c) => (
      <PainelContribuicoes pessoaId={c.pessoaId} opera={c.opera} concluir={c.concluir} lerNumeros={c.lerNumeros} renovarNumeros={c.renovarNumeros} />
    ),
  },
  'contribuicoes/igrejas': { funcao: 'Contribuições', titulo: 'Por igreja', conteudo: () => <ContribuicoesPorIgreja /> },
  'contribuicoes/cobrancas': {
    funcao: 'Contribuições',
    titulo: 'Cobranças do ano',
    altoDoExercicio: true,
    cheiaNoCelular: 'liberar',
    conteudo: (c) => <CobrancasDoAno concluir={c.concluir} perfis={c.perfis} somenteLeitura={!c.opera} />,
  },
  // o reajuste das cobranças em aberto (#136, a 10.13 da rodada 42): abaixo de Cobranças do ano, só quem opera
  'contribuicoes/cobrancas/reajustar': {
    funcao: 'Contribuições',
    titulo: 'Reajustar as cobranças em aberto',
    altoDoExercicio: true,
    cheiaNoCelular: true,
    soQuemOpera: true,
    conteudo: () => <ReajustarCobrancas />,
  },
  'contribuicoes/valores': {
    funcao: 'Contribuições',
    titulo: 'Valores e planos',
    sub: 'Os valores vêm da Assembleia Ordinária (Art. 7º, §3º); o histórico fica guardado.',
    conteudo: (c) => <ValoresEPlanos podeEditar={c.opera} />,
  },
  comprovantes: {
    funcao: 'Comprovantes',
    titulo: 'Para conferir',
    soQuemOpera: true,
    conteudo: (c) => <ComprovantesParaConferir pessoaId={c.pessoaId} concluir={c.concluir} />,
  },
  'comprovantes/conferidos': { funcao: 'Comprovantes', titulo: 'Já conferidos', soQuemOpera: true, conteudo: () => <ComprovantesConferidos /> },
  caixa: {
    funcao: 'Caixa',
    titulo: 'Lançamentos',
    conteudo: (c) => (
      <ExtratoCaixa pessoaId={c.pessoaId} perfis={c.perfis} igrejasEmQueSouParte={c.igrejasEmQueSouParte} concluir={c.concluir} somenteLeitura={!c.opera} />
    ),
  },
  'caixa/contas': { funcao: 'Caixa', titulo: 'Contas e saldos', conteudo: (c) => <ContasESaldos somenteLeitura={!c.opera} /> },
  'caixa/transferencias': {
    funcao: 'Caixa',
    titulo: 'Transferências',
    conteudo: (c) => <Transferencias concluir={c.concluir} somenteLeitura={!c.opera} />,
  },
  'caixa/modelos': {
    funcao: 'Caixa',
    titulo: 'Modelos exclusivos',
    // sem a linha de baixo, como no desenho da rodada 43 (tela 10.15): o cartão "De onde sai o recibo da igreja" explica
    conteudo: (c) =>
      c.opera ? <ModelosExclusivosNoCaixa igrejasEmQueSouParte={c.igrejasEmQueSouParte} concluir={c.concluir} /> : <RecibosDosModelosExclusivos />,
  },
  despesas: {
    funcao: 'Despesas a autorizar',
    titulo: 'Esperando',
    conteudo: (c) => <DespesasEsperando podeAutorizar={c.perfis.includes('presidencia')} pessoaId={c.pessoaId} concluir={c.concluir} />,
  },
  'despesas/autorizadas': { funcao: 'Despesas a autorizar', titulo: 'Autorizadas', conteudo: () => <DespesasDecididas situacao="efetivado" /> },
  'despesas/recusadas': { funcao: 'Despesas a autorizar', titulo: 'Recusadas', conteudo: () => <DespesasDecididas situacao="recusado" /> },
  orcamento: {
    funcao: 'Orçamento',
    titulo: 'Orçamento por categoria',
    sub: 'O previsto de cada categoria para o exercício (abril a março), que vai para a assembleia (Art. 15, I).',
    conteudo: (c) => <OrcamentoPorCategoria perfis={c.perfis} concluir={c.concluir} />,
  },
  'orcamento/plano': {
    funcao: 'Orçamento',
    titulo: 'Plano anual de trabalho',
    sub: 'As atividades do exercício, mês a mês, com quem cuida e quanto custa. Vai para a assembleia junto com o orçamento.',
    conteudo: (c) => <PlanoAnual perfis={c.perfis} concluir={c.concluir} />,
  },
  prestacao: {
    funcao: 'Prestação de contas',
    titulo: 'Prestação de contas',
    sub: 'O balanço do exercício (abril a março) em quatro passos: a tesouraria fecha, a diretoria analisa, o Conselho Fiscal dá o parecer e a assembleia aprecia.',
    conteudo: (c) => <PrestacaoExercicio perfis={c.perfis} pessoaId={c.pessoaId} />,
  },
  'prestacao/mes-a-mes': {
    funcao: 'Prestação de contas',
    titulo: 'Mês a mês',
    sub: 'As receitas e as despesas de cada mês e o parecer do Conselho Fiscal sobre ele.',
    conteudo: () => <PrestacaoMesAMes colunaExtra={COLUNA_DO_CONSELHO} />,
  },
  'prestacao/balanco': { funcao: 'Prestação de contas', titulo: 'Balanço e parecer', conteudo: () => <PrestacaoBalanco /> },
}

/** /financeiro, /financeiro/:parte, /financeiro/:parte/:sub e /financeiro/:parte/:sub/:mais. */
export function Financeiro() {
  const { estado } = useSessao()
  const { parte, sub, mais } = useParams()
  if (estado.situacao !== 'logado' || estado.conta?.tipo !== 'ok') return <Carregando />
  const perfis = estado.conta.conta.perfis
  const opera = perfis.includes('tesouraria') || perfis.includes('presidencia')
  const chave = [parte, sub, mais].filter(Boolean).join('/')
  const tela = TELAS[chave]
  // /financeiro (ou um endereço que não existe) abre o que espera alguém: os comprovantes, para quem opera;
  // a prestação de contas, para o Conselho Fiscal (os comprovantes a conferir não são dele — Art. 14: só leitura)
  if (!tela || (tela.soQuemOpera && !opera)) return <Navigate to={opera ? '/financeiro/comprovantes' : '/financeiro/prestacao'} replace />
  const { pessoaId, igrejasEmQueSouParte } = estado.conta.conta
  return <TelaDoFinanceiro key={chave} tela={tela} pessoaId={pessoaId} perfis={perfis} igrejasEmQueSouParte={igrejasEmQueSouParte} opera={opera} />
}

function TelaDoFinanceiro({ tela, ...quem }: { tela: Tela } & Omit<Contexto, 'concluir' | 'lerNumeros' | 'renovarNumeros'>) {
  const { opera } = quem
  const [retorno, setRetorno] = useState<{ sucesso?: string; erro?: string }>({})
  const [versao, setVersao] = useState(0)
  // o alto e o painel de Contribuições mostram os números: uma busca para os dois (#221), e outra depois de cada ação
  // (a que ainda está no caminho é de antes dela) e do "Tentar de novo" do painel (#231)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const lerNumeros = useMemo(() => leituraEmComum(numerosDoFinanceiro), [versao])
  const [exercicio] = useExercicio()
  const [parametros] = useSearchParams()
  const larga = useTelaLarga()
  const renovarNumeros = () => setVersao((v) => v + 1)
  const concluir: Concluir = (r, sucesso) => {
    setRetorno(r.erro !== null ? { erro: r.erro } : { sucesso })
    if (r.erro === null) renovarNumeros()
    return r.erro === null
  }
  const conteudo = tela.conteudo({ ...quem, concluir, lerNumeros, renovarNumeros })
  if (!larga && (tela.cheiaNoCelular === true || (tela.cheiaNoCelular && parametros.has(tela.cheiaNoCelular))))
    return <div className="tela-nova fin-tela">{conteudo}</div>
  const avisoDoConselho =
    !opera && !tela.altoDoExercicio && `Você vê o financeiro como Conselho Fiscal: só leitura${tela.funcao === 'Prestação de contas' ? ', e o parecer sobre o balanço anual' : ''}.`
  return (
    <div className={tela.altoDoExercicio ? 'tela-nova fin-tela fin-tela-exercicio' : 'tela-nova fin-tela'}>
      <div className="nao-imprimir">
        <CabecalhoFinanceiro
          funcao={tela.altoDoExercicio ? `${tela.funcao} · exercício ${nomeDoExercicio(exercicio)}` : tela.funcao}
          titulo={tela.titulo}
          versao={versao}
          lerNumeros={lerNumeros}
          semNumeros={tela.altoDoExercicio}
          sub={[tela.sub, avisoDoConselho].filter(Boolean).join(' ') || undefined}
        />
      </div>
      <Mensagem sucesso={retorno.sucesso} erro={retorno.erro} />
      {conteudo}
    </div>
  )
}
