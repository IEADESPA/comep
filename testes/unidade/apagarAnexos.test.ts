// A rotina que apaga o documento da correção 30 dias depois da resposta (LGPD; plano PLANO-igreja-correcao.md, item 3):
// a lógica da Edge Function apagar-anexos (o que apagar do Storage e o que marcar no banco), a rotina inteira com um
// Supabase de mentira (o portão de 27/11/2026, importante 2) e as travas do script que a liga
// (scripts/ligar-apagar-anexos.mjs). Rodar: npm test
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { emLotes, type ParaApagar, type ParaApagarLimpeza, planoDaLimpeza, planoDeApagar } from '../../supabase/functions/apagar-anexos/regras.ts'
import { atenderPedido, type BancoDaRotina } from '../../supabase/functions/apagar-anexos/rotina.ts'
import { AGENDA, conferirArgumentos, lerArgumentos, REF_PRODUCAO } from '../../scripts/ligar-apagar-anexos-regras.mjs'

const PESSOA = '0b9c1f6e-3a1d-4c55-9e0a-5d7b8c9d0e1f'
const TESTE = 'abcdefghij0123456789'
const SEGREDO = 'segredo-de-mentira-com-mais-de-20-letras'

type Chamada = { tipo: 'rpc' | 'balde' | 'remove'; nome: string; argumentos?: unknown }

/**
 * O Supabase de mentira: o Storage é um conjunto de caminhos; a marca do banco (anexos_apagados) imita a de verdade,
 * que só marca o que já não está no Storage.
 */
function supabaseDeMentira(opcoes: {
  lista?: ParaApagar[]
  arquivos?: string[]
  listaFalha?: boolean
  removeFalha?: (lote: string[]) => boolean
  /** o Storage responde sem erro e não apaga (o arquivo fica) */
  removeNaoApaga?: boolean
  marcaFalha?: boolean
  /** os arquivos de quem teve os dados apagados (#97): a lista sai do que ainda está no Storage */
  limpeza?: ParaApagarLimpeza[]
  limpezaFalha?: boolean
}) {
  const chamadas: Chamada[] = []
  const guardados = new Set(opcoes.arquivos ?? [...(opcoes.lista ?? []).map((l) => l.caminho), ...(opcoes.limpeza ?? []).map((l) => l.caminho)])
  let criado = 0
  const banco: BancoDaRotina = {
    rpc: async (nome, argumentos) => {
      chamadas.push({ tipo: 'rpc', nome, argumentos })
      if (nome === 'anexos_para_apagar') {
        return opcoes.listaFalha ? { data: null, error: { message: 'fora do ar' } } : { data: opcoes.lista ?? [], error: null }
      }
      if (nome === 'anexos_apagados') {
        if (opcoes.marcaFalha) return { data: null, error: { message: 'fora do ar' } }
        const caminhos = (argumentos as { p_caminhos: string[] }).p_caminhos
        return { data: caminhos.filter((c) => !guardados.has(c)).length, error: null }
      }
      if (nome === 'rotina_de_apagar_falhou') return { data: 2, error: null }
      if (nome === 'arquivos_da_limpeza') {
        if (opcoes.limpezaFalha) return { data: null, error: { message: 'fora do ar' } }
        return { data: (opcoes.limpeza ?? []).filter((l) => guardados.has(l.caminho)), error: null }
      }
      return { data: null, error: { message: `função desconhecida: ${nome}` } }
    },
    storage: {
      from: (balde) => {
        chamadas.push({ tipo: 'balde', nome: balde })
        return {
          remove: async (lote) => {
            chamadas.push({ tipo: 'remove', nome: balde, argumentos: [...lote] })
            if (opcoes.removeFalha?.(lote)) return { data: null, error: { message: 'Storage fora do ar' } }
            const saiu = opcoes.removeNaoApaga ? [] : lote.filter((c) => guardados.delete(c))
            return { data: saiu.map((name) => ({ name })), error: null }
          },
        }
      },
    },
  }
  return {
    ambiente: {
      segredo: SEGREDO,
      banco: () => {
        criado++
        return banco
      },
    },
    chamadas,
    guardados,
    criado: () => criado,
  }
}

