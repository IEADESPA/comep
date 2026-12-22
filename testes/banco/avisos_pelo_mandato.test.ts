// Issue #193: os avisos automáticos à diretoria chegam também a quem tem o cargo só pelo mandato (a diretoria empossada,
// sem o perfil dado à mão), e não a quem já saiu do COMEP. Quem é cada perfil hoje vem de interno.pessoas_com_perfil_ou_cargo
// (a da #182); interno.pessoas_com_perfil só vê o perfil dado à mão e fica para o administrador técnico, que não é cargo.
//
//   - "Cobranças novas geradas" e "A rotina das cobranças falhou": a tesouraria; sem ninguém nela, a presidência.
//   - "Rever os perfis de acesso" (31/01/2027): a presidência.
//   - "A rotina que apaga os documentos falhou": o administrador técnico e a secretaria.
//
// E um teste que impede aviso novo à diretoria só pelo perfil dado à mão. Dados de mentira. Rodar: npm test

import type { PGlite } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { before, describe, it } from 'node:test'
import { CADASTRADO_HA_TEMPO, criarBanco, criarUsuario, darPerfil } from './ambiente.ts'

/** 03h00 de Parauapebas (06h00 UTC) do dia dado: a hora da rotina das cobranças. */
const madrugada = (dia: string) => `${dia} 06:00:00+00`

const A_MAO = { tesAMao: 'tesouraria', presAMao: 'presidencia', secAMao: 'secretaria', admin: 'admin_tecnico' } as const
const PELO_MANDATO = { tesMandato: 'primeiro_tesoureiro', presMandato: 'presidente', secMandato: 'primeiro_secretario' } as const
type Quem = keyof typeof A_MAO | keyof typeof PELO_MANDATO | 'mandatoAcabou' | 'saiu' | 'saiuComMandato'

/**
 * As funções que avisam e leem perfis_acesso, com o motivo: só o aviso à própria pessoa do perfil, nunca à diretoria
 * (a regra 2 do primeiro teste).
 */
const AVISAM_A_PROPRIA_PESSOA: Record<string, string> = {
  'interno.dar_perfil': 'avisa quem acabou de receber o perfil',
  // os perfis com data (#102): a presidência, esta sim, vem de interno.pessoas_com_perfil_ou_cargo_em
  'interno.mudar_data_do_perfil': 'avisa a pessoa do perfil que a data mudou',
  'interno.dar_os_7_dias': 'avisa quem deixou o cargo que o perfil sai em 7 dias',
  'interno.cuidar_dos_perfis': 'avisa a pessoa de que o perfil dela vence em 7 dias',
}

