// As funções do banco que só leem (src/utilitarios/funcoesDeLeitura.ts): o tempo limite as trata como leitura (20 s, e
// "Tente de novo em instantes", nunca "Pode ter sido gravado"), embora elas vão por POST (reconferência do tempo
// limite, R-1, 29/11/2026). A lista tem de ser exatamente a que a regra abaixo tira das migrações, para as funções que
// o aplicativo chama: nenhuma leitura fica de fora, e nenhuma gravação entra. Rodar: npm test
//
// A regra (o Postgres a garante): a função é declarada `stable` ou `immutable` (uma função assim não grava), ou é só
// um `select interno.<função>(...)`, e a de dentro é `stable` ou `immutable`. Vale a última definição de cada uma (o
// `create function` ou o `alter function ... stable` mais recente).

import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { describe, it } from 'node:test'
import { FUNCOES_DE_LEITURA } from '../../src/utilitarios/funcoesDeLeitura.ts'

const raiz = new URL('../../', import.meta.url)

/** As funções do banco que o aplicativo chama (`rpc('nome'`) em src/. */
function chamadasNoAplicativo(): Set<string> {
  const nomes = new Set<string>()
  const src = new URL('src/', raiz)
  for (const arquivo of readdirSync(src, { recursive: true, encoding: 'utf8' })) {
    if (!/\.(ts|tsx)$/.test(arquivo)) continue
    const texto = readFileSync(new URL(arquivo.replaceAll('\\', '/'), src), 'utf8')
    for (const m of texto.matchAll(/rpc\(\s*'([a-z0-9_]+)'/g)) nomes.add(m[1])
  }
  return nomes
}

type Definicao = { volatilidade: string; corpo: string }

/** A última definição de cada função (`public.nome` e `interno.nome`), na ordem das migrações. */
function definicoes(): Map<string, Definicao> {
  const pasta = new URL('supabase/migrations/', raiz)
  const defs = new Map<string, Definicao>()
  for (const arquivo of readdirSync(pasta).filter((a) => a.endsWith('.sql')).sort()) {
    const texto = readFileSync(new URL(arquivo, pasta), 'utf8')
    const eventos: { posicao: number; chave: string; definicao?: Definicao; volatilidade?: string }[] = []
    for (const m of texto.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(public|interno)\.([a-z0-9_]+)\s*\(/gi)) {
      const depois = m.index + m[0].length
      const marca = /\$[a-z_]*\$/i.exec(texto.slice(depois))
      if (!marca) continue
      const inicio = depois + marca.index
      const fim = texto.indexOf(marca[0], inicio + marca[0].length)
      const cabecalho = texto.slice(m.index, inicio)
      const rabo = texto.slice(fim + marca[0].length, texto.indexOf(';', fim))
      const volatilidade = /\b(stable|immutable)\b/i.exec(`${cabecalho} ${rabo}`)?.[1].toLowerCase() ?? 'volatile'
      eventos.push({ posicao: m.index, chave: `${m[1]}.${m[2]}`, definicao: { volatilidade, corpo: texto.slice(inicio + marca[0].length, fim) } })
    }
    for (const m of texto.matchAll(/alter\s+function\s+(public|interno)\.([a-z0-9_]+)\s*\([^)]*\)\s*(stable|immutable|volatile)/gi)) {
      eventos.push({ posicao: m.index, chave: `${m[1]}.${m[2]}`, volatilidade: m[3].toLowerCase() })
    }
    for (const e of eventos.sort((a, b) => a.posicao - b.posicao)) {
      if (e.definicao) defs.set(e.chave, e.definicao)
      else if (e.volatilidade && defs.has(e.chave)) defs.set(e.chave, { ...defs.get(e.chave)!, volatilidade: e.volatilidade })
    }
  }
  return defs
}

function soLe(nome: string, defs: Map<string, Definicao>): boolean {
  const publica = defs.get(`public.${nome}`)
  if (!publica) return false
  if (publica.volatilidade !== 'volatile') return true
  const embrulho = /^\s*select\s+(?:\*\s+from\s+)?interno\.([a-z0-9_]+)\s*\([^;]*\)\s*;?\s*$/i.exec(publica.corpo)
  return Boolean(embrulho && (defs.get(`interno.${embrulho[1]}`)?.volatilidade ?? 'volatile') !== 'volatile')
}

describe('as funções do banco que só leem', () => {
  const defs = definicoes()
  const esperadas = [...chamadasNoAplicativo()].filter((nome) => soLe(nome, defs)).sort()

  it('a lista é exatamente a das migrações: nenhuma leitura de fora, nenhuma gravação dentro', () => {
    assert.deepEqual([...FUNCOES_DE_LEITURA].sort(), esperadas)
  })

  it('a regra pega as leituras dos botões e dos efeitos (o portão do tempo limite, R-1), e deixa as gravações de fora', () => {
    for (const leitura of ['parecidos_no_cadastro', 'parecidos_do_pedido', 'meus_dados', 'contribuicoes_por_igreja', 'efeito_das_regras', 'conferir_codigo_acesso', 'simular_quem_recebe', 'livres_no_periodo']) {
      assert.ok(esperadas.includes(leitura), leitura)
    }
    for (const gravacao of ['lancar', 'transferir', 'pegar_pedido', 'mandar_recado', 'ordenar_modelos', 'minhas_notificacoes']) {
      assert.ok(!esperadas.includes(gravacao), gravacao)
    }
  })
})