const post = (cabecalhos: Record<string, string> = { 'x-comep-apagar': SEGREDO }) =>
  new Request('https://exemplo.invalid/functions/v1/apagar-anexos', { method: 'POST', headers: cabecalhos })

async function corpo(r: Response): Promise<Record<string, unknown>> {
  return (await r.json()) as Record<string, unknown>
}

const doPrazo = (n: number) => `${PESSOA}/prova-${n}.pdf`
/** a 2ª fase (#97) sem nada para apagar */
const SEM_LIMPEZA = { apagados: 0, recusados: 0, lotes_com_falha: 0, nao_apagados: 0 }
const CODIGO = '0123456789abcdef0123456789abcdef'
const fotoLimpeza = (n: number): ParaApagarLimpeza => ({ balde: 'documentos', caminho: `pessoas/${PESSOA}/foto-${n}.jpg` })

describe('apagar-anexos: o que apagar e o que marcar', () => {
  it('o documento do prazo é apagado e marcado; o arquivo solto só é apagado (não tem linha no banco)', () => {
    const plano = planoDeApagar([
      { caminho: `${PESSOA}/cnh.jpg`, motivo: 'prazo' },
      { caminho: `${PESSOA}/rg-trocado.pdf`, motivo: 'solto' },
    ])
    assert.deepEqual(plano, {
      apagar: [`${PESSOA}/cnh.jpg`, `${PESSOA}/rg-trocado.pdf`],
      marcar: [`${PESSOA}/cnh.jpg`],
      recusados: 0,
    })
  })

  it('o caminho fora do formato do balde não é apagado (nem a pasta inteira, nem outro balde, nem subir de pasta)', () => {
    const plano = planoDeApagar([
      { caminho: `${PESSOA}/`, motivo: 'prazo' },
      { caminho: `${PESSOA}`, motivo: 'solto' },
      { caminho: `${PESSOA}/../outra/cnh.jpg`, motivo: 'prazo' },
      { caminho: `${PESSOA}/sub/cnh.jpg`, motivo: 'prazo' },
      { caminho: 'igrejas/cartao.pdf', motivo: 'prazo' },
      { caminho: `${PESSOA}/.oculto`, motivo: 'solto' },
      { caminho: `${PESSOA}/ok.pdf`, motivo: 'qualquer' },
    ])
    assert.deepEqual(plano, { apagar: [], marcar: [], recusados: 7 })
  })

  it('o mesmo caminho repetido (a lista do prazo e a do solto) vai uma vez só', () => {
    const plano = planoDeApagar([
      { caminho: `${PESSOA}/cnh.jpg`, motivo: 'prazo' },
      { caminho: `${PESSOA}/cnh.jpg`, motivo: 'solto' },
      { caminho: `${PESSOA}/cnh.jpg`, motivo: 'prazo' },
    ])
    assert.deepEqual(plano, { apagar: [`${PESSOA}/cnh.jpg`], marcar: [`${PESSOA}/cnh.jpg`], recusados: 0 })
  })

  it('a lista vazia (ou que não é lista) não apaga nada', () => {
    assert.deepEqual(planoDeApagar([]), { apagar: [], marcar: [], recusados: 0 })
    assert.deepEqual(planoDeApagar(null), { apagar: [], marcar: [], recusados: 0 })
  })

  it('os lotes do Storage têm no máximo o tamanho pedido', () => {
    assert.deepEqual(emLotes(['a', 'b', 'c', 'd', 'e'], 2), [['a', 'b'], ['c', 'd'], ['e']])
    assert.deepEqual(emLotes([], 100), [])
    assert.throws(() => emLotes(['a'], 0))
  })
})

