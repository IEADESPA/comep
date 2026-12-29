// As sobras do ponta a ponta no comep-teste (issue #131, 09/12/2026): as rodadas cortadas no meio deixam abertos os
// associados, as pessoas e as igrejas "E2E …", com as cobranças deles. O banco de teste fica lento (o gerar_cobrancas
// passa por cada associado aberto) e a verificação do PR cai por tempo. interno.arquivar_sobras_e2e (migrações
// 20261209140000 e 20261210140000, no máximo 3 s por chamada), pelo roteiro testes/dados/arquivar-sobras-e2e.sql (à mão, corte de 3 horas) e pelo
// public.arquivar_sobras_e2e (o e2e, no começo da rodada, corte de 1 hora), arquiva (só arquivado_em; nada se apaga)
// o que é claramente do e2e: o nome com a palavra "E2E", criado antes do corte. Só age no banco marcado como de teste
// (interno.ambiente.de_teste, que a produção tem como "não"); quem uma regra do banco não deixa arquivar é pulado.
// Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { before, describe, it } from 'node:test'
import { como, criarBanco, criarUsuario, darPerfil, erroComCodigo } from './ambiente.ts'

const ROTEIRO = readFileSync(new URL('../dados/arquivar-sobras-e2e.sql', import.meta.url), 'utf8')

const TABELAS = ['igrejas', 'pessoas', 'associados', 'cobrancas', 'notificacoes', 'perfis_acesso'] as const

const FORA_DO_TESTE = /só se arquivam no banco de TESTE/
const SEM_PERMISSAO = /Sem permissão\./
const recusaComMensagem = (codigo: string, mensagem: RegExp) => (erro: unknown) =>
  erroComCodigo(codigo)(erro) && mensagem.test((erro as Error).message)

type Contas = Record<string, number>

/** O banco de teste imitado: a marca de ambiente (como o dono do banco faz uma vez no comep-teste) e a igreja das sementes. */
async function bancoDeTeste(): Promise<{ db: PGlite; denominacao: string }> {
  const db = await criarBanco()
  await db.exec('update interno.ambiente set de_teste = true')
  const denominacao = (await db.query<{ id: string }>("insert into public.denominacoes (nome) values ('Denominação das Sobras (fictícia)') returning id")).rows[0].id
  await db.query("insert into public.igrejas (nome, denominacao_id) values ('Igreja Fictícia A (teste)', $1)", [denominacao])
  return { db, denominacao }
}

/** Quantas linhas há e quantas estão arquivadas em cada tabela que a limpeza toca (para provar que nada muda). */
async function fotografia(db: PGlite): Promise<Record<string, string>> {
  const foto: Record<string, string> = {}
  for (const t of TABELAS) {
    const r = (await db.query<{ n: number; a: number }>(
      `select count(*)::int as n, count(*) filter (where arquivado_em is not null)::int as a from public.${t}`,
    )).rows[0]
    foto[t] = `${r.n} linhas, ${r.a} arquivadas`
  }
  return foto
}

/** Uma pessoa com login, associada, com uma cobrança aberta e outra cancelada, e um aviso; "dias" atrás. */
async function associado(db: PGlite, nome: string, email: string, dias: number) {
  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const usuario = await criarUsuario(db, email, nome)
  const pessoa = (await um<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).id
  const assoc = (
    await um<{ id: string }>(
      "insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01') returning id",
      [pessoa],
    )
  ).id
  const aberta = (
    await um<{ id: string }>(
      `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
       values ($1, 2026, 'mensal', '2026-05-01', '2026-05-10', 'nao_presidente', 20) returning id`,
      [pessoa],
    )
  ).id
  const cancelada = (
    await um<{ id: string }>(
      `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor, situacao, observacao)
       values ($1, 2026, 'mensal', '2026-04-01', '2026-04-10', 'nao_presidente', 20, 'cancelada', 'Cancelada no teste (fictícia).') returning id`,
      [pessoa],
    )
  ).id
  const aviso = (
    await um<{ id: string }>(
      "insert into public.notificacoes (pessoa_id, tipo, titulo, texto) values ($1, 'recado', 'Aviso fictício', 'Texto fictício') returning id",
      [pessoa],
    )
  ).id
  const quando = `now() - interval '${dias} days'`
  await db.query(`update public.pessoas set criado_em = ${quando} where id = $1`, [pessoa])
  await db.query(`update public.associados set criado_em = ${quando} where id = $1`, [assoc])
  return { usuario, pessoa, assoc, aberta, cancelada, aviso }
}

