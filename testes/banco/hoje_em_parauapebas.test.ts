// Issue #209: o "hoje" das regras (prazos, mandatos, cobranças e avisos) é sempre o dia de Parauapebas, em qualquer sessão do
// banco. Dados de mentira. Rodar: npm test
//
//   1. O catálogo: toda função de public e interno leva `set timezone to 'America/Belem'`; fora das funções (política, visão,
//      padrão, gatilho, restrição, índice), o dia é interno.hoje_comep(). Função ou visão nova fora da regra faz este teste falhar.
//   2. As regras dão o mesmo resultado com a sessão no fuso de Belém, num que está à frente e num que está atrás.

import type { PGlite, Transaction } from '@electric-sql/pglite'
import assert from 'node:assert/strict'
import { after, before, describe, it } from 'node:test'
import { criarBanco, criarUsuario, hojeEmBelem } from './ambiente.ts'

type Banco = Pick<PGlite | Transaction, 'query' | 'exec'>

/** As funções de public e interno (fora as de extensão e os agregados, que não aceitam ajuste) sem o caminho vazio ou sem o fuso de Parauapebas. */
const funcoesForaDaRegra = async (db: Banco) =>
  (
    await db.query<{ f: string }>(`
      select p.oid::regprocedure::text as f from pg_proc p
      where p.pronamespace in ('public'::regnamespace, 'interno'::regnamespace) and p.prokind in ('f', 'p')
        and not coalesce(p.proconfig @> array['search_path=""', 'TimeZone=America/Belem'], false)
        and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e')
      order by 1`)
  ).rows.map((r) => r.f)

/**
 * O que, fora do corpo das funções, conta o dia pelo fuso da sessão. Lê a expressão já compilada, e não o texto: acha o
 * current_date, o localtimestamp e também a conta escondida (`criado_em::date`, a data comparada com o instante, `criado_em::text`).
 * Em todos os esquemas, fora os do próprio Postgres (oid abaixo de 16384).
 *
 * Não vê, e fica para quem revisa: o instante que vira texto por dentro de outra função (`'...' || criado_em`, format, to_jsonb), o
 * texto que vira data (`'today'::text::date`), o padrão de um domínio e a função criada fora de public e interno.
 */
const diasForaDaRegra = async (db: Banco) =>
  (
    await db.query<{ onde: string }>(`
      with expressao(onde, arvore) as (
        select 'política ' || polrelid::regclass || ': ' || polname, concat(polqual, polwithcheck) from pg_policy
        union all
        select 'visão ' || r.ev_class::regclass, concat(r.ev_action, r.ev_qual) from pg_rewrite r where r.ev_class >= 16384
        union all
        select 'padrão ' || a.attrelid::regclass || '.' || a.attname, d.adbin::text
          from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
        union all
        select 'gatilho ' || tgrelid::regclass || ': ' || tgname, tgqual::text from pg_trigger where tgqual is not null
        union all
        select 'restrição ' || conrelid::regclass || ': ' || conname, conbin::text from pg_constraint
         where conbin is not null and oid >= 16384
        union all
        select 'índice ' || i.indexrelid::regclass, concat(i.indexprs, i.indpred) from pg_index i where i.indexrelid >= 16384
        union all
        select 'argumento ' || oid::regprocedure, proargdefaults::text from pg_proc
         where proargdefaults is not null and oid >= 16384
      )
      select onde from expressao e
      -- o dia e a hora da sessão: 0 a 2 e 5 a 8 (o 3 e o 4 são o current_timestamp, um instante, como o now())
      where e.arvore ~ 'SQLVALUEFUNCTION :op [0-25-8] '
         -- o instante (1184) que vira texto
         or e.arvore ~ 'COERCEVIAIO :arg \\{\\w+ [^{}]*:(vartype|funcresulttype|opresulttype|type) 1184 '
         or exists (
           select 1 from regexp_matches(e.arvore, ':(?:funcid|opfuncid) (\\d+)', 'g') m join pg_proc p on p.oid = m[1]::oid
           where p.pronamespace = 'pg_catalog'::regnamespace and p.provolatile = 's' and p.pronargs > 0
             and ('timestamptz'::regtype = any (p.proargtypes::oid[]) or p.prorettype = 'timestamptz'::regtype)
             -- o instante mais ou menos um prazo continua um instante: não conta o dia
             and p.proname not in ('timestamptz_pl_interval', 'timestamptz_mi_interval')
         )
      order by 1`)
  ).rows.map((r) => r.onde)