describe('Os avisos da diretoria chegam também a quem tem o cargo só pelo mandato (#193)', () => {
  let db: PGlite
  const u = {} as Record<Quem, string>
  const pessoaDe = async (usuario: string) =>
    (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [usuario])).rows[0].id
  const associar = async (pessoaId: string) =>
    db.query(
      `insert into public.associados (pessoa_id, forma_admissao, admitido_em, criado_em)
       values ($1, 'cadastro_inicial', '2021-06-01', $2::timestamptz)`,
      [pessoaId, CADASTRADO_HA_TEMPO],
    )
  const mandato = async (quem: Quem, cargo: string, inicio: number, fim: number) =>
    db.query(
      `insert into public.mandatos (pessoa_id, cargo, inicio, fim)
       values ($1, $2::public.cargo, current_date + $3::int, current_date + $4::int)`,
      [await pessoaDe(u[quem]), cargo, inicio, fim],
    )
  /** Quem recebeu o aviso da chave (os nomes do teste, em ordem). */
  const quemRecebeu = async (chave: string) => {
    const { rows } = await db.query<{ usuario_id: string }>(
      `select p.usuario_id from public.notificacoes n join public.pessoas p on p.id = n.pessoa_id where n.chave like $1`,
      [chave],
    )
    return rows.map((r) => (Object.keys(u) as Quem[]).find((q) => u[q] === r.usuario_id) ?? r.usuario_id).sort()
  }
  /** Um associado novo de mentira, para a rodada seguinte da rotina ter cobrança nova a gerar. */
  let novos = 0
  const novoAssociado = async () => {
    novos += 1
    const id = (await db.query<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [`Associado Novo ${novos} de Teste`])).rows[0].id
    await associar(id)
    return id
  }
  const rodarCobrancas = async (dia: string) =>
    (await db.query<{ n: number }>('select interno.rodar_cobrancas($1::timestamptz) as n', [madrugada(dia)])).rows[0].n

  before(async () => {
    db = await criarBanco()
    for (const quem of [...Object.keys(A_MAO), ...Object.keys(PELO_MANDATO), 'mandatoAcabou', 'saiu', 'saiuComMandato'] as Quem[]) {
      u[quem] = await criarUsuario(db, `${quem}@teste.local`, `Fulano ${quem} de Teste`)
    }
    for (const [quem, perfil] of Object.entries(A_MAO)) await darPerfil(db, u[quem as Quem], perfil)
    // a diretoria empossada: o perfil vem do mandato de hoje, sem linha em perfis_acesso
    for (const quem of [...Object.keys(PELO_MANDATO), 'mandatoAcabou', 'saiu', 'saiuComMandato'] as Quem[]) await associar(await pessoaDe(u[quem]))
    for (const [quem, cargo] of Object.entries(PELO_MANDATO)) await mandato(quem as Quem, cargo, -10, 900)
    // o mandato que acabou não conta (três cargos, um depois do outro, todos já vencidos)
    await mandato('mandatoAcabou', 'vice_presidente', -900, -700)
    await mandato('mandatoAcabou', 'segundo_tesoureiro', -690, -500)
    await mandato('mandatoAcabou', 'segundo_secretario', -490, -11)
    // quem saiu do COMEP com o mandato correndo
    await mandato('saiuComMandato', 'segundo_tesoureiro', -10, 900)
    await db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [await pessoaDe(u.saiuComMandato)])
    // quem saiu do COMEP e ficou com a linha do perfil dado à mão (a última presidência que sai fica com ela; não vale)
    await db.query("update public.associados set situacao = 'desligado' where pessoa_id = $1", [await pessoaDe(u.saiu)])
    for (const perfil of ['tesouraria', 'presidencia', 'secretaria']) await darPerfil(db, u.saiu, perfil)
  })

  it('nenhuma função avisa a diretoria só pelo perfil dado à mão', async () => {
    const { rows: funcoes } = await db.query<{ nome: string; fonte: string; devolve: string }>(
      `select n.nspname || '.' || p.proname as nome, p.prosrc as fonte, pg_get_function_result(p.oid) as devolve
         from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        where n.nspname in ('interno', 'public')`,
    )
    // 1. interno.pessoas_com_perfil (só o perfil dado à mão) serve só para o administrador técnico, que não é cargo
    const soAMao = funcoes.flatMap((f) =>
      [...f.fonte.matchAll(/interno\.pessoas_com_perfil\s*\(([^)]*)\)/g)]
        .map((m) => ({ funcao: f.nome, perfis: m[1].replace(/\s+/g, '') }))
        .filter((uso) => uso.perfis !== "array['admin_tecnico']::public.perfil_acesso[]"),
    )
    assert.deepEqual(soAMao, [], 'aviso à diretoria usa interno.pessoas_com_perfil_ou_cargo, que vê também o cargo do mandato')
    // 2. quem avisa não escolhe as pessoas lendo perfis_acesso. A exceção é o aviso só à própria pessoa do perfil
    const avisamLendoPerfis = funcoes
      .filter((f) => /notificar\s*\(|insert\s+into\s+public\.notificacoes/i.test(f.fonte) && /perfis_acesso/.test(f.fonte))
      .map((f) => f.nome)
      .filter((nome) => !(nome in AVISAM_A_PROPRIA_PESSOA))
    assert.deepEqual(
      avisamLendoPerfis,
      [],
      'estas funções avisam e leem perfis_acesso. Se o aviso vai à diretoria, escolha quem recebe por ' +
        'interno.pessoas_com_perfil_ou_cargo. Se vai só à própria pessoa do perfil, acrescente a função a ' +
        'AVISAM_A_PROPRIA_PESSOA, no alto deste teste, com o motivo.',
    )
    // 3. as listas de pessoas (uuid[] ou setof uuid) tiradas de perfis_acesso são só estas: uma nova, para a diretoria,
    //    esqueceria o mandato
    const listas = funcoes
      .filter((f) => /^(uuid\[\]|SETOF uuid)$/.test(f.devolve) && /perfis_acesso/.test(f.fonte))
      .map((f) => f.nome)
      .sort()
    assert.deepEqual(
      listas,
      [
        'interno.pessoas_com_perfil',
        'interno.pessoas_com_perfil_ou_cargo_em',
        'interno.pessoas_do_comep',
        'interno.pessoas_do_comep_termo',
        // a conta de quem fica com a Presidência quando todas venceram (#102): não escolhe quem recebe aviso
        'interno.presidencia_de_reserva',
      ],
      'lista nova de pessoas tirada de perfis_acesso: para a diretoria, use interno.pessoas_com_perfil_ou_cargo (ou a _em, num dia dado)',
    )
  })

  it('a regra de quem tem o perfil é uma só: a de hoje (pessoas_com_perfil_ou_cargo) chama a do dia com o dia de hoje', async () => {
    const { rows } = await db.query<{ fonte: string }>(
      "select p.prosrc as fonte from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'interno' and p.proname = 'pessoas_com_perfil_ou_cargo'",
    )
    assert.equal(rows.length, 1)
    assert.equal(rows[0].fonte.replace(/\s+/g, ' ').trim(), 'select interno.pessoas_com_perfil_ou_cargo_em(p_perfis, current_date);')
  })

  it('"A rotina que apaga os documentos falhou" chega ao administrador técnico e à secretaria, também à do mandato', async () => {
    await db.query('select interno.rotina_de_apagar_falhou(2)')
    assert.deepEqual(await quemRecebeu('apagar-anexos-falhou:%'), ['admin', 'secAMao', 'secMandato'])
  })

  it('"Rever os perfis de acesso" (31/01/2027) chega à presidência, também à do mandato', async () => {
    await db.query("select interno.gerar_avisos_do_dia_em('2027-01-31', true)")
    assert.deepEqual(await quemRecebeu('revisar-perfis:%'), ['presAMao', 'presMandato'])
  })

  describe('a rotina das cobranças (os passos seguem em ordem: a tesouraria vai saindo)', () => {
    before(async () => {
      // um defeito de mentira só para um associado: a rotina gera os outros e avisa a falha
      const falha = await novoAssociado()
      await db.exec(`
        create function public.falha_de_teste() returns trigger language plpgsql as $$
        begin
          if new.pessoa_id = '${falha}' then raise exception 'falha de teste'; end if;
          return new;
        end $$;
        create trigger falha_de_teste before insert on public.cobrancas for each row execute function public.falha_de_teste();
      `)
    })

    it('"Cobranças novas geradas" e "A rotina das cobranças falhou" chegam à tesouraria, também à do mandato', async () => {
      assert.ok((await rodarCobrancas('2027-04-30')) > 0)
      assert.deepEqual(await quemRecebeu('cobrancas-geradas:2027-04-30'), ['tesAMao', 'tesMandato'])
      assert.deepEqual(await quemRecebeu('cobrancas-falhou:2027-04-30'), ['admin', 'tesAMao', 'tesMandato'])
    })

    it('sem a tesouraria dada à mão, o tesoureiro do mandato recebe (a presidência, não)', async () => {
      await db.query("update public.perfis_acesso set arquivado_em = now() where perfil = 'tesouraria' and pessoa_id = $1", [await pessoaDe(u.tesAMao)])
      await novoAssociado()
      assert.ok((await rodarCobrancas('2027-05-01')) > 0)
      assert.deepEqual(await quemRecebeu('cobrancas-geradas:2027-05-01'), ['tesMandato'])
      assert.deepEqual(await quemRecebeu('cobrancas-falhou:2027-05-01'), ['admin', 'tesMandato'])
    })

    it('sem ninguém na tesouraria (quem saiu do COMEP não conta), o aviso vai para a presidência, também à do mandato', async () => {
      await db.query("update public.mandatos set arquivado_em = now() where cargo = 'primeiro_tesoureiro'")
      await novoAssociado()
      assert.ok((await rodarCobrancas('2027-05-02')) > 0)
      assert.deepEqual(await quemRecebeu('cobrancas-geradas:2027-05-02'), ['presAMao', 'presMandato'])
      assert.deepEqual(await quemRecebeu('cobrancas-falhou:2027-05-02'), ['admin', 'presAMao', 'presMandato'])
    })
  })
})