describe('Sobras do e2e — no banco de teste, o roteiro arquiva só o que é do e2e e antigo, e nada se apaga', () => {
  let db: PGlite
  const id: Record<string, string> = {}
  let antes: Record<string, number>
  let resultado: Contas

  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]
  const arquivado = async (tabela: string, chave: string) =>
    (await um<{ a: boolean }>(`select arquivado_em is not null as a from public.${tabela} where id = $1`, [chave])).a
  const contar = async () => {
    const total: Record<string, number> = {}
    for (const t of TABELAS) total[t] = (await um<{ n: number }>(`select count(*)::int as n from public.${t}`)).n
    return total
  }
  const rodarRoteiro = async () => (await db.query<{ arquivadas: Contas }>(ROTEIRO)).rows[0].arquivadas

  before(async () => {
    const banco = await bancoDeTeste()
    db = banco.db
    const igreja = async (nome: string, dias: number) => {
      const i = (await um<{ id: string }>('insert into public.igrejas (nome, denominacao_id) values ($1, $2) returning id', [nome, banco.denominacao])).id
      await db.query(`update public.igrejas set criado_em = now() - interval '${dias} days' where id = $1`, [i])
      return i
    }
    id.marca = (await um<{ id: string }>("select id from public.igrejas where nome = 'Igreja Fictícia A (teste)'")).id
    await db.query("update public.igrejas set criado_em = now() - interval '30 days' where id = $1", [id.marca])
    id.igrejaVelha = await igreja('Igreja do Pastor E2E mwqiv-computador', 18)
    id.igrejaNova = await igreja('Igreja E2E mxgj-celular', 0) // uma rodada em curso: fica
    id.igrejaDeVerdade = await igreja('Igreja Batista Esperança (fictícia)', 40) // sem "E2E": fica
    id.igrejaPalavra = await igreja('Igreja Nova E2Evangelho (fictícia)', 40) // "E2E" só dentro da palavra: fica
    id.igrejaMinuscula = await igreja('Igreja e2e minúscula (fictícia)', 40) // os testes escrevem "E2E" maiúsculo: fica

    const velho = await associado(db, 'Troca E2E mwzaxnk', 'troca.velho@sobras.local', 12)
    const novo = await associado(db, 'Auxiliar E2E mxgibr', 'auxiliar.novo@sobras.local', 0)
    const deVerdade = await associado(db, 'Ministro de Teste', 'ministro.fixo@sobras.local', 25)
    const minusculo = await associado(db, 'Troca e2e minúscula', 'troca.minuscula@sobras.local', 12)
    // as sobras que uma regra do banco não deixa arquivar (interno.proteger_associado): ficam inteiras, contadas à parte
    const desligado = await associado(db, 'Associado Termo E2E mwy-celular', 'desligado@sobras.local', 12)
    await db.query("update public.associados set situacao = 'desligado' where id = $1", [desligado.assoc])
    const comMandato = await associado(db, 'Candidato AGO E2E mwx-computador', 'mandato@sobras.local', 12)
    await db.query(
      "insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, 'conselheiro_fiscal', current_date - 30, current_date + 300)",
      [comMandato.pessoa],
    )
    Object.assign(id, {
      pessoaVelha: velho.pessoa, assocVelho: velho.assoc, abertaVelha: velho.aberta, canceladaVelha: velho.cancelada, avisoVelho: velho.aviso,
      pessoaNova: novo.pessoa, assocNovo: novo.assoc, abertaNova: novo.aberta,
      pessoaFixa: deVerdade.pessoa, assocFixo: deVerdade.assoc, abertaFixa: deVerdade.aberta, avisoFixo: deVerdade.aviso,
      pessoaMinuscula: minusculo.pessoa, assocMinusculo: minusculo.assoc,
      pessoaDesligada: desligado.pessoa, assocDesligado: desligado.assoc, abertaDesligada: desligado.aberta, avisoDesligada: desligado.aviso,
      pessoaMandato: comMandato.pessoa, assocMandato: comMandato.assoc, abertaMandato: comMandato.aberta, avisoMandato: comMandato.aviso,
    })
    antes = await contar()
    resultado = await rodarRoteiro()
  })

  it('arquiva a igreja, a pessoa, o associado, a cobrança aberta e os avisos do e2e antigo, e devolve as contas', async () => {
    assert.equal(await arquivado('igrejas', id.igrejaVelha), true)
    assert.equal(await arquivado('pessoas', id.pessoaVelha), true)
    assert.equal(await arquivado('associados', id.assocVelho), true)
    assert.equal(await arquivado('cobrancas', id.abertaVelha), true)
    assert.equal(await arquivado('notificacoes', id.avisoVelho), true)
    assert.deepEqual(resultado, { cobrancas: 1, avisos: 1, associados: 1, pessoas: 1, igrejas: 1, pulados: 2, faltam: 0 })
  })

  it('só a cobrança ABERTA é arquivada: a cancelada (e a paga, que é histórico do caixa) fica como está', async () => {
    assert.equal(await arquivado('cobrancas', id.canceladaVelha), false)
  })

  it('não toca na rodada em curso (criada há menos de 3 horas)', async () => {
    assert.equal(await arquivado('igrejas', id.igrejaNova), false)
    assert.equal(await arquivado('pessoas', id.pessoaNova), false)
    assert.equal(await arquivado('associados', id.assocNovo), false)
    assert.equal(await arquivado('cobrancas', id.abertaNova), false)
  })

  it('não toca no que não tem a palavra "E2E", maiúscula (as contas fixas, as sementes, o "e2e" minúsculo)', async () => {
    assert.equal(await arquivado('igrejas', id.marca), false)
    assert.equal(await arquivado('igrejas', id.igrejaDeVerdade), false)
    assert.equal(await arquivado('igrejas', id.igrejaPalavra), false)
    assert.equal(await arquivado('igrejas', id.igrejaMinuscula), false)
    assert.equal(await arquivado('pessoas', id.pessoaFixa), false)
    assert.equal(await arquivado('associados', id.assocFixo), false)
    assert.equal(await arquivado('cobrancas', id.abertaFixa), false)
    assert.equal(await arquivado('notificacoes', id.avisoFixo), false)
    assert.equal(await arquivado('pessoas', id.pessoaMinuscula), false)
    assert.equal(await arquivado('associados', id.assocMinusculo), false)
  })

  it('quem uma regra do banco não deixa arquivar (desligado; mandato em curso) é pulado inteiro, sem derrubar a limpeza', async () => {
    for (const quem of ['Desligada', 'Mandato']) {
      assert.equal(await arquivado('pessoas', id[`pessoa${quem}`]), false, quem)
      assert.equal(await arquivado('cobrancas', id[`aberta${quem}`]), false, quem)
      assert.equal(await arquivado('notificacoes', id[`aviso${quem}`]), false, quem)
    }
    assert.equal(await arquivado('associados', id.assocDesligado), false)
    assert.equal(await arquivado('associados', id.assocMandato), false)
  })

  it('nada se apaga, e rodar de novo não muda nada (os mesmos dois pulados)', async () => {
    assert.deepEqual(await contar(), antes)
    const marcas = async () =>
      (await db.query<{ t: string; m: string }>(
        `select 'igrejas' t, max(arquivado_em)::text m from public.igrejas union all
         select 'pessoas', max(arquivado_em)::text from public.pessoas union all
         select 'associados', max(arquivado_em)::text from public.associados union all
         select 'cobrancas', max(arquivado_em)::text from public.cobrancas union all
         select 'notificacoes', max(arquivado_em)::text from public.notificacoes`,
      )).rows
    const primeira = await marcas()
    assert.deepEqual(await rodarRoteiro(), { cobrancas: 0, avisos: 0, associados: 0, pessoas: 0, igrejas: 0, pulados: 2, faltam: 0 })
    assert.deepEqual(await marcas(), primeira)
    assert.deepEqual(await contar(), antes)
  })

  it('o corte nunca é de menos de 1 hora atrás (a rodada em curso não é tocada)', async () => {
    await assert.rejects(() => db.query("select interno.arquivar_sobras_e2e(now() - interval '10 minutes')"), erroComCodigo('22023'))
    await assert.rejects(() => db.query('select interno.arquivar_sobras_e2e(null)'), erroComCodigo('22023'))
  })

  it('um erro que não é regra do banco (um defeito) não vira "pulado": a limpeza para inteira, e nada muda', async () => {
    const outra = await associado(db, 'Troca E2E mwdefeito', 'troca.defeito@sobras.local', 12)
    await db.query("update public.notificacoes set titulo = 'Aviso que falha (fictício)' where id = $1", [outra.aviso])
    await db.exec(`
      create function public.falha_de_teste() returns trigger language plpgsql as $$
      begin
        if new.titulo = 'Aviso que falha (fictício)' then
          raise exception 'Defeito de teste (fictício).' using errcode = 'XX000';
        end if;
        return new;
      end $$;
      create trigger falha_de_teste before update on public.notificacoes for each row execute function public.falha_de_teste();`)
    try {
      const antesDoDefeito = await fotografia(db)
      await assert.rejects(rodarRoteiro, erroComCodigo('XX000'))
      assert.deepEqual(await fotografia(db), antesDoDefeito)
      assert.equal(await arquivado('pessoas', outra.pessoa), false)
    } finally {
      await db.exec('drop trigger falha_de_teste on public.notificacoes; drop function public.falha_de_teste();')
    }
  })

  it('outra regra do banco (um P0001 que a fila não conhece) também só pula aquela pessoa, inteira; as outras seguem', async () => {
    const barrada = await associado(db, 'Troca E2E mwregra', 'troca.regra@sobras.local', 12)
    const segue = await associado(db, 'Troca E2E mwsegue', 'troca.segue@sobras.local', 12)
    await db.query("update public.notificacoes set titulo = 'Aviso que a regra barra (fictício)' where id = $1", [barrada.aviso])
    await db.exec(`
      create function public.regra_de_teste() returns trigger language plpgsql as $$
      begin
        if new.titulo = 'Aviso que a regra barra (fictício)' and new.arquivado_em is not null then
          raise exception 'Regra de teste (fictícia).' using errcode = 'P0001';
        end if;
        return new;
      end $$;
      create trigger regra_de_teste before update on public.notificacoes for each row execute function public.regra_de_teste();`)
    try {
      const r = await rodarRoteiro()
      assert.equal(r.pulados, 3, JSON.stringify(r)) // o desligado, o do mandato e esta
      assert.equal(r.faltam, 0, JSON.stringify(r))
      for (const [tabela, chave] of [['pessoas', barrada.pessoa], ['associados', barrada.assoc], ['cobrancas', barrada.aberta], ['notificacoes', barrada.aviso]]) {
        assert.equal(await arquivado(tabela, chave), false, tabela)
      }
      assert.equal(await arquivado('pessoas', segue.pessoa), true)
      assert.equal(await arquivado('notificacoes', segue.aviso), true)
    } finally {
      await db.exec('drop trigger regra_de_teste on public.notificacoes; drop function public.regra_de_teste();')
    }
  })
})