describe('#209 — o "hoje" das regras é o dia de Parauapebas', () => {
  let db: PGlite
  before(async () => {
    db = await criarBanco()
  })
  // fechar é preciso: com o relógio mexido, o banco deixa uma espera marcada para a hora de mentira, e o processo não terminaria
  after(() => db.close())

  describe('o catálogo', () => {
    it('toda função de public e interno leva o caminho vazio e o fuso de Parauapebas', async () => {
      const fora = await funcoesForaDaRegra(db)
      assert.deepEqual(fora.slice(0, 20), [], `${fora.length} funções sem "set search_path = ''" e "set timezone to 'America/Belem'"`)
    })

    it('fora das funções, o dia é interno.hoje_comep(), nunca o da sessão', async () => {
      assert.deepEqual(
        await diasForaDaRegra(db),
        [],
        'troque current_date por interno.hoje_comep() (na política e na visão, dentro de um select) e leve a conta com o instante para uma ' +
          "função, ou use (instante at time zone 'America/Belem')",
      )
    })

    it('a conferência acha a função nova e a recriada sem o fuso, e cada lugar com o dia da sessão, e não acusa o que está certo', async () => {
      await db.transaction(async (tx) => {
        await tx.exec(`
          create function interno.nova_sem_fuso() returns date language sql stable set search_path = '' as 'select current_date';
          create function interno.nova_noutro_fuso() returns date language sql stable set search_path = '' set timezone to 'UTC' as 'select current_date';
          create function interno.nova_certa() returns date language sql stable set search_path = '' set timezone to 'America/Belem' as 'select current_date';
          create or replace function interno.hoje_comep(p_agora timestamptz default now()) returns date language sql stable
            set search_path = '' as $$ select (p_agora at time zone 'America/Belem')::date $$;
          create function interno.nova_com_argumento(p_dia date default current_date) returns date language sql stable
            set search_path = '' set timezone to 'America/Belem' as 'select p_dia';
          create view interno.visao_nova as select id from public.avisos where valido_ate >= criado_em;
          create view interno.visao_com_texto as select criado_em::text as quando from public.avisos;
          create view interno.visao_com_texto_de_conta as select (now() - interval '1 hour')::text as quando, id::text as numero from public.avisos;
          create schema outro;
          create view outro.visao_noutro_esquema as select current_date as dia;
          create domain interno.dia_passado as date check (value <= current_date);
          create aggregate interno.soma_nova(int) (sfunc = int4pl, stype = int);
          create view interno.visao_certa as select id::text as id from public.avisos
            where criado_em > now() - interval '3 days' and valido_ate >= (now() at time zone 'America/Belem')::date;
          create table interno.tabela_nova (
            id int, dia date default current_date, criado_em timestamptz default now(),
            limite date default interno.hoje_comep(), feito_em timestamptz default current_timestamp,
            constraint dia_do_registro check (dia >= criado_em::date)
          );
          create policy "política nova" on interno.tabela_nova using (dia = (now() at time zone 'America/Belem')::date and dia < localtimestamp);
          create trigger gatilho_novo before insert on interno.tabela_nova for each row when (new.dia > current_date)
            execute function interno.arquivar_codigos_de_quem_passa_a_dirigir()`)
        assert.deepEqual(await funcoesForaDaRegra(tx), ['interno.hoje_comep(timestamp with time zone)', 'interno.nova_noutro_fuso()', 'interno.nova_sem_fuso()'])
        assert.deepEqual((await diasForaDaRegra(tx)).sort(), [
          'argumento interno.nova_com_argumento(date)',
          'gatilho interno.tabela_nova: gatilho_novo',
          'padrão interno.tabela_nova.dia',
          'política interno.tabela_nova: política nova',
          'restrição -: dia_passado_check',
          'restrição interno.tabela_nova: dia_do_registro',
          'visão interno.visao_com_texto',
          'visão interno.visao_com_texto_de_conta',
          'visão interno.visao_nova',
          'visão outro.visao_noutro_esquema',
        ])
        await tx.rollback()
      })
    })
  })

  describe('as regras, com a sessão em qualquer fuso', () => {
    /** Belém; à frente (nele já é amanhã às 23h30 de Belém) e atrás (nele ainda é ontem à 0h30 de Belém) */
    const FUSOS = ['America/Belem', 'UTC', 'Pacific/Kiritimati', 'Etc/GMT+12']
    const HORAS = ['00:30:00', '23:30:00']
    const hoje = hojeEmBelem()
    /** O dia que está `dias` depois de hoje (AAAA-MM-DD). */
    const dia = (dias: number) => new Date(Date.parse(`${hoje}T12:00:00Z`) + dias * 86_400_000).toISOString().slice(0, 10)

    // O banco dos testes lê a hora pelo Date.now(): com ele parado, o teste escolhe a hora de Parauapebas
    const relogio = Date.now
    const parar = (quando: string) => {
      const instante = Date.parse(`${quando}-03:00`)
      Date.now = () => instante
    }
    const u = {} as Record<'tomaPosseAmanha' | 'saiuHoje' | 'ministro' | 'venceHoje' | 'venceuOntem', string>
    const p = {} as Record<keyof typeof u, string>

    /** Uma transação com o fuso dado, como o login (ou o visitante, ou o dono do banco); nada fica gravado. */
    const sessao = async <T>(fuso: string, quem: string | null | 'dono', acao: (tx: Transaction) => Promise<T>): Promise<T> => {
      let resultado: T
      await db.transaction(async (tx) => {
        await tx.query("select set_config('timezone', $1, true)", [fuso])
        if (quem !== 'dono') {
          await tx.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claims', $2, true)", [
            quem ?? '',
            quem ? JSON.stringify({ sub: quem, session_id: quem }) : '',
          ])
          await tx.exec(quem ? 'set local role authenticated' : 'set local role anon')
        }
        resultado = await acao(tx)
        await tx.rollback()
      })
      return resultado!
    }

    /** O mesmo resultado em todos os fusos, logo depois da meia-noite e perto dela. Junta todas as diferenças antes de falhar. */
    const sempre = async (esperado: unknown, quem: string | null | 'dono', acao: (tx: Transaction) => Promise<unknown>) => {
      const achado: Record<string, unknown> = {}
      const certo: Record<string, unknown> = {}
      try {
        for (const hora of HORAS) {
          parar(`${hoje}T${hora}`)
          for (const fuso of FUSOS) {
            achado[`${hora} ${fuso}`] = await sessao(fuso, quem, acao)
            certo[`${hora} ${fuso}`] = esperado
          }
        }
      } finally {
        Date.now = relogio
      }
      assert.deepEqual(achado, certo)
    }
    const valor = (sql: string, params: unknown[] = []) => async (tx: Transaction) => (await tx.query<{ v: unknown }>(sql, params)).rows[0].v
    const lista = (sql: string, params: unknown[] = []) => async (tx: Transaction) => (await tx.query<{ v: unknown }>(sql, params)).rows.map((r) => r.v)

    before(async () => {
      for (const quem of ['tomaPosseAmanha', 'saiuHoje', 'ministro', 'venceHoje', 'venceuOntem'] as const) {
        u[quem] = await criarUsuario(db, `${quem}@teste.local`, `Fulano ${quem} de Teste`)
        p[quem] = (await db.query<{ id: string }>('select id from public.pessoas where usuario_id = $1', [u[quem]])).rows[0].id
        await db.query("insert into public.associados (pessoa_id, forma_admissao, admitido_em) values ($1, 'cadastro_inicial', '2021-06-01')", [p[quem]])
      }
      await db.query(
        `insert into public.mandatos (pessoa_id, cargo, inicio, fim, encerrado_em, motivo_encerramento)
         values ($1, 'primeiro_secretario', $2, $3, null, null), ($4, 'segundo_secretario', $5, $3, $6, 'Renúncia de teste')`,
        [p.tomaPosseAmanha, dia(1), dia(900), p.saiuHoje, dia(-100), hoje],
      )
      await db.query(
        `insert into public.avisos (titulo, texto, no_site, valido_ate)
         values ('Até ontem', 'Texto de teste', true, $1), ('Até hoje', 'Texto de teste', true, $2), ('Até amanhã', 'Texto de teste', true, $3)`,
        [dia(-1), hoje, dia(1)],
      )
      for (const [quem, vence] of [['venceHoje', hoje], ['venceuOntem', dia(-1)]] as const) {
        await db.query(
          `insert into public.cobrancas (pessoa_id, exercicio, tipo, competencia, vencimento, categoria, valor)
           values ($1, extract(year from $2::date)::int, 'mensal', date_trunc('month', $2::date)::date, $2::date, 'nao_presidente', 20)`,
          [p[quem], vence],
        )
      }
      await db.query(
        `insert into public.valores_contribuicao (categoria, tipo, valor, vigente_desde, aprovado_em_assembleia, ata)
         values ('nao_presidente', 'mensal', 701, $1, $1, 'Ata de teste'), ('nao_presidente', 'mensal', 702, $2, $1, 'Ata de teste')`,
        [hoje, dia(1)],
      )
    })

    it('o perfil do mandato: quem toma posse amanhã ainda não tem, quem saiu hoje já não tem', async () => {
      await sempre(false, u.tomaPosseAmanha, valor("select interno.tenho_perfil('secretaria') as v"))
      await sempre(false, u.saiuHoje, valor("select interno.tenho_perfil('secretaria') as v"))
    })

    it('a lista dos mandatos em vigor', async () => {
      await sempre([], u.ministro, lista('select pessoa_id as v from public.vw_mandatos where vigente and pessoa_id in ($1, $2)', [p.tomaPosseAmanha, p.saiuHoje]))
    })

    it('o mural do site e o de dentro: o aviso vale até o fim do último dia', async () => {
      const titulos = ['Até amanhã', 'Até hoje']
      await sempre(titulos, null, lista("select a ->> 'titulo' as v from jsonb_array_elements(public.avisos_publicos()) a order by 1"))
      await sempre(titulos, u.ministro, lista('select titulo as v from public.avisos order by 1'))
    })

    it('o valor em vigor: o de amanhã ainda não vale', async () => {
      await sempre(701, u.ministro, valor("select valor::int as v from public.vw_valores_vigentes where categoria = 'nao_presidente' and tipo = 'mensal'"))
    })

    it('em dia: a mensalidade que vence hoje ainda não está em atraso, a de ontem está', async () => {
      await sempre(true, 'dono', valor('select interno.esta_em_dia($1) as v', [p.venceHoje]))
      await sempre(false, 'dono', valor('select interno.esta_em_dia($1) as v', [p.venceuOntem]))
    })

    it('o ministro a ligar: o prazo que acaba hoje ainda não venceu', async () => {
      await sempre(false, 'dono', async (tx) => {
        await tx.query('update public.config_carga_inicial set prazo_ligar_igreja = $1', [hoje])
        await tx.query("insert into public.ministros_a_ligar (pessoa_id, igreja_informada, pastor_presidente) values ($1, 'Igreja Fictícia', false)", [p.ministro])
        return valor('select prazo_vencido as v from public.vw_ministros_a_ligar')(tx)
      })
    })

    it('o pedido do titular: 15 dias a contar de hoje', async () => {
      await sempre(dia(15), u.ministro, async (tx) => {
        await tx.query('select public.pedir_retirada(null, true)')
        return valor('select responder_ate::text as v from public.pedidos_titular')(tx)
      })
    })

    it('os padrões das colunas de data', async () => {
      const { rows } = await db.query<{ e: string }>(`
        select distinct pg_get_expr(d.adbin, d.adrelid) as e from pg_attrdef d join pg_attribute a on a.attrelid = d.adrelid and a.attnum = d.adnum
        where a.atttypid = 'date'::regtype and pg_get_expr(d.adbin, d.adrelid) ~* 'current_date|hoje_comep' order by 1`)
      assert.ok(rows.length > 0)
      const datas = (expressoes: string[]) => valor(`select array[${expressoes.join(', ')}]::text[] as v`)
      // o que cada padrão dá quando hoje é o dia de Parauapebas
      const certas = await db.transaction(datas(rows.map((r) => r.e.replace(/CURRENT_DATE|interno\.hoje_comep\(\)/g, `date '${hoje}'`))))
      await sempre(certas, 'dono', datas(rows.map((r) => r.e)))
    })

    it('os códigos de acesso só se arquivam com o mandato que ainda vale', async () => {
      for (const [fim, arquivados] of [[-1, 0], [0, 1]] as const) {
        await sempre(arquivados, 'dono', async (tx) => {
          await tx.query("insert into public.codigos_acesso (pessoa_id, finalidade, expira_em) values ($1, 'nova_senha', now() + interval '1 day')", [p.ministro])
          await tx.query("insert into public.mandatos (pessoa_id, cargo, inicio, fim) values ($1, 'segundo_tesoureiro', $2, $3)", [p.ministro, dia(-50), dia(fim)])
          return valor('select count(arquivado_em)::int as v from public.codigos_acesso where pessoa_id = $1', [p.ministro])(tx)
        })
      }
    })

    it('os avisos do dia são os de hoje', async () => {
      await sempre(hoje, 'dono', async (tx) => {
        await tx.query('select interno.gerar_avisos_do_dia()')
        return valor('select ultimo_dia_gerado::text as v from public.config_notificacoes')(tx)
      })
    })

    it('a hora que a função escreve sai sempre com -03:00', async () => {
      await sempre('-03:00', null, valor("select right(public.validar_credencial(repeat('0', 32)) ->> 'consultado_em', 6) as v"))
    })

    it('o dia vira à meia-noite de Parauapebas, em qualquer fuso', async () => {
      const tem = valor("select interno.tenho_perfil('secretaria') as v")
      const vigente = async (tx: Transaction) => (await lista('select vigente as v from public.vw_mandatos where pessoa_id = $1', [p.tomaPosseAmanha])(tx))[0]
      try {
        for (const [quando, esperado] of [[`${hoje}T23:59:59`, false], [`${dia(1)}T00:00:01`, true]] as const) {
          parar(quando)
          for (const fuso of FUSOS) {
            assert.equal(await sessao(fuso, u.tomaPosseAmanha, tem), esperado, `o perfil, ${quando}, ${fuso}`)
            assert.equal(await sessao(fuso, u.tomaPosseAmanha, vigente), esperado, `a lista dos mandatos, ${quando}, ${fuso}`)
          }
        }
      } finally {
        Date.now = relogio
      }
    })
  })
})
