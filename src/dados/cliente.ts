// Único ponto de conexão com o Supabase.
// Regra de portabilidade (PROJETO.md, seção 5): as telas nunca importam o Supabase;
// elas usam as funções desta pasta. Numa migração de servidor, só src/dados/ muda.

import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { mensagemDeErro, type ErroDoBanco } from '../utilitarios/mensagemDeErro'
import { emLotes } from '../utilitarios/nomes'
import { comTempoLimite } from '../utilitarios/tempoLimite'

const url = import.meta.env.VITE_SUPABASE_URL
const chavePublica = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY

export const bancoConfigurado = Boolean(url && chavePublica)

const supabase: SupabaseClient | null =
  url && chavePublica
    ? createClient(url, chavePublica, {
        auth: {
          flowType: 'pkce',
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
        // Todo pedido tem tempo limite (a leitura 20 s, a gravação 30 s, o arquivo conforme o tamanho): quando o banco
        // trava, a tela sai do "Carregando…" com o erro e o "Tentar de novo" (src/utilitarios/tempoLimite.ts)
        global: { fetch: comTempoLimite((endereco, init) => fetch(endereco, init)) },
      })
    : null

export function cliente(): SupabaseClient {
  if (!supabase) {
    throw new Error('Banco de dados não configurado: defina VITE_SUPABASE_URL e VITE_SUPABASE_PUBLISHABLE_KEY.')
  }
  return supabase
}

/** Erros do banco que indicam que as tabelas ainda não foram criadas (migração não aplicada). */
export function ehBancoNaoPreparado(codigo: string | undefined): boolean {
  return codigo === 'PGRST205' || codigo === '42P01'
}

/** Resultado das operações de src/dados: ou os dados, ou uma mensagem pronta para a tela. */
export type Resultado<T> = { dados: T; erro: null } | { dados: null; erro: string }

// A tradução do erro do banco para a tela (com a gravação que estourou o tempo limite) mora num módulo sem o Supabase,
// para ser testada: src/utilitarios/mensagemDeErro.ts
export { mensagemDeErro }

export function ok<T>(dados: T): Resultado<T> {
  return { dados, erro: null }
}

export function falha<T>(erro: ErroDoBanco, duplicado?: string): Resultado<T> {
  return { dados: null, erro: mensagemDeErro(erro, duplicado) }
}

/**
 * Busca todas as linhas de uma consulta, de mil em mil: o servidor devolve no máximo mil por vez
 * e cortaria o resto sem avisar. A consulta precisa ter uma ordem estável (ex.: terminar em .order('id')).
 */
export async function todasAsLinhas<T>(
  pagina: (de: number, ate: number) => PromiseLike<{ data: T[] | null; error: ErroDoBanco }>,
  tamanho = 1000,
): Promise<Resultado<T[]>> {
  const linhas: T[] = []
  for (let de = 0; ; de += tamanho) {
    const { data, error } = await pagina(de, de + tamanho - 1)
    if (error) return falha(error)
    linhas.push(...(data ?? []))
    if (!data || data.length < tamanho) return ok(linhas)
  }
}

/** Busca as linhas de muitos ids, até 100 por consulta (o endereço da consulta tem tamanho limitado). */
export async function porLotes<T>(
  ids: readonly string[],
  consulta: (lote: string[]) => PromiseLike<{ data: T[] | null; error: ErroDoBanco }>,
): Promise<Resultado<T[]>> {
  const respostas = await Promise.all(emLotes(ids, 100).map(consulta))
  const comErro = respostas.find((r) => r.error)
  return comErro?.error ? falha(comErro.error) : ok(respostas.flatMap((r) => r.data ?? []))
}

/**
 * Quantas linhas a consulta tem, contadas no banco (select com count: 'exact' e head: true), sem trazer nenhuma.
 * Sem o número na resposta, é falha, nunca zero.
 */
export async function contar(consulta: PromiseLike<{ count: number | null; error: ErroDoBanco }>): Promise<Resultado<number>> {
  const { count, error } = await consulta
  if (error) return falha(error)
  return count === null ? falha({ message: 'A contagem não veio na resposta.' }) : ok(count)
}

/**
 * A lista de decidir: todos os pendentes e só as últimas já decididas (#230). O primeiro pedido traz as últimas de
 * qualquer situação; se ele não enche o limite, já é tudo. Se enche, vêm os pendentes, de mil em mil, e as `limite`
 * últimas decididas, nesta ordem. A consulta precisa ter uma ordem estável, como em todasAsLinhas.
 */
export async function pendentesEUltimas<T>(
  pagina: (quais: 'todas' | 'pendentes' | 'decididas', de: number, ate: number) => PromiseLike<{ data: T[] | null; error: ErroDoBanco }>,
  limite: number,
): Promise<Resultado<T[]>> {
  const ultimas = await pagina('todas', 0, limite - 1)
  if (ultimas.error) return falha(ultimas.error)
  if (!ultimas.data || ultimas.data.length < limite) return ok(ultimas.data ?? [])
  const [pendentes, decididas] = await Promise.all([
    todasAsLinhas((de, ate) => pagina('pendentes', de, ate)),
    pagina('decididas', 0, limite - 1),
  ])
  if (pendentes.erro !== null) return pendentes
  if (decididas.error) return falha(decididas.error)
  return ok([...pendentes.dados, ...(decididas.data ?? [])])
}