// "Rever os perfis de acesso" vai à presidência do dia do aviso (o dia que a rotina recebe), não à do relógio do banco:
// o mandato que começa ou acaba perto de 31/01/2027 conta pelo dia do aviso. Datas fixas, num banco só deste caso, para o
// teste valer em qualquer dia (em dezembro de 2026, o relógio veria o contrário: quem sai ainda no mandato, quem toma
// posse ainda fora dele).
describe('"Rever os perfis de acesso" olha a presidência do dia do aviso (#193)', () => {
  it('quem toma posse antes de 31/01/2027 recebe; quem saiu do cargo antes, não', async () => {
    const db = await criarBanco()
    const pessoa: Record<string, string> = {}
    for (const [quem, inicio, fim] of [
      ['saiuAntes', '2025-02-01', '2027-01-19'],
      ['tomouPosse', '2027-01-20', '2027-02-10'],
    ]) {
      pessoa[quem] = (await db.query<{ id: string }>('insert into public.pessoas (nome) values ($1) returning id', [`Presidente ${quem} de Teste`])).rows[0].id
      await db.query(
        `insert into public.associados (pessoa_id, forma_admissao, admitido_em, criado_em)
         values ($1, 'cadastro_inicial', '2021-06-01', $2::timestamptz)`,
        [pessoa[quem], CADASTRADO_HA_TEMPO],
      )
      await db.query("insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, 'presidente', $2, $3)", [pessoa[quem], inicio, fim])
    }
    await db.query("select interno.gerar_avisos_do_dia_em('2027-01-31', true)")
    const { rows } = await db.query<{ nome: string }>(
      "select p.nome from public.notificacoes n join public.pessoas p on p.id = n.pessoa_id where n.chave like 'revisar-perfis:%'",
    )
    assert.deepEqual(rows.map((r) => r.nome), ['Presidente tomouPosse de Teste'])
  })
})