describe('Sobras do e2e — fora do banco de teste (interno.ambiente.de_teste = "não", como na produção), nada muda', () => {
  let db: PGlite
  let presidenciaDeVerdade: string
  let dadoDeVerdade: { pessoa: string; assoc: string; aberta: string; igreja: string }

  const um = async <T>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows[0]

  before(async () => {
    db = await criarBanco() // a marca nasce "não", como na produção
    const denominacao = (await um<{ id: string }>("insert into public.denominacoes (nome) values ('Denominação de Verdade (fictícia)') returning id")).id
    presidenciaDeVerdade = await criarUsuario(db, 'presidente.de.verdade@comep.local', 'Presidente de Verdade (fictício)')
    await darPerfil(db, presidenciaDeVerdade, 'presidencia')
    // um ministro associado cadastra pelo app uma igreja com o nome da igreja das sementes (a guarda antiga caía aqui)
    const ministro = await associado(db, 'Ministro de Verdade (fictício)', 'ministro.de.verdade@comep.local', 30)
    const dados = { nome: 'Igreja Fictícia A (teste)', denominacao_id: denominacao, cnpj: '11.222.333/0001-81', natureza_juridica: 'organizacao_religiosa' }
    await como(db, ministro.usuario, () => db.query('select public.pedir_cadastro_igreja($1::jsonb)', [JSON.stringify(dados)]))
    // o dado DE VERDADE que tem a palavra "E2E" no nome, de 10 dias atrás
    const igreja = (await um<{ id: string }>("insert into public.igrejas (nome, denominacao_id) values ('Comunidade E2E de Parauapebas (fictícia)', $1) returning id", [denominacao])).id
    await db.query("update public.igrejas set criado_em = now() - interval '10 days' where id = $1", [igreja])
    const real = await associado(db, 'Pr. Fulano E2E de Tal (fictício)', 'real.e2e@comep.local', 10)
    dadoDeVerdade = { pessoa: real.pessoa, assoc: real.assoc, aberta: real.aberta, igreja }
  })

  const nadaMudou = async (acao: () => Promise<unknown>) => {
    assert.equal((await um<{ d: boolean }>('select de_teste as d from interno.ambiente')).d, false)
    assert.equal((await um<{ n: number }>("select count(*)::int as n from public.igrejas where nome = 'Igreja Fictícia A (teste)'")).n, 1)
    const antes = await fotografia(db)
    await assert.rejects(acao, recusaComMensagem('42501', FORA_DO_TESTE))
    assert.deepEqual(await fotografia(db), antes)
    const aberto = await um<{ r: boolean[] }>(
      `select array[(select arquivado_em is null from public.igrejas where id = $1), (select arquivado_em is null from public.pessoas where id = $2),
                    (select arquivado_em is null from public.associados where id = $3), (select arquivado_em is null from public.cobrancas where id = $4)] as r`,
      [dadoDeVerdade.igreja, dadoDeVerdade.pessoa, dadoDeVerdade.assoc, dadoDeVerdade.aberta],
    )
    assert.deepEqual(aberto.r, [true, true, true, true])
  }

  it('o dono do banco rodando o roteiro (engano de pasta ou de projeto) para', async () => {
    await nadaMudou(() => db.query(ROTEIRO))
  })

  it('o login com o e-mail do e2e, criado pelo cadastro aberto e promovido a Presidência pelo app, para', async () => {
    const sinal = await associado(db, 'Associado Novo (fictício)', 'e2e.presidencia@example.com', 1)
    await como(db, presidenciaDeVerdade, () => db.query("select public.dar_perfil($1, 'presidencia', 'Vice-presidente (fictício)')", [sinal.pessoa]))
    await nadaMudou(() => como(db, sinal.usuario, () => db.query('select public.arquivar_sobras_e2e()')))
  })

  it('a presidência de verdade cujo login passa a ter o e-mail do e2e também para', async () => {
    await db.query("update auth.users set email = 'e2e.presidencia@example.com' where id = $1", [presidenciaDeVerdade])
    await nadaMudou(() => como(db, presidenciaDeVerdade, () => db.query('select public.arquivar_sobras_e2e()')))
  })

  it('sem a linha em interno.ambiente (a marca sumiu), vale "não": o roteiro para, e nada muda', async () => {
    await db.exec('alter table interno.ambiente disable trigger user; delete from interno.ambiente; alter table interno.ambiente enable trigger user;')
    assert.equal((await um<{ n: number }>('select count(*)::int as n from interno.ambiente')).n, 0)
    const antes = await fotografia(db)
    await assert.rejects(() => db.query(ROTEIRO), recusaComMensagem('42501', FORA_DO_TESTE))
    assert.deepEqual(await fotografia(db), antes)
  })

  it('e no banco marcado como de teste, mas sem a igreja das sementes (a guarda a mais), também para', async () => {
    const outro = await criarBanco()
    await outro.exec('update interno.ambiente set de_teste = true')
    await outro.query("insert into public.denominacoes (nome) values ('Denominação de Fora (fictícia)')")
    const igreja = (
      await outro.query<{ id: string }>(
        "insert into public.igrejas (nome, denominacao_id, criado_em) select 'Igreja E2E mwabc', id, now() - interval '9 days' from public.denominacoes returning id",
      )
    ).rows[0].id
    await assert.rejects(() => outro.query(ROTEIRO), recusaComMensagem('42501', FORA_DO_TESTE))
    const r = await outro.query<{ a: boolean }>('select arquivado_em is not null as a from public.igrejas where id = $1', [igreja])
    assert.equal(r.rows[0].a, false)
  })
})

