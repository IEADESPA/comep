// Dados públicos do COMEP mostrados no site (PROJETO.md, decisão 14): editáveis pela diretoria.
import { cliente, falha, ok, type Resultado } from './cliente'
import type { Cargo } from './diretoria'

export type DadosComep = {
  /** o nome e a sigla nunca ficam vazios (o banco não deixa) */
  nome: string
  sigla: string
  cnpj: string | null
  endereco_sede: string | null
  telefone: string | null
  whatsapp: string | null
  email: string | null
  instagram: string | null
  facebook: string | null
  youtube: string | null
  reunioes_mensais: string | null
}

/** Todas as colunas: o site mostra também o telefone e o Facebook, que a tela nova (configuracoes-2) não muda mais. */
const COLUNAS = 'nome, sigla, cnpj, endereco_sede, telefone, whatsapp, email, instagram, facebook, youtube, reunioes_mensais'

/** O que a tela Configurações › Dados do COMEP muda (configuracoes-2, rodada 38). */
export type CampoDoFormulario = 'nome' | 'sigla' | 'cnpj' | 'endereco_sede' | 'whatsapp' | 'email' | 'instagram' | 'youtube' | 'reunioes_mensais'

export const CAMPOS_DO_FORMULARIO: readonly CampoDoFormulario[] = [
  'nome',
  'sigla',
  'cnpj',
  'endereco_sede',
  'whatsapp',
  'email',
  'instagram',
  'youtube',
  'reunioes_mensais',
]

let emMemoria: Promise<Resultado<DadosComep>> | null = null

/** Funciona também para o visitante (sem login): são dados públicos. Busca uma vez por visita. */
export function buscarDadosComep(): Promise<Resultado<DadosComep>> {
  emMemoria ??= (async () => {
    const { data, error } = await cliente().from('dados_comep').select(COLUNAS).single<DadosComep>()
    if (error) {
      emMemoria = null
      return falha<DadosComep>(error)
    }
    return ok(data)
  })()
  return emMemoria
}

/** Grava só o que a tela muda (o telefone e o Facebook ficam como estão). O banco limpa o nome e a sigla. */
export async function salvarDadosComep(dados: Pick<DadosComep, CampoDoFormulario>): Promise<Resultado<null>> {
  const linha = Object.fromEntries(
    CAMPOS_DO_FORMULARIO.map((campo) => {
      const valor = dados[campo]
      return [campo, typeof valor === 'string' && valor.trim() ? valor.trim() : null]
    }),
  )
  const { error } = await cliente().from('dados_comep').update(linha).eq('id', true)
  emMemoria = null
  if (error?.code === '23514') return { dados: null, erro: 'CNPJ inválido. Confira os números ou deixe em branco.' }
  return error ? falha(error) : ok(null)
}

// ---------- Site vivo (Fase 5.5.4): a diretoria e as igrejas, a partir do sistema ----------


export type MembroDaDiretoriaPublica = { cargo: Cargo; nome: string; inicio: string; fim: string }

export async function diretoriaPublica(): Promise<Resultado<MembroDaDiretoriaPublica[]>> {
  const { data, error } = await cliente().rpc('diretoria_publica')
  return error ? falha(error) : ok((data ?? []) as MembroDaDiretoriaPublica[])
}

export type IgrejaPublica = { id: string; nome: string; sigla: string | null; denominacao: string | null; bairro: string | null; ministros: number }

export async function igrejasPublicas(): Promise<Resultado<IgrejaPublica[]>> {
  const { data, error } = await cliente().rpc('igrejas_publicas')
  return error ? falha(error) : ok((data ?? []) as IgrejaPublica[])
}

export type NumerosPublicos = { ministros: number; igrejas: number; denominacoes: number }

export async function numerosPublicos(): Promise<Resultado<NumerosPublicos>> {
  const { data, error } = await cliente().rpc('numeros_publicos')
  return error ? falha(error) : ok(data as NumerosPublicos)
}
