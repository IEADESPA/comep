// O documento anexo ao pedido de correção (rodada 35, aprovada em 25/11/2026): mandar o arquivo para o balde, ver o
// que veio no pedido e abrir o arquivo para conferir, pela sessão de quem confere (sem link público, sem baixar).
// As regras valem no banco e nas regras dos baldes (supabase/migrations/20261126160000_correcao_com_prova.sql).
import { nomeDoArquivoDaIgreja, nomeDoArquivoDaProva, problemaNoArquivo, type DocumentoDaProva } from '../utilitarios/correcao'
import { cliente, falha, ok, type Resultado } from './cliente'
import { CAMPOS_PEDIDO, type PedidoCorrecao } from './igrejas'

/** O arquivo que já subiu e espera ir com o pedido. */
export type ArquivoEnviado = { caminho: string; nome: string; tamanho: number; tipo: string }

async function subir(balde: 'correcoes' | 'igrejas', caminho: string, arquivo: File): Promise<Resultado<ArquivoEnviado>> {
  const envio = await cliente().storage.from(balde).upload(caminho, arquivo, { upsert: false, contentType: arquivo.type })
  if (envio.error) {
    return { dados: null, erro: 'Não foi possível mandar o arquivo. Confira a internet e tente de novo (até 10 arquivos por dia).' }
  }
  return ok({ caminho, nome: arquivo.name.slice(0, 200), tamanho: arquivo.size, tipo: arquivo.type })
}

/** O documento da pessoa: no balde `correcoes`, na pasta de quem manda (eu). */
export async function enviarArquivoDaProva(minhaPessoaId: string, arquivo: File): Promise<Resultado<ArquivoEnviado>> {
  const problema = problemaNoArquivo(arquivo, 'correcoes')
  if (problema) return { dados: null, erro: problema }
  return subir('correcoes', nomeDoArquivoDaProva(minhaPessoaId, arquivo.type), arquivo)
}

/** O cartão CNPJ e a ata do pedido da igreja: no balde `igrejas`, na pasta da igreja. */
export async function enviarArquivoDaIgreja(igrejaId: string, arquivo: File): Promise<Resultado<ArquivoEnviado>> {
  const problema = problemaNoArquivo(arquivo, 'igrejas')
  if (problema) return { dados: null, erro: problema }
  return subir('igrejas', nomeDoArquivoDaIgreja(igrejaId, arquivo.type), arquivo)
}

export type AnexoDoPedido = {
  id: string
  pedido_id: string
  papel: 'prova' | 'ata'
  balde: 'correcoes' | 'igrejas'
  caminho: string
  documento: DocumentoDaProva
  nome_arquivo: string | null
  tamanho: number | null
  apagar_em: string | null
  apagado_em: string | null
}

const CAMPOS_ANEXO = 'id, pedido_id, papel, balde, caminho, documento, nome_arquivo, tamanho, apagar_em, apagado_em'

/** Os anexos dos pedidos que eu posso ver (o banco só devolve os dos pedidos que eu leio). */
export async function anexosDosPedidos(pedidos: readonly string[]): Promise<Resultado<AnexoDoPedido[]>> {
  if (pedidos.length === 0) return ok([])
  const { data, error } = await cliente()
    .from('pedidos_correcao_anexos')
    .select(CAMPOS_ANEXO)
    .in('pedido_id', [...pedidos])
    .is('arquivado_em', null)
    .order('criado_em')
    .returns<AnexoDoPedido[]>()
  return error ? falha(error) : ok(data)
}

/** Um pedido, para a página de conferir. */
export async function buscarPedidoCorrecao(id: string): Promise<Resultado<PedidoCorrecao | null>> {
  const { data, error } = await cliente()
    .from('pedidos_correcao')
    .select(CAMPOS_PEDIDO)
    .eq('id', id)
    .is('arquivado_em', null)
    .maybeSingle<PedidoCorrecao>()
  return error ? falha(error) : ok(data)
}

/**
 * O que o sistema já conferiu (os dígitos, o único, se o documento veio e, no pedido do título, se a igreja suspendeu o
 * título). Só a secretaria e a presidência.
 */
export type ConferenciaDoSistema = {
  exige_prova: boolean
  anexo: boolean
  digitos_ok: boolean | null
  unico: boolean | null
  titulo_suspenso?: boolean | null
}

export async function conferenciaDaCorrecao(id: string): Promise<Resultado<ConferenciaDoSistema>> {
  const { data, error } = await cliente().rpc('conferencia_da_correcao', { p_id: id })
  return error ? falha(error) : ok(data as ConferenciaDoSistema)
}

/**
 * Os pedidos pendentes de quem deixou de presidir a igreja (22/12/2026): o banco não os aceita, e a tela avisa antes. Se a
 * consulta falhar, ninguém é apontado: a tela abre como antes, e quem recusa é o banco.
 */
export async function correcoesDeQuemNaoPreside(): Promise<ReadonlySet<string>> {
  const { data, error } = await cliente().rpc('correcoes_de_quem_nao_preside')
  return new Set(error ? [] : (data as string[]))
}

/** Um aviso do meu sino sobre a resposta a um pedido de correção da igreja. */
export type AvisoDaCorrecao = { titulo: string; texto: string; quando: string; lida: boolean }

/** O "No sino" da Minha igreja › Dados (rodada 33): os meus avisos das correções desta igreja, dos últimos 30 dias. */
export async function avisosDasCorrecoesDaIgreja(igrejaId: string): Promise<Resultado<AvisoDaCorrecao[]>> {
  const { data, error } = await cliente().rpc('avisos_das_correcoes_da_igreja', { p_igreja_id: igrejaId })
  return error ? falha(error) : ok((data ?? []) as AvisoDaCorrecao[])
}

/**
 * O arquivo para conferir, trazido pela sessão de quem confere (a regra do balde decide quem abre, e até quando). Volta
 * como dado na memória: a tela desenha numa moldura, sem link e sem botão de baixar.
 */
export async function arquivoParaConferir(balde: 'correcoes' | 'igrejas', caminho: string): Promise<Resultado<Blob>> {
  const { data, error } = await cliente().storage.from(balde).download(caminho)
  if (error || !data) return { dados: null, erro: 'O documento não abre: ele já foi apagado, ou você não tem acesso a ele.' }
  return ok(data)
}