describe('Sobras do e2e — quem pode chamar public.arquivar_sobras_e2e (o começo da rodada do e2e)', () => {
  let db: PGlite
  let e2ePresidencia: string
  let presidenciaDeVerdade: string
  let ministroE2e: string
  let igrejaVelha: string
  let denominacao: string

  before(async () => {
    const banco = await bancoDeTeste()
    db = banco.db
    denominacao = banco.denominacao
    igrejaVelha = (
      await db.query<{ id: string }>(
        "insert into public.igrejas (nome, denominacao_id) values ('Igreja E2E mwabc', $1) returning id", [banco.denominacao],
      )
    ).rows[0].id
    await db.query("update public.igrejas set criado_em = now() - interval '2 hours' where id = $1", [igrejaVelha])
    e2ePresidencia = await criarUsuario(db, 'e2e.presidencia@example.com', 'Presidência de Teste') // o perfil vem depois
    presidenciaDeVerdade = await criarUsuario(db, 'presidencia@comep.local', 'Presidência Fictícia')
    await darPerfil(db, presidenciaDeVerdade, 'presidencia')
    ministroE2e = await criarUsuario(db, 'e2e.ministro@example.com', 'Ministro de Teste')
    await darPerfil(db, ministroE2e, 'ministro')
  })

  const aberta = async () =>
    (await db.query<{ a: boolean }>('select arquivado_em is null as a from public.igrejas where id = $1', [igrejaVelha])).rows[0].a

  it('o visitante nem chega à função; o ministro do e2e, a presidência de verdade e o login do e2e SEM o perfil de presidência recebem o mesmo "sem permissão"', async () => {
    await assert.rejects(() => como(db, null, () => db.query('select public.arquivar_sobras_e2e()')), erroComCodigo('42501'))
    for (const quem of [ministroE2e, presidenciaDeVerdade, e2ePresidencia]) {
      await assert.rejects(
        () => como(db, quem, () => db.query('select public.arquivar_sobras_e2e()')),
        recusaComMensagem('42501', SEM_PERMISSAO),
      )
    }
    assert.equal(await aberta(), true)
  })

  it('ninguém de fora chama a regra de dentro (interno) direto', async () => {
    for (const quem of [e2ePresidencia, presidenciaDeVerdade]) {
      await assert.rejects(
        () => como(db, quem, () => db.query("select interno.arquivar_sobras_e2e(now() - interval '1 day')")),
        erroComCodigo('42501'),
      )
    }
    assert.equal(await aberta(), true)
  })

  it('a presidência fictícia do e2e (com o perfil) arquiva as sobras de mais de 1 hora e recebe as contas', async () => {
    await darPerfil(db, e2ePresidencia, 'presidencia')
    const r = await como(db, e2ePresidencia, () => db.query<{ r: Contas }>('select public.arquivar_sobras_e2e() as r'))
    assert.deepEqual(r.rows[0].r, { cobrancas: 0, avisos: 0, associados: 0, pessoas: 0, igrejas: 1, pulados: 0, faltam: 0 })
    assert.equal(await aberta(), false)
  })

  it('as duas funções rodam como o dono, com o caminho de busca vazio; a pública só para quem tem login, a de dentro para ninguém da API', async () => {
    const atributos = await db.query<{ funcao: string; dono: boolean; caminho: string[] | null }>(
      `select p.oid::regprocedure::text as funcao, p.prosecdef as dono, p.proconfig as caminho from pg_proc p
       where p.oid in ('interno.arquivar_sobras_e2e(timestamptz)'::regprocedure, 'public.arquivar_sobras_e2e()'::regprocedure)
       order by 1`,
    )
    assert.deepEqual(atributos.rows, [
      { funcao: 'arquivar_sobras_e2e()', dono: true, caminho: ['search_path=""', 'TimeZone=America/Belem'] },
      { funcao: 'interno.arquivar_sobras_e2e(timestamp with time zone)', dono: true, caminho: ['search_path=""', 'TimeZone=America/Belem'] },
    ])
    const pode = async (papel: string, funcao: string) =>
      (await db.query<{ p: boolean }>("select has_function_privilege($1, $2, 'execute') as p", [papel, funcao])).rows[0].p
    assert.equal(await pode('authenticated', 'public.arquivar_sobras_e2e()'), true)
    for (const papel of ['public', 'anon']) assert.equal(await pode(papel, 'public.arquivar_sobras_e2e()'), false, papel)
    for (const papel of ['public', 'anon', 'authenticated']) {
      assert.equal(await pode(papel, 'interno.arquivar_sobras_e2e(timestamptz)'), false, papel)
    }
  })

  // No comep-teste, em 10/12/2026, a primeira chamada do e2e levou 6,7 s para 103 pessoas; quem tem login tem o limite
  // de 8 s por comando. Cada chamada trabalha no máximo uns 3 s e deixa o resto para a próxima rodada ("faltam").
  it('com o banco lento, a chamada para em cerca de 3 s, entre uma pessoa e outra, conta o que falta e a próxima continua de onde parou', async () => {
    const pessoas: string[] = []
    for (let i = 0; i < 20; i++) pessoas.push((await associado(db, `Troca E2E mwlento${i}`, `lento${i}@sobras.local`, 1)).pessoa)
    const igrejaLenta = (
      await db.query<{ id: string }>("insert into public.igrejas (nome, denominacao_id) values ('Igreja E2E mwlenta', $1) returning id", [denominacao])
    ).rows[0].id
    await db.query("update public.igrejas set criado_em = now() - interval '2 hours' where id = $1", [igrejaLenta])
    // um desligado mais novo que as 20 (2,4 horas): pela data, ficaria depois do ponto em que a chamada para
    const desligado = await associado(db, 'Associado Termo E2E mwlentodesligado', 'lento.desligado@sobras.local', 0.1)
    await db.query("update public.associados set situacao = 'desligado' where id = $1", [desligado.assoc])
    const abertas = async () =>
      (await db.query<{ n: number }>('select count(*)::int as n from public.pessoas where id = any($1) and arquivado_em is null', [pessoas])).rows[0].n
    // cada pessoa fica inteira: arquivada com o associado, a cobrança aberta e os avisos, ou aberta com tudo
    const pelaMetade = async () =>
      (await db.query<{ nome: string }>(
        `select p.nome from public.pessoas p
         where p.id = any($1)
           and (select count(distinct x) from unnest(array[
                  p.arquivado_em is not null,
                  (select bool_and(a.arquivado_em is not null) from public.associados a where a.pessoa_id = p.id),
                  (select bool_and(c.arquivado_em is not null) from public.cobrancas c where c.pessoa_id = p.id and c.situacao = 'aberta'),
                  (select bool_and(n.arquivado_em is not null) from public.notificacoes n where n.pessoa_id = p.id)
                ]) x) > 1`,
        [pessoas],
      )).rows.map((r) => r.nome)
    await db.exec(`
      create function public.banco_lento() returns trigger language plpgsql as $$
      begin
        perform pg_sleep(0.25); -- cada aviso arquivado leva 0,25 s: as 20 pessoas levariam 5 s
        return new;
      end $$;
      create trigger banco_lento before update on public.notificacoes for each row execute function public.banco_lento();`)
    try {
      const inicio = Date.now()
      const r = (await como(db, e2ePresidencia, () => db.query<{ r: Contas }>('select public.arquivar_sobras_e2e() as r'))).rows[0].r
      const levou = Date.now() - inicio
      assert.ok(levou < 4500, `levou ${levou} ms`)
      assert.ok(r.pessoas > 0 && r.faltam > 0, JSON.stringify(r))
      // o desligado vem na frente da fila e já conta como pulado: "faltam" não o conta
      assert.equal(r.pulados, 1, JSON.stringify(r))
      assert.equal(r.pessoas + r.faltam, 20)
      assert.equal(await abertas(), r.faltam)
      assert.deepEqual(await pelaMetade(), [])
      // as igrejas não esperam o tempo: saem na mesma chamada, mesmo com pessoas faltando
      assert.equal(r.igrejas, 1, JSON.stringify(r))
      assert.equal((await db.query<{ a: boolean }>('select arquivado_em is not null as a from public.igrejas where id = $1', [igrejaLenta])).rows[0].a, true)
    } finally {
      await db.exec('drop trigger banco_lento on public.notificacoes; drop function public.banco_lento();')
    }
    const r2 = (await como(db, e2ePresidencia, () => db.query<{ r: Contas }>('select public.arquivar_sobras_e2e() as r'))).rows[0].r
    assert.equal(r2.faltam, 0)
    assert.equal(await abertas(), 0)
    assert.deepEqual(await pelaMetade(), [])
  })

  it('quem a regra do banco barra (desligado, falecido, mandato em curso) sai da fila sem ser tentado: na frente da fila, não gasta o tempo da chamada', async () => {
    const barrados: string[] = []
    for (let i = 0; i < 14; i++) {
      const b = await associado(db, `Associado Termo E2E mwbarrado${i}`, `barrado${i}@sobras.local`, 10)
      await db.query("update public.associados set situacao = 'desligado' where id = $1", [b.assoc])
      barrados.push(b.pessoa)
    }
    const falecido = await associado(db, 'Associado Termo E2E mwfalecido', 'falecido@sobras.local', 10)
    await db.query("update public.associados set situacao = 'falecido' where id = $1", [falecido.assoc])
    barrados.push(falecido.pessoa)
    const comMandato = await associado(db, 'Candidato AGO E2E mwmandato', 'mandato.fila@sobras.local', 10)
    await db.query(
      "insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, 'conselheiro_fiscal', current_date - 30, current_date + 300)",
      [comMandato.pessoa],
    )
    barrados.push(comMandato.pessoa)
    for (let i = 0; i < 3; i++) await associado(db, `Troca E2E mwdepois${i}`, `depois${i}@sobras.local`, 2)
    // o mandato que já terminou não barra: sai como os outros
    const exMandato = await associado(db, 'Troca E2E mwexmandato', 'exmandato@sobras.local', 2)
    await db.query(
      "insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, 'conselheiro_fiscal', current_date - 400, current_date - 60)",
      [exMandato.pessoa],
    )
    // o mandato em curso registrado por engano e arquivado também não barra
    const mandatoArquivado = await associado(db, 'Troca E2E mwmandatoarquivado', 'mandato.arquivado@sobras.local', 2)
    await db.query(
      "insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, 'conselheiro_fiscal', current_date - 30, current_date + 300)",
      [mandatoArquivado.pessoa],
    )
    await db.query('update public.mandatos set arquivado_em = now() where pessoa_id = $1', [mandatoArquivado.pessoa])
    await db.exec(`
      create sequence public.tentativas_de_teste;
      create function public.banco_lento() returns trigger language plpgsql as $$
      begin
        perform nextval('public.tentativas_de_teste'); -- conta cada aviso tentado (o nextval não volta atrás)
        perform pg_sleep(0.25); -- os 16 barrados, se fossem tentados, gastariam 4 s
        return new;
      end $$;
      create trigger banco_lento before update on public.notificacoes for each row execute function public.banco_lento();`)
    try {
      const r = (await como(db, e2ePresidencia, () => db.query<{ r: Contas }>('select public.arquivar_sobras_e2e() as r'))).rows[0].r
      // pulados: os 16 daqui e o desligado do teste anterior
      assert.deepEqual(r, { cobrancas: 5, avisos: 5, associados: 5, pessoas: 5, igrejas: 0, pulados: 17, faltam: 0 })
      const tentativas = (
        await db.query<{ n: number }>('select (case when is_called then last_value else 0 end)::int as n from public.tentativas_de_teste')
      ).rows[0].n
      assert.equal(tentativas, 5) // só os avisos dos 3 comuns, do mandato que já terminou e do mandato arquivado
      for (const quem of [exMandato.pessoa, mandatoArquivado.pessoa]) {
        assert.equal((await db.query<{ a: boolean }>('select arquivado_em is not null as a from public.pessoas where id = $1', [quem])).rows[0].a, true)
      }
      const inteirosAbertos = (
        await db.query<{ n: number }>(
          `select count(*)::int as n from public.pessoas p
           where p.id = any($1) and p.arquivado_em is null
             and not exists (select 1 from public.associados a where a.pessoa_id = p.id and a.arquivado_em is not null)
             and not exists (select 1 from public.cobrancas c where c.pessoa_id = p.id and c.situacao = 'aberta' and c.arquivado_em is not null)
             and not exists (select 1 from public.notificacoes n where n.pessoa_id = p.id and n.arquivado_em is not null)`,
          [barrados],
        )
      ).rows[0].n
      assert.equal(inteirosAbertos, 16)
    } finally {
      await db.exec('drop trigger banco_lento on public.notificacoes; drop function public.banco_lento(); drop sequence public.tentativas_de_teste;')
    }
  })
})