describe('apagar-anexos: a rotina inteira (o pedido, o Storage e o banco de mentira)', () => {
  it('só o POST; sem o segredo certo, 401 sem chamar nada (nem criar o cliente com a chave do servidor)', async () => {
    const s = supabaseDeMentira({ lista: [{ caminho: doPrazo(1), motivo: 'prazo' }] })
    const get = await atenderPedido(new Request('https://exemplo.invalid/', { method: 'GET' }), s.ambiente)
    assert.equal(get.status, 405)
    for (const cabecalhos of [
      {},
      { 'x-comep-apagar': 'errado' },
      { 'x-comep-apagar': SEGREDO.slice(0, -1) },
      { 'x-comep-apagar': `${SEGREDO}x` },
      { 'x-comep-apagar': '' },
      { 'x-comep-envio': SEGREDO },
    ]) {
      assert.equal((await atenderPedido(post(cabecalhos), s.ambiente)).status, 401, JSON.stringify(cabecalhos))
    }
    // o segredo configurado curto demais (ou vazio) não vale nem quando o cabeçalho é igual
    for (const curto of ['', 'curto']) {
      const r = await atenderPedido(post({ 'x-comep-apagar': curto }), { ...s.ambiente, segredo: curto })
      assert.equal(r.status, 401)
    }
    assert.equal(s.criado(), 0)
    assert.deepEqual(s.chamadas, [])
    assert.deepEqual([...s.guardados], [doPrazo(1)])
  })

  it('sem a URL ou a chave do servidor, 500 sem apagar', async () => {
    const r = await atenderPedido(post(), { segredo: SEGREDO, banco: () => null })
    assert.equal(r.status, 500)
  })

  it('apaga só no balde correcoes, marca só o do prazo e responde só com números', async () => {
    const s = supabaseDeMentira({
      lista: [
        { caminho: doPrazo(1), motivo: 'prazo' },
        { caminho: `${PESSOA}/solto.jpg`, motivo: 'solto' },
      ],
    })
    const r = await atenderPedido(post(), s.ambiente)
    assert.equal(r.status, 200)
    const texto = JSON.stringify(await corpo(r))
    assert.deepEqual(JSON.parse(texto), { apagados: 2, marcados: 1, recusados: 0, lotes_com_falha: 0, nao_apagados: 0, limpeza: SEM_LIMPEZA })
    assert.ok(!texto.includes(PESSOA), 'nenhum caminho na resposta')
    assert.deepEqual(
      s.chamadas.filter((c) => c.tipo !== 'rpc').map((c) => c.nome),
      ['correcoes', 'correcoes'],
    )
    assert.deepEqual(s.chamadas.find((c) => c.nome === 'anexos_apagados')?.argumentos, { p_caminhos: [doPrazo(1)] })
    assert.ok(!s.chamadas.some((c) => c.nome === 'rotina_de_apagar_falhou'), 'sem aviso de falha')
    assert.equal(s.guardados.size, 0)
  })

  it('o Storage falha num lote: nada dele é marcado, e a secretaria e o administrador técnico são avisados', async () => {
    const lista = Array.from({ length: 150 }, (_, i) => ({ caminho: doPrazo(i), motivo: 'prazo' }))
    const s = supabaseDeMentira({ lista, removeFalha: (lote) => lote.includes(doPrazo(0)) })
    const r = await atenderPedido(post(), s.ambiente)
    assert.equal(r.status, 500)
    assert.deepEqual(await corpo(r), { apagados: 50, marcados: 50, recusados: 0, lotes_com_falha: 1, nao_apagados: 100, limpeza: SEM_LIMPEZA })
    const marcados = s.chamadas.filter((c) => c.nome === 'anexos_apagados').flatMap((c) => (c.argumentos as { p_caminhos: string[] }).p_caminhos)
    assert.equal(marcados.length, 50)
    assert.ok(!marcados.includes(doPrazo(0)), 'o do lote que falhou não é marcado')
    assert.deepEqual(s.chamadas.filter((c) => c.nome === 'rotina_de_apagar_falhou').map((c) => c.argumentos), [{ p_nao_apagados: 100 }])
    // os lotes têm no máximo 100
    assert.deepEqual(s.chamadas.filter((c) => c.tipo === 'remove').map((c) => (c.argumentos as string[]).length), [100, 50])
  })

  it('o Storage responde sem erro mas o arquivo fica: o banco não marca, e a rotina avisa', async () => {
    const s = supabaseDeMentira({ lista: [{ caminho: doPrazo(1), motivo: 'prazo' }], removeNaoApaga: true })
    const r = await atenderPedido(post(), s.ambiente)
    assert.equal(r.status, 500)
    assert.deepEqual(await corpo(r), { apagados: 0, marcados: 0, recusados: 0, lotes_com_falha: 0, nao_apagados: 1, limpeza: SEM_LIMPEZA })
    assert.deepEqual(s.chamadas.filter((c) => c.nome === 'rotina_de_apagar_falhou').map((c) => c.argumentos), [{ p_nao_apagados: 1 }])
  })

  it('depois de uma restauração do banco: o arquivo que já saiu do Storage é marcado, sem aviso', async () => {
    const s = supabaseDeMentira({ lista: [{ caminho: doPrazo(1), motivo: 'prazo' }], arquivos: [] })
    const r = await atenderPedido(post(), s.ambiente)
    assert.equal(r.status, 200)
    assert.deepEqual(await corpo(r), { apagados: 0, marcados: 1, recusados: 0, lotes_com_falha: 0, nao_apagados: 0, limpeza: SEM_LIMPEZA })
    assert.ok(!s.chamadas.some((c) => c.nome === 'rotina_de_apagar_falhou'))
  })

  it('a lista não vem: não apaga nada e avisa', async () => {
    const s = supabaseDeMentira({ listaFalha: true })
    const r = await atenderPedido(post(), s.ambiente)
    assert.equal(r.status, 500)
    assert.ok(!s.chamadas.some((c) => c.tipo === 'remove'))
    assert.deepEqual(s.chamadas.filter((c) => c.nome === 'rotina_de_apagar_falhou').map((c) => c.argumentos), [{ p_nao_apagados: 0 }])
  })

  it('a marca no banco falha: os arquivos já saíram; a rotina avisa', async () => {
    const s = supabaseDeMentira({ lista: [{ caminho: doPrazo(1), motivo: 'prazo' }], marcaFalha: true })
    const r = await atenderPedido(post(), s.ambiente)
    assert.equal(r.status, 500)
    assert.equal((await corpo(r)).apagados, 1)
    assert.deepEqual(s.chamadas.filter((c) => c.nome === 'rotina_de_apagar_falhou').map((c) => c.argumentos), [{ p_nao_apagados: 0 }])
  })

  it('o caminho fora do formato não é apagado, e a rotina avisa (o arquivo ficaria para sempre)', async () => {
    const s = supabaseDeMentira({ lista: [{ caminho: `${PESSOA}/doc..final.pdf`, motivo: 'solto' }] })
    const r = await atenderPedido(post(), s.ambiente)
    assert.equal(r.status, 500)
    assert.deepEqual(await corpo(r), { apagados: 0, marcados: 0, recusados: 1, lotes_com_falha: 0, nao_apagados: 1, limpeza: SEM_LIMPEZA })
    assert.ok(!s.chamadas.some((c) => c.tipo === 'remove'))
    assert.deepEqual(s.chamadas.filter((c) => c.nome === 'rotina_de_apagar_falhou').map((c) => c.argumentos), [{ p_nao_apagados: 1 }])
  })

  it('a lista da correção não vem, mas a da limpeza roda do mesmo jeito', async () => {
    const s = supabaseDeMentira({ listaFalha: true, limpeza: [fotoLimpeza(1)] })
    const r = await atenderPedido(post(), s.ambiente)
    assert.equal(r.status, 500)
    assert.deepEqual((await corpo(r)).limpeza, { ...SEM_LIMPEZA, apagados: 1 })
    assert.equal(s.guardados.size, 0)
  })

  it('o index.ts só liga a rotina: o segredo APAGAR_SEGREDO e a chave do servidor', () => {
    const index = readFileSync(join(import.meta.dirname, '../../supabase/functions/apagar-anexos/index.ts'), 'utf8')
    assert.match(index, /Deno\.env\.get\('APAGAR_SEGREDO'\)/)
    assert.match(index, /Deno\.env\.get\('SUPABASE_SERVICE_ROLE_KEY'\)/)
    assert.match(index, /Deno\.serve\(\(pedido(: Request)?\) =>\s*atenderPedido\(pedido, /)
    assert.ok(!/\.remove\(|\.rpc\(/.test(index), 'a lógica fica na rotina.ts, que tem teste')
  })
})

describe('apagar-anexos, 2ª fase: os arquivos de quem teve os dados apagados (#97)', () => {
  it('no balde documentos, só a foto e o comprovante do título da pasta da pessoa; no credenciais, a foto da pasta do código', () => {
    const plano = planoDaLimpeza([
      { balde: 'documentos', caminho: `pessoas/${PESSOA}/foto-1.jpg` },
      { balde: 'documentos', caminho: `pessoas/${PESSOA}/comprovante-1.pdf` },
      { balde: 'credenciais', caminho: `${CODIGO}/foto-1.jpg` },
      { balde: 'documentos', caminho: `pessoas/${PESSOA}/foto-1.jpg` },
    ])
    assert.deepEqual(plano, {
      porBalde: { documentos: [`pessoas/${PESSOA}/foto-1.jpg`, `pessoas/${PESSOA}/comprovante-1.pdf`], credenciais: [`${CODIGO}/foto-1.jpg`] },
      recusados: 0,
    })
  })

  it('o comprovante de pagamento, outro balde, outra pasta, subir de pasta e a pasta inteira ficam (e contam como recusados)', () => {
    const plano = planoDaLimpeza([
      { balde: 'documentos', caminho: `pessoas/${PESSOA}/pagamento-1.pdf` },
      { balde: 'documentos', caminho: `pessoas/${PESSOA}/` },
      { balde: 'documentos', caminho: `pessoas/${PESSOA}/../outra/foto-1.jpg` },
      { balde: 'documentos', caminho: `pessoas/${PESSOA}/sub/foto-1.jpg` },
      { balde: 'documentos', caminho: `${PESSOA}/foto-1.jpg` },
      { balde: 'correcoes', caminho: `${PESSOA}/rg.pdf` },
      { balde: 'atas', caminho: 'ata-1.pdf' },
      { balde: 'credenciais', caminho: `${CODIGO}/../x.jpg` },
      { balde: 'credenciais', caminho: `${CODIGO}` },
      { balde: 'credenciais', caminho: `${CODIGO}x/foto.jpg` },
      { balde: 'documentos', caminho: 42 } as unknown as ParaApagarLimpeza,
    ])
    assert.deepEqual(plano, { porBalde: {}, recusados: 11 })
    assert.deepEqual(planoDaLimpeza(null), { porBalde: {}, recusados: 0 })
  })

  it('apaga cada balde, confere pela lista do banco e responde só com números', async () => {
    const s = supabaseDeMentira({ limpeza: [fotoLimpeza(1), fotoLimpeza(2), { balde: 'credenciais', caminho: `${CODIGO}/foto-1.jpg` }] })
    const r = await atenderPedido(post(), s.ambiente)
    assert.equal(r.status, 200)
    const texto = JSON.stringify(await corpo(r))
    assert.deepEqual(JSON.parse(texto).limpeza, { apagados: 3, recusados: 0, lotes_com_falha: 0, nao_apagados: 0 })
    assert.ok(!texto.includes(PESSOA) && !texto.includes(CODIGO), 'nenhum caminho na resposta')
    assert.deepEqual(
      s.chamadas.filter((c) => c.tipo === 'remove').map((c) => c.nome),
      ['documentos', 'credenciais'],
    )
    assert.equal(s.chamadas.filter((c) => c.nome === 'arquivos_da_limpeza').length, 2, 'a lista de novo, para conferir')
    assert.ok(!s.chamadas.some((c) => c.nome === 'rotina_de_apagar_falhou'))
    assert.equal(s.guardados.size, 0)
  })

  it('o Storage falha ou não apaga: conta como não apagado e responde 500', async () => {
    const falha = supabaseDeMentira({ limpeza: [fotoLimpeza(1)], removeFalha: () => true })
    const r1 = await atenderPedido(post(), falha.ambiente)
    assert.equal(r1.status, 500)
    assert.deepEqual((await corpo(r1)).limpeza, { apagados: 0, recusados: 0, lotes_com_falha: 1, nao_apagados: 1 })
    assert.ok(!falha.chamadas.some((c) => c.nome === 'rotina_de_apagar_falhou'), 'quem avisa desta fase é o banco (interno.rodar_limpeza_dados)')

    const fica = supabaseDeMentira({ limpeza: [fotoLimpeza(1), fotoLimpeza(2)], removeNaoApaga: true })
    const r2 = await atenderPedido(post(), fica.ambiente)
    assert.equal(r2.status, 500)
    assert.deepEqual((await corpo(r2)).limpeza, { apagados: 0, recusados: 0, lotes_com_falha: 0, nao_apagados: 2 })
    assert.ok(!fica.chamadas.some((c) => c.nome === 'rotina_de_apagar_falhou'))
  })

  it('a lista da limpeza não vem: não apaga nada dela e responde 500; a correção segue normal', async () => {
    const s = supabaseDeMentira({ lista: [{ caminho: doPrazo(1), motivo: 'prazo' }], limpezaFalha: true })
    const r = await atenderPedido(post(), s.ambiente)
    assert.equal(r.status, 500)
    const c = await corpo(r)
    assert.equal(c.marcados, 1)
    assert.ok(typeof (c.limpeza as { erro?: string }).erro === 'string')
    assert.ok(!s.chamadas.some((x) => x.nome === 'rotina_de_apagar_falhou'))
  })

  it('o caminho fora do formato (o comprovante de pagamento) não é apagado, e a rotina responde 500', async () => {
    const s = supabaseDeMentira({ limpeza: [{ balde: 'documentos', caminho: `pessoas/${PESSOA}/pagamento-1.pdf` }] })
    const r = await atenderPedido(post(), s.ambiente)
    assert.equal(r.status, 500)
    assert.deepEqual((await corpo(r)).limpeza, { apagados: 0, recusados: 1, lotes_com_falha: 0, nao_apagados: 1 })
    assert.ok(!s.chamadas.some((c) => c.tipo === 'remove'))
    assert.equal(s.guardados.size, 1)
  })
})

describe('ligar a rotina de apagar: as travas', () => {
  it('sem o projeto, ou com um projeto mal escrito, não faz nada', () => {
    assert.match(conferirArgumentos(lerArgumentos([])) ?? '', /Diga o projeto/)
    assert.match(conferirArgumentos(lerArgumentos(['--remote=curto'])) ?? '', /Diga o projeto/)
    assert.equal(conferirArgumentos(lerArgumentos([`--remote=${TESTE}`])), null)
  })

  it('a produção só com --e-o-lancamento (a confirmação digitada vem depois)', () => {
    const semAviso = lerArgumentos([`--remote=${REF_PRODUCAO}`])
    assert.equal(semAviso.producao, true)
    assert.match(conferirArgumentos(semAviso) ?? '', /produção só no lançamento/)
    assert.equal(conferirArgumentos(lerArgumentos([`--remote=${REF_PRODUCAO}`, '--e-o-lancamento'])), null)
    assert.equal(lerArgumentos([`--remote=${TESTE}`]).producao, false)
  })

  it('roda uma vez por dia, de madrugada em Parauapebas (06h30 UTC = 03h30 de Belém)', () => {
    assert.equal(AGENDA, '30 6 * * *')
  })
})
