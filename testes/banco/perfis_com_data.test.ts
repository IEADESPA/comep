// Os perfis de acesso com data (issue #102; tela 32.3, aprovada em 22/12/2026, com as respostas P8, P9 e P10):
//   * todo perfil dado à mão tem o último dia em que vale, no máximo o fim do mandato da diretoria (P8); sem mandato
//     registrado, no máximo 1 ano;
//   * a publicação não muda o perfil de ninguém; quem ficar sem data até 31/01/2027 passa a valer até o fim do mandato (P9);
//   * vencida a data, o perfil deixa de valer na hora; a rotina do dia só arruma a lista e avisa 7 dias antes;
//   * quem deixa o cargo, sem decisão da presidência, perde o dado à mão no 7º dia (P10); a Presidência de quem a assembleia
//     tirou de presidente ou vice sai na hora, também a sem data (31/12/2026);
//   * havendo quem presida (pelo cargo ou na data), toda Presidência vencida cai; sem ninguém, fica uma, a dada por último:
//     ninguém fica trancado para fora.
// Dados fictícios. Rodar: npm test

import assert from 'node:assert/strict'
import { before, beforeEach, describe, it } from 'node:test'
import { aplicarMigracao, como, criarBanco, criarUsuario, darPerfil, erroComCodigo, hojeEmBelem } from './ambiente.ts'

const SEM_PERMISSAO = '42501'
const BLOQUEADO = 'P0001'
const MIGRACAO = '20261228220000'
const ROTINA = '20261228221000'

