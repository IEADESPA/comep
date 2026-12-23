// "Tenho um código" (#112): a secretaria liga a conta que a pessoa abriu no site à ficha que já existe, e a pessoa digita o
// código. Quem pode, o que impede e o que precisa ser conferido, o banco decide (20261223140000_codigo_ligado.sql).
import type { CampoDaLigacao, Comparacao, LigacaoDaFicha } from '../utilitarios/ligacaoDeConta'
import { cliente, falha, ok, type Resultado } from './cliente'
import type { SituacaoPedido } from './pedidos'

/** Uma conta aberta no site com o mesmo nome, telefone ou e-mail da ficha. */
export type ContaAchada = {
  conta_id: string
  nome: string
  /** o número de associado, quando a conta já é de um */
  numero: number | null
  email: string | null
  criada_em: string
  dados: Comparacao
  /** o que impede ligar (vazio: pode) */
  impedimentos: string[]
  pedido: SituacaoPedido | null
}

export type AcessoDaFicha = {
  /** a pessoa dirige, e quem está olhando não é da presidência: só ela liga e gera o código */
  so_presidencia: boolean
  /** a ficha não recebe conta, e por quê: a pessoa foi desligada, ou faleceu (vazio: recebe) */
  ficha_impede: string[]
  /** a mais nova primeiro */
  ligacoes: LigacaoDaFicha[]
}

export type Preparo =
  | { situacao: 'impedida'; motivos: string[] }
  | {
      situacao: 'confirmar'
      /** os dados diferentes, que a secretaria marca um por um */
      campos: CampoDaLigacao[]
      dados: Comparacao
      /** o que está escrito em cada lado (o CPF, só o meio) */
      valores: Record<CampoDaLigacao, { ficha: string | null; conta: string | null }>
    }
  /** a ficha não tem telefone: o código só sai em mãos */
  | { situacao: 'em_maos' }
  | { situacao: 'pronta'; codigo: string; expira_em: string }

export type CadastroArquivado = {
  ficha: { nome: string; numero: number | null }
  aberto_em: string
  arquivado_em: string
  dados: Record<CampoDaLigacao, string | null>
  pedido: { id: string; situacao: SituacaoPedido; enviado_em: string | null; decisao_em: string | null } | null
  tem_foto: boolean
  tem_documento: boolean
  termo_em: string | null
}

/** Depois do código certo: a ficha que a conta passou a abrir. */
export type ContaLigada = { situacao: 'ligada'; pessoa_id: string; nome: string; numero: number | null; pedido: boolean }

export type RespostaDoCodigo = { situacao: 'invalido' } | { situacao: 'espera' } | { situacao: 'conferir'; pedido: boolean; ficha_fora: boolean } | ContaLigada

export async function acessoDaFicha(pessoaId: string): Promise<Resultado<AcessoDaFicha>> {
  const { data, error } = await cliente().rpc('ligacoes_da_ficha', { p_pessoa_id: pessoaId })
  return error ? falha(error) : ok(data as AcessoDaFicha)
}

export async function contasParaLigar(pessoaId: string): Promise<Resultado<ContaAchada[]>> {
  const { data, error } = await cliente().rpc('contas_para_ligar', { p_pessoa_id: pessoaId })
  return error ? falha(error) : ok(data as ContaAchada[])
}

/** Sem `confirmo`, o banco só devolve a comparação. O código só aparece nesta resposta, uma vez. */
export async function prepararLigacao(
  pessoaId: string,
  contaId: string,
  { conferidas = [], confirmo = false, emMaos = false }: { conferidas?: CampoDaLigacao[]; confirmo?: boolean; emMaos?: boolean } = {},
): Promise<Resultado<Preparo>> {
  const { data, error } = await cliente().rpc('preparar_ligacao', {
    p_pessoa_id: pessoaId,
    p_conta_id: contaId,
    p_conferidas: conferidas,
    p_confirmo_a_pessoa: confirmo,
    p_em_maos: emMaos,
  })
  return error ? falha(error) : ok(data as Preparo)
}

/** 'usada': a pessoa já tinha digitado o código, e nada mudou. */
export async function desistirDaLigacao(ligacaoId: string): Promise<Resultado<'desistida' | 'usada'>> {
  const { data, error } = await cliente().rpc('desistir_ligacao', { p_ligacao_id: ligacaoId })
  return error ? falha(error) : ok((data as { situacao: 'desistida' | 'usada' }).situacao)
}

export async function cadastroArquivado(ligacaoId: string): Promise<Resultado<CadastroArquivado>> {
  const { data, error } = await cliente().rpc('cadastro_arquivado', { p_ligacao_id: ligacaoId })
  return error ? falha(error) : ok(data as CadastroArquivado)
}

export async function usarCodigoLigado(codigo: string): Promise<Resultado<RespostaDoCodigo>> {
  const { data, error } = await cliente().rpc('usar_codigo_ligado', { p_codigo: codigo })
  return error ? falha(error) : ok(data as RespostaDoCodigo)
}
