// O número ao lado de uma função (e de uma subfunção) no menu do módulo (telas novas, Fase 5.5): o que espera alguém
// da diretoria (pedidos de associação, correções, comprovantes, despesas, empréstimos, justificativas, igrejas para
// conferir e suspensas). Uma contagem que falha só fica sem número.
import { useEffect, useState } from 'react'
import type { ChavePendencia, Modulo } from '../componentes/menu'
import { despesasAguardando } from '../dados/caixa'
import type { Resultado } from '../dados/cliente'
import { listarEsclarecimentos, mesesDoConselho } from '../dados/conselhoFiscal'
import { listarJustificativas } from '../dados/encontros'
import { exercicioDe, informesPendentes } from '../dados/financeiro'
import { documentosParaConferir, igrejasEmAnalise, listarPedidosCorrecao, situacaoDasIgrejas } from '../dados/igrejas'
import { listarEmprestimos } from '../dados/patrimonio'
import { contarPedidosParaAnalisar } from '../dados/pedidos'
import type { Perfil } from '../dados/perfis'
import { trocasPendentes } from '../dados/portal'
import { hojeIso } from '../utilitarios/formatos'

export type Pendencias = Partial<Record<ChavePendencia, number>>

async function quantos<T>(busca: () => Promise<Resultado<T[]>>, conta: (lista: T[]) => number = (l) => l.length): Promise<number | null> {
  try {
    const r = await busca()
    return r.erro === null ? conta(r.dados) : null
  } catch {
    return null
  }
}

/** O número que o banco já conta (sem baixar a lista). */
async function numero(busca: () => Promise<Resultado<number>>): Promise<number | null> {
  try {
    const r = await busca()
    return r.erro === null ? r.dados : null
  } catch {
    return null
  }
}

const tem = (perfis: readonly Perfil[], ...quais: Perfil[]) => quais.some((p) => perfis.includes(p))

type ContagensDoConferir = { novas: number | null; documentos: number | null; correcoes: number | null }

/**
 * Igrejas › Para conferir (rodada 33): o número da função e os das 3 subfunções saem das mesmas buscas. As contagens
 * do menu são pedidas juntas; a primeira faz as buscas e as outras esperam a mesma resposta.
 */
let conferirEmCurso: Promise<ContagensDoConferir> | null = null
function contarParaConferir(): Promise<ContagensDoConferir> {
  if (!conferirEmCurso) {
    conferirEmCurso = Promise.all([
      quantos(igrejasEmAnalise),
      // os documentos da igreja nova se conferem na análise dela
      quantos(documentosParaConferir, (l) => l.filter((d) => d.igreja?.cadastro !== 'em_analise').length),
      quantos(() => listarPedidosCorrecao({ pendentes: true }), (l) => l.filter((p) => p.pessoa_id === null).length),
    ])
      .then(([novas, documentos, correcoes]) => ({ novas, documentos, correcoes }))
      .finally(() => {
        conferirEmCurso = null
      })
  }
  return conferirEmCurso
}

const soma = (...numeros: (number | null)[]) => (numeros.every((n) => n === null) ? null : numeros.reduce<number>((t, n) => t + (n ?? 0), 0))