/** O dia de hoje em Parauapebas, mais `n` dias (AAAA-MM-DD). */
const dia = (n: number, de = hojeEmBelem()) => {
  const d = new Date(`${de}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
const br = (iso: string) => iso.split('-').reverse().join('/')

/** Uma casa pronta: o banco, gente fictícia e os atalhos. Cada teste começa com a tabela limpa (os perfis de antes, arquivados). */
async function montar(opcoes: { antesDe?: string } = {}) {
  const db = await criarBanco(opcoes)
  const gente: Record<string, { login: string; pessoa: string }> = {}
  const criar = async (apelido: string, nome: string, associado = true) => {
    const login = await criarUsuario(db, `${apelido}@teste.local`, nome)
    const pessoa = (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [login])).rows[0].id
    if (associado) await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [pessoa])
    gente[apelido] = { login, pessoa }
  }
  await criar('paulo', 'Paulo Fictício')
  await criar('andre', 'André Inventado')
  await criar('rute', 'Rute Fictícia')
  await criar('lucas', 'Lucas Inventado')
  await criar('carlos', 'Carlos Fictício')
  await criar('jose', 'José Inventado')
  await criar('tecnico', 'Operador Fictício', false)

  const linhas = async <T>(sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows as T[]
  const um = async <T>(sql: string, params: unknown[] = []) => (await linhas<T>(sql, params))[0]
  const chamar = async <T>(quem: string | null, sql: string, params: unknown[] = []) =>
    (await como(db, quem === null ? null : gente[quem].login, () => db.query(sql, params))).rows[0] as T
  /** uma assembleia instalada */
  const assembleia = async () =>
    (await um<{ id: string }>(
      "insert into public.encontros (tipo, titulo, inicio, local, situacao, convocado_em, instalada_em) values ('age', 'AGE fictícia', now(), 'Sede', 'realizado', now(), now()) returning id",
    )).id
  return {
    db,
    gente,
    linhas,
    um,
    chamar,
    /** o perfil dado pelo dono do banco (na instalação), com a data que se quiser */
    async instalar(quem: string, perfil: string, ate: string | null = null) {
      await darPerfil(db, gente[quem].login, perfil)
      const id = (await um<{ id: string }>('select id from public.perfis_acesso where pessoa_id = $1 and perfil = $2::public.perfil_acesso and arquivado_em is null', [gente[quem].pessoa, perfil])).id
      if (ate) await db.query('update public.perfis_acesso set valido_ate = $2 where id = $1', [id, ate])
      return id
    },
    dar: async (quem: string | null, para: string, perfil: string, ate?: string | null) =>
      (await chamar<{ id: string }>(quem, 'select public.dar_perfil($1, $2::public.perfil_acesso, $3, $4) as id', [gente[para].pessoa, perfil, 'Ajudar na sede', ate ?? null])).id,
    mudar: (quem: string | null, id: string, ate: string | null, motivo = 'Continua ajudando') =>
      chamar(quem, 'select public.mudar_data_do_perfil($1, $2, $3)', [id, ate, motivo]),
    tirar: (quem: string | null, id: string) => chamar(quem, 'select public.tirar_perfil($1, $2)', [id, 'Não precisa mais']),
    tem: async (quem: string, perfil: string) => (await chamar<{ t: boolean }>(quem, `select interno.tenho_perfil('${perfil}') as t`)).t,
    menu: async (quem: string) => (await chamar<{ p: string[] }>(quem, 'select public.meus_perfis() as p')).p,
    /** o perfil vale no dia? */
    vale: async (id: string, quando: string) => (await um<{ v: boolean }>('select interno.perfil_vale(pa, $2) as v from public.perfis_acesso pa where id = $1', [id, quando])).v,
    linha: (id: string) =>
      um<{ ate: string | null; arquivado: boolean; motivo: string | null; motivo_data: string | null; saida: boolean; revista: boolean }>(
        `select valido_ate::text as ate, arquivado_em is not null as arquivado, motivo_retirada as motivo, motivo_data,
                saida_mandato_id is not null as saida, saida_revista as revista from public.perfis_acesso where id = $1`,
        [id],
      ),
    /** a rotina do dia inteira, como no sino, num dia simulado */
    rodar: (quando: string) => db.query('select interno.gerar_avisos_do_dia_em($1, true)', [quando]),
    avisos: async (quem: string) =>
      (await linhas<{ t: string }>("select titulo || ' | ' || texto as t from public.notificacoes where pessoa_id = $1 order by criado_em, titulo", [gente[quem].pessoa])).map((l) => l.t),
    /** o que a tela mostra a quem preside */
    lista: async (quem: string) =>
      (await chamar<{ r: { perfis: { id: string; perfil: string; valido_ate: string | null; guardada: boolean; deixou: { cargo: string } | null }[] } }>(quem, 'select public.prazos_dos_perfis() as r')).r.perfis,
    /** a assembleia (instalada) que tirou alguém do cargo, registrada por quem preside */
    async destituir(quem: string, mandato: string, em: string) {
      await chamar(quem, "select public.encerrar_mandato($1, $2, 'Decisão da assembleia', $3)", [mandato, em, await assembleia()])
    },
    assembleia,
    /** a própria pessoa deixa o cargo */
    renunciar: (quem: string, mandato: string, em: string, motivo = 'Renúncia', encontro: string | null = null) =>
      chamar(quem, 'select public.encerrar_mandato($1, $2, $3, $4)', [mandato, em, motivo, encontro]),
    /** a pergunta da tela, antes de confirmar: encerrando este mandato nesta data, fica ninguém na Presidência? */
    ficaSem: async (quem: string | null, mandato: string, em: string) =>
      (await chamar<{ s: boolean }>(quem, 'select public.fica_sem_presidencia($1, $2) as s', [mandato, em])).s,
    fimDoMandato: (fim: string | null) => db.query('update public.config_credencial set fim_mandato = $1 where id', [fim]),
    /** um mandato registrado (pelo dono do banco), como se já estivesse no sistema desde o começo dele */
    async mandato(quem: string, cargo: string, inicio: string, fim: string) {
      const id = (await um<{ id: string }>('insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, $2::public.cargo, $3, $4) returning id', [gente[quem].pessoa, cargo, inicio, fim])).id
      await db.query('update public.mandatos set criado_em = $2::date where id = $1', [id, inicio])
      return id
    },
    encerrar: (id: string, em: string) =>
      db.query("update public.mandatos set encerrado_em = $2, motivo_encerramento = 'Renúncia' where id = $1", [id, em]),
    async limpar() {
      // só no teste: a próxima história começa sem os perfis, os mandatos e os avisos desta
      await db.exec(`
        set session_replication_role = replica;
        delete from interno.mandatos_encerrados_vistos;
        delete from public.perfis_acesso where perfil <> 'ministro';
        delete from public.mandatos;
        delete from public.notificacoes;
        delete from public.auditoria;
        delete from public.credenciais;
        update public.config_notificacoes set ultimo_dia_gerado = null;
        update public.config_credencial set fim_mandato = null;
        set session_replication_role = origin;`)
    },
  }
}
type Casa = Awaited<ReturnType<typeof montar>>

// Ela troca funções que a da digital (#99) também muda: aplicada depois, desfaria a outra sem dar erro
it('a migração se recusa a entrar depois da digital (#99), e nada muda', async () => {
  const db = await criarBanco({ antesDe: MIGRACAO })
  await db.exec("create function interno.falta_a_digital() returns boolean language sql as 'select false'")
  const retrato = async () => (await db.query(`select p.oid::regprocedure::text as f, md5(pg_get_functiondef(p.oid)) as texto from pg_proc p
    where p.pronamespace in ('interno'::regnamespace, 'public'::regnamespace) and p.prokind = 'f' order by 1`)).rows
  const antes = await retrato()
  await assert.rejects(aplicarMigracao(db, MIGRACAO), /têm de entrar antes da migração da digital \(#99\)/)
  assert.deepEqual(await retrato(), antes)
  assert.equal((await db.query("select 1 from pg_attribute where attrelid = 'public.perfis_acesso'::regclass and attname = 'valido_ate'")).rows.length, 0)
})

describe('A publicação não muda o perfil de ninguém (#102)', () => {
  let c: Casa
  let antes: unknown[]
  const FOTO = 'select id, pessoa_id, perfil, arquivado_em, criado_em, atualizado_em from public.perfis_acesso order by id'

  before(async () => {
    c = await montar({ antesDe: MIGRACAO })
    await darPerfil(c.db, c.gente.paulo.login, 'presidencia')
    await darPerfil(c.db, c.gente.rute.login, 'secretaria')
    await darPerfil(c.db, c.gente.carlos.login, 'tesouraria')
    await darPerfil(c.db, c.gente.jose.login, 'conselho_fiscal')
    await darPerfil(c.db, c.gente.tecnico.login, 'admin_tecnico')
    // o cargo que já tinha acabado antes da publicação
    await c.db.query("insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, 'primeiro_tesoureiro', $2, $3)", [c.gente.carlos.pessoa, dia(-400), dia(-30)])
    antes = await c.linhas(FOTO)
    await aplicarMigracao(c.db, MIGRACAO)
    await aplicarMigracao(c.db, ROTINA)
  })

  it('as linhas ficam iguais, sem data, e todos continuam com o acesso', async () => {
    assert.deepEqual(await c.linhas(FOTO), antes)
    assert.equal((await c.um<{ n: number }>('select count(*)::int as n from public.perfis_acesso where valido_ate is not null')).n, 0)
    for (const [quem, perfil] of [['paulo', 'presidencia'], ['rute', 'secretaria'], ['carlos', 'tesouraria'], ['jose', 'conselho_fiscal'], ['tecnico', 'admin_tecnico']]) {
      assert.equal(await c.tem(quem, perfil), true, quem)
      assert.ok((await c.menu(quem)).includes(perfil), quem)
    }
  })

  it('a rotina do mesmo dia e a de 31/01/2027 não põem data, não tiram e não avisam quem deixou o cargo antes', async () => {
    if (dia(0) <= '2027-01-31') await c.rodar(dia(0))
    await c.rodar('2027-01-31')
    assert.deepEqual(await c.linhas(FOTO), antes)
    assert.deepEqual(await c.avisos('carlos'), [])
  })

  it('o site de antes continua dando perfil, sem a data: vale até a data mais longe que pode', async () => {
    const { id } = await c.chamar<{ id: string }>('paulo', "select public.dar_perfil(p_pessoa_id => $1, p_perfil => 'secretaria', p_motivo => 'Ajudar na sede') as id", [c.gente.lucas.pessoa])
    const maxima = (await c.um<{ d: string }>('select interno.data_maxima_do_perfil(current_date)::text as d')).d
    assert.equal((await c.linha(id)).ate, maxima)
  })
})

describe('Os perfis com data (#102)', () => {
  let c: Casa
  before(async () => {
    c = await montar()
  })
  beforeEach(() => c.limpar())

  describe('dar com a data (P8)', () => {
    it('a data vai no máximo ao fim do mandato; antes de hoje, não; a pessoa sabe a data pelo sino', async () => {
      await c.fimDoMandato(dia(100))
      await c.instalar('paulo', 'presidencia')
      for (const ate of [dia(-1), dia(101)]) await assert.rejects(c.dar('paulo', 'lucas', 'secretaria', ate), erroComCodigo(BLOQUEADO))
      const id = await c.dar('paulo', 'lucas', 'secretaria', dia(20))
      assert.equal((await c.linha(id)).ate, dia(20))
      assert.match((await c.avisos('lucas'))[0], new RegExp(`^Você recebeu o perfil Secretaria \\| Paulo Fictício deu a você o perfil Secretaria no sistema do COMEP, até ${br(dia(20))}\\.`))
      assert.equal((await c.linha(await c.dar('paulo', 'jose', 'conselho_fiscal', dia(100)))).ate, dia(100))
    })

    it('com a diretoria registrada, vale o fim do mandato dela, e não o da credencial', async () => {
      await c.fimDoMandato(dia(100))
      await c.mandato('andre', 'presidente', dia(-10), dia(300))
      await assert.rejects(c.dar('andre', 'lucas', 'secretaria', dia(301)), erroComCodigo(BLOQUEADO))
      assert.equal((await c.linha(await c.dar('andre', 'lucas', 'secretaria', dia(300)))).ate, dia(300))
    })

    it('com a saída já marcada, a data máxima é a do último dia do mandato, e não a do fim antigo', async () => {
      await c.encerrar(await c.mandato('andre', 'presidente', dia(-10), dia(300)), dia(20))
      assert.equal((await c.um<{ d: string }>('select interno.data_maxima_do_perfil(current_date)::text as d')).d, dia(19))
    })

    it('sem mandato registrado, ou com o fim dele no passado, o uso não trava: a data vai até 1 ano', async () => {
      await c.instalar('paulo', 'presidencia')
      const umAno = (await c.um<{ d: string }>("select (current_date + interval '1 year')::date::text as d")).d
      for (const fim of [null, dia(-5)]) {
        await c.fimDoMandato(fim)
        await assert.rejects(c.dar('paulo', 'lucas', 'secretaria', dia(1, umAno)), /no máximo 1 ano, porque o fim do mandato ainda não está registrado/)
        const id = await c.dar('paulo', 'lucas', 'secretaria', umAno)
        assert.equal((await c.linha(id)).ate, umAno)
        await c.tirar('paulo', id)
      }
    })

    it('o Administrador técnico e os perfis automáticos nunca têm data, nem pelo dono do banco', async () => {
      const id = await c.instalar('tecnico', 'admin_tecnico')
      await assert.rejects(c.db.query('update public.perfis_acesso set valido_ate = current_date where id = $1', [id]), erroComCodigo('23514'))
      await assert.rejects(c.db.query("update public.perfis_acesso set valido_ate = current_date where perfil = 'ministro'"), erroComCodigo('23514'))
    })
  })

  describe('mudar a data', () => {
    it('a presidência marca a data nova, com o motivo na auditoria, e a pessoa recebe no sino', async () => {
      await c.fimDoMandato(dia(100))
      await c.instalar('paulo', 'presidencia')
      const id = await c.instalar('lucas', 'secretaria', dia(7))
      await c.mudar('paulo', id, dia(44), 'Continua até o fim do mês')
      assert.equal((await c.linha(id)).ate, dia(44))
      assert.deepEqual(await c.avisos('lucas'), [`O seu perfil Secretaria tem data nova | Agora ele vai até ${br(dia(44))}.`])
      const a = await c.um<{ motivo: string; quem: string; antes: string }>(
        "select dados_depois->>'motivo_data' as motivo, usuario_id as quem, dados_antes->>'valido_ate' as antes from public.auditoria where tabela = 'perfis_acesso' and registro_id = $1 order by id desc limit 1", [id])
      assert.deepEqual(a, { motivo: 'Continua até o fim do mês', quem: c.gente.paulo.login, antes: dia(7) })
    })

    it('só a presidência, nunca no próprio perfil, sempre com o motivo e dentro do limite', async () => {
      await c.fimDoMandato(dia(100))
      const meu = await c.instalar('paulo', 'presidencia')
      const id = await c.instalar('rute', 'secretaria')
      const tecnico = await c.instalar('tecnico', 'admin_tecnico')
      for (const quem of ['rute', 'lucas', 'tecnico', null]) {
        await assert.rejects(c.mudar(quem, id, dia(10)), erroComCodigo(SEM_PERMISSAO))
        await assert.rejects(c.mudar(quem, '00000000-0000-4000-8000-000000000000', dia(10)), erroComCodigo(SEM_PERMISSAO))
      }
      await assert.rejects(c.mudar('paulo', meu, dia(10)), /Ninguém muda a data do próprio perfil/)
      await assert.rejects(c.mudar('paulo', id, dia(10), ' '), /Escreva o motivo/)
      for (const ate of [null, dia(-1), dia(101)]) await assert.rejects(c.mudar('paulo', id, ate), /Escolha uma data de hoje até/)
      await assert.rejects(c.mudar('paulo', tecnico, dia(10)), /Só os perfis dados à mão/)
      await assert.rejects(c.mudar('paulo', '00000000-0000-4000-8000-000000000000', dia(10)), /já não está valendo/)
      assert.equal((await c.linha(id)).ate, null)
    })

    it('o motivo da data não se lê pela API, nem quem deixou o cargo; a data, sim', async () => {
      await c.instalar('paulo', 'presidencia', dia(30))
      for (const coluna of ['motivo_data', 'saida_mandato_id', 'saida_revista']) {
        await assert.rejects(c.chamar('paulo', `select ${coluna} from public.perfis_acesso`), erroComCodigo(SEM_PERMISSAO))
      }
      assert.equal((await c.chamar<{ a: string }>('paulo', "select valido_ate::text as a from public.perfis_acesso where perfil = 'presidencia'")).a, dia(30))
      await assert.rejects(c.chamar('paulo', 'select * from interno.mandatos_encerrados_vistos'), erroComCodigo(SEM_PERMISSAO))
    })
  })

  describe('vencida a data, deixa de valer na hora', () => {
    it('no dia marcado ainda vale; no dia seguinte, não vale em lugar nenhum, mesmo sem a rotina', async () => {
      await c.instalar('paulo', 'presidencia')
      const id = await c.instalar('jose', 'conselho_fiscal', dia(0))
      const conselho = async () => (await c.linhas<{ n: string }>("select nome as n from public.pessoas where id = any (interno.pessoas_com_perfil_ou_cargo(array['conselho_fiscal']::public.perfil_acesso[]))")).map((l) => l.n)
      assert.equal(await c.tem('jose', 'conselho_fiscal'), true)
      assert.deepEqual(await conselho(), ['José Inventado'])
      await c.db.query('update public.perfis_acesso set valido_ate = $2 where id = $1', [id, dia(-1)])
      assert.equal(await c.tem('jose', 'conselho_fiscal'), false)
      assert.deepEqual(await c.menu('jose'), ['ministro'])
      assert.deepEqual(await conselho(), [])
      assert.equal((await c.um<{ p: boolean }>('select interno.tem_poder_de_direcao($1) as p', [c.gente.jose.pessoa])).p, false)
      assert.equal(await c.tem('jose', 'ministro'), true)
      assert.equal((await c.chamar<{ n: number }>('paulo', 'select count(*)::int as n from public.membros_conselho_fiscal()')).n, 0)
    })

    it('o vencido que a rotina ainda não arrumou não se tira nem muda de data, e não impede dar de novo', async () => {
      await c.instalar('paulo', 'presidencia')
      const id = await c.instalar('lucas', 'secretaria', dia(-1))
      await assert.rejects(c.tirar('paulo', id), /já não está valendo/)
      await assert.rejects(c.mudar('paulo', id, dia(5)), /já não está valendo/)
      // também o do outro lado: a Secretaria vencida não barra o Conselho Fiscal
      const novo = await c.dar('paulo', 'lucas', 'conselho_fiscal', dia(5))
      assert.equal((await c.linha(id)).arquivado, true)
      assert.equal((await c.linha(novo)).arquivado, false)
    })

    it('o vencido que a rotina ainda não arrumou não barra o cargo do outro lado, não assina recibo nem recebe os avisos do COMEP', async () => {
      await c.instalar('rute', 'secretaria', dia(-1))
      await c.mandato('rute', 'conselheiro_fiscal', dia(0), dia(300))
      await c.instalar('carlos', 'secretaria', dia(1))
      await assert.rejects(c.mandato('carlos', 'conselheiro_fiscal', dia(0), dia(300)), /já tem perfil do outro lado/)
      const papel = async () =>
        (await c.um<{ p: string | null; a: boolean }>('select interno.papel_de_quem_recebe($1) as p, $1 = any (interno.pessoas_do_comep()) as a', [c.gente.tecnico.pessoa]))
      const id = await c.instalar('tecnico', 'tesouraria', dia(0))
      assert.deepEqual(await papel(), { p: 'Tesouraria do COMEP', a: true })
      await c.db.query('update public.perfis_acesso set valido_ate = $2 where id = $1', [id, dia(-1)])
      assert.deepEqual(await papel(), { p: null, a: false })
    })

    it('a rotina tira da lista o que venceu, com o motivo, e a auditoria diz que foi o sistema, e não quem abriu o sino', async () => {
      await c.instalar('paulo', 'presidencia')
      const id = await c.instalar('lucas', 'secretaria', dia(-1))
      await c.chamar('rute', 'select public.minhas_notificacoes()')
      const l = await c.linha(id)
      assert.equal(l.arquivado, true)
      assert.equal(l.motivo, `A data era ${br(dia(-1))}: o perfil saiu sozinho.`)
      const a = await c.um<{ u: string | null }>("select usuario_id as u from public.auditoria where tabela = 'perfis_acesso' and registro_id = $1 order by id desc limit 1", [id])
      assert.equal(a.u, null)
      // e quem abriu o sino continua sendo quem é
      assert.equal((await c.chamar<{ e: boolean }>('rute', 'select interno.minha_pessoa_id() = $1 as e', [c.gente.rute.pessoa])).e, true)
    })

    it('a tesouraria sem outra pessoa: vence, a presidência continua no Financeiro e pode dar de novo', async () => {
      await c.instalar('paulo', 'presidencia')
      await c.instalar('carlos', 'tesouraria', dia(-1))
      await c.rodar(dia(0))
      assert.equal(await c.tem('carlos', 'tesouraria'), false)
      assert.equal(await c.tem('carlos', 'ministro'), true)
      assert.equal((await c.chamar<{ t: boolean }>('paulo', "select interno.tenho_perfil('tesouraria', 'presidencia') as t")).t, true)
      await c.dar('paulo', 'carlos', 'tesouraria', dia(30))
      assert.equal(await c.tem('carlos', 'tesouraria'), true)
    })

    it('o administrador técnico não vence: nem com a rotina depois de 31/01/2027', async () => {
      const id = await c.instalar('tecnico', 'admin_tecnico')
      await c.instalar('paulo', 'presidencia')
      await c.rodar('2027-02-01')
      await c.rodar('2031-01-01')
      assert.deepEqual([(await c.linha(id)).ate, (await c.linha(id)).arquivado], [null, false])
      assert.equal(await c.tem('tecnico', 'admin_tecnico'), true)
    })
  })

  describe('o último perfil de Presidência nunca vence nem sai sozinho (P10)', () => {
    it('um só presidente: vencido, continua valendo, a rotina não tira, e ele dá os perfis', async () => {
      const id = await c.instalar('paulo', 'presidencia', dia(-60))
      await c.rodar(dia(0))
      assert.equal((await c.linha(id)).arquivado, false)
      assert.equal(await c.tem('paulo', 'presidencia'), true)
      assert.ok((await c.menu('paulo')).includes('presidencia'))
      assert.deepEqual(await c.avisos('paulo'), [])
      await c.dar('paulo', 'lucas', 'secretaria', dia(10))
      await assert.rejects(c.tirar('paulo', id), /último perfil de Presidência/)
    })

    it('vencem juntas e ninguém mais preside: fica uma só, a dada por último, e só ela dá perfis', async () => {
      const a = await c.instalar('paulo', 'presidencia', dia(-1))
      const b = await c.instalar('andre', 'presidencia', dia(-1))
      const quemTem = async () => [await c.tem('paulo', 'presidencia'), await c.tem('andre', 'presidencia')]
      assert.deepEqual(await quemTem(), [false, true])
      await assert.rejects(c.dar('paulo', 'lucas', 'secretaria', dia(10)), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(c.tirar('andre', b), /último perfil de Presidência/)
      await c.rodar(dia(0))
      assert.deepEqual([(await c.linha(a)).arquivado, (await c.linha(b)).arquivado], [true, false])
      // a que fica dá a Presidência a outra pessoa e, então, cai
      await c.dar('andre', 'paulo', 'presidencia', dia(30))
      assert.deepEqual(await quemTem(), [true, false])
      await assert.rejects(c.dar('andre', 'lucas', 'secretaria', dia(10)), erroComCodigo(SEM_PERMISSAO))
      await c.rodar(dia(0))
      assert.equal((await c.linha(b)).arquivado, true)
    })

    it('dadas no mesmo instante: o desempate dá sempre a mesma, e uma só', async () => {
      const ids = [await c.instalar('paulo', 'presidencia', dia(-1)), await c.instalar('andre', 'presidencia', dia(-1)), await c.instalar('rute', 'presidencia', dia(-1))]
      await c.db.exec("set session_replication_role = replica; update public.perfis_acesso set criado_em = '2026-12-01' where perfil = 'presidencia'; set session_replication_role = origin")
      const valem = []
      for (const id of ids) if (await c.vale(id, dia(0))) valem.push(id)
      assert.deepEqual(valem, [ids.toSorted().at(-1)])
    })

    it('com a diretoria nova no cargo, toda Presidência vencida cai, sem exceção, e quem venceu não dá perfil', async () => {
      await c.fimDoMandato(dia(100))
      const ids = [await c.instalar('paulo', 'presidencia', dia(100)), await c.dar('paulo', 'andre', 'presidencia', dia(100)), await c.dar('paulo', 'rute', 'presidencia', dia(100))]
      await c.mandato('lucas', 'presidente', dia(101), dia(800))
      await c.rodar(dia(93))
      for (const quem of ['paulo', 'andre', 'rute']) assert.ok((await c.avisos(quem)).includes(`O seu perfil Presidência vai até ${br(dia(100))} | Precisa de mais tempo? Fale com a presidência.`), quem)
      for (const n of [100, 101, 130, 700]) {
        await c.rodar(dia(n))
        for (const id of ids) assert.equal(await c.vale(id, dia(n)), n === 100, `dia ${n}`)
      }
      // hoje, com a data de 60 dias atrás
      await c.limpar()
      await c.instalar('paulo', 'presidencia', dia(-60))
      const andre = await c.instalar('andre', 'presidencia', dia(-60))
      await c.mandato('lucas', 'vice_presidente', dia(-59), dia(800))
      for (const quem of ['paulo', 'andre']) {
        assert.equal(await c.tem(quem, 'presidencia'), false, quem)
        assert.deepEqual(await c.menu(quem), ['ministro'])
        await assert.rejects(c.dar(quem, 'rute', 'secretaria', dia(30)), erroComCodigo(SEM_PERMISSAO))
      }
      // na lista, das duas, só a guardada (a dada por último), marcada
      assert.deepEqual((await c.lista('lucas')).map((x) => [x.id, x.guardada, x.valido_ate]), [[andre, true, dia(-60)]])
      await c.dar('lucas', 'rute', 'secretaria', dia(30))
    })

    it('a guardada: quem preside vê na lista e tira; a data dela não se muda; tirada, não volta', async () => {
      const id = await c.instalar('paulo', 'presidencia', dia(-5))
      const m = await c.mandato('andre', 'presidente', dia(-10), dia(300))
      await c.mandato('carlos', 'primeiro_tesoureiro', dia(-10), dia(300))
      await c.rodar(dia(0))
      assert.deepEqual((await c.lista('andre')).map((x) => [x.id, x.guardada]), [[id, true]])
      await assert.rejects(c.mudar('andre', id, dia(30)), /já não está valendo/)
      for (const quem of ['paulo', 'carlos', null]) await assert.rejects(c.tirar(quem, id), erroComCodigo(SEM_PERMISSAO))
      await c.tirar('andre', id)
      assert.deepEqual([(await c.linha(id)).arquivado, (await c.linha(id)).motivo], [true, 'Não precisa mais'])
      assert.deepEqual(await c.lista('andre'), [])
      await c.encerrar(m, dia(0))
      assert.equal(await c.tem('paulo', 'presidencia'), false)
    })

    it('a que está valendo não aparece como guardada', async () => {
      const id = await c.instalar('paulo', 'presidencia', dia(-5))
      assert.deepEqual((await c.lista('paulo')).map((x) => [x.id, x.guardada]), [[id, false]])
    })

    it('a guardada volta a valer: a presidência e a secretaria sabem pelo sino, uma vez a cada volta', async () => {
      await c.instalar('paulo', 'presidencia', dia(-5))
      await c.mandato('rute', 'primeiro_secretario', dia(-10), dia(500))
      await c.instalar('lucas', 'secretaria', dia(300))
      await c.mandato('andre', 'presidente', dia(-10), dia(20))
      const aviso = 'O perfil Presidência de Paulo Fictício voltou a valer | Ninguém preside pelo cargo. Ele vale até outra pessoa da Presidência entrar no sistema.'
      const volta = async () => {
        const n = []
        for (const quem of ['paulo', 'rute', 'lucas', 'carlos']) n.push((await c.avisos(quem)).filter((x) => x === aviso).length)
        return n
      }
      for (const n of [0, 1, 20]) await c.rodar(dia(n))
      assert.deepEqual(await volta(), [0, 0, 0, 0])
      for (const n of [21, 22, 23]) await c.rodar(dia(n))
      assert.deepEqual(await volta(), [1, 1, 1, 0])
      // outra diretoria toma posse e também acaba sem sucessor
      await c.mandato('jose', 'presidente', dia(24), dia(40))
      for (const n of [24, 40, 41, 42]) await c.rodar(dia(n))
      assert.deepEqual(await volta(), [2, 2, 2, 0])
    })

    it('a de quem a assembleia tirou do cargo nunca fica guardada; a dada depois, por decisão nova, sim', async () => {
      const id = await c.instalar('paulo', 'presidencia', dia(200))
      const m = await c.mandato('paulo', 'presidente', dia(-300), dia(200))
      await c.mandato('andre', 'vice_presidente', dia(-300), dia(20))
      await c.destituir('andre', m, dia(0))
      assert.deepEqual([(await c.linha(id)).ate, await c.tem('paulo', 'presidencia')], [dia(200), false])
      await c.rodar(dia(1))
      assert.equal((await c.linha(id)).arquivado, true)
      await c.rodar(dia(21))
      assert.equal(await c.vale(id, dia(21)), false)
      // na eleição seguinte, a presidência dá de novo
      const novo = await c.instalar('paulo', 'presidencia', dia(-1))
      assert.equal(await c.vale(novo, dia(21)), true)
    })

    it('com alguém tirado pela assembleia, a de outra pessoa que vence fica guardada', async () => {
      const id = await c.instalar('rute', 'presidencia', dia(3))
      await c.instalar('paulo', 'presidencia', dia(200))
      const m = await c.mandato('paulo', 'presidente', dia(-300), dia(200))
      await c.mandato('andre', 'vice_presidente', dia(-300), dia(5))
      await c.destituir('andre', m, dia(0))
      for (const n of [1, 4, 8]) await c.rodar(dia(n))
      assert.equal(await c.vale(id, dia(8)), true)
    })

    it('quem preside pelo cargo e ainda não tem login não conta; fica sabendo pelo sino, uma vez, e no primeiro acesso a outra cai', async () => {
      const id = await c.instalar('paulo', 'presidencia', dia(-5))
      await c.mandato('lucas', 'presidente', dia(-4), dia(300))
      const login = (l: string | null) => c.db.query('update public.pessoas set usuario_id = $2 where id = $1', [c.gente.lucas.pessoa, l])
      await login(null)
      try {
        assert.equal(await c.tem('paulo', 'presidencia'), true)
        await assert.rejects(c.tirar('paulo', id), /último perfil de Presidência/)
        await c.rodar(dia(0))
        await c.rodar(dia(1))
        assert.deepEqual(await c.avisos('lucas'), [`O perfil Presidência de Paulo Fictício passou da data | A data era ${br(dia(-5))}. Ele continua até outra pessoa da Presidência entrar no sistema.`])
        assert.deepEqual(await c.avisos('paulo'), [])
      } finally {
        await login(c.gente.lucas.login)
      }
      assert.deepEqual([await c.tem('paulo', 'presidencia'), await c.tem('lucas', 'presidencia')], [false, true])
    })

    it('em dias diferentes: o primeiro sai no dia, o que vence por último fica', async () => {
      await c.instalar('paulo', 'presidencia', dia(-10))
      await c.instalar('andre', 'presidencia', dia(-2))
      assert.deepEqual([await c.tem('paulo', 'presidencia'), await c.tem('andre', 'presidencia')], [false, true])
    })

    it('o vencido que a rotina ainda não arrumou não conta como a outra pessoa da Presidência', async () => {
      const id = await c.instalar('paulo', 'presidencia', dia(30))
      await c.instalar('andre', 'presidencia', dia(-1))
      await assert.rejects(c.tirar('paulo', id), /último perfil de Presidência/)
      assert.deepEqual([await c.tem('paulo', 'presidencia'), await c.tem('andre', 'presidencia')], [true, false])
    })

    it('quem não tem login, ou saiu do COMEP, não conta: não dá para ele dar os perfis', async () => {
      await c.instalar('paulo', 'presidencia', dia(-1))
      const sem = (await c.um<{ id: string }>("insert into public.pessoas (nome) values ('Sem Login Fictício') returning id")).id
      await c.db.query("insert into public.perfis_acesso (pessoa_id, perfil) values ($1, 'presidencia')", [sem])
      assert.equal(await c.tem('paulo', 'presidencia'), true)
      await c.rodar(dia(0))
      assert.equal(await c.tem('paulo', 'presidencia'), true)
      const meu = (await c.um<{ id: string }>("select id from public.perfis_acesso where pessoa_id = $1 and perfil = 'presidencia'", [c.gente.paulo.pessoa])).id
      await assert.rejects(c.tirar('paulo', meu), /último perfil de Presidência/)
    })

    it('o cargo acaba sem ninguém na Presidência: a dada por último, que não valia, volta a valer', async () => {
      const outra = await c.instalar('rute', 'presidencia', dia(-5))
      const id = await c.instalar('paulo', 'presidencia', dia(-5))
      const m = await c.mandato('andre', 'presidente', dia(-10), dia(300))
      await c.rodar(dia(0))
      await c.rodar(dia(30))
      assert.deepEqual([(await c.linha(outra)).arquivado, (await c.linha(id)).arquivado], [true, false])
      assert.deepEqual([await c.tem('andre', 'presidencia'), await c.tem('paulo', 'presidencia')], [true, false])
      // a ficha dele continua sendo da presidência, e outro perfil não desfaz a reserva
      assert.equal((await c.um<{ p: boolean }>('select interno.tem_poder_de_direcao($1) as p', [c.gente.paulo.pessoa])).p, true)
      await c.dar('andre', 'paulo', 'secretaria', dia(20))
      assert.equal((await c.linha(id)).arquivado, false)
      await c.encerrar(m, dia(0))
      assert.deepEqual([await c.tem('andre', 'presidencia'), await c.tem('paulo', 'presidencia')], [false, true])
    })

    it('quem passa ao Conselho Fiscal deixa de ser a reserva: a mesma pessoa não fica dos dois lados', async () => {
      const id = await c.instalar('paulo', 'presidencia', dia(-5))
      await c.mandato('andre', 'presidente', dia(-10), dia(300))
      await c.mandato('paulo', 'conselheiro_fiscal', dia(0), dia(300))
      await c.rodar(dia(0))
      assert.equal((await c.linha(id)).arquivado, true)
      const outro = await c.instalar('rute', 'presidencia', dia(-5))
      await c.dar('andre', 'rute', 'conselho_fiscal', dia(20))
      assert.equal((await c.linha(outro)).arquivado, true)
    })

    it('todos sem data, sem mandato: chega 01/02/2027, passa 1 ano, e fica uma na Presidência', async () => {
      await c.instalar('paulo', 'presidencia')
      await c.instalar('andre', 'presidencia')
      await c.rodar('2027-02-01')
      await c.rodar('2028-02-02')
      await c.rodar('2030-01-01')
      const n = (await c.um<{ n: number }>("select count(*)::int as n from public.perfis_acesso pa where perfil = 'presidencia' and interno.perfil_vale(pa, '2030-01-01')")).n
      assert.equal(n, 1)
    })
  })

  describe('quem ficar sem data (P9)', () => {
    it('até 31/01/2027 nada muda; em 01/02 passa a valer até o fim do mandato, e a data já marcada fica', async () => {
      await c.fimDoMandato('2027-05-01')
      const presidente = await c.instalar('paulo', 'presidencia')
      const sem = await c.instalar('jose', 'conselho_fiscal')
      const com = await c.instalar('rute', 'secretaria', '2027-03-10')
      await c.rodar('2027-01-31')
      assert.equal((await c.linha(sem)).ate, null)
      await c.rodar('2027-02-01')
      assert.equal((await c.linha(sem)).ate, '2027-05-01')
      assert.equal((await c.linha(sem)).motivo_data, 'Sem data marcada até 31/01/2027: vale até o fim do mandato.')
      assert.equal((await c.linha(presidente)).ate, '2027-05-01')
      assert.equal((await c.linha(com)).ate, '2027-03-10')
      const a = await c.um<{ u: string | null }>("select usuario_id as u from public.auditoria where tabela = 'perfis_acesso' and registro_id = $1 order by id desc limit 1", [sem])
      assert.equal(a.u, null)
    })

    it('com o mandato vazio, vale 1 ano; a diretoria registrada depois não estica a data sozinha', async () => {
      const sem = await c.instalar('jose', 'conselho_fiscal')
      await c.rodar('2027-02-01')
      assert.equal((await c.linha(sem)).ate, '2028-02-01')
      assert.equal((await c.linha(sem)).motivo_data, 'Sem data marcada até 31/01/2027: vale 1 ano, sem o fim do mandato registrado.')
      await c.fimDoMandato('2031-05-01')
      await c.rodar('2027-06-01')
      assert.equal((await c.linha(sem)).ate, '2028-02-01')
    })

    it('com o fim do mandato já vencido no registro, ninguém perde o acesso de uma vez', async () => {
      await c.fimDoMandato('2026-05-01')
      const sem = await c.instalar('rute', 'secretaria')
      await c.rodar('2027-02-01')
      assert.equal((await c.linha(sem)).ate, '2028-02-01')
    })

    it('ninguém estica o próprio perfil mudando o fim do mandato em Configurações', async () => {
      const corrigir = (quem: string, fim: string | null, era: string | null) => c.chamar(quem, 'select public.corrigir_fim_mandato($1, $2)', [fim, era])
      const posse = (quem: string, fim: string) => c.chamar(quem, 'select public.registrar_novo_mandato($1)', [fim])
      for (const [era, mudar, propria, dosOutros] of [
        ['2027-04-28', () => corrigir('rute', '2039-12-31', '2027-04-28'), '2027-04-28', '2039-12-31'],
        ['2027-04-28', () => posse('rute', '2039-12-31'), '2027-04-28', '2039-12-31'],
        // apagar a data, ou pôr uma que já passou, daria 1 ano
        ['2027-04-28', () => corrigir('rute', null, '2027-04-28'), '2027-04-28', '2028-02-01'],
        ['2027-04-28', () => corrigir('rute', '2026-01-01', '2027-04-28'), '2027-04-28', '2028-02-01'],
        [null, () => corrigir('rute', '2039-12-31', null), '2028-02-01', '2039-12-31'],
        // mais cedo: vale para todos, também para quem mudou
        ['2027-04-28', () => corrigir('rute', '2027-03-31', '2027-04-28'), '2027-03-31', '2027-03-31'],
        [null, () => corrigir('rute', '2027-04-28', null), '2027-04-28', '2027-04-28'],
      ] as const) {
        await c.limpar()
        await c.fimDoMandato(era)
        const presidente = await c.instalar('paulo', 'presidencia')
        const minha = await c.instalar('rute', 'secretaria')
        await mudar()
        await c.rodar('2027-02-01')
        assert.deepEqual([(await c.linha(minha)).ate, (await c.linha(presidente)).ate], [propria, dosOutros], `${era} → ${dosOutros}`)
      }
    })

    it('com a Diretoria registrada, o fim do mandato é o dela: mudar o de Configurações não mexe em perfil nenhum', async () => {
      await c.fimDoMandato('2027-04-28')
      await c.mandato('andre', 'presidente', dia(-10), '2029-04-28')
      const minha = await c.instalar('rute', 'secretaria')
      await c.chamar('rute', "select public.corrigir_fim_mandato('2029-04-28', '2027-04-28')")
      assert.equal((await c.linha(minha)).ate, null)
      await c.rodar('2027-02-01')
      assert.equal((await c.linha(minha)).ate, '2029-04-28')
    })

    it('mudar para mais cedo o fim do mandato não encurta a data já dada', async () => {
      await c.fimDoMandato('2027-04-28')
      const id = await c.instalar('rute', 'secretaria', '2027-04-28')
      await c.instalar('paulo', 'presidencia')
      await c.chamar('paulo', "select public.corrigir_fim_mandato('2027-03-31', '2027-04-28')")
      await c.rodar('2027-02-01')
      assert.equal((await c.linha(id)).ate, '2027-04-28')
    })

    it('o lembrete de 31/01/2027 pede a data de quem está sem', async () => {
      await c.instalar('paulo', 'presidencia')
      await c.rodar('2027-01-31')
      assert.match((await c.avisos('paulo'))[0], /^Rever os perfis de acesso \| .*marque a data de quem está sem data e tire, com o motivo, o que não precisa mais\.$/)
    })
  })

  describe('o aviso de 7 dias', () => {
    it('a pessoa e a presidência são avisadas uma vez, 7 dias antes', async () => {
      await c.instalar('paulo', 'presidencia', dia(90))
      const id = await c.instalar('lucas', 'secretaria', dia(20))
      await c.rodar(dia(12))
      assert.deepEqual(await c.avisos('lucas'), [])
      await c.rodar(dia(13))
      await c.rodar(dia(14))
      assert.deepEqual(await c.avisos('lucas'), [`O seu perfil Secretaria vai até ${br(dia(20))} | Precisa de mais tempo? Fale com a presidência.`])
      assert.deepEqual(await c.avisos('paulo'), [`O perfil de Lucas Inventado vence em 7 dias | Secretaria, até ${br(dia(20))}. A pessoa também foi avisada.`])
      assert.equal((await c.um<{ link: string }>('select link from public.notificacoes where pessoa_id = $1', [c.gente.paulo.pessoa])).link, `/acessos?perfil=${id}`)
      // a data nova conta de novo
      await c.db.query('update public.perfis_acesso set valido_ate = $2 where id = $1', [id, dia(40)])
      await c.rodar(dia(33))
      assert.equal((await c.avisos('lucas')).length, 2)
    })

    it('quem não vai perder o acesso não recebe: o último de Presidência, e quem tem o cargo que dá o mesmo perfil', async () => {
      await c.instalar('paulo', 'presidencia', dia(5))
      await c.instalar('carlos', 'tesouraria', dia(5))
      await c.mandato('carlos', 'primeiro_tesoureiro', dia(-10), dia(300))
      await c.rodar(dia(0))
      assert.deepEqual(await c.avisos('paulo'), [])
      assert.deepEqual(await c.avisos('carlos'), [])
    })
  })

  describe('quem deixa o cargo (P10)', () => {
    it('a saída dá 7 dias ao perfil dado à mão, avisa os dois e, sem decisão, ele sai sozinho', async () => {
      await c.instalar('paulo', 'presidencia')
      const id = await c.instalar('carlos', 'tesouraria', dia(200))
      const m = await c.mandato('carlos', 'primeiro_tesoureiro', dia(-300), dia(300))
      await c.encerrar(m, dia(0))
      assert.deepEqual([(await c.linha(id)).ate, (await c.linha(id)).saida], [dia(7), true])
      assert.equal(await c.tem('carlos', 'tesouraria'), true)
      // os avisos vão com a rotina do dia: quem só troca de cargo não recebe um aviso falso
      assert.deepEqual(await c.avisos('carlos'), [])
      await c.rodar(dia(1))
      assert.deepEqual(await c.avisos('carlos'), [`Você deixou o cargo de 1º tesoureiro | O perfil Tesouraria sai em ${br(dia(7))}; você continua como ministro.`])
      assert.deepEqual(await c.avisos('paulo'), [`Carlos Fictício deixou o cargo de 1º tesoureiro | O perfil Tesouraria, dado à mão, sai sozinho em ${br(dia(7))}.`])
      // no 7º dia ainda está na lista, sem outro aviso; no seguinte, saiu
      await c.rodar(dia(7))
      assert.equal((await c.linha(id)).arquivado, false)
      assert.equal((await c.avisos('carlos')).length, 1)
      await c.rodar(dia(8))
      assert.equal((await c.linha(id)).motivo, `Deixou o cargo de 1º tesoureiro em ${br(dia(0))}: o perfil saiu sozinho.`)
      // e a presidência pode dar de novo
      const novo = await c.dar('paulo', 'carlos', 'tesouraria', dia(30))
      await c.rodar(dia(9))
      assert.deepEqual([(await c.linha(novo)).ate, (await c.linha(novo)).saida], [dia(30), false])
    })

    it('a presidência marca outra data: vale a decisão, e o 7º dia não a desfaz', async () => {
      await c.instalar('paulo', 'presidencia')
      const id = await c.instalar('carlos', 'tesouraria', dia(200))
      await c.encerrar(await c.mandato('carlos', 'primeiro_tesoureiro', dia(-300), dia(300)), dia(0))
      await c.mudar('paulo', id, dia(40))
      await c.rodar(dia(8))
      assert.deepEqual([(await c.linha(id)).ate, (await c.linha(id)).arquivado, (await c.linha(id)).revista], [dia(40), false, true])
    })

    it('a data que já era mais perto fica; a mais longe encurta', async () => {
      await c.instalar('paulo', 'presidencia')
      const perto = await c.instalar('carlos', 'tesouraria', dia(3))
      const longe = await c.instalar('carlos', 'secretaria', dia(90))
      await c.encerrar(await c.mandato('carlos', 'primeiro_tesoureiro', dia(-300), dia(300)), dia(0))
      assert.deepEqual([(await c.linha(perto)).ate, (await c.linha(longe)).ate], [dia(3), dia(7)])
    })

    it('o mandato que termina no dia certo: a rotina do dia seguinte dá os 7 dias, contados da saída', async () => {
      await c.instalar('paulo', 'presidencia')
      const id = await c.instalar('rute', 'secretaria', dia(200))
      await c.mandato('rute', 'primeiro_secretario', dia(-300), dia(2))
      await c.rodar(dia(2))
      assert.equal((await c.linha(id)).ate, dia(200))
      await c.rodar(dia(3))
      assert.equal((await c.linha(id)).ate, dia(9))
    })

    it('a saída marcada para um dia que vem espera o dia; a registrada com atraso conta de hoje, para dar tempo de decidir', async () => {
      await c.instalar('paulo', 'presidencia')
      const depois = await c.instalar('rute', 'secretaria', dia(200))
      await c.encerrar(await c.mandato('rute', 'primeiro_secretario', dia(-300), dia(300)), dia(5))
      assert.equal((await c.linha(depois)).ate, dia(200))
      await c.rodar(dia(5))
      assert.equal((await c.linha(depois)).ate, dia(12))
      const atraso = await c.instalar('carlos', 'tesouraria')
      await c.encerrar(await c.mandato('carlos', 'primeiro_tesoureiro', dia(-300), dia(300)), dia(-20))
      assert.equal((await c.linha(atraso)).ate, dia(7))
    })

    it('quem passa a outro cargo que dá o mesmo perfil não perde o dado à mão', async () => {
      await c.instalar('paulo', 'presidencia')
      const id = await c.instalar('carlos', 'tesouraria', dia(200))
      await c.mandato('carlos', 'primeiro_tesoureiro', dia(-300), dia(-1))
      await c.mandato('carlos', 'segundo_tesoureiro', dia(0), dia(300))
      await c.rodar(dia(0))
      assert.deepEqual([(await c.linha(id)).ate, (await c.linha(id)).saida], [dia(200), false])
    })

    it('troca de cargo no meio do mandato: encerra um e registra o outro, que dá o mesmo perfil; nenhum aviso de saída', async () => {
      await c.instalar('paulo', 'presidencia')
      const id = await c.instalar('carlos', 'tesouraria', dia(200))
      await c.encerrar(await c.mandato('carlos', 'primeiro_tesoureiro', dia(-300), dia(300)), dia(0))
      await c.mandato('carlos', 'segundo_tesoureiro', dia(0), dia(300))
      const { r } = await c.chamar<{ r: { perfis: { perfil: string; nao_sai: boolean; deixou: unknown }[] } }>('paulo', 'select public.prazos_dos_perfis() as r')
      assert.deepEqual(r.perfis.filter((x) => x.perfil === 'tesouraria').map((x) => [x.nao_sai, x.deixou]), [[true, null]])
      for (const n of [0, 1, 8]) await c.rodar(dia(n))
      assert.deepEqual([await c.avisos('carlos'), await c.avisos('paulo')], [[], []])
      assert.equal((await c.linha(id)).ate, dia(200))
      assert.equal(await c.tem('carlos', 'tesouraria'), true)
    })

    it('reeleito no mesmo cargo não deixou o cargo: o perfil de outro tipo, dado à mão, fica com a data dele', async () => {
      await c.instalar('paulo', 'presidencia')
      const id = await c.instalar('carlos', 'secretaria', dia(200))
      await c.mandato('carlos', 'primeiro_tesoureiro', dia(-300), dia(-1))
      await c.mandato('carlos', 'primeiro_tesoureiro', dia(0), dia(300))
      await c.rodar(dia(0))
      assert.deepEqual([(await c.linha(id)).ate, (await c.linha(id)).saida], [dia(200), false])
      assert.deepEqual(await c.avisos('carlos'), [])
    })

    it('o mandato antigo, lançado já acabado, é história: não tira o perfil de hoje, nem ao ser encerrado com atraso', async () => {
      await c.instalar('paulo', 'presidencia')
      const id = await c.instalar('carlos', 'tesouraria', dia(200))
      const m = (await c.um<{ id: string }>("insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, 'primeiro_tesoureiro', $2, $3) returning id", [c.gente.carlos.pessoa, dia(-900), dia(-400)])).id
      await c.chamar('paulo', "select public.encerrar_mandato($1, $2, 'Renúncia antiga', null)", [m, dia(-500)])
      await c.rodar(dia(0))
      assert.deepEqual([(await c.linha(id)).ate, (await c.linha(id)).saida], [dia(200), false])
      assert.deepEqual(await c.avisos('carlos'), [])
    })

    it('a diretoria registrada hoje, com a posse antiga, e a saída com data de antes do registro: é saída, com os 7 dias e os avisos', async () => {
      const id = await c.instalar('paulo', 'presidencia', dia(300))
      const registrar = async (quem: string, cargo: string) =>
        (await c.um<{ id: string }>('insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, $2::public.cargo, $3, $4) returning id', [c.gente[quem].pessoa, cargo, dia(-200), dia(300)])).id
      const m = await registrar('paulo', 'presidente')
      await registrar('andre', 'vice_presidente')
      await c.chamar('paulo', "select public.encerrar_mandato($1, $2, 'Renúncia', null)", [m, dia(-1)])
      assert.deepEqual([(await c.linha(id)).ate, (await c.linha(id)).saida], [dia(6), true])
      assert.deepEqual((await c.lista('andre')).map((x) => x.deixou?.cargo), ['presidente'])
      await c.rodar(dia(1))
      assert.deepEqual(await c.avisos('andre'), [`Paulo Fictício deixou o cargo de presidente | O perfil Presidência, dado à mão, sai sozinho em ${br(dia(6))}.`])
      await c.rodar(dia(7))
      assert.equal((await c.linha(id)).arquivado, false) // guardada, sem valer
      assert.equal(await c.vale(id, dia(7)), false)
    })

    it('encerra e registra o mesmo cargo de novo: a data de antes volta, sem aviso de saída; a já decidida fica', async () => {
      await c.instalar('paulo', 'presidencia')
      for (const [quem, ate, cargo] of [['carlos', dia(200), 'primeiro_tesoureiro'], ['lucas', null, 'segundo_tesoureiro']] as const) {
        const id = await c.instalar(quem, 'secretaria', ate)
        await c.encerrar(await c.mandato(quem, cargo, dia(-300), dia(100)), dia(0))
        assert.equal((await c.linha(id)).ate, dia(7))
        const novo = await c.mandato(quem, cargo, dia(0), dia(300))
        assert.equal((await c.lista('paulo')).find((x) => x.id === id)?.deixou, null)
        await c.rodar(dia(1))
        assert.deepEqual([(await c.linha(id)).ate, (await c.linha(id)).saida], [ate, false], quem)
        assert.deepEqual(await c.avisos(quem), [])
        // a saída de verdade, depois, volta a dar os 7 dias
        await c.encerrar(novo, dia(0))
        assert.deepEqual([(await c.linha(id)).ate, (await c.linha(id)).saida], [dia(7), true], quem)
      }
      const rute = await c.instalar('rute', 'tesouraria', dia(200))
      await c.encerrar(await c.mandato('rute', 'primeiro_secretario', dia(-300), dia(100)), dia(0))
      await c.mudar('paulo', rute, dia(40))
      await c.mandato('rute', 'primeiro_secretario', dia(0), dia(300))
      await c.rodar(dia(1))
      assert.equal((await c.linha(rute)).ate, dia(40))
    })

    it('o mandato reaberto pelo banco e encerrado de novo dá outros 7 dias', async () => {
      await c.instalar('paulo', 'presidencia')
      const id = await c.instalar('carlos', 'tesouraria', dia(200))
      const m = await c.mandato('carlos', 'primeiro_tesoureiro', dia(-300), dia(300))
      await c.encerrar(m, dia(0))
      await c.db.query('update public.mandatos set encerrado_em = null, motivo_encerramento = null where id = $1', [m])
      await c.mudar('paulo', id, dia(200))
      await c.encerrar(m, dia(0))
      assert.deepEqual([(await c.linha(id)).ate, (await c.linha(id)).revista], [dia(7), false])
    })

    it('o mandato que já terminou e foi visto, encerrado depois no papel, não dá outros 7 dias', async () => {
      await c.instalar('paulo', 'presidencia')
      const id = await c.instalar('carlos', 'tesouraria', dia(200))
      const m = await c.mandato('carlos', 'primeiro_tesoureiro', dia(-300), dia(-2))
      await c.rodar(dia(0))
      await c.mudar('paulo', id, dia(100))
      await c.encerrar(m, dia(-5))
      assert.deepEqual([(await c.linha(id)).ate, (await c.linha(id)).revista], [dia(100), true])
    })

    it('o ex-presidente ainda com o perfil: a presidência nova sabe pelo sino, uma vez, também quem entra dias depois; e no 7º dia ele sai', async () => {
      const id = await c.instalar('paulo', 'presidencia')
      const m = await c.mandato('paulo', 'presidente', dia(-700), dia(100))
      await c.mandato('andre', 'vice_presidente', dia(-700), dia(100))
      await c.encerrar(m, dia(0))
      const aviso = `Paulo Fictício deixou o cargo de presidente | O perfil Presidência, dado à mão, sai sozinho em ${br(dia(7))}.`
      await c.rodar(dia(1))
      assert.deepEqual([await c.avisos('andre'), await c.avisos('lucas')], [[aviso], []])
      await c.mandato('lucas', 'presidente', dia(2), dia(100))
      for (const n of [2, 3, 7]) await c.rodar(dia(n))
      assert.deepEqual([await c.avisos('andre'), await c.avisos('lucas')], [[aviso], [aviso]])
      assert.deepEqual(await c.avisos('paulo'), [`Você deixou o cargo de presidente | O perfil Presidência sai em ${br(dia(7))}; você continua como ministro.`])
      assert.equal(await c.vale(id, dia(7)), true)
      for (const n of [8, 25]) {
        await c.rodar(dia(n))
        assert.equal(await c.vale(id, dia(n)), false)
      }
    })

    it('o ex-presidente com a data já decidida pela presidência: quem entra depois também sabe, uma vez', async () => {
      const id = await c.instalar('paulo', 'presidencia')
      await c.mandato('andre', 'vice_presidente', dia(-700), dia(100))
      await c.encerrar(await c.mandato('paulo', 'presidente', dia(-700), dia(100)), dia(0))
      await c.mudar('andre', id, dia(40))
      await c.mandato('lucas', 'presidente', dia(3), dia(100))
      for (const n of [3, 4, 5]) await c.rodar(dia(n))
      assert.deepEqual(await c.avisos('lucas'), [`Paulo Fictício deixou o cargo de presidente | O perfil Presidência, dado à mão, sai sozinho em ${br(dia(40))}.`])
      assert.equal((await c.avisos('paulo')).filter((x) => x.startsWith('Você deixou')).length, 0)
    })

    it('o último perfil de Presidência não sai nem quando a pessoa deixa o cargo, e ninguém recebe um aviso falso', async () => {
      const id = await c.instalar('paulo', 'presidencia')
      await c.instalar('andre', 'secretaria')
      await c.encerrar(await c.mandato('paulo', 'presidente', dia(-300), dia(300)), dia(0))
      await c.rodar(dia(8))
      await c.rodar(dia(60))
      assert.equal((await c.linha(id)).arquivado, false)
      assert.equal((await c.um<{ v: boolean }>('select interno.perfil_vale(pa, $2) as v from public.perfis_acesso pa where id = $1', [id, dia(60)])).v, true)
      assert.deepEqual((await c.avisos('paulo')).filter((t) => /deixou|vence|vai até/.test(t)), [])
    })
  })

  // As respostas da coordenação de 31/12/2026: quem a assembleia tira perde a Presidência na hora, mesmo que não fique ninguém
  describe('quem a assembleia tira de presidente ou de vice perde a Presidência na hora', () => {
    const NINGUEM_MAIS = /último perfil de Presidência/

    it('a sem data e a com data caem na hora, no acesso e no menu; os outros perfis seguem com os 7 dias', async () => {
      for (const ate of [null, dia(200)]) {
        await c.limpar()
        const id = await c.instalar('paulo', 'presidencia', ate)
        const s = await c.instalar('paulo', 'secretaria', ate)
        await c.mandato('andre', 'presidente', dia(-300), dia(300))
        await c.destituir('andre', await c.mandato('paulo', 'vice_presidente', dia(-300), dia(300)), dia(0))
        assert.deepEqual([await c.tem('paulo', 'presidencia'), await c.tem('paulo', 'secretaria')], [false, true], String(ate))
        assert.deepEqual(await c.menu('paulo'), ['ministro', 'secretaria'])
        assert.deepEqual([(await c.linha(id)).ate, (await c.linha(id)).saida], [ate, false])
        assert.deepEqual([(await c.linha(s)).ate, (await c.linha(s)).saida], [dia(7), true])
        assert.deepEqual((await c.lista('andre')).map((x) => x.perfil), ['secretaria'])
        // a rotina tira da lista, avisa os dois uma vez, e a auditoria diz por quê
        for (const n of [1, 2]) await c.rodar(dia(n))
        assert.equal((await c.linha(id)).arquivado, true)
        assert.equal((await c.linha(id)).motivo, `Deixou o cargo de vice-presidente em ${br(dia(0))}, por decisão da assembleia: o perfil saiu na hora.`)
        assert.deepEqual((await c.avisos('paulo')).toSorted(), [
          `Você deixou o cargo de vice-presidente | O perfil Presidência saiu com a decisão da assembleia; você continua como ministro.`,
          `Você deixou o cargo de vice-presidente | O perfil Secretaria sai em ${br(dia(7))}; você continua como ministro.`,
        ])
        assert.deepEqual((await c.avisos('andre')).toSorted(), [
          `Paulo Fictício deixou o cargo de vice-presidente | O perfil Presidência dele saiu com a decisão da assembleia.`,
          `Paulo Fictício deixou o cargo de vice-presidente | O perfil Secretaria, dado à mão, sai sozinho em ${br(dia(7))}.`,
        ])
      }
    })

    it('quem a assembleia também desligou perde tudo na hora, e nenhum aviso diz que continua como ministro', async () => {
      const id = await c.instalar('paulo', 'presidencia')
      await c.mandato('andre', 'presidente', dia(-300), dia(300))
      await c.destituir('andre', await c.mandato('paulo', 'vice_presidente', dia(-300), dia(300)), dia(0))
      const situacao = (s: string) => c.db.query('update public.associados set situacao = $2 where pessoa_id = $1', [c.gente.paulo.pessoa, s])
      await situacao('desligado')
      try {
        assert.equal((await c.linha(id)).arquivado, true)
        await c.rodar(dia(1))
        assert.deepEqual((await c.avisos('paulo')).filter((x) => x.includes('continua')), [])
      } finally {
        await situacao('ativo')
      }
    })

    it('na hora, já não tira a Presidência de ninguém, não dá perfil e não muda data; depois, quem ficou preside', async () => {
      const rute = await c.instalar('rute', 'presidencia', dia(3))
      await c.instalar('paulo', 'presidencia', dia(200))
      await c.destituir('rute', await c.mandato('paulo', 'presidente', dia(-300), dia(300)), dia(0))
      await assert.rejects(c.tirar('paulo', rute), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(c.dar('paulo', 'lucas', 'presidencia', dia(10)), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(c.mudar('paulo', rute, dia(0)), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(c.lista('paulo'), erroComCodigo(SEM_PERMISSAO))
      for (const n of [1, 8, 60]) {
        await c.rodar(dia(n))
        assert.equal(await c.vale(rute, dia(n)), true, `dia ${n}`)
      }
      // a dele não conta como a outra pessoa da Presidência
      await assert.rejects(c.tirar('rute', rute), NINGUEM_MAIS)
    })

    it('com a saída marcada para um dia que ainda vem: preside até o dia, mas não tira a última que ficaria', async () => {
      const paulo = await c.instalar('paulo', 'presidencia')
      const rute = await c.instalar('rute', 'presidencia', dia(200))
      await c.destituir('rute', await c.mandato('paulo', 'presidente', dia(-300), dia(300)), dia(5))
      assert.equal(await c.tem('paulo', 'presidencia'), true)
      await assert.rejects(c.tirar('paulo', rute), NINGUEM_MAIS)
      assert.deepEqual([await c.vale(paulo, dia(4)), await c.vale(paulo, dia(5))], [true, false])
      // também sem o perfil dado à mão: o cargo de quem vai sair não conta
      await c.limpar()
      const outra = await c.instalar('rute', 'presidencia', dia(200))
      const m = await c.mandato('paulo', 'presidente', dia(-300), dia(300))
      await c.destituir('rute', m, dia(5))
      await assert.rejects(c.tirar('paulo', outra), NINGUEM_MAIS)
      // reeleito, com a posse já registrada, conta
      await c.mandato('paulo', 'presidente', dia(5), dia(300))
      await c.tirar('paulo', outra)
    })

    it('reeleito pela mesma assembleia: não saiu, e a Presidência dele continua depois que o mandato novo acaba', async () => {
      const id = await c.instalar('paulo', 'presidencia', dia(200))
      const m = await c.mandato('paulo', 'presidente', dia(-300), dia(20))
      await c.mandato('andre', 'vice_presidente', dia(-300), dia(0))
      await c.destituir('andre', m, dia(0))
      assert.equal(await c.tem('paulo', 'presidencia'), false)
      await c.mandato('paulo', 'presidente', dia(0), dia(100))
      assert.equal(await c.tem('paulo', 'presidencia'), true)
      for (const n of [1, 100, 101, 300]) await c.rodar(dia(n))
      assert.deepEqual([await c.vale(id, dia(101)), await c.vale(id, dia(300))], [true, true])
      assert.deepEqual((await c.avisos('paulo')).filter((x) => x.includes('deixou')), [])
    })

    it('a posse registrada com a data errada, encerrada e registrada de novo: não saiu', async () => {
      await c.instalar('andre', 'presidencia', dia(40))
      const id = await c.instalar('paulo', 'presidencia', dia(50))
      await c.destituir('andre', await c.mandato('paulo', 'presidente', dia(-10), dia(100)), dia(-10))
      await c.mandato('paulo', 'presidente', dia(-8), dia(100))
      for (const n of [0, 60, 101]) await c.rodar(dia(n))
      assert.equal(await c.vale(id, dia(101)), true)
    })

    it('o cargo registrado de novo por engano e desfeito não devolve a Presidência', async () => {
      const id = await c.instalar('paulo', 'presidencia')
      await c.mandato('andre', 'vice_presidente', dia(-300), dia(300))
      await c.destituir('andre', await c.mandato('paulo', 'presidente', dia(-300), dia(300)), dia(0))
      for (const posse of [dia(0), dia(5)]) {
        const engano = await c.mandato('paulo', 'presidente', posse, dia(300))
        await c.chamar('andre', "select public.encerrar_mandato($1, $2, 'Engano', null)", [engano, posse])
        for (const n of [0, 6]) assert.equal(await c.vale(id, dia(n)), false, `posse em ${posse}, dia ${n}`)
      }
    })

    it('dada de novo no mesmo dia, depois da assembleia, vale', async () => {
      await c.mandato('andre', 'vice_presidente', dia(-300), dia(300))
      const velho = await c.instalar('paulo', 'presidencia')
      await c.destituir('andre', await c.mandato('paulo', 'presidente', dia(-300), dia(300)), dia(0))
      const novo = await c.dar('andre', 'paulo', 'presidencia', dia(30))
      assert.deepEqual([(await c.linha(velho)).arquivado, await c.tem('paulo', 'presidencia')], [true, true])
      await c.rodar(dia(1))
      assert.equal((await c.linha(novo)).arquivado, false)
    })

    it('o que vale é a assembleia registrada, e não o texto; a que não existe, ou não foi instalada, é recusada também na renúncia', async () => {
      const id = await c.instalar('paulo', 'presidencia', dia(200))
      const m = await c.mandato('paulo', 'presidente', dia(-300), dia(300))
      const t = await c.mandato('carlos', 'primeiro_tesoureiro', dia(-300), dia(300))
      const naoInstalada = (await c.um<{ id: string }>("insert into public.encontros (tipo, titulo, inicio, local) values ('age', 'AGE fictícia', now(), 'Sede') returning id")).id
      for (const encontro of [c.gente.paulo.pessoa, naoInstalada]) {
        await assert.rejects(c.renunciar('paulo', m, dia(0), 'Renúncia', encontro), erroComCodigo(BLOQUEADO))
        await assert.rejects(c.renunciar('carlos', t, dia(0), 'Renúncia', encontro), erroComCodigo(BLOQUEADO))
      }
      await c.renunciar('paulo', m, dia(0), 'Renúncia (assembleia registrada no sistema)')
      assert.deepEqual([(await c.linha(id)).ate, await c.tem('paulo', 'presidencia')], [dia(7), true])
      assert.equal(await c.vale(id, dia(300)), true) // guardada: não há mais ninguém
      // quem renuncia com a assembleia escolhida também não foi tirado por ela
      const v = await c.mandato('andre', 'vice_presidente', dia(-300), dia(300))
      const a = await c.instalar('andre', 'presidencia', dia(200))
      await c.renunciar('andre', v, dia(0), 'Renúncia', await c.assembleia())
      assert.equal(await c.vale(a, dia(7)), true)
    })

    it('o mandato reaberto pelo banco e acabado no dia certo não é mais o tirado pela assembleia', async () => {
      const id = await c.instalar('paulo', 'presidencia', dia(200))
      await c.mandato('andre', 'vice_presidente', dia(-300), dia(300))
      const m = await c.mandato('paulo', 'presidente', dia(-300), dia(20))
      await c.destituir('andre', m, dia(0))
      await c.db.query('update public.mandatos set encerrado_em = null, motivo_encerramento = null where id = $1', [m])
      assert.equal(await c.vale(id, dia(21)), true)
    })

    it('só para presidente e vice: tirado de outro cargo pela assembleia, a Presidência dada à mão segue com os 7 dias', async () => {
      await c.mandato('andre', 'presidente', dia(-300), dia(300))
      const id = await c.instalar('carlos', 'presidencia', dia(200))
      await c.destituir('andre', await c.mandato('carlos', 'primeiro_tesoureiro', dia(-300), dia(300)), dia(0))
      assert.deepEqual([(await c.linha(id)).ate, await c.tem('carlos', 'presidencia')], [dia(7), true])
    })

    it('a API não lê nem escreve a hora em que a assembleia tirou', async () => {
      await c.instalar('paulo', 'presidencia')
      await assert.rejects(c.chamar('paulo', 'select tirado_pela_assembleia_em from public.mandatos'), erroComCodigo(SEM_PERMISSAO))
      await assert.rejects(c.chamar('paulo', 'update public.mandatos set tirado_pela_assembleia_em = now()'), erroComCodigo(SEM_PERMISSAO))
    })
  })

  // Sem as duas travas, tirar o perfil de quem fica ao mesmo tempo que se registra a decisão da assembleia deixa o COMEP sem ninguém na
  // Presidência; na ordem trocada, os dois pedidos podem esperar um pelo outro. O PGlite tem uma conexão só e não mostra a disputa: aqui se
  // confere o texto da função que está no banco. A disputa de verdade pede duas conexões num PostgreSQL.
  it('encerrar_mandato segura o mandato, a vez dos mandatos e a dos perfis, nesta ordem, antes de conferir e de gravar', async () => {
    const texto = (await c.um<{ t: string }>("select pg_get_functiondef('interno.encerrar_mandato(uuid,date,text,uuid)'::regprocedure) as t")).t
    const passos = [...texto.replace(/--.*$/gm, '').matchAll(/for update;|pg_advisory_xact_lock\(hashtext\('([^']+)'\)\)|encerrado_em is not null|update public\.mandatos/g)]
    assert.deepEqual(passos.map((x) => x[1] ?? x[0]), ['for update;', 'comep: mandatos', 'comep: perfis de acesso', 'encerrado_em is not null', 'update public.mandatos'])
  })

  describe('antes de encerrar o mandato: fica alguém na Presidência?', () => {
    it('sem outra pessoa, a assembleia tira, e fica ninguém: a resposta é sim antes de cada saída que deixa ninguém, e só nelas', async () => {
      const id = await c.instalar('paulo', 'presidencia')
      const p = await c.mandato('paulo', 'presidente', dia(-300), dia(300))
      const v = await c.mandato('andre', 'vice_presidente', dia(-300), dia(300))
      const t = await c.mandato('carlos', 'primeiro_tesoureiro', dia(-300), dia(300))
      // com o vice no cargo, ou com o perfil de Paulo, que na renúncia fica, há alguém
      assert.deepEqual([await c.ficaSem('andre', p, dia(0)), await c.ficaSem('andre', v, dia(0)), await c.ficaSem('andre', t, dia(0))], [false, false, false])
      await c.destituir('andre', p, dia(0))
      assert.deepEqual([await c.ficaSem('andre', v, dia(0)), await c.ficaSem('andre', v, dia(5)), await c.ficaSem('andre', t, dia(0))], [true, true, false])
      await c.renunciar('andre', v, dia(0))
      for (const quem of ['paulo', 'andre', 'carlos']) assert.equal(await c.tem(quem, 'presidencia'), false, quem)
      await c.rodar(dia(1))
      assert.equal((await c.linha(id)).arquivado, true)
      // a IEADESPA devolve, pelo banco, também à mesma pessoa
      await c.instalar('paulo', 'presidencia', dia(30))
      assert.equal(await c.tem('paulo', 'presidencia'), true)
    })

    it('na destituição, o perfil dado à mão de quem sai não conta; o de outra pessoa, mesmo vencido e guardado, conta', async () => {
      await c.instalar('paulo', 'presidencia')
      const p = await c.mandato('paulo', 'presidente', dia(-300), dia(300))
      const v = await c.mandato('andre', 'vice_presidente', dia(-300), dia(10))
      assert.deepEqual([await c.ficaSem('andre', p, dia(10)), await c.ficaSem('andre', p, dia(11)), await c.ficaSem('paulo', p, dia(11))], [false, true, false])
      await c.instalar('rute', 'presidencia', dia(-5))
      assert.equal(await c.ficaSem('andre', p, dia(11)), false)
      assert.equal(await c.ficaSem('andre', v, dia(0)), false)
    })

    it('quem não tem login, saiu ou é do Conselho Fiscal não conta; a posse já registrada conta', async () => {
      const p = await c.mandato('paulo', 'presidente', dia(-300), dia(300))
      const sem = (await c.um<{ id: string }>("insert into public.pessoas (nome) values ('Sem Login Fictício') returning id")).id
      await c.db.query("insert into public.perfis_acesso (pessoa_id, perfil) values ($1, 'presidencia')", [sem])
      assert.equal(await c.ficaSem('paulo', p, dia(5)), true)
      await c.mandato('rute', 'vice_presidente', dia(6), dia(300))
      assert.deepEqual([await c.ficaSem('paulo', p, dia(5)), await c.ficaSem('paulo', p, dia(6))], [true, false])
    })

    it('a saída registrada com atraso: conta quem preside hoje', async () => {
      const p = await c.mandato('paulo', 'presidente', dia(-300), dia(300))
      await c.mandato('andre', 'vice_presidente', dia(-2), dia(300))
      assert.equal(await c.ficaSem('andre', p, dia(-20)), false)
    })

    it('só quem preside, ou a própria pessoa, pergunta; o mandato que não existe responde igual', async () => {
      const p = await c.mandato('paulo', 'presidente', dia(-300), dia(300))
      const t = await c.mandato('carlos', 'primeiro_tesoureiro', dia(-300), dia(300))
      await c.instalar('lucas', 'secretaria')
      assert.equal(await c.ficaSem('carlos', t, dia(0)), false)
      const recusa = async (quem: string | null, m: string) => {
        try {
          await c.ficaSem(quem, m, dia(0))
        } catch (e) {
          return `${(e as { code: string }).code} ${(e as Error).message}`
        }
        return 'passou'
      }
      for (const quem of ['carlos', 'lucas', 'jose']) {
        assert.match(await recusa(quem, p), /^42501 /, quem)
        assert.equal(await recusa(quem, p), await recusa(quem, c.gente.paulo.pessoa), quem)
      }
      assert.match(await recusa(null, p), /^42501 /)
    })
  })

  describe('a eleição antecipada, pelas funções da tela', () => {
    const registrar = async (quem: string, cargo: string, eleito: string, assembleia: string, inicio = dia(0)) =>
      c.chamar(quem, 'select public.registrar_diretoria($1)', [
        JSON.stringify({ inicio, fim: dia(300), encontro_id: assembleia, documento: '', membros: [{ cargo, pessoa_id: c.gente[eleito].pessoa }] }),
      ])

    it('a ordem que funciona: encerrar o presidente, registrar o novo e só então encerrar o vice', async () => {
      const id = await c.instalar('paulo', 'presidencia')
      const p = await c.mandato('paulo', 'presidente', dia(-300), dia(300))
      const v = await c.mandato('andre', 'vice_presidente', dia(-300), dia(300))
      const age = await c.assembleia()
      assert.equal(await c.ficaSem('andre', p, dia(0)), false)
      await c.chamar('andre', "select public.encerrar_mandato($1, $2, 'Eleição antecipada', $3)", [p, dia(0), age])
      assert.equal(await c.ficaSem('andre', v, dia(0)), true) // a ordem errada: a tela avisa
      await registrar('andre', 'presidente', 'rute', age)
      assert.equal(await c.ficaSem('andre', v, dia(0)), false)
      await c.chamar('rute', "select public.encerrar_mandato($1, $2, 'Eleição antecipada', $3)", [v, dia(0), age])
      await registrar('rute', 'vice_presidente', 'lucas', age)
      assert.deepEqual([await c.tem('rute', 'presidencia'), await c.tem('lucas', 'presidencia'), await c.tem('paulo', 'presidencia'), await c.tem('andre', 'presidencia')], [true, true, false, false])
      await c.rodar(dia(1))
      assert.equal((await c.linha(id)).arquivado, true)
    })

    it('com a posse marcada para outro dia, ninguém perde nada antes, e no dia a troca acontece sozinha', async () => {
      const id = await c.instalar('andre', 'presidencia')
      const p = await c.mandato('paulo', 'presidente', dia(-300), dia(300))
      const v = await c.mandato('andre', 'vice_presidente', dia(-300), dia(300))
      const age = await c.assembleia()
      await c.chamar('andre', "select public.encerrar_mandato($1, $2, 'Eleição antecipada', $3)", [p, dia(10), age])
      await registrar('andre', 'presidente', 'rute', age, dia(10))
      assert.equal(await c.ficaSem('paulo', v, dia(10)), false)
      await c.chamar('paulo', "select public.encerrar_mandato($1, $2, 'Eleição antecipada', $3)", [v, dia(10), age])
      assert.deepEqual([await c.vale(id, dia(9)), await c.vale(id, dia(10)), await c.tem('andre', 'presidencia')], [true, false, true])
    })
  })

  describe('o que a tela mostra', () => {
    it('só a presidência: as datas, o limite, quem deixou o cargo e quem não sai', async () => {
      await c.fimDoMandato(dia(100))
      const p = await c.instalar('paulo', 'presidencia', dia(30))
      const t = await c.instalar('carlos', 'tesouraria')
      const s = await c.instalar('jose', 'conselho_fiscal')
      await c.instalar('lucas', 'secretaria', dia(-1))
      await c.instalar('tecnico', 'admin_tecnico')
      await c.encerrar(await c.mandato('carlos', 'primeiro_tesoureiro', dia(-300), dia(100)), dia(0))
      // o cargo em vigor dá o mesmo perfil: chega a data, e o acesso continua
      const u = await c.instalar('rute', 'secretaria', dia(5))
      await c.mandato('rute', 'primeiro_secretario', dia(-10), dia(100))
      type Prazos = { hoje: string; marcar_ate: string; fim_do_mandato: string; data_maxima: string; perfis: Record<string, unknown>[] }
      const { r } = await c.chamar<{ r: Prazos }>('paulo', 'select public.prazos_dos_perfis() as r')
      assert.deepEqual([r.hoje, r.marcar_ate, r.fim_do_mandato, r.data_maxima], [dia(0), '2027-01-31', dia(100), dia(100)])
      assert.deepEqual(r.perfis.map((x) => [x.id, x.nome, x.perfil, x.valido_ate, x.nao_sai, x.deixou]), [
        [u, 'Rute Fictícia', 'secretaria', dia(5), true, null],
        [t, 'Carlos Fictício', 'tesouraria', dia(7), false, { cargo: '1º tesoureiro', em: dia(0) }],
        [p, 'Paulo Fictício', 'presidencia', dia(30), true, null],
        [s, 'José Inventado', 'conselho_fiscal', null, false, null],
      ])
      for (const quem of ['jose', 'carlos', 'tecnico', 'rute', null]) {
        await assert.rejects(c.chamar(quem, 'select public.prazos_dos_perfis()'), erroComCodigo(SEM_PERMISSAO))
      }
    })
  })
})