/** Quem decide cada pendência (para os outros, a função aparece sem número). */
const CONTAGENS: Record<ChavePendencia, { quem: readonly Perfil[]; contar: () => Promise<number | null> }> = {
  pedidosAssociacao: {
    quem: ['secretaria', 'presidencia'],
    contar: () => numero(contarPedidosParaAnalisar),
  },
  // as correções dos ministros e as trocas de igreja (as da igreja ficam em Igrejas › Para conferir, rodada 33)
  correcoes: {
    quem: ['secretaria', 'presidencia'],
    contar: async () => {
      const [correcoes, trocas] = await Promise.all([
        quantos(() => listarPedidosCorrecao({ pendentes: true }), (l) => l.filter((p) => p.pessoa_id !== null).length),
        quantos(trocasPendentes),
      ])
      return soma(correcoes, trocas)
    },
  },
  comprovantes: { quem: ['tesouraria', 'presidencia'], contar: () => quantos(informesPendentes) },
  despesas: { quem: ['presidencia'], contar: () => quantos(despesasAguardando) },
  emprestimos: {
    quem: ['secretaria', 'presidencia'],
    contar: () => quantos(listarEmprestimos, (l) => l.filter((e) => e.situacao === 'solicitado').length),
  },
  justificativas: {
    quem: ['secretaria', 'presidencia'],
    contar: () => quantos(listarJustificativas, (l) => l.filter((j) => j.situacao === 'pendente').length),
  },
  // Igrejas (Fase 5.5): a igreja nova, os documentos e as correções da igreja para conferir; as suspensas, na Central
  // de regularização
  igrejasConferir: {
    quem: ['secretaria', 'presidencia'],
    contar: async () => {
      const c = await contarParaConferir()
      return soma(c.novas, c.documentos, c.correcoes)
    },
  },
  igrejasNovas: { quem: ['secretaria', 'presidencia'], contar: async () => (await contarParaConferir()).novas },
  igrejasDocumentos: { quem: ['secretaria', 'presidencia'], contar: async () => (await contarParaConferir()).documentos },
  igrejasCorrecoes: { quem: ['secretaria', 'presidencia'], contar: async () => (await contarParaConferir()).correcoes },
  igrejasSuspensas: {
    quem: ['secretaria', 'presidencia'],
    contar: () => quantos(situacaoDasIgrejas, (l) => l.filter((s) => s.situacao.situacao === 'suspensa').length),
  },
  // Conselho Fiscal (Fase 5.5, parte 10): os meses do exercício que esperam o Conselho; as perguntas que esperam a tesouraria
  mesesParaAnalisar: {
    quem: ['conselho_fiscal'],
    contar: () =>
      quantos(
        () => mesesDoConselho(exercicioDe(hojeIso())),
        (l) => l.filter((m) => m.situacao === 'para_analisar' || m.situacao === 'mudou').length,
      ),
  },
  esclarecimentos: {
    quem: ['tesouraria', 'presidencia'],
    contar: () => quantos(() => listarEsclarecimentos(), (l) => l.filter((e) => !e.respondido_em).length),
  },
}

/**
 * As contagens das funções do módulo aberto. `recarga` (o endereço) busca de novo a cada troca de tela,
 * para o número baixar logo depois que a pessoa resolve uma pendência.
 */
export function usePendencias(modulo: Modulo | null, perfis: readonly Perfil[], recarga: string): Pendencias {
  const [pendencias, setPendencias] = useState<{ modulo: string; valores: Pendencias }>({ modulo: '', valores: {} })
  const chaves = (modulo?.funcoes ?? [])
    .flatMap((f) => [f.pendencia, ...(f.subfuncoes ?? []).map((s) => s.pendencia)])
    .filter((c): c is ChavePendencia => c !== undefined && tem(perfis, ...CONTAGENS[c].quem))
  const assinatura = chaves.join(',')
  const nomeModulo = modulo?.chave ?? ''

  useEffect(() => {
    if (!assinatura) return
    let ativo = true
    const lista = assinatura.split(',') as ChavePendencia[]
    void Promise.all(lista.map((c) => CONTAGENS[c].contar())).then((numeros) => {
      if (!ativo) return
      const valores: Pendencias = {}
      lista.forEach((c, i) => {
        const n = numeros[i]
        if (n !== null && n !== undefined) valores[c] = n
      })
      setPendencias({ modulo: nomeModulo, valores })
    })
    return () => {
      ativo = false
    }
  }, [assinatura, nomeModulo, recarga])

  // ao trocar de módulo, os números do anterior não valem
  return pendencias.modulo === nomeModulo ? pendencias.valores : {}
}
